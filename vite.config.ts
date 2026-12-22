import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Las mismas cabeceras que public/_headers, para que el servidor local se comporte
// como Cloudflare Pages. Una prueba verifica que coincidan.
export const cabecerasAislamiento = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  // Dos páginas: el mapa y «Acerca de los datos».
  build: {
    rolldownOptions: {
      input: {
        principal: fileURLToPath(new URL('./index.html', import.meta.url)),
        acerca: fileURLToPath(new URL('./acerca.html', import.meta.url)),
      },
    },
  },
  server: { headers: cabecerasAislamiento },
  preview: { headers: cabecerasAislamiento },
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
  },
});
