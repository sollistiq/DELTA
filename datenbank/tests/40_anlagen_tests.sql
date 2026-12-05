-- Anlagen zu Budgetanfragen: Hochladen, Sichtbarkeit, Löschen nur bis zur ersten Entscheidung, Regel „Angebot ab“
-- (setzt 20_rechte_tests.sql voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

-- Regel einschalten: Angebot ab 10.000 € (Administrator)
select test.als('00000000-0000-0000-0000-000000000001');
update budget_regeln set angebot_ab = 10000 where mandant_id = '00000000-0000-0000-0000-0000000000a1';
select test.ok('Regel „Angebot ab 10.000 €“ gesetzt', (select angebot_ab from budget_regeln where mandant_id = '00000000-0000-0000-0000-0000000000a1') = 10000);

-- Fertigungsleitung (Marco) beantragt die Ersatzspindel in KST 100
select test.als('00000000-0000-0000-0000-000000000005');
insert into budget_anfragen (mandant_id, budget_id, kostenart, text, lieferant, betrag, antragsteller)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'inst', 'Ersatzspindel', 'Werkzeugbau Kessler', 22400, 'Dirk Hanses');
select test.ok('Freigabe ohne Angebot wird abgewiesen', test.scheitert($q$select anfrage_entscheiden((select id from budget_anfragen where text = 'Ersatzspindel'), true)$q$));

insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256)
select mandant_id, id, 'sonstiges', 'Foto Spindel.jpg', 'image/jpeg', 812000, repeat('b', 64) from budget_anfragen where text = 'Ersatzspindel';
select test.ok('Ein Foto allein genügt der Regel nicht', test.scheitert($q$select anfrage_entscheiden((select id from budget_anfragen where text = 'Ersatzspindel'), true)$q$));

select test.ok('Word-Datei wird abgewiesen', test.scheitert($q$insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256) select mandant_id, id, 'angebot', 'x.docx', 'application/msword', 1000, repeat('c', 64) from budget_anfragen where text = 'Ersatzspindel'$q$));
select test.ok('Datei über 10 MB wird abgewiesen', test.scheitert($q$insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256) select mandant_id, id, 'angebot', 'gross.pdf', 'application/pdf', 10485761, repeat('c', 64) from budget_anfragen where text = 'Ersatzspindel'$q$));
select test.ok('Ungültige Prüfsumme wird abgewiesen', test.scheitert($q$insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256) select mandant_id, id, 'angebot', 'a.pdf', 'application/pdf', 1000, 'xyz' from budget_anfragen where text = 'Ersatzspindel'$q$));

-- Angebot anhängen; Benutzer und Speicherort setzt die Datenbank
insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256, hochgeladen_von, speicher_schluessel)
select mandant_id, id, 'angebot', 'Angebot AN-26-0418.pdf', 'application/pdf', 412000, repeat('a', 64), '00000000-0000-0000-0000-000000000003', 'fremd/pfad'
from budget_anfragen where text = 'Ersatzspindel';
select test.ok('Hochgeladen von = angemeldeter Benutzer, nicht der übergebene', (select hochgeladen_von from anfrage_anlagen where dateiname = 'Angebot AN-26-0418.pdf') = '00000000-0000-0000-0000-000000000005');
select test.ok('Speicherort = Mandant/anfragen/Anfrage/Anlage', (select speicher_schluessel = mandant_id || '/anfragen/' || anfrage_id || '/' || id from anfrage_anlagen where dateiname = 'Angebot AN-26-0418.pdf'));
select test.ok('Anlage lässt sich nicht ändern', test.scheitert($q$update anfrage_anlagen set art = 'angebot' where dateiname = 'Foto Spindel.jpg'$q$));

-- Sichtbarkeit
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung sieht beide Anlagen', (select count(*) from anfrage_anlagen) = 2);
with d as (delete from anfrage_anlagen where dateiname = 'Foto Spindel.jpg' returning 1)
select test.ok('Geschäftsführung kann fremde Anlage nicht entfernen', (select count(*) from d) = 0);
select test.als('00000000-0000-0000-0000-000000000004');
select test.ok('Buchhaltung (nur eigenes Budget) sieht die Anlagen nicht', (select count(*) from anfrage_anlagen) = 0);
select test.ok('Buchhaltung kann an fremde Anfrage nichts anhängen', test.scheitert($q$insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256) values ('00000000-0000-0000-0000-0000000000a1', (select id from budget_anfragen where text = 'Ersatzspindel'), 'angebot', 'x.pdf', 'application/pdf', 1000, repeat('d', 64))$q$));
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht keine Anlagen', (select count(*) from anfrage_anlagen) = 0);
select test.ok('Bank darf keine verwaisten Dateien entfernen', not anlage_objekt_verwaist('00000000-0000-0000-0000-0000000000a1/anfragen/x/y'));

-- Vor der ersten Entscheidung: die hochladende Person darf entfernen
select test.als('00000000-0000-0000-0000-000000000005');
insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256)
select mandant_id, id, 'sonstiges', 'falsche Datei.png', 'image/png', 5000, repeat('e', 64) from budget_anfragen where text = 'Ersatzspindel';
with d as (delete from anfrage_anlagen where dateiname = 'falsche Datei.png' returning 1)
select test.ok('Vor der Entscheidung entfernt die hochladende Person ihre Anlage', (select count(*) from d) = 1);
select test.ok('Datei ohne Beschreibung darf aus dem Speicher entfernt werden', anlage_objekt_verwaist('00000000-0000-0000-0000-0000000000a1/anfragen/x/y'));
select test.ok('Datei mit Beschreibung nicht', not anlage_objekt_verwaist((select speicher_schluessel from anfrage_anlagen where dateiname = 'Foto Spindel.jpg')));

-- Mit Angebot: Freigabe möglich; danach bleibt alles erhalten
select test.ok('Mit Angebot gibt Marco Stufe 1 frei', anfrage_entscheiden((select id from budget_anfragen where text = 'Ersatzspindel'), true) = 'offen');
with d as (delete from anfrage_anlagen where dateiname = 'Foto Spindel.jpg' returning 1)
select test.ok('Nach der Entscheidung lässt sich keine Anlage mehr entfernen', (select count(*) from d) = 0);
insert into anfrage_anlagen (mandant_id, anfrage_id, art, dateiname, mime, groesse, sha256)
select mandant_id, id, 'kostenvoranschlag', 'Nachtrag Montage.pdf', 'application/pdf', 90000, repeat('f', 64) from budget_anfragen where text = 'Ersatzspindel';
select test.ok('Nach der Entscheidung hochgeladen = nachgereicht', (select nachgereicht from anfrage_anlagen where dateiname = 'Nachtrag Montage.pdf'));
select test.ok('Vorher hochgeladen = nicht nachgereicht', (select not nachgereicht from anfrage_anlagen where dateiname = 'Angebot AN-26-0418.pdf'));

insert into budget_anfragen (mandant_id, budget_id, kostenart, text, lieferant, betrag, antragsteller)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'inst', 'Drehfutter', 'Werkzeugbau Kessler', 12000, 'Dirk Hanses');
select test.ok('Ablehnen geht auch ohne Angebot (Regel gilt nur für Freigaben)', anfrage_entscheiden((select id from budget_anfragen where text = 'Drehfutter'), false, 'Kein Bedarf') = 'abgelehnt');

select test.als('00000000-0000-0000-0000-000000000001');
with d as (delete from anfrage_anlagen returning 1)
select test.ok('Auch ein Administrator entfernt nach der Entscheidung nichts', (select count(*) from d) = 0);
select test.ok('Hochladen und Entfernen stehen im Protokoll', (select count(*) from protokoll where tabelle = 'anfrage_anlagen') = 5);
reset role;
\echo 'Anlagen: alle Tests bestanden.'
