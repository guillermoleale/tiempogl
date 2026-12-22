// Utilidades compartidas por las páginas de prueba.
import * as maplibregl from './node_modules/maplibre-gl/dist/maplibre-gl.mjs';
import { ESTILO_BASE, ROSARIO } from './fuentes.js';

export { maplibregl };

// Resultados visibles en la página y accesibles desde la consola.
window.resultados = {};
export function anotar(clave, valor) {
  window.resultados[clave] = valor;
  const panel = document.getElementById('panel');
  let fila = panel.querySelector(`[data-k="${clave}"]`);
  if (!fila) {
    fila = document.createElement('div');
    fila.dataset.k = clave;
    panel.append(fila);
  }
  const texto = typeof valor === 'string' ? valor : JSON.stringify(valor);
  fila.textContent = `${clave}: ${texto}`;
  console.log(`[spike] ${clave}:`, valor);
}

export function errores() {
  window.resultados.errores ??= [];
  return window.resultados.errores;
}

export function crearMapa({ base = true, zoom = 5 } = {}) {
  anotar('crossOriginIsolated', String(window.crossOriginIsolated));
  const map = new maplibregl.Map({
    container: 'mapa',
    style: base
      ? ESTILO_BASE
      : { version: 8, sources: {}, layers: [{ id: 'fondo', type: 'background', paint: { 'background-color': '#ddd' } }] },
    center: [ROSARIO.lon, ROSARIO.lat],
    zoom,
    attributionControl: { compact: false },
  });
  map.on('error', (e) => {
    const msg = e?.error?.message ?? String(e?.error ?? e);
    errores().push(msg);
    anotar('cantidadErrores', errores().length);
    console.warn('[spike] error de mapa:', msg);
  });
  new maplibregl.Marker().setLngLat([ROSARIO.lon, ROSARIO.lat]).addTo(map);
  return map;
}

export function parametro(nombre, porDefecto) {
  return new URLSearchParams(location.search).get(nombre) ?? porDefecto;
}

// Cuenta tareas largas del hilo principal mientras dura `accion`.
export async function medirTareasLargas(accion) {
  const tareas = [];
  const obs = new PerformanceObserver((lista) => {
    for (const e of lista.getEntries()) tareas.push(Math.round(e.duration));
  });
  obs.observe({ type: 'longtask', buffered: false });
  await accion();
  await new Promise((r) => setTimeout(r, 500));
  obs.disconnect();
  return {
    cantidad: tareas.length,
    mayorMs: tareas.length ? Math.max(...tareas) : 0,
    masDe200ms: tareas.filter((d) => d > 200).length,
  };
}

// Recorrido fijo del mapa alrededor de Rosario, para comparar entre modos.
export async function paneo(map) {
  const puntos = [
    [-58.4, -34.6],
    [-64.2, -31.4],
    [-60.65, -32.95],
    [-57.5, -30.0],
    [-60.65, -32.95],
  ];
  for (const [lon, lat] of puntos) {
    map.panTo([lon, lat], { duration: 800 });
    await new Promise((r) => map.once('moveend', r));
  }
  map.zoomTo(map.getZoom() + 1.5, { duration: 800 });
  await new Promise((r) => map.once('moveend', r));
  map.zoomTo(map.getZoom() - 1.5, { duration: 800 });
  await new Promise((r) => map.once('moveend', r));
}
