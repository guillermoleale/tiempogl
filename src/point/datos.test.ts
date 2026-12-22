import { describe, expect, it } from 'vitest';
import type { VariablePanel } from '../config';
import type { CorridaApi, SeriePunto } from '../sources/puntual';
import { DatosPunto, type FuentePuntual } from './datos';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;

function corrida(hora: string, fin: string): CorridaApi {
  return { dominio: 'ecmwf_ifs', horaCorrida: new Date(hora), finCorrida: new Date(fin), disponible: null, intervaloMs: null };
}

const C06 = corrida('2026-12-22T06:00Z', '2026-12-28T07:00Z');
const C12 = corrida('2026-12-22T12:00Z', '2027-01-07T13:00Z');
const C18 = corrida('2026-12-22T18:00Z', '2026-12-28T19:00Z');

/** Fuente falsa: la corrida que informa cambia según una lista, y cuenta los pedidos. */
class FuenteFalsa implements FuentePuntual {
  pedidosCorrida = 0;
  pedidosSerie: string[] = [];
  modelosPedidos: string[] = [];
  /** Cuántos pedidos de serie fallan antes de responder. */
  fallasSerie = 0;
  constructor(private readonly corridas: CorridaApi[]) {}

  pedirCorrida(): Promise<CorridaApi> {
    const c = this.corridas[Math.min(this.pedidosCorrida, this.corridas.length - 1)];
    this.pedidosCorrida++;
    return c === undefined ? Promise.reject(new Error('sin corridas')) : Promise.resolve(c);
  }

  pedirSerie(dominio: string, lat: number, lon: number, variables: readonly VariablePanel[]): Promise<SeriePunto> {
    this.pedidosSerie.push(`${String(lat)},${String(lon)}`);
    this.modelosPedidos.push(dominio);
    if (this.fallasSerie > 0) {
      this.fallasSerie--;
      return Promise.reject(new Error('429'));
    }
    return Promise.resolve({ dominio, lat, lon, horas: [], valores: Object.fromEntries(variables.map((v) => [v, []])) });
  }
}

describe('DatosPunto', () => {
  it('pide la serie una sola vez por punto y por corrida, y confirma la corrida después del pedido', async () => {
    const fuente = new FuenteFalsa([C06]);
    const datos = new DatosPunto(fuente, () => 0);
    const a = await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    const b = await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(b).toBe(a);
    expect(a.corrida).toEqual(C06);
    expect(fuente.pedidosSerie).toEqual(['-32.95,-60.65']);
    // Una lectura antes del pedido y una después.
    expect(fuente.pedidosCorrida).toBe(2);
  });

  it('un punto nuevo es un pedido nuevo', async () => {
    const fuente = new FuenteFalsa([C06]);
    const datos = new DatosPunto(fuente, () => 0);
    await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    await datos.serie('ecmwf_ifs', ['cape'], -33.1, -60.5);
    expect(fuente.pedidosSerie).toEqual(['-32.95,-60.65', '-33.1,-60.5']);
  });

  it('pedidos simultáneos del mismo punto comparten la respuesta', async () => {
    const fuente = new FuenteFalsa([C06]);
    const datos = new DatosPunto(fuente, () => 0);
    const [a, b] = await Promise.all([
      datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65),
      datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65),
    ]);
    expect(b).toBe(a);
    expect(fuente.pedidosSerie).toHaveLength(1);
  });

  it('si la corrida cambia durante el pedido, vuelve a pedir y rotula con la corrida nueva', async () => {
    // Antes: 06Z. Después del primer pedido: 12Z. Después del segundo: 12Z.
    const fuente = new FuenteFalsa([C06, C12, C12]);
    const datos = new DatosPunto(fuente, () => 0);
    const r = await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(r.corrida).toEqual(C12);
    expect(fuente.pedidosSerie).toHaveLength(2);
  });

  it('si la corrida cambia dos veces seguidas, avisa en vez de rotular mal', async () => {
    const fuente = new FuenteFalsa([C06, C12, C18]);
    const datos = new DatosPunto(fuente, () => 0);
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('La corrida cambió');
  });

  it('no vuelve a leer la corrida antes de una hora; después, si cambió, pide la serie nueva', async () => {
    let ahora = 0;
    const fuente = new FuenteFalsa([C06, C06, C12, C12]);
    const datos = new DatosPunto(fuente, () => ahora, HORA);
    await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    ahora = HORA - 1;
    await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(fuente.pedidosCorrida).toBe(2);
    expect(fuente.pedidosSerie).toHaveLength(1);
    ahora = 2 * HORA;
    const r = await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(r.corrida).toEqual(C12);
    expect(fuente.pedidosSerie).toHaveLength(2);
  });

  it('si meta.json falla, no lo vuelve a pedir antes de la espera tras un error', async () => {
    let ahora = 0;
    const fuente = new FuenteFalsa([]);
    const datos = new DatosPunto(fuente, () => ahora, HORA, 5 * MINUTO);
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('sin corridas');
    ahora = 5 * MINUTO - 1;
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('sin corridas');
    expect(fuente.pedidosCorrida).toBe(1);
    ahora = 5 * MINUTO;
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('sin corridas');
    expect(fuente.pedidosCorrida).toBe(2);
  });

  it('si la serie falla, no la vuelve a pedir antes de la espera tras un error', async () => {
    let ahora = 0;
    const fuente = new FuenteFalsa([C06]);
    fuente.fallasSerie = 1;
    const datos = new DatosPunto(fuente, () => ahora, HORA, 5 * MINUTO);
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('429');
    ahora = MINUTO;
    await expect(datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65)).rejects.toThrow('429');
    expect(fuente.pedidosSerie).toHaveLength(1);
    ahora = 5 * MINUTO;
    const r = await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(r.corrida).toEqual(C06);
    expect(fuente.pedidosSerie).toHaveLength(2);
  });

  it('pide la serie con el nombre del modelo en la API y guarda la corrida del dominio', async () => {
    const fuente = new FuenteFalsa([C06]);
    const datos = new DatosPunto(fuente, () => 0);
    const a = await datos.serie('ecmwf_ifs025_ensemble', ['precipitation_probability'], -32.95, -60.65, 'ecmwf_ifs');
    expect(fuente.modelosPedidos).toEqual(['ecmwf_ifs']);
    expect(a.corrida).toEqual(C06);
    // La caché es por dominio: el mismo punto con el dominio determinista es otro pedido.
    await datos.serie('ecmwf_ifs', ['cape'], -32.95, -60.65);
    expect(fuente.modelosPedidos).toEqual(['ecmwf_ifs', 'ecmwf_ifs']);
  });
});
