// The steps of a model and what they lead to: a real flight is one stair and its level one floor; a stool beside a counter is neither.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { levelsOf } from './steps.mjs';
import { walked } from './walk-boxes.mjs';

/** Boxes `[x0, x1, y0, y1, z0, z1]`, m, the whole turned by `turn`, as corners in mm. */
const built = (list, turn = 0) => {
  const out = [], c = Math.cos(turn), s = Math.sin(turn);
  for (const [x0, x1, y0, y1, z0, z1] of list) {
    const at = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) at.push([(x * c + z * s) * 1000, y * 1000, (z * c - x * s) * 1000]);
    for (const q of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) out.push(...at[q[0]], ...at[q[1]], ...at[q[2]], ...at[q[0]], ...at[q[2]], ...at[q[3]]);
  }
  return Float32Array.from(out);
};
/** Steps before a front at `z` that lead up to `top`: `n` of them, `wide` and `deep`; `under`: each runs on beneath the next. */
const steps = (n, top, z, wide, deep, under = 0) => Array.from({ length: n }, (_, i) => [-wide / 2, wide / 2, 0, top * (n - i) / (n + 1), z + i * deep - under, z + (i + 1) * deep]);
const said = (list, turn) => levelsOf(built(list, turn), 12_000).map(({ y, flights }) => [y, flights.map((f) => [Math.round(f.v1 - f.v0), Math.round(Math.hypot(f.to - f.from)), f.treads.length])]);

test('steps as people make them are a flight: 15 to 20 cm high, 25 to 40 cm deep, narrower than the front, one running on beneath the next', () => {
  const plinth = (top) => [-5, 5, 0, top, -4, 4];
  assert.deepEqual(said([plinth(0.51), ...steps(2, 0.51, 4, 1.8, 0.3)]), [[510, [[1800, 600, 2]]]]);
  assert.deepEqual(said([plinth(0.6), ...steps(2, 0.6, 4, 0.9, 0.25)]), [[600, [[900, 500, 2]]]]);
  assert.deepEqual(said([plinth(0.6), ...steps(3, 0.6, 4, 1.2, 0.4, 0.5)]), [[600, [[1200, 1200, 3]]]]);
  assert.deepEqual(said([plinth(1.2), ...steps(6, 1.2, 4, 1.4, 0.28)]), [[1200, [[1400, 1680, 6]]]]);
  // Turned in the model, and with a second one behind.
  assert.deepEqual(said([plinth(0.51), ...steps(2, 0.51, 4, 1.8, 0.3)], 0.5), [[510, [[1800, 600, 2]]]]);
  const back = steps(2, 0.51, 4, 1, 0.3).map(([x0, x1, y0, y1, z0, z1]) => [x0, x1, y0, y1, -z1, -z0]);
  assert.deepEqual(said([plinth(0.51), ...steps(2, 0.51, 4, 1.8, 0.3), ...back]), [[510, [[1800, 600, 2], [1000, 600, 2]]]], 'the widest first');
  // Each a little narrower than the last: as wide as the narrowest.
  assert.deepEqual(said([plinth(0.51), [-1.2, 1.2, 0, 0.17, 4.3, 4.6], [-0.8, 0.8, 0, 0.34, 4, 4.3]]), [[510, [[1600, 600, 2]]]]);
});

test('what is no way up stays none: a top without steps, a stool beside a counter, steps too high, too narrow or too steep, a shelf', () => {
  const block = [-2, 2, 0, 0.51, -1, 1];
  assert.deepEqual(said([block]), []);
  assert.deepEqual(said([[-1, 1, 0, 0.9, -0.5, 0.5], [-0.2, 0.2, 0, 0.45, 0.6, 1]]), [], 'a stool beside a counter');
  assert.deepEqual(said([[-2, 2, 0, 0.9, -0.5, 0.5], [-0.7, 0.7, 0, 0.2, 0.5, 1.2]]), [], 'a footboard before a counter');
  assert.deepEqual(said([block, ...steps(1, 0.51, 1, 1.8, 0.3)]), [], 'two steps of 25 cm');
  assert.deepEqual(said([block, ...steps(2, 0.51, 1, 0.6, 0.3)]), [], 'steps 60 cm wide');
  assert.deepEqual(said([block, ...steps(2, 0.51, 1, 1.8, 0.1)]), [], 'steps 10 cm deep');
  assert.deepEqual(said([block, ...steps(2, 0.51, 1.3, 1.8, 0.3)]), [], 'steps that stand 30 cm before it');
  assert.deepEqual(said([0.2, 0.4, 0.6, 0.8, 1].map((y) => [-1, 1, y - 0.03, y, -0.6, 0.6])), [[200, []], [400, []]], 'shelves over one another lead nowhere');
});

test('a court of slabs round a deck of fine tiles ends: past so many looks no flight is told, and all is as without steps', () => {
  const N = 190, deck = [], at = (i) => (i / N - 0.5) * 20_000;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) deck.push(at(i), 400, at(j), at(i), 400, at(j + 1), at(i + 1), 400, at(j + 1), at(i), 400, at(j), at(i + 1), 400, at(j + 1), at(i + 1), 400, at(j));
  const slab = (x, z) => [x - 0.36, x + 0.36, 0, 0.2, z - 0.36, z + 0.36], round = Array.from({ length: 18 }, (_, i) => (i - 8.5) * 1.1);
  const with_ = (list) => levelsOf(Float32Array.from([...deck, ...built(list)]), 21_500).map(({ y, flights }) => [y, flights.length]);
  assert.deepEqual(with_([slab(0, 10.36)]), [[400, 1]], 'one slab before it is a step');
  assert.deepEqual(with_(round.flatMap((v) => [slab(v, 10.36), slab(v, -10.36), slab(10.36, v), slab(-10.36, v)])), [[400, 0]]);
});

test('a house on a plinth: its floor and its stair touch, the walls stay, and only its steps are no boxes', () => {
  const c = built([[-5, 5, 0, 0.51, -4.3, 3.7], ...steps(2, 0.51, 3.7, 1.8, 0.3), [-5, 5, 0.51, 3.5, -4.3, -4.1], [-5, -0.6, 0.51, 3.5, 3.5, 3.7], [0.6, 5, 0.51, 3.5, 3.5, 3.7], [-0.6, 0.6, 2.7, 3.5, 3.5, 3.7],
    [-5, -4.8, 0.51, 3.5, -4.3, 3.7], [4.8, 5, 0.51, 3.5, -4.3, 3.7], [-1, 0, 0.51, 1.25, -2, -1.2]]);
  const { solids, levels: [{ row, stairs, boxes }] } = walked(c, [10_000, 3500, 8600]);
  assert.deepEqual(row, { top_mm: 510, size_mm: [10_000, 8000], at_mm: [0, -300] }, 'a table on it cuts no piece out of it');
  assert.deepEqual(stairs, [{ from_mm: [0, 4300], to_mm: [0, 3700], bottom_mm: 0, top_mm: 510, width_mm: 1800 }]);
  assert.ok(solids.every((b) => b[1] + b[3] <= 3800), JSON.stringify(solids));
  assert.ok(solids.some((b) => b[6] === 510 && b[2] > 4900) && solids.filter((b) => b[6] === 3500).length >= 4 && solids.some((b) => b[6] === 1250));
  assert.deepEqual(boxes, [[0, 3850, 150, 900, 90_000, 0, 340]]);
});
