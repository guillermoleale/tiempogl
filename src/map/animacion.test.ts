import { describe, expect, it } from 'vitest';
import { HORAS_PRECARGA } from '../config';
import { Animacion, animable, type Parada, type Reloj } from './animacion';
import { horasParaPrecargar, type ResultadoCarga } from './precarga';

const H = 3_600_000;
const CORRIDA = Date.UTC(2026, 11, 28, 0);
const hora = (h: number): Date => new Date(CORRIDA + h * H);
const enHoras = (fechas: readonly Date[]): number[] => fechas.map((f) => (f.getTime() - CORRIDA) / H);
const desde = (inicio: number, fin: number, paso: number): number[] =>
  Array.from({ length: Math.floor((fin - inicio) / paso) + 1 }, (_, k) => inicio + k * paso);

/** Horas de una corrida de 00 o 12 UTC de ECMWF: cada 1 h hasta 90, cada 3 h hasta 144 y cada 6 h hasta 240. */
const ECMWF_00 = [...desde(1, 90, 1), ...desde(93, 144, 3), ...desde(150, 240, 6)].map(hora);
/** Las de 06 y 18 UTC terminan a las 144 h, con paso de 3 h. */
const ECMWF_06 = ECMWF_00.filter((h) => h.getTime() <= hora(144).getTime());
const siempre = (): boolean => true;

/** Cuadros desde la hora elegida: las horas que baja la precarga. */
function cuadros(eje: readonly Date[], elegida: number, mismaCapa: (h: Date) => boolean = siempre): number[] {
  return enHoras(horasParaPrecargar(eje, hora(elegida), eje, mismaCapa, HORAS_PRECARGA));
}

describe('cuadros de la animación', () => {
  it('con paso de 1 h son las 6 horas siguientes, sin la elegida', () => {
    expect(cuadros(ECMWF_00, 10)).toEqual([11, 12, 13, 14, 15, 16]);
    expect(animable(cuadros(ECMWF_00, 10))).toBe(true);
  });

  it('a las 90 h el paso pasa de 1 h a 3 h', () => {
    expect(cuadros(ECMWF_00, 87)).toEqual([88, 89, 90, 93]);
  });

  it('con paso de 3 h son 2 cuadros', () => {
    expect(cuadros(ECMWF_00, 120)).toEqual([123, 126]);
    expect(animable(cuadros(ECMWF_00, 120))).toBe(true);
  });

  it('con paso de 6 h hay 1 solo cuadro: el botón queda deshabilitado', () => {
    expect(cuadros(ECMWF_00, 150)).toEqual([156]);
    expect(animable(cuadros(ECMWF_00, 150))).toBe(false);
  });

  it('al final de la corrida no hay cuadros suficientes', () => {
    expect(cuadros(ECMWF_06, 141)).toEqual([144]);
    expect(animable(cuadros(ECMWF_06, 141))).toBe(false);
    expect(cuadros(ECMWF_06, 144)).toEqual([]);
    expect(animable(cuadros(ECMWF_00, 240))).toBe(false);
  });

  it('no cruza el corte de 5 días: del otro lado la lluvia es otra capa', () => {
    const antesDelCorte = (h: Date): boolean => h.getTime() <= hora(120).getTime();
    expect(cuadros(ECMWF_00, 114, antesDelCorte)).toEqual([117, 120]);
    expect(cuadros(ECMWF_00, 117, antesDelCorte)).toEqual([120]);
    expect(animable(cuadros(ECMWF_00, 117, antesDelCorte))).toBe(false);
  });
});

const LISTO: ResultadoCarga = { estado: 'listo' };

/** Promesa que la prueba resuelve cuando quiere. */
class Pendiente {
  resolver: (r: ResultadoCarga) => void = () => undefined;
  readonly promesa = new Promise<ResultadoCarga>((r) => {
    this.resolver = r;
  });
}

class RelojFalso implements Reloj {
  private t = 0;
  private esperas: { hasta: number; resolver: () => void }[] = [];
  readonly ahora = (): number => this.t;
  readonly esperar = (ms: number): Promise<void> =>
    new Promise((resolver) => {
      this.esperas.push({ hasta: this.t + ms, resolver });
    });
  async avanzar(ms: number): Promise<void> {
    this.t += ms;
    const vencidas = this.esperas.filter((e) => e.hasta <= this.t);
    this.esperas = this.esperas.filter((e) => e.hasta > this.t);
    for (const e of vencidas) e.resolver();
    await vaciar();
  }
}

const vaciar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/**
 * Animación con archivos y capas falsos. Sin `pendientes`, todo carga al
 * instante; con ellos, la prueba decide cuándo termina cada uno.
 */
function preparar(
  lista: readonly string[],
  opciones: {
    archivos?: Map<string, Pendiente>;
    capas?: Map<string, Pendiente>;
    resultadoArchivo?: (c: string) => ResultadoCarga;
    resultadoCapa?: (c: string) => ResultadoCarga;
  } = {},
): {
  animacion: Animacion<string>;
  reloj: RelojFalso;
  esperados: string[];
  cargados: string[];
  mostrados: { cuadro: string; t: number }[];
  paradas: { cuadro: string; parada: Parada }[];
} {
  const reloj = new RelojFalso();
  const esperados: string[] = [];
  const cargados: string[] = [];
  const mostrados: { cuadro: string; t: number }[] = [];
  const paradas: { cuadro: string; parada: Parada }[] = [];
  const animacion = new Animacion<string>(
    lista,
    (c) => {
      esperados.push(c);
      return opciones.archivos?.get(c)?.promesa ?? Promise.resolve(opciones.resultadoArchivo?.(c) ?? LISTO);
    },
    {
      cargar: (c) => {
        cargados.push(c);
        return opciones.capas?.get(c)?.promesa ?? Promise.resolve(opciones.resultadoCapa?.(c) ?? LISTO);
      },
      mostrar: (c) => {
        mostrados.push({ cuadro: c, t: reloj.ahora() });
        return LISTO;
      },
    },
    reloj,
    700,
    (cuadro, parada) => {
      paradas.push({ cuadro, parada });
    },
  );
  return { animacion, reloj, esperados, cargados, mostrados, paradas };
}

describe('Animacion', () => {
  it('cada cuadro espera su archivo y después su capa', async () => {
    const archivos = new Map([['a', new Pendiente()]]);
    const capas = new Map([['a', new Pendiente()]]);
    const { animacion, cargados, mostrados } = preparar(['a', 'b'], { archivos, capas });
    animacion.iniciar();
    await vaciar();
    expect(cargados, 'sin el archivo no carga la capa').toEqual([]);
    archivos.get('a')?.resolver(LISTO);
    await vaciar();
    expect(cargados).toEqual(['a']);
    expect(mostrados, 'sin la capa cargada no la muestra').toEqual([]);
    capas.get('a')?.resolver(LISTO);
    await vaciar();
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a']);
    animacion.detener();
  });

  it('cada cuadro queda a la vista al menos 700 ms', async () => {
    const { animacion, reloj, mostrados } = preparar(['a', 'b', 'c']);
    animacion.iniciar();
    await vaciar();
    expect(mostrados).toEqual([{ cuadro: 'a', t: 0 }]);
    await reloj.avanzar(699);
    expect(mostrados.length).toBe(1);
    await reloj.avanzar(1);
    expect(mostrados).toEqual([
      { cuadro: 'a', t: 0 },
      { cuadro: 'b', t: 700 },
    ]);
    animacion.detener();
  });

  it('si la capa tarda más de 700 ms, el cuadro anterior sigue hasta que termine', async () => {
    const capas = new Map([['b', new Pendiente()]]);
    const { animacion, reloj, mostrados } = preparar(['a', 'b'], { capas });
    animacion.iniciar();
    await vaciar();
    await reloj.avanzar(2000);
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a']);
    capas.get('b')?.resolver(LISTO);
    await vaciar();
    expect(mostrados).toEqual([
      { cuadro: 'a', t: 0 },
      { cuadro: 'b', t: 2000 },
    ]);
    animacion.detener();
  });

  it('después del último vuelve al primero, en orden y sin saltear, y no pide nada fuera de los cuadros', async () => {
    const lista = ['a', 'b', 'c'];
    const { animacion, reloj, esperados, cargados, mostrados } = preparar(lista);
    animacion.iniciar();
    await vaciar();
    for (let k = 0; k < 6; k++) await reloj.avanzar(700);
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a', 'b', 'c', 'a', 'b', 'c', 'a']);
    expect(esperados.every((c) => lista.includes(c))).toBe(true);
    expect(cargados.every((c) => lista.includes(c))).toBe(true);
    animacion.detener();
  });

  it('si falla el archivo de un cuadro, se para en el anterior y avisa', async () => {
    const motivo = 'respondió con el código 500';
    const { animacion, reloj, cargados, mostrados, paradas } = preparar(['a', 'b', 'c'], {
      resultadoArchivo: (c) => (c === 'b' ? { estado: 'fallo', motivo } : LISTO),
    });
    animacion.iniciar();
    await vaciar();
    await reloj.avanzar(5000);
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a']);
    expect(cargados, 'no carga la capa de un archivo que falló').toEqual(['a']);
    expect(paradas).toEqual([{ cuadro: 'b', parada: { estado: 'fallo', motivo } }]);
    expect(animacion.reproduciendo).toBe(false);
  });

  it('si la capa de un cuadro da error, se para en el anterior y avisa', async () => {
    const { animacion, reloj, mostrados, paradas } = preparar(['a', 'b'], {
      resultadoCapa: (c) => (c === 'b' ? { estado: 'fallo', motivo: 'error' } : LISTO),
    });
    animacion.iniciar();
    await vaciar();
    await reloj.avanzar(5000);
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a']);
    expect(paradas).toEqual([{ cuadro: 'b', parada: { estado: 'fallo', motivo: 'error' } }]);
  });

  it('si se descarta lo que esperaba, se para con un corte', async () => {
    const { animacion, paradas } = preparar(['a', 'b'], { resultadoArchivo: () => ({ estado: 'cortado' }) });
    animacion.iniciar();
    await vaciar();
    expect(paradas).toEqual([{ cuadro: 'a', parada: { estado: 'cortado' } }]);
  });

  it('detenida, no muestra ni avisa nada de lo que estaba esperando', async () => {
    const archivos = new Map([['b', new Pendiente()]]);
    const { animacion, reloj, cargados, mostrados, paradas } = preparar(['a', 'b'], { archivos });
    animacion.iniciar();
    await vaciar();
    animacion.detener();
    archivos.get('b')?.resolver({ estado: 'fallo', motivo: 'tarde' });
    await reloj.avanzar(5000);
    expect(mostrados.map((m) => m.cuadro)).toEqual(['a']);
    expect(cargados).toEqual(['a']);
    expect(paradas).toEqual([]);
    animacion.iniciar();
    await vaciar();
    expect(mostrados.length, 'no se vuelve a usar').toBe(1);
  });
});
