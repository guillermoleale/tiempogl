import { describe, expect, it } from 'vitest';
import { crearLambert } from './lambert';

// Proyección y grilla del WRF del SMN, leídas de WRFDETAR_01H_20261223_06_012.nc.
const PROYECCION = {
  paralelos: [-35, -35] as const,
  meridianoCentral: -65,
  latitudOrigen: -34.9999885559082,
  radioTierra: 6_370_000,
};
const X0 = -1_996_000;
const Y0 = -2_496_000;
const PASO = 4000;

// Latitud y longitud de algunas celdas, tal como vienen en las variables `lat` y
// `lon` del mismo archivo. La fila 0 es la del sur. [679, 600] es la de Rosario.
const CELDAS = [
  { i: 0, j: 0, lat: -54.38684, lon: -94.33081 },
  { i: 998, j: 1248, lat: -11.64596, lon: -47.96869 },
  { i: 998, j: 0, lat: -54.38684, lon: -35.66919 },
  { i: 0, j: 1248, lat: -11.64596, lon: -82.03131 },
  { i: 499, j: 624, lat: -34.99999, lon: -65.0 },
  { i: 600, j: 679, lat: -32.94287, lon: -60.67139 },
  { i: 800, j: 300, lat: -45.76015, lon: -49.70401 },
  { i: 150, j: 1100, lat: -17.35235, lon: -77.60834 },
];

describe('Lambert del WRF', () => {
  const lambert = crearLambert(PROYECCION);

  it('la latitud y longitud de cada celda caen en el centro de esa celda', () => {
    for (const c of CELDAS) {
      const [x, y] = lambert.aMetros(c.lat, c.lon);
      expect(Math.abs(x - (X0 + c.i * PASO)), `x de [${String(c.j)}, ${String(c.i)}]`).toBeLessThan(20);
      expect(Math.abs(y - (Y0 + c.j * PASO)), `y de [${String(c.j)}, ${String(c.i)}]`).toBeLessThan(20);
    }
  });

  it('ida y vuelta: de metros a grados y de grados a metros', () => {
    for (const c of CELDAS) {
      const [x, y] = lambert.aMetros(c.lat, c.lon);
      const [lat, lon] = lambert.aGrados(x, y);
      expect(lat).toBeCloseTo(c.lat, 9);
      expect(lon).toBeCloseTo(c.lon, 9);
    }
  });

  it('las partes ρ y θ dan lo mismo que aMetros', () => {
    const [x, y] = lambert.aMetros(-32.95, -60.65);
    const rho = lambert.rho(-32.95);
    const theta = lambert.theta(-60.65);
    expect(rho * Math.sin(theta)).toBeCloseTo(x, 6);
    expect(lambert.rho0 - rho * Math.cos(theta)).toBeCloseTo(y, 6);
  });

  it('con dos paralelos distintos, el origen sigue en (0, 0)', () => {
    const otra = crearLambert({ ...PROYECCION, paralelos: [-30, -50], latitudOrigen: -40 });
    const [x, y] = otra.aMetros(-40, -65);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0, 6);
    const [lat, lon] = otra.aGrados(...otra.aMetros(-25, -80));
    expect(lat).toBeCloseTo(-25, 9);
    expect(lon).toBeCloseTo(-80, 9);
  });
});
