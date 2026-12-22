import type { CapaSatelite } from '../layers';
import type { EscalaGibs } from '../sources/gibs';
import { el } from './dom';

const MARCAS = [-80, -60, -40, -20, 0, 20, 40];

/** Gradiente CSS con las franjas de la escala, en el orden que las publica GIBS. */
export function gradienteEscala(escala: EscalaGibs): string {
  const n = escala.franjas.length;
  const paradas = escala.franjas.map((f, i) => {
    const color = `rgb(${f.rgb.join(',')})`;
    return `${color} ${((i / n) * 100).toFixed(2)}% ${(((i + 1) / n) * 100).toFixed(2)}%`;
  });
  return `linear-gradient(to right, ${paradas.join(', ')})`;
}

/** Posición (0 a 1) de un valor en la escala, según la franja que empieza en ese valor. */
export function posicionValor(escala: EscalaGibs, valor: number): number | null {
  const i = escala.franjas.findIndex((f) => f.desde === valor);
  return i < 0 ? null : i / escala.franjas.length;
}

export function dibujarLeyenda(contenedor: HTMLElement, capa: CapaSatelite, escala: EscalaGibs | null, error: string | null): void {
  if (capa.escalaGibs === null) {
    contenedor.replaceChildren(el('div', { clase: 'nota', texto: capa.notaLeyenda ?? '' }));
    return;
  }
  if (error !== null || escala === null) {
    contenedor.replaceChildren(
      el('div', { clase: 'aviso', texto: error ?? 'Cargando la escala de colores…' }),
    );
    return;
  }
  const marcas = el('div', { clase: 'marcas' });
  for (const valor of MARCAS) {
    const posicion = posicionValor(escala, valor);
    if (posicion === null) continue;
    const marca = el('span', { texto: String(valor) });
    marca.style.left = `${(posicion * 100).toFixed(2)}%`;
    marcas.append(marca);
  }
  const barra = el('div', { clase: 'barra-escala' });
  barra.style.background = gradienteEscala(escala);
  contenedor.replaceChildren(
    el('div', { clase: 'titulo', texto: `${capa.tituloLeyenda ?? ''} (${capa.unidades ?? escala.unidades})` }),
    barra,
    marcas,
    el('div', { clase: 'fuente', texto: `De ${escala.minimo} a ${escala.maximo} · escala de NASA GIBS` }),
  );
}
