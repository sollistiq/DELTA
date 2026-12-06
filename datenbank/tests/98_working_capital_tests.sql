-- Teilplan Working Capital: Laufzeiten führen Forderungen, Vorräte und Verbindlichkeiten; Zahlungen folgen (setzt 10, 90, 95 und 97 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;
-- Bestandskonten des Working Capital, ein Erlöskonto ohne Satz, SuSa November und Dezember 2026, zwei Testpläne (als Datenbank-Administrator)
insert into konten (mandant_id, nr, name, bwa_position, working_capital) values
  ('00000000-0000-0000-0000-0000000000a1', '1200', 'Forderungen aus Lieferungen und Leistungen', null, 'forderungen'),
  ('00000000-0000-0000-0000-0000000000a1', '1000', 'Roh-, Hilfs- und Betriebsstoffe', null, 'vorraete'),
  ('00000000-0000-0000-0000-0000000000a1', '3300', 'Verbindlichkeiten aus Lieferungen und Leistungen', null, 'verbindlichkeiten'),
  ('00000000-0000-0000-0000-0000000000a1', '4401', 'Erlöse Sonderfall', 'umsatz', null);
insert into salden values
  ('00000000-0000-0000-0000-0000000000a1', '4400', '2026-11-01', -100000, null), ('00000000-0000-0000-0000-0000000000a1', '4400', '2026-12-01', -100000, null),
  ('00000000-0000-0000-0000-0000000000a1', '5100', '2026-11-01', 50000, null),   ('00000000-0000-0000-0000-0000000000a1', '5100', '2026-12-01', 50000, null),
  ('00000000-0000-0000-0000-0000000000a1', '1200', '2026-12-01', 300000, null),  ('00000000-0000-0000-0000-0000000000a1', '1000', '2026-12-01', 100000, null),
  ('00000000-0000-0000-0000-0000000000a1', '3300', '2026-12-01', -40000, null);
insert into plaene (id, mandant_id, name, jahr, status) values
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'WC-Test 2027', 2027, 'entwurf'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'WC-Test 2028', 2028, 'entwurf');

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung: Planung bearbeiten
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '2027-01-01', 100000),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '2027-02-01', 100000),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '2027-01-01', 50000),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '2027-02-01', 50000);
insert into plan_laufzeiten values
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2027-01-01', 73),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'vorraete', '2027-01-01', 73),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'verbindlichkeiten', '2027-01-01', 36.5),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2027-02-01', 36.5),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'vorraete', '2027-02-01', 73),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'verbindlichkeiten', '2027-02-01', 36.5);
create temp table wc as select * from plan_working_capital('00000000-0000-0000-0000-0000000000f3');
select test.ok('Januar: Umsatz brutto 119.000 (4400 zu 19 %), Forderungen = 3 × 119.000 × 73 / 91,25 = 285.600',
  (select umsatz_brutto = 119000 and forderungen = 285600 and luecke is null from wc where monat = '2027-01-01'));
select test.ok('… Einzahlungen von Kunden = 119.000 + Anfangsbestand laut SuSa 300.000 − 285.600 = 133.400', (select einzahlungen_kunden from wc where monat = '2027-01-01') = 133400);
select test.ok('Vorräte = 150.000 × 0,8 = 120.000, Einkauf = 50.000 + 120.000 − 100.000 = 70.000', (select vorraete = 120000 and einkauf = 70000 from wc where monat = '2027-01-01'));
select test.ok('Auszahlungen an Lieferanten = 59.500 + 20.000 × 1,19 + 40.000 − 71.400 = 51.900', (select verbindlichkeiten = 71400 and auszahlungen_lieferanten = 51900 from wc where monat = '2027-01-01'));
select test.ok('Februar: Debitorenlaufzeit 36,5 Tage halbiert die Forderungen auf 142.800, Einzahlungen 261.800', (select forderungen = 142800 and einzahlungen_kunden = 261800 from wc where monat = '2027-02-01'));
select test.ok('… Vorräte unverändert, Verbindlichkeiten gleich: Lieferanten erhalten den Materialaufwand brutto 59.500', (select einkauf = 50000 and verbindlichkeiten = 71400 and auszahlungen_lieferanten = 59500 from wc where monat = '2027-02-01'));
select test.ok('März ohne Laufzeiten: kein Wert, die Lücke ist benannt', (select forderungen is null and luecke like '%Debitorenlaufzeit fehlt%' from wc where monat = '2027-03-01'));
-- Umsatzsteuersatz fehlt: kein Bruttowert, keine Forderung, Konto genannt
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4401', '2027-02-01', 1000);
select test.ok('Konto ohne Umsatzsteuersatz: Februar ohne Forderungen, Lücke nennt Konto 4401',
  (select forderungen is null and einzahlungen_kunden is null and luecke like '%Umsatzsteuersatz fehlt: 4401%' from plan_working_capital('00000000-0000-0000-0000-0000000000f3') where monat = '2027-02-01'));
select test.ok('… Vorräte und Verbindlichkeiten rechnet Delta trotzdem', (select vorraete = 120000 and verbindlichkeiten = 71400 from plan_working_capital('00000000-0000-0000-0000-0000000000f3') where monat = '2027-02-01'));
delete from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f3' and konto = '4401';
-- Verlauf, Prüfungen
select test.ok('Verlauf: jede Laufzeit steht in teilplan_verlauf', (select count(*) from teilplan_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f3' and tabelle = 'plan_laufzeiten') = 6);
update plan_laufzeiten set tage = 50 where plan_id = '00000000-0000-0000-0000-0000000000f3' and art = 'forderungen' and monat = '2027-02-01';
select test.ok('… Änderung mit alt und neu', exists (select 1 from teilplan_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f3' and schluessel = 'forderungen:2027-02-01' and (alt ->> 'tage')::numeric = 36.5 and (neu ->> 'tage')::numeric = 50));
select test.ok('Monat außerhalb des Planjahres wird abgelehnt', test.scheitert($q$insert into plan_laufzeiten values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2026-12-01', 40)$q$));
select test.ok('Laufzeit über 365 Tage wird abgelehnt', test.scheitert($q$insert into plan_laufzeiten values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2027-04-01', 400)$q$));
select test.ok('Freigegebener Plan: keine Laufzeiten, auch nicht mit Grund', test.scheitert($q$select set_config('delta.grund', 'Test', true); insert into plan_laufzeiten values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2026-12-01', 40)$q$));
-- Vorjahr noch nicht in der SuSa: Anfangsbestand und Vormonate aus der Hochrechnung der Anwendung, sonst benannte Lücke
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '2028-01-01', 100000),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '2028-01-01', 50000);
insert into plan_laufzeiten values
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2028-01-01', 73),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'vorraete', '2028-01-01', 73),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000a1', 'verbindlichkeiten', '2028-01-01', 73);
select test.ok('Ohne SuSa und Hochrechnung: Lücke benannt, kein Wert geschätzt',
  (select forderungen is null and luecke like '%Umsatz der Vormonate fehlt%' and luecke like '%Anfangsbestand 31.12. fehlt%' from plan_working_capital('00000000-0000-0000-0000-0000000000f4') where monat = '2028-01-01'));
select test.ok('Mit Hochrechnung der Anwendung: Forderungen 285.600, Einzahlungen 133.400',
  (select forderungen = 285600 and einzahlungen_kunden = 133400 and luecke is null from plan_working_capital('00000000-0000-0000-0000-0000000000f4',
    '{"forderungen": 300000, "vorraete": 200000, "verbindlichkeiten": 40000, "umsatz_brutto": {"2027-11-01": 119000, "2027-12-01": 119000}, "materialaufwand": {"2027-11-01": 50000, "2027-12-01": 50000}, "materialaufwand_brutto": {"2027-11-01": 59500, "2027-12-01": 59500}}') where monat = '2028-01-01'));
-- Rechte
select test.als('00000000-0000-0000-0000-000000000005');   -- Fertigung: kein Recht Planung
select test.ok('Fertigung legt keine Laufzeit an', test.scheitert($q$insert into plan_laufzeiten values ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000a1', 'forderungen', '2027-05-01', 40)$q$));
select test.als('00000000-0000-0000-0000-000000000009');   -- Bereichsleitung (aus 95)
select test.ok('Bereichsleitung sieht keine Laufzeiten und kein Working Capital', (select count(*) from plan_laufzeiten) = 0 and (select count(*) from plan_working_capital('00000000-0000-0000-0000-0000000000f3')) = 0);
select test.ok('… auch nicht über die Hilfsfunktion je Monat', (select netto is null from plan_wc_monat('00000000-0000-0000-0000-0000000000f3', '2026-11-01', 'umsatz')));
reset role;
\echo 'Working Capital: alle Tests bestanden.'
