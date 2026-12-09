// souls#7240: a seat another Soul is on its way to reads taken. The world reserves a seat when a Soul's sit is accepted,
// before its walk, and publishes it as a `souls:reserves` link from the body to the thing, owned by the thing and seen
// by everyone (sim `forms`, F3/#4575); the run's end takes it down. The copy keeps it on the thing's row (`claimed`),
// and a free place is one no body sits in and none is on its way to. Two Souls: Ada is walking to the near chair,
// so Bo, asking for a free seat, is given the far one.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { encode } from '../history/day.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { stateDefsOf, stateOf, stateWordsOf } from './state.mjs';
import { find } from './find.mjs';

const scope = Buffer.from('scope');
const id = (n) => [scope, n];
const text = (n) => `73636f7065-${n}`;
const kinds = {
  'eden:chair': { slots: { seat: { admits: 'body', posture: 'sit', most: 1 } } },
  'eden:bench': { slots: { left: { admits: 'body', posture: 'sit', most: 1 }, right: { admits: 'body', posture: 'sit', most: 1 } } },
};

/** A copy of `nodes` ({n, kind, parent, at, links: [[type, from, to]], kids}), the first the root, as replica keeps it. */
function copyOf(nodes) {
  const held = new Map(), hashes = new Map();
  const put = (x) => {
    const m = new Map([[1, id(x.n)], [2, x.kind]]);
    if (x.parent) m.set(3, id(x.parent));
    if (x.at) m.set(7, new Map([[2, x.at]]));
    if (x.links) m.set(9, x.links.map(([ty, a, b], k) => [id(900 + x.n * 10 + k), new Map([[1, ty], [2, [id(a), id(b)]]])]));
    m.set(10, (x.kids ?? []).map((k) => Buffer.from(hashes.get(k), 'hex')));
    const raw = encode(m), h = `1220${createHash('sha256').update(raw).digest('hex')}`;
    held.set(h, raw);
    hashes.set(x.n, h);
  };
  for (const x of [...nodes].reverse()) put(x);
  return { roots: () => JSON.stringify({ 0: hashes.get(nodes[0].n) }), record: (h) => held.get(h) };
}

const ada = { n: 10, kind: 'souls:body', parent: 1, at: [2e6, 0, 0], links: [['souls:body-of', 10, 100]] };
const bo = { n: 11, kind: 'souls:body', parent: 1, at: [0, 0, 0], links: [['souls:body-of', 11, 101]] };
const cy = { n: 12, kind: 'souls:body', parent: 22, links: [['souls:body-of', 12, 102]] };
const world = (claims) => copyOf([
  { n: 1, kind: 'eden:place', kids: [10, 11, 20, 21, 22] },
  ada, bo,
  { n: 20, kind: 'eden:chair', parent: 1, at: [4e6, 0, 0], ...(claims ? { links: [['souls:reserves', 10, 20]] } : {}) },
  { n: 21, kind: 'eden:chair', parent: 1, at: [30e6, 0, 0] },
  // Cy sits on the bench; a reservation still standing for a body already in its seat is counted once
  { n: 22, kind: 'eden:bench', parent: 1, at: [8e6, 0, 0], kids: [12], links: [['souls:reserves', 12, 22]] },
  cy,
]);
const freeChairs = (rows) => find(rows, 'chair', { kinds, state: 'free' }).found.map((f) => f.id);

test('souls#7240: two Souls: the chair Ada is walking to reads taken in the copy, and Bo is given the other', () => {
  const before = rowsOf(world(false));
  assert.deepEqual(freeChairs(before).sort(), [text(20), text(21)], 'no claim yet: both chairs free');
  const rows = rowsOf(world(true)), near = rows.get(text(20));
  assert.equal(near.claimed, 1, 'Ada on her way holds a claim on it');
  assert.equal(near.seated, undefined, 'nobody sits in it yet');
  assert.ok(!JSON.stringify(near).includes('claimed'), 'never printed');
  assert.deepEqual(freeChairs(rows), [text(21)], 'Bo asks for a free chair: the one Ada is walking to is left out');
  const s = stateOf(near, stateDefsOf(kinds['eden:chair']));
  assert.deepEqual(s, { free: { free: 0, of: 1, claimed: 1 } });
  assert.deepEqual(stateWordsOf(s), [{ word: 'taken', said: 'taken (all 1 places; 1 claimed by a Soul on the way)' }]);
});

test('souls#7240: a body in its seat that still holds a reservation is counted once', () => {
  const bench = rowsOf(world(true)).get(text(22));
  assert.equal(bench.seated, 1);
  assert.equal(bench.claimed, undefined);
  assert.deepEqual(stateOf(bench, stateDefsOf(kinds['eden:bench'])), { free: { free: 1, of: 2 } });
});
