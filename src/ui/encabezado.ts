import { MODELO_POR_DEFECTO } from '../config';
import type { CapaSatelite } from '../layers';
import { horaGibs } from '../sources/gibs';
import type { MetadatosCorrida } from '../sources/openmeteo';
import type { Paso } from '../timeline/eje';
import { formatearDiaHora, formatearDistancia, formatearHora, formatearHoraUtc } from '../timeline/formato';
import { el } from './dom';

export interface VistaEncabezado {
  readonly ahora: Date;
  readonly paso: Paso | null;
  readonly capa: CapaSatelite;
  /** Hora de la última imagen publicada de la capa, si hay. */
  readonly ultimaImagen: Date | null;
  /** Hora que figura en la URL de los tiles visibles, si hay imagen en pantalla. */
  readonly horaTileVisible: string | null;
  readonly corrida: MetadatosCorrida | null;
  readonly avisos: readonly string[];
}

function horaCompleta(ahora: Date, hora: Date, conDia: boolean): string {
  const local = conDia ? formatearDiaHora(hora) : formatearHora(hora);
  return `${local} · ${formatearHoraUtc(hora)} · ${formatearDistancia(ahora, hora)}`;
}

/** Encabezado de la vista actual: qué se ve, de qué fuente y de qué hora. */
export function dibujarEncabezado(contenedor: HTMLElement, v: VistaEncabezado): void {
  const filas: Node[] = [];
  const { paso } = v;
  contenedor.dataset['tipo'] = paso?.tipo ?? '';
  contenedor.dataset['horaUtc'] = paso ? horaGibs(paso.hora) : '';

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
    filas.push(el('span', { clase: 'etiqueta pronostico', texto: 'Pronóstico' }));
    filas.push(el('div', { clase: 'hora', texto: `Válido ${horaCompleta(v.ahora, paso.hora, true)}` }));
    if (v.corrida) {
      filas.push(
        el('div', {
          clase: 'fuente',
          texto: `${MODELO_POR_DEFECTO.nombre} · corrida ${formatearDiaHora(v.corrida.horaCorrida)} (${formatearHoraUtc(v.corrida.horaCorrida)}) · Open-Meteo`,
        }),
      );
    }
    filas.push(el('div', { clase: 'nota', texto: 'Sin capa de pronóstico en el mapa.' }));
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
