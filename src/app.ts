import type { MapLibreMap } from 'maplibre-gl';
import {
  buscarDominio,
  type Dominio,
  DOMINIO_PROPIO_MAPA,
  DOMINIOS_VERIFICADOS,
  ESPERA_PRONOSTICO_MS,
  HORAS_PRECARGA,
  MODELOS,
  type ModeloPronostico,
  OPACIDAD_PRONOSTICO,
  PASO_OBSERVADO_MIN,
  PUNTO_FIJO,
  REFRESCO_GIBS_MS,
  REFRESCO_MODELO_MS,
  REFRESCO_RAYOS_MS,
  REINTENTO_TRAS_ERROR_MS,
  type VariablePanel,
  VARIABLE_VERIFICADA,
  VENTANA_OBSERVADA_MIN,
} from './config';
import {
  corridaEnCurso,
  corridaVieja,
  type IdFuente,
  imagenVieja,
  type ProblemaFuente,
  propioViejo,
  rayosViejos,
} from './estado/fuentes';
import {
  CAPA_RAYOS,
  CAPAS_PANEL,
  CAPAS_PRONOSTICO,
  CAPAS_SATELITE,
  type CapaPanel,
  type CapaPronostico,
  type CapaSatelite,
  fijarZonaOm,
  leerUrlCapa,
  precargarCapa,
  pronosticoProbabilidad,
  registrarProtocolos,
  urlCapa,
} from './layers';
import { Animacion, animable, type Parada, type Reloj } from './map/animacion';
import { esperarMapaBase } from './map/mapaBase';
import { type ArchivoPrecarga, horasParaPrecargar, Precarga, type ResultadoCarga } from './map/precarga';
import { PronosticoEnMapa } from './map/pronostico';
import { PuntoEnMapa } from './map/punto';
import { RayosEnMapa } from './map/rayos';
import { SateliteEnMapa } from './map/satelite';
import { zonaDeDatos } from './map/zona';
import { DatosPunto } from './point/datos';
import { PanelPunto } from './point/panel';
import { DatosPropio } from './point/propio';
import { DatosVerificacion } from './point/verificacion';
import { type EscalaGibs, horaDeUrlTile, pedirEscala, pedirHorasPublicadas } from './sources/gibs';
import { leerUrlArchivo, pedirCorridas, urlArchivo } from './sources/corridas';
import type { MetadatosCorrida } from './sources/openmeteo';
import { indicePropioMapa, type IndicePropioMapa, motivoSinMapa } from './sources/propio-mapa';
import {
  buscarVentana,
  finUltimaVentana,
  type IndiceRayos,
  pedirIndiceRayos,
  pedirVentanaRayos,
  type VentanaRayos,
} from './sources/rayos';
import { mensajeError } from './sources/red';
import { BarraTiempo, INTERVALO_ANIMACION_MS } from './timeline/control';
import {
  armarEje,
  buscarPaso,
  buscarPasoCercano,
  type Eje,
  indiceUltimaImagen,
  type Paso,
  type PasoPronostico,
} from './timeline/eje';
import { formatearDiaHora, formatearDistancia, formatearFechaUtc, formatearHora } from './timeline/formato';
import { marcasHorizonte, tramoHorizonte } from './timeline/horizonte';
import { cerrarCapas, esCelular, prepararCelular } from './ui/celular';
import { dibujarEncabezado, type PronosticoVisible, type VistaRayos } from './ui/encabezado';
import { dibujarEstadoFuentes } from './ui/estado';
import { agregarLeyendaRayos, dibujarLeyenda, dibujarLeyendaPronostico } from './ui/leyenda';
import { dibujarSelector, dibujarSelectorPronostico } from './ui/selector';

const HORA_MS = 3_600_000;

const RELOJ: Reloj = {
  ahora: () => performance.now(),
  esperar: (ms) =>
    new Promise((resolver) => {
      setTimeout(resolver, ms);
    }),
};

interface Elementos {
  readonly encabezado: HTMLElement;
  readonly estado: HTMLElement;
  readonly selector: HTMLElement;
  readonly pronostico: HTMLElement;
  readonly leyenda: HTMLElement;
  readonly barra: HTMLElement;
  readonly panel: HTMLElement;
}

/** Metadatos de un dominio de S3, con la hora del último pedido. */
interface EstadoDominio {
  /** Última corrida completa: la que muestra el mapa. */
  readonly meta: MetadatosCorrida | null;
  /** Corrida que se está publicando, o null si no se pudo leer. */
  readonly enCurso: MetadatosCorrida | null;
  readonly pedido: number;
  readonly error: string | null;
}

/** Capa que corresponde a una hora: más allá de 5 días, la lluvia se muestra como probabilidad. */
interface CapaEfectiva {
  readonly capa: CapaPanel;
  readonly dominio: Dominio;
  readonly ensamble: boolean;
}

/** Hora de pronóstico que sigue a la elegida: la precarga baja su archivo y la animación muestra su capa. */
interface HoraSiguiente {
  readonly hora: Date;
  /** Capa de esa hora, la misma URL que se pediría al elegirla. */
  readonly urlCapa: string;
  readonly archivo: ArchivoPrecarga;
}

/** Horas que siguen a una hora elegida, con su misma capa, dominio y corrida. */
interface Tanda {
  /** URL de la capa de la hora elegida. */
  readonly clave: string;
  readonly elegida: Date;
  readonly horas: readonly HoraSiguiente[];
}

/** Fuente del aviso de fuentes a la que pertenecen los archivos de un dominio. */
function fuenteDeDominio(dominio: Dominio): IdFuente {
  switch (dominio.proveedor) {
    case 'smn':
      return 'wrf';
    case 'propio':
      return 'propio';
    case 'open-meteo':
      return 's3';
  }
}

/**
 * La corrida trae la variable de la capa, o las variables con que la librería
 * la calcula (el viento, de sus componentes u y v). Sin lista de variables, no
 * se afirma nada.
 */
function corridaTraeCapa(meta: MetadatosCorrida, capa: CapaPanel): boolean {
  if (meta.variables.length === 0 || meta.variables.includes(capa.variable)) return true;
  return capa.calculadaCon !== undefined && capa.calculadaCon.every((v) => meta.variables.includes(v));
}

function elemento(id: string): HTMLElement {
  const nodo = document.getElementById(id);
  if (!nodo) throw new Error(`Falta el elemento #${id}`);
  return nodo;
}

/**
 * Fija la zona de datos de los .om: la vista del mapa, ampliada hasta el punto
 * del panel. Devuelve true si la zona nueva sale de la anterior.
 */
function fijarZona(mapa: MapLibreMap, punto: { readonly lat: number; readonly lon: number }): boolean {
  const b = mapa.getBounds();
  const z = zonaDeDatos({ oeste: b.getWest(), sur: b.getSouth(), este: b.getEast(), norte: b.getNorth() }, punto);
  return fijarZonaOm(z.oeste, z.sur, z.este, z.norte);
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
  /** Variable que el mapa le pasó al panel por última vez: el panel cambia de pestaña solo si cambia. */
  private variableEfectiva: VariablePanel;
  private readonly escalas = new Map<string, EscalaGibs>();
  private errorGibs: string | null = null;
  private errorEscala: string | null = null;
  private ultimoPedidoGibs = 0;
  private ultimoPedidoEscala = 0;
  /** Ya respondió GIBS para la capa actual: recién ahí se puede decir si sus imágenes están viejas. */
  private gibsConsultado = false;
  private estadoProgramado = false;
  /** Rayos del GLM encima del satélite: el usuario los puede apagar. */
  private rayosActivos = true;
  private indiceRayos: IndiceRayos | null = null;
  private errorRayos: string | null = null;
  private ultimoPedidoRayos = 0;
  /** Ventanas de rayos ya bajadas, por hora de inicio. */
  private readonly ventanasRayos = new Map<number, VentanaRayos>();
  /** Ventanas que no se pudieron bajar, con el motivo. Se vuelven a probar cuando llega un índice nuevo. */
  private readonly fallasRayos = new Map<number, string>();
  /** Inicio de la ventana que se está bajando, o null. */
  private ventanaPedida: number | null = null;
  private readonly satelite: SateliteEnMapa;
  private readonly pronostico: PronosticoEnMapa;
  /** Horas que siguen a la elegida, bajadas de antemano al caché de la capa. */
  private readonly precarga = new Precarga(precargarCapa);
  /** Animación de las horas siguientes a la elegida, mientras corre. */
  private animacion: Animacion<HoraSiguiente> | null = null;
  /** Hora elegida y cuadros de la animación, fijados al apretar ▶. */
  private tandaAnimada: Tanda | null = null;
  /** Por qué se pausó sola la animación. Se borra con la próxima acción del usuario. */
  private avisoAnimacion: string | null = null;
  private readonly barra: BarraTiempo;
  private readonly marca: PuntoEnMapa;
  private readonly rayos: RayosEnMapa;
  private readonly panel: PanelPunto;
  /** Error reciente de los modelos en Rosario Aero: lo muestran el panel y el aviso de confianza. */
  private readonly verificacion = new DatosVerificacion();
  /** Modelo propio de viento en Rosario Aero: lo muestra solo el panel. */
  private readonly propio = new DatosPropio();
  /** Punto del panel: la zona de datos de los .om lo incluye aunque salga de la vista. */
  private puntoZona: { readonly lat: number; readonly lon: number } = PUNTO_FIJO;

  constructor(
    mapa: MapLibreMap,
    private readonly ui: Elementos,
    /** Por qué no cargó el mapa base, o null si cargó. */
    private readonly problemaMapaBase: string | null,
  ) {
    this.variableEfectiva = this.capaPronostico.variable;
    // Zona de datos de los .om: la vista y el punto del panel. Se fija antes del
    // primer pedido de una capa o de la precarga, y cambia al mover el mapa. Si
    // sale de la anterior, la capa vuelve a pedir sus tiles.
    fijarZona(mapa, this.puntoZona);
    mapa.on('moveend', () => {
      if (fijarZona(mapa, this.puntoZona)) this.pronostico.recargarZona();
    });
    this.satelite = new SateliteEnMapa(mapa);
    this.pronostico = new PronosticoEnMapa(mapa, this.opacidad, () => {
      this.dibujar();
      this.revisarPrecarga();
    });
    this.marca = new PuntoEnMapa(mapa);
    this.rayos = new RayosEnMapa(mapa, CAPA_RAYOS);
    this.panel = new PanelPunto(
      ui.panel,
      new DatosPunto(),
      this.verificacion,
      this.propio,
      this.capaPronostico.variable,
      (punto, celda) => {
        this.marca.mostrar(punto.lat, punto.lon, celda);
        // Antes de que el panel lea el valor de la capa en el punto.
        this.puntoZona = punto;
        if (fijarZona(mapa, punto)) this.pronostico.recargarZona();
      },
      () => {
        this.programarEstado();
      },
      esCelular(),
    );
    this.verificacion.alCambiar(() => {
      this.dibujar();
    });
    mapa.on('click', (evento) => {
      this.panel.fijarPunto(evento.lngLat.lat, evento.lngLat.lng, null);
      // En el celular, el panel plegado se abre con el punto elegido, en lugar de los selectores.
      if (esCelular()) {
        cerrarCapas();
        this.panel.abrir();
      }
    });
    this.barra = new BarraTiempo(
      ui.barra,
      (i) => {
        this.siguiendoUltima = !this.barra.reproduciendo && i === indiceUltimaImagen(this.eje);
        this.avisoAnimacion = null;
        this.mostrar(i);
      },
      {
        reproducir: () => {
          this.reproducirPronostico();
        },
        pausar: () => {
          this.pausarPronostico();
        },
      },
    );
    dibujarSelector(ui.selector, CAPAS_SATELITE, this.capa, (capa) => void this.cambiarCapa(capa), {
      capa: CAPA_RAYOS,
      activos: this.rayosActivos,
      alCambiar: (activos) => void this.cambiarRayos(activos),
    });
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
    this.programarEstado();
  }

  /** Dominio del que sale la capa de pronóstico elegida. */
  private get dominio(): Dominio {
    return this.modelo.dominios[this.capaPronostico.variable];
  }

  /** Dominios de S3 que hacen falta: el de la capa elegida y, con la lluvia, el ensamble. */
  private dominiosEnUso(): Dominio[] {
    const ensamble = this.modelo.ensambleMapa;
    const conEnsamble = this.capaPronostico.variable === 'precipitation' && ensamble !== null;
    return conEnsamble ? [this.dominio, ensamble] : [this.dominio];
  }

  /** Capa que corresponde a un paso: más allá de 5 días, la lluvia es la probabilidad del ensamble. */
  private capaEfectiva(paso: Paso | null): CapaEfectiva {
    const ensamble = this.modelo.ensambleMapa;
    if (
      paso?.tipo === 'pronostico' &&
      ensamble !== null &&
      this.capaPronostico.variable === 'precipitation' &&
      tramoHorizonte(Date.now(), paso.hora.getTime()) === 'largo'
    ) {
      return { capa: pronosticoProbabilidad, dominio: ensamble, ensamble: true };
    }
    return { capa: this.capaPronostico, dominio: this.dominio, ensamble: false };
  }

  async iniciar(): Promise<void> {
    await Promise.all([
      this.pedirGibs(),
      ...this.dominiosEnUso().map((d) => this.pedirDominio(d.id)),
      this.pedirEscala(),
      this.pedirRayos(),
    ]);
    this.reconstruir();
    document.documentElement.dataset['ejeListo'] = 'si';
    // Cada minuto la ventana puede correrse; los pedidos respetan su propio intervalo.
    setInterval(() => void this.refrescar(), 60_000);
    document.addEventListener('visibilitychange', () => void this.refrescar());
  }

  private async refrescar(): Promise<void> {
    if (document.visibilityState !== 'visible') return;
    const ahora = Date.now();
    const pedidos: Promise<void>[] = this.dominiosEnUso().map((d) => this.pedirDominio(d.id));
    const esperaGibs = this.errorGibs === null ? REFRESCO_GIBS_MS : REINTENTO_TRAS_ERROR_MS;
    if (ahora - this.ultimoPedidoGibs >= esperaGibs) pedidos.push(this.pedirGibs());
    if (this.errorEscala !== null && ahora - this.ultimoPedidoEscala >= REINTENTO_TRAS_ERROR_MS) {
      pedidos.push(this.pedirEscala());
    }
    const esperaRayos = this.errorRayos === null ? REFRESCO_RAYOS_MS : REINTENTO_TRAS_ERROR_MS;
    if (this.rayosActivos && ahora - this.ultimoPedidoRayos >= esperaRayos) pedidos.push(this.pedirRayos());
    await Promise.all(pedidos);
    this.reconstruir();
    this.panel.refrescar();
  }

  private async cambiarCapa(capa: CapaSatelite): Promise<void> {
    this.barra.pausar();
    this.capa = capa;
    this.publicadas = new Set();
    this.gibsConsultado = false;
    this.siguiendoUltima = true;
    this.reconstruir();
    await Promise.all([this.pedirGibs(), this.pedirEscala()]);
    this.reconstruir();
  }

  private async cambiarPronostico(modelo: ModeloPronostico, capa: CapaPronostico): Promise<void> {
    this.avisoAnimacion = null;
    this.modelo = modelo;
    this.capaPronostico = capa;
    this.variableEfectiva = this.capaEfectiva(this.eje.pasos[this.indice] ?? null).capa.variable;
    this.panel.fijarVariable(this.variableEfectiva);
    // Primero las horas del dominio nuevo: con un eje sin pronóstico se perdería la hora elegida.
    // Mientras llegan, el encabezado ya avisa que la capa elegida está cargando.
    this.cargandoDominio = true;
    // Un cambio de modelo o de variable pausa la animación. Va después de marcar
    // que se cargan las horas nuevas, así no se precarga nada del modelo anterior.
    this.barra.pausar();
    this.dibujar();
    this.revisarPrecarga();
    await Promise.all(this.dominiosEnUso().map((d) => this.pedirDominio(d.id)));
    if (this.modelo !== modelo || this.capaPronostico !== capa) return;
    this.cargandoDominio = false;
    this.reconstruir();
  }

  private async cambiarRayos(activos: boolean): Promise<void> {
    this.rayosActivos = activos;
    this.actualizarRayos();
    this.dibujar();
    if (!activos || Date.now() - this.ultimoPedidoRayos < REFRESCO_RAYOS_MS) return;
    await this.pedirRayos();
    this.actualizarRayos();
    this.dibujar();
  }

  /**
   * Pide el índice de rayos. Las ventanas ya bajadas que el trabajo volvió a
   * armar (con más archivos del GLM) o que salieron del índice se descartan.
   */
  private async pedirRayos(): Promise<void> {
    this.ultimoPedidoRayos = Date.now();
    try {
      const indice = await pedirIndiceRayos();
      for (const [t, ventana] of this.ventanasRayos) {
        const enIndice = buscarVentana(indice, new Date(t));
        if (enIndice === null || enIndice.archivos !== ventana.archivos) this.ventanasRayos.delete(t);
      }
      this.fallasRayos.clear();
      this.indiceRayos = indice;
      this.errorRayos = null;
    } catch (error) {
      this.errorRayos = mensajeError(error);
    }
  }

  /**
   * Dibuja los rayos del paso elegido: la ventana de 10 min que empieza a la
   * hora del paso observado. Si todavía no está bajada, la pide y la dibuja al
   * llegar, siempre que el paso siga siendo el mismo.
   */
  private actualizarRayos(): void {
    const paso = this.eje.pasos[this.indice] ?? null;
    const indice = this.indiceRayos;
    if (!this.rayosActivos || paso?.tipo !== 'observado' || indice === null) {
      this.rayos.mostrar(null);
      return;
    }
    const inicio = paso.hora.getTime();
    const bajada = this.ventanasRayos.get(inicio);
    if (bajada !== undefined) {
      this.rayos.mostrar(bajada);
      return;
    }
    this.rayos.mostrar(null);
    if (buscarVentana(indice, paso.hora) === null || this.fallasRayos.has(inicio) || this.ventanaPedida === inicio) {
      return;
    }
    this.ventanaPedida = inicio;
    pedirVentanaRayos(paso.hora)
      .then(
        (ventana) => {
          this.ventanasRayos.set(inicio, ventana);
        },
        (error: unknown) => {
          this.fallasRayos.set(inicio, mensajeError(error));
        },
      )
      .finally(() => {
        if (this.ventanaPedida === inicio) this.ventanaPedida = null;
        this.actualizarRayos();
        this.dibujar();
      });
  }

  /** Qué dice el encabezado de los rayos del paso elegido. */
  private vistaRayos(paso: Paso | null): VistaRayos {
    const base = { capa: CAPA_RAYOS, activos: this.rayosActivos, ventana: this.rayos.ventanaVisible };
    const indice = this.indiceRayos;
    if (!this.rayosActivos || paso?.tipo !== 'observado') return { ...base, cargando: false, aviso: null };
    if (indice === null) {
      return {
        ...base,
        cargando: this.errorRayos === null,
        aviso: this.errorRayos === null ? null : `No se pudieron leer los rayos: ${this.errorRayos}.`,
      };
    }
    const falla = this.fallasRayos.get(paso.hora.getTime());
    if (falla !== undefined) return { ...base, cargando: false, aviso: `No se pudieron leer los rayos de esta hora: ${falla}.` };
    if (base.ventana === null && buscarVentana(indice, paso.hora) === null) {
      const fin = finUltimaVentana(indice);
      const pendiente = fin === null || paso.hora.getTime() >= fin.getTime();
      return {
        ...base,
        cargando: false,
        aviso: pendiente ? 'Los rayos de esta hora todavía no están publicados.' : 'No hay rayos publicados para esta hora.',
      };
    }
    return { ...base, cargando: base.ventana === null, aviso: null };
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
      this.gibsConsultado = true;
    } catch (error) {
      if (capa.id === this.capa.id) this.errorGibs = mensajeError(error);
    }
  }

  /**
   * Pide los metadatos de un dominio: latest.json e in-progress.json en
   * Open-Meteo, wrf/ultimo.json en el WRF. No los pide si se pidieron hace menos
   * de REFRESCO_MODELO_MS (REINTENTO_TRAS_ERROR_MS si falló) o si ya hay un
   * pedido en curso. Los metadatos anteriores se conservan hasta que llegan los
   * nuevos.
   */
  private pedirDominio(id: string): Promise<void> {
    const enCurso = this.pedidosDominio.get(id);
    if (enCurso) return enCurso;
    const dominio = buscarDominio(id);
    if (dominio === undefined) return Promise.resolve();
    const anterior = this.dominios.get(id);
    const pedido = Date.now();
    const espera = anterior?.error === null ? REFRESCO_MODELO_MS : REINTENTO_TRAS_ERROR_MS;
    if (anterior && pedido - anterior.pedido < espera) return Promise.resolve();
    const promesa = Promise.allSettled(pedirCorridas(dominio))
      .then(([ultima, publicandose]) => {
        if (ultima.status === 'fulfilled') {
          const enCurso = publicandose.status === 'fulfilled' ? publicandose.value : null;
          this.dominios.set(id, { meta: ultima.value, enCurso, pedido, error: null });
        } else {
          this.dominios.set(id, {
            meta: anterior?.meta ?? null,
            enCurso: anterior?.enCurso ?? null,
            pedido,
            error: mensajeError(ultima.reason),
          });
        }
      })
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
    this.ultimoPedidoEscala = Date.now();
    try {
      this.escalas.set(nombre, await pedirEscala(nombre));
      this.errorEscala = null;
    } catch (error) {
      this.errorEscala = mensajeError(error);
    }
  }

  /** Rearma el eje con los datos actuales y conserva la hora elegida si sigue existiendo. */
  private reconstruir(): void {
    const anterior = this.eje.pasos[this.indice];
    const ahora = new Date();
    const eje = armarEje(
      ahora,
      this.publicadas,
      this.dominios.get(this.dominio.id)?.meta?.horasValidez ?? [],
      VENTANA_OBSERVADA_MIN,
      PASO_OBSERVADO_MIN,
    );
    if (this.animacion !== null) {
      const visible = anterior === undefined ? -1 : buscarPaso(eje, anterior);
      if (visible >= 0 && this.cuadrosVigentes(eje)) {
        // Mientras los cuadros sigan valiendo, el refresco no toca la capa.
        this.eje = eje;
        this.indice = visible;
        this.satelite.sincronizar(
          this.capa,
          eje.pasos.filter((p) => p.tipo === 'observado' && p.disponible).map((p) => p.hora),
        );
        this.barra.actualizar(eje, visible, marcasHorizonte(eje, ahora.getTime()));
        this.dibujar();
        return;
      }
      // Corrida nueva, o la hora elegida salió del eje: se pausa y sigue como siempre.
      this.barra.pausar();
    }
    let indice = anterior && !this.siguiendoUltima ? buscarPasoCercano(eje, anterior) : -1;
    if (indice < 0) indice = indiceUltimaImagen(eje);
    if (indice < 0) indice = eje.indiceCorte - 1;
    this.eje = eje;

    const horasConImagen = eje.pasos.filter((p) => p.tipo === 'observado' && p.disponible).map((p) => p.hora);
    this.satelite.sincronizar(this.capa, horasConImagen);
    this.barra.actualizar(eje, indice, marcasHorizonte(eje, ahora.getTime()));
    this.mostrar(indice);
  }

  /** Capa de pronóstico para un paso, o null con el motivo en `avisoPronostico`. */
  private urlPronostico(paso: PasoPronostico, efectiva: CapaEfectiva): string | null {
    const { capa, dominio } = efectiva;
    const estado = this.dominios.get(dominio.id);
    const meta = estado?.meta ?? null;
    if (meta === null) {
      const error = estado?.error ?? null;
      this.avisoPronostico = error === null ? null : `No se pudieron leer las horas de ${dominio.nombre}: ${error}.`;
      return null;
    }
    const propio = indicePropioMapa(meta);
    if (dominio.proveedor === 'propio' && !meta.variables.includes(capa.variable)) {
      this.avisoPronostico = `El ${dominio.nombre.replace(/^M/, 'm')} solo calcula el viento: elegí la capa Viento.`;
      return null;
    }
    if (!corridaTraeCapa(meta, capa)) {
      this.avisoPronostico = `La corrida de ${dominio.nombre} no trae ${capa.nombre}.`;
      return null;
    }
    if (propio !== null) {
      // Solo hay archivo en las horas publicadas: el resto dice por qué no.
      const motivo = motivoSinMapa(propio, paso.hora);
      if (motivo !== null) {
        this.avisoPronostico = motivo;
        return null;
      }
    }
    if (efectiva.ensamble && !meta.horasValidez.some((h) => h.getTime() === paso.hora.getTime())) {
      // El eje sigue las horas del modelo elegido; el ensamble puede tener pasos más largos o terminar antes.
      const ultima = meta.horasValidez.at(-1) ?? null;
      this.avisoPronostico =
        ultima !== null && paso.hora > ultima
          ? `La corrida de ${dominio.nombre} llega hasta el ${formatearDiaHora(ultima)}: no hay probabilidad de lluvia para esta hora.`
          : `${dominio.nombre} no tiene datos para esta hora: elegí una hora vecina para ver la probabilidad de lluvia.`;
      return null;
    }
    this.avisoPronostico = null;
    return urlCapa(
      dominio,
      urlArchivo(dominio, meta.horaCorrida, paso.hora),
      capa.variable,
      paso.hora,
      meta.horasValidez,
    );
  }

  private mostrar(indice: number): void {
    this.indice = indice;
    const paso = this.eje.pasos[indice] ?? null;
    const plantilla = this.satelite.mostrar(paso?.tipo === 'observado' ? paso.hora : null);
    this.panel.fijarHora(paso?.tipo === 'pronostico' ? paso.hora : null);
    this.horaTileVisible = plantilla === null ? null : horaDeUrlTile(plantilla);

    // El panel cambia de pestaña solo cuando cambia la variable que muestra el mapa:
    // así respeta la pestaña que eligió el usuario.
    const efectiva = this.capaEfectiva(paso);
    if (paso?.tipo === 'pronostico' && efectiva.capa.variable !== this.variableEfectiva) {
      this.variableEfectiva = efectiva.capa.variable;
      this.panel.fijarVariable(this.variableEfectiva);
    }

    if (this.esperaPronostico !== null) clearTimeout(this.esperaPronostico);
    this.esperaPronostico = null;
    if (paso?.tipo === 'pronostico') {
      const url = this.urlPronostico(paso, efectiva);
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
    this.actualizarRayos();
    this.dibujar();
    this.revisarPrecarga();
  }

  /**
   * Precarga los archivos de las horas que siguen a la elegida, con su mismo
   * dominio, corrida y variable, recién cuando la elegida ya se ve. Mientras la
   * elegida carga, o con el satélite, no se precarga nada. Solo llena el caché:
   * el encabezado y la capa siguen mostrando la hora elegida.
   */
  private revisarPrecarga(): void {
    // Mientras se anima, la tanda de la hora elegida queda anclada: no se corta ni se reinicia.
    if (this.animacion !== null) return;
    const pedida = this.urlPronosticoPedida;
    const capaArchivo = pedida === null ? null : leerUrlCapa(pedida);
    const archivo = capaArchivo === null ? null : leerUrlArchivo(capaArchivo.urlArchivo);
    if (pedida === null || capaArchivo === null || archivo === null) {
      this.precarga.cancelar([]);
      return;
    }
    if (this.cargandoDominio || this.pronostico.urlVisible !== pedida) {
      // La hora elegida va primero: se corta lo pendiente, salvo el archivo de esa
      // misma hora y los de la tanda que va a seguir, que se aprovechan.
      const siguiente = this.cargandoDominio ? null : this.tanda(pedida, this.eje);
      this.precarga.cancelar([
        { urlArchivo: capaArchivo.urlArchivo, variable: capaArchivo.variable },
        ...(siguiente?.horas.map((h) => h.archivo) ?? []),
      ]);
      return;
    }
    const tanda = this.tanda(pedida, this.eje);
    if (tanda === null) {
      this.precarga.cancelar([]);
      return;
    }
    this.precarga.iniciar(tanda.clave, tanda.horas.map((h) => h.archivo));
  }

  /**
   * Horas que siguen a la de esta capa, dentro de las `HORAS_PRECARGA`
   * siguientes del eje, con su mismo dominio, corrida y variable. Son las que
   * precarga la precarga y las que anima ▶. Null si la capa no es de la última
   * corrida leída.
   */
  private tanda(urlElegida: string, eje: Eje): Tanda | null {
    const capaArchivo = leerUrlCapa(urlElegida);
    const archivo = capaArchivo === null ? null : leerUrlArchivo(capaArchivo.urlArchivo);
    if (capaArchivo === null || archivo === null) return null;
    const meta = this.dominios.get(archivo.dominio)?.meta ?? null;
    const dominio = buscarDominio(archivo.dominio);
    if (meta === null || dominio === undefined || meta.horaCorrida.getTime() !== archivo.horaCorrida.getTime()) {
      return null;
    }
    // El modelo propio tiene archivo solo en las horas publicadas, no en todas las del eje.
    const propio = indicePropioMapa(meta);
    const horas = horasParaPrecargar(
      eje.pasos.filter((p) => p.tipo === 'pronostico').map((p) => p.hora),
      archivo.horaValidez,
      propio === null ? meta.horasValidez : propio.horas.map((h) => h.hora),
      (hora) => {
        const efectiva = this.capaEfectiva({ tipo: 'pronostico', hora });
        return efectiva.dominio.id === archivo.dominio && efectiva.capa.variable === capaArchivo.variable;
      },
      HORAS_PRECARGA,
    );
    return {
      clave: urlElegida,
      elegida: archivo.horaValidez,
      horas: horas.map((hora) => {
        const url = urlArchivo(dominio, archivo.horaCorrida, hora);
        return {
          hora,
          urlCapa: urlCapa(dominio, url, capaArchivo.variable, hora, meta.horasValidez),
          archivo: { urlArchivo: url, variable: capaArchivo.variable },
        };
      }),
    };
  }

  /**
   * ▶ en una hora de pronóstico: anima las horas que siguen a la elegida, las
   * mismas que baja la precarga, fijadas ahora. La tanda de la precarga queda
   * anclada a la hora elegida; si todavía no había arrancado, arranca.
   */
  private reproducirPronostico(): void {
    const pedida = this.urlPronosticoPedida;
    const tanda = pedida === null || this.cargandoDominio ? null : this.tanda(pedida, this.eje);
    if (tanda === null || !animable(tanda.horas)) {
      this.barra.pausar();
      return;
    }
    this.avisoAnimacion = null;
    this.siguiendoUltima = false;
    // La hora elegida no se anima: si su capa todavía no se pidió, ya no hace falta.
    if (this.esperaPronostico !== null) clearTimeout(this.esperaPronostico);
    this.esperaPronostico = null;
    this.precarga.iniciar(tanda.clave, tanda.horas.map((h) => h.archivo));
    const animacion = new Animacion<HoraSiguiente>(
      tanda.horas,
      (h) => this.precarga.esperar(h.archivo),
      {
        cargar: (h) => this.pronostico.preparar(h.urlCapa),
        mostrar: (h) => this.mostrarCuadro(h),
      },
      RELOJ,
      INTERVALO_ANIMACION_MS,
      (h, parada) => {
        this.animacionParada(h, parada);
      },
    );
    this.animacion = animacion;
    this.tandaAnimada = tanda;
    animacion.iniciar();
    this.dibujar();
  }

  /** Muestra un cuadro ya cargado: la barra, el panel y el encabezado cambian con la capa. */
  private mostrarCuadro(cuadro: HoraSiguiente): ResultadoCarga {
    const indice = buscarPaso(this.eje, { tipo: 'pronostico', hora: cuadro.hora });
    if (indice < 0) return { estado: 'cortado' };
    if (!this.pronostico.listaParaSoltar(cuadro.urlCapa)) {
      return { estado: 'fallo', motivo: this.pronostico.error ?? 'la capa no terminó de cargar' };
    }
    // Primero el estado y después la capa: al cambiar la capa se redibuja todo de una vez.
    this.indice = indice;
    this.urlPronosticoPedida = cuadro.urlCapa;
    this.avisoPronostico = null;
    this.barra.marcar(indice);
    this.panel.fijarHora(cuadro.hora);
    this.pronostico.soltar();
    return { estado: 'listo' };
  }

  /** La animación se paró sola: por una falla lo dice el encabezado; por un corte, nada. */
  private animacionParada(cuadro: HoraSiguiente, parada: Parada): void {
    if (parada.estado === 'fallo') {
      const efectiva = this.capaEfectiva({ tipo: 'pronostico', hora: cuadro.hora });
      this.avisoAnimacion =
        `La animación quedó en pausa: no se pudo cargar ${efectiva.capa.nombre} · ${efectiva.dominio.nombre} ` +
        `de las ${formatearDiaHora(cuadro.hora)} (${parada.motivo}).`;
    }
    this.barra.pausar();
    this.pausarPronostico();
  }

  /**
   * Pausa la animación del pronóstico. Queda el cuadro que se ve, el que se
   * cargaba oculto se descarta y vuelve la precarga normal desde ese cuadro.
   */
  private pausarPronostico(): void {
    const animacion = this.animacion;
    if (animacion === null) return;
    animacion.detener();
    this.animacion = null;
    this.tandaAnimada = null;
    // La capa del cuadro que se ve, o la de la hora elegida si todavía no se vio ninguno.
    const pedida = this.urlPronosticoPedida;
    if (pedida !== null) this.pronostico.mostrar(pedida);
    this.dibujar();
    this.revisarPrecarga();
  }

  /** Los cuadros fijados al apretar ▶ siguen valiendo en este eje: misma corrida, misma capa y la hora elegida en el eje. */
  private cuadrosVigentes(eje: Eje): boolean {
    const fijada = this.tandaAnimada;
    if (fijada === null || buscarPaso(eje, { tipo: 'pronostico', hora: fijada.elegida }) < 0) return false;
    const actual = this.tanda(fijada.clave, eje);
    return (
      actual !== null &&
      actual.horas.length === fijada.horas.length &&
      actual.horas.every((h, i) => h.urlCapa === fijada.horas[i]?.urlCapa)
    );
  }

  /** Capa de pronóstico en pantalla, leída de su URL. */
  private pronosticoVisible(): PronosticoVisible | null {
    const url = this.pronostico.urlVisible;
    const capaArchivo = url === null ? null : leerUrlCapa(url);
    const archivo = capaArchivo === null ? null : leerUrlArchivo(capaArchivo.urlArchivo);
    const capa = CAPAS_PANEL.find((c) => c.variable === capaArchivo?.variable);
    if (capaArchivo === null || archivo === null || capa === undefined) return null;
    return { capa, archivo, horasPaso: capaArchivo.horasPaso };
  }

  /** El mapa muestra una variable y un modelo que mide la verificación: el aviso de confianza suma su número. */
  private mapaUsaVerificacion(): boolean {
    const visible = this.pronosticoVisible();
    return (
      visible !== null &&
      visible.capa.variable === VARIABLE_VERIFICADA &&
      DOMINIOS_VERIFICADOS.includes(visible.archivo.dominio)
    );
  }

  /** Índice del modelo propio en el mapa, si ya se leyó. */
  private indicePropio(): IndicePropioMapa | null {
    const meta = this.dominios.get(DOMINIO_PROPIO_MAPA)?.meta ?? null;
    return meta === null ? null : indicePropioMapa(meta);
  }

  /** Problemas de cada fuente, para el aviso de arriba. */
  private problemas(): ProblemaFuente[] {
    const ahora = Date.now();
    const lista: ProblemaFuente[] = [];
    if (this.problemaMapaBase !== null) {
      lista.push({ fuente: 'mapa-base', estado: 'caida', parte: 'mapa base', detalle: this.problemaMapaBase });
    }

    if (this.errorGibs !== null) {
      lista.push({
        fuente: 'gibs',
        estado: 'caida',
        parte: `horas publicadas de ${this.capa.nombre}`,
        detalle: this.errorGibs,
      });
    } else if (this.gibsConsultado) {
      const ultima = this.publicadas.size === 0 ? null : new Date(Math.max(...this.publicadas));
      if (imagenVieja(ahora, ultima)) {
        lista.push({
          fuente: 'gibs',
          estado: 'vieja',
          parte: this.capa.nombre,
          detalle:
            ultima === null
              ? `no publicó imágenes en las últimas ${String((VENTANA_OBSERVADA_MIN + 60) / 60)} h`
              : `la última imagen es de las ${formatearHora(ultima)} (${formatearDistancia(new Date(ahora), ultima)})`,
        });
      }
    }
    if (this.errorEscala !== null) {
      lista.push({ fuente: 'gibs', estado: 'caida', parte: 'escala de colores', detalle: this.errorEscala });
    }

    if (this.rayosActivos && this.errorRayos !== null) {
      lista.push({ fuente: 'rayos', estado: 'caida', parte: 'índice de rayos', detalle: this.errorRayos });
    } else if (this.rayosActivos && this.indiceRayos !== null) {
      const fin = finUltimaVentana(this.indiceRayos);
      if (rayosViejos(ahora, fin)) {
        lista.push({
          fuente: 'rayos',
          estado: 'vieja',
          parte: 'rayos del GLM',
          detalle:
            fin === null
              ? 'no hay rayos publicados en las últimas 3 h'
              : `los últimos publicados son hasta las ${formatearHora(fin)} (${formatearDistancia(new Date(ahora), fin)})`,
        });
      }
    }

    for (const dominio of this.dominiosEnUso()) {
      const estado = this.dominios.get(dominio.id);
      if (estado === undefined) continue;
      const fuente = fuenteDeDominio(dominio);
      const esPropio = dominio.proveedor === 'propio';
      const parte = esPropio ? 'viento en el mapa' : dominio.nombre;
      if (estado.error !== null) {
        lista.push({ fuente, estado: 'caida', parte, detalle: estado.error });
        continue;
      }
      const meta = estado.meta;
      const modificada = meta?.modificada ?? null;
      if (meta === null || modificada === null) continue;
      // El modelo propio se publica solo cuando cambian sus corridas de entrada: vale el mismo límite que en el panel.
      if (esPropio && propioViejo(ahora, modificada)) {
        lista.push({
          fuente,
          estado: 'vieja',
          parte,
          detalle: `la última publicación es del ${formatearFechaUtc(modificada)}, ${formatearDistancia(new Date(ahora), modificada)}`,
        });
      } else if (!esPropio && corridaVieja(ahora, modificada, dominio.horasEntreCorridas * HORA_MS)) {
        lista.push({
          fuente,
          estado: 'vieja',
          parte,
          detalle: `la última corrida es la ${formatearFechaUtc(meta.horaCorrida)}, publicada ${formatearDistancia(new Date(ahora), modificada)}`,
        });
      }
    }
    if (this.pronostico.error !== null) {
      lista.push({
        fuente: fuenteDeDominio(this.capaEfectiva(this.eje.pasos[this.indice] ?? null).dominio),
        estado: 'caida',
        parte: 'archivo de la hora elegida',
        detalle: 'no se pudo cargar',
      });
    }

    lista.push(...this.panel.problemas(ahora));
    // La verificación se avisa solo mientras algo la muestra.
    if (this.mapaUsaVerificacion() || this.panel.usaVerificacion()) lista.push(...this.verificacion.problemas(ahora));
    if (this.panel.usaPropio()) lista.push(...this.propio.problemas(ahora));
    return lista;
  }

  /** Redibuja el aviso de fuentes una sola vez por tarea, aunque lo pidan varias partes. */
  private programarEstado(): void {
    if (this.estadoProgramado) return;
    this.estadoProgramado = true;
    queueMicrotask(() => {
      this.estadoProgramado = false;
      dibujarEstadoFuentes(this.ui.estado, this.problemas());
    });
  }

  /** Encabezado, leyenda y marcas para las pruebas, según lo que está en pantalla. */
  private dibujar(): void {
    const paso = this.eje.pasos[this.indice] ?? null;
    const visible = this.pronosticoVisible();
    const efectiva = this.capaEfectiva(paso);
    const pedida = this.urlPronosticoPedida;
    const tanda =
      paso?.tipo === 'pronostico' && pedida !== null && !this.cargandoDominio ? this.tanda(pedida, this.eje) : null;
    this.barra.fijarAnimable(tanda !== null && animable(tanda.horas));
    const raiz = document.documentElement.dataset;
    raiz['horaTile'] = this.horaTileVisible ?? '';
    raiz['capaOm'] = this.pronostico.urlVisible ?? '';
    const url = this.pronostico.urlVisible;
    this.panel.fijarCapaEnMapa(
      visible === null || url === null
        ? null
        : { url, capa: visible.capa, archivo: visible.archivo, recarga: this.pronostico.recargas },
    );

    if (paso?.tipo === 'pronostico') {
      dibujarLeyendaPronostico(this.ui.leyenda, visible?.capa ?? efectiva.capa);
    } else {
      const escala = this.capa.escalaGibs === null ? null : (this.escalas.get(this.capa.escalaGibs) ?? null);
      dibujarLeyenda(this.ui.leyenda, this.capa, escala, this.errorEscala);
      if (this.rayosActivos) agregarLeyendaRayos(this.ui.leyenda, CAPA_RAYOS);
    }

    // Corrida más nueva en publicación para el dominio de la capa visible.
    const enCurso =
      visible === null
        ? null
        : corridaEnCurso(visible.archivo.horaCorrida, this.dominios.get(visible.archivo.dominio)?.enCurso ?? null);

    if (this.mapaUsaVerificacion()) this.verificacion.pedir();
    const errorCapa = this.pronostico.error;
    const ultima = this.eje.pasos[indiceUltimaImagen(this.eje)] ?? null;
    dibujarEncabezado(this.ui.encabezado, {
      ahora: new Date(),
      paso,
      capa: this.capa,
      ultimaImagen: ultima?.hora ?? null,
      horaTileVisible: this.horaTileVisible,
      pronostico: {
        capaElegida: efectiva.capa,
        dominioElegido: efectiva.dominio,
        visible,
        cargando:
          this.cargandoDominio ||
          (this.urlPronosticoPedida !== null && this.pronostico.urlVisible !== this.urlPronosticoPedida),
        aviso:
          this.avisoAnimacion ??
          this.avisoPronostico ??
          (errorCapa === null ? null : `No se pudo cargar la capa de pronóstico: ${errorCapa}`),
        enCurso,
        verificacion: this.verificacion.datos,
        propio: this.indicePropio(),
      },
      sateliteCaido: this.errorGibs !== null,
      rayos: this.vistaRayos(paso),
    });
    this.programarEstado();
  }
}

export async function iniciarApp(mapa: MapLibreMap): Promise<void> {
  const ui: Elementos = {
    encabezado: elemento('encabezado'),
    estado: elemento('estado-fuentes'),
    selector: elemento('selector'),
    pronostico: elemento('pronostico'),
    leyenda: elemento('leyenda'),
    barra: elemento('barra-tiempo'),
    panel: elemento('panel-punto'),
  };
  registrarProtocolos();
  prepararCelular(mapa);
  // Si el mapa base no carga, se sigue con un fondo liso: el resto no depende de él.
  const base = await esperarMapaBase(mapa);
  document.documentElement.dataset['mapaBase'] = base.problema === null ? 'si' : 'no';
  await new App(mapa, ui, base.problema).iniciar();
}
