// soulsimulation/soulsimulation#11703: a kind of shapes that leaves a body a way through is open there, by its own shapes;
// one that leaves none is one box of its size, as before. Whether a Soul walks through: walked-through.world.test.mjs.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { kitEntry } from './kit.mjs';
import { walkedOps, walkedThrough } from './walked-through.mjs';

const box = (at, size, more = {}) => ({ kind: 'box', at, size, ...more }), corners = (x, z) => [[-x, -z], [x, -z], [x, z], [-x, z]];
const entry = (shapes) => kitEntry({ name: 'thing', shapes }).entry, rows = (shapes) => walkedThrough(entry(shapes)).record.geometry.solids_mm;
const GATE = [box([-1.2, 1.2, 0], [0.2, 2.4, 0.2]), box([1.2, 1.2, 0], [0.2, 2.4, 0.2]), box([0, 2.5, 0], [2.8, 0.2, 0.3])];
const TABLE = [box([0, 0.75, 0], [1.6, 0.06, 0.9]), ...corners(0.7, 0.35).map(([x, z]) => box([x, 0.36, z], [0.06, 0.72, 0.06]))];
const PAVILION = [box([0, 0.07, 0], [4.6, 0.14, 4.6]), ...corners(2, 2).map(([x, z]) => ({ kind: 'cyl', at: [x, 1.3, z], r: 0.12, h: 2.4 })), { kind: 'cone', at: [0, 3.2, 0], r: 3.2, h: 1.4 }];
const WALL = [{ kind: 'extrude', at: [0, 0, 0], pitch: Math.PI / 2, h: 0.3, polygon: [[-2, 0], [2, 0], [2, -2.8], [-2, -2.8]], holes: [[[-0.5, -0.05], [0.5, -0.05], [0.5, -2.1], [-0.5, -2.1]]] }];
/** Whether the point `x, y, z` (mm) is in one of the rows. */
const solid = (list, x, y, z) => list.some(([cx, cz, hx, hz, yaw, y0, y1]) => {
  const a = (yaw * Math.PI) / 180_000, u = x - cx, v = z - cz;
  return y >= y0 && y <= y1 && Math.abs(u * Math.cos(a) - v * Math.sin(a)) <= hx && Math.abs(u * Math.sin(a) + v * Math.cos(a)) <= hz;
});

test('a gate is its posts and its beam', () => {
  const { record, walk } = walkedThrough(entry(GATE));
  assert.deepEqual(record.geometry.solids_mm, [[-1200, 0, 100, 100, 0, 0, 2400], [1200, 0, 100, 100, 0, 0, 2400], [0, 0, 1400, 150, 0, 2400, 2600]]);
  assert.match(walk, /^open: a Soul walks through it, 2\.\d+ m wide and 2\.4 m high; the rest is solid \(3 boxes\)$/);
  assert.deepEqual(record.geometry.bounds_mm, entry(GATE).geometry.bounds_mm);
});

test('a table, a crate, a low arch and a dome stay one box, and the answer says so', () => {
  for (const shapes of [TABLE, [box([0, 0.5, 0], [1, 1, 1])], [{ kind: 'arch', at: [0, 0.6, 0], size: [1.2, 1.2, 0.4] }], [{ kind: 'lathe', at: [0, 0, 0], profile: [[2, 0], [2, 2], [0, 3]] }]]) {
    const e = entry(shapes), r = walkedThrough(e);
    assert.equal(r.record, e);
    assert.match(r.walk, /^solid as one box, .* m: Souls go round it$/);
  }
  // a gap beside a thing is round it, not through it: a pole with a wide foot
  assert.equal(rows([box([0, 1, 0], [0.05, 2, 0.05]), box([0, 0.05, 0], [0.7, 0.1, 0.7])]), undefined);
});

test('a roof on posts, an arch, a turned arch, a wall with a doorway: open where their shapes leave it open, solid where they stand', () => {
  const pavilion = rows(PAVILION);
  assert.ok(pavilion.length <= 6, `${pavilion.length}`);
  for (const [x, z] of corners(2000, 2000)) assert.ok(solid(pavilion, x, 1000, z), 'a post');
  assert.ok(!solid(pavilion, 0, 1000, 0) && solid(pavilion, 0, 2600, 0) && solid(pavilion, 0, 100, 0));
  const wall = rows(WALL);
  assert.ok(!solid(wall, 0, 1000, 150) && solid(wall, 0, 2300, 150) && solid(wall, 1000, 1000, 150));
  const arch = { kind: 'arch', at: [0, 1.5, 0], size: [3, 3, 0.4] };
  for (const yaw of [0, 0.6, Math.PI / 2]) {
    const list = rows([{ ...arch, yaw }]), [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    assert.ok(!solid(list, 0, 1000, 0) && solid(list, 1300 * c, 1000, -1300 * s) && solid(list, 0, 2800, 0), `turned ${yaw}`);
  }
});

test('bent, swept and tapering shapes count as they are drawn', () => {
  const hoop = rows([{ kind: 'sweep', path: [[-1.5, 0, 0], [-1.5, 2.4, 0], [0, 3, 0], [1.5, 2.4, 0], [1.5, 0, 0]], r: 0.08 }]);
  assert.ok(solid(hoop, -1500, 100, 0) && solid(hoop, 0, 3000, 0) && !solid(hoop, 0, 1000, 0));
  const legs = rows([-1, 1].map((x) => ({ kind: 'loft', at: [x, 0, 0], h: 2.5, polygon: corners(0.3, 0.3), top: corners(0.1, 0.1) })).concat(box([0, 2.6, 0], [2.4, 0.2, 0.4])));
  assert.ok(solid(legs, -1000, 100, 250) && !solid(legs, -1000, 2300, 250) && !solid(legs, 0, 1000, 0));
});

test('many shapes are few boxes: a row of pickets is one; a fence all round stays closed', () => {
  const pickets = (z) => Array.from({ length: 40 }, (_, i) => box([-3.9 + i * 0.2, 1.2, z], [0.06, 2.4, 0.06])), slats = Array.from({ length: 60 }, (_, i) => box([-3.9 + i * 0.13, 2.45, 0], [0.05, 0.08, 2.3]));
  assert.equal(rows([...pickets(-1), ...pickets(1), ...slats]).length, 3);
  const ring = Array.from({ length: 200 }, (_, i) => { const a = (i * Math.PI * 2) / 200; return box([3 * Math.cos(a), 1.2, 3 * Math.sin(a)], [0.05, 2.4, 0.05], { yaw: a }); });
  assert.equal(rows(ring), undefined);
});

test('a gate grown over with many leaning and bent pieces is open too, in few boxes and little time', () => {
  let seed = 5;
  const to = (a, b) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return a + ((b - a) * seed) / 0x7fffffff; };
  const vines = Array.from({ length: 60 }, (_, k) => ({ kind: 'sweep', r: 0.03, path: Array.from({ length: 5 }, (_, i) => [(k % 2 ? 1 : -1) * to(1.1, 1.5), i * 0.6, to(-0.4, 0.4)]) })), t0 = Date.now();
  const list = rows([...GATE, ...vines]);
  assert.ok(Date.now() - t0 < 4000, 'far under a second on a quiet machine');
  assert.ok(list.length <= 40, `${list.length}`);
  assert.ok(!solid(list, 0, 1000, 0) && solid(list, 0, 2500, 0));
  for (const v of vines) for (const [x, y, z] of v.path.slice(1, 4)) assert.ok(solid(list, x * 1000, Math.min(1790, y * 1000), z * 1000) || solid(list, x * 1000, y * 1000, z * 1000), 'a vine is solid');
});

test('a record that says it itself, is drawn from a model, is carried or is stepped onto stays as written', () => {
  const e = entry(GATE), g = e.geometry, own = [[0, 0, 10, 10, 0, 0, 10]];
  for (const x of [{ ...e, geometry: { ...g, solids_mm: own } }, { ...e, geometry: { ...g, floors: [] } }, { ...e, looks: { model: 'upload:aa' } }, { ...e, points: { hold: { role: 'grip' } } }, { ...e, owner: 'place' }, { ...e, geometry: { ...g, bounds_mm: [2800, 200, 300] } }, null, {}, { owner: 'thing', geometry: { bounds_mm: [1000, 1000, 1000] } }]) {
    assert.deepEqual(walkedThrough(x), { record: x, walk: null });
  }
  // shapes written in the looks count the same
  const { parts, ...rest } = g;
  assert.equal(walkedThrough({ ...e, geometry: rest, looks: { shape: { shapes: parts } } }).record.geometry.solids_mm.length, 3);
});

test('a batch\'s definitions get their boxes, and it is said by kind; the rest of the batch stays', () => {
  const ops = [{ op: 'define', name: 1, entry: JSON.stringify(entry(GATE)) }, { op: 'place', name: 2 }, { op: 'define', name: 3, entry: { ...entry(TABLE), kind: 'mine:table' } }, { op: 'define', name: 4, entry: 'no json' }];
  const r = walkedOps(ops);
  assert.equal(JSON.parse(r.ops[0].entry).geometry.solids_mm.length, 3);
  for (const i of [1, 2, 3]) assert.equal(r.ops[i], ops[i]);
  assert.deepEqual(Object.keys(r.walk), ['kit:thing', 'mine:table']);
  assert.equal(walkedOps([{ op: 'place' }]).walk, null);
});

test('an arch whose foot stones are low and wide has no slab across its way; a floor one steps up to is said', () => {
  // soulsimulation/soulsimulation#11831: a world whose land is one plane lets nobody onto a box over 0.11 m high
  const feet = [-1.6, 1.6].flatMap((x) => [box([x, 0.09, 0], [0.9, 0.18, 1.3], { yaw: 0.03 * Math.sign(x) }), ...Array.from({ length: 70 }, (_, i) => box([x + 0.3 * Math.sin(i), 0.3 + i * 0.03, 0.4 * Math.cos(i * 1.7)], [0.3, 0.2, 0.3], { yaw: i }))]);
  const old = walkedThrough(entry([...feet, box([0, 2.7, 0], [4, 0.4, 1])])), list = old.record.geometry.solids_mm;
  assert.match(old.walk, /^open: a Soul walks through it, [\d.]+ m wide and [\d.]+ m high; the rest is solid/);
  for (let z = -600; z <= 600; z += 100) assert.ok(!solid(list, 0, 100, z) && !solid(list, 0, 1000, z), `${z}: ${JSON.stringify(list)}`);
  assert.match(walkedThrough(entry(PAVILION)).walk, /up a step of 0\.14 m, which they take on open ground that has hills; .* they go round it/);
});
