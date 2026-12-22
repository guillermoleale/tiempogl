import type { GeoJSONSource, MapLibreMap } from 'maplibre-gl';
import type { ContornoCelda } from '../layers';

const FUENTE = 'punto-elegido';
/** Primera capa de la marca del punto: las capas raster van siempre debajo. */
export const CAPA_MARCA = `${FUENTE}-celda`;
const TINTA = '#1f2933';

/** Marca en el mapa el punto del panel y la celda de la que salen sus números. */
export class PuntoEnMapa {
  constructor(private readonly mapa: MapLibreMap) {
    mapa.addSource(FUENTE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    // Arriba de todo: las capas de pronóstico se agregan debajo de los rótulos del mapa base.
    mapa.addLayer({
      id: CAPA_MARCA,
      type: 'line',
      source: FUENTE,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'line-color': TINTA, 'line-width': 2 },
    });
    mapa.addLayer({
      id: `${FUENTE}-punto`,
      type: 'circle',
      source: FUENTE,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 5,
        'circle-color': TINTA,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });
  }

  mostrar(lat: number, lon: number, celda: ContornoCelda | null): void {
    const fuente = this.mapa.getSource<GeoJSONSource>(FUENTE);
    if (fuente === undefined) return;
    const punto: GeoJSON.Feature = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lon, lat] } };
    const features: GeoJSON.Feature[] = [punto];
    if (celda !== null) {
      features.unshift({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [celda.map(([x, y]) => [x, y])] },
      });
    }
    void fuente.setData({ type: 'FeatureCollection', features });
  }
}
