import { describe, expect, it } from 'vitest';
import type { EscalaOm } from './om';
import { armarColores, celdaEn, contornoCelda, dibujarTile, leerRejilla, limitesRejilla, valorCelda } from './rejilla';

const SIN_DATO = -32768;

/** Archivo sin comprimir con el formato del trabajo programado, de una grilla chica. */
function armarArchivo(cabecera: Record<string, unknown>, enteros: number[]): Uint8Array {
  const texto = new TextEncoder().encode(JSON.stringify(cabecera));
  const n = enteros.length;
  const bytes = new Uint8Array(4 + texto.length + 2 * n);
  new DataView(bytes.buffer).setUint32(0, texto.length, true);
  bytes.set(texto, 4);
  enteros.forEach((e, k) => {
    const v = e & 0xffff;
    bytes[4 + texto.length + k] = v & 0xff;
    bytes[4 + texto.length + n + k] = v >> 8;
  });
  return bytes;
}

// Proyección del WRF del SMN y 5 × 3 celdas de 4 km centradas en la de Rosario.
const CABECERA = {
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
  sinDato: SIN_DATO,
};
// Fila por fila de sur a norte: cada celda vale 10·j + i + 0,07. La del noreste no tiene dato.
const ENTEROS = Array.from({ length: 15 }, (_, k) =>
  k === 14 ? SIN_DATO : 100 * (10 * Math.floor(k / 5) + (k % 5)) + 7,
);
const ROSARIO = { lat: -32.94287, lon: -60.67139 };

describe('grilla del WRF', () => {
  const rejilla = leerRejilla(armarArchivo(CABECERA, ENTEROS));

  it('lee la cabecera y cada valor en su celda, con la fila 0 al sur', () => {
    expect(rejilla.cabecera.divisor).toBe(100);
    expect(rejilla.cabecera.validez.toISOString()).toBe('2026-12-23T17:00:00.000Z');
    expect(valorCelda(rejilla, { i: 0, j: 0 })).toBe(0.07);
    expect(valorCelda(rejilla, { i: 2, j: 1 })).toBe(12.07);
    expect(valorCelda(rejilla, { i: 3, j: 2 })).toBe(23.07);
    expect(valorCelda(rejilla, { i: 4, j: 2 })).toBeNull();
  });

  it('un punto cae en la celda que lo contiene; fuera de la grilla, en ninguna', () => {
    expect(celdaEn(rejilla, ROSARIO.lat, ROSARIO.lon)).toEqual({ i: 2, j: 1 });
    // 4 km al norte de Rosario: la fila de arriba.
    expect(celdaEn(rejilla, ROSARIO.lat + 0.036, ROSARIO.lon)).toEqual({ i: 2, j: 2 });
    expect(celdaEn(rejilla, -34.6, -58.4)).toBeNull();
  });

  it('el contorno de la celda rodea el punto y cierra', () => {
    const contorno = contornoCelda(rejilla, { i: 2, j: 1 });
    expect(contorno).toHaveLength(5);
    expect(contorno[0]).toEqual(contorno[4]);
    const lons = contorno.map(([lon]) => lon);
    const lats = contorno.map(([, lat]) => lat);
    expect(Math.min(...lons)).toBeLessThan(ROSARIO.lon);
    expect(Math.max(...lons)).toBeGreaterThan(ROSARIO.lon);
    expect(Math.min(...lats)).toBeLessThan(ROSARIO.lat);
    expect(Math.max(...lats)).toBeGreaterThan(ROSARIO.lat);
    // Una celda de 4 km mide unos 0,036° de latitud.
    expect(Math.max(...lats) - Math.min(...lats)).toBeCloseTo(0.036, 2);
  });

  it('los límites contienen todas las esquinas de la grilla', () => {
    const [oeste, sur, este, norte] = limitesRejilla(rejilla);
    for (const [lon, lat] of [...contornoCelda(rejilla, { i: 0, j: 0 }), ...contornoCelda(rejilla, { i: 4, j: 2 })]) {
      expect(lon).toBeGreaterThanOrEqual(oeste - 1e-9);
      expect(lon).toBeLessThanOrEqual(este + 1e-9);
      expect(lat).toBeGreaterThanOrEqual(sur - 1e-9);
      expect(lat).toBeLessThanOrEqual(norte + 1e-9);
    }
    expect(este - oeste).toBeLessThan(0.3);
  });

  it('rechaza otro formato o datos de otro largo', () => {
    expect(() => leerRejilla(armarArchivo({ ...CABECERA, formato: 'otro' }, ENTEROS))).toThrow(/formato/);
    expect(() => leerRejilla(armarArchivo(CABECERA, ENTEROS.slice(1)))).toThrow(/bytes/);
    expect(() => leerRejilla(armarArchivo({ ...CABECERA, escala: 0.3 }, ENTEROS))).toThrow(/escala/);
  });
});

describe('colores y tiles', () => {
  const ESCALA: EscalaOm = {
    unidad: 'mm',
    franjas: [
      { desde: 0.01, rgba: [1, 2, 3, 0] },
      { desde: 0.055, rgba: [10, 20, 30, 0.4] },
      { desde: 1, rgba: [100, 110, 120, 1] },
    ],
  };
  const colores = armarColores(ESCALA, 100, SIN_DATO);
  const rgba = (entero: number): number[] => [...new Uint8Array(colores.buffer, 4 * (entero + 32768), 4)];

  it('cada franja va desde su corte incluido; debajo del primero, el primer color; sin dato, transparente', () => {
    expect(rgba(-500)).toEqual([1, 2, 3, 0]);
    expect(rgba(5)).toEqual([1, 2, 3, 0]);
    expect(rgba(6)).toEqual([10, 20, 30, 102]);
    expect(rgba(99)).toEqual([10, 20, 30, 102]);
    expect(rgba(100)).toEqual([100, 110, 120, 255]);
    expect(rgba(32767)).toEqual([100, 110, 120, 255]);
    expect(rgba(SIN_DATO)).toEqual([0, 0, 0, 0]);
  });

  it('el píxel de Rosario toma el color de su celda y lo de fuera de la grilla queda transparente', () => {
    const rejilla = leerRejilla(armarArchivo(CABECERA, ENTEROS));
    const z = 10;
    const tam = 256;
    const n = 2 ** z;
    const mx = ((ROSARIO.lon + 180) / 360) * n;
    const rad = (ROSARIO.lat * Math.PI) / 180;
    const my = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const pixeles = dibujarTile(rejilla, colores, z, Math.floor(mx), Math.floor(my), tam);
    const px = Math.floor((mx - Math.floor(mx)) * tam);
    const py = Math.floor((my - Math.floor(my)) * tam);
    // 12,07 cae en la tercera franja.
    expect(pixeles[py * tam + px]).toBe(colores[1207 + 32768]);
    const pintados = pixeles.filter((p) => p !== 0).length;
    expect(pintados).toBeGreaterThan(0);
    expect(pintados).toBeLessThan(tam * tam);
  });
});

// Grilla en grados del modelo propio: 5 × 3 celdas de 0,1° con Rosario Aero en la del centro.
const CABECERA_GRADOS = {
  formato: 'tiempogl-rejilla-1',
  variable: 'wind_speed_10m',
  unidad: 'm/s',
  corrida: '2026-12-27T06:00:00Z',
  validez: '2026-12-30T12:00:00Z',
  nx: 5,
  ny: 3,
  x0: -60.983333,
  y0: -33.0,
  dx: 0.1,
  dy: 0.1,
  proyeccion: { tipo: 'latlon' },
  escala: 0.01,
  sinDato: SIN_DATO,
};
const AERO = { lat: -32.90361, lon: -60.78444 };

describe('grilla en grados del modelo propio', () => {
  const rejilla = leerRejilla(armarArchivo(CABECERA_GRADOS, ENTEROS));

  it('no tiene proyección y el punto cae en la celda más cercana a su centro', () => {
    expect(rejilla.lambert).toBeNull();
    expect(celdaEn(rejilla, AERO.lat, AERO.lon)).toEqual({ i: 2, j: 1 });
    expect(valorCelda(rejilla, { i: 2, j: 1 })).toBe(12.07);
    // 0,1° al norte: la fila de arriba. Fuera del rectángulo: ninguna.
    expect(celdaEn(rejilla, AERO.lat + 0.1, AERO.lon)).toEqual({ i: 2, j: 2 });
    expect(celdaEn(rejilla, AERO.lat + 0.3, AERO.lon)).toBeNull();
    expect(celdaEn(rejilla, AERO.lat, AERO.lon - 0.3)).toBeNull();
  });

  it('el contorno y los límites son rectángulos de 0,1° alrededor de los centros', () => {
    const contorno = contornoCelda(rejilla, { i: 2, j: 1 });
    const lons = contorno.map(([lon]) => lon);
    const lats = contorno.map(([, lat]) => lat);
    expect(Math.min(...lons)).toBeCloseTo(-60.833333, 6);
    expect(Math.max(...lons)).toBeCloseTo(-60.733333, 6);
    expect(Math.min(...lats)).toBeCloseTo(-32.95, 6);
    expect(Math.max(...lats)).toBeCloseTo(-32.85, 6);
    const [oeste, sur, este, norte] = limitesRejilla(rejilla);
    expect(oeste).toBeCloseTo(-61.033333, 6);
    expect(este).toBeCloseTo(-60.533333, 6);
    expect(sur).toBeCloseTo(-33.05, 6);
    expect(norte).toBeCloseTo(-32.75, 6);
  });

  it('el píxel de Rosario Aero toma el color de su celda y fuera de la grilla queda transparente', () => {
    const colores = armarColores(
      { unidad: 'm/s', franjas: [{ desde: 0, rgba: [1, 2, 3, 1] }, { desde: 10, rgba: [100, 110, 120, 1] }] },
      100,
      SIN_DATO,
    );
    const z = 9;
    const tam = 256;
    const n = 2 ** z;
    const mx = ((AERO.lon + 180) / 360) * n;
    const rad = (AERO.lat * Math.PI) / 180;
    const my = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const pixeles = dibujarTile(rejilla, colores, z, Math.floor(mx), Math.floor(my), tam);
    const px = Math.floor((mx - Math.floor(mx)) * tam);
    const py = Math.floor((my - Math.floor(my)) * tam);
    expect(pixeles[py * tam + px]).toBe(colores[1207 + 32768]);
    const pintados = pixeles.filter((p) => p !== 0).length;
    expect(pintados).toBeGreaterThan(0);
    expect(pintados).toBeLessThan(tam * tam);
  });

  it('rechaza una proyección que no conoce', () => {
    expect(() => leerRejilla(armarArchivo({ ...CABECERA_GRADOS, proyeccion: { tipo: 'otra' } }, ENTEROS))).toThrow(
      /proyección/,
    );
  });
});
