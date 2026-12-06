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
