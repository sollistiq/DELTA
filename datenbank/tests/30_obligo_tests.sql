-- Obligo: Import, Bewertung, keine Doppelzählung, Rechte (setzt 20_rechte_tests.sql voraus)
\set ON_ERROR_STOP 1
set client_min_messages = notice;
set role delta_app;
set search_path = delta, test, public;

select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Freigegebene Anfrage hat die Nummer A-0101', (select nr from budget_anfragen where text = 'Schweißgerät 500 A') = 'A-0101');
select test.ok('KST 200 vor dem Import: ERP-Bestellung 41.200 + Freigabe 14.800', (select zugesagt from budget_stand where code = 'KST 200') = 56000);

-- Import durch die Buchhaltung (Recht Obligo: Bearbeiten)
select test.als('00000000-0000-0000-0000-000000000004');
select test.ok('Buchhaltung importiert 8 Belege', obligo_ersetzen('00000000-0000-0000-0000-0000000000a1', 'Candis-Export 03.12.2026.csv', 'Candis', $j$[
  {"art":"Rechnung","nr":"RE-BR-77120","lieferant":"Blechcenter Ruhr GmbH","kost1":"200","kostenart":"mat","bezug":"B-26-1176","belegdatum":"2026-11-24","faellig":"2026-12-24","netto":41200,"status":"frei","text":"Bleche S355"},
  {"art":"Rechnung","nr":"RE-559900","lieferant":"Schweißtechnik Bode GmbH","kost1":"200","kostenart":"inst","bezug":"A-0101","belegdatum":"2026-11-30","faellig":"2026-12-30","netto":14800,"status":"freigabe","text":"Schweißgerät"},
  {"art":"Rechnung","nr":"RE-ALT-1","lieferant":"Verzinkerei Lennetal GmbH","kost1":"200","kostenart":"fremd","belegdatum":"2026-10-12","faellig":"2026-11-11","netto":3000,"status":"gebucht","periode":"2026-10-01"},
  {"art":"Rechnung","nr":"RE-NOV-1","lieferant":"Verzinkerei Lennetal GmbH","kost1":"200","kostenart":"fremd","belegdatum":"2026-11-12","faellig":"2026-12-12","netto":2000,"status":"gebucht","periode":"2026-11-01"},
  {"art":"Rechnung","nr":"RE-PRUEF-1","lieferant":"Schrauben Lange KG","kost1":"200","kostenart":"mat","belegdatum":"2026-10-20","faellig":"2026-11-19","netto":1000,"status":"frei"},
  {"art":"Bestellung","nr":"B-26-1176","lieferant":"Blechcenter Ruhr GmbH","kost1":"200","kostenart":"mat","belegdatum":"2026-11-02","liefertermin":"2026-11-20","zahlungsziel_tage":30,"netto":41200,"status":"bestellt"},
  {"art":"Rechnung","nr":"RE-30311","lieferant":"Druckerei Lennetal","kost1":"500","kostenart":"mark","belegdatum":"2026-11-18","faellig":"2026-12-02","netto":900,"status":"frei"},
  {"art":"Rechnung","nr":"RE-OHNE-1","lieferant":"Bürobedarf Schmitt","belegdatum":"2026-12-01","faellig":"2026-12-15","netto":700,"status":"freigabe"}
]$j$::jsonb) = 8);
select test.ok('Direktes Schreiben in die Obligo-Tabelle ist gesperrt', test.scheitert($q$insert into obligo_posten (mandant_id, datenstand_id, art, nr, lieferant, belegdatum, netto, status) select mandant_id, id, 'Rechnung', 'X', 'Y', '2026-11-01', 1, 'frei' from datenstaende limit 1$q$));

-- Bewertung
select test.als('00000000-0000-0000-0000-000000000003');
select test.ok('Geschäftsführung sieht alle 8 Belege', (select count(*) from obligo_bewertet) = 8);
select test.ok('Gebucht in einem SuSa-Monat = im Ist', (select im_ist from obligo_bewertet where nr = 'RE-ALT-1'));
select test.ok('Gebucht, SuSa des Monats fehlt = noch Obligo', (select im_obligo from obligo_bewertet where nr = 'RE-NOV-1'));
select test.ok('Belegdatum im SuSa-Zeitraum ohne „gebucht“ = prüfen', (select pruefen and im_obligo from obligo_bewertet where nr = 'RE-PRUEF-1'));
select test.ok('Candis-Bestellung, die schon ERP-Bestellung ist, zählt nicht', (select doppelt_erp and not im_obligo from obligo_bewertet where art = 'Bestellung'));
select test.ok('Beleg ohne Kostenstelle: nur Liquidität', (select not im_obligo and in_liquiditaet from obligo_bewertet where nr = 'RE-OHNE-1'));
select test.ok('Brutto mit 19 % USt', (select brutto from obligo_bewertet where nr = 'RE-30311') = 1071);
select test.ok('Fälligkeit einer Bestellung geschätzt (Liefertermin + 30 Tage)', (select faellig_eff = '2026-12-20' and faellig_geschaetzt from obligo_bewertet where art = 'Bestellung'));
select test.ok('Keine Doppelzählung: ERP-Bestellung und Freigabe durch Rechnungen ersetzt (41.200 + 14.800 + 2.000 + 1.000)', (select zugesagt from budget_stand where code = 'KST 200') = 59000);
select test.ok('Vertrieb: Rechnung zählt im Obligo', (select zugesagt from budget_stand where code = 'KST 500') = 900);

-- Rechte
select test.als('00000000-0000-0000-0000-000000000005');
select test.ok('Fertigung sieht nur Belege ihrer Budgets (6)', (select count(*) from obligo_bewertet) = 6);
select test.ok('Fertigung sieht keinen Beleg ohne Budget', (select count(*) from obligo_posten where nr = 'RE-OHNE-1') = 0);
select test.ok('Fertigung (nur Lesen) kann nicht importieren', test.scheitert($q$select obligo_ersetzen('00000000-0000-0000-0000-0000000000a1', 'x', 'x', '[]'::jsonb)$q$));
select test.ok('Fertigung (nur Lesen) kann nicht entscheiden', test.scheitert($q$insert into obligo_entscheide (mandant_id, lieferant, nr, entscheid) values ('00000000-0000-0000-0000-0000000000a1','Schrauben Lange KG','RE-PRUEF-1','gebucht')$q$));
select test.als('00000000-0000-0000-0000-000000000006');
select test.ok('Bank sieht kein Obligo', (select count(*) from obligo_posten) = 0);
select test.als('00000000-0000-0000-0000-0000000000a9');
select test.ok('Unbekannter Benutzer sieht kein Obligo', (select count(*) from obligo_posten) = 0);

-- Prüfhinweis klären: Die Buchhaltung sieht ohne „Alle Budgets sehen“ nur Belege ihrer eigenen Budgets
select test.als('00000000-0000-0000-0000-000000000004');
select test.ok('Buchhaltung kann Belege fremder Budgets nicht entscheiden', test.scheitert($q$insert into obligo_entscheide (mandant_id, lieferant, nr, entscheid) values ('00000000-0000-0000-0000-0000000000a1','Schrauben Lange KG','RE-PRUEF-1','gebucht')$q$));
select test.als('00000000-0000-0000-0000-000000000003');
insert into obligo_entscheide (mandant_id, lieferant, nr, entscheid) values ('00000000-0000-0000-0000-0000000000a1', 'Schrauben Lange KG', 'RE-PRUEF-1', 'gebucht');
select test.ok('„Ist schon gebucht“ nimmt den Beleg aus dem Obligo (59.000 − 1.000)', (select zugesagt from budget_stand where code = 'KST 200') = 58000);
select test.ok('Entscheidung für einen Beleg außerhalb der Liste wird abgewiesen', test.scheitert($q$insert into obligo_entscheide (mandant_id, lieferant, nr, entscheid) values ('00000000-0000-0000-0000-0000000000a1','Gibt es nicht','X-1','offen')$q$));

-- Neuer Import ersetzt den Stand; Entscheidung zu einem weggefallenen Beleg entfällt
select test.als('00000000-0000-0000-0000-000000000004');
select test.ok('Neuer Import mit 1 Beleg', obligo_ersetzen('00000000-0000-0000-0000-0000000000a1', 'Candis-Export 04.12.2026.csv', 'Candis', $j$[
  {"art":"Rechnung","nr":"RE-BR-77120","lieferant":"Blechcenter Ruhr GmbH","kost1":"200","kostenart":"mat","bezug":"B-26-1176","belegdatum":"2026-11-24","faellig":"2026-12-24","netto":41200,"status":"bezahlt","periode":"2026-11-01"}
]$j$::jsonb) = 1);
select test.als('00000000-0000-0000-0000-000000000001');
select test.ok('Alter Stand vollständig ersetzt', (select count(*) from obligo_posten) = 1);
select test.ok('Entscheidung zum weggefallenen Beleg entfernt', (select count(*) from obligo_entscheide) = 0);
select test.ok('Importe stehen im Protokoll', (select count(*) from protokoll where aktion = 'IMPORT' and tabelle = 'obligo_posten') = 2);
select test.ok('Datenstände vom Typ Obligo angelegt', (select count(*) from datenstaende where art = 'obligo') = 2);
reset role;
\echo 'Obligo: alle Tests bestanden.'
