// Capa de pronóstico de un archivo, venga de Open-Meteo (protocolo om://, con su
// librería) o del WRF del SMN (protocolo wrf://, ver wrf.ts). El resto del sitio
// usa estas funciones y no necesita saber de quién es cada capa.

import type { Dominio } from '../config';
import { ATRIBUCION_OPEN_METEO, ATRIBUCION_WRF } from '../sources/atribuciones';
import { leerUrlArchivoWrf } from '../sources/wrf';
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
  celdaEnPuntoWrf,
  leerUrlCapaWrf,
  precargarCapaWrf,
  registrarProtocoloWrf,
  urlCapaWrf,
  valorEnPuntoWrf,
} from './wrf';

export interface CapaArchivo {
  /** Archivo de Open-Meteo, o carpeta de la hora en el WRF. */
  readonly urlArchivo: string;
  readonly variable: string;
  /** Duración del paso que termina en la hora de validez, si la URL la trae. */
  readonly horasPaso: number | null;
}

/** Registra los protocolos om:// y wrf:// en MapLibre. */
export function registrarProtocolos(): void {
  registrarProtocoloOm();
  registrarProtocoloWrf();
}

/** URL de la capa de una variable de un archivo, para MapLibre. */
export function urlCapa(
  dominio: Dominio,
  urlArchivo: string,
  variable: string,
  horaValidez: Date,
  horasValidez: readonly Date[],
): string {
  return dominio.proveedor === 'smn'
    ? urlCapaWrf(urlArchivo, variable)
    : urlCapaOm(urlArchivo, variable, horaValidez, horasValidez);
}

/** Lee una URL armada por `urlCapa`. */
export function leerUrlCapa(url: string): CapaArchivo | null {
  const wrf = leerUrlCapaWrf(url);
  if (wrf !== null) return { urlArchivo: wrf.urlArchivo, variable: wrf.variable, horasPaso: null };
  return leerUrlCapaOm(url);
}

/** Baja al caché los datos de una variable de un archivo, sin mostrar nada. */
export function precargarCapa(urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> {
  return leerUrlArchivoWrf(urlArchivo) === null
    ? precargarCapaOm(urlArchivo, variable, senal)
    : precargarCapaWrf(urlArchivo, variable, senal);
}

/** Valor de la capa en un punto, tal como está en el archivo. La capa tiene que estar cargada. */
export function valorEnPunto(urlCapa: string, lat: number, lon: number): Promise<number | null> {
  return leerUrlCapaWrf(urlCapa) === null ? valorEnPuntoOm(urlCapa, lat, lon) : valorEnPuntoWrf(urlCapa, lat, lon);
}

/** Contorno de la celda que la capa lee en un punto. La capa tiene que estar cargada. */
export function celdaEnPunto(urlCapa: string, lat: number, lon: number): Promise<ContornoCelda | null> {
  return leerUrlCapaWrf(urlCapa) === null ? celdaEnPuntoOm(urlCapa, lat, lon) : celdaEnPuntoWrf(urlCapa, lat, lon);
}

/** Atribución de la fuente de una capa, para la línea de créditos del mapa. */
export function atribucionCapa(urlCapa: string): string {
  return leerUrlCapaWrf(urlCapa) === null ? ATRIBUCION_OPEN_METEO : ATRIBUCION_WRF;
}
