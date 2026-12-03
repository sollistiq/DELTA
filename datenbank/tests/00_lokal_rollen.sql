-- Nur für lokale Tests bzw. ein eigenes Backend: Anwendungsrolle ohne RLS-Umgehung
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'delta_app') then create role delta_app nologin; end if;
end $$;
