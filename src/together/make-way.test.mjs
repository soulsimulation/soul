// soulsimulation/soulsimulation#8853: what the world writes when a sit waits on a body standing still in its way, as
// this client reads it (make-way.mjs), with no world: the waiter's note on its sit, and the step aside of the body
// named in the way.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ASIDE_UM, asidePoint, makeWayOf, makeWayStep, wayWaitsOf } from './make-way.mjs';

const ada = 's_ada', bo = 's_bo', boBody = 'ab'.repeat(16) + '-7', adaBody = 'ab'.repeat(16) + '-5', table = 'ab'.repeat(16) + '-81';
// words as the daemon's entry JSON gives bytes: the hex of their CBOR encoding (a byte string, under 256 bytes here)
const hex = (s) => Buffer.from([0x58, Buffer.byteLength(s), ...Buffer.from(s)]).toString('hex');
// The world's event as worldd writes it (`unstick::in_way`), on the waiter's node: 1 the one who waits, 2 its intent,
// 3 the still body, 4 the thing, 5 until; the stalled-walk ladder's has fields 1 to 3.
const told = (fields) => ({ name: 'souls:make-way', fields });
const waitWords = 'card table: Bo stands in the way and is told so; your sit waits, at most 60 s, and starts by itself once the way is clear';

test('soulsimulation#8853: the waiter reads its sit\'s wait and its words; nobody else does', () => {
  const ev = { name: 'souls:place-way-waits', fields: { 1: adaBody, 8: hex(waitWords) } };
  assert.deepEqual(wayWaitsOf(ev, [ada, adaBody]), { words: waitWords });
  assert.equal(wayWaitsOf(ev, [bo, boBody]), null);
  assert.equal(wayWaitsOf({ name: 'souls:way-out-blocked', fields: { 1: adaBody } }, [ada, adaBody]), null);
});

test('soulsimulation#8853: the body named in the way reads souls:make-way written on the waiter\'s node; the waiter does not', () => {
  const ev = told({ 1: adaBody, 2: 'i-9', 3: boBody, 4: table, 5: 123 });
  assert.deepEqual(makeWayOf(ev, [bo, boBody]), { waiter: adaBody, intent: 'i-9', thing: table, until: 123 });
  assert.equal(makeWayOf(ev, [ada, adaBody]), null, 'the waiter is not told to make way');
  assert.equal(makeWayOf(ev, ['s_cy', 'cy-body']), null, 'nor a third Soul nearby');
  // the ladder's: no thing
  assert.deepEqual(makeWayOf(told({ 1: adaBody, 2: 'o-1', 3: boBody }), [bo, boBody]), { waiter: adaBody, intent: 'o-1', thing: null, until: null });
});

test('soulsimulation#8853: the step aside ends off the line from the waiter to the thing, on the side the body stands', () => {
  // the waiter 2 m west of the table, the body on the line 1 m in front of the table: it steps 0.9 m off, north or south
  const waiter = [0, 0, 0], thing = [2_000_000, 0, 0];
  assert.deepEqual(asidePoint(waiter, [1_000_000, 0, 0], thing), [1_000_000, ASIDE_UM]);
  assert.deepEqual(asidePoint(waiter, [1_000_000, 0, -200_000], thing), [1_000_000, -ASIDE_UM], 'on the side it already stands');
  // already near that far off: it still moves clear of where it stood
  assert.deepEqual(asidePoint(waiter, [1_000_000, 0, 800_000], thing), [1_000_000, 1_200_000]);
  assert.equal(asidePoint(waiter, waiter, waiter), null);
});

test('soulsimulation#8853: told it stands in the way, an idle Soul steps aside once and its log says why; a busy one stays', () => {
  const pos = { [adaBody]: [0, 0, 0], [boBody]: [1_000_000, 0, 0], [table]: [2_000_000, 0, 0] };
  const m = makeWayOf(told({ 1: adaBody, 2: 'i-9', 3: boBody, 4: table, 5: 123 }), [bo, boBody]);
  const done = new Set(), opts = { me: boBody, done, at: (id) => pos[id] ?? null, nameOf: (id) => (id === adaBody ? 'Ada' : id === table ? 'card table' : id) };
  const step = makeWayStep(m, { ...opts, busy: false });
  assert.deepEqual(step.walk, [1_000_000, ASIDE_UM]);
  assert.deepEqual(step.note, { kind: 'make-way', who: adaBody, thing: table, what: 'stepped-aside', to_m: [1, 0.9],
    say: 'you stand still in the way of Ada, who waits to sit at card table; you step aside, out of the way' });
  done.add(step.key);
  assert.equal(makeWayStep(m, { ...opts, busy: false }), null, 'once per wait');
  const busy = makeWayStep(m, { ...opts, done: new Set(), busy: true });
  assert.equal(busy.walk, null);
  assert.equal(busy.note.what, 'in-the-way');
  assert.match(busy.note.say, /you are busy with an act of your own, so you stay$/);
});

// The stalled-walk ladder writes souls:make-way with fields 1 to 3 in every world today and clears that way itself: the
// body it names is told so in its log, and never walks for it.
test('soulsimulation#8853: the stalled-walk ladder\'s make-way (no until) is shown in the log, with no step aside', () => {
  const pos = { [adaBody]: [0, 0, 0], [boBody]: [1_000_000, 0, 0] };
  const m = makeWayOf(told({ 1: adaBody, 2: 'o-1', 3: boBody }), [bo, boBody]);
  const ladder = makeWayStep(m, { me: boBody, done: new Set(), busy: false, at: (id) => pos[id] ?? null, nameOf: (id) => (id === adaBody ? 'Ada' : id) });
  assert.equal(ladder.walk, null, 'no walk');
  assert.deepEqual(ladder.note, { kind: 'make-way', who: adaBody, what: 'in-the-way', say: 'you stand still in the way of Ada; the world clears that way itself, so you stay' });
});
