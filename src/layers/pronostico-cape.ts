import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

/** CAPE: energía disponible para la convección. */
export const pronosticoCape: CapaPronostico = {
  id: 'cape',
  nombre: 'CAPE',
  variable: 'cape',
  unidadesDatos: 'J/kg',
  unidades: 'J/kg',
  aUnidadMostrada: (valor) => valor,
  decimales: 0,
  rotulos: [0, 250, 1000, 2000, 3000, 4000],
  escala: escalaOpenMeteo('cape'),
  notaLeyenda: null,
};
