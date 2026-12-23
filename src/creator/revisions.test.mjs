// soulsimulation/soulsimulation#9461: the revisions of a creator's own kind, on made-up names: which is newest by the
// world's own record, how one is written short, and what a piece of a hash can mean.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byPiece, inOrder, isFull, isPiece, lineageOf, madeAt, newestOf, revisionOf, shortOf } from './revisions.mjs';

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
