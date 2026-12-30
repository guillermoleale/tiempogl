// Zona de datos de los archivos .om: qué parte de la grilla se baja.

/** Rectángulo en grados. */
export interface Zona {
  readonly oeste: number;
  readonly sur: number;
  readonly este: number;
  readonly norte: number;
}

/**
 * Margen alrededor del punto del panel, en grados. Cubre la celda del punto y la
 * celda de la API, que puede tener el centro un poco más allá.
 */
const MARGEN_PUNTO_GRADOS = 1;

/**
 * La vista del mapa, ampliada hasta el punto del panel con su margen. Así el
 * valor de la capa en el punto («En el mapa») se lee aunque el punto salga de la
 * vista.
 */
export function zonaDeDatos(vista: Zona, punto: { readonly lat: number; readonly lon: number }): Zona {
  return {
    oeste: Math.min(vista.oeste, punto.lon - MARGEN_PUNTO_GRADOS),
    sur: Math.min(vista.sur, punto.lat - MARGEN_PUNTO_GRADOS),
    este: Math.max(vista.este, punto.lon + MARGEN_PUNTO_GRADOS),
    norte: Math.max(vista.norte, punto.lat + MARGEN_PUNTO_GRADOS),
  };
}
