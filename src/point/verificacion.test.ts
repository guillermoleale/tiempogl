import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { REFRESCO_VERIFICACION_MS, REINTENTO_TRAS_ERROR_MS } from '../config';
import { leerVerificacion, type Verificacion } from '../sources/verificacion';
import {
  DatosVerificacion,
  formatearEma,
  formatearFecha,
  formatearSesgo,
  medidaParaAviso,
  textoCasos,
  textoDias,
} from './verificacion';

const H = 3_600_000;
const DIA = 24 * H;
const TEMPERATURA = { variable: 'temperature_2m', unidades: '°C' };

/** Copia del archivo publicado el 24/12/2026, calculado a las 14:25 UTC. */
const EJEMPLO: Verificacion = leerVerificacion(
  JSON.parse(readFileSync(new URL('../sources/verificacion.ejemplo.json', import.meta.url), 'utf-8')),
);
const AHORA = EJEMPLO.calculado.getTime() + H;

describe('formatos', () => {
  it('error con un decimal, sesgo con signo, fecha corta y días', () => {
    expect(formatearEma(1.384)).toBe('1,4');
    expect(formatearSesgo(0.573)).toBe('+0,6');
    expect(formatearSesgo(-0.2)).toBe('-0,2');
    // Un sesgo que redondea a cero va sin signo.
    expect(formatearSesgo(-0.04)).toBe('0,0');
    expect(formatearFecha('2026-09-25')).toBe('25/09');
    expect(textoDias(1)).toBe('1 día');
    expect(textoDias(7)).toBe('7 días');
  });

  it('los casos van como un número o como rango, sin contar las celdas vacías', () => {
    const [treinta, noventa] = EJEMPLO.ventanas;
    expect(noventa && textoCasos(noventa)).toBe('2.159 horas en cada celda');
    expect(treinta && textoCasos(treinta)).toBe('720 horas en cada celda');
    const mezcla = {
      dias: 30,
      desde: '2026-11-24',
      hasta: '2026-12-23',
      modelos: new Map([
        ['a', [{ dia: 1, ema: 1, sesgo: 0, casos: 700 }]],
        ['b', [{ dia: 1, ema: 1, sesgo: 0, casos: 720 }, { dia: 2, ema: null, sesgo: null, casos: 0 }]],
      ]),
    };
    expect(textoCasos(mezcla)).toBe('entre 700 y 720 horas por celda');
  });
});

describe('medidaParaAviso', () => {
  it('usa los 90 días y el día de anticipación redondeado hacia arriba: 30 h es el día 2', () => {
    const medida = medidaParaAviso(EJEMPLO, TEMPERATURA, 'ecmwf_ifs', AHORA, AHORA + 30 * H);
    expect(medida?.dia).toBe(2);
    expect(medida?.ema).toBe(1.416);
    expect(medida?.texto).toBe(
      'En Rosario Aero, en los últimos 90 días (del 25/09 al 23/12), ECMWF IFS erró en promedio 1,4 °C a 2 días. ' +
        'Cálculo de este sitio contra el dato horario del SMN.',
    );
  });

  it('hasta 24 h es el día 1; más allá del día 7 usa el 7 y lo dice', () => {
    expect(medidaParaAviso(EJEMPLO, TEMPERATURA, 'ncep_gfs013', AHORA, AHORA + DIA)?.dia).toBe(1);
    const lejos = medidaParaAviso(EJEMPLO, TEMPERATURA, 'ncep_gfs013', AHORA, AHORA + 10 * DIA);
    expect(lejos?.dia).toBe(7);
    expect(lejos?.texto).toContain('GFS 0,13° erró en promedio 2,9 °C a 7 días (no se mide más allá de 7 días).');
  });

  it('sin dato para esa variable, ese dominio o ese día, no hay frase', () => {
    expect(medidaParaAviso(EJEMPLO, { variable: 'precipitation', unidades: 'mm' }, 'ecmwf_ifs', AHORA, AHORA + H)).toBeNull();
    expect(medidaParaAviso(EJEMPLO, TEMPERATURA, 'smn_wrf', AHORA, AHORA + H)).toBeNull();
    // ICON no trae el día 7.
    expect(medidaParaAviso(EJEMPLO, TEMPERATURA, 'dwd_icon', AHORA, AHORA + 6.5 * DIA)).toBeNull();
    expect(medidaParaAviso(EJEMPLO, TEMPERATURA, 'dwd_icon', AHORA, AHORA + 5.5 * DIA)?.dia).toBe(6);
  });
});

/** Bajada de prueba que se resuelve a mano. */
function bajadaManual(): {
  bajar: () => Promise<Verificacion>;
  pedidos: () => number;
  responder: (resultado: Verificacion | Error) => Promise<void>;
} {
  let pedidos = 0;
  const espera: { pendiente: { resolver: (v: Verificacion) => void; rechazar: (e: Error) => void } | null } = {
    pendiente: null,
  };
  return {
    bajar: () =>
      new Promise<Verificacion>((resolver, rechazar) => {
        pedidos++;
        espera.pendiente = { resolver, rechazar };
      }),
    pedidos: () => pedidos,
    responder: async (resultado) => {
      if (resultado instanceof Error) espera.pendiente?.rechazar(resultado);
      else espera.pendiente?.resolver(resultado);
      // Deja correr el then y el finally.
      await new Promise((r) => setTimeout(r, 0));
    },
  };
}

describe('DatosVerificacion', () => {
  it('pide una vez, no repite mientras espera y vuelve a pedir recién a las 6 h', async () => {
    let ahora = AHORA;
    const bajada = bajadaManual();
    const datos = new DatosVerificacion(bajada.bajar, () => ahora);
    let avisos = 0;
    datos.alCambiar(() => avisos++);
    expect(datos.estado.estado).toBe('sin pedir');
    datos.pedir();
    datos.pedir();
    expect(bajada.pedidos()).toBe(1);
    expect(datos.estado.estado).toBe('cargando');
    expect(avisos).toBe(0);
    await bajada.responder(EJEMPLO);
    expect(datos.estado.estado).toBe('listo');
    expect(datos.datos).toBe(EJEMPLO);
    expect(avisos).toBe(1);
    ahora += REFRESCO_VERIFICACION_MS - 1;
    datos.pedir();
    expect(bajada.pedidos()).toBe(1);
    ahora += 1;
    datos.pedir();
    expect(bajada.pedidos()).toBe(2);
  });

  it('si falla sin datos, queda en error y reintenta a los 5 min', async () => {
    let ahora = AHORA;
    const bajada = bajadaManual();
    const datos = new DatosVerificacion(bajada.bajar, () => ahora);
    datos.pedir();
    await bajada.responder(new Error('respondió con el código 500'));
    expect(datos.estado).toEqual({ estado: 'error', error: 'respondió con el código 500' });
    expect(datos.problemas(ahora)).toEqual([
      { fuente: 'verificacion', estado: 'caida', parte: 'error reciente de los modelos', detalle: 'respondió con el código 500' },
    ]);
    ahora += REINTENTO_TRAS_ERROR_MS - 1;
    datos.pedir();
    expect(bajada.pedidos()).toBe(1);
    ahora += 1;
    datos.pedir();
    expect(bajada.pedidos()).toBe(2);
  });

  it('si falla con datos, conserva el cálculo anterior y lo avisa', async () => {
    let ahora = AHORA;
    const bajada = bajadaManual();
    const datos = new DatosVerificacion(bajada.bajar, () => ahora);
    datos.pedir();
    await bajada.responder(EJEMPLO);
    ahora += REFRESCO_VERIFICACION_MS;
    datos.pedir();
    await bajada.responder(new Error('no se pudo conectar'));
    expect(datos.datos).toBe(EJEMPLO);
    expect(datos.problemas(ahora)[0]?.detalle).toBe('no se pudo conectar; se muestra el cálculo anterior');
  });

  it('avisa el cálculo viejo, de más de 2 días', async () => {
    const bajada = bajadaManual();
    const datos = new DatosVerificacion(bajada.bajar, () => AHORA);
    datos.pedir();
    await bajada.responder(EJEMPLO);
    const calculado = EJEMPLO.calculado.getTime();
    expect(datos.problemas(calculado + 2 * DIA)).toEqual([]);
    const [vieja] = datos.problemas(calculado + 2 * DIA + 60_000);
    expect(vieja?.estado).toBe('vieja');
    expect(vieja?.detalle).toMatch(/^el último cálculo es del .+ \(hace 48 h 1 min\)$/);
  });
});
