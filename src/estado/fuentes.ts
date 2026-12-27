// Estado de cada fuente: caída o con datos viejos. Lógica pura, sin DOM ni red;
// la hora de ahora se pasa como argumento.

import { FACTOR_CORRIDA_VIEJA, IMAGEN_VIEJA_MS, PROPIO_VIEJO_MS, RAYOS_VIEJOS_MS, VERIFICACION_VIEJA_MS } from '../config';
import type { MetadatosCorrida } from '../sources/openmeteo';

export type IdFuente = 'mapa-base' | 'gibs' | 'rayos' | 's3' | 'wrf' | 'api' | 'verificacion' | 'propio';

/** Caída: no respondió o respondió con error. Vieja: responde, pero sin datos nuevos. */
export type EstadoFuente = 'caida' | 'vieja';

export interface ProblemaFuente {
  readonly fuente: IdFuente;
  readonly estado: EstadoFuente;
  /** Qué parte de la fuente: «ECMWF IFS», «horas publicadas». */
  readonly parte: string;
  /** Qué pasó: «no respondió en 15 s». */
  readonly detalle: string;
}

/** Nombre de cada fuente, qué deja de andar si se cae y qué sigue andando. */
export const FUENTES: Readonly<
  Record<IdFuente, { readonly nombre: string; readonly falta: string; readonly vieja: string; readonly sigue: string }>
> = {
  'mapa-base': {
    nombre: 'Mapa base (OpenFreeMap)',
    falta: 'Se ve un fondo liso, sin calles, rutas ni nombres.',
    vieja: 'El mapa base puede no estar al día.',
    sigue: 'El satélite, los rayos, el pronóstico en el mapa y el panel por punto siguen funcionando.',
  },
  gibs: {
    nombre: 'Satélite (NASA GIBS)',
    falta: 'Pueden faltar las imágenes de satélite o su escala de colores.',
    vieja: 'Las imágenes de satélite no están al día.',
    sigue: 'Los rayos, el pronóstico en el mapa y el panel por punto siguen funcionando.',
  },
  rayos: {
    nombre: 'Rayos (GLM de NOAA, armados por este sitio)',
    falta: 'No se muestran los rayos.',
    vieja: 'Los rayos no están al día: el trabajo que los arma no corrió hace rato.',
    sigue: 'El satélite, el pronóstico en el mapa y el panel por punto siguen funcionando.',
  },
  s3: {
    nombre: 'Capas de pronóstico (archivos de Open-Meteo)',
    falta: 'Faltan las capas de pronóstico de esos modelos en el mapa.',
    vieja: 'El mapa muestra la última corrida publicada, que no es reciente.',
    sigue: 'El satélite, los rayos y el panel por punto siguen funcionando.',
  },
  wrf: {
    nombre: 'Pronóstico WRF del SMN (copiado por este sitio)',
    falta: 'Falta la capa del WRF del SMN en el mapa.',
    vieja: 'El mapa muestra la última corrida del WRF que copió el trabajo programado, que no es reciente.',
    sigue: 'El satélite, los rayos, los otros modelos y el panel por punto siguen funcionando.',
  },
  api: {
    nombre: 'Panel por punto (API de Open-Meteo)',
    falta: 'Faltan los números de esos modelos en el panel.',
    vieja: 'El panel muestra la última corrida que sirve la API, que no es reciente.',
    sigue: 'El satélite, los rayos y las capas de pronóstico en el mapa siguen funcionando.',
  },
  verificacion: {
    nombre: 'Verificación en Rosario Aero (cálculo de este sitio)',
    falta: 'No se muestra el error reciente de los modelos, ni en el panel ni en el aviso de confianza.',
    vieja: 'El error reciente de los modelos no está al día: el trabajo que lo calcula no corrió hace rato.',
    sigue: 'El satélite, los rayos, el pronóstico en el mapa y el panel por punto siguen funcionando.',
  },
  propio: {
    nombre: 'Modelo propio (cálculo de este sitio)',
    falta: 'No se muestra esa parte del modelo propio: su columna en el viento de Rosario o su capa de viento en el mapa.',
    vieja: 'El modelo propio no está al día: el trabajo que lo publica no corrió hace rato.',
    sigue: 'Los modelos de las fuentes, el satélite y los rayos siguen funcionando.',
  },
};

/** Orden en que se muestran las fuentes. */
export const ORDEN_FUENTES: readonly IdFuente[] = ['mapa-base', 'gibs', 'rayos', 's3', 'wrf', 'api', 'verificacion', 'propio'];

/**
 * La corrida es vieja si, desde que se publicó, pasó más de FACTOR_CORRIDA_VIEJA
 * veces el intervalo entre corridas. Sin hora de publicación o sin intervalo,
 * no se afirma nada.
 */
export function corridaVieja(ahora: number, publicada: Date | null, intervaloMs: number | null): boolean {
  if (publicada === null || intervaloMs === null) return false;
  return ahora - publicada.getTime() > FACTOR_CORRIDA_VIEJA * intervaloMs;
}

/**
 * Las imágenes de satélite están viejas si la última publicada tiene más de
 * IMAGEN_VIEJA_MS, o si no hay ninguna en el período consultado.
 */
export function imagenVieja(ahora: number, ultima: Date | null): boolean {
  return ultima === null || ahora - ultima.getTime() > IMAGEN_VIEJA_MS;
}

/**
 * Los rayos están viejos si la última ventana publicada terminó hace más de
 * RAYOS_VIEJOS_MS, o si no hay ninguna.
 */
export function rayosViejos(ahora: number, finUltima: Date | null): boolean {
  return finUltima === null || ahora - finUltima.getTime() > RAYOS_VIEJOS_MS;
}

/** La verificación está vieja si el último cálculo tiene más de VERIFICACION_VIEJA_MS. */
export function verificacionVieja(ahora: number, calculado: Date): boolean {
  return ahora - calculado.getTime() > VERIFICACION_VIEJA_MS;
}

/** El modelo propio está viejo si la última publicación tiene más de PROPIO_VIEJO_MS. */
export function propioViejo(ahora: number, publicado: Date): boolean {
  return ahora - publicado.getTime() > PROPIO_VIEJO_MS;
}

/**
 * Hora de la corrida que se está publicando, si es más nueva que la que se
 * muestra. Sin corrida en curso, in-progress.json es igual a latest.json.
 */
export function corridaEnCurso(mostrada: Date, enCurso: MetadatosCorrida | null): Date | null {
  if (enCurso === null || enCurso.completa) return null;
  return enCurso.horaCorrida.getTime() > mostrada.getTime() ? enCurso.horaCorrida : null;
}

export interface GrupoFuente {
  readonly fuente: IdFuente;
  /** «caida» si alguna parte está caída; si no, «vieja». */
  readonly estado: EstadoFuente;
  readonly problemas: readonly ProblemaFuente[];
}

/** Agrupa los problemas por fuente, en el orden de ORDEN_FUENTES, sin repetir. */
export function agruparProblemas(problemas: readonly ProblemaFuente[]): GrupoFuente[] {
  const grupos: GrupoFuente[] = [];
  for (const fuente of ORDEN_FUENTES) {
    const vistos = new Set<string>();
    const propios = problemas.filter((p) => {
      const clave = `${p.estado}|${p.parte}|${p.detalle}`;
      if (p.fuente !== fuente || vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    });
    if (propios.length === 0) continue;
    const estado = propios.some((p) => p.estado === 'caida') ? 'caida' : 'vieja';
    // Las partes caídas primero.
    propios.sort((a, b) => (a.estado === b.estado ? 0 : a.estado === 'caida' ? -1 : 1));
    grupos.push({ fuente, estado, problemas: propios });
  }
  return grupos;
}
