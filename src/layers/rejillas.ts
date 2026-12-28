// Capas de los archivos de grilla que publica el trabajo programado (formato
// «tiempogl-rejilla-1», ver rejilla.ts): el WRF del SMN, con el protocolo
// `wrf://`, y el modelo propio, con el protocolo `propio://`. Cada uno es un
// protocolo de MapLibre que arma cada tile en el navegador desde la grilla del
// archivo. Cada píxel toma el valor de la celda que lo contiene, sin interpolar,
// y el color de la misma escala de Open-Meteo que usan los otros modelos para
// esa variable. Fuera de la grilla, el píxel queda transparente.
//
// URL de la capa: `{esquema}://{carpeta de la hora}?variable={variable}`. Sin
// tile, el protocolo responde un TileJSON; cada tile agrega `&tile={z}/{x}/{y}`.

import { type AddProtocolAction, addProtocol } from 'maplibre-gl';
import { pedirDatosRejilla, urlDatosRejilla } from '../sources/trabajos';
import { escalaOpenMeteo } from './om';
import {
  armarColores,
  celdaEn,
  contornoCelda,
  dibujarTile,
  leerRejilla,
  limitesRejilla,
  type Rejilla,
  valorCelda,
} from './rejilla';

/** De quién es el archivo: el WRF del SMN o el modelo propio. */
export type EsquemaRejilla = 'wrf' | 'propio';
const ESQUEMAS: readonly EsquemaRejilla[] = ['wrf', 'propio'];
const TAM_TILE = 512;
/** Como la capa de Open-Meteo: más cerca, MapLibre agranda los tiles de este zoom. */
const ZOOM_MAXIMO = 12;
/** Grillas en memoria: hasta 2,5 MB cada una. Alcanzan para la hora elegida y las 6 precargadas. */
const REJILLAS_EN_CACHE = 10;

export interface CapaRejilla {
  readonly esquema: EsquemaRejilla;
  readonly urlArchivo: string;
  readonly variable: string;
  /** Tile pedido, o null si se pide el TileJSON. */
  readonly tile: { readonly z: number; readonly x: number; readonly y: number } | null;
}

/** URL wrf:// o propio:// de la carpeta de una hora y una variable. */
export function urlCapaRejilla(esquema: EsquemaRejilla, urlArchivo: string, variable: string): string {
  return `${esquema}://${urlArchivo}?${new URLSearchParams({ variable }).toString()}`;
}

/** Lee una URL armada por `urlCapaRejilla`, con o sin tile. */
export function leerUrlCapaRejilla(url: string): CapaRejilla | null {
  const esquema = ESQUEMAS.find((e) => url.startsWith(`${e}://`));
  if (esquema === undefined) return null;
  const [urlArchivo = '', consulta = ''] = url.slice(esquema.length + 3).split('?');
  const parametros = new URLSearchParams(consulta);
  const variable = parametros.get('variable');
  if (variable === null || urlArchivo === '') return null;
  const tile = parametros.get('tile');
  if (tile === null) return { esquema, urlArchivo, variable, tile: null };
  const [z, x, y] = tile.split('/').map(Number);
  if (z === undefined || x === undefined || y === undefined || [z, x, y].some((n) => !Number.isInteger(n))) return null;
  return { esquema, urlArchivo, variable, tile: { z, x, y } };
}

/**
 * Bajada de un archivo, compartida entre la precarga y la capa. Tiene su propio
 * corte: cada pedido con señal recibe solo su corte, y la bajada se corta
 * recién cuando ya nadie la espera.
 */
interface Bajada {
  readonly promesa: Promise<Rejilla>;
  readonly control: AbortController;
  /** Pedidos con señal que todavía la esperan. */
  esperando: number;
  /** La pidió alguien sin señal (la capa o el panel): ya no se corta. */
  fija: boolean;
}

const rejillas = new Map<string, Bajada>();

/**
 * Grilla de un archivo, del caché o bajada y leída. Un pedido que falla sale del
 * caché, así se puede volver a pedir. `senal` corta este pedido; la bajada se
 * corta solo si ningún otro pedido la espera.
 */
function obtenerRejilla(url: string, senal?: AbortSignal): Promise<Rejilla> {
  if (senal?.aborted === true) return Promise.reject(senal.reason as Error);
  let bajada = rejillas.get(url);
  if (bajada !== undefined) {
    // La más usada pasa al final: se descartan primero las del principio.
    rejillas.delete(url);
    rejillas.set(url, bajada);
  } else {
    const control = new AbortController();
    const nueva: Bajada = {
      promesa: pedirDatosRejilla(url, control.signal).then(leerRejilla),
      control,
      esperando: 0,
      fija: false,
    };
    nueva.promesa.catch(() => {
      if (rejillas.get(url) === nueva) rejillas.delete(url);
    });
    rejillas.set(url, nueva);
    for (const vieja of rejillas.keys()) {
      if (rejillas.size <= REJILLAS_EN_CACHE) break;
      rejillas.delete(vieja);
    }
    bajada = nueva;
  }
  if (senal === undefined) {
    bajada.fija = true;
    return bajada.promesa;
  }
  return esperarConCorte(url, bajada, senal);
}

/** Espera una bajada compartida; si `senal` corta, deja de esperarla y la corta si nadie más la espera. */
function esperarConCorte(url: string, bajada: Bajada, senal: AbortSignal): Promise<Rejilla> {
  bajada.esperando += 1;
  return new Promise<Rejilla>((resolver, rechazar) => {
    let esperandola = true;
    /** Deja de esperar la bajada. Devuelve false si ya había dejado de esperarla. */
    const salir = (): boolean => {
      if (!esperandola) return false;
      esperandola = false;
      senal.removeEventListener('abort', alCortar);
      bajada.esperando -= 1;
      return true;
    };
    function alCortar(): void {
      if (!salir()) return;
      if (!bajada.fija && bajada.esperando === 0) {
        if (rejillas.get(url) === bajada) rejillas.delete(url);
        bajada.control.abort(senal.reason);
      }
      rechazar(senal.reason as Error);
    }
    senal.addEventListener('abort', alCortar, { once: true });
    bajada.promesa.then(
      (rejilla) => {
        if (salir()) resolver(rejilla);
      },
      (error: unknown) => {
        if (salir()) rechazar(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

const colores = new Map<string, Uint32Array>();

function coloresDe(r: Rejilla): Uint32Array {
  const { variable, divisor, sinDato } = r.cabecera;
  const clave = `${variable}|${String(divisor)}|${String(sinDato)}`;
  let tabla = colores.get(clave);
  if (tabla === undefined) {
    tabla = armarColores(escalaOpenMeteo(variable), divisor, sinDato);
    colores.set(clave, tabla);
  }
  return tabla;
}

let registrado = false;

/** Registra los protocolos wrf:// y propio:// en MapLibre. Se puede llamar más de una vez. */
export function registrarProtocolosRejilla(): void {
  if (registrado) return;
  for (const esquema of ESQUEMAS) addProtocol(esquema, protocolo);
  registrado = true;
}

/** Responde un TileJSON con los límites de la grilla, o la imagen de un tile. */
const protocolo: AddProtocolAction = async (parametros) => {
  const capa = leerUrlCapaRejilla(parametros.url);
  if (capa === null) throw new Error(`URL de grilla no reconocida: ${parametros.url}`);
  const rejilla = await obtenerRejilla(urlDatosRejilla(capa.urlArchivo, capa.variable));
  if (capa.tile === null) {
    return {
      data: {
        tilejson: '3.0.0',
        tiles: [`${parametros.url}&tile={z}/{x}/{y}`],
        minzoom: 0,
        maxzoom: ZOOM_MAXIMO,
        bounds: limitesRejilla(rejilla),
      },
    };
  }
  const { z, x, y } = capa.tile;
  const pixeles = dibujarTile(rejilla, coloresDe(rejilla), z, x, y, TAM_TILE);
  const imagen = new ImageData(new Uint8ClampedArray(pixeles.buffer), TAM_TILE, TAM_TILE);
  return { data: await createImageBitmap(imagen) };
};

/** Baja al caché la grilla de una variable de una hora, sin mostrar nada. Se corta con `senal`. */
export async function precargarCapaRejilla(urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> {
  await obtenerRejilla(urlDatosRejilla(urlArchivo, variable), senal);
}

async function rejillaDeCapa(urlCapa: string): Promise<Rejilla> {
  const capa = leerUrlCapaRejilla(urlCapa);
  if (capa === null) throw new Error(`URL de grilla no reconocida: ${urlCapa}`);
  return obtenerRejilla(urlDatosRejilla(capa.urlArchivo, capa.variable));
}

/** Valor de la capa en un punto, tal como está en el archivo. Null fuera de la grilla o sin dato. */
export async function valorEnPuntoRejilla(urlCapa: string, lat: number, lon: number): Promise<number | null> {
  const rejilla = await rejillaDeCapa(urlCapa);
  const celda = celdaEn(rejilla, lat, lon);
  return celda === null ? null : valorCelda(rejilla, celda);
}

/** Contorno de la celda que la capa lee en un punto, o null fuera de la grilla. */
export async function celdaEnPuntoRejilla(
  urlCapa: string,
  lat: number,
  lon: number,
): Promise<ReturnType<typeof contornoCelda> | null> {
  const rejilla = await rejillaDeCapa(urlCapa);
  const celda = celdaEn(rejilla, lat, lon);
  return celda === null ? null : contornoCelda(rejilla, celda);
}
