-- =====================================================================
-- Delta · Obligo: Bestellungen und Eingangsrechnungen, die noch nicht in der SuSa stehen
-- Stand 03.12.2026 · baut auf 20261203_01 und _02 auf
--
-- Regeln (wie in der Anwendung)
--  * Ein Import (Candis-Export oder Excel-Vorlage „Obligo“) ist eine Stichtagsliste und ersetzt
--    den bisherigen Stand des Mandanten vollständig: delta.obligo_ersetzen().
--  * Im Ist = Status „gebucht“ oder „bezahlt“ und Periode bis zum letzten importierten SuSa-Monat,
--    oder manuell als „schon gebucht“ entschieden. Solche Belege zählen nicht mehr ins Obligo.
--  * Prüfen = Belegdatum bis zum letzten SuSa-Monat, aber nicht als gebucht gemeldet und nicht
--    entschieden. Bis zur Klärung zählt der Beleg im Obligo mit.
--  * Rechnungen mit Bezug auf eine ERP-Bestellung oder eine Budgetanfrage mindern diese in Höhe
--    ihres Nettobetrags (keine Doppelzählung). Candis-Bestellungen, die schon als ERP-Bestellung
--    vorliegen, zählen nicht.
--  * Entscheidungen („schon gebucht“ / „noch offen“) hängen an Lieferant + Belegnummer und
--    überstehen neue Importe, solange der Beleg in der Liste bleibt.
-- =====================================================================
set search_path = delta, public;

-- Neue Funktion und Rechte der Standardrollen
insert into delta.funktionen (id, name, gruppe, sort) values ('obligo', 'Obligo', 'Planung', 12)
on conflict (id) do update set name = excluded.name, gruppe = excluded.gruppe, sort = excluded.sort;
update delta.funktionen set sort = sort + 1 where id in ('personal','betrieb','berichte','dashboards','daten','zugriffe','benutzer') and sort >= 12;
-- bestehende Rollen übernehmen das Recht von „Budgets und Freigaben“, die Fertigungsleitung nur lesend, die Bank nicht
update delta.rollen set rechte = rechte || jsonb_build_object('obligo',
  case when fest then 2 when id = 'fert' then 1 when id = 'bank' then 0 else coalesce((rechte ->> 'budgets')::int, 0) end)
where not rechte ? 'obligo';

-- Datenstände um die Art „obligo“ erweitern
alter table delta.datenstaende drop constraint if exists datenstaende_art_check;
alter table delta.datenstaende add constraint datenstaende_art_check
  check (art in ('susa','buchungen','bank','op','betrieb','plan','budget','obligo'));

-- Budgetanfragen bekommen eine lesbare Nummer (A-0101 …), auf die Rechnungen Bezug nehmen
alter table delta.budget_anfragen add column if not exists nr text;
create unique index if not exists budget_anfragen_nr on delta.budget_anfragen (mandant_id, nr);
create or replace function delta.anfrage_nummer() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if new.nr is null then
    perform pg_advisory_xact_lock(hashtext('anfrage_nr:' || new.mandant_id::text));
    select 'A-' || lpad((coalesce(max(substring(nr from 3)::int), 100) + 1)::text, 4, '0') into new.nr
      from delta.budget_anfragen where mandant_id = new.mandant_id and nr ~ '^A-\d+$';
  end if;
  return new;
end $$;
drop trigger if exists anfrage_nummer on delta.budget_anfragen;
create trigger anfrage_nummer before insert on delta.budget_anfragen
  for each row execute function delta.anfrage_nummer();

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------
create table delta.obligo_posten (
  id            uuid primary key default gen_random_uuid(),
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  datenstand_id uuid not null references delta.datenstaende(id) on delete cascade,
  art           text not null check (art in ('Rechnung','Gutschrift','Bestellung')),
  nr            text not null,
  lieferant     text not null,
  text          text,
  kost1         text,                        -- Kostenstelle, z. B. '200'
  kost2         text,                        -- Projekt, z. B. 'P-2611'
  kostenart     text,
  sachkonto     text,
  bezug         text,                        -- ERP-Bestellnummer (B-26-…) oder Budgetanfrage (A-…)
  belegdatum    date not null,
  faellig       date,                        -- bei Bestellungen meist leer
  liefertermin  date,
  zahlungsziel_tage int check (zahlungsziel_tage between 0 and 365),
  netto         numeric(14,2) not null,
  ust_satz      numeric(5,2) not null default 19,
  status        text not null check (status in ('bestellt','freigabe','frei','gebucht','bezahlt')),
  periode       date,                        -- Buchungsperiode (Monatserster), wenn gebucht
  quelle        text,
  unique (mandant_id, lieferant, nr)
);
create index on delta.obligo_posten (mandant_id, bezug);

create table delta.obligo_entscheide (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  lieferant   text not null,
  nr          text not null,
  entscheid   text not null check (entscheid in ('gebucht','offen')),
  von         uuid not null default delta.ich(),
  am          timestamptz not null default now(),
  primary key (mandant_id, lieferant, nr)
);

-- ---------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------
-- letzter importierter SuSa-Monat (unabhängig davon, ob der Benutzer Salden lesen darf)
create or replace function delta.ist_ende(m uuid) returns date
language sql stable security definer set search_path = delta as $$
  select max(monat) from delta.salden where mandant_id = m;
$$;

-- Budget zu einem Beleg: Projekt vor Kostenstelle
create or replace function delta.obligo_budget(m uuid, jahr int, k1 text, k2 text) returns uuid
language sql stable security definer set search_path = delta as $$
  select id from delta.budgets b
  where b.mandant_id = m and b.jahr = obligo_budget.jahr
    and ((k2 is not null and b.art = 'proj' and regexp_replace(b.code, '\D', '', 'g') = regexp_replace(k2, '\D', '', 'g'))
      or (k2 is null and k1 is not null and b.art = 'kst' and regexp_replace(b.code, '\D', '', 'g') = regexp_replace(k1, '\D', '', 'g')))
  limit 1;
$$;

-- Ist der Beleg für den angemeldeten Benutzer sichtbar? Mit Budget: wenn das Budget sichtbar ist; ohne Budget: nur mit „allebud“
create or replace function delta.obligo_sichtbar(m uuid, bid uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht(m, 'obligo') >= 1
     and case when bid is null then delta.sonderrecht(m, 'allebud') else delta.budget_sichtbar(bid) end;
$$;

-- ---------------------------------------------------------------------
-- Bewertete Sicht: was zählt wo
-- ---------------------------------------------------------------------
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
         (select kostenart from delta.budget_positionen x where x.budget_id = b.budget_id and x.kostenart = b.kostenart),
         (select kostenart from delta.budget_positionen x where x.budget_id = b.budget_id and x.kostenart = 'sonst'),
         (select min(kostenart) from delta.budget_positionen x where x.budget_id = b.budget_id)) end as kostenart_budget,
       r.im_ist,
       (not r.im_ist and b.status not in ('gebucht','bezahlt') and b.susa_bis is not null
         and date_trunc('month', b.belegdatum) <= b.susa_bis and b.entscheid is distinct from 'offen') as pruefen,
       b.doppelt_erp,
       (not r.im_ist and not b.doppelt_erp and b.budget_id is not null) as im_obligo,
       (not r.im_ist and not b.doppelt_erp and b.status <> 'bezahlt') as in_liquiditaet
from basis b
cross join lateral (select coalesce(b.entscheid = 'gebucht', false)
  or (b.status in ('gebucht','bezahlt') and b.susa_bis is not null and b.periode_eff <= b.susa_bis) as im_ist) r;

-- Bereits berechneter Betrag je ERP-Bestellung bzw. Budgetanfrage (alle Rechnungen und Gutschriften mit Bezug)
create or replace view delta.obligo_berechnet as
select mandant_id, bezug, sum(netto) as netto
from delta.obligo_posten where bezug is not null and art <> 'Bestellung'
group by mandant_id, bezug;

-- ---------------------------------------------------------------------
-- Budgetstand: „zugesagt“ jetzt mit Obligo und ohne Doppelzählung
-- ---------------------------------------------------------------------
create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and (case b.art when 'kst' then x.kost1 else x.kost2 end) = b.code), 0) as ausgegeben,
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

-- ---------------------------------------------------------------------
-- Import (ersetzt die Stichtagsliste des Mandanten in einer Transaktion)
-- p_posten: JSON-Array mit Feldern wie in delta.obligo_posten
-- ---------------------------------------------------------------------
create or replace function delta.obligo_ersetzen(p_mandant uuid, p_datei text, p_quelle text, p_posten jsonb)
returns int language plpgsql security definer set search_path = delta as $$
declare ds uuid; n int;
begin
  if delta.recht(p_mandant, 'obligo') < 2 then raise exception 'Keine Berechtigung für den Obligo-Import'; end if;
  if jsonb_typeof(p_posten) <> 'array' then raise exception 'Posten müssen als Liste übergeben werden'; end if;
  insert into delta.datenstaende (mandant_id, art, quelle) values (p_mandant, 'obligo', p_datei) returning id into ds;
  delete from delta.obligo_posten where mandant_id = p_mandant;
  insert into delta.obligo_posten (mandant_id, datenstand_id, art, nr, lieferant, text, kost1, kost2, kostenart, sachkonto, bezug,
    belegdatum, faellig, liefertermin, zahlungsziel_tage, netto, ust_satz, status, periode, quelle)
  select p_mandant, ds, x.art, x.nr, x.lieferant, x.text, x.kost1, x.kost2, x.kostenart, x.sachkonto, nullif(x.bezug, ''),
         x.belegdatum, x.faellig, x.liefertermin, x.zahlungsziel_tage, x.netto, coalesce(x.ust_satz, 19), x.status,
         date_trunc('month', x.periode)::date, coalesce(x.quelle, p_quelle)
  from jsonb_to_recordset(p_posten) as x(art text, nr text, lieferant text, text text, kost1 text, kost2 text, kostenart text,
       sachkonto text, bezug text, belegdatum date, faellig date, liefertermin date, zahlungsziel_tage int, netto numeric,
       ust_satz numeric, status text, periode date, quelle text);
  get diagnostics n = row_count;
  -- Entscheidungen zu Belegen, die nicht mehr in der Liste stehen, entfallen
  delete from delta.obligo_entscheide e where e.mandant_id = p_mandant
    and not exists (select 1 from delta.obligo_posten p where p.mandant_id = e.mandant_id and p.lieferant = e.lieferant and p.nr = e.nr);
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'obligo_posten', 'IMPORT', ds::text, p_datei || ': ' || n || ' Belege, bisheriger Stand ersetzt');
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.obligo_posten enable row level security;
alter table delta.obligo_entscheide enable row level security;

create policy lesen on delta.obligo_posten for select
  using (delta.obligo_sichtbar(mandant_id, delta.obligo_budget(mandant_id, extract(year from belegdatum)::int, kost1, kost2)));
-- kein direktes Schreiben: Importe nur über delta.obligo_ersetzen()

create policy lesen on delta.obligo_entscheide for select using (delta.recht(mandant_id, 'obligo') >= 1);
create policy entscheiden on delta.obligo_entscheide for all
  using (delta.recht(mandant_id, 'obligo') = 2)
  with check (delta.recht(mandant_id, 'obligo') = 2 and von = delta.ich()
    and exists (select 1 from delta.obligo_posten p where p.mandant_id = obligo_entscheide.mandant_id
                and p.lieferant = obligo_entscheide.lieferant and p.nr = obligo_entscheide.nr));

create trigger protokoll after insert or update or delete on delta.obligo_entscheide
  for each row execute function delta.protokolliere();

-- Rechte für die Anwendungsrollen
do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.obligo_posten, delta.obligo_bewertet, delta.obligo_berechnet, delta.budget_stand to %I', r);
      execute format('grant select, insert, update, delete on delta.obligo_entscheide to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
