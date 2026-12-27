// soulsimulation/soulsimulation#11069: a bridge a creator asks for has a floor and flights where it is drawn, stands at
// the height of its banks, and is refused with the numbers where it cannot.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { requestOf } from '../souls-god.mjs';
import { layBridge } from './water.mjs';
import { bridgeOf, bridgeRecord, endsAt } from './bridge.mjs';
import { drawable } from '../kit.mjs';

const river = { outline: [[-50, -3], [50, -3], [50, 3], [-50, 3]], level: -0.2 }, flat = { ground: () => 0, waters: [river] };
const refusal = (a, w = flat) => { try { bridgeOf(a, w); } catch (e) { return [e.code, e.message]; } return null; };

test('a bridge has its floor and flights from end to end, and a tread or board drawn at each height walked', () => {
  const b = bridgeOf({ path: [[0, -6], [0, 6]], width: 2.4 }, flat), g = b.record.geometry, [f] = g.floors;
  assert.deepEqual([b.at, Math.round(b.yaw * 1000) + 0, b.record.kind], [[0, 0, 0], 0, 'built:bridge_12x2_4_h90']);
  assert.deepEqual([f.top_mm, f.size_mm, f.at_mm], [900, [2400, 8000], [0, 0]]);
  assert.deepEqual(g.stairs.map((s) => [s.from_mm[1], s.to_mm[1], s.bottom_mm, s.top_mm]), [[-6000, -4000, 0, 900], [6000, 4000, 0, 900]]);
  const tops = b.record.looks.shape.shapes.filter((s) => /plank|board/.test(s.tint)).map((s) => [s.at[2], s.at[1] + s.size[1] / 2]);
  for (const [z, y] of tops) { const walked = Math.abs(z) <= 4000 ? 900 : ((6000 - Math.abs(z)) / 2000) * 900; assert.ok(Math.abs(walked - y) <= 80, `at ${z}: drawn ${y}, walked ${walked}`); }
  // the rails block, the way over is free
  assert.deepEqual(g.solids_mm.map((s) => [Math.abs(s[0]) > 1200, s[5], s[6]]), [[true, 900, 1900], [true, 900, 1900]]);
  assert.match(b.says, /0.98 m clear over the water, too low for a boat, which needs 1.6 \(--height 1.6\)/);
  assert.match(bridgeOf({ path: [[0, -9], [0, 9]], height: 1.6 }, flat).says, /a boat passes under it/);
});

test('a page draws a bridge of every length and height that is laid', () => {
  for (const over of [0.45, 0.9, 1.6, 4]) for (const rise of [0, 1, -1]) for (let length = Math.ceil((2 * over + Math.abs(rise)) / 0.45 + 1); length <= 60; length++) drawable(bridgeRecord({ length, width: 2.4, over, rise }));
});

test('one size is one kind; banks of two heights are taken by the flights', () => {
  const near = bridgeOf({ path: [[5, -6], [5.02, 6.01]] }, flat), same = bridgeOf({ path: [[9, 6], [9, -6]] }, flat);
  assert.equal(JSON.stringify(near.record), JSON.stringify(same.record));
  const b = bridgeOf({ path: [[0, -7], [0, 7]] }, { ground: (x, z) => (z > 0 ? 20.5 : 20), waters: [{ ...river, level: 19.8 }] });
  assert.equal(b.at[1], 20, 'at its lower bank, wherever the ground is');
  assert.deepEqual(b.record.geometry.stairs.map((s) => [s.bottom_mm, s.top_mm]), [[0, 1400], [500, 1400]]);
  const down = bridgeRecord({ length: 14, width: 2, over: 0.9, rise: -0.5 });
  assert.deepEqual(down.geometry.stairs.map((s) => s.bottom_mm), [500, 0]); assert.match(down.kind, /_down50$/);
});

test('what cannot be is refused with its numbers', () => {
  assert.deepEqual(refusal({ path: [[0, -6], [0, 6]] }, { ...flat, ground: (x, z) => (z > 0 ? 3 : 0) }), ['bridge.banks', 'one bank is at 0 m and the other at 3 m; the flights take 1 m between them at most']);
  assert.equal(refusal({ path: [[0, -6], [4, 0], [0, 6]] })[0], 'bridge.bent');
  assert.deepEqual(refusal({ path: [[0, -3.2], [0, 6]] }), ['bridge.wet-end', 'its first end, at 0,-3.2, lies 0.2 m from the water; each end stands on dry ground, 0.6 m from it at least']);
  assert.equal(refusal({ path: [[0, -1], [0, 6]] })[0], 'bridge.wet-end');
  assert.equal(refusal({ path: [[0, -1], [0, 6]] }, { ...flat, ground: (x, z) => (Math.abs(z) < 3 ? -1.4 : 0) })[0], 'bridge.wet-end', 'an end in the water is said so, not as uneven banks');
  assert.equal(refusal({ path: [[0, 4], [0, 6]] })[0], 'bridge.short');
  assert.equal(refusal({ path: [[0, -6], [0, 6]], width: 0.5 })[0], 'bridge.width');
  assert.equal(refusal({ path: [[0, 10], [0, 30]] }, { ...flat, ground: (x, z) => (Math.abs(z - 20) < 3 ? 2 : 0) })[0], 'bridge.ground');
});

test('put at a point over water it goes the shortest way across, with both ends dry', () => {
  const [p, q] = endsAt([7, 1], [river]);
  assert.deepEqual([p[0], q[0]], [7, 7]); assert.ok(Math.abs(p[1] + q[1]) < 0.02 && q[1] >= 3.6, `${p} to ${q}`);
  assert.equal(refusal({ at: [7, 1] }), null);
  assert.deepEqual(endsAt([0, 20], [river]), [[-5, 20], [5, 20]]);
});

test('every form of place for a bridge lays the one that carries, or is refused with the command', () => {
  const world = (...w) => requestOf(['place', 'eden:bridge', ...w]).req.world;
  assert.deepEqual(world('--path', '[[0,-6],[0,6]]', '--width', '3'), { verb: 'land', land: 'bridge', kind: 'eden:bridge', title: 'bridge', path: '[[0,-6],[0,6]]', width: '3' });
  assert.deepEqual(world('--at', '0,1,2', '--size', '3x14', '--in', 'g-1'), { verb: 'land', land: 'bridge', kind: 'eden:bridge', title: 'bridge', in: 'g-1', at: '0,2', metres: '14', width: '3' });
  assert.deepEqual(world('--rect', '0,0,3,12'), { verb: 'land', land: 'bridge', kind: 'eden:bridge', title: 'bridge', path: '[[0,-6],[0,6]]', width: '3' });
  for (const w of [['--area', '[[0,0],[9,0],[9,3],[0,3]]'], ['--row', '2'], []]) assert.throws(() => world(...w), (e) => e.code === 'place.water' && /place eden:bridge --path/.test(e.message));
});

test('a bridge is two edits, its kind and then itself; a kind the world has is not made again', async () => {
  const run = async (...answers) => { const sent = []; const said = await layBridge(async (w) => { sent.push(w.only); return answers.shift(); }, { wait: async () => {} }); return [sent, said]; };
  assert.deepEqual(await run({ ok: true }, { ok: true, names: { 1: 'b' } }), [['kind', 'bridge'], { ok: true, names: { 1: 'b' } }]);
  assert.deepEqual(await run({ ok: false, code: 'bridge.kind-here' }, { ok: true }), [['kind', 'bridge'], { ok: true }]);
  assert.deepEqual((await run({ ok: true }, { ok: false, code: 'bridge.kind-late' }, { ok: true }))[0], ['kind', 'bridge', 'bridge']);
  assert.deepEqual(await run({ ok: false, code: 'bridge.banks' }), [['kind'], { ok: false, code: 'bridge.banks' }]);
});
