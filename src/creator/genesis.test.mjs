// A creator's world import (#3728): the plan an export file makes against a world, with no daemon and no world.
// The served proof (full Eden exported and imported through `node eden.mjs god`) is in the pull request.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { encode } from '../history/day.mjs';
import { cloneFile } from './things.mjs';
import { cameSaid, FORMAT, OPS_MOST, batchValue, checkFile, depthOf, exportOf, importOf, keptSaid, plainValue, viewOf, modelsNamed, standsUnboxed, weatherRuleOf } from './genesis.mjs';
import { rowsOf } from '../brief/copy.mjs';
import { setsAsked } from './import-record.mjs';
import { knownHere, knownKinds, textOf } from './known-kinds.mjs';
import { worldOf } from './world.mjs';
import { requestOf } from './souls-god.mjs';

const S = '0'.repeat(32), T = 'f'.repeat(32);
const node = (id, kind, parent, fields = {}, extra = {}) => ({ id, kind, parent, fields, pose: { frame: parent, at: [1000, 0, 2000], orientation: [1073741824, 0, 0, 0], support: { which: 1, node: parent, height: 0 } }, ...extra });
const world = (scope, rest = []) => ({ format: FORMAT, nodes: [
  { id: `${scope}-0`, kind: 'souls:place@1', parent: null, fields: { 60: 1, 89: 'souls:eden-summer' } },
  node(`${scope}-1`, 'eden:ground@1', `${scope}-0`, { 24: 64000, 25: [[0, 0, { hex: '00' }, { hex: '01' }]] }),
  ...rest,
] });
const hexOf = (t) => ({ hex: Buffer.from(t).toString('hex') });
const hashOf = (look) => createHash('sha256').update(`{${Object.keys(look).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(look[k])}`).join(',')}}`).digest('hex');
/** A look as a world's ground has it: its name and its record, with the hash of what it says. */
const lookRow = (ref, colour, more = {}) => { const look = { name: ref.split('@')[0], colour, ...more }; return [hexOf(ref), hexOf(JSON.stringify({ ...look, budget: 1, hash: hashOf(look), ref, by: 'x', born: 0 }))]; };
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
  const row = lookRow;
  const into = (own, given, of = given.map((r) => r[0])) => {
    const [target, file] = [world(T), world(S, of.map((ref, k) => node(`${S}-${k + 2}`, 'eden:sign@1', `${S}-1`, { 2: ref })))];
    if (own) target.nodes[1].fields[102] = own;
    file.nodes[1].fields[102] = given;
    const plan = importOf(file, target);
    return { set: drain(plan).flat().filter((o) => o.op === 'set').map((o) => [o.field, o.value]), said: plan.said };
  };
  const bench = row('own-bench@1', 'mine'), sign = row('beach-sign@1', 'wood'), palm = row('fan-palm@1', 'green');
  assert.deepEqual(into(null, [sign]), { set: [[102, [sign]]], said: {} });
  assert.deepEqual(into([bench], [sign, palm]), { set: [[102, [bench, sign, palm]]], said: {} });
  assert.deepEqual(into([bench, sign], [sign, palm, palm]), { set: [[102, [bench, sign, palm]]], said: {} });
  assert.deepEqual(into([bench, sign], [sign]), { set: [], said: {} });
  assert.deepEqual(into([bench], [row('own-bench@1', 'theirs'), sign]), { set: [[102, [bench, sign]]], said: { looks_kept: ['own-bench@1'] } });
  // only those its things name, with what these are made from, and none that isn't what its own hash is of
  const old = row('old-palm@1', 'dry', { extends: 'fan-palm@1' }), broken = [hexOf('odd@1'), hexOf(textOf(row('odd@1', 'wood')[1]).replace('wood', 'gold'))];
  assert.deepEqual(into(null, [sign, palm, old, broken], [old[0]]), { set: [[102, [palm, old]]], said: {} });
  assert.deepEqual(into(null, [sign, broken]), { set: [[102, [sign]]], said: { looks_broken: ['odd@1'] } });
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
  file.nodes[0].fields[176] = [['mood:horizon', 0xff9ab0]]; // soulsimulation/soulsimulation#11569: a world's own colours go with it
  file.nodes[1].fields[25] = [[0, 0, { hex: '02' }, { hex: '01' }]];
  file.nodes[1].fields[177] = [['ground:base', 0x9c3b22]];
  const plan = importOf(file, world(T));
  const edits = drain(plan);
  // The palette and the tiles (sets), then one edit per level: house, floor, chair.
  assert.deepEqual(edits[0].map((o) => [o.op, o.node, o.field]), [['set', `${T}-0`, 89], ['set', `${T}-0`, 176], ['set', `${T}-1`, 25], ['set', `${T}-1`, 177]]);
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
  assert.equal(requestOf(['import', '/w/a.json', '--claim', 'c:1a2b3c4d']).req.claim, 'c:1a2b3c4d');
  // a process from before looks were known would bring the file in: a look never goes out as an import
  const look = requestOf(['import', '/w/a.json', '--dry', '--with-land']).req;
  assert.deepEqual([look.op, look.file, look.land, 'dry' in look], ['import-look', resolve('/w/a.json'), true, false]);
  assert.throws(() => requestOf(['import', '--dry']), { code: 'usage' });
  assert.throws(() => requestOf(['import']), { code: 'usage' });
});

test('#3728: a file whose ground is larger grows the world first: its tiles are set before anything is placed', () => {
  const file = world(S, [node(`${S}-2`, 'eden:place@1', `${S}-1`, { 11: [[-64000, 0], [128000, 0], [128000, 64000], [-64000, 64000]], 20: 'eden:extent' }), node(`${S}-3`, 'eden:bench@1', `${S}-1`)]);
  file.nodes[1].fields[25] = [[-1, 0, { hex: '00' }, { hex: '01' }], [0, 0, { hex: '00' }, { hex: '01' }], [1, 0, { hex: '00' }, { hex: '01' }]];
  const edits = drain(importOf(file, world(T)));
  assert.deepEqual(edits[0].map((o) => [o.op, o.node, o.field, o.value?.length]), [['set', `${T}-1`, 25, 3]]);
  assert.deepEqual(edits[1].map((o) => [o.op, o.kind, o.fields?.[20]]), [['place', 'eden:place@1', 'eden:extent'], ['place', 'eden:bench@1', undefined]]);
});

test('a land too large for one edit goes over in several, each within what an edit holds, and only the tiles that are other', () => {
  const file = world(S), target = world(T), tile = (x, c) => [x, 0, { hex: c.repeat(4_000_000) }, { hex: '01' }];
  file.nodes[1].fields[25] = [tile(0, 'a'), tile(1, 'b'), tile(2, 'c'), tile(3, 'd'), tile(4, 'e')];
  target.nodes[1].fields[25] = [tile(1, 'b'), tile(0, 'f')];
  const edits = drain(importOf(file, target)).flat();
  assert.deepEqual(edits.map((o) => [o.op, o.node, o.field, o.rows.map((r) => r[0])]), [['rows', `${T}-1`, 25, [0, 2]], ['rows', `${T}-1`, 25, [3, 4]]]);
  // stopped after the first, and the owner has shaped a tile of it since: only the second goes over
  target.nodes[1].fields[25] = [tile(1, 'b'), tile(0, 'a'), tile(2, '9')];
  const on = drain(importOf(file, target, { had: { set: new Set(setsAsked(edits.slice(0, 1))), land: true } })).flat();
  assert.deepEqual(on.map((o) => o.rows.map((r) => r[0])), [[3, 4]]);
});

test('a thing in a slot that this world\'s own list of the kind has not stands at the very same place on the thing; one the list has stays in its slot', () => {
  const desk = node(`${S}-2`, 'eden:desk@1', `${S}-1`, { 13: [[1, 100, 760, -200, 90000, 4]] }), pot = node(`${S}-3`, 'eden:pot@1', `${S}-2`);
  pot.pose = { frame: `${S}-2`, slot: 1, at: [-150000, 0, -300000], orientation: [1073741824, 0, 0, 0], support: { which: 2 } };
  const placed = (has) => drain(importOf(world(S, [desk, pot]), world(T), { slots: (k) => (k === 'eden:desk' ? new Set(has) : null) })).flat().find((o) => o.kind === 'eden:pot@1');
  assert.deepEqual([placed([1]).slot, placed([1]).atUm, placed([1]).support], [1, [-150000, 0, -300000], undefined]);
  const on = placed([]);
  // from the slot's point in the desk's own axes, as the world and the page stand it: the slot's turn is a body's in it
  assert.deepEqual([on.slot, on.atUm, on.orientation, on.support], [undefined, [-50000, 760000, -500000], [1073741824, 0, 0, 0], { which: 1, node: `${T}-101`, height: 0 }]);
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

// What an import takes for a thing the world has. Two copies of one template (T) number new things alike; S is a stranger's.
const put = (id, kind, parent, at, fields = {}, extra = {}) => node(id, `eden:${kind}@1`, parent, fields, { pose: { frame: parent, at: at.map((v) => v * 1e6), orientation: [1073741824, 0, 0, 0], support: { which: 1, node: parent, height: 0 } }, ...extra });
const brought = (plan) => { let n = 900; return drain(plan, (ops) => Object.fromEntries(ops.filter((o) => o.op !== 'set').map((o) => [o.name, `${T}-${n++}`]))).flat(); };
const said = (ops) => ops.map((o) => (o.op === 'place' ? `${o.kind.slice(5, -2)} ${o.fields[4] ?? ''} in ${o.in.slice(-4)} at ${o.atUm.map((v) => v / 1e6)}` : `${o.op} ${o.node ?? o.type}`));
const G = `${T}-1`, GS = `${S}-1`;

test('two copies of a template: what each owner placed has one number and is two things; nothing here changes, and the file\'s come in', () => {
  const bench = put(`${T}-20`, 'bench', G, [1, 0, 1], { 4: 'by the pond' });
  const mine = world(T, [bench, put(`${T}-340`, 'chair', G, [9, 0, 3], { 4: 'Grandmother\'s chair' }), put(`${T}-342`, 'chair', G, [12, 0, 3], { 4: 'Uncle\'s chair' })]);
  const file = world(T, [bench, put(`${T}-340`, 'chair', G, [-14, 0, 6], { 4: 'Friend\'s chair' }), put(`${T}-342`, 'chair', G, [-14, 0, 9])]);
  const plan = importOf(file, mine);
  assert.deepEqual(said(brought(plan)), [`chair Friend's chair in 0-${'1'} at -14,0,6`.replace('0-1', 'ff-1'), 'chair  in ff-1 at -14,0,9']);
  const { twins, ...rest } = keptSaid(plan, file, mine, (f) => f);
  assert.deepEqual(twins, [{ thing: `${T}-340`, kind: 'eden:chair', yours: 'Grandmother\'s chair', theirs: 'Friend\'s chair', at: '9,3', new: `${T}-900`, new_at: '-14,6' }, { thing: `${T}-342`, kind: 'eden:chair', yours: 'Uncle\'s chair', at: '12,3', new: `${T}-901`, new_at: '-14,9' }]);
  assert.deepEqual(rest, {});
  // the same file once more, now that all of it stands: nothing is sent, whatever numbers it has here
  const now = { ...mine, nodes: [...mine.nodes, { ...file.nodes[3], id: `${T}-900` }, { ...file.nodes[4], id: `${T}-901` }] };
  assert.deepEqual(brought(importOf(file, now)), []);
});

test('the only one of its kind on each side is two things, and what stands on the file\'s stays on the file\'s; each of the world\'s is one of the file\'s at most', () => {
  const mine = world(S, [put(`${S}-50`, 'table', GS, [5, 0, 5], { 4: 'mine' })]);
  assert.deepEqual(said(brought(importOf(world(T, [put(`${T}-340`, 'table', G, [-40, 0, 12], { 4: 'theirs' }), put(`${T}-341`, 'cup', `${T}-340`, [0, 1, 0])]), mine))), ['table theirs in 00-1 at -40,0,12', 'cup  in -900 at 0,1,0']);
  const lamp = world(T, [put(`${T}-340`, 'lamp', G, [5, 0, 5], { 4: 'mine' })]);
  assert.deepEqual(said(brought(importOf(world(T, [put(`${T}-350`, 'lamp', G, [-9, 0, 1]), put(`${T}-60`, 'house', G, [20, 0, 20]), put(`${T}-340`, 'lamp', `${T}-60`, [1, 0, 1])]), lamp))), ['lamp  in ff-1 at -9,0,1', 'house  in ff-1 at 20,0,20', 'lamp  in -901 at 1,0,1']);
  // two alike at one place are two: the world has one of them
  const two = [2, 3].map((n) => put(`${S}-${n}`, 'post', GS, [1, 0, 1]));
  assert.equal(brought(importOf(world(S, two), world(T, [put(`${T}-70`, 'post', G, [1, 0, 1])]))).length, 1);
});

test('soulsimulation/soulsimulation#11065: a hill comes in without boxes as it stood; whatever else has none in the file goes as it always did', () => {
  const box = [[0, 0, 500, 500, 0, 0, 1000]], bounds_mm = [200000, 40000, 200000], unboxed = (kind) => standsUnboxed({ hill: { owner: 'place', geometry: { bounds_mm } }, place: { owner: 'place', geometry: { bounds_mm } }, street: { owner: 'place' } }[kind.split(/[:@]/)[1]] ?? { owner: 'thing', geometry: { bounds_mm } });
  const rest = [put(`${S}-3`, 'bench', GS, [3, 0, 3], { 12: box }), put(`${S}-4`, 'chair', GS, [5, 0, 5]), put(`${S}-5`, 'street', GS, [0, 0, 0], { 16: [[0, 5], [9, 5]] }), put(`${S}-6`, 'place', GS, [0, 0, 0], { 11: [[0, 0], [9, 0], [0, 9]] })];
  const hill = (n, more = {}) => put(`${S}-${n}`, 'hill', GS, [110, 0, -70 * n], more), solids = (p) => drain(p).flat().filter((o) => o.op === 'place').map((o) => [o.kind.split(/[:@]/)[1], o.fields[12]]);
  assert.deepEqual(solids(importOf(world(S, [hill(2), hill(7, { 12: box }), ...rest]), world(T), { unboxed })), [['hill', []], ['hill', box], ['bench', box], ['chair', undefined], ['street', undefined], ['place', undefined]]);
  // a file with no such place in it is sent word for word as if nobody had asked
  assert.deepEqual(drain(importOf(world(S, rest), world(T), { unboxed })), drain(importOf(world(S, rest), world(T))));
  // the same hill here already stays as it is: nothing is set on it, and it is not said to differ
  const here = importOf(world(S, [hill(2)]), world(T, [put(`${T}-2`, 'hill', G, [110, 0, -140], { 12: [] })]), { unboxed });
  assert.deepEqual([drain(here), here.kept?.length ?? 0], [[], 0]);
  // #11240: one copied in its own world (`clone`) has none either
  const own = world(T, [put(`${T}-2`, 'hill', G, [110, 0, -140])]), copied = importOf(cloneFile(own.nodes, `${T}-2`, { at: [-90, 40] }).file, own, { copy: true, unboxed });
  assert.deepEqual(solids(copied), [['hill', []]]);
  // by the record: a thing (a chair, a load that is carried), and a place with boxes, ways or a building's plan of its own, are none
  for (const [entry, is] of [[{ owner: 'place', geometry: { bounds_mm } }, true], [{ owner: 'thing', geometry: { bounds_mm } }, false], [{ owner: 'place', geometry: { bounds_mm, solids_mm: box } }, false], [{ owner: 'place', geometry: { bounds_mm, stairs: [] } }, false],
    [{ owner: 'place', geometry: { bounds_mm, floors: [] } }, false], [{ owner: 'place', geometry: { bounds_mm }, building: {} }, false], [undefined, false]]) assert.equal(standsUnboxed(entry), is, JSON.stringify(entry));
});

test('a lake, a hill, a street and a named area are of the land: they come with it, and stay away with it, counted, with what is in them', () => {
  const drawn = (id, g, kind, x, more = {}) => put(id, kind, g, [0, 0, 0], { 11: [[x, 0], [x + 9, 0], [x, 9]], ...more });
  const theirs = [drawn(`${S}-9`, GS, 'place', 50, { 18: -200, 20: 'eden:water' }), drawn(`${S}-10`, GS, 'place', 80, { 28: 1 }), put(`${S}-11`, 'street', GS, [0, 0, 0], { 16: [[0, 5], [9, 5]] }), put(`${S}-12`, 'floor', `${S}-11`, [0, 0, 0]), put(`${S}-13`, 'punt', GS, [52, 0, 1], {}, { pose: { frame: GS, at: [52e6, 0, 1e6], orientation: [1073741824, 0, 0, 0], support: { which: 3, node: `${S}-9` } } }), put(`${S}-14`, 'chair', GS, [3, 0, 3])];
  const file = world(S, theirs), mine = world(T, [drawn(`${T}-9`, G, 'place', 0), put(`${T}-20`, 'bench', G, [1, 0, 1])]), high = (h) => ({ heights: { there: () => 0, here: () => h } });
  // the ground is 3 m higher here: the chair goes up, and no lake with it
  const plan = importOf(file, mine, high(3e6)), counted = Object.fromEntries(Object.entries(plan.said.with_the_land).map(([k, of]) => [k, of.length]));
  assert.deepEqual(said(brought(plan)), ['chair  in ff-1 at 3,3,3']);
  assert.deepEqual([counted, plan.said.with_the_land_in_them, plan.land_fits], [{ 'eden:place': 2, 'eden:street': 1 }, 2, false]);
  assert.match(keptSaid(plan, file, mine, (f) => f).take_land, /^only into a world where nothing stands/);
  // into a world where nothing stands, and where the creator takes the land, all of it comes as it is in the file
  for (const p of [importOf(file, world(T), high(3e6)), importOf(file, mine, { land: true, ...high(0) })]) assert.deepEqual([p.said.with_the_land, said(brought(p).filter((o) => o.op === 'place'))], [undefined, ['place  in ff-1 at 0,0,0', 'place  in ff-1 at 0,0,0', 'street  in ff-1 at 0,0,0', 'chair  in ff-1 at 3,0,3', 'punt  in ff-1 at 52,0,1', 'floor  in -902 at 0,0,0']]);
  // one that came with its land and stopped goes on with it, though something of it stands now, and something of the owner's
  const on = importOf(file, world(T, [put(`${T}-70`, 'chair', G, [3, 0, 3]), put(`${T}-71`, 'bench', G, [9, 0, 9])]), { had: { matched: new Map([[`${S}-0`, `${T}-0`], [GS, G]]), placed: new Map([[`${S}-14`, `${T}-70`]]), land: true }, ...high(0) });
  assert.deepEqual([on.said.with_the_land, brought(on).length], [undefined, 5]);
  // one drawn here already is that one, and what is in it comes
  const shared = importOf(world(T, [drawn(`${T}-9`, G, 'place', 0), put(`${T}-60`, 'duck', `${T}-9`, [1, 0, 1])]), mine, high(3e6));
  assert.deepEqual([shared.said.with_the_land, said(brought(shared))], [undefined, ['duck  in 0-9 at 1,0,1'.replace('0-9', 'ff-9')]]);
});

test('the file\'s land is offered, and taken, only where it leaves the ground under what stands here as it is', () => {
  const mine = world(T, [put(`${T}-20`, 'house', G, [10, 0, 0])]), half = () => [4e6, 3e6], fits = (here) => importOf(world(S), mine, { half, heights: { there: () => 0, here } }).land_fits;
  assert.equal(importOf(world(S), mine, { land: true, half, heights: { there: () => 0, here: () => 1e6 } }).land_fits, false, 'asked for, it is still said not to fit');
  assert.equal(importOf(world(S), world(T, [put(`${T}-21`, 'chair', G, [0, 0, 0])]), { heights: { there: () => 0, here: () => 1e6 } }).land_fits, false, 'a chair at the middle stands there');
  assert.deepEqual([fits(() => 0), fits((x) => (x > 20e6 ? 1e6 : 0)), fits((x) => (x > 13e6 ? 1e6 : 0)), fits(() => null)], [true, true, false, false]);
});

test('a house that comes in anew has its own chair in it, though the world\'s has a chair of the same number at the same place in it', () => {
  const at = (x) => [put(`${T}-60`, 'house', G, [x, 0, 0]), put(`${T}-61`, 'chair', `${T}-60`, [1, 0, 1])], plan = importOf(world(T, at(30)), world(T, at(0)));
  assert.deepEqual(said(brought(plan)), ['house  in ff-1 at 30,0,0', 'chair  in -900 at 1,0,1']);
  assert.equal(plan.twins.length, 1, 'only the house is a twin: the chair is where the file has it, in the new one');
});

test('a doorway is the world\'s by what it joins, not by its number', () => {
  const rooms = (n, x) => [put(`${T}-${n}`, 'room', G, [x, 0, 0], { 12: [[{ id: `${T}-400` }, 7]] }, { links: [{ id: `${T}-400`, type: 'souls:way', ends: [`${T}-${n}`, `${T}-${n + 1}`], owner: 0 }] }), put(`${T}-${n + 1}`, 'room', G, [x, 0, 9])];
  assert.deepEqual(said(brought(importOf(world(T, rooms(360, 40)), world(T, rooms(350, 0))))), ['room  in ff-1 at 40,0,0', 'room  in ff-1 at 40,0,9', 'link souls:way']);
  assert.deepEqual(brought(importOf(world(T, rooms(350, 0)), world(T, rooms(350, 0)))), []);
});

test('an import that goes on takes no thing it placed itself for another of the file\'s', () => {
  const chair = (n, x, name) => put(`${T}-${n}`, 'chair', G, [x, 0, x], { 4: name }), file = world(T, [chair(350, 1, 'A'), chair(340, 2, 'B'), chair(341, 3, 'C')]);
  const had = { matched: new Map([[`${T}-0`, `${T}-0`], [G, G]]), placed: new Map([[`${T}-350`, `${T}-340`]]) }; // this world's next number was 340
  assert.deepEqual(said(brought(importOf(file, world(T, [chair(340, 1, 'A')]), { had }))), ['chair B in ff-1 at 2,0,2', 'chair C in ff-1 at 3,0,3']);
});

test('names, turns and the land stay as the world has them and are named; a word takes the file\'s; land comes into a world where nothing stands', () => {
  const house = (fields) => put(`${T}-20`, 'house', G, [5, 0, 5], fields), mine = world(T, [house({ 4: 'My home', 30: 'red' })]), file = world(T, [house({ 4: 'House', 31: 'oak' })]);
  mine.nodes[0].fields[89] = 'souls:dusk'; mine.nodes[1].fields[25] = [[0, 0, { hex: '05' }, { hex: '01' }]]; file.nodes[1].fields[103] = 'souls:grass';
  file.nodes[2].pose = { ...file.nodes[2].pose, orientation: [0, 0, 1073741824, 0] };
  const plan = importOf(file, mine, { heights: { here: () => 0, there: () => 0 } });
  assert.deepEqual(brought(plan), []);
  assert.deepEqual(keptSaid(plan, file, mine, (f) => `god import w ${f}`), { yours_kept: [{ thing: `${T}-20`, kind: 'eden:house', yours: 'My home', theirs: 'House', differs: ['name', 'field 31', 'turn'] }], take_theirs: 'god import w --over-mine', land_kept: ['sky', 'land', 'ground cover'], take_land: 'god import w --with-land' });
  assert.deepEqual(brought(importOf(file, mine, { over: true })).map((o) => [o.node, o.field, o.value]), [[`${T}-20`, 4, 'House'], [`${T}-20`, 31, 'oak']]);
  assert.deepEqual(brought(importOf(file, mine, { land: true })).map((o) => o.field), [89, 25, 103]);
  assert.deepEqual(brought(importOf(file, { ...mine, nodes: mine.nodes.slice(0, 2) })).map((o) => o.field ?? o.kind), [89, 25, 103, 'eden:house@1']);
});

test('the land stays, so a thing stands on this one\'s ground, a house with all in it by one height; where there is none, or it is too uneven for a house, that is said before', () => {
  const file = world(S, [put(`${S}-2`, 'house', GS, [10, 2, 0]), put(`${S}-3`, 'floor', `${S}-2`, [0, 0, 0]), put(`${S}-4`, 'chair', `${S}-3`, [1, 0, 1]), put(`${S}-5`, 'table', GS, [20, 2, 0]), put(`${S}-6`, 'cup', GS, [20.4, 3, 0], {}, { pose: { frame: GS, at: [20.4e6, 3e6, 0], orientation: [1073741824, 0, 0, 0], support: { which: 1, node: `${S}-5`, height: 0 } } })]);
  const mine = world(T, [put(`${T}-9`, 'tree', G, [0, 0, 0])]), there = () => 2e6, half = () => [4e6, 3e6];
  const plan = importOf(file, mine, { half, heights: { there, here: (x) => (x >= 20.2e6 ? 9e6 : 5e6) } });
  assert.deepEqual(plan.nowhere, []);
  // the cup goes up with its table, not by the higher ground under itself
  assert.deepEqual(said(brought(plan)), ['house  in ff-1 at 10,5,0', 'table  in ff-1 at 20,5,0', 'cup  in ff-1 at 20.4,6,0', 'floor  in -900 at 0,0,0', 'chair  in -903 at 1,0,1']);
  const no = (here) => importOf(file, mine, { half, heights: { there, here } }).nowhere.map((n) => n.kind);
  assert.deepEqual(no((x) => (x > 13e6 ? 5.6e6 : 5e6)), ['eden:house@1'], 'a step of 0.6 m under its corner');
  assert.deepEqual(no((x) => (x > 15e6 ? null : 5e6)), ['eden:table@1', 'eden:cup@1']);
  assert.deepEqual(importOf(file, mine, { land: true, half, heights: { there, here: () => null } }).nowhere, []);
});

test('what a friend pushed a little, or made wider, is the owner\'s, and stays; two close together are never taken for each other', () => {
  const half = () => [250_000, 250_000, 900_000], at = (x, z) => [x, 0, z], own = world(T, [put(`${T}-20`, 'chair', G, at(5, 5), { 4: 'North' }), put(`${T}-21`, 'chair', G, at(5.6, 5), { 4: 'South' })]);
  const differ = (p) => p.kept.map((k) => [k.here.id.slice(-2), k.stays.join()]);
  const pushed = importOf(world(T, [put(`${T}-20`, 'chair', G, at(4.7, 5), { 4: 'North' }), put(`${T}-21`, 'chair', G, at(5.6, 5), { 4: 'South' })]), own, { half });
  assert.deepEqual([said(brought(pushed)), differ(pushed)], [[], [['20', 'place']]]);
  assert.deepEqual(keptSaid(pushed, own, own, (f) => f), { yours_kept: [{ thing: `${T}-20`, kind: 'eden:chair', yours: 'North', differs: ['place'], at: '5,5', theirs_at: '4.7,5' }] });
  // the friend gave each the other's place: each of the owner's is the one that stands there
  const swapped = importOf(world(T, [put(`${T}-20`, 'chair', G, at(5.6, 5), { 4: 'North' }), put(`${T}-21`, 'chair', G, at(5, 5), { 4: 'South' })]), own, { half });
  assert.deepEqual([said(brought(swapped)), differ(swapped)], [[], [['21', '4'], ['20', '4']]]);
  // the north one put where it meets the south one, which the friend has too: not the south one, and no longer where the owner's stands
  const near = importOf(world(T, [put(`${T}-20`, 'chair', G, at(5.6, 5.45), { 4: 'North' }), put(`${T}-21`, 'chair', G, at(5.6, 5), { 4: 'South' })]), own, { half });
  assert.deepEqual([said(brought(near)), near.twins.length], [['chair North in ff-1 at 5.6,0,5.45'], 1]);
  // a cup of the same number on the shelf above
  const cup = (y) => world(T, [put(`${T}-20`, 'cup', G, [5, y, 5])]);
  assert.equal(brought(importOf(cup(1), cup(0), { half: () => [50_000, 50_000, 100_000] })).length, 1);
  const kitchen = (w) => world(T, [put(`${T}-20`, 'hall', G, at(9, 9)), put(`${T}-21`, 'floor', `${T}-20`, at(0, 0)), put(`${T}-22`, 'room', `${T}-21`, at(0, 1), { 11: [[0, 0], [w, 0], [w, 4000], [0, 4000]] }), put(`${T}-23`, 'stove', `${T}-22`, at(1, 1))]);
  const wider = importOf(kitchen(5000), kitchen(4000), { half: () => null });
  assert.deepEqual([said(brought(wider)), differ(wider)], [[], [['22', '11']]]);
});

test('of several at one spot, those that say most alike are one, whatever their numbers', () => {
  const floors = (a, b) => world(T, [put(`${T}-20`, 'hall', G, [9, 0, 9]), put(`${T}-${a}`, 'floor', `${T}-20`, [0, 0, 0], { 5: 0, 14: 'ground' }), put(`${T}-${b}`, 'floor', `${T}-20`, [0, 0, 0], { 5: 1, 14: 'upper' }), put(`${T}-30`, 'lamp', `${T}-${b}`, [1, 0, 1])]);
  const plan = importOf(floors(21, 22), floors(22, 21));
  assert.deepEqual([brought(plan), plan.kept, plan.ids.get(`${T}-21`)], [[], [], `${T}-22`]);
});

test('what has no room beside a thing of the owner\'s stays away with all in and on it, named; the rest comes', () => {
  const file = world(S, [put(`${S}-20`, 'table', GS, [5, 0, 5], { 4: 'Friend\'s table' }), put(`${S}-21`, 'cup', `${S}-20`, [0, 1, 0]), put(`${S}-22`, 'bench', GS, [20, 0, 20])]), mine = world(T, [put(`${T}-20`, 'piano', G, [5, 0, 5], { 4: 'My piano' })]);
  const plan = importOf(file, mine), first = plan.next(), name = first.find((o) => /:table/.test(o.kind)).name;
  assert.equal(plan.leave(name, `${T}-999`), false, 'nothing of the world\'s by that number');
  assert.equal(plan.leave(name, `${T}-20`), true);
  assert.deepEqual(said(brought(plan)), ['bench  in ff-1 at 20,0,20']);
  // what rests on it there and is the owner's here is no thing that stayed away
  const G0 = `${T}-1`, on = (id, node) => put(id, 'lamp', G0, [9, 1, 9], {}, { pose: { frame: G0, at: [9e6, 1e6, 9e6], orientation: [1073741824, 0, 0, 0], support: { which: 1, node } } });
  const rests = importOf(world(T, [put(`${T}-30`, 'table', G0, [9, 0, 9]), on(`${T}-31`, `${T}-30`)]), world(T, [put(`${T}-40`, 'desk', G0, [9, 0, 9]), on(`${T}-31`, `${T}-40`)]));
  rests.leave(rests.next()[0].name, `${T}-40`);
  assert.equal(rests.no_room[0].inside, 0);
  assert.deepEqual([plan.left(), keptSaid(plan, file, mine, (f) => f)], [0, { no_room: [{ kind: 'eden:table', theirs: 'Friend\'s table', at: '5,5', thing: `${T}-20`, yours: 'My piano', with_in_it: 1 }] }]);
});

test('--over-mine takes the name of a lake, not its level, while the land is the owner\'s', () => {
  const lake = (name, level) => world(T, [put(`${T}-30`, 'place', G, [0, 0, 0], { 4: name, 11: [[0, 0], [9, 0], [0, 9]], 18: level }), put(`${T}-20`, 'bench', G, [9, 0, 9])]), sets = (how) => importOf(lake('Lake', -1200), lake('My lake', -200), { over: true, ...how }).next().map((o) => o.field);
  assert.deepEqual([sets({}), sets({ land: true })], [[4], [4, 18]]);
  const level = importOf(lake('My lake', -1200), lake('My lake', -200)), says = keptSaid(level, world(S), world(T), (f) => f);
  assert.deepEqual([says.yours_kept[0].differs, says.take_theirs], [['field 18'], undefined], 'what the word does not take, it is not offered for');
});

test('soulsimulation/soulsimulation#11065: in worlds of any make, what an import would bring is what it brings, and every thing of the file is accounted for', () => {
  const A = '0'.repeat(32), G = `${A}-1`;
  let seed = 7; // the same worlds every time
  const R = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
  const node = (id, kind, parent, at, fields = {}) => ({ id, kind, parent, fields, pose: { frame: parent, at: at.map((v) => v * 1e6), orientation: [1073741824, 0, 0, 0], support: { which: 1, node: parent, height: 0 } } });
  const base = () => [{ id: `${A}-0`, kind: 'souls:place@1', parent: null, fields: {} }, node(G, 'eden:ground@1', `${A}-0`, [0, 0, 0], { 25: [[0, 0, { hex: '00' }]] })];
  const grow = (nodes, many, from) => { for (let k = 0; k < many; k++) {
    const houses = nodes.filter((n) => n.kind === 'eden:house@1'), what = R(8), id = `${A}-${from + k}`;
    if (what < 2) nodes.push(node(id, 'eden:house@1', G, [R(4) * 20, 0, R(3) * 20]));
    else if (what === 2) nodes.push(node(id, 'eden:lake@1', G, [0, 0, 0], { 11: [[R(3), 0], [9, 0], [9, 9]] }));
    else nodes.push(node(id, 'eden:chair@1', houses.length && what > 3 ? houses[R(houses.length)].id : G, [R(3), 0, R(3)], { 5: R(2) }));
  } return nodes; };
  const solid = (kind) => /house|chair/.test(kind), at = (n) => String(n.pose.at), total = { no_room: 0, off_land: 0, land: 0 };
  // a world that takes no thing through another, and no house at its east edge; it names the pair, but not which is past the edge
  const refuses = (nodes, ops, stood) => {
    if (ops.some((o) => o.kind === 'eden:house@1' && o.atUm[0] === 60e6)) return 'edge';
    const here = (id) => stood?.some(([f, n]) => { const by = Number(id.slice(33)) - Number(f.slice(33)); return by >= 0 && by < n; });
    for (const o of ops) if (o.op === 'place' && solid(o.kind)) {
      const other = nodes.find((n) => n.parent === o.in && solid(n.kind) && at(n) === String(o.atUm) && !here(n.id))?.id ?? (stood ? undefined : ops.find((x) => x.name < o.name && x.in === o.in && solid(x.kind) && String(x.atUm) === String(o.atUm))?.name);
      if (other !== undefined) return [o.name, other];
    }
    return null;
  };
  let made = 1000;
  for (let world = 0; world < 300; world++) {
    const both = grow(base(), R(8), 20), mine = grow(structuredClone(both), R(6), 100), theirs = grow(structuredClone(both), R(12), 200), file = { format: FORMAT, nodes: theirs };
    for (const marked of [false, true]) {
      const nodes = structuredClone(mine), plan = () => importOf(file, { format: FORMAT, nodes: structuredClone(mine) }, { heights: { here: () => 0, there: () => 0 } }), look = plan(), real = plan();
      for (let ops; (ops = look.next());) look.took(Object.fromEntries(ops.map((o) => [o.name, `${A}-${made++}`])));
      for (let ops; (ops = real.next());) {
        const no = refuses(nodes, ops, marked ? real.stoodHere() : null);
        if (no) { assert.ok(no === 'edge' ? real.narrow() : real.leave(...no)); continue; }
        const names = {};
        for (const o of ops) { names[o.name] = `${A}-${made++}`; nodes.push({ id: names[o.name], kind: o.kind, parent: o.in, pose: { at: o.atUm } }); }
        real.took(names);
      }
      const away = [...real.no_room, ...real.off_land].reduce((n, x) => n + 1 + x.inside, 0), land = (p) => Object.values(p.said.with_the_land ?? {}).flat().length + (p.said.with_the_land_in_them ?? 0), why = `world ${world}`;
      assert.equal(look.counts.placed, real.counts.placed + away, why);
      assert.deepEqual([look.counts.matched, look.said, look.left(), real.left()], [real.counts.matched, real.said, 0, 0], why);
      assert.equal(real.counts.matched + real.counts.placed + away + land(real), theirs.length, why);
      assert.equal(cameSaid(real).startsWith(`${real.counts.placed} thing`), true);
      assert.equal(/Nothing stayed away/.test(cameSaid(real)), away + land(real) === 0, why);
      if (marked) assert.ok(real.no_room.every((x) => !x.beside), why); // its own things stand through each other, as they did there
      total.no_room += real.no_room.length; total.off_land += real.off_land.length; total.land += land(real);
    }
  }
  assert.ok(Object.values(total).every((n) => n > 50), JSON.stringify(total)); // each of them came up
});

test('kinds this world\'s release knows are asked for with the first things of them, each by the name the release has it under', () => {
  const pin = (kind, c) => `${kind}@1220${c.repeat(64)}`, bowl = lookRow('core-bowl@2', 'blue'), hash = (row) => JSON.parse(textOf(row[1])).hash;
  const known = knownKinds(['{1: "eden:mug"}', `# souls-kind-known page ${pin('eden:shelf', 'a')} 2 1,2`, `# souls-kind-known file ${pin('eden:bowl', 'b')} 0 2=${hash(bowl)}`, `# souls-kind-known page ${pin('eden:rug', 'c')} 0 1`, '# souls-kind-known page eden:plain 0 1', '# souls-kind-known'].join('\n'));
  assert.deepEqual([...known.keys()], ['eden:shelf', 'eden:bowl', 'eden:rug']);
  const mug = pin('eden:mug', 'd'), definition = 'souls:kind@1220ee', of = (rows, looks = [bowl]) => { const f = world(S, rows); f.nodes[1].fields[102] = looks; return f; };
  const thing = (n, kind, ref, more = {}) => node(`${S}-${n}`, pin(kind, 'f'), `${S}-1`, ref ? { 2: hexOf(ref) } : {}, more);
  const come = (file, how = {}) => { const target = world(T), plan = importOf(file, target, { pinned: [mug, 'eden:ground@1'], known, definition, without: true, ...how }); return { edits: drain(plan), plan, target }; };
  const shelf = thing(2, 'eden:shelf', 'core-shelf@1'), on = { ...thing(3, 'eden:bowl', 'core-bowl@2'), parent: `${S}-2` };
  const { edits, plan } = come(of([shelf, on, thing(4, 'eden:shelf', 'core-shelf@2'), thing(5, 'eden:mug')])), places = edits.flat().filter((o) => o.op === 'place');
  assert.deepEqual(places.map((o) => [o.kind, o.in]), [[definition, `${T}-0`], [definition, `${T}-0`], [pin('eden:shelf', 'a'), `${T}-1`], [pin('eden:shelf', 'a'), `${T}-1`], [mug, `${T}-1`], [pin('eden:bowl', 'b'), places.length ? plan.ids.get(`${S}-2`) : '']]);
  // the full name alone goes over, and it is the world's own: nothing of the file is in it
  assert.deepEqual(places.slice(0, 2).map((o) => o.fields), [pin('eden:shelf', 'a'), pin('eden:bowl', 'b')].map((full) => ({ 2: hexOf(full) })));
  assert.deepEqual(plan.said, { new_kinds: { 'eden:shelf': 2, 'eden:bowl': 1 } });
  assert.equal(plan.counts.placed, 4, 'a kind is no thing');
  assert.deepEqual(plan.stands(), { now: 6, of: 6, stood: 0 });
  assert.equal(cameSaid(plan), '4 things of the file came in. 3 things of the file brought 2 kinds this world did not have (`new_kinds`). Nothing stayed away.');
  // in a world of a release that knows none, and once it has them
  assert.deepEqual(come(of([shelf]), { known: new Map() }).plan.said.left_out, { 'eden:shelf': 1 });
  const again = come(of([shelf]), { pinned: [mug, 'eden:ground@1', ...Object.keys(knownHere(known, [pin('eden:shelf', 'a')]))] });
  assert.deepEqual([again.edits.flat().map((o) => o.kind), again.plan.said], [[pin('eden:shelf', 'a')], {}]);
});

test('a kind the file has otherwise than this world\'s release is never taken for the release\'s in silence', () => {
  const pin = (kind, c) => `${kind}@1220${c.repeat(64)}`, bowl = lookRow('core-bowl@2', 'blue'), theirs = lookRow('core-bowl@2', 'red'), rug = lookRow('core-rug@1', 'loud'), hash = JSON.parse(textOf(bowl[1])).hash;
  const known = knownKinds([`# souls-kind-known file ${pin('eden:bowl', 'b')} 0 2=${hash}`, `# souls-kind-known page ${pin('eden:rug', 'c')} 0 1`].join('\n'));
  const come = (kind, ref, looks) => { const file = world(S, [node(`${S}-2`, pin(kind, 'f'), `${S}-1`, ref ? { 2: hexOf(ref) } : {})]); file.nodes[1].fields[102] = looks; const plan = importOf(file, world(T), { pinned: ['eden:ground@1'], known, definition: 'souls:kind@1', without: true }), ops = drain(plan).flat(); return [ops.filter((o) => o.op === 'place').length, ops.find((o) => o.op === 'set')?.value.length ?? 0, plan.said]; };
  assert.deepEqual(come('eden:bowl', 'core-bowl@2', [bowl]), [2, 1, { new_kinds: { 'eden:bowl': 1 } }]);
  // one that only its look draws stays away: another look under that name, another version, none, one that is another thing's
  const away = [0, 0, { no_look: ['eden:bowl'], left_out: { 'eden:bowl': 1 } }];
  for (const [ref, looks] of [['core-bowl@2', [theirs]], ['core-bowl@3', [lookRow('core-bowl@3', 'blue')]], ['core-bowl@2', []], ['', [bowl]], ['core-rug@1', [rug]]]) assert.deepEqual(come('eden:bowl', ref, looks), away, ref);
  // one the page draws by its name comes as the page draws it, is named, and the file's look of it stays away
  const other = [2, 0, { new_kinds: { 'eden:rug': 1 }, as_released: { 'eden:rug': 1 } }];
  assert.deepEqual(come('eden:rug', 'core-rug@1', []), [2, 0, { new_kinds: { 'eden:rug': 1 } }]);
  for (const [ref, looks] of [['core-rug@1', [rug]], ['core-rug@7', []]]) assert.deepEqual(come('eden:rug', ref, looks), other, ref);
  // the same file again, now that the world has the kind by its name alone: the file's look still stays away, and the answer says it again
  const again = world(S, [node(`${S}-2`, pin('eden:rug', 'f'), `${S}-1`, { 2: hexOf('core-rug@1') })]), had = world(T, [node(`${T}-100`, 'souls:kind@1', `${T}-0`, { 1: pin('eden:rug', 'c'), 2: { hex: '' } })]);
  again.nodes[1].fields[102] = [rug];
  const twice = importOf(again, had, { pinned: ['eden:ground@1', pin('eden:rug', 'c')], known, definition: 'souls:kind@1', without: true });
  assert.deepEqual([drain(twice).flat().map((o) => o.op), twice.said], [['place'], { as_released: { 'eden:rug': 1 } }]);
  // one that names another kind's look would be drawn as that kind: it stays away
  for (const ref of ['core-house@1', 'rug']) assert.deepEqual(come('eden:rug', ref, []), [0, 0, { no_look: ['eden:rug'], left_out: { 'eden:rug': 1 } }], ref);
});
