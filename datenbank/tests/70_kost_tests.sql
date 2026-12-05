-- Zuordnung von Buchungen zu Budgets über KOST1/KOST2 (setzt 10_musterdaten.sql und 20_rechte_tests.sql voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Ausgangslage KST 100: 48.200 (Buchung mit „KST 100“)', (select ausgegeben from budget_stand where code = 'KST 100') = 48200);
insert into budgets (id, mandant_id, jahr, art, code, name, verantwortlich) values
  ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000a1', 2026, 'proj', 'P-2602', 'Laserschneidanlage', '00000000-0000-0000-0000-000000000005');
reset role;
-- Buchungen wie im DATEV-Export: KOST1/KOST2 ohne Präfix (als Datenbank-Administrator, wie ein Import)
insert into delta.buchungen (mandant_id, datum, beleg, konto, gegenkonto, text, partner, kost1, kost2, betrag) values
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-14', 'ER-26-2154', '5100', '75160', 'Normteile', 'Schrauben Lange KG', '100', null, 8652.78),
  ('00000000-0000-0000-0000-0000000000a1', '2026-06-10', 'ER-26-4711', '5100', '71234', 'Profile für Laseranlage', 'Stahlhandel Westfalen GmbH', '100', '2602', 12000),
  ('00000000-0000-0000-0000-0000000000a1', '2025-12-18', 'ER-25-9001', '5100', '75160', 'Vorjahr', 'Schrauben Lange KG', '100', null, 999);
set role delta_app;
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('KOST1 „100“ zählt für KST 100 (48.200 + 8.652,78)', (select ausgegeben from budget_stand where code = 'KST 100') = 56852.78);
select test.ok('Buchung mit KOST2 zählt für das Projekt', (select ausgegeben from budget_stand where code = 'P-2602') = 12000);
select test.ok('… und nicht zusätzlich bei der Kostenstelle', (select ausgegeben from budget_stand where code = 'KST 100') = 56852.78);
select test.ok('Buchungen des Vorjahres zählen nicht', (select ausgegeben from budget_stand where code = 'KST 100') < 57000);
select test.ok('KST 200 unverändert (51.200 + 9.400)', (select ausgegeben from budget_stand where code = 'KST 200') = 60600);
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Fertigung sieht „ausgegeben“ ihres Projekts ohne Einzelbuchungen', (select ausgegeben from budget_stand where code = 'P-2602') = 12000 and (select count(*) from buchungen) = 0);
reset role;
\echo 'KOST-Zuordnung: alle Tests bestanden.'
