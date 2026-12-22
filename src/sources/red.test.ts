import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorFuente, pedirJson, pedirTexto } from './red';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** fetch que no responde nunca, salvo que lo corte la señal del plazo. */
function sinRespuesta(_url: string, opciones?: RequestInit): Promise<Response> {
  return new Promise((_resolver, rechazar) => {
    opciones?.signal?.addEventListener('abort', () => {
      rechazar(opciones.signal?.reason as Error);
    });
  });
}

describe('pedidos con plazo', () => {
  it('si la fuente no responde, falla al vencer el plazo con un mensaje en castellano', async () => {
    vi.stubGlobal('fetch', sinRespuesta);
    const error = await pedirJson('https://ejemplo.test/a.json', {}, 50).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ErrorFuente);
    expect((error as ErrorFuente).message).toBe('no respondió en 0 s');
    expect((error as ErrorFuente).sinRespuesta).toBe(true);
  });

  it('si no se puede conectar, lo dice', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(pedirTexto('https://ejemplo.test/a.xml')).rejects.toThrow('no se pudo conectar');
  });

  it('una respuesta con error da su código', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 503 })));
    await expect(pedirJson('https://ejemplo.test/a.json')).rejects.toThrow('respondió con el código 503');
  });

  it('una respuesta que no es JSON no se puede leer', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('<html>')));
    await expect(pedirJson('https://ejemplo.test/a.json')).rejects.toThrow('la respuesta no se pudo leer');
  });

  it('pasa las opciones del pedido y una señal de plazo', async () => {
    const espia = vi.fn<(url: string, opciones?: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(new Response('{"a":1}')),
    );
    vi.stubGlobal('fetch', espia);
    expect(await pedirJson('https://ejemplo.test/a.json', { cache: 'no-cache' })).toEqual({ a: 1 });
    const opciones = espia.mock.calls[0]?.[1];
    expect(opciones?.cache).toBe('no-cache');
    expect(opciones?.signal).toBeInstanceOf(AbortSignal);
  });
});
