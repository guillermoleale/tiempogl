import { describe, expect, it } from 'vitest';
import { type ArchivoPrecarga, horasParaPrecargar, Precarga } from './precarga';

const H = 3_600_000;
const BASE = Date.UTC(2026, 11, 22, 0);
const hora = (h: number): Date => new Date(BASE + h * H);
const horas = (lista: readonly number[]): Date[] => lista.map(hora);
const enHoras = (fechas: readonly Date[]): number[] => fechas.map((f) => (f.getTime() - BASE) / H);
const siempre = (): boolean => true;

describe('horasParaPrecargar', () => {
  it('con paso de 1 h, precarga las 6 horas siguientes', () => {
    const eje = horas([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(enHoras(horasParaPrecargar(eje, hora(2), eje, siempre, 6))).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it('con paso de 3 h, precarga 2; con paso de 6 h, 1', () => {
    const tres = horas([90, 93, 96, 99, 102]);
    expect(enHoras(horasParaPrecargar(tres, hora(93), tres, siempre, 6))).toEqual([96, 99]);
    const seis = horas([144, 150, 156, 162]);
    expect(enHoras(horasParaPrecargar(seis, hora(150), seis, siempre, 6))).toEqual([156]);
  });

  it('donde el paso pasa de 1 h a 3 h, solo las horas dentro de las 6 siguientes', () => {
    const eje = horas([88, 89, 90, 93, 96]);
    expect(enHoras(horasParaPrecargar(eje, hora(88), eje, siempre, 6))).toEqual([89, 90, 93]);
  });

  it('solo hacia adelante y en orden, aunque el eje venga desordenado', () => {
    const eje = horas([5, 3, 1, 2, 4, 0]);
    expect(enHoras(horasParaPrecargar(eje, hora(2), eje, siempre, 6))).toEqual([3, 4, 5]);
  });

  it('al final del eje no hay más horas', () => {
    const eje = horas([0, 3, 6]);
    expect(horasParaPrecargar(eje, hora(6), eje, siempre, 6)).toEqual([]);
  });

  it('no cruza el corte de 5 días: del otro lado la capa es otra', () => {
    const eje = horas([117, 118, 119, 120, 121, 122]);
    const antesDelCorte = (h: Date): boolean => h.getTime() <= hora(120).getTime();
    expect(enHoras(horasParaPrecargar(eje, hora(117), eje, antesDelCorte, 6))).toEqual([118, 119, 120]);
  });

  it('salta las horas del eje que no tienen archivo en la corrida (ensamble)', () => {
    const eje = horas([121, 122, 123, 124, 125, 126, 127]);
    const ensamble = horas([120, 123, 126]);
    expect(enHoras(horasParaPrecargar(eje, hora(121), ensamble, siempre, 6))).toEqual([123, 126]);
  });
});

/** Bajada falsa: registra cada pedido y termina cuando la prueba lo indica. */
class BajadaFalsa {
  readonly pedidos: { archivo: ArchivoPrecarga; senal: AbortSignal; terminar: () => void }[] = [];

  readonly bajar = (urlArchivo: string, variable: string, senal: AbortSignal): Promise<void> =>
    new Promise<void>((resolver, rechazar) => {
      senal.addEventListener('abort', () => {
        rechazar(new Error('cortada'));
      });
      this.pedidos.push({ archivo: { urlArchivo, variable }, senal, terminar: resolver });
    });

  urls(): string[] {
    return this.pedidos.map((p) => p.archivo.urlArchivo);
  }
}

const archivos = (...urls: string[]): ArchivoPrecarga[] => urls.map((urlArchivo) => ({ urlArchivo, variable: 'v' }));
const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe('Precarga', () => {
  it('baja de a un archivo, en orden', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a', 'b', 'c'));
    await esperar();
    expect(bajada.urls()).toEqual(['a']);
    bajada.pedidos[0]?.terminar();
    await esperar();
    expect(bajada.urls()).toEqual(['a', 'b']);
    bajada.pedidos[1]?.terminar();
    await esperar();
    bajada.pedidos[2]?.terminar();
    await esperar();
    expect(bajada.urls()).toEqual(['a', 'b', 'c']);
  });

  it('con la misma clave no repite ni reintenta', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a'));
    await esperar();
    bajada.pedidos[0]?.terminar();
    await esperar();
    precarga.iniciar('k', archivos('a'));
    await esperar();
    expect(bajada.urls()).toEqual(['a']);
  });

  it('una clave nueva corta lo pendiente y empieza la tanda nueva', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k1', archivos('a', 'b'));
    await esperar();
    precarga.iniciar('k2', archivos('x'));
    await esperar();
    expect(bajada.pedidos[0]?.senal.aborted).toBe(true);
    expect(bajada.urls()).toEqual(['a', 'x']);
  });

  it('cancelar corta todo, salvo el archivo de la hora recién elegida', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a', 'b'));
    await esperar();
    precarga.cancelar({ urlArchivo: 'a', variable: 'v' });
    expect(precarga.claveActual).toBeNull();
    expect(bajada.pedidos[0]?.senal.aborted).toBe(false);
    bajada.pedidos[0]?.terminar();
    await esperar();
    expect(bajada.urls(), 'no sigue con el resto de la tanda').toEqual(['a']);

    precarga.iniciar('k2', archivos('c'));
    await esperar();
    precarga.cancelar(null);
    expect(bajada.pedidos[1]?.senal.aborted).toBe(true);
  });

  it('con la misma clave y otros archivos, empieza otra tanda', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a', 'b'));
    await esperar();
    precarga.iniciar('k', archivos('a', 'c'));
    await esperar();
    expect(bajada.pedidos[0]?.senal.aborted).toBe(true);
    expect(bajada.urls()).toEqual(['a', 'a']);
  });

  it('esperar avisa cuando termina cada archivo, el que se baja y los que siguen en cola', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a', 'b'));
    const resultados: string[] = [];
    void precarga.esperar({ urlArchivo: 'b', variable: 'v' }).then((r) => resultados.push(`b:${r.estado}`));
    void precarga.esperar({ urlArchivo: 'a', variable: 'v' }).then((r) => resultados.push(`a:${r.estado}`));
    await esperar();
    expect(resultados).toEqual([]);
    bajada.pedidos[0]?.terminar();
    await esperar();
    expect(resultados).toEqual(['a:listo']);
    bajada.pedidos[1]?.terminar();
    await esperar();
    expect(resultados).toEqual(['a:listo', 'b:listo']);
    // Un archivo ya terminado responde enseguida.
    expect(await precarga.esperar({ urlArchivo: 'a', variable: 'v' })).toEqual({ estado: 'listo' });
  });

  it('esperar da la falla con su motivo', async () => {
    const precarga = new Precarga((url) => (url === 'a' ? Promise.reject(new Error('404')) : Promise.resolve()));
    precarga.iniciar('k', archivos('a', 'b'));
    expect(await precarga.esperar({ urlArchivo: 'a', variable: 'v' })).toEqual({ estado: 'fallo', motivo: '404' });
    expect(await precarga.esperar({ urlArchivo: 'b', variable: 'v' })).toEqual({ estado: 'listo' });
  });

  it('esperar da un corte al descartar la tanda, al archivo que se baja y a los de la cola', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a', 'b'));
    await esperar();
    const a = precarga.esperar({ urlArchivo: 'a', variable: 'v' });
    const b = precarga.esperar({ urlArchivo: 'b', variable: 'v' });
    precarga.iniciar('k2', archivos('x'));
    expect(await a).toEqual({ estado: 'cortado' });
    expect(await b).toEqual({ estado: 'cortado' });
  });

  it('esperar un archivo que no es de la tanda da un corte, sin pedirlo', async () => {
    const bajada = new BajadaFalsa();
    const precarga = new Precarga(bajada.bajar);
    precarga.iniciar('k', archivos('a'));
    await esperar();
    expect(await precarga.esperar({ urlArchivo: 'z', variable: 'v' })).toEqual({ estado: 'cortado' });
    expect(bajada.urls()).toEqual(['a']);
  });

  it('un archivo que falla no frena los siguientes', async () => {
    const bajadas: string[] = [];
    const precarga = new Precarga((url) => {
      bajadas.push(url);
      return url === 'a' ? Promise.reject(new Error('404')) : Promise.resolve();
    });
    precarga.iniciar('k', archivos('a', 'b'));
    await esperar();
    await esperar();
    expect(bajadas).toEqual(['a', 'b']);
  });
});
