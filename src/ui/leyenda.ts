import type { CapaPanel, CapaRayos, CapaSatelite, FranjaColor } from '../layers';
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
  contenedor.dataset['capa'] = capa.id;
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

/** Gradiente CSS con las franjas de una escala de Open-Meteo, de igual ancho y con su transparencia. */
export function gradienteFranjas(franjas: readonly FranjaColor[]): string {
  const n = franjas.length;
  const paradas = franjas.map((f, i) => {
    const [r, g, b, a] = f.rgba;
    const color = `rgba(${String(r)},${String(g)},${String(b)},${String(a)})`;
    return `${color} ${((i / n) * 100).toFixed(2)}% ${(((i + 1) / n) * 100).toFixed(2)}%`;
  });
  return `linear-gradient(to right, ${paradas.join(', ')})`;
}

/** Posición (0 a 1) del corte donde empieza la franja de ese valor, o null si no es un corte. */
export function posicionCorte(franjas: readonly FranjaColor[], valor: number): number | null {
  const i = franjas.findIndex((f) => f.desde === valor);
  return i < 0 ? null : i / franjas.length;
}

const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

/** Rótulo de un corte en la unidad que muestra la capa. */
export function textoRotulo(capa: CapaPanel, valor: number): string {
  return numero.format(capa.aUnidadMostrada(valor));
}

/** Leyenda de una capa de pronóstico, con la escala con la que se dibuja. */
export function dibujarLeyendaPronostico(contenedor: HTMLElement, capa: CapaPanel): void {
  const { franjas } = capa.escala;
  const marcas = el('div', { clase: 'marcas' });
  for (const valor of capa.rotulos) {
    const posicion = posicionCorte(franjas, valor);
    if (posicion === null) continue;
    const marca = el('span', { texto: textoRotulo(capa, valor) });
    marca.style.left = `${(posicion * 100).toFixed(2)}%`;
    marcas.append(marca);
  }
  const barra = el('div', { clase: 'barra-escala con-borde' });
  barra.style.background = gradienteFranjas(franjas);
  const filas: Node[] = [
    el('div', { clase: 'titulo', texto: `${capa.nombre} (${capa.unidades})` }),
    barra,
    marcas,
    el('div', { clase: 'fuente', texto: 'Escala de colores de Open-Meteo' }),
  ];
  if (capa.notaLeyenda !== null) filas.push(el('div', { clase: 'nota', texto: capa.notaLeyenda }));
  contenedor.dataset['capa'] = capa.id;
  contenedor.replaceChildren(...filas);
}

/** Agrega a la leyenda del satélite el punto de los rayos y qué representa. */
export function agregarLeyendaRayos(contenedor: HTMLElement, capa: CapaRayos): void {
  const punto = el('span', { clase: 'punto-rayo', atributos: { 'aria-hidden': 'true' } });
  punto.style.background = capa.color;
  punto.style.borderColor = capa.borde;
  contenedor.append(
    el('div', { clase: 'leyenda-rayos' }, [punto, el('span', { texto: `${capa.nombre}. ${capa.leyenda}` })]),
  );
}
