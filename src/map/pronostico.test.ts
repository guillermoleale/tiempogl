import type { MapLibreMap } from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { PronosticoEnMapa } from './pronostico';

type Oyente = (e: Record<string, unknown>) => void;

/** Mapa falso: fuentes, capas, opacidades y eventos, como los maneja MapLibre. */
class MapaFalso {
  readonly fuentes = new Map<string, { url: string; cargada: boolean; setUrl: (url: string) => void }>();
  /** Ids de las fuentes que se volvieron a pedir con `setUrl`, en orden. */
  readonly recargadas: string[] = [];
  readonly capas: { id: string; type: string }[] = [{ id: 'etiquetas', type: 'symbol' }];
  readonly opacidad = new Map<string, number>();
  private readonly oyentes = new Map<string, Oyente[]>();

  on(evento: string, oyente: Oyente): void {
    this.oyentes.set(evento, [...(this.oyentes.get(evento) ?? []), oyente]);
  }
  emitir(evento: string, datos: Record<string, unknown> = {}): void {
    for (const oyente of this.oyentes.get(evento) ?? []) oyente(datos);
  }
  /** Simula que llegaron los tiles de una fuente. */
  terminarCarga(url: string): void {
    const id = [...this.fuentes.entries()].find(([, f]) => f.url === url)?.[0];
    if (id === undefined) throw new Error(`no hay fuente para ${url}`);
    const fuente = this.fuentes.get(id);
    if (fuente) fuente.cargada = true;
    this.emitir('sourcedata', { sourceId: id, tile: {} });
  }

  addSource(id: string, fuente: { url: string }): void {
    if (this.fuentes.has(id)) throw new Error(`fuente repetida ${id}`);
    const nueva = {
      url: fuente.url,
      cargada: false,
      // Como MapLibre: vuelve a pedir los tiles y la fuente deja de estar cargada.
      setUrl: (url: string): void => {
        nueva.url = url;
        nueva.cargada = false;
        this.recargadas.push(id);
      },
    };
    this.fuentes.set(id, nueva);
  }
  addLayer(capa: { id: string; type: string; paint: Record<string, number> }, antes?: string): void {
    const i = antes === undefined ? this.capas.length : this.capas.findIndex((c) => c.id === antes);
    this.capas.splice(i, 0, { id: capa.id, type: capa.type });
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
  isSourceLoaded(id: string): boolean {
    const fuente = this.fuentes.get(id);
    if (!fuente) throw new Error(`fuente inexistente ${id}`);
    return fuente.cargada;
  }
  removeLayer(id: string): void {
    this.capas.splice(
      this.capas.findIndex((c) => c.id === id),
      1,
    );
    this.opacidad.delete(id);
  }
  removeSource(id: string): void {
    if (this.capas.some((c) => c.id === id)) throw new Error(`la fuente ${id} sigue en uso`);
    this.fuentes.delete(id);
  }
  setPaintProperty(id: string, propiedad: string, valor: number): void {
    if (propiedad !== 'raster-opacity' || !this.opacidad.has(id)) throw new Error(`capa ${id} inexistente`);
    this.opacidad.set(id, valor);
  }

  /** URLs de las capas que se ven. */
  visibles(): string[] {
    return [...this.opacidad.entries()].filter(([, o]) => o > 0).map(([id]) => this.fuentes.get(id)?.url ?? '');
  }
}

const A = 'om://a.om?variable=cape';
const B = 'om://b.om?variable=cape';
const C = 'om://c.om?variable=cape';
const WRF = 'wrf://datos/2026-12-30T0000/cape.gz?variable=cape';

function preparar(): { mapa: MapaFalso; capa: PronosticoEnMapa; cambios: () => number } {
  const mapa = new MapaFalso();
  let cambios = 0;
  const capa = new PronosticoEnMapa(mapa as unknown as MapLibreMap, 0.7, () => {
    cambios += 1;
  });
  return { mapa, capa, cambios: () => cambios };
}

describe('PronosticoEnMapa', () => {
  it('carga la capa oculta y la muestra recién cuando llegaron sus tiles', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    expect(capa.urlPendiente).toBe(A);
    expect(capa.urlVisible).toBeNull();
    expect(mapa.visibles()).toEqual([]);
    expect(mapa.capas.at(-1)?.id).toBe('etiquetas');

    mapa.terminarCarga(A);
    expect(capa.urlVisible).toBe(A);
    expect(capa.urlPendiente).toBeNull();
    expect(mapa.visibles()).toEqual([A]);
    expect(mapa.opacidad.get([...mapa.fuentes.keys()][0] ?? '')).toBe(0.7);
  });

  it('mientras carga la hora nueva deja a la vista la anterior, y después la reemplaza', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    expect(capa.urlVisible).toBe(A);
    expect(mapa.visibles()).toEqual([A]);

    mapa.terminarCarga(B);
    expect(capa.urlVisible).toBe(B);
    expect(mapa.visibles()).toEqual([B]);
    expect(mapa.fuentes.size).toBe(1);
  });

  it('si se pide otra hora antes de que termine, descarta la pendiente', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    capa.mostrar(B);
    capa.mostrar(C);
    expect(mapa.fuentes.size).toBe(1);
    expect(capa.urlPendiente).toBe(C);
    mapa.terminarCarga(C);
    expect(mapa.visibles()).toEqual([C]);
  });

  it('volver a la hora visible cancela la pendiente', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    capa.mostrar(A);
    expect(capa.urlPendiente).toBeNull();
    expect(mapa.fuentes.size).toBe(1);
    expect(mapa.visibles()).toEqual([A]);
  });

  it('con null no queda ninguna capa', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    capa.mostrar(null);
    expect(capa.urlVisible).toBeNull();
    expect(capa.urlPendiente).toBeNull();
    expect(mapa.fuentes.size).toBe(0);
    expect(mapa.capas.map((c) => c.id)).toEqual(['etiquetas']);
  });

  it('un idle sin tiles cargados no muestra la capa', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.emitir('idle');
    expect(capa.urlVisible).toBeNull();
  });

  it('cambia la opacidad de la capa visible y la usa en las siguientes', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.fijarOpacidad(0.3);
    expect([...mapa.opacidad.values()]).toEqual([0.3]);
    capa.mostrar(B);
    mapa.terminarCarga(B);
    expect([...mapa.opacidad.values()]).toEqual([0.3]);
  });

  it('una capa que dio error no pasa a visible, aunque MapLibre la dé por cargada', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    const id = [...mapa.fuentes.entries()].find(([, f]) => f.url === B)?.[0];
    mapa.emitir('error', { sourceId: id, error: new Error('respondió con el código 500') });
    // MapLibre da por cargada una fuente cuyo pedido falló.
    mapa.terminarCarga(B);
    mapa.emitir('idle');
    expect(capa.urlVisible).toBe(A);
    expect(mapa.visibles()).toEqual([A]);
    expect(capa.error).toBe('respondió con el código 500');
    // Volver a pedir esa misma hora no borra el aviso ni la muestra.
    capa.mostrar(B);
    expect(capa.urlVisible).toBe(A);
    expect(capa.error).toBe('respondió con el código 500');
  });

  it('preparar carga oculta y avisa; recién soltar la muestra', async () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    const lista = capa.preparar(B);
    expect(capa.listaParaSoltar(B)).toBe(false);
    mapa.terminarCarga(B);
    expect(await lista).toEqual({ estado: 'listo' });
    expect(capa.listaParaSoltar(B)).toBe(true);
    mapa.emitir('idle');
    expect(capa.urlVisible, 'cargada, sigue oculta hasta soltar').toBe(A);
    expect(mapa.visibles()).toEqual([A]);
    capa.soltar();
    expect(capa.urlVisible).toBe(B);
    expect(mapa.visibles()).toEqual([B]);
    expect(mapa.fuentes.size).toBe(1);
  });

  it('preparar avisa el error de la capa, y soltar no la muestra', async () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    const lista = capa.preparar(B);
    const id = [...mapa.fuentes.entries()].find(([, f]) => f.url === B)?.[0];
    mapa.emitir('error', { sourceId: id, error: new Error('500') });
    mapa.terminarCarga(B);
    expect(await lista).toEqual({ estado: 'fallo', motivo: '500' });
    expect(capa.listaParaSoltar(B)).toBe(false);
    capa.soltar();
    expect(capa.urlVisible).toBe(A);
  });

  it('pedir otra capa, o volver a la visible, descarta la preparada con un corte', async () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    const b = capa.preparar(B);
    capa.mostrar(C);
    expect(await b).toEqual({ estado: 'cortado' });
    const c = capa.preparar(B);
    capa.mostrar(A);
    expect(await c).toEqual({ estado: 'cortado' });
    expect(capa.urlPendiente).toBeNull();
    expect(mapa.fuentes.size).toBe(1);
    expect(mapa.visibles()).toEqual([A]);
  });

  it('recargarZona vuelve a pedir la visible y la pendiente; al terminar la visible, avisa', () => {
    const { mapa, capa, cambios } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    const [idA, idB] = [...mapa.fuentes.keys()];
    capa.recargarZona();
    expect(mapa.recargadas).toEqual([idA, idB]);
    expect(capa.urlVisible, 'mientras recarga, sigue a la vista').toBe(A);
    expect(capa.recargas).toBe(0);
    const antes = cambios();
    mapa.emitir('idle');
    expect(capa.recargas, 'todavía no llegaron los tiles').toBe(0);
    mapa.terminarCarga(A);
    expect(capa.recargas).toBe(1);
    expect(cambios()).toBe(antes + 1);
    mapa.emitir('idle');
    expect(capa.recargas, 'avisa una sola vez').toBe(1);
  });

  it('una pendiente recargada avisa cuando pasa a visible y termina de cargar', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    capa.mostrar(B);
    capa.recargarZona();
    mapa.terminarCarga(B);
    expect(capa.urlVisible).toBe(B);
    expect(capa.recargas).toBe(1);
  });

  it('una preparada sigue lista para soltar después de recargarZona', async () => {
    const { mapa, capa } = preparar();
    capa.mostrar(A);
    mapa.terminarCarga(A);
    const lista = capa.preparar(B);
    mapa.terminarCarga(B);
    expect(await lista).toEqual({ estado: 'listo' });
    capa.recargarZona();
    expect(capa.listaParaSoltar(B)).toBe(true);
    capa.soltar();
    expect(capa.urlVisible).toBe(B);
  });

  it('recargarZona no vuelve a pedir las capas que no leen por zona', () => {
    const { mapa, capa } = preparar();
    capa.mostrar(WRF);
    mapa.terminarCarga(WRF);
    capa.recargarZona();
    expect(mapa.recargadas).toEqual([]);
  });

  it('informa el error de la capa pendiente y avisa el cambio', () => {
    const { mapa, capa, cambios } = preparar();
    capa.mostrar(A);
    const antes = cambios();
    mapa.emitir('error', { sourceId: [...mapa.fuentes.keys()][0], error: new Error('404') });
    expect(capa.error).toBe('404');
    expect(cambios()).toBe(antes + 1);
    mapa.emitir('error', { sourceId: 'otra', error: new Error('ajeno') });
    expect(capa.error).toBe('404');
  });
});
