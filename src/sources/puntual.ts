// API de pronóstico por punto de Open-Meteo y metadatos de la corrida de cada modelo.

import type { VariablePronostico } from '../config';

const API_PRONOSTICO = 'https://api.open-meteo.com/v1/forecast';
const API_DATOS = 'https://api.open-meteo.com/data';

/** Días que se piden a la API: el máximo que acepta. Cada modelo llega hasta donde llega su corrida. */
const DIAS_PEDIDOS = 16;

/** Corrida que sirve la API para un modelo. */
export interface CorridaApi {
  readonly dominio: string;
  readonly horaCorrida: Date;
  /**
   * Primera hora que ya no es de esta corrida. Desde acá la API sigue con una
   * corrida anterior, sin decirlo en la respuesta (ver docs/spike.md, punto 10).
   */
  readonly finCorrida: Date;
}

interface MetaJson {
  last_run_initialisation_time?: unknown;
  data_end_time?: unknown;
}

function segundos(valor: unknown, campo: string): Date {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`meta.json sin ${campo}`);
  return new Date(valor * 1000);
}

export function parsearCorridaApi(dominio: string, json: unknown): CorridaApi {
  const datos = json as MetaJson;
  return {
    dominio,
    horaCorrida: segundos(datos.last_run_initialisation_time, 'last_run_initialisation_time'),
    finCorrida: segundos(datos.data_end_time, 'data_end_time'),
  };
}

/** URL de los metadatos de la corrida que sirve la API para un modelo. */
export function urlCorridaApi(dominio: string): string {
  return `${API_DATOS}/${dominio}/static/meta.json`;
}

/** Lee la corrida que sirve la API. Revalida con el servidor: el navegador no la toma de su caché sin preguntar. */
export async function pedirCorridaApi(dominio: string): Promise<CorridaApi> {
  const respuesta = await fetch(urlCorridaApi(dominio), { cache: 'no-cache' });
  if (!respuesta.ok) throw new Error(`Open-Meteo respondió ${String(respuesta.status)}`);
  return parsearCorridaApi(dominio, await respuesta.json());
}

/**
 * Decimales con que la API entrega cada variable. Medido el 22/12 sobre 270
 * valores (ver docs/spike.md, punto 11).
 */
export const DECIMALES_API: Readonly<Record<VariablePronostico, number>> = {
  precipitation: 1,
  cloud_cover: 0,
  cape: 0,
  wind_gusts_10m: 1,
  temperature_2m: 1,
};

/**
 * Redondea un valor leído del archivo como lo hace la API: multiplica en float32
 * y redondea las mitades lejos del cero. Así 20,049999 (20,05 en float32) da 20,1,
 * como la API, y no 20,0.
 */
export function redondearComoApi(valor: number, decimales: number): number {
  const factor = 10 ** decimales;
  const escalado = Math.fround(Math.fround(valor) * Math.fround(factor));
  return (Math.sign(escalado) * Math.floor(Math.abs(escalado) + 0.5)) / factor;
}

/**
 * URL de la serie horaria de un punto para un solo modelo, con los datos en las
 * unidades de las capas: °C, mm, %, J/kg y ráfagas en m/s. Con `elevation=nan` y
 * `cell_selection=nearest`, la API usa la celda más cercana sin corregir por altura.
 */
export function urlSeriePunto(dominio: string, lat: number, lon: number, variables: readonly string[]): string {
  const parametros = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    hourly: variables.join(','),
    models: dominio,
    elevation: 'nan',
    cell_selection: 'nearest',
    wind_speed_unit: 'ms',
    timeformat: 'unixtime',
    timezone: 'GMT',
    forecast_days: String(DIAS_PEDIDOS),
  });
  return `${API_PRONOSTICO}?${parametros.toString()}`;
}

/** Serie horaria de un punto para un modelo, tal como la entrega la API. */
export interface SeriePunto {
  readonly dominio: string;
  /** Centro de la celda que usó la API. */
  readonly lat: number;
  readonly lon: number;
  /** Horas UTC, en milisegundos. */
  readonly horas: readonly number[];
  readonly valores: Readonly<Partial<Record<VariablePronostico, readonly (number | null)[]>>>;
}

interface SerieJson {
  latitude?: unknown;
  longitude?: unknown;
  hourly?: Record<string, unknown>;
}

function numeroONulo(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

export function parsearSeriePunto(
  dominio: string,
  variables: readonly VariablePronostico[],
  json: unknown,
): SeriePunto {
  const datos = json as SerieJson;
  const { latitude, longitude, hourly } = datos;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || hourly === undefined) {
    throw new Error('respuesta de Open-Meteo sin latitude, longitude u hourly');
  }
  const tiempos = hourly['time'];
  if (!Array.isArray(tiempos)) throw new Error('respuesta de Open-Meteo sin horas');
  const horas = tiempos.map((t) => {
    if (typeof t !== 'number') throw new Error(`hora de Open-Meteo no reconocida: ${String(t)}`);
    return t * 1000;
  });
  const valores: Partial<Record<VariablePronostico, (number | null)[]>> = {};
  for (const variable of variables) {
    const columna = hourly[variable];
    if (!Array.isArray(columna) || columna.length !== horas.length) {
      throw new Error(`respuesta de Open-Meteo sin ${variable}`);
    }
    valores[variable] = columna.map(numeroONulo);
  }
  return { dominio, lat: latitude, lon: longitude, horas, valores };
}

export async function pedirSeriePunto(
  dominio: string,
  lat: number,
  lon: number,
  variables: readonly VariablePronostico[],
): Promise<SeriePunto> {
  const respuesta = await fetch(urlSeriePunto(dominio, lat, lon, variables));
  if (!respuesta.ok) throw new Error(`Open-Meteo respondió ${String(respuesta.status)}`);
  return parsearSeriePunto(dominio, variables, await respuesta.json());
}
