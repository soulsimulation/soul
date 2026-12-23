// soulsimulation/soulsimulation#9581: an edit that puts a thing wholly under the open ground says so, with the command
// that stands it on the ground. The rule on its own (`underGround`) with a ground given as a function, the words, and
// that the command they print is one the client takes; under-ground.world.test.mjs runs it all against a world.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { groundedOps } from './things.mjs';
import { opsOf, requestOf } from './souls-god.mjs';
import { floorsOn, NAMED_MOST, offTop, onFloor, underGround, withUnderGround } from './under-ground.mjs';

const M = 1_000_000, Q = 2 ** 30;
const BENCH = { geometry: { bounds_mm: [1600, 850, 600] } };
const KINDS = { 'eden:bench': BENCH, 'eden:mark': { geometry: { bounds_mm: [2000, 0, 2000] } }, 'eden:deck': { geometry: { bounds_mm: [20_000, 100, 20_000] } }, 'eden:note': {} };
const flat = () => 0;
const rowsOn = (row) => (id) => (id === 't-1' ? { parent: 'g', kind: 'eden:bench', ...row } : undefined);
const read = (ops, { lift = flat, row = {}, nodes = [], kinds = KINDS } = {}) => underGround(ops, { ground: 'g', lift, entryOf: (k) => kinds[k], rowOf: rowsOn(row), nodes: () => nodes });
const found = (ops, more) => read(ops, more).things;
const place = (at, more = {}) => ({ op: 'place', name: 1, kind: 'eden:bench', in: 'g', at: at.map((v) => v * M), ...more });
const move = (at, more = {}) => ({ op: 'move', node: 't-1', at: at.map((v) => v * M), ...more });

test('a bench 3 m under the ground is named with its depth and its spot, placed or moved', () => {
  assert.deepEqual(found([place([14, -3, 14])]), [{ name: 1, metres: 3, at: [14, 14] }]);
  assert.deepEqual(found([move([14, -3, 14])]), [{ id: 't-1', metres: 3, at: [14, 14] }]);
  assert.deepEqual(found([place([1, 0, 1]), place([2, -1.5, 2], { name: 2 })]), [{ name: 2, metres: 1.5, at: [2, 2] }], 'only the one under it');
  // on a hill 40 m up a guessed height of 38 is as far under
  assert.deepEqual(found([place([14, 38, 14])], { lift: () => 40 * M }), [{ name: 1, metres: 2, at: [14, 14] }]);
});

test('a thing any part of which can be seen is not named', () => {
  assert.deepEqual(found([place([14, 0, 14])]), []);
  assert.deepEqual(found([place([14, -0.4, 14])]), [], 'set 0.4 m into the ground, 0.45 m of it shows');
  assert.deepEqual(found([place([14, -0.9, 14])]), [{ name: 1, metres: 0.9, at: [14, 14] }], 'its top 5 cm under');
  assert.deepEqual(found([place([14, 0, 14], { kind: 'eden:mark' })]), [], 'a mark with no height, on the ground');
  // a wide deck laid at its middle's height on a slope: its lower side shows; the same deck 3 m down does not
  const slope = (x) => Math.round(x / 10);
  assert.deepEqual(found([place([0, 0, 0], { kind: 'eden:deck' })], { lift: slope }), []);
  assert.deepEqual(found([place([0, -0.5, 0], { kind: 'eden:deck' })], { lift: slope }), [], 'one side still out of the slope');
  assert.deepEqual(found([place([0, -3, 0], { kind: 'eden:deck' })], { lift: slope }).length, 1);
  // stood on end it reaches 0.8 m either side of its origin
  const half = Math.SQRT1_2 * Q, onEnd = [Math.round(half), 0, 0, Math.round(half)];
  assert.deepEqual(found([move([14, -0.7, 14], { orientation: onEnd })]), []);
  assert.equal(found([move([14, -0.9, 14], { orientation: onEnd })]).length, 1);
  assert.deepEqual(found([place([200, -3, 14])], { lift: (x) => (x > 100 * M ? null : 0) }), [], 'off the ground');
});

test('its shape is its own solids, scaled, before its kind\'s bounds; with neither, nothing is said', () => {
  const mast = [[0, 0, 100, 100, 0, 0, 5000, 7, 0]];
  assert.deepEqual(found([move([14, -3, 14])], { row: { fields: { 12: mast } } }), [], 'its mast stands 2 m out of the ground');
  assert.equal(found([move([14, -3, 14])], { row: { fields: { 12: mast, 23: 500_000 } } }).length, 1, 'at half size it does not');
  assert.deepEqual(found([place([14, -3, 14], { kind: 'eden:note' })]), []);
  assert.deepEqual(found([place([14, -3, 14], { kind: 'eden:unknown' })]), []);
});

test('what stands in another thing, in a slot, or is drawn on the ground from its points is not judged', () => {
  assert.deepEqual(found([place([1, -3, 1], { in: 'room-1' }), place([0, -3, 0], { slot: 2 }), place([0, -3, 0], { fields: { 11: [[0, 0], [1000, 0], [0, 1000]] } }), place([0, -3, 0], { fields: { 16: [[0, 0], [1000, 0]] } })]), []);
  assert.deepEqual(found([move([1, -3, 1])], { row: { parent: 'room-1' } }), []);
  assert.deepEqual(found([move([1, -3, 1]), { op: 'rows', node: 'g', field: 25, rows: [] }]), [], 'the ground itself is written in the same batch');
});

test('a thing on a floor under the ground is not named; beside it, over its ceiling or in its own rooms it is', () => {
  // a house turned a quarter, 3 m down, a floor of 8 x 4 m in it
  const quarter = [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0], ring = [[-4000, -2000], [4000, -2000], [4000, 2000], [-4000, 2000]];
  const nodes = [
    { id: 'w', parent: null, fields: {} }, { id: 'g', parent: 'w', fields: {}, pose: { at: [0, 0, 0], orientation: [Q, 0, 0, 0] } },
    { id: 'h', parent: 'g', fields: {}, pose: { at: [20 * M, -3 * M, 20 * M], orientation: quarter } },
    { id: 'f', parent: 'h', fields: { 14: [[0, ring]] }, pose: { at: [0, 0, 0], orientation: [Q, 0, 0, 0] } },
  ];
  const at = (...p) => found([place(p)], { nodes });
  assert.deepEqual(at(20, -3, 23.5), [], 'on the floor: turned, it runs 4 m along z');
  assert.deepEqual(at(21, -2, 20), [], 'on its wall');
  assert.equal(at(23.5, -3, 20).length, 1, 'beside it');
  assert.equal(at(20, -4, 20).length, 1, 'under it');
  const floors = floorsOn(nodes, 'g');
  assert.equal(onFloor(floors, [20 * M, -3 * M, 20 * M], 'h'), false, 'the house is not on its own floor');
  assert.equal(onFloor(floors, [20 * M, -3 * M, 20 * M], null), true);
});

test('the warning gives the depth and a command the client takes, which stands the thing on the ground facing as it did', () => {
  const id = `${'ab'.repeat(16)}-11433`;
  const said = withUnderGround({ ok: true, names: { 1: id }, under_ground: [{ name: 1, id, metres: 3, at: [14, 14.25] }] });
  assert.equal(said.ok, true);
  const { fix } = said.under_ground[0];
  assert.equal(said.warning, `3.0 m under the ground at 14,14.25, where nobody sees it; \`${fix}\` stands it there`);
  assert.deepEqual(said.under_ground, [{ id, metres: 3, at: [14, 14.25], fix }]);
  assert.match(fix, / god move [0-9a-f]{32}-11433 --at 14,14\.25$/);
  const { req } = requestOf(fix.split(' god ')[1].split(' '));
  assert.deepEqual(req.ops, [{ op: 'move', node: id, at: [14_000, 0, 14_250], on_ground: true }]);
  const lift = () => 1_234_567, turned = [Q / 2, 0, Q / 2, 0];
  const { ops } = groundedOps(req.ops, { ground: 'g', lift }, (n) => (n === id ? { parent: 'g', rot: turned } : undefined));
  assert.deepEqual(ops, [{ op: 'move', node: id, at: [14_000, 0, 14_250], orientation: turned, atUm: [14 * M, 1_234_567, 14.25 * M], support: { which: 1, node: 'g', height: 0 } }]);
  // with the seat it was given, and for a check, which placed nothing
  assert.match(withUnderGround({ under_ground: [{ id, metres: 3, at: [1, 2] }] }, 'c_1').under_ground[0].fix, / --at 1,2 --creator c_1$/);
  assert.equal(withUnderGround({ ok: true, under_ground: [{ name: 1, metres: 0.25, at: [1, 2] }] }).warning, '0.25 m under the ground at 1,2, where nobody sees it; --at 1,2 stands it there');
  // many: counted in the words, those not read apart
  const many = withUnderGround({ under_ground: Array.from({ length: NAMED_MOST }, (_, k) => ({ id: `${k}`, metres: 1, at: [k, 0] })), under_ground_more: 24 });
  assert.equal(many.under_ground.length, NAMED_MOST);
  assert.match(many.warning, /^16 things are under the ground.*each has its own fix; 24 more were put lower than the ground too and not looked at$/);
  const plain = { ok: true, names: {} };
  assert.equal(withUnderGround(plain), plain);
});

test('move --at x,z stands a thing on the ground, or on its room\'s floor; x,y,z is sent as before', () => {
  assert.deepEqual(opsOf('move', ['t-1', '--at', '1,2,3']), [{ op: 'move', node: 't-1', at: [1000, 2000, 3000] }]);
  const ops = opsOf('move', ['t-1', '--at', '1,3']), rot = [Q, 0, 0, 0], lift = (x) => (x > 50 * M ? null : 7);
  assert.deepEqual(groundedOps(ops, { ground: 'g', lift }, () => ({ parent: 'room-1', rot })).ops, [{ op: 'move', node: 't-1', at: [1000, 0, 3000], orientation: rot }]);
  assert.equal(groundedOps(opsOf('move', ['t-1', '--at', '60,3']), { ground: 'g', lift }, () => ({ parent: 'g', rot })).code, 'move.off-the-ground');
  // turned by the move itself, its own facing is not kept
  assert.equal(groundedOps([{ ...ops[0], yaw: 90_000 }], { ground: 'g', lift }, () => ({ parent: 'g', rot })).ops[0].orientation, undefined);
});

test('a thing that rests on the ground is not named, whatever the ground does round it: a rug on the bed of a ditch', () => {
  const ditch = (x, z) => Math.round(Math.abs(z) * 0.3), rug = { 'eden:rug': { geometry: { bounds_mm: [2000, 50, 1400] } } };
  assert.deepEqual(found([place([0, 0, 0], { kind: 'eden:rug' })], { lift: ditch, kinds: rug }), [], 'where the printed command would put it');
  assert.equal(found([place([0, -0.5, 0], { kind: 'eden:rug' })], { lift: ditch, kinds: rug }).length, 1);
});

test('256 buried things: the first 16 are named and the rest counted, the ground read for those 16 alone and the nodes once', () => {
  const solids = Array.from({ length: 40 }, (_, k) => [k * 100, 0, 4000, 4000, 0, 0, 100 + k]), kinds = { 'eden:bench': { geometry: { solids_mm: solids } } };
  let lifts = 0, reads = 0;
  const batch = Array.from({ length: 256 }, (_, i) => place([(i % 16) * 9, -9, Math.floor(i / 16) * 9], { name: i + 1 }));
  const { things, more } = underGround(batch, { ground: 'g', lift: () => { lifts++; return 0; }, entryOf: (k) => kinds[k], rowOf: () => undefined, nodes: () => { reads++; return []; } });
  assert.deepEqual([things.length, more, reads], [NAMED_MOST, 256 - NAMED_MOST, 1]);
  assert.ok(lifts <= 256 + NAMED_MOST * 40 * 2 * 17 * 17, `${lifts} heights read`);
  // a cellar filled in one edit is on its floor: nothing is named, and nothing is counted
  const nodes = [{ id: 'c', parent: 'g', fields: { 14: [[0, [[-90_000, -90_000], [900_000, -90_000], [900_000, 900_000], [-90_000, 900_000]]]] }, pose: { at: [0, -9 * M, 0], orientation: [Q, 0, 0, 0] } }];
  assert.deepEqual(read(batch, { nodes, kinds }), { things: [], more: 0 });
});

test('move --at x,z of what stands on a table, on a shelf or in a slot keeps its height there; a new thing is the world\'s to put on the top', () => {
  const east = [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0], lift = () => 7 * M;
  const rows = {
    cup: { parent: 'table', pos: [0, 750_000, 0], rot: east }, mug: { parent: 'table', slot: 2, pos: [0, 10_000, 0], rot: [Q, 0, 0, 0] }, chair: { parent: 'room', pos: [M, 0, M], rot: east },
    table: { parent: 'room', slots: [[1, 0, 400, 0, 0], [2, 300, 750, 0, 90_000]] }, room: { parent: 'floor' },
  };
  const to = (id, more = []) => groundedOps(opsOf('move', [id, '--at', '0.2,0.1', ...more]), { ground: 'g', lift }, (n) => rows[n]).ops[0];
  assert.deepEqual(to('cup'), { op: 'move', node: 'cup', at: [200, 0, 100], orientation: east, atUm: [200_000, 750_000, 100_000] }, 'on the table\'s top, not at its foot');
  assert.deepEqual([to('mug').atUm, to('mug').orientation], [[200_000, 760_000, 100_000], east], 'out of a slot: the slot\'s point and turn with its own');
  assert.deepEqual(to('chair'), { op: 'move', node: 'chair', at: [200, 0, 100], orientation: east }, 'on its room\'s floor');
  assert.deepEqual(to('cup', ['--slot', '1']), { op: 'move', node: 'cup', at: [200, 0, 100], slot: 1 }, 'into a slot: the slot places it');
  const [cup] = groundedOps(opsOf('place', ['eden:cup', '--in', 'table', '--at', '0.2,0.1']), { ground: 'g', lift }, (n) => rows[n]).ops;
  assert.deepEqual([cup.at, cup.atUm], [[200, 0, 100], undefined]);
});

test('soulsimulation/soulsimulation#9634: a cup moved past its table\'s edge is said to have nothing under it, with the command that stands it on the ground', () => {
  const turned = [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0], one = [Q, 0, 0, 0], at = (x, y, z) => [x * M, y * M, z * M];
  const kinds = { 'eden:table': { geometry: { solids_mm: [[0, 0, 600, 400, 0, 720, 750], [0, 0, 50, 50, 0, 0, 720]] } }, 'eden:wall': { geometry: { bounds_mm: [4000, 2500, 200] } } };
  const rows = {
    g: { parent: 'world', kind: 'eden:ground', pose: { at: at(0, 0, 0), orientation: one }, fields: { 25: [] } },
    table: { parent: 'g', kind: 'eden:table', pose: { at: at(10, 3, 20), orientation: turned }, fields: {} },
    wall: { parent: 'g', kind: 'eden:wall', pose: { at: at(0, 0, 0), orientation: one }, fields: {} },
    cup: { parent: 'table', kind: 'eden:cup', pose: { at: at(0, 0.75, 0), orientation: one }, fields: {} },
    coat: { parent: 'wall', kind: 'eden:coat', pose: { at: at(0, 1.6, 0.1), orientation: one }, fields: {} },
  };
  const off = (node, to, more = {}) => offTop([{ op: 'move', node, at: at(...to), ...more }], { entryOf: (k) => kinds[k], rowOf: (id) => rows[id] });
  // the table is turned a quarter: its own +x is the world's -z
  assert.deepEqual(off('cup', [2, 0.75, 0]), [{ id: 'cup', over: 0.75, at: [10, 18], ground: 'g' }]);
  assert.deepEqual([off('cup', [0.5, 0.75, 0.3]), off('cup', [0.6, 0.75, -0.4])], [[], []], 'on the top, and at its corner');
  assert.deepEqual(off('cup', [2, 0, 0]), [], 'at its foot');
  assert.deepEqual(off('cup', [2, 0.75, 0], { slot: 1 }), [], 'into a slot');
  assert.deepEqual(off('coat', [1, 1.6, 0.1]), [], 'what hung on a wall hangs on it still');
  const { warning, off_top: [said] } = withUnderGround({ ok: true, off_top: off('cup', [2, 0.75, 0]) }, 'ada');
  assert.match(warning, /^nothing is under it there, beside what it stood on, 0\.75 m up; `.* god move cup --in g --at 10,18 --creator ada` stands it on the ground$/);
  const words = said.fix.split(' god ')[1].split(' --creator')[0].split(' ');
  assert.deepEqual([words, said.ground], [['move', 'cup', '--in', 'g', '--at', '10,18'], undefined]);
});
