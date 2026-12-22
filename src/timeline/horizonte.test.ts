import { describe, expect, it } from 'vitest';
import type { Eje } from './eje';
import { cortesHorizonte, marcasHorizonte, tramoHorizonte } from './horizonte';

const H = 3_600_000;
const AHORA = Date.parse('2026-12-22T22:30Z');

describe('tramoHorizonte', () => {
  it('hasta 48 h, de 2 a 5 días y más de 5 días, contados desde ahora', () => {
    expect(tramoHorizonte(AHORA, AHORA - H)).toBe('corto');
    expect(tramoHorizonte(AHORA, AHORA + 48 * H)).toBe('corto');
    expect(tramoHorizonte(AHORA, AHORA + 48 * H + 1)).toBe('medio');
    expect(tramoHorizonte(AHORA, AHORA + 120 * H)).toBe('medio');
    expect(tramoHorizonte(AHORA, AHORA + 120 * H + 1)).toBe('largo');
  });

  it('los cortes son ahora + 48 h y ahora + 5 días', () => {
    expect(cortesHorizonte(AHORA)).toEqual([
      { hora: AHORA + 48 * H, tramo: 'medio' },
      { hora: AHORA + 120 * H, tramo: 'largo' },
    ]);
  });
});

describe('marcasHorizonte', () => {
  const observados = [0, 1].map((i) => ({ tipo: 'observado' as const, hora: new Date(AHORA - i * H), disponible: true }));

  it('marca el primer paso de pronóstico de cada tramo', () => {
    const pronostico = [1, 47, 49, 100, 123, 126].map((h) => ({ tipo: 'pronostico' as const, hora: new Date(AHORA + h * H) }));
    const eje: Eje = { pasos: [...observados, ...pronostico], indiceCorte: 2 };
    expect(marcasHorizonte(eje, AHORA)).toEqual([
      { indice: 4, tramo: 'medio' },
      { indice: 6, tramo: 'largo' },
    ]);
  });

  it('sin pasos más allá de un corte, no hay marca', () => {
    const pronostico = [1, 47].map((h) => ({ tipo: 'pronostico' as const, hora: new Date(AHORA + h * H) }));
    expect(marcasHorizonte({ pasos: [...observados, ...pronostico], indiceCorte: 2 }, AHORA)).toEqual([]);
  });
});
