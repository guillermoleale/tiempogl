// Metadatos de las corridas de Open-Meteo en el bucket S3 público.
// No usar data-spatial.open-meteo.com: rechaza dominios ajenos.

const DATOS_ESPACIALES = 'https://openmeteo.s3.amazonaws.com/data_spatial';

export interface MetadatosCorrida {
  readonly modelo: string;
  /** Hora de la corrida. */
  readonly horaCorrida: Date;
  /** Horas de validez publicadas, en orden. */
  readonly horasValidez: readonly Date[];
  readonly completa: boolean;
}

interface LatestJson {
  completed?: boolean;
  reference_time?: string;
  valid_times?: string[];
}

function fecha(texto: string): Date {
  const valor = new Date(texto);
  if (Number.isNaN(valor.getTime())) throw new Error(`Fecha de Open-Meteo no reconocida: ${texto}`);
  return valor;
}

export function parsearMetadatos(modelo: string, json: unknown): MetadatosCorrida {
  const datos = json as LatestJson;
  if (typeof datos.reference_time !== 'string' || !Array.isArray(datos.valid_times)) {
    throw new Error('latest.json sin reference_time o valid_times');
  }
  return {
    modelo,
    horaCorrida: fecha(datos.reference_time),
    horasValidez: datos.valid_times.map(fecha),
    completa: datos.completed === true,
  };
}

/** Metadatos de la última corrida publicada de un modelo. */
export async function pedirMetadatosCorrida(modelo: string): Promise<MetadatosCorrida> {
  const respuesta = await fetch(`${DATOS_ESPACIALES}/${modelo}/latest.json`);
  if (!respuesta.ok) throw new Error(`Open-Meteo respondió ${String(respuesta.status)}`);
  return parsearMetadatos(modelo, await respuesta.json());
}
