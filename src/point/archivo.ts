// Un archivo que publica el trabajo programado y que el sitio pide solo cuando lo
// muestra: la verificación de Rosario Aero y el modelo propio.

import { REINTENTO_TRAS_ERROR_MS } from '../config';
import { mensajeError } from '../sources/red';

export type EstadoArchivo<T> =
  | { readonly estado: 'sin pedir' }
  | { readonly estado: 'cargando' }
  /** `falla`: el último pedido falló y se muestra lo anterior. */
  | { readonly estado: 'listo'; readonly datos: T; readonly falla: string | null }
  | { readonly estado: 'error'; readonly error: string };

/**
 * Se pide recién cuando algo lo muestra, y después no más seguido que
 * `refrescoMs` (REINTENTO_TRAS_ERROR_MS si falló). Avisa a sus oyentes cada vez
 * que termina un pedido, bien o mal.
 */
export class ArchivoDelTrabajo<T> {
  private actual: EstadoArchivo<T> = { estado: 'sin pedir' };
  private ultimoPedido = 0;
  private pendiente = false;
  private readonly oyentes: (() => void)[] = [];

  constructor(
    private readonly bajar: () => Promise<T>,
    private readonly reloj: () => number,
    private readonly refrescoMs: number,
  ) {}

  get estado(): EstadoArchivo<T> {
    return this.actual;
  }

  /** Lo leído, aunque el último pedido haya fallado. */
  get datos(): T | null {
    return this.actual.estado === 'listo' ? this.actual.datos : null;
  }

  alCambiar(oyente: () => void): void {
    this.oyentes.push(oyente);
  }

  /** Pide el archivo si hace falta. No avisa nada hasta que termina el pedido. */
  pedir(): void {
    if (this.pendiente) return;
    const anterior = this.actual;
    const ahora = this.reloj();
    if (anterior.estado !== 'sin pedir') {
      const fallo = anterior.estado === 'error' || (anterior.estado === 'listo' && anterior.falla !== null);
      if (ahora - this.ultimoPedido < (fallo ? REINTENTO_TRAS_ERROR_MS : this.refrescoMs)) return;
    }
    this.pendiente = true;
    this.ultimoPedido = ahora;
    if (anterior.estado === 'sin pedir') this.actual = { estado: 'cargando' };
    void this.bajar()
      .then(
        (datos) => {
          this.actual = { estado: 'listo', datos, falla: null };
        },
        (error: unknown) => {
          const previo = this.actual;
          this.actual =
            previo.estado === 'listo'
              ? { ...previo, falla: mensajeError(error) }
              : { estado: 'error', error: mensajeError(error) };
        },
      )
      .finally(() => {
        this.pendiente = false;
        for (const oyente of this.oyentes) oyente();
      });
  }
}
