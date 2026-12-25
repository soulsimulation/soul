// soulsimulation/soulsimulation#8853: what the world writes when a sit waits on a body standing still in its way, as
// this client reads it (make-way.mjs), with no world: the waiter's note on its sit, and the step aside of the body
// named in the way.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { encode } from 'cborg';
import { ASIDE_UM, asidePoint, asideWalks, makeWayKeeper, makeWayOf, makeWayStep, wayPlaceOf, wayWaitsOf } from './make-way.mjs';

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
  assert.deepEqual(makeWayOf(ev, [bo, boBody]), { waiter: adaBody, intent: 'i-9', thing: table, until: 123, place: null }, 'a world before soulsimulation#8941: no field 6');
  assert.equal(makeWayOf(ev, [ada, adaBody]), null, 'the waiter is not told to make way');
  assert.equal(makeWayOf(ev, ['s_cy', 'cy-body']), null, 'nor a third Soul nearby');
  // the ladder's: no thing
  assert.deepEqual(makeWayOf(told({ 1: adaBody, 2: 'o-1', 3: boBody }), [bo, boBody]), { waiter: adaBody, intent: 'o-1', thing: null, until: null, place: null });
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
  assert.deepEqual(step.walk, { target: null, points: [[1_000_000, 0, ASIDE_UM], [1_000_000, 0, -ASIDE_UM]] }, 'an older world: toward the thing, on the open ground');
  assert.deepEqual(step.note, { kind: 'make-way', who: adaBody, thing: table, what: 'stepped-aside', to_m: [1, 0.9],
    say: 'you stand still in the way of Ada, who waits to sit at "card table"; you step aside, out of the way' });
  done.add(step.key);
  assert.equal(makeWayStep(m, { ...opts, busy: false }), null, 'once per wait');
  const busy = makeWayStep(m, { ...opts, done: new Set(), busy: true });
  assert.equal(busy.walk, null);
  assert.equal(busy.held, true, 'busy: the wait is kept, its key not spent');
  assert.equal(busy.note.what, 'in-the-way');
  assert.match(busy.note.say, /you are busy with an act of your own, so you step aside once it ends$/);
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

// soulsimulation#8941: field 6, the place the waiter's line runs to, as the world writes it (a place to stand's value,
// `{1: node, 2: [x, y, z]}`), reaches the daemon as the hex of its encoding.
const deckScope = new Uint8Array(16).fill(0xcd), deck = 'cd'.repeat(16) + '-40';
const placeHex = (at, on = [deckScope, 40]) => Buffer.from(encode(new Map([[1, on], [2, at]]))).toString('hex');

test('soulsimulation#8941: field 6 is read as the place and its floor; anything else is no place', () => {
  assert.deepEqual(wayPlaceOf(placeHex([350_000, 465_000, -1_200_000])), { on: deck, at: [350_000, 465_000, -1_200_000] });
  const m = makeWayOf(told({ 1: adaBody, 2: 'i-9', 3: boBody, 4: table, 5: 123, 6: placeHex([1, 2, 3]) }), [bo, boBody]);
  assert.deepEqual(m.place, { on: deck, at: [1, 2, 3] });
  for (const v of [undefined, 7, 'zz', placeHex([1, 2]), Buffer.from(encode([1, 2])).toString('hex'), hex('words')]) assert.equal(wayPlaceOf(v), null, String(v));
});

// The issue's fault: at a long table the place is far off the thing's middle. A step off the line to the middle can
// leave the body within the world's 315 mm of the line to the place, still in the way; off the line to the place, never.
test('soulsimulation#8941: the step aside clears the line to the place, which a step off the line to the middle did not', () => {
  const near = (p, a, b) => { const [dx, dz] = [b[0] - a[0], b[2] - a[2]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[2]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[2] + t * dz)); };
  // a table 5 m long along x, its middle at the origin; the waiter's place near its east end; the waiter south-west
  const waiter = [-1_000_000, 0, 2_000_000], place = [2_400_000, 465_000, 600_000], middle = [0, 0, 0];
  const me = [700_000, 0, 1_300_000]; // standing still on the waiter's line to the place, half way
  assert.ok(near([me[0], me[2]], waiter, place) < 315_000, 'in the way');
  const old = asidePoint(waiter, me, middle), now = asidePoint(waiter, me, place);
  assert.ok(near(old, waiter, place) < 315_000, `toward the middle it stays in the way: ${near(old, waiter, place)}`);
  assert.ok(near(now, waiter, place) >= ASIDE_UM - 1, `toward the place it is clear: ${near(now, waiter, place)}`);
  const other = asidePoint(waiter, me, place, true);
  assert.ok(near(other, waiter, place) >= ASIDE_UM - 1, 'the other side is as clear');
  assert.ok((other[0] - me[0]) * (now[0] - me[0]) + (other[1] - me[2]) * (now[1] - me[2]) < 0, 'and across the line');
});

test('soulsimulation#8941: on a raised floor the step aside is a walk on that floor, in its frame, at the body\'s height', () => {
  // A deck 1.6 m up, turned a quarter about y: both bodies stand on it (their rows' parent), their pos in its frame.
  const rows = new Map([
    [deck, { id: deck, pos: [5_000_000, 1_600_000, -3_000_000], rot: [Math.SQRT1_2 * 2 ** 30, 0, Math.SQRT1_2 * 2 ** 30, 0] }],
    [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }],
    [boBody, { id: boBody, parent: deck, pos: [1_000_000, 0, 50_000] }],
    [table, { id: table, parent: deck, pos: [2_500_000, 0, 1_500_000] }],
  ]);
  const m = makeWayOf(told({ 1: adaBody, 2: 'i-9', 3: boBody, 4: table, 5: 123, 6: placeHex([2_000_000, 465_000, 0]) }), [bo, boBody]);
  const zone = { [adaBody]: [5_000_000, 1_600_000, -3_000_000], [boBody]: [5_050_000, 1_600_000, -4_000_000], [table]: [6_500_000, 1_600_000, -5_500_000] };
  const w = asideWalks(m, { me: boBody, at: (id) => zone[id] ?? null, row: (id) => rows.get(id) ?? null });
  assert.equal(w.target, deck, 'a walk on the deck, not the open ground');
  assert.deepEqual(w.points, [[1_000_000, 0, ASIDE_UM], [1_000_000, 0, -ASIDE_UM]], 'off the line to the place, in the deck\'s frame, at the body\'s own height');
  // Its rows not on the place's floor (a copy behind): as before, in the zone's frame toward the thing
  const behind = asideWalks(m, { me: boBody, at: (id) => zone[id] ?? null, row: (id) => (id === boBody ? { ...rows.get(id), parent: 'elsewhere' } : rows.get(id)) });
  assert.equal(behind.target, null);
  // A world before soulsimulation#8941 (no field 6): today's walk, unchanged
  const old = asideWalks({ ...m, place: null }, { me: boBody, at: (id) => zone[id] ?? null, row: (id) => rows.get(id) ?? null });
  assert.deepEqual(old, { target: null, points: [false, true].map((o) => { const [x, z] = asidePoint(zone[adaBody], zone[boBody], zone[table], o); return [x, 0, z]; }) });
});

test('soulsimulation#8941: busy, the step aside waits for the Soul\'s own act to end; a refused one tries the other side once', () => {
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 0] }]]);
  const sent = [], notes = [];
  let clock = 100, next = 50, refuse = false;
  const keeper = makeWayKeeper({ send: (target, point) => { if (refuse) throw new Error('down'); sent.push({ target, point }); return next++; }, note: (n) => notes.push(n), now: () => clock });
  const ctx = (busy) => ({ me: boBody, busy, at: () => null, row: (id) => rows.get(id) ?? null, nameOf: (id) => id });
  const m = makeWayOf(told({ 1: adaBody, 2: 'i-9', 3: boBody, 4: table, 5: 1_000, 6: placeHex([2_000_000, 465_000, 0]) }), [bo, boBody]);
  keeper.told(m, ctx(true));
  assert.equal(sent.length, 0, 'busy: no walk');
  assert.deepEqual(keeper.held().kept, [`${adaBody}/i-9`], 'the wait is kept');
  keeper.idle(ctx(true));
  assert.equal(sent.length, 0, 'still busy');
  keeper.idle(ctx(false));
  assert.deepEqual(sent, [{ target: deck, point: [1_000_000, 1_600_000, ASIDE_UM] }], 'idle: one step aside, on the deck');
  assert.equal(notes.length, 2, 'said once while it waited, once when it stepped');
  keeper.told(m, ctx(false));
  assert.equal(sent.length, 1, 'once per wait');
  keeper.answered(50, 3);
  assert.equal(sent.length, 1, 'accepted: nothing new');
  keeper.answered(50, 2, 'walk.blocked');
  assert.deepEqual(sent[1], { target: deck, point: [1_000_000, 1_600_000, -ASIDE_UM] }, 'refused: the other side');
  assert.match(notes.at(-1).say, /refused \(walk\.blocked\), so you step aside on the other side$/);
  keeper.answered(51, 2, 'walk.blocked');
  assert.equal(sent.length, 2, 'the other side once only');
  assert.match(notes.at(-1).say, /refused on both sides \(walk\.blocked\), so you stay$/);
  keeper.answered(51, 2);
  assert.equal(notes.length, 4);
  // A wait whose until passed while the Soul was busy is let go, no walk
  const late = makeWayOf(told({ 1: adaBody, 2: 'i-10', 3: boBody, 4: table, 5: 1_000, 6: placeHex([2_000_000, 465_000, 0]) }), [bo, boBody]);
  keeper.told(late, ctx(true));
  clock = 1_000;
  keeper.idle(ctx(false));
  assert.equal(sent.length, 2, 'past its until: no walk');
  assert.deepEqual(keeper.held(), { kept: [], walks: [] });
  // A done walk ends it; a send that fails says so and stays
  refuse = true;
  const third = makeWayOf(told({ 1: adaBody, 2: 'i-11', 3: boBody, 4: table, 5: 9_000, 6: placeHex([2_000_000, 465_000, 0]) }), [bo, boBody]);
  keeper.told(third, ctx(false));
  assert.match(notes.at(-1).say, /could not be sent, so you stay$/);
});

// soulsimulation#8941, from the review of soul#429: a wait kept while the Soul was busy is stepped aside from at the next
// idle only if the body still stands in it; the other side is never tried after the walk was replaced or left, or while
// another act is going; and what is kept is bounded.
const keeperOn = (rows) => {
  const sent = [], notes = [];
  let next = 50;
  const keeper = makeWayKeeper({ send: (target, point) => { sent.push({ target, point }); return next++; }, note: (n) => notes.push(n), now: () => 100 });
  const ctx = (busy, at = () => null) => ({ me: boBody, busy, at, row: (id) => rows.get(id) ?? null, nameOf: (id) => id });
  return { keeper, sent, notes, ctx };
};
const waitOn = (intent, six = placeHex([2_000_000, 465_000, 0])) =>
  makeWayOf(told({ 1: adaBody, 2: intent, 3: boBody, 4: table, 5: 1_000, ...(six ? { 6: six } : {}) }), [bo, boBody]);

test('soulsimulation#8941: a kept wait is let go silently once its owner has sat the body down, or it has left the line', () => {
  const chair = 'ab'.repeat(16) + '-90';
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 0] }]]);
  const { keeper, sent, notes, ctx } = keeperOn(rows);
  keeper.told(waitOn('i-1'), ctx(true));
  // its owner sits it down meanwhile: its row's parent is the chair now
  rows.set(boBody, { id: boBody, parent: chair, pos: [0, 450_000, 0] });
  keeper.idle(ctx(false));
  assert.equal(sent.length, 0, 'seated: no walk, so it is not stood up');
  assert.equal(notes.length, 1, 'only the note of when it was kept: let go silently');
  assert.deepEqual(keeper.held().kept, [], 'and not kept');
  keeper.told(waitOn('i-1'), ctx(false));
  assert.equal(sent.length, 0, 'its key spent: the same wait is not answered again');
  // walked 1.2 m off the waiter's line on the same floor
  rows.set(boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 1_200_000] });
  keeper.told(waitOn('i-2'), ctx(true));
  keeper.idle(ctx(false));
  assert.equal(sent.length, 0, 'off the line: no walk');
  // the control: still on the floor and on the line, it steps aside
  rows.set(boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 100_000] });
  keeper.told(waitOn('i-3'), ctx(true));
  keeper.idle(ctx(false));
  assert.equal(sent.length, 1, 'still in the way: one step aside');
});

test('soulsimulation#8941: without field 6 a kept wait steps aside only on the floor it was told on, near the line to the thing', () => {
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 0, 0] }]]);
  const zone = { [adaBody]: [0, 0, 0], [boBody]: [1_000_000, 0, 100_000], [table]: [2_500_000, 0, 0] };
  const at = (id) => zone[id] ?? null;
  const { keeper, sent, ctx } = keeperOn(rows);
  keeper.told(waitOn('i-1', null), ctx(true, at));
  rows.set(boBody, { id: boBody, parent: 'ab'.repeat(16) + '-90', pos: [0, 0, 0] });
  keeper.idle(ctx(false, at));
  assert.equal(sent.length, 0, 'on another parent (seated): no walk');
  rows.set(boBody, { id: boBody, parent: deck, pos: [1_000_000, 0, 0] });
  keeper.told(waitOn('i-2', null), ctx(true, at));
  keeper.idle(ctx(false, at));
  assert.equal(sent.length, 1, 'on the same floor, on the line: one step aside');
});

test('soulsimulation#8941: a step aside replaced, left, or refused while another act goes never tries the other side', () => {
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 0] }]]);
  const { keeper, sent, notes, ctx } = keeperOn(rows);
  for (const [k, reason] of [[1, 'claim-taken'], [2, 'souls:left']]) {
    keeper.told(waitOn(`i-${k}`), ctx(false));
    keeper.answered(sent.length + 49, 2, reason, ctx(false));
    assert.equal(sent.length, k, `${reason}: no other side`);
    assert.match(notes.at(-1).say, new RegExp(`ended \\(${reason}\\), so you stay$`));
  }
  keeper.told(waitOn('i-3'), ctx(false));
  keeper.answered(52, 2, 'walk.blocked', ctx(true));
  assert.equal(sent.length, 3, 'another act going: no other side');
  assert.match(notes.at(-1).say, /an act of yours is going, so you stay$/);
  // the control: refused while nothing else goes, the other side once
  keeper.told(waitOn('i-4'), ctx(false));
  keeper.answered(53, 2, 'walk.blocked', ctx(false));
  assert.equal(sent.length, 5, 'the other side');
});

test('soulsimulation#8941: at most 64 waits are kept while busy, the oldest let go', () => {
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 1_600_000, 0] }]]);
  const { keeper, ctx } = keeperOn(rows);
  for (let k = 0; k < 70; k++) keeper.told(waitOn(`i-${k}`), ctx(true));
  const kept = keeper.held().kept;
  assert.equal(kept.length, 64);
  assert.equal(kept[0], `${adaBody}/i-6`, 'the six oldest let go');
});

test('soulsimulation#8941: with no place and no thing position, a kept wait steps aside only if the body has not moved since', () => {
  const ground = 'ab'.repeat(16) + '-1';
  const rows = new Map([[ground, { id: ground }], [adaBody, { id: adaBody, parent: ground, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: ground, pos: [1_000_000, 0, 0] }]]);
  // the copy knows where the two bodies are, not the thing
  const zone = { [adaBody]: [0, 0, 0], [boBody]: [1_000_000, 0, 0] };
  const at = (id) => zone[id] ?? null;
  const { keeper, sent, notes, ctx } = keeperOn(rows);
  keeper.told(waitOn('i-1', null), ctx(true, at));
  zone[boBody] = [31_000_000, 0, 0]; // its owner walked it 30 m off on the same ground
  keeper.idle(ctx(false, at));
  assert.equal(sent.length, 0, 'moved 30 m since: no walk');
  assert.equal(notes.length, 1, 'let go silently');
  // the control: told, then still where it stood (100 mm off), it steps aside
  zone[boBody] = [1_000_000, 0, 0];
  keeper.told(waitOn('i-2', null), ctx(true, at));
  zone[boBody] = [1_100_000, 0, 0];
  keeper.idle(ctx(false, at));
  assert.equal(sent.length, 1, 'not moved: one step aside');
});

// soulsimulation#8995: a queue's head waiting at its line's head on a body standing still in its way tells it by the same
// event, now with 5 (its order's expiry) and 6 (the seat's place): the body steps off the line to that place. Without
// them (the head's old form, fields 1 to 4) it read as the ladder's and stayed, though nobody clears that way.
test('soulsimulation#8995: a queue head\'s make-way with its until and place is stepped aside from, off the line to the place', () => {
  const pos = { [adaBody]: [0, 0, 0], [boBody]: [1_000_000, 0, 0], [table]: [5_000_000, 0, 3_000_000] };
  const opts = { me: boBody, done: new Set(), busy: false, at: (id) => pos[id] ?? null, row: (id) => (pos[id] && id !== table ? { parent: deck, pos: pos[id] } : null), nameOf: (id) => (id === adaBody ? 'Ada' : id) };
  const old = makeWayStep(makeWayOf(told({ 1: adaBody, 2: 'o-1', 3: boBody, 4: table }), [bo, boBody]), opts);
  assert.equal(old.walk, null, 'the old form: no step aside');
  const m = makeWayOf(told({ 1: adaBody, 2: 'o-1', 3: boBody, 4: table, 5: 180_000_000, 6: placeHex([2_000_000, 0, 0]) }), [bo, boBody]);
  assert.equal(m.until, 180_000_000);
  assert.deepEqual(m.place, { on: deck, at: [2_000_000, 0, 0] });
  const step = makeWayStep(m, opts);
  assert.ok(step.walk, 'it steps aside');
  assert.equal(step.note.what, 'stepped-aside');
  // off the line from the waiter to the place (along x here), not to the thing's middle
  assert.equal(step.walk.target, deck, 'on the place\'s floor');
  for (const p of step.walk.points) assert.ok(Math.abs(p[2]) >= ASIDE_UM - 1, `clear of the line: ${p}`);
});

// soulsimulation#9020: a step aside kept while busy for a queue head's wait is let go when that head's order ends
// (`souls:order-ended`, its field 1 the order the make-way's field 2 names), not kept until the old order's expiry.
test('soulsimulation#9020: a kept wait for a queue head is let go, silently, when the head\'s order ends', () => {
  const rows = new Map([[deck, { id: deck }], [adaBody, { id: adaBody, parent: deck, pos: [0, 0, 0] }], [boBody, { id: boBody, parent: deck, pos: [1_000_000, 465_000, 0] }]]);
  const { keeper, sent, notes, ctx } = keeperOn(rows);
  keeper.told(waitOn('o-1'), ctx(true));
  keeper.told(waitOn('o-2'), ctx(true));
  assert.deepEqual(keeper.held().kept, [`${adaBody}/o-1`, `${adaBody}/o-2`]);
  keeper.ended('o-1');
  keeper.ended(null);
  keeper.ended('o-9');
  assert.deepEqual(keeper.held().kept, [`${adaBody}/o-2`], 'only the ended order\'s wait is let go');
  const before = notes.length;
  keeper.idle(ctx(false));
  assert.equal(sent.length, 1, 'the other wait, still kept, is stepped aside from');
  assert.equal(notes.length, before + 1, 'the ended one says nothing');
  // told again for the ended order (a late copy of the entry): its key is spent, so nothing is sent
  keeper.told(waitOn('o-1'), ctx(false));
  assert.equal(sent.length, 1, 'no step aside for an order that ended');
});
