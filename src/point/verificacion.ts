// Verificación de Rosario Aero en el sitio: cuándo se pide el archivo, qué
// problemas se avisan y los textos que la muestran. El cálculo lo hace el trabajo
// programado (ver sources/verificacion.ts).

import { nombreDominio, REFRESCO_VERIFICACION_MS, REINTENTO_TRAS_ERROR_MS } from '../config';
import { type ProblemaFuente, verificacionVieja } from '../estado/fuentes';
import { mensajeError } from '../sources/red';
import {
  buscarVentanaVerificacion,
  pedirVerificacion,
  type VentanaVerificacion,
  type Verificacion,
} from '../sources/verificacion';
import { formatearDiaHora, formatearDistancia } from '../timeline/formato';
import { diaDeAnticipacion } from '../timeline/horizonte';

export type EstadoVerificacion =
  | { readonly estado: 'sin pedir' }
  | { readonly estado: 'cargando' }
  /** `falla`: el último pedido falló y se muestra el cálculo anterior. */
  | { readonly estado: 'listo'; readonly datos: Verificacion; readonly falla: string | null }
  | { readonly estado: 'error'; readonly error: string };

/** Qué parte de la fuente nombra el aviso de fuentes. */
const PARTE = 'error reciente de los modelos';

/**
 * El archivo de la verificación, compartido por el panel y el encabezado. Se
 * pide recién cuando alguno lo muestra, y después no más seguido que
 * REFRESCO_VERIFICACION_MS (REINTENTO_TRAS_ERROR_MS si falló).
 */
export class DatosVerificacion {
  private actual: EstadoVerificacion = { estado: 'sin pedir' };
  private ultimoPedido = 0;
  private pendiente = false;
  private readonly oyentes: (() => void)[] = [];

  constructor(
    private readonly bajar: () => Promise<Verificacion> = pedirVerificacion,
    private readonly reloj: () => number = Date.now,
  ) {}

  get estado(): EstadoVerificacion {
    return this.actual;
  }

  /** La verificación leída, aunque el último pedido haya fallado. */
  get datos(): Verificacion | null {
    return this.actual.estado === 'listo' ? this.actual.datos : null;
  }

  /** Avisa cada vez que termina un pedido, bien o mal. */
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
      if (ahora - this.ultimoPedido < (fallo ? REINTENTO_TRAS_ERROR_MS : REFRESCO_VERIFICACION_MS)) return;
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

  /** Para el aviso de fuentes: el archivo no se pudo leer o el cálculo es viejo. */
  problemas(ahora: number): ProblemaFuente[] {
    const e = this.actual;
    if (e.estado === 'error') return [{ fuente: 'verificacion', estado: 'caida', parte: PARTE, detalle: e.error }];
    if (e.estado !== 'listo') return [];
    if (e.falla !== null) {
      return [{ fuente: 'verificacion', estado: 'caida', parte: PARTE, detalle: `${e.falla}; se muestra el cálculo anterior` }];
    }
    const { calculado } = e.datos;
    if (!verificacionVieja(ahora, calculado)) return [];
    return [
      {
        fuente: 'verificacion',
        estado: 'vieja',
        parte: PARTE,
        detalle: `el último cálculo es del ${formatearDiaHora(calculado)} (${formatearDistancia(new Date(ahora), calculado)})`,
      },
    ];
  }
}

const UN_DECIMAL = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const CON_SIGNO = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const ENTEROS = new Intl.NumberFormat('es-AR');

/** Error medio absoluto con un decimal: «1,3». */
export function formatearEma(valor: number): string {
  return UN_DECIMAL.format(valor);
}

/** Sesgo con signo y un decimal: «+0,6», «-0,2», «0,0». */
export function formatearSesgo(valor: number): string {
  return CON_SIGNO.format(valor);
}

/** «2026-09-25» → «25/09». */
export function formatearFecha(fecha: string): string {
  const [, mes = '', dia = ''] = fecha.split('-');
  return `${dia}/${mes}`;
}

/** «1 día», «2 días». */
export function textoDias(dias: number): string {
  return dias === 1 ? '1 día' : `${String(dias)} días`;
}

/** Casos por celda de la ventana: «2.159 horas en cada celda» o «entre 700 y 720 horas por celda». */
export function textoCasos(ventana: VentanaVerificacion): string {
  const casos = [...ventana.modelos.values()].flat().map((e) => e.casos).filter((c) => c > 0);
  if (casos.length === 0) return 'ninguno';
  const menor = Math.min(...casos);
  const mayor = Math.max(...casos);
  return menor === mayor
    ? `${ENTEROS.format(menor)} horas en cada celda`
    : `entre ${ENTEROS.format(menor)} y ${ENTEROS.format(mayor)} horas por celda`;
}

export interface MedidaAviso {
  /** Día de anticipación usado. */
  readonly dia: number;
  readonly ema: number;
  readonly texto: string;
}

/**
 * Error medido del modelo que se ve en el mapa, para sumarlo al aviso de
 * confianza. Usa la ventana más larga y el día de anticipación de la hora válida,
 * redondeado hacia arriba; más allá del último día medido, usa ese día y lo dice.
 * Sin dato para esa variable, ese dominio o ese día, devuelve null.
 */
export function medidaParaAviso(
  v: Verificacion,
  capa: { readonly variable: string; readonly unidades: string },
  dominio: string,
  ahora: number,
  validez: number,
): MedidaAviso | null {
  if (capa.variable !== v.variable) return null;
  const ventana = buscarVentanaVerificacion(v);
  const errores = ventana?.modelos.get(dominio) ?? [];
  if (ventana === null || errores.length === 0) return null;
  const pedido = diaDeAnticipacion(ahora, validez);
  const maximo = Math.max(...errores.map((e) => e.dia));
  const dia = Math.min(pedido, maximo);
  const ema = errores.find((e) => e.dia === dia)?.ema ?? null;
  if (ema === null) return null;
  const mas = pedido > maximo ? ` (no se mide más allá de ${textoDias(maximo)})` : '';
  return {
    dia,
    ema,
    texto:
      `En ${v.estacion.nombre}, en los últimos ${String(ventana.dias)} días (del ${formatearFecha(ventana.desde)} al ${formatearFecha(ventana.hasta)}), ` +
      `${nombreDominio(dominio)} erró en promedio ${formatearEma(ema)} ${capa.unidades} a ${textoDias(dia)}${mas}. ` +
      'Cálculo de este sitio contra el dato horario del SMN.',
  };
}
