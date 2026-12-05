-- =====================================================================
-- Delta · Einrichtung auf Supabase (alles in einem Schritt)
-- Im Supabase-Dashboard: SQL Editor → New query → diesen Inhalt einfügen → Run
-- Enthält: 1 mandanten und rechte, 2 grunddaten, 3 obligo, 4 anlagen. Keine Testdaten.
-- Erzeugt aus datenbank/migrations/ mit supabase/erzeugen.sh – dort ändern, nicht hier.
-- =====================================================================

-- >>> 20261203_01_mandanten_und_rechte.sql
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

-- >>> 20261203_02_grunddaten.sql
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

-- >>> 20261203_03_obligo.sql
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

-- >>> 20261205_04_anlagen.sql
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

