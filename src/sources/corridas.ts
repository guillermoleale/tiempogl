// Corridas de pronóstico de cada dominio del mapa, vengan de Open-Meteo o del
// WRF del SMN que copia el trabajo programado. El resto del sitio no necesita
// saber de quién es cada archivo.

import { type Dominio, todosLosDominios } from '../config';
import {
  type ArchivoCorrida,
  leerUrlArchivo as leerUrlArchivoOm,
  type MetadatosCorrida,
  pedirCorridaEnCurso,
  pedirMetadatosCorrida,
  urlArchivo as urlArchivoOm,
} from './openmeteo';
import { leerUrlArchivoWrf, pedirIndiceWrf, urlArchivoWrf } from './wrf';

/** Archivo (o carpeta, en el WRF) de una corrida y una hora de validez. */
export function urlArchivo(dominio: Dominio, horaCorrida: Date, horaValidez: Date): string {
  return dominio.proveedor === 'smn'
    ? urlArchivoWrf(horaCorrida, horaValidez)
    : urlArchivoOm(dominio.id, horaCorrida, horaValidez);
}

/** Dominio, corrida y hora de validez que figuran en una URL de archivo, o null si no es una. */
export function leerUrlArchivo(url: string): ArchivoCorrida | null {
  const om = leerUrlArchivoOm(url);
  if (om !== null) return om;
  const wrf = leerUrlArchivoWrf(url);
  // El sitio tiene un solo dominio del SMN: la URL del WRF no lo nombra.
  const dominio = todosLosDominios().find((d) => d.proveedor === 'smn');
  return wrf === null || dominio === undefined ? null : { dominio: dominio.id, ...wrf };
}

/**
 * Pide la última corrida completa de un dominio y la que se está publicando.
 * El WRF no informa una corrida en curso: el trabajo copia solo corridas completas.
 */
export function pedirCorridas(dominio: Dominio): [Promise<MetadatosCorrida>, Promise<MetadatosCorrida | null>] {
  if (dominio.proveedor === 'smn') return [pedirIndiceWrf(dominio.id), Promise.resolve(null)];
  return [pedirMetadatosCorrida(dominio.id), pedirCorridaEnCurso(dominio.id)];
}
