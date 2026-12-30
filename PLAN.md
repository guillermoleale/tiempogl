# Plan de desarrollo: sitio de pronóstico y tormentas

Versión 1 · 22/12/2026 · Para desarrollar con Claude Code

## 1. Objetivo

Sitio web personal, publicable y sin publicidad, que muestre en un mapa:

- Lo observado: imágenes satelitales recientes de nubes y tormentas
- Lo pronosticado: campos de modelos numéricos, hora por hora, hasta el máximo horizonte disponible
- Los números: serie horaria de cualquier punto al hacer clic, con varios modelos lado a lado

Región inicial: Rosario y alrededores. El diseño no debe impedir extenderlo a toda Argentina.

Después de la versión 1, con los mismos datos: medir cuánto acierta cada modelo y armar un modelo propio que los combine (Fase 8).

Después de la Fase 8: un pronóstico inmediato de las próximas horas, calculado desde las observaciones recientes (Fase 9).

## 2. Principios de diseño

1. **Integrar, no modelar.** No se generan pronósticos propios. Se muestran fuentes existentes. Vale para toda la versión 1. El modelo propio llega en la Fase 8 y el pronóstico inmediato en la Fase 9, cada uno aparte y rotulado.
2. **Fiel a los datos.** Sin suavizados ni mezclas propias. Cada capa indica fuente, modelo, hora de corrida y hora de validez. Las únicas mezclas propias son el modelo de la Fase 8 y el pronóstico inmediato de la Fase 9, aparte y rotulados.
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

### Fuentes para la Fase 9

Revisadas el 24/12/2026 entre las 22:10 y las 22:30 UTC, solo con lectura, con tormentas en la región: Sauce Viejo informaba tormenta. Las demoras son las de ese momento. Volver a verificarlas al empezar la Fase 9: la etapa A las mide con más casos.

**Observaciones**

| Fuente | Qué da | Demora medida | Pasado para el estudio | Licencia |
|---|---|---|---|---|
| Rayos del GLM de GOES-19 en AWS (`noaa-goes19`, `GLM-L2-LCFA`) | Cada rayo, con centro, hora y marca de calidad. Un archivo cada 20 s, de 0,36 MB | 0,5 min desde el comienzo del archivo hasta que está en el bucket (393 archivos; máximo 0,9 min) | En AWS desde 2018: GOES-16 hasta el 07/04/2025, el último día de su GLM en el bucket, y GOES-19 después. Una hora pesa de 54 a 89 MB: de 1,5 a 2 TB desde 2024 (`docs/spike.md`, punto 16). El archivador guarda desde el 23/12/2026 solo los rayos a menos de 100 km de alguna estación | Datos abiertos de NOAA, con atribución |
| Rayos publicados por el trabajo (`rayos/` en R2) | Ventanas de 10 min de la región del WRF | Edad estimada de la última ventana publicada: mediana 12 min, 90 % 18 min, máximo 39 min. Sale de la hora de arranque de las 187 corridas programadas del 23/12 a las 12:56 UTC al 24/12 a las 22:10 UTC y de la regla de `trabajos/rayos.py`, que publica hasta la ventana que terminó 90 s antes de arrancar. Coincide con la única lectura directa: el índice generado a las 22:10:47 traía como última la ventana de 21:50 a 22:00. El cron es cada 10 min, pero entre dos corridas pasaron hasta 33 min, y faltaron unas 13 de 200 | R2 las borra al día | La del GLM |
| ABI de GOES-19, disco completo cada 10 min (`noaa-goes19`, `ABI-L2-*F`) | Ver la tabla siguiente | De 10 a 12 min desde el comienzo del barrido; los vientos, de 20 a 40 min | En AWS: GOES-16 de 2017 a 2025 y GOES-19 desde 2024. Un disco de la banda 13 pesa 24 MB: hay que leer por rangos solo la región, como el WRF en la Fase 7. Falta medir cuánto baja | Datos abiertos de NOAA |
| METAR, archivo del IEM | Rosario (SAAR) y Sauce Viejo (SAAV) cada hora, más los partes especiales: viento, ráfaga, tormenta (TS) y precipitación (RA, SHRA, TSRA, DZ) | El parte de las 22 UTC ya estaba a las 22:13 UTC. AWC, de NOAA, da la hora de recepción: lo recibió a los 4 min en SAAR y a los 12 min en SAAV | SAAR desde 2015; SAAV desde el 07/05/2025 | Dominio público; un pedido por segundo |
| SMN, dato horario (`observaciones/datohorario{AAAAMMDD}.txt`) | Temperatura, humedad, presión y viento de 121 estaciones | El archivo de un día aparece después de que el día cierra: el del 24/12 no existía a las 22:13 UTC. No sirve en tiempo real | Desde 2018 | CC BY 2.5 AR |
| SMN, tiempo presente (`observaciones/tiepre{AAAAMMDD}.txt`) | La última observación de 121 estaciones: los mismos valores del dato horario, más el estado del tiempo en palabras, como «Nublado con tormenta sin precipitación» o «Cubierto con lluvia». Suma estaciones sin METAR, como Junín | A las 22:27 UTC seguía con la de las 18:00. Si esa hora es la argentina, como en el dato horario, son las 21 UTC: más de 87 min | No se conoce un archivo: trae solo la última hora. El pasado de los valores está en el dato horario; el del estado del tiempo, no | CC BY 2.5 AR |

**Productos de ABI útiles**

| Producto | Qué da | Resolución | Por archivo | Demora |
|---|---|---|---|---|
| `ABI-L2-CMIPF`, banda 13 | Temperatura de brillo infrarroja: los topes fríos de las tormentas | 2 km | 24 MB | 10 min |
| `ABI-L2-ACHAF` | Altura del tope de las nubes | 10 km | 1,6 MB | 12 min |
| `ABI-L2-DSIF` | Índices de estabilidad, entre ellos CAPE, donde no hay nubes | 10 km | 3,9 MB | 12 min |
| `ABI-L2-TPWF` | Agua precipitable, donde no hay nubes | 10 km | 1,1 MB | 10,5 min |
| `ABI-L2-DMWF` | Viento según el desplazamiento de las nubes | vectores sueltos | 0,4 MB | De 20 a 40 min |
| `ABI-L2-ACMF` | Máscara de nubes | 2 km | 25 MB | 10 min |

- Los sectores de mesoescala (`ABI-L2-CMIPM`) se barren cada minuto y llegan en 0,3 min, pero NOAA los ubica donde los necesita: no se puede contar con ellos sobre la región.
- La tasa de lluvia (`ABI-L2-RRQPEF`) sigue sin archivos: ninguno de las 20 a las 22 UTC del 24/12, como desde el 02/11/2026 (`docs/spike.md`, punto 15).

**Radar: no se encontró radar abierto de la región**

- El SMN muestra en `smn.gob.ar/radar` imágenes PNG de los radares de Paraná, Pergamino, Ezeiza, Córdoba y Anguil, y mosaicos. El mosaico de las 21:40 UTC se veía a las 22:17 UTC. Son imágenes: pasar colores a dBZ no es leer un dato.
- En el registro de datos abiertos de AWS no apareció radar del SMN: solo el WRF. Los volúmenes del radar de Córdoba de la campaña RELAMPAGO (2018 y 2019) están en NCAR/EOL, por pedido: no sirven en tiempo real.
- La lista de la página de datos abiertos del SMN aparece recién al aceptar sus términos, y en esta revisión no se aceptaron. Se mira al empezar la fase, junto con el INTA.
- Sin radar y sin tasa de lluvia por satélite, no hay lluvia observada en grilla: la lluvia se observa solo en las estaciones.

**Pronósticos de las fuentes, para la referencia de la compuerta**

- Demora de la última corrida publicada el 24/12/2026, según `meta.json` y `wrf/ultimo.json`: WRF del SMN, 2 h 49 min; GFS (`ncep_gfs013`), 5,4 h; GEM, 5,8 h; ECMWF AIFS, 5,9 h; ECMWF IFS 9 km, 6,5 h; ECMWF IFS 0,25°, 8,8 h. A las 22:20 UTC, la corrida más nueva de ECMWF IFS era la de las 12 UTC: para las 23 a 04 UTC, un pronóstico a 11 a 16 h.
- Con esas anticipaciones hay pasado de dos modelos: ECMWF IFS, en la API de corridas sueltas (corridas desde el 15/03/2024, con CAPE), y el WRF del SMN, en `smn-ar-wrf` (desde 2022, sin CAPE). La API de pronósticos pasados empieza a las 24 h. De GFS e ICON, la API de corridas sueltas guarda solo las recientes, y el archivador guarda de GFS solo la corrida de las 00 UTC.

**Qué se pierde si se espera hasta la Fase 9**

| Dato | ¿Se recupera después? | Para qué haría falta |
|---|---|---|
| Estado del tiempo en palabras, del tiempo presente del SMN | No: el archivo trae solo la última hora | Tormenta y lluvia en estaciones sin METAR |
| Corridas de GFS e ICON, salvo la de GFS de las 00 UTC | No: se guardan solo las recientes | Sumarlos a la referencia de la compuerta |
| Todo lo demás de estas tablas | Sí | |

Por la regla de una fase por vez, no se adelanta nada. Para no perder las dos primeras filas haría falta sumarlas al archivador antes de la Fase 9.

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

**Fase 9: pronóstico inmediato**

- Lo calcula el trabajo de rayos de `tiempogl-trabajos`, en la misma corrida de cada 10 min, después de publicar la ventana. No suma un cron. El porqué, en la Fase 9.
- Publica un JSON chico en el bucket `tiempogl`. El sitio lo lee de `https://datos-tiempo.guillermoleale.com`, con la dirección en `src/sources/trabajos.ts`.
- El navegador no calcula: muestra lo publicado, descarta las ventanas que ya terminaron y lo oculta si las observaciones pasan el límite de antigüedad.
- El METAR, el ABI y el tiempo presente del SMN los baja el trabajo. El sitio no los pide.
- El crudo y los pares siguen las reglas de la Fase 8.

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
- Desde el 28/12/2026, con el relevamiento (`docs/relevamiento-modelos.md`), la compuerta del viento se mide como se publica: en Rosario Aero sola, al comienzo y al final de cada día (pronósticos del día N − 1 y del día N), con los modelos elegidos solo con el entrenamiento. En cada día se prueban el método de la etapa A y tres que corrigen el sesgo por hora UTC (`sesgo_hora`, `ocf` y `regresion_hora`); queda el más simple que pasa.

**Criterio de aceptación:** una prueba comprueba que el modelo propio no aparece donde no pasó la compuerta.

**Etapa D (opcional). Capa propia en el mapa.**
- Solo si la etapa C mostró mejora. La librería de capas dibuja un archivo por capa y no combina modelos: hay que generar tiles propios, con el mismo molde que la Fase 7.
- Camino previsto: aplicar a la grilla del día las correcciones ajustadas en las estaciones. Así no hacen falta grillas pasadas, que S3 borra a los 7 días.
- Plan aprobado el 24/12/2026, acotado a los días 4 a 7 el 27/12/2026: el viento a 10 m sobre la zona de las 7 estaciones, en una grilla de 0,1°, solo a las 00, 06, 12 y 18 UTC. Un día se dibuja solo si pasa la compuerta de la etapa C y, además, la de traslado: los pesos de Rosario Aero, aplicados en las otras 6 estaciones, le ganan al mejor modelo solo en todos los meses. Es una opción más del selector de modelos, con la capa Viento, nunca la de entrada.

**Criterio de aceptación:** una prueba comprueba que, en Rosario Aero, cada entrada leída de S3 es igual a la de la API y que la celda publicada da lo mismo que la fórmula del panel. Otra, que un día que no pasa la compuerta de traslado no se publica. Y otra, en el sitio, que la capa no dibuja nada en los días que no pasan ni fuera de la zona, que no es la de entrada y que las capas de viento de ECMWF IFS y GFS andan.

**Qué producto y qué esperar por variable**

| Variable | Producto propio | Qué esperar |
|---|---|---|
| Temperatura | Valor corregido y combinado | La mejora más probable: corregir el sesgo de cada modelo contra la estación |
| Viento | Valor corregido y combinado | Mejora moderada |
| Ráfagas | Probabilidad de ráfaga fuerte | Pocos datos: solo se informan las fuertes |
| Lluvia | Probabilidad de 1 mm o más en 6 h, no milímetros | Difícil. Promediar modelos aplana los picos. Una tormenta a 5 km del pluviómetro no queda registrada |
| Tormentas | Probabilidad de tormenta a menos de cierta distancia en 6 h | Lo más difícil: unos 60 a 75 días con tormenta por año en Rosario |

CAPE no se verifica, porque no hay medición. Entra como dato de entrada para predecir tormentas.

### Fase 9 (después de la Fase 8): pronóstico inmediato

Empieza cuando la Fase 8 esté cerrada, con la etapa D hecha o descartada. Antes no se adelanta trabajo. No se mezcla con el cambio aparte de la animación. Fuentes y arquitectura en las secciones 3 y 4.

**Objetivo:** proyectar las próximas horas desde lo que pasa ahora, con observaciones recientes. Es un cálculo propio y es distinto del modelo propio de la Fase 8: aquel combina pronósticos de modelos; este parte de lo observado. Se muestra aparte, con el rótulo «Pronóstico inmediato (experimental)», al lado de las fuentes y nunca en su lugar.

**Variables y horizonte**

| Variable | Evento | Dónde | Se observa con | Qué esperar |
|---|---|---|---|---|
| Rayos | Al menos un rayo del GLM a menos de 20 km de la estación en la ventana | Las 7 estaciones de la Fase 8 | GLM | La más prometedora: el GLM ve toda la región cada 20 s, y los sistemas organizados se mueven parejo |
| Lluvia | Algún parte METAR de la ventana con precipitación en el cuerpo (DZ, RA, SHRA, TSRA, GR y otras) | Rosario Aero y Sauce Viejo, las únicas con METAR las 24 horas | METAR del IEM | Difícil: sin radar, la lluvia se observa en 2 puntos |

- Ventanas de 1 h. El horizonte se cuenta desde la hora de las observaciones más nuevas que usa el cálculo: 0–1 h, 1–2 h, y así hasta 5–6 h. Se estudian las 6 y se muestran solo las que pasan la compuerta. Lo esperable, sin medir: los rayos, hasta 1 o 2 h; la lluvia, menos.
- Cada valor es una probabilidad, no un sí o no, y se mide con el puntaje de Brier, como los eventos de la Fase 8.
- Un rayo a menos de 20 km es, en la práctica, tormenta en la estación. Por eso la tormenta del METAR no va como variable aparte.
- Va en estaciones y no en grilla, porque la referencia de modelos se puede armar en pocos puntos (ver la compuerta). Una capa en grilla se planifica aparte, solo si las estaciones pasan.
- Quedan afuera temperatura y viento: la fase apunta a tormentas, y el viento de Rosario ya tiene el modelo propio de la Fase 8.

**Datos de entrada.** Todos abiertos y sin key. Sus licencias permiten publicar lo calculado citando la fuente y no le imponen nada al código GPL: dominio público (IEM), datos abiertos de NOAA y CC BY 2.5 AR (SMN). Demoras medidas en la sección 3.

- Rayos del GLM: las ventanas de 10 min que ya arma el trabajo de rayos, de toda la región. Es la entrada principal.
- ABI de GOES-19: banda 13, altura del tope e índices de estabilidad, leídos por rangos solo en la región. Entran si los métodos con rayos no alcanzan.
- METAR del IEM: el último parte de Rosario y Sauce Viejo.
- SMN: el dato horario da el pasado de temperatura, humedad, presión y viento para estudiarlos como entrada. En vivo, esos valores salen del tiempo presente, con más de 80 min de demora. Su estado del tiempo en palabras entra solo si antes se archiva: sin pasado no se puede validar.
- Radar: no se encontró radar abierto de la región. Sin radar, la lluvia se observa solo en las estaciones.
- En el estudio, cada fuente entra solo si ya estaba publicada a la hora de la corrida, según su demora medida.

**Dónde se calcula**

En el trabajo de rayos de `tiempogl-trabajos`, en la misma corrida de cada 10 min, después de publicar la ventana. Publica un JSON chico en el bucket `tiempogl`. El navegador solo lo muestra. Por qué:

- La demora la ponen las entradas, no el cálculo. Los rayos ya pasan por el cron del trabajo, y el ABI y el METAR también necesitan un trabajo que los recorte: un disco de la banda 13 pesa 24 MB. Calcular en el navegador sobre lo ya publicado usaría las mismas ventanas, con el mismo atraso.
- Con un cron aparte, el atraso del cron se sumaría dos veces: el de la ventana de rayos y el del cálculo.
- Un solo código: el método que valida la etapa A, en Python, es el mismo que publica. En el navegador habría que reescribirlo en TypeScript y probar que da lo mismo.
- No se usa un trabajo que quede corriendo en bucle para esquivar el cron: cargaría a GitHub Actions mucho más que una corrida corta de cada 10 min.

Cómo se maneja el atraso:

- La validez se cuenta desde la hora de las observaciones, es decir, el fin de la última ventana de rayos, y no desde la corrida. Un atraso del cron no cambia qué ventana corresponde a cada horizonte: solo hace que las primeras ya hayan pasado cuando alguien las mira.
- **Límite de antigüedad:** el sitio no muestra el pronóstico inmediato si su última ventana de rayos terminó hace más de 40 min. Es provisorio y sale de la estimación de la sección 3: la última ventana publicada llegó a 39 min (18 min en el 90 % del tiempo), y el sitio relee cada 10 min. La etapa A mide la edad real con `generado` y la última ventana de cada índice, y fija el límite antes de medir la compuerta. Queda en `src/config.ts`.
- Cada entrada tiene su propio límite. Con una entrada vencida, el trabajo no calcula la variable que la usa, y el sitio avisa cuál falta.
- La referencia de modelos de la compuerta usa la corrida publicada a la hora de las observaciones más el límite de antigüedad: la más nueva que podría ver quien mira, y la más difícil de ganarle.

**Etapas.** Como en la Fase 8, cada una sirve sola. La B suma un mes en sombra antes de mostrar nada en el sitio.

**Etapa A. Estudio con datos pasados.** Fuera del sitio, en `tiempogl-trabajos`.
- Bajar el pasado del GLM desde el 01/02/2024, como el estudio de la Fase 8, recortado a 600 km de Rosario y guardado en el crudo. Entero pesaría de 1,5 a 2 TB. Antes de bajarlo se mide cuánto pesa leer por rangos solo el centro, la hora y la calidad de cada rayo, como el WRF en la Fase 7.
- Referencias del pasado: METAR del IEM, que ya está en el crudo; corridas de ECMWF IFS de la API de corridas sueltas; y corridas del WRF del SMN, solo la lluvia de las primeras horas, leída por rangos.
- ECMWF IFS se pide por estación y por corrida: con 4 corridas por día desde 03/2024, unos 28.000 pedidos para las 7 estaciones. Antes se mide su costo con `X-RateLimit-Cost`, y los pedidos van al registro de llamadas de la Fase 8, por debajo de 9.000 por día.
- Medir la demora de cada fuente con más casos, y la de la corrida de rayos con todo su historial en GitHub.
- Fijar antes de medir la compuerta: el límite de antigüedad, el radio del evento y cómo se trata un mes en que una referencia da Brier 0.
- Probar los métodos de simple a complejo. Validar siempre hacia adelante: entrenar con el pasado y probar con el mes siguiente, con al menos 180 días de entrenamiento. Nunca partir los datos al azar.

**Criterio de aceptación:** un informe dice, por variable y horizonte, si algún método pasa la compuerta y por cuánto frente a cada referencia.

**Etapa B. Trabajo de publicación, primero en sombra.** Solo con las variables y horizontes que pasaron la compuerta.
- El trabajo de rayos suma el cálculo y publica el JSON. Cada valor lleva su ventana de validez, su horizonte, la hora de las observaciones de cada entrada y si su horizonte pasa la compuerta.
- Un mes en sombra: publica y el sitio todavía no lo muestra. Se mide en vivo el acierto contra las dos referencias y la edad real de las observaciones. Ese mes cuenta como un mes de prueba más: si pierde, esa variable y ese horizonte no pasan a la etapa C.
- Reajuste semanal con los meses cerrados. Un horizonte que deja de pasar la compuerta deja de publicarse.

**Criterio de aceptación:** una prueba recalcula un valor publicado desde los datos crudos, y otra comprueba que un horizonte que no pasa la compuerta no se publica.

**Etapa C. Sitio.**
- Una casilla «Pronóstico inmediato (experimental)», como la de los rayos, en el lado de pronóstico de la línea de tiempo. Arranca apagada. No reemplaza a ninguna capa ni es la opción por defecto.
- En el mapa, un círculo de 20 km por estación con la probabilidad de la ventana que contiene la hora elegida, con un estilo distinto del de las capas de las fuentes.
- En el panel de cada estación, debajo de la tabla de las fuentes, que no cambia, el bloque «Pronóstico inmediato (experimental) · cálculo de este sitio»: una fila por ventana, con la probabilidad.
- Cada valor lleva método, datos de entrada, la hora de las observaciones de cada entrada y la ventana de validez. El bloque suma el período de entrenamiento, la hora del último reajuste y la mejora de cada horizonte frente a cada referencia, en promedio y en el peor mes.
- Observado (satélite, rayos, METAR), pronosticado por las fuentes (modelos) y calculado por el sitio (modelo propio y pronóstico inmediato) se distinguen siempre, cada uno con su rótulo y su estilo.
- Una ventana que ya terminó no se muestra. Con observaciones más viejas que el límite no se muestra nada, y el encabezado lo dice.
- Aviso de fuentes: suma «Pronóstico inmediato (cálculo de este sitio)». Caída si no responde; vieja si sus observaciones pasan el límite. Dice qué entrada falta o está vieja. Se avisa solo mientras la casilla está prendida.
- «Acerca de los datos»: sección «Pronóstico inmediato (experimental)», con entradas, licencias, demoras, método, compuerta y límite de antigüedad. También lo que no puede ver: no hay radar abierto, una tormenta que nace sin rayos previos y la lluvia lejos de las estaciones.
- Horas internas en UTC; se muestran en hora de Córdoba.

**Métodos.** De simple a complejo. Si dos empatan, queda el más simple.

1. Persistencia: es la primera referencia.
2. Distancia: la probabilidad sale de la distancia de la estación al rayo más cercano de la última hora, con una regresión logística ajustada en el entrenamiento. En la lluvia, suma si el último parte trae precipitación.
3. Extrapolación de celdas: los rayos de cada ventana de 10 min se agrupan en celdas sobre una grilla de unos 10 km (`scipy.ndimage.label`). Cada celda se sigue entre ventanas, se estima su velocidad y se la mueve. La probabilidad sale de una regresión logística con la distancia de la estación a la celda movida, su cantidad de rayos y su tendencia.
4. Flujo óptico sobre la densidad de rayos, con el método de Lucas-Kanade de pysteps. Solo si el 3 no pasa.
5. Sumar el ABI, con los topes fríos y su enfriamiento, para las tormentas que nacen. Solo si el 3 y el 4 no alcanzan.

Librerías:

- scipy ya está en el estudio de la Fase 8 (BSD).
- pysteps es BSD-3-Clause, pero instala OpenCV (`opencv-python`, Apache-2.0). Apache-2.0 es compatible con GPL v3 y no con GPL v2. `tiempogl-trabajos` es GPL-2.0-or-later: con OpenCV, el conjunto queda bajo GPL v3.
- El sitio se distribuye bajo GPL v2 por las dependencias de Open-Meteo, así que no suma librerías Apache-2.0. Con el cálculo en el trabajo, no le hace falta ninguna.
- Toda librería nueva se revisa con sus dependencias antes de sumarla.

**Compuerta.** Una variable y un horizonte se muestran solo si el método le gana, en todos los meses de prueba de la validación hacia adelante, a las dos referencias:

- **Persistencia:** que todo siga como ahora. En los rayos, probabilidad 1 si hubo un rayo a menos de 20 km en la última hora observada, y 0 si no. En la lluvia, 1 si el último parte trae precipitación.
- **Mejor modelo de las fuentes para esa hora:** el modelo con menor Brier en el entrenamiento, entre los que tienen corridas pasadas en todos los meses de prueba. Hoy son dos: ECMWF IFS y el WRF del SMN (sección 3). Cada uno entra con la corrida que ya estaba publicada, según su demora medida. Su probabilidad sale como en la etapa A de la Fase 8: una regresión logística sobre su propio pronóstico de esa hora en la estación. En los rayos usa CAPE y lluvia, y el WRF, que no trae CAPE, solo lluvia. En la lluvia usa la lluvia de la hora.

Cómo se mide el acierto:

- En las dos variables, el puntaje de Brier: promedio de (probabilidad − observado)², con observado 1 si hubo evento y 0 si no. Va de 0 a 1. Más bajo es mejor.
- Mejora de un mes: 1 − Brier del método / Brier de la referencia, en el mismo mes y sobre las mismas filas, contra cada referencia por separado.
- Pasa si la mejora es positiva frente a las dos referencias en todos los meses de prueba.
- **Un mes en que no se puede ganar.** Si una referencia da Brier 0 en un mes, como la persistencia en un mes sin eventos, nadie puede ganarle y la mejora no se puede calcular. Cómo se trata ese mes es una decisión abierta (sección 7). El informe dice cuántos eventos tuvo cada mes.
- El informe suma la confiabilidad: si de las veces que el método dio cerca de 30 %, el evento pasó cerca del 30 % de las veces. No entra en la compuerta.

**Criterio de aceptación de la fase**

1. Una prueba automática, con un archivo de prueba, comprueba que el pronóstico inmediato no aparece:
   - en una variable o un horizonte que no pasó la compuerta, aunque el archivo traiga valores;
   - cuando sus observaciones son más viejas que el límite de antigüedad;
   - en una ventana que ya terminó.
2. Pasan la suite e2e completa, en escritorio y en celular, lint, test y build.
3. Revisión en Chrome, local y en producción, en escritorio (1280×800) y en un marco de 390×844.

Cierre: `docs/estado.md` actualizado y un commit por etapa, con el número de fase en el mensaje.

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
  - Ajustado el 30/12/2026, después del despliegue. Con un solo ▶ no se veía qué iba a reproducir, y al abrir la página reproducía lo observado. Ahora son dos botones con el texto a la vista y el color de su tramo. «▶ Observado» anima lo observado desde cualquier hora. «▶ Próximas 6 h» anima el pronóstico: desde lo observado, pasa antes a la primera hora de pronóstico. Las decisiones del 24/12 no cambian.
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

**Paso 2. Las 6 horas rápido: solo la zona y las 6 horas a la vez**

Pedido y aprobado por el usuario el 30/12/2026, después de la revisión en producción del paso 1: la primera vuelta tardaba 42 s en llegar al sexto cuadro. Cubre el punto 3 de abajo para ECMWF y GFS.

Medido antes de planearlo, el 30/12/2026, con un cambio temporal. Fue desde el VPS, con el Chromium de Playwright, en la vista inicial, con la caché vacía y en 1280 × 800:

| Capa | Primer cuadro | Sexto cuadro | Por hora |
|---|---|---|---|
| ECMWF IFS, precipitación, sin cambios | 5,2 s | 27,9 s | 1,38 MiB, 23 pedidos |
| … solo la zona | 2,3 s | 7,4 s | 0,25 MiB, 5 pedidos |
| … la zona y las 6 horas a la vez | 1,8 s | 5,3 s | 0,25 MiB, 5 pedidos |
| GFS, temperatura, sin cambios | 8,8 s | 47,1 s | 2,2 MiB, 37 pedidos |
| … la zona y las 6 horas a la vez | 2,1 s | 5,6 s | 0,25 MiB, 5 pedidos |

El valor en Rosario es el mismo con y sin la zona. S3 sirve los `.om` por HTTP/1.1.

Qué hace:

- **Zona.** El sitio le dice a la librería qué zona mira: la vista del mapa, ampliada hasta el punto del panel con 1° de margen. Se fija al abrir, al mover el mapa y al elegir otro punto, con `updateCurrentBounds` de la librería fijada. La librería se usa solo en `src/layers/om.ts`. De cada archivo se bajan los bloques de la zona. Los valores no cambian: es la misma grilla, leída solo en la zona.
- **Precarga con los mismos rangos.** Pide los rangos de la zona (`getRanges`), los mismos que lee la capa. Así lo bajado se usa, y nada se pide dos veces.
- **Las 6 horas a la vez.** La precarga pide todos los archivos de la tanda juntos, en orden. Una tanda nueva aprovecha lo que ya se está bajando y corta lo demás. Vale también para el WRF.

Decidido el 30/12/2026:

1. **Mover o alejar el mapa** no corta la animación. Corregido al implementarlo, porque MapLibre no vuelve a pedir los tiles que ya tiene: al soltar el mapa, si la zona nueva sale de la anterior, la capa que se ve y la que se prepara vuelven a pedir sus tiles, y se baja lo que falta. Mientras se arrastra, la parte nueva queda sin capa. Acercar no baja nada. Con el mundo entero a la vista, la zona es la grilla entera, como antes del paso 2.
2. **El punto del panel fuera de la vista.** La zona lo incluye, así «En el mapa» sigue con valor. Medido: con la vista sola, GFS daba «sin dato». Si el punto nuevo sale de la zona con la que se pidió la capa, por ejemplo con «Rosario» y el mapa lejos, la capa se vuelve a pedir y «En el mapa» vuelve a leer el valor.
3. **El WRF** sigue bajando su archivo entero: recortarlo es el punto 1 de abajo.

Pruebas:

- Vitest: la zona con la vista y el punto, la precarga a la vez y la capa que se vuelve a pedir con la zona nueva.
- e2e:
  - con ECMWF, cada hora pide como mucho 8 pedidos;
  - con el punto fuera de la vista, «En el mapa» tiene valor;
  - al mover el mapa en la misma hora, la capa cubre la vista nueva;
  - con el mapa lejos de Rosario, el botón «Rosario» lee la capa con la zona nueva;
  - la precarga espera a que terminen los 6 archivos antes de pasar a la hora siguiente.
  - Siguen igual las pruebas de 2 vueltas, la de «nada se pide dos veces» y la de capa contra panel contra API.

**Criterio de aceptación del paso 2:**

- Dónde: en producción, medido desde el VPS con la caché vacía, en 1280 × 800 y 390 × 844.
- Capas: precipitación de ECMWF IFS y temperatura de GFS.
- Resultado: primer cuadro en 3 s o menos desde el toque, sexto cuadro en 6 s o menos, y 0,5 MiB o menos por hora.
- Pasan la suite e2e completa, lint, test y build.

Cierre: `docs/estado.md` actualizado y el commit «Animación de las próximas 6 horas: solo la zona y las 6 horas a la vez». El diff se muestra antes de subirlo a main.

**Qué incluye, después del paso 1**

1. **WRF por bloques.** El trabajo programado de `tiempogl-trabajos` publica cada hora partida en bloques de celdas, por ejemplo de 64 × 64. El navegador baja solo los bloques que tocan la pantalla. Los valores son los mismos del SMN, solo recortados: el trabajo sigue sin corregir ni promediar. La dirección de los bloques vive en `src/sources/trabajos.ts`, como la de hoy.
   - Estimado, sin medir, para una vista regional: unos 35 KB por hora en temperatura y unos 2,5 MB para 72 h. Hay que medirlo.
   - Escrituras en R2: con bloques de 64 × 64, la grilla queda en 16 × 20 = 320 bloques. Como archivos sueltos serían 46.080 por corrida (320 bloques, 2 variables, 72 horas) y unos 5,5 millones por mes con 4 corridas por día. El plan gratis de R2 da 1 millón de escrituras por mes (`docs/spike.md`, punto 15). A resolver en el plan del cambio: bloques más grandes, o un archivo por hora con los bloques comprimidos por separado y un índice, leído por rangos.
2. **Zoom alejado.** A definir: qué pasa cuando la vista abarca casi todo el país. Si se baja una celda de cada tantas, se toma tal cual, sin promediar: promediar sería suavizar, y CLAUDE.md lo prohíbe. Hoy cada píxel del tile ya toma una sola celda, la que contiene su centro. Definir también qué muestran en ese caso el valor del panel y el contorno de la celda: hoy leen la celda del mapa.
3. **ECMWF y GFS (`.om`).** Falta confirmarlo en una vista regional: cuánto baja la librería por hora y si lee solo los rangos de la zona que se ve. Decidir según lo medido si hace falta algo más. Hecho en el paso 2: con la zona, cada hora baja 0,25 MiB.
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
| Fase 9: GitHub atrasa o saltea corridas programadas | Observaciones viejas: el 24/12, entre dos corridas de rayos pasaron hasta 33 min | Se calcula en la corrida de rayos, sin cron nuevo. La validez se cuenta desde la hora de las observaciones, y el sitio lo oculta pasado el límite de antigüedad |
| Fase 9: sin radar abierto ni tasa de lluvia por satélite | La lluvia se observa en 2 estaciones. Es la variable más floja | La compuerta decide. Si aparece radar abierto, se planifica aparte |
| Fase 9: pocos rayos en los meses fríos | Con pocos eventos, ganar o perder un mes es casi azar, y la regla de todos los meses puede dejar afuera todos los horizontes. En un mes sin eventos, la persistencia da Brier 0 y nadie puede ganarle | La regla no se afloja. El informe dice cuántos eventos tuvo cada mes. El mes sin eventos queda como decisión abierta (sección 7) |
| Fase 9: el pasado del GLM pesa de 1,5 a 2 TB desde 2024 | Bajada larga para el estudio | Leer por rangos solo las variables de los rayos y recortar la región. Medirlo antes de bajar todo |
| Fase 9: GOES-East pasó de GOES-16 a GOES-19 en abril de 2025 (el GLM de GOES-16 termina el 07/04/2025 en el bucket) | Cambia el instrumento en medio del estudio | Anotar de qué satélite es cada mes y mirar si el acierto cambia en el corte |
| Fase 9: hay corridas pasadas solo de ECMWF IFS y del WRF del SMN | La compuerta compara contra menos modelos de los que muestra el sitio | Decirlo en el informe y en «Acerca». Un modelo entra a la referencia cuando tiene corridas en todos los meses de prueba |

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
- **Pronóstico inmediato:** se suma como Fase 9, después de la Fase 8. Decidido el 24/12/2026. Es la segunda excepción a «no se generan pronósticos», con las mismas condiciones que el modelo propio: rotulado, al lado de las fuentes y nunca en su lugar, con método, datos de entrada y período. Se escribe en el plan y no se adelanta.

### Consecuencias del dominio

- El DNS de guillermoleale.com ya está en Cloudflare (registrador GoDaddy). El subdominio se agrega como dominio personalizado desde el proyecto de Pages y Cloudflare crea el registro solo, siempre que el proyecto esté en la misma cuenta que la zona.
- El subdominio no toca el sitio actual de guillermoleale.com ni su hosting.
- Si se prefiere una ruta (`guillermoleale.com/tiempo`), hace falta que el sitio principal reenvíe esa ruta al proyecto, que las cabeceras COOP y COEP se apliquen ahí y que Vite se compile con `base: '/tiempo/'`. Para no cerrar esa puerta, el código usa siempre rutas relativas a `import.meta.env.BASE_URL`.

### Abiertas

1. **Condiciones de uso del INA.** Sin verificar. La etapa A de la Fase 8 no usó el INA. Se confirman si una etapa siguiente lo suma.
2. **Fase 9: el mes en que una referencia da Brier 0.** Pasa con la persistencia en un mes sin eventos: nadie puede ganarle y la mejora no se puede calcular. Opciones: el mes no cuenta; cuenta como perdido, y entonces un mes así deja afuera la variable; o los meses con pocos eventos se juntan en tramos más largos. Se decide antes de medir la compuerta de la etapa A.

## 8. Cómo trabajarlo con Claude Code

- Copiar `PLAN.md` y `CLAUDE.md` a la raíz del repositorio vacío.
- Una fase por sesión. Empezar cada una en modo plan y aprobar el plan antes de que escriba código.
- No avanzar de fase sin cumplir el criterio de aceptación.
- Al cerrar cada fase: commit, actualización de `docs/estado.md` y, si algo del plan cambió, corrección de este archivo.

**Primer mensaje sugerido**

> Leé PLAN.md y CLAUDE.md. Ejecutá solo la Fase 0. Antes de escribir código, mostrame el plan de las pruebas que vas a hacer. Al terminar, escribí docs/spike.md y decime qué supuestos quedaron refutados.
