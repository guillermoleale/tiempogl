import type { CapaRayos } from './tipos';

/**
 * Rayos del GLM de GOES-19: cada punto es un rayo («flash») tal como lo da NOAA,
 * en el centro de sus eventos. Un paso observado muestra los rayos de los
 * 10 minutos que empiezan a la hora de su imagen, que es lo que tarda el
 * satélite en barrer el disco completo.
 */
export const observadoRayos: CapaRayos = {
  id: 'rayos',
  nombre: 'Rayos (GLM)',
  descripcion: 'Rayos detectados por el GLM',
  fuente: 'GOES-19 GLM · NOAA',
  color: '#ffd400',
  borde: '#3d2b00',
  radio: 3,
  leyenda: 'Un punto por rayo en los 10 min que empiezan a la hora del paso. Ubicación aproximada: celdas de 8 km.',
};
