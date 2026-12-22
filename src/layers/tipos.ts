import type { ProductoGibs } from '../sources/gibs';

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
