// Pedidos a las fuentes con un plazo máximo. Sin plazo, un pedido que nunca
// responde deja la página esperando para siempre.

import { ESPERA_MAXIMA_MS } from '../config';

/** Error de una fuente, con un mensaje en castellano para mostrar. */
export class ErrorFuente extends Error {
  constructor(
    mensaje: string,
    /** No respondió dentro del plazo. */
    readonly sinRespuesta = false,
  ) {
    super(mensaje);
    this.name = 'ErrorFuente';
  }
}

function segundos(ms: number): string {
  return `${String(Math.round(ms / 1000))} s`;
}

/** Pasa los errores de fetch, del plazo y de lectura a un ErrorFuente. */
function traducir(error: unknown, esperaMs: number, leyendo: boolean): ErrorFuente {
  if (error instanceof ErrorFuente) return error;
  if (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return new ErrorFuente(`no respondió en ${segundos(esperaMs)}`, true);
  }
  if (leyendo && error instanceof SyntaxError) return new ErrorFuente('la respuesta no se pudo leer');
  return new ErrorFuente(leyendo ? 'la respuesta se cortó' : 'no se pudo conectar');
}

/**
 * Pide una URL y lee la respuesta con `leer`, todo dentro de `esperaMs`. Si la
 * fuente no responde, responde con error o la respuesta no se puede leer, lanza
 * un ErrorFuente.
 */
async function pedir<T>(
  url: string,
  opciones: RequestInit,
  leer: (respuesta: Response) => Promise<T>,
  esperaMs: number,
): Promise<T> {
  // Se corta por el plazo o por la señal de quien pide, lo que llegue primero.
  const plazo = AbortSignal.timeout(esperaMs);
  const senal = opciones.signal ? AbortSignal.any([plazo, opciones.signal]) : plazo;
  let respuesta: Response;
  try {
    respuesta = await fetch(url, { ...opciones, signal: senal });
  } catch (error) {
    throw traducir(error, esperaMs, false);
  }
  if (!respuesta.ok) throw new ErrorFuente(`respondió con el código ${String(respuesta.status)}`);
  try {
    return await leer(respuesta);
  } catch (error) {
    throw traducir(error, esperaMs, true);
  }
}

export function pedirJson(url: string, opciones: RequestInit = {}, esperaMs = ESPERA_MAXIMA_MS): Promise<unknown> {
  return pedir(url, opciones, (r) => r.json() as Promise<unknown>, esperaMs);
}

export function pedirTexto(url: string, opciones: RequestInit = {}, esperaMs = ESPERA_MAXIMA_MS): Promise<string> {
  return pedir(url, opciones, (r) => r.text(), esperaMs);
}

export function pedirBytes(url: string, opciones: RequestInit = {}, esperaMs = ESPERA_MAXIMA_MS): Promise<ArrayBuffer> {
  return pedir(url, opciones, (r) => r.arrayBuffer(), esperaMs);
}

/** Mensaje de un error cualquiera, para mostrar. */
export function mensajeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
