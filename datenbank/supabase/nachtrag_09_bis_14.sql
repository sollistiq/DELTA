-- =====================================================================
-- Delta · Nachtrag der Migrationen 09 bis 14 für eine bestehende Datenbank
-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run
-- Läuft in einer Transaktion: Bricht eine Anweisung ab, bleibt die Datenbank unverändert.
-- Am Ende zeigt die Prüfabfrage den Stand aller Migrationen (alle Zeilen „eingespielt“).
-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier. Nur einmal ausführen.
-- =====================================================================

begin;

-- >>> 20261205_09_ust_liquiditaet_rueckstaende.sql
-- Delta · Umsatzsteuer je Konto, Mindestliquidität je Mandant, Rückstände mit Verzugsdauer (05.12.2026)
--
-- 1. Forderungs- und Kreditorenlaufzeit rechnen Umsatz und Material je Konto mit dessen Umsatzsteuersatz auf brutto,
--    kein Mischsatz. Satz: Festlegung beim Mandanten (nur fortschreibbar), sonst Automatikkonto des Kontenrahmens, sonst unbekannt.
-- 2. Mindestliquidität ist die gelbe Schwelle der freien Liquidität in 13 Wochen und wird je Mandant festgelegt.
--    Ohne Festlegung ist Gelb nicht bewertbar ('na'), Rot gilt bei null oder darunter.
-- 3. Rückstände bei Finanzamt, Sozialversicherung und Löhnen: Verzug in Tagen statt Anzahl, gleitend sechs Monate
--    und alle noch offenen Rückstände. Wie die Anwendung (Frühwarnung).
-- 4. Schwellen je Mandant bekommen einen Verlauf (alt → neu, wer, wann).

-- ---------------------------------------------------------------------
-- 1. Umsatzsteuersatz je Konto
-- ---------------------------------------------------------------------
create table delta.konten_steuersatz (
  id          bigint generated always as identity primary key,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  satz        numeric(5,2) not null check (satz >= 0 and satz < 100),
  grund       text,
  erfasst_von uuid not null default delta.ich(),
  erfasst_am  timestamptz not null default now()
);
create index on delta.konten_steuersatz (mandant_id, konto, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.konten_steuersatz
  for each row execute function delta.nur_fortschreiben();

-- Fester Satz der DATEV-Automatikkonten (SKR04 und SKR03); bei innergemeinschaftlichem Erwerb rechnet der Lieferant ohne Umsatzsteuer ab
create or replace function delta.steuersatz_kontenrahmen(konto text) returns numeric
language sql immutable as $$
  select case
    when konto in ('4400','8400','4720','8720','5400','3400') then 19
    when konto in ('4300','8300','4710','8710','5300','3300') then 7
    when konto in ('4120','8120','4125','8125','4337','8337','5425','3425') then 0
  end;
$$;

-- Gültiger Satz: jüngste Festlegung beim Mandanten, sonst Kontenrahmen, sonst null (fehlt; die Laufzeit wird dann nicht gerechnet)
create or replace function delta.steuersatz(m uuid, k text) returns numeric
language sql stable set search_path = delta as $$
  select coalesce(
    (select s.satz from delta.konten_steuersatz s where s.mandant_id = m and s.konto = k order by s.erfasst_am desc, s.id desc limit 1),
    delta.steuersatz_kontenrahmen(k));
$$;

alter table delta.konten_steuersatz enable row level security;
create policy lesen on delta.konten_steuersatz for select
  using (delta.recht_eine(mandant_id, delta.f_controlling() || array['daten','risiko']) >= 1);
create policy festlegen on delta.konten_steuersatz for insert
  with check (delta.recht(mandant_id, 'daten') = 2 and erfasst_von = delta.ich());

-- ---------------------------------------------------------------------
-- 2. Mindestliquidität: Kennzahl liq13, Gelb ohne Orientierungswert
-- ---------------------------------------------------------------------
alter table delta.risiko_kennzahlen alter column gelb drop not null;
insert into delta.risiko_kennzahlen values
  ('liq13', 'Freie Liquidität in 13 Wochen',         'Währung',     null,  0, 'tief'),
  ('rueck', 'Rückstände Finanzamt, SV, Löhne',       'Tage Verzug',    1, 14, 'hoch')
on conflict (id) do update set name = excluded.name, einheit = excluded.einheit, gelb = excluded.gelb, rot = excluded.rot, richtung = excluded.richtung;

-- Ampel: fehlt die gelbe Schwelle (Mindestliquidität nicht festgelegt), gibt es nur Rot oder 'na'
create or replace function delta.risiko_ampel(m uuid, k text, wert numeric) returns text
language sql stable security definer set search_path = delta as $$
  select case when wert is null then 'na'
    when r.richtung = 'hoch' then case when wert >= s.rot then 'rot' when s.gelb is null then 'na' when wert >= s.gelb then 'gelb' else 'gruen' end
    else case when wert <= s.rot then 'rot' when s.gelb is null then 'na' when wert <= s.gelb then 'gelb' else 'gruen' end end
  from delta.risiko_kennzahlen r cross join lateral delta.risiko_schwelle(m, k) s where r.id = k;
$$;

-- ---------------------------------------------------------------------
-- 4. Verlauf der Schwellen je Mandant (vor Schritt 3, damit auch das Aufräumen dort im Verlauf steht)
-- ---------------------------------------------------------------------
create table delta.risiko_schwellen_verlauf (
  id           bigint generated always as identity primary key,
  mandant_id   uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl     text not null,
  gelb_alt     numeric, rot_alt numeric,
  gelb_neu     numeric, rot_neu numeric,
  geaendert_von uuid default delta.ich(),
  geaendert_am  timestamptz not null default now()
);
create trigger nur_fortschreiben before update or delete on delta.risiko_schwellen_verlauf
  for each row execute function delta.nur_fortschreiben();
create or replace function delta.schwelle_verlauf() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from delta.mandanten where id = old.mandant_id) then
      insert into delta.risiko_schwellen_verlauf (mandant_id, kennzahl, gelb_alt, rot_alt) values (old.mandant_id, old.kennzahl, old.gelb, old.rot);
    end if;
    return old;
  end if;
  insert into delta.risiko_schwellen_verlauf (mandant_id, kennzahl, gelb_alt, rot_alt, gelb_neu, rot_neu)
  values (new.mandant_id, new.kennzahl, case when tg_op = 'UPDATE' then old.gelb end, case when tg_op = 'UPDATE' then old.rot end, new.gelb, new.rot);
  return new;
end $$;
create trigger verlauf after insert or update or delete on delta.risiko_schwellen for each row execute function delta.schwelle_verlauf();
alter table delta.risiko_schwellen_verlauf enable row level security;
create policy lesen on delta.risiko_schwellen_verlauf for select using (delta.recht(mandant_id, 'risiko') >= 1);

-- ---------------------------------------------------------------------
-- 3. Rückstände mit Verzugsdauer
-- ---------------------------------------------------------------------
alter table delta.zahlungsauffaelligkeiten
  add column faellig_am date,
  add column bezahlt_am date,                                  -- null: noch offen
  add constraint bezahlt_nach_faelligkeit check (bezahlt_am is null or faellig_am is null or bezahlt_am >= faellig_am);

-- Schwellen für Rückstände galten bisher als Anzahl; die Anwendung bot sie nicht zum Ändern an. Alte Werte passen nicht zu Tagen.
delete from delta.risiko_schwellen where kennzahl = 'rueck';

-- Verzug in Tagen: Zahltag − Fälligkeit; noch offen oder erst nach dem Stichtag bezahlt: Stichtag − Fälligkeit
create or replace function delta.verzugstage(faellig date, bezahlt date, bis date) returns int
language sql immutable as $$
  select case when faellig is null or faellig > bis then null
              else least(coalesce(bezahlt, bis), bis) - faellig end;
$$;

-- Gelb ab der gelben Schwelle (Tage Verzug; Fälle ohne Fälligkeit zählen immer), rot ab der roten Schwelle (auch noch offen),
-- bei zwei und mehr Fällen in sechs Monaten oder bei Ratenantrag, Teilzahlung, Vollstreckung.
-- Betrachtet: Auffälligkeiten der letzten sechs Monate und alle bis zum Stichtag noch offenen Rückstände, gleich wie alt.
create or replace function delta.rueckstand_ampel(m uuid, bis date) returns text
language sql stable set search_path = delta as $$
  with s as (select * from delta.risiko_schwelle(m, 'rueck')),
  a as (select z.art, delta.verzugstage(z.faellig_am, z.bezahlt_am, bis) as tage
        from delta.zahlungsauffaelligkeiten z
        where z.mandant_id = m and z.glaeubiger in ('fa','sv','lohn') and z.datum <= bis
          and (z.datum > bis - interval '6 months'
               or (z.faellig_am <= bis and (z.bezahlt_am is null or z.bezahlt_am > bis)))),
  zaehlt as (select a.* from a, s where a.tage is null or a.tage >= s.gelb)
  select case
    when exists (select 1 from a where art in ('rate','teilzahlung','vollstreckung'))
      or exists (select 1 from a, s where a.tage >= s.rot)
      or (select count(*) from zaehlt) >= 2 then 'rot'
    when exists (select 1 from zaehlt) then 'gelb'
    else 'gruen' end;
$$;

-- Längster Verzug (für Anzeige und Kennzahlenstand)
create or replace function delta.rueckstand_verzug(m uuid, bis date) returns int
language sql stable set search_path = delta as $$
  select coalesce(max(delta.verzugstage(z.faellig_am, z.bezahlt_am, bis)), 0)
  from delta.zahlungsauffaelligkeiten z
  where z.mandant_id = m and z.glaeubiger in ('fa','sv','lohn') and z.datum <= bis
    and (z.datum > bis - interval '6 months' or (z.faellig_am <= bis and (z.bezahlt_am is null or z.bezahlt_am > bis)));
$$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert on delta.konten_steuersatz to %I', r);
      execute format('grant select on delta.risiko_schwellen_verlauf to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;

-- >>> 20261206_10_rolle_bereichsleitung.sql
-- Delta · Rolle „Bereichsleitung“ (06.12.2026)
--
-- Mit den Branchenpaketen verantworten nicht nur Fertigungsleitungen Budgets, sondern auch Filialleitung, Einkauf,
-- Marketing, Logistik oder Bauleitung. Die neue Standardrolle hat dieselben Rechte wie die Fertigungsleitung
-- (eigene Budgets bearbeiten, Obligo lesen, Betriebsdaten pflegen, keine Liquidität) und ist branchenneutral benannt.
-- Rechte werden aus der Rolle „fert“ übernommen, damit spätere Funktionen (Risiko, Obligo …) dort schon gesetzt sind.

insert into delta.rollen (id, name, beschreibung, rechte, flags, fest)
select 'bereich', 'Bereichsleitung',
       'Verantwortet die Budgets eines Bereichs (z. B. Filiale, Einkauf, Marketing, Bauleitung), sieht keine Liquidität',
       r.rechte, r.flags, false
from delta.rollen r where r.id = 'fert'
on conflict (id) do nothing;  -- angepasste Rolle nicht überschreiben

-- >>> 20261206_11_planung_fuehrend.sql
-- Delta · Planung in Delta, Budgets aus dem Plan (06.12.2026, Vorgabe von Patrick)
--
-- Delta ist für die Planung führend. Mandanten, die in Delta planen, pflegen keine eigene Planung in DATEV oder Agenda;
-- brauchen diese die Planwerte, kommen sie aus dem Export von Delta. Daraus folgt:
-- 1. Pläne haben ein Jahr und je Jahr genau eine Grundlage (Hauptszenario). Sie speist Soll-Ist, Prognose und Liquidität.
-- 2. Planwerte stehen je BWA-Zeile, Konto und optional KOST1/KOST2 und Monat. BWA-Zeile = Summe ihrer Konten,
--    Konto = Wert ohne KOST + Werte je KOST. Jede Änderung steht im Verlauf (alt → neu, wer, wann, Grund).
-- 3. Budget = Plan: Das Budget einer Kostenstelle bzw. eines Projekts sind die KOST-Zeilen des Grundlage-Plans seines Jahres,
--    die Kostenart folgt aus dem Konto. Die Tabelle budget_positionen entfällt; die Beträge werden in den Plan übernommen.
-- 4. Ein freigegebener Plan bleibt freigegeben und gesperrt. Ausnahme: KOST-Zeilen der Grundlage (Budgets) dürfen
--    Berechtigte mit „Alle Budgets sehen“ weiter ändern, jede Änderung nach Freigabe braucht einen Grund.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Pläne: Jahr, Grundlage, Herkunft
-- ---------------------------------------------------------------------
alter table delta.plaene
  add column jahr int,
  add column grundlage boolean not null default false,
  add column quelle text not null default 'leer' check (quelle in ('leer','hochrechnung','kopie','excel','uebernahme')),
  add column quelle_plan uuid references delta.plaene(id) on delete set null,
  add column erstellt_von uuid default delta.ich(),
  add column erstellt_am timestamptz not null default now();
update delta.plaene p set jahr = coalesce((select extract(year from min(w.monat))::int from delta.planwerte w where w.plan_id = p.id), extract(year from now())::int);
alter table delta.plaene
  alter column jahr set not null,
  add constraint plaene_jahr check (jahr between 2000 and 2100),
  add constraint plaene_grundlage_hauptszenario check (not grundlage or szenario = 'haupt');
-- Bestehende Pläne: je Mandant und Jahr wird der zuletzt freigegebene Hauptplan Grundlage, sonst der erste Hauptplan
update delta.plaene set grundlage = true where id in (
  select distinct on (mandant_id, jahr) id from delta.plaene where szenario = 'haupt'
  order by mandant_id, jahr, (status = 'freigegeben') desc, freigegeben_am desc nulls last, id);
create unique index plaene_eine_grundlage_je_jahr on delta.plaene (mandant_id, jahr) where grundlage;

create or replace function delta.plan_pruefen() returns trigger
language plpgsql set search_path = delta as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'freigegeben' then raise exception 'Ein freigegebener Plan kann nicht gelöscht werden.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'freigegeben' and new.status <> 'freigegeben' then
      raise exception 'Ein freigegebener Plan bleibt freigegeben. Änderungen laufen über einen neuen Plan (Forecast).';
    end if;
    if new.jahr <> old.jahr or new.mandant_id <> old.mandant_id then raise exception 'Jahr und Mandant eines Plans stehen fest.'; end if;
  end if;
  if new.status = 'freigegeben' and (tg_op = 'INSERT' or old.status <> 'freigegeben') then
    new.freigegeben_von := coalesce(new.freigegeben_von, delta.ich());
    new.freigegeben_am := coalesce(new.freigegeben_am, now());
  end if;
  return new;
end $$;
create trigger plan_pruefen before insert or update or delete on delta.plaene for each row execute function delta.plan_pruefen();

-- ---------------------------------------------------------------------
-- 2. Planwerte je BWA-Zeile, Konto und KOST; Verlauf jeder Änderung
-- ---------------------------------------------------------------------
alter table delta.planwerte
  add column konto text not null default '',
  add column kost1 text not null default '',
  add column kost2 text not null default '';
alter table delta.planwerte drop constraint planwerte_pkey;
alter table delta.planwerte add primary key (plan_id, zeile, konto, kost1, kost2, monat);
alter table delta.planwerte add constraint planwerte_kost_nur_mit_konto check (konto <> '' or (kost1 = '' and kost2 = ''));

create table delta.planwerte_verlauf (
  id            bigint generated always as identity primary key,
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  zeile         text not null,
  konto         text not null,
  kost1         text not null,
  kost2         text not null,
  monat         date not null,
  alt           numeric(14,2),               -- null: Zeile neu angelegt
  neu           numeric(14,2),               -- null: Zeile entfernt
  nach_freigabe boolean not null default false,
  grund         text,
  geaendert_von uuid,
  geaendert_am  timestamptz not null default now()
);
create index on delta.planwerte_verlauf (plan_id, konto, kost1, kost2, geaendert_am desc);
-- Nur fortschreiben; Löschen nur zusammen mit einem Entwurf (Kaskade)
create or replace function delta.planverlauf_schuetzen() returns trigger
language plpgsql set search_path = delta as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from delta.plaene where id = old.plan_id) then return old; end if;
  raise exception 'Der Verlauf eines Plans kann nicht geändert oder gelöscht werden';
end $$;
create trigger nur_fortschreiben before update or delete on delta.planwerte_verlauf for each row execute function delta.planverlauf_schuetzen();

-- Prüft Monat und Mandant und schreibt den Verlauf. Nach Freigabe braucht jede Änderung einen Grund:
-- die Anwendung setzt ihn je Transaktion mit set_config('delta.grund', '…', true).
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
    if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger planwert_pruefen before insert or update or delete on delta.planwerte for each row execute function delta.planwert_pruefen();

-- Wer darf einen Planwert ändern? Entwurf: Recht „planung“ zum Bearbeiten. KOST-Zeilen der Grundlage (Budgets):
-- auch Recht „budgets“ zum Bearbeiten mit Sonderrecht „Alle Budgets sehen“, auch nach Freigabe.
create or replace function delta.planwert_aenderbar(pid uuid, m uuid, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and (
       (p.status = 'entwurf' and delta.recht(m, 'planung') = 2)
    or (p.grundlage and (k1 <> '' or k2 <> '') and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'))));
$$;
drop policy pflegen on delta.planwerte;
create policy pflegen on delta.planwerte for all
  using (delta.planwert_aenderbar(plan_id, mandant_id, kost1, kost2))
  with check (delta.planwert_aenderbar(plan_id, mandant_id, kost1, kost2));

alter table delta.planwerte_verlauf enable row level security;
create policy lesen on delta.planwerte_verlauf for select using (
  delta.recht_eine(mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1
  or ((kost1 <> '' or kost2 <> '') and coalesce(delta.budget_sichtbar(delta.obligo_budget(mandant_id, extract(year from monat)::int, nullif(kost1, ''), nullif(kost2, ''))), false)));

-- ---------------------------------------------------------------------
-- 3. Budget = Plan
-- ---------------------------------------------------------------------
-- Budgetwerte je Budget, Kostenart, Konto und Monat aus den KOST-Zeilen der Grundlage des Budgetjahres.
-- Rechnet mit den Rechten ihres Eigentümers und zeigt nur sichtbare Budgets (wie budget_stand), damit eine
-- Bereichsleitung ihr Budget sieht, ohne den ganzen Plan lesen zu dürfen.
create or replace view delta.budget_planwerte as
select b.id as budget_id, b.mandant_id, k.kostenart, w.konto, w.kost1, w.kost2, w.monat, w.wert as betrag
from delta.budgets b
join delta.plaene p on p.mandant_id = b.mandant_id and p.jahr = b.jahr and p.grundlage
join delta.planwerte w on w.plan_id = p.id and (w.kost1 <> '' or w.kost2 <> '')
join delta.konten k on k.mandant_id = w.mandant_id and k.nr = w.konto and k.kostenart is not null
where delta.obligo_budget(b.mandant_id, b.jahr, nullif(w.kost1, ''), nullif(w.kost2, '')) = b.id
  and delta.budget_sichtbar(b.id);
create or replace view delta.budget_positionen_plan as
select budget_id, mandant_id, kostenart, sum(betrag) as betrag
from delta.budget_planwerte group by budget_id, mandant_id, kostenart;

-- Vorhandene Budgetbeträge in den Plan übernehmen (je Kostenart auf ihr Konto, gleichmäßig auf zwölf Monate, Rest im Dezember)
do $$
declare
  r record; pid uuid; kto text; zl text; i int; teil numeric; rest numeric;
begin
  for r in select x.kostenart, x.betrag, b.mandant_id, b.jahr, b.art, b.code
           from delta.budget_positionen x join delta.budgets b on b.id = x.budget_id where x.betrag <> 0 loop
    select id into pid from delta.plaene where mandant_id = r.mandant_id and jahr = r.jahr and grundlage;
    if pid is null then
      insert into delta.plaene (mandant_id, name, jahr, grundlage, quelle) values (r.mandant_id, 'Budget ' || r.jahr, r.jahr, true, 'uebernahme') returning id into pid;
    end if;
    select nr, coalesce(bwa_position, 'kosten') into kto, zl from delta.konten where mandant_id = r.mandant_id and kostenart = r.kostenart order by nr limit 1;
    if kto is null then raise exception 'Kostenart % hat beim Mandanten kein Konto; Budget % lässt sich nicht in den Plan übernehmen', r.kostenart, r.code; end if;
    rest := r.betrag;
    for i in 1..12 loop
      teil := case when i = 12 then rest else round(r.betrag / 12, 2) end; rest := rest - teil;
      insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert)
      values (pid, r.mandant_id, zl, kto,
              case when r.art = 'kst' then regexp_replace(r.code, '\D', '', 'g') else '' end,
              case when r.art = 'proj' then regexp_replace(r.code, '\D', '', 'g') else '' end,
              make_date(r.jahr, i, 1), teil)
      on conflict (plan_id, zeile, konto, kost1, kost2, monat) do update set wert = delta.planwerte.wert + excluded.wert;
    end loop;
  end loop;
end $$;

-- Sichten, die bisher budget_positionen lasen, lesen jetzt den Plan
create or replace view delta.obligo_bewertet with (security_invoker = true) as
with basis as (
  select p.*, e.entscheid,
         coalesce(p.periode, date_trunc('month', p.belegdatum)::date) as periode_eff,
         delta.ist_ende(p.mandant_id) as susa_bis,
         delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) as budget_id,
         exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr) and p.art = 'Bestellung' as doppelt_erp
  from delta.obligo_posten p
  left join delta.obligo_entscheide e on e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr
)
select b.id, b.mandant_id, b.art, b.nr, b.lieferant, b.text, b.kost1, b.kost2, b.kostenart, b.bezug, b.belegdatum,
       b.netto, b.ust_satz, round(b.netto * (1 + b.ust_satz / 100), 2) as brutto, b.status, b.quelle, b.entscheid,
       coalesce(b.faellig, coalesce(b.liefertermin, b.belegdatum) + coalesce(b.zahlungsziel_tage, 30)) as faellig_eff,
       b.faellig is null as faellig_geschaetzt,
       b.budget_id,
       -- Kostenart, die im Budget existiert (sonst „sonst“, sonst die erste)
       case when b.budget_id is null then b.kostenart else coalesce(
         (select kostenart from delta.budget_positionen_plan x where x.budget_id = b.budget_id and x.kostenart = b.kostenart),
         (select kostenart from delta.budget_positionen_plan x where x.budget_id = b.budget_id and x.kostenart = 'sonst'),
         (select min(kostenart) from delta.budget_positionen_plan x where x.budget_id = b.budget_id)) end as kostenart_budget,
       r.im_ist,
       (not r.im_ist and b.status not in ('gebucht','bezahlt') and b.susa_bis is not null
         and date_trunc('month', b.belegdatum) <= b.susa_bis and b.entscheid is distinct from 'offen') as pruefen,
       b.doppelt_erp,
       (not r.im_ist and not b.doppelt_erp and b.budget_id is not null) as im_obligo,
       (not r.im_ist and not b.doppelt_erp and b.status <> 'bezahlt') as in_liquiditaet
from basis b
cross join lateral (select coalesce(b.entscheid = 'gebucht', false)
  or (b.status in ('gebucht','bezahlt') and b.susa_bis is not null and b.periode_eff <= b.susa_bis) as im_ist) r;

create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen_plan p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and delta.obligo_budget(x.mandant_id, extract(year from x.datum)::int, x.kost1, x.kost2) = b.id), 0) as ausgegeben,
       -- ERP-Bestellungen, gemindert um bereits eingegangene Rechnungen
         coalesce((select sum(greatest(0, o.betrag - coalesce(c.netto, 0))) from delta.bestellungen o
                   left join delta.obligo_berechnet c on c.mandant_id = o.mandant_id and c.bezug = o.nr
                   where o.budget_id = b.id), 0)
       -- freigegebene Anfragen (Anteil des Budgetjahres), gemindert um Rechnungen mit Bezug
       + coalesce((select sum(greatest(0, a.betrag / a.verteilung_monate - coalesce(c.netto, 0))) from delta.budget_anfragen a
                   left join delta.obligo_berechnet c on c.mandant_id = a.mandant_id and c.bezug = a.nr
                   where a.budget_id = b.id and a.status = 'freigegeben'), 0)
       -- Obligo aus dem Import (noch nicht in der SuSa)
       + coalesce((select sum(p.netto) from delta.obligo_posten p
                   where p.mandant_id = b.mandant_id
                     and delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) = b.id
                     and extract(year from p.belegdatum) = b.jahr
                     and not (p.art = 'Bestellung' and exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr))
                     and not (coalesce((select e.entscheid = 'gebucht' from delta.obligo_entscheide e where e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr), false)
                              or (p.status in ('gebucht','bezahlt') and coalesce(p.periode, date_trunc('month', p.belegdatum)::date) <= coalesce(delta.ist_ende(p.mandant_id), '1900-01-01')))), 0)
         as zugesagt
from delta.budgets b
where delta.budget_sichtbar(b.id);

drop table delta.budget_positionen;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.planwerte_verlauf, delta.budget_planwerte, delta.budget_positionen_plan to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;

-- >>> 20261206_12_teilplaene_investitionen_finanzierung.sql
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

-- >>> 20261206_13_teilplan_working_capital.sql
-- Delta · Teilplan Working Capital (06.12.2026, Variante a wie Investitionen und Finanzierung)
--
-- Der Teilplan führt Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen über Laufzeiten je Monat (Tage).
-- Dieselben Definitionen wie die Laufzeiten der Frühwarnung: Bestand / Wert der letzten drei Monate × 91,25 Tage, also
--   Forderungen       = Umsatz brutto der letzten drei Monate × Debitorenlaufzeit / 91,25
--   Vorräte           = Materialaufwand der letzten drei Monate × Lagerdauer / 91,25
--   Verbindlichkeiten = Materialaufwand brutto der letzten drei Monate × Kreditorenlaufzeit / 91,25
-- Brutto je Konto mit dessen Umsatzsteuersatz (delta.steuersatz), kein Mischsatz. Die Zahlungen folgen:
--   Einzahlungen von Kunden     = Umsatz brutto + Forderungen Vormonat − Forderungen Monatsende
--   Einkauf netto               = Materialaufwand + Vorräte Monatsende − Vorräte Vormonat − Bestandsveränderungen
--   Auszahlungen an Lieferanten = Materialaufwand brutto + (Einkauf − Materialaufwand) × brutto/netto des Materialaufwands
--                                 der drei Monate + Verbindlichkeiten Vormonat − Verbindlichkeiten Monatsende
-- Alle Werte centgenau gerundet, wie in der Anwendung (wcLauf). Im Ergebnisplan sperrt der Teilplan keine Zeile; Liquidität
-- und Bilanz der Anwendung folgen der Grundlage. Anfangsbestände (31.12. des Vorjahres) und die zwei Monate vor dem Planjahr
-- kommen aus der Summen- und Saldenliste; fehlen sie dort (Vorjahr noch nicht abgeschlossen), übergibt sie die Anwendung
-- (Hochrechnung). Fehlt etwas, nennt die Funktion die Lücke und rechnet den Wert nicht.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Bestandskonten des Working Capital je Mandant
-- ---------------------------------------------------------------------
-- Salden: Bestandskonten mit dem Saldo zum Monatsende (Soll +), Erfolgskonten mit dem Wert des Monats (Erlöse im Haben, also −)
alter table delta.konten add column working_capital text check (working_capital in ('forderungen','vorraete','verbindlichkeiten'));

-- ---------------------------------------------------------------------
-- 2. Laufzeiten je Plan und Monat
-- ---------------------------------------------------------------------
create table delta.plan_laufzeiten (
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  art           text not null check (art in ('forderungen','vorraete','verbindlichkeiten')),
  monat         date not null,
  tage          numeric(5,1) not null check (tage >= 0 and tage <= 365),
  primary key (plan_id, art, monat)
);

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
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten') then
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

create trigger pruefen before insert or update or delete on delta.plan_laufzeiten for each row execute function delta.teilplan_pruefen();
alter table delta.plan_laufzeiten enable row level security;
create policy lesen on delta.plan_laufzeiten for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_laufzeiten for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Umsatz bzw. Material eines Monats: im Planjahr aus den Planwerten (alle Zeilen eines Kontos), davor aus der SuSa.
-- brutto = Summe je Konto netto × (1 + Satz), auf Cent gerundet; null, wenn für ein Konto mit Wert der Satz fehlt
-- oder ein Planwert ohne Konto auf der Zeile steht. „fehlt“ nennt die Konten.
create or replace function delta.plan_wc_monat(pid uuid, m date, pos text,
  out netto numeric, out brutto numeric, out vorhanden boolean, out fehlt text)
language plpgsql stable security definer set search_path = delta as $$
declare p delta.plaene; r record; s numeric; b numeric := 0; f text[] := '{}';
begin
  select * into p from delta.plaene where id = pid;
  netto := 0; vorhanden := false;
  if p.id is null or delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1 then netto := null; return; end if;
  if extract(year from m)::int = p.jahr then
    for r in select w.konto, sum(w.wert) as wert from delta.planwerte w where w.plan_id = pid and w.monat = m and w.zeile = pos group by w.konto loop
      vorhanden := true; netto := netto + r.wert;
      if r.wert = 0 then continue; end if;
      s := case when r.konto = '' then null else delta.steuersatz(p.mandant_id, r.konto) end;
      if s is null then f := f || case when r.konto = '' then 'Planwert ohne Konto' else r.konto end; else b := b + r.wert * (1 + s / 100); end if;
    end loop;
    vorhanden := true;                                     -- im Planjahr zählt ein fehlender Planwert als 0
  else
    for r in select x.konto, case when pos = 'umsatz' then -x.betrag else x.betrag end as wert
             from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
             where x.mandant_id = p.mandant_id and x.monat = m and k.bwa_position = pos loop
      vorhanden := true; netto := netto + r.wert;
      if r.wert = 0 then continue; end if;
      s := delta.steuersatz(p.mandant_id, r.konto);
      if s is null then f := f || r.konto; else b := b + r.wert * (1 + s / 100); end if;
    end loop;
  end if;
  netto := round(netto, 2);
  brutto := case when cardinality(f) = 0 then round(b, 2) end;
  fehlt := nullif(array_to_string(f, ', '), '');
end $$;

-- Working Capital eines Plans je Monat. anfang (optional, von der Anwendung aus der Hochrechnung), z. B.
-- {"forderungen": 1700000, "vorraete": 2000000, "verbindlichkeiten": 520000,
--  "umsatz_brutto": {"2026-11-01": 1208668.12}, "materialaufwand": {"2026-11-01": 550502}, "materialaufwand_brutto": {"2026-11-01": 655097.38}}
create or replace function delta.plan_working_capital(pid uuid, anfang jsonb default '{}'::jsonb)
returns table (monat date, umsatz_brutto numeric, forderungen numeric, einzahlungen_kunden numeric,
               materialaufwand numeric, vorraete numeric, einkauf numeric, materialaufwand_brutto numeric,
               verbindlichkeiten numeric, auszahlungen_lieferanten numeric, luecke text)
language plpgsql stable security definer set search_path = delta as $$
declare
  p delta.plaene; y int; n int; i int; m date; mm date; x record; s int;
  ub numeric[] := array_fill(null::numeric, array[14]); mn numeric[] := array_fill(null::numeric, array[14]);
  mb numeric[] := array_fill(null::numeric, array[14]); best numeric[] := array_fill(0::numeric, array[14]);
  lu text[] := array_fill(null::text, array[14]);
  f0 numeric; v0 numeric; l0 numeric; t_f numeric; t_v numeric; t_l numeric; ub3 numeric; mn3 numeric; mb3 numeric; q numeric;
  hin text[];
begin
  select * into p from delta.plaene where id = pid;
  if not found or delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1 then return; end if;
  y := p.jahr; anfang := coalesce(anfang, '{}'::jsonb);
  -- Werte je Monat: 1 = November, 2 = Dezember des Vorjahres, 3..14 = Januar bis Dezember des Planjahres
  for n in 1..14 loop
    m := (make_date(y - 1, 11, 1) + make_interval(months => n - 1))::date;
    select * into x from delta.plan_wc_monat(pid, m, 'umsatz');
    if x.vorhanden then ub[n] := x.brutto; if x.fehlt is not null then lu[n] := 'Umsatzsteuersatz fehlt: ' || x.fehlt; end if;
    else ub[n] := (anfang -> 'umsatz_brutto' ->> m::text)::numeric; end if;
    select * into x from delta.plan_wc_monat(pid, m, 'material');
    if x.vorhanden then mn[n] := x.netto; mb[n] := x.brutto; if x.fehlt is not null then lu[n] := concat_ws('; ', lu[n], 'Umsatzsteuersatz fehlt: ' || x.fehlt); end if;
    else mn[n] := (anfang -> 'materialaufwand' ->> m::text)::numeric; mb[n] := (anfang -> 'materialaufwand_brutto' ->> m::text)::numeric; end if;
    if n >= 3 then best[n] := coalesce((select sum(w.wert) from delta.planwerte w where w.plan_id = pid and w.monat = m and w.zeile = 'bestandsveraenderung'), 0); end if;
  end loop;
  -- Anfangsbestände 31.12. des Vorjahres: SuSa (Bestandskonten laut konten.working_capital), sonst aus der Anwendung
  m := make_date(y - 1, 12, 1);
  select round(sum(x2.betrag) filter (where k.working_capital = 'forderungen'), 2), round(sum(x2.betrag) filter (where k.working_capital = 'vorraete'), 2),
         round(-sum(x2.betrag) filter (where k.working_capital = 'verbindlichkeiten'), 2)
    into f0, v0, l0
    from delta.salden x2 join delta.konten k on k.mandant_id = x2.mandant_id and k.nr = x2.konto
   where x2.mandant_id = p.mandant_id and x2.monat = m and k.working_capital is not null;
  f0 := coalesce(f0, (anfang ->> 'forderungen')::numeric); v0 := coalesce(v0, (anfang ->> 'vorraete')::numeric); l0 := coalesce(l0, (anfang ->> 'verbindlichkeiten')::numeric);
  for i in 1..12 loop
    n := i + 2; mm := make_date(y, i, 1); monat := mm; hin := '{}';
    select max(l.tage) filter (where l.art = 'forderungen'), max(l.tage) filter (where l.art = 'vorraete'), max(l.tage) filter (where l.art = 'verbindlichkeiten')
      into t_f, t_v, t_l from delta.plan_laufzeiten l where l.plan_id = pid and l.monat = mm;
    if t_f is null then hin := hin || 'Debitorenlaufzeit fehlt'::text; end if;
    if t_v is null then hin := hin || 'Lagerdauer fehlt'::text; end if;
    if t_l is null then hin := hin || 'Kreditorenlaufzeit fehlt'::text; end if;
    for s in n - 2 .. n loop if lu[s] is not null then hin := hin || (to_char(make_date(y - 1, 11, 1) + make_interval(months => s - 1), 'MM.YYYY') || ': ' || lu[s]); end if; end loop;
    if ub[n - 2] is null or ub[n - 1] is null then if lu[n - 2] is null and lu[n - 1] is null then hin := hin || 'Umsatz der Vormonate fehlt (weder SuSa noch Hochrechnung)'::text; end if; end if;
    if mn[n - 2] is null or mn[n - 1] is null then hin := hin || 'Materialaufwand der Vormonate fehlt (weder SuSa noch Hochrechnung)'::text; end if;
    if i = 1 and (f0 is null or v0 is null or l0 is null) then hin := hin || 'Anfangsbestand 31.12. fehlt (weder SuSa noch Hochrechnung)'::text; end if;
    if i > 1 and (f0 is null or v0 is null or l0 is null) then hin := hin || 'Bestand am Ende des Vormonats fehlt'::text; end if;
    ub3 := ub[n - 2] + ub[n - 1] + ub[n]; mn3 := mn[n - 2] + mn[n - 1] + mn[n]; mb3 := mb[n - 2] + mb[n - 1] + mb[n];
    umsatz_brutto := ub[n]; materialaufwand := mn[n]; materialaufwand_brutto := mb[n];
    forderungen := round(ub3 * t_f / 91.25, 2); vorraete := round(mn3 * t_v / 91.25, 2); verbindlichkeiten := round(mb3 * t_l / 91.25, 2);
    einzahlungen_kunden := round(ub[n] + f0 - forderungen, 2);
    einkauf := round(mn[n] + vorraete - v0 - best[n], 2);
    q := case when mn3 <> 0 then mb3 / mn3 else 1 end;
    auszahlungen_lieferanten := round(mb[n] + round((einkauf - mn[n]) * q, 2) + l0 - verbindlichkeiten, 2);
    luecke := nullif(array_to_string(hin, '; '), '');
    return next;
    f0 := forderungen; v0 := vorraete; l0 := verbindlichkeiten;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_laufzeiten to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;

-- >>> 20261206_14_mustermandanten_praesentation.sql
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

commit;

-- >>> Prüfabfrage
select nr, inhalt, case when vorhanden then 'eingespielt' else 'offen' end as stand
from (values
  ('01', 'Mandanten und Rechte',                       to_regclass('delta.mandanten') is not null),
  ('02', 'Grunddaten (Funktionen, Rollen)',            to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'admin')),
  ('03', 'Obligo',                                     to_regclass('delta.obligo_posten') is not null),
  ('04', 'Anlagen zu Anfragen',                        to_regclass('delta.anfrage_anlagen') is not null),
  ('05', 'Risiko und Frühwarnung',                     to_regclass('delta.risiko_schwellen') is not null),
  ('06', 'Währung je Mandant',                         exists (select 1 from information_schema.columns where table_schema = 'delta' and table_name = 'mandanten' and column_name = 'wkz')),
  ('07', 'Zuordnung über KOST1/KOST2',                 to_regclass('delta.budget_stand') is not null and pg_get_viewdef('delta.budget_stand'::regclass) not like '%ELSE x.kost2%'),
  ('08', 'Buchungen im eigenen Budget',                exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'delta' and p.proname = 'buchung_im_eigenen_budget')),
  ('09', 'USt-Sätze, Mindestliquidität, Rückstände',   to_regclass('delta.konten_steuersatz') is not null),
  ('10', 'Rolle Bereichsleitung',                      to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'bereich')),
  ('11', 'Planung führend',                            to_regclass('delta.planwerte_verlauf') is not null),
  ('12', 'Teilpläne Investitionen und Finanzierung',   to_regclass('delta.plan_anlagen') is not null),
  ('13', 'Teilplan Working Capital',                   to_regclass('delta.plan_laufzeiten') is not null),
  ('14', 'Mustermandanten und Präsentation',           to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'praes'))
) as m(nr, inhalt, vorhanden)
order by nr;
