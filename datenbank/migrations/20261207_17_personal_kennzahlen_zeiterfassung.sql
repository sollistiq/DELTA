-- Delta · Personal: Beschäftigungsarten, Vollzeitäquivalente, Zeiterfassung (07.12.2026)
--
-- Stellen tragen eine Beschäftigungsart (Vollzeit, Teilzeit, Minijob, Auszubildende, Aushilfen und Werkstudenten) und
-- Wochenstunden je Kopf (Pflicht bei Teilzeit, Minijob und Aushilfen). Vollzeitäquivalente (VZÄ, FTE) je Stelle und Monat =
-- Köpfe × Wochenstunden / Vollzeit-Wochenstunden des Mandanten, auf 0,01 gerundet; Vollzeit und Auszubildende ohne eigene
-- Wochenstunden zählen voll. Das Ø-Gehalt bleibt je Kopf; Minijobs rechnen mit dem Nebenkostensatz wie andere Stellen.
-- Die Vollzeit-Wochenstunden und die Sollquoten der Zeiterfassung (Krankenquote, Überstundenquote) legt der Mandant in den
-- Stammdaten fest, nur fortschreibbar mit Verlauf (delta.personal_saetze). Ohne Vollzeit-Wochenstunden keine VZÄ (Lücke benannt).
-- Zeiterfassung: je Monat und Abteilung Mitarbeitende, Sollstunden, Krankheit, Urlaub, Überstunden und Stundensaldo, als Import
-- aus dem Zeiterfassungssystem. Ein Import ersetzt die Monate, die er enthält. Quoten = Stunden / Sollstunden × 100, über mehrere
-- Monate Summe der Zähler / Summe der Nenner. Abteilungen mit weniger als drei Mitarbeitenden: Zeilen nur mit Sonderrecht „gehalt“
-- (Daten einzelner Personen); die Summen je Monat zählen sie mit.

-- ---------------------------------------------------------------------
-- 1. Vorgaben je Mandant: Vollzeit-Wochenstunden und Sollquoten (gleiche Tabelle, nur fortschreiben)
-- ---------------------------------------------------------------------
alter table delta.personal_saetze drop constraint if exists personal_saetze_art_check;
alter table delta.personal_saetze add constraint personal_saetze_art_check
  check (art in ('nebenkosten','sv_arbeitnehmer','lohnsteuer','vollzeit_stunden','soll_krankenquote','soll_ueberstundenquote'));
alter table delta.personal_saetze add constraint personal_saetze_stunden_check check (art <> 'vollzeit_stunden' or (satz > 0 and satz <= 60));

update delta.sonderrechte set name = 'Gehälter und Zeitdaten einzelner Personen sehen' where id = 'gehalt';

-- ---------------------------------------------------------------------
-- 2. Teilplan: Vollzeit-Wochenstunden je Plan (freigegebene Pläne behalten ihren Stand), Art und Wochenstunden je Stelle
-- ---------------------------------------------------------------------
alter table delta.plan_personal add column vollzeit_stunden numeric(5,2) check (vollzeit_stunden > 0 and vollzeit_stunden <= 60);
alter table delta.plan_stellen add column art text not null default 'vollzeit'
  check (art in ('vollzeit','teilzeit','minijob','auszubildende','aushilfen'));
alter table delta.plan_stellen add column wochenstunden numeric(5,2) check (wochenstunden > 0 and wochenstunden <= 60);
alter table delta.plan_stellen add constraint plan_stellen_wochenstunden_art check (
  (art = 'vollzeit' and wochenstunden is null) or art = 'auszubildende' or (art in ('teilzeit','minijob','aushilfen') and wochenstunden is not null));

create or replace function delta.plan_personal_einrichten() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.nebenkosten := coalesce(new.nebenkosten, delta.personal_satz(new.mandant_id, 'nebenkosten'));
  new.sv_arbeitnehmer := coalesce(new.sv_arbeitnehmer, delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'));
  new.lohnsteuer := coalesce(new.lohnsteuer, delta.personal_satz(new.mandant_id, 'lohnsteuer'));
  new.vollzeit_stunden := coalesce(new.vollzeit_stunden, delta.personal_satz(new.mandant_id, 'vollzeit_stunden'));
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

-- Neue Sätze und Vollzeit-Wochenstunden wirken auf alle Pläne im Entwurf; Sollquoten betreffen keinen Plan
create or replace function delta.personal_saetze_weitergeben() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if new.art in ('soll_krankenquote','soll_ueberstundenquote') then return null; end if;
  update delta.plan_personal x set
    nebenkosten = coalesce(delta.personal_satz(new.mandant_id, 'nebenkosten'), x.nebenkosten),
    sv_arbeitnehmer = delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'),
    lohnsteuer = delta.personal_satz(new.mandant_id, 'lohnsteuer'),
    vollzeit_stunden = delta.personal_satz(new.mandant_id, 'vollzeit_stunden'),
    bg_anteil = delta.personal_bg_anteil(new.mandant_id), saetze_am = now()
  from delta.plaene p where p.id = x.plan_id and p.status = 'entwurf' and x.mandant_id = new.mandant_id;
  return null;
end $$;

-- Köpfe und Vollzeitäquivalente je Monat und Beschäftigungsart (lesbar mit Recht Planung oder Personal)
create or replace function delta.plan_personal_kennzahlen(pid uuid)
returns table (monat date, art text, koepfe numeric, vollzeitaequivalente numeric, luecke text)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pp.vollzeit_stunden as vz from delta.plaene pl join delta.plan_personal pp on pp.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','personal']) >= 1)),
  mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  s as (select s.id, s.art, case when s.art = 'vollzeit' or s.wochenstunden is null then p.vz else s.wochenstunden end as std
        from p join delta.plan_stellen s on s.plan_id = p.id),
  w as (select mo.monat, s.art, coalesce(k.koepfe, 0) as koepfe, round(coalesce(k.koepfe, 0) * s.std / p.vz, 2) as vza
        from p cross join mo cross join s left join delta.plan_stellen_koepfe k on k.stelle_id = s.id and k.monat = mo.monat)
  select w.monat, w.art, sum(w.koepfe), sum(w.vza),
         case when (select vz from p) is null then 'Vollzeit-Wochenstunden für diesen Mandanten nicht festgelegt' end
  from w group by w.monat, w.art order by 1, 2;
$$;

-- Personalkosten je VZÄ im Monat (Jahr: Summe der Kosten / Ø-VZÄ, in der Anwendung)
create or replace function delta.plan_personal_kosten_je_vza(pid uuid)
returns table (monat date, personalkosten numeric, vollzeitaequivalente numeric, je_vza numeric)
language sql stable security definer set search_path = delta as $$
  with k as (select x.monat, sum(x.betrag) as pk from delta.plan_personal_monate(pid) x group by x.monat),
       v as (select x.monat, sum(x.vollzeitaequivalente) as vza from delta.plan_personal_kennzahlen(pid) x group by x.monat)
  select k.monat, k.pk, v.vza, case when v.vza > 0 then round(k.pk / v.vza, 2) end from k join v on v.monat = k.monat order by 1;
$$;

-- ---------------------------------------------------------------------
-- 3. Zeiterfassung je Monat und Abteilung (Import ersetzt die enthaltenen Monate)
-- ---------------------------------------------------------------------
alter table delta.datenstaende drop constraint if exists datenstaende_art_check;
alter table delta.datenstaende add constraint datenstaende_art_check
  check (art in ('susa','buchungen','bank','op','betrieb','plan','budget','obligo','zeiterfassung'));

create table delta.zeiterfassung (
  id             bigint generated always as identity primary key,
  mandant_id     uuid not null references delta.mandanten(id) on delete cascade,
  datenstand_id  uuid not null references delta.datenstaende(id),
  monat          date not null,
  abteilung      text not null check (btrim(abteilung) <> ''),
  mitarbeitende  numeric(7,1) not null check (mitarbeitende >= 0),
  sollstunden    numeric(12,2) not null check (sollstunden >= 0),
  krankheit      numeric(12,2) check (krankheit >= 0),          -- null: Spalte nicht geliefert
  urlaub         numeric(12,2) check (urlaub >= 0),
  ueberstunden   numeric(12,2) check (ueberstunden >= 0),
  stundensaldo   numeric(12,2),                                -- Stand am Monatsende, Minusstunden negativ
  zeile          int                                           -- Zeile der importierten Datei
);
create unique index zeiterfassung_abteilung on delta.zeiterfassung (mandant_id, monat, lower(abteilung));

create or replace function delta.zeiterfassung_pruefen() returns trigger
language plpgsql set search_path = delta as $$
begin
  new.abteilung := btrim(new.abteilung);
  if new.monat <> date_trunc('month', new.monat)::date then raise exception 'Monat bitte als ersten Tag des Monats angeben'; end if;
  if new.monat >= date_trunc('month', current_date)::date then
    raise exception 'Monat % liegt nicht vor dem laufenden Monat (Zeiterfassung bis zum Vormonat)', to_char(new.monat, 'MM.YYYY');
  end if;
  return new;
end $$;
create trigger pruefen before insert or update on delta.zeiterfassung for each row execute function delta.zeiterfassung_pruefen();

-- Einzelne Abteilung: mindestens drei Mitarbeitende oder Sonderrecht „gehalt“
create or replace function delta.zeiterfassung_lesbar(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht(m, 'personal') >= 1;
$$;
alter table delta.zeiterfassung enable row level security;
create policy lesen on delta.zeiterfassung for select
  using (delta.zeiterfassung_lesbar(mandant_id) and (mitarbeitende >= 3 or delta.sonderrecht(mandant_id, 'gehalt')));
-- Schreiben nur über delta.zeiterfassung_importieren (keine Richtlinie für insert, update, delete)

-- Import: zeilen = JSON-Array mit monat, abteilung, mitarbeitende, sollstunden, krankheit, urlaub, ueberstunden, stundensaldo, zeile.
-- Ersetzt alle Abteilungen der enthaltenen Monate in einer Transaktion; Recht „Personal“ bearbeiten.
create or replace function delta.zeiterfassung_importieren(p_mandant uuid, p_datei text, p_zeilen jsonb)
returns int language plpgsql security definer set search_path = delta as $$
declare ds uuid; mon date[]; n int; d text;
begin
  if delta.recht(p_mandant, 'personal') < 2 then raise exception 'Keine Berechtigung für den Import der Zeiterfassung (Recht „Personal“ bearbeiten)'; end if;
  if jsonb_typeof(p_zeilen) <> 'array' or jsonb_array_length(p_zeilen) = 0 then raise exception 'Die Datei enthält keine Zeile mit Daten.'; end if;
  select string_agg(x.abteilung || ' (' || to_char(x.monat, 'MM.YYYY') || ')', ', ') into d from (
    select date_trunc('month', (z ->> 'monat')::date)::date as monat, min(btrim(z ->> 'abteilung')) as abteilung
    from jsonb_array_elements(p_zeilen) z group by 1, lower(btrim(z ->> 'abteilung')) having count(*) > 1) x;
  if d is not null then raise exception 'Abteilung doppelt im selben Monat: %', d; end if;
  select array_agg(distinct (z ->> 'monat')::date order by (z ->> 'monat')::date) into mon from jsonb_array_elements(p_zeilen) z;
  insert into delta.datenstaende (mandant_id, art, bis_monat, quelle) values (p_mandant, 'zeiterfassung', mon[array_length(mon, 1)], p_datei) returning id into ds;
  delete from delta.zeiterfassung where mandant_id = p_mandant and monat = any (mon);
  insert into delta.zeiterfassung (mandant_id, datenstand_id, monat, abteilung, mitarbeitende, sollstunden, krankheit, urlaub, ueberstunden, stundensaldo, zeile)
  select p_mandant, ds, x.monat, x.abteilung, x.mitarbeitende, x.sollstunden, x.krankheit, x.urlaub, x.ueberstunden, x.stundensaldo, x.zeile
  from jsonb_to_recordset(p_zeilen) as x(monat date, abteilung text, mitarbeitende numeric, sollstunden numeric, krankheit numeric,
       urlaub numeric, ueberstunden numeric, stundensaldo numeric, zeile int);
  get diagnostics n = row_count;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'zeiterfassung', 'IMPORT', ds::text, p_datei || ': ' || n || ' Zeilen, ' || array_length(mon, 1) || ' Monat(e) ersetzt');
  return n;
end $$;

-- Summen je Monat über alle Abteilungen (kleine zählen mit) und Quoten; Sollquote = jüngste Festlegung.
-- Ein Feld ist null, wenn eine Abteilung es nicht geliefert hat (Lücke, nicht geschätzt).
create or replace function delta.zeiterfassung_monate(p_mandant uuid)
returns table (monat date, abteilungen int, verdeckt int, mitarbeitende numeric, sollstunden numeric, krankheit numeric, urlaub numeric,
               ueberstunden numeric, stundensaldo numeric, krankenquote numeric, urlaubsquote numeric, ueberstundenquote numeric,
               soll_krankenquote numeric, soll_ueberstundenquote numeric)
language sql stable security definer set search_path = delta as $$
  select z.monat, count(*)::int,
         (count(*) filter (where z.mitarbeitende < 3 and not delta.sonderrecht(p_mandant, 'gehalt')))::int,
         sum(z.mitarbeitende), sum(z.sollstunden),
         case when bool_and(z.krankheit is not null) then sum(z.krankheit) end,
         case when bool_and(z.urlaub is not null) then sum(z.urlaub) end,
         case when bool_and(z.ueberstunden is not null) then sum(z.ueberstunden) end,
         case when bool_and(z.stundensaldo is not null) then sum(z.stundensaldo) end,
         case when bool_and(z.krankheit is not null) and sum(z.sollstunden) > 0 then round(sum(z.krankheit) / sum(z.sollstunden) * 100, 2) end,
         case when bool_and(z.urlaub is not null) and sum(z.sollstunden) > 0 then round(sum(z.urlaub) / sum(z.sollstunden) * 100, 2) end,
         case when bool_and(z.ueberstunden is not null) and sum(z.sollstunden) > 0 then round(sum(z.ueberstunden) / sum(z.sollstunden) * 100, 2) end,
         delta.personal_satz(p_mandant, 'soll_krankenquote'), delta.personal_satz(p_mandant, 'soll_ueberstundenquote')
  from delta.zeiterfassung z
  where z.mandant_id = p_mandant and delta.zeiterfassung_lesbar(p_mandant)
  group by z.monat order by z.monat;
$$;

-- Quote über einen Zeitraum: Summe der Zähler / Summe der Nenner (nur Monate mit Daten; fehlende Monate werden gezählt)
create or replace function delta.zeiterfassung_spanne(p_mandant uuid, p_von date, p_bis date)
returns table (monate int, fehlende_monate int, sollstunden numeric, krankheit numeric, ueberstunden numeric, krankenquote numeric, ueberstundenquote numeric)
language sql stable security definer set search_path = delta as $$
  with m as (select * from delta.zeiterfassung_monate(p_mandant) x where x.monat between p_von and p_bis)
  select count(*)::int,
         ((extract(year from age(p_bis, p_von)) * 12 + extract(month from age(p_bis, p_von)))::int + 1 - count(*)::int),
         sum(m.sollstunden),
         case when bool_and(m.krankheit is not null) then sum(m.krankheit) end,
         case when bool_and(m.ueberstunden is not null) then sum(m.ueberstunden) end,
         case when bool_and(m.krankheit is not null) and sum(m.sollstunden) > 0 then round(sum(m.krankheit) / sum(m.sollstunden) * 100, 2) end,
         case when bool_and(m.ueberstunden is not null) and sum(m.sollstunden) > 0 then round(sum(m.ueberstunden) / sum(m.sollstunden) * 100, 2) end
  from m;
$$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.zeiterfassung to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
