-- =====================================================================
-- Delta · Dateispeicher für Anlagen auf Supabase (Storage)
-- Erst ausführen, wenn Migration 04 (Anlagen) eingespielt ist. Im SQL Editor → Run.
--
-- Bewusst dünn gehalten (Regel 4 in CLAUDE.md): Die Rechte stehen in delta.anfrage_anlagen.
-- Der Speicher fragt nur: Gibt es zu diesem Pfad eine Anlage, die ich sehen darf?
-- Bei einem Umzug (STACKIT, Weg 2) ersetzt das eigene Backend diese Datei durch vorab
-- signierte S3-Adressen nach derselben Prüfung.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('anlagen', 'anlagen', false, 10485760, array['application/pdf','image/jpeg','image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Lesen: nur, wenn die Anlage (und damit die Anfrage) für den Benutzer sichtbar ist
drop policy if exists "delta anlagen lesen" on storage.objects;
create policy "delta anlagen lesen" on storage.objects for select to authenticated
  using (bucket_id = 'anlagen' and exists (select 1 from delta.anfrage_anlagen x where x.speicher_schluessel = storage.objects.name));

-- Hochladen: nur an den Pfad, den die Datenbank für die eigene, eben angelegte Anlage vergeben hat
drop policy if exists "delta anlagen hochladen" on storage.objects;
create policy "delta anlagen hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'anlagen' and exists (select 1 from delta.anfrage_anlagen x
    where x.speicher_schluessel = storage.objects.name and x.hochgeladen_von = auth.uid()));

-- Löschen: nur Dateien, deren Beschreibung schon entfernt ist (das prüft delta.anfrage_anlagen)
drop policy if exists "delta anlagen entfernen" on storage.objects;
create policy "delta anlagen entfernen" on storage.objects for delete to authenticated
  using (bucket_id = 'anlagen' and delta.anlage_objekt_verwaist(storage.objects.name));

-- Kein Überschreiben: für „update“ gibt es keine Regel, Dateien bleiben unverändert.
