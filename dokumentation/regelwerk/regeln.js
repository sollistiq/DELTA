/* Delta · Regelwerk: Beurteilungsregeln, Formeln und Annahmen
 *
 * Diese Datei beschreibt in Worten, was der Code rechnet und wie Delta die Lage eines Mandanten einordnet.
 * Zahlen, die der Code als Daten führt (Schwellen der Frühwarnung, Kennzahlen, Branchenpakete, BWA-Summen,
 * Kreditauflagen), liest auslesen.js direkt aus dem Code und ergänzt sie hier automatisch.
 *
 * Pflege: Jede Beschreibung nennt ihre Quellen. auslesen.js bildet für jede Quelle eine Prüfsumme. Ändert sich der Code
 * einer Quelle, schlägt die GitHub-Prüfung an, bis die Beschreibung geprüft und `node dokumentation/regelwerk/auslesen.js
 * --aktualisieren` ausgeführt ist. Neue Regeln und Formeln werden hier ergänzt (siehe CLAUDE.md).
 *
 * Quellen: 'app:<Name>'   = Funktion oder Konstante in app/assets/app.js (auch 'app:V.<ansicht>')
 *          'db:<Name>'    = Funktion, Sicht oder Tabelle im Schema delta (letzte Migration, die sie anlegt)
 *          'claude:<Titel>' = Abschnitt in CLAUDE.md
 */
'use strict';

module.exports = {
  aenderungen: [
    ['05.12.2026', 'Regelwerk angelegt: Grundsätze, Beurteilungsregeln, Formeln, Annahmen, Branchenpakete, Kreditauflagen und BWA-Struktur.'],
    ['05.12.2026', 'Umsatzsteuer je Konto statt Mischsatz (Forderungs- und Kreditorenlaufzeit, Regel KZ-UST); Annahmen A-01 und A-02 entfallen.'],
    ['05.12.2026', 'Mindestliquidität je Mandant festzulegen, mit Verlauf und Vorschlag aus der Planung (LQ-MIND, F-LQ-VORSCHLAG); ohne Festlegung ist Gelb nicht bewertbar. Vergleich überall mit der freien Liquidität inklusive Linie, Grenzen einschließlich. Annahme A-04 entfällt.'],
    ['05.12.2026', 'Rückstände Finanzamt, SV, Löhne nach Verzugsdauer: gelb ab 1 Tag, rot ab 14 Tagen Verzug, bei zwei und mehr Fällen oder Ratenantrag, Teilzahlung, Vollstreckung; gleitend sechs Monate plus alle offenen Rückstände, in Oberfläche und Datenbank gleich. Je Mandant einstellbar. Annahme A-10 entfällt.'],
    ['06.12.2026', 'Budgets je Mandant und Branchenpaket: Kostenarten mit Konten und die Bezeichnungen von KOST1/KOST2 kommen aus dem Paket (Handel: Warengruppe mit Einkaufslimit, Handwerk: Baustelle). Regeln je Mandant. Neue Rolle Bereichsleitung.'],
    ['06.12.2026', 'Planung in Delta, Delta ist führend: Plan je BWA-Zeile, Konto und KOST mit Verlauf, Grundlage je Jahr, neuer Plan aus Hochrechnung, Kopie, Excel-Vorlage (einmalig) oder leer, Export für DATEV und Agenda (PL-FUEHRUNG, PL-AUFBAU, PL-GRUNDLAGE, PL-FREIGABE, PL-START). Budget = Plan (BU-PLAN): Budgets sind die KOST-Zeilen der Grundlage; Budgetänderungen nach Freigabe nur mit Grund. Kostenart IT auf Konto 6495, Reisen auf 6650 statt 6300.'],
    ['06.12.2026', 'Teilpläne Investitionen und Finanzierung führen (Variante a): Abschreibung, Investitionsbudgets und Zinsen kommen aus den Teilplänen, sind im Ergebnisplan gesperrt, Abweichung nur über „Anpassung“ mit Grund (PL-TEIL). Liquidität und Bilanz folgen (PL-TEIL-LIQ). Formeln F-PL-AFA, F-PL-ZINS, F-PL-TILG, F-PL-BIL; Annahmen A-16 bis A-18.'],
    ['06.12.2026', 'Teilplan Working Capital führt (Variante a): Laufzeiten je Monat führen Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen; Einzahlungen von Kunden und Auszahlungen an Lieferanten in der Liquidität (Plan und Prognose) und die Bilanz nach dem letzten Ist folgen (PL-TEIL-WC). Formeln F-PL-WC-BESTAND, F-PL-WC-KUNDEN, F-PL-WC-EINKAUF, F-PL-WC-LIEF; Annahme A-19. Frühwarnung: Text der Laufzeit auf 91,25 Tage berichtigt.'],
    ['06.12.2026', 'Musterdaten laufen mit dem Kalender mit (A-20): Stichtage, Datenstand, Planjahre und Quartale der Mustermandanten folgen dem Monat. Hockey-Stick-Prüfung bis zum letzten vollständigen Ist-Quartal (PL-HOCKEY); Bestellungen und Freigaben zählen im Monat nach dem Bankstand, höchstens im Dezember (F-BU-ZU, F-BU-WIRK).'],
    ['06.12.2026', 'Teilplan Personal führt (Variante a): Stellen mit Köpfen je Monat und Ø-Gehalt führen Löhne, Gehälter und Arbeitgeber-Nebenkosten (PL-TEIL-PERS, F-PL-PERS-BRUTTO, F-PL-PERS-NK); Nettolöhne, Sozialabgaben und Lohnsteuer im Folgemonat folgen in der Liquidität (F-PL-PERS-LIQ, A-22). Sätze je Mandant mit Verlauf (PL-PERS-SATZ), Gehälter einzelner Personen nur mit Recht (PL-PERS-GEHALT), Musterpläne A-21.'],
    ['06.12.2026', 'Teilplan Leistung und Mengen führt (Variante a): Leistungen mit Menge × Preis führen die Erlös- und Materialkonten, Material je Einheit oder in % vom Umsatz, Verkaufs- und Materialpreisänderung ab Monat (PL-TEIL-LEIST, F-PL-LEIST-UMS, F-PL-LEIST-MAT); KOST-Zeilen (Budgets) teilen die Summe, „ohne KOST“ ist der Rest (F-PL-LEIST-KOST). Betriebsdaten werden im Teilplan geplant, der Plan der Grundlage ist das Soll der Branchenkennzahlen (PL-LEIST-REIHEN, F-PL-LEIST-REIHE, F-PL-KZ-PLAN). Formeln der Branchenkennzahlen je Mandant anpassbar, mit Verlauf (KZ-FORMEL). Musterpläne A-23.'],
    ['07.12.2026', 'BWA je Branchenpaket: Das Paket verfeinert die Standard-BWA mit eigenen Bezeichnungen, Unterzeilen nach Konten, Zwischensummen (z. B. Deckungsbeitrag II und III) und Quoten; Rohertrag und EBITDA bis Ergebnis bleiben gleich, sonst gilt die Standard-BWA (BWA-PAKET, F-BWA-QUOTE). Die Zeilen je Paket stehen im Blatt „Pakete“.']
  ],

  // -------------------------------------------------------------------------------------------------------------
  // Grundsätze und Beurteilungsregeln
  // Felder: id, bereich, titel, bedingung, ergebnis, gilt, einstellbar, hinweis, quellen
  // -------------------------------------------------------------------------------------------------------------
  regeln: [
    // Grundsätze
    { id: 'G-01', bereich: 'Grundsatz', titel: 'Prüfanlass statt Feststellung',
      bedingung: 'Gilt für jede Ampel, jedes Segment und jeden Bericht.',
      ergebnis: 'Delta zeigt Warnsignale und Prüfanlässe. Ob ein Insolvenzgrund vorliegt, beurteilen Geschäftsführung und Rechtsanwalt. Ergebnisse einer Berechnung lauten nie „zahlungsunfähig“ oder „überschuldet“.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Risikomodul'] },
    { id: 'G-02', bereich: 'Grundsatz', titel: 'Keine Entwarnung unter 10 %, kein Countdown',
      bedingung: 'Lücke im Finanzstatus unter 10 %.',
      ergebnis: 'Eine Lücke unter 10 % ist kein sicherer Bereich und wird nie als Entwarnung dargestellt. Delta zeigt keinen Countdown („noch x Tage“).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Risikomodul', 'app:fsEinordnung'] },
    { id: 'G-03', bereich: 'Grundsatz', titel: 'Fehlende Daten benennen, nicht schätzen',
      bedingung: 'Für eine Kennzahl fehlen Daten (z. B. keine Einzelbuchungen) oder sie passt nicht zur Branche.',
      ergebnis: '„nicht verfügbar“ (Daten fehlen) bzw. „nicht anwendbar“ (Branchenpaket). Beides zählt nicht für das Segment. Jeder Bericht nennt Datenstand und Lücken im Kasten „Aussagequalität“.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Risikomodul', 'app:AMP', 'app:AUSSAGE'] },
    { id: 'G-04', bereich: 'Grundsatz', titel: 'Nur fortschreibbar',
      bedingung: 'Ansatz je Posten im Finanzstatus, Risikobewertungen, Einträge der Befund-Akte, freigegebene Berichte.',
      ergebnis: 'Änderungen erzeugen einen neuen Eintrag mit Person und Zeitpunkt; der alte bleibt im Verlauf. Stufe 5 („Feststellung“) nur mit Angabe, wer geprüft hat.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Risikomodul', 'db:nur_fortschreiben', 'db:befund_eintrag_folgen'] },
    { id: 'G-05', bereich: 'Grundsatz', titel: 'Jede Summe ist nachvollziehbar',
      bedingung: 'Jeder berechnete Wert in Tabellen, Kacheln und Detailfenstern.',
      ergebnis: 'Ein Klick zeigt Formel in Worten, Bestandteile mit Beträgen, Quelle und Stand, bis zur Buchung bzw. zum Beleg. Die Aufschlüsselung ergibt exakt den angeklickten Wert (Rundungsrest auf der letzten Zeile).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Nachvollziehbarkeit'] },

    // Frühwarnung: Kreditauflagen, Segment, Vorschlag, Stufen, Krisenstreifen (Schwellen der Kennzahlen kommen automatisch)
    { id: 'FW-COV', bereich: 'Frühwarnung', titel: 'Kreditauflagen (Covenants)',
      bedingung: 'Je Kreditauflage: aktueller Wert gegen Grenze (Mindest- oder Höchstwert) und Vorschau auf die nächsten vier Quartalsenden.',
      ergebnis: 'rot (Hinweis prüfen): Grenze verletzt · gelb (Rückfrage): weniger als 10 % Abstand zur Grenze oder Verletzung in der Vorschau · sonst grün. Die Kennzahl der Frühwarnung zeigt die Zahl verletzter bzw. knapper Auflagen.',
      gilt: 'Mandanten mit erfassten Kreditauflagen', einstellbar: 'Grenzen je Kreditvertrag', quellen: ['app:covenants', 'db:covenant_status'] },
    { id: 'FW-SEG-AKUT', bereich: 'Frühwarnung · Segment', titel: 'Segment Akut',
      bedingung: 'Finanzstatus mit Prüfanlass (Lücke ab 10 % oder Lücke wächst bis Tag 42 auf 10 % oder mehr) oder eine Vollstreckung.',
      ergebnis: 'Segment Akut: Bewertung am selben Tag, Gespräch mit der Geschäftsführung, Hinweis in Textform.',
      gilt: 'alle Pakete', einstellbar: 'nein', hinweis: 'Rangfolge: Akut vor Rot vor Gelb vor Grün.', quellen: ['app:fruehwarnung', 'db:risiko_segment'] },
    { id: 'FW-SEG-ROT', bereich: 'Frühwarnung · Segment', titel: 'Segment Rot',
      bedingung: 'Mindestens zwei rote Signale, oder Rückstände bei Finanzamt, Sozialversicherung oder Löhnen auf Rot, oder negatives Eigenkapital zusammen mit Verlust in den letzten 12 Monaten.',
      ergebnis: 'Segment Rot: sofortige Bewertung durch die Mandatsverantwortung, Wiedervorlage in 14 Tagen.',
      gilt: 'alle Pakete', einstellbar: 'nein', hinweis: '„nicht verfügbar“ und „nicht anwendbar“ zählen nicht als Signal.', quellen: ['app:fruehwarnung', 'db:risiko_segment'] },
    { id: 'FW-SEG-GELB', bereich: 'Frühwarnung · Segment', titel: 'Segment Gelb',
      bedingung: 'Mindestens zwei gelbe Signale, oder genau ein rotes Signal, oder Verlust in den letzten 12 Monaten, oder Buchhaltung nicht aktuell (Buchungsrückstand nicht grün).',
      ergebnis: 'Segment Gelb: Frühwarnung monatlich, Rückfrage dokumentieren.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:fruehwarnung', 'db:risiko_segment'] },
    { id: 'FW-SEG-GRUEN', bereich: 'Frühwarnung · Segment', titel: 'Segment Grün',
      bedingung: 'Kein rotes und höchstens ein gelbes Signal, Buchhaltung aktuell.',
      ergebnis: 'Segment Grün: jährlich beim Jahresabschluss, Frühwarnung quartalsweise.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:fruehwarnung', 'app:SEGMENT', 'db:risiko_segment'] },
    { id: 'FW-VORSCHLAG', bereich: 'Frühwarnung', titel: 'Automatischer Vorschlag der Stufe',
      bedingung: 'Ergebnis der Frühwarnung und des Finanzstatus.',
      ergebnis: 'Stufe 4 (Prüfanlass), wenn der Finanzstatus einen Prüfanlass zeigt · Stufe 3 (Hinweisanlass) bei mindestens einem roten Signal · Stufe 2 (Rückfrageanlass) bei mindestens einem gelben Signal · sonst keine Stufe. Die Bewertung durch die Mandatsverantwortung kann abweichen und steht in der Befund-Akte.',
      gilt: 'alle Pakete', einstellbar: 'nein', hinweis: 'Höchste automatische Stufe ist 4. Stufe 5 gibt es nur nach Prüfung durch Rechtsanwalt oder Sachverständige.', quellen: ['app:fruehwarnung', 'app:STUFEN'] },
    { id: 'FW-KRISE', bereich: 'Frühwarnung', titel: 'Wo zeigt sich die Krise? (Krisenstadien)',
      bedingung: 'Zuordnung der Kennzahlen zu Krisenstadien.',
      ergebnis: 'Stakeholder und Strategie: nur im Gespräch erkennbar · Produkt und Absatz: Anteil größter Kunde, Auftragsreichweite · Erfolg: Ergebnis 12 Monate, Rohertragsmarge, Material- bzw. Wareneinsatzquote, Eigenkapitalquote · Liquidität: Kontokorrent, Rückstände, freie Liquidität 13 Wochen, Kreditauflagen, Forderungs- und Kreditorenlaufzeit, Finanzstatus. Je Stadium gilt die schlechteste Ampel; sind alle Kennzahlen nicht anwendbar, steht „nicht anwendbar“.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:krisenStreifen'] },

    // Finanzstatus
    { id: 'FS-EIN', bereich: 'Finanzstatus', titel: 'Einordnung der Lücke (Linie des BGH)',
      bedingung: 'Quote = Lücke bis Tag 21 / fällige Verbindlichkeiten bis Tag 21 × 100; Quote 42 = dieselbe Rechnung bis Tag 42.',
      ergebnis: 'Quote ab 10 %: Prüfanlass (rot) · Quote über 0 und unter 10 %, Quote 42 ab 10 %: Prüfanlass, Lücke wächst (rot) · Quote über 0 und unter 10 %: keine Entwarnung (gelb) · Quote bis 0, Quote 42 über 0: Lücke nach Tag 21, keine Entwarnung (gelb) · sonst: keine Lücke nach den angesetzten Posten (grün, ausdrücklich keine Beurteilung der Zahlungsfähigkeit).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:fsEinordnung', 'db:finanzstatus_einordnung'] },
    { id: 'FS-AUTO', bereich: 'Finanzstatus', titel: 'Vorbelegung des Ansatzes je Posten',
      bedingung: 'Posten aus Kasse, Bankkonten, Kontokorrentlinien, offenen Posten, Obligo, wiederkehrenden Zahlungen, Ratenanträgen und Maßnahmen.',
      ergebnis: 'Kasse und frei verfügbare Guthaben: angesetzt · verpfändete Guthaben: nicht angesetzt · freie Linie: nur wenn zugesagt und abrufbar · Forderungen über 90 Tage überfällig oder als unsicher markiert: nicht angesetzt · Verbindlichkeiten mit Fälligkeit: angesetzt · Steuern, Sozialversicherung und Löhne: gesetzlich fällig · Ratenantrag bei Finanzamt oder SV: bleibt fällig, solange er nicht bewilligt ist · Maßnahmen: nur erhalten oder zugesagt.',
      gilt: 'alle Pakete', einstellbar: 'je Posten änderbar, Begründung Pflicht, mit Verlauf', quellen: ['app:fsPostenRoh', 'db:finanzstatus_posten'] },
    { id: 'FS-VAR', bereich: 'Finanzstatus', titel: 'Varianten: wo das Ergebnis kippt',
      bedingung: 'Automatisch aus dem Ansatz je Posten.',
      ergebnis: 'Basis (Ansatz wie erfasst) · bestrittene Rechnungen außer Ansatz (nur wenn Einwendungen berechtigt sind) · Entwicklung bis Tag 42 · zusätzlich verhandelte Maßnahmen (nur wenn belastbar gesichert). Ergebnis, Annahmen und offene Punkte werden immer zusammen genannt.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:finanzstatus'] },

    // Liquidität
    { id: 'LQ-MIND', bereich: 'Liquidität', titel: 'Mindestliquidität (13 Wochen)',
      bedingung: 'Freie Liquidität inklusive Kontokorrentlinie je Woche gegen die Mindestliquidität des Mandanten (13-Wochen-Prognose, Liquiditätsvorschau, Frühwarnung).',
      ergebnis: 'Bis zur Mindestliquidität (einschließlich): gelb; bei null oder darunter: rot. Ohne festgelegte Mindestliquidität nennt Delta die Lücke und bewertet Gelb nicht („nicht verfügbar“), Rot weiterhin.',
      gilt: 'alle Pakete', einstellbar: 'ja, je Mandant (Recht „Frühwarnung“ bearbeiten), mit Verlauf; Vorschlag aus der Planung (F-LQ-VORSCHLAG) wird nur auf Klick übernommen',
      datenbank: 'Kennzahl liq13: gelb ohne Orientierungswert, rot 0; Verlauf in risiko_schwellen_verlauf',
      hinweis: 'Die nötige Reserve hängt von Größe und Zahlungsrhythmus ab: Zum Monatsende fallen Löhne, Sozialversicherung und Lohnsteuer an, Anfang des Monats Umsatzsteuer und Miete. Ein fester Betrag für alle Mandanten wäre für kleine Unternehmen zu hoch und für größere zu niedrig.',
      quellen: ['app:mindLiq', 'app:w13Calc', 'app:vorschau13', 'app:V.wochen', 'db:risiko_ampel', 'db:schwelle_verlauf'] },
    { id: 'LQ-KK', bereich: 'Liquidität', titel: 'Kontokorrent nötig ab',
      bedingung: 'Liquiditätsbestand am Monatsende im gewählten Zeitraum.',
      ergebnis: 'Erster Monat, in dem der Bestand unter null fällt; sonst „nicht nötig“.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:V.liquiditaet'] },

    // Planung
    { id: 'PL-HOCKEY', bereich: 'Planung', titel: 'Plausibilität der Planung („Hockey-Stick“)',
      bedingung: 'Vier Prüfungen auf EBITDA je Quartal: (1) Ist fällt seit drei Quartalen · (2) Plan der nächsten vier Quartale mehr als 15 % über dem Ist der letzten vier · (3) Plan des Jahres bis zum letzten vollständigen Ist-Quartal um mehr als 5 % verfehlt · (4) geplante EBITDA-Marge mehr als 0,5 Prozentpunkte besser als je erreicht.',
      ergebnis: 'rot ab drei erfüllten Prüfungen („Hockey-Stick: Annahmen prüfen“) · gelb bei zwei · sonst grün. Ist: bis zu sieben Quartale bis zum letzten vollständigen Ist-Quartal, soweit Daten vorliegen; Plan: die fünf folgenden Quartale.',
      gilt: 'alle Pakete', einstellbar: 'nein', hinweis: 'Wer eine solche Planung ungeprüft in Bankunterlagen oder eine Fortbestehensprognose übernimmt, trägt ein Aussagerisiko.', quellen: ['app:hockey'] },

    { id: 'PL-FUEHRUNG', bereich: 'Planung', titel: 'Delta ist für die Planung führend',
      bedingung: 'Mandant wird in Delta geplant.',
      ergebnis: 'Der Plan entsteht in Delta. DATEV oder Agenda übernehmen ihn bei Bedarf aus dem Export (je Konto, KOST1, KOST2 und Monat, netto in der Währung des Mandanten). Kein laufender Plan-Import; die Excel-Vorlage dient nur dem ersten Plan.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['claude:Grundsatz Planung', 'app:planExport'] },
    { id: 'PL-AUFBAU', bereich: 'Planung', titel: 'Aufbau eines Plans',
      bedingung: 'Planzeilen je Konto, optional je KOST1/KOST2, je zwölf Monate.',
      ergebnis: 'BWA-Zeile = Summe ihrer Konten; Konto = Wert ohne KOST + Werte je KOST; Summenzeilen nach der BWA-Struktur. Ändern einer BWA-Zeile verteilt die Differenz anteilig auf ihre Konten, ohne die aus Teilplänen berechneten (centgenau, Rest auf das letzte Konto). Ändern eines Kontos ändert seinen Wert ohne KOST. Ändern oder Anlegen einer KOST-Zeile ändert das Konto. Jede Änderung steht mit Ausgangswert, Person und Zeitpunkt im Verlauf.',
      gilt: 'alle Pakete', einstellbar: 'nein', datenbank: 'planwerte (BWA-Zeile, Konto, KOST1, KOST2, Monat), planwerte_verlauf (nur fortschreibbar)',
      quellen: ['app:pAendere', 'app:pBwa', 'app:pSetze', 'db:planwert_pruefen', 'db:planwerte_verlauf'] },
    { id: 'PL-GRUNDLAGE', bereich: 'Planung', titel: 'Grundlage je Jahr',
      bedingung: 'Mehrere Pläne für ein Jahr (Budget, Forecast, Szenarien).',
      ergebnis: 'Genau ein Plan im Hauptszenario ist Grundlage des Jahres. Er speist Soll-Ist (Cockpit, BWA, Kennzahlen), Prognose-BWA, Liquidität und die Budgets. Andere Pläne wirken erst, wenn sie Grundlage werden. Ein neuer Plan im Hauptszenario wird Grundlage, wenn das Jahr noch keine hat.',
      gilt: 'alle Pakete', einstellbar: 'ja, „Als Grundlage verwenden“ (Recht Planung bearbeiten)', quellen: ['app:planUeber', 'db:plan_pruefen'] },
    { id: 'PL-FREIGABE', bereich: 'Planung', titel: 'Freigabe und Budgetänderung nach Freigabe',
      bedingung: 'Plan ist freigegeben.',
      ergebnis: 'Ein freigegebener Plan bleibt freigegeben, gesperrt und lässt sich nicht löschen; Änderungen laufen über einen neuen Plan (Forecast). Ausnahme: KOST-Zeilen der Grundlage (Budgets) und Zugänge mit KOST im Investitionsplan (Investitionsbudgets) ändern Berechtigte mit „Alle Budgets sehen“ weiter, jede Änderung braucht einen Grund und steht als „nach Freigabe“ im Verlauf.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['db:plan_pruefen', 'db:planwert_aenderbar', 'db:planwert_pruefen'] },
    { id: 'PL-START', bereich: 'Planung', titel: 'Start eines neuen Plans',
      bedingung: 'Neuer Plan aus Hochrechnung bzw. Ist, als Kopie, aus der Excel-Vorlage oder leer.',
      ergebnis: 'Hochrechnung: je Konto und Monat das Ist, sonst die Grundlage des Basisjahres, wahlweise Erlöse und Kosten um x % verändert; KOST-Zeilen aus der Grundlage mit der Veränderung der Kosten. Kopie: Monate 1:1. Excel-Vorlage: Delta addiert alle Zeilen eines Kontos, BWA-Zeilen verteilt es anteilig wie in der Grundlage, sonst gleichmäßig; unbekannte Konten und Zeilen nennt es. Die Blätter Investitionen und Finanzierungen werden Zugänge bzw. Darlehen; Abschreibung und Zinsen aus dem Blatt Planung werden Bestand bzw. sonstige Zinsen der Teilpläne. Leer: alle Konten 0. Teilpläne: gleiches Jahr wie die Grundlage übernommen, späteres Jahr mit Bestand (Abschreibung des Dezembers) und Restschuld der Darlehen fortgeschrieben. Working Capital: Laufzeiten aus der Grundlage des Jahres bzw. des Vorjahres je Kalendermonat, bei einer Kopie aus dem kopierten Plan, sonst Startwerte (A-19).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:planAnlegen', 'app:pnExcelLesen', 'app:kostAbgleich'] },

    { id: 'PL-TEIL', bereich: 'Planung', titel: 'Teilpläne führen ihre Zeilen',
      bedingung: 'Plan mit Teilplänen Investitionen und Finanzierung; für die Personalkosten ein Plan mit Teilplan Personal (PL-TEIL-PERS), für Erlöse und Material ein Plan mit Teilplan Leistung und Mengen (PL-TEIL-LEIST).',
      ergebnis: 'Abschreibung (Sachanlagen, immaterielle Anlagen), Zugänge je Anlagekonto und KOST (Investitionsbudgets) und Zinsen rechnet Delta aus den Teilplänen. Diese Zeilen sind im Ergebnisplan gesperrt; die Herkunft führt bis zur einzelnen Anlage bzw. zum Darlehen. Abweichungen nur über eine Zeile „Anpassung“ je Konto, jede Änderung mit Grund im Verlauf. Ein Investitionsbudget ändern heißt, die Zugänge im Investitionsplan ändern. Löhne, Gehälter und Arbeitgeber-Nebenkosten sind nur in Plänen mit Teilplan Personal gesperrt; ohne ihn bleiben sie Eingaben.',
      gilt: 'alle Pakete', einstellbar: 'nein', datenbank: 'plan_anlagen, plan_anlagen_zugaenge, plan_darlehen, plan_teilwerte, teilplan_verlauf; berechnete Planwerte mit herkunft = teilplan, Konten über konten.plan_aus',
      quellen: ['claude:Grundsatz Planung', 'app:teilRechnen', 'app:teilEinrichten', 'db:teilplan_uebernehmen', 'db:planwert_pruefen', 'db:teilplan_pruefen'] },
    { id: 'PL-TEIL-LIQ', bereich: 'Planung', titel: 'Liquidität und Bilanz aus den Teilplänen',
      bedingung: 'Grundlage eines Jahres mit Teilplänen; Monate nach dem letzten Ist.',
      ergebnis: 'Liquiditätsplanung: Investitionen, Anlagenverkäufe, Darlehensauszahlungen und Tilgung kommen aus den Teilplänen, Löhne und Gehälter sowie Sozialabgaben und Lohnsteuer aus dem Teilplan Personal (Plan und Prognose; Ist bleibt aus den Kontoumsätzen). Bilanz nach dem letzten SuSa-Monat: Anlagevermögen und Bankverbindlichkeiten werden aus Investitionen, Abschreibung, Auszahlungen und Tilgung fortgeschrieben.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:teilLiq', 'app:planUeber', 'db:plan_teilplan_liquiditaet'] },
    { id: 'PL-TEIL-WC', bereich: 'Planung', titel: 'Teilplan Working Capital führt Bestände und Zahlungen',
      bedingung: 'Plan mit Laufzeiten je Monat (Debitorenlaufzeit, Lagerdauer, Kreditorenlaufzeit in Tagen).',
      ergebnis: 'Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen am Monatsende rechnet Delta aus den Laufzeiten, mit derselben Definition wie die Frühwarnung (F-PL-WC-BESTAND). Einzahlungen von Kunden und Auszahlungen an Lieferanten folgen aus Umsatz bzw. Einkauf und der Veränderung der Bestände. Die Grundlage eines Jahres steuert damit die Liquiditätsplanung (Plan und Prognose nach dem letzten Ist; das Ist bleibt aus den Kontoumsätzen) und die Bilanz nach dem letzten SuSa-Monat. Im Ergebnisplan sperrt der Teilplan keine Zeile; Umsatz und Material bleiben Eingaben bzw. kommen aus dem Teilplan Leistung und Mengen (PL-TEIL-LEIST). Anfangsbestand ist der Bestand laut Bilanz (Ist bzw. Prognose) am Ende des Vorjahres. Fehlt eine Laufzeit oder der Umsatzsteuersatz eines Kontos mit Wert, rechnet Delta den betroffenen Wert nicht, nennt die Lücke, und Liquidität und Bilanz rechnen diesen Monat ohne den Teilplan. Jede Änderung einer Laufzeit steht im Verlauf (alt → neu, wer, wann); ein freigegebener Plan bleibt gesperrt.',
      gilt: 'alle Pakete', einstellbar: 'je Plan und Monat', datenbank: 'plan_laufzeiten, teilplan_verlauf; Bestandskonten über konten.working_capital; Rechnung plan_working_capital',
      quellen: ['claude:Grundsatz Planung', 'app:wcLauf', 'app:wcRechnen', 'app:wcFuerPlan', 'app:planUeber', 'db:plan_working_capital', 'db:plan_wc_monat', 'db:plan_laufzeiten', 'db:teilplan_pruefen'] },
    { id: 'PL-TEIL-PERS', bereich: 'Planung', titel: 'Teilplan Personal führt Personalkosten und Zahlungen',
      bedingung: 'Plan mit Teilplan Personal (Stellen mit Köpfen je Monat und Ø-Gehalt je Kopf); Satz der Arbeitgeber-Nebenkosten des Mandanten festgelegt.',
      ergebnis: 'Löhne und Gehälter (Brutto je Konto und KOST1) und die Arbeitgeber-Nebenkosten (je KOST1, verteilt auf Sozialversicherung und Berufsgenossenschaft) rechnet Delta aus den Stellen (F-PL-PERS-BRUTTO, F-PL-PERS-NK); im Ergebnisplan sind diese Konten gesperrt, Abweichungen nur über „Anpassung“ mit Grund. Nettolöhne, Sozialabgaben und Lohnsteuer folgen in der Liquiditätsplanung (F-PL-PERS-LIQ), die Bilanz über Liquidität und Ergebnis. Fehlen die Abzüge vom Brutto, folgt die Liquidität dem Teilplan nicht und Delta nennt die Lücke. Musterpläne richtet Delta aus dem Branchenpaket ein, andere Pläne aus der Grundlage (gleiches Jahr oder Vorjahr mit den Köpfen und Gehältern des Dezembers), sonst je Lohn- und Gehaltskonto eine Stelle aus den Planzeilen.',
      gilt: 'alle Pakete', einstellbar: 'Köpfe je Stelle und Monat; Ø-Gehalt, KOST1, Weihnachts- und Urlaubsgeld je Stelle; Tariferhöhung je Plan', datenbank: 'plan_personal, plan_stellen, plan_stellen_koepfe, teilplan_verlauf; Konten über konten.plan_aus (loehne, gehaelter, sozialversicherung, berufsgenossenschaft); Rechnung plan_personal_monate, plan_personal_liquiditaet',
      quellen: ['claude:Grundsatz Planung', 'app:persWerte', 'app:persRechnen', 'app:persLiq', 'app:persEinrichten', 'app:planUeber', 'db:plan_personal_monate', 'db:plan_personal_liquiditaet', 'db:teilplan_uebernehmen', 'db:planwert_pruefen', 'db:teilplan_pruefen'] },
    { id: 'PL-PERS-SATZ', bereich: 'Planung', titel: 'Sätze des Teilplans Personal je Mandant',
      bedingung: 'Arbeitgeber-Nebenkosten (Sozialversicherung, Umlagen, Berufsgenossenschaft) sowie Abzüge vom Brutto (Sozialversicherung Arbeitnehmer, Lohnsteuer) in % vom Brutto.',
      ergebnis: 'Je Mandant festgelegt, mit Verlauf; kein Musterwert. Ohne Nebenkostensatz gibt es keinen Teilplan Personal. Ein Vorschlag aus der SuSa der letzten zwölf Monate (6110 + 6130 zu 6000 + 6020) wird nur auf Klick übernommen. Neue Sätze wirken auf alle Pläne im Entwurf; freigegebene Pläne behalten die Sätze ihrer Freigabe.',
      gilt: 'alle Pakete', einstellbar: 'je Mandant, mit Verlauf (Recht Stammdaten)', datenbank: 'personal_saetze (nur fortschreibbar), plan_personal hält die Sätze je Plan',
      quellen: ['claude:Grundsatz Risikomodul', 'app:persVerlauf', 'app:persSatz', 'app:persSusa', 'app:persSaetzeNeu', 'db:personal_satz', 'db:personal_bg_anteil', 'db:personal_saetze_weitergeben'] },
    { id: 'PL-PERS-GEHALT', bereich: 'Planung', titel: 'Gehälter einzelner Personen im Teilplan Personal',
      bedingung: 'Stelle mit weniger als drei Köpfen in jedem Monat.',
      ergebnis: 'Ø-Gehalt und Brutto dieser Stelle sieht nur, wer das Recht „Gehälter“ hat; sonst stehen dort Punkte, und in der Herkunft der Konten sind solche Stellen zu einer Zeile zusammengefasst. Summen je Konto bleiben wie in der BWA sichtbar.',
      gilt: 'alle Pakete', einstellbar: 'Recht „Gehälter“ je Rolle und Benutzer', datenbank: 'Zeilenrecht auf plan_stellen (stelle_mehrere, Sonderrecht gehalt)',
      quellen: ['app:persVerdeckt', 'db:stelle_mehrere'] },
    { id: 'BWA-PAKET', bereich: 'BWA', titel: 'BWA je Branchenpaket verfeinert die Standard-BWA',
      bedingung: 'Mandant mit Branchenpaket, dessen Abschnitt „bwa“ Zeilen festlegt (alle fünf Pakete).',
      ergebnis: 'BWA, Prognose-BWA, Cockpit und Planung zeigen die Zeilen des Pakets: Standardzeilen mit eigener Bezeichnung, Unterzeilen nach Konten (je geteilter Standardzeile genau eine Restzeile für die übrigen Konten), Zwischensummen und Quoten. Zeilen mit dem Schlüssel einer Standardzeile müssen denselben Wert haben wie in der Standard-BWA; Delta prüft das je Mandant an den Konten mit Vorzeichen. Damit bleiben Rohertrag, EBITDA, EBIT und Ergebnis in allen Paketen gleich, und Finanzkennzahlen, Frühwarnung und Bankberichte rechnen weiter auf der Standard-BWA. Passt das Paket nicht zum Kontenplan (Konto ohne Zeile, fehlende Restzeile, abweichende Summe), gilt die Standard-BWA und Delta nennt den Grund. Geplant wird je Paketzeile; der Export nach DATEV oder Agenda bleibt je Konto. Formeln der Kennzahlen dürfen Paketzeilen nutzen (b_<Schlüssel>), Quoten nicht.',
      gilt: 'alle Pakete', einstellbar: 'je Paket in app/assets/pakete.js (Abschnitt bwa); je Mandant später mit der Paketkopie', datenbank: 'Konten behalten ihre Standardzeile (konten.bwa_position); die Paketzeilen sind Darstellung und Planung über dieselben Konten',
      quellen: ['claude:BWA je Branchenpaket', 'app:bwaTeile', 'app:zeileKonten', 'app:pBwa', 'app:leistBwa'] },
    { id: 'PL-TEIL-LEIST', bereich: 'Planung', titel: 'Teilplan Leistung und Mengen führt Erlöse und Material',
      bedingung: 'Plan mit Teilplan Leistung und Mengen (Leistungen mit Menge je Monat und Preis je Einheit, Erlöskonten mit Anteilen, Material je Konto).',
      ergebnis: 'Umsatz je Leistung = Menge × Preis (F-PL-LEIST-UMS), aufgeteilt auf die Erlöskonten der Leistung; Material je Konto als Betrag je Einheit oder in % vom Umsatz (F-PL-LEIST-MAT). Verkaufs- und Materialpreisänderung gelten für den ganzen Plan ab einem Monat; die Materialpreisänderung wirkt auf Material je Einheit, Material in % vom Umsatz folgt dem Umsatz. Der Teilplan führt je Erlös- und Materialkonto die Summe: KOST-Zeilen (Budgets) bleiben Eingaben und teilen die Summe auf, „ohne KOST“ ist der Rest (F-PL-LEIST-KOST); übersteigen die KOST-Zeilen die Summe, nennt Delta das Konto. Im Ergebnisplan sind die Kontozeile und „ohne KOST“ gesperrt, Abweichungen nur über „Anpassung“ mit Grund. Konten ohne Bezug zu einer Leistung (z. B. Erlösschmälerungen, Energie) bleiben Eingaben; ein Konto, das keine Leistung mehr nutzt, behält seinen letzten Wert als Eingabe. Die Menge einer Leistung ist eine Eingabe je Monat oder kommt aus einer Datenreihe der Betriebsdaten im Plan (PL-LEIST-REIHEN). Liquidität und Bilanz folgen über das Working Capital (PL-TEIL-WC). Einrichten: aus der Grundlage (gleiches Jahr; Folgejahr mit den Mengen je Monat und den Preisen vom Dezember), sonst die Leistungen des Branchenpakets, auf die Planzeilen abgestimmt (A-23), sonst je Erlöskonto eine Leistung in Währung aus den Planzeilen.',
      gilt: 'alle Pakete', einstellbar: 'Leistungen, Preise, Mengen, Erlöskonten mit Anteilen und Material je Plan; Preisänderungen je Plan', datenbank: 'plan_leistung, plan_leistungen, plan_leistung_mengen, plan_leistung_erloese, plan_leistung_material, teilplan_verlauf; Rechnung plan_leistung_monate; „ohne KOST“ mit herkunft = teilplan',
      quellen: ['claude:Grundsatz Planung', 'app:leistWerte', 'app:leistRechnen', 'app:leistEinrichten', 'app:leistAusGrundlage', 'app:leistAusPlan', 'db:plan_leistung_monate', 'db:teilplan_uebernehmen', 'db:planwert_pruefen', 'db:leistung_kost_nachrechnen', 'db:leistung_anteile_pruefen', 'db:leistung_konto_pruefen'] },
    { id: 'PL-LEIST-REIHEN', bereich: 'Planung', titel: 'Betriebsdaten im Plan sind das Soll der Branchenkennzahlen',
      bedingung: 'Plan mit Teilplan Leistung und Mengen; Datenreihen des Branchenpakets.',
      ergebnis: 'Im Teilplan werden die Datenreihen des Pakets geplant: Reihen ohne Quelle als Eingabe je Monat (und je Dimensionswert), abgeleitete Reihen als Faktor auf ihre Quelle, Reihen aus BWA-Zeilen oder Konten folgen dem Ergebnisplan (F-PL-LEIST-REIHE). Die Planwerte der Grundlage eines Jahres ersetzen in den Betriebsdaten den Plan der Paketdefinition; das Ist bleibt. Damit rechnen die Branchenkennzahlen ihren Plan (Soll) mit derselben Formel auf den Planwerten der Grundlage. Jeder Plan zeigt seine Kennzahlen als Jahreswert (F-PL-KZ-PLAN). Die Betriebsdaten der Grundlage sehen auch Rollen mit Recht Betriebskennzahlen oder Kennzahlen, die Leistungen nicht.',
      gilt: 'alle Pakete', einstellbar: 'je Plan, Monat und Dimensionswert (Eingaben) bzw. je Dimensionswert (Faktoren)', datenbank: 'plan_reihen, plan_reihen_faktor (Planwerte schreibt die Anwendung, Definitionen sind Paketdaten); Lesen über soll_lesbar',
      quellen: ['app:leistReihen', 'app:leistUeber', 'app:planUeber', 'app:leistKz', 'db:soll_lesbar', 'db:plan_reihen'] },


    // Kennzahlen
    { id: 'KZ-AMPEL', bereich: 'Kennzahlen', titel: 'Ampel einer Kennzahl gegen Plan',
      bedingung: 'Abweichung = (Ist − Plan) / |Plan| × 100 × Richtung (Richtung +1: höher ist besser, −1: niedriger ist besser).',
      ergebnis: 'handeln (rot): mehr als 8 % ungünstiger · beobachten (gelb): mehr als 2 % ungünstiger · sonst im Plan. Gilt auch für die Auswertung je Dimension (rot ab 8 %).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:bewerte'] },

    // Risikoinventar
    { id: 'KZ-UST', bereich: 'Kennzahlen', titel: 'Umsatzsteuer je Konto (Forderungs- und Kreditorenlaufzeit)',
      bedingung: 'Forderungen und Verbindlichkeiten enthalten Umsatzsteuer, Umsatz und Material in der BWA nicht. Satz je Erlös- bzw. Materialkonto: Festlegung beim Mandanten (jüngster Eintrag), sonst fester Satz des Kontenrahmens (Automatikkonto), sonst fehlt er.',
      ergebnis: 'Umsatz bzw. Material brutto = Summe je Konto: netto × (1 + Satz). Fehlt ein Satz für ein Konto mit Umsatz im Zeitraum, rechnet Delta keine Laufzeit (nicht verfügbar) und nennt das Konto. Kein Mischsatz.',
      gilt: 'alle Pakete', einstellbar: 'ja, je Konto in den Stammdaten (Recht „Daten und Import“ bearbeiten), nur fortschreibbar mit Verlauf und Grund',
      datenbank: 'konten_steuersatz (nur fortschreibbar), steuersatz(), steuersatz_kontenrahmen()',
      hinweis: 'Typisch: Inland 19 %, innergemeinschaftliche Lieferung und Ausfuhr 0 %, § 13b 0 %, Fernverkauf (OSS) mit dem Satz des Bestimmungslands, innergemeinschaftlicher Erwerb ohne Umsatzsteuer in der Lieferantenrechnung.',
      quellen: ['app:UST_KR', 'app:ustSatz', 'app:brutto', 'app:ustKarte', 'db:steuersatz', 'db:steuersatz_kontenrahmen', 'db:konten_steuersatz'] },
    { id: 'KZ-FORMEL', bereich: 'Kennzahlen', titel: 'Formeln der Branchenkennzahlen je Mandant',
      bedingung: 'Branchenkennzahl des Pakets anpassen oder eigene Kennzahl anlegen (Betriebskennzahlen → Branchenkennzahlen als Formeln).',
      ergebnis: 'Die Formel gilt nur für den Mandanten, das Branchenpaket bleibt unverändert. Erlaubt sind Datenreihen des Pakets, b_<BWA-Zeile>, k<Konto>, MONATE, TAGE, Zahlen, + − * / ( ) sowie max(a; b) und min(a; b); der Parser rechnet ohne Programmcode (nie eval). Unbekannte Namen oder unlesbare Formeln weist Delta mit Hinweis ab; eine Vorschau zeigt Ist und Plan. Ist und Plan rechnen mit derselben Formel. Jede Änderung braucht einen Grund und steht im Verlauf (nur fortschreibbar); zurück zur Formel des Pakets und Entfernen eigener Kennzahlen ebenso. Ändern dürfen Administrator und Berater.',
      gilt: 'alle Pakete', einstellbar: 'je Mandant, mit Verlauf (Administrator, Berater)', datenbank: 'kennzahl_formeln (nur fortschreibbar, Zeichen des Parsers, höchstens 400), gültig: kennzahl_formeln_gueltig',
      quellen: ['app:kzListe', 'app:formelPruefen', 'app:formelSpeichern', 'db:kennzahl_formeln', 'db:kennzahl_formeln_gueltig'] },
    { id: 'RI-W', bereich: 'Risikoinventar', titel: 'Wahrscheinlichkeitsklassen',
      bedingung: 'Bewertung je Risiko und Quartal.',
      ergebnis: '1 sehr gering (unter 5 %, gerechnet 3 %) · 2 gering (5–20 %, 12,5 %) · 3 mittel (20–50 %, 35 %) · 4 hoch (50–80 %, 65 %) · 5 sehr hoch (über 80 %, 90 %).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:W_KL', 'db:w_faktor'] },
    { id: 'RI-S', bereich: 'Risikoinventar', titel: 'Schadensklassen',
      bedingung: 'Schaden in der Währung des Mandanten, skaliert mit der Unternehmensgröße (Größenfaktor des Mandanten).',
      ergebnis: 'Klasse 1 unter 50.000 · 2 ab 50.000 · 3 ab 150.000 · 4 ab 400.000 · 5 ab 1.000.000 (jeweils × Größenfaktor).',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:sKlassen'] },
    { id: 'RI-MATRIX', bereich: 'Risikoinventar', titel: 'Risikomatrix',
      bedingung: 'Produkt aus Wahrscheinlichkeitsklasse und Schadensklasse.',
      ergebnis: 'ab 15: hoch · ab 8: mittel · sonst niedrig.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:V.risikoinventar'] },

    // Budgets und Obligo
    { id: 'BU-STATUS', bereich: 'Budgets', titel: 'Status eines Budgets',
      bedingung: 'Hochrechnung / Jahresbudget × 100.',
      ergebnis: 'über der Grenze (Vorgabe 100 %): überschreitet · ab der Warnschwelle (Vorgabe 90 %): knapp, Warnung und Benachrichtigung der Verantwortlichen · sonst im Rahmen.',
      gilt: 'alle Pakete', einstellbar: 'ja, je Mandant unter „Regeln“ (Warnung ab, Grenze)',
      hinweis: 'Budgets je Mandant für KOST1 und KOST2; die Bezeichnungen kommen aus dem Branchenpaket (Fertigung: Kostenstelle/Projekt, Handel: Filiale/Warengruppe, E-Commerce: Bereich/Projekt, Handwerk: Kostenstelle/Baustelle).',
      quellen: ['app:bStatus', 'db:budget_regeln'] },
    { id: 'BU-PLAN', bereich: 'Budgets', titel: 'Budget = Plan',
      bedingung: 'Budgets je Kostenstelle (KOST1) bzw. Projekt (KOST2) im Budgetjahr.',
      ergebnis: 'Das Budget sind die KOST-Zeilen der Grundlage seines Jahres. Zuordnung wie bei Buchungen: mit KOST2 zum Projekt, sonst mit KOST1 zur Kostenstelle (nur Ziffern verglichen). Die Kostenart folgt aus dem Konto; KOST-Zeilen auf Konten ohne Kostenart zählen zu keinem Budget. Übersteigen die KOST-Zeilen den Plan des Kontos, wächst der Kontoplan auf ihre Summe. Eine Budgetänderung schreibt in den Plan.',
      gilt: 'alle Pakete', einstellbar: 'nein', datenbank: 'budget_planwerte, budget_positionen_plan (Sichten auf den Plan)',
      quellen: ['claude:Grundsatz Planung', 'app:bPlan', 'app:kostAbgleich', 'db:budget_planwerte', 'db:budget_positionen_plan', 'db:budget_stand'] },
    { id: 'OB-PRUEF', bereich: 'Obligo', titel: 'Beleg prüfen (mögliche Doppelzählung)',
      bedingung: 'Belegdatum liegt im bereits gebuchten Zeitraum (bis zum letzten SuSa-Monat), der Beleg ist aber nicht als gebucht gemeldet und nicht geklärt.',
      ergebnis: 'Hinweis „Belege prüfen“. Bis zur Klärung zählt der Beleg im Obligo mit. Klärung: „ist schon gebucht“ (zählt im Ist) oder „noch nicht gebucht“.',
      gilt: 'alle Pakete', einstellbar: 'nein', quellen: ['app:oblPosten'] }
  ],

  // -------------------------------------------------------------------------------------------------------------
  // Formeln, die nicht als Daten im Code stehen (Kennzahlen, BWA und Branchenkennzahlen kommen automatisch)
  // Felder: id, bereich, name, formel, einheit, hinweis, quellen
  // -------------------------------------------------------------------------------------------------------------
  formeln: [
    // Frühwarnung
    { id: 'F-FW-KKA', bereich: 'Frühwarnung', name: 'Auslastung Kontokorrent', formel: 'durchschnittlich in Anspruch genommener Kontokorrent je Tag / Kontokorrentlinie × 100; ohne Kontoumsätze: Inanspruchnahme am Monatsende / Linie × 100', einheit: '%', quellen: ['app:kkMonat'] },
    { id: 'F-FW-RUECK', bereich: 'Frühwarnung', name: 'Rückstände Finanzamt, SV, Löhne', formel: 'Verzug je Fall = Zahltag − Fälligkeit; noch offen oder erst nach dem Stichtag bezahlt: Stichtag − Fälligkeit. Betrachtet: Fälle der letzten sechs Monate (gleitend) und alle bis zum Stichtag offenen Rückstände, gleich wie alt. Angezeigt: längster Verzug und Zahl der Fälle; es zählen Fälle ab der gelben Schwelle und Fälle ohne Fälligkeit.', einheit: 'Tage', hinweis: 'Finanzamt und Sozialversicherung können ohne Gericht vollstrecken und richten sich nicht nach einer Geschäftsbeziehung; deshalb zählen sie hier, Lieferanten nur als weiteres Signal.', quellen: ['app:rueckstaende', 'app:verzugTage', 'app:auffaellig', 'db:rueckstand_ampel', 'db:verzugstage', 'db:rueckstand_verzug'] },
    { id: 'F-FW-DSO', bereich: 'Frühwarnung', name: 'Forderungslaufzeit (Frühwarnung)', formel: 'Forderungen aus Lieferungen und Leistungen / Umsatz brutto der letzten 3 Monate × 91,25 Tage; brutto je Erlöskonto mit dessen Umsatzsteuersatz (KZ-UST); Vergleich: Ist minus Vorjahresmonat', einheit: 'Tage', quellen: ['app:dsoW', 'app:brutto'] },
    { id: 'F-FW-DPO', bereich: 'Frühwarnung', name: 'Kreditorenlaufzeit (Frühwarnung)', formel: 'Verbindlichkeiten aus Lieferungen und Leistungen / Materialaufwand brutto der letzten 3 Monate × 91,25 Tage; brutto je Materialkonto mit dessen Umsatzsteuersatz (KZ-UST); Vergleich: Ist minus Vorjahresmonat', einheit: 'Tage', quellen: ['app:dpoW', 'app:brutto'] },
    { id: 'F-FW-ROH', bereich: 'Frühwarnung', name: 'Rohertragsmarge gegenüber Vorjahr', formel: 'Rohertrag der letzten 3 Monate / Gesamtleistung der letzten 3 Monate × 100; Vergleich: Ist minus Vorjahreszeitraum in Prozentpunkten', einheit: 'Pp', quellen: ['app:rohW'] },
    { id: 'F-FW-MAT', bereich: 'Frühwarnung', name: 'Material- bzw. Wareneinsatzquote gegenüber Plan', formel: 'Materialaufwand der letzten 3 Monate / Gesamtleistung der letzten 3 Monate × 100; Vergleich: Ist minus Plan in Prozentpunkten', einheit: 'Pp', quellen: ['app:matW'] },
    { id: 'F-FW-ERG', bereich: 'Frühwarnung', name: 'Ergebnis der letzten 12 Monate', formel: 'Summe Jahresüberschuss der letzten 12 Monate (Ist, für Monate nach dem letzten Ist die Prognose); Vergleich: derselbe Wert vor drei Monaten', einheit: 'Währung', quellen: ['app:W12'] },
    { id: 'F-FW-EKQ', bereich: 'Frühwarnung', name: 'Eigenkapitalquote', formel: 'Eigenkapital / Bilanzsumme × 100 (Monatsbilanz des letzten Ist-Monats)', einheit: '%', quellen: ['app:fruehwarnung'] },
    { id: 'F-FW-LIQ13', bereich: 'Frühwarnung', name: 'Freie Liquidität in 13 Wochen', formel: 'tiefster Wochenstand von (Bestand laut Planung + erhaltene und zugesagte Maßnahmen + Kontokorrentlinie); Vergleich mit der Mindestliquidität des Mandanten (LQ-MIND)', einheit: 'Währung', quellen: ['app:vorschau13', 'app:mindLiq'] },
    { id: 'F-LQ-VORSCHLAG', bereich: 'Liquidität', name: 'Vorschlag Mindestliquidität', formel: 'höchster der nächsten drei Monatswechsel laut Planung (Hauptszenario): Löhne und Gehälter + Sozialversicherung und Lohnsteuer + Tilgung + Zinsen des Monats + Miete + Umsatzsteuer-Zahllast + Ertragsteuer-Vorauszahlungen des Folgemonats, aufgerundet auf volle Tausend; Kundenzahlungen in diesen Tagen nicht eingerechnet', einheit: 'Währung', hinweis: 'Nur Vorschlag; festgelegt wird mit dem Mandanten.', quellen: ['app:mindVorschlag', 'app:MIND_TEILE'] },
    { id: 'F-FW-TOP1', bereich: 'Frühwarnung', name: 'Anteil größter Kunde', formel: 'Umsatz des größten Kunden / Umsatz gesamt × 100, Januar bis letzter Ist-Monat; Sammelkonten (Kasse, Karten, Zahlungsdienste, „Sammel“) zählen zum Umsatz gesamt, aber nicht als Kunde', einheit: '%', quellen: ['app:topKunden', 'app:istSammel'] },
    { id: 'F-FW-REICH', bereich: 'Frühwarnung', name: 'Auftragsreichweite', formel: 'offener Auftragsbestand / (durchschnittlicher Monatsumsatz der letzten 3 Monate / 4,33)', einheit: 'Wochen', quellen: ['app:auftragsbestand', 'app:fruehwarnung'] },
    { id: 'F-FW-BUCH', bereich: 'Frühwarnung', name: 'Buchungsrückstand', formel: 'volle Monate zwischen dem letzten abgestimmten Buchungsmonat und dem laufenden Monat (normal: 1)', einheit: 'Monate', quellen: ['app:fruehwarnung'] },

    // Finanzstatus
    { id: 'F-FS-VERF', bereich: 'Finanzstatus', name: 'Verfügbar bis Tag 21', formel: 'Aktiva I (am Stichtag verfügbar) + Aktiva II (bis Tag 21 sicher zufließend), jeweils nur angesetzte Posten', einheit: 'Währung', quellen: ['app:finanzstatus', 'db:finanzstatus_summe'] },
    { id: 'F-FS-FAELL', bereich: 'Finanzstatus', name: 'Fällig bis Tag 21', formel: 'Passiva I (am Stichtag fällig) + Passiva II (bis Tag 21 fällig werdend), jeweils nur angesetzte Posten', einheit: 'Währung', quellen: ['app:finanzstatus', 'db:finanzstatus_summe'] },
    { id: 'F-FS-LUECKE', bereich: 'Finanzstatus', name: 'Lücke und Quote', formel: 'Lücke = fällig − verfügbar; Quote = Lücke / fällig × 100', einheit: 'Währung, %', quellen: ['app:finanzstatus', 'db:finanzstatus_summe'] },
    { id: 'F-FS-T42', bereich: 'Finanzstatus', name: 'Entwicklung bis Tag 42', formel: 'wie bis Tag 21, zusätzlich Aktiva III und Passiva III (bis Tag 42 zufließend bzw. fällig werdend)', einheit: 'Währung, %', quellen: ['app:finanzstatus', 'db:finanzstatus_summe'] },
    { id: 'F-FS-LINIE', bereich: 'Finanzstatus', name: 'Freie Kontokorrentlinie', formel: 'zugesagte Linie − Inanspruchnahme; die Inanspruchnahme verteilt sich anteilig nach der Höhe der Linien', einheit: 'Währung', quellen: ['app:fsPostenRoh', 'db:finanzstatus_posten'] },
    { id: 'F-FS-ANSATZ', bereich: 'Finanzstatus', name: 'Angesetzter Betrag', formel: 'Betrag × Faktor des Ansatzes (1 = angesetzt, 0 = nicht angesetzt); es gilt der jüngste Eintrag im Verlauf', einheit: 'Währung', quellen: ['app:ANSATZ', 'db:ansatz_faktor'] },

    // 13 Wochen
    { id: 'F-13-WOCHE', bereich: 'Liquiditätsvorschau 13 Wochen', name: 'Wochenwerte', formel: 'Monatswerte der Liquiditätsplanung je Kategorie, verteilt auf Tage (fester Zahlungstag oder gleichmäßig auf Werktage), dann je Kalenderwoche summiert', einheit: 'Währung', quellen: ['app:w13Calc'] },
    { id: 'F-13-BASIS', bereich: 'Liquiditätsvorschau 13 Wochen', name: 'Basis', formel: 'Endbestand laut Planung + erhaltene und zugesagte Maßnahmen (kumuliert)', einheit: 'Währung', quellen: ['app:vorschau13', 'db:massnahme_in_basis'] },
    { id: 'F-13-SZEN', bereich: 'Liquiditätsvorschau 13 Wochen', name: 'Szenario', formel: 'Basis + verhandelte Maßnahmen', einheit: 'Währung', quellen: ['app:vorschau13'] },
    { id: 'F-13-STRESS', bereich: 'Liquiditätsvorschau 13 Wochen', name: 'Stress', formel: 'Kundenzahlungen −10 % und eine Woche später, übrige Zahlungen wie geplant', einheit: 'Währung', quellen: ['app:vorschau13'] },
    { id: 'F-13-FREI', bereich: 'Liquiditätsvorschau 13 Wochen', name: 'Freie Liquidität inklusive Linie', formel: 'Bestand + Kontokorrentlinie', einheit: 'Währung', quellen: ['app:vorschau13'] },

    // Stresstest 24 Monate
    { id: 'F-ST-UMS', bereich: 'Stresstest 24 Monate', name: 'Umsatz −x %', formel: 'Liquidität je Monat ab dem 2. Monat: −x % × (Kundenzahlungen − 0,9 × Lieferantenzahlungen); Ergebnis: −x % × Rohertrag der nächsten 12 Monate', einheit: 'Währung', quellen: ['app:stresstest'] },
    { id: 'F-ST-KUNDE', bereich: 'Stresstest 24 Monate', name: 'Ausfall des größten Kunden', formel: 'Liquidität ab dem 3. Monat: −Anteil größter Kunde × (Kundenzahlungen − 0,6 × Lieferantenzahlungen); offene Posten des Kunden fallen aus. Ergebnis: −Anteil × Rohertrag 12 Monate − offene Posten netto', einheit: 'Währung', hinweis: 'Nur, wenn „Anteil größter Kunde“ für das Paket anwendbar ist.', quellen: ['app:stresstest', 'app:SCHOCKS'] },
    { id: 'F-ST-MAT', bereich: 'Stresstest 24 Monate', name: 'Materialpreise +15 %', formel: 'Liquidität ab dem 2. Monat: −15 % × Lieferantenzahlungen; Ergebnis: −15 % × Materialaufwand 12 Monate', einheit: 'Währung', quellen: ['app:stresstest'] },
    { id: 'F-ST-ZIEL', bereich: 'Stresstest 24 Monate', name: 'Kunden zahlen 15 Tage später', formel: 'Liquidität je Monat: −50 % der Kundenzahlungen dieses Monats + 50 % des Vormonats; keine Ergebniswirkung', einheit: 'Währung', quellen: ['app:stresstest'] },
    { id: 'F-ST-ZINS', bereich: 'Stresstest 24 Monate', name: 'Zinsen +2 Prozentpunkte', formel: 'je Monat: −2 % / 12 × (Bankdarlehen + Kontokorrent); Ergebnis: Summe der ersten 12 Monate', einheit: 'Währung', quellen: ['app:stresstest'] },
    { id: 'F-ST-REICHT', bereich: 'Stresstest 24 Monate', name: 'Wie lange reicht das Geld?', formel: 'erster Monat, in dem Bestand + Kontokorrentlinie unter null fällt (Basis und Stress); sonst „über 24 Monate“', einheit: 'Monat', quellen: ['app:stresstest'] },
    { id: 'F-ST-EKQ', bereich: 'Stresstest 24 Monate', name: 'Eigenkapitalquote in 12 Monaten unter Stress', formel: '(Eigenkapital in 12 Monaten + Ergebniswirkung aller Schocks) / Bilanzsumme in 12 Monaten × 100', einheit: '%', quellen: ['app:stresstest'] },

    // Kreditauflagen
    { id: 'F-COV-EKQ', bereich: 'Kreditauflagen', name: 'Eigenkapitalquote', formel: 'Eigenkapital / Bilanzsumme × 100', einheit: '%', quellen: ['app:covenantWert'] },
    { id: 'F-COV-NFV', bereich: 'Kreditauflagen', name: 'Nettofinanzverbindlichkeiten / EBITDA', formel: '(Bankdarlehen + Kontokorrent in Anspruch − liquide Mittel) / EBITDA der letzten 12 Monate', einheit: 'x', quellen: ['app:covenantWert'] },
    { id: 'F-COV-DSCR', bereich: 'Kreditauflagen', name: 'Schuldendienstdeckung (DSCR)', formel: '(EBITDA − Ertragsteuern) / (Zinsen + Tilgung), jeweils 12 Monate', einheit: 'x', quellen: ['app:covenantWert'] },
    { id: 'F-COV-KKA', bereich: 'Kreditauflagen', name: 'Ausnutzung Kontokorrent', formel: 'durchschnittlich in Anspruch genommener Kontokorrent / Linie × 100 (Ist aus Kontoumsätzen, Prognose aus dem Monatsende der Planung)', einheit: '%', quellen: ['app:covenantWert'] },

    // Risikoinventar
    { id: 'F-RI-EW', bereich: 'Risikoinventar', name: 'Erwartungswert eines Risikos', formel: 'Schaden × Faktor der Wahrscheinlichkeitsklasse (letzte Bewertung)', einheit: 'Währung', quellen: ['app:erwartung', 'db:w_faktor'] },

    // Kennzahlen: Potenziale und Basis
    { id: 'F-KZ-BASIS', bereich: 'Kennzahlen', name: 'Betrachtungszeitraum', formel: 'Summen über 1, 3 oder 12 Monate bis zum gewählten Monat; Tage = 30,4 × Monate; Jahreswerte = Wert × 12 / Monate', einheit: '', quellen: ['app:kennzahlen'] },
    { id: 'F-KZ-POT-ERG', bereich: 'Kennzahlen', name: 'Ergebnispotenzial', formel: '(Branchenwert − Ist) × Richtung / 100 × Gesamtleistung als Jahreswert; nur wenn der Mandant ungünstiger liegt', einheit: 'Währung', quellen: ['app:kennzahlen'] },
    { id: 'F-KZ-POT-DSO', bereich: 'Kennzahlen', name: 'Liquiditätspotenzial Forderungen', formel: 'max(0, Debitorenlaufzeit − Branchenwert) / Tage × Umsatz brutto', einheit: 'Währung', quellen: ['app:kennzahlen'] },
    { id: 'F-KZ-POT-DIO', bereich: 'Kennzahlen', name: 'Liquiditätspotenzial Vorräte', formel: 'max(0, Lagerdauer − Branchenwert) / Tage × Materialaufwand', einheit: 'Währung', quellen: ['app:kennzahlen'] },

    // Budgets
    { id: 'F-BU-PLAN', bereich: 'Budgets', name: 'Plan je Monat', formel: 'Summe der KOST-Zeilen der Grundlage je Kostenart und Monat (Budget = Plan); eine Budgetänderung verteilt den neuen Jahreswert im Verhältnis der bisherigen Monate', einheit: 'Währung', quellen: ['app:zelle', 'app:bPlan'] },
    { id: 'F-PL-VERTEIL', bereich: 'Planung', name: 'Verteilen auf Monate oder Konten', formel: 'Betrag × Gewicht / Summe der Gewichte, centgenau, Rest auf die letzte Stelle; Gewichte: gleichmäßig, Saisonkurve des Pakets, bisherige Monatswerte bzw. bisherige Kontowerte', einheit: 'Währung', quellen: ['app:verteile', 'app:pAendere'] },
    { id: 'F-PL-AFA', bereich: 'Planung', name: 'Abschreibung je Monat', formel: 'Bestand laut Anlagenspiegel + Summe je Zugang: Zugang / (Nutzungsdauer in Jahren × 12), linear ab dem Zugangsmonat; Anlagekonten 0100–0199 (immateriell) auf 6200, sonst 6220', einheit: 'Währung', quellen: ['app:iAfa', 'app:teilRechnen', 'db:plan_abschreibung'] },
    { id: 'F-PL-ZINS', bereich: 'Planung', name: 'Zinsen je Monat', formel: 'je Darlehen: Restschuld nach Auszahlung des Monats × Zinssatz / 12, centgenau; + sonstige Zinsen (Kontokorrent u. a.) laut Finanzierungsplan', einheit: 'Währung', quellen: ['app:dPlan', 'db:plan_darlehen_monate'] },
    { id: 'F-PL-TILG', bereich: 'Planung', name: 'Tilgung je Monat', formel: 'Ratendarlehen: Tilgung je Monat (höchstens Restschuld) · Annuität: Rate − Zinsen · endfällig: Restschuld im Fälligkeitsmonat; jeweils erst nach der Auszahlung und ab Tilgungsbeginn', einheit: 'Währung', quellen: ['app:dPlan', 'db:plan_darlehen_monate'] },
    { id: 'F-PL-BIL', bereich: 'Planung', name: 'Bilanz nach dem letzten Ist', formel: 'Anlagevermögen = Vormonat + Investitionen − Abschreibung laut Plan; Bankverbindlichkeiten = Vormonat + Darlehensauszahlungen − Tilgung; Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen laut Teilplan Working Capital (F-PL-WC-BESTAND)', einheit: 'Währung', quellen: ['app:teilLiq', 'app:wcRechnen'] },
    { id: 'F-PL-WC-BESTAND', bereich: 'Planung', name: 'Forderungen, Vorräte, Verbindlichkeiten am Monatsende', formel: 'Forderungen = Umsatz brutto der letzten drei Monate × Debitorenlaufzeit / 91,25 · Vorräte = Materialaufwand netto der letzten drei Monate × Lagerdauer / 91,25 · Verbindlichkeiten = Materialaufwand brutto der letzten drei Monate × Kreditorenlaufzeit / 91,25; brutto je Konto mit dessen Umsatzsteuersatz, Monate vor dem Planjahr laut Ist bzw. Prognose; centgenau', einheit: 'Währung', quellen: ['app:wcLauf', 'app:wcBrutto', 'db:plan_working_capital', 'db:plan_wc_monat'] },
    { id: 'F-PL-WC-KUNDEN', bereich: 'Planung', name: 'Einzahlungen von Kunden', formel: 'Umsatz brutto des Monats + Forderungen am Ende des Vormonats − Forderungen am Monatsende', einheit: 'Währung', quellen: ['app:wcLauf', 'db:plan_working_capital'] },
    { id: 'F-PL-WC-EINKAUF', bereich: 'Planung', name: 'Einkauf netto', formel: 'Materialaufwand + Vorräte am Monatsende − Vorräte am Ende des Vormonats − Bestandsveränderungen (fertige und unfertige Erzeugnisse laut Ergebnisplan)', einheit: 'Währung', quellen: ['app:wcLauf', 'db:plan_working_capital'] },
    { id: 'F-PL-WC-LIEF', bereich: 'Planung', name: 'Auszahlungen an Lieferanten', formel: 'Materialaufwand brutto + (Einkauf − Materialaufwand) × brutto/netto des Materialaufwands der drei Monate + Verbindlichkeiten am Ende des Vormonats − Verbindlichkeiten am Monatsende', einheit: 'Währung', quellen: ['app:wcLauf', 'db:plan_working_capital'] },
    { id: 'F-PL-PERS-BRUTTO', bereich: 'Planung', name: 'Brutto je Stelle und Monat', formel: 'Köpfe × Gehalt je Kopf + Sonderzahlung; Gehalt je Kopf = Ø-Gehalt × (1 + Tariferhöhung) ab dem Tarifmonat; Sonderzahlung = laufendes Brutto × Weihnachts- bzw. Urlaubsgeld in % im jeweiligen Monat; je Schritt auf Cent gerundet', einheit: 'Währung', quellen: ['app:persStelleW', 'db:plan_personal_monate'] },
    { id: 'F-PL-PERS-NK', bereich: 'Planung', name: 'Arbeitgeber-Nebenkosten', formel: 'je KOST1: Brutto × Satz der Arbeitgeber-Nebenkosten; davon Berufsgenossenschaft = × Anteil laut SuSa der letzten zwölf Monate (6130 / (6110 + 6130)), Sozialversicherung und Umlagen = Rest', einheit: 'Währung', quellen: ['app:persWerte', 'app:persSusa', 'db:plan_personal_monate', 'db:personal_bg_anteil'] },
    { id: 'F-PL-PERS-LIQ', bereich: 'Planung', name: 'Zahlungen aus dem Teilplan Personal', formel: 'Nettolöhne = Brutto − Sozialversicherung Arbeitnehmer − Lohnsteuer (im Monat); Sozialabgaben und Lohnsteuer = Arbeitnehmeranteil + Arbeitgeber-Nebenkosten des Monats + Lohnsteuer des Vormonats; Januar: Lohnsteuer Dezember aus der Grundlage des Vorjahres, sonst Löhne und Gehälter Dezember laut SuSa bzw. Plan × Lohnsteuersatz', einheit: 'Währung', quellen: ['app:persLiq', 'app:persSozial', 'app:persDezLst', 'db:plan_personal_liquiditaet'] },
    { id: 'F-BWA-QUOTE', bereich: 'BWA', name: 'Quote in der BWA des Pakets', formel: 'Quote = Zähler / Nenner × 100; über mehrere Monate Summe der Zähler / Summe der Nenner, nie Summe der Monatsquoten; Abweichung in Prozentpunkten', einheit: '%', quellen: ['app:wertSpanne', 'app:pBwaJahr'] },
    { id: 'F-PL-LEIST-UMS', bereich: 'Planung', name: 'Umsatz je Leistung und Erlöskonto', formel: 'Umsatz = Menge × Preis je Einheit × (1 + Verkaufspreisänderung ab dem Monat), Preis auf vier Nachkommastellen, Umsatz auf Cent; je Erlöskonto Umsatz × Anteil / Summe der Anteile, centgenau, Rest auf das letzte Konto', einheit: 'Währung', quellen: ['app:leistWerte', 'db:plan_leistung_monate'] },
    { id: 'F-PL-LEIST-MAT', bereich: 'Planung', name: 'Material je Leistung und Konto', formel: 'je Einheit: Menge × Betrag je Einheit × (1 + Materialpreisänderung ab dem Monat); in % vom Umsatz: Umsatz der Leistung × Quote / 100; je Schritt auf Cent gerundet', einheit: 'Währung', quellen: ['app:leistWerte', 'db:plan_leistung_monate'] },
    { id: 'F-PL-LEIST-KOST', bereich: 'Planung', name: 'Konto aus dem Teilplan Leistung und Mengen', formel: 'Konto = Summe der Leistungen + Anpassung; „ohne KOST“ = Summe der Leistungen − KOST-Zeilen (Budgets) des Kontos, je Monat', einheit: 'Währung', quellen: ['app:leistRechnen', 'db:teilplan_uebernehmen'] },
    { id: 'F-PL-LEIST-REIHE', bereich: 'Planung', name: 'Datenreihe im Plan', formel: 'Eingabe je Monat (und Dimensionswert); abgeleitet: Quelle (je Dimensionswert, sonst Summe × Anteil) × Faktor; aus BWA-Zeile oder Konten: Planwert × Anteil × Faktor, ohne Faktor centgenau mit Rest auf den letzten Dimensionswert; Summe = Summe der Dimensionswerte; Rundung wie in den Betriebsdaten', einheit: 'Einheit der Datenreihe', quellen: ['app:leistReihen'] },
    { id: 'F-PL-KZ-PLAN', bereich: 'Planung', name: 'Branchenkennzahl auf einem Plan', formel: 'Formel der Kennzahl mit Jahreswerten des Plans: Datenreihen als Summe der Monate (Bestände als Durchschnitt), BWA-Zeilen und Konten als Summe, MONATE = 12, TAGE = 12 × 30,4; fester Planwert des Pakets geht vor', einheit: 'Einheit der Kennzahl', quellen: ['app:leistKz'] },
    { id: 'F-PL-HR', bereich: 'Planung', name: 'Ausgangswert aus Hochrechnung', formel: 'je Konto und Monat: Ist aus der SuSa, sonst Grundlage des Basisjahres; × (1 + Veränderung Erlöse in %) bzw. × (1 + Veränderung Kosten in %)', einheit: 'Währung', quellen: ['app:planAnlegen'] },
    { id: 'F-BU-AUS', bereich: 'Budgets', name: 'Ausgegeben', formel: 'Summe der Buchungen auf Konten mit Kostenart; mit KOST2 beim Budget der KOST2 (Projekt, Warengruppe, Baustelle), sonst mit KOST1 bei der Kostenstelle (nur Ziffern verglichen)', einheit: 'Währung', quellen: ['app:zelle', 'db:budget_stand', 'db:obligo_budget'] },
    { id: 'F-BU-ZU', bereich: 'Budgets', name: 'Zugesagt (Obligo)', formel: 'offene Bestellungen (Rest nach Rechnung) + freigegebene Anfragen (Anteil des Jahres, Rest nach Rechnung) + importierte Rechnungen und Bestellungen, die noch nicht in der SuSa stehen. Bestellungen und Freigaben zählen im Monat nach dem Bankstand, höchstens im Dezember des Budgetjahres; Anteil des Jahres = Monate der Verteilung im Budgetjahr / Monate der Verteilung', einheit: 'Währung', quellen: ['app:zelle', 'db:budget_stand'] },
    { id: 'F-BU-FREI', bereich: 'Budgets', name: 'Verfügbar', formel: 'Jahresbudget − ausgegeben − zugesagt', einheit: 'Währung', hinweis: 'Handel: Das Budget einer Warengruppe ist das Einkaufslimit (Planwareneinsatz); verfügbar = freies Limit nach Wareneingang und offenen Bestellungen.', quellen: ['app:zelle'] },
    { id: 'F-BU-HR', bereich: 'Budgets', name: 'Hochrechnung', formel: 'ausgegeben + Obligo der vergangenen Monate + für jeden künftigen Monat der größere Wert aus Plan und Obligo', einheit: 'Währung', quellen: ['app:zelle'] },
    { id: 'F-BU-WIRK', bereich: 'Budgets', name: 'Wirkung einer Anfrage', formel: 'verfügbar nachher = verfügbar − Betrag × Anteil des Jahres; Hochrechnung nachher = Hochrechnung + Betrag, soweit er den Plan des Monats, in dem Zusagen zählen, abzüglich Obligo übersteigt (Monat nach dem Bankstand, höchstens Dezember des Budgetjahres)', einheit: 'Währung, %', quellen: ['app:wirkung'] },

    // Obligo
    { id: 'F-OB-FAELL', bereich: 'Obligo', name: 'Fälligkeit', formel: 'Fälligkeitsdatum laut Beleg; sonst Liefer- bzw. Belegdatum + Zahlungsziel (Vorgabe 30 Tage)', einheit: 'Datum', quellen: ['app:oblPosten'] },
    { id: 'F-OB-BRUTTO', bereich: 'Obligo', name: 'Brutto', formel: 'netto × (1 + Umsatzsteuersatz; Vorgabe 19 %)', einheit: 'Währung', quellen: ['app:oblPosten'] },
    { id: 'F-OB-ZAEHLT', bereich: 'Obligo', name: 'Zählt im Obligo', formel: 'nicht im Ist (gebucht und Periode bis zum letzten SuSa-Monat, oder als gebucht geklärt), nicht doppelt aus ERP und Candis, einem Budget zugeordnet; Bestellungen zählen nur mit dem Rest, den keine Rechnung belegt', einheit: '', quellen: ['app:oblPosten', 'app:zelle', 'db:budget_stand'] }
  ],

  // -------------------------------------------------------------------------------------------------------------
  // Annahmen: feste Werte im Code, die Ergebnisse beeinflussen
  // -------------------------------------------------------------------------------------------------------------
  annahmen: [
    { id: 'A-03', wert: '91,25 Tage · 30,4 Tage · 4,33 Wochen', bedeutung: 'Tage je Quartal, Tage je Monat, Wochen je Monat.', wirkt: 'Laufzeiten, Reichweiten', quellen: ['app:dsoW', 'app:kennzahlen', 'app:fruehwarnung'] },
    { id: 'A-05', wert: '50 / 150 / 400 / 1.000 T × Größenfaktor', bedeutung: 'Grenzen der Schadensklassen im Risikoinventar.', wirkt: 'Risikomatrix', quellen: ['app:sKlassen'] },
    { id: 'A-06', wert: '3 % · 12,5 % · 35 % · 65 % · 90 %', bedeutung: 'Rechenwerte der Wahrscheinlichkeitsklassen 1 bis 5.', wirkt: 'Erwartungswert eines Risikos', quellen: ['app:W_KL', 'db:w_faktor'] },
    { id: 'A-07', wert: '−10 %, eine Woche später', bedeutung: 'Stressfall der 13-Wochen-Sicht für Kundenzahlungen.', wirkt: 'Stress 13 Wochen', quellen: ['app:vorschau13'] },
    { id: 'A-08', wert: '0,9 · 0,6', bedeutung: 'Anteil, zu dem Lieferantenzahlungen einem Umsatzrückgang (0,9) bzw. dem Ausfall des größten Kunden (0,6) folgen.', wirkt: 'Stresstest 24 Monate', quellen: ['app:stresstest'] },
    { id: 'A-09', wert: '30 Tage · 19 %', bedeutung: 'Zahlungsziel und Umsatzsteuersatz, wenn ein Obligo-Beleg keine Angabe enthält.', wirkt: 'Fälligkeit und Bruttobetrag im Obligo, Liquiditätsplanung', quellen: ['app:oblPosten'] },
    { id: 'A-11', wert: '10 % Abstand · 4 Quartale', bedeutung: 'Kreditauflage gilt als knapp bei weniger als 10 % Abstand zur Grenze oder Verletzung in den nächsten vier Quartalsenden.', wirkt: 'Kreditauflagen', quellen: ['app:covenants', 'db:covenant_status'] },
    { id: 'A-12', wert: '2 % · 8 %', bedeutung: 'Grenzen der Kennzahlen-Ampel gegen Plan (beobachten, handeln).', wirkt: 'Kennzahlen, Cockpit, Auswertung je Dimension', quellen: ['app:bewerte'] },
    { id: 'A-13', wert: '15 % · 5 % · 0,5 Pp', bedeutung: 'Grenzen der Plausibilitätsprüfung der Planung.', wirkt: 'Hockey-Stick-Prüfung', quellen: ['app:hockey'] },
    { id: 'A-14', wert: '19 % · 7 % · 0 %', bedeutung: 'Feste Sätze der DATEV-Automatikkonten (SKR04 und SKR03) für Erlöse 19 % und 7 %, Erlösschmälerungen, steuerfreie Ausfuhr und innergemeinschaftliche Lieferung, § 13b sowie Wareneingang 19 %, 7 % und innergemeinschaftlichen Erwerb.', wirkt: 'Umsatz und Material brutto (KZ-UST), solange beim Mandanten nichts festgelegt ist', hinweis: 'Konten ohne festen Satz im Kontenrahmen legt der Mandant fest.', quellen: ['app:UST_KR', 'db:steuersatz_kontenrahmen'] },
    { id: 'A-16', wert: 'voller Monat', bedeutung: 'Zinsen eines Darlehens zählen ab dem Monat der Auszahlung voll; Tilgung frühestens im Folgemonat.', wirkt: 'Zinsen, Tilgung, Liquidität', quellen: ['app:dPlan', 'db:plan_darlehen_monate'] },
    { id: 'A-17', wert: 'netto', bedeutung: 'Investitionen fließen netto in die Liquiditätsplanung; die Vorsteuer wird nicht gesondert gerechnet. Verkaufserlöse aus Abgängen mindern die Abschreibung im Prototyp nicht.', wirkt: 'Liquidität, Anlagevermögen', quellen: ['app:teilLiq'] },
    { id: 'A-18', wert: '10 · 5 · 3 Jahre', bedeutung: 'Nutzungsdauer der Musterzugänge: Großinvestitionen 10, laufende Ersatzinvestitionen 5, Software 3 Jahre (je Zugang änderbar).', wirkt: 'Abschreibung der Musterpläne', quellen: ['app:teilEinrichten'] },
    { id: 'A-19', wert: 'letzter Ist-Monat', bedeutung: 'Startwerte der Laufzeiten, wenn ein Plan sie nicht aus einer Grundlage übernimmt (Musterpläne, Pläne ohne Grundlage): je Monat die Laufzeit laut Ist; Monate nach dem letzten SuSa-Monat übernehmen dessen Laufzeit. Eine Nachkommastelle, je Monat änderbar.', wirkt: 'Teilplan Working Capital, Liquidität und Bilanz der Musterpläne', quellen: ['app:wcStart', 'app:wcFortschreiben'] },
    { id: 'A-20', wert: 'SuSa Vor-Vormonat · Bank Vormonat', bedeutung: 'Die Musterdaten laufen mit dem Kalender mit (geschrieben zum Stand Dezember 2026): SuSa bis zum Vor-Vormonat, Bankumsätze und offene Posten bis zum Ende des Vormonats (Stichtag von Finanzstatus und 13-Wochen-Sicht). Datumsangaben und Monate verschieben sich je Monat um einen Monat, Quartale um ganze Quartale, Planjahre und Jahreszahlen folgen dem Jahr des letzten SuSa-Monats. Neuer Datenstand: Änderungen an Mustermandanten im Browser verfallen.', wirkt: 'nur Mustermandanten (alle Ansichten, Planjahre, Stichtage); echte Mandanten haben ihren eigenen Datenstand', quellen: ['claude:Mustermandanten für Präsentationen'] },
    { id: 'A-21', wert: 'Stellen des Pakets · Saisonverlauf', bedeutung: 'Musterpläne: Stellen des Branchenpakets, Köpfe je Monat im Saisonverlauf der Musterdaten (eine Nachkommastelle), Ø-Gehalt je Konto so bemessen, dass das Jahresbrutto dem Plan entspricht; im Folgejahr Tariferhöhung 3 % ab April. Sätze der Mustermandanten: Nebenkosten aus ihrer SuSa, Abzüge 20 % (Sozialversicherung Arbeitnehmer) und 17 % (Lohnsteuer).', wirkt: 'nur Mustermandanten', quellen: ['app:persMuster', 'app:persVerlauf'] },
    { id: 'A-22', wert: 'im Monat · Lohnsteuer im Folgemonat', bedeutung: 'Arbeitgeber-Nebenkosten fließen im Monat ab, auch die Berufsgenossenschaft (tatsächlich meist ein Jahresbeitrag); die Lohnsteuer bis zum 10. des Folgemonats. Bis dahin steht sie in den sonstigen Verbindlichkeiten der Bilanz.', wirkt: 'Liquidität und Bilanz aus dem Teilplan Personal', quellen: ['app:persLiq', 'db:plan_personal_liquiditaet'] },
    { id: 'A-23', wert: 'Leistungen des Pakets · Preise auf den Plan abgestimmt', bedeutung: 'Musterpläne Leistung und Mengen: Leistungen des Branchenpakets mit Anteil am Umsatz; Menge aus einer Datenreihe (z. B. Gutmenge je Fertigungsbereich) oder aus dem Umsatzverlauf; Preis = Umsatz der Leistung / Jahresmenge; Erlöskonten im Verhältnis laut Plan; Material je Konto = Jahreswert laut Plan, verteilt nach Gewicht × Umsatz der Leistung. Energie und Erlösschmälerungen bleiben Zeilen des Ergebnisplans.', wirkt: 'Musterpläne und Einrichtung mit Leistungen des Pakets', quellen: ['app:leistAusPaket', 'app:leistReihenNeu'] },
    { id: 'A-15', wert: '6 Monate · ab 2 Fällen', bedeutung: 'Betrachtungszeitraum (gleitend) und Wiederholung bei Rückständen gegenüber Finanzamt, SV und Löhnen.', wirkt: 'Frühwarnung Rückstände, Segment', hinweis: 'Offene Rückstände zählen unabhängig vom Alter.', quellen: ['app:rueckstaende', 'db:rueckstand_ampel'] }
  ]
};
