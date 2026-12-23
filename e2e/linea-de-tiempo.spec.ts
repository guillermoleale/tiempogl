import { expect, test } from '@playwright/test';
import { abrirCapas, cerrarCapas } from './ayuda';

// Criterio de aceptación de la Fase 2: se puede reproducir la animación de las
// últimas 2 horas y la hora mostrada coincide con la del tile.
//
// Qué prueba: en cada cuadro, la hora de la URL del tile visible, la del paso
// elegido, la del encabezado y la de la barra son la misma, y GIBS respondió 200
// a tiles de ese producto y esa hora. Qué capa del mapa queda encendida en cada
// hora lo prueba `src/map/satelite.test.ts`.

interface Cuadro {
  /** Hora que figura en la URL de los tiles visibles. */
  readonly tile: string;
  /** Hora del paso elegido en la línea de tiempo. */
  readonly paso: string;
  readonly titulo: string;
  readonly encabezado: string;
  readonly salida: string;
}

const CAPAS = [
  { opcion: 'Infrarrojo', producto: 'GOES-East_ABI_Band13_Clean_Infrared', titulo: 'Infrarrojo banda 13 (10,3 µm)' },
  { opcion: 'GeoColor', producto: 'GOES-East_ABI_GeoColor', titulo: 'GeoColor' },
] as const;

const TILE = /\/wmts\/epsg3857\/best\/([^/]+)\/default\/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\//;

/** Hora de Argentina (UTC-3 todo el año) calculada aparte de la app. */
function horaArgentina(iso: string): string {
  const fecha = new Date(iso);
  const minutos = (fecha.getUTCHours() * 60 + fecha.getUTCMinutes() - 180 + 1440) % 1440;
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
}

function horaUtc(iso: string): string {
  return `${iso.slice(11, 16)} UTC`;
}

for (const capa of CAPAS) {
  test(`${capa.opcion}: la animación de lo observado muestra la hora de cada tile`, async ({ page }) => {
    test.setTimeout(90_000);

    // Respuestas de tiles de GIBS por producto y hora de la URL.
    const tiles = new Map<string, number[]>();
    page.on('response', (respuesta) => {
      const partes = TILE.exec(respuesta.url());
      if (!partes) return;
      const clave = `${partes[1] ?? ''}|${partes[2] ?? ''}`;
      tiles.set(clave, [...(tiles.get(clave) ?? []), respuesta.status()]);
    });

    await page.goto('./');
    await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });

    await abrirCapas(page);
    const opcion = page.getByRole('radio', { name: capa.opcion });
    if (!(await opcion.isChecked())) await opcion.check();
    await cerrarCapas(page);
    // Al cambiar de capa el eje se vacía y se vuelve a llenar con las horas de la capa nueva.
    await expect(page.locator('#encabezado .titulo')).toHaveText(capa.titulo, { timeout: 30_000 });

    const barra = page.locator('#barra-tiempo');
    const cuadrosDisponibles = Number(await barra.getAttribute('data-cuadros'));
    test.info().annotations.push({ type: 'cuadros con imagen', description: String(cuadrosDisponibles) });
    expect(cuadrosDisponibles, 'GIBS tiene que tener al menos dos imágenes en las últimas 2 h').toBeGreaterThan(1);

    // Al abrir se ve la última imagen, y el indicador lo dice.
    const ultima = (await page.locator('html').getAttribute('data-hora-tile')) ?? '';
    expect(ultima).toMatch(/Z$/);
    await expect(page.locator('#encabezado .ultima')).toContainText(
      `Última imagen disponible: ${horaArgentina(ultima)}`,
    );

    // Registra cada cuadro en el momento en que cambia la hora del tile visible.
    await page.evaluate(() => {
      const registro: unknown[] = [];
      (window as unknown as { cuadros: unknown[] }).cuadros = registro;
      const raiz = document.documentElement;
      new MutationObserver(() => {
        registro.push({
          tile: raiz.dataset['horaTile'] ?? '',
          paso: document.getElementById('encabezado')?.dataset['horaUtc'] ?? '',
          titulo: document.querySelector('#encabezado .titulo')?.textContent ?? '',
          encabezado: document.querySelector('#encabezado .hora')?.textContent ?? '',
          salida: document.querySelector('#barra-tiempo .hora-elegida')?.textContent ?? '',
        });
      }).observe(raiz, { attributes: true, attributeFilter: ['data-hora-tile'] });
    });

    await page.getByRole('button', { name: 'Reproducir lo observado' }).click();
    await expect(barra).toHaveAttribute('data-reproduciendo', 'si');

    // Espera una vuelta completa: todos los cuadros con imagen y de nuevo el primero.
    await page.waitForFunction(
      (n) => {
        const cuadros = (window as unknown as { cuadros: { tile: string }[] }).cuadros;
        return new Set(cuadros.map((c) => c.tile)).size >= n && cuadros.length > n;
      },
      cuadrosDisponibles,
      { timeout: 30_000, polling: 100 },
    );
    await page.getByRole('button', { name: 'Pausar' }).click();

    const cuadros = await page.evaluate(() => (window as unknown as { cuadros: Cuadro[] }).cuadros);
    const ahora = Date.now();
    for (const cuadro of cuadros) {
      const local = horaArgentina(cuadro.tile);
      expect(cuadro.tile, 'cada cuadro tiene imagen').toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/);
      expect(cuadro.paso, 'el paso elegido es la hora del tile').toBe(cuadro.tile);
      expect(cuadro.titulo, 'el encabezado nombra la capa elegida').toBe(capa.titulo);
      expect(cuadro.encabezado, 'el encabezado muestra la hora del tile').toContain(
        `Imagen de las ${local} · ${horaUtc(cuadro.tile)}`,
      );
      expect(cuadro.salida, 'la barra muestra la hora del tile').toBe(local);
      expect(tiles.get(`${capa.producto}|${cuadro.tile}`) ?? [], `GIBS respondió ${capa.producto} de ${cuadro.tile}`).toContain(200);

      // Todos los cuadros caen dentro de las últimas 2 h (más el redondeo a 10 min).
      const edadMin = (ahora - Date.parse(cuadro.tile)) / 60_000;
      expect(edadMin).toBeGreaterThanOrEqual(0);
      expect(edadMin).toBeLessThan(132);
    }

    const distintos = [...new Set(cuadros.map((c) => c.tile))].sort();
    test.info().annotations.push({ type: 'cuadros reproducidos', description: distintos.join(', ') });
    expect(distintos.length).toBeGreaterThanOrEqual(Number(await barra.getAttribute('data-cuadros')));
  });
}
