// Modelo propio de la Fase 8, etapa C: viento a 10 m en Rosario Aero. Lo calcula
// un trabajo programado aparte (repositorio tiempogl-trabajos) con 9 modelos
// globales de Open-Meteo y lo publica en el bucket R2. Es un cálculo de este
// sitio, no un pronóstico de las fuentes: se muestra al lado de ellas.

import { type Estacion } from './verificacion';
import { pedirJson } from './red';
import { HOST_DATOS, hora, lista, numero, numeroONulo, objeto, texto } from './trabajos';

/** La compuerta en uno de los dos bordes del día (ajuste de la versión 2). */
export interface BordeCompuerta {
  /** «cercano»: el comienzo del día, con los pronósticos del día N − 1; «lejano»: el final, con los del día N. */
  readonly borde: string;
  readonly meses: number;
  readonly ganados: number;
  readonly mejoraMedia: number | null;
  readonly mejoraMinima: number | null;
}

/** Resultado de la compuerta de un día: el método contra el mejor modelo solo, mes por mes. */
export interface CompuertaDia {
  readonly pasa: boolean;
  /** Meses probados y meses en que el método le ganó al mejor modelo solo. */
  readonly meses: number;
  readonly ganados: number;
  /** Mejora media y la del peor mes, como fracción (0,059 es 5,9 %). En la versión 2, las del peor borde. */
  readonly mejoraMedia: number | null;
  readonly mejoraMinima: number | null;
  /** Primer y último mes probados, como AAAA-MM. */
  readonly desde: string | null;
  readonly hasta: string | null;
  /** Cada borde del día, en la versión 2. Vacío en la versión 1. */
  readonly bordes: readonly BordeCompuerta[];
}

/** Horas UTC de un día: la constante y cada peso traen un valor por hora. */
export const HORAS_DEL_DIA = 24;

/** Ajuste de un día de anticipación. Si no pasa la compuerta, no tiene pesos y no se muestra. */
export interface DiaPropio {
  readonly dia: number;
  /** «promedio», «regresion», «sesgo_hora», «ocf» o «regresion_hora». */
  readonly metodo: string;
  /** Modelos de entrada de ese día, con el nombre de la API. */
  readonly modelos: readonly string[];
  /**
   * Valor = constante + Σ peso · modelo, en km/h, con los de la hora UTC de la hora de validez: 24 valores,
   * uno por hora. En un ajuste de la versión 1 son el mismo en todas las horas.
   */
  readonly constante: readonly number[] | null;
  readonly pesos: ReadonlyMap<string, readonly number[]> | null;
  /** El modelo de menor error en el entrenamiento: contra él se mide la mejora. */
  readonly mejorModelo: string | null;
  readonly pasa: boolean;
  readonly motivo: string | null;
  readonly compuerta: CompuertaDia;
}

export interface AjustePropio {
  /**
   * 1: compuerta con las 7 estaciones juntas y los pronósticos de N × 24 h antes (hasta el 28/12/2026).
   * 2: compuerta en Rosario Aero sola, al comienzo y al final de cada día, con métodos por hora UTC.
   */
  readonly version: 1 | 2;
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

// Versión del archivo. La forma del ajuste que lleva adentro la dice la versión del ajuste (1 o 2).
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

/** Un valor por hora UTC: la lista de 24 de la versión 2, o el número de la versión 1 repetido. */
function porHora(valor: unknown, que: string, version: 1 | 2): number[] {
  if (version === 1) return new Array<number>(HORAS_DEL_DIA).fill(numero(valor, que));
  const valores = lista(valor, que).map((v) => numero(v, que));
  if (valores.length !== HORAS_DEL_DIA) throw new Error(`${que}: no trae un valor por hora`);
  return valores;
}

const ORDEN_BORDES = ['cercano', 'lejano'];

function leerBordes(valor: unknown): BordeCompuerta[] {
  if (valor === undefined) return [];
  return Object.entries(objeto(valor, 'bordes'))
    .map(([borde, b]) => {
      const x = objeto(b, `borde ${borde}`);
      return {
        borde,
        meses: numero(x['meses'], 'meses'),
        ganados: numero(x['ganados'], 'ganados'),
        mejoraMedia: numeroONulo(x['mejoraMedia'], 'mejoraMedia'),
        mejoraMinima: numeroONulo(x['mejoraMinima'], 'mejoraMinima'),
      };
    })
    .sort((a, b) => ORDEN_BORDES.indexOf(a.borde) - ORDEN_BORDES.indexOf(b.borde));
}

function leerDia(valor: unknown, i: number, version: 1 | 2): DiaPropio {
  const d = objeto(valor, `día ${String(i)}`);
  const c = objeto(d['compuerta'], 'compuerta');
  const pesos = d['pesos'] === null ? null : objeto(d['pesos'], 'pesos');
  return {
    dia: numero(d['dia'], 'dia'),
    metodo: texto(d['metodo'], 'metodo'),
    modelos: lista(d['modelos'], 'modelos').map((m) => texto(m, 'modelo')),
    constante: d['constante'] === null ? null : porHora(d['constante'], 'constante', version),
    pesos: pesos === null ? null : new Map(Object.entries(pesos).map(([m, w]) => [m, porHora(w, `peso de ${m}`, version)])),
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
      bordes: version === 2 ? leerBordes(c['bordes']) : [],
    },
  };
}

/** Versión del ajuste. El índice del mapa la lleva desde la versión 2: sin ella, es la 1. */
export function versionAjuste(valor: unknown): 1 | 2 {
  if (valor === undefined || valor === 1) return 1;
  if (valor === 2) return 2;
  throw new Error('ajuste: versión no reconocida');
}

/** Lee propio/rosario.json. Lanza un error si no tiene la forma esperada. */
export function leerModeloPropio(datos: unknown): ModeloPropio {
  const o = objeto(datos, 'modelo propio');
  if (o['version'] !== VERSION) throw new Error('modelo propio: versión no reconocida');
  const e = objeto(o['estacion'], 'estación');
  const a = objeto(o['ajuste'], 'ajuste');
  const version = versionAjuste(a['version']);
  const ent = objeto(a['entrenamiento'], 'entrenamiento');
  const dias = lista(a['dias'], 'dias').map((d, i) => leerDia(d, i, version));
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
      version,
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
