// soulsimulation/soulsimulation#11484: a thing moved off the pier it belongs to is said to be the pier's still.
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

test('#11484: nothing is said on the pier, in the air, under the ground, over another floor, of what the ground holds, or of a slot', async () => {
  for (const [ops, lift] of [[move('bench', -3, 0.2, 5)], [move('bench', 9, 2, 6)], [move('bench', 9, 0, 6), () => 3 * M], [move('bench', 9, 0, 6), () => null], [move('bench', -12, 0.2, 0)], [move('lamp', 9, 0, 6)], [move('bench', 9, 0, 6, { slot: 1 })], [[move('bench', 9, 0, 6), { op: 'remove', node: 'lamp' }]]]) {
    assert.deepEqual((await off(ops, lift)).things, [], JSON.stringify(ops, (k, v) => v));
  }
});
