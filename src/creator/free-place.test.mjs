// soulsimulation/soulsimulation#11484: the one rule for a spot that is taken. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asideSaid, freeIn, heldSaid, stepAside, TAKEN } from './free-place.mjs';

const op = (more = {}) => ({ op: 'place', name: 1, kind: 'eden:bench', in: '1-1', at: [3000, 0, 4000], ...more });
const no = (x, z, more = {}) => ({ ok: false, code: 'edit.overlaps-thing', op: 0, detail: `it would stand through a table; free spot: (${x}, 0.0, ${z})`, ...more });
const ground = { parent: '1-1' }, room = { parent: '1-5', indoors: true };

test('the free spot is the world\'s fact, else its words', () => {
  assert.deepEqual(freeIn(no(4.2, 4)), { at: [4200, 0, 4000] });
  assert.deepEqual(freeIn({ free: { op: 0, in: '1-1', atUm: [4.2e6, 0, -4e6] }, detail: 'free spot: (9, 0, 9)' }), { parent: '1-1', at: [4200, 0, -4000] });
  assert.equal(freeIn({ free: { op: 0, atUm: [0, 0, 0] } }).parent, null, 'the open ground');
  for (const none of [{}, null, { detail: 'no room at all' }, { free: { op: 0 } }]) assert.equal(freeIn(none), null);
});

test('up to 2 m on the open ground, 0.5 m in a room or by the thing it was put beside', () => {
  assert.deepEqual(stepAside(op(), no(5, 4), ground), { to: [5000, 0, 4000], by_mm: 2000 });
  assert.match(stepAside(op(), no(5.1, 4), ground).no, /2\.1 m away/);
  for (const where of [room, { ...ground, close: true }]) {
    assert.deepEqual(stepAside(op(), no(3.5, 4), where), { to: [3500, 0, 4000], by_mm: 500 });
    assert.match(stepAside(op(), no(3.6, 4), where).no, /0\.6 m away/);
  }
});

test('never into another parent, to another height in a room, or where the guard says no', () => {
  assert.match(stepAside(op(), { ...no(3.2, 4), free: { op: 0, in: '1-9', atUm: [3.2e6, 0, 4e6] } }, room).no, /not in the same place/);
  const out = { ...no(3.2, 4), free: { op: 0, atUm: [3.2e6, 0, 4e6] } };
  assert.match(stepAside(op(), out, room).no, /not in the same place/, 'a room\'s thing is not put out on the ground');
  assert.equal(stepAside(op(), out, ground).by_mm, 200);
  assert.match(stepAside(op(), no(3.2, 4, { detail: 'free spot: (3.2, 0.8, 4)' }), room).no, /another height/);
  assert.equal(stepAside(op(), no(3.2, 4, { detail: 'free spot: (3.2, 0.8, 4)' }), ground).by_mm, 200, 'the ground rises');
  for (const [why, words] of [['road', /on a way/], ['door', /before a door/], ['water', /in water/], ['room', /out of its room/]]) {
    const asked = [], step = stepAside(op(), no(4, 4), { ...ground, guard: (to) => { asked.push(to); return why; } });
    assert.match(step.no, words);
    assert.deepEqual(asked, [[4000, 0, 4000]]);
  }
});

test('a move too; not one in a slot, one refused for something else, or one the world names no spot for', () => {
  assert.ok(stepAside(op({ op: 'move', node: '1-7' }), no(4, 4), ground).to);
  assert.equal(stepAside(op({ slot: 2 }), no(4, 4), ground), null);
  assert.equal(stepAside(op({ at: undefined }), no(4, 4), ground), null);
  assert.equal(stepAside(op(), no(4, 4, { detail: 'nothing free near by' }), ground), null);
  for (const code of ['edit.claimed', 'edit.outside-claim', 'edit.off-ground', 'edit.child-not-admitted']) assert.ok(!TAKEN.has(code) && stepAside(op(), no(4, 4, { code }), ground) === null, code);
  assert.equal(stepAside(op(), { ok: true }, ground), null);
});

test('the words: both spots when it stepped aside, the reason when it did not', () => {
  assert.equal(asideSaid([3000, 0, 4000], { to: [3420, 0, 4000], by_mm: 420 }, 'the bench'), 'the bench stands at 3.42,4, 0.42 m from 3,4, which is taken (--exact refuses instead)');
  assert.equal(heldSaid('taken', { to: [1, 0, 1], no: 'it is on a way' }), 'taken. Not taken by itself: it is on a way');
  assert.equal(heldSaid('taken', null), 'taken');
});
