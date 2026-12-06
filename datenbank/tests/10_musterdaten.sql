-- Musterdaten für die Rechteprüfung (als Datenbank-Administrator einspielen)
set search_path = delta, public;
insert into mandanten (id, kurz, name, branche) values
  ('00000000-0000-0000-0000-0000000000a1', 'MM', 'Musterfirma Metallbau GmbH', 'Metall'),
  ('00000000-0000-0000-0000-0000000000a2', 'ST', 'Muster Stanztechnik KG', 'Metall');
insert into benutzer (id, name, email, ist_admin, status) values
  ('00000000-0000-0000-0000-000000000001', 'Patrick', 'patrick@sollistiq.com', true, 'aktiv'),
  ('00000000-0000-0000-0000-000000000002', 'Lisa Vogt', 'lisa@sollistiq.com', false, 'aktiv'),
  ('00000000-0000-0000-0000-000000000003', 'Thomas Krämer', 'gf@musterfirma-metallbau.de', false, 'aktiv'),
  ('00000000-0000-0000-0000-000000000004', 'Sabine Hesse', 'buchhaltung@musterfirma-metallbau.de', false, 'aktiv'),
  ('00000000-0000-0000-0000-000000000005', 'Marco Schulte', 'fertigung@musterfirma-metallbau.de', false, 'aktiv'),
  ('00000000-0000-0000-0000-000000000006', 'Sparkasse Firmenkunden', 'firmenkunden@sparkasse.example', false, 'aktiv'),
  ('00000000-0000-0000-0000-000000000007', 'Nadine Arndt', 'n.arndt@stanztechnik.example', false, 'deaktiviert');
insert into benutzer_mandanten values
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'berater'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'berater'),
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'gf'),
  ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a1', 'buha'),
  ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000a1', 'fert'),
  ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000a1', 'bank'),
  ('00000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000a2', 'gf');
insert into zugriffe values
  ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000a1', 'kennzahlen', 1),
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'daten', 1);
insert into konten (mandant_id, nr, name, bwa_position, kostenart) values
  ('00000000-0000-0000-0000-0000000000a1', '4400', 'Erlöse 19 % USt', 'umsatz', null),
  ('00000000-0000-0000-0000-0000000000a1', '5100', 'Wareneingang', 'material', 'mat'),
  ('00000000-0000-0000-0000-0000000000a1', '4805', 'Reparatur und Instandhaltung', 'sonstige', 'inst'),
  ('00000000-0000-0000-0000-0000000000a1', '6600', 'Werbekosten', 'sonstige', 'mark'),
  ('00000000-0000-0000-0000-0000000000a1', '6495', 'Wartungskosten für Hard- und Software', 'sonstige', 'it'),
  ('00000000-0000-0000-0000-0000000000a2', '4400', 'Erlöse 19 % USt', 'umsatz', null);
insert into salden values
  ('00000000-0000-0000-0000-0000000000a1', '4400', '2026-10-01', -1109000, null),
  ('00000000-0000-0000-0000-0000000000a1', '5100', '2026-10-01', 412000, null),
  ('00000000-0000-0000-0000-0000000000a2', '4400', '2026-10-01', -388000, null);
insert into buchungen (mandant_id, datum, beleg, konto, gegenkonto, text, partner, kost1, betrag) values
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-12', 'ER-8812', '5100', '70010', 'Rundstahl', 'Stahlhandel Westfalen GmbH', 'KST 100', 48200),
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-20', 'ER-8840', '5100', '70020', 'Bleche', 'Blechcenter Ruhr GmbH', 'KST 200', 51200),
  ('00000000-0000-0000-0000-0000000000a1', '2026-09-03', 'ER-8701', '4805', '70030', 'Wartung', 'Werkzeugbau Kessler', 'KST 200', 9400),
  ('00000000-0000-0000-0000-0000000000a1', '2026-10-28', 'AR-3310', '4400', '10010', 'Rechnung', 'Nordic Crane AS', null, -228000);
insert into bankumsaetze (mandant_id, bankkonto, datum, text, betrag, kategorie) values
  ('00000000-0000-0000-0000-0000000000a1', 'Sparkasse Olpe', '2026-11-28', 'Nordic Crane AS · RE 33101', 102791.46, 'kunden'),
  ('00000000-0000-0000-0000-0000000000a2', 'Volksbank', '2026-11-27', 'Kunde X', 12000, 'kunden');
insert into mitarbeiter (id, mandant_id, name, rolle) values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'Jan Becker', 'Schichtleitung');
insert into gehaelter values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 52000, 62400);
insert into plaene (id, mandant_id, name, jahr, grundlage, status) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'Budget 2026', 2026, true, 'freigegeben'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'Forecast Q4', 2026, false, 'entwurf');
insert into planwerte (plan_id, mandant_id, zeile, monat, wert) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '2026-12-01', 1150000),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'umsatz', '2026-12-01', 1120000);
insert into budget_regeln (mandant_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into budgets (id, mandant_id, jahr, art, code, name, verantwortlich) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 2026, 'kst', 'KST 100', 'Dreherei', '00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000a1', 2026, 'kst', 'KST 200', 'Schweißerei', '00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-0000000000a1', 2026, 'kst', 'KST 500', 'Vertrieb', '00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-0000000000b6', '00000000-0000-0000-0000-0000000000a1', 2026, 'kst', 'KST 600', 'Verwaltung', '00000000-0000-0000-0000-000000000004');
-- Budget = Plan: Budgetbeträge stehen als KOST-Zeilen im Plan „Budget 2026“ (Grundlage), je Monat ein Zwölftel, Rest im Dezember
insert into planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert)
select '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', z.zeile, z.konto, z.kost1, '', make_date(2026, m, 1),
       case when m = 12 then z.betrag - 11 * round(z.betrag / 12, 2) else round(z.betrag / 12, 2) end
from (values ('material', '5100', '100', 620000), ('material', '5100', '200', 540000), ('sonstige', '4805', '200', 58000),
             ('sonstige', '6600', '500', 36000), ('sonstige', '6495', '600', 42000)) z(zeile, konto, kost1, betrag), generate_series(1, 12) m;
insert into bestellungen (mandant_id, budget_id, kostenart, nr, lieferant, text, betrag) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b2', 'mat', 'B-26-1176', 'Blechcenter Ruhr GmbH', 'Bleche S355, 24 t', 41200);
