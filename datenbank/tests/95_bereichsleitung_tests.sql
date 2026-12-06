-- Rolle „Bereichsleitung“ (setzt 10 und 20 voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set search_path = delta, test, public;

select test.ok('Rolle Bereichsleitung angelegt', exists (select 1 from rollen where id = 'bereich' and name = 'Bereichsleitung' and not fest));
select test.ok('… mit den Rechten der Fertigungsleitung', (select rechte from rollen where id = 'bereich') = (select rechte from rollen where id = 'fert'));
select test.ok('… eigene Budgets bearbeiten, Obligo lesen, keine Liquidität',
  (select (rechte ->> 'budgets')::int = 2 and (rechte ->> 'obligo')::int = 1 and (rechte ->> 'liquiditaet')::int = 0 from rollen where id = 'bereich'));

-- Musterbenutzerin mit Rolle Bereichsleitung im Mandanten a1, verantwortet KST 500 (Vertrieb)
insert into benutzer (id, name, email, ist_admin, status) values ('00000000-0000-0000-0000-000000000009', 'Bereichsleitung Test', 'einkauf@a1.test', false, 'aktiv') on conflict do nothing;
insert into benutzer_mandanten (benutzer_id, mandant_id, rolle_id) values ('00000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000a1', 'bereich') on conflict do nothing;
update budgets set verantwortlich = '00000000-0000-0000-0000-000000000009' where mandant_id = '00000000-0000-0000-0000-0000000000a1' and code = 'KST 500';

set role delta_app;
select test.als('00000000-0000-0000-0000-000000000009');
select test.ok('Bereichsleitung sieht ihr Budget', exists (select 1 from budgets where code = 'KST 500'));
select test.ok('… aber keine fremden Budgets', not exists (select 1 from budgets where code <> 'KST 500'));
select test.ok('… und keine Liquidität', not exists (select 1 from bankumsaetze));
reset role;
\echo 'Bereichsleitung: alle Tests bestanden.'
