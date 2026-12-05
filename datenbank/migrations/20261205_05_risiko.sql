-- =====================================================================
-- Delta · Risiko und Frühwarnung
-- Stand 05.12.2026 · baut auf 20261203_01 bis 20261205_04 auf
--
-- Grundsätze (wie in der Anwendung)
--  * Delta zeigt Warnsignale und Prüfanlässe. Ob ein Insolvenzgrund vorliegt, stellt die
--    Datenbank nie fest. Stufe 5 („Feststellung“) lässt sich nur mit Angabe der Prüfung durch
--    Rechtsanwalt oder Sachverständige dokumentieren.
--  * Finanzstatus: Lücke = fällig − verfügbar. Ab 10 % Prüfanlass; darunter ebenfalls, wenn die
--    Lücke bis Tag 42 auf 10 % oder mehr wächst. Unter 10 % nie Entwarnung.
--  * Der Ansatz je Posten, Bewertungen im Risikoinventar und Einträge der Befund-Akte sind nur
--    fortschreibbar: Jede Änderung ist ein neuer Datensatz mit Person und Zeitpunkt.
--  * Die Befund-Akte sieht nur die Mandatsverantwortung (Recht „befunde“), nicht Bank und
--    Geschäftsführung. Hinweise an die Geschäftsführung erfordert das Sonderrecht „frei“.
--  * Freigegebene Berichte sind unveränderlich. Berichte für die Bank enthalten keine Befunde.
-- =====================================================================
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- Funktionen, Rechte der Standardrollen, Sonderrecht „frei“
-- ---------------------------------------------------------------------
update delta.funktionen set sort = sort + 7 where sort >= 11;
insert into delta.funktionen (id, name, gruppe, sort) values
  ('risiko', 'Frühwarnung', 'Risiko', 11), ('finanzstatus', 'Finanzstatus', 'Risiko', 12), ('vorschau', 'Liquiditätsvorschau', 'Risiko', 13),
  ('risikoinventar', 'Risikoinventar', 'Risiko', 14), ('banken', 'Banken und Covenants', 'Risiko', 15), ('befunde', 'Befunde', 'Risiko', 16),
  ('risikobericht', 'Auswertungspaket', 'Risiko', 17)
on conflict (id) do update set name = excluded.name, gruppe = excluded.gruppe, sort = excluded.sort;

with std(rolle, rechte) as (values
  ('admin',   '{"risiko":2,"finanzstatus":2,"vorschau":2,"risikoinventar":2,"banken":2,"befunde":2,"risikobericht":2}'::jsonb),
  ('berater', '{"risiko":2,"finanzstatus":2,"vorschau":2,"risikoinventar":2,"banken":2,"befunde":2,"risikobericht":2}'::jsonb),
  ('gf',      '{"risiko":1,"finanzstatus":2,"vorschau":2,"risikoinventar":2,"banken":1,"befunde":0,"risikobericht":1}'::jsonb),
  ('buha',    '{"risiko":0,"finanzstatus":2,"vorschau":1,"risikoinventar":0,"banken":0,"befunde":0,"risikobericht":0}'::jsonb),
  ('fert',    '{"risiko":0,"finanzstatus":0,"vorschau":0,"risikoinventar":0,"banken":0,"befunde":0,"risikobericht":0}'::jsonb),
  ('bank',    '{"risiko":1,"finanzstatus":0,"vorschau":1,"risikoinventar":0,"banken":1,"befunde":0,"risikobericht":1}'::jsonb))
update delta.rollen r set rechte = s.rechte || r.rechte from std s where r.id = s.rolle;
-- eigene Rollen: feste Rollen alles, sonst zunächst kein Zugriff
update delta.rollen set rechte = (case when fest then '{"risiko":2,"finanzstatus":2,"vorschau":2,"risikoinventar":2,"banken":2,"befunde":2,"risikobericht":2}'
  else '{"risiko":0,"finanzstatus":0,"vorschau":0,"risikoinventar":0,"banken":0,"befunde":0,"risikobericht":0}' end)::jsonb || rechte
where not rechte ? 'risiko';
update delta.sonderrechte set name = 'Berichte und Hinweise für Mandanten freigeben' where id = 'frei';

-- Rolle des angemeldeten Benutzers im Mandanten (für die Sichtbarkeit von Berichten)
create or replace function delta.rolle_im_mandant(m uuid) returns text
language sql stable security definer set search_path = delta as $$
  select case when delta.ist_admin() then 'admin' else
    (select bm.rolle_id from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
      where bm.mandant_id = m and bm.benutzer_id = delta.ich() and b.status = 'aktiv') end;
$$;

-- ---------------------------------------------------------------------
-- Kennzahlen und Schwellen
-- ---------------------------------------------------------------------
create table delta.risiko_kennzahlen (               -- Orientierungswerte, je Mandant überschreibbar
  id       text primary key,
  name     text not null,
  einheit  text not null,
  gelb     numeric not null,
  rot      numeric not null,
  richtung text not null check (richtung in ('hoch','tief'))   -- hoch: ab Schwelle schlechter (>=), tief: bis Schwelle schlechter (<=)
);
insert into delta.risiko_kennzahlen values
  ('kka',   'Auslastung Kontokorrent',               '%',      85, 100, 'hoch'),
  ('dso',   'Forderungslaufzeit gegenüber Vorjahr',  'Tage',   15,  30, 'hoch'),
  ('dpo',   'Kreditorenlaufzeit gegenüber Vorjahr',  'Tage',   15,  30, 'hoch'),
  ('roh',   'Rohertragsmarge gegenüber Vorjahr',     'Pp',     -3,  -5, 'tief'),
  ('ekq',   'Eigenkapitalquote',                     '%',      10,   0, 'tief'),
  ('buch',  'Buchungsrückstand',                     'Monate',  2,   3, 'hoch'),
  ('top1',  'Anteil größter Kunde',                  '%',      15,  25, 'hoch'),
  ('reich', 'Auftragsreichweite',                    'Wochen',  8,   6, 'tief'),
  ('mat',   'Materialquote gegenüber Plan',          'Pp',      2,   4, 'hoch'),
  ('rueck', 'Rückstände Finanzamt, SV, Löhne',       'Anzahl',  1,   2, 'hoch')
on conflict (id) do nothing;

create table delta.risiko_schwellen (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl    text not null references delta.risiko_kennzahlen(id),
  gelb        numeric not null,
  rot         numeric not null,
  geaendert_von uuid not null default delta.ich(),
  geaendert_am  timestamptz not null default now(),
  primary key (mandant_id, kennzahl)
);

-- Kennzahlenstand je Monat (befüllt beim Import; Werte wie in der Anwendung berechnet)
create or replace function delta.schwelle_stempeln() returns trigger
language plpgsql as $$
begin new.geaendert_von := delta.ich(); new.geaendert_am := now(); return new; end $$;
create trigger stempeln before insert or update on delta.risiko_schwellen for each row execute function delta.schwelle_stempeln();

create table delta.kennzahlen_stand (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  monat       date not null,
  kennzahl    text not null references delta.risiko_kennzahlen(id),
  wert        numeric not null,
  vergleich   numeric,
  quelle      text,
  datenstand_id uuid references delta.datenstaende(id) on delete set null,
  primary key (mandant_id, monat, kennzahl)
);

create or replace function delta.risiko_schwelle(m uuid, k text, out gelb numeric, out rot numeric)
language sql stable security definer set search_path = delta as $$
  select coalesce(s.gelb, k2.gelb), coalesce(s.rot, k2.rot)
  from delta.risiko_kennzahlen k2 left join delta.risiko_schwellen s on s.mandant_id = m and s.kennzahl = k2.id
  where k2.id = k;
$$;

create or replace function delta.risiko_ampel(m uuid, k text, wert numeric) returns text
language sql stable security definer set search_path = delta as $$
  select case when wert is null then 'na'
    when r.richtung = 'hoch' then case when wert >= s.rot then 'rot' when wert >= s.gelb then 'gelb' else 'gruen' end
    else case when wert <= s.rot then 'rot' when wert <= s.gelb then 'gelb' else 'gruen' end end
  from delta.risiko_kennzahlen r cross join lateral delta.risiko_schwelle(m, k) s where r.id = k;
$$;

-- ---------------------------------------------------------------------
-- Zahlungsverhalten gegenüber öffentlichen Gläubigern und anderen
-- ---------------------------------------------------------------------
create table delta.zahlungsauffaelligkeiten (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  datum       date not null,
  glaeubiger  text not null check (glaeubiger in ('fa','sv','lohn','bank','lief')),
  art         text not null check (art in ('verspaetet','saeumnis','teilzahlung','rate','mahnung','mahnbescheid','vollstreckung','ruecklast')),
  betrag      numeric(14,2) check (betrag is null or betrag >= 0),
  text        text not null,
  quelle      text not null,
  erfasst_von uuid not null default delta.ich(),
  erfasst_am  timestamptz not null default now()
);

-- Rückstände FA/SV/Löhne: gelb ab 1 Auffälligkeit in 6 Monaten, rot ab 2 oder bei Ratenantrag, Teilzahlung, Vollstreckung
create or replace function delta.rueckstand_ampel(m uuid, bis date) returns text
language sql stable set search_path = delta as $$
  with a as (select * from delta.zahlungsauffaelligkeiten where mandant_id = m and glaeubiger in ('fa','sv','lohn')
             and datum > bis - interval '6 months' and datum <= bis)
  select case when (select count(*) from a) >= (delta.risiko_schwelle(m, 'rueck')).rot
                or exists (select 1 from a where art in ('rate','teilzahlung','vollstreckung')) then 'rot'
              when (select count(*) from a) >= (delta.risiko_schwelle(m, 'rueck')).gelb then 'gelb' else 'gruen' end;
$$;

-- ---------------------------------------------------------------------
-- Finanzierungen, Kontostände, Covenants
-- ---------------------------------------------------------------------
create table delta.finanzierungen (
  id           uuid primary key default gen_random_uuid(),
  mandant_id   uuid not null references delta.mandanten(id) on delete cascade,
  kreditgeber  text not null,
  art          text not null check (art in ('kk','darlehen','gesellschafter','aval','leasing')),
  bezeichnung  text not null,
  betrag       numeric(14,2) not null check (betrag >= 0),     -- Linie bzw. Darlehensbetrag
  zins         numeric(5,2),
  tilgung_monat numeric(14,2),
  laufzeit     text,
  sicherheiten text,
  zugesagt     boolean not null default true,                   -- Linie verbindlich zugesagt und abrufbar
  rangruecktritt boolean not null default false
);
create table delta.kontostaende (                               -- Schlusssalden je Bankkonto (CAMT.053)
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  bankkonto   text not null,
  stichtag    date not null,
  saldo       numeric(14,2) not null,
  verfuegbar  boolean not null default true,                    -- false: verpfändet, gepfändet, zweckgebunden
  primary key (mandant_id, bankkonto, stichtag)
);
create table delta.covenants (
  id            uuid primary key default gen_random_uuid(),
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  finanzierung_id uuid not null references delta.finanzierungen(id) on delete cascade,
  kennzahl      text not null check (kennzahl in ('ekq','nfv','dscr','kka','mindestliq')),
  grenze        numeric not null,
  richtung      text not null check (richtung in ('min','max')),
  takt          text not null default 'jährlich',
  quelle        text not null
);
-- Status einer Kreditauflage: verletzt; knapp bei weniger als 10 % Abstand oder Verletzung in der Vorschau
create or replace function delta.covenant_status(wert numeric, grenze numeric, richtung text, vorschau_verletzt boolean default false)
returns text language sql immutable as $$
  select case
    when (richtung = 'min' and wert < grenze) or (richtung = 'max' and wert > grenze) then 'verletzt'
    when vorschau_verletzt or (case when richtung = 'min' then (wert - grenze) else (grenze - wert) end) / nullif(abs(grenze), 0) < 0.10 then 'knapp'
    else 'eingehalten' end;
$$;

-- ---------------------------------------------------------------------
-- Finanzstatus: Ansatz je Posten (nur fortschreibbar) und Berechnung zum Stichtag
-- ---------------------------------------------------------------------
create table delta.finanzstatus_ansatz (
  id          bigint generated always as identity primary key,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  posten      text not null,                  -- 'op:<id>', 'konto:<name>', 'linie:<id>', 'rueck:<id>', 'mass:<id>'
  ansatz      text not null check (ansatz in ('ja','ja-gesetzlich','bestritten','nein-gesperrt','nein-unsicher','nein-90','nein-aussicht','nein-gekuendigt','nein-gestundet','nein-faktisch')),
  grund       text not null check (length(trim(grund)) > 0),
  von         uuid not null default delta.ich(),
  am          timestamptz not null default now()
);
create index on delta.finanzstatus_ansatz (mandant_id, posten, am desc);
create trigger nur_fortschreiben before update or delete on delta.finanzstatus_ansatz
  for each row execute function delta.nur_fortschreiben();

create or replace function delta.ansatz_faktor(a text) returns int language sql immutable as $$
  select case when a in ('ja','ja-gesetzlich','bestritten') then 1 else 0 end;
$$;

-- Maßnahmen für die Liquiditätsvorschau; in der Basis zählen nur erhaltene und zugesagte
create table delta.massnahmen (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  titel       text not null,
  art         text not null check (art in ('zufluss','stundung')),
  betrag      numeric(14,2) not null check (betrag > 0),
  wirksam_ab  date not null,
  status      text not null check (status in ('idee','verhandelt','zugesagt','erhalten')),
  verantwortlich text,
  nachweis    text,
  check (status in ('idee','verhandelt') or coalesce(length(trim(nachweis)), 0) > 0)   -- zugesagt nur mit Nachweis
);
create or replace function delta.massnahme_in_basis(status text) returns boolean language sql immutable as $$
  select status in ('erhalten','zugesagt');
$$;

-- Einordnung nach BGH-Linie (10 % regelmäßig; darunter, wenn die Lücke demnächst 10 % erreicht)
create or replace function delta.finanzstatus_einordnung(quote numeric, quote42 numeric) returns text
language sql immutable as $$
  select case
    when quote >= 10 then 'pruefanlass'
    when quote > 0 and quote42 >= 10 then 'pruefanlass_tendenz'
    when quote > 0 then 'unter_10_keine_entwarnung'
    when coalesce(quote42, 0) > 0 then 'luecke_nach_tag_21'
    else 'keine_luecke' end;
$$;

-- Posten des Finanzstatus mit wirksamem Ansatz. Das Recht „finanzstatus“ berechtigt zur vollständigen Sicht:
-- Der Status darf nicht still unvollständig sein, weil einzelne Quellen (z. B. offene Posten) sonst ausgeblendet wären.
create or replace function delta.finanzstatus_posten(m uuid, stichtag date)
returns table (posten text, seite text, gruppe text, text text, faellig date, betrag numeric, ansatz text, angesetzt numeric)
language sql stable security definer set search_path = delta as $$
  with roh as (
    -- verfügbare Guthaben
    select 'konto:' || k.bankkonto as posten, 'a' as seite, 'I' as gruppe, 'Guthaben ' || k.bankkonto as text, k.stichtag as faellig,
           greatest(k.saldo, 0) as betrag, case when k.verfuegbar then 'ja' else 'nein-gesperrt' end as auto
    from delta.kontostaende k where k.mandant_id = m and k.stichtag = finanzstatus_posten.stichtag
    union all
    -- freie, zugesagte Kontokorrentlinien (Inanspruchnahme anteilig nach Linie)
    select 'linie:' || f.id, 'a', 'I', 'Freie Linie ' || f.kreditgeber, stichtag,
           greatest(0, f.betrag - (select coalesce(-sum(least(saldo, 0)), 0) from delta.kontostaende k where k.mandant_id = m and k.stichtag = finanzstatus_posten.stichtag)
                     * f.betrag / nullif((select sum(betrag) from delta.finanzierungen x where x.mandant_id = m and x.art = 'kk'), 0)),
           case when f.zugesagt then 'ja' else 'nein-gekuendigt' end
    from delta.finanzierungen f where f.mandant_id = m and f.art = 'kk'
    union all
    -- offene Posten: Debitoren bis Tag 21 in Aktiva II (älter als 90 Tage oder unsicher: nicht angesetzt), danach bis Tag 42
    select 'op:' || o.id, case when o.art = 'debitor' then 'a' else 'p' end,
           case when o.art = 'debitor' then (case when o.faellig <= stichtag + 21 then 'II' else 'III' end)
                else (case when o.faellig < stichtag then 'I' when o.faellig <= stichtag + 21 then 'II' else 'III' end) end,
           o.partner || coalesce(' · ' || o.beleg, ''), o.faellig, abs(o.betrag),
           case when o.art = 'debitor' and o.faellig < stichtag - 90 then 'nein-90' when o.art = 'debitor' and not o.sicher then 'nein-unsicher' else 'ja' end
    from delta.offene_posten o where o.mandant_id = m and o.faellig <= stichtag + 42
    union all
    -- beantragte Raten bei Finanzamt und SV bleiben fällig, solange sie nicht bewilligt sind
    select 'rueck:' || z.id, 'p', 'I', z.text, z.datum, z.betrag, 'ja-gesetzlich'
    from delta.zahlungsauffaelligkeiten z where z.mandant_id = m and z.art = 'rate' and coalesce(z.betrag, 0) > 0 and z.datum <= stichtag
    union all
    -- Zuflüsse aus Maßnahmen bis Tag 21: nur verbindlich zugesagte
    select 'mass:' || x.id, 'a', 'II', x.titel, x.wirksam_ab, x.betrag, case when delta.massnahme_in_basis(x.status) then 'ja' else 'nein-aussicht' end
    from delta.massnahmen x where x.mandant_id = m and x.art = 'zufluss' and x.wirksam_ab <= stichtag + 21
  )
  select r.posten, r.seite, r.gruppe, r.text, r.faellig, r.betrag, coalesce(a.ansatz, r.auto), r.betrag * delta.ansatz_faktor(coalesce(a.ansatz, r.auto))
  from roh r
  left join lateral (select ansatz from delta.finanzstatus_ansatz x where x.mandant_id = m and x.posten = r.posten order by am desc, id desc limit 1) a on true
  where delta.recht(m, 'finanzstatus') >= 1;
$$;

create or replace function delta.finanzstatus_summe(m uuid, stichtag date,
  out verfuegbar numeric, out faellig numeric, out luecke numeric, out quote numeric, out quote42 numeric, out einordnung text)
language sql stable set search_path = delta as $$
  with p as (select * from delta.finanzstatus_posten(m, stichtag)),
  s as (select coalesce(sum(angesetzt) filter (where seite = 'a' and gruppe in ('I','II')), 0) as v21,
               coalesce(sum(angesetzt) filter (where seite = 'p' and gruppe in ('I','II')), 0) as f21,
               coalesce(sum(angesetzt) filter (where seite = 'a'), 0) as v42,
               coalesce(sum(angesetzt) filter (where seite = 'p'), 0) as f42 from p)
  select v21, f21, f21 - v21, round((f21 - v21) / nullif(f21, 0) * 100, 1), round((f42 - v42) / nullif(f42, 0) * 100, 1),
         delta.finanzstatus_einordnung(round((f21 - v21) / nullif(f21, 0) * 100, 1), round((f42 - v42) / nullif(f42, 0) * 100, 1))
  from s;
$$;

-- Segment nach Kanzleiregel: akut, rot, gelb, grün (Eingaben aus Kennzahlen, Finanzstatus und Auffälligkeiten)
create or replace function delta.risiko_segment(fs_einordnung text, rote int, gelbe int, rueck text, ekq numeric, ergebnis12 numeric, buch text, vollstreckung boolean default false)
returns text language sql immutable as $$
  select case
    when fs_einordnung in ('pruefanlass','pruefanlass_tendenz') or vollstreckung then 'akut'
    when rote >= 2 or rueck = 'rot' or (ekq < 0 and ergebnis12 < 0) then 'rot'
    when gelbe >= 2 or rote = 1 or ergebnis12 < 0 or buch <> 'gruen' then 'gelb'
    else 'gruen' end;
$$;

-- ---------------------------------------------------------------------
-- Risikoinventar: Risiken und Bewertungen (Bewertungen nur fortschreibbar)
-- ---------------------------------------------------------------------
create table delta.risiken (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  nr          text not null,
  kategorie   text not null check (kategorie in ('Markt','Kunden','Lieferanten','Produktion','Personal','Finanzierung','IT','Recht')),
  titel       text not null,
  verantwortlich text,
  massnahme   text,
  indikator   text references delta.risiko_kennzahlen(id),
  status      text not null default 'aktiv' check (status in ('aktiv','beobachten','geschlossen')),
  pruefung    date,
  unique (mandant_id, nr)
);
create table delta.risiko_bewertungen (
  id          bigint generated always as identity primary key,
  risiko_id   uuid not null references delta.risiken(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  quartal     text not null check (quartal ~ '^\d{4}-Q[1-4]$'),
  wahrscheinlichkeit int not null check (wahrscheinlichkeit between 1 and 5),
  schaden     numeric(14,2) not null check (schaden >= 0),
  kommentar   text,
  von         uuid not null default delta.ich(),
  am          timestamptz not null default now()
);
create trigger nur_fortschreiben before update or delete on delta.risiko_bewertungen
  for each row execute function delta.nur_fortschreiben();
create or replace function delta.w_faktor(w int) returns numeric language sql immutable as $$
  select (array[0.03, 0.125, 0.35, 0.65, 0.9])[w];
$$;
create or replace view delta.risiken_stand with (security_invoker = true) as
select r.*, b.quartal, b.wahrscheinlichkeit, b.schaden, round(b.schaden * delta.w_faktor(b.wahrscheinlichkeit), 2) as erwartungswert, b.am as bewertet_am
from delta.risiken r
left join lateral (select * from delta.risiko_bewertungen x where x.risiko_id = r.id order by am desc, id desc limit 1) b on true;

-- ---------------------------------------------------------------------
-- Befund-Akte: Befunde und Einträge (Einträge nur fortschreibbar)
-- ---------------------------------------------------------------------
create table delta.befunde (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  nr          text not null,
  titel       text not null,
  status      text not null default 'offen' check (status in ('offen','erledigt')),
  verantwortlich text,
  wiedervorlage date,
  angelegt_von uuid not null default delta.ich(),
  angelegt_am  timestamptz not null default now(),
  unique (mandant_id, nr)
);
create table delta.befund_eintraege (
  id          bigint generated always as identity primary key,
  befund_id   uuid not null references delta.befunde(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  art         text not null check (art in ('erfasst','eingestuft','rueckfrage','gespraech','hinweis','reaktion','wiedervorlage','abschluss')),
  text        text not null check (length(trim(text)) > 0),
  stufe       int check (stufe between 1 and 5),
  datenstand  text,
  quelle      text,
  adressat    text,
  geprueft_durch text,
  von         uuid not null default delta.ich(),
  am          timestamptz not null default now(),
  check (art <> 'eingestuft' or stufe is not null),
  check (stufe is distinct from 5 or coalesce(length(trim(geprueft_durch)), 0) > 0),   -- Feststellung nur mit Prüfer
  check (art <> 'hinweis' or adressat is not null)
);
create trigger nur_fortschreiben before update or delete on delta.befund_eintraege
  for each row execute function delta.nur_fortschreiben();
create or replace function delta.befund_stufe(b uuid) returns int
language sql stable set search_path = delta as $$
  select stufe from delta.befund_eintraege where befund_id = b and art = 'eingestuft' order by am desc, id desc limit 1;
$$;
-- Abschluss schließt den Befund; Mandant des Eintrags = Mandant des Befunds
create or replace function delta.befund_eintrag_folgen() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if (select mandant_id from delta.befunde where id = new.befund_id) <> new.mandant_id then raise exception 'Befund gehört zu einem anderen Mandanten'; end if;
  if (select status from delta.befunde where id = new.befund_id) = 'erledigt' then raise exception 'Der Befund ist abgeschlossen'; end if;
  new.von := delta.ich(); new.am := now();
  if new.art = 'abschluss' then update delta.befunde set status = 'erledigt' where id = new.befund_id; end if;
  return new;
end $$;
create trigger folgen before insert on delta.befund_eintraege for each row execute function delta.befund_eintrag_folgen();

-- ---------------------------------------------------------------------
-- Auswertungspaket: freigegebene Berichte (unveränderlich)
-- ---------------------------------------------------------------------
create table delta.risikoberichte (
  id           uuid primary key default gen_random_uuid(),
  mandant_id   uuid not null references delta.mandanten(id) on delete cascade,
  empfaenger   text not null check (empfaenger in ('gf','bank','intern')),
  teile        text[] not null check (teile <@ array['fw','fs','v13','m24','cov','inv','bef']),
  datenstand   text not null,
  speicher_schluessel text,                    -- PDF im S3-kompatiblen Speicher
  freigegeben_von uuid not null default delta.ich(),
  freigegeben_am  timestamptz not null default now(),
  check (empfaenger <> 'bank' or not ('bef' = any(teile)))
);
create trigger nur_fortschreiben before update or delete on delta.risikoberichte
  for each row execute function delta.nur_fortschreiben();
create or replace function delta.bericht_sichtbar(m uuid, empf text) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht(m, 'risikobericht') >= 1 and case
    when empf = 'intern' then delta.recht(m, 'befunde') >= 1
    when empf = 'gf' then coalesce(delta.rolle_im_mandant(m), '') <> 'bank'
    else true end;
$$;

-- ---------------------------------------------------------------------
-- Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.risiko_kennzahlen enable row level security;
alter table delta.risiko_schwellen enable row level security;
alter table delta.kennzahlen_stand enable row level security;
alter table delta.zahlungsauffaelligkeiten enable row level security;
alter table delta.finanzierungen enable row level security;
alter table delta.kontostaende enable row level security;
alter table delta.covenants enable row level security;
alter table delta.finanzstatus_ansatz enable row level security;
alter table delta.massnahmen enable row level security;
alter table delta.risiken enable row level security;
alter table delta.risiko_bewertungen enable row level security;
alter table delta.befunde enable row level security;
alter table delta.befund_eintraege enable row level security;
alter table delta.risikoberichte enable row level security;

create policy lesen on delta.risiko_kennzahlen for select using (delta.ich() is not null);

create policy lesen on delta.risiko_schwellen for select using (delta.recht(mandant_id, 'risiko') >= 1);
create policy pflegen on delta.risiko_schwellen for all using (delta.recht(mandant_id, 'risiko') = 2)
  with check (delta.recht(mandant_id, 'risiko') = 2 and geaendert_von = delta.ich());

create policy lesen on delta.kennzahlen_stand for select using (delta.recht_eine(mandant_id, array['risiko','kennzahlen']) >= 1);
create policy import on delta.kennzahlen_stand for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);

create policy lesen on delta.zahlungsauffaelligkeiten for select using (delta.recht_eine(mandant_id, array['risiko','finanzstatus']) >= 1);
create policy erfassen on delta.zahlungsauffaelligkeiten for insert
  with check (delta.recht_eine(mandant_id, array['risiko','finanzstatus','daten']) = 2 and erfasst_von = delta.ich());

create policy lesen on delta.finanzierungen for select using (delta.recht_eine(mandant_id, array['banken','finanzstatus','vorschau','risiko']) >= 1);
create policy pflegen on delta.finanzierungen for all using (delta.recht(mandant_id, 'banken') = 2) with check (delta.recht(mandant_id, 'banken') = 2);
create policy lesen on delta.kontostaende for select using (delta.recht_eine(mandant_id, array['banken','finanzstatus','vorschau','risiko','liquiditaet']) >= 1);
create policy import on delta.kontostaende for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);
create policy lesen on delta.covenants for select using (delta.recht_eine(mandant_id, array['banken','risiko']) >= 1);
create policy pflegen on delta.covenants for all using (delta.recht(mandant_id, 'banken') = 2) with check (delta.recht(mandant_id, 'banken') = 2);

create policy lesen on delta.finanzstatus_ansatz for select using (delta.recht(mandant_id, 'finanzstatus') >= 1);
create policy festlegen on delta.finanzstatus_ansatz for insert with check (delta.recht(mandant_id, 'finanzstatus') = 2 and von = delta.ich());

create policy lesen on delta.massnahmen for select using (delta.recht_eine(mandant_id, array['vorschau','finanzstatus']) >= 1);
create policy pflegen on delta.massnahmen for all using (delta.recht(mandant_id, 'vorschau') = 2) with check (delta.recht(mandant_id, 'vorschau') = 2);

create policy lesen on delta.risiken for select using (delta.recht(mandant_id, 'risikoinventar') >= 1);
create policy pflegen on delta.risiken for all using (delta.recht(mandant_id, 'risikoinventar') = 2) with check (delta.recht(mandant_id, 'risikoinventar') = 2);
create policy lesen on delta.risiko_bewertungen for select using (delta.recht(mandant_id, 'risikoinventar') >= 1);
create policy bewerten on delta.risiko_bewertungen for insert with check (delta.recht(mandant_id, 'risikoinventar') = 2 and von = delta.ich()
  and exists (select 1 from delta.risiken r where r.id = risiko_id and r.mandant_id = risiko_bewertungen.mandant_id));

create policy lesen on delta.befunde for select using (delta.recht(mandant_id, 'befunde') >= 1);
create policy anlegen on delta.befunde for insert with check (delta.recht(mandant_id, 'befunde') = 2 and angelegt_von = delta.ich());
create policy pflegen on delta.befunde for update using (delta.recht(mandant_id, 'befunde') = 2) with check (delta.recht(mandant_id, 'befunde') = 2);
create policy lesen on delta.befund_eintraege for select using (delta.recht(mandant_id, 'befunde') >= 1);
create policy ergaenzen on delta.befund_eintraege for insert
  with check (delta.recht(mandant_id, 'befunde') = 2 and (art <> 'hinweis' or delta.sonderrecht(mandant_id, 'frei')));

create policy lesen on delta.risikoberichte for select using (delta.bericht_sichtbar(mandant_id, empfaenger));
create policy freigeben on delta.risikoberichte for insert
  with check (delta.recht(mandant_id, 'risikobericht') = 2 and delta.sonderrecht(mandant_id, 'frei') and freigegeben_von = delta.ich()
              and (empfaenger <> 'intern' or delta.recht(mandant_id, 'befunde') >= 1));

do $$
declare t text;
begin
  foreach t in array array['risiko_schwellen','zahlungsauffaelligkeiten','finanzierungen','covenants','finanzstatus_ansatz','massnahmen',
    'risiken','risiko_bewertungen','befunde','befund_eintraege','risikoberichte']
  loop
    execute format('create trigger protokoll after insert or update or delete on delta.%I for each row execute function delta.protokolliere()', t);
  end loop;
end $$;

do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.risiko_kennzahlen, delta.risiken_stand to %I', r);
      execute format('grant select, insert, update, delete on delta.risiko_schwellen, delta.kennzahlen_stand, delta.finanzierungen, delta.kontostaende, delta.covenants, delta.massnahmen, delta.risiken, delta.befunde to %I', r);
      execute format('grant select, insert on delta.zahlungsauffaelligkeiten, delta.finanzstatus_ansatz, delta.risiko_bewertungen, delta.befund_eintraege, delta.risikoberichte to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
