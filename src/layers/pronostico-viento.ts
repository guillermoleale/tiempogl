import { escalaOpenMeteo } from './om';
import type { CapaPronostico } from './tipos';

const KMH_POR_MS = 3.6;

/**
 * Viento medio a 10 m. Es la variable del modelo propio de la Fase 8: está en el
 * panel y en el mapa. Los archivos de Open-Meteo traen las componentes u y v, y
 * la librería calcula la velocidad. Los datos y la escala están en m/s; la
 * leyenda y el panel muestran km/h, redondeados.
 */
export const pronosticoViento: CapaPronostico = {
  id: 'viento',
  nombre: 'Viento',
  variable: 'wind_speed_10m',
  unidadesDatos: 'm/s',
  unidades: 'km/h',
  aUnidadMostrada: (valor) => Math.round(valor * KMH_POR_MS),
  decimales: 0,
  rotulos: [0, 5, 10, 18, 25, 40],
  escala: escalaOpenMeteo('wind_speed_10m'),
  notaLeyenda: 'Viento medio a 10 m. Los colores siguen la escala en m/s; los rótulos están pasados a km/h y redondeados.',
  calculadaCon: ['wind_u_component_10m', 'wind_v_component_10m'],
};
