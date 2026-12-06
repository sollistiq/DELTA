-- Planung in Delta: Grundlage, Planwerte je Konto und KOST, Verlauf, Budget = Plan (setzt 10, 20 und 95 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;

-- Aufbau (als Datenbank-Administrator)
select test.ok('Die Tabelle budget_positionen gibt es nicht mehr (Budget = Plan)', to_regclass('delta.budget_positionen') is null);
select test.ok('Je Mandant und Jahr nur eine Grundlage', test.scheitert($q$update plaene set grundlage = true where id = '00000000-0000-0000-0000-0000000000f2'$q$));
select test.ok('Grundlage nur im Hauptszenario', test.scheitert($q$insert into plaene (mandant_id, name, jahr, szenario, grundlage) values ('00000000-0000-0000-0000-0000000000a1', 'Optimistisch 2027', 2027, 'opt', true)$q$));
select test.ok('Ein freigegebener Plan bleibt freigegeben', test.scheitert($q$update plaene set status = 'entwurf' where id = '00000000-0000-0000-0000-0000000000f1'$q$));
select test.ok('Ein freigegebener Plan lässt sich nicht löschen', test.scheitert($q$delete from plaene where id = '00000000-0000-0000-0000-0000000000f1'$q$));
select test.ok('Monat außerhalb des Planjahres wird abgelehnt', test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, konto, monat, wert) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '2027-01-01', 1)$q$));
select test.ok('KOST nur zusammen mit einem Konto', test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, kost1, monat, wert) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'material', '100', '2026-03-01', 1)$q$));
select test.ok('Verlauf: jede Planzeile beim Anlegen erfasst', (select count(*) from planwerte_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f1' and alt is null) = (select count(*) from planwerte where plan_id = '00000000-0000-0000-0000-0000000000f1'));
select test.ok('Verlauf lässt sich nicht ändern', test.scheitert($q$update planwerte_verlauf set neu = 0$q$));
select test.ok('Verlauf lässt sich nicht löschen', test.scheitert($q$delete from planwerte_verlauf$q$));

set role delta_app;
-- Geschäftsführung: Recht Planung und Budgets zum Bearbeiten, Sonderrecht „Alle Budgets sehen“
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Budget KST 200 = 540.000 + 58.000 aus den KOST-Zeilen des Plans', (select budget from budget_stand where code = 'KST 200') = 598000);
select test.ok('Budget je Kostenart aus dem Plan (Instandhaltung KST 200 = 58.000)', (select betrag from budget_positionen_plan p join budgets b on b.id = p.budget_id where b.code = 'KST 200' and p.kostenart = 'inst') = 58000);
select test.ok('Budgetänderung nach Freigabe ohne Grund wird abgelehnt', test.scheitert($q$update planwerte set wert = wert + 1000 where plan_id = '00000000-0000-0000-0000-0000000000f1' and konto = '5100' and kost1 = '200' and monat = '2026-12-01'$q$));
select set_config('delta.grund', 'Umschichtung aus KST 100', false);
with u as (update planwerte set wert = wert + 1000 where plan_id = '00000000-0000-0000-0000-0000000000f1' and konto = '5100' and kost1 = '200' and monat = '2026-12-01' returning 1)
select test.ok('… mit Grund möglich', (select count(*) from u) = 1);
select test.ok('Budget KST 200 folgt dem Plan (599.000)', (select budget from budget_stand where code = 'KST 200') = 599000);
select test.ok('Verlauf: alt → neu, Grund, wer, nach Freigabe', exists (select 1 from planwerte_verlauf where konto = '5100' and kost1 = '200' and monat = '2026-12-01' and neu = alt + 1000 and grund = 'Umschichtung aus KST 100' and nach_freigabe and geaendert_von = '00000000-0000-0000-0000-000000000003'));
with u as (update planwerte set wert = 2 where plan_id = '00000000-0000-0000-0000-0000000000f1' and kost1 = '' and kost2 = '' returning 1)
select test.ok('Zeilen ohne KOST im freigegebenen Plan bleiben gesperrt, auch mit Grund', (select count(*) from u) = 0);
select set_config('delta.grund', '', false);
insert into planwerte (plan_id, mandant_id, zeile, konto, kost1, monat, wert) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'material', '5100', '100', '2026-11-01', 5000);
select test.ok('Entwurf: KOST-Zeile angelegt, im Verlauf ohne Grund', exists (select 1 from planwerte_verlauf where plan_id = '00000000-0000-0000-0000-0000000000f2' and kost1 = '100' and alt is null and neu = 5000 and not nach_freigabe));
select test.ok('Ein Entwurf ohne Grundlage ändert kein Budget (KST 100 = 620.000)', (select budget from budget_stand where code = 'KST 100') = 620000);
update plaene set grundlage = false where id = '00000000-0000-0000-0000-0000000000f1';
update plaene set grundlage = true where id = '00000000-0000-0000-0000-0000000000f2';
select test.ok('Neue Grundlage: Budget KST 100 kommt aus dem Forecast (5.000)', (select budget from budget_stand where code = 'KST 100') = 5000);
update plaene set grundlage = false where id = '00000000-0000-0000-0000-0000000000f2';
update plaene set grundlage = true where id = '00000000-0000-0000-0000-0000000000f1';

-- Bereichsleitung (aus 95): verantwortet KST 500, ohne Recht Planung und ohne „Alle Budgets sehen“
select test.als('00000000-0000-0000-0000-000000000009');
select test.ok('Bereichsleitung sieht ihr Budget aus dem Plan (KST 500 = 36.000)', (select budget from budget_stand where code = 'KST 500') = 36000);
select test.ok('… aber nicht den Plan selbst', (select count(*) from planwerte) = 0);
with u as (update planwerte set wert = 1 where kost1 = '500' returning 1)
select test.ok('… und ändert ihr Budget nicht selbst (dafür gibt es Anfragen)', (select count(*) from u) = 0);
select test.ok('… sieht den Verlauf ihres Budgets', exists (select 1 from planwerte_verlauf where kost1 = '500'));
select test.ok('… aber keinen anderen Verlauf', not exists (select 1 from planwerte_verlauf where kost1 <> '500'));
reset role;
\echo 'Planung: alle Tests bestanden.'
