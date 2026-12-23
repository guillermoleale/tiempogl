// Pronóstico WRF determinístico del SMN, 4 km. Lo copia en el bucket R2 el
// trabajo programado del repositorio tiempogl-trabajos: la última corrida
// completa, horas 1 a 72, en la grilla original del SMN, con cada valor
// redondeado a centésimas (ver docs/spike.md, punto 15).
//
// Las carpetas siguen el orden de las de Open-Meteo:
// `wrf/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM/{variable}.gz`.

import { ESPERA_ARCHIVO_MS } from '../config';
import type { MetadatosCorrida } from './openmeteo';
import { pedirBytes, pedirJson } from './red';
import { HOST_DATOS, hora, lista, objeto, texto } from './trabajos';

const CARPETA = `${HOST_DATOS}/wrf`;

export function urlIndiceWrf(): string {
  return `${CARPETA}/ultimo.json`;
}

/** Lee wrf/ultimo.json como los metadatos de una corrida de Open-Meteo. Lanza un error si no tiene la forma esperada. */
export function leerIndiceWrf(dominio: string, datos: unknown): MetadatosCorrida {
  const o = objeto(datos, 'índice del WRF');
  return {
    dominio,
    horaCorrida: hora(o['corrida'], 'corrida'),
    horasValidez: lista(o['horas'], 'horas').map((h, i) => hora(h, `hora ${String(i)}`)),
    variables: lista(o['variables'], 'variables').map((v, i) => texto(v, `variable ${String(i)}`)),
    completa: true,
    modificada: hora(o['publicada'], 'publicada'),
  };
}

/** Metadatos de la última corrida que copió el trabajo programado. */
export async function pedirIndiceWrf(dominio: string): Promise<MetadatosCorrida> {
  return leerIndiceWrf(dominio, await pedirJson(urlIndiceWrf()));
}

const dos = (n: number): string => String(n).padStart(2, '0');

/**
 * Carpeta de una corrida y una hora de validez, con un archivo por variable:
 * `.../wrf/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM`. Queda fijada a esa corrida.
 */
export function urlArchivoWrf(horaCorrida: Date, horaValidez: Date): string {
  const c = horaCorrida;
  const v = horaValidez;
  const carpeta = `${String(c.getUTCFullYear())}/${dos(c.getUTCMonth() + 1)}/${dos(c.getUTCDate())}/${dos(c.getUTCHours())}${dos(c.getUTCMinutes())}Z`;
  const horaArchivo = `${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}${dos(v.getUTCMinutes())}`;
  return `${CARPETA}/${carpeta}/${horaArchivo}`;
}

const RUTA_ARCHIVO = /\/wrf\/(\d{4})\/(\d\d)\/(\d\d)\/(\d\d)(\d\d)Z\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)(?:$|[?/])/;

/** Corrida y hora de validez que figuran en una URL armada por `urlArchivoWrf`, o null. */
export function leerUrlArchivoWrf(url: string): { horaCorrida: Date; horaValidez: Date } | null {
  if (!url.startsWith(CARPETA)) return null;
  const m = RUTA_ARCHIVO.exec(url);
  if (!m) return null;
  const [ca = 0, cm = 1, cd = 1, ch = 0, cmin = 0, va = 0, vm = 1, vd = 1, vh = 0, vmin = 0] = m.slice(1).map(Number);
  return {
    horaCorrida: new Date(Date.UTC(ca, cm - 1, cd, ch, cmin)),
    horaValidez: new Date(Date.UTC(va, vm - 1, vd, vh, vmin)),
  };
}

/** Archivo de una variable dentro de la carpeta de una hora. */
export function urlDatosWrf(urlArchivo: string, variable: string): string {
  return `${urlArchivo}/${variable}.gz`;
}

/** Baja el archivo de una variable y lo descomprime. Se corta con `senal`. */
export async function pedirDatosWrf(url: string, senal?: AbortSignal): Promise<Uint8Array> {
  const comprimido = await pedirBytes(url, senal === undefined ? {} : { signal: senal }, ESPERA_ARCHIVO_MS);
  const flujo = new Blob([comprimido]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}
