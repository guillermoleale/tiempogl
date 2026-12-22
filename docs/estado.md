# Estado del proyecto

Bitácora de avance por fase. La más reciente va arriba.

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

Pendiente para la Fase 1, según `docs/spike.md`:

- Elegir la versión de la GPL del sitio.
- Usar `require-corp` en `public/_headers`.
- Repetir la prueba de CORS desde la URL de Cloudflare Pages.
