/* Delta – Datenmodell mit Musterdaten.
   Ein Modell für alle Ansichten: Konten (SKR04) → Buchungen, Bank-Kategorien → Bankumsätze,
   daraus BWA, Bilanz, Liquidität, Kennzahlen. Alle Zahlen fiktiv. */
(function () {
  'use strict';

  // ---------- Hilfen ----------
  function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const MNAMEN = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const MLANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  // Musterdaten laufen mit dem Kalender mit (zeit.js): Monatsachse vom Januar des Vorjahres bis Dezember in zwei Jahren,
  // gerechnet vom Jahr des letzten SuSa-Monats (Y0). Z.vk verschiebt einen Monatsschlüssel des Stands Dezember 2026 in die Gegenwart.
  const Z = window.DELTA_ZEIT, Y0 = Z.Y0, J = (n) => Y0 + n;      // J(0) = Jahr des letzten SuSa-Monats (geschrieben: 2026)
  const MONATE = [];
  for (let y = Y0 - 1; y <= Y0 + 2; y++) for (let m = 0; m < 12; m++) MONATE.push({ key: y + '-' + String(m + 1).padStart(2, '0'), y, m, kurz: MNAMEN[m] + ' ' + String(y).slice(2), lang: MLANG[m] + ' ' + y });
  // Index eines Monats; auch außerhalb der Achse (negativ bzw. größer), damit verschobene Ereignisse vor dem Beginn rechnen können
  const idx = (key) => { const [y, m] = key.split('-').map(Number); return (y - (Y0 - 1)) * 12 + (m - 1); };
  const V = (key) => idx(Z.vk(key));                                // Index eines Ereignismonats des Stands Dezember 2026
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

  // BWA je Branchenpaket (Vorgabe 07.12.2026): Das Paket verfeinert die Standard-BWA. Zeilenarten der Paketdefinition:
  //   z = Standardzeile oder Standardsumme unverändert (Name änderbar) · u = Unterzeile einer Standardzeile mit Kontenliste;
  //   je geteilter Standardzeile genau eine Unterzeile ohne Kontenliste, sie nimmt die übrigen Konten (Rest)
  //   s = Summe aus anderen Zeilen (+/−) · q = Quote in % (Zähler / Nenner, Richtung)
  // Zeilen mit dem Schlüssel einer Standardzeile müssen denselben Wert haben wie in der Standard-BWA (Konten mit Vorzeichen
  // geprüft): Rohertrag, EBITDA bis Ergebnis bleiben in allen Paketen gleich. Passt das Paket nicht zum Kontenplan, gilt die
  // Standard-BWA und Delta nennt den Grund.
  const BWA_STD = Object.fromEntries(BWA.map((b) => [b[0], { name: b[1], art: b[2], dir: b[3] }]));
  const GRUNDZEILEN = BWA.filter((b) => b[2] === 'p').map((b) => b[0]);
  function bwaBau(def, konten) {
    const fehler = [], std = !def;
    const roh = def || BWA.map(([key]) => ({ key, art: 'z' }));
    const kontenVon = {}, idx = {}, zeilen = [], bz = {};
    const basisGeteilt = {}, restVon = {};
    roh.forEach((r) => {
      if (!/^[a-z][a-z0-9]*$/.test(r.key)) fehler.push('Schlüssel „' + r.key + '“: nur Kleinbuchstaben und Ziffern');
      if (idx[r.key]) fehler.push('Zeile „' + r.key + '“ doppelt');
      const s0 = BWA_STD[r.key];
      let z;
      if (r.art === 'z') {
        if (!s0) { fehler.push('„' + r.key + '“ ist keine Standardzeile'); return; }
        z = s0.art === 's' ? { key: r.key, name: r.name || s0.name, art: 's', dir: s0.dir, teile: SUMMEN[r.key], std: 1 } : { key: r.key, name: r.name || s0.name, art: 'p', dir: s0.dir, basis: r.key, std: 1 };
      } else if (r.art === 'u') {
        if (!GRUNDZEILEN.includes(r.basis)) { fehler.push('Unterzeile „' + r.key + '“: Basis „' + r.basis + '“ ist keine Standardzeile'); return; }
        if (s0) fehler.push('Unterzeile „' + r.key + '“ trägt den Schlüssel einer Standardzeile');
        basisGeteilt[r.basis] = 1;
        if (!r.konten) { if (restVon[r.basis]) fehler.push('Zeile „' + r.basis + '“ hat mehr als eine Restzeile'); restVon[r.basis] = r.key; }
        z = { key: r.key, name: r.name, art: 'p', dir: BWA_STD[r.basis].dir, basis: r.basis, konten: r.konten || null, ebene: 1, rest: !r.konten };
      } else if (r.art === 's') {
        z = { key: r.key, name: r.name || (s0 && s0.name), art: 's', dir: s0 ? s0.dir : r.dir || 0, teile: r.summe };
      } else if (r.art === 'q') {
        if (s0) fehler.push('Quote „' + r.key + '“ trägt den Schlüssel einer Standardzeile');
        z = { key: r.key, name: r.name, art: 'q', dir: r.dir == null ? 1 : r.dir, z: r.z, n: r.n };
      } else { fehler.push('Zeile „' + r.key + '“: unbekannte Art'); return; }
      idx[r.key] = z; zeilen.push(z);
    });
    // Konten den Zeilen zuordnen: Standardzeile ganz, sonst Unterzeile mit Kontenliste, sonst die Restzeile ihrer Basis
    Object.values(konten).forEach((k) => {
      if (!GRUNDZEILEN.includes(k.zeile)) return;
      let key = null;
      if (idx[k.zeile] && idx[k.zeile].art === 'p' && idx[k.zeile].std) key = k.zeile;
      else {
        const u = zeilen.find((z) => z.basis === k.zeile && z.konten && z.konten.includes(k.nr));
        key = u ? u.key : restVon[k.zeile] || null;
      }
      if (!key) { fehler.push('Konto ' + k.nr + ' (' + BWA_STD[k.zeile].name + ') gehört zu keiner Zeile'); return; }
      bz[k.nr] = key; (kontenVon[key] = kontenVon[key] || []).push(k);
    });
    Object.keys(basisGeteilt).forEach((b) => {
      if (idx[b] && idx[b].art === 'p') fehler.push('Zeile „' + b + '“ steht ganz und geteilt in der BWA');
      if (!restVon[b]) fehler.push('Geteilte Zeile „' + b + '“ hat keine Restzeile');
    });
    zeilen.forEach((z) => {
      (z.teile || []).forEach((t) => { const k = t.replace(/^[+-]/, ''); if (!idx[k] && !BWA_STD[k]) fehler.push('Summe „' + z.key + '“: Bestandteil „' + k + '“ fehlt'); });
      if (z.art === 'q') [z.z, z.n].forEach((k) => { if (!idx[k] && !BWA_STD[k]) fehler.push('Quote „' + z.key + '“: „' + k + '“ fehlt'); });
    });
    // Gleichheit der Standardschlüssel: Konten mit Vorzeichen nach Paket und nach Standard
    const plus = (a, b, f) => { Object.entries(b).forEach(([nr, v]) => { a[nr] = (a[nr] || 0) + f * v; }); return a; };
    const stdK = (key) => (SUMMEN[key] ? SUMMEN[key].reduce((a, t) => plus(a, stdK(t.replace('-', '')), t[0] === '-' ? -1 : 1), {}) : Object.fromEntries(Object.values(konten).filter((k) => k.zeile === key).map((k) => [k.nr, 1])));
    const pakK = (key, tiefe) => {
      const z = idx[key]; if (tiefe > 20) return {};
      if (!z) return stdK(key);
      if (z.art === 's') return (z.teile || []).reduce((a, t) => plus(a, pakK(t.replace(/^[+-]/, ''), tiefe + 1), t[0] === '-' ? -1 : 1), {});
      if (z.art === 'p') return Object.fromEntries((kontenVon[key] || []).map((k) => [k.nr, 1]));
      return {};
    };
    if (!fehler.length) zeilen.filter((z) => BWA_STD[z.key] && z.art !== 'q').forEach((z) => {
      const a = pakK(z.key, 0), b = stdK(z.key), alle = new Set(Object.keys(a).concat(Object.keys(b)));
      if ([...alle].some((nr) => Math.abs((a[nr] || 0) - (b[nr] || 0)) > 1e-9)) fehler.push('„' + z.name + '“ weicht von der Standard-BWA ab');
    });
    if (fehler.length && !std) { const x = bwaBau(null, konten); x.fehler = fehler; return x; }
    return { zeilen, idx, bz, kontenVon, fehler, paket: !std };
  }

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

  // Kanzleien (08.12.2026): Jeder Mandant gehört genau einer Kanzlei. Soll-Ist-IQ betreibt Delta und ist selbst eine Kanzlei.
  // Muster-Kanzleien (muster: true) zeigen in Präsentationen, wie Wirtschaftsprüfer und Steuerberater mit ihren Mandanten arbeiten.
  const KANZLEI_ART = { beratung: 'Unternehmensberatung', steuerberatung: 'Steuerberatung', wirtschaftspruefung: 'Wirtschaftsprüfung', rechtsberatung: 'Rechtsberatung' };
  const KANZLEIEN = [
    { id: 'sii', name: 'Soll-Ist-IQ', kurz: 'SII', art: 'beratung', ort: 'Kirchhundem', betreiber: true },
    { id: 'kwp', muster: true, name: 'Muster Revision Wirtschaftsprüfungsgesellschaft mbH', kurz: 'MRW', art: 'wirtschaftspruefung', ort: 'Siegen' },
    { id: 'kstb', muster: true, name: 'Muster Steuerberatung Hagedorn und Partner mbB', kurz: 'MSH', art: 'steuerberatung', ort: 'Olpe' }
  ];

  // Mustermandanten (muster: true): für Präsentationen immer erhalten, im Browser erzeugt, nie in der Datenbank
  const MANDANTEN = [
    { id: 'mm', muster: true, wkz: 'EUR', name: 'Musterfirma Metallbau GmbH', kurz: 'MM', branche: 'Herstellung von Metallerzeugnissen', paket: 'Metall', pk: 'metall', faktor: 1, seed: 11, buchungen: true, kkLinie: 1000000, start: 640000 },
    { id: 'ms', muster: true, wkz: 'EUR', name: 'Muster Stanztechnik KG', kurz: 'MS', branche: 'Schmiede-, Press- und Stanzteile', paket: 'Metall', pk: 'metall', faktor: 0.58, seed: 29, buchungen: false, kkLinie: 600000, start: 380000,
      profil: { ums: -0.02, mat: 0.095, kunde: 0.68, lief: 0.1, fc: 0.5 }, btr: { ruestzeit: 0.2, pos_termintreu: 0.02 } },
    { id: 'mg', muster: true, wkz: 'EUR', name: 'Muster Gießerei GmbH', kurz: 'MG', branche: 'Eisen- und Stahlguss', paket: 'Metall', pk: 'metall', faktor: 0.46, seed: 47, buchungen: true, kkLinie: 500000, start: 150000, gebuchtBis: Z.vk('2026-09'),
      profil: { ums: -0.2, mat: 0.11, pers: 0.03, kunde: 1, lief: 1, fc: 0.85, ekBasis: 420000, kkZiel: -1.012 },
      btr: { gutmenge: -0.022, pos_termintreu: -0.07, belegungszeit: -0.16, menge: -0.18, fertigungsstunden: -0.1, auftragseingang: -0.2, auftragsbestand: -0.3 } },
    // Mustermandanten zu den Branchenpaketen (pakete.js): Größe und Struktur kommen aus dem Paket, faktor skaliert
    { id: 'mp', muster: true, wkz: 'EUR', name: 'Muster Profiltechnik GmbH', kurz: 'MP', branche: 'Zuschnitt und Bearbeitung von Aluminium- und Stahlprofilen', paket: 'Weiterverarbeitung', pk: 'weiter', faktor: 1, seed: 61, buchungen: true, kkLinie: 700000, start: 420000 },
    { id: 'mh', muster: true, wkz: 'EUR', name: 'Muster Sport und Outdoor GmbH', kurz: 'MH', branche: 'Einzelhandel mit Sportartikeln, drei Filialen', paket: 'Handel stationär', pk: 'handel', faktor: 1, seed: 73, buchungen: true, kkLinie: 400000, start: 310000 },
    { id: 'me', muster: true, wkz: 'EUR', name: 'Muster Heimtextil Online GmbH', kurz: 'ME', branche: 'Versand- und Internet-Einzelhandel mit Heimtextilien', paket: 'Handel E-Commerce', pk: 'ecom', faktor: 1, seed: 89, buchungen: true, kkLinie: 300000, start: 190000 },
    { id: 'mw', muster: true, wkz: 'EUR', name: 'Muster Haustechnik GmbH', kurz: 'MW', branche: 'Sanitär-, Heizungs- und Klimainstallation', paket: 'Handwerk', pk: 'handwerk', faktor: 1, seed: 97, buchungen: true, kkLinie: 150000, start: 95000 },
    // Mandanten der Muster-Kanzleien (08.12.2026): Wirtschaftsprüfung (Industrie, ein gesunder und ein angespannter Mandant) und
    // Steuerberatung (Handwerk und Online-Handel). Größe über faktor, eigene Banken und Investition über struktur.
    { id: 'wa', muster: true, kanzlei: 'kwp', wkz: 'EUR', name: 'Muster Antriebstechnik AG', kurz: 'MA', branche: 'Wellen, Zahnräder und Schweißbaugruppen für den Maschinenbau', paket: 'Metall', pk: 'metall', faktor: 1.6, seed: 103, buchungen: true, kkLinie: 1500000, start: 1020000,
      profil: { ums: 0.03, fc: 0.3 },
      struktur: { investName: 'Verzahnungsmaschine', investText: 'der Verzahnungsmaschine', tilgungName: 'Tilgung Darlehen 6620 und 4410',
        banken: [{ id: 'spk', name: 'Sparkasse Siegen', iban: 'DE41 4605 0001 •••• 2207', anteil: 0.55 }, { id: 'cb', name: 'Commerzbank Siegen', iban: 'DE63 4604 0033 •••• 7710', anteil: 0.45 }] } },
    { id: 'wb', muster: true, kanzlei: 'kwp', wkz: 'EUR', name: 'Muster Aluminiumsysteme GmbH', kurz: 'AS', branche: 'Bearbeitung von Aluminiumprofilen für den Fenster- und Fassadenbau', paket: 'Weiterverarbeitung', pk: 'weiter', faktor: 0.8, seed: 113, buchungen: true, kkLinie: 600000, start: 210000,
      profil: { ums: -0.09, mat: 0.07, kunde: 0.55, lief: 0.4, fc: 0.6 }, btr: { pos_termintreu: -0.04 },
      struktur: { investName: 'Biegeanlage für Profile', investText: 'der Biegeanlage', tilgungName: 'Tilgung Darlehen 7781',
        banken: [{ id: 'vb', name: 'Volksbank Siegerland', iban: 'DE29 4606 0040 •••• 5512', anteil: 0.75 }, { id: 'spk', name: 'Sparkasse Siegen', iban: 'DE41 4605 0001 •••• 9034', anteil: 0.25 }] } },
    { id: 'sa', muster: true, kanzlei: 'kstb', wkz: 'EUR', name: 'Muster Bad und Wärme GmbH', kurz: 'BW', branche: 'Sanitär, Heizung und Badsanierung', paket: 'Handwerk', pk: 'handwerk', faktor: 0.6, seed: 127, buchungen: true, kkLinie: 100000, start: 62000,
      profil: { ums: 0.02, fc: 0.2 }, struktur: { tilgungName: 'Tilgung Darlehen 5530', banken: [{ id: 'vb', name: 'Volksbank Bigge-Lenne', iban: 'DE17 4606 2817 •••• 5530', anteil: 1 }] } },
    { id: 'sb', muster: true, kanzlei: 'kstb', wkz: 'EUR', name: 'Muster Wohnen Online GmbH', kurz: 'WO', branche: 'Versand- und Internet-Einzelhandel mit Wohnaccessoires und Heimtextilien', paket: 'Handel E-Commerce', pk: 'ecom', faktor: 0.65, seed: 131, buchungen: true, kkLinie: 175000, start: 118000,
      profil: { ums: -0.03, mat: 0.02, fc: 0.3 },
      struktur: { banken: [{ id: 'spk', name: 'Sparkasse Olpe', iban: 'DE12 4625 0049 •••• 6218', anteil: 0.8 }, { id: 'pp', name: 'PayPal Geschäftskonto', iban: 'Zahlungsdienst · Auszahlung täglich', anteil: 0.2 }] } }
  ];

  MANDANTEN.forEach((m) => { m.kanzlei = m.kanzlei || 'sii'; });

  // ---------- Branchenpakete (pakete.js) ----------
  const PK_DATEI = window.DELTA_PAKETE || { PAKETE: {}, formel: null };
  const PAKETE = PK_DATEI.PAKETE, FORMEL = PK_DATEI.formel;
  const paket = (md) => PAKETE[md.pk] || PAKETE.metall || {};
  // Bilanz-, Zahlungs- und Investitionsstruktur: Standard = Metallbetrieb, Pakete und Mandanten überschreiben einzelne Werte
  const STRUKTUR = {
    zahlK: [0, 0.33, 0.55, 0.12], ustK: 1.13, ustL: 1.17, ustZ: 0.071, opK: 1, fordF: 1, vllF: 1, bestAmp: 60000, est: 170000,
    kredit: 480000, invest: 520000, investName: 'Laserschneidanlage', investText: 'der Laserschneidanlage', kapital: [500000, 900000], invOkt: 54000, invLfd: 8500, tilgung: 21000, verkauf: { '2026-06': 18500, '2027-04': 24000 },
    anlage: 3420000, afaMon: 38000, vorr: 1950000, vorrAmp: 160000, vorrPlus: 190000, sonstVG: 210000, ek: 3498000, vorjahre: 560000, rst: 640000, bankv: 2150000,
    opLKonten: ['5100', '5900'], banken: null, mieteName: 'Miete Halle und Büro', tilgungName: 'Tilgung Darlehen 4711 und 0815', matKontenText: '5100/5900'
  };
  Z.verschiebe(STRUKTUR.verkauf);
  const struktur = (md) => Object.assign({}, STRUKTUR, paket(md).struktur || {}, md.struktur || {});

  const IST_ENDE = Z.IST_ENDE;    // letzte SuSa (geschrieben: 2026-10)
  const BANK_ENDE = Z.BANK_ENDE;  // Bankumsätze bis heute (geschrieben: 2026-11)
  const HEUTE = Z.HEUTE;          // Datenstand der Bank (geschrieben: 2026-11-30)

  // Konten, die Branchenpakete für Budgets nutzen, aber nicht im Musterkontenplan führen (SKR04): [Bezeichnung, BWA-Zeile]
  const KONTO_ZUSATZ = { '6495': ['Wartungskosten für Hard- und Software', 'inst'], '6650': ['Reisekosten Arbeitnehmer', 'sonst'] };

  // opt.plan: Planwerte aus Delta je Konto und Monatsindex. Delta ist für die Planung führend; sie ersetzen die Musterplanwerte,
  // die Prognose (fc) folgt im selben Verhältnis. Ist und Buchungen bleiben unverändert.
  function baue(md, opt) {
    const r = rng(md.seed);
    const iEnde = idx(IST_ENDE), bEnde = idx(BANK_ENDE);
    const P = md.profil || {};
    const PK = paket(md), ST = struktur(md);
    const KT = PK.konten || KONTEN, SA = PK.saison || SAISON, SAS = SA.reduce((a, b) => a + b, 0);
    const PB = Object.assign({}, PARTNER_BANK, PK.partnerBank || {});
    const rampe = (i) => { const a = V('2025-07'); return i < a ? 0 : Math.min(1, (i - a) / (iEnde - a)); };
    const profilF = (zeile, i, prognose) => { const st = prognose ? (P.fc || 0) : rampe(i); return 1 + st * (zeile === 'ums' ? P.ums || 0 : zeile === 'mat' ? (P.ums || 0) + (P.mat || 0) : zeile === 'pers' ? P.pers || 0 : 0); };
    const konten = {};
    // Monatswerte je Konto: plan, ist (Vorzeichen: Erträge +, Aufwand +; die Richtung steht in BWA)
    KT.forEach(([nr, name, zeile, jahr, partner, gegen, abw]) => {
      const plan = [], ist = [], fc = [];
      MONATE.forEach((mo, i) => {
        const basis = jahr * md.faktor * SA[mo.m] / SAS * (mo.y === J(1) ? 1.04 : mo.y === J(2) ? 1.0712 : mo.y === J(-1) ? 0.955 : 1);
        let p = zeile === 'afa' || nr === '6310' ? jahr * md.faktor / 12 * (mo.y === J(-1) ? 0.96 : 1) : basis;
        if (nr === '4800') p = 0;
        if (nr === '7600') p = mo.m % 3 === 2 ? jahr * md.faktor / 4 : 0;
        plan.push(round2(p));
        let v = p * (1 + abw * (mo.y === J(0) ? 1 : 0.4) + (r() - 0.5) * (zeile === 'afa' || nr === '6310' || nr === '7600' ? 0 : 0.07)) * profilF(zeile, i);
        if (nr === '4800') v = (r() - 0.45) * ST.bestAmp * md.faktor;
        if (nr === '7600' && P.ums && P.ums < -0.1) v = 0;
        ist.push(i <= iEnde ? round2(v) : null);
        fc.push(i <= iEnde ? null : round2(nr === '7600' && P.ums && P.ums < -0.1 ? 0 : p * profilF(zeile, i, true)));
      });
      konten[nr] = { nr, name, zeile, partner, gegen, plan, ist, fc, buchungen: {} };
    });
    Object.values((PK.budget || {}).ka || {}).forEach(([, nr]) => {
      if (konten[nr] || !KONTO_ZUSATZ[nr]) return;
      konten[nr] = { nr, name: KONTO_ZUSATZ[nr][0], zeile: KONTO_ZUSATZ[nr][1], partner: [], gegen: '3300', plan: MONATE.map(() => 0), ist: MONATE.map((mo, i) => (i <= iEnde ? 0 : null)), fc: MONATE.map((mo, i) => (i <= iEnde ? null : 0)), buchungen: {} };
    });
    Object.entries((opt && opt.plan) || {}).forEach(([nr, werte]) => {
      const k = konten[nr]; if (!k) return;
      Object.entries(werte).forEach(([i, v]) => { const alt = k.plan[i]; k.plan[i] = v; if (k.fc[i] != null) k.fc[i] = alt ? round2(k.fc[i] * v / alt) : v; });
    });
    // Einzelbuchungen je Konto und Ist-Monat
    let beleg = 1000;
    // fortlaufend, ohne Nummern, die wie Jahreszahlen aussehen (1990–2099)
    const naechsterBeleg = () => { if (beleg === 1990) beleg = 2100; return beleg++; };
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
          return { datum: String(tag).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, beleg: pre + '-' + String(mo.y).slice(2) + '-' + naechsterBeleg(), text: (k.zeile === 'ums' ? 'Rechnung ' : k.zeile === 'pers' ? '' : '') + partner, partner, betrag: b, gegen: k.gegen };
        }).sort((a, b) => a.datum.localeCompare(b.datum));
      });
    });

    // BWA des Pakets (Zeilen, Zuordnung der Konten); Standardschlüssel rechnen wie bisher, Paketzeilen über ihre Konten
    const bwa = bwaBau(PK.bwa || null, konten);
    Object.values(konten).forEach((k) => { k.bz = bwa.bz[k.nr] || k.zeile; });
    // BWA-Werte je Monat (art: 'ist' | 'plan' | 'fc'); Quoten in % des Monats
    function zeileWert(key, i, art) {
      if (SUMMEN[key]) return SUMMEN[key].reduce((a, t) => a + (t[0] === '-' ? -zeileWert(t.slice(1), i, art) : zeileWert(t, i, art)), 0);
      const pz = !BWA_STD[key] && bwa.idx[key];
      if (pz && pz.art === 's') return pz.teile.reduce((a, t) => a + (t[0] === '-' ? -zeileWert(t.slice(1), i, art) : zeileWert(t.replace(/^\+/, ''), i, art)), 0);
      if (pz && pz.art === 'q') { const n = zeileWert(pz.n, i, art); return n ? zeileWert(pz.z, i, art) / n * 100 : NaN; }
      if (pz) return (bwa.kontenVon[key] || []).reduce((a, k) => { const v = art === 'plan' ? k.plan[i] : art === 'fc' ? (k.ist[i] != null ? k.ist[i] : k.fc[i]) : k.ist[i]; return a + (v || 0); }, 0);
      return Object.values(konten).filter((k) => k.zeile === key).reduce((a, k) => {
        const v = art === 'plan' ? k.plan[i] : art === 'fc' ? (k.ist[i] != null ? k.ist[i] : k.fc[i]) : k.ist[i];
        return a + (v || 0);
      }, 0);
    }

    // ---------- Liquidität ----------
    const R = (i, art) => zeileWert('ums', i, art);
    const M = (i, art) => zeileWert('mat', i, art);
    const K = (nr, i, art) => { const k = konten[nr]; if (!k) return 0; const v = art === 'plan' ? k.plan[i] : (k.ist[i] != null ? k.ist[i] : k.fc[i]); return v || 0; };
    // Sonstige Betriebsausgaben: alle Konten der Zeilen Instandhaltung, Fahrzeuge und Sonstige, dazu die Berufsgenossenschaft
    const betriebKonten = ['inst', 'kfz', 'sonst'].flatMap((z) => KT.filter((k) => k[2] === z).map((k) => k[0])).concat(['6130'], KT.filter((k) => k[2] === 'raum' && k[0] !== '6310').map((k) => k[0]));
    const ZK = ST.zahlK;
    // langsamere Zahlungen bei Krisensignalen (Kunden zahlen später, Lieferanten werden später bezahlt)
    const lagK = (i) => (P.kunde || 0) * (i > iEnde ? 1 : rampe(i)), lagL = (i) => (P.lief || 0) * (i > iEnde ? 1 : rampe(i));
    // Teilpläne aus Delta (Investitionen, Anlagenverkäufe, Darlehensauszahlungen, Tilgung, Löhne und Sozialabgaben) für Plan und Prognose; das Ist bleibt aus den Kontoumsätzen
    const LU = (opt && opt.liq) || {};
    // Bestände der Musterdaten (Ist bis zum letzten SuSa-Monat, danach fortgeschrieben), solange kein Teilplan Working Capital führt
    const fordBasis = (i, art) => { const rev = (j) => R(Math.max(0, j), art); return (rev(i) * 1.13 * 0.6 + rev(i - 1) * 1.13 * (0.75 + 0.45 * lagK(i)) + rev(i - 2) * 1.13 * (0.12 + 0.55 * lagK(i))) * ST.fordF; };
    const vorrBasis = (i) => (ST.vorr + ST.vorrAmp * Math.sin(i / 2) + (i > V('2026-03') && i <= iEnde ? ST.vorrPlus : 0)) * md.faktor;
    const vllBasis = (i, art) => (M(i, art) * 1.19 * (0.55 + 0.3 * lagL(i)) + M(Math.max(0, i - 1), art) * 1.19 * (0.25 + 0.75 * lagL(i))) * ST.vllF;
    const wcBasis = (i) => { const art = i <= iEnde ? 'ist' : 'fc'; return { ford: fordBasis(i, art), vorr: vorrBasis(i), vll: vllBasis(i, art) }; };
    // Teilplan Working Capital aus Delta: app.js rechnet aus den Laufzeiten Bestände und Zahlungen (Plan und Prognose nach dem letzten Ist)
    const WCR = opt && opt.wc ? opt.wc({ konten, iEnde, basis: wcBasis }) : null;
    const wcWert = (id, i, art) => { const x = WCR && art !== 'ist' ? (art === 'plan' ? WCR.plan : WCR.fc)[i] : null; const v = x ? x[id] : null; return v != null && isFinite(v) ? v : null; };
    function flussBasis(id, i, art) {
      const mo = MONATE[i];
      if (art !== 'ist' && LU[id] && LU[id][i] != null) { const x = LU[id][i]; return typeof x === 'function' ? x((nr, j) => K(nr, j, j <= iEnde ? 'ist' : art)) : x; }   // Funktion: braucht Kontowerte eines anderen Monats (Lohnsteuer des Vormonats)
      if (id === 'kunden' || id === 'lieferanten') { const w = wcWert(id === 'kunden' ? 'kunden' : 'lief', i, art); if (w != null) return w; }
      const v = (j) => (j >= 0 ? R(j, art) : R(i, art));
      switch (id) {
        case 'kunden': { const k = lagK(i); return (ZK[0] * (art === 'ist' && i > iEnde ? R(i, 'fc') : R(i, art)) + (ZK[1] - 0.22 * k) * v(i - 1) + (ZK[2] - 0.08 * k) * v(i - 2) + (ZK[3] + 0.3 * k) * v(i - 3)) * ST.ustK; }
        case 'sonst_ein': return K('4830', i, art);
        case 'anlagenverkauf': return ST.verkauf[mo.key] ? ST.verkauf[mo.key] * md.faktor : 0;
        case 'kredit_ein': return i === V('2027-03') ? ST.kredit * md.faktor : 0;
        case 'lieferanten': { const l = lagL(i), mm1 = M(i - 1 >= 0 ? i - 1 : i, art); return ((0.55 - 0.1 * l) * mm1 + (0.45 - 0.35 * l) * M(i, art) + 0.45 * l * M(i - 2 >= 0 ? i - 2 : i, art)) * ST.ustL; }
        case 'loehne': return 0.63 * (K('6000', i, art) + K('6020', i, art));
        case 'sozial': return K('6110', i, art) + 0.37 * (K('6000', i, art) + K('6020', i, art));
        case 'miete': return K('6310', i, art) * 1.0;
        case 'betrieb': return betriebKonten.reduce((a, nr) => a + K(nr, i, art), 0) * 1.15;
        case 'ust': return ST.ustZ * v(i - 1);
        case 'ertragst': return [2, 5, 8, 11].includes(mo.m) && !(P.ums < -0.1 && i > V('2026-03')) ? ST.est * md.faktor / 4 : 0;
        case 'invest': return i === V('2027-03') ? ST.invest * md.faktor : i === V('2026-10') ? ST.invOkt * md.faktor : ST.invLfd * md.faktor;
        case 'tilgung': return ST.tilgung * md.faktor;
        case 'zinsen': return K('7310', i, art);
        default: return 0;
      }
    }
    const SZEN = {
      haupt: { name: 'Hauptszenario', f: {} },
      opt: { name: (PK.szen || {}).opt || 'Optimistisch: Auftragseingang +5 %', f: { kunden: 1.05, lieferanten: 1.03 } },
      pess: { name: (PK.szen || {}).pess || 'Pessimistisch: Stahlpreis +8 %, Zahlungsziele +10 Tage', f: { kunden: 0.9, lieferanten: 1.08 } }
    };
    const liq = {};
    let startKorr = 0;
    if (P.kkZiel) { // einmal rechnen, dann so verschieben, dass der Stand Ende November = Ziel × Linie
      let b = md.start; for (let i = 0; i <= bEnde; i++) b += BLAETTER.reduce((a, bl) => a + (bl.typ === 'ein' ? 1 : -1) * flussBasis(bl.id, i, i <= bEnde ? 'ist' : 'fc'), 0);
      startKorr = P.kkZiel * md.kkLinie - b;
    }
    Object.keys(SZEN).forEach((sz) => {
      const werte = {}; // id -> Array je Monat
      BLAETTER.forEach((b) => { werte[b.id] = MONATE.map((mo, i) => { const ist = i <= bEnde; const f = !ist && SZEN[sz].f[b.id] ? SZEN[sz].f[b.id] : 1; return round2(flussBasis(b.id, i, ist ? 'ist' : 'fc') * f * (ist ? 1 : 1)); }); });
      const budget = {}; BLAETTER.forEach((b) => { budget[b.id] = MONATE.map((mo, i) => round2(flussBasis(b.id, i, 'plan'))); });
      const anfang = [], ende = [];
      let bestand = md.start + (startKorr || 0);
      MONATE.forEach((mo, i) => {
        anfang.push(round2(bestand));
        const netto = BLAETTER.reduce((a, b) => a + (b.typ === 'ein' ? 1 : -1) * werte[b.id][i], 0);
        bestand += netto; ende.push(round2(bestand));
      });
      liq[sz] = { name: SZEN[sz].name, werte, budget, anfang, ende };
    });

    // Bankumsätze (Ist) je Kategorie und Monat, summengleich
    const bankkonten = ST.banken || [{ id: 'spk', name: 'Sparkasse Olpe', iban: 'DE12 4625 0049 •••• 4711', anteil: 0.68 }, { id: 'vb', name: 'Volksbank Südwestfalen', iban: 'DE87 4476 1534 •••• 0815', anteil: 0.32 }];
    const kunden = KT.filter((k) => k[2] === 'ums' && k[3] > 0).flatMap((k) => k[4]);
    const lief = KT.filter((k) => k[2] === 'mat' && k[3] > 0).flatMap((k) => k[4]);
    const bank = {}; let tx = 5000;
    const transaktionen = [];
    BLAETTER.forEach((b) => {
      bank[b.id] = {};
      liq.haupt.werte[b.id].forEach((v, i) => {
        if (i > bEnde || Math.abs(v) < 1) return;
        const mo = MONATE[i];
        const partner = b.id === 'kunden' ? kunden : b.id === 'lieferanten' ? lief : PB[b.id];
        const n = b.id === 'kunden' ? 10 + Math.floor(r() * 8) : b.id === 'lieferanten' ? 8 + Math.floor(r() * 6) : Math.min(partner.length, 1 + Math.floor(r() * 3));
        const teile = zerlege(r, v, n);
        bank[b.id][mo.key] = teile.map((betrag, j) => {
          const tag = typeof b.tag === 'number' ? Math.min(28, b.tag + (j % 2)) : 1 + Math.floor(r() * 28);
          const p = partner[Math.floor(r() * partner.length)];
          const t = { id: 'T' + (tx++), datum: String(tag).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, iso: mo.key + '-' + String(tag).padStart(2, '0'),
            text: p + (b.id === 'kunden' ? ' · RE ' + (26000 + Math.floor(r() * 9000)) : b.id === 'lieferanten' ? ' · Rg ' + (4000 + Math.floor(r() * 5000)) : ''), partner: p,
            betrag: b.typ === 'ein' ? betrag : -betrag, kat: b.id, konto: r() < bankkonten[0].anteil ? bankkonten[0].id : bankkonten[bankkonten.length - 1].id, monat: mo.key };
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
    // Bei Krisensignalen (Profil) zahlen Kunden später: mehr offene und unsichere Posten, auch aus dem August
    // Barverkauf und Sofortzahlung (Handel): nur ein Teil der Erlöse wird je zum offenen Posten (ST.opK)
    const r2 = rng(md.seed * 131 + 7);
    // Monate der offenen Posten relativ zum Datenstand (geschrieben: August bis Dezember 2026)
    const M8 = Z.vk('2026-08'), M9 = Z.vk('2026-09'), M10 = Z.vk('2026-10'), M11 = Z.vk('2026-11'), M12 = Z.vk('2026-12');
    const tagIn = (k, t) => k + '-' + String(Math.min(t, new Date(+k.slice(0, 4), +k.slice(5, 7), 0).getDate())).padStart(2, '0');
    (P.kunde >= 1 ? [M8] : []).concat([M9, M10]).forEach((mk) => offenAus.forEach((k) => (k.buchungen[mk] || []).forEach((b) => {
      if (ST.opK < 1 && r2() > ST.opK) return;
      const brutto = round2(b.betrag * (k.nr === '4400' ? 1.19 : 1));
      const faellig = mk === M8 ? tagIn(M10, 5 + Math.floor(r() * 24)) : mk === M9 ? tagIn(M11, 5 + Math.floor(r() * 24)) : P.kunde >= 1 ? tagIn(M12, 14 + Math.floor(r() * 18)) : tagIn(M12, 1 + Math.floor(r() * 27));
      if (mk === M8 && r() < 0.75) return;
      if (mk === M9 && r() < 0.55 * (1 - 0.6 * (P.kunde || 0))) return; // bereits bezahlt
      erwartet.push({ id: 'E' + (ex++), text: b.text.replace('Rechnung ', '') + ' · ' + b.beleg, partner: b.text.replace('Rechnung ', ''), betrag: brutto, faellig, kat: 'kunden', sicher: r() < 0.7 - 0.35 * (P.kunde || 0), quelle: 'Offener Posten (Debitoren)' });
    })));
    // offene Lieferantenrechnungen
    // Bei Krisensignalen werden Lieferanten später bezahlt: Rechnungen aus dem September sind noch offen und überfällig
    (P.lief >= 1 ? [M9] : []).concat([M10]).forEach((mk) => ST.opLKonten.forEach((nr) => (konten[nr].buchungen[mk] || []).forEach((b) => {
      if (mk === M9 && r() < 0.45) return;
      erwartet.push({ id: 'E' + (ex++), text: b.text + ' · ' + b.beleg, partner: b.text, betrag: -round2(b.betrag * 1.19), faellig: mk === M9 ? tagIn(M10, 8 + Math.floor(r() * 20)) : (r() < 0.3 + 0.45 * (P.lief || 0) ? tagIn(M11, 18 + Math.floor(r() * 10)) : tagIn(M12, 2 + Math.floor(r() * 25))), kat: 'lieferanten', sicher: true, quelle: 'Offener Posten (Kreditoren)' });
    })));
    // überfällige (Fälligkeit vor heute)
    erwartet.forEach((e) => { e.ueberfaellig = e.faellig < HEUTE; });
    // Wiederholungen
    const wiederholungen = [
      { name: 'Löhne und Gehälter', kat: 'loehne', rhythmus: 'monatlich', tag: 28, betrag: -round2(liq.haupt.werte.loehne[V('2026-12')]), naechste: Z.vText('28.12.2026') },
      { name: 'Sozialversicherung', kat: 'sozial', rhythmus: 'monatlich', tag: 26, betrag: -round2(liq.haupt.werte.sozial[V('2026-12')]), naechste: Z.vText('26.12.2026') },
      { name: ST.mieteName, kat: 'miete', rhythmus: 'monatlich', tag: 3, betrag: -round2(liq.haupt.werte.miete[V('2026-12')]), naechste: Z.vText('03.12.2026') },
      { name: ST.tilgungName, kat: 'tilgung', rhythmus: 'monatlich', tag: 30, betrag: -ST.tilgung * md.faktor, naechste: Z.vText('30.12.2026') },
      { name: 'USt-Voranmeldung', kat: 'ust', rhythmus: 'monatlich', tag: 10, betrag: -round2(liq.haupt.werte.ust[V('2026-12')]), naechste: Z.vText('10.12.2026') },
      { name: 'Ertragsteuer-Vorauszahlung', kat: 'ertragst', rhythmus: 'quartalsweise', tag: 10, betrag: -ST.est / 4 * md.faktor, naechste: Z.vText('10.12.2026') }
    ];

    // ---------- Bilanz (Monatsende) ----------
    // Nach dem letzten Ist: Anlagevermögen = Vormonat + Investitionen − Abschreibung (Plan), Bankverbindlichkeiten = Vormonat + Auszahlungen − Tilgung;
    // Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen aus dem Teilplan Working Capital der Grundlage
    const fluss = (id, i) => flussBasis(id, i, i <= bEnde ? 'ist' : 'fc');
    let anlVor = 0, bankVor = 0;
    const bilanz = MONATE.map((mo, i) => {
      const art = i <= iEnde ? 'ist' : 'fc';
      const anlage = i <= iEnde ? ST.anlage * md.faktor - (i - V('2026-01')) * ST.afaMon * md.faktor + (i >= V('2027-03') ? ST.invest * md.faktor : 0)
        : anlVor + fluss('invest', i) - zeileWert('afa', i, 'fc');
      anlVor = anlage;
      const wc = (k, b) => { const v = i > iEnde ? wcWert(k, i, 'fc') : null; return v != null ? v : b(); };
      const vorr = wc('vorr', () => vorrBasis(i));
      const ford = wc('ford', () => fordBasis(i, art));
      const liquide = Math.max(0, liq.haupt.ende[i]);
      const sonstVG = ST.sonstVG * md.faktor;
      const aktiva = anlage + vorr + ford + liquide + sonstVG;
      let erg = 0; for (let j = 0; j <= i; j++) if (MONATE[j].y === mo.y) erg += zeileWert('jue', j, art);
      let vorjahre = mo.y >= J(1) ? ST.vorjahre * md.faktor : 0;
      if (mo.y === J(2)) { for (let j = idx(J(1) + '-01'); j <= idx(J(1) + '-12'); j++) vorjahre += 0.65 * zeileWert('jue', j, 'fc'); }
      if (P.ekBasis && mo.y >= J(1)) { vorjahre = 0; for (let j = idx(J(0) + '-01'); j < idx(mo.y + '-01'); j++) vorjahre += zeileWert('jue', j, art === 'ist' && j <= iEnde ? 'ist' : 'fc'); }
      const ek = (P.ekBasis || ST.ek) * md.faktor + vorjahre + erg;
      const rst = ST.rst * md.faktor;
      const bankv = i <= iEnde ? (ST.bankv - (i - V('2026-01')) * ST.tilgung + (i >= V('2027-03') ? ST.kredit : 0)) * md.faktor
        : bankVor + fluss('kredit_ein', i) - fluss('tilgung', i);
      bankVor = bankv;
      const kk = Math.max(0, -liq.haupt.ende[i]);
      const vll = wc('vll', () => vllBasis(i, art));
      const sonstV = aktiva - ek - rst - bankv - kk - vll;
      return { anlage, vorr, ford, liquide, sonstVG, aktiva, ek, erg, rst, bankv, kk, vll, sonstV, passiva: aktiva };
    });

    const betrieb = baueBetrieb(md, PK, SA, SAS, konten, zeileWert, iEnde, opt && opt.betrieb, bwa);
    return { md, konten, zeileWert, bwa, liq, bank, transaktionen, erwartet, wiederholungen, bankkonten, bilanz, iEnde, bEnde, betrieb, paket: PK, struktur: ST, wc: WCR };
  }

  // ---------- Betriebsdaten: Datenreihen des Pakets und Branchenkennzahlen als Formeln ----------
  // Datenreihen entstehen aus der Paketdefinition (Planwert, Saison, Abweichung) oder exakt aus BWA-Zeilen und Konten.
  // Je Dimensionswert gerundet, die Summe der Dimension ist der Gesamtwert (Aufschlüsselung stimmt exakt).
  // BU: Planwerte der Datenreihen aus dem Teilplan Leistung und Mengen der Grundlagen (je Monatsindex, gesamt und je Dimensionswert);
  // sie ersetzen den Plan der Paketdefinition, das Ist bleibt.
  function baueBetrieb(md, PK, SA, SAS, konten, zeileWert, iEnde, BU, BWX) {
    const r = rng(md.seed * 977 + 13), tr = {}, liste = PK.treiber || [], dims = PK.dimensionen || {};
    const je = (x, d, std) => (Array.isArray(x) ? x[d] : x != null ? x : std);
    const jahrF = (mo) => (mo.y === J(1) ? 1.04 : mo.y === J(2) ? 1.0712 : mo.y === J(-1) ? 0.955 : 1);
    liste.forEach((t) => {
      const n = t.dim ? dims[t.dim].werte.length : 1, rd = Math.pow(10, t.nk || 0), rund = (v) => Math.round(v * rd) / rd;
      const anteil = t.anteil || Array.from({ length: n }, () => 1 / n), anteilIst = t.anteilIst || anteil;
      const extra = (md.btr || {})[t.key] || 0;
      const exakt = t.aus && (t.aus.bwa || t.aus.konten) && t.f == null && t.fIst == null;
      const dim = Array.from({ length: n }, () => ({ plan: [], ist: [] }));
      const quelle = (i, art) => {
        if (t.aus.bwa) return zeileWert(t.aus.bwa, i, art);
        return t.aus.konten.reduce((a, nr) => a + ((konten[nr] ? (art === 'plan' ? konten[nr].plan[i] : konten[nr].ist[i]) : 0) || 0), 0);
      };
      const teile = (total, gew) => { let rest = rund(total); const s = gew.reduce((a, b) => a + b, 0); return gew.map((g, d) => { if (d === n - 1) return rund(rest); const v = rund(total * g / s); rest = rund(rest - v); return v; }); };
      MONATE.forEach((mo, i) => {
        const hatIst = i <= iEnde;
        const rausch = () => (r() - 0.5) * (t.streu || 0);
        if (t.art === 'stamm') { dim.forEach((x, d) => { const v = rund(t.werte[d] * (t.skal ? md.faktor : 1)); x.plan.push(v); x.ist.push(hatIst ? v : null); }); return; }
        if (exakt) {
          teile(quelle(i, 'plan'), anteil).forEach((v, d) => dim[d].plan.push(v));
          const w = hatIst ? teile(quelle(i, 'ist'), anteilIst.map((a) => a * (1 + rausch()))) : null;
          dim.forEach((x, d) => x.ist.push(w ? w[d] : null));
          return;
        }
        dim.forEach((x, d) => {
          let p, q;
          if (t.aus && t.aus.treiber) {
            const src = tr[t.aus.treiber], gleich = src.def.dim === t.dim && !!t.dim;
            p = (gleich ? src.dim[d].plan[i] : src.plan[i] * anteil[d]) * je(t.f, d, 1);
            q = hatIst ? (gleich ? src.dim[d].ist[i] : src.ist[i] * anteilIst[d]) * je(t.fIst != null ? t.fIst : t.f, d, 1) : null;
          } else if (t.aus) {
            p = quelle(i, 'plan') * anteil[d] * je(t.f, d, 1);
            q = hatIst ? quelle(i, 'ist') * anteilIst[d] * je(t.fIst != null ? t.fIst : t.f, d, 1) : null;
          } else {
            p = t.basis * (t.skal ? md.faktor : 1) * (t.saison ? SA[mo.m] / SAS * 12 : 1) * (t.art === 'bestand' ? 1 : jahrF(mo)) * anteil[d];
            q = hatIst ? p : null;
          }
          x.plan.push(rund(p));
          x.ist.push(q == null ? null : rund(q * (1 + je(t.abw, d, 0) + extra + rausch())));
        });
      });
      const summe = (art) => MONATE.map((mo, i) => (dim[0][art][i] == null ? null : rund(dim.reduce((a, x) => a + x[art][i], 0))));
      tr[t.key] = { def: t, plan: summe('plan'), ist: summe('ist'), dim: t.dim ? dim : null };
    });
    Object.entries(BU || {}).forEach(([key, o]) => {
      const t = tr[key]; if (!t) return;
      Object.entries(o.tot || {}).forEach(([i, v]) => { if (+i >= 0 && +i < MONATE.length) t.plan[i] = v; });
      (o.dim || []).forEach((x, d) => { if (t.dim && t.dim[d] && x) Object.entries(x).forEach(([i, v]) => { if (+i >= 0 && +i < MONATE.length) t.dim[d].plan[i] = v; }); });
    });
    // Wert einer Datenreihe im Zeitraum: fluss = Summe, bestand = Durchschnitt, stamm = letzter Wert
    function wert(key, von, bis, art, d) {
      const t = tr[key]; if (!t) return NaN;
      const reihe = (d != null ? t.dim[d] : t)[art === 'plan' ? 'plan' : 'ist'], w = [];
      for (let j = Math.max(0, von); j <= bis; j++) if (reihe[j] != null) w.push(reihe[j]);
      if (!w.length) return NaN;
      const s = w.reduce((a, b) => a + b, 0);
      return t.def.art === 'stamm' ? w[w.length - 1] : t.def.art === 'bestand' ? s / w.length : s;
    }
    // Bestandteil einer Formel: Datenreihe, BWA-Zeile (b_…), Konto (k…), MONATE, TAGE
    function teil(name, von, bis, art, dimKey, d) {
      const basis = bis - Math.max(0, von) + 1, a = art === 'plan' ? 'plan' : 'ist';
      if (name === 'MONATE') return { name, typ: 'konst', bez: 'Monate im Zeitraum', wert: basis };
      if (name === 'TAGE') return { name, typ: 'konst', bez: 'Tage im Zeitraum (30,4 je Monat)', wert: 30.4 * basis };
      let m = /^b_([a-z][a-z0-9]*)$/.exec(name);
      if (m) { const pz = BWX.idx[m[1]]; if (pz && pz.art === 'q') return { name, typ: 'fehlt', bez: name + ' (Quote, in Formeln nicht verwendbar)', wert: NaN }; let s = 0; for (let j = Math.max(0, von); j <= bis; j++) s += zeileWert(m[1], j, a); return { name, typ: 'bwa', key: m[1], bez: pz ? pz.name : (BWA.find((b) => b[0] === m[1]) || [0, m[1]])[1], wert: s, ohneDim: true }; }
      m = /^k(\d{4})$/.exec(name);
      if (m) { const k = konten[m[1]]; let s = 0; if (k) for (let j = Math.max(0, von); j <= bis; j++) s += (a === 'plan' ? k.plan[j] : k.ist[j]) || 0; return { name, typ: 'konto', key: m[1], bez: k ? m[1] + ' · ' + k.name : 'Konto ' + m[1] + ' (fehlt im Kontenplan)', wert: k ? s : NaN, ohneDim: true }; }
      const t = tr[name];
      if (!t) return { name, typ: 'fehlt', bez: name + ' (Datenreihe fehlt)', wert: NaN };
      const passt = d != null && t.def.dim === dimKey;
      return { name, typ: 'treiber', key: name, bez: t.def.name, einheit: t.def.einheit, wert: wert(name, von, bis, a, passt ? d : null), ohneDim: d != null && !passt };
    }
    // Kennzahl im Zeitraum (bis, basis Monate), art ist | plan, optional je Dimensionswert
    function kennzahl(def, bis, basis, art, dimKey, d) {
      const baum = FORMEL.parse(def.formel), von = bis - basis + 1, teile = {};
      const v = FORMEL.rechne(baum, (name) => (teile[name] || (teile[name] = teil(name, von, bis, art, dimKey, d))).wert);
      return { v, teile: Object.values(teile), von: Math.max(0, von), bis };
    }
    // Dimension, nach der eine Kennzahl aufgeschlüsselt werden kann: alle Datenreihen der Formel teilen sie, keine BWA-Zeile
    function dimVon(def) {
      const ns = FORMEL.namen(FORMEL.parse(def.formel)).filter((x) => x !== 'MONATE' && x !== 'TAGE');
      if (!ns.length || ns.some((x) => !tr[x] || !tr[x].def.dim)) return null;
      const k = tr[ns[0]].def.dim; return ns.every((x) => tr[x].def.dim === k) ? k : null;
    }
    return { tr, wert, kennzahl, dimVon, liste, dimensionen: dims, kennzahlen: PK.kennzahlen || [] };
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

  Z.verschiebe(PARTNER_STAMM);   // eigene Partner; die der Pakete verschiebt pakete.js
  Object.values(PAKETE).forEach((p) => Object.assign(PARTNER_STAMM, p.partnerStamm || {}));

  // ---------- Risiko und Frühwarnung: Stammdaten je Mandant (Musterdaten, alle Angaben fiktiv) ----------
  // Finanzierungen: art kk | darlehen | gesellschafter; anteil = Anteil an den Bankverbindlichkeiten der Bilanz
  // Covenants: k = ekq | nfv | dscr | kka; richtung min | max
  // Auffälligkeiten (Zahlungsverhalten): gl = fa | sv | lohn | bank | lief; art = verspaetet | saeumnis | teilzahlung | rate | mahnung | mahnbescheid | vollstreckung | ruecklast
  // Risiken: w = Eintrittswahrscheinlichkeit 1–5, s = Schaden in €; bew = Bewertungen je Quartal [Quartal, w, s, wer, am]
  // Maßnahmen (13 Wochen): status idee | verhandelt | zugesagt | erhalten; woche 1–13; betrag = Wirkung auf die Liquidität
  const RISIKO = {
    mm: {
      gf: 'Thomas Krämer',
      finanzierungen: [
        { id: 'f1', bank: 'Sparkasse Olpe', art: 'kk', bez: 'Kontokorrentkredit', linie: 700000, zins: 7.9, bis: 'Prolongation 30.06.2027', sich: 'Globalzession, Grundschuld anteilig' },
        { id: 'f2', bank: 'Volksbank Südwestfalen', art: 'kk', bez: 'Kontokorrentkredit', linie: 300000, zins: 8.2, bis: 'bis auf Weiteres', sich: 'Globalzession anteilig' },
        { id: 'f3', bank: 'Sparkasse Olpe', art: 'darlehen', bez: 'Darlehen 4711 · Hallenneubau', anteil: 0.65, zins: 3.15, tilgung: 13650, bis: '30.06.2034', sich: 'Grundschuld 2,5 Mio. €' },
        { id: 'f4', bank: 'Volksbank Südwestfalen', art: 'darlehen', bez: 'Darlehen 0815 · Maschinen', anteil: 0.35, zins: 4.05, tilgung: 7350, bis: '31.12.2030', sich: 'Sicherungsübereignung Maschinen' }],
      covenants: [
        { id: 'c1', bank: 'Sparkasse Olpe', k: 'ekq', grenze: 30, richtung: 'min', takt: 'quartalsweise', quelle: 'Darlehensvertrag 4711, Nr. 9.2' },
        { id: 'c2', bank: 'Sparkasse Olpe', k: 'nfv', grenze: 3, richtung: 'max', takt: 'jährlich', quelle: 'Darlehensvertrag 4711, Nr. 9.3' },
        { id: 'c3', bank: 'Volksbank Südwestfalen', k: 'dscr', grenze: 1.2, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 0815, Anlage 2' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Kunden', 'Abhängigkeit vom Großauftrag Nordic Crane', 'Thomas Krämer', 'Anschlussaufträge akquirieren, Anzahlung 30 % vereinbart', 'top1', [['2026-Q1', 2, 380000], ['2026-Q2', 3, 420000], ['2026-Q3', 3, 420000], ['2026-Q4', 2, 420000]]],
        ['R-02', 'Lieferanten', 'Stahlpreise und Verfügbarkeit von Blechen', 'Thomas Krämer', 'Preisgleitklausel in neuen Angeboten, Rahmenverträge mit zwei Lieferanten', 'roh', [['2026-Q1', 3, 250000], ['2026-Q2', 4, 310000], ['2026-Q3', 4, 310000], ['2026-Q4', 4, 310000]]],
        ['R-03', 'Produktion', 'Ausfall der Engpassanlage (Laser)', 'Marco Schulte', 'Wartungsvertrag, Ersatzteilpaket Spindel', '', [['2026-Q1', 2, 260000], ['2026-Q2', 2, 260000], ['2026-Q3', 3, 260000], ['2026-Q4', 2, 260000]]],
        ['R-04', 'Personal', 'Fachkräfte Schweißen (Altersstruktur)', 'Thomas Krämer', 'Zwei Auszubildende ab 08/2027, Kooperation Berufskolleg', '', [['2026-Q1', 4, 180000], ['2026-Q2', 4, 180000], ['2026-Q3', 4, 180000], ['2026-Q4', 4, 180000]]],
        ['R-05', 'Finanzierung', 'Finanzierung Laserschneidanlage März 2027', 'Thomas Krämer', 'Investitionskredit zugesagt, Auszahlung 03/2027', 'liq', [['2026-Q1', 3, 520000], ['2026-Q2', 3, 520000], ['2026-Q3', 2, 520000], ['2026-Q4', 1, 520000]]],
        ['R-06', 'Kunden', 'Zahlungsausfall bei Exportkunden', 'Sabine Hesse', 'Warenkreditversicherung, Akkreditiv für Drittland', 'dso', [['2026-Q1', 2, 150000], ['2026-Q2', 2, 150000], ['2026-Q3', 2, 150000], ['2026-Q4', 2, 150000]]],
        ['R-07', 'IT', 'Ausfall oder Angriff während der ERP-Einführung', 'Sabine Hesse', 'Datensicherung extern, Notfallplan, Schulung', '', [['2026-Q2', 3, 240000], ['2026-Q3', 3, 240000], ['2026-Q4', 3, 240000]]],
        ['R-08', 'Recht', 'Gewährleistung Kranbahnträger', 'Marco Schulte', 'Rückstellung gebildet, Prüfung der Schweißnähte', '', [['2026-Q3', 2, 90000], ['2026-Q4', 2, 90000]]],
        ['R-09', 'Markt', 'Schwächere Nachfrage im Maschinenbau 2027', 'Thomas Krämer', 'Stresstest Umsatz −10 %, Kostenplan mit Stufen', '', [['2026-Q1', 2, 600000], ['2026-Q2', 3, 600000], ['2026-Q3', 3, 600000], ['2026-Q4', 3, 600000]]]],
      massnahmen: [],
      befunde: [
        { nr: 'B-2026-09', titel: 'Materialquote über Plan', status: 'erledigt', verantw: 'Patrick', wv: '', eintraege: [
          ['erfasst', '13.10.2026 08:40', 'Patrick', 'Materialquote September 2,1 Prozentpunkte über Plan, Rohertragsmarge −1,1 Prozentpunkte gegenüber Vorjahr.', 'SuSa Sep 26', 'Frühwarn-Kennzahlen'],
          ['eingestuft', '13.10.2026 08:45', 'Patrick', 'Warnsignal: beobachten, mit nächster SuSa prüfen.', '', '', 1],
          ['abschluss', '12.11.2026 14:05', 'Patrick', 'Stahlzuschlag wird seit 01.11. an Kunden weitergegeben. Weiter im Monatsbericht beobachten.', 'SuSa Okt 26', 'Kommentar Kennzahl Materialquote']] }]
    },
    ms: {
      gf: 'Nadine Arndt',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Südwestfalen', art: 'kk', bez: 'Kontokorrentkredit', linie: 600000, zins: 8.4, bis: 'Prolongation 31.03.2027', sich: 'Globalzession' },
        { id: 'f2', bank: 'Volksbank Südwestfalen', art: 'darlehen', bez: 'Darlehen Pressenlinie', anteil: 1, zins: 3.9, tilgung: 12180, bis: '30.09.2031', sich: 'Sicherungsübereignung Pressenlinie' }],
      covenants: [
        { id: 'c1', bank: 'Volksbank Südwestfalen', k: 'ekq', grenze: 25, richtung: 'min', takt: 'quartalsweise', quelle: 'Kreditvertrag Pressenlinie, Nr. 7' },
        { id: 'c2', bank: 'Volksbank Südwestfalen', k: 'dscr', grenze: 1.25, richtung: 'min', takt: 'jährlich', quelle: 'Kreditvertrag Pressenlinie, Nr. 7' }],
      auffaellig: [['2026-10-16', 'fa', 'saeumnis', 'USt-Voranmeldung September 4 Tage nach Fälligkeit (Montag, 12.10.) bezahlt, Säumniszuschlag', 41, 'Steuerkonto Finanzamt Siegen', '2026-10-12', '2026-10-16']],
      risiken: [
        ['R-01', 'Kunden', 'Großkunde zahlt deutlich später', 'Nadine Arndt', 'Ratenvereinbarung, Kreditlimit überprüfen', 'dso', [['2026-Q2', 2, 160000], ['2026-Q3', 3, 160000], ['2026-Q4', 4, 160000]]],
        ['R-02', 'Lieferanten', 'Bandstahlpreise und Zuschläge', 'Nadine Arndt', 'Zuschläge ab 01/2027 an Kunden weitergeben', 'roh', [['2026-Q2', 3, 220000], ['2026-Q3', 4, 220000], ['2026-Q4', 4, 220000]]],
        ['R-03', 'Produktion', 'Werkzeugverschleiß an den Pressen', 'Fertigungsleitung', 'Standzeiten erfassen, Ersatzwerkzeuge vorhalten', '', [['2026-Q3', 3, 120000], ['2026-Q4', 3, 120000]]],
        ['R-04', 'Personal', 'Krankenstand Werkzeugbau', 'Nadine Arndt', 'Vertretungsplan, Leiharbeit für Spitzen', '', [['2026-Q3', 3, 120000], ['2026-Q4', 3, 120000]]],
        ['R-05', 'Markt', 'Energiekosten 2027', 'Nadine Arndt', 'Festpreisvertrag bis 12/2027 verhandeln', '', [['2026-Q3', 3, 140000], ['2026-Q4', 3, 140000]]]],
      massnahmen: [{ id: 'M1', titel: 'Ratenvereinbarung Großkunde (offene Rechnungen)', betrag: 45000, woche: 3, status: 'zugesagt', verantw: 'Nadine Arndt', nachweis: 'Schreiben vom 24.11.2026' }],
      befunde: [
        { nr: 'B-2026-11', titel: 'Forderungslaufzeit und Rohertrag', status: 'offen', verantw: 'Lisa Vogt', wv: '2026-12-15', eintraege: [
          ['erfasst', '18.11.2026 09:20', 'Lisa Vogt', 'Frühwarnung gelb: Forderungslaufzeit 16 Tage über Vorjahr, Rohertragsmarge 3,5 Prozentpunkte unter Vorjahr, USt September 3 Tage verspätet.', 'SuSa Okt 26', 'Frühwarn-Kennzahlen, Steuerkonto'],
          ['eingestuft', '18.11.2026 09:25', 'Lisa Vogt', 'Rückfrageanlass: Signale sind erklärungsbedürftig, kein Hinweisanlass.', '', '', 2],
          ['rueckfrage', '20.11.2026 15:10', 'Lisa Vogt', 'Telefonat mit Nadine Arndt: Wie entwickeln sich Zahlungseingänge und Materialpreise im vierten Quartal?', '', ''],
          ['reaktion', '20.11.2026 15:15', 'Lisa Vogt', '„Unser größter Kunde zahlt seit dem Sommer nach 75 statt 45 Tagen. Die Zuschläge geben wir ab Januar weiter.“', '', 'Telefonat'],
          ['wiedervorlage', '20.11.2026 15:20', 'Lisa Vogt', 'Mit der SuSa November Forderungslaufzeit und Rohertrag prüfen.', '', '']] }]
    },
    mg: {
      gf: 'Frank Brandt',
      finanzierungen: [
        { id: 'f1', bank: 'Sparkasse Olpe', art: 'kk', bez: 'Kontokorrentkredit', linie: 500000, zins: 9.1, bis: 'Prolongation 31.12.2026 offen', sich: 'Globalzession, Raumsicherung Lager' },
        { id: 'f2', bank: 'Sparkasse Olpe', art: 'darlehen', bez: 'Darlehen Schmelzofen', anteil: 1, zins: 4.4, tilgung: 9660, bis: '31.12.2029', sich: 'Sicherungsübereignung Schmelzofen' },
        { id: 'f3', bank: 'Gesellschafter Frank Brandt', art: 'gesellschafter', bez: 'Gesellschafterdarlehen', betrag: 180000, zins: 3, bis: 'unbefristet', sich: 'kein Rangrücktritt vereinbart' }],
      covenants: [
        { id: 'c1', bank: 'Sparkasse Olpe', k: 'ekq', grenze: 15, richtung: 'min', takt: 'quartalsweise', quelle: 'Kreditvertrag Schmelzofen, Nr. 8' },
        { id: 'c2', bank: 'Sparkasse Olpe', k: 'kka', grenze: 90, richtung: 'max', takt: 'monatlich', quelle: 'Kreditvertrag Kontokorrent, Nr. 4' },
        { id: 'c3', bank: 'Sparkasse Olpe', k: 'dscr', grenze: 1.1, richtung: 'min', takt: 'jährlich', quelle: 'Kreditvertrag Schmelzofen, Nr. 8' }],
      auffaellig: [
        ['2026-09-14', 'fa', 'verspaetet', 'USt-Voranmeldung Juli 4 Tage nach Fälligkeit bezahlt', 0, 'Steuerkonto Finanzamt Olpe', '2026-09-10', '2026-09-14'],
        ['2026-10-19', 'fa', 'saeumnis', 'USt-Voranmeldung August 7 Tage nach Fälligkeit (Montag, 12.10.) bezahlt, Säumniszuschlag', 118, 'Steuerkonto Finanzamt Olpe', '2026-10-12', '2026-10-19'],
        ['2026-11-06', 'sv', 'teilzahlung', 'Beiträge AOK Oktober in zwei Teilen gezahlt, zweiter Teil 9 Tage nach Fälligkeit', 0, 'Kontoumsätze', '2026-10-28', '2026-11-06'],
        ['2026-11-03', 'bank', 'ruecklast', 'Rücklastschrift Leasingrate Formanlage, nach 3 Tagen ausgeglichen', 4150, 'Kontoumsätze'],
        ['2026-11-16', 'fa', 'saeumnis', 'USt-Voranmeldung September 6 Tage nach Fälligkeit bezahlt, Säumniszuschlag', 64, 'Steuerkonto Finanzamt Olpe', '2026-11-10', '2026-11-16'],
        ['2026-11-20', 'fa', 'rate', 'Antrag auf Ratenzahlung für die Lohnsteuer Oktober, noch nicht bezahlt', 21400, 'Schreiben an das Finanzamt', '2026-11-10', null],
        ['2026-11-24', 'lief', 'mahnung', 'Zweite Mahnung eines Roheisenlieferanten', 38600, 'Posteingang']],
      risiken: [
        ['R-01', 'Finanzierung', 'Kontokorrent ausgeschöpft, Prolongation offen', 'Frank Brandt', 'Bankgespräch mit 13-Wochen-Plan und Maßnahmenliste', 'kk', [['2026-Q2', 3, 500000], ['2026-Q3', 4, 650000], ['2026-Q4', 5, 650000]]],
        ['R-02', 'Kunden', 'Abrufe der Automobilkunden gehen zurück', 'Frank Brandt', 'Neue Kunden im Maschinenbau ansprechen, Musterteile', 'top1', [['2026-Q1', 3, 600000], ['2026-Q2', 4, 900000], ['2026-Q3', 4, 900000], ['2026-Q4', 4, 900000]]],
        ['R-03', 'Markt', 'Energiepreise im Schmelzbetrieb', 'Frank Brandt', 'Schmelzzeiten in Nebenzeiten, Energiezuschlag verhandeln', 'roh', [['2026-Q2', 4, 380000], ['2026-Q3', 4, 380000], ['2026-Q4', 4, 380000]]],
        ['R-04', 'Lieferanten', 'Lieferung nur noch gegen Vorkasse', 'Frank Brandt', 'Stundung schriftlich vereinbaren, zweiten Lieferanten aufbauen', 'dpo', [['2026-Q3', 3, 220000], ['2026-Q4', 4, 220000]]],
        ['R-05', 'Finanzierung', 'Kreditauflage Eigenkapitalquote verletzt', 'Frank Brandt', 'Gespräch mit der Sparkasse vor dem Quartalsbericht', 'ekq', [['2026-Q3', 3, 500000], ['2026-Q4', 4, 500000]]],
        ['R-06', 'Produktion', 'Ausschuss in der Formerei', 'Betriebsleitung', 'Sandprüfung je Schicht, Ursachenanalyse Lunker', '', [['2026-Q2', 3, 160000], ['2026-Q3', 3, 160000], ['2026-Q4', 3, 160000]]],
        ['R-07', 'Personal', 'Kurzarbeit und Abwanderung von Formern', 'Frank Brandt', 'Kurzarbeit nur Formerei, Halteprämie prüfen', '', [['2026-Q4', 3, 120000]]]],
      massnahmen: [
        { id: 'M1', titel: 'Abschlagsrechnung Großkunde Gussgehäuse', betrag: 62000, woche: 1, status: 'erhalten', verantw: 'Frank Brandt', nachweis: 'Zahlungseingang angekündigt per Avis 30.11.2026' },
        { id: 'M2', titel: 'Stundung Roheisenlieferant bis 31.01.2027', betrag: 38600, woche: 2, status: 'zugesagt', verantw: 'Frank Brandt', nachweis: 'Schriftliche Stundung vom 27.11.2026' },
        { id: 'M3', titel: 'Factoring für Inlandsforderungen', betrag: 140000, woche: 4, status: 'verhandelt', verantw: 'Frank Brandt', nachweis: 'Angebot Factoringgesellschaft, Prüfung läuft' },
        { id: 'M4', titel: 'Gesellschafterdarlehen (weitere Einlage)', betrag: 100000, woche: 5, status: 'idee', verantw: 'Frank Brandt', nachweis: '' },
        { id: 'M5', titel: 'Verkauf Sandaufbereitung (gebraucht)', betrag: 35000, woche: 8, status: 'verhandelt', verantw: 'Betriebsleitung', nachweis: 'Interessent vorhanden, kein Vertrag' }],
      befunde: [],
      kasse: 1800, gesperrt: [['Mietkaution Halle 2 (verpfändet)', 15000]],
      ansatz: { bestritten: 'Mängelrüge zur Lieferung vom 12.11.2026, Teilmenge zurückgewiesen', gestundet: 'Schriftliche Stundung bis 31.01.2027' }
    },
    // Mustermandanten der Branchenpakete: ohne Krisensignale, mit branchentypischen Risiken
    mp: {
      gf: 'Christian Wiese',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Südwestfalen', art: 'kk', bez: 'Kontokorrentkredit', linie: 700000, zins: 7.8, bis: 'bis auf Weiteres', sich: 'Globalzession, Raumsicherung Vormaterial' },
        { id: 'f2', bank: 'Volksbank Südwestfalen', art: 'darlehen', bez: 'Darlehen 2210 · Bearbeitungszentren', anteil: 1, zins: 4.2, tilgung: 11000, bis: '31.12.2032', sich: 'Sicherungsübereignung Maschinen' }],
      covenants: [
        { id: 'c1', bank: 'Volksbank Südwestfalen', k: 'ekq', grenze: 25, richtung: 'min', takt: 'quartalsweise', quelle: 'Darlehensvertrag 2210, Nr. 8' },
        { id: 'c2', bank: 'Volksbank Südwestfalen', k: 'dscr', grenze: 1.2, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 2210, Nr. 8' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Lieferanten', 'Aluminiumpreis und Aufpreise der Presswerke', 'Christian Wiese', 'Preisgleitklausel in allen Rahmenverträgen, Kontrakte für sechs Monate', 'roh', [['2026-Q1', 3, 180000], ['2026-Q2', 4, 240000], ['2026-Q3', 4, 240000], ['2026-Q4', 4, 240000]]],
        ['R-02', 'Kunden', 'Zuschläge werden nicht vollständig weitergegeben', 'Christian Wiese', 'Kunden ohne Gleitklausel einzeln nachverhandeln', 'roh', [['2026-Q2', 3, 120000], ['2026-Q3', 3, 140000], ['2026-Q4', 3, 140000]]],
        ['R-03', 'Lieferanten', 'Abhängigkeit von drei Vormateriallieferanten', 'Einkaufsleitung', 'Zweitlieferanten für Aluminiumprofile qualifizieren', 'dpo', [['2026-Q2', 2, 200000], ['2026-Q3', 3, 200000], ['2026-Q4', 3, 200000]]],
        ['R-04', 'Produktion', 'Verschnitt bei Aluminiumprofilen über Kalkulation', 'Fertigungsleitung', 'Restlängenlager, Schnittoptimierung im Sägezentrum', '', [['2026-Q3', 3, 90000], ['2026-Q4', 3, 90000]]],
        ['R-05', 'Finanzierung', 'Hoher Bestand an Vormaterial bindet Liquidität', 'Christian Wiese', 'Reichweite je Materialgruppe monatlich prüfen', 'liq', [['2026-Q3', 2, 150000], ['2026-Q4', 3, 150000]]]],
      massnahmen: [], befunde: []
    },
    mh: {
      gf: 'Katrin Hoffmann',
      finanzierungen: [
        { id: 'f1', bank: 'Sparkasse Olpe', art: 'kk', bez: 'Kontokorrentkredit (Saisonlinie)', linie: 400000, zins: 8.1, bis: 'Prolongation 30.06.2027', sich: 'Raumsicherung Warenlager' },
        { id: 'f2', bank: 'Sparkasse Olpe', art: 'darlehen', bez: 'Darlehen 5530 · Ladenausbau', anteil: 1, zins: 4.4, tilgung: 6500, bis: '30.06.2031', sich: 'Sicherungsübereignung Ladeneinrichtung, Bürgschaft' }],
      covenants: [
        { id: 'c1', bank: 'Sparkasse Olpe', k: 'ekq', grenze: 20, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 5530, Nr. 6' },
        { id: 'c2', bank: 'Sparkasse Olpe', k: 'kka', grenze: 85, richtung: 'max', takt: 'monatlich', quelle: 'Kreditvertrag Kontokorrent, Nr. 3' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Markt', 'Frequenzrückgang in der Innenstadt Lüdenscheid', 'Katrin Hoffmann', 'Mietvertrag bis 12/2027 prüfen, Fläche und Sortiment anpassen', '', [['2026-Q1', 3, 120000], ['2026-Q2', 3, 140000], ['2026-Q3', 4, 140000], ['2026-Q4', 4, 140000]]],
        ['R-02', 'Lieferanten', 'Vororder Rad: Überbestand und Altware', 'Einkauf', 'Abverkaufsplan, Vororder 2027 um ein Viertel kürzen', 'liq', [['2026-Q2', 3, 90000], ['2026-Q3', 4, 110000], ['2026-Q4', 4, 110000]]],
        ['R-03', 'Markt', 'Preisdruck durch Onlinehandel', 'Katrin Hoffmann', 'Eigenmarken und Service ausbauen, Preisabschriften steuern', 'roh', [['2026-Q1', 3, 100000], ['2026-Q2', 3, 100000], ['2026-Q3', 3, 100000], ['2026-Q4', 3, 100000]]],
        ['R-04', 'Personal', 'Fachkräfte im Verkauf, Abhängigkeit von Aushilfen', 'Filialleitungen', 'Einsatzplanung nach Frequenz, Ausbildung ab 08/2027', '', [['2026-Q3', 3, 60000], ['2026-Q4', 3, 60000]]],
        ['R-05', 'Finanzierung', 'Saisonfinanzierung der Winterware', 'Katrin Hoffmann', 'Limitrechnung je Warengruppe, Valuta mit dem Verbund', 'kk', [['2026-Q3', 2, 150000], ['2026-Q4', 2, 150000]]]],
      massnahmen: [], befunde: []
    },
    me: {
      gf: 'Dennis Rinke',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Südwestfalen', art: 'kk', bez: 'Kontokorrentkredit', linie: 300000, zins: 8.6, bis: 'Prolongation 31.03.2027', sich: 'Raumsicherung Warenlager' },
        { id: 'f2', bank: 'Volksbank Südwestfalen', art: 'darlehen', bez: 'Darlehen 7718 · Lagerausbau und Shop', anteil: 1, zins: 4.9, tilgung: 7500, bis: '31.12.2030', sich: 'Bürgschaft Gesellschafter' }],
      covenants: [
        { id: 'c1', bank: 'Volksbank Südwestfalen', k: 'ekq', grenze: 20, richtung: 'min', takt: 'quartalsweise', quelle: 'Darlehensvertrag 7718, Nr. 7' },
        { id: 'c2', bank: 'Volksbank Südwestfalen', k: 'dscr', grenze: 1.1, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 7718, Nr. 7' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Markt', 'Steigende Werbekosten je Neukunde im eigenen Shop', 'Dennis Rinke', 'Budget nach Deckungsbeitrag III je Kanal, Bestandskunden über Newsletter', 'roh', [['2026-Q1', 3, 120000], ['2026-Q2', 4, 150000], ['2026-Q3', 4, 150000], ['2026-Q4', 4, 150000]]],
        ['R-02', 'Kunden', 'Abhängigkeit von Marktplätzen (Gebühren, Kontosperrung)', 'Dennis Rinke', 'Anteil eigener Shop halten, Sortiment je Marktplatz steuern', 'roh', [['2026-Q1', 2, 300000], ['2026-Q2', 3, 300000], ['2026-Q3', 3, 300000], ['2026-Q4', 3, 300000]]],
        ['R-03', 'Produktion', 'Retourenquote über Kalkulation', 'Kundenservice', 'Größentabellen und Produktbilder überarbeiten, Retourengründe auswerten', '', [['2026-Q2', 3, 80000], ['2026-Q3', 4, 95000], ['2026-Q4', 4, 95000]]],
        ['R-04', 'Lieferanten', 'Lieferzeiten und Frachtkosten aus der Türkei und Portugal', 'Einkauf', 'Vororder für das vierte Quartal früher platzieren', 'liq', [['2026-Q2', 3, 110000], ['2026-Q3', 3, 110000], ['2026-Q4', 2, 110000]]],
        ['R-05', 'IT', 'Ausfall des Shops im vierten Quartal', 'Dennis Rinke', 'Lasttest vor dem Aktionszeitraum, Notfallplan mit der Agentur', '', [['2026-Q3', 2, 140000], ['2026-Q4', 2, 140000]]]],
      massnahmen: [], befunde: []
    },
    mw: {
      gf: 'Stefan Lange',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Südwestfalen', art: 'kk', bez: 'Kontokorrentkredit', linie: 150000, zins: 8.9, bis: 'bis auf Weiteres', sich: 'Globalzession' },
        { id: 'f2', bank: 'Volksbank Südwestfalen', art: 'darlehen', bez: 'Darlehen 3104 · Fahrzeuge und Lager', anteil: 1, zins: 4.6, tilgung: 4200, bis: '30.09.2030', sich: 'Sicherungsübereignung Fahrzeuge' }],
      covenants: [
        { id: 'c1', bank: 'Volksbank Südwestfalen', k: 'ekq', grenze: 20, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 3104, Nr. 5' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Personal', 'Monteure fehlen, Produktivität unter Kalkulation', 'Stefan Lange', 'Zwei Auszubildende übernehmen, Tourenplanung im Kundendienst', '', [['2026-Q1', 4, 90000], ['2026-Q2', 4, 90000], ['2026-Q3', 4, 110000], ['2026-Q4', 4, 110000]]],
        ['R-02', 'Kunden', 'Bäder: Stunden laufen über die Kalkulation', 'Meister', 'Nachkalkulation je Auftrag, Zusatzleistungen als Nachtrag abrechnen', 'roh', [['2026-Q2', 3, 60000], ['2026-Q3', 4, 70000], ['2026-Q4', 4, 70000]]],
        ['R-03', 'Finanzierung', 'Unfertige Leistungen und späte Schlussrechnungen', 'Büro und Abrechnung', 'Abschlagsrechnungen nach Leistungsstand, Schlussrechnung binnen 14 Tagen', 'dso', [['2026-Q2', 3, 50000], ['2026-Q3', 3, 50000], ['2026-Q4', 3, 50000]]],
        ['R-04', 'Kunden', 'Zahlungsausfall eines Bauträgers', 'Stefan Lange', 'Bauhandwerkersicherung verlangen, Abschläge eng takten', 'top1', [['2026-Q3', 2, 80000], ['2026-Q4', 2, 80000]]],
        ['R-05', 'Recht', 'Gewährleistung bei Wärmepumpen', 'Meister', 'Inbetriebnahmeprotokolle, Herstellerschulung', '', [['2026-Q3', 2, 40000], ['2026-Q4', 2, 40000]]]],
      massnahmen: [], befunde: []
    },
    // Mandanten der Muster-Kanzleien (08.12.2026)
    wa: {
      gf: 'Henrik Vogel',
      finanzierungen: [
        { id: 'f1', bank: 'Sparkasse Siegen', art: 'kk', bez: 'Kontokorrentkredit', linie: 900000, zins: 7.6, bis: 'Prolongation 30.09.2027', sich: 'Globalzession anteilig' },
        { id: 'f2', bank: 'Commerzbank Siegen', art: 'kk', bez: 'Kontokorrentkredit', linie: 600000, zins: 7.9, bis: 'bis auf Weiteres', sich: 'Globalzession anteilig' },
        { id: 'f3', bank: 'Sparkasse Siegen', art: 'darlehen', bez: 'Darlehen 6620 · Hallenerweiterung', anteil: 0.6, zins: 3.4, tilgung: 18200, bis: '31.03.2035', sich: 'Grundschuld 3,2 Mio. €' },
        { id: 'f4', bank: 'Commerzbank Siegen', art: 'darlehen', bez: 'Darlehen 4410 · Härterei', anteil: 0.4, zins: 3.95, tilgung: 15400, bis: '30.06.2031', sich: 'Sicherungsübereignung Härteanlage' }],
      covenants: [
        { id: 'c1', bank: 'Sparkasse Siegen', k: 'ekq', grenze: 30, richtung: 'min', takt: 'quartalsweise', quelle: 'Darlehensvertrag 6620, Nr. 8.1' },
        { id: 'c2', bank: 'Commerzbank Siegen', k: 'nfv', grenze: 2.75, richtung: 'max', takt: 'jährlich', quelle: 'Kreditvertrag 4410, Anlage 3' },
        { id: 'c3', bank: 'Commerzbank Siegen', k: 'dscr', grenze: 1.25, richtung: 'min', takt: 'jährlich', quelle: 'Kreditvertrag 4410, Anlage 3' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Kunden', 'Abhängigkeit von zwei Getriebeherstellern', 'Henrik Vogel', 'Neukunden in der Fördertechnik, Rahmenverträge mit Preisgleitung', 'top1', [['2026-Q1', 3, 650000], ['2026-Q2', 3, 650000], ['2026-Q3', 3, 700000], ['2026-Q4', 3, 700000]]],
        ['R-02', 'Lieferanten', 'Stahlpreise und Legierungszuschläge', 'Petra Schmitz', 'Zuschlagsklauseln in allen Rahmenverträgen, Einkauf über zwei Werke', 'roh', [['2026-Q1', 3, 420000], ['2026-Q2', 4, 480000], ['2026-Q3', 3, 480000], ['2026-Q4', 3, 450000]]],
        ['R-03', 'Produktion', 'Ausfall der Härterei', 'Fertigungsleitung', 'Wartungsvertrag, Ausweichkapazität bei einer Lohnhärterei vereinbart', '', [['2026-Q1', 2, 380000], ['2026-Q2', 2, 380000], ['2026-Q3', 2, 380000], ['2026-Q4', 2, 380000]]],
        ['R-04', 'Personal', 'Nachfolge in der Arbeitsvorbereitung', 'Henrik Vogel', 'Zwei Techniker in Weiterbildung, Wissen in Arbeitsplänen festhalten', '', [['2026-Q2', 3, 220000], ['2026-Q3', 3, 220000], ['2026-Q4', 3, 220000]]],
        ['R-05', 'Finanzierung', 'Finanzierung der Verzahnungsmaschine März 2027', 'Henrik Vogel', 'Investitionskredit zugesagt, Fördermittel beantragt', 'liq', [['2026-Q2', 3, 830000], ['2026-Q3', 2, 830000], ['2026-Q4', 1, 830000]]],
        ['R-06', 'IT', 'Angriff auf die Fertigungssteuerung', 'IT-Leitung', 'Fertigungsnetz vom Büronetz getrennt, Notfallübung im Oktober', '', [['2026-Q3', 3, 300000], ['2026-Q4', 2, 300000]]],
        ['R-07', 'Recht', 'Produkthaftung bei Getriebewellen', 'Qualitätsleitung', 'Rückverfolgbarkeit je Charge, Versicherungssumme angepasst', '', [['2026-Q1', 2, 250000], ['2026-Q2', 2, 250000], ['2026-Q3', 2, 250000], ['2026-Q4', 2, 250000]]]],
      massnahmen: [],
      befunde: [
        { nr: 'B-2026-21', titel: 'Vorräte und Kreditauflage Nettofinanzverschuldung', status: 'erledigt', verantw: 'Dr. Claudia Berger', wv: '', eintraege: [
          ['erfasst', '09.10.2026 10:15', 'Dr. Claudia Berger', 'Zwischenprüfung: Vorräte deutlich über Vorjahr, die Nettofinanzverschuldung nähert sich der Auflage der Commerzbank (höchstens 2,75).', 'SuSa Aug 26', 'Bilanz, Banken und Covenants'],
          ['eingestuft', '09.10.2026 10:20', 'Dr. Claudia Berger', 'Warnsignal: im Rahmen der Abschlussprüfung beobachten.', '', '', 1],
          ['rueckfrage', '12.10.2026 14:00', 'Jan Wiese', 'Anfrage an den Vorstand: Wie entwickelt sich der Bestand an Wellenrohlingen bis zum Jahresende?', '', ''],
          ['reaktion', '14.10.2026 09:30', 'Jan Wiese', '„Wir haben vor der Preiserhöhung Material vorgezogen und bauen das bis Dezember ab.“', '', 'E-Mail des Vorstands'],
          ['abschluss', '20.11.2026 16:40', 'Dr. Claudia Berger', 'Bestand sinkt seit Oktober, Auflage zum Quartal eingehalten. Weiter im Jahresabschluss prüfen.', 'SuSa Okt 26', 'Banken und Covenants']] }]
    },
    wb: {
      gf: 'Bernd Kowalski',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Siegerland', art: 'kk', bez: 'Kontokorrentkredit', linie: 450000, zins: 8.7, bis: 'Prolongation 31.03.2027', sich: 'Globalzession' },
        { id: 'f2', bank: 'Sparkasse Siegen', art: 'kk', bez: 'Kontokorrentkredit', linie: 150000, zins: 9, bis: 'Prolongation offen, Gespräch im Januar', sich: 'Globalzession anteilig' },
        { id: 'f3', bank: 'Volksbank Siegerland', art: 'darlehen', bez: 'Darlehen 7781 · Bearbeitungszentren', anteil: 1, zins: 4.3, tilgung: 9800, bis: '30.06.2030', sich: 'Sicherungsübereignung Bearbeitungszentren' }],
      covenants: [
        { id: 'c1', bank: 'Volksbank Siegerland', k: 'ekq', grenze: 20, richtung: 'min', takt: 'quartalsweise', quelle: 'Kreditvertrag 7781, Nr. 6' },
        { id: 'c2', bank: 'Volksbank Siegerland', k: 'kka', grenze: 90, richtung: 'max', takt: 'monatlich', quelle: 'Kontokorrentvereinbarung, Nr. 3' }],
      auffaellig: [
        ['2026-10-29', 'sv', 'verspaetet', 'Beiträge Oktober an die AOK zwei Tage nach Fälligkeit gezahlt', 0, 'Kontoumsätze', '2026-10-27', '2026-10-29'],
        ['2026-11-13', 'fa', 'saeumnis', 'USt-Voranmeldung September drei Tage nach Fälligkeit bezahlt, Säumniszuschlag', 52, 'Steuerkonto Finanzamt Siegen', '2026-11-10', '2026-11-13'],
        ['2026-11-25', 'lief', 'mahnung', 'Zweite Mahnung eines Profillieferanten über Rechnungen aus September', 46300, 'Posteingang']],
      risiken: [
        ['R-01', 'Kunden', 'Fensterbauer bestellen weniger (Wohnungsbau)', 'Bernd Kowalski', 'Fassadenbau und Industrie als zweites Standbein, Angebote mit kürzerer Lieferzeit', 'top1', [['2026-Q1', 3, 380000], ['2026-Q2', 4, 450000], ['2026-Q3', 4, 520000], ['2026-Q4', 4, 520000]]],
        ['R-02', 'Lieferanten', 'Aluminiumpreise und Lieferung gegen Vorkasse', 'Bernd Kowalski', 'Zweiten Profillieferanten freigeben, Preisgleitklausel in Angeboten', 'roh', [['2026-Q2', 3, 260000], ['2026-Q3', 4, 300000], ['2026-Q4', 4, 300000]]],
        ['R-03', 'Finanzierung', 'Kontokorrent der Sparkasse, Prolongation offen', 'Bernd Kowalski', 'Bankgespräch mit 13-Wochen-Plan und Maßnahmen vorbereiten', 'kk', [['2026-Q3', 3, 150000], ['2026-Q4', 4, 150000]]],
        ['R-04', 'Kunden', 'Zahlungsziele der Kunden werden länger', 'Bernd Kowalski', 'Mahnlauf wöchentlich, Abschläge bei Großaufträgen', 'dso', [['2026-Q2', 3, 140000], ['2026-Q3', 4, 160000], ['2026-Q4', 4, 160000]]],
        ['R-05', 'Produktion', 'Termintreue sinkt durch Engpass an der Säge', 'Sandra Elsner', 'Zweischichtbetrieb an der Säge, Reihenfolge nach Liefertermin', '', [['2026-Q3', 3, 90000], ['2026-Q4', 3, 90000]]]],
      massnahmen: [
        { id: 'M1', titel: 'Abschlag Großauftrag Fassade Siegen-Weidenau', betrag: 38000, woche: 2, status: 'zugesagt', verantw: 'Bernd Kowalski', nachweis: 'Auftragsbestätigung mit Abschlagsplan vom 26.11.2026' },
        { id: 'M2', titel: 'Ratenzahlung Profillieferant (Rechnungen September)', betrag: 23000, woche: 3, status: 'verhandelt', verantw: 'Bernd Kowalski', nachweis: 'Vorschlag per E-Mail, Antwort offen' },
        { id: 'M3', titel: 'Verkauf einer stillgelegten Doppelgehrungssäge', betrag: 14000, woche: 6, status: 'idee', verantw: 'Sandra Elsner', nachweis: '' }],
      befunde: [
        { nr: 'B-2026-27', titel: 'Rohertrag, Forderungslaufzeit und Kontokorrent', status: 'offen', verantw: 'Dr. Claudia Berger', wv: '2026-12-14', eintraege: [
          ['erfasst', '17.11.2026 08:50', 'Jan Wiese', 'Frühwarnung: Rohertragsmarge unter Vorjahr, Forderungslaufzeit länger, Kontokorrent zeitweise über 90 % der Linie; Umsatzsteuer September verspätet.', 'SuSa Okt 26', 'Frühwarn-Kennzahlen, Steuerkonto'],
          ['eingestuft', '17.11.2026 09:10', 'Dr. Claudia Berger', 'Rückfrageanlass: Die Signale passen zusammen und sind vor der Prüfungsplanung zu klären; kein Hinweisanlass.', '', '', 2],
          ['rueckfrage', '19.11.2026 11:00', 'Dr. Claudia Berger', 'Gespräch mit Bernd Kowalski: Auftragsbestand, Zahlungseingänge und Gespräche mit den Banken bis Ende Januar.', '', ''],
          ['reaktion', '19.11.2026 11:40', 'Dr. Claudia Berger', '„Der Fassadenauftrag bringt im Dezember einen Abschlag. Mit der Sparkasse sprechen wir im Januar über die Linie.“', '', 'Gesprächsnotiz'],
          ['wiedervorlage', '19.11.2026 11:45', 'Dr. Claudia Berger', 'Mit der SuSa November Rohertrag, Forderungslaufzeit und 13-Wochen-Vorschau prüfen; vor dem Jahresabschluss die Annahme der Unternehmensfortführung mit dem Mandanten besprechen.', '', '']] }]
    },
    sa: {
      gf: 'Jürgen Becker',
      finanzierungen: [
        { id: 'f1', bank: 'Volksbank Bigge-Lenne', art: 'kk', bez: 'Kontokorrentkredit', linie: 100000, zins: 9.2, bis: 'bis auf Weiteres', sich: 'Globalzession' },
        { id: 'f2', bank: 'Volksbank Bigge-Lenne', art: 'darlehen', bez: 'Darlehen 5530 · Servicefahrzeuge', anteil: 1, zins: 4.8, tilgung: 2600, bis: '30.06.2029', sich: 'Sicherungsübereignung Fahrzeuge' }],
      covenants: [],
      auffaellig: [],
      risiken: [
        ['R-01', 'Personal', 'Zwei Monteure gehen 2027 in Rente', 'Jürgen Becker', 'Auszubildenden übernehmen, Stellenanzeige über die Innung', '', [['2026-Q2', 3, 70000], ['2026-Q3', 4, 70000], ['2026-Q4', 4, 70000]]],
        ['R-02', 'Kunden', 'Förderung für Wärmepumpen ändert sich', 'Jürgen Becker', 'Kunden zur Antragstellung beraten, Aufträge mit Förderzusage einplanen', '', [['2026-Q3', 3, 60000], ['2026-Q4', 3, 60000]]],
        ['R-03', 'Finanzierung', 'Späte Schlussrechnungen bei Badsanierungen', 'Laura Becker', 'Abschläge nach Baufortschritt, Schlussrechnung binnen 10 Tagen', 'dso', [['2026-Q2', 3, 35000], ['2026-Q3', 3, 35000], ['2026-Q4', 2, 35000]]],
        ['R-04', 'Lieferanten', 'Lieferzeiten für Badkeramik', 'Jürgen Becker', 'Bestellung bei Auftrag, Ausweichsortiment festlegen', '', [['2026-Q3', 2, 25000], ['2026-Q4', 2, 25000]]]],
      massnahmen: [],
      befunde: []
    },
    sb: {
      gf: 'Nina Hartmann',
      finanzierungen: [
        { id: 'f1', bank: 'Sparkasse Olpe', art: 'kk', bez: 'Kontokorrentkredit', linie: 175000, zins: 8.8, bis: 'Prolongation 30.06.2027', sich: 'Globalzession, Raumsicherung Lager' },
        { id: 'f2', bank: 'Sparkasse Olpe', art: 'darlehen', bez: 'Darlehen 8812 · Lager und Shop-System', anteil: 1, zins: 4.4, tilgung: 3900, bis: '31.12.2030', sich: 'Sicherungsübereignung Lagertechnik' }],
      covenants: [
        { id: 'c1', bank: 'Sparkasse Olpe', k: 'ekq', grenze: 15, richtung: 'min', takt: 'jährlich', quelle: 'Darlehensvertrag 8812, Nr. 4' }],
      auffaellig: [],
      risiken: [
        ['R-01', 'Markt', 'Werbekosten je Bestellung steigen', 'Tim Albers', 'Budget je Kanal monatlich steuern, Newsletter ausbauen', 'roh', [['2026-Q2', 3, 70000], ['2026-Q3', 4, 80000], ['2026-Q4', 4, 80000]]],
        ['R-02', 'Kunden', 'Retourenquote bei Heimtextilien', 'Tim Albers', 'Größen- und Farbangaben verbessern, Rücksendegrund auswerten', '', [['2026-Q2', 3, 50000], ['2026-Q3', 3, 50000], ['2026-Q4', 3, 50000]]],
        ['R-03', 'IT', 'Abhängigkeit von Marktplätzen und Shop-System', 'Nina Hartmann', 'Eigenen Shop stärken, Datensicherung extern', '', [['2026-Q3', 2, 60000], ['2026-Q4', 2, 60000]]],
        ['R-04', 'Lieferanten', 'Lieferverzug aus Fernost vor dem Weihnachtsgeschäft', 'Tim Albers', 'Bestellungen vorziehen, zweite Spedition', 'dpo', [['2026-Q3', 3, 45000], ['2026-Q4', 3, 45000]]]],
      massnahmen: [],
      befunde: [
        { nr: 'B-2026-08', titel: 'Rohertrag im Online-Handel', status: 'offen', verantw: 'Anna Pieper', wv: '2026-12-18', eintraege: [
          ['erfasst', '20.11.2026 15:30', 'Anna Pieper', 'Bei der Buchhaltung Oktober aufgefallen: Rohertragsmarge unter Vorjahr, Werbekosten und Versand steigen schneller als der Umsatz.', 'SuSa Okt 26', 'BWA, Frühwarn-Kennzahlen'],
          ['eingestuft', '20.11.2026 15:40', 'Michael Hagedorn', 'Warnsignal: beim Jahresgespräch mit der Geschäftsführung ansprechen.', '', '', 1],
          ['wiedervorlage', '20.11.2026 15:45', 'Anna Pieper', 'Mit der Buchhaltung November prüfen, ob das Weihnachtsgeschäft den Rohertrag stabilisiert.', '', '']] }]
    }
  };
  Z.verschiebe(RISIKO);   // Musterdaten laufen mit dem Kalender mit (zeit.js)

  // ---------- Festlegungen aus der Einrichtung der Mustermandanten (05.12.2026) ----------
  // Umsatzsteuersatz je Konto, soweit der Kontenrahmen keinen festen Satz kennt: [Satz, Grund, wer, wann]
  const BH = (wer) => (s, g) => [s, g || 'Steuerschlüssel laut Buchhaltung', wer, Z.vText('01.12.2026 09:00')];
  const mmB = BH('Sabine Hesse'), lv = BH('Lisa Vogt'), jw = BH('Jan Wiese'), ap = BH('Anna Pieper');
  const metall = { 5100: mmB(19), 5190: mmB(19), 5900: mmB(19) };
  const UST_FEST = {
    mm: metall, ms: { 5100: lv(19), 5190: lv(19), 5900: lv(19) }, mg: { 5100: lv(19), 5190: lv(19), 5900: lv(19) },
    mp: { 4405: lv(19, 'Zuschläge werden mit der Lieferung abgerechnet'), 5100: lv(19), 5190: lv(19), 5800: lv(19), 5900: lv(19) },
    mh: { 5200: lv(19), 5730: lv(19, 'Skonti und Boni auf Wareneinkauf zu 19 %'), 5800: lv(19) },
    me: { 4125: lv(20, 'Fernverkäufe in andere EU-Länder (OSS): Satz des Bestimmungslands, überwiegend Österreich'), 5200: lv(19), 5800: lv(19, 'überwiegend Frachten zu 19 %, Zölle ohne Umsatzsteuer') },
    mw: { 5100: lv(19), 5900: lv(0, 'Bauleistungen von Subunternehmern: Steuerschuld beim Leistungsempfänger (§ 13b UStG), Rechnungen ohne Umsatzsteuer') },
    // Mandanten der Muster-Kanzleien: festgelegt von der jeweiligen Kanzlei
    wa: { 5100: jw(19), 5190: jw(19), 5900: jw(19) },
    wb: { 4405: jw(19, 'Zuschläge werden mit der Lieferung abgerechnet'), 5100: jw(19), 5190: jw(19), 5800: jw(19), 5900: jw(19) },
    sa: { 5100: ap(19), 5900: ap(0, 'Bauleistungen von Subunternehmern: Steuerschuld beim Leistungsempfänger (§ 13b UStG), Rechnungen ohne Umsatzsteuer') },
    sb: { 4125: ap(20, 'Fernverkäufe in andere EU-Länder (OSS): Satz des Bestimmungslands, überwiegend Österreich'), 5200: ap(19), 5800: ap(19, 'überwiegend Frachten zu 19 %, Zölle ohne Umsatzsteuer') }
  };
  // Mindestliquidität: mit der Geschäftsführung festgelegt, Ausgangspunkt waren die Pflichtzahlungen zum Monatswechsel laut Planung
  const MIND_FEST = { mm: 450000, ms: 250000, mg: 200000, mp: 250000, mh: 200000, me: 175000, mw: 125000, wa: 700000, wb: 180000, sa: 70000, sb: 110000 };
  const MIND_WER = { wa: 'Dr. Claudia Berger', wb: 'Jan Wiese', sa: 'Anna Pieper', sb: 'Anna Pieper' };
  Object.entries(MIND_FEST).forEach(([m, v]) => { if (!RISIKO[m]) return; RISIKO[m].schwellen = { liq13: [v, 0] }; RISIKO[m].schwellenLog = [{ id: 'liq13', am: Z.vText('01.12.2026 09:00'), wer: MIND_WER[m] || 'Lisa Vogt', alt: [null, 0], neu: [v, 0] }]; });

  window.DELTA = { MONATE, idx, KONTEN, BWA, SUMMEN, bwaBau, KATEGORIEN, BLAETTER, MANDANTEN, KANZLEIEN, KANZLEI_ART, IST_ENDE, BANK_ENDE, HEUTE, baue, SAISON, PARTNER_STAMM, RISIKO, PAKETE, paket, struktur, FORMEL, UST_FEST };
})();
