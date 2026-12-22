import { describe, expect, it } from 'vitest';
import { formatearDiaHora, formatearDistancia, formatearHora, formatearHoraUtc } from './formato';

describe('formato de horas', () => {
  const hora = new Date('2026-12-22T17:20:00Z');

  it('muestra la hora de Argentina (UTC-3)', () => {
    expect(formatearHora(hora)).toBe('14:20');
  });

  it('cambia de día según la hora local, no la UTC', () => {
    expect(formatearDiaHora(new Date('2026-12-23T02:00:00Z'))).toMatch(/22, 23:00$/);
  });

  it('muestra la hora UTC con su rótulo', () => {
    expect(formatearHoraUtc(hora)).toBe('17:20 UTC');
  });

  it('expresa la distancia en minutos y horas', () => {
    expect(formatearDistancia(new Date('2026-12-22T17:46:00Z'), hora)).toBe('hace 26 min');
    expect(formatearDistancia(new Date('2026-12-22T19:25:00Z'), hora)).toBe('hace 2 h 5 min');
    expect(formatearDistancia(hora, new Date('2026-12-22T20:20:00Z'))).toBe('en 3 h');
  });
});
