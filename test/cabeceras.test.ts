import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cabecerasAislamiento } from '../vite.config';

// Lee las cabeceras que public/_headers aplica a la ruta /* (formato de Cloudflare Pages).
function cabecerasParaTodo(texto: string): Record<string, string> {
  const cabeceras: Record<string, string> = {};
  let enBloque = false;
  for (const linea of texto.split('\n')) {
    if (linea.trim() === '' || linea.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(linea)) {
      enBloque = linea.trim() === '/*';
      continue;
    }
    if (!enBloque) continue;
    const separador = linea.indexOf(':');
    if (separador > 0) cabeceras[linea.slice(0, separador).trim()] = linea.slice(separador + 1).trim();
  }
  return cabeceras;
}

describe('cabeceras de aislamiento', () => {
  const publicadas = cabecerasParaTodo(readFileSync('public/_headers', 'utf8'));

  it('public/_headers aplica COOP y COEP a todo el sitio', () => {
    expect(publicadas['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(publicadas['Cross-Origin-Embedder-Policy']).toBe('require-corp');
  });

  it('el servidor local usa las mismas cabeceras que el sitio publicado', () => {
    for (const [nombre, valor] of Object.entries(cabecerasAislamiento)) {
      expect(publicadas[nombre]).toBe(valor);
    }
  });
});
