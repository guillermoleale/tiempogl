import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

const KMH_POR_MS = 3.6;

/**
 * Viento medio a 10 m. Solo está en el panel, no en el mapa: es la variable del
 * modelo propio de la Fase 8. La API lo entrega en m/s, como las ráfagas; se
 * muestra en km/h, redondeado. La escala de colores es la de la librería y no
 * se dibuja.
 */
export const pronosticoViento: CapaPronostico<'wind_speed_10m'> = {
  id: 'viento',
  nombre: 'Viento',
  variable: 'wind_speed_10m',
  unidadesDatos: 'm/s',
  unidades: 'km/h',
  aUnidadMostrada: (valor) => Math.round(valor * KMH_POR_MS),
  decimales: 0,
  rotulos: [0, 5, 10, 18, 25, 40],
  escala: escalaOpenMeteo('wind_speed_10m'),
  notaLeyenda: 'Viento medio a 10 m. Los datos están en m/s; se muestran pasados a km/h y redondeados.',
};
