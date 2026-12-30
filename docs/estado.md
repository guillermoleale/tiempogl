# Estado del proyecto

Bitácora de avance por fase. La más reciente va arriba.

## Animación de las próximas 6 horas: solo la zona y las 6 horas a la vez · 30/12/2026

Es el paso 2 del cambio aparte. Lo pidió el usuario después de la revisión en producción del paso 1, en la que la primera vuelta con ECMWF IFS tardó 9 s en mostrar el primer cuadro y 42 s en el sexto. Había dos causas: cada hora bajaba la grilla del mundo, y las 6 horas bajaban de a una. El plan, con la medición previa, está en `PLAN.md`.

**Qué hace:**

- **Zona.** El sitio le dice a la librería qué zona mira: la vista del mapa, ampliada hasta el punto del panel con 1° de margen. La zona se fija al abrir, al mover el mapa y al elegir otro punto. De cada `.om` se bajan solo los bloques de la zona, y los valores son los mismos.
- **Capa con la zona nueva.** La librería lee la zona al recibir el pedido de cada tile, y MapLibre no vuelve a pedir los tiles que ya tiene. Por eso, si la zona nueva sale de la anterior, la capa que se ve y la que se prepara vuelven a pedir sus tiles, y «En el mapa» vuelve a leer el valor.
  - Sin esto, después de un arrastre largo la capa cubría solo la parte que ya se veía, y el botón «Rosario» con el mapa lejos dejaba «En el mapa» sin dato.
  - Mientras se arrastra, la parte nueva queda sin capa y se completa al soltar.
- **Precarga.** Pide los mismos rangos que la capa.
- **Las 6 horas a la vez.** La precarga baja las 6 horas juntas. Una tanda nueva aprovecha lo que ya se está bajando y corta lo demás. Vale también para el WRF, que sigue bajando su archivo entero.

**Medido en la vista previa local.** Desde el VPS, con el Chromium de Playwright, la caché vacía y la vista inicial:

| Capa | Tamaño | Primer cuadro | Sexto cuadro | Por hora |
|---|---|---|---|---|
| ECMWF IFS, precipitación | 1280 × 800 | 2,1 s | 5,6 s | 0,25 MiB, 5 pedidos |
| ECMWF IFS, precipitación | 390 × 844 | 1,7 s | 5,2 s | 0,25 MiB, 5 pedidos |
| GFS, temperatura | 1280 × 800 | 1,7 s | 5,3 s | 0,25 MiB, 5 pedidos |
| GFS, temperatura | 390 × 844 | 1,7 s | 5,2 s | 0,25 MiB, 5 pedidos |

- **Antes del cambio,** en 1280 × 800:
  - ECMWF tardaba 5,2 s en el primer cuadro y 27,9 s en el sexto, con 1,38 MiB y 23 pedidos por hora.
  - GFS tardaba 8,8 s y 47,1 s, con 2,2 MiB y 37 pedidos por hora.
- Después del primer cuadro, cada cuadro dura los 0,7 s mínimos.
- **El valor en Rosario es el mismo con y sin la zona:** 0 mm/h y 20,1 °C.
- **Con Rosario fuera de la vista,** la capa de GFS da 18,8 °C, igual que el panel. Con la zona igual a la vista sola, daba «sin dato».
- **En la misma hora, con GFS y temperatura,** se probaron un arrastre corto, uno de 840 px, alejar 3 niveles y alejar hasta el mínimo. Fue en 1280 × 800 y 390 × 844, con capturas. Después de soltar, la capa cubre la vista entera.
  - Con el mundo entero a la vista, la capa no se veía a los 5 s de soltar, y sí a los 25 s, en las dos pasadas. Al alejarse hasta el mínimo, la zona pasa a ser la grilla entera, unos 2 MiB por hora con GFS, y recién ahí se baja. En producción, sin la zona, ya está bajada desde el principio y se ve enseguida.
- **Con la capa que se vuelve a pedir,** los tiempos y lo bajado por hora no cambian: 2,0 y 5,5 s con ECMWF y 1,8 y 5,3 s con GFS en 1280 × 800. Al abrir, la capa no se vuelve a pedir.

**Archivos:**

- Cambian `src/layers/om.ts`, `src/layers/archivos.ts`, `src/layers/index.ts`, `src/map/precarga.ts`, `src/map/precarga.test.ts`, `src/map/pronostico.ts`, `src/map/pronostico.test.ts`, `src/point/panel.ts` y `src/app.ts`.
- Son nuevos `src/map/zona.ts` y `src/map/zona.test.ts`.
- En las pruebas cambian `e2e/animacion-pronostico.spec.ts`, `e2e/panel.spec.ts` y `e2e/precarga.spec.ts`.
- En el plan, el paso 2 de `PLAN.md`.

**Pruebas:**

- **Vitest:** 252 pruebas en 30 archivos. Cubren:
  - la zona;
  - la precarga, que pide todo a la vez y aprovecha lo que está en camino;
  - `cancelar`, que conserva los archivos que se le indican;
  - la capa que se vuelve a pedir con la zona nueva: la visible, la pendiente y la preparada, y no las del WRF.
- **e2e:**
  - Con ECMWF, cada hora pide como mucho 8 pedidos. Se midieron 5.
  - Con el punto fuera de la vista, «En el mapa» tiene valor.
  - Al mover el mapa en la misma hora, la capa cubre la vista nueva. Se compara un rectángulo de la parte nueva con la capa y sin ella.
  - Con el mapa lejos de Rosario, el botón «Rosario» lee la capa con la zona nueva: el valor es el mismo que en otra pestaña con Rosario desde el principio.
  - Las dos fallan sin el arreglo de la capa: la primera ve el mapa base solo, y en la segunda «En el mapa» queda sin dato.
  - Sueltan el arrastre sobre el mapa. En el Chromium de Playwright, un arrastre que se suelta sobre el panel lateral termina recién con el movimiento siguiente del mouse, y con 1 px alcanza: la capa se completa igual.
  - En `e2e/precarga.spec.ts`:
    - entre el primer pedido de cada uno de los 6 archivos pasa menos de 1 s (antes se comprobaba el orden de a uno);
    - antes de pasar a la hora siguiente, se espera a que terminen.
  - «Con el satélite no se pide ningún archivo .om» cuenta desde 2 s después de volver a lo observado.
    - En la librería 0.3.4, la señal de corte de `prefetchVariable` llega solo a la lectura de los datos. Los archivos que ya estaban en camino pueden terminar de leer sus metadatos.
    - Es la causa probable de la falla ocasional anotada el 28/12.
- Suite e2e completa, con el Chromium de Playwright: 99 pasaron, 6 se saltearon a propósito (2 son las nuevas, que arrastran con el mouse y no corren en el celular) y 1 falló.
  - La que falló es «en un celular chico, con el error medido en el aviso de confianza, tampoco».
  - Falla igual contra el sitio publicado, sin este cambio. Ver «Para después».
- Lint y compilación pasan.

**Falta:** medir el criterio de aceptación en producción, después del despliegue, y anotarlo en un commit aparte.

### Para después

- El WRF sigue bajando su archivo entero: 1,2 MB por hora en temperatura. Recortarlo es el punto 1 del plan, «WRF por bloques», y lo hace el trabajo programado.
- Las 6 horas empiezan a bajar recién con el toque, así que el primer cuadro tarda unos 2 s. Precargarlas mientras se mira lo observado costaría 1,5 MiB por visita, aunque no se toque el botón. Está en `src/app.ts`.
- A 360 × 640, con GFS y la frase del error medido, la cabecera del panel plegado no entra entera. Pasa cuando el encabezado suma el aviso «Se está publicando la corrida…». La prueba está en `e2e/flujo.spec.ts` y el diseño, en `src/style.css`.
- Si se mueve el mapa durante la animación, la precarga sigue con la zona anterior: cada cuadro siguiente baja lo que falta al prepararse y puede durar más de 0,7 s. Está en `revisarPrecarga`, en `src/app.ts`.

## Botones de la barra: no se corren al reproducir · 30/12/2026

Arreglo de un renglón «para después» de la revisión en producción de los dos botones. En el celular, al tocar «▶ Observado», los botones bajaban 25 px, y un segundo toque en el mismo lugar caía fuera de «Pausar».

**Causas.** Se midieron con el Chromium de Playwright a 1280 px y de 390 a 700 px, en reposo, animando lo observado, animando el pronóstico y en pausa:

- El botón cambiaba de ancho al pasar a «❚❚ Pausar»: 11 px menos «Observado» y 24 px menos «Próximas 6 h». Así corría a los de al lado, también en escritorio.
- En el celular, según el ancho y el texto, la hora entraba al lado de los botones o no. La fila cambiaba de alto y los botones subían o bajaban hasta 25 px: de 412 a 460 px en el VPS y a 390 px en la Mac.

**Qué cambia:**

- Cada botón tiene sus dos caras, reproducir y pausar, en la misma celda, y la que no se ve guarda su lugar. El botón mide siempre lo de la cara más ancha. Los nombres accesibles no cambian.
- En el celular (hasta 700 px), la hora va siempre sola en la segunda línea.

**Archivos:** `src/timeline/control.ts`, `src/style.css` y `e2e/animacion-pronostico.spec.ts`.

**Pruebas:**

- Medido en los 8 anchos y los 4 estados: ningún botón se corre de costado ni cambia de tamaño. Tampoco se mueve desde el pie de la barra.
- e2e nueva, «los botones de la barra no se corren al reproducir ni al pausar», en escritorio y en el celular a 390 y 430 px. Contra el sitio publicado, con el código de antes, falla. Con el arreglo, pasa.
- Suite e2e completa con el Chromium de Playwright: 94 pasaron, 3 se saltearon a propósito y 3 fallaron.
  - Dos fallas venían de un cambio que se sacó: el lugar reservado para la atribución, que no bajaba. A 360 × 640 dejaba sin lugar a la cabecera del panel plegado.
  - La tercera, «satélite, pronóstico, modelo, punto, panel y «Acerca»» en escritorio, pasó al repetirla.
  - Las de `e2e/flujo.spec.ts` y la nueva pasan, sin ese cambio.
- Vitest, lint y compilación pasan.

### Para después

- En el celular la barra va arriba de la atribución del mapa, y la atribución pierde una línea cuando salen los rayos: en los cuadros sin ventana de rayos y al pasar al pronóstico. Ahí la barra baja 15 px a 390 px. Reservar el alto más grande le quita lugar al panel plegado a 360 × 640. Está en `prepararCelular`, en `src/ui/celular.ts`.

## Animación de las próximas 6 horas: dos botones con rótulo · 30/12/2026

Ajuste del «Paso 1» de la animación, pedido por el usuario después del despliegue. Con un solo ▶, a la vista no se sabía qué iba a reproducir. Al abrir la página, la hora elegida es observada, así que ▶ reproducía lo observado. Las decisiones del 24/12 no cambiaron.

**Qué hace:**

- El ▶ pasa a ser dos botones con el texto a la vista y el color de su tramo en la pista: «▶ Observado», en azul, y «▶ Próximas 6 h», en naranja.
- «▶ Observado» anima lo observado desde cualquier hora, como antes del paso 1.
- «▶ Próximas 6 h» en una hora de pronóstico hace lo mismo que antes. Desde lo observado pasa antes a la primera hora de pronóstico y anima las 6 siguientes. Con menos de 2 horas para animar queda deshabilitado, con el mismo rótulo.
- El botón de la animación que corre dice «❚❚ Pausar». Tocar el otro pausa esa animación y arranca la suya.
- Los nombres accesibles siguen igual y contienen el texto a la vista.
- En el celular (390 px) la hora elegida pasa a una segunda línea, debajo de los botones. La página no se ensancha.

**Archivos:** `src/timeline/control.ts`, `src/timeline/control.test.ts`, `src/style.css`, `e2e/animacion-pronostico.spec.ts` y el punto «Botón» del paso 1 en `PLAN.md`.

**Pruebas:**

- Vitest: 243 pruebas en 29 archivos. Las de los botones cubren los dos tramos, el botón deshabilitado, «Pausar» y que el nombre accesible contenga el texto a la vista.
- `e2e/animacion-pronostico.spec.ts` suma una prueba: desde lo observado, con el WRF de prueba, «▶ Próximas 6 h» recorre las 6 horas que siguen a la primera de pronóstico, en orden y durante 2 vueltas. Pide solo esas 6, una vez cada una.
- Suite e2e completa, en escritorio y celular: 95 pasaron y 3 se saltearon a propósito. Lint y compilación pasan.
- En el VPS no está Google Chrome. Las e2e corrieron con el Chromium de Playwright 161 (`chromium-headless-shell`), con una configuración temporal fuera del repo, que quita `channel: 'chrome'`.
- Capturas con ese Chromium contra la vista previa local, en 1280×800 y 390×844: al abrir, animando el pronóstico y en la última hora de la corrida.

**Revisado en producción** después del despliegue (`34844d8`), el 30/12 de 17:12 a 17:21 UTC, desde la Mac, con la corrida de las 06 UTC de ECMWF IFS y la de las 12 UTC del WRF. Los dos tamaños, 1280×800 y 390×844, se armaron en un marco sobre `/licencias-terceros.txt`, porque la ventana de Chrome no se dejó achicar. Todo pasa en los dos:

- Al abrir se ven «▶ Observado», en azul, y «▶ Próximas 6 h», en naranja. En el marco de 390, la hora queda en la segunda línea y la página mide 390 px de ancho.
- «▶ Próximas 6 h» al abrir, con la precipitación de ECMWF IFS: la barra pasa a la primera hora de pronóstico (mié 30, 15:00, 18:00 UTC) y los cuadros van de 16 a 21 h, en orden. Se registraron 5 vueltas en escritorio y 3 en el marco, y el encabezado coincide con la barra en todos los cuadros.
- Del toque al primer cuadro, 9,35 s en la primera pasada, en escritorio. Las otras dos pasadas usaron en parte la caché del navegador: 8,17 s en el marco y 4,67 s en escritorio. Al sexto cuadro, 42,2 s, 16,8 s y 10,3 s. Desde la segunda vuelta, 0,70 s por cuadro.
- Mientras espera, «▶ Próximas 6 h» ya dice «❚❚ Pausar» y el mapa muestra solo la base.
- Tocar el otro botón pausa la animación que corre y arranca la suya. De lo observado vuelve al pronóstico en menos de 0,2 s, porque las horas ya estaban bajadas. «❚❚ Pausar» deja los dos botones con su texto.
- Con el WRF, en la última hora de la corrida (sáb 2/1, 09:00), «▶ Próximas 6 h» queda deshabilitado y gris, con el título «No hay horas para animar en las próximas 6 h».
- La consola no tiene errores ni advertencias, y en la red no hubo respuestas con error. En el marco se cortaron 5 pedidos de una hora de ECMWF al pasar al WRF: son de la precarga.

### Para después

- Desde lo observado, «▶ Próximas 6 h» pasa a la primera hora de pronóstico, pero esa hora no se pide porque no se anima. Hasta que carga el primer cuadro, el mapa queda sin capa y el encabezado dice «Cargando» con esa hora. Pasa también si se toca el botón antes de que cargue la hora elegida. Está en `reproducirPronostico`, en `src/app.ts`.
  En producción se vio igual: el encabezado dice que carga las 15:00 y lo primero que baja es el archivo de las 16:00.
- Al cambiar de ECMWF IFS al WRF, «▶ Próximas 6 h» se deshabilita hasta 0,45 s y vuelve, porque mientras carga el modelo nuevo no hay tanda. Está en `dibujar`, en `src/app.ts`.

## Fase 8: compuerta del modelo propio medida como se publica · 28/12/2026

El usuario lo decidió con el relevamiento de la entrada de abajo: es la opción 3, la compuerta corregida con los métodos por hora.

- **Compuerta semanal del viento:**
  - Se mide en Rosario Aero sola, al comienzo y al final de cada día publicado: con los pronósticos del día N − 1 y con los del día N.
  - Los modelos se eligen con el 90 % de cobertura en las filas de entrenamiento de Rosario Aero. La publicación usa la misma regla.
  - En cada día se prueban cuatro métodos: el de la etapa A (regresión en los días 1 a 3, promedio en los días 4 a 7), `sesgo_hora`, `ocf` y `regresion_hora`. Queda el más simple que pasa. Si ninguno pasa, el día no se publica.
  - Para pasar, los dos bordes tienen que tener los mismos meses, y el método le tiene que ganar al mejor modelo solo en todos los meses de los dos bordes.
- **Día 0:** `trabajos.propio bajar` suma un pedido por semana con el día 0 de Rosario Aero y los 9 modelos juntos. La primera corrida bajó del 23/12 al 27/12.
- **Publicación:**
  - El ajuste pasa a la versión 2. Cada día trae 24 constantes y 24 juegos de pesos, uno por hora UTC.
  - `propio publicar` y `propio_mapa` aplican los coeficientes de la hora de validez y siguen leyendo la versión 1.
  - La compuerta del traslado se mide como antes, con el método elegido.
- **Sitio:**
  - El panel, el mapa, el encabezado y «Acerca de» leen las versiones 1 y 2 y explican la compuerta nueva.
  - Hay tres nombres de método nuevos: «Promedio con sesgo por hora», «Promedio con sesgo y pesos por hora» y «Regresión con constante por hora».
  - Lo que cambia con la hora se muestra como rango.
- **Control:** la compuerta nueva se corrió con los meses cerrados hasta 2026-11. Dio lo mismo que las filas de viento de Rosario Aero en los CSV del estudio: 56 filas (una por día, método y borde). En la mejora media, la diferencia más grande fue de 5e-05, por redondeo.
- **Corrida a mano del 28/12, a las 21:35 UTC:** dio lo mismo que el control.
  - Pasan 5 días: el 3 con `regresion_hora`, el 4 y el 5 con `ocf`, el 6 con `regresion_hora` y el 7 con `sesgo_hora`. Los días 1 y 2 no pasan.
  - El traslado pasa en los días 4, 5 y 7. En el día 6 gana 29 de 30 meses.
  - En el panel pasan los días 3 a 7; antes pasaban los 7. En el mapa pasan los días 4, 5 y 7; antes, los días 4 a 7.
  - Hay 25 336 filas del día 0, 120 nuevas.
- **Publicación del 28/12:**
  - En la corrida a mano, el paso `propio publicar` falló: Open-Meteo respondió 429 al pedido del pronóstico, desde la máquina de GitHub. El ajuste ya estaba guardado. A las 22:18 UTC lo publicó la corrida programada de «Modelo propio», en `propio/rosario.json` y `propio/mapa/ultimo.json`.
  - Con las corridas de las 12 UTC, el panel tiene horas en los días 3 a 6; el día 7 pasa, pero la corrida más vieja no llega. El mapa tiene archivos en los días 4 y 5.
  - En el sitio publicado, con el Chromium de Playwright, el panel muestra los días 3 a 7 con los métodos nuevos y el mapa muestra el día 4 con la compuerta nueva, sin errores en la página.
  - La prueba de red `test_la_celda_de_rosario_publicada_es_la_cuenta_del_panel` pasa: en la primera y la última hora del mapa, la celda de Rosario es la cuenta del panel.
- **Open-Meteo:**
  - Desde GitHub: 1 llamada para el día 0 en la corrida a mano, y el pedido que volvió con 429.
  - Desde el VPS: 15 llamadas de la prueba de red y las de una carga del sitio publicado. Quedaron en el contador compartido.
- **Pruebas:**
  - tiempogl-trabajos: 194 pruebas pasan.
  - Sitio: pasan el lint, 242 pruebas de Vitest, la compilación y 14 pruebas de Playwright (`propio`, `propio-mapa` y `acerca`, en escritorio y celular).
  - En el VPS no hay Chrome, así que Playwright corrió con su propio Chromium.
- **Commits:** sitio `0936059`; tiempogl-trabajos `8eb4b74`.
- **Para después:**
  - La compuerta del traslado elige los modelos con las 7 estaciones y con la cobertura de entrenamiento y prueba. Los coeficientes publicados usan los modelos elegidos en Rosario Aero sola. El código está en `estudio/ajuste.py`, `traslado`.
  - `red.pedir` no reintenta un 429 de Open-Meteo. El código está en `trabajos/red.py`.

## Fase 8: relevamiento de modelos con la medición corregida · 28/12/2026

Estudio aparte, pedido por el usuario a partir del punto 4.1 de la revisión. No cambia el sitio, la compuerta semanal ni lo que se publica: eso lo decide el usuario con el informe.

- **Informe:** `docs/relevamiento-modelos.md`. Código y CSV en `estudio/relevamiento/` y `resultados/relevamiento/` de tiempogl-trabajos, commits `26c280f` y `34fa8ae`. El ajuste de los lunes no usaba ese código; desde la entrada de arriba, lo usa.
- **Medición corregida:** el día publicado en sus dos bordes, cada estación sola y los modelos elegidos solo con el entrenamiento. Con los valores por defecto da lo mismo que la etapa A.
- **Resultado:**
  - El viento que se publica hoy en Rosario Aero no pasa la compuerta en ningún día con la medición corregida.
  - En viento, en Rosario Aero, en cada día de 3 a 7 pasa al menos uno de los candidatos que corrigen el sesgo por hora del día. Ninguno pasa los 5 días: `regresion_hora` pasa 4.
  - En temperatura, lluvia, ráfagas y tormentas no pasa ningún método.
- **Open-Meteo:** 355 llamadas: 353 para el día 0 de Rosario Aero y 2 de prueba. Quedaron en el contador compartido.
- **Pruebas:** 23 pruebas nuevas en tiempogl-trabajos, que pasan. En el sitio no cambió código: lint, 239 pruebas de Vitest y compilación pasan.

## Animación de las próximas 6 horas de pronóstico · 28/12/2026

Cambio aparte: el «Paso 1» de «Cambio aparte: animación del pronóstico con datos por zona», en `PLAN.md`. En el mismo cambio se arreglaron los hallazgos 4.2 y 4.6 de `docs/revision-2026-12-28.md`, porque rompían la animación. Las decisiones del 24/12 no cambiaron.

**Criterio de aceptación cumplido:** `e2e/animacion-pronostico.spec.ts`, en escritorio y celular, reproduce con el WRF de prueba y con la precipitación real de ECMWF IFS. Recorre las 6 horas en orden y sin huecos durante 2 vueltas. El encabezado de cada cuadro coincide con la validez de la capa y con la hora de la barra. Todo lo pedido cae entre H y H+6, ningún rango de un `.om` se pide dos veces y la segunda vuelta no pide nada. En la última hora del WRF, el botón queda deshabilitado.

**Qué hace:**

- En una hora de pronóstico, ▶ dice «Reproducir las próximas 6 h». Anima las horas que elige la precarga, de H+1 a H+6, y vuelve a H+1. En lo observado sigue como antes.
- Con menos de 2 cuadros, el botón queda deshabilitado con «No hay horas para animar en las próximas 6 h».
- Cada cuadro espera a que la precarga termine su archivo y a que la capa oculta cargue. La barra, el encabezado y la capa cambian juntos, con al menos 700 ms por cuadro. Mientras se reproduce, la tanda de la precarga queda anclada.
- Si falla un archivo o la capa, la animación se pausa y el encabezado dice qué hora no cargó y por qué.
- Pausan ‹ ›, el deslizador, otro modelo, otra capa, el satélite, una corrida nueva o que la hora salga del eje. Al pausar queda el cuadro que se ve y vuelve la precarga normal. El refresco de cada minuto no corta la animación mientras los cuadros sigan valiendo.
- Parpadeo: se vio en Chrome. Justo después del cambio de capa, solo se veía el mapa base. La capa nueva ahora entra sin la transición de opacidad de MapLibre, también en el paso a paso a mano. Resuelve el primer renglón «para después» de la precarga del 22/12.

**Hallazgos de la revisión:**

- 4.2: una hora que no carga ya no pasa a visible. `revisarPendiente` no cambia la capa si hubo un error, y volver a pedir la misma hora no borra el aviso.
- 4.6: en `src/layers/rejillas.ts`, cada bajada tiene su propio corte. Cortar la precarga ya no corta una bajada que también espera la capa. Si nadie más la espera, se corta y se vuelve a pedir la próxima vez.

**Archivos:** `src/map/animacion.ts` (nuevo, sin DOM), `src/map/precarga.ts` (`esperar(archivo)`), `src/map/pronostico.ts` (`preparar` y `soltar`), `src/layers/rejillas.ts`, `src/timeline/control.ts` y `src/app.ts`. No hay constantes nuevas: los 700 ms son los de lo observado.

**Pruebas:**

- Vitest: 239 pruebas en 29 archivos. Suman los cuadros con paso de 1, 3 y 6 h, el cambio de paso a las 90 h, el final de la corrida, el corte de 5 días y el botón. También la animación con un reloj falso, `esperar` de la precarga, `preparar` y `soltar`, y 4.2 y 4.6. Sin los arreglos, las pruebas de 4.2 y 4.6 fallan.
- `e2e/animacion-pronostico.spec.ts`: 4 de 4 en escritorio y celular. La cuarta hace fallar H+3 del WRF de prueba: la animación se pausa en H+2 con el aviso, y al pasar a H+3 la capa sigue en H+2 (4.2). `e2e/precarga.spec.ts` y `e2e/pronostico.spec.ts` ahora vuelven a lo observado con el deslizador.
- Suite e2e completa, en escritorio y celular: 92 pasaron, 3 se saltearon a propósito y 1 falló. La que falló es la precarga con el satélite en celular: pidió un archivo de más, como en la etapa B de la Fase 8. Sola, pasó 5 de 5. Lint y compilación pasan.

**Revisado en Chrome** contra la vista previa local, en escritorio (1280×800) y en un marco de 390×844:

- Paso de 1 h, con la precipitación de ECMWF IFS y la temperatura de GFS y del WRF: 2 vueltas en orden y el encabezado igual a la barra en cada cuadro. Desde la segunda vuelta, unos 750 ms por cuadro y ningún pedido. La primera vuelta va al ritmo de las bajadas: con GFS, unos 10 s por hora.
- Paso de 3 h, con ECMWF IFS en escritorio y con GFS en el marco: 2 cuadros y ningún pedido en la segunda vuelta.
- El botón está deshabilitado en la última hora del WRF y en la anterior. 6 horas antes, está habilitado.
- Nubosidad de ECMWF IFS, en escritorio: unos 17 s por hora en la primera vuelta y 456 pedidos para 7 horas, unos 65 bloques por hora, cerca de los 450 del plan. La segunda vuelta no pidió nada.
- Sin parpadeo entre cuadros. 90 s seguidos de animación, unos 115 cuadros, y el mapa sigue dibujando.

**Revisado en producción** después del despliegue (`40d3c55`), el 28/12 de 20:21 a 20:36 UTC, desde la Mac, con la corrida de las 12 UTC de los tres modelos. En escritorio (1280×800) y en un marco de 390×844:

- Paso de 1 h, con la precipitación de ECMWF IFS y la temperatura de GFS y del WRF: 2 vueltas en orden, de H+1 a H+6, y en cada cuadro el encabezado igual a la validez de la capa y a la barra. En la segunda vuelta, de 701 a 707 ms por cuadro y ningún pedido. En la primera, GFS tardó de 9,4 a 11,8 s por hora, con 36 o 37 pedidos.
- Paso de 3 h, con GFS después de las 120 h: 2 cuadros, de 701 a 704 ms en la segunda vuelta y ningún pedido.
- El botón está deshabilitado en la última hora del WRF y en la anterior, y habilitado 2 y 6 horas antes.
- Nubosidad de ECMWF IFS: 461 pedidos `.om` para 7 horas en escritorio y 448 en el marco, cerca de los 450 del plan. De 16 a 20 s por hora en la primera vuelta y ningún pedido en la segunda.
- Al pausar, en las 10 animaciones, queda el cuadro que se ve y el botón vuelve a «Reproducir las próximas 6 h». La consola no tiene errores.
- En el marco, `webglcontextlost` no se disparó en 5 animaciones, nubosidad incluida. En la revisión local se había perdido una vez, en un marco armado sobre la página con el sitio abierto: dos mapas en la misma pestaña. No se repitió.
- Al mover el deslizador con una precarga en curso quedan pedidos `.om` cortados: 17 con ECMWF y 31 o 32 con GFS. Son los de la precarga, como en la entrada del 22/12.

### Para después

- En la primera vuelta, mientras espera una bajada lenta, nada dice que está esperando: el botón dice «Pausar» y el cuadro no cambia. Con la nubosidad de ECMWF IFS son unos 17 s. Está en `src/app.ts`.

## Revisión del código y textos del modelo propio · 28/12/2026

No es una fase de `PLAN.md`: es una revisión pedida por el usuario y la corrección de textos que salió de ella.

- **Revisión:** todo el código de los dos repositorios. El resultado completo está en `docs/revision-2026-12-28.md`.
- **Hallazgo principal (4.1 de la revisión):** la compuerta del modelo propio no mide lo que se publica.
  - Mide las 7 estaciones juntas, con pronósticos emitidos N × 24 h antes.
  - Se publica con los pesos de Rosario Aero, y el «día N» publicado se cuenta desde la corrida más vieja de las entradas.
- **Decisión del usuario:** el modelo propio sigue a la vista y los textos dicen lo que se midió. No cambia el cálculo, la compuerta ni lo que se muestra.
- **Textos corregidos:**
  - Panel: el título de cada celda, la leyenda de la tabla, la nota de la compuerta y una nota nueva, «Lo que la compuerta no mide».
  - «Acerca de los datos»: la compuerta, lo que no mide, el «día N» de lo que se muestra y los límites del mapa.
  - Mapa: el detalle plegado del encabezado y el motivo de un día que no pasa la compuerta del panel. Los dos decían «en Rosario Aero», que no es lo que se midió.
- **Pruebas:** lint, 209 pruebas de Vitest y compilación pasan. Las pruebas e2e de «Acerca», del modelo propio y del modelo propio en el mapa pasan 14 de 14, en escritorio y celular. La suite e2e completa no se corrió de nuevo.
- **Revisado en Chrome** contra el servidor local, con los datos publicados, en escritorio y celular: el panel, «Acerca» y el encabezado del mapa en una hora del día 4.
- **Para después, en sesiones aparte:** la animación de las próximas 6 h (`PLAN.md`, «Paso 1»), el relevamiento de modelos con la medición corregida (en tiempogl-trabajos) y la Fase 9.

## Fase 8, etapa D: capa propia en el mapa · cerrada el 28/12/2026

**Criterio de aceptación cumplido:** en tiempogl-trabajos, `tests/test_propio_mapa_publicado.py` (con red) comprueba que, en Rosario Aero, el valor de cada uno de los 9 modelos leído de los archivos de grilla de S3 es igual al de la API de corridas sueltas, y que la celda publicada de Rosario Aero da lo mismo que la fórmula del panel con los valores de la API (diferencias de 0,003 a 0,012 km/h). `tests/test_propio_mapa.py::test_un_dia_que_no_pasa_la_compuerta_de_traslado_no_se_publica` (sin red) comprueba que un día que no pasa la compuerta de traslado no trae archivos. En el sitio, `e2e/propio-mapa.spec.ts` comprueba que la capa propia no es la de entrada, que no dibuja nada en los días que no pasan, a otras horas ni fuera de la zona, y que las capas de viento de ECMWF IFS y GFS andan.

Plan aprobado el 24/12. El 27/12, el tramo 1 frenó por su regla: los días 1 a 3 no pasan la compuerta de traslado. Se siguió solo con los días 4 a 7. Es la misma excepción a «no se generan pronósticos» que la etapa C: va rotulado «Modelo propio (experimental)» y «Cálculo propio», al lado de las fuentes, y nunca es el modelo de entrada.

**Qué dibuja.** El viento medio a 10 m del modelo propio sobre la zona de las 7 estaciones (Rosario Aero, Sauce Viejo, Paraná, Venado Tuerto, Marcos Juárez, Junín y Gualeguaychú), con unos 25 km de margen: 43 × 35 celdas de 0,1°, con el centro de una celda sobre Rosario Aero. Cada celda toma, de cada modelo, el valor de su celda más cercana, sin mezclar celdas, y aplica la fórmula del panel para ese día. Solo a las 00, 06, 12 y 18 UTC, las horas que traen los 9 modelos. Fuera de la zona no hay valor.

### Tramos

- **1. Compuerta de traslado** (`estudio/ajuste.py` en tiempogl-trabajos): para cada mes de prueba, los pesos ajustados en Rosario Aero, aplicados en las otras 6 estaciones, contra el mejor modelo solo de esas estaciones. Días 1 a 3: le ganan en 23, 28 y 28 de 30 meses, con peores meses de −1,87 %, −0,74 % y −2,11 %: no pasan. Días 4 a 7: 30 de 30, con mejoras medias del 5,9 % al 9,3 %.
- **2. Trabajo** (`fc20647` en tiempogl-trabajos):
  - `trabajos/propio_mapa.py`, en los mismos flujos que `propio.py` (cada 6 h y después del ajuste del lunes). Lee de `openmeteo.s3.amazonaws.com` la última corrida completa de cada modelo, solo el rectángulo de la zona, con un lector propio de rangos HTTP para `omfiles` 1.2.0 (GPL-2.0). Publica en el bucket `tiempogl` un archivo por hora en `propio/mapa/AAAA/MM/DD/HHMMZ/` con el formato del WRF en grados, y el índice `propio/mapa/ultimo.json` al final. Si no cambió ninguna corrida de entrada ni el ajuste, no publica.
  - La compuerta de traslado entra en cada día del ajuste semanal (`traslado`, `enMapa`). Un día con `enMapa: false` no trae archivos.
  - Primera publicación, el 27/12 a las 21:14 UTC, con el ajuste nuevo (entrenamiento del 28/09 al 26/12): 10 horas, de los días 4 a 6. El día 7 no tiene horas: alguna entrada no llega.
  - La regla de R2 `propio-mapa-3-dias` borra `propio/mapa/` a los 3 días, como las de `rayos/` y `wrf/`. Se agregó el 28/12 desde el panel de Cloudflare: ni la clave del trabajo ni el token de Cloudflare pueden cambiar las reglas del bucket. Cada publicación ocupa unos 20 KB.
- **3. Sitio:**
  - Capa «Viento» en el mapa, la última del selector. ECMWF IFS y GFS 0,13° la dibujan con la librería, que calcula la velocidad desde u y v: sus `latest.json` no listan `wind_speed_10m`. El WRF dice que no la trae.
  - «Modelo propio (experimental)», cuarta opción del selector de modelos. Con otra capa, dice que solo calcula el viento. Con el viento, dibuja la grilla con el protocolo `propio://`, con el mismo código que el WRF (`src/layers/rejillas.ts`, que reemplaza a `wrf.ts`), y la escala de Open-Meteo.
  - Encabezado con la etiqueta «Cálculo propio», el día de anticipación, el método, el período de ajuste, las corridas de entrada y la hora de publicación. Plegados, los modelos y las compuertas. En las horas sin valor dice por qué: otra hora UTC, un día que no pasa la compuerta de traslado o la de Rosario Aero, más allá del día 7 o un ajuste vencido.
  - El eje del modelo propio tiene todas las horas de los 7 días; solo se piden y se precargan las publicadas. `src/sources/propio-mapa.ts` lee el índice; la dirección sigue solo en `src/sources/trabajos.ts`. Atribución propia en los créditos del mapa.
  - Aviso de fuentes: «viento en el mapa» dentro de «Modelo propio», caída si el índice no responde y vieja con más de 12 h, como el panel. El panel, en otro punto o con la capa propia, dice que muestra el modelo propio solo en Rosario Aero.
  - «Acerca de los datos»: sección «En el mapa» dentro de la del modelo propio, y el viento de ECMWF y GFS en la de capas.
- **4. Pruebas:**
  - En tiempogl-trabajos: 110 con pytest, sin red. Con red, las 9 de S3 contra la API y la de la celda publicada contra la fórmula del panel.
  - En el sitio, Vitest: 209 pruebas en 27 archivos. Suman la grilla en grados, la lectura del índice, las URLs y los motivos de las horas sin valor.
  - `e2e/propio-mapa.spec.ts`: 6 de 6 en escritorio y celular. Suite e2e completa, en escritorio y celular: 85 pasaron y 3 se saltearon a propósito (son solo del celular). Después, con el arreglo de la hora de carpeta y «Acerca», las del modelo propio y «Acerca» pasaron 8 de 8. Lint y compilación pasan.
- **Revisado en Chrome** contra el servidor local, con el índice y los archivos reales de las 21:14 UTC: la capa propia no es la de entrada; a las 12 UTC del 30/12 dibuja el rectángulo celda por celda, con el encabezado completo, y el valor de la capa en el punto del panel (3,79 m/s) es el de su celda en el archivo publicado. Una hora después, en el día 2 y al final del día 7, el encabezado dice por qué no hay valor. En un marco de 500 px de ancho, el encabezado plegado ocupa 188 px. La revisión encontró un error que las pruebas no veían: el índice trae la publicación con segundos y la carpeta solo con minutos, así que el encabezado quedaba corto y la precarga se cancelaba. Ahora la hora de corrida sale de la carpeta, y la prueba e2e publica con segundos y comprueba la precarga. Con la red de ese momento, a unas 70 h, GFS tardó 30 s con el viento y 26 s con la temperatura; ECMWF IFS, más de 60 s con el viento y 44 s con la temperatura. El viento lee dos componentes y tarda algo más; todas las capas de Open-Meteo estaban lentas.
- **Revisado en producción** después del despliegue (`47163ce`), con la publicación de las 21:14 UTC: la página va aislada y sin errores en la consola; ECMWF IFS sigue siendo el modelo de entrada; a las 12 UTC del 30/12 el modelo propio dibuja el día 4 con el encabezado completo, y el valor en el punto del panel (3,79 m/s, 14 km/h) es el del archivo. A las 13 UTC del 28/12 dice que el día 2 no pasa la compuerta de traslado (28 de 30 meses); a las 13 UTC del 30/12, que solo se calcula a las 00, 06, 12 y 18 UTC. El viento de ECMWF IFS a las 18 UTC del 30/12 cargó en 42,7 s, sin error, y la capa y el panel dan 24 km/h. «Acerca» tiene la sección nueva. La corrida programada de las 22:18 UTC, la primera con el paso del mapa, publicó `propio/mapa/2026/12/27/2218Z` en 15 s: 16 horas, cuatro por cada día del 4 al 7, sin modelos faltantes.
- **Fuentes:** `docs/spike.md`, punto 19: los modelos de entrada en los archivos de S3, la lectura lenta y cómo se resolvió, y el viento por componentes.

## Fase 8, etapa C: modelo propio por punto · cerrada el 24/12/2026

**Criterio de aceptación cumplido:** `tests/test_ajuste.py::test_un_dia_que_deja_de_pasar_la_compuerta_no_se_publica`, en tiempogl-trabajos, corre el ajuste con datos sintéticos en los que un día deja de ganarle al mejor modelo solo en un mes. Ese día queda con `pasa: false` y la publicación no trae sus horas. Del lado del sitio, `e2e/propio.spec.ts` sirve un archivo con los días 4 a 7 fuera de la compuerta pero con horas y valores para los 7 días: el panel muestra solo los días 1 a 3. El sitio decide con la compuerta, no con las horas que trae el archivo.

Plan aprobado el 24/12. Es la única excepción a «no se generan pronósticos» de CLAUDE.md: va rotulado como «Modelo propio (experimental)», al lado de las fuentes y nunca en su lugar, y no es el modelo por defecto.

**Qué calcula.** El viento medio a 10 m (`wind_speed_10m`) en Rosario Aero (SAAR), en km/h, hora por hora, hasta 7 días. Usa la única variable que pasó la compuerta en la etapa A ([`docs/fase8-etapa-a.md`](fase8-etapa-a.md)). Las entradas son 9 modelos globales de Open-Meteo: ECMWF IFS 0,25° y 9 km, ECMWF AIFS, GFS, ICON, GEM, JMA GSM, ARPEGE y CMA GRAPES. UKMO queda afuera: su licencia CC BY-SA pasaría al resultado.

**Método.** En los días 1 a 3, una regresión con pesos no negativos, ajustada con los últimos 90 días de Rosario Aero. En los días 4 a 7, el promedio simple. Entran a cada día los modelos con al menos 90 % de las horas de entrenamiento en las 7 estaciones. «Día N» se cuenta desde la corrida más vieja de las entradas, redondeado hacia arriba. Cada modelo entra solo con su última corrida, cortada donde termina (`data_end_time` menos un paso, de `meta.json`). Si falta una entrada en una hora, esa hora queda sin valor.

### Tramos

- **1. Trabajos** (`4d83b4a` en tiempogl-trabajos):
  - `estudio/ajuste.py` y `.github/workflows/propio-ajuste.yml`, cada lunes a las 08:30 UTC. Suma al crudo los días nuevos de viento de los pronósticos pasados, rearma los pares, repite la compuerta con el método fijo de cada día en los meses cerrados y rehace el ajuste. Guarda el ajuste en `tiempogl-crudo`, en `propio/viento/`.
  - `trabajos/propio.py` y `.github/workflows/propio.yml`, a las 04:15, 10:15, 16:15 y 22:15 UTC. Lee `meta.json` de los 9 modelos y hace una sola llamada a la API de pronóstico. Publica `propio/rosario.json` en el bucket `tiempogl`. Cada hora lleva su día, su valor y la corrida y el valor de cada entrada. Un día que no pasa la compuerta no trae horas. Con un ajuste de más de 15 días, no trae ninguna.
  - Primer ajuste, el 24/12, con entrenamiento del 25/09 al 23/12: los 7 días pasan en los 30 meses, de junio de 2024 a noviembre de 2026. La mejora media contra el mejor modelo solo va del 5,8 % al 9,3 %, según el día. La corrida a mano del flujo semanal en GitHub dio el mismo ajuste: los mismos modelos, pesos, constantes y compuerta.
- **2. Sitio:**
  - Pestaña «Viento» en el panel, con ECMWF IFS, GFS e ICON. No está en el mapa. El WRF queda «sin dato»: el trabajo programado copia solo lluvia y temperatura.
  - Con el punto en Rosario y el viento, la columna «Propio» en la tabla, con su leyenda en el título de la tabla, y una línea punteada en el gráfico. Cada celda dice, al pasar el mouse, el día y las corridas de entrada. Las fuentes del panel suman una línea con la hora de publicación.
  - Abajo, el bloque «Modelo propio (experimental) · cálculo de este sitio»: la mejora de cada día contra el mejor modelo solo, en promedio y en el peor mes; los modelos y pesos de cada día, plegados; el entrenamiento, la compuerta, la hora del último ajuste, la de publicación y las corridas de entrada. En otro punto, una línea dice que se calcula solo para Rosario Aero.
  - `src/sources/propio.ts` lee el archivo. La dirección sigue solo en `src/sources/trabajos.ts`. Se pide recién cuando el panel lo muestra, y después cada hora. `src/point/archivo.ts` junta lo que comparten la verificación y el modelo propio.
  - Aviso de fuentes: suma «Modelo propio (cálculo de este sitio)». Caída si no responde; vieja si la última publicación tiene más de 12 h. Se avisa solo mientras el panel lo muestra.
  - «Acerca de los datos»: sección «Modelo propio (experimental)», con entradas, método, compuerta, frecuencia y límites. El punto de «Límites» sobre no generar pronósticos nombra la excepción.
- **3. Pruebas:**
  - En tiempogl-trabajos: 97 con pytest, sin red. Entre ellas, la de aceptación y la que comprueba que los pesos del ajuste son los de `predecir_continua` de la etapa A.
  - En el sitio, Vitest: 195 pruebas en 26 archivos. Entre ellas, la lectura del archivo publicado (copiado en `src/sources/propio.ejemplo.json`), las horas que se muestran según la compuerta y el ajuste vigente, los textos y los avisos de caída y de vieja.
  - `e2e/propio.spec.ts`: la columna aparece en Rosario con el viento y solo en los días que pasan; no aparece con otra variable ni en otro punto; el aviso de fuentes dice «caída» o «vieja» solo mientras se muestra. 6 de 6 en escritorio y celular. «Acerca» suma los textos nuevos.
  - Suite e2e completa, en escritorio y celular: 79 pasaron y 3 se saltearon a propósito (son solo del celular). Después de acortar el encabezado de la columna y partir la tabla de mejoras, las pruebas del modelo propio, «Acerca», el panel y la verificación pasaron 20 de 20. Con la línea de corridas de entrada, las del modelo propio, 6 de 6. Lint y compilación pasan.
- **Revisado en Chrome** contra el servidor local, con el archivo real: en escritorio, la tabla con la columna nueva entra en el panel sin desplazarse de costado. Para eso, con la columna del modelo propio, los encabezados de los modelos pueden ir en dos líneas. La línea punteada se distingue de las otras. En un marco de 390×800 la tabla también entra.
- **Revisado en producción** después del despliegue (`092879f`), en escritorio y en un marco de 390×844: las 110 celdas con valor son iguales a las del archivo publicado a las 16:40 UTC, todas de días que pasan la compuerta, y la tabla entra sin desplazarse de costado. La línea de corridas de entrada dice «GEM 24/12 00 UTC; el resto 24/12 06 UTC». La página va aislada, sin errores en la consola, «Acerca» tiene la sección nueva y el aviso de fuentes quedó oculto.
- **Fuentes:** `docs/spike.md`, punto 18: el dominio de `meta.json` de cada modelo de entrada y dónde termina cada corrida.

## Fase 8, etapa B: verificación en el sitio · cerrada el 24/12/2026

**Criterio de aceptación cumplido:** `tests/test_verificacion_publicada.py`, en tiempogl-trabajos, baja el archivo que lee el panel y recalcula uno de sus valores desde las fuentes: el error de ECMWF IFS a 1 día en 30 días. Para eso pide de nuevo a Open-Meteo los pronósticos pasados y al SMN el dato horario. Lee las fuentes con el código del estudio de la etapa A, no con el del trabajo. Coinciden los casos, el error medio absoluto y el sesgo. Pasó el 24/12, con el cálculo de las 14:25 UTC. `e2e/verificacion.spec.ts` comprueba que el panel y el aviso de confianza muestran los números de ese archivo.

Plan aprobado el 24/12. No genera pronósticos: mide el error de los modelos que el sitio ya muestra.

**Qué se mide.** La temperatura de la estación Rosario Aero (SAAR), del dato horario del SMN. Los modelos del panel: ECMWF IFS (`ecmwf_ifs`), GFS (`ncep_gfs013`) e ICON (`dwd_icon`). Para cada uno: error medio absoluto y sesgo (pronóstico menos observado) a 1 a 7 días de anticipación, en los últimos 30 y 90 días cerrados en UTC. «Día N» es lo que el modelo daba N × 24 h antes de cada hora, de los pronósticos pasados de Open-Meteo. ICON no trae el día 7: queda «sin dato».

### Tramos

- **1. Trabajo** (`trabajos/verificacion.py`, `2803b31` en tiempogl-trabajos): corre a las 07:10 y 13:10 UTC. Baja de Open-Meteo los días cerrados que faltan y los guarda en `tiempogl-crudo`. Lee el dato horario del SMN que guarda el archivador. Publica `verificacion/rosario.json` en el bucket `tiempogl`. Con los pares de la etapa A, los errores del 24/11 al 22/12 coinciden exactamente.
- **2. Sitio:**
  - `src/sources/verificacion.ts` lee el archivo. La dirección sigue solo en `src/sources/trabajos.ts`. El archivo se pide recién cuando algo lo muestra, y después cada 6 h (5 min si falló).
  - Panel: con el punto en Rosario y la pestaña Temperatura, la tabla «Error reciente en Rosario Aero · cálculo de este sitio»: una fila por día, una columna por modelo, y en cada celda el error medio absoluto y, entre paréntesis, el sesgo. Botones de 30 y 90 días. Abajo: período, casos, método, fuentes con licencia y hora del cálculo. En otro punto, una línea dice que se mide solo en Rosario Aero.
  - Aviso de confianza: con la temperatura de ECMWF IFS o GFS en el mapa, suma una frase con el error a 90 días del día de anticipación de la hora válida, redondeado hacia arriba (30 h es el día 2). Más allá del día 7 usa el 7 y lo dice. Los cortes de 48 h y 5 días no cambian. Con el WRF o con otra variable, el aviso queda como estaba.
  - Aviso de fuentes: suma «Verificación en Rosario Aero». Caída si no responde; vieja si el último cálculo tiene más de 2 días. Se avisa solo mientras el panel desplegado o el aviso de confianza la muestran.
  - «Acerca de los datos»: sección «Verificación en Rosario Aero», con fuentes, método y límites, la licencia del dato horario del SMN y la regla de «vieja». El texto sobre los cortes del aviso ahora remite a la verificación, en lugar de decir que nada mide el acierto de los modelos.
- **3. Pruebas:**
  - En tiempogl-trabajos: 77 con pytest sin red, más la de aceptación con `-m red`, que pasó el 24/12 en 41 s.
  - En el sitio, Vitest: 178 pruebas en 24 archivos. Entre ellas, la lectura del archivo publicado (copiado en `src/sources/verificacion.ejemplo.json`), el día de anticipación en sus bordes (24 h es el día 1; 24 h y 1 min, el día 2), la frase del aviso, los reintentos y el aviso de «vieja».
  - `e2e/verificacion.spec.ts`, con una copia del archivo publicado: la tabla aparece en Rosario con los números del archivo, cambia con 30 días y en otro punto deja una línea; el aviso suma el número con ECMWF IFS y GFS y no con el WRF ni con la lluvia; el aviso de fuentes dice «caída» o «vieja» solo mientras se muestra la verificación. 8 de 8 en escritorio y celular. `e2e/flujo.spec.ts` suma un celular de 360×640 con la temperatura de GFS más allá de 7 días, el encabezado más alto: ningún panel tapa a otro.
  - Suite e2e completa, en escritorio y celular: 69 pasaron, 2 se saltearon a propósito y 3 fallaron. Dos, la comparación del panel con la API, porque las columnas de la tabla nueva usaban el mismo atributo `data-dominio` que buscan esas pruebas: ahora usan `data-modelo`. La tercera, la precarga con el satélite en celular, pidió un archivo de más una vez. Al repetirlas, las pruebas del panel, de la precarga y de la verificación pasaron 18 de 18. Lint y compilación pasan.
- **Revisado en Chrome** contra la vista previa local, con el archivo real: en escritorio (1280×800), la tabla de Rosario muestra los valores publicados, y con la temperatura de ECMWF IFS a 30 h el aviso dice 1,4 °C a 2 días. En un celular de 390×844 (un marco de ese tamaño), la tabla entra sin desplazarse de costado, y el encabezado con la frase nueva no tapa nada. El aviso de fuentes quedó oculto.
- **Revisado en producción** después del despliegue (`4abf835`), en escritorio y en un marco de 390×844: las 21 celdas de 90 días son iguales a las del archivo publicado, calculado a las 14:25 UTC. Con la temperatura de GFS a 30 h, el aviso dice 2,0 °C a 2 días. La página va aislada, «Acerca» tiene la sección nueva y el aviso de fuentes quedó oculto.

### Para después

- La lluvia de 6 h en la tabla, desde los partes SYNOP.

## Fase 8, etapa A: estudio con datos pasados · cerrada el 24/12/2026

**Criterio de aceptación cumplido:** [`docs/fase8-etapa-a.md`](fase8-etapa-a.md) dice, por variable y día de anticipación, si algún método pasa la compuerta y por cuánto. El viento pasa en los 7 días: regresión con pesos no negativos en los días 1 a 3 y promedio simple en los días 4 a 7. Temperatura, lluvia, ráfagas y tormentas no pasan en ningún día.

Plan aprobado el 23/12: la etapa A más un archivador diario. Las etapas B y C se planean después de este informe. La D queda afuera. Esta etapa no genera pronósticos ni toca el sitio: las combinaciones de modelos se calculan solo en el estudio, para medirlas.

**Arquitectura.** El código está en [tiempogl-trabajos](https://github.com/guillermoleale/tiempogl-trabajos): `trabajos/archivo.py` y `trabajos/pasado.py` bajan, y `estudio/` arma los pares y mide. Lo crudo va al bucket R2 privado `tiempogl-crudo`, tal como vino de cada fuente. La clave de R2 del trabajo programado suma ese bucket; sigue en el llavero de la Mac y en los secretos del repositorio de trabajos. El estudio usa pandas, pyarrow y scipy, sin scikit-learn. PLAN.md registra estos cambios.

### Tramos

- **1. Fuentes y licencias** (`f476895`): `docs/spike.md`, punto 16. Se pueden publicar resultados calculados con estos datos, citando las fuentes. Queda sin confirmar el INA, que esta etapa no usa.
- **2. Archivador diario** (`trabajos/archivo.py`, `e60e230`): corre a las 00:40, 06:40, 12:40 y 18:40 UTC. Guarda lo que después no se recupera: los rayos del GLM a menos de 100 km de alguna estación, las observaciones de los días cerrados, la corrida de las 00 UTC de GFS de 16 días y la probabilidad de lluvia de ECMWF. Las corridas del 23/12 a las 16:52 y 18:44 UTC y del 24/12 a las 00:50 UTC terminaron bien.
- **3. Bajada del pasado** (`trabajos/pasado.py`): del 01/02/2024 al 22/12/2026, en las 7 estaciones. Open-Meteo: 10 modelos, días 1 a 7, 196 archivos. SMN: 1.056 archivos; OGIMET: 245; IEM: 3. El archivador suma los días siguientes. Las llamadas a Open-Meteo se anotan antes de cada pedido y no pasan de 9.000 por día UTC. Empezó en GitHub Actions; desde GitHub, uno de cada dos pedidos a Open-Meteo se cortaba al abrir la conexión, y lo que faltaba se bajó desde la Mac, con el mismo código (`docs/spike.md`, punto 17). `.github/workflows/pasado.yml` se borró al terminar.
- **4. Pares en UTC** (`estudio/pares.py`): una tabla por variable: temperatura y viento por hora; lluvia, ráfaga y tormenta en ventanas de 6 h.
- **5. Estudio** (`estudio/evaluar.py`, `estudio/metodos.py`): error de cada modelo por día y hora, cinco métodos de simple a complejo, validación hacia adelante por mes y compuerta.
- **6. Informe** (`docs/fase8-etapa-a.md`): resultados en `resultados/etapa-a/` de `tiempogl-trabajos`, commit `b7afbd1`. `python -m estudio controles` recalcula cada número de los datos que cita el informe.

### Validación

Tres revisiones aparte, cada una hecha por otro agente:

- **Error de cada modelo:** recalculado desde lo crudo con un programa propio. Coinciden las 38 filas de temperatura y viento de los días 1 y 5 de `modelos.csv`. En 200 filas al azar de los pares de temperatura y de viento coinciden la observación y cada modelo.
- **Métodos, pliegues y compuerta:** programados de nuevo a partir del texto del informe, sin ver el código del estudio. Coinciden los 434 pliegues de temperatura y viento. Los de lluvia, ráfagas y tormentas no se programaron de nuevo: de esas variables se revisó solo la compuerta. La compuerta, recalculada desde `pliegues.csv`, coincide en las 140 filas. Esta revisión encontró que una estación sin entrenamiento entraba sin corregir en los promedios y dejaba sin resultado a la regresión. Ahora una estación entra al mes de prueba solo si tiene entrenamiento (`0d6a5a1`).
- **Texto contra código:** el borrador del informe, leído contra el código del estudio. Encontró 2 contradicciones y 11 imprecisiones, corregidas antes del cierre.

Pruebas en `tiempogl-trabajos`: 70 con pytest, sin red.

## Fase 7: capas extra · cerrada el 23/12/2026

**Criterio de aceptación cumplido:** los rayos se ven en el lado observado con su fuente y su ventana, avisan si están viejos, y `tests/test_recuento.py` recuenta una ventana publicada desde los archivos del GLM. El WRF se elige en el selector del mapa y muestra lluvia y temperatura hora por hora, con corrida y validez; `tests/test_wrf_publicado.py` compara las celdas publicadas contra el NetCDF original del SMN. La suite e2e completa pasa en escritorio y en celular (ver tramo 2: la única falla fue un 404 de GIBS, y al repetirla pasó).

Plan aprobado el 23/12: rayos primero, después el WRF del SMN, cada uno con su commit. La tasa de lluvia por satélite queda afuera: `ABI-L2-RRQPEF` de GOES-19 no publica desde el 02/11/2026 (ver `docs/spike.md`, punto 15).

**Arquitectura.** El sitio sigue sin backend. Un trabajo programado aparte, en el repositorio público [tiempogl-trabajos](https://github.com/guillermoleale/tiempogl-trabajos), corre en GitHub Actions, arma archivos chicos y los publica en el bucket R2 `tiempogl`. El sitio los lee de `https://datos-tiempo.guillermoleale.com`, dirección que vive solo en `src/sources/trabajos.ts`. La clave de R2 solo puede leer y escribir en ese bucket. Está en el llavero de la Mac y en los secretos del repositorio de trabajos, nunca en el código. R2 borra solo lo viejo: `rayos/` al día y `wrf/` a los 3 días.

### Tramo 1: rayos del GLM

- **Trabajo** (`trabajos/rayos.py`): corre cada 10 min, en los minutos 3, 13, 23, etc. Arma las ventanas de 10 min de las últimas 3 h que faltan, más las incompletas que terminaron hace menos de 1 h. Por ventana baja los 30 archivos de 20 s del GLM y se queda con los rayos de la región, tal como los da NOAA: centro, hora del primer evento y marca de calidad. No los agrupa ni los filtra por calidad. La primera corrida en GitHub armó 16 ventanas en 42 s, de 3.290 a 8.294 rayos cada una y de 82 a 207 KB.
- **Sitio:** cada paso observado muestra los rayos de los 10 min que empiezan a la hora de su imagen, encima del satélite. El encabezado dice cuántos hay, de qué hora a qué hora y su fuente. Si faltan archivos del GLM, avisa que puede haber más rayos. Si el paso no tiene ventana publicada, lo dice. Una casilla en el selector de satélite los apaga. El aviso de fuentes suma «Rayos»: caída si no responde, vieja si lo último publicado tiene más de 1 h. La atribución de los rayos aparece solo con rayos en pantalla: en escritorio, junto a la de Open-Meteo, la línea de créditos pasaba a dos renglones y tapaba la barra de tiempo.
- **Pruebas:**
  - En `tiempogl-trabajos`, 8 con pytest, incluida la firma de los pedidos a R2 contra el ejemplo oficial de AWS. `tests/test_recuento.py` recuenta una ventana publicada desde los archivos de NOAA; usa la red y se corre con `-m red`.
  - En el sitio, `e2e/rayos.spec.ts` con rayos de prueba y el caso «rayos» en `e2e/fuentes.spec.ts`. Las demás pruebas de fuentes sirven rayos de prueba para no depender de la hora real del trabajo.
  - Suite e2e completa, en escritorio y celular: 57 pasaron, 2 se saltearon a propósito y 1 falló, el flujo completo en escritorio, por la línea de créditos en dos renglones. Después del arreglo pasan las pruebas de flujo, «Acerca» y rayos en los dos proyectos. Vitest: 142 pruebas en 19 archivos. Lint y compilación pasan.
  - El cron de GitHub dispara: la primera corrida programada fue la de las 12:53 UTC del 23/12, con unos 4 min de atraso.
- **Revisado en Chrome,** en escritorio (1280×800) y emulando un celular (390×844), con los rayos reales: 11 de los 13 pasos observados tenían rayos, con la cantidad del índice. Los dos más recientes decían que todavía no estaban publicados. El aviso de fuentes quedó oculto y los 12 pedidos a `datos-tiempo` respondieron 200.

### Tramo 2: WRF del SMN

- **Trabajo** (`trabajos/wrf.py`): corre cada 30 min, desde 2 h 15 min hasta 4 h 45 min después de la hora de cada corrida del SMN (00, 06, 12 y 18 UTC). Busca la corrida más reciente con sus 73 salidas horarias en el bucket público `smn-ar-wrf` de AWS y publica, para las horas 1 a 72, la lluvia de la hora previa (`PP`) y la temperatura a 2 m calibrada por el SMN (`T2`). Copia la grilla Lambert de 4 km tal como viene, sin reproyectar: un archivo por hora y variable, en centésimas, comprimido con gzip. El índice `wrf/ultimo.json` se escribe al final, así el sitio nunca ve una corrida a medio subir. Si la corrida ya está publicada, no hace nada. El SMN sube cada corrida entera de una vez: del 20 al 22/12, la hora 72 llegó entre 2 h 28 min y 2 h 40 min después de la hora de la corrida; la de las 06 del 23/12, a los 38 min. La corrida de 06 del 23/12 se publicó en 41 s en GitHub: `PP` pesa de 39 a 220 KB por hora y `T2` de 1,07 a 1,24 MB.
- **Sitio:** «WRF SMN» suma un modelo al selector del mapa, con lluvia y temperatura hora por hora. El navegador arma cada tile desde la grilla: cada píxel toma la celda que contiene su centro, con la escala de colores de Open-Meteo. El encabezado da la corrida y la validez, y aclara «SMN, copiado por este sitio». En temperatura agrega la nota de la calibración RAFK. Nubosidad, CAPE y ráfagas dicen que la corrida no las trae. El panel por punto sigue con ECMWF, GFS e ICON: con el WRF elegido muestra el valor de la celda del mapa y aclara que el panel no tiene ese modelo. El aviso de fuentes suma «Pronóstico WRF del SMN». La página «Acerca» explica la capa y su licencia (CC BY 2.5 Argentina). La dirección de los archivos vive solo en `src/sources/trabajos.ts`.
- **Pruebas:**
  - En `tiempogl-trabajos`, 16 con pytest sin red. `tests/test_wrf_publicado.py` baja tres horas publicadas (la primera, la 36 y la última) y compara cada celda con el NetCDF original del SMN, con tolerancia de media centésima; usa la red y se corre con `-m red`. Pasaron las 3.
  - En el sitio, Vitest: 159 pruebas en 22 archivos, entre ellas la proyección Lambert contra 8 celdas del NetCDF (error menor a 20 m) y la lectura de la grilla y el dibujo de un tile. `e2e/wrf.spec.ts` sirve una corrida de prueba y revisa el selector, el encabezado, los créditos, la leyenda, la nota RAFK, el panel, las variables que faltan y el aviso cuando el WRF no responde: 6 de 6 en escritorio y celular.
  - El cron del WRF dispara. El 23/12, la corrida programada de las 14:18 UTC encontró la de 06 ya publicada y no hizo nada: el SMN todavía no había subido la de 12. Esa llegó a las 14:38 y la corrida programada de las 14:47 la publicó a las 14:49.
  - Suite e2e completa, en escritorio y celular: 63 pasaron, 2 se saltearon a propósito y 1 falló, la animación del infrarrojo en escritorio, porque GIBS respondió 404 a los tiles de las 13:20 UTC. En celular la misma prueba pasó. Al repetirla en escritorio pasó. Lint y compilación pasan.
- **Revisado en Chrome** contra la vista previa local, con la corrida real, en escritorio (1280×800) y emulando un celular (390×844): la capa de lluvia cargó en 1,1 s y 0,8 s. A las 17 UTC, la celda de Rosario daba 29,4 °C en el panel, igual a lo publicado (29,36). Se ven las celdas de 4 km y el contorno de la celda elegida. El aviso de fuentes quedó oculto.

### Cierre

- **Pedidos y peso, medidos en producción** el 23/12 a las 13:50 UTC, en escritorio. Bytes transferidos, con cabeceras:
  - Al abrir el sitio: 2 pedidos a `datos-tiempo` (índice de rayos y una ventana), 18 KB, de unos 3,5 MB y 92 pedidos en total. GIBS sigue siendo lo más pesado (2,4 MB).
  - Animación de lo observado: 10 ventanas de rayos más, 229 KB, de 18 a 31 KB cada una. Cloudflare sirve los JSON con Brotli.
  - WRF, lluvia: 8 pedidos, 1,4 MB (índice, la hora elegida y las 6 que se precargan).
  - WRF, temperatura, en la misma hora: 7 pedidos más, 8,4 MB. Cada hora de `T2` pesa 1,2 MB comprimida.
  - Sin tocar nada, el sitio vuelve a leer el índice de rayos cada 10 min y el del WRF cada hora, como los de los otros modelos (`REFRESCO_RAYOS_MS` y `REFRESCO_MODELO_MS` en `src/config.ts`). Esto sale del código, no se midió.
- **Revisado en producción** después del despliegue de `92c7ce6`, en escritorio y emulando un celular, con la corrida real: la capa del WRF cargó en 1,1 s y 0,8 s, el encabezado, la nota RAFK, el panel (29,4 °C en Rosario a las 17 UTC) y el crédito «SMN · WRF 4 km (CC BY 2.5 AR)» se ven como en la vista previa. Todos los pedidos a `datos-tiempo` respondieron 200 y el aviso de fuentes quedó oculto.
- PLAN.md registra la arquitectura del trabajo programado, el criterio de aceptación y el riesgo de los 60 días. CLAUDE.md aclara que el sitio sigue sin backend y que un trabajo aparte publica los archivos que lee.

Para después:

- El peso de la temperatura del WRF (8,4 MB con la precarga de 6 horas) pasa al cambio aparte «Animación del pronóstico con datos por zona» de PLAN.md, sección 5.
- `/favicon.ico` responde 404: el sitio no tiene ícono.

## Precarga de las horas siguientes · 22/12/2026

Cambio pedido aparte: no es una fase de PLAN.md. Resuelve el renglón «para después» de la Fase 3 sobre el tiempo de cada hora de ECMWF.

**Qué hace:** al ver una hora de pronóstico, baja al caché las horas del eje que caen dentro de las 6 siguientes, solo hacia adelante: 6 archivos donde el paso es de 1 h, 2 donde es de 3 h y 1 donde es de 6 h. Mismo dominio, corrida y variable que la hora elegida. El encabezado y la capa siguen mostrando solo la hora elegida.

Resultados:

- Suite e2e local, en escritorio y celular: 48 pasaron y 2 se saltearon a propósito. Incluye las 3 pruebas nuevas de `e2e/precarga.spec.ts` en cada proyecto: las 6 horas siguientes se piden en orden y el encabezado no cambia; al pasar a la hora siguiente no se vuelve a pedir su archivo; con el satélite y después de cambiar a GFS no se pide nada de ECMWF.
- Vitest: 134 pruebas en 18 archivos. Lint y compilación pasan.
- Revisado en Chrome, en escritorio (1280×800) y emulando un celular (390×844), con precipitación y con temperatura de ECMWF. Después de 35 s de precarga, el encabezado seguía en la hora elegida. Pasar a la hora siguiente tardó de 0,4 a 0,5 s hasta el encabezado, más unos 200 ms hasta ver la capa entera, y no pidió ese archivo a S3.
- Más allá de 5 días, con precipitación de ECMWF (probabilidad del ensamble, paso de 3 h): elegido el 28/12 06Z, se precargaron solo las 2 horas siguientes, 09Z y 12Z, ambas del ensamble. El encabezado siguió en 06Z. Pasar a 09Z tardó 525 ms y no pidió ese archivo.

Medición con el recorrido del script de límites de la Fase 6, más 6 pasos de a una hora al final. Escritorio, `vite preview` local, una corrida antes y una después. Tiempo hasta ver cada hora, en ms:

| Paso | Antes | Después |
|---|---|---|
| +1 | 7633 | 7566 |
| +6 | 7106 | 7458 |
| +24 | 6633 | 8080 |
| +60 | 8062 | 7947 |
| +100 | 3328 | 3884 |
| Cambio a GFS | 2050 | 2927 |
| Vuelta a ECMWF | 512 | 430 |
| Base (+2) | 7849 | 5862 |
| Paso 1 | 6613 | 3579 |
| Paso 2 | 6612 | 4914 |
| Paso 3 | 6714 | 5132 |
| Paso 4 (hora ya vista) | 980 | 448 |
| Paso 5 | 6867 | 2014 |
| Paso 6 | 6630 | 6277 |

Pedidos de archivos `.om` a S3:

| Tramo | Antes | Después |
|---|---|---|
| Uso (saltos, modelos, puntos) | 110 pedidos, 6,4 MiB | 157 pedidos, 9,0 MiB, y 58 cortados |
| 6 pasos de a una hora | 169 pedidos, 8,7 MiB | 131 pedidos, 7,9 MiB, y 11 cortados |

El script de antes no contaba los pedidos cortados: en la columna «Antes» no están medidos.

- El script espera 1,5 s después de cada paso. Precargar una hora tarda lo mismo que mostrarla, de 6 a 8 s con ECMWF, así que en el recorrido la precarga va solo un poco adelante. Con la precarga terminada, la hora siguiente tardó 535 ms y no pidió nada a S3.
- Los saltos largos (+24, +60, +100) no se benefician: caen lejos de la hora anterior. En el tramo de uso, la precarga suma pedidos.
- Los pedidos cortados son de la precarga: se cortan al elegir otra hora, otro modelo, otra capa o el satélite.

Qué se hizo:

- `src/layers/om.ts`: ajustes propios del protocolo `om://` con un caché en memoria de 32 MiB, y `precargarCapaOm`, que llama a `prefetchVariable` de la librería. La capa y la precarga usan el mismo caché. Detalle en `docs/spike.md`, punto 14.
- `src/map/precarga.ts`: elige las horas, con una función pura, y las baja de a una, de la más cercana a la más lejana. Las horas del otro lado del corte de 5 días, donde la lluvia pasa a ser probabilidad, y las horas sin archivo en el ensamble no se precargan.
- `src/app.ts`: la precarga arranca recién cuando la hora elegida se ve. Elegir otra hora, cambiar de modelo, de capa o de corrida, o pasar al satélite corta lo pendiente; lo ya bajado queda en el caché. Si la hora elegida es la que se está precargando, ese archivo sigue y la capa espera esos mismos pedidos.
- Una precarga que falla no se avisa ni se reintenta: la capa pide el archivo cuando se elige esa hora, y ahí se avisa si falla.
- `HORAS_PRECARGA = 6` en `src/config.ts`.
- Pruebas: `src/map/precarga.test.ts` y `e2e/precarga.spec.ts`.

Para después:

- Al cambiar de hora, la capa anterior se quita de golpe y la nueva entra con la transición de opacidad de MapLibre, de 300 ms por defecto: se ve el mapa base un instante. Ese código no cambió, así que se supone que ya pasaba antes, pero no se midió. Con la precarga el cambio es más rápido y se nota más. Está en `src/map/pronostico.ts`.
- Al elegir otra hora se corta el archivo que se estaba precargando, aunque esté dentro de las 6 horas de la hora nueva. Si la hora nueva ya estaba en el caché, ese archivo se vuelve a pedir casi entero (con temperatura, 56 pedidos). Está en `src/map/precarga.ts`.

## Fase 6: publicación · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** en `https://tiempo.guillermoleale.com`, con COOP y COEP, la suite e2e completa pasa en escritorio y en celular, y en celular ningún panel tapa a otro. El repositorio es público y el pie del sitio enlaza al código.

Resultados de las pruebas e2e:

- Contra el dominio, con la versión final (`17ecc8e`): 42 pasaron y 2 se saltearon a propósito.
- Contra el dominio, con `247e7dd`: 41 pasaron y 1 se salteó a propósito.
- Local, con `0ab8769`: 42 pasaron y 2 se saltearon a propósito. Las pruebas de celular chico corren solo en el proyecto celular.
- Una corrida local anterior falló una vez en celular: GIBS devolvió 404 en todos los tiles de su imagen más nueva (23:40 UTC). Repetida, pasó.

Qué se hizo:

- Diseño para celular, hasta 700 px de ancho (`src/style.css`, `src/ui/celular.ts`). Los paneles se apilan en una grilla y ninguno tapa a otro. El encabezado y la atribución quedan siempre a la vista. Los selectores van detrás del botón «Capas». El panel del punto empieza plegado y se abre al elegir un punto. Selectores y panel abierto se turnan: no entran juntos. El aviso de fuentes tiene alto máximo y se desplaza adentro. Botones de 44 px en la barra de tiempo.
- Probado en Chrome, emulando celulares de 390×844 y de 360×640. No se probó en un teléfono real.
- El gráfico del panel sigue el ancho del panel al cambiar.
- Licencias: la compilación genera `licencias-terceros.txt` (`scripts/licencias.ts`, sin dependencias nuevas), con la licencia y el aviso de copyright de cada dependencia de producción. Antes, la compilación borraba esos avisos, que MIT, BSD e ISC piden incluir. Se enlaza desde «Acerca de los datos».
- Licencias de las 32 dependencias de producción: MIT (14), ISC (8), BSD-3-Clause (3), BSD-2-Clause (2), GPL-2.0-only (2), MIT o Apache-2.0 (1), Unlicense (1) y `@openmeteo/weather-map-layer`, que no la declara en package.json y trae la GPL v2. Todas son compatibles con la GPL v2.
- Límites de uso, medidos en una visita: carga, 5 horas de pronóstico, cambio de modelo, 3 puntos y 3 pestañas.
  - API de Open-Meteo: 10 consultas de series (la suma de `X-RateLimit-Cost` dio 10) y 17 lecturas de `meta.json`.
  - S3: 8 lecturas de metadatos y 52 pedidos a archivos `.om`.
  - GIBS: 44 tiles al abrir. OpenFreeMap: 16 pedidos al abrir.
  - Después, 10 min sin tocar nada: solo GIBS (1 lista de horas y 4 tiles). Ninguna fuente se consulta más seguido que su paso.
- Prueba del flujo completo (`e2e/flujo.spec.ts`): satélite, hora de pronóstico con capa, cambio de modelo, punto, panel, probabilidad y «Acerca», con un control de superposición de paneles. En el celular chico suma el peor caso: una fuente caída y una hora a más de 5 días.
- Todas las pruebas e2e corren en dos proyectos de Playwright: escritorio y celular (Pixel 7 con 390×844, con el Chrome instalado). Los pasos que cambian entre los dos están en `e2e/ayuda.ts`.
- Dominio `tiempo.guillermoleale.com`, agregado desde el panel de Cloudflare con la sesión del usuario. Cloudflare creó el registro CNAME `tiempo` hacia `tiempogl.pages.dev` y el certificado en unos minutos. `tiempogl.pages.dev` sigue respondiendo.
- Revisión del historial antes de abrirlo: 23 commits y 18 corridas de Actions. La token y el ID de cuenta no aparecen; todos los commits usan el correo noreply de GitHub; sin rutas locales, claves de otros servicios, archivos binarios ni borrados. El flujo de publicación corre solo con push y a mano: los pull requests de forks no reciben los secretos.
- Repositorio público. Enlace «Código fuente» en el pie del mapa y en «Acerca de los datos».

Decisiones tomadas con el usuario:

- Subdominio `tiempo.guillermoleale.com`. Nombre visible: «Mapa del tiempo». PLAN.md corregido.
- Repositorio público, después de revisar el historial. Quedan a la vista, sin ser secretos, el alcance de la token (este archivo, Fase 1) y el registrador del dominio (PLAN.md).

Para después:

- Celular apaisado: con más de 700 px de ancho usa el diseño de escritorio, que no entra en poco alto. No se probó.
- Si Open-Meteo cuenta el límite por sitio además de por IP, las 10.000 llamadas por día alcanzan para unas 3.300 visitas que solo abren el mapa (3 consultas de series cada una).
- `tiempogl.pages.dev` no redirige al dominio.

## Fase 5: fidelidad y horizonte · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** con una fuente bloqueada a propósito, el sitio sigue funcionando y avisa qué falta.

- Prueba de Playwright `e2e/fuentes.spec.ts`: ocho casos, uno por fuente (NASA GIBS, archivos de Open-Meteo en S3, API de Open-Meteo y mapa base) y por forma de bloqueo (pedido rechazado y pedido sin respuesta). En cada caso verifica que:
  - el bloqueo atrapó pedidos y no llegó ninguna respuesta de esa fuente;
  - el aviso de arriba nombra la fuente bloqueada como caída, dice qué falta y qué sigue funcionando, y no marca caída a ninguna otra;
  - lo demás sigue entregando datos: un tile de satélite respondido, la capa de pronóstico de la primera hora con su archivo `.om` respondido, o el panel con valores de ECMWF, según el caso.
- `e2e/probabilidad.spec.ts`: con «Precipitación», antes de los 5 días el mapa muestra la precipitación del modelo; después, la probabilidad del ensamble con su corrida, comparada con `latest.json` de S3. Con ECMWF y con GFS. En GFS cubrió también una hora sin archivo del ensamble (01/01 15Z): avisa y no muestra capa. El panel muestra la probabilidad solo de ECMWF; GFS e ICON dicen por qué no la tienen.
- `e2e/acerca.spec.ts`: la atribución está expandida, Open-Meteo tiene su enlace en el panel y en el mapa, y el enlace lleva a «Acerca de los datos».
- Las 19 pruebas de Playwright pasaron en local, incluidas las de las Fases 1 a 4. 117 pruebas de Vitest.
- Contra `https://tiempogl.pages.dev`, con el commit `39a5b86` desplegado, pasaron 18 de 19. Falló `e2e/acerca.spec.ts`: Pages redirige `acerca.html` a `/acerca` y la prueba exigía la URL con `.html`. La página cargaba bien, con COOP y COEP. Corregida la prueba, pasó en Pages y en local.
- Revisado en Chrome, mirando el mapa: marcas de 48 h y 5 días en la línea de tiempo y en el gráfico, separadores en la tabla, probabilidad de ECMWF más allá de 5 días, aviso de corrida en curso con GFS (18Z publicándose, mapa en 12Z), fondo liso con el mapa base bloqueado y aviso con la API bloqueada.

Qué se hizo:

- `src/sources/red.ts`: todos los pedidos de metadatos y de la API tienen un plazo de 15 s, con mensajes en castellano. Antes, un pedido colgado congelaba el arranque.
- `src/estado/fuentes.ts` y `src/ui/estado.ts`: estado de cada fuente y aviso arriba del mapa, visible solo si hay problemas. Caída: error o sin respuesta. Datos viejos: sin corrida nueva en más de 1,5 veces el intervalo (en S3, desde `last_modified_time`; en la API, desde `last_run_availability_time`), o la última imagen de satélite con más de 2 h. Después de un error, se reintenta a los 5 min. En S3 el intervalo es una constante de 6 h en `src/config.ts` (`horasEntreCorridas`), copiada del `update_interval_seconds` de la API, porque `latest.json` no lo trae.
- Corrida en curso: `in-progress.json` de cada dominio, pedido con `latest.json` cada 60 min. El encabezado avisa si se está publicando una corrida más nueva que la del mapa.
- `src/map/mapaBase.ts`: si el estilo del mapa base falla o el mapa no carga en 15 s, se sigue con un fondo liso. Las capas raster van debajo de la marca del punto también en ese fondo.
- `src/timeline/horizonte.ts`: aviso de confianza en tres tramos contados desde ahora, en el encabezado, con marcas en la línea de tiempo, separadores en la tabla y líneas en el gráfico. El texto aclara que es una regla del sitio.
- `src/layers/pronostico-probabilidad.ts`: probabilidad de lluvia con la escala de la librería. Más allá de 5 días, con «Precipitación», el mapa muestra la del ensamble y el panel cambia de pestaña.
- Panel: pestaña «Probabilidad de lluvia»; la de precipitación termina a los 5 días. La celda de 9 km que informa la API para ECMWF no se muestra en la probabilidad: la capa se lee en el punto elegido.
- Atribución del mapa siempre expandida, con enlaces a NASA GIBS, Open-Meteo y CC BY 4.0, y a la página nueva.
- `acerca.html`: fuentes, licencias, límites, estado de las fuentes y privacidad, armada desde TypeScript con los enlaces de `src/sources/atribuciones.ts`. Vite compila las dos páginas.

Hallazgos, anotados en `docs/spike.md` (puntos 12 y 13):

- La probabilidad de lluvia está en S3 en los ensambles ECMWF y GEFS. En la API, solo `ecmwf_ifs` la da sin mezclar modelos, y sale del ensamble ECMWF: coincidieron 86 de 86 valores.
- El ensamble ECMWF llega antes a S3 que a la API. Durante unas horas en cada ciclo, el mapa y el panel están en corridas distintas, y la columna del panel termina cerca del corte de 5 días. El panel lo avisa.
- Términos de cada fuente leídos en sus páginas. La política de datos de Earthdata no se pudo leer (403).

Decisiones del plan aprobado:

- La probabilidad en el panel es solo de ECMWF; en el mapa, la de GFS sale de GEFS 0,5°. PLAN.md corregido.
- El aviso de confianza no lleva cifras de acierto: llegan en la Fase 8.

Para después:

- Los errores de tiles sueltos (mapa base después de cargar, satélite) no se cuentan como fuente caída: solo los pedidos de estilo y de metadatos.

## Fase 4: panel numérico · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** una prueba automática compara el valor del panel con el de la API para un punto y hora dados.

- Prueba de Playwright `e2e/panel.spec.ts`, con dos casos:
  - **Panel contra API.** En Rosario, con temperatura, seis horas adelante (paso de 1 h en los tres modelos). Para ECMWF IFS, GFS 0,13° e ICON global, la prueba pide la API por su cuenta y busca la hora por su marca unix, sin usar el código del panel. Compara el valor sin formato, el texto de la celda, la celda de la grilla, la corrida y el fin de la corrida contra `meta.json`. Lee la corrida antes y después de su pedido; si cambió, repite una vez.
  - **Panel contra capa.** Un clic en el mapa elige otro punto. Con GFS y temperatura, tres pasos adelante, compara la capa, el panel y la API para la misma celda, hora y corrida, y vuelve a Rosario con el botón. Si la API y el mapa están en corridas distintas, lo anota y no compara.
- Pasó en local y contra `https://tiempogl.pages.dev`, con el commit `1f2c943` desplegado. En las dos ejecuciones, la local y la de Pages, el caso panel contra capa comparó de verdad: GFS 0,13° estaba en la corrida 12Z en la API y en el mapa. Las pruebas de las Fases 1 a 3 siguen pasando.
- Revisado en Chrome, mirando el mapa: las cinco capas con ECMWF IFS y con GFS, pintadas por celda. Con GFS, la capa y el panel dieron el mismo número en las cinco. Con ECMWF, el mapa estaba en la corrida 12Z y la API en la 06Z; el panel lo avisó.

Qué se hizo:

- `src/sources/puntual.ts`: URLs de la API por punto y de `meta.json`, lectura de las respuestas y el redondeo de la API.
- `src/point/`: la caché por punto y por corrida (`datos.ts`), el armado de la tabla (`serie.ts`), el gráfico con uPlot (`grafico.ts`) y el panel (`panel.ts`).
- `src/map/punto.ts`: marca el punto elegido y el contorno de la celda de la que salen los números.
- Modelos del panel: ECMWF IFS, GFS con el mismo dominio por variable que el mapa, e ICON global solo en el panel. Un pedido por dominio y por punto trae todas sus variables, con la celda más cercana y sin corregir por altura.
- Cada columna muestra su corrida y llega hasta el `data_end_time` de su `meta.json`, o hasta el último de los 16 días que entrega la API. Las horas que la API completa con una corrida anterior no se muestran.
- La línea «En el mapa» compara la capa en pantalla con el panel: lee la capa en el centro de la celda de la API y redondea como la API.
- Pestañas por variable; siguen a la capa elegida en el mapa. La hora de la línea de tiempo se resalta en la tabla y en el gráfico.
- La leyenda pasó abajo a la derecha, para que el panel ocupe la columna izquierda hasta la barra de tiempo.
- `uplot` 1.6.32 fijada, licencia MIT.

Hallazgos, anotados en `docs/spike.md` (puntos 10 y 11):

- La API sirve cada modelo hasta el fin de su última corrida y sigue con una anterior sin avisar. `meta.json` dice cuál es y hasta dónde llega.
- La librería pintaba las capas interpoladas entre celdas, contra la regla de no suavizar. Se aprobó pasarlas a `interpolation=nearest`: cada celda se pinta con su propio valor.
- En ECMWF, la librería y la API eligen celdas distintas en 1 de cada 5 puntos. Por eso la capa se lee en la celda de la API, y esa celda se marca en el mapa.

Decisiones del plan aprobado:

- Dominios fijos en la API en lugar de `ncep_gfs_seamless` y `dwd_icon_seamless`, que mezclan fuentes. PLAN.md corregido.
- El panel y la capa coinciden para el mismo modelo, hora y corrida. PLAN.md corregido.
- `meta.json` se lee como máximo cada 60 min y, además, después de cada serie nueva, para confirmar su corrida. Un pedido que falla no se repite antes de 5 min.

Para después:

- En una ventana de 720 px de alto, la tabla del panel queda casi toda abajo y hay que desplazar el panel.

## Fase 3: capas de pronóstico · cerrada el 22/12/2026

**Criterio de aceptación cumplido:** al mover la línea de tiempo hacia adelante, la capa cambia y el encabezado muestra modelo, corrida y hora de validez correctos.

- Prueba de Playwright `e2e/pronostico.spec.ts`. En cada hora compara el encabezado y la capa visible con dos fuentes que no son la app:
  - los archivos `.om` que el navegador pidió a S3, cuya ruta trae dominio, corrida y hora de validez;
  - `latest.json`, que la prueba lee por su cuenta.

  También comprueba que la duración del paso en la URL sea la de `latest.json`, que la leyenda sea la de la capa y que el centro del mapa cambie de una hora a la siguiente.
- ECMWF IFS con temperatura: las tres primeras horas del pronóstico y una con paso de 3 h (26/12 09Z), y la vuelta a lo observado sin capa de pronóstico. GFS con ráfagas, de GFS 0,25°: dos horas seguidas.
- Pasó en local y contra `https://tiempogl.pages.dev`, con los commits `027ab00` y `48306ee` desplegados. Las pruebas de las Fases 1 y 2 siguen pasando; la carga del mapa dio de 550 a 960 ms.
- Revisado en Chrome, mirando el mapa: las cinco capas con ECMWF IFS y con GFS, y la opacidad. Dos fallas encontradas así quedaron corregidas:
  - al cambiar de modelo, la línea de tiempo volvía a lo observado;
  - mientras llegaban las horas del modelo nuevo, el encabezado mostraba la capa anterior sin decir «Cargando…».
- Unidades comparadas con la API por punto, el 23/12 00Z en Rosario y Córdoba:
  - En GFS coincidieron las 10 comparaciones (las cinco variables), con las ráfagas en m/s.
  - En ECMWF, con la misma corrida (06Z), coincidieron CAPE en los dos puntos y temperatura en Rosario. Precipitación, nubosidad y ráfagas de ECMWF solo se compararon entre corridas distintas, porque la API seguía en la 06Z; no confirman ni descartan nada.

Qué se hizo:

- `@openmeteo/weather-map-layer` 0.3.4 fijada en `package.json`, con una sola copia de `maplibre-gl` (6.23.1). Solo la importa `src/layers/om.ts`.
- `src/config.ts`: modelos del selector, ECMWF IFS y GFS, con el dominio de cada variable. GFS usa `ncep_gfs013` para precipitación, nubosidad y temperatura, y `ncep_gfs025` para CAPE y ráfagas.
- `src/sources/openmeteo.ts`: URL del archivo de una corrida y una hora, y metadatos por dominio.
- `src/layers/pronostico-*.ts`: una capa por archivo, con variable, unidades, rótulos y la escala con la que dibuja la librería.
- `src/map/pronostico.ts`: una sola capa de pronóstico. La hora nueva carga oculta y reemplaza a la visible cuando llegaron sus tiles.
- Encabezado del pronóstico: capa, dominio, hora de validez y corrida, tomados de la URL de la capa en pantalla. Mientras carga otra hora dice «Cargando…». En precipitación con paso de 3 o 6 h aclara que se muestra el promedio por hora.
- Leyendas con franjas de color fijo, como dibuja la librería. Ráfagas en m/s en la escala y en km/h en los rótulos.
- La línea de tiempo usa las horas de `latest.json` del dominio de la capa elegida. Cada dominio se consulta como máximo cada 60 min.
- Tiempos medidos en Chrome: la primera hora de ECMWF tarda de 8 a 10 s; GFS, de 3 a 4 s.

Hallazgos, anotados en `docs/spike.md`:

- La API por punto y S3 pueden estar en corridas distintas. A las 19:50 UTC, S3 tenía la 12Z de ECMWF y la API seguía en la 06Z. La API no dice qué corrida usa. Es un dato para la Fase 4.
- Las dependencias `@openmeteo/file-reader` y `@openmeteo/file-format-wasm` son GPL-2.0-only. El código del sitio sigue siendo GPL-2.0-or-later, pero el sitio compilado se distribuye bajo GPL v2. También quedó en el README y en PLAN.md.

Decisiones del plan aprobado:

- Archivo de corrida fijo en lugar de `latest.json?time_step=…`, para que el mapa y el encabezado no muestren corridas distintas.
- ICON queda fuera del selector del mapa. PLAN.md corregido.

Para después:

- ICON en el mapa: los datos están en S3 como `dwd_icon_global_native`, pero la librería 0.3.4 no trae ese dominio.
- Las distancias largas se leen mal: «en 85 h 8 min».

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
