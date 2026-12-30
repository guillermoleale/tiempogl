// Panel numérico: serie horaria de un punto, con los modelos lado a lado.

import {
  buscarDominio,
  DECIMALES_PUNTO,
  type Dominio,
  DOMINIO_PROPIO_MAPA,
  esSinDato,
  ESTACION_PROPIA,
  ESTACION_VERIFICADA,
  MODELOS_PANEL,
  type ModeloPronostico,
  NOMBRE_MODELO_PROPIO,
  nombreDominio,
  PUNTO_FIJO,
  VARIABLE_PROPIA,
  VARIABLE_VERIFICADA,
  type VariablePanel,
} from '../config';
import { corridaVieja, type ProblemaFuente } from '../estado/fuentes';
import { CAPAS_PANEL, type CapaPanel, celdaEnPunto, type ContornoCelda, valorEnPunto } from '../layers';
import { ATRIBUCION_OPEN_METEO, ENLACES } from '../sources/atribuciones';
import { horaGibs } from '../sources/gibs';
import type { ArchivoCorrida } from '../sources/openmeteo';
import { DECIMALES_API, redondearComoApi } from '../sources/puntual';
import type { HoraPropia, ModeloPropio } from '../sources/propio';
import { mensajeError } from '../sources/red';
import {
  buscarVentanaVerificacion,
  diasDeLaVentana,
  type VentanaVerificacion,
  type Verificacion,
} from '../sources/verificacion';
import { formatearDiaHora, formatearDistancia, formatearFechaUtc } from '../timeline/formato';
import { cortesHorizonte, MARCA_TRAMO, ORIGEN_AVISO, ROTULO_TRAMO, type Tramo, tramoHorizonte } from '../timeline/horizonte';
import { el } from '../ui/dom';
import type { DatosPunto, SerieConCorrida } from './datos';
import { GraficoPunto, type SerieGrafico } from './grafico';
import {
  type DatosPropio,
  formatearKmh,
  formatearMejora,
  formatearMes,
  horasPropias,
  nombreEntrada,
  nombreMetodo,
  textoCorridasDeEntrada,
  textoCorridasDeLaHora,
  textoPesos,
} from './propio';
import {
  type DatosVerificacion,
  formatearEma,
  formatearFecha,
  formatearSesgo,
  textoCasos,
  textoDias,
} from './verificacion';
import {
  comienzoDeHora,
  dominioDelPanel,
  formatearCoordenadas,
  formatearValor,
  horasDeLaTabla,
  redondearCoordenada,
  ultimaHoraDeLaCorrida,
  valoresDeLaCorrida,
  variablesPorDominio,
} from './serie';

export interface PuntoElegido {
  readonly lat: number;
  readonly lon: number;
  /** Nombre del lugar, o null si es un punto elegido en el mapa. */
  readonly nombre: string | null;
}

/** Capa de pronóstico que está en pantalla. */
export interface CapaEnMapa {
  readonly url: string;
  readonly capa: CapaPanel;
  readonly archivo: ArchivoCorrida;
  /** Cambia cuando la capa terminó de cargarse de nuevo con otra zona: el valor se vuelve a leer. */
  readonly recarga: number;
}

type EstadoSerie =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'listo'; readonly datos: SerieConCorrida }
  | { readonly estado: 'error'; readonly error: string };

interface ValorEnMapa {
  readonly clave: string;
  /** Valor de la capa en la celda de la API (o en el punto), redondeado como la API. */
  readonly valor: number | null;
  readonly contorno: ContornoCelda | null;
  readonly error: string | null;
}

/** Color de cada modelo en el gráfico y la tabla. Paleta categórica validada, en orden fijo. */
const COLORES_MODELO: Readonly<Record<string, string>> = {
  ecmwf_ifs: '#257de0',
  gfs: '#f47230',
  icon: '#00b894',
};

/**
 * Color del modelo propio: el cuarto de la misma paleta, validado con los tres de
 * arriba para líneas. Su línea va además punteada, para no depender del color.
 */
const COLOR_PROPIO = '#f2a600';

/** Encabezado corto de la columna del modelo propio: el nombre completo va en el título, el gráfico y el bloque de abajo. */
const ROTULO_COLUMNA_PROPIA = 'Propio';

/** Marcas de la línea «En el mapa» que leen las pruebas. */
const ATRIBUTOS_EN_MAPA = [
  'data-dominio',
  'data-variable',
  'data-hora-utc',
  'data-corrida-utc',
  'data-corrida-panel-utc',
  'data-valor',
  'data-valor-panel',
];

function colorModelo(modelo: ModeloPronostico): string {
  return COLORES_MODELO[modelo.id] ?? '#52606d';
}

/**
 * Celda del modelo propio en la tabla por hora. Sin valor si la hora está fuera de
 * lo que llega, o si su día de anticipación no pasó la compuerta.
 */
function celdaPropia(h: HoraPropia | undefined, iso: string): HTMLTableCellElement {
  const td = el('td', { clase: 'propio', atributos: { 'data-propio': 'si', 'data-hora-utc': iso } });
  if (h === undefined) {
    td.classList.add('fuera');
    return td;
  }
  td.dataset['valor'] = String(h.valor);
  td.dataset['dia'] = String(h.dia);
  td.title = textoCorridasDeLaHora(h);
  td.textContent = formatearKmh(h.valor);
  return td;
}

function capaDeVariable(variable: VariablePanel): CapaPanel {
  return CAPAS_PANEL.find((c) => c.variable === variable) ?? CAPAS_PANEL[0];
}


function muestra(modelo: ModeloPronostico): HTMLElement {
  const nodo = el('span', { clase: 'muestra', atributos: { 'aria-hidden': 'true' } });
  nodo.style.background = colorModelo(modelo);
  return nodo;
}

/**
 * Columna de la tabla: un modelo, con el dominio que sirve la variable elegida,
 * o sin dominio y con el motivo si el modelo no la tiene.
 */
interface Columna {
  readonly modelo: ModeloPronostico;
  readonly dominio: Dominio | null;
  readonly motivo: string | null;
  readonly estado: EstadoSerie | undefined;
  readonly valores: ReadonlyMap<number, number | null>;
}

/**
 * La API informa la celda del modelo que nombra `models`, no la del dominio:
 * para la probabilidad del ensamble ECMWF da la celda de 9 km de IFS. Ahí la
 * celda no se muestra y el mapa se lee en el punto elegido.
 */
function celdaDeLaApi(dominio: Dominio): boolean {
  return dominio.modeloApi === undefined;
}

export class PanelPunto {
  private punto: PuntoElegido = { ...PUNTO_FIJO };
  private hora: Date | null = null;
  private capaEnMapa: CapaEnMapa | null = null;
  /** Series del punto actual, por dominio. */
  private series = new Map<string, EstadoSerie>();
  /** Último pedido fallido de cada dominio con datos ya mostrados: se conservan los datos y se avisa. */
  private fallas = new Map<string, string>();
  private enMapa: ValorEnMapa | null = null;
  private plegado = false;
  /** Primera hora de la tabla dibujada: al empezar otra hora, la tabla se corre. */
  private desdeDibujado = 0;
  private readonly porDominio = variablesPorDominio(MODELOS_PANEL);
  /** Días de la ventana de verificación elegida, o null para la más larga. */
  private ventanaVerificacion: number | null = null;

  private readonly cabecera = el('div', { clase: 'cabecera' });
  private readonly cuerpo = el('div', { clase: 'cuerpo' });
  private readonly pestanas = el('div', { clase: 'pestanas', atributos: { role: 'tablist', 'aria-label': 'Variable' } });
  private readonly lineaMapa = el('div', { clase: 'en-mapa' });
  private readonly nodoGrafico = el('div', { clase: 'grafico' });
  private readonly contTabla = el('div', { clase: 'tabla', atributos: { tabindex: '0' } });
  private readonly nodoVerificacion = el('div', { clase: 'verificacion' });
  private readonly nodoPropio = el('div', { clase: 'propio' });
  private readonly fuentes = el('ul', { clase: 'fuentes' });
  private readonly notas = el('div', { clase: 'notas' });
  private readonly grafico = new GraficoPunto(this.nodoGrafico);

  constructor(
    private readonly raiz: HTMLElement,
    private readonly datos: DatosPunto,
    /** Error reciente de los modelos en Rosario Aero, compartido con el encabezado. */
    private readonly verificacion: DatosVerificacion,
    /** Modelo propio de viento en Rosario Aero (Fase 8, etapa C). */
    private readonly propio: DatosPropio,
    private variable: VariablePanel,
    /** Avisa el punto y la celda que hay que marcar en el mapa. */
    private readonly alCambiarMarca: (punto: PuntoElegido, celda: ContornoCelda | null) => void,
    /** Avisa que cambió el estado de la API: ver `problemas`. */
    private readonly alCambiarEstado: () => void = () => undefined,
    /** Empieza plegado: en el celular, para que el mapa quede a la vista. */
    plegado = false,
  ) {
    this.plegado = plegado;
    this.cuerpo.append(
      this.pestanas,
      this.lineaMapa,
      this.nodoGrafico,
      this.contTabla,
      this.nodoVerificacion,
      this.nodoPropio,
      this.fuentes,
      this.notas,
    );
    raiz.replaceChildren(this.cabecera, this.cuerpo);
    verificacion.alCambiar(() => {
      if (!this.plegado) this.dibujarVerificacion();
    });
    propio.alCambiar(() => {
      if (this.usaPropio()) this.dibujar();
      else this.alCambiarEstado();
    });
    this.alCambiarMarca(this.punto, null);
    this.pedir();
    this.dibujar();
  }

  /** Elige un punto. Se redondea: la caché, la API y la lectura del mapa usan el mismo punto. */
  fijarPunto(lat: number, lon: number, nombre: string | null): void {
    const punto: PuntoElegido = {
      lat: redondearCoordenada(lat, DECIMALES_PUNTO),
      lon: redondearCoordenada(lon, DECIMALES_PUNTO),
      nombre,
    };
    if (punto.lat === this.punto.lat && punto.lon === this.punto.lon && punto.nombre === this.punto.nombre) return;
    this.punto = punto;
    this.series = new Map();
    this.fallas = new Map();
    this.enMapa = null;
    this.alCambiarMarca(punto, null);
    this.pedir();
    this.dibujar();
  }

  /** Despliega el panel si estaba plegado. */
  abrir(): void {
    if (!this.plegado) return;
    this.plegado = false;
    this.dibujar();
  }

  get variableElegida(): VariablePanel {
    return this.variable;
  }

  fijarVariable(variable: VariablePanel): void {
    if (variable === this.variable) return;
    this.variable = variable;
    this.pedir();
    this.dibujar();
  }

  /** Hora elegida en la línea de tiempo, o null si es una hora observada. */
  fijarHora(hora: Date | null): void {
    if (hora?.getTime() === this.hora?.getTime()) return;
    this.hora = hora;
    this.marcarHora();
  }

  /** Capa de pronóstico en pantalla, o null si no hay. */
  fijarCapaEnMapa(capa: CapaEnMapa | null): void {
    if (capa?.url === this.capaEnMapa?.url) {
      // La misma capa, cargada de nuevo con otra zona: solo se vuelve a leer el valor.
      if (capa?.recarga !== this.capaEnMapa?.recarga) {
        this.capaEnMapa = capa;
        this.actualizarEnMapa();
      }
      return;
    }
    this.capaEnMapa = capa;
    this.pedir();
    this.actualizarEnMapa();
  }

  /**
   * Vuelve a mirar las corridas: la caché pide de nuevo solo lo que venció. Si
   * empezó otra hora, la tabla arranca en la nueva.
   */
  refrescar(): void {
    this.pedir();
    if (comienzoDeHora(Date.now()) !== this.desdeDibujado) this.dibujar();
    else {
      if (this.usaVerificacion()) this.verificacion.pedir();
      if (this.usaPropio()) this.propio.pedir();
    }
  }

  /** El punto es Rosario, el punto fijo: la verificación se mide en su estación, Rosario Aero. */
  private enRosario(): boolean {
    return this.punto.lat === PUNTO_FIJO.lat && this.punto.lon === PUNTO_FIJO.lon;
  }

  /** El panel muestra la verificación: desplegado, con la variable medida y el punto en Rosario. */
  usaVerificacion(): boolean {
    return !this.plegado && this.variable === VARIABLE_VERIFICADA && this.enRosario();
  }

  /** El panel muestra el modelo propio: desplegado, con el viento y el punto en Rosario. */
  usaPropio(): boolean {
    return !this.plegado && this.variable === VARIABLE_PROPIA && this.enRosario();
  }

  /** Horas del modelo propio que se muestran, o null si el panel no lo muestra o no está leído. */
  private horasDelPropio(desde: number): Map<number, HoraPropia> | null {
    if (!this.usaPropio()) return null;
    const datos = this.propio.datos;
    return datos === null ? null : horasPropias(datos, desde);
  }

  /** Dominios que hacen falta: los de la variable elegida y el de la capa en pantalla. */
  private dominiosNecesarios(): string[] {
    const ids: string[] = [];
    for (const modelo of MODELOS_PANEL) {
      const dominio = dominioDelPanel(modelo, this.variable);
      if (!esSinDato(dominio) && !ids.includes(dominio.id)) ids.push(dominio.id);
    }
    const enMapa = this.capaEnMapa?.archivo.dominio;
    if (enMapa !== undefined && this.porDominio.has(enMapa) && !ids.includes(enMapa)) ids.push(enMapa);
    return ids;
  }

  private pedir(): void {
    const punto = this.punto;
    for (const id of this.dominiosNecesarios()) {
      const variables = this.porDominio.get(id) ?? [];
      const modeloApi = buscarDominio(id)?.modeloApi ?? id;
      if (!this.series.has(id)) this.series.set(id, { estado: 'cargando' });
      this.datos.serie(id, variables, punto.lat, punto.lon, modeloApi).then(
        (datos) => {
          if (punto !== this.punto) return;
          const habiaFalla = this.fallas.delete(id);
          const anterior = this.series.get(id);
          if (anterior?.estado === 'listo' && anterior.datos === datos) {
            if (habiaFalla) this.alCambiarEstado();
            return;
          }
          this.series.set(id, { estado: 'listo', datos });
          this.dibujar();
          this.actualizarEnMapa();
        },
        (error: unknown) => {
          if (punto !== this.punto) return;
          // Si ya había datos de este punto, se conservan y se avisa.
          const anterior = this.series.get(id);
          if (anterior?.estado === 'listo') {
            this.fallas.set(id, mensajeError(error));
            this.alCambiarEstado();
            return;
          }
          this.series.set(id, { estado: 'error', error: mensajeError(error) });
          this.dibujar();
        },
      );
    }
  }

  /**
   * Problemas de la API para lo que muestra el panel: dominios sin respuesta y
   * corridas que no se renuevan hace más de lo esperado.
   */
  problemas(ahora: number): ProblemaFuente[] {
    const lista: ProblemaFuente[] = [];
    for (const id of this.dominiosNecesarios()) {
      const parte = nombreDominio(id);
      const estado = this.series.get(id);
      const falla = this.fallas.get(id);
      if (estado?.estado === 'error') {
        lista.push({ fuente: 'api', estado: 'caida', parte, detalle: estado.error });
      } else if (falla !== undefined) {
        lista.push({ fuente: 'api', estado: 'caida', parte, detalle: `${falla}; se muestran los datos anteriores` });
      } else if (estado?.estado === 'listo') {
        const { corrida } = estado.datos;
        if (corridaVieja(ahora, corrida.disponible, corrida.intervaloMs) && corrida.disponible !== null) {
          lista.push({
            fuente: 'api',
            estado: 'vieja',
            parte,
            detalle: `la última corrida es la ${formatearFechaUtc(corrida.horaCorrida)}, disponible ${formatearDistancia(new Date(ahora), corrida.disponible)}`,
          });
        }
      }
    }
    return lista;
  }

  /** Último instante que muestra la variable elegida: la precipitación termina a los 5 días. */
  private limite(ahora: number): number {
    if (this.variable !== 'precipitation') return Infinity;
    return cortesHorizonte(ahora).find((c) => c.tramo === 'largo')?.hora ?? Infinity;
  }

  private columnas(desde: number, hasta: number): Columna[] {
    return MODELOS_PANEL.map((modelo) => {
      const elegido = dominioDelPanel(modelo, this.variable);
      if (esSinDato(elegido)) {
        return { modelo, dominio: null, motivo: elegido.motivo, estado: undefined, valores: new Map() };
      }
      const estado = this.series.get(elegido.id);
      const valores = new Map<number, number | null>();
      if (estado?.estado === 'listo') {
        for (const [hora, valor] of valoresDeLaCorrida(estado.datos.serie, this.variable, estado.datos.corrida, desde)) {
          if (hora <= hasta) valores.set(hora, valor);
        }
      }
      return { modelo, dominio: elegido, motivo: null, estado, valores };
    });
  }

  private dibujar(): void {
    const datos = this.raiz.dataset;
    datos['lat'] = String(this.punto.lat);
    datos['lon'] = String(this.punto.lon);
    datos['punto'] = this.punto.nombre ?? '';
    datos['variable'] = this.variable;
    const necesarios = this.dominiosNecesarios().map((id) => this.series.get(id)?.estado);
    datos['listo'] = necesarios.every((e) => e === 'listo' || e === 'error') ? 'si' : 'no';
    this.raiz.classList.toggle('plegado', this.plegado);

    this.dibujarCabecera();
    this.alCambiarEstado();
    if (this.plegado) return;
    const capa = capaDeVariable(this.variable);
    const ahora = Date.now();
    this.desdeDibujado = comienzoDeHora(ahora);
    const columnas = this.columnas(this.desdeDibujado, this.limite(ahora));
    if (this.usaPropio()) this.propio.pedir();
    const propias = this.horasDelPropio(this.desdeDibujado);
    this.dibujarPestanas();
    this.dibujarTabla(capa, columnas, ahora, propias);
    this.dibujarVerificacion();
    this.dibujarPropio();
    this.dibujarGrafico(capa, columnas, ahora, propias);
    this.dibujarFuentes(columnas, propias);
    this.dibujarNotas(capa);
    this.dibujarEnMapa();
    this.marcarHora();
  }

  private dibujarCabecera(): void {
    const botones = el('div', { clase: 'botones' });
    if (!this.enRosario()) {
      const volver = el('button', { texto: PUNTO_FIJO.nombre, atributos: { type: 'button' } });
      volver.addEventListener('click', () => {
        this.fijarPunto(PUNTO_FIJO.lat, PUNTO_FIJO.lon, PUNTO_FIJO.nombre);
      });
      botones.append(volver);
    }
    const plegar = el('button', {
      texto: this.plegado ? 'Mostrar' : 'Ocultar',
      atributos: { type: 'button', 'aria-expanded': String(!this.plegado), 'aria-controls': 'panel-punto-cuerpo' },
    });
    plegar.addEventListener('click', () => {
      this.plegado = !this.plegado;
      this.dibujar();
    });
    botones.append(plegar);
    this.cuerpo.id = 'panel-punto-cuerpo';
    this.cuerpo.hidden = this.plegado;

    this.cabecera.replaceChildren(
      el('div', { clase: 'fila' }, [
        el('span', { clase: 'etiqueta pronostico', texto: 'Pronóstico' }),
        botones,
      ]),
      el('div', { clase: 'titulo', texto: this.punto.nombre ?? 'Punto elegido' }, [
        el('span', { clase: 'coordenadas', texto: formatearCoordenadas(this.punto.lat, this.punto.lon) }),
      ]),
    );
  }

  private dibujarPestanas(): void {
    const botones = CAPAS_PANEL.map((capa) => {
      const elegida = capa.variable === this.variable;
      const boton = el('button', {
        texto: capa.nombre,
        atributos: { type: 'button', role: 'tab', 'aria-selected': String(elegida), 'data-variable': capa.variable },
      });
      boton.addEventListener('click', () => {
        this.fijarVariable(capa.variable);
      });
      return boton;
    });
    this.pestanas.replaceChildren(...botones);
  }

  private dibujarTabla(
    capa: CapaPanel,
    columnas: readonly Columna[],
    ahora: number,
    propias: ReadonlyMap<number, HoraPropia> | null,
  ): void {
    const horas = horasDeLaTabla(columnas.map((c) => c.valores));
    const encabezados = columnas.map((c) => {
      const atributos: Record<string, string> = { scope: 'col' };
      if (c.dominio !== null) {
        atributos['data-dominio'] = c.dominio.id;
        atributos['title'] = c.dominio.nombre;
      } else {
        atributos['data-sin-dato'] = 'si';
        atributos['title'] = `${c.modelo.nombre}: sin dato, ${c.motivo ?? ''}`;
      }
      const th = el('th', { atributos }, [muestra(c.modelo), c.modelo.nombre]);
      if (c.dominio !== null && c.estado?.estado === 'listo') {
        const { corrida, serie } = c.estado.datos;
        th.dataset['corridaUtc'] = horaGibs(corrida.horaCorrida);
        th.dataset['finUtc'] = horaGibs(corrida.finCorrida);
        if (celdaDeLaApi(c.dominio)) {
          th.dataset['celdaLat'] = String(serie.lat);
          th.dataset['celdaLon'] = String(serie.lon);
        }
      }
      return th;
    });
    if (propias !== null) {
      encabezados.push(
        el('th', { clase: 'propio', atributos: { scope: 'col', 'data-propio': 'si', title: `${NOMBRE_MODELO_PROPIO}: cálculo de este sitio para ${ESTACION_PROPIA}` } }, [
          el('span', { clase: 'muestra discontinua', atributos: { 'aria-hidden': 'true' } }),
          ROTULO_COLUMNA_PROPIA,
        ]),
      );
    }
    const anchoFila = encabezados.length + 1;
    const filas: HTMLTableRowElement[] = [];
    let tramoAnterior: Tramo | null = null;
    for (const hora of horas) {
      const tramo = tramoHorizonte(ahora, hora);
      if (tramo !== tramoAnterior) {
        // Separador al empezar cada tramo del aviso de confianza.
        filas.push(
          el('tr', { clase: 'tramo', atributos: { 'data-tramo': tramo } }, [
            el('th', { texto: ROTULO_TRAMO[tramo], atributos: { colspan: String(anchoFila), scope: 'rowgroup' } }),
          ]),
        );
        tramoAnterior = tramo;
      }
      const iso = horaGibs(new Date(hora));
      const celdas = columnas.map((c) => {
        if (c.dominio === null) {
          return el('td', { clase: 'sin-dato', texto: '·', atributos: { 'data-hora-utc': iso, 'data-sin-dato': 'si' } });
        }
        const td = el('td', { atributos: { 'data-dominio': c.dominio.id, 'data-hora-utc': iso } });
        if (!c.valores.has(hora)) {
          // Fuera de la corrida de este modelo.
          td.className = 'fuera';
          return td;
        }
        const valor = c.valores.get(hora) ?? null;
        td.dataset['valor'] = valor === null ? '' : String(valor);
        td.textContent = valor === null ? '–' : formatearValor(capa, valor);
        return td;
      });
      if (propias !== null) celdas.push(celdaPropia(propias.get(hora), iso));
      filas.push(
        el('tr', { atributos: { 'data-hora-utc': iso } }, [
          el('th', { texto: formatearDiaHora(new Date(hora)), atributos: { scope: 'row' } }),
          ...celdas,
        ]),
      );
    }
    if (capa.variable === 'precipitation' && horas.length > 0) {
      // La precipitación termina a los 5 días: después va como probabilidad.
      const ver = el('button', { texto: 'Ver probabilidad de lluvia', atributos: { type: 'button' } });
      ver.addEventListener('click', () => {
        this.fijarVariable('precipitation_probability');
      });
      filas.push(
        el('tr', { clase: 'tramo fin', atributos: { 'data-tramo': 'largo' } }, [
          el('th', { atributos: { colspan: String(anchoFila), scope: 'rowgroup' } }, [
            `${ROTULO_TRAMO.largo}: la lluvia se muestra como probabilidad. `,
            ver,
          ]),
        ]),
      );
    }
    const tabla = el('table', propias === null ? {} : { clase: 'con-propio' }, [
      el('caption', {
        texto:
          propias === null
            ? `${capa.nombre} (${capa.unidades}) por hora, hora de Argentina`
            : `${capa.nombre} (${capa.unidades}) por hora, hora de Argentina. «${ROTULO_COLUMNA_PROPIA}»: ${NOMBRE_MODELO_PROPIO.toLowerCase()}, cálculo de este sitio.`,
      }),
      el('thead', {}, [el('tr', {}, [el('th', { texto: 'Hora', atributos: { scope: 'col' } }), ...encabezados])]),
      el('tbody', {}, filas),
    ]);
    this.contTabla.replaceChildren(tabla);
  }

  /**
   * Error reciente de cada modelo en Rosario Aero, por día de anticipación. Solo
   * con la variable medida; en otro punto, una línea dice dónde se mide.
   */
  private dibujarVerificacion(): void {
    const nodo = this.nodoVerificacion;
    for (const atributo of ['data-verificacion', 'data-ventana', 'data-calculado-utc']) nodo.removeAttribute(atributo);
    if (this.variable !== VARIABLE_VERIFICADA) {
      nodo.hidden = true;
      nodo.replaceChildren();
      return;
    }
    nodo.hidden = false;
    if (!this.enRosario()) {
      nodo.dataset['verificacion'] = 'otro-punto';
      nodo.replaceChildren(
        el('p', {
          clase: 'nota',
          texto: `El error reciente de cada modelo se mide solo en ${ESTACION_VERIFICADA}: elegí ${PUNTO_FIJO.nombre} para verlo.`,
        }),
      );
      return;
    }
    this.verificacion.pedir();
    const estado = this.verificacion.estado;
    const titulo = (nombre: string): HTMLElement =>
      el('div', { clase: 'titulo-chico', texto: `Error reciente en ${nombre} · cálculo de este sitio` });
    if (estado.estado === 'sin pedir' || estado.estado === 'cargando') {
      nodo.dataset['verificacion'] = 'cargando';
      nodo.replaceChildren(titulo(ESTACION_VERIFICADA), el('p', { clase: 'nota', texto: 'Cargando…' }));
      return;
    }
    if (estado.estado === 'error') {
      nodo.dataset['verificacion'] = 'error';
      nodo.replaceChildren(
        titulo(ESTACION_VERIFICADA),
        el('p', { clase: 'aviso', texto: `No se pudo leer el error reciente de los modelos: ${estado.error}.` }),
      );
      return;
    }
    const v = estado.datos;
    const ventana = buscarVentanaVerificacion(v, this.ventanaVerificacion) ?? buscarVentanaVerificacion(v);
    if (ventana === null || v.variable !== VARIABLE_VERIFICADA) {
      nodo.dataset['verificacion'] = 'sin-datos';
      nodo.replaceChildren(titulo(v.estacion.nombre), el('p', { clase: 'nota', texto: 'El cálculo no trae datos.' }));
      return;
    }
    nodo.dataset['verificacion'] = 'si';
    nodo.dataset['ventana'] = String(ventana.dias);
    nodo.dataset['calculadoUtc'] = horaGibs(v.calculado);

    const botones = v.ventanas.map((w) => {
      const boton = el('button', {
        texto: `${String(w.dias)} días`,
        atributos: { type: 'button', 'aria-pressed': String(w.dias === ventana.dias), 'data-dias': String(w.dias) },
      });
      boton.addEventListener('click', () => {
        this.ventanaVerificacion = w.dias;
        this.dibujarVerificacion();
      });
      return boton;
    });

    const capa = capaDeVariable(VARIABLE_VERIFICADA);
    const encabezados = MODELOS_PANEL.map((modelo) => {
      const dominio = modelo.dominios[VARIABLE_VERIFICADA];
      // Otro nombre que en la tabla por hora: las pruebas buscan esas columnas por `data-dominio`.
      return el('th', { atributos: { scope: 'col', title: dominio.nombre, 'data-modelo': dominio.id } }, [
        muestra(modelo),
        modelo.nombre,
      ]);
    });
    const filas = diasDeLaVentana(ventana).map((dia) => {
      const celdas = MODELOS_PANEL.map((modelo) => {
        const dominio = modelo.dominios[VARIABLE_VERIFICADA].id;
        const error = ventana.modelos.get(dominio)?.find((e) => e.dia === dia);
        const atributos: Record<string, string> = { 'data-modelo': dominio, 'data-dia': String(dia) };
        if (error === undefined || error.ema === null || error.sesgo === null) {
          return el('td', { clase: 'sin-dato', texto: 'sin dato', atributos: { ...atributos, 'data-sin-dato': 'si' } });
        }
        return el('td', {
          texto: `${formatearEma(error.ema)} (${formatearSesgo(error.sesgo)})`,
          atributos: {
            ...atributos,
            'data-ema': String(error.ema),
            'data-sesgo': String(error.sesgo),
            'data-casos': String(error.casos),
            title: `${String(error.casos)} horas`,
          },
        });
      });
      return el('tr', { atributos: { 'data-dia': String(dia) } }, [
        el('th', { texto: textoDias(dia), atributos: { scope: 'row' } }),
        ...celdas,
      ]);
    });
    const tabla = el('table', {}, [
      el('caption', { texto: `${capa.nombre} (${capa.unidades}): error medio absoluto y, entre paréntesis, sesgo` }),
      el('thead', {}, [el('tr', {}, [el('th', { texto: 'Anticipación', atributos: { scope: 'col' } }), ...encabezados])]),
      el('tbody', {}, filas),
    ]);

    const hijos: Node[] = [
      titulo(v.estacion.nombre),
      el('div', { clase: 'ventanas', atributos: { role: 'group', 'aria-label': 'Período' } }, botones),
      tabla,
      ...this.notasVerificacion(v, ventana),
    ];
    if (estado.falla !== null) {
      hijos.push(
        el('p', { clase: 'aviso', texto: `No se pudo actualizar (${estado.falla}): se muestra el cálculo anterior.` }),
      );
    }
    nodo.replaceChildren(...hijos);
  }

  /** Período, casos, método y fuentes de la verificación. */
  private notasVerificacion(v: Verificacion, ventana: VentanaVerificacion): HTMLElement[] {
    const { estacion } = v;
    const licencia = el('a', { texto: 'CC BY 2.5 AR', atributos: { href: ENLACES.ccBy25Ar } });
    return [
      el('p', {
        clase: 'nota',
        texto: `Período: del ${formatearFecha(ventana.desde)} al ${formatearFecha(ventana.hasta)}, ${String(ventana.dias)} días cerrados en UTC. Casos: ${textoCasos(ventana)}.`,
      }),
      el('p', { clase: 'nota' }, [
        `Día N: lo que el modelo daba N × 24 h antes de cada hora, según los pronósticos pasados de Open-Meteo, en la celda más cercana a la estación. `,
        `Se compara con la temperatura de cada hora en ${estacion.nombre} (${estacion.oaci}), del dato horario del SMN (`,
        licencia,
        '). Sesgo: pronóstico menos observado; positivo, el modelo dio más que lo observado.',
      ]),
      el('p', {
        clase: 'nota',
        texto: `Calculado: ${formatearDiaHora(v.calculado)}, hora de Argentina. Es una sola estación: no dice cuánto erra cada modelo en otro lugar.`,
      }),
    ];
  }

  /**
   * Modelo propio: método, entradas y pesos, entrenamiento, último ajuste y
   * resultado contra el mejor modelo solo. Solo con el viento; en otro punto, una
   * línea dice dónde se calcula.
   */
  private dibujarPropio(): void {
    const nodo = this.nodoPropio;
    for (const atributo of ['data-propio', 'data-publicado-utc', 'data-ajuste-utc']) nodo.removeAttribute(atributo);
    if (this.variable !== VARIABLE_PROPIA) {
      nodo.hidden = true;
      nodo.replaceChildren();
      return;
    }
    nodo.hidden = false;
    if (!this.enRosario()) {
      nodo.dataset['propio'] = 'otro-punto';
      nodo.replaceChildren(
        el('p', {
          clase: 'nota',
          texto: `El modelo propio (experimental) se calcula solo para ${ESTACION_PROPIA}: elegí ${PUNTO_FIJO.nombre} para verlo.`,
        }),
      );
      return;
    }
    const titulo = el('div', { clase: 'titulo-chico', texto: `${NOMBRE_MODELO_PROPIO} · cálculo de este sitio` });
    const estado = this.propio.estado;
    if (estado.estado === 'sin pedir' || estado.estado === 'cargando') {
      nodo.dataset['propio'] = 'cargando';
      nodo.replaceChildren(titulo, el('p', { clase: 'nota', texto: 'Cargando…' }));
      return;
    }
    if (estado.estado === 'error') {
      nodo.dataset['propio'] = 'error';
      nodo.replaceChildren(titulo, el('p', { clase: 'aviso', texto: `No se pudo leer el modelo propio: ${estado.error}.` }));
      return;
    }
    const m = estado.datos;
    nodo.dataset['propio'] = 'si';
    nodo.dataset['publicadoUtc'] = horaGibs(m.publicado);
    nodo.dataset['ajusteUtc'] = horaGibs(m.ajuste.calculado);
    const entradas = new Set(m.ajuste.dias.flatMap((d) => d.modelos));
    const hijos: Node[] = [
      titulo,
      el('p', {
        clase: 'nota',
        texto: `Viento medio a 10 m en ${m.estacion.nombre} (${m.estacion.oaci}), calculado por este sitio con ${String(entradas.size)} modelos globales de Open-Meteo. No es un pronóstico de las fuentes ni las reemplaza: va en su propia columna.`,
      }),
      this.tablaDiasPropio(m),
      this.pesosPropio(m),
      ...this.notasPropio(m),
    ];
    if (!m.ajuste.vigente) {
      hijos.push(el('p', { clase: 'aviso', texto: 'El último ajuste tiene más de 15 días: no se muestran valores.' }));
    }
    if (m.sinCorrida.length > 0) {
      hijos.push(
        el('p', {
          clase: 'aviso',
          texto: `Sin corrida vigente en esta publicación: ${m.sinCorrida.map(nombreEntrada).join(', ')}. Las horas que los usan quedan sin valor.`,
        }),
      );
    }
    if (estado.falla !== null) {
      hijos.push(el('p', { clase: 'aviso', texto: `No se pudo actualizar (${estado.falla}): se muestra la publicación anterior.` }));
    }
    nodo.replaceChildren(...hijos);
  }

  /** Método y resultado de la compuerta de cada día de anticipación. */
  private tablaDiasPropio(m: ModeloPropio): HTMLElement {
    const juntas = `las ${String(m.ajuste.entrenamiento.estaciones)} estaciones juntas`;
    const v2 = m.ajuste.version === 2;
    const filas = m.ajuste.dias.map((d) => {
      const c = d.compuerta;
      const titulo = v2
        ? c.bordes
            .map((b) => `${b.borde === 'cercano' ? 'Al comienzo' : 'Al final'} del día le ganó en ${String(b.ganados)} de ${String(b.meses)} meses`)
            .join('; ')
        : `Con ${juntas}, le ganó en ${String(c.ganados)} de ${String(c.meses)} meses`;
      const resultado =
        d.pasa && c.mejoraMedia !== null && c.mejoraMinima !== null
          ? [
              el('td', {
                texto: formatearMejora(c.mejoraMedia),
                atributos: { title: titulo },
              }),
              el('td', { texto: formatearMejora(c.mejoraMinima) }),
            ]
          : [
              el('td', {
                clase: 'sin-dato',
                texto: d.motivo === 'sin datos para ajustar' ? 'Sin datos para ajustar: no se muestra' : 'No pasa: no se muestra',
                atributos: { colspan: '2' },
              }),
            ];
      return el('tr', { atributos: { 'data-dia': String(d.dia), 'data-pasa': d.pasa ? 'si' : 'no' } }, [
        el('th', { texto: textoDias(d.dia), atributos: { scope: 'row' } }),
        el('td', { texto: nombreMetodo(d.metodo) }),
        ...resultado,
      ]);
    });
    return el('table', {}, [
      el('caption', {
        texto: v2
          ? `Cuánto menos erra que el mejor modelo solo (error medio absoluto) en ${m.estacion.nombre}, en promedio y en el peor mes. Se mide al comienzo y al final de cada día: va el peor de los dos`
          : `Cuánto menos erra que el mejor modelo solo (error medio absoluto) con ${juntas}, en promedio y en el peor mes`,
      }),
      el('thead', {}, [
        el('tr', {}, [
          el('th', { texto: 'Anticipación', atributos: { scope: 'col' } }),
          el('th', { texto: 'Método', atributos: { scope: 'col' } }),
          el('th', { texto: 'Promedio', atributos: { scope: 'col' } }),
          el('th', { texto: 'Peor mes', atributos: { scope: 'col' } }),
        ]),
      ]),
      el('tbody', {}, filas),
    ]);
  }

  /** Modelos de entrada y pesos de cada día, plegados. */
  private pesosPropio(m: ModeloPropio): HTMLElement {
    const estaciones = String(m.ajuste.entrenamiento.estaciones);
    const donde = m.ajuste.version === 2 ? `en ${m.estacion.nombre}` : `con las ${estaciones} estaciones juntas`;
    const lineas = m.ajuste.dias.map((d) => {
      const nombre = textoDias(d.dia);
      if (!d.pasa) return el('p', { texto: `${nombre}: no se muestra.` });
      const contra =
        d.mejorModelo === null ? '' : ` Mejor modelo solo de ese día en el entrenamiento, ${donde}: ${nombreEntrada(d.mejorModelo)}.`;
      if (d.metodo === 'promedio') {
        return el('p', {
          texto: `${nombre} · promedio de ${String(d.modelos.length)} modelos, con el mismo peso: ${d.modelos.map(nombreEntrada).join(', ')}.${contra}`,
        });
      }
      return el('p', { texto: `${nombre} · ${nombreMetodo(d.metodo).toLowerCase()}: ${textoPesos(d)}.${contra}` });
    });
    return el('details', {}, [el('summary', { texto: 'Modelos de entrada y pesos de cada día' }), ...lineas]);
  }

  /** Entrenamiento, compuerta, corridas y fuentes del modelo propio. */
  private notasPropio(m: ModeloPropio): HTMLElement[] {
    const { entrenamiento } = m.ajuste;
    const meses = m.ajuste.dias.map((d) => d.compuerta).filter((c) => c.desde !== null && c.hasta !== null);
    const desde = meses.map((c) => c.desde ?? '').sort()[0];
    const hasta = meses.map((c) => c.hasta ?? '').sort().at(-1);
    const licencia = el('a', { texto: 'CC BY 2.5 AR', atributos: { href: ENLACES.ccBy25Ar } });
    const v2 = m.ajuste.version === 2;
    const nombre = m.estacion.nombre;
    const ajuste = formatearDiaHora(m.ajuste.calculado);
    const notas = [
      el('p', { clase: 'nota' }, [
        `Entrenamiento: del ${formatearFecha(entrenamiento.desde)} al ${formatearFecha(entrenamiento.hasta)} (${String(entrenamiento.dias)} días). `,
        v2
          ? `Los modelos de cada día se eligen y los pesos se ajustan con ${nombre}, contra el viento de cada hora del dato horario del SMN (`
          : `Los modelos de cada día se eligen con las ${String(entrenamiento.estaciones)} estaciones de la región y los pesos se ajustan con ${nombre}, contra el viento de cada hora del dato horario del SMN (`,
        licencia,
        ').',
      ]),
    ];
    if (desde !== undefined && hasta !== undefined) {
      const periodo = `de ${formatearMes(desde)} a ${formatearMes(hasta)}`;
      notas.push(
        el('p', {
          clase: 'nota',
          texto: v2
            ? `Compuerta: ${periodo}, el método de cada día tiene que errar menos que el mejor modelo solo en todos los meses, en ${nombre}. Se mide en los dos extremos de cada día, con los pronósticos emitidos (N − 1) × 24 h y N × 24 h antes de cada hora, y tiene que ganar en los dos. En cada día se prueban cuatro métodos: el de la primera versión (regresión o promedio) y tres que corrigen el sesgo de cada modelo según la hora UTC. Si pasan varios, queda el más simple; si no pasa ninguno, el día no se muestra. Se rehace cada semana; último ajuste: ${ajuste}.`
            : `Compuerta: ${periodo}, el método de cada día tiene que errar menos que el mejor modelo solo en todos los meses. Se mide con las ${String(entrenamiento.estaciones)} estaciones juntas y con los pronósticos emitidos N × 24 h antes de cada hora. Si un día deja de pasar, no se muestra. Se rehace cada semana; último ajuste: ${ajuste}.`,
        }),
        el('p', {
          clase: 'nota limites-compuerta',
          texto: v2
            ? 'Lo que la compuerta no mide: el medio de cada día, entre sus dos extremos. Acá el día N se cuenta desde la corrida más vieja de las entradas, ⌈(hora − corrida) / 24 h⌉. Con cuatro métodos probados en cada día, alguno puede pasar por azar.'
            : `Lo que la compuerta no mide: ${nombre} sola, donde se ajustan los pesos, ni la anticipación de esta columna. Acá el día N se cuenta desde la corrida más vieja de las entradas, ⌈(hora − corrida) / 24 h⌉: usa pronósticos hasta un día más nuevos que los medidos. Los de menos de 24 h, del día 1, no se midieron.`,
        }),
      );
    }
    notas.push(
      el('p', {
        clase: 'nota',
        texto: `Cada modelo entra solo con su última corrida, hasta donde llega; si falta uno, esa hora queda sin valor. Publicado: ${formatearDiaHora(m.publicado)}, hora de Argentina.`,
      }),
      el('p', { clase: 'nota corridas-propio', texto: textoCorridasDeEntrada(m) }),
    );
    return notas;
  }

  private dibujarGrafico(
    capa: CapaPanel,
    columnas: readonly Columna[],
    ahora: number,
    propias: ReadonlyMap<number, HoraPropia> | null,
  ): void {
    const conDatos = columnas.filter((c) => c.dominio !== null);
    const horas = horasDeLaTabla(conDatos.map((c) => c.valores));
    const variable = capa.variable;
    const series: SerieGrafico[] = conDatos.map((c) => ({
      nombre: c.dominio?.nombre ?? c.modelo.nombre,
      color: colorModelo(c.modelo),
      valores: horas.map((h) => {
        const v = c.valores.get(h);
        return v === undefined || v === null ? null : capa.aUnidadMostrada(v);
      }),
    }));
    if (propias !== null) {
      // Ya en km/h: el archivo del modelo propio no pasa por la unidad de la API.
      series.push({
        nombre: NOMBRE_MODELO_PROPIO,
        color: COLOR_PROPIO,
        valores: horas.map((h) => propias.get(h)?.valor ?? null),
        discontinua: true,
      });
    }
    this.grafico.dibujar({
      horas,
      series,
      escalonado: variable === 'precipitation',
      rango: variable === 'cloud_cover' || variable === 'precipitation_probability' ? [0, 100] : null,
      piso: variable === 'precipitation' || variable === 'cape' || variable === 'wind_gusts_10m' ? 0 : null,
      formatear: (v) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: capa.decimales }).format(v),
      cortes: cortesHorizonte(ahora).map((c) => ({
        hora: c.hora,
        rotulo: MARCA_TRAMO[c.tramo === 'largo' ? 'largo' : 'medio'],
      })),
    });
  }

  private dibujarFuentes(columnas: readonly Columna[], propias: ReadonlyMap<number, HoraPropia> | null): void {
    const items = columnas.map((c) => {
      const li = el('li', {}, [muestra(c.modelo)]);
      if (c.dominio === null) {
        li.dataset['sinDato'] = 'si';
        li.append(`${c.modelo.nombre}: sin dato de ${capaDeVariable(this.variable).nombre.toLowerCase()} (${c.motivo ?? ''}).`);
        return li;
      }
      const dominio = c.dominio;
      li.dataset['dominio'] = dominio.id;
      const estado = c.estado;
      if (estado === undefined || estado.estado === 'cargando') {
        li.append(`${dominio.nombre}: cargando…`);
      } else if (estado.estado === 'error') {
        li.append(el('span', { clase: 'aviso', texto: `${dominio.nombre}: no se pudo leer la API (${estado.error})` }));
      } else {
        const { corrida, serie } = estado.datos;
        // Hasta la última hora que se ve: la corrida puede seguir más allá de los días que entrega la API.
        const horas = [...c.valores.keys()];
        const ultima = horas.length > 0 ? new Date(Math.max(...horas)) : ultimaHoraDeLaCorrida(corrida);
        const celda = celdaDeLaApi(dominio)
          ? `celda ${formatearCoordenadas(serie.lat, serie.lon)}`
          : 'celda de 0,25° del ensamble';
        li.append(
          `${dominio.nombre} · corrida ${formatearFechaUtc(corrida.horaCorrida)} · hasta ${formatearDiaHora(ultima)} · ${celda}`,
        );
      }
      return li;
    });
    const datos = this.propio.datos;
    if (propias !== null && datos !== null) {
      const li = el('li', { atributos: { 'data-propio': 'si' } }, [
        el('span', { clase: 'muestra discontinua', atributos: { 'aria-hidden': 'true' } }),
      ]);
      const horas = [...propias.keys()];
      const hasta = horas.length > 0 ? ` · hasta ${formatearDiaHora(new Date(Math.max(...horas)))}` : ' · sin horas para mostrar';
      li.append(
        `${NOMBRE_MODELO_PROPIO} · cálculo de este sitio con ${String(datos.corridas.length)} modelos de Open-Meteo · publicado ${formatearDiaHora(datos.publicado)}${hasta} · ${datos.estacion.nombre} (${datos.estacion.oaci})`,
      );
      items.push(li);
    }
    this.fuentes.replaceChildren(...items);
  }

  private dibujarNotas(capa: CapaPanel): void {
    const notas = [
      'Tocá el mapa para ver otro punto.',
      'Fuente: API de Open-Meteo, celda más cercana de cada modelo, sin corregir por altura.',
      'Cada modelo llega hasta donde llega su última corrida. Después la API sigue con una corrida anterior, que acá no se muestra.',
      'Donde el modelo da un valor cada 3 o 6 h, Open-Meteo completa las horas intermedias: reparte la lluvia en partes iguales e interpola el resto.',
    ];
    if (capa.variable === 'precipitation') {
      notas.push('Lluvia: total de la hora que termina en la hora indicada. Termina a los 5 días: después, ver la probabilidad de lluvia.');
    }
    if (capa.variable === 'precipitation_probability') {
      notas.push(
        'Probabilidad de lluvia: sale de los miembros del ensamble ECMWF de 0,25°, con pasos de 3 o 6 h. La API la pide como ECMWF IFS, pero la corrida es la del ensamble.',
      );
    }
    if (capa.notaLeyenda !== null && capa.variable === 'wind_gusts_10m') {
      notas.push('Ráfagas: la API las entrega en m/s; acá están pasadas a km/h y redondeadas.');
    }
    notas.push(ORIGEN_AVISO);
    const atribucion = el('p', { clase: 'nota atribucion' });
    // Open-Meteo pide un enlace junto a sus datos.
    atribucion.innerHTML = ATRIBUCION_OPEN_METEO.replace('Pronóstico:', 'Datos:');
    this.notas.replaceChildren(...notas.map((texto) => el('p', { clase: 'nota', texto })), atribucion);
  }

  /**
   * Lee la capa en pantalla en el centro de la celda que usó la API para ese
   * modelo. Si el panel no tiene ese dominio, o la API no informa su celda, la
   * lee en el punto elegido.
   */
  private actualizarEnMapa(): void {
    const capa = this.capaEnMapa;
    const enPanel = capa !== null && this.porDominio.has(capa.archivo.dominio);
    const estado = capa === null ? undefined : this.series.get(capa.archivo.dominio);
    if (capa === null || (enPanel && estado?.estado !== 'listo')) {
      if (this.enMapa !== null) {
        this.enMapa = null;
        this.alCambiarMarca(this.punto, null);
      }
      this.dibujarEnMapa();
      return;
    }
    const dominio = buscarDominio(capa.archivo.dominio);
    const enCeldaApi = enPanel && estado?.estado === 'listo' && dominio !== undefined && celdaDeLaApi(dominio);
    const { lat, lon } = enCeldaApi ? estado.datos.serie : this.punto;
    const clave = `${capa.url}|${String(capa.recarga)}|${String(lat)}|${String(lon)}`;
    if (this.enMapa?.clave === clave) return;
    const punto = this.punto;
    Promise.all([valorEnPunto(capa.url, lat, lon), celdaEnPunto(capa.url, lat, lon)]).then(
      ([valor, contorno]) => {
        if (this.capaEnMapa !== capa || this.punto !== punto) return;
        const redondeado = valor === null ? null : redondearComoApi(valor, DECIMALES_API[capa.capa.variable]);
        this.enMapa = { clave, valor: redondeado, contorno, error: null };
        this.alCambiarMarca(punto, contorno);
        this.dibujarEnMapa();
      },
      (error: unknown) => {
        if (this.capaEnMapa !== capa || this.punto !== punto) return;
        this.enMapa = { clave, valor: null, contorno: null, error: mensajeError(error) };
        this.alCambiarMarca(punto, null);
        this.dibujarEnMapa();
      },
    );
  }

  /** Por qué el panel no tiene el dato que muestra el mapa, si no lo tiene. */
  private motivoSinPanel(dominio: string, variable: VariablePanel): string | null {
    if (this.porDominio.has(dominio)) return null;
    if (dominio === DOMINIO_PROPIO_MAPA) return `el panel muestra el modelo propio solo en ${ESTACION_PROPIA}, en su columna`;
    const modelo = MODELOS_PANEL.find(
      (m) => m.ensambleMapa?.id === dominio || Object.values(m.dominios).some((d) => d.id === dominio),
    );
    if (modelo === undefined) return 'el panel no tiene este modelo';
    const elegido = dominioDelPanel(modelo, variable);
    return esSinDato(elegido) ? `sin dato de ${modelo.nombre}: ${elegido.motivo}` : 'el panel no tiene este dominio';
  }

  /** Línea que compara el valor de la capa en pantalla con el del panel. */
  private dibujarEnMapa(): void {
    const nodo = this.lineaMapa;
    for (const atributo of ATRIBUTOS_EN_MAPA) nodo.removeAttribute(atributo);
    const capa = this.capaEnMapa;
    if (capa === null) {
      nodo.replaceChildren(
        el('p', { clase: 'nota', texto: 'Elegí una hora de pronóstico en la línea de tiempo para comparar con el mapa.' }),
      );
      return;
    }
    const { archivo } = capa;
    const variable = capa.capa.variable;
    const estado = this.series.get(archivo.dominio);
    const enMapa = this.enMapa;
    const sinPanel = this.motivoSinPanel(archivo.dominio, variable);
    const nombre = `${capa.capa.nombre} · ${nombreDominio(archivo.dominio)} · ${formatearDiaHora(archivo.horaValidez)}`;
    if ((sinPanel === null && estado?.estado !== 'listo') || enMapa === null) {
      nodo.replaceChildren(el('p', { clase: 'nota', texto: `En el mapa: ${nombre}. Leyendo el valor…` }));
      return;
    }
    const texto = (v: number | null | undefined): string =>
      v === undefined ? 'fuera de la corrida' : v === null ? 'sin dato' : `${formatearValor(capa.capa, v)} ${capa.capa.unidades}`;
    nodo.dataset['dominio'] = archivo.dominio;
    nodo.dataset['variable'] = variable;
    nodo.dataset['horaUtc'] = horaGibs(archivo.horaValidez);
    nodo.dataset['corridaUtc'] = horaGibs(archivo.horaCorrida);
    nodo.dataset['valor'] = enMapa.valor === null ? '' : String(enMapa.valor);
    const lectura = `Capa: ${enMapa.error !== null ? 'no se pudo leer' : texto(enMapa.valor)} · `;
    const hijos: Node[] = [el('div', { clase: 'titulo-chico', texto: `En el mapa: ${nombre}` })];

    if (sinPanel !== null || estado?.estado !== 'listo') {
      nodo.dataset['valorPanel'] = '';
      hijos.push(el('div', {}, [lectura, `Panel: ${sinPanel ?? 'sin dato'}`]));
    } else {
      const { corrida } = estado.datos;
      const valores = valoresDeLaCorrida(estado.datos.serie, variable, corrida, archivo.horaValidez.getTime());
      const delPanel = valores.get(archivo.horaValidez.getTime());
      nodo.dataset['corridaPanelUtc'] = horaGibs(corrida.horaCorrida);
      nodo.dataset['valorPanel'] = delPanel === undefined || delPanel === null ? '' : String(delPanel);
      hijos.push(el('div', {}, [lectura, `Panel: ${texto(delPanel)}`]));
      if (archivo.horaCorrida.getTime() !== corrida.horaCorrida.getTime()) {
        hijos.push(
          el('div', {
            clase: 'aviso',
            texto: `El mapa usa la corrida ${formatearFechaUtc(archivo.horaCorrida)} y el panel la ${formatearFechaUtc(corrida.horaCorrida)}: los números pueden no coincidir.`,
          }),
        );
      }
    }
    if (enMapa.error !== null) hijos.push(el('div', { clase: 'aviso', texto: enMapa.error }));
    nodo.replaceChildren(...hijos);
    this.marcarHora();
  }

  /** Resalta la hora elegida en la tabla y el gráfico, y la celda que se ve en el mapa. */
  private marcarHora(): void {
    const iso = this.hora === null ? null : horaGibs(this.hora);
    for (const fila of this.contTabla.querySelectorAll('tr.elegida')) fila.classList.remove('elegida');
    for (const celda of this.contTabla.querySelectorAll('td.celda-en-mapa')) celda.classList.remove('celda-en-mapa');
    this.grafico.marcarHora(this.hora);
    if (iso === null) return;
    const fila = this.contTabla.querySelector<HTMLTableRowElement>(`tbody tr[data-hora-utc="${iso}"]`);
    if (fila !== null) {
      fila.classList.add('elegida');
      const arriba = fila.offsetTop - this.contTabla.clientHeight / 2;
      this.contTabla.scrollTop = Math.max(0, arriba);
    }
    const capa = this.capaEnMapa;
    if (capa !== null && capa.capa.variable === this.variable) {
      const celda = this.contTabla.querySelector(
        `td[data-dominio="${capa.archivo.dominio}"][data-hora-utc="${horaGibs(capa.archivo.horaValidez)}"]`,
      );
      celda?.classList.add('celda-en-mapa');
    }
  }
}
