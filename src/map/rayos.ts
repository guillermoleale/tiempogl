import type { GeoJSONSource, MapLibreMap } from 'maplibre-gl';
import type { CapaRayos } from '../layers';
import { ATRIBUCION_GLM } from '../sources/atribuciones';
import type { VentanaRayos } from '../sources/rayos';
import { CAPA_MARCA } from './punto';

const FUENTE = 'rayos';

/** Un punto por rayo, con los segundos desde el inicio de la ventana y la marca de calidad de NOAA. */
export function geojsonRayos(ventana: VentanaRayos | null): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: 'FeatureCollection',
    features: (ventana?.rayos ?? []).map((r) => ({
      type: 'Feature',
      properties: { segundos: r.segundos, calidad: r.calidad },
      geometry: { type: 'Point', coordinates: [r.lon, r.lat] },
    })),
  };
}

/**
 * Rayos de una ventana de 10 min, encima del satélite y de los rótulos, debajo
 * del punto elegido. Sin ventana, la capa se oculta: así su atribución sale de
 * la línea de créditos cuando no hay rayos en pantalla.
 */
export class RayosEnMapa {
  private visible: VentanaRayos | null = null;

  constructor(
    private readonly mapa: MapLibreMap,
    capa: CapaRayos,
  ) {
    mapa.addSource(FUENTE, { type: 'geojson', data: geojsonRayos(null), attribution: ATRIBUCION_GLM });
    mapa.addLayer(
      {
        id: FUENTE,
        type: 'circle',
        source: FUENTE,
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': capa.radio,
          'circle-color': capa.color,
          'circle-stroke-color': capa.borde,
          'circle-stroke-width': 1,
        },
      },
      mapa.getLayer(CAPA_MARCA) ? CAPA_MARCA : undefined,
    );
  }

  /** Ventana que está en el mapa, o null si no hay rayos dibujados. */
  get ventanaVisible(): VentanaRayos | null {
    return this.visible;
  }

  mostrar(ventana: VentanaRayos | null): void {
    if (ventana === this.visible) return;
    this.visible = ventana;
    void this.mapa.getSource<GeoJSONSource>(FUENTE)?.setData(geojsonRayos(ventana));
    this.mapa.setLayoutProperty(FUENTE, 'visibility', ventana === null ? 'none' : 'visible');
  }
}
