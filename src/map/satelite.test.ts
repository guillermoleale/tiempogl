import type { MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { sateliteGeocolor } from '../layers/satelite-geocolor';
import { sateliteInfrarrojo } from '../layers/satelite-infrarrojo';
import { horaGibs } from '../sources/gibs';
import { SateliteEnMapa } from './satelite';

interface Fuente {
  readonly tiles: string[];
}

/** Mapa falso: guarda fuentes, capas y opacidades como lo haría MapLibre. */
class MapaFalso {
  readonly fuentes = new Map<string, Fuente>();
  readonly capas: { id: string; type: string; source?: string }[] = [{ id: 'etiquetas', type: 'symbol' }];
  readonly opacidad = new Map<string, number>();

  addSource(id: string, fuente: Fuente): void {
    if (this.fuentes.has(id)) throw new Error(`fuente repetida ${id}`);
    this.fuentes.set(id, fuente);
  }
  addLayer(capa: { id: string; type: string; source: string; paint: Record<string, number> }, antes?: string): void {
    if (!this.fuentes.has(capa.source)) throw new Error(`falta la fuente ${capa.source}`);
    const i = antes === undefined ? this.capas.length : this.capas.findIndex((c) => c.id === antes);
    this.capas.splice(i, 0, { id: capa.id, type: capa.type, source: capa.source });
    this.opacidad.set(capa.id, capa.paint['raster-opacity'] ?? 1);
  }
  getStyle(): { layers: { id: string; type: string }[] } {
    return { layers: this.capas };
  }
  getLayer(id: string): unknown {
    return this.capas.find((c) => c.id === id);
  }
  getSource(id: string): unknown {
    return this.fuentes.get(id);
  }
  removeLayer(id: string): void {
    this.capas.splice(
      this.capas.findIndex((c) => c.id === id),
      1,
    );
    this.opacidad.delete(id);
  }
  removeSource(id: string): void {
    if (this.capas.some((c) => c.source === id)) throw new Error(`la fuente ${id} sigue en uso`);
    this.fuentes.delete(id);
  }
  setPaintProperty(id: string, propiedad: string, valor: number): void {
    if (propiedad !== 'raster-opacity' || !this.opacidad.has(id)) throw new Error(`capa ${id} inexistente`);
    this.opacidad.set(id, valor);
  }

  /** URLs de las fuentes de las capas que se ven. */
  visibles(): string[] {
    return [...this.opacidad.entries()]
      .filter(([, o]) => o > 0)
      .map(([id]) => this.fuentes.get(this.capas.find((c) => c.id === id)?.source ?? '')?.tiles[0] ?? '');
  }
}

const h1 = new Date('2026-12-22T17:00:00Z');
const h2 = new Date('2026-12-22T17:10:00Z');
const h3 = new Date('2026-12-22T17:20:00Z');
const h4 = new Date('2026-12-22T17:30:00Z');

function preparar(): { mapa: MapaFalso; satelite: SateliteEnMapa } {
  const mapa = new MapaFalso();
  return { mapa, satelite: new SateliteEnMapa(mapa as unknown as MapLibreMap) };
}

describe('SateliteEnMapa', () => {
  it('muestra solo la capa de la hora pedida y devuelve su URL', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2, h3]);
    expect(mapa.visibles()).toEqual([]);

    const plantilla = satelite.mostrar(h2);
    expect(mapa.visibles()).toEqual([plantilla]);
    expect(plantilla).toContain(`/GOES-East_ABI_Band13_Clean_Infrared/default/${horaGibs(h2)}/`);
    expect(mapa.opacidad.get(`satelite-${String(h2.getTime())}`)).toBe(sateliteInfrarrojo.opacidad);
  });

  it('pone las imágenes debajo de las etiquetas del mapa base', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2]);
    expect(mapa.capas.at(-1)?.id).toBe('etiquetas');
  });

  it('con null o una hora sin imagen no muestra nada', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2]);
    satelite.mostrar(h1);
    expect(satelite.mostrar(null)).toBeNull();
    expect(mapa.visibles()).toEqual([]);
    expect(satelite.mostrar(h4)).toBeNull();
    expect(mapa.visibles()).toEqual([]);
  });

  it('al correrse la ventana quita la hora vieja, agrega la nueva y conserva la visible', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2, h3]);
    const plantilla = satelite.mostrar(h2);

    satelite.sincronizar(sateliteInfrarrojo, [h2, h3, h4]);
    expect(mapa.fuentes.size).toBe(3);
    expect(mapa.getSource(`satelite-${String(h1.getTime())}`)).toBeUndefined();
    expect(mapa.getSource(`satelite-${String(h4.getTime())}`)).toBeDefined();
    expect(mapa.visibles()).toEqual([plantilla]);
  });

  it('si se va la hora visible, no queda ninguna encendida', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2]);
    satelite.mostrar(h1);
    satelite.sincronizar(sateliteInfrarrojo, [h2, h3]);
    expect(mapa.visibles()).toEqual([]);
  });

  it('al cambiar de capa reemplaza todas las fuentes', () => {
    const { mapa, satelite } = preparar();
    satelite.sincronizar(sateliteInfrarrojo, [h1, h2]);
    satelite.sincronizar(sateliteGeocolor, [h2]);
    expect([...mapa.fuentes.values()].map((f) => f.tiles[0])).toEqual([
      expect.stringContaining(`/GOES-East_ABI_GeoColor/default/${horaGibs(h2)}/GoogleMapsCompatible_Level7/`),
    ]);
    const plantilla = satelite.mostrar(h2);
    expect(mapa.visibles()).toEqual([plantilla]);
  });
});
