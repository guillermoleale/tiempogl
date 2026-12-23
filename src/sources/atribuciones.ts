// Enlaces de atribución y de licencias de cada fuente. Los términos se leyeron el
// 22/12/2026 en las páginas de cada fuente (ver docs/spike.md, punto 13).

export const ENLACES = {
  openMeteo: 'https://open-meteo.com/',
  openMeteoTerminos: 'https://open-meteo.com/en/terms',
  openMeteoLicencia: 'https://open-meteo.com/en/licence',
  ccBy4: 'https://creativecommons.org/licenses/by/4.0/',
  gibs: 'https://nasa-gibs.github.io/gibs-api-docs/',
  openFreeMap: 'https://openfreemap.org/',
  openMapTiles: 'https://openmaptiles.org/',
  osmCopyright: 'https://www.openstreetmap.org/copyright',
  libreriaCapas: 'https://github.com/open-meteo/weather-map-layer',
  /** Datos de GOES en AWS: licencia y atribución que pide NOAA. */
  noaaGoes: 'https://registry.opendata.aws/noaa-goes/',
  /** Trabajos programados que arman las capas extra. */
  codigoTrabajos: 'https://github.com/guillermoleale/tiempogl-trabajos',
  /** El código de este sitio, bajo la GPL. */
  codigoFuente: 'https://github.com/guillermoleale/tiempogl',
} as const;

/** Atribución de las capas de pronóstico en el mapa. Open-Meteo pide un enlace junto a sus datos. */
export const ATRIBUCION_OPEN_METEO = `Pronóstico: <a href="${ENLACES.openMeteo}">Open-Meteo.com</a> (<a href="${ENLACES.ccBy4}">CC BY 4.0</a>)`;

/** Atribución de los rayos en el mapa. NOAA pide atribución y que un dato recortado no se presente como original. */
export const ATRIBUCION_GLM = `Rayos: <a href="${ENLACES.noaaGoes}">NOAA</a> · GOES-19 GLM, recortados por región en este sitio`;

/** Atribución de las imágenes de satélite en el mapa. */
export const ATRIBUCION_GIBS = `Imágenes: <a href="${ENLACES.gibs}">NASA GIBS</a> · GOES-East ABI`;
