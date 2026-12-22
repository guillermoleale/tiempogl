import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

/**
 * Precipitación. La librería la dibuja en mm por hora: en los pasos de 3 o 6 h
 * divide el total del paso por su duración. El encabezado avisa la duración del paso.
 */
export const pronosticoPrecipitacion: CapaPronostico = {
  id: 'precipitacion',
  nombre: 'Precipitación',
  variable: 'precipitation',
  unidadesDatos: 'mm/h',
  unidades: 'mm/h',
  aUnidadMostrada: (valor) => valor,
  decimales: 1,
  rotulos: [0.2, 1, 2, 4.5, 8, 12, 20, 30],
  escala: escalaOpenMeteo('precipitation'),
  notaLeyenda: null,
};
