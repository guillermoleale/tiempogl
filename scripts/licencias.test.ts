import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { armarAviso, paquetesDelSitio, seccionLicencia } from './licencias';

const raiz = fileURLToPath(new URL('..', import.meta.url));

describe('aviso de licencias', () => {
  const paquetes = paquetesDelSitio(raiz);
  const nombres = paquetes.map((p) => p.nombre);

  it('incluye las dependencias directas del sitio y ninguna de desarrollo', () => {
    expect(nombres).toEqual(expect.arrayContaining(['maplibre-gl', 'uplot', '@openmeteo/weather-map-layer']));
    expect(nombres).not.toContain('vite');
    expect(nombres).not.toContain('wrangler');
  });

  it('cada paquete trae el texto de su licencia; los GPL v2 sin ese texto remiten al del sitio', () => {
    expect(paquetes.filter((p) => p.texto === null).map((p) => p.nombre)).toEqual([]);
    const lector = paquetes.filter((p) => p.nombre === '@openmeteo/file-reader');
    expect(lector[0]?.licencia).toBe('GPL-2.0-only');
    expect(armarAviso(lector)).toContain('Es la GPL versión 2, la misma del archivo LICENSE del código del sitio.');
    // murmurhash-js no trae archivo de licencia: se toma la sección de su README.
    expect(paquetes.find((p) => p.nombre === 'murmurhash-js')?.texto).toContain('Copyright (c) 2011 Gary Court');
  });

  it('toma la sección de licencia de un README hasta el título siguiente', () => {
    const readme = '# Paquete\n\nUso.\n\n## License (MIT)\n\nCopyright (c) 2020 Alguien\n\n### Detalle\n\nMás.\n\n## Otra\n\nFin.';
    expect(seccionLicencia(readme)).toBe('## License (MIT)\n\nCopyright (c) 2020 Alguien\n\n### Detalle\n\nMás.');
    expect(seccionLicencia('# Paquete\n\nSin licencia.')).toBeNull();
  });

  it('todas las licencias son compatibles con la GPL v2', () => {
    const compatibles = new Set([
      'MIT',
      'ISC',
      'BSD-2-Clause',
      'BSD-3-Clause',
      'Unlicense',
      '(MIT OR Apache-2.0)',
      'GPL-2.0-only',
      'GPL-2.0',
    ]);
    const otras = paquetes.filter((p) => p.licencia !== null && !compatibles.has(p.licencia));
    expect(otras.map((p) => `${p.nombre}: ${String(p.licencia)}`)).toEqual([]);
    // La librería de capas no la declara en package.json: su archivo es la GPL v2.
    const sinDeclarar = paquetes.filter((p) => p.licencia === null);
    expect(sinDeclarar.map((p) => p.nombre)).toEqual(['@openmeteo/weather-map-layer']);
    expect(sinDeclarar[0]?.texto).toContain('GNU GENERAL PUBLIC LICENSE');
    expect(sinDeclarar[0]?.texto).toContain('Version 2, June 1991');
  });

  it('el aviso lleva el copyright de MapLibre', () => {
    const aviso = armarAviso(paquetes);
    expect(aviso).toContain('maplibre-gl 6.23.1');
    expect(aviso).toMatch(/Copyright \(c\) \d{4}, MapLibre contributors/);
  });
});
