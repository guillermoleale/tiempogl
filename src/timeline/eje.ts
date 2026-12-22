// Eje de tiempo único: tramo observado en pasos fijos hasta «ahora» y, después,
// las horas de validez del modelo. Lógica pura, sin DOM. Todo en UTC.

export interface PasoObservado {
  readonly tipo: 'observado';
  readonly hora: Date;
  /** Hay imagen de satélite publicada para esta hora exacta. */
  readonly disponible: boolean;
}

export interface PasoPronostico {
  readonly tipo: 'pronostico';
  readonly hora: Date;
}

export type Paso = PasoObservado | PasoPronostico;

export interface Eje {
  readonly pasos: readonly Paso[];
  /** Índice del primer paso de pronóstico: el corte en «ahora». Igual a la cantidad de pasos observados. */
  readonly indiceCorte: number;
}

/** Redondea hacia atrás al múltiplo de `pasoMin` minutos (en UTC). */
export function redondearAbajo(hora: Date, pasoMin: number): Date {
  const paso = pasoMin * 60_000;
  return new Date(Math.floor(hora.getTime() / paso) * paso);
}

/** Pasos observados desde `ventanaMin` antes de ahora hasta ahora, cada `pasoMin`. */
export function pasosObservados(
  ahora: Date,
  publicadas: ReadonlySet<number>,
  ventanaMin: number,
  pasoMin: number,
): PasoObservado[] {
  const fin = redondearAbajo(ahora, pasoMin).getTime();
  const pasos: PasoObservado[] = [];
  for (let t = fin - ventanaMin * 60_000; t <= fin; t += pasoMin * 60_000) {
    pasos.push({ tipo: 'observado', hora: new Date(t), disponible: publicadas.has(t) });
  }
  return pasos;
}

/** Horas de validez posteriores a ahora, tal como las publica el modelo. */
export function pasosPronostico(ahora: Date, horasValidez: readonly Date[]): PasoPronostico[] {
  return horasValidez
    .filter((h) => h.getTime() > ahora.getTime())
    .sort((a, b) => a.getTime() - b.getTime())
    .map((hora) => ({ tipo: 'pronostico', hora }));
}

export function armarEje(
  ahora: Date,
  publicadas: ReadonlySet<number>,
  horasValidez: readonly Date[],
  ventanaMin: number,
  pasoMin: number,
): Eje {
  const observados = pasosObservados(ahora, publicadas, ventanaMin, pasoMin);
  return { pasos: [...observados, ...pasosPronostico(ahora, horasValidez)], indiceCorte: observados.length };
}

/** Índice del último paso observado con imagen, o -1 si no hay ninguno. */
export function indiceUltimaImagen(eje: Eje): number {
  for (let i = eje.indiceCorte - 1; i >= 0; i--) {
    const paso = eje.pasos[i];
    if (paso?.tipo === 'observado' && paso.disponible) return i;
  }
  return -1;
}

/** Índices de los pasos observados con imagen: los cuadros de la animación. */
export function indicesConImagen(eje: Eje): number[] {
  const indices: number[] = [];
  eje.pasos.forEach((paso, i) => {
    if (paso.tipo === 'observado' && paso.disponible) indices.push(i);
  });
  return indices;
}

/** Busca en un eje nuevo el paso con la misma hora y tipo; si no está, devuelve -1. */
export function buscarPaso(eje: Eje, paso: Paso): number {
  return eje.pasos.findIndex((p) => p.tipo === paso.tipo && p.hora.getTime() === paso.hora.getTime());
}

/**
 * Como `buscarPaso`, pero si una hora de pronóstico no está en el eje nuevo
 * (otro modelo con otros pasos) devuelve la de pronóstico más cercana.
 */
export function buscarPasoCercano(eje: Eje, paso: Paso): number {
  const exacto = buscarPaso(eje, paso);
  if (exacto >= 0 || paso.tipo !== 'pronostico') return exacto;
  let mejor = -1;
  let distancia = Infinity;
  eje.pasos.forEach((p, i) => {
    if (p.tipo !== 'pronostico') return;
    const d = Math.abs(p.hora.getTime() - paso.hora.getTime());
    if (d < distancia) {
      distancia = d;
      mejor = i;
    }
  });
  return mejor;
}
