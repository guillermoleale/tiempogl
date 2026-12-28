import { describe, expect, it } from 'vitest';
import { estadoBotonReproducir, gradientePista } from './control';
import type { Eje } from './eje';

describe('estadoBotonReproducir', () => {
  const observado = { tipo: 'observado', hora: new Date('2026-12-22T17:00:00Z'), disponible: true } as const;
  const pronostico = { tipo: 'pronostico', hora: new Date('2026-12-22T18:00:00Z') } as const;

  it('en lo observado reproduce lo observado, como siempre', () => {
    expect(estadoBotonReproducir(observado, false, false)).toEqual({
      rotulo: 'Reproducir lo observado',
      habilitado: true,
    });
  });

  it('en una hora de pronóstico reproduce las próximas 6 h', () => {
    expect(estadoBotonReproducir(pronostico, true, false)).toEqual({
      rotulo: 'Reproducir las próximas 6 h',
      habilitado: true,
    });
  });

  it('sin 2 horas para animar, queda deshabilitado y dice por qué', () => {
    expect(estadoBotonReproducir(pronostico, false, false)).toEqual({
      rotulo: 'No hay horas para animar en las próximas 6 h',
      habilitado: false,
    });
  });

  it('mientras reproduce, pausa', () => {
    expect(estadoBotonReproducir(pronostico, true, true)).toEqual({ rotulo: 'Pausar', habilitado: true });
    expect(estadoBotonReproducir(observado, false, true)).toEqual({ rotulo: 'Pausar', habilitado: true });
  });
});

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
