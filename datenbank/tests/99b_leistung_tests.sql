-- Teilplan Leistung und Mengen: Leistungen führen Erlös- und Materialkonten, KOST-Eingaben teilen die Summe; Betriebsdaten im Plan;
-- Formeln der Branchenkennzahlen je Mandant (setzt 10, 97, 98 und 99a voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;
-- Testplan 2029 und eine KOST-Eingabe auf dem Materialkonto (als Datenbank-Administrator)
insert into plaene (id, mandant_id, name, jahr, status) values
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'Leistung-Test 2029', 2029, 'entwurf');

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung: Planung bearbeiten
insert into planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert) values
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '', '', '2029-01-01', 99999),
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '100', '', '2029-01-01', 1000);
begin;
insert into plan_leistung (plan_id, mandant_id, vk_prozent, vk_ab, mat_prozent, mat_ab) values
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 10, 2, 20, 2);
insert into plan_leistungen (id, plan_id, mandant_id, bezeichnung, einheit, preis, pos) values
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'Drehteile', 'Stk', 10, 0);
insert into plan_leistung_erloese values
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '4400', 60, 0),
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '4401', 40, 1);
insert into plan_leistung_material (leistung_id, mandant_id, konto, art, wert) values
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '5100', 'einheit', 2.5);
insert into plan_leistung_mengen values
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '2029-01-01', 1000),
  ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '2029-02-01', 1001);
commit;
create temp table lm as select * from plan_leistung_monate('00000000-0000-0000-0000-0000000000f7');
select test.ok('Januar: Umsatz 1.000 Stk × 10 = 10.000, aufgeteilt 6.000 auf 4400 und 4.000 auf 4401',
  (select betrag from lm where monat = '2029-01-01' and konto = '4400') = 6000 and (select betrag from lm where monat = '2029-01-01' and konto = '4401') = 4000);
select test.ok('… Material je Einheit: 1.000 × 2,50 = 2.500 auf 5100', (select betrag from lm where monat = '2029-01-01' and konto = '5100') = 2500);
select test.ok('Februar: Verkaufspreise +10 % (1.001 × 11 = 11.011), Restcent auf das letzte Erlöskonto (6.606,60 + 4.404,40)',
  (select sum(betrag) from lm where monat = '2029-02-01' and art = 'erloes') = 11011 and (select betrag from lm where monat = '2029-02-01' and konto = '4400') = 6606.6);
select test.ok('… Materialpreise je Einheit +20 %: 1.001 × 3,00 = 3.003', (select betrag from lm where monat = '2029-02-01' and konto = '5100') = 3003);
select test.ok('Planwerte: Teilplan führt 4400 (Januar 6.000), die Eingabe „ohne KOST“ entfällt',
  (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '4400' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 6000
  and not exists (select 1 from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '4400' and herkunft = 'eingabe'));
select test.ok('… 5100 „ohne KOST“ = 2.500 − KOST-Eingabe 1.000 = 1.500; die KOST-Eingabe bleibt',
  (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '5100' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 1500
  and (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '5100' and kost1 = '100' and herkunft = 'eingabe') = 1000);
update planwerte set wert = 1200 where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '5100' and kost1 = '100' and monat = '2029-01-01' and herkunft = 'eingabe';
select test.ok('KOST-Eingabe 1.200: „ohne KOST“ folgt (1.300), Summe des Kontos bleibt 2.500',
  (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '5100' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 1300
  and (select sum(wert) from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '5100' and monat = '2029-01-01') = 2500);
select test.ok('Eingabe „ohne KOST“ auf einem Konto des Teilplans wird abgelehnt',
  test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '2029-03-01', 5)$q$, 'aus dem Teilplan'));
select test.ok('… Anpassung ohne Grund wird abgelehnt',
  test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft) values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '4400', '2029-03-01', 5, 'anpassung')$q$, 'Grund'));
select test.ok('Erlöse auf einem Materialkonto werden abgelehnt',
  test.scheitert($q$insert into plan_leistung_erloese values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '5100', 1, 2)$q$, 'kein Erlöskonto'));
select test.ok('Material auf einem Erlöskonto wird abgelehnt',
  test.scheitert($q$insert into plan_leistung_material (leistung_id, mandant_id, konto, art, wert) values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '4400', 'quote', 5)$q$, 'kein Materialkonto'));
begin;
set constraints all immediate;
select test.ok('Anteile der Erlöskonten müssen zusammen 100 % ergeben',
  test.scheitert($q$update plan_leistung_erloese set anteil = 50 where konto = '4400' and leistung_id = '00000000-0000-0000-0000-000000000b01'$q$, '100 %'));
rollback;
select test.ok('Menge außerhalb des Planjahres wird abgelehnt',
  test.scheitert($q$insert into plan_leistung_mengen values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a1', '2028-12-01', 5)$q$, 'Planjahr'));
select test.ok('Jede Änderung der Mengen steht im Verlauf', exists (select 1 from teilplan_verlauf where tabelle = 'plan_leistung_mengen' and schluessel = '00000000-0000-0000-0000-000000000b01:2029-01-01'));
-- Betriebsdaten im Plan: Menge einer Leistung aus einer Datenreihe (je Objekt bzw. Summe)
insert into plan_reihen values
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'gutmenge', 'Laserzuschnitt', '2029-01-01', 500),
  ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'gutmenge', 'Schweißerei', '2029-01-01', 300);
insert into plan_reihen_faktor values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'gutmenge', 'Laserzuschnitt', 0.975);
begin;
insert into plan_leistungen (id, plan_id, mandant_id, bezeichnung, einheit, preis, reihe, objekt, pos) values
  ('00000000-0000-0000-0000-000000000b02', '00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'Laserteile', 'Stk', 4, 'gutmenge', 'Laserzuschnitt', 1),
  ('00000000-0000-0000-0000-000000000b03', '00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'Alle Gutteile', 'Stk', 1, 'gutmenge', '', 2);
insert into plan_leistung_erloese values
  ('00000000-0000-0000-0000-000000000b02', '00000000-0000-0000-0000-0000000000a1', '4400', 100, 0),
  ('00000000-0000-0000-0000-000000000b03', '00000000-0000-0000-0000-0000000000a1', '4401', 100, 0);
commit;
select test.ok('Menge aus der Datenreihe: Laserzuschnitt 500 × 4 = 2.000, alle Objekte 800 × 1 = 800',
  (select betrag from plan_leistung_monate('00000000-0000-0000-0000-0000000000f7') where leistung_id = '00000000-0000-0000-0000-000000000b02' and monat = '2029-01-01') = 2000
  and (select betrag from plan_leistung_monate('00000000-0000-0000-0000-0000000000f7') where leistung_id = '00000000-0000-0000-0000-000000000b03' and monat = '2029-01-01') = 800);
select test.ok('… Planwert 4400 Januar = 6.000 + 2.000', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '4400' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 8000);
update plan_reihen set wert = 600 where plan_id = '00000000-0000-0000-0000-0000000000f7' and reihe = 'gutmenge' and objekt = 'Laserzuschnitt' and monat = '2029-01-01';
select test.ok('Datenreihe geändert (600): Planwert 4400 folgt (6.000 + 2.400)', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '4400' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 8400);
delete from plan_leistungen where id = '00000000-0000-0000-0000-000000000b03';
select test.ok('Leistung gelöscht: Konto 4401 Januar nur noch 4.000', (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f7' and konto = '4401' and kost1 = '' and monat = '2029-01-01' and herkunft = 'teilplan') = 4000);
-- Rechte: Fertigung plant nicht, sieht aber die Betriebsdaten der Grundlage (Soll der Branchenkennzahlen)
reset role;
update zugriffe set stufe = 0 where benutzer_id = '00000000-0000-0000-0000-000000000005' and funktion = 'liquiditaet';   -- aus 20: Rolle wie ausgeliefert
set role delta_app;
select test.als('00000000-0000-0000-0000-000000000005');   -- Fertigungsleitung: Betriebskennzahlen, keine Planung
select test.ok('Fertigung legt keine Leistung an', test.scheitert($q$insert into plan_leistungen (plan_id, mandant_id, bezeichnung, preis) values ('00000000-0000-0000-0000-0000000000f7', '00000000-0000-0000-0000-0000000000a1', 'X', 1)$q$));
select test.ok('… sieht weder Leistungen noch Betriebsdaten eines Plans, der nicht Grundlage ist', (select count(*) from plan_leistungen) = 0 and (select count(*) from plan_reihen) = 0);
reset role;
update plaene set grundlage = true where id = '00000000-0000-0000-0000-0000000000f7';
set role delta_app;
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('… sieht die Betriebsdaten der Grundlage (Soll), nicht die Leistungen', (select count(*) from plan_reihen where plan_id = '00000000-0000-0000-0000-0000000000f7') = 2 and (select count(*) from plan_leistungen) = 0);
-- Freigegebener Plan: Änderung nur mit Grund
reset role;
update zugriffe set stufe = 1 where benutzer_id = '00000000-0000-0000-0000-000000000005' and funktion = 'liquiditaet';
update plaene set status = 'freigegeben' where id = '00000000-0000-0000-0000-0000000000f7';
set role delta_app;
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Freigegebener Plan: Mengen nicht änderbar', (select count(*) from plan_leistung_mengen where leistung_id = '00000000-0000-0000-0000-000000000b01') = 2
  and not test.scheitert($q$update plan_leistung_mengen set menge = 1 where leistung_id = '00000000-0000-0000-0000-000000000b01'$q$)
  and (select count(*) from plan_leistung_mengen where leistung_id = '00000000-0000-0000-0000-000000000b01' and menge = 1) = 0);
-- Formeln der Branchenkennzahlen je Mandant
select test.ok('Geschäftsführung ändert keine Formel', test.scheitert($q$insert into kennzahl_formeln (mandant_id, kennzahl, aktion, bezeichnung, formel, nachkommastellen, richtung, ziel_von, ziel_bis, grund) values ('00000000-0000-0000-0000-0000000000a1', 'aus', 'geaendert', 'Ausschussquote', '(menge - gutmenge) / menge * 100', 1, -1, 0, 2.5, 'Test')$q$));
select test.als('00000000-0000-0000-0000-000000000002');   -- Beraterin
insert into kennzahl_formeln (mandant_id, kennzahl, aktion, bezeichnung, formel, worte, einheit, nachkommastellen, richtung, ziel_von, ziel_bis, grund) values
  ('00000000-0000-0000-0000-0000000000a1', 'aus', 'geaendert', 'Ausschussquote', '(menge - gutmenge) / menge * 100 + 0.5', 'mit Nacharbeit', ' %', 1, -1, 0, 2.5, 'Nacharbeit mitzählen');
select test.ok('Beraterin passt die Formel an; gültig ist die neue Formel',
  (select formel from kennzahl_formeln_gueltig where mandant_id = '00000000-0000-0000-0000-0000000000a1' and kennzahl = 'aus') = '(menge - gutmenge) / menge * 100 + 0.5');
select test.ok('Formel nur mit Zeichen des Parsers', test.scheitert($q$insert into kennzahl_formeln (mandant_id, kennzahl, aktion, bezeichnung, formel, nachkommastellen, richtung, ziel_von, ziel_bis, grund) values ('00000000-0000-0000-0000-0000000000a1', 'aus', 'geaendert', 'X', 'menge $ 2', 1, -1, 0, 1, 'Test')$q$));
select test.ok('… Grund ist Pflicht', test.scheitert($q$insert into kennzahl_formeln (mandant_id, kennzahl, aktion, grund) values ('00000000-0000-0000-0000-0000000000a1', 'aus', 'paket', '')$q$));
select test.ok('… nur fortschreibbar', test.scheitert($q$update kennzahl_formeln set grund = 'x' where kennzahl = 'aus'$q$));
insert into kennzahl_formeln (mandant_id, kennzahl, aktion, grund) values ('00000000-0000-0000-0000-0000000000a1', 'aus', 'paket', 'zurück zum Paket');
select test.ok('Zurück zur Formel des Pakets: jüngster Eintrag gilt', (select aktion from kennzahl_formeln_gueltig where mandant_id = '00000000-0000-0000-0000-0000000000a1' and kennzahl = 'aus') = 'paket');
select test.als('00000000-0000-0000-0000-000000000007');   -- Benutzerin eines anderen Mandanten
select test.ok('Andere Mandanten sehen die Formeln nicht', (select count(*) from kennzahl_formeln) = 0);
select test.als('00000000-0000-0000-0000-000000000005');   -- Fertigungsleitung: Betriebskennzahlen
select test.ok('Fertigungsleitung liest die Formeln (Betriebskennzahlen)', (select count(*) from kennzahl_formeln) = 2);
reset role;
\echo 'Leistung und Mengen: alle Tests bestanden.'
