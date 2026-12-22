import './style.css';
import { iniciarApp } from './app';
import { createMap } from './map/createMap';

const contenedor = document.getElementById('mapa');
if (!contenedor) throw new Error('Falta el contenedor #mapa');

const mapa = createMap(contenedor);

// Marca el momento en que el mapa terminó de cargar, medido desde el inicio de la
// navegación. La prueba de Playwright lo lee para el criterio de los 3 segundos.
mapa.once('load', () => {
  document.documentElement.dataset['mapaCargadoMs'] = String(Math.round(performance.now()));
});

void iniciarApp(mapa);
