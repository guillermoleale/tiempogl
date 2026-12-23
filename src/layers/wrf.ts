// Capa del WRF del SMN en el mapa: un protocolo `wrf://` de MapLibre que arma
// cada tile en el navegador desde la grilla original del SMN. Cada píxel toma el
// valor de la celda que lo contiene, sin interpolar, y el color de la misma
// escala de Open-Meteo que usan los otros modelos para esa variable.
//
// URL de la capa: `wrf://{carpeta de la hora}?variable={variable}`. Sin tile,
// el protocolo responde un TileJSON; cada tile agrega `&tile={z}/{x}/{y}`.

import { addProtocol } from 'maplibre-gl';
import { pedirDatosWrf, urlDatosWrf } from '../sources/wrf';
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

const PREFIJO = 'wrf://';
const TAM_TILE = 512;
/** Como la capa de Open-Meteo: más cerca, MapLibre agranda los tiles de este zoom. */
const ZOOM_MAXIMO = 12;
/** Grillas en memoria: 2,5 MB cada una. Alcanzan para la hora elegida y las 6 precargadas. */
const REJILLAS_EN_CACHE = 10;

export interface CapaWrf {
  readonly urlArchivo: string;
  readonly variable: string;
  /** Tile pedido, o null si se pide el TileJSON. */
  readonly tile: { readonly z: number; readonly x: number; readonly y: number } | null;
}

/** URL wrf:// de la carpeta de una hora y una variable. */
export function urlCapaWrf(urlArchivo: string, variable: string): string {
  return `${PREFIJO}${urlArchivo}?${new URLSearchParams({ variable }).toString()}`;
}

/** Lee una URL armada por `urlCapaWrf`, con o sin tile. */
export function leerUrlCapaWrf(url: string): CapaWrf | null {
  if (!url.startsWith(PREFIJO)) return null;
  const [urlArchivo = '', consulta = ''] = url.slice(PREFIJO.length).split('?');
  const parametros = new URLSearchParams(consulta);
  const variable = parametros.get('variable');
  if (variable === null || urlArchivo === '') return null;
  const tile = parametros.get('tile');
  if (tile === null) return { urlArchivo, variable, tile: null };
  const [z, x, y] = tile.split('/').map(Number);
  if (z === undefined || x === undefined || y === undefined || [z, x, y].some((n) => !Number.isInteger(n))) return null;
  return { urlArchivo, variable, tile: { z, x, y } };
}

const rejillas = new Map<string, Promise<Rejilla>>();

/**
 * Grilla de un archivo, del caché o bajada y leída. Un pedido que falla sale del
 * caché, así se puede volver a pedir. `senal` corta la bajada.
 */
function obtenerRejilla(url: string, senal?: AbortSignal): Promise<Rejilla> {
  const guardada = rejillas.get(url);
  if (guardada !== undefined) {
    // La más usada pasa al final: se descartan primero las del principio.
    rejillas.delete(url);
    rejillas.set(url, guardada);
    return guardada;
  }
  const promesa = pedirDatosWrf(url, senal).then(leerRejilla);
  promesa.catch(() => {
    if (rejillas.get(url) === promesa) rejillas.delete(url);
  });
  rejillas.set(url, promesa);
  for (const vieja of rejillas.keys()) {
    if (rejillas.size <= REJILLAS_EN_CACHE) break;
    rejillas.delete(vieja);
  }
  return promesa;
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

/** Registra el protocolo wrf:// en MapLibre. Se puede llamar más de una vez. */
export function registrarProtocoloWrf(): void {
  if (registrado) return;
  addProtocol('wrf', async (parametros) => {
    const capa = leerUrlCapaWrf(parametros.url);
    if (capa === null) throw new Error(`URL del WRF no reconocida: ${parametros.url}`);
    const rejilla = await obtenerRejilla(urlDatosWrf(capa.urlArchivo, capa.variable));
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
  });
  registrado = true;
}

/** Baja al caché la grilla de una variable de una hora, sin mostrar nada. Se corta con `senal`. */
export async function precargarCapaWrf(urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> {
  await obtenerRejilla(urlDatosWrf(urlArchivo, variable), senal);
}

async function rejillaDeCapa(urlCapa: string): Promise<Rejilla> {
  const capa = leerUrlCapaWrf(urlCapa);
  if (capa === null) throw new Error(`URL del WRF no reconocida: ${urlCapa}`);
  return obtenerRejilla(urlDatosWrf(capa.urlArchivo, capa.variable));
}

/** Valor de la capa en un punto, tal como está en el archivo. Null fuera de la grilla o sin dato. */
export async function valorEnPuntoWrf(urlCapa: string, lat: number, lon: number): Promise<number | null> {
  const rejilla = await rejillaDeCapa(urlCapa);
  const celda = celdaEn(rejilla, lat, lon);
  return celda === null ? null : valorCelda(rejilla, celda);
}

/** Contorno de la celda que la capa lee en un punto, o null fuera de la grilla. */
export async function celdaEnPuntoWrf(
  urlCapa: string,
  lat: number,
  lon: number,
): Promise<ReturnType<typeof contornoCelda> | null> {
  const rejilla = await rejillaDeCapa(urlCapa);
  const celda = celdaEn(rejilla, lat, lon);
  return celda === null ? null : contornoCelda(rejilla, celda);
}
