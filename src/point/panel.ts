// Panel numérico: serie horaria de un punto, con los modelos lado a lado.

import {
  DECIMALES_PUNTO,
  type DominioOpenMeteo,
  MODELOS_PANEL,
  type ModeloPronostico,
  nombreDominio,
  PUNTO_FIJO,
  type VariablePronostico,
} from '../config';
import { CAPAS_PRONOSTICO, type CapaPronostico, celdaEnPunto, type ContornoCelda, valorEnPunto } from '../layers';
import { horaGibs } from '../sources/gibs';
import type { ArchivoCorrida } from '../sources/openmeteo';
import { DECIMALES_API, redondearComoApi } from '../sources/puntual';
import { formatearDiaHora, formatearFechaUtc } from '../timeline/formato';
import { el } from '../ui/dom';
import type { DatosPunto, SerieConCorrida } from './datos';
import { GraficoPunto } from './grafico';
import {
  comienzoDeHora,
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
  readonly capa: CapaPronostico;
  readonly archivo: ArchivoCorrida;
}

type EstadoSerie =
  | { readonly estado: 'cargando' }
  | { readonly estado: 'listo'; readonly datos: SerieConCorrida }
  | { readonly estado: 'error'; readonly error: string };

interface ValorEnMapa {
  readonly clave: string;
  /** Valor de la capa en el centro de la celda de la API, redondeado como la API. */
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

function mensaje(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function capaDeVariable(variable: VariablePronostico): CapaPronostico {
  return CAPAS_PRONOSTICO.find((c) => c.variable === variable) ?? CAPAS_PRONOSTICO[0];
}

function muestra(modelo: ModeloPronostico): HTMLElement {
  const nodo = el('span', { clase: 'muestra', atributos: { 'aria-hidden': 'true' } });
  nodo.style.background = colorModelo(modelo);
  return nodo;
}

/** Columna de la tabla: un modelo, con el dominio que sirve la variable elegida. */
interface Columna {
  readonly modelo: ModeloPronostico;
  readonly dominio: DominioOpenMeteo;
  readonly estado: EstadoSerie | undefined;
  readonly valores: ReadonlyMap<number, number | null>;
}

export class PanelPunto {
  private punto: PuntoElegido = { ...PUNTO_FIJO };
  private hora: Date | null = null;
  private capaEnMapa: CapaEnMapa | null = null;
  /** Series del punto actual, por dominio. */
  private series = new Map<string, EstadoSerie>();
  private enMapa: ValorEnMapa | null = null;
  private plegado = false;
  /** Primera hora de la tabla dibujada: al empezar otra hora, la tabla se corre. */
  private desdeDibujado = 0;
  private readonly porDominio = variablesPorDominio(MODELOS_PANEL);

  private readonly cabecera = el('div', { clase: 'cabecera' });
  private readonly cuerpo = el('div', { clase: 'cuerpo' });
  private readonly pestanas = el('div', { clase: 'pestanas', atributos: { role: 'tablist', 'aria-label': 'Variable' } });
  private readonly lineaMapa = el('div', { clase: 'en-mapa' });
  private readonly nodoGrafico = el('div', { clase: 'grafico' });
  private readonly contTabla = el('div', { clase: 'tabla', atributos: { tabindex: '0' } });
  private readonly fuentes = el('ul', { clase: 'fuentes' });
  private readonly notas = el('div', { clase: 'notas' });
  private readonly grafico = new GraficoPunto(this.nodoGrafico);

  constructor(
    private readonly raiz: HTMLElement,
    private readonly datos: DatosPunto,
    private variable: VariablePronostico,
    /** Avisa el punto y la celda que hay que marcar en el mapa. */
    private readonly alCambiarMarca: (punto: PuntoElegido, celda: ContornoCelda | null) => void,
  ) {
    this.cuerpo.append(this.pestanas, this.lineaMapa, this.nodoGrafico, this.contTabla, this.fuentes, this.notas);
    raiz.replaceChildren(this.cabecera, this.cuerpo);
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
    this.enMapa = null;
    this.alCambiarMarca(punto, null);
    this.pedir();
    this.dibujar();
  }

  fijarVariable(variable: VariablePronostico): void {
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
    if (capa?.url === this.capaEnMapa?.url) return;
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
  }

  /** Dominios que hacen falta: los de la variable elegida y el de la capa en pantalla. */
  private dominiosNecesarios(): string[] {
    const ids = MODELOS_PANEL.map((m) => m.dominios[this.variable].id);
    const enMapa = this.capaEnMapa?.archivo.dominio;
    if (enMapa !== undefined && this.porDominio.has(enMapa) && !ids.includes(enMapa)) ids.push(enMapa);
    return ids;
  }

  private pedir(): void {
    const punto = this.punto;
    for (const id of this.dominiosNecesarios()) {
      const variables = this.porDominio.get(id) ?? [];
      if (!this.series.has(id)) this.series.set(id, { estado: 'cargando' });
      this.datos.serie(id, variables, punto.lat, punto.lon).then(
        (datos) => {
          if (punto !== this.punto) return;
          const anterior = this.series.get(id);
          if (anterior?.estado === 'listo' && anterior.datos === datos) return;
          this.series.set(id, { estado: 'listo', datos });
          this.dibujar();
          this.actualizarEnMapa();
        },
        (error: unknown) => {
          if (punto !== this.punto) return;
          // Si ya había datos de este punto, se conservan y se avisa.
          const anterior = this.series.get(id);
          if (anterior?.estado === 'listo') return;
          this.series.set(id, { estado: 'error', error: mensaje(error) });
          this.dibujar();
        },
      );
    }
  }

  private columnas(desde: number): Columna[] {
    return MODELOS_PANEL.map((modelo) => {
      const dominio = modelo.dominios[this.variable];
      const estado = this.series.get(dominio.id);
      const valores =
        estado?.estado === 'listo'
          ? valoresDeLaCorrida(estado.datos.serie, this.variable, estado.datos.corrida, desde)
          : new Map<number, number | null>();
      return { modelo, dominio, estado, valores };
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
    if (this.plegado) return;
    const capa = capaDeVariable(this.variable);
    this.desdeDibujado = comienzoDeHora(Date.now());
    const columnas = this.columnas(this.desdeDibujado);
    this.dibujarPestanas();
    this.dibujarTabla(capa, columnas);
    this.dibujarGrafico(capa, columnas);
    this.dibujarFuentes(columnas);
    this.dibujarNotas(capa);
    this.dibujarEnMapa();
    this.marcarHora();
  }

  private dibujarCabecera(): void {
    const enRosario = this.punto.lat === PUNTO_FIJO.lat && this.punto.lon === PUNTO_FIJO.lon;
    const botones = el('div', { clase: 'botones' });
    if (!enRosario) {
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
    const botones = CAPAS_PRONOSTICO.map((capa) => {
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

  private dibujarTabla(capa: CapaPronostico, columnas: readonly Columna[]): void {
    const horas = horasDeLaTabla(columnas.map((c) => c.valores));
    const encabezados = columnas.map((c) => {
      const th = el('th', { atributos: { scope: 'col', 'data-dominio': c.dominio.id, title: c.dominio.nombre } }, [
        muestra(c.modelo),
        c.modelo.nombre,
      ]);
      if (c.estado?.estado === 'listo') {
        const { corrida, serie } = c.estado.datos;
        th.dataset['corridaUtc'] = horaGibs(corrida.horaCorrida);
        th.dataset['finUtc'] = horaGibs(corrida.finCorrida);
        th.dataset['celdaLat'] = String(serie.lat);
        th.dataset['celdaLon'] = String(serie.lon);
      }
      return th;
    });
    const filas = horas.map((hora) => {
      const iso = horaGibs(new Date(hora));
      const celdas = columnas.map((c) => {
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
      return el('tr', { atributos: { 'data-hora-utc': iso } }, [
        el('th', { texto: formatearDiaHora(new Date(hora)), atributos: { scope: 'row' } }),
        ...celdas,
      ]);
    });
    const tabla = el('table', {}, [
      el('caption', { texto: `${capa.nombre} (${capa.unidades}) por hora, hora de Argentina` }),
      el('thead', {}, [el('tr', {}, [el('th', { texto: 'Hora', atributos: { scope: 'col' } }), ...encabezados])]),
      el('tbody', {}, filas),
    ]);
    this.contTabla.replaceChildren(tabla);
  }

  private dibujarGrafico(capa: CapaPronostico, columnas: readonly Columna[]): void {
    const horas = horasDeLaTabla(columnas.map((c) => c.valores));
    const variable = capa.variable;
    this.grafico.dibujar({
      horas,
      series: columnas.map((c) => ({
        nombre: c.dominio.nombre,
        color: colorModelo(c.modelo),
        valores: horas.map((h) => {
          const v = c.valores.get(h);
          return v === undefined || v === null ? null : capa.aUnidadMostrada(v);
        }),
      })),
      escalonado: variable === 'precipitation',
      rango: variable === 'cloud_cover' ? [0, 100] : null,
      piso: variable === 'precipitation' || variable === 'cape' || variable === 'wind_gusts_10m' ? 0 : null,
      formatear: (v) => new Intl.NumberFormat('es-AR', { maximumFractionDigits: capa.decimales }).format(v),
    });
  }

  private dibujarFuentes(columnas: readonly Columna[]): void {
    const items = columnas.map((c) => {
      const li = el('li', { atributos: { 'data-dominio': c.dominio.id } }, [muestra(c.modelo)]);
      const estado = c.estado;
      if (estado === undefined || estado.estado === 'cargando') {
        li.append(`${c.dominio.nombre}: cargando…`);
      } else if (estado.estado === 'error') {
        li.append(el('span', { clase: 'aviso', texto: `${c.dominio.nombre}: no se pudo leer la API (${estado.error})` }));
      } else {
        const { corrida, serie } = estado.datos;
        // Hasta la última hora que se ve: la corrida puede seguir más allá de los días que entrega la API.
        const horas = [...c.valores.keys()];
        const ultima = horas.length > 0 ? new Date(Math.max(...horas)) : ultimaHoraDeLaCorrida(corrida);
        li.append(
          `${c.dominio.nombre} · corrida ${formatearFechaUtc(corrida.horaCorrida)} · hasta ${formatearDiaHora(ultima)} · celda ${formatearCoordenadas(serie.lat, serie.lon)}`,
        );
      }
      return li;
    });
    this.fuentes.replaceChildren(...items);
  }

  private dibujarNotas(capa: CapaPronostico): void {
    const notas = [
      'Tocá el mapa para ver otro punto.',
      'Fuente: API de Open-Meteo, celda más cercana de cada modelo, sin corregir por altura.',
      'Cada modelo llega hasta donde llega su última corrida. Después la API sigue con una corrida anterior, que acá no se muestra.',
      'Donde el modelo da un valor cada 3 o 6 h, Open-Meteo completa las horas intermedias: reparte la lluvia en partes iguales e interpola el resto.',
    ];
    if (capa.variable === 'precipitation') notas.push('Lluvia: total de la hora que termina en la hora indicada.');
    if (capa.notaLeyenda !== null && capa.variable === 'wind_gusts_10m') {
      notas.push('Ráfagas: la API las entrega en m/s; acá están pasadas a km/h y redondeadas.');
    }
    this.notas.replaceChildren(...notas.map((texto) => el('p', { clase: 'nota', texto })));
  }

  /** Lee la capa en pantalla en el centro de la celda que usó la API para ese modelo. */
  private actualizarEnMapa(): void {
    const capa = this.capaEnMapa;
    const estado = capa === null ? undefined : this.series.get(capa.archivo.dominio);
    if (capa === null || estado?.estado !== 'listo') {
      if (this.enMapa !== null) {
        this.enMapa = null;
        this.alCambiarMarca(this.punto, null);
      }
      this.dibujarEnMapa();
      return;
    }
    const { lat, lon } = estado.datos.serie;
    const clave = `${capa.url}|${String(lat)}|${String(lon)}`;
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
        this.enMapa = { clave, valor: null, contorno: null, error: mensaje(error) };
        this.alCambiarMarca(punto, null);
        this.dibujarEnMapa();
      },
    );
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
    const nombre = `${capa.capa.nombre} · ${nombreDominio(archivo.dominio)} · ${formatearDiaHora(archivo.horaValidez)}`;
    if (estado?.estado !== 'listo' || enMapa === null) {
      nodo.replaceChildren(el('p', { clase: 'nota', texto: `En el mapa: ${nombre}. Leyendo el valor…` }));
      return;
    }
    const { corrida } = estado.datos;
    const valores = valoresDeLaCorrida(estado.datos.serie, variable, corrida, archivo.horaValidez.getTime());
    const delPanel = valores.get(archivo.horaValidez.getTime());
    const texto = (v: number | null | undefined): string =>
      v === undefined ? 'fuera de la corrida' : v === null ? 'sin dato' : `${formatearValor(capa.capa, v)} ${capa.capa.unidades}`;

    nodo.dataset['dominio'] = archivo.dominio;
    nodo.dataset['variable'] = variable;
    nodo.dataset['horaUtc'] = horaGibs(archivo.horaValidez);
    nodo.dataset['corridaUtc'] = horaGibs(archivo.horaCorrida);
    nodo.dataset['corridaPanelUtc'] = horaGibs(corrida.horaCorrida);
    nodo.dataset['valor'] = enMapa.valor === null ? '' : String(enMapa.valor);
    nodo.dataset['valorPanel'] = delPanel === undefined || delPanel === null ? '' : String(delPanel);

    const hijos: Node[] = [
      el('div', { clase: 'titulo-chico', texto: `En el mapa: ${nombre}` }),
      el('div', {}, [
        `Capa: ${enMapa.error !== null ? 'no se pudo leer' : texto(enMapa.valor)} · `,
        `Panel: ${texto(delPanel)}`,
      ]),
    ];
    if (archivo.horaCorrida.getTime() !== corrida.horaCorrida.getTime()) {
      hijos.push(
        el('div', {
          clase: 'aviso',
          texto: `El mapa usa la corrida ${formatearFechaUtc(archivo.horaCorrida)} y el panel la ${formatearFechaUtc(corrida.horaCorrida)}: los números pueden no coincidir.`,
        }),
      );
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
