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
