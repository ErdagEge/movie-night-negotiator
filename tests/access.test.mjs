import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { borda } from '../src/lib/vote/borda.ts';

test('migrations isolate lobbies, reject stale results and preserve large votes', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select current_setting('test.uid')::uuid
    $$;
  `);
  for (const file of (await readdir('supabase/migrations')).sort()) {
    await db.exec(await readFile('supabase/migrations/' + file, 'utf8'));
  }
  const value = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  const host = crypto.randomUUID(), guest = crypto.randomUUID();
  await db.exec('set role service_role');
  const room = await value("insert into lobbies(creator,title,code) values ($1,'Test','abc12345') returning id",[host]);
  const other = await value("insert into lobbies(creator,title,code) values ($1,'Private','def12345') returning id",[guest]);
  await db.query("insert into lobby_members values ($1,$2,'host'),($1,$3,'guest'),($4,$3,'host')",[room,host,guest,other]);
  await db.query("insert into candidates(lobby_id,title) values ($1,'A'),($1,'B'),($2,'C')",[room,other]);
  const snapshot = () => value('select vote_snapshot($1)',[room]);
  const ids = (await snapshot()).candidates.map(c => c.id);
  assert.equal(await value('select replace_ballot($1,$2,$3)',[room,host,ids]), 'saved');
  const before = await snapshot();
  const publish = s => value('select publish_vote($1,$2,$3,$4)',[room,host,s,borda(s.candidates,s.members,s.rankings)]);
  await db.query('select replace_ballot($1,$2,$3)',[room,guest,ids.toReversed()]);
  assert.equal(await publish(before), false);
  const current = await snapshot();
  assert.equal(await publish(current), true);
  assert.equal(await publish(current), false);
  await db.query("insert into lobby_members(lobby_id,user_id,role) select $1,gen_random_uuid(),'guest' from generate_series(1,510)",[room]);
  await db.query(`insert into rankings select m.lobby_id,m.user_id,c.id,
    row_number() over(partition by m.user_id order by c.id)
    from lobby_members m join candidates c using(lobby_id)
    where m.lobby_id=$1 and m.user_id not in ($2,$3)`,[room,host,guest]);
  assert.equal((await snapshot()).rankings.length,1024);
  await db.exec(`reset role; set test.uid='${host}'; set role authenticated`);
  assert.equal(await value('select count(*)::int from candidates'), 2);
  assert.equal(await value('select count(*)::int from results'), 1);
  for (const sql of ['select * from rankings','select vote_snapshot(null)','select publish_vote(null,null,null,null)',
    'select replace_ballot(null,null,null)','delete from candidates','update lobby_members set role=\'host\'']) {
    await assert.rejects(db.query(sql), /permission denied/);
  }
  await assert.rejects(db.query('select movie_private.transfer_host(null,null,null)'), /permission denied/);
  await db.exec('reset role');
  const replacement = crypto.randomUUID();
  await db.query("insert into lobby_members(lobby_id,user_id,role) values ($1,$2,'guest')",[room,replacement]);
  await assert.rejects(db.query('select movie_private.transfer_host($1,$2,$3)',[room,host,guest]), /Verify owner/);
  await db.query('select movie_private.transfer_host($1,$2,$3)',[room,host,replacement]);
  assert.equal(await value('select creator from lobbies where id=$1',[room]), replacement);
  assert.equal(await value('select count(*)::int from rankings where user_id=$1',[replacement]), 2);
  await db.exec('set role anon');
  await assert.rejects(db.query('select * from results'), /permission denied/);
});
