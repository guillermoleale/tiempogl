import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

/**
 * Probabilidad de lluvia de un ensamble. Más allá de 5 días, el mapa la muestra en
 * lugar de la precipitación. Escala de la librería, en %, sin degradé.
 */
export const pronosticoProbabilidad: CapaPronostico<'precipitation_probability'> = {
  id: 'probabilidad',
  nombre: 'Probabilidad de lluvia',
  variable: 'precipitation_probability',
  unidadesDatos: '%',
  unidades: '%',
  aUnidadMostrada: (valor) => valor,
  decimales: 0,
  rotulos: [1, 6, 15, 30, 60, 100],
  escala: escalaOpenMeteo('precipitation_probability'),
  notaLeyenda: 'Probabilidad de más de 0,1 mm de lluvia, calculada por Open-Meteo con los miembros del ensamble.',
};
