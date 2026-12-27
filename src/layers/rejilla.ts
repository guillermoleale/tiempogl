// Grilla de un archivo que publica el trabajo programado: formato
// «tiempogl-rejilla-1», descrito al comienzo de trabajos/wrf.py en el
// repositorio tiempogl-trabajos. Una cabecera JSON con la grilla y la proyección,
// y un entero de 16 bits por celda, fila por fila de sur a norte. Primero van los
// bytes bajos de todas las celdas y después los altos.
//
// Dos grillas: la del WRF del SMN, en Lambert conforme y en metros, y la del
// modelo propio, en grados de latitud y longitud (`proyeccion.tipo` «latlon»).
//
// Todo se lee en la grilla original, celda por celda: un punto toma el valor de
// la celda que lo contiene, sin interpolar con las vecinas.

import { crearLambert, type Lambert, type ProyeccionLambert } from './lambert';
import type { ContornoCelda, EscalaOm } from './om';
import { hora, numero, objeto } from '../sources/trabajos';

const FORMATO = 'tiempogl-rejilla-1';

export interface CabeceraRejilla {
  readonly variable: string;
  readonly unidad: string;
  readonly corrida: Date;
  readonly validez: Date;
  /** Columnas (oeste a este) y filas (sur a norte). */
  readonly nx: number;
  readonly ny: number;
  /**
   * Centro de la primera celda y paso: en metros de la proyección (Lambert), o
   * en grados de longitud (x) y latitud (y).
   */
  readonly x0: number;
  readonly y0: number;
  readonly dx: number;
  readonly dy: number;
  /** Lambert conforme, o null si la grilla está en grados. */
  readonly proyeccion: ProyeccionLambert | null;
  /** Cada celda guarda el valor multiplicado por este número: 100 son centésimas. */
  readonly divisor: number;
  /** Entero que marca una celda sin dato. */
  readonly sinDato: number;
}

/** Paso entre grados y las coordenadas de la grilla. */
export interface Plano {
  /** Coordenadas [x, y] de la grilla de un punto en grados. */
  readonly aPlano: (lat: number, lon: number) => [number, number];
  /** Grados [lat, lon] de un punto de la grilla. */
  readonly aGrados: (x: number, y: number) => [number, number];
}

const PLANO_GRADOS: Plano = {
  aPlano: (lat, lon) => [lon, lat],
  aGrados: (x, y) => [y, x],
};

export interface Rejilla {
  readonly cabecera: CabeceraRejilla;
  readonly enteros: Int16Array;
  readonly plano: Plano;
  /** La proyección, si la grilla está en Lambert: el dibujo de los tiles usa sus partes. */
  readonly lambert: Lambert | null;
}

/** Columna y fila de una celda. */
export interface Celda {
  readonly i: number;
  readonly j: number;
}

function leerProyeccion(valor: unknown): ProyeccionLambert | null {
  const p = objeto(valor, 'proyección');
  if (p['tipo'] === 'latlon') return null;
  if (p['tipo'] !== 'lambert_conformal_conic') throw new Error(`proyección no reconocida: ${String(p['tipo'])}`);
  const paralelos = p['paralelos'];
  if (!Array.isArray(paralelos) || paralelos.length !== 2) throw new Error('paralelos: no son dos');
  return {
    paralelos: [numero(paralelos[0], 'paralelo 1'), numero(paralelos[1], 'paralelo 2')],
    meridianoCentral: numero(p['meridianoCentral'], 'meridiano central'),
    latitudOrigen: numero(p['latitudOrigen'], 'latitud de origen'),
    radioTierra: numero(p['radioTierra'], 'radio de la Tierra'),
  };
}

function leerCabecera(datos: unknown): CabeceraRejilla {
  const o = objeto(datos, 'cabecera de la grilla');
  if (o['formato'] !== FORMATO) throw new Error(`formato de grilla no reconocido: ${String(o['formato'])}`);
  const escala = numero(o['escala'], 'escala');
  const divisor = Math.round(1 / escala);
  if (divisor < 1 || Math.abs(divisor * escala - 1) > 1e-9)
    throw new Error(`escala de la grilla no reconocida: ${String(escala)}`);
  const nx = numero(o['nx'], 'nx');
  const ny = numero(o['ny'], 'ny');
  if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 1 || ny < 1)
    throw new Error('tamaño de la grilla no válido');
  return {
    variable: typeof o['variable'] === 'string' ? o['variable'] : '',
    unidad: typeof o['unidad'] === 'string' ? o['unidad'] : '',
    corrida: hora(o['corrida'], 'corrida'),
    validez: hora(o['validez'], 'validez'),
    nx,
    ny,
    x0: numero(o['x0'], 'x0'),
    y0: numero(o['y0'], 'y0'),
    dx: numero(o['dx'], 'dx'),
    dy: numero(o['dy'], 'dy'),
    proyeccion: leerProyeccion(o['proyeccion']),
    divisor,
    sinDato: numero(o['sinDato'], 'sinDato'),
  };
}

/** Lee un archivo ya descomprimido. Lanza un error si no tiene la forma esperada. */
export function leerRejilla(bytes: Uint8Array): Rejilla {
  if (bytes.length < 4) throw new Error('archivo de grilla vacío');
  const largo = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true);
  const cabecera = leerCabecera(JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + largo))));
  const n = cabecera.nx * cabecera.ny;
  const datos = bytes.subarray(4 + largo);
  if (datos.length !== 2 * n) {
    throw new Error(`la grilla trae ${String(datos.length)} bytes de datos en lugar de ${String(2 * n)}`);
  }
  const enteros = new Int16Array(n);
  for (let k = 0; k < n; k++) enteros[k] = (datos[k] ?? 0) | ((datos[n + k] ?? 0) << 8);
  const lambert = cabecera.proyeccion === null ? null : crearLambert(cabecera.proyeccion);
  const plano: Plano =
    lambert === null
      ? PLANO_GRADOS
      : { aPlano: (lat, lon) => lambert.aMetros(lat, lon), aGrados: (x, y) => lambert.aGrados(x, y) };
  return { cabecera, enteros, plano, lambert };
}

/** Celda que contiene un punto, o null si cae fuera de la grilla. */
export function celdaEn(r: Rejilla, lat: number, lon: number): Celda | null {
  const { nx, ny, x0, y0, dx, dy } = r.cabecera;
  const [x, y] = r.plano.aPlano(lat, lon);
  const i = Math.round((x - x0) / dx);
  const j = Math.round((y - y0) / dy);
  return i < 0 || i >= nx || j < 0 || j >= ny ? null : { i, j };
}

/** Valor de una celda en las unidades del SMN, o null si no tiene dato. */
export function valorCelda(r: Rejilla, celda: Celda): number | null {
  const entero = r.enteros[celda.j * r.cabecera.nx + celda.i];
  return entero === undefined || entero === r.cabecera.sinDato ? null : entero / r.cabecera.divisor;
}

/** Contorno de una celda, como anillo cerrado de [lon, lat]. */
export function contornoCelda(r: Rejilla, celda: Celda): ContornoCelda {
  const { x0, y0, dx, dy } = r.cabecera;
  const oeste = x0 + (celda.i - 0.5) * dx;
  const este = x0 + (celda.i + 0.5) * dx;
  const sur = y0 + (celda.j - 0.5) * dy;
  const norte = y0 + (celda.j + 0.5) * dy;
  const esquinas: [number, number][] = [
    [oeste, sur],
    [este, sur],
    [este, norte],
    [oeste, norte],
    [oeste, sur],
  ];
  return esquinas.map(([x, y]) => {
    const [lat, lon] = r.plano.aGrados(x, y);
    return [lon, lat] as const;
  });
}

/** Rectángulo [oeste, sur, este, norte] en grados que contiene toda la grilla. */
export function limitesRejilla(r: Rejilla): [number, number, number, number] {
  const { nx, ny, x0, y0, dx, dy } = r.cabecera;
  const xOeste = x0 - dx / 2;
  const xEste = x0 + (nx - 0.5) * dx;
  const ySur = y0 - dy / 2;
  const yNorte = y0 + (ny - 0.5) * dy;
  const PASOS = 64;
  let oeste = Infinity;
  let sur = Infinity;
  let este = -Infinity;
  let norte = -Infinity;
  const sumar = (x: number, y: number): void => {
    const [lat, lon] = r.plano.aGrados(x, y);
    oeste = Math.min(oeste, lon);
    este = Math.max(este, lon);
    sur = Math.min(sur, lat);
    norte = Math.max(norte, lat);
  };
  // Los bordes de la grilla son curvas en grados: se recorren en tramos.
  for (let k = 0; k <= PASOS; k++) {
    const x = xOeste + ((xEste - xOeste) * k) / PASOS;
    const y = ySur + ((yNorte - ySur) * k) / PASOS;
    sumar(x, ySur);
    sumar(x, yNorte);
    sumar(xOeste, y);
    sumar(xEste, y);
  }
  return [oeste, sur, este, norte];
}

/**
 * Color de cada entero posible, como RGBA en un Uint32 (bytes en ese orden en
 * memoria). Usa las franjas de la escala: desde el corte incluido hasta el
 * siguiente, con el primer color debajo del primer corte. Sin dato: transparente.
 */
export function armarColores(escala: EscalaOm, divisor: number, sinDato: number): Uint32Array {
  const colores = new Uint32Array(65536);
  const franjas = escala.franjas;
  let f = 0;
  for (let entero = -32768; entero <= 32767; entero++) {
    const valor = entero / divisor;
    while (f + 1 < franjas.length && valor >= (franjas[f + 1]?.desde ?? Infinity)) f++;
    const [r, g, b, a] = franjas[f]?.rgba ?? [0, 0, 0, 0];
    colores[entero + 32768] = (r | (g << 8) | (b << 16) | (Math.round(a * 255) << 24)) >>> 0;
  }
  colores[sinDato + 32768] = 0;
  return colores;
}

/**
 * Píxeles de un tile de Web Mercator (z/x/y) de `tam` × `tam`, como RGBA. Cada
 * píxel toma el color de la celda que contiene su centro; fuera de la grilla
 * queda transparente.
 */
export function dibujarTile(
  r: Rejilla,
  colores: Uint32Array,
  z: number,
  x: number,
  y: number,
  tam: number,
): Uint32Array<ArrayBuffer> {
  const { nx, ny, x0, y0, dx, dy } = r.cabecera;
  const { enteros, lambert } = r;
  const pixeles = new Uint32Array(tam * tam);
  const total = tam * 2 ** z;
  const latitud = (f: number): number =>
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y * tam + f + 0.5)) / total))) * 180) / Math.PI;
  if (lambert === null) {
    // Grilla en grados: la columna sale de la longitud del píxel y la fila, de su latitud.
    const columnas = new Int32Array(tam);
    for (let c = 0; c < tam; c++) columnas[c] = Math.round((((x * tam + c + 0.5) / total) * 360 - 180 - x0) / dx);
    for (let f = 0; f < tam; f++) {
      const j = Math.round((latitud(f) - y0) / dy);
      if (j < 0 || j >= ny) continue;
      for (let c = 0; c < tam; c++) {
        const i = columnas[c] ?? -1;
        if (i < 0 || i >= nx) continue;
        pixeles[f * tam + c] = colores[(enteros[j * nx + i] ?? 0) + 32768] ?? 0;
      }
    }
    return pixeles;
  }
  const senos = new Float64Array(tam);
  const cosenos = new Float64Array(tam);
  for (let c = 0; c < tam; c++) {
    const theta = lambert.theta(((x * tam + c + 0.5) / total) * 360 - 180);
    senos[c] = Math.sin(theta);
    cosenos[c] = Math.cos(theta);
  }
  for (let f = 0; f < tam; f++) {
    const rho = lambert.rho(latitud(f));
    const fila = f * tam;
    for (let c = 0; c < tam; c++) {
      const i = Math.round((rho * (senos[c] ?? 0) - x0) / dx);
      const j = Math.round((lambert.rho0 - rho * (cosenos[c] ?? 0) - y0) / dy);
      if (i < 0 || i >= nx || j < 0 || j >= ny) continue;
      pixeles[fila + c] = colores[(enteros[j * nx + i] ?? 0) + 32768] ?? 0;
    }
  }
  return pixeles;
}
