-- Delta · Grunddaten: Funktionen, Sonderrechte, Standardrollen (entspricht dem Prototyp vom 03.12.2026)
set search_path = delta, public;

insert into delta.funktionen (id, name, gruppe, sort) values
  ('liquiditaet', 'Liquiditätsplanung', 'Liquidität', 1),
  ('wochen', '13-Wochen-Prognose', 'Liquidität', 2),
  ('budget', 'Budget-Ist-Vergleich', 'Liquidität', 3),
  ('transaktionen', 'Banktransaktionen', 'Liquidität', 4),
  ('erwartet', 'Erwartete Zahlungen', 'Liquidität', 5),
  ('cockpit', 'Cockpit', 'Controlling', 6),
  ('bwa', 'BWA', 'Controlling', 7),
  ('prognose', 'Prognose-BWA', 'Controlling', 8),
  ('bilanz', 'Bilanz', 'Controlling', 9),
  ('kennzahlen', 'Kennzahlen', 'Controlling', 10),
  ('planung', 'Pläne und Szenarien', 'Planung', 11),
  ('budgets', 'Budgets und Freigaben', 'Planung', 12),
  ('personal', 'Personal', 'Planung', 13),
  ('betrieb', 'Betriebskennzahlen', 'Betrieb', 14),
  ('berichte', 'Berichte', 'Ausgabe', 15),
  ('dashboards', 'Dashboards', 'Ausgabe', 16),
  ('daten', 'Daten und Import', 'Daten', 17),
  ('zugriffe', 'Zugriffe im Mandanten', 'Verwaltung', 18),
  ('benutzer', 'Benutzer und Rollen', 'Verwaltung', 19)
on conflict (id) do update set name = excluded.name, gruppe = excluded.gruppe, sort = excluded.sort;

insert into delta.sonderrechte (id, name) values
  ('buch', 'Einzelbuchungen und Bankumsätze sehen'),
  ('gehalt', 'Gehälter einzelner Personen sehen'),
  ('frei', 'Berichte für Mandanten freigeben'),
  ('export', 'Exportieren (PDF, Excel, CSV)'),
  ('allebud', 'Alle Budgets sehen (sonst nur eigene)')
on conflict (id) do update set name = excluded.name;

insert into delta.rollen (id, name, beschreibung, rechte, flags, fest) values
  ('admin', 'Administrator', 'Soll-Ist-IQ · alle Rechte, verwaltet Benutzer', '{"liquiditaet": 2, "wochen": 2, "budget": 2, "transaktionen": 2, "erwartet": 2, "cockpit": 2, "bwa": 2, "prognose": 2, "bilanz": 2, "kennzahlen": 2, "planung": 2, "budgets": 2, "personal": 2, "betrieb": 2, "berichte": 2, "dashboards": 2, "daten": 2, "zugriffe": 2, "benutzer": 2}'::jsonb, '{"buch": true, "gehalt": true, "frei": true, "export": true, "allebud": true}'::jsonb, true),
  ('berater', 'Berater', 'Soll-Ist-IQ · bearbeitet zugeordnete Mandanten', '{"liquiditaet": 2, "wochen": 2, "budget": 2, "transaktionen": 2, "erwartet": 2, "cockpit": 2, "bwa": 2, "prognose": 2, "bilanz": 2, "kennzahlen": 2, "planung": 2, "budgets": 2, "personal": 2, "betrieb": 2, "berichte": 2, "dashboards": 2, "daten": 2, "zugriffe": 1, "benutzer": 0}'::jsonb, '{"buch": true, "gehalt": true, "frei": true, "export": true, "allebud": true}'::jsonb, false),
  ('gf', 'Geschäftsführung Mandant', 'Sieht alles, plant mit, importiert nicht', '{"liquiditaet": 1, "wochen": 1, "budget": 1, "transaktionen": 1, "erwartet": 1, "cockpit": 1, "bwa": 1, "prognose": 1, "bilanz": 1, "kennzahlen": 1, "planung": 2, "budgets": 2, "personal": 1, "betrieb": 1, "berichte": 1, "dashboards": 1, "daten": 0, "zugriffe": 1, "benutzer": 0}'::jsonb, '{"buch": true, "gehalt": true, "frei": false, "export": true, "allebud": true}'::jsonb, false),
  ('buha', 'Buchhaltung Mandant', 'Liefert Daten, pflegt Bankkategorien, eigene Budgets', '{"liquiditaet": 2, "wochen": 2, "budget": 2, "transaktionen": 2, "erwartet": 2, "cockpit": 1, "bwa": 1, "prognose": 1, "bilanz": 1, "kennzahlen": 1, "planung": 0, "budgets": 2, "personal": 0, "betrieb": 0, "berichte": 1, "dashboards": 1, "daten": 2, "zugriffe": 0, "benutzer": 0}'::jsonb, '{"buch": true, "gehalt": false, "frei": false, "export": true, "allebud": false}'::jsonb, false),
  ('fert', 'Fertigungsleitung', 'Pflegt Betriebsdaten, eigene Budgets, keine Liquidität', '{"liquiditaet": 0, "wochen": 0, "budget": 0, "transaktionen": 0, "erwartet": 0, "cockpit": 0, "bwa": 0, "prognose": 0, "bilanz": 0, "kennzahlen": 0, "planung": 0, "budgets": 2, "personal": 0, "betrieb": 2, "berichte": 1, "dashboards": 0, "daten": 0, "zugriffe": 0, "benutzer": 0}'::jsonb, '{"buch": false, "gehalt": false, "frei": false, "export": false, "allebud": false}'::jsonb, false),
  ('bank', 'Bank (Firmenkundenberater)', 'Liest Berichte und Kennzahlen, keine Einzelbuchungen', '{"liquiditaet": 1, "wochen": 1, "budget": 1, "transaktionen": 0, "erwartet": 0, "cockpit": 1, "bwa": 1, "prognose": 1, "bilanz": 1, "kennzahlen": 1, "planung": 0, "budgets": 0, "personal": 0, "betrieb": 0, "berichte": 1, "dashboards": 1, "daten": 0, "zugriffe": 0, "benutzer": 0}'::jsonb, '{"buch": false, "gehalt": false, "frei": false, "export": true, "allebud": false}'::jsonb, false)
on conflict (id) do nothing;  -- angepasste Rollen nicht überschreiben
