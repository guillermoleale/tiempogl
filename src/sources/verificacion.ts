// Verificación de los modelos del panel en Rosario Aero (Fase 8, etapa B). La
// calcula un trabajo programado aparte (repositorio tiempogl-trabajos): compara
// los pronósticos pasados de Open-Meteo con el dato horario del SMN y publica el
// error en el bucket R2. Es un cálculo de este sitio y no cambia ningún pronóstico.

import { pedirJson } from './red';
import { HOST_DATOS, hora, lista, numero, numeroONulo, objeto, texto } from './trabajos';

/** Error de un modelo a N días de anticipación. Sin casos, el error es null. */
export interface ErrorDia {
  readonly dia: number;
  /** Error medio absoluto, en las unidades de la variable. */
  readonly ema: number | null;
  /** Sesgo: pronóstico menos observado. Positivo, el modelo dio más que lo observado. */
  readonly sesgo: number | null;
  /** Horas con pronóstico y observación. */
  readonly casos: number;
}

/** Errores de los últimos `dias` días cerrados, por dominio. */
export interface VentanaVerificacion {
  readonly dias: number;
  /** Primer y último día del período, en UTC, como AAAA-MM-DD. */
  readonly desde: string;
  readonly hasta: string;
  /** Por identificador de dominio (ecmwf_ifs, ncep_gfs013, dwd_icon), ordenados por día. */
  readonly modelos: ReadonlyMap<string, readonly ErrorDia[]>;
}

export interface Estacion {
  readonly oaci: string;
  readonly omm: number;
  readonly nombre: string;
  readonly lat: number;
  readonly lon: number;
  readonly alturaM: number;
}

export interface Verificacion {
  /** Cuándo corrió el cálculo. */
  readonly calculado: Date;
  readonly estacion: Estacion;
  /** Variable medida, con el nombre de Open-Meteo. */
  readonly variable: string;
  /** Ventanas de la más corta a la más larga. */
  readonly ventanas: readonly VentanaVerificacion[];
}

const VERSION = 1;
const FECHA = /^\d{4}-\d\d-\d\d$/;

function fecha(valor: unknown, que: string): string {
  const t = texto(valor, que);
  if (!FECHA.test(t)) throw new Error(`${que}: fecha no reconocida`);
  return t;
}

export function urlVerificacion(): string {
  return `${HOST_DATOS}/verificacion/rosario.json`;
}

/** Lee verificacion/rosario.json. Lanza un error si no tiene la forma esperada. */
export function leerVerificacion(datos: unknown): Verificacion {
  const o = objeto(datos, 'verificación');
  if (o['version'] !== VERSION) throw new Error('verificación: versión no reconocida');
  const e = objeto(o['estacion'], 'estación');
  const ventanas = lista(o['ventanas'], 'ventanas').map((v, i) => {
    const w = objeto(v, `ventana ${String(i)}`);
    const modelos = new Map<string, ErrorDia[]>();
    for (const [dominio, filas] of Object.entries(objeto(w['modelos'], 'modelos'))) {
      const errores = lista(filas, dominio).map((f, j) => {
        const fila = objeto(f, `${dominio}, fila ${String(j)}`);
        return {
          dia: numero(fila['dia'], 'dia'),
          ema: numeroONulo(fila['ema'], 'ema'),
          sesgo: numeroONulo(fila['sesgo'], 'sesgo'),
          casos: numero(fila['casos'], 'casos'),
        };
      });
      errores.sort((a, b) => a.dia - b.dia);
      modelos.set(dominio, errores);
    }
    return { dias: numero(w['dias'], 'dias'), desde: fecha(w['desde'], 'desde'), hasta: fecha(w['hasta'], 'hasta'), modelos };
  });
  ventanas.sort((a, b) => a.dias - b.dias);
  return {
    calculado: hora(o['calculado'], 'calculado'),
    estacion: {
      oaci: texto(e['oaci'], 'oaci'),
      omm: numero(e['omm'], 'omm'),
      nombre: texto(e['nombre'], 'nombre'),
      lat: numero(e['lat'], 'lat'),
      lon: numero(e['lon'], 'lon'),
      alturaM: numero(e['alturaM'], 'alturaM'),
    },
    variable: texto(o['variable'], 'variable'),
    ventanas,
  };
}

/** Ventana de esa cantidad de días, o la más larga si no se pide una. */
export function buscarVentanaVerificacion(v: Verificacion, dias: number | null = null): VentanaVerificacion | null {
  if (dias === null) return v.ventanas.at(-1) ?? null;
  return v.ventanas.find((w) => w.dias === dias) ?? null;
}

/** Días de anticipación de la ventana, sin repetir y en orden. */
export function diasDeLaVentana(ventana: VentanaVerificacion): number[] {
  const dias = new Set<number>();
  for (const errores of ventana.modelos.values()) for (const e of errores) dias.add(e.dia);
  return [...dias].sort((a, b) => a - b);
}

export async function pedirVerificacion(): Promise<Verificacion> {
  return leerVerificacion(await pedirJson(urlVerificacion()));
}
