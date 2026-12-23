import type { ModeloPronostico } from '../config';
import type { CapaPronostico, CapaRayos, CapaSatelite } from '../layers';
import { el } from './dom';

/** Casilla de los rayos, debajo de las capas de satélite. */
export interface OpcionRayos {
  readonly capa: CapaRayos;
  readonly activos: boolean;
  readonly alCambiar: (activos: boolean) => void;
}

/**
 * Selector de la capa de satélite, con la casilla de los rayos. Llama a
 * `alCambiar` con la capa elegida.
 */
export function dibujarSelector(
  contenedor: HTMLElement,
  capas: readonly CapaSatelite[],
  elegida: CapaSatelite,
  alCambiar: (capa: CapaSatelite) => void,
  rayos: OpcionRayos,
): void {
  const grupo = el('fieldset', {}, [el('legend', { texto: 'Satélite' })]);
  for (const capa of capas) {
    const opcion = el('input', { atributos: { type: 'radio', name: 'satelite', value: capa.id } });
    opcion.checked = capa.id === elegida.id;
    opcion.addEventListener('change', () => {
      if (opcion.checked) alCambiar(capa);
    });
    grupo.append(el('label', {}, [opcion, ` ${capa.nombre}`]));
  }
  const casilla = el('input', { atributos: { type: 'checkbox', name: 'rayos', value: rayos.capa.id } });
  casilla.checked = rayos.activos;
  casilla.addEventListener('change', () => {
    rayos.alCambiar(casilla.checked);
  });
  grupo.append(el('label', { clase: 'rayos' }, [casilla, ` ${rayos.capa.nombre}`]));
  contenedor.replaceChildren(grupo);
}

export interface AccionesPronostico {
  readonly alCambiarModelo: (modelo: ModeloPronostico) => void;
  readonly alCambiarCapa: (capa: CapaPronostico) => void;
  readonly alCambiarOpacidad: (opacidad: number) => void;
}

function grupoOpciones<T extends { id: string; nombre: string }>(
  titulo: string,
  nombre: string,
  opciones: readonly T[],
  elegida: T,
  alCambiar: (opcion: T) => void,
): HTMLFieldSetElement {
  const grupo = el('fieldset', {}, [el('legend', { texto: titulo })]);
  for (const opcion of opciones) {
    const entrada = el('input', { atributos: { type: 'radio', name: nombre, value: opcion.id } });
    entrada.checked = opcion.id === elegida.id;
    entrada.addEventListener('change', () => {
      if (entrada.checked) alCambiar(opcion);
    });
    grupo.append(el('label', {}, [entrada, ` ${opcion.nombre}`]));
  }
  return grupo;
}

/** Selector de modelo y de capa de pronóstico, con la opacidad de la capa. */
export function dibujarSelectorPronostico(
  contenedor: HTMLElement,
  modelos: readonly ModeloPronostico[],
  capas: readonly CapaPronostico[],
  elegidos: { readonly modelo: ModeloPronostico; readonly capa: CapaPronostico; readonly opacidad: number },
  acciones: AccionesPronostico,
): void {
  const porcentaje = Math.round(elegidos.opacidad * 100);
  const salida = el('output', { texto: `${String(porcentaje)} %` });
  const opacidad = el('input', {
    atributos: { type: 'range', min: '0', max: '100', step: '5', 'aria-label': 'Opacidad de la capa de pronóstico' },
  });
  opacidad.value = String(porcentaje);
  opacidad.addEventListener('input', () => {
    salida.textContent = `${opacidad.value} %`;
    acciones.alCambiarOpacidad(Number(opacidad.value) / 100);
  });
  contenedor.replaceChildren(
    el('div', { clase: 'titulo', texto: 'Pronóstico' }),
    grupoOpciones('Modelo', 'modelo', modelos, elegidos.modelo, acciones.alCambiarModelo),
    grupoOpciones('Capa', 'capa-pronostico', capas, elegidos.capa, acciones.alCambiarCapa),
    el('label', { clase: 'opacidad' }, ['Opacidad ', opacidad, ' ', salida]),
  );
}
