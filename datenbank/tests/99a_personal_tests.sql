-- Teilplan Personal: Stellen führen Löhne, Gehälter und Nebenkosten; Lohnsteuer im Folgemonat; Sätze mit Verlauf (setzt 10, 95 und 97 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;
-- Wie test.scheitert, prüft zusätzlich, dass die Meldung den erwarteten Text enthält
create or replace function test.scheitert(sql text, muster text) returns boolean language plpgsql as $$
begin
  execute sql; return false;
exception when others then return sqlerrm like '%' || muster || '%';
end $$;
-- Personalkonten mit Kontozuordnung, SuSa Oktober und Dezember 2026, Testpläne 2027 und 2028 (als Datenbank-Administrator)
update konten set plan_aus = 'loehne' where mandant_id = '00000000-0000-0000-0000-0000000000a1' and nr = '6000';   -- Lohnkonto aus 80
insert into konten (mandant_id, nr, name, bwa_position, plan_aus) values
  ('00000000-0000-0000-0000-0000000000a1', '6020', 'Gehälter', 'personal', 'gehaelter'),
  ('00000000-0000-0000-0000-0000000000a1', '6110', 'Gesetzliche soziale Aufwendungen', 'personal', 'sozialversicherung'),
  ('00000000-0000-0000-0000-0000000000a1', '6130', 'Beiträge Berufsgenossenschaft', 'personal', 'berufsgenossenschaft');
insert into salden values
  ('00000000-0000-0000-0000-0000000000a1', '6110', '2026-10-01', 9000, null), ('00000000-0000-0000-0000-0000000000a1', '6130', '2026-10-01', 1000, null),
  ('00000000-0000-0000-0000-0000000000a1', '6000', '2026-12-01', 50000, null), ('00000000-0000-0000-0000-0000000000a1', '6020', '2026-12-01', 30000, null);
insert into plaene (id, mandant_id, name, jahr, status) values
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Personal-Test 2027', 2027, 'entwurf'),
  ('00000000-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-0000000000a1', 'Personal-Test 2028', 2028, 'entwurf');

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung: Planung bearbeiten, Stammdaten nur lesen
select test.ok('Ohne Nebenkostensatz kein Teilplan Personal (Lücke benannt)',
  test.scheitert($q$insert into plan_personal (plan_id, mandant_id) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1')$q$, 'nicht festgelegt'));
select test.ok('Geschäftsführung legt keine Sätze fest (Stammdaten nur lesen)',
  test.scheitert($q$insert into personal_saetze (mandant_id, art, satz) values ('00000000-0000-0000-0000-0000000000a1', 'nebenkosten', 20)$q$));

select test.als('00000000-0000-0000-0000-000000000002');   -- Beraterin: Stammdaten bearbeiten
insert into personal_saetze (mandant_id, art, satz, grund) values
  ('00000000-0000-0000-0000-0000000000a1', 'nebenkosten', 20, 'Lohnabrechnung Oktober'),
  ('00000000-0000-0000-0000-0000000000a1', 'sv_arbeitnehmer', 20, null),
  ('00000000-0000-0000-0000-0000000000a1', 'lohnsteuer', 15, null);
select test.ok('Sätze festgelegt: Nebenkosten 20 %, Abzüge 20 % und 15 %',
  personal_satz('00000000-0000-0000-0000-0000000000a1', 'nebenkosten') = 20 and personal_satz('00000000-0000-0000-0000-0000000000a1', 'lohnsteuer') = 15);
select test.ok('Sätze sind nur fortschreibbar',
  test.scheitert($q$update personal_saetze set satz = 1 where mandant_id = '00000000-0000-0000-0000-0000000000a1'$q$));

select test.als('00000000-0000-0000-0000-000000000003');
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'personal', '6000', '2027-01-01', 12345);
insert into plan_personal (plan_id, mandant_id) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1');
select test.ok('Einrichten: Sätze des Mandanten übernommen, BG-Anteil 10 % laut SuSa (1.000 von 10.000)',
  (select nebenkosten = 20 and sv_arbeitnehmer = 20 and lohnsteuer = 15 and bg_anteil = 0.1 from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f5'));
select test.ok('… bisherige Eingabe auf dem Lohnkonto entfällt (der Teilplan führt es)',
  not exists (select 1 from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f5' and konto = '6000' and herkunft = 'eingabe'));
insert into plan_stellen (id, plan_id, mandant_id, bezeichnung, konto, kost1, gehalt, weihnachtsgeld_prozent, weihnachtsgeld_monat) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Fertigung', '6000', '100', 3000, 50, 11),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Geschäftsführung', '6020', '', 5000, 0, 11);
insert into plan_stellen_koepfe values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2027-01-01', 10),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2027-04-01', 10),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2027-11-01', 10),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '2027-01-01', 2);
create temp table pm as select * from plan_personal_monate('00000000-0000-0000-0000-0000000000f5');
select test.ok('Januar: Löhne KOST1 100 = 10 Köpfe × 3.000 = 30.000, Gehälter = 2 × 5.000 = 10.000',
  (select betrag from pm where monat = '2027-01-01' and konto = '6000' and kost1 = '100') = 30000 and (select betrag from pm where monat = '2027-01-01' and konto = '6020' and kost1 = '') = 10000);
select test.ok('… Nebenkosten je KOST1: 30.000 × 20 % = 6.000, davon BG 600 (6130) und 5.400 Sozialversicherung (6110)',
  (select betrag from pm where monat = '2027-01-01' and konto = '6110' and kost1 = '100') = 5400 and (select betrag from pm where monat = '2027-01-01' and konto = '6130' and kost1 = '100') = 600);
select test.ok('November: Weihnachtsgeld 50 % → Brutto 30.000 + 15.000 = 45.000',
  (select betrag from pm where monat = '2027-11-01' and konto = '6000') = 45000);
select test.ok('Planwerte aus dem Teilplan geschrieben (Herkunft teilplan, Zeile personal)',
  (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f5' and konto = '6000' and kost1 = '100' and monat = '2027-01-01' and herkunft = 'teilplan' and zeile = 'personal') = 30000);
update plan_personal set tarif_prozent = 10, tarif_ab = 4 where plan_id = '00000000-0000-0000-0000-0000000000f5';
select test.ok('Tariferhöhung 10 % ab April: April 10 × 3.300 = 33.000, Januar unverändert 30.000',
  (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f5' and konto = '6000' and monat = '2027-04-01' and herkunft = 'teilplan') = 33000
  and (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f5' and konto = '6000' and monat = '2027-01-01' and herkunft = 'teilplan') = 30000);
create temp table pl as select * from plan_personal_liquiditaet('00000000-0000-0000-0000-0000000000f5');
select test.ok('Januar Liquidität: netto 40.000 − 8.000 − 6.000 = 26.000; Sozialabgaben 8.000 + 8.000 + Lohnsteuer Dezember laut SuSa 80.000 × 15 % = 28.000',
  (select nettoloehne = 26000 and lohnsteuer_vormonat = 12000 and sozialabgaben = 28000 and luecke is null from pl where monat = '2027-01-01'));
select test.ok('Februar ohne Köpfe: nur die Lohnsteuer des Januars 6.000', (select sozialabgaben from pl where monat = '2027-02-01') = 6000);
-- Gesperrt: Eingabe auf geführten Konten, Anpassung nur mit Grund
select test.ok('Eingabe auf dem Lohnkonto wird abgelehnt (Teilplan führt)',
  test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'personal', '6000', '2027-02-01', 1)$q$, 'Teilplan'));
select test.ok('Anpassung ohne Grund wird abgelehnt',
  test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'personal', '6000', '2027-02-01', 1500, 'anpassung')$q$, 'Grund'));
select set_config('delta.grund', 'Einmalzahlung Inflationsausgleich', false);
insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'personal', '6000', '2027-02-01', 1500, 'anpassung');
select set_config('delta.grund', '', false);
select test.ok('… mit Grund angenommen und im Verlauf', exists (select 1 from planwerte_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f5' and herkunft = 'anpassung' and grund = 'Einmalzahlung Inflationsausgleich'));
select test.ok('Ohne Teilplan Personal bleibt das Lohnkonto eine Eingabe (Plan 2028)',
  test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-0000000000a1', 'personal', '6000', '2028-01-01', 1)$q$) = false);
select test.ok('Stelle auf einem Konto ohne Kontozuordnung wird abgelehnt',
  test.scheitert($q$insert into plan_stellen (plan_id, mandant_id, bezeichnung, konto, gehalt) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Falsch', '4400', 1000)$q$, 'Lohn- oder Gehaltskonto'));
select test.ok('Köpfe außerhalb des Planjahres werden abgelehnt',
  test.scheitert($q$insert into plan_stellen_koepfe values ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '2026-12-01', 5)$q$, 'Planjahr'));
select test.ok('Jede Änderung der Köpfe steht im Verlauf', exists (select 1 from teilplan_verlauf where tabelle = 'plan_stellen_koepfe' and schluessel = '00000000-0000-0000-0000-0000000000c1:2027-01-01'));
-- Neue Sätze wirken auf Entwürfe, nicht auf freigegebene Pläne
reset role;
insert into plan_personal (plan_id, mandant_id) values ('00000000-0000-0000-0000-0000000000f6', '00000000-0000-0000-0000-0000000000a1');
update plaene set status = 'freigegeben' where id = '00000000-0000-0000-0000-0000000000f6';
set role delta_app;
select test.als('00000000-0000-0000-0000-000000000002');
insert into personal_saetze (mandant_id, art, satz, grund) values ('00000000-0000-0000-0000-0000000000a1', 'nebenkosten', 25, 'neue Umlagen');
select test.ok('Neuer Nebenkostensatz 25 % im Entwurf: Januar KOST1 100 = 7.500 (6.750 + 750)',
  (select nebenkosten from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f5') = 25
  and (select wert from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f5' and konto = '6110' and kost1 = '100' and monat = '2027-01-01' and herkunft = 'teilplan') = 6750);
select test.ok('… freigegebener Plan behält 20 %', (select nebenkosten from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f6') = 20);
-- Gehälter einzelner Personen: Stelle mit weniger als drei Köpfen nur mit Sonderrecht „gehalt“
select test.als('00000000-0000-0000-0000-000000000004');   -- Buchhaltung: liest die Planung über die Liquidität, ohne Sonderrecht „gehalt“
select test.ok('Buchhaltung sieht die Stelle mit 10 Köpfen, nicht die Geschäftsführung (2 Köpfe)',
  (select count(*) from plan_stellen where plan_id = '00000000-0000-0000-0000-0000000000f5') = 1 and exists (select 1 from plan_stellen where bezeichnung = 'Fertigung'));
select test.ok('… Planwerte je Konto bleiben lesbar (wie in der BWA)', (select count(*) from plan_personal_monate('00000000-0000-0000-0000-0000000000f5')) > 0);
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung (Sonderrecht „gehalt“) sieht beide Stellen', (select count(*) from plan_stellen where plan_id = '00000000-0000-0000-0000-0000000000f5') = 2);
select test.als('00000000-0000-0000-0000-000000000005');   -- Fertigung: kein Recht Planung
select test.ok('Fertigung legt keine Stelle an', test.scheitert($q$insert into plan_stellen (plan_id, mandant_id, bezeichnung, konto, gehalt) values ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'X', '6000', 1000)$q$));
select test.als('00000000-0000-0000-0000-000000000009');   -- Bereichsleitung (aus 95)
select test.ok('Bereichsleitung sieht keinen Teilplan Personal', (select count(*) from plan_stellen) = 0 and (select count(*) from plan_personal_liquiditaet('00000000-0000-0000-0000-0000000000f5')) = 0);
reset role;
\echo 'Personal: alle Tests bestanden.'
