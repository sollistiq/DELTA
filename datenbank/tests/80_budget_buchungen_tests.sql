-- Budgetverantwortliche sehen die Buchungen ihrer eigenen Budgets (setzt 10, 20 und 70 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
-- weitere Konten und Buchungen wie aus einem Import (als Datenbank-Administrator)
insert into delta.konten (mandant_id, nr, name, bwa_position, kostenart) values
  ('00000000-0000-0000-0000-0000000000a1', '6000', 'Löhne', 'personal', null),
  ('00000000-0000-0000-0000-0000000000a1', '6325', 'Gas, Strom, Wasser', 'sonstige', 'energie'),
  ('00000000-0000-0000-0000-0000000000a1', '6600', 'Werbekosten', 'sonstige', 'mark')
on conflict do nothing;                                -- 6600 steht seit der Planung in Delta schon in den Musterdaten
insert into delta.buchungen (mandant_id, datum, beleg, konto, gegenkonto, text, partner, kost1, kost2, betrag) values
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-31', 'LO-10', '6000', '3720', 'Löhne Oktober Dreherei', null, '100', null, 61000),
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-15', 'ER-26-4414', '6325', '75758', 'Strom Abschlag', 'Stadtwerke Lennestadt', '100', null, 2370.09),
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-20', 'ER-26-5001', '6600', '71111', 'Anzeigen', 'Agentur Brinkmann', '500', null, 3200);
set role delta_app;
set search_path = delta, test, public;

select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Fertigung sieht Buchungen ihrer Kostenstellen, auch Kostenart ohne Budgetposition (Energie)', exists (select 1 from buchungen where beleg = 'ER-26-4414'));
select test.ok('… und die Buchungen ihres Projekts (KOST2)', exists (select 1 from buchungen where kost2 = '2602'));
select test.ok('Keine Lohnbuchungen, auch wenn sie KOST1 100 tragen', not exists (select 1 from buchungen where konto = '6000'));
select test.ok('Keine Buchungen fremder Budgets (KST 500)', not exists (select 1 from buchungen where kost1 = '500'));
select test.ok('Keine Buchungen ohne Kostenstelle (Umsatzerlöse)', not exists (select 1 from buchungen where kost1 is null and kost2 is null));
select test.ok('Keine Buchungen aus Jahren ohne Budget', not exists (select 1 from buchungen where datum < '2026-01-01'));
select test.ok('Summe der sichtbaren Buchungen = ausgegeben KST 100', (select sum(betrag) from buchungen where regexp_replace(kost1, '\D', '', 'g') = '100' and kost2 is null and extract(year from datum) = 2026) = (select ausgegeben from budget_stand where code = 'KST 100'));
select test.ok('Summe der sichtbaren Buchungen = ausgegeben KST 200', (select sum(betrag) from buchungen where regexp_replace(kost1, '\D', '', 'g') = '200' and kost2 is null) = (select ausgegeben from budget_stand where code = 'KST 200'));
select test.ok('Ändern bleibt gesperrt', test.scheitert($q$update buchungen set betrag = 0 where beleg = 'ER-26-4414'$q$) or (select betrag from buchungen where beleg = 'ER-26-4414') = 2370.09);

select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung mit Sonderrecht sieht weiterhin alle Buchungen, auch Löhne', exists (select 1 from buchungen where konto = '6000') and exists (select 1 from buchungen where kost1 is null));
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht keine Einzelbuchungen', (select count(*) from buchungen) = 0);
select test.als('00000000-0000-0000-0000-000000000001');
update budgets set verantwortlich = '00000000-0000-0000-0000-000000000003' where code = 'KST 100';
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Nach Wechsel der Verantwortung sind die Buchungen von KST 100 nicht mehr sichtbar', not exists (select 1 from buchungen where kost1 = '100' and kost2 is null and extract(year from datum) = 2026) and exists (select 1 from buchungen where kost1 = 'KST 200'));
select test.als('00000000-0000-0000-0000-000000000001');
update budgets set verantwortlich = '00000000-0000-0000-0000-000000000005' where code = 'KST 100';
reset role;
\echo 'Budgetbuchungen: alle Tests bestanden.'
