# Fase 8: relevamiento de métodos para combinar y corregir modelos

Este informe responde dos preguntas con los datos de las 7 estaciones del SMN de la región de Rosario, de 02/2024 a 12/2026:

1. ¿Lo que hoy publica el modelo propio de viento pasa su compuerta si se mide como se publica? Es el punto 4.1 de `docs/revision-2026-12-28.md`.
2. ¿Qué métodos de combinación y de posproceso usados en otros servicios meteorológicos le ganan al mejor modelo solo, en temperatura, viento, ráfagas, lluvia y tormentas?

Es un estudio fuera del sitio. No cambia la compuerta semanal ni lo que publica el sitio. Todos los números del informe son cálculo propio sobre los datos de las fuentes. Las horas están en UTC.

## Resultado

- **Lo que se publica hoy no pasa la compuerta medida como se publica.** El modelo propio de viento en Rosario Aero usa regresión en los días 1 a 3 y promedio en los días 4 a 7. No le gana al mejor modelo solo en todos los meses en ningún día. En promedio mejora entre 3 % y 10 %, pero su peor mes, en el peor de los dos bordes, pierde entre 3,3 % y 7,6 %. Medido como en la etapa A, con las 7 estaciones juntas, pasa los 7 días.
- **En viento, corregir el sesgo de cada modelo por hora del día pasa en Rosario Aero en cada uno de los días 3 a 7.** Son tres candidatos de la lista corta: `sesgo_hora`, `ocf` y `regresion_hora`. En cada día de 3 a 7 pasa al menos uno de ellos, pero ninguno pasa los 5 días: `regresion_hora` pasa 4 (no el día 4), `ocf` pasa 3 y `sesgo_hora` pasa 1. Elegir un método distinto para cada día se haría con los mismos 30 meses de prueba con los que se mide. En los días 1 y 2 no pasa ninguno, pero `regresion_hora` queda cerca: en el día 2 gana 30 de 30 meses en un borde y 29 de 30 en el otro, y el mes que pierde lo pierde por 0,5 %. Su mejora media en Rosario Aero va de 5 % a 13 %, según el día.
- **En las demás estaciones, el viento pasa en pocos días.** Pasa en Paraná (6 días), Sauce Viejo (3 días) y Gualeguaychú (1 día). En Paraná y Sauce Viejo, uno de esos días es el día 1, que fuera de Rosario Aero se mide solo en el borde lejano. En Junín, Venado Tuerto y Marcos Juárez no pasa ningún método.
- **En temperatura no pasa ningún método, en ninguna estación ni en ningún día.** El método que más se acerca es `regresion_hora` u `ocf` en 39 de las 49 combinaciones de estación y día (en Rosario Aero, en 4 de 7). Ese método gana de 19 a 29 de 30 meses y mejora entre 0 % y 14 % en promedio, pero su peor mes pierde entre 2 % y 48 %.
- **En lluvia, ráfagas y tormentas no pasa ningún método.** Los que más se acercan ganan como mucho 25 de 28 meses, y su peor mes pierde por 5 % o más.

La compuerta es la de la Fase 8: gana el método que le gana al mejor modelo solo en todos los meses de prueba. Acá se mide además estación por estación y en los dos bordes del día publicado (ver «Medición corregida»). Es una regla estricta: con pocos casos por mes, un método que gana en promedio puede perder un mes por azar. Además se probaron 10 métodos en 7 días y hasta 7 estaciones: algún pase aislado puede ser suerte. Los pases de viento en Rosario Aero no son aislados: en cada día de 3 a 7 pasa al menos un método por hora, y en cada uno de esos días otro de los tres pasa también o pierde su peor mes por 1,2 % o menos.

Las cifras salen de `resultados/relevamiento/` de `tiempogl-trabajos`.

## 1. Medición corregida

La compuerta de la etapa A no medía lo que se publica (revisión, punto 4.1). La medición nueva corrige tres cosas. Cada corrección es un parámetro de `estudio/relevamiento/medicion.py`. Con los valores por defecto, la medición da lo mismo que la etapa A: las 11.369 filas comparadas de las 5 variables coinciden con `resultados/etapa-a/pliegues.csv`, con una diferencia máxima de 5·10⁻⁸ por el redondeo del CSV (`control-etapa-a.csv`).

**a. La anticipación publicada.** La publicación cuenta el día N como ⌈(hora − corrida más vieja de las entradas) / 24 h⌉: va de 24·(N−1)+1 a 24·N horas. Open-Meteo guarda solo anticipaciones fijas de 24 h en 24 h (`*_previous_dayN`). Por eso el día publicado se mide en sus dos bordes:

- **Borde cercano:** los pronósticos del día N−1.
- **Borde lejano:** los del día N.
- En los dos se usa el método y los pesos ajustados con el día N, como en la publicación.
- El día pasa solo si gana todos los meses en los dos bordes. El medio del día no se puede medir y no se interpola.
- El mejor modelo solo, contra el que se compara, se elige con el entrenamiento de la anticipación que se prueba. Es el mejor modelo a esa anticipación.
- El borde cercano del día 1 necesita pronósticos de menos de 24 h, que la etapa A no había bajado. Se bajó el día 0 (`_previous_day0`) solo de Rosario Aero, con 353 llamadas a Open-Meteo el 28/12/2026. En las otras 6 estaciones, el día 1 se mide solo en el borde lejano.

**b. Cada estación sola.** Cada estación entrena, elige su mejor modelo solo y pasa o no la compuerta por separado. Rosario Aero es la única estación que se publica.

**c. Los modelos se eligen solo con el entrenamiento.** Entran los modelos con pronóstico en al menos el 90 % de las filas del entrenamiento, como en el ajuste semanal. En el mes de prueba, una fila sin alguno de esos modelos queda sin valor, como en la publicación, y sale de la comparación de todos los métodos. Así quedaron fuera entre el 4,4 % y el 7,8 % de las filas, según la variable y el borde. Un mes sin ninguna fila con valor cuenta como perdido.

**Control: las tablas del punto 4.1, rehechas** (`revision-4-1.csv`):

- La tabla b (filas de Rosario Aero) y la tabla c (modelos elegidos con el entrenamiento) dan igual que la revisión en los 7 días.
- La tabla a (borde cercano) da igual en los días 2 a 6. En el día 7 da 30 de 30 meses, como la revisión, pero el peor mes da +1,0 % y no +1,2 %. La diferencia está en qué filas del mes entran. Esta medición toma las filas del día 6 en que tienen valor los modelos elegidos para el día 7. Si se toman las filas con valor del pliegue del día 6, el peor mes da +1,24 %, como en la revisión.

**Los métodos que hoy se publican, en Rosario Aero.** Viento, los 9 modelos del modelo propio, 30 meses cerrados (2024-06 a 2026-11). En cada celda: meses ganados, mejora media y peor mes.

| Día | Método | Etapa A: 7 estaciones juntas | Corregida: borde cercano | Corregida: borde lejano | Pasa |
|---|---|---|---|---|---|
| 1 | regresión | 30 de 30, +5,9 %, +2,2 % | 24 de 30, +3,2 %, −5,6 % | 28 de 30, +4,4 %, −1,5 % | no |
| 2 | regresión | 30 de 30, +6,8 %, +2,1 % | 27 de 30, +4,5 %, −0,5 % | 28 de 30, +5,6 %, −4,2 % | no |
| 3 | regresión | 30 de 30, +8,0 %, +1,7 % | 27 de 30, +5,4 %, −3,5 % | 29 de 30, +8,1 %, −3,0 % | no |
| 4 | promedio | 30 de 30, +5,8 %, +0,5 % | 23 de 30, +5,0 %, −7,6 % | 27 de 30, +5,3 %, −2,9 % | no |
| 5 | promedio | 30 de 30, +7,4 %, +0,7 % | 27 de 30, +5,4 %, −2,9 % | 28 de 30, +6,3 %, −3,3 % | no |
| 6 | promedio | 30 de 30, +9,3 %, +1,8 % | 28 de 30, +6,5 %, −3,3 % | 30 de 30, +9,7 %, +1,1 % | no |
| 7 | promedio | 30 de 30, +8,9 %, +0,5 % | 30 de 30, +7,5 %, +0,7 % | 29 de 30, +9,6 %, −4,3 % | no |

Con la medición corregida, de los métodos de la etapa A, en las 5 variables, los 7 días y las 7 estaciones, pasa uno solo: la regresión en el viento del día 5 en Rosario Aero. Ese día la publicación usa el promedio. Detalle en `etapa-a-corregida-dia-publicado.csv`.

## 2. Relevamiento

Al lado de cada fuente va qué se leyó: **texto completo** o **resumen**. Varias páginas de la AMS no se pudieron abrir (error 403). En esos casos el resumen se leyó en OpenAlex o en un repositorio del autor. La mayoría de las fuentes mide la mejora contra el modelo crudo o la climatología. Pocas la miden contra el mejor modelo solo, que es la compuerta de este estudio.

### Revisiones

- **Vannitsem et al. (2021).** *Statistical Postprocessing for Weather Forecasts: Review, Challenges, and Avenues in a Big Data World.* BAMS 102(3). DOI 10.1175/BAMS-D-19-0308.1. Texto completo (arXiv 2004.06582).
  - En la operación se usan ventanas de entrenamiento móviles y cortas, por los cambios de versión de los modelos.
  - Para combinar pronósticos determinísticos, lo más simple es un promedio con pesos por anticipación.
  - Una combinación simple agrega habilidad si los pronósticos de entrada tienen suficiente habilidad.

### Sesgo por hora y MOS

- **Glahn y Lowry (1972).** *The Use of Model Output Statistics (MOS) in Objective Weather Forecasting.* J. Appl. Meteor. 11(8): 1203–1211. Resumen.
  - Una regresión entre lo observado y la salida del modelo, para cada anticipación.
- **Engel y Ebert (2007).** *Performance of Hourly Operational Consensus Forecasts (OCFs) in the Australian Region.* Wea. Forecasting 22(6): 1345–1359. DOI 10.1175/2007WAF2006104.1. Resumen.
  - 283 sitios.
  - Los errores varían con la hora de pronóstico: hay una modulación diurna sobre el crecimiento del error con el tiempo.
  - Contra un modelo regional fino, el consenso horario baja el error cuadrático medio un 47 % en temperatura y un 42 % en viento.
- **de Elía et al. (2025).** *Verification of global and regional NWP models over South America.* ECMWF Technical Memorandum 928. DOI 10.21957/85fc99659c. Texto completo.
  - Compara IFS, GFS y el WRF del SMN en 101 estaciones de Argentina, de 2020 a 2024.
  - El viento a 10 m tiene un ciclo diario significativo del sesgo en los tres modelos.
  - La temperatura tiene ciclos de sesgo distintos por modelo.
  - Es lo que también mostró la etapa A en estas estaciones.
- **Nota Técnica SMN 2020-81** (Cutraro, Righetti, García Skabar y Sacco). *Calibración de temperaturas pronosticadas.* Texto completo.
  - El SMN corrige en operación cada modelo con una regresión cuyos coeficientes actualiza un filtro de Kalman (RAFK).
  - En GFS, el ciclo diario del sesgo se elimina casi por completo.
- **Nota Técnica SMN 2024-162** (Righetti, Cutraro, García Skabar y Sacco). *Calibración de los pronósticos horarios de magnitud del viento.* Texto completo.
  - El mismo método para el viento horario, en WRF y GFS, de 2022 a 2023.
  - El sesgo queda «prácticamente eliminado para todos los plazos».

### Sesgo adaptativo y consenso

- **Cui, Toth, Zhu y Hou (2012).** *Bias Correction for Global Ensemble Forecast.* Wea. Forecasting 27(2): 396–410. DOI 10.1175/WAF-D-11-00011.1. Resumen.
  - El sesgo se sigue con un promedio con decaimiento.
  - Se usa en el NCEP desde 2006.
- **Woodcock y Engel (2005).** *Operational Consensus Forecasts.* Wea. Forecasting 20(1): 101–111. DOI 10.1175/WAF-831.1. Resumen.
  - Consenso de modelos corregidos de sesgo, con pesos según su error medio absoluto. Se adapta a los cambios de modelo en menos de 30 días.
  - En temperatura, el error medio absoluto de los días 0 a 2 es cerca de 40 % menor que el de sus componentes. El consenso con pesos le gana al promedio simple por cerca de 5 %.
- **National Blend of Models (NWS).** Texto completo: Veenhuis (2015), *Science Behind the National Blend of Models: Temperature Elements*, presentación del NWS/MDL; aviso SCN 20-78 del NWS (2020); descripción del NBM en NOMADS, versión 4.2.
  - El sesgo y el error medio absoluto de cada modelo se siguen con decaimiento, por punto, anticipación y variable.
  - Los pesos salen del error medio absoluto. Desde la versión 4, del error al cuadrado, en temperatura, viento y ráfaga.
  - Probaron también ridge y BMA. La conclusión fue: «Increasing complexity yielded diminishing returns» (más complejidad dio rendimientos decrecientes).
- **Delle Monache et al. (2011).** *Kalman Filter and Analog Schemes to Postprocess Numerical Weather Predictions.* Mon. Wea. Rev. 139(11): 3554–3570. DOI 10.1175/2011MWR3653.1. Resumen.
  - Viento a 10 m en 400 estaciones.
  - Una media móvil de 7 días casi elimina el sesgo, y el filtro de Kalman da algo parecido.

### Pesos estimados contra pesos iguales

- **Bates y Granger (1969).** *The Combination of Forecasts.* J. Oper. Res. Soc. 20(4): 451–468. Resumen.
  - Combinar dos pronósticos con pesos tomados de los errores pasados puede dar menos error que cada uno.
- **Smith y Wallis (2009).** *A Simple Explanation of the Forecast Combination Puzzle.* Oxford Bull. Econ. Stat. 71(3): 331–355. Resumen.
  - Los pesos estimados suelen perder contra el promedio simple por el error de estimarlos con muestras finitas.
- **Claeskens et al. (2016).** *The forecast combination puzzle: A simple theoretical explanation.* Int. J. Forecasting 32(3): 754–762. Texto completo (versión de autor).
  - Con pesos estimados, la combinación puede quedar sesgada y con más varianza.
  - No hay garantía de que la combinación «óptima» le gane a los pesos iguales, ni a los pronósticos originales.
- **Weigel et al. (2010).** *Risks of Model Weighting in Multimodel Climate Projections.* J. Climate 23(15): 4175–4191. Resumen.
  - Con pesos que no reflejan bien la habilidad, el promedio con pesos puede ser peor que con pesos iguales.

### Regresión multimodelo, EMOS y BMA

- **Krishnamurti et al. (1999).** *Improved Weather and Seasonal Climate Forecasts from Multimodel Superensemble.* Science 285: 1548–1550. Resumen.
  - Una regresión múltiple de los modelos contra lo observado. Superó a cada modelo y al promedio.
- **Gneiting et al. (2005).** *Calibrated Probabilistic Forecasting Using Ensemble Model Output Statistics and Minimum CRPS Estimation.* Mon. Wea. Rev. 133(5): 1098–1118. Texto completo.
  - EMOS: la media es un promedio de los miembros, corregido de sesgo y con pesos.
  - Los pesos negativos venían de la colinealidad entre modelos. Con pesos no negativos (EMOS+), la habilidad fue la misma.
  - Las ventanas de menos de 30 días empeoraron mucho el resultado.
- **Raftery et al. (2005).** *Using Bayesian Model Averaging to Calibrate Forecast Ensembles.* Mon. Wea. Rev. 133(5): 1155–1174. Resumen.
  - El pronóstico puntual tuvo una raíz del error cuadrático medio 7 % menor que la del mejor miembro del ensamble.

### Análogos y aprendizaje automático

- **Delle Monache et al. (2013).** *Probabilistic Weather Prediction with an Analog Ensemble.* Mon. Wea. Rev. 141(10): 3498–3516. Resumen.
  - Un solo modelo determinístico, con 12 a 15 meses de entrenamiento.
- **Rasp y Lerch (2018).** *Neural Networks for Postprocessing Ensemble Weather Forecasts.* Mon. Wea. Rev. 146(11): 3885–3900. Texto completo (arXiv 1805.09091).
  - Temperatura en 537 estaciones.
  - Con un año de entrenamiento, los bosques de cuantiles quedaron peor que EMOS local. Solo con nueve años fueron competitivos.
- **Schulz y Lerch (2022).** *Machine Learning Methods for Postprocessing Ensemble Forecasts of Wind Gusts: A Systematic Comparison.* Mon. Wea. Rev. 150(1): 235–257. Resumen.
  - Ráfagas, con 6 años de datos y 175 estaciones. Las redes superan a los demás métodos.

### Lluvia y tormentas

- **Hamill, Whitaker y Wei (2004).** *Ensemble Reforecasting.* Mon. Wea. Rev. 132(6): 1434–1447. Resumen.
  - Una regresión logística con la media del ensamble como único predictor de la lluvia.
- **Ebert (2001).** *Ability of a Poor Man's Ensemble to Predict the Probability and Distribution of Precipitation.* Mon. Wea. Rev. 129(10): 2461–2480. Resumen.
  - Siete modelos operativos. La cantidad de modelos que pronostican lluvia indica su probabilidad.
- **Ranjan y Gneiting (2010).** *Combining Probability Forecasts.* J. R. Stat. Soc. B 72(1): 71–91. Resumen.
  - Un promedio de probabilidades calibradas queda descalibrado. Hay que recalibrarlo.
- **Schmeits, Kok y Vogelezang (2005).** *Probabilistic Forecasting of (Severe) Thunderstorms in the Netherlands Using Model Output Statistics.* Wea. Forecasting 20(2): 134–148. Texto completo.
  - Regresión logística en ventanas de 6 h, con 5 predictores como máximo, porque más sobreajustaban.
  - Agrupan regiones para tener más casos.
- **Simon et al. (2018).** *Probabilistic Forecasting of Thunderstorms in the Eastern Alps.* Mon. Wea. Rev. 146(9): 2999–3009. Resumen.
  - Le gana a la climatología hasta 5 días antes, con precipitación convectiva y CAPE entre los predictores.

### En la región

- **Ruiz y Saulo (2011)**, Meteorol. Appl., DOI 10.1002/met.286, y **Ruiz, Saulo y Kalnay (2011)**, DOI 10.1002/met.262. Resumen.
  - Calibración de lluvia en Sudamérica. Siete algoritmos rindieron parecido.
  - A 48 h, el ensamble multimodelo fue el mejor en puntaje de Brier.
- **Righetti et al. (2025).** *Intercomparación de dos metodologías de calibración de pronósticos de temperatura.* CONGREMET XV. Texto completo.
  - RAFK contra EMOS en el ensamble del SMN.
- No se encontraron estudios publicados que combinen modelos globales determinísticos en estaciones argentinas, ni posproceso de la probabilidad de tormenta en el país.

## 3. Lista corta

Quedó fijada en `estudio/relevamiento/candidatos.py` antes de la primera prueba (commit `26c280f` de `tiempogl-trabajos`). Ningún parámetro se ajustó mirando los meses de prueba.

| Candidato | Variables | Qué hace | Entrenamiento | De dónde sale |
|---|---|---|---|---|
| `sesgo_hora` | temperatura y viento | resta a cada modelo su sesgo por estación y hora UTC, y promedia los modelos con pesos iguales | 90 días, por estación | MOS por hora; memorándum 928; notas del SMN |
| `ocf` | temperatura y viento | sesgo y error medio absoluto por estación y hora, con decaimiento de 5 % por día; pesos 1/EMA² | 90 días, por estación | OCF (Woodcock y Engel), NBM, Cui et al. |
| `regresion_hora` | temperatura y viento | la regresión con pesos no negativos de la etapa A, con una constante por hora UTC | 90 días, por estación | superensamble, EMOS+ y MOS por hora |
| `boosting` | temperatura y viento | árboles con gradiente (scikit-learn), pérdida de error absoluto; entradas: los modelos, su promedio, la hora y el día del año | hasta 365 días, por estación | aprendizaje automático (Rasp y Lerch; Schulz y Lerch) |
| `promedio_recalibrado` | lluvia, ráfagas y tormentas | promedio de las probabilidades calibradas de cada modelo, recalibrado con una logística de dos parámetros | hasta 365 días, por estación | Ranjan y Gneiting |
| `logistica_media` | lluvia, ráfagas y tormentas | logística con pocas entradas: promedio de los modelos, fracción de modelos sobre el umbral, la ventana de 6 h y, en tormentas, el CAPE medio | hasta 365 días, todas las estaciones juntas | Hamill et al. 2004, Ebert 2001, Schmeits et al. 2005 |

- El decaimiento de 5 % por día y los parámetros de `boosting` son elección propia. Las fuentes leídas no dan un valor.
- Si pasan varios métodos, queda el más simple. El orden de simple a complejo es: promedio, promedio con sesgo corregido, pesos según el error, `sesgo_hora`, `ocf`, `promedio_recalibrado`, regresión, `regresion_hora`, `logistica_media`, `boosting`.

Quedaron fuera, y por qué:

- **EMOS y BMA:** dan una distribución. Su pronóstico puntual es un promedio de modelos corregidos y con pesos, que ya cubren `ocf` y `regresion_hora`.
- **Filtro de Kalman (el RAFK del SMN):** es un sesgo adaptativo, la misma familia que `ocf`.
- **Pool lineal con transformación beta (Ranjan y Gneiting):** lo cubre la recalibración más simple de `promedio_recalibrado`.
- **Análogos, bosques de cuantiles y redes:** en las fuentes necesitan de 1 a 10 años de entrenamiento. Acá el entrenamiento es de 90 días, o de hasta 365.
- **Aprendizaje automático para eventos:** hay pocos eventos. En la etapa A hubo unas 245 ventanas de prueba con ráfaga y 430 con tormenta por día de anticipación.

## 4. Resultados de los candidatos

Con la medición corregida: cada estación sola, los dos bordes del día publicado y los modelos elegidos con el entrenamiento. Temperatura y viento tienen 30 meses de prueba (2024-06 a 2026-11). Lluvia, ráfagas y tormentas tienen 28 (2024-08 a 2026-11), salvo Sauce Viejo en ráfagas y tormentas: 12 meses, desde 2025-12.

### Viento en Rosario Aero

Meses ganados en el borde cercano y en el lejano, y peor mes de los dos bordes. ✔ marca lo que pasa.

| Día | Regresión (publicada en días 1 a 3) | Promedio (publicado en días 4 a 7) | `sesgo_hora` | `ocf` | `regresion_hora` | `boosting` |
|---|---|---|---|---|---|---|
| 1 | 24 y 28, −5,6 % | 8 y 14, −17,3 % | 17 y 26, −6,0 % | 19 y 27, −5,5 % | 25 y 30, −3,7 % | 21 y 26, −8,1 % |
| 2 | 27 y 28, −4,2 % | 13 y 18, −12,6 % | 27 y 27, −2,8 % | 27 y 28, −2,1 % | 30 y 29, −0,5 % | 27 y 27, −3,8 % |
| 3 | 27 y 29, −3,5 % | 18 y 23, −8,2 % | 28 y 29, −3,5 % | 27 y 30, −1,2 % | ✔ 30 y 30, +0,7 % | 24 y 28, −5,6 % |
| 4 | 29 y 30, −4,4 % | 23 y 27, −7,6 % | 29 y 30, −2,5 % | ✔ 30 y 30, +0,8 % | 29 y 30, −0,5 % | 28 y 30, −6,0 % |
| 5 | ✔ 30 y 30, +0,9 % | 27 y 28, −3,3 % | 30 y 29, −0,5 % | ✔ 30 y 30, +0,5 % | ✔ 30 y 30, +0,9 % | 26 y 29, −4,4 % |
| 6 | 28 y 29, −4,5 % | 28 y 30, −3,3 % | 29 y 29, −0,9 % | 29 y 30, −0,9 % | ✔ 30 y 30, +1,1 % | 27 y 28, −13,0 % |
| 7 | 28 y 26, −6,2 % | 30 y 29, −4,3 % | ✔ 30 y 30, +0,2 % | ✔ 30 y 30, +0,7 % | ✔ 30 y 30, +2,1 % | 29 y 28, −1,9 % |

- Mejora media de `regresion_hora` (borde cercano y lejano): día 1, 4,7 % y 6,6 %; día 2, 6,7 % y 7,9 %; día 3, 7,6 % y 10,6 %; día 4, 10,5 % y 10,9 %; día 5, 10,4 % y 11,3 %; día 6, 10,3 % y 12,5 %; día 7, 11,6 % y 13,3 %.
- Si se toma el más simple que pasa en cada día: `regresion_hora` en los días 3 y 6, `ocf` en los días 4 y 5, y `sesgo_hora` en el día 7.
- En el día 1, el borde cercano usa el día 0, que es la corrida vigente a cada hora: es un poco más cercano que el comienzo del día publicado.

### Viento en las otras estaciones

| Estación | Días que pasan (métodos) |
|---|---|
| Paraná | 1, solo borde lejano (`regresion_hora`); 2 y 3 (`regresion_hora`); 5 (`ocf`); 6 (`ocf`, `sesgo_hora`); 7 (`ocf`, `regresion_hora`, `sesgo_hora`) |
| Sauce Viejo | 1, solo borde lejano (`boosting`, `ocf`, `sesgo_hora`); 2 (`boosting`, `ocf`); 3 (`ocf`, `sesgo_hora`) |
| Gualeguaychú | 7 (`regresion_hora`) |
| Junín, Venado Tuerto, Marcos Juárez | ninguno |

En la mediana de las 7 estaciones, `regresion_hora` gana de 28 a 29 de 30 meses en el peor borde, con una mejora media de 8 % a 13 %. `ocf` gana de 27 a 29, con una mejora media de 9 % a 12 %.

### Temperatura

- No pasa ningún método, en ninguna estación ni día.
- En la mediana de las estaciones, `regresion_hora` y `ocf` ganan de 22 a 25 de 30 meses en el peor borde. Su mejora media va de 7 % a 11 %, y su peor mes, de −14 % a −35 %.
- En Rosario Aero, el método más cerca de cada día gana de 19 a 25 meses.
- Los peores meses están repartidos (2025-08, 2025-06, 2024-06, 2026-04 y 2026-10).
- Las temperaturas de −21 a −63 °C de CMA de abril y mayo de 2024 no explican el resultado. Esos valores entran en el entrenamiento de los meses de prueba de junio a agosto de 2024. Sin esos meses, `regresion_hora` pasaría en una sola de las 92 combinaciones de día, borde y estación.

### Lluvia, ráfagas y tormentas

- No pasa ningún método, en ninguna estación ni día.
- Los métodos más cerca son la regresión logística de la etapa A, `promedio_recalibrado` y `logistica_media`, según la variable y la estación.
- En Rosario Aero, el método más cerca de cada día gana de 13 a 21 de 28 meses en lluvia, de 15 a 20 en ráfagas y de 16 a 18 en tormentas. Su peor mes pierde entre 11 % y 424 %.
- En todas las estaciones, el método más cerca gana como mucho 25 de 28 meses. Con pocos eventos por mes, el puntaje de Brier de cada mes varía mucho.

**Sensibilidad.** En eventos, el mejor modelo solo se calibra con el entrenamiento de la anticipación que se prueba, y los métodos con el del día N. Se repitió todo con el mejor modelo solo calibrado con el día N (`sensibilidad-base-dia-*.csv`). Sigue sin pasar ningún método. La mediana de la mejora media en el borde cercano cambia entre −1 y +3 puntos según el método y la variable. La mediana del peor mes en ese borde queda entre −39 % y −103 %.

## Reparos

- **El medio del día publicado no se mide.** Se mide en sus dos bordes. Un día que pasa en los dos bordes no está probado en el medio.
- **Día 1 fuera de Rosario Aero:** solo el borde lejano. El día 0 se bajó solo de Rosario Aero.
- **El día 0 es la corrida vigente a cada hora:** su anticipación va de 0 a unas horas, un poco más cercana que el comienzo del día 1 publicado.
- **Los 9 modelos del modelo propio.** UKMO no entra: su licencia, CC BY-SA 4.0, pasaría al resultado.
- **Modelos elegidos por estación:** con cada estación sola, los modelos se eligen con el 90 % de las filas de esa estación. La publicación los elige con las filas de las 7 estaciones.
- **Filas sin valor:** entre el 4,4 % y el 7,8 % de las filas de prueba quedan sin valor porque falta un modelo elegido. Salen de la comparación de todos los métodos.
- **Meses cerrados:** la etapa A incluía diciembre de 2026 hasta el 22/12. Acá el último mes de prueba es noviembre de 2026, como en el ajuste semanal.
- **Pliegues mensuales:** cada mes se prueba con lo ajustado antes de que empiece. La publicación reajusta cada semana.
- **Muchas pruebas:** 10 métodos, 7 días y hasta 7 estaciones. Un pase aislado puede ser suerte.
- **Corrección después de la primera corrida:** la corrida de sensibilidad juntaba dos veces el mejor modelo solo. Se corrigió, se agregó un control que frena si se repite y se volvió a correr (commit `34fa8ae` de `tiempogl-trabajos`). Los candidatos no cambiaron.
- **Open-Meteo:** el estudio usó 355 llamadas el 28/12/2026: 353 para el día 0 de Rosario Aero y 2 de prueba. Quedaron anotadas en el contador compartido de `tiempogl-crudo`.

## Cómo repetirlo

En `tiempogl-trabajos`, con Python 3.13, después de los pasos de la etapa A (`python -m estudio bajar` y `python -m estudio pares`):

```bash
pip install -r requirements.txt -r requirements-estudio.txt -r requirements-relevamiento.txt
python -m estudio.relevamiento bajar-dia0    # día 0 de Rosario Aero (Open-Meteo); ya está en tiempogl-crudo
python -m estudio.relevamiento pares         # copia local del día 0 y sus pares
python -m estudio.relevamiento control       # con los parámetros por defecto da la etapa A
python -m estudio.relevamiento revision      # las tablas del punto 4.1
python -m estudio.relevamiento medir         # los métodos de la etapa A con la medición corregida
python -m estudio.relevamiento probar        # los candidatos de la lista corta
python -m estudio.relevamiento sensibilidad  # eventos con el mejor modelo solo calibrado con el día N
```

- Los resultados quedan en `resultados/relevamiento/`. Por cada corrida hay cuatro archivos:
  - `*-pliegues.csv`: el error de cada método por mes;
  - `*-modelos.csv`: los modelos y el mejor modelo solo de cada mes;
  - `*-compuerta.csv`: la compuerta por borde;
  - `*-dia-publicado.csv`: la compuerta de los dos bordes juntos.
- Desde el 28/12/2026, el ajuste de cada lunes (`estudio/ajuste.py`) usa la medición corregida, el día 0 y los tres métodos por hora de este estudio (ver `docs/estado.md`). Las corridas de este informe no cambian.
