// Único punto de contacto con @openmeteo/weather-map-layer (versión fijada en package.json).
// Si la librería cambia, el arreglo queda acá.

import {
  currentBounds,
  defaultOmProtocolSettings,
  deltaTimeHoursAt,
  domainOptions,
  getCellFromLatLong,
  getColorScale,
  getProtocolInstance,
  getRanges,
  getValueFromLatLong,
  LruBlockCache,
  type OmProtocolSettings,
  omProtocol,
  updateCurrentBounds,
  variableUsesDeltaTime,
} from '@openmeteo/weather-map-layer';
import { addProtocol } from 'maplibre-gl';
import { leerUrlArchivo } from '../sources/openmeteo';

/** Tamaño de cada bloque del caché, el mismo que usa la librería por defecto. */
const BLOQUE_BYTES = 64 * 1024;

/**
 * Bloques del caché en memoria: 512 de 64 KiB, 32 MiB. Alcanzan para la hora
 * elegida y las 6 precargadas de la capa más pesada, unos 4 MiB por hora (ver
 * docs/spike.md). La librería, por defecto, guarda 8 MiB.
 */
const BLOQUES_CACHE = 512;

/**
 * Ajustes del protocolo om://. La librería arma una sola instancia, con los
 * primeros ajustes que recibe: la capa y la precarga usan estos mismos, así
 * leen del mismo caché.
 */
const AJUSTES: OmProtocolSettings = {
  ...defaultOmProtocolSettings,
  fileReaderConfig: {
    ...defaultOmProtocolSettings.fileReaderConfig,
    cache: new LruBlockCache(BLOQUE_BYTES, BLOQUES_CACHE),
  },
};

let registrado = false;

/** Registra el protocolo om:// en MapLibre. Se puede llamar más de una vez. */
export function registrarProtocoloOm(): void {
  if (registrado) return;
  // Crea la instancia compartida con estos ajustes antes del primer pedido de la capa.
  getProtocolInstance(AJUSTES);
  addProtocol('om', (parametros, cancelar) => omProtocol(parametros, cancelar, AJUSTES));
  registrado = true;
}

/**
 * Fija la zona que leen la capa y la precarga, en grados. De cada archivo se
 * bajan solo los bloques que la cubren, no la grilla del mundo; los valores son
 * los mismos del archivo. La librería la lleva a los bordes de los tiles y la
 * recorta a la grilla de cada modelo.
 *
 * Devuelve true si la zona nueva sale de la anterior. La librería lee la zona
 * al recibir el pedido de cada tile, y MapLibre no vuelve a pedir los tiles que
 * ya tiene: los pedidos con la zona anterior quedan sin datos fuera de ella, y
 * hay que pedirlos de nuevo.
 */
export function fijarZonaOm(oeste: number, sur: number, este: number, norte: number): boolean {
  const antes = currentBounds;
  updateCurrentBounds([oeste, sur, este, norte]);
  const ahora = currentBounds;
  if (antes === undefined || ahora === undefined) return false;
  // La misma prueba que usa la librería para volver a usar los datos que ya leyó.
  const [oesteAntes, surAntes, esteAntes, norteAntes] = antes;
  const [oesteAhora, surAhora, esteAhora, norteAhora] = ahora;
  return !(oesteAhora >= oesteAntes && surAhora >= surAntes && esteAhora <= esteAntes && norteAhora <= norteAntes);
}

/**
 * Baja al caché los datos de una variable de un archivo .om, los mismos que
 * después lee la capa, sin mostrar nada: los de la zona fijada, o la grilla
 * entera si no hay zona. Se corta con `senal`.
 */
export async function precargarCapaOm(urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> {
  const dominio = domainOptions.find((d) => d.value === leerUrlArchivo(urlArchivo)?.dominio);
  const rangos = dominio === undefined || currentBounds === undefined ? null : getRanges(dominio.grid, currentBounds);
  await getProtocolInstance(AJUSTES).omFileReader.prefetchVariable(urlArchivo, variable, rangos, senal);
}

/** Franja de la escala: desde este valor (incluido) hasta el inicio de la siguiente. */
export interface FranjaColor {
  readonly desde: number;
  readonly rgba: readonly [number, number, number, number];
}

export interface EscalaOm {
  /** Unidad en la que la librería interpreta los valores. */
  readonly unidad: string;
  /** En orden. Debajo del primer corte se usa el primer color y desde el último, el último. */
  readonly franjas: readonly FranjaColor[];
}

/**
 * Escala de colores con la que la librería dibuja una variable, en modo claro.
 * Sin `color_blend`, la librería pinta franjas de color fijo, sin degradé.
 */
export function escalaOpenMeteo(variable: string): EscalaOm {
  const escala = getColorScale(variable, false);
  if (escala.type !== 'breakpoint') {
    throw new Error(`La escala de ${variable} no es por cortes: la leyenda no sabe dibujarla`);
  }
  const franjas = escala.breakpoints.map((desde, i): FranjaColor => {
    const [r, g, b, a] = escala.colors[i] ?? [0, 0, 0, 0];
    return { desde, rgba: [r, g, b, a] };
  });
  return { unidad: escala.unit, franjas };
}

const PREFIJO = 'om://';

/**
 * Cómo la librería pasa de la grilla al mapa. Con `nearest`, cada celda se pinta
 * con su propio valor; su valor por defecto, `linear`, mezcla celdas vecinas
 * (ver docs/spike.md, punto 11).
 */
const INTERPOLACION = 'nearest';

/**
 * URL om:// de un archivo de corrida para MapLibre, con la variable, la
 * duración del paso que termina en esa hora y la interpolación. La librería usa
 * la duración para pasar las acumuladas (lluvia) a valores por hora.
 */
export function urlCapaOm(
  urlArchivo: string,
  variable: string,
  horaValidez: Date,
  horasValidez: readonly Date[],
): string {
  const parametros = new URLSearchParams({ variable });
  const horas = deltaTimeHoursAt(horaValidez, [...horasValidez]);
  if (horas !== undefined) parametros.set('delta_time_hours', String(horas));
  parametros.set('interpolation', INTERPOLACION);
  return `${PREFIJO}${urlArchivo}?${parametros.toString()}`;
}

export interface CapaOm {
  readonly urlArchivo: string;
  readonly variable: string;
  /** Duración del paso que termina en la hora de validez, si la URL la trae. */
  readonly horasPaso: number | null;
}

/** Lee una URL armada por `urlCapaOm`. */
export function leerUrlCapaOm(url: string): CapaOm | null {
  if (!url.startsWith(PREFIJO)) return null;
  const [urlArchivo = '', consulta = ''] = url.slice(PREFIJO.length).split('?');
  const parametros = new URLSearchParams(consulta);
  const variable = parametros.get('variable');
  if (variable === null) return null;
  const horas = parametros.get('delta_time_hours');
  return { urlArchivo, variable, horasPaso: horas === null ? null : Number(horas) };
}

/** La librería muestra esta variable por hora, dividiendo el total del paso por su duración. */
export function seMuestraPorHora(variable: string): boolean {
  return variableUsesDeltaTime(variable);
}

/** Celda de la grilla: su contorno, como anillo cerrado de [lon, lat]. */
export type ContornoCelda = readonly (readonly [number, number])[];

/**
 * Contorno de la celda que la capa lee en un punto. La capa tiene que estar
 * cargada en el mapa. Devuelve null donde no hay datos.
 */
export async function celdaEnPunto(urlCapa: string, lat: number, lon: number): Promise<ContornoCelda | null> {
  const contorno = await getCellFromLatLong(lat, lon, urlCapa);
  return contorno === undefined || contorno.length === 0 ? null : contorno;
}

/**
 * Valor de la capa en un punto, en las unidades de los datos, tal como está en
 * el archivo: sin redondear. La capa tiene que estar cargada en el mapa.
 * Devuelve null donde no hay datos.
 */
export async function valorEnPunto(urlCapa: string, lat: number, lon: number): Promise<number | null> {
  const { value } = await getValueFromLatLong(lat, lon, urlCapa);
  return Number.isFinite(value) ? value : null;
}
