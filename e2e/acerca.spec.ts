import { expect, test } from '@playwright/test';
import { ENLACES } from '../src/sources/atribuciones';
import { abrirPanel } from './ayuda';

// Fase 5: atribución visible de cada fuente y página «Acerca de los datos».

test('la atribución está a la vista y lleva a «Acerca de los datos»', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });

  // Atribución del mapa siempre expandida, con cada fuente que está en pantalla.
  const atribucion = page.locator('.maplibregl-ctrl-attrib');
  await expect(atribucion).not.toHaveClass(/maplibregl-compact/);
  await expect(atribucion).toContainText('NASA GIBS');
  await expect(atribucion).toContainText('OpenStreetMap');
  // Los rayos se suman solo cuando están en pantalla: lo prueba e2e/rayos.spec.ts.
  // Open-Meteo, con su enlace, junto a los números del panel.
  await abrirPanel(page);
  await expect(page.locator('#panel-punto .atribucion a[href="https://open-meteo.com/"]')).toBeVisible();

  // Con una capa de pronóstico en pantalla, la atribución suma a Open-Meteo.
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte));
  await expect(page.locator('#encabezado')).toHaveAttribute('data-validez-utc', /Z$/, { timeout: 60_000 });
  await expect(atribucion.locator('a[href="https://open-meteo.com/"]')).toBeVisible();

  // El código del sitio, enlazado en el pie.
  await expect(atribucion.getByRole('link', { name: 'Código fuente' })).toHaveAttribute('href', ENLACES.codigoFuente);
  await expect(atribucion.getByRole('link', { name: 'Código fuente' })).toBeVisible();

  await atribucion.getByRole('link', { name: 'Acerca de los datos' }).click();
  // Cloudflare Pages redirige acerca.html a /acerca.
  await expect(page).toHaveURL(/\/acerca(\.html)?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Acerca de los datos');
  const texto = page.locator('#acerca');
  for (const parte of [
    'NASA GIBS',
    'NOAA',
    'GLM',
    'SMN',
    'CC BY 2.5',
    'Verificación en Rosario Aero',
    'dato horario',
    'Modelo propio (experimental)',
    'Compuerta',
    'Lo que la compuerta no mide',
    'la de traslado',
    'Open-Meteo',
    'OpenFreeMap',
    'CC BY 4.0',
    'ODbL',
    'no comercial',
    'Sin cookies',
  ]) {
    await expect(texto).toContainText(parte);
  }
  await expect(texto.locator(`a[href="${ENLACES.codigoFuente}"]`)).toBeVisible();
  expect(await page.evaluate(() => window.crossOriginIsolated), 'la página también va aislada').toBe(true);
  await page.getByRole('link', { name: '← Volver al mapa' }).first().click();
  await expect(page.locator('#mapa')).toBeAttached();
});
