import { expect, type Page, test } from '@playwright/test';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirCapas, abrirPanel, cerrarCapas, servirRayos, servirWrf, valorWrfDePrueba } from './ayuda';

// Fase 7: el WRF del SMN en el selector del mapa. El bucket de datos se reemplaza
// por un WRF de prueba con el mismo formato, con un valor propio en cada hora.
// Que lo publicado coincida celda por celda con los archivos del SMN lo prueba
// tests/test_wrf_publicado.py en el repositorio tiempogl-trabajos; que cada punto
// caiga en su celda, src/layers/lambert.test.ts y src/layers/rejilla.test.ts.

const HORA_MS = 3_600_000;
const dos = (n: number): string => String(n).padStart(2, '0');

function iso(hora: Date): string {
  return `${hora.toISOString().slice(0, 19)}Z`;
}

/** Carpeta de una hora, como la arma el trabajo programado. */
function carpetaWrf(corrida: Date, validez: Date): string {
  const c = corrida;
  const v = validez;
  return (
    `${HOST_DATOS}/wrf/${String(c.getUTCFullYear())}/${dos(c.getUTCMonth() + 1)}/${dos(c.getUTCDate())}/` +
    `${dos(c.getUTCHours())}00Z/${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}00`
  );
}

async function elegir(page: Page, nombre: string): Promise<void> {
  await abrirCapas(page);
  await page.getByRole('radio', { name: nombre, exact: true }).check();
  await cerrarCapas(page);
}

async function abrir(page: Page): Promise<number> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
  return Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
}

test.describe('WRF del SMN', () => {
  test.setTimeout(120_000);

  test('se elige en el selector y muestra lluvia y temperatura hora por hora, con corrida y validez', async ({
    page,
    context,
  }) => {
    await servirRayos(context, HOST_DATOS);
    const { pedidas, corrida } = await servirWrf(context, HOST_DATOS);
    const corte = await abrir(page);
    await elegir(page, 'WRF SMN');
    const encabezado = page.locator('#encabezado');
    const rango = page.locator('#barra-tiempo input[type=range]');

    // Dos horas seguidas: cada una con su archivo, su validez y la corrida del índice.
    for (const paso of [2, 3]) {
      await rango.fill(String(corte + paso));
      await expect(encabezado).toHaveAttribute('data-tipo', 'pronostico');
      await expect(encabezado).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });
      await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 30_000 });
      const hora = new Date((await encabezado.getAttribute('data-hora-utc')) ?? '');
      await expect(encabezado).toHaveAttribute('data-validez-utc', iso(hora));
      await expect(encabezado).toHaveAttribute('data-corrida-utc', iso(corrida));
      await expect(encabezado).toHaveAttribute('data-variable', 'precipitation');
      await expect(encabezado).toContainText('Precipitación · WRF SMN 4 km');
      await expect(encabezado).toContainText('SMN, copiado por este sitio');
      const carpeta = carpetaWrf(corrida, hora);
      await expect(page.locator('html')).toHaveAttribute('data-capa-om', `wrf://${carpeta}?variable=precipitation`);
      expect(pedidas).toContain(`${carpeta}/precipitation.gz`);
    }
    const creditos = page.locator('.maplibregl-ctrl-attrib');
    await expect(creditos).toContainText('WRF 4 km');
    await expect(creditos).toContainText('CC BY 2.5 AR');
    await expect(page.locator('#leyenda .titulo')).toHaveText('Precipitación (mm/h)');

    // Temperatura: la aclaración del SMN y, en el panel, el valor de la hora elegida.
    await elegir(page, 'Temperatura');
    await expect(encabezado).toHaveAttribute('data-variable', 'temperature_2m', { timeout: 30_000 });
    await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 30_000 });
    await expect(encabezado).toContainText('Temperatura calibrada por el SMN con su método RAFK.');
    const validez = new Date((await encabezado.getAttribute('data-validez-utc')) ?? '');
    const horas = (validez.getTime() - corrida.getTime()) / HORA_MS;
    await abrirPanel(page);
    const enMapa = page.locator('#panel-punto div.en-mapa');
    await expect(enMapa).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });
    await expect(enMapa).toHaveAttribute('data-hora-utc', iso(validez));
    // El panel redondea como la API: a décimas.
    const esperado = Math.round(valorWrfDePrueba('temperature_2m', horas) * 10) / 10;
    await expect(enMapa).toHaveAttribute('data-valor', String(esperado));
    await expect(enMapa).toContainText('el panel no tiene este modelo');
  });

  test('las capas que el WRF no trae lo dicen', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    await servirWrf(context, HOST_DATOS);
    const corte = await abrir(page);
    await elegir(page, 'WRF SMN');
    const encabezado = page.locator('#encabezado');
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    await expect(encabezado).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 30_000 });

    for (const capa of ['Nubosidad', 'CAPE', 'Ráfagas']) {
      await elegir(page, capa);
      await expect(encabezado).toContainText(`La corrida de WRF SMN 4 km no trae ${capa}.`);
      await expect(page.locator('html')).toHaveAttribute('data-capa-om', '');
    }
  });

  test('si el WRF no responde, el aviso de fuentes lo dice y los otros modelos siguen', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    await servirWrf(context, HOST_DATOS, true);
    await abrir(page);
    await elegir(page, 'WRF SMN');

    const grupo = page.locator('#estado-fuentes [data-fuente="wrf"]');
    await expect(grupo).toHaveAttribute('data-estado', 'caida', { timeout: 30_000 });
    await expect(grupo).toContainText('Pronóstico WRF del SMN');
    await expect(grupo).toContainText('WRF SMN 4 km');
    await expect(grupo).toContainText('los otros modelos');

    // Sin las horas del WRF, el eje queda sin pronóstico; con ECMWF vuelve.
    await elegir(page, 'ECMWF IFS');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    const encabezado = page.locator('#encabezado');
    await expect(encabezado).toHaveAttribute('data-dominio', 'ecmwf_ifs', { timeout: 60_000 });
    await expect(page.locator('html')).toHaveAttribute('data-capa-om', /^om:\/\//, { timeout: 60_000 });
    await expect(page.locator('#estado-fuentes [data-fuente="wrf"]')).toHaveCount(0);
  });
});
