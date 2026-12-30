import type { MapLibreMap, RasterTileSource } from 'maplibre-gl';
import { atribucionCapa, leePorZona } from '../layers';
import { capaDebajoDeRotulos } from './orden';
import type { ResultadoCarga } from './precarga';

const PREFIJO = 'pronostico-';
const LISTA: ResultadoCarga = { estado: 'listo' };
const CORTADA: ResultadoCarga = { estado: 'cortado' };

interface Cargada {
  readonly id: string;
  readonly url: string;
}

interface Pendiente extends Cargada {
  /** Pedida con `preparar`: al terminar de cargar espera `soltar` para mostrarse. */
  retener: boolean;
  /** Terminó de cargar y espera `soltar`. */
  lista: boolean;
  /** Avisa a quien la pidió con `preparar` cómo terminó la carga. */
  avisar: ((resultado: ResultadoCarga) => void) | null;
}

/**
 * Una sola capa de pronóstico en el mapa. Cada hora es un archivo distinto que
 * tarda en llegar, así que la hora nueva se carga oculta y reemplaza a la
 * visible recién cuando terminó. Mientras tanto queda a la vista la anterior,
 * y `urlVisible` dice siempre cuál es.
 */
export class PronosticoEnMapa {
  private visible: Cargada | null = null;
  private pendiente: Pendiente | null = null;
  private contador = 0;
  private errorPendiente: string | null = null;
  /** Fuentes que se están volviendo a cargar con una zona nueva, por id. */
  private readonly recargando = new Set<string>();
  private recargasVisible = 0;

  constructor(
    private readonly mapa: MapLibreMap,
    private opacidad: number,
    private readonly alCambiar: () => void,
  ) {
    mapa.on('sourcedata', (e) => {
      if (this.pendiente !== null && e.sourceId === this.pendiente.id && e.tile !== undefined) this.revisarPendiente();
    });
    mapa.on('sourcedata', (e) => {
      if (e.tile !== undefined && this.recargando.has(e.sourceId)) this.revisarRecarga();
    });
    mapa.on('idle', () => {
      this.revisarPendiente();
      this.revisarRecarga();
    });
    mapa.on('error', (e: { sourceId?: string; error?: unknown }) => {
      if (this.pendiente === null || e.sourceId !== this.pendiente.id) return;
      this.errorPendiente = e.error instanceof Error ? e.error.message : String(e.error);
      this.avisarPendiente({ estado: 'fallo', motivo: this.errorPendiente });
      this.alCambiar();
    });
  }

  /** URL (om:// o wrf://) de la capa que se ve, o null si no hay ninguna. */
  get urlVisible(): string | null {
    return this.visible?.url ?? null;
  }

  /** URL (om:// o wrf://) de la capa que se está cargando, o null. */
  get urlPendiente(): string | null {
    return this.pendiente?.url ?? null;
  }

  /**
   * Cuántas veces terminó de cargarse de nuevo la capa visible con una zona
   * nueva. El valor leído en un punto antes de eso puede no ser el del archivo.
   */
  get recargas(): number {
    return this.recargasVisible;
  }

  /** Error al cargar la capa pendiente, si lo hubo. */
  get error(): string | null {
    return this.errorPendiente;
  }

  /** Pide mostrar esta capa, o ninguna con null. */
  mostrar(url: string | null): void {
    if (url === null) {
      this.descartarPendiente();
      this.quitar(this.visible);
      this.visible = null;
      this.errorPendiente = null;
      this.alCambiar();
      return;
    }
    const pendiente = this.pendiente;
    if (url === pendiente?.url) {
      // Si la estaba preparando la animación, deja de esperar `soltar`.
      if (pendiente.retener) {
        this.avisarPendiente(CORTADA);
        pendiente.retener = false;
        this.revisarPendiente();
      }
      return;
    }
    this.pedir(url, false);
  }

  /**
   * Carga oculta esta capa, sin mostrarla: la muestra `soltar`. La promesa dice
   * si quedó lista, si falló o si se descartó porque se pidió otra.
   */
  preparar(url: string): Promise<ResultadoCarga> {
    if (url === this.pendiente?.url) {
      this.avisarPendiente(CORTADA);
      this.pendiente.retener = true;
    } else {
      this.pedir(url, true);
    }
    const pendiente = this.pendiente;
    // Ya es la que se ve.
    if (pendiente === null) return Promise.resolve(LISTA);
    const promesa = new Promise<ResultadoCarga>((resolver) => {
      pendiente.avisar = resolver;
    });
    if (this.errorPendiente !== null) this.avisarPendiente({ estado: 'fallo', motivo: this.errorPendiente });
    else this.revisarPendiente();
    return promesa;
  }

  /** `preparar` dejó lista esta capa, sin error: `soltar` la muestra. */
  listaParaSoltar(url: string): boolean {
    return this.pendiente?.url === url && this.pendiente.lista && this.errorPendiente === null;
  }

  /** Muestra la capa que dejó lista `preparar`. Sin una lista, o con error, no hace nada. */
  soltar(): void {
    const pendiente = this.pendiente;
    if (pendiente !== null && this.listaParaSoltar(pendiente.url)) this.cambiar();
  }

  /**
   * Vuelve a pedir los tiles de la capa visible y de la pendiente, si leen por
   * zona: los que ya tienen se pidieron con la zona anterior. Mientras llegan,
   * MapLibre sigue mostrando los que hay. La pendiente sigue lista para `soltar`.
   */
  recargarZona(): void {
    for (const capa of [this.visible, this.pendiente]) {
      if (capa === null || !leePorZona(capa.url)) continue;
      const fuente = this.mapa.getSource<RasterTileSource>(capa.id);
      if (fuente === undefined) continue;
      fuente.setUrl(capa.url);
      this.recargando.add(capa.id);
    }
  }

  fijarOpacidad(opacidad: number): void {
    this.opacidad = opacidad;
    if (this.visible !== null) this.mapa.setPaintProperty(this.visible.id, 'raster-opacity', opacidad);
  }

  /** Reemplaza la pendiente por la capa de esta URL; si es la visible, solo descarta la pendiente. */
  private pedir(url: string, retener: boolean): void {
    this.descartarPendiente();
    this.errorPendiente = null;
    if (url === this.visible?.url) {
      this.alCambiar();
      return;
    }
    this.contador += 1;
    const id = `${PREFIJO}${String(this.contador)}`;
    this.mapa.addSource(id, { type: 'raster', url, attribution: atribucionCapa(url) });
    // Sin transición de opacidad: con la de 300 ms de MapLibre, al quitar la capa
    // anterior se veía el mapa base un instante en cada cambio de hora.
    this.mapa.addLayer(
      {
        id,
        type: 'raster',
        source: id,
        paint: {
          'raster-opacity': 0,
          'raster-opacity-transition': { duration: 0, delay: 0 },
          'raster-fade-duration': 0,
        },
      },
      capaDebajoDeRotulos(this.mapa),
    );
    this.pendiente = { id, url, retener, lista: false, avisar: null };
    this.alCambiar();
  }

  private revisarPendiente(): void {
    const pendiente = this.pendiente;
    if (pendiente === null || this.mapa.getSource(pendiente.id) === undefined) return;
    // MapLibre da por cargada una fuente cuyo pedido falló: con error, la capa no se muestra.
    if (this.errorPendiente !== null) return;
    if (!this.mapa.isSourceLoaded(pendiente.id)) return;
    if (pendiente.retener) {
      pendiente.lista = true;
      this.avisarPendiente(LISTA);
      return;
    }
    this.cambiar();
  }

  /** La pendiente pasa a ser la visible. */
  private cambiar(): void {
    const pendiente = this.pendiente;
    if (pendiente === null) return;
    this.mapa.setPaintProperty(pendiente.id, 'raster-opacity', this.opacidad);
    this.quitar(this.visible);
    this.visible = { id: pendiente.id, url: pendiente.url };
    this.pendiente = null;
    this.alCambiar();
  }

  /** Si la capa visible terminó de cargarse de nuevo, avisa para volver a leer el punto. */
  private revisarRecarga(): void {
    const visible = this.visible;
    if (visible === null || !this.recargando.has(visible.id)) return;
    if (!this.mapa.isSourceLoaded(visible.id)) return;
    this.recargando.delete(visible.id);
    this.recargasVisible += 1;
    this.alCambiar();
  }

  private avisarPendiente(resultado: ResultadoCarga): void {
    const pendiente = this.pendiente;
    const avisar = pendiente?.avisar ?? null;
    if (pendiente === null || avisar === null) return;
    pendiente.avisar = null;
    avisar(resultado);
  }

  private descartarPendiente(): void {
    this.avisarPendiente(CORTADA);
    this.quitar(this.pendiente);
    this.pendiente = null;
  }

  private quitar(capa: Cargada | null): void {
    if (capa === null) return;
    this.recargando.delete(capa.id);
    if (this.mapa.getLayer(capa.id)) this.mapa.removeLayer(capa.id);
    if (this.mapa.getSource(capa.id)) this.mapa.removeSource(capa.id);
  }
}
