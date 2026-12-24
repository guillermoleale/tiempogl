import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOST_DATOS } from './trabajos';
import { buscarVentanaVerificacion, diasDeLaVentana, leerVerificacion, urlVerificacion } from './verificacion';

/** Copia del archivo publicado el 24/12/2026: ICON no trae el día 7. */
function ejemplo(): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL('./verificacion.ejemplo.json', import.meta.url), 'utf-8')) as Record<
    string,
    unknown
  >;
}

describe('urlVerificacion', () => {
  it('lee del bucket de datos del sitio', () => {
    expect(urlVerificacion()).toBe(`${HOST_DATOS}/verificacion/rosario.json`);
  });
});

describe('leerVerificacion', () => {
  it('lee el archivo publicado, con la estación, las ventanas y los días de cada modelo', () => {
    const v = leerVerificacion(ejemplo());
    expect(v.calculado.toISOString()).toBe('2026-12-24T14:25:06.000Z');
    expect(v.estacion).toEqual({ oaci: 'SAAR', omm: 87480, nombre: 'Rosario Aero', lat: -32.9, lon: -60.7667, alturaM: 25 });
    expect(v.variable).toBe('temperature_2m');
    expect(v.ventanas.map((w) => [w.dias, w.desde, w.hasta])).toEqual([
      [30, '2026-11-24', '2026-12-23'],
      [90, '2026-09-25', '2026-12-23'],
    ]);
    const noventa = v.ventanas[1];
    expect([...(noventa?.modelos.keys() ?? [])]).toEqual(['ecmwf_ifs', 'ncep_gfs013', 'dwd_icon']);
    expect(noventa?.modelos.get('ecmwf_ifs')?.[0]).toEqual({ dia: 1, ema: 1.3, sesgo: 0.327, casos: 2159 });
    // Sin casos, el error queda en null.
    expect(noventa?.modelos.get('dwd_icon')?.[6]).toEqual({ dia: 7, ema: null, sesgo: null, casos: 0 });
  });

  it('ordena las ventanas por días y los errores por día', () => {
    const datos = ejemplo();
    const ventanas = datos['ventanas'] as Record<string, unknown>[];
    const [treinta] = ventanas;
    const filas = (treinta?.['modelos'] as Record<string, unknown[]>)['ecmwf_ifs'] ?? [];
    filas.reverse();
    ventanas.reverse();
    const v = leerVerificacion(datos);
    expect(v.ventanas.map((w) => w.dias)).toEqual([30, 90]);
    expect(v.ventanas[0]?.modelos.get('ecmwf_ifs')?.map((e) => e.dia)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('rechaza otra versión o un campo con otra forma, y dice cuál', () => {
    expect(() => leerVerificacion({ ...ejemplo(), version: 2 })).toThrow('versión no reconocida');
    expect(() => leerVerificacion({ ...ejemplo(), calculado: 'ayer' })).toThrow('calculado: hora no reconocida');
    expect(() => leerVerificacion({ ...ejemplo(), ventanas: {} })).toThrow('ventanas: no es una lista');
    const datos = ejemplo();
    const [treinta] = datos['ventanas'] as Record<string, unknown>[];
    if (treinta) treinta['desde'] = '24/11/2026';
    expect(() => leerVerificacion(datos)).toThrow('desde: fecha no reconocida');
    const otra = ejemplo();
    const [primera] = otra['ventanas'] as Record<string, unknown>[];
    const fila = ((primera?.['modelos'] as Record<string, Record<string, unknown>[]>)['ecmwf_ifs'] ?? [])[0];
    if (fila) fila['ema'] = 'uno';
    expect(() => leerVerificacion(otra)).toThrow('ema: no es un número');
  });
});

describe('buscarVentanaVerificacion y diasDeLaVentana', () => {
  it('sin días pedidos da la ventana más larga; con días, esa o null', () => {
    const v = leerVerificacion(ejemplo());
    expect(buscarVentanaVerificacion(v)?.dias).toBe(90);
    expect(buscarVentanaVerificacion(v, 30)?.dias).toBe(30);
    expect(buscarVentanaVerificacion(v, 60)).toBeNull();
  });

  it('los días salen del archivo, sin repetir', () => {
    const ventana = buscarVentanaVerificacion(leerVerificacion(ejemplo()));
    expect(ventana && diasDeLaVentana(ventana)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
