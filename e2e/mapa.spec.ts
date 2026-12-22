import { expect, test } from '@playwright/test';

// Criterio de aceptación de la Fase 1: el mapa vacío carga en menos de 3 s
// y la respuesta trae las cabeceras COOP y COEP.
test('el mapa carga aislado y en menos de 3 segundos', async ({ page }) => {
  const respuesta = await page.goto('./');
  expect(respuesta?.status()).toBe(200);

  const cabeceras = respuesta?.headers() ?? {};
  expect(cabeceras['cross-origin-opener-policy']).toBe('same-origin');
  expect(cabeceras['cross-origin-embedder-policy']).toBe('require-corp');
  expect(await page.evaluate(() => window.crossOriginIsolated)).toBe(true);

  const html = page.locator('html[data-mapa-cargado-ms]');
  await expect(html).toBeAttached({ timeout: 15_000 });
  const ms = Number(await html.getAttribute('data-mapa-cargado-ms'));
  test.info().annotations.push({ type: 'mapa cargado (ms)', description: String(ms) });
  expect(ms).toBeLessThan(3000);
});
