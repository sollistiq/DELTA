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
