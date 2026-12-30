// soulsimulation/soulsimulation#9461: the revisions of a creator's own kind, on made-up names: which is newest by the
// world's own record, how one is written short, and what a piece of a hash can mean.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activityHelp } from '../help/activity.mjs';
import { freeSlot } from './free-slot.mjs';
import { byPiece, definitionsMade, inOrder, isFull, isPiece, lineageOf, madeAt, newestOf, newestOnly, recordOf, revisionOf, shortOf, thingOf, withNewest } from './revisions.mjs';
import { kindFacts } from './space.mjs';

const pin = (head) => `1220${head}${'0'.repeat(64 - head.length)}`;
const A = `yard:bench@${pin('e7377f79a7')}`, B = `yard:bench@${pin('b8a0d54e74')}`, C = `yard:bench@${pin('e7377f79ff')}`;
const HALL = `eden:hall@${pin('aa')}`, HALL2 = `eden:hall@${pin('bb')}`, OTHER = `yard:stool@${pin('cc')}`;
const WORLD = '1'.repeat(32), FORK = '2'.repeat(32), THIRD = '3'.repeat(32);
const at = (scope, counter) => ({ scope, counter });

test('a revision is written short, with as many letters as tell it apart, and read back', () => {
  const names = [A, B, C, OTHER];
  assert.equal(shortOf(B, names), 'yard:bench@b8a0d54e');
  assert.equal(shortOf(A, names), 'yard:bench@e7377f79a', 'one more letter, where eight are shared');
  assert.equal(shortOf(OTHER, names), 'yard:stool@cc000000');
  for (const n of names) assert.deepEqual(byPiece(names, shortOf(n, names)), [n], 'the short name means that one alone');
  assert.deepEqual(byPiece(names, 'yard:bench@e7377f79'), [A, C].sort(), 'a piece two share fits both');
  assert.deepEqual(byPiece(names, 'bench@b8'), [B], 'the bare name, and any length');
  assert.deepEqual(byPiece(names, 'yard:bench@1220b8a0'), [B], 'with the two bytes every hash starts with');
  assert.deepEqual(byPiece(names, 'yard:bench@ffff'), []);
  assert.deepEqual(byPiece(names, 'yard:stool@e7'), [], 'another name\'s hash is not this one\'s');
  assert.ok(isFull(A) && !isPiece(A) && isPiece('yard:bench@e7') && !isPiece('yard:bench') && !isPiece('yard:bench@Zz'));
});

test('of a kind the world pins twice, as a part of its rooms and as a thing, a plain name means the thing', () => {
  const kinds = { [HALL]: { owner: 'place' }, [HALL2]: { owner: 'thing' }, [OTHER]: { owner: 'thing' } };
  assert.equal(thingOf([HALL, HALL2], kinds), HALL2);
  assert.equal(thingOf([HALL2, HALL], kinds), HALL2, 'in any order');
  assert.equal(thingOf([HALL, HALL2], { [HALL]: { owner: 'thing' }, [HALL2]: { owner: 'thing' } }), null, 'two things of one name are still for the creator to choose from');
  assert.equal(thingOf([HALL, HALL2], { [HALL]: { owner: 'place' }, [HALL2]: { owner: 'place' } }), null);
  assert.equal(thingOf([HALL, OTHER], kinds), null, 'two names are not one kind');
});

test('newest is the last one the world pinned, by its record: the counter in one scope, a fork\'s own scope last', () => {
  // The hashes sort B, A; the world pinned A, then B, then C.
  const made = new Map([[A, at(WORLD, 65)], [B, at(WORLD, 70)], [C, at(WORLD, 91)]]);
  assert.deepEqual(inOrder([C, B, A], made, WORLD), [A, B, C]);
  const facts = { own: new Set([A, B, C, OTHER]), boot: [HALL], made, lineage: WORLD };
  assert.equal(newestOf([A, B, C], facts), C);
  assert.equal(newestOf([B, A], { ...facts, own: new Set([A, B]) }), B, 'not the order of the hashes');
  // A fork: A and B came with it (the first world's scope), C was defined in the fork, whose counters start again.
  const forked = new Map([[A, at(WORLD, 65)], [B, at(WORLD, 70)], [C, at(FORK, 3)]]);
  assert.deepEqual(inOrder([A, B, C], forked, FORK), [A, B, C]);
  assert.equal(newestOf([A, B, C], { ...facts, made: forked, lineage: FORK }), C);
  assert.equal(newestOf([A, B], { ...facts, made: forked, lineage: FORK }), B, 'what the fork came with keeps its order');
  // Not settled by the record: nothing is newest.
  assert.equal(inOrder([A, B, C], new Map([[A, at(WORLD, 65)], [B, at(THIRD, 2)], [C, at(FORK, 3)]]), FORK), null, 'two older scopes');
  assert.equal(inOrder([A, B], new Map([[A, at(WORLD, 65)]]), WORLD), null, 'one with no definition of its own');
  assert.equal(inOrder([A, B], new Map([[A, at(WORLD, 65)], [B, at(FORK, 1)]]), null), null, 'two scopes and no lineage known');
});

test('only a creator\'s own name in a namespace of its own: the library\'s names keep their rule', () => {
  const made = new Map([[A, at(WORLD, 65)], [B, at(WORLD, 70)], [HALL, at(WORLD, 71)], [HALL2, at(WORLD, 72)], [OTHER, at(WORLD, 73)]]);
  const facts = { own: new Set([A, B, HALL, HALL2, OTHER]), boot: [`eden:door@${pin('dd')}`], made, lineage: WORLD };
  assert.equal(newestOf([HALL, HALL2], facts), null, 'a namespace the world\'s header uses');
  assert.equal(newestOf([A, B], { ...facts, own: new Set([A]) }), null, 'one of them is not the creator\'s');
  assert.equal(newestOf([A, `barn:bench@${pin('ee')}`], { ...facts, own: new Set([A, `barn:bench@${pin('ee')}`]) }), null, 'a bare name that fits two kinds');
  assert.equal(newestOf([A, B], facts), B);
});

test('describe says a thing\'s revision, and the newer one where there is one', () => {
  const facts = { own: new Set([A, B, OTHER]), boot: [], made: new Map([[A, at(WORLD, 65)], [B, at(WORLD, 70)], [OTHER, at(WORLD, 73)]]), lineage: WORLD };
  assert.deepEqual(revisionOf(A, facts), { revision: 'yard:bench@e7377f79', newer: 'yard:bench@b8a0d54e' });
  assert.deepEqual(revisionOf(B, facts), { revision: 'yard:bench@b8a0d54e' });
  assert.deepEqual(revisionOf(OTHER, facts), { revision: 'yard:stool@cc000000' });
  assert.deepEqual(revisionOf(A, { ...facts, made: new Map() }), { revision: 'yard:bench@e7377f79' }, 'no order known: no newer is claimed');
});

test('a copy\'s version gives the world\'s lineage; a node\'s id where it was made', () => {
  assert.equal(lineageOf(`8450${WORLD}8250${WORLD}00011849`), WORLD);
  assert.equal(lineageOf(null), null);
  assert.deepEqual(madeAt(`${WORLD}-65`), at(WORLD, 65));
  assert.equal(madeAt('not an id'), null);
});

// Three revisions of one kind; the hashes sort B, A, C, the world pinned A, then B, then C, and a copy lists them so.
const crate = (mm, more = {}) => ({ kind: 'yard:bench', geometry: { bounds_mm: [mm, 500, mm] }, ...more });
const HELD = { [A]: crate(1000), [B]: crate(2000), [C]: crate(3000), 'eden:bench': { kind: 'eden:bench' }, [OTHER]: { kind: 'yard:stool' } };
const row = (full, counter, scope = WORLD) => ({ id: `${scope}-${counter}`, kind: 'souls:kind', text: [full] });
const factsOf = (rows, lineage = WORLD) => ({ made: definitionsMade(rows, new Set(Object.keys(HELD)), lineage), lineage });
const wide = (r) => r?.geometry?.bounds_mm[0];

test('the record a name means: its own by the full name or a piece of the hash, the newest by the plain name, however they are listed', () => {
  const rows = [row(A, 65), row(B, 70), row(C, 91), row(A, 95), { id: `${WORLD}-3`, kind: 'eden:bench', text: ['a bench'] }], facts = factsOf(rows);
  assert.deepEqual([...facts.made].map(([k, v]) => [k, v.counter]), [[A, 65], [B, 70], [C, 91]], 'where each was first pinned');
  for (const held of [HELD, Object.fromEntries(Object.entries(HELD).reverse())]) {
    assert.deepEqual([A, B, C, 'yard:bench@b8a0', 'yard:bench'].map((n) => wide(recordOf(held, n, facts))), [1000, 2000, 3000, 2000, 3000]);
    // what `place --scatter` and `--each` and the free spot after a refusal size a thing by, and `select`'s lean and fall, which no command offers yet
    const kinds = withNewest(held, () => facts);
    assert.deepEqual([A, B, C, 'yard:bench'].map((n) => wide(kindFacts(n, {}, kinds).entry)), [1000, 2000, 3000, 3000]);
    assert.deepEqual(Object.entries(newestOnly(held, facts)).filter(([, r]) => r.kind === 'yard:bench').map(([n]) => n), [C]);
  }
  assert.equal(recordOf(HELD, 'eden:bench@1220aa').kind, 'eden:bench', 'the library\'s, held by its plain name');
  assert.equal(recordOf(HELD, 'yard:lamp', facts), null);
  let asked = 0;
  const one = { [A]: HELD[A], [OTHER]: HELD[OTHER] };
  assert.equal(withNewest(one, () => { asked++; return facts; }), one);
  assert.equal(asked, 0, 'the order is read only where a name has several');
  // a fork's own come after those it was made with, whatever their counters
  assert.equal(wide(recordOf(HELD, 'yard:bench', factsOf([row(A, 65), row(C, 91), row(B, 12, FORK)], FORK))), 2000);
});

test('a slot is looked for among those of the thing\'s own revision', () => {
  const kinds = { [B]: { slots: { 1: ['thing'] } }, [A]: { slots: { 4: ['thing'] } }, [C]: { slots: {} } };
  assert.deepEqual(freeSlot(kinds, shortOf(A, [A, B, C]), [], 'eden:lamp'), { slot: 4 });
  assert.deepEqual(freeSlot(kinds, shortOf(B, [A, B, C]), [], 'eden:lamp'), { slot: 1 });
  assert.deepEqual(freeSlot(kinds, shortOf(C, [A, B, C]), [], 'eden:lamp'), { none: true });
});

test('a slot that takes several has room until it is full, by the record the home keeps', () => {
  const kinds = { 'eden:chest': { slots: { 1: ['body'], 2: ['thing'], 3: ['thing'] } } }, slot = (most) => ({ admits: 'thing', most }), book = 'eden:book';
  const records = { 'eden:chest': { slots: { front: { admits: 'body' }, inside: slot(3), lid: slot(undefined) } } };
  const asked = (held, r = records) => freeSlot(kinds, 'eden:chest', held, book, r);
  assert.deepEqual([asked([]), asked([2]), asked([2, 2]), asked([2, 2, 2])], [{ slot: 2 }, { slot: 2 }, { slot: 2 }, { slot: 3 }]);
  assert.deepEqual(asked([2, 2, 2, 3]), { tried: [{ slot: 1, not: 'admits body' }, { slot: 2, not: 'full (3)' }, { slot: 3, not: 'held' }] });
  // no record, or one of another make: one to a slot, as the copy alone can say
  for (const r of [null, {}, { 'eden:chest': { slots: { inside: slot(3) } } }]) assert.deepEqual(asked([2], r), { slot: 3 });
});

test('a how-to tells a kind defined more than once by its newest record, once', () => {
  const held = Object.fromEntries([[A, 'old'], [B, 'mid'], [C, 'new']].map(([full, card]) => [full, { kind: 'yard:bench', owner: 'thing', card: { text: 'card' }, text: { card }, forms: {} }]));
  const told = activityHelp('', 'bench', newestOnly(held, factsOf([row(A, 65), row(B, 70), row(C, 91)]))).howto;
  assert.deepEqual(told.map((h) => h.what), ['new']);
});
