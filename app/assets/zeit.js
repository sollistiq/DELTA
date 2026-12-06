/* Delta · Zeit der Mustermandanten (06.12.2026, Vorgabe von Patrick: die Musterdaten laufen mit dem Kalender mit).
   Geschrieben sind die Musterdaten zum Stand Dezember 2026: SuSa bis Oktober, Bankumsätze bis 30. November.
   Jeden Monat rückt alles um einen Monat weiter: N = Monate seit Dezember 2026. Datumsangaben, Monatsnamen in Texten,
   Fälligkeiten und Monatsschlüssel verschieben sich um N Monate (Monatsletzter bleibt Monatsletzter); Quartalsangaben um
   ganze Quartale; Planjahre, Jahreswerte und allein stehende Jahreszahlen (Budget 2026, Belegnummern) folgen dem Jahr
   des letzten SuSa-Monats (Y0).
   Für Tests und Vorführungen lässt sich der Monat festlegen: localStorage 'delta-heute' = 'JJJJ-MM'. */
(function () {
  'use strict';
  const BASIS = 2026 * 12 + 11;                                   // Dezember 2026, Monate seit Jahr 0 (Januar = 0)
  let fest = null; try { fest = localStorage.getItem('delta-heute'); } catch (e) { /* ohne Speicher: Kalender */ }
  const f = /^(\d{4})-(\d{2})$/.exec(fest || ''), d = new Date();
  const N = (f ? +f[1] * 12 + (+f[2] - 1) : d.getFullYear() * 12 + d.getMonth()) - BASIS;
  const NQ = Math.floor(N / 3);                                     // ganze Quartale (Risikoinventar, Quartalsangaben)
  const p2 = (x) => String(x).padStart(2, '0');
  const tageIm = (y, m) => new Date(y, m, 0).getDate();             // m = 1..12
  const plus = (y, m, n) => { const t = y * 12 + (m - 1) + n, a = Math.floor(t / 12); return [a, t - a * 12 + 1]; };
  const tagPlus = (y, m, t, n) => { const [a, b] = plus(y, m, n); return [a, b, t >= tageIm(y, m) ? tageIm(a, b) : Math.min(t, tageIm(a, b))]; };
  // Jahr zu Angaben ohne Jahr: geschrieben im Herbst 2026, Juli bis Dezember = 2026, Januar bis Juni = 2027
  const jahrZu = (m) => (m >= 7 ? 2026 : 2027);
  const MLANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MKURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const WTAG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const QWORT = ['ersten', 'zweiten', 'dritten', 'vierten'];

  // Monatsschlüssel 'JJJJ-MM', ISO-Datum 'JJJJ-MM-TT', deutsches Datum 'TT.MM.JJJJ' um n Monate (Standard: N)
  const vk = (k, n) => { const [y, m] = k.split('-').map(Number), [a, b] = plus(y, m, n == null ? N : n); return a + '-' + p2(b); };
  const vt = (k, n) => { const [y, m, t] = k.split('-').map(Number), [a, b, c] = tagPlus(y, m, t, n == null ? N : n); return a + '-' + p2(b) + '-' + p2(c); };
  const vd = (k, n) => { const [t, m, y] = k.split('.').map(Number), [a, b, c] = tagPlus(y, m, t, n == null ? N : n); return p2(c) + '.' + p2(b) + '.' + a; };
  const vq = (k) => { const [y, q] = k.split('-Q').map(Number), t = y * 4 + (q - 1) + NQ, a = Math.floor(t / 4); return a + '-Q' + (t - a * 4 + 1); };

  // Texte: Datumsangaben, Monatsnamen, Wochentage und Quartale an der Stelle verschieben, an der sie stehen
  const RE = new RegExp([
    '\\b(202[4-9])-(0[1-9]|1[0-2])(?:-([0-3]\\d))?\\b(?!-)',                                       // 1–3 ISO
    '(?:\\b(Sonntag|Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag),\\s)?\\b([0-3]\\d)\\.([01]\\d)\\.(20(?:2[4-9]))?(?!\\d)', // 4–7 TT.MM.[JJJJ]
    '\\b(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)(?:\\s(202[4-9]))?\\b',              // 8–9
    '\\b(Jan|Feb|Mär|Apr|Mai|Jun|Jul|Aug|Sep|Okt|Nov|Dez)\\s(2[4-9])\\b',                         // 10–11
    '\\b(202[4-9])-Q([1-4])\\b',                                                                    // 12–13
    '\\b(ersten|zweiten|dritten|vierten)(\\sQuartal)',                                              // 14–15
    '\\bB-(202[4-9])-',                                                                              // 16 Befundnummer
    '\\b(0[1-9]|1[0-2])/(202[4-9])\\b',                                                                // 17–18 MM/JJJJ
    '\\b(202[4-9])\\b'                                                                                // 19 Jahreszahl allein (Budget 2026, RE-2026-114): ganze Jahre wie Y0
  ].join('|'), 'g');
  const DJ = +vk('2026-10').slice(0, 4) - 2026;
  function vText(s) {
    if (!N || typeof s !== 'string') return s;
    return s.replace(RE, (g, y, m, t, wt, dd, mm, yy, ml, mly, mk, mky, qy, qq, qw, qrest, by, sm, sy, jz) => {
      if (y) return t ? vt(y + '-' + m + '-' + t) : vk(y + '-' + m);
      if (dd) {
        const jj = yy ? +yy : jahrZu(+mm); if (+mm < 1 || +mm > 12 || +dd < 1 || +dd > 31) return g;
        const [a, b, c] = tagPlus(jj, +mm, +dd, N);
        return (wt ? WTAG[new Date(a, b - 1, c).getDay()] + ', ' : '') + p2(c) + '.' + p2(b) + '.' + (yy ? a : '');
      }
      if (ml) { const mi = MLANG.indexOf(ml) + 1, [a, b] = plus(mly ? +mly : jahrZu(mi), mi, N); return MLANG[b - 1] + (mly ? ' ' + a : ''); }
      if (mk) { const [a, b] = plus(2000 + +mky, MKURZ.indexOf(mk) + 1, N); return MKURZ[b - 1] + ' ' + String(a).slice(2); }
      if (qy) return vq(qy + '-Q' + qq);
      if (qw) { const q = (QWORT.indexOf(qw) + Math.floor((10 + N) / 3) - 3) % 4; return QWORT[(q + 4) % 4] + qrest; }
      if (by) return 'B-' + plus(+by, 11, N)[0] + '-';
      if (sm) { const [a, b] = plus(+sy, +sm, N); return p2(b) + '/' + a; }
      if (jz) return String(+jz + DJ);
      return g;
    });
  }
  // Musterdaten in Objekten und Listen verschieben (Werte und Schlüssel), Funktionen bleiben unberührt
  function verschiebe(o) {
    if (!N || o == null) return o;
    if (typeof o === 'string') return vText(o);
    if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = verschiebe(o[i]); return o; }
    if (typeof o === 'object') {
      Object.keys(o).forEach((k) => { const v = verschiebe(o[k]), k2 = vText(k); if (k2 !== k) { delete o[k]; o[k2] = v; } else o[k] = v; });
      return o;
    }
    return o;
  }
  const IST_ENDE = vk('2026-10'), Y0 = +IST_ENDE.slice(0, 4);
  // Kalenderjahr-bezogene Angaben (Planjahre, Jahresanfang, Bestand 31.12.): um ganze Jahre, DJ = Y0 − 2026
  const vj = (s) => (DJ ? String(s).replace(/\b(202[4-9]|203\d)\b/g, (y) => String(+y + DJ)) : s);
  window.DELTA_ZEIT = { N, NQ, Y0, DJ, IST_ENDE, BANK_ENDE: vk('2026-11'), HEUTE: vt('2026-11-30'), vk, vt, vd, vq, vj, vText, verschiebe, MLANG, MKURZ };
})();
