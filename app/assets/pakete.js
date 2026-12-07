/* Delta – Branchenpakete als Daten.
   Ein Paket beschreibt, was eine Branche vom gemeinsamen Finanzkern unterscheidet:
   Kontenplan, Partner, Saison, Bilanz- und Zahlungsstruktur, Vergleichswerte, Datenreihen (Treiber) und
   Branchenkennzahlen. Die Kennzahlen sind Formeln über Datenreihen, BWA-Zeilen und Konten – als Text, nicht als Code.
   Mandanten wählen ein Paket (MANDANTEN[].pk in data.js). Alle Zahlen fiktiv.
   risiko (optional): nichtAnwendbar = Frühwarn-Kennzahlen, die für die Branche nicht passen (mit Begründung; zählen nicht
   für das Segment), namen = andere Bezeichnungen (z. B. Wareneinsatzquote), sammel = Teile von Partnernamen für
   Sammelkonten (Kasse, Karten, Zahlungsdienste), die beim größten Kunden nicht als Kunde zählen.
   budget: Bezeichnungen von KOST1/KOST2 (Einzahl, Mehrzahl) und Kostenarten der Budgets [Name, Sachkonto, Liquiditätskategorie];
   die Musterbudgets der Mandanten stehen in budgetdaten.js. */
(function () {
  'use strict';

  // =====================================================================
  // Formeln: eigener kleiner Parser mit fester Funktionsliste, nie eval.
  //   Zahlen (Punkt als Dezimaltrenner), Namen, + − * /, Klammern, max(a; b), min(a; b)
  //   Namen: Datenreihe (z. B. gutmenge) · b_<BWA-Zeile> (b_ums) · k<Konto> (k5900) · MONATE · TAGE
  // =====================================================================
  const FUNKTIONEN = { max: Math.max, min: Math.min };
  function zerlegen(src) {
    const t = [], re = /\s*(?:(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*\/();]))/y;
    let m; re.lastIndex = 0;
    while (re.lastIndex < src.length) {
      const pos = re.lastIndex; m = re.exec(src);
      if (!m) { if (/^\s*$/.test(src.slice(pos))) break; throw new Error('Formel: unbekanntes Zeichen an Stelle ' + (pos + 1) + ' in „' + src + '“'); }
      t.push(m[1] != null ? { z: +m[1] } : m[2] != null ? { n: m[2] } : { o: m[3] });
    }
    return t;
  }
  function parse(src) {
    const t = zerlegen(src); let p = 0;
    const ist = (o) => t[p] && t[p].o === o;
    const erwarte = (o) => { if (!ist(o)) throw new Error('Formel: „' + o + '“ erwartet in „' + src + '“'); p++; };
    function summe() { let a = produkt(); while (ist('+') || ist('-')) { const o = t[p++].o; a = { o, a, b: produkt() }; } return a; }
    function produkt() { let a = faktor(); while (ist('*') || ist('/')) { const o = t[p++].o; a = { o, a, b: faktor() }; } return a; }
    function faktor() {
      const x = t[p];
      if (!x) throw new Error('Formel: unvollständig „' + src + '“');
      if (x.o === '-') { p++; return { o: 'neg', a: faktor() }; }
      if (x.o === '(') { p++; const a = summe(); erwarte(')'); return a; }
      if (x.z != null) { p++; return { z: x.z }; }
      if (x.n != null) {
        p++;
        if (ist('(')) {
          if (!FUNKTIONEN[x.n]) throw new Error('Formel: unbekannte Funktion „' + x.n + '“ in „' + src + '“');
          p++; const arg = [summe()]; while (ist(';')) { p++; arg.push(summe()); } erwarte(')');
          return { f: x.n, arg };
        }
        return { n: x.n };
      }
      throw new Error('Formel: unerwartetes „' + x.o + '“ in „' + src + '“');
    }
    const baum = summe();
    if (p < t.length) throw new Error('Formel: Rest nicht lesbar in „' + src + '“');
    return baum;
  }
  // rechnet den Baum; hole(name) liefert den Wert eines Namens
  function rechne(b, hole) {
    if (b.z != null) return b.z;
    if (b.n != null) return hole(b.n);
    if (b.f) return FUNKTIONEN[b.f].apply(null, b.arg.map((x) => rechne(x, hole)));
    if (b.o === 'neg') return -rechne(b.a, hole);
    const x = rechne(b.a, hole), y = rechne(b.b, hole);
    return b.o === '+' ? x + y : b.o === '-' ? x - y : b.o === '*' ? x * y : y === 0 ? NaN : x / y;
  }
  function namen(b, out) {
    out = out || [];
    if (b.n != null) { if (!out.includes(b.n)) out.push(b.n); }
    else if (b.f) b.arg.forEach((x) => namen(x, out));
    else if (b.o) { namen(b.a, out); if (b.b) namen(b.b, out); }
    return out;
  }
  const BAUM = {};
  const formel = { parse: (src) => BAUM[src] || (BAUM[src] = parse(src)), rechne, namen };

  // =====================================================================
  // Kurzschreibweisen für die Definitionen
  // =====================================================================
  // Datenreihe: T(Schlüssel, Bezeichnung, Einheit, { art, dim, basis, skal, saison, abw, streu, aus, f, fIst, anteil, werte, nk, rhythmus, vorlage })
  //   art: fluss (Summe im Zeitraum) · bestand (Durchschnitt) · stamm (fester Wert)
  //   aus: { bwa: 'ums' } · { konten: ['5100'] } · { treiber: 'menge' } – sonst basis = Planwert je Monat
  //   f / fIst: Faktor auf die Quelle (Plan / Ist), Zahl oder je Dimensionswert · abw: Ist gegenüber Plan · streu: Zufallsanteil
  const T = (key, name, einheit, o) => Object.assign({ key, name, einheit, art: 'fluss', rhythmus: 'monatlich', nk: 0 }, o);
  // Kennzahl: KZ(id, Bezeichnung, Formel, Formel in Worten, Einheit, Nachkommastellen, Richtung, Branche, [Ziel von, bis], Text, Reaktion, Zusatz)
  const KZ = (id, name, f, worte, einheit, dez, dir, bra, ziel, text, reaktion, o) => Object.assign({ id, name, formel: f, worte, einheit, dez, dir, bra, ziel, text, reaktion, potArt: 'Betrieb' }, o);

  const ST_SPK = { id: 'spk', name: 'Sparkasse Olpe', iban: 'DE12 4625 0049 •••• 4711', anteil: 0.68 };
  const ST_VB = { id: 'vb', name: 'Volksbank Südwestfalen', iban: 'DE87 4476 1534 •••• 0815', anteil: 0.32 };

  const PAKETE = {};

  // =====================================================================
  // Fertigung Metall (Hersteller) – Kontenplan und Struktur stehen als Standard in data.js
  // =====================================================================
  PAKETE.metall = {
    name: 'Fertigung Metall', kurz: 'Fertigung',
    // Budgets: Bezeichnungen von KOST1/KOST2, Kostenarten [Name, Sachkonto, Kategorie der Liquiditätsplanung]
    budget: { kst: ['Kostenstelle', 'Kostenstellen'], proj: ['Projekt', 'Projekte'],
      ka: { mat: ['Material und Zukaufteile', '5100', 'lieferanten'], fremd: ['Fremdleistungen', '5900', 'lieferanten'], inst: ['Instandhaltung und Werkzeuge', '6450'], energie: ['Energie', '5190'], it: ['IT und Software', '6495'], reise: ['Reisen und Fahrzeuge', '6650'], mark: ['Marketing und Messen', '6600'], sonst: ['Sonstige Sachkosten', '6300'], invest: ['Investitionen', '0440', 'invest'] } },
    gruppe: ['Fertigung', 'Wo begrenzt der Betrieb Ergebnis und Lieferfähigkeit?'],
    quelle: 'Betriebsdaten aus ERP-Abfrage 12 und BDE', vorlage: 'Delta-Importvorlage-Betriebsdaten.xlsx',
    dimensionen: { fb: { name: 'Fertigungsbereich', werte: ['Laserzuschnitt', 'Stanzen und Biegen', 'Schweißerei', 'Montage'] } },
    favs: ['roh', 'ebitda', 'dso', 'liq2', 'oee', 'aus'],
    treiber: [
      T('belegungszeit', 'Belegungszeit', 'h', { dim: 'fb', basis: 5200, skal: 1, saison: 1, streu: 0.03, anteil: [0.22, 0.26, 0.34, 0.18] }),
      T('laufzeit', 'Laufzeit', 'h', { dim: 'fb', aus: { treiber: 'belegungszeit' }, f: 0.8, fIst: [0.77, 0.79, 0.78, 0.8], streu: 0.02 }),
      T('ruestzeit', 'Rüstzeit', 'h', { dim: 'fb', aus: { treiber: 'belegungszeit' }, f: 0.09, fIst: [0.1, 0.135, 0.11, 0.07], streu: 0.05 }),
      T('sollzeit', 'Soll-Zeit der produzierten Menge', 'h', { dim: 'fb', aus: { treiber: 'laufzeit' }, f: 0.93, fIst: [0.91, 0.9, 0.905, 0.92], streu: 0.015 }),
      T('menge', 'Produzierte Menge', 'Stk', { dim: 'fb', basis: 206800, skal: 1, saison: 1, streu: 0.04, anteil: [0.3, 0.38, 0.2, 0.12], rhythmus: 'wöchentlich' }),
      T('gutmenge', 'Gutmenge', 'Stk', { dim: 'fb', aus: { treiber: 'menge' }, f: 0.975, fIst: [0.972, 0.958, 0.966, 0.981], streu: 0.006, rhythmus: 'wöchentlich' }),
      T('fertigungsstunden', 'Fertigungsstunden (auf Aufträge gebucht)', 'h', { dim: 'fb', basis: 5040, skal: 1, saison: 1, abw: 0.045, streu: 0.03, anteil: [0.2, 0.25, 0.37, 0.18] }),
      T('anwesenheitsstunden', 'Anwesenheitsstunden Fertigung', 'h', { dim: 'fb', basis: 6150, skal: 1, saison: 1, abw: 0.075, streu: 0.02, anteil: [0.2, 0.25, 0.37, 0.18] }),
      T('pos_geliefert', 'Gelieferte Positionen', 'Pos', { basis: 1240, skal: 1, saison: 1, streu: 0.05 }),
      T('pos_termintreu', 'Davon termingerecht', 'Pos', { aus: { treiber: 'pos_geliefert' }, f: 0.95, fIst: 0.91, streu: 0.02 }),
      T('auftragseingang', 'Auftragseingang', '{W}', { basis: 1040000, skal: 1, saison: 1, abw: -0.03, streu: 0.12 }),
      T('auftragsbestand', 'Auftragsbestand', '{W}', { art: 'bestand', basis: 2668000, skal: 1, abw: -0.04, streu: 0.05 })
    ],
    kennzahlen: [
      KZ('oee', 'OEE Engpassanlagen', 'laufzeit / belegungszeit * (sollzeit / laufzeit) * (gutmenge / menge) * 100', 'Verfügbarkeit × Leistung × Qualität', ' %', 0, 1, 70, [65, 85],
        'Gesamtanlageneffektivität aus Betriebsdaten: Laufzeit / Belegungszeit × Soll-Zeit / Laufzeit × Gutmenge / Menge.', 'Stillstände und Rüstzeiten an der Engpassanlage auswerten.'),
      KZ('aus', 'Ausschussquote', '(menge - gutmenge) / menge * 100', 'Ausschussmenge / Gesamtmenge × 100', ' %', 1, -1, 2.8, [0, 2.5],
        'Anteil fehlerhafter Teile aus Betriebsdaten.', 'Fehlerarten nach Linie und Artikel auswerten, Sofortmaßnahme festlegen.', { potArt: 'Ergebnis', pot: 75000 }),
      KZ('lt', 'Liefertreue', 'pos_termintreu / pos_geliefert * 100', 'Termintreue Positionen / alle Positionen × 100', ' %', 0, 1, 93, [95, 100],
        'Anteil termingerecht gelieferter Positionen.', 'Terminverzug nach Ursache trennen: Material, Kapazität, Planung.'),
      KZ('prod', 'Arbeitsproduktivität', 'gutmenge / fertigungsstunden', 'Gutmenge / Fertigungsstunden', ' Stk/h', 1, 1, 37.5, [38, 50],
        'Stück je Fertigungsstunde aus Betriebsdaten.', 'Stillstände, Rüstaufwand und Personaleinsatz prüfen.'),
      KZ('rg', 'Rüstgrad', 'ruestzeit / belegungszeit * 100', 'Rüstzeit / Belegungszeit × 100', ' %', 1, -1, 10, [5, 10],
        'Anteil der Belegungszeit, der auf das Rüsten entfällt.', 'Losgrößen, Reihenfolge und Rüstabläufe je Bereich prüfen.'),
      KZ('pq', 'Produktivität der Stunden', 'fertigungsstunden / anwesenheitsstunden * 100', 'Fertigungsstunden / Anwesenheitsstunden × 100', ' %', 1, 1, 80, [80, 90],
        'Anteil der Anwesenheit, der auf Aufträge gebucht ist.', 'Nicht verrechnete Zeiten nach Ursache trennen: Warten, Nacharbeit, Hilfstätigkeiten.'),
      KZ('wsh', 'Wertschöpfung je Fertigungsstunde', '(b_gl - b_mat) / fertigungsstunden', '(Gesamtleistung − Materialaufwand) / Fertigungsstunden', ' {W}/h', 1, 1, 98, [95, 130],
        'Rohertrag je auf Aufträge gebuchter Stunde.', 'Preise, Materialeinsatz und Stundenverbrauch je Produktgruppe gegen die Kalkulation prüfen.'),
      KZ('ar', 'Auftragsreichweite', 'auftragsbestand / (b_ums / MONATE)', 'Auftragsbestand / durchschnittlicher Monatsumsatz', ' Monate', 1, 1, 2.4, [2, 4],
        'Für wie viele Monate der Auftragsbestand die Fertigung auslastet.', 'Angebotsbestand und Abrufe der größten Kunden prüfen.'),
      KZ('btb', 'Auftragseingang zu Umsatz', 'auftragseingang / b_ums', 'Auftragseingang / Umsatz', ' x', 2, 1, 1, [0.95, 1.2],
        'Über 1 wächst der Auftragsbestand, unter 1 schrumpft er.', 'Auftragseingang nach Kunden und Produktgruppen zerlegen.')
    ]
  };

  // =====================================================================
  // Weiterverarbeitung (Zukauf und Bearbeitung)
  // =====================================================================
  PAKETE.weiter = {
    name: 'Weiterverarbeitung', kurz: 'Weiterverarbeitung',
    budget: { kst: ['Kostenstelle', 'Kostenstellen'], proj: ['Projekt', 'Projekte'],
      ka: { vormat: ['Vormaterial', '5100', 'lieferanten'], fremd: ['Fremdbearbeitung (Eloxal, Pulver)', '5900', 'lieferanten'], bezug: ['Bezugsnebenkosten', '5800', 'lieferanten'], energie: ['Energie', '5190'], inst: ['Instandhaltung und Werkzeuge', '6450'], fracht: ['Ausgangsfrachten', '6740'], mark: ['Marketing und Messen', '6600'], reise: ['Reisen und Fahrzeuge', '6500'], it: ['IT und Software', '6495'], beratung: ['Beratung und Zertifizierung', '6825'], sonst: ['Sonstige Sachkosten', '6300'], invest: ['Investitionen', '0440', 'invest'] } },
    gruppe: ['Bearbeitung und Einkauf', 'Bleibt genug Wertschöpfung zwischen Einkaufspreis und Verkaufspreis?'],
    quelle: 'Einkaufs-, Bestands- und Auftragsdaten aus dem ERP', vorlage: 'Delta-Importvorlage-Betriebsdaten.xlsx',
    dimensionen: { mg: { name: 'Materialgruppe', werte: ['Aluminiumprofile', 'Stahlrohre', 'Bleche', 'Zukaufteile'] } },
    favs: ['roh', 'ebitda', 'dio', 'liq2', 'mpi', 'wsh'],
    saison: [0.94, 0.98, 1.05, 1.02, 1.0, 1.03, 0.96, 0.84, 1.05, 1.08, 1.04, 0.81],
    konten: [
      ['4400', 'Erlöse 19 % USt', 'ums', 7550000, ['Fensterbau Schauerte GmbH', 'Ladenbau Pieper KG', 'Fassadentechnik Wiese GmbH', 'Messebau Lohmann GmbH', 'Maschinenbau Tigges GmbH', 'Solarmontage Becker KG'], '1200', 0.004],
      ['4125', 'Steuerfreie innergemeinschaftliche Lieferungen', 'ums', 1650000, ['Gevelbouw Janssen B.V.', 'Alu-Systeme Hofer GmbH (AT)'], '1200', 0.02],
      ['4405', 'Erlöse Materialteuerungszuschläge', 'ums', 160000, ['Zuschlag Fensterbau Schauerte GmbH', 'Zuschlag Fassadentechnik Wiese GmbH', 'Zuschlag Ladenbau Pieper KG'], '1200', -0.36],
      ['4720', 'Erlösschmälerungen 19 % USt', 'ums', -110000, ['Skonto Fensterbau Schauerte GmbH', 'Skonto Ladenbau Pieper KG', 'Bonus Fassadentechnik Wiese GmbH'], '1200', 0.04],
      ['4800', 'Bestandsveränderungen fertige und unfertige Erzeugnisse', 'best', 0, ['Inventurabgrenzung'], '1110', 0],
      ['4830', 'Sonstige betriebliche Erträge', 'sbe', 95000, ['Schrotterlöse Aluminium (Metallhandel Kraus)', 'Versicherungserstattung'], '1800', 0.06],
      ['5100', 'Einkauf Vormaterial', 'mat', 5350000, ['Aluminium Service Center Rhein GmbH', 'Profilhandel Westfalen KG', 'Rohrzentrum Siegerland GmbH', 'Blechkontor Hagen GmbH', 'Normteile Sauer KG'], '3300', 0.018],
      ['5900', 'Fremdleistungen (Eloxal, Pulverbeschichtung)', 'mat', 560000, ['Eloxalwerk Lüdenscheid GmbH', 'Pulverbeschichtung Sauer KG'], '3300', 0.02],
      ['5800', 'Bezugsnebenkosten', 'mat', 85000, ['Spedition Hüttemann', 'Paletten und Verpackung Runte'], '3300', 0.03],
      ['5190', 'Energiestoffe Fertigung', 'mat', 120000, ['Stadtwerke Attendorn', 'Gasversorgung Südwestfalen'], '3300', 0.02],
      ['6000', 'Löhne', 'pers', 980000, ['Lohn Zuschnitt', 'Lohn CNC-Bearbeitung', 'Lohn Montage und Versand'], '3720', 0.015],
      ['6020', 'Gehälter', 'pers', 520000, ['Gehalt Verwaltung', 'Gehalt Vertrieb', 'Gehalt Einkauf und Arbeitsvorbereitung'], '3720', 0.004],
      ['6110', 'Gesetzliche soziale Aufwendungen', 'pers', 330000, ['AOK NordWest', 'Techniker Krankenkasse', 'Barmer'], '3740', 0.01],
      ['6130', 'Beiträge Berufsgenossenschaft', 'pers', 28000, ['BG Holz und Metall'], '3300', 0],
      ['6310', 'Miete', 'raum', 156000, ['Gewerbepark Biggetal GmbH'], '1800', 0],
      ['6450', 'Reparaturen und Instandhaltung', 'inst', 78000, ['Sägentechnik Kemper', 'CNC-Service Plettenberg'], '3300', 0.05],
      ['6500', 'Fahrzeugkosten', 'kfz', 42000, ['Autohaus Kühn', 'Tankkarten-Abrechnung'], '3300', 0.02],
      ['6600', 'Werbekosten', 'sonst', 22000, ['Messe Düsseldorf', 'Druckerei Linnepe'], '3300', -0.08],
      ['6740', 'Ausgangsfrachten', 'sonst', 165000, ['Spedition Hüttemann', 'Paketdienst Abrechnung'], '3300', 0.03],
      ['6825', 'Rechts- und Beratungskosten', 'sonst', 38000, ['Steuerberatung Klein und Partner'], '3300', 0],
      ['6300', 'Sonstige betriebliche Aufwendungen', 'sonst', 118000, ['Telekom Deutschland', 'IHK Siegen', 'Bürobedarf Thiele', 'Versicherungskammer'], '3300', -0.01],
      ['6220', 'Abschreibungen auf Sachanlagen', 'afa', 185000, ['AfA lt. Anlagenspiegel'], '0440', 0],
      ['6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'afa', 12000, ['AfA Software lt. Anlagenspiegel'], '0135', 0],
      ['7310', 'Zinsaufwand Darlehen', 'zins', 46000, ['Volksbank Darlehen 2210'], '1800', 0],
      ['7600', 'Körperschaftsteuer und Gewerbesteuer', 'steu', 135000, ['Finanzamt Olpe'], '1800', 0]
    ],
    partnerBank: {
      sonst_ein: ['Metallhandel Kraus (Schrott)', 'Versicherung'], anlagenverkauf: ['Gebrauchtmaschinen Rensing'], kredit_ein: ['Volksbank Südwestfalen'], miete: ['Gewerbepark Biggetal GmbH'],
      betrieb: ['Sägentechnik Kemper', 'Spedition Hüttemann', 'Telekom Deutschland', 'Autohaus Kühn', 'Tankkarten-Abrechnung', 'IHK Siegen', 'BG Holz und Metall', 'Steuerberatung Klein und Partner'],
      invest: ['Sägezentrum Maschinenhandel (fiktiv)', 'CNC-Service Plettenberg'], tilgung: ['Volksbank Darlehen 2210'], zinsen: ['Volksbank Darlehen 2210']
    },
    partnerStamm: {
      'Fensterbau Schauerte GmbH': ['Schmallenberg', 'DE', 'Fensterbau', 412000, '10.12.2026'], 'Ladenbau Pieper KG': ['Arnsberg', 'DE', 'Ladenbau', 268000, '15.12.2026'],
      'Fassadentechnik Wiese GmbH': ['Dortmund', 'DE', 'Fassadenbau', 356000, '12.01.2027'], 'Messebau Lohmann GmbH': ['Köln', 'DE', 'Messebau', 94000, '08.12.2026'],
      'Maschinenbau Tigges GmbH': ['Attendorn', 'DE', 'Maschinenbau', 141000, '18.12.2026'], 'Solarmontage Becker KG': ['Siegen', 'DE', 'Solartechnik', 187000, '14.01.2027'],
      'Gevelbouw Janssen B.V.': ['Eindhoven', 'NL', 'Fassadenbau', 233000, '17.12.2026'], 'Alu-Systeme Hofer GmbH (AT)': ['Wels', 'AT', 'Systembau', 118000, '20.01.2027'],
      'Aluminium Service Center Rhein GmbH': ['Neuss', 'DE', 'Aluminiumprofile', 264000, '07.12.2026'], 'Profilhandel Westfalen KG': ['Hagen', 'DE', 'Aluminiumprofile', 138000, '09.12.2026'],
      'Rohrzentrum Siegerland GmbH': ['Siegen', 'DE', 'Stahlrohre', 96000, '04.12.2026'], 'Blechkontor Hagen GmbH': ['Hagen', 'DE', 'Bleche', 71000, '08.12.2026'], 'Normteile Sauer KG': ['Lüdenscheid', 'DE', 'Zukaufteile', 22000, '03.12.2026'],
      'Eloxalwerk Lüdenscheid GmbH': ['Lüdenscheid', 'DE', 'Oberflächen', 38000, '11.12.2026'], 'Pulverbeschichtung Sauer KG': ['Olpe', 'DE', 'Oberflächen', 19000, '09.12.2026']
    },
    szen: { opt: 'Optimistisch: Auftragseingang +5 %', pess: 'Pessimistisch: Aluminiumpreis +8 %, Zahlungsziele +10 Tage' },
    struktur: {
      ustK: 1.14, ustZ: 0.04, bestAmp: 45000, est: 135000, kredit: 260000, invest: 280000, investName: 'Sägezentrum mit Stangenlader', investText: 'des Sägezentrums', kapital: [250000, 300000], invOkt: 30000, invLfd: 5000, tilgung: 11000,
      verkauf: { '2026-06': 9000, '2027-04': 12000 }, anlage: 1450000, afaMon: 16400, vorr: 1150000, vorrAmp: 110000, vorrPlus: 140000, sonstVG: 120000,
      ek: 1750000, vorjahre: 300000, rst: 240000, bankv: 950000, opLKonten: ['5100', '5900'], banken: [Object.assign({}, ST_VB, { anteil: 0.7 }), { id: 'spk', name: 'Sparkasse Olpe', iban: 'DE12 4625 0049 •••• 3391', anteil: 0.3 }],
      mieteName: 'Miete Halle und Büro', tilgungName: 'Tilgung Darlehen 2210', matKontenText: '5100/5900'
    },
    kz: {
      roh: { bra: 36, ziel: [34, 40] }, ebitda: { bra: 8.5, ziel: [7, 12] }, ebit: { bra: 5.8, ziel: [4.5, 9] }, mat: { bra: 63, ziel: [58, 65], reaktion: 'Einkaufspreise, Ausbeute und Weitergabe der Zuschläge als Treiber trennen.' },
      pkq: { bra: 21, ziel: [17, 23] }, dso: { plan: 52, bra: 48, ziel: [30, 55] }, dio: { plan: 65, bra: 60, ziel: [40, 65], reaktion: 'Vormaterial nach Materialgruppe und Reichweite prüfen, Mindestmengen nachverhandeln.' },
      dpo: { plan: 34, bra: 36 }, ccc: { plan: 83, bra: 72, ziel: [40, 85] }
    },
    personal: [['Zuschnitt und Sägen', 8, 3300, 'Lohn'], ['CNC-Bearbeitung', 11, 3600, 'Lohn'], ['Montage und Versand', 7, 3150, 'Lohn'], ['Aushilfen Versand', 3, 950, 'Lohn', 'aush', 15], ['Auszubildende gewerblich', 3, 1100, 'Lohn', 'azubi'],
      ['Einkauf und Arbeitsvorbereitung', 4, 4500, 'Gehalt'], ['Vertrieb', 3, 5100, 'Gehalt'], ['Verwaltung und Buchhaltung', 3, 4200, 'Gehalt', 'tz', 30], ['Geschäftsführung', 1, 10500, 'Gehalt']],
    treiber: [
      T('bearbeitungsstunden', 'Bearbeitungsstunden (auf Aufträge gebucht)', 'h', { basis: 3020, skal: 1, saison: 1, abw: 0.03, streu: 0.03 }),
      T('anwesenheitsstunden', 'Anwesenheitsstunden Fertigung', 'h', { basis: 3640, skal: 1, saison: 1, abw: 0.05, streu: 0.02 }),
      T('einkauf_ist', 'Einkauf Vormaterial zu Ist-Preisen', '{W}', { dim: 'mg', aus: { konten: ['5100'] }, anteil: [0.46, 0.22, 0.2, 0.12], streu: 0.06, nk: 2, vorlage: 'Einkauf' }),
      T('einkauf_planpreis', 'Einkauf Vormaterial zu Planpreisen (Ist-Menge × Planpreis)', '{W}', { dim: 'mg', aus: { treiber: 'einkauf_ist' }, f: 1, fIst: [1 / 1.047, 1 / 1.018, 1 / 0.994, 1 / 1.006], streu: 0.008, nk: 2, vorlage: 'Einkauf' }),
      T('einkauf_top3', 'Einkauf bei den drei größten Lieferanten', '{W}', { aus: { konten: ['5100'] }, f: 0.55, fIst: 0.61, streu: 0.03, nk: 2, vorlage: 'Einkauf' }),
      T('eingesetzte_menge', 'Eingesetztes Vormaterial', 'kg', { dim: 'mg', basis: 118000, skal: 1, saison: 1, streu: 0.04, anteil: [0.38, 0.3, 0.27, 0.05], vorlage: 'Aufträge' }),
      T('gutteil_menge', 'Material im Gutteil', 'kg', { dim: 'mg', aus: { treiber: 'eingesetzte_menge' }, f: 0.93, fIst: [0.894, 0.925, 0.917, 0.985], streu: 0.008, vorlage: 'Aufträge' }),
      T('vormaterial_bestand', 'Bestand Vormaterial', '{W}', { art: 'bestand', dim: 'mg', basis: 760000, skal: 1, abw: [0.16, 0.02, 0.05, -0.04], streu: 0.04, anteil: [0.5, 0.2, 0.2, 0.1], nk: 2, vorlage: 'Bestand' }),
      T('wareneingaenge', 'Wareneingänge', 'Lfg', { basis: 186, skal: 1, saison: 1, streu: 0.06, vorlage: 'Einkauf' }),
      T('wareneingaenge_termintreu', 'Davon termingerecht', 'Lfg', { aus: { treiber: 'wareneingaenge' }, f: 0.94, fIst: 0.88, streu: 0.03, vorlage: 'Einkauf' })
    ],
    kennzahlen: [
      KZ('wsh', 'Wertschöpfung je Bearbeitungsstunde', '(b_gl - b_mat) / bearbeitungsstunden', '(Gesamtleistung − Materialaufwand) / Bearbeitungsstunden', ' {W}/h', 1, 1, 86, [85, 110],
        'Was eine auf Aufträge gebuchte Stunde nach Material und Fremdleistung einbringt. Steuerungsgröße statt Umsatz, weil Materialpreise den Umsatz verzerren.', 'Preisweitergabe, Ausbeute und Stundenverbrauch je Auftrag gegen die Kalkulation prüfen.', { potArt: 'Ergebnis' }),
      KZ('mpi', 'Materialpreisindex', 'einkauf_ist / einkauf_planpreis * 100', 'Einkauf zu Ist-Preisen / Einkauf zu Planpreisen × 100', '', 1, -1, 102, [97, 102],
        'Über 100 liegen die Einkaufspreise über dem Planpreis. Auswertbar je Materialgruppe.', 'Preisabweichung je Materialgruppe und Lieferant zerlegen, Kontrakte und Alternativlieferanten prüfen.', { potArt: 'Ergebnis' }),
      KZ('ppv', 'Einkaufspreisabweichung', 'einkauf_ist - einkauf_planpreis', '(Ist-Einkaufspreis − Plan-Einkaufspreis) × Ist-Menge', ' {W}', 0, -1, null, [-20000, 5000],
        'Mehr- oder Minderkosten aus Einkaufspreisen gegenüber dem Planpreis, im gewählten Zeitraum.', 'Mehrkosten der betroffenen Materialgruppe mit den Zuschlägen an Kunden abgleichen.', { planFix: 0, geld: 1 }),
      KZ('wgq', 'Weitergabequote Materialpreise', 'k4405 / max(einkauf_ist - einkauf_planpreis; 1) * 100', 'Erlöse aus Materialteuerungszuschlägen / Mehrkosten aus Einkaufspreisen × 100', ' %', 0, 1, 85, [90, 120],
        'Wie viel der Material-Mehrkosten über Zuschläge bei den Kunden ankommt.', 'Kunden ohne Preisgleitklausel benennen und Zuschläge nachverhandeln.', { planFix: 100, potArt: 'Ergebnis' }),
      KZ('ausb', 'Materialausbeute', 'gutteil_menge / eingesetzte_menge * 100', 'Material im Gutteil / eingesetztes Vormaterial × 100', ' %', 1, 1, 92, [92, 97],
        'Anteil des Vormaterials, der im verkauften Teil landet. Der Rest ist Verschnitt und Schrott.', 'Verschnitt je Materialgruppe auswerten: Stangenlängen, Schachtelung, Restlängenlager.', { potArt: 'Ergebnis' }),
      KZ('rwv', 'Reichweite Vormaterial', 'vormaterial_bestand / einkauf_ist * TAGE', 'Bestand Vormaterial / Einkauf im Zeitraum × Tage', ' Tage', 0, -1, 42, [25, 45],
        'Für wie viele Tage der Bestand an Vormaterial reicht.', 'Materialgruppen mit hoher Reichweite: Bestellrhythmus und Mindestmengen prüfen.', { potArt: 'Liquidität' }),
      KZ('ltl', 'Liefertermintreue der Lieferanten', 'wareneingaenge_termintreu / wareneingaenge * 100', 'Termingerechte Wareneingänge / alle Wareneingänge × 100', ' %', 0, 1, 90, [92, 100],
        'Anteil der Lieferungen, die zum bestätigten Termin eintreffen.', 'Verspätungen je Lieferant auswerten, Sicherheitsbestand gezielt statt pauschal.'),
      KZ('top3', 'Lieferantenkonzentration', 'einkauf_top3 / einkauf_ist * 100', 'Einkauf bei den drei größten Lieferanten / Einkauf gesamt × 100', ' %', 0, -1, 50, [30, 55],
        'Abhängigkeit von wenigen Lieferanten.', 'Zweitlieferanten für die größte Materialgruppe qualifizieren.'),
      KZ('frq', 'Fremdbearbeitungsanteil', 'k5900 / b_gl * 100', 'Fremdleistungen / Gesamtleistung × 100', ' %', 1, -1, 6.5, [3, 7],
        'Anteil der Leistung, der außer Haus bearbeitet wird (verlängerte Werkbank).', 'Fremdvergabe gegen eigene Kapazität und Durchlaufzeit rechnen.'),
      KZ('pq', 'Produktivität der Stunden', 'bearbeitungsstunden / anwesenheitsstunden * 100', 'Bearbeitungsstunden / Anwesenheitsstunden × 100', ' %', 1, 1, 82, [80, 90],
        'Anteil der Anwesenheit, der auf Aufträge gebucht ist.', 'Nicht verrechnete Zeiten nach Ursache trennen: Warten auf Material, Nacharbeit, Umlagern.')
    ]
  };

  // =====================================================================
  // Handel stationär
  // =====================================================================
  const WG = ['Laufen und Fitness', 'Outdoor und Wandern', 'Teamsport', 'Rad', 'Bademode und Sonstiges'];
  PAKETE.handel = {
    name: 'Handel stationär', kurz: 'Handel',
    // Budgets: KOST1 = Filialen und Zentrale, KOST2 = Warengruppe; das Budget einer Warengruppe ist das Einkaufslimit
    // (Planwareneinsatz des Jahres; frei = Limit abzüglich Wareneingang und offener Bestellungen)
    budget: { kst: ['Kostenstelle', 'Filialen und Zentrale'], proj: ['Warengruppe', 'Einkaufslimits je Warengruppe'],
      ka: { ware: ['Wareneinkauf', '5200', 'lieferanten'], bezug: ['Bezugsnebenkosten', '5800', 'lieferanten'], mark: ['Werbung und Prospekte', '6600'], inst: ['Ladenbau und Instandhaltung', '6450'], energie: ['Strom, Gas, Wasser', '6325'], it: ['Kasse und IT', '6495'], sonst: ['Sonstige Sachkosten', '6300'] } },
    // Frühwarnung: welche Kennzahlen für die Branche gelten (Daten, kein Code je Mandant)
    risiko: {
      nichtAnwendbar: {
        top1: 'Im stationären Handel kaufen viele einzelne Kunden an der Kasse. Ein Klumpenrisiko bei Kunden entsteht so nicht; die Tageskasse einer Filiale oder die Kartenabrechnung ist kein Großkunde.',
        reich: 'Der stationäre Handel arbeitet ohne Auftragsbestand. Die Nachfrage zeigt sich in Frequenz, Bon-Umsatz und Flächenleistung (Betriebskennzahlen des Pakets).'
      },
      namen: { mat: 'Wareneinsatzquote gegenüber Plan' },
      sammel: ['Tageskasse', 'Kartenabrechnung']
    },
    gruppe: ['Handel', 'Tragen Spanne, Umschlag und Fläche das Ergebnis?'],
    quelle: 'Warenwirtschaft und Kassensystem', vorlage: 'Delta-Importvorlage-Betriebsdaten.xlsx',
    dimensionen: { wg: { name: 'Warengruppe', werte: WG }, fil: { name: 'Filiale', werte: ['Olpe', 'Siegen', 'Lüdenscheid'] } },
    favs: ['roh', 'ebitda', 'dio', 'liq2', 'lu', 'fp'],
    saison: [0.8, 0.78, 0.95, 1.05, 1.08, 1.02, 0.95, 0.92, 0.98, 1.02, 1.12, 1.33],
    konten: [
      ['4400', 'Erlöse 19 % USt', 'ums', 6180000, ['Tageskasse Filiale Olpe', 'Tageskasse Filiale Siegen', 'Tageskasse Filiale Lüdenscheid', 'Kartenabrechnung Girocard', 'Kartenabrechnung Kreditkarten', 'Vereinsausstattung auf Rechnung'], '1200', -0.012],
      ['4720', 'Erlösschmälerungen 19 % USt', 'ums', -95000, ['Rabatte Kundenkarte', 'Preisnachlässe Saisonende'], '1200', 0.12],
      ['4830', 'Sonstige betriebliche Erträge', 'sbe', 38000, ['Werbekostenzuschuss Sportartikel Nordwest eG', 'Versicherungserstattung'], '1800', 0.02],
      ['5200', 'Wareneingang', 'mat', 3860000, ['Sportartikel Nordwest eG (Verbund)', 'Outdoor Trading GmbH', 'Laufschuh Import B.V.', 'Teamsport Großhandel KG', 'Bike Parts Distribution GmbH'], '3300', 0.004],
      ['5800', 'Bezugsnebenkosten', 'mat', 62000, ['Spedition Hüttemann', 'Paketdienst Abrechnung'], '3300', 0.02],
      ['5730', 'Erhaltene Skonti und Boni', 'mat', -58000, ['Skonto Sportartikel Nordwest eG (Verbund)', 'Jahresbonus Outdoor Trading GmbH'], '3300', -0.05],
      ['6000', 'Löhne Aushilfen', 'pers', 310000, ['Lohn Aushilfen Olpe', 'Lohn Aushilfen Siegen', 'Lohn Aushilfen Lüdenscheid'], '3720', 0.03],
      ['6020', 'Gehälter', 'pers', 520000, ['Gehalt Verkauf Olpe', 'Gehalt Verkauf Siegen', 'Gehalt Verkauf Lüdenscheid', 'Gehalt Einkauf und Verwaltung'], '3720', 0.008],
      ['6110', 'Gesetzliche soziale Aufwendungen', 'pers', 205000, ['AOK NordWest', 'Techniker Krankenkasse', 'Minijob-Zentrale'], '3740', 0.012],
      ['6130', 'Beiträge Berufsgenossenschaft', 'pers', 9000, ['BG Handel und Warenlogistik'], '3300', 0],
      ['6310', 'Miete', 'raum', 342000, ['Vermietung Marktplatz Olpe GbR', 'Citygalerie Siegen Verwaltung', 'Hausverwaltung Wilhelmstraße Lüdenscheid'], '1800', 0],
      ['6325', 'Gas, Strom, Wasser', 'raum', 58000, ['Stadtwerke Olpe', 'Stadtwerke Siegen'], '3300', 0.04],
      ['6450', 'Reparaturen und Instandhaltung', 'inst', 24000, ['Ladenbau Pieper KG', 'Elektro Schmelzer GmbH'], '3300', 0],
      ['6500', 'Fahrzeugkosten', 'kfz', 18000, ['Autohaus Kühn', 'Tankkarten-Abrechnung'], '3300', 0.02],
      ['6600', 'Werbekosten', 'sonst', 128000, ['Verlagsgruppe Sauerland (Prospekte)', 'Social-Media-Agentur Klick', 'Druckerei Linnepe'], '3300', 0.06],
      ['6855', 'Nebenkosten des Geldverkehrs (Kartengebühren)', 'sonst', 41000, ['Kartenakzeptanz Abrechnung', 'Sparkasse Kontoführung'], '1800', 0.03],
      ['6825', 'Rechts- und Beratungskosten', 'sonst', 26000, ['Steuerberatung Klein und Partner'], '3300', 0],
      ['6300', 'Sonstige betriebliche Aufwendungen', 'sonst', 96000, ['Telekom Deutschland', 'Warenwirtschaft Lizenz', 'Versicherungskammer', 'Reinigung Glanzwerk'], '3300', -0.01],
      ['6220', 'Abschreibungen auf Sachanlagen', 'afa', 96000, ['AfA lt. Anlagenspiegel'], '0440', 0],
      ['6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'afa', 8000, ['AfA Software lt. Anlagenspiegel'], '0135', 0],
      ['7310', 'Zinsaufwand Darlehen', 'zins', 28000, ['Sparkasse Darlehen 5530'], '1800', 0],
      ['7600', 'Körperschaftsteuer und Gewerbesteuer', 'steu', 105000, ['Finanzamt Olpe'], '1800', 0]
    ],
    partnerBank: {
      sonst_ein: ['Sportartikel Nordwest eG (Werbekostenzuschuss)', 'Versicherung'], anlagenverkauf: ['Ladeneinrichtung gebraucht'], kredit_ein: ['Sparkasse Olpe'],
      miete: ['Vermietung Marktplatz Olpe GbR', 'Citygalerie Siegen Verwaltung', 'Hausverwaltung Wilhelmstraße Lüdenscheid'],
      betrieb: ['Verlagsgruppe Sauerland', 'Social-Media-Agentur Klick', 'Telekom Deutschland', 'Kartenakzeptanz Abrechnung', 'Warenwirtschaft Lizenz', 'Reinigung Glanzwerk', 'Steuerberatung Klein und Partner'],
      invest: ['Ladenbau Pieper KG', 'Kassensysteme Brandt'], tilgung: ['Sparkasse Darlehen 5530'], zinsen: ['Sparkasse Darlehen 5530']
    },
    partnerStamm: {
      'Tageskasse Filiale Olpe': ['Olpe', 'DE', 'Barverkauf', 0, '–'], 'Tageskasse Filiale Siegen': ['Siegen', 'DE', 'Barverkauf', 0, '–'], 'Tageskasse Filiale Lüdenscheid': ['Lüdenscheid', 'DE', 'Barverkauf', 0, '–'],
      'Kartenabrechnung Girocard': ['–', 'DE', 'Kartenzahlung', 0, '–'], 'Kartenabrechnung Kreditkarten': ['–', 'DE', 'Kartenzahlung', 0, '–'], 'Vereinsausstattung auf Rechnung': ['Kreis Olpe', 'DE', 'Vereine und Schulen', 46000, '15.01.2027'],
      'Sportartikel Nordwest eG (Verbund)': ['Münster', 'DE', 'Einkaufsverbund', 418000, '12.01.2027'], 'Outdoor Trading GmbH': ['München', 'DE', 'Outdoor', 236000, '20.01.2027'], 'Laufschuh Import B.V.': ['Rotterdam', 'NL', 'Laufschuhe', 152000, '08.12.2026'],
      'Teamsport Großhandel KG': ['Herzogenaurach', 'DE', 'Teamsport', 88000, '10.12.2026'], 'Bike Parts Distribution GmbH': ['Bielefeld', 'DE', 'Rad', 194000, '15.02.2027']
    },
    szen: { opt: 'Optimistisch: Frequenz +5 % im Frühjahr', pess: 'Pessimistisch: Umsatz −8 %, Wareneinsatz +3 %' },
    struktur: {
      zahlK: [0.93, 0.07, 0, 0], ustK: 1.17, ustL: 1.19, ustZ: 0.06, opK: 0.04, fordF: 0.06, est: 105000, kredit: 150000, invest: 180000, investName: 'Ladenumbau Filiale Siegen', investText: 'des Ladenumbaus in Siegen', kapital: [100000, 150000], invOkt: 22000, invLfd: 3000, tilgung: 6500,
      verkauf: { '2026-06': 2500, '2027-04': 4000 }, anlage: 520000, afaMon: 8600, vorr: 1180000, vorrAmp: 150000, vorrPlus: 90000, sonstVG: 60000,
      ek: 720000, vorjahre: 180000, rst: 85000, bankv: 420000, opLKonten: ['5200'], banken: [ST_SPK, ST_VB],
      mieteName: 'Miete drei Filialen', tilgungName: 'Tilgung Darlehen 5530', matKontenText: '5200/5800'
    },
    kz: {
      roh: { name: 'Handelsspanne (Rohertragsmarge)', bra: 37, ziel: [35, 42], reaktion: 'Spanne je Warengruppe, Preisabschriften und Konditionen prüfen.' }, ebitda: { bra: 6.5, ziel: [5, 10] }, ebit: { bra: 4.2, ziel: [3, 8] },
      mat: { name: 'Wareneinsatzquote', bra: 63, ziel: [58, 65], reaktion: 'Einkaufskonditionen, Abschriften und Sortimentsmix als Treiber trennen.' }, pkq: { bra: 17.5, ziel: [14, 19], reaktion: 'Personaleinsatz je Filiale an Frequenz und Umsatz je Stunde ausrichten.' },
      dso: { plan: 3, bra: 4, ziel: [0, 8] }, dio: { plan: 108, bra: 98, ziel: [70, 110], reaktion: 'Altware und Reichweite je Warengruppe prüfen, Limit für den Einkauf anpassen.' }, dpo: { plan: 28, bra: 35 },
      ccc: { plan: 83, bra: 67, ziel: [40, 85] }, liq2: { plan: 60, bra: 70, ziel: [50, 110] }, ekq: { plan: 34, bra: 28, ziel: [20, 45] }
    },
    personal: [['Verkauf Filiale Olpe', 7, 2750, 'Gehalt'], ['Verkauf Filiale Siegen', 5, 2700, 'Gehalt'], ['Verkauf Filiale Lüdenscheid', 4, 2650, 'Gehalt'], ['Verkauf Teilzeit', 4, 1900, 'Gehalt', 'tz', 24], ['Auszubildende Einzelhandel', 3, 1000, 'Gehalt', 'azubi'],
      ['Aushilfen und Werkstudenten', 8, 1250, 'Lohn', 'aush', 15], ['Minijobs Verkauf', 6, 540, 'Lohn', 'mini', 9], ['Einkauf und Warenwirtschaft', 2, 4300, 'Gehalt'], ['Verwaltung und Buchhaltung', 2, 3900, 'Gehalt'], ['Geschäftsführung', 1, 8500, 'Gehalt']],
    treiber: [
      T('umsatz_wg', 'Umsatz je Warengruppe', '{W}', { dim: 'wg', aus: { bwa: 'ums' }, anteil: [0.28, 0.26, 0.18, 0.16, 0.12], streu: 0.05, nk: 2, vorlage: 'Umsatz' }),
      T('wareneinsatz_wg', 'Wareneinsatz je Warengruppe', '{W}', { dim: 'wg', aus: { bwa: 'mat' }, anteil: [0.262, 0.248, 0.196, 0.178, 0.116], streu: 0.04, nk: 2, vorlage: 'Umsatz' }),
      T('bestand_wg', 'Lagerbestand zu Einstandspreisen', '{W}', { art: 'bestand', dim: 'wg', basis: 1180000, skal: 1, abw: [0.02, 0.06, 0.0, 0.24, 0.05], streu: 0.04, anteil: [0.22, 0.27, 0.15, 0.25, 0.11], nk: 2, vorlage: 'Bestand' }),
      T('altware_wg', 'Davon ohne Abgang seit mehr als 180 Tagen', '{W}', { art: 'bestand', dim: 'wg', aus: { treiber: 'bestand_wg' }, f: 0.1, fIst: [0.08, 0.13, 0.09, 0.26, 0.15], streu: 0.05, nk: 2, vorlage: 'Bestand' }),
      T('abschriften_wg', 'Preisabschriften', '{W}', { dim: 'wg', aus: { treiber: 'umsatz_wg' }, f: 0.028, fIst: [0.024, 0.036, 0.027, 0.058, 0.04], streu: 0.1, nk: 2, vorlage: 'Umsatz' }),
      T('umsatz_fil', 'Umsatz je Filiale', '{W}', { dim: 'fil', aus: { bwa: 'ums' }, anteil: [0.46, 0.34, 0.2], anteilIst: [0.475, 0.345, 0.18], streu: 0.03, nk: 2, vorlage: 'Umsatz' }),
      T('rohertrag_fil', 'Rohertrag je Filiale', '{W}', { dim: 'fil', aus: { bwa: 'roh' }, anteil: [0.465, 0.34, 0.195], anteilIst: [0.49, 0.345, 0.165], streu: 0.03, nk: 2, vorlage: 'Umsatz' }),
      T('verkaufsflaeche', 'Verkaufsfläche', 'm²', { art: 'stamm', dim: 'fil', werte: [620, 480, 340], vorlage: 'Filialstamm' }),
      T('mitarbeiterstunden', 'Geleistete Mitarbeiterstunden', 'h', { dim: 'fil', basis: 3150, skal: 1, saison: 1, abw: [0.0, 0.02, 0.07], streu: 0.03, anteil: [0.44, 0.33, 0.23], vorlage: 'Filialstamm' }),
      T('besucher', 'Besucher', 'Pers', { dim: 'fil', basis: 31000, skal: 1, saison: 1, abw: [-0.01, -0.02, -0.09], streu: 0.05, anteil: [0.45, 0.36, 0.19], rhythmus: 'wöchentlich', vorlage: 'Filialstamm' }),
      T('bons', 'Anzahl Bons', 'Bons', { dim: 'fil', aus: { treiber: 'besucher' }, f: 0.34, fIst: [0.338, 0.325, 0.3], streu: 0.02, rhythmus: 'wöchentlich', vorlage: 'Filialstamm' })
    ],
    kennzahlen: [
      KZ('sp', 'Spanne je Warengruppe', '(umsatz_wg - wareneinsatz_wg) / umsatz_wg * 100', '(Umsatz − Wareneinsatz) / Umsatz × 100', ' %', 1, 1, 37, [35, 42],
        'Handelsspanne aus Umsatz und Wareneinsatz der Warenwirtschaft. Gesamtwert entspricht der Rohertragsmarge der BWA.', 'Warengruppen mit schwacher Spanne: Kalkulation, Abschriften und Konditionen prüfen.', { potArt: 'Ergebnis' }),
      KZ('lu', 'Lagerumschlag', 'wareneinsatz_wg / bestand_wg * 12 / MONATE', 'Wareneinsatz / durchschnittlicher Lagerbestand, auf das Jahr gerechnet', ' x', 1, 1, 3.6, [3.2, 5],
        'Wie oft sich das Lager im Jahr dreht. Im Winter und vor Saisonstart schwankt der Monatswert stark, daher mehrere Monate als Basis wählen.', 'Langsamdreher je Warengruppe benennen, Limit und Vororder anpassen.', { potArt: 'Liquidität' }),
      KZ('gm', 'Rohertragsrendite auf den Bestand (GMROI)', '(umsatz_wg - wareneinsatz_wg) / bestand_wg * 12 / MONATE', 'Rohertrag / durchschnittlicher Lagerbestand zu Einstandspreisen, auf das Jahr gerechnet', ' x', 2, 1, 2.1, [1.9, 3],
        'Rohertrag je im Lager gebundenem Euro: verbindet Spanne und Umschlag in einer Zahl.', 'Warengruppen mit niedrigem Wert: Bestand senken oder Spanne heben.'),
      KZ('alt', 'Altwarenanteil', 'altware_wg / bestand_wg * 100', 'Bestand ohne Abgang seit mehr als 180 Tagen / Gesamtbestand × 100', ' %', 1, -1, 11, [0, 12],
        'Anteil des Bestands, der sich seit einem halben Jahr nicht bewegt hat.', 'Abverkaufsplan für Altware, Abschriftenbedarf mit der Geschäftsführung abstimmen.', { potArt: 'Liquidität' }),
      KZ('abq', 'Abschriftenquote', 'abschriften_wg / umsatz_wg * 100', 'Preisabschriften / Umsatz × 100', ' %', 1, -1, 3, [0, 3.5],
        'Preisnachlässe gegenüber dem ursprünglichen Verkaufspreis.', 'Abschriften nach Anlass trennen: Saisonende, Überbestand, Wettbewerb.', { potArt: 'Ergebnis' }),
      KZ('fp', 'Flächenproduktivität', 'umsatz_fil / verkaufsflaeche * 12 / MONATE', 'Umsatz / m² Verkaufsfläche, auf das Jahr gerechnet', ' {W}/m²', 0, 1, 4100, [3800, 5500],
        'Umsatz je Quadratmeter Verkaufsfläche. Allein nicht aussagefähig, deshalb immer mit dem Rohertrag je m² lesen.', 'Schwache Filiale: Sortiment, Flächenaufteilung und Frequenz prüfen.'),
      KZ('rqm', 'Rohertrag je m²', 'rohertrag_fil / verkaufsflaeche * 12 / MONATE', 'Rohertrag / m² Verkaufsfläche, auf das Jahr gerechnet', ' {W}/m²', 0, 1, 1500, [1400, 2100],
        'Was ein Quadratmeter nach Wareneinsatz einbringt. Muss Miete und Personal der Fläche tragen.', 'Rohertrag je m² gegen Miete je m² der Filiale stellen.', { potArt: 'Ergebnis' }),
      KZ('pp', 'Personalproduktivität', 'umsatz_fil / mitarbeiterstunden', 'Umsatz / geleistete Mitarbeiterstunden', ' {W}/h', 0, 1, 155, [150, 200],
        'Umsatz je geleisteter Stunde im Verkauf.', 'Einsatzplanung an Frequenz je Wochentag und Stunde ausrichten.'),
      KZ('kq', 'Kaufquote', 'bons / besucher * 100', 'Anzahl Bons / Besucher × 100', ' %', 1, 1, 33, [32, 40],
        'Anteil der Besucher, die kaufen.', 'Beratung, Warenverfügbarkeit und Wartezeiten an der Kasse prüfen.'),
      KZ('bon', 'Durchschnittsbon', 'umsatz_fil / bons', 'Umsatz / Anzahl Bons', ' {W}', 2, 1, 47, [45, 60],
        'Durchschnittlicher Nettoumsatz je Kauf.', 'Zusatzverkäufe und Sortimentsbreite je Filiale prüfen.'),
      KZ('rkq', 'Raumkostenquote', 'b_raum / b_ums * 100', 'Raumkosten / Umsatz × 100', ' %', 1, -1, 6.2, [4, 7],
        'Miete und Nebenkosten im Verhältnis zum Umsatz.', 'Mietverträge der schwächsten Filiale prüfen: Laufzeit, Indexierung, Fläche.', { potArt: 'Ergebnis' })
    ]
  };

  // =====================================================================
  // Handel E-Commerce
  // =====================================================================
  const KAN = ['Eigener Shop', 'Amazon', 'OTTO Market', 'eBay'];
  PAKETE.ecom = {
    name: 'Handel E-Commerce', kurz: 'E-Commerce',
    budget: { kst: ['Bereich', 'Bereiche'], proj: ['Projekt', 'Projekte und Kampagnen'],
      ka: { ware: ['Wareneinkauf', '5200', 'lieferanten'], bezug: ['Fracht und Zoll Einkauf', '5800', 'lieferanten'], werb: ['Werbung (Suchmaschinen, Social Media)', '6600'], markt: ['Marktplatzgebühren', '6770'], fracht: ['Versand', '6740'], retoure: ['Retouren', '6745'], verp: ['Verpackung', '6710'], it: ['Shop-Software und IT', '6495'], sonst: ['Sonstige Sachkosten', '6300'], software: ['Software (Investition)', '0135', 'invest'] } },
    risiko: {
      nichtAnwendbar: {
        top1: 'Im Onlinehandel bestellen viele einzelne Kunden. Zahlungsdienste (PayPal, Klarna, Kreditkarte) und Marktplatzauszahlungen sind keine Kunden; die Abhängigkeit von Marktplätzen steht im Risikoinventar.',
        reich: 'Ein Onlineshop arbeitet ohne Auftragsbestand; Bestellungen werden in wenigen Tagen ausgeliefert. Die Nachfrage zeigt sich in Sitzungen, Konversion und Warenkorb (Betriebskennzahlen des Pakets).'
      },
      namen: { mat: 'Wareneinsatzquote gegenüber Plan' },
      sammel: ['Shop-Bestellungen', 'Auszahlung']
    },
    gruppe: ['E-Commerce', 'Bleibt nach Versand, Gebühren und Werbung je Kanal genug übrig?'],
    quelle: 'Shop-Export, Marktplatzabrechnungen und Werbekonten', vorlage: 'Delta-Importvorlage-Betriebsdaten.xlsx',
    dimensionen: { kan: { name: 'Vertriebskanal', werte: KAN } },
    favs: ['roh', 'ebitda', 'dio', 'liq2', 'db3', 'retq'],
    saison: [1.05, 0.95, 0.92, 0.88, 0.85, 0.82, 0.8, 0.88, 1.0, 1.12, 1.33, 1.4],
    konten: [
      ['4400', 'Erlöse 19 % USt', 'ums', 5650000, ['Shop-Bestellungen PayPal', 'Shop-Bestellungen Klarna', 'Shop-Bestellungen Kreditkarte', 'Amazon Auszahlung', 'OTTO Market Auszahlung', 'eBay Auszahlung'], '1200', -0.015],
      ['4125', 'Erlöse EU-Versand (OSS)', 'ums', 310000, ['Shop-Bestellungen Österreich', 'Shop-Bestellungen Niederlande', 'Amazon Auszahlung EU'], '1200', 0.04],
      ['4720', 'Erlösschmälerungen (Rabatte und Gutscheine)', 'ums', -380000, ['Gutscheine Newsletter', 'Rabattaktionen Shop', 'Aktionsrabatte Marktplätze'], '1200', 0.08],
      ['4830', 'Sonstige betriebliche Erträge', 'sbe', 12000, ['Erstattung Transportschäden DHL', 'Versicherungserstattung'], '1800', 0],
      ['5200', 'Wareneingang', 'mat', 2560000, ['Textilwerk Anatolia A.Ş.', 'Home Fabrics Portugal Lda.', 'Bettwaren Manufaktur Vogtland GmbH', 'Frottier Import Hamburg GmbH'], '3300', 0.02],
      ['5800', 'Bezugsnebenkosten und Zölle', 'mat', 185000, ['Seefracht Hansa Logistics', 'Zollabfertigung Hamburg'], '3300', 0.06],
      ['6000', 'Löhne Lager und Versand', 'pers', 265000, ['Lohn Lager', 'Lohn Retourenbearbeitung', 'Lohn Saisonkräfte'], '3720', 0.03],
      ['6020', 'Gehälter', 'pers', 395000, ['Gehalt Online-Marketing', 'Gehalt Einkauf und Sortiment', 'Gehalt Kundenservice', 'Gehalt Verwaltung'], '3720', 0.005],
      ['6110', 'Gesetzliche soziale Aufwendungen', 'pers', 150000, ['AOK NordWest', 'Techniker Krankenkasse', 'Minijob-Zentrale'], '3740', 0.012],
      ['6130', 'Beiträge Berufsgenossenschaft', 'pers', 6000, ['BG Handel und Warenlogistik'], '3300', 0],
      ['6310', 'Miete Lager und Büro', 'raum', 132000, ['Logistikpark Biggesee GmbH'], '1800', 0],
      ['6450', 'Reparaturen und Instandhaltung', 'inst', 12000, ['Fördertechnik Service', 'Elektro Schmelzer GmbH'], '3300', 0],
      ['6500', 'Fahrzeugkosten', 'kfz', 9000, ['Autohaus Kühn', 'Tankkarten-Abrechnung'], '3300', 0],
      ['6600', 'Werbekosten (Suchmaschinen, Social Media, Marktplätze)', 'sonst', 545000, ['Google Ads', 'Meta Ads', 'Amazon Advertising', 'Affiliate-Netzwerk Abrechnung'], '3300', 0.06],
      ['6740', 'Ausgangsfrachten', 'sonst', 372000, ['DHL Paket Abrechnung', 'DPD Abrechnung'], '3300', 0.03],
      ['6745', 'Retourenfrachten und Aufbereitung', 'sonst', 78000, ['DHL Retoure Abrechnung', 'Textilreinigung Aufbereitung'], '3300', 0.12],
      ['6710', 'Verpackungsmaterial', 'sonst', 64000, ['Kartonagen Hoffmann', 'Verpackungslizenz Duales System'], '3300', 0.02],
      ['6770', 'Verkaufsprovisionen Marktplätze', 'sonst', 248000, ['Amazon Verkaufsgebühren', 'OTTO Market Provision', 'eBay Verkaufsprovision'], '1800', 0.02],
      ['6855', 'Nebenkosten des Geldverkehrs (Zahlungsanbieter)', 'sonst', 92000, ['PayPal Gebühren', 'Klarna Gebühren', 'Kreditkartenabrechnung'], '1800', 0.01],
      ['6825', 'Rechts- und Beratungskosten', 'sonst', 24000, ['Steuerberatung Klein und Partner', 'Abmahnschutz Händlerbund'], '3300', 0],
      ['6300', 'Sonstige betriebliche Aufwendungen (Shop-Software, IT)', 'sonst', 118000, ['Shop-Plattform Lizenz', 'Warenwirtschaft Lizenz', 'Telekom Deutschland', 'Versicherungskammer'], '3300', 0],
      ['6220', 'Abschreibungen auf Sachanlagen', 'afa', 38000, ['AfA lt. Anlagenspiegel'], '0440', 0],
      ['6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'afa', 22000, ['AfA Shop-Entwicklung lt. Anlagenspiegel'], '0135', 0],
      ['7310', 'Zinsaufwand Darlehen', 'zins', 31000, ['Volksbank Darlehen 7718'], '1800', 0],
      ['7600', 'Körperschaftsteuer und Gewerbesteuer', 'steu', 70000, ['Finanzamt Olpe'], '1800', 0]
    ],
    partnerBank: {
      sonst_ein: ['DHL Erstattung Transportschäden', 'Versicherung'], anlagenverkauf: ['Regalanlage gebraucht'], kredit_ein: ['Volksbank Südwestfalen'], miete: ['Logistikpark Biggesee GmbH'],
      betrieb: ['Google Ads', 'Meta Ads', 'DHL Paket Abrechnung', 'DPD Abrechnung', 'Shop-Plattform Lizenz', 'Kartonagen Hoffmann', 'Telekom Deutschland', 'Steuerberatung Klein und Partner'],
      invest: ['Shop-Agentur Relaunch', 'Regalsysteme Lagertechnik'], tilgung: ['Volksbank Darlehen 7718'], zinsen: ['Volksbank Darlehen 7718']
    },
    partnerStamm: {
      'Shop-Bestellungen PayPal': ['–', 'DE', 'Eigener Shop', 0, '–'], 'Shop-Bestellungen Klarna': ['–', 'DE', 'Eigener Shop', 0, '–'], 'Shop-Bestellungen Kreditkarte': ['–', 'DE', 'Eigener Shop', 0, '–'],
      'Amazon Auszahlung': ['–', 'LU', 'Marktplatz', 0, '–'], 'OTTO Market Auszahlung': ['Hamburg', 'DE', 'Marktplatz', 0, '–'], 'eBay Auszahlung': ['–', 'DE', 'Marktplatz', 0, '–'],
      'Textilwerk Anatolia A.Ş.': ['Denizli', 'TR', 'Frottier und Bettwäsche', 286000, '14.01.2027'], 'Home Fabrics Portugal Lda.': ['Guimarães', 'PT', 'Bettwäsche', 174000, '18.12.2026'],
      'Bettwaren Manufaktur Vogtland GmbH': ['Plauen', 'DE', 'Bettwaren', 92000, '09.12.2026'], 'Frottier Import Hamburg GmbH': ['Hamburg', 'DE', 'Frottier', 61000, '07.12.2026']
    },
    szen: { opt: 'Optimistisch: Konversionsrate +0,2 Punkte', pess: 'Pessimistisch: Werbekosten +12 %, Retouren +3 Punkte' },
    struktur: {
      zahlK: [0.8, 0.2, 0, 0], ustK: 1.19, ustL: 1.1, ustZ: 0.09, opK: 0.03, fordF: 0.08, est: 70000, kredit: 0, invest: 60000, investName: 'Shop-Relaunch', investText: 'des Shop-Relaunchs', kapital: [50000, 100000], invOkt: 12000, invLfd: 2500, tilgung: 7500,
      verkauf: { '2026-06': 0, '2027-04': 1500 }, anlage: 210000, afaMon: 5000, vorr: 780000, vorrAmp: 120000, vorrPlus: 60000, sonstVG: 55000,
      ek: 380000, vorjahre: 60000, rst: 45000, bankv: 360000, opLKonten: ['5200'], banken: [Object.assign({}, ST_VB, { anteil: 0.75 }), { id: 'pp', name: 'PayPal Geschäftskonto', iban: 'Zahlungsdienst · Auszahlung täglich', anteil: 0.25 }],
      mieteName: 'Miete Lager und Büro', tilgungName: 'Tilgung Darlehen 7718', matKontenText: '5200/5800'
    },
    kz: {
      roh: { bra: 48, ziel: [45, 55], reaktion: 'Rabatte, Einkaufspreise und Bezugskosten als Treiber trennen.' }, ebitda: { bra: 5.5, ziel: [4, 10], reaktion: 'Deckungsbeitrag je Kanal nach Versand, Gebühren und Werbung zerlegen.' }, ebit: { bra: 3.5, ziel: [2.5, 8] },
      mat: { name: 'Wareneinsatzquote', bra: 52, ziel: [45, 54], reaktion: 'Einkaufspreise, Zölle und Rabattaktionen als Treiber trennen.' }, pkq: { bra: 14.5, ziel: [11, 16] },
      dso: { plan: 5, bra: 6, ziel: [0, 10] }, dio: { plan: 100, bra: 85, ziel: [55, 100], reaktion: 'Reichweite je Sortiment prüfen, Vororder für die Saison anpassen.' }, dpo: { plan: 26, bra: 32, ziel: [20, 45] },
      ccc: { plan: 79, bra: 59, ziel: [30, 80] }, liq2: { plan: 62, bra: 75, ziel: [50, 120] }, ekq: { plan: 28, bra: 24, ziel: [18, 40] }
    },
    personal: [['Lager und Versand', 7, 2650, 'Lohn'], ['Aushilfen Lager (Werkstudenten)', 4, 1100, 'Lohn', 'aush', 16], ['Retourenbearbeitung', 3, 2000, 'Lohn', 'tz', 30], ['Online-Marketing', 3, 4200, 'Gehalt'], ['Einkauf und Sortiment', 2, 4400, 'Gehalt'],
      ['Kundenservice', 3, 3000, 'Gehalt'], ['Kundenservice Teilzeit', 3, 1800, 'Gehalt', 'tz', 20], ['Auszubildende E-Commerce', 2, 1050, 'Gehalt', 'azubi'], ['Verwaltung und Buchhaltung', 2, 3900, 'Gehalt'], ['Geschäftsführung', 1, 8000, 'Gehalt']],
    treiber: [
      T('nettoumsatz', 'Nettoumsatz nach Rabatten und Retouren', '{W}', { dim: 'kan', aus: { bwa: 'ums' }, anteil: [0.46, 0.31, 0.14, 0.09], anteilIst: [0.44, 0.33, 0.14, 0.09], streu: 0.04, nk: 2, vorlage: 'Shop und Werbung' }),
      T('rabatte', 'Rabatte und Gutscheine', '{W}', { dim: 'kan', aus: { konten: ['4720'] }, f: -1, anteil: [0.62, 0.2, 0.12, 0.06], streu: 0.05, nk: 2, vorlage: 'Shop und Werbung' }),
      T('retourenwert', 'Wert der Retouren', '{W}', { dim: 'kan', aus: { treiber: 'nettoumsatz' }, f: 0.16, fIst: [0.158, 0.205, 0.262, 0.118], streu: 0.05, nk: 2, vorlage: 'Shop und Werbung' }),
      T('wareneinsatz', 'Wareneinsatz', '{W}', { dim: 'kan', aus: { bwa: 'mat' }, anteil: [0.445, 0.32, 0.145, 0.09], anteilIst: [0.425, 0.34, 0.145, 0.09], streu: 0.03, nk: 2, vorlage: 'Shop und Werbung' }),
      T('versand', 'Versand, Verpackung und Retourenfracht', '{W}', { dim: 'kan', aus: { konten: ['6740', '6745', '6710'] }, anteil: [0.47, 0.27, 0.17, 0.09], streu: 0.03, nk: 2, vorlage: 'Shop und Werbung' }),
      T('gebuehren', 'Marktplatz- und Zahlungsgebühren', '{W}', { dim: 'kan', aus: { konten: ['6770', '6855'] }, anteil: [0.14, 0.54, 0.23, 0.09], streu: 0.02, nk: 2, vorlage: 'Marktplatzabrechnung' }),
      T('werbung', 'Werbekosten', '{W}', { dim: 'kan', aus: { konten: ['6600'] }, anteil: [0.7, 0.23, 0.04, 0.03], streu: 0.04, nk: 2, vorlage: 'Shop und Werbung' }),
      T('bestellungen', 'Bestellungen', 'Best', { dim: 'kan', basis: 9800, skal: 1, saison: 1, abw: [-0.05, 0.03, -0.01, -0.02], streu: 0.04, anteil: [0.42, 0.34, 0.14, 0.1], rhythmus: 'wöchentlich', vorlage: 'Shop und Werbung' }),
      T('retouren', 'Retouren', 'Stk', { dim: 'kan', aus: { treiber: 'bestellungen' }, f: 0.15, fIst: [0.152, 0.196, 0.248, 0.112], streu: 0.04, rhythmus: 'wöchentlich', vorlage: 'Shop und Werbung' }),
      T('neukunden', 'Neukunden', 'Kd', { dim: 'kan', basis: 2500, skal: 1, saison: 1, abw: [-0.11, 0.02, 0, -0.03], streu: 0.05, anteil: [0.5, 0.3, 0.12, 0.08], vorlage: 'Shop und Werbung' }),
      T('shop_besuche', 'Besuche im eigenen Shop', 'Bes', { basis: 196000, skal: 1, saison: 1, abw: 0.04, streu: 0.05, rhythmus: 'wöchentlich', vorlage: 'Shop und Werbung' }),
      T('shop_bestellungen', 'Bestellungen im eigenen Shop', 'Best', { aus: { treiber: 'shop_besuche' }, f: 0.021, fIst: 0.0192, streu: 0.03, rhythmus: 'wöchentlich', vorlage: 'Shop und Werbung' }),
      T('kunden_aktiv', 'Kunden mit Bestellung', 'Kd', { basis: 8700, skal: 1, saison: 1, streu: 0.04, vorlage: 'Shop und Werbung' }),
      T('kunden_wiederkauf', 'Davon mit früherer Bestellung', 'Kd', { aus: { treiber: 'kunden_aktiv' }, f: 0.29, fIst: 0.265, streu: 0.03, vorlage: 'Shop und Werbung' })
    ],
    kennzahlen: [
      KZ('db1', 'Deckungsbeitrag I (nach Wareneinsatz)', '(nettoumsatz - wareneinsatz) / nettoumsatz * 100', '(Nettoumsatz − Wareneinsatz) / Nettoumsatz × 100', ' %', 1, 1, 48, [45, 55],
        'Erste Stufe der Deckungsbeitragstreppe je Kanal.', 'Preise, Rabatte und Einkauf je Kanal prüfen.', { potArt: 'Ergebnis' }),
      KZ('db2', 'Deckungsbeitrag II (nach Versand und Gebühren)', '(nettoumsatz - wareneinsatz - versand - gebuehren) / nettoumsatz * 100', '(Nettoumsatz − Wareneinsatz − Versand − Gebühren) / Nettoumsatz × 100', ' %', 1, 1, 32, [30, 40],
        'Was nach den Kosten der Abwicklung bleibt. Trennt das Kanalproblem (Gebühren, Versand) vom Werbeproblem.', 'Kanäle mit hohen Gebühren oder Retouren: Mindestpreise und Sortiment je Kanal prüfen.', { potArt: 'Ergebnis' }),
      KZ('db3', 'Deckungsbeitrag III (nach Werbung)', '(nettoumsatz - wareneinsatz - versand - gebuehren - werbung) / nettoumsatz * 100', '(Nettoumsatz − Wareneinsatz − Versand − Gebühren − Werbung) / Nettoumsatz × 100', ' %', 1, 1, 23, [20, 30],
        'Beitrag des Kanals zur Deckung von Personal, Miete und Gewinn. Ist Stufe II gut und Stufe III schwach, liegt es an der Werbung.', 'Werbebudget nach Deckungsbeitrag je Kanal statt nach Umsatz verteilen.', { potArt: 'Ergebnis' }),
      KZ('db3b', 'Deckungsbeitrag III je Bestellung', '(nettoumsatz - wareneinsatz - versand - gebuehren - werbung) / bestellungen', 'Deckungsbeitrag III / Bestellungen', ' {W}', 2, 1, 10.5, [9, 16],
        'Was eine Bestellung nach allen direkten Kosten beiträgt.', 'Mindestbestellwert, Versandkostengrenze und Bündel je Kanal prüfen.'),
      KZ('retq', 'Retourenquote (Stück)', 'retouren / bestellungen * 100', 'Retouren / Bestellungen × 100', ' %', 1, -1, 16, [8, 16],
        'Anteil der Bestellungen, die zurückkommen.', 'Retourengründe je Artikel und Kanal auswerten: Größe, Qualität, Abbildung.', { potArt: 'Ergebnis' }),
      KZ('retw', 'Retourenquote (Wert)', 'retourenwert / (nettoumsatz + retourenwert) * 100', 'Wert der Retouren / Umsatz vor Retouren × 100', ' %', 1, -1, 14.5, [8, 15],
        'Anteil des fakturierten Umsatzes, der durch Retouren wegfällt.', 'Artikel mit hohem Retourenwert zuerst angehen.'),
      KZ('rabq', 'Rabattquote', 'rabatte / (nettoumsatz + rabatte + retourenwert) * 100', 'Rabatte und Gutscheine / Bruttoumsatz × 100', ' %', 1, -1, 5.5, [3, 6.5],
        'Anteil des Bruttoumsatzes, der als Rabatt oder Gutschein gewährt wird.', 'Gutscheine und Aktionen nach Neukunden- und Bestandskundenwirkung trennen.', { potArt: 'Ergebnis' }),
      KZ('aov', 'Durchschnittlicher Bestellwert', 'nettoumsatz / bestellungen', 'Nettoumsatz / Bestellungen', ' {W}', 2, 1, 46, [44, 60],
        'Nettoumsatz je Bestellung.', 'Bündel, Staffelpreise und Versandkostengrenze prüfen.'),
      KZ('cac', 'Kundengewinnungskosten', 'werbung / neukunden', 'Werbekosten / Neukunden', ' {W}', 2, -1, 19.5, [10, 20],
        'Was ein neuer Kunde an Werbung kostet. Muss sich über den Deckungsbeitrag der Folgekäufe zurückverdienen.', 'Kampagnen nach Kosten je Neukunde ordnen, schwächste Kampagnen stoppen.', { potArt: 'Ergebnis' }),
      KZ('wkq', 'Werbekostenquote', 'werbung / nettoumsatz * 100', 'Werbekosten / Nettoumsatz × 100', ' %', 1, -1, 10, [6, 11],
        'Gesamter Werbeaufwand im Verhältnis zum Nettoumsatz, unabhängig von der Zuordnung einzelner Klicks.', 'Werbekosten gegen Deckungsbeitrag II je Kanal stellen.', { potArt: 'Ergebnis' }),
      KZ('gebq', 'Gebührenquote', 'gebuehren / nettoumsatz * 100', 'Marktplatz- und Zahlungsgebühren / Nettoumsatz × 100', ' %', 1, -1, 6.5, [3, 7],
        'Gebühren der Marktplätze und Zahlungsanbieter. Je Kanal sehr unterschiedlich.', 'Sortiment je Marktplatz nach Gebührenklasse prüfen.'),
      KZ('ffk', 'Versandkosten je Bestellung', 'versand / bestellungen', 'Versand, Verpackung und Retourenfracht / Bestellungen', ' {W}', 2, -1, 4.6, [3.5, 4.8],
        'Fracht, Verpackung und Retourenfracht je Bestellung.', 'Paketklassen, Rahmenvertrag und Retourenanteil prüfen.'),
      KZ('cr', 'Konversionsrate Shop', 'shop_bestellungen / shop_besuche * 100', 'Bestellungen im eigenen Shop / Besuche × 100', ' %', 2, 1, 2, [1.8, 3],
        'Anteil der Shop-Besuche, die zu einer Bestellung führen.', 'Kaufabbrüche im Bestellablauf und Ladezeiten prüfen.'),
      KZ('wkr', 'Wiederkaufrate', 'kunden_wiederkauf / kunden_aktiv * 100', 'Kunden mit früherer Bestellung / Kunden mit Bestellung × 100', ' %', 1, 1, 27, [25, 40],
        'Anteil der Käufer, die schon einmal bestellt haben.', 'Newsletter, Nachkaufangebote und Lieferqualität prüfen.')
    ]
  };

  // =====================================================================
  // Handwerk
  // =====================================================================
  const LA = ['Heizung und Sanierung', 'Neubau und Bauträger', 'Bad', 'Kundendienst'];
  PAKETE.handwerk = {
    name: 'Handwerk', kurz: 'Handwerk',
    // Budgets: KOST2 = Baustelle bzw. Auftrag; Subunternehmer rechnen bei Bauleistungen ohne Umsatzsteuer ab (§ 13b UStG)
    budget: { kst: ['Kostenstelle', 'Kostenstellen'], proj: ['Baustelle', 'Baustellen'],
      ka: { mat: ['Material', '5100', 'lieferanten'], sub: ['Subunternehmer', '5900', 'lieferanten'], werkz: ['Werkzeuge und Geräte', '6450'], kfz: ['Fahrzeuge', '6500'], mark: ['Werbung', '6600'], it: ['IT und Software', '6495'], sonst: ['Sonstige Sachkosten', '6300'] } },
    risiko: { sammel: ['(Sammel)'] },
    gruppe: ['Handwerk', 'Deckt die produktive Stunde ihre Kosten, und bleibt je Auftrag etwas übrig?'],
    quelle: 'Zeiterfassung und Auftragsdaten der Handwerkersoftware', vorlage: 'Delta-Importvorlage-Betriebsdaten.xlsx',
    dimensionen: { la: { name: 'Leistungsart', werte: LA } },
    favs: ['roh', 'ebitda', 'dso', 'liq2', 'pq', 'erz'],
    saison: [0.82, 0.85, 0.95, 1.0, 1.02, 1.03, 1.0, 0.9, 1.08, 1.15, 1.15, 1.05],
    konten: [
      ['4400', 'Erlöse 19 % USt', 'ums', 2640000, ['Wohnungsbau Lennetal eG', 'Hausverwaltung Sauerland GmbH', 'Privatkunden Heizungstausch (Sammel)', 'Stadt Olpe Gebäudemanagement', 'Privatkunden Bad (Sammel)', 'Kundendienst Privatkunden (Sammel)'], '1200', -0.015],
      ['4337', 'Erlöse Bauleistungen § 13b UStG', 'ums', 310000, ['Bauträger Hömberg GmbH', 'Generalunternehmer Rothaar Bau GmbH'], '1200', 0.05],
      ['4720', 'Erlösschmälerungen 19 % USt', 'ums', -28000, ['Skonto Wohnungsbau Lennetal eG', 'Skonto Hausverwaltung Sauerland GmbH'], '1200', 0.03],
      ['4800', 'Bestandsveränderungen unfertige Leistungen', 'best', 0, ['Abgrenzung unfertige Leistungen'], '1040', 0],
      ['4830', 'Sonstige betriebliche Erträge', 'sbe', 14000, ['Erstattung Ausbildungsförderung', 'Versicherungserstattung'], '1800', 0],
      ['5100', 'Einkauf Material', 'mat', 1020000, ['Haustechnik Großhandel Westfalen KG', 'Heizungstechnik Vertrieb GmbH', 'Elektro-Großhandel Siegerland', 'Badausstattung Kemper'], '3300', 0.035],
      ['5900', 'Fremdleistungen (Subunternehmer)', 'mat', 235000, ['Trockenbau Yildiz', 'Fliesenleger Meisterbetrieb Hoff', 'Kernbohrungen Seidel'], '3300', 0.09],
      ['6000', 'Löhne', 'pers', 720000, ['Lohn Monteure', 'Lohn Kundendienst', 'Ausbildungsvergütung'], '3720', 0.02],
      ['6020', 'Gehälter', 'pers', 215000, ['Gehalt Meister und Projektleitung', 'Gehalt Büro'], '3720', 0.005],
      ['6110', 'Gesetzliche soziale Aufwendungen', 'pers', 205000, ['AOK NordWest', 'IKK classic', 'SOKA-BAU'], '3740', 0.015],
      ['6130', 'Beiträge Berufsgenossenschaft', 'pers', 22000, ['BG BAU'], '3300', 0],
      ['6310', 'Miete', 'raum', 48000, ['Grundstücksgemeinschaft Gewerbestraße GbR'], '1800', 0],
      ['6450', 'Werkzeuge, Reparaturen und Instandhaltung', 'inst', 26000, ['Werkzeughandel Sauerland', 'Messtechnik Prüfservice'], '3300', 0.04],
      ['6500', 'Fahrzeugkosten', 'kfz', 96000, ['Autohaus Kühn', 'Tankkarten-Abrechnung', 'Fahrzeugleasing Abrechnung', 'Provinzial Kfz-Versicherung'], '3300', 0.045],
      ['6600', 'Werbekosten', 'sonst', 14000, ['Anzeigenblatt Sauerland', 'Fahrzeugbeschriftung Reklame Vogt'], '3300', 0],
      ['6400', 'Versicherungen und Beiträge', 'sonst', 21000, ['Betriebshaftpflicht Versicherungskammer', 'Handwerkskammer Südwestfalen', 'Innung SHK'], '3300', 0],
      ['6825', 'Rechts- und Beratungskosten', 'sonst', 16000, ['Steuerberatung Klein und Partner'], '3300', 0],
      ['6300', 'Sonstige betriebliche Aufwendungen', 'sonst', 74000, ['Telekom Deutschland', 'Handwerkersoftware Lizenz', 'Bürobedarf Thiele', 'Arbeitskleidung Mietservice'], '3300', 0.01],
      ['6220', 'Abschreibungen auf Sachanlagen', 'afa', 62000, ['AfA lt. Anlagenspiegel'], '0440', 0],
      ['6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'afa', 3000, ['AfA Software lt. Anlagenspiegel'], '0135', 0],
      ['7310', 'Zinsaufwand Darlehen', 'zins', 14000, ['Volksbank Darlehen 3104'], '1800', 0],
      ['7600', 'Körperschaftsteuer und Gewerbesteuer', 'steu', 44000, ['Finanzamt Olpe'], '1800', 0]
    ],
    partnerBank: {
      sonst_ein: ['Agentur für Arbeit (Ausbildungsförderung)', 'Versicherung'], anlagenverkauf: ['Gebrauchtfahrzeug Verkauf'], kredit_ein: ['Volksbank Südwestfalen'], miete: ['Grundstücksgemeinschaft Gewerbestraße GbR'],
      betrieb: ['Autohaus Kühn', 'Tankkarten-Abrechnung', 'Fahrzeugleasing Abrechnung', 'Werkzeughandel Sauerland', 'Telekom Deutschland', 'Handwerkersoftware Lizenz', 'BG BAU', 'Steuerberatung Klein und Partner'],
      invest: ['Autohaus Kühn (Transporter)', 'Werkzeughandel Sauerland'], tilgung: ['Volksbank Darlehen 3104'], zinsen: ['Volksbank Darlehen 3104']
    },
    partnerStamm: {
      'Wohnungsbau Lennetal eG': ['Lennestadt', 'DE', 'Wohnungswirtschaft', 186000, '15.01.2027'], 'Hausverwaltung Sauerland GmbH': ['Olpe', 'DE', 'Hausverwaltung', 92000, '12.12.2026'],
      'Privatkunden Heizungstausch (Sammel)': ['Kreis Olpe', 'DE', 'Privatkunden', 148000, '09.12.2026'], 'Stadt Olpe Gebäudemanagement': ['Olpe', 'DE', 'Öffentliche Hand', 74000, '20.01.2027'],
      'Privatkunden Bad (Sammel)': ['Kreis Olpe', 'DE', 'Privatkunden', 96000, '14.12.2026'], 'Kundendienst Privatkunden (Sammel)': ['Kreis Olpe', 'DE', 'Privatkunden', 0, '–'],
      'Bauträger Hömberg GmbH': ['Attendorn', 'DE', 'Bauträger', 164000, '18.01.2027'], 'Generalunternehmer Rothaar Bau GmbH': ['Siegen', 'DE', 'Generalunternehmer', 58000, '10.12.2026'],
      'Haustechnik Großhandel Westfalen KG': ['Siegen', 'DE', 'Sanitär und Heizung', 64000, '04.12.2026'], 'Heizungstechnik Vertrieb GmbH': ['Allendorf', 'DE', 'Wärmeerzeuger', 88000, '11.12.2026'],
      'Elektro-Großhandel Siegerland': ['Siegen', 'DE', 'Elektromaterial', 9000, '03.12.2026'], 'Badausstattung Kemper': ['Olpe', 'DE', 'Badausstattung', 27000, '08.12.2026'],
      'Trockenbau Yildiz': ['Lennestadt', 'DE', 'Subunternehmer', 18000, '07.12.2026'], 'Fliesenleger Meisterbetrieb Hoff': ['Olpe', 'DE', 'Subunternehmer', 24000, '09.12.2026'], 'Kernbohrungen Seidel': ['Kreuztal', 'DE', 'Subunternehmer', 4000, '05.12.2026']
    },
    szen: { opt: 'Optimistisch: Produktivität +3 Punkte', pess: 'Pessimistisch: Materialpreise +6 %, Zahlungseingänge +10 Tage' },
    struktur: {
      zahlK: [0.1, 0.45, 0.35, 0.1], ustK: 1.17, ustL: 1.19, ustZ: 0.085, opK: 0.6, fordF: 0.8, bestAmp: 38000, est: 44000, kredit: 70000, invest: 85000, investName: 'zwei Montagefahrzeuge', investText: 'der Montagefahrzeuge', kapital: [25000, 50000], invOkt: 9000, invLfd: 1800, tilgung: 4200,
      verkauf: { '2026-06': 6500, '2027-04': 9000 }, anlage: 310000, afaMon: 5400, vorr: 240000, vorrAmp: 60000, vorrPlus: 40000, sonstVG: 35000,
      ek: 290000, vorjahre: 70000, rst: 60000, bankv: 210000, opLKonten: ['5100', '5900'], banken: [Object.assign({}, ST_VB, { anteil: 1 })],
      mieteName: 'Miete Werkstatt, Lager und Büro', tilgungName: 'Tilgung Darlehen 3104', matKontenText: '5100/5900'
    },
    kz: {
      roh: { bra: 56, ziel: [52, 62], reaktion: 'Materialaufschlag, Subunternehmeranteil und Nachträge je Auftrag prüfen.' }, ebitda: { bra: 8.5, ziel: [7, 12] }, ebit: { bra: 6, ziel: [4.5, 9] },
      mat: { bra: 44, ziel: [38, 46], reaktion: 'Materialpreise des Großhandels und Subunternehmeranteil als Treiber trennen.' }, pkq: { bra: 38.5, ziel: [34, 40], reaktion: 'Produktivität und Stundeneinhaltung je Leistungsart prüfen.' },
      dso: { plan: 38, bra: 35, ziel: [20, 40], reaktion: 'Abschlagsrechnungen nach Leistungsstand stellen, Schlussrechnungen zeitnah schreiben.' }, dio: { plan: 68, bra: 55, ziel: [30, 70], reaktion: 'Unfertige Leistungen und Lager getrennt prüfen: Abrechnungsstand je Auftrag.' },
      dpo: { plan: 26, bra: 30, ziel: [20, 40] }, ccc: { plan: 80, bra: 60, ziel: [30, 80] }, ekq: { plan: 34, bra: 24, ziel: [20, 40] }, liq2: { plan: 105, bra: 110, ziel: [100, 150] }
    },
    personal: [['Monteure Heizung und Sanitär', 11, 3400, 'Lohn'], ['Kundendienstmonteure', 3, 3550, 'Lohn'], ['Auszubildende', 4, 1050, 'Lohn', 'azubi'], ['Lager und Fahrdienst (Minijob)', 3, 540, 'Lohn', 'mini', 9],
      ['Meister und Projektleitung', 2, 5000, 'Gehalt'], ['Büro und Abrechnung', 3, 2600, 'Gehalt', 'tz', 25], ['Geschäftsführung', 1, 7500, 'Gehalt']],
    treiber: [
      T('anwesenheitsstunden', 'Anwesenheitsstunden der Monteure', 'h', { basis: 2660, skal: 1, saison: 1, abw: 0.01, streu: 0.02, vorlage: 'Stunden' }),
      T('produktive_stunden', 'Produktive Stunden (auf Aufträge gebucht)', 'h', { dim: 'la', basis: 2130, skal: 1, saison: 1, abw: [-0.03, -0.02, -0.06, -0.05], streu: 0.03, anteil: [0.42, 0.25, 0.2, 0.13], vorlage: 'Stunden' }),
      T('kalk_stunden', 'Kalkulierte Stunden der erbrachten Leistung', 'h', { dim: 'la', aus: { treiber: 'produktive_stunden' }, f: 1, fIst: [0.965, 0.955, 0.885, 0.99], streu: 0.02, vorlage: 'Aufträge' }),
      T('erloes_la', 'Erlöse je Leistungsart', '{W}', { dim: 'la', aus: { bwa: 'gl' }, anteil: [0.44, 0.26, 0.18, 0.12], streu: 0.05, nk: 2, vorlage: 'Aufträge' }),
      T('material_la', 'Materialeinsatz je Leistungsart', '{W}', { dim: 'la', aus: { konten: ['5100'] }, anteil: [0.5, 0.27, 0.17, 0.06], streu: 0.05, nk: 2, vorlage: 'Aufträge' }),
      T('sub_la', 'Subunternehmer je Leistungsart', '{W}', { dim: 'la', aus: { konten: ['5900'] }, anteil: [0.12, 0.3, 0.56, 0.02], streu: 0.06, nk: 2, vorlage: 'Aufträge' }),
      T('auftragsbestand_h', 'Auftragsbestand in Stunden', 'h', { art: 'bestand', basis: 6400, skal: 1, abw: 0.08, streu: 0.06, vorlage: 'Auftragseingang und Auftragsbestand' }),
      T('angebote', 'Abgegebene Angebote', 'Ang', { basis: 64, skal: 1, saison: 1, streu: 0.1, vorlage: 'Auftragseingang und Auftragsbestand' }),
      T('angebote_beauftragt', 'Davon beauftragt', 'Ang', { aus: { treiber: 'angebote' }, f: 0.38, fIst: 0.34, streu: 0.08, vorlage: 'Auftragseingang und Auftragsbestand' }),
      T('unfertige_leistungen', 'Unfertige Leistungen (angefallene Kosten)', '{W}', { art: 'bestand', basis: 148000, skal: 1, abw: 0.22, streu: 0.08, nk: 2, vorlage: 'Unfertige Leistungen' }),
      T('anzahlungen', 'Erhaltene Anzahlungen', '{W}', { art: 'bestand', basis: 72000, skal: 1, abw: -0.1, streu: 0.08, nk: 2, vorlage: 'Unfertige Leistungen' }),
      T('gewaehrleistung', 'Nacharbeit und Gewährleistung', '{W}', { basis: 2600, skal: 1, abw: 0.3, streu: 0.3, nk: 2, vorlage: 'Aufträge' })
    ],
    kennzahlen: [
      KZ('pq', 'Produktivität', 'produktive_stunden / anwesenheitsstunden * 100', 'Produktive Stunden / Anwesenheitsstunden × 100', ' %', 1, 1, 78, [78, 88],
        'Anteil der Anwesenheit der Monteure, der auf Aufträge gebucht und abrechenbar ist.', 'Unproduktive Zeiten trennen: Fahrten, Lager, Nacharbeit, Warten auf Material.', { potArt: 'Ergebnis' }),
      KZ('svs', 'Stundenverrechnungssatz Ist (kostendeckend)', '(b_pers + b_raum + b_inst + b_kfz + b_sonst + b_afa + b_zins) / produktive_stunden', '(Personalkosten + Betriebskosten + Abschreibungen + Zinsen) / produktive Stunden', ' {W}/h', 2, -1, 59, [52, 61],
        'Was eine produktive Stunde kosten muss, damit alle Kosten ohne Material und Subunternehmer gedeckt sind. Noch ohne Unternehmerlohn, Wagnis und Gewinn.', 'Sinkt die Produktivität, steigt der Satz: zuerst Stunden prüfen, dann Kosten.'),
      KZ('erz', 'Erzielter Stundensatz', '(erloes_la - material_la - sub_la) / produktive_stunden', '(Erlöse − Material − Subunternehmer) / produktive Stunden', ' {W}/h', 2, 1, 64, [62, 75],
        'Wertschöpfung je produktiver Stunde. Liegt er über dem kostendeckenden Stundenverrechnungssatz, verdient der Betrieb Geld. Auswertbar je Leistungsart.', 'Leistungsarten unter dem kostendeckenden Satz: Kalkulation, Nachträge und Stundenverbrauch prüfen.', { potArt: 'Ergebnis' }),
      KZ('ste', 'Stundeneinhaltung', 'kalk_stunden / produktive_stunden * 100', 'Kalkulierte Stunden / gebuchte Stunden × 100', ' %', 1, 1, 96, [97, 105],
        'Unter 100 wurden mehr Stunden gebraucht als kalkuliert.', 'Nachkalkulation der größten Aufträge: Kalkulationsfehler, Störungen, nicht berechnete Zusatzleistungen.', { potArt: 'Ergebnis' }),
      KZ('subq', 'Subunternehmerquote', 'k5900 / b_gl * 100', 'Fremdleistungen / Gesamtleistung × 100', ' %', 1, -1, 8, [4, 9],
        'Anteil der Leistung, den Subunternehmer erbringen.', 'Fremdvergabe gegen eigene Kapazität und Marge je Leistungsart rechnen.'),
      KZ('ar', 'Auftragsreichweite', 'auftragsbestand_h / (produktive_stunden / MONATE) * 4.33', 'Auftragsbestand in Stunden / produktive Stunden je Woche', ' Wochen', 1, 1, 12, [8, 16],
        'Für wie viele Wochen die Monteure mit dem Auftragsbestand ausgelastet sind.', 'Unter acht Wochen Angebote nachfassen, über sechzehn Wochen Termine und Preise prüfen.'),
      KZ('aeq', 'Angebotserfolgsquote', 'angebote_beauftragt / angebote * 100', 'Beauftragte Angebote / abgegebene Angebote × 100', ' %', 0, 1, 35, [33, 50],
        'Anteil der Angebote, die zum Auftrag werden.', 'Angebote nach Kundengruppe und Auftragsgröße auswerten, Nachfassen terminieren.'),
      KZ('ufl', 'Unfertige Leistungen in Umsatztagen', '(unfertige_leistungen - anzahlungen) / b_ums * TAGE', '(Unfertige Leistungen − erhaltene Anzahlungen) / Umsatz × Tage', ' Tage', 0, -1, 10, [0, 12],
        'Wie viele Tage Umsatz in angefangenen, noch nicht abgerechneten Aufträgen stecken, soweit nicht durch Anzahlungen gedeckt.', 'Abschlagsrechnungen nach Leistungsstand stellen, fertige Aufträge sofort abrechnen.', { potArt: 'Liquidität' }),
      KZ('gwq', 'Gewährleistungsquote', 'gewaehrleistung / b_ums * 100', 'Kosten für Nacharbeit und Gewährleistung / Umsatz × 100', ' %', 2, -1, 1.2, [0, 1.2],
        'Kosten für Nacharbeit und Gewährleistung im Verhältnis zum Umsatz.', 'Nacharbeit nach Leistungsart und Ursache auswerten.', { potArt: 'Ergebnis' })
    ]
  };

  // Musterdaten laufen mit dem Kalender mit (zeit.js): nächste Termine der Partner und Anlagenverkäufe je Monat
  (function zeit(o) { Object.entries(o || {}).forEach(([k, v]) => { if (k === 'partnerStamm' || k === 'verkauf') window.DELTA_ZEIT.verschiebe(v); else if (v && typeof v === 'object' && !Array.isArray(v)) zeit(v); }); })(PAKETE);
  // =====================================================================
  // Leistungen für den Teilplan Leistung und Mengen (Musterpläne und Einrichtung aus den Planzeilen)
  //   LS(Bezeichnung, Einheit, Anteil am Umsatz, { reihe: [Datenreihe, Dimensionswert] oder preis: Ø-Preis als Startwert,
  //      mat: { Konto: [Art 'einheit' | 'quote', Gewicht] } })
  //   Delta stimmt Preise und Material auf die Planzeilen ab: Umsatz je Leistung = Anteil × Umsatz laut Plan, Preis = Umsatz / Menge;
  //   Material je Konto = Jahreswert laut Plan, verteilt nach Gewicht × Umsatz der Leistung. Konten ohne Bezug zu den Leistungen
  //   (z. B. Energie, erhaltene Skonti) bleiben Zeilen des Ergebnisplans.
  // =====================================================================
  const LS = (bez, einheit, anteil, o) => Object.assign({ bez, einheit, anteil }, o);
  PAKETE.metall.leistungen = [
    LS('Laserteile und Zuschnitte', 'Stk', 0.22, { reihe: ['gutmenge', 0], mat: { '5100': ['einheit', 1.25], '5900': ['quote', 0.3] } }),
    LS('Stanz- und Biegeteile', 'Stk', 0.24, { reihe: ['gutmenge', 1], mat: { '5100': ['einheit', 1.1], '5900': ['quote', 0.6] } }),
    LS('Schweißbaugruppen', 'Stk', 0.34, { reihe: ['gutmenge', 2], mat: { '5100': ['einheit', 0.9], '5900': ['quote', 1.2] } }),
    LS('Montierte Baugruppen', 'Stk', 0.2, { reihe: ['gutmenge', 3], mat: { '5100': ['einheit', 0.8], '5900': ['quote', 1.6] } })
  ];
  PAKETE.weiter.leistungen = [
    LS('Bearbeitete Aluminiumprofile', 'kg', 0.4, { reihe: ['gutteil_menge', 0], mat: { '5100': ['einheit', 1.0], '5900': ['quote', 1.5], '5800': ['quote', 1] } }),
    LS('Rohrbaugruppen', 'kg', 0.27, { reihe: ['gutteil_menge', 1], mat: { '5100': ['einheit', 1.0], '5900': ['quote', 0.6], '5800': ['quote', 1] } }),
    LS('Blechteile', 'kg', 0.25, { reihe: ['gutteil_menge', 2], mat: { '5100': ['einheit', 1.0], '5900': ['quote', 0.8], '5800': ['quote', 1] } }),
    LS('Zukaufteile und Handelsware', 'kg', 0.08, { reihe: ['gutteil_menge', 3], mat: { '5100': ['einheit', 1.3], '5800': ['quote', 1] } })
  ];
  PAKETE.handel.leistungen = [
    LS('Laufen und Fitness', 'Stk', 0.28, { preis: 54, mat: { '5200': ['quote', 0.936], '5800': ['quote', 1] } }),
    LS('Outdoor und Wandern', 'Stk', 0.26, { preis: 89, mat: { '5200': ['quote', 0.954], '5800': ['quote', 1] } }),
    LS('Teamsport', 'Stk', 0.18, { preis: 32, mat: { '5200': ['quote', 1.089], '5800': ['quote', 1] } }),
    LS('Rad', 'Stk', 0.16, { preis: 640, mat: { '5200': ['quote', 1.113], '5800': ['quote', 1] } }),
    LS('Bademode und Sonstiges', 'Stk', 0.12, { preis: 29, mat: { '5200': ['quote', 0.967], '5800': ['quote', 1] } })
  ];
  PAKETE.ecom.leistungen = [
    LS('Verkauf eigener Shop', 'Best', 0.46, { reihe: ['bestellungen', 0], mat: { '5200': ['quote', 1], '5800': ['quote', 1.1] } }),
    LS('Verkauf Amazon', 'Best', 0.31, { reihe: ['bestellungen', 1], mat: { '5200': ['quote', 1], '5800': ['quote', 0.8] } }),
    LS('Verkauf OTTO Market', 'Best', 0.14, { reihe: ['bestellungen', 2], mat: { '5200': ['quote', 1], '5800': ['quote', 1] } }),
    LS('Verkauf eBay', 'Best', 0.09, { reihe: ['bestellungen', 3], mat: { '5200': ['quote', 1], '5800': ['quote', 1] } })
  ];
  PAKETE.handwerk.leistungen = [
    LS('Heizung und Sanierung', 'h', 0.44, { reihe: ['produktive_stunden', 0], mat: { '5100': ['quote', 1.1], '5900': ['quote', 0.9] } }),
    LS('Neubau und Bauträger', 'h', 0.26, { reihe: ['produktive_stunden', 1], mat: { '5100': ['quote', 1.0], '5900': ['quote', 1.5] } }),
    LS('Bad', 'h', 0.18, { reihe: ['produktive_stunden', 2], mat: { '5100': ['quote', 1.0], '5900': ['quote', 0.8] } }),
    LS('Kundendienst', 'h', 0.12, { reihe: ['produktive_stunden', 3], mat: { '5100': ['quote', 0.6], '5900': ['quote', 0.2] } })
  ];

  // =====================================================================
  // BWA je Paket (Vorgabe 07.12.2026): verfeinert die Standard-BWA, Rohertrag und EBITDA bis Ergebnis bleiben gleich.
  //   BZ(Schlüssel, Name?)                    Standardzeile oder Standardsumme unverändert, Name änderbar
  //   BU(Schlüssel, Name, Basis, [Konten])     Unterzeile einer Standardzeile; ohne Konten = Rest der Basis (genau eine je Basis)
  //   BS(Schlüssel, Name, [Bestandteile])      Summe; '-' zieht ab. Trägt sie den Schlüssel einer Standardzeile, muss der Wert gleich sein
  //   BQ(Schlüssel, Name, Zähler, Nenner, Richtung)   Quote in %; Richtung 1 = höher ist besser, −1 = niedriger ist besser
  // =====================================================================
  const BZ = (key, name) => ({ key, name, art: 'z' }), BU = (key, name, basis, konten) => ({ key, name, art: 'u', basis, konten });
  const BS = (key, name, summe) => ({ key, name, art: 's', summe }), BQ = (key, name, z, n, dir) => ({ key, name, art: 'q', z, n, dir });
  const BWA_ENDE = [BZ('afa'), BZ('ebit'), BZ('zins'), BZ('ebt'), BZ('steu'), BZ('jue')];
  PAKETE.metall.bwa = [
    BZ('ums'), BZ('best'), BZ('gl'),
    BU('matroh', 'Roh-, Hilfs- und Betriebsstoffe', 'mat', ['5100']), BU('energie', 'Energie Fertigung', 'mat', ['5190']), BU('fremd', 'Fremdleistungen', 'mat', ['5900']),
    BU('matrest', 'Übriger Materialaufwand', 'mat'), BS('mat', 'Materialaufwand', ['matroh', 'energie', 'fremd', 'matrest']),
    BZ('roh'), BQ('qroh', 'Rohertragsquote', 'roh', 'gl', 1), BZ('sbe'), BZ('brh'),
    BZ('pers'), BQ('qpers', 'Personalkostenquote', 'pers', 'gl', -1), BZ('raum'), BZ('inst'), BZ('kfz'), BZ('sonst'),
    BZ('ebitda'), BQ('qebitda', 'EBITDA-Marge', 'ebitda', 'gl', 1)
  ].concat(BWA_ENDE);
  PAKETE.weiter.bwa = [
    BU('erl', 'Erlöse aus Bearbeitung und Lieferung', 'ums', ['4400', '4125']), BU('mtz', 'Materialteuerungszuschläge', 'ums', ['4405']), BU('schm', 'Erlösschmälerungen', 'ums'),
    BS('ums', 'Umsatzerlöse', ['erl', 'mtz', 'schm']), BZ('best'), BZ('gl'),
    BU('vormat', 'Vormaterial', 'mat', ['5100']), BU('bezug', 'Bezugsnebenkosten', 'mat', ['5800']), BU('fremd', 'Fremdbearbeitung (Eloxal, Pulver)', 'mat', ['5900']),
    BU('energie', 'Energie Fertigung', 'mat', ['5190']), BU('matrest', 'Übriger Materialaufwand', 'mat'), BS('mat', 'Materialaufwand', ['vormat', 'bezug', 'fremd', 'energie', 'matrest']),
    BZ('roh'), BQ('qroh', 'Rohertragsquote', 'roh', 'gl', 1), BQ('qmtz', 'Materialteuerungszuschläge zu Vormaterial', 'mtz', 'vormat', 1), BZ('sbe'), BZ('brh'),
    BZ('pers'), BQ('qpers', 'Personalkostenquote', 'pers', 'gl', -1), BZ('raum'), BZ('inst'), BZ('kfz'),
    BU('fracht', 'Ausgangsfrachten', 'sonst', ['6740']), BU('sonstr', 'Übrige sonstige Kosten', 'sonst'), BS('sonst', 'Sonstige Kosten', ['fracht', 'sonstr']),
    BZ('ebitda'), BQ('qebitda', 'EBITDA-Marge', 'ebitda', 'gl', 1)
  ].concat(BWA_ENDE);
  PAKETE.handel.bwa = [
    BU('erl', 'Warenerlöse', 'ums', ['4400']), BU('schm', 'Erlösschmälerungen', 'ums'), BS('ums', 'Umsatzerlöse netto', ['erl', 'schm']),
    BU('wein', 'Wareneingang', 'mat', ['5200']), BU('bezug', 'Bezugsnebenkosten', 'mat', ['5800']), BU('skonti', 'Erhaltene Skonti und Boni', 'mat'),
    BS('mat', 'Wareneinsatz', ['wein', 'bezug', 'skonti']),
    BS('roh', 'Rohertrag (Handelsspanne)', ['ums', '-mat']), BQ('qroh', 'Handelsspanne in %', 'roh', 'ums', 1), BZ('sbe'),
    BZ('pers'), BQ('qpers', 'Personalkostenquote', 'pers', 'ums', -1),
    BU('miete', 'Miete Filialen und Lager', 'raum', ['6310']), BU('nebenk', 'Energie und Nebenkosten', 'raum'), BS('raum', 'Raumkosten', ['miete', 'nebenk']),
    BQ('qraum', 'Raumkostenquote', 'raum', 'ums', -1), BZ('inst'), BZ('kfz'),
    BU('werbung', 'Werbung', 'sonst', ['6600']), BU('geld', 'Kartengebühren und Geldverkehr', 'sonst', ['6855']), BU('sonstr', 'Übrige sonstige Kosten', 'sonst'),
    BS('sonst', 'Sonstige Kosten', ['werbung', 'geld', 'sonstr']),
    BS('ebitda', 'EBITDA', ['roh', 'sbe', '-pers', '-raum', '-inst', '-kfz', '-sonst']), BQ('qebitda', 'EBITDA-Marge', 'ebitda', 'ums', 1)
  ].concat(BWA_ENDE);
  PAKETE.ecom.bwa = [
    BU('erl', 'Warenerlöse', 'ums', ['4400', '4125']), BU('rabatt', 'Rabatte und Gutscheine', 'ums'), BS('ums', 'Nettoumsatz', ['erl', 'rabatt']),
    BU('wein', 'Wareneingang', 'mat', ['5200']), BU('zoll', 'Bezugsnebenkosten und Zölle', 'mat'), BS('mat', 'Wareneinsatz', ['wein', 'zoll']),
    BS('roh', 'Rohertrag (Deckungsbeitrag I)', ['ums', '-mat']), BQ('qroh', 'DB-I-Quote', 'roh', 'ums', 1),
    BU('versand', 'Versand, Verpackung und Retouren', 'sonst', ['6710', '6740', '6745']), BU('gebuehr', 'Marktplatz- und Zahlungsgebühren', 'sonst', ['6770', '6855']),
    BS('db2', 'Deckungsbeitrag II', ['roh', '-versand', '-gebuehr']), BQ('qdb2', 'DB-II-Quote', 'db2', 'ums', 1),
    BU('werbung', 'Werbung (Performance-Marketing)', 'sonst', ['6600']), BS('db3', 'Deckungsbeitrag III', ['db2', '-werbung']), BQ('qdb3', 'DB-III-Quote', 'db3', 'ums', 1),
    BZ('sbe'), BZ('pers'), BQ('qpers', 'Personalkostenquote', 'pers', 'ums', -1), BZ('raum'), BZ('inst'), BZ('kfz'), BU('sonstr', 'Übrige sonstige Kosten', 'sonst'),
    BS('ebitda', 'EBITDA', ['db3', 'sbe', '-pers', '-raum', '-inst', '-kfz', '-sonstr']), BQ('qebitda', 'EBITDA-Marge', 'ebitda', 'ums', 1)
  ].concat(BWA_ENDE);
  PAKETE.handwerk.bwa = [
    BU('erl', 'Erlöse aus Aufträgen', 'ums', ['4400', '4337']), BU('schm', 'Erlösschmälerungen', 'ums'), BS('ums', 'Umsatzerlöse', ['erl', 'schm']),
    BZ('best', 'Veränderung unfertige Leistungen'), BZ('gl'),
    BU('material', 'Material', 'mat', ['5100']), BU('fremd', 'Fremdleistungen (Subunternehmer)', 'mat', ['5900']), BU('matrest', 'Übriger Materialaufwand', 'mat'),
    BS('mat', 'Material und Fremdleistungen', ['material', 'fremd', 'matrest']),
    BZ('roh'), BQ('qroh', 'Rohertragsquote', 'roh', 'gl', 1), BZ('sbe'), BZ('brh'),
    BZ('pers'), BQ('qpers', 'Personalkostenquote', 'pers', 'gl', -1), BZ('raum'), BZ('inst', 'Werkzeuge und Instandhaltung'),
    BZ('kfz', 'Fahrzeugkosten (Baustellen und Kundendienst)'), BQ('qkfz', 'Fahrzeugkostenquote', 'kfz', 'gl', -1), BZ('sonst'),
    BZ('ebitda'), BQ('qebitda', 'EBITDA-Marge', 'ebitda', 'gl', 1)
  ].concat(BWA_ENDE);

  // Personal (07.12.2026): Musterwerte je Paket für die Vollzeit-Wochenstunden und die Sollquoten der Zeiterfassung. Sie gelten nur für
  // Mustermandanten; echte Mandanten legen sie in den Stammdaten fest (mit Verlauf). Rollen unter personal: [Bezeichnung, Köpfe, Ø-Gehalt,
  // Lohn oder Gehalt, Beschäftigungsart (vz, tz, mini, azubi, aush; ohne Angabe Vollzeit), Wochenstunden je Kopf (Teilzeit, Minijob, Aushilfen)]
  PAKETE.metall.personalZeit = { vzstd: 35, krank: 5.5, ueber: 3 };
  PAKETE.weiter.personalZeit = { vzstd: 35, krank: 5, ueber: 3 };
  PAKETE.handel.personalZeit = { vzstd: 37.5, krank: 5, ueber: 2 };
  PAKETE.ecom.personalZeit = { vzstd: 40, krank: 4.5, ueber: 2 };
  PAKETE.handwerk.personalZeit = { vzstd: 39, krank: 5, ueber: 4 };

  window.DELTA_PAKETE = { PAKETE, formel };
})();
