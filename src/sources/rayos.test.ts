import { describe, expect, it } from 'vitest';
import { geojsonRayos } from '../map/rayos';
import {
  buscarVentana,
  finUltimaVentana,
  leerIndiceRayos,
  leerVentanaRayos,
  urlIndiceRayos,
  urlVentanaRayos,
} from './rayos';
import { HOST_DATOS } from './trabajos';

// Mismo formato que publica trabajos/rayos.py en el repositorio tiempogl-trabajos.
const INDICE = {
  fuente: 'NOAA',
  satelite: 'GOES-19',
  producto: 'GLM-L2-LCFA',
  region: { latMin: -57, latMax: -11.5, lonMin: -95, lonMax: -35.5 },
  pasoMin: 10,
  archivosEsperados: 30,
  generado: '2026-12-23T12:33:00Z',
  ventanas: [
    { inicio: '2026-12-23T12:10:00Z', archivos: 29, rayos: 2 },
    { inicio: '2026-12-23T12:00:00Z', archivos: 30, rayos: 0 },
  ],
};

const VENTANA = {
  inicio: '2026-12-23T12:10:00Z',
  fin: '2026-12-23T12:20:00Z',
  archivos: 29,
  archivosEsperados: 30,
  rayos: [
    [-34.1235, -62.9877, 0, 0],
    [-33, -61, 25, 3],
  ],
};

describe('urls de rayos', () => {
  it('el índice y cada ventana están en el dominio de datos, con la hora de inicio en UTC', () => {
    expect(urlIndiceRayos()).toBe(`${HOST_DATOS}/rayos/ultimo.json`);
    expect(urlVentanaRayos(new Date('2026-12-23T09:40:00Z'))).toBe(`${HOST_DATOS}/rayos/20261223T0940Z.json`);
  });
});

describe('leerIndiceRayos', () => {
  it('lee el índice y ordena las ventanas de la más vieja a la más nueva', () => {
    const indice = leerIndiceRayos(INDICE);
    expect(indice.pasoMin).toBe(10);
    expect(indice.generado.toISOString()).toBe('2026-12-23T12:33:00.000Z');
    expect(indice.ventanas.map((v) => v.inicio.toISOString())).toEqual([
      '2026-12-23T12:00:00.000Z',
      '2026-12-23T12:10:00.000Z',
    ]);
    expect(indice.ventanas[1]).toMatchObject({ archivos: 29, rayos: 2 });
  });

  it('rechaza un índice sin la forma esperada', () => {
    expect(() => leerIndiceRayos({ ...INDICE, ventanas: 'no' })).toThrow('ventanas');
    expect(() => leerIndiceRayos({ ...INDICE, generado: 'ayer' })).toThrow('generado');
  });

  it('busca una ventana por su inicio y da el fin de la más nueva', () => {
    const indice = leerIndiceRayos(INDICE);
    expect(buscarVentana(indice, new Date('2026-12-23T12:10:00Z'))?.rayos).toBe(2);
    expect(buscarVentana(indice, new Date('2026-12-23T12:20:00Z'))).toBeNull();
    expect(finUltimaVentana(indice)?.toISOString()).toBe('2026-12-23T12:20:00.000Z');
    expect(finUltimaVentana({ ...indice, ventanas: [] })).toBeNull();
  });
});

describe('leerVentanaRayos', () => {
  it('lee cada rayo como latitud, longitud, segundos y calidad, sin tocar los valores', () => {
    const ventana = leerVentanaRayos(VENTANA);
    expect(ventana.inicio.toISOString()).toBe('2026-12-23T12:10:00.000Z');
    expect(ventana.archivos).toBe(29);
    expect(ventana.rayos).toEqual([
      { lat: -34.1235, lon: -62.9877, segundos: 0, calidad: 0 },
      { lat: -33, lon: -61, segundos: 25, calidad: 3 },
    ]);
  });

  it('rechaza un rayo que no es una lista de números', () => {
    expect(() => leerVentanaRayos({ ...VENTANA, rayos: [[-33, 'x', 0, 0]] })).toThrow('longitud');
  });

  it('pasa a GeoJSON un punto por rayo, con longitud primero', () => {
    const geojson = geojsonRayos(leerVentanaRayos(VENTANA));
    expect(geojson.features).toHaveLength(2);
    expect(geojson.features[0]?.geometry.coordinates).toEqual([-62.9877, -34.1235]);
    expect(geojson.features[1]?.properties).toEqual({ segundos: 25, calidad: 3 });
    expect(geojsonRayos(null).features).toEqual([]);
  });
});
