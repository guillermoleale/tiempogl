#!/bin/bash
# Revisa las cabeceras CORS de cada fuente con un origen y un Referer neutros (no el dominio real).
# Uso: bash cors.sh   (cambiar RUN y HORA por una corrida y una imagen vigentes)
set -u
ORIGEN="https://example.com"
G="https://gibs.earthdata.nasa.gov/wmts/epsg3857/best"
B="https://openmeteo.s3.amazonaws.com/data_spatial"
RUN="${RUN:-2026/12/22/0600Z/2026-12-22T0600.om}"
HORA="${HORA:-2026-12-22T16:30:00Z}"

ver() {
  local etiqueta="$1" url="$2"; shift 2
  local h
  h=$(curl -s --max-time 30 -o /dev/null -D - -H "Origin: $ORIGEN" -H "Referer: $ORIGEN/" "$@" "$url" | tr -d '\r')
  printf '%-28s %s | ACAO=%s | CORP=%s | %s\n' "$etiqueta" \
    "$(echo "$h" | grep -m1 '^HTTP')" \
    "$(echo "$h" | grep -i -m1 '^access-control-allow-origin:' | cut -d' ' -f2)" \
    "$(echo "$h" | grep -i -m1 '^cross-origin-resource-policy:' | cut -d' ' -f2)" \
    "$(echo "$h" | grep -i -m1 '^content-range:')"
}

ver "GIBS tile IR" "$G/GOES-East_ABI_Band13_Clean_Infrared/default/$HORA/GoogleMapsCompatible_Level6/6/38/21.png"
ver "GIBS DescribeDomains" "$G/1.0.0/GOES-East_ABI_Band13_Clean_Infrared/default/GoogleMapsCompatible_Level6/all/2026-12-22.xml"
ver "S3 latest.json" "$B/ecmwf_ifs/latest.json"
ver "S3 .om con Range" "$B/ecmwf_ifs/$RUN" -H "Range: bytes=0-1023"
ver "S3 preflight Range" "$B/ecmwf_ifs/$RUN" -X OPTIONS -H "Access-Control-Request-Method: GET" -H "Access-Control-Request-Headers: range"
ver "API por punto" "https://api.open-meteo.com/v1/forecast?latitude=-32.95&longitude=-60.65&hourly=temperature_2m&forecast_days=1"
ver "OpenFreeMap estilo" "https://tiles.openfreemap.org/styles/liberty"
ver "OpenFreeMap glifos" "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf"
ver "OpenFreeMap sprite" "https://tiles.openfreemap.org/sprites/ofm_f384/ofm.png"
