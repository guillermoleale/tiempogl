// Cliente de NASA GIBS (WMTS, EPSG:3857). Sin key, con CORS abierto.
// Verificado en la Fase 0: ver docs/spike.md.

const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
const ESCALAS = 'https://gibs.earthdata.nasa.gov/colormaps/v1.3';

/** Lo que GIBS necesita para servir una capa. */
export interface ProductoGibs {
  /** Identificador de la capa en GIBS, por ejemplo GOES-East_ABI_GeoColor. */
  readonly id: string;
  /** TileMatrixSet de la capa en EPSG:3857. */
  readonly tileMatrixSet: string;
  readonly zoomMaximo: number;
}

/** Hora en el formato que usa GIBS: 2026-12-22T17:20:00Z. */
export function horaGibs(hora: Date): string {
  return hora.toISOString().slice(0, 19) + 'Z';
}

/** Plantilla de tiles de una hora exacta. Nunca se usa `default`: no dice de qué hora es la imagen. */
export function plantillaTiles(producto: ProductoGibs, hora: Date): string {
  return `${GIBS}/${producto.id}/default/${horaGibs(hora)}/${producto.tileMatrixSet}/{z}/{y}/{x}.png`;
}

/** Hora contenida en una URL de tile de GIBS, o null si no la tiene. */
export function horaDeUrlTile(url: string): string | null {
  return /\/default\/(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\//.exec(url)?.[1] ?? null;
}

function duracionIsoMs(periodo: string): number {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(periodo);
  if (!m) throw new Error(`Período de GIBS no reconocido: ${periodo}`);
  return (Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60_000;
}

/**
 * Lee el <Domain> de DescribeDomains y devuelve las horas publicadas, en ms UTC.
 * El dominio es una lista separada por comas de horas sueltas o de intervalos
 * «inicio/fin/período», por ejemplo «2026-12-22T13:40:00Z/2026-12-22T16:20:00Z/PT10M».
 */
export function parsearDominios(xml: string): number[] {
  const dominio = /<Domain>([^<]*)<\/Domain>/.exec(xml)?.[1]?.trim();
  if (dominio === undefined) throw new Error('DescribeDomains sin <Domain>');
  if (dominio === '') return [];
  const horas: number[] = [];
  for (const parte of dominio.split(',')) {
    const [inicio, fin, periodo] = parte.trim().split('/');
    if (inicio === undefined) continue;
    const desde = Date.parse(inicio);
    if (Number.isNaN(desde)) throw new Error(`Hora de GIBS no reconocida: ${inicio}`);
    if (fin === undefined || periodo === undefined) {
      horas.push(desde);
      continue;
    }
    const hasta = Date.parse(fin);
    const paso = duracionIsoMs(periodo);
    for (let t = desde; t <= hasta; t += paso) horas.push(t);
  }
  return horas;
}

/** Horas publicadas de un producto entre dos instantes. DescribeDomains está al día; GetCapabilities no. */
export async function pedirHorasPublicadas(producto: ProductoGibs, desde: Date, hasta: Date): Promise<number[]> {
  const url = `${GIBS}/1.0.0/${producto.id}/default/${producto.tileMatrixSet}/all/${horaGibs(desde)}--${horaGibs(hasta)}.xml`;
  const respuesta = await fetch(url);
  if (!respuesta.ok) throw new Error(`GIBS respondió ${String(respuesta.status)}`);
  return parsearDominios(await respuesta.text());
}

/** Una franja de color de la escala de GIBS. */
export interface FranjaEscala {
  readonly rgb: readonly [number, number, number];
  /** Rango de valores de la franja, tal como lo da GIBS («-92.0 – -91.0»). */
  readonly rango: string;
  /** Límite inferior de la franja, o null si GIBS no lo da. */
  readonly desde: number | null;
}

export interface EscalaGibs {
  readonly titulo: string;
  readonly unidades: string;
  readonly minimo: string;
  readonly maximo: string;
  readonly franjas: readonly FranjaEscala[];
}

function atributos(etiqueta: string): Record<string, string> {
  const valores: Record<string, string> = {};
  for (const m of etiqueta.matchAll(/(\w+)="([^"]*)"/g)) {
    if (m[1] !== undefined && m[2] !== undefined) valores[m[1]] = decodificar(m[2]);
  }
  return valores;
}

function decodificar(texto: string): string {
  return texto.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

/**
 * Lee una escala de colores de GIBS (ColorMap v1.3) y devuelve su leyenda.
 * Se toma el primer <ColorMap> con <Legend>; se descartan las entradas sin dato.
 */
export function parsearEscala(xml: string): EscalaGibs {
  const bloque = /<ColorMap\b([^>]*)>([\s\S]*?)<\/ColorMap>/.exec(xml);
  if (!bloque?.[1] || !bloque[2]) throw new Error('Escala de GIBS sin <ColorMap>');
  const mapa = atributos(bloque[1]);
  const leyenda = /<Legend\b([^>]*)>([\s\S]*?)<\/Legend>/.exec(bloque[2]);
  if (!leyenda?.[1] || !leyenda[2]) throw new Error('Escala de GIBS sin <Legend>');
  const encabezado = atributos(leyenda[1]);
  const franjas: FranjaEscala[] = [];
  for (const m of leyenda[2].matchAll(/<LegendEntry\b([^>]*)\/>/g)) {
    const e = atributos(m[1] ?? '');
    const partes = (e['rgb'] ?? '').split(',').map(Number);
    const rango = e['tooltip'] ?? '';
    if (partes.length !== 3 || partes.some(Number.isNaN)) continue;
    const desde = /^\s*(-?\d+(?:\.\d+)?)\s*–/.exec(rango)?.[1];
    if (desde === undefined && !rango.startsWith('>')) continue; // «Outside Disk» y otras entradas sin dato
    franjas.push({
      rgb: [partes[0] ?? 0, partes[1] ?? 0, partes[2] ?? 0],
      rango,
      desde: desde === undefined ? null : Number(desde),
    });
  }
  return {
    titulo: mapa['title'] ?? '',
    unidades: mapa['units'] ?? '',
    minimo: encabezado['minLabel'] ?? '',
    maximo: encabezado['maxLabel'] ?? '',
    franjas,
  };
}

/** Pide y lee una escala de colores publicada por GIBS. */
export async function pedirEscala(nombre: string): Promise<EscalaGibs> {
  const respuesta = await fetch(`${ESCALAS}/${nombre}.xml`);
  if (!respuesta.ok) throw new Error(`GIBS respondió ${String(respuesta.status)}`);
  return parsearEscala(await respuesta.text());
}
