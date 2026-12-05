-- =====================================================================
-- Delta · Zuordnung von Buchungen zu Budgets über KOST1/KOST2
-- Stand 05.12.2026 · gleiche Regel wie beim Obligo (delta.obligo_budget):
--  * Buchung mit Kostenträger (KOST2) → Projektbudget mit dieser Nummer
--  * Buchung ohne KOST2, mit Kostenstelle (KOST1) → Kostenstellenbudget
--  * Verglichen werden nur die Ziffern: „100“, „KST 100“ und „KST100“ sind dieselbe Kostenstelle,
--    „2602“ und „P-2602“ dasselbe Projekt (DATEV exportiert KOST1/KOST2 meist ohne Präfix).
-- Damit zählt eine Projektbuchung nicht zusätzlich bei ihrer Kostenstelle (keine Doppelzählung).
-- =====================================================================
set search_path = delta, public;

create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen p where p.budget_id = b.id), 0) as budget,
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
