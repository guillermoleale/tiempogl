import type { MapLibreMap } from 'maplibre-gl';
import type { CapaSatelite } from '../layers';
import { plantillaTiles } from '../sources/gibs';

const PREFIJO = 'satelite-';
const ATRIBUCION = 'Imágenes: NASA GIBS · GOES-East ABI';

/**
 * Mantiene en el mapa una capa raster por cada hora observada con imagen.
 * Todas cargan sus tiles desde el principio, con opacidad cero; mostrar una hora
 * es cambiar cuál se ve. Así la animación no espera a la red ni parpadea.
 */
export class SateliteEnMapa {
  private capa: CapaSatelite | null = null;
  private readonly cargadas = new Map<number, string>();
  private visible: number | null = null;

  constructor(private readonly mapa: MapLibreMap) {}

  /** Deja cargadas exactamente estas horas de esta capa. */
  sincronizar(capa: CapaSatelite, horas: readonly Date[]): void {
    if (this.capa?.id !== capa.id) {
      for (const t of [...this.cargadas.keys()]) this.quitar(t);
      this.capa = capa;
    }
    const pedidas = new Set(horas.map((h) => h.getTime()));
    for (const t of [...this.cargadas.keys()]) if (!pedidas.has(t)) this.quitar(t);
    for (const t of pedidas) if (!this.cargadas.has(t)) this.agregar(capa, t);
    if (this.visible !== null && !this.cargadas.has(this.visible)) this.visible = null;
    this.aplicarOpacidad();
  }

  /**
   * Muestra la imagen de una hora, o ninguna con null.
   * Devuelve la plantilla de tiles que quedó visible, para mostrar su hora.
   */
  mostrar(hora: Date | null): string | null {
    const t = hora?.getTime() ?? null;
    this.visible = t !== null && this.cargadas.has(t) ? t : null;
    this.aplicarOpacidad();
    return this.visible === null ? null : (this.cargadas.get(this.visible) ?? null);
  }

  private id(t: number): string {
    return `${PREFIJO}${String(t)}`;
  }

  private agregar(capa: CapaSatelite, t: number): void {
    const plantilla = plantillaTiles(capa.producto, new Date(t));
    const id = this.id(t);
    this.mapa.addSource(id, {
      type: 'raster',
      tiles: [plantilla],
      tileSize: 256,
      maxzoom: capa.producto.zoomMaximo,
      attribution: ATRIBUCION,
    });
    // Debajo de las etiquetas del mapa base, para que los nombres se sigan leyendo.
    const primeraEtiqueta = this.mapa.getStyle().layers.find((l) => l.type === 'symbol')?.id;
    this.mapa.addLayer(
      { id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0 } },
      primeraEtiqueta,
    );
    this.cargadas.set(t, plantilla);
  }

  private quitar(t: number): void {
    const id = this.id(t);
    if (this.mapa.getLayer(id)) this.mapa.removeLayer(id);
    if (this.mapa.getSource(id)) this.mapa.removeSource(id);
    this.cargadas.delete(t);
  }

  private aplicarOpacidad(): void {
    const opacidad = this.capa?.opacidad ?? 0;
    for (const t of this.cargadas.keys()) {
      this.mapa.setPaintProperty(this.id(t), 'raster-opacity', t === this.visible ? opacidad : 0);
    }
  }
}
