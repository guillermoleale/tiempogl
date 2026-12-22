import type { CapaSatelite } from './tipos';

/** GeoColor: imagen compuesta en colores, sin escala de valores. */
export const sateliteGeocolor: CapaSatelite = {
  id: 'geocolor',
  nombre: 'GeoColor',
  descripcion: 'GeoColor',
  fuente: 'GOES-East ABI · NASA GIBS',
  producto: {
    id: 'GOES-East_ABI_GeoColor',
    tileMatrixSet: 'GoogleMapsCompatible_Level7',
    zoomMaximo: 7,
  },
  opacidad: 0.9,
  escalaGibs: null,
  tituloLeyenda: null,
  unidades: null,
  notaLeyenda: 'Imagen compuesta en colores, sin escala de valores.',
};
