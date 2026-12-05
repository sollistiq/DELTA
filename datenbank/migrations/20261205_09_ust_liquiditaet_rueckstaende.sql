-- Delta · Umsatzsteuer je Konto, Mindestliquidität je Mandant, Rückstände mit Verzugsdauer (05.12.2026)
--
-- 1. Forderungs- und Kreditorenlaufzeit rechnen Umsatz und Material je Konto mit dessen Umsatzsteuersatz auf brutto,
--    kein Mischsatz. Satz: Festlegung beim Mandanten (nur fortschreibbar), sonst Automatikkonto des Kontenrahmens, sonst unbekannt.
-- 2. Mindestliquidität ist die gelbe Schwelle der freien Liquidität in 13 Wochen und wird je Mandant festgelegt.
--    Ohne Festlegung ist Gelb nicht bewertbar ('na'), Rot gilt bei null oder darunter.
-- 3. Rückstände bei Finanzamt, Sozialversicherung und Löhnen: Verzug in Tagen statt Anzahl, gleitend sechs Monate
--    und alle noch offenen Rückstände. Wie die Anwendung (Frühwarnung).
-- 4. Schwellen je Mandant bekommen einen Verlauf (alt → neu, wer, wann).

-- ---------------------------------------------------------------------
-- 1. Umsatzsteuersatz je Konto
-- ---------------------------------------------------------------------
create table delta.konten_steuersatz (
  id          bigint generated always as identity primary key,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  satz        numeric(5,2) not null check (satz >= 0 and satz < 100),
  grund       text,
  erfasst_von uuid not null default delta.ich(),
  erfasst_am  timestamptz not null default now()
);
create index on delta.konten_steuersatz (mandant_id, konto, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.konten_steuersatz
  for each row execute function delta.nur_fortschreiben();

-- Fester Satz der DATEV-Automatikkonten (SKR04 und SKR03); bei innergemeinschaftlichem Erwerb rechnet der Lieferant ohne Umsatzsteuer ab
create or replace function delta.steuersatz_kontenrahmen(konto text) returns numeric
language sql immutable as $$
  select case
    when konto in ('4400','8400','4720','8720','5400','3400') then 19
    when konto in ('4300','8300','4710','8710','5300','3300') then 7
    when konto in ('4120','8120','4125','8125','4337','8337','5425','3425') then 0
  end;
$$;

-- Gültiger Satz: jüngste Festlegung beim Mandanten, sonst Kontenrahmen, sonst null (fehlt; die Laufzeit wird dann nicht gerechnet)
create or replace function delta.steuersatz(m uuid, k text) returns numeric
language sql stable set search_path = delta as $$
  select coalesce(
    (select s.satz from delta.konten_steuersatz s where s.mandant_id = m and s.konto = k order by s.erfasst_am desc, s.id desc limit 1),
    delta.steuersatz_kontenrahmen(k));
$$;

alter table delta.konten_steuersatz enable row level security;
create policy lesen on delta.konten_steuersatz for select
  using (delta.recht_eine(mandant_id, delta.f_controlling() || array['daten','risiko']) >= 1);
create policy festlegen on delta.konten_steuersatz for insert
  with check (delta.recht(mandant_id, 'daten') = 2 and erfasst_von = delta.ich());

-- ---------------------------------------------------------------------
-- 2. Mindestliquidität: Kennzahl liq13, Gelb ohne Orientierungswert
-- ---------------------------------------------------------------------
alter table delta.risiko_kennzahlen alter column gelb drop not null;
insert into delta.risiko_kennzahlen values
  ('liq13', 'Freie Liquidität in 13 Wochen',         'Währung',     null,  0, 'tief'),
  ('rueck', 'Rückstände Finanzamt, SV, Löhne',       'Tage Verzug',    1, 14, 'hoch')
on conflict (id) do update set name = excluded.name, einheit = excluded.einheit, gelb = excluded.gelb, rot = excluded.rot, richtung = excluded.richtung;

-- Ampel: fehlt die gelbe Schwelle (Mindestliquidität nicht festgelegt), gibt es nur Rot oder 'na'
create or replace function delta.risiko_ampel(m uuid, k text, wert numeric) returns text
language sql stable security definer set search_path = delta as $$
  select case when wert is null then 'na'
    when r.richtung = 'hoch' then case when wert >= s.rot then 'rot' when s.gelb is null then 'na' when wert >= s.gelb then 'gelb' else 'gruen' end
    else case when wert <= s.rot then 'rot' when s.gelb is null then 'na' when wert <= s.gelb then 'gelb' else 'gruen' end end
  from delta.risiko_kennzahlen r cross join lateral delta.risiko_schwelle(m, k) s where r.id = k;
$$;

-- ---------------------------------------------------------------------
-- 4. Verlauf der Schwellen je Mandant (vor Schritt 3, damit auch das Aufräumen dort im Verlauf steht)
-- ---------------------------------------------------------------------
create table delta.risiko_schwellen_verlauf (
  id           bigint generated always as identity primary key,
  mandant_id   uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl     text not null,
  gelb_alt     numeric, rot_alt numeric,
  gelb_neu     numeric, rot_neu numeric,
  geaendert_von uuid default delta.ich(),
  geaendert_am  timestamptz not null default now()
);
create trigger nur_fortschreiben before update or delete on delta.risiko_schwellen_verlauf
  for each row execute function delta.nur_fortschreiben();
create or replace function delta.schwelle_verlauf() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from delta.mandanten where id = old.mandant_id) then
      insert into delta.risiko_schwellen_verlauf (mandant_id, kennzahl, gelb_alt, rot_alt) values (old.mandant_id, old.kennzahl, old.gelb, old.rot);
    end if;
    return old;
  end if;
  insert into delta.risiko_schwellen_verlauf (mandant_id, kennzahl, gelb_alt, rot_alt, gelb_neu, rot_neu)
  values (new.mandant_id, new.kennzahl, case when tg_op = 'UPDATE' then old.gelb end, case when tg_op = 'UPDATE' then old.rot end, new.gelb, new.rot);
  return new;
end $$;
create trigger verlauf after insert or update or delete on delta.risiko_schwellen for each row execute function delta.schwelle_verlauf();
alter table delta.risiko_schwellen_verlauf enable row level security;
create policy lesen on delta.risiko_schwellen_verlauf for select using (delta.recht(mandant_id, 'risiko') >= 1);

-- ---------------------------------------------------------------------
-- 3. Rückstände mit Verzugsdauer
-- ---------------------------------------------------------------------
alter table delta.zahlungsauffaelligkeiten
  add column faellig_am date,
  add column bezahlt_am date,                                  -- null: noch offen
  add constraint bezahlt_nach_faelligkeit check (bezahlt_am is null or faellig_am is null or bezahlt_am >= faellig_am);

-- Schwellen für Rückstände galten bisher als Anzahl; die Anwendung bot sie nicht zum Ändern an. Alte Werte passen nicht zu Tagen.
delete from delta.risiko_schwellen where kennzahl = 'rueck';

-- Verzug in Tagen: Zahltag − Fälligkeit; noch offen oder erst nach dem Stichtag bezahlt: Stichtag − Fälligkeit
create or replace function delta.verzugstage(faellig date, bezahlt date, bis date) returns int
language sql immutable as $$
  select case when faellig is null or faellig > bis then null
              else least(coalesce(bezahlt, bis), bis) - faellig end;
$$;

-- Gelb ab der gelben Schwelle (Tage Verzug; Fälle ohne Fälligkeit zählen immer), rot ab der roten Schwelle (auch noch offen),
-- bei zwei und mehr Fällen in sechs Monaten oder bei Ratenantrag, Teilzahlung, Vollstreckung.
-- Betrachtet: Auffälligkeiten der letzten sechs Monate und alle bis zum Stichtag noch offenen Rückstände, gleich wie alt.
create or replace function delta.rueckstand_ampel(m uuid, bis date) returns text
language sql stable set search_path = delta as $$
  with s as (select * from delta.risiko_schwelle(m, 'rueck')),
  a as (select z.art, delta.verzugstage(z.faellig_am, z.bezahlt_am, bis) as tage
        from delta.zahlungsauffaelligkeiten z
        where z.mandant_id = m and z.glaeubiger in ('fa','sv','lohn') and z.datum <= bis
          and (z.datum > bis - interval '6 months'
               or (z.faellig_am <= bis and (z.bezahlt_am is null or z.bezahlt_am > bis)))),
  zaehlt as (select a.* from a, s where a.tage is null or a.tage >= s.gelb)
  select case
    when exists (select 1 from a where art in ('rate','teilzahlung','vollstreckung'))
      or exists (select 1 from a, s where a.tage >= s.rot)
      or (select count(*) from zaehlt) >= 2 then 'rot'
    when exists (select 1 from zaehlt) then 'gelb'
    else 'gruen' end;
$$;

-- Längster Verzug (für Anzeige und Kennzahlenstand)
create or replace function delta.rueckstand_verzug(m uuid, bis date) returns int
language sql stable set search_path = delta as $$
  select coalesce(max(delta.verzugstage(z.faellig_am, z.bezahlt_am, bis)), 0)
  from delta.zahlungsauffaelligkeiten z
  where z.mandant_id = m and z.glaeubiger in ('fa','sv','lohn') and z.datum <= bis
    and (z.datum > bis - interval '6 months' or (z.faellig_am <= bis and (z.bezahlt_am is null or z.bezahlt_am > bis)));
$$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert on delta.konten_steuersatz to %I', r);
      execute format('grant select on delta.risiko_schwellen_verlauf to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
