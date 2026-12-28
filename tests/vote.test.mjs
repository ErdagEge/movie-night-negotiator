import test from 'node:test';
import assert from 'node:assert/strict';
import { borda, completeBallots, reconcileOrder } from '../src/lib/vote/borda.ts';

const ids = ['a', 'b', 'c'];
const movies = ids.map(id => ({ id, title: id.toUpperCase() }));
const members = ['one', 'two'].map(user_id => ({ user_id }));
function ballot(user_id, order) {
  return [...order].map((candidate_id, i) => ({ user_id, candidate_id, position: i + 1 }));
}

test('polling preserves edits while dropping removed movies and adding new ones', () => {
  assert.deepEqual(reconcileOrder(['c', 'old', 'a', 'c'], ids), ['c', 'a', 'b']);
  assert.deepEqual(reconcileOrder(ids, []), []);
});

test('no winner without a complete member ballot', () => {
  for (const order of ['', 'ab', 'aba', 'abd', 'abca']) {
    assert.equal(borda(movies, members, ballot('one', order)), null);
  }
  assert.equal(borda(movies, members, ballot('guest', 'abc')), null);
  assert.equal(borda([], members, []), null);
});

test('duplicate or missing positions require a fresh save', () => {
  for (const position of [1, 2, 4]) {
    const rows = ballot('one', 'abc');
    rows[2].position = position;
    assert.equal(completeBallots(ids, members, rows).size, 0);
  }
});

test('only complete ballots contribute to the leaderboard and voter list', () => {
  const result = borda(movies, members, [...ballot('one', 'bac').reverse(), ...ballot('two', 'ca')]);
  assert.deepEqual(result.scores, { b: 3, a: 2, c: 1 });
  assert.equal(result.details.voters.length, 1);
  assert.deepEqual(result.details.voters[0].ranking, ['b', 'a', 'c']);
});

test('first-place counts beat ID order for tied points', () => {
  const result = borda(movies, members, [...ballot('one', 'bac'), ...ballot('two', 'cab')]);
  assert.equal(result.winner_candidate_id, 'b');
  assert.deepEqual(result.details.ranked_ids, ['b', 'c', 'a']);
  assert.deepEqual(result.details.candidates[0].histogram, [1, 0, 1]);
});
