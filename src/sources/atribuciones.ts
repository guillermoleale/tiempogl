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
  /** El código de este sitio, bajo la GPL. */
  codigoFuente: 'https://github.com/guillermoleale/tiempogl',
} as const;

/** Atribución de las capas de pronóstico en el mapa. Open-Meteo pide un enlace junto a sus datos. */
export const ATRIBUCION_OPEN_METEO = `Pronóstico: <a href="${ENLACES.openMeteo}">Open-Meteo.com</a> (<a href="${ENLACES.ccBy4}">CC BY 4.0</a>)`;

/** Atribución de las imágenes de satélite en el mapa. */
export const ATRIBUCION_GIBS = `Imágenes: <a href="${ENLACES.gibs}">NASA GIBS</a> · GOES-East ABI`;
