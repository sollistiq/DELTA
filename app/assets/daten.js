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
