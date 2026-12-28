import { expect, type Page, test } from '@playwright/test';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirPanel, clicEnElMapa, plegarPanel, servirPropio, servirRayos } from './ayuda';

// Fase 8, etapa C: modelo propio de viento en Rosario Aero. El bucket de datos se
// reemplaza por un archivo de prueba con los días 4 a 7 fuera de la compuerta,
// pero con horas y valores para los 7 días. Que el trabajo no publique un día que
// no pasa lo prueba tests/test_ajuste.py en tiempogl-trabajos; acá se prueba que
// el sitio tampoco lo muestra, aunque el archivo lo traiga.

async function abrir(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });
}

test.describe('modelo propio en Rosario Aero', () => {
  test.setTimeout(120_000);

  test('con el viento en Rosario, el modelo propio aparece solo en los días que pasan la compuerta', async ({
    page,
    context,
  }) => {
    await servirRayos(context, HOST_DATOS);
    const horas = await servirPropio(context, HOST_DATOS);
    const porHora = new Map(horas.map((h) => [h.hora, h]));
    await abrir(page);
    await abrirPanel(page);
    const panel = page.locator('#panel-punto');
    const bloque = panel.locator('div.propio');
    const encabezado = panel.locator('thead th[data-propio]');

    // Con la lluvia no aparece.
    await expect(encabezado).toHaveCount(0);
    await expect(bloque).toBeHidden();

    await panel.getByRole('tab', { name: 'Viento' }).click();
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    await expect(bloque).toHaveAttribute('data-propio', 'si', { timeout: 15_000 });
    await expect(encabezado).toHaveText('Propio');
    await expect(encabezado).toHaveAttribute('title', /^Modelo propio \(experimental\): cálculo de este sitio/);
    await expect(panel.locator('.tabla caption')).toContainText('«Propio»: modelo propio (experimental), cálculo de este sitio');
    await expect(bloque).toContainText('Modelo propio (experimental) · cálculo de este sitio');
    await expect(bloque).toContainText('No es un pronóstico de las fuentes');
    // La compuerta dice qué mide y qué no.
    await expect(bloque.locator('table caption')).toContainText('en Rosario Aero');
    await expect(bloque.locator('table caption')).toContainText('al comienzo y al final de cada día');
    await expect(bloque.locator('.limites-compuerta')).toContainText('Lo que la compuerta no mide: el medio de cada día');
    // Las corridas de entrada están a la vista, no solo al pasar el mouse.
    await expect(bloque.locator('.corridas-propio')).toHaveText(/^Corridas de entrada: todas del \d\d\/\d\d \d\d UTC\.$/);
    for (const dia of [1, 2, 3]) await expect(bloque.locator(`tr[data-dia="${String(dia)}"]`)).toHaveAttribute('data-pasa', 'si');
    for (const dia of [4, 5, 6, 7]) {
      const fila = bloque.locator(`tr[data-dia="${String(dia)}"]`);
      await expect(fila).toHaveAttribute('data-pasa', 'no');
      await expect(fila).toContainText('No pasa: no se muestra');
    }

    // Cada celda con valor es la del archivo y es de un día que pasa.
    const celdas = panel.locator('td.propio');
    const conValor = panel.locator('td.propio[data-valor]');
    await expect(conValor.first()).toBeAttached();
    const leidas = await celdas.evaluateAll((tds) =>
      tds.map((td) => ({ hora: td.getAttribute('data-hora-utc') ?? '', valor: td.getAttribute('data-valor'), texto: td.textContent })),
    );
    let largas = 0;
    for (const c of leidas) {
      const h = porHora.get(c.hora);
      if (h === undefined) {
        expect(c.valor, `${c.hora}: fuera del archivo`).toBeNull();
        continue;
      }
      if (h.dia <= 3) {
        expect(c.valor, `${c.hora}: día ${String(h.dia)}`).toBe(String(h.valor));
        expect(c.texto).toBe(String(Math.round(h.valor)));
      } else {
        largas++;
        expect(c.valor, `${c.hora}: día ${String(h.dia)} no pasa la compuerta`).toBeNull();
        expect(c.texto).toBe('');
      }
    }
    // La tabla llega a los días 4 a 7: esas horas están y quedan vacías.
    expect(largas).toBeGreaterThan(24);

    // El gráfico y las fuentes lo nombran.
    await expect(panel.locator('.u-legend')).toContainText('Modelo propio (experimental)');
    await expect(panel.locator('.fuentes li[data-propio]')).toBeAttached();

    // Con otra variable no hay columna ni bloque.
    await panel.getByRole('tab', { name: 'Temperatura' }).click();
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    await expect(encabezado).toHaveCount(0);
    await expect(celdas).toHaveCount(0);
    await expect(bloque).toBeHidden();
    await expect(panel.locator('.u-legend')).not.toContainText('Modelo propio');

    // En otro punto, con el viento, una línea dice dónde se calcula.
    await panel.getByRole('tab', { name: 'Viento' }).click();
    await plegarPanel(page);
    await clicEnElMapa(page, { x: 820, y: 450 });
    await abrirPanel(page);
    await expect(panel).toHaveAttribute('data-punto', '');
    await expect(bloque).toHaveAttribute('data-propio', 'otro-punto');
    await expect(bloque).toHaveText(/se calcula solo para Rosario Aero/);
    await expect(encabezado).toHaveCount(0);
    await expect(celdas).toHaveCount(0);

    // De vuelta en Rosario, vuelve la columna.
    await panel.getByRole('button', { name: 'Rosario', exact: true }).click();
    await expect(bloque).toHaveAttribute('data-propio', 'si');
    await expect(encabezado).toHaveCount(1);
  });

  for (const modo of ['caida', 'vieja'] as const) {
    test(`si el modelo propio está ${modo === 'caida' ? 'caído' : 'viejo'}, el aviso de fuentes lo dice mientras se muestra`, async ({
      page,
      context,
    }) => {
      await servirRayos(context, HOST_DATOS);
      await servirPropio(context, HOST_DATOS, modo);
      await abrir(page);
      const grupo = page.locator('#estado-fuentes [data-fuente="propio"]');
      // Mientras nada lo muestra, no se pide ni se avisa.
      await expect(grupo).toHaveCount(0);

      await abrirPanel(page);
      const panel = page.locator('#panel-punto');
      await panel.getByRole('tab', { name: 'Viento' }).click();
      await expect(grupo).toHaveAttribute('data-estado', modo, { timeout: 30_000 });
      await expect(grupo).toContainText('Modelo propio (cálculo de este sitio)');
      const bloque = panel.locator('div.propio');
      if (modo === 'caida') {
        await expect(grupo).toContainText('respondió con el código 500');
        await expect(bloque).toHaveAttribute('data-propio', 'error');
        await expect(bloque).toContainText('No se pudo leer el modelo propio');
        await expect(panel.locator('thead th[data-propio]')).toHaveCount(0);
      } else {
        await expect(grupo).toContainText('la última publicación es del');
        await expect(grupo).toContainText('no está al día');
        await expect(bloque).toHaveAttribute('data-propio', 'si');
      }
      // Los modelos de las fuentes siguen.
      await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
      await expect(panel.locator('td[data-dominio="ecmwf_ifs"][data-valor]:not([data-valor=""])').first()).toBeAttached();

      // Con otra variable, el modelo propio no se muestra y el aviso se va.
      await panel.getByRole('tab', { name: 'Temperatura' }).click();
      await expect(grupo).toHaveCount(0);
    });
  }
});
