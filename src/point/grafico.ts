// Gráfico de la serie horaria del panel: una línea por modelo.

import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { ZONA_HORARIA } from '../config';
import { formatearDia, formatearDiaHora, formatearHora } from '../timeline/formato';

export interface SerieGrafico {
  readonly nombre: string;
  readonly color: string;
  /** Un valor por hora de `horas`, ya en la unidad mostrada. */
  readonly valores: readonly (number | null)[];
  /** Línea punteada: el modelo propio, para distinguirlo de las fuentes sin depender del color. */
  readonly discontinua?: boolean;
}

export interface DatosGrafico {
  /** Horas UTC, en milisegundos. */
  readonly horas: readonly number[];
  readonly series: readonly SerieGrafico[];
  /** Escalonado: cada valor es el total de la hora que termina en esa hora (lluvia). */
  readonly escalonado: boolean;
  /** Mínimo y máximo fijos del eje, si la variable los tiene (nubosidad: 0 a 100). */
  readonly rango: readonly [number, number] | null;
  /** Nunca por debajo de este valor (lluvia y CAPE: 0). */
  readonly piso: number | null;
  readonly formatear: (valor: number) => string;
  /** Líneas verticales donde empieza cada tramo del aviso de confianza (horas UTC en ms). */
  readonly cortes?: readonly { readonly hora: number; readonly rotulo: string }[];
}

const ALTO = 140;
const TEXTO_SUAVE = '#52606d';
const GRILLA = '#e4e7eb';
const MARCA = '#dd8a2e';
const CORTE = '#7b8794';
const SEGUNDOS_DIA = 86_400;

function hastaFecha(segundos: number): Date {
  return new Date(segundos * 1000);
}

/** Envuelve uPlot: lo vuelve a armar con cada juego de datos y marca la hora elegida. */
export class GraficoPunto {
  private grafico: uPlot | null = null;
  /** Hora marcada, en segundos UTC. */
  private marca: number | null = null;

  constructor(private readonly contenedor: HTMLElement) {
    // El panel cambia de ancho en el celular al girarlo: el gráfico lo sigue.
    new ResizeObserver(() => {
      const ancho = this.contenedor.clientWidth;
      if (this.grafico !== null && ancho > 0 && ancho !== this.grafico.width) {
        this.grafico.setSize({ width: ancho, height: ALTO });
      }
    }).observe(this.contenedor);
  }

  dibujar(datos: DatosGrafico): void {
    this.grafico?.destroy();
    this.grafico = null;
    const ancho = this.contenedor.clientWidth;
    if (ancho === 0 || datos.horas.length === 0) return;

    const valor = (_u: uPlot, v: number | null): string => (v === null ? '–' : datos.formatear(v));
    // Escalón hacia atrás: el valor de cada hora cubre la hora que termina ahí.
    const escalonado = datos.escalonado ? uPlot.paths.stepped?.({ align: -1 }) : undefined;
    const opciones: uPlot.Options = {
      width: ancho,
      height: ALTO,
      // La hora del eje se muestra en hora de Argentina, como el resto del sitio.
      tzDate: (ts) => uPlot.tzDate(hastaFecha(ts), ZONA_HORARIA),
      cursor: { drag: { x: false, y: false, setScale: false }, points: { size: 8 } },
      legend: { live: true },
      scales: {
        x: { time: true },
        y: {
          range: (_u, min, max): [number, number] => {
            if (datos.rango !== null) return [datos.rango[0], datos.rango[1]];
            const bajo = datos.piso !== null ? Math.max(datos.piso, min) : min;
            const alto = max > bajo ? max : bajo + 1;
            const margen = (alto - bajo) * 0.08;
            return [datos.piso !== null && bajo === datos.piso ? bajo : bajo - margen, alto + margen];
          },
        },
      },
      axes: [
        {
          stroke: TEXTO_SUAVE,
          font: '11px system-ui, sans-serif',
          grid: { stroke: GRILLA, width: 1 },
          ticks: { show: false },
          size: 24,
          values: (_u, marcas, _eje, _espacio, paso) =>
            marcas.map((s) => (paso >= SEGUNDOS_DIA ? formatearDia(hastaFecha(s)) : formatearHora(hastaFecha(s)))),
        },
        {
          stroke: TEXTO_SUAVE,
          font: '11px system-ui, sans-serif',
          grid: { stroke: GRILLA, width: 1 },
          ticks: { show: false },
          size: 44,
          values: (_u, marcas) => marcas.map((v) => datos.formatear(v)),
        },
      ],
      series: [
        { label: 'Hora', value: (_u, v: number | null) => (v === null ? '' : formatearDiaHora(hastaFecha(v))) },
        ...datos.series.map(
          (s): uPlot.Series => ({
            label: s.nombre,
            stroke: s.color,
            width: 2,
            ...(s.discontinua === true ? { dash: [6, 4] } : {}),
            spanGaps: false,
            points: { show: false },
            value: valor,
            ...(escalonado === undefined ? {} : { paths: escalonado }),
          }),
        ),
      ],
      hooks: {
        draw: [
          (u) => {
            this.dibujarCortes(u, datos.cortes ?? []);
            this.dibujarMarca(u);
          },
        ],
      },
    };
    const columnas: uPlot.AlignedData = [
      datos.horas.map((h) => h / 1000),
      ...datos.series.map((s) => [...s.valores]),
    ];
    this.grafico = new uPlot(opciones, columnas, this.contenedor);
  }

  /** Marca una hora con una línea vertical, o ninguna con null. */
  marcarHora(hora: Date | null): void {
    const marca = hora === null ? null : hora.getTime() / 1000;
    if (marca === this.marca) return;
    this.marca = marca;
    this.grafico?.redraw(false, false);
  }

  /** Línea punteada y rótulo donde empieza cada tramo del aviso de confianza. */
  private dibujarCortes(u: uPlot, cortes: NonNullable<DatosGrafico['cortes']>): void {
    const { min, max } = u.scales['x'] ?? {};
    if (min === undefined || max === undefined) return;
    const { ctx, bbox } = u;
    const escala = devicePixelRatio;
    ctx.save();
    ctx.strokeStyle = CORTE;
    ctx.fillStyle = CORTE;
    ctx.lineWidth = escala;
    ctx.setLineDash([3 * escala, 3 * escala]);
    ctx.font = `${String(10 * escala)}px system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    for (const corte of cortes) {
      const s = corte.hora / 1000;
      if (s < min || s > max) continue;
      const x = Math.round(u.valToPos(s, 'x', true));
      ctx.beginPath();
      ctx.moveTo(x, bbox.top);
      ctx.lineTo(x, bbox.top + bbox.height);
      ctx.stroke();
      ctx.fillText(corte.rotulo, x + 3 * escala, bbox.top + 2 * escala);
    }
    ctx.restore();
  }

  private dibujarMarca(u: uPlot): void {
    if (this.marca === null) return;
    const { min, max } = u.scales['x'] ?? {};
    if (min === undefined || max === undefined || this.marca < min || this.marca > max) return;
    const x = Math.round(u.valToPos(this.marca, 'x', true));
    const { ctx, bbox } = u;
    ctx.save();
    ctx.strokeStyle = MARCA;
    ctx.lineWidth = 2 * devicePixelRatio;
    ctx.beginPath();
    ctx.moveTo(x, bbox.top);
    ctx.lineTo(x, bbox.top + bbox.height);
    ctx.stroke();
    ctx.restore();
  }
}
