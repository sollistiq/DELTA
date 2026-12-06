#!/usr/bin/env bash
# Erzeugt aus supabase/merkmale.txt und migrations/ zwei Dateien für den SQL Editor:
#  supabase/pruefen.sql   – zeigt je Migration „eingespielt“ oder „offen“, ändert nichts
#  supabase/nachtrag.sql  – spielt in einer Transaktion genau die fehlenden Migrationen ein (in der Reihenfolge
#                           ihrer Nummern, jede nur, wenn ihr Merkmal fehlt); am Ende die Prüfabfrage
# Aufruf: datenbank/supabase/nachtrag.sh
set -euo pipefail
cd "$(dirname "$0")/.."
merkmale=$(grep -v '^#' supabase/merkmale.txt | grep .)
for f in migrations/*.sql; do n=$(basename "$f" | sed -E 's/^[0-9]+_([0-9]+)_.*/\1/'); echo "$merkmale" | grep -q "^$n|" || { echo "Merkmal für Migration $n fehlt in supabase/merkmale.txt"; exit 1; }; done
abfrage() {
  echo "select nr, inhalt, case when vorhanden then 'eingespielt' else 'offen' end as stand"
  echo 'from (values'
  echo "$merkmale" | awk -F'|' -v q="'" 'BEGIN{n=0} {z[++n]=sprintf("  (%s%s%s, %s%s%s, %s)", q,$1,q, q,$2,q, $3)} END{for(i=1;i<=n;i++) print z[i] (i<n?",":"")}'
  echo ') as m(nr, inhalt, vorhanden)'
  echo 'order by nr;'
}
{
  echo '-- ====================================================================='
  echo '-- Delta · Welche Migrationen sind in dieser Datenbank eingespielt?'
  echo '-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run'
  echo '-- Je Migration ein Merkmal, das erst sie anlegt (supabase/merkmale.txt). Ändert nichts.'
  echo '-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier.'
  echo '-- ====================================================================='
  abfrage
} > supabase/pruefen.sql
{
  echo '-- ====================================================================='
  echo '-- Delta · Nachtrag: spielt in eine bestehende Datenbank genau die fehlenden Migrationen ein'
  echo '-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run'
  echo '-- Jede Migration läuft nur, wenn ihr Merkmal fehlt (supabase/merkmale.txt); vorhandene bleiben unberührt.'
  echo '-- Alles in einer Transaktion: Bricht eine Anweisung ab, bleibt die Datenbank unverändert.'
  echo '-- Mehrfach ausführen schadet nicht. Am Ende zeigt die Prüfabfrage den Stand aller Migrationen.'
  echo '-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier.'
  echo '-- ====================================================================='
  echo
  echo 'begin;'
  for f in migrations/*.sql; do
    n=$(basename "$f" | sed -E 's/^[0-9]+_([0-9]+)_.*/\1/'); m=$(echo "$merkmale" | grep "^$n|"); bed=${m#*|*|}
    grep -q "\$m$n\$\|\$nachtrag\$" "$f" && { echo "Trennzeichen kommt in $f vor"; exit 1; }
    echo
    echo "-- >>> $(basename "$f")"
    echo 'do $nachtrag$'
    echo 'begin'
    echo "  if $bed then"
    echo "    raise notice 'Migration $n ist schon eingespielt';"
    echo '  else'
    echo "    raise notice 'Migration $n wird eingespielt';"
    echo "    execute \$m$n\$"
    cat "$f"
    echo "\$m$n\$;"
    echo '    set search_path = delta, public;'
    echo '  end if;'
    echo 'end'
    echo '$nachtrag$;'
  done
  echo
  echo 'commit;'
  echo
  echo '-- >>> Prüfabfrage'
  abfrage
} > supabase/nachtrag.sql
echo "supabase/pruefen.sql und supabase/nachtrag.sql erzeugt"
