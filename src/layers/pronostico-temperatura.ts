import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

/** Temperatura a 2 m. */
export const pronosticoTemperatura: CapaPronostico = {
  id: 'temperatura',
  nombre: 'Temperatura',
  variable: 'temperature_2m',
  unidadesDatos: '°C',
  unidades: '°C',
  aUnidadMostrada: (valor) => valor,
  decimales: 1,
  rotulos: [-20, -10, 0, 10, 20, 30, 40],
  escala: escalaOpenMeteo('temperature_2m'),
  notaLeyenda: null,
};
