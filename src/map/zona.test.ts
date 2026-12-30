import { describe, expect, it } from 'vitest';
import { zonaDeDatos } from './zona';

const VISTA = { oeste: -64, sur: -36, este: -57, norte: -30 };

describe('zonaDeDatos', () => {
  it('con el punto adentro de la vista, la zona es la vista', () => {
    expect(zonaDeDatos(VISTA, { lat: -32.95, lon: -60.65 })).toEqual(VISTA);
  });

  it('con el punto afuera, la zona se amplía hasta el punto con 1° de margen', () => {
    expect(zonaDeDatos(VISTA, { lat: -40, lon: -70 })).toEqual({ oeste: -71, sur: -41, este: -57, norte: -30 });
    expect(zonaDeDatos(VISTA, { lat: -20, lon: -50 })).toEqual({ oeste: -64, sur: -36, este: -49, norte: -19 });
  });

  it('con el punto cerca del borde, el margen pasa el borde', () => {
    expect(zonaDeDatos(VISTA, { lat: -35.5, lon: -63.5 })).toEqual({ oeste: -64.5, sur: -36.5, este: -57, norte: -30 });
  });
});
