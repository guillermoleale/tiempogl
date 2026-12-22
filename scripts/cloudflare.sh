#!/bin/bash
# Corre wrangler con la API token y el ID de cuenta guardados en el Llavero de macOS.
# Ninguno de los dos queda en el repositorio ni en el historial de la terminal.
#
# Guardarlos una vez (pide el valor sin mostrarlo):
#   security add-generic-password -U -a "$USER" -s tiempogl-cloudflare-api-token -w
#   security add-generic-password -U -a "$USER" -s tiempogl-cloudflare-account-id -w
#
# Uso: scripts/cloudflare.sh pages project list
set -euo pipefail

leer() {
  security find-generic-password -a "$USER" -s "$1" -w 2>/dev/null || {
    echo "Falta el ítem '$1' en el Llavero. Ver el encabezado de este script." >&2
    exit 1
  }
}

CLOUDFLARE_API_TOKEN="$(leer tiempogl-cloudflare-api-token)"
CLOUDFLARE_ACCOUNT_ID="$(leer tiempogl-cloudflare-account-id)"
export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true

exec npx wrangler "$@"
