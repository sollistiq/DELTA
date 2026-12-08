-- Delta · Kanzlei-Ebene (08.12.2026)
--
-- Jeder Mandant gehört genau einer Kanzlei (Steuerberatung, Wirtschaftsprüfung, Unternehmensberatung, Rechtsberatung).
-- Soll-Ist-IQ betreibt Delta und ist selbst die erste Kanzlei (betreiber); alle bisherigen Mandanten und Benutzer gehören zu ihr.
--
-- Kanzlei-Administratoren (benutzer.kanzlei_admin) verwalten Mandanten und Benutzer ihrer Kanzlei und haben dort alle Rechte.
-- Der Betreiber-Administrator (benutzer.ist_admin) legt Kanzleien und ihre ersten Administratoren an und hat alle Rechte in der
-- eigenen Kanzlei. Mandanten anderer Kanzleien sieht er nicht, weder Zahlen noch Namen: Ihre Daten unterliegen der
-- Verschwiegenheit der Kanzlei, und der Betreiber erhält nur Zugang, soweit die Kanzlei ihn eröffnet:
--   * als Gast: die Kanzlei ordnet einen Benutzer einer anderen Kanzlei einem ihrer Mandanten zu (delta.gast_einladen);
--   * als befristeter Support-Zugriff: die Kanzlei erteilt einem Benutzer des Betreibers für höchstens 14 Tage Lesezugriff,
--     ohne Befunde und ohne Sonderrechte; Erteilen und Beenden stehen im Protokoll, der Eintrag ist nur fortschreibbar.
-- Mandantenkürzel sind je Kanzlei eindeutig. Rollen bleiben gemeinsame Vorlagen; sie pflegt der Betreiber.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Kanzleien
-- ---------------------------------------------------------------------
create table delta.kanzleien (
  id          uuid primary key default gen_random_uuid(),
  kurz        text not null unique check (btrim(kurz) <> ''),
  name        text not null check (btrim(name) <> ''),
  art         text not null check (art in ('beratung','steuerberatung','wirtschaftspruefung','rechtsberatung')),
  ort         text,
  betreiber   boolean not null default false,
  angelegt_am timestamptz not null default now()
);
create unique index kanzleien_ein_betreiber on delta.kanzleien (betreiber) where betreiber;
insert into delta.kanzleien (kurz, name, art, ort, betreiber) values ('SII', 'Soll-Ist-IQ', 'beratung', 'Kirchhundem', true);

create or replace function delta.betreiber_kanzlei() returns uuid
language sql stable security definer set search_path = delta as $$
  select id from delta.kanzleien where betreiber;
$$;

-- ---------------------------------------------------------------------
-- 2. Mandanten und Benutzer gehören zu einer Kanzlei
-- ---------------------------------------------------------------------
alter table delta.mandanten add column kanzlei_id uuid references delta.kanzleien(id);
update delta.mandanten set kanzlei_id = delta.betreiber_kanzlei() where kanzlei_id is null;
alter table delta.mandanten alter column kanzlei_id set not null;
alter table delta.mandanten drop constraint if exists mandanten_kurz_key;
create unique index mandanten_kurz_je_kanzlei on delta.mandanten (kanzlei_id, lower(kurz));

alter table delta.benutzer add column kanzlei_id uuid references delta.kanzleien(id);
alter table delta.benutzer add column kanzlei_admin boolean not null default false;
update delta.benutzer set kanzlei_id = delta.betreiber_kanzlei() where kanzlei_id is null;
alter table delta.benutzer alter column kanzlei_id set not null;
comment on column delta.benutzer.ist_admin is 'Betreiber-Administrator (Soll-Ist-IQ): legt Kanzleien an, alle Rechte nur in der eigenen Kanzlei';
comment on column delta.benutzer.kanzlei_admin is 'Kanzlei-Administrator: verwaltet Mandanten und Benutzer seiner Kanzlei und hat dort alle Rechte';

create or replace function delta.meine_kanzlei() returns uuid
language sql stable security definer set search_path = delta as $$
  select kanzlei_id from delta.benutzer where id = delta.ich() and status = 'aktiv';
$$;
create or replace function delta.kanzlei_von(m uuid) returns uuid
language sql stable security definer set search_path = delta as $$
  select kanzlei_id from delta.mandanten where id = m;
$$;
-- Kanzlei-Administrator der Kanzlei k (der Betreiber-Administrator ist es in der Kanzlei des Betreibers)
create or replace function delta.ist_kanzlei_admin(k uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select coalesce((select b.kanzlei_id = k and (b.kanzlei_admin or b.ist_admin) from delta.benutzer b
                   where b.id = delta.ich() and b.status = 'aktiv'), false);
$$;
create or replace function delta.ist_admin_fuer(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_kanzlei_admin(delta.kanzlei_von(m));
$$;

-- Neue Mandanten und Benutzer gehören zur Kanzlei dessen, der sie anlegt (ohne Anmeldung: Kanzlei des Betreibers)
create or replace function delta.mandant_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id, delta.meine_kanzlei(), delta.betreiber_kanzlei());
  if tg_op = 'UPDATE' and new.kanzlei_id is distinct from old.kanzlei_id then
    raise exception 'Ein Mandant wechselt die Kanzlei nicht; bitte beim Betreiber anfragen';
  end if;
  return new;
end $$;
create trigger kanzlei before insert or update on delta.mandanten for each row execute function delta.mandant_kanzlei();

create or replace function delta.benutzer_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id, delta.meine_kanzlei(), delta.betreiber_kanzlei());
  if new.ist_admin and new.kanzlei_id is distinct from delta.betreiber_kanzlei() then
    raise exception 'Betreiber-Administratoren gehören zur Kanzlei des Betreibers';
  end if;
  if delta.ich() is not null then
    if new.ist_admin and (tg_op = 'INSERT' or not old.ist_admin) and not delta.ist_admin() then
      raise exception 'Nur ein Betreiber-Administrator ernennt Betreiber-Administratoren';
    end if;
    if tg_op = 'UPDATE' and new.kanzlei_id is distinct from old.kanzlei_id and not delta.ist_admin() then
      raise exception 'Die Kanzlei eines Benutzers ändert nur der Betreiber';
    end if;
  end if;
  return new;
end $$;
create trigger kanzlei before insert or update on delta.benutzer for each row execute function delta.benutzer_kanzlei();

-- ---------------------------------------------------------------------
-- 3. Befristeter Support-Zugriff des Betreibers, von der Kanzlei erteilt (nur lesen, ohne Befunde, ohne Sonderrechte)
-- ---------------------------------------------------------------------
create table delta.support_zugriffe (
  id          bigint generated always as identity primary key,
  kanzlei_id  uuid not null references delta.kanzleien(id) on delete cascade,
  mandant_id  uuid references delta.mandanten(id) on delete cascade,     -- leer: alle Mandanten der Kanzlei
  benutzer_id uuid not null references delta.benutzer(id) on delete cascade,
  grund       text not null check (btrim(grund) <> ''),
  bis         timestamptz not null,
  erteilt_von uuid not null default delta.ich(),
  erteilt_am  timestamptz not null default now(),
  beendet_am  timestamptz,
  check (bis > erteilt_am and bis <= erteilt_am + interval '14 days')
);

create or replace function delta.support_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if tg_op = 'DELETE' then raise exception 'Support-Zugriffe bleiben im Verlauf; beenden statt löschen'; end if;
  if tg_op = 'UPDATE' then
    if old.beendet_am is not null or new.beendet_am is null
       or (new.kanzlei_id, new.mandant_id, new.benutzer_id, new.grund, new.bis, new.erteilt_von, new.erteilt_am)
          is distinct from (old.kanzlei_id, old.mandant_id, old.benutzer_id, old.grund, old.bis, old.erteilt_von, old.erteilt_am) then
      raise exception 'Ein Support-Zugriff lässt sich nur beenden';
    end if;
    return new;
  end if;
  if new.kanzlei_id = delta.betreiber_kanzlei() then raise exception 'Support-Zugriff gilt nur für Kanzleien außer dem Betreiber'; end if;
  if not exists (select 1 from delta.benutzer b where b.id = new.benutzer_id and b.status = 'aktiv' and b.kanzlei_id = delta.betreiber_kanzlei()) then
    raise exception 'Support-Zugriff nur für aktive Benutzer des Betreibers';
  end if;
  if new.mandant_id is not null and delta.kanzlei_von(new.mandant_id) is distinct from new.kanzlei_id then
    raise exception 'Der Mandant gehört nicht zu dieser Kanzlei';
  end if;
  return new;
end $$;
create trigger pruefen before insert or update or delete on delta.support_zugriffe for each row execute function delta.support_pruefen();

create or replace function delta.support_aktiv(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.support_zugriffe s join delta.benutzer b on b.id = s.benutzer_id and b.status = 'aktiv'
                 where s.benutzer_id = delta.ich() and s.kanzlei_id = delta.kanzlei_von(m) and (s.mandant_id is null or s.mandant_id = m)
                   and s.beendet_am is null and now() < s.bis);
$$;

-- ---------------------------------------------------------------------
-- 4. Rechteprüfung mit Kanzlei (ersetzt die Fassung aus 20261203_01 bzw. 20261205_05)
-- ---------------------------------------------------------------------
create or replace function delta.recht(m uuid, f text) returns int
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin_fuer(m) then 2
    else greatest(
      coalesce((
        select coalesce(z.stufe, (r.rechte ->> f)::int, 0)
        from delta.benutzer b
        join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
        join delta.rollen r on r.id = bm.rolle_id
        left join delta.zugriffe z on z.benutzer_id = b.id and z.mandant_id = m and z.funktion = f
        where b.id = delta.ich() and b.status = 'aktiv'), 0),
      case when f <> 'befunde' and delta.support_aktiv(m) then 1 else 0 end)
  end;
$$;

create or replace function delta.sonderrecht(m uuid, s text) returns boolean
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin_fuer(m) then true
    else coalesce((
      select coalesce(zs.erlaubt, (r.flags ->> s)::boolean, false)
      from delta.benutzer b
      join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
      join delta.rollen r on r.id = bm.rolle_id
      left join delta.zugriffe_sonderrechte zs on zs.benutzer_id = b.id and zs.mandant_id = m and zs.recht = s
      where b.id = delta.ich() and b.status = 'aktiv'), false)
  end;
$$;

create or replace function delta.hat_zugang(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_admin_fuer(m) or delta.support_aktiv(m) or exists (
    select 1 from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
    where bm.benutzer_id = delta.ich() and bm.mandant_id = m and b.status = 'aktiv');
$$;

create or replace function delta.rolle_im_mandant(m uuid) returns text
language sql stable security definer set search_path = delta as $$
  select case when delta.ist_admin_fuer(m) then 'admin' else coalesce(
    (select bm.rolle_id from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
      where bm.mandant_id = m and bm.benutzer_id = delta.ich() and b.status = 'aktiv'),
    case when delta.support_aktiv(m) then 'support' end) end;
$$;

-- Freigabe in Vertretung: der Kanzlei-Administrator des Mandanten (wie 20261205_04, sonst unverändert)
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
  if soll is distinct from delta.ich() and not delta.ist_admin_fuer(a.mandant_id) then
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

-- ---------------------------------------------------------------------
-- 5. Gastzugang und Übersicht
-- ---------------------------------------------------------------------
-- Die Kanzlei ordnet einen Benutzer einer anderen Kanzlei (z. B. Soll-Ist-IQ) einem ihrer Mandanten zu, über die E-Mail-Adresse.
-- Benutzer fremder Kanzleien bleiben dabei unsichtbar; die Funktion meldet nur, ob die Adresse gefunden wurde.
create or replace function delta.gast_einladen(p_mandant uuid, p_email text, p_rolle text)
returns text language plpgsql security definer set search_path = delta as $$
declare g delta.benutzer;
begin
  if not delta.ist_admin_fuer(p_mandant) then raise exception 'Gäste lädt nur der Administrator der Kanzlei des Mandanten ein'; end if;
  if exists (select 1 from delta.rollen where id = p_rolle and fest) or not exists (select 1 from delta.rollen where id = p_rolle) then
    raise exception 'Rolle % ist für Gäste nicht möglich', p_rolle;
  end if;
  select * into g from delta.benutzer where lower(email) = lower(btrim(p_email)) and status = 'aktiv';
  if not found then raise exception 'Kein aktiver Benutzer mit dieser E-Mail-Adresse'; end if;
  insert into delta.benutzer_mandanten (benutzer_id, mandant_id, rolle_id) values (g.id, p_mandant, p_rolle)
  on conflict (benutzer_id, mandant_id) do update set rolle_id = excluded.rolle_id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'benutzer_mandanten', 'GAST', g.id::text, g.name || ' als Gast (' || p_rolle || ')');
  return g.name;
end $$;

-- Für den Betreiber: Kanzleien mit Zahl der Mandanten und Benutzer (ohne Namen der Mandanten); Kanzleien sehen sich selbst
create or replace function delta.kanzleien_uebersicht()
returns table (id uuid, kurz text, name text, art text, ort text, betreiber boolean, mandanten int, benutzer int, support_aktiv int)
language sql stable security definer set search_path = delta as $$
  select k.id, k.kurz, k.name, k.art, k.ort, k.betreiber,
         (select count(*)::int from delta.mandanten m where m.kanzlei_id = k.id),
         (select count(*)::int from delta.benutzer b where b.kanzlei_id = k.id and b.status <> 'deaktiviert'),
         (select count(*)::int from delta.support_zugriffe s where s.kanzlei_id = k.id and s.beendet_am is null and now() < s.bis)
  from delta.kanzleien k
  where delta.ist_admin() or k.id = delta.meine_kanzlei()
  order by k.betreiber desc, k.name;
$$;

-- ---------------------------------------------------------------------
-- 6. Protokoll je Kanzlei
-- ---------------------------------------------------------------------
alter table delta.protokoll add column kanzlei_id uuid;
create or replace function delta.protokoll_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id,
    case when new.mandant_id is not null then delta.kanzlei_von(new.mandant_id) end,
    nullif(coalesce(new.nachher ->> 'kanzlei_id', new.vorher ->> 'kanzlei_id'), '')::uuid,
    case when new.tabelle = 'kanzleien' then nullif(coalesce(new.nachher ->> 'id', new.vorher ->> 'id'), '')::uuid end);
  return new;
end $$;
create trigger kanzlei before insert on delta.protokoll for each row execute function delta.protokoll_kanzlei();

create or replace function delta.support_protokoll() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  insert into delta.protokoll (mandant_id, kanzlei_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (new.mandant_id, new.kanzlei_id, delta.ich(), 'support_zugriffe', case when tg_op = 'INSERT' then 'SUPPORT' else 'SUPPORT ENDE' end, new.id::text,
          (select name from delta.benutzer where id = new.benutzer_id) || case when tg_op = 'INSERT'
            then ': Lesezugriff bis ' || to_char(new.bis at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI') || ', Grund: ' || new.grund else ': beendet' end);
  return null;
end $$;
create trigger protokoll after insert or update on delta.support_zugriffe for each row execute function delta.support_protokoll();
create trigger protokoll after insert or update or delete on delta.kanzleien for each row execute function delta.protokolliere();
update delta.rollen set beschreibung = 'Betreiber (Soll-Ist-IQ) · legt Kanzleien an, alle Rechte in der eigenen Kanzlei' where id = 'admin';
update delta.rollen set beschreibung = 'Kanzlei · bearbeitet zugeordnete Mandanten' where id = 'berater';

-- ---------------------------------------------------------------------
-- 7. Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.kanzleien enable row level security;
alter table delta.support_zugriffe enable row level security;
-- Kanzleien: der Betreiber sieht und pflegt alle; Benutzer sehen ihre Kanzlei und die Kanzlei der Mandanten, bei denen sie Gast sind
create policy lesen on delta.kanzleien for select
  using (delta.ist_admin() or id = delta.meine_kanzlei() or exists (select 1 from delta.mandanten m where m.kanzlei_id = kanzleien.id));
create policy betreiber on delta.kanzleien for insert with check (delta.ist_admin() and not betreiber);
create policy pflegen on delta.kanzleien for update using (delta.ist_admin() or delta.ist_kanzlei_admin(id))
  with check ((delta.ist_admin() or delta.ist_kanzlei_admin(id)) and betreiber = (id = delta.betreiber_kanzlei()));

-- Mandanten: anlegen und pflegen der Kanzlei-Administrator (der Betreiber nur in seiner Kanzlei)
drop policy admin on delta.mandanten;
create policy kanzlei on delta.mandanten for all using (delta.ist_kanzlei_admin(kanzlei_id)) with check (delta.ist_kanzlei_admin(kanzlei_id));

-- Benutzer: sich selbst, die Benutzer der eigenen Kanzlei (Kanzlei-Administrator), die Benutzer der eigenen Mandanten
-- (Recht „Zugriffe“, auch Gäste) und für den Betreiber die Administratoren aller Kanzleien
drop policy selbst on delta.benutzer;
drop policy admin on delta.benutzer;
create policy lesen on delta.benutzer for select using (id = delta.ich() or delta.ist_kanzlei_admin(kanzlei_id)
  or (delta.ist_admin() and kanzlei_admin)
  or exists (select 1 from delta.benutzer_mandanten bm where bm.benutzer_id = benutzer.id and delta.recht(bm.mandant_id, 'zugriffe') >= 1));
create policy kanzlei on delta.benutzer for all
  using (delta.ist_kanzlei_admin(kanzlei_id) or (delta.ist_admin() and kanzlei_admin))
  with check (delta.ist_kanzlei_admin(kanzlei_id) or (delta.ist_admin() and kanzlei_admin));

drop policy admin on delta.benutzer_mandanten;
create policy kanzlei on delta.benutzer_mandanten for all using (delta.ist_admin_fuer(mandant_id)) with check (delta.ist_admin_fuer(mandant_id));

drop policy pflegen on delta.zugriffe;
create policy pflegen on delta.zugriffe for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin_fuer(mandant_id)));
drop policy pflegen on delta.zugriffe_sonderrechte;
create policy pflegen on delta.zugriffe_sonderrechte for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin_fuer(mandant_id)));

-- Protokoll: Mandanteneinträge mit Recht „Zugriffe“, Kanzleieinträge für deren Administrator, übrige für den Betreiber;
-- eigene Einträge ohne Mandant (z. B. eine Kanzlei anlegen) sieht jeder selbst
drop policy lesen on delta.protokoll;
create policy lesen on delta.protokoll for select using (
  (mandant_id is not null and delta.recht(mandant_id, 'zugriffe') >= 1)
  or (mandant_id is null and kanzlei_id is not null and delta.ist_kanzlei_admin(kanzlei_id))
  or (mandant_id is null and kanzlei_id is null and delta.ist_admin())
  or (mandant_id is null and benutzer_id = delta.ich()));

drop policy entfernen on delta.anfrage_anlagen;
create policy entfernen on delta.anfrage_anlagen for delete
  using ((hochgeladen_von = delta.ich() or delta.ist_admin_fuer(mandant_id)) and not delta.anfrage_entschieden(anfrage_id));

-- Support-Zugriffe: erteilen und beenden der Kanzlei-Administrator; lesen auch der berechtigte Benutzer selbst
create policy lesen on delta.support_zugriffe for select using (delta.ist_kanzlei_admin(kanzlei_id) or benutzer_id = delta.ich());
create policy erteilen on delta.support_zugriffe for insert with check (delta.ist_kanzlei_admin(kanzlei_id) and erteilt_von = delta.ich());
create policy beenden on delta.support_zugriffe for update using (delta.ist_kanzlei_admin(kanzlei_id)) with check (delta.ist_kanzlei_admin(kanzlei_id));

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update on delta.kanzleien to %I', r);
      execute format('grant select, insert, update on delta.support_zugriffe to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
