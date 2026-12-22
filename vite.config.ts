import { defineConfig } from 'vitest/config';

// Las mismas cabeceras que public/_headers, para que el servidor local se comporte
// como Cloudflare Pages. Una prueba verifica que coincidan.
export const cabecerasAislamiento = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  server: { headers: cabecerasAislamiento },
  preview: { headers: cabecerasAislamiento },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
  },
});
