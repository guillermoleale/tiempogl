import { pronosticoCape } from './pronostico-cape';
import { pronosticoNubosidad } from './pronostico-nubosidad';
import { pronosticoPrecipitacion } from './pronostico-precipitacion';
import { pronosticoRafagas } from './pronostico-rafagas';
import { pronosticoTemperatura } from './pronostico-temperatura';
import { sateliteGeocolor } from './satelite-geocolor';
import { sateliteInfrarrojo } from './satelite-infrarrojo';
import type { CapaPronostico, CapaSatelite } from './tipos';

/** Capas de satélite disponibles, en el orden del selector. La primera es la de entrada. */
export const CAPAS_SATELITE: readonly [CapaSatelite, ...CapaSatelite[]] = [sateliteInfrarrojo, sateliteGeocolor];

/** Capas de pronóstico, en el orden del selector. La primera es la de entrada. */
export const CAPAS_PRONOSTICO: readonly [CapaPronostico, ...CapaPronostico[]] = [
  pronosticoPrecipitacion,
  pronosticoNubosidad,
  pronosticoCape,
  pronosticoRafagas,
  pronosticoTemperatura,
];

export { celdaEnPunto, leerUrlCapaOm, registrarProtocoloOm, seMuestraPorHora, urlCapaOm, valorEnPunto } from './om';
export type { CapaOm, ContornoCelda, EscalaOm, FranjaColor } from './om';
export type { CapaPronostico, CapaSatelite } from './tipos';
