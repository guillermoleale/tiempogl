// Proyección cónica conforme de Lambert sobre una esfera, la de la grilla del WRF
// del SMN. Fórmulas de J. P. Snyder, «Map Projections: A Working Manual» (USGS,
// 1987), páginas 104 a 110. Valen en los dos hemisferios: en el sur, n es negativo.

export interface ProyeccionLambert {
  /** Paralelos estándar, en grados. Si son iguales, el cono es tangente. */
  readonly paralelos: readonly [number, number];
  readonly meridianoCentral: number;
  readonly latitudOrigen: number;
  /** Radio de la esfera, en metros. */
  readonly radioTierra: number;
}

export interface Lambert {
  /** Metros [x, y] en la proyección de un punto en grados. */
  aMetros(lat: number, lon: number): [number, number];
  /** Grados [lat, lon] de un punto en metros. */
  aGrados(x: number, y: number): [number, number];
  /**
   * Partes de `aMetros`, para recorrer muchos puntos: ρ depende solo de la
   * latitud y θ solo de la longitud. x = ρ·sen θ, y = ρ0 − ρ·cos θ.
   */
  rho(lat: number): number;
  theta(lon: number): number;
  readonly rho0: number;
}

const RAD = Math.PI / 180;

const tangente = (fi: number): number => Math.tan(Math.PI / 4 + fi / 2);

/** Diferencia de longitud entre -180° y 180°. */
function diferenciaLon(lon: number, centro: number): number {
  return ((((lon - centro + 180) % 360) + 360) % 360) - 180;
}

export function crearLambert(p: ProyeccionLambert): Lambert {
  const f1 = p.paralelos[0] * RAD;
  const f2 = p.paralelos[1] * RAD;
  const n =
    Math.abs(f1 - f2) < 1e-10
      ? Math.sin(f1)
      : Math.log(Math.cos(f1) / Math.cos(f2)) / Math.log(tangente(f2) / tangente(f1));
  const rf = (p.radioTierra * Math.cos(f1) * Math.pow(tangente(f1), n)) / n;
  const rho = (lat: number): number => rf / Math.pow(tangente(lat * RAD), n);
  const theta = (lon: number): number => n * diferenciaLon(lon, p.meridianoCentral) * RAD;
  const rho0 = rho(p.latitudOrigen);
  const signo = Math.sign(n);
  return {
    rho,
    theta,
    rho0,
    aMetros(lat, lon) {
      const r = rho(lat);
      const t = theta(lon);
      return [r * Math.sin(t), rho0 - r * Math.cos(t)];
    },
    aGrados(x, y) {
      const dy = rho0 - y;
      const r = signo * Math.hypot(x, dy);
      const t = Math.atan2(signo * x, signo * dy);
      const lat = (2 * Math.atan(Math.pow(rf / r, 1 / n)) - Math.PI / 2) / RAD;
      return [lat, p.meridianoCentral + t / n / RAD];
    },
  };
}
