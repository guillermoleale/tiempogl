import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

const KMH_POR_MS = 3.6;

/**
 * Ráfagas a 10 m. Los datos y la escala de la librería están en m/s; la leyenda
 * muestra km/h. Se convierten solo los rótulos.
 */
export const pronosticoRafagas: CapaPronostico = {
  id: 'rafagas',
  nombre: 'Ráfagas',
  variable: 'wind_gusts_10m',
  unidadesDatos: 'm/s',
  unidades: 'km/h',
  aUnidadMostrada: (valor) => Math.round(valor * KMH_POR_MS),
  decimales: 0,
  rotulos: [0, 5, 10, 18, 25, 40],
  escala: escalaOpenMeteo('wind_gusts_10m'),
  notaLeyenda: 'Los colores siguen la escala en m/s; los rótulos están pasados a km/h y redondeados.',
};
