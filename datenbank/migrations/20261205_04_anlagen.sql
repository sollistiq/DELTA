-- =====================================================================
-- Delta · Anlagen zu Budgetanfragen (Angebote, Kostenvoranschläge)
-- Stand 05.12.2026 · baut auf 20261203_01 bis _03 auf
--
-- Regeln (wie in der Anwendung)
--  * Erlaubt sind PDF, JPG und PNG bis 10 MB. Die Datei selbst liegt in einem S3-kompatiblen
--    Speicher (Supabase Storage, später z. B. STACKIT Object Storage) unter speicher_schluessel.
--    Diese Tabelle hält Beschreibung, Prüfsumme und Rechte.
--  * Wer die Anfrage sehen darf, sieht auch ihre Anlagen.
--  * Hochladen darf, wer im Mandanten Budgets bearbeiten darf und die Anfrage sieht.
--  * Entfernen darf nur, wer hochgeladen hat (oder ein Administrator), und nur bis zur ersten
--    Entscheidung. Danach bleiben Anlagen unverändert erhalten; Nachreichen bleibt möglich.
--  * Regel „Angebot erforderlich ab“ (budget_regeln.angebot_ab, null = keine Pflicht, 0 = bei jeder Anfrage):
--    Eine Freigabe ist erst möglich, wenn ein Angebot oder Kostenvoranschlag angehängt ist.
-- =====================================================================
set search_path = delta, public;

-- Neue Regel: für bestehende Mandanten zunächst aus (null), einschalten unter Budgets → Regeln
alter table delta.budget_regeln add column if not exists angebot_ab numeric(12,2) default null
  check (angebot_ab is null or angebot_ab >= 0);

create table delta.anfrage_anlagen (
  id            uuid primary key default gen_random_uuid(),
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  anfrage_id    uuid not null references delta.budget_anfragen(id) on delete cascade,
  art           text not null check (art in ('angebot','kostenvoranschlag','sonstiges')),
  dateiname     text not null check (length(dateiname) between 1 and 200),
  mime          text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  groesse       int  not null check (groesse > 0 and groesse <= 10485760),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  speicher_schluessel text not null unique,      -- <mandant>/anfragen/<anfrage>/<id>
  nachgereicht  boolean not null default false,   -- nach der ersten Entscheidung hochgeladen
  hochgeladen_von uuid not null default delta.ich(),
  hochgeladen_am  timestamptz not null default now()
);
create index on delta.anfrage_anlagen (anfrage_id);

-- Ist zu einer Anfrage schon entschieden worden? (unabhängig von den Leserechten des Aufrufers)
create or replace function delta.anfrage_entschieden(a uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.freigabe_schritte where anfrage_id = a);
$$;

-- Beim Hochladen: Mandant prüfen, Speicherort, Benutzer und Zeitpunkt festlegen
create or replace function delta.anlage_vorbereiten() returns trigger
language plpgsql security definer set search_path = delta as $$
declare m uuid;
begin
  select mandant_id into m from delta.budget_anfragen where id = new.anfrage_id;
  if m is null or m <> new.mandant_id then raise exception 'Anfrage gehört zu einem anderen Mandanten'; end if;
  new.id := coalesce(new.id, gen_random_uuid());
  new.speicher_schluessel := new.mandant_id || '/anfragen/' || new.anfrage_id || '/' || new.id;
  new.nachgereicht := delta.anfrage_entschieden(new.anfrage_id);
  new.hochgeladen_von := delta.ich();
  new.hochgeladen_am := now();
  return new;
end $$;
create trigger anlage_vorbereiten before insert on delta.anfrage_anlagen
  for each row execute function delta.anlage_vorbereiten();

-- Einziger Weg, eine Anfrage zu entscheiden (wie 20261203_01, zusätzlich Regel „Angebot erforderlich ab“)
create or replace function delta.anfrage_entscheiden(p_anfrage uuid, p_ok boolean, p_grund text default null)
returns text language plpgsql security definer set search_path = delta as $$
declare
  a delta.budget_anfragen; n int; soll uuid; ab numeric;
begin
  select * into a from delta.budget_anfragen where id = p_anfrage for update;
  if not found or not delta.hat_zugang(a.mandant_id) then raise exception 'Anfrage nicht gefunden'; end if;
  if a.status <> 'offen' then raise exception 'Anfrage ist bereits %', a.status; end if;
  if delta.recht(a.mandant_id, 'budgets') < 2 then raise exception 'Keine Berechtigung für Budgets'; end if;
  select count(*) into n from delta.freigabe_schritte where anfrage_id = a.id;
  soll := (a.stufen -> n ->> 'wer')::uuid;
  if soll is distinct from delta.ich() and not delta.ist_admin() then
    raise exception 'Diese Stufe entscheidet ein anderer Benutzer';
  end if;
  select angebot_ab into ab from delta.budget_regeln where mandant_id = a.mandant_id;
  if p_ok and ab is not null and a.betrag >= ab and not exists (
       select 1 from delta.anfrage_anlagen x where x.anfrage_id = a.id and x.art in ('angebot','kostenvoranschlag')) then
    raise exception 'Freigabe erst mit Angebot oder Kostenvoranschlag als Anlage (Regel ab % €)', ab;
  end if;
  insert into delta.freigabe_schritte (anfrage_id, mandant_id, stufe, fuer, entschieden_von, ok, grund)
  values (a.id, a.mandant_id, n + 1, soll, delta.ich(), p_ok, nullif(p_grund, ''));
  update delta.budget_anfragen
     set status = case when not p_ok then 'abgelehnt' when n + 1 >= jsonb_array_length(a.stufen) then 'freigegeben' else 'offen' end
   where id = a.id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (a.mandant_id, delta.ich(), 'budget_anfragen', case when p_ok then 'FREIGABE' else 'ABLEHNUNG' end, a.id::text,
          a.text || ', ' || a.betrag || ' €' || case when soll <> delta.ich() then ' (in Vertretung)' else '' end);
  return (select status from delta.budget_anfragen where id = a.id);
end $$;

-- Für den Dateispeicher: Darf der angemeldete Benutzer ein Objekt ohne Beschreibung (verwaist) entfernen?
create or replace function delta.anlage_objekt_verwaist(schluessel text) returns boolean
language sql stable security definer set search_path = delta as $$
  select not exists (select 1 from delta.anfrage_anlagen where speicher_schluessel = schluessel)
     and split_part(schluessel, '/', 1) ~ '^[0-9a-f-]{36}$'
     and delta.recht(split_part(schluessel, '/', 1)::uuid, 'budgets') = 2;
$$;

-- ---------------------------------------------------------------------
-- Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.anfrage_anlagen enable row level security;

-- Sichtbar, wenn die Anfrage sichtbar ist (die Unterabfrage unterliegt den Zeilenrechten der Anfragen)
create policy lesen on delta.anfrage_anlagen for select
  using (exists (select 1 from delta.budget_anfragen a where a.id = anfrage_id));
create policy hochladen on delta.anfrage_anlagen for insert
  with check (delta.recht(mandant_id, 'budgets') = 2 and hochgeladen_von = delta.ich()
              and exists (select 1 from delta.budget_anfragen a where a.id = anfrage_id and a.mandant_id = anfrage_anlagen.mandant_id));
create policy entfernen on delta.anfrage_anlagen for delete
  using ((hochgeladen_von = delta.ich() or delta.ist_admin()) and not delta.anfrage_entschieden(anfrage_id));
-- kein UPDATE: eine Anlage bleibt, wie sie hochgeladen wurde

create trigger protokoll after insert or update or delete on delta.anfrage_anlagen
  for each row execute function delta.protokolliere();

do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, delete on delta.anfrage_anlagen to %I', r);
      execute format('revoke update on delta.anfrage_anlagen from %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
