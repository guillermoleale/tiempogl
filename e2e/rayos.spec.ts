import { expect, test } from '@playwright/test';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirCapas, cerrarCapas, RAYOS_DE_PRUEBA, servirRayos } from './ayuda';

// Fase 7: rayos del GLM en el tramo observado. El bucket de datos se reemplaza
// por rayos de prueba con el mismo formato, para no depender de la hora real
// del trabajo programado. Que lo publicado coincida con los archivos de NOAA lo
// prueba tests/test_recuento.py en el repositorio tiempogl-trabajos.

test.describe('rayos', () => {
  test.setTimeout(90_000);

  test('un paso observado muestra los rayos de sus 10 min, con fuente y hora', async ({ page, context }) => {
    const pedidas = await servirRayos(context, HOST_DATOS);
    await page.goto('./');
    await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });

    // Se elige un paso con ventana publicada: el de hace 30 min.
    const barra = page.locator('#barra-tiempo');
    const corte = Number(await barra.getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte - 3));
    const encabezado = page.locator('#encabezado');
    await expect(encabezado).toHaveAttribute('data-tipo', 'observado');
    await expect(encabezado).toHaveAttribute('data-rayos', 'si', { timeout: 15_000 });

    // La ventana dibujada empieza a la hora del paso y trae todos los rayos.
    const hora = await encabezado.getAttribute('data-hora-utc');
    await expect(encabezado).toHaveAttribute('data-rayos-inicio-utc', hora ?? '');
    await expect(encabezado).toHaveAttribute('data-rayos-cantidad', String(RAYOS_DE_PRUEBA.length));
    await expect(encabezado).toContainText(`${String(RAYOS_DE_PRUEBA.length)} rayos de las`);
    await expect(encabezado).toContainText('GOES-19 GLM · NOAA');
    await expect(page.locator('#leyenda')).toContainText('Rayos (GLM)');
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('GOES-19 GLM');
    expect(pedidas).toContain(new Date(hora ?? '').toISOString());
  });

  test('un paso sin ventana publicada lo dice, y en el pronóstico no hay rayos', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    await page.goto('./');
    await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
    const encabezado = page.locator('#encabezado');
    const rango = page.locator('#barra-tiempo input[type=range]');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));

    // El último paso observado: el trabajo todavía no armó su ventana.
    await rango.fill(String(corte - 1));
    await expect(encabezado).toHaveAttribute('data-rayos', 'no', { timeout: 15_000 });
    await expect(encabezado).toContainText('Los rayos de esta hora todavía no están publicados.');
    // Sin rayos en pantalla, la atribución no los nombra.
    const atribucion = page.locator('.maplibregl-ctrl-attrib');
    await expect(atribucion).not.toContainText('GOES-19 GLM');

    // Primer paso de pronóstico: ni rayos ni rótulo de rayos.
    await rango.fill(String(corte));
    await expect(encabezado).toHaveAttribute('data-tipo', 'pronostico');
    await expect(encabezado).not.toHaveAttribute('data-rayos', /.*/);
    await expect(atribucion).not.toContainText('GOES-19 GLM');
  });

  test('la casilla apaga y prende los rayos', async ({ page, context }) => {
    await servirRayos(context, HOST_DATOS);
    await page.goto('./');
    await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
    const encabezado = page.locator('#encabezado');
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte - 3));
    await expect(encabezado).toHaveAttribute('data-rayos', 'si', { timeout: 15_000 });

    await abrirCapas(page);
    const casilla = page.getByRole('checkbox', { name: 'Rayos (GLM)' });
    await casilla.uncheck();
    await expect(encabezado).toHaveAttribute('data-rayos', 'apagados');
    await expect(page.locator('#leyenda')).not.toContainText('Rayos (GLM)');
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toContainText('GOES-19 GLM');
    await casilla.check();
    await expect(encabezado).toHaveAttribute('data-rayos', 'si');
    await cerrarCapas(page);
  });
});
