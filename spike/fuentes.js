// URLs de las fuentes que prueba la Fase 0. Todas sin key.
export const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
export const OM_S3 = 'https://openmeteo.s3.amazonaws.com/data_spatial';
export const API_PUNTO = 'https://api.open-meteo.com/v1/forecast';
export const ESTILO_BASE = 'https://tiles.openfreemap.org/styles/liberty';

// Capas GOES-East y su TileMatrixSet, tomados de GetCapabilities (EPSG:3857).
export const CAPAS_GIBS = {
  ir: { id: 'GOES-East_ABI_Band13_Clean_Infrared', tms: 'GoogleMapsCompatible_Level6', maxzoom: 6 },
  geocolor: { id: 'GOES-East_ABI_GeoColor', tms: 'GoogleMapsCompatible_Level7', maxzoom: 7 },
  airmass: { id: 'GOES-East_ABI_Air_Mass', tms: 'GoogleMapsCompatible_Level6', maxzoom: 6 },
};

export const ROSARIO = { lat: -32.95, lon: -60.65 };
