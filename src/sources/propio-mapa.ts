// Modelo propio en el mapa (Fase 8, etapa D): el viento a 10 m del modelo propio
// sobre la zona de las 7 estaciones. Lo calcula el trabajo programado
// (repositorio tiempogl-trabajos, trabajos/propio_mapa.py) con los archivos de
// grilla de Open-Meteo y lo publica en el bucket R2: un archivo de grilla por
// hora, en grados, y el índice `propio/mapa/ultimo.json`. Es un cálculo de este
// sitio, no un pronóstico de las fuentes.
//
// Solo van al mapa las 00, 06, 12 y 18 UTC de los días que pasan dos compuertas:
// la del panel y la de traslado, que prueba los pesos de Rosario Aero en las otras
// 6 estaciones. La del panel se mide en Rosario Aero, al comienzo y al final de cada
// día, desde el ajuste de la versión 2; en la versión 1, con las 7 estaciones juntas.
// Las demás horas quedan vacías, y `motivoSinMapa` dice por qué.
//
// Las carpetas siguen el orden de las del WRF, con la hora de publicación en
// lugar de la corrida: `propio/mapa/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM/{variable}.gz`.

import type { MetadatosCorrida } from './openmeteo';
import { versionAjuste } from './propio';
import { pedirJson } from './red';
import { HOST_DATOS, hora, lista, numero, numeroONulo, objeto, texto } from './trabajos';

const CARPETA = `${HOST_DATOS}/propio/mapa`;
const VERSION = 1;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;
const DIAS = 7;
/** Horas UTC que calcula el trabajo: las únicas que tienen todos los modelos de entrada. */
export const HORAS_UTC_PROPIO: readonly number[] = [0, 6, 12, 18];

/** Resultado de una compuerta en un día: meses probados y ganados. */
export interface CompuertaMapa {
  readonly pasa: boolean;
  readonly meses: number;
  readonly ganados: number;
}

export interface DiaMapa {
  readonly dia: number;
  /** «promedio», «regresion», «sesgo_hora», «ocf» o «regresion_hora». */
  readonly metodo: string;
  /** Modelos de entrada de ese día, con el nombre de la API. */
  readonly modelos: readonly string[];
  /** Pasa la compuerta del panel: el panel lo muestra. */
  readonly pasa: boolean;
  /** Pasa también la de traslado: el mapa lo muestra. */
  readonly enMapa: boolean;
  readonly compuerta: CompuertaMapa;
  /** Null en un ajuste de antes de la etapa D. */
  readonly traslado: (CompuertaMapa & { readonly mejoraMedia: number | null }) | null;
}

export interface IndicePropioMapa {
  readonly publicado: Date;
  /** Carpeta de esta publicación, con el host. */
  readonly carpeta: string;
  /** Hora que nombra la carpeta: la de publicación, sin los segundos. Hace de hora de corrida en las URLs. */
  readonly horaCarpeta: Date;
  readonly ajuste: {
    /** 1: compuerta del panel con las 7 estaciones juntas; 2: en Rosario Aero, en los dos extremos del día. */
    readonly version: 1 | 2;
    readonly calculado: Date;
    readonly vigente: boolean;
    readonly desde: string;
    readonly hasta: string;
  };
  readonly dias: readonly DiaMapa[];
  /** Corrida de cada modelo de entrada en los archivos de grilla de S3. */
  readonly corridas: readonly { readonly modelo: string; readonly inicio: Date }[];
  readonly sinCorrida: readonly string[];
  /** Corrida más vieja de las entradas: desde ella se cuentan los días. Null sin corridas. */
  readonly baseDias: Date | null;
  /** Rectángulo de la grilla, en grados. */
  readonly zona: { readonly oeste: number; readonly sur: number; readonly este: number; readonly norte: number };
  /** Horas publicadas, en orden, con su día de anticipación. */
  readonly horas: readonly { readonly hora: Date; readonly dia: number }[];
}

/** Metadatos de corrida del dominio del modelo propio, con su índice. */
export interface MetadatosPropioMapa extends MetadatosCorrida {
  readonly propio: IndicePropioMapa;
}

/** Índice del modelo propio de unos metadatos de corrida, o null si son de otro dominio. */
export function indicePropioMapa(meta: MetadatosCorrida): IndicePropioMapa | null {
  return 'propio' in meta ? (meta as MetadatosPropioMapa).propio : null;
}

export function urlIndicePropioMapa(): string {
  return `${CARPETA}/ultimo.json`;
}

function booleano(valor: unknown, que: string): boolean {
  if (typeof valor !== 'boolean') throw new Error(`${que}: no es verdadero o falso`);
  return valor;
}

function compuerta(valor: unknown, que: string): CompuertaMapa {
  const c = objeto(valor, que);
  return { pasa: booleano(c['pasa'], `${que}.pasa`), meses: numero(c['meses'], `${que}.meses`), ganados: numero(c['ganados'], `${que}.ganados`) };
}

function leerDia(valor: unknown, i: number): DiaMapa {
  const d = objeto(valor, `día ${String(i)}`);
  const t = d['traslado'];
  return {
    dia: numero(d['dia'], 'dia'),
    metodo: texto(d['metodo'], 'metodo'),
    modelos: lista(d['modelos'], 'modelos').map((m) => texto(m, 'modelo')),
    pasa: booleano(d['pasa'], 'pasa'),
    enMapa: booleano(d['enMapa'], 'enMapa'),
    compuerta: compuerta(d['compuerta'], 'compuerta'),
    traslado:
      t === null || t === undefined
        ? null
        : { ...compuerta(t, 'traslado'), mejoraMedia: numeroONulo(objeto(t, 'traslado')['mejoraMedia'], 'traslado.mejoraMedia') },
  };
}

/** Lee propio/mapa/ultimo.json. Lanza un error si no tiene la forma esperada. */
export function leerIndicePropioMapa(datos: unknown): IndicePropioMapa {
  const o = objeto(datos, 'índice del modelo propio en el mapa');
  if (o['version'] !== VERSION) throw new Error('índice del modelo propio: versión no reconocida');
  const carpeta = texto(o['carpeta'], 'carpeta');
  const c = /^propio\/mapa\/(\d{4})\/(\d\d)\/(\d\d)\/(\d\d)(\d\d)Z$/.exec(carpeta);
  if (c === null) throw new Error('carpeta: no reconocida');
  const [ca = 0, cm = 1, cd = 1, ch = 0, cmin = 0] = c.slice(1).map(Number);
  const a = objeto(o['ajuste'], 'ajuste');
  const e = objeto(a['entrenamiento'], 'entrenamiento');
  const z = objeto(o['zona'], 'zona');
  const dias = lista(o['dias'], 'dias').map(leerDia);
  dias.sort((x, y) => x.dia - y.dia);
  const horas = lista(o['horas'], 'horas').map((h, i) => {
    const f = objeto(h, `hora ${String(i)}`);
    return { hora: hora(f['hora'], 'hora'), dia: numero(f['dia'], 'dia') };
  });
  horas.sort((x, y) => x.hora.getTime() - y.hora.getTime());
  return {
    publicado: hora(o['publicado'], 'publicado'),
    carpeta: `${HOST_DATOS}/${carpeta}`,
    horaCarpeta: new Date(Date.UTC(ca, cm - 1, cd, ch, cmin)),
    ajuste: {
      version: versionAjuste(a['version']),
      calculado: hora(a['calculado'], 'calculado'),
      vigente: booleano(a['vigente'], 'vigente'),
      desde: texto(e['desde'], 'entrenamiento.desde'),
      hasta: texto(e['hasta'], 'entrenamiento.hasta'),
    },
    dias,
    corridas: lista(o['corridas'], 'corridas').map((c, i) => {
      const r = objeto(c, `corrida ${String(i)}`);
      return { modelo: texto(r['modelo'], 'modelo'), inicio: hora(r['inicio'], 'inicio') };
    }),
    sinCorrida: lista(o['sinCorrida'], 'sinCorrida').map((m) => texto(m, 'modelo')),
    baseDias: o['baseDias'] === null ? null : hora(o['baseDias'], 'baseDias'),
    zona: {
      oeste: numero(z['oeste'], 'zona.oeste'),
      sur: numero(z['sur'], 'zona.sur'),
      este: numero(z['este'], 'zona.este'),
      norte: numero(z['norte'], 'zona.norte'),
    },
    horas,
  };
}

/**
 * El índice como metadatos de una corrida, para el eje y las URLs. La «corrida»
 * es la hora de la carpeta: la de publicación, sin los segundos. Las horas del eje son todas
 * las de los 7 días, hora por hora: así la línea de tiempo no cambia al elegir
 * el modelo propio, y en las horas sin valor el encabezado dice por qué.
 */
export function metadatosPropioMapa(dominio: string, indice: IndicePropioMapa): MetadatosPropioMapa {
  const base = indice.baseDias;
  const horasValidez =
    base === null
      ? indice.horas.map((h) => h.hora)
      : Array.from({ length: DIAS * 24 }, (_, i) => new Date(base.getTime() + (i + 1) * HORA_MS));
  return {
    dominio,
    horaCorrida: indice.horaCarpeta,
    horasValidez,
    variables: ['wind_speed_10m'],
    completa: true,
    modificada: indice.publicado,
    propio: indice,
  };
}

export async function pedirIndicePropioMapa(dominio: string): Promise<MetadatosPropioMapa> {
  return metadatosPropioMapa(dominio, leerIndicePropioMapa(await pedirJson(urlIndicePropioMapa())));
}

const dos = (n: number): string => String(n).padStart(2, '0');

/** Carpeta de una publicación y una hora de validez: `.../propio/mapa/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM`. */
export function urlArchivoPropioMapa(publicado: Date, horaValidez: Date): string {
  const p = publicado;
  const v = horaValidez;
  const carpeta = `${String(p.getUTCFullYear())}/${dos(p.getUTCMonth() + 1)}/${dos(p.getUTCDate())}/${dos(p.getUTCHours())}${dos(p.getUTCMinutes())}Z`;
  const horaArchivo = `${String(v.getUTCFullYear())}-${dos(v.getUTCMonth() + 1)}-${dos(v.getUTCDate())}T${dos(v.getUTCHours())}${dos(v.getUTCMinutes())}`;
  return `${CARPETA}/${carpeta}/${horaArchivo}`;
}

const RUTA_ARCHIVO = /\/propio\/mapa\/(\d{4})\/(\d\d)\/(\d\d)\/(\d\d)(\d\d)Z\/(\d{4})-(\d\d)-(\d\d)T(\d\d)(\d\d)(?:$|[?/])/;

/** Publicación y hora de validez que figuran en una URL armada por `urlArchivoPropioMapa`, o null. */
export function leerUrlArchivoPropioMapa(url: string): { horaCorrida: Date; horaValidez: Date } | null {
  if (!url.startsWith(CARPETA)) return null;
  const m = RUTA_ARCHIVO.exec(url);
  if (!m) return null;
  const [pa = 0, pm = 1, pd = 1, ph = 0, pmin = 0, va = 0, vm = 1, vd = 1, vh = 0, vmin = 0] = m.slice(1).map(Number);
  return {
    horaCorrida: new Date(Date.UTC(pa, pm - 1, pd, ph, pmin)),
    horaValidez: new Date(Date.UTC(va, vm - 1, vd, vh, vmin)),
  };
}

/** Día de anticipación de una hora, como lo cuenta el trabajo: ⌈(hora − base) / 24 h⌉, al menos 1. */
export function diaDeAnticipacion(indice: IndicePropioMapa, horaValidez: Date): number | null {
  if (indice.baseDias === null) return null;
  return Math.max(1, Math.ceil((horaValidez.getTime() - indice.baseDias.getTime()) / DIA_MS));
}

/** Ajuste del día de una hora publicada, o null si la hora no tiene valor. */
export function diaPublicado(indice: IndicePropioMapa, horaValidez: Date): DiaMapa | null {
  const h = indice.horas.find((x) => x.hora.getTime() === horaValidez.getTime());
  return h === undefined ? null : (indice.dias.find((d) => d.dia === h.dia) ?? null);
}

/**
 * Por qué el modelo propio no tiene valor en una hora, o null si lo tiene.
 * Primero lo que vale para todo el día: así no se manda a elegir otra hora de
 * un día que el mapa tampoco muestra.
 */
export function motivoSinMapa(indice: IndicePropioMapa, horaValidez: Date): string | null {
  if (diaPublicado(indice, horaValidez) !== null) return null;
  if (!indice.ajuste.vigente) return 'El último ajuste del modelo propio tiene más de 15 días: no se publican valores.';
  const n = diaDeAnticipacion(indice, horaValidez);
  if (n === null) return 'Ningún modelo de entrada tiene una corrida reciente: no hay valores.';
  if (n > DIAS) return `El modelo propio llega hasta el día ${String(DIAS)} de anticipación.`;
  const dia = indice.dias.find((d) => d.dia === n);
  if (dia === undefined || !dia.pasa) {
    const donde =
      indice.ajuste.version === 2 ? 'en Rosario Aero, al comienzo y al final del día' : 'con las 7 estaciones juntas';
    return `Día ${String(n)} de anticipación: el modelo propio no le gana al mejor modelo solo en todos los meses, ${donde}. No se muestra.`;
  }
  if (!dia.enMapa) {
    const t = dia.traslado;
    const meses = t === null ? '' : ` (${String(t.ganados)} de ${String(t.meses)} meses)`;
    return `Día ${String(n)} de anticipación: los pesos de Rosario Aero no le ganan al mejor modelo solo en las otras 6 estaciones en todos los meses${meses}. El mapa no lo muestra; el panel sí, en Rosario.`;
  }
  if (!HORAS_UTC_PROPIO.includes(horaValidez.getUTCHours()) || horaValidez.getUTCMinutes() !== 0) {
    return 'El modelo propio se calcula solo a las 00, 06, 12 y 18 UTC (21, 3, 9 y 15 h de acá): elegí una de esas horas.';
  }
  return `Día ${String(n)} de anticipación: alguna corrida de entrada no llega a esta hora.`;
}
