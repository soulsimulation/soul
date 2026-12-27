// What of a model is in a walker's way: doors, arches and gaps stay open, walls stay walls, and never more boxes than a kind holds.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { walkBoxes } from './walk-boxes.mjs';

/** Boxes `[x0, x1, y0, y1, z0, z1]`, m, each turned by `turn` round the middle, as corners in mm. */
const built = (list) => {
  const out = [];
  for (const [x0, x1, y0, y1, z0, z1, turn = 0] of list) {
    const c = Math.cos(turn), s = Math.sin(turn), at = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) at.push([(x * c + z * s) * 1000, y * 1000, (z * c - x * s) * 1000]);
    for (const q of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) out.push(...at[q[0]], ...at[q[1]], ...at[q[2]], ...at[q[0]], ...at[q[2]], ...at[q[3]]);
  }
  return Float32Array.from(out);
};
const sizeOf = (c) => [0, 1, 2].map((k) => {
  let lo = Infinity, hi = -Infinity;
  for (let i = k; i < c.length; i += 3) lo = Math.min(lo, c[i]), hi = Math.max(hi, c[i]);
  return Math.round(hi - lo);
});
const of = (list) => {
  const c = built(list);
  return walkBoxes(c, sizeOf(c));
};
/** Whether something of `rows` is in a body's way at `x, z` (m), `room` (m) round its middle. */
const shut = (rows, x, z, room = 0) =>
  rows.some(([cx, cz, hx, hz, yaw, y0, y1]) => {
    const a = yaw / 1000 * Math.PI / 180, dx = x * 1000 - cx, dz = z * 1000 - cz, u = dx * Math.cos(a) - dz * Math.sin(a), v = dx * Math.sin(a) + dz * Math.cos(a);
    return y1 > 220 && y0 < 1800 && Math.hypot(Math.max(Math.abs(u) - hx, 0), Math.max(Math.abs(v) - hz, 0)) <= room * 1000;
  });
const BODY = 0.34; // a grown body's half width and its margin

test('one walks through an arch and through the door of a long wall', () => {
  const arch = of([[-2, -1.2, 0, 3, -0.4, 0.4], [1.2, 2, 0, 3, -0.4, 0.4], [-2, 2, 2.6, 3.4, -0.4, 0.4]]);
  assert.deepEqual(arch.map((r) => r.slice(0, 5)).sort((a, b) => a[0] - b[0]), [[-1600, 0, 400, 400, 0], [1600, 0, 400, 400, 0]]);
  const wall = of([[-6, -0.5, 0, 3, -0.15, 0.15], [0.5, 6, 0, 3, -0.15, 0.15], [-6, 6, 2.2, 3, -0.15, 0.15]]);
  assert.ok(!shut(wall, 0, 0, BODY) && shut(wall, 0.6, 0) && shut(wall, -5.9, 0), JSON.stringify(wall));
});

test('a house has rooms: in by its door, on by the gap in its inner wall, and through no wall', () => {
  const rows = of([[-5, 5, 0, 0.1, -4, 4], [-5, 5, 0, 3, -4, -3.8], [-5, -0.5, 0, 3, 3.8, 4], [0.5, 5, 0, 3, 3.8, 4], [-0.5, 0.5, 2.2, 3, 3.8, 4],
    [-5, -4.8, 0, 3, -4, 4], [4.8, 5, 0, 3, -4, 4], [-0.1, 0.1, 0, 3, -4, -0.2], [-0.1, 0.1, 0, 3, 0.8, 1.2], [-5.3, 5.3, 3, 3.2, -4.3, 4.3]]);
  for (const [x, z] of [[0, 5], [0, 3.9], [0, 2.5], [-2, 2], [-2, 0.3], [0, 0.3], [2, 0.3], [2, -3]]) assert.ok(!shut(rows, x, z, BODY), `open at ${x}, ${z}`);
  for (let x = -4.9; x < 5; x += 0.1) assert.ok(shut(rows, x, -3.9) && (Math.abs(x) < 0.65 || shut(rows, x, 3.9)), `a wall at ${x}`);
  assert.ok(rows.every((r) => r[6] > 220), 'its floor is no box: a low one shuts the door on a slope');
  assert.ok(rows.length <= 10, `${rows.length} boxes`);
});

test('a round tower with a door is entered, and closed all round else', () => {
  const N = 32, rows = of(Array.from({ length: N }, (_, i) => (i < 2 || i > 30 ? [-0.32, 0.32, 2.2, 5, 2.8, 3.1, i / N * 2 * Math.PI] : [-0.31, 0.31, 0, 5, 2.8, 3.1, i / N * 2 * Math.PI])));
  assert.ok(!shut(rows, 0, 0, 2));
  for (let a = 0; a < 360; a += 3) {
    const by = Math.min(a, 360 - a), t = a * Math.PI / 180;
    if (by > 18) assert.ok(shut(rows, Math.sin(t) * 2.95, Math.cos(t) * 2.95, 0.1), `the wall at ${a}`);
  }
  assert.ok(!shut(rows, 0, 2.95, BODY), 'its door');
});

test('what fills its box stays one: a crate, a round table, and what nobody gets into', () => {
  assert.deepEqual(of([[-0.5, 0.5, 0, 1, -0.5, 0.5]]), [[0, 0, 500, 500, 0, 0, 1000]]);
  const disc = Array.from({ length: 12 }, (_, i) => [-0.16, 0.16, 0.7, 0.75, -0.6, 0.6, i / 12 * Math.PI]);
  assert.equal(of([...disc, [-0.05, 0.05, 0, 0.7, -0.05, 0.05]]).length, 1);
  assert.equal(of([[-2, 2, 0, 3, -2, -1.9], [-2, 2, 0, 3, 1.9, 2], [-2, -1.9, 0, 3, -2, 2], [1.9, 2, 0, 3, -2, 2]]).length, 1, 'four walls with no door');
});

test('beside a table, over a step and below an awning: what hangs above a body is in nobody\'s way', () => {
  const rows = of([[-0.9, 0.9, 0.72, 0.78, -0.4, 0.4], [-0.9, -0.84, 0, 0.72, -0.4, -0.34], [0.84, 0.9, 0, 0.72, 0.34, 0.4], [-0.6, 0.6, 0, 0.2, -1.4, -0.9], [-1.5, 1.5, 2.2, 2.25, -2, 2], [-1.5, -1.46, 0, 2.2, 1.96, 2]]);
  assert.ok(!shut(rows, 0, 1.2, BODY) && shut(rows, 0, 0) && shut(rows, -1.48, 1.98), JSON.stringify(rows));
  assert.ok(!shut(rows, 0, -1.15));
  assert.deepEqual(of([[-2, 2, 0, 0.02, -2, 2], [-2, 2, 2.5, 2.6, -2, 2]]), [[0, 0, 2000, 2000, 0, 2500, 2600]], 'a rug and what hangs over it');
  assert.deepEqual(of([[-2, 2, 0, 0.2, -2, 2]]), [[0, 0, 2000, 2000, 0, 0, 200]], 'a low stage');
});

test('far too many parts: as many boxes as fit, and never one closed box', () => {
  const rows = of(Array.from({ length: 225 }, (_, i) => [i % 15 * 2 - 14.1, i % 15 * 2 - 13.9, 0, 3, Math.floor(i / 15) * 2 - 14.1, Math.floor(i / 15) * 2 - 13.9]));
  assert.equal(rows.length, 48);
  assert.ok(rows.every((r) => r[2] <= 400 && r[3] <= 400));
  for (const r of rows) assert.ok(r.every(Number.isInteger) && r[2] > 0 && r[3] > 0 && r[6] > r[5], JSON.stringify(r));
});
