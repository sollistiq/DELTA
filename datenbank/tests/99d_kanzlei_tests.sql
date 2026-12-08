-- Kanzlei-Ebene: Trennung der Kanzleien, Kanzlei-Administrator, Betreiber ohne Einblick, Gastzugang, befristeter Support-Zugriff
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;

-- Ausgangslage: alle bisherigen Mandanten und Benutzer gehören zur Kanzlei des Betreibers
select test.ok('Kanzlei des Betreibers angelegt, bisherige Mandanten und Benutzer gehören zu ihr',
  (select count(*) from kanzleien where betreiber) = 1
  and not exists (select 1 from mandanten where kanzlei_id <> betreiber_kanzlei())
  and not exists (select 1 from benutzer where kanzlei_id <> betreiber_kanzlei()));

set role delta_app;
-- Der Betreiber legt eine Steuerberatungskanzlei und ihre Administratorin an
select test.als('00000000-0000-0000-0000-000000000001');
insert into kanzleien (id, kurz, name, art, ort) values ('00000000-0000-0000-0000-000000000b01', 'STB', 'Steuerberatung Test mbB', 'steuerberatung', 'Olpe');
insert into benutzer (id, name, email, status, kanzlei_id, kanzlei_admin) values
  ('00000000-0000-0000-0000-000000000021', 'Kanzleichefin', 'chefin@stb.example', 'aktiv', '00000000-0000-0000-0000-000000000b01', true);
select test.ok('Betreiber legt Kanzlei und ihre Administratorin an', exists (select 1 from kanzleien where kurz = 'STB'));
select test.ok('Betreiber legt keine gewöhnlichen Benutzer in fremden Kanzleien an',
  test.scheitert($q$insert into benutzer (id, name, email, status, kanzlei_id) values ('00000000-0000-0000-0000-000000000029', 'X', 'x@stb.example', 'aktiv', '00000000-0000-0000-0000-000000000b01')$q$));
select test.ok('Betreiber legt keine Mandanten in fremden Kanzleien an',
  test.scheitert($q$insert into mandanten (id, kurz, name, kanzlei_id) values ('00000000-0000-0000-0000-0000000000a8', 'X', 'Fremd', '00000000-0000-0000-0000-000000000b01')$q$));
select test.ok('Eine zweite Betreiber-Kanzlei ist nicht möglich',
  test.scheitert($q$insert into kanzleien (kurz, name, art, betreiber) values ('ZWEI', 'Zweiter Betreiber', 'beratung', true)$q$));

-- Die Kanzlei-Administratorin legt Mandanten und eine Mitarbeiterin an
select test.als('00000000-0000-0000-0000-000000000021');
insert into mandanten (id, kurz, name) values
  ('00000000-0000-0000-0000-0000000000a5', 'MM', 'Bäckerei Test GmbH'),
  ('00000000-0000-0000-0000-0000000000a6', 'HB', 'Holzbau Test KG');
insert into benutzer (id, name, email, status) values ('00000000-0000-0000-0000-000000000022', 'Mitarbeiterin', 'team@stb.example', 'aktiv');
insert into benutzer_mandanten values ('00000000-0000-0000-0000-000000000022', '00000000-0000-0000-0000-0000000000a5', 'berater');
select test.ok('Neue Mandanten und Benutzer gehören zur Kanzlei der Administratorin; Kürzel „MM“ gibt es je Kanzlei einmal',
  (select count(*) from mandanten where kanzlei_id = '00000000-0000-0000-0000-000000000b01') = 2
  and (select kanzlei_id from benutzer where id = '00000000-0000-0000-0000-000000000022') = '00000000-0000-0000-0000-000000000b01');
select test.ok('Kürzel doppelt in derselben Kanzlei wird abgelehnt',
  test.scheitert($q$insert into mandanten (kurz, name) values ('mm', 'Doppelt GmbH')$q$));
select test.ok('Administratorin hat alle Rechte und Sonderrechte in ihren Mandanten',
  recht('00000000-0000-0000-0000-0000000000a5', 'bwa') = 2 and recht('00000000-0000-0000-0000-0000000000a6', 'benutzer') = 2
  and sonderrecht('00000000-0000-0000-0000-0000000000a6', 'gehalt'));
select test.ok('Administratorin sieht weder Mandanten noch Benutzer des Betreibers',
  not exists (select 1 from mandanten where id = '00000000-0000-0000-0000-0000000000a1') and recht('00000000-0000-0000-0000-0000000000a1', 'bwa') = 0
  and not exists (select 1 from benutzer where id = '00000000-0000-0000-0000-000000000002'));
select test.ok('Administratorin ernennt keine Betreiber-Administratoren',
  test.scheitert($q$update benutzer set ist_admin = true where id = '00000000-0000-0000-0000-000000000022'$q$));
select test.ok('Administratorin verschiebt keine Benutzer in eine andere Kanzlei',
  test.scheitert($q$update benutzer set kanzlei_id = betreiber_kanzlei() where id = '00000000-0000-0000-0000-000000000022'$q$));
select test.ok('Ein Mandant wechselt nicht die Kanzlei',
  test.scheitert($q$update mandanten set kanzlei_id = betreiber_kanzlei() where id = '00000000-0000-0000-0000-0000000000a6'$q$));

-- Mitarbeiterin: nur der zugeordnete Mandant
select test.als('00000000-0000-0000-0000-000000000022');
select test.ok('Mitarbeiterin sieht nur ihren Mandanten', (select count(*) from mandanten) = 1 and hat_zugang('00000000-0000-0000-0000-0000000000a5')
  and not hat_zugang('00000000-0000-0000-0000-0000000000a6') and recht('00000000-0000-0000-0000-0000000000a5', 'bwa') = 2);
select test.ok('… und legt keine Benutzer oder Mandanten an',
  test.scheitert($q$insert into benutzer (id, name, email, status) values ('00000000-0000-0000-0000-000000000028', 'Y', 'y@stb.example', 'aktiv')$q$)
  and test.scheitert($q$insert into mandanten (kurz, name) values ('NEU', 'Neu GmbH')$q$));

-- Betreiber: keine Mandanten, Zahlen oder Benutzer der Kanzlei außer ihrer Administratorin; Übersicht nur mit Zahlen
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Betreiber sieht die Mandanten der Kanzlei nicht',
  not exists (select 1 from mandanten where kanzlei_id = '00000000-0000-0000-0000-000000000b01') and recht('00000000-0000-0000-0000-0000000000a5', 'bwa') = 0
  and not hat_zugang('00000000-0000-0000-0000-0000000000a5') and not sonderrecht('00000000-0000-0000-0000-0000000000a5', 'gehalt'));
select test.ok('Betreiber sieht die Administratorin, nicht die Mitarbeiterin',
  exists (select 1 from benutzer where id = '00000000-0000-0000-0000-000000000021') and not exists (select 1 from benutzer where id = '00000000-0000-0000-0000-000000000022'));
select test.ok('Übersicht: Kanzlei mit 2 Mandanten und 2 Benutzern, ohne Namen der Mandanten',
  (select mandanten = 2 and benutzer = 2 and support_aktiv = 0 from kanzleien_uebersicht() where kurz = 'STB'));
select test.ok('Betreiber behält alle Rechte in der eigenen Kanzlei', recht('00000000-0000-0000-0000-0000000000a1', 'bwa') = 2 and hat_zugang('00000000-0000-0000-0000-0000000000a2'));
select test.ok('Betreiber sieht das Protokoll der Mandanten der Kanzlei nicht',
  not exists (select 1 from protokoll where mandant_id = '00000000-0000-0000-0000-0000000000a5' or (kanzlei_id = '00000000-0000-0000-0000-000000000b01' and benutzer_id <> '00000000-0000-0000-0000-000000000001'))
  and exists (select 1 from protokoll where tabelle = 'kanzleien' and aktion = 'INSERT'));

-- Befristeter Support-Zugriff: von der Kanzlei erteilt, nur lesen, ohne Befunde und Sonderrechte
select test.als('00000000-0000-0000-0000-000000000021');
select test.ok('Support länger als 14 Tage wird abgelehnt',
  test.scheitert($q$insert into support_zugriffe (kanzlei_id, benutzer_id, grund, bis, erteilt_von) values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000002', 'Fehlersuche', now() + interval '30 days', delta.ich())$q$));
select test.ok('Support nur für Benutzer des Betreibers',
  test.scheitert($q$insert into support_zugriffe (kanzlei_id, benutzer_id, grund, bis, erteilt_von) values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-000000000022', 'x', now() + interval '1 day', delta.ich())$q$));
insert into support_zugriffe (kanzlei_id, mandant_id, benutzer_id, grund, bis, erteilt_von)
values ('00000000-0000-0000-0000-000000000b01', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000002', 'Import der SuSa prüfen', now() + interval '7 days', delta.ich());
select test.ok('Erteilung steht im Protokoll der Kanzlei', exists (select 1 from protokoll where tabelle = 'support_zugriffe' and aktion = 'SUPPORT' and text like 'Lisa Vogt: Lesezugriff bis %Import der SuSa prüfen'));
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Support liest den freigegebenen Mandanten, ohne Befunde, ohne Sonderrechte, nichts anderes',
  hat_zugang('00000000-0000-0000-0000-0000000000a5') and recht('00000000-0000-0000-0000-0000000000a5', 'bwa') = 1 and recht('00000000-0000-0000-0000-0000000000a5', 'planung') = 1
  and recht('00000000-0000-0000-0000-0000000000a5', 'befunde') = 0 and not sonderrecht('00000000-0000-0000-0000-0000000000a5', 'gehalt')
  and not hat_zugang('00000000-0000-0000-0000-0000000000a6') and rolle_im_mandant('00000000-0000-0000-0000-0000000000a5') = 'support');
select test.ok('Support sieht den eigenen Zugriff', (select count(*) from support_zugriffe) = 1);
select test.als('00000000-0000-0000-0000-000000000021');
select test.ok('Support-Zugriff lässt sich nicht verlängern oder löschen',
  test.scheitert($q$update support_zugriffe set bis = bis + interval '1 day'$q$) and test.scheitert($q$delete from support_zugriffe$q$));
update support_zugriffe set beendet_am = now();
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Nach dem Beenden kein Zugang mehr', not hat_zugang('00000000-0000-0000-0000-0000000000a5') and recht('00000000-0000-0000-0000-0000000000a5', 'bwa') = 0);

-- Gastzugang: die Kanzlei lädt Soll-Ist-IQ zu einem Mandanten ein, über die E-Mail-Adresse
select test.als('00000000-0000-0000-0000-000000000022');
select test.ok('Nur die Administratorin lädt Gäste ein',
  test.scheitert($q$select gast_einladen('00000000-0000-0000-0000-0000000000a5', 'lisa@sollistiq.com', 'berater')$q$));
select test.als('00000000-0000-0000-0000-000000000021');
select test.ok('Unbekannte Adresse und feste Rolle werden abgelehnt',
  test.scheitert($q$select gast_einladen('00000000-0000-0000-0000-0000000000a6', 'unbekannt@example.com', 'berater')$q$)
  and test.scheitert($q$select gast_einladen('00000000-0000-0000-0000-0000000000a6', 'lisa@sollistiq.com', 'admin')$q$));
select test.ok('Gast eingeladen', gast_einladen('00000000-0000-0000-0000-0000000000a6', 'LISA@sollistiq.com', 'berater') = 'Lisa Vogt');
select test.ok('… die Administratorin sieht den Gast in ihrem Mandanten', exists (select 1 from benutzer where id = '00000000-0000-0000-0000-000000000002'));
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Gast arbeitet im Mandanten mit seiner Rolle und sieht die Kanzlei, nicht deren anderen Mandanten',
  recht('00000000-0000-0000-0000-0000000000a6', 'planung') = 2 and exists (select 1 from kanzleien where kurz = 'STB')
  and not hat_zugang('00000000-0000-0000-0000-0000000000a5'));
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Betreiber sieht den Gast-Mandanten trotzdem nicht', not hat_zugang('00000000-0000-0000-0000-0000000000a6'));

-- Kanzleieinträge im Protokoll sieht die Administratorin, nicht der Betreiber
select test.als('00000000-0000-0000-0000-000000000021');
select test.ok('Administratorin sieht das Protokoll ihrer Kanzlei (Benutzer, Mandanten, Support, Gast)',
  exists (select 1 from protokoll where tabelle = 'benutzer' and kanzlei_id = '00000000-0000-0000-0000-000000000b01')
  and exists (select 1 from protokoll where tabelle = 'mandanten' and aktion = 'INSERT') and exists (select 1 from protokoll where aktion = 'GAST'));
select test.ok('… aber keine Einträge des Betreibers', not exists (select 1 from protokoll where mandant_id = '00000000-0000-0000-0000-0000000000a1'));
reset role;
\echo 'Kanzlei-Ebene: alle Tests bestanden.'
