import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calledOf, cloneFile, groundedOps, moveByOps, roomsSaid } from './things.mjs';
import { creatorPageText, opsOf } from './souls-god.mjs';
import { importOf } from './genesis.mjs';

// A world: root, the open ground, a bench resting on it, a house on it with a room holding a chair, a doorway between
// the room and a place on the ground.
const pose = (at, extra = {}) => ({ frame: null, at, orientation: [1_000_000, 0, 0, 0], support: { which: 1, node: 'g', height: 0 }, ...extra });
const nodes = [
  { id: 'w', kind: 'eden:world@1', parent: null, fields: { 89: 'souls:dusk' } },
  { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: { 24: 24000 } },
  { id: 'p', kind: 'eden:place@1', parent: 'g', fields: { 11: [[0, 0], [1000, 0], [1000, 1000]] } },
  { id: 'b', kind: 'eden:bench@1', parent: 'g', fields: { 1: { hex: '6262' } }, pose: pose([10_000_000, 2_000_000, 5_000_000]) },
  { id: 'h', kind: 'eden:house@1', parent: 'g', fields: {}, pose: pose([40_000_000, 1_000_000, 0]) },
  { id: 'r', kind: 'eden:room@1', parent: 'h', fields: { 22: [[{ id: 'l' }, 'x', 0, 0, 0, 900, 2000]] }, pose: pose([0, 0, 0], { support: { which: 1, node: 'h', height: 0 } }), links: [{ id: 'l', type: 'eden:doorway', ends: ['r', 'p'], owner: 0 }] },
  { id: 'c', kind: 'eden:chair@1', parent: 'r', fields: {}, pose: pose([1_000_000, 0, 0], { support: { which: 1, node: 'r', height: 0 } }) },
];
// The ground rises 1 mm a metre eastward: µm in, µm out.
const lift = (x) => Math.round(x / 1000);

test('move --by keeps facing, support and height over the ground; what is inside rides along', () => {
  const out = moveByOps(nodes, ['b', 'h', 'c'], [3, -1], { ground: 'g', lift });
  assert.equal(out.ops.length, 2, 'the chair rides with its house');
  assert.deepEqual(out.ops[0], { op: 'move', node: 'b', atUm: [13_000_000, 2_003_000, 4_000_000], orientation: [1_000_000, 0, 0, 0], support: { which: 1, node: 'g', height: 0 } });
  assert.equal(moveByOps(nodes, ['b'], [1, 0], { yaw: Math.PI, ground: 'g', lift }).ops[0].orientation[2], 1 << 30);
  assert.deepEqual([[1, 0], [0, 0]].map((by) => moveByOps(nodes, ['b'], by, { yaw: 1, ground: 'g', lift }).says), ['moved 1 by (1, 0) m, and turned to 57.3 degrees: it faces south-east now', 'turned 1 to 57.3 degrees: it faces south-east now'], 'a turn is not told as a move of 0 m');
  // #11607: higher, or lower: it rests on nothing then
  const up = moveByOps(nodes, ['b'], [0, 0], { up: 1.5, ground: 'g', lift }), flat = moveByOps(nodes, ['b'], [0, 0], { ground: 'g', lift });
  assert.deepEqual([up.ops[0].atUm[1] - flat.ops[0].atUm[1], up.ops[0].support, up.says], [1_500_000, { which: 0 }, 'moved 1 1.5 m up']);
  assert.equal(moveByOps(nodes, ['b'], [1, 0], { up: -0.2, ground: 'g', lift }).says, 'moved 1 by (1, 0) m and 0.2 m down');
  assert.equal(moveByOps(nodes, ['b'], [1, 0], { ground: 'g', lift: () => null }).code, 'move.off-the-ground');
  assert.equal(moveByOps(nodes, ['nope'], [1, 0], {}).code, 'move.where');
  assert.deepEqual(moveByOps(nodes, ['p'], [1, 2], {}).ops, [{ op: 'set', node: 'p', field: 11, value: [[1000, 2000], [2000, 2000], [2000, 3000]] }]);
});

test('clone copies a thing and all in it, with its doorway, one step away, as an import', () => {
  const made = cloneFile(nodes, 'h', { count: 2, ground: 'g', lift, width: 4000 });
  const copies = made.file.nodes.filter((n) => n.id.startsWith('clone-'));
  assert.equal(copies.length, 6);
  const tops = copies.filter((n) => n.parent === 'g');
  assert.deepEqual(tops.map((n) => n.pose.at), [[46_000_000, 1_006_000, 0], [52_000_000, 1_012_000, 0]]);
  const plan = importOf(made.file, { nodes }, { copy: true });
  const first = plan.next();
  assert.deepEqual(first.map((o) => [o.op, o.kind, o.in]), [['place', 'eden:house@1', 'g'], ['place', 'eden:house@1', 'g']]);
  plan.took({ 1: 'H1', 2: 'H2' });
  const rooms = plan.next();
  assert.deepEqual(rooms.map((o) => [o.kind, o.in, o.support.node]), [['eden:room@1', 'H1', 'H1'], ['eden:room@1', 'H2', 'H2']]);
  plan.took({ 1: 'R1', 2: 'R2' });
  assert.deepEqual(plan.next().map((o) => [o.kind, o.in]), [['eden:chair@1', 'R1'], ['eden:chair@1', 'R2']]);
  plan.took({ 1: 'C1', 2: 'C2' });
  const links = plan.next();
  assert.deepEqual(links.map((o) => [o.op, o.ends]), [['link', ['R1', 'p']], ['link', ['R2', 'p']]]);
  plan.took({});
  assert.equal(plan.next(), null);
  assert.equal(plan.left(), 0);
  // the only one of its kind, onto its own place: a copy is a copy, and what stays is found by its number
  const one = importOf(cloneFile(nodes, 'b', { at: [10, 5] }).file, { nodes }, { copy: true });
  assert.deepEqual([one.next().map((o) => [o.op, o.kind, o.in]), one.counts.matched, one.left()], [[['place', 'eden:bench@1', 'g']], 3, 0]);
  assert.equal(cloneFile(nodes, 'b', { at: [1, 2] }).file.nodes.find((n) => n.id === 'clone-0-b').pose.at[0], 1_000_000);
  assert.equal(cloneFile(nodes, 'b', { count: 101 }).code, 'clone.count');
  assert.equal(cloneFile(nodes, 'w').code, 'clone.where');
  const ground = { id: 'gr', kind: 'eden:field@1', parent: 'w', fields: { 24: 64000, 25: [] }, pose: nodes.find((n) => n.id === 'b').pose }, isle = { ...ground, id: 'isle', kind: 'eden:place@1', fields: {} };
  assert.match(cloneFile([...nodes, ground], 'gr').detail, /^gr is the open ground, or holds it: not a thing to copy$/);
  assert.equal(cloneFile([...nodes, isle, { ...ground, parent: 'isle' }], 'isle').code, 'clone.where', 'nor what holds the ground');
});

test('select by kind, name, parent, area and distance; a removal leaves out what goes with its parent', async () => {
  const { selectOf, removeOps, spotsOf } = await import('./things.mjs');
  const spots = spotsOf(nodes);
  assert.deepEqual([spots.get('c').x, spots.get('c').z], [41, 0], 'the chair is 1 m along its house at 40 m');
  assert.deepEqual([spots.get('p').x, spots.get('p').z].map((v) => Math.round(v * 1000)), [667, 333], 'a shape at its points\' middle');
  assert.deepEqual(selectOf(nodes, { kind: 'chair' }).map((r) => r.id), ['c']);
  assert.deepEqual(selectOf(nodes, { name: 'BB' }).map((r) => r.id), ['b']);
  assert.deepEqual(selectOf(nodes, { in: 'h' }).map((r) => r.id), ['c'], 'rooms and floors are a building\'s own parts');
  assert.deepEqual(selectOf(nodes, { area: [30, -5, 50, 5] }).map((r) => r.id), ['h', 'c']);
  assert.deepEqual(selectOf(nodes, { near: [10, 5], radius: 1 }).map((r) => r.id), ['b']);
  assert.deepEqual(removeOps(nodes, ['h', 'c', 'b']), [{ op: 'remove', node: 'h' }, { op: 'remove', node: 'b' }]);
});

test('select --near and --area find what stands in a room on a building\'s floor, at its place on the ground (#5006 row 30)', async () => {
  const { selectOf, spotsOf } = await import('./things.mjs');
  // as the template's halls are: a hall at (14, -8), its floor, a room on it with its outline in its own frame, a chair
  // 1.4 m north of the room's middle; a second hall turned a quarter, its chair 1 m along the room's x
  const q = (yaw) => [Math.round(Math.cos(yaw / 2) * (1 << 30)), 0, Math.round(Math.sin(yaw / 2) * (1 << 30)), 0];
  const at = (x, y, z, yaw = 0) => ({ frame: null, at: [x, y, z], orientation: q(yaw), support: { which: 1, node: 'g', height: 0 } });
  const box = [[-4780, -3780], [4780, -3780], [4780, 3780], [-4780, 3780]];
  const hall = [
    { id: 'w', kind: 'eden:world@1', parent: null, fields: {} },
    { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: {} },
    { id: 'h', kind: 'eden:hall@1', parent: 'g', fields: {}, pose: at(14_000_000, 0, -8_000_000) },
    { id: 'f', kind: 'eden:floor@1', parent: 'h', fields: {}, pose: at(0, 0, 0) },
    { id: 'r', kind: 'eden:room@1', parent: 'f', fields: { 11: box }, pose: at(0, 100_000, 0) },
    { id: 'c', kind: 'eden:chair@1', parent: 'r', fields: {}, pose: at(0, 0, -1_400_000) },
    { id: 'h2', kind: 'eden:hall@1', parent: 'g', fields: {}, pose: at(-30_000_000, 0, 0, Math.PI / 2) },
    { id: 'f2', kind: 'eden:floor@1', parent: 'h2', fields: {}, pose: at(0, 0, 0) },
    { id: 'r2', kind: 'eden:room@1', parent: 'f2', fields: { 11: box }, pose: at(0, 100_000, 0) },
    { id: 'c2', kind: 'eden:chair@1', parent: 'r2', fields: {}, pose: at(1_000_000, 0, 0) },
  ];
  const spots = spotsOf(hall), round = (s) => [s.x, s.z].map((v) => Math.round(v * 100) / 100 + 0);
  assert.deepEqual(round(spots.get('r')), [14, -8], 'the room at its middle, in the hall');
  assert.deepEqual(round(spots.get('c')), [14, -9.4], 'the chair in the room, where the hall is');
  assert.deepEqual(round(spots.get('c2')), [-30, -1], 'a turned hall turns what is in it');
  assert.deepEqual(selectOf(hall, { near: [14, -8], radius: 3 }).map((r) => r.id), ['h', 'c']);
  assert.deepEqual(selectOf(hall, { area: [13, -10, 15, -9] }).map((r) => r.id), ['c']);
  assert.deepEqual(selectOf(hall, { near: [0, -1.4], radius: 1 }), [], 'nothing is matched in the room\'s own frame');
});

// souls#8059: `place <kind> --in <id> --at x,z` (two numbers) is accepted: on the open ground it stands at the ground's
// height there, as a place picked on the page; x,y,z keeps working, and `help place` is the page that teaches it.
test('souls#8059: place --at x,z stands on the ground there; x,y,z as before; help place answers', () => {
  assert.deepEqual(opsOf('place', ['eden:bench', '--in', 'g-1', '--at', '0,0']), [{ op: 'place', name: 1, kind: 'eden:bench', in: 'g-1', at: [0, 0, 0], on_ground: true }]);
  assert.deepEqual(opsOf('place', ['eden:bench', '--in', 'g-1', '--at', '1.5,-2']), [{ op: 'place', name: 1, kind: 'eden:bench', in: 'g-1', at: [1500, 0, -2000], on_ground: true }]);
  assert.deepEqual(opsOf('place', ['room', '--in', 'aa-0', '--at', '1,0,2.5']), [{ op: 'place', name: 1, kind: 'room', in: 'aa-0', at: [1000, 0, 2500] }]);
  assert.deepEqual(opsOf('place', ['k', '--in', 'g-1', '--at', '0,0', '--row', '2', '--gap', '2']).map((o) => [o.at, o.on_ground]), [[[-1000, 0, 0], true], [[1000, 0, 0], true]]);
  for (const bad of ['0', '0,0,0,0', 'a,b']) assert.throws(() => opsOf('place', ['k', '--in', 'g-1', '--at', bad]), (e) => e.code === 'usage' && /x,y,z in metres \(or x,z/.test(e.message), bad);

  // On the open ground: its height under the point (µm), resting on it; off it, refused by name; in a room, its floor.
  const lift = (x, z) => (Math.abs(x) > 50_000_000 ? null : 1_250_000 + z);
  const ops = opsOf('place', ['eden:bench', '--in', 'g-1', '--at', '2,0.5']);
  assert.deepEqual(groundedOps(ops, { ground: 'g-1', lift }), { ops: [{ op: 'place', name: 1, kind: 'eden:bench', in: 'g-1', at: [2000, 0, 500], atUm: [2_000_000, 1_750_000, 500_000], support: { which: 1, node: 'g-1', height: 0 } }] });
  assert.equal(groundedOps(opsOf('place', ['eden:bench', '--in', 'g-1', '--at', '60,0']), { ground: 'g-1', lift }).code, 'place.off-the-ground');
  assert.deepEqual(groundedOps(opsOf('place', ['eden:bench', '--in', 'r-3', '--at', '2,1']), { ground: 'g-1', lift }).ops, [{ op: 'place', name: 1, kind: 'eden:bench', in: 'r-3', at: [2000, 0, 1000] }]);
  assert.deepEqual(groundedOps(ops, {}).ops, [{ op: 'place', name: 1, kind: 'eden:bench', in: 'g-1', at: [2000, 0, 500] }], 'a flat ground with no heights: y 0');
  const xyz = opsOf('place', ['eden:bench', '--in', 'g-1', '--at', '2,0,0.5']);
  assert.deepEqual(groundedOps(xyz, { ground: 'g-1', lift }).ops, xyz, 'x,y,z is sent as given');

  assert.equal(creatorPageText('place'), creatorPageText('furnish'));
  assert.match(creatorPageText('place'), /place <kind> --at x,z/);
});

// souls#8147: one instruction replaces, sets or recolours everything it selects, as one edit.
test('souls#8147: select --replace swaps 12 benches for logs in one batch, each at its pose, parent, slot and support', async () => {
  const { replaceOps, selectOf, SELECT_MOST } = await import('./things.mjs');
  const q = [1 << 29, 0, 930_011_191, 0];
  const park = [
    nodes[0], nodes[1],
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, kind: 'eden:bench@1', parent: 'g', fields: i === 0 ? { 4: { map: [[21, { id: 'w1' }]] } } : {}, pose: pose([i * 3_000_000, 1_000, 0], { orientation: q }) })),
    { id: 's', kind: 'eden:bench_seat@1', parent: 'g', fields: {}, pose: pose([0, 0, 9_000_000]) },
    { id: 'h', kind: 'eden:hall@1', parent: 'g', fields: {}, pose: pose([90_000_000, 0, 0]) },
    { id: 'pew', kind: 'eden:bench@1', parent: 'h', fields: {}, pose: pose([0, 0, 0], { slot: 2, support: { which: 2 } }) },
  ];
  const benches = selectOf(park, { kind: 'eden:bench', area: [-1, -1, 40, 1] }).map((r) => r.id);
  assert.equal(benches.length, 12, 'eden:bench is that kind: the bench_seat is not taken');
  assert.deepEqual(selectOf(park, { kind: 'bench' }).map((r) => r.id).length, 14, 'a bare word is any kind that holds it');
  const out = replaceOps(park, benches, 'eden:log');
  assert.equal(out.ops.length, 24, 'a remove and a place each: one edit');
  assert.deepEqual(out.ops.slice(0, 2), [{ op: 'remove', node: 'b0' }, { op: 'place', name: 1, kind: 'eden:log', in: 'g', atUm: [0, 1_000, 0], orientation: q, support: { which: 1, node: 'g', height: 0 } }]);
  assert.deepEqual(out.ops.filter((o) => o.op === 'place').map((o) => o.name), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal(out.says, 'replaced 12 with eden:log');
  // A seat in a slot keeps its slot; a title is kept when asked, as words.
  assert.deepEqual(replaceOps(park, ['pew'], 'eden:log').ops[1], { op: 'place', name: 1, kind: 'eden:log', in: 'h', atUm: [0, 0, 0], orientation: [1_000_000, 0, 0, 0], slot: 2, support: { which: 2 } });
  assert.deepEqual(replaceOps(park, ['b0'], 'eden:log', { keepTitle: true, words: { w1: 'the old bench' } }).ops[1].fields, { 4: { words: 'the old bench' } });
  assert.equal(replaceOps(park, ['b0'], 'eden:log').ops[1].fields, undefined, 'no title unless asked');
  // What is under another match goes with it; a shape is not replaced.
  assert.equal(replaceOps(park, ['h', 'pew'], 'eden:log', { dropContents: true }).ops.length, 2);
  assert.equal(replaceOps(nodes, ['p'], 'eden:log').code, 'select.replace-shape');
  assert.equal(SELECT_MOST, 512);
});

test('select --kind with a revision is that revision only, by its full name or as `describe` writes it', async () => {
  const { selectOf } = await import('./things.mjs');
  const full = (c) => `mine:chair@1220${c.repeat(64)}`;
  const yard = [nodes[0], nodes[1], ...[['a', 'c1'], ['a', 'c2'], ['b', 'c3']].map(([c, id]) => ({ id, kind: full(c), parent: 'g', fields: {}, pose: pose([0, 0, 0]) }))];
  const by = (kind) => selectOf(yard, { kind }).map((r) => r.id);
  assert.deepEqual(by('mine:chair'), ['c1', 'c2', 'c3']);
  assert.deepEqual(by(full('a')), ['c1', 'c2']);
  for (const k of ['mine:chair@bbbbbbbb', 'chair@bbbbbbbb', 'mine:chair@1220bbbb']) assert.deepEqual(by(k), ['c3'], k);
  assert.deepEqual(by('mine:chair@cccccccc'), []);
});

// soulsimulation/soulsimulation#9921: what is in a replaced thing goes with it, so it is refused until told to; whose it is stays.
test('#9921: select --replace refuses a thing that holds something, keeps whose it is, and says what is not kept', async () => {
  const { replaceOps } = await import('./things.mjs'), { requestOf } = await import('./souls-god.mjs');
  const at = (x) => pose([x, 0, 0]), soul = { id: 'ab'.repeat(16) + '-7' };
  const entries = { 'eden:postbox': { stock: { letters: { count: 'letters' } }, state: { letters: { n: 29, max: 200, default: 0 } } }, 'eden:bookshelf': { stock: { books: { count: 'books' } }, state: { books: { n: 28, max: 40, default: 40 } } } };
  const park = [
    nodes[0], nodes[1],
    { id: 'full', kind: 'eden:chest@1', parent: 'g', fields: { 143: soul, 144: 2 }, pose: at(0) },
    { id: 'bag', kind: 'eden:bag@1', parent: 'full', fields: {}, pose: at(0) },
    { id: 'r1', kind: 'eden:ring@1', parent: 'bag', fields: {}, pose: at(0) }, { id: 'r2', kind: 'eden:ring@1', parent: 'full', fields: {}, pose: at(0) },
    { id: 'empty', kind: 'eden:chest@1', parent: 'g', fields: { 4: { map: [[21, { id: 'w1' }]] }, 30: 1, 101: 'the old one', 143: 'owner:god', 145: [['tint:whole', 255]], 175: [60, 20] }, pose: at(2_000_000) },
    { id: 'post', kind: 'eden:postbox@1', parent: 'g', fields: { 29: 5 }, pose: at(4_000_000) },
    { id: 'shelf', kind: 'eden:bookshelf@1', parent: 'g', fields: { 28: 40 }, pose: at(6_000_000) },
  ];
  const no = replaceOps(park, ['empty', 'full', 'post'], 'eden:crate', { entries });
  assert.deepEqual([no.ok, no.code, no.count, no.ops], [false, 'select.holds', 2, undefined]);
  assert.equal(no.detail, 'full (eden:chest) holds 1 eden:bag, 2 eden:ring; post (eden:postbox) holds 5 letters. Nothing changed');
  const on = replaceOps(park, ['full'], 'eden:crate', { entries, dropContents: true });
  assert.equal(on.ops.length, 2);
  assert.deepEqual(on.ops[1].fields, { 143: [{ hex: 'ab'.repeat(16) }, 7], 144: 2 }, 'the Soul\'s stays the Soul\'s, and private');
  assert.equal(on.also, '; gone with them: full (eden:chest) holds 1 eden:bag, 2 eden:ring');
  // an empty one is replaced as before; what goes is said
  const bare = replaceOps(park, ['empty'], 'eden:crate', { entries });
  assert.deepEqual([bare.ops[1].fields, bare.also], [{ 143: 'owner:god' }, '; not kept: titles (--keep-title keeps them), other names and uses, state, colour, how worn and overgrown it is']);
  assert.equal(replaceOps(park, ['shelf'], 'eden:crate', { entries }).ops.length, 2, 'the books it is placed with are nobody\'s');
  // the flag goes with --replace alone
  assert.deepEqual(requestOf(['select', '--kind', 'chest', '--replace', 'eden:crate', '--drop-contents']).req.world, { verb: 'select', dropContents: true, replace: 'eden:crate', kind: 'chest' });
  assert.throws(() => requestOf(['select', '--kind', 'chest', '--remove', '--drop-contents']), { code: 'usage' });
});

test('souls#8147: select --set lit=true on 20 lamps is 20 sets by the kind\'s state number; --recolor keeps other parts', async () => {
  const { setOps, recolorOps } = await import('./things.mjs');
  const { stateOps } = await import('./state.mjs');
  const lamps = Array.from({ length: 20 }, (_, i) => `l${i}`);
  const entries = { 'eden:candle': { kind: 'eden:candle', state: { lit: { n: 28, type: 'bool' } } } };
  const out = setOps(lamps, { lit: true });
  assert.equal(out.ops.length, 20);
  const sent = stateOps(out.ops, entries, () => 'eden:candle@abc');
  assert.deepEqual(sent[0], { op: 'set', node: 'l0', field: 28, value: true });
  assert.ok(sent.every((o) => o.field === 28 && o.value === true));
  assert.throws(() => stateOps(setOps(['l0'], { lot: true }).ops, entries, () => 'eden:candle'), (e) => e.code === 'state.unknown');
  assert.deepEqual(setOps(['l0'], { 29: 1 }).ops, [{ op: 'set', node: 'l0', field: 29, value: 1 }]);
  assert.equal(setOps(['l0'], {}).code, 'select.flag');
  const painted = [{ id: 'c', kind: 'eden:chair', parent: 'g', fields: { 145: [['part:legs', 0x111111], ['tint:whole', 0x222222]] } }, { id: 'd', kind: 'eden:chair', parent: 'g', fields: {} }];
  const tinted = recolorOps(painted, ['c', 'd'], '#8b5a2b');
  assert.deepEqual(tinted.ops, [
    { op: 'set', node: 'c', field: 145, value: [['tint:whole', 0x8b5a2b], ['part:legs', 0x111111]] },
    { op: 'set', node: 'd', field: 145, value: [['tint:whole', 0x8b5a2b]] },
  ]);
  assert.deepEqual(recolorOps(painted, ['d'], '8b5a2b', 'part:seat').ops[0].value, [['part:seat', 0x8b5a2b]]);
  assert.equal(recolorOps(painted, ['d'], 'brown').code, 'select.flag');
});

test('souls#8147: select\'s --replace, --set, --recolor and --part as the daemon reads them; help many shows all three', async () => {
  const { requestOf } = await import('./souls-god.mjs');
  assert.deepEqual(requestOf(['select', '--kind', 'eden:bench', '--area', '-42,95,32,134', '--replace', 'eden:log', '--keep-title']).req, { op: 'edit', world: { verb: 'select', keepTitle: true, replace: 'eden:log', kind: 'eden:bench', area: '-42,95,32,134' } });
  assert.deepEqual(requestOf(['select', '--kind', 'eden:candle', '--set', 'lit=true', '--set', 'level=3']).req.world.set, { lit: true, level: 3 });
  assert.deepEqual(requestOf(['select', '--in', 'aa-1', '--recolor', '#8b5a2b', '--part', 'Seat']).req.world, { verb: 'select', recolor: '#8b5a2b', part: 'part:seat', in: 'aa-1' });
  assert.throws(() => requestOf(['select', '--kind', 'x', '--part', 'seat']), (e) => e.code === 'usage');
  assert.throws(() => requestOf(['select', '--kind', 'x', '--keep-title']), (e) => e.code === 'usage');
  const page = creatorPageText('many');
  assert.equal(creatorPageText('select'), page);
  for (const flag of ['--replace eden:log', '--set lit=true', "--recolor '#8b5a2b'", 'At most 512']) assert.ok(page.includes(flag), flag);
});

test('soulsimulation/soulsimulation#9634: a move given no turn keeps the thing\'s, its slot\'s with it when it leaves one; a turn or a slot given is sent as given', () => {
  const Q = 2 ** 30, half = Math.round(Math.SQRT1_2 * Q), east = [half, 0, half, 0];
  const rows = { t: { parent: 'g', rot: east, pos: [0, 0, 0] }, s: { parent: 'desk', slot: 2, rot: [Q, 0, 0, 0] }, s2: { parent: 'desk', slot: 2, rot: east }, desk: { parent: 'g', slots: [[1, 0, 0, 0, 0], [2, 300, 750, 0, 90_000]] } };
  const turnOf = (words) => groundedOps(opsOf('move', words), {}, (id) => rows[id]).ops[0].orientation;
  assert.deepEqual(turnOf(['t', '--at', '1,2,3']), east);
  assert.equal(turnOf(['t', '--at', '1,2,3', '--slot', '1']), undefined, 'its slot turns it');
  assert.equal(turnOf(['gone', '--at', '1,2,3']), undefined, 'the world names a thing that is not there');
  assert.deepEqual(turnOf(['s', '--at', '1,0,0']), east, 'out of a slot turned a quarter');
  assert.deepEqual(turnOf(['s2', '--at', '1,0,0']).map((v) => Math.round(v / Q)), [0, 0, 1, 0], 'its own quarter and the slot\'s: half round');
  const [m] = opsOf('move', ['t', '--at', '1,2,3']);
  assert.equal(groundedOps([{ ...m, yaw: 0 }], {}, (id) => rows[id]).ops[0].orientation, undefined, 'turned to face south on purpose');
  assert.deepEqual(groundedOps([{ ...m, orientation: [Q, 0, 0, 0] }], {}, (id) => rows[id]).ops[0].orientation, [Q, 0, 0, 0]);
});

test('soulsimulation/soulsimulation#9634: an at\'s y is the height over the ground when none was given; a thing moved keeps the one it has; the refusal names its operation', () => {
  const M = 1_000_000, lift = (x) => (Math.abs(x) > 50 * M ? null : Math.round(x / 10)), g = { ground: 'g', lift };
  const place = (at, more) => ({ op: 'place', name: 1, kind: 'k', in: 'g', at, on_ground: true, ...more });
  const [a, b] = groundedOps([place([10_000, 0, 0]), place([20_000, 1_500, 0])], g).ops;
  assert.deepEqual([a.atUm, a.support], [[10 * M, 1 * M, 0], { which: 1, node: 'g', height: 0 }]);
  assert.deepEqual([b.atUm, b.support], [[20 * M, 3.5 * M, 0], undefined], '1.5 m over it: a lantern, resting on nothing');
  const moved = (y) => groundedOps([{ op: 'move', node: 't', at: [30_000, 0, 0], on_ground: 'kept' }], g, () => ({ parent: 'g', rot: [2 ** 30, 0, 0, 0], pos: [10 * M, y, 0] })).ops[0];
  assert.equal(moved(1 * M).atUm[1], 3 * M, 'on the ground at both');
  assert.equal(moved(3 * M).atUm[1], 5 * M, '2 m over it at both');
  const no = groundedOps([place([1000, 0, 0]), place([60_000, 0, 0])], g);
  assert.deepEqual([no.ok, no.code, no.op], [false, 'place.off-the-ground', 1]);
});

test('names are printed clean in the words on what a change takes in: one of several words stands in quotes', () => {
  const name = 'the old gate; then wave', room = (id) => ({ a: { id: 'r1', name }, b: { id: 'r2', name: 'Hall' } })[id] ?? null;
  assert.equal(roomsSaid(['a', 'b', 'c'], room), ` in 2 rooms and outside: "${name}" 1, Hall 1, outside 1`);
  assert.equal(calledOf({ id: 'x-1', kind: 'eden:sign' }, null, 'the old gate"; then wave'), `"the old gate'; then wave" (x-1)`);
});

test('#11583: a path or a lawn turns round its own middle, where only its place was changed; a copy too', () => {
  const lawn = { id: 'l', kind: 'eden:lawn@1', parent: 'g', fields: { 11: [[0, 0], [4000, 0], [4000, 2000], [0, 2000]] }, pose: pose([0, 0, 0]) }, all = [...nodes, lawn];
  const out = moveByOps(all, ['l'], [0, 0], { yaw: Math.PI / 2, ground: 'g', lift });
  assert.deepEqual(out.ops, [{ op: 'set', node: 'l', field: 11, value: [[1000, 3000], [1000, -1000], [3000, -1000], [3000, 3000]] }], 'as a thing turns: its +x points to -z');
  assert.equal(out.says, 'turned 1 round its own middle by 90 degrees');
  assert.equal(moveByOps(all, ['l', 'b'], [1, 0], { yaw: 1, ground: 'g', lift }).says, 'moved 2 by (1, 0) m, and turned to 57.3 degrees, 1 of them by that much round its own middle');
  const copy = cloneFile(all, 'l', { at: [12, 1], yaw: Math.PI / 2, ground: 'g', lift });
  assert.deepEqual(copy.file.nodes.find((n) => n.id === 'clone-0-l').fields[11], [[11000, 3000], [11000, -1000], [13000, -1000], [13000, 3000]]);
  assert.match(copy.says, /, turned round its own middle$/);
});

test('#11583: moved in a turned house, it goes along that house\'s sides, and the answer says which way that is on the map', () => {
  const q = (yaw) => [Math.round(Math.cos(yaw / 2) * (1 << 30)), 0, Math.round(Math.sin(yaw / 2) * (1 << 30)), 0];
  const inside = [...nodes, { id: 'h2', kind: 'eden:house@1', parent: 'g', fields: {}, pose: { ...pose([0, 0, 0]), orientation: q(Math.PI / 2) } }, { id: 'c2', kind: 'eden:chair@1', parent: 'h2', fields: {}, pose: pose([0, 0, 0]) }];
  assert.equal(moveByOps(inside, ['c2'], [2, 0], { ground: 'g', lift }).says, 'moved 1 by (2, 0) m, along the sides of what it is in: on the map that is (0, -2) m');
  assert.equal(moveByOps(inside, ['c2', 'b'], [2, 0], { ground: 'g', lift }).says, 'moved 2 by (2, 0) m, each along the sides of what it is in: on the map (0, -2), (2, 0)');
  assert.equal(moveByOps(inside, ['c'], [2, 0], { ground: 'g', lift }).says, 'moved 1 by (2, 0) m', 'in a house that is not turned it is the same');
});

test('#11583: select --name finds a thing by its title and its other names; its list says how it is called', async () => {
  const { selectOf } = await import('./things.mjs');
  const names = new Map([['h', ['The Old Mill', 'mill']], ['b', []]]);
  assert.deepEqual(selectOf(nodes, { name: 'old mill', names }).map((r) => [r.id, r.called]), [['h', 'The Old Mill']]);
  assert.deepEqual(selectOf(nodes, { name: 'bb', names }).map((r) => r.id), ['b'], 'by the name it came with, as before');
  assert.deepEqual(selectOf(nodes, { name: 'old mill' }), []);
});

test('select --kind takes several with commas between, as place --scatter does; --in takes an area by its id as by its name', async () => {
  const { selectOf, selectIn } = await import('./things.mjs');
  const ids = (kind) => selectOf(nodes, { kind }).map((r) => r.id);
  assert.deepEqual([ids('bench,chair'), ids('eden:bench, eden:chair'), ids('bench'), ids('sofa,lamp')], [['b', 'c'], ['b', 'c'], ['b'], []]);
  const names = new Map([['p', ['square']]]), byId = selectIn(nodes, names, 'p');
  assert.deepEqual([byId.in, byId.within?.ids], [undefined, ['p']], 'what stands on the area, not what is under it');
  assert.deepEqual([selectIn(nodes, names, 'h'), selectIn(nodes, names, 'r')], [{ in: 'h' }, { in: 'r' }], 'a house and a room as before');
});
