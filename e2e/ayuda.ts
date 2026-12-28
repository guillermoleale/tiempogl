import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { type BrowserContext, expect, type Page } from '@playwright/test';

// Pasos que cambian entre escritorio y celular. En el celular, los selectores
// están detrás del botón «Capas», el panel del punto empieza plegado y, abierto,
// ocupa el lugar del mapa y de los selectores.

/** Mismo ancho que CONSULTA_CELULAR de src/ui/celular.ts. */
const ANCHO_CELULAR = 700;

/** Un texto fijo, listo para usar dentro de una expresión regular. */
export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

export function esCelular(page: Page): boolean {
  return (page.viewportSize()?.width ?? Infinity) <= ANCHO_CELULAR;
}

async function panelPlegado(page: Page): Promise<boolean> {
  return page.locator('#panel-punto').evaluate((panel) => panel.classList.contains('plegado'));
}

/** Abre el panel del punto. En el celular, con los selectores abiertos, el panel no está a la vista: se cierran. */
export async function abrirPanel(page: Page): Promise<void> {
  await cerrarCapas(page);
  if (await panelPlegado(page)) await page.locator('#panel-punto').getByRole('button', { name: 'Mostrar' }).click();
  await expect(page.locator('#panel-punto')).not.toHaveClass(/plegado/);
}

export async function plegarPanel(page: Page): Promise<void> {
  if (!(await panelPlegado(page))) await page.locator('#panel-punto').getByRole('button', { name: 'Ocultar' }).click();
  await expect(page.locator('#panel-punto')).toHaveClass(/plegado/);
}

/** Deja a la vista los selectores de satélite, modelo y capa. */
export async function abrirCapas(page: Page): Promise<void> {
  if (!esCelular(page)) return;
  await plegarPanel(page);
  const boton = page.locator('#boton-capas');
  if ((await boton.getAttribute('aria-expanded')) !== 'true') await boton.click();
  await expect(page.locator('#pronostico')).toBeVisible();
}

/**
 * Un clic en el mapa, en un lugar que no tape ningún panel: el preferido si está
 * libre, y si no, el primero libre de una grilla sobre la ventana.
 */
export async function clicEnElMapa(page: Page, preferido: { x: number; y: number }): Promise<void> {
  const punto = await page.evaluate((pref) => {
    const libre = (x: number, y: number): boolean =>
      document.elementFromPoint(x, y)?.classList.contains('maplibregl-canvas') === true;
    if (libre(pref.x, pref.y)) return pref;
    for (let fy = 0.2; fy < 0.9; fy += 0.04) {
      for (let fx = 0.2; fx < 0.9; fx += 0.1) {
        const x = Math.round(innerWidth * fx);
        const y = Math.round(innerHeight * fy);
        if (libre(x, y)) return { x, y };
      }
    }
    return null;
  }, preferido);
  expect(punto, 'hay un lugar del mapa sin paneles encima').not.toBeNull();
  if (punto !== null) await page.mouse.click(punto.x, punto.y);
}

/** Vuelve a ocultar los selectores, que en el celular tapan parte del mapa. */
export async function cerrarCapas(page: Page): Promise<void> {
  if (!esCelular(page)) return;
  const boton = page.locator('#boton-capas');
  if ((await boton.getAttribute('aria-expanded')) === 'true') await boton.click();
  await expect(page.locator('#controles')).toBeHidden();
}

export interface Zona {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Un rectángulo del mapa sin paneles encima. En escritorio, el dado; en el
 * celular, el hueco entre los paneles de arriba y los de abajo.
 */
export async function zonaDelMapa(page: Page, escritorio: Zona): Promise<Zona> {
  if (!esCelular(page)) return escritorio;
  const zona = await page.evaluate(() => {
    const cajas = (ids: string[]): DOMRect[] =>
      ids
        .map((id) => document.getElementById(id))
        .filter((nodo): nodo is HTMLElement => nodo !== null && nodo.getClientRects().length > 0)
        .map((nodo) => nodo.getBoundingClientRect());
    const desde = Math.max(...cajas(['encabezado', 'estado-fuentes', 'boton-capas']).map((c) => c.bottom));
    const hasta = Math.min(...cajas(['controles', 'panel-punto', 'leyenda']).map((c) => c.top));
    return { x: 6, y: Math.ceil(desde) + 4, width: innerWidth - 12, height: Math.floor(hasta - desde) - 8 };
  });
  expect(zona.height, 'el mapa tiene lugar a la vista').toBeGreaterThan(100);
  return zona;
}

const PASO_RAYOS_MS = 10 * 60_000;

/** Inicio de ventana en el formato de los nombres de archivo: 20261223T0940Z. */
function nombreVentana(t: number): string {
  const iso = new Date(t).toISOString();
  return `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`;
}

/** Rayos de prueba cerca de Rosario, como [latitud, longitud, segundos, calidad]. */
export const RAYOS_DE_PRUEBA = [
  [-32.95, -60.65, 5, 0],
  [-33.1, -60.8, 120, 0],
  [-32.8, -60.5, 400, 1],
] as const;

/**
 * Sirve rayos de prueba en lugar del bucket de datos, con el mismo formato que
 * publica el trabajo programado: ventanas de las últimas 3 h, salvo las dos más
 * recientes, como si el trabajo todavía no las hubiera armado. Devuelve los
 * inicios de ventana pedidos.
 */
export async function servirRayos(contexto: BrowserContext, host: string): Promise<string[]> {
  const pedidas: string[] = [];
  await contexto.route(`${host}/**`, async (ruta) => {
    // Las ventanas se calculan en cada pedido, con la misma hora que usa la página.
    const ahora = Math.floor(Date.now() / PASO_RAYOS_MS) * PASO_RAYOS_MS;
    const inicios: number[] = [];
    for (let t = ahora - 3 * 3_600_000; t <= ahora - 2 * PASO_RAYOS_MS; t += PASO_RAYOS_MS) inicios.push(t);
    const nombre = /\/rayos\/([^/]+)\.json$/.exec(ruta.request().url())?.[1];
    if (nombre === 'ultimo') {
      await ruta.fulfill({
        json: {
          fuente: 'NOAA',
          satelite: 'GOES-19',
          producto: 'GLM-L2-LCFA',
          region: { latMin: -57, latMax: -11.5, lonMin: -95, lonMax: -35.5 },
          pasoMin: 10,
          archivosEsperados: 30,
          generado: new Date().toISOString().slice(0, 19) + 'Z',
          ventanas: inicios.map((t) => ({
            inicio: new Date(t).toISOString().slice(0, 19) + 'Z',
            archivos: 30,
            rayos: RAYOS_DE_PRUEBA.length,
          })),
        },
        headers: { 'access-control-allow-origin': '*' },
      });
      return;
    }
    const inicio = inicios.find((t) => nombreVentana(t) === nombre);
    if (inicio === undefined) {
      await ruta.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } });
      return;
    }
    pedidas.push(new Date(inicio).toISOString());
    await ruta.fulfill({
      json: {
        inicio: new Date(inicio).toISOString().slice(0, 19) + 'Z',
        fin: new Date(inicio + PASO_RAYOS_MS).toISOString().slice(0, 19) + 'Z',
        archivos: 30,
        archivosEsperados: 30,
        rayos: RAYOS_DE_PRUEBA,
      },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  return pedidas;
}

const HORA_MS = 3_600_000;
const SIN_CORS = { 'access-control-allow-origin': '*' };

/** Corrida de prueba del WRF: la anterior a la última hora múltiplo de 6, como si la última no hubiera llegado. */
export function corridaWrfDePrueba(ahora: number): Date {
  return new Date(Math.floor(ahora / (6 * HORA_MS)) * 6 * HORA_MS - 6 * HORA_MS);
}

/**
 * Valor de prueba en todas las celdas de una hora: la temperatura, 20 °C más una
 * décima por hora de pronóstico; la lluvia, 0,01 mm más una centésima por hora.
 * Así cada hora tiene un valor propio.
 */
export function valorWrfDePrueba(variable: string, horas: number): number {
  return variable === 'temperature_2m' ? 20 + horas / 10 : 0.01 + horas / 100;
}

/**
 * Archivo de prueba con el formato del trabajo programado: la proyección del WRF
 * del SMN y 101 × 101 celdas de 4 km centradas en la de Rosario, con el mismo valor.
 */
function archivoWrfDePrueba(variable: string, corrida: Date, validez: Date): Buffer {
  const nx = 101;
  const ny = 101;
  const cabecera = {
    formato: 'tiempogl-rejilla-1',
    variable,
    unidad: variable === 'temperature_2m' ? '°C' : 'mm',
    corrida: `${corrida.toISOString().slice(0, 19)}Z`,
    validez: `${validez.toISOString().slice(0, 19)}Z`,
    nx,
    ny,
    x0: 404_000 - 50 * 4000,
    y0: 220_000 - 50 * 4000,
    dx: 4000,
    dy: 4000,
    proyeccion: {
      tipo: 'lambert_conformal_conic',
      paralelos: [-35, -35],
      meridianoCentral: -65,
      latitudOrigen: -34.9999885559082,
      radioTierra: 6_370_000,
    },
    escala: 0.01,
    sinDato: -32768,
  };
  const entero = Math.round(valorWrfDePrueba(variable, (validez.getTime() - corrida.getTime()) / HORA_MS) * 100);
  const texto = Buffer.from(JSON.stringify(cabecera));
  const largo = Buffer.alloc(4);
  largo.writeUInt32LE(texto.length);
  const n = nx * ny;
  const datos = Buffer.alloc(2 * n);
  datos.fill(entero & 0xff, 0, n);
  datos.fill((entero >> 8) & 0xff, n);
  return gzipSync(Buffer.concat([largo, texto, datos]));
}

const ARCHIVO_WRF =
  /\/wrf\/(\d{4})\/(\d\d)\/(\d\d)\/(\d\d)(\d\d)Z\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)\/([a-z0-9_]+)\.gz$/;

/**
 * Sirve un WRF de prueba en lugar del bucket de datos: el índice y un archivo por
 * hora y variable, con el formato que publica el trabajo programado. La corrida
 * queda fija desde que se llama. Con `caido`, responde 500 a todo. Devuelve las
 * URLs pedidas, la corrida y `fallan`: las horas de validez (en ms) cuyos
 * archivos responden 500, que la prueba puede llenar después. Va después de
 * `servirRayos`: Playwright prueba primero la última ruta registrada.
 */
export async function servirWrf(
  contexto: BrowserContext,
  host: string,
  caido = false,
): Promise<{ readonly pedidas: string[]; readonly corrida: Date; readonly fallan: Set<number> }> {
  const pedidas: string[] = [];
  const fallan = new Set<number>();
  const corrida = corridaWrfDePrueba(Date.now());
  await contexto.route(`${host}/wrf/**`, async (ruta) => {
    const url = ruta.request().url();
    pedidas.push(url);
    if (caido) {
      await ruta.fulfill({ status: 500, headers: SIN_CORS });
      return;
    }
    if (url.endsWith('/wrf/ultimo.json')) {
      const iso = (t: number): string => `${new Date(t).toISOString().slice(0, 19)}Z`;
      await ruta.fulfill({
        json: {
          fuente: 'SMN · WRF determinístico 4 km, datos abiertos en AWS',
          licencia: 'CC BY 2.5 AR',
          corrida: iso(corrida.getTime()),
          publicada: iso(corrida.getTime() + 3 * HORA_MS),
          horas: Array.from({ length: 72 }, (_, h) => iso(corrida.getTime() + (h + 1) * HORA_MS)),
          variables: ['precipitation', 'temperature_2m'],
        },
        headers: SIN_CORS,
      });
      return;
    }
    const m = ARCHIVO_WRF.exec(url);
    if (m === null) {
      await ruta.fulfill({ status: 404, headers: SIN_CORS });
      return;
    }
    const [ca = 0, cm = 1, cd = 1, ch = 0, cmin = 0, va = 0, vm = 1, vd = 1, vh = 0, vmin = 0] = m
      .slice(1, 11)
      .map(Number);
    const validez = new Date(Date.UTC(va, vm - 1, vd, vh, vmin));
    if (fallan.has(validez.getTime())) {
      await ruta.fulfill({ status: 500, headers: SIN_CORS });
      return;
    }
    await ruta.fulfill({
      body: archivoWrfDePrueba(m[11] ?? '', new Date(Date.UTC(ca, cm - 1, cd, ch, cmin)), validez),
      contentType: 'application/octet-stream',
      headers: SIN_CORS,
    });
  });
  return { pedidas, corrida, fallan };
}

/** Verificación de prueba: el archivo publicado el 24/12/2026, con ICON sin el día 7. */
export interface VerificacionDePrueba {
  readonly calculado: string;
  readonly ventanas: readonly {
    readonly dias: number;
    readonly desde: string;
    readonly hasta: string;
    readonly modelos: Readonly<
      Record<string, readonly { dia: number; ema: number | null; sesgo: number | null; casos: number }[]>
    >;
  }[];
}

/**
 * Sirve la verificación de Rosario Aero en lugar del bucket de datos, con el
 * formato que publica el trabajo programado. «Al día»: calculada hace 1 h.
 * «Vieja»: hace 3 días. «Caída»: responde 500. Solo toma verificacion/: los
 * rayos y el WRF siguen con sus propias rutas. Va después de `servirRayos`.
 */
export async function servirVerificacion(
  contexto: BrowserContext,
  host: string,
  modo: 'al dia' | 'vieja' | 'caida' = 'al dia',
): Promise<VerificacionDePrueba> {
  const archivo = new URL('../src/sources/verificacion.ejemplo.json', import.meta.url);
  const ejemplo = JSON.parse(readFileSync(archivo, 'utf-8')) as VerificacionDePrueba;
  const atras = modo === 'vieja' ? 3 * 24 * HORA_MS : HORA_MS;
  const datos = { ...ejemplo, calculado: `${new Date(Date.now() - atras).toISOString().slice(0, 19)}Z` };
  await contexto.route(`${host}/verificacion/**`, async (ruta) => {
    if (modo === 'caida') {
      await ruta.fulfill({ status: 500, headers: SIN_CORS });
      return;
    }
    await ruta.fulfill({ json: datos, headers: SIN_CORS });
  });
  return datos;
}

/** Una hora del modelo propio de prueba, como la publica el trabajo programado. */
export interface HoraPropiaDePrueba {
  readonly hora: string;
  readonly dia: number;
  readonly valor: number;
}

const MODELOS_PROPIO = [
  'ecmwf_ifs025',
  'ecmwf_ifs',
  'ecmwf_aifs025_single',
  'gfs_global',
  'icon_global',
  'gem_global',
  'jma_gsm',
  'meteofrance_arpege_world',
  'cma_grapes_global',
];

function isoSinMilisegundos(t: number): string {
  return `${new Date(t).toISOString().slice(0, 19)}Z`;
}

/**
 * Sirve el modelo propio en lugar del bucket de datos. El ajuste es el del archivo
 * publicado el 24/12/2026, pero con los días 4 a 7 fuera de la compuerta. Las horas
 * llegan para los 7 días, con valor: el sitio tiene que decidir con la compuerta, no
 * con las horas que trae el archivo. «Al día»: publicado hace 1 h. «Vieja»: hace 13 h.
 * «Caída»: responde 500. Va después de `servirRayos`.
 */
export async function servirPropio(
  contexto: BrowserContext,
  host: string,
  modo: 'al dia' | 'vieja' | 'caida' = 'al dia',
): Promise<HoraPropiaDePrueba[]> {
  const archivo = new URL('../src/sources/propio.ejemplo-v2.json', import.meta.url);
  const ejemplo = JSON.parse(readFileSync(archivo, 'utf-8')) as Record<string, unknown>;
  const ajuste = ejemplo['ajuste'] as { dias: Record<string, unknown>[] } & Record<string, unknown>;
  const ahora = Date.now();
  // Los días 1 a 3 pasan, con el ajuste del día 3 del ejemplo (regresión con constante por hora).
  const tres = ajuste.dias.find((d) => Number(d['dia']) === 3) ?? {};
  const dias = ajuste.dias.map((d) =>
    Number(d['dia']) >= 4
      ? {
          ...d,
          pasa: false,
          pesos: null,
          constante: null,
          motivo: 'ningún método le gana al mejor modelo solo en todos los meses, al comienzo y al final del día',
          compuerta: { ...(d['compuerta'] as Record<string, unknown>), pasa: false },
        }
      : { ...tres, dia: d['dia'] },
  );
  const corrida = corridaWrfDePrueba(ahora).getTime();
  const fin = corrida + 7 * 24 * HORA_MS;
  const horas: HoraPropiaDePrueba[] = [];
  for (let t = Math.floor(ahora / HORA_MS) * HORA_MS - 2 * HORA_MS, i = 0; t <= fin; t += HORA_MS, i++) {
    const dia = Math.max(1, Math.ceil((t - corrida) / (24 * HORA_MS)));
    horas.push({ hora: isoSinMilisegundos(t), dia, valor: Math.round((6 + dia * 3 + (i % 7) * 0.7) * 10) / 10 });
  }
  const publicado = ahora - (modo === 'vieja' ? 13 : 1) * HORA_MS;
  const datos = {
    ...ejemplo,
    publicado: isoSinMilisegundos(publicado),
    ajuste: { ...ajuste, calculado: isoSinMilisegundos(ahora - 2 * 24 * HORA_MS), vigente: true, dias },
    corridas: MODELOS_PROPIO.map((modelo) => ({ modelo, inicio: isoSinMilisegundos(corrida), fin: isoSinMilisegundos(fin) })),
    sinCorrida: [],
    horas: horas.map((h) => ({
      ...h,
      entradas: MODELOS_PROPIO.map((modelo) => ({ modelo, corrida: isoSinMilisegundos(corrida), valor: h.valor })),
    })),
  };
  // Solo el archivo del panel: el del mapa tiene su propia ruta (`servirPropioMapa`).
  await contexto.route(`${host}/propio/rosario.json`, async (ruta) => {
    if (modo === 'caida') {
      await ruta.fulfill({ status: 500, headers: SIN_CORS });
      return;
    }
    await ruta.fulfill({ json: datos, headers: SIN_CORS });
  });
  return horas;
}

/** Zona del modelo propio en el mapa: la que publica el trabajo, 43 × 35 celdas de 0,1° con Rosario Aero en una. */
export const ZONA_PROPIO_MAPA = { oeste: -62.516667, sur: -34.85, este: -58.216667, norte: -31.35, nx: 43, ny: 35, paso: 0.1 };

/** Valor de prueba del modelo propio en todas las celdas de una hora, en m/s: 3 m/s más 0,01 por hora desde la base. */
export function valorPropioMapaDePrueba(horas: number): number {
  return 3 + horas / 100;
}

/** Archivo de prueba del modelo propio: la grilla en grados de la zona, con el mismo valor en todas las celdas. */
function archivoPropioMapaDePrueba(base: Date, validez: Date, publicado: string, dia: number): Buffer {
  const z = ZONA_PROPIO_MAPA;
  const cabecera = {
    formato: 'tiempogl-rejilla-1',
    fuente: 'Modelo propio (experimental), cálculo de tiempogl',
    variable: 'wind_speed_10m',
    unidad: 'm/s',
    corrida: isoSinMilisegundos(base.getTime()),
    validez: isoSinMilisegundos(validez.getTime()),
    publicado,
    dia,
    metodo: 'promedio',
    entradas: MODELOS_PROPIO.map((modelo) => ({ modelo, corrida: isoSinMilisegundos(base.getTime()) })),
    nx: z.nx,
    ny: z.ny,
    x0: z.oeste + z.paso / 2,
    y0: z.sur + z.paso / 2,
    dx: z.paso,
    dy: z.paso,
    proyeccion: { tipo: 'latlon' },
    escala: 0.01,
    sinDato: -32768,
  };
  const entero = Math.round(valorPropioMapaDePrueba((validez.getTime() - base.getTime()) / HORA_MS) * 100);
  const texto = Buffer.from(JSON.stringify(cabecera));
  const largo = Buffer.alloc(4);
  largo.writeUInt32LE(texto.length);
  const n = z.nx * z.ny;
  const datos = Buffer.alloc(2 * n);
  datos.fill(entero & 0xff, 0, n);
  datos.fill((entero >> 8) & 0xff, n);
  return gzipSync(Buffer.concat([largo, texto, datos]));
}

const ARCHIVO_PROPIO_MAPA =
  /\/propio\/mapa\/\d{4}\/\d\d\/\d\d\/\d{4}Z\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)\/wind_speed_10m\.gz$/;

/** Modelo propio en el mapa de prueba: base de los días, horas publicadas y archivos pedidos. */
export interface PropioMapaDePrueba {
  readonly base: Date;
  readonly publicado: Date;
  /** Hora que nombra la carpeta: la de publicación sin los segundos. */
  readonly carpeta: Date;
  readonly horas: readonly { readonly hora: Date; readonly dia: number }[];
  readonly pedidas: string[];
}

/**
 * Sirve el modelo propio del mapa en lugar del bucket de datos, con el formato
 * que publica el trabajo: los días 1 a 3 pasan la compuerta del panel pero
 * no la de traslado; los días 4 a 7 pasan las dos. Hay archivo a las 00, 06, 12 y
 * 18 UTC de los días 4 a 6. La base de los días es la corrida de prueba del WRF.
 * «Al día»: publicado hace 1 h. «Caída»: responde 500. Va después de `servirRayos`.
 */
export async function servirPropioMapa(
  contexto: BrowserContext,
  host: string,
  modo: 'al dia' | 'caida' = 'al dia',
): Promise<PropioMapaDePrueba> {
  const ahora = Date.now();
  const base = corridaWrfDePrueba(ahora);
  // Con segundos, como el trabajo: la carpeta lleva solo hasta los minutos.
  const publicado = new Date(Math.floor((ahora - HORA_MS) / 60_000) * 60_000 + 3000);
  const horas: { hora: Date; dia: number }[] = [];
  for (let t = base.getTime() + 6 * HORA_MS; t <= base.getTime() + 7 * 24 * HORA_MS; t += 6 * HORA_MS) {
    const dia = Math.ceil((t - base.getTime()) / (24 * HORA_MS));
    if (dia >= 4 && dia <= 6) horas.push({ hora: new Date(t), dia });
  }
  const dias = [1, 2, 3, 4, 5, 6, 7].map((dia) => ({
    dia,
    metodo: 'promedio',
    modelos: MODELOS_PROPIO,
    constante: new Array<number>(24).fill(0),
    pesos: Object.fromEntries(MODELOS_PROPIO.map((m) => [m, new Array<number>(24).fill(1 / MODELOS_PROPIO.length)])),
    mejorModelo: 'ecmwf_aifs025_single',
    pasa: true,
    motivo: null,
    compuerta: { pasa: true, meses: 30, ganados: 30, mejoraMedia: 0.05, mejoraMinima: 0.005, desde: '2024-06', hasta: '2026-11' },
    traslado: {
      pasa: dia >= 4,
      meses: 30,
      ganados: dia >= 4 ? 30 : 23,
      mejoraMedia: 0.05,
      mejoraMinima: dia >= 4 ? 0.01 : -0.02,
      desde: '2024-06',
      hasta: '2026-11',
    },
    enMapa: dia >= 4,
  }));
  const p = publicado;
  const dos = (n: number): string => String(n).padStart(2, '0');
  const publicadoIso = isoSinMilisegundos(p.getTime());
  const datos = {
    version: 1,
    fuente: 'Modelo propio (experimental), cálculo de tiempogl',
    publicado: publicadoIso,
    carpeta: `propio/mapa/${String(p.getUTCFullYear())}/${dos(p.getUTCMonth() + 1)}/${dos(p.getUTCDate())}/${dos(p.getUTCHours())}${dos(p.getUTCMinutes())}Z`,
    variable: 'wind_speed_10m',
    unidad: 'm/s',
    ajuste: {
      version: 2,
      calculado: isoSinMilisegundos(ahora - 2 * 24 * HORA_MS),
      estacion: 'SAAR',
      entrenamiento: { desde: '2026-09-28', hasta: '2026-12-26', dias: 90, estaciones: 1, cobertura: 0.9 },
      vigente: true,
    },
    dias,
    corridas: MODELOS_PROPIO.map((modelo) => ({ modelo, dominio: modelo, inicio: isoSinMilisegundos(base.getTime()) })),
    sinCorrida: [],
    baseDias: isoSinMilisegundos(base.getTime()),
    zona: ZONA_PROPIO_MAPA,
    horas: horas.map((h) => ({ hora: isoSinMilisegundos(h.hora.getTime()), dia: h.dia })),
  };
  const pedidas: string[] = [];
  await contexto.route(`${host}/propio/mapa/**`, async (ruta) => {
    const url = ruta.request().url();
    pedidas.push(url);
    if (modo === 'caida') {
      await ruta.fulfill({ status: 500, headers: SIN_CORS });
      return;
    }
    if (url.endsWith('/propio/mapa/ultimo.json')) {
      await ruta.fulfill({ json: datos, headers: SIN_CORS });
      return;
    }
    const m = ARCHIVO_PROPIO_MAPA.exec(url);
    const [va = 0, vm = 1, vd = 1, vh = 0, vmin = 0] = (m?.slice(1, 6) ?? []).map(Number);
    const validez = new Date(Date.UTC(va, vm - 1, vd, vh, vmin));
    const hora = horas.find((h) => h.hora.getTime() === validez.getTime());
    if (m === null || hora === undefined) {
      await ruta.fulfill({ status: 404, headers: SIN_CORS });
      return;
    }
    await ruta.fulfill({
      body: archivoPropioMapaDePrueba(base, validez, publicadoIso, hora.dia),
      contentType: 'application/octet-stream',
      headers: SIN_CORS,
    });
  });
  return { base, publicado, carpeta: new Date(Math.floor(publicado.getTime() / 60_000) * 60_000), horas, pedidas };
}
