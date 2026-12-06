-- Teilpläne Investitionen und Finanzierung: berechnete Planwerte, Anpassung mit Grund, Budget = Plan (setzt 10, 20, 95 und 96 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;
-- Konten, die die berechneten Werte aufnehmen, und ein Anlagekonto mit Kostenart (als Datenbank-Administrator)
insert into konten (mandant_id, nr, name, bwa_position, kostenart, plan_aus) values
  ('00000000-0000-0000-0000-0000000000a1', '6220', 'Abschreibungen auf Sachanlagen', 'abschreibungen', null, 'abschreibung'),
  ('00000000-0000-0000-0000-0000000000a1', '6200', 'Abschreibungen auf immaterielle Vermögensgegenstände', 'abschreibungen', null, 'abschreibung_immateriell'),
  ('00000000-0000-0000-0000-0000000000a1', '7310', 'Zinsaufwand Darlehen', 'zinsen', null, 'zinsen'),
  ('00000000-0000-0000-0000-0000000000a1', '0440', 'Maschinen', null, 'invest', null);
select test.ok('Je Mandant nur ein Konto je berechneter Größe', test.scheitert($q$insert into konten (mandant_id, nr, name, plan_aus) values ('00000000-0000-0000-0000-0000000000a1', '6221', 'Doppelt', 'abschreibung')$q$));

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung: Planung und Budgets bearbeiten, „Alle Budgets sehen“
-- Investitionsplan im Entwurf (Forecast Q4)
insert into plan_anlagen (id, plan_id, mandant_id, bezeichnung, konto, nutzungsdauer_monate) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Testanlage', '0440', 120);
insert into plan_anlagen_zugaenge values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2026-06-01', 120000);
select test.ok('Zugang Juni 120.000, 10 Jahre → Abschreibung 6220 Juni bis Dezember je 1.000',
  (select count(*) = 7 and min(wert) = 1000 and max(wert) = 1000 and min(monat) = '2026-06-01' from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f2' and konto = '6220' and herkunft = 'teilplan'));
select test.ok('… und der Zugang steht je Anlagekonto im Plan (Zeile investition)', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f2' and konto = '0440' and zeile = 'investition') = 120000);
select test.ok('Berechnete Planwerte lassen sich nicht direkt ändern', test.scheitert($q$update planwerte set wert = 0 where plan_id = '00000000-0000-0000-0000-0000000000f2' and herkunft = 'teilplan'$q$));
select test.ok('Eingabe auf einem berechneten Konto wird abgelehnt', test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'abschreibungen', '6220', '2026-03-01', 5)$q$));
select test.ok('Anpassung ohne Grund wird abgelehnt', test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'abschreibungen', '6220', '2026-03-01', 5000, 'anpassung')$q$));
select set_config('delta.grund', 'Sonderabschreibung Halle 2', false);
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'abschreibungen', '6220', '2026-03-01', 5000, 'anpassung');
select test.ok('… mit Grund angelegt, im Verlauf mit Grund', exists (select 1 from planwerte_verlauf where konto = '6220' and herkunft = 'anpassung' and neu = 5000 and grund = 'Sonderabschreibung Halle 2'));
select set_config('delta.grund', '', false);
-- Finanzierungsplan
insert into plan_darlehen (plan_id, mandant_id, bezeichnung, bank, art, betrag, auszahlung, zins_prozent, tilgung_monat) values
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Testdarlehen', 'Testbank', 'raten', 300000, '2026-07-01', 6, 0);
select test.ok('Darlehen 300.000 ab Juli zu 6 % → Zinsen 7310 Juli 1.500', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f2' and konto = '7310' and monat = '2026-07-01' and herkunft = 'teilplan') = 1500);
select test.ok('… im Juni noch keine Zinsen', coalesce((select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f2' and konto = '7310' and monat = '2026-06-01' and herkunft = 'teilplan'), 0) = 0);
insert into plan_darlehen (plan_id, mandant_id, bezeichnung, art, betrag, zins_prozent, rate_monat) values
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Annuität Bestand', 'annuitaet', 200000, 5, 3774.25);
select test.ok('Annuität 200.000 zu 5 %, Rate 3.774,25: Januar 833,33 Zinsen und 2.940,92 Tilgung',
  exists (select 1 from plan_darlehen_monate('00000000-0000-0000-0000-0000000000f2') x join plan_darlehen d on d.id = x.darlehen_id where d.bezeichnung = 'Annuität Bestand' and x.monat = '2026-01-01' and x.zinsen = 833.33 and x.tilgung = 2940.92));
insert into plan_teilwerte values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'zinsen_sonst', '', '2026-01-01', 400);
select test.ok('Zinsen 7310 Januar = Annuität 833,33 + sonstige Zinsen 400', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f2' and konto = '7310' and monat = '2026-01-01' and herkunft = 'teilplan') = 1233.33);
select test.ok('Liquidität: Investition Juni 120.000, Auszahlung Juli 300.000', (select investitionen = 120000 from plan_teilplan_liquiditaet('00000000-0000-0000-0000-0000000000f2') where monat = '2026-06-01') and (select darlehensauszahlungen = 300000 from plan_teilplan_liquiditaet('00000000-0000-0000-0000-0000000000f2') where monat = '2026-07-01'));
select test.ok('Monat außerhalb des Planjahres wird abgelehnt', test.scheitert($q$insert into plan_anlagen_zugaenge values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2027-01-01', 1)$q$));
select test.ok('Verlauf der Teilpläne: Anlage, Zugang und Darlehen erfasst', (select count(*) from teilplan_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f2') >= 5);
-- Freigegebene Grundlage (Budget 2026): nur Investitionsbudgets (Anlagen mit KOST), nur mit Grund
select test.ok('Freigegebener Plan: Anlage ohne KOST wird abgelehnt', test.scheitert($q$insert into plan_anlagen (plan_id, mandant_id, bezeichnung, konto, nutzungsdauer_monate) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Ohne KOST', '0440', 60)$q$));
select test.ok('Investitionsbudget nach Freigabe ohne Grund wird abgelehnt', test.scheitert($q$insert into plan_anlagen (plan_id, mandant_id, bezeichnung, konto, nutzungsdauer_monate, kost1) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Drehmaschine', '0440', 120, '100')$q$));
select set_config('delta.grund', 'Ersatz Drehmaschine', false);
insert into plan_anlagen (id, plan_id, mandant_id, bezeichnung, konto, nutzungsdauer_monate, kost1) values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Drehmaschine', '0440', 120, '100');
insert into plan_anlagen_zugaenge values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '2026-11-01', 25000);
select set_config('delta.grund', '', false);
select test.ok('Budget = Plan: KST 100 = 620.000 + Investitionsbudget 25.000', (select budget from budget_stand where code = 'KST 100') = 645000);
select test.ok('… und die Abschreibung der Grundlage folgt (November und Dezember)', (select count(*) from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f1' and konto = '6220' and herkunft = 'teilplan') = 2);
select test.ok('Verlauf: Investitionsbudget nach Freigabe mit Grund', exists (select 1 from teilplan_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f1' and nach_freigabe and grund = 'Ersatz Drehmaschine'));
-- Bereichsleitung (aus 95): kein Recht Planung
select test.als('00000000-0000-0000-0000-000000000009');
select test.ok('Bereichsleitung sieht keine Teilpläne', (select count(*) from plan_darlehen) = 0 and (select count(*) from plan_anlagen) = 0);
select test.ok('… und legt keine Anlage an', test.scheitert($q$insert into plan_anlagen (plan_id, mandant_id, bezeichnung, konto, nutzungsdauer_monate, kost1) values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'X', '0440', 60, '500')$q$));
reset role;
\echo 'Teilpläne: alle Tests bestanden.'
