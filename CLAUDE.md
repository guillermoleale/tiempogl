# CLAUDE.md

Sitio web estático de pronóstico del tiempo y seguimiento de tormentas. El plan completo está en `PLAN.md`. Leelo antes de cualquier tarea.

## Reglas del proyecto

- Trabajar una fase de `PLAN.md` por vez. No adelantar trabajo de fases siguientes.
- Empezar cada fase proponiendo un plan y esperar aprobación.
- No se generan ni se corrigen pronósticos. Solo se muestran datos de las fuentes. Hay dos excepciones, cada una en su fase de `PLAN.md`: el modelo propio de la Fase 8 y el pronóstico inmediato de la Fase 9. No se adelantan y van aparte.
- No suavizar, promediar ni mezclar fuentes sin que esté pedido en el plan.
- Toda capa y todo número mostrado lleva fuente, modelo, hora de corrida y hora de validez.
- Observado, pronosticado por las fuentes y calculado por el sitio se distinguen siempre en la interfaz.
- Desde la Fase 8, un cálculo propio se rotula como tal, se muestra al lado de las fuentes y nunca en su lugar, y lleva método, datos de entrada y período. En el pronóstico inmediato de la Fase 9, la hora de las observaciones de entrada ocupa el lugar de la hora de corrida, y no se muestra si esas observaciones pasan el límite de antigüedad de `PLAN.md`.
- El sitio no tiene backend, base de datos, cookies, analítica de terceros ni publicidad. Desde la Fase 7, un trabajo programado aparte, en el repositorio público `tiempogl-trabajos`, publica archivos estáticos que el sitio lee. Ese trabajo copia o recorta datos de las fuentes. No genera ni corrige pronósticos, salvo las dos excepciones de arriba.
- Sin API keys en el código. Las fuentes de la versión 1 no las requieren. La clave de R2 del trabajo programado va en los secretos de GitHub de `tiempogl-trabajos`, nunca en el código.

## Stack

- Vite + TypeScript estricto, sin framework de UI
- MapLibre GL JS
- `@openmeteo/weather-map-layer` con versión fijada, usado solo dentro de `src/layers/`
- uPlot para gráficos
- Vitest y Playwright

## Hosting y licencia

- Cloudflare Pages, plan gratuito, despliegue automático desde GitHub.
- Cabeceras COOP y COEP en `public/_headers`. No quitarlas: la librería de capas las necesita.
- Código bajo GPL. No sumar dependencias con licencias incompatibles con GPL.
- Destino final: `tiempo.guillermoleale.com` o una ruta dentro de guillermoleale.com. Usar siempre `import.meta.env.BASE_URL`, nunca rutas absolutas desde la raíz.
- Modelo por defecto: ECMWF IFS (`ecmwf_ifs`). El nombre del modelo va en un único archivo de configuración.
- Repositorio privado hasta el release. No subir secretos ni datos personales: el historial se va a hacer público.

## Convenciones

- Horas internas siempre en UTC. Se convierten a America/Argentina/Cordoba solo al mostrar.
- Unidades: °C, mm, km/h, J/kg para CAPE.
- Textos de la interfaz en español rioplatense.
- Cada capa se define en un archivo propio con fuente, escala de color, leyenda y unidades.
- Ninguna URL de fuente de datos fuera de `src/sources/`.
- Horizontes y listas de horas se leen de los metadatos de la fuente, no se fijan en el código.

## Fuentes

- Números por punto: `https://api.open-meteo.com/v1/forecast`
- Capas de pronóstico: `https://openmeteo.s3.amazonaws.com/data_spatial/{modelo}/latest.json`
- No usar `data-spatial.open-meteo.com`, rechaza dominios ajenos.
- Satélite: NASA GIBS, capas `GOES-East_ABI_*`, proyección EPSG:3857
- Archivos del trabajo programado (rayos del GLM y WRF del SMN): `https://datos-tiempo.guillermoleale.com`, bucket R2 `tiempogl`. En el sitio, esa dirección vive solo en `src/sources/trabajos.ts`.

Cuidar los límites: caché por punto y por corrida, sin sondeos más frecuentes que el paso de actualización de cada fuente.

## Verificación

- `npm run lint`, `npm run test` y `npm run build` tienen que pasar antes de cada commit.
- Probar en el navegador lo que se toca. Un cambio de capa se verifica mirando el mapa, no solo compilando.
- Si una fuente responde distinto a lo que dice `PLAN.md`, frenar, anotarlo en `docs/spike.md` y avisar.

## Cierre de cada fase

1. Criterio de aceptación de la fase cumplido
2. `docs/estado.md` actualizado
3. Commit con el número de fase en el mensaje
