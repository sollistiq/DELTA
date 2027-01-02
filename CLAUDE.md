# Delta · Leitlinien für die Entwicklung

## Plattform-Entscheidung (03.12.2026)

- **Jetzt:** Oberfläche auf Netlify (Ordner `app/`), Daten auf Supabase in Frankfurt.
- **Ausweichlösung, immer mitdenken: STACKIT, Weg 2.** Verwaltete Datenbank (PostgreSQL Flex), Anmeldung über einen eigenen Identitätsdienst (z. B. Keycloak), dazu ein kleines eigenes Backend. Auslöser wären Mandanten oder Banken, die einen deutschen Anbieter oder ein C5-Testat verlangen.

## Regeln, damit der Umzug zu STACKIT klein bleibt

1. **Ein einziger Ort für den Datenzugriff.** Die Anwendung liest und schreibt Daten nur über eine Datenschicht (ein Modul). Ansichten rufen nie direkt Supabase auf.
2. **Fachregeln in der Datenbank.** Rechte, Mandantentrennung, Freigaben, Obligo und Protokoll gehören in `datenbank/` (PostgreSQL, Zeilenrechte, Funktionen), nicht in die Oberfläche.
3. **Nur `delta.ich()` ist plattformabhängig.** Es erkennt den angemeldeten Benutzer: Supabase-Token oder `app.user_id`, das ein Backend je Transaktion mit `set_config(..., true)` setzt. Keine weiteren Supabase-Abhängigkeiten im Schema.
4. **Supabase-Spezialfunktionen sparsam nutzen.** Echtzeit, Edge Functions und Storage-Regeln nur dünn und austauschbar. Dateien werden S3-kompatibel abgelegt.
5. **Prüfungen erweitern.** Jede neue Tabelle mit `mandant_id` bekommt Zeilenrechte und Tests in `datenbank/tests/`. Die GitHub-Prüfungen müssen grün sein, bevor etwas nach `main` geht.

## Grundsatz Nachvollziehbarkeit (04.12.2026, Vorgabe von Patrick)

**Jede berechnete Summe muss per Klick nachvollziehbar sein.** Ohne Herkunft fehlt der Detailblick des Controllings („Was ist passiert?“).

- Jeder berechnete Wert in Tabellen, Kacheln und Detailfenstern ist anklickbar und öffnet seine Herkunft: Formel in Worten, Bestandteile mit Beträgen, Quelle (Import, Plan, Freigabe, Beleg) und Stand.
- Bestandteile sind ihrerseits anklickbar, bis zur untersten verfügbaren Ebene (Konto → Monat → Buchung bzw. Beleg). Im Detailfenster gibt es „← zurück“.
- Geänderte Eingabewerte (z. B. Budgets) haben einen Verlauf: Ausgangswert, wer, wann, alt → neu.
- Summen der Aufschlüsselung stimmen exakt mit dem angeklickten Wert überein (Rundungsrest auf die letzte Zeile).
- Neue Ansichten werden erst übernommen, wenn diese Regel erfüllt ist. Werkzeug: `hkDrawer()` in `app/assets/app.js`.

## Grundsatz Planung: Delta ist führend (06.12.2026, Vorgabe von Patrick)

- Mandanten, die in Delta geplant werden, planen nicht zusätzlich in DATEV oder Agenda. Brauchen diese Planwerte, kommen sie aus dem Export von Delta (je Konto, KOST1, KOST2 und Monat). Es gibt keinen laufenden Plan-Import; die Excel-Vorlage dient nur dem ersten Plan.
- Geplant wird je BWA-Zeile und Monat, darunter optional je Konto und KOST1/KOST2. BWA-Zeile = Summe ihrer Konten, Konto = Wert ohne KOST + KOST-Zeilen. Summen stimmen immer, Verteilungen centgenau mit Rest auf der letzten Zeile.
- Budget = Plan: Das Budget einer Kostenstelle bzw. eines Projekts sind die KOST-Zeilen des Grundlage-Plans seines Jahres. Keine zweite Quelle für Budgets; ein Puffer ist eine eigene Planzeile.
- Je Jahr genau eine Grundlage (Hauptszenario); sie speist Soll-Ist, Prognose, Liquidität und Budgets. Ein freigegebener Plan bleibt gesperrt; Budgetänderungen danach nur mit Grund und im Verlauf.
- Teilpläne führen ihre Zeilen (Variante a, 06.12.2026): Abschreibung und Investitionsbudgets kommen aus dem Investitionsplan, Zinsen aus dem Finanzierungsplan; Liquidität und Bilanz folgen. Im Ergebnisplan sind diese Zeilen gesperrt, Abweichungen nur über eine Zeile „Anpassung“ mit Grund. Working Capital führt Forderungen, Vorräte und Verbindlichkeiten über Laufzeiten je Monat (Definition wie die Frühwarnung, 91,25 Tage); Einzahlungen von Kunden und Auszahlungen an Lieferanten in Liquidität und Bilanz folgen, im Ergebnisplan sperrt es nichts. Personal (06.12.2026): Stellen mit Köpfen je Monat und Ø-Gehalt führen Löhne, Gehälter und Arbeitgeber-Nebenkosten (Satz je Mandant mit Verlauf, ohne ihn kein Teilplan); Nettolöhne und Sozialversicherung im Monat, Lohnsteuer im Folgemonat. Beträge von Stellen mit weniger als drei Köpfen nur mit Recht „Gehälter“. Stellen tragen eine Beschäftigungsart (Vollzeit, Teilzeit, Minijob, Auszubildende, Aushilfen und Werkstudenten) und Wochenstunden je Kopf; Minijobs rechnen mit dem Nebenkostensatz wie andere Stellen (07.12.2026). Leistung und Mengen (06.12.2026): Leistungen mit Menge je Monat × Preis führen die Erlös- und Materialkonten (Material je Leistung als Betrag je Einheit oder % vom Umsatz, Verkaufs- und Materialpreisänderung ab Monat); KOST-Zeilen (Budgets) teilen die Summe eines Kontos, „ohne KOST“ ist der Rest. Die Betriebsdaten werden dort geplant, der Plan der Grundlage ist das Soll der Branchenkennzahlen. Formeln der Branchenkennzahlen sind je Mandant anpassbar (Administrator und Berater, mit Grund und Verlauf; nur über den Formel-Parser, nie eval). Weitere Teilpläne folgen demselben Muster.

## BWA je Branchenpaket (07.12.2026, Vorgabe von Patrick)

- Das Paket verfeinert die Standard-BWA (`pakete.js`, Abschnitt `bwa`): eigene Bezeichnungen, Unterzeilen nach Konten (je geteilter Standardzeile genau eine Restzeile für die übrigen Konten), Zwischensummen wie Deckungsbeitrag II und III, Quoten in %. Zeilen mit dem Schlüssel einer Standardzeile müssen denselben Wert haben; Rohertrag und EBITDA bis Ergebnis sind in allen Paketen gleich. Finanzkennzahlen, Frühwarnung und Bankberichte rechnen auf der Standard-BWA. Passt ein Paket nicht zum Kontenplan, gilt die Standard-BWA und Delta nennt den Grund.
- Die Paket-BWA gilt in BWA, Prognose-BWA, Cockpit und Planung (geplant wird je Paketzeile); der Export nach DATEV oder Agenda bleibt je Konto. Je Mandant anpassbar erst mit der Paketkopie.
- Im Code BWA-Zeilen nie über `D.BWA`/`D.SUMMEN` durchlaufen, sondern über `data().bwa` mit `bwaTeile()`, `zeileKonten()`, `bwaName()`, `istQuote()`. Quoten über mehrere Monate immer als Summe der Zähler / Summe der Nenner, Abweichungen in Prozentpunkten.

## Personal-Kennzahlen und Zeiterfassung (07.12.2026, Vorgabe von Patrick)

- Vollzeitäquivalente (FTE) je Stelle und Monat = Köpfe × Wochenstunden je Kopf / Vollzeit-Wochenstunden des Mandanten, auf 0,01 gerundet; Summen sind Summen der gerundeten Werte. Vollzeit und Auszubildende ohne eigene Wochenstunden zählen voll; Wochenstunden sind Pflicht bei Teilzeit, Minijob und Aushilfen. Das Ø-Gehalt bleibt je Kopf. Kennzahlen: Köpfe, FTE, FTE ohne Auszubildende, Personalkosten je FTE (Jahr: Kosten / Ø-FTE).
- Vollzeit-Wochenstunden, Soll-Krankenquote und Soll-Überstundenquote legt der Mandant in den Stammdaten fest, mit Verlauf. Ohne Vollzeit-Wochenstunden keine FTE (Lücke benennen), ohne Sollquote kein Vergleich.
- Zeiterfassung kommt als Import (CSV oder Excel, `Delta-Importvorlage-Zeiterfassung.xlsx`) je Monat und Abteilung: Mitarbeitende, Sollstunden, Krankheit, Urlaub, Überstunden, Stundensaldo. Ein Import ersetzt die enthaltenen Monate, bis zum Vormonat. Quoten = Stunden / Sollstunden, über Monate Summe der Zähler / Summe der Nenner; Saldo = Stand am Monatsende.
- Datenschutz: nur Summen je Abteilung, keine Namen. Abteilungen mit weniger als drei Mitarbeitenden zeigen Stunden und Quoten nur mit Recht „Gehälter“ (Gehälter und Zeitdaten einzelner Personen); in den Summen zählen sie mit.
- Mustermandanten erzeugen die Zeiterfassung im Browser bis zum Vormonat (`zeMuster`); Importe dort bleiben im Browser (`delta-zeit-1`) und werden mit „Mustermandanten zurücksetzen“ verworfen.

## Kanzleien und Verschwiegenheit (08.12.2026, Vorgabe von Patrick)

- Delta wird auch Steuerberatern und Wirtschaftsprüfern angeboten. Jeder Mandant und jeder Benutzer gehört genau einer Kanzlei; Soll-Ist-IQ betreibt Delta und ist selbst eine Kanzlei (Betreiber). Mandantenkürzel sind je Kanzlei eindeutig, ein Mandant wechselt die Kanzlei nicht.
- Der Kanzlei-Administrator verwaltet Mandanten und Benutzer seiner Kanzlei und hat dort alle Rechte. Rollen bleiben gemeinsame Vorlagen, die der Betreiber pflegt; das Regelwerk sieht nur der Betreiber (Administrator und Berater von Soll-Ist-IQ).
- Der Betreiber sieht Mandanten anderer Kanzleien nicht, weder Zahlen noch Namen; in der Übersicht nur Zahl der Mandanten und Benutzer. Zugang nur als Gast (die Kanzlei ordnet einen Benutzer einem Mandanten zu, über die E-Mail-Adresse) oder mit befristetem Support-Zugriff, den die Kanzlei erteilt: höchstens 14 Tage, nur lesen, ohne Befunde und Sonderrechte, nur fortschreibbar und im Protokoll. Das Protokoll ist je Kanzlei getrennt.
- Im Code Sichtbarkeit und Rechte nur über `mandantZugeordnet()`, `mandantSichtbar()`, `kadminFuer()`, `adminHier()` und `supportFuer()` prüfen, nicht über `istAdmin()` allein; in der Datenbank über `delta.ist_admin_fuer()`, `delta.ist_kanzlei_admin()` und `delta.support_aktiv()`.
- Muster-Kanzleien (Wirtschaftsprüfung und Steuerberatung mit je zwei Mustermandanten und eigenen Musterbenutzern) zeigen in Präsentationen, wie eine Kanzlei nur ihre Mandanten sieht („Ansicht als“). Für Mustermandanten gilt die Ausnahme aus „Mustermandanten für Präsentationen“: Der Betreiber sieht sie.

## Grundsatz Risikomodul: Prüfanlass statt Feststellung (05.12.2026)

- Delta zeigt Warnsignale und Prüfanlässe. Ob ein Insolvenzgrund vorliegt, beurteilen Geschäftsführung und Rechtsanwalt, nicht Delta. Keine Wörter wie „zahlungsunfähig“ oder „überschuldet“ als Ergebnis einer Berechnung.
- Finanzstatus: ab 10 % Lücke Prüfanlass, darunter ebenfalls, wenn die Lücke bis Tag 42 auf 10 % oder mehr wächst. Unter 10 % nie Entwarnung. Kein Countdown („noch x Tage“).
- Fehlende Daten werden benannt, nicht geschätzt. Jeder Bericht trägt einen Kasten „Aussagequalität“ mit Datenstand und Lücken.
- Ansatz je Posten, Risikobewertungen, Befund-Einträge und freigegebene Berichte sind nur fortschreibbar. Stufe 5 nur mit Angabe, wer geprüft hat.
- Befund-Akte und Segment sieht nur, wer das Recht „Befunde“ hat. Berichte an die Bank enthalten keine Befunde.
- Hinweistexte in eigenen Worten; keine Seminarunterlagen oder Fachliteratur wörtlich übernehmen.
- Mandantenspezifische Größen (z. B. Mindestliquidität, Umsatzsteuersatz je Konto) werden je Mandant festgelegt, mit Verlauf. Kein fester Musterwert und kein Mischsatz. Fehlt die Festlegung, benennt Delta die Lücke; ein Vorschlag aus den Daten wird nur auf Klick übernommen.

## Mustermandanten für Präsentationen (06.12.2026, Vorgabe von Patrick)

- Die Mustermandanten bleiben immer erhalten, auch wenn echte Mandanten aus der Datenbank kommen. Die Anwendung erzeugt sie im Browser (`muster: true` in `data.js`); sie kommen nie in die Datenbank und tragen immer das Kennzeichen „Muster“.
- Sehen dürfen sie Administrator und Rolle Präsentation (fest) sowie Benutzer mit dem Recht „Mustermandanten“, das der Administrator je Benutzer vergibt (`benutzer.mustermandanten`).
- Präsentation: auf Mustermandanten alle Rechte außer Benutzerverwaltung und Regelwerk; zugeordnete echte Mandanten nur lesen, ohne Befunde, Einzelbuchungen, Gehälter, Freigaben und Export.
- Änderungen an Mustermandanten bleiben im Browser. „Ihr Konto → Mustermandanten zurücksetzen“ stellt den Ausgangsstand her; neue Speicher je Mandant müssen dort mit zurückgesetzt werden (`musterZuruecksetzen`).
- Die Musterdaten laufen mit dem Kalender mit (`app/assets/zeit.js`, Stand der Texte: Dezember 2026). SuSa bis zum Vor-Vormonat, Bank und offene Posten bis zum Ende des Vormonats; alle Datumsangaben rücken je Monat um einen Monat, Quartale um ganze Quartale, Planjahre und Jahreszahlen folgen dem Jahr des letzten SuSa-Monats (`Y0`). Bei neuem Datenstand verfallen Änderungen an Mustermandanten im Browser; neue Speicher je Mandant gehören in die Liste in `app.js` (`delta-muster-stand`).
- Neue Musterdaten oder Texte mit Datum nie fest schreiben: Monate über `Z.vk`/`VM()`, Tage über `Z.vt`, Texte über `Z.vText`, Strukturen über `Z.verschiebe`, Stichtage aus `D.HEUTE`, `T21`, `T42`, Jahre aus `Y0` bzw. `BUDJAHR`. Bei `delta-heute` = `2026-12` muss alles exakt wie geschrieben erscheinen; Tests setzen diesen Monat fest (`localStorage 'delta-heute'`), `t-zeit` prüft spätere Monate.

## Controlling-Report (28.12.2026, Vorgabe von Patrick)

- Ausgabe → Controlling-Report (`V.berichte`) folgt dem Grundgerüst des Controlling-Berichts aus DATEV und Agenda und ergänzt die Kennzahlen des Branchenpakets: Deckblatt, Auf einen Blick, Erfolgsrechnung (Paket-BWA), Planerreichung und Hochrechnung, Liquidität und Kapitalfluss, Kostenstruktur, Finanzkennzahlen, Branchenkennzahlen, Personal, Kunden und Lieferanten, Erläuterungen. Bausteine an und aus, Zeitraum (Monat oder kumuliert seit Januar), zwei Vergleiche (Vorjahr, Plan, Vormonat nur in der Monatssicht).
- Vorlagen je Mandant und Empfänger (Geschäftsführung, Gesellschafter und Beirat, Bank) speichern Bausteine, Zeitraum und Vergleiche (`delta-report-1`, mit „Mustermandanten zurücksetzen“ verworfen). Die Rolle Bank sieht nur die Vorlage für die Bank. Der Report enthält keine Befunde; Kunden und Lieferanten nur mit dem Recht „Einzelbuchungen“.
- Alle Zahlen kommen aus `crDaten()`: dieselben Werte für Vorschau, PDF und Datenexport. In der Vorschau öffnet jeder Wert seine Herkunft (Klick im Rahmen wird als Aktion an Delta weitergereicht); Kennzahlen öffnen sich für Monat und Zeitraum des Reports (`KZX`).
- PDF: A4 quer, IBM Plex Sans eingebunden, Seitenfuß mit Datenstand. Jede Seite mit Ergebniszahlen trägt den Hinweis zum vorläufigen Ergebnis; zweiter Satz wörtlich: „Weitere Buchungen wie Korrekturen, Abschluss- oder Abgrenzungsbuchungen u. a. können das vorläufige Ergebnis noch verändern.“
- Excel ist kein Abbild des Reports, sondern ein Datenexport im Langformat (Baustein, Position, Wertart, Zeitraum, Wert, Einheit, Quelle) zum Filtern und Weiterrechnen.
- Hochrechnung = Ist bis zum Berichtsmonat + Plan der Restmonate. Tendenz ↑/↓ ab 2 % Abweichung zum Vergleich, sonst →. Neue Bausteine nutzen vorhandene Rechenwege (BWA, `kennzahlen()`, Liquidität, Zeiterfassung) und rechnen nichts doppelt.

## Regelwerk pflegen (05.12.2026)

- Das Regelwerk sammelt alle Regeln, nach denen Delta die Lage eines Mandanten beurteilt, und alle Formeln. Es wird aus dem Code erzeugt (`app/regelwerk/regelwerk.json` und `app/regelwerk/Delta-Regelwerk.xlsx`), nie von Hand bearbeitet.
- Gültig ist nur die Fassung in Delta unter Verwaltung → Regelwerk. Die Seite sehen nur Administrator und Berater (fest an die Rolle gebunden, nicht freigebbar). Jede Datei trägt Stand und Fassung, damit gesicherte Abzüge als veraltet erkennbar sind.
- Automatisch gelesen werden Schwellen der Frühwarnung, Stufen, Ansatz je Posten, Finanzkennzahlen, Branchenpakete (Kennzahlen, nicht anwendbar, Bezeichnungen, Sammelkonten), BWA-Summen und Kreditauflagen. Alles andere steht in Worten in `dokumentation/regelwerk/regeln.js`, jeweils mit Fundstelle (`app:`, `db:`, `claude:`).
- Jede neue oder geänderte Regel, Formel oder Annahme: `regeln.js` ergänzen (Eintrag in `aenderungen`), dann `node dokumentation/regelwerk/auslesen.js --aktualisieren` und `python3 dokumentation/regelwerk/excel.py`; `pruefsummen.json` und beide Dateien in `app/regelwerk/` mit übernehmen. Nach der Übernahme nach `main` ist die neue Fassung in Delta.
- Die GitHub-Prüfung „Regelwerk“ schlägt an, wenn sich der Code einer Fundstelle geändert hat oder `regelwerk.json` nicht aktuell ist. Erst die Beschreibung prüfen, dann die Prüfsummen neu setzen.

## Sonstiges

- Sprache der Oberfläche und Dokumentation: Deutsch. Corporate Design: Navy #17253F, Bronze #795B42, Schrift IBM Plex Sans (eigene Dateien in `app/assets/schrift/`, 400 bis 700 mit Kursiv, `size-adjust:105%`; seit 02.01.2027, vorher Inter). Farben der Oberfläche seit 02.01.2027 kräftiger: Hintergrund #F2F0ED, Schrift #15253E, Nebentext #566073, Linien #D8DBE1, Ampel rot #B3211A und grün #176350. Dunkle Darstellung seit 02.01.2027 in Navy wie ZIFF3RN: Hintergrund #101A2B, Flächen #1C2940, Linien #33405A, Leiste #0A1220, Schrift #F1EEEA, Nebentext #B4BBC8, Bronze #C9A383, Ampel rot #FF8D80 und grün #7FD1B8. Zahlen immer tabellarisch (`tabular-nums`). Das gilt auch für Berichte und PDFs: Sie binden IBM Plex Sans selbst ein und drucken erst, wenn die Schrift geladen ist. Bearbeitbare Felder einheitlich, geänderte Werte mit bronzener Ecke.
- Menü wie in ZIFF3RN (02.01.2027): Navy-Leiste oben (`leiste()`) mit Menüknopf links, Logo und Konto; Das Menü (`side()`, `#hauptmenue`) legt sich über den Inhalt und schließt nach Auswahl, mit Escape oder Klick daneben; „Menü anheften“ (ab 1100 px) hält es links stehen (`delta-menue` = `angeheftet`). Darunter die waagerechte Menüleiste (`reiter()`): die Bereiche aus `NAV` als Reiter, ihre Ansichten klappen auf (Bereiche mit einer Ansicht sind ein Link), rechts die Mandantenauswahl; unter 980 px nur das Menü. Titel, Auswahl und Kennzeichen der Ansicht (`top()`) stehen am Anfang des Inhalts und scrollen mit. Neue Menüpunkte nur über `NAV`.
- Tabellen mit aufklappbaren Zeilen bekommen automatisch die Ebenen-Knöpfe „1 · 2 (· 3)“ wie die Gliederung in Excel (`ebenenKnoepfe()`, 29.12.2026). Aufklappen immer über `tog()`; eine neue Art von Aufklapp-Knopf wird in `EB_SPEICHER` eingetragen, sonst greifen die Ebenen-Knöpfe nicht.
- Text läuft nie in die Nachbarspalte. Lange Kennzahlnamen in schmalen Spalten über `trenn()` ausgeben (weiche Trennstellen an den Wortfugen, Umbruch mit Bindestrich, unabhängig von der Silbentrennung des Browsers); fehlende Wortteile in `TRENN_TEILE` ergänzen. Kein `hyphens:auto` und kein `overflow-wrap:anywhere` für Bezeichnungen.
- Darstellung hell und dunkel: Farben der Oberfläche nur über CSS-Variablen (`var(--titel)`, `var(--bg-…)`, `var(--line)` usw.), nie neue feste Farbwerte in `app.css`. Neue Farben bekommen einen hellen Wert in `:root` und einen dunklen in `html[data-thema="dunkel"]`. Berichte, PDFs und Papier-Vorschauen (`.papier`) bleiben hell.
- Währung: Beträge stehen in der Währung des Mandanten (`mandanten.wkz`). Tabellen zeigen Beträge ohne Währungszeichen; Kacheln, Texte, Berichte und Exporte nennen sie. Im Code nie `€` oder `T€` fest schreiben, sondern `eur()`, `WS()` und `TW()` verwenden.
- Keine Zugangsdaten, Schlüssel oder echten Mandantendaten ins Repository.
