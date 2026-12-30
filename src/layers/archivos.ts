// Capa de pronóstico de un archivo, venga de Open-Meteo (protocolo om://, con su
// librería), del WRF del SMN (protocolo wrf://) o del modelo propio (protocolo
// propio://), estos dos con las grillas del trabajo programado (ver rejillas.ts).
// El resto del sitio usa estas funciones y no necesita saber de quién es cada capa.

import type { Dominio } from '../config';
import { ATRIBUCION_OPEN_METEO, ATRIBUCION_PROPIO, ATRIBUCION_WRF } from '../sources/atribuciones';
import { HOST_DATOS } from '../sources/trabajos';
import {
  type ContornoCelda,
  celdaEnPunto as celdaEnPuntoOm,
  leerUrlCapaOm,
  precargarCapaOm,
  registrarProtocoloOm,
  urlCapaOm,
  valorEnPunto as valorEnPuntoOm,
} from './om';
import {
  celdaEnPuntoRejilla,
  leerUrlCapaRejilla,
  precargarCapaRejilla,
  registrarProtocolosRejilla,
  urlCapaRejilla,
  valorEnPuntoRejilla,
} from './rejillas';

export interface CapaArchivo {
  /** Archivo de Open-Meteo, o carpeta de la hora en el WRF y en el modelo propio. */
  readonly urlArchivo: string;
  readonly variable: string;
  /** Duración del paso que termina en la hora de validez, si la URL la trae. */
  readonly horasPaso: number | null;
}

/** Registra los protocolos om://, wrf:// y propio:// en MapLibre. */
export function registrarProtocolos(): void {
  registrarProtocoloOm();
  registrarProtocolosRejilla();
}

/** URL de la capa de una variable de un archivo, para MapLibre. */
export function urlCapa(
  dominio: Dominio,
  urlArchivo: string,
  variable: string,
  horaValidez: Date,
  horasValidez: readonly Date[],
): string {
  switch (dominio.proveedor) {
    case 'smn':
      return urlCapaRejilla('wrf', urlArchivo, variable);
    case 'propio':
      return urlCapaRejilla('propio', urlArchivo, variable);
    case 'open-meteo':
      return urlCapaOm(urlArchivo, variable, horaValidez, horasValidez);
  }
}

/** Lee una URL armada por `urlCapa`. */
export function leerUrlCapa(url: string): CapaArchivo | null {
  const rejilla = leerUrlCapaRejilla(url);
  if (rejilla !== null) return { urlArchivo: rejilla.urlArchivo, variable: rejilla.variable, horasPaso: null };
  return leerUrlCapaOm(url);
}

/** Baja al caché los datos de una variable de un archivo, sin mostrar nada. */
export function precargarCapa(urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> {
  // Los archivos del trabajo programado están en el bucket del sitio; los de Open-Meteo, en el suyo.
  return urlArchivo.startsWith(`${HOST_DATOS}/`)
    ? precargarCapaRejilla(urlArchivo, variable, senal)
    : precargarCapaOm(urlArchivo, variable, senal);
}

/** Valor de la capa en un punto, tal como está en el archivo. La capa tiene que estar cargada. */
export function valorEnPunto(urlCapa: string, lat: number, lon: number): Promise<number | null> {
  return leerUrlCapaRejilla(urlCapa) === null
    ? valorEnPuntoOm(urlCapa, lat, lon)
    : valorEnPuntoRejilla(urlCapa, lat, lon);
}

/** Contorno de la celda que la capa lee en un punto. La capa tiene que estar cargada. */
export function celdaEnPunto(urlCapa: string, lat: number, lon: number): Promise<ContornoCelda | null> {
  return leerUrlCapaRejilla(urlCapa) === null
    ? celdaEnPuntoOm(urlCapa, lat, lon)
    : celdaEnPuntoRejilla(urlCapa, lat, lon);
}

/**
 * La capa lee solo la zona fijada con `fijarZonaOm`: las de Open-Meteo. Las del
 * trabajo programado leen el archivo entero.
 */
export function leePorZona(urlCapa: string): boolean {
  return leerUrlCapaOm(urlCapa) !== null;
}

/** Atribución de la fuente de una capa, para la línea de créditos del mapa. */
export function atribucionCapa(urlCapa: string): string {
  switch (leerUrlCapaRejilla(urlCapa)?.esquema) {
    case 'wrf':
      return ATRIBUCION_WRF;
    case 'propio':
      return ATRIBUCION_PROPIO;
    default:
      return ATRIBUCION_OPEN_METEO;
  }
}
