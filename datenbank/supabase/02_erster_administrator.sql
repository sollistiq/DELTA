-- Delta · Ersten Administrator anlegen
-- Vorher in Supabase unter Authentication → Users → Add user → Create new user
-- das eigene Konto anlegen (E-Mail und Passwort, „Auto Confirm User“ anhaken).
-- Dann hier die E-Mail-Adresse eintragen und im SQL Editor ausführen.

insert into delta.benutzer (id, name, email, ist_admin, status, mfa)
select id, 'Patrick', email, true, 'aktiv', false
from auth.users
where email = 'DEINE-E-MAIL@sollistiq.com'      -- ← anpassen
on conflict (id) do update set ist_admin = true, status = 'aktiv';

-- Kontrolle: muss genau eine Zeile zeigen
select id, name, email, ist_admin, status from delta.benutzer;
