import { describe, expect, it } from 'vitest';
import { estadoBotonesReproducir, gradientePista } from './control';
import type { Eje } from './eje';

describe('estadoBotonesReproducir', () => {
  const observado = { tipo: 'observado', hora: new Date('2026-12-22T17:00:00Z'), disponible: true } as const;
  const pronostico = { tipo: 'pronostico', hora: new Date('2026-12-22T18:00:00Z') } as const;
  const reproducirObservado = { icono: '▶', texto: 'Observado', rotulo: 'Reproducir lo observado', habilitado: true };
  const reproducirPronostico = {
    icono: '▶',
    texto: 'Próximas 6 h',
    rotulo: 'Reproducir las próximas 6 h',
    habilitado: true,
  };
  const sinHoras = {
    icono: '▶',
    texto: 'Próximas 6 h',
    rotulo: 'No hay horas para animar en las próximas 6 h',
    habilitado: false,
  };
  const pausar = { icono: '❚❚', texto: 'Pausar', rotulo: 'Pausar', habilitado: true };

  it('en una hora de pronóstico, cada botón dice a la vista qué reproduce', () => {
    expect(estadoBotonesReproducir(pronostico, true, true, null)).toEqual({
      observado: reproducirObservado,
      pronostico: reproducirPronostico,
    });
  });

  it('en lo observado, «Próximas 6 h» queda habilitado si el eje tiene horas de pronóstico', () => {
    expect(estadoBotonesReproducir(observado, false, true, null)).toEqual({
      observado: reproducirObservado,
      pronostico: reproducirPronostico,
    });
    expect(estadoBotonesReproducir(observado, false, false, null).pronostico).toEqual(sinHoras);
  });

  it('sin 2 horas para animar, «Próximas 6 h» queda deshabilitado y dice por qué', () => {
    expect(estadoBotonesReproducir(pronostico, false, true, null).pronostico).toEqual(sinHoras);
  });

  it('el botón de la animación que corre dice «Pausar» y el otro sigue habilitado', () => {
    expect(estadoBotonesReproducir(pronostico, true, true, 'pronostico')).toEqual({
      observado: reproducirObservado,
      pronostico: pausar,
    });
    expect(estadoBotonesReproducir(observado, false, true, 'observado')).toEqual({
      observado: pausar,
      pronostico: reproducirPronostico,
    });
  });

  it('el nombre accesible contiene el texto a la vista', () => {
    for (const paso of [observado, pronostico]) {
      for (const animando of [null, 'observado', 'pronostico'] as const) {
        for (const animable of [true, false]) {
          const estado = estadoBotonesReproducir(paso, animable, true, animando);
          for (const b of [estado.observado, estado.pronostico]) {
            expect(b.rotulo.toLowerCase()).toContain(b.texto.toLowerCase());
          }
        }
      }
    }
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
