-- =====================================================================
-- Delta · Nachtrag: spielt in eine bestehende Datenbank genau die fehlenden Migrationen ein
-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run
-- Jede Migration läuft nur, wenn ihr Merkmal fehlt (supabase/merkmale.txt); vorhandene bleiben unberührt.
-- Alles in einer Transaktion: Bricht eine Anweisung ab, bleibt die Datenbank unverändert.
-- Mehrfach ausführen schadet nicht. Am Ende zeigt die Prüfabfrage den Stand aller Migrationen.
-- Erzeugt mit supabase/nachtrag.sh – dort ändern, nicht hier.
-- =====================================================================

begin;

-- >>> 20261203_01_mandanten_und_rechte.sql
do $nachtrag$
begin
  if to_regclass('delta.mandanten') is not null then
    raise notice 'Migration 01 ist schon eingespielt';
  else
    raise notice 'Migration 01 wird eingespielt';
    execute $m01$
-- =====================================================================
-- Delta · Datenbankschema mit Mandantentrennung und Zeilenrechten (RLS)
-- Stand 03.12.2026 · PostgreSQL 15+ · lauffähig auf Supabase und auf
-- reinem PostgreSQL (z. B. STACKIT PostgreSQL Flex)
--
-- Grundsätze
--  1. Jede fachliche Tabelle trägt mandant_id. Ohne passende Berechtigung
--     liefert die Datenbank keine Zeile, egal was die Oberfläche anfragt.
--  2. Rechte = Rolle des Benutzers im Mandanten (Vorlage je Funktion)
--     + Abweichungen je Benutzer und Mandant (Tabelle zugriffe).
--  3. Wer angemeldet ist, ermittelt delta.ich(): auf Supabase aus dem
--     Anmelde-Token, sonst aus der Sitzungsvariable app.user_id, die ein
--     eigenes Backend nach der Anmeldung setzt. Nur diese Funktion
--     unterscheidet die Plattformen.
--  4. Das Protokoll ist nur fortschreibbar: Einträge entstehen per
--     Trigger und lassen sich weder ändern noch löschen.
--  5. Freigaben laufen ausschließlich über delta.anfrage_entscheiden().
-- =====================================================================

create schema if not exists delta;
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- Angemeldeter Benutzer (einziger plattformabhängiger Punkt)
-- ---------------------------------------------------------------------
create or replace function delta.ich() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), '')::uuid,
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'), '')::uuid,
    nullif(current_setting('app.user_id', true), '')::uuid
  );
$$;

-- ---------------------------------------------------------------------
-- Stammdaten: Funktionen, Rollen, Mandanten, Benutzer
-- ---------------------------------------------------------------------
create table delta.funktionen (
  id      text primary key,               -- entspricht der Ansicht in Delta, z. B. 'liquiditaet'
  name    text not null,
  gruppe  text not null,
  sort    int  not null
);

create table delta.sonderrechte (
  id    text primary key,                 -- buch, gehalt, frei, export, allebud
  name  text not null
);

create table delta.rollen (
  id           text primary key,          -- admin, berater, gf, buha, fert, bank oder eigene
  name         text not null,
  beschreibung text,
  rechte       jsonb not null default '{}'::jsonb,   -- {"liquiditaet":2,"cockpit":1,...}  0/1/2
  flags        jsonb not null default '{}'::jsonb,   -- {"buch":true,"export":true,...}
  fest         boolean not null default false,
  check (jsonb_typeof(rechte) = 'object' and jsonb_typeof(flags) = 'object')
);

create table delta.mandanten (
  id          uuid primary key default gen_random_uuid(),
  kurz        text not null unique,
  name        text not null,
  branche     text,
  paket       text,
  subdomain   text unique,
  angelegt_am timestamptz not null default now()
);

create table delta.benutzer (
  id        uuid primary key,             -- = auth.users.id bzw. ID aus dem Identitätsdienst
  name      text not null,
  email     text not null unique,
  ist_admin boolean not null default false,   -- Soll-Ist-IQ-Administrator: alle Mandanten, alle Rechte
  status    text not null default 'eingeladen' check (status in ('eingeladen', 'aktiv', 'deaktiviert')),
  mfa       boolean not null default false
);

-- Zugang eines Benutzers zu einem Mandanten mit Rolle
create table delta.benutzer_mandanten (
  benutzer_id uuid not null references delta.benutzer(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  rolle_id    text not null references delta.rollen(id),
  primary key (benutzer_id, mandant_id)
);

-- Abweichungen von der Rolle je Benutzer und Mandant
create table delta.zugriffe (
  benutzer_id uuid not null,
  mandant_id  uuid not null,
  funktion    text not null references delta.funktionen(id),
  stufe       smallint not null check (stufe between 0 and 2),
  primary key (benutzer_id, mandant_id, funktion),
  foreign key (benutzer_id, mandant_id) references delta.benutzer_mandanten on delete cascade
);
create table delta.zugriffe_sonderrechte (
  benutzer_id uuid not null,
  mandant_id  uuid not null,
  recht       text not null references delta.sonderrechte(id),
  erlaubt     boolean not null,
  primary key (benutzer_id, mandant_id, recht),
  foreign key (benutzer_id, mandant_id) references delta.benutzer_mandanten on delete cascade
);

-- ---------------------------------------------------------------------
-- Rechteprüfung (security definer: liest Rechte ohne selbst RLS zu unterliegen)
-- ---------------------------------------------------------------------
create or replace function delta.ist_admin() returns boolean
language sql stable security definer set search_path = delta as $$
  select coalesce((select ist_admin from delta.benutzer where id = delta.ich() and status = 'aktiv'), false);
$$;

create or replace function delta.recht(m uuid, f text) returns int
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin() then 2
    else coalesce((
      select coalesce(z.stufe, (r.rechte ->> f)::int, 0)
      from delta.benutzer b
      join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
      join delta.rollen r on r.id = bm.rolle_id
      left join delta.zugriffe z on z.benutzer_id = b.id and z.mandant_id = m and z.funktion = f
      where b.id = delta.ich() and b.status = 'aktiv'), 0)
  end;
$$;

-- höchste Stufe über mehrere Funktionen (z. B. alle Controlling-Ansichten)
create or replace function delta.recht_eine(m uuid, fs text[]) returns int
language sql stable security definer set search_path = delta as $$
  select coalesce(max(delta.recht(m, f)), 0) from unnest(fs) f;
$$;

create or replace function delta.sonderrecht(m uuid, s text) returns boolean
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin() then true
    else coalesce((
      select coalesce(zs.erlaubt, (r.flags ->> s)::boolean, false)
      from delta.benutzer b
      join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
      join delta.rollen r on r.id = bm.rolle_id
      left join delta.zugriffe_sonderrechte zs on zs.benutzer_id = b.id and zs.mandant_id = m and zs.recht = s
      where b.id = delta.ich() and b.status = 'aktiv'), false)
  end;
$$;

create or replace function delta.hat_zugang(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_admin() or exists (
    select 1 from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
    where bm.benutzer_id = delta.ich() and bm.mandant_id = m and b.status = 'aktiv');
$$;

-- Funktionsgruppen, wie sie die Policies verwenden
create or replace function delta.f_controlling() returns text[] language sql immutable as
  $$ select array['cockpit','bwa','prognose','bilanz','kennzahlen'] $$;

-- ---------------------------------------------------------------------
-- Protokoll (nur fortschreibbar)
-- ---------------------------------------------------------------------
create table delta.protokoll (
  id          bigint generated always as identity primary key,
  zeitpunkt   timestamptz not null default now(),
  mandant_id  uuid,
  benutzer_id uuid,
  tabelle     text not null,
  aktion      text not null,                -- INSERT, UPDATE, DELETE oder fachlich (FREIGABE ...)
  datensatz   text,
  vorher      jsonb,
  nachher     jsonb,
  text        text
);
create index on delta.protokoll (mandant_id, zeitpunkt desc);

create or replace function delta.protokolliere() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  alt jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  neu jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
begin
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, vorher, nachher)
  values (coalesce((neu ->> 'mandant_id')::uuid, (alt ->> 'mandant_id')::uuid), delta.ich(), tg_table_name, tg_op,
          coalesce(neu ->> 'id', alt ->> 'id'), alt, neu);
  return coalesce(new, old);
end $$;

create or replace function delta.nur_fortschreiben() returns trigger language plpgsql as $$
begin
  raise exception 'Das Protokoll kann nicht geändert oder gelöscht werden';
end $$;
create trigger protokoll_unveraenderlich before update or delete on delta.protokoll
  for each row execute function delta.nur_fortschreiben();

-- ---------------------------------------------------------------------
-- Fachliche Tabellen (alle mit mandant_id)
-- ---------------------------------------------------------------------
create table delta.datenstaende (            -- jeder Import: SuSa, Buchungen, Bank, OP, Betrieb, Plan
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  art         text not null check (art in ('susa','buchungen','bank','op','betrieb','plan','budget')),
  bis_monat   date,
  quelle      text,
  importiert_am timestamptz not null default now(),
  importiert_von uuid default delta.ich()
);

create table delta.konten (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  nr          text not null,
  name        text not null,
  bwa_position text,
  kostenart   text,
  primary key (mandant_id, nr)
);

create table delta.salden (                 -- Summen- und Saldenliste je Monat
  mandant_id  uuid not null,
  konto       text not null,
  monat       date not null,
  betrag      numeric(14,2) not null,
  datenstand_id uuid references delta.datenstaende(id),
  primary key (mandant_id, konto, monat),
  foreign key (mandant_id, konto) references delta.konten on delete cascade
);

create table delta.buchungen (              -- Einzelbuchungen (Sonderrecht "buch")
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  datum       date not null,
  beleg       text,
  konto       text not null,
  gegenkonto  text,
  text        text,
  partner     text,
  kost1       text,                         -- Kostenstelle
  kost2       text,                         -- Kostenträger / Projekt
  betrag      numeric(14,2) not null,
  datenstand_id uuid references delta.datenstaende(id)
);
create index on delta.buchungen (mandant_id, konto, datum);
create index on delta.buchungen (mandant_id, kost1, datum);

create table delta.bankumsaetze (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  bankkonto   text not null,
  datum       date not null,
  text        text,
  betrag      numeric(14,2) not null,
  kategorie   text,
  datenstand_id uuid references delta.datenstaende(id)
);
create index on delta.bankumsaetze (mandant_id, datum);

create table delta.offene_posten (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  art         text not null check (art in ('debitor','kreditor')),
  partner     text not null,
  beleg       text,
  faellig     date not null,
  betrag      numeric(14,2) not null,
  sicher      boolean not null default true
);

create table delta.plaene (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  name        text not null,
  szenario    text not null default 'haupt',
  status      text not null default 'entwurf' check (status in ('entwurf','freigegeben')),
  freigegeben_von uuid,
  freigegeben_am  timestamptz
);
create table delta.planwerte (
  plan_id     uuid not null references delta.plaene(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  zeile       text not null,
  monat       date not null,
  wert        numeric(14,2) not null,
  geaendert_von uuid,
  geaendert_am  timestamptz,
  primary key (plan_id, zeile, monat)
);

create table delta.mitarbeiter (            -- Personal ohne Gehalt
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  name        text not null,
  rolle       text,
  kost1       text,
  eintritt    date
);
create table delta.gehaelter (              -- getrennt: Sonderrecht "gehalt"
  mitarbeiter_id uuid primary key references delta.mitarbeiter(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  brutto_jahr numeric(12,2) not null,
  ag_kosten   numeric(12,2)
);

create table delta.betriebsdaten (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  datum       date not null,
  reihe       text not null,
  objekt      text not null default '',
  wert        numeric(16,4) not null,
  einheit     text,
  quelle      text,
  primary key (mandant_id, datum, reihe, objekt)
);

-- Kommentare: gehören zu einem Datenstand, werden nie überschrieben
create table delta.kommentare (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl    text not null,
  datenstand  date not null,                -- Monat der SuSa, zu dem der Kommentar geschrieben wurde
  text        text not null check (length(text) between 1 and 4000),
  autor_id    uuid not null default delta.ich(),
  erstellt_am timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Budgets und Freigaben
-- ---------------------------------------------------------------------
create table delta.budget_regeln (
  mandant_id  uuid primary key references delta.mandanten(id) on delete cascade,
  warn_prozent   int not null default 90,
  grenze_prozent int not null default 100,
  stufe2_ab      numeric(12,2) not null default 10000,
  bei_ueberschreitung text not null default 'gf' check (bei_ueberschreitung in ('warn','gf','block')),
  eskalation_tage int not null default 3
);

create table delta.budgets (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  jahr        int not null,
  art         text not null check (art in ('kst','proj')),
  code        text not null,                -- KST 100 bzw. P-2602 = kost1 bzw. kost2 in den Buchungen
  name        text not null,
  verantwortlich uuid not null references delta.benutzer(id),
  unique (mandant_id, jahr, code)
);
create table delta.budget_positionen (      -- Unterbudget je Kostenart
  budget_id   uuid not null references delta.budgets(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  kostenart   text not null,
  betrag      numeric(14,2) not null check (betrag >= 0),
  primary key (budget_id, kostenart)
);
create table delta.bestellungen (           -- offene Bestellungen aus dem ERP
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  budget_id   uuid not null references delta.budgets(id) on delete cascade,
  kostenart   text not null,
  nr          text not null,
  lieferant   text,
  text        text,
  betrag      numeric(14,2) not null,
  liefermonat date
);
create table delta.budget_anfragen (
  id          uuid primary key default gen_random_uuid(),
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  budget_id   uuid not null references delta.budgets(id) on delete cascade,
  kostenart   text not null,
  text        text not null,
  lieferant   text,
  betrag      numeric(14,2) not null check (betrag > 0),
  verteilung_monate int not null default 1 check (verteilung_monate between 1 and 36),
  antragsteller text,
  angelegt_von uuid not null default delta.ich(),
  angelegt_am timestamptz not null default now(),
  status      text not null default 'offen' check (status in ('offen','freigegeben','abgelehnt')),
  stufen      jsonb not null default '[]'::jsonb   -- festgelegter Freigabeweg [{wer, typ}]
);
create table delta.freigabe_schritte (
  anfrage_id  uuid not null references delta.budget_anfragen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  stufe       int not null,
  fuer        uuid not null,                -- wer laut Freigabeweg entscheiden sollte
  entschieden_von uuid not null,            -- wer tatsächlich entschieden hat (Vertretung möglich)
  ok          boolean not null,
  grund       text,
  am          timestamptz not null default now(),
  primary key (anfrage_id, stufe)
);

-- Stand je Budget: Budget, ausgegeben (Buchungen mit Kostenstelle bzw. Projekt), zugesagt, verfügbar.
-- Die Sicht rechnet mit den Rechten ihres Eigentümers, damit Budgetverantwortliche die Summen sehen,
-- ohne Einzelbuchungen lesen zu dürfen; sie zeigt nur sichtbare Budgets (Funktion weiter unten).
create or replace function delta.budget_sichtbar(b uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.budgets x where x.id = b
    and delta.recht(x.mandant_id, 'budgets') >= 1
    and (delta.sonderrecht(x.mandant_id, 'allebud') or x.verantwortlich = delta.ich()));
$$;
create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and (case b.art when 'kst' then x.kost1 else x.kost2 end) = b.code), 0) as ausgegeben,
       coalesce((select sum(betrag) from delta.bestellungen o where o.budget_id = b.id), 0)
     + coalesce((select sum(a.betrag / a.verteilung_monate) from delta.budget_anfragen a where a.budget_id = b.id and a.status = 'freigegeben'), 0) as zugesagt
from delta.budgets b
where delta.budget_sichtbar(b.id);

-- Freigabeweg beim Anlegen festlegen (Stufe 1 Budgetverantwortung, Stufe 2 Geschäftsführung bei Betrag oder Überschreitung)
create or replace function delta.anfrage_vorbereiten() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  b delta.budgets; r delta.budget_regeln; gf uuid; frei numeric; st jsonb;
begin
  select * into b from delta.budgets where id = new.budget_id;
  if b.mandant_id <> new.mandant_id then raise exception 'Budget gehört zu einem anderen Mandanten'; end if;
  select * into r from delta.budget_regeln where mandant_id = new.mandant_id;
  if not found then r.stufe2_ab := 10000; r.bei_ueberschreitung := 'gf'; end if;
  select budget - ausgegeben - zugesagt into frei from delta.budget_stand where budget_id = b.id;
  if r.bei_ueberschreitung = 'block' and frei - new.betrag / new.verteilung_monate < 0 then
    raise exception 'Die Anfrage würde das Budget überschreiten und ist nach den Regeln gesperrt';
  end if;
  select bm.benutzer_id into gf from delta.benutzer_mandanten bm join delta.benutzer u on u.id = bm.benutzer_id
   where bm.mandant_id = new.mandant_id and bm.rolle_id = 'gf' and u.status = 'aktiv' order by u.name limit 1;
  st := jsonb_build_array(jsonb_build_object('wer', b.verantwortlich, 'typ', 'Budgetverantwortung'));
  if gf is not null and gf <> b.verantwortlich
     and (new.betrag > r.stufe2_ab or (r.bei_ueberschreitung = 'gf' and frei - new.betrag / new.verteilung_monate < 0)) then
    st := st || jsonb_build_object('wer', gf, 'typ', 'Geschäftsführung');
  end if;
  new.stufen := st; new.status := 'offen'; new.angelegt_von := delta.ich(); new.angelegt_am := now();
  return new;
end $$;
create trigger anfrage_vorbereiten before insert on delta.budget_anfragen
  for each row execute function delta.anfrage_vorbereiten();

-- Einziger Weg, eine Anfrage zu entscheiden
create or replace function delta.anfrage_entscheiden(p_anfrage uuid, p_ok boolean, p_grund text default null)
returns text language plpgsql security definer set search_path = delta as $$
declare
  a delta.budget_anfragen; n int; soll uuid;
begin
  select * into a from delta.budget_anfragen where id = p_anfrage for update;
  if not found or not delta.hat_zugang(a.mandant_id) then raise exception 'Anfrage nicht gefunden'; end if;
  if a.status <> 'offen' then raise exception 'Anfrage ist bereits %', a.status; end if;
  if delta.recht(a.mandant_id, 'budgets') < 2 then raise exception 'Keine Berechtigung für Budgets'; end if;
  select count(*) into n from delta.freigabe_schritte where anfrage_id = a.id;
  soll := (a.stufen -> n ->> 'wer')::uuid;
  if soll is distinct from delta.ich() and not delta.ist_admin() then
    raise exception 'Diese Stufe entscheidet ein anderer Benutzer';
  end if;
  insert into delta.freigabe_schritte (anfrage_id, mandant_id, stufe, fuer, entschieden_von, ok, grund)
  values (a.id, a.mandant_id, n + 1, soll, delta.ich(), p_ok, nullif(p_grund, ''));
  update delta.budget_anfragen
     set status = case when not p_ok then 'abgelehnt' when n + 1 >= jsonb_array_length(a.stufen) then 'freigegeben' else 'offen' end
   where id = a.id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (a.mandant_id, delta.ich(), 'budget_anfragen', case when p_ok then 'FREIGABE' else 'ABLEHNUNG' end, a.id::text,
          a.text || ', ' || a.betrag || ' €' || case when soll <> delta.ich() then ' (in Vertretung)' else '' end);
  return (select status from delta.budget_anfragen where id = a.id);
end $$;

-- ---------------------------------------------------------------------
-- Zeilenrechte (RLS)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['funktionen','sonderrechte','rollen','mandanten','benutzer','benutzer_mandanten','zugriffe',
    'zugriffe_sonderrechte','protokoll','datenstaende','konten','salden','buchungen','bankumsaetze','offene_posten','plaene',
    'planwerte','mitarbeiter','gehaelter','betriebsdaten','kommentare','budget_regeln','budgets','budget_positionen',
    'bestellungen','budget_anfragen','freigabe_schritte']
  loop
    execute format('alter table delta.%I enable row level security', t);
  end loop;
end $$;

-- Verwaltung
create policy lesen on delta.funktionen   for select using (delta.ich() is not null);
create policy lesen on delta.sonderrechte for select using (delta.ich() is not null);
create policy lesen on delta.rollen       for select using (delta.ich() is not null);
create policy admin on delta.rollen       for all using (delta.ist_admin()) with check (delta.ist_admin());
create policy lesen on delta.mandanten    for select using (delta.hat_zugang(id));
create policy admin on delta.mandanten    for all using (delta.ist_admin()) with check (delta.ist_admin());
create policy selbst on delta.benutzer    for select using (id = delta.ich() or delta.ist_admin()
  or exists (select 1 from delta.benutzer_mandanten bm where bm.benutzer_id = benutzer.id and delta.recht(bm.mandant_id, 'zugriffe') >= 1));
create policy admin on delta.benutzer     for all using (delta.ist_admin()) with check (delta.ist_admin());
create policy lesen on delta.benutzer_mandanten for select using (benutzer_id = delta.ich() or delta.recht(mandant_id, 'zugriffe') >= 1);
create policy admin on delta.benutzer_mandanten for all using (delta.ist_admin()) with check (delta.ist_admin());
create policy lesen on delta.zugriffe for select using (benutzer_id = delta.ich() or delta.recht(mandant_id, 'zugriffe') >= 1);
create policy pflegen on delta.zugriffe for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin()));  -- eigene Rechte nicht selbst erweitern
create policy lesen on delta.zugriffe_sonderrechte for select using (benutzer_id = delta.ich() or delta.recht(mandant_id, 'zugriffe') >= 1);
create policy pflegen on delta.zugriffe_sonderrechte for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin()));
create policy lesen on delta.protokoll for select using (delta.ist_admin() or (mandant_id is not null and delta.recht(mandant_id, 'zugriffe') >= 1));

-- Daten und Import
create policy lesen on delta.datenstaende for select using (delta.hat_zugang(mandant_id));
create policy import on delta.datenstaende for insert with check (delta.recht(mandant_id, 'daten') = 2);

create policy lesen on delta.konten for select using (delta.recht_eine(mandant_id, delta.f_controlling() || array['budgets','daten']) >= 1);
create policy import on delta.konten for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);
create policy lesen on delta.salden for select using (delta.recht_eine(mandant_id, delta.f_controlling()) >= 1);
create policy import on delta.salden for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);

-- Einzelbuchungen: Controlling-Recht UND Sonderrecht "buch"
create policy lesen on delta.buchungen for select
  using (delta.sonderrecht(mandant_id, 'buch') and delta.recht_eine(mandant_id, delta.f_controlling() || array['budgets']) >= 1);
create policy import on delta.buchungen for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);

-- Liquidität
create policy lesen on delta.bankumsaetze for select
  using (delta.sonderrecht(mandant_id, 'buch') and delta.recht_eine(mandant_id, array['transaktionen','liquiditaet']) >= 1);
create policy kategorisieren on delta.bankumsaetze for update
  using (delta.recht(mandant_id, 'transaktionen') = 2) with check (delta.recht(mandant_id, 'transaktionen') = 2);
create policy import on delta.bankumsaetze for insert with check (delta.recht(mandant_id, 'daten') = 2);
create policy lesen on delta.offene_posten for select
  using (delta.sonderrecht(mandant_id, 'buch') and delta.recht_eine(mandant_id, array['erwartet','liquiditaet']) >= 1);
create policy import on delta.offene_posten for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);

-- Planung: freigegebene Pläne sind gesperrt
create policy lesen on delta.plaene for select using (delta.recht_eine(mandant_id, array['planung','liquiditaet','cockpit','prognose']) >= 1);
create policy pflegen on delta.plaene for all using (delta.recht(mandant_id, 'planung') = 2) with check (delta.recht(mandant_id, 'planung') = 2);
create policy lesen on delta.planwerte for select using (delta.recht_eine(mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1);
create policy pflegen on delta.planwerte for all
  using (delta.recht(mandant_id, 'planung') = 2 and exists (select 1 from delta.plaene p where p.id = plan_id and p.status = 'entwurf'))
  with check (delta.recht(mandant_id, 'planung') = 2 and exists (select 1 from delta.plaene p where p.id = plan_id and p.status = 'entwurf' and p.mandant_id = planwerte.mandant_id));

-- Personal: Gehälter nur mit Sonderrecht
create policy lesen on delta.mitarbeiter for select using (delta.recht(mandant_id, 'personal') >= 1);
create policy pflegen on delta.mitarbeiter for all using (delta.recht(mandant_id, 'personal') = 2) with check (delta.recht(mandant_id, 'personal') = 2);
create policy lesen on delta.gehaelter for select using (delta.recht(mandant_id, 'personal') >= 1 and delta.sonderrecht(mandant_id, 'gehalt'));
create policy pflegen on delta.gehaelter for all
  using (delta.recht(mandant_id, 'personal') = 2 and delta.sonderrecht(mandant_id, 'gehalt'))
  with check (delta.recht(mandant_id, 'personal') = 2 and delta.sonderrecht(mandant_id, 'gehalt'));

-- Betrieb
create policy lesen on delta.betriebsdaten for select using (delta.recht_eine(mandant_id, array['betrieb','kennzahlen','cockpit']) >= 1);
create policy pflegen on delta.betriebsdaten for all
  using (delta.recht(mandant_id, 'betrieb') = 2 or delta.recht(mandant_id, 'daten') = 2)
  with check (delta.recht(mandant_id, 'betrieb') = 2 or delta.recht(mandant_id, 'daten') = 2);

-- Kommentare: lesen mit Kennzahlen/Cockpit, schreiben nur als man selbst, kein Ändern oder Löschen
create policy lesen on delta.kommentare for select using (delta.recht_eine(mandant_id, array['kennzahlen','cockpit']) >= 1);
create policy schreiben on delta.kommentare for insert
  with check (autor_id = delta.ich() and delta.recht_eine(mandant_id, array['kennzahlen','cockpit']) >= 1);

-- Budgets: Verantwortliche sehen nur eigene, "allebud" sieht alle
create policy lesen on delta.budget_regeln for select using (delta.recht(mandant_id, 'budgets') >= 1);
create policy pflegen on delta.budget_regeln for all
  using (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'))
  with check (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'));
create policy lesen on delta.budgets for select using (delta.budget_sichtbar(id));
create policy pflegen on delta.budgets for all
  using (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'))
  with check (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'));
create policy lesen on delta.budget_positionen for select using (delta.budget_sichtbar(budget_id));
create policy pflegen on delta.budget_positionen for all
  using (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'))
  with check (delta.recht(mandant_id, 'budgets') = 2 and delta.sonderrecht(mandant_id, 'allebud'));
create policy lesen on delta.bestellungen for select using (delta.budget_sichtbar(budget_id));
create policy import on delta.bestellungen for all using (delta.recht(mandant_id, 'daten') = 2) with check (delta.recht(mandant_id, 'daten') = 2);
create policy lesen on delta.budget_anfragen for select
  using (delta.budget_sichtbar(budget_id) or angelegt_von = delta.ich()
         or exists (select 1 from jsonb_array_elements(stufen) s where (s ->> 'wer')::uuid = delta.ich()));
create policy anlegen on delta.budget_anfragen for insert
  with check (delta.recht(mandant_id, 'budgets') = 2 and delta.budget_sichtbar(budget_id));
-- kein UPDATE/DELETE: Entscheidungen nur über delta.anfrage_entscheiden()
create policy lesen on delta.freigabe_schritte for select
  using (exists (select 1 from delta.budget_anfragen a where a.id = anfrage_id));

-- ---------------------------------------------------------------------
-- Protokoll-Trigger auf allen fachlichen und Verwaltungs-Tabellen
-- (Massenimporte von Salden/Buchungen werden über datenstaende protokolliert)
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['rollen','mandanten','benutzer','benutzer_mandanten','zugriffe','zugriffe_sonderrechte',
    'datenstaende','bankumsaetze','plaene','planwerte','mitarbeiter','gehaelter','kommentare','budget_regeln','budgets',
    'budget_positionen','budget_anfragen']
  loop
    execute format('create trigger protokoll after insert or update or delete on delta.%I for each row execute function delta.protokolliere()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Zugriff für angemeldete Benutzer
-- Supabase: Rolle "authenticated". Eigenes Backend: Rolle "delta_app".
-- Beide umgehen RLS nicht; Administrationsrollen (service_role, postgres) schon.
-- ---------------------------------------------------------------------
do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant usage on schema delta to %I', r);
      execute format('grant select, insert, update, delete on all tables in schema delta to %I', r);
      execute format('revoke insert, update, delete on delta.budget_stand from %I', r);
      execute format('revoke update, delete on delta.protokoll, delta.kommentare, delta.freigabe_schritte from %I', r);
      execute format('revoke insert on delta.protokoll, delta.freigabe_schritte from %I', r);
      execute format('revoke update, delete on delta.budget_anfragen from %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema delta from anon';
  end if;
end $$;
$m01$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261203_02_grunddaten.sql
do $nachtrag$
begin
  if to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'admin') then
    raise notice 'Migration 02 ist schon eingespielt';
  else
    raise notice 'Migration 02 wird eingespielt';
    execute $m02$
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
$m02$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261203_03_obligo.sql
do $nachtrag$
begin
  if to_regclass('delta.obligo_posten') is not null then
    raise notice 'Migration 03 ist schon eingespielt';
  else
    raise notice 'Migration 03 wird eingespielt';
    execute $m03$
-- =====================================================================
-- Delta · Obligo: Bestellungen und Eingangsrechnungen, die noch nicht in der SuSa stehen
-- Stand 03.12.2026 · baut auf 20261203_01 und _02 auf
--
-- Regeln (wie in der Anwendung)
--  * Ein Import (Candis-Export oder Excel-Vorlage „Obligo“) ist eine Stichtagsliste und ersetzt
--    den bisherigen Stand des Mandanten vollständig: delta.obligo_ersetzen().
--  * Im Ist = Status „gebucht“ oder „bezahlt“ und Periode bis zum letzten importierten SuSa-Monat,
--    oder manuell als „schon gebucht“ entschieden. Solche Belege zählen nicht mehr ins Obligo.
--  * Prüfen = Belegdatum bis zum letzten SuSa-Monat, aber nicht als gebucht gemeldet und nicht
--    entschieden. Bis zur Klärung zählt der Beleg im Obligo mit.
--  * Rechnungen mit Bezug auf eine ERP-Bestellung oder eine Budgetanfrage mindern diese in Höhe
--    ihres Nettobetrags (keine Doppelzählung). Candis-Bestellungen, die schon als ERP-Bestellung
--    vorliegen, zählen nicht.
--  * Entscheidungen („schon gebucht“ / „noch offen“) hängen an Lieferant + Belegnummer und
--    überstehen neue Importe, solange der Beleg in der Liste bleibt.
-- =====================================================================
set search_path = delta, public;

-- Neue Funktion und Rechte der Standardrollen
insert into delta.funktionen (id, name, gruppe, sort) values ('obligo', 'Obligo', 'Planung', 12)
on conflict (id) do update set name = excluded.name, gruppe = excluded.gruppe, sort = excluded.sort;
update delta.funktionen set sort = sort + 1 where id in ('personal','betrieb','berichte','dashboards','daten','zugriffe','benutzer') and sort >= 12;
-- bestehende Rollen übernehmen das Recht von „Budgets und Freigaben“, die Fertigungsleitung nur lesend, die Bank nicht
update delta.rollen set rechte = rechte || jsonb_build_object('obligo',
  case when fest then 2 when id = 'fert' then 1 when id = 'bank' then 0 else coalesce((rechte ->> 'budgets')::int, 0) end)
where not rechte ? 'obligo';

-- Datenstände um die Art „obligo“ erweitern
alter table delta.datenstaende drop constraint if exists datenstaende_art_check;
alter table delta.datenstaende add constraint datenstaende_art_check
  check (art in ('susa','buchungen','bank','op','betrieb','plan','budget','obligo'));

-- Budgetanfragen bekommen eine lesbare Nummer (A-0101 …), auf die Rechnungen Bezug nehmen
alter table delta.budget_anfragen add column if not exists nr text;
create unique index if not exists budget_anfragen_nr on delta.budget_anfragen (mandant_id, nr);
create or replace function delta.anfrage_nummer() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if new.nr is null then
    perform pg_advisory_xact_lock(hashtext('anfrage_nr:' || new.mandant_id::text));
    select 'A-' || lpad((coalesce(max(substring(nr from 3)::int), 100) + 1)::text, 4, '0') into new.nr
      from delta.budget_anfragen where mandant_id = new.mandant_id and nr ~ '^A-\d+$';
  end if;
  return new;
end $$;
drop trigger if exists anfrage_nummer on delta.budget_anfragen;
create trigger anfrage_nummer before insert on delta.budget_anfragen
  for each row execute function delta.anfrage_nummer();

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------
create table delta.obligo_posten (
  id            uuid primary key default gen_random_uuid(),
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  datenstand_id uuid not null references delta.datenstaende(id) on delete cascade,
  art           text not null check (art in ('Rechnung','Gutschrift','Bestellung')),
  nr            text not null,
  lieferant     text not null,
  text          text,
  kost1         text,                        -- Kostenstelle, z. B. '200'
  kost2         text,                        -- Projekt, z. B. 'P-2611'
  kostenart     text,
  sachkonto     text,
  bezug         text,                        -- ERP-Bestellnummer (B-26-…) oder Budgetanfrage (A-…)
  belegdatum    date not null,
  faellig       date,                        -- bei Bestellungen meist leer
  liefertermin  date,
  zahlungsziel_tage int check (zahlungsziel_tage between 0 and 365),
  netto         numeric(14,2) not null,
  ust_satz      numeric(5,2) not null default 19,
  status        text not null check (status in ('bestellt','freigabe','frei','gebucht','bezahlt')),
  periode       date,                        -- Buchungsperiode (Monatserster), wenn gebucht
  quelle        text,
  unique (mandant_id, lieferant, nr)
);
create index on delta.obligo_posten (mandant_id, bezug);

create table delta.obligo_entscheide (
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  lieferant   text not null,
  nr          text not null,
  entscheid   text not null check (entscheid in ('gebucht','offen')),
  von         uuid not null default delta.ich(),
  am          timestamptz not null default now(),
  primary key (mandant_id, lieferant, nr)
);

-- ---------------------------------------------------------------------
-- Hilfsfunktionen
-- ---------------------------------------------------------------------
-- letzter importierter SuSa-Monat (unabhängig davon, ob der Benutzer Salden lesen darf)
create or replace function delta.ist_ende(m uuid) returns date
language sql stable security definer set search_path = delta as $$
  select max(monat) from delta.salden where mandant_id = m;
$$;

-- Budget zu einem Beleg: Projekt vor Kostenstelle
create or replace function delta.obligo_budget(m uuid, jahr int, k1 text, k2 text) returns uuid
language sql stable security definer set search_path = delta as $$
  select id from delta.budgets b
  where b.mandant_id = m and b.jahr = obligo_budget.jahr
    and ((k2 is not null and b.art = 'proj' and regexp_replace(b.code, '\D', '', 'g') = regexp_replace(k2, '\D', '', 'g'))
      or (k2 is null and k1 is not null and b.art = 'kst' and regexp_replace(b.code, '\D', '', 'g') = regexp_replace(k1, '\D', '', 'g')))
  limit 1;
$$;

-- Ist der Beleg für den angemeldeten Benutzer sichtbar? Mit Budget: wenn das Budget sichtbar ist; ohne Budget: nur mit „allebud“
create or replace function delta.obligo_sichtbar(m uuid, bid uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht(m, 'obligo') >= 1
     and case when bid is null then delta.sonderrecht(m, 'allebud') else delta.budget_sichtbar(bid) end;
$$;

-- ---------------------------------------------------------------------
-- Bewertete Sicht: was zählt wo
-- ---------------------------------------------------------------------
create or replace view delta.obligo_bewertet with (security_invoker = true) as
with basis as (
  select p.*, e.entscheid,
         coalesce(p.periode, date_trunc('month', p.belegdatum)::date) as periode_eff,
         delta.ist_ende(p.mandant_id) as susa_bis,
         delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) as budget_id,
         exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr) and p.art = 'Bestellung' as doppelt_erp
  from delta.obligo_posten p
  left join delta.obligo_entscheide e on e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr
)
select b.id, b.mandant_id, b.art, b.nr, b.lieferant, b.text, b.kost1, b.kost2, b.kostenart, b.bezug, b.belegdatum,
       b.netto, b.ust_satz, round(b.netto * (1 + b.ust_satz / 100), 2) as brutto, b.status, b.quelle, b.entscheid,
       coalesce(b.faellig, coalesce(b.liefertermin, b.belegdatum) + coalesce(b.zahlungsziel_tage, 30)) as faellig_eff,
       b.faellig is null as faellig_geschaetzt,
       b.budget_id,
       -- Kostenart, die im Budget existiert (sonst „sonst“, sonst die erste)
       case when b.budget_id is null then b.kostenart else coalesce(
         (select kostenart from delta.budget_positionen x where x.budget_id = b.budget_id and x.kostenart = b.kostenart),
         (select kostenart from delta.budget_positionen x where x.budget_id = b.budget_id and x.kostenart = 'sonst'),
         (select min(kostenart) from delta.budget_positionen x where x.budget_id = b.budget_id)) end as kostenart_budget,
       r.im_ist,
       (not r.im_ist and b.status not in ('gebucht','bezahlt') and b.susa_bis is not null
         and date_trunc('month', b.belegdatum) <= b.susa_bis and b.entscheid is distinct from 'offen') as pruefen,
       b.doppelt_erp,
       (not r.im_ist and not b.doppelt_erp and b.budget_id is not null) as im_obligo,
       (not r.im_ist and not b.doppelt_erp and b.status <> 'bezahlt') as in_liquiditaet
from basis b
cross join lateral (select coalesce(b.entscheid = 'gebucht', false)
  or (b.status in ('gebucht','bezahlt') and b.susa_bis is not null and b.periode_eff <= b.susa_bis) as im_ist) r;

-- Bereits berechneter Betrag je ERP-Bestellung bzw. Budgetanfrage (alle Rechnungen und Gutschriften mit Bezug)
create or replace view delta.obligo_berechnet as
select mandant_id, bezug, sum(netto) as netto
from delta.obligo_posten where bezug is not null and art <> 'Bestellung'
group by mandant_id, bezug;

-- ---------------------------------------------------------------------
-- Budgetstand: „zugesagt“ jetzt mit Obligo und ohne Doppelzählung
-- ---------------------------------------------------------------------
create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and (case b.art when 'kst' then x.kost1 else x.kost2 end) = b.code), 0) as ausgegeben,
       -- ERP-Bestellungen, gemindert um bereits eingegangene Rechnungen
         coalesce((select sum(greatest(0, o.betrag - coalesce(c.netto, 0))) from delta.bestellungen o
                   left join delta.obligo_berechnet c on c.mandant_id = o.mandant_id and c.bezug = o.nr
                   where o.budget_id = b.id), 0)
       -- freigegebene Anfragen (Anteil des Budgetjahres), gemindert um Rechnungen mit Bezug
       + coalesce((select sum(greatest(0, a.betrag / a.verteilung_monate - coalesce(c.netto, 0))) from delta.budget_anfragen a
                   left join delta.obligo_berechnet c on c.mandant_id = a.mandant_id and c.bezug = a.nr
                   where a.budget_id = b.id and a.status = 'freigegeben'), 0)
       -- Obligo aus dem Import (noch nicht in der SuSa)
       + coalesce((select sum(p.netto) from delta.obligo_posten p
                   where p.mandant_id = b.mandant_id
                     and delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) = b.id
                     and extract(year from p.belegdatum) = b.jahr
                     and not (p.art = 'Bestellung' and exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr))
                     and not (coalesce((select e.entscheid = 'gebucht' from delta.obligo_entscheide e where e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr), false)
                              or (p.status in ('gebucht','bezahlt') and coalesce(p.periode, date_trunc('month', p.belegdatum)::date) <= coalesce(delta.ist_ende(p.mandant_id), '1900-01-01')))), 0)
         as zugesagt
from delta.budgets b
where delta.budget_sichtbar(b.id);

-- ---------------------------------------------------------------------
-- Import (ersetzt die Stichtagsliste des Mandanten in einer Transaktion)
-- p_posten: JSON-Array mit Feldern wie in delta.obligo_posten
-- ---------------------------------------------------------------------
create or replace function delta.obligo_ersetzen(p_mandant uuid, p_datei text, p_quelle text, p_posten jsonb)
returns int language plpgsql security definer set search_path = delta as $$
declare ds uuid; n int;
begin
  if delta.recht(p_mandant, 'obligo') < 2 then raise exception 'Keine Berechtigung für den Obligo-Import'; end if;
  if jsonb_typeof(p_posten) <> 'array' then raise exception 'Posten müssen als Liste übergeben werden'; end if;
  insert into delta.datenstaende (mandant_id, art, quelle) values (p_mandant, 'obligo', p_datei) returning id into ds;
  delete from delta.obligo_posten where mandant_id = p_mandant;
  insert into delta.obligo_posten (mandant_id, datenstand_id, art, nr, lieferant, text, kost1, kost2, kostenart, sachkonto, bezug,
    belegdatum, faellig, liefertermin, zahlungsziel_tage, netto, ust_satz, status, periode, quelle)
  select p_mandant, ds, x.art, x.nr, x.lieferant, x.text, x.kost1, x.kost2, x.kostenart, x.sachkonto, nullif(x.bezug, ''),
         x.belegdatum, x.faellig, x.liefertermin, x.zahlungsziel_tage, x.netto, coalesce(x.ust_satz, 19), x.status,
         date_trunc('month', x.periode)::date, coalesce(x.quelle, p_quelle)
  from jsonb_to_recordset(p_posten) as x(art text, nr text, lieferant text, text text, kost1 text, kost2 text, kostenart text,
       sachkonto text, bezug text, belegdatum date, faellig date, liefertermin date, zahlungsziel_tage int, netto numeric,
       ust_satz numeric, status text, periode date, quelle text);
  get diagnostics n = row_count;
  -- Entscheidungen zu Belegen, die nicht mehr in der Liste stehen, entfallen
  delete from delta.obligo_entscheide e where e.mandant_id = p_mandant
    and not exists (select 1 from delta.obligo_posten p where p.mandant_id = e.mandant_id and p.lieferant = e.lieferant and p.nr = e.nr);
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'obligo_posten', 'IMPORT', ds::text, p_datei || ': ' || n || ' Belege, bisheriger Stand ersetzt');
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.obligo_posten enable row level security;
alter table delta.obligo_entscheide enable row level security;

create policy lesen on delta.obligo_posten for select
  using (delta.obligo_sichtbar(mandant_id, delta.obligo_budget(mandant_id, extract(year from belegdatum)::int, kost1, kost2)));
-- kein direktes Schreiben: Importe nur über delta.obligo_ersetzen()

create policy lesen on delta.obligo_entscheide for select using (delta.recht(mandant_id, 'obligo') >= 1);
create policy entscheiden on delta.obligo_entscheide for all
  using (delta.recht(mandant_id, 'obligo') = 2)
  with check (delta.recht(mandant_id, 'obligo') = 2 and von = delta.ich()
    and exists (select 1 from delta.obligo_posten p where p.mandant_id = obligo_entscheide.mandant_id
                and p.lieferant = obligo_entscheide.lieferant and p.nr = obligo_entscheide.nr));

create trigger protokoll after insert or update or delete on delta.obligo_entscheide
  for each row execute function delta.protokolliere();

-- Rechte für die Anwendungsrollen
do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.obligo_posten, delta.obligo_bewertet, delta.obligo_berechnet, delta.budget_stand to %I', r);
      execute format('grant select, insert, update, delete on delta.obligo_entscheide to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m03$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_04_anlagen.sql
do $nachtrag$
begin
  if to_regclass('delta.anfrage_anlagen') is not null then
    raise notice 'Migration 04 ist schon eingespielt';
  else
    raise notice 'Migration 04 wird eingespielt';
    execute $m04$
-- =====================================================================
-- Delta · Anlagen zu Budgetanfragen (Angebote, Kostenvoranschläge)
-- Stand 05.12.2026 · baut auf 20261203_01 bis _03 auf
--
-- Regeln (wie in der Anwendung)
--  * Erlaubt sind PDF, JPG und PNG bis 10 MB. Die Datei selbst liegt in einem S3-kompatiblen
--    Speicher (Supabase Storage, später z. B. STACKIT Object Storage) unter speicher_schluessel.
--    Diese Tabelle hält Beschreibung, Prüfsumme und Rechte.
--  * Wer die Anfrage sehen darf, sieht auch ihre Anlagen.
--  * Hochladen darf, wer im Mandanten Budgets bearbeiten darf und die Anfrage sieht.
--  * Entfernen darf nur, wer hochgeladen hat (oder ein Administrator), und nur bis zur ersten
--    Entscheidung. Danach bleiben Anlagen unverändert erhalten; Nachreichen bleibt möglich.
--  * Regel „Angebot erforderlich ab“ (budget_regeln.angebot_ab, null = keine Pflicht, 0 = bei jeder Anfrage):
--    Eine Freigabe ist erst möglich, wenn ein Angebot oder Kostenvoranschlag angehängt ist.
-- =====================================================================
set search_path = delta, public;

-- Neue Regel: für bestehende Mandanten zunächst aus (null), einschalten unter Budgets → Regeln
alter table delta.budget_regeln add column if not exists angebot_ab numeric(12,2) default null
  check (angebot_ab is null or angebot_ab >= 0);

create table delta.anfrage_anlagen (
  id            uuid primary key default gen_random_uuid(),
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  anfrage_id    uuid not null references delta.budget_anfragen(id) on delete cascade,
  art           text not null check (art in ('angebot','kostenvoranschlag','sonstiges')),
  dateiname     text not null check (length(dateiname) between 1 and 200),
  mime          text not null check (mime in ('application/pdf','image/jpeg','image/png')),
  groesse       int  not null check (groesse > 0 and groesse <= 10485760),
  sha256        text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  speicher_schluessel text not null unique,      -- <mandant>/anfragen/<anfrage>/<id>
  nachgereicht  boolean not null default false,   -- nach der ersten Entscheidung hochgeladen
  hochgeladen_von uuid not null default delta.ich(),
  hochgeladen_am  timestamptz not null default now()
);
create index on delta.anfrage_anlagen (anfrage_id);

-- Ist zu einer Anfrage schon entschieden worden? (unabhängig von den Leserechten des Aufrufers)
create or replace function delta.anfrage_entschieden(a uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.freigabe_schritte where anfrage_id = a);
$$;

-- Beim Hochladen: Mandant prüfen, Speicherort, Benutzer und Zeitpunkt festlegen
create or replace function delta.anlage_vorbereiten() returns trigger
language plpgsql security definer set search_path = delta as $$
declare m uuid;
begin
  select mandant_id into m from delta.budget_anfragen where id = new.anfrage_id;
  if m is null or m <> new.mandant_id then raise exception 'Anfrage gehört zu einem anderen Mandanten'; end if;
  new.id := coalesce(new.id, gen_random_uuid());
  new.speicher_schluessel := new.mandant_id || '/anfragen/' || new.anfrage_id || '/' || new.id;
  new.nachgereicht := delta.anfrage_entschieden(new.anfrage_id);
  new.hochgeladen_von := delta.ich();
  new.hochgeladen_am := now();
  return new;
end $$;
create trigger anlage_vorbereiten before insert on delta.anfrage_anlagen
  for each row execute function delta.anlage_vorbereiten();

-- Einziger Weg, eine Anfrage zu entscheiden (wie 20261203_01, zusätzlich Regel „Angebot erforderlich ab“)
create or replace function delta.anfrage_entscheiden(p_anfrage uuid, p_ok boolean, p_grund text default null)
returns text language plpgsql security definer set search_path = delta as $$
declare
  a delta.budget_anfragen; n int; soll uuid; ab numeric;
begin
  select * into a from delta.budget_anfragen where id = p_anfrage for update;
  if not found or not delta.hat_zugang(a.mandant_id) then raise exception 'Anfrage nicht gefunden'; end if;
  if a.status <> 'offen' then raise exception 'Anfrage ist bereits %', a.status; end if;
  if delta.recht(a.mandant_id, 'budgets') < 2 then raise exception 'Keine Berechtigung für Budgets'; end if;
  select count(*) into n from delta.freigabe_schritte where anfrage_id = a.id;
  soll := (a.stufen -> n ->> 'wer')::uuid;
  if soll is distinct from delta.ich() and not delta.ist_admin() then
    raise exception 'Diese Stufe entscheidet ein anderer Benutzer';
  end if;
  select angebot_ab into ab from delta.budget_regeln where mandant_id = a.mandant_id;
  if p_ok and ab is not null and a.betrag >= ab and not exists (
       select 1 from delta.anfrage_anlagen x where x.anfrage_id = a.id and x.art in ('angebot','kostenvoranschlag')) then
    raise exception 'Freigabe erst mit Angebot oder Kostenvoranschlag als Anlage (Regel ab % €)', ab;
  end if;
  insert into delta.freigabe_schritte (anfrage_id, mandant_id, stufe, fuer, entschieden_von, ok, grund)
  values (a.id, a.mandant_id, n + 1, soll, delta.ich(), p_ok, nullif(p_grund, ''));
  update delta.budget_anfragen
     set status = case when not p_ok then 'abgelehnt' when n + 1 >= jsonb_array_length(a.stufen) then 'freigegeben' else 'offen' end
   where id = a.id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (a.mandant_id, delta.ich(), 'budget_anfragen', case when p_ok then 'FREIGABE' else 'ABLEHNUNG' end, a.id::text,
          a.text || ', ' || a.betrag || ' €' || case when soll <> delta.ich() then ' (in Vertretung)' else '' end);
  return (select status from delta.budget_anfragen where id = a.id);
end $$;

-- Für den Dateispeicher: Darf der angemeldete Benutzer ein Objekt ohne Beschreibung (verwaist) entfernen?
create or replace function delta.anlage_objekt_verwaist(schluessel text) returns boolean
language sql stable security definer set search_path = delta as $$
  select not exists (select 1 from delta.anfrage_anlagen where speicher_schluessel = schluessel)
     and split_part(schluessel, '/', 1) ~ '^[0-9a-f-]{36}$'
     and delta.recht(split_part(schluessel, '/', 1)::uuid, 'budgets') = 2;
$$;

-- ---------------------------------------------------------------------
-- Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.anfrage_anlagen enable row level security;

-- Sichtbar, wenn die Anfrage sichtbar ist (die Unterabfrage unterliegt den Zeilenrechten der Anfragen)
create policy lesen on delta.anfrage_anlagen for select
  using (exists (select 1 from delta.budget_anfragen a where a.id = anfrage_id));
create policy hochladen on delta.anfrage_anlagen for insert
  with check (delta.recht(mandant_id, 'budgets') = 2 and hochgeladen_von = delta.ich()
              and exists (select 1 from delta.budget_anfragen a where a.id = anfrage_id and a.mandant_id = anfrage_anlagen.mandant_id));
create policy entfernen on delta.anfrage_anlagen for delete
  using ((hochgeladen_von = delta.ich() or delta.ist_admin()) and not delta.anfrage_entschieden(anfrage_id));
-- kein UPDATE: eine Anlage bleibt, wie sie hochgeladen wurde

create trigger protokoll after insert or update or delete on delta.anfrage_anlagen
  for each row execute function delta.protokolliere();

do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, delete on delta.anfrage_anlagen to %I', r);
      execute format('revoke update on delta.anfrage_anlagen from %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m04$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_05_risiko.sql
do $nachtrag$
begin
  if to_regclass('delta.risiko_kennzahlen') is not null then
    raise notice 'Migration 05 ist schon eingespielt';
  else
    raise notice 'Migration 05 wird eingespielt';
    execute $m05$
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
$m05$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_06_waehrung.sql
do $nachtrag$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'delta' and table_name = 'mandanten' and column_name = 'wkz') then
    raise notice 'Migration 06 ist schon eingespielt';
  else
    raise notice 'Migration 06 wird eingespielt';
    execute $m06$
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
$m06$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_07_kost_zuordnung.sql
do $nachtrag$
begin
  if to_regclass('delta.budget_stand') is not null and pg_get_viewdef('delta.budget_stand'::regclass) not like '%ELSE x.kost2%' then
    raise notice 'Migration 07 ist schon eingespielt';
  else
    raise notice 'Migration 07 wird eingespielt';
    execute $m07$
-- =====================================================================
-- Delta · Zuordnung von Buchungen zu Budgets über KOST1/KOST2
-- Stand 05.12.2026 · gleiche Regel wie beim Obligo (delta.obligo_budget):
--  * Buchung mit Kostenträger (KOST2) → Projektbudget mit dieser Nummer
--  * Buchung ohne KOST2, mit Kostenstelle (KOST1) → Kostenstellenbudget
--  * Verglichen werden nur die Ziffern: „100“, „KST 100“ und „KST100“ sind dieselbe Kostenstelle,
--    „2602“ und „P-2602“ dasselbe Projekt (DATEV exportiert KOST1/KOST2 meist ohne Präfix).
-- Damit zählt eine Projektbuchung nicht zusätzlich bei ihrer Kostenstelle (keine Doppelzählung).
-- =====================================================================
set search_path = delta, public;

create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and delta.obligo_budget(x.mandant_id, extract(year from x.datum)::int, x.kost1, x.kost2) = b.id), 0) as ausgegeben,
       -- ERP-Bestellungen, gemindert um bereits eingegangene Rechnungen
         coalesce((select sum(greatest(0, o.betrag - coalesce(c.netto, 0))) from delta.bestellungen o
                   left join delta.obligo_berechnet c on c.mandant_id = o.mandant_id and c.bezug = o.nr
                   where o.budget_id = b.id), 0)
       -- freigegebene Anfragen (Anteil des Budgetjahres), gemindert um Rechnungen mit Bezug
       + coalesce((select sum(greatest(0, a.betrag / a.verteilung_monate - coalesce(c.netto, 0))) from delta.budget_anfragen a
                   left join delta.obligo_berechnet c on c.mandant_id = a.mandant_id and c.bezug = a.nr
                   where a.budget_id = b.id and a.status = 'freigegeben'), 0)
       -- Obligo aus dem Import (noch nicht in der SuSa)
       + coalesce((select sum(p.netto) from delta.obligo_posten p
                   where p.mandant_id = b.mandant_id
                     and delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) = b.id
                     and extract(year from p.belegdatum) = b.jahr
                     and not (p.art = 'Bestellung' and exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr))
                     and not (coalesce((select e.entscheid = 'gebucht' from delta.obligo_entscheide e where e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr), false)
                              or (p.status in ('gebucht','bezahlt') and coalesce(p.periode, date_trunc('month', p.belegdatum)::date) <= coalesce(delta.ist_ende(p.mandant_id), '1900-01-01')))), 0)
         as zugesagt
from delta.budgets b
where delta.budget_sichtbar(b.id);
$m07$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_08_budget_buchungen.sql
do $nachtrag$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'delta' and p.proname = 'buchung_im_eigenen_budget') then
    raise notice 'Migration 08 ist schon eingespielt';
  else
    raise notice 'Migration 08 wird eingespielt';
    execute $m08$
-- =====================================================================
-- Delta · Budgetverantwortliche sehen die Buchungen ihrer eigenen Budgets
-- Stand 05.12.2026 · Vorgabe Patrick: Wer ein Budget verantwortet, soll sehen, wie es sich zusammensetzt.
--  * Sichtbar ist genau, was in „ausgegeben“ des eigenen Budgets zählt (budget_stand, Migration 07):
--    Konto mit Kostenart, Zuordnung über KOST1/KOST2 (delta.obligo_budget), Budgetjahr = Buchungsjahr.
--  * Alle übrigen Einzelbuchungen bleiben dem Sonderrecht „buch“ vorbehalten.
--  * Lohn- und Gehaltskonten tragen keine Kostenart und bleiben damit geschützt (Gehälter: Sonderrecht „gehalt“).
-- =====================================================================
set search_path = delta, public;

create or replace function delta.buchung_im_eigenen_budget(m uuid, datum date, konto text, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select (k1 is not null or k2 is not null)
    and exists (select 1 from delta.konten k where k.mandant_id = m and k.nr = konto and k.kostenart is not null)
    and exists (select 1 from delta.budgets b
                where b.id = delta.obligo_budget(m, extract(year from datum)::int, k1, k2)
                  and b.verantwortlich = delta.ich() and delta.recht(m, 'budgets') >= 1);
$$;

drop policy if exists eigenes_budget on delta.buchungen;
create policy eigenes_budget on delta.buchungen for select
  using (delta.buchung_im_eigenen_budget(mandant_id, datum, konto, kost1, kost2));

do $$
declare r text;
begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function delta.buchung_im_eigenen_budget(uuid, date, text, text, text) to %I', r);
    end if;
  end loop;
end $$;
$m08$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261205_09_ust_liquiditaet_rueckstaende.sql
do $nachtrag$
begin
  if to_regclass('delta.konten_steuersatz') is not null then
    raise notice 'Migration 09 ist schon eingespielt';
  else
    raise notice 'Migration 09 wird eingespielt';
    execute $m09$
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
$m09$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_10_rolle_bereichsleitung.sql
do $nachtrag$
begin
  if to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'bereich') then
    raise notice 'Migration 10 ist schon eingespielt';
  else
    raise notice 'Migration 10 wird eingespielt';
    execute $m10$
-- Delta · Rolle „Bereichsleitung“ (06.12.2026)
--
-- Mit den Branchenpaketen verantworten nicht nur Fertigungsleitungen Budgets, sondern auch Filialleitung, Einkauf,
-- Marketing, Logistik oder Bauleitung. Die neue Standardrolle hat dieselben Rechte wie die Fertigungsleitung
-- (eigene Budgets bearbeiten, Obligo lesen, Betriebsdaten pflegen, keine Liquidität) und ist branchenneutral benannt.
-- Rechte werden aus der Rolle „fert“ übernommen, damit spätere Funktionen (Risiko, Obligo …) dort schon gesetzt sind.

insert into delta.rollen (id, name, beschreibung, rechte, flags, fest)
select 'bereich', 'Bereichsleitung',
       'Verantwortet die Budgets eines Bereichs (z. B. Filiale, Einkauf, Marketing, Bauleitung), sieht keine Liquidität',
       r.rechte, r.flags, false
from delta.rollen r where r.id = 'fert'
on conflict (id) do nothing;  -- angepasste Rolle nicht überschreiben
$m10$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_11_planung_fuehrend.sql
do $nachtrag$
begin
  if to_regclass('delta.planwerte_verlauf') is not null then
    raise notice 'Migration 11 ist schon eingespielt';
  else
    raise notice 'Migration 11 wird eingespielt';
    execute $m11$
-- Delta · Planung in Delta, Budgets aus dem Plan (06.12.2026, Vorgabe von Patrick)
--
-- Delta ist für die Planung führend. Mandanten, die in Delta planen, pflegen keine eigene Planung in DATEV oder Agenda;
-- brauchen diese die Planwerte, kommen sie aus dem Export von Delta. Daraus folgt:
-- 1. Pläne haben ein Jahr und je Jahr genau eine Grundlage (Hauptszenario). Sie speist Soll-Ist, Prognose und Liquidität.
-- 2. Planwerte stehen je BWA-Zeile, Konto und optional KOST1/KOST2 und Monat. BWA-Zeile = Summe ihrer Konten,
--    Konto = Wert ohne KOST + Werte je KOST. Jede Änderung steht im Verlauf (alt → neu, wer, wann, Grund).
-- 3. Budget = Plan: Das Budget einer Kostenstelle bzw. eines Projekts sind die KOST-Zeilen des Grundlage-Plans seines Jahres,
--    die Kostenart folgt aus dem Konto. Die Tabelle budget_positionen entfällt; die Beträge werden in den Plan übernommen.
-- 4. Ein freigegebener Plan bleibt freigegeben und gesperrt. Ausnahme: KOST-Zeilen der Grundlage (Budgets) dürfen
--    Berechtigte mit „Alle Budgets sehen“ weiter ändern, jede Änderung nach Freigabe braucht einen Grund.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Pläne: Jahr, Grundlage, Herkunft
-- ---------------------------------------------------------------------
alter table delta.plaene
  add column jahr int,
  add column grundlage boolean not null default false,
  add column quelle text not null default 'leer' check (quelle in ('leer','hochrechnung','kopie','excel','uebernahme')),
  add column quelle_plan uuid references delta.plaene(id) on delete set null,
  add column erstellt_von uuid default delta.ich(),
  add column erstellt_am timestamptz not null default now();
update delta.plaene p set jahr = coalesce((select extract(year from min(w.monat))::int from delta.planwerte w where w.plan_id = p.id), extract(year from now())::int);
alter table delta.plaene
  alter column jahr set not null,
  add constraint plaene_jahr check (jahr between 2000 and 2100),
  add constraint plaene_grundlage_hauptszenario check (not grundlage or szenario = 'haupt');
-- Bestehende Pläne: je Mandant und Jahr wird der zuletzt freigegebene Hauptplan Grundlage, sonst der erste Hauptplan
update delta.plaene set grundlage = true where id in (
  select distinct on (mandant_id, jahr) id from delta.plaene where szenario = 'haupt'
  order by mandant_id, jahr, (status = 'freigegeben') desc, freigegeben_am desc nulls last, id);
create unique index plaene_eine_grundlage_je_jahr on delta.plaene (mandant_id, jahr) where grundlage;

create or replace function delta.plan_pruefen() returns trigger
language plpgsql set search_path = delta as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'freigegeben' then raise exception 'Ein freigegebener Plan kann nicht gelöscht werden.'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' then
    if old.status = 'freigegeben' and new.status <> 'freigegeben' then
      raise exception 'Ein freigegebener Plan bleibt freigegeben. Änderungen laufen über einen neuen Plan (Forecast).';
    end if;
    if new.jahr <> old.jahr or new.mandant_id <> old.mandant_id then raise exception 'Jahr und Mandant eines Plans stehen fest.'; end if;
  end if;
  if new.status = 'freigegeben' and (tg_op = 'INSERT' or old.status <> 'freigegeben') then
    new.freigegeben_von := coalesce(new.freigegeben_von, delta.ich());
    new.freigegeben_am := coalesce(new.freigegeben_am, now());
  end if;
  return new;
end $$;
create trigger plan_pruefen before insert or update or delete on delta.plaene for each row execute function delta.plan_pruefen();

-- ---------------------------------------------------------------------
-- 2. Planwerte je BWA-Zeile, Konto und KOST; Verlauf jeder Änderung
-- ---------------------------------------------------------------------
alter table delta.planwerte
  add column konto text not null default '',
  add column kost1 text not null default '',
  add column kost2 text not null default '';
alter table delta.planwerte drop constraint planwerte_pkey;
alter table delta.planwerte add primary key (plan_id, zeile, konto, kost1, kost2, monat);
alter table delta.planwerte add constraint planwerte_kost_nur_mit_konto check (konto <> '' or (kost1 = '' and kost2 = ''));

create table delta.planwerte_verlauf (
  id            bigint generated always as identity primary key,
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  zeile         text not null,
  konto         text not null,
  kost1         text not null,
  kost2         text not null,
  monat         date not null,
  alt           numeric(14,2),               -- null: Zeile neu angelegt
  neu           numeric(14,2),               -- null: Zeile entfernt
  nach_freigabe boolean not null default false,
  grund         text,
  geaendert_von uuid,
  geaendert_am  timestamptz not null default now()
);
create index on delta.planwerte_verlauf (plan_id, konto, kost1, kost2, geaendert_am desc);
-- Nur fortschreiben; Löschen nur zusammen mit einem Entwurf (Kaskade)
create or replace function delta.planverlauf_schuetzen() returns trigger
language plpgsql set search_path = delta as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from delta.plaene where id = old.plan_id) then return old; end if;
  raise exception 'Der Verlauf eines Plans kann nicht geändert oder gelöscht werden';
end $$;
create trigger nur_fortschreiben before update or delete on delta.planwerte_verlauf for each row execute function delta.planverlauf_schuetzen();

-- Prüft Monat und Mandant und schreibt den Verlauf. Nach Freigabe braucht jede Änderung einen Grund:
-- die Anwendung setzt ihn je Transaktion mit set_config('delta.grund', '…', true).
create or replace function delta.planwert_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  p delta.plaene;
  r record;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from delta.plaene where id = r.plan_id;
  if not found then if tg_op = 'DELETE' then return old; end if; return new; end if;   -- Plan wird gerade gelöscht (Kaskade)
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Planwert gehört zu einem anderen Mandanten als sein Plan'; end if;
    if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
      raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
    end if;
    if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger planwert_pruefen before insert or update or delete on delta.planwerte for each row execute function delta.planwert_pruefen();

-- Wer darf einen Planwert ändern? Entwurf: Recht „planung“ zum Bearbeiten. KOST-Zeilen der Grundlage (Budgets):
-- auch Recht „budgets“ zum Bearbeiten mit Sonderrecht „Alle Budgets sehen“, auch nach Freigabe.
create or replace function delta.planwert_aenderbar(pid uuid, m uuid, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and (
       (p.status = 'entwurf' and delta.recht(m, 'planung') = 2)
    or (p.grundlage and (k1 <> '' or k2 <> '') and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'))));
$$;
drop policy pflegen on delta.planwerte;
create policy pflegen on delta.planwerte for all
  using (delta.planwert_aenderbar(plan_id, mandant_id, kost1, kost2))
  with check (delta.planwert_aenderbar(plan_id, mandant_id, kost1, kost2));

alter table delta.planwerte_verlauf enable row level security;
create policy lesen on delta.planwerte_verlauf for select using (
  delta.recht_eine(mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1
  or ((kost1 <> '' or kost2 <> '') and coalesce(delta.budget_sichtbar(delta.obligo_budget(mandant_id, extract(year from monat)::int, nullif(kost1, ''), nullif(kost2, ''))), false)));

-- ---------------------------------------------------------------------
-- 3. Budget = Plan
-- ---------------------------------------------------------------------
-- Budgetwerte je Budget, Kostenart, Konto und Monat aus den KOST-Zeilen der Grundlage des Budgetjahres.
-- Rechnet mit den Rechten ihres Eigentümers und zeigt nur sichtbare Budgets (wie budget_stand), damit eine
-- Bereichsleitung ihr Budget sieht, ohne den ganzen Plan lesen zu dürfen.
create or replace view delta.budget_planwerte as
select b.id as budget_id, b.mandant_id, k.kostenart, w.konto, w.kost1, w.kost2, w.monat, w.wert as betrag
from delta.budgets b
join delta.plaene p on p.mandant_id = b.mandant_id and p.jahr = b.jahr and p.grundlage
join delta.planwerte w on w.plan_id = p.id and (w.kost1 <> '' or w.kost2 <> '')
join delta.konten k on k.mandant_id = w.mandant_id and k.nr = w.konto and k.kostenart is not null
where delta.obligo_budget(b.mandant_id, b.jahr, nullif(w.kost1, ''), nullif(w.kost2, '')) = b.id
  and delta.budget_sichtbar(b.id);
create or replace view delta.budget_positionen_plan as
select budget_id, mandant_id, kostenart, sum(betrag) as betrag
from delta.budget_planwerte group by budget_id, mandant_id, kostenart;

-- Vorhandene Budgetbeträge in den Plan übernehmen (je Kostenart auf ihr Konto, gleichmäßig auf zwölf Monate, Rest im Dezember)
do $$
declare
  r record; pid uuid; kto text; zl text; i int; teil numeric; rest numeric;
begin
  for r in select x.kostenart, x.betrag, b.mandant_id, b.jahr, b.art, b.code
           from delta.budget_positionen x join delta.budgets b on b.id = x.budget_id where x.betrag <> 0 loop
    select id into pid from delta.plaene where mandant_id = r.mandant_id and jahr = r.jahr and grundlage;
    if pid is null then
      insert into delta.plaene (mandant_id, name, jahr, grundlage, quelle) values (r.mandant_id, 'Budget ' || r.jahr, r.jahr, true, 'uebernahme') returning id into pid;
    end if;
    select nr, coalesce(bwa_position, 'kosten') into kto, zl from delta.konten where mandant_id = r.mandant_id and kostenart = r.kostenart order by nr limit 1;
    if kto is null then raise exception 'Kostenart % hat beim Mandanten kein Konto; Budget % lässt sich nicht in den Plan übernehmen', r.kostenart, r.code; end if;
    rest := r.betrag;
    for i in 1..12 loop
      teil := case when i = 12 then rest else round(r.betrag / 12, 2) end; rest := rest - teil;
      insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert)
      values (pid, r.mandant_id, zl, kto,
              case when r.art = 'kst' then regexp_replace(r.code, '\D', '', 'g') else '' end,
              case when r.art = 'proj' then regexp_replace(r.code, '\D', '', 'g') else '' end,
              make_date(r.jahr, i, 1), teil)
      on conflict (plan_id, zeile, konto, kost1, kost2, monat) do update set wert = delta.planwerte.wert + excluded.wert;
    end loop;
  end loop;
end $$;

-- Sichten, die bisher budget_positionen lasen, lesen jetzt den Plan
create or replace view delta.obligo_bewertet with (security_invoker = true) as
with basis as (
  select p.*, e.entscheid,
         coalesce(p.periode, date_trunc('month', p.belegdatum)::date) as periode_eff,
         delta.ist_ende(p.mandant_id) as susa_bis,
         delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) as budget_id,
         exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr) and p.art = 'Bestellung' as doppelt_erp
  from delta.obligo_posten p
  left join delta.obligo_entscheide e on e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr
)
select b.id, b.mandant_id, b.art, b.nr, b.lieferant, b.text, b.kost1, b.kost2, b.kostenart, b.bezug, b.belegdatum,
       b.netto, b.ust_satz, round(b.netto * (1 + b.ust_satz / 100), 2) as brutto, b.status, b.quelle, b.entscheid,
       coalesce(b.faellig, coalesce(b.liefertermin, b.belegdatum) + coalesce(b.zahlungsziel_tage, 30)) as faellig_eff,
       b.faellig is null as faellig_geschaetzt,
       b.budget_id,
       -- Kostenart, die im Budget existiert (sonst „sonst“, sonst die erste)
       case when b.budget_id is null then b.kostenart else coalesce(
         (select kostenart from delta.budget_positionen_plan x where x.budget_id = b.budget_id and x.kostenart = b.kostenart),
         (select kostenart from delta.budget_positionen_plan x where x.budget_id = b.budget_id and x.kostenart = 'sonst'),
         (select min(kostenart) from delta.budget_positionen_plan x where x.budget_id = b.budget_id)) end as kostenart_budget,
       r.im_ist,
       (not r.im_ist and b.status not in ('gebucht','bezahlt') and b.susa_bis is not null
         and date_trunc('month', b.belegdatum) <= b.susa_bis and b.entscheid is distinct from 'offen') as pruefen,
       b.doppelt_erp,
       (not r.im_ist and not b.doppelt_erp and b.budget_id is not null) as im_obligo,
       (not r.im_ist and not b.doppelt_erp and b.status <> 'bezahlt') as in_liquiditaet
from basis b
cross join lateral (select coalesce(b.entscheid = 'gebucht', false)
  or (b.status in ('gebucht','bezahlt') and b.susa_bis is not null and b.periode_eff <= b.susa_bis) as im_ist) r;

create or replace view delta.budget_stand as
select b.id as budget_id, b.mandant_id, b.code, b.name, b.verantwortlich,
       coalesce((select sum(betrag) from delta.budget_positionen_plan p where p.budget_id = b.id), 0) as budget,
       coalesce((select sum(x.betrag) from delta.buchungen x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
                 where x.mandant_id = b.mandant_id and extract(year from x.datum) = b.jahr and k.kostenart is not null
                   and delta.obligo_budget(x.mandant_id, extract(year from x.datum)::int, x.kost1, x.kost2) = b.id), 0) as ausgegeben,
       -- ERP-Bestellungen, gemindert um bereits eingegangene Rechnungen
         coalesce((select sum(greatest(0, o.betrag - coalesce(c.netto, 0))) from delta.bestellungen o
                   left join delta.obligo_berechnet c on c.mandant_id = o.mandant_id and c.bezug = o.nr
                   where o.budget_id = b.id), 0)
       -- freigegebene Anfragen (Anteil des Budgetjahres), gemindert um Rechnungen mit Bezug
       + coalesce((select sum(greatest(0, a.betrag / a.verteilung_monate - coalesce(c.netto, 0))) from delta.budget_anfragen a
                   left join delta.obligo_berechnet c on c.mandant_id = a.mandant_id and c.bezug = a.nr
                   where a.budget_id = b.id and a.status = 'freigegeben'), 0)
       -- Obligo aus dem Import (noch nicht in der SuSa)
       + coalesce((select sum(p.netto) from delta.obligo_posten p
                   where p.mandant_id = b.mandant_id
                     and delta.obligo_budget(p.mandant_id, extract(year from p.belegdatum)::int, p.kost1, p.kost2) = b.id
                     and extract(year from p.belegdatum) = b.jahr
                     and not (p.art = 'Bestellung' and exists (select 1 from delta.bestellungen o where o.mandant_id = p.mandant_id and o.nr = p.nr))
                     and not (coalesce((select e.entscheid = 'gebucht' from delta.obligo_entscheide e where e.mandant_id = p.mandant_id and e.lieferant = p.lieferant and e.nr = p.nr), false)
                              or (p.status in ('gebucht','bezahlt') and coalesce(p.periode, date_trunc('month', p.belegdatum)::date) <= coalesce(delta.ist_ende(p.mandant_id), '1900-01-01')))), 0)
         as zugesagt
from delta.budgets b
where delta.budget_sichtbar(b.id);

drop table delta.budget_positionen;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.planwerte_verlauf, delta.budget_planwerte, delta.budget_positionen_plan to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m11$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_12_teilplaene_investitionen_finanzierung.sql
do $nachtrag$
begin
  if to_regclass('delta.plan_anlagen') is not null then
    raise notice 'Migration 12 ist schon eingespielt';
  else
    raise notice 'Migration 12 wird eingespielt';
    execute $m12$
-- Delta · Teilpläne Investitionen und Finanzierung (06.12.2026, Vorgabe von Patrick: Variante a)
--
-- Der Teilplan führt. Aus dem Investitionsplan rechnet Delta die Abschreibung und die Zugänge je Anlagekonto und KOST
-- (Investitionsbudgets), aus dem Finanzierungsplan die Zinsen. Diese Planwerte sind gesperrt (herkunft = 'teilplan');
-- Abweichungen nur über Planwerte mit herkunft = 'anpassung' und Grund. Welche Konten die berechneten Werte aufnehmen,
-- steht je Mandant in konten.plan_aus. Jede Eingabe in den Teilplänen steht im Verlauf (teilplan_verlauf).
-- Liquidität und Bilanz rechnet die Anwendung aus denselben Größen (plan_teilplan_liquiditaet).
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Konten für berechnete Planwerte, Herkunft eines Planwerts
-- ---------------------------------------------------------------------
alter table delta.konten add column plan_aus text check (plan_aus in ('abschreibung','abschreibung_immateriell','zinsen'));
create unique index konten_plan_aus_je_mandant on delta.konten (mandant_id, plan_aus) where plan_aus is not null;

alter table delta.planwerte add column herkunft text not null default 'eingabe' check (herkunft in ('eingabe','teilplan','anpassung'));
alter table delta.planwerte drop constraint planwerte_pkey;
alter table delta.planwerte add primary key (plan_id, zeile, konto, kost1, kost2, monat, herkunft);
alter table delta.planwerte_verlauf add column herkunft text not null default 'eingabe';

-- ---------------------------------------------------------------------
-- 2. Teilpläne
-- ---------------------------------------------------------------------
create table delta.plan_anlagen (                       -- Zugänge des Investitionsplans
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung   text not null check (length(bezeichnung) between 1 and 200),
  konto         text not null check (konto ~ '^[0-9]{3,5}$'),          -- Anlagekonto (SKR04 0100–0199 immateriell)
  nutzungsdauer_monate int not null check (nutzungsdauer_monate between 1 and 1200),
  kost1         text not null default '',
  kost2         text not null default ''
);
create table delta.plan_anlagen_zugaenge (              -- netto je Monat (Anzahlungen und Teillieferungen als eigene Monate)
  anlage_id     uuid not null references delta.plan_anlagen(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  monat         date not null,
  betrag        numeric(14,2) not null check (betrag >= 0),
  primary key (anlage_id, monat)
);
create table delta.plan_darlehen (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung   text not null check (length(bezeichnung) between 1 and 200),
  bank          text,
  art           text not null default 'raten' check (art in ('raten','annuitaet','endfaellig')),
  betrag        numeric(14,2) not null check (betrag >= 0),   -- Bestand: Restschuld am Jahresanfang; neu: Auszahlungsbetrag
  auszahlung    date,                                          -- null: Bestand
  zins_prozent  numeric(6,3) not null default 0 check (zins_prozent >= 0),
  tilgung_monat numeric(14,2) not null default 0 check (tilgung_monat >= 0),   -- Ratendarlehen
  rate_monat    numeric(14,2) not null default 0 check (rate_monat >= 0),      -- Annuitätendarlehen
  tilgung_ab    date                                           -- Tilgungsbeginn bzw. Fälligkeit (endfällig)
);
create table delta.plan_teilwerte (                     -- Eingabereihen je Monat
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  art           text not null check (art in ('afa_bestand','verkauf','zinsen_sonst')),
  konto         text not null default '',                     -- bei afa_bestand das Abschreibungskonto
  monat         date not null,
  betrag        numeric(14,2) not null check (betrag >= 0),
  primary key (plan_id, art, konto, monat)
);
create table delta.teilplan_verlauf (
  id            bigint generated always as identity primary key,
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  tabelle       text not null,
  schluessel    text not null,
  alt           jsonb,                                         -- null: neu angelegt
  neu           jsonb,                                         -- null: entfernt
  nach_freigabe boolean not null default false,
  grund         text,
  geaendert_von uuid,
  geaendert_am  timestamptz not null default now()
);
create index on delta.teilplan_verlauf (plan_id, schluessel, geaendert_am desc);
create trigger nur_fortschreiben before update or delete on delta.teilplan_verlauf for each row execute function delta.planverlauf_schuetzen();

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Zins- und Tilgungsplan je Darlehen im Planjahr (wie die Anwendung): Zinsen = Restschuld nach Auszahlung × Zinssatz / 12
create or replace function delta.plan_darlehen_monate(pid uuid)
returns table (darlehen_id uuid, monat date, auszahlung numeric, zinsen numeric, tilgung numeric, restschuld numeric)
language plpgsql stable security definer set search_path = delta as $$
declare
  p delta.plaene; d delta.plan_darlehen; r numeric; z numeric; t numeric; m date; i int; vorher boolean;
begin
  select * into p from delta.plaene x where x.id = pid; if not found then return; end if;
  for d in select * from delta.plan_darlehen x where x.plan_id = pid order by x.bezeichnung, x.id loop
    vorher := d.auszahlung is not null and d.auszahlung < make_date(p.jahr, 1, 1);
    r := case when d.auszahlung is not null and not vorher then 0 else d.betrag end;
    for i in 1..12 loop
      m := make_date(p.jahr, i, 1); auszahlung := 0;
      if d.auszahlung = m then r := r + d.betrag; auszahlung := d.betrag; end if;
      z := round(r * d.zins_prozent / 100 / 12, 2); t := 0;
      if r > 0 and (d.auszahlung is null or vorher or m > d.auszahlung) and (d.tilgung_ab is null or m >= d.tilgung_ab) then
        t := case d.art when 'annuitaet' then greatest(0, least(d.rate_monat - z, r))
                        when 'endfaellig' then case when d.tilgung_ab = m then r else 0 end
                        else least(d.tilgung_monat, r) end;
      end if;
      t := round(t, 2); r := round(r - t, 2);
      darlehen_id := d.id; monat := m; zinsen := z; tilgung := t; restschuld := r;
      return next;
    end loop;
  end loop;
end $$;

-- Abschreibung je Konto und Monat: Bestand + jeder Zugang linear über die Nutzungsdauer ab seinem Monat
create or replace function delta.plan_abschreibung(pid uuid) returns table (konto text, monat date, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select * from delta.plaene where id = pid),
  mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  ziel as (select (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung') as sach,
                  coalesce((select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung_immateriell'),
                           (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'abschreibung')) as imm),
  teile as (
    select case when a.konto < '0200' then (select imm from ziel) else (select sach from ziel) end as konto, mo.monat, z.betrag / a.nutzungsdauer_monate as betrag
    from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id
    join mo on mo.monat >= z.monat and mo.monat < z.monat + make_interval(months => a.nutzungsdauer_monate)
    where a.plan_id = pid
    union all
    select t.konto, t.monat, t.betrag from delta.plan_teilwerte t where t.plan_id = pid and t.art = 'afa_bestand')
  select konto, monat, round(sum(betrag), 2) from teile where konto is not null group by konto, monat;
$$;

-- Liquiditätswirksame Größen der Teilpläne je Monat (für die Liquiditätsplanung der Anwendung)
create or replace function delta.plan_teilplan_liquiditaet(pid uuid)
returns table (monat date, investitionen numeric, anlagenverkauf numeric, darlehensauszahlungen numeric, tilgung numeric, zinsen_darlehen numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select * from delta.plaene where id = pid), mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  d as (select * from delta.plan_darlehen_monate(pid))
  select mo.monat,
    coalesce((select sum(z.betrag) from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid and z.monat = mo.monat), 0),
    coalesce((select sum(t.betrag) from delta.plan_teilwerte t where t.plan_id = pid and t.art = 'verkauf' and t.monat = mo.monat), 0),
    coalesce((select sum(d.auszahlung) from d where d.monat = mo.monat), 0),
    coalesce((select sum(d.tilgung) from d where d.monat = mo.monat), 0),
    coalesce((select sum(d.zinsen) from d where d.monat = mo.monat), 0)
  from mo where delta.recht_eine((select mandant_id from p), array['planung','liquiditaet','cockpit','prognose']) >= 1;
$$;

-- Berechnete Planwerte neu schreiben: Zugänge (Investitionsbudgets), Abschreibung, Zinsen
create or replace function delta.teilplan_uebernehmen(pid uuid) returns void
language plpgsql security definer set search_path = delta as $$
declare p delta.plaene; kz text;
begin
  select * into p from delta.plaene where id = pid; if not found then return; end if;
  perform set_config('delta.teilplan', 'an', true);
  delete from delta.planwerte where plan_id = pid and herkunft = 'teilplan';
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
  select pid, p.mandant_id, 'investition', a.konto, a.kost1, a.kost2, z.monat, sum(z.betrag), 'teilplan'
  from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid
  group by a.konto, a.kost1, a.kost2, z.monat;
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
  select pid, p.mandant_id, coalesce(k.bwa_position, 'abschreibungen'), x.konto, x.monat, x.betrag, 'teilplan'
  from delta.plan_abschreibung(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto;
  select nr into kz from delta.konten where mandant_id = p.mandant_id and plan_aus = 'zinsen';
  if kz is not null then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce((select bwa_position from delta.konten where mandant_id = p.mandant_id and nr = kz), 'zinsen'), kz, monat, sum(betrag), 'teilplan'
    from (select monat, zinsen as betrag from delta.plan_darlehen_monate(pid)
          union all select monat, betrag from delta.plan_teilwerte where plan_id = pid and art = 'zinsen_sonst') x
    group by monat;
  end if;
  perform set_config('delta.teilplan', '', true);
end $$;

-- ---------------------------------------------------------------------
-- 4. Planwerte: berechnete Werte gesperrt, Anpassung nur mit Grund
-- ---------------------------------------------------------------------
create or replace function delta.planwert_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  p delta.plaene;
  r record;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from delta.plaene where id = r.plan_id;
  if not found then if tg_op = 'DELETE' then return old; end if; return new; end if;   -- Plan wird gerade gelöscht (Kaskade)
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Planwert gehört zu einem anderen Mandanten als sein Plan'; end if;
    if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
      raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
    end if;
  end if;
  -- aus dem Teilplan berechnet: nur über teilplan_uebernehmen, ohne eigenen Verlauf (der steht im Teilplan)
  if r.herkunft = 'teilplan' or (tg_op = 'UPDATE' and old.herkunft = 'teilplan') then
    if coalesce(current_setting('delta.teilplan', true), '') <> 'an' then
      raise exception 'Dieser Planwert wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.';
    end if;
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if r.herkunft = 'eingabe' and (r.zeile = 'investition'
     or exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus is not null)) then
    raise exception 'Konto % wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.', r.konto;
  end if;
  if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  if r.herkunft = 'anpassung' and delta.ich() is not null and grund is null then
    raise exception 'Eine Anpassung des Teilplans braucht einen Grund.';
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von, herkunft)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich(), r.herkunft);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5. Teilpläne: wer darf ändern, Prüfung, Verlauf, Nachrechnen
-- ---------------------------------------------------------------------
-- Entwurf: Recht „planung“ zum Bearbeiten. Anlagen mit KOST in der Grundlage (Investitionsbudget) und ihre Zugänge:
-- auch Recht „budgets“ zum Bearbeiten mit „Alle Budgets sehen“, auch nach Freigabe (Budget = Plan).
create or replace function delta.teilplan_aenderbar(pid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.status = 'entwurf' and delta.recht(m, 'planung') = 2);
$$;
create or replace function delta.zugang_aenderbar(aid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_anlagen a join delta.plaene p on p.id = a.plan_id where a.id = aid and a.mandant_id = m and (
       delta.teilplan_aenderbar(p.id, m)
    or (p.grundlage and (a.kost1 <> '' or a.kost2 <> '') and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'))));
$$;
create or replace function delta.teilplan_lesbar(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht_eine(m, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1;
$$;

create or replace function delta.teilplan_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  r record; pid uuid; p delta.plaene; schl text;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then
    select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; schl := r.anlage_id || ':' || r.monat;
  elsif tg_table_name = 'plan_teilwerte' then
    pid := r.plan_id; schl := r.art || ':' || r.konto || ':' || r.monat;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte') then
      if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
        raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
      end if;
    elsif tg_table_name = 'plan_darlehen' then
      if (new.auszahlung is not null and new.auszahlung <> date_trunc('month', new.auszahlung)::date) or (new.tilgung_ab is not null and new.tilgung_ab <> date_trunc('month', new.tilgung_ab)::date) then
        raise exception 'Auszahlung und Tilgungsbeginn bitte als ersten Tag des Monats angeben';
      end if;
    end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.teilplan_verlauf (plan_id, mandant_id, tabelle, schluessel, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, tg_table_name, schl, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function delta.teilplan_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record; pid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_anlagen','plan_anlagen_zugaenge','plan_darlehen','plan_teilwerte'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
    execute format('create policy lesen on delta.%I for select using (delta.teilplan_lesbar(mandant_id))', t);
  end loop;
end $$;
create or replace function delta.anlage_aenderbar(pid uuid, m uuid, k1 text, k2 text) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.teilplan_aenderbar(pid, m)
      or exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.grundlage and (k1 <> '' or k2 <> '')
                 and delta.recht(m, 'budgets') = 2 and delta.sonderrecht(m, 'allebud'));
$$;
create policy pflegen on delta.plan_anlagen for all using (delta.anlage_aenderbar(plan_id, mandant_id, kost1, kost2)) with check (delta.anlage_aenderbar(plan_id, mandant_id, kost1, kost2));
create policy pflegen on delta.plan_darlehen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy pflegen on delta.plan_teilwerte for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy pflegen on delta.plan_anlagen_zugaenge for all using (delta.zugang_aenderbar(anlage_id, mandant_id)) with check (delta.zugang_aenderbar(anlage_id, mandant_id));
-- Wer ein Investitionsbudget sieht, sieht auch dessen Anlage und Zugänge
create or replace function delta.plan_jahr(pid uuid) returns int language sql stable security definer set search_path = delta as $$ select jahr from delta.plaene where id = pid; $$;
create policy budget_lesen on delta.plan_anlagen for select using ((kost1 <> '' or kost2 <> '') and coalesce(delta.budget_sichtbar(delta.obligo_budget(mandant_id, delta.plan_jahr(plan_id), nullif(kost1, ''), nullif(kost2, ''))), false));
alter table delta.teilplan_verlauf enable row level security;
create policy lesen on delta.teilplan_verlauf for select using (delta.teilplan_lesbar(mandant_id));

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_anlagen, delta.plan_anlagen_zugaenge, delta.plan_darlehen, delta.plan_teilwerte to %I', r);
      execute format('grant select on delta.teilplan_verlauf to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m12$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_13_teilplan_working_capital.sql
do $nachtrag$
begin
  if to_regclass('delta.plan_laufzeiten') is not null then
    raise notice 'Migration 13 ist schon eingespielt';
  else
    raise notice 'Migration 13 wird eingespielt';
    execute $m13$
-- Delta · Teilplan Working Capital (06.12.2026, Variante a wie Investitionen und Finanzierung)
--
-- Der Teilplan führt Forderungen, Vorräte und Verbindlichkeiten aus Lieferungen und Leistungen über Laufzeiten je Monat (Tage).
-- Dieselben Definitionen wie die Laufzeiten der Frühwarnung: Bestand / Wert der letzten drei Monate × 91,25 Tage, also
--   Forderungen       = Umsatz brutto der letzten drei Monate × Debitorenlaufzeit / 91,25
--   Vorräte           = Materialaufwand der letzten drei Monate × Lagerdauer / 91,25
--   Verbindlichkeiten = Materialaufwand brutto der letzten drei Monate × Kreditorenlaufzeit / 91,25
-- Brutto je Konto mit dessen Umsatzsteuersatz (delta.steuersatz), kein Mischsatz. Die Zahlungen folgen:
--   Einzahlungen von Kunden     = Umsatz brutto + Forderungen Vormonat − Forderungen Monatsende
--   Einkauf netto               = Materialaufwand + Vorräte Monatsende − Vorräte Vormonat − Bestandsveränderungen
--   Auszahlungen an Lieferanten = Materialaufwand brutto + (Einkauf − Materialaufwand) × brutto/netto des Materialaufwands
--                                 der drei Monate + Verbindlichkeiten Vormonat − Verbindlichkeiten Monatsende
-- Alle Werte centgenau gerundet, wie in der Anwendung (wcLauf). Im Ergebnisplan sperrt der Teilplan keine Zeile; Liquidität
-- und Bilanz der Anwendung folgen der Grundlage. Anfangsbestände (31.12. des Vorjahres) und die zwei Monate vor dem Planjahr
-- kommen aus der Summen- und Saldenliste; fehlen sie dort (Vorjahr noch nicht abgeschlossen), übergibt sie die Anwendung
-- (Hochrechnung). Fehlt etwas, nennt die Funktion die Lücke und rechnet den Wert nicht.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Bestandskonten des Working Capital je Mandant
-- ---------------------------------------------------------------------
-- Salden: Bestandskonten mit dem Saldo zum Monatsende (Soll +), Erfolgskonten mit dem Wert des Monats (Erlöse im Haben, also −)
alter table delta.konten add column working_capital text check (working_capital in ('forderungen','vorraete','verbindlichkeiten'));

-- ---------------------------------------------------------------------
-- 2. Laufzeiten je Plan und Monat
-- ---------------------------------------------------------------------
create table delta.plan_laufzeiten (
  plan_id       uuid not null references delta.plaene(id) on delete cascade,
  mandant_id    uuid not null references delta.mandanten(id) on delete cascade,
  art           text not null check (art in ('forderungen','vorraete','verbindlichkeiten')),
  monat         date not null,
  tage          numeric(5,1) not null check (tage >= 0 and tage <= 365),
  primary key (plan_id, art, monat)
);

-- Prüfung und Verlauf wie die übrigen Teilpläne (Monat im Planjahr, nach Freigabe nur mit Grund, Verlauf in teilplan_verlauf)
create or replace function delta.teilplan_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  r record; pid uuid; p delta.plaene; schl text;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then
    select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; schl := r.anlage_id || ':' || r.monat;
  elsif tg_table_name = 'plan_teilwerte' then
    pid := r.plan_id; schl := r.art || ':' || r.konto || ':' || r.monat;
  elsif tg_table_name = 'plan_laufzeiten' then
    pid := r.plan_id; schl := r.art || ':' || r.monat;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten') then
      if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
        raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
      end if;
    elsif tg_table_name = 'plan_darlehen' then
      if (new.auszahlung is not null and new.auszahlung <> date_trunc('month', new.auszahlung)::date) or (new.tilgung_ab is not null and new.tilgung_ab <> date_trunc('month', new.tilgung_ab)::date) then
        raise exception 'Auszahlung und Tilgungsbeginn bitte als ersten Tag des Monats angeben';
      end if;
    end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.teilplan_verlauf (plan_id, mandant_id, tabelle, schluessel, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, tg_table_name, schl, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create trigger pruefen before insert or update or delete on delta.plan_laufzeiten for each row execute function delta.teilplan_pruefen();
alter table delta.plan_laufzeiten enable row level security;
create policy lesen on delta.plan_laufzeiten for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_laufzeiten for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Umsatz bzw. Material eines Monats: im Planjahr aus den Planwerten (alle Zeilen eines Kontos), davor aus der SuSa.
-- brutto = Summe je Konto netto × (1 + Satz), auf Cent gerundet; null, wenn für ein Konto mit Wert der Satz fehlt
-- oder ein Planwert ohne Konto auf der Zeile steht. „fehlt“ nennt die Konten.
create or replace function delta.plan_wc_monat(pid uuid, m date, pos text,
  out netto numeric, out brutto numeric, out vorhanden boolean, out fehlt text)
language plpgsql stable security definer set search_path = delta as $$
declare p delta.plaene; r record; s numeric; b numeric := 0; f text[] := '{}';
begin
  select * into p from delta.plaene where id = pid;
  netto := 0; vorhanden := false;
  if p.id is null or delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1 then netto := null; return; end if;
  if extract(year from m)::int = p.jahr then
    for r in select w.konto, sum(w.wert) as wert from delta.planwerte w where w.plan_id = pid and w.monat = m and w.zeile = pos group by w.konto loop
      vorhanden := true; netto := netto + r.wert;
      if r.wert = 0 then continue; end if;
      s := case when r.konto = '' then null else delta.steuersatz(p.mandant_id, r.konto) end;
      if s is null then f := f || case when r.konto = '' then 'Planwert ohne Konto' else r.konto end; else b := b + r.wert * (1 + s / 100); end if;
    end loop;
    vorhanden := true;                                     -- im Planjahr zählt ein fehlender Planwert als 0
  else
    for r in select x.konto, case when pos = 'umsatz' then -x.betrag else x.betrag end as wert
             from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
             where x.mandant_id = p.mandant_id and x.monat = m and k.bwa_position = pos loop
      vorhanden := true; netto := netto + r.wert;
      if r.wert = 0 then continue; end if;
      s := delta.steuersatz(p.mandant_id, r.konto);
      if s is null then f := f || r.konto; else b := b + r.wert * (1 + s / 100); end if;
    end loop;
  end if;
  netto := round(netto, 2);
  brutto := case when cardinality(f) = 0 then round(b, 2) end;
  fehlt := nullif(array_to_string(f, ', '), '');
end $$;

-- Working Capital eines Plans je Monat. anfang (optional, von der Anwendung aus der Hochrechnung), z. B.
-- {"forderungen": 1700000, "vorraete": 2000000, "verbindlichkeiten": 520000,
--  "umsatz_brutto": {"2026-11-01": 1208668.12}, "materialaufwand": {"2026-11-01": 550502}, "materialaufwand_brutto": {"2026-11-01": 655097.38}}
create or replace function delta.plan_working_capital(pid uuid, anfang jsonb default '{}'::jsonb)
returns table (monat date, umsatz_brutto numeric, forderungen numeric, einzahlungen_kunden numeric,
               materialaufwand numeric, vorraete numeric, einkauf numeric, materialaufwand_brutto numeric,
               verbindlichkeiten numeric, auszahlungen_lieferanten numeric, luecke text)
language plpgsql stable security definer set search_path = delta as $$
declare
  p delta.plaene; y int; n int; i int; m date; mm date; x record; s int;
  ub numeric[] := array_fill(null::numeric, array[14]); mn numeric[] := array_fill(null::numeric, array[14]);
  mb numeric[] := array_fill(null::numeric, array[14]); best numeric[] := array_fill(0::numeric, array[14]);
  lu text[] := array_fill(null::text, array[14]);
  f0 numeric; v0 numeric; l0 numeric; t_f numeric; t_v numeric; t_l numeric; ub3 numeric; mn3 numeric; mb3 numeric; q numeric;
  hin text[];
begin
  select * into p from delta.plaene where id = pid;
  if not found or delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1 then return; end if;
  y := p.jahr; anfang := coalesce(anfang, '{}'::jsonb);
  -- Werte je Monat: 1 = November, 2 = Dezember des Vorjahres, 3..14 = Januar bis Dezember des Planjahres
  for n in 1..14 loop
    m := (make_date(y - 1, 11, 1) + make_interval(months => n - 1))::date;
    select * into x from delta.plan_wc_monat(pid, m, 'umsatz');
    if x.vorhanden then ub[n] := x.brutto; if x.fehlt is not null then lu[n] := 'Umsatzsteuersatz fehlt: ' || x.fehlt; end if;
    else ub[n] := (anfang -> 'umsatz_brutto' ->> m::text)::numeric; end if;
    select * into x from delta.plan_wc_monat(pid, m, 'material');
    if x.vorhanden then mn[n] := x.netto; mb[n] := x.brutto; if x.fehlt is not null then lu[n] := concat_ws('; ', lu[n], 'Umsatzsteuersatz fehlt: ' || x.fehlt); end if;
    else mn[n] := (anfang -> 'materialaufwand' ->> m::text)::numeric; mb[n] := (anfang -> 'materialaufwand_brutto' ->> m::text)::numeric; end if;
    if n >= 3 then best[n] := coalesce((select sum(w.wert) from delta.planwerte w where w.plan_id = pid and w.monat = m and w.zeile = 'bestandsveraenderung'), 0); end if;
  end loop;
  -- Anfangsbestände 31.12. des Vorjahres: SuSa (Bestandskonten laut konten.working_capital), sonst aus der Anwendung
  m := make_date(y - 1, 12, 1);
  select round(sum(x2.betrag) filter (where k.working_capital = 'forderungen'), 2), round(sum(x2.betrag) filter (where k.working_capital = 'vorraete'), 2),
         round(-sum(x2.betrag) filter (where k.working_capital = 'verbindlichkeiten'), 2)
    into f0, v0, l0
    from delta.salden x2 join delta.konten k on k.mandant_id = x2.mandant_id and k.nr = x2.konto
   where x2.mandant_id = p.mandant_id and x2.monat = m and k.working_capital is not null;
  f0 := coalesce(f0, (anfang ->> 'forderungen')::numeric); v0 := coalesce(v0, (anfang ->> 'vorraete')::numeric); l0 := coalesce(l0, (anfang ->> 'verbindlichkeiten')::numeric);
  for i in 1..12 loop
    n := i + 2; mm := make_date(y, i, 1); monat := mm; hin := '{}';
    select max(l.tage) filter (where l.art = 'forderungen'), max(l.tage) filter (where l.art = 'vorraete'), max(l.tage) filter (where l.art = 'verbindlichkeiten')
      into t_f, t_v, t_l from delta.plan_laufzeiten l where l.plan_id = pid and l.monat = mm;
    if t_f is null then hin := hin || 'Debitorenlaufzeit fehlt'::text; end if;
    if t_v is null then hin := hin || 'Lagerdauer fehlt'::text; end if;
    if t_l is null then hin := hin || 'Kreditorenlaufzeit fehlt'::text; end if;
    for s in n - 2 .. n loop if lu[s] is not null then hin := hin || (to_char(make_date(y - 1, 11, 1) + make_interval(months => s - 1), 'MM.YYYY') || ': ' || lu[s]); end if; end loop;
    if ub[n - 2] is null or ub[n - 1] is null then if lu[n - 2] is null and lu[n - 1] is null then hin := hin || 'Umsatz der Vormonate fehlt (weder SuSa noch Hochrechnung)'::text; end if; end if;
    if mn[n - 2] is null or mn[n - 1] is null then hin := hin || 'Materialaufwand der Vormonate fehlt (weder SuSa noch Hochrechnung)'::text; end if;
    if i = 1 and (f0 is null or v0 is null or l0 is null) then hin := hin || 'Anfangsbestand 31.12. fehlt (weder SuSa noch Hochrechnung)'::text; end if;
    if i > 1 and (f0 is null or v0 is null or l0 is null) then hin := hin || 'Bestand am Ende des Vormonats fehlt'::text; end if;
    ub3 := ub[n - 2] + ub[n - 1] + ub[n]; mn3 := mn[n - 2] + mn[n - 1] + mn[n]; mb3 := mb[n - 2] + mb[n - 1] + mb[n];
    umsatz_brutto := ub[n]; materialaufwand := mn[n]; materialaufwand_brutto := mb[n];
    forderungen := round(ub3 * t_f / 91.25, 2); vorraete := round(mn3 * t_v / 91.25, 2); verbindlichkeiten := round(mb3 * t_l / 91.25, 2);
    einzahlungen_kunden := round(ub[n] + f0 - forderungen, 2);
    einkauf := round(mn[n] + vorraete - v0 - best[n], 2);
    q := case when mn3 <> 0 then mb3 / mn3 else 1 end;
    auszahlungen_lieferanten := round(mb[n] + round((einkauf - mn[n]) * q, 2) + l0 - verbindlichkeiten, 2);
    luecke := nullif(array_to_string(hin, '; '), '');
    return next;
    f0 := forderungen; v0 := vorraete; l0 := verbindlichkeiten;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_laufzeiten to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m13$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_14_mustermandanten_praesentation.sql
do $nachtrag$
begin
  if to_regclass('delta.rollen') is not null and exists (select 1 from delta.rollen where id = 'praes') then
    raise notice 'Migration 14 ist schon eingespielt';
  else
    raise notice 'Migration 14 wird eingespielt';
    execute $m14$
-- Delta · Mustermandanten für Präsentationen und Rolle „Präsentation“ (06.12.2026)
--
-- Die Mustermandanten erzeugt die Anwendung im Browser. Sie liegen nie in der Datenbank und mischen sich daher nie mit echten
-- Mandantendaten; Änderungen an ihnen bleiben im Browser und lassen sich dort zurücksetzen.
-- Wer sie sieht: Administratoren immer; andere Benutzer mit dem Recht benutzer.mustermandanten. Das Recht vergibt nur der
-- Administrator, je Benutzer. Für Benutzer mit der Rolle Präsentation setzt die Anwendung es fest.
-- Die Rolle Präsentation liest zugeordnete echte Mandanten und ändert dort nichts: keine Befunde, keine Benutzerverwaltung,
-- keine Einzelbuchungen, keine Gehälter, keine Freigaben und kein Export. Auf den Mustermandanten hat sie in der Anwendung alle Rechte.
set search_path = delta, public;

alter table delta.benutzer add column if not exists mustermandanten boolean not null default false;
comment on column delta.benutzer.mustermandanten is 'Sieht die Mustermandanten für Präsentationen (erzeugt im Browser, nie in der Datenbank). Administratoren immer.';

insert into delta.rollen (id, name, beschreibung, rechte, flags, fest)
select 'praes', 'Präsentation', 'Zeigt Delta mit den Mustermandanten; zugeordnete Mandanten nur lesen, ohne Befunde',
       (select jsonb_object_agg(f.id, case when f.id in ('benutzer', 'zugriffe', 'befunde') then 0 else 1 end) from delta.funktionen f),
       '{"buch": false, "gehalt": false, "frei": false, "export": false, "allebud": true}'::jsonb, false
on conflict (id) do nothing;  -- angepasste Rolle nicht überschreiben

-- Für die Anwendung: darf der angemeldete Benutzer die Mustermandanten sehen?
create or replace function delta.sieht_mustermandanten() returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_admin() or coalesce((select b.mustermandanten from delta.benutzer b where b.id = delta.ich() and b.status = 'aktiv'), false);
$$;

do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant execute on function delta.sieht_mustermandanten() to %I', r);
    end if;
  end loop;
end $$;
$m14$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_15_teilplan_personal.sql
do $nachtrag$
begin
  if to_regclass('delta.plan_personal') is not null then
    raise notice 'Migration 15 ist schon eingespielt';
  else
    raise notice 'Migration 15 wird eingespielt';
    execute $m15$
-- Delta · Teilplan Personal (06.12.2026, Variante a wie Investitionen, Finanzierung und Working Capital)
--
-- Geplant wird je Stelle: Köpfe je Monat (Vollzeit, eine Nachkommastelle) × Ø-Gehalt je Kopf, ab dem Tarifmonat erhöht,
-- dazu Weihnachts- und Urlaubsgeld in % des laufenden Brutto. Der Teilplan führt im Ergebnisplan die Konten für Löhne
-- und Gehälter (Brutto je Konto und KOST1) und die Arbeitgeber-Nebenkosten (Brutto je KOST1 × Satz des Mandanten,
-- verteilt auf Sozialversicherung und Berufsgenossenschaft im Verhältnis laut SuSa). Diese Planwerte sind gesperrt
-- (herkunft = 'teilplan'); Abweichungen nur über eine Anpassung mit Grund.
-- Liquidität: Nettolöhne (Brutto − Arbeitnehmeranteil − Lohnsteuer) und Sozialversicherung im Monat, Lohnsteuer im
-- Folgemonat; im Januar die des Dezembers aus der Grundlage des Vorjahres, sonst aus der SuSa bzw. den Planwerten des
-- Vorjahres. Fehlt etwas, nennt die Funktion die Lücke und rechnet den Wert nicht.
-- Sätze je Mandant mit Verlauf (nur fortschreibbar); ein Plan hält die Sätze, mit denen er rechnet. Neue Sätze wirken
-- auf alle Pläne im Entwurf, freigegebene Pläne behalten ihren Stand. Alle Werte centgenau wie in der Anwendung (persWerte).
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Konten, die der Teilplan führt (je Mandant ein Konto je Aufgabe)
-- ---------------------------------------------------------------------
alter table delta.konten drop constraint if exists konten_plan_aus_check;
alter table delta.konten add constraint konten_plan_aus_check
  check (plan_aus in ('abschreibung','abschreibung_immateriell','zinsen','loehne','gehaelter','sozialversicherung','berufsgenossenschaft'));

-- ---------------------------------------------------------------------
-- 2. Sätze je Mandant mit Verlauf
-- ---------------------------------------------------------------------
create table delta.personal_saetze (
  id          bigint generated always as identity primary key,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  art         text not null check (art in ('nebenkosten','sv_arbeitnehmer','lohnsteuer')),
  satz        numeric(5,2) not null check (satz >= 0 and satz < 100),
  grund       text,
  erfasst_von uuid not null default delta.ich(),
  erfasst_am  timestamptz not null default now()
);
create index on delta.personal_saetze (mandant_id, art, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.personal_saetze for each row execute function delta.nur_fortschreiben();
alter table delta.personal_saetze enable row level security;
create policy lesen on delta.personal_saetze for select
  using (delta.recht_eine(mandant_id, delta.f_controlling() || array['daten','planung','personal']) >= 1);
create policy festlegen on delta.personal_saetze for insert
  with check (delta.recht(mandant_id, 'daten') = 2 and erfasst_von = delta.ich());

-- Gültiger Satz: jüngste Festlegung, sonst null (fehlt; es gibt keinen Musterwert)
create or replace function delta.personal_satz(m uuid, a text) returns numeric
language sql stable security definer set search_path = delta as $$
  select s.satz from delta.personal_saetze s where s.mandant_id = m and s.art = a order by s.erfasst_am desc, s.id desc limit 1;
$$;

-- Anteil der Berufsgenossenschaft an den Nebenkosten laut SuSa der letzten zwölf Monate mit Werten (0, wenn keine)
create or replace function delta.personal_bg_anteil(m uuid) returns numeric
language sql stable security definer set search_path = delta as $$
  with w as (select x.monat, k.plan_aus, x.betrag from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
             where x.mandant_id = m and k.plan_aus in ('sozialversicherung','berufsgenossenschaft')),
       bis as (select max(monat) as b from w)
  select coalesce(round(sum(w.betrag) filter (where w.plan_aus = 'berufsgenossenschaft') / nullif(sum(w.betrag), 0), 6), 0)
  from w, bis where w.monat > (bis.b - interval '12 months');
$$;

-- ---------------------------------------------------------------------
-- 3. Teilplan je Plan: Tarif und Sätze, Stellen, Köpfe je Monat
-- ---------------------------------------------------------------------
create table delta.plan_personal (
  plan_id         uuid primary key references delta.plaene(id) on delete cascade,
  mandant_id      uuid not null references delta.mandanten(id) on delete cascade,
  tarif_prozent   numeric(5,1) not null default 0 check (tarif_prozent between -50 and 50),
  tarif_ab        int not null default 4 check (tarif_ab between 1 and 12),        -- Monat 1–12
  nebenkosten     numeric(5,2),
  sv_arbeitnehmer numeric(5,2),
  lohnsteuer      numeric(5,2),
  bg_anteil       numeric(7,6) not null default 0,
  saetze_am       timestamptz not null default now()
);
create table delta.plan_stellen (
  id                     uuid primary key default gen_random_uuid(),
  plan_id                uuid not null references delta.plan_personal(plan_id) on delete cascade,
  mandant_id             uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung            text not null check (bezeichnung <> ''),
  konto                  text not null,
  kost1                  text not null default '',
  gehalt                 numeric(12,2) not null check (gehalt >= 0),          -- Ø-Gehalt je Kopf und Monat, brutto, vor Tariferhöhung
  weihnachtsgeld_prozent numeric(5,1) not null default 0 check (weihnachtsgeld_prozent between 0 and 200),
  weihnachtsgeld_monat   int not null default 11 check (weihnachtsgeld_monat between 1 and 12),
  urlaubsgeld_prozent    numeric(5,1) not null default 0 check (urlaubsgeld_prozent between 0 and 200),
  urlaubsgeld_monat      int not null default 6 check (urlaubsgeld_monat between 1 and 12)
);
create index on delta.plan_stellen (plan_id);
create table delta.plan_stellen_koepfe (
  stelle_id  uuid not null references delta.plan_stellen(id) on delete cascade,
  mandant_id uuid not null references delta.mandanten(id) on delete cascade,
  monat      date not null,
  koepfe     numeric(6,1) not null check (koepfe >= 0 and koepfe < 10000),
  primary key (stelle_id, monat)
);

-- Teilplan einrichten: Sätze des Mandanten übernehmen; ohne Nebenkostensatz oder Konto für die Sozialversicherung kein Teilplan.
-- Bisherige Eingaben auf den geführten Konten entfallen (der Verlauf hält sie fest); danach rechnet der Teilplan.
create or replace function delta.plan_personal_einrichten() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.nebenkosten := coalesce(new.nebenkosten, delta.personal_satz(new.mandant_id, 'nebenkosten'));
  new.sv_arbeitnehmer := coalesce(new.sv_arbeitnehmer, delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'));
  new.lohnsteuer := coalesce(new.lohnsteuer, delta.personal_satz(new.mandant_id, 'lohnsteuer'));
  new.bg_anteil := delta.personal_bg_anteil(new.mandant_id);
  if new.nebenkosten is null then raise exception 'Der Satz der Arbeitgeber-Nebenkosten ist für diesen Mandanten nicht festgelegt. Ohne ihn gibt es keinen Teilplan Personal.'; end if;
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and plan_aus = 'sozialversicherung') then
    raise exception 'Konto für die Sozialversicherung fehlt (Kontozuordnung: plan_aus = sozialversicherung).';
  end if;
  if tg_op = 'INSERT' then
    delete from delta.planwerte w using delta.konten k
     where w.plan_id = new.plan_id and w.herkunft = 'eingabe' and k.mandant_id = w.mandant_id and k.nr = w.konto
       and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft');
  end if;
  return new;
end $$;
create trigger einrichten before insert on delta.plan_personal for each row execute function delta.plan_personal_einrichten();

create or replace function delta.plan_stelle_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and nr = new.konto and plan_aus in ('loehne','gehaelter')) then
    raise exception 'Konto % ist kein Lohn- oder Gehaltskonto des Teilplans Personal (Kontozuordnung: plan_aus = loehne bzw. gehaelter).', new.konto;
  end if;
  new.kost1 := coalesce(new.kost1, '');
  return new;
end $$;
create trigger konto_pruefen before insert or update on delta.plan_stellen for each row execute function delta.plan_stelle_pruefen();

-- Prüfung und Verlauf wie die übrigen Teilpläne (Monat im Planjahr, nach Freigabe nur mit Grund, Verlauf in teilplan_verlauf)
create or replace function delta.teilplan_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  r record; pid uuid; p delta.plaene; schl text;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then
    select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; schl := r.anlage_id || ':' || r.monat;
  elsif tg_table_name = 'plan_teilwerte' then
    pid := r.plan_id; schl := r.art || ':' || r.konto || ':' || r.monat;
  elsif tg_table_name = 'plan_laufzeiten' then
    pid := r.plan_id; schl := r.art || ':' || r.monat;
  elsif tg_table_name = 'plan_personal' then
    pid := r.plan_id; schl := 'personal';
  elsif tg_table_name = 'plan_stellen_koepfe' then
    select plan_id into pid from delta.plan_stellen where id = r.stelle_id; schl := r.stelle_id || ':' || r.monat;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten','plan_stellen_koepfe') then
      if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
        raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
      end if;
    elsif tg_table_name = 'plan_darlehen' then
      if (new.auszahlung is not null and new.auszahlung <> date_trunc('month', new.auszahlung)::date) or (new.tilgung_ab is not null and new.tilgung_ab <> date_trunc('month', new.tilgung_ab)::date) then
        raise exception 'Auszahlung und Tilgungsbeginn bitte als ersten Tag des Monats angeben';
      end if;
    end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.teilplan_verlauf (plan_id, mandant_id, tabelle, schluessel, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, tg_table_name, schl, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function delta.teilplan_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record; pid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then select plan_id into pid from delta.plan_anlagen where id = r.anlage_id;
  elsif tg_table_name = 'plan_stellen_koepfe' then select plan_id into pid from delta.plan_stellen where id = r.stelle_id;
  else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_personal','plan_stellen','plan_stellen_koepfe'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
  end loop;
end $$;

-- Rechte: lesen wie die übrigen Teilpläne; Gehälter einzelner Personen (Stellen mit weniger als drei Köpfen) nur mit Sonderrecht „gehalt“
create or replace function delta.stelle_mehrere(sid uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select coalesce((select max(koepfe) from delta.plan_stellen_koepfe where stelle_id = sid), 0) >= 3;
$$;
create or replace function delta.stelle_aenderbar(sid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_stellen s where s.id = sid and s.mandant_id = m and delta.teilplan_aenderbar(s.plan_id, m));
$$;
create policy lesen on delta.plan_personal for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_personal for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_stellen for select using (delta.teilplan_lesbar(mandant_id) and (delta.sonderrecht(mandant_id, 'gehalt') or delta.stelle_mehrere(id)));
create policy pflegen on delta.plan_stellen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_stellen_koepfe for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_stellen_koepfe for all using (delta.stelle_aenderbar(stelle_id, mandant_id)) with check (delta.stelle_aenderbar(stelle_id, mandant_id));

-- ---------------------------------------------------------------------
-- 4. Berechnung
-- ---------------------------------------------------------------------
-- Planwerte des Teilplans je Monat, Konto und KOST1: Brutto (Löhne, Gehälter), Sozialversicherung, Berufsgenossenschaft.
-- Lesbar mit Leserecht auf die Planung; beim Nachrechnen (Trigger) ohne Prüfung des Benutzers.
create or replace function delta.plan_personal_monate(pid uuid)
returns table (monat date, konto text, kost1 text, art text, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pl.mandant_id, pp.tarif_prozent, pp.tarif_ab, coalesce(pp.nebenkosten, 0) as nebenkosten, pp.bg_anteil
             from delta.plaene pl join delta.plan_personal pp on pp.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1)),
  mo as (select g as m, make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  w as (select s.konto, s.kost1, mo.monat,
               round(round(s.gehalt * case when p.tarif_prozent <> 0 and mo.m >= p.tarif_ab then 1 + p.tarif_prozent / 100 else 1 end, 2) * coalesce(k.koepfe, 0), 2) as lauf,
               case when s.weihnachtsgeld_monat = mo.m then s.weihnachtsgeld_prozent else 0 end + case when s.urlaubsgeld_monat = mo.m then s.urlaubsgeld_prozent else 0 end as sp
        from p join delta.plan_stellen s on s.plan_id = p.id cross join mo
        left join delta.plan_stellen_koepfe k on k.stelle_id = s.id and k.monat = mo.monat),
  b as (select konto, kost1, monat, lauf + round(lauf * sp / 100, 2) as brutto from w),
  nk as (select b.kost1, b.monat, round(sum(b.brutto) * p.nebenkosten / 100, 2) as nk, p.bg_anteil from b, p group by b.kost1, b.monat, p.nebenkosten, p.bg_anteil),
  nk2 as (select kost1, monat, nk, round(nk * bg_anteil, 2) as bg from nk),
  kt as (select (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'sozialversicherung') as sv,
                (select nr from delta.konten k, p where k.mandant_id = p.mandant_id and k.plan_aus = 'berufsgenossenschaft') as bg)
  select monat, konto, kost1, 'brutto', sum(brutto) from b group by monat, konto, kost1
  union all select nk2.monat, kt.sv, nk2.kost1, 'sozialversicherung', nk2.nk - case when kt.bg is null then 0 else nk2.bg end from nk2, kt
  union all select nk2.monat, kt.bg, nk2.kost1, 'berufsgenossenschaft', nk2.bg from nk2, kt where kt.bg is not null;
$$;

-- Zahlungen je Monat für die Liquiditätsplanung; Lücken benannt, nicht geschätzt
create or replace function delta.plan_personal_liquiditaet(pid uuid)
returns table (monat date, brutto numeric, sv_arbeitnehmer numeric, lohnsteuer numeric, nettoloehne numeric, nebenkosten numeric,
               lohnsteuer_vormonat numeric, sozialabgaben numeric, luecke text)
language plpgsql stable security definer set search_path = delta as $$
declare p delta.plaene; pp delta.plan_personal; i int; m date; vor uuid; lv numeric; hin text[];
begin
  select * into p from delta.plaene where id = pid;
  select * into pp from delta.plan_personal where plan_id = pid;
  if p.id is null or pp.plan_id is null or (pg_trigger_depth() = 0 and delta.recht_eine(p.mandant_id, array['planung','liquiditaet','cockpit','prognose']) < 1) then return; end if;
  for i in 1..12 loop
    m := make_date(p.jahr, i, 1); monat := m; hin := '{}';
    select coalesce(sum(x.betrag) filter (where x.art = 'brutto'), 0), coalesce(sum(x.betrag) filter (where x.art <> 'brutto'), 0)
      into brutto, nebenkosten from delta.plan_personal_monate(pid) x where x.monat = m;
    if pp.sv_arbeitnehmer is null or pp.lohnsteuer is null then
      hin := hin || 'Abzüge vom Brutto (Sozialversicherung Arbeitnehmer, Lohnsteuer) nicht festgelegt'::text;
      sv_arbeitnehmer := null; lohnsteuer := null; nettoloehne := null; lohnsteuer_vormonat := null; sozialabgaben := null;
    else
      sv_arbeitnehmer := round(brutto * pp.sv_arbeitnehmer / 100, 2); lohnsteuer := round(brutto * pp.lohnsteuer / 100, 2);
      nettoloehne := brutto - sv_arbeitnehmer - lohnsteuer;
      if i = 1 then
        -- Dezember des Vorjahres: Grundlage mit Teilplan Personal, sonst SuSa, sonst Planwerte der Grundlage des Vorjahres
        select pl.id into vor from delta.plaene pl join delta.plan_personal x on x.plan_id = pl.id
         where pl.mandant_id = p.mandant_id and pl.jahr = p.jahr - 1 and pl.grundlage limit 1;
        if vor is not null then
          select l.lohnsteuer into lv from delta.plan_personal_liquiditaet(vor) l where l.monat = make_date(p.jahr - 1, 12, 1);
        else
          select round(sum(x.betrag) * pp.lohnsteuer / 100, 2) into lv from delta.salden x join delta.konten k on k.mandant_id = x.mandant_id and k.nr = x.konto
           where x.mandant_id = p.mandant_id and x.monat = make_date(p.jahr - 1, 12, 1) and k.plan_aus in ('loehne','gehaelter');
          if lv is null then
            select round(sum(w.wert) * pp.lohnsteuer / 100, 2) into lv from delta.planwerte w join delta.plaene pl on pl.id = w.plan_id
              join delta.konten k on k.mandant_id = w.mandant_id and k.nr = w.konto
             where pl.mandant_id = p.mandant_id and pl.jahr = p.jahr - 1 and pl.grundlage and w.monat = make_date(p.jahr - 1, 12, 1) and k.plan_aus in ('loehne','gehaelter');
          end if;
        end if;
        if lv is null then hin := hin || 'Lohnsteuer Dezember des Vorjahres fehlt (weder Teilplan noch SuSa noch Plan)'::text; end if;
        lohnsteuer_vormonat := lv;
      end if;
      sozialabgaben := case when lohnsteuer_vormonat is null then null else sv_arbeitnehmer + nebenkosten + lohnsteuer_vormonat end;
    end if;
    luecke := nullif(array_to_string(hin, '; '), '');
    return next;
    lohnsteuer_vormonat := lohnsteuer;
  end loop;
end $$;

-- Berechnete Planwerte neu schreiben: Investitionsbudgets, Abschreibung, Zinsen und (mit Teilplan Personal) Personalkosten
create or replace function delta.teilplan_uebernehmen(pid uuid) returns void
language plpgsql security definer set search_path = delta as $$
declare p delta.plaene; kz text;
begin
  select * into p from delta.plaene where id = pid; if not found then return; end if;
  perform set_config('delta.teilplan', 'an', true);
  delete from delta.planwerte where plan_id = pid and herkunft = 'teilplan';
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
  select pid, p.mandant_id, 'investition', a.konto, a.kost1, a.kost2, z.monat, sum(z.betrag), 'teilplan'
  from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid
  group by a.konto, a.kost1, a.kost2, z.monat;
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
  select pid, p.mandant_id, coalesce(k.bwa_position, 'abschreibungen'), x.konto, x.monat, x.betrag, 'teilplan'
  from delta.plan_abschreibung(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto;
  select nr into kz from delta.konten where mandant_id = p.mandant_id and plan_aus = 'zinsen';
  if kz is not null then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce((select bwa_position from delta.konten where mandant_id = p.mandant_id and nr = kz), 'zinsen'), kz, monat, sum(betrag), 'teilplan'
    from (select monat, zinsen as betrag from delta.plan_darlehen_monate(pid)
          union all select monat, betrag from delta.plan_teilwerte where plan_id = pid and art = 'zinsen_sonst') x
    group by monat;
  end if;
  if exists (select 1 from delta.plan_personal where plan_id = pid) then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce(k.bwa_position, 'personal'), x.konto, x.kost1, '', x.monat, sum(x.betrag), 'teilplan'
    from delta.plan_personal_monate(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto
    where x.konto is not null
    group by k.bwa_position, x.konto, x.kost1, x.monat;
  end if;
  perform set_config('delta.teilplan', '', true);
end $$;

-- Planwerte: Konten mit Teilplan gesperrt; die Personalkonten nur in Plänen mit Teilplan Personal
create or replace function delta.planwert_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  p delta.plaene;
  r record;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from delta.plaene where id = r.plan_id;
  if not found then if tg_op = 'DELETE' then return old; end if; return new; end if;   -- Plan wird gerade gelöscht (Kaskade)
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Planwert gehört zu einem anderen Mandanten als sein Plan'; end if;
    if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
      raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
    end if;
  end if;
  -- aus dem Teilplan berechnet: nur über teilplan_uebernehmen, ohne eigenen Verlauf (der steht im Teilplan)
  if r.herkunft = 'teilplan' or (tg_op = 'UPDATE' and old.herkunft = 'teilplan') then
    if coalesce(current_setting('delta.teilplan', true), '') <> 'an' then
      raise exception 'Dieser Planwert wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.';
    end if;
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if r.herkunft = 'eingabe' and (r.zeile = 'investition'
     or exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('abschreibung','abschreibung_immateriell','zinsen'))
     or (exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft'))
         and exists (select 1 from delta.plan_personal x where x.plan_id = r.plan_id))) then
    raise exception 'Konto % wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.', r.konto;
  end if;
  if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  if r.herkunft = 'anpassung' and delta.ich() is not null and grund is null then
    raise exception 'Eine Anpassung des Teilplans braucht einen Grund.';
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von, herkunft)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich(), r.herkunft);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- Neue Sätze wirken auf alle Pläne im Entwurf (freigegebene behalten ihren Stand); Verlauf und Nachrechnen über die Trigger
create or replace function delta.personal_saetze_weitergeben() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  update delta.plan_personal x set
    nebenkosten = coalesce(delta.personal_satz(new.mandant_id, 'nebenkosten'), x.nebenkosten),
    sv_arbeitnehmer = delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'),
    lohnsteuer = delta.personal_satz(new.mandant_id, 'lohnsteuer'),
    bg_anteil = delta.personal_bg_anteil(new.mandant_id), saetze_am = now()
  from delta.plaene p where p.id = x.plan_id and p.status = 'entwurf' and x.mandant_id = new.mandant_id;
  return null;
end $$;
create trigger weitergeben after insert on delta.personal_saetze for each row execute function delta.personal_saetze_weitergeben();

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_personal, delta.plan_stellen, delta.plan_stellen_koepfe to %I', r);
      execute format('grant select, insert on delta.personal_saetze to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m15$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261206_16_teilplan_leistung_mengen.sql
do $nachtrag$
begin
  if to_regclass('delta.plan_leistung') is not null then
    raise notice 'Migration 16 ist schon eingespielt';
  else
    raise notice 'Migration 16 wird eingespielt';
    execute $m16$
-- Delta · Teilplan Leistung und Mengen, Betriebsdaten im Plan, Formeln der Branchenkennzahlen je Mandant (06.12.2026, Variante a)
--
-- Leistungen: Menge je Monat × Preis je Einheit = Umsatz, aufgeteilt auf Erlöskonten (Anteile je Leistung, zusammen 100 %,
-- centgenau mit Rest auf das letzte Konto). Material je Leistung und Konto: Betrag je Einheit (× Materialpreisänderung) oder
-- % vom Umsatz. Verkaufs- und Materialpreisänderung in % ab einem Monat gelten für den ganzen Plan.
-- Der Teilplan führt je Erlös- und Materialkonto die Summe: Planwert „ohne KOST“ (herkunft = 'teilplan') = Summe laut Teilplan
-- − Eingaben mit KOST1/KOST2 (Budgets). KOST-Eingaben bleiben änderbar, „ohne KOST“ folgt. Abweichungen nur über eine Anpassung
-- mit Grund. Liquidität und Bilanz folgen über das Working Capital.
-- Betriebsdaten im Plan: Planwerte der Datenreihen je Objekt (Dimensionswert) und Monat, dazu die Faktoren abgeleiteter Reihen
-- als Nachweis. Die Definitionen der Datenreihen (Quelle, Anteile) sind Daten der Branchenpakete in der Anwendung; die Anwendung
-- schreibt die Planwerte. Eine Leistung kann ihre Menge aus einer Datenreihe nehmen. Die Planwerte der Grundlage sind das Soll
-- der Branchenkennzahlen.
-- Formeln je Mandant: Formeln des Pakets anpassen oder eigene Kennzahlen anlegen, nur fortschreibbar mit Grund. Nur Zeichen des
-- Formel-Parsers (Namen, Zahlen, + − * / ( ) ;), höchstens 400 Zeichen; ändern dürfen Administrator und Berater.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Teilplan je Plan: Preisänderungen
-- ---------------------------------------------------------------------
create table delta.plan_leistung (
  plan_id     uuid primary key references delta.plaene(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  vk_prozent  numeric(5,1) not null default 0 check (vk_prozent between -50 and 100),
  vk_ab       int not null default 1 check (vk_ab between 1 and 12),          -- Monat 1–12
  mat_prozent numeric(5,1) not null default 0 check (mat_prozent between -50 and 100),
  mat_ab      int not null default 1 check (mat_ab between 1 and 12)
);
create table delta.plan_leistungen (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  bezeichnung text not null check (bezeichnung <> ''),
  einheit     text not null default 'Stk',
  preis       numeric(14,4) not null check (preis >= 0),                     -- je Einheit, netto, vor Preisänderung
  reihe       text,                                                           -- Menge aus dieser Datenreihe im Plan, sonst Eingabe je Monat
  objekt      text not null default '',                                       -- Dimensionswert der Datenreihe; '' = Summe
  pos         int not null default 0
);
create index on delta.plan_leistungen (plan_id);
create table delta.plan_leistung_mengen (
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  monat       date not null,
  menge       numeric(16,4) not null check (menge >= 0),
  primary key (leistung_id, monat)
);
create table delta.plan_leistung_erloese (
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  anteil      numeric(7,4) not null check (anteil > 0 and anteil <= 100),
  pos         int not null default 0,                                         -- Reihenfolge; der Rundungsrest geht auf die letzte
  primary key (leistung_id, konto)
);
create table delta.plan_leistung_material (
  id          uuid primary key default gen_random_uuid(),
  leistung_id uuid not null references delta.plan_leistungen(id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  konto       text not null,
  art         text not null check (art in ('einheit','quote')),              -- Betrag je Einheit oder % vom Umsatz
  wert        numeric(14,4) not null check (wert >= 0 and (art = 'einheit' or wert <= 1000))
);
create index on delta.plan_leistung_material (leistung_id);
-- Betriebsdaten im Plan
create table delta.plan_reihen (
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  reihe       text not null check (reihe ~ '^[a-z][a-z0-9_]*$'),
  objekt      text not null default '',
  monat       date not null,
  wert        numeric(16,4) not null,
  primary key (plan_id, reihe, objekt, monat)
);
create table delta.plan_reihen_faktor (
  plan_id     uuid not null references delta.plan_leistung(plan_id) on delete cascade,
  mandant_id  uuid not null references delta.mandanten(id) on delete cascade,
  reihe       text not null check (reihe ~ '^[a-z][a-z0-9_]*$'),
  objekt      text not null default '',
  faktor      numeric(12,6) not null,
  primary key (plan_id, reihe, objekt)
);

-- Konten prüfen: Erlöse nur auf Umsatzkonten, Material nur auf Materialkonten des Mandanten
create or replace function delta.leistung_konto_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare soll text := case when tg_table_name = 'plan_leistung_erloese' then 'umsatz' else 'material' end;
begin
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and nr = new.konto and bwa_position = soll) then
    raise exception 'Konto % ist kein %konto des Mandanten (Kontozuordnung: bwa_position = %).', new.konto, case when soll = 'umsatz' then 'Erlös' else 'Material' end, soll;
  end if;
  return new;
end $$;
create trigger konto_pruefen before insert or update on delta.plan_leistung_erloese for each row execute function delta.leistung_konto_pruefen();
create trigger konto_pruefen before insert or update on delta.plan_leistung_material for each row execute function delta.leistung_konto_pruefen();
-- Anteile der Erlöskonten je Leistung: zusammen 100 % (geprüft am Ende der Transaktion)
create or replace function delta.leistung_anteile_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare lid uuid; s numeric;
begin
  if tg_table_name = 'plan_leistungen' then lid := coalesce(new.id, old.id); else lid := coalesce(new.leistung_id, old.leistung_id); end if;
  if not exists (select 1 from delta.plan_leistungen where id = lid) then return null; end if;
  select coalesce(sum(anteil), 0) into s from delta.plan_leistung_erloese where leistung_id = lid;
  if s <> 100 then raise exception 'Die Anteile der Erlöskonten einer Leistung müssen zusammen 100 %% ergeben (jetzt % %%).', s; end if;
  return null;
end $$;
create constraint trigger anteile_pruefen after insert or update or delete on delta.plan_leistung_erloese deferrable initially deferred for each row execute function delta.leistung_anteile_pruefen();
create constraint trigger anteile_pruefen after insert on delta.plan_leistungen deferrable initially deferred for each row execute function delta.leistung_anteile_pruefen();

-- ---------------------------------------------------------------------
-- 2. Prüfung, Verlauf und Nachrechnen wie die übrigen Teilpläne
-- ---------------------------------------------------------------------
create or replace function delta.teilplan_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  r record; pid uuid; p delta.plaene; schl text;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then
    select plan_id into pid from delta.plan_anlagen where id = r.anlage_id; schl := r.anlage_id || ':' || r.monat;
  elsif tg_table_name = 'plan_teilwerte' then
    pid := r.plan_id; schl := r.art || ':' || r.konto || ':' || r.monat;
  elsif tg_table_name = 'plan_laufzeiten' then
    pid := r.plan_id; schl := r.art || ':' || r.monat;
  elsif tg_table_name = 'plan_personal' then
    pid := r.plan_id; schl := 'personal';
  elsif tg_table_name = 'plan_stellen_koepfe' then
    select plan_id into pid from delta.plan_stellen where id = r.stelle_id; schl := r.stelle_id || ':' || r.monat;
  elsif tg_table_name = 'plan_leistung' then
    pid := r.plan_id; schl := 'leistung';
  elsif tg_table_name = 'plan_leistung_mengen' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':' || r.monat;
  elsif tg_table_name = 'plan_leistung_erloese' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':erloes:' || r.konto;
  elsif tg_table_name = 'plan_leistung_material' then
    select plan_id into pid from delta.plan_leistungen where id = r.leistung_id; schl := r.leistung_id || ':material:' || r.id;
  elsif tg_table_name = 'plan_reihen' then
    pid := r.plan_id; schl := r.reihe || ':' || r.objekt || ':' || r.monat;
  elsif tg_table_name = 'plan_reihen_faktor' then
    pid := r.plan_id; schl := r.reihe || ':' || r.objekt;
  else
    pid := r.plan_id; schl := r.id::text;
  end if;
  select * into p from delta.plaene where id = pid;
  if not found then if tg_op = 'DELETE' then return old; end if; raise exception 'Plan zum Teilplan nicht gefunden'; end if;
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Teilplan gehört zu einem anderen Mandanten als sein Plan'; end if;
    if tg_table_name in ('plan_anlagen_zugaenge','plan_teilwerte','plan_laufzeiten','plan_stellen_koepfe','plan_leistung_mengen','plan_reihen') then
      if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
        raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
      end if;
    elsif tg_table_name = 'plan_darlehen' then
      if (new.auszahlung is not null and new.auszahlung <> date_trunc('month', new.auszahlung)::date) or (new.tilgung_ab is not null and new.tilgung_ab <> date_trunc('month', new.tilgung_ab)::date) then
        raise exception 'Auszahlung und Tilgungsbeginn bitte als ersten Tag des Monats angeben';
      end if;
    end if;
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.teilplan_verlauf (plan_id, mandant_id, tabelle, schluessel, alt, neu, nach_freigabe, grund, geaendert_von)
  values (p.id, p.mandant_id, tg_table_name, schl, case when tg_op = 'INSERT' then null else to_jsonb(old) end, case when tg_op = 'DELETE' then null else to_jsonb(new) end,
          p.status = 'freigegeben', grund, delta.ich());
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create or replace function delta.teilplan_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record; pid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if tg_table_name = 'plan_anlagen_zugaenge' then select plan_id into pid from delta.plan_anlagen where id = r.anlage_id;
  elsif tg_table_name = 'plan_stellen_koepfe' then select plan_id into pid from delta.plan_stellen where id = r.stelle_id;
  elsif tg_table_name in ('plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material') then select plan_id into pid from delta.plan_leistungen where id = r.leistung_id;
  else pid := r.plan_id; end if;
  if pid is not null then perform delta.teilplan_uebernehmen(pid); end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['plan_leistung','plan_leistungen','plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material','plan_reihen','plan_reihen_faktor'] loop
    execute format('create trigger pruefen before insert or update or delete on delta.%I for each row execute function delta.teilplan_pruefen()', t);
    execute format('create trigger nachrechnen after insert or update or delete on delta.%I for each row execute function delta.teilplan_nachrechnen()', t);
    execute format('alter table delta.%I enable row level security', t);
  end loop;
end $$;

-- Rechte: lesen und pflegen wie die übrigen Teilpläne; die Betriebsdaten der Grundlage (Soll der Branchenkennzahlen)
-- lesen auch Rollen mit Recht „Betriebskennzahlen“ oder „Kennzahlen“
create or replace function delta.leistung_aenderbar(lid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_leistungen l where l.id = lid and l.mandant_id = m and delta.teilplan_aenderbar(l.plan_id, m));
$$;
create or replace function delta.soll_lesbar(pid uuid, m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.teilplan_lesbar(m) or (delta.recht_eine(m, array['betrieb','kennzahlen']) >= 1
    and exists (select 1 from delta.plaene p where p.id = pid and p.mandant_id = m and p.grundlage));
$$;
create policy lesen on delta.plan_leistung for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_leistung for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
create policy lesen on delta.plan_leistungen for select using (delta.teilplan_lesbar(mandant_id));
create policy pflegen on delta.plan_leistungen for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id));
do $$ declare t text; begin
  foreach t in array array['plan_leistung_mengen','plan_leistung_erloese','plan_leistung_material'] loop
    execute format('create policy lesen on delta.%I for select using (delta.teilplan_lesbar(mandant_id))', t);
    execute format('create policy pflegen on delta.%I for all using (delta.leistung_aenderbar(leistung_id, mandant_id)) with check (delta.leistung_aenderbar(leistung_id, mandant_id))', t);
  end loop;
  foreach t in array array['plan_reihen','plan_reihen_faktor'] loop
    execute format('create policy lesen on delta.%I for select using (delta.soll_lesbar(plan_id, mandant_id))', t);
    execute format('create policy pflegen on delta.%I for all using (delta.teilplan_aenderbar(plan_id, mandant_id)) with check (delta.teilplan_aenderbar(plan_id, mandant_id))', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Berechnung
-- ---------------------------------------------------------------------
-- Umsatz je Erlöskonto und Material je Materialkonto, je Leistung und Monat, centgenau wie in der Anwendung (leistWerte).
-- Lesbar mit Leserecht auf die Planung; beim Nachrechnen (Trigger) ohne Prüfung des Benutzers.
create or replace function delta.plan_leistung_monate(pid uuid)
returns table (monat date, leistung_id uuid, konto text, art text, betrag numeric)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pl.mandant_id, x.vk_prozent, x.vk_ab, x.mat_prozent, x.mat_ab
             from delta.plaene pl join delta.plan_leistung x on x.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','liquiditaet','cockpit','prognose','bwa']) >= 1)),
  mo as (select g as m, make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  l as (select l.id, mo.m, mo.monat,
               case when l.reihe is null then coalesce((select q.menge from delta.plan_leistung_mengen q where q.leistung_id = l.id and q.monat = mo.monat), 0)
                    else coalesce((select sum(r.wert) from delta.plan_reihen r where r.plan_id = l.plan_id and r.reihe = l.reihe and (l.objekt = '' or r.objekt = l.objekt) and r.monat = mo.monat), 0) end as menge,
               round(l.preis * case when p.vk_prozent <> 0 and mo.m >= p.vk_ab then 1 + p.vk_prozent / 100 else 1 end, 4) as preis,
               case when p.mat_prozent <> 0 and mo.m >= p.mat_ab then 1 + p.mat_prozent / 100 else 1 end as mat_f
        from p join delta.plan_leistungen l on l.plan_id = p.id cross join mo),
  u as (select id, monat, menge, mat_f, round(menge * preis, 2) as umsatz from l),
  e as (select u.id, u.monat, x.konto, u.umsatz, round(u.umsatz * x.anteil / sum(x.anteil) over (partition by u.id, u.monat), 2) as teil,
               row_number() over (partition by u.id, u.monat order by x.pos desc, x.konto desc) as rn
        from u join delta.plan_leistung_erloese x on x.leistung_id = u.id),
  e2 as (select id, monat, konto, case when rn = 1 then umsatz - (sum(teil) over (partition by id, monat) - teil) else teil end as betrag from e)
  select monat, id, konto, 'erloes', betrag from e2
  union all
  select u.monat, u.id, x.konto, 'material', case when x.art = 'quote' then round(u.umsatz * x.wert / 100, 2) else round(u.menge * round(x.wert * u.mat_f, 4), 2) end
  from u join delta.plan_leistung_material x on x.leistung_id = u.id;
$$;
-- Konten, die der Teilplan eines Plans führt
create or replace function delta.leistung_konto(pid uuid, kt text) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.plan_leistungen l left join delta.plan_leistung_erloese e on e.leistung_id = l.id left join delta.plan_leistung_material m on m.leistung_id = l.id
                 where l.plan_id = pid and (e.konto = kt or m.konto = kt));
$$;

-- Berechnete Planwerte neu schreiben: Investitionsbudgets, Abschreibung, Zinsen, Personalkosten und (mit Teilplan Leistung und
-- Mengen) Erlöse und Material „ohne KOST“ = Summe laut Teilplan − KOST-Eingaben
create or replace function delta.teilplan_uebernehmen(pid uuid) returns void
language plpgsql security definer set search_path = delta as $$
declare p delta.plaene; kz text;
begin
  select * into p from delta.plaene where id = pid; if not found then return; end if;
  perform set_config('delta.teilplan', 'an', true);
  delete from delta.planwerte where plan_id = pid and herkunft = 'teilplan';
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
  select pid, p.mandant_id, 'investition', a.konto, a.kost1, a.kost2, z.monat, sum(z.betrag), 'teilplan'
  from delta.plan_anlagen a join delta.plan_anlagen_zugaenge z on z.anlage_id = a.id where a.plan_id = pid
  group by a.konto, a.kost1, a.kost2, z.monat;
  insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
  select pid, p.mandant_id, coalesce(k.bwa_position, 'abschreibungen'), x.konto, x.monat, x.betrag, 'teilplan'
  from delta.plan_abschreibung(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto;
  select nr into kz from delta.konten where mandant_id = p.mandant_id and plan_aus = 'zinsen';
  if kz is not null then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce((select bwa_position from delta.konten where mandant_id = p.mandant_id and nr = kz), 'zinsen'), kz, monat, sum(betrag), 'teilplan'
    from (select monat, zinsen as betrag from delta.plan_darlehen_monate(pid)
          union all select monat, betrag from delta.plan_teilwerte where plan_id = pid and art = 'zinsen_sonst') x
    group by monat;
  end if;
  if exists (select 1 from delta.plan_personal where plan_id = pid) then
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce(k.bwa_position, 'personal'), x.konto, x.kost1, '', x.monat, sum(x.betrag), 'teilplan'
    from delta.plan_personal_monate(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto
    where x.konto is not null
    group by k.bwa_position, x.konto, x.kost1, x.monat;
  end if;
  if exists (select 1 from delta.plan_leistung where plan_id = pid) then
    -- bisherige Eingaben „ohne KOST“ auf den geführten Konten entfallen (der Verlauf hält sie fest)
    delete from delta.planwerte w where w.plan_id = pid and w.herkunft = 'eingabe' and w.kost1 = '' and w.kost2 = '' and delta.leistung_konto(pid, w.konto);
    insert into delta.planwerte (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, wert, herkunft)
    select pid, p.mandant_id, coalesce(k.bwa_position, case when x.art = 'erloes' then 'umsatz' else 'material' end), x.konto, '', '', x.monat,
           sum(x.betrag) - coalesce((select sum(w.wert) from delta.planwerte w where w.plan_id = pid and w.konto = x.konto and w.monat = x.monat
                                       and w.herkunft = 'eingabe' and (w.kost1 <> '' or w.kost2 <> '')), 0), 'teilplan'
    from delta.plan_leistung_monate(pid) x left join delta.konten k on k.mandant_id = p.mandant_id and k.nr = x.konto
    group by k.bwa_position, x.art, x.konto, x.monat;
  end if;
  perform set_config('delta.teilplan', '', true);
end $$;

-- Planwerte: Konten mit Teilplan gesperrt; Personalkonten nur in Plänen mit Teilplan Personal; auf den Konten des Teilplans
-- Leistung und Mengen nur „ohne KOST“ gesperrt, KOST-Eingaben (Budgets) bleiben änderbar und „ohne KOST“ folgt
create or replace function delta.planwert_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare
  p delta.plaene;
  r record;
  grund text := nullif(current_setting('delta.grund', true), '');
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into p from delta.plaene where id = r.plan_id;
  if not found then if tg_op = 'DELETE' then return old; end if; return new; end if;   -- Plan wird gerade gelöscht (Kaskade)
  if tg_op <> 'DELETE' then
    if new.mandant_id <> p.mandant_id then raise exception 'Planwert gehört zu einem anderen Mandanten als sein Plan'; end if;
    if new.monat <> date_trunc('month', new.monat)::date or extract(year from new.monat)::int <> p.jahr then
      raise exception 'Monat % liegt nicht im Planjahr % (ersten Tag des Monats angeben)', new.monat, p.jahr;
    end if;
  end if;
  -- aus dem Teilplan berechnet: nur über teilplan_uebernehmen, ohne eigenen Verlauf (der steht im Teilplan)
  if r.herkunft = 'teilplan' or (tg_op = 'UPDATE' and old.herkunft = 'teilplan') then
    if coalesce(current_setting('delta.teilplan', true), '') <> 'an' then
      raise exception 'Dieser Planwert wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.';
    end if;
    if tg_op = 'DELETE' then return old; end if; return new;
  end if;
  if r.herkunft = 'eingabe' and (r.zeile = 'investition'
     or exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('abschreibung','abschreibung_immateriell','zinsen'))
     or (exists (select 1 from delta.konten k where k.mandant_id = r.mandant_id and k.nr = r.konto and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft'))
         and exists (select 1 from delta.plan_personal x where x.plan_id = r.plan_id))
     or (r.kost1 = '' and r.kost2 = '' and coalesce(current_setting('delta.teilplan', true), '') <> 'an' and delta.leistung_konto(r.plan_id, r.konto))) then
    raise exception 'Konto % wird aus dem Teilplan berechnet. Abweichungen nur über eine Anpassung mit Grund.', r.konto;
  end if;
  if tg_op = 'UPDATE' and new.wert = old.wert then return new; end if;
  if r.herkunft = 'anpassung' and delta.ich() is not null and grund is null then
    raise exception 'Eine Anpassung des Teilplans braucht einen Grund.';
  end if;
  if p.status = 'freigegeben' and delta.ich() is not null and grund is null then
    raise exception 'Der Plan „%“ ist freigegeben. Eine Budgetänderung braucht einen Grund.', p.name;
  end if;
  insert into delta.planwerte_verlauf (plan_id, mandant_id, zeile, konto, kost1, kost2, monat, alt, neu, nach_freigabe, grund, geaendert_von, herkunft)
  values (p.id, p.mandant_id, r.zeile, r.konto, r.kost1, r.kost2, r.monat,
          case when tg_op = 'INSERT' then null else old.wert end, case when tg_op = 'DELETE' then null else new.wert end,
          p.status = 'freigegeben', grund, delta.ich(), r.herkunft);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

-- KOST-Eingaben auf Konten des Teilplans: „ohne KOST“ nachrechnen
create or replace function delta.leistung_kost_nachrechnen() returns trigger
language plpgsql security definer set search_path = delta as $$
declare r record;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  if r.herkunft = 'eingabe' and (r.kost1 <> '' or r.kost2 <> '') and exists (select 1 from delta.plan_leistung where plan_id = r.plan_id) and delta.leistung_konto(r.plan_id, r.konto) then
    perform delta.teilplan_uebernehmen(r.plan_id);
  end if;
  return null;
end $$;
create trigger leistung_kost after insert or update or delete on delta.planwerte for each row execute function delta.leistung_kost_nachrechnen();

-- ---------------------------------------------------------------------
-- 4. Formeln der Branchenkennzahlen je Mandant (nur fortschreibbar)
-- ---------------------------------------------------------------------
create table delta.kennzahl_formeln (
  id               bigint generated always as identity primary key,
  mandant_id       uuid not null references delta.mandanten(id) on delete cascade,
  kennzahl         text not null check (kennzahl ~ '^[a-z][a-z0-9_]*$'),
  aktion           text not null check (aktion in ('angelegt','geaendert','paket','entfernt')),   -- paket: zurück zur Formel des Pakets
  bezeichnung      text,
  formel           text,
  worte            text,
  einheit          text,
  nachkommastellen int check (nachkommastellen between 0 and 2),
  richtung         int check (richtung in (-1, 1)),
  ziel_von         numeric,
  ziel_bis         numeric,
  beschreibung     text,
  grund            text not null check (grund <> ''),
  erfasst_von      uuid not null default delta.ich(),
  erfasst_am       timestamptz not null default now(),
  check (aktion in ('paket','entfernt') or (coalesce(bezeichnung, '') <> '' and formel ~ '^[A-Za-z0-9_ .+*/();-]+$' and length(formel) <= 400
                                            and nachkommastellen is not null and richtung is not null and ziel_von <= ziel_bis))
);
create index on delta.kennzahl_formeln (mandant_id, kennzahl, erfasst_am desc, id desc);
create trigger nur_fortschreiben before update or delete on delta.kennzahl_formeln for each row execute function delta.nur_fortschreiben();
alter table delta.kennzahl_formeln enable row level security;
create policy lesen on delta.kennzahl_formeln for select
  using (delta.recht_eine(mandant_id, array['kennzahlen','betrieb','cockpit','planung']) >= 1);
create policy festlegen on delta.kennzahl_formeln for insert
  with check (delta.rolle_im_mandant(mandant_id) in ('admin','berater') and erfasst_von = delta.ich());
-- gültige Formel je Kennzahl: jüngster Eintrag; aktion paket bzw. entfernt heißt „Formel des Pakets“ bzw. „keine eigene Kennzahl“
create or replace view delta.kennzahl_formeln_gueltig with (security_invoker = true) as
  select distinct on (mandant_id, kennzahl) * from delta.kennzahl_formeln order by mandant_id, kennzahl, erfasst_am desc, id desc;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update, delete on delta.plan_leistung, delta.plan_leistungen, delta.plan_leistung_mengen, delta.plan_leistung_erloese, delta.plan_leistung_material, delta.plan_reihen, delta.plan_reihen_faktor to %I', r);
      execute format('grant select, insert on delta.kennzahl_formeln to %I', r);
      execute format('grant select on delta.kennzahl_formeln_gueltig to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m16$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261207_17_personal_kennzahlen_zeiterfassung.sql
do $nachtrag$
begin
  if to_regclass('delta.zeiterfassung') is not null then
    raise notice 'Migration 17 ist schon eingespielt';
  else
    raise notice 'Migration 17 wird eingespielt';
    execute $m17$
-- Delta · Personal: Beschäftigungsarten, Vollzeitäquivalente, Zeiterfassung (07.12.2026)
--
-- Stellen tragen eine Beschäftigungsart (Vollzeit, Teilzeit, Minijob, Auszubildende, Aushilfen und Werkstudenten) und
-- Wochenstunden je Kopf (Pflicht bei Teilzeit, Minijob und Aushilfen). Vollzeitäquivalente (VZÄ, FTE) je Stelle und Monat =
-- Köpfe × Wochenstunden / Vollzeit-Wochenstunden des Mandanten, auf 0,01 gerundet; Vollzeit und Auszubildende ohne eigene
-- Wochenstunden zählen voll. Das Ø-Gehalt bleibt je Kopf; Minijobs rechnen mit dem Nebenkostensatz wie andere Stellen.
-- Die Vollzeit-Wochenstunden und die Sollquoten der Zeiterfassung (Krankenquote, Überstundenquote) legt der Mandant in den
-- Stammdaten fest, nur fortschreibbar mit Verlauf (delta.personal_saetze). Ohne Vollzeit-Wochenstunden keine VZÄ (Lücke benannt).
-- Zeiterfassung: je Monat und Abteilung Mitarbeitende, Sollstunden, Krankheit, Urlaub, Überstunden und Stundensaldo, als Import
-- aus dem Zeiterfassungssystem. Ein Import ersetzt die Monate, die er enthält. Quoten = Stunden / Sollstunden × 100, über mehrere
-- Monate Summe der Zähler / Summe der Nenner. Abteilungen mit weniger als drei Mitarbeitenden: Zeilen nur mit Sonderrecht „gehalt“
-- (Daten einzelner Personen); die Summen je Monat zählen sie mit.

-- ---------------------------------------------------------------------
-- 1. Vorgaben je Mandant: Vollzeit-Wochenstunden und Sollquoten (gleiche Tabelle, nur fortschreiben)
-- ---------------------------------------------------------------------
alter table delta.personal_saetze drop constraint if exists personal_saetze_art_check;
alter table delta.personal_saetze add constraint personal_saetze_art_check
  check (art in ('nebenkosten','sv_arbeitnehmer','lohnsteuer','vollzeit_stunden','soll_krankenquote','soll_ueberstundenquote'));
alter table delta.personal_saetze add constraint personal_saetze_stunden_check check (art <> 'vollzeit_stunden' or (satz > 0 and satz <= 60));

update delta.sonderrechte set name = 'Gehälter und Zeitdaten einzelner Personen sehen' where id = 'gehalt';

-- ---------------------------------------------------------------------
-- 2. Teilplan: Vollzeit-Wochenstunden je Plan (freigegebene Pläne behalten ihren Stand), Art und Wochenstunden je Stelle
-- ---------------------------------------------------------------------
alter table delta.plan_personal add column vollzeit_stunden numeric(5,2) check (vollzeit_stunden > 0 and vollzeit_stunden <= 60);
alter table delta.plan_stellen add column art text not null default 'vollzeit'
  check (art in ('vollzeit','teilzeit','minijob','auszubildende','aushilfen'));
alter table delta.plan_stellen add column wochenstunden numeric(5,2) check (wochenstunden > 0 and wochenstunden <= 60);
alter table delta.plan_stellen add constraint plan_stellen_wochenstunden_art check (
  (art = 'vollzeit' and wochenstunden is null) or art = 'auszubildende' or (art in ('teilzeit','minijob','aushilfen') and wochenstunden is not null));

create or replace function delta.plan_personal_einrichten() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.nebenkosten := coalesce(new.nebenkosten, delta.personal_satz(new.mandant_id, 'nebenkosten'));
  new.sv_arbeitnehmer := coalesce(new.sv_arbeitnehmer, delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'));
  new.lohnsteuer := coalesce(new.lohnsteuer, delta.personal_satz(new.mandant_id, 'lohnsteuer'));
  new.vollzeit_stunden := coalesce(new.vollzeit_stunden, delta.personal_satz(new.mandant_id, 'vollzeit_stunden'));
  new.bg_anteil := delta.personal_bg_anteil(new.mandant_id);
  if new.nebenkosten is null then raise exception 'Der Satz der Arbeitgeber-Nebenkosten ist für diesen Mandanten nicht festgelegt. Ohne ihn gibt es keinen Teilplan Personal.'; end if;
  if not exists (select 1 from delta.konten where mandant_id = new.mandant_id and plan_aus = 'sozialversicherung') then
    raise exception 'Konto für die Sozialversicherung fehlt (Kontozuordnung: plan_aus = sozialversicherung).';
  end if;
  if tg_op = 'INSERT' then
    delete from delta.planwerte w using delta.konten k
     where w.plan_id = new.plan_id and w.herkunft = 'eingabe' and k.mandant_id = w.mandant_id and k.nr = w.konto
       and k.plan_aus in ('loehne','gehaelter','sozialversicherung','berufsgenossenschaft');
  end if;
  return new;
end $$;

-- Neue Sätze und Vollzeit-Wochenstunden wirken auf alle Pläne im Entwurf; Sollquoten betreffen keinen Plan
create or replace function delta.personal_saetze_weitergeben() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if new.art in ('soll_krankenquote','soll_ueberstundenquote') then return null; end if;
  update delta.plan_personal x set
    nebenkosten = coalesce(delta.personal_satz(new.mandant_id, 'nebenkosten'), x.nebenkosten),
    sv_arbeitnehmer = delta.personal_satz(new.mandant_id, 'sv_arbeitnehmer'),
    lohnsteuer = delta.personal_satz(new.mandant_id, 'lohnsteuer'),
    vollzeit_stunden = delta.personal_satz(new.mandant_id, 'vollzeit_stunden'),
    bg_anteil = delta.personal_bg_anteil(new.mandant_id), saetze_am = now()
  from delta.plaene p where p.id = x.plan_id and p.status = 'entwurf' and x.mandant_id = new.mandant_id;
  return null;
end $$;

-- Köpfe und Vollzeitäquivalente je Monat und Beschäftigungsart (lesbar mit Recht Planung oder Personal)
create or replace function delta.plan_personal_kennzahlen(pid uuid)
returns table (monat date, art text, koepfe numeric, vollzeitaequivalente numeric, luecke text)
language sql stable security definer set search_path = delta as $$
  with p as (select pl.id, pl.jahr, pp.vollzeit_stunden as vz from delta.plaene pl join delta.plan_personal pp on pp.plan_id = pl.id
             where pl.id = pid and (pg_trigger_depth() > 0 or delta.recht_eine(pl.mandant_id, array['planung','personal']) >= 1)),
  mo as (select make_date(p.jahr, g, 1) as monat from p, generate_series(1, 12) g),
  s as (select s.id, s.art, case when s.art = 'vollzeit' or s.wochenstunden is null then p.vz else s.wochenstunden end as std
        from p join delta.plan_stellen s on s.plan_id = p.id),
  w as (select mo.monat, s.art, coalesce(k.koepfe, 0) as koepfe, round(coalesce(k.koepfe, 0) * s.std / p.vz, 2) as vza
        from p cross join mo cross join s left join delta.plan_stellen_koepfe k on k.stelle_id = s.id and k.monat = mo.monat)
  select w.monat, w.art, sum(w.koepfe), sum(w.vza),
         case when (select vz from p) is null then 'Vollzeit-Wochenstunden für diesen Mandanten nicht festgelegt' end
  from w group by w.monat, w.art order by 1, 2;
$$;

-- Personalkosten je VZÄ im Monat (Jahr: Summe der Kosten / Ø-VZÄ, in der Anwendung)
create or replace function delta.plan_personal_kosten_je_vza(pid uuid)
returns table (monat date, personalkosten numeric, vollzeitaequivalente numeric, je_vza numeric)
language sql stable security definer set search_path = delta as $$
  with k as (select x.monat, sum(x.betrag) as pk from delta.plan_personal_monate(pid) x group by x.monat),
       v as (select x.monat, sum(x.vollzeitaequivalente) as vza from delta.plan_personal_kennzahlen(pid) x group by x.monat)
  select k.monat, k.pk, v.vza, case when v.vza > 0 then round(k.pk / v.vza, 2) end from k join v on v.monat = k.monat order by 1;
$$;

-- ---------------------------------------------------------------------
-- 3. Zeiterfassung je Monat und Abteilung (Import ersetzt die enthaltenen Monate)
-- ---------------------------------------------------------------------
alter table delta.datenstaende drop constraint if exists datenstaende_art_check;
alter table delta.datenstaende add constraint datenstaende_art_check
  check (art in ('susa','buchungen','bank','op','betrieb','plan','budget','obligo','zeiterfassung'));

create table delta.zeiterfassung (
  id             bigint generated always as identity primary key,
  mandant_id     uuid not null references delta.mandanten(id) on delete cascade,
  datenstand_id  uuid not null references delta.datenstaende(id),
  monat          date not null,
  abteilung      text not null check (btrim(abteilung) <> ''),
  mitarbeitende  numeric(7,1) not null check (mitarbeitende >= 0),
  sollstunden    numeric(12,2) not null check (sollstunden >= 0),
  krankheit      numeric(12,2) check (krankheit >= 0),          -- null: Spalte nicht geliefert
  urlaub         numeric(12,2) check (urlaub >= 0),
  ueberstunden   numeric(12,2) check (ueberstunden >= 0),
  stundensaldo   numeric(12,2),                                -- Stand am Monatsende, Minusstunden negativ
  zeile          int                                           -- Zeile der importierten Datei
);
create unique index zeiterfassung_abteilung on delta.zeiterfassung (mandant_id, monat, lower(abteilung));

create or replace function delta.zeiterfassung_pruefen() returns trigger
language plpgsql set search_path = delta as $$
begin
  new.abteilung := btrim(new.abteilung);
  if new.monat <> date_trunc('month', new.monat)::date then raise exception 'Monat bitte als ersten Tag des Monats angeben'; end if;
  if new.monat >= date_trunc('month', current_date)::date then
    raise exception 'Monat % liegt nicht vor dem laufenden Monat (Zeiterfassung bis zum Vormonat)', to_char(new.monat, 'MM.YYYY');
  end if;
  return new;
end $$;
create trigger pruefen before insert or update on delta.zeiterfassung for each row execute function delta.zeiterfassung_pruefen();

-- Einzelne Abteilung: mindestens drei Mitarbeitende oder Sonderrecht „gehalt“
create or replace function delta.zeiterfassung_lesbar(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.recht(m, 'personal') >= 1;
$$;
alter table delta.zeiterfassung enable row level security;
create policy lesen on delta.zeiterfassung for select
  using (delta.zeiterfassung_lesbar(mandant_id) and (mitarbeitende >= 3 or delta.sonderrecht(mandant_id, 'gehalt')));
-- Schreiben nur über delta.zeiterfassung_importieren (keine Richtlinie für insert, update, delete)

-- Import: zeilen = JSON-Array mit monat, abteilung, mitarbeitende, sollstunden, krankheit, urlaub, ueberstunden, stundensaldo, zeile.
-- Ersetzt alle Abteilungen der enthaltenen Monate in einer Transaktion; Recht „Personal“ bearbeiten.
create or replace function delta.zeiterfassung_importieren(p_mandant uuid, p_datei text, p_zeilen jsonb)
returns int language plpgsql security definer set search_path = delta as $$
declare ds uuid; mon date[]; n int; d text;
begin
  if delta.recht(p_mandant, 'personal') < 2 then raise exception 'Keine Berechtigung für den Import der Zeiterfassung (Recht „Personal“ bearbeiten)'; end if;
  if jsonb_typeof(p_zeilen) <> 'array' or jsonb_array_length(p_zeilen) = 0 then raise exception 'Die Datei enthält keine Zeile mit Daten.'; end if;
  select string_agg(x.abteilung || ' (' || to_char(x.monat, 'MM.YYYY') || ')', ', ') into d from (
    select date_trunc('month', (z ->> 'monat')::date)::date as monat, min(btrim(z ->> 'abteilung')) as abteilung
    from jsonb_array_elements(p_zeilen) z group by 1, lower(btrim(z ->> 'abteilung')) having count(*) > 1) x;
  if d is not null then raise exception 'Abteilung doppelt im selben Monat: %', d; end if;
  select array_agg(distinct (z ->> 'monat')::date order by (z ->> 'monat')::date) into mon from jsonb_array_elements(p_zeilen) z;
  insert into delta.datenstaende (mandant_id, art, bis_monat, quelle) values (p_mandant, 'zeiterfassung', mon[array_length(mon, 1)], p_datei) returning id into ds;
  delete from delta.zeiterfassung where mandant_id = p_mandant and monat = any (mon);
  insert into delta.zeiterfassung (mandant_id, datenstand_id, monat, abteilung, mitarbeitende, sollstunden, krankheit, urlaub, ueberstunden, stundensaldo, zeile)
  select p_mandant, ds, x.monat, x.abteilung, x.mitarbeitende, x.sollstunden, x.krankheit, x.urlaub, x.ueberstunden, x.stundensaldo, x.zeile
  from jsonb_to_recordset(p_zeilen) as x(monat date, abteilung text, mitarbeitende numeric, sollstunden numeric, krankheit numeric,
       urlaub numeric, ueberstunden numeric, stundensaldo numeric, zeile int);
  get diagnostics n = row_count;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'zeiterfassung', 'IMPORT', ds::text, p_datei || ': ' || n || ' Zeilen, ' || array_length(mon, 1) || ' Monat(e) ersetzt');
  return n;
end $$;

-- Summen je Monat über alle Abteilungen (kleine zählen mit) und Quoten; Sollquote = jüngste Festlegung.
-- Ein Feld ist null, wenn eine Abteilung es nicht geliefert hat (Lücke, nicht geschätzt).
create or replace function delta.zeiterfassung_monate(p_mandant uuid)
returns table (monat date, abteilungen int, verdeckt int, mitarbeitende numeric, sollstunden numeric, krankheit numeric, urlaub numeric,
               ueberstunden numeric, stundensaldo numeric, krankenquote numeric, urlaubsquote numeric, ueberstundenquote numeric,
               soll_krankenquote numeric, soll_ueberstundenquote numeric)
language sql stable security definer set search_path = delta as $$
  select z.monat, count(*)::int,
         (count(*) filter (where z.mitarbeitende < 3 and not delta.sonderrecht(p_mandant, 'gehalt')))::int,
         sum(z.mitarbeitende), sum(z.sollstunden),
         case when bool_and(z.krankheit is not null) then sum(z.krankheit) end,
         case when bool_and(z.urlaub is not null) then sum(z.urlaub) end,
         case when bool_and(z.ueberstunden is not null) then sum(z.ueberstunden) end,
         case when bool_and(z.stundensaldo is not null) then sum(z.stundensaldo) end,
         case when bool_and(z.krankheit is not null) and sum(z.sollstunden) > 0 then round(sum(z.krankheit) / sum(z.sollstunden) * 100, 2) end,
         case when bool_and(z.urlaub is not null) and sum(z.sollstunden) > 0 then round(sum(z.urlaub) / sum(z.sollstunden) * 100, 2) end,
         case when bool_and(z.ueberstunden is not null) and sum(z.sollstunden) > 0 then round(sum(z.ueberstunden) / sum(z.sollstunden) * 100, 2) end,
         delta.personal_satz(p_mandant, 'soll_krankenquote'), delta.personal_satz(p_mandant, 'soll_ueberstundenquote')
  from delta.zeiterfassung z
  where z.mandant_id = p_mandant and delta.zeiterfassung_lesbar(p_mandant)
  group by z.monat order by z.monat;
$$;

-- Quote über einen Zeitraum: Summe der Zähler / Summe der Nenner (nur Monate mit Daten; fehlende Monate werden gezählt)
create or replace function delta.zeiterfassung_spanne(p_mandant uuid, p_von date, p_bis date)
returns table (monate int, fehlende_monate int, sollstunden numeric, krankheit numeric, ueberstunden numeric, krankenquote numeric, ueberstundenquote numeric)
language sql stable security definer set search_path = delta as $$
  with m as (select * from delta.zeiterfassung_monate(p_mandant) x where x.monat between p_von and p_bis)
  select count(*)::int,
         ((extract(year from age(p_bis, p_von)) * 12 + extract(month from age(p_bis, p_von)))::int + 1 - count(*)::int),
         sum(m.sollstunden),
         case when bool_and(m.krankheit is not null) then sum(m.krankheit) end,
         case when bool_and(m.ueberstunden is not null) then sum(m.ueberstunden) end,
         case when bool_and(m.krankheit is not null) and sum(m.sollstunden) > 0 then round(sum(m.krankheit) / sum(m.sollstunden) * 100, 2) end,
         case when bool_and(m.ueberstunden is not null) and sum(m.sollstunden) > 0 then round(sum(m.ueberstunden) / sum(m.sollstunden) * 100, 2) end
  from m;
$$;

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select on delta.zeiterfassung to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m17$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

-- >>> 20261208_18_kanzleien.sql
do $nachtrag$
begin
  if to_regclass('delta.kanzleien') is not null then
    raise notice 'Migration 18 ist schon eingespielt';
  else
    raise notice 'Migration 18 wird eingespielt';
    execute $m18$
-- Delta · Kanzlei-Ebene (08.12.2026)
--
-- Jeder Mandant gehört genau einer Kanzlei (Steuerberatung, Wirtschaftsprüfung, Unternehmensberatung, Rechtsberatung).
-- Soll-Ist-IQ betreibt Delta und ist selbst die erste Kanzlei (betreiber); alle bisherigen Mandanten und Benutzer gehören zu ihr.
--
-- Kanzlei-Administratoren (benutzer.kanzlei_admin) verwalten Mandanten und Benutzer ihrer Kanzlei und haben dort alle Rechte.
-- Der Betreiber-Administrator (benutzer.ist_admin) legt Kanzleien und ihre ersten Administratoren an und hat alle Rechte in der
-- eigenen Kanzlei. Mandanten anderer Kanzleien sieht er nicht, weder Zahlen noch Namen: Ihre Daten unterliegen der
-- Verschwiegenheit der Kanzlei, und der Betreiber erhält nur Zugang, soweit die Kanzlei ihn eröffnet:
--   * als Gast: die Kanzlei ordnet einen Benutzer einer anderen Kanzlei einem ihrer Mandanten zu (delta.gast_einladen);
--   * als befristeter Support-Zugriff: die Kanzlei erteilt einem Benutzer des Betreibers für höchstens 14 Tage Lesezugriff,
--     ohne Befunde und ohne Sonderrechte; Erteilen und Beenden stehen im Protokoll, der Eintrag ist nur fortschreibbar.
-- Mandantenkürzel sind je Kanzlei eindeutig. Rollen bleiben gemeinsame Vorlagen; sie pflegt der Betreiber.
set search_path = delta, public;

-- ---------------------------------------------------------------------
-- 1. Kanzleien
-- ---------------------------------------------------------------------
create table delta.kanzleien (
  id          uuid primary key default gen_random_uuid(),
  kurz        text not null unique check (btrim(kurz) <> ''),
  name        text not null check (btrim(name) <> ''),
  art         text not null check (art in ('beratung','steuerberatung','wirtschaftspruefung','rechtsberatung')),
  ort         text,
  betreiber   boolean not null default false,
  angelegt_am timestamptz not null default now()
);
create unique index kanzleien_ein_betreiber on delta.kanzleien (betreiber) where betreiber;
insert into delta.kanzleien (kurz, name, art, ort, betreiber) values ('SII', 'Soll-Ist-IQ', 'beratung', 'Kirchhundem', true);

create or replace function delta.betreiber_kanzlei() returns uuid
language sql stable security definer set search_path = delta as $$
  select id from delta.kanzleien where betreiber;
$$;

-- ---------------------------------------------------------------------
-- 2. Mandanten und Benutzer gehören zu einer Kanzlei
-- ---------------------------------------------------------------------
alter table delta.mandanten add column kanzlei_id uuid references delta.kanzleien(id);
update delta.mandanten set kanzlei_id = delta.betreiber_kanzlei() where kanzlei_id is null;
alter table delta.mandanten alter column kanzlei_id set not null;
alter table delta.mandanten drop constraint if exists mandanten_kurz_key;
create unique index mandanten_kurz_je_kanzlei on delta.mandanten (kanzlei_id, lower(kurz));

alter table delta.benutzer add column kanzlei_id uuid references delta.kanzleien(id);
alter table delta.benutzer add column kanzlei_admin boolean not null default false;
update delta.benutzer set kanzlei_id = delta.betreiber_kanzlei() where kanzlei_id is null;
alter table delta.benutzer alter column kanzlei_id set not null;
comment on column delta.benutzer.ist_admin is 'Betreiber-Administrator (Soll-Ist-IQ): legt Kanzleien an, alle Rechte nur in der eigenen Kanzlei';
comment on column delta.benutzer.kanzlei_admin is 'Kanzlei-Administrator: verwaltet Mandanten und Benutzer seiner Kanzlei und hat dort alle Rechte';

create or replace function delta.meine_kanzlei() returns uuid
language sql stable security definer set search_path = delta as $$
  select kanzlei_id from delta.benutzer where id = delta.ich() and status = 'aktiv';
$$;
create or replace function delta.kanzlei_von(m uuid) returns uuid
language sql stable security definer set search_path = delta as $$
  select kanzlei_id from delta.mandanten where id = m;
$$;
-- Kanzlei-Administrator der Kanzlei k (der Betreiber-Administrator ist es in der Kanzlei des Betreibers)
create or replace function delta.ist_kanzlei_admin(k uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select coalesce((select b.kanzlei_id = k and (b.kanzlei_admin or b.ist_admin) from delta.benutzer b
                   where b.id = delta.ich() and b.status = 'aktiv'), false);
$$;
create or replace function delta.ist_admin_fuer(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_kanzlei_admin(delta.kanzlei_von(m));
$$;

-- Neue Mandanten und Benutzer gehören zur Kanzlei dessen, der sie anlegt (ohne Anmeldung: Kanzlei des Betreibers)
create or replace function delta.mandant_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id, delta.meine_kanzlei(), delta.betreiber_kanzlei());
  if tg_op = 'UPDATE' and new.kanzlei_id is distinct from old.kanzlei_id then
    raise exception 'Ein Mandant wechselt die Kanzlei nicht; bitte beim Betreiber anfragen';
  end if;
  return new;
end $$;
create trigger kanzlei before insert or update on delta.mandanten for each row execute function delta.mandant_kanzlei();

create or replace function delta.benutzer_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id, delta.meine_kanzlei(), delta.betreiber_kanzlei());
  if new.ist_admin and new.kanzlei_id is distinct from delta.betreiber_kanzlei() then
    raise exception 'Betreiber-Administratoren gehören zur Kanzlei des Betreibers';
  end if;
  if delta.ich() is not null then
    if new.ist_admin and (tg_op = 'INSERT' or not old.ist_admin) and not delta.ist_admin() then
      raise exception 'Nur ein Betreiber-Administrator ernennt Betreiber-Administratoren';
    end if;
    if tg_op = 'UPDATE' and new.kanzlei_id is distinct from old.kanzlei_id and not delta.ist_admin() then
      raise exception 'Die Kanzlei eines Benutzers ändert nur der Betreiber';
    end if;
  end if;
  return new;
end $$;
create trigger kanzlei before insert or update on delta.benutzer for each row execute function delta.benutzer_kanzlei();

-- ---------------------------------------------------------------------
-- 3. Befristeter Support-Zugriff des Betreibers, von der Kanzlei erteilt (nur lesen, ohne Befunde, ohne Sonderrechte)
-- ---------------------------------------------------------------------
create table delta.support_zugriffe (
  id          bigint generated always as identity primary key,
  kanzlei_id  uuid not null references delta.kanzleien(id) on delete cascade,
  mandant_id  uuid references delta.mandanten(id) on delete cascade,     -- leer: alle Mandanten der Kanzlei
  benutzer_id uuid not null references delta.benutzer(id) on delete cascade,
  grund       text not null check (btrim(grund) <> ''),
  bis         timestamptz not null,
  erteilt_von uuid not null default delta.ich(),
  erteilt_am  timestamptz not null default now(),
  beendet_am  timestamptz,
  check (bis > erteilt_am and bis <= erteilt_am + interval '14 days')
);

create or replace function delta.support_pruefen() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  if tg_op = 'DELETE' then raise exception 'Support-Zugriffe bleiben im Verlauf; beenden statt löschen'; end if;
  if tg_op = 'UPDATE' then
    if old.beendet_am is not null or new.beendet_am is null
       or (new.kanzlei_id, new.mandant_id, new.benutzer_id, new.grund, new.bis, new.erteilt_von, new.erteilt_am)
          is distinct from (old.kanzlei_id, old.mandant_id, old.benutzer_id, old.grund, old.bis, old.erteilt_von, old.erteilt_am) then
      raise exception 'Ein Support-Zugriff lässt sich nur beenden';
    end if;
    return new;
  end if;
  if new.kanzlei_id = delta.betreiber_kanzlei() then raise exception 'Support-Zugriff gilt nur für Kanzleien außer dem Betreiber'; end if;
  if not exists (select 1 from delta.benutzer b where b.id = new.benutzer_id and b.status = 'aktiv' and b.kanzlei_id = delta.betreiber_kanzlei()) then
    raise exception 'Support-Zugriff nur für aktive Benutzer des Betreibers';
  end if;
  if new.mandant_id is not null and delta.kanzlei_von(new.mandant_id) is distinct from new.kanzlei_id then
    raise exception 'Der Mandant gehört nicht zu dieser Kanzlei';
  end if;
  return new;
end $$;
create trigger pruefen before insert or update or delete on delta.support_zugriffe for each row execute function delta.support_pruefen();

create or replace function delta.support_aktiv(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select exists (select 1 from delta.support_zugriffe s join delta.benutzer b on b.id = s.benutzer_id and b.status = 'aktiv'
                 where s.benutzer_id = delta.ich() and s.kanzlei_id = delta.kanzlei_von(m) and (s.mandant_id is null or s.mandant_id = m)
                   and s.beendet_am is null and now() < s.bis);
$$;

-- ---------------------------------------------------------------------
-- 4. Rechteprüfung mit Kanzlei (ersetzt die Fassung aus 20261203_01 bzw. 20261205_05)
-- ---------------------------------------------------------------------
create or replace function delta.recht(m uuid, f text) returns int
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin_fuer(m) then 2
    else greatest(
      coalesce((
        select coalesce(z.stufe, (r.rechte ->> f)::int, 0)
        from delta.benutzer b
        join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
        join delta.rollen r on r.id = bm.rolle_id
        left join delta.zugriffe z on z.benutzer_id = b.id and z.mandant_id = m and z.funktion = f
        where b.id = delta.ich() and b.status = 'aktiv'), 0),
      case when f <> 'befunde' and delta.support_aktiv(m) then 1 else 0 end)
  end;
$$;

create or replace function delta.sonderrecht(m uuid, s text) returns boolean
language sql stable security definer set search_path = delta as $$
  select case
    when delta.ist_admin_fuer(m) then true
    else coalesce((
      select coalesce(zs.erlaubt, (r.flags ->> s)::boolean, false)
      from delta.benutzer b
      join delta.benutzer_mandanten bm on bm.benutzer_id = b.id and bm.mandant_id = m
      join delta.rollen r on r.id = bm.rolle_id
      left join delta.zugriffe_sonderrechte zs on zs.benutzer_id = b.id and zs.mandant_id = m and zs.recht = s
      where b.id = delta.ich() and b.status = 'aktiv'), false)
  end;
$$;

create or replace function delta.hat_zugang(m uuid) returns boolean
language sql stable security definer set search_path = delta as $$
  select delta.ist_admin_fuer(m) or delta.support_aktiv(m) or exists (
    select 1 from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
    where bm.benutzer_id = delta.ich() and bm.mandant_id = m and b.status = 'aktiv');
$$;

create or replace function delta.rolle_im_mandant(m uuid) returns text
language sql stable security definer set search_path = delta as $$
  select case when delta.ist_admin_fuer(m) then 'admin' else coalesce(
    (select bm.rolle_id from delta.benutzer_mandanten bm join delta.benutzer b on b.id = bm.benutzer_id
      where bm.mandant_id = m and bm.benutzer_id = delta.ich() and b.status = 'aktiv'),
    case when delta.support_aktiv(m) then 'support' end) end;
$$;

-- Freigabe in Vertretung: der Kanzlei-Administrator des Mandanten (wie 20261205_04, sonst unverändert)
create or replace function delta.anfrage_entscheiden(p_anfrage uuid, p_ok boolean, p_grund text default null)
returns text language plpgsql security definer set search_path = delta as $$
declare
  a delta.budget_anfragen; n int; soll uuid; ab numeric;
begin
  select * into a from delta.budget_anfragen where id = p_anfrage for update;
  if not found or not delta.hat_zugang(a.mandant_id) then raise exception 'Anfrage nicht gefunden'; end if;
  if a.status <> 'offen' then raise exception 'Anfrage ist bereits %', a.status; end if;
  if delta.recht(a.mandant_id, 'budgets') < 2 then raise exception 'Keine Berechtigung für Budgets'; end if;
  select count(*) into n from delta.freigabe_schritte where anfrage_id = a.id;
  soll := (a.stufen -> n ->> 'wer')::uuid;
  if soll is distinct from delta.ich() and not delta.ist_admin_fuer(a.mandant_id) then
    raise exception 'Diese Stufe entscheidet ein anderer Benutzer';
  end if;
  select angebot_ab into ab from delta.budget_regeln where mandant_id = a.mandant_id;
  if p_ok and ab is not null and a.betrag >= ab and not exists (
       select 1 from delta.anfrage_anlagen x where x.anfrage_id = a.id and x.art in ('angebot','kostenvoranschlag')) then
    raise exception 'Freigabe erst mit Angebot oder Kostenvoranschlag als Anlage (Regel ab % €)', ab;
  end if;
  insert into delta.freigabe_schritte (anfrage_id, mandant_id, stufe, fuer, entschieden_von, ok, grund)
  values (a.id, a.mandant_id, n + 1, soll, delta.ich(), p_ok, nullif(p_grund, ''));
  update delta.budget_anfragen
     set status = case when not p_ok then 'abgelehnt' when n + 1 >= jsonb_array_length(a.stufen) then 'freigegeben' else 'offen' end
   where id = a.id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (a.mandant_id, delta.ich(), 'budget_anfragen', case when p_ok then 'FREIGABE' else 'ABLEHNUNG' end, a.id::text,
          a.text || ', ' || a.betrag || ' €' || case when soll <> delta.ich() then ' (in Vertretung)' else '' end);
  return (select status from delta.budget_anfragen where id = a.id);
end $$;

-- ---------------------------------------------------------------------
-- 5. Gastzugang und Übersicht
-- ---------------------------------------------------------------------
-- Die Kanzlei ordnet einen Benutzer einer anderen Kanzlei (z. B. Soll-Ist-IQ) einem ihrer Mandanten zu, über die E-Mail-Adresse.
-- Benutzer fremder Kanzleien bleiben dabei unsichtbar; die Funktion meldet nur, ob die Adresse gefunden wurde.
create or replace function delta.gast_einladen(p_mandant uuid, p_email text, p_rolle text)
returns text language plpgsql security definer set search_path = delta as $$
declare g delta.benutzer;
begin
  if not delta.ist_admin_fuer(p_mandant) then raise exception 'Gäste lädt nur der Administrator der Kanzlei des Mandanten ein'; end if;
  if exists (select 1 from delta.rollen where id = p_rolle and fest) or not exists (select 1 from delta.rollen where id = p_rolle) then
    raise exception 'Rolle % ist für Gäste nicht möglich', p_rolle;
  end if;
  select * into g from delta.benutzer where lower(email) = lower(btrim(p_email)) and status = 'aktiv';
  if not found then raise exception 'Kein aktiver Benutzer mit dieser E-Mail-Adresse'; end if;
  insert into delta.benutzer_mandanten (benutzer_id, mandant_id, rolle_id) values (g.id, p_mandant, p_rolle)
  on conflict (benutzer_id, mandant_id) do update set rolle_id = excluded.rolle_id;
  insert into delta.protokoll (mandant_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (p_mandant, delta.ich(), 'benutzer_mandanten', 'GAST', g.id::text, g.name || ' als Gast (' || p_rolle || ')');
  return g.name;
end $$;

-- Für den Betreiber: Kanzleien mit Zahl der Mandanten und Benutzer (ohne Namen der Mandanten); Kanzleien sehen sich selbst
create or replace function delta.kanzleien_uebersicht()
returns table (id uuid, kurz text, name text, art text, ort text, betreiber boolean, mandanten int, benutzer int, support_aktiv int)
language sql stable security definer set search_path = delta as $$
  select k.id, k.kurz, k.name, k.art, k.ort, k.betreiber,
         (select count(*)::int from delta.mandanten m where m.kanzlei_id = k.id),
         (select count(*)::int from delta.benutzer b where b.kanzlei_id = k.id and b.status <> 'deaktiviert'),
         (select count(*)::int from delta.support_zugriffe s where s.kanzlei_id = k.id and s.beendet_am is null and now() < s.bis)
  from delta.kanzleien k
  where delta.ist_admin() or k.id = delta.meine_kanzlei()
  order by k.betreiber desc, k.name;
$$;

-- ---------------------------------------------------------------------
-- 6. Protokoll je Kanzlei
-- ---------------------------------------------------------------------
alter table delta.protokoll add column kanzlei_id uuid;
create or replace function delta.protokoll_kanzlei() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  new.kanzlei_id := coalesce(new.kanzlei_id,
    case when new.mandant_id is not null then delta.kanzlei_von(new.mandant_id) end,
    nullif(coalesce(new.nachher ->> 'kanzlei_id', new.vorher ->> 'kanzlei_id'), '')::uuid,
    case when new.tabelle = 'kanzleien' then nullif(coalesce(new.nachher ->> 'id', new.vorher ->> 'id'), '')::uuid end);
  return new;
end $$;
create trigger kanzlei before insert on delta.protokoll for each row execute function delta.protokoll_kanzlei();

create or replace function delta.support_protokoll() returns trigger
language plpgsql security definer set search_path = delta as $$
begin
  insert into delta.protokoll (mandant_id, kanzlei_id, benutzer_id, tabelle, aktion, datensatz, text)
  values (new.mandant_id, new.kanzlei_id, delta.ich(), 'support_zugriffe', case when tg_op = 'INSERT' then 'SUPPORT' else 'SUPPORT ENDE' end, new.id::text,
          (select name from delta.benutzer where id = new.benutzer_id) || case when tg_op = 'INSERT'
            then ': Lesezugriff bis ' || to_char(new.bis at time zone 'Europe/Berlin', 'DD.MM.YYYY HH24:MI') || ', Grund: ' || new.grund else ': beendet' end);
  return null;
end $$;
create trigger protokoll after insert or update on delta.support_zugriffe for each row execute function delta.support_protokoll();
create trigger protokoll after insert or update or delete on delta.kanzleien for each row execute function delta.protokolliere();
update delta.rollen set beschreibung = 'Betreiber (Soll-Ist-IQ) · legt Kanzleien an, alle Rechte in der eigenen Kanzlei' where id = 'admin';
update delta.rollen set beschreibung = 'Kanzlei · bearbeitet zugeordnete Mandanten' where id = 'berater';

-- ---------------------------------------------------------------------
-- 7. Zeilenrechte
-- ---------------------------------------------------------------------
alter table delta.kanzleien enable row level security;
alter table delta.support_zugriffe enable row level security;
-- Kanzleien: der Betreiber sieht und pflegt alle; Benutzer sehen ihre Kanzlei und die Kanzlei der Mandanten, bei denen sie Gast sind
create policy lesen on delta.kanzleien for select
  using (delta.ist_admin() or id = delta.meine_kanzlei() or exists (select 1 from delta.mandanten m where m.kanzlei_id = kanzleien.id));
create policy betreiber on delta.kanzleien for insert with check (delta.ist_admin() and not betreiber);
create policy pflegen on delta.kanzleien for update using (delta.ist_admin() or delta.ist_kanzlei_admin(id))
  with check ((delta.ist_admin() or delta.ist_kanzlei_admin(id)) and betreiber = (id = delta.betreiber_kanzlei()));

-- Mandanten: anlegen und pflegen der Kanzlei-Administrator (der Betreiber nur in seiner Kanzlei)
drop policy admin on delta.mandanten;
create policy kanzlei on delta.mandanten for all using (delta.ist_kanzlei_admin(kanzlei_id)) with check (delta.ist_kanzlei_admin(kanzlei_id));

-- Benutzer: sich selbst, die Benutzer der eigenen Kanzlei (Kanzlei-Administrator), die Benutzer der eigenen Mandanten
-- (Recht „Zugriffe“, auch Gäste) und für den Betreiber die Administratoren aller Kanzleien
drop policy selbst on delta.benutzer;
drop policy admin on delta.benutzer;
create policy lesen on delta.benutzer for select using (id = delta.ich() or delta.ist_kanzlei_admin(kanzlei_id)
  or (delta.ist_admin() and kanzlei_admin)
  or exists (select 1 from delta.benutzer_mandanten bm where bm.benutzer_id = benutzer.id and delta.recht(bm.mandant_id, 'zugriffe') >= 1));
create policy kanzlei on delta.benutzer for all
  using (delta.ist_kanzlei_admin(kanzlei_id) or (delta.ist_admin() and kanzlei_admin))
  with check (delta.ist_kanzlei_admin(kanzlei_id) or (delta.ist_admin() and kanzlei_admin));

drop policy admin on delta.benutzer_mandanten;
create policy kanzlei on delta.benutzer_mandanten for all using (delta.ist_admin_fuer(mandant_id)) with check (delta.ist_admin_fuer(mandant_id));

drop policy pflegen on delta.zugriffe;
create policy pflegen on delta.zugriffe for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin_fuer(mandant_id)));
drop policy pflegen on delta.zugriffe_sonderrechte;
create policy pflegen on delta.zugriffe_sonderrechte for all
  using (delta.recht(mandant_id, 'zugriffe') = 2)
  with check (delta.recht(mandant_id, 'zugriffe') = 2 and (benutzer_id <> delta.ich() or delta.ist_admin_fuer(mandant_id)));

-- Protokoll: Mandanteneinträge mit Recht „Zugriffe“, Kanzleieinträge für deren Administrator, übrige für den Betreiber;
-- eigene Einträge ohne Mandant (z. B. eine Kanzlei anlegen) sieht jeder selbst
drop policy lesen on delta.protokoll;
create policy lesen on delta.protokoll for select using (
  (mandant_id is not null and delta.recht(mandant_id, 'zugriffe') >= 1)
  or (mandant_id is null and kanzlei_id is not null and delta.ist_kanzlei_admin(kanzlei_id))
  or (mandant_id is null and kanzlei_id is null and delta.ist_admin())
  or (mandant_id is null and benutzer_id = delta.ich()));

drop policy entfernen on delta.anfrage_anlagen;
create policy entfernen on delta.anfrage_anlagen for delete
  using ((hochgeladen_von = delta.ich() or delta.ist_admin_fuer(mandant_id)) and not delta.anfrage_entschieden(anfrage_id));

-- Support-Zugriffe: erteilen und beenden der Kanzlei-Administrator; lesen auch der berechtigte Benutzer selbst
create policy lesen on delta.support_zugriffe for select using (delta.ist_kanzlei_admin(kanzlei_id) or benutzer_id = delta.ich());
create policy erteilen on delta.support_zugriffe for insert with check (delta.ist_kanzlei_admin(kanzlei_id) and erteilt_von = delta.ich());
create policy beenden on delta.support_zugriffe for update using (delta.ist_kanzlei_admin(kanzlei_id)) with check (delta.ist_kanzlei_admin(kanzlei_id));

-- ---------------------------------------------------------------------
-- Rechte für die Anwendungsrollen (Supabase: authenticated, eigenes Backend: delta_app)
-- ---------------------------------------------------------------------
do $$ declare r text; begin
  foreach r in array array['authenticated','delta_app'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('grant select, insert, update on delta.kanzleien to %I', r);
      execute format('grant select, insert, update on delta.support_zugriffe to %I', r);
      execute format('grant execute on all functions in schema delta to %I', r);
    end if;
  end loop;
end $$;
$m18$;
    set search_path = delta, public;
  end if;
end
$nachtrag$;

commit;

-- >>> Prüfabfrage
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
