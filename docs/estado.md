# Estado del proyecto

Bitácora de avance por fase. La más reciente va arriba.

## Fase 2: línea de tiempo y satélite · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** la animación de las últimas 2 horas se reproduce y en cada cuadro la hora mostrada es la del tile.

- Prueba de Playwright `e2e/linea-de-tiempo.spec.ts`, una vez con infrarrojo y otra con GeoColor. Reproduce una vuelta completa y, en cada cuadro, compara cuatro datos: la hora en la URL del tile visible, la hora del paso elegido, el texto del encabezado y el de la barra. La hora de Argentina la calcula la prueba por su cuenta (UTC−3). También exige que GIBS haya respondido 200 a algún tile de ese producto y esa hora.
- Esa prueba lee lo que la app registra como tile visible; no mira la imagen del mapa. Que en cada hora quede encendida la capa con la URL de esa hora, y ninguna otra, lo prueba `src/map/satelite.test.ts` con un mapa falso. También cubre el corrimiento de la ventana y el cambio de capa. Si se invierte la condición de opacidad, fallan 5 de sus 6 casos.
- En local: infrarrojo con 11 cuadros (17:20 a 19:00 UTC) y GeoColor con 9 (17:20 a 18:40 UTC).
- Contra `https://tiempogl.pages.dev`, desplegado el commit `fd99a40`: infrarrojo con 11 cuadros y GeoColor con 9. Carga del mapa: 865 ms. Antes, con el commit `7594d55`, la prueba del infrarrojo había pasado dos veces, con 11 y 10 cuadros.
- Revisado en Chrome: infrarrojo y GeoColor, leyenda, animación, un paso de pronóstico y el indicador de la última imagen.

Qué se hizo:

- `src/sources/gibs.ts`: horas publicadas por DescribeDomains, URL de tile con hora explícita y escala de colores del infrarrojo, leída del colormap de GIBS.
- `src/sources/openmeteo.ts`: hora de corrida y horas de validez desde `latest.json` de ECMWF IFS. Ninguna hora del pronóstico está fijada en el código.
- `src/timeline/`: eje único. Lo observado va de −2 h a ahora cada 10 min. Lo pronosticado son las horas de validez posteriores a ahora, con el paso que traiga la corrida. Barra con pasos, reproducción del tramo observado y marca de «ahora».
- `src/layers/satelite-infrarrojo.ts` y `src/layers/satelite-geocolor.ts`: una capa por archivo, con fuente, producto, opacidad, escala y unidades.
- `src/map/satelite.ts`: una fuente raster por hora con imagen. Solo la elegida es visible, así la animación no espera tiles.
- Encabezado: «Observado» o «Pronóstico» siempre a la vista. En lo observado, la hora sale de la URL del tile visible. En el pronóstico se muestran modelo, corrida y hora de validez, y la aclaración de que todavía no hay capa de pronóstico en el mapa.
- Consultas: GIBS cada 10 min y `latest.json` cada 60 min, solo con la pestaña visible.
- Playwright corre de a una prueba por vez (`workers: 1`). En paralelo, la prueba de carga midió 4001 ms porque competía con el navegador de la otra prueba; sola, 646 a 991 ms.

Hallazgo de la fuente, anotado en `docs/spike.md`: una hora de GIBS que no es la última también puede tener tiles faltantes (GeoColor de 18:30). En el mapa, esa zona se ve sin imagen.

Para después:

- Avisar en el encabezado cuando faltan tiles en la imagen visible. Hoy la zona se ve vacía, sin aviso.
- El tramo observado ocupa cerca del 10 % del ancho de la barra, porque cada paso tiene el mismo ancho y el pronóstico tiene más de 100.
- Cada cambio entre infrarrojo y GeoColor vuelve a pedir DescribeDomains y descarta las horas de la otra capa. Alternar rápido consulta GIBS más seguido que cada 10 min.

## Fase 1: esqueleto y despliegue · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** el mapa vacío carga en `https://tiempogl.pages.dev` en menos de 3 s y la respuesta trae COOP y COEP.

- Cabeceras verificadas con `curl`: `Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy: require-corp`, también en el worker de MapLibre.
- Prueba de Playwright contra el sitio publicado, con perfil nuevo y sin caché. Sin ventana: 2825, 826, 846 y 881 ms. Con la ventana de Chrome visible: 2135 y 1640 ms.
- En el Chrome de uso diario, al recargar con la pestaña visible: 1,6 a 2,0 s. Las dos primeras cargas, en pestañas abiertas por la extensión de Chrome, tardaron 6,1 y 9,8 s. Por las corridas con ventana visible, se atribuye a que la pestaña no estaba en primer plano; no se pudo observar directamente.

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
- Publicar con una API token y GitHub Actions en lugar de la integración de Git de Cloudflare. Según la documentación de Cloudflare, un proyecto de Direct Upload no se puede pasar después a la integración de Git: habría que crear otro proyecto.
- La token tiene «Cloudflare Pages: Edit» en toda la cuenta: también alcanza a los otros proyectos de Pages de la cuenta. No vence; se revoca desde Cloudflare → API Tokens.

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
- **Supuesto 2:** confirmado con un origen y un `Referer` neutros. Se repitió desde Cloudflare Pages en la Fase 1.

Verificación: en la Fase 0 todavía no hay proyecto Vite, así que no existen `npm run lint`, `npm run test` ni `npm run build`. Las pruebas se verificaron en el navegador y con `curl`.

Decisiones tomadas con el usuario:

- En la Fase 0, las diferencias con el plan se anotan y se sigue. Solo se frena si algo bloquea.
- Los commits se firman con el email `noreply` de GitHub.
- La carpeta `spike/` queda en el repositorio y se excluye de la compilación en la Fase 1.
