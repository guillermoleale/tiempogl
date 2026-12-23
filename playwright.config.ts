import { defineConfig, devices } from '@playwright/test';

// Sin E2E_URL, compila y prueba contra `vite preview`.
// Con E2E_URL (por ejemplo la URL de Cloudflare Pages), prueba el sitio publicado.
const urlExterna = process.env['E2E_URL'];
const urlLocal = 'http://127.0.0.1:4173/';

export default defineConfig({
  testDir: 'e2e',
  reporter: 'list',
  // De a una prueba por vez: la de carga mide tiempos y no tiene que competir
  // por red ni CPU con el navegador de otra prueba.
  workers: 1,
  use: {
    baseURL: urlExterna ?? urlLocal,
    // Usa el Chrome instalado en la máquina: no descarga navegadores.
    channel: 'chrome',
  },
  // Cada prueba corre en escritorio y en un celular emulado con el mismo Chrome.
  projects: [
    { name: 'escritorio' },
    {
      name: 'celular',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, channel: 'chrome' },
    },
  ],
  ...(urlExterna
    ? {}
    : {
        webServer: {
          command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
          url: urlLocal,
          reuseExistingServer: false,
          timeout: 120_000,
        },
      }),
});
