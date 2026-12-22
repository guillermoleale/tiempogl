import { describe, expect, it } from 'vitest';
import {
  armarEje,
  buscarPaso,
  buscarPasoCercano,
  indicesConImagen,
  indiceUltimaImagen,
  pasosObservados,
  pasosPronostico,
  redondearAbajo,
} from './eje';

const d = (iso: string): Date => new Date(iso);
const t = (iso: string): number => Date.parse(iso);
const ahora = d('2026-12-22T17:46:15Z');

describe('pasosObservados', () => {
  it('cubre de 2 h antes hasta ahora cada 10 min, redondeando hacia atrás', () => {
    const pasos = pasosObservados(ahora, new Set(), 120, 10);
    expect(pasos).toHaveLength(13);
    expect(pasos[0]?.hora.toISOString()).toBe('2026-12-22T15:40:00.000Z');
    expect(pasos.at(-1)?.hora.toISOString()).toBe('2026-12-22T17:40:00.000Z');
  });

  it('marca con imagen solo las horas publicadas exactas', () => {
    const publicadas = new Set([t('2026-12-22T17:20:00Z'), t('2026-12-22T17:25:00Z'), t('2026-12-22T12:00:00Z')]);
    const conImagen = pasosObservados(ahora, publicadas, 120, 10)
      .filter((p) => p.disponible)
      .map((p) => p.hora.toISOString());
    expect(conImagen).toEqual(['2026-12-22T17:20:00.000Z']);
  });
});

describe('pasosPronostico', () => {
  it('toma solo horas de validez posteriores a ahora, en orden y sin cambiar el paso', () => {
    const horas = [d('2026-12-22T18:00Z'), d('2026-12-22T06:00Z'), d('2026-12-26T06:00Z'), d('2026-12-26T03:00Z')];
    expect(pasosPronostico(ahora, horas).map((p) => p.hora.toISOString())).toEqual([
      '2026-12-22T18:00:00.000Z',
      '2026-12-26T03:00:00.000Z',
      '2026-12-26T06:00:00.000Z',
    ]);
  });
});

describe('armarEje', () => {
  const publicadas = new Set([t('2026-12-22T16:00:00Z'), t('2026-12-22T16:10:00Z'), t('2026-12-22T17:10:00Z')]);
  const eje = armarEje(ahora, publicadas, [d('2026-12-22T18:00Z'), d('2026-12-22T19:00Z')], 120, 10);

  it('pone el corte entre lo observado y lo pronosticado', () => {
    expect(eje.indiceCorte).toBe(13);
    expect(eje.pasos[12]?.tipo).toBe('observado');
    expect(eje.pasos[13]?.tipo).toBe('pronostico');
    expect(eje.pasos).toHaveLength(15);
  });

  it('encuentra la última imagen y los cuadros de la animación', () => {
    expect(eje.pasos[indiceUltimaImagen(eje)]?.hora.toISOString()).toBe('2026-12-22T17:10:00.000Z');
    expect(indicesConImagen(eje).map((i) => eje.pasos[i]?.hora.toISOString())).toEqual([
      '2026-12-22T16:00:00.000Z',
      '2026-12-22T16:10:00.000Z',
      '2026-12-22T17:10:00.000Z',
    ]);
  });

  it('sin imágenes no hay último cuadro', () => {
    expect(indiceUltimaImagen(armarEje(ahora, new Set(), [], 120, 10))).toBe(-1);
  });

  it('ubica un paso en un eje nuevo por hora y tipo', () => {
    const despues = armarEje(d('2026-12-22T17:51:00Z'), publicadas, [d('2026-12-22T18:00Z')], 120, 10);
    const paso = eje.pasos[indiceUltimaImagen(eje)];
    if (!paso) throw new Error('falta el paso');
    expect(despues.pasos[buscarPaso(despues, paso)]?.hora.toISOString()).toBe('2026-12-22T17:10:00.000Z');
  });
});

describe('redondearAbajo', () => {
  it('redondea al múltiplo anterior en UTC', () => {
    expect(redondearAbajo(d('2026-12-22T17:59:59Z'), 10).toISOString()).toBe('2026-12-22T17:50:00.000Z');
  });
});

describe('buscarPasoCercano', () => {
  const publicadas = new Set<number>();
  const ecmwf = armarEje(ahora, publicadas, [d('2026-12-26T06:00Z'), d('2026-12-26T09:00Z')], 120, 10);
  const gfs = armarEje(ahora, publicadas, [d('2026-12-26T06:00Z'), d('2026-12-26T07:00Z'), d('2026-12-26T08:00Z')], 120, 10);

  it('con otro modelo conserva la hora si existe y, si no, va a la de pronóstico más cercana', () => {
    const nueve = ecmwf.pasos[14];
    if (!nueve) throw new Error('falta el paso');
    expect(gfs.pasos[buscarPasoCercano(gfs, nueve)]?.hora.toISOString()).toBe('2026-12-26T08:00:00.000Z');
    const seis = gfs.pasos[13];
    if (!seis) throw new Error('falta el paso');
    expect(ecmwf.pasos[buscarPasoCercano(ecmwf, seis)]?.hora.toISOString()).toBe('2026-12-26T06:00:00.000Z');
  });

  it('para lo observado no busca aproximaciones', () => {
    const observado = { tipo: 'observado', hora: d('2026-12-22T10:00Z'), disponible: true } as const;
    expect(buscarPasoCercano(ecmwf, observado)).toBe(-1);
  });
});
