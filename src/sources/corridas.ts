// Corridas de pronóstico de cada dominio del mapa: las de Open-Meteo, las del
// WRF del SMN que copia el trabajo programado y las del modelo propio que
// calcula ese trabajo. El resto del sitio no necesita saber de quién es cada archivo.

import { type Dominio, DOMINIO_PROPIO_MAPA, todosLosDominios } from '../config';
import {
  type ArchivoCorrida,
  leerUrlArchivo as leerUrlArchivoOm,
  type MetadatosCorrida,
  pedirCorridaEnCurso,
  pedirMetadatosCorrida,
  urlArchivo as urlArchivoOm,
} from './openmeteo';
import { leerUrlArchivoPropioMapa, pedirIndicePropioMapa, urlArchivoPropioMapa } from './propio-mapa';
import { leerUrlArchivoWrf, pedirIndiceWrf, urlArchivoWrf } from './wrf';

/** Archivo (o carpeta, en el WRF y el modelo propio) de una corrida y una hora de validez. */
export function urlArchivo(dominio: Dominio, horaCorrida: Date, horaValidez: Date): string {
  switch (dominio.proveedor) {
    case 'smn':
      return urlArchivoWrf(horaCorrida, horaValidez);
    case 'propio':
      return urlArchivoPropioMapa(horaCorrida, horaValidez);
    case 'open-meteo':
      return urlArchivoOm(dominio.id, horaCorrida, horaValidez);
  }
}

/** Dominio, corrida y hora de validez que figuran en una URL de archivo, o null si no es una. */
export function leerUrlArchivo(url: string): ArchivoCorrida | null {
  const om = leerUrlArchivoOm(url);
  if (om !== null) return om;
  const propio = leerUrlArchivoPropioMapa(url);
  if (propio !== null) return { dominio: DOMINIO_PROPIO_MAPA, ...propio };
  const wrf = leerUrlArchivoWrf(url);
  // El sitio tiene un solo dominio del SMN: la URL del WRF no lo nombra.
  const dominio = todosLosDominios().find((d) => d.proveedor === 'smn');
  return wrf === null || dominio === undefined ? null : { dominio: dominio.id, ...wrf };
}

/**
 * Pide la última corrida completa de un dominio y la que se está publicando.
 * El WRF y el modelo propio no informan una corrida en curso: el trabajo
 * publica solo corridas completas.
 */
export function pedirCorridas(dominio: Dominio): [Promise<MetadatosCorrida>, Promise<MetadatosCorrida | null>] {
  switch (dominio.proveedor) {
    case 'smn':
      return [pedirIndiceWrf(dominio.id), Promise.resolve(null)];
    case 'propio':
      return [pedirIndicePropioMapa(dominio.id), Promise.resolve(null)];
    case 'open-meteo':
      return [pedirMetadatosCorrida(dominio.id), pedirCorridaEnCurso(dominio.id)];
  }
}
