import { expect, type Page, test } from '@playwright/test';
import { ARCHIVO_LICENCIAS } from '../src/config';
import { HOST_S3 } from '../src/sources/openmeteo';
import { HOST_API } from '../src/sources/puntual';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirCapas, abrirPanel, cerrarCapas, clicEnElMapa, esCelular, escaparRegex, servirVerificacion } from './ayuda';

// Fase 6: prueba de humo del flujo completo, en escritorio y en celular.
//
// Recorre lo que hace una visita: satélite, una hora de pronóstico con su capa,
// cambio de modelo, clic en un punto, el panel con valores, la pestaña de
// probabilidad y la página «Acerca de los datos». En cada momento verifica que
// ningún panel tape a otro ni quede fuera de la ventana.

/** Los paneles que se ven sobre el mapa, y la atribución, que tiene que quedar a la vista. */
const PANELES = ['encabezado', 'estado-fuentes', 'boton-capas', 'controles', 'panel-punto', 'leyenda', 'barra-tiempo'];

interface Caja {
  readonly id: string;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

async function verSinSuperposiciones(page: Page, momento: string): Promise<void> {
  const cajas = await page.evaluate((ids) => {
    const nodos: [string, Element | null][] = ids.map((id) => [id, document.getElementById(id)]);
    nodos.push(['atribucion', document.querySelector('.maplibregl-ctrl-attrib')]);
    return nodos
      .filter((par): par is [string, Element] => par[1] !== null && par[1].getClientRects().length > 0)
      .map(([id, nodo]) => {
        const r = nodo.getBoundingClientRect();
        return { id, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
      });
  }, PANELES);
  const ventana = page.viewportSize() ?? { width: 0, height: 0 };
  const fuera = cajas.filter((c) => c.top < -1 || c.left < -1 || c.bottom > ventana.height + 1 || c.right > ventana.width + 1);
  expect(fuera.map((c) => c.id), `${momento}: paneles fuera de la ventana`).toEqual([]);
  const tapados: string[] = [];
  cajas.forEach((a: Caja, i) => {
    for (const b of cajas.slice(i + 1)) {
      const ancho = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const alto = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ancho > 1 && alto > 1) tapados.push(`${a.id} y ${b.id}`);
    }
  });
  expect(tapados, `${momento}: paneles que se tapan`).toEqual([]);
  expect(cajas.map((c) => c.id), `${momento}: el encabezado y la atribución están a la vista`).toEqual(
    expect.arrayContaining(['encabezado', 'atribucion', 'barra-tiempo']),
  );
}

async function abrir(page: Page): Promise<void> {
  const respuesta = await page.goto('./');
  expect(respuesta?.headers()['cross-origin-opener-policy']).toBe('same-origin');
  expect(respuesta?.headers()['cross-origin-embedder-policy']).toBe('require-corp');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
  expect(await page.evaluate(() => window.crossOriginIsolated), 'la página va aislada').toBe(true);
}

/** Lleva la barra a una hora de pronóstico y espera su capa. */
async function irAPronostico(page: Page, desdeElCorte: number): Promise<void> {
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte + desdeElCorte));
  const encabezado = page.locator('#encabezado');
  const hora = (await encabezado.getAttribute('data-hora-utc')) ?? '';
  await expect(encabezado).toHaveAttribute('data-validez-utc', hora, { timeout: 60_000 });
  await expect(encabezado).toHaveAttribute('data-cargando', 'no');
}

test.describe('flujo completo', () => {
  test.setTimeout(240_000);

  test('satélite, pronóstico, modelo, punto, panel y «Acerca»', async ({ page }) => {
    await abrir(page);
    const encabezado = page.locator('#encabezado');
    const panel = page.locator('#panel-punto');

    // Lo observado: la última imagen de satélite.
    await expect(encabezado).toHaveAttribute('data-tipo', 'observado');
    await expect(page.locator('html')).toHaveAttribute('data-hora-tile', /^\d{4}-/, { timeout: 30_000 });
    await verSinSuperposiciones(page, 'al abrir');

    // Una hora de pronóstico, con la capa de ECMWF IFS leída de S3.
    await irAPronostico(page, 6);
    await expect(encabezado).toHaveAttribute('data-tipo', 'pronostico');
    await expect(encabezado).toHaveAttribute('data-dominio', 'ecmwf_ifs');
    await expect(page.locator('html')).toHaveAttribute('data-capa-om', new RegExp(`^om://${escaparRegex(HOST_S3)}/`));
    await expect(page.locator('#leyenda .titulo')).toHaveText('Precipitación (mm/h)');

    // Cambio de modelo.
    await abrirCapas(page);
    await verSinSuperposiciones(page, 'con los selectores a la vista');
    await page.getByRole('radio', { name: 'GFS' }).check();
    await expect(encabezado).toHaveAttribute('data-dominio', /^ncep_gfs/, { timeout: 60_000 });
    await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 60_000 });
    await cerrarCapas(page);

    // Clic en un punto del mapa: el panel deja Rosario y trae los números de la API.
    await clicEnElMapa(page, { x: 820, y: 450 });
    await expect(panel).toHaveAttribute('data-punto', '');
    // En el celular, el punto elegido abre el panel; en escritorio ya está abierto.
    await expect(panel).not.toHaveClass(/plegado/);
    await abrirPanel(page);
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    await expect(panel.locator('td[data-dominio="ecmwf_ifs"][data-valor]:not([data-valor=""])').first()).toBeAttached();
    await verSinSuperposiciones(page, 'con el panel abierto');

    // La probabilidad de lluvia, del ensamble ECMWF.
    await panel.getByRole('tab', { name: 'Probabilidad de lluvia' }).click();
    await expect(panel).toHaveAttribute('data-variable', 'precipitation_probability');
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    await expect(panel.locator('thead th[data-dominio="ecmwf_ifs025_ensemble"]')).toBeAttached();

    // Más allá de 5 días el encabezado suma avisos: sigue sin tapar nada.
    const max = Number(await page.locator('#barra-tiempo input[type=range]').getAttribute('max'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(max - 1));
    await expect(encabezado).toHaveAttribute('data-tramo', 'largo');
    await verSinSuperposiciones(page, 'más allá de 5 días');

    // «Acerca de los datos», con las licencias de las librerías incluidas.
    await page.locator('.maplibregl-ctrl-attrib').getByRole('link', { name: 'Acerca de los datos' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acerca de los datos');
    const licencias = page.getByRole('link', { name: ARCHIVO_LICENCIAS });
    const url = await licencias.getAttribute('href');
    expect(url).not.toBeNull();
    const respuesta = await page.request.get(new URL(url ?? '', page.url()).toString());
    expect(respuesta.ok()).toBe(true);
    expect(await respuesta.text()).toContain('maplibre-gl');
  });

  test('en un celular chico tampoco se tapan los paneles', async ({ page }) => {
    test.skip(!esCelular(page), 'solo en el celular');
    await page.setViewportSize({ width: 360, height: 640 });
    await abrir(page);
    await verSinSuperposiciones(page, 'al abrir');
    await abrirCapas(page);
    await verSinSuperposiciones(page, 'con los selectores a la vista');
    await abrirPanel(page);
    await verSinSuperposiciones(page, 'con el panel abierto');
  });

  test('en un celular chico, con una fuente caída y más allá de 5 días, tampoco', async ({ page, context }) => {
    test.skip(!esCelular(page), 'solo en el celular');
    // El peor caso de alto: el aviso de fuentes y los avisos del encabezado a la vez.
    await context.route((url) => url.toString().startsWith(HOST_API), (ruta) => ruta.abort());
    await page.setViewportSize({ width: 360, height: 640 });
    await abrir(page);
    await expect(page.locator('#estado-fuentes [data-fuente="api"]')).toHaveAttribute('data-estado', 'caida', {
      timeout: 45_000,
    });
    const max = Number(await page.locator('#barra-tiempo input[type=range]').getAttribute('max'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(max - 1));
    await expect(page.locator('#encabezado')).toHaveAttribute('data-tramo', 'largo');
    await verSinSuperposiciones(page, 'con el aviso de fuentes');
    // El panel plegado no queda recortado: entra entera su cabecera, con el botón «Mostrar».
    const entera = await page
      .locator('#panel-punto')
      .evaluate((panel) => panel.clientHeight >= (panel.querySelector<HTMLElement>('.cabecera')?.offsetHeight ?? Infinity));
    expect(entera, 'la cabecera del panel plegado entra entera').toBe(true);
    await abrirCapas(page);
    await verSinSuperposiciones(page, 'con el aviso y los selectores');
    await abrirPanel(page);
    await verSinSuperposiciones(page, 'con el aviso y el panel');
  });

  test('en un celular chico, con el error medido en el aviso de confianza, tampoco', async ({ page, context }) => {
    test.skip(!esCelular(page), 'solo en el celular');
    // El encabezado más alto de la verificación: más allá de 7 días, la frase aclara hasta dónde se mide.
    // GFS llega a 16 días; ECMWF IFS, en las corridas de 06 y 18 UTC, a 6.
    await servirVerificacion(context, HOST_DATOS);
    await page.setViewportSize({ width: 360, height: 640 });
    await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await page.getByRole('radio', { name: 'Temperatura' }).check();
    await cerrarCapas(page);
    // El eje se alarga cuando llegan las horas de GFS: se espera a verlas en una hora de pronóstico.
    const rango = page.locator('#barra-tiempo input[type=range]');
    const encabezado = page.locator('#encabezado');
    await rango.fill(await page.locator('#barra-tiempo').getAttribute('data-corte') ?? '0');
    await expect(encabezado).toHaveAttribute('data-dominio', 'ncep_gfs013', { timeout: 60_000 });
    const max = Number(await rango.getAttribute('max'));
    await rango.fill(String(max - 1));
    await expect(encabezado).toHaveAttribute('data-tramo', 'largo');
    await expect(encabezado).toHaveAttribute('data-verificacion-dia', '7', { timeout: 60_000 });
    await expect(encabezado).toContainText('no se mide más allá de 7 días');
    await verSinSuperposiciones(page, 'con la frase del error medido');
    const entera = await page
      .locator('#panel-punto')
      .evaluate((panel) => panel.clientHeight >= (panel.querySelector<HTMLElement>('.cabecera')?.offsetHeight ?? Infinity));
    expect(entera, 'la cabecera del panel plegado entra entera').toBe(true);
    await abrirPanel(page);
    await verSinSuperposiciones(page, 'con la frase y el panel');
  });
});
