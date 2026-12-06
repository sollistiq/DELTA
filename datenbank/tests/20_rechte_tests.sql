-- Rechteprüfung: jeder Test meldet OK oder bricht mit FEHLER ab
\set ON_ERROR_STOP 1
set client_min_messages = notice;
create schema if not exists test;
create or replace function test.ok(beschreibung text, bedingung boolean) returns void language plpgsql as $$
begin
  if bedingung is distinct from true then raise exception 'FEHLER: %', beschreibung; end if;
  raise notice 'OK  %', beschreibung;
end $$;
create or replace function test.scheitert(sql text) returns boolean language plpgsql as $$
begin
  execute sql; return false;
exception when others then return true;
end $$;
create or replace function test.als(benutzer text) returns void language sql as $$
  select set_config('app.user_id', benutzer, false);
$$;
grant usage on schema test to delta_app;
grant execute on all functions in schema test to delta_app;

set role delta_app;
set search_path = delta, test, public;

-- Ohne Anmeldung
select test.als('');
select test.ok('Ohne Anmeldung ist kein Mandant sichtbar', (select count(*) from mandanten) = 0);
select test.ok('Ohne Anmeldung sind keine Salden sichtbar', (select count(*) from salden) = 0);

-- Fertigungsleitung (Marco)
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Fertigung sieht nur den eigenen Mandanten', (select count(*) from mandanten) = 1);
select test.ok('Fertigung sieht keine Bankumsätze (keine Liquidität)', (select count(*) from bankumsaetze) = 0);
select test.ok('Fertigung sieht nur die Buchungen ihrer eigenen Budgets (KST 100 und 200)', (select count(*) from buchungen) = 3 and not exists (select 1 from buchungen where kost1 is null));
select test.ok('Fertigung sieht Salden, weil Kennzahlen im Mandanten freigegeben sind', (select count(*) from salden) = 2);
select test.ok('Fertigung sieht nur eigene Budgets (2 von 4)', (select count(*) from budgets) = 2);
select test.ok('Fertigung sieht „ausgegeben“ ihrer Budgets ohne Einzelbuchungen', (select ausgegeben from budget_stand where code = 'KST 200') = 60600);
select test.ok('Fertigung sieht keine Gehälter', (select count(*) from gehaelter) = 0);
select test.ok('Fertigung kann keine Salden importieren', test.scheitert($q$insert into salden values ('00000000-0000-0000-0000-0000000000a1','4400','2026-11-01',-1,null)$q$));

-- Anfrage über 10.000 € in KST 200: Stufe 1 Marco, Stufe 2 Geschäftsführung
insert into budget_anfragen (mandant_id, budget_id, kostenart, text, lieferant, betrag, antragsteller)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'inst', 'Schweißgerät 500 A', 'Schweißtechnik Bode GmbH', 14800, 'Jan Becker');
select test.ok('Freigabeweg hat zwei Stufen', (select jsonb_array_length(stufen) from budget_anfragen where text = 'Schweißgerät 500 A') = 2);
select test.ok('Status lässt sich nicht direkt ändern', test.scheitert($q$update budget_anfragen set status = 'freigegeben'$q$));
select test.ok('Anfrage für fremdes Budget (Vertrieb) wird abgewiesen', test.scheitert($q$insert into budget_anfragen (mandant_id, budget_id, kostenart, text, betrag) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000b5','mark','Anzeige',500)$q$));

select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung kann Stufe 1 nicht vorwegnehmen', test.scheitert($q$select anfrage_entscheiden((select id from budget_anfragen where text = 'Schweißgerät 500 A'), true)$q$));
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Marco gibt Stufe 1 frei, Anfrage bleibt offen', anfrage_entscheiden((select id from budget_anfragen where text = 'Schweißgerät 500 A'), true) = 'offen');
select test.ok('Marco kann Stufe 2 nicht selbst freigeben', test.scheitert($q$select anfrage_entscheiden((select id from budget_anfragen where text = 'Schweißgerät 500 A'), true)$q$));
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung gibt Stufe 2 frei', anfrage_entscheiden((select id from budget_anfragen where text = 'Schweißgerät 500 A'), true) = 'freigegeben');
select test.ok('Freigabe zählt als zugesagt (41.200 + 14.800)', (select zugesagt from budget_stand where code = 'KST 200') = 56000);
select test.ok('Zwei Freigabeschritte gespeichert', (select count(*) from freigabe_schritte) = 2);

-- Geschäftsführung (Thomas)
select test.ok('Geschäftsführung sieht alle 4 Budgets', (select count(*) from budgets) = 4);
select test.ok('Geschäftsführung sieht Einzelbuchungen', (select count(*) from buchungen) = 4);
select test.ok('Geschäftsführung sieht keinen fremden Mandanten', (select count(*) from salden where mandant_id = '00000000-0000-0000-0000-0000000000a2') = 0);
select test.ok('Geschäftsführung darf Daten nur lesen (Abweichung im Mandanten)', test.scheitert($q$insert into salden values ('00000000-0000-0000-0000-0000000000a1','4400','2026-11-01',-1,null)$q$));
with u as (update planwerte set wert = 1 where plan_id = '00000000-0000-0000-0000-0000000000f1' and kost1 = '' and kost2 = '' returning 1) select test.ok('Freigegebener Plan ist gesperrt (0 Zeilen ohne KOST geändert)', (select count(*) from u) = 0);
with u as (update planwerte set wert = 1130000 where plan_id = '00000000-0000-0000-0000-0000000000f2' returning 1) select test.ok('Entwurf lässt sich ändern', (select count(*) from u) = 1);
select test.ok('Geschäftsführung kann Zugriffe nur lesen', test.scheitert($q$insert into zugriffe values ('00000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-0000000000a1','liquiditaet',2)$q$));
insert into kommentare (mandant_id, kennzahl, datenstand, text) values ('00000000-0000-0000-0000-0000000000a1', 'ebitda', '2026-10-01', 'Einmalauftrag Nordic Crane');
select test.ok('Kommentar gespeichert', (select count(*) from kommentare) = 1);
select test.ok('Kommentar lässt sich nicht ändern', test.scheitert($q$update kommentare set text = 'x'$q$));
select test.ok('Kommentar lässt sich nicht löschen', test.scheitert($q$delete from kommentare$q$));
select test.ok('Kommentar im Namen eines anderen wird abgewiesen', test.scheitert($q$insert into kommentare (mandant_id, kennzahl, datenstand, text, autor_id) values ('00000000-0000-0000-0000-0000000000a1','ebitda','2026-10-01','x','00000000-0000-0000-0000-000000000005')$q$));

-- Bank
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht Salden', (select count(*) from salden) = 2);
select test.ok('Bank sieht keine Einzelbuchungen', (select count(*) from buchungen) = 0);
select test.ok('Bank sieht keine Bankumsätze', (select count(*) from bankumsaetze) = 0);
select test.ok('Bank sieht keine Budgets', (select count(*) from budgets) = 0);
select test.ok('Bank sieht kein Protokoll', (select count(*) from protokoll) = 0);

-- Buchhaltung (Sabine)
select test.als('00000000-0000-0000-0000-000000000004');
select test.ok('Buchhaltung sieht nur ihr Budget', (select count(*) from budgets) = 1);
select test.ok('Buchhaltung sieht keine Gehälter', (select count(*) from gehaelter) = 0);
with u as (update bankumsaetze set kategorie = 'kunden' returning 1) select test.ok('Buchhaltung kann Bankumsätze kategorisieren', (select count(*) from u) = 1);

-- Deaktivierter Benutzer
select test.als('00000000-0000-0000-0000-000000000007');
select test.ok('Deaktivierter Benutzer sieht nichts', (select count(*) from mandanten) = 0);

-- Berater und Administrator
select test.als('00000000-0000-0000-0000-000000000002');
select test.ok('Berater sieht seine zwei Mandanten', (select count(*) from mandanten) = 2);
with u as (update rollen set name = 'x' returning 1) select test.ok('Berater kann Rollen nicht ändern', (select count(*) from u) = 0);
select test.als('00000000-0000-0000-0000-000000000001');
insert into zugriffe values ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000a1', 'liquiditaet', 1);
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Nach Freigabe durch den Admin sieht die Fertigung die Liquidität (Funktion)', recht('00000000-0000-0000-0000-0000000000a1', 'liquiditaet') = 1);
select test.ok('… Bankumsätze aber weiter nicht, weil das Sonderrecht fehlt', (select count(*) from bankumsaetze) = 0);

-- Protokoll
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Protokoll enthält die Freigaben', (select count(*) from protokoll where aktion = 'FREIGABE') = 2);
select test.ok('Protokoll enthält die Rechteänderung mit Benutzer', (select count(*) from protokoll where tabelle = 'zugriffe' and benutzer_id = '00000000-0000-0000-0000-000000000001') = 1);
select test.ok('Protokoll lässt sich nicht löschen', test.scheitert($q$delete from protokoll$q$));
reset role;
select test.ok('… auch nicht als Datenbank-Administrator', test.scheitert($q$delete from delta.protokoll$q$));
\echo 'Alle Tests bestanden.'
