// soulsimulation/soulsimulation#11484: a thing moved off the pier it belongs to is said to be the pier's still. And
// soulsimulation/soulsimulation#11684: into a room, out of it and onto another deck too.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offFloor, withOffFloor } from './off-floor.mjs';

const M = 1_000_000, Q = 2 ** 30, EAST = [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0];
const um = (x, y, z) => [x, y, z].map((v) => Math.round(v * M)), ring = (w, d) => [[-w, -d], [w, -d], [w, d], [-w, d]];
/** A lawn at 0 m; a pier at 10,20, turned a quarter, 9 m wide and 24 m long, its floor 0.2 m up, with a bench; a jetty near it. */
const world = () => ({
  g: { parent: 'world', kind: 'ground', fields: { 25: [] } },
  pier: { parent: 'g', kind: 'pier', pos: um(10, 0, 20), rot: EAST, fields: {} },
  floor: { parent: 'pier', kind: 'floor', fields: { 14: [[200, ring(4500, 12000)]] } },
  bench: { parent: 'floor', kind: 'bench', pos: um(2, 0.2, 10), fields: {} },
  jetty: { parent: 'g', kind: 'pier', pos: um(10, 0, 32), fields: {} },
  boards: { parent: 'jetty', kind: 'floor', fields: { 14: [[200, ring(1000, 1000)]] } },
  lamp: { parent: 'g', kind: 'lamp', pos: um(0, 0, 0), fields: {} },
});
const move = (node, x, y, z, more = {}) => ({ op: 'move', node, at: um(x, y, z), ...more });
const off = async (ops, lift = () => 0) => offFloor([ops].flat(), { all: new Map(Object.entries(world())), lift: async () => lift });

test('#11484: a bench moved from the pier onto the lawn is the pier\'s still, and one command gives it to the ground', async () => {
  const { things } = await off(move('bench', 9, 0, 6)); // in the pier's own frame, turned a quarter
  assert.deepEqual(things, [{ id: 'bench', of: 'floor', in: 'g', at: [16, 11] }]);
  const a = withOffFloor({ ok: true, off_floor: things });
  assert.match(a.off_floor[0].fix, /god move bench --in g --at 16,11$/);
  assert.match(a.warning, /still belongs to the floor/);
  assert.deepEqual(withOffFloor({ ok: true }), { ok: true });
});

test('#11484: nothing is said on the pier, in the air, under the ground, of what the ground holds, or of a slot', async () => {
  for (const [ops, lift] of [[move('bench', -3, 0.2, 5)], [move('bench', 9, 2, 6)], [move('bench', 9, 0, 6), () => 3 * M], [move('bench', 9, 0, 6), () => null], [move('lamp', 9, 0, 6)], [move('bench', 9, 0, 6, { slot: 1 })], [[move('bench', 9, 0, 6), { op: 'remove', node: 'lamp' }]]]) {
    assert.deepEqual((await off(ops, lift)).things, [], JSON.stringify(ops, (k, v) => v));
  }
});

// The same lawn with a house: a floor 0.15 m up with a kitchen and a hall, a storey over it with a loft, and a cellar.
const floor = (level, y) => ({ parent: 'house', kind: 'eden:floor@1', pos: um(0, y, 0), fields: { 5: level, 14: [[0, ring(5000, 4000)]] } });
const room = (parent, x0, x1) => ({ parent, kind: 'eden:room@1', fields: { 9: 2800, 11: [[x0, -4000], [x1, -4000], [x1, 4000], [x0, 4000]] } });
const thing = (parent, x, y, z, more = {}) => ({ parent, kind: 'eden:chair@1', pos: um(x, y, z), fields: {}, ...more });
const town = (more = {}) => new Map(Object.entries({
  ...world(), g: { parent: 'world', kind: 'eden:ground@1', fields: { 25: [] } },
  house: { parent: 'g', kind: 'eden:house@1', pos: um(60, 0, 0), rot: EAST, fields: {} },
  low: floor(0, 0.15), up: floor(1, 3.15), cellar: floor(-1, -2.85), kitchen: room('low', -5000, 0), hall: room('low', 0, 5000), loft: room('up', -5000, 5000),
  chair: thing('g', 0, 0, 0), stool: thing('kitchen', -2, 0, 1), bulb: thing('kitchen', -2, 2.4, 1), cot: thing('loft', -2, 0, 1), board: thing('low', -2, 0, 3), ...more,
}));
const STOOD = { support: { which: 1, node: 'g', height: 0 } };
const goes = async (ops, more, lift = () => 0) => (await offFloor([ops].flat(), { all: town(more), lift: async () => lift, called: (id) => id })).things;
const bridge = { bridge: { parent: 'g', kind: 'eden:bridge@1', pos: um(0, 0, 60), fields: {} }, over: { parent: 'bridge', kind: 'eden:floor@1', fields: { 173: 1, 14: [[4000, ring(3000, 3000)]] } } };

test('#11684: into a room, onto a deck and out of a house: it belongs to what it stands on there, and the answer says where', async () => {
  // the house is turned a quarter: its own -x lies to the south
  const into = { id: 'chair', of: 'g', in: 'kitchen', at: [-2, 1], where: 'in kitchen of house' };
  assert.deepEqual(await goes(move('chair', 61, 0, 2, STOOD)), [into], 'no height said: the ground storey, not the cellar nor the loft');
  assert.deepEqual(await goes(move('chair', 61, 0, 2)), [into], 'the ground\'s height said, 0.15 m under the floor');
  assert.deepEqual(await goes(move('chair', 61, 3.15, 2)), [{ id: 'chair', of: 'g', in: 'loft', at: [-2, 1], where: 'in loft of house, 1 floor up' }], 'a height says the storey');
  assert.deepEqual(await goes(move('chair', 10, 0, 20, STOOD)), [{ id: 'chair', of: 'g', in: 'floor', at: [0, 0.2, 0], where: 'on the floor of pier' }]);
  assert.deepEqual(await goes(move('bench', -12, 0.2, 0)), [{ id: 'bench', of: 'floor', in: 'boards', at: [0, 0.2, 0], where: 'on the floor of jetty' }], 'from one pier to the next');
  assert.deepEqual(await goes(move('stool', -2, 0, 9)), [{ id: 'stool', of: 'kitchen', in: 'g', at: [69, 2], where: 'on the open ground' }]);
  assert.deepEqual(await goes(move('cot', -2, 0, 9)), [{ id: 'cot', of: 'loft', in: 'g', at: [69, 2], where: 'on the open ground' }], 'from upstairs, with no height said: on the ground there');
  assert.deepEqual((await goes(move('chair', 0, 0, 60, STOOD), bridge)).map(({ in: to, at }) => [to, at]), [['over', [0, 4, 0]]], 'no height said at a bridge: on its deck, as a thing placed there');
  assert.deepEqual(await goes(move('stool', 2, 0, 1)), [{ id: 'stool', of: 'kitchen', in: 'hall', at: [2, 1], where: 'in hall of house', within: true }], 'the next room of the same house');
});

test('#11684: what stays with what it belongs to: in its room, on its floor, in the air, a slot, a part of the house, an area, a building, a thing on a table', async () => {
  const more = { door: thing('low', -4, 0, 1, { kind: 'eden:door@1' }), lawn: thing('g', 0, 0, 0, { fields: { 11: ring(500, 500) } }), shed: thing('g', 20, 0, 0, { kind: 'eden:shed@1' }), planks: { parent: 'shed', kind: 'eden:floor@1', fields: { 14: [[0, ring(500, 500)]] } }, cup: thing('table', 0, 0.7, 0), table: thing('g', 0, 0, 4), porch: thing('low', -2, 2, 4.2), crate: thing('cellar', -2, 0, 1), who: thing('g', 0, 0, 0, { soul: 's-1' }) };
  for (const [ops, lift] of [[move('stool', -3, 0, 2)], [move('board', -3, 0, 2)], [move('crate', -3, 0, 2)], [move('bulb', -2, 2.4, 9)], [move('cot', -2, 0.1, 9)], [move('chair', 61, 1.9, 2, { slot: 0 })], [move('door', -4, 0, 9)], [move('lawn', 61, 0, 2, STOOD)], [move('shed', 61, 0, 2, STOOD)], [move('cup', 61, 0, 2)], [move('porch', -2, 2, 4.4)],
    [move('who', 61, 0, 2, STOOD)], [move('chair', 0, 0, 0, STOOD)], [move('chair', 40, 0, 2, STOOD)], [move('stool', -2, 0, 9), () => null], [[move('house', 80, 0, 0, STOOD), move('chair', 81, 0, 2, STOOD)]]]) {
    assert.deepEqual(await goes(ops, more, lift), [], JSON.stringify(ops));
  }
});

test('#11684: a parent that does not take the thing is none; what holds things says which; a deck over the spot gets the height said', async () => {
  const may = async (no) => (await offFloor([move('chair', 61, 0, 2, STOOD)], { all: town(), lift: async () => () => 0, may: (id) => !no.includes(id) })).things.map((t) => t.in);
  assert.deepEqual([await may([]), await may(['kitchen']), await may(['kitchen', 'low', 'up', 'cellar', 'loft'])], [['kitchen'], ['low'], []]);
  const [full] = await goes(move('chair', 61, 0, 2, STOOD), { cushion: thing('chair', 0, 0.4, 0) });
  assert.deepEqual(full.holds, ['cushion']);
  assert.match(withOffFloor({ ok: true, off_floor: [full] }, 'c-1').warning, /^it still belongs to the floor or the ground it stood on, not to where it is now \(in kitchen of house\): .* take cushion off it, then `[^`]*god move chair --in kitchen --at -2,1 --creator c-1` gives it to what is there/);
  assert.match(withOffFloor({ ok: true, off_floor: [full] }, undefined, 'what names it now would lose it').warning, /\(with a new id, and what names it now would lose it\)$/);
  assert.deepEqual((await goes(move('stool', -60, 0, 0), bridge)).map(({ in: to, at }) => [to, at]), [['g', [60, 60]]]);
  assert.deepEqual((await goes(move('stool', -60, -0.15, -60), bridge, () => 0.1 * M)).map(({ in: to, at }) => [to, at]), [['g', [0, 0.1, 60]]], 'under the bridge, not on its deck');
});

// soulsimulation/soulsimulation#11699: a floor walked as the open ground has no surface in the nodes the daemon gives.
test('#11684: from a low floor into a room it belongs to the room; beside the floor or still on it, nothing is said here', async () => {
  const all = town({ patio: { parent: 'g', kind: 'eden:patio@1', pos: um(0, 0, -30), fields: {} }, slab: { parent: 'patio', kind: 'eden:floor@1', pos: um(0, 0.1, 0), fields: { 14: [[0, ring(3000, 3000)]] } }, seat: thing('slab', 0, 0, 0) });
  const nodes = () => [...all].map(([id, r]) => ({ id, kind: r.kind, parent: r.parent, fields: id === 'slab' ? {} : r.fields, pose: { at: r.pos ?? [0, 0, 0], orientation: r.rot ?? [Q, 0, 0, 0] } }));
  const to = async (x, z) => (await offFloor([move('seat', x, 0, z)], { all, lift: async () => () => 0, called: (id) => id, nodes })).things;
  assert.deepEqual(await to(61, 32), [{ id: 'seat', of: 'slab', in: 'kitchen', at: [-2, 1], where: 'in kitchen of house' }]);
  assert.deepEqual([await to(10, 0), await to(1, 1)], [[], []]);
});

test('#11484: a thing moved round a house stays the ground\'s, and one that a room had is given back; one that is partly in it goes in', async () => {
  const wall = (x, z, w, d) => [x, z, w, d, 0, 0, 2800], round = [wall(-8000, 0, 300, 8000), wall(8000, 0, 300, 8000), wall(0, 8000, 8000, 300)];
  const to = async (solids, op, more) => (await offFloor([op], { all: town(more), lift: async () => () => 0, called: (id) => id, entryOf: () => ({ geometry: { solids_mm: solids } }) })).things;
  assert.deepEqual(await to(round, move('chair', 60, 0, 0, STOOD)), []);
  assert.deepEqual((await to([...round, wall(0, 0, 200, 200)], move('chair', 60, 0, 1, STOOD))).map((t) => t.in), ['kitchen']);
  const pot = { pot: thing('kitchen', -1, 0, 0) };
  assert.deepEqual(await to(round, move('pot', -0.5, 0, 0), pot), [{ id: 'pot', of: 'kitchen', in: 'g', at: [60, 0.5], where: 'on the open ground' }]);
  assert.deepEqual(await to([wall(0, 0, 200, 200)], move('pot', -0.5, 0, 0), pot), []);
});
