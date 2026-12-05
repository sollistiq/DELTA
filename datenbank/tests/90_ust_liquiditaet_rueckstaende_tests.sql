-- Umsatzsteuer je Konto, Mindestliquidität und Rückstände mit Verzugsdauer (setzt 10, 20 und 50 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

-- ---------------------------------------------------------------------
-- 1. Umsatzsteuersatz je Konto
-- ---------------------------------------------------------------------
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Kontenrahmen: Erlöse 19 % (4400) haben 19 %', steuersatz('00000000-0000-0000-0000-0000000000a1', '4400') = 19);
select test.ok('Kontenrahmen: innergemeinschaftliche Lieferung (4125) und § 13b (4337) haben 0 %', steuersatz('00000000-0000-0000-0000-0000000000a1', '4125') = 0 and steuersatz('00000000-0000-0000-0000-0000000000a1', '4337') = 0);
select test.ok('Konto ohne festen Satz: unbekannt, kein Mischsatz', steuersatz('00000000-0000-0000-0000-0000000000a1', '5100') is null);

select test.als('00000000-0000-0000-0000-000000000004');  -- Buchhaltung: Daten und Import bearbeiten
insert into konten_steuersatz (mandant_id, konto, satz, grund) values ('00000000-0000-0000-0000-0000000000a1', '5100', 19, 'Steuerschlüssel laut Buchhaltung');
select test.ok('Buchhaltung legt den Satz für 5100 fest', steuersatz('00000000-0000-0000-0000-0000000000a1', '5100') = 19);
insert into konten_steuersatz (mandant_id, konto, satz, grund) values ('00000000-0000-0000-0000-0000000000a1', '4400', 20, 'Test: Festlegung vor Kontenrahmen');
select test.ok('Festlegung geht dem Kontenrahmen vor', steuersatz('00000000-0000-0000-0000-0000000000a1', '4400') = 20);
insert into konten_steuersatz (mandant_id, konto, satz, grund) values ('00000000-0000-0000-0000-0000000000a1', '4400', 19, 'Test: zurück auf 19 %');
select test.ok('Der jüngste Eintrag gilt, der Verlauf bleibt', steuersatz('00000000-0000-0000-0000-0000000000a1', '4400') = 19 and (select count(*) from konten_steuersatz where konto = '4400') = 2);
select test.ok('Erfasst von wird gesetzt', (select bool_and(erfasst_von = '00000000-0000-0000-0000-000000000004') from konten_steuersatz));
select test.ok('Festlegungen lassen sich nicht ändern', test.scheitert($q$update konten_steuersatz set satz = 7 where konto = '5100'$q$) or not exists (select 1 from konten_steuersatz where satz = 7));
select test.ok('Festlegungen lassen sich nicht löschen', test.scheitert($q$delete from konten_steuersatz where konto = '5100'$q$) or exists (select 1 from konten_steuersatz where konto = '5100'));
select test.ok('Satz ab 100 % wird abgewiesen', test.scheitert($q$insert into konten_steuersatz (mandant_id, konto, satz) values ('00000000-0000-0000-0000-0000000000a1', '5190', 119)$q$));
select test.ok('Eintrag im Namen eines anderen wird abgewiesen', test.scheitert($q$insert into konten_steuersatz (mandant_id, konto, satz, erfasst_von) values ('00000000-0000-0000-0000-0000000000a1', '5190', 19, '00000000-0000-0000-0000-000000000002')$q$));

select test.als('00000000-0000-0000-0000-000000000003');  -- Geschäftsführung: Daten nur lesen
select test.ok('Geschäftsführung (Daten lesen) kann keinen Satz festlegen', test.scheitert($q$insert into konten_steuersatz (mandant_id, konto, satz) values ('00000000-0000-0000-0000-0000000000a1', '5190', 19)$q$));
select test.ok('… sieht aber die Festlegungen', (select count(*) from konten_steuersatz) = 3);
select test.als('00000000-0000-0000-0000-000000000005');  -- Fertigung
select test.ok('Fertigung kann keinen Satz festlegen', test.scheitert($q$insert into konten_steuersatz (mandant_id, konto, satz) values ('00000000-0000-0000-0000-0000000000a1', '5190', 19)$q$));
select test.als('00000000-0000-0000-0000-000000000007');  -- Geschäftsführung des anderen Mandanten
select test.ok('Anderer Mandant sieht die Festlegungen nicht', not exists (select 1 from konten_steuersatz));
select test.ok('… und kann für fremde Mandanten nichts festlegen', test.scheitert($q$insert into konten_steuersatz (mandant_id, konto, satz) values ('00000000-0000-0000-0000-0000000000a1', '5190', 19)$q$));

-- ---------------------------------------------------------------------
-- 2. Mindestliquidität (gelbe Schwelle der freien Liquidität in 13 Wochen) und Verlauf der Schwellen
-- ---------------------------------------------------------------------
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Ohne Mindestliquidität ist freie Liquidität über null nicht bewertbar (na)', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', 300000) = 'na');
select test.ok('… bei null oder darunter rot', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', 0) = 'rot' and risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', -5000) = 'rot');
insert into risiko_schwellen (mandant_id, kennzahl, gelb, rot) values ('00000000-0000-0000-0000-0000000000a1', 'liq13', 450000, 0);
select test.ok('Mindestliquidität 450.000: 300.000 gelb, 450.000 gelb, 600.000 grün',
  risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', 300000) = 'gelb' and risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', 450000) = 'gelb' and risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'liq13', 600000) = 'gruen');
select test.ok('Anderer Mandant: weiterhin nicht festgelegt', risiko_ampel('00000000-0000-0000-0000-0000000000a2', 'liq13', 300000) = 'na');
update risiko_schwellen set gelb = 400000 where mandant_id = '00000000-0000-0000-0000-0000000000a1' and kennzahl = 'liq13';
select test.ok('Verlauf: Festlegung und Änderung mit alt → neu und wer',
  (select count(*) from risiko_schwellen_verlauf where mandant_id = '00000000-0000-0000-0000-0000000000a1' and kennzahl = 'liq13') = 2
  and exists (select 1 from risiko_schwellen_verlauf where kennzahl = 'liq13' and gelb_alt is null and gelb_neu = 450000)
  and exists (select 1 from risiko_schwellen_verlauf where kennzahl = 'liq13' and gelb_alt = 450000 and gelb_neu = 400000 and geaendert_von = '00000000-0000-0000-0000-000000000001'));
select test.ok('Verlauf lässt sich nicht ändern', test.scheitert($q$update risiko_schwellen_verlauf set gelb_neu = 1$q$) or not exists (select 1 from risiko_schwellen_verlauf where gelb_neu = 1));
select test.ok('Andere Kennzahlen unverändert (Kontokorrent 90 % gelb)', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'kka', 90) = 'gelb');
select test.als('00000000-0000-0000-0000-000000000007');
select test.ok('Anderer Mandant sieht den Verlauf nicht', not exists (select 1 from risiko_schwellen_verlauf where mandant_id = '00000000-0000-0000-0000-0000000000a1'));

-- ---------------------------------------------------------------------
-- 3. Rückstände: Verzug in Tagen, gleitend sechs Monate, offene Rückstände unabhängig vom Alter
-- ---------------------------------------------------------------------
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Verzug: bezahlt 2 Tage nach Fälligkeit = 2', verzugstage('2026-10-12', '2026-10-14', '2026-11-30') = 2);
select test.ok('Verzug: noch offen = Stichtag − Fälligkeit (20)', verzugstage('2026-11-10', null, '2026-11-30') = 20);
select test.ok('Verzug: erst nach dem Stichtag bezahlt zählt bis zum Stichtag (20)', verzugstage('2026-11-10', '2026-12-05', '2026-11-30') = 20);
select test.ok('Verzug: noch nicht fällig = keiner', verzugstage('2026-12-10', null, '2026-11-30') is null);
select test.ok('Zahltag vor Fälligkeit wird abgewiesen', test.scheitert($q$insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, text, quelle, faellig_am, bezahlt_am) values ('00000000-0000-0000-0000-0000000000a2', '2026-10-01', 'fa', 'verspaetet', 'x', 'x', '2026-10-10', '2026-10-01')$q$));

insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, betrag, text, quelle, faellig_am, bezahlt_am) values
  ('00000000-0000-0000-0000-0000000000a2', '2026-10-14', 'fa', 'verspaetet', 0, 'USt-Voranmeldung 2 Tage verspätet', 'Steuerkonto', '2026-10-12', '2026-10-14');
select test.ok('Ein Fall mit 2 Tagen Verzug: gelb', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'gelb');
insert into risiko_schwellen (mandant_id, kennzahl, gelb, rot) values ('00000000-0000-0000-0000-0000000000a2', 'rueck', 4, 14);
select test.ok('Mandant mit gelb ab 4 Tagen: 2 Tage zählen nicht (grün)', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'gruen');
delete from risiko_schwellen where mandant_id = '00000000-0000-0000-0000-0000000000a2' and kennzahl = 'rueck';
select test.ok('Zurück auf Orientierungswert: gelb, Löschen steht im Verlauf', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'gelb'
  and exists (select 1 from risiko_schwellen_verlauf where mandant_id = '00000000-0000-0000-0000-0000000000a2' and kennzahl = 'rueck' and gelb_alt = 4 and gelb_neu is null));

insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, betrag, text, quelle, faellig_am, bezahlt_am) values
  ('00000000-0000-0000-0000-0000000000a2', '2026-01-15', 'fa', 'verspaetet', 0, 'Lohnsteuer Dezember 5 Tage verspätet', 'Steuerkonto', '2026-01-10', '2026-01-15');
select test.ok('Bezahlter Verzug älter als sechs Monate zählt nicht (weiter gelb)', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'gelb');

insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, betrag, text, quelle, faellig_am, bezahlt_am) values
  ('00000000-0000-0000-0000-0000000000a2', '2026-08-20', 'sv', 'verspaetet', 0, 'Beiträge Juli 19 Tage verspätet', 'Kontoumsätze', '2026-08-01', '2026-08-20');
select test.ok('Ein einziger Fall mit 19 Tagen Verzug: rot (Stichtag 31.08.)', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-08-31') = 'rot'
  and rueckstand_verzug('00000000-0000-0000-0000-0000000000a2', '2026-08-31') = 19);
select test.ok('Zwei Verzugsfälle in sechs Monaten: rot (Stichtag 30.11.)', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'rot');

insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, betrag, text, quelle, faellig_am, bezahlt_am) values
  ('00000000-0000-0000-0000-0000000000a2', '2026-03-30', 'sv', 'verspaetet', 7400, 'Beiträge März nicht bezahlt', 'Kontoumsätze', '2026-03-27', null);
select test.ok('Offener Rückstand älter als sechs Monate zählt mit (248 Tage)', rueckstand_verzug('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 248);

select test.ok('Lieferanten zählen nicht zu den Rückständen', (select count(*) from zahlungsauffaelligkeiten where glaeubiger = 'lief') = 0
  and rueckstand_ampel('00000000-0000-0000-0000-0000000000a1', '2026-11-30') = 'rot');
reset role;
\echo 'USt, Mindestliquidität, Rückstände: alle Tests bestanden.'
