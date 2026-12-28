// Página «Acerca de los datos»: fuentes, verificación, licencias y límites del sitio.
// Lo que dice de cada fuente sale de sus páginas de términos, leídas el 22/12/2026
// (ver docs/spike.md, punto 13). Las de NOAA y del SMN, del registro de AWS, el 23/12/2026 (punto 15).

import './acerca.css';
import {
  ARCHIVO_LICENCIAS,
  ESPERA_MAXIMA_MS,
  FACTOR_CORRIDA_VIEJA,
  HORIZONTE_CORTO_H,
  HORIZONTE_MEDIO_H,
  IMAGEN_VIEJA_MS,
  NOMBRE_MODELO_PROPIO,
  PROPIO_VIEJO_MS,
  RAYOS_VIEJOS_MS,
  VERIFICACION_VIEJA_MS,
} from './config';
import { ENLACES } from './sources/atribuciones';
import { el } from './ui/dom';

type Parte = string | Node;

function enlace(texto: string, url: string): HTMLAnchorElement {
  return el('a', { texto, atributos: { href: url } });
}

function p(...partes: Parte[]): HTMLParagraphElement {
  return el('p', {}, partes);
}

function lista(...items: (Parte | Parte[])[]): HTMLUListElement {
  return el(
    'ul',
    {},
    items.map((item) => el('li', {}, Array.isArray(item) ? item : [item])),
  );
}

const raiz = document.getElementById('acerca');
if (!raiz) throw new Error('Falta el contenedor #acerca');

const volver = (): HTMLParagraphElement =>
  el('p', { clase: 'volver' }, [enlace('← Volver al mapa', import.meta.env.BASE_URL)]);

const segundos = String(ESPERA_MAXIMA_MS / 1000);
const horasImagen = String(IMAGEN_VIEJA_MS / 3_600_000);
const horasRayos = String(RAYOS_VIEJOS_MS / 3_600_000);
const diasVerificacion = String(VERIFICACION_VIEJA_MS / 86_400_000);
const horasPropio = String(PROPIO_VIEJO_MS / 3_600_000);
const factor = new Intl.NumberFormat('es-AR').format(FACTOR_CORRIDA_VIEJA);

raiz.replaceChildren(
  volver(),
  el('h1', { texto: 'Acerca de los datos' }),
  p(
    'Este sitio no hace pronósticos propios: muestra los datos de las fuentes tal como llegan. ',
    'Cada capa y cada número llevan su fuente, su modelo, la hora de la corrida y la hora de validez. ',
    'Lo observado (el satélite y los rayos), lo pronosticado por las fuentes y lo calculado por este sitio se distinguen siempre.',
  ),

  el('h2', { texto: 'Fuentes' }),
  el('h3', { texto: 'Satélite: NASA GIBS' }),
  p(
    'Imágenes del satélite GOES-East (sensor ABI): infrarrojo de la banda 13 y GeoColor, una cada 10 minutos, ',
    'servidas por ',
    enlace('GIBS', ENLACES.gibs),
    ' (Global Imagery Browse Services) de la NASA. Llegan con una demora de entre 20 y 60 minutos.',
  ),
  el('h3', { texto: 'Rayos: GLM de NOAA' }),
  p(
    'Rayos detectados por el GLM (Geostationary Lightning Mapper) del satélite GOES-19, de los ',
    enlace('datos abiertos de NOAA', ENLACES.noaaGoes),
    ' en Amazon S3. Un ',
    enlace('trabajo programado', ENLACES.codigoTrabajos),
    ' de este sitio los baja cada 10 minutos, se queda con los de la región y los publica por ventanas de 10 minutos. ',
    'Cada rayo se muestra tal como lo da NOAA, en el centro de sus eventos: no se agrupan ni se filtran. ',
    'El sensor ve celdas de unos 8 km.',
  ),
  el('h3', { texto: 'Capas de pronóstico: archivos de Open-Meteo' }),
  p(
    'Archivos espaciales de ',
    enlace('Open-Meteo', ENLACES.openMeteo),
    ', leídos de su copia pública en Amazon S3 con la librería ',
    enlace('@openmeteo/weather-map-layer', ENLACES.libreriaCapas),
    '. Modelos: ECMWF IFS y GFS (0,13° y 0,25°). Para la probabilidad de lluvia, los ensambles ECMWF IFS 0,25° y GEFS 0,5°. ',
    'Los archivos traen el viento en sus componentes u y v: la librería calcula la velocidad, como hace la API.',
  ),
  el('h3', { texto: 'Capa de pronóstico: WRF del SMN' }),
  p(
    'Pronóstico WRF determinístico de 4 km del Servicio Meteorológico Nacional, de sus ',
    enlace('datos abiertos', ENLACES.smnWrf),
    ' en Amazon S3 (',
    enlace('documentación del SMN', ENLACES.smnWrfDocumentacion),
    '). Corre cuatro veces por día y llega hasta 72 h. El mismo ',
    enlace('trabajo programado', ENLACES.codigoTrabajos),
    ' copia cada corrida completa en el bucket del sitio: la lluvia de cada hora y la temperatura a 2 m, en la grilla original del SMN. ',
    'No reproyecta ni interpola: solo redondea cada valor a centésimas. El mapa dibuja cada celda con la misma escala de colores que los otros modelos. ',
    'La temperatura viene calibrada por el SMN con su método RAFK. El WRF no trae nubosidad, CAPE, ráfagas ni viento.',
  ),
  el('h3', { texto: 'Panel por punto: API de Open-Meteo' }),
  p(
    'Serie horaria de cada modelo en la celda más cercana al punto, sin corregir por altura. ',
    'Modelos: ECMWF IFS, GFS e ICON global. El navegador le pide los datos directamente a la API.',
  ),
  el('h3', { texto: 'Mapa base: OpenFreeMap' }),
  p(
    'Calles, rutas y nombres de ',
    enlace('OpenFreeMap', ENLACES.openFreeMap),
    ', con el esquema de ',
    enlace('OpenMapTiles', ENLACES.openMapTiles),
    ' y datos de ',
    enlace('OpenStreetMap', ENLACES.osmCopyright),
    '.',
  ),

  el('h2', { texto: 'Verificación en Rosario Aero' }),
  p(
    'Con la temperatura, el panel muestra cuánto erró cada modelo en los últimos 30 y 90 días, a 1 a 7 días de anticipación. ',
    'Con la temperatura de ECMWF IFS o GFS en el mapa, el aviso de confianza suma el error a 90 días del día de anticipación de la hora elegida. ',
    'Es un cálculo de este sitio, no de las fuentes, y no cambia ningún pronóstico.',
  ),
  lista(
    'Observado: la temperatura de cada hora de la estación Rosario Aero (SAAR), del dato horario de los datos abiertos del SMN. El SMN da la hora oficial argentina; el cálculo la pasa a UTC.',
    [
      'Pronosticado: lo que cada modelo daba 24, 48 y hasta 168 h antes de cada hora, de los ',
      enlace('pronósticos pasados de Open-Meteo', ENLACES.openMeteoAnteriores),
      ', en la celda de cada modelo más cercana a la estación, sin corregir por altura. «Día N» es el valor pronosticado N × 24 h antes. ICON no trae el día 7.',
    ],
    'Medidas: error medio absoluto y sesgo (pronóstico menos observado), en °C, por modelo y día de anticipación. Cada hora con los dos datos es un caso. Los períodos terminan en el último día cerrado, contado en UTC.',
    [
      'El ',
      enlace('trabajo programado', ENLACES.codigoTrabajos),
      ' hace el cálculo dos veces por día y lo publica en el bucket del sitio. En su repositorio está también la prueba que recalcula los números desde los datos de las fuentes.',
    ],
    'Límites: es una sola estación y una sola variable. No dice cuánto erra cada modelo en otro lugar, con otra variable ni en una tormenta puntual. En 30 días, unos pocos días raros pesan mucho.',
  ),

  el('h2', { texto: NOMBRE_MODELO_PROPIO }),
  p(
    'Con el viento, y solo en Rosario Aero, el panel suma una columna con un cálculo de este sitio. ',
    'No es un pronóstico de las fuentes: va al lado de ECMWF, GFS e ICON, nunca en su lugar, y no es el modelo por defecto.',
  ),
  lista(
    'Qué calcula: el viento medio a 10 m, en km/h, en la estación Rosario Aero (SAAR), hora por hora, hasta 7 días.',
    [
      'Entradas: el viento de 9 modelos globales de la ',
      enlace('API de Open-Meteo', ENLACES.openMeteo),
      ' (ECMWF IFS 0,25° y 9 km, ECMWF AIFS, GFS, ICON, GEM, JMA GSM, ARPEGE y CMA GRAPES), cada uno en su última corrida y sin completar con corridas anteriores. ',
      'Si falta una entrada en una hora, esa hora queda sin valor.',
    ],
    'Método: en cada día de anticipación, el más simple que pasa la compuerta de cuatro. El primero es el de la primera versión: una regresión con pesos no negativos en los días 1 a 3, el promedio simple en los días 4 a 7. Los otros tres restan a cada modelo su sesgo según la hora UTC: un promedio con el sesgo por hora corregido, el mismo con pesos que dependen del error reciente de cada modelo a esa hora, y una regresión con una constante por hora. Se ajustan con los últimos 90 días de Rosario Aero. En lo que se muestra, «día N» se cuenta desde la corrida más vieja de las entradas: va de más de 24 × (N − 1) a 24 × N horas después de esa corrida.',
    'Datos de ajuste: el viento observado de cada hora en Rosario Aero, del dato horario del SMN, y lo que cada modelo daba 0 a 7 días antes, de los pronósticos pasados de Open-Meteo.',
    'Compuerta: cada día de anticipación se muestra solo si, mes por mes desde junio de 2024, el error medio absoluto de su método le ganó al del mejor modelo solo en todos los meses, en Rosario Aero. Se mide en los dos extremos del día, con lo que cada modelo daba (N − 1) × 24 h y N × 24 h antes de cada hora, y tiene que ganar en los dos. Si un día deja de pasar, deja de mostrarse. El panel dice cuánto mejora y su peor mes.',
    'Lo que la compuerta no mide: el medio de cada día, entre sus dos extremos. Como se prueban cuatro métodos en cada día, alguno puede pasar por azar. Hasta el 28/12/2026, la compuerta se medía con las 7 estaciones juntas y solo con lo que cada modelo daba N × 24 h antes. Medido en Rosario Aero sola y en los dos extremos, el cálculo de entonces no ganaba todos los meses en ningún día.',
    [
      'Cuándo se calcula: el ',
      enlace('trabajo programado', ENLACES.codigoTrabajos),
      ' rehace el ajuste y la compuerta cada lunes, y publica la serie cada 6 h. Con un ajuste de más de 15 días no se muestran valores.',
    ],
    'Límites: es una sola estación y una sola variable. No sirve para otro lugar ni dice nada de ráfagas. Es experimental: puede dejar de mostrarse sin aviso previo.',
  ),
  el('h3', { texto: 'En el mapa' }),
  p(
    `En el selector de modelos del mapa, «${NOMBRE_MODELO_PROPIO}» dibuja el mismo cálculo con la capa Viento, sobre la zona de 7 estaciones del SMN: `,
    'Rosario Aero, Sauce Viejo, Paraná, Venado Tuerto, Marcos Juárez, Junín y Gualeguaychú. ',
    'Va al lado de las capas de viento de ECMWF IFS y GFS, nunca en su lugar, y no es el modelo por defecto. ',
    'El panel sigue mostrando la columna del modelo propio solo en Rosario Aero.',
  ),
  lista(
    'Zona: un rectángulo que cubre las 7 estaciones con unos 25 km de margen, en una grilla de 0,1° con el centro de una celda sobre Rosario Aero. Fuera de la zona no hay valor.',
    [
      'Entradas: los mismos 9 modelos, de los ',
      enlace('archivos espaciales de Open-Meteo', ENLACES.openMeteo),
      ' en Amazon S3, cada uno en su última corrida completa. Cada celda toma el valor de la celda más cercana de cada modelo, sin mezclar celdas vecinas. ',
      'Como en Rosario Aero, la velocidad de cada modelo sale de sus componentes u y v.',
    ],
    'Método: el del panel para cada día de anticipación, con la constante y los pesos ajustados en Rosario Aero para cada hora UTC. Como en el panel, «día N» se cuenta desde la corrida más vieja de las entradas. En Rosario Aero, la celda da el mismo valor que la fórmula del panel con los valores de la API.',
    'Compuertas: un día se dibuja solo si pasa la del panel y, además, la de traslado: mes por mes desde junio de 2024, los pesos de Rosario Aero, aplicados en las otras 6 estaciones, le ganan al mejor modelo solo en esas estaciones en todos los meses. El encabezado dice el día de anticipación de cada hora y, en las horas sin valor, por qué.',
    'Horas: solo las 00, 06, 12 y 18 UTC (21, 3, 9 y 15 h de Argentina), las únicas que traen todos los modelos de entrada. No se completan las horas intermedias.',
    [
      'Cuándo se calcula: el ',
      enlace('trabajo programado', ENLACES.codigoTrabajos),
      ' lo publica cada 6 h, cuando cambia alguna corrida de entrada, y cada lunes con el ajuste nuevo.',
    ],
    'Límites: los pesos se ajustan solo en Rosario Aero y la compuerta de traslado los prueba en las otras 6 estaciones, juntas. La compuerta de traslado mide con lo que cada modelo daba N × 24 h antes: el mapa usa pronósticos hasta un día más nuevos. Entre estaciones, en la costa del río o lejos de ellas, nadie midió si el cálculo le gana a los modelos.',
  ),

  el('h2', { texto: 'Licencias y atribución' }),
  lista(
    [
      'Open-Meteo: los datos se ofrecen bajo la licencia ',
      enlace('CC BY 4.0', ENLACES.ccBy4),
      '. Open-Meteo pide un enlace junto a sus datos: está en el mapa y en el panel. ',
      'Según sus ',
      enlace('términos', ENLACES.openMeteoTerminos),
      ', la API gratuita es solo para uso no comercial, con menos de 10.000 llamadas por día; un sitio sin publicidad ni suscripciones entra en ese uso. ',
      'Los modelos vienen de servicios meteorológicos (ECMWF, NOAA, DWD y otros) con sus propias licencias, que Open-Meteo lista en su ',
      enlace('página de licencia', ENLACES.openMeteoLicencia),
      '.',
    ],
    [
      'NASA GIBS: su ',
      enlace('documentación', ENLACES.gibs),
      ' no nombra una licencia y pide un reconocimiento a quienes usan sus imágenes. ',
      'Reconocimiento: este sitio usa imágenes de los servicios GIBS (Global Imagery Browse Services) de la NASA, ',
      'parte del sistema ESDIS (Earth Science Data and Information System).',
    ],
    [
      'SMN: el WRF se publica bajo la licencia ',
      enlace('CC BY 2.5 Argentina', ENLACES.ccBy25Ar),
      ', que pide atribución. Los archivos del sitio son una copia reempaquetada, con los valores redondeados a centésimas: no son el archivo original del SMN.',
    ],
    [
      'SMN: el dato horario de las estaciones se publica bajo la licencia ',
      enlace('CC BY 2.5 Argentina', ENLACES.ccBy25Ar),
      ', según los términos de sus datos abiertos. La verificación usa la temperatura de Rosario Aero sin cambiarla; el modelo propio usa su viento para el ajuste.',
    ],
    [
      'NOAA: sus datos en Amazon S3 son abiertos y se pueden usar libremente. NOAA pide atribución y que un dato modificado no se presente como original: los rayos del sitio son una selección por región, no el archivo original.',
    ],
    [
      'Mapa base: OpenFreeMap © OpenMapTiles. Los datos de OpenStreetMap están disponibles bajo la licencia ',
      enlace('Open Database License (ODbL)', ENLACES.osmCopyright),
      '.',
    ],
    [
      'Código del sitio: GPL versión 2 o posterior, publicado en ',
      enlace('GitHub', ENLACES.codigoFuente),
      '. La librería de capas de Open-Meteo es GPL-2.0. ',
      'Las demás librerías incluidas (MapLibre, uPlot y las que usan) tienen licencias MIT, BSD, ISC y similares, compatibles con la GPL. ',
      'Sus textos y avisos de copyright están en ',
      enlace(ARCHIVO_LICENCIAS, `${import.meta.env.BASE_URL}${ARCHIVO_LICENCIAS}`),
      '.',
    ],
  ),

  el('h2', { texto: 'Límites' }),
  lista(
    `El sitio no genera ni corrige pronósticos, y no suaviza, promedia ni mezcla fuentes. La única excepción es el ${NOMBRE_MODELO_PROPIO.toLowerCase()} de viento, en Rosario Aero y en la zona de las 7 estaciones, rotulado como cálculo de este sitio. Las capas se dibujan celda por celda, sin mezclar celdas vecinas.`,
    `Los cortes del aviso de confianza según el horizonte, en ${String(HORIZONTE_CORTO_H)} h y ${String(HORIZONTE_MEDIO_H / 24)} días, son una regla fija de este sitio, no una medida. Lo medido es el error reciente de la temperatura en Rosario Aero (ver «Verificación en Rosario Aero»).`,
    'Más allá de 5 días, la lluvia se muestra como probabilidad de un ensamble: ECMWF IFS 0,25° para ECMWF y GEFS 0,5° para GFS. El ensamble tiene su propia corrida y puede tener pasos más largos que el modelo: si no tiene una hora, se avisa y no se muestra nada.',
    'En el panel, la probabilidad de lluvia es solo de ECMWF. La API da la de GFS únicamente mezclada con otros modelos, y no se pudo confirmar de qué ensamble sale la de ICON.',
    'ICON está solo en el panel: la librería del mapa no lee sus archivos. El WRF del SMN está solo en el mapa: la API de Open-Meteo no lo tiene.',
    'Cada modelo se muestra hasta donde llega su última corrida. Donde el modelo da un valor cada 3 o 6 h, Open-Meteo completa las horas intermedias.',
    'Las horas se muestran en hora de Argentina. Las corridas se nombran por su hora UTC.',
  ),

  el('h2', { texto: 'Estado de las fuentes' }),
  p('Cuando una fuente tiene problemas, un aviso arriba del mapa dice qué falta y qué sigue funcionando:'),
  lista(
    `Sin respuesta: la fuente no respondió en ${segundos} s o respondió con un error. Si falla el mapa base, se sigue con un fondo liso.`,
    `Datos viejos: no hay corrida nueva hace más de ${factor} veces el intervalo entre corridas del modelo; en el WRF, desde la última copia del trabajo programado. Para el satélite, la última imagen tiene más de ${horasImagen} h. Para los rayos, los últimos publicados tienen más de ${horasRayos} h. Para la verificación, el último cálculo tiene más de ${diasVerificacion} días. Para el modelo propio, la última publicación tiene más de ${horasPropio} h.`,
    'Corrida en curso: si Open-Meteo está publicando una corrida más nueva que la del mapa, el encabezado lo dice.',
  ),

  el('h2', { texto: 'Privacidad' }),
  p(
    'Sin cookies, sin analítica y sin publicidad. El navegador pide los datos directamente a cada fuente, ',
    'así que esas fuentes ven la dirección IP de quien visita el sitio.',
  ),
  volver(),
);
