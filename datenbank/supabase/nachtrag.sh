#!/usr/bin/env bash
# Erzeugt eine Nachtragsdatei für eine bestehende Datenbank: alle Migrationen ab Nummer NN in einer Transaktion
# (alles oder nichts), danach die Prüfabfrage. Aufruf: datenbank/supabase/nachtrag.sh 09
set -euo pipefail
ab="${1:?Nummer der ersten fehlenden Migration angeben, z. B. 09}"; ab=$(printf '%02d' "$((10#$ab))")
cd "$(dirname "$0")/.."
dateien=$(ls migrations/*.sql | while read -r f; do n=$(basename "$f" | sed -E 's/^[0-9]+_([0-9]+)_.*/\1/'); [ "$((10#$n))" -ge "$((10#$ab))" ] && echo "$f"; done)
[ -n "$dateien" ] || { echo "keine Migration ab $ab"; exit 1; }
bis=$(basename "$(echo "$dateien" | tail -1)" | sed -E 's/^[0-9]+_([0-9]+)_.*/\1/')
ziel="supabase/nachtrag_${ab}_bis_${bis}.sql"
{
  echo '-- ====================================================================='
  echo "-- Delta · Nachtrag der Migrationen $ab bis $bis für eine bestehende Datenbank"
  echo '-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run'
  echo '-- Läuft in einer Transaktion: Bricht eine Anweisung ab, bleibt die Datenbank unverändert.'
  echo '-- Am Ende zeigt die Prüfabfrage den Stand aller Migrationen (alle Zeilen „eingespielt“).'
  echo '-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier. Nur einmal ausführen.'
  echo '-- ====================================================================='
  echo
  echo 'begin;'
  echo
  for f in $dateien; do echo "-- >>> $(basename "$f")"; cat "$f"; echo; done
  echo 'commit;'
  echo
  echo '-- >>> Prüfabfrage'
  grep -v '^--' supabase/pruefen.sql
} > "$ziel"
echo "$ziel erzeugt"
