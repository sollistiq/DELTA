/* Delta – Datenmodell mit Musterdaten.
   Ein Modell für alle Ansichten: Konten (SKR04) → Buchungen, Bank-Kategorien → Bankumsätze,
   daraus BWA, Bilanz, Liquidität, Kennzahlen. Alle Zahlen fiktiv. */
(function () {
  'use strict';

  // ---------- Hilfen ----------
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const MNAMEN = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const MLANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MONATE = [];
  for (let y = 2025; y <= 2027; y++) for (let m = 0; m < 12; m++) MONATE.push({ key: y + '-' + String(m + 1).padStart(2, '0'), y, m, kurz: MNAMEN[m] + ' ' + String(y).slice(2), lang: MLANG[m] + ' ' + y });
  const idx = (key) => MONATE.findIndex((x) => x.key === key);
  const SAISON = [0.93, 0.97, 1.03, 0.98, 0.97, 1.02, 0.97, 0.88, 1.04, 1.07, 1.03, 0.86];
  const SSUM = SAISON.reduce((a, b) => a + b, 0);
  const round2 = (v) => Math.round(v * 100) / 100;

  // Zerlegt einen Betrag in n Teile, deren Summe exakt stimmt
  function zerlege(r, total, n) {
    const w = []; for (let i = 0; i < n; i++) w.push(0.35 + r());
    const s = w.reduce((a, b) => a + b, 0);
    let rest = round2(total);
    return w.map((x, i) => { if (i === n - 1) return round2(rest); const v = round2(total * x / s); rest = round2(rest - v); return v; });
  }

  // ---------- Stammdaten Konten (SKR04) ----------
  // [Konto, Bezeichnung, BWA-Zeile, Jahresplan 2026 in €, Partner, Gegenkonto, Abweichung Ist ggü. Plan]
  const KONTEN = [
    ['4400', 'Erlöse 19 % USt', 'ums', 7900000, ['Stahlbau Hennecke GmbH', 'Fördertechnik Kraemer KG', 'Behälterbau Siebel GmbH', 'Landmaschinen Vogt AG', 'Anlagenbau Rademacher GmbH', 'Gerüstbau Holtkamp KG', 'Nutzfahrzeuge Brinkmann GmbH'], '1200', 0.006],
    ['4125', 'Steuerfreie innergemeinschaftliche Lieferungen', 'ums', 3080000, ['Van den Berg Machinebouw B.V.', 'Metalurgia Kowalski Sp. z o.o.', 'Industrietechnik Huber GmbH (AT)'], '1200', 0.01],
    ['4120', 'Steuerfreie Umsätze Drittland', 'ums', 1450000, ['Swiss Lift Components AG', 'Nordic Crane AS'], '1200', -0.02],
    ['4720', 'Erlösschmälerungen 19 % USt', 'ums', -120000, ['Skonto Stahlbau Hennecke GmbH', 'Skonto Behälterbau Siebel GmbH', 'Bonus Landmaschinen Vogt AG'], '1200', 0.05],
    ['4800', 'Bestandsveränderungen fertige Erzeugnisse', 'best', 0, ['Inventurabgrenzung'], '1110', 0],
    ['4830', 'Sonstige betriebliche Erträge', 'sbe', 60000, ['Metallrecycling Jung (Schrott)', 'Provinzial Versicherungserstattung'], '1800', 0.04],
    ['5100', 'Einkauf Roh-, Hilfs- und Betriebsstoffe', 'mat', 4600000, ['Stahlhandel Westfalen GmbH', 'Blechcenter Ruhr GmbH', 'Schrauben Lange KG', 'Schweißtechnik Bode GmbH'], '3300', 0.03],
    ['5900', 'Fremdleistungen', 'mat', 1100000, ['Verzinkerei Lennetal GmbH', 'Pulverbeschichtung Sauer KG', 'Laserzuschnitt Hoppe GmbH'], '3300', 0.015],
    ['5190', 'Energiestoffe Fertigung', 'mat', 580000, ['Stadtwerke Lennestadt', 'Gasversorgung Südwestfalen'], '3300', 0.02],
    ['6000', 'Löhne', 'pers', 1950000, ['Lohn Fertigung Halle 1', 'Lohn Fertigung Halle 2', 'Lohn Versand', 'Lohn Instandhaltung'], '3720', 0.012],
    ['6020', 'Gehälter', 'pers', 1010000, ['Gehalt Verwaltung', 'Gehalt Vertrieb', 'Gehalt Arbeitsvorbereitung und QS'], '3720', 0.005],
    ['6110', 'Gesetzliche soziale Aufwendungen', 'pers', 710000, ['AOK NordWest', 'Techniker Krankenkasse', 'Barmer', 'DAK-Gesundheit'], '3740', 0.01],
    ['6130', 'Beiträge Berufsgenossenschaft', 'pers', 70000, ['BG Holz und Metall'], '3300', 0],
    ['6310', 'Miete', 'raum', 127200, ['Grundstücksgesellschaft Kirchhundem GbR'], '1800', 0],
    ['6450', 'Reparaturen und Instandhaltung', 'inst', 163000, ['Hydraulik Service Peters', 'Elektro Schmelzer GmbH', 'Kran-Service Arndt'], '3300', -0.04],
    ['6500', 'Fahrzeugkosten', 'kfz', 60000, ['Autohaus Kühn', 'Tankkarten-Abrechnung', 'Provinzial Kfz-Versicherung'], '3300', 0.03],
    ['6600', 'Werbekosten', 'sonst', 30000, ['Messe Essen', 'Druckerei Linnepe'], '3300', -0.1],
    ['6825', 'Rechts- und Beratungskosten', 'sonst', 54000, ['Steuerberatung Klein und Partner', 'Rechtsanwälte Brandt'], '3300', 0],
    ['6300', 'Sonstige betriebliche Aufwendungen', 'sonst', 170000, ['Telekom Deutschland', 'IHK Siegen', 'Bürobedarf Thiele', 'Versicherungskammer'], '3300', -0.02],
    ['6220', 'Abschreibungen auf Sachanlagen', 'afa', 430000, ['AfA lt. Anlagenspiegel'], '0440', 0],
    ['6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'afa', 30000, ['AfA Software lt. Anlagenspiegel'], '0135', 0],
    ['7310', 'Zinsaufwand Darlehen', 'zins', 87000, ['Sparkasse Darlehen 4711', 'Volksbank Darlehen 0815'], '1800', 0],
    ['7600', 'Körperschaftsteuer und Gewerbesteuer', 'steu', 170000, ['Finanzamt Olpe'], '1800', 0]
  ];

  // BWA-Struktur (angelehnt an DATEV-BWA): [Schlüssel, Bezeichnung, Art, Vorzeichen]
  const BWA = [
    ['ums', 'Umsatzerlöse', 'p', 1], ['best', 'Bestandsveränderungen', 'p', 1], ['gl', 'Gesamtleistung', 's', 0],
    ['mat', 'Materialaufwand', 'p', -1], ['roh', 'Rohertrag', 's', 0], ['sbe', 'Sonstige betriebliche Erträge', 'p', 1], ['brh', 'Betrieblicher Rohertrag', 's', 0],
    ['pers', 'Personalkosten', 'p', -1], ['raum', 'Raumkosten', 'p', -1], ['inst', 'Instandhaltung', 'p', -1], ['kfz', 'Fahrzeugkosten', 'p', -1], ['sonst', 'Sonstige Kosten', 'p', -1],
    ['ebitda', 'EBITDA', 's', 0], ['afa', 'Abschreibungen', 'p', -1], ['ebit', 'Betriebsergebnis (EBIT)', 's', 0], ['zins', 'Zinsaufwand', 'p', -1],
    ['ebt', 'Ergebnis vor Steuern', 's', 0], ['steu', 'Ertragsteuern', 'p', -1], ['jue', 'Ergebnis nach Steuern', 's', 0]
  ];
  const SUMMEN = {
    gl: ['ums', 'best'], roh: ['gl', '-mat'], brh: ['roh', 'sbe'], ebitda: ['brh', '-pers', '-raum', '-inst', '-kfz', '-sonst'],
    ebit: ['ebitda', '-afa'], ebt: ['ebit', '-zins'], jue: ['ebt', '-steu']
  };

  // Liquiditäts-Kategorien (angelehnt an Agicap: Einzahlungen/Auszahlungen × Operativ/Investition/Finanzierung)
  const KATEGORIEN = [
    { id: 'ein', name: 'Einzahlungen', typ: 'ein', kinder: [
      { id: 'ein_op', name: 'Operativer Cashflow', kinder: [
        { id: 'kunden', name: 'Kundenzahlungen', tag: 'spread' }, { id: 'sonst_ein', name: 'Sonstige Einzahlungen', tag: 15 }] },
      { id: 'ein_inv', name: 'Investitionsströme', kinder: [{ id: 'anlagenverkauf', name: 'Anlagenverkäufe', tag: 20 }] },
      { id: 'ein_fin', name: 'Finanzierungsströme', kinder: [{ id: 'kredit_ein', name: 'Darlehensauszahlungen', tag: 5 }] }] },
    { id: 'aus', name: 'Auszahlungen', typ: 'aus', kinder: [
      { id: 'aus_op', name: 'Operativer Cashflow', kinder: [
        { id: 'lieferanten', name: 'Lieferanten Material und Fremdleistungen', tag: 'spread' }, { id: 'loehne', name: 'Löhne und Gehälter', tag: 28 },
        { id: 'sozial', name: 'Sozialversicherung und Lohnsteuer', tag: 26 }, { id: 'miete', name: 'Miete', tag: 3 },
        { id: 'betrieb', name: 'Sonstige Betriebsausgaben', tag: 'spread' }, { id: 'ust', name: 'Umsatzsteuer-Zahllast', tag: 10 },
        { id: 'ertragst', name: 'Ertragsteuer-Vorauszahlungen', tag: 10 }] },
      { id: 'aus_inv', name: 'Investitionsströme', kinder: [{ id: 'invest', name: 'Investitionen', tag: 15 }] },
      { id: 'aus_fin', name: 'Finanzierungsströme', kinder: [{ id: 'tilgung', name: 'Tilgung Darlehen', tag: 30 }, { id: 'zinsen', name: 'Zinsen Darlehen', tag: 30 }] }] }
  ];
  const BLAETTER = [];
  KATEGORIEN.forEach((t) => t.kinder.forEach((g) => g.kinder.forEach((b) => BLAETTER.push(Object.assign({ typ: t.typ, gruppe: g.id }, b)))));

  const PARTNER_BANK = {
    kunden: null, sonst_ein: ['Metallrecycling Jung', 'Provinzial Versicherung'], anlagenverkauf: ['Gebrauchtmaschinen Rensing'], kredit_ein: ['Sparkasse Olpe'],
    lieferanten: null, loehne: ['Lohnzahlung Mitarbeitende'], sozial: ['AOK NordWest', 'Techniker Krankenkasse', 'Barmer', 'Finanzamt Olpe Lohnsteuer'],
    miete: ['Grundstücksgesellschaft Kirchhundem GbR'], betrieb: ['Hydraulik Service Peters', 'Telekom Deutschland', 'Autohaus Kühn', 'Tankkarten-Abrechnung', 'IHK Siegen', 'BG Holz und Metall', 'Steuerberatung Klein und Partner'],
    ust: ['Finanzamt Olpe USt-Voranmeldung'], ertragst: ['Finanzamt Olpe Vorauszahlung'], invest: ['Trumpf Maschinenhandel (fiktiv)', 'Werkzeugbau Kessler'],
    tilgung: ['Sparkasse Olpe Darlehen 4711', 'Volksbank Darlehen 0815'], zinsen: ['Sparkasse Olpe Darlehen 4711', 'Volksbank Darlehen 0815']
  };

  const MANDANTEN = [
    { id: 'mm', name: 'Musterfirma Metallbau GmbH', kurz: 'MM', branche: 'Herstellung von Metallerzeugnissen', paket: 'Metall', faktor: 1, seed: 11, buchungen: true, kkLinie: 1000000, start: 640000 },
    { id: 'ms', name: 'Muster Stanztechnik KG', kurz: 'MS', branche: 'Schmiede-, Press- und Stanzteile', paket: 'Metall', faktor: 0.58, seed: 29, buchungen: false, kkLinie: 600000, start: 380000 }
  ];

  const IST_ENDE = '2026-10';   // letzte SuSa
  const BANK_ENDE = '2026-11';  // Bankumsätze bis heute
  const HEUTE = '2026-11-30';

  function baue(md) {
    const r = rng(md.seed);
    const iEnde = idx(IST_ENDE), bEnde = idx(BANK_ENDE);
    const konten = {};
    // Monatswerte je Konto: plan, ist (Vorzeichen: Erträge +, Aufwand +; die Richtung steht in BWA)
    KONTEN.forEach(([nr, name, zeile, jahr, partner, gegen, abw]) => {
      const plan = [], ist = [];
      MONATE.forEach((mo, i) => {
        const basis = jahr * md.faktor * SAISON[mo.m] / SSUM * (mo.y === 2027 ? 1.04 : mo.y === 2025 ? 0.955 : 1);
        let p = zeile === 'afa' || nr === '6310' ? jahr * md.faktor / 12 * (mo.y === 2025 ? 0.96 : 1) : basis;
        if (nr === '4800') p = 0;
        if (nr === '7600') p = mo.m % 3 === 2 ? jahr * md.faktor / 4 : 0;
        plan.push(round2(p));
        let v = p * (1 + abw * (mo.y === 2026 ? 1 : 0.4) + (r() - 0.5) * (zeile === 'afa' || nr === '6310' || nr === '7600' ? 0 : 0.07));
        if (nr === '4800') v = (r() - 0.45) * 60000 * md.faktor;
        ist.push(i <= iEnde ? round2(v) : null);
      });
      konten[nr] = { nr, name, zeile, partner, gegen, plan, ist, buchungen: {} };
    });
    // Einzelbuchungen je Konto und Ist-Monat
    let beleg = 1000;
    Object.values(konten).forEach((k) => {
      k.ist.forEach((v, i) => {
        if (v == null) return;
        const mo = MONATE[i];
        const n = Math.abs(v) < 1 ? 0 : k.partner.length === 1 ? 1 : Math.min(9, 3 + Math.floor(r() * 6));
        const teile = n ? zerlege(r, v, n) : [];
        k.buchungen[mo.key] = teile.map((b, j) => {
          const tag = Math.min(28, 1 + Math.floor(r() * 28));
          const partner = k.partner[j % k.partner.length];
          const pre = k.zeile === 'ums' ? 'AR' : k.gegen === '3300' ? 'ER' : k.zeile === 'pers' ? 'LO' : 'BU';
          return { datum: String(tag).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, beleg: pre + '-' + String(mo.y).slice(2) + '-' + (beleg++), text: (k.zeile === 'ums' ? 'Rechnung ' : k.zeile === 'pers' ? '' : '') + partner, partner, betrag: b, gegen: k.gegen };
        }).sort((a, b) => a.datum.localeCompare(b.datum));
      });
    });

    // BWA-Werte je Monat (art: 'ist' | 'plan' | 'fc')
    function zeileWert(key, i, art) {
      if (SUMMEN[key]) return SUMMEN[key].reduce((a, t) => a + (t[0] === '-' ? -zeileWert(t.slice(1), i, art) : zeileWert(t, i, art)), 0);
      return Object.values(konten).filter((k) => k.zeile === key).reduce((a, k) => {
        const v = art === 'plan' ? k.plan[i] : art === 'fc' ? (k.ist[i] != null ? k.ist[i] : k.plan[i]) : k.ist[i];
        return a + (v || 0);
      }, 0);
    }

    // ---------- Liquidität ----------
    const R = (i, art) => zeileWert('ums', i, art);
    const M = (i, art) => zeileWert('mat', i, art);
    const K = (nr, i, art) => { const k = konten[nr]; const v = art === 'plan' ? k.plan[i] : (k.ist[i] != null ? k.ist[i] : k.plan[i]); return v || 0; };
    function flussBasis(id, i, art) {
      const mo = MONATE[i];
      const v = (j) => (j >= 0 ? R(j, art) : R(i, art));
      switch (id) {
        case 'kunden': return (0.33 * v(i - 1) + 0.55 * v(i - 2) + 0.12 * v(i - 3)) * 1.13;
        case 'sonst_ein': return K('4830', i, art);
        case 'anlagenverkauf': return mo.key === '2026-06' ? 18500 * md.faktor : mo.key === '2027-04' ? 24000 * md.faktor : 0;
        case 'kredit_ein': return mo.key === '2027-03' ? 480000 * md.faktor : 0;
        case 'lieferanten': return (0.55 * M(i - 1 >= 0 ? i - 1 : i, art) + 0.45 * M(i, art)) * 1.17;
        case 'loehne': return 0.63 * (K('6000', i, art) + K('6020', i, art));
        case 'sozial': return K('6110', i, art) + 0.37 * (K('6000', i, art) + K('6020', i, art));
        case 'miete': return K('6310', i, art) * 1.0;
        case 'betrieb': return (K('6450', i, art) + K('6500', i, art) + K('6600', i, art) + K('6825', i, art) + K('6300', i, art) + K('6130', i, art)) * 1.15;
        case 'ust': return 0.071 * v(i - 1);
        case 'ertragst': return [2, 5, 8, 11].includes(mo.m) ? 170000 * md.faktor / 4 : 0;
        case 'invest': return mo.key === '2027-03' ? 520000 * md.faktor : mo.key === '2026-10' ? 54000 * md.faktor : 8500 * md.faktor;
        case 'tilgung': return 21000 * md.faktor;
        case 'zinsen': return K('7310', i, art);
        default: return 0;
      }
    }
    const SZEN = {
      haupt: { name: 'Hauptszenario', f: {} },
      opt: { name: 'Optimistisch: Auftragseingang +5 %', f: { kunden: 1.05, lieferanten: 1.03 } },
      pess: { name: 'Pessimistisch: Stahlpreis +8 %, Zahlungsziele +10 Tage', f: { kunden: 0.9, lieferanten: 1.08 } }
    };
    const liq = {};
    Object.keys(SZEN).forEach((sz) => {
      const werte = {}; // id -> Array je Monat
      BLAETTER.forEach((b) => { werte[b.id] = MONATE.map((mo, i) => { const ist = i <= bEnde; const f = !ist && SZEN[sz].f[b.id] ? SZEN[sz].f[b.id] : 1; return round2(flussBasis(b.id, i, ist ? 'ist' : 'fc') * f * (ist ? 1 : 1)); }); });
      const budget = {}; BLAETTER.forEach((b) => { budget[b.id] = MONATE.map((mo, i) => round2(flussBasis(b.id, i, 'plan'))); });
      const anfang = [], ende = [];
      let bestand = md.start;
      MONATE.forEach((mo, i) => {
        anfang.push(round2(bestand));
        const netto = BLAETTER.reduce((a, b) => a + (b.typ === 'ein' ? 1 : -1) * werte[b.id][i], 0);
        bestand += netto; ende.push(round2(bestand));
      });
      liq[sz] = { name: SZEN[sz].name, werte, budget, anfang, ende };
    });

    // Bankumsätze (Ist) je Kategorie und Monat, summengleich
    const bankkonten = [{ id: 'spk', name: 'Sparkasse Olpe', iban: 'DE12 4625 0049 •••• 4711', anteil: 0.68 }, { id: 'vb', name: 'Volksbank Südwestfalen', iban: 'DE87 4476 1534 •••• 0815', anteil: 0.32 }];
    const kunden = KONTEN.filter((k) => ['4400', '4125', '4120'].includes(k[0])).flatMap((k) => k[4]);
    const lief = KONTEN.filter((k) => ['5100', '5900', '5190'].includes(k[0])).flatMap((k) => k[4]);
    const bank = {}; let tx = 5000;
    const transaktionen = [];
    BLAETTER.forEach((b) => {
      bank[b.id] = {};
      liq.haupt.werte[b.id].forEach((v, i) => {
        if (i > bEnde || Math.abs(v) < 1) return;
        const mo = MONATE[i];
        const partner = b.id === 'kunden' ? kunden : b.id === 'lieferanten' ? lief : PARTNER_BANK[b.id];
        const n = b.id === 'kunden' ? 10 + Math.floor(r() * 8) : b.id === 'lieferanten' ? 8 + Math.floor(r() * 6) : Math.min(partner.length, 1 + Math.floor(r() * 3));
        const teile = zerlege(r, v, n);
        bank[b.id][mo.key] = teile.map((betrag, j) => {
          const tag = typeof b.tag === 'number' ? Math.min(28, b.tag + (j % 2)) : 1 + Math.floor(r() * 28);
          const p = partner[Math.floor(r() * partner.length)];
          const t = { id: 'T' + (tx++), datum: String(tag).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, iso: mo.key + '-' + String(tag).padStart(2, '0'),
            text: p + (b.id === 'kunden' ? ' · RE ' + (26000 + Math.floor(r() * 9000)) : b.id === 'lieferanten' ? ' · Rg ' + (4000 + Math.floor(r() * 5000)) : ''), partner: p,
            betrag: b.typ === 'ein' ? betrag : -betrag, kat: b.id, konto: r() < bankkonten[0].anteil ? 'spk' : 'vb', monat: mo.key };
          transaktionen.push(t); return t;
        }).sort((a, b) => a.iso.localeCompare(b.iso));
      });
    });
    // einige unkategorisierte Umsätze im laufenden Monat
    transaktionen.filter((t) => t.monat === BANK_ENDE && t.kat === 'betrieb').slice(0, 5).forEach((t) => { t.unkat = true; t.vorschlag = 'Sonstige Betriebsausgaben'; });

    // Erwartete Transaktionen (Prognose): offene Posten + Wiederholungen
    const erwartet = []; let ex = 9000;
    const offenAus = Object.values(konten).filter((k) => k.zeile === 'ums' && k.nr !== '4720');
    // offene Kundenrechnungen aus Sep/Okt
    ['2026-09', '2026-10'].forEach((mk) => offenAus.forEach((k) => (k.buchungen[mk] || []).forEach((b) => {
      const brutto = round2(b.betrag * (k.nr === '4400' ? 1.19 : 1));
      const faellig = mk === '2026-09' ? '2026-11-' + String(5 + Math.floor(r() * 24)).padStart(2, '0') : '2026-12-' + String(1 + Math.floor(r() * 27)).padStart(2, '0');
      if (mk === '2026-09' && r() < 0.55) return; // bereits bezahlt
      erwartet.push({ id: 'E' + (ex++), text: b.text.replace('Rechnung ', '') + ' · ' + b.beleg, partner: b.text.replace('Rechnung ', ''), betrag: brutto, faellig, kat: 'kunden', sicher: r() < 0.7, quelle: 'Offener Posten (Debitoren)' });
    })));
    // offene Lieferantenrechnungen
    ['2026-10'].forEach((mk) => ['5100', '5900'].forEach((nr) => (konten[nr].buchungen[mk] || []).forEach((b) => {
      erwartet.push({ id: 'E' + (ex++), text: b.text + ' · ' + b.beleg, partner: b.text, betrag: -round2(b.betrag * 1.19), faellig: (r() < 0.3 ? '2026-11-' + String(18 + Math.floor(r() * 10)) : '2026-12-' + String(2 + Math.floor(r() * 25)).padStart(2, '0')), kat: 'lieferanten', sicher: true, quelle: 'Offener Posten (Kreditoren)' });
    })));
    // überfällige (Fälligkeit vor heute)
    erwartet.forEach((e) => { e.ueberfaellig = e.faellig < HEUTE; });
    // Wiederholungen
    const wiederholungen = [
      { name: 'Löhne und Gehälter', kat: 'loehne', rhythmus: 'monatlich', tag: 28, betrag: -round2(liq.haupt.werte.loehne[idx('2026-12')]), naechste: '28.12.2026' },
      { name: 'Sozialversicherung', kat: 'sozial', rhythmus: 'monatlich', tag: 26, betrag: -round2(liq.haupt.werte.sozial[idx('2026-12')]), naechste: '26.12.2026' },
      { name: 'Miete Halle und Büro', kat: 'miete', rhythmus: 'monatlich', tag: 3, betrag: -round2(liq.haupt.werte.miete[idx('2026-12')]), naechste: '03.12.2026' },
      { name: 'Tilgung Darlehen 4711 und 0815', kat: 'tilgung', rhythmus: 'monatlich', tag: 30, betrag: -21000 * md.faktor, naechste: '30.12.2026' },
      { name: 'USt-Voranmeldung', kat: 'ust', rhythmus: 'monatlich', tag: 10, betrag: -round2(liq.haupt.werte.ust[idx('2026-12')]), naechste: '10.12.2026' },
      { name: 'Ertragsteuer-Vorauszahlung', kat: 'ertragst', rhythmus: 'quartalsweise', tag: 10, betrag: -42500 * md.faktor, naechste: '10.12.2026' }
    ];

    // ---------- Bilanz (Monatsende) ----------
    const bilanz = MONATE.map((mo, i) => {
      const art = i <= iEnde ? 'ist' : 'fc';
      const rev = (j) => R(Math.max(0, j), art);
      const anlage = 3420000 * md.faktor - (i - idx('2026-01')) * 38000 * md.faktor + (i >= idx('2027-03') ? 520000 * md.faktor : 0);
      const vorr = (1950000 + 160000 * Math.sin(i / 2) + (i > idx('2026-03') && i <= iEnde ? 190000 : 0)) * md.faktor;
      const ford = (rev(i) * 1.13 * 0.6 + rev(i - 1) * 1.13 * 0.75 + rev(i - 2) * 1.13 * 0.12);
      const liquide = Math.max(0, liq.haupt.ende[i]);
      const sonstVG = 210000 * md.faktor;
      const aktiva = anlage + vorr + ford + liquide + sonstVG;
      let erg = 0; for (let j = 0; j <= i; j++) if (MONATE[j].y === mo.y) erg += zeileWert('jue', j, art);
      const ek = (3498000 + (mo.y === 2027 ? 560000 : 0)) * md.faktor + erg;
      const rst = 640000 * md.faktor;
      const bankv = (2150000 - (i - idx('2026-01')) * 21000 + (i >= idx('2027-03') ? 480000 : 0)) * md.faktor;
      const kk = Math.max(0, -liq.haupt.ende[i]);
      const vll = (M(i, art) * 1.19 * 0.55 + M(Math.max(0, i - 1), art) * 1.19 * 0.25);
      const sonstV = aktiva - ek - rst - bankv - kk - vll;
      return { anlage, vorr, ford, liquide, sonstVG, aktiva, ek, erg, rst, bankv, kk, vll, sonstV, passiva: aktiva };
    });

    return { md, konten, zeileWert, liq, bank, transaktionen, erwartet, wiederholungen, bankkonten, bilanz, iEnde, bEnde };
  }

  // Stammdaten Kunden und Lieferanten (Musterdaten, im Echtbetrieb aus ERP bzw. Debitoren-/Kreditorenstamm)
  // [Ort, Land, Gruppe, offener Auftragsbestand bzw. offene Bestellungen in €, nächster Liefertermin]
  const PARTNER_STAMM = {
    'Stahlbau Hennecke GmbH': ['Meschede', 'DE', 'Stahlbau', 486000, '14.12.2026'],
    'Fördertechnik Kraemer KG': ['Attendorn', 'DE', 'Fördertechnik', 352000, '09.12.2026'],
    'Behälterbau Siebel GmbH': ['Siegen', 'DE', 'Behälterbau', 198000, '18.12.2026'],
    'Landmaschinen Vogt AG': ['Soest', 'DE', 'Landmaschinen', 274000, '11.01.2027'],
    'Anlagenbau Rademacher GmbH': ['Dortmund', 'DE', 'Anlagenbau', 161000, '21.12.2026'],
    'Gerüstbau Holtkamp KG': ['Hagen', 'DE', 'Gerüstbau', 88000, '07.12.2026'],
    'Nutzfahrzeuge Brinkmann GmbH': ['Paderborn', 'DE', 'Fahrzeugbau', 124000, '15.01.2027'],
    'Van den Berg Machinebouw B.V.': ['Venlo', 'NL', 'Maschinenbau', 312000, '16.12.2026'],
    'Metalurgia Kowalski Sp. z o.o.': ['Wrocław', 'PL', 'Metallverarbeitung', 205000, '08.01.2027'],
    'Industrietechnik Huber GmbH (AT)': ['Linz', 'AT', 'Industrietechnik', 96000, '22.01.2027'],
    'Swiss Lift Components AG': ['Luzern', 'CH', 'Aufzugstechnik', 143000, '12.01.2027'],
    'Nordic Crane AS': ['Stavanger', 'NO', 'Krantechnik', 228000, '18.12.2026'],
    'Stahlhandel Westfalen GmbH': ['Hagen', 'DE', 'Stahl und Profile', 186000, '04.12.2026'],
    'Blechcenter Ruhr GmbH': ['Bochum', 'DE', 'Bleche', 92000, '07.12.2026'],
    'Schrauben Lange KG': ['Lüdenscheid', 'DE', 'Normteile', 18000, '03.12.2026'],
    'Schweißtechnik Bode GmbH': ['Arnsberg', 'DE', 'Schweißzusatz und Gase', 24000, '05.12.2026'],
    'Verzinkerei Lennetal GmbH': ['Lennestadt', 'DE', 'Oberflächen', 31000, '10.12.2026'],
    'Pulverbeschichtung Sauer KG': ['Olpe', 'DE', 'Oberflächen', 22000, '09.12.2026'],
    'Laserzuschnitt Hoppe GmbH': ['Siegen', 'DE', 'Lohnfertigung', 15000, '08.12.2026'],
    'Stadtwerke Lennestadt': ['Lennestadt', 'DE', 'Energie (Rahmenvertrag)', 0, '–'],
    'Gasversorgung Südwestfalen': ['Siegen', 'DE', 'Energie (Rahmenvertrag)', 0, '–']
  };

  window.DELTA = { MONATE, idx, KONTEN, BWA, SUMMEN, KATEGORIEN, BLAETTER, MANDANTEN, IST_ENDE, BANK_ENDE, HEUTE, baue, SAISON, PARTNER_STAMM };
})();
