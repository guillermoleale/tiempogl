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
