// soulsimulation/soulsimulation#11580: two houses with the same furniture, as an imported town has them.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { copySpace } from './space.mjs';
import { CHOICES_MOST, meantIds, saidWith, settle, sideOf, withId } from './which-one.mjs';

const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]].map((p) => p.map((v) => v * 1000));
/** A house 12 m wide at x, its bedroom to the west and its living room to the east, on two floors; a wardrobe in each. */
const house = (k, x, name) => [
  { id: `h-${k}0`, name, kind: 'eden:house', parent: 'w-1', pos: [x * 1e6, 0, 0] },
  ...[0, 1].flatMap((f) => [
    { id: `h-${k}${f}1`, name: `floor ${f}`, kind: 'eden:floor', parent: `h-${k}0`, level: f, pos: [0, f * 3e6, 0] },
    { id: `h-${k}${f}2`, name: f ? 'attic' : 'bedroom', kind: 'eden:room', parent: `h-${k}${f}1`, outline: box(0, 0, 6, 8) },
    { id: `h-${k}${f}3`, name: f ? 'loft' : 'living', kind: 'eden:room', parent: `h-${k}${f}1`, outline: box(6, 0, 6, 8) },
    { id: `h-${k}${f}4`, name: 'bedroom-wardrobe', kind: 'eden:wardrobe', parent: `h-${k}${f}1`, pos: [1e6, 0, 4e6] },
  ]),
  { id: `h-${k}9`, name: 'living-sofa', kind: 'eden:sofa', parent: `h-${k}01`, pos: [11e6, 0, 4e6] },
];
const nodes = () => [
  { id: 'w-1', name: 'ground 1', kind: 'eden:ground', parent: null },
  { id: 'w-2', name: 'North Side', kind: 'eden:place', parent: 'w-1', outline: box(-5, -5, 30, 30) },
  { id: 'w-3', name: 'Cat in Hat', kind: 'eden:sign', parent: 'w-1', pos: [0, 0, -9e6] },
  { id: 'w-4', name: 'old oak', kind: 'eden:tree', parent: 'w-1', pos: [3e6, 0, 20e6] },
  ...house(1, 0, 'Rosa\'s house'), ...house(2, 100, 'Tom\'s house'), ...house(3, 200, 'eden-house-3'),
];
const plan = copySpace(nodes());
const refusal = (f) => { try { f(); } catch (e) { return e; } return assert.fail('not refused'); };

test('a name with its place is taken as it is said', () => {
  const id = (s) => plan.find(s).id;
  assert.equal(id('living-sofa in Rosa\'s house'), 'h-19');
  assert.equal(id('the living-sofa in the eden-house-3'), 'h-39');
  assert.equal(id('bedroom-wardrobe in bedroom in Tom\'s house'), 'h-204', 'the room of that house');
  assert.equal(id('bedroom-wardrobe in attic, Tom\'s house'), 'h-214', 'as an answer writes a place');
  assert.equal(id('living-sofa in North Side'), 'h-19', 'a named area holds what stands inside its outline');
  assert.equal(id('living-sofa near 110,5'), 'h-29');
  assert.equal(id('Cat in Hat'), 'w-3', 'a whole name first, whatever words are in it');
  assert.equal(id('h-29'), 'h-29');
});

test('several fit: none is taken, and all of them are told', () => {
  for (const s of ['living-sofa', 'bedroom-wardrobe in Rosa\'s house', 'living-sofa near 60,4']) assert.equal(refusal(() => plan.find(s)).code, 'name-ambiguous', s);
  const near = refusal(() => plan.find('living-sofa near 60,4'));
  assert.deepEqual(near.some.map((r) => r.id), ['h-19', 'h-29', 'h-39'], 'from the spot said, nearest first');
  assert.equal(refusal(() => plan.find('living-sofa in Mia\'s house')).code, 'nothing-by-that-name');
  const no = refusal(() => plan.find('living-sofa in old oak'));
  assert.deepEqual([no.code, no.some[0].id], ['name-not-there', 'h-19']);
  assert.equal(plan.find('no such thing'), null);
  assert.equal(plan.find('no such thing in Rosa\'s house'), null);
});

test('an edit takes the one that is called so, and never guesses', async () => {
  const of = async (ops, relation) => { const meant = await meantIds({ ops, relation }, async () => plan); return { ops, relation, meant }; };
  const a = await of([{ op: 'move', node: 'living-sofa in Tom\'s house', in: 'attic in Tom\'s house' }], { near: 'old oak', facing: 'n', between: ['Cat in Hat', 'h-19'] });
  assert.deepEqual(a.ops, [{ op: 'move', node: 'h-29', in: 'h-212' }]);
  assert.deepEqual(a.relation, { near: 'w-4', facing: 'n', between: ['w-3', 'h-19'] });
  assert.deepEqual(a.meant[0], { asked: 'living-sofa in Tom\'s house', id: 'h-29' });
  await assert.rejects(of([{ op: 'remove', node: 'living-sofa' }]), { code: 'name-ambiguous' });
  await assert.rejects(of([{ op: 'remove', node: 'oak' }]), { code: 'name-ambiguous' }, 'a name that only holds the word is not taken for an edit');
  assert.equal(plan.find('oak').id, 'w-4', 'and is for a look');
  const batch = [{ op: 'place', name: 'table', in: 'w-1' }, { op: 'place', name: 'cup', in: 'table' }, { op: 'remove', node: 'gone-1' }];
  assert.deepEqual((await of(structuredClone(batch))).ops, batch, 'a batch\'s own names, and what nothing is called, stay');
  await meantIds({ ops: [{ op: 'remove', node: `${'0'.repeat(32)}-7` }], relation: null }, () => assert.fail('an id reads no plan'));
});

test('the refusal is the whole answer: nearest first, where each is, the command ready', async () => {
  const e = refusal(() => plan.find('bedroom-wardrobe')), asked = [];
  const ask = async (req) => { asked.push(req.op); return req.op === 'last-place' ? { ok: true, by: 'message', at: [200, 0] } : { ok: true, found: [{ id: req.words, in: `room of ${req.words}` }] }; };
  const a = await settle(e, ask, { words: ['move', 'bedroom-wardrobe', '--near', 'old oak'], prefix: 'souls god ' });
  assert.equal(a.choices.length, CHOICES_MOST);
  assert.deepEqual([a.choices[0].id, a.choices[0].where, a.choices[0].metres], ['h-304', 'room of h-304, west side', 4.1]);
  assert.deepEqual([a.more, a.nearest_to, a.try], [1, 'where your owner\'s last message points', 'souls god move h-304 --near "old oak"']);
  const old = await settle(e, async () => { throw new Error('unknown op'); }, { words: ['x'] });
  assert.deepEqual([old.choices[0], old.try, old.nearest_to], [{ id: 'h-104', name: 'bedroom-wardrobe', where: 'west side' }, undefined, undefined], 'a daemon from before: no order, no words, still the ids');
});

test('sides and words', () => {
  assert.deepEqual([[5, 0], [0, 5], [0, -5], [-5, -5], [0.2, 0]].map((p) => sideOf(p, [0, 0])), ['east side', 'south side', 'north side', 'north-west side', null]);
  assert.deepEqual(saidWith('cup in box in the kitchen').map((s) => [s.name, s.place]), [['cup', 'box in the kitchen'], ['cup in box', 'kitchen']]);
  assert.equal(withId(['batch', 'a.json'], 'sofa', 'h-1'), null);
});
