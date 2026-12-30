import { expect, type Page, test } from '@playwright/test';
import { urlCorridaApi, urlSeriePunto } from '../src/sources/puntual';
import { abrirCapas, abrirPanel, clicEnElMapa, esCelular } from './ayuda';

// Criterio de aceptación de la Fase 4: una prueba automática compara el valor
// del panel con el de la API para un punto y hora dados.
//
// La prueba pide la API por su cuenta, con las URLs de src/sources, pero lee las
// respuestas aparte de la app: busca la hora por su marca de tiempo unix y no
// usa el código del panel. Lee la corrida antes y después de su pedido: si la
// API cambió de corrida en el medio, repite una vez.
//
// Además compara el panel con la capa del mapa, para el mismo modelo, hora y
// corrida. Si la API y el mapa están en corridas distintas, lo anota y no compara.

const HORA = 3_600_000;

interface Corrida {
  readonly corrida: string;
  readonly fin: string;
  readonly finMs: number;
}

function iso(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}

async function leerCorrida(dominio: string): Promise<Corrida> {
  const r = await fetch(urlCorridaApi(dominio));
  expect(r.ok, `meta.json de ${dominio}`).toBe(true);
  const json = (await r.json()) as { last_run_initialisation_time: number; data_end_time: number };
  return {
    corrida: iso(json.last_run_initialisation_time * 1000),
    fin: iso(json.data_end_time * 1000),
    finMs: json.data_end_time * 1000,
  };
}

interface ValorApi {
  readonly valor: number | null;
  readonly lat: number;
  readonly lon: number;
  readonly corrida: Corrida;
}

/** Valor de la API para un dominio, punto, variable y hora, con la corrida confirmada antes y después. */
async function valorDeLaApi(dominio: string, lat: number, lon: number, variable: string, hora: number): Promise<ValorApi> {
  for (let intento = 0; intento < 2; intento++) {
    const antes = await leerCorrida(dominio);
    const r = await fetch(urlSeriePunto(dominio, lat, lon, [variable]));
    expect(r.ok, `API de ${dominio}`).toBe(true);
    const json = (await r.json()) as { latitude: number; longitude: number; hourly: Record<string, unknown[]> };
    const despues = await leerCorrida(dominio);
    if (antes.corrida !== despues.corrida || antes.fin !== despues.fin) continue;
    const tiempos = json.hourly['time'] ?? [];
    const i = tiempos.indexOf(hora / 1000);
    expect(i, `la API trae la hora ${iso(hora)}`).toBeGreaterThanOrEqual(0);
    const valor = json.hourly[variable]?.[i];
    return { valor: typeof valor === 'number' ? valor : null, lat: json.latitude, lon: json.longitude, corrida: despues };
  }
  throw new Error(`la corrida de ${dominio} cambió durante los dos intentos`);
}

async function abrir(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 30_000 });
}

async function elegirVariable(page: Page, nombre: string, variable: string): Promise<void> {
  await page.locator('#panel-punto').getByRole('tab', { name: nombre }).click();
  await expect(page.locator('#panel-punto')).toHaveAttribute('data-variable', variable);
  await expect(page.locator('#panel-punto')).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
}

async function puntoDelPanel(page: Page): Promise<{ lat: number; lon: number }> {
  const panel = page.locator('#panel-punto');
  return { lat: Number(await panel.getAttribute('data-lat')), lon: Number(await panel.getAttribute('data-lon')) };
}

test.describe('panel por punto', () => {
  test.setTimeout(240_000);

  test('el valor del panel coincide con el de la API para un punto y una hora', async ({ page }) => {
    const variable = 'temperature_2m';
    for (let intento = 0; intento < 2; intento++) {
      await abrir(page);
      await abrirPanel(page);
      await elegirVariable(page, 'Temperatura', variable);
      const panel = page.locator('#panel-punto');
      await expect(panel).toHaveAttribute('data-punto', 'Rosario');
      const { lat, lon } = await puntoDelPanel(page);
      expect([lat, lon]).toEqual([-32.95, -60.65]);

      // Seis horas adelante: en las tres corridas es una hora con paso de 1 h.
      const hora = Math.floor(Date.now() / HORA) * HORA + 6 * HORA;
      const comparadas: string[] = [];
      let cambio = false;
      for (const dominio of ['ecmwf_ifs', 'ncep_gfs013', 'dwd_icon']) {
        const api = await valorDeLaApi(dominio, lat, lon, variable, hora);
        const columna = panel.locator(`thead th[data-dominio="${dominio}"]`);
        if ((await columna.getAttribute('data-corrida-utc')) !== api.corrida.corrida) {
          // La API cambió de corrida desde que cargó la página: se vuelve a abrir.
          cambio = true;
          break;
        }
        await expect(columna, `fin de la corrida de ${dominio}`).toHaveAttribute('data-fin-utc', api.corrida.fin);
        expect(hora, `la hora está dentro de la corrida de ${dominio}`).toBeLessThan(api.corrida.finMs);
        expect(Number(await columna.getAttribute('data-celda-lat')), `celda de ${dominio}`).toBe(api.lat);
        expect(Number(await columna.getAttribute('data-celda-lon')), `celda de ${dominio}`).toBe(api.lon);

        const celda = panel.locator(`td[data-dominio="${dominio}"][data-hora-utc="${iso(hora)}"]`);
        expect(api.valor, `la API trae un valor de ${dominio}`).not.toBeNull();
        await expect(celda, `${dominio} a las ${iso(hora)}`).toHaveAttribute('data-valor', String(api.valor));
        await expect(celda).toHaveText((api.valor ?? 0).toFixed(1).replace('.', ','));
        comparadas.push(`${dominio} ${iso(hora)} ${String(api.valor)} (corrida ${api.corrida.corrida})`);
      }
      if (cambio) continue;
      test.info().annotations.push({ type: 'comparado con la API', description: comparadas.join('; ') });
      return;
    }
    throw new Error('la corrida de la API cambió en los dos intentos');
  });

  test('en un punto elegido con un clic, el panel y la capa coinciden', async ({ page }) => {
    await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await page.getByRole('radio', { name: 'Temperatura' }).check();
    const panel = page.locator('#panel-punto');
    await expect(panel).toHaveAttribute('data-variable', 'temperature_2m');

    // Clic en el mapa, lejos de los paneles: el panel deja Rosario.
    await clicEnElMapa(page, { x: 820, y: 450 });
    await abrirPanel(page);
    await expect(panel).toHaveAttribute('data-punto', '');
    await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
    const { lat, lon } = await puntoDelPanel(page);
    expect([lat, lon]).not.toEqual([-32.95, -60.65]);

    // Tres pasos adelante en la línea de tiempo: horas de GFS con paso de 1 h.
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 3));
    const horaUtc = (await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '';
    const enMapa = panel.locator('div.en-mapa');
    await expect(enMapa).toHaveAttribute('data-hora-utc', horaUtc, { timeout: 60_000 });
    await expect(enMapa).toHaveAttribute('data-dominio', 'ncep_gfs013');
    await expect(enMapa).toHaveAttribute('data-valor', /\d/);

    const corridaMapa = (await enMapa.getAttribute('data-corrida-utc')) ?? '';
    const corridaPanel = (await enMapa.getAttribute('data-corrida-panel-utc')) ?? '';
    if (corridaMapa !== corridaPanel) {
      test.info().annotations.push({
        type: 'sin comparar con el mapa',
        description: `GFS 0,13°: el mapa usa la corrida ${corridaMapa} y la API la ${corridaPanel}`,
      });
      await expect(enMapa.locator('.aviso')).toContainText('los números pueden no coincidir');
      test.skip(true, 'la API y el mapa están en corridas distintas');
      return;
    }

    // Capa, panel y API, para la misma celda, hora y corrida.
    const valorMapa = Number(await enMapa.getAttribute('data-valor'));
    const celda = panel.locator(`td[data-dominio="ncep_gfs013"][data-hora-utc="${horaUtc}"]`);
    const valorPanel = Number(await celda.getAttribute('data-valor'));
    const api = await valorDeLaApi('ncep_gfs013', lat, lon, 'temperature_2m', Date.parse(horaUtc));
    expect(api.corrida.corrida, 'la API sigue en la corrida del mapa').toBe(corridaMapa);
    expect(valorPanel, 'panel contra API').toBe(api.valor);
    expect(valorMapa, 'capa contra panel').toBe(valorPanel);
    await expect(celda).toHaveClass(/celda-en-mapa/);
    test.info().annotations.push({
      type: 'capa, panel y API',
      description: `ncep_gfs013 ${String(lat)},${String(lon)} ${horaUtc}: ${String(valorMapa)} (corrida ${corridaMapa})`,
    });

    // El botón «Rosario» vuelve al punto fijo.
    await panel.getByRole('button', { name: 'Rosario' }).click();
    await expect(panel).toHaveAttribute('data-punto', 'Rosario');
    await expect(panel).toHaveAttribute('data-lat', '-32.95');
  });

  test('con el punto fuera de la vista, «En el mapa» sigue con el valor de la capa', async ({ page }) => {
    test.skip(esCelular(page), 'arrastra el mapa con el mouse');
    // De cada .om se baja la zona de la vista, ampliada hasta el punto del panel.
    // GFS tiene grilla regular: con la vista sola, la capa no tendría la celda de Rosario.
    await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await page.getByRole('radio', { name: 'Temperatura' }).check();
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    const enMapa = page.locator('#panel-punto div.en-mapa');
    await expect(enMapa).toHaveAttribute('data-dominio', 'ncep_gfs013', { timeout: 60_000 });
    await expect(enMapa).toHaveAttribute('data-valor', /\d/, { timeout: 60_000 });

    // Tres arrastres de 700 px: a zoom 7 son unos 11°, y Rosario sale de la vista.
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(900, 400);
      await page.mouse.down();
      await page.mouse.move(200, 400, { steps: 10 });
      await page.mouse.up();
    }
    await page.getByRole('button', { name: 'Paso siguiente' }).click();
    const hora = (await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '';
    await expect(enMapa).toHaveAttribute('data-hora-utc', hora, { timeout: 60_000 });
    await expect(enMapa).toHaveAttribute('data-valor', /\d/);
  });

  test('con el mapa lejos de Rosario, el botón «Rosario» lee la capa con la zona nueva', async ({ page }) => {
    test.skip(esCelular(page), 'arrastra el mapa con el mouse');
    // La capa de una hora tiene la zona que había al pedirla: la vista y el punto
    // del panel. Si el punto nuevo sale de esa zona, la capa se vuelve a pedir y el
    // valor se vuelve a leer. La referencia es otra pestaña, con Rosario desde el principio.
    await abrir(page);
    await abrirCapas(page);
    await page.getByRole('radio', { name: 'GFS' }).check();
    await page.getByRole('radio', { name: 'Temperatura' }).check();
    const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
    await page.locator('#barra-tiempo input[type=range]').fill(String(corte + 2));
    const panel = page.locator('#panel-punto');
    const enMapa = panel.locator('div.en-mapa');
    await expect(enMapa).toHaveAttribute('data-valor', /\d/, { timeout: 60_000 });

    // Tres arrastres de 860 px que terminan sobre el mapa, unos 12° al este, y un
    // clic: la hora siguiente se pide con la vista y ese punto, sin Rosario.
    for (let i = 0; i < 3; i++) {
      await page.mouse.move(1240, 400);
      await page.mouse.down();
      await page.mouse.move(380, 400, { steps: 10 });
      await page.mouse.up();
    }
    await clicEnElMapa(page, { x: 820, y: 450 });
    await expect(panel).toHaveAttribute('data-punto', '');
    await page.getByRole('button', { name: 'Paso siguiente' }).click();
    const hora = (await page.locator('#encabezado').getAttribute('data-hora-utc')) ?? '';
    await expect(enMapa).toHaveAttribute('data-hora-utc', hora, { timeout: 60_000 });
    await expect(enMapa).toHaveAttribute('data-valor', /\d/, { timeout: 60_000 });
    await panel.getByRole('button', { name: 'Rosario' }).click();
    await expect(panel).toHaveAttribute('data-punto', 'Rosario');

    const otra = await page.context().newPage();
    await abrir(otra);
    await abrirCapas(otra);
    await otra.getByRole('radio', { name: 'GFS' }).check();
    await otra.getByRole('radio', { name: 'Temperatura' }).check();
    await otra.locator('#barra-tiempo input[type=range]').fill(String(corte + 3));
    const referencia = otra.locator('#panel-punto div.en-mapa');
    await expect(referencia).toHaveAttribute('data-hora-utc', hora, { timeout: 60_000 });
    await expect(referencia).toHaveAttribute('data-valor', /\d/, { timeout: 60_000 });
    const corrida = (await enMapa.getAttribute('data-corrida-utc')) ?? '';
    test.skip(
      (await referencia.getAttribute('data-corrida-utc')) !== corrida,
      'las dos pestañas leyeron corridas distintas de GFS',
    );
    const valor = (await referencia.getAttribute('data-valor')) ?? '';
    await otra.close();
    await expect(enMapa).toHaveAttribute('data-hora-utc', hora);
    await expect(enMapa).toHaveAttribute('data-valor', valor, { timeout: 30_000 });
  });
});
