// Aviso de confianza según el horizonte. Es una regla del sitio, con cortes
// fijos, y no una medida del acierto de cada modelo. Lógica pura, sin DOM.

import { HORIZONTE_CORTO_H, HORIZONTE_MEDIO_H } from '../config';
import type { Eje } from './eje';

const HORA_MS = 3_600_000;

export type Tramo = 'corto' | 'medio' | 'largo';

/** Tramo de una hora contada desde ahora: hasta 48 h, de 2 a 5 días o más de 5 días. */
export function tramoHorizonte(ahora: number, hora: number): Tramo {
  const horas = (hora - ahora) / HORA_MS;
  if (horas <= HORIZONTE_CORTO_H) return 'corto';
  if (horas <= HORIZONTE_MEDIO_H) return 'medio';
  return 'largo';
}

/** Primer instante de cada tramo después del corto: ahora + 48 h y ahora + 5 días. */
export function cortesHorizonte(ahora: number): { readonly hora: number; readonly tramo: Tramo }[] {
  return [
    { hora: ahora + HORIZONTE_CORTO_H * HORA_MS, tramo: 'medio' },
    { hora: ahora + HORIZONTE_MEDIO_H * HORA_MS, tramo: 'largo' },
  ];
}

/** Rótulo corto de cada tramo, para la tabla y la línea de tiempo. */
export const ROTULO_TRAMO: Readonly<Record<Tramo, string>> = {
  corto: 'Hasta 48 h',
  medio: 'De 2 a 5 días',
  largo: 'Más de 5 días',
};

/** Rótulo de la marca donde empieza cada tramo. */
export const MARCA_TRAMO: Readonly<Record<Exclude<Tramo, 'corto'>, string>> = {
  medio: '48 h',
  largo: '5 días',
};

/** Aviso de cada tramo, sin cifras de acierto. */
export const AVISO_TRAMO: Readonly<Record<Tramo, string>> = {
  corto: 'Hasta 48 h: el tramo más confiable, aunque la hora y el lugar exactos de una tormenta pueden fallar.',
  medio: 'De 2 a 5 días: sirve para ver tendencias; el detalle por hora y por lugar es menos confiable.',
  largo: 'Más de 5 días: solo tendencias generales; el detalle por hora y por lugar no es confiable.',
};

/** Aclaración de dónde salen los cortes. */
export const ORIGEN_AVISO =
  'Los avisos de horizonte son una regla de este sitio, con cortes fijos en 48 h y 5 días. No miden el acierto de cada modelo.';

export interface MarcaHorizonte {
  readonly indice: number;
  readonly tramo: Exclude<Tramo, 'corto'>;
}

/** Índice del primer paso de pronóstico de cada tramo, si el eje llega hasta ahí. */
export function marcasHorizonte(eje: Eje, ahora: number): MarcaHorizonte[] {
  const marcas: MarcaHorizonte[] = [];
  for (const tramo of ['medio', 'largo'] as const) {
    const indice = eje.pasos.findIndex(
      (p) => p.tipo === 'pronostico' && tramoHorizonte(ahora, p.hora.getTime()) === tramo,
    );
    if (indice >= 0) marcas.push({ indice, tramo });
  }
  return marcas;
}
