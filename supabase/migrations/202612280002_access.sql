-- Only server routes may mutate data. Restrictive policies also narrow legacy permissive policies.
create schema if not exists movie_private;
revoke all on schema movie_private from public, anon, authenticated;
grant usage on schema movie_private to authenticated;

create or replace function movie_private.is_member(room text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from public.lobby_members
    where lobby_id::text = room and user_id::text = (select auth.uid())::text)
$$;
revoke all on function movie_private.is_member(text) from public, anon;
grant execute on function movie_private.is_member(text) to authenticated;

do $$
declare
  tbl text;
  predicate text;
begin
  foreach tbl in array array['lobbies','lobby_members','candidates','rankings','results'] loop
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from public, anon, authenticated',tbl);
    execute format('grant select,insert,update,delete on public.%I to service_role',tbl);
    execute format('drop policy if exists movie_scope on public.%I',tbl);
    execute format('drop policy if exists movie_read on public.%I',tbl);
    -- No direct lobby enumeration. Private ballots stay private until publication.
    predicate := case tbl
      when 'lobbies' then 'false'
      when 'rankings' then 'false'
      else 'movie_private.is_member(lobby_id::text)' end;
    execute format('create policy movie_scope on public.%I as restrictive for all to public using (%s) with check (false)',tbl,predicate);
    if predicate <> 'false' then
      execute format('grant select on public.%I to authenticated',tbl);
      execute format('create policy movie_read on public.%I for select to authenticated using (true)',tbl);
      if exists (select from pg_publication where pubname='supabase_realtime' and not puballtables)
        and not exists (select from pg_publication_tables where pubname='supabase_realtime'
          and schemaname='public' and tablename=tbl) then
        execute format('alter publication supabase_realtime add table public.%I',tbl);
      end if;
    end if;
  end loop;
end $$;

-- One statement snapshot, including all ranking rows regardless of REST row caps.
create or replace function public.vote_snapshot(p_lobby public.lobbies.id%type)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'candidates', coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',title) order by id)
      from public.candidates where lobby_id=p_lobby),'[]'),
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'nickname',nickname) order by user_id)
      from public.lobby_members where lobby_id=p_lobby),'[]'),
    'rankings', coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'candidate_id',candidate_id,'position',position) order by user_id,position)
      from public.rankings where lobby_id=p_lobby),'[]'),
    'revision', (select vote_revision from public.results where lobby_id=p_lobby)
  )
$$;

-- Serialize publication against edits. Reject an outdated tally instead of overwriting newer results.
create or replace function public.publish_vote(p_lobby public.lobbies.id%type, p_host public.lobbies.creator%type,
  p_snapshot jsonb, p_tally jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare winner public.results.winner_candidate_id%type;
begin
  perform 1 from public.lobbies where id=p_lobby and creator=p_host for update;
  if not found or p_snapshot is distinct from public.vote_snapshot(p_lobby) then return false; end if;
  winner := p_tally->>'winner_candidate_id';
  insert into public.results(lobby_id,method,tie_breaker,scores,winner_candidate_id,details,vote_revision,rationale)
    values(p_lobby,'borda','lexicographic_positions_then_id',p_tally->'scores',winner,p_tally->'details',gen_random_uuid(),null)
    on conflict(lobby_id) do update set method=excluded.method,tie_breaker=excluded.tie_breaker,
      scores=excluded.scores,winner_candidate_id=excluded.winner_candidate_id,details=excluded.details,
      vote_revision=excluded.vote_revision,rationale=null;
  return true;
end $$;

create or replace function movie_private.lock_lobby()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.lobbies where id=coalesce(new.lobby_id,old.lobby_id) for update;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;

do $$
declare tbl text; fn regprocedure;
begin
  foreach tbl in array array['candidates','rankings','lobby_members'] loop
    execute format('drop trigger if exists lock_vote on public.%I',tbl);
    execute format('create trigger lock_vote before insert or update or delete on public.%I
      for each row execute function movie_private.lock_lobby()',tbl);
  end loop;
  for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace
    and proname in ('replace_ballot','vote_snapshot','publish_vote') loop
    execute format('revoke execute on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to service_role',fn);
  end loop;
end $$;

-- Operator-only transfer. Verify the claimant separately before calling from SQL.
-- Require a known old owner and a new joined member with no conflicting ballot.
create or replace function movie_private.transfer_host(room uuid, previous_host uuid, new_host uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.lobbies where id=room and creator=previous_host for update;
  if not found or previous_host = new_host or
     not exists (select from public.lobby_members where lobby_id=room and user_id=new_host and role='guest') or
     exists (select from public.rankings where lobby_id=room and user_id=new_host) then
    raise exception 'Verify owner, membership and ballot before transfer';
  end if;
  update public.lobbies set creator=new_host where id=room;
  update public.candidates set added_by=new_host where lobby_id=room and added_by=previous_host;
  update public.rankings set user_id=new_host where lobby_id=room and user_id=previous_host;
  delete from public.lobby_members where lobby_id=room and user_id=previous_host;
  update public.lobby_members set role='host' where lobby_id=room and user_id=new_host;
end $$;
revoke all on function movie_private.transfer_host(uuid,uuid,uuid) from public,anon,authenticated,service_role;
