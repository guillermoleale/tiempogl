import { expect, type Page, test } from '@playwright/test';
import { type MetadatosCorrida, pedirMetadatosCorrida } from '../src/sources/openmeteo';
import { abrirCapas, abrirPanel } from './ayuda';

// Fase 5: más allá de 5 días, la precipitación se muestra como probabilidad.
//
// Con «Precipitación» elegida, una hora a más de 5 días tiene que mostrar la
// probabilidad de lluvia del ensamble del modelo, con su propia corrida; una hora
// antes de los 5 días sigue mostrando la precipitación del modelo. Dominio y
// corrida se comparan con latest.json de S3, leído por la prueba por su cuenta.

const HORA = 3_600_000;
/** Margen alrededor del corte de 5 días: la app y la prueba no leen el reloj en el mismo instante. */
const MARGEN = 15 * 60_000;
const ARCHIVO_OM = /\/data_spatial\/([^/]+)\/(\d{4}\/\d\d\/\d\d\/\d{4}Z)\/(\d{4}-\d\d-\d\dT\d{4})\.om/;

function iso(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

/** Índice en la barra de cada hora de pronóstico del modelo elegido. */
async function indicesPronostico(page: Page, meta: MetadatosCorrida): Promise<Map<number, number>> {
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte));
  const primera = Date.parse((await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '');
  const futuras = meta.horasValidez.map((h) => h.getTime()).filter((t) => t >= primera).sort((a, b) => a - b);
  expect(futuras[0], 'la primera hora de pronóstico de la barra está en latest.json').toBe(primera);
  return new Map(futuras.map((t, k) => [t, corte + k]));
}

interface Caso {
  readonly modelo: string;
  /** Dominio de la precipitación del modelo y dominio del ensamble. */
  readonly determinista: string;
  readonly ensamble: string;
}

const CASOS: readonly Caso[] = [
  { modelo: 'ECMWF IFS', determinista: 'ecmwf_ifs', ensamble: 'ecmwf_ifs025_ensemble' },
  { modelo: 'GFS', determinista: 'ncep_gfs013', ensamble: 'ncep_gefs05' },
];

test.describe('probabilidad de lluvia más allá de 5 días', () => {
  test.setTimeout(180_000);

  for (const caso of CASOS) {
    test(`${caso.modelo}: la lluvia pasa a ser la probabilidad del ensamble`, async ({ page }) => {
      const pedidos = new Set<string>();
      page.on('request', (pedido) => {
        const m = ARCHIVO_OM.exec(pedido.url());
        if (m) pedidos.add(`${m[1] ?? ''}|${m[2] ?? ''}|${m[3] ?? ''}`);
      });
      await page.goto('./');
      await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
      await abrirCapas(page);
      if (caso.modelo !== 'ECMWF IFS') await page.getByRole('radio', { name: caso.modelo }).check();
      await expect(page.getByRole('radio', { name: 'Precipitación' })).toBeChecked();

      const [determinista, ensamble] = await Promise.all([
        pedirMetadatosCorrida(caso.determinista),
        pedirMetadatosCorrida(caso.ensamble),
      ]);
      const indices = await indicesPronostico(page, determinista);
      const ahora = Date.now();
      const cinco = ahora + 120 * HORA;
      const horasEnsamble = new Set(ensamble.horasValidez.map((h) => h.getTime()));
      const horas = [...indices.keys()];
      const antes = horas.filter((t) => t < cinco - MARGEN).at(-1);
      const despues = horas.filter((t) => t > cinco + MARGEN);
      const conArchivo = despues.find((t) => horasEnsamble.has(t));
      const sinArchivo = despues.find((t) => !horasEnsamble.has(t));
      expect(antes, 'hay una hora antes de los 5 días').toBeDefined();
      expect(despues.length, 'la corrida pasa los 5 días').toBeGreaterThan(0);

      const encabezado = page.locator('#encabezado');
      const rango = page.locator('#barra-tiempo input[type=range]');

      // Antes de los 5 días: la precipitación del modelo.
      if (antes !== undefined) {
        await rango.fill(String(indices.get(antes)));
        await expect(encabezado).toHaveAttribute('data-validez-utc', iso(antes), { timeout: 60_000 });
        await expect(encabezado).toHaveAttribute('data-dominio', caso.determinista);
        await expect(encabezado).toHaveAttribute('data-variable', 'precipitation');
        await expect(encabezado).toHaveAttribute('data-tramo', 'medio');
        await expect(page.locator('#leyenda .titulo')).toHaveText('Precipitación (mm/h)');
      }

      // Después de los 5 días, en una hora que el ensamble publica: su probabilidad y su corrida.
      expect(conArchivo, 'el ensamble publica alguna hora después de los 5 días').toBeDefined();
      if (conArchivo !== undefined) {
        await rango.fill(String(indices.get(conArchivo)));
        await expect(encabezado).toHaveAttribute('data-validez-utc', iso(conArchivo), { timeout: 60_000 });
        await expect(encabezado).toHaveAttribute('data-cargando', 'no');
        await expect(encabezado).toHaveAttribute('data-dominio', caso.ensamble);
        await expect(encabezado).toHaveAttribute('data-variable', 'precipitation_probability');
        await expect(encabezado).toHaveAttribute('data-corrida-utc', iso(ensamble.horaCorrida.getTime()));
        await expect(encabezado).toHaveAttribute('data-tramo', 'largo');
        await expect(encabezado).toContainText('Probabilidad de lluvia');
        await expect(page.locator('#leyenda .titulo')).toHaveText('Probabilidad de lluvia (%)');
        await expect(page.locator('#panel-punto')).toHaveAttribute('data-variable', 'precipitation_probability');
        const c = ensamble.horaCorrida;
        const carpeta = iso(c.getTime()).slice(0, 13).replace(/-/g, '/').replace('T', '/') + '00Z';
        const archivo = iso(conArchivo).slice(0, 16).replace(':', '');
        expect([...pedidos], 'se pidió el archivo del ensamble a S3').toContain(`${caso.ensamble}|${carpeta}|${archivo}`);
      }

      // Una hora que el ensamble no publica: se avisa y no se muestra ninguna capa.
      if (sinArchivo !== undefined) {
        await rango.fill(String(indices.get(sinArchivo)));
        await expect(encabezado).toHaveAttribute('data-hora-utc', iso(sinArchivo));
        const ultimaEnsamble = ensamble.horasValidez.at(-1)?.getTime() ?? 0;
        await expect(encabezado.locator('.aviso')).toContainText(
          sinArchivo > ultimaEnsamble ? 'no hay probabilidad de lluvia para esta hora' : 'no tiene datos para esta hora',
        );
        await expect(page.locator('html')).toHaveAttribute('data-capa-om', '');
      }
      test.info().annotations.push({
        type: 'horas',
        description: `antes ${antes === undefined ? '-' : iso(antes)}, con archivo ${conArchivo === undefined ? '-' : iso(conArchivo)}, sin archivo ${sinArchivo === undefined ? '-' : iso(sinArchivo)}; ensamble ${caso.ensamble} corrida ${iso(ensamble.horaCorrida.getTime())}`,
      });
    });
  }

  test('panel: la probabilidad sale solo del ensamble ECMWF; GFS e ICON dicen por qué no la tienen', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
    const panel = page.locator('#panel-punto');
    await abrirPanel(page);
    await panel.getByRole('tab', { name: 'Probabilidad de lluvia' }).click();
    await expect(panel).toHaveAttribute('data-variable', 'precipitation_probability');
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    const columna = panel.locator('thead th[data-dominio="ecmwf_ifs025_ensemble"]');
    await expect(columna).toHaveAttribute('data-corrida-utc', /Z$/);
    // La API informa la celda de 9 km de IFS, no la del ensamble: no se muestra.
    await expect(columna).not.toHaveAttribute('data-celda-lat', /./);
    await expect(panel.locator('td[data-dominio="ecmwf_ifs025_ensemble"][data-valor]:not([data-valor=""])').first()).toBeAttached();
    await expect(panel.locator('thead th[data-sin-dato]')).toHaveCount(2);
    await expect(panel.locator('.fuentes li[data-sin-dato]')).toHaveCount(2);
    await expect(panel.locator('.fuentes')).toContainText('GFS: sin dato');
    await expect(panel.locator('.fuentes')).toContainText('ICON: sin dato');
  });
});
