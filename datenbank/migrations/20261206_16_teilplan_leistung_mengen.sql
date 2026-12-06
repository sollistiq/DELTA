-- Delta · Teilplan Leistung und Mengen, Betriebsdaten im Plan, Formeln der Branchenkennzahlen je Mandant (06.12.2026, Variante a)
--
-- Leistungen: Menge je Monat × Preis je Einheit = Umsatz, aufgeteilt auf Erlöskonten (Anteile je Leistung, zusammen 100 %,
-- centgenau mit Rest auf das letzte Konto). Material je Leistung und Konto: Betrag je Einheit (× Materialpreisänderung) oder
-- % vom Umsatz. Verkaufs- und Materialpreisänderung in % ab einem Monat gelten für den ganzen Plan.
-- Der Teilplan führt je Erlös- und Materialkonto die Summe: Planwert „ohne KOST“ (herkunft = 'teilplan') = Summe laut Teilplan
-- − Eingaben mit KOST1/KOST2 (Budgets). KOST-Eingaben bleiben änderbar, „ohne KOST“ folgt. Abweichungen nur über eine Anpassung
-- mit Grund. Liquidität und Bilanz folgen über das Working Capital.
-- Betriebsdaten im Plan: Planwerte der Datenreihen je Objekt (Dimensionswert) und Monat, dazu die Faktoren abgeleiteter Reihen
-- als Nachweis. Die Definitionen der Datenreihen (Quelle, Anteile) sind Daten der Branchenpakete in der Anwendung; die Anwendung
-- schreibt die Planwerte. Eine Leistung kann ihre Menge aus einer Datenreihe nehmen. Die Planwerte der Grundlage sind das Soll
-- der Branchenkennzahlen.
-- Formeln je Mandant: Formeln des Pakets anpassen oder eigene Kennzahlen anlegen, nur fortschreibbar mit Grund. Nur Zeichen des
-- Formel-Parsers (Namen, Zahlen, + − * / ( ) ;), höchstens 400 Zeichen; ändern dürfen Administrator und Berater.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Teilplan je Plan: Preisänderungen
-- ---------------------------------------------------------------------
create table delta.plan_leistung (
  plan_id     uuid primary key references delta.plaene(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  vk_prozent  numeric(5,1) not null default 0 check (vk_prozent between -50 and 100),
  vk_ab       int not null default 1 check (vk_ab between 1 and 12),          -- Monat 1–12
  mat_prozent numeric(5,1) not null default 0 check (mat_prozent between -50 and 100),
  mat_ab      int not null default 1 check (mat_ab between 1 and 12)
);
create table delta.plan_leistungen (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung text not null check (bezeichnung <> ''),
  einheit     text not null default 'Stk',
  preis       numeric(14,4) not null check (preis >= 0),                     -- je Einheit, netto, vor Preisänderung
  reihe       text,                                                           -- Menge aus dieser Datenreihe im Plan, sonst Eingabe je Monat
  objekt      text not null default '',                                       -- Dimensionswert der Datenreihe; '' = Summe
  pos         int not null default 0
);
create index on delta.plan_leistungen (plan_id);
create table delta.plan_leistung_mengen (
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  monat       date not null,
  menge       numeric(16,4) not null check (menge >= 0),
  primary key (leistung_id, monat)
);
create table delta.plan_leistung_erloese (
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  anteil      numeric(7,4) not null check (anteil > 0 and anteil <= 100),
  pos         int not null default 0,                                         -- Reihenfolge; der Rundungsrest geht auf die letzte
  primary key (leistung_id, konto)
);
create table delta.plan_leistung_material (
  id          uuid primary key default gen_random_uuid(),
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  art         text not null check (art in ('einheit','quote')),              -- Betrag je Einheit oder % vom Umsatz
  wert        numeric(14,4) not null check (wert >= 0 and (art = 'einheit' or wert <= 1000))
);
create index on delta.plan_leistung_material (leistung_id);
-- Betriebsdaten im Plan
create table delta.plan_reihen (
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  reihe       text not null check (reihe ~ '^[a-z][a-z0-9_]*$'),
  objekt      text not null default '',
  monat       date not null,
  wert        numeric(16,4) not null,
  primary key (plan_id, reihe, objekt, monat)
);
create table delta.plan_reihen_faktor (
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  reihe       text not null check (reihe ~ '^[a-z][a-z0-9_]*$'),
  objekt      text not null default '',
  faktor      numeric(12,6) not null,
  primary key (plan_id, reihe, objekt)
);

-- Konten prüfen: Erlöse nur auf Umsatzkonten, Material nur auf Materialkonten des Mandanten
create or replace function delta.leistung_konto_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare soll text := case when tg_table_name = 'plan_leistung_erloese' then 'umsatz' else 'material' end;
begin
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and nr = new.konto and bwa_position = soll) then
    raise exception 'Konto % ist kein %konto des Mandanten (Kontozuordnung: bwa_position = %).', new.konto, case when soll = 'umsatz' then 'Erlös' else 'Material' end, soll;
  end if;
  return new;
end $$;
create trigger konto_pruefen before insert or update on delta.plan_leistung_erloese for each row execute function delta.leistung_konto_pruefen();
create trigger konto_pruefen before insert or update on delta.plan_leistung_material for each row execute function delta.leistung_konto_pruefen();
-- Anteile der Erlöskonten je Leistung: zusammen 100 % (geprüft am Ende der Transaktion)
create or replace function delta.leistung_anteile_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare lid uuid; s numeric;
begin
  if tg_table_name = 'plan_leistungen' then lid := coalesce(new.id, old.id); else lid := coalesce(new.leistung_id, old.leistung_id); end if;
  if not exists (select 1 from delta.plan_leistungen where id = lid) then return null; end if;
  select coalesce(sum(anteil), 0) into s from delta.plan_leistung_erloese where leistung_id = lid;
  if s <> 100 then raise exception 'Die Anteile der Erlöskonten einer Leistung müssen zusammen 100 %% ergeben (jetzt % %%).', s; end if;
  return null;
end $$;
create constraint trigger anteile_pruefen after insert or update or delete on delta.plan_leistung_erloese deferrable initially deferred for each row execute function delta.leistung_anteile_pruefen();
create constraint trigger anteile_pruefen after insert on delta.plan_leistungen deferrable initially deferred for each row execute function delta.leistung_anteile_pruefen();

-- ---------------------------------------------------------------------
-- 2. Prüfung, Verlauf und Nachrechnen wie die übrigen Teilpläne
-- ---------------------------------------------------------------------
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
  elsif tg_table_name = 'plan_laufzeiten' then
    pid := r.plan_id; schl := r.art || ':' || r.monat;
  elsif tg_table_name = 'plan_personal' then
    pid := r.plan_id; schl := 'personal';
  elsif tg_table_name = 'plan_stellen_koepfe' then
    select plan_id into pid from delta.plan_stellen where id = r.stelle_id; schl := r.stelle_id || ':' || r.monat;
  elsif tg_table_name = 'plan_leistung' then
    pid := r.plan_id; schl := 'leistung';
  elsif tg_table_name = 'plan_leistung_mengen' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':' || r.monat;
  elsif tg_table_name = 'plan_leistung_erloese' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':erloes:' || r.konto;
  elsif tg_table_name = 'plan_leistung_material' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':material:' || r.id;
  elsif tg_table_name = 'plan_reihen' then
    pid := r.plan_id; schl := r.reihe || ':' || r.objekt || ':' || r.monat;
  elsif tg_table_name = 'plan_reihen_faktor' then
    pid := r.plan_id; schl := r.reihe || ':' || r.objekt;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten','plan_stellen_koepfe','plan_leistung_mengen','plan_reihen') then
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
  if tg_table_name = 'plan_anlagen_zugaenge' then select plan_id into pid from delta.plan_anlagen where id = r.anlage_id;
  elsif tg_table_name = 'plan_stellen_koepfe' then select plan_id into pid from delta.plan_stellen where id = r.stelle_id;
  elsif tg_table_name in ('plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material') then select plan_id into pid from delta.plan_leistungen where id = r.leistung_id;
  else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_leistung','plan_leistungen','plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material','plan_reihen','plan_reihen_faktor'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
  end loop;
end $$;

-- Rechte: lesen und pflegen wie die übrigen Teilpläne; die Betriebsdaten der Grundlage (Soll der Branchenkennzahlen)
-- lesen auch Rollen mit Recht „Betriebskennzahlen“ oder „Kennzahlen“
create or replace function delta.leistung_aenderbar(lid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_leistungen l where l.id = lid and l.mandant_id = m and delta.teilplan_aenderbar(l.plan_id, m));
$$;
create or replace function delta.soll_lesbar(pid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.teilplan_lesbar(m) or (delta.recht_eine(m, array['betrieb','kennzahlen']) >= 1
    and exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.grundlage));
$$;
create policy lesen on delta.plan_leistung for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_leistung for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_leistungen for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_leistungen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
do $$ declare t text; begin
  foreach t in array array['plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material'] loop
    execute format('create policy lesen on delta.%I for select using (delta.teilplan_lesbar(mandant_id))', t);
    execute format('create policy pflegen on delta.%I for all using (delta.leistung_aenderbar(leistung_id, mandant_id)) with check (delta.leistung_aenderbar(leistung_id, mandant_id))', t);
  end loop;
  foreach t in array array['plan_reihen','plan_reihen_faktor'] loop
    execute format('create policy lesen on delta.%I for select using (delta.soll_lesbar(plan_id, mandant_id))', t);
    execute format('create policy pflegen on delta.%I for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Umsatz je Erlöskonto und Material je Materialkonto, je Leistung und Monat, centgenau wie in der Anwendung (leistWerte).
-- Lesbar mit Leserecht auf die Planung; beim Nachrechnen (Trigger) ohne Prüfung des Benutzers.
create or replace function delta.plan_leistung_monate(pid uuid)
returns table (monat date, leistung_id uuid, konto text, art text, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pl.mandant_id, x.vk_prozent, x.vk_ab, x.mat_prozent, x.mat_ab
             from delta.plaene pl join delta.plan_leistung x on x.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1)),
  mo as (select g as m, make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  l as (select l.id, mo.m, mo.monat,
               case when l.reihe is null then coalesce((select q.menge from delta.plan_leistung_mengen q where q.leistung_id = l.id and q.monat = mo.monat), 0)
                    else coalesce((select sum(r.wert) from delta.plan_reihen r where r.plan_id = l.plan_id and r.reihe = l.reihe and (l.objekt = '' or r.objekt = l.objekt) and r.monat = mo.monat), 0) end as menge,
               round(l.preis * case when p.vk_prozent <> 0 and mo.m >= p.vk_ab then 1 + p.vk_prozent / 100 else 1 end, 4) as preis,
               case when p.mat_prozent <> 0 and mo.m >= p.mat_ab then 1 + p.mat_prozent / 100 else 1 end as mat_f
        from p join delta.plan_leistungen l on l.plan_id = p.id cross join mo),
  u as (select id, monat, menge, mat_f, round(menge * preis, 2) as umsatz from l),
  e as (select u.id, u.monat, x.konto, u.umsatz, round(u.umsatz * x.anteil / sum(x.anteil) over (partition by u.id, u.monat), 2) as teil,
               row_number() over (partition by u.id, u.monat order by x.pos desc, x.konto desc) as rn
        from u join delta.plan_leistung_erloese x on x.leistung_id = u.id),
  e2 as (select id, monat, konto, case when rn = 1 then umsatz - (sum(teil) over (partition by id, monat) - teil) else teil end as betrag from e)
  select monat, id, konto, 'erloes', betrag from e2
  union all
  select u.monat, u.id, x.konto, 'material', case when x.art = 'quote' then round(u.umsatz * x.wert / 100, 2) else round(u.menge * round(x.wert * u.mat_f, 4), 2) end
  from u join delta.plan_leistung_material x on x.leistung_id = u.id;
$$;
-- Konten, die der Teilplan eines Plans führt
create or replace function delta.leistung_konto(pid uuid, kt text) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_leistungen l left join delta.plan_leistung_erloese e on e.leistung_id = l.id left join delta.plan_leistung_material m on m.leistung_id = l.id
                 where l.plan_id = pid and (e.konto = kt or m.konto = kt));
$$;

-- Berechnete Planwerte neu schreiben: Investitionsbudgets, Abschreibung, Zinsen, Personalkosten und (mit Teilplan Leistung und
-- Mengen) Erlöse und Material „ohne KOST“ = Summe laut Teilplan − KOST-Eingaben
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
  if exists (select 1 from delta.plan_personal where plan_id = pid) then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce(k.bwa_position, 'personal'), x.konto, x.kost1, '', x.monat, sum(x.betrag), 'teilplan'
    from delta.plan_personal_monate(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto
    where x.konto is not null
    group by k.bwa_position, x.konto, x.kost1, x.monat;
  end if;
  if exists (select 1 from delta.plan_leistung where plan_id = pid) then
    -- bisherige Eingaben „ohne KOST“ auf den geführten Konten entfallen (der Verlauf hält sie fest)
    delete from delta.planwerte w where w.plan_id = pid and w.herkunft = 'eingabe' and w.kost1 = '' and w.kost2 = '' and delta.leistung_konto(pid, w.konto);
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce(k.bwa_position, case when x.art = 'erloes' then 'umsatz' else 'material' end), x.konto, '', '', x.monat,
           sum(x.betrag) - coalesce((select sum(w.wert) from delta.planwerte w where w.plan_id = pid and w.konto = x.konto and w.monat = x.monat
                                       and w.herkunft = 'eingabe' and (w.kost1 <> '' or w.kost2 <> '')), 0), 'teilplan'
    from delta.plan_leistung_monate(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto
    group by k.bwa_position, x.art, x.konto, x.monat;
  end if;
  perform set_config('delta.teilplan', '', true);
end $$;

-- Planwerte: Konten mit Teilplan gesperrt; Personalkonten nur in Plänen mit Teilplan Personal; auf den Konten des Teilplans
-- Leistung und Mengen nur „ohne KOST“ gesperrt, KOST-Eingaben (Budgets) bleiben änderbar und „ohne KOST“ folgt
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
     or exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('abschreibung','abschreibung_immateriell','zinsen'))
     or (exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft'))
         and exists (select 1 from delta.plan_personal x where x.plan_id = r.plan_id))
     or (r.kost1 = '' and r.kost2 = '' and coalesce(current_setting('delta.teilplan', true), '') <> 'an' and delta.leistung_konto(r.plan_id, r.konto))) then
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

-- KOST-Eingaben auf Konten des Teilplans: „ohne KOST“ nachrechnen
create or replace function delta.leistung_kost_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.herkunft = 'eingabe' and (r.kost1 <> '' or r.kost2 <> '') and exists (select 1 from delta.plan_leistung where plan_id = r.plan_id) and delta.leistung_konto(r.plan_id, r.konto) then
    perform delta.teilplan_uebernehmen(r.plan_id);
  end if;
  return null;
end $$;
create trigger leistung_kost after insert or update or delete on delta.planwerte for each row execute function delta.leistung_kost_nachrechnen();

-- ---------------------------------------------------------------------
-- 4. Formeln der Branchenkennzahlen je Mandant (nur fortschreibbar)
-- ---------------------------------------------------------------------
create table delta.kennzahl_formeln (
  id               bigint generated always as identity primary key,
  mandant_id       uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl         text not null check (kennzahl ~ '^[a-z][a-z0-9_]*$'),
  aktion           text not null check (aktion in ('angelegt','geaendert','paket','entfernt')),   -- paket: zurück zur Formel des Pakets
  bezeichnung      text,
  formel           text,
  worte            text,
  einheit          text,
  nachkommastellen int check (nachkommastellen between 0 and 2),
  richtung         int check (richtung in (-1, 1)),
  ziel_von         numeric,
  ziel_bis         numeric,
  beschreibung     text,
  grund            text not null check (grund <> ''),
  erfasst_von      uuid not null default delta.ich(),
  erfasst_am       timestamptz not null default now(),
  check (aktion in ('paket','entfernt') or (coalesce(bezeichnung, '') <> '' and formel ~ '^[A-Za-z0-9_ .+*/();-]+$' and length(formel) <= 400
                                            and nachkommastellen is not null and richtung is not null and ziel_von <= ziel_bis))
);
create index on delta.kennzahl_formeln (mandant_id, kennzahl, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.kennzahl_formeln for each row execute function delta.nur_fortschreiben();
alter table delta.kennzahl_formeln enable row level security;
create policy lesen on delta.kennzahl_formeln for select
  using (delta.recht_eine(mandant_id, array['kennzahlen','betrieb','cockpit','planung']) >= 1);
create policy festlegen on delta.kennzahl_formeln for insert
  with check (delta.rolle_im_mandant(mandant_id) in ('admin','berater') and erfasst_von = delta.ich());
-- gültige Formel je Kennzahl: jüngster Eintrag; aktion paket bzw. entfernt heißt „Formel des Pakets“ bzw. „keine eigene Kennzahl“
create or replace view delta.kennzahl_formeln_gueltig with (security_invoker = true) as
  select distinct on (mandant_id, kennzahl) * from delta.kennzahl_formeln order by mandant_id, kennzahl, erfasst_am desc, id desc;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_leistung, delta.plan_leistungen, delta.plan_leistung_mengen, delta.plan_leistung_erloese, delta.plan_leistung_material, delta.plan_reihen, delta.plan_reihen_faktor to %I', r);
      execute format('grant select, insert on delta.kennzahl_formeln to %I', r);
      execute format('grant select on delta.kennzahl_formeln_gueltig to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
