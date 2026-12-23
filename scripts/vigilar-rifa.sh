#!/bin/bash
# Recibe las rifas en JSON y sale en rojo si algo se atascó. Lo corre el keep-alive los días de reparto y de sorteo. AHORA=… solo para probar.
# Margen: los números, desde las 6 a. m. del día 1; el resultado, desde las 2 p. m. del día siguiente al sorteo.
ahora=${AHORA:-$(TZ=America/Bogota date +%Y-%m-%dT%H)}
mal=$(jq -r --arg a "$ahora" '
  def mas1: (. + "T00:00:00Z" | fromdate) + 86400 | todate[0:10];
  if type != "array" then "la tabla no respondió" else
    ($a[0:7]) as $mes
    | (if $mes >= "2027-01" and $a >= ($mes + "-01T06") and ([.[] | select(.id == $mes and (.numeros | length) > 0)] | length) == 0
       then "\($mes) no tiene números" else empty end),
      (.[] | select((.numeros | length) > 0 and .sorteo == null and $a >= ((.fecha | mas1) + "T14")) | "\(.id) sigue sin resultado")
  end' "$1") || mal="no se pudo leer"
if [ -n "$mal" ]; then echo "::error::Rifa: $mal"; exit 1; fi
echo "Rifa al día"
