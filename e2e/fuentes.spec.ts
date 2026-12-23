import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { HOST_MAPA_BASE } from '../src/sources/basemap';
import { HOST_GIBS } from '../src/sources/gibs';
import { HOST_S3 } from '../src/sources/openmeteo';
import { HOST_API } from '../src/sources/puntual';
import { HOST_DATOS } from '../src/sources/trabajos';
import { abrirPanel, escaparRegex, servirRayos } from './ayuda';

// Criterio de aceptación de la Fase 5: con una fuente bloqueada a propósito, el
// sitio sigue funcionando y avisa qué falta.
//
// Se bloquea una fuente por vez, de dos formas: rechazando cada pedido y dejándolo
// sin respuesta. En cada caso se verifica que:
// - el bloqueo atrapó al menos un pedido y ninguna respuesta de esa fuente llegó;
// - el aviso de arriba nombra la fuente bloqueada como caída, y a ninguna otra;
// - las otras partes del sitio siguen entregando datos.

type Parte = 'satelite' | 'pronostico' | 'panel';
type Modo = 'rechazada' | 'sin respuesta';

interface Caso {
  readonly fuente: 'mapa-base' | 'gibs' | 'rayos' | 's3' | 'api';
  readonly host: string;
  /** Texto que tiene que aparecer en el aviso. */
  readonly nombre: string;
  /** Partes que tienen que seguir funcionando. */
  readonly siguen: readonly Parte[];
}

const CASOS: readonly Caso[] = [
  { fuente: 'gibs', host: HOST_GIBS, nombre: 'NASA GIBS', siguen: ['pronostico', 'panel'] },
  { fuente: 's3', host: HOST_S3, nombre: 'archivos de Open-Meteo', siguen: ['satelite', 'panel'] },
  { fuente: 'api', host: HOST_API, nombre: 'API de Open-Meteo', siguen: ['satelite', 'pronostico'] },
  { fuente: 'mapa-base', host: HOST_MAPA_BASE, nombre: 'OpenFreeMap', siguen: ['satelite', 'pronostico', 'panel'] },
  { fuente: 'rayos', host: HOST_DATOS, nombre: 'Rayos', siguen: ['satelite', 'pronostico', 'panel'] },
];

const MODOS: readonly Modo[] = ['rechazada', 'sin respuesta'];

/** Un tile de GIBS con la hora en la ruta, como los pide la capa de satélite. */
const TILE_GIBS = /\/default\/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ\/.+\.png$/;

interface Bloqueo {
  pedidos: number;
  respuestas: number;
}

/** Bloquea todo lo que va a un servidor, también lo que piden los workers. */
async function bloquear(contexto: BrowserContext, host: string, modo: Modo): Promise<Bloqueo> {
  const bloqueo: Bloqueo = { pedidos: 0, respuestas: 0 };
  await contexto.route(`${host}/**`, (ruta) => {
    bloqueo.pedidos++;
    if (modo === 'rechazada') void ruta.abort('connectionrefused');
    // Sin respuesta: no se responde nunca y el pedido queda colgado.
  });
  contexto.on('response', (respuesta) => {
    if (respuesta.url().startsWith(host)) bloqueo.respuestas++;
  });
  return bloqueo;
}

async function verSatelite(page: Page, tile: Promise<unknown>): Promise<void> {
  await expect(page.locator('#encabezado')).toHaveAttribute('data-tipo', 'observado');
  await expect(page.locator('html')).toHaveAttribute('data-hora-tile', /^\d{4}-/);
  await tile;
}

async function verPanel(page: Page): Promise<void> {
  await abrirPanel(page);
  const panel = page.locator('#panel-punto');
  await expect(panel).toHaveAttribute('data-listo', 'si', { timeout: 30_000 });
  const conValor = panel.locator('td[data-dominio="ecmwf_ifs"][data-valor]:not([data-valor=""])');
  await expect(conValor.first()).toBeAttached();
}

async function verPronostico(page: Page, contexto: BrowserContext): Promise<void> {
  const archivo = contexto.waitForEvent('response', {
    predicate: (r) => r.url().startsWith(HOST_S3) && r.url().includes('.om') && r.ok(),
    timeout: 60_000,
  });
  const corte = Number(await page.locator('#barra-tiempo').getAttribute('data-corte'));
  await page.locator('#barra-tiempo input[type=range]').fill(String(corte));
  const encabezado = page.locator('#encabezado');
  const hora = (await encabezado.getAttribute('data-hora-utc')) ?? '';
  await expect(encabezado).toHaveAttribute('data-validez-utc', hora, { timeout: 60_000 });
  await expect(encabezado).toHaveAttribute('data-cargando', 'no');
  await expect(page.locator('html')).toHaveAttribute('data-capa-om', new RegExp(`^om://${escaparRegex(HOST_S3)}/`));
  await archivo;
}

test.describe('fuente bloqueada', () => {
  test.setTimeout(150_000);

  for (const caso of CASOS) {
    for (const modo of MODOS) {
      test(`${caso.fuente} ${modo}: avisa y sigue funcionando`, async ({ page, context }) => {
        const bloqueo = await bloquear(context, caso.host, modo);
        // Los rayos reales dependen de que el trabajo programado haya corrido: se sirven de prueba.
        if (caso.fuente !== 'rayos') await servirRayos(context, HOST_DATOS);
        const tile = caso.siguen.includes('satelite')
          ? context.waitForEvent('response', {
              predicate: (r) => r.url().startsWith(HOST_GIBS) && TILE_GIBS.test(r.url()) && r.ok(),
              timeout: 90_000,
            })
          : Promise.resolve();

        await page.goto('./');
        await expect(page.locator('html[data-eje-listo]')).toBeAttached({ timeout: 60_000 });

        // El aviso nombra la fuente bloqueada como caída, y a ninguna otra.
        const aviso = page.locator('#estado-fuentes');
        const grupo = aviso.locator(`[data-fuente="${caso.fuente}"]`);
        await expect(grupo).toHaveAttribute('data-estado', 'caida', { timeout: 45_000 });
        await expect(aviso).toBeVisible();
        await expect(grupo).toContainText(caso.nombre);
        await expect(grupo).toContainText('siguen funcionando');
        // Rechazada: no se pudo conectar. Sin respuesta: venció el plazo de 15 s.
        await expect(grupo).toContainText(modo === 'rechazada' ? 'no se pudo' : '15 s');
        if (caso.fuente === 'mapa-base') await expect(page.locator('html')).toHaveAttribute('data-mapa-base', 'no');

        // Lo demás sigue entregando datos.
        if (caso.siguen.includes('satelite')) await verSatelite(page, tile);
        if (caso.siguen.includes('panel')) await verPanel(page);
        if (caso.siguen.includes('pronostico')) await verPronostico(page, context);

        const caidas = await aviso.locator('[data-fuente][data-estado="caida"]').evaluateAll((nodos) =>
          nodos.map((n) => (n as HTMLElement).dataset['fuente']),
        );
        expect(caidas, 'solo la fuente bloqueada figura caída').toEqual([caso.fuente]);
        expect(bloqueo.pedidos, 'el bloqueo atrapó pedidos').toBeGreaterThan(0);
        expect(bloqueo.respuestas, 'ninguna respuesta de la fuente bloqueada').toBe(0);
        test.info().annotations.push({
          type: 'aviso',
          description: (await grupo.innerText()).replace(/\s+/g, ' '),
        });
      });
    }
  }
});
