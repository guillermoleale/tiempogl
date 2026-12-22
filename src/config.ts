// Configuración general del sitio. Los nombres de los modelos viven solo acá.

/** Variables de pronóstico que se muestran en el mapa, con el nombre que usa Open-Meteo. */
export type VariablePronostico = 'precipitation' | 'cloud_cover' | 'cape' | 'wind_gusts_10m' | 'temperature_2m';

/** Un conjunto de archivos de Open-Meteo en S3: un modelo con una resolución y su propia corrida. */
export interface DominioOpenMeteo {
  readonly id: string;
  /** Nombre para mostrar en el encabezado. */
  readonly nombre: string;
}

export interface ModeloPronostico {
  readonly id: string;
  /** Nombre para el selector. */
  readonly nombre: string;
  /** De qué dominio sale cada variable. Una capa usa siempre un solo dominio. */
  readonly dominios: Readonly<Record<VariablePronostico, DominioOpenMeteo>>;
}

const ECMWF_IFS: DominioOpenMeteo = { id: 'ecmwf_ifs', nombre: 'ECMWF IFS' };
// GFS está repartido en dos dominios en S3 (ver docs/spike.md, supuesto 4).
const GFS_013: DominioOpenMeteo = { id: 'ncep_gfs013', nombre: 'GFS 0,13°' };
const GFS_025: DominioOpenMeteo = { id: 'ncep_gfs025', nombre: 'GFS 0,25°' };

/** Modelos del selector, en orden. El primero es el modelo por defecto. */
export const MODELOS: readonly [ModeloPronostico, ...ModeloPronostico[]] = [
  {
    id: 'ecmwf_ifs',
    nombre: 'ECMWF IFS',
    dominios: {
      precipitation: ECMWF_IFS,
      cloud_cover: ECMWF_IFS,
      cape: ECMWF_IFS,
      wind_gusts_10m: ECMWF_IFS,
      temperature_2m: ECMWF_IFS,
    },
  },
  {
    id: 'gfs',
    nombre: 'GFS',
    dominios: {
      precipitation: GFS_013,
      cloud_cover: GFS_013,
      temperature_2m: GFS_013,
      cape: GFS_025,
      wind_gusts_10m: GFS_025,
    },
  },
];

/** Nombre para mostrar de un dominio, o su identificador si no está en la lista. */
export function nombreDominio(id: string): string {
  for (const modelo of MODELOS) {
    for (const dominio of Object.values(modelo.dominios)) if (dominio.id === id) return dominio.nombre;
  }
  return id;
}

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

/** Opacidad inicial de la capa de pronóstico. */
export const OPACIDAD_PRONOSTICO = 0.75;

/** Espera desde el último movimiento de la línea de tiempo hasta pedir la capa de pronóstico. */
export const ESPERA_PRONOSTICO_MS = 300;
