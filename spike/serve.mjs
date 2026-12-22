// Servidor estático mínimo para las pruebas de la Fase 0.
// Sirve esta carpeta en tres puertos, uno por modo de aislamiento:
//   8410  COOP same-origin + COEP require-corp
//   8411  COOP same-origin + COEP credentialless
//   8412  sin cabeceras de aislamiento
// Uso: node serve.mjs  (abrir con 127.0.0.1, que cuenta como contexto seguro)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));

const MODES = [
  { port: 8410, name: 'require-corp', coep: 'require-corp' },
  { port: 8411, name: 'credentialless', coep: 'credentialless' },
  { port: 8412, name: 'sin-aislamiento', coep: null },
];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

function headersFor(mode, type) {
  const h = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Spike-Mode': mode.name };
  if (mode.coep) {
    h['Cross-Origin-Opener-Policy'] = 'same-origin';
    h['Cross-Origin-Embedder-Policy'] = mode.coep;
  }
  return h;
}

for (const mode of MODES) {
  createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
      const body = await readFile(file);
      res.writeHead(200, headersFor(mode, TYPES[extname(file)] ?? 'application/octet-stream'));
      res.end(body);
    } catch {
      res.writeHead(404, headersFor(mode, 'text/plain; charset=utf-8')).end('no encontrado');
    }
  }).listen(mode.port, '127.0.0.1', () => {
    console.log(`http://127.0.0.1:${mode.port}/  (${mode.name})`);
  });
}
