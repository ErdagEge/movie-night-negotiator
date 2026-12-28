-- Apply only to the isolated staging schema. In the Data API settings expose
-- mnn_staging, never mnn_staging_private. RLS limits reads to current members.
grant usage on schema mnn_staging to authenticated;
do $$
declare tbl text;
begin
  foreach tbl in array array['lobby_members','candidates','results'] loop
    if not exists (select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='mnn_staging' and tablename=tbl) then
      execute format('alter publication supabase_realtime add table mnn_staging.%I',tbl);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
