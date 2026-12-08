# Delta · Datenbank mit Mandantentrennung

Stand 05.12.2026. Schema für PostgreSQL 15 oder neuer. Es läuft unverändert auf Supabase und auf einer reinen PostgreSQL-Datenbank, etwa STACKIT PostgreSQL Flex.

## Inhalt

| Datei | Zweck |
| --- | --- |
| `migrations/20261203_01_mandanten_und_rechte.sql` | Tabellen, Rechteprüfung, Zeilenrechte (RLS), Protokoll, Budgets und Freigaben |
| `migrations/20261203_02_grunddaten.sql` | Funktionen, Sonderrechte und die sechs Standardrollen wie im Prototyp |
| `migrations/20261203_03_obligo.sql` | Obligo: importierte Rechnungen und Bestellungen, Bewertung, Import-Funktion, Budgetstand ohne Doppelzählung |
| `migrations/20261205_04_anlagen.sql` | Anlagen zu Budgetanfragen (Angebote, Kostenvoranschläge), Regel „Angebot erforderlich ab“ |
| `migrations/20261205_05_risiko.sql` | Risiko und Frühwarnung: Schwellen, Finanzstatus, Finanzierungen und Covenants, Risikoinventar, Befund-Akte, Auswertungspaket |
| `migrations/20261205_06_waehrung.sql` | Währung je Mandant (`mandanten.wkz`, ISO 4217, Vorgabe EUR) |
| `migrations/20261205_07_kost_zuordnung.sql` | Buchungen zu Budgets über KOST1/KOST2 wie beim Obligo: mit KOST2 zum Projekt, sonst zur Kostenstelle |
| `migrations/20261205_08_budget_buchungen.sql` | Budgetverantwortliche sehen die Buchungen ihrer eigenen Budgets |
| `migrations/20261205_09_ust_liquiditaet_rueckstaende.sql` | Umsatzsteuersatz je Konto (Festlegung, sonst Kontenrahmen, kein Mischsatz), Mindestliquidität je Mandant, Rückstände mit Verzugsdauer, Verlauf der Schwellen |
| `migrations/20261206_10_rolle_bereichsleitung.sql` | Standardrolle „Bereichsleitung“ (Rechte wie Fertigungsleitung, branchenneutral: Filiale, Einkauf, Marketing, Bauleitung) |
| `migrations/20261206_11_planung_fuehrend.sql` | Planung in Delta (führend): Pläne mit Jahr und Grundlage, Planwerte je BWA-Zeile, Konto und KOST, Verlauf jeder Änderung, Budget = Plan (`budget_positionen` entfällt) |
| `migrations/20261206_12_teilplaene_investitionen_finanzierung.sql` | Teilpläne Investitionen und Finanzierung: Anlagen mit Zugängen, Darlehen, Eingabereihen, Verlauf; berechnete Planwerte (Abschreibung, Investitionsbudgets, Zinsen) gesperrt, Anpassung nur mit Grund |
| `migrations/20261206_13_teilplan_working_capital.sql` | Teilplan Working Capital: Laufzeiten je Monat (Debitoren, Lager, Kreditoren) mit Verlauf; `plan_working_capital` rechnet Forderungen, Vorräte, Verbindlichkeiten und die Kunden- und Lieferantenzahlungen |
| `migrations/20261206_14_mustermandanten_praesentation.sql` | Rolle Präsentation (liest zugeordnete Mandanten, ohne Befunde) und Recht `benutzer.mustermandanten`; `sieht_mustermandanten()` für die Anwendung |
| `migrations/20261206_15_teilplan_personal.sql` | Teilplan Personal: Stellen mit Köpfen je Monat führen Löhne, Gehälter und Arbeitgeber-Nebenkosten (Konten über `konten.plan_aus`), Sätze je Mandant mit Verlauf (`personal_saetze`), Zahlungen mit Lohnsteuer im Folgemonat (`plan_personal_liquiditaet`), Gehälter einzelner Personen nur mit Sonderrecht |
| `migrations/20261206_16_teilplan_leistung_mengen.sql` | Teilplan Leistung und Mengen: Leistungen mit Menge × Preis führen Erlös- und Materialkonten (Planwert „ohne KOST“ = Summe − KOST-Eingaben), Material je Einheit oder in % vom Umsatz, Preisänderungen ab Monat, Betriebsdaten im Plan (`plan_reihen`, Soll der Branchenkennzahlen, für Rollen mit Betriebskennzahlen lesbar, wenn Grundlage), Formeln der Branchenkennzahlen je Mandant (`kennzahl_formeln`, nur fortschreibbar, Administrator und Berater) |
| `migrations/20261207_17_personal_kennzahlen_zeiterfassung.sql` | Personal: Beschäftigungsart und Wochenstunden je Stelle, Vollzeitäquivalente (Köpfe × Wochenstunden / Vollzeit-Wochenstunden des Mandanten, `plan_personal_kennzahlen`, `plan_personal_kosten_je_vza`); Vollzeit-Wochenstunden und Sollquoten als Vorgaben mit Verlauf (`personal_saetze`); Zeiterfassung je Monat und Abteilung nur über `zeiterfassung_importieren` (ersetzt die enthaltenen Monate), Summen und Quoten über `zeiterfassung_monate` und `zeiterfassung_spanne`; Abteilungen unter drei Mitarbeitenden nur mit Sonderrecht „gehalt“ |
| `migrations/20261208_18_kanzleien.sql` | Kanzlei-Ebene: `kanzleien` (Soll-Ist-IQ als Betreiber), `mandanten.kanzlei_id`, `benutzer.kanzlei_id` und `kanzlei_admin`; Kanzlei-Administratoren verwalten Mandanten und Benutzer ihrer Kanzlei und haben dort alle Rechte; der Betreiber sieht Mandanten anderer Kanzleien nicht, außer als Gast (`gast_einladen`) oder mit befristetem Support-Zugriff (`support_zugriffe`, höchstens 14 Tage, nur lesen, ohne Befunde und Sonderrechte); Kürzel je Kanzlei eindeutig; Protokoll je Kanzlei; `kanzleien_uebersicht` |
| `supabase/01_einrichtung.sql` | alle Migrationen in einer Datei für den SQL Editor, erzeugt mit `supabase/erzeugen.sh` |
| `supabase/merkmale.txt` | je Migration ein Merkmal, das erst sie anlegt; neue Migration = neue Zeile |
| `supabase/pruefen.sql` | Prüfabfrage: welche Migrationen in einer Datenbank eingespielt sind (ändert nichts) |
| `supabase/nachtrag.sql` | spielt in eine bestehende Datenbank genau die fehlenden Migrationen ein, in einer Transaktion; mehrfach ausführbar |
| `supabase/03_speicher_anlagen.sql` | Dateispeicher (Supabase Storage) für die Anlagen, dünne Regeln |
| `tests/10_musterdaten.sql` | zwei Mandanten, sieben Benutzer, Buchungen, Budgets (nur für Tests) |
| `tests/20_rechte_tests.sql` | 47 Prüfungen: wer sieht was, wer darf was |
| `tests/30_obligo_tests.sql` | 28 Prüfungen zum Obligo: Import, Bewertung, keine Doppelzählung, Rechte |
| `tests/40_anlagen_tests.sql` | 25 Prüfungen zu Anlagen: Dateityp und Größe, Sichtbarkeit, Löschen nur vor der ersten Entscheidung, Regel „Angebot ab“ |
| `tests/50_risiko_tests.sql` | 61 Prüfungen zum Risikomodul: Finanzstatus mit Rechenbeispiel, Ampel und Schwellen, Covenants, Segment, Befund-Akte, Berichte, Rechte von Bank und Geschäftsführung |
| `tests/60_waehrung_tests.sql` | 7 Prüfungen zur Währung: Vorgabe, Format, nur Administrator, Protokoll |
| `tests/70_kost_tests.sql` | 7 Prüfungen zur Zuordnung von Buchungen: KOST1 ohne Präfix, Projekt statt Kostenstelle, Vorjahr, Rechte |
| `tests/80_budget_buchungen_tests.sql` | 12 Prüfungen: eigene Budgets sichtbar, Löhne, fremde Budgets und Vorjahre nicht, Summe = ausgegeben |
| `tests/90_ust_liquiditaet_rueckstaende_tests.sql` | 37 Prüfungen: Satz je Konto und Rechte, Mindestliquidität mit Verlauf, Verzugstage, Sechsmonatsfenster und offene Rückstände |
| `tests/95_bereichsleitung_tests.sql` | 6 Prüfungen: Rolle angelegt, Rechte wie Fertigungsleitung, nur eigene Budgets, keine Liquidität |
| `tests/99a_personal_tests.sql` | 32 Prüfungen: Sätze und Verlauf, Einrichten, Brutto, Nebenkosten, Tarif, Liquidität mit Lohnsteuer im Folgemonat, Sperre und Anpassung, Sätze im Entwurf und nach Freigabe, Rechte und Gehälter |
| `tests/99b_leistung_tests.sql` | 30 Prüfungen: Umsatz und Aufteilung centgenau, Material je Einheit und in % vom Umsatz, Preisänderungen, „ohne KOST“ mit KOST-Eingaben, Sperre und Anpassung, Konten und Anteile, Menge aus Datenreihen, Rechte auf Betriebsdaten der Grundlage, Formeln je Mandant |
| `tests/99c_personal_kennzahlen_tests.sql` | 29 Prüfungen: Vollzeit-Wochenstunden und Sollquoten mit Verlauf, Lücke ohne Vollzeit-Wochenstunden, Beschäftigungsarten und Pflicht der Wochenstunden, Vollzeitäquivalente und Kosten je VZÄ, Minijob mit Nebenkostensatz, Import der Zeiterfassung (Rechte, Vormonat, doppelte Abteilung, Ersetzen), Quoten als Summe der Zähler / Summe der Nenner, Abteilungen unter drei Mitarbeitenden |
| `tests/99d_kanzlei_tests.sql` | 34 Prüfungen: Kanzlei anlegen nur durch den Betreiber, Administratorin legt Mandanten und Benutzer ihrer Kanzlei an, Kürzel je Kanzlei, kein Wechsel der Kanzlei, keine Betreiber-Rechte für Kanzleien, Betreiber ohne Einblick in fremde Mandanten und deren Protokoll, Übersicht nur mit Zahlen, Support-Zugriff (Frist, nur Betreiber-Benutzer, nur lesen, beenden statt löschen), Gastzugang über die E-Mail-Adresse |
| `tests/ausfuehren.sh` | spielt alles in eine leere Testdatenbank und führt die Prüfungen aus |

## So funktioniert die Trennung

1. Jede fachliche Tabelle hat eine `mandant_id`. Die Datenbank liefert nur Zeilen, für die der angemeldete Benutzer ein Recht hat. Das gilt auch dann, wenn die Oberfläche einen Fehler hat.
2. Das Recht setzt sich aus zwei Teilen zusammen:
   - der **Rolle des Benutzers im Mandanten** (`benutzer_mandanten`), mit einer Stufe je Funktion: 0 kein Zugriff, 1 Lesen, 2 Bearbeiten
   - den **Abweichungen je Benutzer und Mandant** (`zugriffe`, `zugriffe_sonderrechte`), also genau der Ansicht „Zugriffe im Mandanten“
3. Sonderrechte schützen sensible Daten zusätzlich:
   - Einzelbuchungen und Bankumsätze nur mit `buch`. Ausnahme (Migration 08): Budgetverantwortliche sehen die Buchungen, die in „ausgegeben“ ihrer eigenen Budgets zählen. Lohn- und Gehaltskonten haben keine Kostenart und bleiben geschützt.
   - Gehälter nur mit `gehalt`
   - fremde Budgets nur mit `allebud`
4. Die Sicht `budget_stand` zeigt Budgetverantwortlichen ausgegeben, zugesagt und verfügbar, ohne die Einzelbuchungen freizugeben.
5. Das **Protokoll** entsteht per Trigger bei jeder Änderung, mit Benutzer, Zeitpunkt sowie Werten vorher und nachher. Es lässt sich nicht ändern oder löschen, auch nicht vom Datenbank-Administrator.
6. **Kommentare** sind unveränderlich und gehören zum Datenstand, zu dem sie geschrieben wurden.
7. **Freigegebene Pläne** sind gesperrt.
8. **Budgetanfragen** entscheidet man nur über `delta.anfrage_entscheiden(id, ok, grund)`. Diese Funktion prüft, ob der Benutzer an der Reihe ist. Administratoren können in Vertretung entscheiden, und das Protokoll vermerkt es.

9. **Obligo** (Migration 03):
   - Ein Import über `delta.obligo_ersetzen(mandant, datei, quelle, belege)` ersetzt die Stichtagsliste in einer Transaktion. Direktes Schreiben ist gesperrt.
   - Die Sicht `obligo_bewertet` zeigt je Beleg: im Ist, prüfen, doppelt (schon ERP-Bestellung), im Obligo, in der Liquidität, Brutto und Fälligkeit.
   - Rechnungen mit Bezug auf eine ERP-Bestellung oder eine Budgetanfrage (A-0101 …) mindern diese. `budget_stand` zählt dadurch nichts doppelt.
   - Entscheidungen bei Prüfhinweisen hängen an Lieferant und Belegnummer. Sie überstehen neue Importe, solange der Beleg in der Liste bleibt.
   - Sichtbar ist ein Beleg nur mit dem Recht „Obligo“: mit Budget, wenn das Budget sichtbar ist, ohne Budget nur mit „Alle Budgets sehen“.

10. **Anlagen zu Budgetanfragen** (Migration 04):
   - Erlaubt sind PDF, JPG und PNG bis 10 MB. Die Tabelle `anfrage_anlagen` hält Dateiname, Art, Größe, SHA-256-Prüfsumme und den Speicherort; die Datei selbst liegt in einem S3-kompatiblen Speicher.
   - Wer die Anfrage sieht, sieht ihre Anlagen. Hochladen darf, wer Budgets bearbeiten darf und die Anfrage sieht.
   - Entfernen darf nur, wer hochgeladen hat, oder ein Administrator, und nur bis zur ersten Entscheidung. Danach hochgeladene Anlagen sind als „nachgereicht“ markiert. Ändern ist nie möglich.
   - Regel `budget_regeln.angebot_ab` (leer = keine Pflicht, 0 = bei jeder Anfrage): `anfrage_entscheiden` gibt erst frei, wenn ein Angebot oder Kostenvoranschlag angehängt ist. Ablehnen geht immer.
   - Auf Supabase regelt `supabase/03_speicher_anlagen.sql` den Speicher. Er prüft nur, ob zur Datei eine sichtbare Anlage existiert.

11. **Risiko und Frühwarnung** (Migration 05). Grundsatz: Delta zeigt Prüfanlässe, keine Feststellungen.
   - **Ampel:** `risiko_ampel(mandant, kennzahl, wert)` mit Orientierungswerten aus `risiko_kennzahlen`. Je Mandant überschreibbar in `risiko_schwellen` (nur Recht „Frühwarnung“ = Bearbeiten, mit Protokoll).
   - **Finanzstatus:** `finanzstatus_posten(mandant, stichtag)` und `finanzstatus_summe(…)`. Angesetzt werden verfügbare Guthaben, freie zugesagte Linien, offene Posten bis Tag 21 bzw. 42 sowie verbindlich zugesagte Zuflüsse. Forderungen älter als 90 Tage, unsichere Forderungen, gekündigte Linien und verhandelte Maßnahmen zählen nicht. Beantragte Raten bleiben fällig.
   - **Einordnung** nach der Linie des BGH: ab 10 % Lücke Prüfanlass; darunter ebenfalls, wenn die Lücke bis Tag 42 auf 10 % oder mehr wächst. Unter 10 % gibt es nie eine Entwarnung.
   - **Ansatz je Posten** (`finanzstatus_ansatz`): nur fortschreibbar, Begründung Pflicht. Der jüngste Eintrag gilt, ältere bleiben als Verlauf.
   - **Risikoinventar:** Bewertungen je Quartal sind nur fortschreibbar. `risiken_stand` zeigt den Erwartungswert der letzten Bewertung.
   - **Befund-Akte:** sichtbar nur mit dem Recht „Befunde“, also nicht für Bank und Geschäftsführung. Einträge sind unveränderlich. Stufe 5 („Feststellung“) nur mit Angabe, wer geprüft hat. Hinweise an die Geschäftsführung nur mit dem Sonderrecht „frei“. Ein Abschluss schließt den Befund.
   - **Auswertungspaket:** freigegebene Berichte sind unveränderlich. Berichte an die Bank enthalten nie die Befund-Akte. Die Bank sieht nur Bankberichte, die Geschäftsführung keine internen.

12. **Währung je Mandant** (Migration 06): `mandanten.wkz` (ISO 4217, Vorgabe EUR). Alle Beträge des Mandanten sind in dieser Währung geführt; die Oberfläche zeigt Tabellen ohne Währungszeichen und nennt die Währung einmal zentral. Ändern darf nur ein Administrator, das Protokoll hält alt und neu fest. Ein Wechsel rechnet nichts um.

13. **Buchungen zu Budgets** (Migration 07): `budget_stand.ausgegeben` ordnet Buchungen nach derselben Regel zu wie das Obligo (`obligo_budget`). Mit KOST2 zählt die Buchung beim Projekt, ohne KOST2 bei der Kostenstelle aus KOST1. Verglichen werden nur die Ziffern („100“ = „KST 100“). Eine Projektbuchung zählt so nicht zusätzlich bei ihrer Kostenstelle.
14. **Planung in Delta, Budget = Plan** (Migration 11): Delta ist für die Planung führend; DATEV oder Agenda bekommen Planwerte aus dem Export. `plaene` hat `jahr` und `grundlage` (je Mandant und Jahr genau eine, nur Hauptszenario). `planwerte` stehen je BWA-Zeile, Konto, KOST1, KOST2 und Monat; jede Änderung schreibt `planwerte_verlauf` (nur fortschreibbar, mit `nach_freigabe` und Grund aus `set_config('delta.grund', …, true)`). Ein freigegebener Plan bleibt freigegeben und gesperrt; KOST-Zeilen der Grundlage (Budgets) dürfen Berechtigte mit `allebud` mit Grund weiter ändern. Budgets kommen aus `budget_planwerte` und `budget_positionen_plan`; vorhandene `budget_positionen` übernimmt die Migration in den Plan.
15. **Teilpläne Investitionen und Finanzierung** (Migration 12): Der Teilplan führt. `plan_anlagen` und `plan_anlagen_zugaenge` (netto je Monat), `plan_darlehen` (Raten, Annuität, endfällig) und `plan_teilwerte` (Abschreibung Bestand, Verkaufserlöse, sonstige Zinsen). `teilplan_uebernehmen` schreibt daraus Planwerte mit `herkunft = 'teilplan'`: Zugänge je Anlagekonto und KOST (Investitionsbudgets), Abschreibung und Zinsen auf die Konten mit `konten.plan_aus`. Diese Werte lassen sich nicht direkt ändern; Abweichungen nur als `herkunft = 'anpassung'` mit Grund. `plan_darlehen_monate`, `plan_abschreibung` und `plan_teilplan_liquiditaet` liefern die Monatswerte. Jede Eingabe steht in `teilplan_verlauf`.
16. **Teilplan Working Capital** (Migration 13): Der Teilplan führt Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen über `plan_laufzeiten` (Tage je Monat; Prüfung, Verlauf und Rechte wie die übrigen Teilpläne, nach Freigabe gesperrt). `plan_working_capital(plan, anfang)` rechnet je Monat wie die Anwendung: Bestand = Wert der letzten drei Monate × Laufzeit / 91, Umsatz und Material brutto je Konto mit `steuersatz`; Einzahlungen von Kunden und Auszahlungen an Lieferanten folgen aus der Veränderung der Bestände. Anfangsbestände kommen aus der SuSa (Bestandskonten mit `konten.working_capital`), sonst aus `anfang` (Hochrechnung der Anwendung); fehlt etwas, steht es in `luecke` und der Wert bleibt leer. Im Ergebnisplan sperrt der Teilplan nichts.
17. **Mustermandanten und Rolle Präsentation** (Migration 14): Die Mustermandanten erzeugt die Anwendung im Browser; sie liegen nie in der Datenbank. Wer sie sieht, sagt `sieht_mustermandanten()`: Administratoren immer, sonst Benutzer mit `benutzer.mustermandanten` (vergibt nur der Administrator). Die Rolle `praes` liest zugeordnete echte Mandanten ohne Befunde, Einzelbuchungen, Gehälter, Freigaben und Export und ändert dort nichts.

Den angemeldeten Benutzer liefert `delta.ich()`. Das ist der einzige plattformabhängige Punkt.

## Einrichten auf Supabase

1. Projekt in der Region **Frankfurt (eu-central-1)** anlegen und den Auftragsverarbeitungsvertrag (DPA) abschließen.
2. Im **SQL Editor** die Dateien aus `migrations/` in der Reihenfolge ihrer Nummern ausführen. Ist die Datenbank schon eingerichtet, genügt `supabase/nachtrag.sql`: Es prüft je Migration ihr Merkmal und spielt nur die fehlenden ein, alles in einer Transaktion (bricht etwas ab, bleibt die Datenbank unverändert), und zeigt am Ende den Stand. `supabase/pruefen.sql` zeigt den Stand, ohne etwas zu ändern. Beide Dateien erzeugt `supabase/nachtrag.sh` aus `merkmale.txt` und `migrations/`. Mit der Supabase-CLI legst du sie stattdessen in `supabase/migrations/` und führst `supabase db push` aus.
3. Unter *Project Settings → Data API → Exposed schemas* das Schema `delta` ergänzen.
4. Benutzer melden sich über Supabase Auth an. Die `id` in `delta.benutzer` muss der ID in `auth.users` entsprechen. `delta.ich()` liest sie aus dem Anmelde-Token.
5. Die Oberfläche nutzt nur den öffentlichen Schlüssel („anon/publishable“). Der Service-Schlüssel umgeht alle Zeilenrechte und gehört nie in den Browser.

## Einrichten auf reinem PostgreSQL (z. B. STACKIT)

1. Eine Anwendungsrolle ohne RLS-Umgehung anlegen: `create role delta_app login password '…';` Die Migrationen vergeben die Rechte automatisch, wenn die Rolle vorher existiert.
2. Das Backend meldet den Benutzer über den Identitätsdienst an, etwa Keycloak. In **jeder Transaktion** setzt es dann `select set_config('app.user_id', '<uuid>', true);`. Der dritte Parameter `true` begrenzt die Einstellung auf die Transaktion. Das ist bei einem Verbindungspool zwingend, sonst „erbt“ die nächste Anfrage den vorherigen Benutzer.
3. Migration einer bestehenden Supabase-Datenbank: `pg_dump --schema=delta` und `pg_restore`. Die Benutzerkonten werden separat übertragen.

## Prüfung ausführen

```
tests/ausfuehren.sh "postgresql://postgres@localhost:5432/delta_test"
```

Nur gegen eine **leere Testdatenbank** ausführen: Das Skript löscht das Schema `delta`.
