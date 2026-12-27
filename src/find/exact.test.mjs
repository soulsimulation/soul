// soulsimulation/soulsimulation#11396: a thing named exactly as it is shown is that thing; of several, the nearest that can be come to.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { sitByKind } from '../check/by-kind.mjs';
import { oneMatch } from '../check/wrong-form.mjs';
import { exactlyNamed, oneOfName } from './exact.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, ME = id(1);
const far = { 2: 9, 3: 4, 4: 1, 5: 2, 6: 3, 7: 5 };
const rows = new Map([
  { id: ME, kind: 'souls:body', soul: ME, name: 'Bench' },
  { id: id(2), kind: 'eden:bench', name: 'Bench' },
  { id: id(3), kind: 'eden:bench', name: 'Bench' },
  { id: id(4), kind: 'eden:kind', name: 'Bench' },
  { id: id(5), kind: 'eden:bench', name: 'Bench by the pond' },
  { id: id(6), kind: 'eden:sign', name: 'Bench' },
  { id: id(7), kind: 'eden:bench', name: 'b-17', page: 'The Long Seat' },
  { id: id(8), kind: 'eden:place', name: 'North field' },
].map((r) => [r.id, r]));
const metres = Object.assign((r) => far[r.id.split('-')[1]], { dir: () => 'NE' });
const ask = (words, can) => exactlyNamed(rows, words, { metres, self: ME, ...(can ? { can } : {}) });
const seat = (r) => r.kind === 'eden:bench', ids = (l) => l.map((r) => r.id);
/** `find`'s answer beside it: several fit the words equally. */
const ctx = { rows, kinds: { 'eden:bench': { forms: { sit: {}, take: {} } } }, me: rows.get(ME), extra: new Set(['walk', 'sit', 'lie', 'take']),
  findOne: (words, verb) => ({ found: [{ id: id(2), name: 'Bench', metres: 9, in: 'square' }, { id: id(3), name: 'Bench', metres: 4, in: 'square' }], tied: 2, exact: ask(words, verb ? seat : null) }) };

test('the whole name as it is shown, in any case, quoted or with its id after it; no part of a name, no kind record, not this Soul', () => {
  for (const w of ['Bench', ' bench ', '"Bench"']) assert.deepEqual(ids(ask(w)), [id(6), id(3), id(2)], w);
  assert.deepEqual(ids(ask(`Bench (${id(2)})`)), [id(2)], 'its id after it: that one, though others are nearer');
  assert.deepEqual(ids(ask(`Bench (${id(9)})`)), [], 'and no other in the place of one that is gone');
  assert.deepEqual(ids(ask('the long  seat')), [id(7)], 'the name the page shows');
  assert.deepEqual(ask('North field'), [{ id: id(8), name: 'North field' }], 'a place with no distance');
  for (const w of ['pond', '', 'Benches', id(2)]) assert.deepEqual(ask(w), [], w);
});

test('a sit and a walk take the nearest of the name and say that others bear it; what changes a thing still asks', () => {
  const sit = oneMatch('sit', 'Bench', ctx);
  assert.equal(sit.act, `sit:${id(3)}`);
  assert.deepEqual(sit.resolved, { words: 'Bench', id: id(3), name: 'Bench', metres: 4, dir: 'NE', in: 'square',
    same_name: `2 things here go by this name: this is the nearest, 4 m away; else ${id(2)}, 9 m away` });
  assert.equal(oneMatch('walk', 'Bench', ctx).act, `walk:${id(6)}`);
  assert.equal(oneMatch('take', 'Bench', ctx), null);
  assert.equal(oneMatch('sit', 'seat', ctx), null, 'a likeness of two is still no name');
  assert.deepEqual(oneOfName(ask('the long seat')), {}, 'alone: nothing more to say');
  assert.equal(oneOfName([{ id: id(8) }, { id: id(9) }]).same_name, `2 things here go by this name: this is one of them; else ${id(9)}`, 'no distance known: not called the nearest');
});

test('a name only the page shows is no kind of seat; a kind stays one', () => {
  const by = (w) => sitByKind(w, { rows, me: ME, ns: 'eden', shown: (n) => ask(n).length > 0 });
  rows.set(id(9), { id: id(9), kind: 'eden:room', name: 'hall' });
  rows.get(ME).parent = id(9);
  rows.get(id(7)).page = 'longseat';
  assert.equal(by('sit:longseat'), null);
  assert.match(by('sit:bench').this, /^eden:bench@/);
  assert.match(by('sit:pew').this, /^eden:pew@/);
});
