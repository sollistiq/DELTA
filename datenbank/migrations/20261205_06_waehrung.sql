-- =====================================================================
-- Delta · Währung je Mandant (WKZ)
-- Stand 05.12.2026 · Alle Beträge eines Mandanten werden in seiner Währung geführt.
-- Die Oberfläche zeigt Tabellen ohne Währungszeichen und nennt die Währung einmal zentral.
-- Ein Wechsel rechnet nichts um. Ändern darf nur ein Administrator (Richtlinie „admin“ auf mandanten),
-- jede Änderung steht im Protokoll (Trigger aus Migration 01).
-- =====================================================================
set search_path = delta, public;

alter table delta.mandanten add column if not exists wkz text not null default 'EUR';
alter table delta.mandanten drop constraint if exists mandanten_wkz_iso;
alter table delta.mandanten add constraint mandanten_wkz_iso check (wkz ~ '^[A-Z]{3}$');
comment on column delta.mandanten.wkz is 'Währung (ISO 4217), in der alle Beträge des Mandanten geführt werden. Ein Wechsel rechnet nichts um.';
