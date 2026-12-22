import { describe, expect, it } from 'vitest';
import { parsearMetadatos } from './openmeteo';

describe('parsearMetadatos', () => {
  it('lee la hora de corrida y las horas de validez en UTC', () => {
    const meta = parsearMetadatos('ecmwf_ifs', {
      completed: true,
      reference_time: '2026-12-22T06:00:00Z',
      valid_times: ['2026-12-22T06:00Z', '2026-12-22T07:00Z', '2026-12-26T03:00Z'],
      variables: ['precipitation'],
    });
    expect(meta.horaCorrida.toISOString()).toBe('2026-12-22T06:00:00.000Z');
    expect(meta.horasValidez.map((h) => h.toISOString())).toEqual([
      '2026-12-22T06:00:00.000Z',
      '2026-12-22T07:00:00.000Z',
      '2026-12-26T03:00:00.000Z',
    ]);
    expect(meta.completa).toBe(true);
  });

  it('falla si faltan los campos que alimentan la línea de tiempo', () => {
    expect(() => parsearMetadatos('ecmwf_ifs', { completed: true })).toThrow('reference_time');
  });

  it('falla con una fecha que no se puede leer', () => {
    expect(() => parsearMetadatos('ecmwf_ifs', { reference_time: 'ayer', valid_times: [] })).toThrow('ayer');
  });
});
