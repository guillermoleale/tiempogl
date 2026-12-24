# Fase 8, etapa A: cuánto acierta cada modelo

Este informe mide cuánto acierta cada modelo de pronóstico en 7 estaciones del SMN de la región de Rosario, y si combinar modelos le gana al mejor modelo solo. Se miden temperatura, viento, lluvia, ráfagas y tormentas, con pronósticos de 1 a 7 días de anticipación. Los pronósticos y las observaciones van del 01/02/2024 al 22/12/2026. Es un estudio con datos pasados, hecho fuera del sitio. Esta etapa no genera ningún pronóstico y no agrega nada al sitio: las combinaciones de modelos se calculan solo en este estudio, para medirlas. Responde al criterio de aceptación de la etapa en PLAN.md: dice, por variable y horizonte, si algún método pasa la compuerta y por cuánto.

## Resultado

Según la compuerta de PLAN.md, a la etapa C pasa solo el viento.

- **Viento: pasa en los 7 días.** En los días 1 a 3 pasa la regresión con pesos no negativos: frente al EMA del mejor modelo solo, su mejora media de los meses es de 6,0 a 8,0 %, y la del peor mes, de 1,7 a 2,2 %. En los días 4 a 7 pasa el promedio simple: mejora media de 5,9 a 9,5 %, y del peor mes, de 0,5 a 1,8 %. En los días 4 a 6 también pasa la regresión, pero queda el método más simple.
- **Temperatura: no pasa ningún método.** El más cerca es la regresión: su mejora media de los meses es de 5,7 a 8,3 % y gana de 24 a 27 de los 31 meses, pero en el peor mes pierde por 3,0 a 11,1 %.
- **Lluvia, ráfagas y tormentas: no pasa ningún método.** En casi todos los días, el método más cerca tiene una mejora media de los meses de 0,9 a 11,1 %, pero pierde algunos meses, a veces por mucho. La excepción son las ráfagas del día 1: la mejora media de la regresión es de −3,8 %, por un mes en que pierde por 143,6 %; su Brier medio queda casi igual al del mejor modelo solo. Sin las ventanas `sin_grupo` de las 12 UTC, la lluvia da lo mismo.

Las cifras salen de `resultados/etapa-a/` de `tiempogl-trabajos`, commit `b7afbd1`. Temperatura y viento tienen 31 meses de prueba, de junio de 2024 a diciembre de 2026. Los eventos tienen 29 (28 en ráfagas del día 7), desde agosto de 2024, porque piden al menos 180 días de entrenamiento.

### Compuerta por variable y día

Mejora: 1 − error del método / error del mejor modelo solo, en el mismo mes y sobre las mismas filas. Cuando no pasa ningún método, la mejora es la del que estuvo más cerca: el que ganó más meses.

| Variable | Día | Meses de prueba | Método que pasa | Mejora media | Mejora mínima | Período y notas |
|---|---|---|---|---|---|---|
| Temperatura (EMA, °C) | 1 | 31 | ninguno | +7,0 % | −11,1 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 27 de 31 |
| Temperatura (EMA, °C) | 2 | 31 | ninguno | +6,6 % | −6,6 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 26 de 31 |
| Temperatura (EMA, °C) | 3 | 31 | ninguno | +5,7 % | −8,4 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 26 de 31 |
| Temperatura (EMA, °C) | 4 | 31 | ninguno | +7,4 % | −3,0 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 25 de 31 |
| Temperatura (EMA, °C) | 5 | 31 | ninguno | +8,1 % | −4,2 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 24 de 31 |
| Temperatura (EMA, °C) | 6 | 31 | ninguno | +6,5 % | −6,4 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 25 de 31 |
| Temperatura (EMA, °C) | 7 | 31 | ninguno | +8,3 % | −4,1 % | 2024-06 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 27 de 31 |
| Viento (EMA, km/h) | 1 | 31 | **regresión con pesos no negativos** | +6,0 % | +2,2 % | 2024-06 a 2026-12 |
| Viento (EMA, km/h) | 2 | 31 | **regresión con pesos no negativos** | +6,8 % | +2,1 % | 2024-06 a 2026-12 |
| Viento (EMA, km/h) | 3 | 31 | **regresión con pesos no negativos** | +8,0 % | +1,7 % | 2024-06 a 2026-12 |
| Viento (EMA, km/h) | 4 | 31 | **promedio simple** | +5,9 % | +0,5 % | 2024-06 a 2026-12; también pasan: regresión con pesos no negativos |
| Viento (EMA, km/h) | 5 | 31 | **promedio simple** | +7,5 % | +1,5 % | 2024-06 a 2026-12; también pasan: regresión con pesos no negativos |
| Viento (EMA, km/h) | 6 | 31 | **promedio simple** | +9,5 % | +1,8 % | 2024-06 a 2026-12; también pasan: regresión con pesos no negativos |
| Viento (EMA, km/h) | 7 | 31 | **promedio simple** | +8,8 % | +0,5 % | 2024-06 a 2026-12 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 1 | 29 | ninguno | +11,1 % | −3,5 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 2 | 29 | ninguno | +8,0 % | −9,8 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 22 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 3 | 29 | ninguno | +7,1 % | −31,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 20 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 4 | 29 | ninguno | +6,0 % | −18,6 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 5 | 29 | ninguno | +4,2 % | −72,4 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 24 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 6 | 29 | ninguno | +5,7 % | −23,8 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 22 de 29 |
| Lluvia ≥ 1 mm en 6 h (Brier) | 7 | 29 | ninguno | +3,3 % | −12,4 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 18 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 1 | 29 | ninguno | +10,3 % | −4,8 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 2 | 29 | ninguno | +8,0 % | −8,5 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 22 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 3 | 29 | ninguno | +6,8 % | −32,4 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 20 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 4 | 29 | ninguno | +6,0 % | −19,4 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 5 | 29 | ninguno | +4,3 % | −74,1 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 26 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 6 | 29 | ninguno | +6,0 % | −24,6 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Lluvia ≥ 1 mm en 6 h, sin las ventanas de las 12 UTC sin grupo de 6 h (Brier) | 7 | 29 | ninguno | +3,8 % | −13,8 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 19 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 1 | 29 | ninguno | −3,8 % | −143,6 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 18 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 2 | 29 | ninguno | +3,8 % | −16,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 19 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 3 | 29 | ninguno | +5,2 % | −30,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 21 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 4 | 29 | ninguno | +2,5 % | −28,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 19 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 5 | 29 | ninguno | +4,8 % | −25,2 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 23 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 6 | 29 | ninguno | +4,4 % | −13,3 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 22 de 29 |
| Ráfaga ≥ 50 km/h en 6 h (Brier) | 7 | 28 | ninguno | +1,6 % | −2,8 % | 2024-08 a 2026-12; el más cerca: pesos según el error, ganó 20 de 28 |
| Tormenta en 6 h (Brier) | 1 | 29 | ninguno | +2,7 % | −151,4 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 20 de 29 |
| Tormenta en 6 h (Brier) | 2 | 29 | ninguno | +4,2 % | −31,2 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 16 de 29 |
| Tormenta en 6 h (Brier) | 3 | 29 | ninguno | +0,9 % | −55,1 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 16 de 29 |
| Tormenta en 6 h (Brier) | 4 | 29 | ninguno | +4,3 % | −14,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 16 de 29 |
| Tormenta en 6 h (Brier) | 5 | 29 | ninguno | +3,5 % | −51,7 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 16 de 29 |
| Tormenta en 6 h (Brier) | 6 | 29 | ninguno | +4,8 % | −21,8 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 16 de 29 |
| Tormenta en 6 h (Brier) | 7 | 29 | ninguno | +3,0 % | −15,2 % | 2024-08 a 2026-12; el más cerca: regresión con pesos no negativos, ganó 17 de 29 |

### Error de cada modelo: temperatura

EMA (sesgo), pronóstico menos observado.

| Modelo | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 | Pares (máx.) | Período |
|---|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 1,45 (0,36) | 1,56 (0,37) | 1,66 (0,37) | 1,77 (0,40) | 1,94 (0,41) | 2,28 (0,31) | 2,49 (0,33) | 151.267 | 2024-02-04 a 2026-12-22 |
| ECMWF IFS 9 km | 1,37 (0,28) | 1,50 (0,29) | 1,61 (0,30) | 1,73 (0,29) | 1,90 (0,29) | 2,29 (0,29) | 2,52 (0,32) | 62.923 | 2025-10-01 a 2026-12-22 |
| ECMWF AIFS | 1,24 (0,04) | 1,32 (0,05) | 1,39 (0,07) | 1,51 (0,13) | 1,67 (0,13) | 1,82 (0,23) | 2,11 (0,31) | 95.736 | 2025-02-18 a 2026-12-22 |
| GFS | 1,93 (0,73) | 2,09 (0,89) | 2,19 (0,97) | 2,31 (1,05) | 2,52 (1,09) | 2,74 (1,04) | 2,98 (0,97) | 151.706 | 2024-02-01 a 2026-12-22 |
| ICON | 1,30 (0,28) | 1,42 (0,28) | 1,57 (0,30) | 1,77 (0,34) | 2,04 (0,38) | 2,31 (0,39) | — | 151.706 | 2024-02-01 a 2026-12-22 |
| GEM | 1,52 (0,23) | 1,68 (0,23) | 1,79 (0,24) | 1,97 (0,24) | 2,16 (0,22) | 2,48 (0,18) | 2,76 (0,19) | 151.706 | 2024-02-01 a 2026-12-22 |
| JMA | 2,22 (1,26) | 2,30 (1,29) | 2,39 (1,33) | 2,53 (1,40) | 2,71 (1,38) | 2,86 (1,33) | 3,09 (1,38) | 151.706 | 2024-02-01 a 2026-12-22 |
| ARPEGE | 1,69 (0,47) | 1,89 (0,59) | 2,02 (0,67) | — | — | — | — | 151.706 | 2024-02-01 a 2026-12-22 |
| UKMO 10 km | 1,54 (0,38) | 1,75 (0,53) | 1,87 (0,58) | 2,00 (0,71) | 2,17 (0,70) | 2,58 (0,72) | — | 104.016 | 2024-10-01 a 2026-12-22 |
| CMA | 3,03 (−0,65) | 3,18 (−0,87) | 3,35 (−0,96) | 3,59 (−1,05) | 2,50 (0,10) | 2,78 (0,07) | 3,12 (0,11) | 141.742 | 2024-02-01 a 2026-12-22 |

CMA, días 1 a 4: incluye temperaturas de −21 a −63 °C de abril y mayo de 2024 (ver «Reparos»).

### Error de cada modelo: viento

EMA (sesgo), pronóstico menos observado.

| Modelo | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 | Pares (máx.) | Período |
|---|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 4,56 (−1,13) | 4,70 (−1,13) | 4,84 (−1,12) | 5,01 (−1,07) | 5,27 (−1,10) | 5,62 (−0,89) | 5,98 (−0,93) | 151.261 | 2024-02-04 a 2026-12-22 |
| ECMWF IFS 9 km | 4,47 (−1,09) | 4,63 (−1,18) | 4,76 (−1,13) | 5,01 (−1,11) | 5,18 (−1,09) | 5,58 (−0,85) | 5,90 (−0,92) | 62.779 | 2025-10-01 a 2026-12-22 |
| ECMWF AIFS | 4,35 (−0,63) | 4,45 (−0,81) | 4,54 (−0,91) | 4,70 (−0,93) | 4,95 (−1,00) | 5,26 (−1,10) | 5,61 (−1,04) | 95.733 | 2025-02-18 a 2026-12-22 |
| GFS | 4,83 (1,54) | 5,05 (1,64) | 5,25 (1,65) | 5,51 (1,66) | 5,87 (1,55) | 6,30 (1,64) | 6,57 (1,62) | 151.700 | 2024-02-01 a 2026-12-22 |
| ICON | 4,05 (−0,72) | 4,21 (−0,65) | 4,44 (−0,58) | 4,75 (−0,66) | 5,19 (−0,69) | 5,59 (−0,57) | — | 151.700 | 2024-02-01 a 2026-12-22 |
| GEM | 4,88 (1,95) | 5,07 (1,87) | 5,34 (1,96) | 5,65 (2,03) | 6,08 (2,08) | 6,54 (2,32) | 6,88 (2,23) | 151.700 | 2024-02-01 a 2026-12-22 |
| JMA | 6,24 (−4,84) | 6,28 (−4,81) | 6,34 (−4,80) | 6,46 (−4,76) | 6,58 (−4,70) | 6,75 (−4,71) | 6,94 (−4,70) | 151.700 | 2024-02-01 a 2026-12-22 |
| ARPEGE | 4,55 (−1,64) | 4,75 (−1,76) | 4,97 (−1,75) | — | — | — | — | 19.040 | 2026-08-07 a 2026-12-22 |
| UKMO 10 km | 4,41 (−0,90) | 4,65 (−0,82) | 4,82 (−0,78) | 5,02 (−0,63) | 5,31 (−0,73) | 5,69 (−0,62) | — | 97.047 | 2024-10-01 a 2026-12-22 |
| CMA | 5,01 (1,50) | 5,13 (1,42) | 5,34 (1,43) | 5,67 (1,47) | 6,13 (1,33) | 6,42 (1,24) | 6,63 (1,32) | 141.736 | 2024-02-01 a 2026-12-22 |

### Error de cada modelo: lluvia6

EMA (sesgo), pronóstico menos observado.

| Modelo | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 | Pares (máx.) | Período |
|---|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 0,92 (−0,03) | 1,02 (−0,01) | 1,01 (−0,05) | 1,07 (−0,03) | 1,18 (0,05) | 1,24 (0,05) | 1,29 (0,04) | 23.152 | 2024-02-04 a 2026-12-22 |
| ECMWF IFS 9 km | 0,91 (−0,02) | 1,04 (0,02) | 1,02 (−0,02) | 1,09 (0,00) | 1,18 (0,04) | 1,21 (−0,08) | 1,35 (0,09) | 9.743 | 2025-10-01 a 2026-12-22 |
| ECMWF AIFS | 0,77 (−0,06) | 0,83 (−0,05) | 0,86 (−0,07) | 0,91 (−0,09) | 0,96 (−0,11) | 0,99 (−0,16) | 1,09 (−0,12) | 14.552 | 2025-02-18 a 2026-12-22 |
| GFS | 0,83 (−0,21) | 0,88 (−0,21) | 0,89 (−0,22) | 0,92 (−0,25) | 0,88 (−0,47) | 0,88 (−0,50) | 0,90 (−0,51) | 23.224 | 2024-02-01 a 2026-12-22 |
| ICON | 0,81 (−0,15) | 0,87 (−0,13) | 0,91 (−0,13) | 0,98 (−0,09) | 1,08 (−0,06) | 1,10 (−0,15) | — | 23.224 | 2024-02-01 a 2026-12-22 |
| GEM | 0,88 (−0,08) | 0,93 (−0,09) | 0,97 (−0,11) | 1,07 (−0,03) | 1,09 (−0,07) | 1,18 (−0,04) | 1,27 (−0,01) | 23.224 | 2024-02-01 a 2026-12-22 |
| JMA | 0,92 (−0,13) | 0,97 (−0,10) | 0,97 (−0,12) | 1,06 (−0,09) | 1,15 (−0,06) | 1,22 (−0,05) | 1,26 (−0,09) | 23.224 | 2024-02-01 a 2026-12-22 |
| ARPEGE | 0,85 (−0,13) | 0,94 (−0,08) | 0,97 (−0,11) | — | — | — | — | 23.224 | 2024-02-01 a 2026-12-22 |
| UKMO 10 km | 1,00 (0,01) | 1,04 (0,04) | 1,06 (0,01) | 1,14 (−0,02) | 1,34 (0,03) | 1,34 (0,05) | — | 15.150 | 2024-10-01 a 2026-12-22 |
| CMA | 0,88 (−0,20) | 0,99 (−0,14) | 1,05 (−0,09) | 1,12 (−0,06) | 1,24 (0,09) | 1,31 (0,11) | 1,39 (0,08) | 21.757 | 2024-02-01 a 2026-12-22 |

En las tablas de Brier, cada modelo calibrado se promedia solo en los meses en que entró, que no son los mismos de la climatología y de los métodos. Esas filas no se comparan de forma directa. ECMWF IFS 9 km entra en eventos solo de septiembre a diciembre de 2026, meses de más lluvia y tormentas: su Brier medio sale peor o casi igual que el de la climatología de la tabla, pero en sus meses le gana a la climatología y queda cerca de ECMWF IFS 0,25°. UKMO 10 km entra en pocos meses, distintos según el día: por eso su Brier salta de un día a otro.

### Brier medio de los meses de prueba: lluvia6

Promedio simple de los meses. Climatología y métodos, de todos los meses; cada modelo calibrado, solo de los meses en que entró.

|  | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 |
|---|---|---|---|---|---|---|---|
| climatología | 0,0668 | 0,0666 | 0,0668 | 0,0666 | 0,0669 | 0,0669 | 0,0667 |
| mejor modelo solo | 0,0450 | 0,0465 | 0,0507 | 0,0527 | 0,0577 | 0,0605 | 0,0633 |
| promedio simple | 0,0429 | 0,0465 | 0,0494 | 0,0526 | 0,0566 | 0,0602 | 0,0626 |
| pesos según el error | 0,0428 | 0,0463 | 0,0493 | 0,0525 | 0,0565 | 0,0601 | 0,0626 |
| regresión con pesos no negativos | 0,0404 | 0,0433 | 0,0464 | 0,0497 | 0,0542 | 0,0582 | 0,0616 |
| ECMWF IFS 0,25° calibrado | 0,0491 | 0,0531 | 0,0545 | 0,0576 | 0,0583 | 0,0624 | 0,0627 |
| ECMWF IFS 9 km calibrado | 0,0660 | 0,0791 | 0,0853 | 0,0761 | 0,0773 | 0,0937 | 0,0812 |
| ECMWF AIFS calibrado | 0,0392 | 0,0413 | 0,0441 | 0,0453 | 0,0537 | 0,0587 | 0,0619 |
| GFS calibrado | 0,0496 | 0,0524 | 0,0554 | 0,0571 | 0,0627 | 0,0642 | 0,0648 |
| ICON calibrado | 0,0470 | 0,0501 | 0,0548 | 0,0566 | 0,0605 | 0,0617 | — |
| GEM calibrado | 0,0500 | 0,0537 | 0,0570 | 0,0592 | 0,0612 | 0,0642 | 0,0643 |
| JMA calibrado | 0,0524 | 0,0542 | 0,0557 | 0,0597 | 0,0601 | 0,0643 | 0,0638 |
| ARPEGE calibrado | 0,0477 | 0,0522 | 0,0544 | — | — | — | — |
| UKMO 10 km calibrado | 0,0544 | 0,0704 | 0,0558 | 0,0730 | 0,0900 | 0,0668 | — |
| CMA calibrado | 0,0588 | 0,0592 | 0,0620 | 0,0635 | 0,0628 | 0,0633 | 0,0629 |
| casos (eventos) | 18879 (1342) | 18890 (1340) | 18864 (1340) | 18847 (1334) | 18853 (1341) | 18857 (1342) | 18901 (1342) |

### Brier medio de los meses de prueba: racha6

Promedio simple de los meses. Climatología y métodos, de todos los meses; cada modelo calibrado, solo de los meses en que entró.

|  | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 |
|---|---|---|---|---|---|---|---|
| climatología | 0,0412 | 0,0412 | 0,0413 | 0,0407 | 0,0411 | 0,0412 | 0,0424 |
| mejor modelo solo | 0,0322 | 0,0317 | 0,0346 | 0,0351 | 0,0387 | 0,0397 | 0,0418 |
| promedio simple | 0,0318 | 0,0323 | 0,0335 | 0,0351 | 0,0376 | 0,0392 | 0,0412 |
| pesos según el error | 0,0318 | 0,0322 | 0,0334 | 0,0351 | 0,0375 | 0,0392 | 0,0412 |
| regresión con pesos no negativos | 0,0320 | 0,0309 | 0,0327 | 0,0342 | 0,0367 | 0,0385 | 0,0416 |
| GFS calibrado | 0,0361 | 0,0364 | 0,0371 | 0,0378 | 0,0393 | 0,0401 | 0,0416 |
| ICON calibrado | 0,0314 | 0,0317 | 0,0338 | 0,0351 | 0,0380 | 0,0391 | — |
| GEM calibrado | 0,0342 | 0,0341 | 0,0342 | 0,0365 | 0,0397 | 0,0414 | 0,0415 |
| UKMO 10 km calibrado | 0,0388 | 0,0287 | 0,0403 | 0,0409 | — | 0,0412 | — |
| CMA calibrado | 0,0400 | 0,0400 | 0,0405 | 0,0422 | 0,0414 | 0,0417 | 0,0404 |
| casos (eventos) | 5852 (245) | 5858 (245) | 5854 (245) | 5850 (243) | 5856 (245) | 5844 (245) | 5620 (244) |

### Brier medio de los meses de prueba: tormenta6

Promedio simple de los meses. Climatología y métodos, de todos los meses; cada modelo calibrado, solo de los meses en que entró.

|  | Día 1 | Día 2 | Día 3 | Día 4 | Día 5 | Día 6 | Día 7 |
|---|---|---|---|---|---|---|---|
| climatología | 0,0730 | 0,0726 | 0,0730 | 0,0725 | 0,0730 | 0,0728 | 0,0728 |
| mejor modelo solo | 0,0504 | 0,0514 | 0,0544 | 0,0574 | 0,0615 | 0,0627 | 0,0677 |
| promedio simple | 0,0509 | 0,0523 | 0,0549 | 0,0571 | 0,0614 | 0,0648 | 0,0675 |
| pesos según el error | 0,0507 | 0,0521 | 0,0547 | 0,0569 | 0,0613 | 0,0646 | 0,0674 |
| regresión con pesos no negativos | 0,0481 | 0,0497 | 0,0518 | 0,0544 | 0,0597 | 0,0615 | 0,0662 |
| ECMWF IFS 0,25° calibrado | 0,0579 | 0,0604 | 0,0630 | 0,0623 | 0,0628 | 0,0672 | 0,0693 |
| ECMWF IFS 9 km calibrado | 0,0842 | 0,1073 | 0,1105 | 0,0953 | 0,0995 | 0,1204 | 0,1017 |
| ECMWF AIFS calibrado | 0,0451 | 0,0445 | 0,0466 | 0,0462 | 0,0539 | 0,0537 | 0,0604 |
| GFS calibrado | 0,0598 | 0,0602 | 0,0621 | 0,0632 | 0,0667 | 0,0690 | 0,0701 |
| ICON calibrado | 0,0529 | 0,0546 | 0,0597 | 0,0631 | 0,0678 | 0,0699 | — |
| GEM calibrado | 0,0569 | 0,0613 | 0,0650 | 0,0640 | 0,0695 | 0,0715 | 0,0696 |
| JMA calibrado | 0,0608 | 0,0612 | 0,0639 | 0,0660 | 0,0669 | 0,0702 | 0,0724 |
| ARPEGE calibrado | 0,0502 | 0,0553 | 0,0570 | — | — | — | — |
| UKMO 10 km calibrado | 0,0629 | 0,0926 | 0,0587 | 0,0793 | 0,1120 | 0,0747 | — |
| CMA calibrado | 0,0720 | 0,0661 | 0,0678 | 0,0669 | 0,0610 | 0,0627 | 0,0659 |
| casos (eventos) | 5852 (432) | 5858 (431) | 5842 (431) | 5850 (429) | 5832 (432) | 5844 (432) | 5860 (432) |

### Sesgo por hora UTC: temperatura, día 1

| Modelo | 00 | 03 | 06 | 09 | 12 | 15 | 18 | 21 |
|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 0,3 | 0,6 | 0,8 | 1,1 | 0,8 | 0,3 | −0,0 | −0,6 |
| ECMWF IFS 9 km | 0,2 | 0,5 | 0,5 | 0,8 | 0,6 | 0,4 | 0,1 | −0,5 |
| ECMWF AIFS | 0,3 | −0,2 | −0,2 | 1,1 | 0,2 | −0,7 | 0,4 | −0,6 |
| GFS | 0,1 | 0,3 | 0,4 | 0,6 | 1,2 | 1,3 | 1,2 | 0,3 |
| ICON | 0,3 | 0,5 | 0,5 | 0,7 | 0,3 | 0,2 | 0,2 | −0,0 |
| GEM | 0,2 | 0,2 | 0,4 | 0,4 | 0,1 | 0,1 | 0,1 | 0,2 |
| JMA | 1,8 | 1,8 | 2,0 | 3,0 | 1,4 | −0,1 | 0,8 | 0,3 |
| ARPEGE | 0,8 | 0,9 | 1,2 | 1,6 | 0,4 | −0,2 | −0,1 | −0,0 |
| UKMO 10 km | 0,4 | 1,1 | 1,2 | 1,2 | 0,7 | −0,1 | −0,3 | −0,5 |
| CMA | −0,3 | −0,4 | 0,1 | 0,7 | 0,3 | −1,2 | −1,7 | −1,8 |

### Sesgo por hora UTC: temperatura, día 5

| Modelo | 00 | 03 | 06 | 09 | 12 | 15 | 18 | 21 |
|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 0,4 | 0,7 | 1,0 | 1,2 | 0,9 | 0,2 | −0,1 | −0,6 |
| ECMWF IFS 9 km | 0,2 | 0,5 | 0,7 | 1,0 | 0,7 | 0,3 | 0,0 | −0,6 |
| ECMWF AIFS | 0,4 | −0,1 | −0,1 | 1,3 | 0,3 | −0,6 | 0,5 | −0,5 |
| GFS | 0,5 | 0,7 | 0,8 | 1,0 | 1,5 | 1,6 | 1,7 | 0,7 |
| ICON | 0,3 | 0,5 | 0,7 | 0,9 | 0,3 | 0,2 | 0,2 | 0,0 |
| GEM | 0,3 | 0,3 | 0,4 | 0,5 | 0,1 | 0,0 | 0,1 | 0,2 |
| JMA | 1,9 | 2,0 | 2,2 | 3,2 | 1,6 | 0,0 | 0,8 | 0,3 |
| UKMO 10 km | 0,7 | 1,4 | 1,6 | 1,7 | 1,0 | 0,2 | −0,0 | −0,1 |
| CMA | 0,6 | 0,7 | 1,1 | 1,6 | 1,0 | −0,8 | −1,2 | −1,2 |

### Sesgo por hora UTC: viento, día 1

| Modelo | 00 | 03 | 06 | 09 | 12 | 15 | 18 | 21 |
|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 1,0 | 0,8 | 0,8 | 1,0 | −1,1 | −3,4 | −3,2 | −2,3 |
| ECMWF IFS 9 km | 0,7 | 0,8 | 0,8 | 1,1 | −1,7 | −3,2 | −2,9 | −2,3 |
| ECMWF AIFS | 1,3 | 0,8 | 1,4 | 1,9 | −0,6 | −3,6 | −2,7 | −1,4 |
| GFS | 3,3 | 3,2 | 2,9 | 2,8 | 1,5 | −0,2 | −0,3 | 0,5 |
| ICON | −0,4 | −0,4 | −0,1 | 0,2 | −0,7 | −1,3 | −1,2 | −1,2 |
| GEM | 2,9 | 3,0 | 3,1 | 3,4 | 2,2 | 0,4 | 0,3 | 1,6 |
| JMA | −2,4 | −3,3 | −3,0 | −2,2 | −5,0 | −8,0 | −7,2 | −5,5 |
| ARPEGE | −0,6 | −0,0 | 0,5 | 0,7 | −2,2 | −4,0 | −3,5 | −1,8 |
| UKMO 10 km | 1,2 | 1,0 | 1,0 | 1,2 | −1,6 | −3,3 | −3,0 | −1,7 |
| CMA | 3,8 | 3,4 | 3,3 | 3,4 | 1,8 | −0,6 | −0,8 | 0,4 |

### Sesgo por hora UTC: viento, día 5

| Modelo | 00 | 03 | 06 | 09 | 12 | 15 | 18 | 21 |
|---|---|---|---|---|---|---|---|---|
| ECMWF IFS 0,25° | 1,1 | 0,9 | 0,8 | 1,1 | −1,0 | −3,3 | −3,2 | −2,2 |
| ECMWF IFS 9 km | 0,8 | 1,0 | 0,9 | 1,2 | −1,5 | −3,2 | −2,9 | −2,2 |
| ECMWF AIFS | 1,0 | 0,6 | 1,0 | 1,5 | −1,0 | −4,0 | −3,2 | −1,8 |
| GFS | 3,6 | 3,5 | 3,1 | 2,8 | 1,5 | −0,3 | −0,2 | 0,9 |
| ICON | −0,2 | −0,1 | 0,1 | 0,3 | −0,7 | −1,4 | −1,3 | −1,0 |
| GEM | 3,0 | 3,3 | 3,5 | 3,6 | 2,3 | 0,1 | 0,3 | 1,8 |
| JMA | −2,3 | −3,1 | −2,8 | −2,2 | −4,8 | −7,6 | −7,0 | −5,5 |
| UKMO 10 km | 1,4 | 1,0 | 1,0 | 1,3 | −1,3 | −3,0 | −2,9 | −1,5 |
| CMA | 3,7 | 3,1 | 3,0 | 3,1 | 1,9 | −1,0 | −1,0 | 0,4 |

### Sesgo por hora UTC: lluvia6, día 1 (mm en 6 h)

| Modelo | 00 | 06 | 12 | 18 |
|---|---|---|---|---|
| ECMWF IFS 0,25° | 0,0 | 0,1 | −0,2 | −0,0 |
| ECMWF IFS 9 km | 0,0 | 0,0 | −0,2 | 0,0 |
| ECMWF AIFS | −0,2 | −0,0 | −0,2 | 0,1 |
| GFS | −0,2 | −0,0 | −0,4 | −0,2 |
| ICON | −0,2 | −0,0 | −0,2 | −0,1 |
| GEM | −0,1 | 0,0 | −0,1 | −0,1 |
| JMA | −0,0 | −0,1 | −0,5 | −0,0 |
| ARPEGE | −0,2 | 0,0 | −0,2 | −0,1 |
| UKMO 10 km | −0,1 | 0,1 | −0,0 | 0,0 |
| CMA | −0,2 | −0,0 | −0,3 | −0,3 |

## Datos

Todas las horas del informe están en UTC.

### Estaciones

Las 7 estaciones salen de la lista de estaciones de los datos abiertos del SMN, con número OMM y código OACI.

| OACI | OMM | Estación | Qué se verifica |
|---|---|---|---|
| SAAR | 87480 | Rosario Aero | temperatura, viento, lluvia, ráfagas y tormentas |
| SAAV | 87371 | Sauce Viejo Aero | temperatura, viento y lluvia; ráfagas y tormentas desde mayo de 2025 |
| SAAP | 87374 | Paraná Aero | temperatura, viento y lluvia |
| SAFV | 87468 | Venado Tuerto Aero | temperatura, viento y lluvia, sin las ventanas de las 06 y las 12 UTC |
| SAOM | 87467 | Marcos Juárez Aero | temperatura, viento y lluvia; ventanas de las 06 y las 12 UTC solo en 182 y 179 días |
| SAAJ | 87548 | Junín Aero | temperatura, viento y lluvia |
| SAAG | 87497 | Gualeguaychú Aero | temperatura, viento y lluvia, sin las ventanas de las 06 y las 12 UTC |

Ráfagas y tormentas se verifican solo en Rosario y Sauce Viejo: son las únicas con partes METAR las 24 horas.

### Variables

| Variable | Qué es | Observado | Pronóstico de cada modelo | Medida |
|---|---|---|---|---|
| temperatura | temperatura de cada hora, en °C | SMN, dato horario | `temperature_2m` de esa hora | EMA y sesgo |
| viento | velocidad del viento de cada hora, en km/h | SMN, dato horario | `wind_speed_10m` de esa hora | EMA y sesgo |
| lluvia6 | 1 mm o más de lluvia en 6 h | SYNOP, lluvia de 6 h | suma de `precipitation` de las 6 horas | Brier del evento; EMA y sesgo de los mm en las tablas por modelo |
| racha6 | ráfaga de 50 km/h o más en 6 h | METAR, la ráfaga más fuerte de la ventana | máximo de `wind_gusts_10m` de las 6 horas | Brier |
| tormenta6 | tormenta en 6 h | METAR con TS, VCTS o RETS | máximo de `cape` y suma de `precipitation` de las 6 horas | Brier |

- Las ventanas de 6 h terminan a las 00, 06, 12 y 18 UTC. Cada una toma las 6 horas previas a su fin: (t − 6 h, t].
- La hora de cada par es la de la observación. En las ventanas, la de su fin.
- Un modelo tiene pronóstico de una ventana solo si tiene las 6 horas. Si falta una, ese modelo queda sin dato en esa ventana.

### Pronósticos

- **Fuente:** API de pronósticos pasados de Open-Meteo. Según Open-Meteo, la serie `{variable}_previous_day1` es «el valor pronosticado 24 horas antes de la hora válida», y así hasta el día 7. En este informe, «día N» es ese horizonte.
- **Punto:** la celda más cercana a cada estación, sin corregir por altura (`elevation=nan`, `cell_selection=nearest`), como el panel del sitio.
- Ráfagas y CAPE se pidieron solo en Rosario y Sauce Viejo.
- ECMWF IFS 0,25° y ECMWF IFS 9 km se miden como dos modelos distintos. No se empalman.

Qué trae cada modelo, en porcentaje de las horas del período pedido, promedio de las estaciones. El detalle por variable y día está en `resultados/etapa-a/controles.md` de `tiempogl-trabajos`.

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

- Un modelo sin ráfagas no entra en racha6.
- CAPE no se verifica, porque no hay medición. Entra solo como dato para predecir tormentas. Un modelo sin CAPE, o con CAPE en menos del 90 % de las filas de un pliegue, entra en tormenta6 solo con su lluvia en ese pliegue.

### Observaciones

| Variable | Fuente | Cómo se lee |
|---|---|---|
| temperatura y viento | SMN, dato horario | hora oficial argentina (UTC−3), pasada a UTC |
| lluvia de 6 h | partes SYNOP, vía OGIMET | grupos de lluvia 6RRRtR de las secciones 1 y 3, según el indicador iR del parte |
| ráfagas y tormentas | partes METAR, archivo del IEM | ráfaga del grupo de viento; tormenta si algún grupo del cuerpo del parte es TS, solo o con un fenómeno (como TSRA), VCTS o RETS |

**Lluvia de 6 h.**

- La ventana vale el grupo de 6 h del parte, si lo trae. Si el parte dice que no llovió (iR = 3), vale 0. La lluvia inapreciable vale 0.
- Excepción a las 12 UTC: si el parte dice que no llovió (iR = 3), pero están las de 6 h de las 18, 00 y 06 UTC anteriores y suman más de 0, los partes no cierran y la ventana queda sin dato.
- A las 12 UTC, en la región, la sección 1 trae la lluvia de 24 h y la sección 3 trae la de 6 h solo si llovió en esas 6 h. Si el parte trae la de 24 h y no la de 6 h, la ventana vale 0 (rotulada `sin_grupo` en los pares).
  - Control: hay 639 partes de las 12 UTC con solo la de 24 h y con las tres de 6 h anteriores (18, 00 y 06 UTC). En 555, la de 24 h es igual a la suma de las tres; en otros 69, difiere a lo sumo por el redondeo del código RRR, y en 15, por más.
  - El redondeo es la suma de media unidad de cada uno de los 4 valores: 0,05 mm por debajo de 1 mm y 0,5 mm desde 1 mm, porque el código RRR da décimas bajo 1 mm y mm enteros desde ahí.
  - Si están las tres de 6 h anteriores y la de 24 h difiere de su suma por más que el redondeo, los partes no cierran y la ventana queda sin dato. Si falta la de las 18 o la de las 00 UTC, vale 0 sin control.
- La ventana de las 12 UTC cuenta solo si la estación dio la de 6 h de las 06 UTC de ese día, llueva o no. Venado Tuerto, Marcos Juárez y Gualeguaychú cierran de noche: casi nunca dan la lluvia de las 06 UTC, y a las 12 UTC dan la de 12 h. En los días con lluvia no se puede saber su lluvia de 6 h; sin esta regla quedarían solo sus días secos. Por eso Venado Tuerto y Gualeguaychú no tienen ventanas de las 06 ni de las 12 UTC. Marcos Juárez tiene ventana de las 06 UTC en los 182 días en que dio la lluvia de 6 h a esa hora, y de las 12 UTC en 179.
- La compuerta de lluvia se calcula también sin las ventanas `sin_grupo`.

**Ráfagas y tormentas.**

- Cada parte METAR cae en la ventana de 6 h que lo contiene. Un parte de las 06:00 justas cae en la ventana que termina a las 06 UTC.
- Una ventana cuenta solo si tiene partes en al menos 5 horas distintas. Los partes de una misma hora cuentan una vez.
- La ráfaga de la ventana es la más fuerte informada. Si ningún parte informa ráfaga, vale 0.
- Tormenta: 1 si algún parte de la ventana trae TS (solo o con un fenómeno, como TSRA), VCTS o RETS, y 0 si no. Se lee solo el cuerpo del parte: lo que viene después de RMK, TEMPO, BECMG o NOSIG no cuenta.

### Faltantes

- Lo que falta queda «sin dato». No se rellena ni se interpola.
- Sauce Viejo no tiene partes METAR en el IEM antes de mayo de 2025. Se revisó aparte con un pedido de junio de 2024, que volvió vacío. Sus ráfagas y tormentas empiezan en mayo de 2025.
- Venado Tuerto y Gualeguaychú no tienen ventanas de lluvia de las 06 y las 12 UTC. Marcos Juárez las tiene en 182 y 179 días.
- Los modelos que empiezan después del 01/02/2024 (ECMWF IFS 9 km, ECMWF AIFS y UKMO 10 km) y los que no traen algún día o alguna variable entran solo en los meses en que tienen datos suficientes (ver «Métodos»).

## Métodos

Todo lo de esta sección es cálculo propio, hecho sobre los datos de las fuentes, fuera del sitio y solo para medir. Cada método se ajusta solo con datos de entrenamiento.

### Medidas

- **Error medio absoluto (EMA):** promedio de |pronóstico − observado|. Más bajo es mejor.
- **Sesgo:** promedio de pronóstico − observado. Positivo quiere decir que el modelo pronostica de más.
- **Puntaje de Brier:** promedio de (probabilidad − observado)², con observado 1 si hubo evento y 0 si no. Va de 0 a 1. Más bajo es mejor.
- **Tablas de error por modelo:** EMA y sesgo de cada modelo sin tocar, con todos sus pares, por día. Por hora UTC, este informe muestra solo el sesgo, cada 3 h, en los días 1 y 5. El EMA y el sesgo de cada hora y cada día están en `resultados/etapa-a/modelos-por-hora.csv` de `tiempogl-trabajos`.

### Temperatura y viento

De más simple a más complejo:

1. **Mejor modelo solo:** el modelo con menor EMA en el entrenamiento, sin tocar. Es uno solo para todas las estaciones.
2. **Promedio simple:** promedio de los modelos.
3. **Promedio con sesgo corregido:** a cada modelo se le resta su sesgo del entrenamiento, por modelo y estación. Después se promedian.
4. **Pesos según el error:** promedio de los modelos corregidos por sesgo, con pesos 1/EMA. El EMA es el de cada modelo corregido en el entrenamiento, con todas las estaciones juntas.
5. **Regresión con pesos no negativos:** por estación, observado ≈ constante + suma de peso × modelo, con pesos ≥ 0 y la constante libre (mínimos cuadrados no negativos).

Una estación entra al mes de prueba solo si tiene al menos 2 filas de entrenamiento por modelo, más 2. Así cada estación tiene con qué ajustar su sesgo y su regresión, y los cinco métodos se miden sobre las mismas filas.

### Eventos: lluvia, ráfaga y tormenta en 6 h

Umbrales: lluvia de 1 mm o más; ráfaga de 50 km/h o más; tormenta, cualquier parte METAR de la ventana con tormenta.

Cada modelo da una probabilidad del evento con una regresión logística sobre su propio pronóstico. Se ajusta en el entrenamiento, con todas las estaciones juntas y una penalización L2 de 0,001 sobre los coeficientes. Las entradas son:

- lluvia: el logaritmo de la lluvia de 6 h, log(1 + mm);
- ráfaga: la ráfaga máxima de las 6 h, en km/h, dividida por 10;
- tormenta: log(1 + CAPE) con la CAPE máxima de las 6 h, en J/kg, y log(1 + mm) con la lluvia de 6 h. Un modelo sin CAPE, o con CAPE en menos del 90 % de las filas del pliegue, entra solo con la lluvia.

Si la suma de 6 h de un modelo da negativa, se toma como 0, en cualquier modelo. Una CAPE negativa también se toma como 0. Esa probabilidad es la del modelo «calibrado». Con las de todos los modelos, de más simple a más complejo:

1. **Mejor modelo solo:** la probabilidad calibrada del modelo con menor Brier en el entrenamiento.
2. **Promedio simple:** promedio de las probabilidades calibradas.
3. **Pesos según el error:** promedio de las probabilidades calibradas, con pesos 1/Brier del entrenamiento.
4. **Regresión con pesos no negativos:** una regresión logística conjunta con las entradas de todos los modelos, con pesos ≥ 0. Más pronóstico da más probabilidad.

- En eventos no hay promedio con sesgo corregido.
- En eventos, el mejor modelo solo ya está calibrado. La compuerta mide si combinar modelos suma algo a calibrar uno solo.
- Referencia: la **climatología**, la frecuencia del evento en el entrenamiento, usada como probabilidad fija. Aparece en las tablas de Brier, junto con cada modelo calibrado por separado. No entra en la compuerta.

### Validación hacia adelante

- Cada pliegue prueba un mes calendario y entrena solo con datos anteriores a ese mes. Nunca se parten los datos al azar.
- Temperatura y viento: se entrena con los 90 días anteriores al mes. El mes se prueba solo si la tabla tiene datos desde 90 días antes de que empiece. No se revisan huecos dentro de esos 90 días: los cubre la regla de cobertura de abajo.
- Eventos: se entrena con hasta 365 días anteriores al mes. Entre el primer dato de la tabla, o 365 días antes del mes, y el comienzo del mes tiene que haber al menos 180 días. Además, las filas comunes del entrenamiento tienen que tener al menos 10 eventos.
- Cada variable y cada día (1 a 7) se evalúan por separado.
- **Modelos de cada pliegue:** entran los que tienen pronóstico en al menos el 90 % de las filas del entrenamiento y en al menos el 90 % de las del mes de prueba. Una fila es una estación y una hora (o una ventana) con observación y con pronóstico de algún modelo, con todas las estaciones juntas. Un modelo que falta en una estación de siete no llega al 90 %. Se usan solo las filas donde todos ellos tienen dato. Así todos los métodos se miden sobre las mismas filas.
- Un pliegue necesita al menos 2 modelos. Si no los tiene, el mes no se prueba.
- Por eso los modelos de cada pliegue cambian según el mes y el día. Por ejemplo, ICON y UKMO 10 km no entran en el día 7, y ARPEGE entra solo en los días 1 a 3, y en viento solo en 2 meses. UKMO 10 km entra en 15 meses o menos: en muchos le faltan horas y no llega al 90 %.
- El mejor modelo solo se elige en cada pliegue, con el entrenamiento. No es el que mejor anduvo en el mes de prueba, y puede cambiar de un mes a otro.

### Compuerta

- **Regla de PLAN.md:** un método pasa en una variable y un día solo si le gana al mejor modelo solo en todos los tramos de prueba; si dos empatan, queda el más simple. En este estudio, cada tramo es un mes, y si pasan varios métodos queda el más simple, en el orden de arriba.
- Un mes en que el método no da resultado cuenta como perdido. Un empate también: ganar es tener menos error. Un método sin resultado en ningún mes no figura en la tabla de la compuerta.
- **Mejora de un mes:** 1 − error del método / error del mejor modelo solo, en el mismo mes y sobre las mismas filas. Es positiva cuando el método gana. El error es el EMA en temperatura y viento, y el Brier en eventos.
- La mejora media es el promedio de las mejoras de cada mes. La mejora mínima es la del peor mes. Los meses sin resultado del método no entran en ninguna de las dos.
- En lluvia, la compuerta se calcula también sin las ventanas `sin_grupo` de las 12 UTC.

## Reparos

- **Ráfagas.** El METAR informa ráfagas solo cuando son fuertes, y los partes de cada hora no ven las ráfagas entre un parte y otro. Lo observado cuenta menos ráfagas que las que hubo. La ráfaga 0 de una ventana sin ráfaga informada solo pesa como «sin evento».
- **Tormentas.** La tormenta es la que informa la estación, dentro de lo que alcanza a observar. Una tormenta más lejos no cuenta. Los rayos del GLM no entran: el pasado no se bajó, y los rayos cuentan desde que arrancó el archivador (`docs/spike.md`, punto 16).
- **Lluvia.** Se verifica en un pluviómetro, en un punto. Una tormenta a 5 km del pluviómetro no queda registrada.
- **Celda y estación.** El pronóstico es el de la celda más cercana, sin corregir por altura, como en el panel del sitio. El error medido incluye la diferencia entre la celda y la estación.
- **Diciembre de 2026.** El último mes de prueba está incompleto: llega al 22/12.
- **Pocos eventos.** Con pocos eventos por mes, el Brier de cada mes varía mucho. «Gana todos los meses» es una regla estricta: un método que gana en promedio puede perder un mes por azar.
- **Lluvia negativa.** JMA trae lluvia negativa en el 0,9 % de sus horas, hasta −0,08 mm, y 1.427 sumas de 6 h negativas, hasta −0,48 mm. ECMWF IFS 0,25° y ECMWF AIFS, en menos del 0,06 % de sus horas, hasta −0,07 mm. CMA, en 144 horas (0,016 %), pero llega a −9,2 mm en una hora y a −27,6 mm en 6 h. ARPEGE, en una hora. Detalle en `resultados/etapa-a/controles.md`. En el error (EMA y sesgo) se deja como viene; en las probabilidades, una suma de 6 h negativa se toma como 0.
- **CMA, temperatura.** En los días 1 a 4, CMA trae temperaturas de −21 a −63 °C en las 7 estaciones: desde el 16/04/2024 a las 23 UTC hasta el 02/05/2024 en el día 1, y hasta el 05/05/2024 en el día 4. Los días 5 a 7 no las tienen. Se usan como vienen. Sin esas horas, su EMA del día 1 baja de 3,03 a 1,92 °C (`resultados/etapa-a/controles.md`). Entran en el entrenamiento de los meses de prueba de temperatura de junio a agosto de 2024. Una prueba aparte, sin esas horas, dio la misma compuerta (`docs/spike.md`, punto 17).
- **Tablas de error por modelo.** Usan todos los pares de cada modelo, cada uno con su período y sus filas. No se comparan entre sí de forma directa. La comparación pareja es la de la compuerta, sobre las mismas filas.
- **UKMO.** La licencia de origen del UK Met Office es CC BY-SA 4.0. Importa si la etapa C usa UKMO.
- **Open-Meteo.** Su plan gratuito es no comercial.

## Licencias

| Fuente | Qué se usó | Licencia |
|---|---|---|
| Open-Meteo | pronósticos pasados | CC BY 4.0, con atribución. Plan gratuito no comercial. La licencia de origen cambia por modelo: la del UK Met Office es CC BY-SA 4.0 |
| SMN | dato horario | CC BY 2.5 AR, según sus términos y condiciones (`PAD_legales.pdf`) |
| OGIMET | partes SYNOP | los partes son del servicio de cada país, acá el SMN (Resolución 40 de la OMM) |
| IEM | partes METAR | dominio público; agradece que se lo cite |

- Se pueden publicar resultados calculados con estos datos, citando las fuentes (`docs/spike.md`, punto 16).
- El código del estudio está en `tiempogl-trabajos`, bajo GPL-2.0-or-later.

## Cómo repetirlo

En `tiempogl-trabajos`, commit `b7afbd1`:

Con Python 3.13:

```bash
pip install -r requirements.txt -r requirements-estudio.txt
python -m estudio bajar      # copia local de lo crudo; pide R2_CUENTA, R2_CLAVE_ID y R2_SECRETO en el entorno
python -m estudio pares      # pares de pronóstico y observación, una tabla por variable
python -m estudio evaluar    # pliegues, compuerta y error de cada modelo
python -m estudio informe    # tablas en Markdown
python -m estudio controles  # controles de los datos citados en este informe
```

- Lo crudo está en el bucket privado `tiempogl-crudo`. Lo bajó de las fuentes `python -m trabajos.pasado`, primero en GitHub Actions y después desde una Mac (`docs/spike.md`, punto 17). Sin acceso a ese bucket, `bajar` no se puede correr: hay que volver a bajar de las fuentes con `trabajos.pasado`, con un bucket propio.
- La copia local va en la carpeta de `CRUDO_LOCAL` o en `~/.cache/tiempogl-crudo`. `bajar` trae solo lo que falta. Los pares quedan en `pares/` dentro de esa carpeta.
- Los resultados quedan en `resultados/etapa-a/` de `tiempogl-trabajos`. Las tablas en Markdown, en `resultados/etapa-a/tablas.md`, y los controles, en `resultados/etapa-a/controles.md`.
- Pruebas sin red: `python -m pytest`.
