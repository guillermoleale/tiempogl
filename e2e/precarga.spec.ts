import { expect, type Page, type Request, test } from '@playwright/test';
import { type MetadatosCorrida, pedirMetadatosCorrida } from '../src/sources/openmeteo';
import { abrirCapas, cerrarCapas } from './ayuda';

// Precarga de las horas que siguen a la elegida (cambio pedido aparte de las fases).
//
// Al ver una hora de pronóstico, el navegador pide a S3 los archivos de las horas
// del eje que caen dentro de las 6 siguientes, todos a la vez, sin cambiar lo que
// se muestra. Al pasar a una hora precargada, no se vuelve a
// pedir su archivo. Con el satélite, o después de cambiar de modelo, no se
// precarga nada del modelo anterior.

const HORA = 3_600_000;
const HORAS_PRECARGA = 6;
const ARCHIVO_OM = /\/data_spatial\/([^/]+)\/(\d{4}\/\d\d\/\d\d\/\d{4}Z)\/(\d{4}-\d\d-\d\dT\d{4})\.om/;

const dos = (n: number): string => String(n).padStart(2, '0');

function iso(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

/** Dominio y nombre del archivo de una hora, como figuran en la ruta de S3. */
function archivo(dominio: string, ms: number): string {
  const v = new Date(ms);
  return `${dominio}|${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}${dos(v.getUTCMinutes())}`;
}

interface Pedido {
  readonly archivo: string;
  readonly cuando: number;
}

/** Abre el sitio y registra cada pedido de un archivo .om a S3, con su hora. */
async function abrir(page: Page): Promise<Pedido[]> {
  const pedidos: Pedido[] = [];
  page.on('request', (pedido) => {
    const m = ARCHIVO_OM.exec(pedido.url());
    if (m) pedidos.push({ archivo: `${m[1] ?? ''}|${m[3] ?? ''}`, cuando: Date.now() });
  });
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
  return pedidos;
}

/** Cuántos pedidos de archivos .om a S3 siguen en camino. Se llama antes de abrir. */
function contarEnCamino(page: Page): () => number {
  let enCamino = 0;
  page.on('request', (pedido) => {
    if (ARCHIVO_OM.test(pedido.url())) enCamino++;
  });
  const terminar = (pedido: Request): void => {
    if (ARCHIVO_OM.test(pedido.url())) enCamino--;
  };
  page.on('requestfinished', terminar);
  page.on('requestfailed', terminar);
  return () => enCamino;
}

/** Índice en la barra de cada hora de pronóstico de la corrida. */
async function indicesPronostico(page: Page, meta: MetadatosCorrida): Promise<Map<number, number>> {
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte));
  const primera = Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '');
  const futuras = meta.horasValidez.map((h) => h.getTime()).filter((t) => t >= primera).sort((a, b) => a - b);
  expect(futuras[0], 'la primera hora de pronóstico de la barra está en latest.json').toBe(primera);
  return new Map(futuras.map((t, k) => [t, corte + k]));
}

/** Espera a que la hora elegida se vea en el mapa. */
async function esperarHora(page: Page, ms: number): Promise<void> {
  const e = page.locator('#encabezado');
  await expect(e).toHaveAttribute('data-hora-utc', iso(ms));
  await expect(e).toHaveAttribute('data-validez-utc', iso(ms), { timeout: 60_000 });
  await expect(e).toHaveAttribute('data-cargando', 'no');
}

/** Primera hora del eje con paso de 1 h en las 6 siguientes, y esas 6 horas. */
function horaConPasoDeUnaHora(horas: readonly number[]): { elegida: number; siguientes: number[] } {
  for (let k = 1; k + HORAS_PRECARGA < horas.length; k++) {
    const elegida = horas[k] ?? 0;
    const siguientes = horas.slice(k + 1, k + 1 + HORAS_PRECARGA);
    if (siguientes.every((t, i) => t === elegida + (i + 1) * HORA)) return { elegida, siguientes };
  }
  throw new Error('la corrida no tiene 7 horas seguidas con paso de 1 h');
}

test.describe('precarga de las horas siguientes', () => {
  test.setTimeout(240_000);

  test('se precargan las 6 horas siguientes, a la vez, sin cambiar lo que se muestra', async ({ page }) => {
    const enCamino = contarEnCamino(page);
    const pedidos = await abrir(page);
    const meta = await pedirMetadatosCorrida('ecmwf_ifs');
    const indices = await indicesPronostico(page, meta);
    const { elegida, siguientes } = horaConPasoDeUnaHora([...indices.keys()]);
    const posteriores = [...indices.keys()].filter((t) => t > elegida + HORAS_PRECARGA * HORA);

    await page.locator('#barra-tiempo input[type=range]').fill(String(indices.get(elegida)));
    await esperarHora(page, elegida);
    const visto = Date.now();

    // Se piden los archivos de las 6 horas siguientes, todos a la vez.
    const esperados = siguientes.map((t) => archivo('ecmwf_ifs', t));
    const primerPedido = (a: string): number | undefined =>
      pedidos.find((p) => p.archivo === a && p.cuando >= visto)?.cuando;
    await expect
      .poll(() => esperados.filter((a) => primerPedido(a) !== undefined).length, {
        message: 'archivos de las 6 horas siguientes pedidos a S3',
        timeout: 150_000,
      })
      .toBe(HORAS_PRECARGA);
    // De a uno, cada archivo empezaría cuando termina el anterior: más de 1 s entre el primero y el último.
    const primeros = esperados.map((a) => primerPedido(a) ?? 0);
    expect(Math.max(...primeros) - Math.min(...primeros), 'ms entre el primer pedido de cada archivo').toBeLessThan(
      1_000,
    );
    const masAlla = posteriores.map((t) => archivo('ecmwf_ifs', t));
    expect(
      pedidos.filter((p) => p.cuando >= visto && masAlla.includes(p.archivo)),
      'nada más allá de las 6 horas',
    ).toEqual([]);

    // La precarga no cambia lo que se muestra: el encabezado y la capa siguen en la hora elegida.
    const e = page.locator('#encabezado');
    await expect(e).toHaveAttribute('data-hora-utc', iso(elegida));
    await expect(e).toHaveAttribute('data-validez-utc', iso(elegida));
    await expect(e).toHaveAttribute('data-cargando', 'no');
    const capaOm = (await page.locator('html').getAttribute('data-capa-om')) ?? '';
    const m = ARCHIVO_OM.exec(capaOm);
    expect(m ? `${m[1] ?? ''}|${m[3] ?? ''}` : capaOm, 'archivo de la capa visible').toBe(
      archivo('ecmwf_ifs', elegida),
    );
    test.info().annotations.push({ type: 'hora elegida', description: iso(elegida) });

    // La hora siguiente ya está en el caché: al pasar a ella no se vuelve a pedir su archivo.
    // Los 6 archivos se bajan a la vez: se espera a que terminen todos.
    await expect.poll(enCamino, { message: 'pedidos .om en camino', timeout: 60_000 }).toBe(0);
    const [proxima] = siguientes;
    if (proxima === undefined) throw new Error('sin hora siguiente');
    const paso = Date.now();
    await page.getByRole('button', { name: 'Paso siguiente' }).click();
    await esperarHora(page, proxima);
    expect(
      pedidos.filter((p) => p.cuando >= paso && p.archivo === archivo('ecmwf_ifs', proxima)).length,
      'pedidos del archivo de la hora precargada al mostrarla',
    ).toBe(0);
  });

  test('con el satélite no se pide ningún archivo .om', async ({ page }) => {
    const pedidos = await abrir(page);
    const meta = await pedirMetadatosCorrida('ecmwf_ifs');
    const indices = await indicesPronostico(page, meta);
    const { elegida } = horaConPasoDeUnaHora([...indices.keys()]);
    await page.locator('#barra-tiempo input[type=range]').fill(String(indices.get(elegida)));
    await esperarHora(page, elegida);

    // De vuelta en lo observado, con el deslizador, se corta la precarga y no se pide nada más.
    // La señal de corte de la librería llega solo a la lectura de los datos: los archivos
    // que ya estaban en camino pueden terminar de leer sus metadatos. Se cuenta desde 2 s después.
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte - 1));
    await expect(page.locator('#encabezado')).toHaveAttribute('data-tipo', 'observado');
    await page.waitForTimeout(2_000);
    const desde = Date.now();
    await page.waitForTimeout(10_000);
    expect(pedidos.filter((p) => p.cuando >= desde).map((p) => p.archivo)).toEqual([]);
  });

  test('al cambiar de modelo se descarta la precarga del anterior', async ({ page }) => {
    const pedidos = await abrir(page);
    const meta = await pedirMetadatosCorrida('ecmwf_ifs');
    const indices = await indicesPronostico(page, meta);
    const { elegida } = horaConPasoDeUnaHora([...indices.keys()]);
    await page.locator('#barra-tiempo input[type=range]').fill(String(indices.get(elegida)));
    await esperarHora(page, elegida);

    // Sin el corte, la precarga de ECMWF seguiría bajando sus 6 archivos.
    // Se cuenta desde que se ve GFS, porque un pedido salido justo antes del clic no es un error.
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await cerrarCapas(page);
    await expect(page.locator('#encabezado')).toHaveAttribute('data-dominio', 'ncep_gfs013', { timeout: 60_000 });
    await expect(page.locator('#encabezado')).toHaveAttribute('data-cargando', 'no');
    const desde = Date.now();
    await page.waitForTimeout(8_000);
    expect(
      pedidos.filter((p) => p.cuando >= desde && p.archivo.startsWith('ecmwf_ifs|')).map((p) => p.archivo),
      'archivos de ECMWF pedidos después de cambiar a GFS',
    ).toEqual([]);
  });
});
