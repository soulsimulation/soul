// Where a car stands in or by a place with no road (soulsimulation/soulsimulation#11391).
import assert from 'node:assert/strict';
import test from 'node:test';
import { BESIDE_M, gapTo, sizeOf, spotFor, spotIn } from './spot.mjs';

const Q = 2 ** 30, CAR = [0.85, 1.85], FROM = [0, -30], RING = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
const box = (x, z, w, d) => ({ c: [x, z], half: [w / 2, d / 2], u: [1, 0], y: [0, 1e6], sure: true });
const go = (boxes, more = {}) => spotFor({ ring: RING, middle: [0, 0], from: FROM, half: CAR, boxes, ...more });

test('a free middle stays the goal', () => {
  assert.deepEqual(go([]), { at: [0, 0] });
  assert.deepEqual(go([box(4, 4, 0.5, 0.5)]), { at: [0, 0] });
});

test('a taken middle: a spot in the place, on the side the car comes from', () => {
  const { at, none } = go([box(0, 0, 1, 1)]);
  assert.ok(!none && gapTo(RING, at) === 0 && at[1] < 0, String(at));
  assert.ok(Math.hypot(...at) > 0.85 + 0.5, `clear of what stands in the middle: ${at}`);
});

test('a full place: the nearest spot beside it, and one farther off is named and not driven to', () => {
  const { at, none } = go([box(0, 0, 10, 10)]);
  assert.ok(!none && gapTo(RING, at) > 0.85 && gapTo(RING, at) <= BESIDE_M, String(at));
  assert.ok(gapTo(RING, at) < 4, `beside it means close by, not at the end of what still counts: ${at}`);
  const wide = go([box(0, 0, 30, 30)]);
  assert.equal(wide.none, true);
  assert.ok(gapTo(RING, wide.at) > BESIDE_M, String(wide.at));
});

test('a yard shut off by walls is not driven into, though it is empty', () => {
  const walls = [box(0, -5, 11, 0.4), box(0, 5, 11, 0.4), box(-5, 0, 0.4, 11), box(5, 0, 0.4, 11)];
  const { at, none } = go(walls);
  assert.ok(!none && gapTo(RING, at) > 0, String(at));
});

test('a gap the car is too wide for is none, one it fits through is', () => {
const gate = (w) => [...[-1, 1].map((k) => box((k * (w / 2 + 5.5)) / 2, -5, 5.5 - w / 2, 0.4)), box(0, 5, 11, 0.4), box(-5, 0, 0.4, 11), box(5, 0, 0.4, 11)];
  assert.ok(gapTo(RING, go(gate(1.5)).at) > 0);
  assert.equal(gapTo(RING, go(gate(4)).at), 0);
});

test('the second try is by the edge, away from the first goal, on the side the car comes from', () => {
  const ring = [[-25, -15], [25, -15], [25, 15], [-25, 15]], { at } = go([], { ring, edge: [0, 0] });
  assert.ok(at[1] <= -12 && at[1] >= -18 && Math.abs(at[0]) < 2, String(at));
  assert.equal(go([box(0, 0, 60, 60)], { edge: [0, 0] }).none, true);
});

test('what stands about is read from the copy: boxes of nine numbers too, and not what is drawn, stepped over or alive', () => {
  const rot = [Q, 0, 0, 0], row = (id, kind, x, z, more = {}) => ({ id, kind, pos: [x * 1e6, 0, z * 1e6], rot, ...more });
  const kinds = { car: { geometry: { bounds_mm: [1700, 1400, 3700] } }, pot: { geometry: { bounds_mm: [600, 900, 600] } }, hill: { geometry: { bounds_mm: [400000, 90000, 400000] } } };
  const car = row('car', 'car', 0, -30), of = (...r) => spotIn(new Map([car, ...r].map((x) => [x.id, x])), kinds, { car, ring: RING, middle: [0, 0], from: FROM }).at;
  assert.deepEqual(sizeOf(kinds, car), CAR);
  assert.deepEqual(of(), [0, 0]);
  assert.notDeepEqual(of(row('t', 'table', 0, 0, { solids: [[0, 0, 2000, 1000, 0, 0, 800, 3, 1]] })), [0, 0], 'nine numbers');
  assert.notDeepEqual(of(row('p', 'pot', 0, 0)), [0, 0], 'a pot known by its size alone');
  assert.deepEqual(of(row('p', 'pot', 0, 0, { solids: [] })), [0, 0], 'the world says it has no boxes');
  assert.deepEqual(of(row('h', 'hill', 0, 0)), [0, 0], 'a hill is ground');
  assert.deepEqual(of(row('m', 'mat', 0, 0, { solids: [[0, 0, 4000, 4000, 0, 0, 100]] })), [0, 0], 'stepped over');
  assert.deepEqual(of(row('r', 'roof', 0, 0, { solids: [[0, 0, 4000, 4000, 0, 2500, 2700]] })), [0, 0], 'overhead');
  assert.deepEqual(of(row('s', 'pot', 0, 0, { soul: 'x' })), [0, 0], 'somebody walks on');
  assert.deepEqual(of(row('s', 'body', 0, 0, { soul: 'x' }), row('b', 'pot', 0, 0, { parent: 's' })), [0, 0], 'and takes the backpack along');
});
