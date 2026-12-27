# Fase 0: verificación de fuentes

Fecha: 22/12/2026, entre las 17:30 y las 17:50 UTC. Navegador: Chrome. Las páginas de prueba están en `spike/` (ver «Cómo repetir las pruebas» al final).

## Resultado

**`om://` funciona bien con ECMWF IFS. No hace falta el plan B.** Cumple las cuatro condiciones fijadas antes de probar:

1. La capa se dibuja en el lugar correcto. La franja fría de la cordillera coincide con la de los Andes en el mapa base. El valor de la capa coincide con la API por punto en temperatura y en precipitación con lluvia real (ver «Panel y capa»).
2. La hora cambia con `time_step=valid_times_N`. Los pasos 12 (+12 h) y 92 (+96 h) dieron valores distintos, y cada uno coincide con la API a su hora.
3. La consola no muestra errores.
4. Con aislamiento, un desplazamiento automático del mapa no tiene tareas de más de 200 ms. La más larga duró 182 ms.

Con ECMWF todo funciona. Con GFS hay que usar dos dominios y con ICON la librería no carga capas con su configuración de fábrica (supuesto 4).

## Supuestos de la sección 3 de PLAN.md

| N.º | Supuesto | Resultado |
|---|---|---|
| 1 | Patrón de URL de GIBS con hora subdiaria, y su demora | **Confirmado, con reparos.** La URL funciona (ver abajo). La demora real va de **19 a 57 min** según la capa. El catálogo `GetCapabilities` atrasa otros 30 min. |
| 2 | GIBS y S3 responden con CORS desde un dominio propio | **Confirmado con un origen y un `Referer` neutros.** Todas las fuentes responden `Access-Control-Allow-Origin: *`. En la Fase 1 se repitió desde `https://tiempogl.pages.dev`, con aislamiento activo, y funcionó: tile y DescribeDomains de GIBS, `latest.json`, `.om` con `Range` (206) y API por punto. |
| 3 | Las capas de GIBS cargan con COEP activo | **Confirmado.** Cargan con `require-corp` y con `credentialless`, sin errores. |
| 4 | Nombres de modelo en el parámetro `models` de la API | **Confirmado para la API.** Para el mapa, **refutado en parte**: GFS necesita dos dominios distintos e ICON no carga con la configuración de fábrica de la librería. |
| 5 | El límite de 10.000 llamadas, ¿por IP o por sitio? | **Confirmado por documentación: las dos cosas.** Los términos dicen «por dirección IP y por aplicación». Una consulta grande cuenta como varias llamadas. |
| 6 | Mapa base libre y sin key (OpenFreeMap) | **Confirmado.** Carga sin key y con COEP activo. |

### 1. GIBS: URL, horas y demora

URL de un tile con hora (REST, EPSG:3857):

```
https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{capa}/default/{YYYY-MM-DDTHH:MM:SSZ}/{TileMatrixSet}/{z}/{y}/{x}.png
```

| Capa | TileMatrixSet | Zoom máximo |
|---|---|---|
| `GOES-East_ABI_Band13_Clean_Infrared` | `GoogleMapsCompatible_Level6` | 6 |
| `GOES-East_ABI_GeoColor` | `GoogleMapsCompatible_Level7` | 7 |
| `GOES-East_ABI_Air_Mass` | `GoogleMapsCompatible_Level6` | 6 |

Cómo responde:

- Una hora que no cae en el paso de 10 min se redondea hacia atrás: 16:35 devuelve la imagen de 16:30.
- Una hora todavía no publicada devuelve **404**.
- `default` en lugar de la hora devuelve la última imagen, pero sin decir de qué hora es. No sirve para mostrar la hora real.
- La lista de horas tiene **huecos**. Por ejemplo, a GeoColor le faltaba la imagen de 16:40.
- La última hora publicada puede estar **incompleta**. Air Mass de 17:10 tenía tiles faltantes que a las 17:00 estaban completos.
- **Encontrado en la Fase 2:** una hora que no es la última también puede tener tiles faltantes. El 22/12 a las 19:20 UTC, GeoColor de 18:30 figuraba en DescribeDomains pero daba 404 en `7/75/44` y `6/38/22`, que en 18:20 y 18:40 daban 200. Algunos tiles de 18:30 que primero dieron 404 (`5/19/10`, `4/9/5`) minutos después dieron 200. En el mapa, la zona sin tile se ve sin imagen.

La última hora se lee de **DescribeDomains**, que está al día y tiene CORS:

```
https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/{capa}/default/{TileMatrixSet}/all/{inicio}--{fin}.xml
```

Responde un `<Domain>` del tipo `2026-12-22T13:40:00Z/2026-12-22T17:20:00Z/PT10M`, con intervalos separados por coma.

`GetCapabilities` no sirve para esto: pesa 6,5 MB y a las 17:34 anunciaba 16:30 como última imagen del infrarrojo, cuando ya existía la de 17:00.

Demora medida (ahora − última hora en DescribeDomains):

| Capa | 17:39 UTC | 17:46 UTC |
|---|---|---|
| Infrarrojo | 19 min | 27 min |
| GeoColor | 49 min | 57 min |
| Air Mass | 29 min | 37 min |

### 2. CORS desde un origen ajeno

Pedidos hechos con `curl`, `Origin: https://example.com` y `Referer: https://example.com/` (script `spike/cors.sh`). El `Referer` importa porque `data-spatial.open-meteo.com` filtra por esa cabecera; S3 no la filtra.

| Recurso | Respuesta | `Access-Control-Allow-Origin` |
|---|---|---|
| Tile GIBS con hora | 200 | `*` |
| DescribeDomains de GIBS | 200 | `*` |
| `latest.json` en S3 | 200 | `*` |
| Archivo `.om` con `Range` | 206 con `Content-Range` | `*` |
| Preflight de S3 con `Range` | 200, `Allow-Headers: range` | `*` |
| API por punto | 200 | `*` |
| OpenFreeMap: estilo, TileJSON, tiles, glifos, sprites | 200 | `*` |

Ninguna fuente manda `Cross-Origin-Resource-Policy`. No hace falta: con CORS alcanza para `require-corp`.

### 3. COOP y COEP

El servidor de prueba sirve las mismas páginas en tres puertos.

| Modo | `crossOriginIsolated` | GIBS | `om://` ECMWF | Desplazamiento automático |
|---|---|---|---|---|
| `require-corp` (8410) | `true` | sin errores | sin errores, temperatura en 19 s | temperatura: 18 tareas largas, la mayor de 182 ms |
| `credentialless` (8411) | `true` | sin errores | sin errores, precipitación en 9 s | precipitación: 6 tareas largas, la mayor de 65 ms |
| Sin cabeceras (8412) | `false` | no probado | carga, pero la temperatura tarda 32 s | temperatura: 21 tareas largas, la mayor de 564 ms, 3 de más de 200 ms |

Una tarea larga es un bloqueo del hilo principal de más de 50 ms.

Para `public/_headers` en la Fase 1 propongo `require-corp`: es el que recomienda el README de la librería y el que usa el sitio de Open-Meteo. Las dos variantes funcionaron.

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

### 4. Nombres de modelo

**API por punto.** Una sola llamada con las 9 variables del plan:

```
https://api.open-meteo.com/v1/forecast?latitude=-32.95&longitude=-60.65&hourly=...&models=ecmwf_ifs,ncep_gfs_seamless,dwd_icon_seamless
```

| Modelo | Sufijo en la respuesta | Horas con dato | Variables vacías |
|---|---|---|---|
| `ecmwf_ifs` | `_ecmwf_ifs` | 361 (15 días, horario) | ninguna |
| `ncep_gfs_seamless` | `_ncep_gfs_seamless` | 384 (16 días) | ninguna |
| `dwd_icon_seamless` | `_dwd_icon_seamless` | 193 (8 días) | ninguna |

La API también acepta los nombres cortos `gfs_seamless` e `icon_seamless`. En el mapa, GFS e ICON se piden con otros dominios (tabla siguiente), así que un mismo nombre no sirve para los dos usos.

**Capas del mapa (`latest.json` en S3)**

| Dominio | ¿Hay `latest.json`? | Pasos y horizonte de la última corrida | Variables de la Fase 3 |
|---|---|---|---|
| `ecmwf_ifs` | Sí | Corrida 06Z: cada 1 h hasta +90 h, cada 3 h hasta +144 h | Todas. El viento viene en componentes u/v. |
| `ncep_gfs_seamless` | No: la librería usa el de `ncep_gfs025` | Cada 1 h hasta +120 h, cada 3 h hasta +384 h | Solo CAPE y ráfagas |
| `ncep_gfs013` | Sí | Igual que GFS 0,25° | Precipitación, nubosidad, temperatura y viento. **Sin CAPE ni ráfagas.** |
| `dwd_icon_seamless` | No: la librería pide `dwd_icon/latest.json`, que da 404. La carpeta `dwd_icon/` de S3 está vacía | — | **No carga.** Error: `Failed to fetch .../dwd_icon/latest.json: 404` |
| `dwd_icon_global_native` | Sí, en S3 | Cada 1 h hasta +78 h, cada 3 h hasta +180 h | Están todas, pero no figura en la lista de dominios de fábrica de la librería 0.3.4: `Invalid domain` |

Hallazgos:

- **GFS:** en Sudamérica, `ncep_gfs_seamless` no tiene precipitación, temperatura ni nubosidad. Esas variables están en `ncep_gfs013`, que es GFS a 0,13°. CAPE y ráfagas están solo en `ncep_gfs025`. Probado en el mapa: con `ncep_gfs_seamless`, la precipitación queda vacía y CAPE se dibuja; con `ncep_gfs013`, la precipitación se dibuja.
- **GFS, corridas:** a la misma hora, `ncep_gfs025` estaba en la corrida 06Z y `ncep_gfs013` en la 12Z. Dos capas de GFS pueden venir de corridas distintas, y cada una tiene que mostrar la suya.
- **ICON:** con la configuración de fábrica de la librería 0.3.4 no se cargan capas de ICON desde S3. Los datos están en S3 como `dwd_icon_global_native`. No se probó agregar ese dominio con la opción `domainOptions` de la librería: queda para la Fase 3. En la API por punto ICON funciona.
- **Probabilidad de precipitación:** no está en los archivos deterministas. Está en `ecmwf_ifs025_ensemble`, cada 3 h hasta +144 h en la corrida 06Z. En la API, `precipitation_probability` viene con datos para los tres modelos.

### 5. Límite de llamadas a la API

Según los términos (open-meteo.com/en/terms) y la página de precios (open-meteo.com/en/pricing), revisados el 22/12/2026:

- Uso gratuito solo no comercial. Se pide menos de 10.000 llamadas por día, 5.000 por hora y 600 por minuto. La página de precios agrega 300.000 por mes.
- «Rate limits are applied by IP addresses and application»: el límite se aplica por IP y por aplicación. Cada visitante llama desde su IP, pero el sitio entero puede contar como una aplicación.
- Una consulta con más de 10 variables o más de 2 semanas para un punto cuenta como varias llamadas, con fracciones. La consulta del panel (9 variables, 3 modelos, 16 días) cuenta como varias llamadas.
- Los datos son CC BY 4.0: hay que atribuir a Open-Meteo.

### 6. Mapa base

OpenFreeMap, estilo `https://tiles.openfreemap.org/styles/liberty`. Carga sin key y con COEP activo. Usa:

- Tiles vectoriales `https://tiles.openfreemap.org/planet/{versión}/{z}/{x}/{y}.pbf`, hasta zoom 14.
- Relieve raster `natural_earth/ne2sr`, hasta zoom 6.
- Glifos en `/fonts/` y sprites en `/sprites/ofm_f384/ofm`.

Atribución que pide el TileJSON: «OpenFreeMap © OpenMapTiles Data from OpenStreetMap».

## Otras diferencias con PLAN.md

1. **Versión de la librería.** `@openmeteo/weather-map-layer` va por la **0.3.4**, no por la 0.0.x. Quedó fijada en `spike/package.json`. Trae `maplibre-gl` ^6.5.0 como dependencia. Se probó con `maplibre-gl` 6.23.1 (BSD-3-Clause).
2. **Licencia de la librería.** El archivo `LICENSE` es el texto de la GPL v2 y el README dice «GNU General Public License v2.0». No hay campo `license` en `package.json` ni encabezados SPDX, así que no se sabe si es «solo v2» o «v2 o posterior». Si es solo v2, el sitio no puede ir bajo GPL-3.0. GPL-2.0-or-later sirve en los dos casos. Se decide en la Fase 1.
   - Resuelto en la Fase 3: las dependencias de la librería `@openmeteo/file-reader` y `@openmeteo/file-format-wasm` declaran `GPL-2.0-only` en su `package.json`. El código propio sigue bajo GPL-2.0-or-later; el sitio compilado, que las incluye, se distribuye bajo GPL v2.
3. **Precipitación en el mapa en mm/h.** La librería divide la lluvia acumulada en cada paso por la duración del paso. Probado con lluvia real, leyendo la capa en la celda que usa la API:
   - Paso horario, 22/12 18Z, en -29,0 -58,5: capa 2,20 mm/h, API 2,2 mm. La API da 18,9 mm a las 17Z, así que no hay corrimiento de una hora.
   - Paso de 3 h, 26/12 06Z (+96 h), en -31,5 -56,0: capa 22,53 mm/h. La API repite 22,5 mm en las 04, 05 y 06Z: reparte el total de las 3 h en partes iguales.

   Los dos coinciden. Pero después de +90 h ni el mapa ni la API tienen detalle horario real de ECMWF.
4. **Horizonte de ECMWF en el mapa.** La corrida 06Z llega a +144 h en el mapa. La API da 15 días. El plan ya pide leer el horizonte de `valid_times`, así que no hay que cambiar nada.
   - Visto al empezar la Fase 3: la corrida 12Z del 22/12 tiene 145 horas de validez y llega a +360 h (06/01 12Z). El horizonte cambia según la corrida.
5. **Panel y capa.** Para temperatura a las 18Z en Rosario:
   - La capa en el punto exacto da 31,53 °C.
   - La capa en la celda que usa la API da 31,50 °C.
   - La API sin parámetros extra da 31,4 °C, porque corrige por altura: modelo a 18 m, punto a 30 m.
   - La API con `elevation=nan` da 31,5 °C.

   Para que coincidan, la API se pide con `elevation=nan` y la capa se lee en la celda que devuelve la API. La librería trae `getValueFromLatLong` para leer la capa en un punto. Es un dato para la Fase 4.
6. **Tiempo de la primera carga.** La primera carga de una variable tardó entre 5 y 19 s con aislamiento, según variable y modelo: temperatura de ECMWF 19 s, precipitación 9 s, GFS 5 a 6 s. Es una sola medición, sobre una sola conexión.
7. **Retención en S3.** Los `.om` llevan `x-amz-expiration` con la regla `DeleteSpatialDataOlderThan7Days`: se borran a los 7 días.
8. **Encontrado en la Fase 3: la API y S3 pueden estar en corridas distintas.** El 22/12 cerca de las 19:50 UTC, `latest.json` de `ecmwf_ifs` en S3 ya era la corrida 12Z, pero la API por punto con `models=ecmwf_ifs` seguía en la 06Z. Comparado para el 23/12 00Z, en Rosario (-32,95 -60,65) y en Córdoba (-31,4 -64,2):
   - Con el archivo de la corrida 12Z no coincidía ninguna variable de ECMWF. Por ejemplo, CAPE en Rosario: capa 1740, API 2770 J/kg.
   - Con el archivo de la corrida 06Z coincidieron: CAPE 2769,99 y 3360,02 contra 2770 y 3360 de la API, y temperatura 25,20 contra 25,2 °C.
   - En GFS (`ncep_gfs013` y `ncep_gfs025`, corrida 12Z en los dos lados) coincidieron las 10 comparaciones: precipitación, nubosidad, temperatura, CAPE y ráfagas. Las ráfagas de la capa están en m/s, como las de la API con `wind_speed_unit=ms`.

   La API no informa qué corrida usa. Es un dato para la Fase 4: el panel y la capa pueden mostrar corridas distintas sin que se note.
9. **Archivo de corrida fijo en el mapa (Fase 3).** La capa se pide como `om://…/{dominio}/AAAA/MM/DD/HHMMZ/AAAA-MM-DDTHHMM.om?variable=…&delta_time_hours=N`, en lugar de `latest.json?time_step=valid_times_N`. Funciona igual, y `delta_time_hours` se respeta: con 3 h, la precipitación del 27/12 00Z da 2,0 mm/h y con 1 h da 6,0 en el mismo punto. Con 6 h, el 30/12 00Z, 0,617 contra 3,7.
10. **Encontrado al planear la Fase 4: qué corrida sirve la API, y hasta dónde.** `https://api.open-meteo.com/data/{dominio}/static/meta.json` tiene CORS y trae `last_run_initialisation_time` (la corrida que usa la API) y `data_end_time` (hasta dónde llega esa corrida, sin incluir esa hora). El 22/12 a las 20:30 UTC:
   - `ecmwf_ifs`: corrida 06Z, hasta el 28/12 07Z (+145 h). En S3 ya estaba la 12Z.
   - `ncep_gfs013` y `ncep_gfs025`: corrida 12Z, como en S3.
   - `dwd_icon`: redirige a `dwd_icon_global_native`, corrida 12Z.

   Pero la API con `models=ecmwf_ifs` devolvió 361 horas, hasta el 06/01 00Z: pasado el 28/12 07Z completa con una corrida anterior (la 00Z llega justo a +360 h). La serie de la API mezcla corridas, y la respuesta no lo dice. PLAN.md dice que ECMWF se entrega hasta 15 días; es cierto, pero no todo de la misma corrida.
11. **Encontrado al empezar la Fase 4: cómo dibuja la capa y qué celda lee.** Prueba del 22/12 en el navegador con la librería 0.3.4 y la API con `elevation=nan` y `cell_selection=nearest`. Hora 23/12 00Z, misma corrida en los dos lados: ECMWF 06Z, GFS 12Z.
   - **La capa se dibuja interpolada.** La librería pinta con interpolación lineal entre los puntos de la grilla: `interpolation=linear` es su valor por defecto. El color de un punto mezcla las celdas vecinas. En Rosario, la temperatura de ECMWF da 24,97 °C en el mapa y 25,2 °C en la celda. Con `interpolation=nearest` en la URL om://, cada celda se pinta con su propio valor.
   - **GFS:** con `interpolation=nearest`, la librería eligió la misma celda que la API en todos los puntos (40 de 40 en `ncep_gfs013`, 6 de 6 en `ncep_gfs025`) y el valor coincidió.
   - **ECMWF IFS** (grilla gaussiana reducida O1280): la librería eligió la misma celda que la API en 32 de 40 puntos. En los otros 8 eligió una celda vecina. Leída en las coordenadas que devuelve la API, que son el centro de su celda, la capa dio el mismo valor en 40 de 40 puntos.
   - **Redondeo:** la API redondea, a un decimal o a enteros según la variable, y la librería da el valor del archivo, por ejemplo 20,049999 contra 20,1. La diferencia máxima fue 0,05. El redondeo común da otra cifra en 3 de 30 temperaturas. Multiplicar en float32 y redondear las mitades lejos del cero reproduce la cifra de la API en las 270 comparaciones.
   - **Segunda prueba**, 30 puntos por caso:
     - ECMWF 06Z: temperatura, nubosidad, CAPE y ráfagas a las 00Z del 23/12; precipitación con paso de 1 h (25/12 21Z) y con paso de 3 h (26/12 03Z, `delta_time_hours=3`).
     - GFS 12Z: precipitación, nubosidad y CAPE.
     - Igual que la app, la capa se agregó con la URL sin `interpolation` y se leyó con `interpolation=nearest`, en las coordenadas de la API. Coincidieron los 270 valores, con lluvia en 13 a 27 puntos por caso.
     - Con paso de 3 h, la API reparte el total en partes iguales, y la capa muestra ese total dividido por 3. Por ejemplo, 2,1667 en la capa y 2,2 en la API.
   - **Decisión, aprobada el 22/12:** las capas se dibujan con `interpolation=nearest`. El panel lee la capa en el centro de la celda que devuelve la API, redondea como la API y marca esa celda en el mapa.
12. **Encontrado al planear la Fase 5: probabilidad de precipitación y estados de las corridas.** Medido el 22/12 cerca de las 22 UTC.
   - **En la API, con los dominios fijos:**
     - `ecmwf_ifs` trae `precipitation_probability`. Según la documentación de Open-Meteo, sale del ensamble ECMWF IFS 0,25° y es la probabilidad de más de 0,1 mm en la hora anterior.
     - `dwd_icon` también la trae, hasta el 30/12.
     - `ncep_gfs013` y `ncep_gfs025` no la traen: solo `ncep_gfs_seamless`, que mezcla fuentes. El punto 4 decía que venía para los tres modelos. Eso era con las variantes «seamless».
   - **De dónde sale la de ECMWF:** se comparó el archivo de S3 `ecmwf_ifs025_ensemble` contra la API con `models=ecmwf_ifs`, leyendo el archivo en el punto pedido. Coincidieron los 86 valores: 36 de la corrida 06Z a las 03Z y 06Z del 23/12 y a las 21Z del 24/12, y 50 de +120 h a +198 h, de la 06Z hasta +144 h y de la 00Z después. Entre pasos, la API completa las horas intermedias.
   - **Corrida de esa probabilidad:** `meta.json` de `ecmwf_ifs025_ensemble` en la API decía corrida 06Z hasta el 28/12 09Z, con paso de 3 h. Después de esa hora, la API siguió dando valores: otra vez una corrida anterior.
   - **Probabilidad en S3:**
     - `ecmwf_ifs025_ensemble`: paso de 3 h hasta +144 h y de 6 h hasta +360 h, en la corrida 12Z.
     - `ncep_gefs025`: paso de 3 h hasta +240 h.
     - `ncep_gefs05`: igual hasta +240 h y paso de 6 h hasta +384 h.
     - La librería 0.3.4 conoce esos dominios. Su escala para `precipitation_probability` tiene cortes pensados para milímetros: 0,1; 0,2; 0,3; 0,6; 1; 3… hasta 100 %. Acepta escalas propias con la opción `colorScales`.
   - **Corrida en curso:** S3 publica `in-progress.json` al lado de `latest.json`. A las 22 UTC, `ncep_gfs013` tenía en curso la corrida 18Z, con `completed: false` y 82 horas, mientras `latest.json` seguía en la 12Z.
   - **Dato viejo:** `meta.json` de la API trae `update_interval_seconds` (6 h en ECMWF y GFS, 12 h en ICON-EPS) y `last_run_availability_time`. `latest.json` trae `last_modified_time`.
   - **ICON:** la API también trae la probabilidad de `dwd_icon`, pero no coincide con la fracción de los 40 miembros de ICON-EPS con más de 0,1 mm: fue igual en 72 de 192 horas. No se pudo confirmar de dónde sale.
13. **Fase 5: lo que se encontró al implementarla.** Medido el 22/12 entre las 22 y las 23 UTC.
   - **Sin corrida en curso, `in-progress.json` es igual a `latest.json`:** `completed: true` y la misma corrida. Así estaban `ecmwf_ifs` y `ecmwf_ifs025_ensemble`. `ncep_gfs013`, `ncep_gfs025` y `ncep_gefs05` tenían en curso la 18Z.
   - **La probabilidad del ensamble ECMWF llega antes a S3 que a la API.** A las 22:30 UTC, S3 tenía la corrida 12Z del ensamble, escrita a las 21:30. El `meta.json` de la API seguía en la 06Z, disponible desde las 15:07 y hasta el 28/12 09Z: la corrida 06Z del ensamble ECMWF llega solo a +144 h. La 18Z no se midió.
     - La API coincide con su `meta.json`: en 10 puntos y 3 horas, los 30 valores coincidieron con los archivos de la 06Z y de la 00Z. Contra la 12Z coincidieron 3 de 30.
     - La 12Z llegó a la API a las 22:57 UTC: 7 h 50 min después de la 06Z. El límite de dato viejo es de 9 h (1,5 veces 6 h), así que ese ciclo no lo marcó como viejo, pero quedó cerca.
     - Por eso, durante unas horas en cada ciclo, la columna de probabilidad del panel termina unas 10 h después del corte de 5 días, y el mapa y el panel están en corridas distintas. El panel lo avisa.
   - **El paso de los ensambles en el mapa:** GEFS 0,5° va cada 3 h hasta +240 h y cada 6 h después; GFS 0,13° sigue cada 3 h. En esas horas, el mapa avisa que el ensamble no tiene datos y no muestra capa.
   - **El `meta.json` de `dwd_icon` es una redirección** a `dwd_icon_global_native`. `fetch` la sigue; `curl` sin `-L` devuelve el cuerpo vacío. El intervalo de ICON global es de 6 h.
   - **MapLibre 6.23.1:** si el estilo del mapa base falla, el evento `load` no llega nunca. Después de `setStyle(estilo, { diff: false })` con un estilo sin pedidos externos, `load` sí llega. Así funciona el fondo liso de respaldo.
   - **Términos de cada fuente**, leídos el 22/12 en sus páginas:
     - **Open-Meteo** ([términos](https://open-meteo.com/en/terms), [licencia](https://open-meteo.com/en/licence)): datos bajo CC BY 4.0, con un enlace junto a cada lugar donde se muestran. La API gratuita es solo para uso no comercial: menos de 10.000 llamadas por día, 5.000 por hora y 600 por minuto, contadas por IP y por aplicación. Entre los usos no comerciales nombra los sitios sin suscripciones ni publicidad. La página de licencia lista la licencia de cada servicio meteorológico de origen.
     - **NASA GIBS** ([documentación](https://nasa-gibs.github.io/gibs-api-docs/)): no nombra una licencia y pide un reconocimiento a quienes usan sus imágenes. La página de políticas de datos de Earthdata rechazó la lectura automática (403): sus términos no se leyeron.
     - **OpenFreeMap** ([sitio](https://openfreemap.org/), [términos](https://openfreemap.org/tos/)): pide la atribución «OpenFreeMap © OpenMapTiles Data from OpenStreetMap»; las partes de OpenMapTiles y OpenStreetMap son obligatorias por sus licencias. Sin límite de vistas ni de pedidos, sin garantía de servicio. MapLibre agrega la atribución sola.
     - **OpenStreetMap** ([copyright](https://www.openstreetmap.org/copyright)): datos bajo la Open Database License (ODbL); hay que decir que están bajo esa licencia.
14. **Precarga de horas (cambio aparte de las fases): qué permite la librería 0.3.4.** Leído en sus `.d.ts` y en `dist/om-protocol.mjs`, y medido el 22/12 en Chrome.
   - **Se puede precargar sin tocar la librería.** `getProtocolInstance(ajustes).omFileReader.prefetchVariable(urlArchivo, variable, null, señal)` baja al caché de bloques los mismos datos que después lee la capa: la grilla entera, porque la capa no recorta por vista. No necesita `delta_time_hours`. Todo queda en `src/layers/om.ts`.
   - **La instancia del protocolo es una sola** y toma los ajustes del primer llamado. Por eso `registrarProtocoloOm` la crea con los ajustes propios antes de que la capa pida nada, y la capa y la precarga usan los mismos.
   - **Caché por defecto: 8 MiB en memoria** (`LruBlockCache(65536, 128)`). Alcanza para unas 2 horas de la capa más pesada. Se pasa a 512 bloques de 64 KiB, 32 MiB: la hora elegida y 6 precargadas.
   - **Peso de una hora en el mapa**, medido en la Fase 6:

     | Capa | Dominio | MiB por hora | Pedidos |
     |---|---|---|---|
     | Precipitación ECMWF | `ecmwf_ifs` | 1,45 | 28 |
     | Temperatura ECMWF | `ecmwf_ifs` | 3,75 | 61 |
     | Nubosidad ECMWF | `ecmwf_ifs` | 4,00 | 65 |
     | CAPE ECMWF | `ecmwf_ifs` | 2,63 | 43 |
     | Precipitación GFS | `ncep_gfs013` | 0,75 | 13 |
     | Temperatura GFS | `ncep_gfs013` | 2,22 | 37 |
     | Ráfagas GFS | `ncep_gfs025` | 0,78 | 14 |

   - **El caché comparte los bloques en camino.** Si la capa pide un bloque que la precarga está bajando, espera ese mismo pedido. Un pedido se corta solo cuando nadie más lo espera.
   - **Cortar la precarga corta sus pedidos** (`net::ERR_ABORTED`). Un archivo pide todos sus bloques a la vez, así que uno cortado a mitad de camino se vuelve a pedir casi entero.
   - **Medido:** con la hora siguiente ya precargada, pasar a ella tardó de 0,4 a 0,5 s y no pidió nada a S3. Sin precarga tarda de 6 a 8 s con ECMWF. Precargar una hora tarda lo mismo que mostrarla: en 30 s se precargaron unas 4 horas de precipitación, y en 35 s, 2 de temperatura, con la tercera en camino.
15. **Fase 7: fuentes de las capas extra.** Leído y medido el 23/12, solo con lectura, abriendo un archivo de cada fuente con h5py.
   - **Rayos: GLM de GOES-19** (`noaa-goes19`, producto `GLM-L2-LCFA`).
     - Un archivo NetCDF4 cada 20 s, de 270 a 350 KB, publicado unos 20 a 30 s después de terminar. Una ventana de 10 min son 30 archivos y unos 8,4 MB. Sin key, con CORS.
     - Cada rayo («flash») trae latitud y longitud de su centro, hora del primer y del último evento, energía, área y una marca de calidad. El sensor ve celdas de 8 km en el nadir.
     - Ventana del 22/12 de 21:00 a 21:10 UTC: 10.802 rayos en todo el disco, 6.661 dentro del dominio del WRF y 1.660 en Argentina. El JSON del dominio del WRF, con latitud y longitud a 4 decimales, pesa 142 KB, y 44 KB comprimido.
     - Licencia, según el registro de AWS: datos abiertos de NOAA. Pide atribución y no permite presentar un dato modificado como original. El atributo `license` dentro del archivo dice «Access is restricted to approved users only»; vale lo que declara quien los distribuye.
   - **Tasa de lluvia: `ABI-L2-RRQPEF` de GOES-19.** La última carpeta es del día 306 (02/11/2026) y en el bucket no hay otro producto de lluvia. IMERG, en GIBS, tenía como última hora las 05:30 UTC a las 11:49 UTC: con unas 6 h de demora no entra en la ventana observada de 120 min. **Queda fuera de la Fase 7.**
   - **WRF del SMN** (`smn-ar-wrf`, `DATA/WRF/DET/AAAA/MM/DD/HH/`).
     - Corridas de 00, 06, 12 y 18 UTC. El registro de AWS dice solo 00 y 12; la documentación del SMN suma las de 06 y 18 desde junio de 2023. Cada corrida trae 73 archivos horarios (0 a 72 h), 73 de 10 minutos y 3 diarios.
     - Llegada: de 2 h 25 min a 2 h 45 min después de la hora de corrida, en las seis corridas revisadas del 21 al 23/12. La excepción es la de 06 del 23/12, publicada entre las 06:32 y las 06:47 UTC. No es una copia de la de 00: en Rosario, a las 18 UTC, da 29,5 °C y la de 00, 31,1 °C. Sin explicar.
     - Grilla Lambert conforme: paralelos estándar en -35°, meridiano central -65°, radio terrestre 6.370.000 m, 999×1249 celdas de 4 km. Cubre de -56,9 a -11,6 de latitud y de -94,3 a -35,7 de longitud. Cada archivo trae `x`, `y` y la latitud y longitud de cada celda.
     - Un archivo horario pesa de 29 a 35 MB. Cada variable es un solo bloque comprimido: `PP` 1,5 MB y `T2` 2,5 MB. Leyendo por rangos, la lluvia y la temperatura de una hora bajan de 6,5 a 7 MB en 13 o 14 pedidos. Una corrida entera: unos 500 MB en lugar de 2,5 GB.
     - `PP` es la lluvia de la hora previa, en mm. `T2` se llama «Calibrated 2-m Temperature»: el SMN la calibra con su metodología RAFK. El viento (`magViento10`) también viene calibrado. Valores en float32. No trae CAPE, nubosidad ni ráfagas.
     - El atributo `initial_condition` dice «GFS-DET», aunque las novedades del SMN dicen que desde el 17/11/2025 parte de sus análisis regionales.
     - Licencia: CC BY 2.5 AR, según el registro de AWS.
     - La salida de la hora 0 trae `PP` en 0 en todo el dominio: no hay hora previa. El sitio publica de la hora 1 a la 72.
     - **Cómo llega al mapa (cambia el «cómo» del plan aprobado).** El plan decía PNG con valores codificados, remuestreados a Web Mercator por vecino más cercano. Se publica en cambio la grilla original del SMN, sin reproyectar: un archivo por hora y variable con una cabecera JSON (grilla y proyección) y un entero de 16 bits por celda, en centésimas, comprimido con gzip. El navegador arma cada tile: cada píxel toma la celda Lambert que contiene su centro. Motivos: ninguna celda se pierde ni se duplica al remuestrear, el contorno de la celda en el panel es exacto, el trabajo no necesita pyproj ni Pillow y la prueba de aceptación compara celda por celda contra el NetCDF.
     - Tamaños medidos el 23/12, corrida de 06: `PP` de 39 a 220 KB por hora y `T2` de 1,07 a 1,24 MB por hora. Con décimas, `T2` bajaba a unos 650 KB, pero la escala de lluvia de Open-Meteo tiene un corte en 0,055 mm: con centésimas, el color de cada celda es el mismo que con el valor original. En GitHub Actions, la corrida entera (72 horas, 144 archivos) se publicó en 41 s.
     - Los archivos binarios no pasan por la compresión de Cloudflare: el trabajo los comprime antes de subirlos y el navegador los descomprime con `DecompressionStream`.
   - **Dónde publicar lo calculado.** Cloudflare Pages gratis permite 500 compilaciones por mes, y la documentación no aclara si las subidas directas cuentan: con rayos cada 10 min serían unas 4.300. R2 gratis da 10 GB, 1 millón de escrituras y 10 millones de lecturas por mes, sin costo de salida. La dirección `r2.dev` tiene límite de pedidos y es solo para desarrollo, así que va con dominio propio.
   - **GitHub Actions programado:** como mínimo cada 5 min. Con mucha carga se atrasa y puede saltear corridas; el comienzo de cada hora es el momento más cargado. En un repositorio público se apaga solo tras 60 días sin actividad. En un repositorio público los minutos son gratis.

16. **Fase 8: fuentes y licencias, revisadas al empezar.** Leído y medido el 23/12/2026, solo con lectura, con una consulta por fuente.
   - **Todas responden como dice PLAN.md.** Detalles nuevos:
     - Open-Meteo informa un límite de 600 llamadas por minuto en la cabecera `X-RateLimit-Limit`. El costo medido de un pedido cuadra con la cantidad de series dividida 10, por la cantidad de días dividida 14: un año de 21 series contó 55 llamadas (21/10 × 365/14 = 54,75).
     - Corridas enteras: GFS e ICON guardan unos 6 meses. La de GFS del 15/06/2026 está y la del 15/01/2026 no; la de ICON del 15/06/2026 está y la del 15/06/2025 no.
     - Pronósticos pasados, qué trae cada modelo en Rosario: ECMWF (0,25° y 9 km) y AIFS no traen ráfagas ni CAPE; ICON no trae el día 7 ni CAPE; ARPEGE no trae el día 7 y en febrero de 2024 tampoco el viento; UKMO trae solo el día 1, y antes de 2025 hay meses sin datos; AIFS empieza a principios de 2025; CMA traía el día 7 en 2024 y ahora no; ECMWF de 0,25° no traía el día 7 en febrero de 2024.
     - Open-Meteo define `_previous_day1` como «el valor pronosticado 24 horas antes de la hora válida», y así hasta el día 7.
     - GLM: una hora pesa 54 MB el 22/12 a las 20 UTC y 89 MB el 29/06 a la misma hora. Desde 2024 serían de 1,5 a 2 TB. No se baja el pasado: los rayos cuentan desde que arranca el archivador.
     - METAR en el IEM, año 2025: Rosario (SAAR) 9.355 partes y 78 días con tormenta (contando `VCTS` y `RETS`); Sauce Viejo (SAAV) 5.898 partes y 41 días. Paraná (SAAP, 2.800 partes) y Gualeguaychú (SAAG, 1.839) no tienen partes todo el día; Venado Tuerto, Marcos Juárez y Junín no tienen. Ráfagas y tormentas se verifican solo en Rosario y Sauce Viejo.
     - Las 7 estaciones, con número OMM y código OACI, salen de la lista de estaciones de los datos abiertos del SMN (`observaciones/estaciones_smn.txt`).
   - **Licencias.**
     - SMN: la página «Descarga de datos» muestra sus términos y condiciones (`PAD_legales.pdf`), que dicen: «El SMN licencia todos sus contenidos bajo la licencia Creative Commons Atribución 2.5 Argentina». Resuelve la decisión abierta 1 de PLAN.md. Esas páginas rechazan los pedidos automáticos (403): se leyeron en Chrome.
     - OGIMET: su página de licencia dice que los partes codificados son de cada país o institución de origen y remite a la Resolución 40 de la OMM. Para las estaciones argentinas, el SMN. El único límite escrito es 200.000 partes por pedido, y pide no abusar.
     - IEM: dominio público; agradece que se lo cite. Limita a un pedido por segundo por IP y a 1.000 años-estación por pedido.
     - Open-Meteo: datos bajo CC BY 4.0, con atribución. El plan gratuito es no comercial y pide menos de 10.000 llamadas por día, 5.000 por hora y 600 por minuto. Las licencias de origen cambian por modelo: la del UK Met Office es CC BY-SA 4.0.
     - INA: sin verificar. Queda fuera de la etapa A.
     - Conclusión: se pueden publicar resultados calculados con estos datos, citando las fuentes. Nada frena la etapa B.

17. **Fase 8, etapa A: lo que mostraron los datos.** Medido el 23 y el 24/12/2026 con todo lo bajado, del 01/02/2024 al 22/12/2026.
   - **Dato horario del SMN.**
     - Es de ancho fijo y en latin-1: fecha en las columnas 1 a 8, hora en 9 a 14, temperatura en 15 a 20, viento en 39 a 43 y nombre de la estación desde la 44. El formato de 2024 es igual al de 2026.
     - La hora es la oficial argentina (UTC−3). Control: la temperatura del SMN es igual al grupo 1sTTT del SYNOP de la misma hora UTC en las 9.592 horas comparadas.
   - **Lluvia en los SYNOP de la región.**
     - El indicador iR dice dónde va la lluvia: 0, en las secciones 1 y 3; 1, solo en la 1; 2, solo en la 3; 3, no llovió; 4, no se observó.
     - A las 12 UTC, la sección 1 trae la lluvia de 24 h y la sección 3 trae la de 6 h solo si llovió en esas 6 h. Si el parte trae solo la de 24 h, en las 6 h no llovió.
     - Control: 639 partes de las 12 UTC traen solo la de 24 h y tienen las tres de 6 h anteriores. La de 24 h es igual a la suma en 555, cierra dentro del redondeo del código RRR en otros 69 y no cierra en 15. Sale de `python -m estudio controles`.
     - El mensaje del commit `1cc34c5` de `tiempogl-trabajos` dice «En Rosario, de 80 partes». Esos 80 partes eran de todas las estaciones bajadas en ese momento, no solo de Rosario.
     - Venado Tuerto, Marcos Juárez y Gualeguaychú cierran de noche: casi nunca dan la lluvia de las 06 UTC, y a las 12 UTC dan la de 12 h en la sección 3. Marcos Juárez dio la de 6 h de las 06 UTC en 182 días.
     - 15 partes marcan mal el comienzo de la sección 5, con `55` o `5555`. En uno de ellos, el grupo nacional `61322` se leía como lluvia.
     - 35 partes de las 00, 06 o 18 UTC tienen iR 0 o 1 pero no traen grupo de lluvia. Quedan sin dato.
   - **METAR en el IEM.**
     - Sauce Viejo empieza el 07/05/2025. Un pedido de junio de 2024 volvió vacío. Paraná y Gualeguaychú empiezan el 08/09/2025, sin partes todo el día.
     - En los partes no hay grupos TEMPO ni BECMG, y hay un solo NOSIG.
     - Ventanas de 6 h con partes en al menos 5 horas distintas: Rosario 4.220, con 312 tormentas y 149 ráfagas de 50 km/h o más; Sauce Viejo 2.368, con 165 tormentas y 114 ráfagas.
   - **Pronósticos pasados de Open-Meteo: qué trae cada modelo.** Corrige el punto 16, que miró Rosario en unos pocos meses. Porcentaje de horas con dato en todo el período pedido de cada modelo, promedio de las estaciones:

     | Modelo | En Open-Meteo | Desde | Días | Horas con dato y faltantes |
     |---|---|---|---|---|
     | ECMWF IFS 0,25° | `ecmwf_ifs025` | 02/2024 | 1 a 7 | 99 a 100 %; sin ráfagas ni CAPE |
     | ECMWF IFS 9 km | `ecmwf_ifs` | 10/2025 | 1 a 7 | 92 a 100 %; sin ráfagas ni CAPE |
     | ECMWF AIFS | `ecmwf_aifs025_single` | 02/2025 | 1 a 7 | 91 a 93 %; sin ráfagas ni CAPE |
     | GFS | `gfs_global` | 02/2024 | 1 a 7 | 100 % |
     | ICON | `icon_global` | 02/2024 | 1 a 6 | 100 %; sin CAPE |
     | GEM | `gem_global` | 02/2024 | 1 a 7 | 98 a 100 %; CAPE en el 45 a 63 % de las horas en los días 1 a 6, y en el 1 % en el día 7 |
     | JMA | `jma_gsm` | 02/2024 | 1 a 7 | 99 a 100 %; sin ráfagas ni CAPE |
     | ARPEGE | `meteofrance_arpege_world` | 02/2024 | 1 a 3 | 100 %; viento y ráfagas solo desde el 07/08/2026 (13 % de las horas) |
     | UKMO 10 km | `ukmo_global_deterministic_10km` | 10/2024 | 1 a 6 | 73 a 98 %, según la variable y el día |
     | CMA | `cma_grapes_global` | 02/2024 | 1 a 7 | 89 a 93 % en los días 1 a 4, y 51 a 52 % en los días 5 a 7 |

   - **CMA, temperatura fuera de rango.** En los días 1 a 4, CMA trae temperaturas a 2 m de −21 a −63 °C en las 7 estaciones: de 2.604 a 3.108 horas según el día, desde el 16/04/2024 a las 23 UTC hasta el 02/05/2024 a las 10 UTC en el día 1 y hasta el 05/05/2024 a las 10 UTC en el día 4. Los días 5 a 7 no las tienen. El estudio las usa como vienen. Sin esas horas, el EMA de CMA del día 1 baja de 3,03 a 1,92 °C. Sale de `python -m estudio controles`, con un rango posible de −20 a 50 °C. No hay otros pronósticos fuera de rango, salvo 5 ráfagas apenas negativas de GFS y ARPEGE.
     - Prueba aparte del 24/12/2026, no repetible con los comandos del estudio: con las horas de CMA de los días 1 a 4 entre el 16/04/2024 a las 22 UTC y el 01/05/2024 a las 11 UTC más N días tomadas como sin dato, la compuerta dio lo mismo en todas las variables y días. Cambiaron solo los pliegues de temperatura de junio a agosto de 2024.
   - **Viento observado.** Sauce Viejo informa 117 km/h el 19/07/2024 a las 20 UTC, con modelos de 23 km/h. Es una sola hora y queda como viene.
   - **Lluvia negativa en los pronósticos.** JMA trae lluvia negativa en el 0,9 % de sus horas, hasta −0,08 mm, y 1.427 sumas de 6 h negativas, hasta −0,48 mm. ECMWF IFS 0,25° y ECMWF AIFS, en menos del 0,06 % de sus horas, hasta −0,07 mm. CMA, en 144 horas (0,016 %), pero llega a −9,2 mm en una hora y a −27,6 mm en 6 h. ARPEGE, en una hora. Sale de `python -m estudio controles`.
   - **La bajada desde GitHub Actions.**
     - Open-Meteo: desde GitHub, uno de cada dos pedidos se cortaba al abrir la conexión SSL. En la corrida del 23/12 de las 20:27 UTC se cortaron 12 pedidos, de a 180 s cada uno: 36 de sus 42 minutos. No hubo respuestas 429. Los reintentos de esos cortes no se anotaban en el registro de llamadas. Se pasó a 180 s de espera, sin reintentos, y el consumo se anota antes de cada pedido. Un pedido cortado queda anotado aunque Open-Meteo no lo haya recibido: el registro cuenta de más, nunca de menos.
     - Desde la Mac, la conexión SSL tarda 0,8 s y un pedido de un año, de 5 a 11 s. El 23/12 a las 21:11 UTC se apagó la corrida programada en GitHub y lo que faltaba se bajó desde la Mac, con el mismo código y el mismo registro de llamadas.
     - El 24/12 a las 00 UTC, desde la Mac, cinco pedidos de un año seguidos no respondieron en 180 s y el siguiente dio 429 con el motivo «Too many concurrent requests», con un solo pedido en curso de este lado. No es el límite por día, por hora ni por minuto: es el de pedidos simultáneos, y lo más probable es que Open-Meteo siguiera procesando los pedidos que no respondieron. Una prueba de 1 llamada cada 10 minutos dio 429 hasta las 00:40 UTC, no respondió a las 00:51 ni a la 01:02, y respondió a la 01:12. Lo mismo pasó en el resto de la bajada: los pedidos de un año de GEM, JMA y ARPEGE no respondían en 180 s la primera vez y sí en una corrida siguiente, y una vez más llegó el 429 después de cinco cortes. La bajada terminó a las 03:52 UTC del 24/12, con 6.295 llamadas anotadas ese día.
     - Una corrida llegó al límite de 55 min sin anotar su consumo. El registro del 23/12 se corrigió a mano a 7.200 llamadas: 5.709 bajadas y 1.500 de margen.
     - OGIMET tardó cerca de 1 min por mes de una estación, con cortes. Desde la Mac, 1,4 s. Las observaciones del SMN y de OGIMET se bajaron desde la Mac, con el mismo código y las mismas claves de cada archivo.
     - Algunos archivos del SMN se escribieron dos veces, desde GitHub y desde la Mac: el mismo contenido, con otra hora de bajada en los metadatos.

18. **Fase 8, etapa C: qué corrida usa la API para cada modelo de entrada.** Medido el 24/12/2026 con `meta.json`, la API de pronóstico y la de corridas sueltas (`single-runs-api.open-meteo.com`, con `run=`), en Rosario Aero.
   - El nombre del modelo en la API no siempre es el del dominio de `meta.json`:

     | Modelo en la API | Dominio de `meta.json` | Nota |
     |---|---|---|
     | `gfs_global` | `ncep_gfs013` | El viento es igual en las 192 horas comparadas. `ncep_gfs025` no tiene viento. |
     | `icon_global` | `dwd_icon` | Responde con una redirección 307 a `dwd_icon_global_native`. |
     | `gem_global` | `cmc_gem_gdps_15km` | `cmc_gem_gdps` quedó en una corrida del 26/05/2026 y no se actualiza. |
     | `meteofrance_arpege_world` | `meteofrance_arpege_world025` | |
     | Los demás | Mismo nombre | `ecmwf_ifs025`, `ecmwf_ifs`, `ecmwf_aifs025_single`, `jma_gsm`, `cma_grapes_global`. |

   - Dentro de la última corrida, la API de pronóstico da lo mismo que la corrida suelta en cada paso del modelo. En las horas entre pasos de 3 h difieren de 0,1 a 0,2 km/h, por la interpolación.
   - La corrida suelta termina justo en `data_end_time` menos `temporal_resolution_seconds`. Después de esa hora, la API sigue con corridas anteriores sin avisarlo. Por eso el trabajo corta cada modelo ahí y no lo completa con otra corrida.
   - Después de una corrida de las 06 o las 18 UTC, el alcance es corto: ARPEGE llega a +102 h, CMA a +108 o +120 h, ICON a +120 h, JMA a +132 h e IFS a +144 h. El modelo propio llega entonces a unos 5 días.
   - JMA y CMA aparecen en `meta.json` unas 9,5 h después de su hora de corrida.

19. **Fase 8, etapa D: los modelos de entrada en los archivos de grilla de S3.** Medido el 24/12/2026, solo con lectura, en `openmeteo.s3.amazonaws.com/data_spatial/{dominio}/latest.json` y en un archivo `.om` de cada modelo.
   - Están los 9 modelos de entrada del modelo propio. Grilla de cada uno, según la librería del mapa:

     | Modelo en la API | Dominio en S3 | Grilla | Pasos | Viento a 10 m |
     |---|---|---|---|---|
     | `ecmwf_ifs025` | `ecmwf_ifs025` | 0,25°, 1440 × 721 | 3 h | u y v |
     | `ecmwf_ifs` | `ecmwf_ifs` | gaussiana reducida O1280, 6.599.680 celdas | 1 h | u y v |
     | `ecmwf_aifs025_single` | `ecmwf_aifs025_single` | 0,25°, 1440 × 721 | 6 h | u y v |
     | `gfs_global` | `ncep_gfs013` | 3072 × 1536, unos 0,117° | 1 h | u y v |
     | `icon_global` | `dwd_icon_global_native` | grilla nativa de ICON, 2.949.120 celdas | 1 h | u y v |
     | `gem_global` | `cmc_gem_gdps_15km` | 0,15°, 2400 × 1201 | 1 h | velocidad |
     | `jma_gsm` | `jma_gsm` | 0,5°, 720 × 361 | 6 h | u y v |
     | `meteofrance_arpege_world` | `meteofrance_arpege_world025` | 0,25°, 1440 × 721 | 1 h | u y v |
     | `cma_grapes_global` | `cma_grapes_global` | 0,125°, 2880 × 1440 | 3 h | u y v |

   - `data_spatial/dwd_icon/latest.json` da 404. La posición de cada celda de la grilla nativa de ICON está en `openmeteo.s3.amazonaws.com/data/dwd_icon_global_native/static/coordinates.om` (18 MB, latitud y longitud de las 2.949.120 celdas).
   - Los pasos son los de las primeras horas. Las horas que tienen todos son las 00, 06, 12 y 18 UTC.
   - **Prueba de lectura en Rosario Aero.** De cada modelo, un paso de 6 h a unas 24 h de su última corrida. Se tomó la celda más cercana: en la grilla gaussiana, la fila más cercana y en ella la columna más cercana, como hace la librería; en ICON, la celda de centro más cercano. La velocidad, calculada desde u y v (GEM la trae hecha), se comparó con la API de corridas sueltas (`cell_selection=nearest`, `elevation=nan`) para la misma corrida. En los 9 modelos la celda es la misma que informa la API y el valor coincide al redondear a 0,1 km/h.
   - La API de corridas sueltas rechaza `start_hour` y `end_hour` («Parameter 'start_hour' must not be set»): hay que pedir `forecast_days`.
   - **Lectura lenta.** Con `omfiles` 1.2.0 por `s3fs`, abrir un archivo y encontrar la variable tarda de 9 a 72 s, porque el archivo tiene de 100 a más de 300 variables. Leer la celda, menos de 1 s. Leer `coordinates.om` entero por S3 no terminó en 15 min; bajado con un solo pedido, tarda segundos.
   - **Solución en el trabajo.** `trabajos/propio_mapa.py` le da a `omfiles` un lector propio de rangos HTTP: pide bloques de 64 KB, junta los contiguos en un solo pedido y guarda los ya leídos. Así cada archivo tarda de 4 a 9 s y de 4 a 9 pedidos desde acá; en GitHub Actions, el mapa entero (9 modelos, 10 horas) tardó unos 4 s. Solo se lee el rectángulo de la zona, no la grilla entera. `coordinates.om` se baja una vez por corrida, con un solo pedido.
   - **Velocidad en los archivos de ECMWF y GFS.** El `latest.json` de `ecmwf_ifs` y `ncep_gfs013` lista `wind_u_component_10m` y `wind_v_component_10m`, no `wind_speed_10m`. La librería del mapa calcula la velocidad desde u y v. El sitio acepta la capa Viento cuando la corrida trae las dos componentes.

## URLs confirmadas

| Uso | URL |
|---|---|
| Metadatos de la última corrida | `https://openmeteo.s3.amazonaws.com/data_spatial/{dominio}/latest.json` |
| Archivo de una hora de una corrida | `https://openmeteo.s3.amazonaws.com/data_spatial/{dominio}/YYYY/MM/DD/HHMMZ/YYYY-MM-DDTHHMM.om` |
| Capa en MapLibre | `om://https://openmeteo.s3.amazonaws.com/data_spatial/{dominio}/latest.json?variable={var}&time_step=valid_times_{N}` |
| Capa en MapLibre, corrida fija (Fase 3) | `om://https://openmeteo.s3.amazonaws.com/data_spatial/{dominio}/YYYY/MM/DD/HHMMZ/YYYY-MM-DDTHHMM.om?variable={var}&delta_time_hours={N}` |
| API por punto | `https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&hourly=..&models=..` |
| Tile GIBS con hora | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{capa}/default/{hora}/{TileMatrixSet}/{z}/{y}/{x}.png` |
| Horas disponibles en GIBS | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/{capa}/default/{TileMatrixSet}/all/{inicio}--{fin}.xml` |
| Estilo del mapa base | `https://tiles.openfreemap.org/styles/liberty` |

## Para las fases siguientes

No son decisiones de la Fase 0. Quedan anotados para la fase que los toca.

- **Fase 1 (resuelto):** licencia GPL-2.0-or-later, `require-corp` en `public/_headers` y CORS confirmado desde `https://tiempogl.pages.dev`.
- **Fase 2:** la ventana de «-2 h a ahora» va a tener los últimos 20 a 60 min sin imagen. La última hora puede tener huecos o estar incompleta. Usar DescribeDomains, nunca `default` ni `GetCapabilities`.
- **Fase 3 (resuelto):** GFS usa un dominio por variable y ICON quedó fuera del selector del mapa. El viento en componentes u/v no hizo falta: la capa es de ráfagas.
- **Fase 4:** la API por punto puede estar en otra corrida que la capa (punto 8 de «Otras diferencias»).
- **Fase 4:** usar `elevation=nan` y leer la capa en la celda de la API. Después de +90 h, ECMWF va cada 3 h en el mapa, y la API reparte cada total de 3 h en partes iguales por hora.
- **Fase 5 (resuelto):** la probabilidad de precipitación está en S3 en los ensambles ECMWF (`ecmwf_ifs025_ensemble`) y GEFS (`ncep_gefs025` y `ncep_gefs05`), ver el punto 12.

## Cómo repetir las pruebas

```bash
cd spike
npm install
node serve.mjs          # 8410 require-corp, 8411 credentialless, 8412 sin aislamiento
bash cors.sh            # cabeceras CORS con un origen neutro
node demora-gibs.mjs    # demora de cada capa GOES-East
```

Páginas, servidas con el servidor de arriba:

- `http://127.0.0.1:8410/gibs.html?capa=ir|geocolor|airmass`. Con `&hora=...` pide una hora fija.
- `http://127.0.0.1:8410/om.html?modelo=ecmwf_ifs&variable=precipitation`. Acepta `&paso=N`. En la consola, `await probarPaneo()` mide las tareas largas.

Cada página muestra sus resultados en un panel y en `window.resultados`.
