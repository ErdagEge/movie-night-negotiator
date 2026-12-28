-- Synthetic data and the temporary grant are rolled back before returning.
begin;
grant usage on schema mnn_staging to authenticated;
do $$
declare
  room uuid;
  other_room uuid;
  host_id uuid := gen_random_uuid();
  guest_id uuid := gen_random_uuid();
  next_host uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  original jsonb;
  latest jsonb;
  tally jsonb;
begin
  set local role service_role;
  insert into mnn_staging.lobbies(creator,title,code) values(host_id,'Voting check',gen_random_uuid()::text) returning id into room;
  insert into mnn_staging.lobbies(creator,title,code) values(guest_id,'Private check',gen_random_uuid()::text) returning id into other_room;
  insert into mnn_staging.lobby_members(lobby_id,user_id,role) values
    (room,host_id,'host'),(room,guest_id,'guest'),(other_room,guest_id,'host');
  insert into mnn_staging.candidates(lobby_id,id,title) values
    (room,first_id,'A'),(room,second_id,'B'),(other_room,gen_random_uuid(),'C');
  if mnn_staging.replace_ballot(room,host_id,array[first_id::text,second_id::text]) is distinct from 'saved'
    or mnn_staging.replace_ballot(room,guest_id,array[first_id::text,first_id::text]) is distinct from 'invalid_ballot'
    or mnn_staging.replace_ballot(other_room,host_id,array['invalid']) is distinct from 'not_member'
    then raise exception 'Ballot validation failed'; end if;
  original := mnn_staging.vote_snapshot(room);
  perform mnn_staging.replace_ballot(room,guest_id,array[first_id::text,second_id::text]);
  latest := mnn_staging.vote_snapshot(room);
  tally := jsonb_build_object('winner_candidate_id',first_id,'scores',jsonb_build_object(first_id,4,second_id,2),
    'details',jsonb_build_object('voters',latest->'members'));
  if mnn_staging.publish_vote(room,host_id,original,tally) or mnn_staging.publish_vote(room,guest_id,latest,tally)
    then raise exception 'Stale or unauthorized publish'; end if;
  if not mnn_staging.publish_vote(room,host_id,latest,tally) then raise exception 'Publish failed'; end if;
  if mnn_staging.publish_vote(room,host_id,latest,tally) then raise exception 'Revision check failed'; end if;
  insert into mnn_staging.lobby_members(lobby_id,user_id,role)
    select room,gen_random_uuid(),'guest' from generate_series(1,510);
  insert into mnn_staging.rankings(lobby_id,user_id,candidate_id,position)
    select room,m.user_id,c.id,row_number() over(partition by m.user_id order by c.id)
    from mnn_staging.lobby_members m join mnn_staging.candidates c using(lobby_id)
    where m.lobby_id=room and m.user_id not in (host_id,guest_id);
  if jsonb_array_length(mnn_staging.vote_snapshot(room)->'rankings') <> 1024 then raise exception 'Truncated'; end if;
  reset role;
  perform set_config('request.jwt.claim.sub',host_id::text,true);
  set local role authenticated;
  if (select count(*) from mnn_staging.candidates where lobby_id in (room,other_room)) <> 2 or
     (select count(*) from mnn_staging.results where lobby_id=room and winner_candidate_id=first_id) <> 1
    then raise exception 'Membership visibility failed'; end if;
  begin
    perform mnn_staging.vote_snapshot(room);
    raise exception 'Private vote snapshot exposed';
  exception when insufficient_privilege then null;
  end;
  begin
    update mnn_staging.lobby_members set role='host' where lobby_id=room and user_id=guest_id;
    raise exception 'Member update allowed';
  exception when insufficient_privilege then null;
  end;
  reset role;
  insert into mnn_staging.lobby_members(lobby_id,user_id,role) values(room,next_host,'guest');
  perform mnn_staging_private.transfer_host(room,host_id,next_host);
  if (select count(*) from mnn_staging.rankings where lobby_id=room and user_id=next_host) <> 2
    then raise exception 'Host transfer failed'; end if;
end $$;
select 'staging checks passed' as status;
rollback;
