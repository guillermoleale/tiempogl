import { describe, expect, it } from 'vitest';
import { DOMINIO_PROPIO_MAPA } from '../config';
import { leerUrlArchivo } from './corridas';
import {
  diaPublicado,
  indicePropioMapa,
  leerIndicePropioMapa,
  leerUrlArchivoPropioMapa,
  metadatosPropioMapa,
  motivoSinMapa,
  urlArchivoPropioMapa,
  urlIndicePropioMapa,
} from './propio-mapa';
import { HOST_DATOS } from './trabajos';
import { urlArchivoWrf } from './wrf';

const MODELOS = ['ecmwf_ifs025', 'ecmwf_ifs', 'gfs_global', 'icon_global'];

function dia(n: number, pasa: boolean, traslado: boolean): Record<string, unknown> {
  return {
    dia: n,
    metodo: 'promedio',
    modelos: MODELOS,
    constante: pasa ? 0 : null,
    pesos: pasa ? Object.fromEntries(MODELOS.map((m) => [m, 0.25])) : null,
    mejorModelo: 'ecmwf_ifs',
    pasa,
    motivo: null,
    compuerta: { pasa, meses: 30, ganados: pasa ? 30 : 27, mejoraMedia: 0.05, mejoraMinima: 0.01 },
    traslado: { pasa: traslado, meses: 30, ganados: traslado ? 30 : 23, mejoraMedia: 0.02, mejoraMinima: -0.02 },
    enMapa: pasa && traslado,
  };
}

/** Índice como el que publica el trabajo: días 1 a 3 no pasan el traslado; el día 7 no tiene horas. */
function indice(cambios: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: 1,
    fuente: 'Modelo propio (experimental), cálculo de tiempogl',
    publicado: '2026-12-27T21:14:03Z',
    carpeta: 'propio/mapa/2026/12/27/2114Z',
    variable: 'wind_speed_10m',
    unidad: 'm/s',
    ajuste: {
      calculado: '2026-12-27T21:12:47Z',
      estacion: 'SAAR',
      entrenamiento: { desde: '2026-09-28', hasta: '2026-12-26', dias: 90 },
      vigente: true,
    },
    dias: [1, 2, 3, 4, 5, 6, 7].map((n) => dia(n, true, n >= 4)),
    corridas: MODELOS.map((m) => ({ modelo: m, dominio: m, inicio: '2026-12-27T12:00:00Z' })),
    sinCorrida: [],
    baseDias: '2026-12-27T06:00:00Z',
    zona: { oeste: -62.516667, sur: -34.85, este: -58.216667, norte: -31.35, nx: 43, ny: 35, paso: 0.1 },
    horas: [
      { hora: '2026-12-30T18:00:00Z', dia: 4 },
      { hora: '2026-12-30T12:00:00Z', dia: 4 },
      { hora: '2027-01-01T06:00:00Z', dia: 5 },
    ],
    ...cambios,
  };
}

describe('índice del modelo propio en el mapa', () => {
  it('lee el índice, con las horas en orden y la carpeta con el host', () => {
    const i = leerIndicePropioMapa(indice());
    expect(urlIndicePropioMapa()).toBe(`${HOST_DATOS}/propio/mapa/ultimo.json`);
    expect(i.carpeta).toBe(`${HOST_DATOS}/propio/mapa/2026/12/27/2114Z`);
    expect(i.publicado.toISOString()).toBe('2026-12-27T21:14:03.000Z');
    expect(i.horaCarpeta.toISOString()).toBe('2026-12-27T21:14:00.000Z');
    expect(i.horas.map((h) => h.hora.toISOString())).toEqual([
      '2026-12-30T12:00:00.000Z',
      '2026-12-30T18:00:00.000Z',
      '2027-01-01T06:00:00.000Z',
    ]);
    expect(i.dias.map((d) => d.enMapa)).toEqual([false, false, false, true, true, true, true]);
    expect(i.dias[0]?.traslado).toEqual({ pasa: false, meses: 30, ganados: 23, mejoraMedia: 0.02 });
    // Un índice sin la versión del ajuste es de la versión 1.
    expect(i.ajuste).toEqual({
      version: 1,
      calculado: new Date('2026-12-27T21:12:47Z'),
      vigente: true,
      desde: '2026-09-28',
      hasta: '2026-12-26',
    });
  });

  it('rechaza otra versión, otra carpeta o un día sin la marca del mapa', () => {
    expect(() => leerIndicePropioMapa(indice({ version: 2 }))).toThrow(/versión/);
    expect(() => leerIndicePropioMapa(indice({ carpeta: '../wrf/2026' }))).toThrow(/carpeta/);
    const sinMarca = indice();
    sinMarca['dias'] = [{ ...dia(4, true, true), enMapa: undefined }];
    expect(() => leerIndicePropioMapa(sinMarca)).toThrow(/enMapa/);
  });

  it('como corrida: la hora de la carpeta es la de corrida y el eje tiene las 168 horas de los 7 días', () => {
    const meta = metadatosPropioMapa(DOMINIO_PROPIO_MAPA, leerIndicePropioMapa(indice()));
    // La carpeta no lleva segundos: con la hora de publicación, la URL de cada hora no coincidiría con la corrida.
    expect(meta.horaCorrida.toISOString()).toBe('2026-12-27T21:14:00.000Z');
    expect(meta.modificada?.toISOString()).toBe('2026-12-27T21:14:03.000Z');
    expect(leerUrlArchivoPropioMapa(urlArchivoPropioMapa(meta.horaCorrida, new Date('2026-12-30T12:00Z')))?.horaCorrida).toEqual(
      meta.horaCorrida,
    );
    expect(meta.variables).toEqual(['wind_speed_10m']);
    expect(meta.horasValidez).toHaveLength(168);
    expect(meta.horasValidez[0]?.toISOString()).toBe('2026-12-27T07:00:00.000Z');
    expect(meta.horasValidez.at(-1)?.toISOString()).toBe('2027-01-03T06:00:00.000Z');
    expect(indicePropioMapa(meta)).toBe(meta.propio);
    const deOtro = {
      dominio: 'ecmwf_ifs',
      horaCorrida: meta.horaCorrida,
      horasValidez: meta.horasValidez,
      variables: [],
      completa: true,
      modificada: null,
    };
    expect(indicePropioMapa(deOtro)).toBeNull();
  });

  it('la URL de cada hora lleva la carpeta de la publicación y se lee de vuelta, sin confundirse con el WRF', () => {
    const publicado = new Date('2026-12-27T21:14:03Z');
    const validez = new Date('2026-12-30T12:00Z');
    const url = urlArchivoPropioMapa(publicado, validez);
    expect(url).toBe(`${HOST_DATOS}/propio/mapa/2026/12/27/2114Z/2026-12-30T1200`);
    expect(leerUrlArchivoPropioMapa(url)).toEqual({
      horaCorrida: new Date('2026-12-27T21:14Z'),
      horaValidez: validez,
    });
    expect(leerUrlArchivo(url)).toEqual({
      dominio: DOMINIO_PROPIO_MAPA,
      horaCorrida: new Date('2026-12-27T21:14Z'),
      horaValidez: validez,
    });
    expect(leerUrlArchivoPropioMapa(urlArchivoWrf(new Date('2026-12-27T00:00Z'), validez))).toBeNull();
    expect(leerUrlArchivo(urlArchivoWrf(new Date('2026-12-27T00:00Z'), validez))?.dominio).toBe('smn_wrf');
  });
});

describe('por qué una hora no tiene valor', () => {
  const i = leerIndicePropioMapa(indice());
  const motivo = (hora: string): string | null => motivoSinMapa(i, new Date(hora));

  it('una hora publicada tiene valor y su día', () => {
    expect(motivo('2026-12-30T12:00Z')).toBeNull();
    expect(diaPublicado(i, new Date('2026-12-30T12:00Z'))?.dia).toBe(4);
  });

  it('fuera de las 00, 06, 12 y 18 UTC', () => {
    expect(motivo('2026-12-30T13:00Z')).toMatch(/00, 06, 12 y 18 UTC/);
  });

  it('un día que no pasa la compuerta de traslado: el panel sí lo muestra', () => {
    expect(motivo('2026-12-28T12:00Z')).toMatch(/^Día 2 .*otras 6 estaciones.*\(23 de 30 meses\).*el panel sí/);
    // A otra hora del mismo día, el motivo es el del día, no el de la hora.
    expect(motivo('2026-12-28T13:00Z')).toMatch(/^Día 2 .*otras 6 estaciones/);
  });

  it('un día que no pasa la compuerta del panel', () => {
    const otro = leerIndicePropioMapa(indice({ dias: [dia(5, false, true)], horas: [] }));
    expect(otro.ajuste.version).toBe(1);
    expect(motivoSinMapa(otro, new Date('2027-01-01T06:00Z'))).toMatch(/^Día 5 .*7 estaciones juntas\. No se muestra\.$/);
    // Desde el ajuste de la versión 2, la compuerta del panel se mide en Rosario Aero.
    const ajuste = { ...(indice()['ajuste'] as Record<string, unknown>), version: 2 };
    const v2 = leerIndicePropioMapa(indice({ ajuste, dias: [dia(5, false, true)], horas: [] }));
    expect(v2.ajuste.version).toBe(2);
    expect(motivoSinMapa(v2, new Date('2027-01-01T06:00Z'))).toMatch(
      /^Día 5 .*en Rosario Aero, al comienzo y al final del día\. No se muestra\.$/,
    );
    expect(() => leerIndicePropioMapa(indice({ ajuste: { ...ajuste, version: 3 } }))).toThrow('versión');
  });

  it('más allá del día 7, sin corrida que llegue o con el ajuste vencido', () => {
    expect(motivo('2027-01-03T12:00Z')).toMatch(/hasta el día 7/);
    expect(motivo('2027-01-03T00:00Z')).toMatch(/^Día 7 .*no llega/);
    const vencido = leerIndicePropioMapa(
      indice({ ajuste: { calculado: '2026-12-01T00:00:00Z', entrenamiento: { desde: 'a', hasta: 'b' }, vigente: false }, horas: [] }),
    );
    expect(motivoSinMapa(vencido, new Date('2026-12-30T12:00Z'))).toMatch(/más de 15 días/);
  });
});
