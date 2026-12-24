// Modelo propio de la Fase 8, etapa C: viento a 10 m en Rosario Aero. Lo calcula
// un trabajo programado aparte (repositorio tiempogl-trabajos) con 9 modelos
// globales de Open-Meteo y lo publica en el bucket R2. Es un cálculo de este
// sitio, no un pronóstico de las fuentes: se muestra al lado de ellas.

import { type Estacion } from './verificacion';
import { pedirJson } from './red';
import { HOST_DATOS, hora, lista, numero, numeroONulo, objeto, texto } from './trabajos';

/** Resultado de la compuerta de un día: el método contra el mejor modelo solo, mes por mes. */
export interface CompuertaDia {
  readonly pasa: boolean;
  /** Meses probados y meses en que el método le ganó al mejor modelo solo. */
  readonly meses: number;
  readonly ganados: number;
  /** Mejora media y la del peor mes, como fracción (0,059 es 5,9 %). */
  readonly mejoraMedia: number | null;
  readonly mejoraMinima: number | null;
  /** Primer y último mes probados, como AAAA-MM. */
  readonly desde: string | null;
  readonly hasta: string | null;
}

/** Ajuste de un día de anticipación. Si no pasa la compuerta, no tiene pesos y no se muestra. */
export interface DiaPropio {
  readonly dia: number;
  /** «regresion» o «promedio». */
  readonly metodo: string;
  /** Modelos de entrada de ese día, con el nombre de la API. */
  readonly modelos: readonly string[];
  /** Valor = constante + Σ peso · modelo, en km/h. */
  readonly constante: number | null;
  readonly pesos: ReadonlyMap<string, number> | null;
  /** El modelo de menor error en el entrenamiento: contra él se mide la mejora. */
  readonly mejorModelo: string | null;
  readonly pasa: boolean;
  readonly motivo: string | null;
  readonly compuerta: CompuertaDia;
}

export interface AjustePropio {
  /** Cuándo corrió el ajuste semanal. */
  readonly calculado: Date;
  /** False si el ajuste tiene más de 15 días: entonces la publicación no trae valores. */
  readonly vigente: boolean;
  /** Período de entrenamiento, en días UTC como AAAA-MM-DD, y estaciones usadas para elegir los modelos. */
  readonly entrenamiento: { readonly desde: string; readonly hasta: string; readonly dias: number; readonly estaciones: number };
  /** Días de anticipación, del 1 al 7. */
  readonly dias: readonly DiaPropio[];
}

export interface EntradaPropia {
  readonly modelo: string;
  readonly corrida: Date;
  /** Viento del modelo en esa hora, en km/h. */
  readonly valor: number;
}

export interface HoraPropia {
  readonly hora: Date;
  /** Día de anticipación: ⌈(hora − corrida más vieja de las entradas) / 24 h⌉, al menos 1. */
  readonly dia: number;
  /** Viento del modelo propio, en km/h. */
  readonly valor: number;
  readonly entradas: readonly EntradaPropia[];
}

export interface CorridaPropia {
  readonly modelo: string;
  readonly inicio: Date;
  /** Última hora con dato de esa corrida. */
  readonly fin: Date;
}

export interface ModeloPropio {
  /** Cuándo se publicó el archivo. */
  readonly publicado: Date;
  readonly estacion: Estacion;
  /** Variable, con el nombre de Open-Meteo, y sus unidades. */
  readonly variable: string;
  readonly unidades: string;
  readonly ajuste: AjustePropio;
  /** Corrida de cada modelo de entrada que se usó. */
  readonly corridas: readonly CorridaPropia[];
  /** Modelos de entrada sin corrida vigente en esta publicación. */
  readonly sinCorrida: readonly string[];
  /** Horas con valor, en orden. */
  readonly horas: readonly HoraPropia[];
}

const VERSION = 1;
const FECHA = /^\d{4}-\d\d-\d\d$/;
const MES = /^\d{4}-\d\d$/;

function conFormato(valor: unknown, que: string, formato: RegExp): string {
  const t = texto(valor, que);
  if (!formato.test(t)) throw new Error(`${que}: fecha no reconocida`);
  return t;
}

function mesONulo(valor: unknown, que: string): string | null {
  return valor === null ? null : conFormato(valor, que, MES);
}

function booleano(valor: unknown, que: string): boolean {
  if (typeof valor !== 'boolean') throw new Error(`${que}: no es verdadero o falso`);
  return valor;
}

function textoONulo(valor: unknown, que: string): string | null {
  return valor === null || valor === undefined ? null : texto(valor, que);
}

export function urlPropio(): string {
  return `${HOST_DATOS}/propio/rosario.json`;
}

function leerDia(valor: unknown, i: number): DiaPropio {
  const d = objeto(valor, `día ${String(i)}`);
  const c = objeto(d['compuerta'], 'compuerta');
  const pesos = d['pesos'] === null ? null : objeto(d['pesos'], 'pesos');
  return {
    dia: numero(d['dia'], 'dia'),
    metodo: texto(d['metodo'], 'metodo'),
    modelos: lista(d['modelos'], 'modelos').map((m) => texto(m, 'modelo')),
    constante: numeroONulo(d['constante'], 'constante'),
    pesos: pesos === null ? null : new Map(Object.entries(pesos).map(([m, w]) => [m, numero(w, `peso de ${m}`)])),
    mejorModelo: textoONulo(d['mejorModelo'], 'mejorModelo'),
    pasa: booleano(d['pasa'], 'pasa'),
    motivo: textoONulo(d['motivo'], 'motivo'),
    compuerta: {
      pasa: booleano(c['pasa'], 'compuerta.pasa'),
      meses: numero(c['meses'], 'meses'),
      ganados: numero(c['ganados'], 'ganados'),
      mejoraMedia: numeroONulo(c['mejoraMedia'], 'mejoraMedia'),
      mejoraMinima: numeroONulo(c['mejoraMinima'], 'mejoraMinima'),
      desde: mesONulo(c['desde'], 'compuerta.desde'),
      hasta: mesONulo(c['hasta'], 'compuerta.hasta'),
    },
  };
}

/** Lee propio/rosario.json. Lanza un error si no tiene la forma esperada. */
export function leerModeloPropio(datos: unknown): ModeloPropio {
  const o = objeto(datos, 'modelo propio');
  if (o['version'] !== VERSION) throw new Error('modelo propio: versión no reconocida');
  const e = objeto(o['estacion'], 'estación');
  const a = objeto(o['ajuste'], 'ajuste');
  const ent = objeto(a['entrenamiento'], 'entrenamiento');
  const dias = lista(a['dias'], 'dias').map(leerDia);
  dias.sort((x, y) => x.dia - y.dia);
  const horas = lista(o['horas'], 'horas').map((h, i) => {
    const f = objeto(h, `hora ${String(i)}`);
    return {
      hora: hora(f['hora'], 'hora'),
      dia: numero(f['dia'], 'dia'),
      valor: numero(f['valor'], 'valor'),
      entradas: lista(f['entradas'], 'entradas').map((x, j) => {
        const en = objeto(x, `entrada ${String(j)}`);
        return { modelo: texto(en['modelo'], 'modelo'), corrida: hora(en['corrida'], 'corrida'), valor: numero(en['valor'], 'valor') };
      }),
    };
  });
  horas.sort((x, y) => x.hora.getTime() - y.hora.getTime());
  return {
    publicado: hora(o['publicado'], 'publicado'),
    estacion: {
      oaci: texto(e['oaci'], 'oaci'),
      omm: numero(e['omm'], 'omm'),
      nombre: texto(e['nombre'], 'nombre'),
      lat: numero(e['lat'], 'lat'),
      lon: numero(e['lon'], 'lon'),
      alturaM: numero(e['alturaM'], 'alturaM'),
    },
    variable: texto(o['variable'], 'variable'),
    unidades: texto(o['unidades'], 'unidades'),
    ajuste: {
      calculado: hora(a['calculado'], 'calculado'),
      vigente: booleano(a['vigente'], 'vigente'),
      entrenamiento: {
        desde: conFormato(ent['desde'], 'entrenamiento.desde', FECHA),
        hasta: conFormato(ent['hasta'], 'entrenamiento.hasta', FECHA),
        dias: numero(ent['dias'], 'entrenamiento.dias'),
        estaciones: numero(ent['estaciones'], 'entrenamiento.estaciones'),
      },
      dias,
    },
    corridas: lista(o['corridas'], 'corridas').map((c, i) => {
      const r = objeto(c, `corrida ${String(i)}`);
      return { modelo: texto(r['modelo'], 'modelo'), inicio: hora(r['inicio'], 'inicio'), fin: hora(r['fin'], 'fin') };
    }),
    sinCorrida: lista(o['sinCorrida'], 'sinCorrida').map((m) => texto(m, 'modelo')),
    horas,
  };
}

export async function pedirModeloPropio(): Promise<ModeloPropio> {
  return leerModeloPropio(await pedirJson(urlPropio()));
}
