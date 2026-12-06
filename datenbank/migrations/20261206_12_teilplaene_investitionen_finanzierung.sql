-- Delta · Teilpläne Investitionen und Finanzierung (06.12.2026, Vorgabe von Patrick: Variante a)
--
-- Der Teilplan führt. Aus dem Investitionsplan rechnet Delta die Abschreibung und die Zugänge je Anlagekonto und KOST
-- (Investitionsbudgets), aus dem Finanzierungsplan die Zinsen. Diese Planwerte sind gesperrt (herkunft = 'teilplan');
-- Abweichungen nur über Planwerte mit herkunft = 'anpassung' und Grund. Welche Konten die berechneten Werte aufnehmen,
-- steht je Mandant in konten.plan_aus. Jede Eingabe in den Teilplänen steht im Verlauf (teilplan_verlauf).
-- Liquidität und Bilanz rechnet die Anwendung aus denselben Größen (plan_teilplan_liquiditaet).
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Konten für berechnete Planwerte, Herkunft eines Planwerts
-- ---------------------------------------------------------------------
alter table delta.konten add column plan_aus text check (plan_aus in ('abschreibung','abschreibung_immateriell','zinsen'));
create unique index konten_plan_aus_je_mandant on delta.konten (mandant_id, plan_aus) where plan_aus is not null;

alter table delta.planwerte add column herkunft text not null default 'eingabe' check (herkunft in ('eingabe','teilplan','anpassung'));
alter table delta.planwerte drop constraint planwerte_pkey;
alter table delta.planwerte add primary key (plan_id, zeile, konto, kost1, kost2, monat, herkunft);
alter table delta.planwerte_verlauf add column herkunft text not null default 'eingabe';

-- ---------------------------------------------------------------------
-- 2. Teilpläne
-- ---------------------------------------------------------------------
create table delta.plan_anlagen (                       -- Zugänge des Investitionsplans
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung   text not null check (length(bezeichnung) between 1 and 200),
  konto         text not null check (konto ~ '^[0-9]{3,5}$'),          -- Anlagekonto (SKR04 0100–0199 immateriell)
  nutzungsdauer_monate int not null check (nutzungsdauer_monate between 1 and 1200),
  kost1         text not null default '',
  kost2         text not null default ''
);
create table delta.plan_anlagen_zugaenge (              -- netto je Monat (Anzahlungen und Teillieferungen als eigene Monate)
  anlage_id     uuid not null references delta.plan_anlagen(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  monat         date not null,
  betrag        numeric(14,2) not null check (betrag >= 0),
  primary key (anlage_id, monat)
);
create table delta.plan_darlehen (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung   text not null check (length(bezeichnung) between 1 and 200),
  bank          text,
  art           text not null default 'raten' check (art in ('raten','annuitaet','endfaellig')),
  betrag        numeric(14,2) not null check (betrag >= 0),   -- Bestand: Restschuld am Jahresanfang; neu: Auszahlungsbetrag
  auszahlung    date,                                          -- null: Bestand
  zins_prozent  numeric(6,3) not null default 0 check (zins_prozent >= 0),
  tilgung_monat numeric(14,2) not null default 0 check (tilgung_monat >= 0),   -- Ratendarlehen
  rate_monat    numeric(14,2) not null default 0 check (rate_monat >= 0),      -- Annuitätendarlehen
  tilgung_ab    date                                           -- Tilgungsbeginn bzw. Fälligkeit (endfällig)
);
create table delta.plan_teilwerte (                     -- Eingabereihen je Monat
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  art           text not null check (art in ('afa_bestand','verkauf','zinsen_sonst')),
  konto         text not null default '',                     -- bei afa_bestand das Abschreibungskonto
  monat         date not null,
  betrag        numeric(14,2) not null check (betrag >= 0),
  primary key (plan_id, art, konto, monat)
);
create table delta.teilplan_verlauf (
  id            bigint generated always as identity primary key,
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  tabelle       text not null,
  schluessel    text not null,
  alt           jsonb,                                         -- null: neu angelegt
  neu           jsonb,                                         -- null: entfernt
  nach_freigabe boolean not null default false,
  grund         text,
  geaendert_von uuid,
  geaendert_am  timestamptz not null default now()
);
create index on delta.teilplan_verlauf (plan_id, schluessel, geaendert_am desc);
create trigger nur_fortschreiben before update or delete on delta.teilplan_verlauf for each row execute function delta.planverlauf_schuetzen();

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Zins- und Tilgungsplan je Darlehen im Planjahr (wie die Anwendung): Zinsen = Restschuld nach Auszahlung × Zinssatz / 12
create or replace function delta.plan_darlehen_monate(pid uuid)
returns table (darlehen_id uuid, monat date, auszahlung numeric, zinsen numeric, tilgung numeric, restschuld numeric)
language plpgsql stable security definer set search_path = delta as $$
declare
  p delta.plaene; d delta.plan_darlehen; r numeric; z numeric; t numeric; m date; i int; vorher boolean;
begin
  select * into p from delta.plaene x where x.id = pid; if not found then return; end if;
  for d in select * from delta.plan_darlehen x where x.plan_id = pid order by x.bezeichnung, x.id loop
    vorher := d.auszahlung is not null and d.auszahlung < make_date(p.jahr, 1, 1);
    r := case when d.auszahlung is not null and not vorher then 0 else d.betrag end;
    for i in 1..12 loop
      m := make_date(p.jahr, i, 1); auszahlung := 0;
      if d.auszahlung = m then r := r + d.betrag; auszahlung := d.betrag; end if;
      z := round(r * d.zins_prozent / 100 / 12, 2); t := 0;
      if r > 0 and (d.auszahlung is null or vorher or m > d.auszahlung) and (d.tilgung_ab is null or m >= d.tilgung_ab) then
        t := case d.art when 'annuitaet' then greatest(0, least(d.rate_monat - z, r))
                        when 'endfaellig' then case when d.tilgung_ab = m then r else 0 end
                        else least(d.tilgung_monat, r) end;
      end if;
      t := round(t, 2); r := round(r - t, 2);
      darlehen_id := d.id; monat := m; zinsen := z; tilgung := t; restschuld := r;
      return next;
    end loop;
  end loop;
end $$;

-- Abschreibung je Konto und Monat: Bestand + jeder Zugang linear über die Nutzungsdauer ab seinem Monat
create or replace function delta.plan_abschreibung(pid uuid) returns table (konto text, monat date, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select * from delta.plaene where id = pid),
  mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  ziel as (select (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung') as sach,
                  coalesce((select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung_immateriell'),
                           (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung')) as imm),
  teile as (
    select case when a.konto < '0200' then (select imm from ziel) else (select sach from ziel) end as konto, mo.monat, z.betrag / a.nutzungsdauer_monate as betrag
    from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id
    join mo on mo.monat >= z.monat and mo.monat < z.monat + make_interval(months => a.nutzungsdauer_monate)
    where a.plan_id = pid
    union all
    select t.konto, t.monat, t.betrag from delta.plan_teilwerte t where t.plan_id = pid and t.art = 'afa_bestand')
  select konto, monat, round(sum(betrag), 2) from teile where konto is not null group by konto, monat;
$$;

-- Liquiditätswirksame Größen der Teilpläne je Monat (für die Liquiditätsplanung der Anwendung)
create or replace function delta.plan_teilplan_liquiditaet(pid uuid)
returns table (monat date, investitionen numeric, anlagenverkauf numeric, darlehensauszahlungen numeric, tilgung numeric, zinsen_darlehen numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select * from delta.plaene where id = pid), mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  d as (select * from delta.plan_darlehen_monate(pid))
  select mo.monat,
    coalesce((select sum(z.betrag) from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid and z.monat = mo.monat), 0),
    coalesce((select sum(t.betrag) from delta.plan_teilwerte t where t.plan_id = pid and t.art = 'verkauf' and t.monat = mo.monat), 0),
    coalesce((select sum(d.auszahlung) from d where d.monat = mo.monat), 0),
    coalesce((select sum(d.tilgung) from d where d.monat = mo.monat), 0),
    coalesce((select sum(d.zinsen) from d where d.monat = mo.monat), 0)
  from mo where delta.recht_eine((select mandant_id from p), array['planung','liquiditaet','cockpit','prognose']) >= 1;
$$;

-- Berechnete Planwerte neu schreiben: Zugänge (Investitionsbudgets), Abschreibung, Zinsen
create or replace function delta.teilplan_uebernehmen(pid uuid) returns void
language plpgsql security definer set search_path = delta as $$
declare p delta.plaene; kz text;
begin
  select * into p from delta.plaene where id = pid; if not found then return; end if;
  perform set_config('delta.teilplan', 'an', true);
  delete from delta.planwerte where plan_id = pid and herkunft = 'teilplan';
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
  select pid, p.mandant_id, 'investition', a.konto, a.kost1, a.kost2, z.monat, sum(z.betrag), 'teilplan'
  from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid
  group by a.konto, a.kost1, a.kost2, z.monat;
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
  select pid, p.mandant_id, coalesce(k.bwa_position, 'abschreibungen'), x.konto, x.monat, x.betrag, 'teilplan'
  from delta.plan_abschreibung(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto;
  select nr into kz from delta.konten where mandant_id = p.mandant_id and plan_aus = 'zinsen';
  if kz is not null then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce((select bwa_position from delta.konten where mandant_id = p.mandant_id and nr = kz), 'zinsen'), kz, monat, sum(betrag), 'teilplan'
    from (select monat, zinsen as betrag from delta.plan_darlehen_monate(pid)
          union all select monat, betrag from delta.plan_teilwerte where plan_id = pid and art = 'zinsen_sonst') x
    group by monat;
  end if;
  perform set_config('delta.teilplan', '', true);
end $$;

-- ---------------------------------------------------------------------
-- 4. Planwerte: berechnete Werte gesperrt, Anpassung nur mit Grund
-- ---------------------------------------------------------------------
create or replace function delta.planwert_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  p delta.plaene;
  r record;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from delta.plaene where id = r.plan_id;
  if not found then if tg_op = 'DELETE' then return old; end if; return new; end if;   -- Plan wird gerade gelöscht (Kaskade)
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Planwert gehört zu einem anderen Mandanten als sein Plan'; end if;
    if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
      raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
    end if;
  end if;
  -- aus dem Teilplan berechnet: nur über teilplan_uebernehmen, ohne eigenen Verlauf (der steht im Teilplan)
  if r.herkunft = 'teilplan' or (tg_op = 'UPDATE' and old.herkunft = 'teilplan') then
    if coalesce(current_setting('delta.teilplan', true), '') <> 'an' then
      raise exception 'Dieser Planwert wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.';
    end if;
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if r.herkunft = 'eingabe' and (r.zeile = 'investition'
     or exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus is not null)) then
    raise exception 'Konto % wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.', r.konto;
  end if;
  if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  if r.herkunft = 'anpassung' and delta.ich() is not null and grund is null then
    raise exception 'Eine Anpassung des Teilplans braucht einen Grund.';
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von, herkunft)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich(), r.herkunft);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5. Teilpläne: wer darf ändern, Prüfung, Verlauf, Nachrechnen
-- ---------------------------------------------------------------------
-- Entwurf: Recht „planung“ zum Bearbeiten. Anlagen mit KOST in der Grundlage (Investitionsbudget) und ihre Zugänge:
-- auch Recht „budgets“ zum Bearbeiten mit „Alle Budgets sehen“, auch nach Freigabe (Budget = Plan).
create or replace function delta.teilplan_aenderbar(pid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.status = 'entwurf' and delta.recht(m, 'planung') = 2);
$$;
create or replace function delta.zugang_aenderbar(aid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_anlagen a join delta.plaene p on p.id = a.plan_id where a.id = aid and a.mandant_id = m and (
       delta.teilplan_aenderbar(p.id, m)
    or (p.grundlage and (a.kost1 <> '' or a.kost2 <> '') and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'))));
$$;
create or replace function delta.teilplan_lesbar(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht_eine(m, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1;
$$;

create or replace function delta.teilplan_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  r record; pid uuid; p delta.plaene; schl text;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then
    select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; schl := r.anlage_id || ':' || r.monat;
  elsif tg_table_name = 'plan_teilwerte' then
    pid := r.plan_id; schl := r.art || ':' || r.konto || ':' || r.monat;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte') then
      if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
        raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
      end if;
    elsif tg_table_name = 'plan_darlehen' then
      if (new.auszahlung is not null and new.auszahlung <> date_trunc('month', new.auszahlung)::date) or (new.tilgung_ab is not null and new.tilgung_ab <> date_trunc('month', new.tilgung_ab)::date) then
        raise exception 'Auszahlung und Tilgungsbeginn bitte als ersten Tag des Monats angeben';
      end if;
    end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.teilplan_verlauf (plan_id, mandant_id, tabelle, schluessel, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, tg_table_name, schl, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function delta.teilplan_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record; pid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_anlagen','plan_anlagen_zugaenge','plan_darlehen','plan_teilwerte'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
    execute format('create policy lesen on delta.%I for select using (delta.teilplan_lesbar(mandant_id))', t);
  end loop;
end $$;
create or replace function delta.anlage_aenderbar(pid uuid, m uuid, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.teilplan_aenderbar(pid, m)
      or exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.grundlage and (k1 <> '' or k2 <> '')
                 and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'));
$$;
create policy pflegen on delta.plan_anlagen for all using (delta.anlage_aenderbar(plan_id, mandant_id, kost1, kost2)) with check (delta.anlage_aenderbar(plan_id, mandant_id, kost1, kost2));
create policy pflegen on delta.plan_darlehen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy pflegen on delta.plan_teilwerte for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy pflegen on delta.plan_anlagen_zugaenge for all using (delta.zugang_aenderbar(anlage_id, mandant_id)) with check (delta.zugang_aenderbar(anlage_id, mandant_id));
-- Wer ein Investitionsbudget sieht, sieht auch dessen Anlage und Zugänge
create or replace function delta.plan_jahr(pid uuid) returns int language sql stable security definer set search_path = delta as $$ select jahr from delta.plaene where id = pid; $$;
create policy budget_lesen on delta.plan_anlagen for select using ((kost1 <> '' or kost2 <> '') and coalesce(delta.budget_sichtbar(delta.obligo_budget(mandant_id, delta.plan_jahr(plan_id), nullif(kost1, ''), nullif(kost2, ''))), false));
alter table delta.teilplan_verlauf enable row level security;
create policy lesen on delta.teilplan_verlauf for select using (delta.teilplan_lesbar(mandant_id));

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_anlagen, delta.plan_anlagen_zugaenge, delta.plan_darlehen, delta.plan_teilwerte to %I', r);
      execute format('grant select on delta.teilplan_verlauf to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
