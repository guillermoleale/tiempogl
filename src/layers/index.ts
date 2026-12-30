import { observadoRayos } from './observado-rayos';
import { pronosticoCape } from './pronostico-cape';
import { pronosticoNubosidad } from './pronostico-nubosidad';
import { pronosticoPrecipitacion } from './pronostico-precipitacion';
import { pronosticoProbabilidad } from './pronostico-probabilidad';
import { pronosticoRafagas } from './pronostico-rafagas';
import { pronosticoTemperatura } from './pronostico-temperatura';
import { pronosticoViento } from './pronostico-viento';
import { sateliteGeocolor } from './satelite-geocolor';
import { sateliteInfrarrojo } from './satelite-infrarrojo';
import type { CapaPanel, CapaPronostico, CapaSatelite } from './tipos';

/** Capas de satélite disponibles, en el orden del selector. La primera es la de entrada. */
export const CAPAS_SATELITE: readonly [CapaSatelite, ...CapaSatelite[]] = [sateliteInfrarrojo, sateliteGeocolor];

/** Capas de pronóstico, en el orden del selector. La primera es la de entrada. */
export const CAPAS_PRONOSTICO: readonly [CapaPronostico, ...CapaPronostico[]] = [
  pronosticoPrecipitacion,
  pronosticoNubosidad,
  pronosticoCape,
  pronosticoRafagas,
  pronosticoTemperatura,
  pronosticoViento,
];

/** Probabilidad de lluvia: el mapa la muestra más allá de 5 días, en lugar de la precipitación. */
export { pronosticoProbabilidad };

/** Rayos observados, encima del satélite. */
export const CAPA_RAYOS = observadoRayos;

/**
 * Capas del panel, en el orden de sus pestañas: las del mapa salvo el viento, la
 * probabilidad de lluvia, que no está en el selector del mapa, y el viento al final.
 */
export const CAPAS_PANEL: readonly [CapaPanel, ...CapaPanel[]] = [
  pronosticoPrecipitacion,
  pronosticoNubosidad,
  pronosticoCape,
  pronosticoRafagas,
  pronosticoTemperatura,
  pronosticoProbabilidad,
  pronosticoViento,
];

export {
  atribucionCapa,
  type CapaArchivo,
  celdaEnPunto,
  leePorZona,
  leerUrlCapa,
  precargarCapa,
  registrarProtocolos,
  urlCapa,
  valorEnPunto,
} from './archivos';
export { fijarZonaOm, seMuestraPorHora } from './om';
export type { ContornoCelda, EscalaOm, FranjaColor } from './om';
export type { CapaPanel, CapaPronostico, CapaRayos, CapaSatelite } from './tipos';
