import type { CapaSatelite } from './tipos';

/** Infrarrojo limpio, banda 13 (10,3 µm): temperatura de brillo de los topes nubosos. */
export const sateliteInfrarrojo: CapaSatelite = {
  id: 'infrarrojo',
  nombre: 'Infrarrojo',
  descripcion: 'Infrarrojo banda 13 (10,3 µm)',
  fuente: 'GOES-East ABI · NASA GIBS',
  producto: {
    id: 'GOES-East_ABI_Band13_Clean_Infrared',
    tileMatrixSet: 'GoogleMapsCompatible_Level6',
    zoomMaximo: 6,
  },
  opacidad: 0.85,
  escalaGibs: 'Clean_Longwave_Infrared_Window_Band',
  tituloLeyenda: 'Temperatura de brillo',
  unidades: '°C',
  notaLeyenda: null,
};
