// Precarga de las horas de pronóstico que siguen a la elegida. Solo llena el
// caché de la capa: no muestra nada ni cambia el encabezado. Todo en UTC.

import { mensajeError } from '../sources/red';

const HORA_MS = 3_600_000;

/**
 * Horas que se precargan después de la elegida: las del eje que caen dentro de
 * las `horas` siguientes, solo hacia adelante, de la más cercana a la más
 * lejana. Quedan solo las que tienen archivo en la corrida (`horasConArchivo`)
 * y se muestran con la misma capa que la elegida (`mismaCapa`).
 */
export function horasParaPrecargar(
  horasEje: readonly Date[],
  elegida: Date,
  horasConArchivo: readonly Date[],
  mismaCapa: (hora: Date) => boolean,
  horas: number,
): Date[] {
  const desde = elegida.getTime();
  const hasta = desde + horas * HORA_MS;
  const conArchivo = new Set(horasConArchivo.map((h) => h.getTime()));
  return horasEje
    .filter((h) => {
      const t = h.getTime();
      return t > desde && t <= hasta && conArchivo.has(t) && mismaCapa(h);
    })
    .sort((a, b) => a.getTime() - b.getTime());
}

/** Un archivo .om y la variable que la capa lee de él. */
export interface ArchivoPrecarga {
  readonly urlArchivo: string;
  readonly variable: string;
}

/** Baja al caché los datos de una variable de un archivo. */
export type BajarArchivo = (urlArchivo: string, variable: string, senal: AbortSignal) => Promise<void>;

/**
 * Cómo terminó la carga de un archivo o de una capa. `cortado` no es una falla:
 * se descartó antes de terminar, porque se pidió otra cosa.
 */
export type ResultadoCarga =
  | { readonly estado: 'listo' }
  | { readonly estado: 'fallo'; readonly motivo: string }
  | { readonly estado: 'cortado' };

const LISTO: ResultadoCarga = { estado: 'listo' };
const CORTADO: ResultadoCarga = { estado: 'cortado' };

function mismoArchivo(a: ArchivoPrecarga, b: ArchivoPrecarga): boolean {
  return a.urlArchivo === b.urlArchivo && a.variable === b.variable;
}

function claveArchivo(a: ArchivoPrecarga): string {
  return `${a.urlArchivo}|${a.variable}`;
}

function mismaLista(a: readonly ArchivoPrecarga[], b: readonly ArchivoPrecarga[]): boolean {
  return a.length === b.length && a.every((x, i) => {
    const y = b[i];
    return y !== undefined && mismoArchivo(x, y);
  });
}

interface Bajando {
  readonly control: AbortController;
  readonly resultado: Promise<ResultadoCarga>;
}

/** Aviso de cómo terminó un archivo de la tanda. Se resuelve una sola vez. */
class Espera {
  private resolver: ((r: ResultadoCarga) => void) | null = null;
  readonly promesa = new Promise<ResultadoCarga>((r) => {
    this.resolver = r;
  });

  terminar(resultado: ResultadoCarga): void {
    this.resolver?.(resultado);
    this.resolver = null;
  }
}

/**
 * Baja todos los archivos de la tanda a la vez, pedidos en el orden dado. Cada
 * tanda tiene una clave: la URL de la capa elegida. Con la misma clave y los
 * mismos archivos no se repite ni se reintenta nada. Una clave nueva u otros
 * archivos empiezan otra tanda: lo que sigue en ella y ya se está bajando se
 * aprovecha, y lo demás se corta.
 */
export class Precarga {
  private clave: string | null = null;
  private archivos: readonly ArchivoPrecarga[] = [];
  private esperas = new Map<string, Espera>();
  /** Archivos en camino, por `claveArchivo`. */
  private readonly bajando = new Map<string, Bajando>();

  constructor(private readonly bajar: BajarArchivo) {}

  /** Clave de la tanda en curso o terminada, o null si no hay. */
  get claveActual(): string | null {
    return this.clave;
  }

  /** Precarga estos archivos para esta clave, salvo que ya sea la tanda actual. */
  iniciar(clave: string, archivos: readonly ArchivoPrecarga[]): void {
    if (clave === this.clave && mismaLista(archivos, this.archivos)) return;
    this.cancelar(archivos);
    this.clave = clave;
    this.archivos = [...archivos];
    const esperas = new Map(archivos.map((a) => [claveArchivo(a), new Espera()]));
    this.esperas = esperas;
    for (const archivo of archivos) {
      const id = claveArchivo(archivo);
      const { resultado } = this.bajando.get(id) ?? this.empezar(archivo);
      void resultado.then((r) => {
        esperas.get(id)?.terminar(r);
      });
    }
  }

  /**
   * Cómo terminó un archivo de la tanda actual: al terminar, al fallar o al
   * descartarse la tanda. Un archivo que no es de la tanda da `cortado`.
   */
  esperar(archivo: ArchivoPrecarga): Promise<ResultadoCarga> {
    return this.esperas.get(claveArchivo(archivo))?.promesa ?? Promise.resolve(CORTADO);
  }

  /**
   * Descarta la tanda y corta lo que se está bajando, salvo los archivos de
   * `conservar`: el de la hora recién elegida, que la capa pide igual, y los de
   * la tanda que sigue. Esos terminan y se aprovechan.
   */
  cancelar(conservar: readonly ArchivoPrecarga[]): void {
    this.clave = null;
    this.archivos = [];
    for (const espera of this.esperas.values()) espera.terminar(CORTADO);
    this.esperas = new Map();
    const quedan = new Set(conservar.map(claveArchivo));
    for (const [clave, b] of this.bajando) {
      if (quedan.has(clave)) continue;
      b.control.abort();
      this.bajando.delete(clave);
    }
  }

  private empezar(archivo: ArchivoPrecarga): Bajando {
    const clave = claveArchivo(archivo);
    const control = new AbortController();
    // Una precarga que falla o se corta no se reintenta. La falla la ve solo
    // quien espera ese archivo (la animación); si no, la capa pide el archivo
    // cuando se elige esa hora, y ahí se informa el error.
    const resultado = this.bajar(archivo.urlArchivo, archivo.variable, control.signal).then(
      (): ResultadoCarga => LISTO,
      (error: unknown): ResultadoCarga =>
        control.signal.aborted ? CORTADO : { estado: 'fallo', motivo: mensajeError(error) },
    );
    const bajando: Bajando = { control, resultado };
    this.bajando.set(clave, bajando);
    void resultado.then(() => {
      if (this.bajando.get(clave) === bajando) this.bajando.delete(clave);
    });
    return bajando;
  }
}
