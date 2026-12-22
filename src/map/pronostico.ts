import type { MapLibreMap } from 'maplibre-gl';

const PREFIJO = 'pronostico-';
const ATRIBUCION = 'Pronóstico: Open-Meteo (CC BY 4.0)';

interface Cargada {
  readonly id: string;
  readonly url: string;
}

/**
 * Una sola capa de pronóstico en el mapa. Cada hora es un archivo distinto que
 * tarda en llegar, así que la hora nueva se carga oculta y reemplaza a la
 * visible recién cuando terminó. Mientras tanto queda a la vista la anterior,
 * y `urlVisible` dice siempre cuál es.
 */
export class PronosticoEnMapa {
  private visible: Cargada | null = null;
  private pendiente: Cargada | null = null;
  private contador = 0;
  private errorPendiente: string | null = null;

  constructor(
    private readonly mapa: MapLibreMap,
    private opacidad: number,
    private readonly alCambiar: () => void,
  ) {
    mapa.on('sourcedata', (e) => {
      if (this.pendiente !== null && e.sourceId === this.pendiente.id && e.tile !== undefined) this.revisarPendiente();
    });
    mapa.on('idle', () => {
      this.revisarPendiente();
    });
    mapa.on('error', (e: { sourceId?: string; error?: unknown }) => {
      if (this.pendiente === null || e.sourceId !== this.pendiente.id) return;
      this.errorPendiente = e.error instanceof Error ? e.error.message : String(e.error);
      this.alCambiar();
    });
  }

  /** URL om:// de la capa que se ve, o null si no hay ninguna. */
  get urlVisible(): string | null {
    return this.visible?.url ?? null;
  }

  /** URL om:// de la capa que se está cargando, o null. */
  get urlPendiente(): string | null {
    return this.pendiente?.url ?? null;
  }

  /** Error al cargar la capa pendiente, si lo hubo. */
  get error(): string | null {
    return this.errorPendiente;
  }

  /** Pide mostrar esta capa, o ninguna con null. */
  mostrar(url: string | null): void {
    if (url === null) {
      this.quitar(this.pendiente);
      this.quitar(this.visible);
      this.pendiente = null;
      this.visible = null;
      this.errorPendiente = null;
      this.alCambiar();
      return;
    }
    if (url === this.pendiente?.url) return;
    this.quitar(this.pendiente);
    this.pendiente = null;
    this.errorPendiente = null;
    if (url === this.visible?.url) {
      this.alCambiar();
      return;
    }
    this.contador += 1;
    const id = `${PREFIJO}${String(this.contador)}`;
    this.mapa.addSource(id, { type: 'raster', url, attribution: ATRIBUCION });
    // Debajo de las etiquetas del mapa base, para que los nombres se sigan leyendo.
    const primeraEtiqueta = this.mapa.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    this.mapa.addLayer(
      { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } },
      primeraEtiqueta,
    );
    this.pendiente = { id, url };
    this.alCambiar();
  }

  fijarOpacidad(opacidad: number): void {
    this.opacidad = opacidad;
    if (this.visible !== null) this.mapa.setPaintProperty(this.visible.id, 'raster-opacity', opacidad);
  }

  private revisarPendiente(): void {
    const pendiente = this.pendiente;
    if (pendiente === null || this.mapa.getSource(pendiente.id) === undefined) return;
    if (!this.mapa.isSourceLoaded(pendiente.id)) return;
    this.mapa.setPaintProperty(pendiente.id, 'raster-opacity', this.opacidad);
    this.quitar(this.visible);
    this.visible = pendiente;
    this.pendiente = null;
    this.alCambiar();
  }

  private quitar(capa: Cargada | null): void {
    if (capa === null) return;
    if (this.mapa.getLayer(capa.id)) this.mapa.removeLayer(capa.id);
    if (this.mapa.getSource(capa.id)) this.mapa.removeSource(capa.id);
  }
}
