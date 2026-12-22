import { describe, expect, it } from 'vitest';
import { leerUrlArchivo, parsearMetadatos, urlArchivo } from './openmeteo';

describe('parsearMetadatos', () => {
  it('lee la hora de corrida, las horas de validez en UTC y las variables', () => {
    const meta = parsearMetadatos('ecmwf_ifs', {
      completed: true,
      reference_time: '2026-12-22T06:00:00Z',
      valid_times: ['2026-12-22T06:00Z', '2026-12-22T07:00Z', '2026-12-26T03:00Z'],
      variables: ['precipitation', 'cape'],
    });
    expect(meta.dominio).toBe('ecmwf_ifs');
    expect(meta.horaCorrida.toISOString()).toBe('2026-12-22T06:00:00.000Z');
    expect(meta.horasValidez.map((h) => h.toISOString())).toEqual([
      '2026-12-22T06:00:00.000Z',
      '2026-12-22T07:00:00.000Z',
      '2026-12-26T03:00:00.000Z',
    ]);
    expect(meta.variables).toEqual(['precipitation', 'cape']);
    expect(meta.completa).toBe(true);
    expect(meta.modificada).toBeNull();
  });

  it('lee cuándo se escribió el archivo, para saber si la corrida quedó vieja', () => {
    const meta = parsearMetadatos('ncep_gfs013', {
      completed: false,
      reference_time: '2026-12-22T18:00:00Z',
      valid_times: ['2026-12-22T18:00Z'],
      last_modified_time: '2026-12-22T22:25:44Z',
    });
    expect(meta.completa).toBe(false);
    expect(meta.modificada?.toISOString()).toBe('2026-12-22T22:25:44.000Z');
  });

  it('falla si faltan los campos que alimentan la línea de tiempo', () => {
    expect(() => parsearMetadatos('ecmwf_ifs', { completed: true })).toThrow('reference_time');
  });

  it('falla con una fecha que no se puede leer', () => {
    expect(() => parsearMetadatos('ecmwf_ifs', { reference_time: 'ayer', valid_times: [] })).toThrow('ayer');
  });
});

describe('archivo de una corrida', () => {
  const corrida = new Date('2026-12-22T12:00:00Z');
  const validez = new Date('2026-12-27T03:00:00Z');

  it('arma la ruta con la corrida y la hora de validez, como la publica Open-Meteo', () => {
    expect(urlArchivo('ncep_gfs025', corrida, validez)).toBe(
      'https://openmeteo.s3.amazonaws.com/data_spatial/ncep_gfs025/2026/12/22/1200Z/2026-12-27T0300.om',
    );
  });

  it('lee dominio, corrida y validez de la URL, también con consulta detrás', () => {
    const leido = leerUrlArchivo(`${urlArchivo('ecmwf_ifs', corrida, validez)}?variable=cape`);
    expect(leido?.dominio).toBe('ecmwf_ifs');
    expect(leido?.horaCorrida.toISOString()).toBe('2026-12-22T12:00:00.000Z');
    expect(leido?.horaValidez.toISOString()).toBe('2026-12-27T03:00:00.000Z');
  });

  it('no reconoce latest.json como archivo de corrida', () => {
    expect(leerUrlArchivo('https://openmeteo.s3.amazonaws.com/data_spatial/ecmwf_ifs/latest.json')).toBeNull();
  });
});
