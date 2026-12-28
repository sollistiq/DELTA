#!/usr/bin/env node
/* Delta · Regelwerk auslesen
 *
 * Liest Regeln und Formeln aus dem Code (app.js, pakete.js, data.js, Migrationen) und aus regeln.js und schreibt
 * app/regelwerk/regelwerk.json. Daraus erzeugt excel.py die Excel-Datei app/regelwerk/Delta-Regelwerk.xlsx.
 * Beide liegen in der Anwendung: Delta zeigt sie unter Verwaltung → Regelwerk (nur Administrator und Berater).
 *
 *   node dokumentation/regelwerk/auslesen.js                  regelwerk.json schreiben (bricht ab, wenn sich eine Quelle geändert hat)
 *   node dokumentation/regelwerk/auslesen.js --aktualisieren  nach Prüfung der Beschreibungen: Prüfsummen neu setzen und schreiben
 *   node dokumentation/regelwerk/auslesen.js --pruefen        nur prüfen (GitHub): Quellen unverändert und regelwerk.json aktuell?
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const lies = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ZIEL = path.join(ROOT, 'app/regelwerk/regelwerk.json'), XLSX = path.join(ROOT, 'app/regelwerk/Delta-Regelwerk.xlsx'), PRUEF = path.join(__dirname, 'pruefsummen.json');
const modus = process.argv.includes('--pruefen') ? 'pruefen' : process.argv.includes('--aktualisieren') ? 'aktualisieren' : 'schreiben';
const fehler = [];

const APP = lies('app/assets/app.js'), CLAUDE = lies('CLAUDE.md');
const MIGR = fs.readdirSync(path.join(ROOT, 'datenbank/migrations')).filter((f) => f.endsWith('.sql')).sort().map((f) => ({ f, t: lies('datenbank/migrations/' + f) }));
const R = require('./regeln.js');

// ---------- Quellen: Ausschnitt finden und Prüfsumme bilden ----------
const NAECHSTE = /\n  (?:async function |function |const |let |V\.[a-zA-Z]+ = |\/\/ |document\.|window\.)/g;
function ausschnittApp(name) {
  const muster = name.startsWith('V.') ? ['\n  ' + name + ' = '] : ['\n  function ' + name + '(', '\n  async function ' + name + '(', '\n  const ' + name + ' = ', '\n  let ' + name + ' = '];
  const treffer = muster.map((m) => APP.indexOf(m)).filter((i) => i >= 0);
  if (!treffer.length) return null;
  const start = Math.min(...treffer) + 1;
  NAECHSTE.lastIndex = start + 3;
  const m = NAECHSTE.exec(APP);
  return APP.slice(start, m ? m.index : APP.length);
}
function ausschnittDb(name) {
  for (let i = MIGR.length - 1; i >= 0; i--) {
    const t = MIGR[i].t;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let m = new RegExp('create (?:or replace )?function delta\\.' + esc + '\\(').exec(t);
    if (m) { const a = m.index, b1 = t.indexOf('$$', a), b2 = t.indexOf('$$', b1 + 2); return { text: t.slice(a, t.indexOf(';', b2) + 1), datei: MIGR[i].f }; }
    m = new RegExp('create (?:or replace )?view delta\\.' + esc + '\\b').exec(t);
    if (m) return { text: t.slice(m.index, t.indexOf(';\n', m.index) + 1), datei: MIGR[i].f };
    m = new RegExp('create table delta\\.' + esc + ' \\(').exec(t);
    if (m) return { text: t.slice(m.index, t.indexOf('\n);', m.index) + 3), datei: MIGR[i].f };
  }
  return null;
}
function ausschnittClaude(titel) {
  const a = CLAUDE.indexOf('\n## ' + titel);
  if (a < 0) return null;
  const e = CLAUDE.indexOf('\n## ', a + 4);
  return CLAUDE.slice(a + 1, e < 0 ? CLAUDE.length : e);
}
const summe = (t) => crypto.createHash('sha1').update(t.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12);
const quellen = {};
function quelle(ref) {
  if (quellen[ref]) return quellen[ref];
  const [art, ...rest] = ref.split(':'), name = rest.join(':');
  let text = null, ort = '';
  if (art === 'app') { text = ausschnittApp(name); ort = 'app/assets/app.js · ' + name; }
  else if (art === 'db') { const x = ausschnittDb(name); if (x) { text = x.text; ort = 'datenbank/migrations/' + x.datei + ' · delta.' + name; } }
  else if (art === 'claude') { text = ausschnittClaude(name); ort = 'CLAUDE.md · ' + name; }
  if (text == null) { fehler.push('Quelle nicht gefunden: ' + ref); return (quellen[ref] = { ref, ort: '?', summe: '' }); }
  return (quellen[ref] = { ref, ort, summe: summe(text) });
}

// ---------- Hilfen: Literale aus dem Code auswerten (nur eigene Dateien) ----------
const literal = (src) => vm.runInNewContext('(' + src + ')', {});
const rechteSeite = (name) => { const t = ausschnittApp(name); if (!t) throw new Error('nicht gefunden: ' + name); return t.slice(t.indexOf('=') + 1).trim().replace(/;\s*(\/\/[^\n]*)?\s*$/, ''); };
// Argumente eines Aufrufs mit Klammern, Zeichenketten und Escapes trennen
function argumente(src, start) {
  const out = []; let tiefe = 0, akt = '', q = null;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (q) { akt += c; if (c === '\\') { akt += src[++i]; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; akt += c; continue; }
    if ('([{'.includes(c)) { tiefe++; akt += c; continue; }
    if (')]}'.includes(c)) { if (tiefe === 0) { out.push(akt.trim()); return out; } tiefe--; akt += c; continue; }
    if (c === ',' && tiefe === 0) { out.push(akt.trim()); akt = ''; continue; }
    akt += c;
  }
  return out;
}
const wert = (a) => { try { return literal(a); } catch (e) { return undefined; } };

// ---------- Frühwarnung: Schwellen, Ebenen, Vorgaben der Datenbank ----------
const SCHWELLEN = literal(rechteSeite('SCHWELLEN'));
const FW = ausschnittApp('fruehwarnung');
const ebene = {}; FW.replace(/\{ id: '(\w+)', ebene: '(\w+)'/g, (m, id, e) => { ebene[id] = e; });
const festDrawer = (APP.match(/darfR\('risiko'\) && !\[([^\]]*)\]\.includes\(id\)/) || [])[1];
const nichtEinstellbar = festDrawer ? literal('[' + festDrawer + ']') : [];
const dbVorgabe = {};
MIGR.forEach(({ t }) => { const a = t.indexOf('insert into delta.risiko_kennzahlen values'); if (a < 0) return; t.slice(a, t.indexOf(';', a)).replace(/\('(\w+)',\s*'([^']*)',\s*'([^']*)',\s*(-?[\d.]+|null),\s*(-?[\d.]+|null),\s*'(\w+)'\)/g, (m, id, n, e, g, r, ri) => { dbVorgabe[id] = { gelb: g === 'null' ? null : +g, rot: r === 'null' ? null : +r, einheit: e, richtung: ri }; }); });

// ---------- Konstanten der Beurteilung ----------
const STUFEN = literal(rechteSeite('STUFEN'));
const SEGMENT = literal(rechteSeite('SEGMENT'));
const ANSATZ = literal(rechteSeite('ANSATZ'));
const ANSATZ_A = literal(rechteSeite('ANSATZ_A')), ANSATZ_P = literal(rechteSeite('ANSATZ_P'));
const AUSSAGE = literal(rechteSeite('AUSSAGE'));
const bew = ausschnittApp('bewerte').match(/abw < -(\d+(?:\.\d+)?) \? 'krit' : abw < -(\d+(?:\.\d+)?) \? 'warn'/);
const budRegeln = APP.match(/regeln: \{ warn: (\d+), grenze: (\d+), stufe2: (\d+), ueber: '(\w+)', eskal: (\d+)(?:, angebot: \d+)? \}/);
if (!bew) fehler.push('Grenzen der Kennzahlen-Ampel (bewerte) nicht gefunden');
if (!budRegeln) fehler.push('Vorgaben der Budgetregeln nicht gefunden');

// ---------- Kennzahlen (Finanzkern) ----------
const KZT = ausschnittApp('kennzahlen'), REAKTION = literal(rechteSeite('REAKTION'));
const BEREICH = { erg: 'Ergebnis', bil: 'Bilanz und Working Capital', liq: 'Liquidität', rat: 'Bank und Rating', fer: 'Branche' };
const kennzahlen = [];
for (let i = KZT.indexOf("add('"); i >= 0; i = KZT.indexOf("add('", i + 5)) {
  const a = argumente(KZT, i + 4);
  const plan = wert(a[4]);
  kennzahlen.push({ id: wert(a[0]), name: wert(a[1]), bereich: BEREICH[wert(a[2])] || wert(a[2]), formel: wert(a[10]), text: wert(a[11]), einheit: (wert(a[7]) || '').trim(),
    richtung: wert(a[9]) > 0 ? 'höher ist besser' : 'niedriger ist besser', ziel: wert(a[6]), branche: wert(a[5]), plan: typeof plan === 'number' ? plan : 'aus der Planung', reaktion: REAKTION[wert(a[0])] || '' });
}

// ---------- Branchenpakete und Musterdaten ----------
// Musterdaten immer zum geschriebenen Stand Dezember 2026 lesen (zeit.js), damit das Regelwerk nicht vom Kalender abhängt
const ctx = { window: {}, console, localStorage: { getItem: (k) => (k === 'delta-heute' ? '2026-12' : null) } }; ctx.window.window = ctx.window; vm.createContext(ctx);
vm.runInContext(lies('app/assets/zeit.js'), ctx);
vm.runInContext(lies('app/assets/pakete.js'), ctx); ctx.DELTA_PAKETE = ctx.window.DELTA_PAKETE;
vm.runInContext(lies('app/assets/data.js'), ctx);
const P = ctx.window.DELTA_PAKETE.PAKETE, D = ctx.window.DELTA;
const mandantenVon = (pk) => D.MANDANTEN.filter((m) => (m.pk || 'metall') === pk).map((m) => m.name);
const pakete = Object.entries(P).map(([id, p]) => ({
  id, name: p.name, kurz: p.kurz, quelle: p.quelle || '', mandanten: mandantenVon(id),
  dimensionen: Object.values(p.dimensionen || {}).map((d) => d.name),
  nichtAnwendbar: Object.entries((p.risiko || {}).nichtAnwendbar || {}).map(([k, g]) => ({ id: k, name: (SCHWELLEN[k] || { name: k }).name, grund: g })),
  namen: Object.entries((p.risiko || {}).namen || {}).map(([k, n]) => ({ id: k, standard: (SCHWELLEN[k] || { name: k }).name, name: n })),
  sammel: (p.risiko || {}).sammel || [],
  kzAbweichung: Object.entries(p.kz || {}).map(([k, o]) => ({ id: k, name: o.name || '', ziel: o.ziel || null, branche: o.bra != null ? o.bra : null, plan: o.plan != null ? o.plan : null, reaktion: o.reaktion || '' })),
  kennzahlen: (p.kennzahlen || []).map((k) => ({ id: k.id, name: k.name, formel: k.formel, worte: k.worte, einheit: String(k.einheit || '').replace('{W}', 'Währung').trim(), richtung: k.dir > 0 ? 'höher ist besser' : 'niedriger ist besser',
    ziel: k.ziel || null, branche: k.bra != null ? k.bra : null, planFest: k.planFix != null ? k.planFix : null, text: k.text || '', reaktion: k.reaktion || '', dimension: (() => { const dims = [...new Set((p.treiber || []).filter((t) => t.dim && new RegExp('\\b' + t.key + '\\b').test(k.formel)).map((t) => ((p.dimensionen || {})[t.dim] || {}).name || t.dim))]; return dims.join(', '); })() }))
}));
// BWA je Paket: Zeilen mit Inhalt in Worten (Konten, Summe, Quote); geprüft am Kontenplan des ersten Mustermandanten
const stdName = (k) => (D.BWA.find((b) => b[0] === k) || [0, k])[1];
pakete.forEach((p) => {
  const m = D.MANDANTEN.find((x) => (x.pk || 'metall') === p.id), d = m ? D.baue(m) : null, B = d ? d.bwa : null;
  if (B && B.fehler.length) fehler.push('Paket ' + p.id + ': BWA passt nicht zum Kontenplan: ' + B.fehler.join('; '));
  const nm = (k) => (B && B.idx[k] ? B.idx[k].name : stdName(k));
  p.bwa = B ? B.zeilen.map((z) => ({ key: z.key, name: z.name, art: { p: z.ebene ? 'BWA-Unterzeile' : 'BWA-Zeile', s: 'BWA-Summe', q: 'BWA-Quote' }[z.art],
    inhalt: z.art === 'q' ? nm(z.z) + ' / ' + nm(z.n) + ' × 100, ' + (z.dir < 0 ? 'niedriger ist besser' : 'höher ist besser')
      : z.art === 's' ? (z.teile || []).map((t, n) => (t[0] === '-' ? (n ? ' − ' : '− ') : n ? ' + ' : '') + nm(t.replace(/^[+-]/, ''))).join('') + (stdName(z.key) !== z.key ? ' (gleich der Standardzeile „' + stdName(z.key) + '“)' : '')
      : z.konten ? 'Konten ' + z.konten.join(', ') + ' aus „' + stdName(z.basis) + '“' : z.rest ? 'übrige Konten aus „' + stdName(z.basis) + '“' : 'alle Konten der Standardzeile „' + stdName(z.basis) + '“' })) : [];
});
pakete.forEach((p) => {
  p.nichtAnwendbar.forEach((x) => { if (!SCHWELLEN[x.id]) fehler.push('Paket ' + p.id + ': unbekannte Frühwarn-Kennzahl „' + x.id + '“'); });
  p.kzAbweichung.forEach((x) => { if (!kennzahlen.some((k) => k.id === x.id)) fehler.push('Paket ' + p.id + ': unbekannte Kennzahl „' + x.id + '“ in kz'); });
});
const bwa = D.BWA.filter(([k]) => D.SUMMEN[k]).map(([k, name]) => ({ id: k, name, formel: D.SUMMEN[k].map((x, n) => { const neg = x.startsWith('-'), key = neg ? x.slice(1) : x, nm = (D.BWA.find((b) => b[0] === key) || [0, key])[1]; return (n ? (neg ? ' − ' : ' + ') : neg ? '− ' : '') + nm; }).join('') }));
const KN = { ekq: 'Eigenkapitalquote', nfv: 'Nettofinanzverbindlichkeiten / EBITDA', dscr: 'Schuldendienstdeckung (DSCR)', kka: 'Ausnutzung Kontokorrent' };
const kreditauflagen = D.MANDANTEN.flatMap((m) => ((D.RISIKO[m.id] || {}).covenants || []).map((c) => ({ mandant: m.name, paket: (P[m.pk || 'metall'] || {}).name || '', bank: c.bank, kennzahl: KN[c.k] || c.k, grenze: c.grenze, richtung: c.richtung === 'min' ? 'mindestens' : 'höchstens', takt: c.takt || '', quelle: c.quelle || '' })));

// ---------- Regeln zusammenstellen ----------
const EBENE = { fin: 'durchfinanziert', wett: 'wettbewerbsfähig', daten: 'Datenqualität' };
const umbenannt = (id) => pakete.flatMap((p) => p.namen.filter((n) => n.id === id).map((n) => p.name + ': „' + n.name + '“'));
const nichtFuer = (id) => pakete.filter((p) => p.nichtAnwendbar.some((x) => x.id === id)).map((p) => p.name);
const fwRegeln = Object.entries(SCHWELLEN).map(([id, s]) => {
  const [g, r] = s.std, db = dbVorgabe[id], nf = nichtFuer(id), um = umbenannt(id);
  return { id: 'FW-' + id.toUpperCase(), bereich: 'Frühwarnung · ' + (EBENE[ebene[id]] || 'Frühwarnung'), titel: s.name + (um.length ? ' (' + um.join('; ') + ')' : ''),
    bedingung: g == null ? s.text(0, r, () => 'X').replace('von X', 'des Mandanten') + '; ohne Festlegung ist Gelb nicht bewertbar (nicht verfügbar)' : s.text(g, r), ergebnis: 'gelb: Rückfrage · rot: Hinweis prüfen · ohne Daten: nicht verfügbar',
    gilt: nf.length ? 'alle Pakete außer ' + nf.join(', ') + ' (dort nicht anwendbar)' : 'alle Pakete', einstellbar: nichtEinstellbar.includes(id) ? 'nein' : 'ja, je Mandant (Recht „Frühwarnung“ bearbeiten), mit Verlauf',
    datenbank: db ? (db.gelb == null ? 'gelb ohne Vorgabe (je Mandant)' : 'gelb ' + db.gelb) + ' · rot ' + db.rot + (db.einheit && db.einheit !== 'Währung' ? ' ' + db.einheit : '') + ' (' + (db.richtung === 'hoch' ? 'ab Schwelle schlechter' : 'bis Schwelle schlechter') + ')' : '–',
    hinweis: '', quellen: ['app:SCHWELLEN', 'app:fruehwarnung'].concat(db ? ['db:risiko_ampel'] : []), auto: true };
});
const stufenRegeln = STUFEN.slice(1).map(([n, t], i) => ({ id: 'FW-STUFE-' + (i + 1), bereich: 'Frühwarnung · Stufen', titel: 'Stufe ' + (i + 1) + ': ' + n, bedingung: i === 4 ? 'nur nach Prüfung durch Rechtsanwalt oder Sachverständige, mit Angabe, wer geprüft hat' : 'Einstufung in der Befund-Akte durch die Mandatsverantwortung',
  ergebnis: t, gilt: 'alle Pakete', einstellbar: 'nein', datenbank: i === 4 ? 'Stufe 5 nur mit geprueft_durch' : '', hinweis: '', quellen: ['app:STUFEN'].concat(i === 4 ? ['db:befund_eintrag_folgen'] : []), auto: true }));
const ansatzRegeln = Object.entries(ANSATZ).map(([k, [name, f]]) => ({ id: 'FS-ANS-' + k.toUpperCase(), bereich: 'Finanzstatus · Ansatz je Posten', titel: name, bedingung: 'Wahl für ' + [ANSATZ_A.includes(k) ? 'verfügbare Mittel' : '', ANSATZ_P.includes(k) ? 'fällige Verbindlichkeiten' : ''].filter(Boolean).join(' und '),
  ergebnis: f ? 'zählt mit (Faktor 1)' : 'zählt nicht (Faktor 0)', gilt: 'alle Pakete', einstellbar: 'je Posten, Begründung Pflicht, mit Verlauf', datenbank: 'ansatz_faktor = ' + f, hinweis: '', quellen: ['app:ANSATZ', 'db:ansatz_faktor'], auto: true }));
const segmentHinweis = Object.fromEntries(Object.entries(SEGMENT).map(([k, v]) => [k, 'Überwachung: ' + v[1] + ' · Verantwortung: ' + v[2]]));

const ordnung = ['Grundsatz', 'Frühwarnung', 'Frühwarnung · Segment', 'Frühwarnung · Stufen', 'Finanzstatus', 'Finanzstatus · Ansatz je Posten', 'Liquidität', 'BWA', 'Planung', 'Personal', 'Kennzahlen', 'Risikoinventar', 'Budgets', 'Obligo', 'Berichte'];
const kuratiert = R.regeln.map((r) => Object.assign({ datenbank: '', hinweis: '' }, r, { auto: false,
  hinweis: [r.hinweis, r.id.startsWith('FW-SEG-') ? segmentHinweis[r.id.slice(7).toLowerCase()] : '', r.id === 'G-03' ? 'Kasten „Aussagequalität“: ' + AUSSAGE : '',
    r.id === 'KZ-AMPEL' && bew ? 'Grenzen im Code: beobachten ab ' + bew[2] + ' %, handeln ab ' + bew[1] + ' %.' : '',
    r.id === 'BU-STATUS' && budRegeln ? 'Vorgaben im Code: Warnung ab ' + budRegeln[1] + ' %, Grenze ' + budRegeln[2] + ' %.' : ''].filter(Boolean).join(' ') }));
const alleRegeln = kuratiert.filter((r) => r.bereich === 'Grundsatz')
  .concat(kuratiert.filter((r) => r.id === 'FW-COV'), fwRegeln, kuratiert.filter((r) => r.bereich.startsWith('Frühwarnung') && r.id !== 'FW-COV'), stufenRegeln)
  .concat(kuratiert.filter((r) => r.bereich === 'Finanzstatus'), ansatzRegeln)
  .concat(kuratiert.filter((r) => !r.bereich.startsWith('Frühwarnung') && !['Grundsatz', 'Finanzstatus'].includes(r.bereich)));
alleRegeln.forEach((r) => { if (!ordnung.includes(r.bereich) && !r.bereich.startsWith('Frühwarnung')) fehler.push('Bereich ohne Ordnung: ' + r.bereich); });

// ---------- Prüfsummen der Quellen ----------
const alleRefs = new Set();
[alleRegeln, R.formeln, R.annahmen].forEach((l) => l.forEach((x) => (x.quellen || []).forEach((q) => alleRefs.add(q))));
['app:SCHWELLEN', 'app:kennzahlen', 'app:REAKTION', 'app:STUFEN', 'app:SEGMENT', 'app:ANSATZ'].forEach((q) => alleRefs.add(q));
[...alleRefs].sort().forEach(quelle);
const ids = new Set();
[alleRegeln, R.formeln, R.annahmen].forEach((l) => l.forEach((x) => { if (ids.has(x.id)) fehler.push('ID doppelt: ' + x.id); ids.add(x.id); }));

const stand = R.aenderungen[R.aenderungen.length - 1][0];
const ergebnis = {
  stand, aenderungen: R.aenderungen,
  regeln: alleRegeln.map((r) => ({ id: r.id, bereich: r.bereich, titel: r.titel, bedingung: r.bedingung, ergebnis: r.ergebnis, gilt: r.gilt, einstellbar: r.einstellbar, datenbank: r.datenbank || '', hinweis: r.hinweis || '', quellen: r.quellen, auto: r.auto })),
  kennzahlen, formeln: R.formeln.map((f) => Object.assign({ hinweis: '' }, f)), bwa, annahmen: R.annahmen.map((a) => Object.assign({ hinweis: '' }, a)),
  pakete, kreditauflagen, quellen: Object.values(quellen).sort((a, b) => a.ref.localeCompare(b.ref))
};
// Fassung: Kennung des Inhalts. Steht in Delta und in der Excel-Datei, damit ein gesicherter Abzug als veraltet erkennbar ist.
ergebnis.fassung = crypto.createHash('sha1').update(JSON.stringify(ergebnis)).digest('hex').slice(0, 8);
const json = JSON.stringify(Object.assign({ stand: ergebnis.stand, fassung: ergebnis.fassung }, ergebnis), null, 1) + '\n';

// ---------- Ausgabe und Prüfung ----------
const alt = fs.existsSync(PRUEF) ? JSON.parse(fs.readFileSync(PRUEF, 'utf8')) : {};
const geaendert = ergebnis.quellen.filter((q) => q.summe && alt[q.ref] && alt[q.ref] !== q.summe);
const neu = ergebnis.quellen.filter((q) => q.summe && !alt[q.ref]);
const betroffen = (ref) => [...ergebnis.regeln, ...ergebnis.formeln, ...ergebnis.annahmen].filter((x) => (x.quellen || []).includes(ref)).map((x) => x.id);
if (fehler.length) { console.error('Regelwerk: Fehler\n- ' + fehler.join('\n- ')); process.exit(1); }
if (modus === 'aktualisieren') {
  fs.writeFileSync(PRUEF, JSON.stringify(Object.fromEntries(ergebnis.quellen.map((q) => [q.ref, q.summe])), null, 1) + '\n');
  fs.writeFileSync(ZIEL, json);
  console.log('Regelwerk: Prüfsummen gesetzt (' + ergebnis.quellen.length + ' Quellen), regelwerk.json geschrieben.');
  process.exit(0);
}
if (geaendert.length || neu.length) {
  console.error('Regelwerk: Code geändert, Beschreibung prüfen.\n' + geaendert.concat(neu).map((q) => '- ' + q.ref + (alt[q.ref] ? ' (geändert)' : ' (neu)') + ' → ' + betroffen(q.ref).join(', ')).join('\n') +
    '\nBeschreibungen in dokumentation/regelwerk/regeln.js anpassen, dann: node dokumentation/regelwerk/auslesen.js --aktualisieren && python3 dokumentation/regelwerk/excel.py');
  process.exit(1);
}
if (modus === 'pruefen') {
  const bisher = fs.existsSync(ZIEL) ? fs.readFileSync(ZIEL, 'utf8') : '';
  if (bisher !== json) { console.error('Regelwerk: regelwerk.json ist nicht aktuell. Bitte ausführen: node dokumentation/regelwerk/auslesen.js && python3 dokumentation/regelwerk/excel.py'); process.exit(1); }
  // Excel-Datei aus genau dieser Fassung erzeugt? (Kennung in den Dateieigenschaften, gesetzt von excel.py)
  let kern = null;
  try { kern = require('child_process').execFileSync('unzip', ['-p', XLSX, 'docProps/core.xml'], { encoding: 'utf8' }); } catch (e) { kern = null; }
  if (kern == null) { console.error('Regelwerk: app/regelwerk/Delta-Regelwerk.xlsx fehlt oder ist nicht lesbar.'); process.exit(1); }
  if (!kern.includes('Fassung ' + ergebnis.fassung)) { console.error('Regelwerk: Delta-Regelwerk.xlsx passt nicht zu regelwerk.json. Bitte ausführen: python3 dokumentation/regelwerk/excel.py'); process.exit(1); }
  console.log('Regelwerk: aktuell, Fassung ' + ergebnis.fassung + ' (' + ergebnis.regeln.length + ' Regeln, ' + (ergebnis.kennzahlen.length + ergebnis.formeln.length + ergebnis.bwa.length + pakete.reduce((s, p) => s + p.kennzahlen.length, 0)) + ' Formeln, ' + ergebnis.quellen.length + ' Quellen).');
  process.exit(0);
}
fs.writeFileSync(ZIEL, json);
console.log('Regelwerk: regelwerk.json geschrieben, Fassung ' + ergebnis.fassung + ' (' + ergebnis.regeln.length + ' Regeln, ' + ergebnis.formeln.length + ' Formeln, ' + kennzahlen.length + ' Kennzahlen, ' + pakete.length + ' Pakete).');
