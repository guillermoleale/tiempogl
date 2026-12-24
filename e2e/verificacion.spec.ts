import { expect, type Page, test } from '@playwright/test';
import { HOST_DATOS } from '../src/sources/trabajos';
import {
  abrirCapas,
  abrirPanel,
  cerrarCapas,
  clicEnElMapa,
  plegarPanel,
  servirRayos,
  servirVerificacion,
  servirWrf,
  type VerificacionDePrueba,
} from './ayuda';

// Fase 8, etapa B: error reciente de los modelos en Rosario Aero, en el panel y
// en el aviso de confianza. El bucket de datos se reemplaza por una copia del
// archivo publicado. Que los números del archivo salgan de los datos de las
// fuentes lo prueba tests/test_verificacion_publicada.py en tiempogl-trabajos;
// acá se prueba que el sitio muestra esos números, donde corresponde.

const DIA_MS = 24 * 3_600_000;
const UN_DECIMAL = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function errorDe(v: VerificacionDePrueba, dias: number, dominio: string, dia: number): number | null {
  return v.ventanas.find((w) => w.dias === dias)?.modelos[dominio]?.find((e) => e.dia === dia)?.ema ?? null;
}

async function abrir(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
}

async function elegirEnMapa(page: Page, nombre: string): Promise<void> {
  await abrirCapas(page);
  await page.getByRole('radio', { name: nombre, exact: true }).check();
  await cerrarCapas(page);
}

/** Primer paso de pronóstico a más de 26 h: lejos de los cortes de 24 y 48 h. */
async function elegirPasoA30Horas(page: Page): Promise<void> {
  const barra = page.locator('#barra-tiempo input[type=range]');
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  const max = Number(await barra.getAttribute('max'));
  for (let i = corte; i <= max; i++) {
    await barra.fill(String(i));
    const hora = Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '');
    if (hora - Date.now() > 26 * 3_600_000) return;
  }
  throw new Error('el eje no llega a 26 h');
}

test.describe('verificación en Rosario Aero', () => {
  test.setTimeout(120_000);

  test('con la temperatura, el panel de Rosario muestra el error de cada modelo; en otro punto, no', async ({
    page,
    context,
  }) => {
    await servirRayos(context, HOST_DATOS);
    const verificacion = await servirVerificacion(context, HOST_DATOS);
    await abrir(page);
    await abrirPanel(page);
    const panel = page.locator('#panel-punto');
    const bloque = panel.locator('.verificacion');
    // Con la lluvia no aparece.
    await expect(bloque).toBeHidden();

    await panel.getByRole('tab', { name: 'Temperatura' }).click();
    await expect(bloque).toHaveAttribute('data-verificacion', 'si', { timeout: 15_000 });
    await expect(bloque).toHaveAttribute('data-ventana', '90');
    await expect(bloque).toContainText('Error reciente en Rosario Aero · cálculo de este sitio');
    await expect(bloque).toContainText('del 25/09 al 23/12');
    await expect(bloque).toContainText('2.159 horas en cada celda');
    await expect(bloque).toContainText('dato horario del SMN');
    await expect(bloque).toContainText('pronósticos pasados de Open-Meteo');

    // Cada celda muestra el número del archivo, con su día y su modelo.
    const celda = (dominio: string, dia: number) => bloque.locator(`td[data-modelo="${dominio}"][data-dia="${String(dia)}"]`);
    await expect(bloque.locator('tbody tr')).toHaveCount(7);
    for (const [dominio, dia] of [
      ['ecmwf_ifs', 1],
      ['ncep_gfs013', 3],
      ['dwd_icon', 6],
    ] as const) {
      const ema = errorDe(verificacion, 90, dominio, dia);
      await expect(celda(dominio, dia)).toHaveAttribute('data-ema', String(ema));
      await expect(celda(dominio, dia)).toContainText(`${UN_DECIMAL.format(ema ?? NaN)} (`);
    }
    await expect(celda('ecmwf_ifs', 1)).toHaveText('1,3 (+0,3)');
    await expect(celda('dwd_icon', 7)).toHaveText('sin dato');

    // Con 30 días, los números de esa ventana.
    await bloque.getByRole('button', { name: '30 días' }).click();
    await expect(bloque).toHaveAttribute('data-ventana', '30');
    await expect(bloque.getByRole('button', { name: '30 días' })).toHaveAttribute('aria-pressed', 'true');
    await expect(celda('ecmwf_ifs', 1)).toHaveText('1,3 (+0,6)');
    await expect(celda('ncep_gfs013', 1)).toHaveAttribute('data-ema', String(errorDe(verificacion, 30, 'ncep_gfs013', 1)));
    await expect(bloque).toContainText('del 24/11 al 23/12');

    // En otro punto, una línea dice dónde se mide.
    await plegarPanel(page);
    await clicEnElMapa(page, { x: 820, y: 450 });
    await abrirPanel(page);
    await expect(panel).toHaveAttribute('data-punto', '');
    await expect(bloque).toHaveAttribute('data-verificacion', 'otro-punto');
    await expect(bloque).toHaveText(/se mide solo en Rosario Aero/);
    await expect(bloque.locator('table')).toHaveCount(0);

    // De vuelta en Rosario, vuelve la tabla.
    await panel.getByRole('button', { name: 'Rosario', exact: true }).click();
    await expect(bloque).toHaveAttribute('data-verificacion', 'si');
  });

  test('con la temperatura de ECMWF o GFS en el mapa, el aviso de confianza suma el error medido', async ({
    page,
    context,
  }) => {
    await servirRayos(context, HOST_DATOS);
    await servirWrf(context, HOST_DATOS);
    const verificacion = await servirVerificacion(context, HOST_DATOS);
    await abrir(page);
    const encabezado = page.locator('#encabezado');
    const medida = encabezado.locator('.confianza.medida');

    // Con la lluvia, el aviso queda como está.
    await elegirPasoA30Horas(page);
    await expect(encabezado).toHaveAttribute('data-validez-utc', /Z$/, { timeout: 60_000 });
    await expect(encabezado).toHaveAttribute('data-variable', 'precipitation');
    await expect(medida).toHaveCount(0);

    for (const [modelo, dominio, nombre] of [
      ['ECMWF IFS', 'ecmwf_ifs', 'ECMWF IFS'],
      ['GFS', 'ncep_gfs013', 'GFS 0,13°'],
    ] as const) {
      await elegirEnMapa(page, modelo);
      await elegirEnMapa(page, 'Temperatura');
      await expect(encabezado).toHaveAttribute('data-dominio', dominio, { timeout: 60_000 });
      await expect(encabezado).toHaveAttribute('data-variable', 'temperature_2m', { timeout: 60_000 });
      await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 60_000 });
      // Día de anticipación de la hora válida, redondeado hacia arriba: a más de 26 h, el día 2 o más.
      const validez = Date.parse((await encabezado.getAttribute('data-validez-utc')) ?? '');
      const dia = Math.min(7, Math.ceil((validez - Date.now()) / DIA_MS));
      expect(dia).toBeGreaterThanOrEqual(2);
      await expect(encabezado).toHaveAttribute('data-verificacion-dia', String(dia), { timeout: 15_000 });
      const ema = errorDe(verificacion, 90, dominio, dia);
      await expect(encabezado).toHaveAttribute('data-verificacion-ema', String(ema));
      await expect(medida).toHaveText(
        new RegExp(
          `^En Rosario Aero, en los últimos 90 días \\(del 25/09 al 23/12\\), ${nombre} erró en promedio ${UN_DECIMAL.format(ema ?? NaN)} °C a ${String(dia)} días\\. Cálculo de este sitio`,
        ),
      );
    }

    // Con el WRF del SMN, que no se mide, el aviso queda como está.
    await elegirEnMapa(page, 'WRF SMN');
    await expect(encabezado).toHaveAttribute('data-dominio', 'smn_wrf', { timeout: 60_000 });
    await expect(encabezado).toHaveAttribute('data-cargando', 'no', { timeout: 60_000 });
    await expect(encabezado.locator('.confianza')).toHaveCount(1);
    await expect(medida).toHaveCount(0);
    await expect(encabezado).not.toHaveAttribute('data-verificacion-dia', /.*/);
  });

  for (const modo of ['caida', 'vieja'] as const) {
    test(`si la verificación está ${modo === 'caida' ? 'caída' : 'vieja'}, el aviso de fuentes lo dice mientras se muestra`, async ({
      page,
      context,
    }) => {
      await servirRayos(context, HOST_DATOS);
      await servirVerificacion(context, HOST_DATOS, modo);
      await abrir(page);
      const grupo = page.locator('#estado-fuentes [data-fuente="verificacion"]');
      // Mientras nada la muestra, no se pide ni se avisa.
      await expect(grupo).toHaveCount(0);

      await abrirPanel(page);
      const panel = page.locator('#panel-punto');
      await panel.getByRole('tab', { name: 'Temperatura' }).click();
      await expect(grupo).toHaveAttribute('data-estado', modo, { timeout: 30_000 });
      await expect(grupo).toContainText('Verificación en Rosario Aero (cálculo de este sitio)');
      const bloque = panel.locator('.verificacion');
      if (modo === 'caida') {
        await expect(grupo).toContainText('respondió con el código 500');
        await expect(grupo).toContainText('siguen funcionando');
        await expect(bloque).toHaveAttribute('data-verificacion', 'error');
        await expect(bloque).toContainText('No se pudo leer el error reciente de los modelos');
      } else {
        await expect(grupo).toContainText('el último cálculo es del');
        await expect(grupo).toContainText('no está al día');
        // Vieja: la tabla se sigue mostrando, con su hora de cálculo.
        await expect(bloque).toHaveAttribute('data-verificacion', 'si');
      }
      // El resto del panel sigue andando.
      await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
      await expect(panel.locator('td[data-dominio="ecmwf_ifs"][data-valor]:not([data-valor=""])').first()).toBeAttached();

      // Con otra variable, la verificación no se muestra y el aviso se va.
      await panel.getByRole('tab', { name: 'Precipitación' }).click();
      await expect(grupo).toHaveCount(0);
    });
  }
});
