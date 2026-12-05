// =====================================================================
// Delta · Datenschicht
// Einziger Ort, an dem die Anwendung mit dem Backend spricht (heute Supabase).
// Bei einem Umzug (z. B. STACKIT, Weg 2) wird nur diese Datei ausgetauscht.
// =====================================================================
(function () {
  'use strict';
  const K = window.DELTA_KONFIG || {};
  const aktiv = !!(K.supabaseUrl && K.supabaseKey && window.supabase && window.supabase.createClient);
  const sb = aktiv ? window.supabase.createClient(K.supabaseUrl, K.supabaseKey, {
    db: { schema: 'delta' },
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'delta-sitzung' }
  }) : null;

  const FEHLER = [
    [/invalid login credentials/i, 'E-Mail oder Passwort stimmen nicht.'],
    [/email not confirmed/i, 'Die E-Mail-Adresse ist noch nicht bestätigt.'],
    [/rate limit|too many/i, 'Zu viele Versuche. Bitte in einigen Minuten erneut versuchen.'],
    [/invalid totp|invalid code|expired/i, 'Der Code stimmt nicht oder ist abgelaufen.'],
    [/password should be|weak password|at least/i, 'Das Passwort ist zu schwach. Bitte mindestens 12 Zeichen verwenden.'],
    [/same.*password|different from the old/i, 'Das neue Passwort muss sich vom bisherigen unterscheiden.'],
    [/failed to fetch|network/i, 'Keine Verbindung zum Server. Bitte Internetverbindung prüfen.']
  ];
  const deutsch = (e) => { const t = (e && (e.message || e.error_description || e)) + ''; const f = FEHLER.find(([r]) => r.test(t)); return f ? f[1] : 'Das hat nicht geklappt: ' + t; };
  const pruefe = ({ data, error }) => { if (error) throw new Error(deutsch(error)); return data; };

  // Ablage im Browser für den Prototyp (eine Tabelle „dateien“, Schlüssel = Anlage-ID)
  let idbOffen = null;
  const idbDb = () => idbOffen || (idbOffen = new Promise((ok, nein) => {
    const r = indexedDB.open('delta-anlagen', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dateien');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { idbOffen = null; nein(new Error('Der Dateispeicher des Browsers ist nicht verfügbar.')); };
  }));
  const idb = async (modus, fn) => {
    const db = await idbDb();
    return new Promise((ok, nein) => {
      const t = db.transaction('dateien', modus), req = fn(t.objectStore('dateien'));
      t.oncomplete = () => ok(req ? req.result : undefined);
      t.onerror = t.onabort = () => nein(new Error(/quota/i.test(String(t.error)) ? 'Der Speicher des Browsers ist voll.' : 'Die Datei konnte nicht gespeichert werden.'));
    });
  };

  const Daten = {
    aktiv,
    nurAdministratoren: K.nurAdministratoren !== false,

    // ---------- Anmeldung ----------
    async sitzung() { if (!sb) return null; const { data } = await sb.auth.getSession(); return data.session; },
    async anmelden(email, passwort) { return pruefe(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: passwort })); },
    async abmelden() { if (sb) await sb.auth.signOut(); },
    async passwortVergessen(email) {
      const ziel = location.origin + location.pathname.replace(/[^/]*$/, '') + 'anmeldung.html';
      return pruefe(await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: ziel }));
    },
    async passwortSetzen(passwort) { return pruefe(await sb.auth.updateUser({ password: passwort })); },
    beiAenderung(fn) { if (sb) sb.auth.onAuthStateChange((ereignis, sitzung) => fn(ereignis, sitzung)); },

    // ---------- Zwei-Faktor-Anmeldung (App mit Einmalcode) ----------
    async mfaStufe() { const d = pruefe(await sb.auth.mfa.getAuthenticatorAssuranceLevel()); return { aktuell: d.currentLevel, noetig: d.nextLevel }; },
    async mfaFaktoren() { const d = pruefe(await sb.auth.mfa.listFactors()); return (d.all || d.totp || []).filter((f) => f.factor_type === 'totp' || f.factorType === 'totp' || !f.factor_type); },
    async mfaPruefen(code) {
      const f = (await this.mfaFaktoren()).find((x) => x.status === 'verified');
      if (!f) throw new Error('Für dieses Konto ist keine Zwei-Faktor-Anmeldung eingerichtet.');
      return pruefe(await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.replace(/\s/g, '') }));
    },
    async mfaEinrichten() {
      for (const f of (await this.mfaFaktoren()).filter((x) => x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const d = pruefe(await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Delta ' + new Date().toISOString().slice(0, 16) }));
      return { id: d.id, qr: d.totp.qr_code, geheim: d.totp.secret };
    },
    async mfaBestaetigen(id, code) { return pruefe(await sb.auth.mfa.challengeAndVerify({ factorId: id, code: code.replace(/\s/g, '') })); },
    async mfaEntfernen() { for (const f of await this.mfaFaktoren()) pruefe(await sb.auth.mfa.unenroll({ factorId: f.id })); },

    // ---------- Benutzer ----------
    async ich() {
      const s = await this.sitzung(); if (!s) return null;
      const { data, error } = await sb.from('benutzer').select('id,name,email,ist_admin,status').eq('id', s.user.id).maybeSingle();
      if (error) throw new Error(deutsch(error));
      return data ? Object.assign({ mail: data.email }, data) : null;
    },

    // ---------- Anlagen (Angebote, Kostenvoranschläge) ----------
    // Prototyp: Dateien liegen im Browser (IndexedDB), die Beschreibung bei der Anfrage.
    // Mit Stufe 3: S3-kompatibler Speicher (Supabase Storage, später z. B. STACKIT Object Storage),
    // Beschreibung in delta.anfrage_anlagen. Die Anwendung nutzt nur diese Funktionen.
    anlagen: {
      GROESSE_MAX: 10 * 1024 * 1024,
      // prüft Dateityp am Dateiinhalt (nicht an der Endung) und Größe; liefert Typ und Prüfsumme
      async pruefen(datei) {
        if (!datei || !datei.size) throw new Error('Die Datei ist leer.');
        if (datei.size > this.GROESSE_MAX) throw new Error('Die Datei ist größer als 10 MB.');
        const buf = new Uint8Array(await datei.arrayBuffer());
        const kopf = (n) => Array.from(buf.slice(0, n));
        let typ = null;
        if (String.fromCharCode(...kopf(5)) === '%PDF-') typ = 'application/pdf';
        else if (kopf(8).join(',') === '137,80,78,71,13,10,26,10') typ = 'image/png';
        else if (kopf(3).join(',') === '255,216,255') typ = 'image/jpeg';
        if (!typ) throw new Error('Nur PDF, JPG oder PNG sind möglich.');
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join('');
        return { typ, groesse: datei.size, sha256: hash, blob: new Blob([buf], { type: typ }) };
      },
      async speichern(id, blob) { await idb('readwrite', (st) => st.put(blob, id)); return id; },
      async laden(id) { return idb('readonly', (st) => st.get(id)); },
      async entfernen(id) { await idb('readwrite', (st) => st.delete(id)); }
    },

    // ---------- Schutz für die Anwendungsseiten ----------
    // Ohne Konfiguration läuft Delta als Demo. Sonst: angemeldet, ggf. zweiter Faktor, Konto freigeschaltet.
    async schutz() {
      if (!aktiv) { if (K.supabaseUrl) throw new Error('Die Anmeldung konnte nicht geladen werden. Bitte Seite neu laden.'); return { demo: true }; }
      const weiter = (grund) => { location.replace('anmeldung.html' + (grund ? '?' + grund : '')); return new Promise(() => {}); };
      if (!(await this.sitzung())) return weiter();
      const st = await this.mfaStufe();
      if (st.noetig === 'aal2' && st.aktuell !== 'aal2') return weiter('schritt=mfa');
      let ich; try { ich = await this.ich(); } catch (e) { ich = null; }
      if (!ich || ich.status !== 'aktiv' || (this.nurAdministratoren && !ich.ist_admin)) { await this.abmelden(); return weiter('hinweis=kein-zugang'); }
      ich.mfa = st.aktuell === 'aal2';
      return ich;
    }
  };
  window.DeltaDaten = Daten;
})();
