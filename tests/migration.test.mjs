import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('atomic save validates membership and candidates, and rolls back failed inserts', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table lobbies (id text); insert into lobbies values ('room');
    create table results (lobby_id text);
    create table candidates (lobby_id text, id text);
    create table lobby_members (lobby_id text, user_id text);
    create table rankings (lobby_id text, user_id text, candidate_id text, position int);
    insert into lobby_members values ('room','one');
    insert into candidates values ('room','a'), ('room','b'), ('other','c');
  `);
  const sql = await readFile('supabase/migrations/202612280001_voting.sql', 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  const save = async (order, user = 'one') => (await db.query(
    "select replace_ballot('room', $1, $2) as status", [user, order]
  )).rows[0].status;
  assert.equal(await save(['a','b'], 'guest'), 'not_member');
  assert.equal(await save(['a','b']), 'saved');
  assert.equal(await save(['b','a']), 'saved');
  for (const order of [[], ['a'], ['a','a'], ['a','c']]) {
    assert.equal(await save(order), 'invalid_ballot');
  }
  await db.exec("alter table rankings add check (position != 1 or candidate_id != 'a')");
  await assert.rejects(save(['a','b']), /check constraint/);
  const { rows } = await db.query('select candidate_id from rankings order by position');
  assert.deepEqual(rows.map(row => row.candidate_id), ['b','a']);
});
