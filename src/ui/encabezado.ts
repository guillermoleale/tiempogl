import { type DominioOpenMeteo, nombreDominio } from '../config';
import { type CapaPronostico, type CapaSatelite, seMuestraPorHora } from '../layers';
import { horaGibs } from '../sources/gibs';
import type { ArchivoCorrida } from '../sources/openmeteo';
import type { Paso } from '../timeline/eje';
import { formatearDiaHora, formatearDistancia, formatearHora, formatearHoraUtc } from '../timeline/formato';
import { el } from './dom';

/** Capa de pronóstico que está en pantalla, leída de su URL. */
export interface PronosticoVisible {
  readonly capa: CapaPronostico;
  readonly archivo: ArchivoCorrida;
  /** Duración del paso que termina en la hora de validez. */
  readonly horasPaso: number | null;
}

export interface VistaPronostico {
  readonly capaElegida: CapaPronostico;
  readonly dominioElegido: DominioOpenMeteo;
  readonly visible: PronosticoVisible | null;
  /** La capa elegida todavía no es la que se ve. */
  readonly cargando: boolean;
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
  readonly avisos: readonly string[];
}

function horaCompleta(ahora: Date, hora: Date, conDia: boolean): string {
  const local = conDia ? formatearDiaHora(hora) : formatearHora(hora);
  return `${local} · ${formatearHoraUtc(hora)} · ${formatearDistancia(ahora, hora)}`;
}

function filasPronostico(v: VistaEncabezado, paso: Paso, datos: DOMStringMap): Node[] {
  const p = v.pronostico;
  const filas: Node[] = [el('span', { clase: 'etiqueta pronostico', texto: 'Pronóstico' })];
  if (p.visible !== null) {
    // Todo sale de la URL de la capa que se ve, no de lo elegido.
    const { capa, archivo, horasPaso } = p.visible;
    datos['validezUtc'] = horaGibs(archivo.horaValidez);
    datos['corridaUtc'] = horaGibs(archivo.horaCorrida);
    datos['dominio'] = archivo.dominio;
    datos['variable'] = capa.variable;
    filas.push(el('div', { clase: 'titulo', texto: `${capa.nombre} · ${nombreDominio(archivo.dominio)}` }));
    filas.push(el('div', { clase: 'hora', texto: `Válido ${horaCompleta(v.ahora, archivo.horaValidez, true)}` }));
    filas.push(
      el('div', {
        clase: 'fuente',
        texto: `Corrida ${formatearDiaHora(archivo.horaCorrida)} (${formatearHoraUtc(archivo.horaCorrida)}) · Open-Meteo`,
      }),
    );
    if (horasPaso !== null && horasPaso > 1 && seMuestraPorHora(capa.variable)) {
      filas.push(
        el('div', {
          clase: 'nota',
          texto: `Paso de ${String(horasPaso)} h: el total de esas ${String(horasPaso)} h se muestra como promedio por hora.`,
        }),
      );
    }
  } else {
    filas.push(el('div', { clase: 'hora', texto: `Válido ${horaCompleta(v.ahora, paso.hora, true)}` }));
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

/** Encabezado de la vista actual: qué se ve, de qué fuente y de qué hora. */
export function dibujarEncabezado(contenedor: HTMLElement, v: VistaEncabezado): void {
  const filas: Node[] = [];
  const { paso } = v;
  const datos = contenedor.dataset;
  for (const atributo of ['data-validez-utc', 'data-corrida-utc', 'data-dominio', 'data-variable', 'data-cargando']) {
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
          texto: pendiente
            ? 'GIBS todavía no publicó la imagen de esta hora.'
            : 'GIBS no tiene imagen para esta hora.',
        }),
      );
    }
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
  for (const aviso of v.avisos) filas.push(el('div', { clase: 'aviso', texto: aviso }));
  contenedor.replaceChildren(...filas);
}
