import type { MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { ESPERA_MAXIMA_MS } from '../config';

/** Fondo liso, sin pedidos a ningún servidor: se usa si el mapa base no carga. */
export const ESTILO_LISO: StyleSpecification = {
  version: 8,
  name: 'Fondo liso',
  sources: {},
  layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': '#dde2e8' } }],
};

/** Cómo terminó la carga del mapa base. `problema` es null si cargó bien. */
export interface ResultadoMapaBase {
  readonly problema: string | null;
}

/**
 * Espera a que el mapa cargue. Si el estilo del mapa base falla antes de llegar,
 * o el mapa no termina de cargar en `esperaMs`, lo cambia por el fondo liso y
 * sigue: las capas del sitio no dependen del mapa base.
 */
export function esperarMapaBase(mapa: MapLibreMap, esperaMs = ESPERA_MAXIMA_MS): Promise<ResultadoMapaBase> {
  return new Promise((resolver) => {
    let estiloRecibido = false;
    let problema: string | null = null;
    const alCargar = (): void => {
      clearTimeout(espera);
      mapa.off('error', alFallar);
      mapa.off('styledata', alRecibirEstilo);
      resolver({ problema });
    };
    const usarFondoLiso = (motivo: string): void => {
      if (problema !== null) return;
      problema = motivo;
      clearTimeout(espera);
      mapa.setStyle(ESTILO_LISO, { diff: false });
    };
    const alRecibirEstilo = (): void => {
      estiloRecibido = true;
    };
    // Un error antes de recibir el estilo es el pedido del estilo que falló.
    const alFallar = (): void => {
      if (!estiloRecibido) usarFondoLiso('no se pudo leer el estilo');
    };
    const espera = setTimeout(() => {
      usarFondoLiso(`no terminó de cargar en ${String(Math.round(esperaMs / 1000))} s`);
    }, esperaMs);
    if (mapa.loaded()) {
      alCargar();
      return;
    }
    mapa.once('load', alCargar);
    mapa.on('error', alFallar);
    mapa.on('styledata', alRecibirEstilo);
  });
}
