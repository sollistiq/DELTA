-- Delta · Mustermandanten für Präsentationen und Rolle „Präsentation“ (06.12.2026)
--
-- Die Mustermandanten erzeugt die Anwendung im Browser. Sie liegen nie in der Datenbank und mischen sich daher nie mit echten
-- Mandantendaten; Änderungen an ihnen bleiben im Browser und lassen sich dort zurücksetzen.
-- Wer sie sieht: Administratoren immer; andere Benutzer mit dem Recht benutzer.mustermandanten. Das Recht vergibt nur der
-- Administrator, je Benutzer. Für Benutzer mit der Rolle Präsentation setzt die Anwendung es fest.
-- Die Rolle Präsentation liest zugeordnete echte Mandanten und ändert dort nichts: keine Befunde, keine Benutzerverwaltung,
-- keine Einzelbuchungen, keine Gehälter, keine Freigaben und kein Export. Auf den Mustermandanten hat sie in der Anwendung alle Rechte.
set search_path = delta, public;

alter table delta.benutzer add column if not exists mustermandanten boolean not null default false;
comment on column delta.benutzer.mustermandanten is 'Sieht die Mustermandanten für Präsentationen (erzeugt im Browser, nie in der Datenbank). Administratoren immer.';

insert into delta.rollen (id, name, beschreibung, rechte, flags, fest)
select 'praes', 'Präsentation', 'Zeigt Delta mit den Mustermandanten; zugeordnete Mandanten nur lesen, ohne Befunde',
       (select jsonb_object_agg(f.id, case when f.id in ('benutzer', 'zugriffe', 'befunde') then 0 else 1 end) from delta.funktionen f),
       '{"buch": false, "gehalt": false, "frei": false, "export": false, "allebud": true}'::jsonb, false
on conflict (id) do nothing;  -- angepasste Rolle nicht überschreiben

-- Für die Anwendung: darf der angemeldete Benutzer die Mustermandanten sehen?
create or replace function delta.sieht_mustermandanten() returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_admin() or coalesce((select b.mustermandanten from delta.benutzer b where b.id = delta.ich() and b.status = 'aktiv'), false);
$$;

do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function delta.sieht_mustermandanten() to %I', r);
    end if;
  end loop;
end $$;
