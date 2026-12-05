-- Währung je Mandant: Vorgabe, Format, Rechte, Protokoll (setzt 20_rechte_tests.sql voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Vorgabe EUR für bestehende Mandanten', (select wkz from mandanten where id = '00000000-0000-0000-0000-0000000000a1') = 'EUR');
update mandanten set wkz = 'CHF' where id = '00000000-0000-0000-0000-0000000000a1';
select test.ok('Geschäftsführung kann die Währung nicht ändern', (select wkz from mandanten where id = '00000000-0000-0000-0000-0000000000a1') = 'EUR');

select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Ungültiges Kürzel wird abgewiesen', test.scheitert($q$update mandanten set wkz = 'Euro' where id = '00000000-0000-0000-0000-0000000000a1'$q$));
select test.ok('Kleinschreibung wird abgewiesen', test.scheitert($q$update mandanten set wkz = 'chf' where id = '00000000-0000-0000-0000-0000000000a1'$q$));
update mandanten set wkz = 'CHF' where id = '00000000-0000-0000-0000-0000000000a1';
select test.ok('Administrator ändert die Währung', (select wkz from mandanten where id = '00000000-0000-0000-0000-0000000000a1') = 'CHF');
select test.ok('Änderung steht im Protokoll (alt → neu, wer)', exists (select 1 from protokoll where tabelle = 'mandanten' and aktion = 'UPDATE'
  and vorher ->> 'wkz' = 'EUR' and nachher ->> 'wkz' = 'CHF' and benutzer_id = '00000000-0000-0000-0000-000000000001'));
select test.ok('Andere Mandanten bleiben unverändert', (select wkz from mandanten where id = '00000000-0000-0000-0000-0000000000a2') = 'EUR');
update mandanten set wkz = 'EUR' where id = '00000000-0000-0000-0000-0000000000a1';
reset role;
\echo 'Währung: alle Tests bestanden.'
