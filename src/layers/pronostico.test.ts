import { describe, expect, it } from 'vitest';
import { MODELOS, MODELOS_PANEL } from '../config';
import { urlArchivo } from '../sources/openmeteo';
import { CAPAS_PANEL, CAPAS_PRONOSTICO } from './index';
import { leerUrlCapaOm, seMuestraPorHora, urlCapaOm } from './om';
import { pronosticoRafagas } from './pronostico-rafagas';

const horas = ['2026-12-26T05:00Z', '2026-12-26T06:00Z', '2026-12-26T09:00Z', '2026-12-26T15:00Z'].map(
  (h) => new Date(h),
);
const archivo = urlArchivo('ecmwf_ifs', new Date('2026-12-22T12:00Z'), new Date('2026-12-26T09:00Z'));

describe('URL om:// de una capa', () => {
  it('lleva la variable, la duración del paso que termina en esa hora y celdas sin interpolar', () => {
    const url = urlCapaOm(archivo, 'precipitation', new Date('2026-12-26T09:00Z'), horas);
    expect(url).toBe(`om://${archivo}?variable=precipitation&delta_time_hours=3&interpolation=nearest`);
    expect(leerUrlCapaOm(url)).toEqual({ urlArchivo: archivo, variable: 'precipitation', horasPaso: 3 });
  });

  it('usa el paso de 6 h y, en la primera hora, el paso siguiente', () => {
    expect(leerUrlCapaOm(urlCapaOm(archivo, 'cape', new Date('2026-12-26T15:00Z'), horas))?.horasPaso).toBe(6);
    expect(leerUrlCapaOm(urlCapaOm(archivo, 'cape', new Date('2026-12-26T05:00Z'), horas))?.horasPaso).toBe(1);
  });

  it('no lee URLs que no son om://', () => {
    expect(leerUrlCapaOm(archivo)).toBeNull();
  });

  it('solo la precipitación se muestra por hora', () => {
    expect(CAPAS_PRONOSTICO.filter((c) => seMuestraPorHora(c.variable)).map((c) => c.id)).toEqual(['precipitacion']);
  });
});

describe('capas de pronóstico', () => {
  it.each(CAPAS_PANEL.map((c) => [c.id, c] as const))(
    '%s: la escala de la librería está en las unidades que declara la capa',
    (_id, capa) => {
      expect(capa.escala.unidad).toBe(capa.unidadesDatos);
    },
  );

  it.each(CAPAS_PANEL.map((c) => [c.id, c] as const))('%s: cada rótulo cae en un corte de la escala', (_id, capa) => {
    const cortes = capa.escala.franjas.map((f) => f.desde);
    for (const rotulo of capa.rotulos) expect(cortes).toContain(rotulo);
  });

  it('las ráfagas se rotulan en km/h sin tocar la escala en m/s', () => {
    expect(pronosticoRafagas.escala.unidad).toBe('m/s');
    expect(pronosticoRafagas.rotulos.map((v) => pronosticoRafagas.aUnidadMostrada(v))).toEqual([0, 18, 36, 65, 90, 144]);
  });

  it('cada modelo tiene un dominio para cada capa', () => {
    for (const modelo of [...MODELOS, ...MODELOS_PANEL]) {
      for (const capa of CAPAS_PRONOSTICO) expect(modelo.dominios[capa.variable].id).not.toBe('');
    }
  });

  it('la probabilidad de lluvia está en %, no se muestra por hora y va última en el panel', () => {
    const probabilidad = CAPAS_PANEL.at(-1);
    expect(probabilidad?.variable).toBe('precipitation_probability');
    expect(probabilidad?.escala.unidad).toBe('%');
    expect(seMuestraPorHora('precipitation_probability')).toBe(false);
    expect(CAPAS_PRONOSTICO.map((c) => c.variable)).not.toContain('precipitation_probability');
  });

  it('ECMWF y GFS tienen un ensamble para la probabilidad de lluvia; el WRF llega a 72 h y no lo necesita', () => {
    expect(MODELOS.map((m) => m.ensambleMapa?.id ?? null)).toEqual(['ecmwf_ifs025_ensemble', 'ncep_gefs05', null]);
  });

  it('el mapa tiene ECMWF, GFS y el WRF del SMN; el panel, ECMWF, GFS e ICON', () => {
    expect(MODELOS.map((m) => m.id)).toEqual(['ecmwf_ifs', 'gfs', 'wrf_smn']);
    expect(MODELOS_PANEL.map((m) => m.id)).toEqual(['ecmwf_ifs', 'gfs', 'icon']);
  });

  it('el WRF sale de un solo dominio, del SMN, y los demás de Open-Meteo', () => {
    const wrf = MODELOS.find((m) => m.id === 'wrf_smn');
    expect(new Set(Object.values(wrf?.dominios ?? {}).map((d) => `${d.id} ${d.proveedor}`))).toEqual(
      new Set(['smn_wrf smn']),
    );
    for (const modelo of MODELOS_PANEL) {
      for (const dominio of Object.values(modelo.dominios)) expect(dominio.proveedor).toBe('open-meteo');
    }
  });
});
