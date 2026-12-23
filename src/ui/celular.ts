// Ajustes del diseño para celular. El diseño en sí está en `style.css`.

import type { MapLibreMap } from 'maplibre-gl';

/** Ancho máximo del diseño para celular. Tiene que coincidir con la consulta de `style.css`. */
export const CONSULTA_CELULAR = '(max-width: 700px)';

export function esCelular(): boolean {
  return window.matchMedia(CONSULTA_CELULAR).matches;
}

/**
 * Conecta el botón «Capas», que en el celular muestra u oculta los selectores, y
 * publica el alto de la atribución del mapa en `--alto-atribucion`: en el celular
 * los paneles se apilan arriba de ella para no taparla.
 */
export function prepararCelular(mapa: MapLibreMap): void {
  const raiz = document.documentElement;
  const boton = document.getElementById('boton-capas');
  if (boton !== null) {
    raiz.dataset['capas'] = 'cerradas';
    boton.addEventListener('click', () => {
      const abiertas = raiz.dataset['capas'] !== 'abiertas';
      raiz.dataset['capas'] = abiertas ? 'abiertas' : 'cerradas';
      boton.setAttribute('aria-expanded', String(abiertas));
    });
  }
  const esquina = mapa.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-bottom-right');
  if (esquina !== null) {
    new ResizeObserver(() => {
      raiz.style.setProperty('--alto-atribucion', `${String(esquina.offsetHeight)}px`);
    }).observe(esquina);
  }
}
