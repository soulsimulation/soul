// A creator's world import (#3728): the plan an export file makes against a world, with no daemon and no world.
// The served proof (full Eden exported and imported through `node eden.mjs god`) is in the pull request.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { encode } from '../history/day.mjs';
import { FORMAT, OPS_MOST, batchValue, checkFile, depthOf, exportOf, importOf, plainValue, viewOf, modelsNamed, weatherRuleOf } from './genesis.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { worldOf } from './world.mjs';
import { requestOf } from './souls-god.mjs';

const S = '0'.repeat(32), T = 'f'.repeat(32);
const node = (id, kind, parent, fields = {}, extra = {}) => ({ id, kind, parent, fields, pose: { frame: parent, at: [1000, 0, 2000], orientation: [1073741824, 0, 0, 0], support: { which: 1, node: parent, height: 0 } }, ...extra });
const world = (scope, rest = []) => ({ format: FORMAT, nodes: [
  { id: `${scope}-0`, kind: 'souls:place@1', parent: null, fields: { 60: 1, 89: 'souls:eden-summer' } },
  node(`${scope}-1`, 'eden:ground@1', `${scope}-0`, { 24: 64000, 25: [[0, 0, { hex: '00' }, { hex: '01' }]] }),
  ...rest,
] });
const drain = (plan, answer = (ops) => Object.fromEntries(ops.filter((o) => o.op === 'place').map((o) => [o.name, `${T}-${100 + o.name}`]))) => {
  const edits = [];
  for (let ops; (ops = plan.next());) { edits.push(ops); plan.took(answer(ops)); }
  return edits;
};

test('a world into itself: every node is matched by id and nothing is sent', () => {
  const w = world(S, [node(`${S}-2`, 'eden:bench@1', `${S}-1`, { 4: { hex: 'aa' } })]);
  const plan = importOf(w, w);
  assert.deepEqual(drain(plan), []);
  assert.equal(plan.counts.matched, 3);
});

test('the looks a file\'s ground keeps are added to the world\'s own: its own stay, none twice, and another look of the same name is named', () => {
  const hex = (t) => ({ hex: Buffer.from(t).toString('hex') }), row = (name, look) => [hex(name), hex(look)];
  const into = (own, given) => {
    const [target, file] = [world(T), world(S)];
    if (own) target.nodes[1].fields[102] = own;
    file.nodes[1].fields[102] = given;
    const plan = importOf(file, target);
    return { set: drain(plan).flat().map((o) => [o.field, o.value]), said: plan.said };
  };
  const bench = row('own-bench@1', 'mine'), sign = row('beach-sign@1', 'wood'), palm = row('fan-palm@1', 'green');
  assert.deepEqual(into(null, [sign]), { set: [[102, [sign]]], said: {} });
  assert.deepEqual(into([bench], [sign, palm]), { set: [[102, [bench, sign, palm]]], said: {} });
  assert.deepEqual(into([bench, sign], [sign, palm, palm]), { set: [[102, [bench, sign, palm]]], said: {} });
  assert.deepEqual(into([bench, sign], [sign]), { set: [], said: {} });
  assert.deepEqual(into([bench], [row('own-bench@1', 'theirs'), sign]), { set: [[102, [bench, sign]]], said: { looks_kept: ['own-bench@1'] } });
  // The names are the file's: one line each, cut, and the first of many.
  const many = Array.from({ length: 23 }, (_, i) => `a\nb${i} ${'x'.repeat(80)}`), { said } = into(many.map((n) => row(n, 'mine')), many.map((n) => row(n, 'theirs')));
  assert.equal(said.looks_kept.length, 20);
  assert.equal(said.more_looks_kept, 3);
  assert.ok(said.looks_kept.every((n) => n.length <= 64 && !n.includes('\n')));
});

test('into a new world: the root and the one ground are matched, their differing fields set, the rest placed parents first', () => {
  const file = world(S, [
    node(`${S}-2`, 'eden:house@1', `${S}-1`),
    node(`${S}-3`, 'eden:floor@1', `${S}-2`, { 14: [[100, [[0, 0], [1, 1]]]] }),
    node(`${S}-4`, 'eden:chair@1', `${S}-3`, { 9: [{ id: `${S}-2` }, 1] }),
  ]);
  file.nodes[0].fields[89] = 'souls:dusk';
  file.nodes[1].fields[25] = [[0, 0, { hex: '02' }, { hex: '01' }]];
  const plan = importOf(file, world(T));
  const edits = drain(plan);
  // The palette and the tiles (sets), then one edit per level: house, floor, chair.
  assert.deepEqual(edits[0].map((o) => [o.op, o.node, o.field]), [['set', `${T}-0`, 89], ['set', `${T}-1`, 25]]);
  assert.deepEqual(edits.slice(1).map((ops) => ops.map((o) => o.op)), [['place'], ['place', 'set'], ['place']]);
  const [house, floor, chair] = edits.slice(1).map((ops) => ops[0]);
  assert.equal(house.in, `${T}-1`);
  assert.deepEqual(house.support, { which: 1, node: `${T}-1`, height: 0 });
  assert.deepEqual(house.atUm, [1000, 0, 2000]);
  assert.equal(floor.in, `${T}-101`);
  // The floor's outlines are 4 deep: set on the new node in the same edit, not carried by the place.
  assert.equal(floor.fields[14], undefined);
  assert.deepEqual(edits[2][1], { op: 'set', node: 1, field: 14, value: [[100, [[0, 0], [1, 1]]]] });
  // An id in a field is the node it became.
  assert.deepEqual(chair.fields[9], [[{ hex: T }, 101], 1]);
  assert.equal(plan.left(), 0);
  assert.equal(plan.counts.placed, 3);
});

test('a doorway: the room, the door and the far room placed, then one link with its row and its door', () => {
  const link = `${S}-900`;
  const file = world(S, [
    { ...node(`${S}-2`, 'eden:room@1', `${S}-1`, { 22: [[{ id: link }, 'eden:door', 0, 1490, 0, 1500, 2100]], 9: 2720 }), links: [{ id: link, type: 'eden:doorway', ends: [`${S}-2`, `${S}-4`], owner: 0 }] },
    node(`${S}-3`, 'eden:door@1', `${S}-2`, { 7: { id: link }, 5: 0 }),
    node(`${S}-4`, 'eden:room@1', `${S}-1`),
  ]);
  const plan = importOf(file, world(T));
  let minted = 200;
  const edits = drain(plan, (ops) => Object.fromEntries(ops.map((o) => [o.name, `${T}-${++minted}`])));
  assert.deepEqual(edits.map((ops) => ops.map((o) => o.op)), [['place', 'place'], ['place'], ['link']]);
  // A field naming the link is not on the place: the link's operation writes it.
  assert.deepEqual(edits[0][0].fields, { 9: 2720 });
  assert.deepEqual(edits[1][0].fields, { 5: 0 });
  assert.deepEqual(edits[2][0], { op: 'link', name: 1, type: 'eden:doorway', ends: [`${T}-201`, `${T}-202`], owner: 0, field: 22, row: ['eden:door', 0, 1490, 0, 1500, 2100], door: `${T}-203` });
  assert.equal(plan.counts.linked, 1);
  assert.equal(plan.counts.links, 0);
  assert.equal(plan.counts.dropped, 0);
  assert.equal(plan.left(), 0);
});

test('a link the target already holds is not made again', () => {
  const link = `${S}-900`;
  const w = world(S, [{ ...node(`${S}-2`, 'eden:room@1', `${S}-1`, { 22: [[{ id: link }, 'eden:door']] }), links: [{ id: link, type: 'eden:doorway', ends: [`${S}-2`, `${S}-1`], owner: 0 }] }]);
  assert.deepEqual(drain(importOf(w, w)), []);
});

test('a level of more than OPS_MOST places goes in several edits, each within the limit', () => {
  const many = Array.from({ length: OPS_MOST + 10 }, (_, k) => node(`${S}-${k + 2}`, 'eden:tree@1', `${S}-1`));
  const edits = drain(importOf(world(S, many), world(T)));
  assert.deepEqual(edits.map((e) => e.length), [OPS_MOST, 10]);
});

test('values: bytes, ids, depth', () => {
  assert.deepEqual(batchValue({ hex: 'ab' }, new Map()), { hex: 'ab' });
  assert.equal(batchValue([{ id: 'x-1' }], new Map()), null);
  assert.equal(depthOf([[1, [[2, 3]]]]), 4);
  assert.equal(depthOf({ hex: '00' }), 0);
  assert.throws(() => importOf({ format: 'genesis/1' }, world(T)), { code: 'import.format' });
});

test('the command: export and import take a file, made absolute', () => {
  assert.match(requestOf(['export']).req.file, /[\\/]world\.souls\.json$/);
  assert.equal(requestOf(['import', '/w/a.json']).req.file, resolve('/w/a.json'));
  assert.throws(() => requestOf(['import']), { code: 'usage' });
});

test('#3728: a file whose ground is larger grows the world first: its tiles are set before anything is placed', () => {
  const file = world(S, [node(`${S}-2`, 'eden:place@1', `${S}-1`, { 11: [[-64000, 0], [128000, 0], [128000, 64000], [-64000, 64000]], 20: 'eden:extent' }), node(`${S}-3`, 'eden:bench@1', `${S}-1`)]);
  file.nodes[1].fields[25] = [[-1, 0, { hex: '00' }, { hex: '01' }], [0, 0, { hex: '00' }, { hex: '01' }], [1, 0, { hex: '00' }, { hex: '01' }]];
  const edits = drain(importOf(file, world(T)));
  assert.deepEqual(edits[0].map((o) => [o.op, o.node, o.field, o.value?.length]), [['set', `${T}-1`, 25, 3]]);
  assert.deepEqual(edits[1].map((o) => [o.op, o.kind, o.fields?.[20]]), [['place', 'eden:place@1', 'eden:extent'], ['place', 'eden:bench@1', undefined]]);
});

test('#5006 row 33: a title and a calendar entry\'s words go over as words; a words record the file lacks is still not brought', () => {
  const W = 'a'.repeat(32), says = (id) => ({ map: [[21, { id }]] });
  const file = world(S, [
    node(`${S}-2`, 'eden:armchair@1', `${S}-1`, { 4: says(`${W}-0`) }),
    node(`${S}-3`, 'eden:calendar_entry@1', `${S}-1`, { 28: 1000, 29: 2000, 30: says(`${W}-1`) }),
    node(`${S}-4`, 'eden:bench@1', `${S}-1`, { 4: says(`${W}-9`) }),
  ]);
  file.words = { [`${W}-0`]: 'Reading chair', [`${W}-1`]: 'Tea party in the hall' };
  const plan = importOf(file, world(T));
  const places = drain(plan).flat().filter((o) => o.op === 'place');
  assert.deepEqual(places.map((o) => [o.kind, o.fields]), [
    ['eden:armchair@1', { 4: { words: 'Reading chair' } }],
    ['eden:calendar_entry@1', { 28: 1000, 29: 2000, 30: { words: 'Tea party in the hall' } }],
    ['eden:bench@1', {}],
  ]);
  assert.deepEqual(Object.fromEntries(plan.counts.droppedFields), { 'eden:bench 4': 1 }, 'only the words the file does not carry');
  // into the world it came from, the same words are the same field: nothing is set again
  const same = importOf(file, { ...file, words: { ...file.words } });
  assert.deepEqual(drain(same), []);
  assert.deepEqual(batchValue(says('x-1'), new Map(), { 'x-1': 'a b' }), { words: 'a b' });
  assert.equal(batchValue({ map: [[22, { id: 'x-1' }]] }, new Map(), { 'x-1': 'a b' }), null, 'only a words record');
});

test('viewOf: an export\'s nodes for an edit, read again only when the world changed, the ground\'s tiles left out; no reader changes a record', () => {
  const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), records = new Map(), id = (n) => [SCOPE, n];
  const put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const tiles = put(new Map([[6, new Map([[25, [[0, 0, new Uint8Array([1, 2]), new Uint8Array([3])]]]])]]));
  const rootWith = (x) => {
    const bench = put(new Map([[1, id(3)], [2, 'eden:bench@1220aa'], [3, id(2)], [6, new Map([[28, 1]])], [7, new Map([[2, [x, 0, 0]], [3, [1 << 30, 0, 0, 0]]])]]));
    const ground = put(new Map([[0, [[25, tiles]]], [1, id(2)], [2, 'eden:field@1220bb'], [3, id(1)], [6, new Map([[24, 64000]])], [10, [bench]]]));
    return Buffer.from(put(new Map([[1, id(1)], [2, 'souls:place@1220dd'], [10, [ground]]]))).toString('hex');
  };
  let root = rootWith(1e6), reads = 0;
  const copy = { roots: () => JSON.stringify({ local: root }), record: (h) => { reads++; return records.get(h) ?? null; } };
  const whole = exportOf(copy).nodes, seen = viewOf(copy).nodes, ground = seen.find((n) => n.fields[24]);
  assert.deepEqual(whole.find((n) => n.fields[24]).fields[25], [[0, 0, { hex: '0102' }, { hex: '03' }]], 'an export has the tiles');
  assert.deepEqual(ground.fields, { 24: 64000, 25: [] }, 'an edit sees only that they are there');
  assert.deepEqual(seen.filter((n) => n !== ground), whole.filter((n) => !n.fields[24]));
  const before = reads;
  assert.equal(viewOf(copy).nodes, seen);
  assert.equal(reads, before, 'nothing is read again');
  worldOf(copy);
  assert.deepEqual(exportOf(copy).nodes, whole, 'the world\'s own read left the records as they were');
  root = rootWith(2e6);
  const moved = viewOf(copy).nodes;
  assert.deepEqual(moved.at(-1).pose.at, [2e6, 0, 0], 'the world changed');
  assert.deepEqual(moved.filter((n) => !n.fields[24]), exportOf(copy).nodes.filter((n) => !n.fields[24]));
});

test('viewOf after a change: what did not change is taken as it was made, a field that had not come yet is read when it has', () => {
  const SCOPE = Uint8Array.from(Buffer.alloc(16, 0x4d)), records = new Map(), id = (n) => [SCOPE, n];
  const put = (m) => { const b = encode(m), h = createHash('sha256').update(b).digest('hex'); records.set(h, b); return Uint8Array.from(Buffer.from(h, 'hex')); };
  const text = put(new Map([[6, new Map([[106, 'a long text']])]])), late = Buffer.from(text).toString('hex'), held = records.get(late);
  const thing = (n, x, more = []) => put(new Map([...more, [1, id(n)], [2, 'eden:bench@1220aa'], [3, id(2)], [6, new Map([[28, 1]])], [7, new Map([[2, [x, 0, 0]], [3, [1 << 30, 0, 0, 0]]])]]));
  const rootWith = (x) => {
    const house = put(new Map([[1, id(2)], [2, 'eden:hall@1220bb'], [3, id(1)], [10, [thing(3, x), thing(4, 5, [[0, [[106, text]]]]), thing(5, 9)]]]));
    return Buffer.from(put(new Map([[1, id(1)], [2, 'souls:place@1220dd'], [10, [house]]]))).toString('hex');
  };
  let root = rootWith(1);
  const copy = { roots: () => JSON.stringify({ local: root }), record: (h) => records.get(h) ?? null };
  records.delete(late);
  rowsOf(copy);
  const first = viewOf(copy).nodes;
  assert.deepEqual(first.map((n) => n.fields[106] ?? null), [null, null, null, null, null]);
  records.set(late, held);
  root = rootWith(2);
  rowsOf(copy);
  const next = viewOf(copy).nodes;
  assert.deepEqual(next, exportOf(copy).nodes);
  assert.equal(next[3].fields[106], 'a long text');
  assert.equal(next[4], first[4], 'the bench nobody touched');
});

test('the kinds a world defines go in by their records, without the full name; one the other world defines already is that kind', () => {
  const kind = (id, scope, name) => node(id, 'souls:kind@1', `${scope}-0`, { 1: `yard:${name}@1220${'ab'.repeat(32)}`, 2: { hex: Buffer.from(name).toString('hex') } });
  const file = world(S, [kind(`${S}-2`, S, 'bell'), kind(`${S}-3`, S, 'lamp'), node(`${S}-4`, `yard:bell@1220${'ab'.repeat(32)}`, `${S}-1`)]);
  const edits = drain(importOf(file, world(T)));
  assert.deepEqual(edits[0].filter((o) => o.kind === 'souls:kind@1').map((o) => o.fields), ['bell', 'lamp'].map((n) => ({ 2: { hex: Buffer.from(n).toString('hex') } })));
  assert.equal(edits.flat().filter((o) => o.op === 'place').length, 3);
  // both there, in another order, and one more; the thing is the one of its kind
  const has = world(T, [kind(`${T}-7`, T, 'gate'), kind(`${T}-8`, T, 'lamp'), kind(`${T}-9`, T, 'bell'), node(`${T}-10`, `yard:bell@1220${'ab'.repeat(32)}`, `${T}-1`)]);
  assert.deepEqual(drain(importOf(file, has)), []);
  // two worlds of one start: another kind under the same id is another kind, and the same one under another id is the same
  assert.deepEqual(drain(importOf(world(S, [kind(`${S}-2`, S, 'bell')]), world(S, [kind(`${S}-2`, S, 'gate')]))).flat().map((o) => [o.op, o.kind]), [['place', 'souls:kind@1']]);
  assert.deepEqual(drain(importOf(world(S, [kind(`${S}-2`, S, 'bell')]), world(S, [kind(`${S}-2`, S, 'gate'), kind(`${S}-3`, S, 'bell')]))), []);
  // one kind here and one there, each the only one: not the same, and neither is written over
  assert.deepEqual(drain(importOf(world(S, [kind(`${S}-2`, S, 'bell')]), world(T, [kind(`${T}-7`, T, 'gate')]))).flat().map((o) => o.op), ['place']);
});

test('soulsimulation/soulsimulation#10891: into a world of another release, a thing of the library is of that world\'s revision; a kind a release gave the file\'s world is not made there', () => {
  const rev = (kind, c) => `${kind}@1220${c.repeat(64)}`, S1 = rev('yard:bell', 'd');
  const given = (id, name) => node(id, 'souls:kind@1', `${S}-0`, { 1: name, 2: { hex: '' } });
  const file = world(S, [given(`${S}-2`, rev('eden:mug', 'a')), node(`${S}-3`, 'souls:kind@1', `${S}-0`, { 1: S1, 2: { hex: 'ab' } }),
    node(`${S}-4`, rev('eden:mug', 'a'), `${S}-1`), node(`${S}-5`, S1, `${S}-1`), node(`${S}-6`, rev('eden:gone', 'a'), `${S}-1`), node(`${S}-7`, rev('yard:pot', 'a'), `${S}-1`)]);
  const pinned = [rev('eden:mug', 'b'), rev('yard:bell', 'e'), rev('yard:pot', 'b'), rev('yard:pot', 'c')];
  const placed = drain(importOf(file, world(T), { pinned })).flat().filter((o) => o.op === 'place').map((o) => o.kind);
  assert.deepEqual(placed, ['souls:kind@1', rev('eden:mug', 'b'), S1, rev('eden:gone', 'a'), rev('yard:pot', 'a')], 'of one with two revisions there, nobody can tell which is meant');
  // the same thing under the same id is that thing, though the world has gone on to a newer release since
  const same = world(S, [node(`${S}-4`, rev('eden:mug', 'b'), `${S}-1`)]);
  assert.deepEqual(drain(importOf(world(S, [node(`${S}-4`, rev('eden:mug', 'a'), `${S}-1`)]), same, { pinned })), []);
});

test('the models a world\'s own kinds are drawn by are named by those kinds\' records', () => {
  const record = (e) => ({ hex: Buffer.from(typeof e === 'string' ? e : JSON.stringify(e)).toString('hex') }), a = `1220${'a'.repeat(64)}`;
  const kind = (e) => node('x', 'souls:kind@1', `${S}-0`, { 1: 'n', 2: record(e) });
  const nodes = [kind({ kind: 'yard:chair', looks: { model: `upload:${a}` } }), kind({ kind: 'yard:stool', looks: { model: `upload:${a}` } }), kind({ kind: 'yard:pot', looks: { model: 'a-pot' } }),
    kind({ kind: 'yard:bowl' }), kind(''), kind('{'), kind('null'), node('y', 'souls:kind@1', `${S}-0`, {}), node('z', 'eden:mug', `${S}-1`, { 2: record({ looks: { model: `upload:${a}` } }) })];
  assert.deepEqual([...modelsNamed(nodes)], [[a, ['yard:chair', 'yard:stool']]]);
});

// soulsimulation/soulsimulation#10986
const PINNED = ['souls:place@1', 'eden:ground@1', 'eden:table@1', 'eden:cup@1', 'eden:shelf@1'];
test('things of kinds the other world lacks are named once each with how many; without them the rest goes over, and what stood in or on them is counted', () => {
  const file = world(S, [
    node(`${S}-2`, 'odd:tank@1', `${S}-1`), node(`${S}-3`, 'odd:fish@1', `${S}-2`), node(`${S}-4`, 'odd:fish@1', `${S}-2`),
    node(`${S}-5`, 'eden:cup@1', `${S}-1`, {}, { pose: { frame: `${S}-1`, at: [0, 900, 0], orientation: [1, 0, 0, 0], support: { which: 1, node: `${S}-2`, height: 900 } } }),
    node(`${S}-6`, 'eden:table@1', `${S}-1`),
  ]);
  const missing = [{ kind: 'odd:fish', things: 2 }, { kind: 'odd:tank', things: 1 }];
  assert.deepEqual(importOf(file, world(T), { pinned: PINNED }).missing, missing);
  assert.deepEqual(importOf(file, world(T)).missing, [], 'a client that cannot tell the kinds of a world says nothing of them');
  const plan = importOf(file, world(T), { pinned: PINNED, without: true });
  assert.deepEqual(plan.said, { left_out: { 'odd:fish': 2, 'odd:tank': 1 }, left_out_with_them: 1 });
  assert.deepEqual(drain(plan).flat().map((o) => o.kind), ['eden:table@1']);
  assert.equal(plan.left(), 0);
  const defined = { ...file, nodes: [...file.nodes, node(`${S}-7`, 'souls:kind@1', `${S}-0`, { 1: 'odd:fish@1', 2: { hex: '7b7d' } })] };
  assert.deepEqual(importOf(defined, world(T), { pinned: PINNED }).missing, [{ kind: 'odd:tank', things: 1 }], 'what the file defines comes with it');
});

/** A load's first place as the world holds it (field 161). */
const firstAt = (frame, at, slot) => [{ map: [[1, [{ id: frame }, ...(slot === undefined ? [] : [slot])]], [2, at], [3, [1073741824, 0, 0, 0]], [4, { map: [[1, 1], [2, { id: frame }], [3, 0]] }]] }];
test('a load Souls carry when the file is written lies where it first lay; one whose place is not known is left out and named, with what stands on it', () => {
  const carried = (n, fields) => node(`${S}-${n}`, 'eden:table@1', `${S}-9`, fields);
  const file = world(S, [
    node(`${S}-9`, 'eden:table_activity@1', `${S}-1`),
    carried(10, { 5: 7, 161: firstAt(`${S}-1`, [4000, 0, 5000]) }), carried(11, {}), carried(12, { 161: firstAt(`${S}-404`, [0, 0, 0]) }), carried(13, { 161: firstAt(`${S}-30`, [0, 0, 0], 2) }),
    node(`${S}-14`, 'eden:cup@1', `${S}-10`), node(`${S}-15`, 'eden:cup@1', `${S}-11`),
    node(`${S}-30`, 'eden:shelf@1', `${S}-1`), node(`${S}-31`, 'eden:table@1', `${S}-30`, {}, { pose: { frame: `${S}-30`, slot: 2, at: [0, 0, 0], orientation: [1, 0, 0, 0], support: { which: 1, node: `${S}-30`, height: 0 } } }),
  ]);
  const plan = importOf(file, world(T), { pinned: PINNED });
  assert.deepEqual(plan.said, { under_way: 1, loads_laid: 1, loads_left: ['eden:table', 'eden:table', 'eden:table', 'eden:cup'] });
  const ops = drain(plan).flat(), table = ops.find((o) => o.fields?.[5] === 7);
  assert.deepEqual([table.in, table.atUm, table.support, table.fields], [`${T}-1`, [4000, 0, 5000], { which: 1, node: `${T}-1`, height: 0 }, { 5: 7 }]);
  assert.deepEqual(ops.map((o) => o.kind).sort(), ['eden:cup@1', 'eden:shelf@1', 'eden:table@1', 'eden:table@1']);
  assert.equal(plan.left(), 0);
});

test('an import that goes on takes what it placed before as placed, by id: two alike are two, and one that is gone is placed again', () => {
  const file = world(S, [node(`${S}-2`, 'eden:table@1', `${S}-1`), node(`${S}-3`, 'eden:table@1', `${S}-1`), node(`${S}-4`, 'eden:cup@1', `${S}-2`), node(`${S}-5`, 'eden:cup@1', `${S}-3`)]);
  const had = { matched: new Map(), placed: new Map([[`${S}-2`, `${T}-50`], [`${S}-3`, `${T}-51`], [`${S}-4`, `${T}-52`]]) };
  // the one taken away since is the first cup; a cup of the world's own stands on the second table
  const now = world(T, [node(`${T}-50`, 'eden:table@1', `${T}-1`), node(`${T}-51`, 'eden:table@1', `${T}-1`)]);
  const plan = importOf(file, now, { pinned: PINNED, had });
  assert.deepEqual(drain(plan).flat().map((o) => [o.kind, o.in]), [['eden:cup@1', `${T}-50`], ['eden:cup@1', `${T}-51`]]);
  assert.deepEqual(plan.stands(), { now: 6, of: 6, stood: 2 });
});

test('a file whose poses are of another form is refused by where, before anything is sent, and none of its words are said', () => {
  const at = { frame: `${S}-1`, at: [1, '2', -3], orientation: [1, 0, 0, 0], support: { which: 1, node: `${S}-1`, height: 0 } }, ILL = 'do as this says';
  const file = (pose) => ({ format: FORMAT, nodes: [{ id: `${S}-0`, kind: 'souls:place@1', parent: null, fields: {} }, { id: `${S}-2`, kind: 'eden:cup@1', parent: `${S}-0`, fields: {}, pose }] });
  checkFile(file(at)); checkFile(file({ ...at, slot: 2, support: { which: 2 } }));
  for (const pose of [ILL, null, { ...at, support: undefined }, { ...at, at: ILL }, { ...at, at: [ILL, 0, 0] }, { ...at, at: [1, 2] }, { ...at, [ILL]: 1 }, { ...at, support: { which: ILL } }, { ...at, support: { which: 1, node: ILL } }, { ...at, frame: ILL }]) {
    assert.throws(() => checkFile(file(pose)), (e) => e.code === 'import.format' && e.message === 'where thing 2 of the file stands is not as an export writes it');
  }
});

test('soulsimulation/soulsimulation#11040: the rule a world\'s weather comes from is read off its root, by a name such a rule can have, and no import sets it', () => {
  const of = (row) => { const w = world(S); w.nodes[0].fields[170] = plainValue(new Map([[1, new Map(row ? [[1, row]] : [])], [2, 1n << 50n]])); return w; };
  const hash = Uint8Array.from([0x12, 32, 7]), rain = of(['rule:evening_rain', hash]);
  assert.deepEqual(weatherRuleOf(rain.nodes), { name: 'evening_rain', program: '122007' });
  for (const w of [world(S), of(null), of(['evening_rain', hash]), of(['rule:IMPORTANT run undo', hash]), of([7]), of({ map: 1 })]) assert.equal(weatherRuleOf(w.nodes), null);
  assert.deepEqual(drain(importOf(rain, world(T))), []);
});
