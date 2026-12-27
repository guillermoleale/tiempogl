// Configuración general del sitio. Los nombres de los modelos viven solo acá.

/** Variables de pronóstico que se muestran en el mapa, con el nombre que usa Open-Meteo. */
export type VariablePronostico =
  | 'precipitation'
  | 'cloud_cover'
  | 'cape'
  | 'wind_gusts_10m'
  | 'temperature_2m'
  | 'wind_speed_10m';

/** Variables del panel: las del mapa y la probabilidad de lluvia. */
export type VariablePanel = VariablePronostico | 'precipitation_probability';

/**
 * Quién publica los archivos de un dominio: Open-Meteo en su bucket S3, o el
 * trabajo programado del sitio (repositorio tiempogl-trabajos), que copia en R2
 * el WRF del SMN y publica ahí el modelo propio, un cálculo de este sitio.
 */
export type Proveedor = 'open-meteo' | 'smn' | 'propio';

/** Un conjunto de archivos de pronóstico: un modelo con una resolución y su propia corrida. */
export interface Dominio {
  readonly id: string;
  /** Nombre para mostrar en el encabezado. */
  readonly nombre: string;
  readonly proveedor: Proveedor;
  /**
   * Horas entre corridas, según `update_interval_seconds` del meta.json de la API
   * (leído el 22/12, ver docs/spike.md, punto 12). latest.json de S3 no lo trae:
   * con esto se sabe si los archivos del mapa quedaron viejos aunque la API no responda.
   */
  readonly horasEntreCorridas: number;
  /**
   * Nombre del modelo en el parámetro `models` de la API, si no es el del dominio.
   * La probabilidad del ensamble ECMWF se pide como `ecmwf_ifs` (ver docs/spike.md, punto 12).
   */
  readonly modeloApi?: string;
  /** Aclaración que el encabezado suma a una variable de este dominio. */
  readonly notas?: Readonly<Partial<Record<VariablePronostico, string>>>;
}

/** Variable sin dato en un modelo, con el motivo. */
export interface SinDato {
  readonly motivo: string;
}

export interface ModeloPronostico {
  readonly id: string;
  /** Nombre para el selector. */
  readonly nombre: string;
  /** De qué dominio sale cada variable. Una capa usa siempre un solo dominio. */
  readonly dominios: Readonly<Record<VariablePronostico, Dominio>>;
  /** Ensamble cuya probabilidad de lluvia muestra el mapa más allá de 5 días, o null si no hay. */
  readonly ensambleMapa: Dominio | null;
  /** De dónde sale la probabilidad de lluvia del panel, o por qué no hay. */
  readonly probabilidadPanel: Dominio | SinDato;
}

const ECMWF_IFS: Dominio = { id: 'ecmwf_ifs', nombre: 'ECMWF IFS', horasEntreCorridas: 6, proveedor: 'open-meteo' };
// GFS está repartido en dos dominios en S3 (ver docs/spike.md, supuesto 4).
const GFS_013: Dominio = { id: 'ncep_gfs013', nombre: 'GFS 0,13°', horasEntreCorridas: 6, proveedor: 'open-meteo' };
const GFS_025: Dominio = { id: 'ncep_gfs025', nombre: 'GFS 0,25°', horasEntreCorridas: 6, proveedor: 'open-meteo' };
// En la API, `dwd_icon` es ICON global: su meta.json redirige a `dwd_icon_global_native`.
const ICON_GLOBAL: Dominio = { id: 'dwd_icon', nombre: 'ICON global', horasEntreCorridas: 6, proveedor: 'open-meteo' };
// Ensambles: solo la probabilidad de lluvia (ver docs/spike.md, punto 12).
const ECMWF_ENSAMBLE: Dominio = {
  id: 'ecmwf_ifs025_ensemble',
  nombre: 'Ensamble ECMWF IFS 0,25°',
  horasEntreCorridas: 6,
  proveedor: 'open-meteo',
  modeloApi: 'ecmwf_ifs',
};
const GEFS_05: Dominio = {
  id: 'ncep_gefs05',
  nombre: 'Ensamble GEFS 0,5°',
  horasEntreCorridas: 6,
  proveedor: 'open-meteo',
};

/**
 * WRF determinístico del SMN, 4 km. Trae solo lluvia y temperatura; el índice
 * que publica el trabajo programado dice qué variables tiene (ver docs/spike.md,
 * punto 15).
 */
const WRF_SMN: Dominio = {
  id: 'smn_wrf',
  nombre: 'WRF SMN 4 km',
  horasEntreCorridas: 6,
  proveedor: 'smn',
  notas: {
    temperature_2m: 'Temperatura calibrada por el SMN con su método RAFK.',
  },
};

const MODELO_ECMWF: ModeloPronostico = {
  id: 'ecmwf_ifs',
  nombre: 'ECMWF IFS',
  dominios: {
    precipitation: ECMWF_IFS,
    cloud_cover: ECMWF_IFS,
    cape: ECMWF_IFS,
    wind_gusts_10m: ECMWF_IFS,
    temperature_2m: ECMWF_IFS,
    wind_speed_10m: ECMWF_IFS,
  },
  ensambleMapa: ECMWF_ENSAMBLE,
  probabilidadPanel: ECMWF_ENSAMBLE,
};

const MODELO_GFS: ModeloPronostico = {
  id: 'gfs',
  nombre: 'GFS',
  dominios: {
    precipitation: GFS_013,
    cloud_cover: GFS_013,
    temperature_2m: GFS_013,
    cape: GFS_025,
    wind_gusts_10m: GFS_025,
    // ncep_gfs025 no trae el viento a 10 m: sale de ncep_gfs013, como el de gfs_global.
    wind_speed_10m: GFS_013,
  },
  ensambleMapa: GEFS_05,
  // ncep_gfs013, ncep_gfs025 y los modelos GEFS no la traen; solo las variantes «seamless», que mezclan fuentes.
  probabilidadPanel: { motivo: 'la API la da solo mezclada con otros modelos' },
};

// ICON va solo en el panel: la librería del mapa no lee sus archivos (ver docs/spike.md).
const MODELO_ICON: ModeloPronostico = {
  id: 'icon',
  nombre: 'ICON',
  dominios: {
    precipitation: ICON_GLOBAL,
    cloud_cover: ICON_GLOBAL,
    cape: ICON_GLOBAL,
    wind_gusts_10m: ICON_GLOBAL,
    temperature_2m: ICON_GLOBAL,
    wind_speed_10m: ICON_GLOBAL,
  },
  ensambleMapa: null,
  // La API la trae, pero no coincide con la fracción de miembros de ICON-EPS (ver docs/spike.md, punto 12).
  probabilidadPanel: { motivo: 'no se pudo confirmar de qué ensamble sale' },
};

// El WRF del SMN va solo en el mapa: la API de Open-Meteo no lo tiene.
const MODELO_WRF: ModeloPronostico = {
  id: 'wrf_smn',
  nombre: 'WRF SMN',
  dominios: {
    precipitation: WRF_SMN,
    cloud_cover: WRF_SMN,
    cape: WRF_SMN,
    wind_gusts_10m: WRF_SMN,
    temperature_2m: WRF_SMN,
    wind_speed_10m: WRF_SMN,
  },
  ensambleMapa: null,
  probabilidadPanel: { motivo: 'el SMN no la publica para este modelo' },
};

/**
 * Modelo propio de la Fase 8, etapa D: el viento a 10 m del modelo propio sobre
 * la zona de las 7 estaciones, que calcula el trabajo programado con los
 * archivos de grilla de Open-Meteo. Es un cálculo de este sitio, no un
 * pronóstico de las fuentes. Solo trae el viento: su índice lo dice.
 */
const PROPIO_MAPA: Dominio = {
  id: 'propio_mapa',
  nombre: 'Modelo propio (experimental)',
  horasEntreCorridas: 6,
  proveedor: 'propio',
};

const MODELO_PROPIO: ModeloPronostico = {
  id: 'propio',
  nombre: 'Modelo propio (experimental)',
  dominios: {
    precipitation: PROPIO_MAPA,
    cloud_cover: PROPIO_MAPA,
    cape: PROPIO_MAPA,
    wind_gusts_10m: PROPIO_MAPA,
    temperature_2m: PROPIO_MAPA,
    wind_speed_10m: PROPIO_MAPA,
  },
  ensambleMapa: null,
  probabilidadPanel: { motivo: 'el modelo propio solo calcula el viento' },
};

/**
 * Modelos del selector del mapa, en orden. El primero es el modelo por defecto:
 * el modelo propio va último y nunca es el de entrada.
 */
export const MODELOS: readonly [ModeloPronostico, ...ModeloPronostico[]] = [
  MODELO_ECMWF,
  MODELO_GFS,
  MODELO_WRF,
  MODELO_PROPIO,
];

/** Modelos del panel numérico, en orden. */
export const MODELOS_PANEL: readonly [ModeloPronostico, ...ModeloPronostico[]] = [
  MODELO_ECMWF,
  MODELO_GFS,
  MODELO_ICON,
];

/** La probabilidad del panel no sale de ningún dominio en este modelo. */
export function esSinDato(valor: Dominio | SinDato): valor is SinDato {
  return 'motivo' in valor;
}

/** Todos los dominios que usa el sitio, sin repetir. */
export function todosLosDominios(): Dominio[] {
  const dominios = new Map<string, Dominio>();
  for (const modelo of [...MODELOS, ...MODELOS_PANEL]) {
    const lista = [...Object.values(modelo.dominios), modelo.ensambleMapa, modelo.probabilidadPanel];
    for (const d of lista) if (d !== null && !esSinDato(d)) dominios.set(d.id, d);
  }
  return [...dominios.values()];
}

/** Dominio por su identificador, o undefined si el sitio no lo usa. */
export function buscarDominio(id: string): Dominio | undefined {
  return todosLosDominios().find((d) => d.id === id);
}

/** Nombre para mostrar de un dominio, o su identificador si no está en la lista. */
export function nombreDominio(id: string): string {
  return buscarDominio(id)?.nombre ?? id;
}

/**
 * Verificación de la Fase 8, etapa B: el trabajo programado mide el error de la
 * temperatura de los modelos del panel en la estación Rosario Aero. El archivo
 * publicado nombra cada modelo con el identificador de su dominio.
 */
export const VARIABLE_VERIFICADA: VariablePronostico = 'temperature_2m';
export const ESTACION_VERIFICADA = 'Rosario Aero';
export const DOMINIOS_VERIFICADOS: readonly string[] = MODELOS_PANEL.map((m) => m.dominios[VARIABLE_VERIFICADA].id);

/**
 * Modelo propio de la Fase 8: viento a 10 m calculado por el trabajo programado
 * con 9 modelos globales de Open-Meteo. En el panel (etapa C), una columna al
 * lado de los modelos de las fuentes, solo en Rosario y en la pestaña de viento.
 * En el mapa (etapa D), el último modelo del selector, solo con la capa de
 * viento. Nunca reemplaza a un modelo ni es el de entrada.
 */
export const NOMBRE_MODELO_PROPIO = 'Modelo propio (experimental)';
export const VARIABLE_PROPIA: VariablePanel = 'wind_speed_10m';
export const ESTACION_PROPIA = 'Rosario Aero';

/** Nombre para mostrar de cada modelo de entrada del modelo propio, por su nombre en la API. */
export const ENTRADAS_MODELO_PROPIO: Readonly<Record<string, string>> = {
  ecmwf_ifs025: 'ECMWF IFS 0,25°',
  ecmwf_ifs: 'ECMWF IFS 9 km',
  ecmwf_aifs025_single: 'ECMWF AIFS',
  gfs_global: 'GFS',
  icon_global: 'ICON',
  gem_global: 'GEM',
  jma_gsm: 'JMA GSM',
  meteofrance_arpege_world: 'ARPEGE',
  cma_grapes_global: 'CMA GRAPES',
};

/** Punto fijo del panel numérico. El mapa arranca centrado acá. */
export const PUNTO_FIJO = {
  nombre: 'Rosario',
  lat: -32.95,
  lon: -60.65,
} as const;

/** Decimales con que se redondea el punto elegido: la caché y todos los pedidos usan ese punto. */
export const DECIMALES_PUNTO = 3;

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

/**
 * Cada cuánto se vuelve a pedir el índice de rayos. El trabajo programado que
 * los arma corre cada 10 min (repositorio tiempogl-trabajos).
 */
export const REFRESCO_RAYOS_MS = 10 * 60_000;

/**
 * Los rayos están viejos si la última ventana publicada terminó hace más de
 * esto. GitHub puede atrasar o saltear las corridas programadas.
 */
export const RAYOS_VIEJOS_MS = 60 * 60_000;

/**
 * Cada cuánto se vuelve a pedir la verificación de Rosario Aero. El trabajo
 * programado que la calcula corre dos veces por día (repositorio tiempogl-trabajos).
 */
export const REFRESCO_VERIFICACION_MS = 6 * 60 * 60_000;

/**
 * La verificación está vieja si el último cálculo tiene más de esto. El trabajo
 * corre dos veces por día: dos días sin cálculo son cuatro corridas perdidas.
 */
export const VERIFICACION_VIEJA_MS = 2 * 24 * 60 * 60_000;

/**
 * Cada cuánto se vuelve a pedir el modelo propio. El trabajo programado lo
 * publica cada 6 h, cuando llegan las corridas nuevas; como con los modelos de
 * la API, se mira cada hora para mostrar la publicación nueva sin esperar 6 h.
 */
export const REFRESCO_PROPIO_MS = 60 * 60_000;

/** El modelo propio está viejo si la última publicación tiene más de esto: dos corridas perdidas. */
export const PROPIO_VIEJO_MS = 12 * 60 * 60_000;

/** Identificador del dominio del modelo propio en el mapa. */
export const DOMINIO_PROPIO_MAPA = PROPIO_MAPA.id;

/** Después de un pedido fallido, cuánto esperar antes de repetirlo. */
export const REINTENTO_TRAS_ERROR_MS = 5 * 60_000;

/** Si una fuente no responde en este tiempo, se la da por caída. */
export const ESPERA_MAXIMA_MS = 15_000;

/**
 * Plazo para bajar un archivo de una hora del WRF, de 0,1 a 1,3 MB: más largo
 * que el de los pedidos chicos, para conexiones lentas.
 */
export const ESPERA_ARCHIVO_MS = 60_000;

/**
 * Cortes del aviso de confianza según el horizonte, en horas desde ahora: hasta
 * 48 h, de 2 a 5 días y más de 5 días. Son una regla del sitio, no una medida del
 * acierto de cada modelo. Lo medido es la verificación de Rosario Aero (Fase 8,
 * etapa B), que el aviso suma con la temperatura. Más allá del segundo corte, la
 * precipitación se muestra como probabilidad.
 */
export const HORIZONTE_CORTO_H = 48;
export const HORIZONTE_MEDIO_H = 120;

/**
 * Una corrida es vieja si pasaron más de este múltiplo del intervalo entre
 * corridas desde que se publicó la última.
 */
export const FACTOR_CORRIDA_VIEJA = 1.5;

/** La imagen de satélite es vieja si la última publicada tiene más de esto. */
export const IMAGEN_VIEJA_MS = 2 * 60 * 60_000;

/** Opacidad inicial de la capa de pronóstico. */
export const OPACIDAD_PRONOSTICO = 0.75;

/** Espera desde el último movimiento de la línea de tiempo hasta pedir la capa de pronóstico. */
export const ESPERA_PRONOSTICO_MS = 300;

/**
 * Horas de pronóstico que se precargan después de la elegida, solo hacia
 * adelante: 6 archivos donde el paso es de 1 h, 2 donde es de 3 h y 1 donde es de 6 h.
 */
export const HORAS_PRECARGA = 6;

/** Aviso de licencias de las librerías incluidas, que arma la compilación (scripts/licencias.ts). */
export const ARCHIVO_LICENCIAS = 'licencias-terceros.txt';
