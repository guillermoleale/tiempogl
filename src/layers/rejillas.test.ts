import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pedirDatosRejilla } from '../sources/trabajos';
import { precargarCapaRejilla, urlCapaRejilla, valorEnPuntoRejilla } from './rejillas';

// La bajada de cada archivo se reemplaza por una que la prueba termina cuando quiere.
vi.mock('../sources/trabajos', async (original) => ({
  ...(await original<typeof import('../sources/trabajos')>()),
  pedirDatosRejilla: vi.fn(),
}));

/** Grilla de 5 × 3 celdas de 4 km del WRF del SMN, centrada en la de Rosario, con 20,07 en todas. */
function archivoDePrueba(): Uint8Array {
  const cabecera = {
    formato: 'tiempogl-rejilla-1',
    variable: 'temperature_2m',
    unidad: '°C',
    corrida: '2026-12-23T06:00:00Z',
    validez: '2026-12-23T17:00:00Z',
    nx: 5,
    ny: 3,
    x0: 396_000,
    y0: 216_000,
    dx: 4000,
    dy: 4000,
    proyeccion: {
      tipo: 'lambert_conformal_conic',
      paralelos: [-35, -35],
      meridianoCentral: -65,
      latitudOrigen: -34.9999885559082,
      radioTierra: 6_370_000,
    },
    escala: 0.01,
    sinDato: -32768,
  };
  const texto = new TextEncoder().encode(JSON.stringify(cabecera));
  const n = 15;
  const bytes = new Uint8Array(4 + texto.length + 2 * n);
  new DataView(bytes.buffer).setUint32(0, texto.length, true);
  bytes.set(texto, 4);
  bytes.fill(2007 & 0xff, 4 + texto.length, 4 + texto.length + n);
  bytes.fill(2007 >> 8, 4 + texto.length + n);
  return bytes;
}

const ROSARIO = { lat: -32.94287, lon: -60.67139 };

interface Bajada {
  readonly url: string;
  readonly senal: AbortSignal | undefined;
  readonly terminar: () => void;
}

let bajadas: Bajada[] = [];
let carpetas = 0;

beforeEach(() => {
  bajadas = [];
  vi.mocked(pedirDatosRejilla).mockImplementation(
    (url, senal) =>
      new Promise((resolver, rechazar) => {
        senal?.addEventListener('abort', () => {
          rechazar(new DOMException('cortada', 'AbortError'));
        });
        bajadas.push({
          url,
          senal,
          terminar: () => {
            resolver(archivoDePrueba());
          },
        });
      }),
  );
});

/** Carpeta nueva en cada prueba: el caché de grillas es del módulo. */
function carpeta(): string {
  carpetas += 1;
  return `https://datos.prueba/wrf/${String(carpetas)}`;
}

const vaciar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('bajada compartida entre la precarga y la capa', () => {
  it('cortar la precarga no corta la bajada que también espera la capa', async () => {
    const c = carpeta();
    const control = new AbortController();
    const precarga = precargarCapaRejilla(c, 'temperature_2m', control.signal);
    const capa = valorEnPuntoRejilla(urlCapaRejilla('wrf', c, 'temperature_2m'), ROSARIO.lat, ROSARIO.lon);
    expect(bajadas.length, 'una sola bajada para los dos').toBe(1);

    control.abort();
    await expect(precarga).rejects.toThrow();
    expect(bajadas[0]?.senal?.aborted, 'la bajada sigue').toBe(false);

    bajadas[0]?.terminar();
    expect(await capa).toBe(20.07);
  });

  it('sin nadie más esperándola, cortar la precarga corta la bajada, y el próximo pedido la vuelve a bajar', async () => {
    const c = carpeta();
    const control = new AbortController();
    const precarga = precargarCapaRejilla(c, 'temperature_2m', control.signal);
    control.abort();
    await expect(precarga).rejects.toThrow();
    expect(bajadas[0]?.senal?.aborted).toBe(true);

    const capa = valorEnPuntoRejilla(urlCapaRejilla('wrf', c, 'temperature_2m'), ROSARIO.lat, ROSARIO.lon);
    await vaciar();
    expect(bajadas.length).toBe(2);
    bajadas[1]?.terminar();
    expect(await capa).toBe(20.07);
  });

  it('con dos pedidos que se pueden cortar, la bajada sigue mientras uno la espere', async () => {
    const c = carpeta();
    const primero = new AbortController();
    const segundo = new AbortController();
    const a = precargarCapaRejilla(c, 'temperature_2m', primero.signal);
    const b = precargarCapaRejilla(c, 'temperature_2m', segundo.signal);
    primero.abort();
    await expect(a).rejects.toThrow();
    expect(bajadas[0]?.senal?.aborted).toBe(false);
    bajadas[0]?.terminar();
    await expect(b).resolves.toBeUndefined();
    expect(bajadas.length).toBe(1);
  });
});
