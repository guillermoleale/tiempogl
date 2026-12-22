import type { MapLibreMap } from 'maplibre-gl';
import {
  type DominioOpenMeteo,
  ESPERA_PRONOSTICO_MS,
  MODELOS,
  type ModeloPronostico,
  OPACIDAD_PRONOSTICO,
  PASO_OBSERVADO_MIN,
  REFRESCO_GIBS_MS,
  REFRESCO_MODELO_MS,
  VENTANA_OBSERVADA_MIN,
} from './config';
import {
  CAPAS_PRONOSTICO,
  CAPAS_SATELITE,
  type CapaPronostico,
  type CapaSatelite,
  leerUrlCapaOm,
  registrarProtocoloOm,
  urlCapaOm,
} from './layers';
import { PronosticoEnMapa } from './map/pronostico';
import { PuntoEnMapa } from './map/punto';
import { SateliteEnMapa } from './map/satelite';
import { DatosPunto } from './point/datos';
import { PanelPunto } from './point/panel';
import { type EscalaGibs, horaDeUrlTile, pedirEscala, pedirHorasPublicadas } from './sources/gibs';
import { leerUrlArchivo, type MetadatosCorrida, pedirMetadatosCorrida, urlArchivo } from './sources/openmeteo';
import { BarraTiempo } from './timeline/control';
import { armarEje, buscarPasoCercano, type Eje, indiceUltimaImagen, type PasoPronostico } from './timeline/eje';
import { dibujarEncabezado, type PronosticoVisible } from './ui/encabezado';
import { dibujarLeyenda, dibujarLeyendaPronostico } from './ui/leyenda';
import { dibujarSelector, dibujarSelectorPronostico } from './ui/selector';

interface Elementos {
  readonly encabezado: HTMLElement;
  readonly selector: HTMLElement;
  readonly pronostico: HTMLElement;
  readonly leyenda: HTMLElement;
  readonly barra: HTMLElement;
  readonly panel: HTMLElement;
}

/** Metadatos de la última corrida de un dominio, con la hora del último pedido. */
interface EstadoDominio {
  readonly meta: MetadatosCorrida | null;
  readonly pedido: number;
  readonly error: string | null;
}

function elemento(id: string): HTMLElement {
  const nodo = document.getElementById(id);
  if (!nodo) throw new Error(`Falta el elemento #${id}`);
  return nodo;
}

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Estado de la vista y su coordinación con el mapa y los controles. */
class App {
  private capa: CapaSatelite = CAPAS_SATELITE[0];
  private modelo: ModeloPronostico = MODELOS[0];
  private capaPronostico: CapaPronostico = CAPAS_PRONOSTICO[0];
  private opacidad = OPACIDAD_PRONOSTICO;
  private publicadas = new Set<number>();
  private readonly dominios = new Map<string, EstadoDominio>();
  private readonly pedidosDominio = new Map<string, Promise<void>>();
  private eje: Eje = { pasos: [], indiceCorte: 0 };
  private indice = -1;
  /** Seguir la última imagen cuando llegan nuevas, salvo que el usuario haya elegido otra hora. */
  private siguiendoUltima = true;
  private horaTileVisible: string | null = null;
  /** Capa de pronóstico que corresponde a la hora elegida; puede no ser todavía la visible. */
  private urlPronosticoPedida: string | null = null;
  private avisoPronostico: string | null = null;
  private esperaPronostico: ReturnType<typeof setTimeout> | null = null;
  /** Se están pidiendo las horas del dominio recién elegido. */
  private cargandoDominio = false;
  private readonly escalas = new Map<string, EscalaGibs>();
  private errorGibs: string | null = null;
  private errorEscala: string | null = null;
  private ultimoPedidoGibs = 0;
  private readonly satelite: SateliteEnMapa;
  private readonly pronostico: PronosticoEnMapa;
  private readonly barra: BarraTiempo;
  private readonly marca: PuntoEnMapa;
  private readonly panel: PanelPunto;

  constructor(
    mapa: MapLibreMap,
    private readonly ui: Elementos,
  ) {
    this.satelite = new SateliteEnMapa(mapa);
    this.pronostico = new PronosticoEnMapa(mapa, this.opacidad, () => {
      this.dibujar();
    });
    this.marca = new PuntoEnMapa(mapa);
    this.panel = new PanelPunto(ui.panel, new DatosPunto(), this.capaPronostico.variable, (punto, celda) => {
      this.marca.mostrar(punto.lat, punto.lon, celda);
    });
    mapa.on('click', (evento) => {
      this.panel.fijarPunto(evento.lngLat.lat, evento.lngLat.lng, null);
    });
    this.barra = new BarraTiempo(ui.barra, (i) => {
      this.siguiendoUltima = !this.barra.reproduciendo && i === indiceUltimaImagen(this.eje);
      this.mostrar(i);
    });
    dibujarSelector(ui.selector, CAPAS_SATELITE, this.capa, (capa) => void this.cambiarCapa(capa));
    dibujarSelectorPronostico(
      ui.pronostico,
      MODELOS,
      CAPAS_PRONOSTICO,
      { modelo: this.modelo, capa: this.capaPronostico, opacidad: this.opacidad },
      {
        alCambiarModelo: (modelo) => void this.cambiarPronostico(modelo, this.capaPronostico),
        alCambiarCapa: (capa) => void this.cambiarPronostico(this.modelo, capa),
        alCambiarOpacidad: (opacidad) => {
          this.opacidad = opacidad;
          this.pronostico.fijarOpacidad(opacidad);
        },
      },
    );
  }

  /** Dominio del que sale la capa de pronóstico elegida. */
  private get dominio(): DominioOpenMeteo {
    return this.modelo.dominios[this.capaPronostico.variable];
  }

  private get estadoDominio(): EstadoDominio | null {
    return this.dominios.get(this.dominio.id) ?? null;
  }

  async iniciar(): Promise<void> {
    await Promise.all([this.pedirGibs(), this.pedirDominio(this.dominio.id), this.pedirEscala()]);
    this.reconstruir();
    document.documentElement.dataset['ejeListo'] = 'si';
    // Cada minuto la ventana puede correrse; los pedidos respetan su propio intervalo.
    setInterval(() => void this.refrescar(), 60_000);
    document.addEventListener('visibilitychange', () => void this.refrescar());
  }

  private async refrescar(): Promise<void> {
    if (document.visibilityState !== 'visible') return;
    const pedidos: Promise<void>[] = [this.pedirDominio(this.dominio.id)];
    if (Date.now() - this.ultimoPedidoGibs >= REFRESCO_GIBS_MS) pedidos.push(this.pedirGibs());
    await Promise.all(pedidos);
    this.reconstruir();
    this.panel.refrescar();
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

  private async cambiarPronostico(modelo: ModeloPronostico, capa: CapaPronostico): Promise<void> {
    this.modelo = modelo;
    this.capaPronostico = capa;
    this.panel.fijarVariable(capa.variable);
    // Primero las horas del dominio nuevo: con un eje sin pronóstico se perdería la hora elegida.
    // Mientras llegan, el encabezado ya avisa que la capa elegida está cargando.
    this.cargandoDominio = true;
    this.dibujar();
    await this.pedirDominio(this.dominio.id);
    if (this.modelo !== modelo || this.capaPronostico !== capa) return;
    this.cargandoDominio = false;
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

  /**
   * Pide latest.json de un dominio, salvo que se haya pedido hace menos de
   * REFRESCO_MODELO_MS o que ya haya un pedido en curso. Los metadatos anteriores
   * se conservan hasta que llegan los nuevos.
   */
  private pedirDominio(id: string): Promise<void> {
    const enCurso = this.pedidosDominio.get(id);
    if (enCurso) return enCurso;
    const anterior = this.dominios.get(id);
    const pedido = Date.now();
    if (anterior && pedido - anterior.pedido < REFRESCO_MODELO_MS) return Promise.resolve();
    const promesa = pedirMetadatosCorrida(id)
      .then(
        (meta) => {
          this.dominios.set(id, { meta, pedido, error: null });
        },
        (error: unknown) => {
          this.dominios.set(id, {
            meta: anterior?.meta ?? null,
            pedido,
            error: `No se pudieron leer las horas del pronóstico (${id}): ${mensaje(error)}`,
          });
        },
      )
      .finally(() => {
        this.pedidosDominio.delete(id);
      });
    this.pedidosDominio.set(id, promesa);
    return promesa;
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
      this.estadoDominio?.meta?.horasValidez ?? [],
      VENTANA_OBSERVADA_MIN,
      PASO_OBSERVADO_MIN,
    );
    let indice = anterior && !this.siguiendoUltima ? buscarPasoCercano(eje, anterior) : -1;
    if (indice < 0) indice = indiceUltimaImagen(eje);
    if (indice < 0) indice = eje.indiceCorte - 1;
    this.eje = eje;

    const horasConImagen = eje.pasos.filter((p) => p.tipo === 'observado' && p.disponible).map((p) => p.hora);
    this.satelite.sincronizar(this.capa, horasConImagen);
    this.barra.actualizar(eje, indice);
    this.mostrar(indice);
  }

  /** Capa de pronóstico para un paso, o null con el motivo en `avisoPronostico`. */
  private urlPronostico(paso: PasoPronostico): string | null {
    const estado = this.estadoDominio;
    const meta = estado?.meta ?? null;
    if (meta === null) {
      this.avisoPronostico = estado?.error ?? null;
      return null;
    }
    const { variable } = this.capaPronostico;
    if (meta.variables.length > 0 && !meta.variables.includes(variable)) {
      this.avisoPronostico = `La corrida de ${this.dominio.nombre} no trae ${this.capaPronostico.nombre}.`;
      return null;
    }
    this.avisoPronostico = null;
    return urlCapaOm(urlArchivo(meta.dominio, meta.horaCorrida, paso.hora), variable, paso.hora, meta.horasValidez);
  }

  private mostrar(indice: number): void {
    this.indice = indice;
    const paso = this.eje.pasos[indice] ?? null;
    const plantilla = this.satelite.mostrar(paso?.tipo === 'observado' ? paso.hora : null);
    this.panel.fijarHora(paso?.tipo === 'pronostico' ? paso.hora : null);
    this.horaTileVisible = plantilla === null ? null : horaDeUrlTile(plantilla);

    if (this.esperaPronostico !== null) clearTimeout(this.esperaPronostico);
    this.esperaPronostico = null;
    if (paso?.tipo === 'pronostico') {
      const url = this.urlPronostico(paso);
      this.urlPronosticoPedida = url;
      if (url === null) {
        this.pronostico.mostrar(null);
      } else {
        // Cada hora es un archivo: se pide recién cuando la línea de tiempo se queda quieta.
        this.esperaPronostico = setTimeout(() => {
          this.esperaPronostico = null;
          this.pronostico.mostrar(url);
        }, ESPERA_PRONOSTICO_MS);
      }
    } else {
      this.urlPronosticoPedida = null;
      this.avisoPronostico = null;
      this.pronostico.mostrar(null);
    }
    this.dibujar();
  }

  /** Capa de pronóstico en pantalla, leída de su URL. */
  private pronosticoVisible(): PronosticoVisible | null {
    const url = this.pronostico.urlVisible;
    const capaOm = url === null ? null : leerUrlCapaOm(url);
    const archivo = capaOm === null ? null : leerUrlArchivo(capaOm.urlArchivo);
    const capa = CAPAS_PRONOSTICO.find((c) => c.variable === capaOm?.variable);
    if (capaOm === null || archivo === null || capa === undefined) return null;
    return { capa, archivo, horasPaso: capaOm.horasPaso };
  }

  /** Encabezado, leyenda y marcas para las pruebas, según lo que está en pantalla. */
  private dibujar(): void {
    const paso = this.eje.pasos[this.indice] ?? null;
    const visible = this.pronosticoVisible();
    const raiz = document.documentElement.dataset;
    raiz['horaTile'] = this.horaTileVisible ?? '';
    raiz['capaOm'] = this.pronostico.urlVisible ?? '';
    const url = this.pronostico.urlVisible;
    this.panel.fijarCapaEnMapa(
      visible === null || url === null ? null : { url, capa: visible.capa, archivo: visible.archivo },
    );

    if (paso?.tipo === 'pronostico') {
      dibujarLeyendaPronostico(this.ui.leyenda, visible?.capa ?? this.capaPronostico);
    } else {
      const escala = this.capa.escalaGibs === null ? null : (this.escalas.get(this.capa.escalaGibs) ?? null);
      dibujarLeyenda(this.ui.leyenda, this.capa, escala, this.errorEscala);
    }

    const errorCapa = this.pronostico.error;
    const ultima = this.eje.pasos[indiceUltimaImagen(this.eje)] ?? null;
    dibujarEncabezado(this.ui.encabezado, {
      ahora: new Date(),
      paso,
      capa: this.capa,
      ultimaImagen: ultima?.hora ?? null,
      horaTileVisible: this.horaTileVisible,
      pronostico: {
        capaElegida: this.capaPronostico,
        dominioElegido: this.dominio,
        visible,
        cargando:
          this.cargandoDominio ||
          (this.urlPronosticoPedida !== null && this.pronostico.urlVisible !== this.urlPronosticoPedida),
        aviso:
          this.avisoPronostico ?? (errorCapa === null ? null : `No se pudo cargar la capa de pronóstico: ${errorCapa}`),
      },
      avisos: [this.errorGibs, this.estadoDominio?.error ?? null].filter((a): a is string => a !== null),
    });
  }
}

export async function iniciarApp(mapa: MapLibreMap): Promise<void> {
  const ui: Elementos = {
    encabezado: elemento('encabezado'),
    selector: elemento('selector'),
    pronostico: elemento('pronostico'),
    leyenda: elemento('leyenda'),
    barra: elemento('barra-tiempo'),
    panel: elemento('panel-punto'),
  };
  registrarProtocoloOm();
  if (!mapa.loaded()) await new Promise<void>((listo) => mapa.once('load', () => { listo(); }));
  await new App(mapa, ui).iniciar();
}
