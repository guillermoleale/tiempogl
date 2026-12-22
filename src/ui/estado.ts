import { agruparProblemas, FUENTES, type ProblemaFuente } from '../estado/fuentes';
import { el } from './dom';

/**
 * Aviso arriba del mapa con las fuentes que tienen problemas: qué falta y qué
 * sigue funcionando. Sin problemas, queda oculto.
 */
export function dibujarEstadoFuentes(contenedor: HTMLElement, problemas: readonly ProblemaFuente[]): void {
  const grupos = agruparProblemas(problemas);
  contenedor.hidden = grupos.length === 0;
  contenedor.dataset['problemas'] = String(grupos.length);
  const bloques = grupos.map((g) => {
    const fuente = FUENTES[g.fuente];
    const titulo = `${fuente.nombre}: ${g.estado === 'caida' ? 'sin respuesta' : 'datos viejos'}`;
    const detalles = g.problemas.map((p) =>
      el('li', { atributos: { 'data-estado': p.estado }, texto: `${p.parte}: ${p.detalle}.` }),
    );
    const efecto = g.estado === 'caida' ? `${fuente.falta} ${fuente.sigue}` : fuente.vieja;
    return el('div', { clase: `fuente-con-problema ${g.estado}`, atributos: { 'data-fuente': g.fuente, 'data-estado': g.estado } }, [
      el('div', { clase: 'titulo', texto: titulo }),
      el('ul', {}, detalles),
      el('div', { clase: 'efecto', texto: efecto }),
    ]);
  });
  contenedor.replaceChildren(...bloques);
}
