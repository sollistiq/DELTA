-- Rolle „Präsentation“ und Recht „Mustermandanten“ (setzt 10, 50 und 96 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;

select test.ok('Rolle Präsentation angelegt, nicht fest', exists (select 1 from rollen where id = 'praes' and name = 'Präsentation' and not fest));
select test.ok('… liest alle Fachbereiche, bearbeitet nichts', (select bool_and(value::int <= 1) from rollen, jsonb_each_text(rechte) where id = 'praes') and (select (rechte ->> 'planung')::int = 1 and (rechte ->> 'liquiditaet')::int = 1 from rollen where id = 'praes'));
select test.ok('… ohne Befunde und Benutzerverwaltung', (select (rechte ->> 'befunde')::int = 0 and (rechte ->> 'benutzer')::int = 0 and (rechte ->> 'zugriffe')::int = 0 from rollen where id = 'praes'));
select test.ok('… ohne Einzelbuchungen, Gehälter, Freigaben und Export', (select not (flags ->> 'buch')::boolean and not (flags ->> 'gehalt')::boolean and not (flags ->> 'frei')::boolean and not (flags ->> 'export')::boolean from rollen where id = 'praes'));

-- Präsentationsbenutzer mit Recht Mustermandanten, dem echten Mandanten a1 zugeordnet
insert into benutzer (id, name, email, ist_admin, status, mustermandanten) values ('00000000-0000-0000-0000-000000000010', 'Präsentation Test', 'praesentation@a1.test', false, 'aktiv', true) on conflict do nothing;
insert into benutzer_mandanten (benutzer_id, mandant_id, rolle_id) values ('00000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000000a1', 'praes') on conflict do nothing;

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000010');
select test.ok('Präsentation sieht die Mustermandanten', sieht_mustermandanten());
select test.ok('… liest die Planwerte des zugeordneten Mandanten', exists (select 1 from planwerte where mandant_id = '00000000-0000-0000-0000-0000000000a1'));
select test.ok('… ändert dort nichts', test.scheitert($q$insert into planwerte (plan_id, mandant_id, zeile, monat, wert) values ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '2026-12-01', 1)$q$));
select test.ok('… sieht keine Befunde und keine Einzelbuchungen', not exists (select 1 from befunde) and not exists (select 1 from bankumsaetze));
update benutzer set ist_admin = true where id = delta.ich();   -- Zeilenrechte: nur der Administrator pflegt Benutzer
select test.ok('… und macht sich nicht zum Administrator', not ist_admin());
select test.als('00000000-0000-0000-0000-000000000003');   -- Geschäftsführung ohne Recht
select test.ok('Geschäftsführung ohne Recht sieht keine Mustermandanten', not sieht_mustermandanten());
update benutzer set mustermandanten = true where id = delta.ich();
select test.ok('… und kann sich das Recht nicht selbst geben', not sieht_mustermandanten());
select test.als('00000000-0000-0000-0000-000000000001');   -- Administrator
select test.ok('Administrator sieht die Mustermandanten immer', sieht_mustermandanten());
update benutzer set mustermandanten = true where id = '00000000-0000-0000-0000-000000000003';
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung mit Recht sieht sie nun', sieht_mustermandanten());
reset role;
\echo 'Präsentation: alle Tests bestanden.'
