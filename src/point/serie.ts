// Armado de la tabla del panel a partir de las series de la API. Sin DOM.

import {
  type Dominio,
  esSinDato,
  type ModeloPronostico,
  type SinDato,
  type VariablePanel,
  type VariablePronostico,
} from '../config';
import type { CapaPanel } from '../layers';
import type { CorridaApi, SeriePunto } from '../sources/puntual';

const MS_HORA = 3_600_000;

/** Comienzo de la hora UTC en curso: el panel muestra desde acá. */
export function comienzoDeHora(ahora: number): number {
  return Math.floor(ahora / MS_HORA) * MS_HORA;
}

/** Redondea una coordenada a los decimales del punto elegido. */
export function redondearCoordenada(valor: number, decimales: number): number {
  const factor = 10 ** decimales;
  return Math.round(valor * factor) / factor;
}

/** Dominios que hay que pedir para una variable: uno por modelo, en el orden de los modelos. */
export function dominiosDeVariable(
  modelos: readonly ModeloPronostico[],
  variable: VariablePronostico,
): Dominio[] {
  return modelos.map((m) => m.dominios[variable]);
}

/** De qué dominio sale una variable del panel en un modelo, o por qué no hay dato. */
export function dominioDelPanel(modelo: ModeloPronostico, variable: VariablePanel): Dominio | SinDato {
  if (variable === 'precipitation_probability') return modelo.probabilidadPanel;
  if (variable === 'wind_speed_10m') return modelo.vientoPanel;
  return modelo.dominios[variable];
}

/** Variables que sirve cada dominio, según los modelos. Un pedido por dominio trae todas. */
export function variablesPorDominio(modelos: readonly ModeloPronostico[]): Map<string, VariablePanel[]> {
  const resultado = new Map<string, VariablePanel[]>();
  const agregar = (dominio: Dominio, variable: VariablePanel): void => {
    const lista = resultado.get(dominio.id) ?? [];
    if (!lista.includes(variable)) lista.push(variable);
    resultado.set(dominio.id, lista);
  };
  for (const modelo of modelos) {
    for (const [variable, dominio] of Object.entries(modelo.dominios) as [VariablePronostico, Dominio][]) {
      agregar(dominio, variable);
    }
    if (!esSinDato(modelo.probabilidadPanel)) agregar(modelo.probabilidadPanel, 'precipitation_probability');
    if (!esSinDato(modelo.vientoPanel)) agregar(modelo.vientoPanel, 'wind_speed_10m');
  }
  return resultado;
}

/**
 * Valores de una variable que son de la corrida informada y no anteriores a `desde`.
 * Las horas desde `finCorrida` se dejan afuera: la API las completa con una corrida
 * anterior.
 */
export function valoresDeLaCorrida(
  serie: SeriePunto,
  variable: VariablePanel,
  corrida: CorridaApi,
  desde: number,
): Map<number, number | null> {
  const inicio = Math.max(desde, corrida.horaCorrida.getTime());
  const fin = corrida.finCorrida.getTime();
  const columna = serie.valores[variable] ?? [];
  const valores = new Map<number, number | null>();
  serie.horas.forEach((hora, i) => {
    if (hora >= inicio && hora < fin) valores.set(hora, columna[i] ?? null);
  });
  return valores;
}

/** Horas de la tabla: todas las que tiene alguna columna, en orden. */
export function horasDeLaTabla(columnas: readonly ReadonlyMap<number, number | null>[]): number[] {
  const horas = new Set<number>();
  for (const columna of columnas) for (const hora of columna.keys()) horas.add(hora);
  return [...horas].sort((a, b) => a - b);
}

/** Última hora que es de la corrida. */
export function ultimaHoraDeLaCorrida(corrida: CorridaApi): Date {
  return new Date(corrida.finCorrida.getTime() - MS_HORA);
}

const formatos = new Map<number, Intl.NumberFormat>();

function formato(decimales: number): Intl.NumberFormat {
  let f = formatos.get(decimales);
  if (f === undefined) {
    f = new Intl.NumberFormat('es-AR', {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
      signDisplay: 'negative',
    });
    formatos.set(decimales, f);
  }
  return f;
}

/** Valor en la unidad mostrada de la capa, con sus decimales y coma decimal. */
export function formatearValor(capa: CapaPanel, valor: number): string {
  return formato(capa.decimales).format(capa.aUnidadMostrada(valor));
}

/** «32,935° S · 60,662° O». */
export function formatearCoordenadas(lat: number, lon: number): string {
  const f = formato(3);
  return `${f.format(Math.abs(lat))}° ${lat < 0 ? 'S' : 'N'} · ${f.format(Math.abs(lon))}° ${lon < 0 ? 'O' : 'E'}`;
}
