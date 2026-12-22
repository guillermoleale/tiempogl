import { describe, expect, it } from 'vitest';
import type { EscalaGibs } from '../sources/gibs';
import { gradienteEscala, posicionValor } from './leyenda';

const escala: EscalaGibs = {
  titulo: 'Infrared Brightness Temperature',
  unidades: '°C',
  minimo: '-92.0',
  maximo: '> 57.0',
  franjas: [
    { rgb: [255, 255, 255], rango: '-92.0 – -91.0', desde: -92 },
    { rgb: [127, 0, 127], rango: '-91.0 – -90.0', desde: -91 },
    { rgb: [1, 1, 1], rango: '> 57.0', desde: null },
    { rgb: [2, 2, 2], rango: '0.0 – 1.0', desde: 0 },
  ],
};

describe('leyenda de la escala de GIBS', () => {
  it('pinta cada franja con su color, en el orden de GIBS y sin interpolar', () => {
    expect(gradienteEscala(escala)).toBe(
      'linear-gradient(to right, rgb(255,255,255) 0.00% 25.00%, rgb(127,0,127) 25.00% 50.00%, rgb(1,1,1) 50.00% 75.00%, rgb(2,2,2) 75.00% 100.00%)',
    );
  });

  it('ubica una marca donde empieza la franja de ese valor', () => {
    expect(posicionValor(escala, -91)).toBe(0.25);
    expect(posicionValor(escala, 0)).toBe(0.75);
    expect(posicionValor(escala, 33)).toBeNull();
  });
});
