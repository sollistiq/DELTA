/* Delta – Anwendung (Hash-Routing, alle Ansichten). Musterdaten aus data.js */
(function () {
  'use strict';
  const D = window.DELTA;
  const M = D.MONATE;
  // Musterdaten laufen mit dem Kalender mit (zeit.js). Y0 = Jahr des letzten SuSa-Monats; VM(k) = Index eines Monats des Stands Dezember 2026
  const Z = window.DELTA_ZEIT, Y0 = Z.Y0, VM = (k) => D.idx(Z.vk(k)), JI = (y, m) => D.idx(y + '-' + String(m).padStart(2, '0'));
  const isoTag = (iso, t) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + t)).toISOString().slice(0, 10); };
  const MLANG_ = (i) => M[i].lang.split(' ')[0];   // Monatsname ohne Jahr
  const spanne = (a, b) => (M[a].y === M[b].y ? MLANG_(a) : M[a].lang) + ' bis ' + M[b].lang;   // „Juni bis November 2026“
  const deIso = (iso, ohneJahr) => iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + (ohneJahr ? '' : iso.slice(0, 4));
  // Stichtage: heute = Datenstand der Bank; Wochen ab dem Montag dieser Woche; Tag 21 und 42 des Finanzstatus; 90 Tage zurück
  const WSTART = (() => { const [y, m, d] = D.HEUTE.split('-').map(Number), w = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); return isoTag(D.HEUTE, -((w + 6) % 7)); })();
  const T21 = isoTag(D.HEUTE, 21), T42 = isoTag(D.HEUTE, 42), T90 = isoTag(D.HEUTE, -90);
  // Risikoworkshop je Quartal: Datum wie geschrieben (18.03., 17.06., 16.09., 18.11.2026), um ganze Quartale mitgeschoben
  const bewAm = (q) => { const [y, n] = q.split('-Q').map(Number), t = y * 4 + n - 1 - Z.NQ, a = Math.floor(t / 4); return Z.vd({ 1: '18.03.', 2: '17.06.', 3: '16.09.', 4: '18.11.' }[t - a * 4 + 1] + a, 3 * Z.NQ); };
  // Neuer Datenstand (Monatswechsel): Änderungen an den Mustermandanten in diesem Browser verfallen, sie beginnen frisch
  let musterNeu = false;
  (() => { try { const k = 'delta-muster-stand', alt = localStorage.getItem(k); if (alt === Z.IST_ENDE) return; localStorage.setItem(k, Z.IST_ENDE); if (!alt) return;
    const ids = D.MANDANTEN.filter((m) => m.muster).map((m) => m.id); musterNeu = true;
    ['delta-plan-1', 'delta-mandanten-1', 'delta-obligo-1', 'delta-risiko-1', 'delta-budgets-2', 'delta-kommentare-2', 'delta-zeit-1', 'delta-report-1'].forEach((sk) => { const o = JSON.parse(localStorage.getItem(sk) || 'null'); if (!o) return; Object.keys(o).forEach((x) => { if (ids.includes(x.split(':')[0])) delete o[x]; }); localStorage.setItem(sk, JSON.stringify(o)); });
  } catch (e) { /* ohne Speicher nichts zu tun */ } })();
  const S = {
    mandant: 'mm', szen: 'haupt', liqRange: 'std', liqOpen: { ein: 1, aus: 1 }, bwaMonat: D.IST_ENDE, bwaModus: 'einzel', v1: 'vm', v2: 'vj', bwaOpen: {},
    cockTab: 'ueb', cockOpen: {}, kachel: '', kachOpen: {}, prgOpen: {}, kzBasis: 1, kzRef: 'plan', kzBer: 'fav', txMonat: D.BANK_ENDE, txKat: '', txKonto: '', txQ: '', txUnkat: false, txTab: 'liste',
    erwTab: 'alle', budMonat: 'kum', bilMonat: D.IST_ENDE, plan: '', teil: 'erg', planOpen: {}, pneu: null, manuell: {}, perTab: 'ma', berTyp: 'monat', prgJahr: Y0, posLine: 'ums',
    favsPk: {}, erledigt: {}, menueAuf: false, menuePin: (() => { try { return localStorage.getItem('delta-menue') === 'angeheftet'; } catch (e) { return false; } })(),
    erwRicht: 'ein', erwSicht: 'posten', erwOpen: {}, kuli: 'kunden', budTab: 'uebersicht', budDim: 'kst', budOpen: {}, anfF: 'mir',
    man: {}, meta: {}, pz: '', pab: 'jahr', leistOffen: {},
    oblTab: 'uebersicht', oblWoche: 1, oblF: 'alle'
  };
  const cache = {};
  const md = () => D.MANDANTEN.find((x) => x.id === S.mandant);
  // Stammdaten je Mandant, die im Prototyp geändert werden können (Währung), mit Verlauf: wer, wann, alt → neu
  const MST_KEY = 'delta-mandanten-1', MST = (() => { try { return JSON.parse(localStorage.getItem(MST_KEY) || '{}'); } catch (e) { return {}; } })();
  D.MANDANTEN.forEach((m) => { m.wkz = (MST[m.id] && MST[m.id].wkz) || m.wkz || 'EUR'; });
  const mstSpeichern = () => { try { localStorage.setItem(MST_KEY, JSON.stringify(MST)); } catch (e) { /* Speicher voll oder gesperrt */ } };
  const data = () => cache[S.mandant] || (cache[S.mandant] = D.baue(md(), planUeber(S.mandant)));
  // Branchenpaket (pakete.js) und Struktur des aktuellen Mandanten
  const PK = () => data().paket || {};
  const STR = () => data().struktur || D.struktur(md());
  const GRUPPE = () => PK().gruppe || ['Fertigung', 'Wo begrenzt der Betrieb Ergebnis und Lieferfähigkeit?'];
  const kontenNr = (zeile) => Object.values(data().konten).filter((k) => k.zeile === zeile && k.plan.reduce((a, b) => a + b, 0) > 0).map((k) => k.nr);
  const einh = (e) => String(e).replace('{W}', WS());
  // Favoriten je Branchenpaket (jedes Paket hat eigene Branchenkennzahlen)
  const favs = () => { const p = md().pk || 'metall'; return S.favsPk[p] || (S.favsPk[p] = Object.fromEntries((PK().favs || ['roh', 'ebitda', 'dso', 'liq2']).map((x) => [x, 1]))); };
  const iIst = D.idx(D.IST_ENDE), iBank = D.idx(D.BANK_ENDE);

  // ---------- Formatierung ----------
  const nf0 = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const z0 = (v) => nf0.format(Math.abs(v) < 0.5 ? 0 : v).replace('-', '−');
  // Währung je Mandant (WKZ): Beträge stehen in der Währung des Mandanten; Tabellen zeigen sie ohne Zeichen
  const WKZ = { EUR: ['€', 'Euro'], CHF: ['CHF', 'Schweizer Franken'], USD: ['$', 'US-Dollar'], GBP: ['£', 'Britisches Pfund'], PLN: ['PLN', 'Polnischer Złoty'], CZK: ['CZK', 'Tschechische Krone'], DKK: ['DKK', 'Dänische Krone'], SEK: ['SEK', 'Schwedische Krone'] };
  const wkz = () => (md() && md().wkz) || 'EUR';
  const WS = () => (WKZ[wkz()] || [wkz()])[0];
  const TW = () => 'T' + WS();
  const eur = (v) => z0(v) + ' ' + WS();
  const eur2 = (v) => nf2.format(v) + ' ' + WS();
  const te = (v) => nf0.format(Math.round(v / 1000));
  const p1 = (v) => (isFinite(v) ? nf1.format(v) : '–') + ' %';
  const sg = (v, f) => (v > 0.5 ? '+' : v < -0.5 ? '−' : '±') + (f || z0)(Math.abs(v));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Lange Kennzahlnamen in schmalen Spalten: weiche Trennstellen (U+00AD) an den Fugen zusammengesetzter Wörter.
  // Der Browser bricht nur dort um und setzt dann einen Bindestrich (Personalkosten-quote), unabhängig von seiner Silbentrennung.
  const TRENN_TEILE = ['abweichung', 'anlagen', 'anteil', 'ausbeute', 'bearbeitungs', 'beitrag', 'bon', 'dauer', 'deckend', 'deckungs', 'dienst', 'einhaltung', 'einsatz', 'eingang',
    'erfolgs', 'ertrags', 'fähigkeit', 'gewinnungs', 'grad', 'gruppe', 'index', 'kapital', 'konzentration', 'kosten', 'laufzeit', 'marge', 'material', 'preis', 'produktivität',
    'quote', 'rate', 'reichweite', 'rendite', 'satz', 'schnitt', 'schöpfung', 'spanne', 'stunde', 'tagen', 'termin', 'treue', 'umschlag', 'unternehmer', 'verrechnungs', 'waren', 'wert'];
  const trenn = (t) => String(t).replace(/[A-Za-zÄÖÜäöüß]{10,}/g, (w) => {
    const lw = w.toLowerCase(), treffer = [];
    TRENN_TEILE.forEach((teil) => { for (let i = lw.indexOf(teil, 3); i >= 0; i = lw.indexOf(teil, i + 1)) if (w.length - i >= 3) treffer.push([i, i + teil.length]); });
    const stellen = [...new Set(treffer.map(([a]) => a))].filter((b) => !treffer.some(([a, e]) => a < b && b < e)).sort((a, b) => a - b);
    let aus = '', von = 0; stellen.forEach((b) => { if (b - von >= 3) { aus += w.slice(von, b) + '\u00AD'; von = b; } });
    return aus + w.slice(von);
  });
  const cls = (v, gut) => (Math.abs(v) < 0.5 ? '' : (v > 0) === gut ? 'pos' : 'neg');
  const ICON = {
    home: 'M3 10l9-7 9 7v10H3z', regel: 'M5 4.5A1.5 1.5 0 016.5 3H19v15H6.5A1.5 1.5 0 005 19.5zM5 19.5A1.5 1.5 0 006.5 21H19v-3M9 7h6M9 11h6', liq: 'M3 17l5-5 4 4 8-8M15 8h5v5', week: 'M4 5h16v15H4zM4 9h16M9 3v4M15 3v4', budget: 'M4 19V9M10 19V5M16 19v-7M22 19H2',
    bank: 'M3 9l9-5 9 5M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18', erw: 'M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0', cock: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
    bwa: 'M7 3h8l4 4v14H7zM10 12h6M10 16h6', prog: 'M3 3v18h18M7 14l4-4 3 3 5-6', bil: 'M12 3v18M5 7h14M7 7l-3 7a3 3 0 006 0zM17 7l-3 7a3 3 0 006 0z', kz: 'M12 21a9 9 0 110-18 9 9 0 010 18zM12 12l4-3',
    plan: 'M4 6h16M4 12h10M4 18h7', pers: 'M16 11a3 3 0 100-6 3 3 0 000 6zM8 11a3 3 0 100-6 3 3 0 000 6zM2 20a6 6 0 0112 0M14 20a6 6 0 018-5.6', betr: 'M3 21V9l6 4V9l6 4V5h6v16z',
    ber: 'M7 3h8l4 4v14H7zM15 3v4h4', dash: 'M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z', daten: 'M12 3v12M7 10l5 5 5-5M4 21h16', chev: 'M9 6l6 6-6 6', lock: 'M6 11h12v10H6zM8 11V7a4 4 0 018 0v4', bud: 'M3 7h18v13H3zM3 7l3-4h12l3 4M16 13.5h2', obl: 'M14 3H6v18h6M14 3l4 4v3M14 3v4h4M17 14v3l2 1.5M22 17a5 5 0 11-10 0 5 5 0 0110 0',
    risk: 'M12 3l9.5 17h-19zM12 10v4.5M12 17.2v.3', fst: 'M12 4v16M5 20h14M4 8h16M6 8l-3 6a3 3 0 006 0zM18 8l-3 6a3 3 0 006 0z', vor: 'M3 17l5-5 4 3 5-6M14 9h3v3M3 21h18M17 9l4-4',
    inv: 'M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16', akte: 'M3 6h6l2 2h10v12H3zM8 13h8M8 16h5', pak: 'M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10'
  };
  const ico = (n, s) => '<svg width="' + (s || 16) + '" height="' + (s || 16) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + ICON[n] + '"/></svg>';
  const tog = (open, act) => '<button class="tog' + (open ? ' o' : '') + '" data-act="' + act + '" aria-expanded="' + (open ? 'true' : 'false') + '" aria-label="Aufklappen"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><path d="' + ICON.chev + '"/></svg></button>';
  const pills = (key, opts, cur) => '<div class="pills" role="group">' + opts.map(([v, l]) => '<button data-act="set" data-k="' + key + '" data-v="' + v + '" class="' + (String(cur) === String(v) ? 'on' : '') + '" aria-pressed="' + (String(cur) === String(v)) + '">' + l + '</button>').join('') + '</div>';
  const select = (key, opts, cur, label) => '<select class="sel" data-chg="' + key + '" aria-label="' + (label || key) + '">' + opts.map(([v, l]) => '<option value="' + v + '"' + (String(cur) === String(v) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  // ---------- Navigation ----------
  const NAV = [
    ['', [['mandanten', 'Mandanten', 'home']]],
    ['LIQUIDITÄT', [['liquiditaet', 'Liquiditätsplanung', 'liq'], ['wochen', '13-Wochen-Prognose', 'week'], ['budget', 'Budget-Ist-Vergleich', 'budget'], ['transaktionen', 'Banktransaktionen', 'bank'], ['erwartet', 'Erwartete Zahlungen', 'erw']]],
    ['CONTROLLING', [['cockpit', 'Cockpit', 'cock'], ['bwa', 'BWA', 'bwa'], ['prognose', 'Prognose-BWA', 'prog'], ['bilanz', 'Bilanz', 'bil'], ['kennzahlen', 'Kennzahlen', 'kz']]],
    ['RISIKO', [['risiko', 'Frühwarnung', 'risk'], ['finanzstatus', 'Finanzstatus', 'fst'], ['vorschau', 'Liquiditätsvorschau', 'vor'], ['risikoinventar', 'Risikoinventar', 'inv'], ['banken', 'Banken und Covenants', 'bank'], ['befunde', 'Befunde', 'akte'], ['risikobericht', 'Auswertungspaket', 'pak']]],
    ['PLANUNG', [['planung', 'Pläne und Szenarien', 'plan'], ['budgets', 'Budgets und Freigaben', 'bud'], ['obligo', 'Obligo', 'obl'], ['personal', 'Personal', 'pers']]],
    ['BETRIEB', [['betrieb', 'Betriebskennzahlen', 'betr', 1]]],
    ['AUSGABE', [['berichte', 'Controlling-Report', 'ber'], ['dashboards', 'Dashboards', 'dash']]],
    ['DATEN', [['daten', 'Daten und Import', 'daten']]],
    ['VERWALTUNG', [['zugriffe', 'Zugriffe im Mandanten', 'pers'], ['benutzer', 'Benutzer und Rollen', 'lock'], ['kanzleien', 'Kanzleien', 'home'], ['regelwerk', 'Regelwerk', 'regel']]]
  ];
  // ---------- Benutzer, Rollen, Rechte ----------
  const MODULE = [['liq', 'Liquidität'], ['ctrl', 'Controlling'], ['plan', 'Planung'], ['pers', 'Personal'], ['betr', 'Betrieb'], ['aus', 'Berichte und Dashboards'], ['daten', 'Daten und Import'], ['admin', 'Benutzer und Rollen'], ['risk', 'Risiko und Frühwarnung']];
  const FLAGS = [['buch', 'Einzelbuchungen und Bankumsätze sehen'], ['gehalt', 'Gehälter und Zeitdaten einzelner Personen sehen'], ['frei', 'Berichte und Hinweise für Mandanten freigeben'], ['export', 'Exportieren (PDF, Excel, CSV)'], ['allebud', 'Alle Budgets sehen (sonst nur eigene)']];
  const ROUTE_MOD = { mandanten: '*', liquiditaet: 'liq', wochen: 'liq', budget: 'liq', transaktionen: 'liq', erwartet: 'liq', cockpit: 'ctrl', bwa: 'ctrl', prognose: 'ctrl', bilanz: 'ctrl', kennzahlen: 'ctrl', planung: 'plan', personal: 'pers', betrieb: 'betr', berichte: 'aus', dashboards: 'aus', daten: 'daten', benutzer: 'admin', zugriffe: 'admin', budgets: 'plan', obligo: 'plan', risiko: 'risk', finanzstatus: 'risk', vorschau: 'risk', risikoinventar: 'risk', banken: 'risk', befunde: 'risk', risikobericht: 'risk' };
  const STUFE = ['Kein Zugriff', 'Lesen', 'Bearbeiten'];
  // Funktionen = einzelne Ansichten. Rollen sind Vorlagen je Funktion; je Mandant und Benutzer sind Abweichungen möglich.
  // Nur für Soll-Ist-IQ intern, fest an die Rolle gebunden und nicht über Rollen oder Abweichungen freizugeben
  const NUR_INTERN = { regelwerk: ['admin', 'berater'] };
  // Kanzleien: fest für Betreiber und Kanzlei-Administratoren, nicht über Rollen freizugeben
  const FEST_SEITEN = { kanzleien: 1 };
  const FUNKTIONEN = NAV.filter(([g]) => g).flatMap(([g, it]) => it.map(([r, l]) => [r, l, g])).filter(([r]) => !NUR_INTERN[r] && !FEST_SEITEN[r]);
  const FNAME = Object.fromEntries(FUNKTIONEN.map(([r, l]) => [r, l]));
  const rolle = (name, beschr, r, f, fest, ausnahmen) => ({ name, beschr,
    rechte: Object.fromEntries(FUNKTIONEN.map(([rt]) => [rt, (ausnahmen || {})[rt] != null ? ausnahmen[rt] : r[MODULE.findIndex(([k]) => k === ROUTE_MOD[rt])]])),
    flags: Object.fromEntries(FLAGS.map(([k], n) => [k, !!f[n]])), fest: !!fest });
  const STANDARD = () => Object.assign(Z.verschiebe({
    rollen: {
      admin: rolle('Administrator', 'Betreiber (Soll-Ist-IQ) · legt Kanzleien an, alle Rechte in der eigenen Kanzlei', [2, 2, 2, 2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 1], true),
      berater: rolle('Berater', 'Kanzlei · bearbeitet zugeordnete Mandanten', [2, 2, 2, 2, 2, 2, 2, 0, 2], [1, 1, 1, 1, 1], false, { zugriffe: 1 }),
      gf: rolle('Geschäftsführung Mandant', 'Sieht alles, plant mit, importiert nicht', [1, 1, 2, 1, 1, 1, 0, 0, 1], [1, 1, 0, 1, 1], false, { zugriffe: 1, finanzstatus: 2, vorschau: 2, risikoinventar: 2, befunde: 0 }),
      buha: rolle('Buchhaltung Mandant', 'Liefert Daten, pflegt Bankkategorien', [2, 1, 0, 0, 0, 1, 2, 0, 0], [1, 0, 0, 1, 0], false, { budgets: 2, obligo: 2, finanzstatus: 2, vorschau: 1 }),
      fert: rolle('Fertigungsleitung', 'Pflegt Betriebsdaten, sieht keine Liquidität', [0, 0, 0, 0, 2, 1, 0, 0, 0], [0, 0, 0, 0, 0], false, { dashboards: 0, budgets: 2, obligo: 1 }),
      bereich: rolle('Bereichsleitung', 'Verantwortet die Budgets eines Bereichs (z. B. Filiale, Einkauf, Marketing, Bauleitung), sieht keine Liquidität', [0, 0, 0, 0, 2, 1, 0, 0, 0], [0, 0, 0, 0, 0], false, { dashboards: 0, budgets: 2, obligo: 1 }),
      bank: rolle('Bank (Firmenkundenberater)', 'Liest Berichte und Kennzahlen, keine Einzelbuchungen', [1, 1, 0, 0, 0, 1, 0, 0, 1], [0, 0, 0, 1, 0], false, { transaktionen: 0, erwartet: 0, budgets: 0, obligo: 0, finanzstatus: 0, risikoinventar: 0, befunde: 0 }),
      // Präsentation (06.12.2026): zeigt Delta mit den Mustermandanten (dort alle Rechte, Änderungen nur im Browser); zugeordnete echte Mandanten nur lesen
      praes: rolle('Präsentation', 'Zeigt Delta mit den Mustermandanten; zugeordnete Mandanten nur lesen, ohne Befunde', [1, 1, 1, 1, 1, 1, 1, 0, 1], [0, 0, 0, 0, 1], false, { befunde: 0 }),
    },
    benutzer: [
      { id: 'u1', name: 'Patrick', mail: 'patrick@sollistiq.com', rolle: 'admin', mandanten: ['*'], status: 'aktiv', mfa: true, zuletzt: '30.11.2026 15:40' },
      { id: 'u2', name: 'Lisa Vogt', mail: 'l.vogt@sollistiq.com', rolle: 'berater', mandanten: ['mm', 'ms', 'mg', 'mp', 'mh', 'me', 'mw'], status: 'aktiv', mfa: true, zuletzt: '30.11.2026 09:12' },
      { id: 'u3', name: 'Thomas Krämer', mail: 'gf@musterfirma-metallbau.de', rolle: 'gf', mandanten: ['mm'], status: 'aktiv', mfa: true, zuletzt: '28.11.2026 17:05' },
      { id: 'u4', name: 'Sabine Hesse', mail: 'buchhaltung@musterfirma-metallbau.de', rolle: 'buha', mandanten: ['mm'], status: 'aktiv', mfa: false, zuletzt: '27.11.2026 10:33' },
      { id: 'u5', name: 'Marco Schulte', mail: 'fertigung@musterfirma-metallbau.de', rolle: 'fert', mandanten: ['mm'], status: 'aktiv', mfa: false, zuletzt: '24.11.2026 06:58' },
      { id: 'u6', name: 'Firmenkundenberater Sparkasse', mail: 'firmenkunden@sparkasse-muster.de', rolle: 'bank', mandanten: ['mm'], status: 'eingeladen', mfa: false, zuletzt: '–' },
      { id: 'u7', name: 'Nadine Arndt', mail: 'n.arndt@stanztechnik-muster.de', rolle: 'gf', mandanten: ['ms'], status: 'deaktiviert', mfa: false, zuletzt: '02.09.2026 11:20' },
      { id: 'u8', name: 'Andreas Brüggemann', mail: 'gf@muster-profiltechnik.de', rolle: 'gf', mandanten: ['mp'], status: 'aktiv', mfa: true, zuletzt: '01.12.2026 18:20' },
      { id: 'u9', name: 'Kerstin Hoffmann', mail: 'einkauf@muster-profiltechnik.de', rolle: 'bereich', mandanten: ['mp'], status: 'aktiv', mfa: false, zuletzt: '02.12.2026 09:21' },
      { id: 'u10', name: 'Ralf Steinhoff', mail: 'fertigung@muster-profiltechnik.de', rolle: 'fert', mandanten: ['mp'], status: 'aktiv', mfa: false, zuletzt: '01.12.2026 15:12' },
      { id: 'u11', name: 'Martina Schnettler', mail: 'gf@muster-sport-outdoor.de', rolle: 'gf', mandanten: ['mh'], status: 'aktiv', mfa: true, zuletzt: '02.12.2026 08:47' },
      { id: 'u12', name: 'Jonas Kemper', mail: 'einkauf@muster-sport-outdoor.de', rolle: 'bereich', mandanten: ['mh'], status: 'aktiv', mfa: false, zuletzt: '01.12.2026 10:16' },
      { id: 'u13', name: 'Melanie Kaiser', mail: 'verkauf@muster-sport-outdoor.de', rolle: 'bereich', mandanten: ['mh'], status: 'aktiv', mfa: false, zuletzt: '28.11.2026 13:21' },
      { id: 'u14', name: 'Daniel Özdemir', mail: 'gf@muster-heimtextil.de', rolle: 'gf', mandanten: ['me'], status: 'aktiv', mfa: true, zuletzt: '02.12.2026 19:02' },
      { id: 'u15', name: 'Sophie Lange', mail: 'marketing@muster-heimtextil.de', rolle: 'bereich', mandanten: ['me'], status: 'aktiv', mfa: false, zuletzt: '02.12.2026 13:12' },
      { id: 'u16', name: 'Kevin Brandt', mail: 'versand@muster-heimtextil.de', rolle: 'bereich', mandanten: ['me'], status: 'aktiv', mfa: false, zuletzt: '30.11.2026 07:56' },
      { id: 'u17', name: 'Stefan Rameil', mail: 'gf@muster-haustechnik.de', rolle: 'gf', mandanten: ['mw'], status: 'aktiv', mfa: false, zuletzt: '01.12.2026 20:14' },
      { id: 'u18', name: 'Tobias Kordes', mail: 'bauleitung@muster-haustechnik.de', rolle: 'bereich', mandanten: ['mw'], status: 'aktiv', mfa: false, zuletzt: '01.12.2026 17:31' },
      { id: 'u19', name: 'Präsentation Soll-Ist-IQ', mail: 'praesentation@sollistiq.com', rolle: 'praes', mandanten: [], status: 'aktiv', mfa: true, zuletzt: '–' },
      // Muster-Kanzleien (08.12.2026): Wirtschaftsprüfung und Steuerberatung mit je zwei Mandanten; kadmin = Kanzlei-Administrator
      { id: 'u30', name: 'Dr. Claudia Berger', mail: 'c.berger@muster-revision.de', rolle: 'berater', kanzlei: 'kwp', kadmin: true, mandanten: ['*'], status: 'aktiv', mfa: true, zuletzt: '07.12.2026 18:10' },
      { id: 'u31', name: 'Jan Wiese', mail: 'j.wiese@muster-revision.de', rolle: 'berater', kanzlei: 'kwp', mandanten: ['wb'], status: 'aktiv', mfa: true, zuletzt: '08.12.2026 08:42' },
      { id: 'u32', name: 'Henrik Vogel', mail: 'vorstand@muster-antriebstechnik.de', rolle: 'gf', kanzlei: 'kwp', mandanten: ['wa'], status: 'aktiv', mfa: true, zuletzt: '05.12.2026 17:20' },
      { id: 'u33', name: 'Petra Schmitz', mail: 'einkauf@muster-antriebstechnik.de', rolle: 'bereich', kanzlei: 'kwp', mandanten: ['wa'], status: 'aktiv', mfa: false, zuletzt: '07.12.2026 10:05' },
      { id: 'u34', name: 'Bernd Kowalski', mail: 'gf@muster-aluminiumsysteme.de', rolle: 'gf', kanzlei: 'kwp', mandanten: ['wb'], status: 'aktiv', mfa: true, zuletzt: '06.12.2026 19:31' },
      { id: 'u35', name: 'Sandra Elsner', mail: 'fertigung@muster-aluminiumsysteme.de', rolle: 'fert', kanzlei: 'kwp', mandanten: ['wb'], status: 'aktiv', mfa: false, zuletzt: '07.12.2026 06:48' },
      { id: 'u40', name: 'Michael Hagedorn', mail: 'm.hagedorn@muster-stb-hagedorn.de', rolle: 'berater', kanzlei: 'kstb', kadmin: true, mandanten: ['*'], status: 'aktiv', mfa: true, zuletzt: '08.12.2026 07:55' },
      { id: 'u41', name: 'Anna Pieper', mail: 'a.pieper@muster-stb-hagedorn.de', rolle: 'berater', kanzlei: 'kstb', mandanten: ['sa', 'sb'], status: 'aktiv', mfa: true, zuletzt: '07.12.2026 16:12' },
      { id: 'u42', name: 'Jürgen Becker', mail: 'gf@muster-bad-waerme.de', rolle: 'gf', kanzlei: 'kstb', mandanten: ['sa'], status: 'aktiv', mfa: false, zuletzt: '04.12.2026 20:02' },
      { id: 'u43', name: 'Laura Becker', mail: 'buero@muster-bad-waerme.de', rolle: 'buha', kanzlei: 'kstb', mandanten: ['sa'], status: 'aktiv', mfa: false, zuletzt: '07.12.2026 11:40' },
      { id: 'u44', name: 'Nina Hartmann', mail: 'gf@muster-wohnen-online.de', rolle: 'gf', kanzlei: 'kstb', mandanten: ['sb'], status: 'aktiv', mfa: true, zuletzt: '07.12.2026 21:15' },
      { id: 'u45', name: 'Tim Albers', mail: 'einkauf@muster-wohnen-online.de', rolle: 'bereich', kanzlei: 'kstb', mandanten: ['sb'], status: 'aktiv', mfa: false, zuletzt: '06.12.2026 09:27' }
    ],
    kanzleien: [],
    log: [['30.11.2026 15:40', 'Patrick', 'Anmeldung'], ['28.11.2026 14:02', 'Patrick', 'Firmenkundenberater Sparkasse eingeladen (Rolle Bank, Musterfirma Metallbau)'], ['02.09.2026 11:25', 'Patrick', 'Nadine Arndt deaktiviert']],
    aktiv: 'u1',
    zugriff: { mm: { u5: { kennzahlen: 1 }, u3: { daten: 1 } } },
    zflags: {}
  }), { support: musterSupport() });
  // Muster-Support-Zugriff: die Steuerberatungskanzlei hat Soll-Ist-IQ für einen Mandanten befristet freigegeben (läuft ab Einrichtung 7 Tage)
  function musterSupport() {
    const d = new Date(), am = new Date(d.getTime() - 864e5);
    return [{ id: 's1', kanzlei: 'kstb', mandant: 'sb', ben: 'u2', grund: 'Einrichtung der Kontozuordnung prüfen', bis: new Date(d.getTime() + 6 * 864e5).toISOString(), von: 'Michael Hagedorn',
      am: am.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + am.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), ende: null }];
  }
  let U; try { U = JSON.parse(localStorage.getItem('delta-benutzer-v3')) || STANDARD(); } catch (e) { U = STANDARD(); }
  // Neue Funktion Obligo (03.12.2026): gespeicherte Rollen übernehmen das Recht von „Budgets und Freigaben“
  Object.values(U.rollen).forEach((r) => { if (r.rechte && r.rechte.obligo == null) r.rechte.obligo = r.fest ? 2 : r.rechte.budgets === 2 && r.name === 'Fertigungsleitung' ? 1 : r.rechte.budgets || 0; });
  // Neue Funktionen Risiko und Frühwarnung (05.12.2026): gespeicherte Rollen erhalten die Rechte der Standardrolle, eigene Rollen keinen Zugriff
  (() => { const st = STANDARD(); Object.entries(U.rollen).forEach(([k, r]) => { if (!r.rechte) return; FUNKTIONEN.filter(([rt]) => ROUTE_MOD[rt] === 'risk').forEach(([rt]) => { if (r.rechte[rt] == null) r.rechte[rt] = st.rollen[k] ? st.rollen[k].rechte[rt] : r.fest ? 2 : 0; }); });
    if (!U.migMg) { const l = U.benutzer.find((b) => b.id === 'u2'); if (l && !l.mandanten.includes('mg') && !l.mandanten.includes('*')) l.mandanten.push('mg'); U.migMg = true; }
    // Mustermandanten der Branchenpakete (05.12.2026): Beraterin erhält Zugriff
    if (!U.migPk) { const l = U.benutzer.find((b) => b.id === 'u2'); if (l && !l.mandanten.includes('*')) ['mp', 'mh', 'me', 'mw'].forEach((m) => { if (!l.mandanten.includes(m)) l.mandanten.push(m); }); U.migPk = true; }
    // Budgets je Branchenpaket (06.12.2026): Rolle Bereichsleitung und Musterbenutzer der Paket-Mandanten (Geschäftsführung, Bereichsleitungen)
    if (!U.migBud) { if (!U.rollen.bereich) U.rollen.bereich = st.rollen.bereich; st.benutzer.filter((b) => +b.id.slice(1) >= 8 && b.id !== 'u19').forEach((b) => { if (!U.benutzer.some((x) => x.id === b.id)) U.benutzer.push(b); }); U.migBud = true; }
    // Mustermandanten für Präsentationen (06.12.2026): Rolle Präsentation und ihr Musterbenutzer
    if (!U.migPraes) { if (!U.rollen.praes) U.rollen.praes = st.rollen.praes; if (!U.benutzer.some((x) => x.id === 'u19')) U.benutzer.push(st.benutzer.find((b) => b.id === 'u19')); U.migPraes = true; }
    // Kanzlei-Ebene (08.12.2026): Musterbenutzer der Muster-Kanzleien, Beschreibung der Rollen, Support-Zugriffe
    if (!U.migKanzlei) { st.benutzer.filter((b) => b.kanzlei).forEach((b) => { if (!U.benutzer.some((x) => x.id === b.id)) U.benutzer.push(b); });
      ['admin', 'berater'].forEach((k) => { if (U.rollen[k] && /^Soll-Ist-IQ · /.test(U.rollen[k].beschr)) U.rollen[k].beschr = st.rollen[k].beschr; });
      U.kanzleien = U.kanzleien || []; U.support = U.support || st.support; U.migKanzlei = true; } })();
  const speichern = () => { try { localStorage.setItem('delta-benutzer-v3', JSON.stringify(U)); } catch (e) {} };
  const jetzt = () => { const d = new Date(); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
  const ich = () => U.benutzer.find((b) => b.id === U.aktiv) || U.benutzer[0];
  const protokoll = (txt) => { U.log.unshift([jetzt(), ich().name, txt, (ich().kanzlei) || 'sii']); speichern(); };
  const istAdmin = (b) => (b || ich()).rolle === 'admin';   // Betreiber-Administrator (Soll-Ist-IQ)
  // ---------- Kanzleien (08.12.2026) ----------
  // Jeder Mandant und jeder Benutzer gehört zu einer Kanzlei. Der Kanzlei-Administrator (kadmin) verwaltet Mandanten und Benutzer
  // seiner Kanzlei und hat dort alle Rechte; der Betreiber-Administrator ist es in der Kanzlei des Betreibers. Mandanten anderer
  // Kanzleien sieht der Betreiber nur als Gast, mit befristetem Support-Zugriff (nur lesen) oder, im Prototyp, als Mustermandanten.
  const BETREIBER = 'sii';
  const KZL = () => D.KANZLEIEN.concat(U.kanzleien || []);   // im Prototyp angelegte Kanzleien liegen im Browser
  const kanzleiObj = (k) => KZL().find((x) => x.id === k) || KZL()[0];
  const kanzleiVon = (m) => (D.MANDANTEN.find((x) => x.id === m) || {}).kanzlei || BETREIBER;
  const benKanzlei = (b) => ((b || ich()).kanzlei) || BETREIBER;
  const istKadmin = (b) => istAdmin(b) || !!(b || ich()).kadmin;
  const kadminFuer = (b, m) => istKadmin(b) && benKanzlei(b) === kanzleiVon(m || S.mandant);
  const adminHier = (m) => istAdmin() || kadminFuer(ich(), m);   // Verwaltungsrechte im Mandanten (Betreiber auch auf Mustermandanten)
  const isoJetzt = () => new Date().toISOString();
  const supportFuer = (b, m) => (U.support || []).some((x) => x.ben === b.id && !x.ende && x.bis > isoJetzt() && x.kanzlei === kanzleiVon(m) && (!x.mandant || x.mandant === m));
  const mandantZugeordnet = (b, m) => b.mandanten.includes(m) || ((b.mandanten.includes('*') || b.kadmin) && benKanzlei(b) === kanzleiVon(m));
  // Mustermandanten: Administrator und Präsentation sehen sie immer, andere mit dem Recht „Mustermandanten“ (je Benutzer)
  const istMuster = (id) => !!(D.MANDANTEN.find((x) => x.id === id) || {}).muster;
  const istPraes = (b) => (b || ich()).rolle === 'praes';
  const siehtMuster = (b) => istAdmin(b) || istPraes(b) || !!b.muster;
  const rollenRecht = (b, r) => ((U.rollen[b.rolle] || {}).rechte || {})[r] || 0;
  const abwRecht = (b, r, m) => (istAdmin(b) || kadminFuer(b, m) ? null : (((U.zugriff || {})[m || S.mandant] || {})[b.id] || {})[r]);
  // Regelwerk: nur Betreiber-Administrator und Berater des Betreibers; Kanzleien: Betreiber und Kanzlei-Administratoren
  const rechtFuer = (b, r, m) => { if (NUR_INTERN[r]) return NUR_INTERN[r].includes(b.rolle) && benKanzlei(b) === BETREIBER ? 2 : 0;
    if (r === 'kanzleien') return istKadmin(b) ? 2 : 0;
    if (r === 'mandanten' || !FNAME[r]) return 2;
    const mm = m || S.mandant;
    if (istPraes(b) && istMuster(mm) && ROUTE_MOD[r] !== 'admin') return 2;   // Präsentation: auf Mustermandanten alles außer Benutzerverwaltung
    if (kadminFuer(b, mm)) return 2;                                         // Kanzlei-Administrator: alle Rechte in seiner Kanzlei
    if (!mandantZugeordnet(b, mm) && !(istMuster(mm) && siehtMuster(b)) && supportFuer(b, mm)) return r === 'befunde' || ROUTE_MOD[r] === 'admin' ? 0 : 1;   // Support: nur lesen
    const ab = abwRecht(b, r, m); return ab != null ? ab : rollenRecht(b, r); };
  const permR = (r) => rechtFuer(ich(), r);
  const abwFlag = (b, f, m) => (istAdmin(b) || kadminFuer(b, m) ? null : (((U.zflags || {})[m || S.mandant] || {})[b.id] || {})[f]);
  const flagFuer = (b, f, m) => { const mm = m || S.mandant; if (istPraes(b) && istMuster(mm)) return true; if (kadminFuer(b, mm)) return true;
    if (!mandantZugeordnet(b, mm) && !(istMuster(mm) && siehtMuster(b)) && supportFuer(b, mm)) return false;
    const ab = abwFlag(b, f, m); return ab != null ? ab : !!((U.rollen[b.rolle] || {}).flags || {})[f]; };
  const flag = (f) => flagFuer(ich(), f);
  const mandantSichtbar = (b, x) => mandantZugeordnet(b, x.id) || (x.muster && siehtMuster(b)) || supportFuer(b, x.id);
  const meineMandanten = () => D.MANDANTEN.filter((m) => mandantSichtbar(ich(), m));
  const RECHT = '<div class="hint"><strong>Keine Berechtigung für Einzelbuchungen.</strong> Ihre Rolle „' + '%R%' + '“ zeigt Summen und Kontosalden, aber keine einzelnen Buchungen oder Bankumsätze. Freigabe über Benutzer und Rollen.</div>';
  const sperre = () => (flag('buch') ? SPERRE : RECHT.replace('%R%', U.rollen[ich().rolle].name));
  const buchOk = () => md().buchungen && flag('buch');

  // Menü wie in ZIFF3RN (02.01.2027, Wunsch von Patrick): Leiste oben, links der Knopf mit den drei Strichen.
  // Das Menü legt sich über den Inhalt und schließt nach der Auswahl; angeheftet bleibt es links stehen (ab 1100 px Breite).
  function side(route) {
    return '<nav class="side" id="hauptmenue" aria-label="Hauptnavigation">' +
      NAV.map(([g, it]) => { const items = it.filter(([r]) => permR(r) >= 1); return items.length ? (g ? '<div class="grp">' + g + '</div>' : '') + items.map(([r, l, i, neu]) => '<a class="nav' + (route === r ? ' on' : '') + '" href="#/' + r + '">' + ico(i) + '<span class="lbl">' + l + '</span>' + (neu ? '<span class="neu">DELTA</span>' : '') + '</a>').join('') : ''; }).join('') +
      '<button class="pin-knopf keep" data-act="menuepin" aria-pressed="' + !!S.menuePin + '">' + (S.menuePin ? 'Menü lösen' : 'Menü anheften') + '</button>' +
      '<div class="foot">Soll-Ist-IQ · Delta Prototyp<br>Alle Werte sind Musterdaten.</div></nav>';
  }
  // Waagerechte Menüleiste wie in ZIFF3RN (02.01.2027, Wunsch von Patrick): die Bereiche des Menüs als Reiter,
  // ihre Ansichten klappen darunter auf; Bereiche mit nur einer Ansicht sind ein direkter Link. Rechts die Mandantenauswahl.
  const bereichName = (g) => g.charAt(0) + g.slice(1).toLowerCase();
  function reiter(route) {
    const pfeil = '<svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';
    const tabs = NAV.map(([g, it], gi) => {
      const items = it.filter(([r]) => permR(r) >= 1); if (!items.length) return '';
      const on = items.some(([r]) => r === route);
      if (!g) return items.map(([r, l]) => '<a class="rt' + (r === route ? ' on' : '') + '" href="#/' + r + '"' + (r === route ? ' aria-current="page"' : '') + '>' + (r === 'mandanten' ? 'Start' : l) + '</a>').join('');
      if (items.length === 1) { const [r, l] = items[0]; return '<a class="rt' + (on ? ' on' : '') + '" href="#/' + r + '"' + (on ? ' aria-current="page"' : '') + ' title="' + l + '">' + bereichName(g) + '</a>'; }
      const auf = S.reiterAuf === gi;
      return '<div class="rb"><button class="rt keep' + (on ? ' on' : '') + '" data-act="reiter" data-i="' + gi + '" aria-expanded="' + auf + '" aria-haspopup="true">' + bereichName(g) + pfeil + '</button>' +
        (auf ? '<div class="rm" role="menu">' + items.map(([r, l, ic]) => '<a role="menuitem" href="#/' + r + '"' + (r === route ? ' class="on" aria-current="page"' : '') + '>' + ico(ic) + '<span>' + l + '</span></a>').join('') + '</div>' : '') + '</div>';
    }).join('');
    return '<nav class="reiter" aria-label="Bereiche"><div class="reiter-l">' + tabs + '</div><div class="reiter-r">' + mandantWahl() + '</div></nav>';
  }
  function leiste() {
    const offen = !!(S.menueAuf || S.menuePin), t = offen ? 'Menü schließen' : 'Menü öffnen';
    return '<header class="leiste"><button class="menue-knopf keep" data-act="menue" aria-controls="hauptmenue" aria-expanded="' + offen + '" aria-label="' + t + '"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14"/></svg></button>' +
      '<a class="logo" href="#/mandanten"><img src="assets/delta-logo-negativ.png" alt="Delta"></a><div class="leiste-r">' + kontoKopf() + '</div></header>';
  }
  // Mandantenauswahl: bei mehreren Kanzleien nach Kanzlei gruppiert
  function mandantWahl() {
    const ms = meineMandanten(), ks = [...new Set(ms.map((x) => x.kanzlei || BETREIBER))];
    const opt = (x) => '<option value="' + x.id + '"' + (x.id === S.mandant ? ' selected' : '') + '>' + esc(x.name) + '</option>';
    if (ks.length < 2) return select('mandant', ms.map((x) => [x.id, esc(x.name)]), S.mandant, 'Mandant');
    return '<select class="sel" data-chg="mandant" aria-label="Mandant">' + ks.map((k) => '<optgroup label="' + esc(kanzleiObj(k).name) + '">' + ms.filter((x) => (x.kanzlei || BETREIBER) === k).map(opt).join('') + '</optgroup>').join('') + '</select>';
  }
  function top(title, crumb, right) {
    const m = md();
    return '<header class="top"><div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><h1>' + title + '</h1><span class="crumb">' + (crumb || '') + '</span></div><div class="right">' + (right || '') +
      (!mandantZugeordnet(ich(), m.id) && !(m.muster && siehtMuster(ich())) && supportFuer(ich(), m.id) ? '<span class="badge wn" title="Befristeter Support-Zugriff, von der Kanzlei erteilt: nur lesen, ohne Befunde, Gehälter und Einzelbuchungen">Support · nur lesen</span>' : '') + (m.muster ? '<span class="badge gy" title="Mustermandant für Präsentationen: erzeugte Daten, nie in der Datenbank">Muster</span>' : '') + '<span class="badge ' + (m.buchungen ? 'gr' : 'gb') + '" title="Datenstand">' + (m.buchungen ? 'SuSa + Einzelbuchungen' : 'nur SuSa') + '</span><span class="badge wkz" title="Alle Beträge dieses Mandanten in ' + (WKZ[wkz()] || [, wkz()])[1] + ' (' + wkz() + '). Tabellen zeigen sie ohne Währungszeichen.">Währung ' + wkz() + '</span>' + (S.ro ? '<span class="badge gy">nur lesen</span>' : '') +
      '</div></header>';
  }

  // ---------- Schublade ----------
  function drawer(title, sub, body, breit) {
    if (HK.kto && HK.stapel.length) body = '<button class="mini keep hk-zurueck" data-act="hkback">← zurück</button>' + body;
    document.getElementById('drawer').classList.toggle('breit', !!breit);
    document.getElementById('drawer').innerHTML = '<div class="dh"><div><h2 style="margin:0;font-size:15px;color:var(--titel)">' + title + '</h2><div class="sub" style="margin-top:3px">' + (sub || '') + '</div></div><button class="x" data-act="close" aria-label="Schließen">×</button></div><div class="db">' + body + '</div>';
    document.getElementById('drawer').classList.add('on'); document.getElementById('drawer-bg').classList.add('on');
    const dr = document.getElementById('drawer'); tipsAus(dr); ohneWaehrung(dr.querySelector('.db')); tabellenAusbauen(dr.querySelector('.db'), 'drawer:' + title);
  }
  function closeDrawer() { if (typeof HK !== 'undefined') { HK.stapel = []; HK.kto = false; } document.getElementById('drawer').classList.remove('on'); document.getElementById('drawer-bg').classList.remove('on'); }
  const SPERRE = '<div class="hint"><strong>Einzelumsätze nicht verfügbar.</strong> Für diesen Mandanten sind nur Summen- und Saldenlisten importiert. Daraus ergeben sich Monatswerte je Konto, aber nicht die einzelnen Buchungen oder Zahlungen.<br><br>Die Aufschlüsselung erscheint, sobald Einzelbuchungen (DATEV-Buchungsstapel, Agenda-Buchungsjournal) oder Kontoumsätze (CAMT.053, MT940) importiert sind. <a href="#/daten">Zu Daten und Import</a></div>';

  function buchungenDrawer(nr, mi) {
    const d = data(), k = d.konten[nr], mo = M[mi];
    const wert = k.ist[mi];
    if (!buchOk()) return drawer('Konto ' + nr + ' · ' + esc(k.name), mo.lang + ' · Saldo ' + eur2(wert || 0), sperre());
    const b = k.buchungen[mo.key] || [];
    const s = sum(b.map((x) => x.betrag));
    drawer('Konto ' + nr + ' · ' + esc(k.name), mo.lang + ' · ' + b.length + ' Buchungen · Quelle Buchungsjournal',
      '<table class="t"><thead><tr><th class="l">Datum</th><th class="l">Beleg</th><th class="l">Buchungstext</th><th class="l">Gegenkonto</th><th>Betrag</th></tr></thead><tbody>' +
      b.map((x) => '<tr><td class="l">' + x.datum + '</td><td class="l">' + x.beleg + '</td><td class="l">' + esc(x.text) + '</td><td class="l">' + x.gegen + '</td><td>' + eur2(x.betrag) + '</td></tr>').join('') +
      '<tr class="s"><td class="l" colspan="4">Summe = Monatsverkehr laut SuSa</td><td>' + eur2(s) + '</td></tr></tbody></table><p class="small" style="margin-top:10px">' + (Math.abs(s - wert) < 0.01 ? '✓ Summe stimmt mit dem Kontowert überein.' : 'Abweichung zur SuSa: ' + eur2(s - wert)) + '</p>');
  }

  // ---------- Liquidität: Hilfen ----------
  const blattUnter = (id) => D.BLAETTER.filter((b) => b.id === id || b.gruppe === id || b.typ === id);
  const findNode = (id) => { let f = null; D.KATEGORIEN.forEach((t) => { if (t.id === id) f = t; t.kinder.forEach((g) => { if (g.id === id) f = g; g.kinder.forEach((b) => { if (b.id === id) f = b; }); }); }); return f; };
  const liqWert = (id, i, sz) => { const L = data().liq[sz || S.szen]; return sum(blattUnter(id).map((b) => L.werte[b.id][i])); };
  const KAT_NAME = Object.fromEntries(D.BLAETTER.map((b) => [b.id, b.name]));

  function liqDrawer(id, i) {
    const d = data(), node = findNode(id), mo = M[i], blatt = blattUnter(id).map((b) => b.id);
    const wert = liqWert(id, i);
    const ist = i <= iBank;
    const titel = esc(node.name) + ' · ' + mo.lang;
    if (!buchOk()) return drawer(titel, (ist ? 'Ist' : 'Prognose') + ' · ' + eur(wert), sperre());
    if (ist) {
      const tx = blatt.flatMap((b) => d.bank[b][mo.key] || []).sort((a, b) => a.iso.localeCompare(b.iso));
      const s = sum(tx.map((t) => Math.abs(t.betrag)));
      return drawer(titel, 'Ist · ' + tx.length + ' Bankumsätze · Summe ' + eur2(s),
        '<table class="t"><thead><tr><th class="l">Datum</th><th class="l">Bezeichnung</th>' + (blatt.length > 1 ? '<th class="l">Kategorie</th>' : '') + '<th class="l">Konto</th><th>Betrag</th></tr></thead><tbody>' +
        tx.map((t) => '<tr><td class="l">' + t.datum + '</td><td class="l">' + esc(t.text) + (t.unkat ? ' <span class="badge gb">nicht kategorisiert</span>' : '') + '</td>' + (blatt.length > 1 ? '<td class="l">' + KAT_NAME[t.kat] + '</td>' : '') + '<td class="l">' + (t.konto === 'spk' ? 'Sparkasse' : 'Volksbank') + '</td><td class="' + (t.betrag < 0 ? 'neg' : 'pos') + '">' + eur2(t.betrag) + '</td></tr>').join('') +
        '<tr class="s"><td class="l" colspan="' + (blatt.length > 1 ? 4 : 3) + '">Summe = Wert in der Liquiditätsplanung</td><td>' + eur2(s) + '</td></tr></tbody></table>');
    }
    // Prognose: erwartete Einzelposten + Wiederholungen + Planrest
    const posten = d.erwartet.filter((e) => blatt.includes(e.kat) && e.faellig.slice(0, 7) === mo.key).map((e) => ({ datum: e.faellig.split('-').reverse().join('.'), text: e.text, quelle: e.quelle, betrag: Math.abs(e.betrag), sicher: e.sicher }));
    if (mo.key !== D.BANK_ENDE) d.wiederholungen.filter((w) => blatt.includes(w.kat) && (w.rhythmus === 'monatlich' || [2, 5, 8, 11].includes(mo.m))).forEach((w) => posten.push({ datum: String(w.tag).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, text: w.name, quelle: 'Wiederholung ' + w.rhythmus, betrag: Math.abs(liqWert(w.kat, i)), sicher: true }));
    const bekannt = sum(posten.map((p) => p.betrag));
    const rest = wert - bekannt;
    // Einzahlungen von Kunden und Auszahlungen an Lieferanten folgen dem Teilplan Working Capital der Grundlage
    const wcK = d.wc && d.wc.fc[i] ? blatt.filter((b) => (b === 'kunden' && isFinite(d.wc.fc[i].kunden)) || (b === 'lieferanten' && isFinite(d.wc.fc[i].lief))) : [];
    const restHerk = wcK.length && wcK.length === blatt.length ? 'Teilplan Working Capital' : 'aus Planung / Szenario';
    const wcLinks = wcK.length ? '<p class="small" style="margin-top:6px">' + wcK.map((b) => '<span class="click" ' + attr({ act: 'wcw', k: b === 'kunden' ? 'kunden' : 'lief', i }) + '>' + (b === 'kunden' ? 'Einzahlungen von Kunden' : 'Auszahlungen an Lieferanten') + ' ' + mo.kurz + ' laut Teilplan Working Capital: Herleitung</span>').join(' · ') + (S.szen !== 'haupt' ? ' (Hauptszenario; das Szenario verändert den Wert mit seinem Faktor)' : '') + '</p>' : '';
    drawer(titel, 'Prognose · ' + S.szen.replace('haupt', 'Hauptszenario').replace('opt', 'Optimistisch').replace('pess', 'Pessimistisch') + ' · ' + eur(wert),
      '<table class="t"><thead><tr><th class="l">Fällig</th><th class="l">Bezeichnung</th><th class="l">Herkunft</th><th class="l">Sicherheit</th><th>Betrag</th></tr></thead><tbody>' +
      posten.sort((a, b) => a.datum.split('.').reverse().join('').localeCompare(b.datum.split('.').reverse().join(''))).map((p) => '<tr><td class="l">' + p.datum + '</td><td class="l">' + esc(p.text) + '</td><td class="l small">' + p.quelle + '</td><td class="l">' + (p.sicher ? '<span class="badge gr">sicher</span>' : '<span class="badge gb">unsicher</span>') + '</td><td>' + eur2(p.betrag) + '</td></tr>').join('') +
      '<tr><td class="l">' + mo.kurz + '</td><td class="l">Planwert ohne Einzelposten</td><td class="l small">' + restHerk + '</td><td class="l"><span class="badge gy">geplant</span></td><td>' + eur2(rest) + '</td></tr>' +
      '<tr class="s"><td class="l" colspan="4">Summe = Prognosewert</td><td>' + eur2(wert) + '</td></tr></tbody></table><p class="small" style="margin-top:10px">Einzelposten stammen aus offenen Posten (Debitoren, Kreditoren) und angelegten Wiederholungen. Der Rest ist der Planwert des Szenarios.</p>' + wcLinks);
  }

  // ---------- SVG-Diagramm ----------
  function liqChart(range, sz) {
    S.lastChart = [range, sz];
    const d = data(), L = d.liq[sz], W = Math.max(600, S.chartW || 1000), H = 300, pl = 70, pr = 12, pt = 30, pb = 30, FS = 12;
    const ein = range.map((i) => liqWert('ein', i, sz)), aus = range.map((i) => liqWert('aus', i, sz)), best = range.map((i) => L.ende[i]);
    const kk = -md().kkLinie;
    const maxV = Math.max(...ein, ...aus, ...best) * 1.12, minV = Math.min(0, kk * 1.1, ...best);
    const y = (v) => pt + (maxV - v) / (maxV - minV) * (H - pt - pb);
    const cw = (W - pl - pr) / range.length, bw = Math.min(30, cw * 0.34), mitBalken = bw >= 15;
    const T = (x, yy, txt, o) => '<text x="' + x + '" y="' + yy + '" font-size="' + FS + '" text-anchor="' + ((o && o.a) || 'middle') + '" fill="' + ((o && o.c) || '#566073') + '"' + (o && o.b ? ' font-weight="600"' : '') + ' style="pointer-events:none">' + txt + '</text>';
    const tk = (v) => te(v);
    let labs = '';
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Ein- und Auszahlungen sowie Liquiditätsbestand je Monat" style="display:block;font-family:inherit"><defs><pattern id="hat" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#C7CFDD"/><line x1="0" y1="0" x2="0" y2="5" stroke="#8FA0BF" stroke-width="2"/></pattern><pattern id="hat2" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#EADFD3"/><line x1="0" y1="0" x2="0" y2="5" stroke="#C9A889" stroke-width="2"/></pattern></defs>';
    // Markierung des laufenden Monats zuerst zeichnen, damit Raster, Nulllinie und Kontokorrentlinie darüber liegen
    range.forEach((i, j) => { if (i === iBank) s += '<rect x="' + (pl + j * cw) + '" y="' + pt + '" width="' + cw + '" height="' + (H - pt - pb) + '" fill="#EEF1F7"/>'; });
    const roh = (maxV - minV) / 5, p10 = Math.pow(10, Math.floor(Math.log10(roh))), step = [1, 2, 2.5, 5, 10].map((f) => f * p10).find((st) => st >= roh);
    for (let v = Math.ceil(minV / step) * step; v <= maxV; v += step) { s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#EEF0F3"/>' + T(pl - 8, y(v) + 4, tk(v), { a: 'end' }); }
    s += T(pl - 8, pt - 14, TW(), { a: 'end' });
    s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="#B9C0CC"/>';
    s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(kk) + '" y2="' + y(kk) + '" stroke="#B3211A" stroke-dasharray="5 4"/>' + T(W - pr, y(kk) - 6, 'Kontokorrentlinie −' + te(-kk) + ' ' + TW(), { a: 'end', c: '#B3211A' });
    range.forEach((i, j) => {
      const x = pl + j * cw + cw / 2, ist = i <= iBank;
      const xe = x - bw - 1, xa = x + 1, ye = y(ein[j]), ya = y(aus[j]);
      const lab = (cx, cy, txt, farbe, k) => { const w = txt.length * 7.4 + 12; return '<g class="hv" data-lab="' + k + '" style="pointer-events:none"><rect x="' + (cx - w / 2) + '" y="' + (cy - 22) + '" width="' + w + '" height="19" rx="4" fill="#fff" stroke="' + farbe + '" stroke-width="1"/>' + T(cx, cy - 8, txt, { c: farbe, b: 1 }) + '</g>'; };
      labs += lab(xe + bw / 2, ye, 'Ein ' + tk(ein[j]), '#17253F', 'e' + j);
      s += '<g class="hvg" data-hv="e' + j + '"><rect x="' + xe + '" y="' + ye + '" width="' + bw + '" height="' + (y(0) - ye) + '" fill="' + (ist ? '#17253F' : 'url(#hat)') + '" rx="2" data-act="liqcell" data-id="ein" data-i="' + i + '" style="cursor:pointer" aria-label="Einzahlungen ' + M[i].kurz + ' ' + eur(ein[j]) + '"/></g>';
      labs += lab(xa + bw / 2, ya, 'Aus ' + tk(aus[j]), '#795B42', 'a' + j);
      s += '<g class="hvg" data-hv="a' + j + '"><rect x="' + xa + '" y="' + ya + '" width="' + bw + '" height="' + (y(0) - ya) + '" fill="' + (ist ? '#795B42' : 'url(#hat2)') + '" rx="2" data-act="liqcell" data-id="aus" data-i="' + i + '" style="cursor:pointer" aria-label="Auszahlungen ' + M[i].kurz + ' ' + eur(aus[j]) + '"/></g>';
      if (cw >= 56 || j % 2 === 0 || i === iBank) s += T(x, H - 9, M[i].kurz, { c: i === iBank ? '#17253F' : '#566073', b: i === iBank });
    });
    s += '<polyline fill="none" stroke="#176350" stroke-width="2" points="' + range.map((i, j) => (pl + j * cw + cw / 2) + ',' + y(best[j])).join(' ') + '" style="pointer-events:none"/>';
    range.forEach((i, j) => {
      const x = pl + j * cw + cw / 2, c = best[j] < 0 ? '#B3211A' : '#176350', txt = 'Bestand ' + tk(best[j]), w = txt.length * 7.4 + 12;
      s += '<g class="hvg" data-hv="b' + j + '"><circle cx="' + x + '" cy="' + y(best[j]) + '" r="10" fill="transparent" data-act="bestand" data-i="' + i + '" style="cursor:pointer" aria-label="Bestand Ende ' + M[i].kurz + ' ' + eur(best[j]) + '"/><circle class="pk" cx="' + x + '" cy="' + y(best[j]) + '" r="4" fill="' + c + '" style="pointer-events:none"/></g>';
      labs += '<g class="hv" data-lab="b' + j + '" style="pointer-events:none"><rect x="' + (x - w / 2) + '" y="' + (y(best[j]) - 32) + '" width="' + w + '" height="19" rx="4" fill="' + c + '"/>' + T(x, y(best[j]) - 18, txt, { c: '#fff', b: 1 }) + '</g>';
    });
    return s + labs + '</svg><div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:6px;font-size:12px;color:var(--mut)"><span><span class="dot" style="background:#17253F"></span> Einzahlungen</span><span><span class="dot" style="background:#795B42"></span> Auszahlungen</span><span>schraffiert = Prognose</span><span><span class="dot" style="background:#176350"></span> Liquiditätsbestand Monatsende</span><span>Mit der Maus auf Balken oder Punkt zeigt den Wert in ' + TW() + ' · Klick zeigt die Herkunft</span></div>';
  }
  function bestandDrawer(i) {
    const L = data().liq[S.szen], ist = i <= iBank;
    const zeile = (node, depth) => { let h = '<tr class="' + (depth ? '' : 's') + '"><td class="l" style="padding-left:' + (8 + depth * 18) + 'px">' + (depth ? '' : node.id === 'ein' ? '+ ' : '− ') + node.name + '</td><td class="click" data-act="liqcell" data-id="' + node.id + '" data-i="' + i + '" title="' + (ist ? 'Bankumsätze' : 'Erwartete Zahlungen') + ' anzeigen">' + eur(liqWert(node.id, i)) + '</td></tr>'; (node.kinder || []).forEach((c) => { if (depth < 1 || Math.abs(liqWert(c.id, i)) > 0.5) h += zeile(c, depth + 1); }); return h; };
    drawer('Liquiditätsbestand Ende ' + M[i].lang, (ist ? 'Ist aus Bankumsätzen' : 'Prognose · ' + L.name) + ' · ' + eur(L.ende[i]),
      '<table class="t"><tbody><tr class="k"><td class="l">Bestand Monatsanfang</td><td>' + eur(L.anfang[i]) + '</td></tr>' + D.KATEGORIEN.map((t) => zeile(t, 0)).join('') + '<tr class="k"><td class="l">= Bestand Monatsende</td><td>' + eur(L.ende[i]) + '</td></tr></tbody></table><p class="small" style="margin-top:10px">Klick auf einen Betrag zeigt ' + (ist ? 'die einzelnen Bankumsätze.' : 'die erwarteten Zahlungen und den Planrest.') + '</p>');
  }
  function fitChart() {
    const box = document.querySelector('.liqchart'); if (!box || !S.lastChart) return;
    const w = Math.floor(box.clientWidth);
    if (w > 0 && Math.abs(w - (S.chartW || 0)) > 4) { S.chartW = w; box.innerHTML = liqChart(S.lastChart[0], S.lastChart[1]); }
  }
  document.addEventListener('mouseover', (e) => { const g = e.target.closest && e.target.closest('.liqchart [data-hv], .vchart [data-hv]'); document.querySelectorAll('.liqchart [data-lab].on, .vchart [data-lab].on').forEach((n) => n.classList.remove('on')); if (g) { const l = g.closest('.liqchart, .vchart').querySelector('[data-lab="' + g.dataset.hv + '"]'); if (l) l.classList.add('on'); } });
  window.addEventListener('resize', () => { clearTimeout(window.__fc); window.__fc = setTimeout(() => { fitChart(); fitVcharts(); }, 120); });

  // ---------- Ansichten ----------
  const V = {};

  V.mandanten = () => {
    const segOk = (m) => rechtFuer(ich(), 'risiko', m.id) >= 1 && rechtFuer(ich(), 'befunde', m.id) >= 1, segs = Object.fromEntries(meineMandanten().filter(segOk).map((m) => [m.id, fwFuer(m.id).seg]));
    const kachel = (m) => {
      const d = cache[m.id] || (cache[m.id] = D.baue(m, planUeber(m.id)));
      const umsI = sum(M.map((mo, i) => (mo.y === Y0 && i <= iIst ? d.zeileWert('ums', i, 'ist') : 0)));
      const umsP = sum(M.map((mo, i) => (mo.y === Y0 && i <= iIst ? d.zeileWert('ums', i, 'plan') : 0)));
      const min = Math.min(...M.map((mo, i) => (i > iBank && i <= iBank + 6 ? d.liq.haupt.ende[i] : Infinity)));
      return '<a class="tile" href="#/liquiditaet" data-act="mandant" data-v="' + m.id + '"><div style="display:flex;justify-content:space-between"><span style="width:38px;height:38px;border-radius:10px;background:#E8ECF4;color:var(--titel);font-weight:600;display:flex;align-items:center;justify-content:center">' + m.kurz + '</span><span style="display:flex;gap:6px;align-items:center">' + (segs[m.id] ? segChip(segs[m.id]) : '') + '<span class="badge">' + m.paket + '</span></span></div>' +
        '<div><div style="font-size:14px;font-weight:600;color:var(--titel)">' + m.name + '</div><div class="small">' + m.branche + '</div></div>' +
        '<div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:8px"><div class="stat"><span class="small">Liquidität heute</span><b>' + te(d.liq.haupt.ende[iBank]) + ' T' + (WKZ[m.wkz] || [m.wkz])[0] + '</b></div><div class="stat"><span class="small">Umsatz vs. Plan</span><b class="' + cls(umsI - umsP, true) + '">' + sg((umsI / umsP - 1) * 100, nf1.format) + ' %</b></div><div class="stat"><span class="small">Tiefpunkt 6 Mon.</span><b class="' + (min < 0 ? 'neg' : '') + '">' + te(min) + ' T' + (WKZ[m.wkz] || [m.wkz])[0] + '</b></div></div>' +
        '<div class="small" style="border-top:1px solid var(--line2);padding-top:8px;display:flex;justify-content:space-between"><span>SuSa ' + D.IST_ENDE.split('-').reverse().join('/') + '</span><span>' + (m.buchungen ? 'Bank und Buchungen bis ' + deIso(D.HEUTE, true) : 'keine Einzelbuchungen') + '</span></div></a>';
    };
    // Kanzleien (08.12.2026): je Kanzlei Frühwarnung des Mandantenbestands und Kacheln; neue Mandanten legt die Administration der Kanzlei an
    const ms = meineMandanten(), ks = [...new Set(ms.map((m) => m.kanzlei || BETREIBER))], neu = '<a class="tile" href="#/daten" style="border:1.5px dashed #C3C9D4;background:transparent;box-shadow:none;align-items:center;justify-content:center;color:var(--ink2)"><b>Neuen Mandanten anlegen</b><span class="small">Stammdaten, Branchenpaket, Datenquellen</span></a>';
    const block = (k, mit) => { const ls = ms.filter((m) => (m.kanzlei || BETREIBER) === k), K = kanzleiObj(k), adm = istAdmin() ? k === BETREIBER : kadminFuer(ich(), ls[0] && ls[0].id);
      return (mit ? '<div class="kzl-kopf"><h2>' + esc(K.name) + (K.muster ? ' <span class="badge gy">Muster</span>' : '') + '</h2><span class="small">' + esc(D.KANZLEI_ART[K.art] || '') + ' · ' + ls.length + (ls.length === 1 ? ' Mandant' : ' Mandanten') + (K.betreiber ? ' · Betreiber' : '') + '</span></div>' : '') +
        mandantenFruehwarnung(ls) + '<div class="grid-tiles">' + ls.map(kachel).join('') + (adm ? neu : '') + '</div>'; };
    const eigen = kanzleiObj(benKanzlei(ich()));
    const einzig = kanzleiObj(ks[0] || eigen.id);
    return { title: 'Mandanten', crumb: ks.length > 1 ? ks.length + ' Kanzleien · ' + ms.length + ' Mandanten' : einzig.betreiber ? 'Beraterzugang Soll-Ist-IQ' : esc(einzig.name),
      html: (ks.length > 1 ? ks.map((k) => block(k, true)).join('') : block(ks[0] || eigen.id, false)) +
      '<div class="card"><h2>So hängt Delta zusammen</h2><p class="sub" style="line-height:1.6;margin:8px 0 0">Liquidität (Bankumsätze und erwartete Zahlungen) · Controlling (SuSa → BWA, Bilanz, Kennzahlen) · Planung (Szenarien) · Betrieb (Mengen aus ERP/MES). Jeder Wert lässt sich bis auf Konto und, wenn importiert, bis zur einzelnen Buchung oder Zahlung aufklappen.</p></div>' };
  };

  V.liquiditaet = () => {
    const d = data(), L = d.liq[S.szen];
    const R = { std: [VM('2026-06'), VM('2027-05')], jahr: [JI(Y0, 1), JI(Y0, 12)], lang: [JI(Y0, 1), JI(Y0 + 1, 12)] }[S.liqRange];
    const range = []; for (let i = R[0]; i <= R[1]; i++) range.push(i);
    const heute = L.ende[iBank], kk = md().kkLinie;
    const fut = range.filter((i) => i > iBank); const minI = fut.reduce((a, i) => (L.ende[i] < L.ende[a] ? i : a), fut[0] || iBank);
    const unter = fut.find((i) => L.ende[i] < 0);
    const stat = '<div class="stats"><div class="card stat"><span class="small">Verfügbare Liquidität ' + deIso(D.HEUTE) + '</span><span class="v">' + eur(heute) + '</span><span class="small">2 Bankkonten</span></div>' +
      '<div class="card stat"><span class="small">Inkl. Kontokorrentlinie</span><span class="v">' + eur(heute + kk) + '</span><span class="small">Linie ' + eur(kk) + '</span></div>' +
      '<div class="card stat"><span class="small">Tiefster Stand im Zeitraum</span><span class="v ' + (L.ende[minI] < 0 ? 'neg' : '') + '">' + eur(L.ende[minI]) + '</span><span class="small">' + M[minI].lang + '</span></div>' +
      '<div class="card stat"><span class="small">Kontokorrent nötig ab</span><span class="v ' + (unter ? 'wn' : 'pos') + '">' + (unter ? M[unter].kurz : 'nicht nötig') + '</span><span class="small">' + (unter ? 'Bestand unter null' : 'im gewählten Zeitraum') + '</span></div></div>';
    const head = '<tr><th class="l" style="min-width:250px">Kategorie</th>' + range.map((i) => '<th class="' + (i === iBank ? 'cur' : '') + '">' + M[i].kurz + '<div style="font-weight:400;font-size:10px">' + (i <= iBank ? 'Ist' : 'Prognose') + '</div></th>').join('') + '</tr>';
    const cell = (id, i, extra) => { const v = liqWert(id, i); return '<td class="click ' + (i > iBank ? 'fc ' : '') + (i === iBank ? 'cur ' : '') + (extra || '') + '" data-act="liqcell" data-id="' + id + '" data-i="' + i + '" title="Klicken für Transaktionen">' + z0(v) + '</td>'; };
    let rows = '<tr class="k"><td class="l">Liquiditätsbestand Monatsanfang</td>' + range.map((i) => '<td class="' + (i === iBank ? 'cur' : '') + '">' + z0(L.anfang[i]) + '</td>').join('') + '</tr>';
    D.KATEGORIEN.forEach((t) => {
      rows += '<tr class="s"><td class="l">' + tog(S.liqOpen[t.id], 'liqtog" data-id="' + t.id) + t.name + '</td>' + range.map((i) => cell(t.id, i)).join('') + '</tr>';
      if (!S.liqOpen[t.id]) return;
      t.kinder.forEach((g) => {
        rows += '<tr><td class="l ind1">' + tog(S.liqOpen[g.id], 'liqtog" data-id="' + g.id) + g.name + '</td>' + range.map((i) => cell(g.id, i)).join('') + '</tr>';
        if (S.liqOpen[g.id]) g.kinder.forEach((b) => { rows += '<tr><td class="l ind3">' + b.name + '</td>' + range.map((i) => cell(b.id, i)).join('') + '</tr>'; });
      });
    });
    rows += '<tr><td class="l">Netto-Cashflow</td>' + range.map((i) => { const v = liqWert('ein', i) - liqWert('aus', i); return '<td class="' + (v < 0 ? 'neg ' : '') + (i === iBank ? 'cur' : '') + '">' + z0(v) + '</td>'; }).join('') + '</tr>';
    rows += '<tr class="k"><td class="l">Liquiditätsbestand Monatsende</td>' + range.map((i) => '<td class="' + (L.ende[i] < 0 ? 'neg ' : '') + (i === iBank ? 'cur' : '') + '">' + z0(L.ende[i]) + '</td>').join('') + '</tr>';
    rows += '<tr><td class="l">Freie Liquidität inkl. Kontokorrentlinie</td>' + range.map((i) => '<td class="' + (i === iBank ? 'cur' : '') + '">' + z0(L.ende[i] + kk) + '</td>').join('') + '</tr>';
    return {
      title: 'Liquiditätsplanung', crumb: 'Ist aus Bankumsätzen, Prognose aus offenen Posten, Wiederholungen und Planung',
      right: select('szen', [['haupt', 'Hauptszenario'], ['opt', 'Optimistisch'], ['pess', 'Pessimistisch']], S.szen, 'Szenario') + select('liqRange', [['std', M[VM('2026-06')].kurz + ' – ' + M[VM('2027-05')].kurz], ['jahr', 'Jan – Dez ' + Y0], ['lang', M[JI(Y0, 1)].kurz + ' – ' + M[JI(Y0 + 1, 12)].kurz]], S.liqRange, 'Zeitraum'),
      html: stat + '<div class="card"><div class="liqchart" style="overflow:hidden">' + liqChart(range, S.szen) + '</div></div><div class="card"><div class="hd"><h2>Kategorien je Monat in ' + WS() + '</h2><span class="small">Klick auf einen Wert zeigt die Transaktionen dahinter · ▸ klappt Unterkategorien auf</span></div><div class="tbox"><table class="t">' + head + rows + '</table></div></div>'
    };
  };

  // 13 Wochen ab dem Montag der Woche des Datenstands (geschrieben: Montag 30.11.2026): Tageswerte je Kategorie aus den Monatswerten des Szenarios
  function w13Calc(sz) {
    const d = data(), L = d.liq[sz || S.szen];
    const start = new Date(+WSTART.slice(0, 4), +WSTART.slice(5, 7) - 1, +WSTART.slice(8, 10));
    const wochen = []; for (let w = 0; w < 13; w++) { const a = new Date(start); a.setDate(a.getDate() + 7 * w); const e = new Date(a); e.setDate(e.getDate() + 6); wochen.push({ a, e }); }
    const kw = (dt) => { const t = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 86400000 + 1) / 7); };
    const tagWert = {}; // blatt -> Map datum->betrag
    D.BLAETTER.forEach((b) => {
      tagWert[b.id] = {};
      for (let i = iBank + 1; i <= iBank + 4; i++) {
        const mo = M[i], v = L.werte[b.id][i]; if (!v) continue;
        const tage = new Date(mo.y, mo.m + 1, 0).getDate();
        if (b.tag === 'spread') { const wt = []; for (let t = 1; t <= tage; t++) { const dt = new Date(mo.y, mo.m, t); if (dt.getDay() % 6) wt.push(dt); } wt.forEach((dt) => { const k = dt.toDateString(); tagWert[b.id][k] = (tagWert[b.id][k] || 0) + v / wt.length; }); }
        else { const dt = new Date(mo.y, mo.m, Math.min(b.tag, tage)); const k = dt.toDateString(); tagWert[b.id][k] = (tagWert[b.id][k] || 0) + v; }
      }
    });
    const wsum = (bid, w) => { let s = 0; for (let t = 0; t < 7; t++) { const dt = new Date(w.a); dt.setDate(dt.getDate() + t); s += tagWert[bid][dt.toDateString()] || 0; } return s; };
    const mind = mindLiq();
    let best = L.ende[iBank]; const anf = [], end = [];
    wochen.forEach((w) => { anf.push(best); best += sum(D.BLAETTER.map((b) => (b.typ === 'ein' ? 1 : -1) * wsum(b.id, w))); end.push(best); });
    return { wochen, tagWert, anf, end, wsum, kw, L, mind };
  }
  V.wochen = () => {
    const d = data(), { wochen, tagWert, anf, end, wsum, kw, L, mind } = w13Calc();
    const head = '<tr><th class="l">Woche</th>' + wochen.map((w) => '<th>KW ' + kw(w.a) + '<div style="font-weight:400;font-size:10px">' + w.a.getDate() + '.' + (w.a.getMonth() + 1) + '.–' + w.e.getDate() + '.' + (w.e.getMonth() + 1) + '.</div></th>').join('') + '</tr>';
    let rows = '<tr class="k"><td class="l">Anfangsbestand</td>' + anf.map((v, j) => '<td class="click" data-act="w13s" data-t="anf" data-j="' + j + '">' + z0(v) + '</td>').join('') + '</tr>';
    // Bekannte Auszahlungen je Woche: offene Posten (Kreditoren) und Obligo (Rechnungen, Bestellungen); Überfälliges zählt in die erste Woche
    const bekannt = buchOk() ? zahlungen().filter((e) => e.richtung === 'aus' && (e.quelle.startsWith('Offener') || e.quelle.startsWith('Obligo'))) : [];
    const bekWoche = (bid, j) => sum(bekannt.filter((e) => e.kat === bid && Math.max(1, oblWoche(e.faellig)) === j + 1).map((e) => -e.betrag));
    let bekUeber = false;
    ['ein', 'aus'].forEach((typ) => {
      rows += '<tr class="h"><td class="l" colspan="14">' + (typ === 'ein' ? 'Einzahlungen' : 'Auszahlungen') + '</td></tr>';
      D.BLAETTER.filter((b) => b.typ === typ).forEach((b) => { const vals = wochen.map((w) => wsum(b.id, w)); if (sum(vals) < 1) return; rows += '<tr><td class="l ind1">' + b.name + '</td>' + vals.map((v, j) => '<td' + (v ? ' class="click" data-act="w13" data-b="' + b.id + '" data-j="' + j + '"' : '') + '>' + (v ? z0(v) : '') + '</td>').join('') + '</tr>';
        if (typ !== 'aus') return;
        const bek = wochen.map((w, j) => bekWoche(b.id, j)); if (sum(bek) < 1) return;
        rows += '<tr><td class="l ind2 small">davon belegt durch Rechnungen und Bestellungen</td>' + bek.map((v, j) => { const mehr = v > vals[j] + 1; if (mehr) bekUeber = true; return '<td class="small' + (v ? ' click' : '') + (mehr ? ' wn' : '') + '"' + (v ? ' data-act="w13b" data-b="' + b.id + '" data-j="' + j + '"' : '') + ' title="Bekannt ' + eur(v) + ' · geplant ' + eur(vals[j]) + '">' + (v ? z0(v) : '') + '</td>'; }).join('') + '</tr>'; });
    });
    rows += '<tr class="k"><td class="l">Endbestand</td>' + end.map((v, j) => '<td class="click ' + (v < 0 ? 'neg' : v < mind ? 'wn' : '') + '" data-act="w13s" data-t="end" data-j="' + j + '">' + z0(v) + '</td>').join('') + '</tr>';
    W13 = { wochen, tagWert, anf, end, bekannt, wsum, bekWoche, kw, L, mind };
    rows += '<tr><td class="l">Freie Liquidität inkl. KK-Linie</td>' + end.map((v, j) => '<td class="click" data-act="w13s" data-t="frei" data-j="' + j + '">' + z0(v + md().kkLinie) + '</td>').join('') + '</tr>';
    const frei = end.map((v) => v + md().kkLinie), krit = mind == null ? [] : wochen.map((w, j) => [w, frei[j]]).filter(([, v]) => v <= mind), vsM = mind == null ? mindVorschlag() : null;
    return { title: '13-Wochen-Prognose', crumb: 'Woche für Woche aus Zahlungsterminen der Kategorien', right: select('szen', [['haupt', 'Hauptszenario'], ['opt', 'Optimistisch'], ['pess', 'Pessimistisch']], S.szen, 'Szenario'),
      html: '<div class="card"><div class="hd"><h2>Freie Liquidität inkl. Kontokorrentlinie gegen Mindestliquidität ' + (mind == null ? '<span class="wn">(nicht festgelegt)</span>' : eur(mind)) + '</h2>' + (mind == null ? '<span class="badge gb">Mindestliquidität nicht festgelegt</span>' : krit.length ? '<span class="badge rt">' + krit.length + ' Wochen bis zur Mindestliquidität</span>' : '<span class="badge gr">Mindestliquidität gehalten</span>') + '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(13,minmax(0,1fr));gap:6px;align-items:end;height:120px;border-bottom:1px solid var(--line)">' + frei.map((v, j) => { const mx = Math.max(...frei.map(Math.abs)); return '<div title="KW ' + kw(wochen[j].a) + ': ' + eur(v) + '" style="height:' + Math.max(3, Math.abs(v) / mx * 116) + 'px;border-radius:4px 4px 0 0;background:' + (v <= 0 ? '#B3211A' : mind == null ? '#8A94A6' : v <= mind ? '#D4A23A' : '#176350') + '"></div>'; }).join('') + '</div>' +
        (mind == null ? '<p class="small"><b class="wn">Für diesen Mandanten ist keine Mindestliquidität festgelegt.</b> Vorschlag aus der Planung: ' + eur(vsM.wert) + ' (Pflichtzahlungen um den Monatswechsel). Festlegen unter <a href="#/risiko">Frühwarnung</a> → Freie Liquidität in 13 Wochen.</p>' : '') +
        '<p class="small">Grün über der Mindestliquidität, gelb bis zur Mindestliquidität, rot bei null oder darunter. Zahlungstage: Löhne am 28., Sozialversicherung am 26., USt am 10., Miete am 3., Kunden und Lieferanten verteilt über die Arbeitstage.</p></div>' +
        '<div class="card"><div class="hd"><h2>Wochenwerte</h2><span class="small">Klick auf einen Wert zeigt, woraus er sich zusammensetzt</span></div><div class="tbox"><table class="t">' + head + rows + '</table></div>' +
        (bekannt.length ? '<p class="small">„davon belegt“ zeigt Auszahlungen, die durch offene Posten der Buchhaltung oder das <a href="#/obligo">Obligo</a> schon bekannt sind; Überfälliges steht in der ersten Woche. Die Wochenwerte selbst kommen weiter aus der Planung.' + (bekUeber ? ' <b class="wn">Gelb: In dieser Woche ist mehr bekannt als geplant, die Planung unterschätzt die Woche.</b>' : '') + '</p>' : '') + '</div>' };
  };

  V.budget = () => {
    const d = data(), L = d.liq.haupt;
    const months = []; for (let i = VM('2026-06'); i <= iBank; i++) months.push(i);
    const head = '<tr><th class="l">Kategorie</th>' + months.map((i) => '<th colspan="3" style="text-align:center">' + M[i].kurz + '</th>').join('') + '<th colspan="3" style="text-align:center">Summe</th></tr><tr><th></th>' + months.concat(['s']).map(() => '<th>Ist</th><th>Budget</th><th>%</th>').join('') + '</tr>';
    const bud = (id, i) => sum(blattUnter(id).map((b) => L.budget[b.id][i]));
    const ist = (id, i) => sum(blattUnter(id).map((b) => L.werte[b.id][i]));
    const line = (id, name, c, ind) => {
      let si = 0, sb = 0;
      const tds = months.map((i) => { const a = ist(id, i), b = bud(id, i); si += a; sb += b; const q = b ? a / b * 100 : 0; return '<td class="click" data-act="liqcell" data-id="' + id + '" data-i="' + i + '">' + te(a) + '</td><td class="small">' + te(b) + '</td><td class="' + (Math.abs(q - 100) > 5 ? 'wn' : 'small') + '">' + (b ? nf0.format(q) : '–') + '</td>'; }).join('');
      return '<tr class="' + (c || '') + '"><td class="l ' + (ind || '') + '">' + name + '</td>' + tds + '<td><b>' + te(si) + '</b></td><td>' + te(sb) + '</td><td class="' + (Math.abs(si / sb * 100 - 100) > 5 ? 'wn' : '') + '">' + (sb ? nf0.format(si / sb * 100) : '–') + '</td></tr>';
    };
    let rows = '';
    D.KATEGORIEN.forEach((t) => { rows += line(t.id, t.name, 's'); t.kinder.forEach((g) => g.kinder.forEach((b) => { rows += line(b.id, b.name, '', 'ind1'); })); });
    return { title: 'Budget-Ist-Vergleich', crumb: 'Zahlungen Ist gegen Budget aus dem Plan „' + esc(gTitel(BUDJAHR)) + '“ · in ' + TW(), html: '<div class="card"><div class="hd"><h2>' + spanne(VM('2026-06'), iBank) + '</h2><span class="small">% = Ist in Prozent vom Budget, gelb bei mehr als 5 % Abweichung · Klick auf Ist zeigt die Bankumsätze</span></div><div class="tbox"><table class="t">' + head + rows + '</table></div></div>' };
  };

  V.transaktionen = () => {
    const d = data();
    if (!buchOk()) return { title: 'Banktransaktionen', crumb: '', html: sperre() };
    let tx = d.transaktionen.filter((t) => (!S.txMonat || t.monat === S.txMonat) && (!S.txKat || t.kat === S.txKat) && (!S.txKonto || t.konto === S.txKonto) && (!S.txUnkat || t.unkat) && (!S.txQ || t.text.toLowerCase().includes(S.txQ.toLowerCase())));
    tx = tx.sort((a, b) => b.iso.localeCompare(a.iso));
    const unk = d.transaktionen.filter((t) => t.unkat).length;
    const regeln = [['Verwendungszweck enthält „Lohn“', 'Löhne und Gehälter', 312], ['Gegenpartei = Finanzamt Olpe, Text „USt“', 'Umsatzsteuer-Zahllast', 23], ['Gegenpartei enthält „AOK“, „Techniker“, „Barmer“', 'Sozialversicherung und Lohnsteuer', 69], ['Betrag > 0 und Text enthält „RE “', 'Kundenzahlungen', 1206], ['Gegenpartei = Grundstücksgesellschaft Kirchhundem', 'Miete', 23]];
    const liste = '<div class="card"><div class="hd" style="gap:8px">' + select('txMonat', [['', 'Alle Monate']].concat(M.filter((m, i) => i <= iBank && m.y >= Y0 - 1).reverse().map((m) => [m.key, m.lang])), S.txMonat, 'Monat') +
      select('txKat', [['', 'Alle Kategorien']].concat(D.BLAETTER.map((b) => [b.id, b.name])), S.txKat, 'Kategorie') + select('txKonto', [['', 'Alle Konten'], ['spk', 'Sparkasse Olpe'], ['vb', 'Volksbank Südwestfalen']], S.txKonto, 'Bankkonto') +
      '<input class="search" data-inp="txQ" placeholder="Bezeichnung suchen" value="' + esc(S.txQ) + '" aria-label="Suche">' + '<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" data-chk="txUnkat"' + (S.txUnkat ? ' checked' : '') + '> nur nicht kategorisiert (' + unk + ')</label></div>' +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Datum</th><th class="l">Bezeichnung</th><th class="l">Kategorie</th><th class="l">Bankkonto</th><th>Betrag</th></tr></thead><tbody>' +
      tx.slice(0, 250).map((t) => '<tr><td class="l">' + t.datum + '</td><td class="l">' + esc(t.text) + '</td><td class="l">' + (t.unkat ? '<span class="badge gb">Nicht kategorisiert</span> <button class="btn gh" style="height:24px;padding:0 8px" data-act="kat" data-id="' + t.id + '">Vorschlag: ' + t.vorschlag + '</button>' : KAT_NAME[t.kat]) + '</td><td class="l">' + (t.konto === 'spk' ? 'Sparkasse Olpe' : 'Volksbank') + '</td><td class="' + (t.betrag < 0 ? 'neg' : 'pos') + '">' + eur2(t.betrag) + '</td></tr>').join('') +
      '</tbody></table></div><p class="small">' + tx.length + ' Umsätze' + (tx.length > 250 ? ', die ersten 250 angezeigt' : '') + ' · Summe ' + eur2(sum(tx.map((t) => t.betrag))) + '</p></div>';
    const reg = '<div class="card"><div class="hd"><h2>Kategorisierungsregeln</h2><button class="btn">Regel anlegen</button></div><table class="t"><thead><tr><th class="l">Bedingung</th><th class="l">Kategorie</th><th>Treffer</th></tr></thead><tbody>' + regeln.map((r) => '<tr><td class="l">' + r[0] + '</td><td class="l">' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</tbody></table><p class="small">Neue Umsätze werden beim Import automatisch nach diesen Regeln kategorisiert. Was keine Regel trifft, landet in „Nicht kategorisiert“ und bekommt einen Vorschlag.</p></div>';
    const konten = '<div class="stats">' + d.bankkonten.map((k) => '<div class="card stat"><span class="small">' + k.name + '</span><span class="v">' + eur(d.liq.haupt.ende[iBank] * k.anteil) + '</span><span class="small">' + k.iban + ' · Abruf heute 06:12</span></div>').join('') + '</div>';
    return { title: 'Banktransaktionen', crumb: 'Kontoumsätze aus CAMT.053 bzw. Bankanbindung', right: pills('txTab', [['liste', 'Alle Transaktionen'], ['regeln', 'Kategorisierung']], S.txTab), html: konten + (S.txTab === 'liste' ? liste : reg) };
  };

  // Zahlungen der nächsten drei Monate: offene Posten, Wiederholungen und Restwerte aus der Liquiditätsplanung
  const WDH_PARTNER = { loehne: 'Lohnzahlung Mitarbeitende', sozial: 'Krankenkassen und Finanzamt (Lohnsteuer)', miete: 'Grundstücksgesellschaft Kirchhundem GbR', tilgung: 'Sparkasse Olpe und Volksbank (Darlehen)', ust: 'Finanzamt Olpe', ertragst: 'Finanzamt Olpe' };
  function zahlungen() {
    const d = data(), L = d.liq[S.szen || 'haupt'], out = [];
    const fenster = [VM('2026-12'), VM('2027-01'), VM('2027-02')];
    d.erwartet.forEach((e) => out.push(Object.assign({}, e, { richtung: e.betrag > 0 ? 'ein' : 'aus', partner: e.partner || e.text.split(' · ')[0], sicherheit: e.sicher ? 'sicher' : 'unsicher' })));
    // Obligo: Rechnungen und Bestellungen, die noch nicht in der SuSa (und damit nicht in der OP-Liste) stehen
    oblPosten().posten.filter((p) => p.inLiqu).forEach((p) => out.push({ id: 'O' + p.key, text: (p.text || p.art) + ' · ' + p.nr, partner: p.lieferant, betrag: -p.brutto, faellig: p.faelligEff, kat: kaLiq(p.kaEff), richtung: p.brutto < 0 ? 'ein' : 'aus', sicherheit: p.status === 'bestellt' || p.geschaetzt ? 'geschätzt' : p.status === 'freigabe' ? 'unsicher' : 'sicher', quelle: 'Obligo · ' + OBL_ST[p.status][0] + (p.quelle ? ' (' + p.quelle + ')' : ''), ueberfaellig: p.ueberfaellig }));
    const wdhKat = {};
    d.wiederholungen.forEach((w) => {
      wdhKat[w.kat] = true;
      fenster.forEach((i, n) => {
        if (w.rhythmus === 'quartalsweise' && n > 0) return;
        const mo = M[i], tag = String(w.tag).padStart(2, '0');
        const betrag = w.kat === 'tilgung' || w.kat === 'ertragst' ? w.betrag : -Math.round(L.werte[w.kat][i] * 100) / 100;
        out.push({ id: 'W' + w.kat + i, text: w.name + ' · ' + mo.lang, partner: WDH_PARTNER[w.kat] || w.name, betrag, faellig: mo.key + '-' + (w.tag > 28 && mo.m === 1 ? '28' : tag), kat: w.kat, richtung: 'aus', sicherheit: 'sicher', quelle: 'Wiederholung', ueberfaellig: false });
      });
    });
    // Restwerte aus der Liquiditätsplanung, soweit nicht durch offene Posten oder Wiederholungen belegt
    fenster.forEach((i) => {
      const mo = M[i];
      D.BLAETTER.forEach((b) => {
        if (wdhKat[b.id] || b.id === 'kredit_ein') return;
        const plan = L.werte[b.id][i]; if (!plan || plan < 1) return;
        const belegt = Math.abs(sum(out.filter((e) => e.kat === b.id && e.faellig.startsWith(mo.key) && (e.quelle.startsWith('Offener') || e.quelle.startsWith('Obligo'))).map((e) => e.betrag)));
        const rest = plan - belegt; if (rest < 500) return;
        out.push({ id: 'P' + b.id + i, text: b.name + ' · ' + mo.lang + ' (Plan, ohne offene Rechnung)', partner: b.typ === 'ein' ? (b.id === 'kunden' ? 'Weitere Kunden (Plan)' : b.name + ' (Plan)') : b.id === 'lieferanten' ? 'Weitere Lieferanten (Plan)' : b.name + ' (Plan)', betrag: (b.typ === 'ein' ? 1 : -1) * Math.round(rest * 100) / 100, faellig: mo.key + '-15', kat: b.id, richtung: b.typ, sicherheit: 'geschätzt', quelle: 'Liquiditätsplanung', ueberfaellig: false });
      });
    });
    return out;
  }
  V.erwartet = () => {
    const d = data();
    if (!buchOk()) return { title: 'Erwartete Zahlungen', crumb: '', html: sperre() };
    const alle = zahlungen();
    let list = alle.filter((e) => S.erwRicht === 'alle' || e.richtung === S.erwRicht);
    if (S.erwTab === 'ueber') list = list.filter((e) => e.ueberfaellig);
    if (S.erwTab === 'unsicher') list = list.filter((e) => e.sicherheit !== 'sicher');
    list.sort((a, b) => a.faellig.localeCompare(b.faellig));
    const ue = alle.filter((e) => e.ueberfaellig);
    const in30 = (e) => !e.ueberfaellig && e.faellig <= isoTag(D.HEUTE, 30);
    const stats = '<div class="stats"><div class="card stat"><span class="small">Überfällige Einzahlungen</span><span class="v wn">' + eur(sum(ue.filter((e) => e.betrag > 0).map((e) => e.betrag))) + '</span><span class="small">' + ue.filter((e) => e.betrag > 0).length + ' Posten</span></div>' +
      '<div class="card stat"><span class="small">Überfällige Auszahlungen</span><span class="v">' + eur(-sum(ue.filter((e) => e.betrag < 0).map((e) => e.betrag))) + '</span><span class="small">' + ue.filter((e) => e.betrag < 0).length + ' Posten</span></div>' +
      '<div class="card stat"><span class="small">Zu leisten in den nächsten 30 Tagen</span><span class="v">' + eur(-sum(alle.filter((e) => e.betrag < 0 && in30(e)).map((e) => e.betrag))) + '</span><span class="small">' + alle.filter((e) => e.betrag < 0 && in30(e)).length + ' Zahlungen</span></div>' +
      '<div class="card stat"><span class="small">Saldo ' + M[VM('2026-12')].lang.split(' ')[0] + '</span><span class="v">' + eur(sum(alle.filter((e) => e.faellig.startsWith(Z.vk('2026-12'))).map((e) => e.betrag))) + '</span><span class="small">Ein- minus Auszahlungen inkl. Plan</span></div></div>';
    const SB = { sicher: '<span class="badge gr">sicher</span>', unsicher: '<span class="badge gb">unsicher</span>', 'geschätzt': '<span class="badge gy">geschätzt</span>' };
    const datum = (s) => s.split('-').reverse().join('.');
    const kopf = '<div class="hd erw-kopf">' + pills('erwRicht', [['ein', 'Eingänge'], ['aus', 'Ausgänge'], ['alle', 'Alle']], S.erwRicht) + pills('erwSicht', [['posten', 'Einzelposten'], ['partner', 'Je Debitor / Kreditor']], S.erwSicht) + '<span class="small">Quellen: offene Posten, <a href="#/obligo">Obligo</a>, Wiederholungen, Liquiditätsplanung (Szenario „' + (d.liq[S.szen || 'haupt'].name || 'Hauptszenario') + '“)</span></div>';
    let tab;
    if (S.erwTab === 'wdh') {
      tab = '<div class="card"><div class="hd"><h2>Wiederholungen</h2><button class="btn">Wiederholung anlegen</button></div><table class="t"><thead><tr><th class="l">Bezeichnung</th><th class="l">Kategorie</th><th class="l">Rhythmus</th><th class="l">Nächste Fälligkeit</th><th>Betrag</th></tr></thead><tbody>' + d.wiederholungen.map((w) => '<tr><td class="l">' + w.name + '</td><td class="l">' + KAT_NAME[w.kat] + '</td><td class="l">' + w.rhythmus + ', am ' + w.tag + '.</td><td class="l">' + w.naechste + '</td><td class="neg">' + eur2(w.betrag) + '</td></tr>').join('') + '</tbody></table></div>';
    } else if (S.erwSicht === 'partner') {
      const gruppen = {};
      list.forEach((e) => { (gruppen[e.partner] = gruppen[e.partner] || []).push(e); });
      const zeilen = Object.entries(gruppen).map(([p, es]) => ({ p, es, s: sum(es.map((e) => e.betrag)), ue: sum(es.filter((e) => e.ueberfaellig).map((e) => e.betrag)), d30: sum(es.filter(in30).map((e) => e.betrag)), sp: sum(es.filter((e) => !e.ueberfaellig && !in30(e)).map((e) => e.betrag)), first: es.map((e) => e.faellig).sort()[0] }))
        .sort((a, b) => Math.abs(b.s) - Math.abs(a.s));
      tab = '<div class="card">' + kopf + '<div class="tbox"><table class="t"><thead><tr><th class="l">Debitor / Kreditor</th><th>Posten</th><th>überfällig</th><th>fällig bis ' + deIso(isoTag(D.HEUTE, 30), true) + '</th><th>später</th><th>Summe offen</th><th class="l">älteste Fälligkeit</th></tr></thead><tbody>' +
        zeilen.map((z) => { const o = !!S.erwOpen[z.p], st = D.PARTNER_STAMM[z.p];
          return '<tr class="' + (o ? 'o' : '') + '"><td class="l">' + tog(o, 'erwtog" data-p="' + esc(z.p)) + ' <b>' + esc(z.p) + '</b>' + (st ? ' <span class="small">' + st[0] + ' (' + st[1] + ')</span>' : '') + '</td><td>' + z.es.length + '</td><td class="' + (z.ue ? 'neg' : '') + '">' + (z.ue ? eur(z.ue) : '–') + '</td><td>' + (z.d30 ? eur(z.d30) : '–') + '</td><td>' + (z.sp ? eur(z.sp) : '–') + '</td><td class="' + (z.s < 0 ? 'neg' : 'pos') + '"><b>' + eur(z.s) + '</b></td><td class="l">' + datum(z.first) + '</td></tr>' +
            (o ? z.es.map((e) => '<tr class="sub"><td class="l" style="padding-left:34px">' + esc(e.text.split(' · ').slice(1).join(' · ') || e.text) + (e.ueberfaellig ? ' <span class="badge rt">überfällig</span>' : '') + ' <span class="small">' + e.quelle + '</span></td><td></td><td></td><td></td><td></td><td class="' + (e.betrag < 0 ? 'neg' : 'pos') + '">' + eur2(e.betrag) + '</td><td class="l">' + datum(e.faellig) + '</td></tr>').join('') : ''); }).join('') +
        '<tr class="s"><td class="l">Summe</td><td>' + list.length + '</td><td>' + eur(sum(zeilen.map((z) => z.ue))) + '</td><td>' + eur(sum(zeilen.map((z) => z.d30))) + '</td><td>' + eur(sum(zeilen.map((z) => z.sp))) + '</td><td>' + eur(sum(zeilen.map((z) => z.s))) + '</td><td></td></tr></tbody></table></div></div>';
    } else {
      tab = '<div class="card">' + kopf + '<div class="tbox"><table class="t"><thead><tr><th class="l">Bezeichnung</th><th class="l">Debitor / Kreditor</th><th class="l">Kategorie</th><th class="l">Herkunft</th><th class="l">Fällig</th><th class="l">Planungssicherheit</th><th>Betrag</th></tr></thead><tbody>' +
        list.map((e) => '<tr><td class="l">' + esc(e.text) + (e.ueberfaellig ? ' <span class="badge rt">überfällig</span>' : '') + '</td><td class="l">' + esc(e.partner) + '</td><td class="l">' + KAT_NAME[e.kat] + '</td><td class="l small">' + e.quelle + '</td><td class="l">' + datum(e.faellig) + '</td><td class="l">' + SB[e.sicherheit] + '</td><td class="' + (e.betrag < 0 ? 'neg' : 'pos') + '">' + eur2(e.betrag) + '</td></tr>').join('') + '</tbody></table></div></div>';
    }
    return { title: 'Erwartete Zahlungen', crumb: 'Offene Posten, Obligo, Wiederholungen und Liquiditätsplanung der nächsten drei Monate', right: pills('erwTab', [['alle', 'Alle'], ['ueber', 'Überfällig'], ['unsicher', 'Planungssicherheit'], ['wdh', 'Wiederholungen']], S.erwTab), html: stats + tab };
  };

  // ---------- Controlling ----------
  const bwaW = (key, i, art) => data().zeileWert(key, i, art);
  const kumW = (key, i, art) => { if (istQuote(key)) { const z = bwaZ(key), n = kumW(z.n, i, art); return n ? kumW(z.z, i, art) / n * 100 : NaN; } let s = 0; for (let j = i; j >= 0 && M[j].y === M[i].y; j--) s += bwaW(key, j, art); return s; };
  // BWA des Pakets (Vorgabe 07.12.2026): Zeilen, Teile von Summen, Konten einer Zeile; die Standardschlüssel bleiben gültig
  const BWAZ = () => data().bwa;
  const bwaZ = (key) => data().bwa.idx[key];
  const bwaTeile = (key) => { const z = bwaZ(key); return z && z.art === 's' ? z.teile : D.SUMMEN[key] || null; };
  const istQuote = (key) => (bwaZ(key) || {}).art === 'q';
  const zeileKonten = (key) => { const z = bwaZ(key); return z && z.art === 'p' ? (data().bwa.kontenVon[key] || []) : Object.values(data().konten).filter((k) => k.zeile === key); };
  const fq = (v) => (v == null || !isFinite(v) ? '–' : nf1.format(v) + ' %');
  const fpp = (d) => (d == null || !isFinite(d) ? '' : (d >= 0 ? '+' : '−') + nf1.format(Math.abs(d)) + ' Pp');

  // ---------- Zahlenherkunft ----------
  const QUELLE = {
    ist: () => 'SuSa aus Agenda (PDF-Import) · Jan–' + M[iIst].kurz + ' · Import ' + Z.vText('12.11.2026'),
    plan: () => { const g = grundPlan(BUDJAHR); return g ? 'Plan „' + esc(g.titel) + '“ in Delta · ' + esc(pStatusText(g)) + ' · angelegt ' + g.erstellt.am.slice(0, 10) : 'kein Plan ' + BUDJAHR; },
    fc: () => 'Ist aus SuSa Jan–' + M[iIst].kurz + ' + Plan „' + esc(gTitel(BUDJAHR)) + '“ ' + M[iIst + 1].kurz + '–Dez',
    bank: () => 'Bankumsätze ' + data().bankkonten.map((b) => b.name).join(' und ') + ' · Abruf ' + deIso(D.HEUTE) + ' 06:12',
    betr: () => (PK().quelle || 'Betriebsdaten aus ERP-Abfrage 12 und BDE') + ' · bis KW 47'
  };
  const qBadge = (art) => '<span class="badge ' + ({ ist: 'gr', plan: 'gy', fc: 'gb', bank: 'gr', betr: 'gy' }[art]) + '" style="font-size:10px">' + ({ ist: 'SuSa', plan: 'Plan', fc: 'Ist + Plan', bank: 'Bank', betr: 'Betrieb' }[art]) + '</span>';
  const KOSTEN = ['mat', 'pers', 'raum', 'inst', 'kfz', 'sonst', 'afa', 'zins', 'steu'];
  const bwaName = (k) => { const z = data().bwa.idx[k]; if (z) return z.name; const b = D.BWA.find((x) => x[0] === k); return b ? b[1] : k; };
  const mon = (von, bis) => { const r = []; for (let j = von; j <= bis; j++) r.push(j); return r; };
  const wertSpanne = (key, von, bis, art) => { if (istQuote(key)) { const z = bwaZ(key), n = wertSpanne(z.n, von, bis, art); return n ? wertSpanne(z.z, von, bis, art) / n * 100 : NaN; } return sum(mon(von, bis).map((j) => (key === 'kosten' ? sum(KOSTEN.map((k) => bwaW(k, j, art))) : bwaW(key, j, art)))); };
  function herkunft(key, art, von, bis) {
    const d = data(), zeit = von === bis ? M[von].lang : M[von].kurz + ' – ' + M[bis].kurz;
    const name = key === 'kosten' ? 'Kosten' : bwaName(key);
    const gesamt = wertSpanne(key, von, bis, art);
    if (istQuote(key)) {
      const z = bwaZ(key), zw = wertSpanne(z.z, von, bis, art), nw = wertSpanne(z.n, von, bis, art), lnk = (k, v) => '<td class="click" data-act="herkunft" data-k="' + k + '" data-art="' + art + '" data-von="' + von + '" data-bis="' + bis + '">' + eur(v) + '</td>';
      return drawer('Herkunft: ' + name, zeit + ' · ' + { ist: 'Ist', plan: 'Plan', fc: 'Forecast' }[art] + ' · ' + fq(gesamt), '<p class="sub"><b>' + esc(name) + '</b> = ' + esc(bwaName(z.z)) + ' / ' + esc(bwaName(z.n)) + ' × 100 = <b>' + fq(gesamt) + '</b></p><table class="t"><thead><tr><th class="l">Bestandteil</th><th>Wert</th></tr></thead><tbody><tr><td class="l">Zähler: ' + esc(bwaName(z.z)) + '</td>' + lnk(z.z, zw) + '</tr><tr><td class="l">Nenner: ' + esc(bwaName(z.n)) + '</td>' + lnk(z.n, nw) + '</tr></tbody></table><p class="small" style="margin-top:8px">Über mehrere Monate: Summe der Zähler / Summe der Nenner. ' + (z.dir < 0 ? 'Niedriger ist besser.' : 'Höher ist besser.') + ' Quelle: ' + QUELLE[art]() + '</p>');
    }
    let body = '<div class="card" style="background:#F7F5F1;box-shadow:none;margin-bottom:14px"><div class="small" style="margin-bottom:4px">Quelle</div><b style="font-size:12.5px">' + QUELLE[art]() + '</b>' +
      (art === 'fc' ? '' : '<div class="small" style="margin-top:6px">' + (art === 'ist' ? 'Weg: SuSa-Konto → Kontozuordnung SKR04 → BWA-Zeile → Cockpit' : 'Weg: Planwert je Konto und Monat → BWA-Zeile → Cockpit') + '</div>') + '</div>';
    if (art === 'fc') {
      body += '<table class="t"><thead><tr><th class="l">Monat</th><th class="l">Quelle</th><th>Wert</th></tr></thead><tbody>' + mon(von, bis).map((j) => { const a = j <= iIst ? 'ist' : 'plan'; return '<tr><td class="l">' + M[j].lang + '</td><td class="l">' + qBadge(a) + '</td><td class="click" data-act="herkunft" data-k="' + key + '" data-art="' + a + '" data-von="' + j + '" data-bis="' + j + '">' + eur(wertSpanne(key, j, j, a)) + '</td></tr>'; }).join('') +
        '<tr class="s"><td class="l" colspan="2">Forecast = Summe</td><td>' + eur(gesamt) + '</td></tr></tbody></table>';
    } else if (key === 'kosten' || bwaTeile(key)) {
      const teile = key === 'kosten' ? KOSTEN.map((k) => '+' + k) : bwaTeile(key);
      body += '<p class="small">' + name + ' ist eine Summenzeile. Sie setzt sich so zusammen:</p><table class="t"><thead><tr><th class="l">Bestandteil</th><th>Wert</th></tr></thead><tbody>' + teile.map((t) => { const neg = t[0] === '-', k = t.replace(/^[+-]/, ''); return '<tr><td class="l">' + (neg ? '− ' : '+ ') + bwaName(k) + '</td><td class="click" data-act="herkunft" data-k="' + k + '" data-art="' + art + '" data-von="' + von + '" data-bis="' + bis + '">' + eur(wertSpanne(k, von, bis, art)) + '</td></tr>'; }).join('') +
        '<tr class="s"><td class="l">= ' + name + '</td><td>' + eur(gesamt) + '</td></tr></tbody></table>';
    } else {
      const ks = zeileKonten(key);
      body += '<table class="t"><thead><tr><th class="l">Konto</th><th class="l">Bezeichnung</th><th>Wert</th></tr></thead><tbody>' + ks.map((k) => { const v = sum(mon(von, bis).map((j) => (art === 'plan' ? k.plan[j] : k.ist[j]) || 0)); return '<tr><td class="l">' + k.nr + '</td><td class="l">' + esc(k.name) + '</td><td class="' + (art === 'ist' ? 'click' : '') + '" ' + (art === 'ist' ? (von === bis ? 'data-act="buchungen" data-nr="' + k.nr + '" data-i="' + von + '"' : 'data-act="kontojahr" data-nr="' + k.nr + '"') : '') + '>' + eur(v) + '</td></tr>'; }).join('') +
        '<tr class="s"><td class="l" colspan="2">Summe = ' + name + '</td><td>' + eur(gesamt) + '</td></tr></tbody></table>' + (art === 'ist' ? '<p class="small" style="margin-top:8px">Klick auf einen Kontowert zeigt ' + (von === bis ? 'die Buchungen.' : 'die Monate und von dort die Buchungen.') + (md().buchungen ? '' : ' Für diesen Mandanten liegen nur Salden vor.') + '</p>' : '');
    }
    drawer('Herkunft: ' + name, zeit + ' · ' + { ist: 'Ist', plan: 'Plan', fc: 'Forecast' }[art] + ' · ' + eur(gesamt), body);
  }
  function liqHerkunft() {
    const d = data(), L = d.liq.haupt, i = iIst;
    drawer('Herkunft: Liquidität', 'Stand Ende ' + M[i].lang + ' · ' + eur(L.ende[i]), '<div class="card" style="background:#F7F5F1;box-shadow:none;margin-bottom:14px"><div class="small">Quelle</div><b style="font-size:12.5px">' + QUELLE.bank() + '</b><div class="small" style="margin-top:6px">Nicht aus der SuSa: Der Bestand kommt aus den Bankkonten, damit er tagesaktuell ist. Die SuSa-Bankkonten dienen als Abgleich.</div></div>' +
      '<table class="t"><tbody><tr><td class="l">Bestand 31.12.' + (Y0 - 1) + '</td><td>' + eur(L.anfang[JI(Y0, 1)]) + '</td></tr><tr><td class="l">+ Einzahlungen Jan–' + M[i].kurz + '</td><td>' + eur(sum(mon(JI(Y0, 1), i).map((j) => liqWert('ein', j, 'haupt')))) + '</td></tr><tr><td class="l">− Auszahlungen Jan–' + M[i].kurz + '</td><td>' + eur(sum(mon(JI(Y0, 1), i).map((j) => liqWert('aus', j, 'haupt')))) + '</td></tr><tr class="s"><td class="l">= Bestand Ende ' + M[i].kurz + '</td><td>' + eur(L.ende[i]) + '</td></tr></tbody></table>' +
      '<h2 style="font-size:13px;margin:16px 0 6px">Je Bankkonto</h2><table class="t"><tbody>' + d.bankkonten.map((k) => '<tr><td class="l">' + k.name + '<div class="small">' + k.iban + '</div></td><td>' + eur(L.ende[i] * k.anteil) + '</td></tr>').join('') + '</tbody></table><p class="small" style="margin-top:10px"><a href="#/liquiditaet">Zur Liquiditätsplanung</a>, dort zeigt jeder Monatswert die einzelnen Umsätze.</p>');
  }

  // ---------- Einheitliche Aufklapp-Systematik ----------
  // Zeile ▸ klappt darunter auf (Summe → Bestandteile → Konten). Klick auf einen Kontowert zeigt die Buchungen.
  const kontoWert = (k, von, bis, art) => sum(mon(von, bis).map((j) => { const v = art === 'plan' ? k.plan[j] : art === 'fc' ? (j <= iIst ? k.ist[j] : k.plan[j]) : k.ist[j]; return v || 0; }));
  const dirOf = (key) => (key === 'kosten' ? -1 : bwaZ(key) ? bwaZ(key).dir : (D.BWA.find((b) => b[0] === key) || [0, 0, 0, 1])[3]);
  // cols: [{art, von, bis, fmt}] oder {diff:[a,b]}
  function treeRows(key, path, depth, cols, openKey, prefix, rowCls) {
    const open = S[openKey][path], fmt = (c) => c.fmt || te;
    const vals = cols.map((c) => (c.diff ? null : wertSpanne(key, c.von, c.bis, c.art)));
    const gut = dirOf(key) >= 0, q = istQuote(key);
    if (q) return '<tr class="pq"><td class="l" style="padding-left:' + (8 + depth * 18 + 17) + 'px">' + (prefix || '') + esc(bwaName(key)) + '</td>' + cols.map((c, n) => c.diff ? '<td class="' + cls(vals[c.diff[0]] - vals[c.diff[1]], gut) + '">' + fpp(vals[c.diff[0]] - vals[c.diff[1]]) + '</td>' : '<td class="click ' + (c.cls || '') + '" data-act="herkunft" data-k="' + key + '" data-art="' + c.art + '" data-von="' + c.von + '" data-bis="' + c.bis + '">' + fq(vals[n]) + '</td>').join('') + '</tr>';
    const cell = (c, n) => c.diff ? '<td class="' + cls(vals[c.diff[0]] - vals[c.diff[1]], gut) + '">' + sg((vals[c.diff[0]] - vals[c.diff[1]]) / (fmt(cols[c.diff[0]]) === te ? 1000 : 1)) + '</td>' : '<td class="' + (c.cls || '') + '">' + fmt(c)(vals[n]) + '</td>';
    let h = '<tr class="' + (rowCls || '') + (open ? ' open' : '') + '"><td class="l" style="padding-left:' + (8 + depth * 18 + (key !== 'kosten' && (bwaZ(key) || {}).ebene && !depth ? 14 : 0)) + 'px">' + tog(open, 'treetog" data-o="' + openKey + '" data-p="' + path) + (prefix || '') + (key === 'kosten' ? 'Kosten gesamt' : esc(bwaName(key))) + '</td>' + cols.map(cell).join('') + '</tr>';
    if (!open) return h;
    if (key === 'kosten' || bwaTeile(key)) {
      (key === 'kosten' ? KOSTEN.map((k) => '+' + k) : bwaTeile(key)).forEach((t) => { const neg = t[0] === '-', k = t.replace(/^[+-]/, ''); h += treeRows(k, path + '/' + k, depth + 1, cols, openKey, neg ? '− ' : '+ ', ''); });
    } else {
      zeileKonten(key).forEach((k) => {
        const kv = cols.map((c) => (c.diff ? null : kontoWert(k, c.von, c.bis, c.art)));
        h += '<tr><td class="l" style="padding-left:' + (8 + (depth + 1) * 18 + 17) + 'px"><span class="small">' + k.nr + '</span> ' + esc(k.name) + '</td>' + cols.map((c, n) => c.diff ? '<td class="small ' + cls(kv[c.diff[0]] - kv[c.diff[1]], gut) + '">' + sg((kv[c.diff[0]] - kv[c.diff[1]]) / (fmt(cols[c.diff[0]]) === te ? 1000 : 1)) + '</td>' :
          (c.art === 'plan' ? '<td class="small">' + fmt(c)(kv[n]) + '</td>' : '<td class="click" data-act="kbuch" data-nr="' + k.nr + '" data-von="' + c.von + '" data-bis="' + c.bis + '" data-art="' + c.art + '" title="Buchungen anzeigen">' + fmt(c)(kv[n]) + '</td>')).join('') + '</tr>';
      });
    }
    return h;
  }
  // Buchungen eines Kontos über einen Zeitraum, Summe = angeklickter Wert
  let KB = null;
  function kontoBuchungen(nr, von, bis, art, sicht, zurueck) {
    const k = data().konten[nr], ms = mon(von, bis), gesamt = kontoWert(k, von, bis, art);
    const zeit = von === bis ? M[von].lang : M[von].kurz + ' – ' + M[bis].kurz;
    const plan = ms.filter((j) => art === 'fc' && j > iIst);
    if (!sicht) sicht = von === bis ? 'buch' : 'monate';
    KB = { nr, von, bis, art, sicht, zurueck: zurueck || null };
    const titel = 'Konto ' + nr + ' · ' + esc(k.name);
    const back = zurueck ? '<button class="mini keep" data-act="kback" style="margin:0 0 10px">← zurück zu ' + esc(zurueck.label) + '</button>' : '';
    if (!buchOk()) return drawer(titel, zeit + ' · ' + eur2(gesamt), back + sperre() + '<table class="t" style="margin-top:12px"><thead><tr><th class="l">Monat</th><th class="l">Quelle</th><th>Saldo</th></tr></thead><tbody>' + ms.map((j) => '<tr><td class="l">' + M[j].lang + '</td><td class="l">' + qBadge(j > iIst ? 'plan' : 'ist') + '</td><td>' + eur2((j > iIst ? k.plan[j] : k.ist[j]) || 0) + '</td></tr>').join('') + '<tr class="s"><td class="l" colspan="2">Summe</td><td>' + eur2(gesamt) + '</td></tr></tbody></table>');
    const istMs = ms.filter((j) => j <= iIst);
    const alleB = istMs.flatMap((j) => (k.buchungen[M[j].key] || []).map((x) => Object.assign({ j }, x)));
    const partnerArt = k.zeile === 'ums' ? 'Kunde' : k.gegen === '3300' ? 'Lieferant' : 'Partner';
    const umschalter = ms.length > 1 ? '<div style="margin-bottom:12px">' + '<div class="pills" role="group">' + [['monate', 'Nach Monaten'], ['partner', 'Nach ' + partnerArt], ['buch', 'Alle Buchungen']].map(([v, l]) => '<button data-act="ksicht" data-v="' + v + '" class="' + (sicht === v ? 'on' : '') + '" aria-pressed="' + (sicht === v) + '">' + l + '</button>').join('') + '</div></div>' : '';
    let body = '', sub = zeit + ' · ' + eur2(gesamt);
    if (sicht === 'monate') {
      const mx = Math.max(...ms.map((j) => Math.abs((j > iIst ? k.plan[j] : k.ist[j]) || 0)), 1);
      body = '<div class="mbalken">' + ms.map((j) => { const v = (j > iIst ? k.plan[j] : k.ist[j]) || 0; return '<div class="mb' + (j > iIst ? ' plan' : '') + '" title="' + M[j].lang + ': ' + eur(v) + (j > iIst ? ' (Plan)' : '') + '"><i style="height:' + Math.max(2, Math.abs(v) / mx * 70) + 'px"></i><span>' + M[j].kurz.slice(0, 3) + '</span></div>'; }).join('') + '</div>' +
        '<table class="t"><thead><tr><th class="l">Monat</th><th class="l">Quelle</th><th>Plan</th><th>Ist</th><th>Δ zum Plan</th><th>Buchungen</th></tr></thead><tbody>' +
        ms.map((j) => { const ist = j <= iIst, v = (ist ? k.ist[j] : k.plan[j]) || 0, n = (k.buchungen[M[j].key] || []).length;
          return '<tr><td class="l">' + M[j].lang + '</td><td class="l">' + qBadge(ist ? 'ist' : 'plan') + '</td><td class="small">' + eur(k.plan[j] || 0) + '</td>' + (ist ? '<td class="click" data-act="kmon" data-j="' + j + '" title="Buchungen ' + M[j].lang + ' anzeigen">' + eur(v) + '</td><td class="' + cls((v - (k.plan[j] || 0)) * dirOf(k.zeile), true) + '">' + sg(v - (k.plan[j] || 0)) + '</td><td>' + n + '</td>' : '<td>' + eur(v) + '</td><td></td><td class="small">Plan</td>') + '</tr>'; }).join('') +
        '<tr class="s"><td class="l" colspan="2">Summe = angeklickter Wert</td><td>' + eur(sum(ms.map((j) => k.plan[j] || 0))) + '</td><td>' + eur(gesamt) + '</td><td></td><td>' + alleB.length + '</td></tr></tbody></table><p class="small" style="margin-top:8px">Klick auf einen Monatswert zeigt die Buchungen dieses Monats.</p>';
      sub += ' · nach Monaten';
    } else if (sicht === 'partner' || sicht.startsWith('p:')) {
      const g = {};
      alleB.forEach((b) => { const p = b.partner || b.text.replace('Rechnung ', ''); (g[p] = g[p] || []).push(b); });
      const ges = sum(alleB.map((b) => b.betrag)) || 1;
      if (sicht.startsWith('p:')) {
        const p = sicht.slice(2), bs = (g[p] || []).sort((a, b) => a.j - b.j || a.datum.localeCompare(b.datum)), st = D.PARTNER_STAMM[p];
        body = '<button class="mini keep" data-act="ksicht" data-v="partner" style="margin:0 0 10px">← alle ' + partnerArt + 'n</button>' + (st ? '<p class="small" style="margin:0 0 10px">' + st[2] + ' · ' + st[0] + ' (' + st[1] + ')</p>' : '') +
          '<table class="t"><thead><tr><th class="l">Datum</th><th class="l">Beleg</th><th class="l">Buchungstext</th><th>Betrag</th></tr></thead><tbody>' + bs.map((x) => '<tr><td class="l">' + x.datum + '</td><td class="l">' + x.beleg + '</td><td class="l">' + esc(x.text) + '</td><td>' + eur2(x.betrag) + '</td></tr>').join('') + '<tr class="s"><td class="l" colspan="3">Summe ' + esc(p) + '</td><td>' + eur2(sum(bs.map((x) => x.betrag))) + '</td></tr></tbody></table>';
        sub += ' · ' + esc(p);
      } else {
        const rows = Object.entries(g).map(([p, bs]) => ({ p, n: bs.length, s: sum(bs.map((b) => b.betrag)) })).sort((a, b) => Math.abs(b.s) - Math.abs(a.s));
        body = '<table class="t"><thead><tr><th class="l">' + partnerArt + '</th><th class="l">Standort</th><th>Buchungen</th><th>Betrag</th><th>Anteil</th></tr></thead><tbody>' +
          rows.map((r, n) => { const st = D.PARTNER_STAMM[r.p]; return '<tr' + (n < 5 ? ' class="top5"' : '') + '><td class="l click" data-act="ksicht" data-v="p:' + esc(r.p) + '">' + (n < 5 ? '<b>' + esc(r.p) + '</b>' : esc(r.p)) + '</td><td class="l small">' + (st ? st[0] + ' (' + st[1] + ')' : '–') + '</td><td>' + r.n + '</td><td>' + eur(r.s) + '</td><td>' + p1(r.s / ges * 100) + '</td></tr>'; }).join('') +
          '<tr class="s"><td class="l" colspan="2">Summe Ist</td><td>' + alleB.length + '</td><td>' + eur(ges) + '</td><td>100 %</td></tr></tbody></table><p class="small" style="margin-top:8px">Die fünf größten ' + partnerArt + 'n sind hervorgehoben. Klick auf einen Namen zeigt seine Buchungen.</p>';
        sub += ' · nach ' + partnerArt;
      }
    } else {
      let h = '';
      istMs.forEach((j) => {
        const b = k.buchungen[M[j].key] || [];
        if (ms.length > 1) h += '<tr class="h"><td class="l" colspan="4">' + M[j].lang + '</td><td>' + eur2(sum(b.map((x) => x.betrag))) + '</td></tr>';
        h += b.map((x) => '<tr><td class="l">' + x.datum + '</td><td class="l">' + x.beleg + '</td><td class="l">' + esc(x.text) + '</td><td class="l">' + x.gegen + '</td><td>' + eur2(x.betrag) + '</td></tr>').join('');
      });
      plan.forEach((j) => { h += '<tr class="h"><td class="l" colspan="4">' + M[j].lang + ' · Planwert „' + esc(gTitel(BUDJAHR)) + '“, noch keine Buchungen</td><td>' + eur2(k.plan[j] || 0) + '</td></tr>'; });
      body = '<table class="t"><thead><tr><th class="l">Datum</th><th class="l">Beleg</th><th class="l">Buchungstext</th><th class="l">Gegenkonto</th><th>Betrag</th></tr></thead><tbody>' + h + '<tr class="s"><td class="l" colspan="4">Summe = angeklickter Wert</td><td>' + eur2(gesamt) + '</td></tr></tbody></table>';
      sub += ' · ' + alleB.length + ' Buchungen' + (plan.length ? ' + ' + plan.length + ' Planmonate' : '') + ' · Quelle ' + (plan.length ? 'Buchungsjournal und Plan' : 'Buchungsjournal');
    }
    drawer(titel, sub, back + umschalter + body);
  }


  V.cockpit = () => {
    const d = data(), i = iIst, mo = M[i];
    const kach = [['Umsätze', 'ums', true], ['Kosten', 'kosten', false], ['Ergebnis', 'jue', true], ['Liquidität', 'liq', true]].map(([n, key, gut]) => {
      const w = (j, art) => (key === 'liq' ? d.liq.haupt.ende[j] : wertSpanne(key, j, j, art || 'ist'));
      const v = w(i), vm = w(i - 1), vj = w(i - 12), vp = key === 'liq' ? null : w(i, 'plan');
      const ab = (x) => (x ? '<span class="' + cls(v - x, gut) + '">' + sg((v / x - 1) * 100, nf1.format) + ' %</span>' : '–');
      const on = S.kachel === key;
      return '<button class="card stat kpi" style="text-align:left;cursor:pointer;' + (on ? 'outline:2px solid var(--navy);' : '') + '" data-act="kachel" data-k="' + key + '" aria-expanded="' + on + '"><span class="small" style="display:flex;justify-content:space-between;width:100%"><span>' + n + ' · ' + mo.kurz + '</span>' + qBadge(key === 'liq' ? 'bank' : 'ist') + '</span><span class="v">' + te(v) + ' ' + TW() + '</span><span class="small">ggü. Vormonat ' + ab(vm) + ' · Vorjahr ' + ab(vj) + (vp ? ' · Plan ' + ab(vp) : '') + '</span><span class="small" style="color:var(--bronze)">' + (on ? '▾ Zusammensetzung unten' : '▸ Zusammensetzung aufklappen') + '</span></button>';
    }).join('');
    let kachCard = '';
    if (S.kachel === 'liq') {
      const ms = [i - 1, i], L = d.liq.haupt;
      let r = '<tr class="k"><td class="l">Bestand Monatsanfang</td>' + ms.map((j) => '<td>' + z0(L.anfang[j]) + '</td>').join('') + '</tr>';
      const lrow = (node, depth, pre) => { const open = S.kachOpen['L' + node.id], hasK = node.kinder; let h = '<tr class="' + (depth ? '' : 's') + (open ? ' open' : '') + '"><td class="l" style="padding-left:' + (8 + depth * 18 + (hasK ? 0 : 17)) + 'px">' + (hasK ? tog(open, 'treetog" data-o="kachOpen" data-p="L' + node.id) : '') + (pre || '') + node.name + '</td>' + ms.map((j) => '<td class="click" data-act="liqcell" data-id="' + node.id + '" data-i="' + j + '" title="Bankumsätze anzeigen">' + z0(liqWert(node.id, j, 'haupt')) + '</td>').join('') + '</tr>'; if (open && hasK) node.kinder.forEach((c) => { h += lrow(c, depth + 1); }); return h; };
      D.KATEGORIEN.forEach((t) => { r += lrow(t, 0, t.id === 'ein' ? '+ ' : '− '); });
      r += '<tr class="k"><td class="l">= Bestand Monatsende</td>' + ms.map((j) => '<td>' + z0(L.ende[j]) + '</td>').join('') + '</tr>';
      kachCard = '<div class="card"><div class="hd"><h2>Zusammensetzung Liquidität</h2><span class="small">' + qBadge('bank') + ' ' + QUELLE.bank() + ' · ▸ klappt auf · Klick auf einen Wert zeigt die Bankumsätze</span></div><table class="t"><thead><tr><th class="l">Kategorie</th>' + ms.map((j) => '<th>' + M[j].kurz + '</th>').join('') + '</tr></thead><tbody>' + r + '</tbody></table></div>';
    } else if (S.kachel) {
      const cols = [{ art: 'ist', von: i, bis: i, fmt: eur }, { art: 'ist', von: i - 1, bis: i - 1, fmt: eur, cls: 'small' }, { art: 'ist', von: i - 12, bis: i - 12, fmt: eur, cls: 'small' }, { art: 'plan', von: i, bis: i, fmt: eur, cls: 'small' }, { diff: [0, 3] }];
      if (S.kachOpen[S.kachel] == null) S.kachOpen[S.kachel] = true;
      kachCard = '<div class="card"><div class="hd"><h2>Zusammensetzung ' + (S.kachel === 'kosten' ? 'Kosten' : bwaName(S.kachel)) + '</h2><span class="small">' + qBadge('ist') + ' ' + QUELLE.ist() + ' · ▸ klappt auf · Klick auf einen Kontowert zeigt die Buchungen</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Position / Konto</th><th>' + M[i].kurz + '<div style="font-weight:400;font-size:10px">SuSa</div></th><th>Vormonat</th><th>Vorjahr</th><th>Plan</th><th>Δ zum Plan</th></tr></thead><tbody>' + treeRows(S.kachel, S.kachel, 0, cols, 'kachOpen', '', 's') + '</tbody></table></div></div>';
    }
    // Überblick-Tabelle: gleiche Systematik wie BWA
    const j0 = JI(Y0, 1), j1 = JI(Y0, 12);
    const tcols = [{ art: 'plan', von: j0, bis: i, cls: 'small' }, { art: 'ist', von: j0, bis: i }, { diff: [1, 0] }, { art: 'fc', von: j0, bis: j1 }];
    const lines = S.cockTab === 'guv' ? BWAZ().zeilen.filter((z) => z.art !== 'q' && !['brh', 'ebt'].includes(z.key)).map((z) => z.key) : [BWAZ().idx.gl ? 'gl' : 'ums', 'roh', 'ebitda', 'ebit', 'jue'];
    const rows = lines.map((key) => treeRows(key, S.cockTab + ':' + key, 0, tcols, 'cockOpen', '', bwaTeile(key) ? 's' : '')).join('');
    const tbl = '<div class="card"><div class="hd">' + pills('cockTab', [['ueb', 'Überblick'], ['guv', 'GuV']], S.cockTab) + '<span class="small">Jan–' + M[i].kurz + ' kumuliert, in ' + TW() + ' · ▸ klappt Summen und Zeilen bis zu den Konten auf · Klick auf einen Kontowert zeigt die Buchungen</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Position</th><th>Plan<div style="font-weight:400;font-size:10px">' + esc(gTitel(BUDJAHR)) + '</div></th><th>Ist<div style="font-weight:400;font-size:10px">SuSa Jan–' + M[i].kurz + '</div></th><th>Δ<div style="font-weight:400;font-size:10px">Ist − Plan</div></th><th>Forecast ' + Y0 + '<div style="font-weight:400;font-size:10px">Ist + Plan ' + M[i + 1].kurz + '–Dez</div></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
    // Empfehlungen aus Kennzahlen
    const k = kennzahlen(i, 3);
    const emp = [];
    const f = (id) => k.find((x) => x.id === id);
    if (f('dso').v > f('dso').bra) emp.push(['Liquidität', 'Debitorenlaufzeit ' + nf0.format(f('dso').v) + ' Tage, ' + nf0.format(f('dso').v - f('dso').bra) + ' Tage über Branche. Überfällige Posten (' + eur(sum(d.erwartet.filter((e) => e.ueberfaellig && e.betrag > 0).map((e) => e.betrag))) + ') aktiv einfordern.', 'rt', 'Bilanz und offene Posten, letzte 3 Monate bis ' + M[i].kurz, 'dso']);
    if (f('mat').v > f('mat').plan) emp.push(['Ertrag', f('mat').name + ' ' + p1(f('mat').v) + ' gegen Plan ' + p1(f('mat').plan) + '. ' + (f('mat').reaktion || ''), 'gb', 'SuSa Konten ' + STR().matKontenText + ' gegen Plan Budget ' + BUDJAHR, 'mat']);
    const unter = d.liq.haupt.ende.findIndex((v, j) => j > iBank && v < 0);
    if (unter > 0) emp.push(['Liquidität', 'Bestand fällt ' + M[unter].lang + ' unter null. Kontokorrentlinie reicht, Finanzierung ' + STR().investText + ' vorher abstimmen.', 'gb', 'Liquiditätsplanung Hauptszenario (Bank + Prognose)', '']);
    // schwächste Branchenkennzahl des Pakets gegen Plan
    const bk = k.filter((x) => x.ber === 'fer' && isFinite(x.v) && isFinite(x.plan)).map(bewerte).sort((x, y) => x.abw - y.abw)[0];
    if (bk && bk.st !== 'gut') emp.push(['Betrieb', bk.name + ' ' + bk.txt(bk.v) + ' gegen Plan ' + bk.txt(bk.plan) + '. ' + (bk.reaktion || ''), bk.st === 'krit' ? 'rt' : 'gb', (PK().quelle || 'Betriebsdaten') + ' · letzte 3 Monate bis ' + M[iIst].kurz, bk.id]);
    const empH = '<div class="card"><div class="hd"><h2>Handlungsempfehlungen</h2>' + pills('empTab', [['offen', 'Offen']], 'offen') + '</div>' + emp.map((e, j) => (S.erledigt[j] ? '' : '<div style="display:flex;gap:10px;padding:9px 0;border-top:1px solid var(--line2);align-items:flex-start"><span class="badge ' + e[2] + '">' + e[0] + '</span><span style="flex:1;font-size:12.5px;line-height:1.45">' + e[1] + '<span class="small" style="display:block;margin-top:3px">Quelle: ' + (e[4] ? '<a href="#" data-act="kpi" data-id="' + e[4] + '">' + e[3] + '</a>' : '<a href="#/liquiditaet">' + e[3] + '</a>') + '</span></span><button class="btn gh" style="height:26px" data-act="erledigt" data-v="' + j + '">Erledigt</button></div>')).join('') + '</div>';
    const pot = k.filter((x) => x.bra != null && x.potenzial > 0).sort((a, b) => b.potenzial - a.potenzial).slice(0, 6);
    const potH = '<div class="card"><h2>Potenziale gegenüber Branche</h2><table class="t" style="margin-top:8px"><thead><tr><th class="l">Kennzahl</th><th>Ihr Wert</th><th>Branche</th><th>Potenzial</th></tr></thead><tbody>' + pot.map((x) => '<tr class="click" data-act="kpi" data-id="' + x.id + '" style="cursor:pointer"><td class="l">' + x.name + ' <span class="small">' + x.potArt + '</span></td><td>' + x.txt(x.v) + '</td><td class="small">' + x.txt(x.bra) + '</td><td><b style="color:var(--bronze)">' + te(x.potenzial) + ' ' + TW() + '</b></td></tr>').join('') + '</tbody></table><p class="small">Bis zum Branchenmittel, nicht addierbar. Liquidität einmalig, Ergebnis pro Jahr. Branchenwerte: Kennzahlenpaket Metall (Musterwerte). Klick zeigt Formel und Verlauf.</p></div>';
    // Entwicklung
    const pos = S.posLine, rg = []; for (let j = i - 11; j <= i + 12; j++) rg.push(j);
    const mx = Math.max(...rg.map((j) => Math.max(bwaW(pos, j, 'plan'), j <= i ? bwaW(pos, j, 'ist') : 0)));
    const ent = '<div class="card"><div class="hd"><h2>Unterjährige Entwicklung · Ist 12 Monate zurück, Plan 12 voraus</h2>' + pills('posLine', [['ums', 'Umsatz'], ['roh', 'Rohertrag'], ['ebit', 'EBIT']], pos) + '</div><div style="display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:4px;align-items:end;height:150px;border-bottom:1px solid var(--line)">' +
      rg.map((j) => { const v = j <= i ? bwaW(pos, j, 'ist') : bwaW(pos, j, 'plan'); const pl = bwaW(pos, j, 'plan'); return '<div style="position:relative;height:150px;display:flex;align-items:flex-end" title="' + M[j].kurz + ': ' + (j <= i ? 'Ist ' + eur(v) + ', ' : '') + 'Plan ' + eur(pl) + '"><div style="width:100%;height:' + Math.max(1, v / mx * 146) + 'px;border-radius:3px 3px 0 0;background:' + (j <= i ? (j === i ? '#17253F' : '#55688C') : '#D9C7B4') + '"></div>' + (j <= i ? '<div style="position:absolute;left:0;right:0;height:2px;background:#795B42;bottom:' + (pl / mx * 146) + 'px"></div>' : '') + '</div>'; }).join('') +
      '</div><div style="display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:4px;font-size:9.5px;color:var(--mut);text-align:center">' + rg.map((j) => '<span>' + M[j].kurz.slice(0, 3) + '</span>').join('') + '</div></div>';
    return { title: 'Cockpit', crumb: 'Stand SuSa ' + M[i].lang + ' · ' + md().branche, html: '<div class="card" style="padding:12px 16px"><div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:11.5px"><b style="color:var(--titel)">Datenherkunft</b>' + [['ist', 'SuSa Jan–' + M[i].kurz, 'Agenda-PDF, importiert ' + Z.vText('12.11.2026') + ', abgestimmt'], ['plan', gTitel(BUDJAHR), 'Planung in Delta (führend), ' + esc(pStatusText(grundPlan(BUDJAHR) || { status: '' }))], ['bank', 'Bank bis ' + deIso(D.HEUTE), '2 Konten, ' + (md().buchungen ? 'Einzelumsätze vorhanden' : 'nur Salden')], ['betr', 'Betriebsdaten bis KW 47', 'ERP-Abfrage 12 und BDE']].map((q) => '<span style="display:flex;gap:6px;align-items:center">' + qBadge(q[0]) + '<span><b>' + q[1] + '</b> <span class="small">' + q[2] + '</span></span></span>').join('') + '<a href="#/daten" style="margin-left:auto">Daten und Import</a></div></div><div class="stats">' + kach + '</div>' + kachCard + ampelKarte() + partnerKarte() + '<div class="row">' + '<div style="flex:3 1 560px;min-width:0;display:flex;flex-direction:column;gap:18px">' + tbl + ent + '</div><div style="flex:2 1 340px;min-width:0;display:flex;flex-direction:column;gap:18px">' + empH + potH + '</div></div>' };
  };

  V.bwa = () => {
    const i = D.idx(S.bwaMonat), kum = S.bwaModus === 'kum';
    const val = (key, j, art) => (kum ? kumW(key, j, art) : bwaW(key, j, art));
    const vgl = (v) => (v === 'vm' ? [i - 1, 'ist', 'Vormonat ' + M[i - 1].kurz] : v === 'vj' ? [i - 12, 'ist', 'Vorjahr ' + M[i - 12].kurz] : [i, 'plan', 'Plan ' + M[i].kurz]);
    const [i1, a1, l1] = vgl(S.v1), [i2, a2, l2] = vgl(S.v2);
    const gl = val('gl', i, 'ist');
    let rows = '';
    const BX = BWAZ(), spanne = (j) => (kum ? [D.idx(M[j].y + '-01'), j] : [j, j]);
    const hk = (key, j, art, inhalt, extra) => { const [v0, v1] = spanne(j); return '<td class="click' + (extra || '') + '" data-act="herkunft" data-k="' + key + '" data-art="' + art + '" data-von="' + v0 + '" data-bis="' + v1 + '" title="Herkunft anzeigen">' + inhalt + '</td>'; };
    BX.zeilen.forEach(({ key, name, art, dir, ebene }, n) => {
      const v = val(key, i, 'ist'), c1 = val(key, i1, a1), c2 = val(key, i2, a2), gut = dir >= 0;
      const open = S.bwaOpen[key], isSum = art === 's', nr = '<span class="small" style="display:inline-block;width:20px">' + (n + 1) + '</span>', ein = ebene ? '<span style="display:inline-block;width:14px"></span>' : '';
      if (art === 'q') { rows += '<tr class="pq"><td class="l">' + nr + '<span style="display:inline-block;width:15px"></span>' + esc(name) + '</td><td class="small">%</td>' + hk(key, i, 'ist', fq(v)) + '<td></td>' + hk(key, i1, a1, fq(c1), ' small') + '<td class="' + cls(v - c1, gut) + '">' + fpp(v - c1) + '</td>' + hk(key, i2, a2, fq(c2), ' small') + '<td class="' + cls(v - c2, gut) + '">' + fpp(v - c2) + '</td></tr>'; return; }
      rows += '<tr class="' + (isSum ? 's ' : '') + (open ? 'open' : '') + '"><td class="l">' + nr + ein + (isSum ? '<span style="display:inline-block;width:15px"></span>' : tog(open, 'bwatog" data-k="' + key)) + esc(name) + '</td><td class="small">' + (isSum ? '=' : dir > 0 ? '+' : '−') + '</td>' + hk(key, i, 'ist', eur(v)) + '<td class="small">' + (gl ? nf0.format(v / gl * 100) + ' %' : '') + '</td>' + hk(key, i1, a1, eur(c1), ' small') + '<td class="' + cls(v - c1, gut) + '">' + sg(v - c1) + '</td>' + hk(key, i2, a2, eur(c2), ' small') + '<td class="' + cls(v - c2, gut) + '">' + sg(v - c2) + '</td></tr>';
      if (open && !isSum) zeileKonten(key).forEach((k) => {
        const span = (j) => (kum ? [D.idx(M[j].y + '-01'), j] : [j, j]);
        const kc = (j, art, small) => { const [v0, v1] = span(j), w = kontoWert(k, v0, v1, art); return [w, art === 'plan' ? '<td class="small">' + eur(w) + '</td>' : '<td class="click' + (small ? ' small' : '') + '" data-act="kbuch" data-nr="' + k.nr + '" data-von="' + v0 + '" data-bis="' + v1 + '" data-art="ist">' + eur(w) + '</td>']; };
        const [kv, h0] = kc(i, 'ist'), [k1, h1] = kc(i1, a1, 1), [k2, h2] = kc(i2, a2, 1);
        rows += '<tr><td class="l" style="padding-left:' + (ebene ? 74 : 60) + 'px"><span class="small">' + k.nr + '</span> ' + esc(k.name) + '</td><td></td>' + h0 + '<td class="small">' + (gl ? nf1.format(kv / gl * 100) + ' %' : '') + '</td>' + h1 + '<td class="small ' + cls(kv - k1, gut) + '">' + sg(kv - k1) + '</td>' + h2 + '<td class="small ' + cls(kv - k2, gut) + '">' + sg(kv - k2) + '</td></tr>';
      });
    });
    const bwaHinweis = BX.fehler.length ? '<div class="hint wn" style="margin-bottom:10px">Die BWA des Branchenpakets passt nicht zum Kontenplan; Delta zeigt die Standard-BWA. Grund: ' + esc(BX.fehler.slice(0, 3).join('; ')) + '</div>' : '';
    return { title: 'BWA', crumb: 'Betriebswirtschaftliche Auswertung aus der SuSa' + (BX.paket ? ' · Zeilen des Pakets „' + esc(PK().name || '') + '“' : '') + ' · Klick auf ▸ zeigt Konten, Klick auf einen Wert die Herkunft, auf den Kontowert die Buchungen',
      right: select('bwaMonat', M.filter((m, j) => j <= iIst && j >= JI(Y0, 1)).map((m) => [m.key, m.lang]).reverse(), S.bwaMonat, 'Monat') + pills('bwaModus', [['einzel', 'Einzelmonat'], ['kum', 'Kumuliert']], S.bwaModus),
      html: bwaHinweis + '<div class="card"><div class="hd" style="justify-content:flex-start;gap:10px"><span class="small">1. Vergleich</span>' + select('v1', [['vm', 'Vormonat'], ['vj', 'Vorjahresmonat'], ['plan', 'Plan']], S.v1) + '<span class="small">2. Vergleich</span>' + select('v2', [['vm', 'Vormonat'], ['vj', 'Vorjahresmonat'], ['plan', 'Plan']], S.v2) + '</div><div class="tbox"><table class="t"><thead><tr><th class="l">Bezeichnung</th><th></th><th>' + M[i].kurz + (kum ? ' kum.' : '') + '</th><th>% GL</th><th>' + l1 + '</th><th>Differenz</th><th>' + l2 + '</th><th>Differenz</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' };
  };

  V.prognose = () => {
    const y = S.prgJahr, ms = M.map((m, j) => [m, j]).filter(([m]) => m.y === y);
    let rows = '';
    const j0 = ms[0][1], j1 = ms[ms.length - 1][1];
    BWAZ().zeilen.forEach(({ key, name, art, dir, ebene }) => {
      const vals = ms.map(([m, j]) => (j <= iIst ? bwaW(key, j, 'ist') : bwaW(key, j, 'plan')));
      if (art === 'q') { const pr = wertSpanne(key, j0, j1, 'fc'), plq = wertSpanne(key, j0, j1, 'plan'); rows += '<tr class="pq"><td class="l"><span style="display:inline-block;width:17px"></span>' + esc(name) + '</td>' + vals.map((v, n) => '<td class="' + (ms[n][1] > iIst ? 'fc' : '') + '">' + fq(v) + '</td>').join('') + '<td class="click" data-act="herkunft" data-k="' + key + '" data-art="fc" data-von="' + j0 + '" data-bis="' + j1 + '"><b>' + fq(pr) + '</b></td><td>' + fq(plq) + '</td><td class="' + cls(pr - plq, dir >= 0) + '">' + fpp(pr - plq) + '</td></tr>'; return; }
      const pl = sum(ms.map(([m, j]) => bwaW(key, j, 'plan')));
      const open = S.prgOpen[key];
      rows += '<tr class="' + (art === 's' ? 's' : '') + (open ? ' open' : '') + '"><td class="l">' + (ebene ? '<span style="display:inline-block;width:14px"></span>' : '') + (art === 's' ? '<span style="display:inline-block;width:17px"></span>' : tog(open, 'treetog" data-o="prgOpen" data-p="' + key)) + esc(name) + '</td>' + vals.map((v, n) => '<td class="' + (ms[n][1] > iIst ? 'fc' : '') + '">' + te(v) + '</td>').join('') + '<td><b>' + te(sum(vals)) + '</b></td><td>' + te(pl) + '</td><td class="' + cls(sum(vals) - pl, dir >= 0) + '">' + sg((sum(vals) - pl) / 1000) + '</td></tr>';
      if (open && art !== 's') zeileKonten(key).forEach((k) => {
        const kv = ms.map(([m, j]) => (j <= iIst ? k.ist[j] : k.plan[j]) || 0), kp = sum(ms.map(([m, j]) => k.plan[j] || 0));
        rows += '<tr><td class="l" style="padding-left:' + (ebene ? 56 : 42) + 'px"><span class="small">' + k.nr + '</span> ' + esc(k.name) + '</td>' + ms.map(([m, j], n) => (j <= iIst ? '<td class="click" data-act="kbuch" data-nr="' + k.nr + '" data-von="' + j + '" data-bis="' + j + '" data-art="ist">' + te(kv[n]) + '</td>' : '<td class="fc small">' + te(kv[n]) + '</td>')).join('') + '<td class="click" data-act="kbuch" data-nr="' + k.nr + '" data-von="' + ms[0][1] + '" data-bis="' + ms[ms.length - 1][1] + '" data-art="fc"><b>' + te(sum(kv)) + '</b></td><td class="small">' + te(kp) + '</td><td class="small ' + cls(sum(kv) - kp, dir >= 0) + '">' + sg((sum(kv) - kp) / 1000) + '</td></tr>';
      });
    });
    return { title: 'Prognose-BWA', crumb: 'Ist-Monate plus Plan bis Jahresende = Hochrechnung · in ' + TW() + ' · ▸ zeigt Konten · Klick auf einen Ist-Wert zeigt die Buchungen', right: pills('prgJahr', [[Y0, String(Y0)], [Y0 + 1, String(Y0 + 1)]], y),
      html: '<div class="card"><div class="tbox"><table class="t"><thead><tr><th class="l">Bezeichnung</th>' + ms.map(([m, j]) => '<th>' + m.kurz + '<div style="font-weight:400;font-size:10px">' + (j <= iIst ? 'Ist' : 'Plan') + '</div></th>').join('') + '<th>Prognose</th><th>Plan</th><th>Δ</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' +
        '<div class="card"><div class="hd"><h2>Operative Daten zur Prognose</h2><a href="#/betrieb">Datenreihen verwalten</a></div><p class="sub" style="margin:0">Mengen und Stunden aus dem ERP laufen hier als eigene Zeilen mit, damit Umsatz je Stück oder Material je Stück neben der BWA sichtbar sind.</p></div>' };
  };

  V.bilanz = () => {
    const d = data(), i = D.idx(S.bilMonat), b = d.bilanz[i], vm = d.bilanz[i - 1], vj = d.bilanz[D.idx((M[i].y - 1) + '-12')];
    const zeilen = [['h', 'Aktiva'], ['anlage', 'A. Anlagevermögen'], ['vorr', 'B. I. Vorräte'], ['ford', 'B. II. Forderungen aus Lieferungen und Leistungen'], ['sonstVG', 'B. II. Sonstige Vermögensgegenstände'], ['liquide', 'B. IV. Kasse und Bankguthaben'], ['s:aktiva', 'Summe Aktiva'],
      ['h', 'Passiva'], ['ek', 'A. Eigenkapital (inkl. vorläufigem Ergebnis)'], ['erg', '   davon Ergebnis laufendes Jahr'], ['rst', 'B. Rückstellungen'], ['bankv', 'C. Verbindlichkeiten ggü. Kreditinstituten (Darlehen)'], ['kk', 'C. Kontokorrent in Anspruch genommen'], ['vll', 'C. Verbindlichkeiten aus Lieferungen und Leistungen'], ['sonstV', 'C. Sonstige Verbindlichkeiten'], ['s:passiva', 'Summe Passiva']];
    const rows = zeilen.map(([k, n]) => { if (k === 'h') return '<tr class="h"><td class="l" colspan="6">' + n + '</td></tr>'; const key = k.replace('s:', ''); const v = b[key], a = vm[key], c = vj[key]; const c2 = (inhalt, cls, j) => '<td class="click' + (cls ? ' ' + cls : '') + '" data-act="bil" data-k="' + key + '" data-i="' + j + '">' + inhalt + '</td>';
      return '<tr class="' + (k.startsWith('s:') ? 's' : '') + '"><td class="l click" data-act="bil" data-k="' + key + '" data-i="' + i + '">' + n + '</td>' + c2(eur(v), '', i) + c2(eur(a), 'small', i - 1) + '<td>' + sg(v - a) + '</td>' + c2(eur(c), 'small', D.idx((M[i].y - 1) + '-12')) + '<td>' + sg(v - c) + '</td></tr>'; }).join('');
    return { title: 'Bilanz', crumb: 'Unterjährige Bilanz zum Monatsende · vorläufig, ohne Abschlussbuchungen', right: select('bilMonat', M.filter((m, j) => j <= iIst && j >= JI(Y0, 1)).map((m) => [m.key, m.lang]).reverse(), S.bilMonat, 'Monat'),
      html: '<div class="card"><div class="tbox"><table class="t"><thead><tr><th class="l">Position</th><th>' + M[i].kurz + '</th><th>Vormonat</th><th>Δ</th><th>31.12.' + (M[i].y - 1) + '</th><th>Δ</th></tr></thead><tbody>' + rows + '</tbody></table></div><p class="small">Die Bilanz fasst die Bestandskonten der Summen- und Saldenliste zusammen. Klick auf eine Position zeigt ihre Konten und den Verlauf. Die unterjährige Bilanz ist vorläufig. Abschreibungen, Abgrenzungen und Rückstellungen stehen erst nach dem Jahresabschluss endgültig fest.</p></div>' };
  };

  // Kennzahlen: Berechnung aus dem Modell
  function kennzahlen(i, basis) {
    const d = data(), b = d.bilanz[i];
    const W = (key, art) => { let s = 0; for (let j = i - basis + 1; j <= i; j++) s += bwaW(key, j, art); return s; };
    const tage = 30.4 * basis;
    const out = [];
    // Vergleichswerte, Zielbereich und feste Planwerte je Branchenpaket (PK().kz) überschreiben den Standard
    const KZO = PK().kz || {};
    const add = (id, name, ber, ist, plan, bra, ziel, u, dez, dir, formel, text, potArt, potenzial, extra) => {
      const o = KZO[id] || {};
      if (o.plan != null) plan = o.plan; if (o.bra !== undefined) bra = o.bra; if (o.ziel) ziel = o.ziel;
      out.push(Object.assign({ id, name: o.name || name, ber, v: ist, plan, bra, ziel, dir, formel, text, potArt, potenzial: potenzial || 0, reaktion: o.reaktion || REAKTION[id],
        txt: (v) => (v == null || !isFinite(v) ? '–' : (dez === 0 ? nf0.format(v) : dez === 2 ? nf2.format(v) : nf1.format(v)).replace('-', '−') + u) }, extra || {}));
    };
    const q = (a, bb) => (bb ? a / bb * 100 : NaN);
    const ums = W('ums', 'ist'), gl = W('gl', 'ist'), glp = W('gl', 'plan');
    add('roh', 'Rohertragsmarge', 'erg', q(W('roh', 'ist'), gl), q(W('roh', 'plan'), glp), 45.2, [44, 52], ' %', 1, 1, 'Rohertrag / Gesamtleistung × 100', 'Anteil der Gesamtleistung, der nach Materialaufwand bleibt.', 'Ergebnis');
    add('ebitda', 'EBITDA-Marge', 'erg', q(W('ebitda', 'ist'), gl), q(W('ebitda', 'plan'), glp), 11.8, [10, 16], ' %', 1, 1, 'EBITDA / Gesamtleistung × 100', 'Operatives Ergebnis vor Abschreibungen, Zinsen und Steuern.', 'Ergebnis');
    add('ebit', 'EBIT-Marge', 'erg', q(W('ebit', 'ist'), gl), q(W('ebit', 'plan'), glp), 8.1, [6, 12], ' %', 1, 1, 'EBIT / Gesamtleistung × 100', 'Betriebsergebnis im Verhältnis zur Leistung.', 'Ergebnis');
    add('mat', 'Materialquote', 'erg', q(W('mat', 'ist'), gl), q(W('mat', 'plan'), glp), 50.3, [45, 52], ' %', 1, -1, 'Materialaufwand / Gesamtleistung × 100', 'Material und Fremdleistungen im Verhältnis zur Leistung.', 'Ergebnis');
    add('pkq', 'Personalkostenquote', 'erg', q(W('pers', 'ist'), gl), q(W('pers', 'plan'), glp), 31.5, [25, 33], ' %', 1, -1, 'Personalkosten / Gesamtleistung × 100', 'Personalkosten im Verhältnis zur Leistung.', 'Ergebnis');
    const bU = brutto('ums', i - basis + 1, i), bM = brutto('mat', i - basis + 1, i);
    const dso = b.ford / bU.wert * tage, dio = b.vorr / W('mat', 'ist') * tage, dpo = b.vll / bM.wert * tage;
    add('dso', 'Debitorenlaufzeit', 'bil', dso, 55, 52, [30, 55], ' Tage', 0, -1, 'Forderungen aus LuL / Umsatz brutto × Tage; brutto je Erlöskonto mit dessen Umsatzsteuersatz', 'Wie lange Kunden im Schnitt bis zur Zahlung brauchen.', 'Liquidität', isFinite(dso) ? Math.max(0, (dso - 52) / tage * bU.wert) : 0);
    add('dio', 'Lagerdauer', 'bil', dio, 70, 68, [40, 70], ' Tage', 0, -1, 'Vorräte / Materialaufwand × Tage', 'Reichweite der Vorräte.', 'Liquidität', Math.max(0, (dio - 68) / tage * W('mat', 'ist')));
    add('dpo', 'Kreditorenlaufzeit', 'bil', dpo, 35, 38, [25, 45], ' Tage', 0, -1, 'Verbindlichkeiten aus LuL / Materialaufwand brutto × Tage; brutto je Materialkonto mit dessen Umsatzsteuersatz', 'Wie lange das Unternehmen Lieferanten im Schnitt bezahlt. Kürzer ist besser: Skonto wird genutzt, Lieferanten bleiben verlässlich. Eine steigende Laufzeit kann auf knappe Liquidität hindeuten (siehe Frühwarnung).', 'Liquidität');
    add('ccc', 'Cash Conversion Cycle', 'bil', dso + dio - dpo, 90, 82, [40, 90], ' Tage', 0, -1, 'Debitorenlaufzeit + Lagerdauer − Kreditorenlaufzeit', 'Tage zwischen Zahlung an Lieferanten und Geldeingang vom Kunden.', 'Liquidität');
    add('ekq', 'Eigenkapitalquote', 'bil', q(b.ek, b.aktiva), 39, 36.2, [30, 50], ' %', 1, 1, 'Eigenkapital / Bilanzsumme × 100', 'Anteil des Eigenkapitals am Gesamtkapital.', 'Bilanz');
    add('liq2', 'Liquidität 2. Grades', 'liq', q(b.liquide + b.ford + b.sonstVG, b.vll + b.sonstV * 0.6 + b.kk), 120, 125, [100, 150], ' %', 0, 1, '(Liquide Mittel + kurzfristige Forderungen) / kurzfristige Verbindlichkeiten × 100', 'Deckung der kurzfristigen Verbindlichkeiten.', 'Liquidität');
    const cfJahr = (W('jue', 'ist') + W('afa', 'ist')) * 12 / basis;
    add('dvg', 'Dynamischer Verschuldungsgrad', 'liq', (b.bankv + b.kk - b.liquide) / cfJahr, 2.5, 3.4, [0, 3.5], ' Jahre', 1, -1, '(Bankverbindlichkeiten − liquide Mittel) / Cashflow (Jahreswert)', 'In wie vielen Jahren die Nettoschulden aus dem Cashflow getilgt wären.', 'Bank');
    add('zdg', 'Zinsdeckungsgrad', 'liq', W('ebit', 'ist') / W('zins', 'ist'), W('ebit', 'plan') / W('zins', 'plan'), 7.1, [5, 50], ' x', 1, 1, 'EBIT / Zinsaufwand', 'Wie oft das Betriebsergebnis die Zinsen deckt.', 'Bank');
    add('kdf', 'Auslastung Kapitaldienstfähigkeit', 'rat', (STR().tilgung * 12 * md().faktor + W('zins', 'ist') * 12 / basis) / (W('ebitda', 'ist') * 12 / basis) * 100, 60, 55, [0, 60], ' %', 0, -1, '(Tilgung + Zinsen) / EBITDA × 100, Jahreswerte', 'Wie viel des operativen Ergebnisses der Schuldendienst bindet.', 'Bank');
    // Branchenkennzahlen des Pakets: Formeln über Datenreihen, BWA-Zeilen und Konten (pakete.js), Plan = dieselbe Formel auf Planwerten
    const B = d.betrieb;
    kzListe().forEach((kd) => {
      const a = B.kennzahl(kd, i, basis, 'ist').v, p = kd.planFix != null ? kd.planFix : B.kennzahl(kd, i, basis, 'plan').v;
      add(kd.id, kd.name, 'fer', a, p, kd.bra, kd.ziel, einh(kd.einheit), kd.dez, kd.dir, kd.worte, kd.text, kd.potArt, kd.pot ? kd.pot * md().faktor : 0, { pk: kd, reaktion: kd.reaktion, quelle: PK().quelle });
    });
    out.forEach((x) => { if (!x.potenzial && x.bra != null && x.potArt === 'Ergebnis' && x.ber === 'erg') { const gap = (x.bra - x.v) * x.dir; x.potenzial = gap > 0 ? gap / 100 * W('gl', 'ist') * 12 / basis : 0; } });
    return out;
  }

  const REAKTION = {
    roh: 'Materialpreise, Ausschuss und Produktmix gegen Plan prüfen.', ebitda: 'Rohertrag, Personal- und Sachkosten einzeln gegen Plan zerlegen.',
    ebit: 'Rohertrag, Personal-, Sach- und Abschreibungsaufwand einzeln gegen Plan zerlegen.', mat: 'Stahlpreise und Ausschuss als Treiber trennen.',
    pkq: 'Umsatzeffekt, Mehrstunden und Tarifeffekte trennen.', dso: 'Überfällige Forderungen mit dem Vertrieb durchgehen und aktiv einfordern.',
    dio: 'Langsamdreher und Sicherheitsbestände prüfen.', dpo: 'Zahlungsziele bei Lieferanten nutzen, Skonto gegenrechnen.',
    ccc: 'Forderungen, Bestand und Zahlungsziele einzeln prüfen.', ekq: 'Ausschüttungen und Finanzierung der Investitionen abstimmen.',
    liq2: 'Forderungseinzug und kurzfristige Finanzierung prüfen.', dvg: 'Tilgungsplan und Investitionen mit der Bank abstimmen.',
    zdg: 'Zinsbindung und Umschuldung prüfen.', kdf: 'Vor der nächsten Investition den Finanzierungsplan abstimmen.',
    oee: 'Stillstände und Rüstzeiten an der Engpassanlage auswerten.', aus: 'Fehlerarten nach Linie und Artikel auswerten, Sofortmaßnahme festlegen.',
    lt: 'Terminverzug nach Ursache trennen: Material, Kapazität, Planung.', prod: 'Stillstände, Rüstaufwand und Personaleinsatz prüfen.'
  };
  const AMPEL = { gut: ['im Plan', '#176350', '#176350'], warn: ['beobachten', '#B07A12', '#8A5A00'], krit: ['handeln', '#B3211A', '#B3211A'] };
  // Plan außerhalb des Zielbereichs (29.12.2026): dezent markiert, die Ampel bleibt allein gegen den Plan
  const planAus = (k) => !!(k.ziel && isFinite(k.plan) && (k.plan < k.ziel[0] || k.plan > k.ziel[1]));
  const planMarke = (k) => (planAus(k) ? ' <span class="planaus" title="Der Plan liegt außerhalb des Zielbereichs ' + k.txt(k.ziel[0]) + ' – ' + k.txt(k.ziel[1]) + '">außerhalb Ziel</span>' : '');
  const bewerte = (k) => { const abw = isFinite(k.plan) && k.plan ? (k.v - k.plan) / Math.abs(k.plan) * 100 * k.dir : 0; return Object.assign({}, k, { abw, st: abw < -8 ? 'krit' : abw < -2 ? 'warn' : 'gut' }); };
  // Kommentare: [Zeitpunkt, Benutzer, Text, Datenstand]. Ein Import überschreibt nichts; ältere Datenstände werden archiviert angezeigt.
  let KOMM; try { KOMM = JSON.parse(localStorage.getItem('delta-kommentare-2')) || null; } catch (e) { KOMM = null; }
  const KOMM_MUSTER = () => Z.verschiebe({
    'mm:aus': [['03.11.2026 08:40', 'Patrick', 'Charge Vormaterial mit Maßabweichung, Reklamation beim Lieferanten läuft.', '2026-10'], ['06.10.2026 14:20', 'Lisa Vogt', 'Ausschuss an Linie 2 nach Werkzeugwechsel gestiegen. Rüstprotokolle der letzten vier Wochen angefordert, Termin mit der Fertigungsleitung am 12.10.', '2026-09'], ['08.09.2026 09:05', 'Patrick', 'Neue Schweißvorrichtung läuft ein. Ausschuss soll ab Oktober wieder unter 2,5 % liegen.', '2026-08']],
    'mm:mat': [['12.11.2026 14:05', 'Patrick', 'Stahlzuschlag seit Oktober. Preisweitergabe mit dem Vertrieb klären.', '2026-10']],
    'mm:ebitda': [['07.10.2026 16:10', 'Patrick', 'EBITDA-Marge im September über Plan wegen Einmalauftrag Nordic Crane. Kein Dauereffekt.', '2026-09']]
  });
  if (!KOMM) KOMM = KOMM_MUSTER();
  else if (musterNeu) { Object.entries(KOMM_MUSTER()).forEach(([k, v]) => { if (!KOMM[k]) KOMM[k] = v; }); try { localStorage.setItem('delta-kommentare-2', JSON.stringify(KOMM)); } catch (e) {} }   // neuer Datenstand: Musterkommentare neu
  const kommSpeichern = () => { try { localStorage.setItem('delta-kommentare-2', JSON.stringify(KOMM)); } catch (e) {} };
  const STAND = () => M[iIst].key;
  const standName = (key) => 'SuSa ' + M[D.idx(key)].kurz;
  const kommAktuell = (id) => (KOMM[S.mandant + ':' + id] || []).filter((c) => (c[3] || STAND()) === STAND());
  function kpiExtra(k) {
    const b = bewerte(k), a = AMPEL[b.st], liste = KOMM[S.mandant + ':' + k.id] || [], akt = liste.filter((c) => (c[3] || STAND()) === STAND()), alt = liste.filter((c) => c[3] && c[3] !== STAND());
    return '<h2 style="font-size:13px;margin:18px 0 8px">Bewertung gegen Plan</h2><table class="t"><tr><td class="l">Status</td><td><span class="ampel"><i style="background:' + a[1] + '"></i><b style="color:' + a[2] + '">' + a[0] + '</b> · ' + sg(b.abw, nf1.format) + ' %</span></td></tr>' +
      '<tr><td class="l">Richtung</td><td style="white-space:normal">' + (k.dir > 0 ? 'höher ist besser' : k.dir < 0 ? 'niedriger ist besser' : 'ohne Richtung') + '</td></tr>' +
      '<tr><td class="l">Grenzen</td><td style="white-space:normal">beobachten ab 2 %, handeln ab 8 % ungünstiger Abweichung zum Plan; der Zielbereich steht getrennt daneben</td></tr>' +
      '<tr><td class="l">Erste Reaktion</td><td style="white-space:normal">' + (k.reaktion || '–') + '</td></tr></table>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Kommentare <span class="small" style="font-weight:400">· Datenstand ' + standName(STAND()) + '</span></h2>' + (akt.length ? akt.map((c) => '<div class="kom">' + esc(c[2]) + ' <span class="small">· ' + esc(c[1]) + ', ' + c[0] + '</span></div>').join('') : '<p class="small">Noch keine Kommentare zum aktuellen Datenstand.</p>') +
      '<label class="small" for="kom-txt" style="display:block;margin:10px 0 4px">Neuer Kommentar zur Abweichung</label><textarea id="kom-txt" class="eingabe" rows="3"></textarea>' +
      '<div style="margin-top:8px"><button class="btn" data-act="kommentar" data-id="' + k.id + '">Kommentar speichern</button></div>' +
      (alt.length ? '<details class="arch"><summary>Kommentare vor dem letzten Import (' + alt.length + ')</summary>' +
        [...new Set(alt.map((c) => c[3]))].sort().reverse().map((st) => '<div class="arch-stand">Datenstand ' + standName(st) + '</div>' + alt.filter((c) => c[3] === st).map((c) => '<details class="kom-alt"><summary><span>' + c[0].slice(0, 10) + ' · ' + esc(c[1]) + '</span><span class="kurz">' + esc(c[2].length > 60 ? c[2].slice(0, 60) + ' …' : c[2]) + '</span></summary><div class="kom">' + esc(c[2]) + ' <span class="small">· ' + esc(c[1]) + ', ' + c[0] + '</span></div></details>').join('')).join('') +
        '<p class="small" style="margin:8px 0 0">Kommentare bleiben bei neuen Importen erhalten und sind dem Datenstand zugeordnet, zu dem sie geschrieben wurden.</p></details>' : '');
  }
  function ampelKarte() {
    const bew = kennzahlen(iIst, 1).filter((k) => isFinite(k.v) && isFinite(k.plan)).map(bewerte);
    const n = (s) => bew.filter((k) => k.st === s).length;
    const BER = [['erg', 'Ergebnis', 'Sind Marge und Kosten im Plan?'], ['liq', 'Liquidität', 'Reicht die Liquidität, ist der Kapitaldienst tragbar?'], ['bil', 'Bilanz und Working Capital', 'Wie viel Kapital binden Forderungen und Bestand?'], ['rat', 'Bank und Rating', 'Wie sieht die Bank das Unternehmen?'], ['fer'].concat(GRUPPE())];
    const dot = (s) => '<i style="background:' + AMPEL[s][1] + '"></i>';
    const zeile = (k) => '<button class="fz" data-act="kpi" data-id="' + k.id + '">' + dot(k.st) + '<span>' + trenn(k.name) + '</span><b>' + k.txt(k.v) + '</b><em style="color:' + AMPEL[k.st][2] + '">' + sg(k.abw, nf1.format) + ' %</em></button>';
    const top = bew.filter((k) => k.st !== 'gut').sort((x, y) => x.abw - y.abw).slice(0, 6);
    return '<div class="row"><div class="card" style="flex:3 1 560px;min-width:0"><div class="hd"><h2>Ampel je Steuerungsfeld</h2><span class="small ampel">' + bew.length + ' Kennzahlen · ' + dot('krit') + n('krit') + ' handeln · ' + dot('warn') + n('warn') + ' beobachten · ' + dot('gut') + n('gut') + ' im Plan · gegen Plan, ' + M[iIst].lang + '</span></div><div class="felder">' +
      BER.map((b) => { const ks = bew.filter((k) => k.ber === b[0]); return ks.length ? '<div class="feld"><div class="feld-kopf"><b>' + b[1] + '</b><span class="small">' + b[2] + '</span></div>' + ks.map(zeile).join('') + '</div>' : ''; }).join('') + '</div></div>' +
      '<div class="card" style="flex:2 1 340px;min-width:0"><div class="hd"><h2>Handlungsbedarf</h2><span class="small">nach Schwere · Klick zeigt Detail und Kommentare</span></div>' +
      (top.length ? top.map((k) => '<button class="hb" data-act="kpi" data-id="' + k.id + '">' + dot(k.st) + '<span class="hb-n">' + trenn(k.name) + '</span><span class="hb-w"><b>' + k.txt(k.v) + '</b> <em style="color:' + AMPEL[k.st][2] + '">' + sg(k.abw, nf1.format) + ' %</em></span><span class="hb-r">' + (k.reaktion || k.text) + (kommAktuell(k.id).length ? ' · <span style="color:var(--bronze)">' + kommAktuell(k.id).length + ' Kommentar' + (kommAktuell(k.id).length > 1 ? 'e' : '') + '</span>' : '') + '</span></button>').join('') : '<p class="small">Alle Kennzahlen im Plan.</p>') + '</div></div>';
  }

  function partnerJahr(nrs, von, bis) {
    const d = data(), g = {};
    nrs.forEach((nr) => { const k = d.konten[nr]; if (!k) return; for (let j = von; j <= bis; j++) (k.buchungen[M[j].key] || []).forEach((b) => { const p = b.partner || b.text.replace('Rechnung ', ''); g[p] = (g[p] || 0) + b.betrag; }); });
    return g;
  }
  function partnerKarte() {
    const KU = kontenNr('ums'), LI = kontenNr('mat');
    const kunden = S.kuli !== 'lief';
    const kopf = '<div class="hd"><h2>Kunden und Lieferanten</h2>' + pills('kuli', [['kunden', 'Kunden'], ['lief', 'Lieferanten']], kunden ? 'kunden' : 'lief') + '</div>';
    if (!buchOk()) return '<div class="card">' + kopf + sperre() + '</div>';
    const von = JI(Y0, 1), vjVon = JI(Y0 - 1, 1), vjBis = iIst - 12;
    const jahr = partnerJahr(kunden ? KU : LI, von, iIst), vj = partnerJahr(kunden ? KU : LI, vjVon, vjBis);
    const ges = sum(Object.values(jahr)) || 1;
    const offen = {}; zahlungen().filter((e) => e.quelle.startsWith('Offener')).forEach((e) => { offen[e.partner] = (offen[e.partner] || 0) + e.betrag; });
    const rows = Object.entries(jahr).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const top5 = sum(rows.slice(0, 5).map((r) => r[1])) / ges * 100;
    return '<div class="card">' + kopf + '<p class="small" style="margin:0 0 8px">' + (kunden ? 'Umsatz' : 'Einkaufsvolumen') + ' Jan–' + M[iIst].kurz + ' aus Einzelbuchungen · die fünf größten ' + (kunden ? 'Kunden' : 'Lieferanten') + ' stehen für ' + p1(top5) + ' · offene Posten aus OPOS · ' + (kunden ? 'Auftragsbestand' : 'offene Bestellungen') + ' aus ERP · Klick auf einen Namen zeigt die Monate</p><div class="tbox"><table class="t"><thead><tr><th class="l">' + (kunden ? 'Kunde' : 'Lieferant') + '</th><th class="l">Standort</th><th class="l">Branche</th><th>' + (kunden ? 'Umsatz' : 'Einkauf') + ' lfd. Jahr</th><th>Anteil</th><th>ggü. Vorjahr</th><th>' + (kunden ? 'offene Forderungen' : 'offene Verbindlichkeiten') + '</th><th>' + (kunden ? 'Auftragsbestand' : 'offene Bestellungen') + '</th><th class="l">nächste Lieferung</th></tr></thead><tbody>' +
      rows.map(([p, v]) => { const st = D.PARTNER_STAMM[p] || ['–', '', '–', 0, '–'], vv = vj[p] || 0, dv = vv ? (v - vv) / Math.abs(vv) * 100 : NaN;
        return '<tr><td class="l click" data-act="partner" data-p="' + esc(p) + '"><b>' + esc(p) + '</b></td><td class="l">' + st[0] + (st[1] ? ' (' + st[1] + ')' : '') + '</td><td class="l small">' + st[2] + '</td><td>' + eur(v) + '</td><td>' + p1(v / ges * 100) + '</td><td class="' + (isFinite(dv) ? cls(dv, kunden) : '') + '">' + (isFinite(dv) ? sg(dv, nf1.format) + ' %' : '–') + '</td><td>' + (offen[p] ? eur(Math.abs(offen[p])) : '–') + '</td><td>' + (st[3] ? eur(st[3]) : '–') + '</td><td class="l">' + st[4] + '</td></tr>'; }).join('') +
      '</tbody></table></div></div>';
  }
  function partnerDrawer(p) {
    const kunde = !!partnerJahr(kontenNr('ums'), JI(Y0, 1), iIst)[p];
    const nrs = kunde ? kontenNr('ums') : kontenNr('mat');
    const ms = []; for (let j = iIst - 11; j <= iIst; j++) ms.push([j, partnerJahr(nrs, j, j)[p] || 0]);
    const mx = Math.max(...ms.map((x) => Math.abs(x[1])), 1), st = D.PARTNER_STAMM[p];
    const ops = zahlungen().filter((e) => e.partner === p && e.quelle.startsWith('Offener'));
    drawer(esc(p), (st ? st[2] + ' · ' + st[0] + ' (' + st[1] + ')' : '') + ' · ' + (kunde ? 'Kunde' : 'Lieferant'),
      '<h2 style="font-size:13px;margin:0 0 8px">' + (kunde ? 'Umsatz' : 'Einkauf') + ' der letzten 12 Monate</h2><div class="mbalken">' + ms.map(([j, v]) => '<div class="mb" title="' + M[j].lang + ': ' + eur(v) + '"><i style="height:' + Math.max(2, Math.abs(v) / mx * 70) + 'px"></i><span>' + M[j].kurz.slice(0, 3) + '</span></div>').join('') + '</div>' +
      '<table class="t"><tr><td class="l">Summe 12 Monate</td><td>' + eur(sum(ms.map((x) => x[1]))) + '</td></tr><tr><td class="l">' + (kunde ? 'Auftragsbestand' : 'Offene Bestellungen') + ' (ERP)</td><td>' + (st && st[3] ? eur(st[3]) : '–') + '</td></tr><tr><td class="l">Nächster Liefertermin</td><td>' + (st ? st[4] : '–') + '</td></tr></table>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Offene Posten</h2>' + (ops.length ? '<table class="t"><thead><tr><th class="l">Beleg</th><th class="l">Fällig</th><th>Betrag</th></tr></thead><tbody>' + ops.map((e) => '<tr><td class="l">' + esc(e.text.split(' · ').slice(1).join(' · ')) + (e.ueberfaellig ? ' <span class="badge rt">überfällig</span>' : '') + '</td><td class="l">' + e.faellig.split('-').reverse().join('.') + '</td><td class="' + (e.betrag < 0 ? 'neg' : 'pos') + '">' + eur2(e.betrag) + '</td></tr>').join('') + '<tr class="s"><td class="l" colspan="2">Summe</td><td>' + eur2(sum(ops.map((e) => e.betrag))) + '</td></tr></tbody></table>' : '<p class="small">Keine offenen Posten.</p>'));
  }

  V.kennzahlen = () => {
    const i = iIst, ks = kennzahlen(i, S.kzBasis);
    const list = ks.filter((k) => (S.kzBer === 'fav' ? favs()[k.id] : k.ber === S.kzBer));
    const card = (k) => {
      const ref = S.kzRef === 'plan' ? k.plan : S.kzRef === 'bra' ? k.bra : null;
      const inZiel = k.v >= k.ziel[0] && k.v <= k.ziel[1];
      const abw = ref != null ? (k.v - ref) / Math.abs(ref) * 100 * k.dir : 0;
      const st = S.kzRef === 'ziel' ? (inZiel ? 'gut' : 'krit') : abw < -8 ? 'krit' : abw < -2 ? 'warn' : 'gut';
      const col = st === 'gut' ? '#176350' : st === 'warn' ? '#B07A12' : '#B3211A';
      const mx = Math.max(k.ziel[1] * 1.3, k.v * 1.15, (ref || 0) * 1.15) || 1;
      return '<button class="kpi" data-act="kpi" data-id="' + k.id + '"><div style="display:flex;justify-content:space-between;gap:6px;width:100%"><span style="font-size:11.5px;font-weight:500;color:var(--ink2)">' + k.name + '</span><span data-act="fav" data-id="' + k.id + '" role="button" aria-label="Favorit" style="color:' + (favs()[k.id] ? '#795B42' : '#AEB6C4') + '">' + (favs()[k.id] ? '♥' : '♡') + '</span></div><span class="v">' + k.txt(k.v) + '</span>' +
        '<div class="bar" style="width:100%"><u style="left:' + (k.ziel[0] / mx * 100) + '%;width:' + ((k.ziel[1] - k.ziel[0]) / mx * 100) + '%"></u><i style="width:' + Math.min(100, Math.max(0, k.v) / mx * 100) + '%;background:' + col + '"></i>' + (ref != null ? '<b style="left:' + Math.min(99, ref / mx * 100) + '%"></b>' : '') + '</div>' +
        '<div class="small" style="display:flex;justify-content:space-between;gap:8px;width:100%"><span>' + (S.kzRef === 'plan' ? 'Plan ' + k.txt(k.plan) + planMarke(k) : S.kzRef === 'bra' ? 'Branche ' + k.txt(k.bra) : 'Ziel ' + k.txt(k.ziel[0]) + '–' + k.txt(k.ziel[1])) + '</span><b style="white-space:nowrap;color:' + col + '">' + (S.kzRef === 'ziel' ? (inZiel ? 'im Ziel' : 'außerhalb') : sg(abw, nf1.format) + ' %') + '</b></div></button>';
    };
    return { title: 'Kennzahlen', crumb: 'Stand ' + M[i].lang + ' · grünes Band = Zielbereich, Strich = Vergleichswert',
      right: select('kzBasis', [[1, 'Aktueller Monat'], [3, 'Letzte 3 Monate'], [6, 'Letzte 6 Monate'], [12, 'Letzte 12 Monate']], S.kzBasis, 'Berechnungsbasis') + pills('kzRef', [['plan', 'Plan'], ['bra', 'Branche'], ['ziel', 'Zielbereich']], S.kzRef),
      html: '<div class="card"><div class="hd">' + pills('kzBer', [['fav', 'Favoriten'], ['erg', 'Ergebnis'], ['liq', 'Liquidität'], ['bil', 'Bilanz und Working Capital'], ['rat', 'Bank und Rating'], ['fer', GRUPPE()[0]]], S.kzBer) + '<span class="small">Klick auf eine Kennzahl zeigt Formel, Verlauf und Zielbereich</span></div><div class="kpis">' + list.map(card).join('') + '</div></div>' };
  };

  function kpiDrawer(id) {
    const k = kennzahlen(kzI(), kzB()).find((x) => x.id === id);
    const verlauf = []; for (let j = kzI() - 11; j <= kzI(); j++) verlauf.push([M[j].kurz, kennzahlen(j, kzB()).find((x) => x.id === id).v]);
    const mx = Math.max(...verlauf.map((v) => v[1]), k.ziel[1]) * 1.1;
    drawer(k.name, 'Stand ' + M[kzI()].lang + ' · ' + k.txt(k.v), (HK.stapel.length ? '<button class="mini keep hk-zurueck" data-act="hkback">← zurück</button>' : '') + '<p class="sub" style="line-height:1.55">' + k.text + '</p>' +
      '<h2 style="font-size:13px;margin:16px 0 8px">Verlauf 12 Monate</h2><div style="display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;align-items:end;height:120px;border-bottom:1px solid var(--line);position:relative">' + verlauf.map((v) => '<div title="' + v[0] + ': ' + k.txt(v[1]) + '" style="height:' + Math.max(2, v[1] / mx * 116) + 'px;background:#55688C;border-radius:3px 3px 0 0"></div>').join('') + '</div><div style="display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px;font-size:9.5px;color:var(--mut);text-align:center">' + verlauf.map((v) => '<span>' + v[0].slice(0, 3) + '</span>').join('') + '</div>' +
      '<table class="t" style="margin-top:14px"><tr><td class="l">Ist</td><td>' + k.txt(k.v) + '</td></tr><tr><td class="l">Plan</td><td>' + k.txt(k.plan) + planMarke(k) + '</td></tr><tr><td class="l">Branchenmittel</td><td>' + k.txt(k.bra) + '</td></tr><tr><td class="l">Zielbereich (anpassbar)</td><td>' + k.txt(k.ziel[0]) + ' bis ' + k.txt(k.ziel[1]) + '</td></tr></table>' + (k.pk ? pkBlock(k) : '') + kpiExtra(k) +
      '<details class="fdet"><summary>Formeldetails</summary><table class="t"><tr><td class="l">Formel</td><td style="white-space:normal">' + k.formel + '</td></tr><tr><td class="l">Berechnungsbasis</td><td style="white-space:normal">' + (KZX ? (KZX.basis > 1 ? M[KZX.i - KZX.basis + 1].kurz + ' – ' + M[KZX.i].kurz + ' (' + KZX.basis + ' Monate, Controlling-Report)' : M[KZX.i].lang + ' (Controlling-Report)') : { 1: 'aktueller Monat', 3: 'letzte 3 Monate', 6: 'letzte 6 Monate', 12: 'letzte 12 Monate' }[kzB()] || kzB() + ' Monate') + ', Stand ' + M[kzI()].lang + '</td></tr><tr><td class="l">Datenquelle</td><td style="white-space:normal">' + (k.ber === 'fer' ? (k.quelle || 'Betriebsdaten (ERP/MES)') : 'Summen- und Saldenliste') + '</td></tr><tr><td class="l">Zielrichtung</td><td style="white-space:normal">' + (k.dir > 0 ? 'höher ist besser' : 'niedriger ist besser') + '</td></tr></table></details>');
  }

  // ---------- Planung in Delta: Delta ist führend (Vorgabe 06.12.2026) ----------
  // Der Plan entsteht in Delta. DATEV oder Agenda übernehmen ihn bei Bedarf über den Export; einen laufenden Plan-Import gibt es nicht.
  // Aufbau: Zeilen je Konto, darunter optional je KOST1/KOST2. BWA-Zeile = Summe ihrer Konten, Konto = „ohne KOST“ + KOST-Zeilen.
  // Budget = Plan: Das Budget einer Kostenstelle bzw. eines Projekts sind die KOST-Zeilen des Grundlage-Plans seines Jahres;
  // die Kostenart folgt aus dem Konto. Grundlage = je Jahr ein Plan im Hauptszenario; er speist Soll-Ist, Prognose-BWA und Liquidität.
  const PLAN_KEY = 'delta-plan-1', PJAHRE = [Y0, Y0 + 1, Y0 + 2], BUDJAHR = Y0;   // Planjahre folgen dem Jahr des letzten SuSa-Monats
  let PLS; try { PLS = JSON.parse(localStorage.getItem(PLAN_KEY)) || {}; } catch (e) { PLS = {}; }
  const pI0 = (y) => D.idx(y + '-01');
  const zk = (konto, k1, k2) => konto + '|' + (k1 || '') + '|' + (k2 || '');
  const ziffern = (s) => String(s == null ? '' : s).replace(/\D/g, '');
  const cent = (v) => Math.round(v * 100) / 100;
  const nullen = () => Array(12).fill(0);
  const mandObj = (m) => D.MANDANTEN.find((x) => x.id === m) || md();
  const pkbM = (m) => (D.paket(mandObj(m)) || {}).budget || ((D.PAKETE || {}).metall || {}).budget || { ka: {} };
  const rohCache = {};
  const roh = (m) => rohCache[m] || (rohCache[m] = D.baue(mandObj(m)));  // Musterdaten ohne Plan aus Delta, nur zum Anlegen der Musterpläne
  const GUV = D.BWA.filter((b) => b[2] === 'p').map((b) => b[0]);
  const ERLOES = ['ums', 'best', 'sbe'];
  // Betrag nach Gewichten auf Monate verteilen, centgenau, Rest im letzten Monat
  function verteile(betrag, gew) {
    const n = gew.length, sw = sum(gew.map(Math.abs)), c = Math.round(betrag * 100); let rest = c;
    return gew.map((g, j) => { const v = j === n - 1 ? rest : Math.round(c * (sw ? Math.abs(g) / sw : 1 / n)); rest -= v; return v / 100; });
  }
  // Anzeige auf ganze Beträge: Rundungsrest auf die letzte Zeile, damit die Summe dem angeklickten Wert entspricht
  const ganzMitRest = (vals, total) => { const r = vals.map((v) => Math.round(v)); if (r.length) r[r.length - 1] += Math.round(total) - sum(r); return r; };
  function planNeu(o) {
    return Object.assign({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), titel: '', jahr: BUDJAHR + 1, szen: 'haupt', status: 'entwurf', grund: false,
      quelle: { art: 'leer', text: 'leerer Plan' }, erstellt: { wer: ich().name, am: jetzt() }, frei: null, z: {}, meta: {}, verlauf: [] }, o || {});
  }
  // „ohne KOST“ = Kontoplan minus KOST-Zeilen. Übersteigen die KOST-Zeilen den Kontoplan, wächst der Plan des Kontos auf ihre Summe.
  function kostAbgleich(p) {
    const konten = {}; Object.values(p.z).forEach((z) => { if ((z.k1 || z.k2) && !z.inv) konten[z.konto] = 1; });
    Object.keys(konten).forEach((konto) => {
      const o = p.z[zk(konto)] || (p.z[zk(konto)] = { konto, k1: '', k2: '', w: nullen() });
      const V = sum(o.w), K = sum(Object.values(p.z).filter((z) => z.konto === konto && (z.k1 || z.k2)).map((z) => sum(z.w)));
      o.w = V > 0 ? verteile(Math.max(0, V - K), o.w) : nullen();
    });
  }
  // Musterbudgets als KOST-Zeilen in den Plan übernehmen (Budget = Plan)
  function budgetsInPlan(m, p) {
    const ka = pkbM(m).ka || {};
    ((BDATEN[m] || {}).budgets || []).forEach((b) => {
      const k1 = b.art === 'kst' ? ziffern(b.code) : ziffern(b.kost1), k2 = b.art === 'proj' ? ziffern(b.code) : '';
      Object.entries(b.sub).forEach(([kart, jahr]) => {
        const konto = (ka[kart] || [])[1] || '6300', key = zk(konto, k1, k2), w = verteile(jahr, b.w || Array(12).fill(1));
        const z = p.z[key] || (p.z[key] = Object.assign({ konto, k1, k2, w: nullen() }, +konto < 1000 ? { inv: 1 } : {}));
        w.forEach((v, j) => { z.w[j] = cent(z.w[j] + v); });
      });
    });
    kostAbgleich(p);
  }
  function planMuster(m, y) {
    const r = roh(m), i0 = pI0(y), alt = y === BUDJAHR;
    const p = planNeu({ id: 'b' + y, titel: 'Budget ' + y, jahr: y, status: alt ? 'frei' : 'entwurf', grund: true,
      quelle: { art: 'muster', text: alt ? 'Planung des Mandanten (Musterdaten)' : 'Hochrechnung ' + (y - 1) + ' mit Wachstum (Musterdaten)' },
      erstellt: { wer: 'Patrick', am: alt ? Z.vj('12.12.2025 10:02') : Z.vText('14.11.2026 09:15') }, frei: alt ? { wer: 'Thomas Krämer', am: Z.vj('15.12.2025 11:30') } : null });
    Object.values(r.konten).forEach((k) => { if (GUV.includes(k.zeile)) p.z[zk(k.nr)] = { konto: k.nr, k1: '', k2: '', w: k.plan.slice(i0, i0 + 12).map(cent) }; });
    if (alt && BDATEN[m]) budgetsInPlan(m, p);
    p.verlauf.push({ am: p.erstellt.am, wer: p.erstellt.wer, text: 'Plan „' + p.titel + '“ angelegt: ' + p.quelle.text });
    if (p.frei) p.verlauf.unshift({ am: p.frei.am, wer: p.frei.wer, text: 'Plan freigegeben und gesperrt' });
    // Beispiel einer Änderung im Entwurf: Energie ab September +8 % (neuer Versorgervertrag)
    const e = p.z[zk('5190')];
    if (!alt && e) { const keys = []; [8, 9, 10, 11].forEach((j) => { const von = e.w[j]; e.w[j] = cent(von * 1.08); p.meta[zk('5190') + ':' + j] = { von, wer: 'Patrick', am: Z.vText('28.11.2026 16:42') }; keys.push(zk('5190')); });
      p.verlauf.unshift({ am: Z.vText('28.11.2026 16:42'), wer: 'Patrick', text: '5190 ' + (r.konten['5190'] || {}).name + ' Sep–Dez +8 % (neuer Versorgervertrag)', keys: [zk('5190')] }); }
    return p;
  }
  function planStand(m) {
    const k = m || S.mandant;
    if (!PLS[k]) PLS[k] = { plaene: [BUDJAHR, BUDJAHR + 1].map((y) => planMuster(k, y)) };
    // Teilpläne Investitionen und Finanzierung (auch für Pläne aus einem früheren Stand), Jahr für Jahr wegen der Darlehen
    PLS[k].plaene.filter((p) => !p.inv).sort((a, b) => a.jahr - b.jahr).forEach((p) => teilEinrichten(k, p, PLS[k].plaene.find((x) => x.jahr === p.jahr - 1 && x.grund && x.fin)));
    // Teilplan Working Capital: Musterpläne aus den Musterdaten, andere Pläne aus der Grundlage ihres Jahres
    // Teilplan Personal: Musterpläne aus dem Branchenpaket; andere Pläne richtet der Planer im Reiter Personal ein
    PLS[k].plaene.filter((p) => !p.pers && p.quelle.art === 'muster' && !p.persAus).forEach((p) => { if (!persEinrichten(k, p, null)) p.persAus = 1; });
    // Beschäftigungsarten (07.12.2026): Musterpläne eines früheren Stands bekommen die Arten der Rollen des Branchenpakets
    PLS[k].plaene.filter((p) => p.pers && !p.pers.arten && p.quelle.art === 'muster').forEach((p) => persArtenMuster(k, p));
    // Teilplan Leistung und Mengen: Musterpläne aus den Leistungen des Branchenpakets; andere Pläne richtet der Planer im Reiter ein
    PLS[k].plaene.filter((p) => !p.leist && p.quelle.art === 'muster' && !p.leistAus).forEach((p) => { if (!leistEinrichten(k, p, null)) p.leistAus = 1; });
    PLS[k].plaene.filter((p) => !p.wc).sort((a, b) => (b.quelle.art === 'muster') - (a.quelle.art === 'muster')).forEach((p) => wcFortschreiben(k, p, p.quelle.art === 'muster' ? null : PLS[k].plaene.find((x) => x.grund && x.wc && x.jahr === p.jahr)));
    return PLS[k];
  }
  const PLAENE = () => planStand().plaene;
  const aktPlan = () => { const l = PLAENE(); return l.find((p) => p.id === S.plan) || l.find((p) => p.grund && p.jahr === BUDJAHR + 1) || l[0]; };
  const grundPlan = (y, m) => planStand(m).plaene.find((p) => p.jahr === y && p.grund);
  const gTitel = (y) => { const g = grundPlan(y || BUDJAHR); return g ? g.titel : 'ohne Plan'; };
  const gesperrt = () => aktPlan().status === 'frei';
  const planDarf = (p) => permR('planung') === 2 && p.status !== 'frei';
  const pStatusText = (p) => (p.status === 'frei' ? 'freigegeben ' + p.frei.am.slice(0, 10) + ' von ' + p.frei.wer : 'Entwurf');
  function planGeaendert(m) { try { localStorage.setItem(PLAN_KEY, JSON.stringify(PLS)); } catch (e) { /* Speicher voll oder gesperrt */ } delete cache[m || S.mandant]; }
  const pLogP = (p, text, extra) => p.verlauf.unshift(Object.assign({ am: jetzt(), wer: ich().name, text }, extra || {}));
  // Planwerte für data.js: je Konto und Monat die Summe aller Zeilen des Grundlage-Plans (ersetzt die Musterplanwerte)
  function planUeber(m) {
    const u = {}, liq = {}, T = {}, BU = {};
    planStand(m).plaene.filter((p) => p.grund && PJAHRE.includes(p.jahr)).forEach((g) => {
      const i0 = pI0(g.jahr);
      Object.values(g.z).forEach((z) => { if (z.inv) return; const o = u[z.konto] || (u[z.konto] = {}); z.w.forEach((v, j) => { o[i0 + j] = cent((o[i0 + j] || 0) + v); }); });
      if (g.inv) teilLiq(g, liq);
      if (g.pers) persLiq(g, liq, planStand(m).plaene.find((x) => x.grund && x.jahr === g.jahr - 1));
      if (g.leist) leistUeber(g, m, BU);
      Object.assign(T, wcTage(g));
    });
    // Working Capital: data.js ruft wcRechnen mit den Konten nach dem Plan-Overlay und den Beständen laut Ist bzw. Musterdaten
    return { plan: u, liq, betrieb: BU, wc: Object.keys(T).length ? (ctx) => wcRechnen(T, wcUst(m), ctx) : null };
  }
  // Zeilen und Summen eines Plans
  const pKonten = (key) => zeileKonten(key).slice().sort((a, b) => a.nr.localeCompare(b.nr));
  const zRang = (key, z) => (z.anp ? 2 : key === zk(z.konto) ? 1 : 0);
  const pZeilenKonto = (p, nr) => Object.entries(p.z).filter(([, z]) => z.konto === nr && !z.inv).sort(([a, x], [b, y]) => zRang(a, x) - zRang(b, y) || a.localeCompare(b));
  const pKt = (p, nr, j) => sum(pZeilenKonto(p, nr).map(([, z]) => z.w[j]));
  const pBwa = (p, key, j) => { const t = bwaTeile(key); if (t) return t.reduce((a, x) => a + (x[0] === '-' ? -pBwa(p, x.slice(1), j) : pBwa(p, x.replace(/^\+/, ''), j)), 0); if (istQuote(key)) { const z = bwaZ(key), n = pBwa(p, z.n, j); return n ? pBwa(p, z.z, j) / n * 100 : NaN; } return sum(pKonten(key).map((k) => pKt(p, k.nr, j))); };
  // Jahreswert einer BWA-Zeile im Plan; Quoten aus den Jahressummen
  const pBwaJahr = (p, key) => { if (istQuote(key)) { const z = bwaZ(key), n = pBwaJahr(p, z.n); return n ? pBwaJahr(p, z.z) / n * 100 : NaN; } return pJahr((j) => pBwa(p, key, j)); };
  const pJahr = (f) => sum(Array.from({ length: 12 }, (_, j) => f(j)));
  const pWert = (p, e, id, j) => (e === 'r' ? (p.z[id] ? p.z[id].w[j] : 0) : e === 'k' ? pKt(p, id, j) : pBwa(p, id, j));
  const kaExakt = (konto) => Object.keys(PKB().ka).find((x) => PKB().ka[x][1] === konto) || '';
  const budgetFuerKost = (k1, k2) => (k2 ? BD().find((b) => b.art === 'proj' && ziffern(b.code) === k2) : k1 ? BD().find((b) => b.art === 'kst' && ziffern(b.code) === k1) : null) || null;
  function zeilenText(z) {
    if (z.anp) return 'Anpassung (nur mit Grund)';
    if (z.ber === 'pers') return (z.k1 ? 'KOST1 ' + z.k1 + ' · ' : '') + 'aus Personalplan';
    if (z.ber === 'leist') return 'ohne KOST · aus Leistungsplan';
    if (z.ber && !z.inv) return z.ber === 'fin' ? 'aus Finanzierungsplan' : 'aus Investitionsplan';
    if (!(z.k1 || z.k2)) return z.inv ? 'ohne KOST · aus Investitionsplan' : 'ohne KOST';
    const b = budgetFuerKost(z.k1, z.k2), t = [z.k1 ? 'KOST1 ' + z.k1 : '', z.k2 ? 'KOST2 ' + z.k2 : ''].filter(Boolean).join(' · ');
    return t + (b ? ' · ' + b.code + ' ' + b.name + (kaExakt(z.konto) ? '' : ' (zählt nicht zum Budget: Konto ohne Kostenart)') : ' · kein Budget angelegt');
  }
  const pName = (e, id) => (e === 's' || e === 'z' || e === 'q' ? bwaName(id) : e === 'k' ? id + ' ' + ((data().konten[id] || {}).name || '') : id.endsWith('|anp') ? id.split('|')[0] + ' · Anpassung' : id.split('|')[0] + ' · ' + zeilenText(aktPlan().z[id] || {}));
  const mitTeil = (p, keys) => keys.concat(keys.flatMap((k) => teilKeysZeile(p, k)));
  const pKeys = (p, e, id) => (e === 'r' ? mitTeil(p, [id]) : e === 'k' ? mitTeil(p, pZeilenKonto(p, id).map(([k]) => k)) : e === 'z' ? mitTeil(p, pKonten(id).flatMap((k) => pZeilenKonto(p, k.nr).map(([kk]) => kk)))
    : e === 'tw' ? ({ ford: ['wc:dso'], kunden: ['wc:dso'], vorr: ['wc:dio'], einkauf: ['wc:dio'], vll: ['wc:dpo'], lief: ['wc:dio', 'wc:dpo'], wc: ['wc:dso', 'wc:dio', 'wc:dpo'] }[id] || [])
    : e === 'tiz' || e === 'tia' ? ['inv:' + id] : String(e).startsWith('td') ? ['fin:' + id] : e === 'tb' ? ['tb:' + id] : e === 'ts' ? (id === 'invsum' ? p.inv.items.map((it) => 'inv:' + it.id) : p.fin.darlehen.map((d) => 'fin:' + d.id)) : []);
  const pGeaendert = (p, e, id, j) => pKeys(p, e, id).some((k) => p.meta[k + ':' + j]);
  // Ändern: Zeile direkt; Konto über „ohne KOST“; BWA-Zeile anteilig auf ihre Konten (centgenau, Rest auf das letzte Konto)
  let pSammel = null;
  function pSetze(p, key, j, v) {
    const z = p.z[key], alt = z.w[j], neu = cent(v); if (Math.round(alt * 100) === Math.round(neu * 100)) return 0;
    const mk = key + ':' + j; if (!p.meta[mk]) p.meta[mk] = { von: alt }; Object.assign(p.meta[mk], { wer: ich().name, am: jetzt() });
    z.w[j] = neu; if (pSammel && !pSammel.includes(key)) pSammel.push(key); return 1;
  }
  const pOhne = (p, nr) => p.z[zk(nr)] || (p.z[zk(nr)] = { konto: nr, k1: '', k2: '', w: nullen() });
  function pAendere(p, e, id, j, v) {
    if (e === 'r') return p.z[id] && !p.z[id].ber ? pSetze(p, id, j, v) : 0;
    if (e === 'k') return gefuehrt(p, id) ? 0 : pSetze(p, zk(id), j, pOhne(p, id).w[j] + v - pKt(p, id, j));
    const ks = pKonten(id).filter((k) => !gefuehrt(p, k.nr)); if (!ks.length) return 0;
    const alt = ks.map((k) => pKt(p, k.nr, j)), ges = sum(alt.map(Math.abs)), c = Math.round((v - pBwa(p, id, j)) * 100); let rest = c, n = 0;
    ks.forEach((k, x) => { const t = x === ks.length - 1 ? rest : Math.round(c * (ges ? Math.abs(alt[x]) / ges : 1 / ks.length)); rest -= t; if (t) n += pSetze(p, zk(k.nr), j, pOhne(p, k.nr).w[j] + t / 100); });
    return n;
  }
  const PAB = { jahr: [0, 11, 'Jan–Dez'], h2: [6, 11, 'Jul–Dez'], q4: [9, 11, 'Okt–Dez'] };
  const pab = (p) => (S.pab === 'rest' && M[iIst].y === p.jahr ? [iIst - pI0(p.jahr) + 1, 11, M[iIst + 1].kurz.slice(0, 3) + '–Dez'] : PAB[S.pab] || PAB.jahr);

  // ---------- Teilpläne Investitionen und Finanzierung (Variante a, Vorgabe 06.12.2026) ----------
  // Der Teilplan führt: Abschreibung (6220/6200), Zinsen (7310) und die Investitionsbudgets (KOST-Zeilen auf Anlagekonten)
  // rechnet Delta aus ihm. Im Ergebnisplan sind diese Zeilen gesperrt; Abweichungen nur über die Zeile „Anpassung“ mit Grund.
  // Liquidität (Investitionen, Anlagenverkäufe, Darlehensauszahlungen, Tilgung) und Bilanz (Anlagevermögen, Bankverbindlichkeiten) folgen.
  const AFA_KONTEN = ['6220', '6200'], ZINS_KONTO = '7310', GEFUEHRT = AFA_KONTEN.concat([ZINS_KONTO]);
  const afaKonto = (konto) => (+konto < 200 ? '6200' : '6220');                       // immaterielle Anlagen (SKR04 0100–0199) → 6200
  const ym = (y, j) => y + '-' + String(j + 1).padStart(2, '0');
  const ymText = (s) => (s ? s.slice(5, 7) + '.' + s.slice(0, 4) : '');
  const gefuehrt = (p, nr) => (!!(p && p.inv) && GEFUEHRT.includes(nr)) || (!!(p && p.pers) && ['6000', '6020', '6110', '6130'].includes(nr)) || leistGefuehrt(p, nr);
  const anpKey = (nr) => zk(nr) + '|anp';
  // Abschreibung eines Zugangs im Planjahr: jede Monatstranche linear über die Nutzungsdauer, ab ihrem Monat
  function iAfa(it) {
    const n = Math.max(1, Math.round((+it.nd || 1) * 12)), a = nullen();
    it.w.forEach((v, t) => { if (!v) return; for (let j = t; j < 12 && j - t < n; j++) a[j] += v / n; });
    return a.map(cent);
  }
  // Monatswerte eines Darlehens im Planjahr: Auszahlung, Zinsen (Restschuld nach Auszahlung × Zinssatz / 12), Tilgung, Restschuld
  function dPlan(d, y) {
    const r = { aus: nullen(), zins: nullen(), tilg: nullen(), rest: nullen() }, betrag = +d.betrag || 0;
    const vorher = d.aus && d.aus < ym(y, 0);                                          // in einem früheren Jahr ausgezahlt: Betrag gilt als Restschuld
    let R = d.aus && !vorher ? 0 : betrag;
    for (let j = 0; j < 12; j++) {
      const k = ym(y, j);
      if (d.aus === k) { R = cent(R + betrag); r.aus[j] = betrag; }
      const z = cent(R * (+d.zins || 0) / 100 / 12); r.zins[j] = z;
      let t = 0;
      if (R > 0 && (!d.aus || vorher || k > d.aus) && (!d.tilgAb || k >= d.tilgAb)) {
        t = d.art === 'annuitaet' ? Math.max(0, Math.min(cent((+d.rate || 0) - z), R)) : d.art === 'endfaellig' ? (d.tilgAb === k ? R : 0) : Math.min(+d.tilgung || 0, R);
      }
      r.tilg[j] = cent(t); R = cent(R - t); r.rest[j] = R;
    }
    return r;
  }
  // Berechnete Zeilen des Ergebnisplans aus den Teilplänen neu bilden
  function teilRechnen(p) {
    if (!p.inv || !p.fin) { persRechnen(p); leistRechnen(p); return; }
    Object.keys(p.z).forEach((k) => { if (p.z[k].ber && p.z[k].ber !== 'pers' && p.z[k].ber !== 'leist') delete p.z[k]; });
    GEFUEHRT.forEach((kt) => { delete p.z[zk(kt)]; });
    const add = (key, z, w) => { const x = p.z[key] || (p.z[key] = Object.assign({ w: nullen() }, z)); w.forEach((v, j) => { x.w[j] = cent(x.w[j] + v); }); };
    p.inv.items.forEach((it) => add(zk(it.konto, it.k1, it.k2), { konto: it.konto, k1: it.k1 || '', k2: it.k2 || '', inv: 1, ber: 'inv' }, it.w));
    AFA_KONTEN.forEach((kt) => add(zk(kt), { konto: kt, k1: '', k2: '', ber: 'inv' }, p.inv.bestand[kt] || nullen()));
    p.inv.items.forEach((it) => add(zk(afaKonto(it.konto)), { konto: afaKonto(it.konto), k1: '', k2: '', ber: 'inv' }, iAfa(it)));
    add(zk(ZINS_KONTO), { konto: ZINS_KONTO, k1: '', k2: '', ber: 'fin' }, p.fin.sonst || nullen());
    p.fin.darlehen.forEach((d) => add(zk(ZINS_KONTO), { konto: ZINS_KONTO, k1: '', k2: '', ber: 'fin' }, dPlan(d, p.jahr).zins));
    persRechnen(p); leistRechnen(p);
  }
  const teilNeuId = (p, pre) => pre + (1 + Math.max(0, ...(pre === 'i' ? p.inv.items : p.fin.darlehen).map((x) => +String(x.id).slice(1) || 0)));
  // Teilpläne für einen Plan einrichten: aus den bisherigen Planzeilen (Abschreibung, Zinsen, Investitionsbudgets),
  // bei Musterplänen ergänzt um Ersatz- und Einzelinvestitionen sowie das Darlehen laut Musterliquidität
  function teilEinrichten(m, p, vor) {
    const md0 = mandObj(m), ST = D.struktur(md0), f = md0.faktor || 1, y = p.jahr, muster = p.quelle.art === 'muster';
    const invKa = Object.values(pkbM(m).ka || {}).find((v) => +v[1] < 1000), kInv = invKa ? invKa[1] : '0690';
    const iv = VM('2027-03'), yv = M[iv].y, mv = M[iv].m;   // Großinvestition und Investitionsdarlehen im Monat wie in den Musterdaten (geschrieben: März 2027)
    const items = [], neu = (o) => items.push(Object.assign({ id: 'i' + (items.length + 1), k1: '', k2: '' }, o));
    Object.entries(p.z).forEach(([key, z]) => {
      if (!z.inv) return;
      const b = ((BDATEN[m] || {}).budgets || []).find((x) => (z.k2 ? x.art === 'proj' && ziffern(x.code) === z.k2 : x.art === 'kst' && ziffern(x.code) === z.k1));
      neu({ bez: b ? b.code + ' ' + b.name : 'Investition ' + z.konto, konto: z.konto, nd: +z.konto < 200 ? 3 : 10, k1: z.k1, k2: z.k2, w: z.w.slice() });
      delete p.z[key];
    });
    if (muster) {
      if (ST.invLfd) neu({ bez: 'Ersatzinvestitionen (laufend)', konto: kInv, nd: 5, w: Array(12).fill(cent(ST.invLfd * f)) });
      if (y === BUDJAHR && ST.invOkt) { const w = nullen(); w[iIst - JI(BUDJAHR, 1)] = cent(ST.invOkt * f); neu({ bez: 'Einzelinvestition ' + MLANG_(iIst), konto: kInv, nd: 5, w }); }   // im letzten SuSa-Monat (geschrieben: Oktober)
      if (y === yv && ST.invest) { const w = nullen(); w[mv] = cent(ST.invest * f); neu({ bez: ST.investName.charAt(0).toUpperCase() + ST.investName.slice(1), konto: kInv, nd: 10, w }); }
    }
    // Bestand: bisherige Abschreibung abzüglich der Abschreibung der Zugänge (Summe bleibt gleich, solange sie nicht negativ wird)
    const bestand = {};
    AFA_KONTEN.forEach((kt) => { const cur = (p.z[zk(kt)] || {}).w || nullen(), nz = nullen(); items.forEach((it) => { if (afaKonto(it.konto) === kt) iAfa(it).forEach((v, j) => { nz[j] += v; }); }); bestand[kt] = cur.map((v, j) => cent(Math.max(0, v - nz[j]))); });
    const verkauf = nullen(); if (muster) for (let j = 0; j < 12; j++) verkauf[j] = cent(((ST.verkauf || {})[ym(y, j)] || 0) * f);
    // Darlehen: aus dem Vorjahresplan fortgeschrieben, sonst laut Bankenspiegel (Restschuld am Jahresanfang)
    let darlehen = [];
    if (vor && vor.fin) darlehen = vor.fin.darlehen.map((d) => { const r = dPlan(d, vor.jahr); return Object.assign({}, d, { betrag: r.rest[11], aus: '' }); }).filter((d) => d.betrag > 0.005);
    else {
      const dl = ((D.RISIKO[m] || {}).finanzierungen || []).filter((x) => x.art === 'darlehen'), basis = (ST.bankv + ST.tilgung) * f;
      darlehen = (dl.length ? dl : [{ bank: 'Hausbank', bez: 'Bankdarlehen', anteil: 1, zins: 4, tilgung: ST.tilgung * f }])
        .map((x, n) => ({ id: 'd' + (n + 1), bez: x.bez, bank: x.bank, art: 'raten', betrag: cent(basis * x.anteil), aus: '', zins: x.zins, tilgung: cent(x.tilgung), rate: 0, tilgAb: '' }));
    }
    darlehen.forEach((d, n) => { d.id = 'd' + (n + 1); });
    if (muster && y === yv && ST.kredit) darlehen.push({ id: 'd' + (darlehen.length + 1), bez: 'Investitionsdarlehen ' + ST.investName, bank: (darlehen[0] || {}).bank || 'Hausbank', art: 'raten', betrag: cent(ST.kredit * f), aus: ym(y, mv), zins: 4.1, tilgung: cent(ST.kredit * f / 96), rate: 0, tilgAb: M[iv + 10].key });
    const zinsD = nullen(); darlehen.forEach((d) => dPlan(d, y).zins.forEach((v, j) => { zinsD[j] += v; }));
    const sonst = ((p.z[zk(ZINS_KONTO)] || {}).w || nullen()).map((v, j) => cent(Math.max(0, v - zinsD[j])));
    p.inv = { items, bestand, verkauf }; p.fin = { darlehen, sonst };
    teilRechnen(p);
  }
  // Teilpläne eines neuen Plans: gleiches Jahr → wie die Grundlage; späteres Jahr → Bestand und Darlehen fortgeschrieben
  function teilFortschreiben(p, g) {
    if (!g || !g.inv) { p.inv = { items: [], bestand: { '6220': nullen(), '6200': nullen() }, verkauf: nullen() }; p.fin = { darlehen: [], sonst: nullen() }; teilRechnen(p); return; }
    if (g.jahr === p.jahr) { p.inv = JSON.parse(JSON.stringify(g.inv)); p.fin = JSON.parse(JSON.stringify(g.fin)); teilRechnen(p); return; }
    const afaDez = (kt) => sum(pZeilenKontoAlle(g, kt).map(([, z]) => z.w[11]));
    p.inv = { items: [], bestand: Object.fromEntries(AFA_KONTEN.map((kt) => [kt, Array(12).fill(cent(afaDez(kt)))])), verkauf: nullen() };
    p.fin = { darlehen: g.fin.darlehen.map((d) => Object.assign({}, d, { betrag: dPlan(d, g.jahr).rest[11], aus: '' })).filter((d) => d.betrag > 0.005), sonst: g.fin.sonst.slice() };
    teilRechnen(p);
  }
  const pZeilenKontoAlle = (p, nr) => Object.entries(p.z).filter(([, z]) => z.konto === nr && !z.inv && !z.anp);
  // Werte der Teilpläne für Liquidität und Bilanz (data.js): je Monatsindex
  function teilLiq(p, u) {
    const i0 = pI0(p.jahr), put = (k, j, v) => { const o = u[k] || (u[k] = {}); o[i0 + j] = cent((o[i0 + j] || 0) + v); };
    for (let j = 0; j < 12; j++) { put('invest', j, sum(p.inv.items.map((it) => it.w[j]))); put('anlagenverkauf', j, p.inv.verkauf[j] || 0); put('kredit_ein', j, 0); put('tilgung', j, 0); }
    p.fin.darlehen.forEach((d) => { const r = dPlan(d, p.jahr); r.aus.forEach((v, j) => put('kredit_ein', j, v)); r.tilg.forEach((v, j) => put('tilgung', j, v)); });
  }

  // ---------- Teilplan Personal (Variante a, Vorgabe 06.12.2026) ----------
  // Stellen mit Köpfen je Monat und Ø-Gehalt führen Löhne (6000) und Gehälter (6020); die Arbeitgeber-Nebenkosten folgen über
  // einen Satz je Mandant (6110 Sozialversicherung und Umlagen, 6130 Berufsgenossenschaft im Verhältnis laut SuSa).
  // Liquidität: Nettolöhne und Sozialversicherung im Monat, Lohnsteuer im Folgemonat. Die Bilanz folgt über Liquidität und
  // Ergebnis; die Lohnsteuer eines Monats steht bis zur Zahlung in den sonstigen Verbindlichkeiten.
  const PERS_LOHN = '6000', PERS_GEHALT = '6020', PERS_SV = '6110', PERS_BG = '6130', PERS_KONTEN = [PERS_LOHN, PERS_GEHALT, PERS_SV, PERS_BG];
  const PERS_SAETZE = [['nk', 'Arbeitgeber-Nebenkosten', 'Sozialversicherung, Umlagen und Berufsgenossenschaft, in % vom Brutto'],
    ['ansv', 'Sozialversicherung Arbeitnehmer', 'Arbeitnehmeranteil, in % vom Brutto'], ['lst', 'Lohnsteuer', 'einschließlich Solidaritätszuschlag und Kirchensteuer, in % vom Brutto']];
  // Rollen der Musterdaten: [Bezeichnung, Köpfe, Ø-Gehalt, Lohn oder Gehalt, Beschäftigungsart, Wochenstunden je Kopf]
  const PERS_ROLLEN = [['Fertigung Schweißen', 22, 3550, 'Lohn'], ['Fertigung Stanzen und Biegen', 14, 3400, 'Lohn'], ['Versand und Logistik', 6, 3100, 'Lohn'], ['Instandhaltung', 4, 3900, 'Lohn'],
    ['Auszubildende gewerblich', 3, 1150, 'Lohn', 'azubi'], ['Reinigung und Hausdienst', 3, 540, 'Lohn', 'mini', 9],
    ['Arbeitsvorbereitung und QS', 7, 4600, 'Gehalt'], ['Vertrieb', 5, 5200, 'Gehalt'], ['Verwaltung und Buchhaltung', 5, 4300, 'Gehalt'], ['Empfang und Sekretariat', 3, 2300, 'Gehalt', 'tz', 25], ['Geschäftsführung', 1, 11500, 'Gehalt']];
  // Beschäftigungsarten (07.12.2026): Vollzeit und Auszubildende ohne eigene Wochenstunden zählen mit den Vollzeit-Wochenstunden des Mandanten
  const PERS_ARTEN = [['vz', 'Vollzeit'], ['tz', 'Teilzeit'], ['mini', 'Minijob (geringfügig)'], ['azubi', 'Auszubildende'], ['aush', 'Aushilfen und Werkstudenten']];
  const PERS_ART_STD = ['tz', 'mini', 'aush'];   // Wochenstunden je Kopf sind Pflicht
  const persArt = (s) => (PERS_ARTEN.some((a) => a[0] === s.art) ? s.art : 'vz');
  const persArtName = (k) => (PERS_ARTEN.find((a) => a[0] === k) || PERS_ARTEN[0])[1];
  // Vorgaben je Mandant mit Verlauf: Vollzeit-Wochenstunden (Grundlage der Vollzeitäquivalente) und Sollquoten der Zeiterfassung
  const PERS_ZEIT = [['vzstd', 'Vollzeit-Wochenstunden', 'Wochenstunden einer Vollzeitstelle laut Tarif oder Arbeitsvertrag; Grundlage der Vollzeitäquivalente (FTE)'],
    ['krank', 'Soll-Krankenquote', 'Krankheitsstunden in % der Sollstunden; Maßstab für die Zeiterfassung'], ['ueber', 'Soll-Überstundenquote', 'Überstunden in % der Sollstunden; Maßstab für die Zeiterfassung']];
  const persStdTxt = (v) => (v == null || !isFinite(v) ? '–' : nf1.format(v).replace(/,0$/, '') + ' Std.');
  const persVorgabeTxt = (k, v) => (k === 'vzstd' ? persStdTxt(v) : persSatzTxt(v));
  const persRollen = (m) => (D.paket(mandObj(m)) || {}).personal || PERS_ROLLEN;
  const persSatzTxt = (v) => (v == null ? '–' : nf1.format(v) + ' %');
  // Laut SuSa der letzten zwölf Ist-Monate: Nebenkosten (6110 + 6130) im Verhältnis zu Löhnen und Gehältern (6000 + 6020), Anteil der Berufsgenossenschaft
  function persSusa(m) {
    const r = roh(m), von = Math.max(0, iIst - 11), s = (nr) => { const k = r.konten[nr]; let x = 0; if (k) for (let i = von; i <= iIst; i++) x += k.ist[i] || 0; return cent(x); };
    const lohn = s(PERS_LOHN), gehalt = s(PERS_GEHALT), sv = s(PERS_SV), bg = s(PERS_BG), lg = lohn + gehalt;
    return { von, bis: iIst, lohn, gehalt, sv, bg, satz: lg > 0 ? Math.round((sv + bg) / lg * 1000) / 10 : null, bgAnteil: sv + bg > 0 ? bg / (sv + bg) : 0 };
  }
  // Sätze je Mandant mit Verlauf; Mustermandanten sind in der Einrichtung festgelegt (Nebenkosten aus ihrer SuSa)
  function persVerlauf(k, m) {
    const mid = m || S.mandant, eig = (MST[mid] && MST[mid].pers && MST[mid].pers[k]) || [];
    let seed = null;
    if (mandObj(mid).muster) {
      const am = Z.vText('01.12.2026 09:00');
      if (k === 'nk') { const q = persSusa(mid); if (q.satz != null) seed = { satz: q.satz, grund: 'Vorschlag aus der SuSa ' + M[q.von].kurz + ' – ' + M[q.bis].kurz + ' übernommen (Einrichtung, Musterdaten)', wer: 'Patrick', am, alt: null }; }
      else if (k === 'ansv' || k === 'lst') seed = { satz: k === 'ansv' ? 20 : 17, grund: 'aus den Lohnabrechnungen (Einrichtung, Musterdaten)', wer: 'Patrick', am, alt: null };
      else {
        const pz = Object.assign({ vzstd: 40, krank: 5, ueber: 3 }, (D.paket(mandObj(mid)) || {}).personalZeit || {});
        if (pz[k] != null) seed = { satz: pz[k], grund: k === 'vzstd' ? 'laut Arbeitsverträgen (Einrichtung, Musterdaten)' : 'Zielwert der Geschäftsführung (Einrichtung, Musterdaten)', wer: 'Patrick', am, alt: null };
      }
    }
    return (seed ? [seed] : []).concat(eig);
  }
  function persSatz(k, m) { const v = persVerlauf(k, m); return v.length ? { satz: v[v.length - 1].satz, x: v[v.length - 1], verlauf: v } : { satz: null, verlauf: [] }; }
  const persSaetzeAkt = (m) => ({ nk: persSatz('nk', m).satz, ansv: persSatz('ansv', m).satz, lst: persSatz('lst', m).satz, bg: persSusa(m).bgAnteil, vzstd: persSatz('vzstd', m).satz, am: jetzt() });
  // Monatswerte einer Stelle: Gehalt je Kopf (Ø-Gehalt, ab dem Tarifmonat erhöht), laufendes Brutto, Sonderzahlungen, Brutto
  function persStelleW(p, s) {
    const t = p.pers.tarif || {}, r = { k: [], g: [], lauf: [], sonder: [], sp: [], brutto: [] };
    for (let j = 0; j < 12; j++) {
      const g = cent((+s.gehalt || 0) * (+t.p && j >= +t.ab ? 1 + t.p / 100 : 1)), k = +s.koepfe[j] || 0, lauf = cent(k * g);
      const sp = (s.wg && +s.wg.m === j ? +s.wg.p || 0 : 0) + (s.ug && +s.ug.m === j ? +s.ug.p || 0 : 0), sonder = cent(lauf * sp / 100);
      r.k.push(k); r.g.push(g); r.lauf.push(lauf); r.sp.push(sp); r.sonder.push(sonder); r.brutto.push(cent(lauf + sonder));
    }
    return r;
  }
  // Alle Größen eines Plans: Brutto je Konto und KOST1, Nebenkosten je KOST1 (Sozialversicherung und BG), Abzüge, Zahlungen
  function persWerte(p) {
    const sa = p.pers.saetze || {}, nk = sa.nk == null ? 0 : sa.nk, R = { stellen: {}, gruppen: {}, nkGr: {}, brutto: nullen(), nkSumme: nullen(), sv: nullen(), bg: nullen(),
      ansv: nullen(), lst: nullen(), netto: nullen(), abzug: sa.ansv != null && sa.lst != null };
    p.pers.stellen.forEach((s) => {
      const w = R.stellen[s.id] = persStelleW(p, s), gk = s.konto + '|' + (s.k1 || ''), g = R.gruppen[gk] || (R.gruppen[gk] = { konto: s.konto, k1: s.k1 || '', brutto: nullen(), ids: [] });
      const n = R.nkGr[s.k1 || ''] || (R.nkGr[s.k1 || ''] = { k1: s.k1 || '', brutto: nullen(), nk: nullen(), sv: nullen(), bg: nullen() });
      g.ids.push(s.id); w.brutto.forEach((v, j) => { g.brutto[j] = cent(g.brutto[j] + v); n.brutto[j] = cent(n.brutto[j] + v); R.brutto[j] = cent(R.brutto[j] + v); });
    });
    Object.values(R.nkGr).forEach((n) => n.brutto.forEach((b, j) => { const x = cent(b * nk / 100), bg = cent(x * (sa.bg || 0)); n.nk[j] = x; n.bg[j] = bg; n.sv[j] = cent(x - bg); R.nkSumme[j] = cent(R.nkSumme[j] + x); R.sv[j] = cent(R.sv[j] + x - bg); R.bg[j] = cent(R.bg[j] + bg); }));
    if (R.abzug) R.brutto.forEach((b, j) => { R.ansv[j] = cent(b * sa.ansv / 100); R.lst[j] = cent(b * sa.lst / 100); R.netto[j] = cent(b - R.ansv[j] - R.lst[j]); });
    return R;
  }
  // Ergebniszeilen aus dem Teilplan: Brutto je Konto und KOST1, Nebenkosten je KOST1; Anpassungen bleiben
  function persRechnen(p) {
    if (!p.pers) return;
    Object.keys(p.z).forEach((k) => { const z = p.z[k]; if (PERS_KONTEN.includes(z.konto) && !z.anp) delete p.z[k]; });
    const add = (key, z, w) => { const x = p.z[key] || (p.z[key] = Object.assign({ w: nullen() }, z)); w.forEach((v, j) => { x.w[j] = cent(x.w[j] + v); }); };
    const R = persWerte(p);
    [PERS_LOHN, PERS_GEHALT, PERS_SV, PERS_BG].forEach((kt) => add(zk(kt), { konto: kt, k1: '', k2: '', ber: 'pers' }, nullen()));
    Object.values(R.gruppen).forEach((g) => add(zk(g.konto, g.k1), { konto: g.konto, k1: g.k1, k2: '', ber: 'pers' }, g.brutto));
    Object.values(R.nkGr).forEach((n) => { add(zk(PERS_SV, n.k1), { konto: PERS_SV, k1: n.k1, k2: '', ber: 'pers' }, n.sv); add(zk(PERS_BG, n.k1), { konto: PERS_BG, k1: n.k1, k2: '', ber: 'pers' }, n.bg); });
  }
  const persGefuehrt = (p, nr) => !!(p && p.pers) && PERS_KONTEN.includes(nr);
  // Liquidität: Nettolöhne (Löhne und Gehälter) im Monat; Sozialversicherung (Arbeitnehmer- und Arbeitgeberanteil, Umlagen, BG) im Monat,
  // Lohnsteuer im Folgemonat. Januar: Lohnsteuer des Dezembers aus der Grundlage des Vorjahres, sonst aus den Konten (Ist bzw. Plan).
  // Ohne festgelegte Abzüge folgt die Liquidität dem Teilplan nicht (Lücke wird genannt).
  function persLiq(p, u, vor) {
    const R = persWerte(p); if (!R.abzug) return;
    const i0 = pI0(p.jahr), put = (k, j, v) => { const o = u[k] || (u[k] = {}); o[i0 + j] = v; }, lst = p.pers.saetze.lst;
    const dezVor = vor && vor.pers && persWerte(vor).abzug ? persWerte(vor).lst[11] : null;
    for (let j = 0; j < 12; j++) {
      put('loehne', j, R.netto[j]);
      const ohne = cent(R.ansv[j] + R.nkSumme[j]);
      if (j > 0) put('sozial', j, cent(ohne + R.lst[j - 1]));
      else if (dezVor != null) put('sozial', j, cent(ohne + dezVor));
      else put('sozial', j, (K) => cent(ohne + cent((K(PERS_LOHN, i0 - 1) + K(PERS_GEHALT, i0 - 1)) * lst / 100)));
    }
  }
  const persNeuId = (p) => 's' + (1 + Math.max(0, ...p.pers.stellen.map((s) => +String(s.id).slice(1) || 0)));
  // Vollzeitäquivalente (FTE) je Stelle und Monat = Köpfe × Wochenstunden je Kopf / Vollzeit-Wochenstunden, auf 0,01 gerundet;
  // Summen sind Summen der gerundeten Werte. Vollzeit und Auszubildende ohne eigene Wochenstunden zählen voll.
  // Vollzeit-Wochenstunden: Stand im Plan (freigegebene Pläne behalten ihn), bei Plänen eines früheren Stands aus den Stammdaten.
  function persVz(p, m) {
    const v = p.pers.saetze && p.pers.saetze.vzstd;
    return v != null ? { v, plan: true } : { v: persSatz('vzstd', m || S.mandant).satz, plan: false };
  }
  const persWstd = (s, vz) => (persArt(s) !== 'vz' && s.wstd != null && s.wstd !== '' && +s.wstd > 0 ? +s.wstd : vz);
  const r2 = (v) => Math.round(v * 100) / 100;
  function persKz(p, m) {
    const R = persWerte(p), vz = persVz(p, m).v, K = { vz, arten: {}, stellen: {}, koepfe: nullen(), fte: vz ? nullen() : null, fteOhne: vz ? nullen() : null, pk: R.brutto.map((v, j) => cent(v + R.nkSumme[j])), R };
    PERS_ARTEN.forEach(([a]) => { K.arten[a] = { koepfe: nullen(), fte: vz ? nullen() : null, ids: [] }; });
    p.pers.stellen.forEach((s) => {
      const art = persArt(s), A = K.arten[art], w = persWstd(s, vz), x = K.stellen[s.id] = { art, wstd: w, fte: vz ? nullen() : null };
      A.ids.push(s.id);
      s.koepfe.forEach((k, j) => {
        k = +k || 0; A.koepfe[j] = r2(A.koepfe[j] + k); K.koepfe[j] = r2(K.koepfe[j] + k);
        if (!vz) return;
        const f = r2(k * w / vz); x.fte[j] = f; A.fte[j] = r2(A.fte[j] + f); K.fte[j] = r2(K.fte[j] + f); if (art !== 'azubi') K.fteOhne[j] = r2(K.fteOhne[j] + f);
      });
    });
    return K;
  }
  // Personalkosten je FTE: im Monat Kosten / FTE, im Jahr Kosten des Jahres / Ø-FTE (Summe der Zähler / Summe der Nenner × 12)
  const persJeFte = (K, j) => { if (!K.fte) return null; if (j === 'jahr') { const f = sum(K.fte) / 12; return f > 0 ? cent(sum(K.pk) / f) : null; } return K.fte[j] > 0 ? cent(K.pk[j] / K.fte[j]) : null; };
  // Musterpläne: Stellen des Branchenpakets, Köpfe je Monat im Saisonverlauf der Musterdaten (eine Nachkommastelle),
  // Ø-Gehalt je Konto so bemessen, dass das Jahresbrutto dem Plan entspricht; im Folgejahr Tariferhöhung 3 % ab April
  function persMuster(m, p) {
    const md0 = mandObj(m), f = md0.faktor || 1, r = roh(m), SA = (r.paket && r.paket.saison) || D.SAISON, mittel = sum(SA) / 12;
    const tarif = p.jahr > BUDJAHR ? { p: 3, ab: 3 } : { p: 0, ab: 3 }, stellen = [];
    persRollen(m).forEach(([bez, a, g, t, art, wstd], n) => {
      const konto = t === 'Lohn' && r.konten[PERS_LOHN] ? PERS_LOHN : PERS_GEHALT, kb = Math.max(1, Math.round(a * f));
      stellen.push({ id: 's' + (n + 1), bez, konto, k1: '', art: art || 'vz', wstd: PERS_ART_STD.includes(art) ? wstd : null, gehalt: g, koepfe: SA.map((x) => Math.max(0.1, Math.round(kb * x / mittel * 10) / 10)), wg: { m: 10, p: 0 }, ug: { m: 5, p: 0 } });
    });
    p.pers = { stellen, tarif, saetze: {} };
    [PERS_LOHN, PERS_GEHALT].forEach((kt) => {
      const ss = stellen.filter((s) => s.konto === kt), soll = sum(Array.from({ length: 12 }, (_, j) => pKt(p, kt, j)));
      if (!ss.length || soll <= 0) return;
      const ist = sum(ss.map((s) => sum(persStelleW(p, s).brutto))), c = ist > 0 ? soll / ist : 1;
      ss.forEach((s) => { s.gehalt = Math.round(s.gehalt * c); });
    });
    return { stellen, tarif, arten: 1 };
  }
  // Musterpläne eines früheren Stands: Beschäftigungsart und Wochenstunden aus den Rollen des Branchenpakets, Vollzeit-Wochenstunden aus den Stammdaten
  function persArtenMuster(m, p) {
    const rollen = {}; persRollen(m).forEach(([bez, , , , art, wstd]) => { rollen[bez] = [art, wstd]; });
    rollen['Aushilfen (Teilzeit)'] = ['aush', 15];
    p.pers.stellen.forEach((s) => { const x = rollen[s.bez]; if (!s.art) { s.art = (x && x[0]) || 'vz'; s.wstd = x && PERS_ART_STD.includes(x[0]) ? x[1] : null; } });
    if (p.pers.saetze && p.pers.saetze.vzstd == null && p.status !== 'frei') p.pers.saetze.vzstd = persSatz('vzstd', m).satz;
    p.pers.arten = 1;
  }
  // Andere Pläne ohne Grundlage mit Teilplan: je Lohn- und Gehaltskonto (und KOST1) eine Stelle mit einem Kopf und dem Ø-Monatswert
  function persAusPlan(p) {
    const stellen = [];
    Object.values(p.z).filter((z) => [PERS_LOHN, PERS_GEHALT].includes(z.konto) && !z.anp && !z.k2 && sum(z.w)).forEach((z) => {
      stellen.push({ id: 's' + (stellen.length + 1), bez: (z.konto === PERS_LOHN ? 'Löhne' : 'Gehälter') + (z.k1 ? ' KOST1 ' + z.k1 : '') + ' (aus dem Plan, Köpfe und Gehalt eintragen)', konto: z.konto, k1: z.k1 || '', art: 'vz', wstd: null,
        gehalt: cent(sum(z.w) / 12), koepfe: Array(12).fill(1), wg: { m: 10, p: 0 }, ug: { m: 5, p: 0 } });
    });
    return { stellen, tarif: { p: 0, ab: 3 }, arten: 1 };
  }
  // Aus der Grundlage: gleiches Jahr wie dort; Folgejahr mit den Köpfen und Gehältern des Dezembers (Tariferhöhung eingerechnet)
  function persAusGrundlage(g, y) {
    const x = JSON.parse(JSON.stringify({ stellen: g.pers.stellen, tarif: g.pers.tarif, arten: 1 }));
    if (g.jahr === y) return x;
    const t = x.tarif || {};
    x.stellen.forEach((s) => { const k = s.koepfe[11]; s.koepfe = Array(12).fill(k); if (+t.p && +t.ab <= 11) s.gehalt = cent(s.gehalt * (1 + t.p / 100)); });
    x.tarif = { p: 0, ab: 3 };
    return x;
  }
  // Teilplan einrichten: aus der Grundlage (gleiches Jahr oder Vorjahr), bei Musterplänen aus dem Branchenpaket, sonst aus den Planzeilen.
  // Ohne festgelegten Nebenkostensatz gibt es keinen Teilplan; die Oberfläche nennt die Lücke.
  function persEinrichten(m, p, g) {
    const sa = persSaetzeAkt(m); if (sa.nk == null) return false;
    const x = g && g.pers ? persAusGrundlage(g, p.jahr) : p.quelle && p.quelle.art === 'muster' && mandObj(m).muster ? persMuster(m, p) : persAusPlan(p);
    p.pers = Object.assign(x, { saetze: sa, quelle: g && g.pers ? 'aus „' + g.titel + '“ (' + g.jahr + ')' : p.quelle && p.quelle.art === 'muster' ? 'Musterdaten: Stellen des Branchenpakets, Gehälter auf den Plan abgestimmt' : 'aus den Planzeilen' });
    persRechnen(p); return true;
  }
  // Neue Sätze in den Stammdaten wirken auf alle Pläne im Entwurf; freigegebene Pläne behalten ihren Stand
  function persSaetzeNeu(m) {
    const sa = persSaetzeAkt(m);
    planStand(m).plaene.forEach((p) => { if (p.pers && p.status !== 'frei') { p.pers.saetze = sa; persRechnen(p); } });
    planGeaendert(m);
  }

  // Oberfläche: Beträge einer Stelle mit weniger als drei Köpfen sind Gehälter einzelner Personen (Recht „Gehälter“)
  const persVerdeckt = (s) => !flag('gehalt') && Math.max(0, ...s.koepfe.map((k) => +k || 0)) < 3;
  const persK = (v) => nf1.format(Math.round((+v || 0) * 10) / 10).replace(/,0$/, '');
  const persHkA = (p, e, id, j) => attr({ act: 'pershk', p: p.id, e, id, j });
  const persMonatTxt = (p, j) => M[pI0(p.jahr) + j].lang;
  function persGrid(p) {
    const ed = planDarf(p), i0 = pI0(p.jahr), mo = M.slice(i0, i0 + 12), dis = ed ? '' : ' readonly';
    if (!p.pers) {
      const sa = persSaetzeAkt(S.mandant);
      return '<p class="small" style="margin:0 0 10px;line-height:1.5">Der Teilplan Personal führt Löhne, Gehälter und Arbeitgeber-Nebenkosten aus Stellen mit Köpfen je Monat und Ø-Gehalt; Liquidität und Bilanz folgen.</p>' +
        (sa.nk == null ? '<div class="hint wn">Für diesen Mandanten ist kein Satz für die Arbeitgeber-Nebenkosten festgelegt. Ohne ihn rechnet Delta keinen Teilplan Personal; Löhne und Gehälter bleiben Zeilen des Ergebnisplans. <a href="#/daten">In den Stammdaten festlegen</a></div>'
          : '<div class="hint">Dieser Plan hat noch keinen Teilplan Personal; Löhne und Gehälter sind Zeilen des Ergebnisplans.' + (ed ? ' <button class="btn br" data-act="perseinr" style="margin-left:8px">Teilplan Personal einrichten</button><div class="small" style="margin-top:6px">Übernimmt die Stellen der Grundlage, sonst je Lohn- und Gehaltskonto eine Stelle aus den Planzeilen; danach führt der Teilplan diese Konten.</div>' : '') + '</div>');
    }
    const R = persWerte(p), sa = p.pers.saetze, t = p.pers.tarif || {};
    const ber = (name, w, e, id, ziel, fett) => '<tr' + (fett ? ' class="s"' : '') + '><td class="l">' + name + (ziel ? ' <span class="small">→ ' + ziel + '</span>' : '') + '</td>' + w.map((v, j) => '<td class="click" ' + persHkA(p, e, id, j) + ' title="Herkunft anzeigen">' + z0(v) + '</td>').join('') +
      '<td class="click" ' + persHkA(p, e, id, 'jahr') + ' title="Herkunft anzeigen"><b>' + z0(sum(w)) + '</b></td></tr>';
    const kopf = (tx, sub) => '<tr class="h"><td class="l" colspan="14"><b>' + tx + '</b>' + (sub ? ' <span class="small">· ' + sub + '</span>' : '') + '</td></tr>';
    const K = persKz(p);
    let h = kopf('Stellen', 'Köpfe je Monat (eine Nachkommastelle), darunter das Brutto; Vollzeitäquivalente unter „Kennzahlen“');
    p.pers.stellen.forEach((st) => {
      const w = R.stellen[st.id], verd = persVerdeckt(st), art = persArt(st);
      h += '<tr><td class="l"><button class="pname" ' + attr({ act: 'persst', s: st.id }) + ' title="Stelle bearbeiten">' + esc(st.bez) + '</button><div class="small">' + persArtName(art) + (art !== 'vz' && st.wstd ? ', ' + persStdTxt(st.wstd) + ' je Woche' : '') + ' · ' + (st.konto === PERS_LOHN ? 'Löhne 6000' : 'Gehälter 6020') + (st.k1 ? ' · KOST1 ' + esc(st.k1) : '') + ' · Ø ' + (verd ? '•••' : eur(st.gehalt)) + ' je Kopf</div></td>' +
        mo.map((m, j) => { const mk = 'pers:' + st.id + ':' + j, man = !!p.meta[mk]; return '<td><input class="cell' + (man ? ' man' : '') + '" ' + attr({ pk: st.id, j }) + ' value="' + persK(st.koepfe[j]) + '" inputmode="decimal" aria-label="' + esc(st.bez + ' Köpfe ' + m.kurz) + '"' + (man ? ' title="' + esc(p.meta[mk].wer + ', ' + p.meta[mk].am + ' · vorher ' + p.meta[mk].von) + '"' : '') + dis + '></td>'; }).join('') +
        '<td class="small">Ø ' + persK(sum(st.koepfe) / 12) + '</td></tr>';
      h += '<tr class="pkost"><td class="l small" style="padding-left:24px">Brutto</td>' + w.brutto.map((v, j) => '<td class="click small" ' + persHkA(p, 'b', st.id, j) + ' title="Herkunft anzeigen">' + (verd ? '•••' : z0(v)) + '</td>').join('') +
        '<td class="click small" ' + persHkA(p, 'b', st.id, 'jahr') + ' title="Herkunft anzeigen">' + (verd ? '•••' : z0(sum(w.brutto))) + '</td></tr>';
    });
    if (!p.pers.stellen.length) h += '<tr><td class="l small" colspan="14">Noch keine Stelle angelegt.</td></tr>';
    const kt = (nr) => mo.map((_, j) => sum(Object.values(R.gruppen).filter((g) => g.konto === nr).map((g) => g.brutto[j])));
    h += kopf('Personalkosten', 'führen die Zeilen des Ergebnisplans') + ber('Löhne', kt(PERS_LOHN), 'kt', PERS_LOHN, 'Konto 6000') + ber('Gehälter', kt(PERS_GEHALT), 'kt', PERS_GEHALT, 'Konto 6020') +
      ber('Sozialversicherung und Umlagen', R.sv, 'nk', 'sv', 'Konto 6110') + ber('Berufsgenossenschaft', R.bg, 'nk', 'bg', 'Konto 6130') + ber('Personalkosten gesamt', R.brutto.map((v, j) => cent(v + R.nkSumme[j])), 'pk', 'pk', 'Ergebnisplan', true);
    // Kennzahlen: Köpfe und Vollzeitäquivalente; Jahreswert = Ø der zwölf Monate, Personalkosten je FTE = Kosten / Ø-FTE
    const kzZ = (name, arr, e, fmt, jahr, sub) => '<tr class="pkz"><td class="l">' + name + (sub ? ' <span class="small">' + sub + '</span>' : '') + '</td>' + arr.map((v, j) => '<td class="click" ' + persHkA(p, e, 'kz', j) + ' title="Herkunft anzeigen">' + (v == null ? '–' : fmt(v)) + '</td>').join('') +
      '<td class="click" ' + persHkA(p, e, 'kz', 'jahr') + ' title="Herkunft anzeigen"><b>' + (jahr == null ? '–' : typeof jahr === 'string' ? jahr : fmt(jahr)) + '</b></td></tr>';
    h += kopf('Kennzahlen', 'Jahr: Ø der Monate; Personalkosten je FTE im Jahr = Personalkosten / Ø-FTE') + kzZ('Köpfe', K.koepfe, 'kk', persK, nf2.format(r2(sum(K.koepfe) / 12)));
    if (K.fte) h += kzZ('Vollzeitäquivalente (FTE)', K.fte, 'fte', (v) => nf2.format(v), sum(K.fte) / 12, 'bei ' + persStdTxt(K.vz) + ' je Woche') + kzZ('FTE ohne Auszubildende', K.fteOhne, 'fteo', (v) => nf2.format(v), sum(K.fteOhne) / 12) +
      kzZ('Personalkosten je FTE', K.pk.map((_, j) => persJeFte(K, j)), 'pkfte', z0, persJeFte(K, 'jahr'));
    else h += '<tr><td class="l small" colspan="14"><span class="neg">Vollzeitäquivalente fehlen:</span> Für diesen Mandanten sind keine Vollzeit-Wochenstunden festgelegt. <a href="#/daten">In den Stammdaten festlegen</a></td></tr>';
    if (R.abzug) {
      const soz = persSozial(p, R);
      h += kopf('Zahlungen', 'Nettolöhne und Sozialversicherung im Monat, Lohnsteuer im Folgemonat') + ber('Nettolöhne', R.netto, 'liq', 'netto', 'Liquidität: Löhne und Gehälter') +
        ber('Sozialversicherung und Lohnsteuer', soz, 'liq', 'sozial', 'Liquidität: Sozialabgaben und Lohnsteuer') + ber('Lohnsteuer des Monats, offen am Monatsende', R.lst, 'liq', 'lst', 'Bilanz: sonstige Verbindlichkeiten');
    }
    const satzA = (k) => '<span class="click" ' + persHkA(p, 'satz', k, 0) + ' title="Herkunft anzeigen">' + persSatzTxt(sa[k]) + '</span>';
    const info = '<p class="small" style="margin:0 0 10px;line-height:1.5">Der Teilplan führt Löhne (6000), Gehälter (6020) und die Arbeitgeber-Nebenkosten (6110, 6130) im Ergebnisplan; dort sind diese Zeilen gesperrt, Abweichungen nur über „Anpassung“ mit Grund. Nettolöhne, Sozialversicherung und Lohnsteuer folgen in der Liquiditätsplanung, die Bilanz über Liquidität und Ergebnis. ' +
      (p.grund ? 'Plan „' + esc(p.titel) + '“ ist Grundlage ' + p.jahr + '.' : 'Dieser Plan wirkt auf Liquidität und Bilanz, sobald er Grundlage ist.') + (p.pers.quelle ? ' Eingerichtet ' + esc(p.pers.quelle) + '.' : '') + '</p>';
    const saetze = '<div class="pers-saetze small">Sätze in diesem Plan: Arbeitgeber-Nebenkosten ' + satzA('nk') + (sa.bg ? ' (davon Berufsgenossenschaft ' + p1(sa.bg * 100) + ' laut SuSa)' : '') + ' · Abzüge vom Brutto: Sozialversicherung Arbeitnehmer ' + satzA('ansv') + ', Lohnsteuer ' + satzA('lst') +
      ' · Vollzeit <span class="click" ' + persHkA(p, 'satz', 'vzstd', 0) + ' title="Herkunft anzeigen">' + persStdTxt(persVz(p).v) + '</span> je Woche' +
      ' · <a href="#/daten">Stammdaten</a>' + (p.status === 'frei' ? ' · freigegebener Plan: Sätze vom ' + esc(String(sa.am || '').slice(0, 10)) : '') + '</div>';
    const tarif = '<div class="pers-tarif small">Tariferhöhung <input class="eingabe zahl" ' + attr({ ptarif: 'p' }) + ' value="' + nf1.format(+t.p || 0) + '" inputmode="decimal" style="width:64px" aria-label="Tariferhöhung in Prozent"' + dis + '> % ab ' +
      '<select class="sel" ' + attr({ ptarif: 'ab' }) + ' aria-label="Monat der Tariferhöhung"' + (ed ? '' : ' disabled') + '>' + mo.map((m, j) => '<option value="' + j + '"' + (+t.ab === j ? ' selected' : '') + '>' + MLANG_(i0 + j) + '</option>').join('') + '</select> für alle Stellen' +
      (ed ? ' <button class="btn gh" data-act="persst" data-s="" style="margin-left:auto">Stelle hinzufügen</button>' : '') + '</div>';
    const luecke = R.abzug ? '' : '<div class="hint wn" style="margin-bottom:10px">Abzüge vom Brutto (Sozialversicherung Arbeitnehmer, Lohnsteuer) sind nicht festgelegt. Bis dahin folgt die Liquidität dem Teilplan nicht. <a href="#/daten">In den Stammdaten festlegen</a></div>';
    return info + saetze + tarif + luecke + '<div class="tbox"><table class="t ptab tplan">' + teilKopf(p, 'Stelle') + '<tbody>' + h + '</tbody></table></div>';
  }
  // Sozialabgaben und Lohnsteuer je Monat: Arbeitnehmeranteil + Nebenkosten + Lohnsteuer des Vormonats (Januar: Dezember des Vorjahres)
  function persSozial(p, R) {
    const vor = planStand(S.mandant).plaene.find((x) => x.grund && x.jahr === p.jahr - 1 && x.pers), dez = persDezLst(p, vor);
    return R.brutto.map((_, j) => cent(R.ansv[j] + R.nkSumme[j] + (j ? R.lst[j - 1] : dez.v)));
  }
  function persDezLst(p, vor) {
    if (vor && persWerte(vor).abzug) return { v: persWerte(vor).lst[11], quelle: 'aus dem Teilplan Personal „' + vor.titel + '“', act: persHkA(vor, 'liq', 'lst', 11) };
    const i = pI0(p.jahr) - 1, k = data().konten, w = (nr) => { const x = k[nr]; if (!x) return 0; return (i <= iIst ? x.ist[i] : x.plan[i]) || 0; };
    const b = cent(w(PERS_LOHN) + w(PERS_GEHALT));
    return { v: cent(b * p.pers.saetze.lst / 100), quelle: 'Löhne und Gehälter ' + M[i].lang + ' ' + (i <= iIst ? 'laut SuSa' : 'laut Plan') + ' ' + eur(b) + ' × Lohnsteuer ' + persSatzTxt(p.pers.saetze.lst) };
  }
  // Herkunft jeder Zahl des Teilplans
  function persHk(pid, e, id, jj) {
    const hkP = (t, sub, o) => hkDrawer(t, sub, Object.assign({ formelUnten: true }, o));   // Formel unten, aufklappbar
    const p = PLAENE().find((x) => x.id === pid) || aktPlan(); if (!p.pers) return;
    const R = persWerte(p), ganz = jj === 'jahr', j = ganz ? null : +jj, i0 = pI0(p.jahr), sa = p.pers.saetze, mon = ganz ? 'Jahr ' + p.jahr : persMonatTxt(p, j), quelle = 'Teilplan Personal im Plan „' + esc(p.titel) + '“ (' + p.jahr + ')';
    const jahrZeilen = (arr, ee, iid) => { const g = ganzMitRest(arr, sum(arr)); return { zeilen: arr.map((v, x) => ({ zellen: [M[i0 + x].lang, eur(g[x])], act: persHkA(p, ee, iid, x) })), summe: sum(arr), formel: '<b>Jahreswert</b> = Summe der zwölf Monate (Rundungsrest im Dezember)' }; };
    const teileZeilen = (teile, total) => { const g = ganzMitRest(teile.map((t) => t.v), total); return teile.map((t, n) => ({ zellen: [t.label, eur(g[n])], act: t.act })); };
    if (e === 'satz') {
      const k = id, d = PERS_SAETZE.concat(PERS_ZEIT).find((x) => x[0] === k), v = persVerlauf(k, S.mandant), ft = (x) => persVorgabeTxt(k, x), vzP = k === 'vzstd' ? persVz(p) : null;
      return hkP(d[1], d[2], { kopf: ['Festlegung', k === 'vzstd' ? 'Stunden' : 'Satz'], fmt: ft,
        zeilen: v.map((x) => ({ zellen: [esc(x.am.slice(0, 10) + ' · ' + x.wer + (x.grund ? ' · ' + x.grund : '')) + (x.alt != null ? ' <span class="small">(vorher ' + ft(x.alt) + ')</span>' : ''), ft(x.satz)] })),
        leer: 'Noch nicht festgelegt.',
        formel: vzP ? '<b>Im Plan</b>: ' + ft(vzP.v) + (vzP.plan ? (p.status === 'frei' ? ', Stand der Freigabe (' + esc(String(sa.am || '').slice(0, 10)) + ')' : ', jeweils der aktuelle Wert aus den Stammdaten') : ', aktueller Wert aus den Stammdaten (der Plan stammt aus einem früheren Stand ohne eigenen Wert)')
          : '<b>Im Plan</b>: ' + persSatzTxt(sa[k]) + (p.status === 'frei' ? ', Stand der Freigabe (' + esc(String(sa.am || '').slice(0, 10)) + ')' : ', jeweils der aktuelle Satz aus den Stammdaten'),
        nach: k === 'nk' ? '<p class="small">Verteilt auf 6110 (Sozialversicherung und Umlagen) und 6130 (Berufsgenossenschaft) im Verhältnis laut SuSa: Anteil BG ' + p1((sa.bg || 0) * 100) + '.</p>' : '', quelle: 'Stammdaten des Mandanten, mit Verlauf' });
    }
    if (e === 'b') {
      const st = p.pers.stellen.find((x) => x.id === id); if (!st) return; const w = R.stellen[st.id];
      if (persVerdeckt(st)) return hkP(esc(st.bez), mon, { formel: 'Weniger als drei Köpfe: Gehälter einzelner Personen sieht nur, wer das Recht „Gehälter“ hat.', zeilen: [], leer: 'Keine Berechtigung.' });
      if (ganz) return hkP(esc(st.bez) + ': Brutto', mon, Object.assign(jahrZeilen(w.brutto, 'b', st.id), { quelle }));
      const t = p.pers.tarif || {}, tar = +t.p && j >= +t.ab;
      return hkP(esc(st.bez) + ': Brutto', mon, { formel: '<b>Brutto</b> = Köpfe × Gehalt je Kopf + Sonderzahlung<br>' + persK(w.k[j]) + ' Köpfe × ' + nf2.format(w.g[j]) + ' ' + WS() + ' = ' + nf2.format(w.lauf[j]) + ' ' + WS() +
          '<br>Gehalt je Kopf = Ø-Gehalt ' + nf2.format(st.gehalt) + ' ' + WS() + (tar ? ' × (1 + ' + nf1.format(t.p) + ' % Tariferhöhung ab ' + MLANG_(i0 + +t.ab) + ')' : '') + (w.sp[j] ? '<br>Sonderzahlung = ' + nf1.format(w.sp[j]) + ' % des laufenden Brutto' : ''),
        zeilen: [{ zellen: ['Laufendes Brutto', eur(w.lauf[j])] }, { zellen: ['Sonderzahlung', eur(w.sonder[j])] }], summe: w.brutto[j], summeLabel: '= Brutto', quelle: quelle + (p.meta['pers:' + st.id + ':' + j] ? '; Köpfe geändert ' + esc(p.meta['pers:' + st.id + ':' + j].wer + ', ' + p.meta['pers:' + st.id + ':' + j].am) : '') });
    }
    if (e === 'kt') {
      const ss = p.pers.stellen.filter((x) => x.konto === id), arr = Array.from({ length: 12 }, (_, x) => sum(ss.map((st) => R.stellen[st.id].brutto[x])));
      const titel = (id === PERS_LOHN ? 'Löhne' : 'Gehälter') + ' (Konto ' + id + ')';
      if (ganz) return hkP(titel, mon, Object.assign(jahrZeilen(arr, 'kt', id), { quelle }));
      const offen = ss.filter((st) => !persVerdeckt(st)), zu = ss.filter(persVerdeckt);
      const teile = offen.map((st) => ({ label: esc(st.bez) + (st.k1 ? ' <span class="small">KOST1 ' + esc(st.k1) + '</span>' : ''), v: R.stellen[st.id].brutto[j], act: persHkA(p, 'b', st.id, j) }))
        .concat(zu.length ? [{ label: zu.length + ' Stelle' + (zu.length > 1 ? 'n' : '') + ' mit weniger als drei Köpfen <span class="small">(einzeln nur mit Recht „Gehälter“)</span>', v: sum(zu.map((st) => R.stellen[st.id].brutto[j])) }] : []);
      return hkP(titel, mon, { formel: '<b>' + titel + '</b> = Brutto aller Stellen dieses Kontos', zeilen: teileZeilen(teile, arr[j]), summe: arr[j], quelle });
    }
    if (e === 'nk') {
      const arr = id === 'sv' ? R.sv : id === 'bg' ? R.bg : R.nkSumme, titel = id === 'sv' ? 'Sozialversicherung und Umlagen (6110)' : id === 'bg' ? 'Berufsgenossenschaft (6130)' : 'Arbeitgeber-Nebenkosten';
      if (ganz) return hkP(titel, mon, Object.assign(jahrZeilen(arr, 'nk', id), { quelle }));
      const anteil = id === 'sv' ? '× (1 − Anteil BG ' + p1((sa.bg || 0) * 100) + ')' : id === 'bg' ? '× Anteil BG ' + p1((sa.bg || 0) * 100) + ' laut SuSa' : '';
      const teile = Object.values(R.nkGr).map((n) => ({ label: (n.k1 ? 'KOST1 ' + esc(n.k1) : 'ohne KOST') + ': Brutto ' + eur(n.brutto[j]) + ' × ' + persSatzTxt(sa.nk) + ' ' + anteil, v: (id === 'sv' ? n.sv : id === 'bg' ? n.bg : n.nk)[j] }));
      return hkP(titel, mon, { formel: '<b>' + titel + '</b> = Brutto × Satz der Arbeitgeber-Nebenkosten ' + anteil + ' <span class="click" ' + persHkA(p, 'satz', 'nk', 0) + '>Satz ' + persSatzTxt(sa.nk) + '</span>', zeilen: teileZeilen(teile, arr[j]), summe: arr[j], quelle });
    }
    if (e === 'pk' || e === 'brutto') {
      const pk = e === 'pk', arr = pk ? R.brutto.map((v, x) => cent(v + R.nkSumme[x])) : R.brutto;
      if (ganz) return hkP(pk ? 'Personalkosten gesamt' : 'Brutto gesamt', mon, Object.assign(jahrZeilen(arr, e, id), { quelle }));
      const kt = (nr) => sum(p.pers.stellen.filter((st) => st.konto === nr).map((st) => R.stellen[st.id].brutto[j]));
      const teile = [{ label: 'Löhne (6000)', v: kt(PERS_LOHN), act: persHkA(p, 'kt', PERS_LOHN, j) }, { label: 'Gehälter (6020)', v: kt(PERS_GEHALT), act: persHkA(p, 'kt', PERS_GEHALT, j) }]
        .concat(pk ? [{ label: 'Sozialversicherung und Umlagen (6110)', v: R.sv[j], act: persHkA(p, 'nk', 'sv', j) }, { label: 'Berufsgenossenschaft (6130)', v: R.bg[j], act: persHkA(p, 'nk', 'bg', j) }] : []);
      return hkP(pk ? 'Personalkosten gesamt' : 'Brutto gesamt', mon, { formel: pk ? '<b>Personalkosten</b> = Löhne + Gehälter + Arbeitgeber-Nebenkosten' : '<b>Brutto</b> = Löhne + Gehälter', zeilen: teileZeilen(teile, arr[j]), summe: arr[j], quelle });
    }
    if (e === 'liq') {
      if (!R.abzug) return;
      const soz = persSozial(p, R), arr = id === 'netto' ? R.netto : id === 'lst' ? R.lst : soz;
      const titel = id === 'netto' ? 'Nettolöhne' : id === 'lst' ? 'Lohnsteuer des Monats' : 'Sozialversicherung und Lohnsteuer';
      if (ganz) return hkP(titel, mon, Object.assign(jahrZeilen(arr, 'liq', id), { quelle }));
      let teile, formel;
      if (id === 'netto') { formel = '<b>Nettolöhne</b> = Brutto − Sozialversicherung Arbeitnehmer − Lohnsteuer; gezahlt im Monat'; teile = [{ label: 'Brutto', v: R.brutto[j], act: persHkA(p, 'brutto', 'b', j) }, { label: '− Sozialversicherung Arbeitnehmer (' + persSatzTxt(sa.ansv) + ')', v: -R.ansv[j], act: persHkA(p, 'satz', 'ansv', 0) }, { label: '− Lohnsteuer (' + persSatzTxt(sa.lst) + ')', v: -R.lst[j], act: persHkA(p, 'satz', 'lst', 0) }]; }
      else if (id === 'lst') { formel = '<b>Lohnsteuer</b> = Brutto × ' + persSatzTxt(sa.lst) + '; fällig am 10. des Folgemonats, bis dahin in den sonstigen Verbindlichkeiten'; teile = [{ label: 'Brutto ' + eur(R.brutto[j]) + ' × ' + persSatzTxt(sa.lst), v: R.lst[j], act: persHkA(p, 'satz', 'lst', 0) }]; }
      else {
        const vor = planStand(S.mandant).plaene.find((x) => x.grund && x.jahr === p.jahr - 1 && x.pers), dz = j ? null : persDezLst(p, vor);
        formel = '<b>Sozialversicherung und Lohnsteuer</b> = Arbeitnehmeranteil + Arbeitgeber-Nebenkosten des Monats + Lohnsteuer des Vormonats';
        teile = [{ label: 'Sozialversicherung Arbeitnehmer (' + persSatzTxt(sa.ansv) + ' vom Brutto)', v: R.ansv[j], act: persHkA(p, 'satz', 'ansv', 0) }, { label: 'Arbeitgeber-Nebenkosten', v: R.nkSumme[j], act: persHkA(p, 'nk', 'nk', j) },
          j ? { label: 'Lohnsteuer ' + MLANG_(i0 + j - 1), v: R.lst[j - 1], act: persHkA(p, 'liq', 'lst', j - 1) } : { label: 'Lohnsteuer ' + MLANG_(i0 - 1) + ' <span class="small">(' + esc(dz.quelle) + ')</span>', v: dz.v, act: dz.act }];
      }
      return hkP(titel, mon, { formel, zeilen: teileZeilen(teile, arr[j]), summe: arr[j], quelle: quelle + (id === 'lst' ? '' : '; fließt in die Liquiditätsplanung, wenn der Plan Grundlage ist') });
    }
    // Kennzahlen: Köpfe und Vollzeitäquivalente je Beschäftigungsart bis zur Stelle; Jahreswert = Ø der zwölf Monate
    const K = persKz(p), f2 = (v) => nf2.format(v), vzA = '<span class="click" ' + persHkA(p, 'satz', 'vzstd', 0) + ' title="Herkunft anzeigen">' + persStdTxt(K.vz) + '</span>';
    const schnitt = (arr, ee, iid, fmt) => ({ kopf: ['Monat', 'Wert'], fmt, zeilen: arr.map((v, x) => ({ zellen: [M[i0 + x].lang, fmt(v)], act: persHkA(p, ee, iid, x) }))
      .concat([{ zellen: ['Summe der Monate', fmt(r2(sum(arr)))], cls: 's' }, { zellen: ['<b>Ø = Summe / 12</b>', '<b>' + nf2.format(r2(sum(arr) / 12)) + '</b>'], cls: 's' }]), quelle });
    if (['fte', 'fteo', 'fa'].includes(e) && !K.fte) return hkP('Vollzeitäquivalente', mon, { formel: 'Für diesen Mandanten sind keine Vollzeit-Wochenstunden festgelegt; ohne sie rechnet Delta keine Vollzeitäquivalente.', zeilen: [], leer: 'Lücke: Vollzeit-Wochenstunden in den Stammdaten festlegen.' });
    if (e === 'kk' || e === 'fte' || e === 'fteo') {
      const fte = e !== 'kk', arr = e === 'kk' ? K.koepfe : e === 'fte' ? K.fte : K.fteOhne, fmt = fte ? f2 : persK;
      const titel = e === 'kk' ? 'Köpfe' : e === 'fte' ? 'Vollzeitäquivalente (FTE)' : 'FTE ohne Auszubildende';
      if (ganz) return hkP(titel + ' (Ø ' + p.jahr + ')', mon, schnitt(arr, e, id, fmt));
      const arten = PERS_ARTEN.filter(([a]) => K.arten[a].ids.length && !(e === 'fteo' && a === 'azubi'));
      return hkP(titel, mon, { kopf: ['Beschäftigungsart', fte ? 'FTE' : 'Köpfe'], fmt,
        formel: fte ? '<b>Vollzeitäquivalente</b> = Summe je Stelle: Köpfe × Wochenstunden je Kopf / Vollzeit-Wochenstunden (' + vzA + '), auf 0,01 gerundet' + (e === 'fteo' ? '; ohne Auszubildende' : '') : '<b>Köpfe</b> = Summe der Köpfe aller Stellen',
        zeilen: arten.map(([a, n]) => ({ zellen: [n, fmt((fte ? K.arten[a].fte : K.arten[a].koepfe)[j])], act: persHkA(p, fte ? 'fa' : 'ka', a, j) })), summe: arr[j], summeLabel: '= ' + titel, quelle });
    }
    if (e === 'ka' || e === 'fa') {
      const fte = e === 'fa', A = K.arten[id]; if (!A) return;
      const arr = fte ? A.fte : A.koepfe, fmt = fte ? f2 : persK, titel = persArtName(id) + ': ' + (fte ? 'Vollzeitäquivalente' : 'Köpfe');
      if (ganz) return hkP(titel + ' (Ø ' + p.jahr + ')', mon, schnitt(arr, e, id, fmt));
      const ss = p.pers.stellen.filter((st) => A.ids.includes(st.id));
      return hkP(titel, mon, { kopf: fte ? ['Stelle', 'Köpfe × Stunden / Vollzeit', 'FTE'] : ['Stelle', 'Köpfe'], fmt,
        formel: fte ? '<b>FTE je Stelle</b> = Köpfe × Wochenstunden je Kopf / ' + vzA + (['vz', 'azubi'].includes(id) ? '; ohne eigene Wochenstunden zählen ' + (id === 'vz' ? 'Vollzeitstellen' : 'Auszubildende') + ' voll' : '') : '<b>Köpfe</b> = Summe der Köpfe dieser Beschäftigungsart',
        zeilen: ss.map((st) => ({ zellen: fte ? [esc(st.bez), persK(st.koepfe[j]) + ' × ' + persStdTxt(K.stellen[st.id].wstd) + ' / ' + persStdTxt(K.vz), f2(K.stellen[st.id].fte[j])] : [esc(st.bez), persK(st.koepfe[j])], act: p.id === aktPlan().id ? attr({ act: 'persst', s: st.id }) : '' })),
        summe: arr[j], summeLabel: '= ' + persArtName(id), quelle: quelle + (p.id === aktPlan().id ? ' · Klick auf eine Stelle öffnet sie' : '') });
    }
    if (e === 'pkfte') {
      if (!K.fte) return;
      const v = persJeFte(K, ganz ? 'jahr' : j);
      if (ganz) {
        const fd = sum(K.fte) / 12;
        return hkP('Personalkosten je FTE (' + p.jahr + ')', mon, { kopf: ['Bestandteil', 'Wert'], fmt: (x) => x, formel: '<b>Personalkosten je FTE</b> = Personalkosten des Jahres / Ø-FTE (Summe der Zähler / Summe der Nenner × 12)',
          zeilen: [{ zellen: ['Personalkosten des Jahres', eur(sum(K.pk))], act: persHkA(p, 'pk', 'pk', 'jahr') }, { zellen: ['Ø-FTE', f2(fd)], act: persHkA(p, 'fte', 'kz', 'jahr') },
            { zellen: ['<b>= Personalkosten je FTE</b>', '<b>' + (v == null ? '–' : eur(v)) + '</b>'], cls: 's' }], quelle });
      }
      return hkP('Personalkosten je FTE', mon, { kopf: ['Bestandteil', 'Wert'], fmt: (x) => x, formel: '<b>Personalkosten je FTE</b> = Personalkosten des Monats / FTE des Monats',
        zeilen: [{ zellen: ['Personalkosten', eur(K.pk[j])], act: persHkA(p, 'pk', 'pk', j) }, { zellen: ['FTE', f2(K.fte[j])], act: persHkA(p, 'fte', 'kz', j) },
          { zellen: ['<b>= Personalkosten je FTE</b>', '<b>' + (v == null ? '–' : eur(v)) + '</b>'], cls: 's' }], quelle });
    }
  }
  // Stelle anlegen oder bearbeiten
  function persStelleDrawer(sid) {
    const p = aktPlan(), ed = planDarf(p), st = p.pers.stellen.find((x) => x.id === sid), neu = !st, x = st || { bez: '', konto: PERS_GEHALT, k1: '', art: 'vz', wstd: null, gehalt: 0, koepfe: Array(12).fill(1), wg: { m: 10, p: 0 }, ug: { m: 5, p: 0 } };
    const art = persArt(x), vz = persVz(p);
    const verd = st && persVerdeckt(st), dis = ed ? '' : ' disabled', i0 = pI0(p.jahr);
    const monSel = (idn, v) => '<select class="sel" id="' + idn + '"' + dis + '>' + Array.from({ length: 12 }, (_, j) => '<option value="' + j + '"' + (+v === j ? ' selected' : '') + '>' + MLANG_(i0 + j) + '</option>').join('') + '</select>';
    const feld = (l, html) => '<label class="small" style="display:block;margin:10px 0 4px">' + l + '</label>' + html;
    drawer(neu ? 'Stelle hinzufügen' : esc(x.bez), 'Teilplan Personal · ' + esc(p.titel) + ' (' + p.jahr + ')',
      feld('Bezeichnung', '<input class="eingabe" id="ps-bez" value="' + esc(x.bez) + '" style="width:100%"' + dis + '>') +
      feld('Konto', '<select class="sel" id="ps-konto"' + dis + '><option value="' + PERS_LOHN + '"' + (x.konto === PERS_LOHN ? ' selected' : '') + '>6000 Löhne</option><option value="' + PERS_GEHALT + '"' + (x.konto === PERS_GEHALT ? ' selected' : '') + '>6020 Gehälter</option></select>') +
      feld('KOST1 (Kostenstelle, optional)', '<input class="eingabe" id="ps-k1" value="' + esc(x.k1 || '') + '" style="width:120px"' + dis + '>') +
      feld('Beschäftigungsart', '<select class="sel" id="ps-art"' + dis + '>' + PERS_ARTEN.map(([k, n]) => '<option value="' + k + '"' + (art === k ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>') +
      feld('Wochenstunden je Kopf (Pflicht bei Teilzeit, Minijob, Aushilfen; leer = Vollzeit ' + persStdTxt(vz.v) + ')', '<input class="eingabe zahl" id="ps-wstd" value="' + (art !== 'vz' && x.wstd ? nf1.format(x.wstd).replace(/,0$/, '') : '') + '" inputmode="decimal" style="width:90px"' + dis + '>' +
        '<div class="small" style="margin-top:4px">Vollzeitäquivalente = Köpfe × Wochenstunden / Vollzeit-Wochenstunden. Bei Vollzeit zählen immer die Vollzeit-Wochenstunden; das Ø-Gehalt bleibt je Kopf.</div>') +
      (verd ? '<p class="small" style="margin-top:10px">Weniger als drei Köpfe: Ø-Gehalt nur mit Recht „Gehälter“.</p>' : feld('Ø-Gehalt je Kopf und Monat (brutto, vor Tariferhöhung)', '<input class="eingabe zahl" id="ps-gehalt" value="' + (x.gehalt ? nf2.format(x.gehalt) : '') + '" inputmode="decimal" style="width:140px"' + dis + '>')) +
      feld('Köpfe für alle Monate setzen (leer lassen = Monatswerte behalten)', '<input class="eingabe zahl" id="ps-koepfe" value="' + (neu ? '1' : '') + '" inputmode="decimal" style="width:90px"' + dis + '>') +
      feld('Weihnachtsgeld in % eines Monatsgehalts', '<input class="eingabe zahl" id="ps-wg" value="' + nf1.format(+x.wg.p || 0) + '" inputmode="decimal" style="width:80px"' + dis + '> im ' + monSel('ps-wgm', x.wg.m)) +
      feld('Urlaubsgeld in % eines Monatsgehalts', '<input class="eingabe zahl" id="ps-ug" value="' + nf1.format(+x.ug.p || 0) + '" inputmode="decimal" style="width:80px"' + dis + '> im ' + monSel('ps-ugm', x.ug.m)) +
      (ed ? '<div style="display:flex;gap:8px;margin-top:16px"><button class="btn br" ' + attr({ act: 'persstok', s: sid || '' }) + '>Speichern</button>' + (neu ? '' : '<button class="btn gh" ' + attr({ act: 'persstweg', s: sid }) + '>Stelle löschen</button>') + '</div>' : ''));
  }
  // Personal-Seite, Reiter Gehälter: Teilplan Personal der Grundlagen (laufendes und nächstes Jahr), bearbeitet wird in der Planung
  function persUebersicht() {
    return [BUDJAHR, BUDJAHR + 1].map((y) => {
      const g = grundPlan(y); if (!g) return '';
      if (!g.pers) return '<div class="card"><div class="hd"><h2>Personalplan ' + y + '</h2></div><p class="small">Die Grundlage „' + esc(g.titel) + '“ hat keinen Teilplan Personal. <a href="#" ' + attr({ act: 'perszu', p: g.id }) + '>In der Planung einrichten</a></p></div>';
      const R = persWerte(g), mo = M.slice(pI0(y), pI0(y) + 12);
      return '<div class="card"><div class="hd"><h2>Personalplan ' + y + '</h2><span class="small">aus der Grundlage „' + esc(g.titel) + '“ · in ' + TW() + ' · <a href="#" ' + attr({ act: 'perszu', p: g.id }) + '>im Teilplan bearbeiten</a></span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Stelle</th><th>Köpfe Ø</th>' + mo.map((m) => '<th>' + m.kurz + '</th>').join('') + '<th>Jahr</th></tr></thead><tbody>' +
        g.pers.stellen.map((st) => { const w = R.stellen[st.id], v = persVerdeckt(st); return '<tr><td class="l">' + esc(st.bez) + '</td><td>' + persK(sum(st.koepfe) / 12) + '</td>' + w.brutto.map((x, j) => '<td class="click" ' + persHkA(g, 'b', st.id, j) + '>' + (v ? '•••' : te(x)) + '</td>').join('') + '<td class="click" ' + persHkA(g, 'b', st.id, 'jahr') + '><b>' + (v ? '•••' : te(sum(w.brutto))) + '</b></td></tr>'; }).join('') +
        '<tr class="s"><td class="l">Personalkosten gesamt <span class="small">inkl. Arbeitgeber-Nebenkosten</span></td><td></td>' + R.brutto.map((x, j) => '<td class="click" ' + persHkA(g, 'pk', 'pk', j) + '>' + te(x + R.nkSumme[j]) + '</td>').join('') + '<td class="click" ' + persHkA(g, 'pk', 'pk', 'jahr') + '><b>' + te(sum(R.brutto) + sum(R.nkSumme)) + '</b></td></tr></tbody></table></div></div>';
    }).join('');
  }
  // Stammdaten: Sätze des Teilplans Personal je Mandant, mit Verlauf; Vorschlag aus der SuSa nur auf Klick
  function persKarte() {
    const darf = permR('daten') === 2, q = persSusa(S.mandant);
    const zeile = ([k, n, b]) => {
      const u = persSatz(k), x = u.x, vl = u.verlauf.length > 1 ? '<div class="small">' + u.verlauf.map((y) => (y.alt == null ? '–' : persSatzTxt(y.alt)) + ' → ' + persSatzTxt(y.satz) + ' (' + y.am.slice(0, 10) + ', ' + esc(y.wer) + ')').join(' · ') + '</div>' : '';
      const vor = k === 'nk' && q.satz != null && q.satz !== u.satz ? '<button class="btn gh" ' + attr({ act: 'persvor', k }) + '>Vorschlag aus der SuSa übernehmen: ' + persSatzTxt(q.satz) + '</button>' : '';
      return '<tr><td class="l" style="white-space:normal;min-width:200px"><b>' + n + '</b><div class="small">' + b + '</div></td><td>' + (u.satz == null ? '<b class="neg">fehlt</b>' : persSatzTxt(u.satz)) + '</td><td class="l small" style="white-space:normal;min-width:220px">' + (x ? 'festgelegt ' + esc(x.am.slice(0, 10) + ' · ' + x.wer) + (x.grund ? ' · ' + esc(x.grund) : '') : 'fehlt') + vl + '</td>' +
        (darf ? '<td class="l"><span class="ust-edit"><input class="eingabe zahl" ' + attr({ psatz: k }) + ' value="' + (u.satz == null ? '' : nf1.format(u.satz)) + '" inputmode="decimal" style="width:70px" aria-label="' + esc(n) + ' in Prozent"> % <input class="eingabe" ' + attr({ psatzg: k }) + ' placeholder="Grund" style="width:120px"> <button class="btn gh" ' + attr({ act: 'persok', k }) + '>festlegen</button></span>' + (vor ? '<div style="margin-top:6px">' + vor + '</div>' : '') + '</td>' : '') + '</tr>';
    };
    const fehlt = PERS_SAETZE.filter(([k]) => persSatz(k).satz == null);
    return '<div class="card"><div class="hd"><h2>Personal: Nebenkosten und Abzüge</h2><span class="small">für den Teilplan Personal</span></div><p class="small">Je Mandant festzulegen, mit Verlauf. Neue Sätze wirken auf alle Pläne im Entwurf; freigegebene Pläne behalten ihren Stand. ' +
      (q.satz != null ? 'Laut SuSa ' + M[q.von].kurz + ' – ' + M[q.bis].kurz + ': Nebenkosten (6110 + 6130) ' + eur(q.sv + q.bg) + ' zu Löhnen und Gehältern ' + eur(q.lohn + q.gehalt) + ' = ' + persSatzTxt(q.satz) + '.' : 'Die SuSa enthält noch keine Löhne und Gehälter.') + '</p>' +
      (fehlt.length ? '<div class="hint"><strong>Nicht festgelegt: ' + fehlt.map((f) => f[1]).join(', ') + '.</strong> ' + (fehlt.some((f) => f[0] === 'nk') ? 'Ohne Nebenkostensatz rechnet Delta keinen Teilplan Personal.' : 'Ohne Abzüge folgt die Liquidität dem Teilplan Personal nicht.') + '</div>' : '') +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Satz</th><th>Wert</th><th class="l">Herkunft und Verlauf</th>' + (darf ? '<th class="l">Ändern</th>' : '') + '</tr></thead><tbody>' + PERS_SAETZE.map(zeile).join('') + '</tbody></table></div></div>';
  }
  // Stammdaten: Vollzeit-Wochenstunden und Sollquoten der Zeiterfassung je Mandant, mit Verlauf
  function persZeitKarte() {
    const darf = permR('daten') === 2;
    const zeile = ([k, n, b]) => {
      const u = persSatz(k), x = u.x, ft = (v) => persVorgabeTxt(k, v), vl = u.verlauf.length > 1 ? '<div class="small">' + u.verlauf.map((y) => (y.alt == null ? '–' : ft(y.alt)) + ' → ' + ft(y.satz) + ' (' + y.am.slice(0, 10) + ', ' + esc(y.wer) + ')').join(' · ') + '</div>' : '';
      return '<tr><td class="l" style="white-space:normal;min-width:200px"><b>' + n + '</b><div class="small">' + b + '</div></td><td>' + (u.satz == null ? '<b class="neg">fehlt</b>' : ft(u.satz)) + '</td><td class="l small" style="white-space:normal;min-width:220px">' + (x ? 'festgelegt ' + esc(x.am.slice(0, 10) + ' · ' + x.wer) + (x.grund ? ' · ' + esc(x.grund) : '') : 'fehlt') + vl + '</td>' +
        (darf ? '<td class="l"><span class="ust-edit"><input class="eingabe zahl" ' + attr({ psatz: k }) + ' value="' + (u.satz == null ? '' : k === 'vzstd' ? nf2.format(u.satz).replace(/,00$/, '') : nf1.format(u.satz)) + '" inputmode="decimal" style="width:70px" aria-label="' + esc(n) + '"> ' + (k === 'vzstd' ? 'Std.' : '%') + ' <input class="eingabe" ' + attr({ psatzg: k }) + ' placeholder="Grund" style="width:120px"> <button class="btn gh" ' + attr({ act: 'persok', k }) + '>festlegen</button></span></td>' : '') + '</tr>';
    };
    const fehlt = PERS_ZEIT.filter(([k]) => persSatz(k).satz == null);
    return '<div class="card"><div class="hd"><h2>Personal: Arbeitszeit und Sollquoten</h2><span class="small">für Vollzeitäquivalente und die Zeiterfassung</span></div><p class="small">Je Mandant festzulegen, mit Verlauf. Neue Vollzeit-Wochenstunden wirken auf alle Pläne im Entwurf; freigegebene Pläne behalten ihren Stand. Die Sollquoten sind der Maßstab für Krankheit und Überstunden aus der Zeiterfassung.</p>' +
      (fehlt.length ? '<div class="hint"><strong>Nicht festgelegt: ' + fehlt.map((f) => f[1]).join(', ') + '.</strong> ' + (fehlt.some((f) => f[0] === 'vzstd') ? 'Ohne Vollzeit-Wochenstunden rechnet Delta keine Vollzeitäquivalente. ' : '') + (fehlt.some((f) => f[0] !== 'vzstd') ? 'Ohne Sollquote zeigt Delta die Ist-Quote ohne Vergleich.' : '') + '</div>' : '') +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Vorgabe</th><th>Wert</th><th class="l">Herkunft und Verlauf</th>' + (darf ? '<th class="l">Ändern</th>' : '') + '</tr></thead><tbody>' + PERS_ZEIT.map(zeile).join('') + '</tbody></table></div></div>';
  }
  function persSatzSetzen(k, v, grund) {
    const m = md(), u = persSatz(k); if (u.satz === v && !grund) return false;
    const e = MST[m.id] = MST[m.id] || {}; e.pers = e.pers || {}; (e.pers[k] = e.pers[k] || []).push({ satz: v, grund, wer: ich().name, am: jetzt(), alt: u.satz });
    mstSpeichern(); protokoll(m.name + ': ' + PERS_SAETZE.concat(PERS_ZEIT).find((x) => x[0] === k)[1] + ' ' + persVorgabeTxt(k, u.satz) + ' → ' + persVorgabeTxt(k, v)); if (k !== 'krank' && k !== 'ueber') persSaetzeNeu(m.id); delete cache[m.id]; return true;
  }

  // ---------- Personal: Kennzahlen und Zeiterfassung (Vorgabe 07.12.2026) ----------
  // Zeiterfassung je Monat und Abteilung: Mitarbeitende, Sollstunden, Krankheit, Urlaub, Überstunden, Stundensaldo – als CSV oder Excel aus
  // dem Zeiterfassungssystem (Importvorlage „Zeiterfassung“). Ein Import ersetzt die Monate, die er enthält. Quoten = Stunden / Sollstunden × 100,
  // über mehrere Monate Summe der Zähler / Summe der Nenner. Stundensaldo = Stand am Monatsende. Abteilungen mit weniger als drei
  // Mitarbeitenden zeigen Einzelwerte nur mit Recht „Gehälter“ (Daten einzelner Personen); in den Summen zählen sie mit.
  // Mustermandanten: Musterdaten bis zum Vormonat, im Browser erzeugt; Importe überschreiben dort nur die importierten Monate.
  let ZEF; try { ZEF = JSON.parse(localStorage.getItem('delta-zeit-1')) || {}; } catch (e) { ZEF = {}; }
  const zefSpeichern = () => { try { localStorage.setItem('delta-zeit-1', JSON.stringify(ZEF)); } catch (e) { alertHint('Der Speicher des Browsers ist voll.'); } };
  let ZEV = null;   // Vorschau eines Imports
  const ZE_FELDER = [['ma', 'Mitarbeitende'], ['soll', 'Sollstunden'], ['krank', 'Krankheit'], ['urlaub', 'Urlaub'], ['ueber', 'Überstunden'], ['saldo', 'Stundensaldo']];
  const ZE_QUOTEN = { kq: ['krank', 'Krankenquote', 'krank'], uq: ['urlaub', 'Urlaubsquote', null], oq: ['ueber', 'Überstundenquote', 'ueber'] };   // [Zähler, Name, Sollquote]
  const zeName = (f) => (ZE_FELDER.find((x) => x[0] === f) || [f, f])[1];
  const zeKlein = (a) => (+a.ma || 0) < 3;
  const zeVerdeckt = (a) => !flag('gehalt') && zeKlein(a);
  const zeStd = (v) => (v == null ? '–' : z0(v));
  const zeFmt = (f, v) => (v == null ? '–' : f === 'ma' ? persK(v) : z0(v));
  const zeQ = (v) => (v == null || !isFinite(v) ? '–' : nf1.format(v) + ' %');
  const arbeitstage = (y, mo) => { let n = 0; const t = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(); for (let d = 1; d <= t; d++) { const w = new Date(Date.UTC(y, mo, d)).getUTCDay(); if (w > 0 && w < 6) n++; } return n; };
  // Musterdaten: Abteilungen = Rollen des Branchenpakets ohne Geschäftsführung, Mitarbeitende im Saisonverlauf, Sollstunden aus Arbeitstagen
  // (Montag bis Freitag) × Wochenstunden / 5; Krankheit, Urlaub und Überstunden mit typischem Jahresverlauf; Saldo = Vormonat + Überstunden − Ausgleich
  const ZEM = {};
  function zeMuster(m) {
    if (ZEM[m]) return ZEM[m];
    const md0 = mandObj(m), f = md0.faktor || 1, r = roh(m), SA = (r.paket && r.paket.saison) || D.SAISON, mittel = sum(SA) / 12;
    const vz = Object.assign({ vzstd: 40 }, (D.paket(md0) || {}).personalZeit || {}).vzstd;
    const rnd = ((x) => () => { x = (x * 9301 + 49297) % 233280; return x / 233280; })(md0.seed * 13 + 5);
    const KR = [1.35, 1.3, 1.15, 0.95, 0.85, 0.8, 0.75, 0.75, 0.9, 1.05, 1.15, 1.25], UR = [0.06, 0.05, 0.08, 0.1, 0.1, 0.09, 0.2, 0.22, 0.11, 0.12, 0.06, 0.14];
    const abt = persRollen(m).filter(([bez]) => !/geschäftsführung/i.test(bez)).map(([bez, a, , t, art, w]) => ({ name: bez, kb: Math.max(1, Math.round(a * f)), wstd: PERS_ART_STD.includes(art) && w ? w : vz, art: art || 'vz', prod: t === 'Lohn', saldo: 0 }));
    const monate = {};
    for (let i = 0; i <= iBank; i++) {
      const mo = M[i].m, tage = arbeitstage(M[i].y, mo), sf = SA[mo] / mittel;
      monate[M[i].key] = { quelle: { muster: true }, abt: abt.map((a) => {
        const ma = Math.max(1, Math.round(a.kb * sf)), soll = Math.round(ma * a.wstd / 5 * tage), leicht = a.art === 'mini' || a.art === 'aush';
        const kq = (a.art === 'azubi' ? 0.04 : leicht ? 0.03 : a.prod ? 0.062 : 0.038) * KR[mo] * (0.8 + rnd() * 0.4), uq = UR[mo] * (0.85 + rnd() * 0.3);
        const oq = (a.art === 'azubi' ? 0.002 : leicht ? 0.004 : a.prod ? 0.032 : 0.015) * Math.max(0.4, sf) * (0.75 + rnd() * 0.5);
        const krank = Math.round(soll * kq), urlaub = Math.round(soll * uq), ueber = Math.round(soll * oq);
        if (!i) a.saldo = Math.round(ma * (a.prod ? 14 : 6));
        a.saldo = Math.max(0, a.saldo + ueber - Math.round(ueber * (0.7 + rnd() * 0.35) * ([6, 7, 11].includes(mo) ? 1.3 : 1)));
        return { name: a.name, ma, soll, krank, urlaub, ueber, saldo: a.saldo };
      }) };
    }
    return (ZEM[m] = monate);
  }
  const zeDaten = (m) => { const k = m || S.mandant; return Object.assign({}, mandObj(k).muster ? zeMuster(k) : {}, (ZEF[k] && ZEF[k].monate) || {}); };
  const zeIndex = (m) => Object.keys(zeDaten(m)).map((k) => D.idx(k)).filter((i) => i >= 0).sort((a, b) => a - b);
  const zeLetzter = (m) => { const l = zeIndex(m); return l.length ? l[l.length - 1] : null; };
  // Summen eines Monats über alle Abteilungen; ein Feld fehlt, wenn es eine Abteilung nicht geliefert hat
  function zeMonat(m, i) {
    const x = zeDaten(m)[M[i].key]; if (!x) return null;
    const t = { i, quelle: x.quelle, abt: x.abt, klein: x.abt.filter(zeKlein).length };
    ZE_FELDER.forEach(([f]) => { t[f] = x.abt.some((a) => a[f] == null) ? null : r2(sum(x.abt.map((a) => a[f]))); });
    return t;
  }
  // Monate von–bis: Summen und Quoten (Summe der Zähler / Summe der Sollstunden), Saldo und Mitarbeitende im letzten Monat mit Daten
  function zeSpanne(m, von, bis, abt) {
    const ms = [];
    for (let i = Math.max(0, von); i <= bis; i++) {
      const t = zeMonat(m, i); if (!t) continue;
      if (abt == null) { ms.push(t); continue; }
      const a = t.abt.find((x) => x.name === abt); if (a) ms.push(Object.assign({ i, quelle: t.quelle, a }, a));
    }
    const S2 = (f) => (!ms.length || ms.some((t) => t[f] == null) ? null : r2(sum(ms.map((t) => t[f])))), soll = S2('soll');
    const R = { ms, fehlen: bis - Math.max(0, von) + 1 - ms.length, soll, last: ms.length ? ms[ms.length - 1] : null };
    ['krank', 'urlaub', 'ueber'].forEach((f) => { R[f] = S2(f); });
    Object.entries(ZE_QUOTEN).forEach(([q, [f]]) => { R[q] = R[f] == null || !soll ? null : R[f] / soll * 100; });
    R.saldo = R.last ? R.last.saldo : null; R.ma = R.last ? R.last.ma : null;
    return R;
  }
  const zeHkA = (e, f, i, n, abt) => attr({ act: 'zehk', e, f, i, n: n || 1, abt: abt == null ? '' : abt });
  const zeQuelle = (x) => (!x || !x.quelle ? '' : x.quelle.muster ? 'Musterdaten der Zeiterfassung (im Browser erzeugt)' : 'Import „' + esc(x.quelle.datei) + '“ am ' + esc(String(x.quelle.am).slice(0, 16)) + ' von ' + esc(x.quelle.wer));
  const zeZeit = (i, n) => (n > 1 ? M[i - n + 1].kurz + ' – ' + M[i].kurz : M[i].lang);
  // Herkunft: Summe eines Feldes (Abteilungen → Importzeile), Quote (Zähler / Sollstunden), Spanne (Monate), Sollquote (Verlauf)
  function zeHk(e, f, i, n, abt) {
    const m = S.mandant; i = +i; n = +n || 1;
    if (e === 'soll') return persVorgabeHk(f);
    const zeit = zeZeit(i, n), sp = zeSpanne(m, i - n + 1, i, abt || null), ab = abt ? esc(abt) + ': ' : '';
    if (abt && sp.ms.some((t) => zeVerdeckt(t.a))) return hkDrawer(ab + (e === 'q' ? ZE_QUOTEN[f][1] : zeName(f)), zeit, { formel: 'Weniger als drei Mitarbeitende: Zeitdaten einzelner Personen sieht nur, wer das Recht „Gehälter“ hat.', zeilen: [], leer: 'Keine Berechtigung.' });
    if (e === 'q') {
      const [z, name, sk] = ZE_QUOTEN[f], soll = sk ? persSatz(sk).satz : null, q = sp[f];
      if (n > 1) {
        return hkDrawer(ab + name, zeit, { kopf: ['Monat', zeName(z), 'Sollstunden', 'Quote'], fmt: (x) => x, links: [],
          formel: '<b>' + name + '</b> = Summe ' + zeName(z) + ' / Summe Sollstunden × 100 (Summe der Zähler / Summe der Nenner)',
          zeilen: sp.ms.map((t) => ({ zellen: [M[t.i].lang, zeStd(t[z]), zeStd(t.soll), zeQ(t[z] == null || !t.soll ? null : t[z] / t.soll * 100)], act: zeHkA('q', f, t.i, 1, abt) }))
            .concat([{ zellen: ['<b>Summe</b>', '<b>' + zeStd(sp[z]) + '</b>', '<b>' + zeStd(sp.soll) + '</b>', '<b>' + zeQ(q) + '</b>'], cls: 's' }]),
          nach: (sp.fehlen ? '<p class="small neg">Für ' + sp.fehlen + ' Monat' + (sp.fehlen > 1 ? 'e' : '') + ' fehlen Daten; die Quote rechnet nur mit den vorhandenen Monaten.</p>' : '') + zeSollTxt(sk, q), quelle: 'Zeiterfassung, je Monat' });
      }
      return hkDrawer(ab + name, zeit, { kopf: ['Bestandteil', 'Stunden'], fmt: (x) => x, formel: '<b>' + name + '</b> = ' + zeName(z) + ' / Sollstunden × 100',
        zeilen: [{ zellen: [zeName(z), zeStd(sp[z])], act: zeHkA('f', z, i, 1, abt) }, { zellen: ['Sollstunden', zeStd(sp.soll)], act: zeHkA('f', 'soll', i, 1, abt) }, { zellen: ['<b>= ' + name + '</b>', '<b>' + zeQ(q) + '</b>'], cls: 's' }],
        nach: zeSollTxt(sk, q), quelle: zeQuelle(sp.last) });
    }
    // Feld eines Monats
    const t = zeMonat(m, i); if (!t) return hkDrawer(zeName(f), zeit, { zeilen: [], leer: 'Für diesen Monat liegen keine Daten der Zeiterfassung vor.' });
    if (abt) {
      const a = t.abt.find((x) => x.name === abt); if (!a) return;
      return hkDrawer(ab + zeName(f), zeit, { kopf: ['Bestandteil', 'Wert'], fmt: (x) => x, formel: f === 'saldo' ? '<b>Stundensaldo</b> = Stand der Arbeitszeitkonten der Abteilung am Monatsende' : '<b>' + zeName(f) + '</b> der Abteilung im Monat, wie geliefert',
        zeilen: [{ zellen: [t.quelle.muster ? 'Musterdaten' : 'Zeile ' + (a.z || '–') + ' der Datei', zeFmt(f, a[f])] }], quelle: zeQuelle(t) + ' · unterste Ebene: Zeile der Zeiterfassung' });
    }
    if (t[f] == null) return hkDrawer(zeName(f), zeit, { formel: '<b>' + zeName(f) + '</b> = Summe der Abteilungen', zeilen: [], leer: 'Nicht geliefert: Mindestens eine Abteilung hat für diesen Monat keinen Wert für „' + zeName(f) + '“.' });
    const offen = t.abt.filter((a) => !zeVerdeckt(a)), zu = t.abt.filter(zeVerdeckt);
    const teile = offen.map((a) => ({ zellen: [esc(a.name), zeFmt(f, a[f])], act: zeHkA('f', f, i, 1, a.name) }))
      .concat(zu.length ? [{ zellen: [zu.length + ' Abteilung' + (zu.length > 1 ? 'en' : '') + ' mit weniger als drei Mitarbeitenden <span class="small">(einzeln nur mit Recht „Gehälter“)</span>', zeFmt(f, r2(sum(zu.map((a) => a[f]))))] }] : []);
    return hkDrawer(zeName(f), zeit, { kopf: ['Abteilung', f === 'ma' ? 'Mitarbeitende' : 'Stunden'], fmt: (v) => zeFmt(f, v), formel: '<b>' + zeName(f) + '</b> = Summe der Abteilungen' + (f === 'saldo' ? ' (Stand am Monatsende)' : ''),
      zeilen: teile, summe: t[f], quelle: zeQuelle(t) });
  }
  const zeSollTxt = (sk, q) => { if (!sk) return ''; const s = persSatz(sk).satz; return '<p class="small">' + (s == null ? '<span class="neg">Keine Sollquote festgelegt.</span> <a href="#/daten">In den Stammdaten festlegen</a>' : 'Soll laut Stammdaten <span class="click" ' + zeHkA('soll', sk, 0) + '>' + persSatzTxt(s) + '</span>' + (q == null ? '' : ' · Abweichung ' + fpp(q - s))) + '</p>'; };
  // Vorgabe des Mandanten mit Verlauf (Vollzeit-Wochenstunden, Sollquoten)
  function persVorgabeHk(k) {
    const d = PERS_SAETZE.concat(PERS_ZEIT).find((x) => x[0] === k); if (!d) return;
    const ft = (x) => persVorgabeTxt(k, x), v = persVerlauf(k, S.mandant);
    return hkDrawer(d[1], d[2], { kopf: ['Festlegung', k === 'vzstd' ? 'Stunden' : 'Satz'], fmt: ft, leer: 'Noch nicht festgelegt. <a href="#/daten">In den Stammdaten festlegen</a>',
      zeilen: v.map((x) => ({ zellen: [esc(x.am.slice(0, 10) + ' · ' + x.wer + (x.grund ? ' · ' + x.grund : '')) + (x.alt != null ? ' <span class="small">(vorher ' + ft(x.alt) + ')</span>' : ''), ft(x.satz)] })),
      formel: '<b>Gültig</b>: die jüngste Festlegung', quelle: 'Stammdaten des Mandanten, mit Verlauf' });
  }

  // Import: Kopfzeile in den ersten 20 Zeilen; Pflicht: Monat, Abteilung, Mitarbeitende, Sollstunden
  const ZE_SPALTEN = { monat: ['monat', 'periode', 'abrechnungsmonat', 'zeitraum', 'monatjahr'], abt: ['abteilung', 'kostenstelle', 'bereich', 'team', 'organisationseinheit'],
    ma: ['mitarbeitende', 'mitarbeiter', 'mitarbeiterinnen', 'koepfe', 'personen', 'anzahlmitarbeitende', 'beschaeftigte'], soll: ['sollstunden', 'sollzeit', 'soll', 'sollarbeitszeit'],
    krank: ['krankheit', 'krankheitsstunden', 'krankstunden', 'krank', 'arbeitsunfaehigkeit'], urlaub: ['urlaub', 'urlaubsstunden'], ueber: ['ueberstunden', 'mehrarbeit', 'mehrstunden'],
    saldo: ['stundensaldo', 'saldo', 'gleitzeitsaldo', 'zeitkonto', 'arbeitszeitkonto', 'stundenkonto'] };
  function zeAusZeilen(zeilen, datei, blatt) {
    let kopf = -1, map = {};
    for (let i = 0; i < Math.min(zeilen.length, 20) && kopf < 0; i++) {
      const n = (zeilen[i] || []).map((h) => normKopf(String(h == null ? '' : h).replace(/\(.*?\)/g, ''))), m2 = {};
      Object.entries(ZE_SPALTEN).forEach(([feld, al]) => { for (const a of al) { const j = n.indexOf(a); if (j >= 0 && !Object.values(m2).includes(j)) { m2[feld] = j; break; } } });
      if (m2.monat != null && m2.abt != null && m2.soll != null) { kopf = i; map = m2; }
    }
    if (kopf < 0) throw new Error('Keine Kopfzeile gefunden. Erwartet werden mindestens die Spalten „Monat“, „Abteilung“, „Mitarbeitende“ und „Sollstunden“.');
    const fehler = [], hinweise = [], monate = {}, schon = {};
    if (map.ma == null) fehler.push('Spalte „Mitarbeitende“ fehlt (Pflicht: Sie schützt Zeitdaten kleiner Abteilungen).');
    ['krank', 'urlaub', 'ueber', 'saldo'].forEach((f) => { if (map[f] == null) hinweise.push('Spalte „' + zeName(f) + '“ fehlt: für die importierten Monate ohne Angabe.'); });
    let n = 0;
    for (let i = kopf + 1; i < zeilen.length; i++) {
      const z = zeilen[i] || [], g = (f) => (map[f] != null ? z[map[f]] : ''), zn = 'Zeile ' + (i + 1) + ': ';
      if (!z.some((x) => x !== '' && x != null)) continue;
      const abt = String(g('abt') == null ? '' : g('abt')).trim();
      if (/^beispiel/i.test(abt)) { hinweise.push(zn + 'Beispielzeile der Vorlage übersprungen.'); continue; }
      const f = [], per = wertPeriode(g('monat')), ix = per ? D.idx(per) : -1;
      if (!abt) f.push('Abteilung fehlt');
      if (!per) f.push(g('monat') === '' || g('monat') == null ? 'Monat fehlt' : 'Monat „' + g('monat') + '“ nicht lesbar (z. B. 11.2026)');
      else if (ix < 0 || ix > iBank) f.push('Monat ' + per.slice(5) + '.' + per.slice(0, 4) + ' liegt außerhalb von ' + M[0].kurz + ' bis ' + M[iBank].kurz + ' (bis zum Vormonat)');
      const w = {}; ZE_FELDER.forEach(([k]) => { if (map[k] == null) { w[k] = null; return; } const roh2 = g(k); w[k] = roh2 === '' || roh2 == null ? (k === 'ma' || k === 'soll' ? undefined : 0) : wertZahl(roh2); });
      ZE_FELDER.forEach(([k, name]) => {
        if (map[k] == null) return;
        if (w[k] === undefined) f.push(name + ' fehlt');
        else if (w[k] === null) f.push(name + ' „' + g(k) + '“ ist keine Zahl');
        else if (k !== 'saldo' && w[k] < 0) f.push(name + ' darf nicht negativ sein');
      });
      if (per && abt) { const key = per + '|' + abt.toLowerCase(); if (schon[key]) f.push('Abteilung „' + abt + '“ steht für ' + per.slice(5) + '.' + per.slice(0, 4) + ' doppelt (auch ' + schon[key] + ')'); else schon[key] = 'Zeile ' + (i + 1); }
      if (f.length) { fehler.push(zn + f.join(', ') + '.'); continue; }
      if (w.soll > 0 && (w.krank || 0) + (w.urlaub || 0) > w.soll) hinweise.push(zn + 'Krankheit und Urlaub zusammen mehr als die Sollstunden – bitte prüfen.');
      if (w.ma > 0 && w.ma < 3) hinweise.push(zn + '„' + abt + '“ hat weniger als drei Mitarbeitende: Einzelwerte sieht nur, wer das Recht „Gehälter“ hat.');
      (monate[per] = monate[per] || []).push(Object.assign({ name: abt, z: i + 1 }, Object.fromEntries(ZE_FELDER.map(([k]) => [k, w[k] == null ? null : r2(w[k])]))));
      n++;
    }
    if (!n && !fehler.length) fehler.push('Die Datei enthält keine Zeile mit Daten.');
    return { datei, blatt, kopf: kopf + 1, monate, zeilen: n, fehler, hinweise };
  }
  async function zeDateiLesen(file) {
    try {
      const buf = await file.arrayBuffer();
      let r;
      if (/\.xlsx$/i.test(file.name)) r = await xlsxZeilen(buf, /^zeiterfassung$/i);
      else { let t = new TextDecoder('utf-8').decode(buf); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf); r = csvZeilen(t); }
      ZEV = zeAusZeilen(r.zeilen, file.name, r.blatt);
    } catch (err) { ZEV = null; render(); alertHint('Import nicht möglich: ' + esc(err.message || String(err))); return; }
    render();
  }
  function zeUebernehmen() {
    const v = ZEV, m = md(); if (!v || v.fehler.length || permR('personal') !== 2) return;
    const e = ZEF[m.id] = ZEF[m.id] || { monate: {}, importe: [] }, am = jetzt(), wer = ich().name, keys = Object.keys(v.monate).sort();
    keys.forEach((k) => { e.monate[k] = { quelle: { datei: v.datei, am, wer }, abt: v.monate[k] }; });
    (e.importe = e.importe || []).unshift({ datei: v.datei, am, wer, monate: keys, zeilen: v.zeilen });
    zefSpeichern(); protokoll(m.name + ': Zeiterfassung importiert (' + v.datei + ', ' + keys.length + ' Monat' + (keys.length > 1 ? 'e' : '') + ', ' + v.zeilen + ' Zeilen)');
    ZEV = null; S.zeMonat = keys[keys.length - 1]; render();
  }

  // Personal-Seite, Reiter Kennzahlen: Köpfe und FTE je Beschäftigungsart aus den Grundlagen; Zeiterfassung im Monatsverlauf gegen das Soll
  function persKennzahlen() {
    const m = S.mandant, lz = zeLetzter(m), jahre = [BUDJAHR, BUDJAHR + 1].map((y) => ({ y, g: grundPlan(y) })).filter((x) => x.g && x.g.pers);
    const KZ = {}; jahre.forEach((x) => { KZ[x.y] = persKz(x.g); });
    // Kacheln: letzter Monat der Zeiterfassung; Köpfe und FTE laut Plan im selben Monat
    const kachel = (name, wert, sub, act, warn) => '<button class="kpi" ' + act + '><span style="font-size:11.5px;font-weight:500;color:var(--ink2)">' + name + '</span><span class="v' + (warn ? ' neg' : '') + '">' + wert + '</span><span class="small">' + sub + '</span></button>';
    let kacheln = '';
    if (lz != null) {
      const t = zeSpanne(m, lz, lz), j12 = zeSpanne(m, lz - 11, lz), gP = grundPlan(M[lz].y), Kp = gP && gP.pers ? persKz(gP) : null, jP = lz - pI0(M[lz].y), sk = persSatz('krank').satz, so = persSatz('ueber').satz;
      kacheln = '<div class="kpis" style="margin-bottom:14px">' +
        kachel('Mitarbeitende ' + M[lz].kurz, zeFmt('ma', t.ma), Kp ? 'Plan ' + persK(Kp.koepfe[jP]) + ' Köpfe' + (Kp.fte ? ' · ' + nf2.format(Kp.fte[jP]) + ' FTE' : '') : 'kein Teilplan Personal ' + M[lz].y, zeHkA('f', 'ma', lz, 1)) +
        kachel('Krankenquote ' + M[lz].kurz, zeQ(t.kq), 'Soll ' + (sk == null ? 'fehlt' : persSatzTxt(sk)) + ' · 12 Monate ' + zeQ(j12.kq), zeHkA('q', 'kq', lz, 1), sk != null && t.kq != null && t.kq > sk) +
        kachel('Überstundenquote ' + M[lz].kurz, zeQ(t.oq), 'Soll ' + (so == null ? 'fehlt' : persSatzTxt(so)) + ' · 12 Monate ' + zeQ(j12.oq), zeHkA('q', 'oq', lz, 1), so != null && t.oq != null && t.oq > so) +
        kachel('Stundensaldo ' + M[lz].kurz, zeStd(t.saldo) + ' Std.', 'Stand der Arbeitszeitkonten am Monatsende', zeHkA('f', 'saldo', lz, 1)) +
        (Kp && Kp.fte ? kachel('Personalkosten je FTE ' + M[lz].y, eur(persJeFte(Kp, 'jahr')), 'Plan „' + esc(gP.titel) + '“, Kosten / Ø-FTE', persHkA(gP, 'pkfte', 'kz', 'jahr')) : '') + '</div>';
    }
    // Plan: Köpfe und FTE je Beschäftigungsart, Ø der Monate
    const vzFehlt = jahre.some((x) => !KZ[x.y].fte);
    // Ø je Beschäftigungsart auf 0,01, Rundungsrest auf die letzte Zeile: die Zeilen ergeben genau den Gesamtwert
    const artenAn = PERS_ARTEN.map(([a]) => a).filter((a) => jahre.some((x) => KZ[x.y].arten[a].ids.length)), OE = {};
    const mitRest2 = (vals, total) => { const r = vals.map(r2); if (r.length) r[r.length - 1] = r2(r2(total) - sum(r.slice(0, -1))); return r; };
    jahre.forEach((x) => { const K = KZ[x.y]; OE[x.y] = { k: mitRest2(artenAn.map((a) => sum(K.arten[a].koepfe) / 12), sum(K.koepfe) / 12), f: K.fte ? mitRest2(artenAn.map((a) => sum(K.arten[a].fte) / 12), sum(K.fte) / 12) : null }; });
    const plan = jahre.length ? '<div class="card"><div class="hd"><h2>Köpfe und Vollzeitäquivalente laut Plan</h2><span class="small">Ø der Monate aus den Grundlagen · Vollzeit-Wochenstunden ' +
      jahre.map((x) => x.y + ': <span class="click" ' + persHkA(x.g, 'satz', 'vzstd', 0) + '>' + persStdTxt(KZ[x.y].vz) + '</span>').join(' · ') + '</span></div>' +
      (vzFehlt ? '<div class="hint wn" style="margin-bottom:10px">Für diesen Mandanten sind keine Vollzeit-Wochenstunden festgelegt; ohne sie rechnet Delta keine Vollzeitäquivalente. <a href="#/daten">In den Stammdaten festlegen</a></div>' : '') +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Beschäftigungsart</th>' + jahre.map((x) => '<th>Köpfe Ø ' + x.y + '</th><th>FTE Ø ' + x.y + '</th>').join('') + '</tr></thead><tbody>' +
      PERS_ARTEN.filter(([a]) => artenAn.includes(a)).map(([a, n]) => '<tr><td class="l">' + n + '</td>' + jahre.map((x) => { const ix = artenAn.indexOf(a), R2 = OE[x.y]; return '<td class="click" ' + persHkA(x.g, 'ka', a, 'jahr') + '>' + nf2.format(R2.k[ix]) + '</td><td class="click" ' + persHkA(x.g, 'fa', a, 'jahr') + '>' + (R2.f ? nf2.format(R2.f[ix]) : '–') + '</td>'; }).join('') + '</tr>').join('') +
      '<tr class="s"><td class="l">Gesamt</td>' + jahre.map((x) => { const K = KZ[x.y]; return '<td class="click" ' + persHkA(x.g, 'kk', 'kz', 'jahr') + '>' + nf2.format(r2(sum(K.koepfe) / 12)) + '</td><td class="click" ' + persHkA(x.g, 'fte', 'kz', 'jahr') + '>' + (K.fte ? nf2.format(r2(sum(K.fte) / 12)) : '–') + '</td>'; }).join('') + '</tr>' +
      '<tr><td class="l">FTE ohne Auszubildende</td>' + jahre.map((x) => { const K = KZ[x.y]; return '<td></td><td class="click" ' + persHkA(x.g, 'fteo', 'kz', 'jahr') + '>' + (K.fte ? nf2.format(sum(K.fteOhne) / 12) : '–') + '</td>'; }).join('') + '</tr>' +
      '<tr><td class="l">Personalkosten je FTE <span class="small">Kosten des Jahres / Ø-FTE</span></td>' + jahre.map((x) => { const K = KZ[x.y], v = persJeFte(K, 'jahr'); return '<td></td><td class="click" ' + persHkA(x.g, 'pkfte', 'kz', 'jahr') + '>' + (v == null ? '–' : z0(v)) + '</td>'; }).join('') + '</tr>' +
      '</tbody></table></div><p class="small">Ø der Monate auf 0,01, Rundungsrest in der letzten Zeile. Klick auf einen Wert zeigt die Monate, die Beschäftigungsarten und die Stellen. Bearbeitet wird im Teilplan Personal der Planung.</p></div>'
      : '<div class="card"><h2>Köpfe und Vollzeitäquivalente laut Plan</h2><p class="small">Keine Grundlage mit Teilplan Personal. Der Teilplan wird in der Planung eingerichtet.</p></div>';
    // Zeiterfassung: zwölf Monate bis zum letzten Monat mit Daten
    let verlauf;
    if (lz == null) verlauf = '<div class="card"><h2>Zeiterfassung</h2><div class="hint">Für diesen Mandanten liegen noch keine Daten der Zeiterfassung vor. Import im Reiter „Zeiterfassung“.</div></div>';
    else {
      const von = Math.max(0, lz - 11), mo = []; for (let i = von; i <= lz; i++) mo.push(i);
      const T = mo.map((i) => zeMonat(m, i)), zelle = (t, i, inh, act) => '<td' + (t ? ' class="click" ' + act : '') + '>' + (t ? inh : '–') + '</td>';
      const zf = (f, name) => '<tr><td class="l">' + name + '</td>' + T.map((t, n) => zelle(t, mo[n], t ? zeFmt(f, t[f]) : '', zeHkA('f', f, mo[n], 1))).join('') + '<td></td></tr>';
      const zq = (q) => { const [f, name, sk] = ZE_QUOTEN[q], s = sk ? persSatz(sk).satz : null, J = zeSpanne(m, von, lz);
        return '<tr><td class="l">' + name + (sk ? ' <span class="small">Soll ' + (s == null ? 'fehlt' : '<span class="click" ' + zeHkA('soll', sk, 0) + '>' + persSatzTxt(s) + '</span>') + '</span>' : '') + '</td>' +
          T.map((t, n) => { const v = t && t[f] != null && t.soll ? t[f] / t.soll * 100 : null; return zelle(t, mo[n], '<span class="' + (s != null && v != null && v > s ? 'neg' : '') + '">' + zeQ(v) + '</span>', zeHkA('q', q, mo[n], 1)); }).join('') +
          '<td class="click" ' + zeHkA('q', q, lz, lz - von + 1) + '><b>' + zeQ(J[q]) + '</b></td></tr>'; };
      const planK = '<tr><td class="l">Köpfe laut Plan <span class="small">Grundlage</span></td>' + mo.map((i) => { const g = grundPlan(M[i].y); return g && g.pers ? '<td class="click" ' + persHkA(g, 'kk', 'kz', i - pI0(M[i].y)) + '>' + persK(persKz(g).koepfe[i - pI0(M[i].y)]) + '</td>' : '<td>–</td>'; }).join('') + '<td></td></tr>';
      verlauf = '<div class="card"><div class="hd"><h2>Zeiterfassung im Monatsverlauf</h2><span class="small">' + zeZeit(lz, lz - von + 1) + ' · Quote = Stunden / Sollstunden · rot = über dem Soll · Jahr: Summe der Zähler / Summe der Nenner</span></div>' +
        '<div class="tbox"><table class="t"><thead><tr><th class="l">Kennzahl</th>' + mo.map((i) => '<th>' + M[i].kurz + '</th>').join('') + '<th>12 Monate</th></tr></thead><tbody>' +
        zf('ma', 'Mitarbeitende') + planK + zf('soll', 'Sollstunden') + zq('kq') + zq('uq') + zq('oq') + zf('saldo', 'Stundensaldo <span class="small">am Monatsende</span>') +
        '</tbody></table></div><p class="small">' + zeQuelle(zeMonat(m, lz)) + '. Klick auf einen Wert zeigt die Abteilungen bis zur Zeile der Zeiterfassung.</p></div>';
    }
    return kacheln + plan + verlauf;
  }

  // Personal-Seite, Reiter Zeiterfassung: Import und Abteilungen eines Monats
  function persZeiterfassung() {
    const m = md(), darf = permR('personal') === 2, liste = zeIndex(m.id), e = ZEF[m.id] || {}, imp = (e.importe || [])[0];
    let html = '<div class="card"><div class="hd"><h2>Zeiterfassung importieren</h2><a href="vorlagen/Delta-Importvorlage-Zeiterfassung.xlsx" download>Delta-Importvorlage-Zeiterfassung.xlsx</a></div>' +
      '<p class="sub" style="margin:0 0 10px">Monatsauswertung aus dem Zeiterfassungssystem (CSV oder Excel), je Monat und Abteilung. Die meisten Systeme liefern sie als Export „Monatsübersicht“ oder „Abteilungsauswertung“; die Vorlage zeigt die Spalten. Ein Import ersetzt die Monate, die er enthält. Die Datei wird nur im Browser gelesen.</p>' +
      (darf ? '<label class="btn br" style="cursor:pointer">Datei auswählen<input type="file" accept=".xlsx,.csv,text/csv" data-zefile="1" style="display:none"></label>' : '<p class="small">Ihre Rolle kann die Zeiterfassung nur lesen.</p>') +
      '<table class="t" style="margin-top:12px"><tbody><tr><td class="l">Letzter Import</td><td class="l">' + (imp ? esc(imp.datei) + ' · ' + esc(String(imp.am).slice(0, 16)) + ' · ' + esc(imp.wer) + ' · ' + imp.monate.length + ' Monat' + (imp.monate.length > 1 ? 'e' : '') + ', ' + imp.zeilen + ' Zeilen' : m.muster ? 'keiner (Musterdaten)' : 'noch keiner') + '</td></tr>' +
      '<tr><td class="l">Daten vorhanden</td><td class="l">' + (liste.length ? M[liste[0]].kurz + ' – ' + M[liste[liste.length - 1]].kurz + ' (' + liste.length + ' Monate)' : 'keine') + '</td></tr>' +
      '<tr><td class="l">Pflichtspalten</td><td class="l">Monat, Abteilung, Mitarbeitende, Sollstunden</td></tr><tr><td class="l">Weitere Spalten</td><td class="l">Krankheit, Urlaub, Überstunden (je in Stunden im Monat), Stundensaldo (Stand am Monatsende)</td></tr>' +
      '<tr><td class="l">Datenschutz</td><td class="l" style="white-space:normal">Nur Summen je Abteilung, keine Namen. Abteilungen mit weniger als drei Mitarbeitenden zeigen Einzelwerte nur mit Recht „Gehälter“; in den Summen zählen sie mit.</td></tr></tbody></table>' +
      (darf && m.muster && e.monate && Object.keys(e.monate).length ? '<p class="small" style="margin-top:10px"><a href="#" data-act="zemuster">Musterdaten wiederherstellen</a></p>' : '') + '</div>';
    if (ZEV) {
      const v = ZEV, keys = Object.keys(v.monate).sort(), ersetzt = keys.filter((k) => zeDaten(m.id)[k]).length;
      html += '<div class="card"><div class="hd"><h2>Vorschau: ' + esc(v.datei) + '</h2><span class="small">' + (v.blatt ? 'Blatt ' + esc(v.blatt) + ' · ' : '') + 'Kopfzeile in Zeile ' + v.kopf + '</span></div>' +
        '<p class="small">' + v.zeilen + ' Zeilen · ' + keys.length + ' Monat' + (keys.length === 1 ? '' : 'e') + (keys.length ? ' (' + keys.map((k) => M[D.idx(k)].kurz).join(', ') + ')' : '') + (ersetzt ? ' · ersetzt die bisherigen Daten von ' + ersetzt + ' Monat' + (ersetzt > 1 ? 'en' : '') : '') + '</p>' +
        (v.fehler.length ? '<h2 style="font-size:12.5px;margin:12px 0 4px">Fehler – bitte in der Datei korrigieren</h2>' + v.fehler.slice(0, 25).map((t) => '<div class="small neg">' + esc(t) + '</div>').join('') + (v.fehler.length > 25 ? '<div class="small">… und ' + (v.fehler.length - 25) + ' weitere</div>' : '') : '') +
        (v.hinweise.length ? '<h2 style="font-size:12.5px;margin:12px 0 4px">Hinweise</h2>' + v.hinweise.slice(0, 25).map((t) => '<div class="small">' + esc(t) + '</div>').join('') + (v.hinweise.length > 25 ? '<div class="small">… und ' + (v.hinweise.length - 25) + ' weitere</div>' : '') : '') +
        '<div style="display:flex;gap:8px;margin-top:12px">' + (!v.fehler.length && v.zeilen ? '<button class="btn br" data-act="zeok">' + keys.length + ' Monat' + (keys.length === 1 ? '' : 'e') + ' übernehmen</button>' : '') + '<button class="btn gh" data-act="zeweg">Verwerfen</button></div></div>';
    }
    if (!liste.length) return html;
    const key = liste.map((i) => M[i].key).includes(S.zeMonat) ? S.zeMonat : M[liste[liste.length - 1]].key, i = D.idx(key), t = zeMonat(m.id, i);
    const zelle = (a, f) => (zeVerdeckt(a) && f !== 'ma' ? '<td title="Weniger als drei Mitarbeitende: nur mit Recht „Gehälter“">•••</td>' : '<td class="click" ' + zeHkA('f', f, i, 1, a.name) + '>' + zeFmt(f, a[f]) + '</td>');
    const quote = (a, q) => { const f = ZE_QUOTEN[q][0]; return zeVerdeckt(a) ? '<td>•••</td>' : '<td class="click" ' + zeHkA('q', q, i, 1, a.name) + '>' + zeQ(a[f] == null || !a.soll ? null : a[f] / a.soll * 100) + '</td>'; };
    html += '<div class="card"><div class="hd"><h2>Abteilungen im ' + M[i].lang + '</h2><span style="display:flex;gap:8px;align-items:center"><span class="small">' + zeQuelle(t) + '</span>' +
      select('zeMonat', liste.slice().reverse().map((x) => [M[x].key, M[x].lang]), key, 'Monat') + '</span></div>' +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Abteilung</th><th>Mitarbeitende</th><th>Sollstunden</th><th>Krankheit</th><th>Krankenquote</th><th>Urlaub</th><th>Überstunden</th><th>Überstundenquote</th><th>Stundensaldo</th></tr></thead><tbody>' +
      t.abt.map((a) => '<tr><td class="l">' + esc(a.name) + '</td>' + zelle(a, 'ma') + zelle(a, 'soll') + zelle(a, 'krank') + quote(a, 'kq') + zelle(a, 'urlaub') + zelle(a, 'ueber') + quote(a, 'oq') + zelle(a, 'saldo') + '</tr>').join('') +
      '<tr class="s"><td class="l">Gesamt</td>' + ['ma', 'soll', 'krank'].map((f) => '<td class="click" ' + zeHkA('f', f, i, 1) + '>' + zeFmt(f, t[f]) + '</td>').join('') + '<td class="click" ' + zeHkA('q', 'kq', i, 1) + '>' + zeQ(t.krank == null || !t.soll ? null : t.krank / t.soll * 100) + '</td>' +
      ['urlaub', 'ueber'].map((f) => '<td class="click" ' + zeHkA('f', f, i, 1) + '>' + zeFmt(f, t[f]) + '</td>').join('') + '<td class="click" ' + zeHkA('q', 'oq', i, 1) + '>' + zeQ(t.ueber == null || !t.soll ? null : t.ueber / t.soll * 100) + '</td><td class="click" ' + zeHkA('f', 'saldo', i, 1) + '>' + zeFmt('saldo', t.saldo) + '</td></tr>' +
      '</tbody></table></div><p class="small">Stunden im Monat; Stundensaldo = Stand am Monatsende. Klick auf einen Wert zeigt seine Herkunft.' + (t.klein && !flag('gehalt') ? ' ' + t.klein + ' Abteilung' + (t.klein > 1 ? 'en' : '') + ' mit weniger als drei Mitarbeitenden: Einzelwerte nur mit Recht „Gehälter“, in der Summe enthalten.' : '') + '</p></div>';
    return html;
  }

  // ---------- Teilplan Leistung und Mengen (Variante a, Vorgabe 06.12.2026) ----------
  // Leistungen: Menge je Monat × Preis je Einheit = Umsatz, aufgeteilt auf Erlöskonten (Anteile je Leistung, zusammen 100 %).
  // Material je Leistung wählbar: Betrag je Einheit oder % vom Umsatz. Verkaufs- und Materialpreisänderung gelten für den ganzen
  // Plan ab einem Monat; die Materialpreisänderung wirkt auf Material je Einheit, Material in % vom Umsatz folgt dem Umsatz.
  // Der Teilplan führt je Erlös- und Materialkonto die Summe. KOST-Zeilen (Budgets) teilen sie auf, „ohne KOST“ ist der Rest;
  // Abweichungen nur über „Anpassung“ mit Grund. Liquidität und Bilanz folgen über das Working Capital.
  // Betriebsdaten: Die Datenreihen des Branchenpakets werden hier geplant (Eingabe je Monat oder Faktor auf die Quelle).
  // Die Planwerte der Grundlage sind das Soll der Branchenkennzahlen.
  const LEIST_ART = { einheit: 'Betrag je Einheit', quote: '% vom Umsatz' };
  const r4 = (v) => Math.round(v * 10000) / 10000;
  const nfP = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const reiheArt = (t) => (t.art === 'stamm' ? 'stamm' : !t.aus ? 'eingabe' : (t.aus.bwa || t.aus.konten) && t.f == null && t.fIst == null ? 'folgt' : 'faktor');
  const reiheN = (t, B) => (t.dim ? B.dimensionen[t.dim].werte.length : 1);
  const jeD = (x, d, std) => (Array.isArray(x) ? x[d] : x != null ? x : std);
  const leistB = (m) => roh(m || S.mandant).betrieb;                        // Definitionen der Datenreihen (ohne Planwerte aus Delta)
  const leistKt = (m) => roh(m || S.mandant).konten;
  const ktName = (nr, m) => nr + ' ' + ((leistKt(m)[nr] || {}).name || '');
  const leistMz = (v) => (Math.abs(v - Math.round(v)) > 1e-9 ? nf2.format(v) : z0(v));
  const leistEh = (e) => (e === '{W}' ? WS() : esc(e || ''));
  const jahrW = (t, a) => (t.art === 'bestand' ? sum(a) / 12 : t.art === 'stamm' ? a[11] : sum(a));
  const pct = (f) => nfP.format(Math.round(f * 1000000) / 10000).replace(/,?0+$/, '').replace(/,$/, '') + ' %';
  // BWA-Zeile im Plan ohne data() (wird auch beim Aufbau der Daten gebraucht)
  function leistBwa(p, m, key, j) {
    const BX = roh(m).bwa, pz = BX.idx[key], t = pz && pz.art === 's' ? pz.teile : D.SUMMEN[key];
    if (t) return t.reduce((a, x) => a + (x[0] === '-' ? -leistBwa(p, m, x.slice(1), j) : leistBwa(p, m, x.replace(/^\+/, ''), j)), 0);
    if (pz && pz.art === 'q') return NaN;
    const kz = leistKt(m), nrs = pz && pz.art === 'p' ? new Set((BX.kontenVon[key] || []).map((k) => k.nr)) : null;
    let s = 0; Object.values(p.z).forEach((z) => { if (!z.inv && kz[z.konto] && (nrs ? nrs.has(z.konto) : kz[z.konto].zeile === key)) s += z.w[j] || 0; }); return cent(s);
  }
  // Planwerte aller Datenreihen eines Plans je Monat (und Dimensionswert), in der Reihenfolge des Pakets; Rundung wie in den Betriebsdaten
  function leistReihen(p, m) {
    const mid = m || (p.leist && p.leist.m) || S.mandant, B = leistB(mid), pl = (p.leist && p.leist.reihen) || {}, out = {}, i0 = pI0(p.jahr);
    B.liste.forEach((t) => {
      const art = reiheArt(t), n = reiheN(t, B), rd = Math.pow(10, t.nk || 0), rund = (v) => Math.round(v * rd) / rd;
      const anteil = t.anteil || Array.from({ length: n }, () => 1 / n), fx = (pl[t.key] || {}).f;
      const f = Array.from({ length: n }, (_, d) => (fx && fx[d] != null ? +fx[d] : jeD(t.f, d, 1)));
      const q = (j) => (t.aus && t.aus.bwa ? leistBwa(p, mid, t.aus.bwa, j) : t.aus && t.aus.konten ? sum(t.aus.konten.map((nr) => pKt(p, nr, j))) : 0);
      let dim;
      if (art === 'stamm') { const tr = B.tr[t.key]; dim = Array.from({ length: n }, (_, d) => Array.from({ length: 12 }, (_, j) => (t.dim ? tr.dim[d] : tr).plan[i0 + j] || 0)); }
      else if (art === 'eingabe') dim = Array.from({ length: n }, (_, d) => Array.from({ length: 12 }, (_, j) => +((((pl[t.key] || {}).w || [])[d] || [])[j]) || 0));
      else if (art === 'folgt') {
        dim = Array.from({ length: n }, () => nullen());
        for (let j = 0; j < 12; j++) { const tot = q(j), s = sum(anteil); let rest = rund(tot); anteil.forEach((g, d) => { const v = d === n - 1 ? rund(rest) : rund(tot * g / s); rest = rund(rest - v); dim[d][j] = v; }); }
      } else if (t.aus.treiber) {
        const src = out[t.aus.treiber], gleich = !!t.dim && !!src && src.def.dim === t.dim;
        dim = Array.from({ length: n }, (_, d) => Array.from({ length: 12 }, (_, j) => rund((src ? (gleich ? src.dim[d][j] : src.tot[j] * anteil[d]) : 0) * f[d])));
      } else dim = Array.from({ length: n }, (_, d) => Array.from({ length: 12 }, (_, j) => rund(q(j) * anteil[d] * f[d])));
      out[t.key] = { def: t, art, f, n, dim: t.dim ? dim : null, tot: Array.from({ length: 12 }, (_, j) => rund(sum(dim.map((x) => x[j])))) };
    });
    return out;
  }
  const reiheName = (r, d, B) => esc(r.def.name) + (r.dim && d != null ? ' · ' + esc(B.dimensionen[r.def.dim].werte[d]) : '');
  const leistMenge = (l, RE) => { if (!l.reihe) return (l.menge || nullen()).map((v) => +v || 0); const r = RE[l.reihe.key]; return r ? (r.dim && l.reihe.d != null ? r.dim[l.reihe.d] : r.tot).slice() : nullen(); };
  const leistKontenL = (l) => [...new Set((l.erl || []).map((e) => e.konto).concat((l.mat || []).map((x) => x.konto)))];
  const leistGefuehrt = (p, nr) => !!(p && p.leist) && p.leist.leistungen.some((l) => (l.erl || []).some((e) => e.konto === nr) || (l.mat || []).some((x) => x.konto === nr));
  const leistF = (pr, j) => (pr && +pr.p && j >= +pr.ab ? 1 + pr.p / 100 : 1);
  // Alle Größen des Teilplans: je Leistung Menge, Preis, Umsatz (je Erlöskonto), Material (je Eintrag), Deckungsbeitrag; je Konto die Summe
  function leistWerte(p, m) {
    const L = p.leist, RE = leistReihen(p, m), R = { l: {}, kt: {}, ums: nullen(), mat: nullen(), RE };
    const add = (konto, w) => { const x = R.kt[konto] || (R.kt[konto] = nullen()); w.forEach((v, j) => { x[j] = cent(x[j] + v); }); };
    L.leistungen.forEach((l) => {
      const menge = leistMenge(l, RE), preis = menge.map((_, j) => r4((+l.preis || 0) * leistF(L.preise.vk, j))), ums = menge.map((q, j) => cent(q * preis[j]));
      const erl = {}, gew = (l.erl || []).map((e) => +e.p || 0);
      (l.erl || []).forEach((e) => { erl[e.konto] = erl[e.konto] || nullen(); });
      if ((l.erl || []).length) ums.forEach((u, j) => { const t = verteile(u, gew); l.erl.forEach((e, n) => { erl[e.konto][j] = cent(erl[e.konto][j] + t[n]); }); });
      const mat = (l.mat || []).map((x) => ({ konto: x.konto, art: x.art, wert: +x.wert || 0,
        w: x.art === 'quote' ? ums.map((u) => cent(u * (+x.wert || 0) / 100)) : menge.map((q, j) => cent(q * r4((+x.wert || 0) * leistF(L.preise.mat, j)))) }));
      const matSum = nullen(); mat.forEach((x) => x.w.forEach((v, j) => { matSum[j] = cent(matSum[j] + v); }));
      R.l[l.id] = { menge, preis, ums, erl, mat, matSum, db: ums.map((u, j) => cent(u - matSum[j])) };
      Object.entries(erl).forEach(([k, w]) => add(k, w)); mat.forEach((x) => add(x.konto, x.w));
      ums.forEach((u, j) => { R.ums[j] = cent(R.ums[j] + u); R.mat[j] = cent(R.mat[j] + matSum[j]); });
    });
    return R;
  }
  // Ergebniszeilen aus dem Teilplan: je Konto „ohne KOST“ = Summe laut Teilplan − KOST-Zeilen; Anpassungen bleiben.
  // Ein Konto, das keine Leistung mehr nutzt, behält seinen letzten Wert als Eingabe.
  function leistRechnen(p) {
    if (!p.leist) return;
    const R = leistWerte(p), kt = R.kt;
    Object.keys(p.z).forEach((k) => { const z = p.z[k]; if (z.ber === 'leist') { if (kt[z.konto]) delete p.z[k]; else delete z.ber; } else if (kt[z.konto] && !z.k1 && !z.k2 && !z.anp && !z.inv && !z.ber) delete p.z[k]; });
    Object.entries(kt).forEach(([konto, w]) => {
      const kost = nullen(); Object.values(p.z).forEach((z) => { if (z.konto === konto && !z.anp && !z.inv && (z.k1 || z.k2)) z.w.forEach((v, j) => { kost[j] = cent(kost[j] + v); }); });
      p.z[zk(konto)] = { konto, k1: '', k2: '', ber: 'leist', w: w.map((v, j) => cent(v - kost[j])) };
    });
  }
  // Planwerte der Datenreihen für die Betriebsdaten (data.js): Eingaben und Faktoren der Grundlage je Monatsindex
  function leistUeber(g, m, u) {
    const RE = leistReihen(g, m), i0 = pI0(g.jahr);
    Object.values(RE).forEach((r) => {
      if (r.art !== 'eingabe' && r.art !== 'faktor') return;
      const o = u[r.def.key] || (u[r.def.key] = { tot: {}, dim: [] });
      r.tot.forEach((v, j) => { o.tot[i0 + j] = v; });
      if (r.dim) r.dim.forEach((x, d) => { const od = o.dim[d] || (o.dim[d] = {}); x.forEach((v, j) => { od[i0 + j] = v; }); });
    });
  }
  const leistDefs = (m) => (D.paket(mandObj(m)) || {}).leistungen || null;
  const LEIST_PREISE0 = () => ({ vk: { p: 0, ab: 0 }, mat: { p: 0, ab: 0 } });
  // Datenreihen eines neuen Teilplans: Planwerte des Jahres aus den Betriebsdaten, Faktoren aus dem Paket
  function leistReihenNeu(m, y) {
    const B = leistB(m), i0 = pI0(y), r = {};
    B.liste.forEach((t) => {
      const a = reiheArt(t), n = reiheN(t, B);
      if (a === 'eingabe') r[t.key] = { w: Array.from({ length: n }, (_, d) => Array.from({ length: 12 }, (_, j) => (t.dim ? B.tr[t.key].dim[d] : B.tr[t.key]).plan[i0 + j] || 0)) };
      else if (a === 'faktor') r[t.key] = { f: Array.from({ length: n }, (_, d) => jeD(t.f, d, 1)) };
    });
    return r;
  }
  // Leistungen des Branchenpakets, abgestimmt auf die Planzeilen: Umsatz je Leistung = Anteil × Umsatz laut Plan (Erlöskonten mit
  // positivem Jahreswert, Aufteilung wie im Plan); Preis = Umsatz / Jahresmenge. Material je Konto: Jahreswert laut Plan, auf die
  // Leistungen nach Gewicht × Umsatz verteilt, als Betrag je Einheit bzw. % vom Umsatz.
  function leistAusPaket(m, p, defs) {
    const kz = leistKt(m), jahr = (nr) => pJahr((j) => pKt(p, nr, j));
    const erlK = Object.keys(kz).filter((nr) => kz[nr].zeile === 'ums' && jahr(nr) > 0).sort(), U = sum(erlK.map(jahr));
    if (U <= 0) return null;
    const erl = erlK.map((nr) => ({ konto: nr, p: Math.round(jahr(nr) / U * 10000) / 100 }));
    erl[erl.length - 1].p = Math.round((100 - sum(erl.slice(0, -1).map((e) => e.p))) * 100) / 100;
    const L = { leistungen: [], preise: LEIST_PREISE0(), reihen: leistReihenNeu(m, p.jahr) }, RE = leistReihen({ jahr: p.jahr, z: p.z, leist: L }, m);
    const sa = sum(defs.map((d) => d.anteil)), form = Array.from({ length: 12 }, (_, j) => sum(erlK.map((nr) => pKt(p, nr, j)))), hilf = [];
    defs.forEach((d, n) => {
      const Rl = U * d.anteil / sa, l = { id: 'l' + (n + 1), bez: d.bez, einheit: d.einheit, preis: 0, erl: erl.map((e) => Object.assign({}, e)), mat: [] };
      if (d.reihe) l.reihe = { key: d.reihe[0], d: d.reihe[1] };
      else l.menge = form.map((u) => Math.max(0, Math.round(u / U * Rl / (d.preis || 1))));
      const ms = sum(leistMenge(l, RE)); l.preis = ms > 0 ? cent(Rl / ms) : 0;
      hilf.push({ R: ms * l.preis, ms }); L.leistungen.push(l);
    });
    [...new Set(defs.flatMap((d) => Object.keys(d.mat || {})))].filter((nr) => kz[nr] && kz[nr].zeile === 'mat' && jahr(nr) > 0).sort().forEach((nr) => {
      const Mk = jahr(nr), gew = defs.map((d, n) => (d.mat && d.mat[nr] ? d.mat[nr][1] * hilf[n].R : 0)), sg = sum(gew); if (sg <= 0) return;
      defs.forEach((d, n) => {
        if (!gew[n]) return; const Mkl = Mk * gew[n] / sg, art = d.mat[nr][0];
        L.leistungen[n].mat.push({ konto: nr, art, wert: art === 'quote' ? Math.round(Mkl / hilf[n].R * 10000) / 100 : cent(Mkl / hilf[n].ms) });
      });
    });
    return L;
  }
  // Ohne Leistungen im Branchenpaket: je Erlöskonto eine Leistung in Währung (Menge = Planwert, Preis 1), Material in % vom Umsatz laut Plan
  function leistAusPlan(m, p) {
    const kz = leistKt(m), jahr = (nr) => pJahr((j) => pKt(p, nr, j));
    const erlK = Object.keys(kz).filter((nr) => kz[nr].zeile === 'ums' && jahr(nr) > 0).sort(), U = sum(erlK.map(jahr)); if (U <= 0) return null;
    const matK = Object.keys(kz).filter((nr) => kz[nr].zeile === 'mat' && jahr(nr) > 0).sort();
    return { preise: LEIST_PREISE0(), reihen: leistReihenNeu(m, p.jahr), leistungen: erlK.map((nr, n) => ({ id: 'l' + (n + 1), bez: (kz[nr].name || 'Erlöse ' + nr) + ' (aus dem Plan, Menge und Preis eintragen)', einheit: '{W}', preis: 1,
      menge: Array.from({ length: 12 }, (_, j) => cent(pKt(p, nr, j))), erl: [{ konto: nr, p: 100 }], mat: matK.map((k) => ({ konto: k, art: 'quote', wert: Math.round(jahr(k) / U * 10000) / 100 })) })) };
  }
  // Aus der Grundlage: gleiches Jahr wie dort; Folgejahr mit den Mengen je Monat und den Preisen vom Dezember (Preisänderungen eingerechnet)
  function leistAusGrundlage(g, y) {
    const x = JSON.parse(JSON.stringify({ leistungen: g.leist.leistungen, preise: g.leist.preise, reihen: g.leist.reihen }));
    if (g.jahr === y) return x;
    const pr = x.preise;
    x.leistungen.forEach((l) => { l.preis = r4(l.preis * leistF(pr.vk, 11)); (l.mat || []).forEach((e) => { if (e.art === 'einheit') e.wert = r4(e.wert * leistF(pr.mat, 11)); }); });
    x.preise = LEIST_PREISE0();
    return x;
  }
  // Teilplan einrichten: aus der Grundlage (gleiches Jahr oder Vorjahr), sonst Leistungen des Branchenpakets auf die Planzeilen abgestimmt,
  // sonst je Erlöskonto eine Leistung aus den Planzeilen
  function leistEinrichten(m, p, g) {
    const defs = leistDefs(m), x = g && g.leist ? leistAusGrundlage(g, p.jahr) : (defs && leistAusPaket(m, p, defs)) || leistAusPlan(m, p);
    if (!x || !x.leistungen.length) return false;
    const muster = mandObj(m).muster && p.quelle && p.quelle.art === 'muster';
    p.leist = Object.assign(x, { m, quelle: g && g.leist ? 'aus „' + g.titel + '“ (' + g.jahr + ')' : defs && x.leistungen.some((l) => l.einheit !== '{W}') ? (muster ? 'Musterdaten: ' : '') + 'Leistungen des Branchenpakets, Preise und Material auf die Planzeilen abgestimmt' : 'aus den Planzeilen' });
    leistRechnen(p); return true;
  }
  const leistNeuId = (p) => 'l' + (1 + Math.max(0, ...p.leist.leistungen.map((l) => +String(l.id).slice(1) || 0)));
  // Branchenkennzahl auf den Planwerten eines Plans (Planjahr, zwölf Monate): Soll, wenn der Plan Grundlage ist
  function leistKz(p, kd, RE, m) {
    const mid = m || S.mandant, teile = {};
    const hole = (name) => {
      if (teile[name]) return teile[name].wert;
      let t, x;
      if (name === 'MONATE') t = { name, typ: 'konst', bez: 'Monate im Planjahr', wert: 12 };
      else if (name === 'TAGE') t = { name, typ: 'konst', bez: 'Tage im Planjahr (30,4 je Monat)', wert: 30.4 * 12 };
      else if ((x = /^b_([a-z][a-z0-9]*)$/.exec(name))) t = { name, typ: 'bwa', key: x[1], bez: bwaName(x[1]), wert: pJahr((j) => leistBwa(p, mid, x[1], j)) };
      else if ((x = /^k(\d{4})$/.exec(name))) t = { name, typ: 'konto', key: x[1], bez: ktName(x[1], mid), wert: leistKt(mid)[x[1]] ? pJahr((j) => pKt(p, x[1], j)) : NaN };
      else if (RE[name]) t = { name, typ: 'reihe', key: name, bez: RE[name].def.name, einheit: RE[name].def.einheit, wert: jahrW(RE[name].def, RE[name].tot) };
      else t = { name, typ: 'fehlt', bez: name + ' (Datenreihe fehlt)', wert: NaN };
      teile[name] = t; return t.wert;
    };
    let v; try { v = D.FORMEL.rechne(D.FORMEL.parse(kd.formel), hole); } catch (e) { v = NaN; }
    return { v: kd.planFix != null ? kd.planFix : v, formelWert: v, teile: Object.values(teile) };
  }
  const kzTxt = (kd, v) => (v == null || !isFinite(v) ? '–' : (kd.dez === 0 ? nf0.format(v) : kd.dez === 2 ? nf2.format(v) : nf1.format(v)).replace('-', '−') + einh(kd.einheit || ''));

  // Oberfläche
  const leistHkA = (p, e, id, j) => attr({ act: 'leisthk', p: p.id, e, id, j });
  function leistGrid(p) {
    const ed = planDarf(p), i0 = pI0(p.jahr), mo = M.slice(i0, i0 + 12), dis = ed ? '' : ' readonly';
    if (!p.leist) {
      return '<p class="small" style="margin:0 0 10px;line-height:1.5">Der Teilplan Leistung und Mengen führt Umsatz und Material aus Leistungen mit Menge × Preis und plant die Betriebsdaten; die Planwerte der Grundlage sind das Soll der Branchenkennzahlen.</p>' +
        '<div class="hint">Dieser Plan hat noch keinen Teilplan Leistung und Mengen; Erlöse und Material sind Zeilen des Ergebnisplans.' + (ed ? ' <button class="btn br" data-act="leisteinr" style="margin-left:8px">Teilplan Leistung und Mengen einrichten</button><div class="small" style="margin-top:6px">Übernimmt die Leistungen der Grundlage, sonst die Leistungen des Branchenpakets mit Preisen und Material, abgestimmt auf die Planzeilen. Danach führt der Teilplan die Erlös- und Materialkonten.</div>' : '') + '</div>';
    }
    const R = leistWerte(p), L = p.leist, B = leistB(), kz = leistKt();
    const ber = (name, w, e, id, o) => { o = o || {}; const f = o.fmt || z0, kl = o.klein ? ' small' : '';
      return '<tr' + (o.fett ? ' class="s"' : o.klein ? ' class="pkost"' : '') + '><td class="l' + kl + '"' + (o.einzug ? ' style="padding-left:' + o.einzug + 'px"' : '') + '>' + name + (o.ziel ? ' <span class="small">→ ' + o.ziel + '</span>' : '') + '</td>' +
        w.map((v, j) => '<td class="click' + kl + '" ' + leistHkA(p, e, id, j) + ' title="Herkunft anzeigen">' + f(v) + '</td>').join('') +
        '<td class="click' + kl + '" ' + leistHkA(p, e, id, 'jahr') + ' title="Herkunft anzeigen"><b>' + f(o.jahr != null ? o.jahr : sum(w)) + '</b></td></tr>'; };
    const kopf = (tx, sub) => '<tr class="h"><td class="l" colspan="14"><b>' + tx + '</b>' + (sub ? ' <span class="small">· ' + sub + '</span>' : '') + '</td></tr>';
    const eingabe = (w, a, label, mkPre) => mo.map((m, j) => { const mk = mkPre + ':' + j, man = !!p.meta[mk]; return '<td><input class="cell' + (man ? ' man' : '') + '" ' + attr(Object.assign({ j }, a)) + ' value="' + leistMz(w[j]) + '" inputmode="decimal" aria-label="' + esc(label + ' ' + m.kurz) + '"' + (man ? ' title="' + esc(p.meta[mk].wer + ', ' + p.meta[mk].am + ' · vorher ' + p.meta[mk].von) + '"' : '') + dis + '></td>'; }).join('');
    let h = kopf('Leistungen', 'Menge je Monat, darunter Umsatz, Material und Deckungsbeitrag');
    L.leistungen.forEach((l) => {
      const w = R.l[l.id], eh = leistEh(l.einheit), rq = l.reihe ? R.RE[l.reihe.key] : null;
      const info = 'Preis ' + nfP.format(+l.preis || 0) + ' ' + WS() + ' je ' + eh + ' · Erlöse ' + (l.erl || []).map((e) => e.konto + ((l.erl || []).length > 1 ? ' (' + nf1.format(e.p) + ' %)' : '')).join(', ') + (rq ? ' · Menge = ' + reiheName(rq, l.reihe.d, B) : '');
      h += '<tr><td class="l"><button class="pname" ' + attr({ act: 'leistl', l: l.id }) + ' title="Leistung bearbeiten">' + esc(l.bez) + '</button> <span class="small">(' + eh + ')</span><div class="small leist-info">' + info + '</div></td>' +
        (l.reihe ? w.menge.map((v, j) => '<td class="click" ' + leistHkA(p, 'menge', l.id, j) + ' title="aus den Betriebsdaten · Herkunft anzeigen">' + leistMz(v) + '</td>').join('') : eingabe(w.menge, { lm: l.id }, l.bez + ' Menge', 'leist:' + l.id)) +
        '<td class="click" ' + leistHkA(p, 'menge', l.id, 'jahr') + ' title="Herkunft anzeigen"><b>' + leistMz(sum(w.menge)) + '</b></td></tr>';
      h += ber('Umsatz', w.ums, 'u', l.id, { klein: 1, einzug: 24 });
      w.mat.forEach((x, n) => { h += ber('Material ' + x.konto + ' · ' + (x.art === 'quote' ? nf2.format(x.wert) + ' % vom Umsatz' : nfP.format(x.wert) + ' ' + WS() + ' je ' + eh), x.w, 'm', l.id + ':' + n, { klein: 1, einzug: 24 }); });
      h += ber('Deckungsbeitrag', w.db, 'db', l.id, { klein: 1, einzug: 24 });
    });
    if (!L.leistungen.length) h += '<tr><td class="l small" colspan="14">Noch keine Leistung angelegt.</td></tr>';
    const kts = Object.keys(R.kt).sort(), erlK = kts.filter((nr) => (kz[nr] || {}).zeile === 'ums'), matK = kts.filter((nr) => (kz[nr] || {}).zeile !== 'ums');
    h += kopf('Ergebnisplan', 'Summen je Konto führen die Zeilen des Ergebnisplans; KOST-Zeilen (Budgets) teilen sie auf');
    erlK.forEach((nr) => { h += ber(esc(ktName(nr)), R.kt[nr], 'kt', nr, { ziel: 'Konto ' + nr }); });
    h += ber('Umsatz aus Leistungen', R.ums, 'sum', 'ums', { fett: 1 });
    matK.forEach((nr) => { h += ber(esc(ktName(nr)), R.kt[nr], 'kt', nr, { ziel: 'Konto ' + nr }); });
    h += ber('Material aus Leistungen', R.mat, 'sum', 'mat', { fett: 1 });
    h += ber('Deckungsbeitrag aus Leistungen', R.ums.map((u, j) => cent(u - R.mat[j])), 'sum', 'db', { fett: 1 });
    // Betriebsdaten: Eingabe je Monat (je Dimensionswert), Faktor auf die Quelle oder aus dem Ergebnisplan
    h += kopf('Betriebsdaten', 'Plan der Datenreihen' + (p.grund ? ' · Soll der Branchenkennzahlen ' + p.jahr : ' · Soll der Branchenkennzahlen, sobald der Plan Grundlage ist'));
    Object.values(R.RE).forEach((r) => {
      const t = r.def, offen = !!(S.leistOffen || {})[t.key], fm = (v) => leistMz(v);
      const quelleTx = t.aus ? (t.aus.treiber ? esc((B.tr[t.aus.treiber] || { def: { name: t.aus.treiber } }).def.name) : t.aus.bwa ? 'BWA-Zeile „' + esc(bwaName(t.aus.bwa)) + '“' : 'Konto ' + t.aus.konten.join(', ')) : '';
      const unter = r.art === 'eingabe' ? 'Eingabe je Monat' + (r.dim ? ' je ' + esc(B.dimensionen[t.dim].name) : '') : r.art === 'faktor' ? '= ' + quelleTx + ' × Faktor' : r.art === 'folgt' ? 'folgt dem Ergebnisplan: ' + quelleTx : 'Stammwert';
      const tog = r.dim ? '<button class="mini keep" ' + attr({ act: 'leisttog', k: t.key }) + ' aria-expanded="' + offen + '" title="' + (offen ? 'zuklappen' : 'je ' + esc(B.dimensionen[t.dim].name) + ' aufklappen') + '">' + (offen ? '▾' : '▸') + '</button> ' : '';
      const faktorFeld = (d) => (r.art === 'faktor' ? ' × <input class="eingabe zahl" ' + attr({ lf: t.key, d }) + ' value="' + nfP.format(Math.round(r.f[d] * 1000000) / 10000).replace(/,?0+$/, '').replace(/,$/, '') + '" inputmode="decimal" style="width:64px" aria-label="' + esc(t.name + ' Faktor in Prozent') + '"' + dis + '> %' : '');
      const name = (d) => (d == null ? tog + '<b>' + esc(t.name) + '</b> <span class="small">(' + einh(t.einheit) + ')</span><div class="small leist-info">' + unter + (r.dim ? '' : faktorFeld(0)) + '</div>' : esc(B.dimensionen[t.dim].werte[d]) + faktorFeld(d));
      if (r.art === 'eingabe' && !r.dim) h += '<tr><td class="l">' + name(null) + '</td>' + eingabe(r.tot, { lr: t.key, d: 0 }, t.name, 'leistr:' + t.key + '|0') + '<td class="click" ' + leistHkA(p, 'r', t.key, 'jahr') + ' title="Herkunft anzeigen"><b>' + fm(jahrW(t, r.tot)) + '</b></td></tr>';
      else h += ber(name(null), r.tot, 'r', t.key, { fmt: fm, jahr: jahrW(t, r.tot) });
      if (r.dim && offen) r.dim.forEach((w, d) => {
        if (r.art === 'eingabe') h += '<tr class="pkost"><td class="l small" style="padding-left:24px">' + name(d) + '</td>' + eingabe(w, { lr: t.key, d }, t.name + ' ' + B.dimensionen[t.dim].werte[d], 'leistr:' + t.key + '|' + d) + '<td class="click small" ' + leistHkA(p, 'r', t.key + '|' + d, 'jahr') + '><b>' + fm(jahrW(t, w)) + '</b></td></tr>';
        else h += ber(name(d), w, 'r', t.key + '|' + d, { fmt: fm, klein: 1, einzug: 24, jahr: jahrW(t, w) });
      });
    });
    // Kennzahlen: Formeln des Pakets (bzw. des Mandanten) auf den Planwerten dieses Plans
    const kzl = kzListe();
    const kzTab = kzl.length ? '<h2 style="font-size:13px;margin:18px 0 8px">Branchenkennzahlen auf diesem Plan</h2><p class="small" style="margin:0 0 8px">Jahreswerte ' + p.jahr + ' aus den Planwerten dieses Plans. ' + (p.grund ? 'Der Plan ist Grundlage ' + p.jahr + ': Diese Werte sind das Soll der Branchenkennzahlen.' : 'Soll der Branchenkennzahlen ist die Grundlage „' + esc(gTitel(p.jahr)) + '“.') + ' Klick auf einen Wert zeigt Formel und Bestandteile.</p><div class="tbox"><table class="t"><thead><tr><th class="l">Kennzahl</th><th class="l">Formel</th><th>Plan ' + p.jahr + '</th><th>Zielbereich</th><th>Branchenmittel</th></tr></thead><tbody>' +
      kzl.map((kd) => { const s = leistKz(p, kd, R.RE); return '<tr><td class="l"><b>' + esc(kd.name) + '</b>' + (kd.eigen ? ' <span class="badge br">' + (kd.eigen === 'neu' ? 'eigene Kennzahl' : 'Formel angepasst') + '</span>' : '') + '</td><td class="l small" style="white-space:normal"><code>' + esc(kd.formel) + '</code></td><td class="click" ' + leistHkA(p, 'kz', kd.id, 'jahr') + ' title="Herkunft anzeigen"><b>' + kzTxt(kd, s.v) + '</b></td><td>' + (kd.ziel ? kzTxt(kd, kd.ziel[0]) + ' bis ' + kzTxt(kd, kd.ziel[1]) : '–') + '</td><td>' + (kd.bra != null ? kzTxt(kd, kd.bra) : '–') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    // Hinweise: KOST-Zeilen über dem Wert des Teilplans
    const zuviel = kts.filter((nr) => { const z = p.z[zk(nr)]; return z && z.ber === 'leist' && z.w.some((v) => v < -0.005); });
    const info = '<p class="small" style="margin:0 0 10px;line-height:1.5">Der Teilplan führt die Erlös- und Materialkonten der Leistungen im Ergebnisplan: je Konto die Summe, KOST-Zeilen (Budgets) teilen sie auf, „ohne KOST“ ist der Rest. Abweichungen nur über „Anpassung“ mit Grund. Liquidität und Bilanz folgen über das Working Capital. ' +
      (p.grund ? 'Plan „' + esc(p.titel) + '“ ist Grundlage ' + p.jahr + '.' : 'Dieser Plan wirkt, sobald er Grundlage ist.') + (L.quelle ? ' Eingerichtet ' + esc(L.quelle) + '.' : '') + '</p>';
    const pr = L.preise, monSel = (k) => '<select class="sel" ' + attr({ lpreis: k, f: 'ab' }) + ' aria-label="Monat der Preisänderung"' + (ed ? '' : ' disabled') + '>' + mo.map((m, j) => '<option value="' + j + '"' + (+pr[k].ab === j ? ' selected' : '') + '>' + MLANG_(i0 + j) + '</option>').join('') + '</select>';
    const preise = '<div class="pers-tarif small">Verkaufspreise <input class="eingabe zahl" ' + attr({ lpreis: 'vk', f: 'p' }) + ' value="' + nf1.format(+pr.vk.p || 0) + '" inputmode="decimal" style="width:64px" aria-label="Verkaufspreisänderung in Prozent"' + dis + '> % ab ' + monSel('vk') +
      ' · Materialpreise je Einheit <input class="eingabe zahl" ' + attr({ lpreis: 'mat', f: 'p' }) + ' value="' + nf1.format(+pr.mat.p || 0) + '" inputmode="decimal" style="width:64px" aria-label="Materialpreisänderung in Prozent"' + dis + '> % ab ' + monSel('mat') +
      (ed ? ' <button class="btn gh" data-act="leistl" data-l="" style="margin-left:auto">Leistung hinzufügen</button>' : '') + '</div>';
    const warn = zuviel.length ? '<div class="hint wn" style="margin-bottom:10px">KOST-Zeilen (Budgets) übersteigen in einzelnen Monaten den Wert aus dem Teilplan: ' + zuviel.map((nr) => esc(ktName(nr))).join(', ') + '. „Ohne KOST“ ist dort negativ; Budgets oder Leistungen prüfen.</div>' : '';
    return info + preise + warn + '<div class="tbox"><table class="t ptab tplan">' + teilKopf(p, 'Leistung') + '<tbody>' + h + '</tbody></table></div>' + kzTab;
  }
  // Herkunft jeder Zahl des Teilplans
  function leistHk(pid, e, id, jj) {
    const hkL = (t, sub, o) => hkDrawer(t, sub, Object.assign({ formelUnten: true }, o));
    const p = PLAENE().find((x) => x.id === pid) || aktPlan(); if (!p.leist) return;
    const R = leistWerte(p), L = p.leist, B = leistB(), ganz = jj === 'jahr', j = ganz ? null : +jj, i0 = pI0(p.jahr), mon = ganz ? 'Jahr ' + p.jahr : M[i0 + j].lang;
    const quelle = 'Teilplan Leistung und Mengen im Plan „' + esc(p.titel) + '“ (' + p.jahr + ')';
    const jahrZeilen = (arr, ee, iid, fmt) => { const g = fmt ? arr : ganzMitRest(arr, sum(arr)); return { zeilen: arr.map((v, x) => ({ zellen: [M[i0 + x].lang, (fmt || eur)(g[x])], act: leistHkA(p, ee, iid, x) })), summe: sum(arr), fmt, formel: '<b>Jahreswert</b> = Summe der zwölf Monate' + (fmt ? '' : ' (Rundungsrest im Dezember)') }; };
    const teileZeilen = (teile, total) => { const g = ganzMitRest(teile.map((t) => t.v), total); return teile.map((t, n) => ({ zellen: [t.label, eur(g[n])], act: t.act })); };
    const lid = String(id).split(':')[0], l = L.leistungen.find((x) => x.id === lid), w = l ? R.l[l.id] : null;
    if (e === 'menge' && l) {
      const eh = leistEh(l.einheit), fm = (v) => leistMz(v) + ' ' + eh;
      if (ganz) return hkL(esc(l.bez) + ': Menge', mon, Object.assign(jahrZeilen(w.menge, 'menge', l.id, fm), { quelle }));
      if (l.reihe) { const r = R.RE[l.reihe.key]; return hkL(esc(l.bez) + ': Menge', mon, { formel: '<b>Menge</b> = Datenreihe „' + reiheName(r || { def: { name: l.reihe.key } }, l.reihe.d, B) + '“ im Teilplan (Betriebsdaten)', fmt: fm, kopf: ['Bestandteil', 'Menge'],
        zeilen: [{ zellen: [r ? reiheName(r, l.reihe.d, B) : esc(l.reihe.key), fm(w.menge[j])], act: leistHkA(p, 'r', l.reihe.key + (r && r.dim && l.reihe.d != null ? '|' + l.reihe.d : ''), j) }], summe: w.menge[j], summeLabel: '= Menge', quelle }); }
      const me = p.meta['leist:' + l.id + ':' + j];
      return hkL(esc(l.bez) + ': Menge', mon, { formel: me ? '<b>Eingabe im Teilplan</b>, zuletzt ' + esc(me.wer) + ', ' + me.am + ' · vorher ' + esc(String(me.von)) : '<b>Eingabe im Teilplan</b> wie beim Einrichten übernommen', fmt: fm, kopf: ['Bestandteil', 'Menge'], zeilen: [{ zellen: ['Eingabe ' + mon, fm(w.menge[j])] }], summe: w.menge[j], summeLabel: '= Menge', quelle });
    }
    if (e === 'u' && l) {
      if (ganz) return hkL(esc(l.bez) + ': Umsatz', mon, Object.assign(jahrZeilen(w.ums, 'u', l.id), { quelle }));
      const vk = L.preise.vk, f = leistF(vk, j), eh = leistEh(l.einheit);
      const aufteilung = '<h2 style="font-size:13px;margin:18px 0 8px">Aufteilung auf Erlöskonten</h2><table class="t"><thead><tr><th class="l">Konto</th><th>Anteil</th><th>Betrag</th></tr></thead><tbody>' +
        Object.entries(w.erl).map(([k, a]) => '<tr><td class="l click" ' + leistHkA(p, 'kt', k, j) + '>' + esc(ktName(k)) + '</td><td>' + nf2.format(sum((l.erl || []).filter((x) => x.konto === k).map((x) => +x.p || 0))) + ' %</td><td>' + eur(a[j]) + '</td></tr>').join('') + '</tbody></table><p class="small">Centgenau, Rundungsrest auf das letzte Konto.</p>';
      return hkL(esc(l.bez) + ': Umsatz', mon, { formel: '<b>Umsatz</b> = Menge × Preis je Einheit<br>Preis = ' + nfP.format(+l.preis || 0) + ' ' + WS() + (f !== 1 ? ' × (1 + ' + nf1.format(vk.p) + ' % Verkaufspreisänderung ab ' + MLANG_(i0 + +vk.ab) + ') = ' + nfP.format(w.preis[j]) + ' ' + WS() : ''),
        zeilen: teileZeilen([{ label: 'Menge ' + leistMz(w.menge[j]) + ' ' + eh + ' × Preis ' + nfP.format(w.preis[j]) + ' ' + WS(), v: w.ums[j], act: leistHkA(p, 'menge', l.id, j) }], w.ums[j]), summe: w.ums[j], summeLabel: '= Umsatz', nach: aufteilung, quelle });
    }
    if (e === 'm' && l) {
      const n = +String(id).split(':')[1], x = w.mat[n]; if (!x) return;
      const titel = esc(l.bez) + ': Material ' + x.konto;
      if (ganz) return hkL(titel, mon, Object.assign(jahrZeilen(x.w, 'm', id), { quelle }));
      const mp = L.preise.mat, f = leistF(mp, j), eh = leistEh(l.einheit);
      const t = x.art === 'quote' ? { formel: '<b>Material</b> = Umsatz × ' + nf2.format(x.wert) + ' % (Material in % vom Umsatz folgt dem Umsatz)', teile: [{ label: 'Umsatz ' + eur(w.ums[j]) + ' × ' + nf2.format(x.wert) + ' %', v: x.w[j], act: leistHkA(p, 'u', l.id, j) }] }
        : { formel: '<b>Material</b> = Menge × Betrag je Einheit<br>Betrag = ' + nfP.format(x.wert) + ' ' + WS() + (f !== 1 ? ' × (1 + ' + nf1.format(mp.p) + ' % Materialpreisänderung ab ' + MLANG_(i0 + +mp.ab) + ')' : ''), teile: [{ label: 'Menge ' + leistMz(w.menge[j]) + ' ' + eh + ' × ' + nfP.format(r4(x.wert * f)) + ' ' + WS(), v: x.w[j], act: leistHkA(p, 'menge', l.id, j) }] };
      return hkL(titel, mon, { formel: t.formel + '<br>Konto ' + esc(ktName(x.konto)), zeilen: teileZeilen(t.teile, x.w[j]), summe: x.w[j], summeLabel: '= Material', quelle });
    }
    if (e === 'db' && l) {
      if (ganz) return hkL(esc(l.bez) + ': Deckungsbeitrag', mon, Object.assign(jahrZeilen(w.db, 'db', l.id), { quelle }));
      const teile = [{ label: 'Umsatz', v: w.ums[j], act: leistHkA(p, 'u', l.id, j) }].concat(w.mat.map((x, n) => ({ label: '− Material ' + esc(ktName(x.konto)), v: -x.w[j], act: leistHkA(p, 'm', l.id + ':' + n, j) })));
      return hkL(esc(l.bez) + ': Deckungsbeitrag', mon, { formel: '<b>Deckungsbeitrag</b> = Umsatz − Material der Leistung', zeilen: teileZeilen(teile, w.db[j]), summe: w.db[j], quelle });
    }
    if (e === 'kt') {
      const arr = R.kt[id] || nullen(), titel = esc(ktName(id)) + ' laut Teilplan';
      if (ganz) return hkL(titel, mon, Object.assign(jahrZeilen(arr, 'kt', id), { quelle, nach: '<p class="small"><a href="#" ' + attr({ act: 'phk', p: p.id, e: 'k', id, j: 'jahr' }) + '>Konto ' + id + ' im Ergebnisplan</a> (mit KOST-Zeilen und Anpassung)</p>' }));
      const teile = [];
      L.leistungen.forEach((x) => { const y = R.l[x.id]; if (y.erl[id]) teile.push({ label: esc(x.bez) + ' · Umsatzanteil', v: y.erl[id][j], act: leistHkA(p, 'u', x.id, j) }); y.mat.forEach((mm, n) => { if (mm.konto === id) teile.push({ label: esc(x.bez) + ' · Material', v: mm.w[j], act: leistHkA(p, 'm', x.id + ':' + n, j) }); }); });
      return hkL(titel, mon, { formel: '<b>Konto ' + id + '</b> = Summe der Leistungen. Im Ergebnisplan teilen KOST-Zeilen (Budgets) diese Summe auf, „ohne KOST“ ist der Rest.', zeilen: teileZeilen(teile, arr[j]), summe: arr[j], quelle, nach: '<p class="small"><a href="#" ' + attr({ act: 'phk', p: p.id, e: 'k', id, j }) + '>Konto ' + id + ' im Ergebnisplan</a></p>' });
    }
    if (e === 'sum') {
      const kz = leistKt(), kts = Object.keys(R.kt).sort(), erlK = kts.filter((nr) => (kz[nr] || {}).zeile === 'ums'), matK = kts.filter((nr) => (kz[nr] || {}).zeile !== 'ums');
      const arr = id === 'ums' ? R.ums : id === 'mat' ? R.mat : R.ums.map((u, x) => cent(u - R.mat[x])), titel = { ums: 'Umsatz aus Leistungen', mat: 'Material aus Leistungen', db: 'Deckungsbeitrag aus Leistungen' }[id];
      if (ganz) return hkL(titel, mon, Object.assign(jahrZeilen(arr, 'sum', id), { quelle }));
      const ks = id === 'ums' ? erlK.map((nr) => [nr, 1]) : id === 'mat' ? matK.map((nr) => [nr, 1]) : erlK.map((nr) => [nr, 1]).concat(matK.map((nr) => [nr, -1]));
      return hkL(titel, mon, { formel: '<b>' + titel + '</b> = ' + (id === 'db' ? 'Erlöskonten − Materialkonten' : 'Summe der Konten') + ' laut Teilplan', zeilen: teileZeilen(ks.map(([nr, s]) => ({ label: (s < 0 ? '− ' : '') + esc(ktName(nr)), v: s * R.kt[nr][j], act: leistHkA(p, 'kt', nr, j) })), arr[j]), summe: arr[j], quelle });
    }
    if (e === 'r') {
      const [key, dS] = String(id).split('|'), r = R.RE[key]; if (!r) return;
      const t = r.def, d = dS == null ? null : +dS, arr = d != null && r.dim ? r.dim[d] : r.tot, fm = (v) => (t.einheit === '{W}' ? eur(v) : leistMz(v) + ' ' + einh(t.einheit));
      const titel = reiheName(r, d, B);
      if (ganz) {
        const jz = jahrZeilen(arr, 'r', id, fm);
        if (t.art === 'bestand') Object.assign(jz, { summe: jahrW(t, arr), summeLabel: 'Durchschnitt der zwölf Monate', formel: '<b>Jahreswert</b> = Durchschnitt der Monate (Bestand)' });
        if (t.art === 'stamm') Object.assign(jz, { summe: arr[11], summeLabel: 'Stand Dezember', formel: '<b>Stammwert</b>, Stand Dezember' });
        return hkL(titel, mon, Object.assign(jz, { kopf: ['Monat', 'Wert'], quelle: quelle + ' · Betriebsdaten' }));
      }
      if (r.dim && d == null) {
        const teile = r.dim.map((x, n) => ({ zellen: [esc(B.dimensionen[t.dim].werte[n]), fm(x[j])], act: leistHkA(p, 'r', key + '|' + n, j) }));
        return hkL(titel, mon, { formel: '<b>' + esc(t.name) + '</b> = Summe je ' + esc(B.dimensionen[t.dim].name), kopf: [esc(B.dimensionen[t.dim].name), 'Wert'], fmt: fm, zeilen: teile, summe: arr[j], quelle: quelle + ' · Betriebsdaten' });
      }
      const dd = d == null ? 0 : d;
      if (r.art === 'eingabe') { const me = p.meta['leistr:' + key + '|' + dd + ':' + j]; return hkL(titel, mon, { formel: me ? '<b>Eingabe im Teilplan</b>, zuletzt ' + esc(me.wer) + ', ' + me.am + ' · vorher ' + esc(String(me.von)) : '<b>Eingabe im Teilplan</b>, beim Einrichten aus den Betriebsdaten übernommen', kopf: ['Bestandteil', 'Wert'], fmt: fm, zeilen: [{ zellen: ['Eingabe ' + mon, fm(arr[j])] }], summe: arr[j], summeLabel: '= Wert', quelle: quelle + ' · Betriebsdaten' }); }
      if (r.art === 'faktor' && t.aus.treiber) {
        const src = R.RE[t.aus.treiber], gleich = !!t.dim && src && src.def.dim === t.dim, sv = src ? (gleich ? src.dim[dd][j] : src.tot[j]) : 0, an = gleich || !t.dim ? 1 : (t.anteil || [])[dd];
        return hkL(titel, mon, { formel: '<b>' + esc(t.name) + '</b> = ' + esc(src ? src.def.name : t.aus.treiber) + (an !== 1 ? ' × Anteil ' + pct(an) : '') + ' × Faktor ' + pct(r.f[dd]) + ' (im Teilplan änderbar)', kopf: ['Bestandteil', 'Wert'], fmt: fm,
          zeilen: [{ zellen: [(src ? reiheName(src, gleich ? dd : null, B) : esc(t.aus.treiber)) + ' ' + (src ? (src.def.einheit === '{W}' ? eur(sv) : leistMz(sv) + ' ' + einh(src.def.einheit)) : '') + (an !== 1 ? ' × ' + pct(an) : '') + ' × ' + pct(r.f[dd]), fm(arr[j])], act: src ? leistHkA(p, 'r', t.aus.treiber + (gleich ? '|' + dd : ''), j) : '' }], summe: arr[j], summeLabel: '= Wert', quelle: quelle + ' · Betriebsdaten' });
      }
      const qTx = t.aus.bwa ? 'BWA-Zeile „' + esc(bwaName(t.aus.bwa)) + '“' : 'Konto ' + t.aus.konten.join(' + '), qv = t.aus.bwa ? leistBwa(p, L.m || S.mandant, t.aus.bwa, j) : sum(t.aus.konten.map((nr) => pKt(p, nr, j))), an = (t.anteil || [1])[dd] != null ? (t.anteil || [1])[dd] : 1;
      const act = t.aus.bwa ? attr({ act: 'phk', p: p.id, e: bwaTeile(t.aus.bwa) ? 's' : 'z', id: t.aus.bwa, j }) : t.aus.konten.length === 1 ? attr({ act: 'phk', p: p.id, e: 'k', id: t.aus.konten[0], j }) : '';
      return hkL(titel, mon, { formel: '<b>' + esc(t.name) + '</b> = ' + qTx + ' im Plan' + (r.dim ? ' × Anteil ' + pct(an) : '') + (r.art === 'faktor' ? ' × Faktor ' + pct(r.f[dd]) : '') + (r.art === 'folgt' ? '; folgt dem Ergebnisplan (Rundungsrest auf den letzten Wert)' : ''), kopf: ['Bestandteil', 'Wert'], fmt: fm,
        zeilen: [{ zellen: [qTx + ' ' + eur(qv) + (r.dim ? ' × ' + pct(an) : '') + (r.art === 'faktor' ? ' × ' + pct(r.f[dd]) : ''), fm(arr[j])], act }], summe: arr[j], summeLabel: '= Wert', quelle: quelle + ' · Ergebnisplan' });
    }
    if (e === 'kz') {
      const kd = kzListe().find((x) => x.id === id); if (!kd) return; const s = leistKz(p, kd, R.RE);
      const art = { reihe: 'Datenreihe', bwa: 'BWA-Zeile', konto: 'Konto', konst: '', fehlt: 'fehlt' };
      const fw = (t) => (t.typ === 'reihe' ? (t.einheit === '{W}' ? eur(t.wert) : leistMz(Math.round(t.wert * 100) / 100) + ' ' + einh(t.einheit)) : t.typ === 'konst' ? nf1.format(t.wert) : isFinite(t.wert) ? eur(t.wert) : '–');
      const act = (t) => (t.typ === 'reihe' ? leistHkA(p, 'r', t.key, 'jahr') : t.typ === 'bwa' ? attr({ act: 'phk', p: p.id, e: bwaTeile(t.key) ? 's' : 'z', id: t.key, j: 'jahr' }) : t.typ === 'konto' && isFinite(t.wert) ? attr({ act: 'phk', p: p.id, e: 'k', id: t.key, j: 'jahr' }) : '');
      return hkL(esc(kd.name) + ': Plan ' + p.jahr, 'Plan „' + esc(p.titel) + '“ · ' + kzTxt(kd, s.v), { kopf: ['Bestandteil', 'Art', 'Wert im Jahr'], links: [1], fmt: (v) => v,
        vor: '<p class="sub" style="line-height:1.55">' + esc(kd.worte || '') + ' = <b>' + kzTxt(kd, s.v) + '</b>' + (kd.planFix != null ? ' (fester Planwert des Pakets; die Formel ergäbe ' + kzTxt(kd, s.formelWert) + ')' : '') + '. ' + (p.grund ? 'Der Plan ist Grundlage ' + p.jahr + ': Soll der Kennzahl.' : 'Soll der Kennzahl wird der Wert, wenn der Plan Grundlage ist.') + '</p>',
        zeilen: s.teile.filter((t) => t.typ !== 'konst').map((t) => ({ zellen: [esc(t.bez) + ' <span class="small"><code>' + esc(t.name) + '</code></span>', art[t.typ] || '', fw(t)], act: act(t) })),
        formel: '<b>' + esc(kd.name) + '</b> = ' + esc(kd.worte || '') + '<br><code>' + esc(kd.formel) + '</code><br>Jahreswerte: Datenreihen als Summe (Bestände als Durchschnitt), BWA-Zeilen und Konten als Summe der zwölf Monate; MONATE = 12.' + (kd.eigen ? '<br>Formel für diesen Mandanten ' + (kd.eigen === 'neu' ? 'angelegt' : 'angepasst') + ' (Verlauf unter Betriebskennzahlen).' : ''), quelle });
    }
  }
  // Leistung anlegen oder bearbeiten
  function leistDrawer(lid) {
    const p = aktPlan(), ed = planDarf(p), l = p.leist.leistungen.find((x) => x.id === lid), neu = !l, kz = leistKt(), B = leistB(), RE = leistReihen(p), dis = ed ? '' : ' disabled';
    const x = l || { bez: '', einheit: 'Stk', preis: 0, menge: nullen(), erl: [], mat: [] };
    const erlK = Object.keys(kz).filter((nr) => kz[nr].zeile === 'ums').sort(), matK = Object.keys(kz).filter((nr) => kz[nr].zeile === 'mat').sort();
    const kSel = (idn, ks, v, leer) => '<select class="sel" id="' + idn + '"' + dis + '>' + (leer ? '<option value="">–</option>' : '') + ks.map((nr) => '<option value="' + nr + '"' + (nr === v ? ' selected' : '') + '>' + esc(ktName(nr)) + '</option>').join('') + '</select>';
    const feld = (lab, html) => '<label class="small" style="display:block;margin:10px 0 4px">' + lab + '</label>' + html;
    const quellen = [['', 'Eingabe je Monat']].concat(Object.values(RE).filter((r) => r.art !== 'stamm').flatMap((r) => [[r.def.key, esc(r.def.name) + (r.dim ? ' (gesamt)' : '')]].concat(r.dim ? B.dimensionen[r.def.dim].werte.map((w, d) => [r.def.key + '|' + d, esc(r.def.name) + ' · ' + esc(w)]) : [])));
    const qv = x.reihe ? x.reihe.key + (x.reihe.d != null ? '|' + x.reihe.d : '') : '';
    const erlZ = (x.erl || []).concat([{ konto: '', p: (x.erl || []).length ? '' : 100 }]), matZ = (x.mat || []).concat([{ konto: '', art: 'quote', wert: '' }]);
    drawer(neu ? 'Leistung hinzufügen' : esc(x.bez), 'Teilplan Leistung und Mengen · ' + esc(p.titel) + ' (' + p.jahr + ')',
      feld('Bezeichnung', '<input class="eingabe" id="le-bez" value="' + esc(x.bez) + '" style="width:100%"' + dis + '>') +
      '<div style="display:flex;gap:12px">' + '<div>' + feld('Einheit (z. B. Stk, kg, h)', '<input class="eingabe" id="le-einh" value="' + esc(x.einheit === '{W}' ? WS() : x.einheit) + '" style="width:110px"' + dis + '>') + '</div>' +
      '<div>' + feld('Preis je Einheit (netto, ' + WS() + ')', '<input class="eingabe zahl" id="le-preis" value="' + (x.preis ? nfP.format(x.preis) : '') + '" inputmode="decimal" style="width:130px"' + dis + '>') + '</div></div>' +
      feld('Menge', '<select class="sel" id="le-quelle"' + dis + '>' + quellen.map(([k, t]) => '<option value="' + esc(k) + '"' + (k === qv ? ' selected' : '') + '>' + t + '</option>').join('') + '</select><div class="small" style="margin-top:4px">Aus einer Datenreihe: Die Menge folgt dem Plan der Betriebsdaten.</div>') +
      feld('Menge für alle Monate setzen (nur bei Eingabe; leer lassen = Monatswerte behalten)', '<input class="eingabe zahl" id="le-menge" value="" inputmode="decimal" style="width:120px"' + dis + '>') +
      '<h2 style="font-size:13px;margin:16px 0 6px">Erlöskonten</h2><p class="small" style="margin:0 0 6px">Aufteilung des Umsatzes in %, zusammen 100 %.</p>' +
      erlZ.map((e, n) => '<div style="display:flex;gap:8px;margin-bottom:6px;align-items:center">' + kSel('le-ek-' + n, erlK, e.konto, true) + '<input class="eingabe zahl" id="le-ep-' + n + '" value="' + (e.p === '' ? '' : nf2.format(+e.p)) + '" inputmode="decimal" style="width:80px" aria-label="Anteil in Prozent"' + dis + '> %</div>').join('') +
      '<h2 style="font-size:13px;margin:16px 0 6px">Material</h2><p class="small" style="margin:0 0 6px">Je Konto als Betrag je Einheit oder in % vom Umsatz. Konto leer lassen = Eintrag entfernen.</p>' +
      matZ.map((mm, n) => '<div style="display:flex;gap:8px;margin-bottom:6px;flex-wrap:wrap;align-items:center">' + kSel('le-mk-' + n, matK, mm.konto, true) + '<select class="sel" id="le-ma-' + n + '"' + dis + '>' + Object.entries(LEIST_ART).map(([k, t]) => '<option value="' + k + '"' + (mm.art === k ? ' selected' : '') + '>' + (k === 'einheit' ? WS() + ' je Einheit' : t) + '</option>').join('') + '</select><input class="eingabe zahl" id="le-mw-' + n + '" value="' + (mm.wert === '' ? '' : nfP.format(+mm.wert)) + '" inputmode="decimal" style="width:100px" aria-label="Wert"' + dis + '></div>').join('') +
      (ed ? '<div style="display:flex;gap:8px;margin-top:16px"><button class="btn br" ' + attr({ act: 'leistok', l: lid || '', ne: erlZ.length, nm: matZ.length }) + '>Speichern</button>' + (neu ? '' : '<button class="btn gh" ' + attr({ act: 'leistweg', l: lid }) + '>Leistung löschen</button>') + '</div>' : ''));
  }
  function leistSpeichern(p, lid, ne, nm) {
    const g = (id) => ((document.getElementById(id) || {}).value || '').trim(), alt = p.leist.leistungen.find((x) => x.id === lid);
    const bez = g('le-bez'), eh = g('le-einh') || 'Stk', preis = zahlAus(g('le-preis') || 'x'), q = g('le-quelle'), mg = g('le-menge');
    if (!bez) return 'Bitte eine Bezeichnung angeben.';
    if (preis == null || preis < 0) return 'Bitte einen Preis je Einheit angeben (0 oder mehr).';
    const erl = [], mat = [];
    for (let n = 0; n < ne; n++) { const k = g('le-ek-' + n), v = zahlAus(g('le-ep-' + n) || 'x'); if (!k) continue; if (v == null || v <= 0) return 'Bitte für Konto ' + k + ' einen Anteil über 0 % angeben.'; erl.push({ konto: k, p: Math.round(v * 100) / 100 }); }
    if (!erl.length) return 'Bitte mindestens ein Erlöskonto angeben.';
    if (Math.abs(sum(erl.map((e) => e.p)) - 100) > 0.005) return 'Die Anteile der Erlöskonten ergeben ' + nf2.format(sum(erl.map((e) => e.p))) + ' %, nicht 100 %.';
    for (let n = 0; n < nm; n++) { const k = g('le-mk-' + n), a = g('le-ma-' + n), v = zahlAus(g('le-mw-' + n) || 'x'); if (!k) continue; if (v == null || v < 0 || !LEIST_ART[a] || (a === 'quote' && v > 1000)) return 'Bitte für Material ' + k + ' einen Wert ab 0 angeben.'; mat.push({ konto: k, art: a, wert: r4(v) }); }
    const m0 = mg === '' ? null : zahlAus(mg); if (mg !== '' && (m0 == null || m0 < 0)) return 'Bitte eine Menge ab 0 angeben.';
    const l = alt || { id: leistNeuId(p), menge: nullen() }, vorher = alt ? JSON.stringify([alt.bez, alt.einheit, alt.preis, alt.reihe, alt.erl, alt.mat]) : '';
    Object.assign(l, { bez, einheit: eh === WS() ? '{W}' : eh, preis: r4(preis), erl, mat });
    if (q) { const [key, d] = q.split('|'); l.reihe = { key, d: d == null ? null : +d }; } else { if (l.reihe) l.menge = leistMenge(l, leistReihen(p)); delete l.reihe; if (!l.menge) l.menge = nullen(); }
    if (m0 != null && !l.reihe) l.menge = Array(12).fill(m0);
    if (!alt) p.leist.leistungen.push(l);
    if (!alt || vorher !== JSON.stringify([l.bez, l.einheit, l.preis, l.reihe, l.erl, l.mat]) || m0 != null) pLogP(p, 'Leistung „' + l.bez + '“ ' + (alt ? 'geändert' : 'angelegt') + ': Preis ' + nfP.format(l.preis) + ' ' + WS() + (m0 != null ? ', Menge ' + leistMz(m0) + ' je Monat' : ''), { keys: ['leist:' + l.id] });
    leistRechnen(p); return '';
  }

  // ---------- Branchenkennzahlen je Mandant: Formeln des Pakets anpassen oder eigene anlegen (Formeleditor, Vorgabe 06.12.2026) ----------
  // Verlauf je Kennzahl in den Stammdaten des Mandanten, nur fortschreibbar: def = Formel des Mandanten, 'paket' = zurück zur Formel
  // des Pakets, null = eigene Kennzahl entfernt. Formeln laufen über den Parser des Pakets (feste Funktionsliste, nie eval).
  function kzListe(m) {
    const mid = m || S.mandant, B = leistB(mid), f = (MST[mid] && MST[mid].formeln) || {}, out = [];
    const akt = (id) => { const v = f[id]; return v && v.length ? v[v.length - 1] : null; };
    B.kennzahlen.forEach((kd) => { const a = akt(kd.id); out.push(a && a.def && a.def !== 'paket' ? Object.assign({}, kd, a.def, { id: kd.id, eigen: 'angepasst', paket: kd }) : kd); });
    Object.keys(f).filter((id) => !B.kennzahlen.some((kd) => kd.id === id)).forEach((id) => { const a = akt(id); if (a && a.def && a.def !== 'paket') out.push(Object.assign({ potArt: 'Betrieb', bra: null, reaktion: '', text: '' }, a.def, { id, eigen: 'neu' })); });
    return out;
  }
  const darfFormel = () => istAdmin() || ich().rolle === 'berater' || (istPraes() && istMuster(S.mandant));
  // Prüfung: lesbar für den Parser, nur bekannte Namen (Datenreihen des Pakets, b_<BWA-Zeile>, k<Konto>, MONATE, TAGE)
  function formelPruefen(src, m) {
    const t = String(src || '').trim(), B = leistB(m), kz = leistKt(m), bwa = D.BWA.map((b) => b[0]).concat(roh(m || S.mandant).bwa.zeilen.filter((z) => z.art !== 'q').map((z) => z.key));
    if (!t) return { fehler: 'Bitte eine Formel angeben.' };
    if (t.length > 400) return { fehler: 'Die Formel ist zu lang (höchstens 400 Zeichen).' };
    let baum; try { baum = D.FORMEL.parse(t); } catch (e) { return { fehler: e.message }; }
    const namen = D.FORMEL.namen(baum), unb = namen.filter((n) => !(n === 'MONATE' || n === 'TAGE' || B.tr[n] || (/^b_[a-z][a-z0-9]*$/.test(n) && bwa.includes(n.slice(2))) || (/^k\d{4}$/.test(n) && kz[n.slice(1)])));
    if (unb.length) return { fehler: 'Unbekannte Namen: ' + unb.join(', ') + '. Erlaubt sind Datenreihen des Pakets, b_<BWA-Zeile>, k<Konto>, MONATE und TAGE.' };
    return { namen };
  }
  function formelDrawer(id, hinweis, entwurf) {
    const kd = kzListe().find((x) => x.id === id), darf = darfFormel(), dis = darf ? '' : ' disabled', B = leistB(), vl = (((MST[S.mandant] || {}).formeln || {})[id]) || [];
    const x = entwurf || (kd ? { name: kd.name, formel: kd.formel, worte: kd.worte || '', einheit: String(kd.einheit || '').trim(), dez: kd.dez, dir: kd.dir, zv: kd.ziel ? kd.ziel[0] : '', zb: kd.ziel ? kd.ziel[1] : '', text: kd.text || '' }
      : { name: '', formel: '', worte: '', einheit: '%', dez: 1, dir: 1, zv: '', zb: '', text: '' });
    const pr = formelPruefen(x.formel), basis = +S.kzBasis, zeit = basis === 1 ? M[iIst].lang : M[Math.max(0, iIst - basis + 1)].kurz + ' – ' + M[iIst].kurz;
    let vorschau = '';
    if (x.formel && !pr.fehler) { const k = { dez: +x.dez, einheit: x.einheit ? ' ' + x.einheit : '' }, BB = data().betrieb; vorschau = '<div class="hint" style="margin-top:8px">Formel lesbar. Vorschau ' + zeit + ': Ist <b>' + kzTxt(k, BB.kennzahl({ formel: x.formel }, iIst, basis, 'ist').v) + '</b> · Plan <b>' + kzTxt(k, BB.kennzahl({ formel: x.formel }, iIst, basis, 'plan').v) + '</b></div>'; }
    else if (x.formel) vorschau = '<div class="hint wn" style="margin-top:8px">' + esc(pr.fehler) + '</div>';
    const feld = (lab, html) => '<label class="small" style="display:block;margin:10px 0 4px">' + lab + '</label>' + html;
    const inp = (idn, v, w, extra) => '<input class="eingabe' + (extra || '') + '" id="' + idn + '" value="' + esc(v == null ? '' : String(v)) + '" style="width:' + w + '"' + dis + '>';
    const hilfe = '<details class="fdet"><summary>Namen für Formeln</summary><table class="t"><tbody>' +
      B.liste.map((t) => '<tr><td class="l"><code>' + esc(t.key) + '</code></td><td class="l" style="white-space:normal">' + esc(t.name) + ' (' + einh(t.einheit) + (t.dim ? ', je ' + esc(B.dimensionen[t.dim].name) : '') + ')</td></tr>').join('') +
      BWAZ().zeilen.filter((z) => z.art !== 'q').map((z) => '<tr><td class="l"><code>b_' + z.key + '</code></td><td class="l">BWA-Zeile ' + esc(z.name) + '</td></tr>').join('') +
      D.BWA.filter((b) => !BWAZ().idx[b[0]]).map((b) => '<tr><td class="l"><code>b_' + b[0] + '</code></td><td class="l">Standard-BWA: ' + esc(b[1]) + '</td></tr>').join('') +
      '<tr><td class="l"><code>k5100</code></td><td class="l">Konto (vierstellig)</td></tr><tr><td class="l"><code>MONATE</code>, <code>TAGE</code></td><td class="l">Monate bzw. Tage im Zeitraum (30,4 je Monat)</td></tr><tr><td class="l"><code>+ − * / ( )</code></td><td class="l">Rechenzeichen, Dezimalpunkt; <code>max(a; b)</code>, <code>min(a; b)</code></td></tr></tbody></table></details>';
    const verlauf = vl.length ? '<h2 style="font-size:13px;margin:18px 0 8px">Verlauf für diesen Mandanten</h2><table class="t"><thead><tr><th class="l">Zeitpunkt</th><th class="l">Wer</th><th class="l">Änderung</th></tr></thead><tbody>' +
      vl.slice().reverse().map((v) => '<tr><td class="l small">' + esc(v.am) + '</td><td class="l">' + esc(v.wer) + '</td><td class="l" style="white-space:normal">' + esc(v.aktion) + (v.def && v.def !== 'paket' ? ': <code>' + esc(v.def.formel) + '</code>' : '') + (v.alt ? '<div class="small">vorher <code>' + esc(v.alt) + '</code></div>' : '') + '<div class="small">Grund: ' + esc(v.grund) + '</div></td></tr>').join('') + '</tbody></table>' : '';
    drawer(kd ? esc(kd.name) : 'Kennzahl anlegen', (kd ? (kd.eigen === 'neu' ? 'Eigene Kennzahl dieses Mandanten' : kd.eigen ? 'Formel für diesen Mandanten angepasst · Paket: ' + esc(kd.paket.formel) : 'Formel aus dem Branchenpaket') : 'Eigene Branchenkennzahl für diesen Mandanten') + ' · ' + esc(md().name),
      (hinweis ? '<div class="hint wn" style="margin-bottom:8px">' + esc(hinweis) + '</div>' : '') +
      '<p class="small" style="line-height:1.55;margin:0">Die Formel gilt nur für diesen Mandanten; das Branchenpaket bleibt unverändert. Ist und Plan rechnen mit derselben Formel, der Plan der Grundlage ist das Soll. Jede Änderung steht mit Grund im Verlauf.</p>' +
      feld('Bezeichnung', inp('fe-name', x.name, '100%')) +
      feld('Formel', '<textarea class="eingabe" id="fe-formel" rows="3" style="width:100%;font-family:ui-monospace,monospace"' + dis + '>' + esc(x.formel) + '</textarea>') + vorschau +
      feld('Formel in Worten', inp('fe-worte', x.worte, '100%')) +
      '<div style="display:flex;gap:12px;flex-wrap:wrap"><div>' + feld('Einheit ({W} = Währung)', inp('fe-einh', x.einheit, '110px')) + '</div><div>' + feld('Nachkommastellen', '<select class="sel" id="fe-dez"' + dis + '>' + [0, 1, 2].map((n) => '<option value="' + n + '"' + (+x.dez === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>') + '</div>' +
      '<div>' + feld('Zielrichtung', '<select class="sel" id="fe-dir"' + dis + '><option value="1"' + (+x.dir > 0 ? ' selected' : '') + '>höher ist besser</option><option value="-1"' + (+x.dir < 0 ? ' selected' : '') + '>niedriger ist besser</option></select>') + '</div>' +
      '<div>' + feld('Zielbereich von – bis', inp('fe-zv', x.zv === '' ? '' : String(x.zv).replace('.', ','), '80px', ' zahl') + ' – ' + inp('fe-zb', x.zb === '' ? '' : String(x.zb).replace('.', ','), '80px', ' zahl')) + '</div></div>' +
      feld('Beschreibung', inp('fe-text', x.text, '100%')) +
      (darf ? feld('Grund der Änderung (Pflicht, steht im Verlauf)', '<input class="eingabe" id="fe-grund" style="width:100%" placeholder="z. B. Gutmenge ohne Nacharbeit zählen">') +
        '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn gh" ' + attr({ act: 'fprf', id: id || '' }) + '>Prüfen</button><button class="btn br" ' + attr({ act: 'fok', id: id || '' }) + '>Speichern</button>' +
        (kd && kd.eigen === 'angepasst' ? '<button class="btn gh" ' + attr({ act: 'fpaket', id }) + '>Formel des Pakets wiederherstellen</button>' : '') + (kd && kd.eigen === 'neu' ? '<button class="btn gh" ' + attr({ act: 'fweg', id }) + '>Kennzahl entfernen</button>' : '') + '</div>'
        : '<p class="small" style="margin-top:12px">Formeln ändern Administrator und Berater.</p>') + hilfe + verlauf);
  }
  const formelEntwurf = () => { const g = (i) => ((document.getElementById(i) || {}).value || '').trim(); return { name: g('fe-name'), formel: g('fe-formel'), worte: g('fe-worte'), einheit: g('fe-einh'), dez: +g('fe-dez') || 0, dir: +g('fe-dir') || 1, zv: g('fe-zv'), zb: g('fe-zb'), text: g('fe-text') }; };
  // Speichern: Fehlertext oder '' (gespeichert); aktion: 'speichern' | 'paket' | 'weg'
  function formelSpeichern(id, aktion) {
    if (!darfFormel()) return 'Formeln ändern Administrator und Berater.';
    const x = formelEntwurf(), grund = ((document.getElementById('fe-grund') || {}).value || '').trim(), kd = kzListe().find((k) => k.id === id), m = md();
    if (!grund) return 'Bitte den Grund der Änderung angeben; er steht im Verlauf.';
    const st = MST[m.id] = MST[m.id] || {}; st.formeln = st.formeln || {};
    const neuerEintrag = (kid, e) => { (st.formeln[kid] = st.formeln[kid] || []).push(Object.assign({ grund, wer: ich().name, am: jetzt() }, e)); mstSpeichern(); delete cache[m.id]; };
    if (aktion === 'paket') { if (!kd || kd.eigen !== 'angepasst') return ''; neuerEintrag(id, { def: 'paket', aktion: 'Formel des Pakets wiederhergestellt', alt: kd.formel }); protokoll(m.name + ': Kennzahl ' + kd.name + ' wieder mit der Formel des Pakets'); return ''; }
    if (aktion === 'weg') { if (!kd || kd.eigen !== 'neu') return ''; neuerEintrag(id, { def: null, aktion: 'Kennzahl entfernt', alt: kd.formel }); protokoll(m.name + ': eigene Kennzahl ' + kd.name + ' entfernt'); return ''; }
    if (!x.name) return 'Bitte eine Bezeichnung angeben.';
    const pr = formelPruefen(x.formel); if (pr.fehler) return pr.fehler;
    const zv = zahlAus(x.zv || 'x'), zb = zahlAus(x.zb || 'x'); if (zv == null || zb == null || zv > zb) return 'Bitte einen Zielbereich angeben (von höchstens bis).';
    const def = { name: x.name, formel: x.formel, worte: x.worte || x.formel, einheit: x.einheit ? ' ' + x.einheit : '', dez: [0, 1, 2].includes(x.dez) ? x.dez : 1, dir: x.dir < 0 ? -1 : 1, ziel: [zv, zb], text: x.text };
    if (kd && ['name', 'formel', 'worte', 'einheit', 'dez', 'dir', 'text'].every((k) => String(kd[k] == null ? '' : kd[k]) === String(def[k])) && kd.ziel && kd.ziel[0] === zv && kd.ziel[1] === zb) return 'Keine Änderung gegenüber der gültigen Formel.';
    const kid = id || 'f' + Date.now().toString(36);
    neuerEintrag(kid, { def, aktion: kd ? 'Formel geändert' : 'Kennzahl angelegt', alt: kd ? kd.formel : null });
    protokoll(m.name + ': Kennzahl ' + def.name + (kd ? ' geändert' : ' angelegt') + ' (' + grund + ')');
    return { id: kid };
  }

  // ---------- Teilplan Working Capital (Variante a, Vorgabe 06.12.2026) ----------
  // Laufzeiten je Monat (Tage) führen Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen; Kunden- und
  // Lieferantenzahlungen folgen aus Umsatz bzw. Einkauf und der Veränderung der Bestände. Dieselben Definitionen wie die Laufzeiten
  // der Frühwarnung: Bestand / Wert der letzten drei Monate × 91,25 Tage (A-03), brutto je Konto mit dessen Umsatzsteuersatz (kein Mischsatz).
  // Im Ergebnisplan sperrt der Teilplan keine Zeile. Liquidität (Plan und Prognose) und Bilanz nach dem letzten Ist folgen der Grundlage.
  const WC_TAGE = 91.25, WC_ARTEN = [['dso', 'Debitorenlaufzeit'], ['dio', 'Lagerdauer'], ['dpo', 'Kreditorenlaufzeit']];
  const lzTxt = (v) => (v == null || !isFinite(v) ? '–' : nf1.format(v).replace(/,0$/, ''));
  // Brutto aus [Konto, netto]-Paaren: je Konto netto × (1 + Satz); fehlt der Satz eines Kontos mit Wert, gibt es keinen Wert (NaN)
  function wcBrutto(paare, U) {
    const fehlt = [], teile = paare.filter(([, v]) => Math.abs(v || 0) >= 0.005).map(([nr, v]) => { const s = U[nr]; if (s == null) fehlt.push(nr); return { nr, netto: v, satz: s, brutto: s == null ? NaN : v * (1 + s / 100) }; });
    return { teile, fehlt, wert: fehlt.length ? NaN : sum(teile.map((t) => t.brutto)) };
  }
  // Ein Lauf über Monate (Plan oder Prognose). tage[i] = [Debitorenlaufzeit, Lagerdauer, Kreditorenlaufzeit]; w liefert je Monat
  // Umsatz brutto (ub), Materialaufwand netto (m) und brutto (mb) und Bestandsveränderungen (best); basis(i) die Bestände am Monatsende,
  // wo der Lauf sie nicht selbst liefert (Ist bzw. Hochrechnung). Werte centgenau wie in der Datenbank (plan_working_capital).
  function wcLauf(monate, tage, w, basis) {
    const out = {}, lz = (v) => (v == null || v === '' || !isFinite(v) ? NaN : +v);
    let vor = null;
    monate.forEach((i) => {
      const t = tage[i] || [], x = { i, dso: t[0], dio: t[1], dpo: t[2] }, r3 = (f) => [f(i - 2), f(i - 1), f(i)].map(cent);
      const ausLauf = (k) => !!(vor && vor.i === i - 1 && isFinite(vor[k]));
      x.vorLauf = { ford: ausLauf('ford'), vorr: ausLauf('vorr'), vll: ausLauf('vll') }; x.vor = {};
      ['ford', 'vorr', 'vll'].forEach((k) => { x.vor[k] = x.vorLauf[k] ? vor[k] : cent(basis(i - 1)[k]); });
      x.ubM = r3(w.ub); x.mM = r3(w.m); x.mbM = r3(w.mb);
      x.ub = x.ubM[2]; x.m = x.mM[2]; x.mb = x.mbM[2]; x.best = cent(w.best(i));
      x.ub3 = cent(sum(x.ubM)); x.m3 = cent(sum(x.mM)); x.mb3 = cent(sum(x.mbM));
      x.ford = cent(x.ub3 * lz(x.dso) / WC_TAGE); x.vorr = cent(x.m3 * lz(x.dio) / WC_TAGE); x.vll = cent(x.mb3 * lz(x.dpo) / WC_TAGE);
      x.q = x.m3 ? x.mb3 / x.m3 : 1;                                               // brutto/netto des Materialaufwands der drei Monate
      x.einkauf = cent(x.m + x.vorr - x.vor.vorr - x.best);
      x.aufbauB = cent((x.einkauf - x.m) * x.q);                                    // Veränderung der Vorräte (Einkauf − Verbrauch), brutto
      x.einkaufB = cent(x.mb + x.aufbauB);
      x.kunden = cent(x.ub + x.vor.ford - x.ford);
      x.lief = cent(x.einkaufB + x.vor.vll - x.vll);
      x.wc = cent(x.ford + x.vorr - x.vll);
      out[i] = x; vor = x;
    });
    return out;
  }
  // Umsatzsteuersätze der Erlös- und Materialkonten eines Mandanten (Stammdaten, sonst Kontenrahmen, sonst fehlt)
  const wcUst = (m) => { const U = {}; Object.values(roh(m).konten).forEach((k) => { if (k.zeile === 'ums' || k.zeile === 'mat') U[k.nr] = ustSatz(k.nr, m).satz; }); return U; };
  // Laufzeiten eines Plans je Monatsindex (nur Monate mit mindestens einer Angabe)
  function wcTage(p) {
    const T = {}, i0 = pI0(p.jahr); if (!p.wc) return T;
    for (let j = 0; j < 12; j++) { const t = WC_ARTEN.map(([k]) => (p.wc[k][j] == null ? null : +p.wc[k][j])); if (t.some((v) => v != null)) T[i0 + j] = t; }
    return T;
  }
  // Werte je Konto und Monat: im Planjahr aus dem Plan, davor Ist bzw. Prognose (Hochrechnung)
  const wcIstFc = (k, j) => (k.ist[j] != null ? k.ist[j] : k.fc[j]) || 0;
  function wcZugriff(konten, wert, U) {
    const ks = {}; ['ums', 'mat', 'best'].forEach((z) => { ks[z] = Object.values(konten).filter((k) => k.zeile === z); });
    return { ub: (j) => wcBrutto(ks.ums.map((k) => [k.nr, wert(k, j)]), U).wert, m: (j) => sum(ks.mat.map((k) => wert(k, j))), mb: (j) => wcBrutto(ks.mat.map((k) => [k.nr, wert(k, j)]), U).wert, best: (j) => sum(ks.best.map((k) => wert(k, j))) };
  }
  // Für data.js: Prognose nach dem letzten Ist (ein Lauf über alle Grundlagen) und Plan je Grundlage (Anfangsbestand aus Ist bzw. Prognose)
  function wcRechnen(T, U, ctx) {
    const { konten, iEnde: ie, basis } = ctx, monate = Object.keys(T).map(Number).sort((a, b) => a - b);
    const fc = wcLauf(monate.filter((i) => i > ie), T, wcZugriff(konten, wcIstFc, U), basis);
    const welt = (j) => { const x = j > ie ? fc[j] : null, b = basis(j), w = (k) => (x && isFinite(x[k]) ? x[k] : b[k]); return { ford: w('ford'), vorr: w('vorr'), vll: w('vll') }; };
    const plan = {};
    [...new Set(monate.map((i) => M[i].y))].forEach((y) => { const i0 = pI0(y); Object.assign(plan, wcLauf(monate.filter((i) => M[i].y === y), T, wcZugriff(konten, (k, j) => (j >= i0 ? k.plan[j] || 0 : wcIstFc(k, j)), U), welt)); });
    return { fc, plan, tage: T, U };
  }
  // Lauf eines beliebigen Plans für den Reiter Working Capital; die Grundlage zeigt genau die Werte aus Liquidität und Bilanz
  const WCC = new WeakMap();
  function wcFuerPlan(p) {
    const d = data(), c = WCC.get(d) || {}; WCC.set(d, c);
    if (c[p.id]) return c[p.id];
    const i0 = pI0(p.jahr), T = wcTage(p);
    if (p.grund && d.wc && Object.keys(T).every((i) => d.wc.plan[i])) { const out = {}; Object.keys(T).forEach((i) => { out[i] = d.wc.plan[i]; }); return (c[p.id] = out); }
    const w = wcZugriff(d.konten, (k, j) => (j >= i0 ? pKt(p, k.nr, j - i0) : wcIstFc(k, j)), wcUst(S.mandant));
    return (c[p.id] = wcLauf(Object.keys(T).map(Number).sort((a, b) => a - b), T, w, (j) => d.bilanz[j]));
  }
  // Startwerte: je Monat die Laufzeit laut Ist; Monate nach dem letzten Ist übernehmen die Laufzeit des letzten Ist-Monats. Eine Nachkommastelle.
  function wcStart(m, y) {
    const r = roh(m), U = wcUst(m), w = wcZugriff(r.konten, wcIstFc, U), i0 = pI0(y), out = { dso: [], dio: [], dpo: [] };
    const s3 = (f, i) => cent(f(i)) + cent(f(i - 1)) + cent(f(i - 2)), q = (a, n) => (n && isFinite(n) ? Math.round(a / n * WC_TAGE * 10) / 10 : null);
    for (let j = 0; j < 12; j++) { const i = Math.min(i0 + j, iIst), b = r.bilanz[i]; out.dso.push(q(b.ford, s3(w.ub, i))); out.dio.push(q(b.vorr, s3(w.m, i))); out.dpo.push(q(b.vll, s3(w.mb, i))); }
    return out;
  }
  // Teilplan eines Plans ohne Working Capital: aus der Grundlage (Kalendermonat), sonst Startwerte
  function wcFortschreiben(m, p, g) {
    if (g && g.wc && g !== p) { p.wc = { dso: g.wc.dso.slice(), dio: g.wc.dio.slice(), dpo: g.wc.dpo.slice(), quelle: 'aus „' + g.titel + '“ (' + g.jahr + ') je Kalendermonat übernommen' }; return; }
    p.wc = Object.assign(wcStart(m, p.jahr), { quelle: (p.quelle.art === 'muster' ? 'Musterdaten: ' : '') + 'Laufzeit je Monat laut Ist, nach dem letzten Ist-Monat (' + M[iIst].kurz + ') dessen Laufzeit' });
  }

  // ---------- Oberfläche der Teilpläne Investitionen und Finanzierung ----------
  const ANL_NAMEN = { '0135': 'EDV-Software', '0440': 'Maschinen', '0690': 'Sonstige Betriebs- und Geschäftsausstattung' };
  const anlKonten = (p) => { const k = {}; Object.values(PKB().ka).forEach((v) => { if (+v[1] < 1000) k[v[1]] = ANL_NAMEN[v[1]] || v[0]; }); ['0440', '0690', '0135'].forEach((x) => { if (!k[x]) k[x] = ANL_NAMEN[x]; }); p.inv.items.forEach((it) => { if (!k[it.konto]) k[it.konto] = ANL_NAMEN[it.konto] || 'Anlagekonto'; }); return k; };
  const teilTip = (p, k) => { const me = p.meta[k]; return me ? me.wer + ', ' + me.am + ': vorher ' + me.von : ''; };
  function teilZellen(p, a, w, label, mk) {
    const mo = M.slice(pI0(p.jahr), pI0(p.jahr) + 12), ed = planDarf(p);
    return w.map((v, j) => { const k = mk + ':' + j, man = !!p.meta[k]; return '<td><input class="cell' + (man ? ' man' : '') + '" ' + attr(Object.assign({}, a, { j })) + ' value="' + z0(v) + '" aria-label="' + esc(label + ' ' + mo[j].kurz) + '"' + (man ? ' title="' + esc(teilTip(p, k)) + '"' : '') + (ed ? '' : ' readonly') + '></td>'; }).join('');
  }
  const teilHkZellen = (p, e, id, w, stand) => w.map((v, j) => '<td class="click" ' + attr({ act: 'phk', e, id, j }) + ' title="Herkunft anzeigen">' + z0(v) + '</td>').join('') + '<td class="click" ' + attr({ act: 'phk', e, id, j: 'jahr' }) + ' title="Herkunft anzeigen"><b>' + z0(stand ? w[11] : sum(w)) + '</b></td>';
  const teilKopf = (p, erste) => '<thead><tr><th class="l">' + (erste || 'Position') + '</th>' + M.slice(pI0(p.jahr), pI0(p.jahr) + 12).map((m) => '<th>' + m.kurz + '</th>').join('') + '<th>Jahr</th></tr></thead>';
  function teilInvGrid(p) {
    const ed = planDarf(p), kt = anlKonten(p), mo = M.slice(pI0(p.jahr), pI0(p.jahr) + 12), dis = ed ? '' : ' disabled';
    const fld = (it, f, v, w, lab) => '<input class="eingabe' + (p.meta['inv:' + it.id + ':' + f] ? ' man' : '') + '" ' + attr({ ti: it.id, f }) + ' value="' + esc(v) + '" style="width:' + w + 'px" aria-label="' + lab + '"' + (p.meta['inv:' + it.id + ':' + f] ? ' title="' + esc(teilTip(p, 'inv:' + it.id + ':' + f)) + '"' : '') + dis + '>';
    let h = '<tr class="h"><td class="l" colspan="14"><b>Zugänge</b> <span class="small">· netto je Monat · Anlagekonto, Nutzungsdauer und KOST (Investitionsbudget)</span></td></tr>';
    p.inv.items.forEach((it) => {
      h += '<tr class="tpos"><td class="l"><input class="eingabe tname' + (p.meta['inv:' + it.id + ':bez'] ? ' man' : '') + '" ' + attr({ ti: it.id, f: 'bez' }) + ' value="' + esc(it.bez) + '" aria-label="Bezeichnung"' + dis + '>' +
        '<div class="tattr"><select class="sel eingabe" ' + attr({ ti: it.id, f: 'konto' }) + ' aria-label="Anlagekonto"' + dis + '>' + Object.entries(kt).map(([k, n]) => '<option value="' + k + '"' + (k === it.konto ? ' selected' : '') + '>' + k + ' ' + esc(n) + '</option>').join('') + '</select>' +
        fld(it, 'nd', nf1.format(+it.nd).replace(',0', ''), 44, 'Nutzungsdauer in Jahren') + '<span class="small">Jahre</span>' + fld(it, 'k1', it.k1 || '', 56, 'KOST1') + fld(it, 'k2', it.k2 || '', 56, 'KOST2') +
        (ed ? '<button class="mini" ' + attr({ act: 'tiweg', id: it.id }) + ' title="Zugang entfernen" aria-label="Zugang entfernen">×</button>' : '') + '</div></td>' +
        teilZellen(p, { ti: it.id, f: 'w' }, it.w, it.bez, 'inv:' + it.id) + '<td class="click" ' + attr({ act: 'phk', e: 'tiz', id: it.id, j: 'jahr' }) + ' title="Herkunft anzeigen"><b>' + z0(sum(it.w)) + '</b></td></tr>';
    });
    if (ed) h += '<tr class="pkost"><td class="l" colspan="14"><span class="pkost-neu"><span class="small">Zugang hinzufügen:</span><input class="eingabe" id="ti-bez" placeholder="Bezeichnung" style="width:200px">' +
      '<select class="sel eingabe" id="ti-konto" aria-label="Anlagekonto">' + Object.entries(kt).map(([k, n]) => '<option value="' + k + '">' + k + ' ' + esc(n) + '</option>').join('') + '</select>' +
      '<input class="eingabe" id="ti-nd" value="10" style="width:44px" aria-label="Nutzungsdauer"><span class="small">Jahre</span><input class="eingabe" id="ti-k1" list="pk-kst" placeholder="KOST1" style="width:64px"><input class="eingabe" id="ti-k2" list="pk-proj" placeholder="KOST2" style="width:64px">' +
      '<select class="sel eingabe" id="ti-mon" aria-label="Zugangsmonat">' + mo.map((m, j) => '<option value="' + j + '">' + m.kurz + '</option>').join('') + '</select><input class="eingabe" id="ti-betrag" placeholder="Betrag netto" style="width:110px">' +
      '<button class="mini" data-act="tineu">hinzufügen</button></span>' + kostForm('', true).replace(/^[\s\S]*?(<datalist)/, '$1') + '</td></tr>';
    h += '<tr class="s"><td class="l">Auszahlungen Investitionen <span class="small">→ Liquidität</span></td>' + teilHkZellen(p, 'ts', 'invsum', teilArr(p, 'ts', 'invsum')) + '</tr>';
    h += '<tr class="h"><td class="l" colspan="14"><b>Abschreibung</b> <span class="small">· linear, monatsgenau ab Zugang</span></td></tr>';
    AFA_KONTEN.forEach((k) => { h += '<tr><td class="l">Bestand laut Anlagenspiegel · ' + k + '</td>' + teilZellen(p, { tb: 'afa' + k }, p.inv.bestand[k] || nullen(), 'Abschreibung Bestand ' + k, 'tb:afa' + k) + '<td class="click" ' + attr({ act: 'phk', e: 'tb', id: 'afa' + k, j: 'jahr' }) + ' title="Herkunft anzeigen">' + z0(sum(p.inv.bestand[k] || nullen())) + '</td></tr>'; });
    AFA_KONTEN.forEach((k) => { const w = (p.z[zk(k)] || {}).w || nullen(); h += '<tr class="s"><td class="l">Abschreibung ' + k + ' ' + esc((data().konten[k] || {}).name || '') + ' <span class="small">→ Ergebnisplan</span></td>' + teilHkZellen(p, 'r', zk(k), w) + '</tr>'; });
    h += '<tr class="h"><td class="l" colspan="14"><b>Abgänge</b></td></tr><tr><td class="l">Verkaufserlöse aus Anlagenabgängen <span class="small">→ Liquidität</span></td>' + teilZellen(p, { tb: 'verkauf' }, p.inv.verkauf, 'Verkaufserlöse', 'tb:verkauf') + '<td class="click" ' + attr({ act: 'phk', e: 'tb', id: 'verkauf', j: 'jahr' }) + ' title="Herkunft anzeigen">' + z0(sum(p.inv.verkauf)) + '</td></tr>';
    return '<div class="tbox"><table class="t ptab tplan">' + teilKopf(p) + '<tbody>' + h + '</tbody></table></div>';
  }
  function teilFinGrid(p) {
    const ed = planDarf(p), dis = ed ? '' : ' disabled', y = p.jahr;
    const monOpt = (cur, leer) => '<option value=""' + (!cur ? ' selected' : '') + '>' + leer + '</option>' + Array.from({ length: 36 }, (_, n) => ym(y + Math.floor(n / 12), n % 12)).concat(cur && cur < ym(y, 0) ? [cur] : []).map((k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + ymText(k) + '</option>').join('');
    const fld = (d, f, v, w, lab) => { const k = 'fin:' + d.id + ':' + f; return '<input class="eingabe' + (p.meta[k] ? ' man' : '') + '" ' + attr({ tf: d.id, f }) + ' value="' + esc(v) + '" style="width:' + w + 'px" aria-label="' + lab + '"' + (p.meta[k] ? ' title="' + esc(teilTip(p, k)) + '"' : '') + dis + '>'; };
    const sel = (d, f, opts, lab) => '<select class="sel eingabe' + (p.meta['fin:' + d.id + ':' + f] ? ' man' : '') + '" ' + attr({ tf: d.id, f }) + ' aria-label="' + lab + '"' + dis + '>' + opts + '</select>';
    const zahl = (v) => (v ? nf2.format(+v).replace(/,00$/, '') : '0');
    const dl = '<div class="tbox"><table class="t tplan"><thead><tr><th class="l">Darlehen</th><th class="l">Art</th><th>Betrag</th><th class="l">Auszahlung</th><th>Zins %</th><th>Tilgung bzw. Rate je Monat</th><th class="l">Tilgung ab bzw. fällig</th><th>Zinsen ' + y + '</th><th>Tilgung ' + y + '</th><th>Restschuld 31.12.</th></tr></thead><tbody>' +
      p.fin.darlehen.map((d) => { const r = dPlan(d, y); return '<tr><td class="l">' + fld(d, 'bez', d.bez, 220, 'Bezeichnung') + '<div class="tattr">' + fld(d, 'bank', d.bank || '', 160, 'Bank') + (ed ? '<button class="mini" ' + attr({ act: 'tfweg', id: d.id }) + ' title="Darlehen entfernen" aria-label="Darlehen entfernen">×</button>' : '') + '</div></td>' +
        '<td class="l">' + sel(d, 'art', Object.entries(artText).map(([k, n]) => '<option value="' + k + '"' + (k === d.art ? ' selected' : '') + '>' + n + '</option>').join(''), 'Art') + '</td>' +
        '<td>' + fld(d, 'betrag', zahl(d.betrag), 110, d.aus ? 'Auszahlungsbetrag' : 'Restschuld am Jahresanfang') + '<div class="small">' + (d.aus ? 'Auszahlung' : 'Restschuld 01.01.') + '</div></td>' +
        '<td class="l">' + sel(d, 'aus', monOpt(d.aus, 'Bestand'), 'Auszahlung') + '</td><td>' + fld(d, 'zins', zahl(d.zins), 56, 'Zinssatz') + '</td>' +
        '<td>' + fld(d, d.art === 'annuitaet' ? 'rate' : 'tilgung', zahl(d.art === 'annuitaet' ? d.rate : d.tilgung), 90, d.art === 'annuitaet' ? 'Rate je Monat' : 'Tilgung je Monat') + '<div class="small">' + (d.art === 'annuitaet' ? 'Rate' : d.art === 'endfaellig' ? '–' : 'Tilgung') + '</div></td>' +
        '<td class="l">' + sel(d, 'tilgAb', monOpt(d.tilgAb, d.art === 'endfaellig' ? 'nicht im Zeitraum' : 'sofort'), 'Tilgung ab') + '</td>' +
        '<td class="click" ' + attr({ act: 'phk', e: 'tdz', id: d.id, j: 'jahr' }) + ' title="Herkunft anzeigen">' + z0(sum(r.zins)) + '</td><td class="click" ' + attr({ act: 'phk', e: 'tdt', id: d.id, j: 'jahr' }) + ' title="Herkunft anzeigen">' + z0(sum(r.tilg)) + '</td><td class="click" ' + attr({ act: 'phk', e: 'tdr', id: d.id, j: 'jahr' }) + ' title="Herkunft anzeigen"><b>' + z0(r.rest[11]) + '</b></td></tr>'; }).join('') +
      (ed ? '<tr class="pkost"><td class="l" colspan="10"><span class="pkost-neu"><span class="small">Darlehen hinzufügen:</span><input class="eingabe" id="tf-bez" placeholder="Bezeichnung" style="width:200px"><input class="eingabe" id="tf-bank" placeholder="Bank" style="width:150px">' +
        '<select class="sel eingabe" id="tf-art" aria-label="Art">' + Object.entries(artText).map(([k, n]) => '<option value="' + k + '">' + n + '</option>').join('') + '</select><input class="eingabe" id="tf-betrag" placeholder="Betrag" style="width:100px">' +
        '<select class="sel eingabe" id="tf-aus" aria-label="Auszahlung">' + monOpt('', 'Bestand') + '</select><input class="eingabe" id="tf-zins" placeholder="Zins %" style="width:64px"><input class="eingabe" id="tf-tilg" placeholder="Tilgung/Rate je Monat" style="width:150px"><button class="mini" data-act="tfneu">hinzufügen</button></span></td></tr>' : '') + '</tbody></table></div>';
    const zw = (p.z[zk(ZINS_KONTO)] || {}).w || nullen();
    const mw = '<div class="tbox" style="margin-top:12px"><table class="t ptab tplan">' + teilKopf(p, 'Monatswerte') + '<tbody>' +
      '<tr><td class="l">Sonstige Zinsen (Kontokorrent u. a.)</td>' + teilZellen(p, { tb: 'sonst' }, p.fin.sonst, 'Sonstige Zinsen', 'tb:sonst') + '<td class="click" ' + attr({ act: 'phk', e: 'tb', id: 'sonst', j: 'jahr' }) + ' title="Herkunft anzeigen">' + z0(sum(p.fin.sonst)) + '</td></tr>' +
      '<tr class="s"><td class="l">Zinsen ' + ZINS_KONTO + ' <span class="small">→ Ergebnisplan</span></td>' + teilHkZellen(p, 'r', zk(ZINS_KONTO), zw) + '</tr>' +
      '<tr class="s"><td class="l">Darlehensauszahlungen <span class="small">→ Liquidität</span></td>' + teilHkZellen(p, 'ts', 'aussum', teilArr(p, 'ts', 'aussum')) + '</tr>' +
      '<tr class="s"><td class="l">Tilgung <span class="small">→ Liquidität</span></td>' + teilHkZellen(p, 'ts', 'tilgsum', teilArr(p, 'ts', 'tilgsum')) + '</tr>' +
      '<tr class="s"><td class="l">Restschuld Monatsende <span class="small">→ Bilanz</span></td>' + teilHkZellen(p, 'ts', 'restsum', teilArr(p, 'ts', 'restsum'), true) + '</tr></tbody></table></div>';
    return dl + mw;
  }
  // ---------- Oberfläche Teilplan Working Capital ----------
  const WC_ZEILEN = { ub: 'Umsatz brutto', ford: 'Forderungen aus Lieferungen und Leistungen', kunden: 'Einzahlungen von Kunden', m: 'Materialaufwand netto', vorr: 'Vorräte', einkauf: 'Einkauf netto', mb: 'Materialaufwand brutto', vll: 'Verbindlichkeiten aus Lieferungen und Leistungen', lief: 'Auszahlungen an Lieferanten', wc: 'Working Capital' };
  const WC_STAND = ['ford', 'vorr', 'vll', 'wc'];                                     // Bestände: Jahreswert = Stand 31.12.
  // Laufzeit ändern; Ausgangswert und Änderung für Verlauf und bronzene Ecke festhalten
  function wcSetze(p, k, j, v) {
    const alt = p.wc[k][j]; if ((alt == null && v == null) || (alt != null && v != null && Math.round(alt * 10) === Math.round(v * 10))) return 0;
    const mk = 'wc:' + k + ':' + j; if (!p.meta[mk]) p.meta[mk] = { von: alt == null ? '–' : lzTxt(alt) + ' Tage', vonW: alt };
    Object.assign(p.meta[mk], { wer: ich().name, am: jetzt() }); p.wc[k][j] = v; return 1;
  }
  // Erlös- und Materialkonten mit Wert, aber ohne Umsatzsteuersatz (im Planjahr und in den zwei Monaten davor)
  function wcLuecken(p) {
    const d = data(), U = wcUst(S.mandant), i0 = pI0(p.jahr), out = { ums: [], mat: [] };
    Object.values(d.konten).forEach((k) => { if ((k.zeile !== 'ums' && k.zeile !== 'mat') || U[k.nr] != null) return; for (let i = i0 - 2; i < i0 + 12; i++) { if (Math.abs(i >= i0 ? pKt(p, k.nr, i - i0) : wcIstFc(k, i)) >= 0.005) { out[k.zeile].push(k.nr); break; } } });
    return out;
  }
  function wcGrid(p) {
    const ed = planDarf(p), i0 = pI0(p.jahr), mo = M.slice(i0, i0 + 12), R = wcFuerPlan(p), x = (j) => R[i0 + j] || null, dis = ed ? '' : ' readonly';
    const ein = (k, name) => { const sel = S.pz === 'w:' + k; return '<tr' + (sel ? ' class="psel"' : '') + '><td class="l"><button class="pname" ' + attr({ act: 'pzeile', k: 'w:' + k }) + ' aria-pressed="' + sel + '" title="Zeile als Ganzes anpassen">' + name + '</button></td>' +
      mo.map((m, j) => { const mk = 'wc:' + k + ':' + j, man = !!p.meta[mk], v = p.wc[k][j]; return '<td><input class="cell' + (man ? ' man' : '') + '" ' + attr({ tw: k, j }) + ' value="' + (v == null ? '' : lzTxt(v)) + '" inputmode="decimal" aria-label="' + esc(name + ' ' + m.kurz + ' in Tagen') + '"' + (man ? ' title="' + esc(teilTip(p, mk)) + '"' : ed ? ' title="Tage eingeben"' : '') + dis + '></td>'; }).join('') + '<td class="small">Tage</td></tr>'; };
    const ber = (k, name, ziel, fett) => {
      const w = mo.map((_, j) => (x(j) ? x(j)[k] : NaN)), jahr = WC_STAND.includes(k) ? w[11] : sum(w), z = (v) => (isFinite(v) ? z0(v) : '–');
      return '<tr' + (fett ? ' class="s"' : '') + '><td class="l">' + name + (ziel ? ' <span class="small">→ ' + ziel + '</span>' : '') + '</td>' + w.map((v, j) => '<td class="click" ' + attr({ act: 'phk', p: p.id, e: 'tw', id: k, j }) + ' title="Herkunft anzeigen">' + z(v) + '</td>').join('') +
        '<td class="click" ' + attr({ act: 'phk', p: p.id, e: 'tw', id: k, j: 'jahr' }) + ' title="Herkunft anzeigen"><b>' + z(jahr) + '</b></td></tr>';
    };
    const kopf = (t, s) => '<tr class="h"><td class="l" colspan="14"><b>' + t + '</b>' + (s ? ' <span class="small">· ' + s + '</span>' : '') + '</td></tr>';
    let h = kopf('Laufzeiten', 'Tage je Monat, wie in der Frühwarnung: Bestand / Wert der letzten drei Monate × 91,25') + WC_ARTEN.map(([k, n]) => ein(k, n)).join('');
    h += kopf('Forderungen und Kundeneinzahlungen') + ber('ub', 'Umsatz brutto <span class="small">aus dem Ergebnisplan</span>') + ber('ford', 'Forderungen aus LuL am Monatsende', 'Bilanz') + ber('kunden', 'Einzahlungen von Kunden', 'Liquidität', true);
    h += kopf('Vorräte und Einkauf') + ber('m', 'Materialaufwand netto <span class="small">aus dem Ergebnisplan</span>') + ber('vorr', 'Vorräte am Monatsende', 'Bilanz') + ber('einkauf', 'Einkauf netto');
    h += kopf('Verbindlichkeiten und Lieferantenzahlungen') + ber('mb', 'Materialaufwand brutto') + ber('vll', 'Verbindlichkeiten aus LuL am Monatsende', 'Bilanz') + ber('lief', 'Auszahlungen an Lieferanten', 'Liquidität', true);
    h += kopf('Gebundenes Kapital') + ber('wc', 'Working Capital am Monatsende <span class="small">Forderungen + Vorräte − Verbindlichkeiten</span>', '', true);
    const lu = wcLuecken(p), luTxt = [['ums', 'Erlöskonto', 'Forderungen und Einzahlungen von Kunden'], ['mat', 'Materialkonto', 'Verbindlichkeiten und Auszahlungen an Lieferanten']].filter(([z]) => lu[z].length)
      .map(([z, n, f]) => 'Umsatzsteuersatz fehlt für ' + n + ' ' + lu[z].join(', ') + ': ' + f + ' rechnet Delta nicht aus dem Teilplan.').join(' ');
    const info = '<p class="small" style="margin:0 0 10px;line-height:1.5">Der Teilplan führt Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen. Einzahlungen von Kunden und Auszahlungen an Lieferanten in der Liquiditätsplanung folgen daraus, im Plan und in der Prognose nach dem letzten Ist, die Bilanz ebenso. Im Ergebnisplan bleiben Umsatz und Material Eingaben. ' +
      (p.grund ? 'Plan „' + esc(p.titel) + '“ ist Grundlage ' + p.jahr + ' und wirkt auf Liquidität und Bilanz.' : 'Dieser Plan wirkt auf Liquidität und Bilanz, sobald er Grundlage ist.') + '</p>';
    return info + (luTxt ? '<div class="hint wn" style="margin-bottom:10px">' + esc(luTxt) + ' <a href="#/daten">In den Stammdaten festlegen</a>; bis dahin rechnen Liquidität und Bilanz ohne den Teilplan.</div>' : '') +
      '<div class="tbox"><table class="t ptab tplan">' + teilKopf(p) + '<tbody>' + h + '</tbody></table></div>';
  }
  // Verweise in der Herkunft: im Planjahr auf den Teilplan, sonst auf Bilanz, Prognose bzw. Konten
  function wcLink(q, art, i) {
    if (q.p && i >= q.i0 && i < q.i0 + 12) return attr({ act: 'phk', p: q.p.id, e: 'tw', id: art, j: i - q.i0 });
    if (WC_STAND.includes(art) && art !== 'wc') return attr({ act: 'bil', k: art, i });
    if (['ub', 'm', 'mb'].includes(art)) return attr({ act: 'wcb', z: art, i });
    return attr({ act: 'wcw', k: art, i });
  }
  const wcMon = (q, i) => M[i].lang + (q.p && i >= q.i0 ? '' : i <= iIst ? ' <span class="small">(Ist)</span>' : ' <span class="small">(Prognose)</span>');
  // Bestandteile einer Größe; Beträge ganzzahlig mit Rundungsrest in der letzten Zeile, Summe = angeklickter Wert
  function wcHkInhalt(x, id, q) {
    const i = x.i, L = (a, j) => wcLink(q, a, j);
    const vorL = (k) => (x.vorLauf[k] ? L(k, i - 1) : attr({ act: 'bil', k, i: i - 1 }));
    const fertig = (o, teile) => { const g = ganzMitRest(teile.map((t) => t[1]), x[id]); o.zeilen = teile.map((t, n) => ({ zellen: [t[0], eur(g[n])], act: t[2] || '' })); o.summe = x[id]; return o; };
    const lz = { ford: ['dso', 'Debitorenlaufzeit', 'Umsatz brutto', 'ub', x.ubM, x.ub3], vorr: ['dio', 'Lagerdauer', 'Materialaufwand netto', 'm', x.mM, x.m3], vll: ['dpo', 'Kreditorenlaufzeit', 'Materialaufwand brutto', 'mb', x.mbM, x.mb3] }[id];
    if (lz) {
      const [k, nm, bn, ba, werte, s3] = lz, t = x[k], g = ganzMitRest(werte.map((v) => v * (+t || 0) / WC_TAGE), x[id]);
      return { formel: '<b>' + WC_ZEILEN[id] + ' am Monatsende</b> = ' + bn + ' der letzten drei Monate × ' + nm + ' / 91,25 Tage = ' + eur(s3) + ' × ' + lzTxt(t) + ' / 91,25',
        kopf: ['Monat', bn, 'Anteil (× ' + lzTxt(t) + ' / 91,25)'], zeilen: [i - 2, i - 1, i].map((j, n) => ({ zellen: [wcMon(q, j), eur(werte[n]), eur(g[n])], act: L(ba, j) })), summe: x[id], summeLabel: '= ' + WC_ZEILEN[id],
        nach: '<p class="small" style="margin-top:8px">' + nm + ' ' + M[i].kurz + ': <b>' + lzTxt(t) + ' Tage</b> · ' + esc(q.lzQuelle ? q.lzQuelle(k, i) : '') + '</p>' };
    }
    if (id === 'kunden') return fertig({ formel: '<b>Einzahlungen von Kunden</b> = Umsatz brutto + Forderungen am Ende des Vormonats − Forderungen am Monatsende' },
      [['+ Umsatz brutto ' + M[i].kurz, x.ub, L('ub', i)], ['+ Forderungen ' + M[i - 1].kurz + (x.vorLauf.ford ? '' : i - 1 <= iIst ? ' (Ist)' : ' (Prognose)'), x.vor.ford, vorL('ford')], ['− Forderungen ' + M[i].kurz, -x.ford, L('ford', i)]]);
    if (id === 'einkauf') return fertig({ formel: '<b>Einkauf netto</b> = Materialaufwand + Vorräte am Monatsende − Vorräte am Ende des Vormonats' + (x.best ? ' − Bestandsveränderungen (fertige und unfertige Erzeugnisse, Ergebnisplan)' : '') },
      [['+ Materialaufwand netto ' + M[i].kurz, x.m, L('m', i)], ['+ Vorräte ' + M[i].kurz, x.vorr, L('vorr', i)], ['− Vorräte ' + M[i - 1].kurz + (x.vorLauf.vorr ? '' : i - 1 <= iIst ? ' (Ist)' : ' (Prognose)'), -x.vor.vorr, vorL('vorr')]].concat(x.best ? [['− Bestandsveränderungen laut Ergebnisplan', -x.best, '']] : []));
    if (id === 'lief') return fertig({ formel: '<b>Auszahlungen an Lieferanten</b> = Materialaufwand brutto + Veränderung der Vorräte brutto + Verbindlichkeiten am Ende des Vormonats − Verbindlichkeiten am Monatsende. Die Vorräte rechnet Delta mit dem Verhältnis brutto zu netto des Materialaufwands der drei Monate auf brutto (' + nf2.format(x.q) + ', aus den Sätzen je Konto).' },
      [['+ Materialaufwand brutto ' + M[i].kurz, x.mb, L('mb', i)], ['+ Veränderung der Vorräte brutto: (Einkauf − Materialaufwand) × ' + nf2.format(x.q), x.aufbauB, L('einkauf', i)], ['+ Verbindlichkeiten ' + M[i - 1].kurz + (x.vorLauf.vll ? '' : i - 1 <= iIst ? ' (Ist)' : ' (Prognose)'), x.vor.vll, vorL('vll')], ['− Verbindlichkeiten ' + M[i].kurz, -x.vll, L('vll', i)]]);
    return fertig({ formel: '<b>Working Capital</b> = Forderungen + Vorräte − Verbindlichkeiten aus Lieferungen und Leistungen' }, [['+ Forderungen', x.ford, L('ford', i)], ['+ Vorräte', x.vorr, L('vorr', i)], ['− Verbindlichkeiten', -x.vll, L('vll', i)]]);
  }
  // Warum ein Wert fehlt: Laufzeit nicht erfasst oder Umsatzsteuersatz eines Kontos fehlt
  function wcFehlt(x, id) {
    const nm = (k) => WC_ARTEN.find((a) => a[0] === k)[1], g = [];
    const lzk = { ford: ['dso'], kunden: ['dso'], vorr: ['dio'], einkauf: ['dio'], vll: ['dpo'], lief: ['dio', 'dpo'], wc: ['dso', 'dio', 'dpo'] }[id] || [];
    lzk.forEach((k) => { if (x[k] == null || !isFinite(x[k])) g.push(nm(k) + ' ' + M[x.i].kurz + ' ist nicht erfasst'); });
    if (['ford', 'kunden', 'wc', 'ub'].includes(id) && !isFinite(x.ub3)) g.push('für ein Erlöskonto fehlt der Umsatzsteuersatz');
    if (['vll', 'lief', 'wc', 'mb'].includes(id) && !isFinite(x.mb3)) g.push('für ein Materialkonto fehlt der Umsatzsteuersatz');
    return 'Nicht berechenbar: ' + (g.length ? g.join('; ') : 'ein Vorwert fehlt') + '. Liquidität und Bilanz rechnen diesen Monat ohne den Teilplan.';
  }
  function wcHkZeigen(x, id, q, titel, sub, quelle, nach) {
    if (!x) return hkDrawer(titel, sub, { leer: 'Für diesen Monat ist im Teilplan keine Laufzeit erfasst.', quelle });
    if (['ub', 'm', 'mb'].includes(id)) return wcKontoHk(x.i, id, q, titel, sub, quelle);
    const o = wcHkInhalt(x, id, q);
    if (!isFinite(x[id])) return hkDrawer(titel, sub, { formel: o.formel, leer: wcFehlt(x, id), quelle, nach });
    hkDrawer(titel, sub + ' · ' + eur(x[id]), Object.assign(o, { quelle, nach: (o.nach || '') + (nach || '') }));
  }
  // Umsatz bzw. Material eines Monats je Konto: im Planjahr aus dem Plan, sonst Ist bzw. Prognose
  function wcKontoHk(i, z, q, titel, sub, quelle) {
    const d = data(), U = wcUst(S.mandant), imPlan = !!(q.p && i >= q.i0), ks = Object.values(d.konten).filter((k) => k.zeile === (z === 'ub' ? 'ums' : 'mat')).sort((a, b) => a.nr.localeCompare(b.nr));
    const wert = (k) => (imPlan ? pKt(q.p, k.nr, i - q.i0) : wcIstFc(k, i)), kn = (nr) => (d.konten[nr] || {}).name || '';
    const lk = (nr) => (imPlan ? attr({ act: 'phk', p: q.p.id, e: 'k', id: nr, j: i - q.i0 }) : i <= iIst ? attr({ act: 'pkkto', nr, von: i, bis: i }) : '');
    const herk = imPlan ? 'laut Plan „' + esc(q.p.titel) + '“' : i <= iIst ? 'laut SuSa' : 'laut Prognose-BWA';
    if (z === 'm') {
      const kk = ks.filter((k) => Math.abs(wert(k)) >= 0.005), tot = cent(sum(kk.map(wert))), g = ganzMitRest(kk.map(wert), tot);
      return hkDrawer(titel, sub + ' · ' + eur(tot), { formel: '<b>Materialaufwand netto</b> = Summe der Materialkonten ' + herk, kopf: ['Konto', 'netto'], zeilen: kk.map((k, n) => ({ zellen: [k.nr + ' ' + esc(k.name), eur(g[n])], act: lk(k.nr) })), summe: tot, quelle });
    }
    const b = wcBrutto(ks.map((k) => [k.nr, wert(k)]), U), tot = cent(b.wert), g = isFinite(tot) ? ganzMitRest(b.teile.map((t) => t.brutto), tot) : [];
    hkDrawer(titel, sub + (isFinite(tot) ? ' · ' + eur(tot) : ''), { breit: true,
      formel: '<b>Brutto</b> = Summe je Konto: netto ' + herk + ' × (1 + Umsatzsteuersatz des Kontos). Der Satz kommt aus den Stammdaten des Mandanten, sonst aus dem Kontenrahmen; ein Mischsatz wird nicht angenommen.',
      kopf: ['Konto', 'netto', 'Satz', 'brutto'], zeilen: b.teile.map((t, n) => ({ zellen: [t.nr + ' ' + esc(kn(t.nr)), eur(t.netto), t.satz == null ? '<b class="neg">fehlt</b>' : ustTxt(t.satz), isFinite(t.brutto) ? eur(g[n]) : '–'], act: lk(t.nr) })),
      summe: isFinite(tot) ? tot : null, summeLabel: '= brutto',
      nach: b.fehlt.length ? '<p class="small"><b class="neg">Umsatzsteuersatz fehlt für Konto ' + b.fehlt.join(', ') + '.</b> Ohne Satz rechnet Delta den Bruttowert nicht. <a href="#/daten">In den Stammdaten festlegen</a>.</p>' : '', quelle });
  }
  // Herkunft im Reiter Working Capital eines Plans
  function wcPlanHk(p, id, jj) {
    const i0 = pI0(p.jahr), R = wcFuerPlan(p), ganz = jj === 'jahr';
    if (ganz && WC_STAND.includes(id)) return wcPlanHk(p, id, 11);
    const lzQuelle = (k, i) => { const me = p.meta['wc:' + k + ':' + (i - i0)]; return me ? 'geändert von ' + me.wer + ', ' + me.am + ' (vorher ' + me.von + ')' : p.wc.quelle; };
    const q = { p, i0, lzQuelle }, titel = WC_ZEILEN[id];
    const quelle = 'Plan „' + esc(p.titel) + '“ · Teilplan Working Capital · ' + esc(pStatusText(p)) + '. Umsatz und Material aus dem Ergebnisplan, vor ' + p.jahr + ' laut Ist bzw. Prognose; Anfangsbestand 31.12.' + (p.jahr - 1) + ' laut ' + (i0 - 1 <= iIst ? 'Bilanz (SuSa)' : 'Prognose-Bilanz') + '.';
    const nach = verlaufTabelle(p, 'tw', id);
    if (ganz) {
      const v = Array.from({ length: 12 }, (_, j) => (R[i0 + j] || {})[id]), tot = sum(v.map((x) => (x == null ? NaN : x)));
      const g = isFinite(tot) ? ganzMitRest(v, tot) : v;
      return hkDrawer(titel, 'Jahr ' + p.jahr + ' · Plan „' + esc(p.titel) + '“' + (isFinite(tot) ? ' · ' + eur(tot) : ''), { formel: '<b>Jahreswert</b> = Summe der zwölf Monate',
        zeilen: v.map((x, j) => ({ zellen: [M[i0 + j].lang, x != null && isFinite(x) ? eur(g[j]) : '–'], act: attr({ act: 'phk', p: p.id, e: 'tw', id, j }) })), summe: isFinite(tot) ? tot : null, summeLabel: 'Summe = angeklickter Wert', quelle, nach });
    }
    const j = +jj; wcHkZeigen(R[i0 + j], id, q, titel, M[i0 + j].lang + ' · Plan „' + esc(p.titel) + '“', quelle, nach);
  }
  // Herkunft in der Prognose nach dem letzten Ist (Liquidität und Bilanz): Laufzeiten aus der Grundlage des Jahres
  function wcWeltHk(k, i, extra) {
    const d = data(), x = d.wc && d.wc.fc[i], g = grundPlan(M[i].y);
    const lzQuelle = () => 'laut Teilplan Working Capital der Grundlage ' + M[i].y + (g ? ' „' + g.titel + '“' : '');
    const quelle = 'Prognose nach dem letzten Ist (' + M[iIst].kurz + '), Hauptszenario · Laufzeiten aus dem Teilplan Working Capital der Grundlage ' + M[i].y + (g ? ' „' + esc(g.titel) + '“' : '') + ' · Umsatz und Material laut Prognose-BWA · Anfangsbestand laut Bilanz ' + M[iIst].kurz + ' (SuSa).';
    const zu = g ? '<p class="small"><a href="#" ' + attr({ act: 'wczu', p: g.id }) + '>Zum Teilplan Working Capital „' + esc(g.titel) + '“</a></p>' : '';
    wcHkZeigen(x, k, { p: null, lzQuelle }, WC_ZEILEN[k], M[i].lang + ' · Prognose', quelle, zu + (extra || ''));
  }

  // Eingaben in den Teilplänen: Wert setzen, Ausgangswert und Verlauf festhalten, berechnete Zeilen neu bilden
  function teilAendern(p, key, mk, text, setzen, alt, neu, fmt) {
    if (String(alt) === String(neu)) return false;
    const f = fmt || ((x) => (typeof x === 'number' ? z0(x) : x || '–'));
    if (!p.meta[mk]) p.meta[mk] = { von: f(alt) }; Object.assign(p.meta[mk], { wer: ich().name, am: jetzt() });
    setzen(neu); pLogP(p, text + ': ' + f(alt) + ' → ' + f(neu), { keys: [key] });
    teilRechnen(p); planGeaendert(); return true;
  }

  // Teilpläne, die im Prototyp noch Musterwerte ohne Verbindung zu Ergebnisplan und Liquidität sind (Mengen, Working Capital, Investitionen, Finanzierung)
  const MAN = () => S.man[aktPlan().id] || (S.man[aktPlan().id] = {});
  const META = () => S.meta[aktPlan().id] || (S.meta[aktPlan().id] = {});
  const ZEILEN = {};
  const setzeZelle = (mk, nv, basis, name) => {
    const me = META();
    if (me[mk]) Object.assign(me[mk], { wer: ich().name, zeit: jetzt() });
    else me[mk] = { von: basis, wer: ich().name, zeit: jetzt(), name };
    MAN()[mk] = nv;
  };
  const pLog = (txt) => { pLogP(aktPlan(), txt); planGeaendert(); };
  const zellWert = (key, j) => { const mk = key + ':' + j; return MAN()[mk] != null ? MAN()[mk] : ZEILEN[key].werte[j]; };
  const PMON = () => M.slice(pI0(aktPlan().jahr), pI0(aktPlan().jahr) + 12);

  function kostForm(nr, inv) {
    const codes = (art) => BD().filter((b) => b.art === art).map((b) => '<option value="' + ziffern(b.code) + '">' + esc(b.code + ' ' + b.name) + '</option>').join('');
    const id = 'pk-' + (inv ? 'inv' : nr);
    return '<span class="pkost-neu"><span class="small">' + (inv ? 'Investitionsbudget hinzufügen:' : 'KOST-Zeile hinzufügen:') + '</span>' +
      (inv ? '<select class="sel eingabe" id="' + id + '-konto" aria-label="Konto">' + Object.entries(PKB().ka).filter(([, v]) => +v[1] < 1000).map(([, v]) => '<option value="' + v[1] + '">' + v[1] + ' ' + esc(v[0]) + '</option>').join('') + '</select>' : '') +
      '<input class="eingabe" id="' + id + '-k1" list="pk-kst" placeholder="KOST1" aria-label="KOST1" size="7"><input class="eingabe" id="' + id + '-k2" list="pk-proj" placeholder="KOST2" aria-label="KOST2" size="7">' +
      '<button class="mini" ' + attr({ act: 'pkostneu', konto: inv ? '' : nr, f: id }) + '>hinzufügen</button></span>' +
      '<datalist id="pk-kst">' + codes('kst') + '</datalist><datalist id="pk-proj">' + codes('proj') + '</datalist>';
  }
  function planGrid(p) {
    const i0 = pI0(p.jahr), mo = M.slice(i0, i0 + 12), ed = planDarf(p), op = S.planOpen;
    // gesperrt: aus einem Teilplan berechnet (Abschreibung, Zinsen, Investitionsbudgets) bzw. BWA-Zeile nur aus solchen Konten
    const zu = (e, id) => (e === 'r' ? !!(p.z[id] && p.z[id].ber) : e === 'k' ? gefuehrt(p, id) : e === 'z' ? pKonten(id).length > 0 && pKonten(id).every((k) => gefuehrt(p, k.nr)) : false);
    const zelle = (e, id, j, v, label) => {
      const man = pGeaendert(p, e, id, j), me = e === 'r' ? p.meta[id + ':' + j] : null, lock = zu(e, id);
      const tip = lock ? 'berechnet aus dem Teilplan · Abweichung über die Zeile „Anpassung“ mit Grund' : me ? me.wer + ', ' + me.am + ': ' + z0(me.von) + ' → ' + z0(v) : man ? 'enthält geänderte Werte, Details in den Zeilen darunter' : ed ? 'Wert eingeben' : '';
      return '<td><input class="cell' + (man ? ' man' : '') + '" ' + attr({ pc: e, id, j }) + ' value="' + z0(v) + '" aria-label="' + esc(label + ' ' + mo[j].kurz) + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + (ed && !lock ? '' : ' readonly') + '></td>';
    };
    const jahrZ = (e, id, v, fett) => '<td class="click" ' + attr({ act: 'phk', e, id, j: 'jahr' }) + ' title="Herkunft anzeigen">' + (fett ? '<b>' + z0(v) + '</b>' : z0(v)) + '</td>';
    const name = (e, id, label, offen, kinder, tiefe) => '<td class="l" style="padding-left:' + (8 + tiefe * 18 + (kinder ? 0 : 17)) + 'px">' + (kinder ? tog(offen, 'treetog" data-o="planOpen" data-p="' + esc(e + ':' + id)) : '') +
      '<button class="pname" ' + attr({ act: 'pzeile', k: e + ':' + id }) + ' aria-pressed="' + (S.pz === e + ':' + id) + '" title="Zeile als Ganzes anpassen">' + label + '</button></td>';
    let h = '';
    BWAZ().zeilen.forEach(({ key, name: bez, art, ebene }) => {
      if (art === 'q') {
        h += '<tr class="pq"><td class="l" style="padding-left:25px">' + esc(bez) + '</td>' + mo.map((_, j) => '<td class="click" ' + attr({ act: 'phk', e: 'q', id: key, j }) + ' title="Herkunft anzeigen">' + fq(pBwa(p, key, j)) + '</td>').join('') + '<td class="click" ' + attr({ act: 'phk', e: 'q', id: key, j: 'jahr' }) + ' title="Herkunft anzeigen"><b>' + fq(pBwaJahr(p, key)) + '</b></td></tr>';
        return;
      }
      if (art === 's') {
        h += '<tr class="s"><td class="l">' + esc(bez) + '</td>' + mo.map((_, j) => '<td class="click" ' + attr({ act: 'phk', e: 's', id: key, j }) + ' title="Herkunft anzeigen">' + z0(pBwa(p, key, j)) + '</td>').join('') + jahrZ('s', key, pJahr((j) => pBwa(p, key, j)), true) + '</tr>';
        return;
      }
      const ks = pKonten(key), o1 = !!op['z:' + key];
      h += '<tr class="' + (S.pz === 'z:' + key ? 'psel' : '') + (ebene ? ' punter' : '') + '">' + name('z', key, (ebene ? '' : '<b>') + esc(bez) + (ebene ? '' : '</b>'), o1, ks.length, ebene ? 0.8 : 0) + mo.map((_, j) => zelle('z', key, j, pBwa(p, key, j), bez)).join('') + jahrZ('z', key, pJahr((j) => pBwa(p, key, j)), true) + '</tr>';
      if (!o1) return;
      ks.forEach((k) => {
        const rows = pZeilenKonto(p, k.nr), nKost = rows.filter(([, z]) => z.k1 || z.k2).length, o2 = !!op['k:' + k.nr];
        h += '<tr class="pkonto' + (S.pz === 'k:' + k.nr ? ' psel' : '') + '">' + name('k', k.nr, k.nr + ' ' + esc(k.name) + (nKost ? ' <span class="small">· ' + nKost + ' KOST</span>' : ''), o2, 1, 1) + mo.map((_, j) => zelle('k', k.nr, j, pKt(p, k.nr, j), k.nr + ' ' + k.name)).join('') + jahrZ('k', k.nr, pJahr((j) => pKt(p, k.nr, j))) + '</tr>';
        if (!o2) return;
        // geführte Konten: berechnete Zeile und immer eine Zeile „Anpassung“ (wird beim ersten Eintrag angelegt)
        const zeilen = gefuehrt(p, k.nr) && !p.z[anpKey(k.nr)] ? rows.concat([[anpKey(k.nr), { konto: k.nr, k1: '', k2: '', anp: 1, w: nullen() }]]) : rows;
        zeilen.forEach(([kk, z]) => { h += '<tr class="pkost' + (z.anp ? ' panp' : '') + (S.pz === 'r:' + kk ? ' psel' : '') + '">' + name('r', kk, esc(zeilenText(z)), false, 0, 2) + mo.map((_, j) => zelle('r', kk, j, z.w[j], k.nr + ' ' + zeilenText(z))).join('') + jahrZ('r', kk, sum(z.w)) + '</tr>'; });
        const lg = leistGefuehrt(p, k.nr);
        if (ed && (!gefuehrt(p, k.nr) || lg)) h += '<tr class="pkost"><td class="l" colspan="14" style="padding-left:61px">' + kostForm(k.nr) + '</td></tr>';
        if (lg) h += '<tr class="pkost"><td class="l small" colspan="14" style="padding-left:61px">Summe aus dem Teilplan <a href="#" ' + attr({ act: 'set', k: 'teil', v: 'menge' }) + '>Leistung und Mengen</a>; KOST-Zeilen (Budgets) teilen sie auf, „ohne KOST“ ist der Rest. Abweichungen nur über „Anpassung“ mit Grund.</td></tr>';
        else if (gefuehrt(p, k.nr)) h += '<tr class="pkost"><td class="l small" colspan="14" style="padding-left:61px">Berechnet aus dem Teilplan <a href="#" ' + attr({ act: 'set', k: 'teil', v: PERS_KONTEN.includes(k.nr) ? 'pers' : k.nr === ZINS_KONTO ? 'fin' : 'invest' }) + '>' + (PERS_KONTEN.includes(k.nr) ? 'Personal' : k.nr === ZINS_KONTO ? 'Finanzierung' : 'Investitionen') + '</a>; Abweichungen nur über „Anpassung“ mit Grund.</td></tr>';
      });
    });
    // Investitionsbudgets: Zeilen auf Anlagekonten, nicht Teil der GuV
    const inv = Object.entries(p.z).filter(([, z]) => z.inv).sort(([a], [b]) => a.localeCompare(b));
    if (inv.length) {
      h += '<tr class="h"><td class="l" colspan="14"><b>Zugänge und Investitionsbudgets</b> <span class="small">· Anlagekonten, nicht Teil der GuV · aus dem Teilplan <a href="#" ' + attr({ act: 'set', k: 'teil', v: 'invest' }) + '>Investitionen</a></span></td></tr>';
      inv.forEach(([kk, z]) => { const lab = z.konto + ' · ' + zeilenText(z); h += '<tr class="pkost' + (S.pz === 'r:' + kk ? ' psel' : '') + '">' + name('r', kk, esc(lab), false, 0, 1) + mo.map((_, j) => zelle('r', kk, j, z.w[j], lab)).join('') + jahrZ('r', kk, sum(z.w)) + '</tr>'; });
    }
    return '<div class="tbox"><table class="t ptab"><thead><tr><th class="l">Position</th>' + mo.map((m) => '<th>' + m.kurz + '</th>').join('') + '<th>Jahr</th></tr></thead><tbody>' + h + '</tbody></table></div>';
  }
  function verlaufTabelle(p, e, id) {
    if (e === 's') return '';
    const keys = pKeys(p, e, id), l = p.verlauf.filter((v) => (v.keys || []).some((k) => keys.includes(k)));
    return '<h2 style="font-size:13px;margin:18px 0 8px">Verlauf</h2>' + (l.length ? '<table class="t"><thead><tr><th class="l">Zeitpunkt</th><th class="l">Wer</th><th class="l">Änderung</th></tr></thead><tbody>' +
      l.slice(0, 12).map((v) => '<tr><td class="l small">' + v.am + '</td><td class="l">' + esc(v.wer) + '</td><td class="l" style="white-space:normal">' + esc(v.text) + (v.grund ? '<div class="small">Grund: ' + esc(v.grund) + '</div>' : '') + '</td></tr>').join('') + '</tbody></table>'
      : '<p class="small">Seit dem Anlegen des Plans unverändert.</p>');
  }
  // Teilplan-Schlüssel hinter einer berechneten Zeile (für Verlauf und bronze Markierung)
  function teilKeysZeile(p, key) {
    const z = p.z[key]; if (!z || !z.ber) return [];
    if (z.ber === 'leist') return p.leist ? p.leist.leistungen.filter((l) => leistKontenL(l).includes(z.konto)).map((l) => 'leist:' + l.id).concat(['leist:preise']) : [];
    if (z.ber === 'pers') return p.pers ? p.pers.stellen.filter((s) => [PERS_SV, PERS_BG].includes(z.konto) ? (s.k1 || '') === z.k1 : s.konto === z.konto && (s.k1 || '') === z.k1).map((s) => 'pers:' + s.id).concat(['pers:tarif']) : [];
    if (!p.inv) return [];
    if (z.inv) return p.inv.items.filter((it) => it.konto === z.konto && (it.k1 || '') === z.k1 && (it.k2 || '') === z.k2).map((it) => 'inv:' + it.id);
    if (z.ber === 'inv') return ['tb:afa' + z.konto].concat(p.inv.items.filter((it) => afaKonto(it.konto) === z.konto).map((it) => 'inv:' + it.id));
    return ['tb:sonst'].concat(p.fin.darlehen.map((d) => 'fin:' + d.id));
  }
  const TEIL_E = ['tiz', 'tia', 'tdz', 'tdt', 'tda', 'tdr', 'tb', 'ts'];
  // Monatswerte der Teilplan-Größen: Zugang bzw. Abschreibung einer Anlage, Werte eines Darlehens, Eingabereihen, Summen
  function teilArr(p, e, id) {
    if (e === 'tiz' || e === 'tia') { const it = p.inv.items.find((x) => x.id === id); return it ? (e === 'tiz' ? it.w : iAfa(it)) : nullen(); }
    if (e[0] === 'd' || e.startsWith('td')) { const d = p.fin.darlehen.find((x) => x.id === id); if (!d) return nullen(); const r = dPlan(d, p.jahr); return { tdz: r.zins, tdt: r.tilg, tda: r.aus, tdr: r.rest }[e]; }
    if (e === 'tb') return id === 'sonst' ? p.fin.sonst : id === 'verkauf' ? p.inv.verkauf : p.inv.bestand[id.slice(3)] || nullen();
    const s = nullen(), add = (a) => a.forEach((v, j) => { s[j] = cent(s[j] + v); });
    if (id === 'invsum') p.inv.items.forEach((it) => add(it.w));
    else p.fin.darlehen.forEach((d) => add(dPlan(d, p.jahr)[{ aussum: 'aus', tilgsum: 'tilg', restsum: 'rest' }[id]]));
    return s;
  }
  const teilStand = (e, id) => e === 'tdr' || (e === 'ts' && id === 'restsum');          // Bestandsgrößen: Jahreswert = Stand 31.12.
  function darlehenTabelle(p, d) {
    const r = dPlan(d, p.jahr), i0 = pI0(p.jahr);
    return '<h2 style="font-size:13px;margin:18px 0 8px">Zins- und Tilgungsplan ' + p.jahr + '</h2><table class="t"><thead><tr><th class="l">Monat</th><th>Auszahlung</th><th>Zinsen</th><th>Tilgung</th><th>Restschuld</th></tr></thead><tbody>' +
      r.zins.map((z, j) => '<tr><td class="l">' + M[i0 + j].kurz + '</td><td>' + (r.aus[j] ? z0(r.aus[j]) : '–') + '</td><td>' + z0(z) + '</td><td>' + z0(r.tilg[j]) + '</td><td>' + z0(r.rest[j]) + '</td></tr>').join('') + '</tbody></table>';
  }
  const artText = { raten: 'Ratendarlehen', annuitaet: 'Annuitätendarlehen', endfaellig: 'endfälliges Darlehen' };
  function teilTeile(p, e, id, jj, ganz, j, i0) {
    const val = (a) => (ganz ? sum(a) : a[j]), lk = (ee, ii, x) => attr({ act: 'phk', p: p.id, e: ee, id: ii, j: x == null ? jj : x });
    const monate = (ee) => teilArr(p, ee, id).map((v, x) => ({ label: M[i0 + x].lang, v, act: lk(ee, id, x) }));
    if (e === 'tiz' || e === 'tia') {
      const it = p.inv.items.find((x) => x.id === id); if (!it) return null;
      const n = Math.max(1, Math.round((+it.nd || 1) * 12)), kost = [it.k1 ? 'KOST1 ' + it.k1 : '', it.k2 ? 'KOST2 ' + it.k2 : ''].filter(Boolean).join(' · ');
      const titel = esc(it.bez) + ' · ' + (e === 'tiz' ? 'Zugang' : 'Abschreibung');
      if (e === 'tiz') return { titel, formel: '<b>Zugang</b> laut Investitionsplan, netto · Anlagekonto ' + it.konto + (kost ? ' · ' + kost : '') + ' · Nutzungsdauer ' + nf1.format(+it.nd) + ' Jahre', teile: ganz ? monate('tiz') : [] };
      const teile = ganz ? monate('tia') : it.w.map((v, t) => ({ v, t })).filter((x) => x.v && x.t <= j && j - x.t < n).map((x) => ({ label: 'Zugang ' + M[i0 + x.t].kurz + ': ' + eur(x.v) + ' / ' + n + ' Monate', v: x.v / n, act: lk('tiz', id, x.t) }));
      return { titel, formel: '<b>Abschreibung</b> = jeder Zugang / (' + nf1.format(+it.nd) + ' Jahre × 12) je Monat, ab seinem Zugangsmonat, linear · auf Konto ' + afaKonto(it.konto), teile };
    }
    if (e.startsWith('td')) {
      const d = p.fin.darlehen.find((x) => x.id === id); if (!d) return null;
      const r = dPlan(d, p.jahr), was = { tdz: 'Zinsen', tdt: 'Tilgung', tda: 'Auszahlung', tdr: 'Restschuld' }[e];
      const f = e === 'tdz' ? '<b>Zinsen</b> = Restschuld nach Auszahlung × ' + nf2.format(+d.zins) + ' % / 12' + (!ganz ? ' = ' + eur(r.rest[j] + r.tilg[j]) + ' × ' + nf2.format(+d.zins) + ' % / 12' : '')
        : e === 'tdt' ? '<b>Tilgung</b> · ' + artText[d.art] + (d.art === 'annuitaet' ? ': Rate ' + eur(+d.rate) + ' − Zinsen' : d.art === 'endfaellig' ? ': fällig ' + ymText(d.tilgAb) : ': ' + eur(+d.tilgung) + ' je Monat') + (d.tilgAb && d.art !== 'endfaellig' ? ', ab ' + ymText(d.tilgAb) : '')
        : e === 'tda' ? '<b>Auszahlung</b> ' + (d.aus ? ymText(d.aus) + ' über ' + eur(+d.betrag) : 'keine im Planjahr (Bestand)')
        : '<b>Restschuld</b> = Restschuld am Jahresanfang + Auszahlungen − Tilgung';
      return { titel: esc(d.bez) + ' · ' + was, formel: f + ' · ' + esc(d.bank || ''), teile: ganz && e !== 'tdr' ? monate(e) : [], nach: darlehenTabelle(p, d) };
    }
    if (e === 'tb') {
      const name = id === 'sonst' ? 'Sonstige Zinsen (Kontokorrent u. a.)' : id === 'verkauf' ? 'Verkaufserlöse aus Anlagenabgängen' : 'Abschreibung Bestand · Konto ' + id.slice(3), me = !ganz && p.meta['tb:' + id + ':' + j];
      return { titel: esc(name), formel: ganz ? '<b>Jahreswert</b> = Summe der zwölf Monate' : me ? '<b>Eingabe im Teilplan</b>, zuletzt ' + esc(me.wer) + ', ' + me.am + ' · Ausgangswert ' + esc(String(me.von)) : '<b>Eingabe im Teilplan</b> wie beim Anlegen übernommen', teile: ganz ? monate('tb') : [] };
    }
    // Summen der Teilpläne
    if (id === 'invsum') return { titel: 'Auszahlungen Investitionen', formel: '<b>Auszahlungen</b> = Summe der Zugänge (netto) · fließen in die Liquiditätsplanung', teile: p.inv.items.map((it) => ({ label: esc(it.bez), v: val(it.w), act: lk('tiz', it.id) })) };
    const ee = { aussum: 'tda', tilgsum: 'tdt', restsum: 'tdr' }[id], nm = { aussum: 'Darlehensauszahlungen', tilgsum: 'Tilgung', restsum: 'Restschuld' }[id];
    return { titel: nm, formel: '<b>' + nm + '</b> = Summe der Darlehen' + (id === 'restsum' ? (ganz ? ' am 31.12.' : ' am Monatsende') : ' · fließt in die Liquiditätsplanung'), teile: p.fin.darlehen.map((d) => { const a = teilArr(p, ee, d.id); return { label: esc(d.bez), v: id === 'restsum' ? a[ganz ? 11 : j] : val(a), act: lk(ee, d.id) }; }) };
  }
  // Herkunft eines Planwerts: Summenzeile → BWA-Zeile → Konto → Planzeile (KOST) → Monat; berechnete Zeilen weiter bis Anlage bzw. Darlehen
  function planHk(e, id, jj, pid) {
    const p = PLAENE().find((x) => x.id === pid) || aktPlan(), i0 = pI0(p.jahr), ganz = jj === 'jahr', j = ganz ? 0 : +jj, zeit = ganz ? 'Jahr ' + p.jahr : M[i0 + j].lang;
    if (e === 'tw') return wcPlanHk(p, id, jj);
    const teil = TEIL_E.includes(e);
    const wert = (ee, ii) => { if (!TEIL_E.includes(ee)) return ganz ? pJahr((x) => pWert(p, ee, ii, x)) : pWert(p, ee, ii, j); const a = teilArr(p, ee, ii); return teilStand(ee, ii) ? a[ganz ? 11 : j] : ganz ? sum(a) : a[j]; };
    const quelle = 'Plan „' + esc(p.titel) + '“ in Delta · ' + esc(pStatusText(p)) + ' · angelegt ' + p.erstellt.am + ' von ' + esc(p.erstellt.wer) + ' (' + esc(p.quelle.text) + ')' + (p.grund ? ' · Grundlage ' + p.jahr + ' für Soll-Ist und Liquidität' : '') + (teil ? ' · Teilplan ' + (e.startsWith('td') || ['sonst', 'aussum', 'tilgsum', 'restsum'].includes(id) ? 'Finanzierung' : 'Investitionen') : '');
    let teile = [], formel = '', titel = '', nach = '';
    const lk = (ee, ii) => attr({ act: 'phk', p: p.id, e: ee, id: ii, j: jj });
    if (teil) {
      const t = teilTeile(p, e, id, jj, ganz, j, i0); if (!t) return;
      ({ titel, formel, teile } = t); nach = t.nach || '';
    } else if (e === 'q') {
      const z = bwaZ(id); if (!z) return;
      const v = (k) => (ganz ? pJahr((x) => pBwa(p, k, x)) : pBwa(p, k, j)), ek = (k) => (bwaTeile(k) ? 's' : 'z'), q = ganz ? pBwaJahr(p, id) : pBwa(p, id, j);
      return hkDrawer(esc(bwaName(id)), zeit + ' · Plan „' + esc(p.titel) + '“ · ' + fq(q), { formelUnten: true, formel: '<b>' + esc(bwaName(id)) + '</b> = ' + esc(bwaName(z.z)) + ' / ' + esc(bwaName(z.n)) + ' × 100' + (ganz ? '<br>Jahreswert aus den Jahressummen, nicht aus den Monatsquoten.' : '') + '<br>' + (z.dir < 0 ? 'Niedriger ist besser.' : 'Höher ist besser.'),
        vor: '<p class="sub">' + esc(bwaName(z.z)) + ' ' + eur(v(z.z)) + ' / ' + esc(bwaName(z.n)) + ' ' + eur(v(z.n)) + ' × 100 = <b>' + fq(q) + '</b></p>', kopf: ['Bestandteil', 'Wert'], fmt: (x) => x,
        zeilen: [{ zellen: ['Zähler: ' + esc(bwaName(z.z)), eur(v(z.z))], act: lk(ek(z.z), z.z) }, { zellen: ['Nenner: ' + esc(bwaName(z.n)), eur(v(z.n))], act: lk(ek(z.n), z.n) }], quelle });
    } else if (e === 's') {
      const tl = bwaTeile(id) || [];
      titel = esc(bwaName(id));
      formel = '<b>' + esc(bwaName(id)) + '</b> = ' + tl.map((t, n) => (t[0] === '-' ? '− ' : n ? '+ ' : '') + esc(bwaName(t.replace(/^[+-]/, '')))).join(' ');
      teile = tl.map((t) => { const k = t.replace(/^[+-]/, ''), s = t[0] === '-' ? -1 : 1, ee = bwaTeile(k) ? 's' : 'z'; return { label: (s < 0 ? '− ' : '') + esc(bwaName(k)), v: s * wert(ee, k), act: lk(ee, k) }; });
    } else if (e === 'z') {
      titel = esc(bwaName(id)); formel = '<b>' + esc(bwaName(id)) + '</b> = Summe ihrer Konten im Plan';
      teile = pKonten(id).map((k) => ({ label: k.nr + ' ' + esc(k.name), v: wert('k', k.nr), act: lk('k', k.nr) }));
    } else if (e === 'k') {
      titel = 'Konto ' + id + ' ' + esc((data().konten[id] || {}).name || '');
      formel = leistGefuehrt(p, id) ? '<b>Konto ' + id + '</b> = Summe aus dem Teilplan Leistung und Mengen + Anpassung; KOST-Zeilen (Budgets) teilen die Summe auf, „ohne KOST“ ist der Rest'
        : gefuehrt(p, id) ? '<b>Konto ' + id + '</b> = Wert aus dem Teilplan ' + (PERS_KONTEN.includes(id) ? 'Personal' : id === ZINS_KONTO ? 'Finanzierung' : 'Investitionen') + ' + Anpassung' : '<b>Konto ' + id + '</b> = Planwert ohne KOST + Planwerte je KOST1/KOST2';
      teile = pZeilenKonto(p, id).map(([kk, z]) => ({ label: esc(zeilenText(z)), v: wert('r', kk), act: lk('r', kk) }));
    } else {
      const z = p.z[id]; if (!z) return;
      titel = esc(z.konto + ' · ' + zeilenText(z));
      const val = (a) => (ganz ? sum(a) : a[j]);
      if (z.ber === 'leist') {
        const T = (leistWerte(p).kt[z.konto] || nullen()), kost = pZeilenKonto(p, z.konto).filter(([, x]) => (x.k1 || x.k2) && !x.anp);
        formel = '<b>' + esc(z.konto) + ' ohne KOST</b> = Summe laut Teilplan Leistung und Mengen − KOST-Zeilen (Budgets)';
        teile = [{ label: 'Summe laut Teilplan Leistung und Mengen', v: val(T), act: leistHkA(p, 'kt', z.konto, ganz ? 'jahr' : j) }].concat(kost.map(([kk, x]) => ({ label: '− ' + esc(zeilenText(x)), v: -val(x.w), act: lk('r', kk) })));
      } else if (z.ber === 'pers') {
        const R = persWerte(p), lg = [PERS_LOHN, PERS_GEHALT].includes(z.konto);
        if (lg) { formel = '<b>' + esc(z.konto + ' · ' + zeilenText(z)) + '</b> = Brutto der Stellen laut Personalplan'; teile = p.pers.stellen.filter((s) => s.konto === z.konto && (s.k1 || '') === z.k1).map((s) => ({ label: esc(s.bez) + (persVerdeckt(s) ? ' <span class="small">(einzeln nur mit Recht „Gehälter“)</span>' : ''), v: val(R.stellen[s.id].brutto), act: persVerdeckt(s) ? '' : persHkA(p, 'b', s.id, ganz ? 'jahr' : j) })); }
        else { const n = R.nkGr[z.k1] || { brutto: nullen(), sv: nullen(), bg: nullen() }; formel = '<b>' + esc(z.konto + ' · ' + zeilenText(z)) + '</b> = Brutto × Satz der Arbeitgeber-Nebenkosten ' + persSatzTxt(p.pers.saetze.nk) + (z.konto === PERS_BG ? ' × Anteil BG laut SuSa' : ' × (1 − Anteil BG laut SuSa)'); teile = [{ label: 'Arbeitgeber-Nebenkosten ' + (z.k1 ? 'KOST1 ' + esc(z.k1) : 'ohne KOST'), v: val(z.konto === PERS_BG ? n.bg : n.sv), act: persHkA(p, 'nk', z.konto === PERS_BG ? 'bg' : 'sv', ganz ? 'jahr' : j) }]; }
      } else if (z.ber && z.inv) { formel = '<b>' + esc(z.konto + ' · ' + zeilenText(z)) + '</b> = Zugänge laut Investitionsplan'; teile = p.inv.items.filter((it) => it.konto === z.konto && (it.k1 || '') === z.k1 && (it.k2 || '') === z.k2).map((it) => ({ label: esc(it.bez), v: val(it.w), act: lk('tiz', it.id) })); }
      else if (z.ber === 'inv') { formel = '<b>Abschreibung Konto ' + z.konto + '</b> = Bestand laut Anlagenspiegel + Abschreibung der Zugänge im Investitionsplan'; teile = [{ label: 'Bestand laut Anlagenspiegel', v: val(p.inv.bestand[z.konto] || nullen()), act: lk('tb', 'afa' + z.konto) }].concat(p.inv.items.filter((it) => afaKonto(it.konto) === z.konto).map((it) => ({ label: esc(it.bez), v: val(iAfa(it)), act: lk('tia', it.id) }))); }
      else if (z.ber === 'fin') { formel = '<b>Zinsen</b> = Zinsen der Darlehen (Restschuld × Zinssatz / 12) + sonstige Zinsen laut Finanzierungsplan'; teile = p.fin.darlehen.map((d) => ({ label: esc(d.bez), v: val(dPlan(d, p.jahr).zins), act: lk('tdz', d.id) })).concat([{ label: 'Sonstige Zinsen (Kontokorrent u. a.)', v: val(p.fin.sonst), act: lk('tb', 'sonst') }]); }
      else if (ganz) { formel = '<b>Jahreswert</b> = Summe der zwölf Monate'; teile = z.w.map((v, x) => ({ label: M[i0 + x].lang, v, act: attr({ act: 'phk', p: p.id, e: 'r', id, j: x }) })); }
      else { const me = p.meta[id + ':' + j]; formel = me ? '<b>' + (z.anp ? 'Anpassung' : 'Eingabe') + ' in Delta</b>, zuletzt ' + esc(me.wer) + ', ' + me.am + ' · Ausgangswert ' + eur(me.von) : '<b>Planwert</b> wie beim Anlegen des Plans übernommen'; }
      if (z.anp) formel += '<br>Abweichung vom Teilplan; jede Änderung steht mit Grund im Verlauf.';
      const b = budgetFuerKost(z.k1, z.k2);
      if (b && kaExakt(z.konto) && p.grund && p.jahr === BUDJAHR) formel += '<br>Budget = Plan: zählt zum Budget ' + esc(b.code + ' ' + b.name) + ', Kostenart ' + esc(KA()[kaExakt(z.konto)]) + '.';
    }
    const v0 = wert(e, id), vals = ganzMitRest(teile.map((t) => t.v), v0);
    hkDrawer(titel, zeit + (teilStand(e, id) ? ' (Stand Monatsende)' : '') + ' · Plan „' + esc(p.titel) + '“ · ' + eur(v0), { formel, zeilen: teile.map((t, n) => ({ zellen: [t.label, eur(vals[n])], act: t.act })), summe: teile.length ? v0 : null, summeLabel: 'Summe = angeklickter Wert', quelle, nach: nach + verlaufTabelle(p, e, id) });
  }


  // Neuer Plan: aus Hochrechnung bzw. Ist, als Kopie, aus der Excel-Vorlage (einmalig) oder leer
  function pnStand() {
    const p = aktPlan();
    return S.pneu || (S.pneu = { jahr: Math.max(...PLAENE().map((x) => x.jahr)) + (PLAENE().some((x) => x.jahr === BUDJAHR + 1) ? 0 : 1), szen: 'haupt', quelle: 'hr', kopie: p.id, ums: '0', kost: '0', titel: '', excel: null });
  }
  const pnBasisJahr = (y) => (y > M[iIst].y ? y - 1 : y);
  const pnHrText = (y) => { const by = pnBasisJahr(y), g = grundPlan(by); return by === y ? 'Ist Jan–' + M[iIst].kurz + ', danach Plan „' + (g ? g.titel : '–') + '“' : 'Hochrechnung ' + by + ': Ist Jan–' + M[iIst].kurz + ', danach Plan „' + (g ? g.titel : '–') + '“'; };
  function planNeuDrawer() {
    const f = pnStand(), y = +f.jahr, opt = (k, v, l) => '<option value="' + v + '"' + (String(f[k]) === String(v) ? ' selected' : '') + '>' + l + '</option>';
    const quellen = [['hr', 'Hochrechnung bzw. Ist', pnHrText(y)], ['kopie', 'Kopie eines Plans', 'Forecast oder Szenario aus einem bestehenden Plan'], ['excel', 'Excel-Vorlage, einmalig', 'Für den ersten Plan, wenn der Mandant schon in Excel plant'], ['leer', 'Leerer Plan', 'Alle Konten mit 0']];
    const ex = f.excel;
    const extra = f.quelle === 'hr' ? '<div class="pn-reihe"><label>Erlöse ändern um <input class="eingabe zahl" id="pn-ums" value="' + esc(f.ums) + '" size="5" aria-label="Veränderung Erlöse in Prozent"> %</label><label>Kosten ändern um <input class="eingabe zahl" id="pn-kost" value="' + esc(f.kost) + '" size="5" aria-label="Veränderung Kosten in Prozent"> %</label></div><p class="small">KOST-Zeilen (Budgets) übernimmt Delta aus dem Plan „' + esc(gTitel(pnBasisJahr(y))) + '“ mit der Veränderung der Kosten.</p>'
      : f.quelle === 'kopie' ? '<label class="pn-feld">Plan <select class="sel eingabe" data-pnf="kopie">' + PLAENE().map((p) => opt('kopie', p.id, esc(p.titel) + ' (' + p.jahr + ', ' + pStatusText(p) + ')')).join('') + '</select></label><p class="small">Die Monate werden 1:1 übernommen (Januar auf Januar), auch in ein anderes Jahr.</p>'
      : f.quelle === 'excel' ? '<div class="pn-reihe"><a href="vorlagen/Delta-Importvorlage-Planung-Personal.xlsx" download>Excel-Vorlage „Planung und Personal“</a><label class="btn gh" style="cursor:pointer">Datei auswählen<input type="file" accept=".xlsx" data-pnfile="1" style="display:none"></label></div>' +
        (ex ? '<div class="hint' + (ex.fehler.length ? ' wn' : '') + '" style="margin-top:8px"><b>' + esc(ex.datei) + '</b>: ' + ex.zeilen.length + ' Planzeilen' + (ex.anlagen.length ? ', ' + ex.anlagen.length + ' Zugänge' : '') + (ex.darlehen.length ? ', ' + ex.darlehen.length + ' Darlehen' : '') + ' erkannt' + (ex.jahr ? ', Jahr ' + ex.jahr : '') + (ex.fehler.length ? '<ul style="margin:6px 0 0 16px">' + ex.fehler.slice(0, 8).map((x) => '<li>' + esc(x) + '</li>').join('') + (ex.fehler.length > 8 ? '<li>… und ' + (ex.fehler.length - 8) + ' weitere</li>' : '') + '</ul>' : '') + '</div>' : '<p class="small">Blatt „Planung“: je Zeile ein Konto oder eine BWA-Zeile, optional KOST1 und KOST2, und zwölf Monatswerte. Delta addiert alle Zeilen eines Kontos. Danach wird nur noch in Delta geplant.</p>')
      : '';
    drawer('Neuer Plan', 'Delta ist führend: Der Plan entsteht hier und kann für DATEV oder Agenda exportiert werden',
      '<div class="pn-form"><label class="pn-feld">Titel <input class="eingabe" id="pn-titel" value="' + esc(f.titel) + '" placeholder="' + esc(pnTitel(f)) + '"></label>' +
      '<div class="pn-reihe"><label class="pn-feld">Jahr <select class="sel eingabe" data-pnf="jahr">' + PJAHRE.map((x) => opt('jahr', x, x)).join('') + '</select></label>' +
      '<label class="pn-feld">Szenario <select class="sel eingabe" data-pnf="szen">' + opt('szen', 'haupt', 'Hauptszenario') + opt('szen', 'opt', 'Optimistisch') + opt('szen', 'pess', 'Pessimistisch') + '</select></label></div>' +
      '<h2 style="font-size:13px;margin:16px 0 8px">Start</h2><div class="pn-quellen">' + quellen.map(([k, l, t]) => '<label class="pn-quelle' + (f.quelle === k ? ' on' : '') + '"><input type="radio" name="pnq" data-pnf="quelle" value="' + k + '"' + (f.quelle === k ? ' checked' : '') + '><b>' + l + '</b><span class="small">' + esc(t) + '</span></label>').join('') + '</div>' + extra +
      (f.szen === 'haupt' && !grundPlan(y) ? '<p class="small">Für ' + y + ' gibt es noch keinen Plan. Der neue Plan wird Grundlage für Soll-Ist und Liquidität ' + y + '.</p>' : f.szen === 'haupt' ? '<p class="small">Grundlage ' + y + ' bleibt „' + esc(gTitel(y)) + '“; umstellen lässt sich das in der Planliste.</p>' : '') +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px"><button class="btn br" data-act="pnanlegen"' + (f.quelle === 'excel' && (!ex || !(ex.zeilen.length || ex.anlagen.length || ex.darlehen.length)) ? ' disabled' : '') + '>Plan anlegen</button></div></div>');
  }
  const pnTitel = (f) => {
    const t = (f.quelle === 'excel' && f.excel && f.excel.titel) || (f.szen !== 'haupt' ? (f.szen === 'opt' ? 'Optimistisch ' : 'Pessimistisch ') + f.jahr : grundPlan(+f.jahr) ? 'Forecast ' + f.jahr : 'Budget ' + f.jahr);
    let n = 1, x = t; while (PLAENE().some((p) => p.titel === x)) x = t + ' (' + ++n + ')'; return x;
  };
  // Excel-Vorlage lesen: Spalten nach Kopfzeile; Konto (Ziffern) oder BWA-Zeile (Schlüssel oder Bezeichnung), KOST1, KOST2, Jan–Dez
  async function pnExcelLesen(file) {
    const f = pnStand(), ex = { datei: file.name, zeilen: [], fehler: [], jahr: null, titel: '', anlagen: [], darlehen: [] };
    let buf = null;
    try {
      buf = await file.arrayBuffer();
      const r = await xlsxZeilen(buf, /^planung$/i), z = r.zeilen;
      const kopfI = z.findIndex((row) => row.some((c) => /konto_oder_bwa/i.test(String(c || ''))));
      if (kopfI < 0) throw new Error('Kopfzeile mit „Konto_oder_BWA_Zeile“ nicht gefunden. Bitte die Vorlage „Planung und Personal“ verwenden.');
      const kopf = z[kopfI].map((c) => String(c || '').replace(/\*/g, '').trim().toLowerCase());
      const sp = (re) => kopf.findIndex((c) => re.test(c)), cKto = sp(/konto_oder_bwa/), cK1 = sp(/^kost1/), cK2 = sp(/^kost2/), cPlan = sp(/^plan$/), cJahr = sp(/^jahr$/);
      const mon = ['jan', 'feb', 'm(ä|ae|r)', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'].map((m) => sp(new RegExp('^' + m)));
      if (mon.some((c) => c < 0)) throw new Error('Nicht alle zwölf Monatsspalten gefunden.');
      const jahre = {}, bwaNamen = Object.fromEntries(D.BWA.filter((b) => b[2] === 'p').flatMap((b) => [[b[0], b[0]], [b[1].toLowerCase(), b[0]]]).concat(BWAZ().zeilen.filter((z) => z.art === 'p').flatMap((z) => [[z.key, z.key], [z.name.toLowerCase(), z.key]])));
      z.slice(kopfI + 1).forEach((row, n) => {
        const nr = kopfI + n + 2, roh2 = String(row[cKto] == null ? '' : row[cKto]).trim(); if (!roh2) return;
        const werte = mon.map((c) => { const v = row[c]; return typeof v === 'number' ? v : v == null || v === '' ? 0 : zahlAus(String(v)); });
        if (werte.some((v) => v == null || !isFinite(v))) { ex.fehler.push('Zeile ' + nr + ': Monatswert ist keine Zahl.'); return; }
        const k1 = cK1 >= 0 ? ziffern(row[cK1]) : '', k2 = cK2 >= 0 ? ziffern(row[cK2]) : '';
        let konto = '', zeile = '';
        if (/^\d{3,5}$/.test(roh2)) { konto = roh2.padStart(4, '0'); const k = data().konten[konto], ka = Object.values(PKB().ka).find((v) => v[1] === konto); if (!k && !ka) { ex.fehler.push('Zeile ' + nr + ': Konto ' + konto + ' ist im Kontenplan des Mandanten nicht vorhanden.'); return; } if (!k && +konto >= 1000) { ex.fehler.push('Zeile ' + nr + ': Konto ' + konto + ' gehört zu keiner BWA-Zeile.'); return; } }
        else { zeile = bwaNamen[roh2.toLowerCase()] || ''; if (!zeile) { ex.fehler.push('Zeile ' + nr + ': „' + roh2 + '“ ist weder Konto noch BWA-Zeile.'); return; } if (k1 || k2) { ex.fehler.push('Zeile ' + nr + ': KOST1/KOST2 nur zusammen mit einem Konto.'); return; } }
        if (cJahr >= 0 && row[cJahr]) jahre[+row[cJahr]] = 1;
        if (!ex.titel && cPlan >= 0 && row[cPlan]) ex.titel = String(row[cPlan]).trim();
        ex.zeilen.push({ konto, zeile, k1, k2, w: werte.map(cent) });
      });
      const js = Object.keys(jahre).map(Number);
      if (js.length > 1) ex.fehler.push('Die Datei enthält mehrere Jahre (' + js.join(', ') + '). Bitte je Plan ein Jahr.');
      if (js.length === 1) { ex.jahr = js[0]; if (PJAHRE.includes(js[0])) f.jahr = js[0]; else ex.fehler.push('Jahr ' + js[0] + ' liegt außerhalb der Planjahre ' + PJAHRE.join(', ') + '.'); }
      if (!ex.zeilen.length && !ex.fehler.length) ex.fehler.push('Keine Planzeilen gefunden.');
      if (ex.fehler.length) ex.zeilen = ex.fehler.some((x) => /mehrere Jahre|außerhalb/.test(x)) ? [] : ex.zeilen;
    } catch (err) { ex.fehler.push(err.message || String(err)); }
    if (buf && !ex.fehler.some((x) => /mehrere Jahre|außerhalb/.test(x))) await pnExcelTeile(buf, ex, +f.jahr);
    f.excel = ex; planNeuDrawer();
  }
  // Blätter „Investitionen“ und „Finanzierungen“ der Vorlage: Zugänge des Planjahres und Darlehen
  const xMonat = (v) => { if (typeof v === 'number' && v > 20000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); } const m = String(v || '').trim().match(/^(?:\d{1,2}\.)?(\d{1,2})\.(\d{4})$/); return m ? m[2] + '-' + m[1].padStart(2, '0') : ''; };
  async function pnExcelTeile(buf, ex, y) {
    const lies = async (re) => { try { const r = await xlsxZeilen(buf, re); return re.test(r.blatt) ? r.zeilen : null; } catch (e) { return null; } };
    const tabelle = (z, muss) => { if (!z) return []; const i = z.findIndex((row) => row.some((c) => String(c || '').replace(/\*/g, '').trim().toLowerCase() === muss)); if (i < 0) return []; const kopf = z[i].map((c) => String(c || '').replace(/\*/g, '').trim().toLowerCase()); return z.slice(i + 1).map((row, n) => ({ nr: i + n + 2, w: (k) => row[kopf.indexOf(k)] })).filter((r) => String(r.w('bezeichnung') || '').trim()); };
    const zahl = (v) => (typeof v === 'number' ? v : v == null || v === '' ? null : zahlAus(String(v)));
    const kInv = (Object.values(PKB().ka).find((v) => +v[1] < 1000) || [0, '0690'])[1];
    tabelle(await lies(/^investitionen$/i), 'bezeichnung').forEach((r) => {
      const bez = String(r.w('bezeichnung')).trim(), mon = xMonat(r.w('zugang_monat')), ak = zahl(r.w('anschaffungskosten')), nd = zahl(r.w('nutzungsdauer_jahre')), gr = String(r.w('anlagengruppe') || '');
      if (!mon || ak == null || ak <= 0 || !nd || nd <= 0) { ex.fehler.push('Investitionen, Zeile ' + r.nr + ': Zugangsmonat, Anschaffungskosten und Nutzungsdauer sind Pflicht.'); return; }
      if (+mon.slice(0, 4) !== y) { ex.fehler.push('Investitionen, Zeile ' + r.nr + ': Zugang ' + ymText(mon) + ' liegt nicht im Planjahr ' + y + '.'); return; }
      const w = nullen(); w[+mon.slice(5) - 1] = cent(ak);
      ex.anlagen.push({ bez, konto: /software|edv|immateriell|lizenz/i.test(gr + ' ' + bez) ? '0135' : /maschin/i.test(gr) ? '0440' : kInv, nd, k1: '', k2: '', w });
    });
    tabelle(await lies(/^finanzierungen$/i), 'bezeichnung').forEach((r) => {
      const bez = String(r.w('bezeichnung')).trim(), betrag = zahl(r.w('betrag')), zins = zahl(r.w('zins_prozent')) || 0, lz = zahl(r.w('laufzeit_monate')), aus = xMonat(r.w('auszahlung')), ab = xMonat(r.w('tilgungsbeginn')), rest = zahl(r.w('restschuld_stichtag'));
      const art = /annu/i.test(String(r.w('art') || '')) ? 'annuitaet' : /end/i.test(String(r.w('art') || '')) ? 'endfaellig' : 'raten';
      if (betrag == null || betrag <= 0) { ex.fehler.push('Finanzierungen, Zeile ' + r.nr + ': Betrag ist Pflicht.'); return; }
      const bestand = !aus || aus < ym(y, 0), b = bestand && rest != null ? rest : betrag, q = zins / 1200;
      const rate = art === 'annuitaet' && lz ? cent(q ? b * q / (1 - Math.pow(1 + q, -lz)) : b / lz) : 0;
      ex.darlehen.push({ bez, bank: String(r.w('bank') || ''), art, betrag: cent(b), aus: bestand ? '' : aus, zins, tilgung: art === 'raten' && lz ? cent(b / lz) : 0, rate, tilgAb: ab || '' });
    });
  }
  function planAnlegen() {
    const f = pnStand(), y = +f.jahr, t = (document.getElementById('pn-titel') || {}).value;
    ['ums', 'kost'].forEach((k) => { const el = document.getElementById('pn-' + k); if (el) f[k] = el.value; });
    const p = planNeu({ titel: (t || '').trim() || pnTitel(f), jahr: y, szen: f.szen });
    const konten = Object.values(data().konten).filter((k) => GUV.includes(k.zeile));
    konten.forEach((k) => { p.z[zk(k.nr)] = { konto: k.nr, k1: '', k2: '', w: nullen() }; });
    if (f.quelle === 'hr') {
      const by = pnBasisJahr(y), g = grundPlan(by), i0 = pI0(by), fu = 1 + (zahlAus(String(f.ums)) || 0) / 100, fk = 1 + (zahlAus(String(f.kost)) || 0) / 100;
      konten.forEach((k) => { const fx = ERLOES.includes(k.zeile) ? fu : fk; p.z[zk(k.nr)].w = Array.from({ length: 12 }, (_, j) => { const i = i0 + j; return cent((i <= iIst && k.ist[i] != null ? k.ist[i] : g ? pKt(g, k.nr, j) : k.plan[i]) * fx); }); });
      if (g) { Object.entries(g.z).forEach(([kk, z]) => { if ((z.k1 || z.k2) && !z.ber) p.z[kk] = { konto: z.konto, k1: z.k1, k2: z.k2, w: z.w.map((v) => cent(v * fk)) }; }); kostAbgleich(p); }
      teilFortschreiben(p, g);
      p.quelle = { art: 'hr', text: pnHrText(y) + (fu !== 1 || fk !== 1 ? ', Erlöse ' + sg((fu - 1) * 100, nf1.format) + ' %, Kosten ' + sg((fk - 1) * 100, nf1.format) + ' %' : '') };
    } else if (f.quelle === 'kopie') {
      const q = PLAENE().find((x) => x.id === f.kopie) || aktPlan();
      p.z = JSON.parse(JSON.stringify(q.z)); p.quelle = { art: 'kopie', text: 'Kopie von „' + q.titel + '“ (' + q.jahr + ')', von: q.id };
      if (q.inv) { p.inv = JSON.parse(JSON.stringify(q.inv)); p.fin = JSON.parse(JSON.stringify(q.fin)); teilRechnen(p); }
      if (q.wc) p.wc = Object.assign(JSON.parse(JSON.stringify(q.wc)), { quelle: 'aus „' + q.titel + '“ (' + q.jahr + ') kopiert' });
      if (q.pers) { p.pers = Object.assign(JSON.parse(JSON.stringify(q.pers)), { quelle: 'aus „' + q.titel + '“ (' + q.jahr + ') kopiert' }); persRechnen(p); }
      if (q.leist) { p.leist = Object.assign(JSON.parse(JSON.stringify(q.leist)), { quelle: 'aus „' + q.titel + '“ (' + q.jahr + ') kopiert' }); leistRechnen(p); }
    } else if (f.quelle === 'excel' && f.excel) {
      const g = grundPlan(y);
      f.excel.zeilen.forEach((r) => {
        if (r.konto) { const key = zk(r.konto, r.k1, r.k2), z = p.z[key] || (p.z[key] = Object.assign({ konto: r.konto, k1: r.k1, k2: r.k2, w: nullen() }, +r.konto < 1000 ? { inv: 1 } : {})); r.w.forEach((v, j) => { z.w[j] = cent(z.w[j] + v); }); return; }
        // BWA-Zeile: anteilig wie im Grundlage-Plan des Jahres auf die Konten verteilen, sonst gleichmäßig
        const ks = pKonten(r.zeile); if (!ks.length) return;
        r.w.forEach((v, j) => { const gew = ks.map((k) => (g ? pKt(g, k.nr, j) : 0)), teile = verteile(v, gew.some((x) => x) ? gew : ks.map(() => 1)); ks.forEach((k, x) => { const z = p.z[zk(k.nr)]; z.w[j] = cent(z.w[j] + teile[x]); }); });
      });
      p.quelle = { art: 'excel', text: 'Excel-Vorlage „' + f.excel.datei + '“, ' + f.excel.zeilen.length + ' Zeilen' };
      // Abschreibung und Zinsen aus der Datei werden Bestand bzw. sonstige Zinsen der Teilpläne; Zugänge und Darlehen wie in der Grundlage
      const ex = Object.fromEntries(GEFUEHRT.map((kt) => [kt, ((p.z[zk(kt)] || {}).w || nullen()).slice()]));
      teilFortschreiben(p, g || grundPlan(y - 1));
      (f.excel.anlagen || []).forEach((it) => p.inv.items.push(Object.assign({}, it, { id: teilNeuId(p, 'i') })));
      (f.excel.darlehen || []).forEach((d) => p.fin.darlehen.push(Object.assign({}, d, { id: teilNeuId(p, 'd') })));
      AFA_KONTEN.forEach((kt) => { if (!ex[kt].some((v) => v)) return; const nz = nullen(); p.inv.items.forEach((it) => { if (afaKonto(it.konto) === kt) iAfa(it).forEach((v, j) => { nz[j] += v; }); }); p.inv.bestand[kt] = ex[kt].map((v, j) => cent(Math.max(0, v - nz[j]))); });
      if (ex[ZINS_KONTO].some((v) => v)) { const zd = nullen(); p.fin.darlehen.forEach((d) => dPlan(d, y).zins.forEach((v, j) => { zd[j] += v; })); p.fin.sonst = ex[ZINS_KONTO].map((v, j) => cent(Math.max(0, v - zd[j]))); }
      teilRechnen(p);
    } else { p.quelle = { art: 'leer', text: 'leerer Plan' }; teilFortschreiben(p, null); }
    // Working Capital: Laufzeiten aus der Grundlage des Jahres bzw. Vorjahres (Kalendermonat), sonst aus Ist und Fortschreibung
    if (!p.wc) wcFortschreiben(S.mandant, p, grundPlan(y) || grundPlan(y - 1));
    if (p.szen === 'haupt' && !grundPlan(y)) p.grund = true;
    PLAENE().push(p); S.plan = p.id; S.pneu = null;
    pLogP(p, 'Plan „' + p.titel + '“ angelegt: ' + p.quelle.text + (p.grund ? '; Grundlage ' + y : ''));
    protokoll('Plan „' + p.titel + '“ angelegt (' + p.quelle.text + ')');
    planGeaendert(); closeDrawer(); render();
  }
  // Export der Planwerte je Konto, KOST und Monat (für DATEV, Agenda oder Excel)
  function planExport(art) {
    const p = aktPlan(), i0 = pI0(p.jahr), kn = (nr) => (data().konten[nr] || {}).name || (Object.values(PKB().ka).find((v) => v[1] === nr) || [''])[0];
    const agg = {}; Object.values(p.z).forEach((z) => { const k = zk(z.konto, z.k1, z.k2), x = agg[k] || (agg[k] = { konto: z.konto, k1: z.k1 || '', k2: z.k2 || '', inv: z.inv, w: nullen() }); z.w.forEach((v, j) => { x.w[j] = cent(x.w[j] + v); }); });
    const zl = Object.values(agg).filter((z) => z.w.some((v) => Math.abs(v) >= 0.005)).sort((a, b) => (a.konto + a.k1 + a.k2).localeCompare(b.konto + b.k1 + b.k2));
    const bz = (z) => (z.inv ? 'Investition' : bwaName((data().konten[z.konto] || {}).bz || (data().konten[z.konto] || {}).zeile || 'sonst'));
    const name = ('Delta-Plan ' + md().kurz + ' ' + p.jahr + ' ' + p.titel).replace(/[^\wäöüÄÖÜß\- ]+/g, '').replace(/\s+/g, '_');
    if (art === 'csv') {
      const z2 = (v) => v.toFixed(2).replace('.', ','), q = (s) => (/[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
      const zeilen = [['Plan', 'Jahr', 'Konto', 'Kontobezeichnung', 'BWA-Zeile', 'KOST1', 'KOST2', 'Monat', 'Betrag', 'Währung'].join(';')];
      zl.forEach((z) => z.w.forEach((v, j) => { if (Math.abs(v) >= 0.005) zeilen.push([p.titel, p.jahr, z.konto, kn(z.konto), bz(z), z.k1, z.k2, String(j + 1).padStart(2, '0') + '.' + p.jahr, z2(v), wkz()].map((s) => q(String(s))).join(';')); }));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + zeilen.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })); a.download = name + '.csv';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      protokoll('Planexport CSV: ' + p.titel);
    } else {
      const tb = document.createElement('table'), mo = M.slice(i0, i0 + 12);
      tb.innerHTML = '<thead><tr><th>Konto</th><th>Kontobezeichnung</th><th>BWA-Zeile</th><th>KOST1</th><th>KOST2</th>' + mo.map((m) => '<th>' + m.kurz + '</th>').join('') + '<th>Jahr</th></tr></thead><tbody>' +
        zl.map((z) => '<tr><td>' + z.konto + '</td><td>' + esc(kn(z.konto)) + '</td><td>' + esc(bz(z)) + '</td><td>' + z.k1 + '</td><td>' + z.k2 + '</td>' + z.w.map((v) => '<td>' + nf2.format(v) + '</td>').join('') + '<td>' + nf2.format(sum(z.w)) + '</td></tr>').join('') + '</tbody>';
      excelExport(tb, 'Plan ' + p.titel + ' ' + p.jahr);
    }
  }
  function planExportDrawer() {
    const p = aktPlan();
    drawer('Planwerte exportieren', 'Plan „' + esc(p.titel) + '“ · ' + p.jahr + ' · ' + esc(pStatusText(p)),
      '<p class="small" style="line-height:1.55">Delta ist für die Planung führend. Soll DATEV oder Agenda die Planwerte zeigen, übernehmen sie diese aus dem Export. Beträge netto in ' + esc((WKZ[wkz()] || [wkz(), wkz()])[1]) + ', je Konto, KOST1, KOST2 und Monat; ohne KOST = Planwert des Kontos ohne Kostenstelle bzw. Projekt.</p>' +
      '<div style="display:flex;gap:8px;margin-top:12px"><button class="btn br" data-act="pexp" data-f="csv">CSV, eine Zeile je Monat</button><button class="btn gh" data-act="pexp" data-f="xlsx">Excel, Monate als Spalten</button></div>' +
      '<p class="small" style="margin-top:12px">Das Einlesen in DATEV oder Agenda richtet sich nach deren Importformat; die Spalten lassen sich dort zuordnen.</p>');
  }

  V.planung = () => {
    const d = data(), p = aktPlan(), i0 = pI0(p.jahr), ed = planDarf(p), mon = M.slice(i0, i0 + 12);
    const teile = [['erg', 'Ergebnisplan'], ['menge', 'Leistung und Mengen'], ['pers', 'Personal'], ['wc', 'Working Capital'], ['invest', 'Investitionen'], ['fin', 'Finanzierung']];
    if (!teile.some((t) => t[0] === S.teil)) S.teil = 'erg';
    let grid = '';
    if (S.teil === 'erg') grid = planGrid(p);
    else if (S.teil === 'invest') grid = teilInvGrid(p);
    else if (S.teil === 'fin') grid = teilFinGrid(p);
    else if (S.teil === 'wc') grid = wcGrid(p);
    else if (S.teil === 'pers') grid = persGrid(p);
    else if (S.teil === 'menge') grid = leistGrid(p);
    else {
      const zeile = (name, werte, key, edit) => {
        if (edit) ZEILEN[key] = { name, werte };
        const ma = MAN(), me = META(), sel = edit && S.pz === key;
        return '<tr' + (sel ? ' class="psel"' : '') + '><td class="l">' + (edit ? '<button class="pname" data-act="pzeile" data-k="' + key + '" aria-pressed="' + sel + '" title="Zeile als Ganzes anpassen">' + name + '</button>' : name) + '</td>' +
          werte.map((v, j) => {
            const mk = key + ':' + j, man = ma[mk] != null, info = me[mk];
            return '<td>' + (edit ? '<input class="cell' + (man ? ' man' : '') + '" data-inp="cell" data-k="' + mk + '" value="' + z0(man ? ma[mk] : v) + '" aria-label="' + name + ' ' + mon[j].kurz + '" title="' + (man && info ? esc(info.wer + ', ' + info.zeit + ': ' + z0(info.von) + ' → ' + z0(ma[mk])) : 'Wert eingeben') + '"' + (ed ? '' : ' readonly') + '>' : z0(v)) + '</td>';
          }).join('') + '<td><b>' + z0(sum(werte.map((v, j) => (ma[key + ':' + j] != null ? ma[key + ':' + j] : v)))) + '</b></td></tr>';
      };
      if (S.teil === 'menge') d.betrieb.liste.filter((t) => !t.aus && t.art !== 'stamm').forEach((t, j) => { grid += zeile(t.name + ' (' + einh(t.einheit) + ')', mon.map((m) => d.betrieb.tr[t.key].plan[D.idx(m.key)]), 'menge' + j, true); });
      else if (S.teil === 'invest') grid += zeile(STR().investName.charAt(0).toUpperCase() + STR().investName.slice(1) + ' (Zugang ' + MLANG_(VM('2027-03')) + ', 10 Jahre)', mon.map((m) => (m.key === Z.vk('2027-03') ? STR().invest * md().faktor : 0)), 'inv0', true) + zeile('Ersatzinvestitionen', mon.map(() => STR().invLfd * md().faktor), 'inv1', true) + zeile('Abschreibung aus Neuinvestitionen', mon.map((m) => (m.m >= 2 ? STR().invest / 10 / 12 * md().faktor : 0)), 'inv2', false);
      else grid += zeile('Investitionsdarlehen ' + te(STR().kredit * md().faktor) + ' ' + TW() + ', 4,1 %, 8 Jahre', mon.map((m) => (m.key === Z.vk('2027-03') ? STR().kredit * md().faktor : 0)), 'fin0', true) + zeile('Tilgung', mon.map(() => STR().tilgung * md().faktor), 'fin1', true) + zeile('Zinsen', mon.map((m) => (d.konten['7310'] ? d.konten['7310'].plan[D.idx(m.key)] : 0)), 'fin2', false);
      grid = '<div class="hint" style="margin-bottom:10px">Dieser Teilplan zeigt im Prototyp Musterwerte und ist noch nicht mit Ergebnisplan, Budgets und Liquidität verbunden.</div><div class="tbox"><table class="t"><thead><tr><th class="l">Position</th>' + mon.map((m) => '<th>' + m.kurz + '</th>').join('') + '<th>Jahr</th></tr></thead><tbody>' + grid + '</tbody></table></div>';
    }
    // Zeile anpassen und Verlauf
    const wArt = S.teil === 'wc' ? WC_ARTEN.find((x) => 'w:' + x[0] === S.pz) : null, neuSel = /^[zkr]:/.test(S.pz), anpSel = neuSel && S.pz.endsWith('|anp'), pzName = wArt ? wArt[1] : neuSel ? (S.pz[0] === 'r' && !p.z[S.pz.slice(2)] && !anpSel ? '' : pName(S.pz[0], S.pz.slice(2))) : S.pz && ZEILEN[S.pz] ? ZEILEN[S.pz].name : '';
    const dis = ed ? '' : ' disabled', zr = [['jahr', 'ganzes Jahr'], ['h2', 'Jul–Dez'], ['q4', 'Okt–Dez']].concat(M[iIst].y === p.jahr && iIst < pI0(p.jahr) + 11 ? [['rest', 'Rest ab ' + M[iIst + 1].kurz.slice(0, 3)]] : []);
    const panelH = '<div class="card"><span class="eyebrow">Zeile anpassen</span><h2 style="margin-top:3px">' + (pzName ? esc(pzName) : 'Keine Zeile gewählt') + '</h2>' +
      (pzName ? '<div class="small" style="margin:10px 0 6px">Zeitraum</div>' + pills('pab', zr, S.pab) + (wArt ?
        '<div class="small" style="margin:12px 0 6px">Um Tage verändern</div><div class="raster4">' + [-5, -1, 1, 5].map((x) => '<button class="btn gh" ' + attr({ act: 'wctage', v: x }) + dis + '>' + (x > 0 ? '+' : '−') + Math.abs(x) + ' Tage</button>').join('') + '</div>' +
        '<div class="small" style="margin:12px 0 6px">Für den Zeitraum setzen</div><div style="display:flex;gap:8px"><input class="eingabe zahl" id="wc-wert" inputmode="decimal" placeholder="Tage" style="width:90px" aria-label="Laufzeit in Tagen"' + dis + '><button class="btn gh" data-act="wcsetz"' + dis + '>übernehmen</button></div>' +
        '<p class="small" style="margin:10px 0 0">Die Laufzeit gilt am Monatsende: Bestand / Wert der letzten drei Monate × 91,25 Tage.</p>' : '' +
        '<div class="small" style="margin:12px 0 6px">Prozentual verändern</div><div class="raster4">' + [-5, -2, 2, 5].map((x) => '<button class="btn gh" data-act="pproz" data-v="' + x + '"' + dis + '>' + (x > 0 ? '+' : '−') + Math.abs(x) + ' %</button>').join('') + '</div>' +
        '<div class="small" style="margin:12px 0 6px">Wert des Zeitraums neu verteilen</div><div class="raster2"><button class="btn gh" data-act="pvert" data-v="gleich"' + dis + '>gleichmäßig</button><button class="btn gh" data-act="pvert" data-v="saison"' + dis + '>nach Saisonkurve</button></div>' +
        (anpSel ? '<div class="small" style="margin:12px 0 6px">Grund der Anpassung (Pflicht)</div><input class="eingabe" id="p-grund" data-pgrund="1" value="' + esc(S.pGrund || '') + '" placeholder="z. B. Sonderabschreibung Halle 2" style="width:100%"' + dis + '>' + (S.pHinweis ? '<div class="hint" style="margin-top:8px;padding:8px 10px">' + esc(S.pHinweis) + '</div>' : '') + '<p class="small" style="margin:8px 0 0">Die Zeile weicht vom Teilplan ab; jede Änderung steht mit Grund im Verlauf.</p>' : '') +
        (neuSel && S.pz[0] === 'z' ? '<p class="small" style="margin:10px 0 0">Eine BWA-Zeile verteilt jede Änderung anteilig auf ihre Konten' + (pKonten(S.pz.slice(2)).some((k) => gefuehrt(p, k.nr)) ? ', ohne die aus Teilplänen berechneten' : '') + '.</p>' : neuSel && S.pz[0] === 'k' ? '<p class="small" style="margin:10px 0 0">Ein Konto ändert seinen Wert ohne KOST; KOST-Zeilen bleiben.</p>' : '')
        ) : '<p class="small" style="margin:8px 0 0;line-height:1.5">Klick auf den Namen einer Zeile, um sie als Ganzes prozentual anzupassen oder neu zu verteilen. Einzelwerte änderst du direkt in der Zelle.</p>') +
      (p.status === 'frei' ? '<div class="hint" style="margin-top:12px;padding:8px 10px">Der Plan ist freigegeben und gesperrt. Änderungen laufen über einen neuen Plan (Forecast). ' + (p.grund && p.jahr === BUDJAHR ? 'Budgets lassen sich mit Grund im Budget-Detail ändern.' : '') + '</div>' : '') + '</div>';
    const logH = '<div class="card"><h2>Änderungen in diesem Plan</h2>' + (p.verlauf.length ? p.verlauf.slice(0, 8).map((l) => '<div class="logz"><span>' + esc(l.text) + (l.grund ? ' <span class="small">· Grund: ' + esc(l.grund) + '</span>' : '') + '</span><span class="small">' + esc(l.wer) + ', ' + l.am + '</span></div>').join('') : '<p class="small">Noch keine Änderungen.</p>') + '</div>';
    const ums = pJahr((j) => pBwa(p, 'ums', j)), ebit = pJahr((j) => pBwa(p, 'ebit', j)), L = d.liq[p.szen] || d.liq.haupt, iJ = (m) => D.idx(p.jahr + '-' + String(m).padStart(2, '0'));
    const wirk = [['Umsatz', eur(ums)], ['EBIT', eur(ebit)], ['EBIT-Marge', ums ? p1(ebit / ums * 100) : '–']].concat(p.grund ? [['Liquidität Dez ' + p.jahr, eur(L.ende[iJ(12)])], ['Tiefster Stand ' + p.jahr, eur(Math.min(...M.map((m, j) => (m.y === p.jahr && j > iBank ? L.ende[j] : Infinity))))]] : []);
    const nMan = Object.keys(p.meta).length;
    const plH = '<div class="card"><div class="hd"><h2>Pläne</h2><span class="small">Grundlage = Plan des Jahres für Soll-Ist, Prognose-BWA, Liquidität und Budgets</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Aktiv</th><th class="l">Titel</th><th class="l">Jahr</th><th class="l">Szenario</th><th class="l">Herkunft</th><th class="l">Angelegt</th><th class="l">Status</th></tr></thead><tbody>' +
      PLAENE().slice().sort((a, b) => a.jahr - b.jahr || (b.grund ? 1 : 0) - (a.grund ? 1 : 0)).map((x) => '<tr class="' + (x.id === p.id ? 'open' : '') + '"><td class="l"><input type="radio" name="plan" data-act="set" data-k="plan" data-v="' + x.id + '"' + (x.id === p.id ? ' checked' : '') + ' aria-label="Plan ' + esc(x.titel) + ' öffnen"></td><td class="l"><b>' + esc(x.titel) + '</b></td><td class="l">' + x.jahr + '</td><td class="l"><span class="badge">' + ({ haupt: 'Hauptszenario', opt: 'Optimistisch', pess: 'Pessimistisch' }[x.szen] || x.szen) + '</span></td><td class="l small" style="white-space:normal;max-width:280px">' + esc(x.quelle.text) + '</td><td class="l small">' + esc(x.erstellt.wer) + ', ' + x.erstellt.am.slice(0, 10) + '</td><td class="l">' + (x.status === 'frei' ? '<span class="badge gr">freigegeben</span>' : '<span class="badge gy">Entwurf</span>') + (x.grund ? ' <span class="badge br">Grundlage ' + x.jahr + '</span>' : '') + '</td></tr>').join('') + '</tbody></table></div></div>';
    const kannGrund = permR('planung') === 2 && !p.grund && p.szen === 'haupt';
    return { title: 'Pläne und Szenarien', crumb: 'Delta ist führend: Planung je BWA-Zeile, Konto und KOST · Budgets kommen aus dem Plan',
      right: (flag('export') ? '<button class="btn gh" data-act="pexport">Planwerte exportieren</button>' : '') + (permR('planung') === 2 ? '<button class="btn gh" data-act="pneu">Neuer Plan</button>' : '') + (kannGrund ? '<button class="btn gh" data-act="pgrund">Als Grundlage verwenden</button>' : '') +
        (p.status === 'frei' ? '<span class="badge gr" style="height:32px;padding:0 12px">Freigegeben ✓</span>' : permR('planung') === 2 ? '<button class="btn br" data-act="pfrei">Plan freigeben</button>' : ''),
      html: plH +
        '<div class="row"><div class="card" style="flex:999 1 640px"><div class="hd"><h2>Detailplanung ' + p.jahr + ' · ' + esc(p.titel) + '</h2>' + pills('teil', teile, S.teil) + '</div>' + grid +
        '<div class="hd" style="margin-top:10px"><span class="small"><span class="leg-feld"></span> bearbeitbar &nbsp; <span class="leg-feld man"></span> in Delta geändert (' + nMan + ' Werte), Mouseover zeigt wer, wann und den Wert vorher · ▸ klappt Konten und KOST-Zeilen auf · Klick auf einen Jahreswert oder eine Summe zeigt die Herkunft · Speichern erfolgt automatisch</span>' +
        (ed ? '<span style="display:flex;gap:8px"><button class="btn gh" data-act="reset">Änderungen zurücksetzen</button></span>' : '') + '</div></div>' +
        '<div class="pspalte"><div class="card" style="background:var(--navy);color:#fff"><h2 style="color:#fff">Wirkung des Plans ' + p.jahr + '</h2><table class="t" style="margin-top:8px;color:#fff">' + wirk.map((r) => '<tr><td class="l" style="color:#C8D0DE;border-color:#2E4168">' + r[0] + '</td><td style="border-color:#2E4168"><b>' + r[1] + '</b></td></tr>').join('') + '</table><p class="small" style="color:#AEB8CC">' + (p.grund ? 'Plan „' + esc(p.titel) + '“ ist Grundlage ' + p.jahr + ' und steuert Soll-Ist, Prognose-BWA, Liquidität' + (p.jahr === BUDJAHR ? ' und Budgets' : '') + '.' : 'Grundlage ' + p.jahr + ' ist „' + esc(gTitel(p.jahr)) + '“. Dieser Plan wirkt erst, wenn er als Grundlage verwendet wird.') + '</p></div>' + panelH + logH + '</div></div>' };
  };

  V.personal = () => {
    const r = ((s) => () => { s = (s * 9301 + 49297) % 233280; return s / 233280; })(md().seed);
    const nkM = persSatz('nk').satz, rollen = persRollen(S.mandant)
      .map(([n, a, g, t]) => [n, Math.max(1, Math.round(a * md().faktor)), g, t]);
    const vn = ['Jan', 'Lukas', 'Anna', 'Mehmet', 'Sabine', 'Tobias', 'Katrin', 'Piotr', 'Marco', 'Julia', 'Dennis', 'Elena', 'Stefan', 'Nadine', 'Ali', 'Thomas'];
    const nn = ['Becker', 'Schmidt', 'Yilmaz', 'Hoffmann', 'Wagner', 'Kowalski', 'Krämer', 'Schulte', 'Vogt', 'Lange', 'Rinke', 'Hesse', 'Arndt', 'Bode'];
    const ma = []; rollen.forEach(([rolle, anz, g]) => { for (let j = 0; j < anz; j++) ma.push({ name: vn[Math.floor(r() * vn.length)] + ' ' + nn[Math.floor(r() * nn.length)], rolle, brutto: Math.round(g * (0.88 + r() * 0.24) / 10) * 10, eintritt: '01.' + String(1 + Math.floor(r() * 12)).padStart(2, '0') + '.' + (2008 + Math.floor(r() * 18)) }); });
    const html = S.perTab === 'kz' ? persKennzahlen() : S.perTab === 'ze' ? persZeiterfassung() : S.perTab === 'ma' ? '<div class="card"><div class="hd"><h2>' + ma.length + ' Mitarbeitende</h2><span style="display:flex;gap:8px"><button class="btn gh">Import</button><button class="btn">Mitarbeiter hinzufügen</button></span></div><div class="tbox" style="max-height:520px;overflow:auto"><table class="t"><thead><tr><th class="l">Name</th><th class="l">Rolle</th><th>Brutto/Monat</th><th>Arbeitgeberkosten</th><th class="l">Eintritt</th></tr></thead><tbody>' + ma.map((m) => '<tr><td class="l">' + m.name + '</td><td class="l">' + m.rolle + '</td><td>' + (flag('gehalt') ? eur(m.brutto) : '<span class="small" title="Keine Berechtigung">•••</span>') + '</td><td>' + (flag('gehalt') ? (nkM == null ? '<span class="small" title="Satz der Arbeitgeber-Nebenkosten fehlt in den Stammdaten">–</span>' : eur(m.brutto * (1 + nkM / 100))) : '<span class="small">•••</span>') + '</td><td class="l small">' + m.eintritt + '</td></tr>').join('') + '</tbody></table></div><p class="small">Namen sind Musterdaten. Echte Personaldaten nur mit Rollen, nicht mit Namen importieren, wenn der Mandant das wünscht.</p></div>' :
      persUebersicht();
    return { title: 'Personal', crumb: 'Mitarbeiterstamm, Personalkostenplanung, Kennzahlen und Zeiterfassung', right: pills('perTab', [['ma', 'Mitarbeiter'], ['geh', 'Gehälter'], ['kz', 'Kennzahlen'], ['ze', 'Zeiterfassung']], S.perTab), html };
  };

  V.betrieb = () => {
    const d = data(), B = d.betrieb, basis = +S.kzBasis, ks = kennzahlen(iIst, basis).filter((k) => k.ber === 'fer').map(bewerte);
    const zeit = basis === 1 ? M[iIst].lang : M[Math.max(0, iIst - basis + 1)].kurz + ' – ' + M[iIst].kurz;
    const titel = 'Betriebskennzahlen', crumb = (PK().name || 'Branchenpaket') + ' · ' + (PK().quelle || 'Betriebsdaten') + ' · Ergänzung zu den Finanzzahlen';
    const right = select('kzBasis', [[1, 'Aktueller Monat'], [3, 'Letzte 3 Monate'], [6, 'Letzte 6 Monate'], [12, 'Letzte 12 Monate']], S.kzBasis, 'Berechnungsbasis');
    if (!B.liste.length) return { title: titel, crumb, html: '<div class="hint">Für dieses Branchenpaket sind noch keine Datenreihen und Branchenkennzahlen hinterlegt.</div>' };
    const karten = '<div class="kpis">' + ks.map((k) => '<button class="kpi" data-act="kpi" data-id="' + k.id + '"><div style="display:flex;justify-content:space-between;gap:6px;width:100%"><span style="font-size:11.5px;font-weight:500;color:var(--ink2)">' + k.name + '</span><span class="ampel" title="' + AMPEL[k.st][0] + '"><i style="background:' + AMPEL[k.st][1] + '"></i></span></div><span class="v">' + k.txt(k.v) + '</span>' +
      '<div class="small" style="display:flex;justify-content:space-between;gap:8px;width:100%"><span>Plan ' + k.txt(k.plan) + planMarke(k) + ' · Ziel ' + k.txt(k.ziel[0]) + ' bis ' + k.txt(k.ziel[1]) + '</span><b style="white-space:nowrap;color:' + AMPEL[k.st][2] + '">' + sg(k.abw, nf1.format) + ' %</b></div></button>').join('') + '</div>';
    // je Dimension des Pakets: Kennzahlen, deren Datenreihen alle nach dieser Dimension vorliegen
    const dimKarten = Object.entries(B.dimensionen).map(([dk, dim]) => {
      const sp = ks.filter((k) => B.dimVon(k.pk) === dk); if (!sp.length) return '';
      const zelle = (k, n) => {
        const v = B.kennzahl(k.pk, iIst, basis, 'ist', dk, n).v, p = k.pk.planFix != null ? k.pk.planFix : B.kennzahl(k.pk, iIst, basis, 'plan', dk, n).v, abw = p ? (v - p) / Math.abs(p) * 100 * k.dir : 0;
        return '<td class="click' + (abw < -8 ? ' neg' : '') + '" ' + attr({ act: 'pkkz', id: k.id, dk, d: n }) + ' title="Plan ' + k.txt(p) + ' · Klick zeigt die Herkunft">' + k.txt(v) + '</td>';
      };
      return '<div class="card"><div class="hd"><h2>Nach ' + dim.name + '</h2><span class="small">' + zeit + ' · rot = mehr als 8 % ungünstiger als der Plan · Klick auf einen Wert zeigt Formel und Bestandteile</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">' + dim.name + '</th>' + sp.map((k) => '<th>' + k.name + '</th>').join('') + '</tr></thead><tbody>' +
        dim.werte.map((w, n) => '<tr><td class="l">' + esc(w) + '</td>' + sp.map((k) => zelle(k, n)).join('') + '</tr>').join('') +
        '<tr class="s"><td class="l">Gesamt</td>' + sp.map((k) => '<td class="click" data-act="kpi" data-id="' + k.id + '" title="Kennzahl öffnen">' + k.txt(k.v) + '</td>').join('') + '</tr></tbody></table></div></div>';
    }).join('');
    const KZL = kzListe(), fliesst = (key) => KZL.filter((kd) => D.FORMEL.namen(D.FORMEL.parse(kd.formel)).includes(key)).map((kd) => kd.name).join(', ') || 'Grundlage anderer Datenreihen';
    const reihen = '<div class="card"><div class="hd"><h2>Datenreihen des Pakets</h2><span style="display:flex;gap:8px"><button class="btn gh">Datenreihe hinzufügen</button><button class="btn">CSV importieren</button></span></div><p class="small" style="margin:0 0 8px">' + zeit + ' · Summe, bei Beständen Durchschnitt · Klick auf eine Zeile zeigt Monate und Aufschlüsselung · Import über ' + esc(PK().vorlage || 'Importvorlage') + '</p><div class="tbox"><table class="t"><thead><tr><th class="l">Datenreihe</th><th class="l">Einheit</th><th class="l">Rhythmus</th><th class="l">Aufgeteilt nach</th><th class="l">Fließt in</th><th>Plan</th><th>Ist</th><th class="l">Blatt der Vorlage</th><th class="l">Stand</th></tr></thead><tbody>' +
      B.liste.map((t) => '<tr class="click" ' + attr({ act: 'pktr', t: t.key, dk: '', d: '' }) + ' style="cursor:pointer"><td class="l"><b>' + esc(t.name) + '</b></td><td class="l">' + einh(t.einheit) + '</td><td class="l">' + (t.art === 'stamm' ? 'Stammwert' : t.rhythmus) + '</td><td class="l">' + (t.dim ? B.dimensionen[t.dim].name : '–') + '</td><td class="l small" style="white-space:normal;min-width:180px">' + esc(fliesst(t.key)) + '</td><td class="small">' + trTxt(t, B.wert(t.key, iIst - basis + 1, iIst, 'plan')) + '</td><td>' + trTxt(t, B.wert(t.key, iIst - basis + 1, iIst, 'ist')) + '</td><td class="l">' + esc(t.vorlage || 'Betriebsdaten') + '</td><td class="l"><span class="badge gr">aktuell</span></td></tr>').join('') + '</tbody></table></div></div>';
    const fd = darfFormel();
    const formeln = '<div class="card"><div class="hd"><h2>Branchenkennzahlen als Formeln</h2><span style="display:flex;gap:8px;align-items:center"><span class="small">Formeln des Branchenpakets „' + esc(PK().name || '') + '“, je Mandant anpassbar · Namen: Datenreihe · b_… = BWA-Zeile · k… = Konto</span>' + (fd ? '<button class="btn gh" data-act="fedit" data-id="">Kennzahl anlegen</button>' : '') + '</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Kennzahl</th><th class="l">Formel</th><th class="l">Herkunft</th><th class="l">Auswertbar nach</th><th class="l">Zielrichtung</th><th class="l"></th></tr></thead><tbody>' +
      KZL.map((kd) => { const dk = B.dimVon(kd); return '<tr class="click" data-act="kpi" data-id="' + kd.id + '" style="cursor:pointer"><td class="l"><b>' + esc(kd.name) + '</b></td><td class="l" style="white-space:normal"><code>' + esc(kd.formel) + '</code></td><td class="l">' + (kd.eigen === 'neu' ? '<span class="badge br">eigene Kennzahl</span>' : kd.eigen ? '<span class="badge br">für den Mandanten angepasst</span>' : '<span class="small">Branchenpaket</span>') + '</td><td class="l">' + (dk ? B.dimensionen[dk].name : 'nur gesamt') + '</td><td class="l">' + (kd.dir > 0 ? 'höher ist besser' : 'niedriger ist besser') + '</td><td class="l"><button class="mini keep" ' + attr({ act: 'fedit', id: kd.id }) + '>' + (fd ? 'Formel bearbeiten' : 'Formel und Verlauf') + '</button></td></tr>'; }).join('') + '</tbody></table></div><p class="small" style="margin:8px 0 0">Ist und Plan rechnen mit derselben Formel; Plan ist das Soll aus der Grundlage (Betriebsdaten im Teilplan Leistung und Mengen). <a href="#" data-act="leistzu">Betriebsdaten planen</a></p></div>';
    const schnitt = '<div class="card"><h2>Schnittstelle für ERP-Abfragen (Entwurf)</h2><p class="sub" style="line-height:1.6">Jede SQL-Abfrage im ERP des Mandanten liefert eine CSV-Datei in diesem festen Format. Damit ist es egal, aus welchem System die Daten kommen.</p><table class="t"><thead><tr><th class="l">Spalte</th><th class="l">Beispiel</th><th class="l">Bedeutung</th></tr></thead><tbody>' +
      [['datum', Z.vt('2026-11-20'), 'Tag, Wochenbeginn oder Monatsende (ISO)'], ['reihe', B.liste[0].key, 'Kennung der Datenreihe'], ['objekt', Object.values(B.dimensionen)[0] ? Object.values(B.dimensionen)[0].werte[0] : '–', 'optional: Wert der Dimension (' + Object.values(B.dimensionen).map((x) => x.name).join(', ') + ')'], ['wert', '4870', 'Zahl mit Punkt als Dezimaltrenner'], ['einheit', einh(B.liste[0].einheit), 'wie in der Datenreihe hinterlegt'], ['quelle', 'ERP, Abfrage 12', 'für das Änderungsprotokoll']].map((r) => '<tr><td class="l"><code>' + r[0] + '</code></td><td class="l">' + esc(r[1]) + '</td><td class="l">' + esc(r[2]) + '</td></tr>').join('') + '</tbody></table></div>';
    return { title: titel, crumb, right, html: karten + dimKarten + reihen + formeln + schnitt };
  };

  V.dashboards = () => {
    const d = data(), L = d.liq.haupt;
    const ue = d.erwartet.filter((e) => e.ueberfaellig);
    const m6 = []; for (let i = iBank - 5; i <= iBank; i++) m6.push(i);
    const mx = Math.max(...m6.map((i) => Math.max(liqWert('ein', i, 'haupt'), sum(blattUnter('ein').map((b) => L.budget[b.id][i])))));
    const ausYTD = D.BLAETTER.filter((b) => b.typ === 'aus').map((b) => [b.name, sum(M.map((m, i) => (m.y === Y0 && i <= iBank ? L.werte[b.id][i] : 0)))]).sort((a, b) => b[1] - a[1]);
    const mxA = ausYTD[0][1];
    const top5 = Object.values(d.konten).filter((k) => !['ums', 'best', 'sbe'].includes(k.zeile)).map((k) => [k.name, k.ist[iIst], k.ist[iIst - 1]]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const w = (t, body, span) => '<div class="card" style="' + (span ? 'grid-column:span ' + span : '') + '"><h2>' + t + '</h2><div style="margin-top:10px">' + body + '</div></div>';
    return { title: 'Dashboards', crumb: 'Persönliches Dashboard „Analyse meiner Liquidität“', right: '<button class="btn gh">Widget hinzufügen</button><button class="btn">Dashboard teilen</button>',
      html: '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:18px">' +
        w('Überfällige Einzahlungen', '<span class="stat"><span class="v wn">' + eur(sum(ue.filter((e) => e.betrag > 0).map((e) => e.betrag))) + '</span><span class="small">' + ue.filter((e) => e.betrag > 0).length + ' Posten · aktueller Monat</span></span>') +
        w('Überfällige Auszahlungen', '<span class="stat"><span class="v">' + eur(-sum(ue.filter((e) => e.betrag < 0).map((e) => e.betrag))) + '</span><span class="small">' + ue.filter((e) => e.betrag < 0).length + ' Posten</span></span>') +
        w('Saldo je Bankkonto', d.bankkonten.map((k) => '<div style="display:flex;justify-content:space-between;padding:6px 0;border-top:1px solid var(--line2)"><span>' + k.name + '</span><b>' + eur(L.ende[iBank] * k.anteil) + '</b></div>').join('')) +
        w('Einzahlungen Ist vs. Budget, letzte 6 Monate', '<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:10px;align-items:end;height:140px;border-bottom:1px solid var(--line)">' + m6.map((i) => { const a = liqWert('ein', i, 'haupt'), b = sum(blattUnter('ein').map((x) => L.budget[x.id][i])); return '<div style="display:flex;gap:3px;align-items:flex-end;height:140px" title="' + M[i].kurz + ': Ist ' + eur(a) + ', Budget ' + eur(b) + '"><div style="flex:1;height:' + a / mx * 136 + 'px;background:var(--navy);border-radius:3px 3px 0 0"></div><div style="flex:1;height:' + b / mx * 136 + 'px;background:var(--sand);border-radius:3px 3px 0 0"></div></div>'; }).join('') + '</div><div style="display:grid;grid-template-columns:repeat(6,1fr);gap:10px;font-size:10px;color:var(--mut);text-align:center">' + m6.map((i) => '<span>' + M[i].kurz + '</span>').join('') + '</div><p class="small"><span class="dot" style="background:var(--navy)"></span> Ist <span class="dot" style="background:var(--sand);margin-left:10px"></span> Budget</p>', 2) +
        w('Ausgabenverteilung ' + Y0 + ' (Ist bis ' + MLANG_(Math.min(iBank, JI(Y0, 12))) + ')', ausYTD.map((a) => '<div style="display:grid;grid-template-columns:170px 1fr 70px;gap:8px;align-items:center;font-size:11.5px;margin:4px 0"><span>' + a[0] + '</span><div style="height:8px;background:#EEF0F3;border-radius:4px"><div style="height:8px;width:' + a[1] / mxA * 100 + '%;background:var(--bronze);border-radius:4px"></div></div><span style="text-align:right">' + te(a[1]) + ' ' + TW() + '</span></div>').join(''), 2) +
        w('Top 5 Kosten ' + M[iIst].kurz + ' gegenüber Vormonat', top5.map((t) => '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--line2);font-size:12px"><span>' + esc(t[0]) + '</span><span><b>' + te(t[1]) + ' ' + TW() + '</b> <span class="' + cls(t[1] - t[2], false) + '">' + sg((t[1] / t[2] - 1) * 100, nf1.format) + ' %</span></span></div>').join('')) +
        '</div>' };
  };

  V.daten = () => {
    const m = md(), d = data();
    const susa = M.filter((x) => x.y === Y0).map((x, n) => { const j = D.idx(x.key); const da = j <= iIst; return '<div style="border:1.5px ' + (da ? 'solid' : 'dashed') + ' #3A5080;border-radius:10px;padding:10px 12px;background:' + (da ? '#1F3052' : 'transparent') + '"><div style="display:flex;justify-content:space-between"><b style="color:#fff;font-size:12px">' + x.lang.split(' ')[0] + '</b><span class="dot" style="background:' + (da ? '#5FA582' : j === iIst + 1 ? '#D4A23A' : '#3A5080') + '"></span></div><div style="font-size:11px;color:#AEB8CC;margin-top:4px">' + (da ? 'importiert, abgestimmt' : j === iIst + 1 ? 'erwartet bis ' + deIso(isoTag(D.HEUTE, 10), true) : 'offen') + '</div></div>'; }).join('');
    const quellen = [['Summen- und Saldenliste', 'Agenda (PDF), DATEV, Excel/CSV', 'monatlich', true, 'SuSa bis ' + M[iIst].lang], ['Einzelbuchungen', 'DATEV-Buchungsstapel (EXTF), Agenda-Buchungsjournal', 'monatlich', m.buchungen, m.buchungen ? 'bis ' + M[iIst].lang + ', ' + sum(Object.values(d.konten).map((k) => sum(Object.values(k.buchungen).map((b) => b.length)))) + ' Buchungen' : 'nicht importiert'], ['Kontoumsätze Bank', 'CAMT.053, MT940; später FinTS/EBICS-Abruf', 'täglich', m.buchungen, m.buchungen ? 'bis ' + deIso(D.HEUTE) + ', ' + d.transaktionen.length + ' Umsätze' : 'nicht importiert'], ['Offene Posten', 'OP-Listen Debitoren und Kreditoren', 'wöchentlich', m.buchungen, m.buchungen ? d.erwartet.length + ' offene Posten' : 'nicht importiert'], ['Obligo (Bestellungen, Eingangsrechnungen)', 'Candis-Export (CSV/Excel), Excel-Vorlage', 'wöchentlich', oblStand().posten.length > 0, oblStand().posten.length ? oblStand().posten.length + ' Belege, ' + (oblStand().quelle ? oblStand().quelle.am.slice(0, 10) : '') : 'nicht importiert'], ['Betriebsdaten', 'CSV aus ERP-Abfragen (SQL)', 'wöchentlich', true, '7 Datenreihen']];
    const darfW = adminHier(m.id), vl = (MST[m.id] && MST[m.id].verlauf) || [];
    const stamm = '<div class="card"><div class="hd"><h2>Stammdaten des Mandanten</h2><span class="small">gelten für alle Ansichten, Berichte und Exporte</span></div><table class="t" style="max-width:720px"><tbody>' +
      [['Name', esc(m.name)], ['Kürzel', m.kurz], ['Branche', esc(m.branche)], ['Branchenpaket', esc(m.paket || '–')], ['Kontokorrentlinie', eur(m.kkLinie)]].map(([k, v]) => '<tr><td class="l" style="width:220px">' + k + '</td><td class="l">' + v + '</td></tr>').join('') +
      '<tr><td class="l"><b>Währung (WKZ)</b></td><td class="l">' + (darfW ? '<select class="sel eingabe' + (vl.length ? ' man' : '') + '" data-chg="wkz" aria-label="Währung des Mandanten" style="max-width:280px">' + Object.entries(WKZ).map(([k, [, n]]) => '<option value="' + k + '"' + (k === m.wkz ? ' selected' : '') + '>' + k + ' · ' + n + '</option>').join('') + '</select>' : '<b>' + m.wkz + '</b> · ' + (WKZ[m.wkz] || [, ''])[1]) + '</td></tr></tbody></table>' +
      '<p class="small" style="margin-top:8px">Alle Beträge dieses Mandanten werden in dieser Währung geführt. Tabellen zeigen sie deshalb ohne Währungszeichen; Kacheln, Texte, Berichte und Exporte nennen die Währung. Ein Wechsel rechnet nichts um: Er ist nur richtig, wenn die importierten Daten in dieser Währung vorliegen.' + (darfW ? '' : ' Ändern kann nur ein Administrator.') + '</p>' +
      (vl.length ? '<div class="small" style="margin-top:6px"><b>Verlauf:</b> Ausgangswert EUR · ' + vl.map((x) => x.am + ' ' + esc(x.wer) + ': ' + x.alt + ' → ' + x.neu).join(' · ') + '</div>' : '') + '</div>';
    return { title: 'Daten und Import', crumb: m.name,
      html: stamm + ustKarte() + persKarte() + persZeitKarte() + '<div class="card" style="background:var(--navy)"><div class="hd"><h2 style="color:#fff">Summen- und Saldenlisten ' + Y0 + '</h2><a class="btn br" href="import.html">SuSa aus Agenda einlesen</a></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px">' + susa + '</div></div>' +
        '<div class="card"><div class="hd"><h2>Datenquellen dieses Mandanten</h2><label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-chk="buchungen"' + (m.buchungen ? ' checked' : '') + '> Demo: Einzelbuchungen und Kontoumsätze vorhanden</label></div><table class="t"><thead><tr><th class="l">Quelle</th><th class="l">Formate</th><th class="l">Rhythmus</th><th class="l">Status</th></tr></thead><tbody>' + quellen.map((q) => '<tr><td class="l"><b>' + q[0] + '</b></td><td class="l">' + q[1] + '</td><td class="l">' + q[2] + '</td><td class="l"><span class="badge ' + (q[3] ? 'gr' : 'gb') + '">' + q[4] + '</span></td></tr>').join('') + '</tbody></table><p class="small">Mit dem Schalter lässt sich zeigen, wie Delta reagiert, wenn nur die SuSa vorliegt: Alle Summen bleiben, der Klick auf einen Wert zeigt dann einen Hinweis statt der einzelnen Buchungen und Zahlungen.</p></div>' +
        '<div class="card"><div class="hd"><h2>Importvorlagen und Standardformate</h2><span class="small">Standardberichte werden direkt gelesen, alles andere über Excel-Vorlagen</span></div><table class="t"><thead><tr><th class="l">Bereich</th><th class="l">Direkt lesbar (Standard)</th><th class="l">Excel-Vorlage</th></tr></thead><tbody>' +
        [['Summen- und Saldenliste', 'Agenda SuSa (PDF, aktiv) · DATEV SuSa (CSV/EXTF)', ['Finanzdaten', 'Blatt SuSa']], ['Einzelbuchungen', 'DATEV-Buchungsstapel (EXTF) · Agenda-Buchungsjournal', ['Finanzdaten', 'Blatt Buchungen']], ['Bankumsätze', 'CAMT.053 · MT940', ['Finanzdaten', 'Blatt Kontoumsaetze']], ['Offene Posten', 'DATEV OPOS · Agenda OP-Liste', ['Finanzdaten', 'Blatt Offene_Posten']], ['Obligo (Bestellungen, Eingangsrechnungen)', 'Candis-Export (CSV/Excel) · Import unter <a href="#/obligo">Obligo</a>', ['Obligo', 'Blatt Obligo']], ['Planung, Personal, Investitionen, Darlehen', '–', ['Planung-Personal', '4 Blätter']], ['Fertigung, Lager, Vertrieb, Energie', 'CSV aus ERP-Abfragen im gleichen Spaltenformat', ['Betriebsdaten', 'Datenreihen, Werte, Kennungen']]]
          .map((r) => '<tr><td class="l"><b>' + r[0] + '</b></td><td class="l">' + r[1] + '</td><td class="l"><a href="vorlagen/Delta-Importvorlage-' + r[2][0] + '.xlsx" download>Delta-Importvorlage-' + r[2][0] + '.xlsx</a> <span class="small">· ' + r[2][1] + '</span></td></tr>').join('') + '</tbody></table><p class="small">Jede Vorlage hat ein Anleitungsblatt, gelbe Eingabezellen, eine Beispielzeile und Auswahllisten. Pflichtspalten sind mit * markiert.</p></div>' +
        '<div class="card"><h2>Kontozuordnung (SKR04 → BWA-Zeile)</h2><p class="small" style="margin:4px 0 0">' + (d.bwa.paket ? 'BWA des Pakets „' + esc(PK().name || '') + '“; in Klammern die Zeile der Standard-BWA, auf die Finanzkennzahlen, Frühwarnung und Bankberichte zugreifen.' : 'Standard-BWA.') + (d.bwa.fehler.length ? ' Die BWA des Pakets passt nicht zum Kontenplan: ' + esc(d.bwa.fehler.slice(0, 3).join('; ')) + '.' : '') + '</p><div class="tbox" style="max-height:360px;overflow:auto;margin-top:8px"><table class="t"><thead><tr><th class="l">Konto</th><th class="l">Bezeichnung</th><th class="l">BWA-Zeile</th><th>Saldo Jan–' + M[iIst].kurz + '</th></tr></thead><tbody>' + Object.values(d.konten).map((k) => '<tr><td class="l">' + k.nr + '</td><td class="l">' + esc(k.name) + '</td><td class="l">' + esc(bwaName(k.bz || k.zeile)) + (k.bz && k.bz !== k.zeile ? ' <span class="small">(' + esc(D.BWA.find((b) => b[0] === k.zeile)[1]) + ')</span>' : '') + '</td><td>' + eur(sum(k.ist.map((v, j) => (M[j].y === Y0 && v ? v : 0)))) + '</td></tr>').join('') + '</tbody></table></div></div>' };
  };

  // ---------- Regelwerk (nur intern: Administrator und Berater) ----------
  // Erzeugt aus dem Code (dokumentation/regelwerk), liegt mit der Anwendung unter regelwerk/ und ist damit nach jeder Übernahme aktuell.
  let RW = null, RWL = false;
  function rwLaden() {
    if (RW || RWL) return; RWL = true;
    fetch('regelwerk/regelwerk.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { RW = j; }, () => { RW = { fehler: true }; }).then(() => { RWL = false; if (/^#\/regelwerk/.test(location.hash)) render(); });
  }
  V.regelwerk = () => {
    rwLaden();
    const tab = S.rwTab || 'regeln', right = pills('rwTab', [['regeln', 'Beurteilungsregeln'], ['kz', 'Kennzahlen'], ['branche', 'Branchenkennzahlen'], ['formeln', 'Formeln'], ['pakete', 'Pakete'], ['annahmen', 'Annahmen'], ['aend', 'Änderungen']], tab);
    const v = (html) => ({ title: 'Regelwerk', crumb: 'Beurteilungsregeln und Formeln von Delta · nur Soll-Ist-IQ intern', right, html });
    if (!RW) return v('<div class="card"><p class="sub">Regelwerk wird geladen …</p></div>');
    if (RW.fehler) return v('<div class="card"><h2>Regelwerk nicht verfügbar</h2><p class="sub">Die Datei regelwerk/regelwerk.json konnte nicht geladen werden.</p></div>');
    const j = RW, ort = Object.fromEntries(j.quellen.map((q) => [q.ref, q.ort]));
    const t = (x) => esc(x == null ? '' : String(x)).replace(/\n/g, '<br>');
    const z = (x) => (x == null || x === '' ? '' : String(x).replace('.', ','));
    const ber = (b) => (b ? z(b[0]) + ' bis ' + z(b[1]) : '');
    const fund = (qs) => ((qs || []).length ? '<span class="fund">' + qs.map((q) => t(ort[q] || q)).join('<br>') + '</span>' : '');
    const td = (inhalt, cls) => '<td class="l' + (cls ? ' ' + cls : '') + '">' + inhalt + '</td>';
    const tabelle = (titel, info, kopf, zeilen, breiten) => '<div class="card"><div class="hd"><h2>' + titel + '</h2><span class="small">' + zeilen.length + (zeilen.length === 1 ? ' Eintrag' : ' Einträge') + '</span></div>' + (info ? '<p class="sub">' + info + '</p>' : '') +
      '<div class="tbox"><table class="t rw"><thead><tr>' + kopf.map((k, i) => '<th class="l" style="width:' + breiten[i] + '%">' + k + '</th>').join('') + '</tr></thead><tbody>' + zeilen.map((r) => '<tr>' + r.join('') + '</tr>').join('') + '</tbody></table></div></div>';
    const iso = j.stand.split('.').reverse().join('-');
    const kopf = '<div class="card rw-kopf"><div class="hd"><h2>Stand ' + j.stand + ' · Fassung ' + j.fassung + '</h2>' +
      (flag('export') ? '<a class="btn" href="regelwerk/Delta-Regelwerk.xlsx?f=' + j.fassung + '" download="Delta-Regelwerk-' + iso + '-' + j.fassung + '.xlsx">' + ico('ber', 14) + 'Excel herunterladen</a>' : '') + '</div>' +
      '<p class="sub"><b>Gültig ist nur die Fassung hier in Delta.</b> Eine heruntergeladene Datei ist ein Abzug und veraltet, sobald Regeln geändert werden. Ihre Fassung steht oben in der Datei und in der Fußzeile; weicht sie von ' + j.fassung + ' ab, ist sie nicht mehr aktuell. Sichtbar nur für Administrator und Berater.</p></div>';
    let html = '';
    if (tab === 'regeln') html = tabelle('Beurteilungsregeln', 'Regeln, nach denen Delta die Lage eines Mandanten einordnet. Ampeln und Segmente sind Prüfanlässe, keine Feststellungen.', ['ID', 'Bereich', 'Regel', 'Bedingung bzw. Schwelle', 'Ergebnis und Folge', 'Gilt für', 'Je Mandant einstellbar', 'Hinweis und Fundstelle'],
      j.regeln.map((r) => [td(t(r.id), 'id'), td(t(r.bereich)), td('<b>' + t(r.titel) + '</b>'), td(t(r.bedingung)), td(t(r.ergebnis)), td(t(r.gilt)), td(t(r.einstellbar) + (r.datenbank ? '<span class="fund">Datenbank: ' + t(r.datenbank) + '</span>' : '')), td(t(r.hinweis) + fund(r.quellen))]), [7, 9, 12, 18, 20, 9, 9, 16]);
    else if (tab === 'kz') html = tabelle('Finanzkennzahlen', 'Für alle Branchenpakete. Zielbereich und Branchenwert sind Standardwerte; Abweichungen je Paket unter „Pakete“.', ['ID', 'Kennzahl', 'Bereich', 'Formel', 'Einheit', 'Richtung', 'Zielbereich', 'Branchenwert', 'Plan', 'Erste Reaktion'],
      j.kennzahlen.map((k) => [td(t(k.id), 'id'), td('<b>' + t(k.name) + '</b><span class="fund">' + t(k.text) + '</span>'), td(t(k.bereich)), td(t(k.formel)), td(t(k.einheit)), td(t(k.richtung)), td(ber(k.ziel), 'nw'), td(z(k.branche)), td(t(z(k.plan))), td(t(k.reaktion))]), [5, 16, 9, 18, 6, 9, 8, 7, 7, 15]);
    else if (tab === 'branche') html = tabelle('Branchenkennzahlen', 'Formeln der Branchenpakete. Plan ist dieselbe Formel auf Planwerten, sofern kein fester Plan angegeben ist.', ['ID', 'Paket', 'Kennzahl', 'Formel in Worten', 'Einheit', 'Richtung', 'Zielbereich', 'Branchenwert', 'Auswertung je', 'Erste Reaktion'],
      j.pakete.flatMap((p) => p.kennzahlen.map((k) => [td(t(k.id), 'id'), td(t(p.name)), td('<b>' + t(k.name) + '</b><span class="fund">' + t(k.text) + '</span>'), td(t(k.worte)), td(t(k.einheit)), td(t(k.richtung)), td(ber(k.ziel), 'nw'), td(z(k.branche)), td(t(k.dimension)), td(t(k.reaktion))])), [5, 10, 16, 20, 6, 9, 8, 7, 9, 10]);
    else if (tab === 'formeln') html = tabelle('Formeln', 'Berechnungen hinter Frühwarnung, Finanzstatus, Liquiditätsvorschau, Stresstest, Kreditauflagen, Risikoinventar, Budgets, Obligo und BWA. Feste Werte stehen zusätzlich unter „Annahmen“.', ['ID', 'Bereich', 'Größe', 'Formel in Worten', 'Einheit', 'Hinweis und Fundstelle'],
      j.bwa.map((b) => [td(t(b.id), 'id'), td('BWA'), td('<b>' + t(b.name) + '</b>'), td(t(b.name + ' = ' + b.formel)), td('Währung'), td('<span class="fund">app/assets/data.js · SUMMEN</span>')])
        .concat(j.formeln.map((f) => [td(t(f.id), 'id'), td(t(f.bereich)), td('<b>' + t(f.name) + '</b>'), td(t(f.formel)), td(t(f.einheit)), td(t(f.hinweis) + fund(f.quellen))])), [9, 13, 16, 34, 8, 20]);
    else if (tab === 'pakete') {
      const regeln = j.pakete.flatMap((p) => { const m = p.mandanten.join(', '), r = [];
        p.nichtAnwendbar.forEach((x) => r.push([p.name, 'Frühwarnung nicht anwendbar', x.name, x.grund, m]));
        p.namen.forEach((x) => r.push([p.name, 'Andere Bezeichnung', x.standard, 'heißt hier „' + x.name + '“', m]));
        if (p.sammel.length) r.push([p.name, 'Sammelkonten', 'Anteil größter Kunde', 'Partner, deren Name einen dieser Teile enthält, zählen zum Umsatz, aber nicht als Kunde: ' + p.sammel.map((x) => '„' + x + '“').join(', '), m]);
        if (!r.length) r.push([p.name, 'Frühwarnung', 'alle Kennzahlen', 'alle Frühwarn-Kennzahlen anwendbar, keine Sammelkonten außer „(Sammel)“', m]);
        (p.bwa || []).forEach((z) => r.push([p.name, z.art, z.name, z.inhalt, m]));
        return r; });
      const werte = j.pakete.flatMap((p) => p.kzAbweichung.map((x) => { const k = j.kennzahlen.find((y) => y.id === x.id) || {}; return [td(t(p.name)), td(t(x.id), 'id'), td(t(k.name || x.id)), td(t(x.name)), td(ber(x.ziel), 'nw'), td(z(x.branche)), td(z(x.plan)), td(t(x.reaktion))]; }));
      html = tabelle('Regeln je Branchenpaket', 'Frühwarnung: Nicht anwendbare Kennzahlen zählen nicht für das Segment, „(Sammel)“ gilt in allen Paketen als Sammelkonto. BWA: Das Paket verfeinert die Standard-BWA; Zeilen mit dem Namen einer Standardzeile haben denselben Wert (Regel BWA-PAKET).', ['Paket', 'Art', 'Betrifft', 'Regel', 'Mustermandanten'], regeln.map((r) => r.map((x, i) => td(i === 0 ? '<b>' + t(x) + '</b>' : t(x)))), [14, 16, 16, 36, 18]) +
        tabelle('Abweichende Werte der Finanzkennzahlen', 'Leere Felder: Standard aus „Kennzahlen“.', ['Paket', 'ID', 'Kennzahl (Standard)', 'Bezeichnung im Paket', 'Zielbereich', 'Branchenwert', 'Plan fest', 'Erste Reaktion'], werte, [12, 6, 14, 16, 9, 8, 7, 28]);
    } else if (tab === 'annahmen') html = tabelle('Annahmen', 'Feste Werte im Code, die Ergebnisse beeinflussen. Vor der Weitergabe eines Ergebnisses mit dem Mandanten abstimmen.', ['ID', 'Wert', 'Bedeutung', 'Wirkt auf', 'Hinweis und Fundstelle'],
      j.annahmen.map((a) => [td(t(a.id), 'id'), td('<b>' + t(a.wert) + '</b>'), td(t(a.bedeutung)), td(t(a.wirkt)), td(t(a.hinweis) + fund(a.quellen))]), [6, 16, 32, 20, 26]);
    else html = tabelle('Änderungen', '', ['Datum', 'Änderung'], j.aenderungen.slice().reverse().map((a) => [td(t(a[0]), 'id'), td(t(a[1]))]), [12, 88]);
    return v(kopf + html);
  };
  V.keinzugriff = () => ({ title: 'Kein Zugriff', crumb: '', html: '<div class="card"><h2>Für diesen Bereich fehlt die Berechtigung</h2><p class="sub">Ihre Rolle „' + U.rollen[ich().rolle].name + '“ hat hier keinen Zugriff. <a href="#/mandanten">Zur Startseite</a></p></div>' });

  V.zugriffe = () => {
    const m = md(), darf = permR('zugriffe') === 2;
    const nutzer = U.benutzer.filter((b) => b.status !== 'deaktiviert' && mandantZugeordnet(b, m.id));
    const zelle = (b, rt) => {
      if (istAdmin(b) || kadminFuer(b, m.id)) return '<td class="l small">Bearbeiten</td>';
      const ab = abwRecht(b, rt, m.id), rv = rollenRecht(b, rt);
      return '<td class="l"><select class="sel zsel' + (ab != null ? ' ov' : '') + '" data-zchg="' + rt + '" data-u="' + b.id + '"' + (darf ? '' : ' disabled') + ' aria-label="' + esc(b.name) + ' ' + FNAME[rt] + '" title="' + (ab != null ? 'Abweichend von der Rolle (Rolle: ' + STUFE[rv] + ')' : 'wie Rolle') + '">' +
        '<option value=""' + (ab == null ? ' selected' : '') + '>wie Rolle: ' + STUFE[rv] + '</option>' + STUFE.map((t, n) => '<option value="' + n + '"' + (ab === n ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></td>';
    };
    const fzelle = (b, f) => {
      if (istAdmin(b) || kadminFuer(b, m.id)) return '<td class="l small">erlaubt</td>';
      const ab = abwFlag(b, f, m.id), rv = !!U.rollen[b.rolle].flags[f];
      return '<td class="l"><select class="sel zsel' + (ab != null ? ' ov' : '') + '" data-zfchg="' + f + '" data-u="' + b.id + '"' + (darf ? '' : ' disabled') + ' aria-label="' + esc(b.name) + '">' +
        '<option value=""' + (ab == null ? ' selected' : '') + '>wie Rolle: ' + (rv ? 'erlaubt' : 'gesperrt') + '</option><option value="1"' + (ab === true ? ' selected' : '') + '>erlaubt</option><option value="0"' + (ab === false ? ' selected' : '') + '>gesperrt</option></select></td>';
    };
    const nAbw = (b) => Object.keys(((U.zugriff || {})[m.id] || {})[b.id] || {}).length + Object.keys(((U.zflags || {})[m.id] || {})[b.id] || {}).length;
    const html = '<div class="hint" style="padding:10px 14px">Die Rolle legt fest, was ein Benutzer standardmäßig sieht. Hier lassen sich für <b>' + esc(m.name) + '</b> einzelne Funktionen je Benutzer zusätzlich freigeben oder sperren. Abweichungen von der Rolle sind bronze umrandet. Rollen selbst werden unter <a href="#/benutzer">Benutzer und Rollen</a> gepflegt.</div>' +
      '<div class="card"><div class="hd"><h2>' + nutzer.length + ' Benutzer mit Zugang zu ' + esc(m.name) + '</h2><span class="small">Änderungen wirken sofort und werden protokolliert</span></div><div class="tbox"><table class="t zmatrix"><thead><tr><th class="l">Funktion</th>' +
      nutzer.map((b) => '<th class="l">' + esc(b.name) + '<div style="font-weight:400;font-size:10px">' + U.rollen[b.rolle].name + (nAbw(b) ? ' · ' + nAbw(b) + ' Abweichung' + (nAbw(b) > 1 ? 'en' : '') : '') + '</div>' + (!istAdmin(b) && !kadminFuer(b, m.id) && nAbw(b) && darf ? '<button class="mini keep" data-act="zreset" data-u="' + b.id + '" style="margin:4px 0 0">auf Rolle zurücksetzen</button>' : '') + (b.id !== U.aktiv && b.status === 'aktiv' ? '<button class="mini keep" data-act="als" data-id="' + b.id + '" style="margin:4px 0 0 0">Ansicht als</button>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
      NAV.filter(([g]) => g).map(([g, it]) => '<tr class="h"><td class="l" colspan="' + (nutzer.length + 1) + '">' + g.charAt(0) + g.slice(1).toLowerCase() + '</td></tr>' + it.filter(([rt]) => !NUR_INTERN[rt] && !FEST_SEITEN[rt]).map(([rt, n]) => '<tr><td class="l">' + n + '</td>' + nutzer.map((b) => zelle(b, rt)).join('') + '</tr>').join('')).join('') +
      '<tr class="h"><td class="l" colspan="' + (nutzer.length + 1) + '">Zusätzliche Rechte</td></tr>' + FLAGS.map(([f, n]) => '<tr><td class="l">' + n + '</td>' + nutzer.map((b) => fzelle(b, f)).join('') + '</tr>').join('') +
      '</tbody></table></div></div>';
    return { title: 'Zugriffe im Mandanten', crumb: esc(m.name) + ' · Funktionen je Benutzer freigeben oder sperren', html };
  };

  V.benutzer = () => {
    const tab = S.admTab || 'user', R = U.rollen, rk = Object.keys(R);
    const anzAdmin = U.benutzer.filter((b) => b.rolle === 'admin' && b.status === 'aktiv').length;
    let html = '';
    if (tab === 'user') {
      // Kanzleien (08.12.2026): der Betreiber sieht seine Benutzer, die Administration anderer Kanzleien und die Benutzer der Muster-Kanzleien;
      // ein Kanzlei-Administrator sieht die Benutzer seiner Kanzlei und die Gäste in seinen Mandanten
      const betr = istAdmin(), eigen = benKanzlei(ich());
      const sichtbar = (b) => (betr ? benKanzlei(b) === BETREIBER || kanzleiObj(benKanzlei(b)).muster || b.kadmin : benKanzlei(b) === eigen || b.mandanten.some((m) => m !== '*' && kanzleiVon(m) === eigen));
      const liste = U.benutzer.filter(sichtbar), mehrK = new Set(liste.map(benKanzlei)).size > 1;
      const darfB = (b) => betr ? (benKanzlei(b) === BETREIBER || kanzleiObj(benKanzlei(b)).muster || b.kadmin) : benKanzlei(b) === eigen;   // Rolle, Status, Mandanten ändern
      const mfuer = (b) => kzlMandanten(betr ? benKanzlei(b) : eigen);   // zuordenbare Mandanten (Gäste: die der eigenen Kanzlei)
      const rollenFuer = (b) => rk.filter((k) => k !== 'admin' || (betr && benKanzlei(b) === BETREIBER));
      html = '<div class="card"><div class="hd"><h2>' + liste.length + ' Benutzer</h2><span class="small">' + (betr ? 'Ihre Kanzlei, Administration anderer Kanzleien und Muster-Kanzleien' : esc(kanzleiObj(eigen).name) + ' und Gäste in Ihren Mandanten') + ' · Änderungen wirken sofort und werden protokolliert</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Name</th>' + (mehrK ? '<th class="l">Kanzlei</th>' : '') + '<th class="l">Rolle</th><th class="l">Mandanten</th><th class="l" title="Verwaltet Mandanten und Benutzer der eigenen Kanzlei">Kanzlei-Admin</th><th class="l" title="Mustermandanten für Präsentationen sehen">Muster</th><th class="l">Status</th><th class="l">2FA</th><th class="l">Zuletzt</th><th class="l"></th></tr></thead><tbody>' +
        liste.map((b) => { const gast = benKanzlei(b) !== (betr ? benKanzlei(b) : eigen), ed = darfB(b) && b.id !== U.aktiv, fremdKadmin = betr && benKanzlei(b) !== BETREIBER && !kanzleiObj(benKanzlei(b)).muster;
          return '<tr><td class="l"><b>' + esc(b.name) + '</b>' + (gast ? ' <span class="badge gb">Gast</span>' : '') + '<div class="small">' + esc(b.mail) + '</div></td>' + (mehrK ? '<td class="l small">' + esc(kanzleiObj(benKanzlei(b)).name) + '</td>' : '') +
          '<td class="l">' + (!ed || fremdKadmin ? esc(R[b.rolle].name) + (b.id === U.aktiv ? ' <span class="small">(Sie)</span>' : '') : '<select class="sel" data-uchg="rolle" data-id="' + b.id + '" aria-label="Rolle">' + rollenFuer(b).map((k) => '<option value="' + k + '"' + (k === b.rolle ? ' selected' : '') + '>' + R[k].name + '</option>').join('') + '</select>') + '</td>' +
          '<td class="l">' + (b.rolle === 'admin' || b.mandanten.includes('*') || b.kadmin ? '<span class="small">alle der Kanzlei</span>' : (istPraes(b) ? '<span class="small">alle Mustermandanten</span>' : '') + (fremdKadmin ? '<span class="small">–</span>' : mfuer(b).filter((m) => !(istPraes(b) && m.muster)).map((m) => '<label class="small" style="display:flex;gap:5px;align-items:center;white-space:nowrap"><input type="checkbox" data-mchk="' + m.id + '" data-id="' + b.id + '"' + (b.mandanten.includes(m.id) ? ' checked' : '') + (ed || gast ? '' : ' disabled') + '>' + esc(m.name) + '</label>').join(''))) + '</td>' +
          '<td class="l">' + (benKanzlei(b) === BETREIBER ? '<span class="small">' + (istAdmin(b) ? 'Betreiber' : '–') + '</span>' : '<label class="small" style="display:flex;gap:5px;align-items:center"><input type="checkbox" data-ukadmin="' + b.id + '"' + (b.kadmin ? ' checked' : '') + (ed && !gast ? '' : ' disabled') + '>' + (b.kadmin ? 'ja' : 'nein') + '</label>') + '</td>' +
          '<td class="l"><label class="small" style="display:flex;gap:5px;align-items:center" title="' + (istAdmin(b) || istPraes(b) ? 'Fest mit der Rolle verbunden' : 'Mustermandanten für Präsentationen sehen') + '"><input type="checkbox" data-umuster="' + b.id + '"' + (siehtMuster(b) ? ' checked' : '') + (istAdmin(b) || istPraes(b) || !betr ? ' disabled' : '') + '>' + (istAdmin(b) || istPraes(b) ? 'fest' : 'sehen') + '</label></td>' +
          '<td class="l"><span class="badge ' + ({ aktiv: 'gr', eingeladen: 'gb', deaktiviert: 'gy' }[b.status]) + '">' + b.status + '</span></td><td class="l">' + (b.mfa ? '<span class="badge gr">an</span>' : '<span class="badge gy">aus</span>') + '</td><td class="l small">' + b.zuletzt + '</td>' +
          '<td class="l" style="white-space:nowrap">' + (b.id === U.aktiv ? '' : (b.status === 'aktiv' ? '<button class="btn gh keep" data-act="als" data-id="' + b.id + '">Ansicht als</button>' + (ed ? ' <button class="btn gh keep" data-act="ustatus" data-id="' + b.id + '" data-v="deaktiviert">Deaktivieren</button>' : '') : !ed ? '' : b.status === 'eingeladen' ? '<button class="btn gh keep" data-act="ustatus" data-id="' + b.id + '" data-v="aktiv">Einladung annehmen (Demo)</button>' : '<button class="btn gh keep" data-act="ustatus" data-id="' + b.id + '" data-v="aktiv">Aktivieren</button>')) + '</td></tr>'; }).join('') + '</tbody></table></div></div>' +
        '<div class="card"><h2>Benutzer einladen</h2><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:10px"><label class="small">Name<br><input class="search" id="inv-name" placeholder="Vorname Nachname"></label><label class="small">E-Mail<br><input class="search" id="inv-mail" type="email" placeholder="name@firma.de"></label>' +
        (betr ? '<label class="small">Kanzlei<br><select class="sel" id="inv-k">' + KZL().filter((k) => k.betreiber || k.muster).map((k) => '<option value="' + k.id + '">' + esc(k.name) + '</option>').join('') + '</select></label>' : '') +
        '<label class="small">Rolle<br><select class="sel" id="inv-rolle">' + rk.filter((k) => k !== 'admin' || betr).map((k) => '<option value="' + k + '"' + (k === 'gf' ? ' selected' : '') + '>' + R[k].name + '</option>').join('') + '</select></label>' +
        '<span class="small" style="display:flex;flex-direction:column;gap:3px">Mandanten' + (betr ? KZL().filter((k) => k.betreiber || k.muster) : [kanzleiObj(eigen)]).map((k) => (betr ? '<span style="font-weight:600;margin-top:4px">' + esc(k.name) + '</span>' : '') + kzlMandanten(k.id).map((m) => '<label style="display:flex;gap:5px"><input type="checkbox" class="inv-m" value="' + m.id + '"' + (m.id === S.mandant ? ' checked' : '') + '>' + esc(m.name) + '</label>').join('')).join('') + '</span><button class="btn keep" data-act="invite">Einladung senden</button></div><p class="small" id="inv-msg">Die Person erhält eine E-Mail mit Link, legt ihr Passwort selbst fest und richtet die Zwei-Faktor-Anmeldung ein.' + (betr ? ' Die Administration einer anderen Kanzlei lädt ihre Benutzer selbst ein; neue Kanzleien unter <a href="#/kanzleien">Kanzleien</a>.' : '') + '</p></div>';
    } else if (tab === 'rollen') {
      const sel = (k, rt) => '<select class="sel" data-rchg="' + rt + '" data-r="' + k + '"' + (R[k].fest || !istAdmin() ? ' disabled' : '') + ' aria-label="' + R[k].name + ' ' + FNAME[rt] + '" style="min-width:110px">' + STUFE.map((t, n) => '<option value="' + n + '"' + ((R[k].rechte[rt] || 0) === n ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
      html = '<div class="card"><div class="hd"><h2>Rollen als Vorlagen je Funktion</h2><span class="small">Kein Zugriff blendet die Funktion aus · Lesen zeigt sie ohne Bearbeitung · Abweichungen je Benutzer und Mandant unter <a href="#/zugriffe">Zugriffe im Mandanten</a></span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Funktion</th>' + rk.map((k) => '<th class="l" style="min-width:130px">' + R[k].name + '<div style="font-weight:400;font-size:10px">' + U.benutzer.filter((b) => b.rolle === k).length + ' Benutzer</div></th>').join('') + '</tr></thead><tbody>' +
        NAV.filter(([g]) => g).map(([g, it]) => '<tr class="h"><td class="l" colspan="' + (rk.length + 1) + '">' + g.charAt(0) + g.slice(1).toLowerCase() + '</td></tr>' + it.filter(([rt]) => !NUR_INTERN[rt] && !FEST_SEITEN[rt]).map(([rt, n]) => '<tr><td class="l">' + n + '</td>' + rk.map((k) => '<td class="l">' + sel(k, rt) + '</td>').join('') + '</tr>').join('')).join('') +
        '<tr class="h"><td class="l" colspan="' + (rk.length + 1) + '">Zusätzliche Rechte</td></tr>' +
        FLAGS.map(([f, n]) => '<tr><td class="l">' + n + '</td>' + rk.map((k) => '<td class="l"><input type="checkbox" data-fchg="' + f + '" data-r="' + k + '"' + (R[k].flags[f] ? ' checked' : '') + (R[k].fest || !istAdmin() ? ' disabled' : '') + ' aria-label="' + n + '"></td>').join('') + '</tr>').join('') +
        '<tr><td class="l small">Beschreibung</td>' + rk.map((k) => '<td class="l small">' + R[k].beschr + '</td>').join('') + '</tr></tbody></table></div></div>' +
        (istAdmin() ? '<div class="card"><h2>Neue Rolle</h2><div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;margin-top:8px"><label class="small">Name<br><input class="search" id="rn-name" placeholder="z. B. Controller Mandant"></label><label class="small">Rechte übernehmen von<br><select class="sel" id="rn-von">' + rk.map((k) => '<option value="' + k + '">' + R[k].name + '</option>').join('') + '</select></label><button class="btn keep" data-act="rolleneu">Rolle anlegen</button></div></div>' : '<div class="hint">Rollen sind gemeinsame Vorlagen für alle Kanzleien; sie pflegt der Betreiber. Abweichungen je Benutzer und Mandant legen Sie unter <a href="#/zugriffe">Zugriffe im Mandanten</a> fest.</div>');
    } else {
      // Protokoll je Kanzlei: der Betreiber sieht seine Einträge und die der Muster-Kanzleien, eine Kanzlei nur ihre eigenen
      const eigenL = benKanzlei(ich()), logOk = (l) => (istAdmin() ? !l[3] || l[3] === BETREIBER || kanzleiObj(l[3]).muster : l[3] === eigenL);
      html = '<div class="card"><div class="hd"><h2>Änderungsprotokoll</h2>' + (istAdmin() ? '<button class="btn gh keep" data-act="ureset">Musterdaten wiederherstellen</button>' : '') + '</div><table class="t"><thead><tr><th class="l">Zeitpunkt</th><th class="l">Benutzer</th><th class="l">Aktion</th></tr></thead><tbody>' + U.log.filter(logOk).slice(0, 200).map((l) => '<tr><td class="l small">' + l[0] + '</td><td class="l">' + esc(l[1]) + '</td><td class="l">' + esc(l[2]) + '</td></tr>').join('') + '</tbody></table></div>';
    }
    html += '<div class="hint" style="margin-top:4px"><strong>Prototyp:</strong> Benutzer und Rechte werden hier nur im Browser simuliert und gespeichert. Für den Echtbetrieb braucht Delta eine Anmeldung mit Prüfung auf dem Server (z. B. Supabase Auth mit Zeilenrechten je Mandant oder Netlify Identity mit Functions). Erst dann sind die Rechte tatsächlich geschützt. ' + (anzAdmin < 2 ? 'Es gibt nur einen aktiven Administrator. Ein zweiter als Vertretung ist sinnvoll.' : '') + '</div>';
    return { title: 'Benutzer und Rollen', crumb: istAdmin() ? 'Zugänge für Soll-Ist-IQ, Kanzleien, Mandanten und Banken' : esc(kanzleiObj(benKanzlei(ich())).name) + ' · Zugänge für die Kanzlei, Mandanten und Banken', right: pills('admTab', [['user', 'Benutzer'], ['rollen', 'Rollen und Rechte'], ['log', 'Protokoll']], tab), html };
  };


  // ---------- Kanzleien (Vorgabe 08.12.2026) ----------
  // Betreiber: alle Kanzleien mit Zahl der Mandanten und Benutzer (ohne Namen der Mandanten), neue Kanzlei mit erster Administratorin.
  // Kanzlei-Administrator: eigene Kanzlei mit Mandanten und Benutzern, Gäste anderer Kanzleien, befristeter Support-Zugriff für Soll-Ist-IQ.
  const kzlMandanten = (k) => D.MANDANTEN.filter((m) => (m.kanzlei || BETREIBER) === k);
  const kzlBenutzer = (k) => U.benutzer.filter((b) => benKanzlei(b) === k && b.status !== 'deaktiviert');
  const kzlAdmins = (k) => kzlBenutzer(k).filter((b) => (k === BETREIBER ? istAdmin(b) : b.kadmin));
  const zeitTxt = (iso) => { const d = new Date(iso); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); };
  const supportAktiv = (x) => !x.ende && x.bis > isoJetzt();
  const supportStand = (x) => (x.ende ? '<span class="badge gy">beendet ' + esc(x.ende) + '</span>' : supportAktiv(x) ? '<span class="badge wn">aktiv bis ' + zeitTxt(x.bis) + '</span>' : '<span class="badge gy">abgelaufen ' + zeitTxt(x.bis) + '</span>');
  const gaeste = (k) => U.benutzer.filter((b) => benKanzlei(b) !== k && b.mandanten.some((m) => m !== '*' && kanzleiVon(m) === k));
  const kzlBadge = (k) => (k.betreiber ? ' <span class="badge gb">Betreiber</span>' : '') + (k.muster ? ' <span class="badge gy">Muster</span>' : '');
  V.kanzleien = () => {
    const betr = istAdmin(), eigen = benKanzlei(ich()), K = kanzleiObj(eigen), ART = D.KANZLEI_ART;
    let html = '';
    if (betr) {
      const ks = KZL();
      html += '<div class="card"><div class="hd"><h2>' + ks.length + ' Kanzleien</h2><span class="small">Jede Kanzlei verwaltet ihre Mandanten und Benutzer selbst</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Kanzlei</th><th class="l">Art</th><th class="l">Ort</th><th>Mandanten</th><th>Benutzer</th><th class="l">Administration</th><th class="l">Support für Soll-Ist-IQ</th></tr></thead><tbody>' +
        ks.map((k) => { const sup = (U.support || []).filter((x) => x.kanzlei === k.id && supportAktiv(x)).length;
          return '<tr><td class="l"><b>' + esc(k.name) + '</b>' + kzlBadge(k) + '</td><td class="l">' + esc(ART[k.art] || k.art) + '</td><td class="l">' + esc(k.ort || '–') + '</td><td>' + kzlMandanten(k.id).length + '</td><td>' + kzlBenutzer(k.id).length + '</td>' +
            '<td class="l small">' + (kzlAdmins(k.id).map((b) => esc(b.name) + (b.status === 'eingeladen' ? ' (eingeladen)' : '')).join(', ') || '<span class="neg">keine</span>') + '</td><td class="l small">' + (k.betreiber ? '–' : sup ? sup + ' aktiv' : 'keiner') + '</td></tr>'; }).join('') +
        '</tbody></table></div><p class="small" style="margin-top:8px">Mandanten anderer Kanzleien sieht der Betreiber nicht, weder Zahlen noch Namen. Zugang hat er nur als Gast, den die Kanzlei einem Mandanten zuordnet, oder mit einem befristeten Support-Zugriff, den die Kanzlei erteilt. Ausnahme im Prototyp: Mustermandanten für Präsentationen.</p></div>' +
        '<div class="card"><h2>Kanzlei anlegen</h2><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:10px">' +
        '<label class="small">Name der Kanzlei<br><input class="search" id="kz-name" placeholder="z. B. Steuerberatung Muster mbB" style="width:260px"></label>' +
        '<label class="small">Art<br><select class="sel" id="kz-art">' + Object.entries(ART).filter(([a]) => a !== 'beratung').map(([a, n]) => '<option value="' + a + '">' + n + '</option>').join('') + '<option value="beratung">' + ART.beratung + '</option></select></label>' +
        '<label class="small">Ort<br><input class="search" id="kz-ort" placeholder="Ort" style="width:130px"></label>' +
        '<label class="small">Erste Administratorin oder erster Administrator<br><input class="search" id="kz-an" placeholder="Vorname Nachname"></label>' +
        '<label class="small">E-Mail<br><input class="search" id="kz-am" type="email" placeholder="name@kanzlei.de"></label><button class="btn keep" data-act="kzlneu">Kanzlei anlegen und einladen</button></div>' +
        '<p class="small" id="kz-msg">Die Administration der Kanzlei legt danach ihre Mandanten und Benutzer selbst an. Für Kanzleien braucht es einen Vertrag zur Auftragsverarbeitung und eine Verschwiegenheitsvereinbarung in Textform.</p></div>';
    }
    // Eigene Kanzlei
    const ms = kzlMandanten(eigen), bs = kzlBenutzer(eigen);
    html += '<div class="card"><div class="hd"><h2>' + (betr ? 'Ihre Kanzlei: ' : '') + esc(K.name) + kzlBadge(K) + '</h2><span class="small">' + esc(ART[K.art] || '') + (K.ort ? ' · ' + esc(K.ort) : '') + ' · ' + ms.length + ' Mandanten · ' + bs.length + ' Benutzer</span></div>' +
      '<div class="tbox"><table class="t"><thead><tr><th class="l">Mandant</th><th class="l">Branchenpaket</th><th class="l">Benutzer der Kanzlei</th><th class="l">Benutzer des Mandanten</th><th class="l">Gäste</th></tr></thead><tbody>' +
      ms.map((m) => { const zu = U.benutzer.filter((b) => b.status !== 'deaktiviert' && mandantZugeordnet(b, m.id)), kz = zu.filter((b) => benKanzlei(b) === eigen && (b.mandanten.includes('*') || b.kadmin || ['berater', 'admin'].includes(b.rolle))), ma = zu.filter((b) => benKanzlei(b) === eigen && !kz.includes(b)), ga = zu.filter((b) => benKanzlei(b) !== eigen);
        return '<tr><td class="l"><b class="click" data-act="rmand" data-v="' + m.id + '">' + esc(m.name) + '</b>' + (m.muster ? ' <span class="badge gy">Muster</span>' : '') + '</td><td class="l">' + esc(m.paket || '–') + '</td><td class="l small">' + (kz.map((b) => esc(b.name)).join(', ') || '–') + '</td><td class="l small">' + (ma.map((b) => esc(b.name)).join(', ') || '–') + '</td><td class="l small">' + (ga.map((b) => esc(b.name) + ' (' + esc(kanzleiObj(benKanzlei(b)).name) + ')').join(', ') || '–') + '</td></tr>'; }).join('') +
      (ms.length ? '' : '<tr><td class="l small" colspan="5">Noch keine Mandanten. Neue Mandanten legt die Administration der Kanzlei unter „Mandanten“ an.</td></tr>') + '</tbody></table></div>' +
      '<p class="small" style="margin-top:8px">Benutzer, Rollen und Mandanten je Benutzer unter <a href="#/benutzer">Benutzer und Rollen</a>.</p></div>';
    if (!K.betreiber) {
      // Gäste anderer Kanzleien
      const gs = gaeste(eigen);
      html += '<div class="card"><div class="hd"><h2>Gäste</h2><span class="small">Benutzer anderer Kanzleien, z. B. Soll-Ist-IQ, in einzelnen Mandanten</span></div>' +
        (gs.length ? '<table class="t"><thead><tr><th class="l">Gast</th><th class="l">Kanzlei</th><th class="l">Rolle</th><th class="l">Mandanten</th><th class="l"></th></tr></thead><tbody>' + gs.map((b) => '<tr><td class="l">' + esc(b.name) + '<div class="small">' + esc(b.mail) + '</div></td><td class="l">' + esc(kanzleiObj(benKanzlei(b)).name) + '</td><td class="l">' + esc(U.rollen[b.rolle].name) + '</td><td class="l small">' +
          b.mandanten.filter((m) => m !== '*' && kanzleiVon(m) === eigen).map((m) => esc(mandObj(m).name) + ' <button class="mini keep" data-act="gastweg" data-u="' + b.id + '" data-m="' + m + '" title="Gastzugang entfernen">entfernen</button>').join('<br>') + '</td><td></td></tr>').join('') + '</tbody></table>' : '<p class="small">Keine Gäste.</p>') +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:10px"><label class="small">E-Mail des Gasts<br><input class="search" id="ga-mail" type="email" placeholder="name@sollistiq.com"></label><label class="small">Mandant<br><select class="sel" id="ga-m">' + ms.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') + '</select></label><button class="btn gh keep" data-act="gastneu">Als Gast zuordnen</button></div>' +
        '<p class="small" id="ga-msg">Der Gast arbeitet im Mandanten mit seiner Rolle. Benutzer anderer Kanzleien sind für Sie nur sichtbar, wenn sie Gast in einem Ihrer Mandanten sind.</p></div>';
      // Support-Zugriff
      const sp = (U.support || []).filter((x) => x.kanzlei === eigen).slice().reverse();
      html += '<div class="card"><div class="hd"><h2>Support-Zugriff für Soll-Ist-IQ</h2><span class="small">befristet, höchstens 14 Tage, nur lesen</span></div>' +
        '<p class="sub" style="margin:0 0 10px">Soll-Ist-IQ betreibt Delta, sieht Ihre Mandanten aber nur, wenn Sie es erlauben: befristet, nur lesen, ohne Befunde, ohne Gehälter und ohne Einzelbuchungen. Erteilen und Beenden stehen im Protokoll.</p>' +
        (sp.length ? '<table class="t"><thead><tr><th class="l">Benutzer</th><th class="l">Mandant</th><th class="l">Grund</th><th class="l">Erteilt</th><th class="l">Stand</th><th class="l"></th></tr></thead><tbody>' + sp.map((x) => { const b = U.benutzer.find((y) => y.id === x.ben) || { name: '?' };
          return '<tr><td class="l">' + esc(b.name) + '</td><td class="l">' + (x.mandant ? esc(mandObj(x.mandant).name) : 'alle Mandanten der Kanzlei') + '</td><td class="l small" style="white-space:normal">' + esc(x.grund) + '</td><td class="l small">' + esc(x.am) + ' · ' + esc(x.von) + '</td><td class="l">' + supportStand(x) + '</td><td class="l">' + (supportAktiv(x) ? '<button class="btn gh keep" data-act="supende" data-id="' + x.id + '">Beenden</button>' : '') + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="small">Bisher kein Support-Zugriff.</p>') +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:12px"><label class="small">E-Mail bei Soll-Ist-IQ<br><input class="search" id="sp-mail" type="email" placeholder="name@sollistiq.com"></label>' +
        '<label class="small">Mandant<br><select class="sel" id="sp-m"><option value="">alle Mandanten der Kanzlei</option>' + ms.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('') + '</select></label>' +
        '<label class="small">Dauer<br><select class="sel" id="sp-t">' + [1, 3, 7, 14].map((t) => '<option value="' + t + '"' + (t === 3 ? ' selected' : '') + '>' + t + (t === 1 ? ' Tag' : ' Tage') + '</option>').join('') + '</select></label>' +
        '<label class="small">Grund<br><input class="search" id="sp-g" placeholder="z. B. Import der SuSa prüfen" style="width:240px"></label><button class="btn keep" data-act="supneu">Zugriff erteilen</button></div><p class="small" id="sp-msg"></p></div>';
    }
    return { title: 'Kanzleien', crumb: betr ? 'Betreiber Soll-Ist-IQ · Kanzleien, Administration und Support' : esc(K.name) + ' · Mandanten, Gäste und Support', html };
  };
  function kanzleiAktion(a, el) {
    const msg = (id, t, ok) => { const x = document.getElementById(id); if (x) x.innerHTML = '<span class="' + (ok ? 'pos' : 'neg') + '">' + t + '</span>'; };
    const wert = (id) => ((document.getElementById(id) || {}).value || '').trim(), mailOk = (m) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m);
    if (a === 'kzlneu') {
      if (!istAdmin()) return true;
      const n = wert('kz-name'), art = wert('kz-art'), ort = wert('kz-ort'), an = wert('kz-an'), am = wert('kz-am');
      if (!n || !an || !mailOk(am)) { msg('kz-msg', 'Bitte Name der Kanzlei, Name und gültige E-Mail der Administration angeben.'); return true; }
      if (KZL().some((k) => k.name.toLowerCase() === n.toLowerCase())) { msg('kz-msg', 'Diese Kanzlei gibt es schon.'); return true; }
      if (U.benutzer.some((b) => b.mail.toLowerCase() === am.toLowerCase())) { msg('kz-msg', 'Diese E-Mail ist schon angelegt.'); return true; }
      const id = 'k' + Date.now(), kurz = n.split(/\s+/).filter((w) => /^[A-ZÄÖÜ]/.test(w)).map((w) => w[0]).join('').slice(0, 4) || 'K';
      U.kanzleien = U.kanzleien || []; U.kanzleien.push({ id, name: n, kurz, art, ort, angelegt: jetzt() });
      U.benutzer.push({ id: 'u' + Date.now(), name: an, mail: am, rolle: 'berater', kanzlei: id, kadmin: true, mandanten: ['*'], status: 'eingeladen', mfa: false, zuletzt: '–' });
      protokoll('Kanzlei „' + n + '“ angelegt, ' + an + ' als Administration eingeladen'); render(); return true;
    }
    const eigen = benKanzlei(ich());
    if (!istKadmin() || kanzleiObj(eigen).betreiber) return false;
    if (a === 'gastneu') {
      const mail = wert('ga-mail'), m = wert('ga-m'), b = U.benutzer.find((x) => x.mail.toLowerCase() === mail.toLowerCase() && x.status === 'aktiv');
      if (!m || kanzleiVon(m) !== eigen) return true;
      if (!b) { msg('ga-msg', 'Kein aktiver Benutzer mit dieser E-Mail-Adresse.'); return true; }
      if (benKanzlei(b) === eigen) { msg('ga-msg', esc(b.name) + ' gehört zu Ihrer Kanzlei; die Mandanten ordnen Sie unter „Benutzer und Rollen“ zu.'); return true; }
      if (!b.mandanten.includes(m)) b.mandanten.push(m);
      protokoll(b.name + ' (' + kanzleiObj(benKanzlei(b)).name + ') als Gast in ' + mandObj(m).name); render(); return true;
    }
    if (a === 'gastweg') {
      const b = U.benutzer.find((x) => x.id === el.dataset.u), m = el.dataset.m; if (!b || kanzleiVon(m) !== eigen) return true;
      b.mandanten = b.mandanten.filter((x) => x !== m); protokoll('Gastzugang von ' + b.name + ' für ' + mandObj(m).name + ' entfernt'); render(); return true;
    }
    if (a === 'supneu') {
      const mail = wert('sp-mail'), m = wert('sp-m'), t = Math.min(14, Math.max(1, +wert('sp-t') || 3)), g = wert('sp-g');
      const b = U.benutzer.find((x) => x.mail.toLowerCase() === mail.toLowerCase() && x.status === 'aktiv' && benKanzlei(x) === BETREIBER);
      if (!b) { msg('sp-msg', 'Kein aktiver Benutzer von Soll-Ist-IQ mit dieser E-Mail-Adresse.'); return true; }
      if (!g) { msg('sp-msg', 'Bitte einen Grund angeben.'); return true; }
      if (m && kanzleiVon(m) !== eigen) return true;
      const bis = new Date(Date.now() + t * 864e5).toISOString();
      U.support = U.support || []; U.support.push({ id: 's' + Date.now(), kanzlei: eigen, mandant: m || null, ben: b.id, grund: g, bis, von: ich().name, am: jetzt(), ende: null });
      protokoll('Support-Zugriff für ' + b.name + ' (Soll-Ist-IQ) erteilt: ' + (m ? mandObj(m).name : 'alle Mandanten der Kanzlei') + ', nur lesen, bis ' + zeitTxt(bis) + ', Grund: ' + g); render(); return true;
    }
    if (a === 'supende') {
      const x = (U.support || []).find((y) => y.id === el.dataset.id && y.kanzlei === eigen); if (!x || !supportAktiv(x)) return true;
      x.ende = jetzt(); protokoll('Support-Zugriff für ' + ((U.benutzer.find((y) => y.id === x.ben) || {}).name || '?') + ' beendet'); render(); return true;
    }
    return false;
  }

  // ---------- Budgets und Freigaben ----------
  // Struktur: Budgets je KOST1 (Kostenstelle, Filiale, Bereich) und KOST2 (Projekt, Warengruppe, Baustelle), darunter Kostenarten.
  // Ist aus Buchungen mit KOST1/KOST2, zugesagt = offene Bestellungen aus dem ERP plus in Delta freigegebene Anfragen.
  // Kostenarten und Bezeichnungen kommen aus dem Branchenpaket (pakete.js, budget), die Musterbudgets je Mandant aus budgetdaten.js.
  const BDATEN = window.DELTA_BUDGETS || {};
  const BM = (m) => BDATEN[m || S.mandant] || null;
  const hatBudgets = (m) => !!BM(m);
  const PKB = () => PK().budget || (((window.DELTA_PAKETE || {}).PAKETE || {}).metall || {}).budget || { kst: ['Kostenstelle', 'Kostenstellen'], proj: ['Projekt', 'Projekte'], ka: {} };
  const KA = () => Object.fromEntries(Object.entries(PKB().ka).map(([k, v]) => [k, v[0]]));
  const kaKonto = (ka) => (PKB().ka[ka] || [])[1] || '6300';
  const kaLiq = (ka) => (PKB().ka[ka] || [])[2] || 'betrieb';
  const BA = (art, mehr) => (PKB()[art === 'proj' ? 'proj' : 'kst'] || [])[mehr ? 1 : 0];
  const BD = (m) => (BM(m) || {}).budgets || [];
  const BEST = (m) => (BM(m) || {}).bestell || [];
  // ---------- Anlagen zu Anfragen (Angebote, Kostenvoranschläge) ----------
  // Dateien über die Datenschicht (DeltaDaten.anlagen), Beschreibung bei der Anfrage. Löschen nur bis zur ersten Entscheidung.
  const ANL_ART = { angebot: 'Angebot', kostenvoranschlag: 'Kostenvoranschlag', sonstiges: 'Sonstiges' };
  const ANL_ACCEPT = '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png';
  const kb = (n) => (n >= 1048576 ? nf1.format(n / 1048576) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const angebotNoetig = (a) => BS().regeln.angebot >= 0 && a.betrag >= BS().regeln.angebot;
  const hatAngebot = (a) => (a.anlagen || []).some((x) => x.art !== 'sonstiges');
  const darfAnlage = () => permR('budgets') === 2;
  const darfAnlageLoeschen = (a, x) => darfAnlage() && !a.schritte.length && (x.vonId === ich().id || adminHier());
  const anlTyp = (t) => (t === 'application/pdf' ? 'PDF' : t === 'image/png' ? 'PNG' : 'JPG');
  let ANL_NEU = [], ANL_URL = null;

  // Kleine PDF-Datei für die Musteranlagen (Helvetica, WinAnsi), damit die Vorschau ohne Upload funktioniert
  function musterPdf(z) {
    const BR = { '.': 278, ',': 278, ' ': 278, '€': 556, '%': 889, '(': 333, ')': 333 };
    const breite = (t, gr) => [...t].reduce((a, c) => a + (BR[c] || 556), 0) * gr / 1000;
    const kod = (t) => [...t].map((c) => { const n = c === '€' ? 128 : c === '–' ? 150 : c.charCodeAt(0); return c === '(' || c === ')' || c === '\\' ? '\\' + c : n > 126 ? '\\' + n.toString(8) : c; }).join('');
    const inhalt = '0.09 0.15 0.25 RG 1.2 w 56 770 m 539 770 l S\n' + z.map((l) => 'BT /F' + (l.f || 1) + ' ' + (l.gr || 10) + ' Tf ' + (l.r ? (l.x - breite(l.t, l.gr || 10)).toFixed(1) : l.x || 56) + ' ' + l.y + ' Td (' + kod(l.t) + ') Tj ET').join('\n');
    const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      '<< /Length ' + inhalt.length + ' >>\nstream\n' + inhalt + '\nendstream'];
    let pdf = '%PDF-1.4\n'; const off = [];
    obj.forEach((o, i) => { off.push(pdf.length); pdf += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    const x = pdf.length;
    return pdf + 'xref\n0 ' + (obj.length + 1) + '\n0000000000 65535 f \n' + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (obj.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n';
  }
  const angebotZeilen = (firma, nr, datum, an, pos, lieferung, ust) => {
    const z = [{ t: firma, f: 2, gr: 15, y: 785 }, { t: 'Angebot ' + nr, f: 2, gr: 12, y: 735 }, { t: datum, y: 735, x: 539, r: 1 },
      { t: 'An: ' + an, y: 712 }, { t: 'Pos.', f: 2, y: 672 }, { t: 'Bezeichnung', f: 2, y: 672, x: 90 }, { t: 'Betrag netto', f: 2, y: 672, x: 539, r: 1 }];
    const e2 = (v) => nf2.format(v) + ' €';
    let y = 652, s = 0;
    pos.forEach(([txt, v], i) => { z.push({ t: String(i + 1), y }, { t: txt, y, x: 90 }, { t: e2(v), y, x: 539, r: 1 }); s += v; y -= 18; });
    y -= 8;
    const u = ust == null ? 19 : ust;
    (u ? [['Summe netto', s, 2], ['zzgl. ' + u + ' % USt', s * u / 100, 1], ['Gesamt brutto', s * (1 + u / 100), 2]] : [['Summe netto', s, 2], ['Steuerschuldnerschaft des Leistungsempfängers (§ 13b UStG)', 0, 1], ['Rechnungsbetrag', s, 2]]).forEach(([t, v, f]) => { z.push({ t, y, x: 330, f }, { t: e2(v), y, x: 539, r: 1, f }); y -= 18; });
    z.push({ t: lieferung, y: y - 20 }, { t: 'Gültig 30 Tage. Es gelten unsere Liefer- und Zahlungsbedingungen.', y: y - 38 },
      { t: 'Musterdatei für den Delta-Prototyp. Firma und Angaben sind fiktiv.', gr: 8, y: 60 });
    return z;
  };
  const ANL_MUSTER = Object.entries(BDATEN).flatMap(([m, x]) => (x.anlagen || []).map((y) => ({ m, anfrage: y.anfrage, id: y.id, name: y.name, typ: 'application/pdf', art: y.art, von: y.von, vonId: '', am: y.am, muster: true,
    zeilen: angebotZeilen(y.firma, y.nr, y.ort, y.an, y.pos, y.lieferung, y.ust) })));
  ANL_MUSTER.forEach((x) => { x.groesse = musterPdf(x.zeilen).length; });

  function anlagenListe(a) {
    const xs = a.anlagen || [], fehlt = angebotNoetig(a) && !hatAngebot(a);
    return '<div class="anl-liste">' + xs.map((x) => '<button class="anl" data-act="anlzeig" data-a="' + a.id + '" data-id="' + esc(x.id) + '" title="' + ANL_ART[x.art] + ' · ' + anlTyp(x.typ) + ', ' + kb(x.groesse) + ' · ' + esc(x.von) + ', ' + x.am + '"><b>' + anlTyp(x.typ) + '</b><span>' + esc(x.name) + '</span></button>').join('') +
      (fehlt ? '<span class="badge gb" title="Regel: Angebot oder Kostenvoranschlag ab ' + eur(BS().regeln.angebot) + '">Angebot fehlt</span>' : '') +
      (darfAnlage() ? '<button class="anl neu" data-act="anlneu" data-a="' + a.id + '">+ Anlage</button>' : '') + '</div>';
  }
  function anlNeuZeigen() {
    const box = document.getElementById('nb-anl-liste'); if (!box) return;
    box.innerHTML = ANL_NEU.map((x, i) => '<span class="anl wahl"><b>' + anlTyp(x.info.typ) + '</b><span>' + esc(x.name) + ', ' + kb(x.info.groesse) + '</span><select data-anlart="' + i + '" aria-label="Art für ' + esc(x.name) + '">' + Object.entries(ANL_ART).map(([k, l]) => '<option value="' + k + '"' + (k === x.art ? ' selected' : '') + '>' + l + '</option>').join('') + '</select><button class="x" data-act="anlnab" data-i="' + i + '" aria-label="' + esc(x.name) + ' entfernen">×</button></span>').join('');
  }
  async function anlagenAblegen(liste, nachgereicht) {
    const out = [];
    for (const x of liste) {
      const id = 'AN-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
      await window.DeltaDaten.anlagen.speichern(id, x.info.blob);
      out.push({ id, name: x.name, typ: x.info.typ, groesse: x.info.groesse, sha: x.info.sha256, art: x.art, von: ich().name, vonId: ich().id, am: jetzt(), nachgereicht: nachgereicht || undefined });
    }
    return out;
  }
  async function anfrageMitAnlagen(an) {
    try { an.anlagen = await anlagenAblegen(ANL_NEU); } catch (e) { alertHint(esc(e.message)); return; }
    ANL_NEU = [];
    BS().anfragen.push(an); budSpeichern();
    protokoll('Anfrage ' + an.id + ' angelegt: ' + an.text + ', ' + eur(an.betrag) + (an.anlagen.length ? ', ' + an.anlagen.length + (an.anlagen.length === 1 ? ' Anlage' : ' Anlagen') : ''));
    S.anfF = 'offen'; render(); alertHint('Anfrage ' + an.id + ' abgesendet an ' + uName(naechster(an).wer) + '.');
  }
  async function dateienPruefen(files, art) {
    const ok = [], fehler = [];
    for (const f of files) { try { ok.push({ name: f.name.replace(/[\u0000-\u001F]/g, '').slice(0, 200), art, info: await window.DeltaDaten.anlagen.pruefen(f) }); } catch (e) { fehler.push(esc(f.name) + ': ' + esc(e.message)); } }
    return { ok, fehler };
  }
  const anfrage = (id) => BS().anfragen.find((x) => x.id === id);

  function anlageNeuDrawer(aid) {
    const a = anfrage(aid); if (!a || !darfAnlage()) return;
    drawer('Anlage zu ' + a.id, esc(a.text) + ' · ' + eur(a.betrag),
      '<div class="bform" style="grid-template-columns:1fr 1fr"><label class="small">Art<select class="sel eingabe" id="anl-art">' + Object.entries(ANL_ART).map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('') + '</select></label>' +
      '<label class="small">Datei<input type="file" class="eingabe" id="anl-datei" multiple accept="' + ANL_ACCEPT + '"></label></div>' +
      '<p class="small" style="margin:10px 0">PDF, JPG oder PNG, bis 10 MB je Datei. ' + (a.schritte.length ? 'Zu dieser Anfrage gibt es schon eine Entscheidung. Die Anlage wird als nachgereicht protokolliert und lässt sich danach nicht mehr entfernen.' : 'Bis zur ersten Entscheidung kann die hochladende Person die Anlage wieder entfernen.') + '</p>' +
      '<button class="btn" data-act="anlhoch" data-a="' + a.id + '">Hochladen</button><div id="anl-msg" class="small" style="margin-top:8px"></div>');
  }
  async function anlageDrawer(aid, id) {
    const a = anfrage(aid), x = a && (a.anlagen || []).find((y) => y.id === id); if (!x) return;
    let blob = null; try { blob = await window.DeltaDaten.anlagen.laden(id); } catch (e) { blob = null; }
    if (!blob && x.muster) { const m = ANL_MUSTER.find((y) => y.id === id); if (m) blob = new Blob([musterPdf(m.zeilen)], { type: 'application/pdf' }); }
    if (blob && !x.sha) { const h = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()); x.sha = Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
    if (ANL_URL) URL.revokeObjectURL(ANL_URL);
    ANL_URL = blob ? URL.createObjectURL(blob) : null;
    const vorschau = !blob ? '<div class="hint">Die Datei liegt nicht in diesem Browser. Im Prototyp bleiben Anlagen in dem Browser, in dem sie hochgeladen wurden. Mit der Datenbank-Anbindung liegen sie zentral.</div>'
      : x.typ === 'application/pdf' ? '<iframe class="anl-vorschau" src="' + ANL_URL + '#view=FitH" title="Vorschau ' + esc(x.name) + '"></iframe>' : '<img class="anl-bild" src="' + ANL_URL + '" alt="' + esc(x.name) + '">';
    drawer(esc(x.name), ANL_ART[x.art] + ' · ' + anlTyp(x.typ) + ', ' + kb(x.groesse) + ' · Anfrage ' + a.id + ' ' + esc(a.text),
      (blob ? '<div class="anl-knoepfe"><a class="btn gh" href="' + ANL_URL + '" target="_blank" rel="noopener">In neuem Tab öffnen</a><a class="btn gh" href="' + ANL_URL + '" download="' + esc(x.name) + '">Herunterladen</a>' +
        (darfAnlageLoeschen(a, x) ? '<button class="btn gh" data-act="anlweg" data-a="' + a.id + '" data-id="' + esc(x.id) + '">Entfernen</button>' : '') + '</div>' : '') + vorschau +
      '<table class="t" style="margin-top:12px"><tbody><tr><td class="l">Art</td><td class="l">' + ANL_ART[x.art] + '</td></tr><tr><td class="l">Hochgeladen</td><td class="l">' + esc(x.von) + ', ' + x.am + (x.nachgereicht ? ' · nachgereicht' : '') + '</td></tr>' +
      '<tr><td class="l">Prüfsumme (SHA-256)</td><td class="l small" style="white-space:normal;word-break:break-all">' + (x.sha || '–') + '</td></tr></tbody></table>' +
      '<p class="small" style="margin-top:10px">' + (a.schritte.length ? 'Nach der ersten Entscheidung lassen sich Anlagen nicht mehr entfernen.' : 'Bis zur ersten Entscheidung kann die hochladende Person die Anlage entfernen.') + ' Die Prüfsumme belegt, dass die Datei seit dem Hochladen unverändert ist.</p>');
  }
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]'); if (!el || !el.dataset.act.startsWith('anl')) return;
    const act = el.dataset.act;
    if (act === 'anlzeig') return anlageDrawer(el.dataset.a, el.dataset.id);
    if (act === 'anlneu') return anlageNeuDrawer(el.dataset.a);
    if (act === 'anlnab') { ANL_NEU.splice(+el.dataset.i, 1); wirkungVorschau(); return; }
    if (act === 'anlhoch') {
      const a = anfrage(el.dataset.a), inp = document.getElementById('anl-datei'), msg = document.getElementById('anl-msg');
      if (!a || !darfAnlage()) return;
      if (!inp.files.length) { msg.innerHTML = '<span class="neg">Bitte eine Datei wählen.</span>'; return; }
      el.disabled = true;
      const { ok, fehler } = await dateienPruefen([...inp.files], document.getElementById('anl-art').value);
      if (fehler.length) { msg.innerHTML = '<span class="neg">' + fehler.join('<br>') + '</span>'; el.disabled = false; return; }
      let neu; try { neu = await anlagenAblegen(ok, a.schritte.length > 0); } catch (x) { msg.innerHTML = '<span class="neg">' + esc(x.message) + '</span>'; el.disabled = false; return; }
      a.anlagen = (a.anlagen || []).concat(neu); budSpeichern();
      neu.forEach((x) => protokoll('Anlage zu ' + a.id + (x.nachgereicht ? ' nachgereicht: ' : ' hinzugefügt: ') + x.name + ' (' + ANL_ART[x.art] + ')'));
      closeDrawer(); render(); alertHint(neu.length === 1 ? 'Anlage zu ' + a.id + ' gespeichert.' : neu.length + ' Anlagen zu ' + a.id + ' gespeichert.'); return;
    }
    if (act === 'anlweg') {
      const a = anfrage(el.dataset.a), x = a && (a.anlagen || []).find((y) => y.id === el.dataset.id);
      if (!x || !darfAnlageLoeschen(a, x)) return;
      a.anlagen = a.anlagen.filter((y) => y !== x); budSpeichern();
      try { await window.DeltaDaten.anlagen.entfernen(x.id); } catch (z) { /* Datei war nicht im Browser */ }
      protokoll('Anlage zu ' + a.id + ' entfernt: ' + x.name);
      closeDrawer(); render(); alertHint('Anlage entfernt.');
    }
  });
  document.addEventListener('change', async (e) => {
    if (e.target.dataset && e.target.dataset.anlart != null) { const x = ANL_NEU[+e.target.dataset.anlart]; if (x) { x.art = e.target.value; wirkungVorschau(); } return; }
    if (e.target.id !== 'nb-anl' || !e.target.files.length) return;
    const { ok, fehler } = await dateienPruefen([...e.target.files], (document.getElementById('nb-anl-art') || {}).value || 'angebot');
    ANL_NEU = ANL_NEU.concat(ok); e.target.value = '';
    wirkungVorschau();
    if (fehler.length) alertHint(fehler.join('<br>'));
  });

  // Verteilung einer Anfrage ab dem Monat nach dem Bankstand, höchstens ab Dezember des Budgetjahres (geschrieben: Dezember 2026)
  const VSTART = () => Math.min(iBank + 1, JI(BUDJAHR, 12)), OM = () => VSTART() - JI(BUDJAHR, 1);   // OM = Monat 0–11 im Budgetjahr, in dem Zusagen zählen
  const mon4 = (i) => M[i].kurz.split(' ')[0] + ' ' + M[i].y;
  const VERTEILUNG = (() => { const v = VSTART(); return [['1', 'einmalig im ' + M[v].lang], ['3', 'gleichmäßig ' + mon4(v) + ' – ' + mon4(v + 2)], ['12', 'gleichmäßig über 12 Monate ab ' + mon4(v)]]; })();
  // Budgetstand je Mandant: Regeln, geänderte Budgets, Anfragen, Verlauf. Bis 06.12.2026 gab es nur den Stand der Musterfirma Metallbau.
  let BUDA; try { BUDA = JSON.parse(localStorage.getItem('delta-budgets-2')) || null; } catch (e) { BUDA = null; }
  if (!BUDA) { BUDA = {}; try { const alt = JSON.parse(localStorage.getItem('delta-budgets-1')); if (alt) BUDA.mm = alt; } catch (e) {} }
  const budSpeichern = () => { try { localStorage.setItem('delta-budgets-2', JSON.stringify(BUDA)); } catch (e) {} };
  const BUD_LEER = { regeln: { warn: 90, grenze: 100, stufe2: 10000, ueber: 'gf', eskal: 3, angebot: 10000 }, edits: {}, anfragen: [] };
  function BS(m) {
    const k = m || S.mandant, x = BM(k); if (!x) return BUD_LEER;
    let neu = false;
    if (!BUDA[k]) { BUDA[k] = { regeln: Object.assign({}, x.regeln), edits: {}, anfragen: JSON.parse(JSON.stringify(x.anfragen || [])) }; neu = true; }
    const st = BUDA[k];
    // Regel „Angebot erforderlich ab“ und Musteranlagen auch für gespeicherte Stände (05.12.2026)
    if (st.regeln.angebot == null) { st.regeln.angebot = x.regeln.angebot != null ? x.regeln.angebot : 10000; neu = true; }
    if (!st.anlagenMuster) { st.anlagenMuster = true; neu = true; ANL_MUSTER.filter((y) => y.m === k).forEach((y) => { const an = st.anfragen.find((z) => z.id === y.anfrage); if (an && !(an.anlagen || []).length) an.anlagen = [Object.assign({}, y, { zeilen: undefined, m: undefined })]; }); }
    if (neu) budSpeichern();
    return st;
  }
  const rnd = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const BJ0 = JI(Y0, 1);
  const bIst = () => Math.min(11, iIst - BJ0);              // letzter Ist-Monat im Budgetjahr (0 = Januar)
  const gfNutzer = () => U.benutzer.find((b) => b.rolle === 'gf' && b.status === 'aktiv' && b.mandanten.includes(S.mandant));
  const uName = (id) => (U.benutzer.find((b) => b.id === id) || { name: '–' }).name;
  // Budget = Plan: Monatswerte je Kostenart aus den KOST-Zeilen des Grundlage-Plans des Budgetjahres (Kostenart über das Konto)
  function bPlan(bid) {
    const g = grundPlan(BUDJAHR), r = {}; if (!g) return r;
    Object.entries(g.z).forEach(([key, z]) => {
      if (!(z.k1 || z.k2)) return; const b = budgetFuerKost(z.k1, z.k2), ka = kaExakt(z.konto); if (!b || b.id !== bid || !ka) return;
      const x = r[ka] || (r[ka] = { w: nullen(), keys: [] }); z.w.forEach((v, j) => { x.w[j] = cent(x.w[j] + v); }); x.keys.push(key);
    });
    return r;
  }
  const budget = (id) => { const d = BD().find((b) => b.id === id); const e = BS().edits[id] || {}, bp = bPlan(id), sub = {}; Object.keys(d.sub).forEach((ka) => { sub[ka] = 0; }); Object.entries(bp).forEach(([ka, x]) => { sub[ka] = sum(x.w); }); return Object.assign({}, d, { owner: e.owner || d.owner, sub, planW: bp }); };
  const alleBudgets = () => BD().map((b) => budget(b.id));
  const sichtbar = () => alleBudgets().filter((b) => flag('allebud') || b.owner === ich().id);
  // Stufen und Status einer Anfrage
  function weg(a) {
    const b = budget(a.budget), gf = gfNutzer(), st = [{ wer: b.owner, typ: 'Budgetverantwortung' }];
    const wirk = wirkung(a);
    const braucht2 = a.betrag > BS().regeln.stufe2 || (BS().regeln.ueber === 'gf' && wirk.hrNach > BS().regeln.grenze);
    if (gf && braucht2 && gf.id !== b.owner) st.push({ wer: gf.id, typ: 'Geschäftsführung' + (a.betrag > BS().regeln.stufe2 ? ' (über ' + eur(BS().regeln.stufe2) + ')' : ' (Budget überschritten)') });
    return st;
  }
  const status = (a) => a.status;
  const naechster = (a) => (status(a) === 'offen' ? weg(a)[a.schritte.length] : null);
  const darfEntscheiden = (a) => { const n = naechster(a); return !!n && permR('budgets') === 2 && (n.wer === ich().id || adminHier()); };
  // Anteil einer Anfrage, der in das Budgetjahr fällt (geschrieben: nur Dezember 2026, also 1 / Anzahl Monate)
  const anteilJahr = (vert) => { const n = +vert || 1; return Math.min(n, JI(BUDJAHR, 12) - VSTART() + 1) / n; };
  // Werte je Budget und Kostenart, Monate 0–11 des Budgetjahres
  function zelle(b, ka, ohne) {
    const pw = (b.planW || bPlan(b.id))[ka], plan = pw ? pw.w.slice() : nullen(), jahr = sum(plan);
    // Ist aus den Musterbuchungen: unabhängig vom Plan, eine Planänderung ändert kein Ist
    const d0 = BD().find((x) => x.id === b.id) || b, j0 = d0.sub[ka] || 0, r = rnd(b.id + ka), w = b.w || Array(12).fill(1 / 12), sw = sum(w) || 1;
    const ist = w.map((x) => j0 * x / sw * (b.w ? sw : 1)).map((p, m) => (m <= bIst() ? Math.round(p * b.f * (b.w ? 1 : 0.85 + r() * 0.3)) : 0));
    const obligo = Array(12).fill(0), posten = [];
    const OB = oblPosten();
    // Bestellungen und Freigaben zählen nur noch mit dem Rest, der nicht schon durch eine Rechnung belegt ist
    BEST().filter((x) => x[1] === b.id && x[2] === ka).forEach((x) => { const rest = Math.max(0, x[5] - (OB.berechnet[x[0]] || 0)); if (rest < 0.5) return; obligo[OM()] += rest; posten.push({ nr: x[0], text: x[4], lieferant: x[3], betrag: rest, quelle: 'Bestellung (ERP)' + (rest < x[5] ? ' · Rest nach Rechnung' : '') }); });
    BS().anfragen.filter((a) => a.budget === b.id && a.ka === ka && a !== ohne && status(a) === 'freigegeben').forEach((a) => { const v0 = a.betrag * anteilJahr(a.vert), v = Math.max(0, v0 - (OB.berechnet[a.id] || 0)); if (v < 0.5) return; obligo[OM()] += v; posten.push({ nr: a.id, text: a.text, lieferant: a.lieferant, betrag: v, quelle: 'Freigabe in Delta' + (a.vert !== '1' ? ' · Anteil ' + BUDJAHR : '') + (v < v0 ? ' · Rest nach Rechnung' : '') }); });
    // Obligo aus dem Import: Rechnungen und Bestellungen, die noch nicht in der SuSa stehen
    OB.posten.filter((p) => p.imObligo && p.bid === b.id && p.kaEff === ka).forEach((p) => { const mo = p.datum.startsWith(String(BUDJAHR)) ? +p.datum.slice(5, 7) - 1 : 11; obligo[Math.max(0, mo)] += p.netto; posten.push({ nr: p.nr, text: oblText(p), lieferant: p.lieferant, betrag: p.netto, quelle: oblQuelle(p) }); });
    const aus = sum(ist), zu = sum(obligo);
    const hr = aus + sum(plan.map((p, m) => (m > bIst() ? Math.max(p, obligo[m]) : obligo[m])));
    return { jahr, plan, ist, obligo, posten, aus, zu, frei: jahr - aus - zu, hr };
  }
  const summe = (zs) => { const z = { jahr: 0, aus: 0, zu: 0, frei: 0, hr: 0, plan: Array(12).fill(0), ist: Array(12).fill(0), obligo: Array(12).fill(0), posten: [] }; zs.forEach((x) => { ['jahr', 'aus', 'zu', 'frei', 'hr'].forEach((k) => { z[k] += x[k]; }); ['plan', 'ist', 'obligo'].forEach((k) => x[k].forEach((v, m) => { z[k][m] += v; })); z.posten = z.posten.concat(x.posten); }); return z; };
  const budZ = (b, ohne) => summe(Object.keys(b.sub).map((ka) => zelle(b, ka, ohne)));
  // Musterbuchungen mit Kostenstelle (KOST1) und Kostenträger (KOST2), wie im DATEV-Buchungsjournal: je Budget, Kostenart und Monat,
  // Summe auf den Cent gleich dem Ist des Monats. Kostenstellen enthalten Buchungen ohne Projekt, Projekte die Buchungen mit KOST2.
  const kreditor = (n) => { let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 9000; return String(70000 + h); };
  function budBuchungen(b, ka, m) {
    const cent = Math.round((zelle(b, ka).ist[m] || 0) * 100); if (cent <= 0) return [];
    const r = rnd(b.id + ka + 'buch' + m), lief = (b.lief || {})[ka] || (BM().lief || {})[ka] || [['Diverse Lieferanten', KA()[ka]]], mo = M[BJ0 + m];
    const n = ka === 'invest' ? 1 : ka === 'energie' ? lief.length : Math.max(1, Math.min(8, Math.round(cent / 1100000)));
    const w = Array.from({ length: n }, () => 0.4 + r()), sw = sum(w), tage = new Date(mo.y, mo.m + 1, 0).getDate();
    // Belegnummer vierstellig, ohne Werte, die wie Jahreszahlen aussehen (1990–2099)
    const belegNr = (rr) => { const n = 1000 + Math.floor(rr() * 8999); return String(n >= 1990 && n < 2100 ? n + 110 : n); };
    let rest = cent;
    return w.map((x, j) => {
      const c = j === n - 1 ? rest : Math.round(cent * x / sw); rest -= c;
      let t = 2 + Math.floor(r() * (tage - 2)); const wd = new Date(mo.y, mo.m, t).getDay(); if (wd === 0) t -= 2; else if (wd === 6) t -= 1; t = Math.max(1, t);
      const [l, txt] = lief[(j + Math.floor(r() * lief.length)) % lief.length];
      return { b: b.id, ka, tag: t, datum: String(t).padStart(2, '0') + '.' + String(mo.m + 1).padStart(2, '0') + '.' + mo.y, beleg: 'ER-' + String(mo.y).slice(2) + '-' + belegNr(r),
        text: l + ', ' + txt, konto: kaKonto(ka), gegen: kreditor(l), kost1: b.art === 'kst' ? b.code.replace(/\D/g, '') : b.kost1 || '', kost2: b.art === 'proj' ? b.code.replace(/\D/g, '') : '', betrag: c / 100 };
    }).sort((x, y) => x.tag - y.tag);
  }
  function wirkung(a) {
    const b = budget(a.budget), vor = budZ(b, a), v = a.betrag * anteilJahr(a.vert);
    return { vorFrei: vor.frei, nachFrei: vor.frei - v, hrVor: vor.hr / vor.jahr * 100, hrNach: (vor.hr + Math.max(0, v - Math.max(0, vor.plan[OM()] - vor.obligo[OM()]))) / vor.jahr * 100, v };
  }
  const bStatus = (z) => { const q = z.jahr ? z.hr / z.jahr * 100 : 0; return q > BS().regeln.grenze ? ['rt', 'überschreitet'] : q >= BS().regeln.warn ? ['gb', 'knapp'] : ['gr', 'im Rahmen']; };
  const balken = (z) => { const sk = Math.max(110, z.jahr ? z.hr / z.jahr * 100 + 2 : 0); const a = z.jahr ? z.aus / z.jahr * 100 : 0, c = z.jahr ? z.zu / z.jahr * 100 : 0, h = z.jahr ? z.hr / z.jahr * 100 : 0;
    return '<div class="bbar" title="Ausgegeben ' + p1(a) + ' · zugesagt ' + p1(c) + ' · Hochrechnung ' + p1(h) + '"><i class="a" style="width:' + (a / sk * 100) + '%"></i><i class="z" style="width:' + (c / sk * 100) + '%"></i><b class="hr" style="left:' + (h / sk * 100) + '%"></b><b class="g" style="left:' + (100 / sk * 100) + '%"></b></div>'; };
  const bz = (f, ref, inhalt, cls) => '<td class="click' + (cls ? ' ' + cls : '') + '" data-act="bhk" data-f="' + f + '" data-b="' + ref.b + '" data-ka="' + (ref.ka || '') + '" title="Herkunft anzeigen">' + inhalt + '</td>';
  const zeileB = (label, z, wer, cls2, ref) => { const s = bStatus(z); return '<tr class="' + (cls2 || '') + '"><td class="l">' + label + '</td><td class="l small">' + (wer || '') + '</td>' + bz('jahr', ref, eur(z.jahr)) + bz('aus', ref, eur(z.aus)) + bz('zu', ref, z.zu ? eur(z.zu) : '–') + bz('frei', ref, eur(z.frei), z.frei < 0 ? 'neg' : '') + '<td style="min-width:150px">' + balken(z) + '</td>' + bz('hr', ref, p1(z.jahr ? z.hr / z.jahr * 100 : 0)) + '<td class="l"><span class="badge ' + s[0] + '">' + s[1] + '</span></td></tr>'; };

  V.budgets = () => {
    if (!hatBudgets()) return { title: 'Budgets und Freigaben', crumb: esc(md().name), html: '<div class="card"><h2>Budgetmodul nicht eingerichtet</h2><p class="small" style="margin-top:6px">Für diesen Mandanten sind keine Budgets angelegt. Budgets entstehen aus der Planung je ' + BA('kst') + ' und ' + BA('proj') + '. Im Prototyp ist je Branchenpaket ein Mustermandant mit Budgets hinterlegt: Musterfirma Metallbau, Muster Profiltechnik, Muster Sport und Outdoor, Muster Heimtextil Online und Muster Haustechnik.</p></div>' };
    const vis = sichtbar(), offenMir = BS().anfragen.filter((a) => darfEntscheiden(a) && (naechster(a).wer === ich().id || adminHier()));
    const tabs = pills('budTab', [['uebersicht', 'Übersicht'], ['anfragen', 'Anfragen und Freigaben' + (offenMir.length ? ' (' + offenMir.length + ')' : '')], ['regeln', 'Regeln']], S.budTab);
    const crumb = 'Budget ' + BUDJAHR + ' = Plan „' + esc(gTitel(BUDJAHR)) + '“ · Ist bis ' + M[iIst].kurz + ' aus Buchungen mit KOST1/KOST2 · zugesagt aus Bestellungen, Freigaben und Eingangsrechnungen' + (flag('allebud') ? '' : ' · Sie sehen nur Ihre eigenen Budgets');
    if (!vis.length) return { title: 'Budgets und Freigaben', crumb, right: tabs, html: '<div class="card"><h2>Keine Budgets zugeordnet</h2><p class="small" style="margin-top:6px">Ihnen ist noch kein Budget als Verantwortliche/r zugeordnet.</p></div>' };
    let html = '';
    if (S.budTab === 'anfragen') html = budAnfragen(vis);
    else if (S.budTab === 'regeln') html = budRegeln();
    else {
      const dim = S.budDim, gesamt = summe(vis.filter((b) => dim === 'proj' ? b.art === 'proj' : b.art === 'kst').map((b) => budZ(b)));
      const warnungen = vis.map((b) => [b, budZ(b)]).filter(([, z]) => z.hr / z.jahr * 100 >= BS().regeln.warn);
      html = '<div class="stats"><div class="card stat"><span class="small">Budget ' + BUDJAHR + ' · ' + BA(dim, true) + '</span><span class="v">' + eur(gesamt.jahr) + '</span><span class="small">' + vis.filter((b) => (dim === 'proj') === (b.art === 'proj')).length + ' Budgets</span></div>' +
        '<div class="card stat"><span class="small">Ausgegeben Jan–' + M[iIst].kurz + '</span><span class="v">' + eur(gesamt.aus) + '</span><span class="small">' + p1(gesamt.aus / gesamt.jahr * 100) + ' des Budgets</span></div>' +
        '<div class="card stat"><span class="small">Zugesagt, noch nicht gebucht</span><span class="v">' + eur(gesamt.zu) + '</span><span class="small"><a href="#/obligo">Bestellungen, Freigaben, Rechnungen</a></span></div>' +
        '<div class="card stat"><span class="small">Verfügbar</span><span class="v' + (gesamt.frei < 0 ? ' wn' : '') + '">' + eur(gesamt.frei) + '</span><span class="small">Hochrechnung ' + p1(gesamt.hr / gesamt.jahr * 100) + '</span></div></div>' +
        (warnungen.length ? '<div class="card"><div class="hd"><h2>Warnungen</h2><span class="small">Hochrechnung ab ' + BS().regeln.warn + ' % des Budgets · Benachrichtigung an die Verantwortlichen</span></div>' + warnungen.map(([b, z]) => { const q = z.hr / z.jahr * 100, s = bStatus(z); return '<div class="bwarn"><span class="badge ' + s[0] + '">' + s[1] + '</span> <b class="click" data-act="budget" data-id="' + b.id + '">' + b.code + ' ' + esc(b.name) + '</b> <span class="small">Hochrechnung ' + p1(q) + ' · verfügbar ' + eur(z.frei) + ' · ' + esc(uName(b.owner)) + '</span></div>'; }).join('') + '</div>' : '') +
        '<div class="card"><div class="hd">' + pills('budDim', [['kst', BA('kst', true)], ['proj', BA('proj', true)], ['art', 'Kostenarten']], dim) + '<span class="small">▸ klappt Unterbudgets auf · Klick auf den Namen zeigt Monate, Bestellungen und Freigaben · Linie im Balken = 100 %, Strich = Hochrechnung</span></div><div class="tbox"><table class="t budt"><thead><tr><th class="l">' + (dim === 'art' ? 'Kostenart' : 'Budget') + '</th><th class="l">' + (dim === 'art' ? '' : 'Verantwortlich') + '</th><th>Budget ' + BUDJAHR + '</th><th>Ausgegeben</th><th>Zugesagt</th><th>Verfügbar</th><th class="l">Auslastung</th><th>Hochrechnung</th><th class="l">Status</th></tr></thead><tbody>';
      if (dim === 'art') {
        const kst = vis.filter((b) => b.art === 'kst');
        Object.keys(KA()).forEach((ka) => { const bs = kst.filter((b) => b.sub[ka]); if (!bs.length) return; const o = !!S.budOpen['art:' + ka];
          html += zeileB(tog(o, 'budtog" data-k="art:' + ka) + ' <b>' + KA()[ka] + '</b>', summe(bs.map((b) => zelle(b, ka))), bs.length + ' ' + BA('kst', true), o ? 'o' : '', { b: bs.map((b) => b.id).join(','), ka });
          if (o) bs.forEach((b) => { html += zeileB('<span style="padding-left:24px" class="click" data-act="budget" data-id="' + b.id + '">' + b.code + ' ' + esc(b.name) + '</span>', zelle(b, ka), esc(uName(b.owner)), 'sub', { b: b.id, ka }); }); });
      } else {
        vis.filter((b) => (dim === 'proj') === (b.art === 'proj')).forEach((b) => { const o = !!S.budOpen[b.id];
          html += zeileB(tog(o, 'budtog" data-k="' + b.id) + ' <b class="click" data-act="budget" data-id="' + b.id + '">' + b.code + ' · ' + esc(b.name) + '</b>', budZ(b), esc(uName(b.owner)), o ? 'o' : '', { b: b.id });
          if (o) Object.keys(b.sub).forEach((ka) => { html += zeileB('<span style="padding-left:24px">' + KA()[ka] + '</span>', zelle(b, ka), '', 'sub', { b: b.id, ka }); }); });
      }
      const gref = { b: vis.filter((b) => dim === 'proj' ? b.art === 'proj' : b.art === 'kst').map((b) => b.id).join(',') };
      html += '<tr class="s"><td class="l">Summe</td><td></td>' + bz('jahr', gref, eur(gesamt.jahr)) + bz('aus', gref, eur(gesamt.aus)) + bz('zu', gref, eur(gesamt.zu)) + bz('frei', gref, eur(gesamt.frei)) + '<td>' + balken(gesamt) + '</td>' + bz('hr', gref, p1(gesamt.hr / gesamt.jahr * 100)) + '<td></td></tr></tbody></table></div>' +
        (dim === 'art' ? '<p class="small" style="margin-top:8px">Kostenarten summieren ' + BA('kst', true) + ' (KOST1). ' + BA('proj', true) + ' (KOST2) sind eigene Budgets: Eine Buchung mit KOST2 zählt dort und nicht zusätzlich bei ihrer Kostenstelle.</p>' : '') + '</div>';
    }
    return { title: 'Budgets und Freigaben', crumb, right: tabs, html };
  };

  function anfrageZeile(a) {
    const b = budget(a.budget), st = status(a), w = wirkung(a), stufen = weg(a), n = naechster(a);
    const wegTxt = stufen.map((s, i) => { const x = a.schritte[i]; return '<div class="fstufe ' + (x ? (x.ok ? 'ok' : 'nein') : i === a.schritte.length && st === 'offen' ? 'jetzt' : '') + '"><span>' + (x ? (x.ok ? '✓' : '✕') : i + 1) + '</span>' + esc(uName(s.wer)) + ' <span class="small">· ' + s.typ + (x ? ', ' + x.am.slice(0, 10) : '') + '</span>' + (x && x.grund ? '<div class="small">„' + esc(x.grund) + '“</div>' : '') + '</div>'; }).join('');
    const sb = { offen: 'gb', freigegeben: 'gr', abgelehnt: 'rt' }[st];
    return '<tr><td class="l"><b>' + a.id + '</b><div class="small">' + a.am.slice(0, 10) + '</div></td><td class="l" style="white-space:normal;min-width:220px"><b>' + esc(a.text) + '</b><div class="small">' + esc(a.lieferant) + ' · ' + esc(a.von) + '</div><div class="small">' + b.code + ' ' + esc(b.name) + ' · ' + KA()[a.ka] + (a.vert !== '1' ? ' · ' + VERTEILUNG.find((v) => v[0] === a.vert)[1] : '') + '</div>' + anlagenListe(a) + '</td><td>' + eur(a.betrag) + '</td>' +
      '<td class="l" style="white-space:nowrap;min-width:200px"><div class="small">verfügbar ' + eur(w.vorFrei) + ' → <b class="' + (w.nachFrei < 0 ? 'neg' : '') + '">' + eur(w.nachFrei) + '</b></div><div class="small">Hochrechnung ' + p1(w.hrVor) + ' → <b class="' + (w.hrNach > BS().regeln.grenze ? 'neg' : '') + '">' + p1(w.hrNach) + '</b></div></td>' +
      '<td class="l" style="min-width:200px">' + wegTxt + '</td><td class="l"><span class="badge ' + sb + '">' + st + '</span>' + (st === 'offen' && n ? '<div class="small" style="margin-top:3px">wartet auf ' + esc(uName(n.wer)) + '</div>' : '') + '</td>' +
      '<td class="l">' + (darfEntscheiden(a) ? '<div class="fknoepfe"><button class="btn" data-act="bfrei" data-id="' + a.id + '"' + (angebotNoetig(a) && !hatAngebot(a) ? ' disabled title="Erst Angebot oder Kostenvoranschlag anhängen"' : '') + '>' + (n.wer === ich().id ? 'Freigeben' : 'In Vertretung freigeben') + '</button><input class="eingabe" id="grund-' + a.id + '" placeholder="Begründung bei Ablehnung" aria-label="Begründung bei Ablehnung ' + a.id + '"><button class="btn gh" data-act="bab" data-id="' + a.id + '">Ablehnen</button></div>' : '') + '</td></tr>';
  }
  function budAnfragen(vis) {
    const ids = vis.map((b) => b.id), alle = BS().anfragen.filter((a) => ids.includes(a.budget)).slice().reverse();
    const f = S.anfF, list = alle.filter((a) => f === 'alle' || (f === 'mir' ? darfEntscheiden(a) : status(a) === 'offen'));
    const darf = permR('budgets') === 2;
    return '<div class="card"><div class="hd">' + pills('anfF', [['mir', 'Von mir freizugeben'], ['offen', 'Alle offenen'], ['alle', 'Alle Anfragen']], f) + '<span class="small">Bis ' + eur(BS().regeln.stufe2) + ' entscheidet die Budgetverantwortung, darüber zusätzlich die Geschäftsführung' + (BS().regeln.ueber === 'gf' ? ', ebenso wenn die Hochrechnung das Budget überschreitet' : '') + (BS().regeln.angebot >= 0 ? ' · Angebot als Anlage ' + (BS().regeln.angebot ? 'ab ' + eur(BS().regeln.angebot) : 'bei jeder Anfrage') : '') + '</span></div>' +
      (list.length ? '<div class="tbox"><table class="t anft"><thead><tr><th class="l">Nr.</th><th class="l">Anfrage</th><th>Betrag</th><th class="l">Budgetwirkung</th><th class="l">Freigabeweg</th><th class="l">Status</th><th class="l"></th></tr></thead><tbody>' + list.map(anfrageZeile).join('') + '</tbody></table></div>' : '<p class="small">Keine Anfragen in dieser Auswahl.</p>') + '</div>' +
      (darf ? '<div class="card" id="b-form"><h2>Neue Anfrage</h2><p class="small" style="margin:4px 0 12px">Die Budgetwirkung erscheint sofort. Nach dem Absenden geht die Anfrage an die zuständige Person.</p><div class="bform">' +
        '<label class="small">Budget<select class="sel eingabe" id="nb-budget" data-bfeld="1">' + vis.map((b) => '<option value="' + b.id + '">' + b.code + ' ' + esc(b.name) + '</option>').join('') + '</select></label>' +
        '<label class="small">Kostenart<select class="sel eingabe" id="nb-ka" data-bfeld="1">' + Object.keys(vis[0].sub).map((k) => '<option value="' + k + '">' + KA()[k] + '</option>').join('') + '</select></label>' +
        '<label class="small" style="grid-column:span 2">Bezeichnung<input class="eingabe" id="nb-text" placeholder="z. B. Spannmittel für Drehzentrum"></label>' +
        '<label class="small">Lieferant<input class="eingabe" id="nb-lief" placeholder="Name des Lieferanten"></label>' +
        '<label class="small">Betrag netto in ' + WS() + '<input class="eingabe" id="nb-betrag" data-bfeld="1" inputmode="decimal" placeholder="0"></label>' +
        '<label class="small">Verteilung<select class="sel eingabe" id="nb-vert" data-bfeld="1">' + VERTEILUNG.map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('') + '</select></label>' +
        '<label class="small">Antragsteller<input class="eingabe" id="nb-von" value="' + esc(ich().name) + '"></label>' +
        '<div class="anl-neu"><span class="small">Anlagen: Angebot, Kostenvoranschlag</span><div class="anl-zeile"><select class="sel eingabe" id="nb-anl-art" aria-label="Art der Anlage">' + Object.entries(ANL_ART).map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join('') + '</select>' +
        '<label class="btn gh anl-waehlen">Datei wählen<input type="file" class="vh" id="nb-anl" multiple accept="' + ANL_ACCEPT + '"></label><span class="small">PDF, JPG oder PNG, bis 10 MB je Datei</span></div><div id="nb-anl-liste" class="anl-liste"></div></div></div>' +
        '<div id="b-wirkung" class="bwirk small"></div><div style="margin-top:10px"><button class="btn" data-act="banfrage">Anfrage absenden</button></div></div>' : '');
  }
  function wirkungVorschau() {
    const f = document.getElementById('b-form'); if (!f) return;
    const bid = document.getElementById('nb-budget').value, kaSel = document.getElementById('nb-ka');
    const b = budget(bid);
    if (!b.sub[kaSel.value]) { kaSel.innerHTML = Object.keys(b.sub).map((k) => '<option value="' + k + '">' + KA()[k] + '</option>').join(''); }
    const betrag = zahlAus(document.getElementById('nb-betrag').value || '0') || 0;
    const a = { budget: bid, ka: kaSel.value, betrag, vert: document.getElementById('nb-vert').value, schritte: [] };
    const w = wirkung(a), stufen = weg(a), sperre2 = BS().regeln.ueber === 'block' && w.hrNach > BS().regeln.grenze;
    document.getElementById('b-wirkung').innerHTML = '<b>Budgetwirkung ' + b.code + ' ' + esc(b.name) + ':</b> verfügbar ' + eur(w.vorFrei) + ' → <b class="' + (w.nachFrei < 0 ? 'neg' : '') + '">' + eur(w.nachFrei) + '</b> · Hochrechnung ' + p1(w.hrVor) + ' → <b class="' + (w.hrNach > BS().regeln.grenze ? 'neg' : '') + '">' + p1(w.hrNach) + '</b>' + (a.vert !== '1' ? ' · im Jahr ' + BUDJAHR + ' wirksam:  ' + eur(w.v) : '') +
      '<br>Freigabeweg: ' + stufen.map((s) => esc(uName(s.wer)) + ' (' + s.typ + ')').join(' → ') + (sperre2 ? '<br><b class="neg">Die Anfrage würde das Budget überschreiten und ist nach den Regeln gesperrt.</b>' : '') +
      (angebotNoetig(a) ? '<br>' + (ANL_NEU.some((x) => x.art !== 'sonstiges') ? '✓ Angebot oder Kostenvoranschlag angehängt.' : '<b class="wn">Ab ' + eur(BS().regeln.angebot) + ' ist ein Angebot oder Kostenvoranschlag als Anlage erforderlich.</b>') : '');
    anlNeuZeigen();
  }
  document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.bfeld) wirkungVorschau(); });

  function budRegeln() {
    const darf = adminHier() || (permR('budgets') === 2 && flag('allebud')), r = BS().regeln;
    const sel = (k, opts) => '<select class="sel eingabe" data-brchg="' + k + '"' + (darf ? '' : ' disabled') + '>' + opts.map(([v, l]) => '<option value="' + v + '"' + (String(r[k]) === String(v) ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    return '<div class="card"><div class="hd"><h2>Regeln für ' + esc(md().name) + '</h2><span class="small">' + (darf ? 'Änderungen wirken sofort und werden protokolliert' : 'Nur Lesen') + '</span></div><table class="t"><tbody>' +
      '<tr><td class="l">Warnung, wenn die Hochrechnung erreicht</td><td class="l">' + sel('warn', [[80, '80 % des Budgets'], [85, '85 % des Budgets'], [90, '90 % des Budgets'], [95, '95 % des Budgets']]) + '</td></tr>' +
      '<tr><td class="l">Budgetgrenze</td><td class="l">' + sel('grenze', [[100, '100 % des Budgets'], [105, '105 % des Budgets'], [110, '110 % des Budgets']]) + '</td></tr>' +
      '<tr><td class="l">Zweite Freigabe durch die Geschäftsführung ab</td><td class="l">' + sel('stufe2', [[5000, '5.000 ' + WS()], [10000, '10.000 ' + WS()], [25000, '25.000 ' + WS()], [50000, '50.000 ' + WS()]]) + '</td></tr>' +
      '<tr><td class="l">Wenn eine Anfrage die Budgetgrenze überschreitet</td><td class="l">' + sel('ueber', [['warn', 'nur warnen'], ['gf', 'Geschäftsführung muss zusätzlich freigeben'], ['block', 'Anfrage sperren']]) + '</td></tr>' +
      '<tr><td class="l">Angebot oder Kostenvoranschlag als Anlage erforderlich</td><td class="l">' + sel('angebot', [[-1, 'keine Pflicht'], [0, 'bei jeder Anfrage'], [5000, 'ab 5.000 ' + WS()], [10000, 'ab 10.000 ' + WS()], [25000, 'ab 25.000 ' + WS()]]) + '</td></tr>' +
      '<tr><td class="l">Erinnerung und Eskalation an die nächste Stufe nach</td><td class="l">' + sel('eskal', [[2, '2 Werktagen'], [3, '3 Werktagen'], [5, '5 Werktagen']]) + '</td></tr>' +
      '</tbody></table><p class="small" style="margin-top:10px">Budgetverantwortliche sehen nur ihre eigenen Budgets. Wer alle Budgets sieht, steuert das Recht „Alle Budgets sehen“ je Rolle oder je Benutzer unter <a href="#/zugriffe">Zugriffe im Mandanten</a>. Benachrichtigungen per E-Mail folgen mit der Datenbank-Anbindung.</p></div>';
  }

  function budgetDrawer(id, meldung) {
    const b = budget(id), z = budZ(b), s = bStatus(z), darfEdit = permR('budgets') === 2 && flag('allebud'), g = grundPlan(BUDJAHR);
    const mx = Math.max(...z.plan.map((p, m) => Math.max(p, z.ist[m] + z.obligo[m])), 1);
    const bars = '<div class="mbalken bud">' + z.plan.map((p, m) => '<div class="mb' + (m <= bIst() ? ' click" ' + attr({ act: 'bhk', f: 'buch', b: b.id, ka: '', m }) + ' ' : '" ') + 'title="' + M[BJ0 + m].lang + ': Plan ' + eur(p) + (m <= bIst() ? ' · Ist ' + eur(z.ist[m]) + ' · Klick zeigt die Buchungen' : '') + (z.obligo[m] ? ' · zugesagt ' + eur(z.obligo[m]) : '') + '"><em style="bottom:' + (p / mx * 70 + 15) + 'px"></em><i style="height:' + Math.max(m <= bIst() ? 2 : 0, z.ist[m] / mx * 70) + 'px"></i>' + (z.obligo[m] ? '<i class="ob" style="height:' + (z.obligo[m] / mx * 70) + 'px"></i>' : '') + '<span>' + M[BJ0 + m].kurz.slice(0, 3) + '</span></div>').join('') + '</div>';
    const ownerSel = darfEdit ? '<select class="sel eingabe" data-bown="' + b.id + '" aria-label="Verantwortlich" style="min-width:200px">' + U.benutzer.filter((u) => u.status === 'aktiv' && (u.mandanten.includes('*') || u.mandanten.includes(S.mandant))).map((u) => '<option value="' + u.id + '"' + (u.id === b.owner ? ' selected' : '') + '>' + esc(u.name) + '</option>').join('') + '</select>' : esc(uName(b.owner));
    const geaendert = (ka) => { const x = (b.planW || {})[ka]; return !!(x && g) && x.keys.some((k) => Object.keys(g.meta).some((mk) => mk.startsWith(k + ':'))); };
    drawer(b.code + ' · ' + esc(b.name), BA(b.art) + (b.art === 'proj' ? ' (KOST2)' : ' (KOST1)') + ' · Budget ' + BUDJAHR + ' ' + eur(z.jahr) + ' · <span class="badge ' + s[0] + '">' + s[1] + '</span>',
      '<table class="t"><tr><td class="l">Verantwortlich</td><td class="l">' + ownerSel + '</td></tr><tr><td class="l">Ausgegeben Jan–' + M[iIst].kurz + '</td>' + bz('aus', { b: b.id }, eur(z.aus)) + '</tr><tr><td class="l">Zugesagt (Bestellungen, Freigaben, Rechnungen)</td>' + bz('zu', { b: b.id }, eur(z.zu)) + '</tr><tr><td class="l">Verfügbar</td>' + bz('frei', { b: b.id }, '<b>' + eur(z.frei) + '</b>', z.frei < 0 ? 'neg' : '') + '</tr><tr><td class="l">Hochrechnung Jahresende</td>' + bz('hr', { b: b.id }, eur(z.hr) + ' · ' + p1(z.hr / z.jahr * 100)) + '</tr></table>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Monate ' + BUDJAHR + ' <span class="small" style="font-weight:400">· Säule Ist, bronze zugesagt, Strich Plan · Klick auf einen Monat zeigt die Buchungen</span></h2>' + bars +
      '<h2 style="font-size:13px;margin:18px 0 8px">Unterbudgets je Kostenart <span class="small" style="font-weight:400">· Budget = Plan „' + esc(gTitel(BUDJAHR)) + '“</span></h2>' +
      (darfEdit ? '<div class="bud-grund"><label class="small">Grund der Änderung' + (g && g.status === 'frei' ? ' (Pflicht, der Plan ist freigegeben)' : '') + ' <input class="eingabe" id="bud-grund" placeholder="z. B. Umschichtung aus einer anderen Kostenstelle" style="min-width:280px"></label></div>' : '') +
      (meldung ? '<div class="hint wn" style="margin-bottom:8px">' + esc(meldung) + '</div>' : '') + '<table class="t"><thead><tr><th class="l">Kostenart</th><th>Budget ' + BUDJAHR + '</th><th>Ausgegeben</th><th>Zugesagt</th><th>Verfügbar</th><th>Hochrechnung</th></tr></thead><tbody>' +
      Object.keys(b.sub).map((ka) => { const c = zelle(b, ka); return '<tr><td class="l">' + KA()[ka] + '</td><td>' + (darfEdit ? '<input class="eingabe zahl' + (geaendert(ka) ? ' man' : '') + '" data-bsub="' + b.id + '" data-ka="' + ka + '" value="' + nf0.format(c.jahr) + '" aria-label="Budget ' + KA()[ka] + '" style="width:110px;text-align:right">' : eur(c.jahr)) + '</td>' + bz('aus', { b: b.id, ka }, eur(c.aus)) + bz('zu', { b: b.id, ka }, c.zu ? eur(c.zu) : '–') + bz('frei', { b: b.id, ka }, eur(c.frei), c.frei < 0 ? 'neg' : '') + bz('hr', { b: b.id, ka }, p1(c.jahr ? c.hr / c.jahr * 100 : 0)) + '</tr>'; }).join('') + '</tbody></table>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Zugesagt, noch nicht gebucht</h2>' + (z.posten.length ? '<table class="t"><thead><tr><th class="l">Nr.</th><th class="l">Bezeichnung</th><th class="l">Quelle</th><th>Betrag</th></tr></thead><tbody>' + z.posten.map((p) => '<tr><td class="l">' + p.nr + '</td><td class="l">' + esc(p.text) + '<div class="small">' + esc(p.lieferant) + '</div></td><td class="l small">' + p.quelle + '</td><td>' + eur(p.betrag) + '</td></tr>').join('') + '</tbody></table>' : '<p class="small">Keine offenen Bestellungen, Freigaben oder Rechnungen.</p>') +
      '<h2 style="font-size:13px;margin:18px 0 8px">Anfragen</h2>' + (BS().anfragen.filter((a) => a.budget === b.id).length ? '<table class="t"><tbody>' + BS().anfragen.filter((a) => a.budget === b.id).map((a) => '<tr><td class="l">' + a.id + '</td><td class="l">' + esc(a.text) + '</td><td>' + eur(a.betrag) + '</td><td class="l"><span class="badge ' + { offen: 'gb', freigegeben: 'gr', abgelehnt: 'rt' }[status(a)] + '">' + status(a) + '</span></td></tr>').join('') + '</tbody></table>' : '<p class="small">Keine Anfragen.</p>') +
      '<p class="small" style="margin-top:14px">Hochrechnung = Ausgegeben + je Restmonat der höhere Wert aus Plan und Zusagen. Ist aus Buchungen mit KOST1/KOST2 im DATEV-Export, Bestellungen aus dem ERP.</p>');
  }


  // ---------- Obligo: Bestellungen und Eingangsrechnungen, die noch nicht in der SuSa stehen ----------
  // Quelle: Candis-Export (CSV/Excel) oder Excel-Vorlage „Obligo“. Ein Import ersetzt den Stand des Mandanten (Stichtagsliste).
  // Regeln: Obligo = alles, was nicht in der importierten SuSa steht. Gebuchte Rechnungen zählen, bis die SuSa ihrer Periode importiert ist.
  // Rechnungen mit Bezug auf eine ERP-Bestellung oder eine Freigabe in Delta ersetzen diese in Höhe ihres Nettobetrags (keine Doppelzählung).
  // Liquidität: Belege, die schon in der SuSa stehen, kommen über die OP-Liste; das Obligo liefert nur den Rest.
  const OBL_ST = { bestellt: ['bestellt', 'gy'], freigabe: ['in Freigabe', 'gb'], frei: ['freigegeben', ''], gebucht: ['gebucht', 'gr'], bezahlt: ['bezahlt', 'gr'] };
  const OBL_ST_IN = { 'bestellt': 'bestellt', 'bestellung': 'bestellt', 'in freigabe': 'freigabe', 'freigabe': 'freigabe', 'in prüfung': 'freigabe', 'in pruefung': 'freigabe', 'offen': 'freigabe', 'freigegeben': 'frei', 'genehmigt': 'frei', 'gebucht': 'gebucht', 'exportiert': 'gebucht', 'bezahlt': 'bezahlt' };
  let OBL; try { OBL = JSON.parse(localStorage.getItem('delta-obligo-1')) || {}; } catch (e) { OBL = {}; }
  let OBLV = null; // Vorschau eines Imports
  const oblSpeichern = () => { try { localStorage.setItem('delta-obligo-1', JSON.stringify(OBL)); } catch (e) {} };
  const oblStand = (m) => { const k = m || S.mandant, om = (BM(k) || {}).obligo; if (!OBL[k]) OBL[k] = om ? { posten: om.map((p) => Object.assign({}, p)), entscheid: {}, quelle: { datei: BM(k).quelle || 'Import (Musterdaten)', am: deIso(D.HEUTE) + ' 07:15', zeilen: om.length } } : { posten: [], entscheid: {}, quelle: null }; return OBL[k]; };
  const isoPlus = (iso, tage) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + tage)).toISOString().slice(0, 10); };
  const isoDe = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
  const oblKey = (p) => p.lieferant + '|' + p.nr;
  // Kostenart aus SKR04-Sachkonto, wenn die Spalte Kostenart fehlt
  const kaAusKonto = (k) => {
    const nr = String(k || '').replace(/\D/g, ''), ka = PKB().ka, hat = (x) => (ka[x] ? x : ''); if (!nr) return '';
    const treffer = Object.keys(ka).filter((x) => ka[x][1] === nr); if (treffer.length === 1) return treffer[0];
    const n = parseInt(nr, 10);
    return (n < 1000 ? hat('invest') || hat('software') : n >= 5900 && n < 6000 ? hat('fremd') || hat('sub') : n >= 5000 && n < 5900 ? hat('mat') || hat('ware') || hat('vormat') : n >= 6450 && n < 6500 ? hat('inst') || hat('werkz') : n >= 6500 && n < 6600 ? hat('reise') || hat('kfz') : n >= 6600 && n < 6650 ? hat('mark') || hat('werb') : '') || hat('sonst') || Object.keys(ka)[0];
  };
  function oblPosten(m) {
    const k = m || S.mandant, st = oblStand(k), mitBudget = hatBudgets(k);
    const posten = st.posten.map((p) => {
      const ent = st.entscheid[oblKey(p)];
      const periode = p.periode || p.datum.slice(0, 7);
      const gebucht = p.status === 'gebucht' || p.status === 'bezahlt';
      const imIst = (gebucht && periode <= D.IST_ENDE) || ent === 'gebucht';
      const pruefen = !imIst && !gebucht && p.datum.slice(0, 7) <= D.IST_ENDE && ent !== 'offen';
      const bid = p.proj ? 'p' + String(p.proj).replace(/\D/g, '') : 'k' + String(p.kst || '').replace(/\D/g, '');
      const def = mitBudget ? BD(k).find((b) => b.id === bid) : null;
      const sub = def ? budget(bid).sub : {};
      const kaEff = !def ? p.ka : sub[p.ka] != null ? p.ka : sub.sonst != null ? 'sonst' : Object.keys(sub)[0];
      const faellig = p.faellig || isoPlus(p.liefer || p.datum, p.ziel != null && p.ziel !== '' ? +p.ziel : 30);
      const brutto = Math.round(p.netto * (1 + (p.ust != null ? +p.ust : 19) / 100) * 100) / 100;
      const dupErp = p.art === 'Bestellung' && BEST(k).some((x) => x[0] === p.nr);
      return Object.assign({}, p, { key: oblKey(p), periode, imIst, pruefen, ent, bid: def ? bid : null, kaEff, kaUmgesetzt: !!def && kaEff !== p.ka, faelligEff: faellig, geschaetzt: !p.faellig, brutto, dupErp,
        imObligo: !imIst && !dupErp && !!def, inLiqu: !imIst && !dupErp && p.status !== 'bezahlt', ueberfaellig: faellig < D.HEUTE && p.status !== 'bezahlt' && !imIst });
    });
    const berechnet = {};
    posten.forEach((p) => { if (p.bezug && p.art !== 'Bestellung') berechnet[p.bezug] = (berechnet[p.bezug] || 0) + p.netto; });
    return { posten, berechnet, st };
  }
  const oblText = (p) => (p.text ? p.text + ' · ' : '') + p.art;
  const oblQuelle = (p) => ({ bestellt: 'Bestellung', freigabe: 'Rechnung in Freigabe', frei: 'Rechnung freigegeben', gebucht: 'Rechnung gebucht, SuSa fehlt', bezahlt: 'Rechnung bezahlt, SuSa fehlt' }[p.status]) + ' (' + esc(p.quelle || 'Import') + ')' + (p.bezug ? ' · ersetzt ' + esc(p.bezug) : '');
  const oblBadge = (p) => '<span class="badge ' + OBL_ST[p.status][1] + '">' + OBL_ST[p.status][0] + '</span>';
  const oblWirkung = (p) => (p.dupErp ? '<span class="small">doppelt: schon ERP-Bestellung</span>' : p.imIst ? '<span class="small">im Ist (SuSa ' + p.periode.split('-').reverse().join('/') + ')</span>' : !p.bid ? '<span class="small">ohne Budget, nur Liquidität</span>' : 'Obligo' + (p.bezug ? ' <span class="small">· ersetzt ' + esc(p.bezug) + '</span>' : '')) + (p.kaUmgesetzt ? '<div class="small">Kostenart nicht im Budget, unter ' + KA()[p.kaEff] + '</div>' : '');
  // Woche 0 = überfällig, 1–13 = KW ab Montag 30.11.2026, -1 = später
  const OBL_START = WSTART;   // geschrieben: Montag 30.11.2026
  const oblWoche = (iso) => { if (iso < OBL_START) return 0; const t = (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(+OBL_START.slice(0, 4), +OBL_START.slice(5, 7) - 1, +OBL_START.slice(8, 10))) / 86400000; const w = Math.floor(t / 7); return w > 12 ? -1 : w + 1; };
  const kwVon = (iso) => { const t = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 86400000 + 1) / 7); };

  V.obligo = () => {
    const m = md(), OB = oblPosten(), st = OB.st, darf = permR('obligo') === 2 && !S.ro;
    const vis = hatBudgets() ? sichtbar() : [], visIds = vis.map((b) => b.id);
    const P = OB.posten.filter((p) => (p.bid ? visIds.includes(p.bid) : flag('allebud')));
    const tabs = pills('oblTab', [['uebersicht', 'Übersicht'], ['liqu', 'Fälligkeiten'], ['belege', 'Alle Belege'], ['import', 'Import']], S.oblTab);
    const crumb = 'Bestellungen und Eingangsrechnungen, die noch nicht in der SuSa stehen · SuSa bis ' + M[iIst].kurz + ' · ' + (st.quelle ? 'Stand ' + esc(st.quelle.datei) + ', ' + st.quelle.am : 'noch kein Import');
    let html = '';
    const pr = P.filter((p) => p.pruefen);
    if (pr.length && S.oblTab !== 'import') html += '<div class="hint"><strong>' + (pr.length === 1 ? '1 Beleg prüfen' : pr.length + ' Belege prüfen') + ':</strong> Belegdatum bis ' + M[iIst].lang + ', aber nicht als gebucht gemeldet. Stehen sie schon in der SuSa, wären sie doppelt gezählt. Bis zur Klärung zählt Delta sie im Obligo mit.' +
      '<div style="margin-top:8px;display:flex;flex-direction:column">' + pr.map((p) => '<div style="display:grid;grid-template-columns:minmax(160px,1.4fr) 120px 90px 110px 110px minmax(260px,2fr);gap:10px;align-items:center;padding:6px 0;border-top:1px solid #EFE2C6"><span>' + esc(p.lieferant) + '</span><span>' + esc(p.nr) + '</span><span>' + isoDe(p.datum) + '</span><span style="text-align:right">' + eur2(p.netto) + '</span><span>' + oblBadge(p) + '</span><span style="display:flex;gap:6px;flex-wrap:wrap">' + (darf ? '<button class="btn gh" style="height:26px" data-act="oblent" data-k="' + esc(p.key) + '" data-v="gebucht">Ist schon gebucht</button><button class="btn gh" style="height:26px" data-act="oblent" data-k="' + esc(p.key) + '" data-v="offen">Noch nicht gebucht</button>' : '') + '</span></div>').join('') + '</div></div>';

    if (S.oblTab === 'import') html += oblImportKarte(darf, st);
    else if (!st.posten.length) html += '<div class="card"><h2>Noch kein Obligo importiert</h2><p class="small" style="margin-top:6px">Laden Sie einen Candis-Export oder die Excel-Vorlage „Obligo“ hoch. Delta gleicht die Belege mit SuSa, Bestellungen und Freigaben ab.</p><button class="btn br" data-act="set" data-k="oblTab" data-v="import" style="margin-top:10px">Zum Import</button></div>';
    else if (S.oblTab === 'liqu') html += oblFaelligkeiten(P);
    else if (S.oblTab === 'belege') html += oblBelege(P);
    else html += oblUebersicht(P, OB, vis);
    return { title: 'Obligo', crumb, right: tabs, html };
  };

  function oblUebersicht(P, OB, vis) {
    if (!vis.length) return '<div class="card"><h2>Keine Budgets zugeordnet</h2><p class="small" style="margin-top:6px">Das Obligo wird je Budget gezeigt. Ihnen ist noch kein Budget zugeordnet, oder für diesen Mandanten sind keine Budgets angelegt. Die Fälligkeiten finden Sie unter dem Reiter „Fälligkeiten“.</p></div>';
    const imp = P.filter((p) => p.imObligo);
    const erp = [], fre = [];
    vis.forEach((b) => {
      BEST().filter((x) => x[1] === b.id).forEach((x) => { const ber = OB.berechnet[x[0]] || 0; erp.push({ voll: x[5], rest: Math.max(0, x[5] - ber), ersetzt: Math.min(x[5], ber) }); });
      BS().anfragen.filter((a) => a.budget === b.id && status(a) === 'freigegeben').forEach((a) => { const v0 = a.betrag * anteilJahr(a.vert), ber = OB.berechnet[a.id] || 0; fre.push({ voll: v0, rest: Math.max(0, v0 - ber), ersetzt: Math.min(v0, ber) }); });
    });
    const sumS = (k) => sum(imp.filter((p) => p.status === k || (k === 'gebucht' && p.status === 'bezahlt')).map((p) => p.netto));
    const nS = (k) => imp.filter((p) => p.status === k || (k === 'gebucht' && p.status === 'bezahlt')).length;
    const aufbau = [
      ['Offene Bestellungen (ERP)', erp.filter((x) => x.rest > 0.5).length, sum(erp.map((x) => x.rest)), 'Rest nach Abzug bereits eingegangener Rechnungen'],
      ['Freigaben in Delta', fre.filter((x) => x.rest > 0.5).length, sum(fre.map((x) => x.rest)), 'freigegebene Anfragen unter „Budgets und Freigaben“'],
      ['Bestellungen (Candis)', nS('bestellt'), sumS('bestellt'), 'nicht im ERP erfasst'],
      ['Rechnungen in Freigabe', nS('freigabe'), sumS('freigabe'), 'eingegangen, Freigabe läuft'],
      ['Rechnungen freigegeben', nS('frei'), sumS('frei'), 'noch nicht gebucht'],
      ['Gebucht, SuSa fehlt noch', nS('gebucht'), sumS('gebucht'), 'gebucht ab ' + M[iIst + 1].kurz + ', zählt bis zum SuSa-Import']
    ];
    const gesamt = sum(aufbau.map((a) => a[2])), ersetzt = sum(erp.map((x) => x.ersetzt)) + sum(fre.map((x) => x.ersetzt));
    const in30 = P.filter((p) => p.inLiqu && p.faelligEff <= isoPlus(D.HEUTE, 30)), ue = P.filter((p) => p.inLiqu && p.ueberfaellig);
    const stats = '<div class="stats"><div class="card stat"><span class="small">Obligo gesamt</span><span class="v">' + eur(gesamt) + '</span><span class="small">netto, ' + vis.length + ' Budgets</span></div>' +
      '<div class="card stat"><span class="small">davon Eingangsrechnungen</span><span class="v">' + eur(sum(imp.filter((p) => p.art !== 'Bestellung').map((p) => p.netto))) + '</span><span class="small">' + imp.filter((p) => p.art !== 'Bestellung').length + ' Belege aus dem Import</span></div>' +
      '<div class="card stat"><span class="small">Durch Rechnungen ersetzt</span><span class="v">' + eur(ersetzt) + '</span><span class="small">aus Bestellungen und Freigaben, nicht doppelt gezählt</span></div>' +
      '<div class="card stat"><span class="small">Zahlbar in 30 Tagen</span><span class="v' + (ue.length ? ' wn' : '') + '">' + eur(sum(in30.map((p) => p.brutto))) + '</span><span class="small">brutto, davon überfällig ' + eur(sum(ue.map((p) => p.brutto))) + '</span></div></div>';
    const aufbauH = '<div class="card"><div class="hd"><h2>Aufbau des Obligos</h2><span class="small">netto · Bestellungen und Freigaben werden um die Rechnungen gemindert, die sich auf sie beziehen</span></div><table class="t"><thead><tr><th class="l">Quelle</th><th>Belege</th><th>Betrag</th><th class="l">Erläuterung</th></tr></thead><tbody>' +
      aufbau.map((a, q) => '<tr><td class="l">' + a[0] + '</td><td>' + a[1] + '</td><td class="click" data-act="ohk" data-q="' + q + '">' + eur(a[2]) + '</td><td class="l small">' + a[3] + '</td></tr>').join('') +
      '<tr class="s"><td class="l">Obligo gesamt</td><td>' + sum(aufbau.map((a) => a[1])) + '</td><td class="click" data-act="ohk" data-q="alle">' + eur(gesamt) + '</td><td class="l small">entspricht „Zugesagt“ unter Budgets und Freigaben</td></tr></tbody></table></div>';
    const zeilen = vis.map((b) => {
      const z = budZ(b);
      const imS = (fn) => sum(P.filter((p) => p.imObligo && p.bid === b.id && fn(p)).map((p) => p.netto));
      const re = imS((p) => p.art !== 'Bestellung' && p.status !== 'gebucht' && p.status !== 'bezahlt'), gb = imS((p) => p.status === 'gebucht' || p.status === 'bezahlt'), cb = imS((p) => p.art === 'Bestellung');
      return { b, z, re, gb, cb, rest: z.zu - re - gb - cb };
    });
    const zeile = (x) => '<tr><td class="l"><b class="click" data-act="budget" data-id="' + x.b.id + '">' + x.b.code + ' · ' + esc(x.b.name) + '</b></td><td class="l small">' + esc(uName(x.b.owner)) + '</td>' + oz('bf', x.b.id, x.rest > 0.5 ? eur(x.rest) : '–') + oz('cb', x.b.id, x.cb ? eur(x.cb) : '–') + oz('re', x.b.id, x.re ? eur(x.re) : '–') + oz('gb', x.b.id, x.gb ? eur(x.gb) : '–') + oz('zu', x.b.id, '<b>' + eur(x.z.zu) + '</b>') + '<td class="click' + (x.z.frei < 0 ? ' neg' : '') + '" data-act="bhk" data-f="frei" data-b="' + x.b.id + '" data-ka="">' + eur(x.z.frei) + '</td></tr>';
    function oz(q, bid, inhalt) { return '<td class="click" data-act="ohk" data-q="' + q + '" data-b="' + bid + '">' + inhalt + '</td>'; }
    const kst = zeilen.filter((x) => x.b.art === 'kst'), proj = zeilen.filter((x) => x.b.art === 'proj');
    const summenZ = (xs, t) => '<tr class="s"><td class="l">' + t + '</td><td></td><td>' + eur(sum(xs.map((x) => x.rest))) + '</td><td>' + eur(sum(xs.map((x) => x.cb))) + '</td><td>' + eur(sum(xs.map((x) => x.re))) + '</td><td>' + eur(sum(xs.map((x) => x.gb))) + '</td><td>' + eur(sum(xs.map((x) => x.z.zu))) + '</td><td>' + eur(sum(xs.map((x) => x.z.frei))) + '</td></tr>';
    const tab = '<div class="card"><div class="hd"><h2>Obligo je Budget</h2><span class="small">Klick auf ein Budget zeigt Monate und alle zugesagten Posten · Verfügbar = Budget − ausgegeben − Obligo</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Budget</th><th class="l">Verantwortlich</th><th>Bestellungen und Freigaben</th><th>Bestellungen (Candis)</th><th>Rechnungen offen</th><th>Gebucht, SuSa fehlt</th><th>Obligo</th><th>Verfügbar</th></tr></thead><tbody>' +
      (kst.length ? '<tr class="h"><td class="l" colspan="8">' + BA('kst', true) + ' (KOST1)</td></tr>' + kst.map(zeile).join('') + summenZ(kst, 'Summe ' + BA('kst', true)) : '') +
      (proj.length ? '<tr class="h"><td class="l" colspan="8">' + BA('proj', true) + ' (KOST2)</td></tr>' + proj.map(zeile).join('') + summenZ(proj, 'Summe ' + BA('proj', true)) : '') + '</tbody></table></div></div>';
    const ohne = P.filter((p) => !p.bid && !p.imIst);
    return stats + aufbauH + tab + (ohne.length ? '<div class="hint">' + ohne.length + ' Belege ohne passendes Budget (KOST1 oder KOST2 ohne Budget). Sie fließen nur in die Liquidität ein. Siehe „Alle Belege“.</div>' : '') +
      '<p class="small">So rechnet Delta: Obligo sind Bestellungen und Eingangsrechnungen, die noch nicht in der importierten SuSa stehen. Gebuchte Rechnungen zählen, bis die SuSa ihres Monats importiert ist. Eine Rechnung mit Bezug auf eine Bestellung oder Freigabe ersetzt diese in Höhe ihres Nettobetrags.</p>';
  }

  function oblFaelligkeiten(P) {
    const L = P.filter((p) => p.inLiqu), w = S.oblWoche;
    const wochen = []; for (let i = 0; i < 14; i++) wochen.push({ g: 0, r: 0, b: 0, ps: [] });
    L.forEach((p) => { const i = oblWoche(p.faelligEff); if (i < 0) return; const x = wochen[i]; if (p.status === 'gebucht') x.g += p.brutto; else if (p.status === 'bestellt' || p.geschaetzt) x.b += p.brutto; else x.r += p.brutto; x.ps.push(p); });
    const mx = Math.max(1, ...wochen.map((x) => x.g + x.r + x.b));
    const kopf = (i) => { if (i === 0) return ['überfällig', 'bis ' + deIso(isoTag(OBL_START, -1), true)]; const a = isoPlus(OBL_START, (i - 1) * 7); return ['KW ' + kwVon(a), a.slice(8, 10) + '.' + a.slice(5, 7) + '.']; };
    const bars = '<div class="oblw">' + wochen.map((x, i) => { const s = x.g + x.r + x.b; return '<button data-act="set" data-k="oblWoche" data-v="' + i + '" class="' + (w === i ? 'on' : '') + '" aria-pressed="' + (w === i) + '" title="' + kopf(i)[0] + ': ' + eur(s) + '"><span class="sum">' + (s >= 500 ? te(s) : s > 0 ? '<1' : '') + '</span><span class="st"><i class="b" style="height:' + Math.round(x.b / mx * 130) + 'px"></i><i class="r" style="height:' + Math.round(x.r / mx * 130) + 'px"></i><i class="g" style="height:' + Math.round(x.g / mx * 130) + 'px"></i></span></button>'; }).join('') + '</div>' +
      '<div class="oblk">' + wochen.map((x, i) => '<span' + (i === 0 && x.ps.length ? ' class="neg"' : '') + '><b>' + kopf(i)[0] + '</b>' + kopf(i)[1] + '</span>').join('') + '</div>' +
      '<div class="legende"><span><i style="background:#55688C"></i>gebucht, noch nicht bezahlt</span><span><i style="background:#C9A889"></i>Rechnung in Freigabe oder freigegeben</span><span><i style="background:#E2D2C1"></i>Bestellung, Fälligkeit geschätzt</span><span>Werte in ' + TW() + ' brutto</span></div>';
    const sel = wochen[w] || wochen[1], k = kopf(w in wochen ? w : 1);
    const ps = sel.ps.slice().sort((a, b) => a.faelligEff.localeCompare(b.faelligEff));
    const liste = '<div class="card"><div class="hd"><h2>' + (w === 0 ? 'Überfällige Belege' : k[0] + ' ab ' + k[1]) + '</h2><span class="small">' + ps.length + ' Belege · ' + eur2(sum(ps.map((p) => p.brutto))) + ' brutto</span></div>' + (ps.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Lieferant</th><th class="l">Beleg</th><th class="l">Budget</th><th class="l">Status</th><th class="l">Fällig</th><th>brutto</th></tr></thead><tbody>' +
      ps.map((p) => '<tr><td class="l">' + esc(p.lieferant) + '<div class="small">' + esc(oblText(p)) + '</div></td><td class="l">' + esc(p.nr) + '</td><td class="l small">' + (p.bid ? budget(p.bid).code + ' · ' + KA()[p.kaEff] : '–') + '</td><td class="l">' + oblBadge(p) + '</td><td class="l' + (p.ueberfaellig ? ' neg' : '') + '">' + (p.geschaetzt ? '~ ' : '') + isoDe(p.faelligEff) + (p.geschaetzt ? ' <span class="small">geschätzt</span>' : '') + '</td><td>' + eur2(p.brutto) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="small">In dieser Woche wird aus dem Obligo nichts fällig.</p>') + '</div>';
    const ue = wochen[0], next4 = sum(wochen.slice(1, 5).map((x) => x.g + x.r + x.b)), alle = sum(wochen.slice(1).map((x) => x.g + x.r + x.b)), gesch = sum(wochen.map((x) => x.b));
    const stats = '<div class="stats"><div class="card stat"><span class="small">Überfällig</span><span class="v' + (ue.ps.length ? ' wn' : '') + '">' + eur(ue.g + ue.r + ue.b) + '</span><span class="small">' + ue.ps.length + ' Belege</span></div><div class="card stat"><span class="small">Fällig in den nächsten 4 Wochen</span><span class="v">' + eur(next4) + '</span><span class="small">brutto</span></div><div class="card stat"><span class="small">Fällig in 13 Wochen</span><span class="v">' + eur(alle) + '</span><span class="small">brutto</span></div><div class="card stat"><span class="small">davon geschätzt</span><span class="v">' + eur(gesch) + '</span><span class="small">Bestellungen: Liefertermin plus Zahlungsziel</span></div></div>';
    return stats + '<div class="card"><div class="hd"><h2>Auszahlungen aus dem Obligo je Woche</h2><span class="small">Klick auf eine Woche zeigt die Belege · offene Posten aus der Buchhaltung stehen unter <a href="#/erwartet">Erwartete Zahlungen</a> · in der <a href="#/wochen">13-Wochen-Prognose</a> erscheint beides als „davon belegt“</span></div>' + bars + '</div>' + liste;
  }

  function oblBelege(P) {
    const f = S.oblF;
    const list = P.filter((p) => f === 'alle' || (f === 'obligo' && p.imObligo) || (f === 'pruefen' && p.pruefen) || (f === 'ist' && (p.imIst || p.dupErp))).slice().sort((a, b) => a.faelligEff.localeCompare(b.faelligEff));
    return '<div class="card"><div class="hd">' + pills('oblF', [['alle', 'Alle'], ['obligo', 'Im Obligo'], ['pruefen', 'Zu prüfen'], ['ist', 'Schon im Ist']], f) + '<span class="small">' + list.length + ' Belege · netto ' + eur2(sum(list.map((p) => p.netto))) + '</span></div>' +
      (list.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Beleg</th><th class="l">Lieferant</th><th class="l">Budget · Kostenart</th><th class="l">Belegdatum</th><th class="l">Fällig</th><th class="l">Status</th><th>netto</th><th>brutto</th><th class="l">Wirkung</th></tr></thead><tbody>' +
        list.map((p) => '<tr><td class="l">' + esc(p.nr) + '<div class="small">' + esc(p.art) + (p.quelle ? ' · ' + esc(p.quelle) : '') + '</div></td><td class="l">' + esc(p.lieferant) + (p.text ? '<div class="small">' + esc(p.text) + '</div>' : '') + '</td><td class="l small">' + (p.bid ? budget(p.bid).code + ' · ' + KA()[p.kaEff] : esc((p.proj || p.kst || '–') + '')) + '</td><td class="l">' + isoDe(p.datum) + '</td><td class="l' + (p.ueberfaellig ? ' neg' : '') + '">' + (p.geschaetzt ? '~ ' : '') + isoDe(p.faelligEff) + '</td><td class="l">' + oblBadge(p) + (p.pruefen ? ' <span class="badge rt">prüfen</span>' : '') + '</td><td>' + eur2(p.netto) + '</td><td>' + eur2(p.brutto) + '</td><td class="l" style="white-space:normal;min-width:190px">' + oblWirkung(p) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="small">Keine Belege in dieser Auswahl.</p>') + '</div>';
  }

  function oblImportKarte(darf, st) {
    let html = '<div class="card"><div class="hd"><h2>Obligo importieren</h2><a href="vorlagen/Delta-Importvorlage-Obligo.xlsx" download>Delta-Importvorlage-Obligo.xlsx</a></div>' +
      '<p class="sub" style="margin:0 0 10px">Candis-Export (CSV oder Excel) oder die Excel-Vorlage „Obligo“. Jeder Import ersetzt den bisherigen Stand dieses Mandanten: Belege, die nicht mehr in der Datei stehen, gelten als erledigt. Entscheidungen aus der Prüfung bleiben erhalten. Die Datei wird nur im Browser gelesen.</p>' +
      (darf ? '<label class="btn br" style="cursor:pointer">Datei auswählen<input type="file" accept=".xlsx,.csv,text/csv" data-oblfile="1" style="display:none"></label>' : '<p class="small">Ihre Rolle kann das Obligo nur lesen.</p>') +
      '<table class="t" style="margin-top:12px"><tbody><tr><td class="l">Letzter Import</td><td class="l">' + (st.quelle ? esc(st.quelle.datei) + ' · ' + st.quelle.am + ' · ' + st.quelle.zeilen + ' Belege' : 'noch keiner') + '</td></tr><tr><td class="l">Pflichtspalten</td><td class="l">Kostenstelle oder Projekt, Lieferant, Belegnummer, Belegdatum, Betrag netto (oder brutto), Status</td></tr><tr><td class="l">Kostenart</td><td class="l">aus der Spalte Kostenart, sonst aus dem Sachkonto (SKR04)</td></tr><tr><td class="l">Status-Werte</td><td class="l">bestellt, in Freigabe, freigegeben, gebucht, bezahlt</td></tr></tbody></table>' +
      (darf && (BM() || {}).obligo ? '<p class="small" style="margin-top:10px"><a href="#" data-act="oblmuster">Musterdaten wiederherstellen</a></p>' : '') + '</div>';
    if (OBLV) {
      const v = OBLV, alt = {}; st.posten.forEach((p) => { alt[oblKey(p)] = p; });
      const neu = v.posten.filter((p) => !alt[oblKey(p)]).length, geaendert = v.posten.filter((p) => alt[oblKey(p)] && (alt[oblKey(p)].status !== p.status || alt[oblKey(p)].netto !== p.netto)).length;
      const weg = st.posten.filter((p) => !v.posten.some((q) => oblKey(q) === oblKey(p))).length;
      html += '<div class="card"><div class="hd"><h2>Vorschau: ' + esc(v.datei) + '</h2><span class="small">Blatt ' + esc(v.blatt || '–') + ' · Kopfzeile in Zeile ' + v.kopf + '</span></div>' +
        '<div class="stats"><div class="card stat" style="box-shadow:none;border:1px solid var(--line)"><span class="small">Belege erkannt</span><span class="v">' + v.posten.length + '</span><span class="small">netto ' + eur(sum(v.posten.map((p) => p.netto))) + '</span></div><div class="card stat" style="box-shadow:none;border:1px solid var(--line)"><span class="small">Neu · geändert · entfallen</span><span class="v">' + neu + ' · ' + geaendert + ' · ' + weg + '</span><span class="small">gegenüber dem aktuellen Stand</span></div><div class="card stat" style="box-shadow:none;border:1px solid var(--line)"><span class="small">Fehler</span><span class="v' + (v.fehler.length ? ' neg' : '') + '">' + v.fehler.length + '</span><span class="small">Zeilen werden nicht übernommen</span></div><div class="card stat" style="box-shadow:none;border:1px solid var(--line)"><span class="small">Hinweise</span><span class="v">' + v.hinweise.length + '</span><span class="small">werden übernommen</span></div></div>' +
        (v.fehler.length ? '<h2 style="font-size:12.5px;margin:12px 0 4px">Fehler</h2>' + v.fehler.slice(0, 25).map((t) => '<div class="small neg">' + esc(t) + '</div>').join('') + (v.fehler.length > 25 ? '<div class="small">… und ' + (v.fehler.length - 25) + ' weitere</div>' : '') : '') +
        (v.hinweise.length ? '<h2 style="font-size:12.5px;margin:12px 0 4px">Hinweise</h2>' + v.hinweise.slice(0, 25).map((t) => '<div class="small">' + esc(t) + '</div>').join('') + (v.hinweise.length > 25 ? '<div class="small">… und ' + (v.hinweise.length - 25) + ' weitere</div>' : '') : '') +
        (v.ungenutzt.length ? '<p class="small" style="margin-top:8px">Nicht verwendete Spalten: ' + esc(v.ungenutzt.join(', ')) + '</p>' : '') +
        '<div style="display:flex;gap:8px;margin-top:12px">' + (v.posten.length ? '<button class="btn br" data-act="oblok">' + v.posten.length + ' Belege übernehmen</button>' : '') + '<button class="btn gh" data-act="oblweg">Verwerfen</button></div></div>';
    }
    return html;
  }

  // ---------- Obligo-Import: Excel (xlsx) und CSV im Browser lesen ----------
  async function zipLesen(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Die Datei ist keine gültige Excel-Datei (.xlsx).');
    const n = dv.getUint16(eocd + 10, true), dateien = {}; let p = dv.getUint32(eocd + 16, true);
    for (let k = 0; k < n && dv.getUint32(p, true) === 0x02014b50; k++) {
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      dateien[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { meth: dv.getUint16(p + 10, true), csize: dv.getUint32(p + 20, true), off: dv.getUint32(p + 42, true) };
      p += 46 + nl + xl + cl;
    }
    const lies = async (name) => {
      const f = dateien[name]; if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), roh = u8.subarray(start, start + f.csize);
      if (f.meth === 0) return new TextDecoder().decode(roh);
      if (f.meth !== 8 || typeof DecompressionStream === 'undefined') throw new Error('Dieser Browser kann die Excel-Datei nicht entpacken. Bitte als CSV speichern.');
      return new Response(new Blob([roh]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    };
    return { dateien, lies };
  }
  async function xlsxZeilen(buf, blattMuster) {
    const z = await zipLesen(buf), xml = (t) => new DOMParser().parseFromString(t || '<x/>', 'application/xml');
    const wb = xml(await z.lies('xl/workbook.xml')), rels = xml(await z.lies('xl/_rels/workbook.xml.rels'));
    const blaetter = [...wb.getElementsByTagName('sheet')];
    if (!blaetter.length) throw new Error('In der Datei wurde kein Tabellenblatt gefunden.');
    const bl = blaetter.find((s) => (blattMuster || /^obligo$/i).test(s.getAttribute('name'))) || blaetter.find((s) => !/anleitung|hinweis|liste/i.test(s.getAttribute('name'))) || blaetter[0];
    const rid = bl.getAttribute('r:id') || bl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = [...rels.getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid);
    const ziel = rel ? rel.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, '') : 'worksheets/sheet1.xml';
    const sst = await z.lies('xl/sharedStrings.xml');
    const texte = sst ? [...xml(sst).getElementsByTagName('si')].map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent).join('')) : [];
    const ws = xml(await z.lies('xl/' + ziel)), zeilen = [];
    [...ws.getElementsByTagName('row')].forEach((r) => {
      const z2 = [];
      [...r.getElementsByTagName('c')].forEach((c) => {
        const ref = c.getAttribute('r') || '', col = ref.replace(/\d+/g, '').split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1, t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0];
        let w = '';
        if (t === 's') w = v ? texte[+v.textContent] || '' : '';
        else if (t === 'inlineStr') w = [...c.getElementsByTagName('t')].map((x) => x.textContent).join('');
        else if (v) w = t === 'str' || t === 'e' ? v.textContent : v.textContent !== '' && !isNaN(+v.textContent) ? +v.textContent : v.textContent;
        if (col >= 0) z2[col] = w;
      });
      zeilen[(+r.getAttribute('r') || zeilen.length + 1) - 1] = z2;
    });
    return { zeilen: Array.from(zeilen, (r) => r || []), blatt: bl.getAttribute('name') };
  }
  function csvZeilen(text) {
    text = text.replace(/^﻿/, '');
    const erste = text.split(/\r?\n/)[0] || '', sep = (erste.match(/;/g) || []).length >= (erste.match(/,/g) || []).length ? ';' : (erste.match(/\t/g) || []).length > (erste.match(/,/g) || []).length ? '\t' : ',';
    const zeilen = []; let z = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === sep) { z.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; z.push(f); zeilen.push(z); z = []; f = ''; }
      else f += c;
    }
    if (f !== '' || z.length) { z.push(f); zeilen.push(z); }
    return { zeilen, blatt: 'CSV (Trennzeichen „' + (sep === '\t' ? 'Tab' : sep) + '“)' };
  }
  const normKopf = (s) => String(s == null ? '' : s).toLowerCase().replace(/\*/g, '').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
  const OBL_SPALTEN = {
    kst: ['kostenstelle', 'kostenstellekost1', 'kost1', 'kst'], proj: ['projekt', 'projektkost2', 'kost2', 'kostentraeger'], ka: ['kostenart'], konto: ['sachkonto', 'konto', 'gegenkonto'],
    lieferant: ['lieferant', 'kreditor', 'lieferantenname', 'rechnungssteller', 'geschaeftspartner', 'partner'], art: ['belegart', 'art', 'dokumenttyp', 'belegtyp'],
    nr: ['belegnummer', 'rechnungsnummer', 'belegnr', 'rechnungsnr', 'bestellnummer'], bezug: ['bestellnummerbezug', 'bezug', 'bestellbezug', 'bestellreferenz'],
    datum: ['belegdatum', 'rechnungsdatum', 'bestelldatum', 'datum'], faellig: ['faelligam', 'faelligkeit', 'faellig', 'faelligkeitsdatum'], liefer: ['liefertermin', 'lieferdatum'],
    ziel: ['zahlungszieltage', 'zahlungsziel'], netto: ['betragnetto', 'netto', 'nettobetrag', 'betragnettoeur'], brutto: ['betragbrutto', 'brutto', 'bruttobetrag', 'betragbruttoeur', 'betrag'],
    ust: ['ustsatz', 'steuersatz', 'mwstsatz', 'ust', 'mwst'], status: ['status', 'freigabestatus'], periode: ['buchungsperiode', 'periode'], quelle: ['quelle'], text: ['bemerkung', 'beschreibung', 'buchungstext', 'text', 'bezeichnung']
  };
  const isoOk = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === iso ? iso : null; };
  const wertDatum = (v) => { if (v === '' || v == null) return ''; if (typeof v === 'number') return v > 20000 && v < 80000 ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : null; const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/))) return isoOk((m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0'));
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return isoOk(m[1] + '-' + m[2] + '-' + m[3]); return null; };
  const wertZahl = (v) => { if (v === '' || v == null) return null; if (typeof v === 'number') return v; let s = String(v).replace(/[€\s ]/g, '').replace(/[−–]/g, '-'); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? null : n; };
  const wertPeriode = (v) => { if (v === '' || v == null) return ''; if (typeof v === 'number') { const d = wertDatum(v); return d ? d.slice(0, 7) : ''; } const s = String(v).trim(); let m; if ((m = s.match(/^(\d{1,2})[./](\d{4})$/))) return m[2] + '-' + m[1].padStart(2, '0'); if ((m = s.match(/^(\d{4})-(\d{2})/))) return m[1] + '-' + m[2]; const d = wertDatum(s); return d ? d.slice(0, 7) : null; };
  function oblAusZeilen(zeilen, datei, blatt) {
    let kopf = -1, map = {};
    for (let i = 0; i < Math.min(zeilen.length, 20) && kopf < 0; i++) {
      const n = zeilen[i].map(normKopf), m2 = {};
      Object.entries(OBL_SPALTEN).forEach(([feld, al]) => { for (const a of al) { const j = n.indexOf(a); if (j >= 0 && !Object.values(m2).includes(j)) { m2[feld] = j; break; } } });
      if (m2.lieferant != null && m2.nr != null) { kopf = i; map = m2; }
    }
    if (kopf < 0) throw new Error('Keine Kopfzeile gefunden. Erwartet werden mindestens die Spalten „Lieferant“ und „Belegnummer“ (oder „Rechnungsnummer“).');
    const kopfZ = zeilen[kopf], genutzt = Object.values(map);
    const ungenutzt = kopfZ.map((h, j) => (h !== '' && h != null && !genutzt.includes(j) ? String(h) : null)).filter(Boolean);
    const fehler = [], hinweise = [], posten = [], schon = {};
    const kaNamen = Object.fromEntries(Object.entries(KA()).map(([k, v]) => [normKopf(v), k]));
    for (let i = kopf + 1; i < zeilen.length; i++) {
      const z = zeilen[i], g = (f) => (map[f] != null ? z[map[f]] : ''), zn = 'Zeile ' + (i + 1) + ': ';
      if (!z.some((x) => x !== '' && x != null)) continue;
      const lieferant = String(g('lieferant') || '').trim(), nr = String(g('nr') || '').trim();
      if (i === kopf + 1 && lieferant === 'Schrauben Lange KG' && nr === 'RE-88210' && /vorlage/i.test(datei)) { hinweise.push(zn + 'Beispielzeile der Vorlage übersprungen.'); continue; }
      const f = [];
      if (!lieferant) f.push('Lieferant fehlt'); if (!nr) f.push('Belegnummer fehlt');
      const datum = wertDatum(g('datum')); if (!datum) f.push(datum === null ? 'Belegdatum nicht lesbar' : 'Belegdatum fehlt');
      const stRoh = String(g('status') || '').trim().toLowerCase(), status = OBL_ST_IN[stRoh]; if (!status) f.push(stRoh ? 'Status „' + g('status') + '“ unbekannt' : 'Status fehlt');
      const kst = String(g('kst') || '').replace(/\D/g, ''), proj = String(g('proj') || '').trim(); if (!kst && !proj) f.push('Kostenstelle oder Projekt fehlt');
      let ust = wertZahl(g('ust')); if (ust == null) ust = 19; if (ust > 0 && ust < 1) ust = Math.round(ust * 100);
      let netto = wertZahl(g('netto')); const brutto = wertZahl(g('brutto'));
      if (netto == null && brutto != null) { netto = Math.round(brutto / (1 + ust / 100) * 100) / 100; hinweise.push(zn + 'Netto aus Brutto berechnet (' + ust + ' % USt).'); }
      if (netto == null) f.push('Betrag fehlt');
      const faellig = wertDatum(g('faellig')), liefer = wertDatum(g('liefer')), periode = wertPeriode(g('periode'));
      if (faellig === null) f.push('Fälligkeit nicht lesbar'); if (liefer === null) f.push('Liefertermin nicht lesbar'); if (periode === null) f.push('Buchungsperiode nicht lesbar');
      if (f.length) { fehler.push(zn + f.join(', ')); continue; }
      const artRoh = normKopf(g('art')), art = artRoh.startsWith('best') ? 'Bestellung' : artRoh.startsWith('gut') ? 'Gutschrift' : status === 'bestellt' ? 'Bestellung' : 'Rechnung';
      const kaRoh = normKopf(g('ka')), ka = kaNamen[kaRoh] || (KA()[kaRoh] ? kaRoh : '') || kaAusKonto(g('konto')) || 'sonst';
      if (!kaRoh && !g('konto')) hinweise.push(zn + 'Keine Kostenart und kein Sachkonto, als „Sonstige Sachkosten“ gezählt.');
      if (art === 'Rechnung' && !faellig) hinweise.push(zn + 'Rechnung ohne Fälligkeit, Delta rechnet mit Belegdatum plus ' + (wertZahl(g('ziel')) || 30) + ' Tagen.');
      const p = { kst, proj, ka, konto: String(g('konto') || ''), lieferant, art, nr, bezug: String(g('bezug') || '').trim(), datum, faellig: faellig || '', liefer: liefer || '', ziel: wertZahl(g('ziel')), netto: art === 'Gutschrift' ? -Math.abs(netto) : netto, ust, status, periode: periode || '', quelle: String(g('quelle') || '').trim() || (/candis/i.test(datei) ? 'Candis' : 'Import'), text: String(g('text') || '').trim() };
      if (hatBudgets()) { const bid = proj ? 'p' + proj.replace(/\D/g, '') : 'k' + kst; if (!BD().some((b) => b.id === bid)) hinweise.push(zn + (proj ? BA('proj') + ' ' + proj : BA('kst') + ' ' + kst) + ' hat kein Budget in Delta, der Beleg zählt nur in der Liquidität.'); }
      const k = oblKey(p); if (schon[k] != null) { hinweise.push(zn + 'Beleg ' + nr + ' von ' + lieferant + ' doppelt, letzte Zeile gilt.'); posten[schon[k]] = p; continue; }
      schon[k] = posten.length; posten.push(p);
    }
    return { datei, blatt, kopf: kopf + 1, posten, fehler, hinweise, ungenutzt };
  }
  async function oblDateiLesen(file) {
    try {
      const buf = await file.arrayBuffer();
      let r;
      if (/\.xlsx$/i.test(file.name)) r = await xlsxZeilen(buf);
      else { let t = new TextDecoder('utf-8').decode(buf); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(buf); r = csvZeilen(t); }
      OBLV = oblAusZeilen(r.zeilen, file.name, r.blatt);
    } catch (err) { OBLV = null; render(); alertHint('Import nicht möglich: ' + esc(err.message || String(err))); return; }
    render();
  }

  // =====================================================================
  // Herkunft berechneter Werte: Jede Summe lässt sich per Klick aufschlüsseln
  // (Grundsatz: Controlling braucht den Detailblick – was ist passiert?)
  // =====================================================================
  // Kennzahlen-Kontext (28.12.2026): Der Controlling-Report öffnet Kennzahlen für seinen Monat und Zeitraum; sonst gelten aktueller Monat und Berechnungsbasis der Ansicht
  let KZX = null;
  const kzI = () => (KZX ? KZX.i : iIst), kzB = () => (KZX ? KZX.basis : +S.kzBasis);
  const HK = { stapel: [], aktuell: null, kto: false };
  let W13 = null;
  function hkZeigen(fn, vonDrawer) {
    if (vonDrawer && HK.aktuell) HK.stapel.push(HK.aktuell); else if (!vonDrawer) HK.stapel = [];
    HK.aktuell = fn; HK.kto = false; fn();
  }
  function hkDrawer(titel, sub, o) {
    const zurueck = HK.stapel.length ? '<button class="mini keep hk-zurueck" data-act="hkback">← zurück</button>' : '';
    const fmt = o.fmt || eur;
    const tab = o.zeilen && o.zeilen.length ? '<table class="t"><thead><tr>' + (o.kopf || ['Bestandteil', 'Betrag']).map((h, n) => '<th class="' + (n === 0 || (o.links || []).includes(n) ? 'l' : '') + '">' + h + '</th>').join('') + '</tr></thead><tbody>' +
      o.zeilen.map((z) => '<tr class="' + (z.cls || '') + '">' + z.zellen.map((c, n) => {
        const links = n === 0 || (o.links || []).includes(n);
        const klick = z.act && n === z.zellen.length - 1 ? ' click" ' + z.act + ' title="Herkunft anzeigen' : '';
        const klick0 = z.act && n === 0 ? ' click" ' + z.act + ' title="Herkunft anzeigen' : '';
        return '<td class="' + (links ? 'l' : '') + (n === 0 ? klick0 : klick) + '">' + c + '</td>';
      }).join('') + '</tr>').join('') +
      (o.summe != null ? '<tr class="s"><td class="l">' + (o.summeLabel || 'Summe') + '</td>' + '<td></td>'.repeat(Math.max(0, (o.kopf || ['', '']).length - 2)) + '<td>' + fmt(o.summe) + '</td></tr>' : '') + '</tbody></table>' : (o.leer ? '<p class="small">' + o.leer + '</p>' : '');
    // formelUnten: Formel unter den Bestandteilen, aufklappbar (Personal)
    const formel = o.formel ? (o.formelUnten ? '<details class="fdet"><summary>Formel</summary><div class="hk-formel" style="margin:8px 0 0">' + o.formel + '</div></details>' : '<div class="hk-formel">' + o.formel + '</div>') : '';
    drawer(titel, sub, zurueck + (o.formelUnten ? '' : formel) + (o.vor || '') + tab + (o.nach || '') + (o.formelUnten ? formel : '') + (o.quelle ? '<p class="hk-quelle"><b>Quelle:</b> ' + o.quelle + '</p>' : ''), o.breit);
  }
  const attr = (o) => Object.entries(o).map(([k, v]) => 'data-' + k + '="' + esc(String(v)) + '"').join(' ');

  // ---------- Branchenkennzahlen der Pakete: Herkunft bis zur Datenreihe je Monat bzw. bis zum Konto ----------
  const trTxt = (def, v) => (v == null || !isFinite(v) ? '–' : def.einheit === '{W}' ? eur(v) : (Math.abs(v) < 100 && v % 1 ? nf1.format(v) : z0(v)) + ' ' + def.einheit);
  const pkZeit = (von, bis) => (von === bis ? M[bis].lang : M[von].kurz + ' – ' + M[bis].kurz);
  const pkQuelle = (blatt) => 'Import „' + esc(PK().vorlage || 'Importvorlage') + '“' + (blatt ? ', Blatt ' + esc(blatt) : '') + ' · ' + esc(PK().quelle || 'Betriebsdaten') + ' · Stand ' + M[kzI()].lang + '. Im Prototyp Musterwerte; im Echtbetrieb kommen sie aus dem Import.';
  const pkKz = (id) => kennzahlen(kzI(), kzB()).find((x) => x.id === id);
  // Bestandteile einer Formel mit Plan und Ist; jeder Bestandteil führt eine Ebene tiefer
  function pkTeileTabelle(kd, a, p, dk, d) {
    const B = data().betrieb;
    const art = { treiber: 'Datenreihe', bwa: 'BWA-Zeile', konto: 'Konto', konst: '', fehlt: 'fehlt' };
    return '<table class="t"><thead><tr><th class="l">Bestandteil</th><th>Plan</th><th>Ist</th></tr></thead><tbody>' + a.teile.map((t, n) => {
      const act = t.typ === 'treiber' ? attr({ act: 'pktr', t: t.key, dk: t.ohneDim ? '' : dk || '', d: t.ohneDim || d == null ? '' : d, von: a.von, bis: a.bis }) : t.typ === 'bwa' ? attr({ act: 'pkbwa', k: t.key, von: a.von, bis: a.bis }) : t.typ === 'konto' && isFinite(t.wert) ? attr({ act: 'pkkto', nr: t.key, von: a.von, bis: a.bis }) : '';
      const f = (x) => (t.typ === 'treiber' ? trTxt(B.tr[t.key].def, x.wert) : t.typ === 'konst' ? nf1.format(x.wert) : isFinite(x.wert) ? eur2(x.wert) : '–');
      const kl = act ? ' click" ' + act + ' title="Herkunft anzeigen' : '';
      return '<tr><td class="l' + kl + '">' + esc(t.bez) + (art[t.typ] ? ' <span class="small">· ' + art[t.typ] + (d != null && t.ohneDim && t.typ !== 'konst' ? ', Gesamtwert' : '') + '</span>' : '') + '</td><td class="small">' + f(p.teile[n] || t) + '</td><td class="' + kl + '">' + f(t) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function pkDimTabelle(k, dk, basis) {
    const B = data().betrieb, dim = B.dimensionen[dk];
    return '<h2 style="font-size:13px;margin:18px 0 8px">Nach ' + dim.name + '</h2><table class="t"><thead><tr><th class="l">' + dim.name + '</th><th>Plan</th><th>Ist</th></tr></thead><tbody>' + dim.werte.map((w, n) => {
      const v = B.kennzahl(k.pk, kzI(), basis, 'ist', dk, n).v, p = k.pk.planFix != null ? k.pk.planFix : B.kennzahl(k.pk, kzI(), basis, 'plan', dk, n).v, act = attr({ act: 'pkkz', id: k.id, dk, d: n });
      return '<tr><td class="l click" ' + act + ' title="Herkunft anzeigen">' + esc(w) + '</td><td class="small">' + k.txt(p) + '</td><td class="click" ' + act + ' title="Herkunft anzeigen">' + k.txt(v) + '</td></tr>';
    }).join('') + '<tr class="s"><td class="l">Gesamt</td><td>' + k.txt(k.plan) + '</td><td>' + k.txt(k.v) + '</td></tr></tbody></table><p class="small" style="margin-top:6px">Der Gesamtwert ist die Formel auf den Gesamtwerten der Datenreihen, kein Durchschnitt der Zeilen.</p>';
  }
  // Abschnitt „Herkunft“ im Kennzahl-Detail
  function pkBlock(k) {
    const B = data().betrieb, kd = k.pk, basis = kzB(), a = B.kennzahl(kd, kzI(), basis, 'ist'), p = B.kennzahl(kd, kzI(), basis, 'plan'), dk = B.dimVon(kd);
    return '<h2 style="font-size:13px;margin:18px 0 8px">Herkunft · ' + pkZeit(a.von, a.bis) + '</h2><div class="hk-formel"><b>' + esc(k.name) + '</b> = ' + esc(kd.worte) + '<br><code>' + esc(kd.formel) + '</code></div>' +
      pkTeileTabelle(kd, a, p, '', null) + (kd.planFix != null ? '<p class="small" style="margin-top:6px">Der Planwert dieser Kennzahl ist fest hinterlegt: ' + k.txt(kd.planFix) + '.</p>' : '') + (dk ? pkDimTabelle(k, dk, basis) : '') + '<p class="hk-quelle"><b>Quelle:</b> ' + pkQuelle() + '</p>';
  }
  // Kennzahl für einen Wert der Dimension (z. B. eine Warengruppe)
  function pkKzDrawer(id, dk, d) {
    const k = pkKz(id); if (!k || !k.pk) return;
    const B = data().betrieb, kd = k.pk, basis = kzB(), dim = B.dimensionen[dk], a = B.kennzahl(kd, kzI(), basis, 'ist', dk, d), p = B.kennzahl(kd, kzI(), basis, 'plan', dk, d);
    const plan = kd.planFix != null ? kd.planFix : p.v;
    const verlauf = []; for (let j = Math.max(0, kzI() - 11); j <= kzI(); j++) verlauf.push(j);
    hkDrawer(esc(k.name) + ' · ' + esc(dim.werte[d]), dim.name + ' · ' + pkZeit(a.von, a.bis) + ' · ' + k.txt(a.v) + ' (Plan ' + k.txt(plan) + ', gesamt ' + k.txt(k.v) + ')', {
      formel: '<b>' + esc(k.name) + '</b> = ' + esc(kd.worte) + '<br><code>' + esc(kd.formel) + '</code>',
      vor: pkTeileTabelle(kd, a, p, dk, d),
      nach: '<h2 style="font-size:13px;margin:18px 0 8px">Verlauf je Monat</h2><table class="t"><thead><tr><th class="l">Monat</th><th>Plan</th><th>Ist</th></tr></thead><tbody>' + verlauf.map((j) => '<tr><td class="l">' + M[j].lang + '</td><td class="small">' + k.txt(kd.planFix != null ? kd.planFix : B.kennzahl(kd, j, 1, 'plan', dk, d).v) + '</td><td>' + k.txt(B.kennzahl(kd, j, 1, 'ist', dk, d).v) + '</td></tr>').join('') + '</tbody></table>',
      quelle: pkQuelle()
    });
  }
  // Datenreihe: Monate im Zeitraum, darunter die Aufschlüsselung nach der Dimension (Summen stimmen exakt)
  function pkTreiberDrawer(key, dk, d, von, bis) {
    const B = data().betrieb, t = B.tr[key]; if (!t) return;
    const def = t.def, basis = kzB();
    if (bis == null) { bis = kzI(); von = Math.max(0, kzI() - basis + 1); }
    if (d != null && def.dim !== dk) d = null;
    const dim = def.dim ? B.dimensionen[def.dim] : null, reihe = d != null ? t.dim[d] : t, ms = mon(von, bis);
    const wie = def.art === 'stamm' ? 'fester Stammwert' : def.art === 'bestand' ? 'Durchschnitt der Monatswerte' : 'Summe der Monatswerte';
    const ges = B.wert(key, von, bis, 'ist', d);
    const herk = def.aus ? (def.aus.bwa ? 'aus der BWA-Zeile „' + bwaName(def.aus.bwa) + '“' : def.aus.konten ? 'aus Konto ' + def.aus.konten.join(', ') : 'abgeleitet aus der Datenreihe „' + B.tr[def.aus.treiber].def.name + '“') : '';
    const exakt = def.aus && (def.aus.bwa || def.aus.konten) && def.f == null && def.fIst == null && d == null;
    const abgleich = exakt ? '<p class="small" style="margin:0 0 10px">Abgestimmt mit der Buchhaltung: Der Gesamtwert entspricht ' + (def.aus.bwa ? '<a href="#" ' + attr({ act: 'pkbwa', k: def.aus.bwa, von, bis }) + '>BWA-Zeile „' + bwaName(def.aus.bwa) + '“</a>' : def.aus.konten.map((nr) => '<a href="#" ' + attr({ act: 'pkkto', nr, von, bis }) + '>Konto ' + nr + '</a>').join(' + ')) + ' im selben Zeitraum.</p>' : '';
    const teilung = dim && d == null ? '<h2 style="font-size:13px;margin:18px 0 8px">Aufschlüsselung nach ' + dim.name + '</h2><table class="t"><thead><tr><th class="l">' + dim.name + '</th><th>Plan</th><th>Ist</th><th>Anteil</th></tr></thead><tbody>' +
      dim.werte.map((w, n2) => { const v = B.wert(key, von, bis, 'ist', n2), act = attr({ act: 'pktr', t: key, dk: def.dim, d: n2, von, bis }); return '<tr><td class="l click" ' + act + ' title="Monate anzeigen">' + esc(w) + '</td><td class="small">' + trTxt(def, B.wert(key, von, bis, 'plan', n2)) + '</td><td class="click" ' + act + ' title="Monate anzeigen">' + trTxt(def, v) + '</td><td class="small">' + (ges ? p1(v / ges * 100) : '–') + '</td></tr>'; }).join('') +
      '<tr class="s"><td class="l">' + (def.art === 'fluss' ? 'Summe' : 'Gesamt') + '</td><td>' + trTxt(def, B.wert(key, von, bis, 'plan')) + '</td><td>' + trTxt(def, ges) + '</td><td>100,0 %</td></tr></tbody></table>' : '';
    hkDrawer(esc(def.name) + (d != null ? ' · ' + esc(dim.werte[d]) : ''), 'Datenreihe · ' + pkZeit(von, bis) + ' · ' + trTxt(def, ges), {
      formel: '<b>' + esc(def.name) + '</b> im Zeitraum = ' + wie + (herk ? ' · ' + herk : ''),
      vor: abgleich, kopf: ['Monat', 'Plan', 'Ist'], fmt: (v) => trTxt(def, v),
      zeilen: ms.map((j) => ({ zellen: [M[j].lang, '<span class="small">' + trTxt(def, reihe.plan[j]) + '</span>', trTxt(def, reihe.ist[j])] })),
      summe: ges, summeLabel: def.art === 'stamm' ? 'Wert' : def.art === 'bestand' ? 'Durchschnitt' : 'Summe',
      nach: teilung + (d != null ? '<p class="small" style="margin-top:8px">Anteil am Gesamtwert der Datenreihe: ' + (B.wert(key, von, bis, 'ist') ? p1(ges / B.wert(key, von, bis, 'ist') * 100) : '–') + '. Unterste verfügbare Ebene: Monatswert je ' + dim.name + ' aus dem Import.</p>' : !dim ? '<p class="small" style="margin-top:8px">Unterste verfügbare Ebene: Monatswert aus dem Import. Diese Datenreihe wird nicht nach einer Dimension geliefert.</p>' : ''),
      quelle: pkQuelle(def.vorlage || 'Betriebsdaten')
    });
  }
  // BWA-Zeile im Zeitraum: Konten mit Vorzeichen, Summe = Wert der Zeile; Klick auf ein Konto zeigt die Buchungen
  function pkBwaDrawer(key, von, bis) {
    const flach = (k, vz) => (bwaTeile(k) ? bwaTeile(k).flatMap((t) => (t[0] === '-' ? flach(t.slice(1), -vz) : flach(t.replace(/^\+/, ''), vz))) : zeileKonten(k).map((kt) => ({ kt, zeile: k, w: vz * kontoWert(kt, von, bis, 'ist') })));
    const zeilen = flach(key, 1), ges = sum(zeilen.map((z) => z.w));
    hkDrawer('BWA-Zeile ' + bwaName(key), pkZeit(von, bis) + ' · ' + eur2(ges), {
      formel: '<b>' + bwaName(key) + '</b> = ' + (bwaTeile(key) ? bwaTeile(key).map((t, n2) => (t[0] === '-' ? '− ' + bwaName(t.slice(1)) : (n2 ? '+ ' : '') + bwaName(t.replace(/^\+/, '')))).join(' ') : 'Summe der zugeordneten Konten'),
      kopf: ['Konto', 'BWA-Zeile', 'Betrag'], links: [1], fmt: eur2,
      zeilen: zeilen.filter((z) => Math.abs(z.w) >= 0.005).map((z) => ({ zellen: [z.kt.nr + ' · ' + esc(z.kt.name), bwaName(z.zeile), eur2(z.w)], act: attr({ act: 'pkkto', nr: z.kt.nr, von, bis }) })),
      summe: ges, summeLabel: bwaName(key), quelle: QUELLE.ist() + '. Aufwandskonten gehen mit negativem Vorzeichen in Ergebniszeilen ein.'
    });
  }

  // ---------- Budgets ----------
  function bhkDrawer(ids, ka, f, mm) {
    const bs = ids.split(',').filter(Boolean).map(budget), zs = bs.map((b) => (ka ? zelle(b, ka) : budZ(b))), z = summe(zs);
    const name = bs.length === 1 ? bs[0].code + ' · ' + esc(bs[0].name) : bs.length + ' Budgets';
    const sub = name + (ka ? ' · ' + KA()[ka] : '') + ' · Jahr ' + BUDJAHR;
    const mon = (m) => M[BJ0 + m].lang;
    const teil = (feld) => {
      // Aufschlüsselung eine Ebene tiefer: mehrere Budgets → je Budget; ein Budget → je Kostenart
      if (bs.length > 1) return bs.map((b, n) => ({ zellen: [b.code + ' · ' + esc(b.name), eur(zs[n][feld])], act: attr({ act: 'bhk', f: f, b: b.id, ka: ka || '' }) }));
      if (!ka) return Object.keys(bs[0].sub).map((k) => ({ zellen: [KA()[k], eur(zelle(bs[0], k)[feld])], act: attr({ act: 'bhk', f: f, b: bs[0].id, ka: k }) }));
      return null;
    };
    if (f === 'jahr') {
      const z1 = teil('jahr'), g = grundPlan(BUDJAHR);
      let zeilen = z1, nach = '';
      if (!z1 && g) {
        const b = bs[0], x = (b.planW || {})[ka] || { keys: [] }, vals = ganzMitRest(x.keys.map((k) => sum(g.z[k].w)), z.jahr);
        zeilen = x.keys.map((k, n) => ({ zellen: ['Konto ' + g.z[k].konto + ' · ' + esc(zeilenText(g.z[k])), eur(vals[n])], act: attr({ act: 'phk', p: g.id, e: 'r', id: k, j: 'jahr' }) }));
        const l = g.verlauf.filter((v) => (v.bud && v.bud.b === b.id && v.bud.ka === ka) || (v.keys || []).some((k) => x.keys.includes(k)));
        nach = '<h2 style="font-size:13px;margin:18px 0 8px">Verlauf</h2>' + (l.length ? '<table class="t"><thead><tr><th class="l">Zeitpunkt</th><th class="l">Wer</th><th class="l">Vorgang</th></tr></thead><tbody>' +
          l.map((v) => '<tr><td class="l small">' + v.am + '</td><td class="l">' + esc(v.wer) + '</td><td class="l" style="white-space:normal">' + esc(v.text) + (v.grund ? '<div class="small">Grund: ' + esc(v.grund) + '</div>' : '') + '</td></tr>').join('') + '</tbody></table>'
          : '<p class="small">Unverändert seit dem Anlegen des Plans „' + esc(g.titel) + '“ (' + esc(g.erstellt.am.slice(0, 10)) + (g.frei ? ', freigegeben ' + esc(g.frei.am.slice(0, 10)) + ' von ' + esc(g.frei.wer) : '') + ').</p>') +
          '<h2 style="font-size:13px;margin:18px 0 8px">Verteilung auf die Monate</h2><table class="t"><thead><tr><th class="l">Monat</th><th>Plan</th></tr></thead><tbody>' + z.plan.map((p, m) => '<tr><td class="l">' + mon(m) + '</td><td>' + eur(p) + '</td></tr>').join('') + '</tbody></table>';
      }
      return hkDrawer('Budget ' + BUDJAHR, sub, { formel: '<b>Budget ' + BUDJAHR + '</b> = ' + (z1 ? 'Summe der ' + (bs.length > 1 ? 'Budgets' : 'Unterbudgets je Kostenart') : 'Planwerte der KOST-Zeilen im Plan „' + esc(gTitel(BUDJAHR)) + '“ (Budget = Plan)'), zeilen, summe: z.jahr, summeLabel: 'Budget ' + BUDJAHR, nach, leer: 'Im Plan gibt es für diese Kostenart keine KOST-Zeile.',
        quelle: 'Plan „' + esc(gTitel(BUDJAHR)) + '“ in Delta' + (g ? ' · ' + esc(pStatusText(g)) : '') + ' · KOST-Zeilen je ' + BA('kst') + ' bzw. ' + BA('proj') + ', Kostenart über das Konto. Budgetänderungen schreiben in den Plan und stehen in dessen Verlauf.' });
    }
    if (f === 'buch') {
      const m = +mm, ist = z.ist[m], titel = 'Buchungen ' + mon(m);
      // Einzelbuchungen: mit Sonderrecht „buch“ oder als Budgetverantwortung für die eigenen Budgets (wie Zeilenrecht eigenes_budget)
      const darfB = (b) => flag('buch') || b.owner === ich().id;
      if (!md().buchungen || !bs.every(darfB)) return hkDrawer(titel, sub, { vor: md().buchungen ? sperre() : SPERRE });
      const bu = bs.flatMap((b) => (ka ? [ka] : Object.keys(b.sub)).flatMap((k) => budBuchungen(b, k, m))).sort((x, y) => x.tag - y.tag || x.beleg.localeCompare(y.beleg));
      return hkDrawer(titel, sub + ' · ' + bu.length + ' Buchungen', { formel: '<b>Ist ' + mon(m) + '</b> = Summe der Buchungen mit ' + (bs.length === 1 ? (bs[0].art === 'proj' ? 'KOST2 ' + bs[0].code.replace(/\D/g, '') + ' (' + BA('proj') + ')' : 'KOST1 ' + bs[0].code.replace(/\D/g, '') + ' (' + BA('kst') + ') ohne KOST2') : 'KOST1 bzw. KOST2 der gewählten Budgets') + (ka ? ', Kostenart ' + KA()[ka] : ''),
        kopf: ['Datum', 'Beleg', 'Buchungstext', 'Konto', 'Gegenkonto', 'KOST1', 'KOST2', 'Betrag'], links: [1, 2, 3, 4, 5, 6], fmt: eur2, breit: true,
        zeilen: bu.map((x) => ({ zellen: [x.datum, '<span class="nw">' + x.beleg + '</span>', esc(x.text) + (ka ? '' : '<div class="small">' + KA()[x.ka] + '</div>'), x.konto, x.gegen, x.kost1 || '–', x.kost2 || '–', eur2(x.betrag)] })), summe: ist, summeLabel: '= Ist ' + M[BJ0 + m].kurz,
        leer: 'In diesem Monat gibt es keine Buchungen.', quelle: 'Buchungsjournal aus DATEV mit KOST1/KOST2 (Musterbuchungen), Stand ' + M[iIst].lang + '. ' + BA('kst', true) + ' zählen Buchungen ohne KOST2, ' + BA('proj', true) + ' die Buchungen mit KOST2.' + (flag('buch') ? '' : ' Sie sehen diese Buchungen als Budgetverantwortung; übrige Einzelbuchungen bleiben geschützt.') });
    }
    if (f === 'aus') {
      const z1 = teil('aus');
      const monate = z.ist.slice(0, bIst() + 1).map((v, m) => ({ m, zellen: [mon(m), eur(z.plan[m]), eur(v), sg(v - z.plan[m])] }));
      return hkDrawer('Ausgegeben', sub, { formel: '<b>Ausgegeben</b> = gebuchte Kosten Januar bis ' + M[iIst].lang + (bs.length === 1 ? ' mit ' + BA(bs[0].art) + ' ' + bs[0].code : '') + (ka ? ', Kostenart ' + KA()[ka] : ''),
        zeilen: z1, summe: z1 ? z.aus : null,
        nach: '<h2 style="font-size:13px;margin:18px 0 8px">Je Monat <span class="small" style="font-weight:400">· Klick auf Ist zeigt die Buchungen</span></h2><table class="t"><thead><tr><th class="l">Monat</th><th>Plan</th><th>Ist</th><th>Δ</th></tr></thead><tbody>' + monate.map((r) => '<tr><td class="l">' + r.zellen[0] + '</td><td>' + r.zellen[1] + '</td><td class="click" ' + attr({ act: 'bhk', f: 'buch', b: ids, ka: ka || '', m: r.m }) + ' title="Buchungen anzeigen">' + r.zellen[2] + '</td><td>' + r.zellen[3] + '</td></tr>').join('') + '<tr class="s"><td class="l">Summe</td><td>' + eur(sum(z.plan.slice(0, bIst() + 1))) + '</td><td>' + eur(z.aus) + '</td><td>' + sg(z.aus - sum(z.plan.slice(0, bIst() + 1))) + '</td></tr></tbody></table>',
        quelle: 'Buchungsjournal mit KOST1/KOST2 aus DATEV (Musterbuchungen), Stand ' + M[iIst].lang + '. Klick auf den Ist-Wert eines Monats zeigt die einzelnen Buchungen.' });
    }
    if (f === 'zu') {
      const ps = bs.flatMap((b) => (ka ? [[b, ka]] : Object.keys(b.sub).map((k) => [b, k]))).flatMap(([b, k]) => zelle(b, k).posten.map((p) => Object.assign({ b, k }, p)));
      return hkDrawer('Zugesagt', sub, { formel: '<b>Zugesagt</b> = offene Bestellungen aus dem ERP (abzüglich bereits eingegangener Rechnungen) + freigegebene Anfragen in Delta + Obligo aus dem Import (Rechnungen und Bestellungen, die noch nicht in der SuSa stehen)',
        kopf: ['Beleg', 'Lieferant · Bezeichnung', 'Quelle', 'Betrag'], links: [1, 2],
        zeilen: ps.map((p) => ({ zellen: [esc(p.nr) + (bs.length > 1 || !ka ? '<div class="small">' + p.b.code + ' · ' + KA()[p.k] + '</div>' : ''), esc(p.lieferant) + '<div class="small">' + esc(p.text || '') + '</div>', '<span class="small">' + esc(p.quelle) + '</span>', eur(p.betrag)] })),
        summe: z.zu, leer: 'Keine offenen Zusagen.', quelle: 'ERP-Bestellungen, Freigaben unter „Budgets und Freigaben“ und der letzte Obligo-Import. Details zur Bewertung unter <a href="#/obligo">Obligo</a>.' });
    }
    if (f === 'frei') {
      const a = (feld) => attr({ act: 'bhk', f: feld, b: ids, ka: ka || '' });
      return hkDrawer('Verfügbar', sub, { formel: '<b>Verfügbar</b> = Budget ' + BUDJAHR + ' − Ausgegeben − Zugesagt',
        zeilen: [{ zellen: ['Budget ' + BUDJAHR, eur(z.jahr)], act: a('jahr') }, { zellen: ['− Ausgegeben', eur(-z.aus)], act: a('aus') }, { zellen: ['− Zugesagt', eur(-z.zu)], act: a('zu') }],
        summe: z.frei, summeLabel: '= Verfügbar', quelle: 'Rechnung aus den drei Werten darüber; jeder lässt sich weiter aufklappen.' });
    }
    if (f === 'hr') {
      const zeilen = [{ zellen: ['Ausgegeben Januar bis ' + M[iIst].kurz, '', '', eur(z.aus)], act: attr({ act: 'bhk', f: 'aus', b: ids, ka: ka || '' }) }];
      z.plan.forEach((p, m) => {
        if (m > bIst()) zeilen.push({ zellen: [mon(m), eur(p), eur(z.obligo[m]), eur(Math.max(p, z.obligo[m]))] });
        else if (z.obligo[m] > 0.5) zeilen.push({ zellen: [mon(m) + ' <span class="small">(Zusage, noch nicht gebucht)</span>', '', eur(z.obligo[m]), eur(z.obligo[m])] });
      });
      return hkDrawer('Hochrechnung Jahresende', sub, { formel: '<b>Hochrechnung</b> = Ausgegeben + für jeden Restmonat der höhere Wert aus Plan und Zusagen · ' + eur(z.hr) + ' = ' + p1(z.jahr ? z.hr / z.jahr * 100 : 0) + ' des Budgets (' + eur(z.jahr) + ')',
        kopf: ['Bestandteil', 'Plan', 'Zusagen', 'angesetzt'], zeilen, summe: z.hr, summeLabel: 'Hochrechnung',
        quelle: 'Ausgegeben aus der SuSa, Plan aus „' + esc(gTitel(BUDJAHR)) + '“, Zusagen aus Bestellungen, Freigaben und Obligo. Status: unter ' + BS().regeln.warn + ' % im Rahmen, ab ' + BS().regeln.warn + ' % knapp, über ' + BS().regeln.grenze + ' % überschreitet.' });
    }
  }

  // ---------- 13-Wochen-Prognose ----------
  const WT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const tagDe = (dt) => WT[dt.getDay()] + ' ' + String(dt.getDate()).padStart(2, '0') + '.' + String(dt.getMonth() + 1).padStart(2, '0') + '.';
  const wocheName = (j) => { const w = W13.wochen[j]; return 'KW ' + W13.kw(w.a) + ' (' + tagDe(w.a).slice(3) + '–' + tagDe(w.e).slice(3) + ')'; };
  function w13Drawer(bid, j) {
    const b = D.BLAETTER.find((x) => x.id === bid), w = W13.wochen[j], zeilen = [];
    for (let t = 0; t < 7; t++) {
      const dt = new Date(w.a); dt.setDate(dt.getDate() + t);
      const v = W13.tagWert[bid][dt.toDateString()]; if (!v) continue;
      const i = M.findIndex((m) => m.y === dt.getFullYear() && m.m === dt.getMonth()), mw = W13.L.werte[bid][i];
      const tage = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
      let at = 0; for (let x = 1; x <= tage; x++) if (new Date(dt.getFullYear(), dt.getMonth(), x).getDay() % 6) at++;
      zeilen.push({ zellen: [tagDe(dt), M[i].lang, eur(mw), b.tag === 'spread' ? '1/' + at + ' (Arbeitstag)' : 'Zahlungstag ' + b.tag + '.', eur(v)], act: attr({ act: 'liqcell', id: bid, i }) });
    }
    const bek = W13.bekannt.filter((e) => e.kat === bid && Math.max(1, oblWoche(e.faellig)) === j + 1);
    const nach = bek.length ? '<h2 style="font-size:13px;margin:18px 0 8px">Davon schon belegt</h2><table class="t"><thead><tr><th class="l">Beleg</th><th class="l">Quelle</th><th class="l">Fällig</th><th>Betrag</th></tr></thead><tbody>' + bek.map((e) => '<tr><td class="l">' + esc(e.text) + '</td><td class="l small">' + esc(e.quelle) + '</td><td class="l">' + isoDe(e.faellig) + (e.ueberfaellig ? ' <span class="badge rt">überfällig</span>' : '') + '</td><td>' + eur(-e.betrag) + '</td></tr>').join('') + '<tr class="s"><td class="l" colspan="3">Summe belegt</td><td>' + eur(sum(bek.map((e) => -e.betrag))) + '</td></tr></tbody></table>' : '';
    hkDrawer(b.name, wocheName(j) + ' · ' + (b.typ === 'ein' ? 'Einzahlung' : 'Auszahlung'), {
      formel: '<b>Wochenwert</b> = Planwerte der Liquiditätsplanung, auf Tage verteilt: ' + (b.tag === 'spread' ? 'gleichmäßig auf die Arbeitstage des Monats' : 'am Zahlungstag ' + b.tag + '. des Monats') + '. Klick auf einen Tag zeigt die Herkunft des Monatswerts.',
      kopf: ['Tag', 'Monat', 'Monatswert', 'Anteil', 'Betrag'], links: [1], zeilen, summe: W13.wsum(bid, w), summeLabel: 'Summe ' + wocheName(j), nach,
      quelle: 'Liquiditätsplanung, Szenario „' + ({ haupt: 'Hauptszenario', opt: 'Optimistisch', pess: 'Pessimistisch' }[S.szen] || S.szen) + '“' + (bek.length ? '; Belege aus offenen Posten und Obligo' : '') + '.' });
  }
  function w13Summe(t, j) {
    const a = (o) => attr(o);
    if (t === 'anf') {
      if (j === 0) return hkDrawer('Anfangsbestand', wocheName(0), { formel: '<b>Anfangsbestand</b> der ersten Woche = Kontostand aller Bankkonten am Ende ' + M[iBank].lang,
        zeilen: [{ zellen: ['Bankbestand Ende ' + M[iBank].lang, eur(W13.anf[0])], act: a({ act: 'bestand', i: iBank }) }], quelle: 'Bankumsätze bzw. Kontoauszüge, letzter Import bis ' + M[iBank].lang + '.' });
      return hkDrawer('Anfangsbestand', wocheName(j), { formel: '<b>Anfangsbestand</b> = Endbestand der Vorwoche', zeilen: [{ zellen: ['Endbestand ' + wocheName(j - 1), eur(W13.end[j - 1])], act: a({ act: 'w13s', t: 'end', j: j - 1 }) }] });
    }
    if (t === 'frei') return hkDrawer('Freie Liquidität', wocheName(j), { formel: '<b>Freie Liquidität</b> = Endbestand + nicht genutzte Kontokorrentlinie',
      zeilen: [{ zellen: ['Endbestand', eur(W13.end[j])], act: a({ act: 'w13s', t: 'end', j }) }, { zellen: ['+ Kontokorrentlinie', eur(md().kkLinie)] }], summe: W13.end[j] + md().kkLinie, summeLabel: '= Freie Liquidität', quelle: 'Kreditlinie aus den Stammdaten des Mandanten.' });
    const zeilen = [{ zellen: ['Anfangsbestand', eur(W13.anf[j])], act: a({ act: 'w13s', t: 'anf', j }) }];
    D.BLAETTER.forEach((b) => { const v = W13.wsum(b.id, W13.wochen[j]); if (v >= 0.5) zeilen.push({ zellen: [(b.typ === 'ein' ? '+ ' : '− ') + b.name, eur(b.typ === 'ein' ? v : -v)], act: a({ act: 'w13', b: b.id, j }) }); });
    hkDrawer('Endbestand', wocheName(j), { formel: '<b>Endbestand</b> = Anfangsbestand + Einzahlungen − Auszahlungen der Woche' + (W13.mind != null && W13.end[j] + md().kkLinie <= W13.mind ? ' · <b class="wn">freie Liquidität inkl. Linie bis zur Mindestliquidität ' + eur(W13.mind) + '</b>' : ''), zeilen, summe: W13.end[j], summeLabel: '= Endbestand' });
  }
  function w13Belegt(bid, j) {
    const b = D.BLAETTER.find((x) => x.id === bid), bek = W13.bekannt.filter((e) => e.kat === bid && Math.max(1, oblWoche(e.faellig)) === j + 1);
    hkDrawer('Davon belegt: ' + b.name, wocheName(j), { formel: 'Auszahlungen, die durch <b>offene Posten</b> der Buchhaltung oder das <b>Obligo</b> schon bekannt sind. Überfälliges zählt in die erste Woche.',
      kopf: ['Beleg', 'Quelle', 'Fällig', 'Betrag'], links: [1, 2], zeilen: bek.map((e) => ({ zellen: [esc(e.text), '<span class="small">' + esc(e.quelle) + '</span>', isoDe(e.faellig), eur(-e.betrag)] })), summe: sum(bek.map((e) => -e.betrag)),
      nach: '<p class="small" style="margin-top:8px">Zum Vergleich geplant: ' + eur(W13.wsum(bid, W13.wochen[j])) + '. <span class="click" style="color:var(--bronze)" ' + attr({ act: 'w13', b: bid, j }) + '>Planwert aufschlüsseln</span></p>' });
  }

  // ---------- Bilanz ----------
  const BIL_NAME = { anlage: 'A. Anlagevermögen', vorr: 'B. I. Vorräte', ford: 'B. II. Forderungen aus Lieferungen und Leistungen', sonstVG: 'B. II. Sonstige Vermögensgegenstände', liquide: 'B. IV. Kasse und Bankguthaben', aktiva: 'Summe Aktiva', ek: 'A. Eigenkapital', erg: 'Ergebnis laufendes Jahr', rst: 'B. Rückstellungen', bankv: 'C. Verbindlichkeiten ggü. Kreditinstituten', kk: 'C. Kontokorrent', vll: 'C. Verbindlichkeiten aus Lieferungen und Leistungen', sonstV: 'C. Sonstige Verbindlichkeiten', passiva: 'Summe Passiva' };
  const BIL_KONTEN = {
    anlage: [['0080', 'Bauten auf eigenen Grundstücken', 0.38], ['0210', 'Maschinen', 0.44], ['0320', 'Pkw und Lkw', 0.06], ['0400', 'Betriebs- und Geschäftsausstattung', 0.12]],
    vorr: [['3970', 'Bestand Roh-, Hilfs- und Betriebsstoffe', 0.46], ['7050', 'Unfertige Erzeugnisse', 0.31], ['7110', 'Fertige Erzeugnisse', 0.23]],
    ford: [['1400', 'Forderungen aus Lieferungen und Leistungen', 0.97], ['1460', 'Zweifelhafte Forderungen', 0.03]],
    sonstVG: [['1500', 'Sonstige Vermögensgegenstände', 0.35], ['1525', 'Kautionen', 0.30], ['1548', 'Vorsteuer im Folgejahr abziehbar', 0.25], ['1590', 'Durchlaufende Posten', 0.10]],
    rst: [['0950', 'Rückstellungen für Pensionen', 0.45], ['0956', 'Steuerrückstellungen', 0.20], ['0970', 'Sonstige Rückstellungen', 0.35]],
    bankv: [['0640', 'Darlehen 4711 Sparkasse Olpe', 0.62], ['0650', 'Darlehen 0815 Volksbank Südwestfalen', 0.38]],
    vll: [['1600', 'Verbindlichkeiten aus Lieferungen und Leistungen', 1]],
    sonstV: [['1790', 'Umsatzsteuer laufendes Jahr', 0.40], ['1741', 'Verbindlichkeiten Lohn- und Kirchensteuer', 0.18], ['1742', 'Verbindlichkeiten soziale Sicherheit', 0.22], ['1700', 'Sonstige Verbindlichkeiten', 0.20]]
  };
  // Konten einer Position: Anteile, das letzte Konto nimmt den Rest (Summe stimmt immer exakt)
  function bilKonten(k, i) {
    const d = data(), v = d.bilanz[i][k];
    if (k === 'liquide' || k === 'kk') return d.bankkonten.map((b, n, all) => [k === 'kk' ? '1210' : n === 0 ? '1200' : '1210', b.name + (k === 'kk' ? ' (Kontokorrent)' : ''), n < all.length - 1 ? v * b.anteil : v - sum(all.slice(0, -1).map((x) => v * x.anteil))]);
    if (k === 'ek') {
      const f = md().faktor, basis = v - d.bilanz[i].erg;
      const kap = STR().kapital;
      return [['0800', 'Gezeichnetes Kapital', kap[0] * f], ['0840', 'Kapitalrücklage', kap[1] * f], ['0860', 'Gewinnvortrag', basis - (kap[0] + kap[1]) * f], ['—', 'Ergebnis laufendes Jahr (aus der BWA)', d.bilanz[i].erg, 'erg']];
    }
    const def = BIL_KONTEN[k]; if (!def) return [];
    let rest = v; return def.map(([nr, n, a], x) => { const w = x === def.length - 1 ? rest : Math.round(v * a); rest -= w; return [nr, n, w]; });
  }
  function bilDrawer(k, i) {
    const d = data(), b = d.bilanz[i], titel = BIL_NAME[k] || k, sub = 'Bilanz zum ' + M[i].lang;
    const verlauf = () => { const ms = []; for (let j = Math.max(0, i - 12); j <= i; j++) ms.push(j);
      return '<h2 style="font-size:13px;margin:18px 0 8px">Verlauf</h2><table class="t"><thead><tr><th class="l">Monatsende</th><th>Wert</th><th>Veränderung</th></tr></thead><tbody>' + ms.map((j) => '<tr><td class="l click" ' + attr({ act: 'bil', k, i: j }) + '>' + M[j].lang + '</td><td>' + eur(d.bilanz[j][k]) + '</td><td>' + (j > 0 ? sg(d.bilanz[j][k] - d.bilanz[j - 1][k]) : '') + '</td></tr>').join('') + '</tbody></table>'; };
    // nach dem letzten Ist: Forderungen, Vorräte und Verbindlichkeiten aus dem Teilplan Working Capital der Grundlage
    if (['ford', 'vorr', 'vll'].includes(k) && i > iIst && d.wc && d.wc.fc[i] && isFinite(d.wc.fc[i][k])) return wcWeltHk(k, i, verlauf());
    if (k === 'aktiva' || k === 'passiva') {
      const pos = k === 'aktiva' ? ['anlage', 'vorr', 'ford', 'sonstVG', 'liquide'] : ['ek', 'rst', 'bankv', 'kk', 'vll', 'sonstV'];
      return hkDrawer(titel, sub, { formel: '<b>' + titel + '</b> = Summe der Positionen', zeilen: pos.map((p) => ({ zellen: [BIL_NAME[p], eur(b[p])], act: attr({ act: 'bil', k: p, i }) })), summe: b[k], summeLabel: titel, nach: verlauf() });
    }
    if (k === 'erg') {
      const ms = []; for (let j = D.idx(M[i].y + '-01'); j <= i; j++) ms.push(j);
      return hkDrawer(titel, sub, { formel: '<b>Ergebnis laufendes Jahr</b> = Summe der Monatsergebnisse (Jahresüberschuss vor Steuern laut BWA) seit Januar',
        zeilen: ms.map((j) => ({ zellen: [M[j].lang + (j > iIst ? ' <span class="small">(Prognose)</span>' : ''), eur(d.zeileWert('jue', j, j <= iIst ? 'ist' : 'fc'))] })), summe: b.erg, summeLabel: 'Ergebnis ' + M[i].y,
        quelle: 'BWA (Erlös- und Aufwandskonten der SuSa). Die Erfolgskonten werden zum Jahresende in das Eigenkapital übernommen.' });
    }
    const konten = bilKonten(k, i);
    const zeilen = konten.map(([nr, n, w, ziel], x) => ({ zellen: [nr + ' · ' + esc(n), eur(w)], act: ziel ? attr({ act: 'bil', k: ziel, i }) : (k === 'liquide' || k === 'kk') ? attr({ act: 'bestand', i: Math.min(i, iBank) }) : attr({ act: 'bilkto', k, n: x, i }) }));
    const extra = k === 'ford' ? '<p class="small" style="margin-top:8px">Die einzelnen offenen Rechnungen je Kunde stehen in der OP-Liste unter <a href="#/erwartet">Erwartete Zahlungen</a>.</p>' : k === 'vll' ? '<p class="small" style="margin-top:8px">Die einzelnen offenen Rechnungen je Lieferant stehen unter <a href="#/erwartet">Erwartete Zahlungen</a> und im <a href="#/obligo">Obligo</a>.</p>' : '';
    hkDrawer(titel, sub, { formel: '<b>' + titel + '</b> = Summe der Salden der zugehörigen Bestandskonten', kopf: ['Konto', 'Saldo'], zeilen, summe: b[k], summeLabel: titel, nach: extra + verlauf(),
      quelle: 'Summen- und Saldenliste ' + M[Math.min(i, iIst)].lang + ' (Bestandskonten, SKR 03)' + (i > iIst ? '; Monate nach ' + M[iIst].kurz + ' sind fortgeschrieben (Prognose)' : '') + '. Im Prototyp sind die Kontensalden Musterwerte; im Echtbetrieb kommen sie aus dem Import.' });
  }
  function bilKontoDrawer(k, n, i) {
    const d = data(), ms = []; for (let j = Math.max(0, i - 12); j <= i; j++) ms.push(j);
    const kt = bilKonten(k, i)[n];
    hkDrawer('Konto ' + kt[0] + ' · ' + esc(kt[1]), BIL_NAME[k] + ' · Stand ' + M[i].lang, { formel: '<b>Saldo zum Monatsende</b> = Saldo Vormonat + Buchungen des Monats (Soll − Haben)',
      kopf: ['Monatsende', 'Saldo', 'Bewegung im Monat'], zeilen: ms.map((j) => { const w = bilKonten(k, j)[n][2], v0 = j > 0 ? bilKonten(k, j - 1)[n][2] : null; return { zellen: [M[j].lang, eur(w), v0 == null ? '' : sg(w - v0)] }; }),
      quelle: 'Summen- und Saldenliste je Monat. Die einzelnen Buchungen auf diesem Bestandskonto erscheinen, sobald das Buchungsjournal importiert ist.' });
  }

  // ---------- Obligo ----------
  function ohkDrawer(q, bid) {
    const OB = oblPosten(), vis = hatBudgets() ? sichtbar() : [], ids = bid ? [bid] : vis.map((b) => b.id);
    const P = OB.posten.filter((p) => p.bid && ids.includes(p.bid) && p.imObligo);
    const sub = bid ? budget(bid).code + ' · ' + esc(budget(bid).name) : vis.length + ' Budgets';
    const erp = BEST().filter((x) => ids.includes(x[1])).map((x) => { const ber = OB.berechnet[x[0]] || 0; return { nr: x[0], b: x[1], lief: x[3], text: x[4], voll: x[5], ber, rest: Math.max(0, x[5] - ber) }; });
    const fre = BS().anfragen.filter((a) => ids.includes(a.budget) && status(a) === 'freigegeben').map((a) => { const v0 = a.betrag * anteilJahr(a.vert), ber = OB.berechnet[a.id] || 0; return { nr: a.id, b: a.budget, lief: a.lieferant, text: a.text, voll: v0, ber, rest: Math.max(0, v0 - ber) }; });
    const erpTab = (xs, titel) => '<h2 style="font-size:13px;margin:16px 0 8px">' + titel + '</h2><table class="t"><thead><tr><th class="l">Nr.</th><th class="l">Lieferant · Bezeichnung</th><th>zugesagt</th><th>bereits berechnet</th><th>Rest im Obligo</th></tr></thead><tbody>' +
      (xs.length ? xs.map((x) => '<tr><td class="l">' + esc(x.nr) + (bid ? '' : '<div class="small">' + budget(x.b).code + '</div>') + '</td><td class="l">' + esc(x.lief) + '<div class="small">' + esc(x.text) + '</div></td><td>' + eur(x.voll) + '</td><td>' + (x.ber ? '− ' + eur(x.ber) : '–') + '</td><td>' + eur(x.rest) + '</td></tr>').join('') : '<tr><td class="l" colspan="5">keine</td></tr>') +
      '<tr class="s"><td class="l" colspan="4">Summe</td><td>' + eur(sum(xs.map((x) => x.rest))) + '</td></tr></tbody></table>';
    const belegTab = (ps, titel) => '<h2 style="font-size:13px;margin:16px 0 8px">' + titel + '</h2><table class="t"><thead><tr><th class="l">Beleg</th><th class="l">Lieferant</th><th class="l">Status</th><th>netto</th></tr></thead><tbody>' +
      (ps.length ? ps.map((p) => '<tr><td class="l">' + esc(p.nr) + '<div class="small">' + isoDe(p.datum) + (bid ? '' : ' · ' + budget(p.bid).code) + ' · ' + KA()[p.kaEff] + '</div></td><td class="l">' + esc(p.lieferant) + '</td><td class="l">' + oblBadge(p) + '</td><td>' + eur(p.netto) + '</td></tr>').join('') : '<tr><td class="l" colspan="4">keine</td></tr>') +
      '<tr class="s"><td class="l" colspan="3">Summe</td><td>' + eur(sum(ps.map((p) => p.netto))) + '</td></tr></tbody></table>';
    const st = (k) => P.filter((p) => p.status === k || (k === 'gebucht' && p.status === 'bezahlt'));
    const gruppen = {
      0: ['Offene Bestellungen (ERP)', () => erpTab(erp, 'ERP-Bestellungen'), 'Bestellungen aus dem ERP, gemindert um Rechnungen, die sich auf sie beziehen (Spalte „Bezug“ im Import).'],
      1: ['Freigaben in Delta', () => erpTab(fre, 'Freigegebene Anfragen'), 'Freigegebene Anfragen (Anteil ' + BUDJAHR + '), gemindert um Rechnungen mit Bezug auf die Anfrage.'],
      2: ['Bestellungen (Candis)', () => belegTab(st('bestellt'), 'Bestellungen aus dem Import'), 'Bestellungen aus dem Obligo-Import, die nicht schon als ERP-Bestellung vorliegen.'],
      3: ['Rechnungen in Freigabe', () => belegTab(st('freigabe'), 'Rechnungen in Freigabe'), 'Eingangsrechnungen, deren Freigabe noch läuft.'],
      4: ['Rechnungen freigegeben', () => belegTab(st('frei'), 'Freigegebene Rechnungen'), 'Freigegeben, aber noch nicht gebucht.'],
      5: ['Gebucht, SuSa fehlt noch', () => belegTab(st('gebucht'), 'Gebucht nach ' + M[iIst].kurz), 'Gebuchte Rechnungen, deren Monat noch nicht als SuSa importiert ist.']
    };
    const quelle = 'ERP-Bestellungen, Freigaben unter „Budgets und Freigaben“ und Obligo-Import' + (oblPosten().st.quelle ? ' (' + esc(oblPosten().st.quelle.datei) + ', ' + oblPosten().st.quelle.am + ')' : '') + '.';
    if (gruppen[q]) { const g = gruppen[q]; return hkDrawer(g[0], sub, { formel: g[2], vor: g[1](), quelle }); }
    const map = { bf: [0, 1], cb: [2], re: [3, 4], gb: [5], zu: [0, 1, 2, 3, 4, 5], alle: [0, 1, 2, 3, 4, 5] }[q] || [];
    const titel = { bf: 'Bestellungen und Freigaben', cb: 'Bestellungen (Candis)', re: 'Rechnungen offen', gb: 'Gebucht, SuSa fehlt noch', zu: 'Obligo gesamt', alle: 'Obligo gesamt' }[q];
    hkDrawer(titel, sub, { formel: '<b>' + titel + '</b> = ' + map.map((n) => gruppen[n][0]).join(' + '), vor: map.map((n) => gruppen[n][1]()).join(''), quelle });
  }

  function herkunftAktion(a, el) {
    const ds = el.dataset, von = !!el.closest('#drawer');
    if (a === 'hkback') { const f = HK.stapel.pop(); HK.aktuell = f || null; HK.kto = false; if (f) f(); return; }
    const fn = {
      bhk: () => bhkDrawer(ds.b, ds.ka || '', ds.f, ds.m),
      w13: () => w13Drawer(ds.b, +ds.j), w13s: () => w13Summe(ds.t, +ds.j), w13b: () => w13Belegt(ds.b, +ds.j),
      bil: () => bilDrawer(ds.k, +ds.i), bilkto: () => bilKontoDrawer(ds.k, +ds.n, +ds.i),
      ohk: () => ohkDrawer(ds.q, ds.b || ''),
      pkkz: () => pkKzDrawer(ds.id, ds.dk, +ds.d), pktr: () => pkTreiberDrawer(ds.t, ds.dk || '', ds.d === '' || ds.d == null ? null : +ds.d, ds.von == null ? null : +ds.von, ds.bis == null ? null : +ds.bis),
      ustb: () => ustDrawer(ds.z, +ds.von, +ds.bis), mindvs: () => mindDrawer(),
      wcw: () => wcWeltHk(ds.k, +ds.i), wcb: () => wcKontoHk(+ds.i, ds.z, { p: null }, WC_ZEILEN[ds.z], M[+ds.i].lang + (+ds.i <= iIst ? ' · Ist' : ' · Prognose'), +ds.i <= iIst ? 'Summen- und Saldenliste ' + M[+ds.i].lang + '; Umsatzsteuersätze aus den Stammdaten bzw. dem Kontenrahmen.' : 'Prognose-BWA (Plan der Grundlage, fortgeschrieben); Umsatzsteuersätze aus den Stammdaten bzw. dem Kontenrahmen.'),
      pkbwa: () => pkBwaDrawer(ds.k, +ds.von, +ds.bis), pkkto: () => { HK.kto = true; kontoBuchungen(ds.nr, +ds.von, +ds.bis, 'ist'); }
    }[a];
    if (fn) hkZeigen(fn, von);
  }

  // ---------- Werte beim Überfahren ----------
  const TIP = document.createElement('div'); TIP.id = 'tip'; TIP.setAttribute('role', 'tooltip'); document.body.appendChild(TIP);
  // Tabellen zeigen Beträge ohne Währungszeichen; die Währung steht einmal zentral beim Mandanten (Kopfzeile, Stammdaten)
  function ohneWaehrung(root) {
    if (!root) return;
    const sym = WS(), re = new RegExp('(\\d)[\\s\\u00a0\\u202f]*' + sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-zÄÖÜäöü])', 'g');
    root.querySelectorAll('td').forEach((td) => { if (!td.textContent.includes(sym)) return; const tw = document.createTreeWalker(td, NodeFilter.SHOW_TEXT); let n; while ((n = tw.nextNode())) if (n.nodeValue.includes(sym)) n.nodeValue = n.nodeValue.replace(re, '$1'); });
  }
  function tipsAus(root) { root.querySelectorAll('[title]').forEach((n) => { if (n.tagName === 'svg' || n.closest('svg')) return; n.dataset.tip = n.getAttribute('title'); n.removeAttribute('title'); }); }
  document.addEventListener('mouseover', (e) => { const n = e.target.closest && e.target.closest('[data-tip]'); if (n && n.dataset.tip) { TIP.textContent = n.dataset.tip; TIP.classList.add('on'); } else TIP.classList.remove('on'); });
  document.addEventListener('mousemove', (e) => { if (!TIP.classList.contains('on')) return; const w = TIP.offsetWidth, h = TIP.offsetHeight; let x = e.clientX + 14, y = e.clientY - h - 10; if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y < 8) y = e.clientY + 18; TIP.style.left = x + 'px'; TIP.style.top = y + 'px'; });
  document.addEventListener('scroll', () => TIP.classList.remove('on'), true);

  // ---------- Tabellen: Filter wie in Excel und Export nach Excel ----------
  const FLT = {};
  const zellText = (td) => { const c = td.cloneNode(true); c.querySelectorAll('.fbtn,.tog,select,button').forEach((x) => { if (x.tagName === 'SELECT') x.replaceWith(document.createTextNode(x.options[x.selectedIndex] ? x.options[x.selectedIndex].text : '')); else x.remove(); }); return c.textContent.replace(/\s+/g, ' ').trim(); };
  const zahlAus = (t) => { const s = t.replace(/ /g, ' ').trim(); const m = s.match(/^([−\-+±]?)\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?\s*(€|%|T€|Mio\. €|Tage|Stk|Stk\/h|h|x|Jahre|pp)?$/); if (!m) return null; const v = parseFloat(m[2].replace(/\./g, '') + (m[3] ? '.' + m[3] : '')); return m[1] === '−' || m[1] === '-' ? -v : v; };
  const datumAus = (t) => { const m = t.match(/^(\d{2})\.(\d{2})\.(\d{4})/); return m ? +(m[3] + m[2] + m[1]) : null; };
  const filterbar = (tb) => { const th = tb.tHead; if (!th || th.rows.length !== 1 || !tb.tBodies[0]) return false; const rs = [...tb.tBodies[0].rows]; return rs.length >= 4 && !rs.some((r) => r.classList.contains('s') || r.classList.contains('h') || r.classList.contains('sub') || r.querySelector('.tog')); };
  function spalte(tb, ci) {
    const rs = [...tb.tBodies[0].rows].filter((r) => !r.classList.contains('fleer'));
    const txt = rs.map((r) => (r.cells[ci] ? zellText(r.cells[ci]) : ''));
    const nz = txt.filter((t) => t && t !== '–'), zahlen = nz.filter((t) => zahlAus(t) != null).length, daten = nz.filter((t) => datumAus(t) != null).length;
    return { txt, art: nz.length && zahlen / nz.length > 0.6 ? 'zahl' : nz.length && daten / nz.length > 0.6 ? 'datum' : 'text' };
  }
  function filtern(tb, key) {
    const f = FLT[key] || { cols: {}, sort: null }; FLT[key] = f;
    const body = tb.tBodies[0], rs = [...body.rows].filter((r) => !r.classList.contains('fleer'));
    if (!tb._orig) tb._orig = rs.slice();
    let sicht = 0;
    tb._orig.forEach((r) => {
      let ok = true;
      Object.entries(f.cols).forEach(([ci, c]) => { const t = r.cells[ci] ? zellText(r.cells[ci]) : ''; if (c.werte && !c.werte.includes(t)) ok = false; if (c.von != null || c.bis != null) { const v = c.art === 'datum' ? datumAus(t) : zahlAus(t); if (v == null || (c.von != null && v < c.von) || (c.bis != null && v > c.bis)) ok = false; } });
      r.style.display = ok ? '' : 'none'; if (ok) sicht++;
    });
    const reihen = f.sort ? tb._orig.slice().sort((a, b) => { const ci = f.sort.ci, ta = a.cells[ci] ? zellText(a.cells[ci]) : '', tb2 = b.cells[ci] ? zellText(b.cells[ci]) : ''; const na = zahlAus(ta), nb = zahlAus(tb2), da = datumAus(ta), db = datumAus(tb2); const v = na != null && nb != null ? na - nb : da != null && db != null ? da - db : ta.localeCompare(tb2, 'de'); return f.sort.dir * v; }) : tb._orig;
    reihen.forEach((r) => body.appendChild(r));
    [...tb.tHead.rows[0].cells].forEach((th, ci) => { const b = th.querySelector('.fbtn'); if (b) b.classList.toggle('on', !!f.cols[ci] || (f.sort && f.sort.ci === ci)); });
    const info = tb._bar && tb._bar.querySelector('.finfo');
    if (info) info.innerHTML = Object.keys(f.cols).length || f.sort ? sicht + ' von ' + tb._orig.length + ' Zeilen' + (Object.keys(f.cols).length ? ' · gefiltert' : '') + (f.sort ? ' · sortiert' : '') + ' <button class="mini" data-fl="reset">Filter löschen</button>' : '';
  }
  function filterMenue(tb, key, ci, th) {
    document.querySelectorAll('.fmenue').forEach((x) => x.remove());
    const sp = spalte(tb, ci), f = FLT[key], c = f.cols[ci] || {};
    const werte = [...new Set(sp.txt)].sort((a, b) => { const na = zahlAus(a), nb = zahlAus(b); return na != null && nb != null ? na - nb : a.localeCompare(b, 'de'); });
    const m = document.createElement('div'); m.className = 'fmenue'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Filter ' + zellText(th));
    m.innerHTML = '<button class="fm-z" data-fl="asc">' + (sp.art === 'text' ? 'Von A bis Z sortieren' : 'Aufsteigend sortieren') + '</button><button class="fm-z" data-fl="desc">' + (sp.art === 'text' ? 'Von Z bis A sortieren' : 'Absteigend sortieren') + '</button><hr>' +
      (sp.art !== 'text' ? '<div class="fm-vb"><label>von<input class="eingabe" data-fl="von" placeholder="' + (sp.art === 'datum' ? 'TT.MM.JJJJ' : 'z. B. 1.000') + '" value="' + (c.vonT || '') + '"></label><label>bis<input class="eingabe" data-fl="bis" placeholder="' + (sp.art === 'datum' ? 'TT.MM.JJJJ' : 'z. B. 50.000') + '" value="' + (c.bisT || '') + '"></label></div><hr>' : '') +
      '<input class="eingabe fm-such" data-fl="such" placeholder="Suchen"><div class="fm-liste"><label><input type="checkbox" data-fl="alle"' + (!c.werte ? ' checked' : '') + '> (Alle auswählen)</label>' +
      werte.map((w) => '<label><input type="checkbox" data-fl="w" value="' + esc(w) + '"' + (!c.werte || c.werte.includes(w) ? ' checked' : '') + '> ' + (w ? esc(w) : '(Leere)') + '</label>').join('') + '</div><div class="fm-fuss"><button class="btn gh" data-fl="clear">Filter löschen</button><button class="btn" data-fl="ok">OK</button></div>';
    document.body.appendChild(m);
    const r = th.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.left)) + 'px'; m.style.top = Math.min(innerHeight - m.offsetHeight - 8, r.bottom + 4) + 'px';
    const tdatum = (t) => { const v = datumAus(t); return v; };
    m.addEventListener('input', (e) => { if (e.target.dataset.fl === 'such') { const q = e.target.value.toLowerCase(); m.querySelectorAll('[data-fl="w"]').forEach((x) => { x.parentNode.style.display = x.value.toLowerCase().includes(q) ? '' : 'none'; }); } });
    m.addEventListener('change', (e) => { if (e.target.dataset.fl === 'alle') m.querySelectorAll('[data-fl="w"]').forEach((x) => { if (x.parentNode.style.display !== 'none') x.checked = e.target.checked; }); });
    m.addEventListener('click', (e) => {
      const a = e.target.dataset && e.target.dataset.fl; if (!a) return;
      if (a === 'asc' || a === 'desc') { f.sort = { ci, dir: a === 'asc' ? 1 : -1 }; m.remove(); filtern(tb, key); return; }
      if (a === 'clear') { delete f.cols[ci]; if (f.sort && f.sort.ci === ci) f.sort = null; m.remove(); filtern(tb, key); return; }
      if (a === 'ok') {
        const boxes = [...m.querySelectorAll('[data-fl="w"]')], an = boxes.filter((x) => x.checked).map((x) => x.value);
        const nc = { art: sp.art };
        if (an.length < boxes.length) nc.werte = an;
        const vT = (m.querySelector('[data-fl="von"]') || {}).value, bT = (m.querySelector('[data-fl="bis"]') || {}).value;
        if (vT) { nc.vonT = vT; nc.von = sp.art === 'datum' ? tdatum(vT) : zahlAus(vT); }
        if (bT) { nc.bisT = bT; nc.bis = sp.art === 'datum' ? tdatum(bT) : zahlAus(bT); }
        if (nc.werte || nc.von != null || nc.bis != null) f.cols[ci] = nc; else delete f.cols[ci];
        m.remove(); filtern(tb, key);
      }
    });
    setTimeout(() => m.querySelector('.fm-such').focus(), 0);
  }
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.fmenue') && !e.target.closest('.fbtn')) document.querySelectorAll('.fmenue').forEach((x) => x.remove()); });

  // Minimaler XLSX-Schreiber (ZIP ohne Kompression)
  const CRC = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(dateien) {
    const enc = new TextEncoder(), teile = [], zentral = []; let off = 0;
    dateien.forEach(([name, text]) => {
      const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
      teile.push(new Uint8Array(h.buffer), n, d);
      const z = new DataView(new ArrayBuffer(46)); z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint32(16, crc, true); z.setUint32(20, d.length, true); z.setUint32(24, d.length, true); z.setUint16(28, n.length, true); z.setUint32(42, off, true);
      zentral.push(new Uint8Array(z.buffer), n); off += 30 + n.length + d.length;
    });
    const zl = zentral.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true); e.setUint32(12, zl, true); e.setUint32(16, off, true);
    return new Blob([...teile, ...zentral, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xesc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const spaltName = (i) => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const XLSX_STIL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts><fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17253F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function excelExport(tb, titel) {
    const zeilen = [[{ t: titel, st: 1 }], [{ t: md().name + ' · Stand ' + jetzt() + ' · Musterdaten', st: 0 }], []];
    [...(tb.tHead ? tb.tHead.rows : [])].forEach((r) => { const z = []; [...r.cells].forEach((c) => { z.push({ t: zellText(c), st: 2 }); for (let i = 1; i < (c.colSpan || 1); i++) z.push({ t: '', st: 2 }); }); zeilen.push(z); });
    [...tb.tBodies].forEach((b) => [...b.rows].forEach((r) => { if (r.style.display === 'none') return; const fett = r.classList.contains('s') || r.classList.contains('h'); const z = []; [...r.cells].forEach((c) => { const t = zellText(c), v = zahlAus(t); z.push(v != null ? { n: v, st: fett ? 4 : 3, dez: /,\d/.test(t) } : { t, st: fett ? 1 : 0 }); for (let i = 1; i < (c.colSpan || 1); i++) z.push({ t: '', st: 0 }); }); zeilen.push(z); }));
    const breite = []; zeilen.forEach((z) => z.forEach((c, i) => { breite[i] = Math.min(60, Math.max(breite[i] || 8, String(c.t != null ? c.t : c.n).length + 2)); }));
    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><cols>' + breite.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' +
      zeilen.map((z, ri) => '<row r="' + (ri + 1) + '">' + z.map((c, ci) => { const ref = spaltName(ci) + (ri + 1); if (c.n != null) return '<c r="' + ref + '" s="' + (c.dez ? (c.st === 4 ? 6 : 5) : c.st) + '"><v>' + c.n + '</v></c>'; return c.t ? '<c r="' + ref + '" t="inlineStr" s="' + c.st + '"><is><t xml:space="preserve">' + xesc(c.t) + '</t></is></c>' : ''; }).join('') + '</row>').join('') + '</sheetData></worksheet>';
    const styles = XLSX_STIL;
    const blattName = xesc(titel.replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31));
    const blob = zip([
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + blattName + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/worksheets/sheet1.xml', sheet], ['xl/styles.xml', styles]
    ]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = ('Delta ' + titel + ' ' + md().kurz + ' ' + new Date().toISOString().slice(0, 10)).replace(/[^\wäöüÄÖÜß\- ]+/g, '').replace(/\s+/g, '_') + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    protokoll('Excel-Export: ' + titel);
  }
  function tabellenAusbauen(root, kontext) {
    [...root.querySelectorAll('table.t')].forEach((tb, i) => {
      if (!tb.tHead && tb.tBodies[0]) { const th = document.createElement('thead'); while (tb.tBodies[0].rows[0] && tb.tBodies[0].rows[0].cells[0] && tb.tBodies[0].rows[0].cells[0].tagName === 'TH') th.appendChild(tb.tBodies[0].rows[0]); if (th.rows.length) tb.insertBefore(th, tb.tBodies[0]); }
      if (!tb.tHead || !tb.tBodies[0] || !tb.tBodies[0].rows.length) return;
      const key = kontext + ':' + S.mandant + ':' + i;
      const titelEl = (tb.closest('.card') || root).querySelector('h2');
      const titel = (titelEl ? titelEl.textContent : '') || (document.querySelector('.top h1') || {}).textContent || 'Tabelle';
      const bar = document.createElement('div'); bar.className = 'tbar';
      bar.innerHTML = '<span class="finfo"></span>' + (flag('export') ? '<button class="mini xl" data-fl="xlsx" title="Tabelle als Excel-Datei herunterladen">' + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg> Excel</button>' : '');
      const anker = tb.closest('.tbox') || tb; anker.parentNode.insertBefore(bar, anker); tb._bar = bar;
      bar.addEventListener('click', (e) => { const a = e.target.closest('[data-fl]'); if (!a) return; if (a.dataset.fl === 'xlsx') excelExport(tb, titel.trim()); if (a.dataset.fl === 'reset') { FLT[key] = { cols: {}, sort: null }; filtern(tb, key); } });
      if (filterbar(tb)) {
        [...tb.tHead.rows[0].cells].forEach((th, ci) => { if (!zellText(th)) return; const b = document.createElement('button'); b.className = 'fbtn'; b.setAttribute('aria-label', 'Filter und Sortierung für ' + zellText(th)); b.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>'; b.addEventListener('click', (e) => { e.stopPropagation(); filterMenue(tb, key, ci, th); }); th.appendChild(b); });
        filtern(tb, key);
      }
    });
  }

  // ---------- Rendern und Ereignisse ----------
  // Hinweis im offenen Fenster (Eingaben bleiben stehen); ohne Fenster oben auf der Seite
  const drawerHinweis = (t) => { const db = document.querySelector('#drawer.on .db'); if (!db) return alertHint(esc(t)); let h = db.querySelector('.dhw'); if (!h) { h = document.createElement('div'); h.className = 'hint wn dhw'; h.style.marginBottom = '8px'; db.prepend(h); } h.innerHTML = '<strong>' + esc(t) + '</strong>'; };
  function alertHint(t) { const n = document.querySelector('main.page'); if (n) { const h = document.createElement('div'); h.className = 'hint'; h.innerHTML = '<strong>' + t + '</strong>'; n.prepend(h); } }
  // ---------- Angemeldeter Benutzer (Datenschicht) ----------
  const LIVE = () => window.DELTA_ICH && !window.DELTA_ICH.demo ? window.DELTA_ICH : null;
  const kuerzel = (n) => (n || '?').split(/[\s@.]+/).filter(Boolean).map((x) => x[0].toUpperCase()).slice(0, 2).join('');
  // ---------- Darstellung: Hell, Dunkel oder wie das Betriebssystem ----------
  const THEMA_KEY = 'delta-thema', dunkelMQ = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const thema = {
    wahl: () => { try { return localStorage.getItem(THEMA_KEY) || 'hell'; } catch (e) { return 'hell'; } },
    aktiv: () => document.documentElement.dataset.thema || 'hell',
    anwenden() { const w = thema.wahl(); document.documentElement.dataset.thema = w === 'auto' ? (dunkelMQ && dunkelMQ.matches ? 'dunkel' : 'hell') : w; },
    setzen(w) { try { localStorage.setItem(THEMA_KEY, w); } catch (e) { /* Speicher gesperrt: gilt nur bis zum Neuladen */ } thema.anwenden(); }
  };
  thema.anwenden();
  if (dunkelMQ && dunkelMQ.addEventListener) dunkelMQ.addEventListener('change', () => { if (thema.wahl() === 'auto') thema.anwenden(); });
  const THEMA_ICO = { hell: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/></svg>',
    dunkel: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>' };
  const themaKnopf = () => { const d = thema.aktiv() === 'dunkel', t = d ? 'Helle Darstellung' : 'Dunkle Darstellung'; return '<button class="thema-knopf keep" data-act="thema" data-v="wechsel" title="' + t + '" aria-label="' + t + '" aria-pressed="' + d + '">' + THEMA_ICO[d ? 'dunkel' : 'hell'] + '</button>'; };
  function kontoKopf() {
    // Wer als Administrator angemeldet ist, kann jederzeit zur eigenen Ansicht zurück (auch aus „Ansicht als“ Präsentation)
    // Ansicht als: Benutzer nach Kanzlei gruppiert, Kanzlei-Administration gekennzeichnet
    const aktive = U.benutzer.filter((b) => b.status === 'aktiv'), ksA = [...new Set(aktive.map(benKanzlei))];
    const optA = (b) => '<option value="' + b.id + '"' + (b.id === U.aktiv ? ' selected' : '') + '>' + esc(b.name) + ' · ' + (b.kadmin ? 'Kanzlei-Administration' : esc(U.rollen[b.rolle].name)) + '</option>';
    const live = LIVE(), demoSel = '<select class="sel" data-chg="als" aria-label="' + (live ? 'Ansicht als (Demo)' : 'Angemeldet als (Demo)') + '">' + ksA.map((k) => '<optgroup label="' + esc(kanzleiObj(k).name) + '">' + aktive.filter((b) => benKanzlei(b) === k).map(optA).join('') + '</optgroup>').join('') + '</select>';
    const kreis = (t) => '<span class="kreis">' + t + '</span>';
    if (!live) return themaKnopf() + '<span class="wer">' + kreis(kuerzel(ich().name)) + demoSel + '</span>';
    return themaKnopf() + '<span class="wer">' + (istAdmin() || live.ist_admin ? demoSel : '') +
      '<button class="konto-knopf" data-act="konto" title="Ihr Konto" aria-label="Ihr Konto: ' + esc(live.name) + '">' + kreis(kuerzel(live.name)) + '<span>' + esc(live.name) + '</span></button></span>';
  }
  async function kontoDrawer(neu) {
    const live = LIVE(); if (!live) return;
    let mfaHtml;
    if (neu) mfaHtml = '<div class="card" style="box-shadow:none;background:#F7F5F1"><b>Zwei-Faktor-Anmeldung einrichten</b><ol class="small" style="padding-left:18px;line-height:1.6;margin:8px 0">' +
      '<li>Authenticator-App öffnen (z. B. Microsoft Authenticator, Google Authenticator oder 1Password).</li><li>Den QR-Code scannen oder den Schlüssel von Hand eingeben.</li><li>Den sechsstelligen Code aus der App hier eintragen.</li></ol>' +
      '<div style="text-align:center;margin:10px 0"><img id="mfa-qr" alt="QR-Code für die Authenticator-App" style="width:180px;height:180px;background:#fff;border-radius:8px;padding:8px"></div>' +
      '<p class="small" style="word-break:break-all">Schlüssel: <code>' + esc(neu.geheim) + '</code></p>' +
      '<label class="small" for="mfa-code" style="display:block;margin:10px 0 4px">Code aus der App</label><input id="mfa-code" class="eingabe" inputmode="numeric" autocomplete="one-time-code" maxlength="7" style="max-width:160px">' +
      '<div style="margin-top:10px"><button class="btn" data-act="mfa-ok" data-id="' + neu.id + '">Bestätigen und aktivieren</button></div></div>';
    else {
      let aktivMfa = false; try { aktivMfa = (await window.DeltaDaten.mfaFaktoren()).some((f) => f.status === 'verified'); } catch (e) {}
      mfaHtml = aktivMfa ? '<p><span class="badge gr">aktiv</span> Bei jeder Anmeldung wird zusätzlich ein Code aus Ihrer Authenticator-App abgefragt.</p><button class="btn gh keep" data-act="mfa-aus">Zwei-Faktor-Anmeldung entfernen</button>'
        : '<p><span class="badge gb">nicht eingerichtet</span> Empfohlen für alle, die Finanzdaten sehen: Neben dem Passwort wird ein Code aus einer App auf dem Handy abgefragt.</p><button class="btn" data-act="mfa-ein">Jetzt einrichten</button>';
    }
    drawer('Ihr Konto', esc(live.mail || live.email || ''),
      '<table class="t"><tr><td class="l">Name</td><td class="l">' + esc(live.name) + '</td></tr><tr><td class="l">E-Mail</td><td class="l">' + esc(live.mail || live.email || '') + '</td></tr><tr><td class="l">Rolle</td><td class="l">' + (live.ist_admin ? 'Administrator Soll-Ist-IQ' : 'Benutzer') + '</td></tr></table>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Zwei-Faktor-Anmeldung</h2><div id="mfa-bereich">' + mfaHtml + '</div>' +
      '<h2 style="font-size:13px;margin:18px 0 8px">Darstellung</h2><div class="pills" role="group" aria-label="Darstellung">' + [['hell', 'Hell'], ['dunkel', 'Dunkel'], ['auto', 'Automatisch']].map(([k, l]) => '<button class="keep' + (thema.wahl() === k ? ' on' : '') + '" data-act="thema" data-v="' + k + '" aria-pressed="' + (thema.wahl() === k) + '">' + l + '</button>').join('') + '</div><p class="small" style="margin-top:6px">Automatisch folgt der Einstellung Ihres Betriebssystems. Berichte und PDFs bleiben hell.</p>' +
      (siehtMuster(ich()) ? '<h2 style="font-size:13px;margin:18px 0 8px">Mustermandanten</h2><p class="small">Stellt den Ausgangsstand der Mustermandanten in diesem Browser wieder her, etwa vor einer Präsentation: Pläne, Budgets und Anfragen, Obligo, Risiko, Kommentare und Stammdaten. Benutzer und Protokoll bleiben.</p><button class="btn gh keep" data-act="musterreset">Mustermandanten zurücksetzen</button>' : '') +
      '<h2 style="font-size:13px;margin:18px 0 8px">Abmelden</h2><p class="small">Beendet die Sitzung in diesem Browser.</p><button class="btn gh keep" data-act="abmelden">Abmelden</button>' +
      '<p class="small" style="margin-top:18px">Passwort ändern: abmelden und auf der Anmeldeseite „Passwort vergessen?“ wählen.</p>');
    const qr = document.getElementById('mfa-qr'); if (qr && neu) qr.src = neu.qr;   // als Eigenschaft setzen: SVG-Daten enthalten Anführungszeichen
  }
  async function kontoAktion(a, el) {
    const D = window.DeltaDaten;
    try {
      if (a === 'konto') return kontoDrawer();
      if (a === 'thema') { const v = el.dataset.v; thema.setzen(v === 'wechsel' ? (thema.aktiv() === 'dunkel' ? 'hell' : 'dunkel') : v); const imKonto = !!el.closest('#drawer'); render(); if (imKonto) kontoDrawer(); return; }
      if (a === 'abmelden') { await D.abmelden(); location.replace('anmeldung.html?hinweis=abgemeldet'); return; }
      if (a === 'mfa-ein') return kontoDrawer(await D.mfaEinrichten());
      if (a === 'mfa-ok') { await D.mfaBestaetigen(el.dataset.id, (document.getElementById('mfa-code') || {}).value || ''); await kontoDrawer(); alertHint('Zwei-Faktor-Anmeldung ist aktiv.'); return; }
      if (a === 'mfa-aus') { await D.mfaEntfernen(); await kontoDrawer(); alertHint('Zwei-Faktor-Anmeldung entfernt.'); return; }
    } catch (e) { alertHint(esc(e.message)); }
  }
  window.addEventListener('delta:angemeldet', () => render());

  // =====================================================================
  // ---------- Risiko und Frühwarnung ----------
  // Grundsätze (Seminar „Frühwarnung in der Steuerberatung“, Rechtsstand 01.12.2026, und CLAUDE.md):
  //  * Delta zeigt Warnsignale und Prüfanlässe. Ob ein Insolvenzgrund vorliegt, stellt nie die Software fest.
  //  * Keine Entwarnung bei einer Lücke unter 10 %, kein Drei-Wochen-Countdown, keine Urteile wie „zahlungsunfähig“.
  //  * Jeder berechnete Wert öffnet seine Herkunft; fehlende Daten werden benannt, nicht geschätzt.
  // =====================================================================
  const dat = (iso) => (iso ? iso.split('-').reverse().join('.') : '–');
  const RD = (m) => D.RISIKO[m || S.mandant] || { gf: 'Geschäftsführung', finanzierungen: [], covenants: [], auffaellig: [], risiken: [], massnahmen: [], befunde: [] };
  const mitMandant = (m, fn) => { const alt = S.mandant; S.mandant = m; try { return fn(); } finally { S.mandant = alt; } };
  const AMP = { gruen: ['unauffällig', '#176350', 'gr'], gelb: ['Rückfrage', '#B07A12', 'gb'], rot: ['Hinweis prüfen', '#B3211A', 'rt'], na: ['nicht verfügbar', '#8A93A3', 'gy'], nicht: ['nicht anwendbar', '#8A93A3', 'gy'] };
  // Frühwarnung je Branchenpaket (pakete.js → risiko): nicht anwendbare Kennzahlen, eigene Bezeichnungen, Sammelkonten.
  // „nicht verfügbar“ = Daten fehlen; „nicht anwendbar“ = die Kennzahl passt nicht zur Branche. Beides zählt nicht für das Segment.
  const RK = () => PK().risiko || {};
  const kzNichtAnwendbar = (id) => (RK().nichtAnwendbar || {})[id];
  const istSammel = (p) => ['(Sammel)'].concat(RK().sammel || []).some((x) => String(p).includes(x));
  const ampDot = (st) => '<i class="rdot" style="background:' + AMP[st][1] + '"></i>';
  const STUFEN = [null, ['Warnsignal', 'beobachten, Wiedervorlage'], ['Rückfrageanlass', 'gezielt nachfragen, Antwort festhalten'], ['Hinweisanlass', 'Geschäftsführung auf möglichen Insolvenzgrund und Prüfpflicht hinweisen'], ['Prüfanlass', 'Prüfung durch die Geschäftsführung bzw. beauftragte Spezialisten'], ['Feststellung', 'nur nach Prüfung durch Rechtsanwalt oder Sachverständige']];
  const stufeChip = (n) => (n ? '<span class="stufe s' + n + '">' + n + ' · ' + STUFEN[n][0] + '</span>' : '<span class="small">–</span>');
  const SEGMENT = {
    gruen: ['Grün', 'jährlich beim Jahresabschluss, Frühwarnung quartalsweise', 'Sachbearbeitung', '#176350'],
    gelb: ['Gelb', 'Frühwarnung monatlich, Rückfrage dokumentieren', 'Sachbearbeitung und Mandatsverantwortung', '#B07A12'],
    rot: ['Rot', 'sofortige Bewertung durch die Mandatsverantwortung, Wiedervorlage 14 Tage', 'Mandatsverantwortung', '#B3211A'],
    akut: ['Akut', 'Bewertung am selben Tag, Gespräch mit der Geschäftsführung, Hinweis in Textform', 'Mandatsverantwortung und Leitung', '#6E1F14']
  };
  const segChip = (s) => '<span class="seg seg-' + s + '">' + SEGMENT[s][0] + '</span>';
  const AUSSAGE = 'Betriebswirtschaftliches Steuerungsinstrument auf Basis der Buchhaltung und der Angaben der Geschäftsführung. Keine Prüfung und keine insolvenzrechtliche Beurteilung.';

  // ---------- gespeicherter Zustand (Prototyp: localStorage; mit Stufe 3 in delta.risiko_* ) ----------
  let RS; try { RS = JSON.parse(localStorage.getItem('delta-risiko-1')) || {}; } catch (e) { RS = {}; }
  const rsSpeichern = () => { try { localStorage.setItem('delta-risiko-1', JSON.stringify(RS)); } catch (e) {} };
  // Mustermandanten auf den Ausgangsstand: alle Speicher je Mandant leeren; beim Neuladen entstehen sie aus den Musterdaten neu
  function musterZuruecksetzen() {
    const ids = D.MANDANTEN.filter((m) => m.muster).map((m) => m.id), muster = (key) => ids.includes(String(key).split(':')[0]);
    ids.forEach((k) => { delete PLS[k]; delete MST[k]; delete OBL[k]; delete RS[k]; delete BUDA[k]; delete ZEF[k]; delete CRS[k]; delete cache[k]; });
    Object.keys(KOMM).filter(muster).forEach((key) => { delete KOMM[key]; });
    Object.entries(KOMM_MUSTER()).filter(([key]) => muster(key)).forEach(([key, v]) => { KOMM[key] = v; });
    planGeaendert(); mstSpeichern(); oblSpeichern(); rsSpeichern(); budSpeichern(); kommSpeichern(); zefSpeichern(); crSpeichern();
    protokoll('Mustermandanten auf den Ausgangsstand zurückgesetzt');
    location.reload();
  }
  function rs(m) {
    const k = m || S.mandant;
    if (!RS[k]) {
      const r = RD(k);
      RS[k] = {
        schwellen: JSON.parse(JSON.stringify(r.schwellen || {})), schwellenLog: JSON.parse(JSON.stringify(r.schwellenLog || [])), migMind: true, ansatz: {}, berichte: [], stress: { ums: 0, kunde: false, mat15: false, ziel15: false, zins2: false },
        risiken: r.risiken.map(([nr, kat, titel, verantw, massnahme, ind, bew]) => ({ nr, kat, titel, verantw, massnahme, ind, status: 'aktiv', pruefung: Z.vt('2027-03-31'),
          bew: bew.map(([q, w, s]) => ({ q, w, s, wer: 'Risikoworkshop', am: bewAm(q) })) })),
        massnahmen: r.massnahmen.map((x) => Object.assign({ art: /^Stundung/.test(x.titel) ? 'stundung' : 'zufluss', hist: [{ status: x.status, wer: 'Erfassung', am: Z.vText('27.11.2026 16:00') }] }, x)),
        befunde: r.befunde.map((b) => ({ nr: b.nr, titel: b.titel, status: b.status, verantw: b.verantw, wv: b.wv, eintraege: b.eintraege.map(([art, am, von, text, stand, quelle, stufe]) => ({ art, am, von, text, stand, quelle, stufe })) }))
      };
      if (k === 'mg') mitMandant('mg', () => mgMuster(RS[k]));
      rsSpeichern();
    }
    // Mindestliquidität je Mandant (05.12.2026): gespeicherte Stände übernehmen die Festlegung aus der Einrichtung
    if (!RS[k].migMind) { const r = RD(k); if (r.schwellen && r.schwellen.liq13 && !RS[k].schwellen.liq13) { RS[k].schwellen.liq13 = r.schwellen.liq13.slice(); RS[k].schwellenLog.push(...JSON.parse(JSON.stringify((r.schwellenLog || []).filter((x) => x.id === 'liq13')))); } RS[k].migMind = true; rsSpeichern(); }
    return RS[k];
  }
  // Musterbetrieb mit Krisensignalen: Stundung und bestrittene Rechnung festhalten, Befund aus dem Finanzstatus anlegen
  function mgMuster(st) {
    const r = RD(), kred = fsPostenRoh().filter((p) => p.seite === 'p' && p.typ === 'kred' && p.gruppe !== 'III').sort((a, b) => b.betrag - a.betrag);
    if (kred[0]) { st.ansatz[kred[0].id] = [{ wert: 'nein-gestundet', grund: r.ansatz.gestundet + ' (' + kred[0].partner + ')', wer: 'Frank Brandt (Geschäftsführung)', am: Z.vText('27.11.2026 16:05') }]; const m2 = st.massnahmen.find((x) => x.id === 'M2'); if (m2) { m2.betrag = Math.round(kred[0].betrag); m2.titel = 'Stundung ' + kred[0].partner + ' bis ' + Z.vText('31.01.2027'); } }
    if (kred[1]) st.ansatz[kred[1].id] = [{ wert: 'bestritten', grund: r.ansatz.bestritten, wer: 'Frank Brandt (Geschäftsführung)', am: Z.vText('28.11.2026 09:30') }];
    const f = finanzstatus(), t42 = f.varianten.find((x) => x.id === 't42');
    st.befunde.push(Z.verschiebe({ nr: 'B-2026-14', titel: 'Lücke im Finanzstatus', status: 'offen', verantw: 'Patrick', wv: '2026-12-02', eintraege: [
      { art: 'erfasst', am: '30.11.2026 08:10', von: 'Patrick', text: 'Finanzstatus zum 30.11.2026: bis 21.12. fällig ' + eur(f.basis.faell) + ', verfügbar ' + eur(f.basis.verf) + ', Lücke ' + eur(f.basis.luecke) + ' (' + p1(f.basis.quote) + '); bis 11.01.2027 wächst die Lücke auf ' + p1(t42.quote) + '. Kontokorrent zum Monatsende überzogen, USt-Zahlungen August und September verspätet, Ratenantrag Lohnsteuer.', stand: 'Bank 30.11.2026, OP-Liste 30.11.2026, SuSa Okt 26 (vorläufig)', quelle: 'Finanzstatus, Frühwarnung, Steuerkonto' },
      { art: 'eingestuft', am: '30.11.2026 08:25', von: 'Patrick', stufe: 4, text: 'Prüfanlass: Die Zahlen sind ein Anhaltspunkt, dass ein Insolvenzgrund, insbesondere Zahlungsunfähigkeit (§ 17 InsO), vorliegen kann. Keine Feststellung durch uns.', stand: '', quelle: '' },
      { art: 'gespraech', am: '30.11.2026 10:30', von: 'Patrick', text: 'Telefonat mit Frank Brandt (einziger Geschäftsführer), 10:30–10:55 Uhr. Befund mit Zahlen erläutert, keine Feststellung. Auf die Pflicht zur sofortigen Prüfung und auf die kurzen gesetzlichen Fristen hingewiesen. Empfehlung: noch heute einen auf Insolvenzrecht spezialisierten Rechtsanwalt einschalten.', stand: '', quelle: 'Telefonat' },
      { art: 'reaktion', am: '30.11.2026 10:55', von: 'Patrick', text: '„Die Automobilkunden rufen im Januar wieder mehr ab, das gleicht sich aus.“ Sagt zu, bis 02.12. mit seiner Rechtsanwältin zu sprechen.', stand: '', quelle: 'Telefonat, möglichst wörtlich' },
      { art: 'hinweis', am: '30.11.2026 11:20', von: 'Patrick', text: 'Schriftlicher Hinweis an die Geschäftsführung per E-Mail mit Lesebestätigung (Textform): Befund, möglicher Insolvenzgrund ohne Feststellung, Pflichten der Geschäftsführung, Empfehlung Rechtsanwalt, Bitte um Rückmeldung bis 02.12.2026.', stand: '', quelle: 'E-Mail, Lesebestätigung 11:42 Uhr', adressat: 'Geschäftsführung (alle Mitglieder)' },
      { art: 'wiedervorlage', am: '30.11.2026 11:25', von: 'Patrick', text: 'Wiedervorlage 02.12.2026: Rückmeldung zur Prüfung einholen, ohne Rückmeldung zweiter Hinweis mit Frist.', stand: '', quelle: '' }] }));
  }

  // ---------- Schwellen ----------
  // [gelb, rot]; Richtung: „hoch“ = je höher, desto schlechter
  const SCHWELLEN = {
    kka: { name: 'Auslastung Kontokorrent', e: '%', std: [85, 100], text: (g, r) => 'gelb ab ' + g + ' % in zwei Monaten, rot ab ' + r + ' % oder Überziehung' },
    rueck: { name: 'Rückstände Finanzamt, SV, Löhne', e: ' Tage', std: [1, 14], text: (g, r) => 'gelb ab ' + g + (g === 1 ? ' Tag' : ' Tagen') + ' Verzug, rot ab ' + r + ' Tagen Verzug (auch noch offen), bei zwei und mehr Verzugsfällen in sechs Monaten oder bei Ratenantrag, Teilzahlung, Vollstreckung' },
    dso: { name: 'Forderungslaufzeit gegenüber Vorjahr', e: ' Tage', std: [15, 30], text: (g, r) => 'gelb ab +' + g + ' Tagen, rot ab +' + r + ' Tagen' },
    dpo: { name: 'Kreditorenlaufzeit gegenüber Vorjahr', e: ' Tage', std: [15, 30], text: (g, r) => 'gelb ab +' + g + ' Tagen, rot ab +' + r + ' Tagen' },
    roh: { name: 'Rohertragsmarge gegenüber Vorjahr', e: ' Pp', std: [3, 5], text: (g, r) => 'gelb ab −' + g + ' Prozentpunkten, rot ab −' + r },
    erg: { name: 'Ergebnis der letzten 12 Monate', e: '', std: [0, 0], text: () => 'gelb negativ, rot negativ und schlechter als vor drei Monaten' },
    ekq: { name: 'Eigenkapitalquote', e: '%', std: [10, 0], text: (g, r) => 'gelb bis ' + g + ' %, rot ' + (r ? 'bis ' + r + ' %' : 'ab null oder negativ (Fehlbetrag)') },
    buch: { name: 'Buchungsrückstand', e: ' Monate', std: [2, 3], text: (g, r) => 'gelb ab ' + g + ' Monaten, rot ab ' + r + ' Monaten' },
    top1: { name: 'Anteil größter Kunde', e: '%', std: [15, 25], text: (g, r) => 'gelb über ' + g + ' %, rot über ' + r + ' %' },
    reich: { name: 'Auftragsreichweite', e: ' Wochen', std: [8, 6], text: (g, r) => 'gelb bis ' + g + ' Wochen, rot bis ' + r + ' Wochen' },
    mat: { name: 'Materialquote gegenüber Plan', e: ' Pp', std: [2, 4], text: (g, r) => 'gelb ab +' + g + ' Prozentpunkten, rot ab +' + r },
    liq13: { name: 'Freie Liquidität in 13 Wochen', e: '', std: [null, 0], text: (g, r, f) => (g == null ? 'Mindestliquidität nicht festgelegt: gelb nicht bewertbar, rot bei null oder darunter' : 'gelb bis zur Mindestliquidität von ' + (f ? f(g) : Math.round(g).toLocaleString('de-DE')) + ', rot bei null oder darunter') + ' (inklusive Kontokorrentlinie)' }
  };
  const schwelle = (id, m) => (rs(m).schwellen[id] || SCHWELLEN[id].std);

  // ---------- Bausteine der Kennzahlen ----------
  const W3 = (key, j, art) => bwaW(key, j - 2, art || 'ist') + bwaW(key, j - 1, art || 'ist') + bwaW(key, j, art || 'ist');
  const W12 = (key, j) => { let s = 0; for (let x = j - 11; x <= j; x++) s += bwaW(key, x, x <= iIst ? 'ist' : 'fc'); return s; };
  const dsoW = (j) => data().bilanz[j].ford / brutto('ums', j - 2, j).wert * 91.25;
  const dpoW = (j) => data().bilanz[j].vll / brutto('mat', j - 2, j).wert * 91.25;
  const rohW = (j) => W3('roh', j) / W3('gl', j) * 100;
  const matW = (j, art) => W3('mat', j, art) / W3('gl', j, art) * 100;
  function kkMonat(j) {
    const d = data(), linie = md().kkLinie, L = d.liq.haupt, ende = Math.max(0, -L.ende[j]) / linie * 100;
    if (buchOk() && j <= iBank) {
      const mo = M[j], tage = new Date(mo.y, mo.m + 1, 0).getDate(), proTag = {};
      d.transaktionen.filter((t) => t.monat === mo.key).forEach((t) => { const tg = +t.iso.slice(8, 10); proTag[tg] = (proTag[tg] || 0) + t.betrag; });
      let b = L.anfang[j], s = 0, max = 0;
      for (let t = 1; t <= tage; t++) { b += proTag[t] || 0; s += Math.max(0, -b); max = Math.max(max, -b); }
      return { wert: s / tage / linie * 100, ende, max: max / linie * 100, art: 'Tagesdurchschnitt aus den Kontoumsätzen', tage };
    }
    return { wert: ende, ende, max: ende, art: 'Stand Monatsende (ohne Kontoumsätze kein Tagesdurchschnitt)' };
  }
  function auffaellig(m) {
    return RD(m).auffaellig.map(([datum, gl, art, text, betrag, quelle, faellig, bezahlt]) => ({ datum, gl, art, text, betrag, quelle, faellig: faellig || null, bezahlt: bezahlt || null, verzug: verzugTage(faellig, bezahlt) }));
  }
  const GL = { fa: 'Finanzamt', sv: 'Sozialversicherung', lohn: 'Löhne', bank: 'Bank', lief: 'Lieferant' };
  const AUF_ART = { verspaetet: 'verspätet', saeumnis: 'Säumniszuschlag', teilzahlung: 'Teilzahlung', rate: 'Ratenantrag', mahnung: 'Mahnung', mahnbescheid: 'Mahnbescheid', vollstreckung: 'Vollstreckung', ruecklast: 'Rücklastschrift' };
  function topKunden() {
    if (!buchOk()) return null;
    const j = partnerJahr(kontenNr('ums'), JI(Y0, 1), iIst), ges = sum(Object.values(j));
    const alle = Object.entries(j).sort((a, b) => b[1] - a[1]).map(([p, v]) => ({ p, v, a: v / ges * 100, sammel: istSammel(p) }));
    // gerundete Beträge mit Rundungsrest auf der letzten Zeile, damit die Aufschlüsselung exakt den Gesamtumsatz ergibt
    const gerundet = alle.map((x) => Math.round(x.v)); if (gerundet.length) gerundet[gerundet.length - 1] += Math.round(ges) - sum(gerundet);
    return { liste: alle.filter((x) => !x.sammel), alle, ges, gerundet };
  }
  function topLieferant() {
    if (!buchOk()) return null;
    const j = partnerJahr(kontenNr('mat'), JI(Y0, 1), iIst), ges = sum(Object.values(j));
    const [p, v] = Object.entries(j).sort((a, b) => b[1] - a[1])[0] || ['–', 0];
    return { p, v, a: ges ? v / ges * 100 : 0, ges };
  }
  function auftragsbestand() {
    const P = md().profil || {}, f = md().faktor * (1 + 2.2 * (P.ums || 0));
    const kunden = (PK().konten || D.KONTEN).filter((k) => k[2] === 'ums' && k[3] > 0).flatMap((k) => k[4]);
    const liste = kunden.map((p) => [p, (D.PARTNER_STAMM[p] || [0, 0, 0, 0])[3] * f]).filter((x) => x[1] > 0);
    return { liste, summe: sum(liste.map((x) => x[1])) };
  }
  // Maßnahmen für die 13 Wochen; Basis = erhalten und zugesagt, Szenario zusätzlich verhandelt
  const MASS_ST = { idee: ['Idee', 'gy'], verhandelt: ['verhandelt', 'gb'], zugesagt: ['zugesagt', 'gr'], erhalten: ['erhalten', 'gr'] };
  const inBasis = (x) => x.status === 'erhalten' || x.status === 'zugesagt';
  function vorschau13() {
    const w = w13Calc('haupt'), ms = rs().massnahmen, kk = md().kkLinie;
    const kum = (f) => { let s = 0; return w.wochen.map((x, j) => { s += sum(ms.filter((m) => f(m) && m.woche === j + 1).map((m) => m.betrag)); return s; }); };
    const mb = kum(inBasis), mv = kum((m) => inBasis(m) || m.status === 'verhandelt');
    // Stress: Kundenzahlungen −10 % und eine Woche später
    let b = w.L.ende[iBank]; const stress = w.wochen.map((x, j) => { const ein = sum(D.BLAETTER.filter((bl) => bl.typ === 'ein').map((bl) => (bl.id === 'kunden' ? 0.9 * (j ? w.wsum('kunden', w.wochen[j - 1]) : 0) : w.wsum(bl.id, x)))); const aus = sum(D.BLAETTER.filter((bl) => bl.typ === 'aus').map((bl) => w.wsum(bl.id, x))); b += ein - aus; return b + mb[j]; });
    const basis = w.end.map((v, j) => v + mb[j]), mitV = w.end.map((v, j) => v + mv[j]);
    const frei = basis.map((v) => v + kk);
    const erste = frei.findIndex((v) => v < 0), ersteMind = w.mind == null ? -1 : basis.findIndex((v) => v + kk <= w.mind);
    return { w, mb, mv, basis, mitV, stress, frei, erste, ersteMind, kk, min: Math.min(...frei), minStress: Math.min(...stress.map((v) => v + kk)) };
  }
  function covenantWert(c, j) {
    const d = data(), b = d.bilanz[j], fin = RD().finanzierungen;
    const art = j <= iIst ? 'Ist' : 'Prognose';
    if (c.k === 'ekq') return { wert: b.ek / b.aktiva * 100, e: ' %', name: 'Eigenkapitalquote', formel: 'Eigenkapital / Bilanzsumme × 100', teile: [['Eigenkapital', b.ek], ['Bilanzsumme', b.aktiva]], art };
    if (c.k === 'nfv') { const e = W12('ebitda', j), n = b.bankv + b.kk - b.liquide; return { wert: n / e, e: ' x', name: 'Nettofinanzverbindlichkeiten / EBITDA', formel: '(Bankdarlehen + Kontokorrent − liquide Mittel) / EBITDA der letzten 12 Monate', teile: [['Bankdarlehen', b.bankv], ['+ Kontokorrent in Anspruch', b.kk], ['− liquide Mittel', -b.liquide], ['EBITDA 12 Monate', e]], art }; }
    if (c.k === 'dscr') { const e = W12('ebitda', j), st = W12('steu', j), z = W12('zins', j), t = sum(fin.filter((f) => f.art === 'darlehen').map((f) => f.tilgung || 0)) * 12; return { wert: (e - st) / (z + t), e: ' x', name: 'Schuldendienstdeckung (DSCR)', formel: '(EBITDA − Ertragsteuern) / (Zinsen + Tilgung), jeweils 12 Monate', teile: [['EBITDA 12 Monate', e], ['− Ertragsteuern', -st], ['Zinsen 12 Monate', z], ['Tilgung 12 Monate', t]], art }; }
    if (c.k === 'kka') { const k = j <= iBank ? kkMonat(j) : { wert: Math.max(0, -d.liq.haupt.ende[j]) / md().kkLinie * 100, art: 'Monatsende laut Liquiditätsplanung' }; return { wert: k.wert, e: ' %', name: 'Ausnutzung Kontokorrent (Ø Monat)', formel: 'durchschnittlich in Anspruch genommener Kontokorrent / Linie × 100 (' + k.art + ')', teile: [['Linie', md().kkLinie]], art: j <= iBank ? 'Ist' : 'Prognose' }; }
    return { wert: NaN, e: '', name: c.k, formel: '', teile: [], art };
  }
  // die nächsten vier Quartalsenden nach dem letzten SuSa-Monat (geschrieben: Dez 26, Mär, Jun, Sep 27)
  const QUARTALE = () => { const a = iIst + (2 - M[iIst].m % 3) + (M[iIst].m % 3 === 2 ? 3 : 0); return [a, a + 3, a + 6, a + 9]; };
  function covenants() {
    return RD().covenants.map((c) => {
      const jetzt = c.k === 'kka' ? iBank : iIst, v = covenantWert(c, jetzt), verl = (x) => (c.richtung === 'min' ? x < c.grenze : x > c.grenze);
      const abstand = c.richtung === 'min' ? (v.wert - c.grenze) / Math.abs(c.grenze) * 100 : (c.grenze - v.wert) / Math.abs(c.grenze) * 100;
      const vorschau = QUARTALE().map((j) => ({ j, v: covenantWert(c, j) }));
      const st = verl(v.wert) ? 'rot' : abstand < 10 || vorschau.some((x) => verl(x.v.wert)) ? 'gelb' : 'gruen';
      return Object.assign({}, c, { v, jetzt, abstand, vorschau, st, verletzt: verl(v.wert), verl });
    });
  }

  // ---------- Finanzstatus (Stichtag = Datenstand der Bank, Drei-Wochen-Sicht bis Tag 21; geschrieben: 30.11. bis 21.12.2026) ----------
  const ANSATZ = {
    ja: ['angesetzt', 1], 'ja-gesetzlich': ['angesetzt: gesetzlich fällig', 1], bestritten: ['Einzelfall: bestritten (angesetzt)', 1],
    'nein-gesperrt': ['nicht angesetzt: verpfändet oder gesperrt', 0], 'nein-unsicher': ['nicht angesetzt: Eingang nicht sicher', 0], 'nein-90': ['nicht angesetzt: über 90 Tage überfällig', 0],
    'nein-aussicht': ['nicht angesetzt: nur in Aussicht gestellt', 0], 'nein-gekuendigt': ['nicht angesetzt: Linie gekündigt oder nicht abrufbar', 0],
    'nein-gestundet': ['nicht angesetzt: schriftlich gestundet', 0], 'nein-faktisch': ['nicht angesetzt: faktisch gestundet (Vorsicht)', 0]
  };
  const ANSATZ_A = ['ja', 'nein-gesperrt', 'nein-unsicher', 'nein-90', 'nein-aussicht', 'nein-gekuendigt'];
  const ANSATZ_P = ['ja', 'ja-gesetzlich', 'bestritten', 'nein-gestundet', 'nein-faktisch'];
  const FS_GRUPPE = { 'aI': 'Aktiva I · am Stichtag verfügbar', 'aII': 'Aktiva II · bis ' + deIso(T21, true) + ' sicher zufließend', 'aIII': 'nach Tag 21 · bis ' + deIso(T42) + ' zufließend', 'pI': 'Passiva I · am Stichtag fällig', 'pII': 'Passiva II · bis ' + deIso(T21, true) + ' fällig werdend', 'pIII': 'nach Tag 21 · bis ' + deIso(T42) + ' fällig werdend' };
  const GESETZLICH = ['ust', 'ertragst', 'sozial', 'loehne'];
  function fsPostenRoh() {
    const d = data(), m = md(), r = RD(), L = d.liq.haupt, out = [], add = (o) => out.push(o);
    const gr = (iso, seite) => (iso < D.HEUTE ? 'I' : iso <= T21 ? 'II' : iso <= T42 ? 'III' : null);
    add({ id: 'kasse', seite: 'a', gruppe: 'I', typ: 'kasse', text: 'Kasse', partner: '', quelle: 'Kassenbuch (SuSa Konto 1000)', faellig: D.HEUTE, betrag: r.kasse != null ? r.kasse : 2500 * m.faktor, auto: 'ja', autoGrund: 'tatsächlich verfügbar' });
    const bestand = L.ende[iBank];
    d.bankkonten.forEach((k) => add({ id: 'bank:' + k.id, seite: 'a', gruppe: 'I', typ: 'bank', text: 'Guthaben ' + k.name, partner: k.iban, quelle: 'Kontoumsätze bis ' + deIso(D.HEUTE), faellig: D.HEUTE, betrag: Math.max(0, bestand * k.anteil), auto: 'ja', autoGrund: bestand > 0 ? 'frei verfügbar, keine Pfändung bekannt' : 'Konto im Soll, kein Guthaben' }));
    const kkFin = r.finanzierungen.filter((f) => f.art === 'kk'), linien = sum(kkFin.map((f) => f.linie)) || m.kkLinie, inA = Math.max(0, -bestand);
    (kkFin.length ? kkFin : [{ id: 'kk', bank: 'Hausbank', linie: m.kkLinie }]).forEach((f) => { const ia = inA * f.linie / linien; add({ id: 'kk:' + f.id, seite: 'a', gruppe: 'I', typ: 'kk', text: 'Freie Kontokorrentlinie ' + f.bank, partner: 'Linie ' + eur(f.linie) + ', in Anspruch ' + eur(ia), quelle: 'Kreditvertrag, Kontostand ' + deIso(D.HEUTE), faellig: D.HEUTE, betrag: Math.max(0, f.linie - ia), auto: 'ja', autoGrund: 'zugesagt und sofort abrufbar; Kündigung oder Covenant-Bruch prüfen' }); });
    (r.gesperrt || []).forEach(([t, v], n) => add({ id: 'gesp:' + n, seite: 'a', gruppe: 'I', typ: 'gesperrt', text: t, partner: '', quelle: 'Sicherheitenvertrag', faellig: D.HEUTE, betrag: v, auto: 'nein-gesperrt', autoGrund: 'nicht frei verfügbar' }));
    zahlungen().forEach((e) => {
      const g = gr(e.faellig);
      if (!g) return;
      if (e.richtung === 'ein' && e.quelle.startsWith('Offener')) {
        if (g === 'I' || g === 'II') { const auto = e.faellig < T90 ? 'nein-90' : e.sicherheit !== 'sicher' ? 'nein-unsicher' : 'ja'; add({ id: e.id, seite: 'a', gruppe: 'II', typ: 'deb', text: e.text, partner: e.partner, quelle: e.quelle + (e.ueberfaellig ? ', überfällig' : ''), faellig: e.faellig, betrag: e.betrag, auto, autoGrund: auto === 'nein-90' ? 'älter als 90 Tage' : auto === 'nein-unsicher' ? 'in der OP-Liste als unsicher markiert' : 'Eingang nach Zahlungsverhalten sicher' }); }
        else add({ id: e.id, seite: 'a', gruppe: 'III', typ: 'deb', text: e.text, partner: e.partner, quelle: e.quelle, faellig: e.faellig, betrag: e.betrag, auto: e.sicherheit !== 'sicher' ? 'nein-unsicher' : 'ja', autoGrund: e.sicherheit !== 'sicher' ? 'als unsicher markiert' : 'Eingang sicher' });
      }
      if (e.richtung === 'aus') {
        const kred = e.quelle.startsWith('Offener'), obl = e.quelle.startsWith('Obligo') && e.sicherheit !== 'geschätzt', wdh = e.quelle === 'Wiederholung';
        if (!(kred || obl || wdh)) return;
        const auto = wdh && GESETZLICH.includes(e.kat) ? 'ja-gesetzlich' : 'ja';
        add({ id: e.id, seite: 'p', gruppe: g, typ: kred ? 'kred' : obl ? 'obligo' : 'wdh', text: e.text, partner: e.partner, quelle: e.quelle, faellig: e.faellig, betrag: -e.betrag, auto, autoGrund: wdh ? 'regelmäßige Zahlungspflicht' : 'Rechnung mit Fälligkeit; ernsthaft eingefordert' });
      }
    });
    auffaellig().filter((a) => a.art === 'rate' && a.betrag).forEach((a, n) => add({ id: 'rueck:' + n, seite: 'p', gruppe: 'I', typ: 'steuer', text: a.text, partner: GL[a.gl], quelle: a.quelle, faellig: a.datum, betrag: a.betrag, auto: 'ja-gesetzlich', autoGrund: 'Ratenantrag ist keine Stundung, solange er nicht bewilligt ist' }));
    rs().massnahmen.filter((x) => x.art === 'zufluss' && x.woche <= 3).forEach((x) => add({ id: 'mass:' + x.id, seite: 'a', gruppe: 'II', typ: 'mass', text: x.titel, partner: x.verantw, quelle: 'Maßnahme ' + MASS_ST[x.status][0] + (x.nachweis ? ': ' + x.nachweis : ''), faellig: D.HEUTE, betrag: x.betrag, auto: inBasis(x) ? 'ja' : 'nein-aussicht', autoGrund: inBasis(x) ? 'verbindlich zugesagt' : 'noch nicht verbindlich' }));
    return out;
  }
  const ansatzVerlauf = (id) => rs().ansatz[id] || [];
  function finanzstatus() {
    const posten = fsPostenRoh().map((p) => { const v = ansatzVerlauf(p.id), a = v.length ? v[v.length - 1].wert : p.auto; return Object.assign(p, { ansatz: a, manuell: v.length > 0, angesetzt: p.betrag * ANSATZ[a][1] }); });
    const s = (seite, gr, f) => sum(posten.filter((p) => p.seite === seite && p.gruppe === gr && (!f || f(p))).map((p) => p.angesetzt));
    const aI = s('a', 'I'), aII = s('a', 'II'), aIII = s('a', 'III'), pI = s('p', 'I'), pII = s('p', 'II'), pIII = s('p', 'III');
    const best = sum(posten.filter((p) => p.ansatz === 'bestritten' && p.gruppe !== 'III').map((p) => p.angesetzt));
    const verh = sum(rs().massnahmen.filter((x) => x.art === 'zufluss' && x.woche <= 3 && x.status === 'verhandelt').map((x) => x.betrag));
    const v = (id, name, verf, faell, hinweis) => { const luecke = faell - verf; return { id, name, verf, faell, luecke, quote: faell ? luecke / faell * 100 : 0, hinweis }; };
    const basis = v('basis', 'Basis: Ansatz wie erfasst', aI + aII, pI + pII, 'Stichtag ' + deIso(D.HEUTE) + ' und fällig Werdendes bis ' + deIso(T21));
    const varianten = [basis];
    if (best) varianten.push(v('best', 'Bestrittene Rechnungen außer Ansatz', aI + aII, pI + pII - best, 'nur, wenn die Einwendungen berechtigt sind; rechtliche Würdigung im Einzelfall'));
    varianten.push(v('t42', 'Entwicklung bis Tag 42 (' + deIso(T42) + ')', aI + aII + aIII, pI + pII + pIII, 'zeigt, ob die Lücke nach Tag 21 wächst'));
    if (verh) varianten.push(v('verh', 'Zusätzlich verhandelte Maßnahmen', aI + aII + verh, pI + pII, 'nur, wenn die Mittel belastbar gesichert sind'));
    return { posten, aI, aII, aIII, pI, pII, pIII, basis, varianten, best };
  }
  // Einordnung nach BGH-Linie: ab 10 % Lücke regelmäßig, darunter, wenn absehbar ist, dass die Lücke demnächst 10 % erreicht (q42 = Lücke bis Tag 42)
  function fsEinordnung(q, q42) {
    const tendenz = q42 != null && q42 > Math.max(0, q) + 0.5;
    if (q > 0 && q < 10 && q42 >= 10) return { st: 'rot', titel: 'Prüfanlass: Lücke wächst', text: 'Die Lücke liegt bis Tag 21 unter 10 %, wächst aber bis Tag 42 auf ' + p1(q42) + '. Ist absehbar, dass sie demnächst 10 % erreicht, kann ebenfalls Zahlungsunfähigkeit (§ 17 InsO) vorliegen. Die Geschäftsführung muss das sofort prüfen (lassen), in der Regel mit einem auf Insolvenzrecht spezialisierten Rechtsanwalt. Delta trifft keine Feststellung.' };
    if (q <= 0 && q42 > 0) return { st: 'gelb', titel: 'Lücke nach Tag 21 – keine Entwarnung', text: 'Bis Tag 21 decken die angesetzten Mittel die fälligen Verbindlichkeiten, bis Tag 42 entsteht aber eine Lücke von ' + p1(q42) + '. Entwicklung eng verfolgen.' };
    if (q >= 10) return { st: 'rot', titel: 'Prüfanlass', text: 'Die Lücke beträgt 10 % oder mehr der fälligen Verbindlichkeiten. Das ist ein Anhaltspunkt, dass Zahlungsunfähigkeit (§ 17 InsO) vorliegen kann. Ob das so ist, muss die Geschäftsführung sofort prüfen (lassen), in der Regel mit einem auf Insolvenzrecht spezialisierten Rechtsanwalt. Delta trifft keine Feststellung.' };
    if (q > 0) return { st: 'gelb', titel: 'Lücke unter 10 % – keine Entwarnung', text: 'Eine Lücke unter 10 % ist kein sicherer Hafen. Entscheidend ist, ob sie demnächst wächst.' + (tendenz ? ' Bis Tag 42 wächst sie auf ' + p1(q42) + '.' : ' Entwicklung nach Tag 21 und Einwendungen prüfen.') };
    return { st: 'gruen', titel: 'Keine Lücke nach den angesetzten Posten', text: 'Im Drei-Wochen-Zeitraum decken die angesetzten Mittel die fälligen Verbindlichkeiten. Das ist eine Rechnung auf Basis der erfassten Posten, keine Beurteilung der Zahlungsfähigkeit.' + (tendenz ? '' : '') };
  }

  // ---------- Umsatzsteuer je Konto (Forderungs- und Kreditorenlaufzeit) ----------
  // Satz je Erlös- bzw. Materialkonto: festgelegt beim Mandanten (Stammdaten, mit Verlauf), sonst Automatikkonto des Kontenrahmens, sonst fehlt er und wird benannt.
  // Kontenrahmen: DATEV-Automatikkonten mit festem Satz (SKR04 und SKR03). Bei innergemeinschaftlichem Erwerb rechnet der Lieferant ohne Umsatzsteuer ab.
  const UST_KR = {
    4120: [0, 'steuerfreie Ausfuhr Drittland'], 8120: [0, 'steuerfreie Ausfuhr Drittland'], 4125: [0, 'steuerfreie innergemeinschaftliche Lieferung'], 8125: [0, 'steuerfreie innergemeinschaftliche Lieferung'],
    4300: [7, 'Erlöse 7 %'], 8300: [7, 'Erlöse 7 %'], 4337: [0, 'Steuerschuld beim Leistungsempfänger (§ 13b UStG)'], 8337: [0, 'Steuerschuld beim Leistungsempfänger (§ 13b UStG)'],
    4400: [19, 'Erlöse 19 %'], 8400: [19, 'Erlöse 19 %'], 4710: [7, 'Erlösschmälerungen 7 %'], 8710: [7, 'Erlösschmälerungen 7 %'], 4720: [19, 'Erlösschmälerungen 19 %'], 8720: [19, 'Erlösschmälerungen 19 %'],
    5300: [7, 'Wareneingang 7 % Vorsteuer'], 3300: [7, 'Wareneingang 7 % Vorsteuer'], 5400: [19, 'Wareneingang 19 % Vorsteuer'], 3400: [19, 'Wareneingang 19 % Vorsteuer'],
    5425: [0, 'innergemeinschaftlicher Erwerb, Rechnung ohne Umsatzsteuer'], 3425: [0, 'innergemeinschaftlicher Erwerb, Rechnung ohne Umsatzsteuer']
  };
  const UST_ZEILE = { ums: 'Erlöse (Forderungslaufzeit)', mat: 'Material und Fremdleistungen (Kreditorenlaufzeit)' };
  function ustVerlauf(nr, m) {
    const mid = m || S.mandant, seed = ((D.UST_FEST || {})[mid] || {})[nr], eig = (MST[mid] && MST[mid].ust && MST[mid].ust[nr]) || [];
    return (seed ? [{ satz: seed[0], grund: seed[1], wer: seed[2], am: seed[3], alt: null }] : []).concat(eig);
  }
  function ustSatz(nr, m) {
    const v = ustVerlauf(nr, m); if (v.length) { const x = v[v.length - 1]; return { satz: x.satz, quelle: 'festgelegt', x, verlauf: v }; }
    const kr = UST_KR[nr]; if (kr) return { satz: kr[0], quelle: 'kontenrahmen', text: kr[1], verlauf: [] };
    return { satz: null, quelle: 'fehlt', verlauf: [] };
  }
  const ustHerkunft = (u) => (u.quelle === 'festgelegt' ? 'festgelegt ' + u.x.am.slice(0, 10) + ' · ' + esc(u.x.wer) + (u.x.grund ? ' · ' + esc(u.x.grund) : '') : u.quelle === 'kontenrahmen' ? 'Kontenrahmen: ' + u.text : '<b class="neg">fehlt</b>');
  const ustTxt = (v) => (v == null ? '–' : nf1.format(v).replace(',0', '') + ' %');
  // Brutto einer BWA-Zeile über Monate von–bis: je Konto netto × (1 + Satz). Fehlt ein Satz, gibt es keinen Wert (NaN) und die Konten werden genannt.
  function brutto(zeile, von, bis) {
    const teile = Object.values(data().konten).filter((k) => k.zeile === zeile).map((k) => { const netto = kontoWert(k, von, bis, 'ist'), u = ustSatz(k.nr); return { k, netto, u, brutto: u.satz == null ? null : netto * (1 + u.satz / 100) }; }).filter((t) => Math.abs(t.netto) >= 0.005);
    const fehlt = teile.filter((t) => t.brutto == null);
    return { teile, fehlt, netto: sum(teile.map((t) => t.netto)), wert: fehlt.length ? NaN : sum(teile.map((t) => t.brutto)) };
  }
  const ustFehltText = (b) => 'USt-Satz fehlt für Konto ' + b.fehlt.map((t) => t.k.nr).join(', ');
  function ustDrawer(zeile, von, bis) {
    const b = brutto(zeile, von, bis), gr = b.teile.map((t) => (t.brutto == null ? null : Math.round(t.brutto)));
    if (!b.fehlt.length && gr.length) gr[gr.length - 1] += Math.round(b.wert) - sum(gr);
    hkDrawer((zeile === 'ums' ? 'Umsatz' : 'Materialaufwand') + ' brutto', M[von].kurz + ' – ' + M[bis].kurz, { breit: true,
      formel: '<b>Brutto</b> = Summe je Konto: netto × (1 + Umsatzsteuersatz des Kontos). Der Satz kommt aus den Stammdaten des Mandanten, sonst aus dem Kontenrahmen (Automatikkonto). Ein Mischsatz wird nicht angenommen.',
      kopf: ['Konto', 'netto', 'Satz', 'Herkunft des Satzes', 'brutto'], links: [3],
      zeilen: b.teile.map((t, n) => ({ zellen: [t.k.nr + ' ' + esc(t.k.name), '<span class="click" data-act="pkkto" data-nr="' + t.k.nr + '" data-von="' + von + '" data-bis="' + bis + '">' + eur(t.netto) + '</span>', ustTxt(t.u.satz), ustHerkunft(t.u), gr[n] == null ? '–' : eur(gr[n])] })),
      summe: b.fehlt.length ? null : Math.round(b.wert), summeLabel: '= brutto',
      nach: b.fehlt.length ? '<p class="small"><b class="neg">' + ustFehltText(b) + '.</b> Ohne Satz rechnet Delta keine Laufzeit. <a href="#/daten">In den Stammdaten festlegen</a>.</p>' : '',
      quelle: 'BWA-Konten aus der Summen- und Saldenliste; Sätze aus den Stammdaten des Mandanten bzw. dem Kontenrahmen.' });
  }

  // Stammdaten: Umsatzsteuersatz je Erlös- und Materialkonto, mit Verlauf
  function ustKarte() {
    const d = data(), darf = permR('daten') === 2, von = Math.max(0, iIst - 11);
    const konten = (z) => Object.values(d.konten).filter((k) => k.zeile === z && Math.abs(kontoWert(k, von, iIst, 'ist')) >= 0.5);
    const vl = (u) => (u.verlauf.some((x) => x.alt != null) || u.verlauf.length > 1 ? '<div>' + u.verlauf.map((x) => (x.alt == null ? '–' : ustTxt(x.alt)) + ' → ' + ustTxt(x.satz) + ' (' + x.am.slice(0, 10) + ', ' + esc(x.wer) + ')').join(' · ') + '</div>' : '');
    const tab = (z) => { const ks = konten(z); if (!ks.length) return ''; return '<h3 class="ust-h">' + UST_ZEILE[z] + '</h3><div class="tbox"><table class="t"><thead><tr><th class="l">Konto</th><th>Ist 12 Monate</th><th>Satz</th><th class="l">Herkunft und Verlauf</th>' + (darf ? '<th class="l">Ändern</th>' : '') + '</tr></thead><tbody>' +
      ks.map((k) => { const u = ustSatz(k.nr); return '<tr data-konto="' + k.nr + '"><td class="l">' + k.nr + ' ' + esc(k.name) + '</td><td>' + z0(kontoWert(k, von, iIst, 'ist')) + '</td><td>' + (u.satz == null ? '<b class="neg">fehlt</b>' : ustTxt(u.satz)) + '</td><td class="l small ust-hk">' + ustHerkunft(u) + vl(u) + '</td>' +
        (darf ? '<td class="l"><span class="ust-edit"><input class="eingabe zahl' + (u.quelle === 'festgelegt' ? ' man' : '') + '" data-ust="' + k.nr + '" value="' + (u.satz == null ? '' : String(u.satz).replace('.', ',')) + '" inputmode="decimal" aria-label="Umsatzsteuersatz Konto ' + k.nr + ' in Prozent"><input class="eingabe" data-ustg="' + k.nr + '" placeholder="Grund" aria-label="Grund für Konto ' + k.nr + '"><button class="mini" data-act="ustok" data-k="' + k.nr + '">übernehmen</button></span></td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>'; };
    const fehlt = ['ums', 'mat'].flatMap((z) => konten(z).filter((k) => ustSatz(k.nr).satz == null));
    return '<div class="card"><div class="hd"><h2>Umsatzsteuer je Konto</h2><span class="small">für Forderungs- und Kreditorenlaufzeit</span></div><p class="small">Forderungen und Verbindlichkeiten enthalten Umsatzsteuer, Umsatz und Material in der BWA nicht. Delta rechnet deshalb jedes Erlös- und Materialkonto mit seinem eigenen Satz auf brutto. Der Satz kommt aus der Festlegung hier, sonst aus dem Kontenrahmen (Automatikkonten). Einen Mischsatz nimmt Delta nicht an: Fehlt ein Satz, bleibt die Laufzeit leer.' + (darf ? '' : ' Ändern kann, wer „Daten und Import“ bearbeiten darf.') + '</p>' +
      (fehlt.length ? '<div class="hint"><strong>Satz fehlt für Konto ' + fehlt.map((k) => k.nr).join(', ') + '.</strong> Bis zur Festlegung zeigt Delta keine Forderungs- bzw. Kreditorenlaufzeit.</div>' : '') + tab('ums') + tab('mat') + '</div>';
  }

  // ---------- Mindestliquidität ----------
  // Je Mandant festgelegt (Frühwarnung: gelbe Schwelle der freien Liquidität), sonst nicht festgelegt. Vorschlag aus der Planung, nie automatisch übernommen.
  const mindLiq = (m) => { const v = schwelle('liq13', m)[0]; return v == null ? null : v; };
  const MIND_TEILE = [['loehne', 0], ['sozial', 0], ['tilgung', 0], ['zinsen', 0], ['miete', 1], ['ust', 1], ['ertragst', 1]];
  function mindVorschlag() {
    const L = data().liq.haupt, w = (b, i) => ((L.werte[b] || [])[i] || 0), nm = (b) => (D.BLAETTER.find((x) => x.id === b) || { name: b }).name;
    const monate = [1, 2, 3].map((n) => { const i = iBank + n; const teile = MIND_TEILE.map(([b, d]) => ({ b, j: i + d, name: nm(b), v: w(b, i + d) })); return { i, teile, summe: sum(teile.map((t) => t.v)) }; });
    const max = monate.reduce((a, x) => (x.summe > a.summe ? x : a));
    return { monate, max, wert: Math.ceil(max.summe / 1000) * 1000 };
  }
  function mindDrawer() {
    const vs = mindVorschlag(), mx = vs.max, gr = mx.teile.map((t) => Math.round(t.v)); gr[gr.length - 1] += Math.round(mx.summe) - sum(gr);
    hkDrawer('Vorschlag Mindestliquidität', 'Monatswechsel ' + M[mx.i].kurz + ' / ' + M[mx.i + 1].kurz + ' · ' + eur(vs.wert), {
      formel: '<b>Vorschlag</b> = Pflichtzahlungen um den Monatswechsel laut Planung: Löhne und Gehälter, Sozialversicherung und Lohnsteuer, Tilgung und Zinsen zum Monatsende, dazu Miete, Umsatzsteuer und Ertragsteuer-Vorauszahlungen Anfang des Folgemonats. Maßgeblich ist der höchste der nächsten drei Monatswechsel, aufgerundet auf volle Tausend. Kundenzahlungen in diesen Tagen sind nicht eingerechnet.',
      kopf: ['Zahlung', 'Monat', 'Betrag'], links: [1],
      zeilen: mx.teile.map((t, n) => ({ zellen: [t.name, M[t.j].lang, eur(gr[n])] })).concat([{ zellen: ['Aufgerundet auf volle Tausend', '', eur(vs.wert - Math.round(mx.summe))] }]),
      summe: vs.wert, summeLabel: '= Vorschlag',
      nach: '<table class="t" style="margin-top:10px"><thead><tr><th class="l">Monatswechsel</th><th>Pflichtzahlungen</th></tr></thead><tbody>' + vs.monate.map((x) => '<tr><td class="l">' + M[x.i].kurz + ' / ' + M[x.i + 1].kurz + (x === mx ? ' <span class="small">(höchster)</span>' : '') + '</td><td>' + eur(x.summe) + '</td></tr>').join('') + '</tbody></table>' +
        '<p class="small">Der Vorschlag ist ein Anhaltspunkt aus der Planung. Festgelegt wird die Mindestliquidität mit dem Mandanten, etwa mit Blick auf Saisonspitzen, Sonderzahlungen oder Sicherheitsabschläge der Bank.</p>',
      quelle: 'Liquiditätsplanung (Hauptszenario), Kategorien der Auszahlungen.' });
  }

  // ---------- Rückstände Finanzamt, Sozialversicherung, Löhne ----------
  // Verzug = Zahltag − Fälligkeit; noch offen (oder erst nach dem Stichtag bezahlt): Stichtag − Fälligkeit.
  function verzugTage(faellig, bezahlt, bis) {
    const st = bis || D.HEUTE; if (!faellig || faellig > st) return null;
    return Math.round((new Date((!bezahlt || bezahlt > st ? st : bezahlt) + 'T00:00:00Z') - new Date(faellig + 'T00:00:00Z')) / 864e5);
  }
  const sechsMonateVor = (iso) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 6); return d.toISOString().slice(0, 10); };
  // Betrachtet: Auffälligkeiten der letzten sechs Monate und alle bis zum Stichtag noch offenen Rückstände, gleich wie alt
  function rueckstaende(m) {
    const st = D.HEUTE, ab = sechsMonateVor(st), [g, r] = schwelle('rueck', m);
    const offenAm = (a) => !!a.faellig && a.faellig <= st && (!a.bezahlt || a.bezahlt > st);
    const alle = auffaellig(m).filter((a) => ['fa', 'sv', 'lohn'].includes(a.gl) && a.datum <= st && (a.datum > ab || offenAm(a)));
    const zaehlt = alle.filter((a) => a.verzug == null || a.verzug >= g), schwer = alle.filter((a) => ['rate', 'teilzahlung', 'vollstreckung'].includes(a.art));
    const lang = alle.filter((a) => a.verzug != null && a.verzug >= r), offen = alle.filter(offenAm);
    return { alle, zaehlt, schwer, lang, offen, ab, g, r, max: Math.max(0, ...alle.map((a) => a.verzug || 0)), st: lang.length || schwer.length || zaehlt.length >= 2 ? 'rot' : zaehlt.length ? 'gelb' : 'gruen' };
  }

  // ---------- Frühwarnung: Kennzahlen mit Ampel ----------
  function fruehwarnung() {
    const d = data(), m = md(), i = iIst, out = [], add = (o) => out.push(o);
    const st2 = (v, [g, r], hoch) => (hoch ? (v >= r ? 'rot' : v >= g ? 'gelb' : 'gruen') : (v <= -r ? 'rot' : v <= -g ? 'gelb' : 'gruen'));
    // Liquidität und Finanzierung
    const k0 = kkMonat(iBank), k1 = kkMonat(iBank - 1), [kg, kr] = schwelle('kka');
    add({ id: 'kka', ebene: 'fin', wert: k0.wert, txt: nf0.format(k0.wert) + ' %', vgl: 'Vormonat ' + nf0.format(k1.wert) + ' %' + (k0.ende >= 100 ? ' · Monatsende ' + nf0.format(k0.ende) + ' %' : ''), st: k0.wert >= kr || k0.ende >= kr ? 'rot' : k0.wert >= kg && k1.wert >= kg ? 'gelb' : 'gruen', daten: buchOk() ? 'vorhanden' : 'teilweise' });
    const rk = rueckstaende(), nA = rk.alle.length;
    add({ id: 'rueck', ebene: 'fin', wert: rk.max, txt: !nA ? 'keine' : rk.max ? rk.max + (rk.max === 1 ? ' Tag' : ' Tage') + ' Verzug' : nA + (nA === 1 ? ' Auffälligkeit' : ' Auffälligkeiten'),
      vgl: !nA ? 'letzte sechs Monate' : nA + (nA === 1 ? ' Auffälligkeit' : ' Auffälligkeiten') + (rk.offen.length ? ' · offen: ' + rk.offen.map((a) => GL[a.gl] + ' seit ' + a.verzug + ' Tagen').join(', ') : '') + (rk.schwer.length ? ' · ' + [...new Set(rk.schwer.map((a) => AUF_ART[a.art]))].join(', ') : ''), st: rk.st, daten: 'teilweise' });
    [['dso', 'ums', dsoW], ['dpo', 'mat', dpoW]].forEach(([id, z, f]) => {
      const fehlt = [brutto(z, i - 2, i), brutto(z, i - 14, i - 12)].filter((x) => x.fehlt.length), v = f(i), vV = f(i - 12);
      add(fehlt.length ? { id, ebene: 'fin', wert: NaN, txt: '–', vgl: ustFehltText(fehlt[0]), st: 'na', daten: 'fehlt' }
        : { id, ebene: 'fin', wert: v - vV, txt: sg(v - vV, nf0.format) + ' Tage', vgl: nf0.format(v) + ' Tage, Vorjahr ' + nf0.format(vV), st: st2(v - vV, schwelle(id), true), daten: 'vorhanden' });
    });
    const b = d.bilanz[i], ekq = b.ek / b.aktiva * 100, [eg, er] = schwelle('ekq');
    add({ id: 'ekq', ebene: 'fin', wert: ekq, txt: p1(ekq), vgl: 'Eigenkapital ' + te(b.ek) + ' ' + TW(), st: ekq <= er ? 'rot' : ekq <= eg ? 'gelb' : 'gruen', daten: 'vorhanden' });
    const v13 = vorschau13();
    add({ id: 'liq13', ebene: 'fin', wert: v13.min, txt: te(v13.min) + ' ' + TW(), vgl: 'tiefster Stand inkl. Linie' + (v13.erste >= 0 ? ' · unter null ab KW ' + v13.w.kw(v13.w.wochen[v13.erste].a) : '') + (v13.w.mind == null ? ' · Mindestliquidität nicht festgelegt' : ''), st: v13.min <= 0 ? 'rot' : v13.w.mind == null ? 'na' : v13.min <= v13.w.mind ? 'gelb' : 'gruen', daten: v13.w.mind == null ? 'teilweise' : 'vorhanden' });
    const cov = covenants(), cr = cov.filter((c) => c.st === 'rot'), cg = cov.filter((c) => c.st === 'gelb');
    if (cov.length) add({ id: 'cov', ebene: 'fin', wert: cr.length, txt: cr.length ? cr.length + ' verletzt' : cg.length ? cg.length + ' knapp' : 'eingehalten', vgl: cov.length + ' Kreditauflagen', st: cr.length ? 'rot' : cg.length ? 'gelb' : 'gruen', daten: 'vorhanden' });
    // Ertrag und Wettbewerbsfähigkeit
    const roh = rohW(i) - rohW(i - 12);
    add({ id: 'roh', ebene: 'wett', wert: roh, txt: sg(roh, nf1.format) + ' Pp', vgl: p1(rohW(i)) + ', Vorjahr ' + p1(rohW(i - 12)) + ' (je 3 Monate)', st: st2(roh, schwelle('roh'), false), daten: 'vorhanden' });
    const e12 = W12('jue', i), e12v = W12('jue', i - 3);
    add({ id: 'erg', ebene: 'wett', wert: e12, txt: te(e12) + ' ' + TW(), vgl: 'vor drei Monaten ' + te(e12v) + ' ' + TW(), st: e12 < 0 && e12 < e12v ? 'rot' : e12 < 0 ? 'gelb' : 'gruen', daten: 'vorhanden' });
    const mat = matW(i) - matW(i, 'plan');
    add({ id: 'mat', ebene: 'wett', wert: mat, txt: sg(mat, nf1.format) + ' Pp', vgl: p1(matW(i)) + ', Plan ' + p1(matW(i, 'plan')) + ' (je 3 Monate)', st: st2(mat, schwelle('mat'), true), daten: 'vorhanden' });
    const tk = topKunden();
    add(tk && !tk.liste.length ? { id: 'top1', ebene: 'wett', wert: NaN, txt: '–', vgl: 'nur Sammelkonten in den Erlösen', st: 'na', daten: 'fehlt' } : tk ? { id: 'top1', ebene: 'wett', wert: tk.liste[0].a, txt: p1(tk.liste[0].a), vgl: esc(tk.liste[0].p) + ' · Top 5: ' + p1(sum(tk.liste.slice(0, 5).map((x) => x.a))), st: st2(tk.liste[0].a, schwelle('top1'), true), daten: 'vorhanden' }
      : { id: 'top1', ebene: 'wett', wert: NaN, txt: '–', vgl: 'Einzelbuchungen fehlen', st: 'na', daten: 'fehlt' });
    const ab = auftragsbestand(), mu = W3('ums', i) / 3, reich = ab.summe / (mu / 4.33), [hg, hr] = schwelle('reich');
    add({ id: 'reich', ebene: 'wett', wert: reich, txt: nf1.format(reich) + ' Wochen', vgl: 'Auftragsbestand ' + te(ab.summe) + ' ' + TW(), st: reich <= hr ? 'rot' : reich <= hg ? 'gelb' : 'gruen', daten: 'teilweise' });
    // Datenqualität
    const gb = m.gebuchtBis || D.IST_ENDE, rueckM = D.idx(D.BANK_ENDE) - D.idx(gb), [bg, br] = schwelle('buch');
    add({ id: 'buch', ebene: 'daten', wert: rueckM, txt: rueckM + (rueckM === 1 ? ' Monat' : ' Monate'), vgl: 'abgestimmt bis ' + M[D.idx(gb)].lang + (gb !== D.IST_ENDE ? ', ' + M[iIst].lang + ' vorläufig' : ''), st: rueckM >= br ? 'rot' : rueckM >= bg ? 'gelb' : 'gruen', daten: 'vorhanden' });
    out.forEach((k, n) => { const g = kzNichtAnwendbar(k.id); if (g) out[n] = { id: k.id, ebene: k.ebene, wert: NaN, txt: '–', vgl: 'für ' + (PK().name || 'dieses Paket') + ' nicht anwendbar', st: 'nicht', daten: 'entfällt', grund: g }; });
    out.forEach((k) => { k.name = (RK().namen || {})[k.id] || (SCHWELLEN[k.id] || { name: k.id === 'cov' ? 'Kreditauflagen (Covenants)' : k.id }).name; k.regel = k.st === 'nicht' ? 'entfällt für ' + (PK().name || 'dieses Paket') : SCHWELLEN[k.id] ? SCHWELLEN[k.id].text(...schwelle(k.id), (v) => eur(v)) : 'rot bei Verletzung, gelb bei weniger als 10 % Abstand oder Verletzung in der Vorschau'; });
    const fs = finanzstatus(), t42 = fs.varianten.find((x) => x.id === 't42'), ein = fsEinordnung(fs.basis.quote, t42 && t42.quote);
    // Segment nach Kanzleiregel (Seminar): Grün, Gelb, Rot, Akut
    const rot = out.filter((k) => k.st === 'rot'), gelb = out.filter((k) => k.st === 'gelb'), by = (id) => out.find((k) => k.id === id);
    let seg = 'gruen'; const gruende = [];
    if (ein.st === 'rot') { seg = 'akut'; gruende.push('Finanzstatus: Lücke ' + p1(fs.basis.quote) + (fs.basis.quote < 10 ? ', bis Tag 42 ' + p1(t42.quote) : '')); }
    if (auffaellig().some((a) => a.art === 'vollstreckung')) { seg = 'akut'; gruende.push('Vollstreckung'); }
    if (seg !== 'akut') {
      if (rot.length >= 2 || by('rueck').st === 'rot' || (by('ekq').wert < 0 && by('erg').wert < 0)) { seg = 'rot'; gruende.push(rot.length + ' rote Signale' + (by('rueck').st === 'rot' ? ', Rückstände öffentlicher Gläubiger' : '')); }
      else if (gelb.length >= 2 || rot.length === 1 || by('erg').wert < 0 || by('buch').st !== 'gruen') { seg = 'gelb'; gruende.push((rot.length ? rot.length + ' rotes, ' : '') + gelb.length + ' gelbe Signale' + (by('erg').wert < 0 ? ', Verlust in 12 Monaten' : '') + (by('buch').st !== 'gruen' ? ', Buchhaltung nicht aktuell' : '')); }
      else gruende.push('kein rotes und höchstens ein gelbes Signal, Buchhaltung aktuell');
    } else if (rot.length) gruende.push(rot.length + ' rote Signale');
    const auto = ein.st === 'rot' ? 4 : rot.length ? 3 : gelb.length ? 2 : 0;
    const offen = rs().befunde.filter((x) => x.status === 'offen'), stufeB = Math.max(0, ...offen.map(befundStufe));
    return { kz: out, fs, ein, seg, gruende, auto, stufeB, offen, v13, cov };
  }
  const befundStufe = (b) => { const e = b.eintraege.filter((x) => x.art === 'eingestuft'); return e.length ? e[e.length - 1].stufe : 0; };
  const fwFuer = (m) => mitMandant(m, () => fruehwarnung());
  // ---------- Stresstest über 24 Monate ----------
  const SCHOCKS = [['kunde', 'Ausfall des größten Kunden'], ['mat15', 'Materialpreise +15 %'], ['ziel15', 'Kunden zahlen 15 Tage später'], ['zins2', 'Zinsen +2 Prozentpunkte']];
  function stresstest() {
    const d = data(), L = d.liq.haupt, st = rs().stress, von = iBank + 1, mon = []; for (let i = von; i < Math.min(von + 24, M.length); i++) mon.push(i);   // Musterdaten reichen bis Dezember des übernächsten Jahres
    const kun = (i) => L.werte.kunden[i] || 0, lie = (i) => L.werte.lieferanten[i] || 0;
    const tk0 = kzNichtAnwendbar('top1') ? null : topKunden(), tk = tk0 && tk0.liste.length ? tk0 : null, anteil = tk ? tk.liste[0].a / 100 : 0;
    const opTop = tk ? zahlungen().filter((e) => e.partner === tk.liste[0].p && e.richtung === 'ein' && e.quelle.startsWith('Offener')) : [];
    const roh12 = sum(mon.slice(0, 12).map((i) => bwaW('gl', i, 'fc') - bwaW('mat', i, 'fc'))), mat12 = sum(mon.slice(0, 12).map((i) => bwaW('mat', i, 'fc')));
    const eff = {}, erg = {};
    const x = (st.ums || 0) / 100;
    if (x) { eff.ums = mon.map((i, j) => (j >= 1 ? -x * (kun(i) - 0.9 * lie(i)) : 0)); erg.ums = -x * roh12; }
    if (st.kunde && tk) { eff.kunde = mon.map((i, j) => (j >= 2 ? -anteil * (kun(i) - 0.6 * lie(i)) : 0) - sum(opTop.filter((e) => e.faellig.slice(0, 7) === M[i].key).map((e) => e.betrag))); erg.kunde = -anteil * roh12 - sum(opTop.map((e) => e.betrag)) / 1.19; }
    if (st.mat15) { eff.mat15 = mon.map((i, j) => (j >= 1 ? -0.15 * lie(i) : 0)); erg.mat15 = -0.15 * mat12; }
    if (st.ziel15) { eff.ziel15 = mon.map((i, j) => -0.5 * kun(i) + 0.5 * kun(i - 1)); erg.ziel15 = 0; }
    if (st.zins2) { eff.zins2 = mon.map((i) => -0.02 / 12 * (d.bilanz[i].bankv + d.bilanz[i].kk)); erg.zins2 = sum(eff.zins2.slice(0, 12)); }
    let kumD = 0; const delta = mon.map((i, j) => sum(Object.values(eff).map((a) => a[j])));
    const stress = mon.map((i, j) => { kumD += delta[j]; return L.ende[i] + kumD; });
    const kk = md().kkLinie, basis = mon.map((i) => L.ende[i]);
    const reich = (arr) => { const n = arr.findIndex((v) => v + kk < 0); return n < 0 ? null : n; };
    const ek12 = d.bilanz[mon[11]].ek, ak12 = d.bilanz[mon[11]].aktiva, dErg = sum(Object.values(erg));
    return { mon, basis, stress, delta, eff, erg, kk, reichB: reich(basis), reichS: reich(stress), minB: Math.min(...basis.map((v) => v + kk)), minS: Math.min(...stress.map((v) => v + kk)), dErg, ekqB: ek12 / ak12 * 100, ekqS: (ek12 + dErg) / ak12 * 100, tk, anteil, roh12, mat12, opTop };
  }
  // ---------- Plausibilität der Planung („Hockey-Stick“) ----------
  function hockey() {
    const q = (y, n, art) => { const a = D.idx(y + '-' + String(n * 3 + 1).padStart(2, '0')); return { e: bwaW('ebitda', a, art) + bwaW('ebitda', a + 1, art) + bwaW('ebitda', a + 2, art), g: bwaW('gl', a, art) + bwaW('gl', a + 1, art) + bwaW('gl', a + 2, art) }; };
    // letztes volles Ist-Quartal (geschrieben: Q3/26 bei SuSa Oktober 2026); Ist bis zu sieben Quartale zurück, soweit Daten da sind; Plan die fünf folgenden
    const lq = (() => { const [y, m] = D.IST_ENDE.split('-').map(Number); return y * 4 + Math.floor(m / 3) - 1; })(), ly = Math.floor(lq / 4);
    const qs = (von, bis) => { const r = []; for (let t = von; t <= bis; t++) r.push([Math.floor(t / 4), t % 4]); return r; };
    const istQ = qs(Math.max(lq - 6, (Y0 - 1) * 4), lq), ytdQ = istQ.filter(([y]) => y === ly);
    const ist = istQ.map(([y, n]) => Object.assign({ l: 'Q' + (n + 1) + '/' + String(y).slice(2) }, q(y, n, 'ist')));
    const plan = qs(lq + 1, lq + 5).map(([y, n]) => Object.assign({ l: 'Q' + (n + 1) + '/' + String(y).slice(2) }, q(y, n, 'plan')));
    const a4 = (arr) => sum(arr.map((x) => x.e)) / arr.length;
    const fallend = ist.slice(-3).every((x, n, arr) => n === 0 || x.e < arr[n - 1].e) && ist[ist.length - 1].e < ist[ist.length - 3].e;
    const sprung = a4(plan.slice(1)) > a4(ist.slice(-4)) * 1.15;
    const ytdI = sum(ytdQ.map(([y, n]) => q(y, n, 'ist').e)), ytdP = sum(ytdQ.map(([y, n]) => q(y, n, 'plan').e));
    const verfehlt = ytdI < ytdP * 0.95;
    const margeP = Math.max(...plan.slice(1).map((x) => x.e / x.g * 100)), margeI = Math.max(...ist.map((x) => x.e / x.g * 100));
    const besser = margeP > margeI + 0.5;
    const krit = [['Ist fällt seit drei Quartalen', fallend], ['Plan der nächsten vier Quartale über 15 % über dem Ist der letzten vier', sprung], ['Plan ' + ly + ' bis ' + Z.MLANG[(lq % 4) * 3 + 2] + ' um mehr als 5 % verfehlt (' + te(ytdI) + ' statt ' + te(ytdP) + ' ' + TW() + ')', verfehlt], ['Geplante EBITDA-Marge besser als je erreicht (' + p1(margeP) + ' gegen bestes Ist ' + p1(margeI) + ')', besser]];
    const n = krit.filter((k) => k[1]).length;
    return { ist, plan, krit, n, st: n >= 3 ? 'rot' : n === 2 ? 'gelb' : 'gruen' };
  }
  // ---------- Risikoinventar ----------
  const W_KL = [null, ['sehr gering', 'unter 5 %', 0.03], ['gering', '5–20 %', 0.125], ['mittel', '20–50 %', 0.35], ['hoch', '50–80 %', 0.65], ['sehr hoch', 'über 80 %', 0.9]];
  const sKlassen = () => [50000, 150000, 400000, 1000000].map((v) => v * md().faktor);
  const sKlasse = (s) => 1 + sKlassen().filter((g) => s >= g).length;
  const aktBew = (r) => r.bew[r.bew.length - 1];
  const erwartung = (r) => { const b = aktBew(r); return b ? b.s * W_KL[b.w][2] : 0; };
  const QUARTAL_AKT = Z.vq('2026-Q4');   // Quartal des letzten SuSa-Monats
  // ---------- Ansichten: Risiko und Frühwarnung ----------
  const rhk = (o) => 'data-act="rhk" ' + attr(o);
  const rLink = (o, inhalt, cls) => '<td class="click' + (cls ? ' ' + cls : '') + '" ' + rhk(o) + ' title="Herkunft anzeigen">' + inhalt + '</td>';
  const darfR = (r) => permR(r) === 2;
  const ohneDaten = (txt) => '<div class="card"><h2>Für diesen Bereich fehlen Daten</h2><p class="small" style="margin-top:6px">' + txt + '</p></div>';
  const STAND_TXT = () => 'SuSa ' + M[iIst].kurz + (md().gebuchtBis && md().gebuchtBis !== D.IST_ENDE ? ' (vorläufig)' : '') + ' · Bank und OP-Liste ' + deIso(D.HEUTE) + '';
  const fwZeile = (k) => '<button class="fw" ' + rhk({ t: 'kz', id: k.id }) + '>' + ampDot(k.st) + '<span class="fw-n">' + k.name + '</span><b>' + k.txt + '</b><em>' + k.vgl + '</em><span class="badge ' + AMP[k.st][2] + '">' + AMP[k.st][0] + '</span></button>';
  function krisenStreifen(fw) {
    const worst = (ids) => { const st = fw.kz.filter((k) => ids.includes(k.id)).map((k) => k.st); return st.includes('rot') ? 'rot' : st.includes('gelb') ? 'gelb' : st.length && st.every((x) => x === 'nicht') ? 'nicht' : 'gruen'; };
    const fsSt = fw.ein.st;
    const stufen = [['Stakeholder', 'Konflikte, Nachfolge, Schlüsselpersonen', 'gespraech'], ['Strategie', 'Geschäftsmodell, Markt, Technologie', 'gespraech'], ['Produkt und Absatz', 'Nachfrage, Preise, Kunden', worst(['top1', 'reich'])], ['Erfolg', 'Verluste, Eigenkapitalverzehr', worst(['erg', 'roh', 'mat', 'ekq'])], ['Liquidität', 'Zahlungsprobleme', [worst(['kka', 'rueck', 'liq13', 'cov', 'dso', 'dpo']), fsSt].includes('rot') ? 'rot' : [worst(['kka', 'rueck', 'liq13', 'cov', 'dso', 'dpo']), fsSt].includes('gelb') ? 'gelb' : 'gruen']];
    return '<div class="card"><div class="hd"><h2>Wo zeigt sich die Krise?</h2><span class="small">Krisen beginnen selten in der Liquidität, sie enden dort. Frühe Stadien zeigen sich eher im Gespräch als in den Zahlen.</span></div><div class="kstreifen">' +
      stufen.map(([n, t, st], j) => '<div class="kst ' + (st === 'gespraech' ? 'gs' : st) + '"><span class="kst-nr">' + (j + 1) + '</span><b>' + n + '</b><span class="small">' + t + '</span><span class="kst-st">' + (st === 'gespraech' ? 'nur im Gespräch erkennbar' + (permR('befunde') >= 1 ? ' · <a href="#/befunde">Gesprächsnotiz</a>' : '') : AMP[st][0]) + '</span></div>').join('') + '</div></div>';
  }
  function hockeyKarte(h) {
    const alle = h.ist.concat(h.plan), ni = h.ist.length, nur = (von, bis) => alle.map((x, n) => (n >= von && n < bis ? x.e : null));
    const svg = vorschauChart([{ name: 'EBITDA Ist', farbe: '#17253F', werte: nur(0, ni), punkte: 1, hk: () => ({ t: 'hockey' }) }, { name: 'EBITDA Plan', farbe: '#795B42', strich: '5 4', werte: nur(ni, alle.length), punkte: 1, anschluss: [ni - 1, h.ist[ni - 1].e], hk: () => ({ t: 'hockey' }) }],
      alle.map((x) => x.l), [], { id: 'hockey', h: 230, ab: ni, titel: 'EBITDA je Quartal, Ist und Plan', fmt: (v) => te(v) + ' ' + TW(), mehr: (j) => [['Gesamtleistung', te(alle[j].g) + ' ' + TW()], ['EBITDA-Marge', p1(alle[j].e / alle[j].g * 100)]] });
    return '<div class="card"><div class="hd"><h2>Plausibilität der Planung</h2><span class="badge ' + AMP[h.st][2] + '">' + (h.st === 'rot' ? 'Hockey-Stick: Annahmen prüfen' : h.st === 'gelb' ? 'beobachten' : 'unauffällig') + '</span></div>' +
      svg +
      '<ul class="krit">' + h.krit.map(([t, ok]) => '<li class="' + (ok ? 'ja' : '') + '">' + (ok ? '✕' : '✓') + ' ' + t + '</li>').join('') + '</ul>' +
      '<p class="small">Wer eine solche Planung ungeprüft in Bankunterlagen oder eine Fortbestehensprognose übernimmt, trägt ein Aussagerisiko. Plausibilisieren heißt nicht prüfen. <a href="#" ' + rhk({ t: 'hockey' }) + '>Quartalswerte anzeigen</a></p></div>';
  }
  function datenKarte(fw) {
    const m = md(), luecken = [];
    if (!m.buchungen) luecken.push('Einzelbuchungen und Kontoumsätze fehlen: Kundenkonzentration nicht verfügbar, Kontokorrent nur zum Monatsende.');
    luecken.push('Steuerkonto und SV-Konten sind nicht angebunden: Rückstände stammen aus Kontoumsätzen und Eingaben.');
    luecken.push('Auftragsbestand aus der ERP-Vorlage (Musterdaten).');
    if (m.gebuchtBis && m.gebuchtBis !== D.IST_ENDE) luecken.unshift('Buchhaltung nur bis ' + M[D.idx(m.gebuchtBis)].lang + ' abgestimmt; ' + M[iIst].lang + ' ist vorläufig.');
    const b = fw.kz.find((k) => k.id === 'buch');
    return '<div class="card"><div class="hd"><h2>Datenstand und Lücken</h2>' + ampDot(b.st) + '</div><table class="t"><tbody>' +
      '<tr><td class="l">Summen- und Saldenliste</td><td class="l">bis ' + M[iIst].lang + (m.gebuchtBis && m.gebuchtBis !== D.IST_ENDE ? ' (vorläufig)' : '') + '</td></tr><tr><td class="l">Kontoumsätze</td><td class="l">' + (m.buchungen ? 'bis ' + deIso(D.HEUTE) + '' : 'nicht importiert') + '</td></tr><tr><td class="l">Offene Posten</td><td class="l">' + (m.buchungen ? 'Stand ' + deIso(D.HEUTE) + '' : 'nicht importiert') + '</td></tr><tr><td class="l">Buchungsrückstand</td><td class="l">' + b.txt + '</td></tr></tbody></table>' +
      '<ul class="luecken">' + luecken.map((l) => '<li>' + l + '</li>').join('') + '</ul><p class="small">Fehlende Daten werden benannt, nicht geschätzt. Ein Datenrückstand ist selbst ein Warnsignal.</p></div>';
  }
  function klumpenKarte() {
    const tk = topKunden(), tl = topLieferant();
    if (!tk) return '<div class="card"><h2>Klumpen- und Ausfallrisiken</h2>' + sperre() + '</div>';
    const op = {}; zahlungen().filter((e) => e.richtung === 'ein' && e.quelle.startsWith('Offener')).forEach((e) => { const o = (op[e.partner] = op[e.partner] || { s: 0, ue: 0 }); o.s += e.betrag; if (e.ueberfaellig) o.ue += e.betrag; });
    return '<div class="card"><div class="hd"><h2>Klumpen- und Ausfallrisiken</h2><span class="small">Umsatz Jan–' + M[iIst].kurz + ' aus Einzelbuchungen · offene Posten ' + deIso(D.HEUTE) + '</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Kunde</th><th>Umsatz ' + Y0 + '</th><th>Anteil</th><th>offen</th><th>davon überfällig</th></tr></thead><tbody>' +
      tk.liste.slice(0, 5).map((x) => { const o = op[x.p] || { s: 0, ue: 0 }; return '<tr><td class="l click" data-act="partner" data-p="' + esc(x.p) + '">' + esc(x.p) + '</td><td>' + eur(x.v) + '</td><td>' + p1(x.a) + '</td><td>' + (o.s ? eur(o.s) : '–') + '</td><td class="' + (o.ue ? 'neg' : '') + '">' + (o.ue ? eur(o.ue) : '–') + '</td></tr>'; }).join('') +
      '<tr class="s"><td class="l">Top 5</td>' + rLink({ t: 'top5' }, eur(sum(tk.liste.slice(0, 5).map((x) => x.v)))) + '<td>' + p1(sum(tk.liste.slice(0, 5).map((x) => x.a))) + '</td><td></td><td></td></tr></tbody></table></div>' +
      '<p class="small">Größter Lieferant: <b>' + esc(tl.p) + '</b> mit ' + p1(tl.a) + ' des Einkaufs. Kreditlimits je Kunde sind nicht hinterlegt.</p></div>';
  }
  V.risiko = () => {
    const fw = fruehwarnung(), seg = SEGMENT[fw.seg], fin = fw.kz.filter((k) => k.ebene === 'fin'), wett = fw.kz.filter((k) => k.ebene === 'wett'), h = hockey();
    const befundBtn = darfR('befunde') ? '<button class="btn" data-act="rbneu">Befund anlegen</button>' : '', intern = permR('befunde') >= 1;
    const kopf = !intern ? '' : '<div class="row"><div class="card segkarte" style="flex:1 1 360px;border-left:6px solid ' + seg[3] + '"><span class="small">Segment nach Kanzleiregel</span><div style="display:flex;align-items:center;gap:10px;margin:6px 0">' + segChip(fw.seg) + '<b style="font-size:15px;color:var(--titel)">' + fw.gruende.join(' · ') + '</b></div>' +
      '<div class="small">Überwachung: ' + seg[1] + '<br>Verantwortung: ' + seg[2] + '</div></div>' +
      '<div class="card" style="flex:1 1 360px"><span class="small">Einordnung</span><table class="t" style="margin-top:6px"><tbody><tr><td class="l">Automatischer Vorschlag</td><td class="l">' + stufeChip(fw.auto) + '</td></tr><tr><td class="l">Bewertung durch den Berater</td><td class="l">' + (fw.stufeB ? stufeChip(fw.stufeB) + ' <a href="#/befunde" class="small">' + fw.offen.map((b) => b.nr).join(', ') + '</a>' : '<span class="small">noch kein offener Befund</span>') + '</td></tr></tbody></table><div style="margin-top:8px">' + befundBtn + '</div></div></div>';
    const fsZeile = '<button class="fw" ' + rhk({ t: 'fs', v: 'basis' }) + '>' + ampDot(fw.ein.st) + '<span class="fw-n">Finanzstatus · drei Wochen</span><b>' + (fw.fs.basis.luecke > 0 ? 'Lücke ' + p1(fw.fs.basis.quote) : 'keine Lücke') + '</b><em>' + (fw.fs.basis.luecke > 0 ? eur(fw.fs.basis.luecke) + ' bis ' + deIso(T21, true) + '' : 'Überdeckung ' + eur(-fw.fs.basis.luecke)) + '</em><span class="badge ' + AMP[fw.ein.st][2] + '">' + fw.ein.titel + '</span></button>';
    const html = kopf +
      '<div class="hint" style="margin-bottom:16px"><b>Ampel = Prüfanlass, kein Urteil.</b> Gelb heißt Rückfrage, Rot heißt: Hinweisanlass prüfen. Ob ein Insolvenzgrund vorliegt, stellt Delta nicht fest. Schwellen sind Orientierungswerte und je Mandant einstellbar. ' + AUSSAGE + '</div>' +
      '<div class="row"><div class="card fwk" style="flex:1 1 480px;min-width:0"><div class="hd"><h2>Durchfinanziert?</h2><span class="small">Liquidität, Linien, Fälligkeiten, Kreditauflagen</span></div>' + fsZeile + fin.map(fwZeile).join('') + '</div>' +
      '<div class="card fwk" style="flex:1 1 480px;min-width:0"><div class="hd"><h2>Wettbewerbsfähig?</h2><span class="small">Marge, Ergebnis, Kunden, Auftragsbestand</span></div>' + wett.map(fwZeile).join('') + '<p class="small" style="margin-top:10px">Ein Unternehmen kann wettbewerbsfähig, aber nicht durchfinanziert sein oder umgekehrt. Beides verlangt unterschiedliche Antworten.</p></div></div>' +
      krisenStreifen(fw) +
      '<div class="row"><div style="flex:1 1 460px;min-width:0">' + hockeyKarte(h) + '</div><div style="flex:1 1 380px;min-width:0">' + datenKarte(fw) + '</div></div>' + klumpenKarte();
    return { title: 'Frühwarnung', crumb: 'Krisenfrüherkennung nach § 1 StaRUG · ' + STAND_TXT(), html };
  };

  // ---------- Finanzstatus ----------
  V.finanzstatus = () => {
    if (!md().buchungen) return { title: 'Finanzstatus', crumb: '', html: ohneDaten('Der Finanzstatus braucht offene Posten mit Fälligkeiten und Kontostände. Für diesen Mandanten sind nur Summen- und Saldenlisten importiert. Ohne gepflegte Fälligkeiten wäre jede Quote eine Scheingenauigkeit.') };
    const f = finanzstatus(), t42 = f.varianten.find((x) => x.id === 't42'), ein = fsEinordnung(f.basis.quote, t42 && t42.quote), darf = darfR('finanzstatus');
    const karte = (n, wert, sub, o, cls) => '<div class="card stat click" ' + rhk(o) + ' title="Herkunft anzeigen"><span class="small">' + n + '</span><span class="v ' + (cls || '') + '">' + wert + '</span><span class="small">' + sub + '</span></div>';
    const stats = '<div class="stats">' + karte('Verfügbar bis ' + deIso(T21, true) + '', eur(f.basis.verf), 'Aktiva I ' + te(f.aI) + ' + II ' + te(f.aII) + ' ' + TW(), { t: 'fs', v: 'basis', f: 'verf' }) + karte('Fällig bis ' + deIso(T21, true) + '', eur(f.basis.faell), 'Passiva I ' + te(f.pI) + ' + II ' + te(f.pII) + ' ' + TW(), { t: 'fs', v: 'basis', f: 'faell' }) +
      karte(f.basis.luecke > 0 ? 'Lücke' : 'Überdeckung', eur(Math.abs(f.basis.luecke)), 'fällig minus verfügbar', { t: 'fs', v: 'basis' }, f.basis.luecke > 0 ? 'neg' : 'pos') + karte('Lücke in % der fälligen Verbindlichkeiten', f.basis.luecke > 0 ? p1(f.basis.quote) : '–', ein.titel, { t: 'fs', v: 'basis' }, ein.st === 'rot' ? 'neg' : ein.st === 'gelb' ? 'wn' : '') + '</div>';
    const box = '<div class="fs-einordnung fs-' + ein.st + '"><b>' + ein.titel + '.</b> ' + ein.text + '<div class="small" style="margin-top:6px">' + AUSSAGE + ' Fälligkeit, Stundung und Bestreiten sind Rechtsfragen; der Ansatz je Posten zeigt, wer ihn wann festgelegt hat.</div></div>';
    const zeile = (p) => { const opts = (p.seite === 'a' ? ANSATZ_A : ANSATZ_P), v = ansatzVerlauf(p.id);
      const sel = darf && p.typ !== 'kasse' ? '<select class="sel eingabe ansatz' + (p.manuell ? ' man' : '') + '" data-rans="' + esc(p.id) + '" aria-label="Ansatz ' + esc(p.text) + '">' + opts.map((o) => '<option value="' + o + '"' + (o === p.ansatz ? ' selected' : '') + '>' + ANSATZ[o][0] + '</option>').join('') + '</select>' : '<span class="small">' + ANSATZ[p.ansatz][0] + '</span>';
      return '<tr class="' + (p.angesetzt ? '' : 'aus') + '"><td class="l"><b>' + esc(p.text) + '</b><div class="small">' + esc(p.partner || '') + (p.partner ? ' · ' : '') + esc(p.quelle) + '</div></td><td class="l">' + dat(p.faellig) + '</td><td>' + eur(p.betrag) + '</td><td class="l">' + sel + (v.length ? '<button class="mini" ' + rhk({ t: 'ans', id: p.id }) + ' title="Verlauf">Verlauf</button>' : '') + '<div class="small">' + esc(v.length ? v[v.length - 1].grund + ' · ' + v[v.length - 1].wer + ', ' + v[v.length - 1].am : p.autoGrund) + '</div></td><td>' + (p.angesetzt ? eur(p.angesetzt) : '–') + '</td></tr>'; };
    const block = (seite, gruppen, titel) => '<div class="card"><div class="hd"><h2>' + titel + '</h2><span class="small">' + (darf ? 'Ansatz je Posten wählbar · Änderungen mit Verlauf' : 'Nur Lesen') + '</span></div><div class="tbox"><table class="t fs"><thead><tr><th class="l">Posten</th><th class="l">Fällig / Stand</th><th>Betrag</th><th class="l">Ansatz</th><th>angesetzt</th></tr></thead><tbody>' +
      gruppen.map((g) => { const ps = f.posten.filter((p) => p.seite === seite && p.gruppe === g).sort((a, b) => b.betrag - a.betrag), su = sum(ps.map((p) => p.angesetzt));
        return '<tr class="h"><td class="l" colspan="5">' + FS_GRUPPE[seite + g] + '</td></tr>' + (ps.length ? ps.map(zeile).join('') : '<tr><td class="l small" colspan="5">keine Posten</td></tr>') + '<tr class="s"><td class="l" colspan="4">Summe ' + FS_GRUPPE[seite + g].split(' · ')[0] + '</td>' + rLink({ t: 'fs', v: 'basis', f: seite + g }, eur(su)) + '</tr>'; }).join('') + '</tbody></table></div></div>';
    const varT = '<div class="card"><div class="hd"><h2>Varianten: wo das Ergebnis kippt</h2><span class="small">automatisch aus dem Ansatz je Posten</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Variante</th><th>Verfügbar</th><th>Fällig</th><th>Lücke</th><th>Lücke in %</th><th class="l">Einordnung</th></tr></thead><tbody>' +
      f.varianten.map((v) => { const e = fsEinordnung(v.quote, v.id === 'basis' && t42 ? t42.quote : null); return '<tr><td class="l"><b>' + v.name + '</b><div class="small">' + v.hinweis + '</div></td>' + rLink({ t: 'fs', v: v.id, f: 'verf' }, eur(v.verf)) + rLink({ t: 'fs', v: v.id, f: 'faell' }, eur(v.faell)) + rLink({ t: 'fs', v: v.id }, eur(v.luecke), v.luecke > 0 ? 'neg' : '') + '<td>' + (v.luecke > 0 ? p1(v.quote) : '–') + '</td><td class="l"><span class="badge ' + AMP[e.st][2] + '">' + e.titel + '</span></td></tr>'; }).join('') + '</tbody></table></div><p class="small">Eine Quote unter 10 % wird nicht als „keine Insolvenzreife“ kommuniziert. Ergebnis, Annahmen und offene Punkte immer zusammen nennen.</p></div>';
    return { title: 'Finanzstatus', crumb: 'Stichtag ' + deIso(D.HEUTE) + ' · Drei-Wochen-Sicht bis ' + deIso(T21) + ' · ' + STAND_TXT(), html: stats + box + varT + block('a', ['I', 'II', 'III'], 'Verfügbare Mittel') + block('p', ['I', 'II', 'III'], 'Fällige Verbindlichkeiten') };
  };

  // ---------- Liquiditätsvorschau: 13 Wochen mit Maßnahmen, Plan-Ist, 24 Monate und Stresstest ----------
  // Linienchart der Liquiditätsvorschau: echte Pixelbreite (Schrift 12 px wie im Liquiditätschart), Hover-Werte je Woche bzw. Monat, Klick auf einen Punkt zeigt die Herkunft
  const VC = {};
  function vorschauChart(reihen, labels, linien, opt) {
    const o = opt || {}, id = o.id || 'vc', leg = reihen.map((r) => '<span><i style="background:' + r.farbe + '"></i>' + r.name + '</span>').join('');
    if (o.druck) return vcSvg(reihen, labels, linien, o) + '<div class="legende">' + leg + '</div>';   // Bericht: skaliert auf die Seitenbreite, ohne Hover
    VC[id] = [reihen, labels, linien, o];
    return '<div class="vchart" data-vc="' + id + '">' + vcSvg(reihen, labels, linien, o) + '</div><div class="legende">' + leg + '<span>Mit der Maus auf die Linien zeigt die Werte · Klick auf einen Punkt zeigt die Herkunft</span></div>';
  }
  function vcSvg(reihen, labels, linien, opt) {
    // Werte dürfen null sein (z. B. Ist bis Q3, Plan ab Q4); anschluss = [j, wert] verbindet eine Linie optisch mit dem Vorgänger
    const dr = !!opt.druck, W = dr ? 700 : Math.max(480, (S.vcB || {})[opt.id || 'vc'] || 1000), H = opt.h || (dr ? 250 : 300), pl = 70, pr = 12, pt = 30, pb = 30, FS = dr ? 11 : 12, fmt = opt.fmt || eur;
    const da = (v) => v != null && isFinite(v);
    const alle = reihen.flatMap((r) => r.werte.concat(r.band || [])).filter(da).concat((linien || []).map((l) => l[0]), [0]);
    const mx = Math.max(...alle), mn = Math.min(...alle), rand = (mx - mn) * 0.08 || 1, top = mx + rand, bot = mn - rand, n = labels.length, cw = (W - pl - pr) / n;
    const y = (v) => pt + (top - v) / (top - bot) * (H - pt - pb), x = (j) => pl + j * cw + cw / 2;
    const T = (xx, yy, txt, o) => '<text x="' + xx + '" y="' + yy + '" font-size="' + FS + '" text-anchor="' + ((o && o.a) || 'middle') + '" fill="' + ((o && o.c) || '#566073') + '"' + (o && o.b ? ' font-weight="600"' : '') + ' style="pointer-events:none">' + txt + '</text>';
    const roh = (top - bot) / 5, p10 = Math.pow(10, Math.floor(Math.log10(roh))), step = [1, 2, 2.5, 5, 10].map((f) => f * p10).find((st) => st >= roh);
    const pts = (r) => (r.anschluss ? [r.anschluss] : []).concat(r.werte.map((v, j) => [j, v])).filter(([, v]) => da(v));
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" ' + (dr ? 'width="100%"' : 'width="' + W + '" height="' + H + '"') + ' role="img" aria-label="' + (opt.titel || 'Liquiditätsverlauf') + '" style="display:block;font-family:inherit">';
    // Prognosebereich zuerst zeichnen, damit Raster und Linien (z. B. Kontokorrentlinie) darüber liegen
    if (opt.ab != null) s += '<rect x="' + (pl + opt.ab * cw) + '" y="' + pt + '" width="' + (W - pr - pl - opt.ab * cw) + '" height="' + (H - pt - pb) + '" fill="#F6F3EF"/>';
    for (let v = Math.ceil(bot / step) * step; v <= top; v += step) s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#EEF0F3"/>' + T(pl - 8, y(v) + 4, te(Math.abs(v) < 1 ? 0 : v), { a: 'end' });
    s += T(pl - 8, pt - 14, TW(), { a: 'end' }) + '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(0) + '" y2="' + y(0) + '" stroke="#B9C0CC"/>';
    (linien || []).forEach(([v, t, c]) => { s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + c + '" stroke-dasharray="5 4"/>' + T(W - pr, y(v) - 6, t, { a: 'end', c }); });
    // Spalten für Hover und Klick liegen unter den Linien
    const ersteMitWert = (j) => reihen.find((r) => da(r.werte[j]));
    if (!dr) labels.forEach((l, j) => { const r0 = ersteMitWert(j); s += '<g class="hvg" data-hv="c' + j + '"><rect x="' + (pl + j * cw) + '" y="' + pt + '" width="' + cw + '" height="' + (H - pt - pb) + '" fill="transparent"' + (r0 && r0.hk ? ' ' + rhk(r0.hk(j)) + ' style="cursor:pointer"' : '') + '/></g>'; });
    reihen.filter((r) => r.band).forEach((r) => { s += '<polygon fill="' + r.farbe + '" opacity=".14" style="pointer-events:none" points="' + r.werte.map((v, j) => x(j) + ',' + y(v)).join(' ') + ' ' + r.band.map((v, j) => x(j) + ',' + y(v)).reverse().join(' ') + '"/>'; });
    reihen.forEach((r) => { s += '<polyline fill="none" stroke="' + r.farbe + '" stroke-width="2"' + (r.strich ? ' stroke-dasharray="' + r.strich + '"' : '') + ' style="pointer-events:none" points="' + pts(r).map(([j, v]) => x(j) + ',' + y(v)).join(' ') + '"/>' + (r.punkte ? r.werte.map((v, j) => (da(v) ? '<circle cx="' + x(j) + '" cy="' + y(v) + '" r="3" fill="' + r.farbe + '" style="pointer-events:none"/>' : '')).join('') : ''); });
    labels.forEach((l, j) => { if (cw >= 44 || j % 2 === 0) s += T(x(j), H - 9, l); });
    if (dr) return s + '</svg>';
    // Klickflächen je Punkt und Hover-Werte
    let labs = '';
    labels.forEach((l, j) => {
      const mit = reihen.filter((r) => da(r.werte[j]));
      s += '<g class="hvg" data-hv="c' + j + '">' + mit.map((r) => '<circle cx="' + x(j) + '" cy="' + y(r.werte[j]) + '" r="9" fill="transparent"' + (r.hk ? ' ' + rhk(r.hk(j)) + ' style="cursor:pointer"' : '') + ' aria-label="' + l + ' · ' + r.name + ': ' + fmt(r.werte[j]) + '"/>').join('') + '</g>';
      const zeilen = mit.map((r) => [r.name, fmt(r.werte[j]), r.farbe]).concat(opt.mehr ? opt.mehr(j) : []), lw = Math.max(...zeilen.map((z) => z[0].length)) * 6.6, vw = Math.max(...zeilen.map((z) => z[1].length)) * 7.4;
      const kopf = l + (opt.zusatz ? ' · ' + opt.zusatz(j) : ''), bw = Math.round(Math.max(lw + vw + 46, kopf.length * 7.6 + 24)), bh = 26 + zeilen.length * 18, bx = x(j) + 14 + bw > W - pr ? x(j) - 14 - bw : x(j) + 14, by = pt + 2;
      labs += '<g class="hv" data-lab="c' + j + '" style="pointer-events:none"><line x1="' + x(j) + '" x2="' + x(j) + '" y1="' + pt + '" y2="' + (H - pb) + '" stroke="#8A93A3" stroke-dasharray="3 3"/>' +
        mit.map((r) => '<circle cx="' + x(j) + '" cy="' + y(r.werte[j]) + '" r="5" fill="' + r.farbe + '" stroke="#fff" stroke-width="2"/>').join('') +
        '<rect x="' + bx + '" y="' + by + '" width="' + bw + '" height="' + bh + '" rx="6" fill="#fff" stroke="#D5DAE3" filter="drop-shadow(0 2px 6px rgba(23,37,63,.14))"/>' + T(bx + 12, by + 18, kopf, { a: 'start', c: '#17253F', b: 1 }) +
        zeilen.map(([nm, v, c], k) => (c ? '<rect x="' + (bx + 12) + '" y="' + (by + 30 + k * 18) + '" width="10" height="4" rx="1" fill="' + c + '"/>' : '') + T(bx + 28, by + 36 + k * 18, nm, { a: 'start' }) + T(bx + bw - 12, by + 36 + k * 18, v, { a: 'end', c: '#17253F', b: 1 })).join('') + '</g>';
    });
    return s + labs + '</svg>';
  }
  function fitVcharts() {
    S.vcB = S.vcB || {};
    document.querySelectorAll('.vchart').forEach((b) => { const id = b.dataset.vc, w = Math.floor(b.clientWidth), a = VC[id]; if (a && w > 0 && Math.abs(w - (S.vcB[id] || 0)) > 4) { S.vcB[id] = w; b.innerHTML = vcSvg(a[0], a[1], a[2], a[3]); } });
  }
  V.vorschau = () => {
    const tab = String(S.vorTab || '13'), tabs = pills('vorTab', [['13', '13 Wochen mit Maßnahmen'], ['pi', 'Plan-Ist-Brücke'], ['24', '24 Monate und Stresstest']], tab);
    let html = '';
    if (tab === '13') {
      const v = vorschau13(), w = v.w, labels = w.wochen.map((x) => 'KW ' + w.kw(x.a)), darf = darfR('vorschau');
      const kopfStat = (n, val, sub, o, cls) => '<div class="card stat click" ' + rhk(o) + '><span class="small">' + n + '</span><span class="v ' + (cls || '') + '">' + val + '</span><span class="small">' + sub + '</span></div>';
      html += '<div class="stats">' + kopfStat('Freie Liquidität ' + deIso(D.HEUTE, true) + '', eur(w.L.ende[iBank] + v.kk), 'Bank ' + te(w.L.ende[iBank]) + ' ' + TW() + ' + Linie ' + te(v.kk) + ' ' + TW(), { t: 'v13', f: 'heute' }) +
        kopfStat('Erste Unterdeckung', v.erste >= 0 ? labels[v.erste] : 'keine', v.erste >= 0 ? 'Basis inkl. Linie unter null' : v.ersteMind >= 0 ? 'bis zur Mindestliquidität ab ' + labels[v.ersteMind] : 'in 13 Wochen', { t: 'v13', f: 'erste' }, v.erste >= 0 ? 'neg' : v.ersteMind >= 0 ? 'wn' : 'pos') +
        kopfStat('Tiefster Punkt (Stress)', eur(v.minStress), 'Kunden −10 %, eine Woche später', { t: 'v13', f: 'stress' }, v.minStress < 0 ? 'neg' : '') +
        kopfStat('Maßnahmen in der Basis', eur(v.mb[12]), 'erhalten und zugesagt · verhandelt ' + te(v.mv[12] - v.mb[12]) + ' ' + TW(), { t: 'v13', f: 'mass' }) + '</div>';
      html += '<div class="card"><div class="hd"><h2>Freie Liquidität inklusive Kontokorrentlinie</h2><span class="small">Basis = Planung + erhaltene und zugesagte Maßnahmen · Szenario zusätzlich verhandelte · Band = Stress</span></div>' +
        vorschauChart([{ name: 'Basis mit zugesagten Maßnahmen', farbe: '#17253F', werte: v.frei, punkte: 1, band: v.stress.map((x) => x + v.kk), hk: (j) => ({ t: 'v13w', f: 'frei', j }) }, { name: 'Szenario mit verhandelten Maßnahmen', farbe: '#176350', strich: '3 4', werte: v.mitV.map((x) => x + v.kk), hk: (j) => ({ t: 'v13w', f: 'szen', j }) }, { name: 'Stress: Kunden −10 %, eine Woche später', farbe: '#B3211A', strich: '2 3', werte: v.stress.map((x) => x + v.kk), hk: (j) => ({ t: 'v13w', f: 'stress', j }) }], labels, w.mind == null ? [] : [[w.mind, 'Mindestliquidität ' + te(w.mind) + ' ' + TW(), '#B07A12']], { id: 'v13', titel: 'Freie Liquidität inklusive Kontokorrentlinie, 13 Wochen', zusatz: (j) => w.wochen[j].a.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + '–' + w.wochen[j].e.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) }) +
        (v.erste >= 0 ? '<div class="fs-einordnung fs-rot" style="margin-top:10px"><b>Unterdeckung in der Basisprognose ab ' + labels[v.erste] + '.</b> Das ist ein Prüfanlass: Die Geschäftsführung muss die Zahlungsfähigkeit sofort prüfen (lassen). Maßnahmen schaffen Zeit, beseitigen aber keine Insolvenzreife.</div>' : '') + '</div>';
      const rows = (name, arr, o, cls) => '<tr class="' + (cls || '') + '"><td class="l">' + name + '</td>' + arr.map((x, j) => rLink(Object.assign({ j }, o), z0(x), x < 0 ? 'neg' : '')).join('') + '</tr>';
      html += '<div class="card"><div class="hd"><h2>Wochenwerte in ' + WS() + '</h2><span class="small">Klick zeigt die Zusammensetzung</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Woche</th>' + labels.map((l) => '<th>' + l + '</th>').join('') + '</tr></thead><tbody>' +
        rows('Endbestand laut Planung', w.end, { t: 'v13w', f: 'plan' }) + rows('+ Maßnahmen erhalten und zugesagt (kumuliert)', v.mb, { t: 'v13w', f: 'mb' }) + rows('= Basis', v.basis, { t: 'v13w', f: 'basis' }, 's') + rows('Freie Liquidität inkl. Linie', v.frei, { t: 'v13w', f: 'frei' }, 'k') +
        rows('Szenario mit verhandelten Maßnahmen', v.mitV.map((x) => x + v.kk), { t: 'v13w', f: 'szen' }) + rows('Stress inkl. Linie', v.stress.map((x) => x + v.kk), { t: 'v13w', f: 'stress' }) + '</tbody></table></div></div>';
      const ms = rs().massnahmen;
      html += '<div class="card"><div class="hd"><h2>Maßnahmen nach Status</h2><span class="small">In der Basis zählen nur erhaltene und zugesagte Maßnahmen. Für jede Maßnahme: Verantwortlich, Woche, Wirkung, Nachweis.</span></div>' +
        (ms.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Maßnahme</th><th class="l">Art</th><th>Woche</th><th>Wirkung</th><th class="l">Status</th><th class="l">Verantwortlich und Nachweis</th></tr></thead><tbody>' +
          ms.map((x) => '<tr><td class="l"><b>' + esc(x.titel) + '</b></td><td class="l">' + (x.art === 'stundung' ? 'Stundung' : 'Zufluss') + '</td><td>' + labels[x.woche - 1] + '</td><td>' + eur(x.betrag) + '</td><td class="l">' + (darf ? '<select class="sel eingabe" data-rmst="' + x.id + '" aria-label="Status ' + esc(x.titel) + '">' + Object.entries(MASS_ST).map(([k, [l]]) => '<option value="' + k + '"' + (k === x.status ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>' : '<span class="badge ' + MASS_ST[x.status][1] + '">' + MASS_ST[x.status][0] + '</span>') + '</td><td class="l small" style="white-space:normal;min-width:240px">' + esc(x.verantw) + (x.nachweis ? ' · ' + esc(x.nachweis) : ' · <span class="wn">kein Nachweis</span>') + ' <button class="mini" ' + rhk({ t: 'mass', id: x.id }) + '>Verlauf</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="small">Keine Maßnahmen erfasst.</p>') +
        (darf ? '<div class="bform" style="margin-top:12px"><label class="small" style="grid-column:span 2">Maßnahme<input class="eingabe" id="rm-titel" placeholder="z. B. Factoring für Inlandsforderungen"></label><label class="small">Wirkung in ' + WS() + '<input class="eingabe" id="rm-betrag" inputmode="decimal" placeholder="0"></label><label class="small">Woche<select class="sel eingabe" id="rm-woche">' + labels.map((l, j) => '<option value="' + (j + 1) + '">' + l + '</option>').join('') + '</select></label>' +
          '<label class="small">Art<select class="sel eingabe" id="rm-art"><option value="zufluss">Zufluss</option><option value="stundung">Stundung</option></select></label><label class="small">Status<select class="sel eingabe" id="rm-status">' + Object.entries(MASS_ST).map(([k, [l]]) => '<option value="' + k + '">' + l + '</option>').join('') + '</select></label><label class="small">Verantwortlich<input class="eingabe" id="rm-verantw" value="' + esc(RD().gf || '') + '"></label><label class="small">Nachweis<input class="eingabe" id="rm-nachweis" placeholder="z. B. Zusage vom …"></label></div><div style="margin-top:10px"><button class="btn" data-act="rmneu">Maßnahme erfassen</button></div>' : '') + '</div>';
    } else if (tab === 'pi') {
      if (!buchOk()) html = '<div class="card"><h2>Plan-Ist-Brücke</h2>' + sperre() + '</div>';
      else {
        const pi = planIst();
        html += '<div class="card"><div class="hd"><h2>' + M[iBank].lang + ': Plan (Stand ' + deIso(D.BANK_ENDE + '-02', true) + ') gegen Ist</h2><span class="small">Endbestand Plan ' + eur(pi.planEnde) + ' · Ist ' + eur(pi.istEnde) + ' · Abweichung ' + sg(pi.istEnde - pi.planEnde) + ' ' + WS() + '</span></div>' +
          '<div class="tbox"><table class="t"><thead><tr><th class="l">Kategorie</th>' + pi.wochen.map((w) => '<th colspan="2" style="text-align:center">' + w.l + '</th>').join('') + '<th>Abweichung Monat</th></tr><tr><th></th>' + pi.wochen.map(() => '<th>Plan</th><th>Ist</th>').join('') + '<th></th></tr></thead><tbody>' +
          pi.zeilen.map((z) => '<tr><td class="l">' + (z.typ === 'ein' ? '+ ' : '− ') + z.name + '</td>' + z.w.map((x, j) => '<td class="small">' + z0(x.plan) + '</td>' + rLink({ t: 'pi', b: z.id, j }, z0(x.ist))).join('') + rLink({ t: 'pi', b: z.id, j: -1 }, sg(z.abw), z.abw * (z.typ === 'ein' ? 1 : -1) < 0 ? 'neg' : 'pos') + '</tr>').join('') + '</tbody></table></div></div>' +
          '<div class="card"><div class="hd"><h2>Brücke vom geplanten zum tatsächlichen Endbestand</h2><span class="small">Summe der Abweichungen = Differenz der Endbestände, exakt</span></div><table class="t" style="max-width:640px"><tbody><tr class="k"><td class="l">Endbestand ' + deIso(D.HEUTE, true) + ' laut Plan vom ' + deIso(D.BANK_ENDE + '-02', true) + '</td>' + rLink({ t: 'pi', b: '', j: -2 }, eur(pi.planEnde)) + '</tr>' +
          pi.bruecke.map((z) => '<tr><td class="l">' + z.name + '</td>' + rLink({ t: 'pi', b: z.id, j: -1 }, sg(z.wirkung), z.wirkung < 0 ? 'neg' : 'pos') + '</tr>').join('') + '<tr class="k"><td class="l">= Endbestand ' + deIso(D.HEUTE, true) + ' Ist (Bank)</td><td>' + eur(pi.istEnde) + '</td></tr></tbody></table><p class="small">Wer jede Woche Plan und Ist abgleicht, sieht früh, ob die Annahmen tragen. Abweichungen erklären, Plan fortschreiben.</p></div>';
      }
    } else {
      const st = stresstest(), cfg = rs().stress, darf = darfR('vorschau'), labels = st.mon.map((i) => M[i].kurz), kk = st.kk;
      const schalter = '<div class="card"><div class="hd"><h2>Stresstest</h2><span class="small">Schocks lassen sich kombinieren · Wirkung auf Liquidität, Kontokorrent, Ergebnis und Eigenkapitalquote</span></div><div class="schocks">' +
        '<span class="small">Umsatz</span>' + pills('rstums', [[0, 'unverändert'], [10, '−10 %'], [20, '−20 %']], cfg.ums || 0).replace(/data-act="set"/g, 'data-act="rstress"') +
        SCHOCKS.map(([k, n]) => '<label class="schock' + (k === 'kunde' && !st.tk ? ' aus' : '') + '"><input type="checkbox" data-rst="' + k + '"' + (cfg[k] ? ' checked' : '') + (k === 'kunde' && !st.tk ? ' disabled' : '') + (darf ? '' : ' disabled') + '> ' + n + (k === 'kunde' && st.tk ? ' <span class="small">(' + esc(st.tk.liste[0].p) + ', ' + p1(st.anteil * 100) + ')</span>' : k === 'kunde' ? ' <span class="small">' + (kzNichtAnwendbar('top1') ? 'für ' + esc(PK().name || 'dieses Paket') + ' nicht anwendbar' : 'braucht Einzelbuchungen') + '</span>' : '') + '</label>').join('') + '</div></div>';
      const reichTxt = (r) => (r == null ? 'über 24 Monate' : M[st.mon[r]].lang);
      const kopfStat = (n, val, sub, o, cls) => '<div class="card stat click" ' + rhk(o) + '><span class="small">' + n + '</span><span class="v ' + (cls || '') + '">' + val + '</span><span class="small">' + sub + '</span></div>';
      html += schalter + '<div class="stats">' + kopfStat('Wie lange reicht das Geld?', reichTxt(st.reichS), 'Stress · Basis: ' + reichTxt(st.reichB), { t: 'st', f: 'reich' }, st.reichS != null ? 'neg' : 'pos') +
        kopfStat('Tiefster Stand inkl. Linie', eur(st.minS), 'Basis ' + eur(st.minB), { t: 'st', f: 'min' }, st.minS < 0 ? 'neg' : '') + kopfStat('Ergebniswirkung 12 Monate', sg(st.dErg) + ' ' + WS(), 'aus den gewählten Schocks', { t: 'st', f: 'erg' }, st.dErg < 0 ? 'neg' : '') +
        kopfStat('Eigenkapitalquote in 12 Monaten', p1(st.ekqS), 'Basis ' + p1(st.ekqB), { t: 'st', f: 'ekq' }, st.ekqS < st.ekqB - 0.05 ? 'wn' : '') + '</div>';
      html += '<div class="card"><div class="hd"><h2>Liquidität Monatsende, 24 Monate</h2><span class="small">' + M[st.mon[0]].lang + ' bis ' + M[st.mon[st.mon.length - 1]].lang + ' · Prognose aus der Liquiditätsplanung (Hauptszenario)</span></div>' +
        vorschauChart([{ name: 'Basis', farbe: '#17253F', werte: st.basis, punkte: 1, hk: (j) => ({ t: 'stm', f: 'basis', j }) }, { name: 'Stress', farbe: '#B3211A', strich: '5 4', werte: st.stress, band: st.basis, hk: (j) => ({ t: 'stm', f: 'stress', j }) }], labels, [[-kk, 'Kontokorrentlinie −' + te(kk) + ' ' + TW(), '#B3211A']], { id: 'm24', titel: 'Liquidität Monatsende, 24 Monate', fmt: (v) => te(v) + ' ' + TW() }) + '</div>';
      const zeileM = (n, arr, o, cls, fmt) => '<tr class="' + (cls || '') + '"><td class="l">' + n + '</td>' + arr.map((x, j) => (o ? rLink(Object.assign({ j }, o), (fmt || te)(x), x < 0 ? 'neg' : '') : '<td class="' + (x < 0 ? 'neg' : '') + '">' + (fmt || te)(x) + '</td>')).join('') + '</tr>';
      html += '<div class="card"><div class="hd"><h2>Monatswerte in ' + TW() + '</h2><span class="small">Ergebnis und Eigenkapital aus demselben Modell wie Liquidität (Plan-GuV, Plan-Bilanz, Liquidität)</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Monat</th>' + labels.map((l) => '<th>' + l + '</th>').join('') + '</tr></thead><tbody>' +
        zeileM('Ergebnis nach Steuern (Prognose)', st.mon.map((i) => bwaW('jue', i, 'fc'))) + zeileM('Eigenkapitalquote', st.mon.map((i) => data().bilanz[i].ek / data().bilanz[i].aktiva * 100), null, '', p1) +
        zeileM('Liquidität Basis', st.basis, { t: 'stm', f: 'basis' }, 's') + zeileM('Wirkung der Schocks', st.delta, { t: 'stm', f: 'delta' }) + zeileM('Liquidität Stress', st.stress, { t: 'stm', f: 'stress' }, 's') + zeileM('Freie Liquidität Stress inkl. Linie', st.stress.map((x) => x + kk), { t: 'stm', f: 'frei' }, 'k') + '</tbody></table></div>' +
        '<p class="small">Annahmen: Umsatzrückgang wirkt ab dem zweiten Monat, 90 % der Materialeinkäufe sinken mit. Ausfall des größten Kunden: Umsatzanteil ab dem dritten Monat, seine offenen Posten gehen nicht ein. Materialpreise wirken auf alle Lieferantenzahlungen. Längere Zahlungsziele verschieben einen halben Monat Kundenzahlungen. Zinsen auf Bankdarlehen und Kontokorrent.</p></div>';
    }
    return { title: 'Liquiditätsvorschau', crumb: 'Rollierend · 13 Wochen auf Wochenbasis, 24 Monate auf Monatsbasis · ' + STAND_TXT(), right: tabs, html };
  };
  // Plan-Ist November: Plan = Liquiditätsplan auf Basis Budget 2026, verteilt auf Tage wie in der 13-Wochen-Sicht; Ist = Kontoumsätze
  function planIst() {
    const d = data(), L = d.liq.haupt, i = iBank, mo = M[i], tage = 30, WO = [[1, 8, 'KW 45'], [9, 15, 'KW 46'], [16, 22, 'KW 47'], [23, 30, 'KW 48']];
    const arbeitstage = []; for (let t = 1; t <= tage; t++) { const dt = new Date(mo.y, mo.m, t); if (dt.getDay() % 6) arbeitstage.push(t); }
    const planTag = (b, t) => { const v = L.budget[b.id][i] || 0; return b.tag === 'spread' ? (arbeitstage.includes(t) ? v / arbeitstage.length : 0) : (t === Math.min(b.tag, tage) ? v : 0); };
    const istTag = (b, t) => sum((d.bank[b.id][mo.key] || []).filter((x) => +x.iso.slice(8, 10) === t).map((x) => Math.abs(x.betrag)));
    const zeilen = D.BLAETTER.map((b) => { const w = WO.map(([a, e]) => { let p = 0, s = 0; for (let t = a; t <= e; t++) { p += planTag(b, t); s += istTag(b, t); } return { plan: p, ist: s }; }); const plan = sum(w.map((x) => x.plan)), ist = sum(w.map((x) => x.ist)); return { id: b.id, name: b.name, typ: b.typ, w, plan, ist, abw: ist - plan }; }).filter((z) => z.plan > 0.5 || z.ist > 0.5);
    const planEnde = L.anfang[i] + sum(zeilen.map((z) => (z.typ === 'ein' ? 1 : -1) * z.plan)), istEnde = L.ende[i];
    const bruecke = zeilen.map((z) => ({ id: z.id, name: (z.typ === 'ein' ? 'Einzahlungen ' : 'Auszahlungen ') + z.name, wirkung: (z.typ === 'ein' ? 1 : -1) * z.abw })).filter((z) => Math.abs(z.wirkung) >= 0.5).sort((a, b) => Math.abs(b.wirkung) - Math.abs(a.wirkung));
    // Rundungsrest auf die letzte Zeile, damit die Brücke exakt aufgeht
    const rest = istEnde - planEnde - sum(bruecke.map((z) => z.wirkung)); if (bruecke.length) bruecke[bruecke.length - 1].wirkung += rest;
    return { wochen: WO.map(([a, e, l]) => ({ l: l + ' (' + a + '.–' + e + '.11.)', a, e })), zeilen, planEnde, istEnde, bruecke, anfang: L.anfang[i], planTag, istTag };
  }

  // ---------- Risikoinventar ----------
  V.risikoinventar = () => {
    const rr = rs().risiken.filter((r) => r.status !== 'geschlossen'), darf = darfR('risikoinventar'), d = data(), b = d.bilanz[iIst], kl = sKlassen();
    const ew = sum(rr.map(erwartung)), groesst = rr.slice().sort((a, b2) => aktBew(b2).s - aktBew(a).s)[0], frei = d.liq.haupt.ende[iBank] + md().kkLinie;
    const tragf = Math.max(0, b.ek) + Math.max(0, frei);
    const stats = '<div class="stats"><div class="card stat"><span class="small">Aktive Risiken</span><span class="v">' + rr.length + '</span><span class="small">' + rr.filter((r) => aktBew(r).w >= 4).length + ' mit hoher Wahrscheinlichkeit</span></div>' +
      '<div class="card stat click" ' + rhk({ t: 'inv', f: 'ew' }) + '><span class="small">Summe der Erwartungswerte</span><span class="v">' + eur(ew) + '</span><span class="small">Schaden × Wahrscheinlichkeit</span></div>' +
      '<div class="card stat"><span class="small">Größtes Einzelrisiko</span><span class="v">' + (groesst ? eur(aktBew(groesst).s) : '–') + '</span><span class="small">' + (groesst ? groesst.nr + ' ' + esc(groesst.titel) : '') + '</span></div>' +
      '<div class="card stat click" ' + rhk({ t: 'inv', f: 'tragf' }) + '><span class="small">Risikotragfähigkeit</span><span class="v ' + (ew > tragf * 0.5 ? 'neg' : '') + '">' + (tragf ? p1(ew / tragf * 100) : '–') + '</span><span class="small">Erwartungswerte in % von Eigenkapital und freier Liquidität</span></div></div>';
    const zelle = (w, s) => { const n = rr.filter((r) => aktBew(r).w === w && sKlasse(aktBew(r).s) === s); const stufe = w * s >= 15 ? 'h' : w * s >= 8 ? 'm' : 'n'; return '<td class="mz mz-' + stufe + (n.length ? ' click" ' + rhk({ t: 'matrix', w, s }) + ' title="Risiken anzeigen' : '') + '">' + n.map((r) => '<span class="mz-r">' + r.nr + '</span>').join('') + '</td>'; };
    const sTxt = (s) => (s === 1 ? 'unter ' + te(kl[0]) : s === 5 ? 'ab ' + te(kl[3]) : te(kl[s - 2]) + '–' + te(kl[s - 1])) + ' ' + TW();
    const matrix = '<div class="card" style="flex:1 1 460px;min-width:0"><div class="hd"><h2>Risikomatrix</h2><span class="small">aktuelle Bewertung ' + QUARTAL_AKT.replace('-', ' ') + '</span></div><table class="matrix"><tbody>' +
      [5, 4, 3, 2, 1].map((w) => '<tr><th class="l">' + W_KL[w][0] + '<div class="small">' + W_KL[w][1] + '</div></th>' + [1, 2, 3, 4, 5].map((s) => zelle(w, s)).join('') + '</tr>').join('') +
      '<tr><th></th>' + [1, 2, 3, 4, 5].map((s) => '<th class="small">' + sTxt(s) + '</th>').join('') + '</tr></tbody></table><p class="small">Zeilen: Eintrittswahrscheinlichkeit in 12 Monaten. Spalten: Schaden, Klassen nach Unternehmensgröße.</p></div>';
    const fw = fruehwarnung(), ind = (id) => { const k = fw.kz.find((x) => x.id === id); return k ? ampDot(k.st) + ' ' + k.name : id === 'kk' ? ampDot(fw.kz.find((x) => x.id === 'kka').st) + ' Kontokorrent' : id === 'liq' ? ampDot(fw.kz.find((x) => x.id === 'liq13').st) + ' Liquidität 13 Wochen' : ''; };
    const trend = (r) => { const n = r.bew.length; if (n < 2) return '<span class="small">neu</span>'; const a = r.bew[n - 2], c = r.bew[n - 1], d1 = c.w * sKlasse(c.s) - a.w * sKlasse(a.s); return d1 > 0 ? '<span class="neg">↑ steigend</span>' : d1 < 0 ? '<span class="pos">↓ fallend</span>' : '<span class="small">→ gleich</span>'; };
    const liste = '<div class="card"><div class="hd"><h2>Risiken</h2><span class="small">Klick auf ein Risiko zeigt den Bewertungsverlauf' + (darf ? ' und nimmt eine neue Bewertung auf' : '') + '</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Nr.</th><th class="l">Risiko</th><th class="l">Kategorie</th><th>Wahrscheinlichkeit</th><th>Schaden</th><th>Erwartungswert</th><th class="l">Trend</th><th class="l">Frühwarnindikator</th><th class="l">Verantwortlich</th><th class="l">Gegenmaßnahme</th></tr></thead><tbody>' +
      rr.slice().sort((a, c) => erwartung(c) - erwartung(a)).map((r) => { const bw = aktBew(r); return '<tr><td class="l click" ' + rhk({ t: 'risk', nr: r.nr }) + '><b>' + r.nr + '</b></td><td class="l click" ' + rhk({ t: 'risk', nr: r.nr }) + '><b>' + esc(r.titel) + '</b></td><td class="l">' + esc(r.kat) + '</td><td>' + W_KL[bw.w][0] + '</td><td>' + eur(bw.s) + '</td>' + rLink({ t: 'risk', nr: r.nr }, eur(erwartung(r))) + '<td class="l">' + trend(r) + '</td><td class="l small">' + ind(r.ind) + '</td><td class="l small">' + esc(r.verantw) + '</td><td class="l small" style="white-space:normal;min-width:220px">' + esc(r.massnahme) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (darf ? '<div class="bform" style="margin-top:14px"><label class="small" style="grid-column:span 2">Neues Risiko<input class="eingabe" id="ri-titel" placeholder="z. B. Ausfall eines Schlüssellieferanten"></label><label class="small">Kategorie<select class="sel eingabe" id="ri-kat">' + ['Markt', 'Kunden', 'Lieferanten', 'Produktion', 'Personal', 'Finanzierung', 'IT', 'Recht'].map((k) => '<option>' + k + '</option>').join('') + '</select></label><label class="small">Wahrscheinlichkeit<select class="sel eingabe" id="ri-w">' + [1, 2, 3, 4, 5].map((w) => '<option value="' + w + '"' + (w === 3 ? ' selected' : '') + '>' + W_KL[w][0] + ' (' + W_KL[w][1] + ')</option>').join('') + '</select></label>' +
        '<label class="small">Schaden in ' + WS() + '<input class="eingabe" id="ri-s" inputmode="decimal" placeholder="0"></label><label class="small">Verantwortlich<input class="eingabe" id="ri-verantw" value="' + esc(RD().gf || '') + '"></label><label class="small" style="grid-column:span 2">Gegenmaßnahme<input class="eingabe" id="ri-mass"></label></div><div style="margin-top:10px"><button class="btn" data-act="rineu">Risiko aufnehmen</button></div>' : '') + '</div>';
    return { title: 'Risikoinventar', crumb: 'Risiken mit Wahrscheinlichkeit, Schaden, Verantwortung und Gegenmaßnahme · Bewertung je Quartal mit Verlauf', html: stats + '<div class="row">' + matrix + '<div class="card" style="flex:1 1 360px;min-width:0"><h2>So wird bewertet</h2><table class="t" style="margin-top:8px"><tbody>' + [1, 2, 3, 4, 5].map((w) => '<tr><td class="l">' + W_KL[w][0] + '</td><td class="l small">' + W_KL[w][1] + ' · Faktor ' + nf1.format(W_KL[w][2] * 100) + ' %</td></tr>').join('') + '</tbody></table><p class="small">Erwartungswert = Schaden × Faktor der Wahrscheinlichkeit. Risiken mit Frühwarnindikator zeigen dessen aktuelle Ampel. Jede Bewertung bleibt mit Datum und Person erhalten.</p></div></div>' + liste };
  };

  // ---------- Banken und Covenants ----------
  V.banken = () => {
    const r = RD(), d = data(), b = d.bilanz[iIst], inA = Math.max(0, -d.liq.haupt.ende[iBank]), kks = r.finanzierungen.filter((f) => f.art === 'kk'), linien = sum(kks.map((f) => f.linie)) || 1;
    if (!r.finanzierungen.length) return { title: 'Banken und Covenants', crumb: '', html: ohneDaten('Für diesen Mandanten sind keine Finanzierungen hinterlegt.') };
    const valuta = (f) => (f.art === 'kk' ? inA * f.linie / linien : f.art === 'darlehen' ? b.bankv * f.anteil : f.betrag);
    const spiegel = '<div class="card"><div class="hd"><h2>Bankenspiegel</h2><span class="small">Linien und Darlehen · in Anspruch: Kontokorrent zum ' + deIso(D.HEUTE) + ', Darlehen laut Bilanz ' + M[iIst].kurz + '</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Kreditgeber</th><th class="l">Finanzierung</th><th>Linie bzw. Betrag</th><th>in Anspruch</th><th>frei</th><th>Zins</th><th>Tilgung je Monat</th><th class="l">Laufzeit</th><th class="l">Sicherheiten</th></tr></thead><tbody>' +
      r.finanzierungen.map((f) => { const v = valuta(f); return '<tr><td class="l"><b>' + esc(f.bank) + '</b></td><td class="l">' + esc(f.bez) + '</td><td>' + (f.linie ? eur(f.linie) : f.betrag ? eur(f.betrag) : '–') + '</td>' + rLink({ t: 'fin', id: f.id }, eur(v), f.art === 'kk' && v > f.linie ? 'neg' : '') + '<td class="' + (f.art === 'kk' && v > f.linie ? 'neg' : '') + '">' + (f.art === 'kk' ? eur(f.linie - v) : '–') + '</td><td>' + nf2.format(f.zins) + ' %</td><td>' + (f.tilgung ? eur(f.tilgung) : '–') + '</td><td class="l small">' + esc(f.bis) + '</td><td class="l small">' + esc(f.sich) + '</td></tr>'; }).join('') +
      '<tr class="s"><td class="l" colspan="3">Summe Bank- und Gesellschafterfinanzierung</td>' + rLink({ t: 'fin', id: '' }, eur(sum(r.finanzierungen.map(valuta)))) + '<td colspan="5"></td></tr></tbody></table></div>' +
      (r.finanzierungen.some((f) => f.art === 'gesellschafter') ? '<div class="hint" style="margin-top:10px"><b>Gesellschafterdarlehen ohne Rangrücktritt.</b> Es zählt bei einer Überschuldungsprüfung als Verbindlichkeit mit; nur ein qualifizierter Rangrücktritt nimmt es heraus (§ 19 Abs. 2 S. 2 InsO). Ein Rangrücktritt verbessert den Status, ersetzt aber keine Liquidität. Formulierung durch einen Rechtsanwalt.</div>' : '') + '</div>';
    const cov = covenants(), qn = QUARTALE().map((j) => M[j].kurz);
    const ctab = '<div class="card"><div class="hd"><h2>Kreditauflagen (Covenants)</h2><span class="small">Ist zum letzten Stand, Vorschau zu den nächsten Quartalsenden aus Plan-Bilanz und Liquiditätsplanung</span></div><div class="tbox"><table class="t"><thead><tr><th class="l">Bank</th><th class="l">Auflage</th><th>Grenze</th><th>Ist</th><th>Abstand</th>' + qn.map((q) => '<th>' + q + '</th>').join('') + '<th class="l">Status</th><th class="l">Quelle</th></tr></thead><tbody>' +
      cov.map((c) => { const f = (v) => (c.v.e === ' %' ? nf1.format(v) + ' %' : nf2.format(v) + ' x'); return '<tr><td class="l">' + esc(c.bank) + '</td><td class="l"><b>' + c.v.name + '</b><div class="small">' + c.takt + '</div></td><td>' + (c.richtung === 'min' ? 'mind. ' : 'höchstens ') + f(c.grenze) + '</td>' + rLink({ t: 'cov', id: c.id, j: c.jetzt }, f(c.v.wert), c.verletzt ? 'neg' : '') + '<td class="' + (c.abstand < 0 ? 'neg' : c.abstand < 10 ? 'wn' : '') + '">' + sg(c.abstand, nf1.format) + ' %</td>' + c.vorschau.map((x) => rLink({ t: 'cov', id: c.id, j: x.j }, f(x.v.wert), c.verl(x.v.wert) ? 'neg' : 'small')).join('') + '<td class="l"><span class="badge ' + AMP[c.st][2] + '">' + (c.st === 'rot' ? 'verletzt' : c.st === 'gelb' ? 'knapp' : 'eingehalten') + '</span></td><td class="l small">' + esc(c.quelle) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<p class="small">Ein Verstoß gegen eine Auflage kann ein Kündigungsrecht der Bank auslösen. Wer ihn früh sieht, spricht rechtzeitig mit der Bank. Abstand = Entfernung zur Grenze in % der Grenze.</p></div>';
    return { title: 'Banken und Covenants', crumb: 'Bankenspiegel und Kreditauflagen · ' + STAND_TXT(), html: spiegel + ctab };
  };

  // ---------- Befunde und Wiedervorlagen ----------
  const BEF_ART = { erfasst: 'Befund erfasst', eingestuft: 'Eingestuft', rueckfrage: 'Rückfrage', gespraech: 'Gespräch', hinweis: 'Hinweis erteilt', reaktion: 'Reaktion der Geschäftsführung', wiedervorlage: 'Wiedervorlage', abschluss: 'Abgeschlossen' };
  V.befunde = () => {
    const alle = rs().befunde, f = S.befF || 'offen', list = alle.filter((b) => f === 'alle' || b.status === 'offen').slice().reverse(), darf = darfR('befunde');
    const tab = '<div class="card"><div class="hd">' + pills('befF', [['offen', 'Offen'], ['alle', 'Alle']], f) + (darf ? '<button class="btn" data-act="rbneu">Neuer Befund</button>' : '') + '</div>' +
      (list.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Nr.</th><th class="l">Befund</th><th class="l">Stufe</th><th class="l">Verantwortlich</th><th class="l">Wiedervorlage</th><th class="l">Letzter Eintrag</th><th class="l">Status</th></tr></thead><tbody>' +
        list.map((b) => { const l = b.eintraege[b.eintraege.length - 1], faellig = b.status === 'offen' && b.wv && b.wv <= isoTag(D.HEUTE, 7); return '<tr class="click" data-act="rbzeig" data-nr="' + b.nr + '" style="cursor:pointer"><td class="l"><b>' + b.nr + '</b></td><td class="l"><b>' + esc(b.titel) + '</b></td><td class="l">' + stufeChip(befundStufe(b)) + '</td><td class="l">' + esc(b.verantw) + '</td><td class="l ' + (faellig ? 'wn' : '') + '">' + (b.wv ? dat(b.wv) : '–') + '</td><td class="l small" style="white-space:normal;min-width:240px">' + BEF_ART[l.art] + ', ' + l.am + ' · ' + esc(l.text.length > 90 ? l.text.slice(0, 90) + ' …' : l.text) + '</td><td class="l"><span class="badge ' + (b.status === 'offen' ? 'gb' : 'gr') + '">' + b.status + '</span></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="small">Keine Befunde in dieser Auswahl.</p>') + '</div>';
    const regeln = '<div class="card"><h2>So arbeitet die Befund-Akte</h2><ol class="small" style="line-height:1.7;margin:8px 0 0;padding-left:18px"><li><b>Festhalten:</b> Auffälligkeit, Zahlen, Datenstand und Quelle.</li><li><b>Einordnen:</b> Stufe 1 bis 4 durch die Mandatsverantwortung. Stufe 5 (Feststellung) nur mit Angabe der Prüfung durch Rechtsanwalt oder Sachverständige.</li><li><b>Handeln:</b> Rückfrage, Gespräch, Hinweis in Textform an alle Geschäftsführer, Empfehlung eines spezialisierten Rechtsanwalts.</li><li><b>Dokumentieren:</b> Reaktion möglichst wörtlich, Wiedervorlage mit Termin, bei Schweigen zweiter Hinweis mit Frist.</li></ol><p class="small">Einträge lassen sich ergänzen, aber nie ändern oder löschen. Ein geschuldeter Hinweis hängt nie von einem Zusatzauftrag ab: erst der Hinweis, dann getrennt das Angebot.</p></div>';
    return { title: 'Befunde', crumb: 'Befund-Akte und Wiedervorlagen · nur für die Mandatsverantwortung sichtbar', html: tab + regeln };
  };

  // ---------- Startseite: Frühwarnung über alle Mandanten ----------
  function mandantenFruehwarnung(liste) {
    const ms = (liste || meineMandanten()).filter((m) => rechtFuer(ich(), 'risiko', m.id) >= 1 && rechtFuer(ich(), 'befunde', m.id) >= 1);
    if (!ms.length) return '';
    const zeilen = ms.map((m) => ({ m, fw: fwFuer(m.id) }));
    const k = (fw, id) => fw.kz.find((x) => x.id === id) || { st: 'na', txt: '–' };
    const zelle = (fw, id) => { const x = k(fw, id); return '<td class="pz pz-' + x.st + '">' + x.txt + '</td>'; };
    const n = (s) => zeilen.filter((z) => z.fw.seg === s).length;
    const wv = [];
    ms.forEach((m) => { if (rechtFuer(ich(), 'befunde', m.id) < 1) return; rs(m.id).befunde.filter((b) => b.status === 'offen' && b.wv && b.wv <= isoTag(D.HEUTE, 7)).forEach((b) => wv.push({ m, b })); });
    return '<div class="card"><div class="hd"><h2>Frühwarnung Mandantenbestand</h2><span class="small">' + zeilen.length + ' Mandanten · ' + ['gruen', 'gelb', 'rot', 'akut'].map((s) => segChip(s) + ' ' + n(s)).join(' ') + ' · Ampel = Prüfanlass für die Mandatsverantwortung, keine Feststellung</span></div><div class="tbox"><table class="t pzt"><thead><tr><th class="l">Mandant</th><th class="l">Segment</th><th>Finanzstatus</th><th>Kontokorrent</th><th>Rückstände FA/SV</th><th>DSO ggü. VJ</th><th>DPO ggü. VJ</th><th>Marge ggü. VJ</th><th>EK-Quote</th><th>Ergebnis 12 M</th><th>Buchung</th></tr></thead><tbody>' +
      zeilen.map(({ m, fw }) => '<tr><td class="l click" data-act="rmand" data-v="' + m.id + '"><b>' + esc(m.name) + '</b></td><td class="l">' + segChip(fw.seg) + '</td><td class="pz pz-' + fw.ein.st + '">' + (m.buchungen ? (fw.fs.basis.luecke > 0 ? 'Lücke ' + p1(fw.fs.basis.quote) : 'keine Lücke') : '–') + '</td>' + ['kka', 'rueck', 'dso', 'dpo', 'roh', 'ekq', 'erg', 'buch'].map((id) => zelle(fw, id)).join('') + '</tr>').join('') + '</tbody></table></div>' +
      (wv.length ? '<h2 style="font-size:13px;margin:14px 0 6px">Wiedervorlagen dieser Woche</h2>' + wv.map(({ m, b }) => '<div class="wvz"><span class="dot" style="background:' + (befundStufe(b) >= 4 ? '#B3211A' : '#B07A12') + '"></span><b class="click" data-act="rmand" data-v="' + m.id + '" data-z="befunde">' + esc(m.name) + '</b> · ' + b.nr + ' ' + esc(b.titel) + ' · ' + dat(b.wv) + ' · ' + esc(b.verantw) + '</div>').join('') : '') + '</div>';
  }
  // ---------- Herkunft der Risikowerte (jede Zahl per Klick, bis zur untersten Ebene) ----------
  const tz = (v) => nf0.format(v) + ' Tage';
  function kzDrawer(id) {
    const fw = fruehwarnung(), k = fw.kz.find((x) => x.id === id); if (!k) return;
    if (k.st === 'nicht') return hkDrawer(k.name, '<span class="badge gy">nicht anwendbar</span> Branchenpaket ' + esc(PK().name || ''), { formel: '<b>Für dieses Paket nicht anwendbar.</b> ' + esc(k.grund), quelle: 'Branchenpaket „' + esc(PK().name || '') + '“: Festlegung, welche Frühwarn-Kennzahlen für die Branche gelten. Die Kennzahl zählt nicht für das Segment.' });
    const i = iIst, d = data(), mo = (j) => M[j].kurz, b = d.bilanz;
    let o = { formel: '', zeilen: [], quelle: '' }, link = '';
    if (id === 'kka') { const ms = []; for (let j = iBank - 5; j <= iBank; j++) ms.push(j); const k0 = kkMonat(iBank);
      o = { formel: '<b>Auslastung</b> = in Anspruch genommener Kontokorrent / Kreditlinie (' + eur(md().kkLinie) + ') × 100', kopf: ['Monat', 'Ø Monat', 'Monatsende', 'Höchststand'], zeilen: ms.map((j) => { const x = kkMonat(j); return { zellen: [M[j].lang, p1(x.wert), p1(x.ende), p1(x.max)] }; }), quelle: k0.art + '. Kreditlinien laut Bankenspiegel.' }; link = '#/banken'; }
    else if (id === 'rueck') {
      const rk = rueckstaende(), weitere = auffaellig().filter((x) => !rk.alle.some((y) => y.datum === x.datum && y.text === x.text)), vz = (x) => (x.verzug == null ? '–' : '<b class="' + (x.verzug >= rk.r ? 'neg' : x.verzug >= rk.g ? 'wn' : '') + '">' + x.verzug + (x.verzug === 1 ? ' Tag' : ' Tage') + '</b>');
      o = { breit: true, formel: '<b>Verzug</b> = Zahltag − Fälligkeit; noch offen: Stichtag ' + dat(D.HEUTE) + ' − Fälligkeit. Betrachtet werden die letzten sechs Monate (nach dem ' + dat(rk.ab) + ') und alle noch offenen Rückstände, gleich wie alt. Regel: ' + SCHWELLEN.rueck.text(rk.g, rk.r) + '.<br>Finanzamt und Sozialversicherung können ohne Gericht vollstrecken und richten sich nicht nach einer Geschäftsbeziehung. Verzug dort wiegt deshalb schwerer als bei Lieferanten.',
        kopf: ['Gläubiger und Anlass', 'fällig', 'bezahlt', 'Verzug', 'Betrag'], links: [1, 2],
        zeilen: rk.alle.map((x) => ({ zellen: ['<b>' + GL[x.gl] + '</b> · ' + AUF_ART[x.art] + '<div class="small">' + esc(x.text) + '</div>', x.faellig ? dat(x.faellig) : '–', x.bezahlt && x.bezahlt <= D.HEUTE ? dat(x.bezahlt) : x.faellig ? '<b class="neg">offen</b>' : '–', vz(x), x.betrag ? eur(x.betrag) : '–'] })),
        leer: 'Keine Auffälligkeiten bei Finanzamt, Sozialversicherung oder Löhnen in den letzten sechs Monaten und keine offenen Rückstände.',
        nach: weitere.length ? '<h2 style="font-size:13px;margin:16px 0 6px">Weitere Signale zum Zahlungsverhalten</h2><table class="t"><thead><tr><th class="l">Datum</th><th class="l">Gläubiger und Anlass</th><th>Betrag</th></tr></thead><tbody>' + weitere.map((x) => '<tr><td class="l">' + dat(x.datum) + '</td><td class="l"><b>' + GL[x.gl] + '</b> · ' + AUF_ART[x.art] + '<div class="small">' + esc(x.text) + '</div></td><td>' + (x.betrag ? eur(x.betrag) : '–') + '</td></tr>').join('') + '</tbody></table>' : '',
        quelle: 'Steuerkonto, Kontoumsätze und Posteingang (Eingabe). Dauerhaft verspätete Zahlungen an Finanzamt und Sozialversicherung können auf eine Zahlungseinstellung hindeuten; das beurteilen Geschäftsführung und Rechtsanwalt.' }; }
    else if (id === 'dso' || id === 'dpo') { const f = id === 'dso', key = f ? 'ford' : 'vll', z = f ? 'ums' : 'mat', lz = f ? dsoW : dpoW, ok = (x) => isFinite(x);
      const zeilen = []; [i, i - 12].forEach((j) => { const bj = brutto(z, j - 2, j); zeilen.push({ zellen: [(f ? 'Forderungen aus Lieferungen und Leistungen' : 'Verbindlichkeiten aus Lieferungen und Leistungen') + ' ' + mo(j), eur(b[j][key])], act: attr({ act: 'bil', k: key, i: j }) }, { zellen: [(f ? 'Umsatz' : 'Materialaufwand') + ' brutto ' + mo(j - 2) + ' – ' + mo(j) + (bj.fehlt.length ? '<div class="small neg">' + ustFehltText(bj) + '</div>' : ''), ok(bj.wert) ? eur(bj.wert) : '–'], act: attr({ act: 'ustb', z, von: j - 2, bis: j }) }, { zellen: ['= Laufzeit ' + mo(j), ok(lz(j)) ? tz(lz(j)) : '–'], cls: 's' }); });
      zeilen.push({ zellen: ['Veränderung gegenüber Vorjahr', ok(lz(i) - lz(i - 12)) ? sg(lz(i) - lz(i - 12), nf0.format) + ' Tage' : '–'], cls: 'k' });
      o = { formel: '<b>' + (f ? 'Forderungslaufzeit' : 'Kreditorenlaufzeit') + '</b> = ' + (f ? 'Forderungen LuL / Umsatz brutto' : 'Verbindlichkeiten LuL / Materialaufwand brutto') + ' der letzten drei Monate × 91,25 Tage. Brutto je Konto mit dessen Umsatzsteuersatz, kein Mischsatz. Vergleich mit dem Vorjahresmonat, nicht mit dem Vormonat (Saison).', zeilen, quelle: 'Bilanz und BWA aus der Summen- und Saldenliste; Umsatzsteuersätze aus den Stammdaten bzw. dem Kontenrahmen.' }; link = '#/daten'; }
    else if (id === 'ekq') { o = { formel: '<b>Eigenkapitalquote</b> = Eigenkapital / Bilanzsumme × 100', zeilen: [{ zellen: ['Eigenkapital ' + mo(i), eur(b[i].ek)], act: attr({ act: 'bil', k: 'ek', i }) }, { zellen: ['Bilanzsumme ' + mo(i), eur(b[i].aktiva)], act: attr({ act: 'bil', k: 'aktiva', i }) }, { zellen: ['= Eigenkapitalquote', p1(b[i].ek / b[i].aktiva * 100)], cls: 's' }], quelle: 'Unterjährige Bilanz aus der SuSa, vorläufig. ' + (b[i].ek < 0 ? 'Ein nicht durch Eigenkapital gedeckter Fehlbetrag ist für sich kein Insolvenzgrund, aber ein Anlass, eine Überschuldung im insolvenzrechtlichen Sinn prüfen zu lassen.' : '') }; link = '#/bilanz'; }
    else if (id === 'liq13') { const v = fw.v13, w = v.w; o = { formel: '<b>Freie Liquidität</b> = Endbestand laut Planung + erhaltene und zugesagte Maßnahmen + Kontokorrentlinie. Gelb bis zur Mindestliquidität (' + (w.mind == null ? 'nicht festgelegt' : eur(w.mind)) + '), rot bei null oder darunter.', kopf: ['Woche', 'Planung', 'Maßnahmen', 'Linie', 'Frei'], zeilen: w.wochen.map((x, j) => ({ zellen: ['KW ' + w.kw(x.a), z0(w.end[j]), z0(v.mb[j]), z0(v.kk), '<b class="' + (v.frei[j] < 0 ? 'neg' : '') + '">' + z0(v.frei[j]) + '</b>'] })), quelle: 'Liquiditätsplanung (Hauptszenario) und Maßnahmen.' }; link = '#/vorschau'; }
    else if (id === 'cov') { o = { formel: 'Status aller Kreditauflagen aus den Darlehensverträgen.', kopf: ['Auflage', 'Ist', 'Grenze', 'Status'], links: [3], zeilen: fw.cov.map((c) => ({ zellen: [esc(c.bank) + ' · ' + c.v.name, c.v.e === ' %' ? p1(c.v.wert) : nf2.format(c.v.wert) + ' x', (c.richtung === 'min' ? 'mind. ' : 'höchstens ') + (c.v.e === ' %' ? p1(c.grenze) : nf2.format(c.grenze) + ' x'), '<span class="badge ' + AMP[c.st][2] + '">' + (c.st === 'rot' ? 'verletzt' : c.st === 'gelb' ? 'knapp' : 'eingehalten') + '</span>'] })), quelle: 'Bankenspiegel und Covenants.' }; link = '#/banken'; }
    else if (id === 'roh' || id === 'mat') { const r = id === 'roh', zeilen = [];
      (r ? [[i, 'ist', mo(i)], [i - 12, 'ist', mo(i - 12)]] : [[i, 'ist', 'Ist'], [i, 'plan', 'Plan']]).forEach(([j, art, l]) => { zeilen.push({ zellen: [(r ? 'Rohertrag ' : 'Materialaufwand ') + mo(j - 2) + ' – ' + mo(j) + ' ' + (r ? '' : l), eur(W3(r ? 'roh' : 'mat', j, art))] }, { zellen: ['Gesamtleistung ' + mo(j - 2) + ' – ' + mo(j) + ' ' + (r ? '' : l), eur(W3('gl', j, art))] }, { zellen: ['= ' + (r ? 'Rohertragsmarge ' + l : 'Materialquote ' + l), p1(r ? rohW(j) : matW(j, art))], cls: 's' }); });
      zeilen.push({ zellen: ['Veränderung', sg(k.wert, nf1.format) + ' Prozentpunkte'], cls: 'k' });
      o = { formel: r ? '<b>Rohertragsmarge</b> = Rohertrag / Gesamtleistung × 100, letzte drei Monate gegen denselben Zeitraum im Vorjahr' : '<b>Materialquote</b> = Materialaufwand / Gesamtleistung × 100, letzte drei Monate gegen Plan', zeilen, quelle: 'BWA aus der Summen- und Saldenliste' + (r ? '' : ', Plan aus „' + esc(gTitel(BUDJAHR)) + '“') + '.' }; link = '#/bwa'; }
    else if (id === 'erg') { const ms = []; for (let j = i - 11; j <= i; j++) ms.push(j); o = { formel: '<b>Ergebnis der letzten 12 Monate</b> = Summe der Monatsergebnisse nach Steuern (rollierend, glättet die Saison). Rot, wenn negativ und schlechter als vor drei Monaten (' + eur(W12('jue', i - 3)) + ').', zeilen: ms.map((j) => ({ zellen: [M[j].lang, eur(bwaW('jue', j, 'ist'))] })), summe: W12('jue', i), summeLabel: '= Ergebnis 12 Monate', quelle: 'BWA aus der Summen- und Saldenliste.' }; link = '#/bwa'; }
    else if (id === 'top1') { const tk = topKunden(); o = tk ? { formel: '<b>Anteil größter Kunde</b> = Umsatz des größten Kunden / Umsatz gesamt, Januar bis ' + M[i].lang + (tk.alle.some((x) => x.sammel) ? '. Sammelkonten (Kasse, Karten, Zahlungsdienste, „Sammel“) zählen zum Umsatz, aber nicht als einzelner Kunde.' : ''), kopf: ['Kunde', 'Anteil', 'Umsatz'], zeilen: tk.alle.map((x, n) => ({ zellen: [esc(x.p) + (x.sammel ? '<div class="small">Sammelkonto, kein einzelner Kunde</div>' : ''), p1(x.a), eur(tk.gerundet[n])], act: 'data-act="partner" data-p="' + esc(x.p) + '"' })), summe: Math.round(tk.ges), summeLabel: 'Umsatz gesamt', fmt: eur, quelle: 'Einzelbuchungen der Erlöskonten.' } : { formel: 'Nicht verfügbar: Für diesen Mandanten sind keine Einzelbuchungen importiert. Delta schätzt den Wert nicht.', zeilen: [] }; }
    else if (id === 'reich') { const ab = auftragsbestand(), mu = W3('ums', i) / 3; o = { formel: '<b>Auftragsreichweite</b> = offener Auftragsbestand / Umsatz je Woche (Durchschnitt der letzten drei Monate: ' + eur(mu / 4.33) + ')', kopf: ['Kunde', 'Auftragsbestand'], zeilen: ab.liste.map(([p, v]) => ({ zellen: [esc(p), eur(v)] })), summe: ab.summe, summeLabel: '= Auftragsbestand (' + nf1.format(k.wert) + ' Wochen)', quelle: 'Auftragsbestand aus der ERP-Vorlage (Musterdaten), Umsatz aus der BWA.' }; }
    else if (id === 'buch') { const gb = md().gebuchtBis || D.IST_ENDE; o = { formel: '<b>Buchungsrückstand</b> = volle Monate zwischen dem letzten abgestimmten Buchungsmonat und heute. Normal ist ein Monat (der laufende).', zeilen: [{ zellen: ['Abgestimmt bis', M[D.idx(gb)].lang] }, { zellen: ['Heute', '' + deIso(D.HEUTE) + ''] }, { zellen: ['= Rückstand', k.txt], cls: 's' }], quelle: 'Importstand der Summen- und Saldenliste. Bei Rückständen die Aussagekraft ausdrücklich einschränken.' }; link = '#/daten'; }
    const sw = SCHWELLEN[id], [g, r] = sw ? schwelle(id) : [], log = rs().schwellenLog.filter((x) => x.id === id);
    const logW = (v) => (id === 'liq13' ? (v[0] == null ? 'nicht festgelegt' : eur(v[0])) : v.join(' / ')), vs = id === 'liq13' ? mindVorschlag() : null;
    const swBox = id === 'liq13' ? '<h2 style="font-size:13px;margin:18px 0 8px">Mindestliquidität für ' + esc(md().name) + '</h2><p class="small" style="margin:0 0 8px">' + (g == null ? '<b class="wn">Nicht festgelegt.</b> Ohne Mindestliquidität prüft Delta nur, ob die freie Liquidität null erreicht.' : 'Festgelegt: <b>' + eur(g) + '</b>.') + ' Sie hängt von Größe und Zahlungsrhythmus ab: Zum Monatsende fallen Löhne, Sozialversicherung und Lohnsteuer an, Anfang des Monats Umsatzsteuer und Miete.</p>' +
        '<p class="small" style="margin:0 0 8px">Vorschlag aus der Planung: <b class="click" data-act="mindvs" title="Herkunft anzeigen">' + eur(vs.wert) + '</b> (höchster Monatswechsel der nächsten drei Monate)</p>' +
        (darfR('risiko') ? '<div class="schw"><label class="small">Mindestliquidität (' + WS() + ')<input class="eingabe zahl' + (g != null ? ' man' : '') + '" id="sw-g" value="' + (g == null ? '' : z0(g)) + '" inputmode="decimal"></label><button class="btn gh" data-act="rschw" data-id="liq13">Festlegen</button><button class="mini" data-act="rschw" data-id="liq13" data-vs="1">Vorschlag übernehmen</button>' + (g != null ? '<button class="mini" data-act="rschw" data-id="liq13" data-std="1">Festlegung aufheben</button>' : '') + '</div>' : '') +
        (log.length ? '<table class="t" style="margin-top:8px"><tbody>' + log.slice().reverse().map((x) => '<tr><td class="l small">' + x.am + ' · ' + esc(x.wer) + '</td><td class="l small">' + logW(x.alt) + ' → ' + logW(x.neu) + '</td></tr>').join('') + '</tbody></table>' : '')
      : sw ? '<h2 style="font-size:13px;margin:18px 0 8px">Schwellen für ' + esc(md().name) + '</h2><p class="small" style="margin:0 0 8px">' + sw.text(g, r) + (rs().schwellen[id] ? ' · angepasst' : ' · Orientierungswert') + '</p>' +
      (darfR('risiko') && !['erg'].includes(id) ? '<div class="schw"><label class="small">Gelb<input class="eingabe zahl" id="sw-g" value="' + g + '" inputmode="decimal"></label><label class="small">Rot<input class="eingabe zahl" id="sw-r" value="' + r + '" inputmode="decimal"></label><button class="btn gh" data-act="rschw" data-id="' + id + '">Schwellen speichern</button>' + (rs().schwellen[id] ? '<button class="mini" data-act="rschw" data-id="' + id + '" data-std="1">Orientierungswert</button>' : '') + '</div>' : '') +
      (log.length ? '<table class="t" style="margin-top:8px"><tbody>' + log.slice().reverse().map((x) => '<tr><td class="l small">' + x.am + ' · ' + esc(x.wer) + '</td><td class="l small">' + logW(x.alt) + ' → ' + logW(x.neu) + '</td></tr>').join('') + '</tbody></table>' : '') : '';
    hkDrawer(k.name, '<span class="badge ' + AMP[k.st][2] + '">' + AMP[k.st][0] + '</span> ' + k.txt + ' · ' + k.vgl, Object.assign(o, {
      nach: (o.nach || '') + swBox + '<div style="display:flex;gap:8px;margin-top:16px;flex-wrap:wrap">' + (darfR('befunde') && !['gruen', 'na', 'nicht'].includes(k.st) ? '<button class="btn" data-act="rbneu" data-k="' + id + '">Befund anlegen</button>' : '') + (link ? '<a class="btn gh" href="' + link + '">Zur Ansicht</a>' : '') + '</div>'
    }));
  }
  function fsDrawer(vid, f) {
    const fs = finanzstatus(), v = fs.varianten.find((x) => x.id === vid) || fs.basis;
    const grp = (k) => ({ zellen: [FS_GRUPPE[k], eur(fs[k] != null ? fs[k] : 0)], act: rhk({ t: 'fs', v: vid, f: k }) });
    const teileV = { basis: [['aI', 'aII'], ['pI', 'pII']], best: [['aI', 'aII'], ['pI', 'pII']], t42: [['aI', 'aII', 'aIII'], ['pI', 'pII', 'pIII']], verh: [['aI', 'aII'], ['pI', 'pII']] }[v.id];
    if (f === 'verf' || f === 'faell') {
      const z = teileV[f === 'verf' ? 0 : 1].map(grp);
      if (v.id === 'verh' && f === 'verf') z.push({ zellen: ['+ verhandelte Maßnahmen bis Woche 3', eur(v.verf - fs.aI - fs.aII)] });
      if (v.id === 'best' && f === 'faell') z.push({ zellen: ['− bestrittene Rechnungen', eur(-fs.best)] });
      return hkDrawer(f === 'verf' ? 'Verfügbare Mittel' : 'Fällige Verbindlichkeiten', v.name, { formel: f === 'verf' ? 'Kasse, freie Guthaben, freie zugesagte Linien und sicher eingehende Zahlungen' : 'Fällige und ernsthaft eingeforderte sowie bis zum Ende des Zeitraums fällig werdende Verbindlichkeiten', zeilen: z, summe: f === 'verf' ? v.verf : v.faell, quelle: 'Ansatz je Posten unter Finanzstatus. Klick auf eine Gruppe zeigt die einzelnen Posten.' });
    }
    if (f && FS_GRUPPE[f]) {
      const ps = fs.posten.filter((p) => p.seite + p.gruppe === f).sort((a, b) => b.betrag - a.betrag);
      return hkDrawer(FS_GRUPPE[f], 'Stichtag ' + deIso(D.HEUTE) + '', { kopf: ['Posten', 'Fällig', 'Ansatz', 'angesetzt'], links: [2], zeilen: ps.map((p) => ({ zellen: [esc(p.text) + '<div class="small">' + esc(p.quelle) + '</div>', dat(p.faellig), '<span class="small">' + ANSATZ[p.ansatz][0] + '</span>', eur(p.angesetzt)], cls: p.angesetzt ? '' : 'aus' })), summe: sum(ps.map((p) => p.angesetzt)), leer: 'Keine Posten.', quelle: 'Offene Posten, Obligo, Wiederholungen, Kontostände und Maßnahmen. Nicht angesetzte Posten sind grau.' });
    }
    const t42 = fs.varianten.find((x) => x.id === 't42'), e = fsEinordnung(v.quote, v.id === 'basis' && t42 ? t42.quote : null);
    hkDrawer(v.luecke > 0 ? 'Lücke im Finanzstatus' : 'Überdeckung im Finanzstatus', v.name + ' · <span class="badge ' + AMP[e.st][2] + '">' + e.titel + '</span>', {
      formel: '<b>Lücke</b> = fällige Verbindlichkeiten − verfügbare Mittel; <b>Lücke in %</b> = Lücke / fällige Verbindlichkeiten × 100',
      zeilen: [{ zellen: ['Fällige Verbindlichkeiten', eur(v.faell)], act: rhk({ t: 'fs', v: v.id, f: 'faell' }) }, { zellen: ['− verfügbare Mittel', eur(-v.verf)], act: rhk({ t: 'fs', v: v.id, f: 'verf' }) }],
      summe: v.luecke, summeLabel: (v.luecke > 0 ? '= Lücke (' + p1(v.quote) + ')' : '= Überdeckung'),
      nach: '<div class="fs-einordnung fs-' + e.st + '" style="margin-top:12px">' + e.text + '</div>', quelle: v.hinweis + '. ' + AUSSAGE
    });
  }
  function ansatzDrawer(id) {
    const p = finanzstatus().posten.find((x) => x.id === id); if (!p) return;
    const v = ansatzVerlauf(id);
    hkDrawer('Ansatz: ' + esc(p.text), eur(p.betrag) + ' · fällig ' + dat(p.faellig), { kopf: ['Zeitpunkt', 'Ansatz', 'Begründung'], links: [1, 2], zeilen: [{ zellen: ['automatisch', ANSATZ[p.auto][0], esc(p.autoGrund)] }].concat(v.map((x) => ({ zellen: [x.am + '<div class="small">' + esc(x.wer) + '</div>', ANSATZ[x.wert][0], esc(x.grund)] }))), quelle: 'Jede Änderung bleibt mit Person, Zeitpunkt und Begründung erhalten.' });
  }
  function ansatzAendernDrawer(id, wert) {
    const p = finanzstatus().posten.find((x) => x.id === id); if (!p || !darfR('finanzstatus')) return;
    drawer('Ansatz ändern', esc(p.text) + ' · ' + eur(p.betrag), '<table class="t"><tbody><tr><td class="l">Bisher</td><td class="l">' + ANSATZ[p.ansatz][0] + '</td></tr><tr><td class="l">Neu</td><td class="l"><b>' + ANSATZ[wert][0] + '</b></td></tr></tbody></table>' +
      '<label class="small" for="ans-grund" style="display:block;margin:12px 0 4px">Begründung und Nachweis (Pflicht)</label><textarea id="ans-grund" class="eingabe" rows="3" placeholder="z. B. schriftliche Stundung vom ' + Z.vText('27.11.2026 bis 31.01.2027') + '"></textarea>' +
      '<p class="small">' + (wert === 'bestritten' ? 'Bestrittene Forderungen bleiben in der Basis angesetzt. Ob die Einwendungen tragen, ist eine Rechtsfrage. Die Variante „außer Ansatz“ zeigt die Wirkung.' : wert === 'nein-faktisch' ? 'Vorsicht: „Der Lieferant wartet schon“ ist keine Stundung. Ohne belastbare Vereinbarung gehört die Forderung in den Status.' : wert === 'nein-gestundet' ? 'Nur mit belastbarer, dokumentierter Stundungsvereinbarung.' : '') + '</p>' +
      '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn" data-act="ransok" data-id="' + esc(id) + '" data-v="' + wert + '">Speichern</button><button class="btn gh" data-act="close">Abbrechen</button></div><div id="ans-msg" class="small"></div>');
  }
  function v13Drawer(f, j) {
    const v = vorschau13(), w = v.w, ms = rs().massnahmen, wl = (n) => 'KW ' + w.kw(w.wochen[n].a);
    if (f === 'heute') return hkDrawer('Freie Liquidität am ' + deIso(D.HEUTE) + '', 'Bank und Kontokorrentlinie', { zeilen: [{ zellen: ['Bankbestand ' + deIso(D.HEUTE) + '', eur(w.L.ende[iBank])], act: 'data-act="bestand" data-i="' + iBank + '"' }, { zellen: ['+ Kontokorrentlinie', eur(v.kk)] }], summe: w.L.ende[iBank] + v.kk, summeLabel: '= Freie Liquidität', quelle: 'Kontoumsätze bis ' + deIso(D.HEUTE) + ', Linien laut Bankenspiegel.' });
    if (f === 'mass') { const xs = ms.filter(inBasis); return hkDrawer('Maßnahmen in der Basis', 'erhalten und zugesagt', { kopf: ['Maßnahme', 'Woche', 'Status', 'Wirkung'], links: [2], zeilen: xs.map((x) => ({ zellen: [esc(x.titel), wl(x.woche - 1), MASS_ST[x.status][0], eur(x.betrag)], act: rhk({ t: 'mass', id: x.id }) })), summe: sum(xs.map((x) => x.betrag)), leer: 'Keine.', quelle: 'Verhandelte Maßnahmen und Ideen zählen nicht in der Basis.' }); }
    if (f === 'erste' || f === 'stress') { const arr = f === 'stress' ? v.stress.map((x) => x + v.kk) : v.frei; return hkDrawer(f === 'stress' ? 'Stress: Kunden −10 %, eine Woche später' : 'Freie Liquidität je Woche', f === 'stress' ? 'mit zugesagten Maßnahmen' : 'Basis inklusive Kontokorrentlinie', { kopf: ['Woche', 'frei'], zeilen: arr.map((x, n) => ({ zellen: [wl(n), '<b class="' + (x < 0 ? 'neg' : w.mind != null && x <= w.mind ? 'wn' : '') + '">' + eur(x) + '</b>'], act: rhk({ t: 'v13w', f: f === 'stress' ? 'stress' : 'frei', j: n }) })), quelle: 'Mindestliquidität ' + (w.mind == null ? 'nicht festgelegt' : eur(w.mind)) + '.' }); }
  }
  function v13WocheDrawer(f, j) {
    const v = vorschau13(), w = v.w, ms = rs().massnahmen, wo = w.wochen[j], wl = 'KW ' + w.kw(wo.a);
    const ein = sum(D.BLAETTER.filter((b) => b.typ === 'ein').map((b) => w.wsum(b.id, wo))), aus = sum(D.BLAETTER.filter((b) => b.typ === 'aus').map((b) => w.wsum(b.id, wo)));
    if (f === 'plan') return hkDrawer('Endbestand laut Planung', wl, { zeilen: [{ zellen: ['Anfangsbestand', eur(w.anf[j])] }, { zellen: ['+ Einzahlungen der Woche', eur(ein)] }, { zellen: ['− Auszahlungen der Woche', eur(-aus)] }], summe: w.end[j], summeLabel: '= Endbestand', nach: '<p class="small"><a href="#/wochen">13-Wochen-Prognose</a> zeigt jede Kategorie und Tag für Tag.</p>', quelle: 'Liquiditätsplanung, Hauptszenario.' });
    if (f === 'mb' || f === 'szen') { const xs = ms.filter((x) => x.woche <= j + 1 && (inBasis(x) || (f === 'szen' && x.status === 'verhandelt'))); return hkDrawer(f === 'mb' ? 'Maßnahmen bis ' + wl : 'Szenario mit verhandelten Maßnahmen', wl, { kopf: ['Maßnahme', 'Woche', 'Status', 'Wirkung'], links: [2], zeilen: (f === 'szen' ? [{ zellen: ['Endbestand laut Planung', '', '', eur(w.end[j])] }] : []).concat(xs.map((x) => ({ zellen: [esc(x.titel), 'KW ' + w.kw(w.wochen[x.woche - 1].a), MASS_ST[x.status][0], eur(x.betrag)], act: rhk({ t: 'mass', id: x.id }) }))).concat(f === 'szen' ? [{ zellen: ['+ Kontokorrentlinie', '', '', eur(v.kk)] }] : []), summe: f === 'mb' ? v.mb[j] : v.mitV[j] + v.kk, leer: 'Keine.', quelle: 'Maßnahmenliste.' }); }
    if (f === 'basis' || f === 'frei') return hkDrawer(f === 'basis' ? 'Basis' : 'Freie Liquidität', wl, { zeilen: [{ zellen: ['Endbestand laut Planung', eur(w.end[j])], act: rhk({ t: 'v13w', f: 'plan', j }) }, { zellen: ['+ Maßnahmen erhalten und zugesagt', eur(v.mb[j])], act: rhk({ t: 'v13w', f: 'mb', j }) }].concat(f === 'frei' ? [{ zellen: ['+ Kontokorrentlinie', eur(v.kk)] }] : []), summe: f === 'basis' ? v.basis[j] : v.frei[j], quelle: 'Planung und Maßnahmen.' });
    if (f === 'stress') { const kd = (n) => (n ? 0.9 * w.wsum('kunden', w.wochen[n - 1]) : 0) - w.wsum('kunden', w.wochen[n]); let kum = 0; for (let n = 0; n <= j; n++) kum += kd(n);
      return hkDrawer('Stress inklusive Linie', wl, { formel: 'Kundenzahlungen −10 % und eine Woche später; übrige Zahlungen wie geplant', zeilen: [{ zellen: ['Basis bis ' + wl, eur(v.basis[j])], act: rhk({ t: 'v13w', f: 'basis', j }) }, { zellen: ['Wirkung des Stresses (kumuliert)', eur(kum)] }, { zellen: ['+ Kontokorrentlinie', eur(v.kk)] }], summe: v.stress[j] + v.kk, quelle: 'Rundungsrest in der letzten Zeile.' }); }
  }
  function massDrawer(id) {
    const x = rs().massnahmen.find((m) => m.id === id); if (!x) return;
    hkDrawer(esc(x.titel), MASS_ST[x.status][0] + ' · ' + eur(x.betrag) + ' · Woche ' + x.woche, { kopf: ['Zeitpunkt', 'Status', 'durch'], links: [1, 2], zeilen: x.hist.map((h) => ({ zellen: [h.am, MASS_ST[h.status][0], esc(h.wer)] })), quelle: 'Verantwortlich: ' + esc(x.verantw) + '. Nachweis: ' + esc(x.nachweis || 'keiner') + '. Status zugesagt nur mit verbindlicher Zusage; „in Aussicht gestellt“ genügt nicht.' });
  }
  function piDrawer(bid, j) {
    const pi = planIst(), z = pi.zeilen.find((x) => x.id === bid);
    if (j === -2) return hkDrawer('Endbestand laut Plan vom ' + deIso(D.BANK_ENDE + '-02', true) + '', '' + M[iBank].lang + '', { zeilen: [{ zellen: ['Anfangsbestand ' + deIso(D.BANK_ENDE + '-01', true) + '', eur(pi.anfang)] }].concat(pi.zeilen.map((x) => ({ zellen: [(x.typ === 'ein' ? '+ ' : '− ') + x.name, eur((x.typ === 'ein' ? 1 : -1) * x.plan)] }))), summe: pi.planEnde, quelle: 'Liquiditätsplan auf Basis Budget ' + M[iBank].y + '.' });
    if (!z) return;
    if (j < 0) return hkDrawer(z.name + ': Plan gegen Ist', '' + M[iBank].lang + '', { kopf: ['Woche', 'Plan', 'Ist', 'Abweichung'], zeilen: z.w.map((x, n) => ({ zellen: [pi.wochen[n].l, eur(x.plan), eur(x.ist), sg(x.ist - x.plan)], act: rhk({ t: 'pi', b: bid, j: n }) })), summe: z.abw, summeLabel: 'Abweichung Monat', fmt: (v) => sg(v) + ' ' + WS(), quelle: 'Plan: Liquiditätsplan vom ' + deIso(D.BANK_ENDE + '-02', true) + '; Ist: Kontoumsätze.' });
    const wo = pi.wochen[j], tx = (data().bank[bid][M[iBank].key] || []).filter((x) => { const t = +x.iso.slice(8, 10); return t >= wo.a && t <= wo.e; });
    hkDrawer(z.name, wo.l + ' · Plan ' + eur(z.w[j].plan) + ' · Ist ' + eur(z.w[j].ist), { kopf: ['Datum', 'Umsatz', 'Betrag'], links: [1], zeilen: tx.map((x) => ({ zellen: [x.datum, esc(x.text), eur2(Math.abs(x.betrag))] })), summe: z.w[j].ist, summeLabel: 'Summe Ist', fmt: eur2, leer: 'Keine Kontoumsätze in dieser Woche.', quelle: 'Kontoumsätze (CAMT.053).' });
  }
  function stDrawer(f, j) {
    const st = stresstest(), names = Object.fromEntries([['ums', 'Umsatz −' + (rs().stress.ums || 0) + ' %']].concat(SCHOCKS));
    if (f === 'erg') return hkDrawer('Ergebniswirkung der Schocks', 'erste 12 Monate', { formel: 'Umsatz: Anteil × Rohertrag · größter Kunde: Umsatzanteil × Rohertrag + Ausfall der offenen Posten (netto) · Material: 15 % des Materialaufwands · Zinsen: 2 % auf Darlehen und Kontokorrent', zeilen: Object.entries(st.erg).map(([k, v]) => ({ zellen: [names[k], eur(v)] })), summe: st.dErg, leer: 'Kein Schock gewählt.', quelle: 'Rohertrag 12 Monate laut Prognose ' + eur(st.roh12) + ', Materialaufwand ' + eur(st.mat12) + '. Längere Zahlungsziele wirken nur auf die Liquidität.' });
    if (f === 'ekq') return hkDrawer('Eigenkapitalquote in 12 Monaten', M[st.mon[11]].lang, { zeilen: [{ zellen: ['Eigenkapital laut Plan-Bilanz', eur(data().bilanz[st.mon[11]].ek)] }, { zellen: ['+ Ergebniswirkung der Schocks', eur(st.dErg)], act: rhk({ t: 'st', f: 'erg' }) }, { zellen: ['Bilanzsumme', eur(data().bilanz[st.mon[11]].aktiva)] }, { zellen: ['= Eigenkapitalquote Stress', p1(st.ekqS)], cls: 's' }], quelle: 'Vereinfachung: Ergebniswirkung vor Steuern, Bilanzsumme unverändert.' });
    return hkDrawer(f === 'reich' ? 'Wie lange reicht das Geld?' : 'Tiefster Stand inklusive Linie', '24 Monate', { kopf: ['Monat', 'Basis inkl. Linie', 'Stress inkl. Linie'], zeilen: st.mon.map((i, n) => ({ zellen: [M[i].lang, eur(st.basis[n] + st.kk), '<b class="' + (st.stress[n] + st.kk < 0 ? 'neg' : '') + '">' + eur(st.stress[n] + st.kk) + '</b>'], act: rhk({ t: 'stm', f: 'stress', j: n }) })), quelle: 'Erster Monat, in dem Bestand plus Kontokorrentlinie unter null fällt.' });
  }
  function stMonatDrawer(f, j) {
    const st = stresstest(), i = st.mon[j], names = Object.fromEntries([['ums', 'Umsatz −' + (rs().stress.ums || 0) + ' %']].concat(SCHOCKS));
    if (f === 'basis') return bestandDrawer(i);
    if (f === 'delta') return hkDrawer('Wirkung der Schocks', M[i].lang, { zeilen: Object.entries(st.eff).map(([k, a]) => ({ zellen: [names[k], eur(a[j])] })), summe: st.delta[j], leer: 'Kein Schock gewählt.', quelle: 'Kundenzahlungen ' + eur(data().liq.haupt.werte.kunden[i]) + ', Lieferantenzahlungen ' + eur(data().liq.haupt.werte.lieferanten[i]) + ' im Monat laut Planung.' });
    const kum = sum(st.delta.slice(0, j + 1));
    hkDrawer(f === 'frei' ? 'Freie Liquidität im Stress' : 'Liquidität im Stress', M[i].lang, { zeilen: [{ zellen: ['Liquidität Basis', eur(st.basis[j])], act: rhk({ t: 'stm', f: 'basis', j }) }, { zellen: ['Wirkung der Schocks bis ' + M[i].kurz + ' (kumuliert)', eur(kum)] }].concat(f === 'frei' ? [{ zellen: ['+ Kontokorrentlinie', eur(st.kk)] }] : []), summe: f === 'frei' ? st.stress[j] + st.kk : st.stress[j], quelle: 'Monatswerte der Schocks: Klick auf „Wirkung der Schocks“ in der Tabelle.' });
  }
  function invDrawer(f) {
    const rr = rs().risiken.filter((r) => r.status !== 'geschlossen'), d = data(), b = d.bilanz[iIst];
    if (f === 'ew') return hkDrawer('Summe der Erwartungswerte', 'aktive Risiken', { kopf: ['Risiko', 'Schaden', 'Faktor', 'Erwartungswert'], zeilen: rr.slice().sort((a, c) => erwartung(c) - erwartung(a)).map((r) => ({ zellen: [r.nr + ' ' + esc(r.titel), eur(aktBew(r).s), nf1.format(W_KL[aktBew(r).w][2] * 100) + ' %', eur(erwartung(r))], act: rhk({ t: 'risk', nr: r.nr }) })), summe: sum(rr.map(erwartung)), quelle: 'Letzte Bewertung je Risiko.' });
    const frei = d.liq.haupt.ende[iBank] + md().kkLinie;
    hkDrawer('Risikotragfähigkeit', 'Erwartungswerte gegen Deckungsmasse', { zeilen: [{ zellen: ['Eigenkapital ' + M[iIst].kurz + ' (nicht negativ)', eur(Math.max(0, b.ek))], act: attr({ act: 'bil', k: 'ek', i: iIst }) }, { zellen: ['+ freie Liquidität inkl. Linie ' + deIso(D.HEUTE, true) + ' (nicht negativ)', eur(Math.max(0, frei))] }], summe: Math.max(0, b.ek) + Math.max(0, frei), summeLabel: '= Deckungsmasse', quelle: 'Vereinfachte Sicht: Summe der Erwartungswerte ' + eur(sum(rr.map(erwartung))) + '. Eine Häufung großer Einzelrisiken zeigt die Matrix.' });
  }
  function riskDrawer(nr) {
    const r = rs().risiken.find((x) => x.nr === nr); if (!r) return;
    const darf = darfR('risikoinventar'), bw = aktBew(r);
    hkDrawer(r.nr + ' · ' + esc(r.titel), esc(r.kat) + ' · ' + esc(r.verantw) + ' · Prüftermin ' + dat(r.pruefung), {
      formel: '<b>Erwartungswert</b> = Schaden × Faktor der Wahrscheinlichkeit = ' + eur(bw.s) + ' × ' + nf1.format(W_KL[bw.w][2] * 100) + ' % = <b>' + eur(erwartung(r)) + '</b>',
      kopf: ['Bewertung', 'Wahrscheinlichkeit', 'Schaden', 'durch'], links: [1, 3], zeilen: r.bew.slice().reverse().map((x) => ({ zellen: [x.q.replace('-', ' ') + (x.am ? '<div class="small">' + x.am + '</div>' : ''), W_KL[x.w][0], eur(x.s), esc(x.wer) + (x.kommentar ? '<div class="small">' + esc(x.kommentar) + '</div>' : '')] })),
      nach: '<p class="small" style="margin-top:8px"><b>Gegenmaßnahme:</b> ' + esc(r.massnahme) + '</p>' + (darf ? '<h2 style="font-size:13px;margin:18px 0 8px">Neue Bewertung ' + QUARTAL_AKT.replace('-', ' ') + '</h2><div class="schw"><label class="small">Wahrscheinlichkeit<select class="sel eingabe" id="rb-w">' + [1, 2, 3, 4, 5].map((w) => '<option value="' + w + '"' + (w === bw.w ? ' selected' : '') + '>' + W_KL[w][0] + '</option>').join('') + '</select></label><label class="small">Schaden in ' + WS() + '<input class="eingabe zahl" id="rb-s" value="' + nf0.format(bw.s) + '"></label></div><label class="small" style="display:block;margin:8px 0 4px">Kommentar</label><input class="eingabe" id="rb-k" style="width:100%"><div style="margin-top:8px"><button class="btn" data-act="rbew" data-nr="' + r.nr + '">Bewertung speichern</button></div>' : ''),
      quelle: 'Bewertungen bleiben mit Datum und Person erhalten.'
    });
  }
  function finDrawer(id) {
    const r = RD(), d = data(), b = d.bilanz[iIst], inA = Math.max(0, -d.liq.haupt.ende[iBank]), kks = r.finanzierungen.filter((f) => f.art === 'kk'), linien = sum(kks.map((f) => f.linie)) || 1;
    const val = (f) => (f.art === 'kk' ? inA * f.linie / linien : f.art === 'darlehen' ? b.bankv * f.anteil : f.betrag);
    if (!id) return hkDrawer('Bank- und Gesellschafterfinanzierung', 'in Anspruch', { zeilen: r.finanzierungen.map((f) => ({ zellen: [esc(f.bank) + ' · ' + esc(f.bez), eur(val(f))], act: rhk({ t: 'fin', id: f.id }) })), summe: sum(r.finanzierungen.map(val)), quelle: 'Bankenspiegel.' });
    const f = r.finanzierungen.find((x) => x.id === id); if (!f) return;
    if (f.art === 'kk') return hkDrawer(esc(f.bez) + ' ' + esc(f.bank), 'in Anspruch zum ' + deIso(D.HEUTE) + '', { formel: 'Kontokorrent in Anspruch gesamt × Anteil dieser Linie an allen Linien', zeilen: [{ zellen: ['Bankbestand ' + deIso(D.HEUTE) + '', eur(d.liq.haupt.ende[iBank])], act: 'data-act="bestand" data-i="' + iBank + '"' }, { zellen: ['Kontokorrent in Anspruch gesamt', eur(inA)] }, { zellen: ['× Anteil der Linie', p1(f.linie / linien * 100)] }], summe: val(f), quelle: 'Kontoumsätze, Kreditvertrag.' });
    if (f.art === 'darlehen') return hkDrawer(esc(f.bez), 'Restschuld ' + M[iIst].kurz, { zeilen: [{ zellen: ['Verbindlichkeiten gegenüber Kreditinstituten', eur(b.bankv)], act: attr({ act: 'bil', k: 'bankv', i: iIst }) }, { zellen: ['× Anteil dieses Darlehens', p1(f.anteil * 100)] }], summe: val(f), quelle: 'Bilanz aus der SuSa, Aufteilung laut Darlehensverträgen.' });
    hkDrawer(esc(f.bez), esc(f.bank), { zeilen: [{ zellen: ['Darlehensbetrag laut Vertrag', eur(f.betrag)] }], summe: f.betrag, quelle: esc(f.sich) + '. Ohne qualifizierten Rangrücktritt zählt das Darlehen in einem Überschuldungsstatus mit.' });
  }
  function covDrawer(id, j) {
    const c = covenants().find((x) => x.id === id); if (!c) return;
    const v = covenantWert(c, j), fmt = (x) => (v.e === ' %' ? p1(x) : nf2.format(x) + ' x');
    hkDrawer(v.name + ' · ' + esc(c.bank), M[j].lang + ' · ' + v.art + ' · Grenze ' + (c.richtung === 'min' ? 'mind. ' : 'höchstens ') + fmt(c.grenze), {
      formel: '<b>' + v.name + '</b> = ' + v.formel, zeilen: v.teile.map(([n, x]) => ({ zellen: [n, eur(x)], act: /Eigenkapital$/.test(n) ? attr({ act: 'bil', k: 'ek', i: j }) : /Bilanzsumme/.test(n) ? attr({ act: 'bil', k: 'aktiva', i: j }) : '' })).concat([{ zellen: ['= ' + v.name, '<b class="' + (c.verl(v.wert) ? 'neg' : '') + '">' + fmt(v.wert) + '</b>'], cls: 's' }]),
      quelle: esc(c.quelle) + ' · Prüfung ' + c.takt + '. ' + (j > iIst ? 'Vorschau aus Plan-Bilanz und Liquiditätsplanung.' : 'Ist aus der SuSa bzw. den Kontoumsätzen.')
    });
  }
  function hockeyDrawer() {
    const h = hockey();
    hkDrawer('EBITDA je Quartal', 'Ist und Plan', { kopf: ['Quartal', 'EBITDA', 'Gesamtleistung', 'Marge'], zeilen: h.ist.map((x) => ({ zellen: [x.l + ' Ist', eur(x.e), eur(x.g), p1(x.e / x.g * 100)] })).concat(h.plan.map((x) => ({ zellen: [x.l + ' Plan', eur(x.e), eur(x.g), p1(x.e / x.g * 100)], cls: 'fc' }))), quelle: 'Ist aus der BWA, Plan aus „' + esc(gTitel(BUDJAHR)) + '“ bzw. Planung ' + (BUDJAHR + 1) + '. Plausibilitätscheck: Was dreht die Kurve, und ist es belegt?' });
  }
  function rhkDrawer(ds) {
    const t = ds.t;
    if (t === 'kz') return kzDrawer(ds.id);
    if (t === 'fs') return fsDrawer(ds.v, ds.f);
    if (t === 'ans') return ansatzDrawer(ds.id);
    if (t === 'v13') return v13Drawer(ds.f);
    if (t === 'v13w') return v13WocheDrawer(ds.f, +ds.j);
    if (t === 'mass') return massDrawer(ds.id);
    if (t === 'pi') return piDrawer(ds.b, +ds.j);
    if (t === 'st') return stDrawer(ds.f);
    if (t === 'stm') return stMonatDrawer(ds.f, +ds.j);
    if (t === 'inv') return invDrawer(ds.f);
    if (t === 'risk') return riskDrawer(ds.nr);
    if (t === 'matrix') { const rr = rs().risiken.filter((r) => r.status !== 'geschlossen' && aktBew(r).w === +ds.w && sKlasse(aktBew(r).s) === +ds.s); return hkDrawer('Risiken im Feld', W_KL[+ds.w][0] + ' · Schadensklasse ' + ds.s, { kopf: ['Risiko', 'Schaden', 'Erwartungswert'], zeilen: rr.map((r) => ({ zellen: [r.nr + ' ' + esc(r.titel), eur(aktBew(r).s), eur(erwartung(r))], act: rhk({ t: 'risk', nr: r.nr }) })), summe: sum(rr.map(erwartung)) }); }
    if (t === 'fin') return finDrawer(ds.id);
    if (t === 'cov') return covDrawer(ds.id, +ds.j);
    if (t === 'hockey') return hockeyDrawer();
    if (t === 'top5') { const tk = topKunden(); return hkDrawer('Top 5 Kunden', 'Umsatz Januar bis ' + M[iIst].lang, { kopf: ['Kunde', 'Anteil', 'Umsatz'], zeilen: tk.liste.slice(0, 5).map((x) => ({ zellen: [esc(x.p), p1(x.a), eur(x.v)], act: 'data-act="partner" data-p="' + esc(x.p) + '"' })), summe: sum(tk.liste.slice(0, 5).map((x) => x.v)), quelle: 'Einzelbuchungen der Erlöskonten.' }); }
  }

  // ---------- Befund-Akte ----------
  const heutePlus = (tage) => isoTag(D.HEUTE, tage);
  function befundNeuDrawer(kid) {
    if (!darfR('befunde')) return;
    const fw = fruehwarnung(), k = kid ? fw.kz.find((x) => x.id === kid) : null, nr = 'B-' + D.HEUTE.slice(0, 4) + '-' + String(1 + Math.max(14, ...Object.values(RS).flatMap((x) => x.befunde || []).map((b) => +b.nr.slice(7) || 0))).padStart(2, '0');
    const stufe = k ? (k.st === 'rot' ? 3 : 2) : fw.auto || 1;
    drawer('Neuer Befund', esc(md().name) + ' · ' + nr, '<div class="bform" style="grid-template-columns:1fr 1fr">' +
      '<label class="small" style="grid-column:1/-1">Titel<input class="eingabe" id="bf-titel" value="' + esc(k ? k.name : '') + '"></label>' +
      '<label class="small" style="grid-column:1/-1">Befund mit Zahlen<textarea class="eingabe" id="bf-text" rows="4">' + esc(k ? k.name + ': ' + k.txt.replace(/<[^>]+>/g, '') + ' (' + k.vgl.replace(/<[^>]+>/g, '') + '). Regel: ' + k.regel + '.' : '') + '</textarea></label>' +
      '<label class="small">Datenstand<input class="eingabe" id="bf-stand" value="' + esc(STAND_TXT()) + '"></label><label class="small">Quelle<input class="eingabe" id="bf-quelle" value="' + esc(k ? 'Frühwarnung: ' + k.name : '') + '"></label>' +
      '<label class="small">Stufe<select class="sel eingabe" id="bf-stufe">' + [1, 2, 3, 4].map((n) => '<option value="' + n + '"' + (n === stufe ? ' selected' : '') + '>' + n + ' · ' + STUFEN[n][0] + '</option>').join('') + '</select></label>' +
      '<label class="small">Wiedervorlage<input type="date" class="eingabe" id="bf-wv" value="' + heutePlus(stufe >= 3 ? 3 : 14) + '"></label>' +
      '<label class="small">Verantwortlich<input class="eingabe" id="bf-verantw" value="' + esc(ich().name) + '"></label></div>' +
      '<p class="small" style="margin:10px 0">Stufe 1 bis 4 legt die Mandatsverantwortung fest. Die Software schlägt höchstens „Prüfanlass“ vor. Einträge lassen sich später nur ergänzen.</p><button class="btn" data-act="rbspeichern" data-nr="' + nr + '">Befund anlegen</button><div id="bf-msg" class="small"></div>');
  }
  function hinweisEntwurf(b) {
    const fs = finanzstatus(), fw = fruehwarnung(), r = RD(), sig = fw.kz.filter((k) => k.st === 'rot' && k.id !== 'liq13').map((k) => k.name + ': ' + k.txt.replace(/<[^>]+>/g, ''));
    return 'Betreff: Hinweis auf einen möglichen Insolvenzgrund – bitte sofort prüfen lassen\n\nGuten Tag ' + (r.gf || '') + ',\n\nwie besprochen fassen wir unseren Befund zusammen (Stand der Zahlen: ' + STAND_TXT() + '):\n\n' +
      '• Bis zum ' + deIso(T21) + ' sind Zahlungen von rund ' + eur(fs.basis.faell) + ' fällig oder werden fällig. Dem stehen verfügbare Mittel von rund ' + eur(fs.basis.verf) + ' gegenüber. ' + (fs.basis.luecke > 0 ? 'Es fehlen rund ' + eur(fs.basis.luecke) + ' (' + p1(fs.basis.quote) + ' der fälligen Beträge).' : 'Nach den angesetzten Posten besteht keine Lücke.') + '\n' +
      sig.map((x) => '• ' + x + '\n').join('') +
      '\nDiese Zahlen können bedeuten, dass ein Insolvenzgrund besteht, vor allem Zahlungsunfähigkeit nach § 17 InsO. Wir haben das nicht geprüft und stellen es nicht fest; eine solche Prüfung gehört nicht zu unserem Auftrag.\n\n' +
      'Die Klärung ist Ihre persönliche Pflicht als Geschäftsführung, und die gesetzlichen Fristen sind kurz (§ 15a InsO). Ab Eintritt eines Insolvenzgrundes gelten Zahlungsverbote; Verstöße können zu Ihrer persönlichen Haftung führen (§ 15b InsO).\n\n' +
      'Unsere Empfehlung: Beauftragen Sie heute noch einen Rechtsanwalt mit Schwerpunkt Insolvenz- und Restrukturierungsrecht. Wenn Sie uns von der Verschwiegenheit entbinden, geben wir ihm die Zahlen direkt weiter.\n\nBitte melden Sie sich bis zum ' + dat(b.wv || heutePlus(2)) + ' bei uns.\n\nViele Grüße\n' + ich().name;
  }
  function befundDrawer(nr, entwurf) {
    const b = rs().befunde.find((x) => x.nr === nr); if (!b) return;
    const darf = darfR('befunde') && b.status === 'offen', st = befundStufe(b);
    const arten = ['rueckfrage', 'gespraech', 'reaktion'].concat(flag('frei') ? ['hinweis'] : [], ['eingestuft', 'wiedervorlage', 'abschluss']);
    drawer(b.nr + ' · ' + esc(b.titel), stufeChip(st) + ' · ' + esc(b.verantw) + ' · Wiedervorlage ' + (b.wv ? dat(b.wv) : '–') + ' · <span class="badge ' + (b.status === 'offen' ? 'gb' : 'gr') + '">' + b.status + '</span>',
      '<ol class="akte">' + b.eintraege.map((e) => '<li class="akte-' + e.art + '"><div class="akte-kopf"><b>' + BEF_ART[e.art] + (e.stufe ? ' · ' + stufeChip(e.stufe) : '') + '</b><span class="small">' + e.am + ' · ' + esc(e.von) + '</span></div><div>' + esc(e.text) + '</div>' + (e.stand || e.quelle || e.adressat || e.pruefung ? '<div class="small">' + [e.stand ? 'Datenstand: ' + esc(e.stand) : '', e.quelle ? 'Quelle: ' + esc(e.quelle) : '', e.adressat ? 'An: ' + esc(e.adressat) : '', e.pruefung ? 'Geprüft durch: ' + esc(e.pruefung) : ''].filter(Boolean).join(' · ') + '</div>' : '') + '</li>').join('') + '</ol>' +
      (darf ? '<h2 style="font-size:13px;margin:18px 0 8px">Eintrag ergänzen</h2><div class="bform" style="grid-template-columns:1fr 1fr"><label class="small">Art<select class="sel eingabe" id="be-art">' + arten.map((a) => '<option value="' + a + '">' + BEF_ART[a] + '</option>').join('') + '</select></label>' +
        '<label class="small">Stufe (bei Einstufung)<select class="sel eingabe" id="be-stufe">' + [1, 2, 3, 4, 5].map((n) => '<option value="' + n + '"' + (n === (st || 1) ? ' selected' : '') + '>' + n + ' · ' + STUFEN[n][0] + '</option>').join('') + '</select></label>' +
        '<label class="small" style="grid-column:1/-1">Text (Reaktion möglichst wörtlich)<textarea class="eingabe" id="be-text" rows="3"></textarea></label>' +
        '<label class="small">Quelle oder Nachweis<input class="eingabe" id="be-quelle" placeholder="z. B. E-Mail mit Lesebestätigung"></label><label class="small">Wiedervorlage<input type="date" class="eingabe" id="be-wv" value="' + (b.wv || '') + '"></label>' +
        '<label class="small" style="grid-column:1/-1">Geprüft durch (nur Stufe 5: Rechtsanwalt oder Sachverständige)<input class="eingabe" id="be-pruef"></label></div>' +
        '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap"><button class="btn" data-act="rbein" data-nr="' + b.nr + '">Eintrag speichern</button>' + (st >= 3 && flag('frei') ? '<button class="btn gh" data-act="rbentwurf" data-nr="' + b.nr + '">Entwurf für den schriftlichen Hinweis</button>' : '') + '</div><div id="be-msg" class="small"></div>' : '') +
      (entwurf ? '<h2 style="font-size:13px;margin:18px 0 8px">Entwurf für den schriftlichen Hinweis</h2><textarea class="eingabe entwurf" rows="18" readonly>' + esc(hinweisEntwurf(b)) + '</textarea><p class="small">Entwurf aus den aktuellen Zahlen. Vor dem Versand an den Einzelfall anpassen; die Kanzleivorlage einmalig mit einem Rechtsanwalt abstimmen. Kein Rechtsrat. Versand in Textform an alle Geschäftsführer, Zugang nachweisen, danach als Eintrag „Hinweis erteilt“ festhalten.</p>' : '') +
      '<p class="small" style="margin-top:14px">Einträge sind unveränderlich. Der Vermerk ist das wichtigste Beweismittel: zeitnah, konkret, mit Zahlen, Datenstand und Reaktion.</p>');
  }

  // ---------- Aktionen ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act, ds = el.dataset;
    if (a === 'rhk') { e.preventDefault(); return hkZeigen(() => rhkDrawer(ds), !!el.closest('#drawer')); }
    if (a === 'rmand') { S.mandant = ds.v; location.hash = '#/' + (ds.z || 'risiko'); render(); return; }
    if (a === 'rstress') { if (!darfR('vorschau')) return; rs().stress.ums = +ds.v; rsSpeichern(); render(); return; }
    if (a === 'rbneu') return befundNeuDrawer(ds.k);
    if (a === 'rbzeig') return befundDrawer(ds.nr);
    if (a === 'rbentwurf') return befundDrawer(ds.nr, true);
    if (a === 'rbspeichern') {
      const g = (i) => (document.getElementById(i) || {}).value || '';
      if (!g('bf-titel').trim() || !g('bf-text').trim()) { document.getElementById('bf-msg').innerHTML = '<span class="neg">Bitte Titel und Befund angeben.</span>'; return; }
      const z = jetzt(), b = { nr: ds.nr, titel: g('bf-titel').trim(), status: 'offen', verantw: g('bf-verantw').trim() || ich().name, wv: g('bf-wv'), eintraege: [
        { art: 'erfasst', am: z, von: ich().name, text: g('bf-text').trim(), stand: g('bf-stand'), quelle: g('bf-quelle') },
        { art: 'eingestuft', am: z, von: ich().name, stufe: +g('bf-stufe'), text: STUFEN[+g('bf-stufe')][0] + ': ' + STUFEN[+g('bf-stufe')][1] + '.' }].concat(g('bf-wv') ? [{ art: 'wiedervorlage', am: z, von: ich().name, text: 'Wiedervorlage ' + dat(g('bf-wv')) + '.' }] : []) };
      rs().befunde.push(b); rsSpeichern(); protokoll('Befund ' + b.nr + ' angelegt: ' + b.titel + ' (Stufe ' + g('bf-stufe') + ')'); render(); befundDrawer(b.nr); return;
    }
    if (a === 'rbein') {
      const b = rs().befunde.find((x) => x.nr === ds.nr); if (!b || !darfR('befunde')) return;
      const g = (i) => (document.getElementById(i) || {}).value || '', art = g('be-art'), stufe = +g('be-stufe'), msg = document.getElementById('be-msg');
      if (art === 'hinweis' && !flag('frei')) return;
      if (art === 'eingestuft' && stufe === 5 && !g('be-pruef').trim()) { msg.innerHTML = '<span class="neg">Stufe 5 (Feststellung) nur mit Angabe, wer geprüft hat.</span>'; return; }
      if (!g('be-text').trim() && art !== 'wiedervorlage') { msg.innerHTML = '<span class="neg">Bitte einen Text angeben.</span>'; return; }
      const en = { art, am: jetzt(), von: ich().name, text: g('be-text').trim() || 'Wiedervorlage ' + dat(g('be-wv')) + '.', quelle: g('be-quelle') };
      if (art === 'eingestuft') { en.stufe = stufe; if (stufe === 5) en.pruefung = g('be-pruef').trim(); }
      if (art === 'hinweis') en.adressat = 'Geschäftsführung (alle Mitglieder)';
      if (g('be-wv')) b.wv = g('be-wv');
      if (art === 'abschluss') b.status = 'erledigt';
      b.eintraege.push(en); rsSpeichern(); protokoll('Befund ' + b.nr + ': ' + BEF_ART[art] + (en.stufe ? ' (Stufe ' + en.stufe + ')' : '')); render(); befundDrawer(b.nr); return;
    }
    if (a === 'rschw') {
      if (!darfR('risiko')) return;
      const id = ds.id, alt = schwelle(id).slice();
      if (ds.std) delete rs().schwellen[id];
      else if (ds.vs && id === 'liq13') rs().schwellen[id] = [mindVorschlag().wert, 0];
      else { const gw = zahlAus(document.getElementById('sw-g').value), rw = id === 'liq13' ? 0 : zahlAus(document.getElementById('sw-r').value); if (gw == null || rw == null || (id === 'liq13' && gw < 0)) return; rs().schwellen[id] = [gw, rw]; }
      rs().schwellenLog.push({ id, am: jetzt(), wer: ich().name, alt, neu: schwelle(id).slice() }); rsSpeichern();
      const pw = (v) => (id === 'liq13' ? (v[0] == null ? 'nicht festgelegt' : eur(v[0])) : v.join('/'));
      protokoll('Frühwarnung ' + md().name + ': ' + (id === 'liq13' ? 'Mindestliquidität ' : 'Schwellen ' + SCHWELLEN[id].name + ' ') + pw(alt) + ' → ' + pw(schwelle(id))); render(); hkZeigen(() => kzDrawer(id)); return;
    }
    if (a === 'ransok') {
      const grund = (document.getElementById('ans-grund').value || '').trim(); if (!grund) { document.getElementById('ans-msg').innerHTML = '<span class="neg">Bitte eine Begründung angeben.</span>'; return; }
      const v = (rs().ansatz[ds.id] = rs().ansatz[ds.id] || []); v.push({ wert: ds.v, grund, wer: ich().name, am: jetzt() }); rsSpeichern();
      protokoll('Finanzstatus ' + md().name + ': Ansatz ' + ds.id + ' → ' + ANSATZ[ds.v][0]); closeDrawer(); render(); return;
    }
    if (a === 'rbew') {
      const r = rs().risiken.find((x) => x.nr === ds.nr); if (!r || !darfR('risikoinventar')) return;
      const s = zahlAus(document.getElementById('rb-s').value); if (s == null) return;
      r.bew.push({ q: QUARTAL_AKT, w: +document.getElementById('rb-w').value, s, wer: ich().name, am: jetzt(), kommentar: document.getElementById('rb-k').value.trim() || undefined }); rsSpeichern();
      protokoll('Risiko ' + r.nr + ' neu bewertet'); render(); hkZeigen(() => riskDrawer(r.nr)); return;
    }
    if (a === 'rineu') {
      if (!darfR('risikoinventar')) return;
      const g = (i) => (document.getElementById(i) || {}).value || '', s = zahlAus(g('ri-s'));
      if (!g('ri-titel').trim() || s == null) { alertHint('Bitte Risiko und Schaden angeben.'); return; }
      const nr = 'R-' + String(rs().risiken.length + 1).padStart(2, '0');
      rs().risiken.push({ nr, kat: g('ri-kat'), titel: g('ri-titel').trim(), verantw: g('ri-verantw').trim(), massnahme: g('ri-mass').trim() || 'noch offen', ind: '', status: 'aktiv', pruefung: heutePlus(90), bew: [{ q: QUARTAL_AKT, w: +g('ri-w'), s, wer: ich().name, am: jetzt() }] });
      rsSpeichern(); protokoll('Risiko ' + nr + ' aufgenommen: ' + g('ri-titel').trim()); render(); return;
    }
    if (a === 'rmneu') {
      if (!darfR('vorschau')) return;
      const g = (i) => (document.getElementById(i) || {}).value || '', b = zahlAus(g('rm-betrag'));
      if (!g('rm-titel').trim() || !b) { alertHint('Bitte Maßnahme und Wirkung angeben.'); return; }
      const x = { id: 'M' + (rs().massnahmen.length + 1), titel: g('rm-titel').trim(), betrag: b, woche: +g('rm-woche'), status: g('rm-status'), art: g('rm-art'), verantw: g('rm-verantw').trim(), nachweis: g('rm-nachweis').trim(), hist: [{ status: g('rm-status'), wer: ich().name, am: jetzt() }] };
      rs().massnahmen.push(x); rsSpeichern(); protokoll('Maßnahme erfasst: ' + x.titel + ', ' + eur(b) + ' (' + MASS_ST[x.status][0] + ')'); render(); return;
    }
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.rans) { const v = el.value; render(); return ansatzAendernDrawer(el.dataset.rans, v); }
    if (el.dataset.rmst) { const x = rs().massnahmen.find((m) => m.id === el.dataset.rmst); if (!x || !darfR('vorschau')) return; x.status = el.value; x.hist.push({ status: el.value, wer: ich().name, am: jetzt() }); rsSpeichern(); protokoll('Maßnahme ' + x.titel + ' → ' + MASS_ST[el.value][0]); render(); return; }
    if (el.dataset.rst) { if (!darfR('vorschau')) return; rs().stress[el.dataset.rst] = el.checked; rsSpeichern(); render(); }
  });
  // ---------- Auswertungspaket: Bericht als PDF (Druckansicht) und Excel ----------
  const RB_TEILE = [['fw', 'Frühwarnung'], ['fs', 'Finanzstatus (drei Wochen)'], ['v13', '13 Wochen und Maßnahmen'], ['m24', '24 Monate und Stresstest'], ['cov', 'Banken und Covenants'], ['inv', 'Risikoinventar'], ['bef', 'Befunde und Hinweise']];
  const RB_EMPF = {
    gf: { name: 'Geschäftsführung', teile: ['fw', 'fs', 'v13', 'm24', 'cov', 'inv', 'bef'], verwendung: 'zur Steuerung durch die Geschäftsführung (§ 1 StaRUG). Weitergabe an Dritte nur mit Angabe dieser Grenzen.' },
    bank: { name: 'Bank', teile: ['fw', 'v13', 'm24', 'cov'], erlaubt: ['fw', 'fs', 'v13', 'm24', 'cov', 'inv'], verwendung: 'zur Information der finanzierenden Bank mit Zustimmung der Geschäftsführung. Planwerte sind Annahmen der Geschäftsführung, nicht geprüft.' },
    intern: { name: 'intern (Mandatsverantwortung)', teile: ['fw', 'fs', 'v13', 'm24', 'cov', 'inv', 'bef'], verwendung: 'für die Handakte der Mandatsverantwortung. Nicht zur Weitergabe.' }
  };
  const rbErlaubt = (empf) => RB_EMPF[empf].erlaubt || RB_TEILE.map((t) => t[0]);
  function rbAuswahl() {
    const e = S.rbEmpf || 'gf';
    if (!S.rbTeile || S.rbTeile._e !== e) S.rbTeile = Object.assign({ _e: e }, Object.fromEntries(RB_TEILE.map(([k]) => [k, RB_EMPF[e].teile.includes(k)])));
    return { empf: e, teile: RB_TEILE.map(([k]) => k).filter((k) => S.rbTeile[k] && rbErlaubt(e).includes(k)) };
  }
  function rbZusammenfassung(empf) {
    const fw = fruehwarnung(), rot = fw.kz.filter((k) => k.st === 'rot'), gelb = fw.kz.filter((k) => k.st === 'gelb');
    const t = [];
    if (empf !== 'bank') t.push('Segment ' + SEGMENT[fw.seg][0] + (fw.stufeB ? ', Bewertung durch die Mandatsverantwortung: Stufe ' + fw.stufeB + ' (' + STUFEN[fw.stufeB][0] + ')' : '') + '.');
    t.push(rot.length ? 'Rote Signale: ' + rot.map((k) => k.name + ' ' + k.txt.replace(/<[^>]+>/g, '')).join('; ') + '.' : 'Keine roten Signale.');
    if (gelb.length) t.push('Gelbe Signale: ' + gelb.map((k) => k.name).join(', ') + '.');
    if (md().buchungen && empf !== 'bank') t.push('Finanzstatus ' + deIso(D.HEUTE) + ': ' + (fw.fs.basis.luecke > 0 ? 'Lücke ' + eur(fw.fs.basis.luecke) + ' (' + p1(fw.fs.basis.quote) + ') bis ' + deIso(T21) + ', ' + fw.ein.titel + '.' : 'keine Lücke nach den angesetzten Posten.'));
    const v = fw.v13; t.push('Freie Liquidität in 13 Wochen: tiefster Stand ' + eur(v.min) + (v.erste >= 0 ? ', unter null ab KW ' + v.w.kw(v.w.wochen[v.erste].a) : '') + '.');
    return t.join(' ');
  }
  // Tabellenbausteine: dieselben Zeilen für die Druckansicht und für Excel
  function rbDaten(empf, teile) {
    const fw = fruehwarnung(), B = [];
    const blatt = (name, titel, kopf, zeilen, hinweis, html) => B.push({ name, titel, kopf, zeilen, hinweis, html });
    if (teile.includes('fw')) {
      blatt('Frühwarnung', 'Frühwarnung', ['Bereich', 'Kennzahl', 'Wert', 'Vergleich', 'Schwelle', 'Ampel'], fw.kz.map((k) => [k.ebene === 'fin' ? 'durchfinanziert' : k.ebene === 'wett' ? 'wettbewerbsfähig' : 'Datenqualität', k.name, k.txt.replace(/<[^>]+>/g, ''), k.vgl.replace(/<[^>]+>/g, ''), k.regel, AMP[k.st][0]]),
        'Ampel = Prüfanlass, keine Feststellung. Gelb: Rückfrage, Rot: Hinweisanlass prüfen. Schwellen sind Orientierungswerte.' + (empf !== 'bank' ? ' Segment: ' + SEGMENT[fw.seg][0] + ' (' + fw.gruende.join('; ') + ').' : ''));
    }
    if (teile.includes('fs') && md().buchungen) {
      const fs = fw.fs;
      blatt('Finanzstatus', 'Finanzstatus zum ' + deIso(D.HEUTE) + ' (bis ' + deIso(T21) + ')', ['Variante', 'Verfügbar', 'Fällig', 'Lücke', 'Lücke in %', 'Einordnung'], fs.varianten.map((v) => [v.name, v.verf, v.faell, v.luecke, v.luecke > 0 ? Math.round(v.quote * 10) / 10 : '–', v.id === 'basis' ? fw.ein.titel : fsEinordnung(v.quote).titel]),
        fw.ein.text + ' Fälligkeit, Stundung und Bestreiten sind Rechtsfragen; der Ansatz je Posten ist dokumentiert.');
      if (empf !== 'bank') blatt('Finanzstatus Posten', 'Finanzstatus: Posten', ['Gruppe', 'Posten', 'Fällig', 'Betrag', 'Ansatz', 'angesetzt'], fs.posten.filter((p) => p.gruppe !== 'III').sort((a, b) => (a.seite + a.gruppe).localeCompare(b.seite + b.gruppe) || b.betrag - a.betrag).map((p) => [FS_GRUPPE[p.seite + p.gruppe].split(' · ')[0], p.text + (p.partner && p.typ !== 'kk' ? ' (' + p.partner + ')' : ''), dat(p.faellig), p.betrag, ANSATZ[p.ansatz][0], p.angesetzt]), 'Nach Tag 21 fällige Posten stehen in der Variante „bis Tag 42“.');
    }
    if (teile.includes('v13')) {
      const v = fw.v13, w = v.w, l = w.wochen.map((x) => 'KW ' + w.kw(x.a));
      blatt('13 Wochen', '13 Wochen: freie Liquidität inklusive Kontokorrentlinie', ['Woche', 'Planung', 'Maßnahmen (Basis)', 'Basis frei', 'mit verhandelten', 'Stress frei'], l.map((x, j) => [x].concat([w.end[j], v.mb[j], v.frei[j], v.mitV[j] + v.kk, v.stress[j] + v.kk].map(Math.round))),
        'Basis: Planung plus erhaltene und zugesagte Maßnahmen. Stress: Kundenzahlungen −10 % und eine Woche später. Mindestliquidität ' + (w.mind == null ? 'nicht festgelegt' : eur(w.mind)) + '.', vorschauChart([{ name: 'Basis', farbe: '#17253F', werte: v.frei, punkte: 1 }, { name: 'mit verhandelten Maßnahmen', farbe: '#176350', strich: '3 4', werte: v.mitV.map((x) => x + v.kk) }, { name: 'Stress', farbe: '#B3211A', strich: '2 3', werte: v.stress.map((x) => x + v.kk) }], l, w.mind == null ? [] : [[w.mind, 'Mindestliquidität', '#B07A12']], { druck: 1 }));
      const ms = rs().massnahmen; if (ms.length) blatt('Maßnahmen', 'Maßnahmen nach Status', ['Maßnahme', 'Woche', 'Wirkung', 'Status', 'Verantwortlich', 'Nachweis'], ms.map((x) => [x.titel, l[x.woche - 1], x.betrag, MASS_ST[x.status][0], x.verantw, x.nachweis || '–']), 'In der Basis zählen nur erhaltene und zugesagte Maßnahmen.');
    }
    if (teile.includes('m24')) {
      const st = stresstest(), q = st.mon.filter((i, n) => n % 3 === 2), cfg = rs().stress;
      const gew = [cfg.ums ? 'Umsatz −' + cfg.ums + ' %' : ''].concat(SCHOCKS.filter(([k]) => cfg[k]).map(([, n]) => n)).filter(Boolean);
      blatt('24 Monate', '24 Monate: Liquidität und Stresstest (Quartalsenden)', ['Monat', 'Liquidität Basis', 'Liquidität Stress', 'frei inkl. Linie (Stress)', 'Ergebnis Quartal', 'EK-Quote %'], q.map((i) => { const n = st.mon.indexOf(i); return [M[i].lang].concat([st.basis[n], st.stress[n], st.stress[n] + st.kk, bwaW('jue', i, 'fc') + bwaW('jue', i - 1, 'fc') + bwaW('jue', i - 2, 'fc')].map(Math.round), [Math.round(data().bilanz[i].ek / data().bilanz[i].aktiva * 1000) / 10]); }),
        'Gewählte Schocks: ' + (gew.length ? gew.join(', ') : 'keine') + '. Reichweite Stress: ' + (st.reichS == null ? 'über 24 Monate' : M[st.mon[st.reichS]].lang) + ', Basis: ' + (st.reichB == null ? 'über 24 Monate' : M[st.mon[st.reichB]].lang) + '. Ergebniswirkung 12 Monate ' + eur(st.dErg) + '.',
        vorschauChart([{ name: 'Basis', farbe: '#17253F', werte: st.basis, punkte: 1 }, { name: 'Stress', farbe: '#B3211A', strich: '5 4', werte: st.stress }], st.mon.map((i) => M[i].kurz), [[-st.kk, 'Kontokorrentlinie', '#B3211A']], { druck: 1 }));
    }
    if (teile.includes('cov') && RD().finanzierungen.length) {
      const cov = covenants();
      blatt('Covenants', 'Kreditauflagen', ['Bank', 'Auflage', 'Grenze', 'Ist', 'Abstand %'].concat(QUARTALE().map((j) => M[j].kurz)).concat(['Status']), cov.map((c) => [c.bank, c.v.name, (c.richtung === 'min' ? 'mind. ' : 'höchstens ') + (Number.isInteger(c.grenze) ? c.grenze : nf2.format(c.grenze)), Math.round(c.v.wert * 100) / 100, Math.round(c.abstand * 10) / 10].concat(c.vorschau.map((x) => Math.round(x.v.wert * 100) / 100)).concat([c.st === 'rot' ? 'verletzt' : c.st === 'gelb' ? 'knapp' : 'eingehalten'])), 'Vorschau aus Plan-Bilanz und Liquiditätsplanung.');
      const d = data(), b = d.bilanz[iIst], inA = Math.max(0, -d.liq.haupt.ende[iBank]), r = RD(), kks = r.finanzierungen.filter((f) => f.art === 'kk'), linien = sum(kks.map((f) => f.linie)) || 1;
      blatt('Bankenspiegel', 'Bankenspiegel', ['Kreditgeber', 'Finanzierung', 'Linie bzw. Betrag', 'in Anspruch', 'Zins %', 'Laufzeit', 'Sicherheiten'], r.finanzierungen.map((f) => [f.bank, f.bez, f.linie || f.betrag || 0, f.art === 'kk' ? inA * f.linie / linien : f.art === 'darlehen' ? b.bankv * f.anteil : f.betrag, f.zins, f.bis, f.sich]), '');
    }
    if (teile.includes('inv')) {
      const rr = rs().risiken.filter((r) => r.status !== 'geschlossen').sort((a, c) => erwartung(c) - erwartung(a));
      blatt('Risikoinventar', 'Risikoinventar (Bewertung ' + QUARTAL_AKT.replace('-', ' ') + ')', ['Nr.', 'Risiko', 'Kategorie', 'Wahrscheinlichkeit', 'Schaden', 'Erwartungswert', 'Verantwortlich', 'Gegenmaßnahme'], rr.map((r) => [r.nr, r.titel, r.kat, W_KL[aktBew(r).w][0], aktBew(r).s, erwartung(r), r.verantw, r.massnahme]), 'Erwartungswert = Schaden × Faktor der Wahrscheinlichkeit.');
    }
    if (teile.includes('bef') && empf !== 'bank') {
      const bs = rs().befunde;
      if (empf === 'intern') blatt('Befunde', 'Befund-Akte', ['Befund', 'Eintrag', 'Zeitpunkt', 'durch', 'Text'], bs.flatMap((b) => b.eintraege.map((e) => [b.nr + ' ' + b.titel, BEF_ART[e.art] + (e.stufe ? ' (Stufe ' + e.stufe + ')' : ''), e.am, e.von, e.text])), 'Einträge sind unveränderlich.');
      else { const h = bs.flatMap((b) => b.eintraege.filter((e) => e.art === 'hinweis').map((e) => [b.nr + ' ' + b.titel, e.am, e.text])); if (h.length) blatt('Hinweise', 'Erteilte Hinweise an die Geschäftsführung', ['Befund', 'Zeitpunkt', 'Hinweis'], h, ''); }
    }
    return B;
  }
  // Logos mit absoluter Adresse: funktionieren in der Vorschau, beim Drucken und in archivierten Fassungen
  const LOGO = { sii: new URL('assets/soll-ist-iq-logo.png', location.href).href, delta: new URL('assets/delta-logo.png', location.href).href, plex: (w, st) => new URL('assets/schrift/IBMPlexSans-' + w + '-' + st + '.woff2', location.href).href, dneg: new URL('assets/delta-logo-negativ.png', location.href).href };
  // Schrift für Berichte und PDFs: IBM Plex Sans aus den eigenen Dateien, mit absoluter Adresse (Vorschau, Druck, Archiv)
  const plexFaces = () => [400, 500, 600, 700].flatMap((w) => ['normal', 'italic'].map((st) => "@font-face{font-family:'IBM Plex Sans';font-style:" + st + ';font-weight:' + w + ";font-display:block;size-adjust:105%;src:url('" + LOGO.plex(w, st) + "') format('woff2')}")).join('');
  const rbZahl = (v) => (typeof v === 'number' ? (Math.abs(v) >= 100 || Number.isInteger(v) ? z0(v) : nf1.format(v)) : esc(v));
  function berichtHtml(empf, teile, text) {
    const m = md(), E = RB_EMPF[empf], bl = rbDaten(empf, teile), stand = STAND_TXT();
    const fussTxt = (m.name + ' · Risiko- und Frühwarnbericht · Stichtag ' + deIso(D.HEUTE) + ' · für ' + E.name + ' · Steuerungsinstrument, keine Prüfung').replace(/["\\]/g, '');
    // Schrift wie in Delta: IBM Plex Sans, Zahlen immer tabellarisch (gleich breite Ziffern)
    const SCHRIFT = "font-family:'IBM Plex Sans','Segoe UI',Arial,sans-serif;font-variant-numeric:tabular-nums;font-feature-settings:'tnum' 1";
    const css = plexFaces() +
      '@page{size:A4;margin:16mm 14mm 20mm;@bottom-left{content:"' + fussTxt + '";' + SCHRIFT + ';font-size:7.5pt;color:#5A6372}@bottom-right{content:"Seite " counter(page) " von " counter(pages);' + SCHRIFT + ';font-size:7.5pt;color:#5A6372;white-space:nowrap;width:22mm}}*{box-sizing:border-box}body{' + SCHRIFT + ';font-size:10pt;color:#1F2733;margin:0}table,td,th,svg text,.z{font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1}h1{font-size:18pt;color:#17253F;margin:0 0 4px}h2{font-size:12pt;color:#17253F;margin:18px 0 6px;break-after:avoid}' +
      '.logos{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.logos .sii{height:10mm;width:auto}.logos .dl{height:5mm;width:auto}.logos span{font-size:7.5pt;color:#5A6372;display:flex;align-items:center;gap:6px}' +
      '.kopf{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #17253F;padding-bottom:6px;margin-bottom:12px}.klein{font-size:8.5pt;color:#5A6372}' +
      'table{width:100%;border-collapse:collapse;margin:4px 0 6px;break-inside:auto}th{background:#17253F;color:#fff;font-weight:600;text-align:left;padding:4px 6px;font-size:8.5pt}td{padding:3px 6px;border-bottom:1px solid #D8DBE1;font-size:8.5pt;vertical-align:top}td.z{text-align:right;white-space:nowrap}tr{break-inside:avoid}' +
      '.aussage{border:1px solid #D9C7B4;background:#FBF7EF;border-radius:6px;padding:8px 10px;font-size:8.5pt;margin:8px 0 12px}.text{background:#F4F5F7;border-radius:6px;padding:8px 10px;margin:6px 0 10px;line-height:1.5}.hinweis{font-size:8pt;color:#5A6372;margin:2px 0 10px}' +
      '.legende{display:flex;gap:14px;font-size:8pt;color:#5A6372;margin:2px 0 6px}.legende i{display:inline-block;width:10px;height:3px;margin-right:4px;vertical-align:middle}svg text{font-family:inherit}' +
      '.fuss{font-size:7.5pt;color:#5A6372;border-top:1px solid #D7DBE2;padding-top:3px;display:flex;justify-content:space-between;gap:12px}@media print{.fuss{display:none}}.rot{color:#B3211A;font-weight:600}.gelb{color:#8A5A00;font-weight:600}.gruen{color:#176350}' +
      '@media screen{body{background:#E9ECF1;padding:20px}.blatt{background:#fff;max-width:210mm;margin:0 auto;padding:16mm 14mm 26mm;box-shadow:0 2px 12px rgba(0,0,0,.12);position:relative}.fuss{position:absolute;bottom:8mm;left:14mm;right:14mm}}';
    const ampKl = (t) => (t === AMP.rot[0] || t === 'verletzt' || t === 'Prüfanlass' ? 'rot' : t === AMP.gelb[0] || t === 'knapp' || /keine Entwarnung/.test(t) ? 'gelb' : t === AMP.gruen[0] || t === 'eingehalten' ? 'gruen' : '');
    const tab = (b) => '<table><thead><tr>' + b.kopf.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' + b.zeilen.map((z) => '<tr>' + z.map((c) => '<td class="' + (typeof c === 'number' ? 'z' : ampKl(c)) + '">' + rbZahl(c) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Risiko- und Frühwarnbericht ' + esc(m.name) + '</title><style>' + css + '</style></head><body><div class="blatt">' +
      '<div class="logos"><img class="sii" src="' + LOGO.sii + '" alt="Soll-Ist-IQ"><span>erstellt mit <img class="dl" src="' + LOGO.delta + '" alt="Delta"></span></div>' +
      '<div class="kopf"><div><h1>Risiko- und Frühwarnbericht</h1><div>' + esc(m.name) + ' · Stichtag ' + deIso(D.HEUTE) + ' · für ' + E.name + ' · Beträge in ' + wkz() + '</div></div><div class="klein" style="text-align:right">Datenstand: ' + stand + '<br>erstellt ' + jetzt() + ' von ' + esc(ich().name) + '</div></div>' +
      '<div class="aussage"><b>Aussagequalität:</b> ' + AUSSAGE + ' Verwendung: ' + E.verwendung + ' Ob ein Insolvenzgrund vorliegt, beurteilt dieser Bericht nicht; das prüft die Geschäftsführung, gegebenenfalls mit einem spezialisierten Rechtsanwalt.</div>' +
      '<h2>Zusammenfassung</h2><div class="text">' + esc(text).replace(/\n/g, '<br>') + '</div>' +
      bl.map((b) => '<h2>' + esc(b.titel) + '</h2>' + (b.html ? '<div>' + b.html + '</div>' : '') + tab(b) + (b.hinweis ? '<p class="hinweis">' + esc(b.hinweis) + '</p>' : '')).join('') +
      '<div class="fuss"><span>' + esc(m.name) + ' · Risiko- und Frühwarnbericht · Stichtag ' + deIso(D.HEUTE) + ' · für ' + E.name + '</span><span>Steuerungsinstrument, keine Prüfung · Musterdaten</span></div></div></body></html>';
  }
  function berichtDrucken(html) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
    // erst drucken, wenn die Schrift geladen ist, sonst setzt der Browser die Ersatzschrift ins PDF
    f.onload = () => { const doc = f.contentDocument, bereit = doc && doc.fonts ? Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 3000))]) : Promise.resolve();
      bereit.then(() => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { alertHint('Drucken ist in diesem Browser nicht möglich.'); } setTimeout(() => f.remove(), 60000); }, 150)); };
    f.srcdoc = html;
  }
  function berichtExcel(empf, teile, text) {
    const bl = rbDaten(empf, teile), m = md();
    const zelle = (c, st) => (typeof c === 'number' ? { n: Math.round(c * 100) / 100, st: st === 1 ? 4 : 3, dez: !Number.isInteger(c) && Math.abs(c) < 100 } : { t: String(c), st: st || 0 });
    const blaetter = [{ name: 'Übersicht', zeilen: [[{ t: 'Risiko- und Frühwarnbericht', st: 1 }], [{ t: m.name + ' · Stichtag ' + deIso(D.HEUTE) + ' · für ' + RB_EMPF[empf].name + ' · Beträge in ' + wkz() }], [{ t: 'Datenstand: ' + STAND_TXT() }], [{ t: 'erstellt ' + jetzt() + ' von ' + ich().name }], [], [{ t: 'Aussagequalität', st: 1 }], [{ t: AUSSAGE }], [{ t: 'Verwendung: ' + RB_EMPF[empf].verwendung }], [], [{ t: 'Zusammenfassung', st: 1 }], [{ t: text }], [], [{ t: 'Musterdaten aus dem Delta-Prototyp' }]] }]
      .concat(bl.map((b) => ({ name: b.name, zeilen: [[{ t: b.titel, st: 1 }], [{ t: m.name + ' · Stichtag ' + deIso(D.HEUTE) + ' · Beträge in ' + wkz() }], [], b.kopf.map((h) => ({ t: h, st: 2 }))].concat(b.zeilen.map((z) => z.map((c) => zelle(c)))).concat(b.hinweis ? [[], [{ t: b.hinweis }]] : []) })));
    const sheet = (zeilen) => { const breite = []; zeilen.forEach((z) => z.forEach((c, i) => { breite[i] = Math.min(70, Math.max(breite[i] || 8, String(c.t != null ? c.t : c.n).length + 2)); }));
      return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews>' + (breite.length ? '<cols>' + breite.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (w || 8) + '" customWidth="1"/>').join('') + '</cols>' : '') + '<sheetData>' +
        zeilen.map((z, ri) => '<row r="' + (ri + 1) + '">' + z.map((c, ci) => { const ref = spaltName(ci) + (ri + 1); if (c.n != null) return '<c r="' + ref + '" s="' + (c.dez ? (c.st === 4 ? 6 : 5) : c.st) + '"><v>' + c.n + '</v></c>'; return c.t ? '<c r="' + ref + '" t="inlineStr" s="' + (c.st || 0) + '"><is><t xml:space="preserve">' + xesc(c.t) + '</t></is></c>' : ''; }).join('') + '</row>').join('') + '</sheetData></worksheet>'; };
    const namen = blaetter.map((b) => xesc(b.name.replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31)));
    const dateien = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + blaetter.map((b, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + namen.map((n, i) => '<sheet name="' + n + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + blaetter.map((b, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId' + (blaetter.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', XLSX_STIL]].concat(blaetter.map((b, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet(b.zeilen)]));
    const a = document.createElement('a'); a.href = URL.createObjectURL(zip(dateien));
    a.download = ('Delta Risikobericht ' + m.kurz + ' ' + RB_EMPF[empf].name.split(' ')[0] + ' ' + D.HEUTE).replace(/\s+/g, '_') + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    protokoll('Auswertungspaket Excel: ' + m.name + ' für ' + RB_EMPF[empf].name);
  }
  V.risikobericht = () => {
    const darf = darfR('risikobericht'), arch = rs().berichte, rolle = ich().rolle;
    const sichtbar = arch.filter((r) => darf || (rolle === 'bank' ? r.empf === 'bank' : r.empf !== 'intern'));
    const archiv = '<div class="card"><div class="hd"><h2>Freigegebene Berichte</h2><span class="small">unveränderte Fassung zum Zeitpunkt der Freigabe</span></div>' + (sichtbar.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Freigegeben</th><th class="l">Empfänger</th><th class="l">Abschnitte</th><th class="l">Datenstand</th><th class="l"></th></tr></thead><tbody>' +
      sichtbar.slice().reverse().map((r) => '<tr><td class="l">' + r.am + '<div class="small">' + esc(r.von) + '</div></td><td class="l">' + RB_EMPF[r.empf].name + '</td><td class="l small">' + r.teile.map((k) => RB_TEILE.find((t) => t[0] === k)[1]).join(', ') + '</td><td class="l small">' + esc(r.stand) + '</td><td class="l"><button class="btn gh" data-act="rbarch" data-id="' + r.id + '">Öffnen</button>' + (flag('export') ? ' <button class="btn gh" data-act="rbarchdruck" data-id="' + r.id + '">PDF</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="small">Noch kein Bericht freigegeben.</p>') + '</div>';
    if (!darf) return { title: 'Auswertungspaket', crumb: 'Freigegebene Berichte für ' + esc(md().name), html: archiv };
    const { empf, teile } = rbAuswahl(), text = S.rbText != null && S.rbText._e === empf + S.mandant ? S.rbText.t : rbZusammenfassung(empf);
    const html = berichtHtml(empf, teile, text);
    const konf = '<div class="card" style="flex:1 1 320px;display:flex;flex-direction:column;gap:12px"><h2>Bericht zusammenstellen</h2>' +
      '<div><span class="small">Empfänger</span>' + pills('rbEmpf', Object.entries(RB_EMPF).map(([k, v]) => [k, v.name.split(' (')[0]]), empf) + '</div>' +
      '<div class="rbteile">' + RB_TEILE.map(([k, n]) => { const ok = rbErlaubt(empf).includes(k); return '<label class="small' + (ok ? '' : ' aus') + '"><input type="checkbox" data-rbteil="' + k + '"' + (ok && S.rbTeile[k] ? ' checked' : '') + (ok ? '' : ' disabled') + '> ' + n + (ok ? '' : ' (nicht für die Bank)') + '</label>'; }).join('') + '</div>' +
      '<label class="small">Zusammenfassung<textarea class="eingabe" id="rb-text" rows="7" data-rbtext="1">' + esc(text) + '</textarea></label>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' + (flag('export') ? '<button class="btn" data-act="rbdruck">PDF (Druckansicht)</button><button class="btn gh" data-act="rbxlsx">Excel</button>' : '<span class="small">Export nicht freigeschaltet</span>') + (flag('frei') ? '<button class="btn br" data-act="rbfrei">Freigeben und archivieren</button>' : '') + '</div>' +
      '<p class="small">' + RB_EMPF[empf].verwendung + ' Jede Seite trägt Datenstand und Aussagequalität. ' + (empf === 'bank' ? 'Für die Bank ohne Segment, Befunde und Einzelposten.' : '') + '</p></div>';
    const vorschau = '<div class="card" style="flex:2 1 560px;min-width:0;padding:0;overflow:hidden"><iframe class="rb-vorschau" title="Vorschau des Berichts" srcdoc="' + esc(html) + '"></iframe></div>';
    return { title: 'Auswertungspaket', crumb: 'Risiko- und Frühwarnbericht für Geschäftsführung, Bank oder Handakte · PDF und Excel', html: '<div class="row">' + konf + vorschau + '</div>' + archiv };
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (!['rbdruck', 'rbxlsx', 'rbfrei', 'rbarch', 'rbarchdruck'].includes(a)) return;
    const { empf, teile } = rbAuswahl(), text = (document.getElementById('rb-text') || {}).value || rbZusammenfassung(empf);
    if (a === 'rbdruck' && flag('export')) { berichtDrucken(berichtHtml(empf, teile, text)); protokoll('Auswertungspaket PDF: ' + md().name + ' für ' + RB_EMPF[empf].name); return; }
    if (a === 'rbxlsx' && flag('export')) return berichtExcel(empf, teile, text);
    if (a === 'rbfrei' && flag('frei') && darfR('risikobericht')) {
      const r = { id: 'RB-' + Date.now().toString(36), empf, teile, am: jetzt(), von: ich().name, stand: STAND_TXT(), html: berichtHtml(empf, teile, text) };
      const arch = rs().berichte; arch.push(r); while (arch.length > 10) arch.shift(); rsSpeichern();
      protokoll('Auswertungspaket freigegeben: ' + md().name + ' für ' + RB_EMPF[empf].name); render(); alertHint('Bericht freigegeben und archiviert.'); return;
    }
    const r = rs().berichte.find((x) => x.id === el.dataset.id); if (!r) return;
    if (a === 'rbarch') return drawer('Bericht vom ' + r.am, RB_EMPF[r.empf].name + ' · freigegeben von ' + esc(r.von), '<iframe class="rb-vorschau" style="height:78vh" title="Freigegebener Bericht" srcdoc="' + esc(r.html) + '"></iframe>');
    if (a === 'rbarchdruck' && flag('export')) berichtDrucken(r.html);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.rbteil) { rbAuswahl(); S.rbTeile[el.dataset.rbteil] = el.checked; render(); }
  });
  document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.rbtext) { S.rbText = { _e: (S.rbEmpf || 'gf') + S.mandant, t: e.target.value }; clearTimeout(window.__rbt); window.__rbt = setTimeout(() => { const f = document.querySelector('.rb-vorschau'); const { empf, teile } = rbAuswahl(); if (f) f.srcdoc = berichtHtml(empf, teile, S.rbText.t); }, 600); } });

  // =====================================================================
  // Controlling-Report (28.12.2026, Vorgabe von Patrick)
  // Grundgerüst wie der Controlling-Bericht in DATEV und Agenda (Übersicht, Erfolg, Planerreichung, Liquidität,
  // Kostenverteilung, Kennzahlen, Debitoren und Kreditoren), ergänzt um die Branchenkennzahlen des Pakets und Personal.
  // Bausteine an und aus, Vorlagen je Empfänger und Mandant, PDF (A4 quer), Datenexport als flache Tabelle.
  // In Delta ist jeder Wert anklickbar und öffnet seine Herkunft; im PDF stehen Datenstand und Aussagequalität.
  // =====================================================================
  const CR_TEILE = [['deck', 'Deckblatt und Inhalt'], ['ueber', 'Auf einen Blick'], ['erfolg', 'Erfolgsrechnung (BWA)'], ['plan', 'Planerreichung und Hochrechnung'],
    ['liq', 'Liquidität und Kapitalfluss'], ['kosten', 'Kostenstruktur'], ['kz', 'Finanzkennzahlen'], ['branche', 'Branchenkennzahlen'], ['pers', 'Personal'],
    ['partner', 'Kunden, Lieferanten, offene Posten'], ['anhang', 'Erläuterungen']];
  const CR_EMPF = {
    gf: { name: 'Geschäftsführung', teile: CR_TEILE.map(([k]) => k) },
    gesell: { name: 'Gesellschafter und Beirat', teile: ['deck', 'ueber', 'erfolg', 'plan', 'liq', 'kosten', 'kz', 'branche', 'pers', 'anhang'] },
    bank: { name: 'Bank', teile: ['deck', 'ueber', 'erfolg', 'plan', 'liq', 'kz', 'branche', 'anhang'] }
  };
  const CR_VGL = [['vj', 'Vorjahr'], ['plan', 'Plan'], ['vm', 'Vormonat'], ['', 'keiner']];
  const CR_KEY = 'delta-report-1';
  let CRS; try { CRS = JSON.parse(localStorage.getItem(CR_KEY)) || {}; } catch (e) { CRS = {}; }
  const crSpeichern = () => { try { localStorage.setItem(CR_KEY, JSON.stringify(CRS)); } catch (e) {} };
  const crStore = (m) => { const k = m || S.mandant; return CRS[k] || (CRS[k] = { vorlagen: {}, archiv: [] }); };
  const crDarf = () => permR('berichte') === 2;
  // Die Rolle Bank sieht nur die Vorlage für die Bank
  const crEmpfErlaubt = () => (ich().rolle === 'bank' ? ['bank'] : Object.keys(CR_EMPF));
  function crCfg() {
    const ok = crEmpfErlaubt(), empf = ok.includes(S.crEmpf) ? S.crEmpf : ok[0];
    const v = crStore().vorlagen[empf] || {}, i = S.crMonat != null && S.crMonat <= iIst && S.crMonat >= JI(Y0, 1) ? S.crMonat : iIst;
    const sicht = v.sicht || 'kum', v1 = v.v1 != null ? v.v1 : 'vj', v2 = v.v2 != null ? v.v2 : 'plan';
    const teile = CR_TEILE.map(([k]) => k).filter((k) => (v.teile ? v.teile.includes(k) : CR_EMPF[empf].teile.includes(k)));
    const von = sicht === 'kum' ? JI(M[i].y, 1) : i;
    return { empf, i, von, bis: i, sicht, basis: i - von + 1, v1: sicht === 'kum' && v1 === 'vm' ? 'vj' : v1, v2: sicht === 'kum' && v2 === 'vm' ? 'plan' : v2, teile };
  }
  function crVorlageSetzen(k, wert) {
    if (!crDarf()) return; const c = crCfg(), st = crStore(), v = (st.vorlagen[c.empf] = st.vorlagen[c.empf] || {});
    if (!v.teile) v.teile = c.teile.slice();
    if (k === 'teil') { v.teile = wert[1] ? v.teile.concat(v.teile.includes(wert[0]) ? [] : [wert[0]]) : v.teile.filter((x) => x !== wert[0]); }
    else v[k] = wert;
    crSpeichern();
  }
  // Zeitraum und Vergleich: [von, bis, Art, Bezeichnung]
  const crZeit = (von, bis) => (von === bis ? M[bis].lang : MLANG_(von) + '–' + M[bis].lang);
  const crKurz = (von, bis) => (von === bis ? M[bis].kurz : M[von].kurz.slice(0, 3) + '–' + M[bis].kurz);
  function crVgl(c, v) {
    if (v === 'vj') return c.von - 12 >= 0 ? { von: c.von - 12, bis: c.bis - 12, art: 'ist', name: 'Vorjahr', lang: 'Vorjahr ' + crZeit(c.von - 12, c.bis - 12) } : null;
    if (v === 'plan') return { von: c.von, bis: c.bis, art: 'plan', name: 'Plan', lang: 'Plan ' + crZeit(c.von, c.bis) };
    if (v === 'vm') return { von: c.von - 1, bis: c.bis - 1, art: 'ist', name: 'Vormonat', lang: 'Vormonat ' + M[c.bis - 1].lang };
    return null;
  }
  const crPlanDa = (c) => mon(JI(M[c.bis].y, 1), JI(M[c.bis].y, 12)).some((j) => Math.abs(bwaW('gl', j, 'plan')) > 0.5);
  // Tendenz: ↑ bzw. ↓ ab 2 % Abweichung zum Vergleichswert, sonst →; Farbe nach Zielrichtung (Regelwerk)
  function crTendenz(v, c, dir) {
    if (c == null || !isFinite(c) || !isFinite(v)) return { p: '', cls: '', txt: '' };
    const rel = c ? (v - c) / Math.abs(c) * 100 : v ? (v > 0 ? 100 : -100) : 0;
    const p = Math.abs(rel) < 2 ? '→' : rel > 0 ? '↑' : '↓', gut = dir === 0 ? null : (rel > 0) === (dir > 0);
    return { p, rel, cls: p === '→' || gut == null ? 'neu' : gut ? 'gut' : 'schl', txt: c ? (rel >= 0 ? '+' : '−') + nf1.format(Math.abs(rel)) + ' %' : '' };
  }
  const crVorlText = (c) => 'Das vorläufige Ergebnis beruht auf der Buchhaltung bis ' + M[c.bis].lang + ' (Summen- und Saldenliste' + (c.bis === iIst && md().gebuchtBis && md().gebuchtBis !== D.IST_ENDE ? ', Buchungsstand vorläufig' : '') + '). Weitere Buchungen wie Korrekturen, Abschluss- oder Abgrenzungsbuchungen u. a. können das vorläufige Ergebnis noch verändern.';

  // ---------- Daten der Bausteine: dieselben Zahlen für Vorschau, PDF und Datenexport ----------
  // Zelle: { v: Zahl, f: 'b' Betrag | 'q' Prozent | 'pp' Prozentpunkte | 'x' eigene Formatierung (txt), hk: Herkunft (data-Attribute) }
  const crZ = (v, f, hk, o) => Object.assign({ v, f: f || 'b', hk: hk || null }, o || {});
  const crHkB = (key, art, von, bis) => ({ act: 'herkunft', k: key, art, von, bis });
  function crDaten(c) {
    const d = data(), BX = BWAZ(), V1 = crVgl(c, c.v1), V2 = crVgl(c, c.v2), out = [], flach = [];
    const W = (key, v) => wertSpanne(key, v ? v.von : c.von, v ? v.bis : c.bis, v ? v.art : 'ist');
    const gl = W('gl');
    // Datenexport im Langformat: eine Zeile je Baustein, Position, Wertart und Zeitraum
    const add = (o) => { out.push(o); (o.flach || []).forEach((r) => r.werte.forEach(([art, zeit, v]) => { if (v != null && isFinite(v)) flach.push([o.titel, r.pos, art, zeit, v, r.einh, r.quelle === 'SuSa' && /Plan/.test(art) ? (/^Abweichung/.test(art) ? 'SuSa und Plan in Delta' : 'Plan in Delta') : r.quelle]); })); };
    const flW = (pos, werte, einh, quelle) => ({ pos, werte, einh, quelle });
    const fl = (pos, ist, v1, v2, einh, quelle) => flW(pos, [['Ist', crZeit(c.von, c.bis), ist]].concat(V1 ? [[V1.name, crZeit(V1.von, V1.bis), v1], ['Abweichung zum ' + V1.name, crZeit(c.von, c.bis), v1 != null && ist != null ? ist - v1 : null]] : []).concat(V2 ? [[V2.name, crZeit(V2.von, V2.bis), v2], ['Abweichung zum ' + V2.name, crZeit(c.von, c.bis), v2 != null && ist != null ? ist - v2 : null]] : []), einh, quelle);

    // Auf einen Blick
    if (c.teile.includes('ueber')) {
      const L = d.liq.haupt, kk = md().kkLinie || 0, endeV = (v) => (v ? L.ende[v.bis] : null);
      const kach = [['gl', 'Gesamtleistung', 1], ['roh', 'Rohertrag', 1], ['ebitda', 'EBITDA', 1], ['jue', 'Vorläufiges Ergebnis', 1]].map(([k, n, dir]) => ({ name: n, v: W(k), c1: V1 ? W(k, V1) : null, c2: V2 ? W(k, V2) : null, dir, hk: crHkB(k, 'ist', c.von, c.bis), q: k !== 'gl' && gl ? W(k) / gl * 100 : null }));
      kach.push({ name: 'Bankbestand ' + deIso(new Date(Date.UTC(M[c.bis].y, M[c.bis].m + 1, 0)).toISOString().slice(0, 10)), v: L.ende[c.bis], c1: V1 && V1.art === 'ist' ? endeV(V1) : null, c2: V2 && V2.art === 'ist' ? endeV(V2) : null, dir: 1, hk: { act: 'bestand', i: c.bis }, sub: 'frei inkl. Kontokorrentlinie ' + eur(L.ende[c.bis] + kk) });
      const y = M[c.bis].y, ms = mon(JI(y, 1), JI(y, 12));
      // Ampeln: Lieblingskennzahlen des Pakets und die ersten Branchenkennzahlen (höchstens acht)
      const kzA = kennzahlen(c.bis, c.basis), fv = PK().favs || ['roh', 'ebitda', 'dso', 'liq2'];
      const ampeln = kzA.filter((k) => fv.includes(k.id)).concat(kzA.filter((k) => k.ber === 'fer' && !fv.includes(k.id))).slice(0, 8).map(bewerte);
      add({ id: 'ueber', titel: 'Auf einen Blick', kacheln: kach, ampeln, charts: [
        { titel: 'Gesamtleistung je Monat ' + y, svg: crBalken(ms.map((j) => (j <= c.bis ? bwaW('gl', j, 'ist') : null)), ms.map((j) => (j - 12 >= 0 ? bwaW('gl', j - 12, 'ist') : null)), crPlanDa(c) ? ms.map((j) => bwaW('gl', j, 'plan')) : null, ms.map((j) => M[j].kurz.slice(0, 3))) },
        { titel: 'Ergebnis kumuliert ' + y + (crPlanDa(c) ? ' mit Hochrechnung' : ''), svg: crLinie(ms, 'jue', c, crPlanDa(c)) }],
        flach: kach.map((k) => fl(k.name, k.v, k.c1, k.c2, WS(), k.hk.act === 'bestand' ? 'Bankumsätze' : 'SuSa')) });
    }

    // Erfolgsrechnung
    if (c.teile.includes('erfolg')) {
      const zeilen = BX.zeilen.map(({ key, name, art, dir, ebene }) => {
        const q = art === 'q', v = W(key), a = V1 ? W(key, V1) : null, b = V2 ? W(key, V2) : null;
        return { name, art, ebene, dir, zellen: [crZ(v, q ? 'q' : 'b', crHkB(key, 'ist', c.von, c.bis)), q ? null : crZ(gl ? v / gl * 100 : NaN, 'q'),
          V1 ? crZ(a, q ? 'q' : 'b', crHkB(key, V1.art, V1.von, V1.bis)) : undefined, V1 ? crZ(q ? v - a : v - a, q ? 'pp' : 'b', null, { dir }) : undefined, V1 && !q ? crZ(a ? (v - a) / Math.abs(a) * 100 : NaN, 'q', null, { dir }) : V1 ? null : undefined,
          V2 ? crZ(b, q ? 'q' : 'b', crHkB(key, V2.art, V2.von, V2.bis)) : undefined, V2 ? crZ(v - b, q ? 'pp' : 'b', null, { dir }) : undefined, V2 && !q ? crZ(b ? (v - b) / Math.abs(b) * 100 : NaN, 'q', null, { dir }) : V2 ? null : undefined].filter((x) => x !== undefined), fl: fl(name, v, a, b, q ? '%' : WS(), 'SuSa') };
      });
      const kopf = [crKurz(c.von, c.bis), '% GL'].concat(V1 ? [V1.name, 'Abw.', 'Abw. %'] : []).concat(V2 ? [V2.name, 'Abw.', 'Abw. %'] : []);
      add({ id: 'erfolg', titel: 'Erfolgsrechnung', sub: 'BWA' + (BX.paket ? ' des Pakets „' + PK().name + '“' : '') + ' · ' + (c.sicht === 'kum' ? 'kumuliert ' : '') + crZeit(c.von, c.bis) + ' · Beträge in ' + wkz(), tab: { kopf, zeilen }, vorl: true, flach: zeilen.map((z) => z.fl) });
    }

    // Planerreichung und Hochrechnung: Ist bis zum Berichtsmonat + Plan der Restmonate
    if (c.teile.includes('plan')) {
      const y = M[c.bis].y, j0 = JI(y, 1), j12 = JI(y, 12);
      if (!crPlanDa(c)) add({ id: 'plan', titel: 'Planerreichung und Hochrechnung', leer: 'Für ' + y + ' ist kein Plan erfasst. Ohne Plan entfallen Planerreichung und Hochrechnung; die Grundlage legst du unter Planung → Pläne und Szenarien fest.' });
      else {
        const zeilen = BX.zeilen.filter((z) => z.art !== 'q').map(({ key, name, art, dir, ebene }) => {
          const pj = wertSpanne(key, j0, j12, 'plan'), vjj = j0 - 12 >= 0 ? wertSpanne(key, j0 - 12, j12 - 12, 'ist') : null, ik = wertSpanne(key, j0, c.bis, 'ist'), pk = wertSpanne(key, j0, c.bis, 'plan'), rp = c.bis < j12 ? wertSpanne(key, c.bis + 1, j12, 'plan') : 0, hr = ik + rp;
          return { name, art, ebene, dir, zellen: [crZ(pj, 'b', crHkB(key, 'plan', j0, j12)), crZ(ik, 'b', crHkB(key, 'ist', j0, c.bis)), crZ(pk, 'b', crHkB(key, 'plan', j0, c.bis)), crZ(ik - pk, 'b', null, { dir }),
            crZ(rp, 'b', c.bis < j12 ? crHkB(key, 'plan', c.bis + 1, j12) : null), crZ(hr, 'b', { act: 'crhr', k: key, bis: c.bis }), crZ(vjj, 'b', j0 - 12 >= 0 ? crHkB(key, 'ist', j0 - 12, j12 - 12) : null), crZ(pj ? ik / pj * 100 : NaN, 'q')],
            fl: flW(name, [['Plan', crZeit(j0, j12), pj], ['Ist', crZeit(j0, c.bis), ik], ['Plan', crZeit(j0, c.bis), pk], ['Plan der Restmonate', c.bis < j12 ? crZeit(c.bis + 1, j12) : '–', rp], ['Hochrechnung', crZeit(j0, j12), hr], ['Vorjahr', j0 - 12 >= 0 ? crZeit(j0 - 12, j12 - 12) : '–', vjj]], WS(), 'Hochrechnung = Ist + Plan der Restmonate') };
        });
        add({ id: 'plan', titel: 'Planerreichung und Hochrechnung', sub: 'Jahr ' + y + ' · Ist bis ' + M[c.bis].lang + ' · Hochrechnung = Ist + Plan der Restmonate · erreicht = Ist / Plan des Jahres · Beträge in ' + wkz(),
          tab: { kopf: ['Plan ' + y, 'Ist ' + crKurz(j0, c.bis), 'Plan ' + crKurz(j0, c.bis), 'Abw.', 'Plan ' + (c.bis < j12 ? crKurz(c.bis + 1, j12) : '–'), 'Hochrechnung ' + y, 'Ist ' + (y - 1), 'erreicht'], zeilen }, vorl: true, flach: zeilen.map((z) => z.fl) });
      }
    }

    // Liquidität: Kapitalfluss aus den Bankumsätzen (direkte Methode), Bestand und Ausblick
    if (c.teile.includes('liq')) {
      const L = d.liq.haupt, kk = md().kkLinie || 0, bisB = Math.min(c.bis, iBank);
      const f = (id, v) => { const a = v ? v.art : 'ist', vo = v ? v.von : c.von, bi = v ? v.bis : c.bis; return sum(mon(vo, bi).map((j) => (a === 'plan' ? sum(blattUnter(id).map((b) => L.budget[b.id][j])) : liqWert(id, j, 'haupt')))); };
      const anf = (v) => (v && v.art === 'plan' ? null : L.ende[(v ? v.von : c.von) - 1]), ende = (v) => (v && v.art === 'plan' ? null : L.ende[v ? v.bis : c.bis]);
      const P = [['kunden', '+'], ['sonst_ein', '+'], ['lieferanten', '−'], ['loehne', '−'], ['sozial', '−'], ['miete', '−'], ['betrieb', '−'], ['ust', '−'], ['ertragst', '−']];
      const gr = [['Laufende Geschäftstätigkeit', P], ['Investitionen', [['anlagenverkauf', '+'], ['invest', '−']]], ['Finanzierung', [['kredit_ein', '+'], ['tilgung', '−'], ['zinsen', '−']]]];
      const zeile = (name, fn, hk, o) => { const v = fn(null), a = V1 ? fn(V1) : null, b = V2 ? fn(V2) : null;
        return Object.assign({ name, zellen: [crZ(v, 'b', hk ? hk(null) : null)].concat(V1 ? [crZ(a, 'b', hk && a != null ? hk(V1) : null), crZ(a == null ? null : v - a, 'b', null, { dir: 1 })] : []).concat(V2 ? [crZ(b, 'b', hk && b != null ? hk(V2) : null), crZ(b == null ? null : v - b, 'b', null, { dir: 1 })] : []), fl: fl(name, v, a, b, WS(), 'Bankumsätze') }, o || {}); };
      const lhk = (id) => (v) => ({ act: 'crliq', id, von: v ? v.von : c.von, bis: v ? v.bis : c.bis, art: v ? v.art : 'ist' });
      const zeilen = [zeile('Bankbestand am Anfang', anf, (v) => ({ act: 'bestand', i: (v ? v.von : c.von) - 1 }), { art: 's' })];
      gr.forEach(([gname, ps]) => {
        ps.forEach(([id, vz]) => zeilen.push(zeile(vz + ' ' + KAT_NAME[id], (v) => (vz === '+' ? 1 : -1) * f(id, v), lhk(id), { ebene: 1 })));
        zeilen.push(zeile('= Cashflow ' + gname, (v) => sum(ps.map(([id, vz]) => (vz === '+' ? 1 : -1) * f(id, v))), null, { art: 's' }));
      });
      zeilen.push(zeile('Bankbestand am Ende', ende, (v) => ({ act: 'bestand', i: v ? v.bis : c.bis }), { art: 's' }));
      zeilen.push(zeile('+ Kontokorrentlinie', (v) => (v && v.art === 'plan' ? null : kk), null, { ebene: 1 }));
      zeilen.push(zeile('= Freie Liquidität am Ende', (v) => (v && v.art === 'plan' ? null : ende(v) + kk), null, { art: 's' }));
      const y = M[c.bis].y, ms = mon(JI(y, 1), JI(y, 12)), v13 = vorschau13(), kz = kennzahlen(c.bis, c.basis).find((k) => k.id === 'liq2');
      const kopf = [crKurz(c.von, c.bis)].concat(V1 ? [V1.name, 'Abw.'] : []).concat(V2 ? [V2.name, 'Abw.'] : []);
      add({ id: 'liq', titel: 'Liquidität und Kapitalfluss', sub: 'Aus den Bankumsätzen (direkte Methode) · ' + crZeit(c.von, c.bis) + ' · Beträge in ' + wkz() + (V1 && V1.art === 'plan' || V2 && V2.art === 'plan' ? ' · Plan = Budget der Liquiditätsplanung' : ''), tab: { kopf, zeilen },
        charts: [{ titel: 'Bankbestand am Monatsende ' + y, svg: crBestand(ms.map((j) => (j <= bisB ? L.ende[j] : null)), ms.map((j) => (j - 12 >= 0 ? L.ende[j - 12] : null)), -kk, ms.map((j) => M[j].kurz.slice(0, 3))) }],
        info: [['Liquidität 2. Grades ' + crZeit(c.von, c.bis), kz ? kz.txt(kz.v) : '–', kz ? { act: 'kpi', id: 'liq2', kzi: c.bis, kzb: c.basis } : null], ['Freie Liquidität in 13 Wochen, tiefster Stand (Ausblick ab ' + deIso(D.HEUTE) + ')', eur(v13.min), { act: 'rhk', t: 'v13', f: 'basis' }]],
        flach: zeilen.map((z) => z.fl) });
    }

    // Kostenstruktur: Aufwandszeilen der BWA mit Anteil an Gesamtleistung und an den Kosten
    if (c.teile.includes('kosten')) {
      const std = (key) => (D.BWA.find((b) => b[0] === key) ? key : ((zeileKonten(key)[0] || {}).zeile || ''));
      const kz = BX.zeilen.filter((z) => z.art === 'p' && z.dir < 0 && ['mat', 'pers', 'raum', 'inst', 'kfz', 'sonst', 'afa'].includes(std(z.key)));
      const ges = sum(kz.map((z) => W(z.key))), gesV = V1 ? sum(kz.map((z) => W(z.key, V1))) : null;
      const zeilen = kz.map(({ key, name, ebene }) => { const v = W(key), a = V1 ? W(key, V1) : null;
        return { name, ebene, zellen: [crZ(v, 'b', crHkB(key, 'ist', c.von, c.bis)), crZ(gl ? v / gl * 100 : NaN, 'q'), crZ(ges ? v / ges * 100 : NaN, 'q')].concat(V1 ? [crZ(a, 'b', crHkB(key, V1.art, V1.von, V1.bis)), crZ(v - a, 'b', null, { dir: -1 }), crZ(a ? (v - a) / Math.abs(a) * 100 : NaN, 'q', null, { dir: -1 })] : []), anteil: ges ? v / ges * 100 : 0, anteilV: gesV ? a / gesV * 100 : null, abw: a != null ? v - a : 0, fl: fl(name, v, a, null, WS(), 'SuSa') }; });
      zeilen.push({ name: 'Summe der Kosten', art: 's', zellen: [crZ(ges), crZ(gl ? ges / gl * 100 : NaN, 'q'), crZ(100, 'q')].concat(V1 ? [crZ(gesV), crZ(ges - gesV, 'b', null, { dir: -1 }), crZ(gesV ? (ges - gesV) / Math.abs(gesV) * 100 : NaN, 'q', null, { dir: -1 })] : []), fl: fl('Summe der Kosten', ges, gesV, null, WS(), 'SuSa') });
      const gross = zeilen.filter((z) => z.art !== 's' && V1).sort((a, b) => Math.abs(b.abw) - Math.abs(a.abw)).slice(0, 3).filter((z) => Math.abs(z.abw) >= 0.5);
      add({ id: 'kosten', titel: 'Kostenstruktur', sub: crZeit(c.von, c.bis) + ' · Material, Personal und Sachkosten mit Abschreibungen, ohne Zinsen und Steuern · Beträge in ' + wkz(),
        tab: { kopf: [crKurz(c.von, c.bis), '% GL', '% Kosten'].concat(V1 ? [V1.name, 'Abw.', 'Abw. %'] : []), zeilen }, vorl: true,
        charts: [{ titel: 'Anteil an den Kosten' + (V1 ? ' (Strich: ' + V1.name + ')' : ''), svg: crAnteile(zeilen.filter((z) => z.art !== 's')) }],
        text: gross.length ? 'Größte Veränderungen zum ' + V1.name + ': ' + gross.map((z) => z.name + ' ' + sg(z.abw) + ' ' + WS()).join(', ') + '.' : '', flach: zeilen.map((z) => z.fl) });
    }

    // Finanz- und Branchenkennzahlen: Ist, Vergleich, Plan, Branche, Zielbereich, Ampel (Abweichung zum Plan)
    const kzTab = (liste, titel, id, sub) => {
      const vj = c.bis - 12 >= 0 ? kennzahlen(c.bis - 12, c.basis) : [];
      const zeilen = liste.map((k0) => { const k = bewerte(k0), a = (vj.find((x) => x.id === k.id) || {}).v;
        return { name: k.name, zellen: [crZ(k.v, 'x', { act: 'kpi', id: k.id, kzi: c.bis, kzb: c.basis }, { txt: k.txt(k.v) }), crZ(a, 'x', null, { txt: a == null ? '–' : k.txt(a) }), crZ(k.plan, 'x', null, { txt: k.txt(k.plan), aus: planAus(k) ? k.txt(k.ziel[0]) + ' – ' + k.txt(k.ziel[1]) : '' }), crZ(k.bra, 'x', null, { txt: k.bra == null ? '–' : k.txt(k.bra) }),
          crZ(null, 'x', null, { txt: k.ziel ? k.txt(k.ziel[0]) + ' – ' + k.txt(k.ziel[1]) : '–' }), crZ(null, 'amp', null, { st: isFinite(k.plan) && k.plan ? k.st : null })], text: k.text, formel: k.formel, fl: flW(k.name, [['Ist', crZeit(c.von, c.bis), k.v], ['Vorjahr', c.bis - 12 >= 0 ? crZeit(c.von - 12, c.bis - 12) : '–', a], ['Plan', crZeit(c.von, c.bis), k.plan], ['Branche', '–', k.bra]], k.txt(0).replace(/^[−\d.,\s]+/, '').trim(), String(k.formel).replace(/<[^>]+>/g, '')) }; });
      add({ id, titel, sub, tab: { kopf: ['Ist', 'Vorjahr', 'Plan', 'Branche', 'Zielbereich', 'Ampel'], zeilen, kz: true }, hinweis: liste.some(planAus) ? '◆ Der Plan liegt außerhalb des Zielbereichs; die Ampel bewertet weiter gegen den Plan.' : '', vorl: id === 'kz', flach: zeilen.map((z) => z.fl) });
    };
    if (c.teile.includes('kz')) kzTab(kennzahlen(c.bis, c.basis).filter((k) => k.ber !== 'fer'), 'Finanzkennzahlen', 'kz', 'Rentabilität, Kapitalbindung und Finanzierung · ' + crZeit(c.von, c.bis) + ' · Ampel nach der Abweichung zum Plan');
    if (c.teile.includes('branche')) {
      const l = kennzahlen(c.bis, c.basis).filter((k) => k.ber === 'fer');
      if (l.length) kzTab(l, 'Branchenkennzahlen', 'branche', 'Paket „' + PK().name + '“ · ' + crZeit(c.von, c.bis) + ' · Soll = Plan der Betriebsdaten · ' + esc(PK().quelle || 'Betriebsdaten'));
      else add({ id: 'branche', titel: 'Branchenkennzahlen', leer: 'Für diesen Mandanten ist kein Branchenpaket mit Branchenkennzahlen hinterlegt.' });
    }

    // Personal: Kosten aus der SuSa, Köpfe und FTE aus dem Plan, Quoten aus der Zeiterfassung (nur Summen)
    if (c.teile.includes('pers')) {
      const m = S.mandant, VJ = crVgl(c, 'vj'), z = zeSpanne(m, c.von, c.bis), zv = VJ ? zeSpanne(m, VJ.von, VJ.bis) : null, gP = grundPlan(M[c.bis].y), Kp = gP && gP.pers ? persKz(gP) : null, jP = c.bis - pI0(M[c.bis].y), n = c.bis - c.von + 1;
      const pk = W('pers'), pkV = VJ ? W('pers', VJ) : null, pkP = W('pers', { von: c.von, bis: c.bis, art: 'plan' });
      const zeilen = [
        { name: 'Personalkosten', zellen: [crZ(pk, 'b', crHkB('pers', 'ist', c.von, c.bis)), crZ(pkV, 'b', VJ ? crHkB('pers', 'ist', VJ.von, VJ.bis) : null), crZ(pkP, 'b', crHkB('pers', 'plan', c.von, c.bis)), crZ(null, 'x', null, { txt: '' })] },
        { name: 'Personalkostenquote', zellen: [crZ(gl ? pk / gl * 100 : NaN, 'q'), crZ(VJ && W('gl', VJ) ? pkV / W('gl', VJ) * 100 : NaN, 'q'), crZ(W('gl', { von: c.von, bis: c.bis, art: 'plan' }) ? pkP / W('gl', { von: c.von, bis: c.bis, art: 'plan' }) * 100 : NaN, 'q'), crZ(null, 'x', null, { txt: '' })] },
        { name: 'Mitarbeitende ' + (z.last ? M[z.last.i].kurz : ''), zellen: [crZ(z.ma, 'x', z.last ? { act: 'zehk', e: 'f', f: 'ma', i: z.last.i, n: 1, abt: '' } : null, { txt: zeFmt('ma', z.ma) }), crZ(zv && zv.ma, 'x', null, { txt: zv ? zeFmt('ma', zv.ma) : '–' }), crZ(null, 'x', null, { txt: Kp ? persK(Kp.koepfe[jP]) + ' Köpfe' : '–' }), crZ(null, 'x', null, { txt: Kp && Kp.fte ? nf2.format(Kp.fte[jP]) + ' FTE laut Plan' : '' })] }
      ].concat([['kq', 'krank'], ['oq', 'ueber'], ['uq', null]].map(([q, sk]) => { const s = sk ? persSatz(sk).satz : null;
        return { name: ZE_QUOTEN[q][1], zellen: [crZ(z[q], 'q', z.ms.length ? { act: 'zehk', e: 'q', f: q, i: c.bis, n, abt: '' } : null), crZ(zv ? zv[q] : null, 'q'), crZ(null, 'x', null, { txt: s == null ? (sk ? 'Soll fehlt' : '–') : 'Soll ' + persSatzTxt(s) }), crZ(null, 'x', null, { txt: s != null && z[q] != null ? fpp(z[q] - s) + ' zum Soll' : '' })] }; }))
        .concat([{ name: 'Stundensaldo am Ende', zellen: [crZ(z.saldo, 'x', z.last ? { act: 'zehk', e: 'f', f: 'saldo', i: z.last.i, n: 1, abt: '' } : null, { txt: zeStd(z.saldo) + ' Std.' }), crZ(zv && zv.saldo, 'x', null, { txt: zv ? zeStd(zv.saldo) + ' Std.' : '–' }), crZ(null, 'x', null, { txt: '' }), crZ(null, 'x', null, { txt: '' })] }])
        .concat(Kp && Kp.fte ? [{ name: 'Personalkosten je FTE ' + M[c.bis].y + ' (Plan)', zellen: [crZ(null, 'x', null, { txt: '' }), crZ(null, 'x', null, { txt: '' }), crZ(persJeFte(Kp, 'jahr'), 'b', persHkO(gP, 'pkfte', 'kz', 'jahr')), crZ(null, 'x', null, { txt: 'Kosten / Ø-FTE' })] }] : []);
      add({ id: 'pers', titel: 'Personal', sub: crZeit(c.von, c.bis) + ' · Kosten aus der SuSa, Köpfe und FTE aus dem Plan, Quoten aus der Zeiterfassung (Summen aller Abteilungen) · Beträge in ' + wkz(),
        tab: { kopf: ['Ist', 'Vorjahr', 'Plan bzw. Soll', ''], zeilen },
        hinweis: z.fehlen > 0 ? 'Für ' + z.fehlen + ' Monat(e) im Zeitraum fehlt die Zeiterfassung; die Quoten rechnen nur mit den vorhandenen Monaten.' : '',
        flach: zeilen.map((r) => flW(r.name, [['Ist', crZeit(c.von, c.bis), r.zellen[0].v], ['Vorjahr', VJ ? crZeit(VJ.von, VJ.bis) : '–', r.zellen[1].v], ['Plan bzw. Soll', crZeit(c.von, c.bis), r.zellen[2].v]], r.zellen[0].f === 'q' ? '%' : r.zellen[0].f === 'b' ? WS() : '', 'SuSa, Plan, Zeiterfassung')) });
    }

    // Kunden, Lieferanten und offene Posten (nur mit Einzelbuchungen und Recht „Einzelbuchungen“)
    if (c.teile.includes('partner')) {
      if (!buchOk()) add({ id: 'partner', titel: 'Kunden, Lieferanten, offene Posten', leer: md().buchungen ? 'Nur mit dem Recht „Einzelbuchungen und Bankumsätze sehen“.' : 'Dafür werden Einzelbuchungen und die OP-Liste gebraucht; für diesen Mandanten ist nur die SuSa importiert.' });
      else {
        const top = (zeile) => { const j = partnerJahr(kontenNr(zeile), c.von, c.bis), ges = sum(Object.values(j)); return { ges, liste: Object.entries(j).filter(([p]) => !istSammel(p)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([p, v]) => ({ p, v, a: ges ? v / ges * 100 : 0 })) }; };
        const ku = top('ums'), li = top('mat'), op = d.erwartet, heute = D.HEUTE;
        const opS = (vz, ue) => sum(op.filter((e) => (vz > 0 ? e.betrag > 0 : e.betrag < 0) && (!ue || e.faellig < heute)).map((e) => Math.abs(e.betrag)));
        const top3 = sum(ku.liste.slice(0, 3).map((x) => x.a));
        add({ id: 'partner', titel: 'Kunden, Lieferanten, offene Posten', sub: crZeit(c.von, c.bis) + ' · Umsatz bzw. Material und Fremdleistungen netto aus den Einzelbuchungen · offene Posten zum ' + deIso(heute),
          listen: [{ titel: 'Die 10 größten Kunden', kopf: ['Kunde', 'Umsatz', 'Anteil'], zeilen: ku.liste.map((x) => [x.p, crZ(x.v, 'b', { act: 'partner', p: x.p }), crZ(x.a, 'q')]) },
            { titel: 'Die 10 größten Lieferanten', kopf: ['Lieferant', 'Einkauf', 'Anteil'], zeilen: li.liste.map((x) => [x.p, crZ(x.v, 'b', { act: 'partner', p: x.p }), crZ(x.a, 'q')]) }],
          info: [['Anteil der drei größten Kunden am Umsatz', p1(top3), null], ['Offene Forderungen (brutto), davon überfällig', eur(opS(1)) + ' · ' + eur(opS(1, 1)), { act: 'crop', vz: 1 }], ['Offene Verbindlichkeiten (brutto), davon überfällig', eur(opS(-1)) + ' · ' + eur(opS(-1, 1)), { act: 'crop', vz: -1 }]],
          flach: ku.liste.map((x) => flW('Kunde ' + x.p, [['Umsatz', crZeit(c.von, c.bis), x.v]], WS(), 'Einzelbuchungen')).concat(li.liste.map((x) => flW('Lieferant ' + x.p, [['Einkauf', crZeit(c.von, c.bis), x.v]], WS(), 'Einzelbuchungen'))) });
      }
    }
    return { teile: out, flach, V1, V2 };
  }
  const persHkO = (g, art, k, j) => { const a = persHkA(g, art, k, j); const o = {}; a.replace(/data-([a-z0-9]+)="([^"]*)"/g, (x, n, v) => { o[n] = v.replace(/&quot;/g, '"').replace(/&amp;/g, '&'); }); return o; };

  // ---------- Diagramme (SVG, Schrift der Seite, ohne Hover; im PDF identisch) ----------
  const CRF = { ist: '#17253F', vj: '#C5CBD5', plan: '#B07A45', grund: '#E8EBF0', text: '#5A6372' };
  const crAchse = (mx, mn) => { const roh = (mx - mn) / 4 || 1, p10 = Math.pow(10, Math.floor(Math.log10(roh))), st = [1, 2, 2.5, 5, 10].map((f) => f * p10).find((x) => x >= roh); return { st, top: Math.ceil(mx / st) * st, bot: Math.floor(Math.min(0, mn) / st) * st }; };
  const crT = (x, y, t, a, c, b) => '<text x="' + x + '" y="' + y + '" font-size="9" text-anchor="' + (a || 'middle') + '" fill="' + (c || CRF.text) + '"' + (b ? ' font-weight="600"' : '') + '>' + t + '</text>';
  const crLeg = (l) => '<div class="leg">' + l.map(([n, f, s]) => '<span><i style="background:' + (s ? 'none;border-top:2px ' + s + ' ' + f + ';height:0' : f) + '"></i>' + n + '</span>').join('') + '</div>';
  function crRaster(W, H, pl, pt, pb, ax, y) {
    let s = ''; for (let v = ax.bot; v <= ax.top + 1e-9; v += ax.st) s += '<line x1="' + pl + '" x2="' + (W - 6) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + (Math.abs(v) < 1e-9 ? '#9AA3B2' : CRF.grund) + '"/>' + crT(pl - 5, y(v) + 3, te(v), 'end');
    return s + crT(pl - 5, pt - 8, TW(), 'end');
  }
  function crBalken(ist, vj, plan, lab) {
    const W = 520, H = 210, pl = 46, pt = 22, pb = 20, n = lab.length, cw = (W - pl - 6) / n, alle = ist.concat(vj, plan || []).filter((v) => v != null && isFinite(v));
    const ax = crAchse(Math.max(...alle, 0), Math.min(...alle, 0)), y = (v) => pt + (ax.top - v) / (ax.top - ax.bot) * (H - pt - pb), bw = Math.min(14, cw * 0.32);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Balkendiagramm">' + crRaster(W, H, pl, pt, pb, ax, y);
    const bar = (x, v, f) => (v == null ? '' : '<rect x="' + x + '" y="' + Math.min(y(v), y(0)) + '" width="' + bw + '" height="' + Math.max(0.5, Math.abs(y(v) - y(0))) + '" rx="1.5" fill="' + f + '"/>');
    lab.forEach((l, j) => { const x0 = pl + j * cw + cw / 2; s += bar(x0 - bw - 1, vj[j], CRF.vj) + bar(x0 + 1, ist[j], CRF.ist) + crT(x0, H - 6, l); });
    if (plan) { const p = plan.map((v, j) => (pl + j * cw + cw / 2) + ',' + y(v)).join(' '); s += '<polyline points="' + p + '" fill="none" stroke="' + CRF.plan + '" stroke-width="2" stroke-dasharray="4 3"/>' + plan.map((v, j) => '<circle cx="' + (pl + j * cw + cw / 2) + '" cy="' + y(v) + '" r="2.5" fill="' + CRF.plan + '"/>').join(''); }
    return s + '</svg>' + crLeg([['Ist', CRF.ist], ['Vorjahr', CRF.vj]].concat(plan ? [['Plan', CRF.plan, 'dashed']] : []));
  }
  // Kumulierter Verlauf einer BWA-Zeile: Ist bis zum Berichtsmonat, danach Hochrechnung (Ist + Plan), Plan und Vorjahr
  function crLinie(ms, key, c, hr) {
    const kum = (f) => { let s = 0; return ms.map((j) => { const v = f(j); if (v == null) return null; s += v; return s; }); };
    const ist = kum((j) => (j <= c.bis ? bwaW(key, j, 'ist') : null)), pl = crPlanDa(c) ? kum((j) => bwaW(key, j, 'plan')) : null, vj = kum((j) => (j - 12 >= 0 ? bwaW(key, j - 12, 'ist') : null));
    const hoch = hr ? ms.map((j, n) => (j < c.bis ? null : ist[ms.indexOf(c.bis)] + sum(ms.filter((x) => x > c.bis && x <= j).map((x) => bwaW(key, x, 'plan'))))) : null;
    const W = 520, H = 210, pL = 46, pt = 22, pb = 20, n = ms.length, cw = (W - pL - 6) / n, alle = ist.concat(pl || [], vj, hoch || []).filter((v) => v != null && isFinite(v));
    const ax = crAchse(Math.max(...alle, 0), Math.min(...alle, 0)), y = (v) => pt + (ax.top - v) / (ax.top - ax.bot) * (H - pt - pb), x = (j) => pL + j * cw + cw / 2;
    const lin = (w, f, st) => { const p = w.map((v, j) => (v == null ? null : x(j) + ',' + y(v))).filter(Boolean); return p.length ? '<polyline points="' + p.join(' ') + '" fill="none" stroke="' + f + '" stroke-width="2"' + (st ? ' stroke-dasharray="' + st + '"' : '') + '/>' : ''; };
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Liniendiagramm">' + crRaster(W, H, pL, pt, pb, ax, y);
    s += lin(vj, CRF.vj) + (pl ? lin(pl, CRF.plan, '4 3') : '') + (hoch ? lin(hoch, CRF.ist, '2 3') : '') + lin(ist, CRF.ist);
    const k = ms.indexOf(c.bis); if (k >= 0 && ist[k] != null) s += '<circle cx="' + x(k) + '" cy="' + y(ist[k]) + '" r="3" fill="' + CRF.ist + '"/>' + crT(x(k), y(ist[k]) - 7, te(ist[k]), 'middle', CRF.ist, 1);
    ms.forEach((j, m) => { s += crT(x(m), H - 6, M[j].kurz.slice(0, 3)); });
    return s + '</svg>' + crLeg([['Ist', CRF.ist]].concat(hoch ? [['Hochrechnung', CRF.ist, 'dotted']] : []).concat(pl ? [['Plan', CRF.plan, 'dashed']] : []).concat([['Vorjahr', CRF.vj]]));
  }
  function crBestand(ist, vj, linie, lab) {
    const W = 520, H = 210, pl = 46, pt = 22, pb = 20, n = lab.length, cw = (W - pl - 6) / n, alle = ist.concat(vj, [linie]).filter((v) => v != null && isFinite(v));
    const ax = crAchse(Math.max(...alle, 0), Math.min(...alle, 0)), y = (v) => pt + (ax.top - v) / (ax.top - ax.bot) * (H - pt - pb), x = (j) => pl + j * cw + cw / 2;
    const lin = (w, f, st) => { const p = w.map((v, j) => (v == null ? null : x(j) + ',' + y(v))).filter(Boolean); return '<polyline points="' + p.join(' ') + '" fill="none" stroke="' + f + '" stroke-width="2"' + (st ? ' stroke-dasharray="' + st + '"' : '') + '/>'; };
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Bankbestand">' + crRaster(W, H, pl, pt, pb, ax, y);
    s += '<line x1="' + pl + '" x2="' + (W - 6) + '" y1="' + y(linie) + '" y2="' + y(linie) + '" stroke="#B3211A" stroke-dasharray="5 4"/>' + crT(W - 8, y(linie) - 5, 'Kontokorrentlinie', 'end', '#B3211A');
    s += lin(vj, CRF.vj) + lin(ist, CRF.ist) + ist.map((v, j) => (v == null ? '' : '<circle cx="' + x(j) + '" cy="' + y(v) + '" r="2.5" fill="' + CRF.ist + '"/>')).join('');
    lab.forEach((l, j) => { s += crT(x(j), H - 6, l); });
    return s + '</svg>' + crLeg([['Ist', CRF.ist], ['Vorjahr', CRF.vj]]);
  }
  function crAnteile(zeilen) {
    const W = 520, zh = 22, H = zeilen.length * zh + 8, pl = 170, mx = Math.max(...zeilen.map((z) => Math.max(z.anteil, z.anteilV || 0)), 1), b = (v) => (W - pl - 50) * v / mx;
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Anteile an den Kosten">';
    zeilen.forEach((z, j) => { const y0 = 4 + j * zh;
      s += crT(pl - 8, y0 + 14, esc(z.name.length > 30 ? z.name.slice(0, 29) + '…' : z.name), 'end', '#1F2733') + '<rect x="' + pl + '" y="' + (y0 + 5) + '" width="' + Math.max(1, b(z.anteil)) + '" height="11" rx="2" fill="' + CRF.ist + '"/>' +
        (z.anteilV != null ? '<line x1="' + (pl + b(z.anteilV)) + '" x2="' + (pl + b(z.anteilV)) + '" y1="' + (y0 + 2) + '" y2="' + (y0 + 19) + '" stroke="' + CRF.plan + '" stroke-width="2"/>' : '') + crT(pl + b(Math.max(z.anteil, z.anteilV || 0)) + 6, y0 + 14, nf1.format(z.anteil) + ' %', 'start', '#1F2733'); });
    return s + '</svg>';
  }

  // ---------- Zusammenfassung (Entwurf, im Report änderbar) ----------
  function crZusammenfassung(c) {
    const V1 = crVgl(c, c.v1), W = (k, v) => wertSpanne(k, v ? v.von : c.von, v ? v.bis : c.bis, v ? v.art : 'ist'), t = [];
    const vg = (k) => [crVgl(c, c.v1), crVgl(c, c.v2)].filter(Boolean).map((v) => { const a = W(k, v); return a ? sg((W(k) - a) / Math.abs(a) * 100, nf1.format) + ' % zum ' + v.name : ''; }).filter(Boolean).join(', ');
    t.push((c.sicht === 'kum' ? 'Von ' + crZeit(c.von, c.bis) : 'Im ' + M[c.bis].lang) + ' betrug die Gesamtleistung ' + eur(W('gl')) + (vg('gl') ? ' (' + vg('gl') + ')' : '') + '.');
    const gl = W('gl'); t.push('Der Rohertrag lag bei ' + eur(W('roh')) + (gl ? ' (' + p1(W('roh') / gl * 100) + ' der Gesamtleistung)' : '') + ', das vorläufige Ergebnis bei ' + eur(W('jue')) + (vg('jue') ? ' (' + vg('jue') + ')' : '') + '.');
    if (c.teile.includes('plan') && crPlanDa(c)) { const y = M[c.bis].y, j12 = JI(y, 12), hr = wertSpanne('jue', JI(y, 1), c.bis, 'ist') + (c.bis < j12 ? wertSpanne('jue', c.bis + 1, j12, 'plan') : 0), pj = wertSpanne('jue', JI(y, 1), j12, 'plan'); t.push('Hochgerechnet mit dem Plan der Restmonate ergibt sich für ' + y + ' ein Ergebnis von ' + eur(hr) + ' (Plan ' + eur(pj) + ').'); }
    const L = data().liq.haupt; t.push('Der Bankbestand lag Ende ' + M[c.bis].lang + ' bei ' + eur(L.ende[c.bis]) + (V1 && V1.art === 'ist' ? ' (' + V1.name + ' ' + eur(L.ende[V1.bis]) + ')' : '') + '.');
    return t.join(' ');
  }

  // ---------- Report als HTML-Dokument (A4 quer): Vorschau in Delta und Druckansicht für das PDF ----------
  const crFmt = (z) => { if (!z) return ''; if (z.f === 'x') return esc(z.txt || '') + (z.aus ? '<span class="planaus" title="Plan außerhalb des Zielbereichs ' + esc(z.aus) + '">◆</span>' : ''); if (z.f === 'amp') return z.st ? '<span class="amp ' + z.st + '"><i></i>' + AMPEL[z.st][0] + '</span>' : '–'; if (z.v == null || !isFinite(z.v)) return '–';
    if (z.f === 'q') return (z.dir != null ? (z.v >= 0 ? '+' : '−') + nf1.format(Math.abs(z.v)) : nf1.format(z.v).replace('-', '−')) + ' %'; if (z.f === 'pp') return fpp(z.v); return z.dir != null ? sg(z.v) : z0(z.v); };
  const crKl = (z) => (!z || z.dir == null || z.v == null || !isFinite(z.v) || Math.abs(z.v) < 0.5 ? '' : (z.v > 0) === (z.dir >= 0) ? ' gut' : ' schl');
  function crHtml(c, text, o) {
    const m = md(), E = CR_EMPF[c.empf], R = crDaten(c), klick = o && o.klick, stand = STAND_TXT();
    const hk = (z) => (klick && z && z.hk ? ' k" ' + attr(z.hk) + ' title="Herkunft anzeigen' : '');
    const td = (z, n) => (z === null ? '<td></td>' : '<td class="z' + crKl(z) + hk(z) + '">' + crFmt(z) + '</td>');
    const titel = 'Controlling-Report ' + crZeit(c.von, c.bis);
    const fussTxt = (m.name + ' · Controlling-Report ' + crZeit(c.von, c.bis) + ' · für ' + E.name + ' · Datenstand ' + stand).replace(/["\\]/g, '');
    // Zahlen tabellarisch (gleich breite Ziffern), Fließtext ohne
    const SCHRIFT = "font-family:'IBM Plex Sans','Segoe UI',Arial,sans-serif";
    const css = plexFaces() +
      'td.z,.kachel .w,.kachel .v,svg text,.meta td{font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1}' +
      '@page{size:A4 landscape;margin:11mm 13mm 14mm;@bottom-left{content:"' + fussTxt + '";' + SCHRIFT + ';font-size:7pt;color:#5A6372}@bottom-right{content:"Seite " counter(page) " von " counter(pages);' + SCHRIFT + ';font-size:7pt;color:#5A6372;white-space:nowrap;width:24mm}}' +
      '*{box-sizing:border-box}html,body{margin:0}body{' + SCHRIFT + ';font-size:8.5pt;color:#1F2733;line-height:1.35}svg text{font-family:inherit}' +
      '.seite{break-after:page;position:relative}.seite:last-child{break-after:auto}' +
      '.kopf{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.5px solid #17253F;padding-bottom:5px;margin-bottom:10px}.kopf h1{font-size:15pt;color:#17253F;margin:0;font-weight:650;letter-spacing:-.01em}.kopf .nr{color:#795B42;margin-right:8px}.kopf .rechts{text-align:right;font-size:7.5pt;color:#5A6372}.kopf img{height:6.5mm;width:auto;display:block;margin-left:auto;margin-bottom:3px}' +
      '.sub{font-size:7.5pt;color:#5A6372;margin:-5px 0 9px}' +
      '.raster{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1fr);gap:7mm;align-items:start}.raster.voll{grid-template-columns:1fr}.raster.drei{grid-template-columns:repeat(3,minmax(0,1fr));gap:5mm}' +
      'table{width:100%;border-collapse:collapse}th{font-weight:600;text-align:right;padding:3px 5px;font-size:7pt;color:#5A6372;border-bottom:1.5px solid #17253F;white-space:nowrap;vertical-align:bottom}th.l{text-align:left}' +
      'td{padding:2.1px 5px;border-bottom:.5px solid #D8DBE1;font-size:7.8pt;white-space:nowrap}td.l{text-align:left;white-space:normal}td.z{text-align:right}tr.s td{font-weight:650;border-top:1px solid #9AA3B2;background:#F4F5F7}tr.e1 td.l{padding-left:14px}tr.q td{color:#5A6372;font-style:normal;font-size:7.3pt}tr{break-inside:avoid}' +
      '.gut{color:#176350}.schl{color:#B3211A}.k{cursor:pointer;text-decoration:underline dotted #9AA3B2;text-underline-offset:2px}.k:hover{background:#FBF7EF}' +
      '.kacheln{display:grid;grid-template-columns:repeat(5,1fr);gap:4mm;margin-bottom:6mm}.kachel{border:1px solid #D8DBE1;border-top:3px solid #17253F;border-radius:4px;padding:3mm 3.5mm}.kachel .n{font-size:7.5pt;color:#5A6372}.kachel .w{font-size:14pt;font-weight:650;color:#17253F;margin:1.5mm 0 1mm;display:block}.kachel .v{font-size:7.3pt;color:#5A6372}.kachel .v b{font-weight:600}' +
      '.pf{font-weight:700;margin-right:3px}.ampeln{display:grid;grid-template-columns:repeat(4,1fr);gap:2mm 4mm;margin:-2mm 0 5mm}.ampk{display:grid;grid-template-columns:1fr auto;gap:0 3mm;padding:1.6mm 2.5mm;border:1px solid #D8DBE1;border-radius:3px;font-size:7.5pt;text-decoration:none}.ampk .n{color:#1F2733}.ampk b{text-align:right;font-variant-numeric:tabular-nums}.ampk .p{color:#5A6372;font-size:7pt;font-variant-numeric:tabular-nums}.ampk .amp{justify-self:end;font-size:7pt}' +
      '.chart{border:1px solid #D8DBE1;border-radius:4px;padding:3mm 3mm 2mm;margin-bottom:4mm;break-inside:avoid}.chart h3{font-size:8pt;margin:0 0 2mm;color:#17253F}.leg{display:flex;gap:10px;font-size:7pt;color:#5A6372;margin-top:1mm;flex-wrap:wrap}.leg i{display:inline-block;width:11px;height:7px;border-radius:1.5px;margin-right:4px;vertical-align:middle}' +
      '.text{background:#F4F5F7;border-left:3px solid #795B42;padding:3mm 4mm;margin:0 0 4mm;line-height:1.5;font-size:8.3pt}.info td{font-size:7.8pt}.info{margin-top:3mm}' +
      '.vorl{font-size:7pt;color:#5A6372;border-top:.5px solid #D7DBE2;margin-top:4mm;padding-top:2mm}.leer{padding:8mm;border:1px dashed #C5CBD5;border-radius:4px;color:#5A6372;text-align:center}' +
      '.planaus{color:#795B42;font-size:6.5pt;margin-left:3px;vertical-align:1px}' + '.amp{display:inline-flex;align-items:center;gap:4px}.amp i{width:7px;height:7px;border-radius:50%;display:inline-block}.amp.gut i{background:#176350}.amp.warn i{background:#B07A12}.amp.warn{color:#8A5A00}.amp.krit i{background:#B3211A}.amp.krit{color:#B3211A}' +
      '.deck{height:176mm;display:grid;grid-template-columns:1.05fr 1fr;gap:12mm}.deck .band{background:#17253F;color:#fff;border-radius:4px;padding:14mm 12mm;display:flex;flex-direction:column}.deck .band .marke{font-size:8pt;letter-spacing:.16em;color:#D9C7B4;font-weight:600}.deck .band h1{font-size:28pt;margin:auto 0 3mm;line-height:1.1;font-weight:650;letter-spacing:-.015em}.deck .band .zr{font-size:13pt;color:#D9C7B4}.deck .band .mn{font-size:11pt;margin-top:8mm}.deck .band .lg{display:flex;align-items:center;gap:6px;margin-top:10mm;font-size:7.5pt;color:#AEB8CC}.deck .band .lg img{height:5mm}' +
      '.deck .rechts{display:flex;flex-direction:column;gap:5mm;padding-top:2mm}.deck .rechts img.sii{height:13mm;width:auto;align-self:flex-start}.meta td{padding:2.5px 0;border-bottom:.5px solid #D8DBE1}.meta td:first-child{color:#5A6372;width:34mm}.inh{columns:1}.inh div{display:flex;gap:6px;padding:1.6px 0;font-size:8.3pt}.inh b{color:#795B42;width:6mm}' +
      '.aussage{border:1px solid #D9C7B4;background:#FBF7EF;border-radius:4px;padding:3mm 4mm;font-size:7.5pt;line-height:1.45}' +
      '.anh h3{font-size:8.5pt;color:#17253F;margin:4mm 0 1.5mm}.anh td.l{white-space:normal}.anh td{vertical-align:top}' +
      '.fuss{display:none}@media screen{html{background:#E9ECF1}body{padding:14px}.seite{background:#fff;width:297mm;min-height:210mm;margin:0 auto 14px;padding:11mm 13mm 16mm;box-shadow:0 2px 10px rgba(23,37,63,.14)}.fuss{display:flex;justify-content:space-between;position:absolute;left:13mm;right:13mm;bottom:6mm;font-size:7pt;color:#5A6372}}';
    const teile = R.teile, nr = {}; let n = 0; teile.forEach((t) => { nr[t.id] = ++n; });
    const seiten = [];
    const kopf = (t) => '<div class="kopf"><h1><span class="nr">' + nr[t.id] + '</span>' + esc(t.titel) + '</h1><div class="rechts"><img src="' + LOGO.sii + '" alt="Soll-Ist-IQ">' + esc(m.name) + ' · ' + crZeit(c.von, c.bis) + '</div></div>' + (t.sub ? '<div class="sub">' + esc(t.sub) + '</div>' : '');
    const fuss = '<div class="fuss"><span>' + esc(fussTxt) + '</span><span>Seite</span></div>';
    const tabelle = (t) => {
      const T = t.tab; if (!T) return '';
      return '<table><thead><tr><th class="l">' + (T.kz ? 'Kennzahl' : 'Bezeichnung') + '</th>' + T.kopf.map((h) => '<th>' + esc(h) + '</th>').join('') + '</tr></thead><tbody>' +
        T.zeilen.map((z) => '<tr class="' + (z.art === 's' ? 's' : z.art === 'q' ? 'q' : '') + (z.ebene ? ' e1' : '') + '"><td class="l">' + esc(z.name) + (T.kz && z.text ? '' : '') + '</td>' + z.zellen.map((x, k) => (x && x.f === 'amp' ? '<td class="z">' + crFmt(x) + '</td>' : td(x, k))).join('') + '</tr>').join('') + '</tbody></table>';
    };
    const info = (t) => (t.info ? '<table class="info">' + t.info.map(([a, b, h]) => '<tr><td class="l">' + esc(a) + '</td><td class="z' + (klick && h ? ' k" ' + attr(h) + ' title="Herkunft anzeigen' : '') + '">' + esc(b) + '</td></tr>').join('') + '</table>' : '');
    const charts = (t) => (t.charts || []).map((x) => '<div class="chart"><h3>' + esc(x.titel) + '</h3>' + x.svg + '</div>').join('');
    // Deckblatt
    if (c.teile.includes('deck')) {
      seiten.push('<section class="seite"><div class="deck"><div class="band"><span class="marke">SOLL·IST·IQ</span><h1>Controlling-Report</h1><div class="zr">' + (c.sicht === 'kum' ? 'kumuliert ' : '') + crZeit(c.von, c.bis) + '</div><div class="mn">' + esc(m.name) + '</div><div class="lg">erstellt mit <img src="' + LOGO.dneg + '" alt="Delta"></div></div>' +
        '<div class="rechts"><img class="sii" src="' + LOGO.sii + '" alt="Soll-Ist-IQ"><table class="meta">' + [['Mandant', esc(m.name)], ['Zeitraum', (c.sicht === 'kum' ? 'kumuliert ' : 'Monat ') + crZeit(c.von, c.bis)], ['Vergleich', [R.V1, R.V2].filter(Boolean).map((v) => v.lang).join(' · ') || 'keiner'], ['Empfänger', E.name], ['Branchenpaket', esc(m.paket || '–')], ['Beträge', 'in ' + wkz()], ['Datenstand', esc(stand)], ['Erstellt', jetzt() + ' von ' + esc(ich().name)]].map(([a, b]) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>').join('') + '</table>' +
        '<div><b style="font-size:8pt;color:#17253F">Inhalt</b><div class="inh" style="margin-top:2mm">' + teile.map((t) => '<div><b>' + nr[t.id] + '</b>' + esc(t.titel) + '</div>').join('') + (c.teile.includes('anhang') ? '<div><b>' + (n + 1) + '</b>Erläuterungen</div>' : '') + '</div></div>' +
        '<div class="aussage"><b>Aussagequalität:</b> ' + AUSSAGE + ' ' + esc(crVorlText(c)) + '</div></div></div>' + fuss + '</section>');
    }
    teile.forEach((t) => {
      let h = kopf(t);
      if (t.leer) h += '<div class="leer">' + esc(t.leer) + '</div>';
      else if (t.id === 'ueber') {
        h += '<div class="kacheln">' + t.kacheln.map((k) => { const t1 = crTendenz(k.v, k.c1, k.dir), t2 = crTendenz(k.v, k.c2, k.dir);
          return '<div class="kachel"><span class="n">' + esc(k.name) + '</span><span class="w' + (klick ? ' k" ' + attr(k.hk) + ' title="Herkunft anzeigen' : '') + '">' + te(k.v) + ' ' + TW() + '</span>' +
            [[R.V1, k.c1, t1], [R.V2, k.c2, t2]].filter(([v, x]) => v && x != null).map(([v, x, tt]) => '<div class="v"><span class="pf ' + tt.cls + '">' + tt.p + '</span>' + v.name + ' ' + te(x) + ' ' + TW() + (tt.txt ? ' · <b class="' + tt.cls + '">' + tt.txt + '</b>' : '') + '</div>').join('') +
            (k.q != null ? '<div class="v">' + nf1.format(k.q) + ' % der Gesamtleistung</div>' : '') + (k.sub ? '<div class="v">' + esc(k.sub) + '</div>' : '') + '</div>'; }).join('') + '</div>' +
          (t.ampeln.length ? '<div class="ampeln">' + t.ampeln.map((k) => '<div class="ampk' + (klick ? ' k" ' + attr({ act: 'kpi', id: k.id, kzi: c.bis, kzb: c.basis }) + ' title="Herkunft anzeigen' : '') + '"><span class="n">' + esc(k.name) + '</span><b>' + esc(k.txt(k.v)) + '</b><span class="p">Plan ' + esc(k.txt(k.plan)) + '</span>' + (isFinite(k.plan) && k.plan ? '<span class="amp ' + k.st + '"><i></i>' + AMPEL[k.st][0] + '</span>' : '') + '</div>').join('') + '</div>' : '') + '<div class="raster drei"><div class="text">' + esc(text).replace(/\n/g, '<br>') + '</div><div>' + charts({ charts: t.charts.slice(0, 1) }) + '</div><div>' + charts({ charts: t.charts.slice(1) }) + '</div></div><div class="vorl">' + esc(crVorlText(c)) + '</div>';
      } else if (t.listen) {
        h += '<div class="raster" style="grid-template-columns:1fr 1fr">' + t.listen.map((l) => '<div><b style="font-size:8pt;color:#17253F">' + l.titel + '</b><table style="margin-top:2mm"><thead><tr>' + l.kopf.map((x, k) => '<th class="' + (k ? '' : 'l') + '">' + x + '</th>').join('') + '</tr></thead><tbody>' + (l.zeilen.length ? l.zeilen.map((r) => '<tr><td class="l">' + esc(r[0]) + '</td>' + td(r[1]) + td(r[2]) + '</tr>').join('') : '<tr><td class="l" colspan="3">keine Buchungen im Zeitraum</td></tr>') + '</tbody></table></div>').join('') + '</div>' + info(t);
      } else {
        const rechts = charts(t) + (t.text ? '<div class="text">' + esc(t.text) + '</div>' : '') + info(t);
        h += '<div class="raster' + (rechts ? '' : ' voll') + '"><div>' + tabelle(t) + (t.hinweis ? '<p class="sub" style="margin-top:2mm">' + esc(t.hinweis) + '</p>' : '') + '</div>' + (rechts ? '<div>' + rechts + '</div>' : '') + '</div>' + (t.vorl ? '<div class="vorl">' + esc(crVorlText(c)) + '</div>' : '');
      }
      seiten.push('<section class="seite">' + h + fuss + '</section>');
    });
    // Erläuterungen: Formeln in Worten, Quellen, Vergleiche und Regeln des Reports
    if (c.teile.includes('anhang')) {
      const kzs = kennzahlen(c.bis, c.basis).filter((k) => (c.teile.includes('kz') && k.ber !== 'fer') || (c.teile.includes('branche') && k.ber === 'fer'));
      seiten.push('<section class="seite anh"><div class="kopf"><h1><span class="nr">' + (n + 1) + '</span>Erläuterungen</h1><div class="rechts"><img src="' + LOGO.sii + '" alt="Soll-Ist-IQ">' + esc(m.name) + ' · ' + crZeit(c.von, c.bis) + '</div></div><div class="raster" style="grid-template-columns:1fr 1fr">' +
        '<div><h3>Datengrundlage</h3><table><tbody>' + [['Ist', 'Summen- und Saldenliste bis ' + M[iIst].lang + ', Zuordnung der Konten zu den BWA-Zeilen' + (data().bwa.paket ? ' des Pakets „' + esc(PK().name) + '“' : '')], ['Plan', grundPlan(M[c.bis].y) ? 'Grundlage „' + esc(grundPlan(M[c.bis].y).titel) + '“ in Delta' : 'kein Plan ' + M[c.bis].y], ['Liquidität', 'Kontoumsätze der Bank bis ' + deIso(D.HEUTE) + '; Plan = Budget der Liquiditätsplanung'], ['Personal', 'Zeiterfassung je Monat und Abteilung (nur Summen), Stellenplan der Grundlage'], ['Datenstand', esc(stand)]].map(([a, b]) => '<tr><td class="l" style="width:26mm;color:#5A6372">' + a + '</td><td class="l">' + b + '</td></tr>').join('') + '</tbody></table>' +
        '<h3>Regeln des Reports</h3><table><tbody>' + [['Vergleiche', 'Vorjahr = derselbe Zeitraum ein Jahr früher; Plan = Planwerte desselben Zeitraums; Vormonat nur in der Monatssicht.'], ['Abweichung', 'Ist − Vergleich; in % bezogen auf den Betrag des Vergleichs. Grün, wenn die Abweichung in die gewünschte Richtung geht (Erlöse höher, Kosten niedriger).'], ['Tendenz', '↑ bzw. ↓ ab 2 % Abweichung zum Vergleich, sonst →.'], ['Hochrechnung', 'Ist bis zum Berichtsmonat + Plan der Restmonate des Jahres.'], ['Ampel', 'Abweichung der Kennzahl vom Plan in Zielrichtung: bis −2 % im Plan, bis −8 % beobachten, darunter handeln. Der Zielbereich ist die Spanne, in der die Planung liegen sollte, und wird getrennt gezeigt. Prüfanlass, keine Feststellung.'], ['Quoten', 'Über mehrere Monate Summe der Zähler / Summe der Nenner.']].map(([a, b]) => '<tr><td class="l" style="width:26mm;color:#5A6372">' + a + '</td><td class="l">' + b + '</td></tr>').join('') + '</tbody></table>' +
        '<div class="aussage" style="margin-top:4mm"><b>Aussagequalität:</b> ' + AUSSAGE + ' ' + esc(crVorlText(c)) + '</div></div>' +
        '<div><h3>Kennzahlen</h3>' + (kzs.length ? '<table><tbody>' + kzs.map((k) => '<tr><td class="l" style="width:42mm"><b>' + esc(k.name) + '</b></td><td class="l">' + esc(String(k.formel).replace(/<[^>]+>/g, '')) + '</td></tr>').join('') + '</tbody></table>' : '<p class="sub">Keine Kennzahlen im Report.</p>') + '</div></div>' + fuss + '</section>');
    }
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><title>' + esc(titel + ' ' + m.name) + '</title><style>' + css + '</style></head><body>' + seiten.join('') + '</body></html>';
  }

  // ---------- Datenexport: eine flache Tabelle zum Weiterrechnen (eine Zeile je Position und Zeitraum) ----------
  function crExcel(c) {
    const R = crDaten(c), m = md(), V1 = R.V1, V2 = R.V2;
    const kopf = ['Baustein', 'Position', 'Wertart', 'Zeitraum', 'Wert', 'Einheit', 'Quelle bzw. Hinweis'];
    const zelle = (v) => (typeof v === 'number' && isFinite(v) ? { n: Math.round(v * 100) / 100, st: 3, dez: !Number.isInteger(Math.round(v * 100) / 100) && Math.abs(v) < 1000 } : v == null || (typeof v === 'number') ? { t: '' } : { t: String(v) });
    const zeilen = [[{ t: 'Controlling-Report · Daten', st: 1 }], [{ t: m.name + ' · ' + (c.sicht === 'kum' ? 'kumuliert ' : '') + crZeit(c.von, c.bis) + ' · für ' + CR_EMPF[c.empf].name + ' · Beträge in ' + wkz() }], [{ t: 'Datenstand: ' + STAND_TXT() + ' · erstellt ' + jetzt() + ' von ' + ich().name }], [], kopf.map((h) => ({ t: h, st: 2 }))]
      .concat(R.flach.map((r) => r.map(zelle))).concat([[], [{ t: crVorlText(c) }], [{ t: 'Aussagequalität: ' + AUSSAGE }]]);
    const breite = [28, 44, 24, 26, 16, 10, 60];
    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>' + breite.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' +
      zeilen.map((z, ri) => '<row r="' + (ri + 1) + '">' + z.map((x, ci) => { const ref = spaltName(ci) + (ri + 1); if (x.n != null) return '<c r="' + ref + '" s="' + (x.dez ? 5 : 3) + '"><v>' + x.n + '</v></c>'; return x.t ? '<c r="' + ref + '" t="inlineStr" s="' + (x.st || 0) + '"><is><t xml:space="preserve">' + xesc(x.t) + '</t></is></c>' : ''; }).join('') + '</row>').join('') +
      '</sheetData><autoFilter ref="A5:G' + (5 + R.flach.length) + '"/></worksheet>';
    const dateien = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Daten" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Daten!$A$5:$G$' + (5 + R.flach.length) + '</definedName></definedNames></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', XLSX_STIL], ['xl/worksheets/sheet1.xml', sheet]];
    const a = document.createElement('a'); a.href = URL.createObjectURL(zip(dateien));
    a.download = ('Delta Controlling-Report Daten ' + m.kurz + ' ' + M[c.bis].key).replace(/\s+/g, '_') + '.xlsx';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    protokoll('Controlling-Report Datenexport: ' + m.name + ' ' + crZeit(c.von, c.bis));
  }

  // ---------- Herkunft für Werte, die es nur im Report gibt ----------
  function crHrDrawer(key, bis) {
    const y = M[bis].y, j0 = JI(y, 1), j12 = JI(y, 12), ik = wertSpanne(key, j0, bis, 'ist'), rp = bis < j12 ? wertSpanne(key, bis + 1, j12, 'plan') : 0;
    hkDrawer('Hochrechnung ' + bwaName(key) + ' ' + y, 'Ist bis ' + M[bis].lang + ' + Plan der Restmonate · ' + eur(ik + rp), { formel: '<b>Hochrechnung</b> = Ist ' + crZeit(j0, bis) + ' + Plan ' + (bis < j12 ? crZeit(bis + 1, j12) : '(keine Restmonate)'),
      zeilen: [{ zellen: ['Ist ' + crZeit(j0, bis), eur(ik)], act: attr(crHkB(key, 'ist', j0, bis)) }].concat(bis < j12 ? [{ zellen: ['+ Plan ' + crZeit(bis + 1, j12), eur(rp)], act: attr(crHkB(key, 'plan', bis + 1, j12)) }] : []), summe: ik + rp, summeLabel: '= Hochrechnung', quelle: QUELLE.ist() + ' · ' + QUELLE.plan() });
  }
  function crLiqDrawer(id, von, bis, art) {
    const L = data().liq.haupt, ws = mon(von, bis).map((j) => [j, art === 'plan' ? sum(blattUnter(id).map((b) => L.budget[b.id][j])) : liqWert(id, j, 'haupt')]);
    hkDrawer(KAT_NAME[id] || id, crZeit(von, bis) + ' · ' + (art === 'plan' ? 'Budget der Liquiditätsplanung' : 'Ist aus Bankumsätzen') + ' · ' + eur(sum(ws.map((x) => x[1]))), { kopf: ['Monat', 'Betrag'],
      zeilen: ws.map(([j, v]) => ({ zellen: [M[j].lang, eur(v)], act: art === 'plan' ? '' : 'data-act="liqcell" data-id="' + id + '" data-i="' + j + '"' })), summe: sum(ws.map((x) => x[1])), quelle: art === 'plan' ? 'Budget je Kategorie und Monat in der Liquiditätsplanung.' : 'Kontoumsätze je Kategorie; Klick auf einen Monat zeigt die Umsätze.' });
  }
  function crOpDrawer(vz) {
    const xs = data().erwartet.filter((e) => (vz > 0 ? e.betrag > 0 : e.betrag < 0)).sort((a, b) => a.faellig.localeCompare(b.faellig));
    hkDrawer(vz > 0 ? 'Offene Forderungen' : 'Offene Verbindlichkeiten', 'OP-Liste · Stand ' + deIso(D.HEUTE), { kopf: ['Posten', 'fällig', 'Betrag'], links: [1],
      zeilen: xs.map((e) => ({ zellen: [esc(e.text) + (e.faellig < D.HEUTE ? ' <span class="badge gb">überfällig</span>' : ''), dat(e.faellig), eur(Math.abs(e.betrag))], act: 'data-act="partner" data-p="' + esc(e.partner) + '"' })), summe: sum(xs.map((e) => Math.abs(e.betrag))), quelle: 'OP-Listen Debitoren und Kreditoren, brutto.' });
  }

  // ---------- Ansicht ----------
  V.berichte = () => {
    const c = crCfg(), st = crStore(), darf = crDarf(), empfOk = crEmpfErlaubt();
    const tk = c.empf + ':' + S.mandant + ':' + c.bis + ':' + c.sicht, text = S.crText && S.crText.k === tk ? S.crText.t : crZusammenfassung(c);
    const arch = st.archiv.filter((r) => empfOk.includes(r.empf));
    const archiv = '<div class="card"><div class="hd"><h2>Freigegebene Reports</h2><span class="small">unveränderte Fassung zum Zeitpunkt der Freigabe</span></div>' + (arch.length ? '<div class="tbox"><table class="t"><thead><tr><th class="l">Freigegeben</th><th class="l">Zeitraum</th><th class="l">Empfänger</th><th class="l">Datenstand</th><th class="l"></th></tr></thead><tbody>' +
      arch.slice().reverse().map((r) => '<tr><td class="l">' + r.am + '<div class="small">' + esc(r.von) + '</div></td><td class="l">' + esc(r.zeit) + '</td><td class="l">' + CR_EMPF[r.empf].name + '</td><td class="l small">' + esc(r.stand) + '</td><td class="l"><button class="btn gh" data-act="crarch" data-id="' + r.id + '">Öffnen</button>' + (flag('export') ? ' <button class="btn gh" data-act="crarchdruck" data-id="' + r.id + '">PDF</button>' : '') + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="small">Noch kein Report freigegeben.</p>') + '</div>';
    const ms = M.map((x, j) => [x, j]).filter(([x, j]) => j <= iIst && j >= JI(Y0, 1)).reverse();
    const vglSel = (k, cur) => '<select class="sel" data-crset="' + k + '"' + (darf ? '' : ' disabled') + ' aria-label="' + (k === 'v1' ? '1. Vergleich' : '2. Vergleich') + '">' + CR_VGL.filter(([v]) => !(v === 'vm' && c.sicht === 'kum')).map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    const konf = '<div class="card cr-konf"><h2>Report zusammenstellen</h2>' +
      (empfOk.length > 1 ? '<div><span class="small">Vorlage für</span>' + pills('crEmpf', empfOk.map((k) => [k, CR_EMPF[k].name]), c.empf) + '</div>' : '<p class="small">Vorlage für ' + CR_EMPF[c.empf].name + '</p>') +
      '<div class="cr-zeile"><label class="small">Berichtsmonat<br><select class="sel" data-crmonat="1" aria-label="Berichtsmonat">' + ms.map(([x, j]) => '<option value="' + j + '"' + (j === c.bis ? ' selected' : '') + '>' + x.lang + '</option>').join('') + '</select></label>' +
      '<label class="small">Zeitraum<br><select class="sel" data-crset="sicht"' + (darf ? '' : ' disabled') + ' aria-label="Zeitraum"><option value="kum"' + (c.sicht === 'kum' ? ' selected' : '') + '>kumuliert seit Januar</option><option value="monat"' + (c.sicht === 'monat' ? ' selected' : '') + '>nur der Monat</option></select></label></div>' +
      '<div class="cr-zeile"><label class="small">1. Vergleich<br>' + vglSel('v1', c.v1) + '</label><label class="small">2. Vergleich<br>' + vglSel('v2', c.v2) + '</label></div>' +
      '<div><span class="small">Bausteine</span><div class="rbteile">' + CR_TEILE.map(([k, n]) => '<label class="small"><input type="checkbox" data-crteil="' + k + '"' + (c.teile.includes(k) ? ' checked' : '') + (darf ? '' : ' disabled') + '> ' + n + '</label>').join('') + '</div></div>' +
      '<label class="small">Zusammenfassung auf „Auf einen Blick“<textarea class="eingabe" id="cr-text" rows="6" data-crtext="1"' + (darf ? '' : ' readonly') + '>' + esc(text) + '</textarea></label>' +
      (S.crText && S.crText.k === tk ? '<button class="mini" data-act="crtextneu">Entwurf neu aus den Zahlen</button>' : '') +
      '<div style="display:flex;gap:8px;flex-wrap:wrap">' + (flag('export') ? '<button class="btn" data-act="crdruck">PDF</button><button class="btn gh" data-act="crxlsx" title="Eine Zeile je Position und Zeitraum, zum Filtern und Weiterrechnen">Daten als Excel</button>' : '<span class="small">Export nicht freigeschaltet</span>') + (flag('frei') && darf ? '<button class="btn br" data-act="crfrei">Freigeben und archivieren</button>' : '') + '</div>' +
      '<p class="small">' + (darf ? 'Bausteine, Zeitraum und Vergleiche speichert Delta je Mandant als Vorlage für ' + CR_EMPF[c.empf].name + '. ' : '') + 'In der Vorschau öffnet jeder unterstrichene Wert seine Herkunft. Das PDF trägt Datenstand und Aussagequalität auf jeder Seite.</p></div>';
    const zm = S.crZoom || 'breite', zp = zm === 'breite' ? '' : Math.round(zm * 100) + ' %';
    const zoomLeiste = '<div class="cr-zoom" role="group" aria-label="Zoom der Vorschau"><span class="cr-blatt"><button class="eb" data-act="crseite" data-d="-1" title="Vorige Seite" aria-label="Vorige Seite">‹</button><span class="small cr-seitenr">Seite 1</span><button class="eb" data-act="crseite" data-d="1" title="Nächste Seite" aria-label="Nächste Seite">›</button></span><button class="eb" data-act="crzoom" data-z="-" title="Verkleinern" aria-label="Verkleinern">−</button><span class="small cr-zoomwert">' + (zp || 'Fensterbreite') + '</span><button class="eb" data-act="crzoom" data-z="+" title="Vergrößern" aria-label="Vergrößern">+</button>' +
      '<button class="eb' + (zm === 'breite' ? ' on' : '') + '" data-act="crzoom" data-z="breite" title="Seiten so breit wie das Vorschaufenster">Fensterbreite</button><button class="eb' + (zm === 1 ? ' on' : '') + '" data-act="crzoom" data-z="1" title="Originalgröße (A4 quer)">100 %</button></div>';
    const vorschau = '<div class="card cr-vorschau">' + zoomLeiste + '<iframe class="rb-vorschau cr-frame" title="Vorschau des Controlling-Reports" srcdoc="' + esc(crHtml(c, text, { klick: true })) + '"></iframe></div>';
    return { title: 'Controlling-Report', crumb: esc(md().name) + ' · Grundgerüst wie der Controlling-Bericht aus DATEV und Agenda, mit den Kennzahlen des Branchenpakets · PDF und Daten als Excel',
      html: '<div class="row cr-row">' + konf + vorschau + '</div>' + archiv };
  };
  // Vorschau: Seiten auf die Breite einpassen; Klick auf einen Wert in der Vorschau löst dieselbe Aktion in Delta aus
  function crRahmen() {
    const f = document.querySelector('.cr-frame'); if (!f || f.__cr) return; f.__cr = 1;
    const an = () => { const doc = f.contentDocument; if (!doc || !doc.body) return;
      // Zoom: „Fensterbreite“ passt die Seiten an die Breite des Vorschaufensters an (auch größer als A4), sonst fester Faktor
      const pass = () => { const b = doc.querySelector('.seite'); if (!b) return; const breit = (f.clientWidth - 30) / (b.offsetWidth || 1123), zm = S.crZoom || 'breite';
        const z = zm === 'breite' ? breit : zm; doc.body.style.zoom = z;
        // In Fensterbreite ist das Vorschaufenster genau eine A4-Seite hoch (210 mm + Rand); geblättert wird Seite für Seite
        f.style.height = zm === 'breite' ? Math.round((210 / 25.4 * 96 + 28) * z) + 'px' : ''; const w = document.querySelector('.cr-zoomwert'); if (w) w.textContent = zm === 'breite' ? 'Fensterbreite · ' + Math.round(z * 100) + ' %' : Math.round(z * 100) + ' %'; };
      f.__pass = pass;
      const seiteNr = () => { const ss = [...doc.querySelectorAll('.seite')], y = doc.scrollingElement.scrollTop + 40; let k = 0; ss.forEach((x, i) => { if (x.getBoundingClientRect().top + doc.scrollingElement.scrollTop <= y * 1) k = i; }); return [k, ss.length]; };
      const zeigeNr = () => { const [k, n] = seiteNr(), w = document.querySelector('.cr-seitenr'); if (w) w.textContent = 'Seite ' + (k + 1) + ' von ' + n; };
      f.__blatt = (d) => { const ss = doc.querySelectorAll('.seite'), [k] = seiteNr(), z = ss[Math.max(0, Math.min(ss.length - 1, k + d))]; if (z) doc.scrollingElement.scrollTo({ top: z.offsetTop * (parseFloat(doc.body.style.zoom) || 1) - 2, behavior: 'smooth' }); };
      doc.addEventListener('scroll', zeigeNr, { passive: true }); zeigeNr();
      pass(); new ResizeObserver(pass).observe(f);
      doc.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el) return; e.preventDefault();
        const t = document.createElement('span'); Object.entries(el.dataset).forEach(([k, v]) => { t.dataset[k] = v; }); t.hidden = true; document.body.appendChild(t); t.click(); t.remove(); }); };
    f.addEventListener('load', an); if (f.contentDocument && f.contentDocument.readyState === 'complete') an();
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (a === 'crhr') return hkZeigen(() => crHrDrawer(el.dataset.k, +el.dataset.bis), !!el.closest('#drawer'));
    if (a === 'crliq') return hkZeigen(() => crLiqDrawer(el.dataset.id, +el.dataset.von, +el.dataset.bis, el.dataset.art), !!el.closest('#drawer'));
    if (a === 'crop') return hkZeigen(() => crOpDrawer(+el.dataset.vz), !!el.closest('#drawer'));
    if (a === 'crseite') { const f = document.querySelector('.cr-frame'); if (f && f.__blatt) f.__blatt(+el.dataset.d); return; }
    if (a === 'crzoom') { const f = document.querySelector('.cr-frame'), b = f && f.contentDocument && f.contentDocument.querySelector('.seite'); const aktuell = S.crZoom && S.crZoom !== 'breite' ? S.crZoom : (b ? (f.clientWidth - 30) / (b.offsetWidth || 1123) : 1);
      const stufen = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2], z = el.dataset.z;
      S.crZoom = z === 'breite' ? 'breite' : z === '1' ? 1 : z === '+' ? (stufen.find((x) => x > aktuell + 0.01) || 2) : ([...stufen].reverse().find((x) => x < aktuell - 0.01) || 0.5);
      document.querySelectorAll('.cr-zoom .eb[data-z="breite"], .cr-zoom .eb[data-z="1"]').forEach((x) => x.classList.toggle('on', String(S.crZoom) === x.dataset.z));
      if (f && f.__pass) f.__pass(); return; }
    if (!['crdruck', 'crxlsx', 'crfrei', 'crarch', 'crarchdruck', 'crtextneu'].includes(a)) return;
    const c = crCfg(), text = (document.getElementById('cr-text') || {}).value || crZusammenfassung(c);
    if (a === 'crtextneu') { S.crText = null; render(); return; }
    if (a === 'crdruck' && flag('export')) { berichtDrucken(crHtml(c, text)); protokoll('Controlling-Report PDF: ' + md().name + ' ' + crZeit(c.von, c.bis) + ' für ' + CR_EMPF[c.empf].name); return; }
    if (a === 'crxlsx' && flag('export')) return crExcel(c);
    if (a === 'crfrei' && flag('frei') && crDarf()) {
      const r = { id: 'CR-' + Date.now().toString(36), empf: c.empf, zeit: (c.sicht === 'kum' ? 'kumuliert ' : '') + crZeit(c.von, c.bis), teile: c.teile, am: jetzt(), von: ich().name, stand: STAND_TXT(), html: crHtml(c, text) };
      const ar = crStore().archiv; ar.push(r); while (ar.length > 12) ar.shift(); crSpeichern();
      protokoll('Controlling-Report freigegeben: ' + md().name + ' ' + r.zeit + ' für ' + CR_EMPF[c.empf].name); render(); alertHint('Report freigegeben und archiviert.'); return;
    }
    const r = crStore().archiv.find((x) => x.id === el.dataset.id); if (!r || !crEmpfErlaubt().includes(r.empf)) return;
    if (a === 'crarch') return drawer('Controlling-Report ' + r.zeit, CR_EMPF[r.empf].name + ' · freigegeben ' + r.am + ' von ' + esc(r.von), '<iframe class="rb-vorschau" style="height:78vh" title="Freigegebener Report" srcdoc="' + esc(r.html) + '"></iframe>', true);
    if (a === 'crarchdruck' && flag('export')) berichtDrucken(r.html);
  });
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.crmonat) { S.crMonat = +el.value; render(); return; }
    if (el.dataset.crset) { crVorlageSetzen(el.dataset.crset, el.value); render(); return; }
    if (el.dataset.crteil) { crVorlageSetzen('teil', [el.dataset.crteil, el.checked]); render(); }
  });
  document.addEventListener('input', (e) => { if (e.target.dataset && e.target.dataset.crtext) { const c = crCfg(); S.crText = { k: c.empf + ':' + S.mandant + ':' + c.bis + ':' + c.sicht, t: e.target.value }; clearTimeout(window.__crt); window.__crt = setTimeout(() => { const f = document.querySelector('.cr-frame'); if (f) { f.__cr = 0; f.srcdoc = crHtml(crCfg(), S.crText.t, { klick: true }); crRahmen(); } }, 700); } });

  // =====================================================================
  // Ebenen-Knöpfe (29.12.2026, Wunsch von Patrick): Jede Tabelle mit aufklappbaren Zeilen bekommt oben „Ebenen 1 · 2 (· 3)“
  // wie die Gliederung in Excel. 1 = nur Überschriften und Summen, 2 = dazu die erste Ebene, 3 = auch die zweite (Planung, Cockpit).
  // Einzelne Zeilen bleiben per Klick auf- und zuklappbar; danach ist kein Knopf mehr hervorgehoben.
  // =====================================================================
  const EB_SPEICHER = { budtog: (d) => [S.budOpen, d.k], bwatog: (d) => [S.bwaOpen, d.k], erwtog: (d) => [S.erwOpen, d.p], liqtog: (d) => [S.liqOpen, d.id], treetog: (d) => [S[d.o], d.p] };
  const ebTiefe = (b) => ((b.dataset.act === 'treetog' && ['planOpen', 'cockOpen', 'kachOpen'].includes(b.dataset.o)) || b.dataset.act === 'liqtog' ? 3 : 2);
  const ebSetzen = (b, v) => { const f = EB_SPEICHER[b.dataset.act]; if (!f) return false; const [o, k] = f(b.dataset); if (!o || !!o[k] === v) return false; o[k] = v; return true; };
  const ebKarten = () => [...document.querySelectorAll('main .card')].filter((c) => c.querySelector('button.tog'));
  const ebTogs = (c) => [...c.querySelectorAll('button.tog')].filter((b) => EB_SPEICHER[b.dataset.act]);
  // Ebene n: alles zu, dann Schicht für Schicht öffnen, bis Ebene n sichtbar ist; tiefere Zeilen bleiben zu
  function ebeneSetzen(nr, n) {
    let c = ebKarten()[nr]; if (!c) return;
    ebTogs(c).forEach((b) => ebSetzen(b, false)); render();
    const gesehen = new Set();
    for (let d = 0; d < 4; d++) {
      c = ebKarten()[nr]; if (!c) return;
      const neu = ebTogs(c).filter((b) => { const k = b.dataset.act + '|' + (b.dataset.o || '') + '|' + (b.dataset.k || b.dataset.p || b.dataset.id); if (gesehen.has(k)) return false; gesehen.add(k); return true; });
      if (!neu.length) break;
      let geaendert = false; neu.forEach((b) => { if (ebSetzen(b, d < n - 1)) geaendert = true; });
      if (geaendert) render(); if (d >= n - 1) break;
    }
    S.ebene = { r: location.hash, nr, n }; render();
  }
  function ebenenKnoepfe() {
    ebKarten().forEach((c, nr) => {
      if (c.querySelector('.ebenen')) return;
      const max = Math.max(...ebTogs(c).map(ebTiefe), 2), akt = S.ebene && S.ebene.r === location.hash && S.ebene.nr === nr ? S.ebene.n : 0;
      const txt = { 1: 'nur Überschriften und Summen', 2: 'mit der ersten Ebene (z. B. Konten)', 3: c.querySelector('[data-o="planOpen"]') ? 'alle Ebenen bis KOST1 und KOST2' : 'alle Ebenen aufgeklappt' };
      const box = document.createElement('div'); box.className = 'ebenen'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Ebenen aufklappen');
      box.innerHTML = '<span class="small">Ebenen</span>' + [1, 2, 3].filter((n) => n <= max).map((n) => '<button class="eb' + (akt === n ? ' on' : '') + '" data-act="ebene" data-nr="' + nr + '" data-n="' + n + '" title="Ebene ' + n + ': ' + (n === max && n === 2 ? 'alle Zeilen aufgeklappt' : txt[n]) + '" aria-pressed="' + (akt === n) + '">' + n + '</button>').join('');
      const hd = c.querySelector(':scope > .hd'); if (hd) hd.appendChild(box); else c.insertBefore(box, c.firstChild);
    });
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.dataset.act === 'ebene') { e.preventDefault(); ebeneSetzen(+el.dataset.nr, +el.dataset.n); return; }
    if (EB_SPEICHER[el.dataset.act]) S.ebene = null;   // Handarbeit: kein Knopf mehr hervorgehoben
  }, true);

  function render() {
    KZX = null;   // Kennzahlen wieder für den aktuellen Monat der Ansicht
    const route = (location.hash.replace('#/', '') || 'mandanten').split('?')[0];
    const mm = meineMandanten(); if (!mm.find((x) => x.id === S.mandant) && mm.length) S.mandant = mm[0].id;
    const recht = permR(route);
    S.ro = recht === 1;
    const view = recht < 1 ? V.keinzugriff : V[route] || V.mandanten;
    const v = view();
    document.getElementById('app').innerHTML = leiste() + reiter(route) + '<div class="rumpf">' + side(route) + '<div class="menue-bg" data-act="menuezu"></div><div class="main">' + top(v.title, v.crumb, v.right) + '<main class="page' + (S.ro ? ' ro' : '') + '">' + (S.ro ? '<div class="hint" style="padding:8px 12px">Nur-Lese-Zugriff: Ihre Rolle „' + U.rollen[ich().rolle].name + '“ kann diesen Bereich ansehen, aber nicht ändern.</div>' : '') + v.html + '</main></div></div>';
    document.title = 'Delta – ' + v.title;
    document.getElementById('app').classList.toggle('menue-auf', !!S.menueAuf && !S.menuePin);
    document.getElementById('app').classList.toggle('menue-pin', !!S.menuePin);
    const pg = document.querySelector('main.page'); if (pg) { tipsAus(document.getElementById('app')); ohneWaehrung(pg); tabellenAusbauen(pg, route); wirkungVorschau(); }
    fitChart(); fitVcharts(); crRahmen(); ebenenKnoepfe();
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]'); if (!el) return;
    const a = el.dataset.act;
    if (a === 'close') { HK.stapel = []; return closeDrawer(); }
    if (['bhk', 'w13', 'w13s', 'w13b', 'bil', 'bilkto', 'ohk', 'hkback', 'pkkz', 'pktr', 'pkbwa', 'pkkto', 'ustb', 'mindvs', 'wcw', 'wcb'].includes(a)) return herkunftAktion(a, el);
    if (['konto', 'abmelden', 'mfa-ein', 'mfa-ok', 'mfa-aus', 'thema'].includes(a)) { kontoAktion(a, el); return; }
    if (a === 'musterreset') { if (!siehtMuster(ich())) return; drawer('Mustermandanten zurücksetzen', 'Ausgangsstand für die nächste Präsentation',
      '<p>Alle Änderungen an den Mustermandanten in diesem Browser gehen verloren: Pläne und Teilpläne, Budgets, Regeln und Anfragen, Obligo, Risiko und Befunde, Kommentare, Vorlagen und freigegebene Controlling-Reports, Stammdaten wie Umsatzsteuersätze. Echte Mandanten, Benutzer und das Protokoll bleiben unverändert.</p>' +
      '<div style="display:flex;gap:8px;margin-top:14px"><button class="btn" data-act="musterja">Jetzt zurücksetzen</button><button class="btn gh keep" data-act="close">Abbrechen</button></div>'); return; }
    if (a === 'musterja') { if (!siehtMuster(ich())) return; musterZuruecksetzen(); return; }
    if (a === 'menue') { if (S.menuePin) { S.menuePin = false; S.menueAuf = false; try { localStorage.setItem('delta-menue', 'zu'); } catch (x) {} } else S.menueAuf = !S.menueAuf; render(); if (S.menueAuf) { const f = document.querySelector('#hauptmenue a.nav.on') || document.querySelector('#hauptmenue a.nav'); if (f) f.focus(); } return; }
    if (a === 'reiter') { const i = +el.dataset.i; S.reiterAuf = S.reiterAuf === i ? null : i; render(); const f = document.querySelector('.reiter .rm a.on') || document.querySelector('.reiter .rm a'); if (f && S.reiterAuf != null && e.detail === 0) f.focus(); return; }
    if (a === 'menuezu') { S.menueAuf = false; render(); return; }
    if (a === 'menuepin') { S.menuePin = !S.menuePin; S.menueAuf = false; try { localStorage.setItem('delta-menue', S.menuePin ? 'angeheftet' : 'zu'); } catch (x) {} render(); return; }
    if (a === 'erwtog') { S.erwOpen[el.dataset.p] = !S.erwOpen[el.dataset.p]; render(); return; }
    if (a === 'ksicht') { if (KB) kontoBuchungen(KB.nr, KB.von, KB.bis, KB.art, el.dataset.v, KB.zurueck); return; }
    if (a === 'kmon') { if (KB) kontoBuchungen(KB.nr, +el.dataset.j, +el.dataset.j, 'ist', 'buch', { label: M[KB.von].kurz + ' – ' + M[KB.bis].kurz, nr: KB.nr, von: KB.von, bis: KB.bis, art: KB.art, sicht: KB.sicht }); return; }
    if (a === 'kback') { if (KB && KB.zurueck) { const z = KB.zurueck; kontoBuchungen(z.nr, z.von, z.bis, z.art, z.sicht); } return; }
    if (a === 'partner') return partnerDrawer(el.dataset.p);
    if (a === 'budtog') { S.budOpen[el.dataset.k] = !S.budOpen[el.dataset.k]; render(); return; }
    if (a === 'budget') { const id = el.dataset.id; return hkZeigen(() => budgetDrawer(id), !!el.closest('#drawer')); }
    if (a === 'oblent') { if (permR('obligo') !== 2) return; const st = oblStand(); st.entscheid[el.dataset.k] = el.dataset.v; oblSpeichern(); protokoll('Obligo: ' + el.dataset.k.replace('|', ' · ') + (el.dataset.v === 'gebucht' ? ' als schon gebucht markiert' : ' als noch nicht gebucht bestätigt')); render(); return; }
    if (a === 'oblok') { if (!OBLV || permR('obligo') !== 2) return; const st = oblStand(); st.posten = OBLV.posten; st.quelle = { datei: OBLV.datei, am: jetzt(), zeilen: OBLV.posten.length }; const keys = st.posten.map(oblKey); Object.keys(st.entscheid).forEach((k) => { if (!keys.includes(k)) delete st.entscheid[k]; }); oblSpeichern(); protokoll('Obligo importiert: ' + OBLV.datei + ', ' + OBLV.posten.length + ' Belege'); const n = OBLV.posten.length; OBLV = null; S.oblTab = 'uebersicht'; render(); alertHint(n + ' Belege übernommen. Budgets, erwartete Zahlungen und die 13-Wochen-Prognose rechnen jetzt mit dem neuen Stand.'); return; }
    if (a === 'ustok') {
      if (permR('daten') !== 2) return;
      const nr = el.dataset.k, m = md(), inp = document.querySelector('[data-ust="' + nr + '"]'), grund = ((document.querySelector('[data-ustg="' + nr + '"]') || {}).value || '').trim();
      const v = inp ? zahlAus(inp.value.replace('%', '').trim() || 'x') : null; if (v == null || v < 0 || v >= 100) { alertHint('Bitte einen Umsatzsteuersatz zwischen 0 und 99 % angeben.'); return; }
      const u = ustSatz(nr); if (u.quelle === 'festgelegt' && u.satz === v && !grund) return render();
      const e = MST[m.id] = MST[m.id] || {}; e.ust = e.ust || {}; (e.ust[nr] = e.ust[nr] || []).push({ satz: v, grund, wer: ich().name, am: jetzt(), alt: u.satz });
      mstSpeichern(); delete cache[m.id]; protokoll(m.name + ': Umsatzsteuersatz Konto ' + nr + ' ' + ustTxt(u.satz) + ' → ' + ustTxt(v)); render(); return;
    }
    if (a === 'oblweg') { OBLV = null; render(); return; }
    if (a === 'oblmuster') { e.preventDefault(); if (permR('obligo') !== 2) return; delete OBL[S.mandant]; oblStand(); oblSpeichern(); OBLV = null; protokoll('Obligo: Musterdaten wiederhergestellt'); render(); return; }
    if (a === 'bfrei' || a === 'bab') {
      const an = BS().anfragen.find((x) => x.id === el.dataset.id); if (!an || !darfEntscheiden(an)) return;
      if (a === 'bfrei' && angebotNoetig(an) && !hatAngebot(an)) { alertHint('Freigabe erst mit Angebot oder Kostenvoranschlag als Anlage (Regel ab ' + eur(BS().regeln.angebot) + ').'); return; }
      const n = naechster(an), ok = a === 'bfrei', grund = ok ? '' : (document.getElementById('grund-' + an.id) || {}).value || '';
      const stufen = weg(an);
      an.schritte.push({ wer: n.wer, am: jetzt(), ok, grund: grund || undefined, vertretung: n.wer !== ich().id ? ich().name : undefined });
      an.status = !ok ? 'abgelehnt' : an.schritte.length >= stufen.length ? 'freigegeben' : 'offen';
      budSpeichern(); protokoll('Anfrage ' + an.id + ' ' + (ok ? 'freigegeben' : 'abgelehnt') + (n.wer !== ich().id ? ' (in Vertretung für ' + uName(n.wer) + ')' : '') + ': ' + an.text + ', ' + eur(an.betrag));
      render(); alertHint('Anfrage ' + an.id + (an.status === 'freigegeben' ? ' freigegeben. Der Betrag zählt jetzt als zugesagt.' : an.status === 'abgelehnt' ? ' abgelehnt.' : ' freigegeben, weiter an ' + uName(naechster(an).wer) + '.')); return;
    }
    if (a === 'banfrage') {
      const g = (i) => (document.getElementById(i) || {}).value || '';
      const betrag = zahlAus(g('nb-betrag')) || 0;
      if (!g('nb-text').trim() || betrag <= 0) { alertHint('Bitte Bezeichnung und Betrag angeben.'); return; }
      const an = { id: 'A-' + String(101 + BS().anfragen.length).padStart(4, '0'), status: 'offen', budget: g('nb-budget'), ka: g('nb-ka'), text: g('nb-text').trim(), lieferant: g('nb-lief').trim() || '–', betrag, vert: g('nb-vert'), von: g('nb-von').trim() || ich().name, am: jetzt(), schritte: [] };
      if (BS().regeln.ueber === 'block' && wirkung(an).hrNach > BS().regeln.grenze) { alertHint('Die Anfrage würde das Budget überschreiten und ist nach den Regeln gesperrt.'); return; }
      if (angebotNoetig(an) && !ANL_NEU.some((x) => x.art !== 'sonstiges')) { alertHint('Für Anfragen ab ' + eur(BS().regeln.angebot) + ' ist ein Angebot oder Kostenvoranschlag als Anlage erforderlich.'); return; }
      anfrageMitAnlagen(an); return;
    }
    if (a === 'zreset') { const m = S.mandant; if (U.zugriff[m]) delete U.zugriff[m][el.dataset.u]; if (U.zflags[m]) delete U.zflags[m][el.dataset.u]; protokoll(md().name + ': ' + U.benutzer.find((b) => b.id === el.dataset.u).name + ' auf Rolle zurückgesetzt'); render(); return; }
    if (a === 'mandant') { S.mandant = el.dataset.v; return; }
    if (a === 'set') { const k = el.dataset.k, v = el.dataset.v; S[k] = isNaN(+v) || k === 'mandant' ? v : +v; render(); return; }
    if (a === 'liqtog') { e.stopPropagation(); S.liqOpen[el.dataset.id] = !S.liqOpen[el.dataset.id]; render(); return; }
    if (a === 'cocktog') { S.cockOpen[el.dataset.k] = !S.cockOpen[el.dataset.k]; render(); return; }
    if (a === 'bwatog') { S.bwaOpen[el.dataset.k] = !S.bwaOpen[el.dataset.k]; render(); return; }
    if (a === 'liqcell') { const id = el.dataset.id, i = +el.dataset.i; return hkZeigen(() => liqDrawer(id, i), false); }
    if (a === 'bestand') return bestandDrawer(+el.dataset.i);
    if (['kzlneu', 'gastneu', 'gastweg', 'supneu', 'supende'].includes(a)) { kanzleiAktion(a, el); return; }
    if (a === 'als') { U.aktiv = el.dataset.id; protokoll('Ansicht gewechselt zu ' + ich().name); S.erledigt = {}; location.hash = '#/mandanten'; render(); return; }
    if (a === 'ustatus') { const b = U.benutzer.find((x) => x.id === el.dataset.id); b.status = el.dataset.v; if (el.dataset.v === 'aktiv' && b.zuletzt === '–') b.zuletzt = jetzt(); protokoll(b.name + ': Status ' + el.dataset.v); render(); return; }
    if (a === 'invite') { const n = document.getElementById('inv-name').value.trim(), m = document.getElementById('inv-mail').value.trim(), r = document.getElementById('inv-rolle').value, ms = [...document.querySelectorAll('.inv-m:checked')].map((x) => x.value);
      if (!n || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) { document.getElementById('inv-msg').innerHTML = '<span class="neg">Bitte Name und gültige E-Mail angeben.</span>'; return; }
      if (U.benutzer.some((b) => b.mail.toLowerCase() === m.toLowerCase())) { document.getElementById('inv-msg').innerHTML = '<span class="neg">Diese E-Mail ist schon angelegt.</span>'; return; }
      const kz = istAdmin() ? ((document.getElementById('inv-k') || {}).value || BETREIBER) : benKanzlei(ich());
      if (r === 'admin' && (!istAdmin() || kz !== BETREIBER)) { document.getElementById('inv-msg').innerHTML = '<span class="neg">Die Rolle Administrator gibt es nur beim Betreiber.</span>'; return; }
      if (ms.some((x) => kanzleiVon(x) !== kz)) { document.getElementById('inv-msg').innerHTML = '<span class="neg">Bitte nur Mandanten der Kanzlei „' + esc(kanzleiObj(kz).name) + '“ auswählen.</span>'; return; }
      U.benutzer.push(Object.assign({ id: 'u' + Date.now(), name: n, mail: m, rolle: r, mandanten: r === 'admin' ? ['*'] : ms, status: 'eingeladen', mfa: false, zuletzt: '–' }, kz !== BETREIBER ? { kanzlei: kz } : {})); protokoll(n + ' eingeladen (Rolle ' + U.rollen[r].name + (kz !== BETREIBER ? ', ' + kanzleiObj(kz).name : '') + ')'); render(); return; }
    if (a === 'rolleneu') { if (!istAdmin()) return; const n = document.getElementById('rn-name').value.trim(), von = document.getElementById('rn-von').value; if (!n) return; const k = 'r' + Date.now(); U.rollen[k] = JSON.parse(JSON.stringify(U.rollen[von])); U.rollen[k].name = n; U.rollen[k].fest = false; U.rollen[k].beschr = 'Kopie von ' + U.rollen[von].name; protokoll('Rolle „' + n + '“ angelegt'); render(); return; }
    if (a === 'ureset') { if (!istAdmin()) return; U = STANDARD(); speichern(); render(); return; }
    if (a === 'treetog') { const o = el.dataset.o, pth = el.dataset.p; S[o][pth] = !S[o][pth]; render(); return; }
    if (a === 'kachel') { S.kachel = S.kachel === el.dataset.k ? '' : el.dataset.k; render(); return; }
    if (a === 'kbuch') return kontoBuchungen(el.dataset.nr, +el.dataset.von, +el.dataset.bis, el.dataset.art);
    if (a === 'herkunft') return herkunft(el.dataset.k, el.dataset.art, +el.dataset.von, +el.dataset.bis);
    if (a === 'liqherkunft') return liqHerkunft();
    if (a === 'buchungen') return buchungenDrawer(el.dataset.nr, +el.dataset.i);
    if (a === 'kontojahr') { return kontoBuchungen(el.dataset.nr, JI(Y0, 1), iIst, 'ist'); }
    if (a === 'kontojahr_alt') { const k = data().konten[el.dataset.nr]; const ms = M.map((m, j) => [m, j]).filter(([m, j]) => m.y === Y0 && j <= iIst); drawer('Konto ' + k.nr + ' · ' + esc(k.name), Y0 + ' je Monat · Klick auf einen Monat zeigt die Buchungen', '<table class="t"><thead><tr><th class="l">Monat</th><th>Plan</th><th>Ist</th><th>Δ</th></tr></thead><tbody>' + ms.map(([m, j]) => '<tr><td class="l">' + m.lang + '</td><td class="small">' + eur(k.plan[j]) + '</td><td class="click" data-act="buchungen" data-nr="' + k.nr + '" data-i="' + j + '">' + eur(k.ist[j]) + '</td><td>' + sg(k.ist[j] - k.plan[j]) + '</td></tr>').join('') + '<tr class="s"><td class="l">Summe</td><td>' + eur(sum(ms.map(([m, j]) => k.plan[j]))) + '</td><td>' + eur(sum(ms.map(([m, j]) => k.ist[j]))) + '</td><td></td></tr></tbody></table>'); return; }
    if (a === 'kpi') { e.preventDefault(); if (e.target.closest('[data-act="fav"]')) return; const kid = el.dataset.id, imDr = !!el.closest('#drawer');
      // Kennzahl aus dem Controlling-Report: Monat und Zeitraum des Reports; aus einem Detailfenster heraus bleibt der Kontext, sonst gilt die Ansicht
      const kx = el.dataset.kzi != null ? { i: +el.dataset.kzi, basis: +el.dataset.kzb } : imDr ? KZX : null;
      return hkZeigen(() => { KZX = kx; kpiDrawer(kid); }, imDr); }
    if (a === 'fav') { e.stopPropagation(); favs()[el.dataset.id] = !favs()[el.dataset.id]; render(); return; }
    if (a === 'erledigt') { S.erledigt[el.dataset.v] = true; render(); return; }
    if (a === 'kat') { const t = data().transaktionen.find((x) => x.id === el.dataset.id); t.unkat = false; render(); return; }
    if (a === 'reset') {
      const p = aktPlan(); if (!planDarf(p)) return;
      if (S.teil === 'wc') {
        const ks = Object.keys(p.meta).filter((mk) => mk.startsWith('wc:') && p.wc); if (!ks.length) return;
        ks.forEach((mk) => { const [, k, j] = mk.split(':'); if ('vonW' in p.meta[mk]) p.wc[k][+j] = p.meta[mk].vonW; delete p.meta[mk]; });
        pLogP(p, ks.length + ' Laufzeiten auf den Stand beim Anlegen zurückgesetzt', { keys: WC_ARTEN.map(([k]) => 'wc:' + k) }); planGeaendert(); render(); return;
      }
      if (S.teil !== 'erg') { S.man[p.id] = {}; S.meta[p.id] = {}; pLog('Teilplan zurückgesetzt'); render(); return; }
      const eig = Object.keys(p.meta).filter((mk) => p.z[mk.slice(0, mk.lastIndexOf(':'))]), n = eig.length; if (!n) return;
      eig.forEach((mk) => { const x = mk.lastIndexOf(':'); p.z[mk.slice(0, x)].w[+mk.slice(x + 1)] = p.meta[mk].von; });
      const keys = [...new Set(eig.map((mk) => mk.slice(0, mk.lastIndexOf(':'))))];
      eig.forEach((mk) => { delete p.meta[mk]; }); pLogP(p, n + ' geänderte Werte auf den Stand beim Anlegen zurückgesetzt', { keys }); planGeaendert(); render(); return;
    }
    if (a === 'pzeile') { S.pz = S.pz === el.dataset.k ? '' : el.dataset.k; render(); return; }
    if (a === 'perszu') { e.preventDefault(); S.plan = el.dataset.p; S.teil = 'pers'; closeDrawer(); if (location.hash !== '#/planung') location.hash = '#/planung'; else render(); return; }
    if (a === 'pershk') return hkZeigen(() => persHk(el.dataset.p, el.dataset.e, el.dataset.id, el.dataset.j), !!el.closest('#drawer'));
    if (a === 'zehk') return hkZeigen(() => zeHk(el.dataset.e, el.dataset.f, el.dataset.i, el.dataset.n, el.dataset.abt || null), !!el.closest('#drawer'));
    if (a === 'zeok') { zeUebernehmen(); return; }
    if (a === 'zeweg') { ZEV = null; render(); return; }
    if (a === 'zemuster') { e.preventDefault(); if (permR('personal') !== 2 || !md().muster) return; delete ZEF[md().id]; zefSpeichern(); protokoll(md().name + ': Musterdaten der Zeiterfassung wiederhergestellt'); render(); return; }
    if (a === 'leisthk') return hkZeigen(() => leistHk(el.dataset.p, el.dataset.e, el.dataset.id, el.dataset.j), !!el.closest('#drawer'));
    if (a === 'leistl') { e.preventDefault(); if (aktPlan().leist) leistDrawer(el.dataset.l || ''); return; }
    if (a === 'leistzu') { e.preventDefault(); S.teil = 'menge'; const g = grundPlan(BUDJAHR + 1) || grundPlan(BUDJAHR); if (g) S.plan = g.id; closeDrawer(); if (location.hash !== '#/planung') location.hash = '#/planung'; else render(); return; }
    if (a === 'leisttog') { S.leistOffen[el.dataset.k] = !S.leistOffen[el.dataset.k]; render(); return; }
    if (a === 'leisteinr') {
      const p = aktPlan(); if (!planDarf(p) || p.leist) return;
      const g = PLAENE().find((x) => x.grund && x.leist && x.jahr === p.jahr && x !== p) || PLAENE().find((x) => x.grund && x.leist && x.jahr === p.jahr - 1);
      if (leistEinrichten(S.mandant, p, g)) { pLogP(p, 'Teilplan Leistung und Mengen eingerichtet (' + p.leist.quelle + ')', { keys: ['leist:preise'] }); protokoll('Plan „' + p.titel + '“: Teilplan Leistung und Mengen eingerichtet'); planGeaendert(); }
      else alertHint('Der Plan enthält keine Erlöse; ohne sie lässt sich der Teilplan nicht einrichten.');
      render(); return;
    }
    if (a === 'leistok' || a === 'leistweg') {
      const p = aktPlan(); if (!planDarf(p) || !p.leist) return;
      const lid = el.dataset.l, alt = p.leist.leistungen.find((x) => x.id === lid);
      if (a === 'leistweg') { if (!alt) return; p.leist.leistungen = p.leist.leistungen.filter((x) => x !== alt); pLogP(p, 'Leistung „' + alt.bez + '“ gelöscht', { keys: ['leist:' + lid] }); leistRechnen(p); planGeaendert(); closeDrawer(); render(); return; }
      const f = leistSpeichern(p, lid, +el.dataset.ne || 0, +el.dataset.nm || 0); if (f) { drawerHinweis(f); return; }
      planGeaendert(); closeDrawer(); render(); return;
    }
    if (a === 'fedit') { e.preventDefault(); e.stopPropagation(); return formelDrawer(el.dataset.id || ''); }
    if (a === 'fprf') return formelDrawer(el.dataset.id || '', '', formelEntwurf());
    if (a === 'fok' || a === 'fpaket' || a === 'fweg') {
      const id = el.dataset.id || '', x = formelEntwurf(), r = formelSpeichern(id, a === 'fok' ? 'speichern' : a === 'fpaket' ? 'paket' : 'weg');
      if (typeof r === 'string' && r) return formelDrawer(id, r, x);
      render(); if (a === 'fweg') return closeDrawer(); return formelDrawer(r && r.id ? r.id : id);
    }
    if (a === 'persst') { e.preventDefault(); if (aktPlan().pers) persStelleDrawer(el.dataset.s || ''); return; }
    if (a === 'perseinr') {
      const p = aktPlan(); if (!planDarf(p) || p.pers) return;
      const g = PLAENE().find((x) => x.grund && x.pers && x.jahr === p.jahr && x !== p) || PLAENE().find((x) => x.grund && x.pers && x.jahr === p.jahr - 1);
      if (persEinrichten(S.mandant, p, g)) { pLogP(p, 'Teilplan Personal eingerichtet (' + p.pers.quelle + ')', { keys: ['pers:tarif'] }); protokoll('Plan „' + p.titel + '“: Teilplan Personal eingerichtet'); planGeaendert(); }
      render(); return;
    }
    if (a === 'persstok' || a === 'persstweg') {
      const p = aktPlan(); if (!planDarf(p) || !p.pers) return;
      const sid = el.dataset.s, alt = p.pers.stellen.find((x) => x.id === sid);
      if (a === 'persstweg') { if (!alt) return; p.pers.stellen = p.pers.stellen.filter((x) => x !== alt); pLogP(p, 'Personal: Stelle „' + alt.bez + '“ gelöscht', { keys: ['pers:' + sid] }); persRechnen(p); planGeaendert(); closeDrawer(); render(); return; }
      const g = (id) => (document.getElementById(id) || {}).value, zahl = (id, def) => { const t = String(g(id) == null ? '' : g(id)).trim(); return t === '' ? def : zahlAus(t); };
      const bez = String(g('ps-bez') || '').trim(), k1 = String(g('ps-k1') || '').replace(/\D/g, ''), konto = g('ps-konto') === PERS_LOHN ? PERS_LOHN : PERS_GEHALT;
      const gehalt = document.getElementById('ps-gehalt') ? zahl('ps-gehalt', null) : alt.gehalt, kp = zahl('ps-koepfe', null), wg = zahl('ps-wg', 0), ug = zahl('ps-ug', 0);
      const art = PERS_ARTEN.some((x) => x[0] === g('ps-art')) ? g('ps-art') : 'vz', wstdE = art === 'vz' ? null : zahl('ps-wstd', null);
      if (!bez) { drawerHinweis('Bitte eine Bezeichnung angeben.'); return; }
      if (art !== 'vz' && String(g('ps-wstd') || '').trim() !== '' && (wstdE == null || wstdE <= 0 || wstdE > 60)) { drawerHinweis('Bitte Wochenstunden je Kopf zwischen 0 und 60 angeben.'); return; }
      if (PERS_ART_STD.includes(art) && wstdE == null) { drawerHinweis('Bei ' + persArtName(art) + ' bitte die Wochenstunden je Kopf angeben.'); return; }
      if (gehalt == null || gehalt < 0) { drawerHinweis('Bitte ein Ø-Gehalt je Kopf angeben (0 oder mehr).'); return; }
      if ((kp != null && (kp < 0 || kp > 9999)) || wg == null || ug == null || wg < 0 || ug < 0 || wg > 200 || ug > 200) { drawerHinweis('Bitte Köpfe zwischen 0 und 9.999 und Sonderzahlungen zwischen 0 und 200 % angeben.'); return; }
      const st = alt || { id: persNeuId(p), koepfe: Array(12).fill(1) }, sig = (x) => JSON.stringify([x.bez, x.konto, x.k1, x.gehalt, x.wg, x.ug, persArt(x), x.wstd || null]), vorher = alt ? sig(alt) : '';
      const artAlt = alt ? persArt(alt) + (alt.wstd ? ' ' + alt.wstd : '') : '';
      Object.assign(st, { bez, konto, k1, art, wstd: wstdE == null ? null : Math.round(wstdE * 100) / 100, gehalt: cent(gehalt), wg: { m: +g('ps-wgm') || 0, p: Math.round(wg * 10) / 10 }, ug: { m: +g('ps-ugm') || 0, p: Math.round(ug * 10) / 10 } });
      if (kp != null) st.koepfe = Array(12).fill(Math.round(kp * 10) / 10);
      if (!alt) p.pers.stellen.push(st);
      const artTxt = alt && artAlt !== persArt(st) + (st.wstd ? ' ' + st.wstd : '') ? ', ' + persArtName(persArt(st)) + (st.wstd ? ' ' + persStdTxt(st.wstd) + ' je Woche' : '') : '';
      if (!alt || vorher !== sig(st) || kp != null) pLogP(p, 'Personal: Stelle „' + st.bez + '“ ' + (alt ? 'geändert' : 'angelegt') + artTxt + (kp != null ? ', ' + persK(kp) + ' Köpfe je Monat' : ''), { keys: ['pers:' + st.id] });
      persRechnen(p); planGeaendert(); closeDrawer(); render(); return;
    }
    if (a === 'persok' || a === 'persvor') {
      if (permR('daten') !== 2) return;
      const k = el.dataset.k, q = persSusa(S.mandant);
      if (a === 'persvor') { if (q.satz == null) return; persSatzSetzen(k, q.satz, 'Vorschlag aus der SuSa ' + M[q.von].kurz + ' – ' + M[q.bis].kurz + ' übernommen'); render(); return; }
      const inp = document.querySelector('[data-psatz="' + k + '"]'), gr = ((document.querySelector('[data-psatzg="' + k + '"]') || {}).value || '').trim(), v = inp ? zahlAus(inp.value.replace('%', '').trim() || 'x') : null;
      if (k === 'vzstd') { if (v == null || v <= 0 || v > 60) { alertHint('Bitte Vollzeit-Wochenstunden zwischen 0 und 60 angeben.'); return; } persSatzSetzen(k, Math.round(v * 100) / 100, gr); render(); return; }
      if (v == null || v < 0 || v >= 100) { alertHint('Bitte einen Satz zwischen 0 und 99 % angeben.'); return; }
      persSatzSetzen(k, Math.round(v * 10) / 10, gr); render(); return;
    }
    if (a === 'wczu') { e.preventDefault(); S.plan = el.dataset.p; S.teil = 'wc'; closeDrawer(); if (location.hash !== '#/planung') location.hash = '#/planung'; else render(); return; }
    if (a === 'wctage' || a === 'wcsetz') {
      const p = aktPlan(), k = (S.pz || '').slice(2), art = WC_ARTEN.find((x) => x[0] === k); if (!planDarf(p) || !p.wc || !art || !/^w:/.test(S.pz)) return;
      const [von, bis, txt] = pab(p); let f, was;
      if (a === 'wctage') { const dv = +el.dataset.v; f = (v) => (v == null ? null : Math.max(0, Math.min(365, Math.round((v + dv) * 10) / 10))); was = (dv > 0 ? '+' : '−') + Math.abs(dv) + ' Tage'; }
      else { const v = zahlAus(((document.getElementById('wc-wert') || {}).value || '').trim() || 'x'); if (v == null || v < 0 || v > 365) { alertHint('Bitte eine Laufzeit zwischen 0 und 365 Tagen angeben.'); return; } f = () => Math.round(v * 10) / 10; was = 'auf ' + lzTxt(f()) + ' Tage'; }
      let n = 0; for (let j = von; j <= bis; j++) n += wcSetze(p, k, j, f(p.wc[k][j]));
      if (n) { pLogP(p, art[1] + ' ' + txt + ': ' + was, { keys: ['wc:' + k] }); planGeaendert(); }
      render(); return;
    }
    if ((a === 'pproz' || a === 'pvert') && /^[zkr]:/.test(S.pz)) {
      const p = aktPlan(); if (!planDarf(p)) return;
      const e2 = S.pz[0], id = S.pz.slice(2), anp = id.endsWith('|anp'), grund = (S.pGrund || '').trim();
      if (anp && !grund) { S.pHinweis = 'Bitte zuerst den Grund der Anpassung eintragen.'; render(); return; }
      const [von, bis, txt] = pab(p), alt = Array.from({ length: 12 }, (_, j) => pWert(p, e2, id, j));
      pSammel = [];
      if (a === 'pproz') { const x = +el.dataset.v; for (let j = von; j <= bis; j++) pAendere(p, e2, id, j, alt[j] * (1 + x / 100)); if (pSammel.length) pLogP(p, pName(e2, id) + ' ' + txt + ' ' + (x > 0 ? '+' : '−') + Math.abs(x) + ' %', Object.assign({ keys: pSammel }, anp ? { grund } : {})); }
      else {
        const sai = PK().saison || D.SAISON, gew = el.dataset.v === 'gleich' ? alt.slice(von, bis + 1).map(() => 1) : sai.slice(von, bis + 1);
        verteile(sum(alt.slice(von, bis + 1)), gew).forEach((v, x) => pAendere(p, e2, id, von + x, v));
        if (pSammel.length) pLogP(p, pName(e2, id) + ' ' + txt + ': ' + (el.dataset.v === 'gleich' ? 'gleichmäßig' : 'nach Saisonkurve') + ' verteilt', Object.assign({ keys: pSammel }, anp ? { grund } : {}));
      }
      leistRechnen(p); pSammel = null; planGeaendert(); render(); return;
    }
    if (a === 'pproz' || a === 'pvert') {
      if (gesperrt() || !S.pz || !ZEILEN[S.pz]) return;
      const z = ZEILEN[S.pz], [von, bis, txt] = pab(aktPlan()), key = S.pz;
      const alt = z.werte.map((v, j) => zellWert(key, j));
      let neu;
      if (a === 'pproz') { const x = +el.dataset.v; neu = alt.map((v, j) => (j >= von && j <= bis ? Math.round(v * (1 + x / 100)) : v)); pLog(z.name + ' ' + txt + ' ' + (x > 0 ? '+' : '−') + Math.abs(x) + ' %'); }
      else { const ges = sum(alt.slice(von, bis + 1)), w = verteile(ges, el.dataset.v === 'gleich' ? alt.slice(von, bis + 1).map(() => 1) : D.SAISON.slice(von, bis + 1)); neu = alt.map((v, j) => (j >= von && j <= bis ? w[j - von] : v)); pLog(z.name + ' ' + txt + ': ' + (el.dataset.v === 'gleich' ? 'gleichmäßig' : 'nach Saisonkurve') + ' verteilt'); }
      neu.forEach((v, j) => { if (Math.round(v) !== Math.round(alt[j])) setzeZelle(key + ':' + j, v, z.werte[j], z.name); });
      render(); return;
    }
    if (a === 'pfrei') { const p = aktPlan(); if (permR('planung') !== 2 || p.status === 'frei') return; p.status = 'frei'; p.frei = { wer: ich().name, am: jetzt() }; pLogP(p, 'Plan freigegeben und gesperrt'); protokoll('Plan „' + p.titel + '“ freigegeben'); planGeaendert(); render(); return; }
    if (a === 'pgrund') {
      const p = aktPlan(); if (permR('planung') !== 2 || p.szen !== 'haupt' || p.grund) return;
      PLAENE().filter((x) => x.jahr === p.jahr && x.grund).forEach((x) => { x.grund = false; pLogP(x, 'Nicht mehr Grundlage ' + p.jahr + ', ersetzt durch „' + p.titel + '“'); });
      p.grund = true; pLogP(p, 'Als Grundlage ' + p.jahr + ' verwendet'); protokoll('Plan „' + p.titel + '“ ist Grundlage ' + p.jahr); planGeaendert(); render(); return;
    }
    if (a === 'tineu' || a === 'tiweg' || a === 'tfneu' || a === 'tfweg') {
      const p = aktPlan(); if (!planDarf(p)) return;
      const g = (x) => ((document.getElementById(x) || {}).value || '').trim(), fehlt = (x) => { const el2 = document.getElementById(x); if (el2) { el2.classList.add('fehlt'); el2.focus(); } };
      if (a === 'tineu') {
        const bez = g('ti-bez'), betrag = zahlAus(g('ti-betrag')), nd = zahlAus(g('ti-nd')), j = +g('ti-mon');
        if (!bez) return fehlt('ti-bez'); if (betrag == null || betrag <= 0) return fehlt('ti-betrag'); if (!nd || nd <= 0) return fehlt('ti-nd');
        const it = { id: teilNeuId(p, 'i'), bez, konto: g('ti-konto'), nd, k1: ziffern(g('ti-k1')), k2: ziffern(g('ti-k2')), w: nullen() }; it.w[j] = cent(betrag);
        p.inv.items.push(it); pLogP(p, 'Zugang „' + bez + '“ angelegt: ' + eur(betrag) + ' im ' + M[pI0(p.jahr) + j].kurz + ', ' + nf1.format(nd) + ' Jahre', { keys: ['inv:' + it.id] });
      } else if (a === 'tiweg') {
        const it = p.inv.items.find((x) => x.id === el.dataset.id); if (!it) return;
        p.inv.items = p.inv.items.filter((x) => x !== it); pLogP(p, 'Zugang „' + it.bez + '“ entfernt (' + eur(sum(it.w)) + ')', { keys: ['inv:' + it.id] });
      } else if (a === 'tfneu') {
        const bez = g('tf-bez'), betrag = zahlAus(g('tf-betrag')), zins = zahlAus(g('tf-zins') || '0'), tl = zahlAus(g('tf-tilg') || '0'), art = g('tf-art') || 'raten';
        if (!bez) return fehlt('tf-bez'); if (betrag == null || betrag <= 0) return fehlt('tf-betrag'); if (zins == null || zins < 0) return fehlt('tf-zins'); if (tl == null || tl < 0) return fehlt('tf-tilg');
        const d = { id: teilNeuId(p, 'd'), bez, bank: g('tf-bank'), art, betrag: cent(betrag), aus: g('tf-aus'), zins, tilgung: art === 'raten' ? cent(tl) : 0, rate: art === 'annuitaet' ? cent(tl) : 0, tilgAb: '' };
        p.fin.darlehen.push(d); pLogP(p, 'Darlehen „' + bez + '“ angelegt: ' + eur(betrag) + (d.aus ? ', Auszahlung ' + ymText(d.aus) : ', Bestand'), { keys: ['fin:' + d.id] });
      } else {
        const d = p.fin.darlehen.find((x) => x.id === el.dataset.id); if (!d) return;
        p.fin.darlehen = p.fin.darlehen.filter((x) => x !== d); pLogP(p, 'Darlehen „' + d.bez + '“ entfernt', { keys: ['fin:' + d.id] });
      }
      teilRechnen(p); planGeaendert(); render(); return;
    }
    if (a === 'pneu') { S.pneu = null; return planNeuDrawer(); }
    if (a === 'pnanlegen') return planAnlegen();
    if (a === 'pexport') return planExportDrawer();
    if (a === 'pexp') return planExport(el.dataset.f);
    if (a === 'phk') return hkZeigen(() => planHk(el.dataset.e, el.dataset.id, el.dataset.j, el.dataset.p), !!el.closest('#drawer'));
    if (a === 'pkostneu') {
      const p = aktPlan(); if (!planDarf(p)) return;
      const f = el.dataset.f, wert = (x) => (document.getElementById(f + '-' + x) || {}).value || '';
      const k1 = ziffern(wert('k1')), k2 = ziffern(wert('k2')), konto = el.dataset.konto || wert('konto');
      if (!konto || !(k1 || k2)) { const x = document.getElementById(f + '-k1'); if (x) { x.focus(); x.classList.add('fehlt'); } return; }
      const key = zk(konto, k1, k2);
      if (!p.z[key]) { p.z[key] = Object.assign({ konto, k1, k2, w: nullen() }, +konto < 1000 ? { inv: 1 } : {}); pLogP(p, konto + ' · ' + zeilenText(p.z[key]) + ': Zeile angelegt', { keys: [key] }); planGeaendert(); }
      S.planOpen['k:' + konto] = true; S.pz = 'r:' + key; render(); return;
    }
    if (a === 'kommentar') {
      const t = (document.getElementById('kom-txt').value || '').trim(); if (!t) return;
      const key = S.mandant + ':' + el.dataset.id; (KOMM[key] = KOMM[key] || []).push([jetzt(), ich().name, t, STAND()]); kommSpeichern();
      protokoll('Kommentar zu Kennzahl ' + el.dataset.id + ' gespeichert'); render(); return kpiDrawer(el.dataset.id);
    }
  });
  document.addEventListener('click', (e) => { const f = e.target.closest('[data-act="fav"]'); if (f && e.target.closest('.kpi')) { e.stopPropagation(); } }, true);
  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.oblfile) { if (el.files && el.files[0]) oblDateiLesen(el.files[0]); return; }
    if (el.dataset.zefile) { if (el.files && el.files[0]) zeDateiLesen(el.files[0]); el.value = ''; return; }
    if (el.dataset.pc) {
      const p = aktPlan(); if (!planDarf(p)) { render(); return; }
      const v = zahlAus(el.value), e2 = el.dataset.pc, id = el.dataset.id, j = +el.dataset.j; if (v == null) { render(); return; }
      const anp = e2 === 'r' && id.endsWith('|anp'), grund = (S.pGrund || '').trim();
      if (anp && !grund) { S.pz = 'r:' + id; S.pHinweis = 'Bitte zuerst den Grund der Anpassung eintragen, dann den Betrag.'; render(); const g = document.getElementById('p-grund'); if (g) g.focus(); return; }
      if (anp && !p.z[id]) p.z[id] = { konto: id.split('|')[0], k1: '', k2: '', anp: 1, w: nullen() };
      const alt = pWert(p, e2, id, j); pSammel = []; pAendere(p, e2, id, j, v); leistRechnen(p);
      if (pSammel.length) { pLogP(p, pName(e2, id) + ' · ' + M[pI0(p.jahr) + j].kurz + ': ' + z0(alt) + ' → ' + z0(v), Object.assign({ keys: pSammel }, anp ? { grund } : {})); planGeaendert(); S.pHinweis = ''; }
      pSammel = null; render(); return;
    }
    if (el.dataset.pgrund) { S.pGrund = el.value; S.pHinweis = ''; return; }
    if (el.dataset.pk) {
      const p = aktPlan(), st = p.pers && p.pers.stellen.find((x) => x.id === el.dataset.pk), j = +el.dataset.j; if (!planDarf(p) || !st) { render(); return; }
      const v = zahlAus(el.value.trim() || 'x'); if (v == null || v < 0 || v > 9999) { render(); alertHint('Bitte Köpfe zwischen 0 und 9.999 angeben (eine Nachkommastelle).'); return; }
      const neu = Math.round(v * 10) / 10, alt = +st.koepfe[j] || 0; if (neu === alt) { render(); return; }
      const mk = 'pers:' + st.id + ':' + j; if (!p.meta[mk]) p.meta[mk] = { von: persK(alt) + ' Köpfe' }; Object.assign(p.meta[mk], { wer: ich().name, am: jetzt() });
      st.koepfe[j] = neu; pLogP(p, 'Personal: ' + st.bez + ' · ' + M[pI0(p.jahr) + j].kurz + ': ' + persK(alt) + ' → ' + persK(neu) + ' Köpfe', { keys: ['pers:' + st.id] });
      persRechnen(p); planGeaendert(); render(); return;
    }
    if (el.dataset.lm || el.dataset.lr || el.dataset.lf || el.dataset.lpreis) {
      const p = aktPlan(); if (!planDarf(p) || !p.leist) { render(); return; }
      const L = p.leist, t = el.value.replace('%', '').trim(), mon = (j) => M[pI0(p.jahr) + j].kurz;
      const setze = (mk, von, txt, keys, fn) => { if (!p.meta[mk]) p.meta[mk] = { von }; Object.assign(p.meta[mk], { wer: ich().name, am: jetzt() }); fn(); pLogP(p, txt, { keys }); leistRechnen(p); planGeaendert(); };
      if (el.dataset.lm) {
        const l = L.leistungen.find((x) => x.id === el.dataset.lm), j = +el.dataset.j, v = zahlAus(t || 'x'); if (!l || l.reihe) { render(); return; }
        if (v == null || v < 0) { render(); alertHint('Bitte eine Menge ab 0 angeben.'); return; }
        const alt = +l.menge[j] || 0, neu = Math.round(v * 100) / 100; if (alt !== neu) setze('leist:' + l.id + ':' + j, leistMz(alt) + ' ' + (l.einheit === '{W}' ? WS() : l.einheit), 'Leistung „' + l.bez + '“ · ' + mon(j) + ': Menge ' + leistMz(alt) + ' → ' + leistMz(neu), ['leist:' + l.id], () => { l.menge[j] = neu; });
      } else if (el.dataset.lr) {
        const key = el.dataset.lr, d = +el.dataset.d || 0, j = +el.dataset.j, v = zahlAus(t || 'x'), rr = (L.reihen[key] = L.reihen[key] || { w: [] }), def = (leistB().tr[key] || {}).def;
        if (!def || reiheArt(def) !== 'eingabe') { render(); return; }
        if (v == null || v < 0) { render(); alertHint('Bitte einen Wert ab 0 angeben.'); return; }
        rr.w[d] = rr.w[d] || nullen(); const alt = +rr.w[d][j] || 0, rd = Math.pow(10, def.nk || 0), neu = Math.round(v * rd) / rd;
        const dn = def.dim ? ' · ' + leistB().dimensionen[def.dim].werte[d] : '';
        if (alt !== neu) setze('leistr:' + key + '|' + d + ':' + j, leistMz(alt), 'Betriebsdaten: ' + def.name + dn + ' · ' + mon(j) + ': ' + leistMz(alt) + ' → ' + leistMz(neu), ['leistr:' + key], () => { rr.w[d][j] = neu; });
      } else if (el.dataset.lf) {
        const key = el.dataset.lf, d = +el.dataset.d || 0, v = zahlAus(t || 'x'), def = (leistB().tr[key] || {}).def;
        if (!def || reiheArt(def) !== 'faktor') { render(); return; }
        if (v == null || v < -1000 || v > 100000) { render(); alertHint('Bitte einen Faktor in Prozent angeben.'); return; }
        const rr = (L.reihen[key] = L.reihen[key] || {}), n = def.dim ? leistB().dimensionen[def.dim].werte.length : 1; rr.f = rr.f || Array.from({ length: n }, (_, x) => jeD(def.f, x, 1));
        const alt = +rr.f[d], neu = Math.round(v * 10000) / 1000000; const dn = def.dim ? ' · ' + leistB().dimensionen[def.dim].werte[d] : '';
        if (alt !== neu) setze('leistf:' + key + '|' + d, pct(alt), 'Betriebsdaten: ' + def.name + dn + ' Faktor ' + pct(alt) + ' → ' + pct(neu), ['leistr:' + key], () => { rr.f[d] = neu; });
      } else {
        const k = el.dataset.lpreis, pr = L.preise[k], alt = { p: +pr.p || 0, ab: +pr.ab || 0 };
        if (el.dataset.f === 'p') { const v = zahlAus(t || '0'); if (v == null || v < -50 || v > 100) { render(); alertHint('Bitte eine Preisänderung zwischen −50 und 100 % angeben.'); return; } pr.p = Math.round(v * 10) / 10; }
        else pr.ab = +el.value || 0;
        const was = k === 'vk' ? 'Verkaufspreise' : 'Materialpreise je Einheit';
        if (pr.p !== alt.p || pr.ab !== alt.ab) { pLogP(p, was + ' ' + nf1.format(alt.p) + ' % ab ' + MLANG_(pI0(p.jahr) + alt.ab) + ' → ' + nf1.format(pr.p) + ' % ab ' + MLANG_(pI0(p.jahr) + pr.ab), { keys: ['leist:preise'] }); leistRechnen(p); planGeaendert(); }
      }
      render(); return;
    }
    if (el.dataset.ptarif) {
      const p = aktPlan(); if (!planDarf(p) || !p.pers) { render(); return; }
      const t = p.pers.tarif = p.pers.tarif || { p: 0, ab: 3 }, alt = { p: +t.p || 0, ab: +t.ab || 0 };
      if (el.dataset.ptarif === 'p') { const v = zahlAus(el.value.replace('%', '').trim() || '0'); if (v == null || v < -50 || v > 50) { render(); alertHint('Bitte eine Tariferhöhung zwischen −50 und 50 % angeben.'); return; } t.p = Math.round(v * 10) / 10; }
      else t.ab = +el.value || 0;
      if (t.p !== alt.p || t.ab !== alt.ab) { pLogP(p, 'Personal: Tariferhöhung ' + nf1.format(alt.p) + ' % ab ' + MLANG_(pI0(p.jahr) + alt.ab) + ' → ' + nf1.format(t.p) + ' % ab ' + MLANG_(pI0(p.jahr) + t.ab), { keys: ['pers:tarif'] }); persRechnen(p); planGeaendert(); }
      render(); return;
    }
    if (el.dataset.tw) {
      const p = aktPlan(), k = el.dataset.tw, j = +el.dataset.j, art = WC_ARTEN.find((x) => x[0] === k); if (!planDarf(p) || !p.wc || !art) { render(); return; }
      const t = el.value.trim(), v = t === '' ? null : zahlAus(t);
      if (t !== '' && (v == null || v < 0 || v > 365)) { render(); alertHint('Bitte eine Laufzeit zwischen 0 und 365 Tagen angeben.'); return; }
      const alt = p.wc[k][j], neu = v == null ? null : Math.round(v * 10) / 10;
      if (wcSetze(p, k, j, neu)) { pLogP(p, art[1] + ' · ' + M[pI0(p.jahr) + j].kurz + ': ' + (alt == null ? '–' : lzTxt(alt)) + ' → ' + (neu == null ? '–' : lzTxt(neu)) + ' Tage', { keys: ['wc:' + k] }); planGeaendert(); }
      render(); return;
    }
    if (el.dataset.ti || el.dataset.tb || el.dataset.tf) {
      const p = aktPlan(); if (!planDarf(p)) { render(); return; }
      const mon = (j) => M[pI0(p.jahr) + j].kurz, f = el.dataset.f;
      if (el.dataset.tb) {
        const id = el.dataset.tb, j = +el.dataset.j, v = zahlAus(el.value), arr = id === 'sonst' ? p.fin.sonst : id === 'verkauf' ? p.inv.verkauf : (p.inv.bestand[id.slice(3)] = p.inv.bestand[id.slice(3)] || nullen());
        const name = id === 'sonst' ? 'Sonstige Zinsen' : id === 'verkauf' ? 'Verkaufserlöse' : 'Abschreibung Bestand ' + id.slice(3);
        if (v != null && v >= 0) teilAendern(p, 'tb:' + id, 'tb:' + id + ':' + j, name + ' · ' + mon(j), (x) => { arr[j] = x; }, arr[j], cent(v));
      } else if (el.dataset.ti) {
        const it = p.inv.items.find((x) => x.id === el.dataset.ti); if (!it) return;
        if (f === 'w') { const j = +el.dataset.j, v = zahlAus(el.value); if (v != null && v >= 0) teilAendern(p, 'inv:' + it.id, 'inv:' + it.id + ':' + j, it.bez + ' · Zugang ' + mon(j), (x) => { it.w[j] = x; }, it.w[j], cent(v)); }
        else {
          let v = el.value.trim(); if (f === 'nd') v = zahlAus(v); if (f === 'k1' || f === 'k2') v = ziffern(v);
          if ((f === 'nd' && (v == null || v <= 0)) || (f === 'bez' && !v)) { render(); return; }
          teilAendern(p, 'inv:' + it.id, 'inv:' + it.id + ':' + f, it.bez + ' · ' + { bez: 'Bezeichnung', konto: 'Anlagekonto', nd: 'Nutzungsdauer (Jahre)', k1: 'KOST1', k2: 'KOST2' }[f], (x) => { it[f] = x; }, f === 'nd' ? +it.nd : it[f] || '', v, f === 'nd' ? (x) => nf1.format(+x) : null);
        }
      } else {
        const d = p.fin.darlehen.find((x) => x.id === el.dataset.tf); if (!d) return;
        const zahlF = ['betrag', 'zins', 'tilgung', 'rate'].includes(f); let v = el.value.trim();
        if (zahlF) { v = zahlAus(v); if (v == null || v < 0) { render(); return; } }
        if (f === 'bez' && !v) { render(); return; }
        const nm = { bez: 'Bezeichnung', bank: 'Bank', art: 'Art', betrag: 'Betrag', aus: 'Auszahlung', zins: 'Zinssatz %', tilgung: 'Tilgung je Monat', rate: 'Rate je Monat', tilgAb: 'Tilgung ab' }[f];
        const fm = (x) => (f === 'zins' ? nf2.format(+x || 0) : zahlF ? z0(+x || 0) : f === 'art' ? artText[x] : f === 'aus' || f === 'tilgAb' ? ymText(x) || (f === 'aus' ? 'Bestand' : 'sofort') : x || '–');
        teilAendern(p, 'fin:' + d.id, 'fin:' + d.id + ':' + f, d.bez + ' · ' + nm, (x) => { d[f] = zahlF && f !== 'zins' ? cent(x) : x; }, zahlF ? +d[f] || 0 : d[f] || '', v, fm);
      }
      render(); return;
    }
    if (el.dataset.pnf) { const f = pnStand(), t = document.getElementById('pn-titel'); if (t) f.titel = t.value; ['ums', 'kost'].forEach((k) => { const x = document.getElementById('pn-' + k); if (x) f[k] = x.value; }); f[el.dataset.pnf] = el.value; return planNeuDrawer(); }
    if (el.dataset.pnfile) { if (el.files && el.files[0]) pnExcelLesen(el.files[0]); return; }
    if (el.dataset.brchg) { BS().regeln[el.dataset.brchg] = isNaN(+el.value) ? el.value : +el.value; budSpeichern(); protokoll('Budgetregel ' + el.dataset.brchg + ' → ' + el.options[el.selectedIndex].text); render(); return; }
    if (el.dataset.bown) { const id = el.dataset.bown; (BS().edits[id] = BS().edits[id] || {}).owner = el.value; budSpeichern(); protokoll('Budget ' + budget(id).code + ': Verantwortlich → ' + uName(el.value)); render(); budgetDrawer(id); return; }
    if (el.dataset.bsub) {
      const id = el.dataset.bsub, ka = el.dataset.ka, v = zahlAus(el.value), g = grundPlan(BUDJAHR), grund = ((document.getElementById('bud-grund') || {}).value || '').trim();
      if (v == null || v < 0 || !g) { budgetDrawer(id); return; }
      if (g.status === 'frei' && !grund) { budgetDrawer(id, 'Der Plan „' + g.titel + '“ ist freigegeben. Bitte zuerst den Grund der Budgetänderung eintragen, dann den Betrag.'); return; }
      const b = budget(id), alt = zelle(b, ka).jahr; if (Math.round(alt * 100) === Math.round(v * 100)) return;
      let keys = ((b.planW || {})[ka] || {}).keys || [];
      // Investitionsbudget: Zugänge im Teilplan Investitionen ändern (der Teilplan führt), Monatsverteilung bleibt
      if (+kaKonto(ka) < 1000 && g.inv) {
        const k1 = b.art === 'kst' ? ziffern(b.code) : ziffern(b.kost1), k2 = b.art === 'proj' ? ziffern(b.code) : '';
        let its = g.inv.items.filter((it) => +it.konto < 1000 && kaExakt(it.konto) === ka && (it.k1 || '') === k1 && (it.k2 || '') === k2);
        if (!its.length) { const it = { id: teilNeuId(g, 'i'), bez: 'Investitionsbudget ' + b.code + ' ' + b.name, konto: kaKonto(ka), nd: +kaKonto(ka) < 200 ? 3 : 10, k1, k2, w: nullen() }; g.inv.items.push(it); its = [it]; }
        const jw = its.map((it) => sum(it.w)), teileI = verteile(v, jw.some((x) => x) ? jw : its.map(() => 1));
        its.forEach((it, n) => { verteile(teileI[n], it.w.some((x) => x) ? it.w : b.w || Array(12).fill(1)).forEach((x, j) => { if (Math.round(x * 100) !== Math.round(it.w[j] * 100)) { const mk = 'inv:' + it.id + ':' + j; if (!g.meta[mk]) g.meta[mk] = { von: z0(it.w[j]) }; Object.assign(g.meta[mk], { wer: ich().name, am: jetzt() }); it.w[j] = x; } }); });
        teilRechnen(g);
        pLogP(g, 'Budget ' + b.code + ' · ' + KA()[ka] + ': ' + eur(alt) + ' → ' + eur(v) + ' (Zugänge im Investitionsplan' + (g.status === 'frei' ? ', nach Freigabe' : '') + ')', Object.assign({ keys: its.map((it) => 'inv:' + it.id), bud: { b: id, ka } }, grund ? { grund } : {}));
        planGeaendert(); protokoll('Budget ' + b.code + ' ' + KA()[ka] + ' → ' + eur(v) + (grund ? ' (' + grund + ')' : '')); render(); budgetDrawer(id); return;
      }
      if (!keys.length) { const konto = kaKonto(ka), k1 = b.art === 'kst' ? ziffern(b.code) : ziffern(b.kost1), k2 = b.art === 'proj' ? ziffern(b.code) : '', key = zk(konto, k1, k2); g.z[key] = g.z[key] || Object.assign({ konto, k1, k2, w: nullen() }, +konto < 1000 ? { inv: 1 } : {}); keys = [key]; }
      // Budget = Plan: neuer Jahreswert auf die KOST-Zeilen im Verhältnis ihrer Jahreswerte, je Zeile im Verhältnis ihrer Monate
      const jw = keys.map((k) => sum(g.z[k].w)), teile = verteile(v, jw.some((x) => x) ? jw : keys.map(() => 1));
      pSammel = [];
      keys.forEach((k, n) => { const z = g.z[k]; verteile(teile[n], z.w.some((x) => x) ? z.w : b.w || Array(12).fill(1)).forEach((x, j) => pSetze(g, k, j, x)); });
      leistRechnen(g);
      pLogP(g, 'Budget ' + b.code + ' · ' + KA()[ka] + ': ' + eur(alt) + ' → ' + eur(v) + (g.status === 'frei' ? ' (nach Freigabe)' : ''), Object.assign({ keys: pSammel, bud: { b: id, ka } }, grund ? { grund } : {}));
      pSammel = null; planGeaendert(); protokoll('Budget ' + b.code + ' ' + KA()[ka] + ' → ' + eur(v) + (grund ? ' (' + grund + ')' : '')); render(); budgetDrawer(id); return;
    }
    if (el.dataset.zchg || el.dataset.zfchg) {
      const m = S.mandant, u = el.dataset.u, b = U.benutzer.find((x) => x.id === u), flagArt = !!el.dataset.zfchg, f = el.dataset.zchg || el.dataset.zfchg;
      const ziel = flagArt ? (U.zflags = U.zflags || {}) : (U.zugriff = U.zugriff || {});
      ziel[m] = ziel[m] || {}; ziel[m][u] = ziel[m][u] || {};
      if (el.value === '') delete ziel[m][u][f]; else ziel[m][u][f] = flagArt ? el.value === '1' : +el.value;
      protokoll(md().name + ': ' + b.name + ' · ' + (flagArt ? FLAGS.find((x) => x[0] === f)[1] : FNAME[f]) + ' → ' + (el.value === '' ? 'wie Rolle' : flagArt ? (el.value === '1' ? 'erlaubt' : 'gesperrt') : STUFE[+el.value]));
      render(); return;
    }
    if (el.dataset.chg === 'wkz') {
      const m = md(), alt = m.wkz, neu = el.value; if (!adminHier() || alt === neu) return render();
      m.wkz = neu; const e = MST[m.id] = MST[m.id] || {}; e.wkz = neu; (e.verlauf = e.verlauf || []).push({ alt, neu, wer: ich().name, am: jetzt() }); mstSpeichern();
      protokoll(m.name + ': Währung ' + alt + ' → ' + neu); render(); return;
    }
    if (el.dataset.chg === 'als') { U.aktiv = el.value; protokoll('Ansicht gewechselt zu ' + ich().name); speichern(); render(); return; }
    if (el.dataset.uchg === 'rolle') { const b = U.benutzer.find((x) => x.id === el.dataset.id);
      if (!b || (!istAdmin() && benKanzlei(b) !== benKanzlei(ich())) || (el.value === 'admin' && (!istAdmin() || benKanzlei(b) !== BETREIBER))) { alertHint('Diese Rolle können Sie hier nicht vergeben.'); return render(); }
      if (b.rolle === 'admin' && U.benutzer.filter((x) => x.rolle === 'admin' && x.status === 'aktiv').length < 2) { alertHint('Der letzte aktive Administrator kann nicht geändert werden.'); return; } b.rolle = el.value; if (el.value === 'admin') b.mandanten = ['*']; else if (b.mandanten.includes('*') && !b.kadmin) b.mandanten = kzlMandanten(benKanzlei(b)).map((m) => m.id); protokoll(b.name + ': Rolle ' + U.rollen[el.value].name); render(); return; }
    if (el.dataset.umuster) { const b = U.benutzer.find((x) => x.id === el.dataset.umuster); if (!b || istAdmin(b) || istPraes(b)) { render(); return; } b.muster = el.checked; protokoll(b.name + ': Mustermandanten ' + (el.checked ? 'freigegeben' : 'entzogen')); render(); return; }
    if (el.dataset.ukadmin) { const b = U.benutzer.find((x) => x.id === el.dataset.ukadmin); if (!b || b.id === U.aktiv || benKanzlei(b) === BETREIBER || !(istAdmin() || (b.kanzlei === benKanzlei(ich()) && istKadmin()))) return render();
      b.kadmin = el.checked; if (b.kadmin && !b.mandanten.includes('*')) b.mandanten = ['*']; protokoll(b.name + ': Kanzlei-Administration ' + (el.checked ? 'übertragen' : 'entzogen')); render(); return; }
    if (el.dataset.mchk && !(istAdmin() || kadminFuer(ich(), el.dataset.mchk))) return render();
    if (el.dataset.mchk) { const b = U.benutzer.find((x) => x.id === el.dataset.id); b.mandanten = el.checked ? b.mandanten.concat(el.dataset.mchk) : b.mandanten.filter((m) => m !== el.dataset.mchk); protokoll(b.name + ': Mandant ' + D.MANDANTEN.find((m) => m.id === el.dataset.mchk).name + (el.checked ? ' zugeordnet' : ' entzogen')); render(); return; }
    if (el.dataset.rchg) { if (!istAdmin()) return render(); const r = U.rollen[el.dataset.r]; r.rechte[el.dataset.rchg] = +el.value; protokoll('Rolle ' + r.name + ': ' + FNAME[el.dataset.rchg] + ' → ' + STUFE[+el.value]); render(); return; }
    if (el.dataset.fchg) { if (!istAdmin()) return render(); const r = U.rollen[el.dataset.r]; r.flags[el.dataset.fchg] = el.checked; protokoll('Rolle ' + r.name + ': ' + FLAGS.find((f) => f[0] === el.dataset.fchg)[1] + (el.checked ? ' erlaubt' : ' entzogen')); render(); return; }
    if (el.dataset.chg) { const k = el.dataset.chg; S[k] = isNaN(+el.value) || k === 'mandant' || el.value === '' ? el.value : +el.value; if (k === 'mandant') { S.erledigt = {}; ZEV = null; } render(); }
    if (el.dataset.chk === 'buchungen') { md().buchungen = el.checked; render(); }
    else if (el.dataset.chk) { S[el.dataset.chk] = el.checked; render(); }
    if (el.dataset.inp === 'cell') {
      if (gesperrt()) return;
      const v = parseFloat(el.value.replace(/[−–]/g, '-').replace(/\s/g, '').replace(/\./g, '').replace(',', '.'));
      const [key, j] = el.dataset.k.split(':'), z = ZEILEN[key];
      if (!isNaN(v) && z) { const alt = zellWert(key, +j); if (Math.round(v) !== Math.round(alt)) { setzeZelle(el.dataset.k, v, z.werte[+j], z.name); pLog(z.name + ' ' + PMON()[+j].kurz + ': ' + z0(alt) + ' → ' + z0(v)); } }
      render();
    }
  });
  let tmr; document.addEventListener('input', (e) => { if (e.target.dataset.inp === 'txQ') { clearTimeout(tmr); const pos = e.target.selectionStart; tmr = setTimeout(() => { S.txQ = e.target.value; render(); const n = document.querySelector('[data-inp="txQ"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); } });
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (S.reiterAuf != null) { const i = S.reiterAuf; S.reiterAuf = null; render(); const k = document.querySelector('.reiter [data-i="' + i + '"]'); if (k) k.focus(); return; } if (S.menueAuf) { S.menueAuf = false; render(); const k = document.querySelector('.menue-knopf'); if (k) k.focus(); return; } closeDrawer(); });
  document.getElementById('drawer-bg').addEventListener('click', closeDrawer);
  // Klick außerhalb schließt einen aufgeklappten Reiter, Auswahl im Menü schließt es, auch wenn die Ansicht schon offen ist
  document.addEventListener('click', (e) => { if (S.reiterAuf == null || !e.target.closest) return; if (e.target.closest('.reiter .rb')) { const a = e.target.closest('.rm a'); if (a && a.getAttribute('href') === location.hash) { S.reiterAuf = null; render(); } return; } S.reiterAuf = null; render(); }, true);
  document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('#hauptmenue a.nav'); if (a && S.menueAuf && a.getAttribute('href') === location.hash) { S.menueAuf = false; render(); } });
  window.addEventListener('hashchange', () => { closeDrawer(); S.menueAuf = false; S.reiterAuf = null; render(); window.scrollTo(0, 0); });
  render();
})();
