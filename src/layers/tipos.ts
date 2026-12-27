import type { VariablePanel, VariablePronostico } from '../config';
import type { ProductoGibs } from '../sources/gibs';
import type { EscalaOm } from './om';

/** Definición de una capa de satélite observada. */
export interface CapaSatelite {
  readonly id: string;
  /** Nombre corto para el selector. */
  readonly nombre: string;
  /** Descripción del producto para el encabezado. */
  readonly descripcion: string;
  /** Quién produce y quién distribuye la imagen. */
  readonly fuente: string;
  readonly producto: ProductoGibs;
  readonly opacidad: number;
  /** Escala de colores publicada por GIBS, o null si la capa no tiene escala de valores. */
  readonly escalaGibs: string | null;
  /** Título de la leyenda, o null si no hay escala. */
  readonly tituloLeyenda: string | null;
  /** Unidades de la escala, o null si no hay. */
  readonly unidades: string | null;
  /** Texto que reemplaza a la leyenda cuando no hay escala. */
  readonly notaLeyenda: string | null;
}

/** Capa de rayos observados: un punto por rayo, encima del satélite. */
export interface CapaRayos {
  readonly id: string;
  /** Nombre corto para el selector. */
  readonly nombre: string;
  /** Descripción del producto para el encabezado. */
  readonly descripcion: string;
  /** Quién produce el dato y quién lo arma para el sitio. */
  readonly fuente: string;
  /** Color del punto y de su borde. */
  readonly color: string;
  readonly borde: string;
  /** Radio del punto en píxeles. */
  readonly radio: number;
  /** Texto de la leyenda. */
  readonly leyenda: string;
}

/**
 * Definición de una capa de pronóstico de Open-Meteo. Sin parámetro, es una capa
 * del selector del mapa; `CapaPanel` incluye además la probabilidad de lluvia.
 */
export interface CapaPronostico<V extends VariablePanel = VariablePronostico> {
  readonly id: string;
  /** Nombre para el selector y el encabezado. */
  readonly nombre: string;
  readonly variable: V;
  /** Unidad de los datos y de la escala de colores, tal como la usa la librería. */
  readonly unidadesDatos: string;
  /** Unidad en la que se muestran los rótulos de la leyenda. */
  readonly unidades: string;
  /**
   * Pasa un valor a la unidad mostrada, para rótulos y números del panel.
   * Nunca cambia los datos ni los colores de la capa.
   */
  readonly aUnidadMostrada: (valor: number) => number;
  /** Decimales con que se muestran los valores, ya en la unidad mostrada. */
  readonly decimales: number;
  /** Cortes de la escala que llevan rótulo en la leyenda, en unidades de los datos. */
  readonly rotulos: readonly number[];
  /** Escala con la que se dibuja la capa. */
  readonly escala: EscalaOm;
  /** Aclaración bajo la leyenda, si hace falta. */
  readonly notaLeyenda: string | null;
  /**
   * Variables de los archivos de Open-Meteo de las que la librería calcula esta
   * capa, cuando los archivos no la traen. El viento sale de sus componentes u y v.
   */
  readonly calculadaCon?: readonly string[];
}

/** Capa de cualquier variable del panel, incluida la probabilidad de lluvia. */
export type CapaPanel = CapaPronostico<VariablePanel>;
