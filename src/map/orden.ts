import type { MapLibreMap } from 'maplibre-gl';
import { CAPA_MARCA } from './punto';

/**
 * Capa delante de la cual se agregan las capas raster: el primer rótulo del mapa
 * base, para que los nombres se sigan leyendo. Con el fondo liso no hay rótulos:
 * entonces van debajo de la marca del punto elegido.
 */
export function capaDebajoDeRotulos(mapa: MapLibreMap): string | undefined {
  const rotulo = mapa.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  if (rotulo !== undefined) return rotulo;
  return mapa.getLayer(CAPA_MARCA) ? CAPA_MARCA : undefined;
}
