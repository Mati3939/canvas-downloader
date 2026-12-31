#!/usr/bin/env bash
# Aplica todas las migraciones en una base local vacia y corre las pruebas.
# Usa la conexion de psql del entorno (PGHOST, PGUSER...). No toca Supabase.
set -euo pipefail
cd "$(dirname "$0")"
base="better_canvas_prueba_$$"
createdb "$base"
trap 'dropdb --if-exists "$base"' EXIT
p() { psql -X -q -v ON_ERROR_STOP=1 -d "$base" "$@"; }
p -f preparar_local.sql
for m in ../migrations/*.sql; do
  # pg_cron, pg_net y Vault se reemplazan por los de preparar_local.sql.
  sed -E 's/^create extension .*(pg_cron|pg_net).*$//' "$m" | p -o /dev/null -f -
done
p -o /dev/null -f permisos_y_busqueda.sql 2>&1 | sed -E 's/^psql[^:]*:[^:]*:[0-9]+: (NOTICE:  )?//'
echo 'Todo bien'
