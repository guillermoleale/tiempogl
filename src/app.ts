import type { MapLibreMap } from 'maplibre-gl';
import {
  MODELO_POR_DEFECTO,
  PASO_OBSERVADO_MIN,
  REFRESCO_GIBS_MS,
  REFRESCO_MODELO_MS,
  VENTANA_OBSERVADA_MIN,
} from './config';
import { CAPAS_SATELITE, type CapaSatelite } from './layers';
import { SateliteEnMapa } from './map/satelite';
import { type EscalaGibs, horaDeUrlTile, pedirEscala, pedirHorasPublicadas } from './sources/gibs';
import { type MetadatosCorrida, pedirMetadatosCorrida } from './sources/openmeteo';
import { BarraTiempo } from './timeline/control';
import { armarEje, buscarPaso, type Eje, indiceUltimaImagen } from './timeline/eje';
import { dibujarEncabezado } from './ui/encabezado';
import { dibujarLeyenda } from './ui/leyenda';
import { dibujarSelector } from './ui/selector';

interface Elementos {
  readonly encabezado: HTMLElement;
  readonly selector: HTMLElement;
  readonly leyenda: HTMLElement;
  readonly barra: HTMLElement;
}

function elemento(id: string): HTMLElement {
  const nodo = document.getElementById(id);
  if (!nodo) throw new Error(`Falta el elemento #${id}`);
  return nodo;
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function primeraCapa(): CapaSatelite {
  const capa = CAPAS_SATELITE[0];
  if (!capa) throw new Error('Sin capas de satélite');
  return capa;
}

/** Estado de la vista y su coordinación con el mapa y los controles. */
class App {
  private capa: CapaSatelite = primeraCapa();
  private publicadas = new Set<number>();
  private corrida: MetadatosCorrida | null = null;
  private eje: Eje = { pasos: [], indiceCorte: 0 };
  private indice = -1;
  /** Seguir la última imagen cuando llegan nuevas, salvo que el usuario haya elegido otra hora. */
  private siguiendoUltima = true;
  private horaTileVisible: string | null = null;
  private readonly escalas = new Map<string, EscalaGibs>();
  private errorGibs: string | null = null;
  private errorModelo: string | null = null;
  private errorEscala: string | null = null;
  private ultimoPedidoGibs = 0;
  private ultimoPedidoModelo = 0;
  private readonly satelite: SateliteEnMapa;
  private readonly barra: BarraTiempo;

  constructor(
    mapa: MapLibreMap,
    private readonly ui: Elementos,
  ) {
    this.satelite = new SateliteEnMapa(mapa);
    this.barra = new BarraTiempo(ui.barra, (i) => {
      this.siguiendoUltima = !this.barra.reproduciendo && i === indiceUltimaImagen(this.eje);
      this.mostrar(i);
    });
    dibujarSelector(ui.selector, CAPAS_SATELITE, this.capa, (capa) => void this.cambiarCapa(capa));
  }

  async iniciar(): Promise<void> {
    await Promise.all([this.pedirGibs(), this.pedirModelo(), this.pedirEscala()]);
    this.reconstruir();
    document.documentElement.dataset['ejeListo'] = 'si';
    // Cada minuto la ventana puede correrse; los pedidos respetan su propio intervalo.
    setInterval(() => void this.refrescar(), 60_000);
    document.addEventListener('visibilitychange', () => void this.refrescar());
  }

  private async refrescar(): Promise<void> {
    if (document.visibilityState !== 'visible') return;
    const ahora = Date.now();
    const pedidos: Promise<void>[] = [];
    if (ahora - this.ultimoPedidoGibs >= REFRESCO_GIBS_MS) pedidos.push(this.pedirGibs());
    if (ahora - this.ultimoPedidoModelo >= REFRESCO_MODELO_MS) pedidos.push(this.pedirModelo());
    await Promise.all(pedidos);
    this.reconstruir();
  }

  private async cambiarCapa(capa: CapaSatelite): Promise<void> {
    this.barra.pausar();
    this.capa = capa;
    this.publicadas = new Set();
    this.siguiendoUltima = true;
    this.reconstruir();
    await Promise.all([this.pedirGibs(), this.pedirEscala()]);
    this.reconstruir();
  }

  private async pedirGibs(): Promise<void> {
    const capa = this.capa;
    const hasta = new Date();
    const desde = new Date(hasta.getTime() - (VENTANA_OBSERVADA_MIN + 60) * 60_000);
    this.ultimoPedidoGibs = hasta.getTime();
    try {
      const horas = await pedirHorasPublicadas(capa.producto, desde, hasta);
      if (capa.id !== this.capa.id) return;
      this.publicadas = new Set(horas);
      this.errorGibs = null;
    } catch (error) {
      if (capa.id === this.capa.id) this.errorGibs = `No se pudo consultar NASA GIBS: ${mensaje(error)}`;
    }
  }

  private async pedirModelo(): Promise<void> {
    this.ultimoPedidoModelo = Date.now();
    try {
      this.corrida = await pedirMetadatosCorrida(MODELO_POR_DEFECTO.id);
      this.errorModelo = null;
    } catch (error) {
      this.errorModelo = `No se pudieron leer las horas del pronóstico: ${mensaje(error)}`;
    }
  }

  private async pedirEscala(): Promise<void> {
    const nombre = this.capa.escalaGibs;
    if (nombre === null || this.escalas.has(nombre)) {
      this.errorEscala = null;
      return;
    }
    try {
      this.escalas.set(nombre, await pedirEscala(nombre));
      this.errorEscala = null;
    } catch (error) {
      this.errorEscala = `No se pudo cargar la escala de colores: ${mensaje(error)}`;
    }
  }

  /** Rearma el eje con los datos actuales y conserva la hora elegida si sigue existiendo. */
  private reconstruir(): void {
    const anterior = this.eje.pasos[this.indice];
    const eje = armarEje(
      new Date(),
      this.publicadas,
      this.corrida?.horasValidez ?? [],
      VENTANA_OBSERVADA_MIN,
      PASO_OBSERVADO_MIN,
    );
    let indice = anterior && !this.siguiendoUltima ? buscarPaso(eje, anterior) : -1;
    if (indice < 0) indice = indiceUltimaImagen(eje);
    if (indice < 0) indice = eje.indiceCorte - 1;
    this.eje = eje;

    const horasConImagen = eje.pasos.filter((p) => p.tipo === 'observado' && p.disponible).map((p) => p.hora);
    this.satelite.sincronizar(this.capa, horasConImagen);
    this.barra.actualizar(eje, indice);
    const escala = this.capa.escalaGibs === null ? null : (this.escalas.get(this.capa.escalaGibs) ?? null);
    dibujarLeyenda(this.ui.leyenda, this.capa, escala, this.errorEscala);
    this.mostrar(indice);
  }

  private mostrar(indice: number): void {
    this.indice = indice;
    const paso = this.eje.pasos[indice] ?? null;
    const plantilla = this.satelite.mostrar(paso?.tipo === 'observado' ? paso.hora : null);
    this.horaTileVisible = plantilla === null ? null : horaDeUrlTile(plantilla);
    document.documentElement.dataset['horaTile'] = this.horaTileVisible ?? '';

    const ultima = this.eje.pasos[indiceUltimaImagen(this.eje)] ?? null;
    dibujarEncabezado(this.ui.encabezado, {
      ahora: new Date(),
      paso,
      capa: this.capa,
      ultimaImagen: ultima?.hora ?? null,
      horaTileVisible: this.horaTileVisible,
      corrida: this.corrida,
      avisos: [this.errorGibs, this.errorModelo].filter((a): a is string => a !== null),
    });
  }
}

export async function iniciarApp(mapa: MapLibreMap): Promise<void> {
  const ui: Elementos = {
    encabezado: elemento('encabezado'),
    selector: elemento('selector'),
    leyenda: elemento('leyenda'),
    barra: elemento('barra-tiempo'),
  };
  if (!mapa.loaded()) await new Promise<void>((listo) => mapa.once('load', () => { listo(); }));
  await new App(mapa, ui).iniciar();
}
