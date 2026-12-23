// Precarga de las horas de pronóstico que siguen a la elegida. Solo llena el
// caché de la capa: no muestra nada ni cambia el encabezado. Todo en UTC.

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

function mismoArchivo(a: ArchivoPrecarga, b: ArchivoPrecarga): boolean {
  return a.urlArchivo === b.urlArchivo && a.variable === b.variable;
}

interface Bajando {
  readonly archivo: ArchivoPrecarga;
  readonly control: AbortController;
}

/**
 * Baja archivos de a uno, en el orden dado. Cada tanda tiene una clave: la URL
 * de la capa elegida. Con la misma clave no se repite ni se reintenta nada; una
 * clave nueva, o `cancelar`, descarta lo pendiente.
 */
export class Precarga {
  private clave: string | null = null;
  private recorrido: AbortController | null = null;
  private readonly bajando = new Set<Bajando>();

  constructor(private readonly bajar: BajarArchivo) {}

  /** Clave de la tanda en curso o terminada, o null si no hay. */
  get claveActual(): string | null {
    return this.clave;
  }

  /** Precarga estos archivos para esta clave, salvo que ya sea la tanda actual. */
  iniciar(clave: string, archivos: readonly ArchivoPrecarga[]): void {
    if (clave === this.clave) return;
    this.cancelar(null);
    this.clave = clave;
    const recorrido = new AbortController();
    this.recorrido = recorrido;
    void this.recorrer(archivos, recorrido.signal);
  }

  /**
   * Descarta la tanda. Si se está bajando `conservar` (el archivo de la hora
   * recién elegida), lo deja terminar: la capa lo pide igual y se suma a lo
   * que ya está en camino.
   */
  cancelar(conservar: ArchivoPrecarga | null): void {
    this.clave = null;
    this.recorrido?.abort();
    this.recorrido = null;
    for (const b of this.bajando) {
      if (conservar === null || !mismoArchivo(b.archivo, conservar)) b.control.abort();
    }
  }

  private async recorrer(archivos: readonly ArchivoPrecarga[], senal: AbortSignal): Promise<void> {
    for (const archivo of archivos) {
      if (senal.aborted) return;
      const bajando: Bajando = { archivo, control: new AbortController() };
      this.bajando.add(bajando);
      try {
        await this.bajar(archivo.urlArchivo, archivo.variable, bajando.control.signal);
      } catch {
        // Una precarga que falla o se corta no se avisa ni se reintenta: la capa
        // pide el archivo cuando se elige esa hora, y ahí sí se informa el error.
      } finally {
        this.bajando.delete(bajando);
      }
    }
  }
}
