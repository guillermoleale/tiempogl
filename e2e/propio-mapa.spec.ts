import { expect, type Page, test } from '@playwright/test';
import { HOST_DATOS } from '../src/sources/trabajos';
import {
  abrirCapas,
  abrirPanel,
  cerrarCapas,
  plegarPanel,
  servirPropioMapa,
  servirRayos,
  servirWrf,
  valorPropioMapaDePrueba,
  ZONA_PROPIO_MAPA,
} from './ayuda';

// Fase 8, etapa D: el modelo propio de viento en el mapa, al lado de las capas de
// viento de ECMWF IFS y GFS. El bucket de datos se reemplaza por un índice y
// archivos de prueba con el formato del trabajo programado: los días 1 a 3 no
// pasan la compuerta de traslado y hay archivo a las 00, 06, 12 y 18 UTC de los
// días 4 a 6. Que lo publicado coincida en Rosario Aero con la fórmula del panel y
// con los archivos de las fuentes lo prueba tests/test_propio_mapa_publicado.py en
// tiempogl-trabajos; que un día que no pasa no se publique, tests/test_propio_mapa.py.

const HORA_MS = 3_600_000;
const MODELO_PROPIO = 'Modelo propio (experimental)';

function iso(hora: Date): string {
  return `${hora.toISOString().slice(0, 19)}Z`;
}

async function elegir(page: Page, nombre: string): Promise<void> {
  await abrirCapas(page);
  await page.getByRole('radio', { name: nombre, exact: true }).check();
  await cerrarCapas(page);
}

async function abrir(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
}

/** Lleva la línea de tiempo a una hora de pronóstico del eje, contando pasos de 1 h desde el corte. */
async function irA(page: Page, hora: Date): Promise<void> {
  const barra = page.locator('#barra-tiempo');
  const rango = barra.locator('input[type=range]');
  const corte = Number(await barra.getAttribute('data-corte'));
  await rango.fill(String(corte));
  const encabezado = page.locator('#encabezado');
  await expect(encabezado).toHaveAttribute('data-tipo', 'pronostico');
  const primera = new Date((await encabezado.getAttribute('data-hora-utc')) ?? '').getTime();
  await rango.fill(String(corte + Math.round((hora.getTime() - primera) / HORA_MS)));
  await expect(encabezado).toHaveAttribute('data-hora-utc', iso(hora));
}

test.describe('modelo propio en el mapa', () => {
  test.setTimeout(180_000);

  test('no es el modelo de entrada; ECMWF IFS y GFS tienen su capa de viento y el WRF dice que no la trae', async ({
    page,
    context,
  }) => {
    await servirRayos(context, HOST_DATOS);
    await servirWrf(context, HOST_DATOS);
    await servirPropioMapa(context, HOST_DATOS);
    await abrir(page);
    await abrirCapas(page);
    await expect(page.getByRole('radio', { name: 'ECMWF IFS', exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: MODELO_PROPIO, exact: true })).not.toBeChecked();
    await cerrarCapas(page);

    await elegir(page, 'Viento');
    const encabezado = page.locator('#encabezado');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    for (const [modelo, dominio, titulo] of [
      ['ECMWF IFS', 'ecmwf_ifs', 'Viento · ECMWF IFS'],
      ['GFS', 'ncep_gfs013', 'Viento · GFS 0,13°'],
    ] as const) {
      await elegir(page, modelo);
      await expect(encabezado).toHaveAttribute('data-dominio', dominio, { timeout: 60_000 });
      await expect(encabezado).toHaveAttribute('data-variable', 'wind_speed_10m');
      await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 60_000 });
      await expect(encabezado).toContainText(titulo);
      await expect(encabezado.locator('.etiqueta')).toHaveText('Pronóstico');
      await expect(encabezado).toContainText('componentes u y v');
      await expect(page.locator('html')).toHaveAttribute(
        'data-capa-om',
        new RegExp(`^om://.*/${dominio}/.*\\?variable=wind_speed_10m&`),
      );
      await expect(page.locator('#leyenda .titulo')).toHaveText('Viento (km/h)');
    }

    await elegir(page, 'WRF SMN');
    await expect(encabezado).toContainText('La corrida de WRF SMN 4 km no trae Viento.', { timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('data-capa-om', '');
  });

  test('dibuja solo en sus horas y en su zona, con método, entradas y día de anticipación', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    const propio = await servirPropioMapa(context, HOST_DATOS);
    await abrir(page);
    const encabezado = page.locator('#encabezado');
    const html = page.locator('html');

    // Con la lluvia elegida, el modelo propio no tiene capa: solo calcula el viento.
    await elegir(page, MODELO_PROPIO);
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    await expect(encabezado).toContainText('El modelo propio (experimental) solo calcula el viento', { timeout: 30_000 });
    await expect(encabezado.locator('.etiqueta')).toHaveText('Cálculo propio');
    await expect(html).toHaveAttribute('data-capa-om', '');

    // Una hora publicada del día 4.
    await elegir(page, 'Viento');
    const hora = propio.horas.find((h) => h.dia === 4)?.hora;
    expect(hora, 'el índice de prueba tiene horas del día 4').toBeDefined();
    if (hora === undefined) return;
    await irA(page, hora);
    await expect(encabezado).toHaveAttribute('data-dominio', 'propio_mapa', { timeout: 30_000 });
    await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 30_000 });
    await expect(encabezado).toHaveAttribute('data-validez-utc', iso(hora));
    await expect(encabezado).toHaveAttribute('data-corrida-utc', iso(propio.carpeta));
    await expect(encabezado).toHaveAttribute('data-propio-dia', '4');
    await expect(encabezado.locator('.etiqueta')).toHaveText('Cálculo propio');
    await expect(encabezado).toContainText(`Viento · ${MODELO_PROPIO}`);
    await expect(encabezado).toContainText('Cálculo de este sitio · día 4 de anticipación · promedio de 9 modelos');
    await expect(encabezado).toContainText(/Corridas de entrada: todas del \d\d\/\d\d \d\d UTC · Publicado/);
    await expect(encabezado).toContainText('en las otras 6 estaciones');
    await expect(html).toHaveAttribute(
      'data-capa-om',
      new RegExp(`^propio://${HOST_DATOS.replace(/[.]/g, '\\.')}/propio/mapa/\\d{4}/\\d\\d/\\d\\d/\\d{4}Z/${iso(hora).slice(0, 13)}00\\?variable=wind_speed_10m$`),
    );
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('Modelo propio');
    // El detalle plegado sigue abierto cuando el encabezado se rearma (prender o apagar los rayos lo rearma).
    const detalle = encabezado.locator('details.detalle-propio');
    await detalle.locator('summary').click();
    await expect(detalle).toHaveAttribute('open', '');
    await expect(detalle).toContainText('Modelos de entrada: ECMWF IFS 0,25°');
    await expect(detalle).toContainText(
      'en Rosario Aero, al comienzo y al final de cada día, y con los pesos de Rosario Aero en las otras 6 estaciones',
    );
    await detalle.evaluate((nodo) => {
      (nodo as HTMLElement).dataset['marca'] = 'anterior';
    });
    await abrirCapas(page);
    await page.getByRole('checkbox', { name: 'Rayos (GLM)' }).uncheck();
    await cerrarCapas(page);
    await expect(detalle).not.toHaveAttribute('data-marca', 'anterior');
    await expect(detalle).toHaveAttribute('open', '');
    // La precarga baja la hora publicada siguiente, 6 h después, de la misma carpeta.
    const siguiente = propio.horas.find((h) => h.hora.getTime() === hora.getTime() + 6 * HORA_MS)?.hora;
    if (siguiente !== undefined) {
      await expect
        .poll(() => propio.pedidas.some((u) => u.endsWith(`/${iso(siguiente).slice(0, 13)}00/wind_speed_10m.gz`)), {
          timeout: 30_000,
        })
        .toBe(true);
    }
    await expect(page.locator('#leyenda .titulo')).toHaveText('Viento (km/h)');

    // En el panel, el valor de la capa en el punto; el panel no tiene este modelo fuera de su columna.
    await abrirPanel(page);
    const panel = page.locator('#panel-punto');
    const enMapa = panel.locator('div.en-mapa');
    await expect(enMapa).toHaveAttribute('data-dominio', 'propio_mapa', { timeout: 30_000 });
    await expect(enMapa).toHaveAttribute('data-hora-utc', iso(hora));
    const esperado = valorPropioMapaDePrueba((hora.getTime() - propio.base.getTime()) / HORA_MS);
    await expect.poll(async () => Number(await enMapa.getAttribute('data-valor')), { timeout: 30_000 }).toBeCloseTo(esperado, 5);
    await expect(enMapa).toContainText('el panel muestra el modelo propio solo en Rosario Aero');

    // Una hora después: no es 00, 06, 12 ni 18 UTC.
    await plegarPanel(page);
    await irA(page, new Date(hora.getTime() + HORA_MS));
    await expect(encabezado).toContainText('00, 06, 12 y 18 UTC');
    await expect(html).toHaveAttribute('data-capa-om', '');

    // Día 2: pasa la compuerta del panel pero no la de traslado.
    const dia2 = new Date(propio.base.getTime() + 30 * HORA_MS);
    await irA(page, dia2);
    await expect(encabezado).toContainText(/Día 2 de anticipación: .*otras 6 estaciones.*\(23 de 30 meses\)/);
    await expect(html).toHaveAttribute('data-capa-om', '');

    // Fuera de la zona de las estaciones, la capa no tiene valor.
    await irA(page, hora);
    await expect(html).toHaveAttribute('data-capa-om', /^propio:\/\//, { timeout: 30_000 });
    await cerrarCapas(page);
    // Se aleja el mapa con la rueda hasta que el lugar libre más lejano del centro cae fuera de la zona.
    const z = ZONA_PROPIO_MAPA;
    let fuera = false;
    for (let intento = 0; intento < 5 && !fuera; intento++) {
      await plegarPanel(page);
      const centro = await page.evaluate(() => ({ x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2) }));
      await page.mouse.move(centro.x, centro.y);
      await page.mouse.wheel(0, 600);
      await page.waitForTimeout(1000);
      const lejos = await page.evaluate(() => {
        const libres: { x: number; y: number; d: number }[] = [];
        for (let fy = 0.05; fy < 0.95; fy += 0.03) {
          for (let fx = 0.03; fx < 0.97; fx += 0.03) {
            const x = Math.round(innerWidth * fx);
            const y = Math.round(innerHeight * fy);
            if (document.elementFromPoint(x, y)?.classList.contains('maplibregl-canvas') === true) {
              libres.push({ x, y, d: Math.hypot(x - innerWidth / 2, y - innerHeight / 2) });
            }
          }
        }
        return libres.sort((a, b) => b.d - a.d)[0] ?? null;
      });
      expect(lejos, 'hay un lugar del mapa sin paneles encima').not.toBeNull();
      if (lejos === null) return;
      const antes = await panel.getAttribute('data-lat');
      await page.mouse.click(lejos.x, lejos.y);
      await expect(panel).toHaveAttribute('data-punto', '');
      await expect(panel).not.toHaveAttribute('data-lat', antes ?? '');
      const lat = Number(await panel.getAttribute('data-lat'));
      const lon = Number(await panel.getAttribute('data-lon'));
      fuera = lat < z.sur || lat > z.norte || lon < z.oeste || lon > z.este;
    }
    expect(fuera, 'un punto fuera de la zona de las estaciones').toBe(true);
    await abrirPanel(page);
    await expect(enMapa).toHaveAttribute('data-dominio', 'propio_mapa', { timeout: 30_000 });
    await expect(enMapa).toHaveAttribute('data-valor', '');
    await expect(enMapa).toContainText('Capa: sin dato');

    // Solo se pidieron archivos de horas publicadas.
    const archivos = propio.pedidas.filter((u) => u.endsWith('.gz'));
    expect(archivos.length).toBeGreaterThan(0);
    const publicadas = new Set(propio.horas.map((h) => iso(h.hora).slice(0, 13)));
    for (const url of archivos) {
      const validez = /\/(\d{4}-\d\d-\d\dT\d\d)00\/wind_speed_10m\.gz$/.exec(url)?.[1] ?? '';
      expect(publicadas.has(validez), url).toBe(true);
    }
  });

  test('si el índice del modelo propio no responde, el aviso de fuentes lo dice', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    await servirPropioMapa(context, HOST_DATOS, 'caida');
    await abrir(page);
    await elegir(page, 'Viento');
    await elegir(page, MODELO_PROPIO);
    const grupo = page.locator('#estado-fuentes [data-fuente="propio"]');
    await expect(grupo).toHaveAttribute('data-estado', 'caida', { timeout: 30_000 });
    await expect(grupo).toContainText('viento en el mapa');
    await expect(grupo).toContainText('siguen funcionando');
  });
});
