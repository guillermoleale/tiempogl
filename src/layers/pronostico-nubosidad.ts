import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

/** Nubosidad total, en porcentaje del cielo cubierto. */
export const pronosticoNubosidad: CapaPronostico = {
  id: 'nubosidad',
  nombre: 'Nubosidad',
  variable: 'cloud_cover',
  unidadesDatos: '%',
  unidades: '%',
  aUnidadMostrada: (valor) => valor,
  decimales: 0,
  rotulos: [0, 20, 40, 60, 80],
  escala: escalaOpenMeteo('cloud_cover'),
  notaLeyenda: null,
};
