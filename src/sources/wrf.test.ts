import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buscarDominio } from '../config';
import { leerUrlCapa, precargarCapa, urlCapa } from '../layers/archivos';
import { leerUrlArchivo, urlArchivo } from './corridas';
import { HOST_DATOS, pedirDatosRejilla, urlDatosRejilla } from './trabajos';
import { leerIndiceWrf, leerUrlArchivoWrf, urlArchivoWrf, urlIndiceWrf } from './wrf';

afterEach(() => {
  vi.unstubAllGlobals();
});

const corrida = new Date('2026-12-23T06:00:00Z');
const validez = new Date('2026-12-24T18:00:00Z');

describe('WRF del SMN', () => {
  it('arma las carpetas como las de Open-Meteo, y la del archivo de cada variable', () => {
    expect(urlIndiceWrf()).toBe(`${HOST_DATOS}/wrf/ultimo.json`);
    const carpeta = urlArchivoWrf(corrida, validez);
    expect(carpeta).toBe(`${HOST_DATOS}/wrf/2026/12/23/0600Z/2026-12-24T1800`);
    expect(urlDatosRejilla(carpeta, 'temperature_2m')).toBe(`${carpeta}/temperature_2m.gz`);
    const leido = leerUrlArchivoWrf(`${carpeta}?variable=precipitation`);
    expect(leido?.horaCorrida.toISOString()).toBe(corrida.toISOString());
    expect(leido?.horaValidez.toISOString()).toBe(validez.toISOString());
    expect(leerUrlArchivoWrf(urlIndiceWrf())).toBeNull();
    expect(leerUrlArchivoWrf('https://ejemplo.test/wrf/2026/12/23/0600Z/2026-12-24T1800')).toBeNull();
  });

  it('lee el índice como los metadatos de una corrida', () => {
    const meta = leerIndiceWrf('smn_wrf', {
      corrida: '2026-12-23T06:00:00Z',
      publicada: '2026-12-23T09:15:00Z',
      horas: ['2026-12-23T07:00:00Z', '2026-12-23T08:00:00Z'],
      variables: ['precipitation', 'temperature_2m'],
    });
    expect(meta.dominio).toBe('smn_wrf');
    expect(meta.horaCorrida.toISOString()).toBe(corrida.toISOString());
    expect(meta.horasValidez.map((h) => h.toISOString())).toEqual([
      '2026-12-23T07:00:00.000Z',
      '2026-12-23T08:00:00.000Z',
    ]);
    expect(meta.variables).toEqual(['precipitation', 'temperature_2m']);
    expect(meta.completa).toBe(true);
    expect(meta.modificada?.toISOString()).toBe('2026-12-23T09:15:00.000Z');
    expect(() => leerIndiceWrf('smn_wrf', { corrida: 'ayer', horas: [], variables: [], publicada: '' })).toThrow(
      'corrida',
    );
  });

  it('baja un archivo y lo descomprime', async () => {
    const original = new Uint8Array([4, 0, 0, 0, 123, 125, 1, 2, 3, 4]);
    let pedida = '';
    vi.stubGlobal('fetch', (url: string) => {
      pedida = url;
      return Promise.resolve(new Response(gzipSync(original)));
    });
    const url = urlDatosRejilla(urlArchivoWrf(corrida, validez), 'precipitation');
    expect(await pedirDatosRejilla(url)).toEqual(original);
    expect(pedida).toBe(url);
  });
});

describe('archivos de cada proveedor', () => {
  const wrf = buscarDominio('smn_wrf');
  const ecmwf = buscarDominio('ecmwf_ifs');

  it('el WRF y Open-Meteo arman y leen cada uno sus URLs', () => {
    if (wrf === undefined || ecmwf === undefined) throw new Error('faltan dominios');
    const carpeta = urlArchivo(wrf, corrida, validez);
    expect(carpeta).toBe(urlArchivoWrf(corrida, validez));
    expect(leerUrlArchivo(carpeta)).toEqual({ dominio: 'smn_wrf', horaCorrida: corrida, horaValidez: validez });
    const om = urlArchivo(ecmwf, corrida, validez);
    expect(om).toMatch(/\/data_spatial\/ecmwf_ifs\/.*\.om$/);
    expect(leerUrlArchivo(om)?.dominio).toBe('ecmwf_ifs');

    const capa = urlCapa(wrf, carpeta, 'temperature_2m', validez, [validez]);
    expect(capa).toBe(`wrf://${carpeta}?variable=temperature_2m`);
    expect(leerUrlCapa(capa)).toEqual({ urlArchivo: carpeta, variable: 'temperature_2m', horasPaso: null });
    expect(leerUrlCapa(`${capa}&tile=5/10/18`)?.urlArchivo).toBe(carpeta);
    expect(urlCapa(ecmwf, om, 'cape', validez, [validez])).toMatch(/^om:\/\//);
  });

  it('la precarga del WRF baja el archivo de la variable', async () => {
    if (wrf === undefined) throw new Error('falta el dominio');
    const pedidas: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      pedidas.push(url);
      return Promise.resolve(new Response('', { status: 404 }));
    });
    const carpeta = urlArchivo(wrf, corrida, new Date('2026-12-24T19:00:00Z'));
    await expect(precargarCapa(carpeta, 'precipitation', new AbortController().signal)).rejects.toThrow('404');
    expect(pedidas).toEqual([`${carpeta}/precipitation.gz`]);
  });
});
