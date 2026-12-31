// soulsimulation/soulsimulation#11484: more than one edit holds, and many of which some do not fit. No world, no daemon.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildNamed, checkedInParts, isMany, leftSaid, mostOf, partsOf, placeWhatFits, sendParts, splits, tooMany, withoutThoseAlong } from './many-edits.mjs';

const place = (name, more = {}) => ({ op: 'place', name, kind: 'eden:cup', in: '1-1', at: [name * 1000, 0, 0], ...more });
const many = (n) => Array.from({ length: n }, (_, k) => place(k + 1));
/** A world that gives each place an id, or refuses the operation `no(op)` picks. */
function worldOf(no = () => null) {
  const sent = [];
  let id = 100;
  return { sent, send: async (r) => {
    sent.push(r);
    const at = r.ops.findIndex((o) => no(o));
    return at < 0 ? { ok: true, sequence: sent.length, names: Object.fromEntries(r.ops.filter((o) => o.name).map((o) => [o.name, `1-${++id}`])) } : { ok: false, code: 'edit.overlaps-thing', op: at, detail: no(r.ops[at]) };
  } };
}

test('a long list goes as parts, a thing taken away with what takes its place, and what refers to what is not known does not', () => {
  assert.deepEqual(partsOf(many(600)).map((p) => [p.from, p.ops.length]), [[0, 256], [256, 256], [512, 88]]);
  const swap = many(3).flatMap((p, k) => [{ op: 'remove', node: `1-${k}` }, p]);
  assert.deepEqual(partsOf(swap, 3).map((p) => p.ops.map((o) => o.op)), [['remove', 'place'], ['remove', 'place'], ['remove', 'place']]);
  assert.equal(splits(many(300)), true);
  for (const o of [{ op: 'define', name: 1, entry: '{}' }, place(1, { kind: { defined: 1 } }), place(1, { joins: ['1-2'] }), { op: 'link' }, { op: 'set', node: '1-1', field: 9, value: { node: 3 } }]) assert.equal(splits([...many(300), o]), false, JSON.stringify(o));
  assert.equal(splits(many(2049)), false);
  assert.deepEqual([tooMany({ ops: many(256) }), tooMany({ ops: many(257) }), tooMany({ ops: many(257), whole: true }), tooMany({ ops: many(20), most: 10 })], [false, true, false, true]);
});

test('the parts are steps of one build; a thing in one an earlier part made is put in it by its id', async () => {
  const w = worldOf(), a = await sendParts([...many(256), place(257, { in: 1, support: { which: 1, node: 2, height: 0 } }), { op: 'set', node: 257, field: 4, value: { words: 'x' } }], w.send);
  assert.deepEqual([a.ok, a.edits, Object.keys(a.names).length, a.names[257]], [true, 2, 257, '1-357']);
  assert.deepEqual([w.sent[1].ops[0].in, w.sent[1].ops[0].support.node, w.sent[1].ops[1].node], ['1-101', '1-102', 257]);
  assert.ok(w.sent[0].build && w.sent.every((r) => r.build === a.build), 'one build');
  assert.equal(a.undo, `undo --build ${a.build}`);
  const own = worldOf(), b = await sendParts(many(300), own.send, { build: 'barn', step: 'floor' });
  assert.deepEqual([own.sent.map((r) => [r.build, r.step]), b.undo], [[['barn', 'floor'], ['barn', 'floor']], 'undo, 2 times'], 'the rest of that build is not to go too');
  // kept as one (soulsimulation/soulsimulation#12198): one undo takes them, also what stands of one refused part of the way
  const put = (n, more = {}) => sendParts(many(600), worldOf((o) => (o.name === n ? 'a wall' : null)).send, { build: 'barn', step: 'floor', keep: async () => true, ...more });
  assert.equal((await put(0)).undo, 'undo');
  const some = await put(600);
  assert.deepEqual([some.undo, some.detail], ['undo', 'a wall. The first 512 of 600 operations are made, 2 edits: `undo` takes them back']);
  // of the one nobody answered it is not known whether it is the newest
  let k = 0;
  const lost = await sendParts(many(600), async (r) => (++k === 3 ? { ok: false, code: 'edit.unanswered' } : { ok: true, names: {}, build: r.build }), { build: 'barn', step: 'floor', keep: async () => true });
  assert.match(lost.detail, /2 edits: `undo --list` shows which stand, each to be taken back by its number; of the next 88 nobody knows/);
});

test('#11583: what each part says of its things is said of all, and so are the counts of those it did not name', async () => {
  const w = worldOf(), a = await sendParts(many(600), async (r) => ({ ...await w.send(r), under_ground: [{ id: '1-1' }], under_ground_more: 7 }));
  assert.deepEqual([a.under_ground.length, a.under_ground_more], [3, 21]);
});

test('a part refused: what stands and how to take it back is said, the operation counted in the whole list', async () => {
  const w = worldOf((o) => (o.name === 300 ? 'a wall' : null)), a = await sendParts(many(600), w.send);
  assert.deepEqual([a.ok, a.op, a.edits, w.sent.length], [false, 299, 1, 2]);
  assert.match(a.detail, /^a wall\. The first 256 of 600 operations are made, 1 edit: `undo --build many-\w+` takes them back$/);
  const first = await sendParts(many(600), worldOf((o) => (o.name === 3 ? 'a wall' : null)).send);
  assert.deepEqual([first.op, first.detail, first.undo], [2, 'a wall', undefined], 'nothing stands');
  let k = 0;
  const lost = await sendParts(many(600), async (r) => (++k === 2 ? { ok: false, code: 'edit.unanswered', sent: true } : { ok: true, names: {}, build: r.build }));
  assert.match(lost.detail, /The first 256 of 600 operations are made.*of the next 256 nobody knows whether they were made too$/);
  assert.notEqual(buildNamed(1_000_000_001), buildNamed(1_000_000_002), 'two in one second are two builds');
});

test('what goes with a removed building counts for its own edit, and is not named again in a later one', () => {
  const kinds = new Map([['1-p', 'eden:place@1'], ['1-q', 'eden:place@1'], ...many(300).map((_, i) => [`1-${i}`, 'eden:hut@1'])]);
  // the first hut's area goes with it, and forty with every tenth
  const along = (ops) => [...ops, ...ops.flatMap((o) => (o.node === '1-0' ? [{ op: 'remove', node: '1-p' }] : /0$/.test(o.node) ? many(40).map((_, i) => ({ op: 'remove', node: `${o.node}-${i}` })) : []))];
  const ops = [...many(300).map((_, i) => ({ op: 'remove', node: `1-${i}` })), { op: 'remove', node: '1-p' }, { op: 'remove', node: '1-q' }];
  assert.deepEqual(withoutThoseAlong(ops, along, kinds).slice(299).map((o) => o.node), ['1-299', '1-q']);
  const most = mostOf(ops, along);
  assert.ok(partsOf(ops, most).every((p) => along(p.ops).length <= 256), `${most}`);
});

test('looked at in parts: the first refusal in the whole list\'s count; what needs an earlier part is counted, not asked', () => {
  assert.deepEqual(checkedInParts(many(600), (ops) => (ops[0].name === 257 ? { ok: false, op: 4, code: 'x' } : { ok: true })), { ok: false, op: 260, code: 'x' });
  assert.deepEqual(checkedInParts([...many(256), place(257, { in: 1 })], () => ({ ok: true })), { ok: true, unasked: 1 });
});

test('a row with spots taken: the rest is placed, those left out are named by number, spot and reason', async () => {
  const w = worldOf((o) => (o.name === 2 || o.name === 5 ? 'through a table' : null)), req = { op: 'edit', ops: many(6) };
  const a = leftSaid(await placeWhatFits(w.send, req), [], { placed: 6 });
  assert.deepEqual([a.ok, Object.keys(a.names)], [true, ['1', '3', '4', '6']]);
  assert.deepEqual(w.sent.map((r) => r.op), ['edit', 'check', 'check', 'edit'], 'after a refusal the copy finds the others');
  assert.deepEqual(a.left_out, [{ n: 2, at: [2, 0, 0], why: 'through a table' }, { n: 5, at: [5, 0, 0], why: 'through a table' }]);
  assert.deepEqual([Object.keys(a).slice(0, 2), a.says], [['ok', 'says'], 'placed 4 of 6; numbers 2, 5 left out, the spot is taken (--exact refuses all instead)']);
  const found = leftSaid({ ok: true }, [{ n: 1, at: [0, 0], why: 'the spot is taken' }], { placed: 5, check: true });
  assert.equal(found.says, 'would place 5 of 6; number 1 left out, the spot is taken (--exact refuses all instead)', 'those the finder left out count too');
});

test('none fits, or a refusal that is no taken spot: refused as before; an edit nobody answered is not sent again', async () => {
  const none = await placeWhatFits(worldOf(() => 'a wall').send, { op: 'edit', ops: many(3) });
  assert.deepEqual([none.ok, none.detail], [false, 'a wall. None of the 3 has room']);
  const other = [];
  assert.equal((await placeWhatFits(async (r) => { other.push(r); return { ok: false, code: 'edit.claimed', op: 1 }; }, { op: 'edit', ops: many(3) })).code, 'edit.claimed');
  const lost = [];
  await placeWhatFits(async (r) => { lost.push(r); return { ok: false, code: 'edit.unanswered', sent: true, op: 1 }; }, { op: 'edit', ops: many(3) });
  assert.deepEqual([other.length, lost.length], [1, 1]);
  assert.deepEqual([isMany({ op: 'edit', ops: many(2) }), isMany({ op: 'edit', ops: many(1) }), isMany({ op: 'edit', ops: [...many(2), place(3, { kind: 'eden:sign' })] })], [true, false, false]);
});
