import { describe, expect, it } from 'vitest';
import { parsearCorridaApi, parsearSeriePunto, redondearComoApi, urlCorridaApi, urlSeriePunto } from './puntual';

describe('parsearCorridaApi', () => {
  it('lee la corrida y el fin de la corrida, en segundos UTC', () => {
    const corrida = parsearCorridaApi('ecmwf_ifs', {
      last_run_initialisation_time: 1797919200,
      data_end_time: 1798441200,
      temporal_resolution_seconds: 3600,
    });
    expect(corrida.dominio).toBe('ecmwf_ifs');
    expect(corrida.horaCorrida.toISOString()).toBe('2026-12-22T06:00:00.000Z');
    expect(corrida.finCorrida.toISOString()).toBe('2026-12-28T07:00:00.000Z');
    expect(corrida.disponible).toBeNull();
    expect(corrida.intervaloMs).toBeNull();
  });

  it('lee cuándo quedó disponible la corrida y cada cuánto se espera una nueva', () => {
    const corrida = parsearCorridaApi('ecmwf_ifs025_ensemble', {
      last_run_initialisation_time: 1797919200,
      data_end_time: 1798441200,
      last_run_availability_time: 1797952020,
      update_interval_seconds: 21600,
    });
    expect(corrida.disponible?.toISOString()).toBe('2026-12-22T15:07:00.000Z');
    expect(corrida.intervaloMs).toBe(6 * 3_600_000);
  });

  it('falla si falta un campo', () => {
    expect(() => parsearCorridaApi('ecmwf_ifs', { data_end_time: 1798441200 })).toThrow('last_run_initialisation_time');
  });

  it('pide el meta.json del modelo', () => {
    expect(urlCorridaApi('ncep_gfs025')).toMatch(/\/data\/ncep_gfs025\/static\/meta\.json$/);
  });
});

describe('urlSeriePunto', () => {
  it('pide un solo modelo, la celda más cercana sin corregir por altura y las unidades de las capas', () => {
    const url = new URL(urlSeriePunto('ncep_gfs025', -32.95, -60.65, ['cape', 'wind_gusts_10m']));
    const p = url.searchParams;
    expect(p.get('latitude')).toBe('-32.95');
    expect(p.get('longitude')).toBe('-60.65');
    expect(p.get('models')).toBe('ncep_gfs025');
    expect(p.get('hourly')).toBe('cape,wind_gusts_10m');
    expect(p.get('elevation')).toBe('nan');
    expect(p.get('cell_selection')).toBe('nearest');
    expect(p.get('wind_speed_unit')).toBe('ms');
    expect(p.get('timeformat')).toBe('unixtime');
    expect(p.get('timezone')).toBe('GMT');
  });
});

describe('parsearSeriePunto', () => {
  const json = {
    latitude: -32.934975,
    longitude: -60.661774,
    hourly: { time: [1798416000, 1798419600], temperature_2m: [25.2, null], cape: [2770, 2580] },
  };

  it('lee la celda, las horas en milisegundos y los valores, con null donde no hay dato', () => {
    const serie = parsearSeriePunto('ecmwf_ifs', ['temperature_2m', 'cape'], json);
    expect(serie.lat).toBe(-32.934975);
    expect(serie.lon).toBe(-60.661774);
    expect(serie.horas).toEqual([1798416000_000, 1798419600_000]);
    expect(serie.valores.temperature_2m).toEqual([25.2, null]);
    expect(serie.valores.cape).toEqual([2770, 2580]);
  });

  it('falla si falta una variable pedida', () => {
    expect(() => parsearSeriePunto('ecmwf_ifs', ['precipitation'], json)).toThrow('precipitation');
  });
});

describe('redondearComoApi', () => {
  it('da la misma cifra que la API en los casos medidos', () => {
    // 20,05 guardado en float32 es 20,049999237: la API da 20,1.
    expect(redondearComoApi(20.049999237060547, 1)).toBe(20.1);
    expect(redondearComoApi(25.200000762939453, 1)).toBe(25.2);
    expect(redondearComoApi(2769.989990234375, 0)).toBe(2770);
    // Lluvia de un paso de 3 h dividida por 3.
    expect(redondearComoApi(6.5 / 3, 1)).toBe(2.2);
  });

  it('redondea las mitades lejos del cero', () => {
    expect(redondearComoApi(-0.25, 1)).toBe(-0.3);
    expect(redondearComoApi(0.25, 1)).toBe(0.3);
  });
});
