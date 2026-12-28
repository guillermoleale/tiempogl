import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { leerModeloPropio, type ModeloPropio } from '../sources/propio';
import {
  DatosPropio,
  diasQuePasan,
  formatearKmh,
  formatearMejora,
  formatearMes,
  horasPropias,
  nombreMetodo,
  textoCorridasDeEntrada,
  textoCorridasDeLaHora,
  textoPesos,
} from './propio';

const H = 3_600_000;

function crudo(): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL('../sources/propio.ejemplo.json', import.meta.url), 'utf-8')) as Record<string, unknown>;
}

/** Copia del archivo publicado el 24/12/2026 a las 16:40 UTC. */
const EJEMPLO: ModeloPropio = leerModeloPropio(crudo());

/** El mismo archivo con los días 4 a 7 fuera de la compuerta, pero con sus horas todavía en el archivo. */
function sinDiasLargos(): ModeloPropio {
  const datos = crudo();
  for (const d of (datos['ajuste'] as { dias: Record<string, unknown>[] }).dias) {
    if (Number(d['dia']) >= 4) Object.assign(d, { pasa: false, pesos: null, constante: null });
  }
  return leerModeloPropio(datos);
}

describe('horasPropias', () => {
  const desde = EJEMPLO.horas[0]?.hora.getTime() ?? 0;

  it('con todos los días adentro, muestra todas las horas desde la elegida', () => {
    expect(horasPropias(EJEMPLO, desde).size).toBe(12);
    expect(horasPropias(EJEMPLO, desde + H).size).toBe(11);
  });

  it('el sitio decide con la compuerta, aunque el archivo traiga las horas', () => {
    const m = sinDiasLargos();
    expect([...diasQuePasan(m)].sort()).toEqual([1, 2, 3]);
    const horas = [...horasPropias(m, desde).values()];
    expect(horas.map((h) => h.dia)).toEqual([1, 1, 2, 2, 3, 3]);
  });

  it('sin ajuste vigente no muestra nada', () => {
    const datos = crudo();
    (datos['ajuste'] as Record<string, unknown>)['vigente'] = false;
    const m = leerModeloPropio(datos);
    expect(diasQuePasan(m).size).toBe(0);
    expect(horasPropias(m, desde).size).toBe(0);
  });
});

describe('textos', () => {
  it('formatos de km/h, mejora, mes y método', () => {
    expect(formatearKmh(21.3)).toBe('21');
    expect(formatearKmh(9.5)).toBe('10');
    expect(formatearMejora(0.0589)).toMatch(/^5,9\s?%$/);
    expect(formatearMes('2024-06')).toBe('junio de 2024');
    expect(nombreMetodo('regresion')).toBe('Regresión');
    expect(nombreMetodo('promedio')).toBe('Promedio');
    expect(nombreMetodo('sesgo_hora')).toBe('Promedio con sesgo por hora');
    expect(nombreMetodo('ocf')).toBe('Promedio con sesgo y pesos por hora');
    expect(nombreMetodo('regresion_hora')).toBe('Regresión con constante por hora');
  });

  it('los pesos van de mayor a menor, con la constante al final', () => {
    const [uno] = EJEMPLO.ajuste.dias;
    const texto = uno === undefined ? '' : textoPesos(uno);
    expect(texto.startsWith('ICON 0,39 · GFS 0,19')).toBe(true);
    expect(texto.endsWith('constante -0,9 km/h')).toBe(true);
  });

  it('lo que cambia con la hora va como rango', () => {
    const v2 = leerModeloPropio(
      JSON.parse(readFileSync(new URL('../sources/propio.ejemplo-v2.json', import.meta.url), 'utf-8')) as Record<string, unknown>,
    );
    const dia = (n: number): string => {
      const d = v2.ajuste.dias.find((x) => x.dia === n);
      return d === undefined ? '' : textoPesos(d);
    };
    // `ocf` (día 4): pesos y constante por hora.
    expect(dia(4)).toMatch(/^\S.* \d,\d\d a \d,\d\d · /);
    expect(dia(4)).toMatch(/ · constante de -\d,\d a \+\d,\d km\/h según la hora$/);
    // `regresion_hora` (día 3): pesos fijos y constante por hora.
    expect(dia(3)).not.toMatch(/\d,\d\d a \d,\d\d/);
    expect(dia(3)).toMatch(/constante de .* según la hora$/);
    // `sesgo_hora` (día 7): el mismo peso para todos.
    expect(dia(7)).toMatch(/^(\S+( \S+)* 0,17 · ){5}\S+( \S+)* 0,17 · constante de/);
  });

  it('las corridas de una hora nombran la distinta y dejan «el resto»', () => {
    const [primera] = EJEMPLO.horas;
    expect(primera && textoCorridasDeLaHora(primera)).toBe('Día 1 · corridas de entrada: GEM 24/12 00 UTC; el resto 24/12 06 UTC');
  });

  it('las corridas de entrada de la publicación, a la vista', () => {
    expect(textoCorridasDeEntrada(EJEMPLO)).toBe('Corridas de entrada: GEM 24/12 00 UTC; el resto 24/12 06 UTC.');
  });
});

describe('DatosPropio', () => {
  it('avisa caída si el archivo no se pudo leer', async () => {
    const datos = new DatosPropio(() => Promise.reject(new Error('HTTP 503')), () => EJEMPLO.publicado.getTime());
    datos.pedir();
    await new Promise((r) => setTimeout(r, 0));
    expect(datos.problemas(EJEMPLO.publicado.getTime())).toEqual([
      { fuente: 'propio', estado: 'caida', parte: 'viento en Rosario Aero', detalle: 'HTTP 503' },
    ]);
  });

  it('avisa vieja si la última publicación tiene más de 12 h', async () => {
    const publicado = EJEMPLO.publicado.getTime();
    const datos = new DatosPropio(() => Promise.resolve(EJEMPLO), () => publicado);
    datos.pedir();
    await new Promise((r) => setTimeout(r, 0));
    expect(datos.problemas(publicado + 12 * H)).toEqual([]);
    const [problema] = datos.problemas(publicado + 13 * H);
    expect(problema).toMatchObject({ fuente: 'propio', estado: 'vieja', parte: 'viento en Rosario Aero' });
  });
});
