/* Delta · Musterbudgets je Mandant (Budgets, Bestellungen, Anfragen, Lieferanten, Obligo, Anlagen). Alle Daten fiktiv.
   Die Kostenarten mit ihren Konten kommen aus dem Branchenpaket (pakete.js, budget.ka), die Bezeichnungen von KOST1 und KOST2
   ebenfalls (budget.kst, budget.proj). Mandanten ohne Eintrag hier haben kein Budgetmodul.
   budgets: id = k + KOST1 (Kostenstelle) bzw. p + Ziffern von KOST2; owner = Benutzer-ID; sub = Jahresbudget je Kostenart;
            w = Verteilung über die Monate (sonst gleichmäßig); f = Ist im Verhältnis zum Plan (Musterverlauf); kost1 = Kostenstelle der KOST2-Buchungen
   bestell: offene Bestellungen aus dem ERP [Nr, Budget, Kostenart, Lieferant, Text, Betrag netto]
   anfragen: Anfragen mit Freigabeschritten · lief: Lieferanten je Kostenart für die Musterbuchungen · obligo: Obligo-Import
   anlagen: Musterangebote zu Anfragen (PDF wird erzeugt; ust 0 für § 13b) */
(function () {
  'use strict';
  window.DELTA_BUDGETS = {
    mm: {
      quelle: 'Candis-Export (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 10000, ueber: 'gf', eskal: 3, angebot: 10000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Dreherei', owner: 'u5', sub: { mat: 620000, fremd: 85000, inst: 96000, energie: 74000, sonst: 18000 }, f: 0.82 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Schweißerei', owner: 'u5', sub: { mat: 540000, fremd: 120000, inst: 58000, energie: 61000, sonst: 22000 }, f: 0.91 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Montage und Oberfläche', owner: 'u5', sub: { mat: 210000, fremd: 165000, inst: 24000, energie: 28000 }, f: 0.83 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Instandhaltung und Technik', owner: 'u5', sub: { inst: 145000, fremd: 38000, energie: 12000, sonst: 9000 }, f: 1.09 },
        { id: 'k500', art: 'kst', code: 'KST 500', name: 'Vertrieb', owner: 'u3', sub: { reise: 48000, mark: 36000, it: 8000, sonst: 14000 }, f: 0.81 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u4', sub: { it: 42000, fremd: 31000, reise: 6000, sonst: 56000 }, f: 0.86 },
        { id: 'p2602', art: 'proj', code: 'P-2602', name: 'Laserschneidanlage (Investition)', owner: 'u5', sub: { invest: 480000, fremd: 25000 }, w: [0, 0, 0, 0, 0, 0.33, 0, 0, 0.3, 0, 0, 0.25], f: 1, kost1: '100' },
        { id: 'p2604', art: 'proj', code: 'P-2604', name: 'Messe EuroBLECH Hannover', owner: 'u3', sub: { mark: 64000, reise: 12000 }, w: [0, 0, 0.25, 0, 0, 0, 0.15, 0, 0.28, 0.32, 0, 0], f: 1.04, kost1: '500' },
        { id: 'p2608', art: 'proj', code: 'P-2608', name: 'ERP-Einführung', owner: 'u4', sub: { it: 95000, fremd: 70000 }, w: [0, 0, 0, 0.08, 0.08, 0.08, 0.08, 0.08, 0.1, 0.1, 0.1, 0.3], f: 0.85, kost1: '600' },
        { id: 'p2611', art: 'proj', code: 'P-2611', name: 'Großauftrag Nordic Crane', owner: 'u3', sub: { mat: 310000, fremd: 95000, reise: 9000 }, w: [0, 0, 0, 0, 0, 0.12, 0.16, 0.18, 0.2, 0.2, 0.08, 0.06], f: 0.84, kost1: '200' }
      ],
      bestell: [
        ['B-26-1187', 'k100', 'mat', 'Stahlhandel Westfalen GmbH', 'Rundstahl 42CrMo4, 18 t', 38600],
        ['B-26-1191', 'k100', 'inst', 'Werkzeugbau Kessler', 'Werkzeughalter und Wendeplatten', 12400],
        ['B-26-1176', 'k200', 'mat', 'Blechcenter Ruhr GmbH', 'Bleche S355, 24 t', 41200],
        ['B-26-1180', 'k200', 'fremd', 'Verzinkerei Lennetal GmbH', 'Feuerverzinken Kranbahnträger', 18900],
        ['B-26-1194', 'k200', 'mat', 'Schweißtechnik Bode GmbH', 'Schweißdraht und Mischgas', 9800],
        ['B-26-1183', 'k300', 'fremd', 'Pulverbeschichtung Sauer KG', 'Pulverbeschichtung Geländersysteme', 21500],
        ['B-26-1168', 'k400', 'inst', 'Werkzeugbau Kessler', 'Generalüberholung Drehmaschine', 28500],
        ['B-26-1199', 'k500', 'mark', 'Druckerei Lennetal', 'Imagebroschüre, 2.000 Stück', 6800],
        ['B-26-1201', 'k600', 'it', 'IT-Service Olpe', 'Microsoft-365-Lizenzen Verlängerung', 7900],
        ['B-26-1102', 'p2602', 'invest', 'Lasertechnik Bergmann GmbH', 'Schlussrate Laserschneidanlage', 120000],
        ['B-26-1190', 'p2608', 'it', 'Softwarehaus Sieger GmbH', 'ERP-Lizenzen Jahresgebühr', 19000],
        ['B-26-1185', 'p2611', 'mat', 'Stahlhandel Westfalen GmbH', 'Profile HEB 300 für Kranbahn', 52000]
      ],
      anfragen: [
        { id: 'A-0101', status: 'freigegeben', budget: 'k100', ka: 'mat', text: 'Sonderwerkstoff 1.4404 für Auftrag Kowalski', lieferant: 'Stahlhandel Westfalen GmbH', betrag: 8700, vert: '1', von: 'Jan Becker (Schichtleitung Dreherei)', am: '24.11.2026 09:12', schritte: [{ wer: 'u5', am: '24.11.2026 13:40', ok: true }] },
        { id: 'A-0102', status: 'abgelehnt', budget: 'k500', ka: 'reise', text: 'Messebesuch Blechexpo Stuttgart, 2 Personen', lieferant: 'Reisebüro Kirchhundem', betrag: 2100, vert: '1', von: 'Ina Wolf (Vertrieb Innendienst)', am: '25.11.2026 11:05', schritte: [{ wer: 'u3', am: '26.11.2026 08:20', ok: false, grund: 'Kein Besuch 2026, Budget für EuroBLECH genutzt.' }] },
        { id: 'A-0103', status: 'offen', budget: 'k400', ka: 'inst', text: 'Ersatzspindel Bearbeitungszentrum', lieferant: 'Werkzeugbau Kessler', betrag: 22400, vert: '1', von: 'Dirk Hanses (Instandhaltung)', am: '27.11.2026 07:45', schritte: [{ wer: 'u5', am: '28.11.2026 06:58', ok: true }] },
        { id: 'A-0104', status: 'offen', budget: 'k200', ka: 'inst', text: 'Schweißgerät MIG/MAG 500 A mit Drahtvorschub', lieferant: 'Schweißtechnik Bode GmbH', betrag: 14800, vert: '1', von: 'Jan Becker (Schichtleitung Schweißerei)', am: '01.12.2026 10:30', schritte: [] },
        { id: 'A-0105', status: 'offen', budget: 'k500', ka: 'mark', text: 'Anzeige Fachzeitschrift Stahlbau, 2 Ausgaben', lieferant: 'Fachverlag Stahlbau', betrag: 3900, vert: '1', von: 'Ina Wolf (Vertrieb Innendienst)', am: '02.12.2026 14:12', schritte: [] },
        { id: 'A-0106', status: 'offen', budget: 'k600', ka: 'it', text: 'Notebooks für zwei Auszubildende', lieferant: 'IT-Service Olpe', betrag: 2600, vert: '1', von: 'Kai Lorenz (IT-Betreuung)', am: '02.12.2026 16:40', schritte: [] }
      ],
      lief: {
        mat: [['Stahlhandel Westfalen GmbH', 'Rundstahl und Profile'], ['Blechcenter Ruhr GmbH', 'Bleche S355'], ['Schrauben Lange KG', 'Normteile'], ['Schweißtechnik Bode GmbH', 'Schweißdraht und Mischgas']],
        fremd: [['Verzinkerei Lennetal GmbH', 'Feuerverzinken'], ['Pulverbeschichtung Sauer KG', 'Pulverbeschichtung'], ['Laserzuschnitt Hoppe GmbH', 'Laserzuschnitt']],
        inst: [['Hydraulik Service Peters', 'Wartung Hydraulik'], ['Elektro Schmelzer GmbH', 'Elektroinstandsetzung'], ['Werkzeugbau Kessler', 'Werkzeuge und Wendeplatten'], ['Kran-Service Arndt', 'Prüfung Krananlage']],
        energie: [['Stadtwerke Lennestadt', 'Strom, Abschlag'], ['Gasversorgung Südwestfalen', 'Erdgas, Abschlag']],
        it: [['IT-Service Olpe', 'IT-Betreuung'], ['Softwarehaus Sieger GmbH', 'Softwarepflege'], ['Telekom Deutschland', 'Telefon und Internet']],
        reise: [['Reisekostenabrechnung', 'Reisekosten Mitarbeiter'], ['DB Fernverkehr AG', 'Bahnfahrten'], ['Hotel Lindenhof Hannover', 'Übernachtungen']],
        mark: [['Druckerei Linnepe', 'Drucksachen'], ['Deutsche Messe AG', 'Standmiete und Nebenkosten'], ['Agentur Brinkmann', 'Anzeigen und Gestaltung']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Arbeitsschutz Becker GmbH', 'Arbeitsschutzkleidung'], ['Versicherungskammer', 'Versicherungsbeiträge']],
        invest: [['Lasertechnik Bergmann GmbH', 'Laserschneidanlage, Abschlagsrechnung']]
      },
      obligo: [
        { kst: '200', ka: 'mat', lieferant: 'Blechcenter Ruhr GmbH', art: 'Rechnung', nr: 'RE-BR-77120', bezug: 'B-26-1176', datum: '2026-11-24', faellig: '2026-12-24', netto: 41200, ust: 19, status: 'frei', quelle: 'Candis', text: 'Bleche S355, 24 t' },
        { kst: '200', ka: 'mat', lieferant: 'Blechcenter Ruhr GmbH', art: 'Gutschrift', nr: 'GS-BR-1207', datum: '2026-11-29', faellig: '2026-12-24', netto: -1850, ust: 19, status: 'frei', quelle: 'Candis', text: 'Gutschrift Mindermenge' },
        { kst: '100', ka: 'mat', lieferant: 'Stahlhandel Westfalen GmbH', art: 'Rechnung', nr: 'RE-SW-26-9102', bezug: 'B-26-1187', datum: '2026-11-19', faellig: '2026-12-19', netto: 19300, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Candis', text: 'Rundstahl 42CrMo4, Teillieferung 9 t' },
        { kst: '100', ka: 'mat', lieferant: 'Stahlhandel Westfalen GmbH', art: 'Rechnung', nr: 'RE-SW-26-9188', bezug: 'A-0101', datum: '2026-11-30', faellig: '2026-12-30', netto: 8700, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Sonderwerkstoff 1.4404' },
        { kst: '100', ka: 'inst', lieferant: 'Werkzeugbau Kessler', art: 'Bestellung', nr: 'BE-C-0412', datum: '2026-11-23', liefer: '2026-12-10', ziel: 30, netto: 5600, ust: 19, status: 'bestellt', quelle: 'Candis', text: 'Spannmittel Drehzentrum' },
        { kst: '200', ka: 'fremd', lieferant: 'Verzinkerei Lennetal GmbH', art: 'Rechnung', nr: 'RE-26-3318', bezug: 'B-26-1180', datum: '2026-11-13', faellig: '2026-12-13', netto: 12650, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Candis', text: 'Feuerverzinken, erste Charge' },
        { kst: '200', ka: 'mat', lieferant: 'Schweißtechnik Bode GmbH', art: 'Rechnung', nr: 'RE-559201', datum: '2026-11-20', faellig: '2026-12-04', netto: 4920, ust: 19, status: 'frei', quelle: 'Candis', text: 'Mischgas November' },
        { kst: '300', ka: 'mat', lieferant: 'Schrauben Lange KG', art: 'Rechnung', nr: 'RE-88210', datum: '2026-11-27', faellig: '2026-12-11', netto: 6840, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Normteile Montage' },
        { kst: '300', ka: 'fremd', lieferant: 'Pulverbeschichtung Sauer KG', art: 'Rechnung', nr: 'RE-PS-1093', bezug: 'B-26-1183', datum: '2026-10-21', faellig: '2026-11-20', netto: 9800, ust: 19, status: 'bezahlt', periode: '2026-10', quelle: 'Candis', text: 'Pulverbeschichtung, Teil 1' },
        { kst: '400', ka: 'inst', lieferant: 'Werkzeugbau Kessler', art: 'Rechnung', nr: 'RE-4471', bezug: 'B-26-1168', datum: '2026-10-29', faellig: '2026-11-28', netto: 28500, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Generalüberholung Drehmaschine' },
        { kst: '400', ka: 'inst', lieferant: 'Hydraulik Service Peters', art: 'Rechnung', nr: 'RE-H-2044', datum: '2026-10-27', faellig: '2026-11-26', netto: 7380, ust: 19, status: 'frei', quelle: 'Candis', text: 'Hydraulikaggregat Presse 2' },
        { kst: '500', ka: 'mark', lieferant: 'Druckerei Lennetal', art: 'Rechnung', nr: 'RE-30311', bezug: 'B-26-1199', datum: '2026-11-18', faellig: '2026-12-02', netto: 6800, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Candis', text: 'Imagebroschüre' },
        { kst: '600', ka: 'it', lieferant: 'IT-Service Olpe', art: 'Rechnung', nr: 'RE-6610', datum: '2026-11-28', faellig: '2026-12-12', netto: 2480, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Wartung Server' },
        { kst: '600', ka: 'fremd', lieferant: 'Steuerberatung Klein und Partner', art: 'Rechnung', nr: 'RE-2026-114', datum: '2026-11-26', faellig: '2026-12-10', netto: 3900, ust: 19, status: 'frei', quelle: 'Candis', text: 'Lohnbuchhaltung November' },
        { kst: '600', ka: 'sonst', lieferant: 'Bürobedarf Schmitt', art: 'Rechnung', nr: 'RE-30877', datum: '2026-12-01', faellig: '2026-12-15', netto: 640, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Büromaterial' },
        { proj: 'P-2611', kst: '200', ka: 'mat', lieferant: 'Stahlhandel Westfalen GmbH', art: 'Rechnung', nr: 'RE-SW-26-9140', bezug: 'B-26-1185', datum: '2026-11-25', faellig: '2026-12-25', netto: 26000, ust: 19, status: 'frei', quelle: 'Candis', text: 'Profile HEB 300, Teillieferung' }
      ],
      anlagen: [
        { anfrage: 'A-0103', id: 'M-A0103-1', name: 'Angebot AN-26-0418 Werkzeugbau Kessler.pdf', art: 'angebot', von: 'Dirk Hanses (Instandhaltung)', am: '27.11.2026 07:44', firma: 'Werkzeugbau Kessler', nr: 'AN-26-0418', ort: 'Kirchhundem, 26.11.2026', an: 'Musterfirma Metallbau GmbH, Instandhaltung', pos: [['Motorspindel komplett, Austauschteil', 18900], ['Ein- und Ausbau, Inbetriebnahme', 2600], ['Spindelvermessung mit Protokoll', 900]], lieferung: 'Lieferzeit: 3 Wochen nach Auftrag · Zahlungsziel 30 Tage netto' },
        { anfrage: 'A-0104', id: 'M-A0104-1', name: 'Angebot 2026-1187 Schweißtechnik Bode.pdf', art: 'angebot', von: 'Jan Becker (Schichtleitung Schweißerei)', am: '01.12.2026 10:28', firma: 'Schweißtechnik Bode GmbH', nr: '2026-1187', ort: 'Arnsberg, 30.11.2026', an: 'Musterfirma Metallbau GmbH, Schweißerei', pos: [['MIG/MAG-Schweißgerät 500 A, wassergekühlt', 12950], ['Drahtvorschubkoffer mit 10 m Schlauchpaket', 1450], ['Einweisung vor Ort, 4 Stunden', 400]], lieferung: 'Lieferzeit: ab Lager, 5 Werktage · Zahlungsziel 14 Tage netto' }
      ]
    },

    // ---------------------------------------------------------------------------------------------------
    // Weiterverarbeitung: Muster Profiltechnik GmbH (Aluminiumprofile, Stahlrohre; Kunden aus Fenster- und Fassadenbau)
    // ---------------------------------------------------------------------------------------------------
    mp: {
      quelle: 'Candis-Export (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 10000, ueber: 'gf', eskal: 3, angebot: 10000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Zuschnitt und Sägen', owner: 'u10', sub: { inst: 32000, energie: 38000, sonst: 9000 }, f: 0.92 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'CNC-Bearbeitung', owner: 'u10', sub: { inst: 41000, energie: 52000, fremd: 60000, sonst: 8000 }, f: 0.95 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Montage und Versand', owner: 'u10', sub: { fracht: 165000, inst: 6000, sonst: 14000 }, f: 1.07 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Einkauf und Arbeitsvorbereitung', owner: 'u9', sub: { vormat: 4650000, fremd: 470000, bezug: 85000 }, f: 0.97 },
        { id: 'k500', art: 'kst', code: 'KST 500', name: 'Vertrieb', owner: 'u8', sub: { mark: 22000, reise: 18000, sonst: 6000 }, f: 0.88 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u8', sub: { it: 38000, beratung: 38000, sonst: 30000 }, f: 0.9 },
        { id: 'p2603', art: 'proj', code: 'P-2603', name: 'Sägezentrum mit Restlängenlager (Investition)', owner: 'u10', sub: { invest: 380000, fremd: 18000 }, w: [0, 0, 0, 0, 0, 0, 0.3, 0, 0, 0.35, 0, 0.25], f: 1, kost1: '100' },
        { id: 'p2607', art: 'proj', code: 'P-2607', name: 'Rahmenvertrag Fensterbau Schauerte 2026', owner: 'u9', sub: { vormat: 520000, fremd: 64000 }, w: [0, 0, 0.08, 0.09, 0.09, 0.1, 0.1, 0.1, 0.11, 0.11, 0.11, 0.11], f: 1.03, kost1: '400', lief: { vormat: [['Aluminium Werke Rheinland GmbH', 'Profile Serie FS-70']], fremd: [['Eloxalwerk Iserlohn GmbH', 'Eloxieren E6/EV1 für Schauerte']] } },
        { id: 'p2610', art: 'proj', code: 'P-2610', name: 'Zertifizierung EN 1090 (Fassadenbau)', owner: 'u8', sub: { beratung: 28000, sonst: 6000 }, w: [0, 0, 0, 0.1, 0.1, 0.15, 0.15, 0.1, 0.1, 0.15, 0.15, 0], f: 0.92, kost1: '600' }
      ],
      bestell: [
        ['B-26-2214', 'k400', 'vormat', 'Aluminium Werke Rheinland GmbH', 'Strangpressprofile EN AW-6060, 14 t', 68400],
        ['B-26-2219', 'k400', 'vormat', 'Stahlrohr Handel Hagen KG', 'Präzisionsstahlrohre E235, 9 t', 21600],
        ['B-26-2221', 'k400', 'fremd', 'Eloxalwerk Iserlohn GmbH', 'Eloxieren E6/EV1, Charge Dezember', 14200],
        ['B-26-2208', 'k200', 'inst', 'Maschinenservice Kuhlmann', 'Wartung Profilbearbeitungszentrum', 9800],
        ['B-26-2225', 'k300', 'fracht', 'Spedition Lennetal Logistik', 'Teilladungen Dezember, Rahmenauftrag', 12600],
        ['B-26-2190', 'p2603', 'invest', 'Sägetechnik Brenner GmbH', 'Restlängenlager, Schlussrate', 95000],
        ['B-26-2230', 'p2607', 'vormat', 'Aluminium Werke Rheinland GmbH', 'Profile Serie FS-70 für Schauerte', 46800]
      ],
      anfragen: [
        { id: 'A-0101', status: 'freigegeben', budget: 'k200', ka: 'inst', text: 'Spannvorrichtung für Profile bis 6 m', lieferant: 'Maschinenservice Kuhlmann', betrag: 6400, vert: '1', von: 'Pascal Rinke (Schichtleitung CNC)', am: '23.11.2026 08:15', schritte: [{ wer: 'u10', am: '23.11.2026 11:02', ok: true }] },
        { id: 'A-0102', status: 'abgelehnt', budget: 'k500', ka: 'mark', text: 'Messestand Fensterbau Frontale, Gemeinschaftsstand', lieferant: 'Messebau Lohmann GmbH', betrag: 8900, vert: '1', von: 'Ute Schmelter (Vertrieb Innendienst)', am: '24.11.2026 14:30', schritte: [{ wer: 'u8', am: '25.11.2026 09:10', ok: false, grund: 'Erst nach Zusage der Teilnahme durch Schauerte und Wiese' }] },
        { id: 'A-0103', status: 'offen', budget: 'k400', ka: 'vormat', text: 'Vorziehen Aluminium-Einkauf wegen angekündigter Preiserhöhung', lieferant: 'Aluminium Werke Rheinland GmbH', betrag: 42000, vert: '3', von: 'Kerstin Hoffmann (Einkauf)', am: '30.11.2026 10:05', schritte: [] },
        { id: 'A-0104', status: 'offen', budget: 'k100', ka: 'inst', text: 'Sägeblätter und Spannbacken Doppelgehrungssäge', lieferant: 'Sägetechnik Brenner GmbH', betrag: 11600, vert: '1', von: 'Pascal Rinke (Schichtleitung Zuschnitt)', am: '01.12.2026 07:40', schritte: [{ wer: 'u10', am: '01.12.2026 15:12', ok: true }] },
        { id: 'A-0105', status: 'offen', budget: 'k600', ka: 'it', text: 'Ersatz Arbeitsplatzrechner Arbeitsvorbereitung (3 Stück)', lieferant: 'IT-Service Olpe', betrag: 3900, vert: '1', von: 'Kerstin Hoffmann (Einkauf und AV)', am: '02.12.2026 09:20', schritte: [] }
      ],
      lief: {
        vormat: [['Aluminium Werke Rheinland GmbH', 'Strangpressprofile'], ['Stahlrohr Handel Hagen KG', 'Präzisionsstahlrohre'], ['Blechcenter Ruhr GmbH', 'Aluminiumbleche']],
        fremd: [['Eloxalwerk Iserlohn GmbH', 'Eloxieren'], ['Pulverbeschichtung Sauer KG', 'Pulverbeschichtung']],
        bezug: [['Spedition Lennetal Logistik', 'Eingangsfracht'], ['Aluminium Werke Rheinland GmbH', 'Legierungszuschlag Fracht']],
        energie: [['Stadtwerke Lennestadt', 'Strom, Abschlag']],
        inst: [['Maschinenservice Kuhlmann', 'Wartung Bearbeitungszentren'], ['Sägetechnik Brenner GmbH', 'Sägeblätter und Service'], ['Elektro Schmelzer GmbH', 'Elektroinstandsetzung']],
        fracht: [['Spedition Lennetal Logistik', 'Ausgangsfracht Teilladungen'], ['Paketdienst West', 'Paketversand']],
        mark: [['Druckerei Linnepe', 'Profilkatalog'], ['Agentur Brinkmann', 'Anzeigen Fassadentechnik']],
        reise: [['Reisekostenabrechnung', 'Kundenbesuche Außendienst'], ['DB Fernverkehr AG', 'Bahnfahrten']],
        it: [['IT-Service Olpe', 'IT-Betreuung'], ['Softwarehaus Sieger GmbH', 'ERP-Pflege']],
        beratung: [['Zertifizierungsstelle Westfalen', 'Werkseigene Produktionskontrolle EN 1090'], ['Steuerberatung Klein und Partner', 'Beratung Jahresabschluss']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Arbeitsschutz Becker GmbH', 'Arbeitsschutzkleidung']],
        invest: [['Sägetechnik Brenner GmbH', 'Sägezentrum, Abschlagsrechnung']]
      },
      obligo: [
        { kst: '400', ka: 'vormat', lieferant: 'Aluminium Werke Rheinland GmbH', art: 'Rechnung', nr: 'RE-AWR-26-5521', datum: '2026-11-18', faellig: '2026-12-18', netto: 61200, ust: 19, status: 'frei', quelle: 'Candis', text: 'Strangpressprofile EN AW-6063, 12,5 t' },
        { kst: '400', ka: 'vormat', lieferant: 'Stahlrohr Handel Hagen KG', art: 'Rechnung', nr: 'RE-4471-SH', bezug: 'B-26-2219', datum: '2026-11-27', faellig: '2026-12-27', netto: 10400, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Präzisionsstahlrohre, Teillieferung' },
        { kst: '400', ka: 'fremd', lieferant: 'Eloxalwerk Iserlohn GmbH', art: 'Rechnung', nr: 'RE-26-11-208', datum: '2026-11-20', faellig: '2026-12-05', netto: 13650, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Candis', text: 'Eloxieren E6/EV1, Charge November' },
        { kst: '400', ka: 'bezug', lieferant: 'Spedition Lennetal Logistik', art: 'Rechnung', nr: 'RE-SL-9921', datum: '2026-11-25', faellig: '2026-12-09', netto: 3870, ust: 19, status: 'frei', quelle: 'Candis', text: 'Eingangsfrachten November' },
        { kst: '300', ka: 'fracht', lieferant: 'Spedition Lennetal Logistik', art: 'Rechnung', nr: 'RE-SL-9922', datum: '2026-11-25', faellig: '2026-12-09', netto: 14980, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Ausgangsfrachten November' },
        { kst: '200', ka: 'inst', lieferant: 'Maschinenservice Kuhlmann', art: 'Rechnung', nr: 'RE-K-3318', bezug: 'A-0101', datum: '2026-11-30', faellig: '2026-12-30', netto: 6400, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Spannvorrichtung für Profile' },
        { kst: '200', ka: 'energie', lieferant: 'Stadtwerke Lennestadt', art: 'Rechnung', nr: 'RE-SWL-1126', datum: '2026-11-28', faellig: '2026-12-12', netto: 4420, ust: 19, status: 'frei', quelle: 'Candis', text: 'Strom, Abschlag Dezember' },
        { kst: '100', ka: 'inst', lieferant: 'Sägetechnik Brenner GmbH', art: 'Bestellung', nr: 'BE-C-0233', datum: '2026-11-26', liefer: '2026-12-15', ziel: 30, netto: 2800, ust: 19, status: 'bestellt', quelle: 'Candis', text: 'Sägeblätter Vorrat' },
        { proj: 'P-2603', kst: '100', ka: 'invest', lieferant: 'Sägetechnik Brenner GmbH', art: 'Rechnung', nr: 'RE-SB-26-0071', bezug: 'B-26-2190', datum: '2026-11-29', faellig: '2026-12-29', netto: 47500, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Restlängenlager, erste Hälfte der Schlussrate' },
        { proj: 'P-2610', kst: '600', ka: 'beratung', lieferant: 'Zertifizierungsstelle Westfalen', art: 'Rechnung', nr: 'RE-ZW-2026-388', datum: '2026-11-24', faellig: '2026-12-08', netto: 4600, ust: 19, status: 'frei', quelle: 'Candis', text: 'Erstaudit werkseigene Produktionskontrolle' },
        { kst: '600', ka: 'sonst', lieferant: 'Bürobedarf Thiele', art: 'Rechnung', nr: 'RE-30988', datum: '2026-11-30', faellig: '2026-12-14', netto: 410, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Büromaterial' }
      ],
      anlagen: [
        { anfrage: 'A-0103', id: 'M-mp-A0103-1', name: 'Preisangebot 26-4419 Aluminium Werke Rheinland.pdf', art: 'angebot', von: 'Kerstin Hoffmann (Einkauf)', am: '30.11.2026 10:02', firma: 'Aluminium Werke Rheinland GmbH', nr: '26-4419', ort: 'Neuss, 27.11.2026', an: 'Muster Profiltechnik GmbH, Einkauf', pos: [['Strangpressprofile EN AW-6060 T66, 8 t, Abruf Dezember bis Februar', 38400], ['Legierungs- und Energiezuschlag, Stand November', 3600]], lieferung: 'Preisbindung bis 15.12.2026 · Zahlungsziel 30 Tage netto' },
        { anfrage: 'A-0104', id: 'M-mp-A0104-1', name: 'Angebot 26-1140 Sägetechnik Brenner.pdf', art: 'angebot', von: 'Pascal Rinke (Schichtleitung Zuschnitt)', am: '01.12.2026 07:38', firma: 'Sägetechnik Brenner GmbH', nr: '26-1140', ort: 'Meschede, 30.11.2026', an: 'Muster Profiltechnik GmbH, Zuschnitt', pos: [['Hartmetall-Sägeblätter 550 mm, 6 Stück', 7800], ['Spannbacken-Satz für Profilserie FS-70', 2950], ['Montage und Probeschnitt vor Ort', 850]], lieferung: 'Lieferzeit: 2 Wochen · Zahlungsziel 30 Tage netto' }
      ]
    },

    // ---------------------------------------------------------------------------------------------------
    // Handel stationär: Muster Sport und Outdoor GmbH (Filialen Olpe, Siegen, Lüdenscheid; Einkaufslimit je Warengruppe)
    // ---------------------------------------------------------------------------------------------------
    mh: {
      quelle: 'Export Warenwirtschaft und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 10000, ueber: 'gf', eskal: 3, angebot: 5000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Filiale Olpe', owner: 'u13', sub: { mark: 28000, inst: 9000, energie: 22000, sonst: 7000 }, f: 0.92 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Filiale Siegen', owner: 'u13', sub: { mark: 24000, inst: 7000, energie: 19000, sonst: 6000 }, f: 0.99 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Filiale Lüdenscheid', owner: 'u13', sub: { mark: 18000, inst: 6000, energie: 15000, sonst: 5000 }, f: 0.96 },
        { id: 'k900', art: 'kst', code: 'KST 900', name: 'Zentrale und Einkauf', owner: 'u11', sub: { it: 26000, mark: 58000, bezug: 62000, sonst: 21000 }, f: 0.95 },
        { id: 'p10', art: 'proj', code: 'WG 10', name: 'Laufen und Fitness', owner: 'u12', sub: { ware: 1150000 }, w: [0.1, 0.1, 0.11, 0.09, 0.08, 0.07, 0.06, 0.08, 0.09, 0.08, 0.07, 0.07], f: 0.96, kost1: '900', lief: { ware: [['Laufschuh Import B.V.', 'Laufschuhe'], ['Sportartikel Nordwest eG (Verbund)', 'Fitnessbekleidung']] } },
        { id: 'p20', art: 'proj', code: 'WG 20', name: 'Outdoor und Wandern', owner: 'u12', sub: { ware: 1050000 }, w: [0.05, 0.1, 0.13, 0.1, 0.06, 0.04, 0.04, 0.1, 0.13, 0.12, 0.08, 0.05], f: 1.06, kost1: '900', lief: { ware: [['Outdoor Trading GmbH', 'Outdoorbekleidung'], ['Sportartikel Nordwest eG (Verbund)', 'Wanderschuhe und Rucksäcke']] } },
        { id: 'p30', art: 'proj', code: 'WG 30', name: 'Teamsport', owner: 'u12', sub: { ware: 640000 }, w: [0.06, 0.07, 0.06, 0.05, 0.05, 0.12, 0.16, 0.14, 0.08, 0.07, 0.07, 0.07], f: 0.9, kost1: '900', lief: { ware: [['Sportartikel Nordwest eG (Verbund)', 'Teamsport'], ['Teamwear Westfalen GmbH', 'Vereinsbekleidung']] } },
        { id: 'p40', art: 'proj', code: 'WG 40', name: 'Rad', owner: 'u12', sub: { ware: 720000 }, w: [0.08, 0.14, 0.18, 0.16, 0.12, 0.07, 0.05, 0.04, 0.04, 0.04, 0.04, 0.04], f: 0.78, kost1: '900', lief: { ware: [['Velo Großhandel Süd GmbH', 'Räder und Zubehör'], ['Fahrradteile Brandt KG', 'Ersatzteile und Zubehör']] } },
        { id: 'p50', art: 'proj', code: 'WG 50', name: 'Bademode und Sonstiges', owner: 'u12', sub: { ware: 300000 }, w: [0.04, 0.08, 0.14, 0.16, 0.16, 0.12, 0.06, 0.04, 0.05, 0.05, 0.05, 0.05], f: 1, kost1: '900', lief: { ware: [['Sportartikel Nordwest eG (Verbund)', 'Bademode'], ['Strandmode Import GmbH', 'Badebekleidung und Accessoires']] } }
      ],
      bestell: [
        ['B-26-4410', 'p20', 'ware', 'Outdoor Trading GmbH', 'Nachorder Winterjacken und Fleece', 38400],
        ['B-26-4417', 'p10', 'ware', 'Laufschuh Import B.V.', 'Nachorder Laufschuhe Herbst/Winter', 22600],
        ['B-26-4421', 'p30', 'ware', 'Sportartikel Nordwest eG (Verbund)', 'Vereinsausstattung Rückrunde', 17800],
        ['B-26-4402', 'k900', 'mark', 'Druckhaus Sauerland', 'Weihnachtsprospekt, 40.000 Stück', 9600],
        ['B-26-4425', 'k200', 'inst', 'Ladenbau Siepmann GmbH', 'Wartung Beleuchtung und Klima', 4200]
      ],
      anfragen: [
        { id: 'A-0101', status: 'freigegeben', budget: 'k100', ka: 'mark', text: 'Schaufensterdekoration Advent', lieferant: 'Dekoservice Lennetal', betrag: 2400, vert: '1', von: 'Anja Stracke (Verkauf Olpe)', am: '20.11.2026 16:10', schritte: [{ wer: 'u13', am: '21.11.2026 09:05', ok: true }] },
        { id: 'A-0102', status: 'abgelehnt', budget: 'p40', ka: 'ware', text: 'Vororder E-Bikes Frühjahr 2027 vorziehen (Frühbucherrabatt)', lieferant: 'Velo Großhandel Süd GmbH', betrag: 46000, vert: '1', von: 'Jonas Kemper (Einkauf)', am: '18.11.2026 11:40', schritte: [{ wer: 'u12', am: '18.11.2026 11:45', ok: true }, { wer: 'u11', am: '19.11.2026 08:30', ok: false, grund: 'Limit 2026 nicht für Ware 2027 verwenden; über das Limit 2027 bestellen' }] },
        { id: 'A-0103', status: 'offen', budget: 'k200', ka: 'inst', text: 'Umbau Schuhabteilung: Regalsystem und Anprobebänke', lieferant: 'Ladenbau Siepmann GmbH', betrag: 18600, vert: '1', von: 'Melanie Kaiser (Verkaufsleitung)', am: '28.11.2026 13:20', schritte: [] },
        { id: 'A-0104', status: 'offen', budget: 'p20', ka: 'ware', text: 'Nachorder Daunenjacken, Wintersaison', lieferant: 'Outdoor Trading GmbH', betrag: 24800, vert: '1', von: 'Jonas Kemper (Einkauf)', am: '01.12.2026 10:15', schritte: [] },
        { id: 'A-0105', status: 'offen', budget: 'k900', ka: 'it', text: 'Kassen-Tablets für die Filiale Lüdenscheid', lieferant: 'Kassensysteme Westfalen', betrag: 3200, vert: '1', von: 'Martina Schnettler (Geschäftsführung)', am: '02.12.2026 08:45', schritte: [] }
      ],
      lief: {
        ware: [['Sportartikel Nordwest eG (Verbund)', 'Ware laut Lieferschein'], ['Outdoor Trading GmbH', 'Outdoorbekleidung'], ['Laufschuh Import B.V.', 'Laufschuhe'], ['Velo Großhandel Süd GmbH', 'Räder und Zubehör']],
        bezug: [['Spedition Lennetal Logistik', 'Eingangsfracht'], ['Paketdienst West', 'Retouren an Lieferanten']],
        mark: [['Druckhaus Sauerland', 'Prospekte'], ['Westfalenpost Anzeigen', 'Zeitungsanzeigen'], ['Radio Sauerland', 'Funkspots']],
        inst: [['Ladenbau Siepmann GmbH', 'Ladenbau und Wartung'], ['Elektro Schmelzer GmbH', 'Elektroarbeiten']],
        energie: [['Stadtwerke Olpe', 'Strom, Abschlag'], ['Stadtwerke Siegen', 'Strom und Wärme, Abschlag'], ['Stadtwerke Lüdenscheid', 'Strom, Abschlag']],
        it: [['Kassensysteme Westfalen', 'Kassensystem und Wartung'], ['IT-Service Olpe', 'IT-Betreuung']],
        sonst: [['Bürobedarf Thiele', 'Tüten und Verbrauchsmaterial'], ['Reinigungsdienst Bigge', 'Ladenreinigung']]
      },
      obligo: [
        { proj: 'WG 20', kst: '900', ka: 'ware', lieferant: 'Outdoor Trading GmbH', art: 'Rechnung', nr: 'RE-OT-261184', bezug: 'B-26-4410', datum: '2026-11-21', faellig: '2026-12-21', netto: 19200, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Winterjacken, erste Lieferung' },
        { proj: 'WG 10', kst: '900', ka: 'ware', lieferant: 'Laufschuh Import B.V.', art: 'Rechnung', nr: 'INV-2026-30418', datum: '2026-11-14', faellig: '2026-12-14', netto: 16850, ust: 0, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Laufschuhe, innergemeinschaftlicher Erwerb' },
        { proj: 'WG 30', kst: '900', ka: 'ware', lieferant: 'Sportartikel Nordwest eG (Verbund)', art: 'Rechnung', nr: 'ZR-26-118204', datum: '2026-11-26', faellig: '2026-12-10', netto: 9300, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Zentralregulierung, Teamsport' },
        { proj: 'WG 50', kst: '900', ka: 'ware', lieferant: 'Sportartikel Nordwest eG (Verbund)', art: 'Bestellung', nr: 'WW-B-77310', datum: '2026-11-28', liefer: '2026-12-18', ziel: 30, netto: 5400, ust: 19, status: 'bestellt', quelle: 'Warenwirtschaft', text: 'Thermowäsche und Accessoires' },
        { proj: 'WG 20', kst: '900', ka: 'ware', lieferant: 'Outdoor Trading GmbH', art: 'Bestellung', nr: 'WW-B-77322', datum: '2026-11-30', liefer: '2026-12-12', ziel: 30, netto: 8900, ust: 19, status: 'bestellt', quelle: 'Warenwirtschaft', text: 'Wanderschuhe Nachorder' },
        { proj: 'WG 20', kst: '900', ka: 'ware', lieferant: 'Outdoor Trading GmbH', art: 'Gutschrift', nr: 'GS-OT-26-0441', datum: '2026-11-29', faellig: '2026-12-21', netto: -1240, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Gutschrift Fehllieferung' },
        { kst: '900', ka: 'mark', lieferant: 'Druckhaus Sauerland', art: 'Rechnung', nr: 'RE-DS-6610', bezug: 'B-26-4402', datum: '2026-11-27', faellig: '2026-12-11', netto: 9600, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Weihnachtsprospekt' },
        { kst: '100', ka: 'mark', lieferant: 'Dekoservice Lennetal', art: 'Rechnung', nr: 'RE-118', bezug: 'A-0101', datum: '2026-11-25', faellig: '2026-12-09', netto: 2400, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Schaufenster Advent' },
        { kst: '200', ka: 'energie', lieferant: 'Stadtwerke Siegen', art: 'Rechnung', nr: 'RE-SWS-2611-0832', datum: '2026-11-30', faellig: '2026-12-15', netto: 1680, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Strom und Wärme, Abschlag Dezember' },
        { kst: '300', ka: 'sonst', lieferant: 'Reinigungsdienst Bigge', art: 'Rechnung', nr: 'RE-RB-2026-311', datum: '2026-11-30', faellig: '2026-12-14', netto: 520, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Ladenreinigung November' }
      ],
      anlagen: [
        { anfrage: 'A-0104', id: 'M-mh-A0104-1', name: 'Nachorderangebot NO-26-771 Outdoor Trading.pdf', art: 'angebot', von: 'Jonas Kemper (Einkauf)', am: '01.12.2026 10:12', firma: 'Outdoor Trading GmbH', nr: 'NO-26-771', ort: 'München, 30.11.2026', an: 'Muster Sport und Outdoor GmbH, Einkauf', pos: [['Daunenjacken Damen und Herren, 120 Stück', 19200], ['Daunenwesten, 60 Stück', 5600]], lieferung: 'Lieferung: KW 50 · Zahlungsziel 60 Tage netto, 3 % Skonto in 10 Tagen' },
        { anfrage: 'A-0103', id: 'M-mh-A0103-1', name: 'Angebot LS-2026-218 Ladenbau Siepmann.pdf', art: 'angebot', von: 'Melanie Kaiser (Verkaufsleitung)', am: '28.11.2026 13:18', firma: 'Ladenbau Siepmann GmbH', nr: 'LS-2026-218', ort: 'Attendorn, 27.11.2026', an: 'Muster Sport und Outdoor GmbH, Filiale Siegen', pos: [['Wandregalsystem Schuhe, 14 lfm, Eiche hell', 11400], ['Anprobebänke mit Spiegel, 4 Stück', 3900], ['Demontage Altbestand, Montage, Beleuchtung', 3300]], lieferung: 'Montage an zwei Montagen vor Ladenöffnung · Zahlungsziel 14 Tage netto' }
      ]
    },

    // ---------------------------------------------------------------------------------------------------
    // Handel E-Commerce: Muster Heimtextil Online GmbH (eigener Shop und Marktplätze, Import aus TR und PT)
    // ---------------------------------------------------------------------------------------------------
    me: {
      quelle: 'Export Warenwirtschaft und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 10000, ueber: 'gf', eskal: 3, angebot: 10000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Eigener Shop', owner: 'u15', sub: { werb: 360000, it: 48000 }, f: 1.08 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Marktplätze', owner: 'u15', sub: { werb: 120000, markt: 248000 }, f: 0.98 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Lager und Versand', owner: 'u16', sub: { fracht: 372000, retoure: 78000, verp: 64000 }, f: 1.02 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Einkauf und Sortiment', owner: 'u14', sub: { ware: 2100000, bezug: 185000 }, f: 0.94 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u14', sub: { it: 70000, sonst: 38000 }, f: 0.9 },
        { id: 'p2605', art: 'proj', code: 'P-2605', name: 'Shop-Relaunch', owner: 'u15', sub: { software: 85000, it: 14000 }, w: [0, 0, 0.1, 0.1, 0.15, 0.15, 0.1, 0.1, 0.1, 0.1, 0.05, 0.05], f: 1.12, kost1: '100' },
        { id: 'p2609', art: 'proj', code: 'P-2609', name: 'Black Week 2026', owner: 'u15', sub: { werb: 45000 }, w: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.25, 0.65, 0.1], f: 1, kost1: '100' },
        { id: 'p2612', art: 'proj', code: 'P-2612', name: 'Frühjahrskollektion 2027 (Vororder)', owner: 'u14', sub: { ware: 460000, bezug: 38000 }, w: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.3, 0.6], f: 0.85, kost1: '400', lief: { ware: [['Home Fabrics Portugal Lda.', 'Bettwäsche Frühjahr 2027']], bezug: [['Spedition Lennetal Logistik', 'Fracht Portugal']] } }
      ],
      bestell: [
        ['B-26-3301', 'k400', 'ware', 'Textilwerk Anatolia A.Ş.', 'Frottierserie Premium, 2 Container', 54800],
        ['B-26-3306', 'p2612', 'ware', 'Home Fabrics Portugal Lda.', 'Bettwäsche Frühjahr 2027, Satin', 38200],
        ['B-26-3310', 'k300', 'verp', 'Verpackungen Müller KG', 'Versandkartons und Füllmaterial', 7400],
        ['B-26-3312', 'p2605', 'software', 'Shopagentur Nordlicht GmbH', 'Shop-Relaunch, Meilenstein 3', 28000],
        ['B-26-3315', 'k100', 'werb', 'Performance-Agentur Klickwerk', 'Kampagnenbetreuung Dezember', 9500]
      ],
      anfragen: [
        { id: 'A-0101', status: 'freigegeben', budget: 'p2609', ka: 'werb', text: 'Zusätzliches Suchmaschinenbudget Black Friday', lieferant: 'Anzeigenkonto Suchmaschine', betrag: 8000, vert: '1', von: 'Sophie Lange (Online-Marketing)', am: '19.11.2026 15:22', schritte: [{ wer: 'u15', am: '19.11.2026 15:30', ok: true }] },
        { id: 'A-0102', status: 'abgelehnt', budget: 'k100', ka: 'werb', text: 'Influencer-Kooperation Wohnen, 3 Beiträge', lieferant: 'Agentur Wohnzimmerliebe', betrag: 6500, vert: '1', von: 'Lea Busch (Social Media)', am: '20.11.2026 10:05', schritte: [{ wer: 'u15', am: '20.11.2026 17:40', ok: false, grund: 'Werbebudget Shop 2026 ausgeschöpft, im Januar neu einreichen' }] },
        { id: 'A-0103', status: 'offen', budget: 'p2605', ka: 'software', text: 'Zusatzmodul Produktkonfigurator (Maßanfertigung Gardinen)', lieferant: 'Shopagentur Nordlicht GmbH', betrag: 14500, vert: '1', von: 'Sophie Lange (Online-Marketing)', am: '27.11.2026 11:50', schritte: [] },
        { id: 'A-0104', status: 'offen', budget: 'k300', ka: 'verp', text: 'Kartonaufrichter für den Versand', lieferant: 'Verpackungstechnik Lahn GmbH', betrag: 11800, vert: '12', von: 'Kevin Brandt (Lager und Versand)', am: '30.11.2026 07:55', schritte: [] },
        { id: 'A-0105', status: 'offen', budget: 'k200', ka: 'werb', text: 'Gesponserte Produkte OTTO Market, Januar', lieferant: 'OTTO Market Werbung', betrag: 3000, vert: '1', von: 'Lea Busch (Social Media)', am: '02.12.2026 13:10', schritte: [] }
      ],
      lief: {
        ware: [['Textilwerk Anatolia A.Ş.', 'Frottierware'], ['Home Fabrics Portugal Lda.', 'Bettwäsche'], ['Bettwaren Manufaktur Vogtland GmbH', 'Kissen und Decken']],
        bezug: [['Seefracht Kontor Hamburg', 'Container und Zollabfertigung'], ['Spedition Lennetal Logistik', 'Nachlauf ab Hafen']],
        werb: [['Anzeigenkonto Suchmaschine', 'Suchmaschinenwerbung'], ['Anzeigenkonto Soziale Netzwerke', 'Social-Media-Anzeigen'], ['Performance-Agentur Klickwerk', 'Kampagnenbetreuung']],
        markt: [['Amazon Gebühren', 'Verkaufsgebühren'], ['OTTO Market Gebühren', 'Provision'], ['eBay Gebühren', 'Verkaufsprovision']],
        fracht: [['Paketdienst West', 'Paketversand'], ['Speditionsversand Möbel-Logistik', 'Sperrgut']],
        retoure: [['Paketdienst West', 'Retourenlabels'], ['Textilpflege Sauerland', 'Aufbereitung Retouren']],
        verp: [['Verpackungen Müller KG', 'Versandkartons'], ['Folien Hennes GmbH', 'Polybeutel']],
        it: [['Shopagentur Nordlicht GmbH', 'Shop-Wartung'], ['Hosting Rechenzentrum Frankfurt', 'Hosting'], ['IT-Service Olpe', 'IT-Betreuung']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Versicherungskammer', 'Versicherungsbeiträge']],
        software: [['Shopagentur Nordlicht GmbH', 'Shop-Relaunch, Abschlagsrechnung']]
      },
      obligo: [
        { kst: '400', ka: 'ware', lieferant: 'Textilwerk Anatolia A.Ş.', art: 'Rechnung', nr: 'TA-2026-1187', datum: '2026-11-16', faellig: '2026-12-16', netto: 52600, ust: 0, status: 'frei', quelle: 'Rechnungseingang', text: 'Frottierserie Classic, Container 2 (Einfuhr, Einfuhrumsatzsteuer gesondert)' },
        { proj: 'P-2612', kst: '400', ka: 'ware', lieferant: 'Home Fabrics Portugal Lda.', art: 'Rechnung', nr: 'FT 2026/2291', bezug: 'B-26-3306', datum: '2026-11-27', faellig: '2026-12-27', netto: 19100, ust: 0, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Bettwäsche Frühjahr 2027, erste Hälfte (innergemeinschaftlicher Erwerb)' },
        { kst: '400', ka: 'bezug', lieferant: 'Seefracht Kontor Hamburg', art: 'Rechnung', nr: 'SK-26-55108', datum: '2026-11-19', faellig: '2026-12-03', netto: 6840, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Seefracht und Zollabfertigung Container 2' },
        { kst: '300', ka: 'fracht', lieferant: 'Paketdienst West', art: 'Rechnung', nr: 'PW-112026-0091', datum: '2026-11-30', faellig: '2026-12-10', netto: 41300, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Paketversand November (Black Week)' },
        { kst: '300', ka: 'retoure', lieferant: 'Paketdienst West', art: 'Rechnung', nr: 'PW-112026-0092', datum: '2026-11-30', faellig: '2026-12-10', netto: 8150, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Retourenlabels November' },
        { kst: '300', ka: 'verp', lieferant: 'Verpackungen Müller KG', art: 'Bestellung', nr: 'WW-B-3318', datum: '2026-11-28', liefer: '2026-12-08', ziel: 14, netto: 3900, ust: 19, status: 'bestellt', quelle: 'Warenwirtschaft', text: 'Polsterumschläge Nachbestellung' },
        { kst: '100', ka: 'werb', lieferant: 'Performance-Agentur Klickwerk', art: 'Rechnung', nr: 'KW-2026-218', datum: '2026-11-30', faellig: '2026-12-14', netto: 9500, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Kampagnenbetreuung November' },
        { proj: 'P-2609', kst: '100', ka: 'werb', lieferant: 'Anzeigenkonto Suchmaschine', art: 'Rechnung', nr: 'ADS-26-11-4471', bezug: 'A-0101', datum: '2026-11-30', faellig: '2026-12-07', netto: 8000, ust: 0, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Suchmaschinenwerbung Black Friday (Reverse Charge)' },
        { proj: 'P-2605', kst: '100', ka: 'software', lieferant: 'Shopagentur Nordlicht GmbH', art: 'Rechnung', nr: 'NL-2026-077', bezug: 'B-26-3312', datum: '2026-11-25', faellig: '2026-12-09', netto: 14000, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Shop-Relaunch, halber Meilenstein 3' },
        { kst: '600', ka: 'it', lieferant: 'Hosting Rechenzentrum Frankfurt', art: 'Rechnung', nr: 'HR-26-12-0018', datum: '2026-12-01', faellig: '2026-12-08', netto: 1190, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Hosting Dezember' }
      ],
      anlagen: [
        { anfrage: 'A-0103', id: 'M-me-A0103-1', name: 'Angebot NL-AN-2026-41 Shopagentur Nordlicht.pdf', art: 'angebot', von: 'Sophie Lange (Online-Marketing)', am: '27.11.2026 11:48', firma: 'Shopagentur Nordlicht GmbH', nr: 'NL-AN-2026-41', ort: 'Bielefeld, 26.11.2026', an: 'Muster Heimtextil Online GmbH, Online-Marketing', pos: [['Produktkonfigurator Maßanfertigung, Lizenz', 6200], ['Anbindung Preislogik und Warenkorb, 52 Std.', 6760], ['Tests und Einweisung', 1540]], lieferung: 'Umsetzung: 4 Wochen nach Auftrag · Zahlungsziel 14 Tage netto' }
      ]
    },

    // ---------------------------------------------------------------------------------------------------
    // Handwerk: Muster Haustechnik GmbH (Heizung, Sanitär, Kundendienst; Baustellen als eigene Budgets)
    // ---------------------------------------------------------------------------------------------------
    mw: {
      quelle: 'Export Handwerkersoftware und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 5000, ueber: 'gf', eskal: 3, angebot: 5000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Heizung und Sanierung', owner: 'u18', sub: { mat: 260000, werkz: 9000, sonst: 4000 }, f: 0.95 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Bad', owner: 'u18', sub: { mat: 140000, sub: 40000, werkz: 4000 }, f: 1.04 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Kundendienst', owner: 'u17', sub: { mat: 95000, kfz: 18000, werkz: 6000 }, f: 0.92 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Fuhrpark und Werkstatt', owner: 'u17', sub: { kfz: 78000, werkz: 7000, sonst: 6000 }, f: 1.08 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u17', sub: { it: 14000, mark: 14000, sonst: 21000 }, f: 0.88 },
        { id: 'p2604', art: 'proj', code: 'B-2604', name: 'Wohnanlage Lennetal, 24 Wohnungen', owner: 'u18', sub: { mat: 238000, sub: 62000 }, w: [0, 0, 0.06, 0.1, 0.12, 0.12, 0.12, 0.12, 0.12, 0.1, 0.08, 0.06], f: 1.07, kost1: '100', lief: { mat: [['Haustechnik Großhandel Südwestfalen', 'Heizungsmaterial Wohnanlage Lennetal'], ['Sanitär Großhandel Olpe', 'Sanitärmaterial Wohnanlage Lennetal']], sub: [['Rohrbau Kemper GmbH', 'Strangsanierung (§ 13b UStG)']] } },
        { id: 'p2609', art: 'proj', code: 'B-2609', name: 'Schule Olpe, Sanitärsanierung', owner: 'u18', sub: { mat: 96000, sub: 38000 }, w: [0, 0, 0, 0, 0.05, 0.15, 0.35, 0.3, 0.1, 0.05, 0, 0], f: 0.93, kost1: '200', lief: { mat: [['Sanitär Großhandel Olpe', 'Sanitärobjekte Schule Olpe']], sub: [['Fliesen Becker GmbH', 'Fliesenarbeiten Schule (§ 13b UStG)']] } },
        { id: 'p2611', art: 'proj', code: 'B-2611', name: 'Mehrfamilienhaus Hömberg, Wärmepumpen', owner: 'u18', sub: { mat: 128000, sub: 22000 }, w: [0, 0, 0, 0, 0, 0, 0, 0.12, 0.18, 0.22, 0.24, 0.24], f: 0.82, kost1: '100', lief: { mat: [['Wärmepumpen Vertrieb West GmbH', 'Wärmepumpen und Speicher'], ['Haustechnik Großhandel Südwestfalen', 'Installationsmaterial Hömberg']], sub: [['Elektro Schmelzer GmbH', 'Elektroanschluss Wärmepumpen (§ 13b UStG)']] } }
      ],
      bestell: [
        ['B-26-0912', 'p2604', 'mat', 'Haustechnik Großhandel Südwestfalen', 'Heizkreisverteiler und Rohrsysteme, 3. Bauabschnitt', 18400],
        ['B-26-0915', 'p2611', 'mat', 'Wärmepumpen Vertrieb West GmbH', 'Luft-Wasser-Wärmepumpen, 3 Stück', 41700],
        ['B-26-0918', 'k200', 'mat', 'Sanitär Großhandel Olpe', 'Badkeramik und Armaturen für 3 Bäder', 9600],
        ['B-26-0920', 'p2609', 'sub', 'Fliesen Becker GmbH', 'Fliesenarbeiten Schule Olpe, Abschluss', 12800],
        ['B-26-0901', 'k400', 'kfz', 'Autohaus Lennestadt', 'Inspektion und Winterreifen Servicefahrzeuge', 4300]
      ],
      anfragen: [
        { id: 'A-0101', status: 'freigegeben', budget: 'k300', ka: 'werkz', text: 'Rohrkamera für den Kundendienst', lieferant: 'Werkzeughandel Sauerland', betrag: 2900, vert: '1', von: 'Mirko Vollmer (Kundendienst)', am: '17.11.2026 07:20', schritte: [{ wer: 'u17', am: '17.11.2026 18:05', ok: true }] },
        { id: 'A-0102', status: 'abgelehnt', budget: 'k400', ka: 'kfz', text: 'Dritter Servicewagen, Leasing-Sonderzahlung', lieferant: 'Autohaus Lennestadt', betrag: 9500, vert: '1', von: 'Mirko Vollmer (Kundendienst)', am: '19.11.2026 12:40', schritte: [{ wer: 'u17', am: '20.11.2026 19:10', ok: false, grund: 'Erst nach Auswertung der Auslastung im Kundendienst im Januar' }] },
        { id: 'A-0103', status: 'offen', budget: 'p2604', ka: 'sub', text: 'Nachtrag Wohnanlage Lennetal: Strangsanierung Haus C', lieferant: 'Rohrbau Kemper GmbH', betrag: 21400, vert: '1', von: 'Tobias Kordes (Bauleitung)', am: '26.11.2026 16:45', schritte: [{ wer: 'u18', am: '26.11.2026 16:50', ok: true }] },
        { id: 'A-0104', status: 'offen', budget: 'k100', ka: 'werkz', text: 'Pressmaschine mit Backensatz 15–54 mm', lieferant: 'Werkzeughandel Sauerland', betrag: 4800, vert: '1', von: 'Jens Rademacher (Obermonteur)', am: '30.11.2026 06:50', schritte: [] },
        { id: 'A-0105', status: 'offen', budget: 'p2611', ka: 'mat', text: 'Pufferspeicher statt Kombispeicher (Planänderung Bauherr)', lieferant: 'Wärmepumpen Vertrieb West GmbH', betrag: 6200, vert: '1', von: 'Tobias Kordes (Bauleitung)', am: '01.12.2026 17:30', schritte: [] }
      ],
      lief: {
        mat: [['Haustechnik Großhandel Südwestfalen', 'Heizungsmaterial'], ['Sanitär Großhandel Olpe', 'Sanitärmaterial'], ['Wärmepumpen Vertrieb West GmbH', 'Wärmepumpen und Speicher']],
        sub: [['Fliesen Becker GmbH', 'Fliesenarbeiten (§ 13b UStG)'], ['Rohrbau Kemper GmbH', 'Rohrleitungsbau (§ 13b UStG)'], ['Elektro Schmelzer GmbH', 'Elektroanschluss Wärmepumpe (§ 13b UStG)']],
        werkz: [['Werkzeughandel Sauerland', 'Werkzeuge'], ['Gerätevermietung Bigge', 'Mietgeräte']],
        kfz: [['Autohaus Lennestadt', 'Wartung Servicefahrzeuge'], ['Tankstelle Kirchhundem', 'Kraftstoff'], ['Leasinggesellschaft Süd', 'Fahrzeugleasing']],
        mark: [['Druckerei Linnepe', 'Flyer und Fahrzeugbeschriftung'], ['Agentur Brinkmann', 'Website-Pflege']],
        it: [['Handwerkersoftware Service', 'Softwarepflege'], ['IT-Service Olpe', 'IT-Betreuung']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Arbeitsschutz Becker GmbH', 'Arbeitskleidung'], ['Entsorgung Lennetal', 'Bauschutt und Altgeräte']]
      },
      obligo: [
        { proj: 'B-2604', kst: '100', ka: 'mat', lieferant: 'Haustechnik Großhandel Südwestfalen', art: 'Rechnung', nr: 'HG-26-301877', bezug: 'B-26-0912', datum: '2026-11-24', faellig: '2026-12-24', netto: 9200, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Heizkreisverteiler, Teillieferung' },
        { proj: 'B-2604', kst: '100', ka: 'sub', lieferant: 'Rohrbau Kemper GmbH', art: 'Rechnung', nr: 'RK-2026-140', datum: '2026-11-20', faellig: '2026-12-04', netto: 14600, ust: 0, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Strangsanierung Haus B (§ 13b UStG)' },
        { proj: 'B-2611', kst: '100', ka: 'mat', lieferant: 'Wärmepumpen Vertrieb West GmbH', art: 'Bestellung', nr: 'HS-B-26-0421', datum: '2026-11-27', liefer: '2026-12-14', ziel: 30, netto: 3400, ust: 19, status: 'bestellt', quelle: 'Handwerkersoftware', text: 'Hydraulikmodule' },
        { proj: 'B-2609', kst: '200', ka: 'sub', lieferant: 'Fliesen Becker GmbH', art: 'Rechnung', nr: 'FB-26-0388', bezug: 'B-26-0920', datum: '2026-11-28', faellig: '2026-12-12', netto: 12800, ust: 0, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Fliesenarbeiten Schule Olpe (§ 13b UStG)' },
        { kst: '200', ka: 'mat', lieferant: 'Sanitär Großhandel Olpe', art: 'Rechnung', nr: 'SGO-554120', datum: '2026-11-23', faellig: '2026-12-07', netto: 6150, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Badmöbel und Armaturen' },
        { kst: '300', ka: 'mat', lieferant: 'Haustechnik Großhandel Südwestfalen', art: 'Rechnung', nr: 'HG-26-302114', datum: '2026-11-29', faellig: '2026-12-13', netto: 4380, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Ersatzteile Kundendienst' },
        { kst: '300', ka: 'werkz', lieferant: 'Werkzeughandel Sauerland', art: 'Rechnung', nr: 'WS-26-8812', bezug: 'A-0101', datum: '2026-11-24', faellig: '2026-12-08', netto: 2900, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Rohrkamera' },
        { kst: '400', ka: 'kfz', lieferant: 'Tankstelle Kirchhundem', art: 'Rechnung', nr: 'TK-2611', datum: '2026-11-30', faellig: '2026-12-10', netto: 3120, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Kraftstoff November' },
        { kst: '600', ka: 'it', lieferant: 'Handwerkersoftware Service', art: 'Rechnung', nr: 'HWS-26-1204', datum: '2026-12-01', faellig: '2026-12-15', netto: 890, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Softwarepflege Dezember' }
      ],
      anlagen: [
        { anfrage: 'A-0103', id: 'M-mw-A0103-1', name: 'Nachtragsangebot NA-14 Rohrbau Kemper.pdf', art: 'angebot', von: 'Tobias Kordes (Bauleitung)', am: '26.11.2026 16:40', firma: 'Rohrbau Kemper GmbH', nr: 'NA-14 zu Auftrag 26-018', ort: 'Finnentrop, 25.11.2026', an: 'Muster Haustechnik GmbH, Bauleitung Wohnanlage Lennetal', pos: [['Strangsanierung Haus C, Steigleitungen Trinkwasser', 14200], ['Strangsanierung Haus C, Abwasser', 5600], ['Brandschutzabschottungen', 1600]], lieferung: 'Ausführung: KW 50 und 51 · Zahlungsziel 14 Tage netto', ust: 0 },
        { anfrage: 'A-0105', id: 'M-mw-A0105-1', name: 'Angebot 2026-3381 Wärmepumpen Vertrieb West.pdf', art: 'angebot', von: 'Tobias Kordes (Bauleitung)', am: '01.12.2026 17:28', firma: 'Wärmepumpen Vertrieb West GmbH', nr: '2026-3381', ort: 'Siegen, 01.12.2026', an: 'Muster Haustechnik GmbH, Bauleitung Mehrfamilienhaus Hömberg', pos: [['Pufferspeicher 800 l statt Kombispeicher, 3 Stück (Mehrpreis)', 4950], ['Zusätzliche Hydraulikgruppe und Fühler', 1250]], lieferung: 'Lieferzeit: 10 Werktage · Zahlungsziel 30 Tage netto' }
      ]
    },

    // ---------------------------------------------------------------------------------------------------
    // Muster-Kanzleien (08.12.2026). Wirtschaftsprüfung: Muster Antriebstechnik AG (Metall) und Muster Aluminiumsysteme GmbH
    // (Weiterverarbeitung); Steuerberatung: Muster Bad und Wärme GmbH (Handwerk) und Muster Wohnen Online GmbH (E-Commerce)
    // ---------------------------------------------------------------------------------------------------
    wa: {
      quelle: 'ERP-Export und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 25000, ueber: 'gf', eskal: 3, angebot: 15000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Dreherei und Verzahnung', owner: 'u33', sub: { mat: 1120000, fremd: 210000, inst: 168000, energie: 142000, sonst: 26000 }, f: 0.87 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Schweißbaugruppen', owner: 'u33', sub: { mat: 760000, fremd: 150000, inst: 74000, energie: 81000, sonst: 21000 }, f: 0.9 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Härterei', owner: 'u33', sub: { energie: 236000, inst: 96000, fremd: 58000 }, f: 1.06 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Montage und Prüffeld', owner: 'u33', sub: { mat: 340000, fremd: 120000, inst: 31000 }, f: 0.84 },
        { id: 'k500', art: 'kst', code: 'KST 500', name: 'Vertrieb', owner: 'u32', sub: { reise: 92000, mark: 64000, it: 12000, sonst: 18000 }, f: 0.86 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u32', sub: { it: 88000, fremd: 96000, reise: 9000, sonst: 74000 }, f: 0.86 },
        { id: 'p2601', art: 'proj', code: 'P-2601', name: 'Verzahnungsmaschine (Investition)', owner: 'u32', sub: { invest: 310000, fremd: 28000 }, w: [0, 0, 0, 0, 0, 0, 0, 0, 0.45, 0, 0.55, 0], f: 1, kost1: '100' },
        { id: 'p2605', art: 'proj', code: 'P-2605', name: 'Messe Hannover Messe 2026', owner: 'u32', sub: { mark: 82000, reise: 16000 }, w: [0, 0.2, 0.5, 0.3, 0, 0, 0, 0, 0, 0, 0, 0], f: 0.97, kost1: '500' },
        { id: 'p2607', art: 'proj', code: 'P-2607', name: 'Serienauftrag Fördertechnik Nordwest', owner: 'u33', sub: { mat: 420000, fremd: 130000, reise: 8000 }, w: [0, 0, 0, 0.06, 0.08, 0.1, 0.12, 0.12, 0.14, 0.14, 0.12, 0.12], f: 0.86, kost1: '200' }
      ],
      bestell: [
        ['B-26-4410', 'k100', 'mat', 'Edelstahlwerk Hagen GmbH', 'Vergütungsstahl 34CrNiMo6, Rundmaterial 26 t', 71400],
        ['B-26-4416', 'k100', 'inst', 'Werkzeugbau Kessler', 'Wälzfräser und Wendeplatten Verzahnung', 18600],
        ['B-26-4421', 'k200', 'mat', 'Blechcenter Ruhr GmbH', 'Bleche S355 und S690, 31 t', 58800],
        ['B-26-4425', 'k200', 'fremd', 'Strahltechnik Hellmann GmbH', 'Strahlen und Grundieren Schweißgruppen', 16400],
        ['B-26-4430', 'k300', 'energie', 'Gasversorgung Südwestfalen', 'Erdgas Härterei, Abschlag Dezember', 19800],
        ['B-26-4433', 'k400', 'mat', 'Wälzlager Vertrieb Süd GmbH', 'Kegelrollenlager für Getriebewellen', 23500],
        ['B-26-4438', 'k600', 'it', 'Softwarehaus Sieger GmbH', 'ERP-Wartung 2027, Vorauszahlung', 14200],
        ['B-26-4402', 'p2601', 'invest', 'Verzahnungstechnik Pfauter (fiktiv)', 'Anzahlung Verzahnungsmaschine, 2. Rate', 186000],
        ['B-26-4440', 'p2607', 'mat', 'Edelstahlwerk Hagen GmbH', 'Wellenrohlinge Serie Fördertechnik', 48700]
      ],
      anfragen: [
        { id: 'A-0201', status: 'freigegeben', budget: 'k100', ka: 'inst', text: 'Messmaschine Kalibrierung und Software-Update', lieferant: 'Messtechnik Ruhr GmbH', betrag: 9400, vert: '1', von: 'Ralf Winter (Qualitätssicherung)', am: '20.11.2026 08:30', schritte: [{ wer: 'u33', am: '20.11.2026 13:15', ok: true }] },
        { id: 'A-0202', status: 'offen', budget: 'k300', ka: 'inst', text: 'Neue Retorte für den Kammerofen', lieferant: 'Industrieofenbau Lenne GmbH', betrag: 38500, vert: '1', von: 'Mehmet Yilmaz (Leitung Härterei)', am: '26.11.2026 10:05', schritte: [{ wer: 'u33', am: '27.11.2026 07:40', ok: true }] },
        { id: 'A-0203', status: 'offen', budget: 'k500', ka: 'reise', text: 'Kundenbesuche Skandinavien, 2 Personen, 4 Tage', lieferant: 'Reisebüro Siegen', betrag: 4800, vert: '1', von: 'Kathrin Lohmann (Vertrieb)', am: '01.12.2026 15:20', schritte: [] },
        { id: 'A-0204', status: 'abgelehnt', budget: 'k600', ka: 'fremd', text: 'Beratung Einführung Schichtplanungssoftware', lieferant: 'Unternehmensberatung Kreis', betrag: 12500, vert: '1', von: 'Personalabteilung', am: '18.11.2026 09:00', schritte: [{ wer: 'u32', am: '19.11.2026 17:45', ok: false, grund: 'Nach dem Jahresabschluss erneut vorlegen, zuerst Angebot der ERP-Anbieter einholen.' }] },
        { id: 'A-0205', status: 'offen', budget: 'k200', ka: 'mat', text: 'Vorziehen Blechbestellung vor Preiserhöhung Januar', lieferant: 'Blechcenter Ruhr GmbH', betrag: 27600, vert: '1', von: 'Petra Schmitz (Einkauf)', am: '02.12.2026 09:40', schritte: [] }
      ],
      lief: {
        mat: [['Edelstahlwerk Hagen GmbH', 'Vergütungsstahl und Wellenrohlinge'], ['Blechcenter Ruhr GmbH', 'Bleche S355 und S690'], ['Wälzlager Vertrieb Süd GmbH', 'Wälzlager'], ['Schrauben Lange KG', 'Normteile']],
        fremd: [['Strahltechnik Hellmann GmbH', 'Strahlen und Grundieren'], ['Lohnhärterei Wittgenstein', 'Lohnhärten Spitzenlast'], ['Laserzuschnitt Hoppe GmbH', 'Laserzuschnitt'], ['Muster Revision WPG mbH', 'Prüfung Jahresabschluss']],
        inst: [['Werkzeugbau Kessler', 'Werkzeuge und Wendeplatten'], ['Industrieofenbau Lenne GmbH', 'Wartung Härteöfen'], ['Messtechnik Ruhr GmbH', 'Messmittel und Kalibrierung'], ['Elektro Schmelzer GmbH', 'Elektroinstandsetzung']],
        energie: [['Stadtwerke Siegen', 'Strom, Abschlag'], ['Gasversorgung Südwestfalen', 'Erdgas Härterei, Abschlag']],
        it: [['Softwarehaus Sieger GmbH', 'ERP-Pflege'], ['IT-Service Siegen', 'IT-Betreuung'], ['Telekom Deutschland', 'Telefon und Internet']],
        reise: [['Reisekostenabrechnung', 'Reisekosten Mitarbeiter'], ['DB Fernverkehr AG', 'Bahnfahrten'], ['Reisebüro Siegen', 'Flüge und Hotels']],
        mark: [['Deutsche Messe AG', 'Standmiete Hannover Messe'], ['Agentur Brinkmann', 'Anzeigen und Gestaltung'], ['Druckerei Linnepe', 'Drucksachen']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Arbeitsschutz Becker GmbH', 'Arbeitsschutzkleidung'], ['Versicherungskammer', 'Versicherungsbeiträge']],
        invest: [['Verzahnungstechnik Pfauter (fiktiv)', 'Verzahnungsmaschine, Anzahlung']]
      },
      obligo: [
        { kst: '100', ka: 'mat', lieferant: 'Edelstahlwerk Hagen GmbH', art: 'Rechnung', nr: 'RE-EH-26-7781', bezug: 'B-26-4410', datum: '2026-11-25', faellig: '2026-12-25', netto: 35700, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Vergütungsstahl, erste Teillieferung 13 t' },
        { kst: '100', ka: 'inst', lieferant: 'Messtechnik Ruhr GmbH', art: 'Rechnung', nr: 'MR-2026-552', bezug: 'A-0201', datum: '2026-11-28', faellig: '2026-12-12', netto: 9400, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Kalibrierung Messmaschine, Software-Update' },
        { kst: '200', ka: 'mat', lieferant: 'Blechcenter Ruhr GmbH', art: 'Rechnung', nr: 'RE-BR-78044', bezug: 'B-26-4421', datum: '2026-11-20', faellig: '2026-12-20', netto: 58800, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Bleche S355 und S690' },
        { kst: '200', ka: 'fremd', lieferant: 'Strahltechnik Hellmann GmbH', art: 'Rechnung', nr: 'SH-26-1190', bezug: 'B-26-4425', datum: '2026-11-27', faellig: '2026-12-11', netto: 8200, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Strahlen und Grundieren, erste Hälfte' },
        { kst: '300', ka: 'energie', lieferant: 'Gasversorgung Südwestfalen', art: 'Rechnung', nr: 'GS-11-2026-4410', datum: '2026-11-30', faellig: '2026-12-14', netto: 19800, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Erdgas Härterei, Abschlag Dezember' },
        { kst: '400', ka: 'mat', lieferant: 'Wälzlager Vertrieb Süd GmbH', art: 'Bestellung', nr: 'BE-26-0981', datum: '2026-11-26', liefer: '2026-12-16', ziel: 30, netto: 23500, ust: 19, status: 'bestellt', quelle: 'ERP', text: 'Kegelrollenlager für Getriebewellen' },
        { kst: '600', ka: 'fremd', lieferant: 'Muster Revision WPG mbH', art: 'Rechnung', nr: 'MRW-2026-0412', datum: '2026-11-24', faellig: '2026-12-08', netto: 18500, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Abschlag Prüfung Jahresabschluss 2026' },
        { kst: '600', ka: 'it', lieferant: 'Softwarehaus Sieger GmbH', art: 'Rechnung', nr: 'SS-26-3307', bezug: 'B-26-4438', datum: '2026-12-01', faellig: '2026-12-31', netto: 14200, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'ERP-Wartung 2027' },
        { proj: 'P-2601', kst: '100', ka: 'invest', lieferant: 'Verzahnungstechnik Pfauter (fiktiv)', art: 'Rechnung', nr: 'VP-26-0071', bezug: 'B-26-4402', datum: '2026-11-29', faellig: '2026-12-29', netto: 186000, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Anzahlung Verzahnungsmaschine, 2. Rate' },
        { proj: 'P-2607', kst: '200', ka: 'mat', lieferant: 'Edelstahlwerk Hagen GmbH', art: 'Rechnung', nr: 'RE-EH-26-7802', bezug: 'B-26-4440', datum: '2026-11-30', faellig: '2026-12-30', netto: 24300, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Wellenrohlinge Serie Fördertechnik, Teillieferung' }
      ],
      anlagen: [
        { anfrage: 'A-0202', id: 'M-wa-A0202-1', name: 'Angebot 26-0877 Industrieofenbau Lenne.pdf', art: 'angebot', von: 'Mehmet Yilmaz (Leitung Härterei)', am: '26.11.2026 10:02', firma: 'Industrieofenbau Lenne GmbH', nr: '26-0877', ort: 'Lennestadt, 25.11.2026', an: 'Muster Antriebstechnik AG, Härterei', pos: [['Retorte für Kammerofen, hitzebeständiger Stahl 1.4841', 31800], ['Aus- und Einbau, Dichtheitsprüfung', 4900], ['Inbetriebnahme mit Probecharge', 1800]], lieferung: 'Lieferzeit: 6 Wochen nach Auftrag · Zahlungsziel 30 Tage netto' }
      ]
    },

    wb: {
      quelle: 'Candis-Export (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 8000, ueber: 'gf', eskal: 3, angebot: 8000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Zuschnitt und Sägen', owner: 'u35', sub: { inst: 24000, energie: 31000, sonst: 6000 }, f: 0.86 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'CNC-Bearbeitung', owner: 'u35', sub: { inst: 30000, energie: 42000, fremd: 38000, sonst: 5000 }, f: 0.88 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Montage und Versand', owner: 'u35', sub: { fracht: 118000, inst: 4000, sonst: 9000 }, f: 1.1 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Einkauf und Arbeitsvorbereitung', owner: 'u34', sub: { vormat: 3460000, fremd: 330000, bezug: 64000 }, f: 0.99 },
        { id: 'k500', art: 'kst', code: 'KST 500', name: 'Vertrieb', owner: 'u34', sub: { mark: 15000, reise: 14000, sonst: 4000 }, f: 0.8 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u34', sub: { it: 26000, beratung: 34000, sonst: 21000 }, f: 0.95 },
        { id: 'p2604', art: 'proj', code: 'P-2604', name: 'Fassade Siegen-Weidenau (Großauftrag)', owner: 'u34', sub: { vormat: 290000, fremd: 52000 }, w: [0, 0, 0, 0, 0, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.25], f: 1.0, kost1: '400', lief: { vormat: [['Aluminium Werke Rheinland GmbH', 'Fassadenprofile Serie FA-50']], fremd: [['Pulverbeschichtung Sauer KG', 'Pulverbeschichtung RAL 7016']] } },
        { id: 'p2608', art: 'proj', code: 'P-2608', name: 'Biegeanlage für Profile (Investition)', owner: 'u35', sub: { invest: 120000 }, w: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], f: 0, kost1: '100' }
      ],
      bestell: [
        ['B-26-5102', 'k400', 'vormat', 'Aluminium Werke Rheinland GmbH', 'Strangpressprofile EN AW-6060, 9 t', 44100],
        ['B-26-5107', 'k400', 'fremd', 'Eloxalwerk Iserlohn GmbH', 'Eloxieren E6/EV1, Charge Dezember', 9600],
        ['B-26-5110', 'k300', 'fracht', 'Spedition Siegerland Logistik', 'Teilladungen Dezember', 8700],
        ['B-26-5098', 'p2604', 'vormat', 'Aluminium Werke Rheinland GmbH', 'Fassadenprofile Serie FA-50, zweiter Abruf', 61500]
      ],
      anfragen: [
        { id: 'A-0301', status: 'freigegeben', budget: 'k200', ka: 'inst', text: 'Spannbacken und Fräser für Fassadenprofile', lieferant: 'Maschinenservice Kuhlmann', betrag: 3800, vert: '1', von: 'Sandra Elsner (Fertigung)', am: '19.11.2026 07:50', schritte: [{ wer: 'u35', am: '19.11.2026 09:10', ok: true }] },
        { id: 'A-0302', status: 'abgelehnt', budget: 'k500', ka: 'mark', text: 'Messestand BAU München, Gemeinschaftsstand', lieferant: 'Messebau Lohmann GmbH', betrag: 14800, vert: '1', von: 'Vertrieb Innendienst', am: '21.11.2026 10:30', schritte: [{ wer: 'u34', am: '21.11.2026 16:05', ok: false, grund: 'Nicht in der aktuellen Lage; Kundenbesuche statt Messe.' }] },
        { id: 'A-0303', status: 'offen', budget: 'k400', ka: 'vormat', text: 'Lagerprofile Serie FS-70 auf Vorrat', lieferant: 'Aluminium Werke Rheinland GmbH', betrag: 18200, vert: '1', von: 'Einkauf', am: '01.12.2026 08:20', schritte: [] },
        { id: 'A-0304', status: 'offen', budget: 'k600', ka: 'beratung', text: 'Begleitung Bankgespräch und 13-Wochen-Plan', lieferant: 'Muster Revision WPG mbH', betrag: 6500, vert: '1', von: 'Bernd Kowalski (Geschäftsführung)', am: '02.12.2026 18:10', schritte: [] }
      ],
      lief: {
        vormat: [['Aluminium Werke Rheinland GmbH', 'Strangpressprofile'], ['Stahlrohr Handel Hagen KG', 'Präzisionsstahlrohre'], ['Blechcenter Ruhr GmbH', 'Aluminiumbleche']],
        fremd: [['Eloxalwerk Iserlohn GmbH', 'Eloxieren'], ['Pulverbeschichtung Sauer KG', 'Pulverbeschichtung']],
        bezug: [['Spedition Siegerland Logistik', 'Eingangsfracht']],
        energie: [['Stadtwerke Siegen', 'Strom, Abschlag']],
        inst: [['Maschinenservice Kuhlmann', 'Wartung Bearbeitungszentren'], ['Sägetechnik Brenner GmbH', 'Sägeblätter und Service']],
        fracht: [['Spedition Siegerland Logistik', 'Ausgangsfracht Teilladungen'], ['Paketdienst West', 'Paketversand']],
        mark: [['Druckerei Linnepe', 'Profilkatalog']],
        reise: [['Reisekostenabrechnung', 'Kundenbesuche Außendienst']],
        it: [['IT-Service Siegen', 'IT-Betreuung'], ['Softwarehaus Sieger GmbH', 'ERP-Pflege']],
        beratung: [['Muster Revision WPG mbH', 'Prüfung Jahresabschluss'], ['Zertifizierungsstelle Westfalen', 'Werkseigene Produktionskontrolle']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Arbeitsschutz Becker GmbH', 'Arbeitsschutzkleidung']],
        invest: [['Biegetechnik Olpe GmbH', 'Biegeanlage, Anzahlung']]
      },
      obligo: [
        { kst: '400', ka: 'vormat', lieferant: 'Aluminium Werke Rheinland GmbH', art: 'Rechnung', nr: 'RE-AWR-26-6012', datum: '2026-10-28', faellig: '2026-11-27', netto: 46300, ust: 19, status: 'frei', quelle: 'Candis', text: 'Strangpressprofile September, zweite Mahnung' },
        { kst: '400', ka: 'vormat', lieferant: 'Aluminium Werke Rheinland GmbH', art: 'Rechnung', nr: 'RE-AWR-26-6188', bezug: 'B-26-5102', datum: '2026-11-26', faellig: '2026-12-26', netto: 44100, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Strangpressprofile EN AW-6060, 9 t' },
        { kst: '400', ka: 'fremd', lieferant: 'Eloxalwerk Iserlohn GmbH', art: 'Rechnung', nr: 'RE-26-11-341', datum: '2026-11-21', faellig: '2026-12-05', netto: 9150, ust: 19, status: 'gebucht', periode: '2026-11', quelle: 'Candis', text: 'Eloxieren, Charge November' },
        { kst: '300', ka: 'fracht', lieferant: 'Spedition Siegerland Logistik', art: 'Rechnung', nr: 'SSL-26-2201', datum: '2026-11-30', faellig: '2026-12-14', netto: 10240, ust: 19, status: 'freigabe', quelle: 'Candis', text: 'Ausgangsfrachten November' },
        { kst: '200', ka: 'inst', lieferant: 'Maschinenservice Kuhlmann', art: 'Rechnung', nr: 'RE-K-3402', bezug: 'A-0301', datum: '2026-11-27', faellig: '2026-12-11', netto: 3800, ust: 19, status: 'frei', quelle: 'Candis', text: 'Spannbacken und Fräser' },
        { proj: 'P-2604', kst: '400', ka: 'vormat', lieferant: 'Aluminium Werke Rheinland GmbH', art: 'Bestellung', nr: 'BE-C-0611', bezug: 'B-26-5098', datum: '2026-11-24', liefer: '2026-12-15', ziel: 30, netto: 61500, ust: 19, status: 'bestellt', quelle: 'Candis', text: 'Fassadenprofile Serie FA-50, zweiter Abruf' },
        { kst: '600', ka: 'beratung', lieferant: 'Muster Revision WPG mbH', art: 'Rechnung', nr: 'MRW-2026-0431', datum: '2026-11-25', faellig: '2026-12-09', netto: 7800, ust: 19, status: 'frei', quelle: 'Candis', text: 'Abschlag Prüfung Jahresabschluss 2026' }
      ],
      anlagen: [
        { anfrage: 'A-0304', id: 'M-wb-A0304-1', name: 'Angebot MRW-AN-2026-118 Muster Revision.pdf', art: 'angebot', von: 'Bernd Kowalski (Geschäftsführung)', am: '02.12.2026 18:05', firma: 'Muster Revision WPG mbH', nr: 'MRW-AN-2026-118', ort: 'Siegen, 02.12.2026', an: 'Muster Aluminiumsysteme GmbH, Geschäftsführung', pos: [['13-Wochen-Liquiditätsplan mit Maßnahmen, Durchsicht', 3900], ['Vorbereitung und Teilnahme Bankgespräch', 2600]], lieferung: 'Leistungszeitraum: Dezember 2026 und Januar 2027 · Zahlungsziel 14 Tage netto' }
      ]
    },

    sa: {
      quelle: 'Export Handwerkersoftware und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 3000, ueber: 'gf', eskal: 3, angebot: 3000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Heizung und Wärmepumpen', owner: 'u42', sub: { mat: 168000, werkz: 5000, sonst: 2500 }, f: 0.86 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Badsanierung', owner: 'u42', sub: { mat: 96000, sub: 31000, werkz: 2500 }, f: 1.05 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Kundendienst', owner: 'u42', sub: { mat: 52000, kfz: 11000, werkz: 3000 }, f: 0.84 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Fahrzeuge und Lager', owner: 'u43', sub: { kfz: 46000, werkz: 4000, sonst: 3500 }, f: 0.9 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Büro', owner: 'u43', sub: { it: 8500, mark: 9000, sonst: 13000 }, f: 0.82 },
        { id: 'p2603', art: 'proj', code: 'B-2603', name: 'Mehrfamilienhaus Attendorn, Heizungstausch', owner: 'u42', sub: { mat: 74000, sub: 9000 }, w: [0, 0, 0, 0, 0.08, 0.12, 0.15, 0.15, 0.15, 0.1, 0.2, 0.05], f: 0.95, kost1: '100', lief: { mat: [['Haustechnik Großhandel Südwestfalen', 'Wärmepumpen und Heizungsmaterial Attendorn']] } },
        { id: 'p2610', art: 'proj', code: 'B-2610', name: 'Arztpraxis Lennestadt, Sanitär', owner: 'u42', sub: { mat: 28000, sub: 12000 }, w: [0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.4, 0.3, 0.1], f: 0.85, kost1: '200', lief: { mat: [['Sanitär Großhandel Olpe', 'Sanitärobjekte Arztpraxis']], sub: [['Fliesen Becker GmbH', 'Fliesenarbeiten Arztpraxis (§ 13b UStG)']] } }
      ],
      bestell: [
        ['B-26-0611', 'p2603', 'mat', 'Haustechnik Großhandel Südwestfalen', 'Luft-Wasser-Wärmepumpe 16 kW mit Speicher', 14800],
        ['B-26-0615', 'k200', 'mat', 'Sanitär Großhandel Olpe', 'Badmöbel und Armaturen für 2 Bäder', 6200],
        ['B-26-0618', 'p2610', 'sub', 'Fliesen Becker GmbH', 'Fliesenarbeiten Arztpraxis, zweiter Abschnitt', 5400],
        ['B-26-0620', 'k400', 'kfz', 'Autohaus Lennestadt', 'Winterreifen und Inspektion, 3 Fahrzeuge', 2900]
      ],
      anfragen: [
        { id: 'A-0401', status: 'freigegeben', budget: 'k300', ka: 'werkz', text: 'Lecksuchgerät für den Kundendienst', lieferant: 'Werkzeughandel Sauerland', betrag: 1900, vert: '1', von: 'Dennis Kaiser (Kundendienst)', am: '18.11.2026 07:30', schritte: [{ wer: 'u42', am: '18.11.2026 19:05', ok: true }] },
        { id: 'A-0402', status: 'offen', budget: 'k100', ka: 'werkz', text: 'Pressmaschine mit Backensatz', lieferant: 'Werkzeughandel Sauerland', betrag: 3900, vert: '1', von: 'Stefan Wurm (Obermonteur)', am: '30.11.2026 06:55', schritte: [] },
        { id: 'A-0403', status: 'offen', budget: 'k600', ka: 'it', text: 'Tablet-Lizenzen für die mobile Zeiterfassung', lieferant: 'Handwerkersoftware Service', betrag: 1400, vert: '1', von: 'Laura Becker (Büro)', am: '02.12.2026 10:15', schritte: [] }
      ],
      lief: {
        mat: [['Haustechnik Großhandel Südwestfalen', 'Heizungsmaterial'], ['Sanitär Großhandel Olpe', 'Sanitärmaterial']],
        sub: [['Fliesen Becker GmbH', 'Fliesenarbeiten (§ 13b UStG)'], ['Elektro Schmelzer GmbH', 'Elektroanschluss Wärmepumpe (§ 13b UStG)']],
        werkz: [['Werkzeughandel Sauerland', 'Werkzeuge'], ['Gerätevermietung Bigge', 'Mietgeräte']],
        kfz: [['Autohaus Lennestadt', 'Wartung Servicefahrzeuge'], ['Tankstelle Kirchhundem', 'Kraftstoff']],
        mark: [['Druckerei Linnepe', 'Flyer und Fahrzeugbeschriftung']],
        it: [['Handwerkersoftware Service', 'Softwarepflege']],
        sonst: [['Bürobedarf Thiele', 'Büromaterial'], ['Muster Steuerberatung Hagedorn und Partner mbB', 'Buchhaltung und Lohn'], ['Entsorgung Lennetal', 'Bauschutt und Altgeräte']]
      },
      obligo: [
        { proj: 'B-2603', kst: '100', ka: 'mat', lieferant: 'Haustechnik Großhandel Südwestfalen', art: 'Rechnung', nr: 'HG-26-302877', bezug: 'B-26-0611', datum: '2026-11-25', faellig: '2026-12-25', netto: 14800, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Wärmepumpe 16 kW mit Speicher' },
        { kst: '200', ka: 'mat', lieferant: 'Sanitär Großhandel Olpe', art: 'Rechnung', nr: 'SGO-556901', bezug: 'B-26-0615', datum: '2026-11-27', faellig: '2026-12-11', netto: 6200, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Badmöbel und Armaturen' },
        { proj: 'B-2610', kst: '200', ka: 'sub', lieferant: 'Fliesen Becker GmbH', art: 'Rechnung', nr: 'FB-26-0402', datum: '2026-11-20', faellig: '2026-12-04', netto: 6600, ust: 0, status: 'gebucht', periode: '2026-11', quelle: 'Rechnungseingang', text: 'Fliesenarbeiten Arztpraxis, erster Abschnitt (§ 13b UStG)' },
        { kst: '300', ka: 'werkz', lieferant: 'Werkzeughandel Sauerland', art: 'Rechnung', nr: 'WS-26-9104', bezug: 'A-0401', datum: '2026-11-24', faellig: '2026-12-08', netto: 1900, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Lecksuchgerät' },
        { kst: '400', ka: 'kfz', lieferant: 'Tankstelle Kirchhundem', art: 'Rechnung', nr: 'TK-2611-B', datum: '2026-11-30', faellig: '2026-12-10', netto: 1840, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Kraftstoff November' },
        { kst: '600', ka: 'sonst', lieferant: 'Muster Steuerberatung Hagedorn und Partner mbB', art: 'Rechnung', nr: 'MSH-2026-1183', datum: '2026-11-28', faellig: '2026-12-12', netto: 1450, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Finanzbuchhaltung und Lohn November' }
      ],
      anlagen: [
        { anfrage: 'A-0402', id: 'M-sa-A0402-1', name: 'Angebot 26-2219 Werkzeughandel Sauerland.pdf', art: 'angebot', von: 'Stefan Wurm (Obermonteur)', am: '30.11.2026 06:52', firma: 'Werkzeughandel Sauerland', nr: '26-2219', ort: 'Meschede, 29.11.2026', an: 'Muster Bad und Wärme GmbH, Montage', pos: [['Akku-Pressmaschine mit 2 Akkus', 2650], ['Backensatz 15–35 mm, 5 Backen', 1250]], lieferung: 'Lieferzeit: ab Lager, 3 Werktage · Zahlungsziel 14 Tage netto' }
      ]
    },

    sb: {
      quelle: 'Export Warenwirtschaft und Rechnungseingang (Musterdaten)',
      regeln: { warn: 90, grenze: 100, stufe2: 6000, ueber: 'gf', eskal: 3, angebot: 6000 },
      budgets: [
        { id: 'k100', art: 'kst', code: 'KST 100', name: 'Eigener Shop', owner: 'u45', sub: { werb: 215000, it: 26000 }, f: 0.95 },
        { id: 'k200', art: 'kst', code: 'KST 200', name: 'Marktplätze', owner: 'u45', sub: { werb: 70000, markt: 158000 }, f: 0.86 },
        { id: 'k300', art: 'kst', code: 'KST 300', name: 'Lager und Versand', owner: 'u45', sub: { fracht: 236000, retoure: 61000, verp: 39000 }, f: 1.06 },
        { id: 'k400', art: 'kst', code: 'KST 400', name: 'Einkauf und Sortiment', owner: 'u44', sub: { ware: 1310000, bezug: 118000 }, f: 0.88 },
        { id: 'k600', art: 'kst', code: 'KST 600', name: 'Verwaltung', owner: 'u44', sub: { it: 36000, sonst: 26000 }, f: 0.84 },
        { id: 'p2606', art: 'proj', code: 'P-2606', name: 'Weihnachtssortiment 2026', owner: 'u45', sub: { ware: 180000, werb: 30000 }, w: [0, 0, 0, 0, 0, 0, 0, 0.1, 0.25, 0.3, 0.3, 0.05], f: 0.88, kost1: '400', lief: { ware: [['Deko Import Rotterdam B.V.', 'Weihnachtsdekoration']] } },
        { id: 'p2611', art: 'proj', code: 'P-2611', name: 'Neuer Shop auf Marktplatz-Schnittstelle', owner: 'u44', sub: { software: 32000, it: 6000 }, w: [0, 0, 0, 0, 0, 0, 0.2, 0.2, 0.2, 0.2, 0.1, 0.1], f: 0.92, kost1: '100' }
      ],
      bestell: [
        ['B-26-7104', 'k400', 'ware', 'Textilwerk Anatolia A.Ş.', 'Kissenhüllen und Plaids, 1 Container', 31200],
        ['B-26-7109', 'p2606', 'ware', 'Deko Import Rotterdam B.V.', 'Weihnachtsdekoration, Nachorder', 12400],
        ['B-26-7111', 'k300', 'verp', 'Verpackung Lennetal GmbH', 'Versandkartons und Füllmaterial', 5600]
      ],
      anfragen: [
        { id: 'A-0501', status: 'freigegeben', budget: 'k100', ka: 'werb', text: 'Zusatzbudget Suchmaschinenwerbung Black Week', lieferant: 'Agentur Klickwerk', betrag: 6500, vert: '1', von: 'Tim Albers (Marketing)', am: '17.11.2026 09:40', schritte: [{ wer: 'u44', am: '17.11.2026 12:10', ok: true }] },
        { id: 'A-0502', status: 'offen', budget: 'k300', ka: 'fracht', text: 'Zweite Spedition für Sperrgut (Testmonat)', lieferant: 'Spedition Sauerland Express', betrag: 4200, vert: '1', von: 'Lager', am: '28.11.2026 15:05', schritte: [] },
        { id: 'A-0503', status: 'offen', budget: 'k400', ka: 'ware', text: 'Vororder Frühjahrskollektion Leinen', lieferant: 'Home Fabrics Portugal Lda.', betrag: 27800, vert: '1', von: 'Nina Hartmann (Geschäftsführung)', am: '02.12.2026 11:20', schritte: [] }
      ],
      lief: {
        ware: [['Textilwerk Anatolia A.Ş.', 'Heimtextilien'], ['Home Fabrics Portugal Lda.', 'Bettwäsche und Leinen'], ['Deko Import Rotterdam B.V.', 'Dekoration']],
        bezug: [['Spedition Lennetal Logistik', 'Fracht und Zoll']],
        werb: [['Agentur Klickwerk', 'Suchmaschinenwerbung'], ['Meta Platforms Ireland', 'Werbung Social Media']],
        markt: [['Amazon EU S.à r.l.', 'Verkaufsgebühren'], ['OTTO Market', 'Provision']],
        fracht: [['DHL Paket', 'Paketversand'], ['Spedition Sauerland Express', 'Sperrgut']],
        retoure: [['DHL Paket', 'Retourenlabels']],
        verp: [['Verpackung Lennetal GmbH', 'Versandkartons']],
        it: [['Shopsoftware Nord GmbH', 'Shop-Lizenz'], ['IT-Service Olpe', 'IT-Betreuung']],
        sonst: [['Muster Steuerberatung Hagedorn und Partner mbB', 'Buchhaltung und Jahresabschluss'], ['Bürobedarf Thiele', 'Büromaterial']],
        software: [['Shopsoftware Nord GmbH', 'Schnittstelle Marktplätze']]
      },
      obligo: [
        { kst: '400', ka: 'ware', lieferant: 'Textilwerk Anatolia A.Ş.', art: 'Rechnung', nr: 'TA-2026-3381', bezug: 'B-26-7104', datum: '2026-11-22', faellig: '2026-12-22', netto: 31200, ust: 0, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Kissenhüllen und Plaids (Einfuhr, Einfuhrumsatzsteuer gesondert)' },
        { proj: 'P-2606', kst: '400', ka: 'ware', lieferant: 'Deko Import Rotterdam B.V.', art: 'Rechnung', nr: 'DIR-88214', bezug: 'B-26-7109', datum: '2026-11-26', faellig: '2026-12-10', netto: 12400, ust: 0, status: 'frei', quelle: 'Rechnungseingang', text: 'Weihnachtsdekoration, Nachorder (innergemeinschaftlicher Erwerb)' },
        { kst: '100', ka: 'werb', lieferant: 'Agentur Klickwerk', art: 'Rechnung', nr: 'AK-26-1130', bezug: 'A-0501', datum: '2026-11-30', faellig: '2026-12-14', netto: 6500, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Suchmaschinenwerbung Black Week' },
        { kst: '300', ka: 'fracht', lieferant: 'DHL Paket', art: 'Rechnung', nr: 'DHL-11-2026-58201', datum: '2026-11-30', faellig: '2026-12-15', netto: 24800, ust: 19, status: 'freigabe', quelle: 'Rechnungseingang', text: 'Paketversand November' },
        { kst: '300', ka: 'verp', lieferant: 'Verpackung Lennetal GmbH', art: 'Bestellung', nr: 'BE-26-0442', bezug: 'B-26-7111', datum: '2026-11-28', liefer: '2026-12-09', ziel: 30, netto: 5600, ust: 19, status: 'bestellt', quelle: 'Warenwirtschaft', text: 'Versandkartons und Füllmaterial' },
        { kst: '600', ka: 'sonst', lieferant: 'Muster Steuerberatung Hagedorn und Partner mbB', art: 'Rechnung', nr: 'MSH-2026-1191', datum: '2026-11-28', faellig: '2026-12-12', netto: 2100, ust: 19, status: 'frei', quelle: 'Rechnungseingang', text: 'Finanzbuchhaltung November' }
      ],
      anlagen: [
        { anfrage: 'A-0503', id: 'M-sb-A0503-1', name: 'Angebot HF-2026-0912 Home Fabrics Portugal.pdf', art: 'angebot', von: 'Nina Hartmann (Geschäftsführung)', am: '02.12.2026 11:18', firma: 'Home Fabrics Portugal Lda.', nr: 'HF-2026-0912', ort: 'Guimarães, 01.12.2026', an: 'Muster Wohnen Online GmbH, Einkauf', ust: 0, pos: [['Leinen-Bettwäsche, 4 Farben, 1.200 Garnituren', 22800], ['Leinen-Tischdecken, 600 Stück', 5000]], lieferung: 'Lieferung: Februar 2027, frei Lager Olpe · Zahlungsziel 60 Tage netto' }
      ]
    }

  };
  // Musterdaten laufen mit dem Kalender mit (zeit.js): Datumsangaben, Monate und Monatsnamen in Texten
  window.DELTA_ZEIT.verschiebe(window.DELTA_BUDGETS);
})();
