import { HORAS_PRECARGA } from '../config';
import { el } from '../ui/dom';
import { type Eje, indicesConImagen, type Paso } from './eje';
import { formatearDiaHora, formatearHora } from './formato';
import { MARCA_TRAMO, type MarcaHorizonte } from './horizonte';

/** Tiempo mínimo a la vista de cada cuadro de una animación, observada o de pronóstico. */
export const INTERVALO_ANIMACION_MS = 700;

const COLOR = {
  conImagen: '#2b6cb0',
  sinImagen: '#c3c8cf',
  pronostico: '#dd8a2e',
} as const;

/** Colores de la pista: uno por paso, según sea observado con imagen, sin imagen o pronóstico. */
export function gradientePista(eje: Eje): string {
  const n = eje.pasos.length;
  if (n === 0) return COLOR.sinImagen;
  const paradas = eje.pasos.map((paso, i) => {
    const color =
      paso.tipo === 'pronostico' ? COLOR.pronostico : paso.disponible ? COLOR.conImagen : COLOR.sinImagen;
    return `${color} ${((i / n) * 100).toFixed(3)}% ${(((i + 1) / n) * 100).toFixed(3)}%`;
  });
  return `linear-gradient(to right, ${paradas.join(', ')})`;
}

/** Qué animación corre: la de lo observado, la del pronóstico o ninguna. */
export type Animando = 'observado' | 'pronostico' | null;

export interface EstadoBotonReproducir {
  /** ▶ o ❚❚, a la vista y fuera del nombre accesible. */
  readonly icono: string;
  /** Texto a la vista. */
  readonly texto: string;
  /** Nombre accesible: contiene el texto a la vista. */
  readonly rotulo: string;
  readonly habilitado: boolean;
}

export interface EstadoBotonesReproducir {
  readonly observado: EstadoBotonReproducir;
  readonly pronostico: EstadoBotonReproducir;
}

const PAUSAR: EstadoBotonReproducir = { icono: '❚❚', texto: 'Pausar', rotulo: 'Pausar', habilitado: true };

/**
 * Qué dicen los dos botones de reproducir. «Observado» anima ese tramo desde
 * cualquier hora. «Próximas 6 h» anima las horas siguientes que baja la
 * precarga, si hay al menos 2 (`animable`); desde lo observado pasa antes a la
 * primera hora de pronóstico, si el eje tiene alguna (`hayPronostico`). El de
 * la animación que corre dice «Pausar».
 */
export function estadoBotonesReproducir(
  paso: Paso | undefined,
  animable: boolean,
  hayPronostico: boolean,
  animando: Animando,
): EstadoBotonesReproducir {
  const observado: EstadoBotonReproducir =
    animando === 'observado'
      ? PAUSAR
      : { icono: '▶', texto: 'Observado', rotulo: 'Reproducir lo observado', habilitado: true };
  if (animando === 'pronostico') return { observado, pronostico: PAUSAR };
  const habilitado = paso?.tipo === 'pronostico' ? animable : hayPronostico;
  const rotulo = habilitado
    ? `Reproducir las próximas ${String(HORAS_PRECARGA)} h`
    : `No hay horas para animar en las próximas ${String(HORAS_PRECARGA)} h`;
  return { observado, pronostico: { icono: '▶', texto: `Próximas ${String(HORAS_PRECARGA)} h`, rotulo, habilitado } };
}

/** La animación del pronóstico, que corre la app. */
export interface ReproductorPronostico {
  reproducir(): void;
  pausar(): void;
}

/**
 * Barra de tiempo: deslizador sobre los pasos del eje, botones de paso a paso
 * y dos de reproducir, uno por tramo. La animación de lo observado la hace la
 * barra; la del pronóstico, la app (`ReproductorPronostico`).
 */
export class BarraTiempo {
  private eje: Eje = { pasos: [], indiceCorte: 0 };
  private indice = -1;
  private temporizador: ReturnType<typeof setInterval> | null = null;
  /** Desde la hora elegida hay al menos 2 horas de pronóstico para animar. */
  private animable = false;
  private animandoPronostico = false;
  private readonly rango: HTMLInputElement;
  private readonly pista: HTMLDivElement;
  private readonly marcaAhora: HTMLDivElement;
  private readonly marcasHorizonte: HTMLDivElement;
  private readonly salida: HTMLOutputElement;
  private readonly botonObservado: HTMLButtonElement;
  private readonly botonPronostico: HTMLButtonElement;

  constructor(
    private readonly contenedor: HTMLElement,
    private readonly alElegir: (indice: number) => void,
    private readonly pronostico: ReproductorPronostico,
  ) {
    this.botonObservado = el('button', { clase: 'reproducir observado', atributos: { type: 'button' } });
    this.botonPronostico = el('button', { clase: 'reproducir pronostico', atributos: { type: 'button' } });
    const anterior = el('button', { texto: '‹', atributos: { type: 'button', 'aria-label': 'Paso anterior' } });
    const siguiente = el('button', { texto: '›', atributos: { type: 'button', 'aria-label': 'Paso siguiente' } });
    this.rango = el('input', { atributos: { type: 'range', min: '0', max: '0', step: '1', 'aria-label': 'Hora' } });
    this.pista = el('div', { clase: 'pista' });
    this.marcaAhora = el('div', { clase: 'marca-ahora' }, [el('span', { texto: 'ahora' })]);
    this.marcasHorizonte = el('div', { clase: 'marcas-horizonte', atributos: { 'aria-hidden': 'true' } });
    this.salida = el('output', { clase: 'hora-elegida' });

    this.botonObservado.addEventListener('click', () => {
      const pausa = this.animando === 'observado';
      this.pausar();
      if (!pausa) this.reproducir();
    });
    this.botonPronostico.addEventListener('click', () => {
      const pausa = this.animando === 'pronostico';
      this.pausar();
      if (pausa) return;
      // Desde lo observado, la hora elegida pasa a ser la primera de pronóstico.
      if (this.eje.pasos[this.indice]?.tipo !== 'pronostico') this.elegir(this.eje.indiceCorte);
      this.reproducirPronostico();
    });
    anterior.addEventListener('click', () => {
      this.pausar();
      this.elegir(this.indice - 1);
    });
    siguiente.addEventListener('click', () => {
      this.pausar();
      this.elegir(this.indice + 1);
    });
    this.rango.addEventListener('input', () => {
      this.pausar();
      this.elegir(Number(this.rango.value));
    });

    contenedor.replaceChildren(
      el('div', { clase: 'controles' }, [anterior, this.botonObservado, this.botonPronostico, siguiente, this.salida]),
      el('div', { clase: 'deslizador' }, [this.pista, this.marcasHorizonte, this.marcaAhora, this.rango]),
      el('div', { clase: 'rotulos' }, [
        el('span', { clase: 'observado', texto: 'Observado (últimas 2 h)' }),
        el('span', { clase: 'pronostico', texto: 'Pronóstico' }),
      ]),
    );
    this.dibujarBotones();
  }

  get reproduciendo(): boolean {
    return this.animando !== null;
  }

  private get animando(): Animando {
    if (this.temporizador !== null) return 'observado';
    return this.animandoPronostico ? 'pronostico' : null;
  }

  /**
   * Cambia el eje y el paso elegido sin avisar a `alElegir`. `marcas` son los
   * pasos donde empieza cada tramo del aviso de confianza (48 h y 5 días).
   */
  actualizar(eje: Eje, indice: number, marcas: readonly MarcaHorizonte[] = []): void {
    this.eje = eje;
    this.indice = indice;
    const n = eje.pasos.length;
    this.rango.max = String(Math.max(0, n - 1));
    this.rango.value = String(Math.max(0, indice));
    this.rango.disabled = n === 0;
    this.pista.style.background = gradientePista(eje);
    this.marcaAhora.style.left = `${((eje.indiceCorte / Math.max(1, n)) * 100).toFixed(3)}%`;
    this.marcasHorizonte.replaceChildren(
      ...marcas.map((m) => {
        const marca = el('div', { clase: 'marca-horizonte', atributos: { 'data-tramo': m.tramo } }, [
          el('span', { texto: MARCA_TRAMO[m.tramo] }),
        ]);
        marca.style.left = `${((m.indice / Math.max(1, n)) * 100).toFixed(3)}%`;
        return marca;
      }),
    );
    this.contenedor.dataset['cuadros'] = String(indicesConImagen(eje).length);
    this.contenedor.dataset['corte'] = String(eje.indiceCorte);
    this.mostrarSalida();
    // Sin imágenes no hay animación de lo observado. La del pronóstico la para la app.
    if (this.temporizador !== null && indicesConImagen(eje).length === 0) this.pausar();
    this.dibujarBotones();
  }

  elegir(indice: number): void {
    const n = this.eje.pasos.length;
    if (n === 0) return;
    this.indice = Math.min(n - 1, Math.max(0, indice));
    this.rango.value = String(this.indice);
    this.mostrarSalida();
    this.dibujarBotones();
    this.alElegir(this.indice);
  }

  /** Mueve la barra a un paso sin avisar a `alElegir`: cada cuadro de la animación del pronóstico. */
  marcar(indice: number): void {
    this.indice = indice;
    this.rango.value = String(Math.max(0, indice));
    this.mostrarSalida();
  }

  /** Desde la hora elegida hay al menos 2 horas de pronóstico para animar. */
  fijarAnimable(animable: boolean): void {
    if (animable === this.animable) return;
    this.animable = animable;
    this.dibujarBotones();
  }

  reproducir(): void {
    const cuadros = indicesConImagen(this.eje);
    if (cuadros.length === 0) return;
    this.contenedor.dataset['reproduciendo'] = 'si';
    const avanzar = (): void => {
      const actuales = indicesConImagen(this.eje);
      const posicion = actuales.indexOf(this.indice);
      const siguiente = posicion < 0 || posicion === actuales.length - 1 ? actuales[0] : actuales[posicion + 1];
      if (siguiente === undefined) {
        this.pausar();
        return;
      }
      this.elegir(siguiente);
    };
    // Si ya está en el último cuadro, arranca desde el principio.
    avanzar();
    this.temporizador = setInterval(avanzar, INTERVALO_ANIMACION_MS);
    this.dibujarBotones();
  }

  /** Para la animación que esté corriendo, la de lo observado o la del pronóstico. */
  pausar(): void {
    if (this.temporizador !== null) clearInterval(this.temporizador);
    this.temporizador = null;
    const animaba = this.animandoPronostico;
    this.animandoPronostico = false;
    this.contenedor.dataset['reproduciendo'] = 'no';
    this.dibujarBotones();
    if (animaba) this.pronostico.pausar();
  }

  private reproducirPronostico(): void {
    if (!this.animable) return;
    this.animandoPronostico = true;
    this.contenedor.dataset['reproduciendo'] = 'si';
    this.dibujarBotones();
    this.pronostico.reproducir();
  }

  private dibujarBotones(): void {
    const paso = this.eje.pasos[this.indice];
    const hayPronostico = this.eje.indiceCorte < this.eje.pasos.length;
    const estado = estadoBotonesReproducir(paso, this.animable, hayPronostico, this.animando);
    const quieto = estadoBotonesReproducir(paso, this.animable, hayPronostico, null);
    dibujarBotonReproducir(this.botonObservado, estado.observado, quieto.observado);
    dibujarBotonReproducir(this.botonPronostico, estado.pronostico, quieto.pronostico);
  }

  private mostrarSalida(): void {
    const paso = this.eje.pasos[this.indice];
    this.salida.textContent = paso
      ? paso.tipo === 'observado'
        ? formatearHora(paso.hora)
        : formatearDiaHora(paso.hora)
      : '';
  }
}

/**
 * Dibuja el botón con sus dos caras, la de reproducir (`quieto`) y la de pausar,
 * en la misma celda: la que no se ve guarda su lugar. Así el botón mide lo mismo
 * con «Pausar» y no corre a los de al lado ni cambia el alto de la fila.
 */
function dibujarBotonReproducir(
  boton: HTMLButtonElement,
  estado: EstadoBotonReproducir,
  quieto: EstadoBotonReproducir,
): void {
  const caras = [quieto, PAUSAR].map((cara) => {
    const icono = el('span', { clase: 'icono', texto: cara.icono, atributos: { 'aria-hidden': 'true' } });
    return cara.texto === estado.texto
      ? el('span', { clase: 'cara' }, [icono, cara.texto])
      : el('span', { clase: 'cara reserva', atributos: { 'aria-hidden': 'true' } }, [icono, cara.texto]);
  });
  boton.replaceChildren(el('span', { clase: 'caras' }, caras));
  boton.setAttribute('aria-label', estado.rotulo);
  boton.disabled = !estado.habilitado;
  // Deshabilitado, el rótulo dice por qué también a quien no usa lector de pantalla.
  if (estado.habilitado) boton.removeAttribute('title');
  else boton.title = estado.rotulo;
}
