// Archivos que arma el trabajo programado del repositorio tiempogl-trabajos y
// publica en el bucket R2 del sitio: los rayos del GLM, el WRF del SMN, la
// verificación de los modelos en Rosario Aero y el modelo propio.

import { ESPERA_ARCHIVO_MS } from '../config';
import { pedirBytes } from './red';

/** Dominio del bucket R2 con las capas extra. Las pruebas lo bloquean para simular la fuente caída. */
export const HOST_DATOS = 'https://datos-tiempo.guillermoleale.com';

/**
 * Archivo de grilla de una variable dentro de la carpeta de una hora: el WRF y
 * el modelo propio en el mapa ordenan sus archivos igual.
 */
export function urlDatosRejilla(urlArchivo: string, variable: string): string {
  return `${urlArchivo}/${variable}.gz`;
}

/** Baja el archivo de grilla de una variable y lo descomprime. Se corta con `senal`. */
export async function pedirDatosRejilla(url: string, senal?: AbortSignal): Promise<Uint8Array> {
  const comprimido = await pedirBytes(url, senal === undefined ? {} : { signal: senal }, ESPERA_ARCHIVO_MS);
  const flujo = new Blob([comprimido]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

// Lectura de los JSON que publica el trabajo: cada función lanza un error con
// qué campo no tiene la forma esperada.

export function objeto(valor: unknown, que: string): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) throw new Error(`${que}: no es un objeto`);
  return valor as Record<string, unknown>;
}

export function numero(valor: unknown, que: string): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`${que}: no es un número`);
  return valor;
}

/** Un número, o null si el trabajo no lo pudo calcular. */
export function numeroONulo(valor: unknown, que: string): number | null {
  return valor === null ? null : numero(valor, que);
}

export function texto(valor: unknown, que: string): string {
  if (typeof valor !== 'string') throw new Error(`${que}: no es un texto`);
  return valor;
}

export function hora(valor: unknown, que: string): Date {
  const t = Date.parse(texto(valor, que));
  if (Number.isNaN(t)) throw new Error(`${que}: hora no reconocida`);
  return new Date(t);
}

export function lista(valor: unknown, que: string): unknown[] {
  if (!Array.isArray(valor)) throw new Error(`${que}: no es una lista`);
  return valor;
}
