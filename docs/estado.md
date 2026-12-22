# Estado del proyecto

Bitácora de avance por fase. La más reciente va arriba.

## Fase 1: esqueleto y despliegue · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** el mapa vacío carga en `https://tiempogl.pages.dev` en menos de 3 s y la respuesta trae COOP y COEP.

- Cabeceras verificadas con `curl`: `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: require-corp`, también en el worker de MapLibre.
- Prueba de Playwright contra el sitio publicado, con perfil nuevo y sin caché: pasó tres veces, con el mapa cargado a los 2825, 826 y 846 ms.
- En Chrome, con la pestaña visible: 1,6 a 2,0 s. Las cargas de 5 a 10 s se dieron solo en pestañas que Chrome todavía no mostraba; terminaron apenas la pestaña pasó a primer plano.

Qué se hizo:

- Proyecto Vite 8 con TypeScript 6.0 estricto, ESLint 10 con typescript-eslint, Vitest 5 y Playwright 1.66, con versiones fijadas. TypeScript 7 no se usa porque typescript-eslint todavía no lo soporta.
- Mapa vacío de OpenFreeMap centrado en Rosario con zoom 7. La URL del estilo está en `src/sources/basemap.ts`.
- `public/_headers` con COOP y COEP. El servidor local de Vite manda las mismas, y una prueba de Vitest falla si difieren.
- MapLibre 6 no encontraba su worker en la compilación de Vite. Se resolvió con `setWorkerUrl` y la URL que da Vite (`src/map/createMap.ts`).
- Licencia GPL-2.0-or-later: `LICENSE` con el texto de la GPL v2 y aviso en el README.
- Repositorio privado `guillermoleale/tiempogl` en GitHub.
- Proyecto `tiempogl` en Cloudflare Pages, en la versión clásica de Pages. Wrangler 4.177 intenta crear los proyectos nuevos en Workers; se creó con `--force` una sola vez.
- Publicación automática con GitHub Actions (`.github/workflows/publicar.yml`): lint, pruebas, compilación y `wrangler pages deploy`. `main` va a producción y las otras ramas a vista previa.
- API token de Cloudflare con un solo permiso (Cloudflare Pages: Edit, una cuenta). Está en el Llavero de macOS y en los secretos del repositorio. `scripts/cloudflare.sh` la usa sin mostrarla.
- Pendiente de la Fase 0 resuelto: CORS desde el dominio real confirmado.

Decisiones tomadas con el usuario:

- Licencia GPL-2.0-or-later.
- Publicar con una API token y GitHub Actions en lugar de la integración de Git de Cloudflare.

## Fase 0: verificación de fuentes · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** cada supuesto de la sección 3 de PLAN.md quedó marcado como confirmado o refutado en `docs/spike.md`.

**Decisión de salida:** `om://` funciona bien con ECMWF IFS. No se pasa al plan B.

Qué se hizo:

- Carpeta `spike/` con páginas HTML mínimas, un servidor Node sin dependencias que sirve tres modos de COOP y COEP, y dos scripts de medición.
- `maplibre-gl` 6.23.1 y `@openmeteo/weather-map-layer` 0.3.4 fijadas en `spike/package.json`.
- Pruebas en Chrome de GIBS (infrarrojo, GeoColor y Air Mass), de `om://` con ECMWF, GFS e ICON, del mapa base de OpenFreeMap y de la API por punto.
- PLAN.md corregido en los datos que la Fase 0 contradijo: versión de la librería, modelos para el mapa, demora de GIBS y resultado de los supuestos.

Supuestos refutados o con reparos:

- **Supuesto 4, para el mapa:** GFS necesita dos dominios (`ncep_gfs013` y `ncep_gfs025`). ICON no carga con la configuración de fábrica de la librería 0.3.4: la carpeta que pide no existe en S3, y la que existe (`dwd_icon_global_native`) no está en su lista de dominios. En la API por punto los tres modelos funcionan.
- **Supuesto 1:** la demora de GIBS es de 19 a 57 min según la capa, y `GetCapabilities` atrasa todavía más.
- **Supuesto 2:** confirmado con un origen y un `Referer` neutros. Falta repetirlo desde Cloudflare Pages.

Verificación: en la Fase 0 todavía no hay proyecto Vite, así que no existen `npm run lint`, `npm run test` ni `npm run build`. Las pruebas se verificaron en el navegador y con `curl`.

Decisiones tomadas con el usuario:

- En la Fase 0, las diferencias con el plan se anotan y se sigue. Solo se frena si algo bloquea.
- Los commits se firman con el email `noreply` de GitHub.
- La carpeta `spike/` queda en el repositorio y se excluye de la compilación en la Fase 1.
