-- =====================================================================
-- Delta · Welche Migrationen sind in dieser Datenbank eingespielt?
-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run
-- Je Migration ein Merkmal, das erst sie anlegt (supabase/merkmale.txt). Ändert nichts.
-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier.
-- =====================================================================
select nr, inhalt, case when vorhanden then 'eingespielt' else 'offen' end as stand
from (values
  ('01', 'Mandanten und Rechte', to_regclass('delta.mandanten') is not null),
  ('02', 'Grunddaten (Funktionen, Rollen)', to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'admin')),
  ('03', 'Obligo', to_regclass('delta.obligo_posten') is not null),
  ('04', 'Anlagen zu Anfragen', to_regclass('delta.anfrage_anlagen') is not null),
  ('05', 'Risiko und Frühwarnung', to_regclass('delta.risiko_kennzahlen') is not null),
  ('06', 'Währung je Mandant', exists (select 1 from information_schema.columns where table_schema = 'delta' and table_name = 'mandanten' and column_name = 'wkz')),
  ('07', 'Zuordnung über KOST1/KOST2', to_regclass('delta.budget_stand') is not null and pg_get_viewdef('delta.budget_stand'::regclass) not like '%ELSE x.kost2%'),
  ('08', 'Buchungen im eigenen Budget', exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'delta' and p.proname = 'buchung_im_eigenen_budget')),
  ('09', 'USt-Sätze, Mindestliquidität, Rückstände', to_regclass('delta.konten_steuersatz') is not null),
  ('10', 'Rolle Bereichsleitung', to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'bereich')),
  ('11', 'Planung führend', to_regclass('delta.planwerte_verlauf') is not null),
  ('12', 'Teilpläne Investitionen und Finanzierung', to_regclass('delta.plan_anlagen') is not null),
  ('13', 'Teilplan Working Capital', to_regclass('delta.plan_laufzeiten') is not null),
  ('14', 'Mustermandanten und Präsentation', to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'praes')),
  ('15', 'Teilplan Personal', to_regclass('delta.plan_personal') is not null),
  ('16', 'Teilplan Leistung und Mengen, Formeln je Mandant', to_regclass('delta.plan_leistung') is not null),
  ('17', 'Personal: Beschäftigungsarten, Vollzeitäquivalente, Zeiterfassung', to_regclass('delta.zeiterfassung') is not null),
  ('18', 'Kanzlei-Ebene (Kanzleien, Kanzlei-Administratoren, Support-Zugriff)', to_regclass('delta.kanzleien') is not null)
) as m(nr, inhalt, vorhanden)
order by nr;
