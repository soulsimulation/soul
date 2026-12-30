// soulsimulation/soulsimulation#11484: a record's fractions and walk boxes read as its writer means them, and the very same record
// defined again. No world, no daemon: that the world takes the seven numbers is creator.test.mjs's.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { askedPastThere, thereAlready, withoutNotes } from './define-place.mjs';
import { runLines } from './lines.mjs';
import { recordRead, WALKED_THROUGH } from './record-read.mjs';
import { CREATOR_PAGES_DIR, requestOf } from './souls-god.mjs';

const rec = (geometry = {}, shape = {}, more = {}) => ({ format: 'souls-entry/1', kind: 'mine:thing', owner: 'thing', geometry: { bounds_mm: [700, 1300, 700], ...geometry },
  looks: { shape: { palette: { a: '#54473a' }, shapes: [{ kind: 'box', at: [0, 650, 0], size: [700, 1300, 700], tint: 'a', ...shape }] } }, text: { card: 'A thing.' }, card: { text: 'card' }, ...more });
const boxes = (solids_mm, geometry = {}) => { const { entry, read } = recordRead(rec({ solids_mm, ...geometry })); return [entry.geometry.solids_mm, read?.walk_boxes]; };
const refused = (record) => { try { recordRead(record); } catch (e) { return e; } return assert.fail(`${JSON.stringify(record)} was taken`); };

test('a record of whole numbers goes as it was written, letter for letter', () => {
  const page = withoutNotes(/```json\n([\s\S]*?)```/.exec(readFileSync(join(CREATOR_PAGES_DIR, 'acts.md'), 'utf8'))[1]);
  for (const text of [page, JSON.stringify(rec({ solids_mm: [[0, 0, 350, 350, 0, 0, 1300]] }), null, 1), '{"a": 5.0}', 'no json', '[1.5]']) assert.deepEqual(recordRead(text), { entry: text, read: null });
  const { ops } = requestOf(['define', page]).req;
  assert.equal(ops[0].entry, page);
});

test('a fraction nobody could see is made whole and said, the plain ones before what a sine leaves', () => {
  const { entry, read } = recordRead(JSON.stringify(rec({ bounds_mm: [700.4, 1300, 699.6] }, { at: [6.1e-14, 650.25, -0.3], yaw: 22500.4 })));
  const { geometry, looks: { shape: { shapes: [s] } } } = JSON.parse(entry);
  assert.deepEqual([geometry.bounds_mm, s.at, s.yaw], [[700, 1300, 700], [0, 650, 0], 22500]);
  assert.match(read.rounded, /^6 numbers made whole: geometry\.bounds_mm\[0\] 700\.4 to 700, geometry\.bounds_mm\[2\] 699\.6 to 700, looks\.shape\.shapes\[0\]\.at\[1\] 650\.25 to 650, \.\.\.$/);
  assert.ok(!entry.includes('-0'));
  assert.equal(JSON.parse(recordRead(JSON.stringify(rec({}, {}, { state: { heat: { n: 28, type: 'int', default: 36.6 } } }))).entry).state.heat.default, 37);
  // half a second may matter, half a millimetre not: the count is told first
  assert.match(recordRead(rec({ bounds_mm: [700.4, 1300.4, 700.4] }, { at: [0, 650.4, 0] }, { roles: { guest: { lasts_s: 12.5 } } })).read.rounded, /^5 numbers made whole: roles\.guest\.lasts_s 12\.5 to 13, geometry/);
  // a small part's own numbers, beside a larger one of the same part
  assert.equal(recordRead(rec({}, { kind: 'cyl', size: undefined, r: 2.5, h: 300 })).entry.looks.shape.shapes[0].r, 3);
});

test('a number in another unit is not rounded away: it is refused, with the number that says it', () => {
  const says = (record, words) => { const e = refused(record); assert.equal(e.code, 'kind.invalid'); assert.match(e.message, words); assert.match(e.message, /Nothing was sent$/); };
  says(rec({}, { at: [0, 0.65, 0], size: [0.7, 1.3, 0.7] }), /shapes\[0\]\.at\[1\] is 0\.65: lengths are millimetres: 650 for 0\.65 m.*and 1 more/);
  says(rec({ bounds_mm: [0.7, 1.3, 0.7] }), /bounds_mm\[0\] is 0\.7.*700 for 0\.7 m/);
  says(rec({ solids_mm: [[0, 0, 0.35, 0.35, 0, 0, 1.3]] }), /solids_mm\[0\]\[2\] is 0\.35.*350/);
  says(rec({ solids_mm: [[0, 0, 350, 350, 22.5, 0, 1300]] }), /solids_mm\[0\]\[4\] is 22\.5.*22500 for 22\.5 degrees/);
  says(rec({}, { yaw: 22.5 }), /yaw is 22\.5: turns are thousandths of a degree: 22500 for 22\.5 degrees/);
  says(rec({}, { glow: 0.6 }), /glow is 0\.6: it is counted in thousandths: 600 for 0\.6/);
  says(rec({}, { size: [700, 0.3, 700] }), /size\[1\] is 0\.3/);
  says(JSON.parse('{"kind": "mine:thing", "geometry": {"bounds_mm": [1e999, 1, 1]}}'), /bounds_mm\[0\] is larger than any number/);
  says(rec({}, {}, { state: { heat: { n: 28, type: 'int', default: 0.5 } } }), /state\.heat\.default is 0\.5: numbers here are whole/);
});

test('a walk box is written as a box of the shape is, by its middle and its size', () => {
  assert.deepEqual(boxes([{ at: [100, 650, -50], size: [700, 1300, 701] }, [0, 0, 5, 5, 0, 0, 90]]), [[[100, -50, 350, 351, 0, 0, 1300], [0, 0, 5, 5, 0, 0, 90]], '1 read as {at, size}: at is the middle, or the foot where its y is 0']);
  assert.deepEqual(boxes([{ kind: 'box', at: [0, 2000, 0], size: [100, 200, 300], yaw: 45000 }])[0], [[0, 0, 50, 150, 45000, 1900, 2100]], 'one off the ground, turned');
  assert.deepEqual(boxes([{ at: [0, 0, 0], size: [700, 1300, 700] }, { at: [900, 40], size: [100, 300, 100] }])[0], [[0, 0, 350, 350, 0, 0, 1300], [900, 40, 50, 50, 0, 0, 300]], 'its foot, where it is said to be on the ground');
  assert.deepEqual(boxes([{ at: [0, 100, 0], size: [100, 400, 100] }])[0], [[0, 0, 50, 50, 0, 0, 300]], 'what is under the ground stops nobody');
  for (const [b, words] of [[{ center: [0, 0, 0], size: [1, 1, 1] }, /center is nothing a walk box has/], [{ at: [0, 0, 0], size: [700, 1300] }, /a walk box is \{"at"/], [{ at: [0, 0, 0], size: [700, 0, 700] }, /a walk box is/],
    [{ at: [0, 0, 0], size: [700, 1300, 700], pitch: 5000 }, /pitch is nothing/], [{ at: [0, -500, 0], size: [100, 400, 100] }, /all below the ground/]]) assert.match(refused(rec({ solids_mm: [b] })).message, words);
});

test('no walk boxes is a thing people walk through, not one with a box of its bounds', () => {
  assert.deepEqual(boxes([]), [[WALKED_THROUGH], 'none given, so people walk through it: a box 4 cm wide and 2 cm high stands for none (in the way only where the thing hangs in the air)']);
  assert.ok(WALKED_THROUGH[6] < 150, 'lower than a box a Soul walks against');
  assert.equal(boxes([], { stairs: [{ width_mm: 900 }] })[0], undefined, 'the world gives a thing with stairs none by itself');
  assert.equal(recordRead(rec()).entry.geometry.solids_mm, undefined, 'and one that says nothing keeps the box of its bounds');
});

test('define, check, --place, --instead, a batch and a list of commands all send what was read, and say it', async () => {
  const text = JSON.stringify(rec({ solids_mm: [] })), sent = (r) => JSON.parse(r.req.ops[0].entry).geometry.solids_mm;
  for (const words of [['define', text], ['check', 'define', text], ['define', text, '--place', '--at', '1,2'], ['define', text, '--instead', '1-2'], ['batch', JSON.stringify([{ op: 'define', name: 1, entry: text }])]]) {
    const r = requestOf(words);
    assert.deepEqual([sent(r), Object.keys(r.read)], [[WALKED_THROUGH], ['walk_boxes']], words.join(' ').slice(0, 40));
    if (r.put) assert.deepEqual(r.put.record.geometry.solids_mm, [WALKED_THROUGH]);
  }
  const two = requestOf(['batch', JSON.stringify([{ op: 'define', name: 1, entry: text }, { op: 'define', name: 2, entry: rec({ solids_mm: [] }, {}, { kind: 'mine:other' }) }])]);
  assert.deepEqual(Object.keys(two.read.read), ['mine:thing', 'mine:other'], 'which record each is of');
  const asks = [];
  const said = await runLines([{ line: 1, words: ['define', text] }], { requestOf, resolve: (r) => r, verb: 'edit', more: {}, world: async () => ({ nodes: [], space: [], entries: {}, ground: '1-1' }), finish: async (ops) => ops, ask: async (r) => { asks.push(r); return { ok: true, names: {} }; } });
  assert.deepEqual([said.ok, said.made, said.read?.[0].line, typeof said.read?.[0].walk_boxes, sent({ req: asks[0] })], [true, 1, 1, 'string', [WALKED_THROUGH]], JSON.stringify(said));
});

test('the very same record again is there already; what else is refused stays refused', () => {
  const no = { ok: false, code: 'kind.collision', op: 0, detail: 'mine:thing@1220ab is defined already: place it by that name', local: true, sent: false, age: 5 };
  assert.deepEqual(thereAlready(no), { ok: true, sent: false, local: true, age: 5, defines: ['mine:thing@1220ab'], already: 'the very same record is defined here already, so nothing was sent: place mine:thing@1220ab' });
  for (const other of [{ ...no, detail: 'mine:thing@1220ab names other bytes here' }, { ...no, code: 'kind.namespace' }, { ok: true, defines: ['mine:thing@1220ab'] }, { ok: false, code: 'edit.unanswered' }]) assert.equal(thereAlready(other), other);
});

const NO = (full, op) => ({ ok: false, code: 'kind.collision', op, detail: `${full} is defined already: place it by that name`, sent: false });
/** A world that has the records of `had`, by their kind, and makes the rest: `{ ask, asks }`. */
const world = (had, other = () => undefined) => {
  const asks = [];
  return { asks, ask: async (r) => {
    asks.push(structuredClone(r));
    const op = r.ops.findIndex((o) => o.op === 'define' && had.includes(JSON.parse(o.entry).kind));
    return op >= 0 ? NO(`${JSON.parse(r.ops[op].entry).kind}@1220ab`, op) : other(r) ?? { ok: true, names: Object.fromEntries(r.ops.filter((o) => o.name).map((o) => [o.name, `g-${o.name}`])) };
  } };
};
const def = (name, kind) => ({ op: 'define', name, entry: JSON.stringify({ format: 'souls-entry/1', kind }) });

test('a record the world has already is left out of an edit and said; what is made of it is made of the one there', async () => {
  const ops = [def(1, 'mine:lamp'), def(2, 'mine:wall'), { op: 'place', name: 3, kind: { defined: 1 }, in: '1-1' }, { op: 'place', name: 4, kind: { defined: 2 }, in: '1-1' }];
  const w = world(['mine:lamp']), a = await askedPastThere({ op: 'edit', ops, claim: '7' }, w.ask);
  assert.deepEqual([a.ok, a.left_out, a.already], [true, [{ op: 0, kind: 'mine:lamp@1220ab' }], 'one record is defined here already, the very same: left out, the rest was made']);
  assert.deepEqual(w.asks.at(-1), { op: 'edit', ops: [ops[1], { ...ops[2], kind: 'mine:lamp@1220ab' }, ops[3]], claim: '7' });
  assert.equal(ops[2].kind.defined, 1, 'what was asked is not written over');
  // refused for another reason: that, by its place in what was asked, and no word of a record left out, for nothing was made
  const b = await askedPastThere({ op: 'edit', ops }, world(['mine:lamp', 'mine:wall'], (r) => ({ ok: false, code: 'space.taken', op: r.ops.length - 1, detail: 'a wall' })).ask);
  assert.deepEqual(b, { ok: false, code: 'space.taken', op: 3, detail: 'a wall' });
  const c = await askedPastThere({ op: 'check', ops: ops.slice(0, 2) }, world(['mine:lamp', 'mine:wall']).ask);
  assert.deepEqual([c.ok, c.sent, c.defines, c.left_out.map((x) => x.op)], [true, false, ['mine:lamp@1220ab', 'mine:wall@1220ab'], [0, 1]]);
  const alone = await askedPastThere({ op: 'edit', ops: ops.slice(0, 1) }, world(['mine:lamp']).ask);
  assert.deepEqual(alone, thereAlready(NO('mine:lamp@1220ab', 0)));
  // an operation on the definition itself needs it made: refused as it was
  const tied = await askedPastThere({ op: 'edit', ops: [ops[0], { op: 'link', name: 9, ends: [1, '1-5'] }] }, world(['mine:lamp']).ask);
  assert.deepEqual([tied.ok, tied.code], [false, 'kind.collision']);
  // named plainly, the thing is made of this list's own record too, not of the newest the world has of the name
  const plain = world(['mine:lamp']), at = (name, kind) => ({ op: 'place', name, kind, in: '1-1' });
  await askedPastThere({ op: 'edit', ops: [ops[0], ops[1], at(3, 'lamp'), at(4, 'mine:lamp'), at(5, 'mine:wall'), at(6, 'mine:lamp@1220cd'), at(7, 'eden:bench')] }, plain.ask);
  assert.deepEqual(plain.asks.at(-1).ops.slice(1).map((o) => o.kind), ['mine:lamp@1220ab', 'mine:lamp@1220ab', 'mine:wall', 'mine:lamp@1220cd', 'eden:bench']);
  // where a thing would step aside to is of the same operation as in what was asked, there and back
  const near = world(['mine:lamp'], () => ({ ok: false, code: 'edit.overlaps-thing', op: 1, aside: { op: 1, to: [1, 0, 2] } })), moved = await askedPastThere({ op: 'edit', ops: ops.slice(0, 3), aside: { close: [2] } }, near.ask);
  assert.deepEqual([near.asks.map((r) => r.aside.close), moved.op, moved.aside], [[[2], [1]], 2, { op: 2, to: [1, 0, 2] }]);
  for (const r of [{ op: 'edit', ops: [ops[2]] }, { op: 'describe' }]) { const p = world([]); await askedPastThere(r, async (q) => { assert.equal(q, r); return p; }); }
});

test('a list of commands goes on past a record that is there, names its line, and gives each record a number of its own', async () => {
  const text = (kind) => JSON.stringify(rec({}, {}, { kind })), w = world(['mine:lamp']);
  const lines = [['define', text('mine:lamp')], ['define', text('mine:wall')], ['place', 'eden:bench', '--at', '3,4', '--title', 'a bench']].map((words, i) => ({ line: i + 1, words }));
  const run = (ls, ask) => runLines(ls.map((l) => ({ ...l })), { requestOf, resolve: (r) => r, verb: 'edit', more: {}, world: async () => ({ nodes: [], space: [], entries: {}, ground: '1-1' }), finish: async (ops) => [{ op: 'set', node: '1-1', field: 4, value: 'x' }, ...ops], ask: (r) => askedPastThere(r, ask) });
  const a = await run(lines, w.ask);
  assert.deepEqual([a.ok, a.made, a.already, a.refused, a.edits], [true, 2, [{ line: 1, kind: 'mine:lamp@1220ab' }], undefined, 1], JSON.stringify(a));
  assert.deepEqual(w.asks[0].ops.map((o) => o.name), [undefined, 1, 2, 3], 'no number twice');
  assert.equal(a.ids['a bench'], 'g-3');
  const b = await run(lines.slice(0, 1), world(['mine:lamp']).ask);
  assert.deepEqual([b.ok, b.made, b.code], [true, 0, undefined], JSON.stringify(b));
  const only = await runLines([{ ...lines[0] }], { requestOf, resolve: (r) => r, verb: 'edit', more: {}, world: async () => ({ nodes: [], space: [], entries: {}, ground: '1-1' }), ask: (r) => askedPastThere(r, world(['mine:lamp']).ask) });
  assert.deepEqual([only.ok, only.made, only.edits, only.already], [true, 0, 0, [{ line: 1, kind: 'mine:lamp@1220ab' }]]);
});

test('a create of a kind of the world by its plain name is written in full and sent again; any other refusal stands', async () => {
  const full = 'eden:loaf@1220cd', record = { format: 'souls-entry/1', kind: 'mine:stall', forms: { take: { effects: [{ change: 'create', kind: 'eden:loaf', into: 'actor_hand' }, { change: 'create', kind: 'eden:cup', into: 'actor_hand' }] } } }, asks = [];
  const ask = async (r) => { asks.push(r); const c = JSON.parse(r.ops[0].entry).forms.take.effects.find((e) => !e.kind.includes('@')); return c ? { ok: false, code: 'kind.effects', op: 0, detail: `take: creates ${c.kind}: write the full name, ${c.kind}@1220cd` } : { ok: true, defines: ['mine:stall@1220ef'] }; };
  const ops = [{ op: 'define', name: 1, entry: JSON.stringify(record) }], a = await askedPastThere({ op: 'edit', ops }, ask);
  assert.deepEqual([a.ok, asks.length], [true, 3]);
  assert.deepEqual(JSON.parse(asks.at(-1).ops[0].entry).forms.take.effects.map((e) => e.kind), [full, 'eden:cup@1220cd']);
  assert.equal(JSON.parse(ops[0].entry).forms.take.effects[0].kind, 'eden:loaf', 'what was asked is not written over');
  const no = { ok: false, code: 'kind.effects', op: 0, detail: 'take: creates eden:loaf into hand, a slot that does not admit it' };
  assert.deepEqual(await askedPastThere({ op: 'edit', ops }, async () => no), no);
});
