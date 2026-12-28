// Modelo propio en el sitio: cuándo se pide el archivo, qué horas se muestran,
// qué problemas se avisan y los textos que lo describen. El cálculo lo hace el
// trabajo programado (ver sources/propio.ts).

import { ENTRADAS_MODELO_PROPIO, REFRESCO_PROPIO_MS } from '../config';
import { propioViejo, type ProblemaFuente } from '../estado/fuentes';
import { type DiaPropio, type HoraPropia, type ModeloPropio, pedirModeloPropio } from '../sources/propio';
import { formatearDiaHora, formatearDistancia } from '../timeline/formato';
import { ArchivoDelTrabajo } from './archivo';

/** Qué parte de la fuente nombra el aviso de fuentes. */
const PARTE = 'viento en Rosario Aero';

/** El archivo del modelo propio. Lo pide el panel, solo en Rosario y con el viento. */
export class DatosPropio extends ArchivoDelTrabajo<ModeloPropio> {
  constructor(bajar: () => Promise<ModeloPropio> = pedirModeloPropio, reloj: () => number = Date.now) {
    super(bajar, reloj, REFRESCO_PROPIO_MS);
  }

  /** Para el aviso de fuentes: el archivo no se pudo leer o la última publicación es vieja. */
  problemas(ahora: number): ProblemaFuente[] {
    const e = this.estado;
    if (e.estado === 'error') return [{ fuente: 'propio', estado: 'caida', parte: PARTE, detalle: e.error }];
    if (e.estado !== 'listo') return [];
    if (e.falla !== null) {
      return [{ fuente: 'propio', estado: 'caida', parte: PARTE, detalle: `${e.falla}; se muestra la publicación anterior` }];
    }
    const { publicado } = e.datos;
    if (!propioViejo(ahora, publicado)) return [];
    return [
      {
        fuente: 'propio',
        estado: 'vieja',
        parte: PARTE,
        detalle: `la última publicación es del ${formatearDiaHora(publicado)} (${formatearDistancia(new Date(ahora), publicado)})`,
      },
    ];
  }
}

/** Días de anticipación que pasaron la compuerta en el último ajuste. Sin ajuste vigente, ninguno. */
export function diasQuePasan(m: ModeloPropio): Set<number> {
  if (!m.ajuste.vigente) return new Set();
  return new Set(m.ajuste.dias.filter((d) => d.pasa).map((d) => d.dia));
}

/**
 * Horas que se muestran, desde `desde`: solo las de días que pasan la compuerta.
 * Lo decide el sitio con el ajuste, aunque el archivo traiga otras horas.
 */
export function horasPropias(m: ModeloPropio, desde: number): Map<number, HoraPropia> {
  const pasan = diasQuePasan(m);
  const horas = new Map<number, HoraPropia>();
  for (const h of m.horas) {
    if (h.hora.getTime() >= desde && pasan.has(h.dia)) horas.set(h.hora.getTime(), h);
  }
  return horas;
}

/** Nombre para mostrar de un modelo de entrada. */
export function nombreEntrada(modelo: string): string {
  return ENTRADAS_MODELO_PROPIO[modelo] ?? modelo;
}

const ENTEROS = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const PESO = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const CONSTANTE = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: 'exceptZero',
});
const PORCENTAJE = new Intl.NumberFormat('es-AR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MES = new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Viento en km/h, redondeado como las columnas de los modelos: «12». */
export function formatearKmh(valor: number): string {
  return ENTEROS.format(Math.round(valor));
}

/** Mejora como porcentaje con un decimal: 0,0589 → «5,9 %». */
export function formatearMejora(fraccion: number): string {
  return PORCENTAJE.format(fraccion);
}

/** «2024-06» → «junio de 2024». */
export function formatearMes(mes: string): string {
  const [anio = 0, numero = 1] = mes.split('-').map(Number);
  return MES.format(new Date(Date.UTC(anio, numero - 1, 1)));
}

const NOMBRES_METODO: Readonly<Record<string, string>> = {
  promedio: 'Promedio',
  regresion: 'Regresión',
  sesgo_hora: 'Promedio con sesgo por hora',
  ocf: 'Promedio con sesgo y pesos por hora',
  regresion_hora: 'Regresión con constante por hora',
};

/** Nombre para mostrar de un método: «Regresión», «Promedio con sesgo por hora», etc. */
export function nombreMetodo(metodo: string): string {
  return NOMBRES_METODO[metodo] ?? metodo;
}

/** Un valor por hora UTC como texto: «0,42» si no cambia con la hora, «0,08 a 0,21» si cambia. */
function rango(valores: readonly number[], formato: Intl.NumberFormat): string {
  const menor = formato.format(Math.min(...valores));
  const mayor = formato.format(Math.max(...valores));
  return menor === mayor ? menor : `${menor} a ${mayor}`;
}

function media(valores: readonly number[]): number {
  return valores.reduce((a, b) => a + b, 0) / valores.length;
}

/**
 * Modelos y pesos de un día que pasa, de mayor a menor peso: «ICON 0,42 · GFS 0,18 · … · constante −1,0 km/h».
 * Lo que cambia con la hora UTC va como rango: «constante de −1,2 a +0,8 km/h según la hora».
 */
export function textoPesos(dia: DiaPropio): string {
  if (dia.pesos === null) return '';
  const pesos = [...dia.pesos.entries()].sort((a, b) => media(b[1]) - media(a[1]));
  const partes = pesos.map(([m, w]) => `${nombreEntrada(m)} ${rango(w, PESO)}`);
  const c = dia.constante;
  if (c !== null && c.some((x) => x !== 0)) {
    const texto = rango(c, CONSTANTE);
    partes.push(texto.includes(' a ') ? `constante de ${texto} km/h según la hora` : `constante ${texto} km/h`);
  }
  return partes.join(' · ');
}

/** Hora UTC de una corrida: «24/12 06 UTC». */
function rotuloCorrida(t: number): string {
  const iso = new Date(t).toISOString();
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 13)} UTC`;
}

/**
 * Corridas agrupadas, con la de la mayoría al final como «el resto»:
 * «GEM 24/12 00 UTC; el resto 24/12 06 UTC», o «todas del 24/12 06 UTC».
 */
export function textoCorridas(pares: readonly { readonly modelo: string; readonly corrida: Date }[]): string {
  const porCorrida = new Map<number, string[]>();
  for (const e of pares) {
    const lista = porCorrida.get(e.corrida.getTime()) ?? [];
    lista.push(nombreEntrada(e.modelo));
    porCorrida.set(e.corrida.getTime(), lista);
  }
  const [mayoria, ...otras] = [...porCorrida.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
  if (mayoria === undefined) return '';
  if (otras.length === 0) return `todas del ${rotuloCorrida(mayoria[0])}`;
  const distintas = otras.map(([t, modelos]) => `${modelos.join(', ')} ${rotuloCorrida(t)}`).join('; ');
  return `${distintas}; el resto ${rotuloCorrida(mayoria[0])}`;
}

/** «Día 2 · corridas de entrada: GEM 24/12 00 UTC; el resto 24/12 06 UTC». */
export function textoCorridasDeLaHora(h: HoraPropia): string {
  const corridas = textoCorridas(h.entradas);
  return corridas === '' ? `Día ${String(h.dia)}` : `Día ${String(h.dia)} · corridas de entrada: ${corridas}`;
}

/** Corridas de entrada de toda la publicación: «Corridas de entrada: GEM 24/12 00 UTC; el resto 24/12 06 UTC». */
export function textoCorridasDeEntrada(m: ModeloPropio): string {
  const corridas = textoCorridas(m.corridas.map((c) => ({ modelo: c.modelo, corrida: c.inicio })));
  return corridas === '' ? 'Sin corridas de entrada.' : `Corridas de entrada: ${corridas}.`;
}
