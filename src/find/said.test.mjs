// souls#6389: two ways a request that names the thing right was answered with nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { find, withWorldWords } from './find.mjs';

const kinds = { 'eden:quarry': { kind: 'eden:quarry', text: { card: 'A pit where stone was cut.' }, card: { text: 'card', category: 'building' } },
  'eden:old_wagon': { kind: 'eden:old_wagon', text: { card: 'A wagon.' }, card: { text: 'card', category: 'vehicle' } } };
const row = (id, name, kind, more = {}) => ({ id, name, kind, aliases: [], path: [], ...more });

test('a thing called by one word alone is found by that word and what it is, whatever its other names go on to say', () => {
  const rows = [row('q', 'The Quarry', 'eden:quarry', { aliases: ['quarry', 'quarry gate'] })];
  assert.equal(find(rows, 'the quarry building', { kinds }).found[0]?.id, 'q');
  const pond = [row('p', 'Hamlet Pond', 'eden:pond', { aliases: ['swimming pond'] })];
  assert.deepEqual(find(pond, 'the swimming pool', { kinds: { 'eden:pond': { kind: 'eden:pond', text: { card: 'x' }, card: { text: 'card', category: 'pool' } } } }).found, [], 'a pond is still no pool');
});
test('a clause\'s own words count before they are left out', () => {
  const rows = [row('a', 'wagon 1', 'eden:wagon'), row('b', 'wagon 2', 'eden:old_wagon', { what: 'It lost its wheels long ago.' })];
  assert.equal(find(rows, 'the wagon that lost wheels', { kinds }).found[0]?.id, 'b');
  assert.equal(find(rows.slice(0, 1), 'the wagon that lost wheels', { kinds }).found[0]?.id, 'a', 'no row holds them: the words before it');
});
test('a world\'s words for a one-off kind find its things, though the kind has no entry of its own', () => {
  const rows = [row('t', 'workshop table', 'mars:folding_table_3', { entry: 'eden:old_wagon' }), row('o', 'wagon 2', 'eden:old_wagon')];
  const said = withWorldWords(kinds, new Map([['mars:folding_table_3', ['trestle']]]));
  const got = find(rows, 'trestle', { kinds: said }).found;
  assert.deepEqual(got.map((r) => r.id), ['t']);
  assert.ok(got[0].why.includes('is: trestle'), JSON.stringify(got[0].why));
  assert.deepEqual(find(new Map(rows.map((r) => [r.id, r])), 'trestle', { kinds: said }).found.map((r) => r.id), ['t'], 'in an indexed copy too');
});
