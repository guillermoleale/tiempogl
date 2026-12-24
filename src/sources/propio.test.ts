import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerModeloPropio, urlPropio } from './propio';

function ejemplo(): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL('./propio.ejemplo.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
}

describe('leerModeloPropio', () => {
  it('lee la copia del archivo publicado el 24/12/2026', () => {
    const m = leerModeloPropio(ejemplo());
    expect(m.publicado.toISOString()).toBe('2026-12-24T16:40:36.000Z');
    expect(m.estacion.oaci).toBe('SAAR');
    expect(m.variable).toBe('wind_speed_10m');
    expect(m.unidades).toBe('km/h');
    expect(m.ajuste.vigente).toBe(true);
    expect(m.ajuste.entrenamiento).toEqual({ desde: '2026-09-25', hasta: '2026-12-23', dias: 90, estaciones: 7 });
    expect(m.ajuste.dias.map((d) => d.dia)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const [uno] = m.ajuste.dias;
    expect(uno?.metodo).toBe('regresion');
    expect(uno?.pesos?.get('icon_global')).toBeCloseTo(0.39458);
    expect(uno?.compuerta).toMatchObject({ pasa: true, meses: 30, ganados: 30, desde: '2024-06', hasta: '2026-11' });
    expect(m.corridas).toHaveLength(9);
    expect(m.sinCorrida).toEqual([]);
    expect(m.horas).toHaveLength(12);
    const [primera] = m.horas;
    expect(primera?.hora.toISOString()).toBe('2026-12-24T16:00:00.000Z');
    expect(primera?.dia).toBe(1);
    expect(primera?.entradas).toHaveLength(9);
  });

  it('un día que no pasa la compuerta llega sin pesos', () => {
    const datos = ejemplo();
    const dias = (datos['ajuste'] as { dias: Record<string, unknown>[] }).dias;
    Object.assign(dias[3] ?? {}, { pasa: false, pesos: null, constante: null, motivo: 'no le gana al mejor modelo solo en todos los meses' });
    const m = leerModeloPropio(datos);
    expect(m.ajuste.dias[3]).toMatchObject({ dia: 4, pasa: false, pesos: null, constante: null });
  });

  it('rechaza otra versión y fechas mal escritas', () => {
    expect(() => leerModeloPropio({ ...ejemplo(), version: 2 })).toThrow('versión');
    const datos = ejemplo();
    (datos['ajuste'] as { entrenamiento: Record<string, unknown> }).entrenamiento['desde'] = '25/09/2026';
    expect(() => leerModeloPropio(datos)).toThrow('entrenamiento.desde');
  });

  it('pide el archivo al host de los trabajos', () => {
    expect(urlPropio()).toMatch(/\/propio\/rosario\.json$/);
  });
});
