# Plan de desarrollo: sitio de pronóstico y tormentas

Versión 1 · 22/12/2026 · Para desarrollar con Claude Code

## 1. Objetivo

Sitio web personal, publicable y sin publicidad, que muestre en un mapa:

- Lo observado: imágenes satelitales recientes de nubes y tormentas
- Lo pronosticado: campos de modelos numéricos, hora por hora, hasta el máximo horizonte disponible
- Los números: serie horaria de cualquier punto al hacer clic, con varios modelos lado a lado

Región inicial: Rosario y alrededores. El diseño no debe impedir extenderlo a toda Argentina.

Después de la versión 1, con los mismos datos: medir cuánto acierta cada modelo y armar un modelo propio que los combine (Fase 8).

## 2. Principios de diseño

1. **Integrar, no modelar.** No se generan pronósticos propios. Se muestran fuentes existentes. Vale para toda la versión 1. El modelo propio llega en la Fase 8, aparte y rotulado.
2. **Fiel a los datos.** Sin suavizados ni mezclas propias. Cada capa indica fuente, modelo, hora de corrida y hora de validez. La única mezcla propia es el modelo de la Fase 8, aparte y rotulado.
3. **Observado y pronosticado nunca se confunden.** La línea de tiempo marca el corte en "ahora".
4. **El horizonte se comunica.** A más horas, menos certeza, y la interfaz lo dice.
5. **Sin backend en la versión 1.** Sitio estático. El backend es una fase opcional posterior.
6. **Lo propio se rotula.** Todo cálculo propio se muestra como tal, al lado de las fuentes y nunca en su lugar.

## 3. Fuentes de datos

| Fuente | Uso | Acceso | Licencia y condiciones |
|---|---|---|---|
| Open-Meteo Forecast API | Números por punto, multi-modelo, horario | `api.open-meteo.com/v1/forecast`, sin key | Gratis no comercial: menos de 10.000 llamadas diarias, 5.000 por hora y 600 por minuto, por IP. Datos CC BY 4.0, con un enlace junto a los datos |
| Open-Meteo archivos espaciales `.om` | Capas de pronóstico en el mapa | Protocolo `om://` con la librería `@openmeteo/weather-map-layer` | Librería GPL-2.0, versión 0.3.4 fijada. Sus dependencias `@openmeteo/file-reader` y `@openmeteo/file-format-wasm` son GPL-2.0-only: el sitio compilado se distribuye bajo GPL v2 |
| NASA GIBS | Satélite observado GOES-East | WMTS, proyección Web Mercator, sin key | No nombra una licencia; pide un reconocimiento a NASA GIBS |
| OpenFreeMap | Mapa base | Estilo `tiles.openfreemap.org/styles/liberty`, sin key | Atribución «OpenFreeMap © OpenMapTiles Data from OpenStreetMap»; datos de OpenStreetMap bajo ODbL |

### Detalles verificados

**Open-Meteo capas espaciales**
- Metadatos de la última corrida: `https://openmeteo.s3.amazonaws.com/data_spatial/{modelo}/latest.json?variable=...`
- Archivo de una corrida puntual: `.../data_spatial/{modelo}/YYYY/MM/DD/HHMMZ/YYYY-MM-DDTHHMM.om?variable=...`
- `latest.json` trae `reference_time` y la lista `valid_times`. Eso alimenta la línea de tiempo y los metadatos de fidelidad. También trae `last_modified_time`, que sirve para saber si la corrida quedó vieja.
- `in-progress.json`, al lado de `latest.json`, dice qué corrida se está publicando. Sin corrida en curso, es igual a `latest.json` (ver `docs/spike.md`, punto 13).
- Probabilidad de precipitación: solo en los ensambles, `ecmwf_ifs025_ensemble` y `ncep_gefs05` (también `ncep_gefs025`), con pasos de 3 y 6 h y su propia corrida.
- Selección de hora: parámetro `time_step=valid_times_N`.
- Modelos útiles para Argentina, según la Fase 0:
  - En el mapa: `ecmwf_ifs`. GFS en dos dominios: `ncep_gfs013` para precipitación, nubosidad, temperatura y viento, y `ncep_gfs025` para CAPE y ráfagas. ICON no carga con la configuración de fábrica de la librería 0.3.4 (sus datos están en S3 como `dwd_icon_global_native`).
  - La capa se pide como archivo de una corrida fija (`.../{dominio}/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM.om`), para que el mapa y el encabezado muestren siempre la misma corrida.
  - La capa se dibuja con `interpolation=nearest`: cada celda con su propio valor, sin mezclar celdas vecinas. El valor por defecto de la librería, `linear`, suaviza (ver `docs/spike.md`, punto 11).
  - En la API por punto: `ecmwf_ifs`, GFS con el mismo dominio por variable que en el mapa (`ncep_gfs013` y `ncep_gfs025`) y `dwd_icon` (ICON global). Sin variantes «seamless», porque mezclan fuentes. Cada modelo se muestra hasta el `data_end_time` de su `meta.json`: después, la API sigue con una corrida anterior (ver `docs/spike.md`, punto 10).
- Variables disponibles: `precipitation`, `cloud_cover`, `cape`, `temperature_2m`, viento en componentes o velocidad y dirección.
- Soporta escalas de color propias, contornos y flechas de viento.
- **No usar** `data-spatial.open-meteo.com`: solo acepta peticiones desde localhost o dominios de Open-Meteo. Usar el bucket S3.
- Sin cabeceras de aislamiento de origen cruzado (COOP y COEP), el desplazamiento del mapa bloquea el hilo principal. El hosting tiene que permitir cabeceras propias.

**NASA GIBS**
- Capas GOES-East: `GOES-East_ABI_Band13_Clean_Infrared`, `GOES-East_ABI_GeoColor`, `GOES-East_ABI_Air_Mass`
- Resolución 2 km, paso de 10 minutos, historial móvil de 90 días
- Demora medida en la Fase 0: de 19 a 57 min según la capa. La última hora se lee de DescribeDomains, no de `GetCapabilities`
- Disponible en Web Mercator (EPSG:3857)

**Open-Meteo API por punto**
- Variables horarias a pedir: `precipitation`, `precipitation_probability`, `cape`, `wind_gusts_10m`, `wind_speed_10m`, `wind_direction_10m`, `temperature_2m`, `cloud_cover`, `weather_code`
- Varios modelos en una sola llamada con el parámetro `models`
- ECMWF se entrega interpolado a paso horario hasta 15 días

### Supuestos a confirmar en la Fase 0

Resultado en `docs/spike.md`. Los supuestos 1, 2, 3, 5 y 6 quedaron confirmados; el 2 se repitió desde Cloudflare Pages en la Fase 1. El 4 quedó confirmado para la API y refutado en parte para el mapa.

- Patrón exacto de URL de tiles de GIBS con hora subdiaria, y demora real respecto del tiempo real
- Que GIBS y el bucket S3 de Open-Meteo respondan con CORS desde un dominio propio
- Que las capas de GIBS se puedan cargar con COEP activado
- Nombres exactos de modelos en el parámetro `models` de la API por punto
- Si el límite de 10.000 llamadas se cuenta por IP del visitante o por sitio
- Mapa base libre y sin key (candidato: OpenFreeMap)

### Fuentes para la Fase 8

Verificadas el 22/12/2026, solo con lectura. Volver a verificarlas al empezar la Fase 8: las fuentes y sus archivos pueden cambiar.

**Pronósticos pasados**

| Fuente | Qué da | Desde cuándo |
|---|---|---|
| Open-Meteo, `previous-runs-api.open-meteo.com/v1/forecast` | Lo que cada modelo pronosticaba 1 a 7 días antes, hora por hora (`temperature_2m_previous_day3`, etc.). Con CORS | GFS e ICON: abril de 2024 o antes. `ecmwf_ifs` (9 km): 01/10/2025. `ecmwf_ifs025`: 04/02/2024 |
| Open-Meteo, `single-runs-api.open-meteo.com/v1/forecast?run=…` | Una corrida entera, con CAPE y ráfagas. `ecmwf_ifs` hasta 15 días, GFS hasta 16 e ICON hasta 181 h | `ecmwf_ifs`: corridas del 15/03/2024 en adelante; la del 15/01/2024 no está. GFS e ICON: solo corridas recientes. La del 15/12/2026 está; las de 06/2024 y 06/2025, no. No se midió por cuánto tiempo se guardan |
| WRF del SMN en AWS, bucket `smn-ar-wrf` | Corridas enteras de alta resolución, con CORS. Cada hora pesa de 24 a 30 MB | Carpetas desde 2022. Es la fuente que nombra la Fase 7: candidata de entrada para tormentas |

- La primera API también tiene datos en Rosario de GEM, JMA, ARPEGE (`meteofrance_seamless`), UKMO, CMA y AIFS. No tiene de BOM ni de KMA. Un ensamble puede tener unos 9 modelos, no 3.
- En la primera API, ECMWF no trae CAPE ni ráfagas, e ICON no llega al día 7. ECMWF y GFS no traen `precipitation_probability`, y la segunda API tampoco la trae para ECMWF.
- Costo medido con la cabecera `X-RateLimit-Cost`: en un punto, un año de una variable, con 7 horizontes y 3 modelos, cuenta como 55 llamadas. Estimado por proporción para 7 estaciones, 9 modelos y 5 variables desde 2024: unas 17.000 llamadas. Hay que repartirlas en dos o tres días, dentro de los límites de 10.000 por día y 5.000 por hora.
- La API por punto común (`/v1/forecast`) no sirve como archivo: mezcla corridas sin avisarlo (`docs/spike.md`, punto 10).

**Observaciones: lo que pasó de verdad**

| Variable | Fuente | Qué trae | Archivo | Reparos |
|---|---|---|---|---|
| Temperatura, humedad, presión, viento | SMN, `ssl.smn.gob.ar/dpd/descarga_opendata.php?file=observaciones/datohorario{AAAAMMDD}.txt` | Un dato por hora de 121 estaciones. En la región: Rosario, Sauce Viejo, Paraná, Venado Tuerto, Marcos Juárez, Junín y Gualeguaychú | Probado hasta 2018 | Hora oficial argentina, no UTC. La política del SMN dice CC BY 2.5 AR, pero la ficha del dataset no trae licencia: confirmar |
| Lluvia | Partes SYNOP, vía OGIMET (`ogimet.com/cgi-bin/getsynop`) | Lluvia acumulada cada 6 h. Probado en 7 estaciones de la región | Rosario probado en 04/2024 y 03/2025 | Espejo de terceros: revisar condiciones y límites |
| Lluvia y más estaciones | INA, `alerta.ina.gob.ar/a5` | La lista de estaciones se lee sin token. A menos de 150 km de Rosario, con observaciones: 38 meteorológicas (SMN, INTA, SISSA y otras) y 39 de la Red Hidrológica Nacional | **Sin verificar** | La consulta de series de Rosario Aero volvió vacía. Falta probar la bajada y leer las condiciones |
| Tormentas | Rayos del GLM de GOES-16 y GOES-19 en AWS (`noaa-goes16`, `noaa-goes19`, producto `GLM-L2-LCFA`) | Un archivo cada 20 s, sin key, con CORS | Probado en 2018, 2020 y 2024 (GOES-16), 2025 y 2026 (GOES-19) | 180 archivos por hora: hay que resumirlos por zona y por hora |
| Tormentas y ráfagas | Partes METAR, archivo del IEM (`mesonet.agron.iastate.edu`) | Rosario (SAAR) y Sauce Viejo (SAAV). En Rosario se informó tormenta 59 días en 2024, 76 en 2025 y 59 en 2026 | Probado hasta 2015 | Las ráfagas se informan solo cuando son fuertes. Temperatura en grados enteros |

**Qué se pierde si se espera hasta la Fase 8**

| Dato | ¿Se recupera después? | Para qué haría falta |
|---|---|---|
| Probabilidad de precipitación de las fuentes | No: no está en las dos APIs de archivo | Comparar la probabilidad propia con la que ya da la fuente |
| Corridas enteras de GFS, que dan más de 7 días | Solo las recientes: las que salen de la ventana que se guarda se pierden | Verificar a GFS en horizontes largos. ICON llega a 181 h, así que casi no pierde nada |
| Archivos de grilla de S3 | No: se borran a los 7 días | Solo si la etapa D entrenara con grillas pasadas, y no le hace falta |
| Tasa de lluvia por satélite de GOES-19 (`ABI-L2-RRQPEF`) | Lo pasado sigue en AWS, pero dejó de publicarse | Lluvia observada en grilla |
| Todo lo demás de estas tablas | Sí | |

Se decidió esperar. Para no perder las dos primeras filas haría falta un archivador mínimo antes de la Fase 8, con una llamada por día.

**Descartadas o sin verificar**

- Red de estaciones de la Bolsa de Comercio de Rosario (GEA, 36 estaciones): los datos por estación son para suscriptores.
- Tasa de lluvia por satélite de GOES-19: sin archivos desde algún día entre fines de octubre y el 06/12/2026. Afecta también a la Fase 7.
- NOAA ISD (`noaa-global-hourly-pds`): el año 2025 llega solo al 24/08 y 2026 no está.
- Meteostat: mezcla mediciones con valores de modelo. Solo serviría filtrando por origen.
- ERA5: es otro modelo, no una medición.
- Sin verificar: estaciones particulares (Weather Underground, Netatmo) y lluvia IMERG de NASA, que por lo que se sabe piden key o cuenta. INTA SIGA y radar, sin revisar.

## 4. Arquitectura

```
Navegador
 ├─ MapLibre GL JS
 │   ├─ mapa base vectorial
 │   ├─ capa satélite      ← tiles WMTS de NASA GIBS
 │   ├─ rayos              ← JSON del GLM en R2 (Fase 7)
 │   ├─ capas pronóstico   ← protocolo om:// sobre archivos .om en S3
 │   └─ capa WRF del SMN   ← protocolo wrf:// sobre la grilla copiada en R2 (Fase 7)
 ├─ línea de tiempo        ← valid_times de latest.json + pasos de 10 min de GIBS
 └─ panel numérico         ← Open-Meteo Forecast API por punto
Hosting estático con cabeceras COOP y COEP
```

**Stack**
- Vite + TypeScript, sin framework de UI
- MapLibre GL JS
- `@openmeteo/weather-map-layer`
- uPlot para los gráficos de series
- Vitest para lógica, Playwright para una prueba de humo
- Sin base de datos, sin cuentas, sin cookies, sin analítica de terceros

**Estructura de carpetas**

```
src/
  map/        inicialización del mapa y registro de capas
  layers/     una definición por capa: fuente, escala, leyenda, unidades
  timeline/   eje de tiempo unificado
  point/      consulta por punto, tabla y gráfico
  sources/    clientes de Open-Meteo y GIBS
  ui/         controles, leyendas, estados de error
docs/
  spike.md    resultados de la Fase 0
  estado.md   bitácora de avance por fase
```

**Fase 8: trabajo programado y almacenamiento**

El sitio sigue estático. La verificación y el modelo propio los calcula un trabajo programado fuera del sitio:

- GitHub Actions con `schedule`, en el repositorio público `tiempogl-trabajos`, el mismo de la Fase 7. `publicar.yml` se dispara con cualquier push: en este repositorio, los commits de datos desplegarían el sitio todos los días y cargarían el historial que se va a hacer público.
- Python, con pandas, pyarrow y scipy. Sin scikit-learn: los métodos de la etapa A son mínimos cuadrados no negativos y regresiones logísticas chicas, y scipy alcanza. El stack de arriba es el del sitio.
- Desde la etapa B, publica JSON chicos en el bucket R2 `tiempogl`, el de la Fase 7, que el sitio lee de `https://datos-tiempo.guillermoleale.com`. No hace falta un segundo proyecto de Pages. La URL vive en `src/sources/trabajos.ts`.
- La interfaz suma una tercera categoría: observado, pronóstico de una fuente y cálculo propio. Un cálculo propio lleva método, datos de entrada y período.

El almacenamiento es de archivos y pertenece al trabajo programado, no al sitio. No hay base de datos: las series solo se agregan y se leen en tanda.

| Nivel | Qué guarda | Dónde | Regla |
|---|---|---|---|
| Crudo | Lo bajado de cada fuente, tal como vino, comprimido con gzip, con la hora de bajada en los metadatos | Bucket R2 privado `tiempogl-crudo` | No se reescribe nunca. El archivador guarda un archivo por fuente y por día; la bajada del pasado, uno por modelo, estación y año |
| Pares | Pronóstico contra observación, alineados en UTC, en Parquet | Copia local de quien corre el estudio | Se regenera desde el crudo |
| Resultados | Errores, compuerta y, desde la etapa B, los JSON que lee el sitio | `resultados/` de `tiempogl-trabajos`; los JSON, en el bucket `tiempogl` | Se regeneran desde los pares |

- El archivador (`trabajos/archivo.py`, cada 6 h) guarda lo que después no se recupera: los rayos, las observaciones de los días cerrados, la corrida de 00 UTC de GFS y la probabilidad de lluvia de ECMWF que muestra el panel.
- Los rayos del GLM no se copian enteros: pesan más de 1 GB por día y NOAA los conserva. Se guardan las ventanas de 10 min ya publicadas, recortadas a los rayos a menos de 100 km de alguna estación.
- La clave de R2 del trabajo lee y escribe en `tiempogl` y en `tiempogl-crudo`. Va en los secretos de GitHub Actions, nunca en el código.
- Una sola clave del crudo se reescribe: el registro de llamadas a Open-Meteo de cada día (`control/open-meteo/AAAA-MM-DD.json.gz`), que mantiene el total por debajo de 9.000 por día.
- El crudo se guarda para rehacer el procesamiento sin volver a bajar, y por si una fuente retira su archivo.

## 5. Fases

Cada fase es una sesión de Claude Code, termina con un commit y con `docs/estado.md` actualizado.

### Fase 0: verificación de fuentes

Sin interfaz. Páginas HTML mínimas que prueban cada fuente desde el navegador.

- Cargar una capa GIBS de GOES-East sobre MapLibre con hora subdiaria
- Cargar una capa `om://` de precipitación de `ecmwf_ifs` centrada en Rosario
- Probar ambas con COOP y COEP activados
- Llamar a la API por punto con tres modelos
- Medir demora de GIBS: diferencia entre la hora actual y el último tile disponible
- Probar un mapa base libre

**Entregable:** `docs/spike.md` con qué funcionó, qué no y qué URLs quedaron confirmadas.

**Criterio de aceptación:** cada supuesto de la sección 3 queda marcado como confirmado o refutado.

**Decisión de salida:** si `om://` no funciona bien, se pasa al plan B de la sección 6 antes de seguir.

### Fase 1: esqueleto y despliegue

- Proyecto Vite + TypeScript, lint y pruebas configuradas
- Mapa centrado en Rosario (-32.95, -60.65), zoom regional
- Repositorio privado en GitHub con `LICENSE` GPL
- Proyecto en Cloudflare Pages conectado al repositorio, con despliegue automático en cada push. Se hizo con GitHub Actions y `wrangler pages deploy` (Direct Upload), con una API token limitada a Pages guardada como secreto del repositorio, en lugar de la integración de Git de Cloudflare
- Archivo `public/_headers` con COOP y COEP

**Criterio de aceptación:** el mapa vacío carga en la URL de Cloudflare Pages en menos de 3 segundos y la respuesta trae las cabeceras COOP y COEP.

### Fase 2: línea de tiempo y satélite

- Eje de tiempo único: de -2 h a "ahora" en pasos de 10 min, luego pasos horarios hacia adelante
- Marca visual del corte entre observado y pronosticado
- Capa satélite infrarrojo y GeoColor, con reproducción animada del tramo observado
- Indicador de la hora de la última imagen disponible

**Criterio de aceptación:** se puede reproducir la animación de las últimas 2 horas y la hora mostrada coincide con la del tile.

### Fase 3: capas de pronóstico

- Precipitación, nubosidad, CAPE, ráfagas, temperatura
- Selector de modelo, con ECMWF IFS por defecto
- Leyenda con unidades para cada capa
- Control de capas: una capa de campo a la vez, opacidad regulable
- Horizonte máximo tomado de `valid_times`, no fijado en el código

**Criterio de aceptación:** al mover la línea de tiempo hacia adelante, la capa cambia y el encabezado muestra modelo, corrida y hora de validez correctos.

### Fase 4: panel numérico

- Clic en el mapa: panel con la serie horaria del punto
- Tabla y gráfico, con los modelos lado a lado
- Panel fijo para Rosario
- Caché en memoria por punto y por corrida, para no repetir llamadas
- Los valores del panel y los de la capa deben coincidir para el mismo modelo, hora y corrida. La capa se lee en el centro de la celda que usa la API (ver `docs/spike.md`, punto 11). Si la API y el mapa están en corridas distintas, el panel avisa

**Criterio de aceptación:** una prueba automática compara el valor del panel con el de la API para un punto y hora dados.

### Fase 5: fidelidad y horizonte

- Atribución visible de cada fuente
- Aviso de confianza según horizonte: hasta 48 h, de 2 a 5 días, más de 5 días. Es una regla del sitio, con cortes fijos y sin cifras de acierto
- Más allá de 5 días, la precipitación se muestra como probabilidad:
  - En el mapa, la del ensamble del modelo elegido: ECMWF IFS 0,25° para ECMWF y GEFS 0,5° para GFS, cada uno con su corrida. Si el ensamble no tiene una hora del modelo, se avisa y no se muestra capa
  - En el panel, solo la de ECMWF, pedida a la API como `ecmwf_ifs`, con la corrida del `meta.json` de `ecmwf_ifs025_ensemble`. La API no da la de GFS sin mezclar modelos, y la de ICON no se pudo confirmar (ver `docs/spike.md`, punto 12)
- Estados claros para fuente caída, dato viejo o corrida en curso:
  - Caída: error o sin respuesta en 15 s. Si el mapa base no carga, se sigue con un fondo liso
  - Dato viejo: sin corrida nueva en más de 1,5 veces el intervalo entre corridas; en el satélite, la última imagen tiene más de 2 h
  - Corrida en curso: según `in-progress.json`, en el encabezado
- Página "Acerca de los datos" con fuentes, licencias y límites

**Criterio de aceptación:** con una fuente bloqueada a propósito, el sitio sigue funcionando y avisa qué falta.

### Fase 6: publicación

- Publicación en `tiempo.guillermoleale.com`, o en la ruta elegida
- Repositorio pasa a público, previa revisión del historial
- Enlace al código fuente en el pie del sitio
- Diseño usable en celular
- Revisión de licencias y de límites de uso
- Prueba de humo con Playwright en el flujo completo

**Criterio de aceptación:** en `https://tiempo.guillermoleale.com`, con COOP y COEP, la suite e2e completa pasa en escritorio y en celular, y en celular ningún panel tapa a otro. El repositorio es público y el pie del sitio enlaza al código.

### Fase 7 (opcional): backend liviano

Solo si la versión 1 queda corta. Un proceso periódico que genera capas extra:

- Descargas eléctricas del GLM de GOES-19
- Tasa de lluvia estimada por satélite
- Pronóstico WRF de alta resolución del SMN, publicado como dato abierto en AWS

Hecha el 23/12/2026, sin la tasa de lluvia: `ABI-L2-RRQPEF` de GOES-19 no publica desde el 02/11/2026 (ver `docs/spike.md`, punto 15).

- El sitio sigue estático. Un trabajo programado en el repositorio público `tiempogl-trabajos` (Python, GPL) corre en GitHub Actions y publica archivos en el bucket R2 `tiempogl`, servido con CORS en `datos-tiempo.guillermoleale.com`. La dirección vive en `src/sources/trabajos.ts`. La clave de R2 va en los secretos de GitHub de ese repositorio.
- Rayos: cada 10 min, una ventana de 10 min de rayos del GLM por paso observado, tal como los da NOAA.
- WRF: lluvia horaria y temperatura a 2 m de cada corrida, en la grilla original del SMN. El navegador arma los tiles, celda por celda, con la escala de Open-Meteo. Las demás variables no están en el WRF y el panel por punto no lo incluye.
- R2 borra lo viejo: los rayos al día y el WRF a los 3 días.

**Criterio de aceptación:** los rayos se ven en el lado observado con su fuente y su ventana, avisan si están viejos, y una prueba recuenta una ventana publicada desde los archivos del GLM. El WRF se elige en el selector del mapa y muestra lluvia y temperatura hora por hora, con corrida y validez; una prueba compara celdas publicadas contra el NetCDF original del SMN. La suite e2e completa pasa en escritorio y en celular.

### Fase 8 (después de publicar): verificación y modelo propio

Empieza con la versión 1 publicada (Fase 6). No depende de la Fase 7. Antes no se adelanta trabajo.

**Objetivo:** medir cuánto acierta cada modelo contra lo observado y, donde se pueda, armar un modelo propio que combine los modelos de las fuentes. Variables: temperatura, lluvia, tormentas, viento y ráfagas. Fuentes y arquitectura en las secciones 3 y 4.

**Dos reglas de diseño**

1. **Se entrena con todos los casos, no solo con los aciertos.** Un modelo que aprende solo de los casos en que predicho y real coincidieron nunca ve los errores: uno que acierta cuando no llueve y falla cuando llueve parecería perfecto. Los pesos salen de todos los casos, y el modelo que viene acertando más recibe más peso.
2. **Reajustar no es mejorar sin fin.** El reajuste mantiene al modelo al día con la estación del año y con los cambios de versión de las fuentes. La mejora se agota con unos meses de datos, y el techo lo ponen los modelos de entrada.

**Etapas.** Cada una sirve sola.

**Etapa A. Estudio con datos pasados.** Fuera del sitio.
- Bajar pares de pronóstico y observación de las estaciones de la región desde 2024.
- Medir error medio absoluto y sesgo por modelo, variable, horizonte (1 a 7 días) y hora del día.
- Probar métodos de simple a complejo: mejor modelo solo, promedio simple, promedio con sesgo corregido, pesos según el error reciente y regresión con pesos no negativos.
- Validar siempre hacia adelante: entrenar con el pasado y probar con el mes siguiente. Nunca partir los datos al azar.
- **Compuerta:** un método pasa a la etapa C solo en las variables y horizontes donde le gana al mejor modelo solo en todos los tramos de prueba. Si dos métodos empatan, queda el más simple.

**Criterio de aceptación:** un informe dice, por variable y horizonte, si algún método pasa la compuerta y por cuánto.

**Etapa B. Verificación en el sitio.** No genera pronósticos.
- En el panel de Rosario: el error reciente de cada modelo por horizonte, a 30 y a 90 días, con estación, período y cantidad de casos.
- Da números medidos al aviso de confianza de la Fase 5, que usa cortes fijos (48 h y 5 días).

**Criterio de aceptación:** una prueba automática recalcula un valor del panel desde los datos crudos.

**Etapa C. Modelo propio por punto.**
- Un modelo más en el panel, al lado de los de las fuentes. Nunca los reemplaza ni es la opción por defecto.
- Rótulo «Modelo propio (experimental)», con modelos de entrada y pesos, período de entrenamiento, fecha del último ajuste y resultado contra el mejor modelo.
- El trabajo programado publica la serie ya calculada, no solo los pesos. Cada fila lleva el horizonte y la corrida de cada modelo de entrada. Si el navegador aplicara los pesos a la API por punto común, mezclaría corridas sin saberlo.
- Reajuste semanal. Si en una variable deja de pasar la compuerta, deja de mostrarse en esa variable.

**Criterio de aceptación:** una prueba comprueba que el modelo propio no aparece donde no pasó la compuerta.

**Etapa D (opcional). Capa propia en el mapa.**
- Solo si la etapa C mostró mejora. La librería de capas dibuja un archivo por capa y no combina modelos: hay que generar tiles propios, con el mismo molde que la Fase 7.
- Camino previsto: aplicar a la grilla del día las correcciones ajustadas en las estaciones. Así no hacen falta grillas pasadas, que S3 borra a los 7 días.
- Se planifica aparte.

**Qué producto y qué esperar por variable**

| Variable | Producto propio | Qué esperar |
|---|---|---|
| Temperatura | Valor corregido y combinado | La mejora más probable: corregir el sesgo de cada modelo contra la estación |
| Viento | Valor corregido y combinado | Mejora moderada |
| Ráfagas | Probabilidad de ráfaga fuerte | Pocos datos: solo se informan las fuertes |
| Lluvia | Probabilidad de 1 mm o más en 6 h, no milímetros | Difícil. Promediar modelos aplana los picos. Una tormenta a 5 km del pluviómetro no queda registrada |
| Tormentas | Probabilidad de tormenta a menos de cierta distancia en 6 h | Lo más difícil: unos 60 a 75 días con tormenta por año en Rosario |

CAPE no se verifica, porque no hay medición. Entra como dato de entrada para predecir tormentas.

### Cambio aparte: animación del pronóstico con datos por zona

No es una fase: va aparte, como la precarga de las horas siguientes del 22/12/2026. No depende de la Fase 8 ni se mezcla con su etapa A. Empieza con un plan aprobado y termina con su commit y con `docs/estado.md` actualizado.

**Objetivo:** que el botón de reproducir anime también el pronóstico, no solo lo observado, sin bajar decenas de MB.

**Punto de partida**

- Hoy el botón dice «Reproducir lo observado» y anima solo ese tramo. La precarga baja solo las 6 horas siguientes a la hora elegida.
- El pronóstico no viaja como imagen: el navegador arma los tiles desde los datos. ECMWF y GFS llegan en archivos `.om`. El WRF llega como la grilla del SMN y se pinta con el protocolo `wrf://`.
- El peso está en el área que baja cada hora. El archivo del WRF trae toda la grilla del SMN (999 × 1249 celdas), aunque se mire solo Rosario. Medido: la temperatura pesa 1,2 MB por hora. Por cuenta, animar 72 h serían unos 86 MB.
- Ya medido para los `.om` (`docs/spike.md`, punto 14): la librería pide cada archivo en bloques de 64 KiB, pero la capa no recorta por vista y baja la grilla entera. Una hora pesa de 0,75 MiB (precipitación de GFS) a 4,00 MiB (nubosidad de ECMWF). Por cuenta, 72 h de temperatura de ECMWF serían unos 270 MiB.

**Paso 1. Animación de las próximas 6 horas**

No necesita los datos por zona: usa solo lo que ya baja la precarga. Empieza después de cerrar la etapa C de la Fase 8 y no se mezcla con ella. Empieza con un plan aprobado y termina con su propio commit, «Animación de las próximas 6 horas de pronóstico». El diff se muestra antes de subirlo a main.

Por qué alcanza con 6 horas: la precarga ya baja las 6 horas siguientes a la elegida, y `e2e/precarga.spec.ts` comprueba que al avanzar no se vuelve a pedir el archivo. El caso más pesado es la temperatura del WRF, con unos 7 MB.

Qué hace:

- **Botón.** En una hora de pronóstico, dice «Reproducir las próximas 6 h». En lo observado sigue diciendo «Reproducir lo observado» y anima como hoy. Desde una hora de pronóstico, ▶ ya no salta a la animación de lo observado.
- **Cuadros.** Son las horas que elige la precarga para la hora elegida (`horasParaPrecargar` con `HORAS_PRECARGA`), fijadas al apretar ▶: 6 con paso de 1 h, 2 con paso de 3 h y 1 con paso de 6 h. Así respetan el final de la corrida, el corte de 5 días de la lluvia y las horas sin archivo del ensamble. Son todas horas de pronóstico: la animación no cruza «ahora».
- **Cambio de cuadro.** El cuadro siguiente se carga oculto. La barra, el encabezado y la capa cambian juntos cuando terminó de cargar. Cada cuadro queda a la vista al menos 700 ms, como en lo observado. No se saltea ninguno.
- **Precarga anclada.** Mientras se reproduce, la tanda de la hora elegida no se corta ni se reinicia. Hoy cada cambio de hora la reinicia: el primer cuadro pediría la hora 7, y los archivos cortados se vuelven a pedir casi enteros. Cada cuadro espera a que la precarga termine su archivo y lo lee del caché.
- **Fallas.** Si falla la precarga de un cuadro o la capa da error, la animación se pausa y el encabezado lo avisa. El cuadro no se saltea ni se vuelve a pedir.
- **Pausa.** Pausan ‹ ›, el deslizador, un cambio de modelo, de variable o de satélite, una corrida nueva, o que la hora elegida salga del eje. La opacidad no pausa. El refresco de cada minuto no toca la capa mientras los cuadros sigan valiendo.
- **Encabezado.** El de cada cuadro es el de hoy: fuente, modelo, corrida, validez y aviso de confianza de esa hora, con la etiqueta «Pronóstico». Todo sale de la URL de la capa que se ve.
- **Parpadeo.** La capa nueva entra con la transición de opacidad de 300 ms de MapLibre, y por un instante se ve el mapa base (anotado en «Para después» de la precarga, en `docs/estado.md`). En la animación pasaría en cada cuadro. Se confirma en Chrome y, si se ve, esa transición pasa a 0 en `src/map/pronostico.ts`. Eso también cambia el paso a paso a mano.

Decidido el 24/12/2026:

1. **Vuelta.** No incluye la hora elegida: ▶ en H muestra de H+1 a H+6 y vuelve a H+1.
2. **Menos de 2 cuadros:** con paso de 6 h, al final de la corrida o en el corte de 5 días. El botón queda deshabilitado, con el rótulo «No hay horas para animar en las próximas 6 h». El paso de 6 h aparece solo en las corridas de 00 y 12 UTC de ECMWF, después de las 144 h. Las de 06 y 18 UTC terminan a las 144 h con paso de 3 h (metadatos de las corridas del 24/12/2026).
3. **Al pausar.** Queda el cuadro que se ve, como en lo observado, y desde ahí vuelve la precarga normal.

Archivos: `src/map/animacion.ts`, nuevo y sin DOM, recibe de afuera la espera de archivos, la capa y el reloj, para probarlo con Vitest. `src/map/precarga.ts` suma `esperar(archivo)`, que avisa cuándo terminó o falló un archivo de la tanda. También cambian `src/app.ts` y `src/timeline/control.ts`. No hay constantes nuevas.

Pruebas:

- Vitest: los cuadros con paso de 1, 3 y 6 h, el cambio de paso a las 90 h, el final de la corrida, el corte de 5 días y el botón deshabilitado. También la animación: espera el archivo y la capa, respeta los 700 ms, vuelve a empezar, se pausa ante una falla y no pide nada fuera de los cuadros.
- `e2e/animacion-pronostico.spec.ts`, con el WRF de prueba (`servirWrf`) y con la precipitación real de ECMWF. Registra cada cuadro cuando cambia `data-capa-om`, como `e2e/linea-de-tiempo.spec.ts`.
- `e2e/precarga.spec.ts` y `e2e/pronostico.spec.ts` vuelven a lo observado con «Reproducir lo observado» desde una hora de pronóstico. Pasan a volver con el deslizador.

**Criterio de aceptación del paso 1:**

1. Una prueba e2e, en escritorio y en celular, reproduce en una hora de pronóstico y comprueba tres cosas:
   - Se recorren las 6 horas, en orden y sin huecos, durante 2 vueltas.
   - El encabezado de cada cuadro coincide con la validez de la capa y con la hora de la barra.
   - Ningún archivo se pide dos veces ni fuera de la ventana de la precarga. Todo lo pedido cae entre H y H+6, ningún rango de un `.om` se pide dos veces y la segunda vuelta no pide nada.

   Además, en la última hora de la corrida el botón queda deshabilitado.
2. Pasan la suite e2e completa, lint, test y build.
3. Revisión en Chrome, local y en producción, en escritorio (1280×800) y en un marco de 390×844, con ECMWF, GFS y WRF:
   - Una vuelta con paso de 1 h y otra con paso de 3 h.
   - El botón deshabilitado.
   - La nubosidad de ECMWF, la capa más pesada: 7 horas ocupan unos 450 de los 512 bloques del caché. La segunda vuelta no pide nada.

Cierre: `docs/estado.md` actualizado y el commit del paso. La revisión en producción se hace después del despliegue y va en un commit aparte a `docs/estado.md`.

**Qué incluye, después del paso 1**

1. **WRF por bloques.** El trabajo programado de `tiempogl-trabajos` publica cada hora partida en bloques de celdas, por ejemplo de 64 × 64. El navegador baja solo los bloques que tocan la pantalla. Los valores son los mismos del SMN, solo recortados: el trabajo sigue sin corregir ni promediar. La dirección de los bloques vive en `src/sources/trabajos.ts`, como la de hoy.
   - Estimado, sin medir, para una vista regional: unos 35 KB por hora en temperatura y unos 2,5 MB para 72 h. Hay que medirlo.
   - Escrituras en R2: con bloques de 64 × 64, la grilla queda en 16 × 20 = 320 bloques. Como archivos sueltos serían 46.080 por corrida (320 bloques, 2 variables, 72 horas) y unos 5,5 millones por mes con 4 corridas por día. El plan gratis de R2 da 1 millón de escrituras por mes (`docs/spike.md`, punto 15). A resolver en el plan del cambio: bloques más grandes, o un archivo por hora con los bloques comprimidos por separado y un índice, leído por rangos.
2. **Zoom alejado.** A definir: qué pasa cuando la vista abarca casi todo el país. Si se baja una celda de cada tantas, se toma tal cual, sin promediar: promediar sería suavizar, y CLAUDE.md lo prohíbe. Hoy cada píxel del tile ya toma una sola celda, la que contiene su centro. Definir también qué muestran en ese caso el valor del panel y el contorno de la celda: hoy leen la celda del mapa.
3. **ECMWF y GFS (`.om`).** Falta confirmarlo en una vista regional: cuánto baja la librería por hora y si lee solo los rangos de la zona que se ve. Decidir según lo medido si hace falta algo más.
4. **Animación de más horas.** El paso 1 anima las 6 horas de la precarga. Con los datos por zona, decidir cuántas horas anima y si precarga antes de arrancar. Cada cuadro muestra modelo, corrida y validez, como hoy.
   - Las horas salen del eje, que se lee de los metadatos de cada fuente.
   - Si la animación cruza «ahora», el corte entre observado y pronosticado se sigue viendo.
   - El caché de los `.om` es de 32 MiB (`docs/spike.md`, punto 14): también acota cuántas horas pueden quedar bajadas.

**Descartado:** pedir a la API por punto una grilla de puntos (el plan B de la sección 6). Cada coordenada cuenta para el límite diario, la API mezcla corridas sin avisar (`docs/spike.md`, punto 10) y tiene menos resolución.

**Criterio de aceptación de los pasos con datos por zona:**

1. Una prueba compara los bloques publicados contra la grilla original, celda por celda, en cada nivel que se publique. Va en `tiempogl-trabajos`, como `tests/test_wrf_publicado.py`.
2. Animar 72 h de temperatura del WRF en una vista regional baja menos de un tope medido y anotado.
3. La suite e2e pasa en escritorio y en celular.

## 6. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| `weather-map-layer` está en 0.x (0.3.4) y puede cambiar | Capas de pronóstico rotas tras una actualización | Fijar versión exacta. Aislar su uso en `src/layers/` |
| La librería es GPL-2.0 | Publicar el sitio obliga a licenciar el código de forma compatible | Resuelto: el sitio se publica bajo GPL y el repositorio se abre en el release |
| COEP bloquea recursos externos sin cabeceras adecuadas | Satélite o mapa base no cargan | Se prueba en la Fase 0 |
| GIBS llega con demora | La imagen "actual" puede tener decenas de minutos | Mostrar siempre la hora real de la imagen. Fase 7 si hace falta más |
| Open-Meteo gratis es solo no comercial | Limita monetizar a futuro | Sitio sin publicidad. Plan pago o instancia propia si cambia el uso |
| Sin radar ni rayos en la versión 1 | Menos detalle en tormentas en curso | Fase 7: rayos del GLM sumados el 23/12/2026 |
| GitHub desactiva los trabajos programados de un repositorio sin actividad durante 60 días | Rayos y WRF dejan de actualizarse | El sitio avisa cuando están viejos. Se reactivan desde la pestaña Actions de `tiempogl-trabajos` |
| Fase 8: la lluvia observada es floja, un pluviómetro por estación cada 6 h | El modelo propio de lluvia aprende de pocos datos y puede no mejorar nada | Tratarla como probabilidad. Sumar estaciones del INA si se confirma el acceso. La compuerta de la etapa A decide |
| Fase 8: pocos casos de tormenta, de 60 a 75 días por año en Rosario | Probabilidades poco confiables | Sumar rayos del GLM y varias estaciones. La compuerta decide |
| Fase 8: los modelos de las fuentes cambian de versión | Los pesos ajustados dejan de valer | Reajuste semanal, validación hacia adelante y retiro automático si no pasa la compuerta |
| Fase 8: condiciones del INA sin confirmar (las de SMN y OGIMET se confirmaron el 23/12/2026) | No poder publicar lo calculado con datos del INA | Confirmarlas antes de sumar el INA |
| Fase 8: Open-Meteo retira o recorta sus archivos de pronósticos pasados | Se pierde la base del estudio | Guardar el crudo propio desde el primer día de la Fase 8 |
| Animación del pronóstico: bloques del WRF publicados como archivos sueltos | Unos 5,5 millones de escrituras por mes en R2, más que el millón del plan gratis | Bloques más grandes, o un archivo por hora con índice, leído por rangos. Se decide en el plan del cambio |

**Plan B para las capas de pronóstico:** pedir a la API por punto una grilla regular sobre la región (la API acepta varias coordenadas por llamada) y dibujarla en el navegador como capa interpolada. Menos resolución, sin dependencia GPL.

## 7. Decisiones

### Tomadas

- **Licencia:** el código del sitio se publica bajo GPL. Se agrega el archivo `LICENSE` desde la Fase 1.
- **Hosting:** Cloudflare Pages, plan gratuito, conectado al repositorio de GitHub. Las cabeceras COOP y COEP van en un archivo `public/_headers`.
- **Repositorio:** privado en GitHub hasta el release. Pasó a público en la Fase 6, el 22/12/2026, después de revisar el historial.

### Consecuencias

- Hasta el release, la URL de prueba no se difunde. Si hace falta mostrarla a alguien, se protege con Cloudflare Access.
- El paso a público incluye revisar el historial de commits para que no haya secretos ni datos personales.
- El pie del sitio enlaza al repositorio a partir del release.

- **Dominio:** subdominio `tiempo.guillermoleale.com`, apuntado a Cloudflare Pages con un registro CNAME. Decidido en la Fase 6: guillermoleale.com lo sirve GitHub Pages, y una ruta habría necesitado un Worker delante para reenviarla y sumar COOP y COEP.
- **Nombre visible:** «Mapa del tiempo». Decidido en la Fase 6.
- **Modelo por defecto:** ECMWF IFS (`ecmwf_ifs`). GFS queda como alternativa en el selector del mapa, con un dominio por variable (`ncep_gfs013` o `ncep_gfs025`). ICON queda fuera del mapa porque la librería 0.3.4 no lee sus archivos de S3; sigue en la comparación del panel numérico.
- **Modelo propio:** primero la versión 1 según este plan, sin modelar. Después, con los mismos datos, verificación y modelo propio (Fase 8). Variables: temperatura, lluvia, tormentas, viento y ráfagas. Lo observado sale de varias fuentes, no solo de Rosario Aero. Decidido el 22/12/2026: se anota y se sigue con la Fase 4, sin juntar datos antes.
- **Licencias de las fuentes de la Fase 8**, revisadas el 23/12/2026 (`docs/spike.md`, punto 16): el SMN licencia todos sus contenidos bajo CC BY 2.5 AR, según sus términos y condiciones; los partes SYNOP de OGIMET son del servicio de cada país, acá el SMN. Se pueden publicar resultados calculados con esos datos, citando las fuentes.

### Consecuencias del dominio

- El DNS de guillermoleale.com ya está en Cloudflare (registrador GoDaddy). El subdominio se agrega como dominio personalizado desde el proyecto de Pages y Cloudflare crea el registro solo, siempre que el proyecto esté en la misma cuenta que la zona.
- El subdominio no toca el sitio actual de guillermoleale.com ni su hosting.
- Si se prefiere una ruta (`guillermoleale.com/tiempo`), hace falta que el sitio principal reenvíe esa ruta al proyecto, que las cabeceras COOP y COEP se apliquen ahí y que Vite se compile con `base: '/tiempo/'`. Para no cerrar esa puerta, el código usa siempre rutas relativas a `import.meta.env.BASE_URL`.

### Abiertas

1. **Condiciones de uso del INA.** Sin verificar. La etapa A de la Fase 8 no usó el INA. Se confirman si una etapa siguiente lo suma.

## 8. Cómo trabajarlo con Claude Code

- Copiar `PLAN.md` y `CLAUDE.md` a la raíz del repositorio vacío.
- Una fase por sesión. Empezar cada una en modo plan y aprobar el plan antes de que escriba código.
- No avanzar de fase sin cumplir el criterio de aceptación.
- Al cerrar cada fase: commit, actualización de `docs/estado.md` y, si algo del plan cambió, corrección de este archivo.

**Primer mensaje sugerido**

> Leé PLAN.md y CLAUDE.md. Ejecutá solo la Fase 0. Antes de escribir código, mostrame el plan de las pruebas que vas a hacer. Al terminar, escribí docs/spike.md y decime qué supuestos quedaron refutados.
