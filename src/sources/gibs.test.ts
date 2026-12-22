import { describe, expect, it } from 'vitest';
import { horaDeUrlTile, horaGibs, parsearDominios, parsearEscala, plantillaTiles } from './gibs';

const t = (iso: string): number => Date.parse(iso);

describe('parsearDominios', () => {
  it('expande intervalos con período y respeta los huecos', () => {
    const xml =
      '<Domains><DimensionDomain><ows:Identifier>time</ows:Identifier>' +
      '<Domain>2026-12-22T16:00:00Z/2026-12-22T16:20:00Z/PT10M,2026-12-22T16:50:00Z/2026-12-22T16:50:00Z/PT10M</Domain>' +
      '</DimensionDomain></Domains>';
    expect(parsearDominios(xml)).toEqual([
      t('2026-12-22T16:00:00Z'),
      t('2026-12-22T16:10:00Z'),
      t('2026-12-22T16:20:00Z'),
      t('2026-12-22T16:50:00Z'),
    ]);
  });

  it('acepta horas sueltas sin período', () => {
    expect(parsearDominios('<Domain>2026-12-22T17:00:00Z</Domain>')).toEqual([t('2026-12-22T17:00:00Z')]);
  });

  it('devuelve una lista vacía si no hay horas', () => {
    expect(parsearDominios('<Domain></Domain>')).toEqual([]);
  });

  it('falla si la respuesta no trae <Domain>', () => {
    expect(() => parsearDominios('<html>404</html>')).toThrow('sin <Domain>');
  });
});

describe('URLs de tiles', () => {
  const producto = { id: 'GOES-East_ABI_GeoColor', tileMatrixSet: 'GoogleMapsCompatible_Level7', zoomMaximo: 7 };

  it('usan la hora explícita, nunca default', () => {
    const plantilla = plantillaTiles(producto, new Date('2026-12-22T17:20:00Z'));
    expect(plantilla).toBe(
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_GeoColor/default/2026-12-22T17:20:00Z/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png',
    );
    expect(horaDeUrlTile(plantilla)).toBe('2026-12-22T17:20:00Z');
  });

  it('formatea la hora sin milisegundos', () => {
    expect(horaGibs(new Date('2026-12-22T17:20:00.000Z'))).toBe('2026-12-22T17:20:00Z');
  });

  it('no encuentra hora en una URL sin hora', () => {
    expect(horaDeUrlTile('https://gibs.earthdata.nasa.gov/x/default/default/y/1/2/3.png')).toBeNull();
  });
});

describe('parsearEscala', () => {
  const xml = `<?xml version="1.0"?>
<ColorMaps>
<ColorMap title="Infrared Brightness Temperature" units="°C">
<Entries>
<ColorMapEntry rgb="255,255,255" transparent="false" value="(-92.1,-91.1]" ref="0"/>
</Entries>
<Legend type="continuous" minLabel="-92.0" maxLabel="&gt; 57.0">
<LegendEntry rgb="255,255,255" tooltip="-92.0 – -91.0" id="0"/>
<LegendEntry rgb="127,0,127" tooltip="-91.0 – -90.0" id="1"/>
<LegendEntry rgb="1,1,1" tooltip="&gt; 57.0" id="2"/>
<LegendEntry rgb="0,0,0" tooltip="Outside Disk" id="3"/>
</Legend>
</ColorMap>
</ColorMaps>`;

  it('lee título, unidades, extremos y franjas, sin las entradas sin dato', () => {
    const escala = parsearEscala(xml);
    expect(escala.unidades).toBe('°C');
    expect(escala.minimo).toBe('-92.0');
    expect(escala.maximo).toBe('> 57.0');
    expect(escala.franjas).toEqual([
      { rgb: [255, 255, 255], rango: '-92.0 – -91.0', desde: -92 },
      { rgb: [127, 0, 127], rango: '-91.0 – -90.0', desde: -91 },
      { rgb: [1, 1, 1], rango: '> 57.0', desde: null },
    ]);
  });
});
