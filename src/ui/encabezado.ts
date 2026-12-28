import { buscarDominio, type Dominio, nombreDominio } from '../config';
import { type CapaPanel, type CapaRayos, type CapaSatelite, seMuestraPorHora } from '../layers';
import { nombreEntrada, nombreMetodo, textoCorridas } from '../point/propio';
import { medidaParaAviso } from '../point/verificacion';
import { horaGibs } from '../sources/gibs';
import type { ArchivoCorrida } from '../sources/openmeteo';
import { diaPublicado, type IndicePropioMapa } from '../sources/propio-mapa';
import type { VentanaRayos } from '../sources/rayos';
import type { Verificacion } from '../sources/verificacion';
import type { Paso } from '../timeline/eje';
import {
  formatearDiaHora,
  formatearDistancia,
  formatearFechaUtc,
  formatearHora,
  formatearHoraUtc,
} from '../timeline/formato';
import { AVISO_TRAMO, tramoHorizonte } from '../timeline/horizonte';
import { el } from './dom';

/** Capa de pronóstico que está en pantalla, leída de su URL. */
export interface PronosticoVisible {
  readonly capa: CapaPanel;
  readonly archivo: ArchivoCorrida;
  /** Duración del paso que termina en la hora de validez. */
  readonly horasPaso: number | null;
}

export interface VistaPronostico {
  /** Capa y dominio que corresponden a la hora elegida: más allá de 5 días, la lluvia es probabilidad. */
  readonly capaElegida: CapaPanel;
  readonly dominioElegido: Dominio;
  readonly visible: PronosticoVisible | null;
  /** La capa elegida todavía no es la que se ve. */
  readonly cargando: boolean;
  readonly aviso: string | null;
  /** Corrida más nueva que el proveedor está publicando para el dominio visible, si hay. */
  readonly enCurso: Date | null;
  /** Error reciente de los modelos en Rosario Aero, si ya se leyó: el aviso de confianza le suma el número. */
  readonly verificacion: Verificacion | null;
  /** Índice del modelo propio en el mapa, si ya se leyó: el encabezado dice su método y sus entradas. */
  readonly propio: IndicePropioMapa | null;
}

/** Rayos del paso observado elegido. */
export interface VistaRayos {
  readonly capa: CapaRayos;
  /** El usuario los dejó prendidos. */
  readonly activos: boolean;
  /** Ventana dibujada en el mapa, o null si no hay rayos en pantalla. */
  readonly ventana: VentanaRayos | null;
  /** Se está bajando la ventana del paso elegido. */
  readonly cargando: boolean;
  /** Por qué no hay rayos para el paso, o null. */
  readonly aviso: string | null;
}

export interface VistaEncabezado {
  readonly ahora: Date;
  readonly paso: Paso | null;
  readonly capa: CapaSatelite;
  /** Hora de la última imagen publicada de la capa, si hay. */
  readonly ultimaImagen: Date | null;
  /** Hora que figura en la URL de los tiles visibles, si hay imagen en pantalla. */
  readonly horaTileVisible: string | null;
  readonly pronostico: VistaPronostico;
  /** No se pudo consultar GIBS: el aviso de fuentes dice qué pasó. */
  readonly sateliteCaido: boolean;
  readonly rayos: VistaRayos;
}

function horaCompleta(ahora: Date, hora: Date, conDia: boolean): string {
  const local = conDia ? formatearDiaHora(hora) : formatearHora(hora);
  return `${local} · ${formatearHoraUtc(hora)} · ${formatearDistancia(ahora, hora)}`;
}

const FECHA_CORTA = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** «2026-09-28» → «28/9/2026». */
function fechaCorta(dia: string): string {
  const [anio = 0, mes = 1, d = 1] = dia.split('-').map(Number);
  return FECHA_CORTA.format(new Date(Date.UTC(anio, mes - 1, d)));
}

/**
 * Filas del modelo propio: es un cálculo de este sitio, no un pronóstico de una
 * fuente. Llevan el método, las corridas de entrada, el día de anticipación, la
 * publicación y el período de entrenamiento, del índice de la publicación que
 * se ve. Si el índice ya es de otra publicación, solo la hora de publicación.
 */
function filasPropio(v: VistaEncabezado, archivo: ArchivoCorrida, datos: DOMStringMap): Node[] {
  const indice = v.pronostico.propio;
  const publicado = `Publicado ${formatearDiaHora(archivo.horaCorrida)} (${formatearHoraUtc(archivo.horaCorrida)})`;
  if (indice === null || indice.horaCarpeta.getTime() !== archivo.horaCorrida.getTime()) {
    return [el('div', { clase: 'fuente', texto: `Cálculo de este sitio · ${publicado}` })];
  }
  const dia = diaPublicado(indice, archivo.horaValidez);
  if (dia === null) return [el('div', { clase: 'fuente', texto: `Cálculo de este sitio · ${publicado}` })];
  datos['propioDia'] = String(dia.dia);
  const metodo =
    dia.metodo === 'promedio'
      ? `promedio de ${String(dia.modelos.length)} modelos`
      : `${nombreMetodo(dia.metodo).toLowerCase()}, ${String(dia.modelos.length)} modelos`;
  const corridas = textoCorridas(
    indice.corridas.filter((c) => dia.modelos.includes(c.modelo)).map((c) => ({ modelo: c.modelo, corrida: c.inicio })),
  );
  const { ajuste } = indice;
  const periodo = `ajustado con el viento observado del ${fechaCorta(ajuste.desde)} al ${fechaCorta(ajuste.hasta)}`;
  const compuertas =
    ajuste.version === 2
      ? `de dos maneras: en Rosario Aero, al comienzo y al final de cada día, y con los pesos de Rosario Aero en las otras 6 estaciones. La segunda usa pronósticos hasta un día más viejos que los del mapa.`
      : `de dos maneras: con las 7 estaciones juntas, y con los pesos de Rosario Aero en las otras 6 estaciones. Las dos pruebas usan pronósticos hasta un día más viejos que los del mapa.`;
  return [
    el('div', {
      clase: 'fuente',
      texto: `Cálculo de este sitio · día ${String(dia.dia)} de anticipación · ${metodo}, ${periodo}`,
    }),
    el('div', { clase: 'fuente', texto: `Corridas de entrada: ${corridas} · ${publicado}` }),
    // El detalle va plegado: en el celular, el encabezado tapa menos mapa.
    el('details', { clase: 'nota detalle-propio' }, [
      el('summary', { texto: 'Modelos y compuertas' }),
      `Modelos de entrada: ${dia.modelos.map(nombreEntrada).join(', ')}. Ajuste del ${formatearDiaHora(ajuste.calculado)}. El mapa muestra solo los días que le ganan al mejor modelo solo en los ${String(dia.compuerta.meses)} meses probados, ${compuertas} Solo a las 00, 06, 12 y 18 UTC.`,
    ]),
  ];
}

/** De quién es la corrida de un dominio que no es el modelo propio. */
function textoProveedor(dominio: Dominio | undefined): string {
  return dominio?.proveedor === 'smn' ? 'SMN, copiado por este sitio' : 'Open-Meteo';
}

function filasPronostico(v: VistaEncabezado, paso: Paso, datos: DOMStringMap): Node[] {
  const p = v.pronostico;
  const visibleEsPropio = p.visible !== null && buscarDominio(p.visible.archivo.dominio)?.proveedor === 'propio';
  const esPropio = p.visible === null ? p.dominioElegido.proveedor === 'propio' : visibleEsPropio;
  // Observado, pronosticado por las fuentes y calculado por este sitio llevan etiquetas distintas.
  const filas: Node[] = [
    esPropio
      ? el('span', { clase: 'etiqueta calculado', texto: 'Cálculo propio' })
      : el('span', { clase: 'etiqueta pronostico', texto: 'Pronóstico' }),
  ];
  if (p.visible !== null) {
    // Todo sale de la URL de la capa que se ve, no de lo elegido.
    const { capa, archivo, horasPaso } = p.visible;
    datos['validezUtc'] = horaGibs(archivo.horaValidez);
    datos['corridaUtc'] = horaGibs(archivo.horaCorrida);
    datos['dominio'] = archivo.dominio;
    datos['variable'] = capa.variable;
    filas.push(el('div', { clase: 'titulo', texto: `${capa.nombre} · ${nombreDominio(archivo.dominio)}` }));
    filas.push(el('div', { clase: 'hora', texto: `Válido ${horaCompleta(v.ahora, archivo.horaValidez, true)}` }));
    const dominio = buscarDominio(archivo.dominio);
    if (visibleEsPropio) {
      filas.push(...filasPropio(v, archivo, datos));
    } else {
      filas.push(
        el('div', {
          clase: 'fuente',
          texto: `Corrida ${formatearDiaHora(archivo.horaCorrida)} (${formatearHoraUtc(archivo.horaCorrida)}) · ${textoProveedor(dominio)}`,
        }),
      );
    }
    // La probabilidad es solo del panel: los dominios no traen notas para ella.
    const nota = capa.variable === 'precipitation_probability' ? undefined : dominio?.notas?.[capa.variable];
    if (nota !== undefined) filas.push(el('div', { clase: 'nota', texto: nota }));
    if (capa.calculadaCon !== undefined && dominio?.proveedor === 'open-meteo') {
      filas.push(
        el('div', {
          clase: 'nota',
          texto: 'La velocidad sale de las componentes u y v del archivo de Open-Meteo, como en su API.',
        }),
      );
    }
    if (capa.variable === 'precipitation_probability') {
      filas.push(
        el('div', {
          clase: 'nota',
          texto: 'En lugar de la precipitación, se muestra la probabilidad de lluvia del ensamble.',
        }),
      );
    }
    if (p.enCurso !== null) {
      datos['corridaEnCursoUtc'] = horaGibs(p.enCurso);
      filas.push(
        el('div', {
          clase: 'nota en-curso',
          texto: `Se está publicando la corrida ${formatearFechaUtc(p.enCurso)}; el mapa muestra la ${formatearFechaUtc(archivo.horaCorrida)}, la última completa.`,
        }),
      );
    }
    if (horasPaso !== null && horasPaso > 1 && seMuestraPorHora(capa.variable)) {
      filas.push(
        el('div', {
          clase: 'nota',
          texto: `Paso de ${String(horasPaso)} h: el total de esas ${String(horasPaso)} h se muestra como promedio por hora.`,
        }),
      );
    }
  } else {
    if (esPropio) {
      filas.push(el('div', { clase: 'titulo', texto: `${p.capaElegida.nombre} · ${p.dominioElegido.nombre}` }));
    }
    filas.push(el('div', { clase: 'hora', texto: `Válido ${horaCompleta(v.ahora, paso.hora, true)}` }));
  }
  // Aviso de confianza según el horizonte de la hora elegida.
  const tramo = tramoHorizonte(v.ahora.getTime(), paso.hora.getTime());
  datos['tramo'] = tramo;
  filas.push(el('div', { clase: `confianza ${tramo}`, texto: AVISO_TRAMO[tramo] }));
  // Con la temperatura, el error medido del modelo que se ve, al día de anticipación de su hora válida.
  const medida =
    p.visible === null || p.verificacion === null
      ? null
      : medidaParaAviso(
          p.verificacion,
          p.visible.capa,
          p.visible.archivo.dominio,
          v.ahora.getTime(),
          p.visible.archivo.horaValidez.getTime(),
        );
  if (medida !== null) {
    datos['verificacionDia'] = String(medida.dia);
    datos['verificacionEma'] = String(medida.ema);
    filas.push(el('div', { clase: `confianza medida ${tramo}`, texto: medida.texto }));
  }
  if (p.aviso !== null) {
    filas.push(el('div', { clase: 'aviso', texto: p.aviso }));
  } else if (p.cargando) {
    filas.push(
      el('div', {
        clase: 'nota cargando',
        texto: `Cargando ${p.capaElegida.nombre} · ${p.dominioElegido.nombre} de las ${formatearDiaHora(paso.hora)}…`,
      }),
    );
  }
  return filas;
}

const enteros = new Intl.NumberFormat('es-AR');

/** Filas de los rayos en un paso observado. Las horas salen de la ventana dibujada, no del paso. */
function filasRayos(r: VistaRayos, datos: DOMStringMap): Node[] {
  if (!r.activos) {
    datos['rayos'] = 'apagados';
    return [];
  }
  const v = r.ventana;
  if (v !== null) {
    datos['rayos'] = 'si';
    datos['rayosInicioUtc'] = horaGibs(v.inicio);
    datos['rayosCantidad'] = String(v.rayos.length);
    const cantidad = v.rayos.length === 1 ? '1 rayo' : `${enteros.format(v.rayos.length)} rayos`;
    const filas: Node[] = [
      el('div', {
        clase: 'rayos',
        texto: `${cantidad} de las ${formatearHora(v.inicio)} a las ${formatearHora(v.fin)} (${formatearHoraUtc(v.inicio).replace(' UTC', '')} a ${formatearHoraUtc(v.fin)})`,
      }),
      el('div', { clase: 'fuente', texto: r.capa.fuente }),
    ];
    if (v.archivos < v.archivosEsperados) {
      filas.push(
        el('div', {
          clase: 'nota',
          texto: `El GLM publicó ${String(v.archivos)} de los ${String(v.archivosEsperados)} archivos de esos 10 min: puede haber más rayos.`,
        }),
      );
    }
    return filas;
  }
  datos['rayos'] = r.cargando ? 'cargando' : 'no';
  if (r.aviso !== null) return [el('div', { clase: 'nota', texto: r.aviso })];
  if (r.cargando) return [el('div', { clase: 'nota cargando', texto: 'Cargando los rayos…' })];
  return [];
}

/** Encabezado de la vista actual: qué se ve, de qué fuente y de qué hora. */
export function dibujarEncabezado(contenedor: HTMLElement, v: VistaEncabezado): void {
  const filas: Node[] = [];
  const { paso } = v;
  const datos = contenedor.dataset;
  // El encabezado se rearma seguido: el detalle del modelo propio queda como lo dejó el usuario.
  const detalleAbierto = contenedor.querySelector('details.detalle-propio')?.hasAttribute('open') ?? false;
  for (const atributo of [
    'data-validez-utc',
    'data-corrida-utc',
    'data-dominio',
    'data-variable',
    'data-cargando',
    'data-tramo',
    'data-verificacion-dia',
    'data-verificacion-ema',
    'data-corrida-en-curso-utc',
    'data-propio-dia',
    'data-rayos',
    'data-rayos-inicio-utc',
    'data-rayos-cantidad',
  ]) {
    contenedor.removeAttribute(atributo);
  }
  datos['tipo'] = paso?.tipo ?? '';
  datos['horaUtc'] = paso ? horaGibs(paso.hora) : '';

  if (paso?.tipo === 'observado') {
    filas.push(el('span', { clase: 'etiqueta observado', texto: 'Observado' }));
    if (v.horaTileVisible !== null) {
      // La hora mostrada se toma de la URL del tile visible, no del paso.
      const hora = new Date(v.horaTileVisible);
      filas.push(el('div', { clase: 'titulo', texto: v.capa.descripcion }));
      filas.push(el('div', { clase: 'hora', texto: `Imagen de las ${horaCompleta(v.ahora, hora, false)}` }));
      filas.push(el('div', { clase: 'fuente', texto: v.capa.fuente }));
    } else {
      const pendiente = v.ultimaImagen === null || paso.hora.getTime() > v.ultimaImagen.getTime();
      filas.push(el('div', { clase: 'hora', texto: horaCompleta(v.ahora, paso.hora, false) }));
      filas.push(
        el('div', {
          clase: 'nota',
          texto: v.sateliteCaido
            ? 'No se pudo consultar NASA GIBS: no hay imágenes de satélite.'
            : pendiente
              ? 'GIBS todavía no publicó la imagen de esta hora.'
              : 'GIBS no tiene imagen para esta hora.',
        }),
      );
    }
    filas.push(...filasRayos(v.rayos, datos));
  } else if (paso?.tipo === 'pronostico') {
    datos['cargando'] = v.pronostico.cargando ? 'si' : 'no';
    filas.push(...filasPronostico(v, paso, datos));
  }

  if (v.ultimaImagen) {
    filas.push(
      el('div', {
        clase: 'ultima',
        texto: `Última imagen disponible: ${formatearHora(v.ultimaImagen)} (${formatearDistancia(v.ahora, v.ultimaImagen)})`,
      }),
    );
  }
  contenedor.replaceChildren(...filas);
  if (detalleAbierto) contenedor.querySelector('details.detalle-propio')?.setAttribute('open', '');
}
