import { expect, type Page, test } from '@playwright/test';
import { pedirMetadatosCorrida } from '../src/sources/openmeteo';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirCapas, cerrarCapas, servirRayos, servirWrf } from './ayuda';

// Cambio aparte, paso 1: animación de las próximas 6 horas de pronóstico.
//
// En una hora de pronóstico H, «▶ Próximas 6 h» recorre de H+1 a H+6 y vuelve a H+1.
// Desde lo observado, H es la primera hora de pronóstico. Qué prueba:
// - se recorren las 6 horas, en orden y sin huecos, durante 2 vueltas;
// - el encabezado de cada cuadro coincide con la validez de la capa que se ve y
//   con la hora de la barra;
// - todo lo pedido cae entre H y H+6, nada se pide dos veces (en los .om, ningún
//   rango) y la segunda vuelta no pide nada;
// - desde lo observado, el mismo botón pasa a la primera hora de pronóstico y anima
//   las 6 siguientes;
// - en la última hora de la corrida el botón queda deshabilitado;
// - de cada .om se baja solo la zona de la vista: pocos pedidos por hora;
// - al mover el mapa en la misma hora, la capa cubre la vista nueva;
// - los botones de la barra no se corren al reproducir ni al pausar;
// - si una hora no carga, la animación se pausa y avisa, y esa hora no queda
//   como vista (hallazgo 4.2 de docs/revision-2026-12-28.md).
// Cada cuadro se registra cuando cambia `data-capa-om`, como en linea-de-tiempo.spec.ts.

const HORA = 3_600_000;
const HORAS_ANIMADAS = 6;
/** Tope de pedidos por hora de un .om de ECMWF IFS con la zona de la vista: se midieron 5. */
const PEDIDOS_POR_HORA_CON_ZONA = 8;
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
/** Hora de validez en la ruta de un archivo: `….om` de Open-Meteo o `…/{variable}.gz` del WRF. */
const VALIDEZ_ARCHIVO = /\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)(?:\.om|\/[a-z0-9_]+\.gz)$/;
/** Hora de validez en la URL de una capa om:// o wrf://. */
const VALIDEZ_CAPA = /\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)(?:\.om)?\?/;

const dos = (n: number): string => String(n).padStart(2, '0');

function iso(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

/** Día y hora de Argentina (UTC-3 todo el año), calculados aparte de la app. */
function diaHoraArgentina(ms: number): string {
  const l = new Date(ms - 3 * HORA);
  return `${DIAS[l.getUTCDay()] ?? ''} ${String(l.getUTCDate())}, ${dos(l.getUTCHours())}:${dos(l.getUTCMinutes())}`;
}

function horaUtc(ms: number): string {
  const h = new Date(ms);
  return `${dos(h.getUTCHours())}:${dos(h.getUTCMinutes())} UTC`;
}

function validez(regex: RegExp, texto: string): number | null {
  const m = regex.exec(texto);
  if (m === null) return null;
  const [a = 0, mes = 1, d = 1, h = 0, min = 0] = m.slice(1, 6).map(Number);
  return Date.UTC(a, mes - 1, d, h, min);
}

interface Pedido {
  readonly metodo: string;
  readonly url: string;
  readonly validez: number;
  /** Cabecera Range, o '' si se pidió entero. */
  readonly rango: string;
  readonly cuando: number;
}

/** Registra cada pedido de un archivo de una hora, a S3 o al bucket del WRF. */
function registrarPedidos(page: Page): Pedido[] {
  const pedidos: Pedido[] = [];
  page.on('request', (pedido) => {
    const url = pedido.url();
    const v = validez(VALIDEZ_ARCHIVO, new URL(url).pathname);
    if (v === null) return;
    pedidos.push({
      metodo: pedido.method(),
      url,
      validez: v,
      rango: pedido.headers()['range'] ?? '',
      cuando: Date.now(),
    });
  });
  return pedidos;
}

interface Cuadro {
  readonly capa: string;
  readonly horaUtc: string;
  readonly validezUtc: string;
  readonly cargando: string;
  readonly etiqueta: string;
  readonly hora: string;
  readonly salida: string;
  readonly cuando: number;
}

/** Registra cada cuadro en el momento en que cambia la capa visible. */
async function registrarCuadros(page: Page): Promise<void> {
  await page.evaluate(() => {
    const registro: Record<string, unknown>[] = [];
    (window as unknown as { cuadros: unknown[] }).cuadros = registro;
    const raiz = document.documentElement;
    let ultima = raiz.dataset['capaOm'] ?? '';
    new MutationObserver(() => {
      const capa = raiz.dataset['capaOm'] ?? '';
      // El atributo se vuelve a escribir en cada redibujo: cuenta solo cuando cambia.
      if (capa === ultima) return;
      ultima = capa;
      const e = document.getElementById('encabezado');
      registro.push({
        capa,
        horaUtc: e?.dataset['horaUtc'] ?? '',
        validezUtc: e?.dataset['validezUtc'] ?? '',
        cargando: e?.dataset['cargando'] ?? '',
        etiqueta: e?.querySelector('.etiqueta')?.textContent ?? '',
        hora: e?.querySelector('.hora')?.textContent ?? '',
        salida: document.querySelector('#barra-tiempo .hora-elegida')?.textContent ?? '',
        cuando: Date.now(),
      });
    }).observe(raiz, { attributes: true, attributeFilter: ['data-capa-om'] });
  });
}

async function leerCuadros(page: Page): Promise<Cuadro[]> {
  return page.evaluate(() => (window as unknown as { cuadros: Cuadro[] }).cuadros);
}

async function abrir(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
}

async function elegir(page: Page, nombre: string): Promise<void> {
  await abrirCapas(page);
  await page.getByRole('radio', { name: nombre, exact: true }).check();
  await cerrarCapas(page);
}

/** Espera a que la hora elegida se vea entera en el mapa. */
async function esperarHora(page: Page, ms: number): Promise<void> {
  const e = page.locator('#encabezado');
  await expect(e).toHaveAttribute('data-hora-utc', iso(ms));
  await expect(e).toHaveAttribute('data-validez-utc', iso(ms), { timeout: 60_000 });
  await expect(e).toHaveAttribute('data-cargando', 'no');
}

/**
 * Lugar y tamaño de cada botón de la barra, con la altura medida desde el pie de
 * la barra: la barra va abajo y crece hacia arriba.
 */
async function cajasBotones(page: Page): Promise<number[][]> {
  return page.locator('#barra-tiempo').evaluate((barra) => {
    const pie = barra.getBoundingClientRect().bottom;
    return [...barra.querySelectorAll('.controles button')].map((b) => {
      const r = b.getBoundingClientRect();
      return [r.left, r.top - pie, r.width, r.height].map((n) => Math.round(n));
    });
  });
}

/**
 * Reproduce desde la hora que se ve hasta que pasen `vueltas` vueltas, y pausa.
 * Devuelve los cuadros y la hora de la pausa: desde ahí vuelve la precarga normal.
 */
async function reproducir(
  page: Page,
  vueltas: number,
  plazo: number,
): Promise<{ readonly cuadros: Cuadro[]; readonly pausa: number }> {
  await registrarCuadros(page);
  await page.getByRole('button', { name: `Reproducir las próximas ${String(HORAS_ANIMADAS)} h` }).click();
  await expect(page.locator('#barra-tiempo')).toHaveAttribute('data-reproduciendo', 'si');
  await page.waitForFunction(
    (n) => (window as unknown as { cuadros: unknown[] }).cuadros.length >= n,
    vueltas * HORAS_ANIMADAS,
    { timeout: plazo, polling: 100 },
  );
  const pausa = Date.now();
  await page.getByRole('button', { name: 'Pausar' }).click();
  await expect(page.locator('#barra-tiempo')).toHaveAttribute('data-reproduciendo', 'no');
  return { cuadros: await leerCuadros(page), pausa };
}

/** Los cuadros van de H+1 a H+6, en orden y sin huecos, y cada encabezado coincide con su capa y con la barra. */
function comprobarCuadros(cuadros: readonly Cuadro[], elegida: number, vueltas: number): void {
  const esperadas = Array.from({ length: HORAS_ANIMADAS }, (_, k) => elegida + (k + 1) * HORA);
  const vistas = cuadros.map((c) => validez(VALIDEZ_CAPA, c.capa));
  expect(vistas.slice(0, vueltas * HORAS_ANIMADAS).map((v) => (v === null ? '-' : iso(v))), 'cuadros de las vueltas').toEqual(
    Array.from({ length: vueltas }, () => esperadas).flat().map(iso),
  );
  vistas.forEach((v, i) => {
    expect(v, `cuadro ${String(i)} en orden`).toBe(esperadas[i % HORAS_ANIMADAS]);
  });
  for (const c of cuadros) {
    const v = validez(VALIDEZ_CAPA, c.capa) ?? 0;
    expect(c.validezUtc, 'la validez del encabezado es la de la capa').toBe(iso(v));
    expect(c.horaUtc, 'la hora elegida es la de la capa').toBe(iso(v));
    expect(c.cargando).toBe('no');
    expect(c.etiqueta).toBe('Pronóstico');
    expect(c.hora).toContain(`Válido ${diaHoraArgentina(v)} · ${horaUtc(v)}`);
    expect(c.salida, 'la barra muestra la hora de la capa').toBe(diaHoraArgentina(v));
  }
}

/**
 * Hasta la pausa, todo lo pedido cae entre H y H+6, nada se pide dos veces y
 * la segunda vuelta no pide nada.
 */
function comprobarPedidos(todos: readonly Pedido[], pausa: number, elegida: number, cuadros: readonly Cuadro[]): void {
  const pedidos = todos.filter((p) => p.cuando < pausa);
  const fuera = pedidos.filter((p) => p.validez < elegida || p.validez > elegida + HORAS_ANIMADAS * HORA);
  expect(fuera.map((p) => p.url), 'pedidos fuera de la ventana de la precarga').toEqual([]);
  const vistos = new Set<string>();
  const repetidos: string[] = [];
  for (const p of pedidos) {
    const clave = `${p.metodo} ${p.url} ${p.rango}`;
    if (vistos.has(clave)) repetidos.push(clave);
    vistos.add(clave);
  }
  expect(repetidos, 'archivos o rangos pedidos dos veces').toEqual([]);
  const finPrimeraVuelta = cuadros[HORAS_ANIMADAS - 1]?.cuando ?? 0;
  expect(
    pedidos.filter((p) => p.cuando > finPrimeraVuelta).map((p) => `${p.metodo} ${p.url} ${p.rango}`),
    'pedidos en la segunda vuelta',
  ).toEqual([]);
}

test.describe('animación de las próximas 6 horas de pronóstico', () => {
  test('WRF de prueba: dos vueltas en orden, con el encabezado de cada cuadro, sin pedir nada dos veces', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await servirRayos(context, HOST_DATOS);
    await servirWrf(context, HOST_DATOS);
    const pedidos = registrarPedidos(page);
    await abrir(page);
    await elegir(page, 'WRF SMN');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    // La tercera hora de pronóstico: sus 6 siguientes tienen paso de 1 h y no pasa «ahora» durante la prueba.
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    const elegida = Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '');
    await expect(page.locator('#encabezado')).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });
    await esperarHora(page, elegida);

    const { cuadros, pausa } = await reproducir(page, 2, 60_000);
    test.info().annotations.push({ type: 'hora elegida', description: iso(elegida) });
    comprobarCuadros(cuadros, elegida, 2);
    comprobarPedidos(pedidos, pausa, elegida, cuadros);
    expect(
      pedidos.filter((p) => p.cuando < pausa).length,
      'la hora elegida y las 6 siguientes, una vez cada una',
    ).toBe(HORAS_ANIMADAS + 1);
  });

  test('desde lo observado, «Próximas 6 h» pasa a la primera hora de pronóstico y anima las 6 siguientes', async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);
    // Cerca de la hora en punto, la primera hora de pronóstico saldría del eje durante la prueba.
    const falta = HORA - (Date.now() % HORA);
    if (falta < 2 * 60_000) await page.waitForTimeout(falta + 5_000);
    await servirRayos(context, HOST_DATOS);
    const { corrida } = await servirWrf(context, HOST_DATOS);
    const pedidos = registrarPedidos(page);
    await abrir(page);
    const etiqueta = page.locator('#encabezado .etiqueta');
    await expect(etiqueta).toHaveText('Observado');
    await elegir(page, 'WRF SMN');
    // Espera a que la barra tenga las horas del WRF: las de la corrida de prueba posteriores a ahora.
    const horasWrf = Array.from({ length: 72 }, (_, h) => corrida.getTime() + (h + 1) * HORA);
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    const futuras = horasWrf.filter((t) => t > Date.now()).length;
    const rango = page.locator('#barra-tiempo input[type=range]');
    await expect(rango).toHaveAttribute('max', String(corte + futuras - 1), { timeout: 30_000 });
    await expect(etiqueta).toHaveText('Observado');
    const primera = horasWrf.find((t) => t > Date.now()) ?? 0;

    const { cuadros, pausa } = await reproducir(page, 2, 60_000);
    test.info().annotations.push({ type: 'primera hora de pronóstico', description: iso(primera) });
    comprobarCuadros(cuadros, primera, 2);
    comprobarPedidos(pedidos, pausa, primera, cuadros);
    // La primera hora de pronóstico es la elegida: no se anima, y su archivo no se llega a pedir.
    const pedidas = pedidos.filter((p) => p.cuando < pausa).map((p) => iso(p.validez));
    expect(pedidas.sort(), 'las 6 siguientes, una vez cada una').toEqual(
      Array.from({ length: HORAS_ANIMADAS }, (_, k) => iso(primera + (k + 1) * HORA)),
    );
    await expect(page.getByRole('button', { name: 'Reproducir lo observado' })).toBeEnabled();
  });

  test('los botones de la barra no se corren al reproducir ni al pausar', async ({ page }) => {
    // En el celular, también a 430 px: ahí la hora entraba al lado de los botones
    // con «Pausar» y no con «Observado», y los botones subían o bajaban.
    const anchos = test.info().project.name === 'celular' ? [390, 430] : [page.viewportSize()?.width ?? 1280];
    const alto = page.viewportSize()?.height ?? 800;
    for (const ancho of anchos) {
      await page.setViewportSize({ width: ancho, height: alto });
      await abrir(page);
      const antes = await cajasBotones(page);
      for (const [boton, cuando] of [
        ['Reproducir lo observado', 'animando lo observado'],
        [`Reproducir las próximas ${String(HORAS_ANIMADAS)} h`, 'animando el pronóstico'],
        ['Pausar', 'en pausa'],
      ] as const) {
        await page.getByRole('button', { name: boton }).click();
        expect(await cajasBotones(page), `${String(ancho)} px, ${cuando}: lugar y tamaño de cada botón`).toEqual(antes);
      }
    }
  });

  test('ECMWF IFS, precipitación: dos vueltas en orden, sin pedir dos veces ningún rango de los .om', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const pedidos = registrarPedidos(page);
    await abrir(page);
    const meta = await pedirMetadatosCorrida('ecmwf_ifs');
    const horas = meta.horasValidez.map((h) => h.getTime()).sort((a, b) => a - b);
    // Una hora al menos 2 h adelante, así no pasa «ahora» durante la prueba, con sus 6 siguientes cada 1 h.
    const elegida = horas.find(
      (t, i) =>
        t >= Date.now() + 2 * HORA &&
        Array.from({ length: HORAS_ANIMADAS }, (_, k) => horas[i + k + 1]).every((s, k) => s === t + (k + 1) * HORA),
    );
    if (elegida === undefined) throw new Error('la corrida no tiene 7 horas seguidas con paso de 1 h');
    // El índice se cuenta desde el final de la barra: así no hace falta pasar por otra hora antes.
    const rango = page.locator('#barra-tiempo input[type=range]');
    const ultimo = Number(await rango.getAttribute('max'));
    await rango.fill(String(ultimo - horas.filter((t) => t > elegida).length));
    await esperarHora(page, elegida);

    const { cuadros, pausa } = await reproducir(page, 2, 240_000);
    test.info().annotations.push(
      { type: 'hora elegida', description: iso(elegida) },
      { type: 'pedidos a S3 hasta la pausa', description: String(pedidos.filter((p) => p.cuando < pausa).length) },
    );
    comprobarCuadros(cuadros, elegida, 2);
    comprobarPedidos(pedidos, pausa, elegida, cuadros);
    // De cada archivo se baja solo la zona de la vista: unos pocos pedidos por
    // hora. La grilla del mundo eran 23 (medido el 30/12/2026).
    const porHora = new Map<number, number>();
    for (const p of pedidos.filter((q) => q.cuando < pausa)) porHora.set(p.validez, (porHora.get(p.validez) ?? 0) + 1);
    expect(Math.max(...porHora.values()), 'pedidos de una hora, con la zona de la vista').toBeLessThanOrEqual(
      PEDIDOS_POR_HORA_CON_ZONA,
    );
  });

  test('al mover el mapa en la misma hora, la capa cubre la vista nueva', async ({ page }) => {
    test.skip(test.info().project.name === 'celular', 'arrastra el mapa con el mouse');
    // La capa lee la zona fijada al pedir cada tile, y MapLibre no vuelve a pedir
    // los que ya tiene: al soltar el mapa, si la zona nueva sale de la anterior,
    // la capa vuelve a pedir sus tiles. GFS, temperatura: la capa pinta todo.
    await abrir(page);
    await elegir(page, 'GFS');
    await elegir(page, 'Temperatura');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    await esperarHora(page, Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? ''));

    // Un arrastre de 860 px hacia el oeste, que termina sobre el mapa, lejos del panel.
    await page.mouse.move(1240, 400);
    await page.mouse.down();
    await page.mouse.move(380, 400, { steps: 20 });
    await page.mouse.up();

    // Un rectángulo de la vista nueva, a la derecha de lo que se veía antes y de
    // los paneles: con la capa y sin ella, la imagen tiene que cambiar.
    const recorte = { x: 680, y: 300, width: 220, height: 180 };
    const opacidad = page.getByRole('slider', { name: 'Opacidad de la capa de pronóstico' });
    const foto = async (valor: string): Promise<Buffer> => {
      await opacidad.fill(valor);
      await page.waitForTimeout(500);
      return page.screenshot({ clip: recorte });
    };
    await expect
      .poll(async () => (await foto('75')).equals(await foto('0')), {
        message: 'la capa cubre la vista nueva',
        timeout: 60_000,
      })
      .toBe(false);
  });

  test('en la última hora de la corrida el botón queda deshabilitado', async ({ page, context }) => {
    test.setTimeout(120_000);
    await servirRayos(context, HOST_DATOS);
    const { corrida } = await servirWrf(context, HOST_DATOS);
    await abrir(page);
    await expect(page.getByRole('button', { name: 'Reproducir lo observado' })).toBeEnabled();
    await elegir(page, 'WRF SMN');
    const rango = page.locator('#barra-tiempo input[type=range]');
    await rango.fill((await rango.getAttribute('max')) ?? '0');
    await expect(page.locator('#encabezado')).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });
    // Ya con las horas del WRF en la barra: la última es la de las 72 h.
    await rango.fill((await rango.getAttribute('max')) ?? '0');
    await expect(page.locator('#encabezado')).toHaveAttribute('data-hora-utc', iso(corrida.getTime() + 72 * HORA));
    await expect(page.getByRole('button', { name: 'No hay horas para animar en las próximas 6 h' })).toBeDisabled();
  });

  test('si una hora no carga, la animación se pausa en la anterior y avisa, y esa hora no queda como vista', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await servirRayos(context, HOST_DATOS);
    const { fallan } = await servirWrf(context, HOST_DATOS);
    await abrir(page);
    await elegir(page, 'WRF SMN');
    const encabezado = page.locator('#encabezado');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    // La hora elegida se lee enseguida: su capa se pide 300 ms después y la precarga, cuando se ve.
    const elegida = Date.parse((await encabezado.getAttribute('data-hora-utc')) ?? '');
    const rota = elegida + 3 * HORA;
    fallan.add(rota);
    await expect(encabezado).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });
    await esperarHora(page, elegida);

    await registrarCuadros(page);
    await page.getByRole('button', { name: 'Reproducir las próximas 6 h' }).click();
    await expect(page.locator('#barra-tiempo')).toHaveAttribute('data-reproduciendo', 'no', { timeout: 30_000 });
    const aviso = encabezado.locator('.aviso');
    await expect(aviso).toContainText('La animación quedó en pausa');
    await expect(aviso).toContainText(`de las ${diaHoraArgentina(rota)}`);
    const cuadros = await leerCuadros(page);
    expect(cuadros.map((c) => iso(validez(VALIDEZ_CAPA, c.capa) ?? 0)), 'se para en la hora anterior').toEqual([
      iso(elegida + HORA),
      iso(elegida + 2 * HORA),
    ]);
    await expect(encabezado).toHaveAttribute('data-validez-utc', iso(elegida + 2 * HORA));

    // A mano, a la hora que no carga: el aviso lo dice y el mapa sigue en la anterior,
    // también después de que el mapa se vuelve a dibujar.
    const anterior = (await page.locator('html').getAttribute('data-capa-om')) ?? '';
    await page.getByRole('button', { name: 'Paso siguiente' }).click();
    await expect(encabezado).toHaveAttribute('data-hora-utc', iso(rota));
    await expect(aviso).toContainText('No se pudo cargar la capa de pronóstico', { timeout: 30_000 });
    await abrirCapas(page);
    await page.getByRole('slider', { name: 'Opacidad de la capa de pronóstico' }).fill('50');
    await cerrarCapas(page);
    await page.waitForTimeout(3_000);
    await expect(page.locator('html')).toHaveAttribute('data-capa-om', anterior);
    await expect(encabezado).toHaveAttribute('data-validez-utc', iso(elegida + 2 * HORA));
    await expect(aviso).toContainText('No se pudo cargar la capa de pronóstico');
  });
});
