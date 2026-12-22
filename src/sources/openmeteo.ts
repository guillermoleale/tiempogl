// Archivos espaciales de Open-Meteo en el bucket S3 público.
// No usar data-spatial.open-meteo.com: rechaza dominios ajenos.

import { pedirJson } from './red';

/** Servidor de los archivos. Las pruebas lo bloquean para simular la fuente caída. */
export const HOST_S3 = 'https://openmeteo.s3.amazonaws.com';
const DATOS_ESPACIALES = `${HOST_S3}/data_spatial`;

export interface MetadatosCorrida {
  readonly dominio: string;
  /** Hora de la corrida. */
  readonly horaCorrida: Date;
  /** Horas de validez publicadas, en el orden de latest.json. */
  readonly horasValidez: readonly Date[];
  /** Variables que trae la corrida. */
  readonly variables: readonly string[];
  readonly completa: boolean;
  /** Última vez que Open-Meteo escribió el archivo de metadatos, o null si no lo dice. */
  readonly modificada: Date | null;
}

interface LatestJson {
  completed?: boolean;
  reference_time?: string;
  valid_times?: string[];
  variables?: string[];
  last_modified_time?: string;
}

function fecha(texto: string): Date {
  const valor = new Date(texto);
  if (Number.isNaN(valor.getTime())) throw new Error(`Fecha de Open-Meteo no reconocida: ${texto}`);
  return valor;
}

export function parsearMetadatos(dominio: string, json: unknown): MetadatosCorrida {
  const datos = json as LatestJson;
  if (typeof datos.reference_time !== 'string' || !Array.isArray(datos.valid_times)) {
    throw new Error('latest.json sin reference_time o valid_times');
  }
  return {
    dominio,
    horaCorrida: fecha(datos.reference_time),
    horasValidez: datos.valid_times.map(fecha),
    variables: Array.isArray(datos.variables) ? datos.variables.filter((v) => typeof v === 'string') : [],
    completa: datos.completed === true,
    modificada: typeof datos.last_modified_time === 'string' ? fecha(datos.last_modified_time) : null,
  };
}

/** Metadatos de la última corrida completa de un dominio: la que muestra el mapa. */
export async function pedirMetadatosCorrida(dominio: string): Promise<MetadatosCorrida> {
  return parsearMetadatos(dominio, await pedirJson(`${DATOS_ESPACIALES}/${dominio}/latest.json`));
}

/**
 * Metadatos de la corrida que Open-Meteo está publicando. Sin corrida en curso,
 * es igual a latest.json (ver docs/spike.md, punto 12).
 */
export async function pedirCorridaEnCurso(dominio: string): Promise<MetadatosCorrida> {
  return parsearMetadatos(dominio, await pedirJson(`${DATOS_ESPACIALES}/${dominio}/in-progress.json`));
}

const dos = (n: number): string => String(n).padStart(2, '0');

/**
 * URL del archivo de una corrida y una hora de validez:
 * `.../{dominio}/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM.om`.
 * Queda fijada a esa corrida aunque después se publique otra.
 */
export function urlArchivo(dominio: string, horaCorrida: Date, horaValidez: Date): string {
  const c = horaCorrida;
  const v = horaValidez;
  const carpeta = `${String(c.getUTCFullYear())}/${dos(c.getUTCMonth() + 1)}/${dos(c.getUTCDate())}/${dos(c.getUTCHours())}${dos(c.getUTCMinutes())}Z`;
  const archivo = `${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}${dos(v.getUTCMinutes())}.om`;
  return `${DATOS_ESPACIALES}/${dominio}/${carpeta}/${archivo}`;
}

export interface ArchivoCorrida {
  readonly dominio: string;
  readonly horaCorrida: Date;
  readonly horaValidez: Date;
}

const RUTA_ARCHIVO =
  /\/data_spatial\/([^/]+)\/(\d{4})\/(\d\d)\/(\d\d)\/(\d\d)(\d\d)Z\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)\.om(?:$|[?/])/;

/** Dominio, corrida y hora de validez que figuran en la URL de un archivo, o null si no es uno. */
export function leerUrlArchivo(url: string): ArchivoCorrida | null {
  const m = RUTA_ARCHIVO.exec(url);
  if (!m) return null;
  const n = m.slice(2).map(Number);
  const [ca, cm, cd, ch, cmin, va, vm, vd, vh, vmin] = n as [number, number, number, number, number, number, number, number, number, number];
  return {
    dominio: m[1] ?? '',
    horaCorrida: new Date(Date.UTC(ca, cm - 1, cd, ch, cmin)),
    horaValidez: new Date(Date.UTC(va, vm - 1, vd, vh, vmin)),
  };
}
