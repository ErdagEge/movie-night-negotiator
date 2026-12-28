alter table public.results add column if not exists details jsonb;

-- Use the existing column types, grants and row-level policies.
create or replace function public.replace_ballot(
  p_lobby public.rankings.lobby_id%type,
  p_user public.rankings.user_id%type,
  p_order text[]
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  expected text[];
begin
  perform 1 from public.lobbies where id = p_lobby for update;
  perform 1 from public.lobby_members
    where lobby_id = p_lobby and user_id = p_user for update;
  if not found then return 'not_member'; end if;

  select array_agg(id::text order by id::text) into expected
    from public.candidates where lobby_id = p_lobby;
  if expected is null or expected is distinct from
      array(select x from unnest(p_order) as x order by x) then
    return 'invalid_ballot';
  end if;

  delete from public.rankings where lobby_id = p_lobby and user_id = p_user;
  insert into public.rankings (lobby_id, user_id, candidate_id, position)
    select p_lobby, p_user, c.id, r.pos::integer
    from unnest(p_order) with ordinality as r(id, pos)
    join public.candidates c on c.id::text = r.id and c.lobby_id = p_lobby;
  if (select count(*) from public.rankings where lobby_id = p_lobby and user_id = p_user)
      <> cardinality(expected) then
    raise exception 'Ballot changed during save';
  end if;
  return 'saved';
end;
$$;
alter table public.results add column if not exists vote_revision uuid;
