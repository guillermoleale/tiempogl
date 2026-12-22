import { describe, expect, it } from 'vitest';
import { gradientePista } from './control';
import type { Eje } from './eje';

describe('gradientePista', () => {
  it('distingue observado con imagen, sin imagen y pronóstico', () => {
    const eje: Eje = {
      indiceCorte: 2,
      pasos: [
        { tipo: 'observado', hora: new Date('2026-12-22T17:00:00Z'), disponible: true },
        { tipo: 'observado', hora: new Date('2026-12-22T17:10:00Z'), disponible: false },
        { tipo: 'pronostico', hora: new Date('2026-12-22T18:00:00Z') },
        { tipo: 'pronostico', hora: new Date('2026-12-22T19:00:00Z') },
      ],
    };
    expect(gradientePista(eje)).toBe(
      'linear-gradient(to right, #2b6cb0 0.000% 25.000%, #c3c8cf 25.000% 50.000%, #dd8a2e 50.000% 75.000%, #dd8a2e 75.000% 100.000%)',
    );
  });
});
