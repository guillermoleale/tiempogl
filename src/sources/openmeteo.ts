// Archivos espaciales de Open-Meteo en el bucket S3 público.
// No usar data-spatial.open-meteo.com: rechaza dominios ajenos.

const DATOS_ESPACIALES = 'https://openmeteo.s3.amazonaws.com/data_spatial';

export interface MetadatosCorrida {
  readonly dominio: string;
  /** Hora de la corrida. */
  readonly horaCorrida: Date;
  /** Horas de validez publicadas, en el orden de latest.json. */
  readonly horasValidez: readonly Date[];
  /** Variables que trae la corrida. */
  readonly variables: readonly string[];
  readonly completa: boolean;
}

interface LatestJson {
  completed?: boolean;
  reference_time?: string;
  valid_times?: string[];
  variables?: string[];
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
  };
}

/** Metadatos de la última corrida publicada de un dominio. */
export async function pedirMetadatosCorrida(dominio: string): Promise<MetadatosCorrida> {
  const respuesta = await fetch(`${DATOS_ESPACIALES}/${dominio}/latest.json`);
  if (!respuesta.ok) throw new Error(`Open-Meteo respondió ${String(respuesta.status)}`);
  return parsearMetadatos(dominio, await respuesta.json());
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
