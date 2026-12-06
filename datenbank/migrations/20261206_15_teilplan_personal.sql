-- Delta · Teilplan Personal (06.12.2026, Variante a wie Investitionen, Finanzierung und Working Capital)
--
-- Geplant wird je Stelle: Köpfe je Monat (Vollzeit, eine Nachkommastelle) × Ø-Gehalt je Kopf, ab dem Tarifmonat erhöht,
-- dazu Weihnachts- und Urlaubsgeld in % des laufenden Brutto. Der Teilplan führt im Ergebnisplan die Konten für Löhne
-- und Gehälter (Brutto je Konto und KOST1) und die Arbeitgeber-Nebenkosten (Brutto je KOST1 × Satz des Mandanten,
-- verteilt auf Sozialversicherung und Berufsgenossenschaft im Verhältnis laut SuSa). Diese Planwerte sind gesperrt
-- (herkunft = 'teilplan'); Abweichungen nur über eine Anpassung mit Grund.
-- Liquidität: Nettolöhne (Brutto − Arbeitnehmeranteil − Lohnsteuer) und Sozialversicherung im Monat, Lohnsteuer im
-- Folgemonat; im Januar die des Dezembers aus der Grundlage des Vorjahres, sonst aus der SuSa bzw. den Planwerten des
-- Vorjahres. Fehlt etwas, nennt die Funktion die Lücke und rechnet den Wert nicht.
-- Sätze je Mandant mit Verlauf (nur fortschreibbar); ein Plan hält die Sätze, mit denen er rechnet. Neue Sätze wirken
-- auf alle Pläne im Entwurf, freigegebene Pläne behalten ihren Stand. Alle Werte centgenau wie in der Anwendung (persWerte).
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Konten, die der Teilplan führt (je Mandant ein Konto je Aufgabe)
-- ---------------------------------------------------------------------
alter table delta.konten drop constraint if exists konten_plan_aus_check;
alter table delta.konten add constraint konten_plan_aus_check
  check (plan_aus in ('abschreibung','abschreibung_immateriell','zinsen','loehne','gehaelter','sozialversicherung','berufsgenossenschaft'));

-- ---------------------------------------------------------------------
-- 2. Sätze je Mandant mit Verlauf
-- ---------------------------------------------------------------------
create table delta.personal_saetze (
  id          bigint generated always as identity primary key,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  art         text not null check (art in ('nebenkosten','sv_arbeitnehmer','lohnsteuer')),
  satz        numeric(5,2) not null check (satz >= 0 and satz < 100),
  grund       text,
  erfasst_von uuid not null default delta.ich(),
  erfasst_am  timestamptz not null default now()
);
create index on delta.personal_saetze (mandant_id, art, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.personal_saetze for each row execute function delta.nur_fortschreiben();
alter table delta.personal_saetze enable row level security;
create policy lesen on delta.personal_saetze for select
  using (delta.recht_eine(mandant_id, delta.f_controlling() || array['daten','planung','personal']) >= 1);
create policy festlegen on delta.personal_saetze for insert
  with check (delta.recht(mandant_id, 'daten') = 2 and erfasst_von = delta.ich());

-- Gültiger Satz: jüngste Festlegung, sonst null (fehlt; es gibt keinen Musterwert)
create or replace function delta.personal_satz(m uuid, a text) returns numeric
language sql stable security definer set search_path = delta as $$
  select s.satz from delta.personal_saetze s where s.mandant_id = m and s.art = a order by s.erfasst_am desc, s.id desc limit 1;
$$;

-- Anteil der Berufsgenossenschaft an den Nebenkosten laut SuSa der letzten zwölf Monate mit Werten (0, wenn keine)
create or replace function delta.personal_bg_anteil(m uuid) returns numeric
language sql stable security definer set search_path = delta as $$
  with w as (select x.monat, k.plan_aus, x.betrag from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
             where x.mandant_id = m and k.plan_aus in ('sozialversicherung','berufsgenossenschaft')),
       bis as (select max(monat) as b from w)
  select coalesce(round(sum(w.betrag) filter (where w.plan_aus = 'berufsgenossenschaft') / nullif(sum(w.betrag), 0), 6), 0)
  from w, bis where w.monat > (bis.b - interval '12 months');
$$;

-- ---------------------------------------------------------------------
-- 3. Teilplan je Plan: Tarif und Sätze, Stellen, Köpfe je Monat
-- ---------------------------------------------------------------------
create table delta.plan_personal (
  plan_id         uuid primary key references delta.plaene(id) on delete cascade,
  mandant_id      uuid not null references delta.mandanten(id) on delete cascade,
  tarif_prozent   numeric(5,1) not null default 0 check (tarif_prozent between -50 and 50),
  tarif_ab        int not null default 4 check (tarif_ab between 1 and 12),        -- Monat 1–12
  nebenkosten     numeric(5,2),
  sv_arbeitnehmer numeric(5,2),
  lohnsteuer      numeric(5,2),
  bg_anteil       numeric(7,6) not null default 0,
  saetze_am       timestamptz not null default now()
);
create table delta.plan_stellen (
  id                     uuid primary key default gen_random_uuid(),
  plan_id                uuid not null references delta.plan_personal(plan_id) on delete cascade,
  mandant_id             uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung            text not null check (bezeichnung <> ''),
  konto                  text not null,
  kost1                  text not null default '',
  gehalt                 numeric(12,2) not null check (gehalt >= 0),          -- Ø-Gehalt je Kopf und Monat, brutto, vor Tariferhöhung
  weihnachtsgeld_prozent numeric(5,1) not null default 0 check (weihnachtsgeld_prozent between 0 and 200),
  weihnachtsgeld_monat   int not null default 11 check (weihnachtsgeld_monat between 1 and 12),
  urlaubsgeld_prozent    numeric(5,1) not null default 0 check (urlaubsgeld_prozent between 0 and 200),
  urlaubsgeld_monat      int not null default 6 check (urlaubsgeld_monat between 1 and 12)
);
create index on delta.plan_stellen (plan_id);
create table delta.plan_stellen_koepfe (
  stelle_id  uuid not null references delta.plan_stellen(id) on delete cascade,
  mandant_id uuid not null references delta.mandanten(id) on delete cascade,
  monat      date not null,
  koepfe     numeric(6,1) not null check (koepfe >= 0 and koepfe < 10000),
  primary key (stelle_id, monat)
);

-- Teilplan einrichten: Sätze des Mandanten übernehmen; ohne Nebenkostensatz oder Konto für die Sozialversicherung kein Teilplan.
-- Bisherige Eingaben auf den geführten Konten entfallen (der Verlauf hält sie fest); danach rechnet der Teilplan.
create or replace function delta.plan_personal_einrichten() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.nebenkosten := coalesce(new.nebenkosten, delta.personal_satz(new.mandant_id, 'nebenkosten'));
  new.sv_arbeitnehmer := coalesce(new.sv_arbeitnehmer, delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'));
  new.lohnsteuer := coalesce(new.lohnsteuer, delta.personal_satz(new.mandant_id, 'lohnsteuer'));
  new.bg_anteil := delta.personal_bg_anteil(new.mandant_id);
  if new.nebenkosten is null then raise exception 'Der Satz der Arbeitgeber-Nebenkosten ist für diesen Mandanten nicht festgelegt. Ohne ihn gibt es keinen Teilplan Personal.'; end if;
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and plan_aus = 'sozialversicherung') then
    raise exception 'Konto für die Sozialversicherung fehlt (Kontozuordnung: plan_aus = sozialversicherung).';
  end if;
  if tg_op = 'INSERT' then
    delete from delta.planwerte w using delta.konten k
     where w.plan_id = new.plan_id and w.herkunft = 'eingabe' and k.mandant_id = w.mandant_id and k.nr = w.konto
       and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft');
  end if;
  return new;
end $$;
create trigger einrichten before insert on delta.plan_personal for each row execute function delta.plan_personal_einrichten();

create or replace function delta.plan_stelle_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and nr = new.konto and plan_aus in ('loehne','gehaelter')) then
    raise exception 'Konto % ist kein Lohn- oder Gehaltskonto des Teilplans Personal (Kontozuordnung: plan_aus = loehne bzw. gehaelter).', new.konto;
  end if;
  new.kost1 := coalesce(new.kost1, '');
  return new;
end $$;
create trigger konto_pruefen before insert or update on delta.plan_stellen for each row execute function delta.plan_stelle_pruefen();

-- Prüfung und Verlauf wie die übrigen Teilpläne (Monat im Planjahr, nach Freigabe nur mit Grund, Verlauf in teilplan_verlauf)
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
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten','plan_stellen_koepfe') then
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
  else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_personal','plan_stellen','plan_stellen_koepfe'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
  end loop;
end $$;

-- Rechte: lesen wie die übrigen Teilpläne; Gehälter einzelner Personen (Stellen mit weniger als drei Köpfen) nur mit Sonderrecht „gehalt“
create or replace function delta.stelle_mehrere(sid uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select coalesce((select max(koepfe) from delta.plan_stellen_koepfe where stelle_id = sid), 0) >= 3;
$$;
create or replace function delta.stelle_aenderbar(sid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_stellen s where s.id = sid and s.mandant_id = m and delta.teilplan_aenderbar(s.plan_id, m));
$$;
create policy lesen on delta.plan_personal for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_personal for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_stellen for select using (delta.teilplan_lesbar(mandant_id) and (delta.sonderrecht(mandant_id, 'gehalt') or delta.stelle_mehrere(id)));
create policy pflegen on delta.plan_stellen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_stellen_koepfe for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_stellen_koepfe for all using (delta.stelle_aenderbar(stelle_id, mandant_id)) with check (delta.stelle_aenderbar(stelle_id, mandant_id));

-- ---------------------------------------------------------------------
-- 4. Berechnung
-- ---------------------------------------------------------------------
-- Planwerte des Teilplans je Monat, Konto und KOST1: Brutto (Löhne, Gehälter), Sozialversicherung, Berufsgenossenschaft.
-- Lesbar mit Leserecht auf die Planung; beim Nachrechnen (Trigger) ohne Prüfung des Benutzers.
create or replace function delta.plan_personal_monate(pid uuid)
returns table (monat date, konto text, kost1 text, art text, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pl.mandant_id, pp.tarif_prozent, pp.tarif_ab, coalesce(pp.nebenkosten, 0) as nebenkosten, pp.bg_anteil
             from delta.plaene pl join delta.plan_personal pp on pp.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1)),
  mo as (select g as m, make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  w as (select s.konto, s.kost1, mo.monat,
               round(round(s.gehalt * case when p.tarif_prozent <> 0 and mo.m >= p.tarif_ab then 1 + p.tarif_prozent / 100 else 1 end, 2) * coalesce(k.koepfe, 0), 2) as lauf,
               case when s.weihnachtsgeld_monat = mo.m then s.weihnachtsgeld_prozent else 0 end + case when s.urlaubsgeld_monat = mo.m then s.urlaubsgeld_prozent else 0 end as sp
        from p join delta.plan_stellen s on s.plan_id = p.id cross join mo
        left join delta.plan_stellen_koepfe k on k.stelle_id = s.id and k.monat = mo.monat),
  b as (select konto, kost1, monat, lauf + round(lauf * sp / 100, 2) as brutto from w),
  nk as (select b.kost1, b.monat, round(sum(b.brutto) * p.nebenkosten / 100, 2) as nk, p.bg_anteil from b, p group by b.kost1, b.monat, p.nebenkosten, p.bg_anteil),
  nk2 as (select kost1, monat, nk, round(nk * bg_anteil, 2) as bg from nk),
  kt as (select (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'sozialversicherung') as sv,
                (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'berufsgenossenschaft') as bg)
  select monat, konto, kost1, 'brutto', sum(brutto) from b group by monat, konto, kost1
  union all select nk2.monat, kt.sv, nk2.kost1, 'sozialversicherung', nk2.nk - case when kt.bg is null then 0 else nk2.bg end from nk2, kt
  union all select nk2.monat, kt.bg, nk2.kost1, 'berufsgenossenschaft', nk2.bg from nk2, kt where kt.bg is not null;
$$;

-- Zahlungen je Monat für die Liquiditätsplanung; Lücken benannt, nicht geschätzt
create or replace function delta.plan_personal_liquiditaet(pid uuid)
returns table (monat date, brutto numeric, sv_arbeitnehmer numeric, lohnsteuer numeric, nettoloehne numeric, nebenkosten numeric,
               lohnsteuer_vormonat numeric, sozialabgaben numeric, luecke text)
language plpgsql stable security definer set search_path = delta as $$
declare p delta.plaene; pp delta.plan_personal; i int; m date; vor uuid; lv numeric; hin text[];
begin
  select * into p from delta.plaene where id = pid;
  select * into pp from delta.plan_personal where plan_id = pid;
  if p.id is null or pp.plan_id is null or (pg_trigger_depth() = 0 and delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1) then return; end if;
  for i in 1..12 loop
    m := make_date(p.jahr, i, 1); monat := m; hin := '{}';
    select coalesce(sum(x.betrag) filter (where x.art = 'brutto'), 0), coalesce(sum(x.betrag) filter (where x.art <> 'brutto'), 0)
      into brutto, nebenkosten from delta.plan_personal_monate(pid) x where x.monat = m;
    if pp.sv_arbeitnehmer is null or pp.lohnsteuer is null then
      hin := hin || 'Abzüge vom Brutto (Sozialversicherung Arbeitnehmer, Lohnsteuer) nicht festgelegt'::text;
      sv_arbeitnehmer := null; lohnsteuer := null; nettoloehne := null; lohnsteuer_vormonat := null; sozialabgaben := null;
    else
      sv_arbeitnehmer := round(brutto * pp.sv_arbeitnehmer / 100, 2); lohnsteuer := round(brutto * pp.lohnsteuer / 100, 2);
      nettoloehne := brutto - sv_arbeitnehmer - lohnsteuer;
      if i = 1 then
        -- Dezember des Vorjahres: Grundlage mit Teilplan Personal, sonst SuSa, sonst Planwerte der Grundlage des Vorjahres
        select pl.id into vor from delta.plaene pl join delta.plan_personal x on x.plan_id = pl.id
         where pl.mandant_id = p.mandant_id and pl.jahr = p.jahr - 1 and pl.grundlage limit 1;
        if vor is not null then
          select l.lohnsteuer into lv from delta.plan_personal_liquiditaet(vor) l where l.monat = make_date(p.jahr - 1, 12, 1);
        else
          select round(sum(x.betrag) * pp.lohnsteuer / 100, 2) into lv from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
           where x.mandant_id = p.mandant_id and x.monat = make_date(p.jahr - 1, 12, 1) and k.plan_aus in ('loehne','gehaelter');
          if lv is null then
            select round(sum(w.wert) * pp.lohnsteuer / 100, 2) into lv from delta.planwerte w join delta.plaene pl on pl.id = w.plan_id
              join delta.konten k on k.mandant_id = w.mandant_id and k.nr = w.konto
             where pl.mandant_id = p.mandant_id and pl.jahr = p.jahr - 1 and pl.grundlage and w.monat = make_date(p.jahr - 1, 12, 1) and k.plan_aus in ('loehne','gehaelter');
          end if;
        end if;
        if lv is null then hin := hin || 'Lohnsteuer Dezember des Vorjahres fehlt (weder Teilplan noch SuSa noch Plan)'::text; end if;
        lohnsteuer_vormonat := lv;
      end if;
      sozialabgaben := case when lohnsteuer_vormonat is null then null else sv_arbeitnehmer + nebenkosten + lohnsteuer_vormonat end;
    end if;
    luecke := nullif(array_to_string(hin, '; '), '');
    return next;
    lohnsteuer_vormonat := lohnsteuer;
  end loop;
end $$;

-- Berechnete Planwerte neu schreiben: Investitionsbudgets, Abschreibung, Zinsen und (mit Teilplan Personal) Personalkosten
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
  perform set_config('delta.teilplan', '', true);
end $$;

-- Planwerte: Konten mit Teilplan gesperrt; die Personalkonten nur in Plänen mit Teilplan Personal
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
         and exists (select 1 from delta.plan_personal x where x.plan_id = r.plan_id))) then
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

-- Neue Sätze wirken auf alle Pläne im Entwurf (freigegebene behalten ihren Stand); Verlauf und Nachrechnen über die Trigger
create or replace function delta.personal_saetze_weitergeben() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  update delta.plan_personal x set
    nebenkosten = coalesce(delta.personal_satz(new.mandant_id, 'nebenkosten'), x.nebenkosten),
    sv_arbeitnehmer = delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'),
    lohnsteuer = delta.personal_satz(new.mandant_id, 'lohnsteuer'),
    bg_anteil = delta.personal_bg_anteil(new.mandant_id), saetze_am = now()
  from delta.plaene p where p.id = x.plan_id and p.status = 'entwurf' and x.mandant_id = new.mandant_id;
  return null;
end $$;
create trigger weitergeben after insert on delta.personal_saetze for each row execute function delta.personal_saetze_weitergeben();

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_personal, delta.plan_stellen, delta.plan_stellen_koepfe to %I', r);
      execute format('grant select, insert on delta.personal_saetze to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
