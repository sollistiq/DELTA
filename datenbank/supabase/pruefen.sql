-- =====================================================================
-- Delta · Welche Migrationen sind in dieser Datenbank eingespielt?
-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run
-- Je Migration wird ein Merkmal geprüft, das erst sie anlegt. Ändert nichts.
-- =====================================================================
select nr, inhalt, case when vorhanden then 'eingespielt' else 'offen' end as stand
from (values
  ('01', 'Mandanten und Rechte',                       to_regclass('delta.mandanten') is not null),
  ('02', 'Grunddaten (Funktionen, Rollen)',            to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'admin')),
  ('03', 'Obligo',                                     to_regclass('delta.obligo_posten') is not null),
  ('04', 'Anlagen zu Anfragen',                        to_regclass('delta.anfrage_anlagen') is not null),
  ('05', 'Risiko und Frühwarnung',                     to_regclass('delta.risiko_schwellen') is not null),
  ('06', 'Währung je Mandant',                         exists (select 1 from information_schema.columns where table_schema = 'delta' and table_name = 'mandanten' and column_name = 'wkz')),
  ('07', 'Zuordnung über KOST1/KOST2',                 to_regclass('delta.budget_stand') is not null and pg_get_viewdef('delta.budget_stand'::regclass) not like '%ELSE x.kost2%'),
  ('08', 'Buchungen im eigenen Budget',                exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'delta' and p.proname = 'buchung_im_eigenen_budget')),
  ('09', 'USt-Sätze, Mindestliquidität, Rückstände',   to_regclass('delta.konten_steuersatz') is not null),
  ('10', 'Rolle Bereichsleitung',                      to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'bereich')),
  ('11', 'Planung führend',                            to_regclass('delta.planwerte_verlauf') is not null),
  ('12', 'Teilpläne Investitionen und Finanzierung',   to_regclass('delta.plan_anlagen') is not null),
  ('13', 'Teilplan Working Capital',                   to_regclass('delta.plan_laufzeiten') is not null),
  ('14', 'Mustermandanten und Präsentation',           to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'praes'))
) as m(nr, inhalt, vorhanden)
order by nr;
