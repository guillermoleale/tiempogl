// Animación de las horas de pronóstico que siguen a la elegida (PLAN.md, cambio
// aparte, paso 1). Los cuadros son las horas que baja la precarga. Sin DOM: la
// espera de archivos, la capa y el reloj vienen de afuera.

import type { ResultadoCarga } from './precarga';

/** Con menos de 2 cuadros no hay nada que animar: el botón queda deshabilitado. */
export function animable(cuadros: readonly unknown[]): boolean {
  return cuadros.length >= 2;
}

/** La capa del mapa, vista desde la animación. */
export interface CapaAnimada<C> {
  /** Carga oculta la capa del cuadro, sin mostrarla. */
  cargar(cuadro: C): Promise<ResultadoCarga>;
  /** Muestra el cuadro ya cargado: la capa, la barra y el encabezado cambian juntos. */
  mostrar(cuadro: C): ResultadoCarga;
}

export interface Reloj {
  /** Milisegundos desde cualquier origen fijo. */
  ahora(): number;
  esperar(ms: number): Promise<void>;
}

/** Por qué se paró la animación: falló un cuadro o se descartó lo que esperaba. */
export type Parada = Exclude<ResultadoCarga, { readonly estado: 'listo' }>;

/**
 * Recorre los cuadros en orden y vuelve a empezar después del último. Cada
 * cuadro espera su archivo, se carga oculto y se muestra cuando el anterior
 * lleva a la vista al menos `intervaloMs`. No saltea ningún cuadro: si uno
 * falla, o lo que espera se descarta, se para y avisa a `alParar`. Se usa una
 * sola vez: `detener` es definitivo.
 */
export class Animacion<C> {
  private activa = false;
  private usada = false;

  constructor(
    private readonly cuadros: readonly C[],
    private readonly esperarArchivo: (cuadro: C) => Promise<ResultadoCarga>,
    private readonly capa: CapaAnimada<C>,
    private readonly reloj: Reloj,
    private readonly intervaloMs: number,
    private readonly alParar: (cuadro: C, parada: Parada) => void,
  ) {}

  get reproduciendo(): boolean {
    return this.activa;
  }

  /** Sigue corriendo. Se pregunta después de cada espera: `detener` puede llegar en el medio. */
  private sigue(): boolean {
    return this.activa;
  }

  iniciar(): void {
    if (this.usada || this.cuadros.length === 0) return;
    this.usada = true;
    this.activa = true;
    void this.recorrer();
  }

  /** Para sin avisar. Lo que estaba esperando se descarta al llegar. */
  detener(): void {
    this.activa = false;
  }

  private parar(cuadro: C, parada: Parada): void {
    if (!this.activa) return;
    this.activa = false;
    this.alParar(cuadro, parada);
  }

  private async recorrer(): Promise<void> {
    let ultimoCambio: number | null = null;
    for (let i = 0; this.sigue(); i = (i + 1) % this.cuadros.length) {
      const cuadro = this.cuadros[i];
      if (cuadro === undefined) return;
      const archivo = await this.esperarArchivo(cuadro);
      if (!this.sigue()) return;
      if (archivo.estado !== 'listo') {
        this.parar(cuadro, archivo);
        return;
      }
      const capa = await this.capa.cargar(cuadro);
      if (!this.sigue()) return;
      if (capa.estado !== 'listo') {
        this.parar(cuadro, capa);
        return;
      }
      if (ultimoCambio !== null) {
        const falta = this.intervaloMs - (this.reloj.ahora() - ultimoCambio);
        if (falta > 0) await this.reloj.esperar(falta);
        if (!this.sigue()) return;
      }
      const mostrado = this.capa.mostrar(cuadro);
      if (mostrado.estado !== 'listo') {
        this.parar(cuadro, mostrado);
        return;
      }
      ultimoCambio = this.reloj.ahora();
    }
  }
}
