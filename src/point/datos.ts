// Caché en memoria de las series por punto y por corrida.

import { REFRESCO_MODELO_MS, REINTENTO_TRAS_ERROR_MS, type VariablePanel } from '../config';
import { type CorridaApi, pedirCorridaApi, pedirSeriePunto, type SeriePunto } from '../sources/puntual';

/** De dónde salen los datos. Las pruebas pasan una fuente falsa. */
export interface FuentePuntual {
  pedirCorrida(dominio: string): Promise<CorridaApi>;
  /** `modelo` es el nombre del modelo en el parámetro `models` de la API. */
  pedirSerie(modelo: string, lat: number, lon: number, variables: readonly VariablePanel[]): Promise<SeriePunto>;
}

const FUENTE_API: FuentePuntual = { pedirCorrida: pedirCorridaApi, pedirSerie: pedirSeriePunto };

/** Serie de un dominio junto con la corrida que la API confirmó para ella. */
export interface SerieConCorrida {
  readonly serie: SeriePunto;
  readonly corrida: CorridaApi;
}

interface EstadoCorrida {
  readonly corrida: CorridaApi | null;
  readonly error: Error | null;
  readonly pedido: number;
}

/** Series que se guardan como máximo. Al pasarse, se borran las más viejas. */
const MAXIMO_SERIES = 64;
/** Pedidos de una serie si la corrida cambia en el medio. */
const INTENTOS = 2;

function mismaCorrida(a: CorridaApi, b: CorridaApi): boolean {
  return a.horaCorrida.getTime() === b.horaCorrida.getTime() && a.finCorrida.getTime() === b.finCorrida.getTime();
}

function claveSerie(dominio: string, lat: number, lon: number, corrida: CorridaApi): string {
  return [dominio, lat, lon, corrida.horaCorrida.toISOString(), corrida.finCorrida.toISOString()].join('|');
}

function comoError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Pide cada serie una vez por punto y por corrida. La corrida se lee antes y
 * después de pedir la serie: si cambió en el medio, la serie se vuelve a pedir.
 * Así la corrida que se muestra es la de los datos.
 */
export class DatosPunto {
  private readonly corridas = new Map<string, EstadoCorrida>();
  private readonly pedidosCorrida = new Map<string, Promise<CorridaApi>>();
  private readonly guardadas = new Map<string, SerieConCorrida>();
  private readonly enCurso = new Map<string, Promise<SerieConCorrida>>();
  /** Pedidos de serie que fallaron, con la hora del intento: no se repiten antes de `reintentoMs`. */
  private readonly fallidas = new Map<string, { readonly error: Error; readonly pedido: number }>();

  constructor(
    private readonly fuente: FuentePuntual = FUENTE_API,
    private readonly reloj: () => number = Date.now,
    private readonly refrescoMs = REFRESCO_MODELO_MS,
    private readonly reintentoMs = REINTENTO_TRAS_ERROR_MS,
  ) {}

  /**
   * Corrida que sirve la API para un dominio. Se vuelve a pedir si pasaron más de
   * `refrescoMs` desde el último pedido (`reintentoMs` si falló), o siempre si
   * `fresca` es true.
   */
  corrida(dominio: string, fresca = false): Promise<CorridaApi> {
    const enCurso = this.pedidosCorrida.get(dominio);
    if (enCurso !== undefined && !fresca) return enCurso;
    const estado = this.corridas.get(dominio);
    const espera = estado?.error === null ? this.refrescoMs : this.reintentoMs;
    if (!fresca && estado !== undefined && this.reloj() - estado.pedido < espera) {
      return estado.corrida !== null ? Promise.resolve(estado.corrida) : Promise.reject(estado.error ?? new Error('sin corrida'));
    }
    const pedido = this.reloj();
    const promesa = this.fuente.pedirCorrida(dominio).then(
      (corrida) => {
        this.corridas.set(dominio, { corrida, error: null, pedido });
        return corrida;
      },
      (error: unknown) => {
        const e = comoError(error);
        this.corridas.set(dominio, { corrida: null, error: e, pedido });
        throw e;
      },
    );
    const limpiar = (): void => {
      if (this.pedidosCorrida.get(dominio) === promesa) this.pedidosCorrida.delete(dominio);
    };
    promesa.then(limpiar, limpiar);
    this.pedidosCorrida.set(dominio, promesa);
    return promesa;
  }

  /**
   * Serie de un punto para un dominio, de la corrida que sirve la API. La corrida
   * sale del meta.json del dominio; la serie se pide con `modeloApi`, que solo
   * cambia cuando la API nombra al modelo de otra forma (la probabilidad del
   * ensamble ECMWF se pide como `ecmwf_ifs`).
   */
  async serie(
    dominio: string,
    variables: readonly VariablePanel[],
    lat: number,
    lon: number,
    modeloApi: string = dominio,
  ): Promise<SerieConCorrida> {
    const antes = await this.corrida(dominio);
    const clave = claveSerie(dominio, lat, lon, antes);
    const guardada = this.guardadas.get(clave);
    if (guardada !== undefined) return guardada;
    const fallida = this.fallidas.get(clave);
    if (fallida !== undefined && this.reloj() - fallida.pedido < this.reintentoMs) throw fallida.error;
    let promesa = this.enCurso.get(clave);
    if (promesa === undefined) {
      const pedido = this.reloj();
      promesa = this.pedirConfirmada(dominio, modeloApi, variables, lat, lon, antes).then(
        (resultado) => {
          this.fallidas.delete(clave);
          this.guardar(claveSerie(dominio, lat, lon, resultado.corrida), resultado);
          return resultado;
        },
        (error: unknown) => {
          const e = comoError(error);
          this.fallidas.set(clave, { error: e, pedido });
          throw e;
        },
      );
      const enCurso = promesa;
      const limpiar = (): void => {
        if (this.enCurso.get(clave) === enCurso) this.enCurso.delete(clave);
      };
      enCurso.then(limpiar, limpiar);
      this.enCurso.set(clave, enCurso);
    }
    return promesa;
  }

  private async pedirConfirmada(
    dominio: string,
    modeloApi: string,
    variables: readonly VariablePanel[],
    lat: number,
    lon: number,
    antes: CorridaApi,
  ): Promise<SerieConCorrida> {
    let corrida = antes;
    for (let intento = 0; intento < INTENTOS; intento++) {
      const serie = await this.fuente.pedirSerie(modeloApi, lat, lon, variables);
      const despues = await this.corrida(dominio, true);
      if (mismaCorrida(corrida, despues)) return { serie, corrida: despues };
      corrida = despues;
    }
    throw new Error('La corrida cambió mientras se pedían los datos. Se vuelve a intentar en el próximo refresco.');
  }

  private guardar(clave: string, resultado: SerieConCorrida): void {
    this.guardadas.delete(clave);
    this.guardadas.set(clave, resultado);
    while (this.guardadas.size > MAXIMO_SERIES) {
      const masVieja = this.guardadas.keys().next().value;
      if (masVieja === undefined) break;
      this.guardadas.delete(masVieja);
    }
  }
}
