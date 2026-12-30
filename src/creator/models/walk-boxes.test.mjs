// What of a model is in a walker's way: doors, arches and gaps stay open, walls stay walls, and never more boxes than a kind holds.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { walkBoxes, walked } from './walk-boxes.mjs';

/** Boxes `[x0, x1, y0, y1, z0, z1]`, m, each turned by `turn` round the middle, as corners in mm about the middle of all, as `adopt` lays a model; `mid`: where that was, m. */
const built = (list) => {
  const out = [];
  for (const [x0, x1, y0, y1, z0, z1, turn = 0] of list) {
    const c = Math.cos(turn), s = Math.sin(turn), at = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) at.push([(x * c + z * s) * 1000, y * 1000, (z * c - x * s) * 1000]);
    for (const q of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) out.push(...at[q[0]], ...at[q[1]], ...at[q[2]], ...at[q[0]], ...at[q[2]], ...at[q[3]]);
  }
  const mid = [0, 1, 2].map((k) => { const v = out.filter((_, i) => i % 3 === k); return k === 1 ? 0 : (v.reduce((a, b) => Math.min(a, b), Infinity) + v.reduce((a, b) => Math.max(a, b), -Infinity)) / 2; });
  return Object.assign(Float32Array.from(out, (x, i) => x - mid[i % 3]), { mid: mid.map((x) => x / 1000) });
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

test('a house on a plinth, with posts: its door stays open and every wall stands', () => {
  const up = 0.5, w = 5, d = 4, post = (a) => [3.9 * Math.cos(a) - 0.05, 3.9 * Math.cos(a) + 0.05, up, up + 3, 2.9 * Math.sin(a) - 0.05, 2.9 * Math.sin(a) + 0.05];
  const c = built([[-w, w, 0, up, -d, d], [-w, w, up, up + 3, -d, -d + 0.2], [-w, -0.6, up, up + 3, d - 0.2, d], [0.6, w, up, up + 3, d - 0.2, d], [-0.6, 0.6, up + 2.2, up + 3, d - 0.2, d],
    [-w, -w + 0.2, up, up + 3, -d, d], [w - 0.2, w, up, up + 3, -d, d], ...Array.from({ length: 12 }, (_, i) => post(i / 12 * 2 * Math.PI))]);
  const rows = walkBoxes(c, sizeOf(c)), above = rows.filter((r) => r[6] > up * 1000 + 220);
  assert.ok(rows.some((r) => r[6] === 500 && r[2] > 4500 && r[3] > 3500), 'without steps nobody gets up: the plinth is one box');
  assert.ok(rows.length <= 20, `${rows.length} boxes: a wall is one, with the plinth inside it`);
  for (const [x, z] of [[0, 3.9], [0, 2], [0, 0]]) assert.ok(!shut(above, x, z, BODY), `open at ${x}, ${z}`);
  for (let x = -4.9; x < 5; x += 0.1) assert.ok(shut(above, x, -3.9, 0.1) && (Math.abs(x) < 0.7 || shut(above, x, 3.9, 0.1)), `a wall at ${x}`);
  for (let z = -3.9; z < 4; z += 0.1) assert.ok(shut(above, -4.9, z, 0.1) && shut(above, 4.9, z, 0.1), `a side wall at ${z}`);
});

test('what no kind may hold is never answered: a flat model, nothing at all, a triangle outside the box', () => {
  assert.deepEqual(walkBoxes(Float32Array.of(-1000, 0, -1000, 1000, 0, -1000, 0, 0, 1000), [2000, 0, 2000]), [[0, 0, 1000, 1000, 0, 0, 1]]);
  assert.deepEqual(walkBoxes(new Float32Array(0), [0, 0, 0]), [[0, 0, 5, 5, 0, 0, 1]]);
  const wall = built([[-2, -0.6, 0, 3, -0.1, 0.1], [0.6, 2, 0, 3, -0.1, 0.1]]), size = sizeOf(wall), outside = [90_000, 0, 90_000, 91_000, 2000, 90_000, 90_000, 0, 91_000, -9e8, 500, -9e8, -8e8, 900, -9e8, -9e8, 500, -8e8];
  assert.deepEqual(walkBoxes(Float32Array.from([...outside, ...wall]), size), walkBoxes(wall, size));
});

test('large triangles over one another by the thousand end soon and in little memory', () => {
  const corners = Float32Array.from({ length: 2000 * 9 }, (_, i) => [-5000, 300 + Math.floor(i / 9) % 1500, -5000, 5000, 400 + Math.floor(i / 9) % 1500, -5000, 0, 350, 5000][i % 9]), was = process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed;
  const rows = walkBoxes(corners, [10_000, 2000, 10_000]);
  assert.ok(rows.length > 0 && shut(rows, 0, 0));
  assert.ok(process.memoryUsage().arrayBuffers + process.memoryUsage().heapUsed - was < 500e6);
});

test('a round room on a round plinth, up two steps: the steps are a stair, its floor one rectangle, and the room is not filled', () => {
  const turned = (n, f) => Array.from({ length: n }, (_, i) => f(i / n * 2 * Math.PI, i)), up = 0.42;
  const c = built([...turned(12, (a) => [-1.4, 1.4, 0, up, -2.7, 2.7, a / 2]), [-0.8, 0.8, 0, 0.32, 2.6, 3.4], [-0.8, 0.8, 0, 0.16, 3.4, 3.7],
    ...turned(24, (a, i) => (i < 2 || i > 22 ? [-0.21, 0.21, 2.6, 3.4, 1.45, 1.6, a] : [-0.21, 0.21, up, 3.4, 1.45, 1.6, a])), ...turned(16, (a, i) => (i < 2 || i > 14 ? [0, 0, 0, 0, 0, 0] : [-0.03, 0.03, up, 1.4, 2.5, 2.56, a]))]);
  const { solids: rows, levels: [{ row, stairs, boxes }, ...others] } = walked(c, sizeOf(c)), walls = rows.filter((r) => r[6] > up * 1000 + 220), mid = c.mid[2];
  for (const z of [0, 1, 1.5, 2.3]) assert.ok(!shut(walls, 0, z - mid, BODY), `open at ${z}`);
  for (let a = 40; a <= 320; a += 5) assert.ok(shut(walls, Math.sin(a * Math.PI / 180) * 1.52, Math.cos(a * Math.PI / 180) * 1.52 - mid, 0.1), `the wall at ${a}`);
  assert.ok([3.6, 3.4, 3.2].every((z) => [-0.7, 0, 0.7].every((x) => !shut(rows, x, z - mid))), 'the steps are no boxes');
  assert.deepEqual([others.length, row.top_mm, stairs.map((s) => [s.from_mm, s.bottom_mm, s.top_mm, s.width_mm])], [0, 420, [[[0, Math.round((3.7 - mid) * 1000)], 0, 420, 1600]]]);
  const [w, d] = row.size_mm, [x, z] = row.at_mm, end = stairs[0].to_mm[1];
  assert.ok(w > 2000 && d > 2000 && Math.hypot(Math.abs(x) + w / 2, Math.abs(z + mid * 1000) + d / 2) < 3100, `its floor ends where the plinth does: ${JSON.stringify(row)}`);
  assert.ok(end <= z + d / 2 && end > z + d / 2 - 100, `the stair ends on it: ${end}`);
  assert.deepEqual(boxes.map((b) => b[6]), [320], 'as a box, for a world that measured no floor there: the step one does not simply walk over');
});
