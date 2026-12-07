-- Personal: Beschäftigungsarten, Vollzeitäquivalente, Vorgaben mit Verlauf, Zeiterfassung mit Rechten (setzt 99a voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;
-- Buchhaltung liest im Mandanten a1 die Personal-Seite, ohne Sonderrecht „gehalt“
insert into zugriffe values ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a1', 'personal', 1);

set role delta_app;
-- Vollzeitäquivalente brauchen die Vollzeit-Wochenstunden des Mandanten
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung: Planung bearbeiten
select test.ok('Ohne Vollzeit-Wochenstunden: Köpfe ja, Vollzeitäquivalente nein, Lücke benannt',
  (select sum(koepfe) from plan_personal_kennzahlen('00000000-0000-0000-0000-0000000000f5') where monat = '2027-01-01') > 0
  and (select bool_and(vollzeitaequivalente is null and luecke like '%nicht festgelegt%') from plan_personal_kennzahlen('00000000-0000-0000-0000-0000000000f5')));

select test.als('00000000-0000-0000-0000-000000000002');   -- Beraterin: Stammdaten bearbeiten
select test.ok('Vollzeit-Wochenstunden 0 und 61 werden abgelehnt',
  test.scheitert($q$insert into personal_saetze (mandant_id, art, satz) values ('00000000-0000-0000-0000-0000000000a1', 'vollzeit_stunden', 0)$q$)
  and test.scheitert($q$insert into personal_saetze (mandant_id, art, satz) values ('00000000-0000-0000-0000-0000000000a1', 'vollzeit_stunden', 61)$q$));
insert into personal_saetze (mandant_id, art, satz, grund) values ('00000000-0000-0000-0000-0000000000a1', 'vollzeit_stunden', 40, 'Tarifvertrag');
select test.ok('Vollzeit-Wochenstunden 40: Entwurf 2027 übernimmt sie, freigegebener Plan 2028 nicht',
  (select vollzeit_stunden from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f5') = 40
  and (select vollzeit_stunden from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f6') is null);
create temp table vorher as select saetze_am from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f5';
insert into personal_saetze (mandant_id, art, satz, grund) values
  ('00000000-0000-0000-0000-0000000000a1', 'soll_krankenquote', 5, 'Ziel der Geschäftsführung'),
  ('00000000-0000-0000-0000-0000000000a1', 'soll_ueberstundenquote', 3, null);
select test.ok('Sollquoten festgelegt, ohne Wirkung auf die Pläne', personal_satz('00000000-0000-0000-0000-0000000000a1', 'soll_krankenquote') = 5
  and (select saetze_am from plan_personal where plan_id = '00000000-0000-0000-0000-0000000000f5') = (select saetze_am from vorher));
select test.ok('Vorgaben sind nur fortschreibbar', test.scheitert($q$update personal_saetze set satz = 38 where art = 'vollzeit_stunden'$q$));

-- Beschäftigungsarten: Wochenstunden Pflicht bei Teilzeit, Minijob und Aushilfen; Vollzeit ohne eigene Stunden
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Teilzeit ohne Wochenstunden wird abgelehnt',
  test.scheitert($q$update plan_stellen set art = 'teilzeit' where id = '00000000-0000-0000-0000-0000000000c1'$q$, 'plan_stellen_wochenstunden_art'));
select test.ok('Vollzeit mit eigenen Wochenstunden wird abgelehnt',
  test.scheitert($q$update plan_stellen set wochenstunden = 30 where id = '00000000-0000-0000-0000-0000000000c2'$q$, 'plan_stellen_wochenstunden_art'));
update plan_stellen set art = 'teilzeit', wochenstunden = 20 where id = '00000000-0000-0000-0000-0000000000c1';
insert into plan_stellen (id, plan_id, mandant_id, bezeichnung, konto, gehalt, art, wochenstunden) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Auszubildende', '6000', 1100, 'auszubildende', null),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000a1', 'Reinigung', '6000', 540, 'minijob', 10);
insert into plan_stellen_koepfe values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '2027-01-01', 3),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a1', '2027-01-01', 4);
create temp table kz as select * from plan_personal_kennzahlen('00000000-0000-0000-0000-0000000000f5') where monat = '2027-01-01';
select test.ok('Januar: Teilzeit 10 × 20/40 = 5, Vollzeit 2, Auszubildende 3, Minijob 4 × 10/40 = 1 → 11 VZÄ bei 19 Köpfen',
  (select vollzeitaequivalente from kz where art = 'teilzeit') = 5 and (select vollzeitaequivalente from kz where art = 'vollzeit') = 2
  and (select vollzeitaequivalente from kz where art = 'auszubildende') = 3 and (select vollzeitaequivalente from kz where art = 'minijob') = 1
  and (select sum(vollzeitaequivalente) from kz) = 11 and (select sum(koepfe) from kz) = 19 and (select bool_and(luecke is null) from kz));
select test.ok('Personalkosten je VZÄ Januar = Personalkosten / 11',
  (select je_vza = round(personalkosten / 11, 2) and vollzeitaequivalente = 11 and personalkosten > 0 from plan_personal_kosten_je_vza('00000000-0000-0000-0000-0000000000f5') where monat = '2027-01-01'));
select test.ok('Minijob rechnet mit dem Nebenkostensatz wie andere Stellen (Januar 6110 ohne KOST = (2 × 5.000 + 3 × 1.100 + 4 × 540) × 25 % × 90 %)',
  (select betrag from plan_personal_monate('00000000-0000-0000-0000-0000000000f5') where monat = '2027-01-01' and art = 'sozialversicherung' and kost1 = '') = round(round((10000 + 3300 + 2160) * 0.25, 2) * 0.9, 2));
select test.ok('Art und Wochenstunden stehen im Verlauf des Teilplans',
  exists (select 1 from teilplan_verlauf where tabelle = 'plan_stellen' and schluessel = '00000000-0000-0000-0000-0000000000c1' and neu ->> 'art' = 'teilzeit' and alt ->> 'art' = 'vollzeit'));
select test.als('00000000-0000-0000-0000-000000000009');   -- Bereichsleitung: weder Planung noch Personal
select test.ok('Bereichsleitung sieht keine Vollzeitäquivalente', (select count(*) from plan_personal_kennzahlen('00000000-0000-0000-0000-0000000000f5')) = 0);

-- Zeiterfassung: Import ersetzt die enthaltenen Monate; Recht „Personal“ bearbeiten
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung (Personal lesen) importiert nicht',
  test.scheitert($q$select zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'x.csv', '[{"monat":"2026-10-01","abteilung":"A","mitarbeitende":5,"sollstunden":700}]')$q$, 'Keine Berechtigung'));
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Import: zwei Abteilungen im Oktober 2026',
  zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'zeit-okt.csv',
    '[{"monat":"2026-10-01","abteilung":"Fertigung","mitarbeitende":20,"sollstunden":2800,"krankheit":150,"urlaub":200,"ueberstunden":90,"stundensaldo":400,"zeile":2},
      {"monat":"2026-10-01","abteilung":"Werkstatt","mitarbeitende":2,"sollstunden":300,"krankheit":30,"urlaub":10,"ueberstunden":5,"stundensaldo":-12,"zeile":3},
      {"monat":"2026-09-01","abteilung":"Fertigung","mitarbeitende":20,"sollstunden":2900,"krankheit":100,"urlaub":150,"ueberstunden":60,"stundensaldo":350,"zeile":4}]') = 3);
select test.ok('… Datenstand und Protokoll mit Datei', exists (select 1 from datenstaende where art = 'zeiterfassung' and quelle = 'zeit-okt.csv' and bis_monat = '2026-10-01')
  and exists (select 1 from protokoll where tabelle = 'zeiterfassung' and aktion = 'IMPORT' and text like 'zeit-okt.csv: 3 Zeilen%'));
select test.ok('Monat nach dem Vormonat wird abgelehnt',
  test.scheitert($q$select zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'x.csv', '[{"monat":"2099-01-01","abteilung":"A","mitarbeitende":5,"sollstunden":700}]')$q$, 'Vormonat'));
select test.ok('Abteilung doppelt im selben Monat wird abgelehnt (ohne Rücksicht auf Groß- und Kleinschreibung)',
  test.scheitert($q$select zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'x.csv', '[{"monat":"2026-08-01","abteilung":"Lager","mitarbeitende":5,"sollstunden":700},{"monat":"2026-08-01","abteilung":"lager ","mitarbeitende":5,"sollstunden":700}]')$q$, 'doppelt'));
select test.ok('Negative Krankheitsstunden werden abgelehnt',
  test.scheitert($q$select zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'x.csv', '[{"monat":"2026-08-01","abteilung":"Lager","mitarbeitende":5,"sollstunden":700,"krankheit":-1}]')$q$));
select test.ok('Direktes Schreiben ohne Import ist nicht möglich',
  test.scheitert($q$insert into zeiterfassung (mandant_id, datenstand_id, monat, abteilung, mitarbeitende, sollstunden) select mandant_id, datenstand_id, '2026-07-01', 'X', 5, 100 from zeiterfassung limit 1$q$)
  and test.scheitert($q$delete from zeiterfassung where abteilung = 'Fertigung'$q$) and (select count(*) from zeiterfassung where monat = '2026-10-01') = 2);
create temp table zm as select * from zeiterfassung_monate('00000000-0000-0000-0000-0000000000a1');
select test.ok('Oktober: 22 Mitarbeitende, Krankenquote 180 / 3.100 = 5,81 %, Überstundenquote 95 / 3.100 = 3,06 %, Saldo 388, Soll 5 % und 3 %',
  (select mitarbeitende = 22 and krankenquote = 5.81 and ueberstundenquote = 3.06 and stundensaldo = 388 and soll_krankenquote = 5 and soll_ueberstundenquote = 3 and verdeckt = 0 from zm where monat = '2026-10-01'));
select test.ok('Zeitraum September–Oktober: Summe der Zähler / Summe der Nenner = 280 / 6.000 = 4,67 %',
  (select monate = 2 and fehlende_monate = 0 and krankenquote = 4.67 from zeiterfassung_spanne('00000000-0000-0000-0000-0000000000a1', '2026-09-01', '2026-10-01')));
select test.ok('… August–Oktober: ein Monat fehlt (benannt)', (select fehlende_monate = 1 from zeiterfassung_spanne('00000000-0000-0000-0000-0000000000a1', '2026-08-01', '2026-10-01')));

-- Datenschutz: Abteilung mit weniger als drei Mitarbeitenden nur mit Sonderrecht „gehalt“, in den Summen enthalten
select test.ok('Beraterin (Sonderrecht „gehalt“) sieht beide Abteilungen', (select count(*) from zeiterfassung where monat = '2026-10-01') = 2);
select test.als('00000000-0000-0000-0000-000000000004');   -- Buchhaltung mit Zugriff Personal lesen, ohne „gehalt“
select test.ok('Buchhaltung sieht Fertigung, nicht die Werkstatt (2 Mitarbeitende)',
  (select count(*) from zeiterfassung where monat = '2026-10-01') = 1 and not exists (select 1 from zeiterfassung where abteilung = 'Werkstatt'));
select test.ok('… die Monatssumme enthält die Werkstatt (22 Mitarbeitende, 180 Stunden Krankheit, 1 Abteilung verdeckt)',
  (select mitarbeitende = 22 and krankheit = 180 and verdeckt = 1 from zeiterfassung_monate('00000000-0000-0000-0000-0000000000a1') where monat = '2026-10-01'));
select test.als('00000000-0000-0000-0000-000000000005');   -- Fertigung: kein Recht Personal
select test.ok('Fertigung sieht keine Zeiterfassung', (select count(*) from zeiterfassung) = 0 and (select count(*) from zeiterfassung_monate('00000000-0000-0000-0000-0000000000a1')) = 0);
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung sieht keine Zeiterfassung eines anderen Mandanten', (select count(*) from zeiterfassung_monate('00000000-0000-0000-0000-0000000000a2')) = 0);

-- Ein neuer Import ersetzt den Monat ganz (Werkstatt entfällt), andere Monate bleiben
select test.als('00000000-0000-0000-0000-000000000002');
select zeiterfassung_importieren('00000000-0000-0000-0000-0000000000a1', 'zeit-okt-korrektur.csv',
  '[{"monat":"2026-10-01","abteilung":"Fertigung","mitarbeitende":21,"sollstunden":2950,"krankheit":160,"urlaub":200,"ueberstunden":80,"stundensaldo":420,"zeile":2}]');
select test.ok('Korrektur Oktober: nur Fertigung (21), September unverändert',
  (select count(*) from zeiterfassung where monat = '2026-10-01') = 1 and (select mitarbeitende from zeiterfassung where monat = '2026-10-01') = 21
  and (select sollstunden from zeiterfassung where monat = '2026-09-01') = 2900);
reset role;
select test.ok('Sonderrecht heißt „Gehälter und Zeitdaten einzelner Personen sehen“', (select name from sonderrechte where id = 'gehalt') = 'Gehälter und Zeitdaten einzelner Personen sehen');
\echo 'Personal-Kennzahlen und Zeiterfassung: alle Tests bestanden.'
