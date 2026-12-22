import type { CapaSatelite } from '../layers';
import { el } from './dom';

/** Selector de la capa de satélite. Llama a `alCambiar` con la capa elegida. */
export function dibujarSelector(
  contenedor: HTMLElement,
  capas: readonly CapaSatelite[],
  elegida: CapaSatelite,
  alCambiar: (capa: CapaSatelite) => void,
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
  contenedor.replaceChildren(grupo);
}
