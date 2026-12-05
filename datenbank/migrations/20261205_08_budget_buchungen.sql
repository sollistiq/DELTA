-- =====================================================================
-- Delta · Budgetverantwortliche sehen die Buchungen ihrer eigenen Budgets
-- Stand 05.12.2026 · Vorgabe Patrick: Wer ein Budget verantwortet, soll sehen, wie es sich zusammensetzt.
--  * Sichtbar ist genau, was in „ausgegeben“ des eigenen Budgets zählt (budget_stand, Migration 07):
--    Konto mit Kostenart, Zuordnung über KOST1/KOST2 (delta.obligo_budget), Budgetjahr = Buchungsjahr.
--  * Alle übrigen Einzelbuchungen bleiben dem Sonderrecht „buch“ vorbehalten.
--  * Lohn- und Gehaltskonten tragen keine Kostenart und bleiben damit geschützt (Gehälter: Sonderrecht „gehalt“).
-- =====================================================================
set search_path = delta, public;

create or replace function delta.buchung_im_eigenen_budget(m uuid, datum date, konto text, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select (k1 is not null or k2 is not null)
    and exists (select 1 from delta.konten k where k.mandant_id = m and k.nr = konto and k.kostenart is not null)
    and exists (select 1 from delta.budgets b
                where b.id = delta.obligo_budget(m, extract(year from datum)::int, k1, k2)
                  and b.verantwortlich = delta.ich() and delta.recht(m, 'budgets') >= 1);
$$;

drop policy if exists eigenes_budget on delta.buchungen;
create policy eigenes_budget on delta.buchungen for select
  using (delta.buchung_im_eigenen_budget(mandant_id, datum, konto, kost1, kost2));

do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function delta.buchung_im_eigenen_budget(uuid, date, text, text, text) to %I', r);
    end if;
  end loop;
end $$;
