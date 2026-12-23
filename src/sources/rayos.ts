// Rayos del GLM de GOES-19. Los arma un trabajo programado aparte (repositorio
// tiempogl-trabajos) a partir de los archivos de NOAA, y los publica en un bucket
// R2 por ventanas de 10 minutos. Cada rayo viene tal como lo da NOAA, recortado
// por región: ver docs/spike.md, punto 15.

import { pedirJson } from './red';

/** Dominio del bucket R2 con las capas extra. Las pruebas lo bloquean para simular la fuente caída. */
export const HOST_DATOS = 'https://datos-tiempo.guillermoleale.com';

/** Una ventana del índice: cuántos archivos del GLM se leyeron y cuántos rayos hay. */
export interface VentanaIndice {
  readonly inicio: Date;
  readonly archivos: number;
  readonly rayos: number;
}

export interface IndiceRayos {
  readonly satelite: string;
  readonly producto: string;
  readonly pasoMin: number;
  readonly archivosEsperados: number;
  /** Cuándo corrió por última vez el trabajo que arma los rayos. */
  readonly generado: Date;
  /** Ventanas publicadas, de la más vieja a la más nueva. */
  readonly ventanas: readonly VentanaIndice[];
}

/** Un rayo («flash») del GLM: centro, segundos desde el inicio de la ventana y marca de calidad de NOAA. */
export interface Rayo {
  readonly lat: number;
  readonly lon: number;
  readonly segundos: number;
  readonly calidad: number;
}

export interface VentanaRayos {
  readonly inicio: Date;
  readonly fin: Date;
  readonly archivos: number;
  readonly archivosEsperados: number;
  readonly rayos: readonly Rayo[];
}

export function urlIndiceRayos(): string {
  return `${HOST_DATOS}/rayos/ultimo.json`;
}

/** URL de una ventana: rayos/AAAAMMDDTHHMMZ.json, con la hora de inicio en UTC. */
export function urlVentanaRayos(inicio: Date): string {
  const iso = inicio.toISOString();
  const nombre = `${iso.slice(0, 4)}${iso.slice(5, 7)}${iso.slice(8, 10)}T${iso.slice(11, 13)}${iso.slice(14, 16)}Z`;
  return `${HOST_DATOS}/rayos/${nombre}.json`;
}

function objeto(valor: unknown, que: string): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) throw new Error(`${que}: no es un objeto`);
  return valor as Record<string, unknown>;
}

function numero(valor: unknown, que: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`${que}: no es un número`);
  return valor;
}

function texto(valor: unknown, que: string): string {
  if (typeof valor !== 'string') throw new Error(`${que}: no es un texto`);
  return valor;
}

function hora(valor: unknown, que: string): Date {
  const t = Date.parse(texto(valor, que));
  if (Number.isNaN(t)) throw new Error(`${que}: hora no reconocida`);
  return new Date(t);
}

function lista(valor: unknown, que: string): unknown[] {
  if (!Array.isArray(valor)) throw new Error(`${que}: no es una lista`);
  return valor;
}

/** Lee rayos/ultimo.json. Lanza un error si no tiene la forma esperada. */
export function leerIndiceRayos(datos: unknown): IndiceRayos {
  const o = objeto(datos, 'índice de rayos');
  const ventanas = lista(o['ventanas'], 'ventanas').map((v, i) => {
    const w = objeto(v, `ventana ${String(i)}`);
    return {
      inicio: hora(w['inicio'], 'inicio'),
      archivos: numero(w['archivos'], 'archivos'),
      rayos: numero(w['rayos'], 'rayos'),
    };
  });
  ventanas.sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  return {
    satelite: texto(o['satelite'], 'satelite'),
    producto: texto(o['producto'], 'producto'),
    pasoMin: numero(o['pasoMin'], 'pasoMin'),
    archivosEsperados: numero(o['archivosEsperados'], 'archivosEsperados'),
    generado: hora(o['generado'], 'generado'),
    ventanas,
  };
}

/** Lee el archivo de una ventana. Cada rayo viene como [lat, lon, segundos, calidad]. */
export function leerVentanaRayos(datos: unknown): VentanaRayos {
  const o = objeto(datos, 'ventana de rayos');
  const rayos = lista(o['rayos'], 'rayos').map((r, i) => {
    const [lat, lon, segundos, calidad] = lista(r, `rayo ${String(i)}`);
    return {
      lat: numero(lat, 'latitud'),
      lon: numero(lon, 'longitud'),
      segundos: numero(segundos, 'segundos'),
      calidad: numero(calidad, 'calidad'),
    };
  });
  return {
    inicio: hora(o['inicio'], 'inicio'),
    fin: hora(o['fin'], 'fin'),
    archivos: numero(o['archivos'], 'archivos'),
    archivosEsperados: numero(o['archivosEsperados'], 'archivosEsperados'),
    rayos,
  };
}

/** Ventana del índice que empieza a esa hora, o null si no está publicada. */
export function buscarVentana(indice: IndiceRayos, inicio: Date): VentanaIndice | null {
  return indice.ventanas.find((v) => v.inicio.getTime() === inicio.getTime()) ?? null;
}

/** Fin de la ventana más nueva, o null si no hay ninguna. */
export function finUltimaVentana(indice: IndiceRayos): Date | null {
  const ultima = indice.ventanas.at(-1);
  return ultima === undefined ? null : new Date(ultima.inicio.getTime() + indice.pasoMin * 60_000);
}

export async function pedirIndiceRayos(): Promise<IndiceRayos> {
  return leerIndiceRayos(await pedirJson(urlIndiceRayos()));
}

export async function pedirVentanaRayos(inicio: Date): Promise<VentanaRayos> {
  return leerVentanaRayos(await pedirJson(urlVentanaRayos(inicio)));
}
