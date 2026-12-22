import { MapLibreMap, setWorkerUrl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { BASEMAP_STYLE_URL } from '../sources/basemap';
import { CENTRO_INICIAL, ZOOM_INICIAL } from './config';

// MapLibre arma la URL de su worker junto al módulo principal, pero Vite empaqueta
// ese módulo y no copia el worker. Con `?url`, Vite lo copia a la salida y da su URL,
// que respeta import.meta.env.BASE_URL.
setWorkerUrl(urlWorker);

export function createMap(container: HTMLElement): MapLibreMap {
  return new MapLibreMap({
    container,
    style: BASEMAP_STYLE_URL,
    center: [CENTRO_INICIAL.lon, CENTRO_INICIAL.lat],
    zoom: ZOOM_INICIAL,
    // Siempre a la vista: cada fuente con su enlace, y el enlace a la página de los datos.
    attributionControl: {
      compact: false,
      customAttribution: `<a href="${import.meta.env.BASE_URL}acerca.html">Acerca de los datos</a>`,
    },
  });
}
