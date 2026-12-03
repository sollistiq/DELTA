#!/usr/bin/env bash
# Spielt Schema, Grunddaten und Musterdaten in eine leere Datenbank und führt die Rechteprüfung aus.
# Aufruf: tests/ausfuehren.sh "postgresql://postgres@localhost:5432/delta_test"
set -euo pipefail
DB="${1:?Verbindung angeben}"
cd "$(dirname "$0")/.."
psql "$DB" -q -c "drop schema if exists delta cascade; drop schema if exists test cascade;" 2>/dev/null
psql "$DB" -q -v ON_ERROR_STOP=1 -f tests/00_lokal_rollen.sql
for f in migrations/*.sql tests/10_musterdaten.sql; do psql "$DB" -q -v ON_ERROR_STOP=1 -f "$f"; done
for t in tests/[2-9]*_tests.sql; do psql "$DB" -q -At -v ON_ERROR_STOP=1 -f "$t" 2>&1 | grep -E "OK |FEHLER|ERROR|bestanden" | sed "s/^.*NOTICE:  //"; done
