-- Risiko und Frühwarnung: Regeln (Ampel, Finanzstatus, Covenants, Segment) und Rechte (setzt 20_rechte_tests.sql voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

-- Musterdaten als Administrator
select test.als('00000000-0000-0000-0000-000000000001');
insert into finanzierungen (id, mandant_id, kreditgeber, art, bezeichnung, betrag, zins, tilgung_monat) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Sparkasse Olpe', 'kk', 'Kontokorrentkredit', 500000, 9.1, null),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', 'Sparkasse Olpe', 'darlehen', 'Darlehen Schmelzofen', 900000, 4.4, 9660),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', 'Gesellschafter', 'gesellschafter', 'Gesellschafterdarlehen', 180000, 3, null);
insert into covenants (mandant_id, finanzierung_id, kennzahl, grenze, richtung, quelle) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', 'ekq', 15, 'min', 'Kreditvertrag Nr. 8');
insert into kontostaende values
  ('00000000-0000-0000-0000-0000000000a1', 'Sparkasse Olpe', '2026-11-30', -506000, true),
  ('00000000-0000-0000-0000-0000000000a1', 'Mietkaution', '2026-11-30', 15000, false);
insert into offene_posten (id, mandant_id, art, partner, beleg, faellig, betrag, sicher) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'debitor', 'Anlagenbau Rademacher', 'AR-1341', '2026-11-20', 91545, true),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'debitor', 'Fördertechnik Kraemer', 'AR-1338', '2026-11-18', 67928, false),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a1', 'debitor', 'Altkunde', 'AR-1101', '2026-08-15', 50000, true),
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000a1', 'debitor', 'Gerüstbau Holtkamp', 'AR-1350', '2026-12-30', 40000, true),
  ('00000000-0000-0000-0000-0000000000d5', '00000000-0000-0000-0000-0000000000a1', 'kreditor', 'Blechcenter Ruhr', 'ER-1731', '2026-12-16', -62127, true),
  ('00000000-0000-0000-0000-0000000000d6', '00000000-0000-0000-0000-0000000000a1', 'kreditor', 'Schrauben Lange', 'ER-1732', '2026-12-07', -56381, true),
  ('00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-0000000000a1', 'kreditor', 'Stahlhandel Westfalen', 'ER-1610', '2026-11-20', -120000, true),
  ('00000000-0000-0000-0000-0000000000d8', '00000000-0000-0000-0000-0000000000a1', 'kreditor', 'Verzinkerei Lennetal', 'ER-1980', '2026-12-28', -90000, true);
insert into zahlungsauffaelligkeiten (mandant_id, datum, glaeubiger, art, betrag, text, quelle) values
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-16', 'fa', 'saeumnis', 118, 'USt August 6 Tage verspätet', 'Steuerkonto'),
  ('00000000-0000-0000-0000-0000000000a1', '2026-11-20', 'fa', 'rate', 21400, 'Ratenantrag Lohnsteuer Oktober', 'Schreiben an das Finanzamt');
insert into massnahmen (mandant_id, titel, art, betrag, wirksam_ab, status, verantwortlich, nachweis) values
  ('00000000-0000-0000-0000-0000000000a1', 'Abschlag Großkunde', 'zufluss', 62000, '2026-12-01', 'erhalten', 'GF', 'Avis 30.11.2026'),
  ('00000000-0000-0000-0000-0000000000a1', 'Factoring', 'zufluss', 140000, '2026-12-14', 'verhandelt', 'GF', null);
select test.ok('Zugesagte Maßnahme ohne Nachweis wird abgewiesen', test.scheitert($q$insert into massnahmen (mandant_id, titel, art, betrag, wirksam_ab, status) values ('00000000-0000-0000-0000-0000000000a1', 'Stundung', 'stundung', 1000, '2026-12-01', 'zugesagt')$q$));
select test.ok('In der Basis zählen nur erhaltene und zugesagte Maßnahmen', massnahme_in_basis('zugesagt') and massnahme_in_basis('erhalten') and not massnahme_in_basis('verhandelt') and not massnahme_in_basis('idee'));

-- Rechte je Funktion
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank: Frühwarnung lesen, keine Befunde, kein Finanzstatus', recht('00000000-0000-0000-0000-0000000000a1', 'risiko') = 1 and recht('00000000-0000-0000-0000-0000000000a1', 'befunde') = 0 and recht('00000000-0000-0000-0000-0000000000a1', 'finanzstatus') = 0);
select test.ok('Bank sieht Bankenspiegel und Covenants', (select count(*) from finanzierungen) = 3 and (select count(*) from covenants) = 1);
select test.ok('Bank sieht keine Finanzstatus-Posten', (select count(*) from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30')) = 0);
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Fertigung sieht keine Finanzierungen', (select count(*) from finanzierungen) = 0);

-- Finanzstatus zum 30.11.2026 (Geschäftsführung: Finanzstatus bearbeiten)
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Konto im Soll und verpfändetes Guthaben: Aktiva I = 0', (select sum(angesetzt) from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30') where seite = 'a' and gruppe = 'I') = 0);
select test.ok('Linie überzogen: keine freie Linie', (select betrag from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30') where posten like 'linie:%') = 0);
select test.ok('Unsichere und über 90 Tage alte Forderungen nicht angesetzt', (select string_agg(ansatz, ',' order by posten) from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30') where posten in ('op:00000000-0000-0000-0000-0000000000d2', 'op:00000000-0000-0000-0000-0000000000d3')) = 'nein-unsicher,nein-90');
select test.ok('Verhandelte Maßnahme nur in Aussicht', (select ansatz from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30') where text = 'Factoring') = 'nein-aussicht');
select test.ok('Ratenantrag bleibt gesetzlich fällig', (select ansatz from finanzstatus_posten('00000000-0000-0000-0000-0000000000a1', '2026-11-30') where posten like 'rueck:%') = 'ja-gesetzlich');
select test.ok('Verfügbar 153.545, fällig 259.908', (select verfuegbar = 153545 and faellig = 259908 from finanzstatus_summe('00000000-0000-0000-0000-0000000000a1', '2026-11-30')));
select test.ok('Lücke 106.363 = 40,9 % → Prüfanlass', (select luecke = 106363 and quote = 40.9 and einordnung = 'pruefanlass' from finanzstatus_summe('00000000-0000-0000-0000-0000000000a1', '2026-11-30')));
select test.ok('Ansatz ohne Begründung wird abgewiesen', test.scheitert($q$insert into finanzstatus_ansatz (mandant_id, posten, ansatz, grund) values ('00000000-0000-0000-0000-0000000000a1', 'op:00000000-0000-0000-0000-0000000000d7', 'nein-gestundet', ' ')$q$));
insert into finanzstatus_ansatz (mandant_id, posten, ansatz, grund) values ('00000000-0000-0000-0000-0000000000a1', 'op:00000000-0000-0000-0000-0000000000d7', 'nein-gestundet', 'Schriftliche Stundung bis 31.01.2027');
select test.ok('Schriftlich gestundet: fällig sinkt um 120.000', (select faellig from finanzstatus_summe('00000000-0000-0000-0000-0000000000a1', '2026-11-30')) = 139908);
select test.ok('Keine Lücke bis Tag 21, aber danach → keine Entwarnung', (select einordnung from finanzstatus_summe('00000000-0000-0000-0000-0000000000a1', '2026-11-30')) = 'luecke_nach_tag_21');
select test.ok('Ansatz lässt sich nicht ändern', test.scheitert($q$update finanzstatus_ansatz set ansatz = 'ja'$q$));
select test.ok('Ansatz lässt sich nicht löschen', test.scheitert($q$delete from finanzstatus_ansatz$q$));
insert into finanzstatus_ansatz (mandant_id, posten, ansatz, grund) values ('00000000-0000-0000-0000-0000000000a1', 'op:00000000-0000-0000-0000-0000000000d7', 'ja', 'Stundung widerrufen');
select test.ok('Neuer Ansatz gilt, alter bleibt im Verlauf', (select faellig from finanzstatus_summe('00000000-0000-0000-0000-0000000000a1', '2026-11-30')) = 259908 and (select count(*) from finanzstatus_ansatz) = 2);
select test.ok('Einordnung: 12 % → Prüfanlass', finanzstatus_einordnung(12, null) = 'pruefanlass');
select test.ok('Einordnung: 7,6 % und bis Tag 42 21,7 % → Prüfanlass (Lücke wächst)', finanzstatus_einordnung(7.6, 21.7) = 'pruefanlass_tendenz');
select test.ok('Einordnung: 7,6 % ohne Wachstum → keine Entwarnung', finanzstatus_einordnung(7.6, 8) = 'unter_10_keine_entwarnung');
select test.ok('Einordnung: keine Lücke', finanzstatus_einordnung(-5, -2) = 'keine_luecke');

-- Schwellen und Ampel
select test.ok('DSO +16 Tage: gelb', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'dso', 16) = 'gelb');
select test.ok('DSO +31 Tage: rot', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'dso', 31) = 'rot');
select test.ok('Rohertragsmarge −5 Pp: rot', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'roh', -5) = 'rot');
select test.ok('EK-Quote 2,6 %: gelb, negativ: rot', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'ekq', 2.6) = 'gelb' and risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'ekq', -1) = 'rot');
select test.ok('Auftragsreichweite 7,6 Wochen: gelb', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'reich', 7.6) = 'gelb');
select test.ok('Geschäftsführung kann Schwellen nicht ändern', test.scheitert($q$insert into risiko_schwellen (mandant_id, kennzahl, gelb, rot) values ('00000000-0000-0000-0000-0000000000a1', 'dso', 20, 30)$q$));
select test.als('00000000-0000-0000-0000-000000000002');
insert into risiko_schwellen (mandant_id, kennzahl, gelb, rot) values ('00000000-0000-0000-0000-0000000000a1', 'dso', 20, 30);
select test.ok('Beraterin setzt DSO-Schwelle 20: +16 Tage jetzt grün', risiko_ampel('00000000-0000-0000-0000-0000000000a1', 'dso', 16) = 'gruen');
select test.ok('Schwelle gilt nur für diesen Mandanten', risiko_ampel('00000000-0000-0000-0000-0000000000a2', 'dso', 16) = 'gelb');
select test.ok('Schwellenänderung steht im Protokoll', (select count(*) from protokoll where tabelle = 'risiko_schwellen') = 1);
select test.ok('Rückstände: Ratenantrag → rot', rueckstand_ampel('00000000-0000-0000-0000-0000000000a1', '2026-11-30') = 'rot');
select test.ok('Rückstände anderer Mandant: grün', rueckstand_ampel('00000000-0000-0000-0000-0000000000a2', '2026-11-30') = 'gruen');

-- Covenants und Segment
select test.ok('Covenant EK-Quote 2,6 % bei mind. 15 %: verletzt', covenant_status(2.6, 15, 'min') = 'verletzt');
select test.ok('Covenant 82 % bei höchstens 90 %: knapp', covenant_status(82, 90, 'max') = 'knapp');
select test.ok('Covenant 40 % bei mind. 30 %: eingehalten, mit Verletzung in der Vorschau knapp', covenant_status(40, 30, 'min') = 'eingehalten' and covenant_status(40, 30, 'min', true) = 'knapp');
select test.ok('Segment: Prüfanlass im Finanzstatus → akut', risiko_segment('pruefanlass_tendenz', 6, 5, 'rot', 2.6, -70000, 'gelb') = 'akut');
select test.ok('Segment: zwei rote Signale → rot', risiko_segment('keine_luecke', 2, 0, 'gruen', 20, 1000, 'gruen') = 'rot');
select test.ok('Segment: Lücke unter 10 % ohne Wachstum und ein rotes Signal → gelb', risiko_segment('unter_10_keine_entwarnung', 1, 0, 'gruen', 20, 1000, 'gruen') = 'gelb');
select test.ok('Segment: Buchhaltung nicht aktuell → mindestens gelb', risiko_segment('keine_luecke', 0, 0, 'gruen', 40, 1000, 'gelb') = 'gelb');
select test.ok('Segment: höchstens ein gelbes Signal, Buchhaltung aktuell → grün', risiko_segment('keine_luecke', 0, 1, 'gruen', 49, 936000, 'gruen') = 'gruen');

-- Risikoinventar (Geschäftsführung pflegt, Bank sieht nichts)
select test.als('00000000-0000-0000-0000-000000000003');
insert into risiken (id, mandant_id, nr, kategorie, titel, verantwortlich, indikator) values
  ('00000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000a1', 'R-01', 'Kunden', 'Abhängigkeit vom Großkunden', 'GF', 'top1');
insert into risiko_bewertungen (risiko_id, mandant_id, quartal, wahrscheinlichkeit, schaden) values ('00000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000a1', '2026-Q3', 3, 420000);
insert into risiko_bewertungen (risiko_id, mandant_id, quartal, wahrscheinlichkeit, schaden, kommentar) values ('00000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000a1', '2026-Q4', 2, 420000, 'Anzahlung vereinbart');
select test.ok('Erwartungswert aus der letzten Bewertung (420.000 × 12,5 %)', (select erwartungswert from risiken_stand where nr = 'R-01') = 52500);
select test.ok('Bewertung lässt sich nicht ändern', test.scheitert($q$update risiko_bewertungen set schaden = 1$q$));
select test.ok('Ungültige Wahrscheinlichkeit wird abgewiesen', test.scheitert($q$insert into risiko_bewertungen (risiko_id, mandant_id, quartal, wahrscheinlichkeit, schaden) values ('00000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000a1', '2026-Q4', 6, 1)$q$));
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht kein Risikoinventar', (select count(*) from risiken_stand) = 0);

-- Befund-Akte: nur Mandatsverantwortung
select test.als('00000000-0000-0000-0000-000000000002');
insert into befunde (id, mandant_id, nr, titel, verantwortlich, wiedervorlage) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'B-2026-14', 'Lücke im Finanzstatus', 'Lisa Vogt', '2026-12-02');
insert into befund_eintraege (befund_id, mandant_id, art, text, datenstand, quelle) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'erfasst', 'Lücke 40,9 % bis 21.12.', 'Bank und OP 30.11.2026', 'Finanzstatus');
insert into befund_eintraege (befund_id, mandant_id, art, text, stufe) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'eingestuft', 'Prüfanlass', 4);
select test.ok('Stufe des Befunds = letzte Einstufung (4)', befund_stufe('00000000-0000-0000-0000-0000000000f9') = 4);
select test.ok('Stufe 5 ohne Angabe der Prüfung wird abgewiesen', test.scheitert($q$insert into befund_eintraege (befund_id, mandant_id, art, text, stufe) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'eingestuft', 'Feststellung', 5)$q$));
insert into befund_eintraege (befund_id, mandant_id, art, text, adressat) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'hinweis', 'Hinweis in Textform', 'Geschäftsführung');
select test.ok('Einträge lassen sich nicht ändern', test.scheitert($q$update befund_eintraege set text = 'x'$q$));
select test.ok('Einträge lassen sich nicht löschen', test.scheitert($q$delete from befund_eintraege$q$));
select test.als('00000000-0000-0000-0000-000000000001');
insert into zugriffe_sonderrechte values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'frei', false);
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Ohne Sonderrecht „frei“ kein Hinweis an die Geschäftsführung', test.scheitert($q$insert into befund_eintraege (befund_id, mandant_id, art, text, adressat) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'hinweis', 'zweiter Hinweis', 'Geschäftsführung')$q$));
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung sieht die Befund-Akte nicht', (select count(*) from befunde) = 0 and (select count(*) from befund_eintraege) = 0);
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht die Befund-Akte nicht', (select count(*) from befunde) = 0);
select test.als('00000000-0000-0000-0000-000000000001');
insert into befund_eintraege (befund_id, mandant_id, art, text) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'abschluss', 'Insolvenzrechtliche Prüfung durch Rechtsanwältin beauftragt');
select test.ok('Abschluss schließt den Befund', (select status from befunde where nr = 'B-2026-14') = 'erledigt');
select test.ok('Abgeschlossener Befund nimmt keine Einträge mehr an', test.scheitert($q$insert into befund_eintraege (befund_id, mandant_id, art, text) values ('00000000-0000-0000-0000-0000000000f9', '00000000-0000-0000-0000-0000000000a1', 'rueckfrage', 'nachträglich')$q$));

-- Auswertungspaket: freigegebene Berichte
select test.ok('Bankbericht mit Befunden wird abgewiesen', test.scheitert($q$insert into risikoberichte (mandant_id, empfaenger, teile, datenstand) values ('00000000-0000-0000-0000-0000000000a1', 'bank', array['fw','bef'], 'SuSa Okt 26')$q$));
insert into risikoberichte (mandant_id, empfaenger, teile, datenstand) values
  ('00000000-0000-0000-0000-0000000000a1', 'bank', array['fw','v13','m24','cov'], 'SuSa Okt 26'),
  ('00000000-0000-0000-0000-0000000000a1', 'gf', array['fw','fs','v13','m24','cov','inv','bef'], 'SuSa Okt 26'),
  ('00000000-0000-0000-0000-0000000000a1', 'intern', array['fw','fs','bef'], 'SuSa Okt 26');
select test.ok('Freigegebener Bericht lässt sich nicht ändern', test.scheitert($q$update risikoberichte set datenstand = 'x'$q$));
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht nur den Bankbericht', (select string_agg(empfaenger, ',') from risikoberichte) = 'bank');
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung sieht Bank- und GF-Bericht, nicht den internen', (select string_agg(empfaenger, ',' order by empfaenger) from risikoberichte) = 'bank,gf');
select test.ok('Geschäftsführung kann keinen Bericht freigeben', test.scheitert($q$insert into risikoberichte (mandant_id, empfaenger, teile, datenstand) values ('00000000-0000-0000-0000-0000000000a1', 'gf', array['fw'], 'x')$q$));
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Beraterin sieht alle drei Berichte', (select count(*) from risikoberichte) = 3);
reset role;
\echo 'Risiko: alle Tests bestanden.'
