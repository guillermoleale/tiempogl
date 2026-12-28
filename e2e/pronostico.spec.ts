import { expect, type Locator, type Page, test } from '@playwright/test';
import { type MetadatosCorrida, pedirMetadatosCorrida } from '../src/sources/openmeteo';
import { abrirCapas, cerrarCapas, zonaDelMapa } from './ayuda';

// Criterio de aceptación de la Fase 3: al mover la línea de tiempo hacia adelante,
// la capa cambia y el encabezado muestra modelo, corrida y hora de validez correctos.
//
// Contra qué se compara, en cada hora:
// - los archivos .om que el navegador pidió a S3, cuya ruta trae dominio, corrida y validez;
// - latest.json, leído por la prueba por su cuenta;
// - una captura del centro del mapa, que tiene que cambiar de una hora a la siguiente.

const ARCHIVO_OM = /\/data_spatial\/([^/]+)\/(\d{4}\/\d\d\/\d\d\/\d{4}Z)\/(\d{4}-\d\d-\d\dT\d{4})\.om/;
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** Centro del mapa, sin paneles encima, en la ventana de 1280 × 720 de Playwright. */
const CENTRO = { x: 380, y: 220, width: 500, height: 300 };

const dos = (n: number): string => String(n).padStart(2, '0');

/** Hora de Argentina (UTC-3 todo el año), calculada aparte de la app. */
function local(hora: Date): Date {
  return new Date(hora.getTime() - 3 * 3_600_000);
}

function diaHoraArgentina(hora: Date): string {
  const l = local(hora);
  return `${DIAS[l.getUTCDay()] ?? ''} ${String(l.getUTCDate())}, ${dos(l.getUTCHours())}:${dos(l.getUTCMinutes())}`;
}

function horaUtc(hora: Date): string {
  return `${dos(hora.getUTCHours())}:${dos(hora.getUTCMinutes())} UTC`;
}

function iso(hora: Date): string {
  return `${hora.toISOString().slice(0, 19)}Z`;
}

/** Carpeta de la corrida y nombre del archivo, como figuran en la ruta de S3. */
function rutaEsperada(meta: MetadatosCorrida, validez: Date): string {
  const c = meta.horaCorrida;
  const carpeta = `${String(c.getUTCFullYear())}/${dos(c.getUTCMonth() + 1)}/${dos(c.getUTCDate())}/${dos(c.getUTCHours())}${dos(c.getUTCMinutes())}Z`;
  const v = validez;
  const archivo = `${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}${dos(v.getUTCMinutes())}`;
  return `${meta.dominio}|${carpeta}|${archivo}`;
}

/** Duración del paso que termina en `validez`, según latest.json. */
function horasPaso(meta: MetadatosCorrida, validez: Date): number {
  const horas = meta.horasValidez.map((h) => h.getTime()).sort((a, b) => a - b);
  const i = horas.indexOf(validez.getTime());
  const anterior = horas[i - 1];
  const siguiente = horas[i + 1];
  if (anterior !== undefined) return (validez.getTime() - anterior) / 3_600_000;
  if (siguiente !== undefined) return (siguiente - validez.getTime()) / 3_600_000;
  throw new Error('la corrida tiene una sola hora');
}

interface Contexto {
  readonly page: Page;
  readonly encabezado: Locator;
  readonly pedidos: Set<string>;
  readonly meta: MetadatosCorrida;
  readonly modelo: string;
  readonly capa: string;
  readonly leyenda: string;
}

/** Abre el sitio y registra los archivos .om que se piden a S3. */
async function abrir(page: Page): Promise<Set<string>> {
  const pedidos = new Set<string>();
  page.on('request', (pedido) => {
    const m = ARCHIVO_OM.exec(pedido.url());
    if (m) pedidos.add(`${m[1] ?? ''}|${m[2] ?? ''}|${m[3] ?? ''}`);
  });
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
  return pedidos;
}

/** Índice en la barra de cada hora de pronóstico de la corrida. */
async function indicesPronostico(page: Page, meta: MetadatosCorrida): Promise<Map<number, number>> {
  const barra = page.locator('#barra-tiempo');
  const corte = Number(await barra.getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte));
  const primera = Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '');
  const futuras = meta.horasValidez.map((h) => h.getTime()).filter((t) => t >= primera).sort((a, b) => a - b);
  expect(futuras[0], 'la primera hora de pronóstico de la barra está en latest.json').toBe(primera);
  return new Map(futuras.map((t, k) => [t, corte + k]));
}

/** Va a una hora, espera la capa y verifica encabezado, archivo pedido y leyenda. */
async function verificarHora(c: Contexto, validez: Date, mover: () => Promise<void>): Promise<void> {
  await mover();
  const e = c.encabezado;
  await expect(e).toHaveAttribute('data-hora-utc', iso(validez));
  await expect(e).toHaveAttribute('data-validez-utc', iso(validez), { timeout: 60_000 });
  await expect(e).toHaveAttribute('data-cargando', 'no');

  // Corrida y validez de la capa visible, contra latest.json.
  await expect(e).toHaveAttribute('data-corrida-utc', iso(c.meta.horaCorrida));
  await expect(e).toHaveAttribute('data-dominio', c.meta.dominio);
  const texto = (await e.innerText()).replace(/\s+/g, ' ');
  expect(texto).toContain(`${c.capa} · ${c.modelo}`);
  expect(texto).toContain(`Válido ${diaHoraArgentina(validez)} · ${horaUtc(validez)}`);
  expect(texto).toContain(`Corrida ${diaHoraArgentina(c.meta.horaCorrida)} (${horaUtc(c.meta.horaCorrida)})`);
  await expect(c.page.locator('#leyenda .titulo')).toHaveText(c.leyenda);

  // La capa del mapa es el archivo de esa corrida y esa hora, y el navegador lo pidió a S3.
  const ruta = rutaEsperada(c.meta, validez);
  const capaOm = (await c.page.locator('html').getAttribute('data-capa-om')) ?? '';
  const m = ARCHIVO_OM.exec(capaOm);
  expect(m ? `${m[1] ?? ''}|${m[2] ?? ''}|${m[3] ?? ''}` : capaOm, 'archivo de la capa visible').toBe(ruta);
  expect(new URL(capaOm.replace('om://', '')).searchParams.get('delta_time_hours')).toBe(
    String(horasPaso(c.meta, validez)),
  );
  expect([...c.pedidos], 'pedidos de archivos .om a S3').toContain(ruta);
}

async function centroDelMapa(page: Page): Promise<Buffer> {
  return page.screenshot({ clip: await zonaDelMapa(page, CENTRO) });
}

test.describe('capas de pronóstico', () => {
  test.setTimeout(300_000);

  test('ECMWF IFS: al avanzar cambia la capa y el encabezado coincide con el archivo pedido', async ({ page }) => {
    const pedidos = await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'Temperatura' }).check();
    await cerrarCapas(page);
    const meta = await pedirMetadatosCorrida('ecmwf_ifs');
    const indices = await indicesPronostico(page, meta);
    const horas = [...indices.keys()];
    const c: Contexto = {
      page,
      encabezado: page.locator('#encabezado'),
      pedidos,
      meta,
      modelo: 'ECMWF IFS',
      capa: 'Temperatura',
      leyenda: 'Temperatura (°C)',
    };
    const rango = page.locator('#barra-tiempo input[type=range]');
    const ir = (t: number) => async () => {
      await rango.fill(String(indices.get(t)));
    };

    // Tres horas seguidas: la primera con el deslizador, las otras con el botón «›».
    const [h0, h1, h2] = horas;
    if (h0 === undefined || h1 === undefined || h2 === undefined) throw new Error('la corrida tiene menos de 3 horas');
    await verificarHora(c, new Date(h0), ir(h0));
    let anterior = await centroDelMapa(page);
    for (const t of [h1, h2]) {
      await verificarHora(c, new Date(t), () => page.getByRole('button', { name: 'Paso siguiente' }).click());
      const actual = await centroDelMapa(page);
      expect(actual.equals(anterior), `el mapa cambió al pasar a ${iso(new Date(t))}`).toBe(false);
      anterior = actual;
    }

    // Una hora con paso de 3 h, más adelante en la corrida.
    const tres = horas.find((t) => horasPaso(meta, new Date(t)) === 3);
    expect(tres, 'la corrida tiene horas con paso de 3 h').toBeDefined();
    if (tres !== undefined) {
      await verificarHora(c, new Date(tres), ir(tres));
      expect(Buffer.compare(await centroDelMapa(page), anterior)).not.toBe(0);
    }
    test.info().annotations.push({
      type: 'horas verificadas',
      description: [h0, h1, h2, tres].map((t) => (t === undefined ? '-' : iso(new Date(t)))).join(', '),
    });

    // De vuelta en lo observado, con el deslizador, no queda capa de pronóstico.
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await rango.fill(String(corte - 1));
    await expect(c.encabezado).toHaveAttribute('data-tipo', 'observado');
    await expect(page.locator('html')).toHaveAttribute('data-capa-om', '');
  });

  test('GFS: las ráfagas salen de GFS 0,25° y su corrida', async ({ page }) => {
    const pedidos = await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await page.getByRole('radio', { name: 'Ráfagas' }).check();
    await cerrarCapas(page);
    const meta = await pedirMetadatosCorrida('ncep_gfs025');
    const indices = await indicesPronostico(page, meta);
    const [h0, h1] = [...indices.keys()];
    if (h0 === undefined || h1 === undefined) throw new Error('la corrida tiene menos de 2 horas');
    const c: Contexto = {
      page,
      encabezado: page.locator('#encabezado'),
      pedidos,
      meta,
      modelo: 'GFS 0,25°',
      capa: 'Ráfagas',
      leyenda: 'Ráfagas (km/h)',
    };
    await verificarHora(c, new Date(h0), async () => {
      await page.locator('#barra-tiempo input[type=range]').fill(String(indices.get(h0)));
    });
    const anterior = await centroDelMapa(page);
    await verificarHora(c, new Date(h1), () => page.getByRole('button', { name: 'Paso siguiente' }).click());
    expect((await centroDelMapa(page)).equals(anterior), 'el mapa cambió de una hora a la siguiente').toBe(false);
  });
});
