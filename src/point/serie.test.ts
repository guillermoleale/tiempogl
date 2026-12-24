import { describe, expect, it } from 'vitest';
import { MODELOS_PANEL } from '../config';
import { pronosticoRafagas } from '../layers/pronostico-rafagas';
import { pronosticoTemperatura } from '../layers/pronostico-temperatura';
import type { CorridaApi, SeriePunto } from '../sources/puntual';
import {
  comienzoDeHora,
  dominioDelPanel,
  dominiosDeVariable,
  formatearCoordenadas,
  formatearValor,
  horasDeLaTabla,
  redondearCoordenada,
  ultimaHoraDeLaCorrida,
  valoresDeLaCorrida,
  variablesPorDominio,
} from './serie';

const H = 3_600_000;
const t = (iso: string): number => Date.parse(iso);

describe('dominios del panel', () => {
  it('cada variable sale del mismo dominio que en el mapa, más ICON', () => {
    expect(dominiosDeVariable(MODELOS_PANEL, 'temperature_2m').map((d) => d.id)).toEqual([
      'ecmwf_ifs',
      'ncep_gfs013',
      'dwd_icon',
    ]);
    expect(dominiosDeVariable(MODELOS_PANEL, 'cape').map((d) => d.id)).toEqual(['ecmwf_ifs', 'ncep_gfs025', 'dwd_icon']);
  });

  it('la probabilidad de lluvia sale del ensamble ECMWF, pedido a la API como ecmwf_ifs', () => {
    const [ecmwf, gfs, icon] = MODELOS_PANEL.map((m) => dominioDelPanel(m, 'precipitation_probability'));
    expect(ecmwf).toMatchObject({ id: 'ecmwf_ifs025_ensemble', modeloApi: 'ecmwf_ifs' });
    expect(gfs).toHaveProperty('motivo');
    expect(icon).toHaveProperty('motivo');
  });

  it('un pedido por dominio trae todas las variables que sirve', () => {
    const v = variablesPorDominio(MODELOS_PANEL);
    expect([...v.keys()]).toEqual(['ecmwf_ifs', 'ecmwf_ifs025_ensemble', 'ncep_gfs013', 'ncep_gfs025', 'dwd_icon']);
    // La probabilidad de lluvia sale solo del ensamble ECMWF: GFS e ICON no la tienen en el panel.
    expect(v.get('ecmwf_ifs025_ensemble')).toEqual(['precipitation_probability']);
    // El viento, solo del panel, va con las demás variables del dominio: en GFS, el de 0,13°.
    expect(v.get('ncep_gfs013')).toEqual(['precipitation', 'cloud_cover', 'temperature_2m', 'wind_speed_10m']);
    expect(v.get('ncep_gfs025')).toEqual(['cape', 'wind_gusts_10m']);
    expect(v.get('ecmwf_ifs')).toHaveLength(6);
    expect(v.get('dwd_icon')).toHaveLength(6);
  });
});

describe('valoresDeLaCorrida', () => {
  const corrida: CorridaApi = {
    dominio: 'ecmwf_ifs',
    horaCorrida: new Date('2026-12-22T06:00Z'),
    finCorrida: new Date('2026-12-22T10:00Z'),
    disponible: null,
    intervaloMs: null,
  };
  const horas = [4, 5, 6, 7, 8, 9, 10, 11].map((h) => t('2026-12-22T00:00Z') + h * H);
  const serie: SeriePunto = {
    dominio: 'ecmwf_ifs',
    lat: -32.93,
    lon: -60.66,
    horas,
    valores: { temperature_2m: [1, 2, 3, 4, null, 6, 7, 8] },
  };

  it('deja afuera las horas desde el fin de la corrida, que la API completa con otra corrida', () => {
    const v = valoresDeLaCorrida(serie, 'temperature_2m', corrida, t('2026-12-22T07:00Z'));
    expect([...v.entries()]).toEqual([
      [t('2026-12-22T07:00Z'), 4],
      [t('2026-12-22T08:00Z'), null],
      [t('2026-12-22T09:00Z'), 6],
    ]);
  });

  it('no muestra horas anteriores a la corrida', () => {
    const v = valoresDeLaCorrida(serie, 'temperature_2m', corrida, t('2026-12-22T00:00Z'));
    expect(Math.min(...v.keys())).toBe(t('2026-12-22T06:00Z'));
  });

  it('la última hora de la corrida es la anterior al fin', () => {
    expect(ultimaHoraDeLaCorrida(corrida).toISOString()).toBe('2026-12-22T09:00:00.000Z');
  });

  it('las horas de la tabla son todas las de las columnas, en orden', () => {
    const a = new Map([[3, 1], [1, 1]]);
    const b = new Map([[2, null], [3, 2]]);
    expect(horasDeLaTabla([a, b])).toEqual([1, 2, 3]);
  });
});

describe('formato', () => {
  it('las ráfagas pasan de m/s a km/h igual que la leyenda', () => {
    expect(formatearValor(pronosticoRafagas, 11.2)).toBe('40');
  });

  it('usa coma decimal y no muestra -0', () => {
    expect(formatearValor(pronosticoTemperatura, 25.2)).toBe('25,2');
    expect(formatearValor(pronosticoTemperatura, -0.04)).toBe('0,0');
    expect(formatearValor(pronosticoTemperatura, -3)).toBe('-3,0');
  });

  it('coordenadas con hemisferio', () => {
    expect(formatearCoordenadas(-32.95, -60.65)).toBe('32,950° S · 60,650° O');
  });

  it('el punto se redondea a 3 decimales y la tabla arranca en la hora en curso', () => {
    expect(redondearCoordenada(-33.12349, 3)).toBe(-33.123);
    expect(redondearCoordenada(-60.4875, 3)).toBe(-60.487);
    expect(comienzoDeHora(t('2026-12-22T20:41:13Z'))).toBe(t('2026-12-22T20:00Z'));
  });
});
