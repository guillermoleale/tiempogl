// Configuración general del sitio. El nombre del modelo vive solo acá.

/** Modelo de pronóstico por defecto: dominio de Open-Meteo y nombre para mostrar. */
export const MODELO_POR_DEFECTO = { id: 'ecmwf_ifs', nombre: 'ECMWF IFS' } as const;

/** Zona horaria en la que se muestran las horas. Internamente todo va en UTC. */
export const ZONA_HORARIA = 'America/Argentina/Cordoba';

/** Ventana del tramo observado y paso entre imágenes de satélite. */
export const VENTANA_OBSERVADA_MIN = 120;
export const PASO_OBSERVADO_MIN = 10;

/**
 * Cada cuánto se vuelven a pedir los metadatos. No más seguido que el paso
 * de actualización de cada fuente: GIBS publica cada 10 min y los modelos
 * corren cada varias horas.
 */
export const REFRESCO_GIBS_MS = 10 * 60_000;
export const REFRESCO_MODELO_MS = 60 * 60_000;
