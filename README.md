# tiempogl

Sitio web estático de pronóstico del tiempo y seguimiento de tormentas, centrado en Rosario. Muestra datos de fuentes abiertas sin generar pronósticos propios. El plan está en [PLAN.md](PLAN.md) y el avance en [docs/estado.md](docs/estado.md).

## Uso

```bash
npm install
npm run dev        # servidor local con COOP y COEP
npm run lint
npm run test       # Vitest
npm run build      # salida en dist/
npm run test:e2e   # Playwright con el Chrome instalado; E2E_URL=... prueba el sitio publicado
```

## Licencia

Copyright (C) 2026 Guillermo Leale.

Este programa es software libre: se puede redistribuir y modificar bajo los términos de la Licencia Pública General GNU publicada por la Free Software Foundation, versión 2 o, a elección, cualquier versión posterior (GPL-2.0-or-later). El texto de la versión 2 está en [LICENSE](LICENSE).

Se distribuye con la esperanza de que sea útil, pero SIN NINGUNA GARANTÍA, ni siquiera la garantía implícita de COMERCIABILIDAD o APTITUD PARA UN PROPÓSITO PARTICULAR.
