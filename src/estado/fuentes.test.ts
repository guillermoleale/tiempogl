import { describe, expect, it } from 'vitest';
import type { MetadatosCorrida } from '../sources/openmeteo';
import {
  agruparProblemas,
  corridaEnCurso,
  corridaVieja,
  FUENTES,
  imagenVieja,
  ORDEN_FUENTES,
  type ProblemaFuente,
  propioViejo,
  rayosViejos,
  verificacionVieja,
} from './fuentes';

const MIN = 60_000;
const H = 60 * MIN;
const AHORA = Date.parse('2026-12-22T22:30Z');

function meta(corrida: string, completa: boolean): MetadatosCorrida {
  return {
    dominio: 'ncep_gfs013',
    horaCorrida: new Date(corrida),
    horasValidez: [],
    variables: [],
    completa,
    modificada: null,
  };
}

describe('corridaVieja', () => {
  it('es vieja si pasó más de 1,5 veces el intervalo desde que se publicó', () => {
    const publicada = new Date(AHORA - 9 * H);
    expect(corridaVieja(AHORA, publicada, 6 * H)).toBe(false);
    expect(corridaVieja(AHORA + 1, publicada, 6 * H)).toBe(true);
  });

  it('sin hora de publicación o sin intervalo no afirma nada', () => {
    expect(corridaVieja(AHORA, null, 6 * H)).toBe(false);
    expect(corridaVieja(AHORA, new Date(AHORA - 100 * H), null)).toBe(false);
  });
});

describe('rayosViejos', () => {
  it('están viejos si la última ventana terminó hace más de 1 h o si no hay ninguna', () => {
    expect(rayosViejos(AHORA, new Date(AHORA - H))).toBe(false);
    expect(rayosViejos(AHORA, new Date(AHORA - H - MIN))).toBe(true);
    expect(rayosViejos(AHORA, null)).toBe(true);
  });
});

describe('imagenVieja', () => {
  it('es vieja si la última imagen tiene más de 2 h o si no hay ninguna', () => {
    expect(imagenVieja(AHORA, new Date(AHORA - 57 * MIN))).toBe(false);
    expect(imagenVieja(AHORA, new Date(AHORA - 2 * H))).toBe(false);
    expect(imagenVieja(AHORA, new Date(AHORA - 2 * H - MIN))).toBe(true);
    expect(imagenVieja(AHORA, null)).toBe(true);
  });
});

describe('verificacionVieja', () => {
  it('está vieja si el último cálculo tiene más de 2 días', () => {
    expect(verificacionVieja(AHORA, new Date(AHORA - 48 * H))).toBe(false);
    expect(verificacionVieja(AHORA, new Date(AHORA - 48 * H - MIN))).toBe(true);
  });
});

describe('propioViejo', () => {
  it('está vieja si la última publicación tiene más de 12 h', () => {
    expect(propioViejo(AHORA, new Date(AHORA - 12 * H))).toBe(false);
    expect(propioViejo(AHORA, new Date(AHORA - 12 * H - MIN))).toBe(true);
  });
});

describe('ORDEN_FUENTES', () => {
  it('tiene cada fuente una sola vez', () => {
    expect([...ORDEN_FUENTES].sort()).toEqual(Object.keys(FUENTES).sort());
  });
});

describe('corridaEnCurso', () => {
  const mostrada = new Date('2026-12-22T12:00Z');

  it('avisa una corrida más nueva que todavía se está publicando', () => {
    expect(corridaEnCurso(mostrada, meta('2026-12-22T18:00:00Z', false))?.toISOString()).toBe('2026-12-22T18:00:00.000Z');
  });

  it('sin corrida en curso, in-progress.json es igual a latest.json: no avisa', () => {
    expect(corridaEnCurso(mostrada, meta('2026-12-22T12:00:00Z', true))).toBeNull();
    expect(corridaEnCurso(mostrada, meta('2026-12-22T18:00:00Z', true))).toBeNull();
    expect(corridaEnCurso(mostrada, null)).toBeNull();
  });
});

describe('agruparProblemas', () => {
  it('agrupa por fuente en orden fijo, con las partes caídas primero y sin repetir', () => {
    const problemas: ProblemaFuente[] = [
      { fuente: 'api', estado: 'vieja', parte: 'ICON global', detalle: 'corrida vieja' },
      { fuente: 'gibs', estado: 'caida', parte: 'horas publicadas', detalle: 'no respondió en 15 s' },
      { fuente: 'api', estado: 'caida', parte: 'ECMWF IFS', detalle: 'no se pudo conectar' },
      { fuente: 'api', estado: 'caida', parte: 'ECMWF IFS', detalle: 'no se pudo conectar' },
    ];
    const grupos = agruparProblemas(problemas);
    expect(grupos.map((g) => [g.fuente, g.estado, g.problemas.length])).toEqual([
      ['gibs', 'caida', 1],
      ['api', 'caida', 2],
    ]);
    expect(grupos[1]?.problemas.map((p) => p.parte)).toEqual(['ECMWF IFS', 'ICON global']);
  });

  it('una fuente solo con datos viejos queda como vieja', () => {
    expect(agruparProblemas([{ fuente: 's3', estado: 'vieja', parte: 'ECMWF IFS', detalle: 'x' }])[0]?.estado).toBe('vieja');
  });
});
