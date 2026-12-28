import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerModeloPropio, urlPropio } from './propio';

function ejemplo(): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL('./propio.ejemplo.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
}

/**
 * El mismo archivo con el ajuste de la versión 2: el que dio el ajuste semanal nuevo el 28/12/2026,
 * corrido sin subirlo, con los meses cerrados hasta noviembre. Las horas son las del archivo del 24/12.
 */
function ejemploV2(): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL('./propio.ejemplo-v2.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
}

describe('leerModeloPropio', () => {
  it('lee la copia del archivo publicado el 24/12/2026', () => {
    const m = leerModeloPropio(ejemplo());
    expect(m.publicado.toISOString()).toBe('2026-12-24T16:40:36.000Z');
    expect(m.estacion.oaci).toBe('SAAR');
    expect(m.variable).toBe('wind_speed_10m');
    expect(m.unidades).toBe('km/h');
    expect(m.ajuste.vigente).toBe(true);
    expect(m.ajuste.version).toBe(1);
    expect(m.ajuste.entrenamiento).toEqual({ desde: '2026-09-25', hasta: '2026-12-23', dias: 90, estaciones: 7 });
    expect(m.ajuste.dias.map((d) => d.dia)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const [uno] = m.ajuste.dias;
    expect(uno?.metodo).toBe('regresion');
    // En la versión 1, la constante y los pesos son los mismos en las 24 horas.
    expect(uno?.pesos?.get('icon_global')).toHaveLength(24);
    expect(new Set(uno?.pesos?.get('icon_global')).size).toBe(1);
    expect(uno?.pesos?.get('icon_global')?.[0]).toBeCloseTo(0.39458);
    expect(new Set(uno?.constante).size).toBe(1);
    expect(uno?.compuerta).toMatchObject({ pasa: true, meses: 30, ganados: 30, desde: '2024-06', hasta: '2026-11', bordes: [] });
    expect(m.corridas).toHaveLength(9);
    expect(m.sinCorrida).toEqual([]);
    expect(m.horas).toHaveLength(12);
    const [primera] = m.horas;
    expect(primera?.hora.toISOString()).toBe('2026-12-24T16:00:00.000Z');
    expect(primera?.dia).toBe(1);
    expect(primera?.entradas).toHaveLength(9);
  });

  it('lee el ajuste de la versión 2: métodos por hora y la compuerta en los dos bordes', () => {
    const m = leerModeloPropio(ejemploV2());
    expect(m.ajuste.version).toBe(2);
    expect(m.ajuste.entrenamiento.estaciones).toBe(1);
    expect(m.ajuste.dias.filter((d) => d.pasa).map((d) => [d.dia, d.metodo])).toEqual([
      [3, 'regresion_hora'],
      [4, 'ocf'],
      [5, 'ocf'],
      [6, 'regresion_hora'],
      [7, 'sesgo_hora'],
    ]);
    const [uno, , , cuatro] = m.ajuste.dias;
    expect(uno).toMatchObject({ dia: 1, metodo: 'regresion', pasa: false, constante: null, pesos: null });
    expect(uno?.compuerta.bordes.map((b) => [b.borde, b.ganados, b.meses])).toEqual([
      ['cercano', 24, 30],
      ['lejano', 28, 30],
    ]);
    expect(uno?.compuerta.ganados).toBe(24);
    // `ocf`: la constante y los pesos cambian con la hora UTC.
    expect(cuatro?.constante).toHaveLength(24);
    expect(new Set(cuatro?.constante).size).toBeGreaterThan(1);
    expect(new Set(cuatro?.pesos?.get('icon_global')).size).toBeGreaterThan(1);
    expect(cuatro?.compuerta).toMatchObject({ pasa: true, meses: 30, ganados: 30 });
  });

  it('en la versión 2, la constante y cada peso traen un valor por hora', () => {
    const datos = ejemploV2();
    const dias = (datos['ajuste'] as { dias: Record<string, unknown>[] }).dias;
    Object.assign(dias[3] ?? {}, { constante: new Array(23).fill(0) });
    expect(() => leerModeloPropio(datos)).toThrow('un valor por hora');
    const otra = ejemploV2();
    (otra['ajuste'] as Record<string, unknown>)['version'] = 3;
    expect(() => leerModeloPropio(otra)).toThrow('versión');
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
