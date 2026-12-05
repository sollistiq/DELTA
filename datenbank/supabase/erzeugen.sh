#!/usr/bin/env bash
# Erzeugt 01_einrichtung.sql aus allen Dateien in datenbank/migrations/ (in der Reihenfolge ihrer Nummern).
# Aufruf: datenbank/supabase/erzeugen.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ziel=supabase/01_einrichtung.sql
namen=$(ls migrations/*.sql | xargs -n1 basename | sed -E 's/^[0-9]+_0?([0-9]+)_(.*)\.sql$/\1 \2/' | sed 's/_/ /g' | paste -sd ',' - | sed 's/,/, /g')
{
  echo '-- ====================================================================='
  echo '-- Delta · Einrichtung auf Supabase (alles in einem Schritt)'
  echo '-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run'
  echo "-- Enthält: $namen. Keine Testdaten."
  echo '-- Erzeugt aus datenbank/migrations/ mit supabase/erzeugen.sh – dort ändern, nicht hier.'
  echo '-- ====================================================================='
  echo
  for f in migrations/*.sql; do echo "-- >>> $(basename "$f")"; cat "$f"; echo; done
} > "$ziel"
echo "$ziel erzeugt"
