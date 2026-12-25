import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongRoads, inLane, legsOf, nearestOn, routeOf, stopBefore, straightened } from './route.mjs';

// The roads of a small town by a highway, as a world lays them, metres: a dirt road north from a camp, the highway it
// meets at its side, the way into town, the avenue that goes on from it.
const NORTH = { line: [[-95, 49], [-92, -190], [-484, -609]], wide: 8 };
const HIGHWAY = { line: [[-1970, 490], [-1875, 450], [-1720, 365], [-1570, 265], [-1095, -115], [-750, -395], [-484, -609], [-300, -780]], wide: 12 };
const ENTRY = { line: [[-1875, 450], [-1870, 635], [-1870, 825]], wide: 8 }, AVENUE = { line: [[-1870, 825], [-1870, 1420]], wide: 8 };
const ROADS = [HIGHWAY, AVENUE, ENTRY, NORTH], CAMP = [-95, 40], INN = [-1845, 880];
const off = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d); return ((p[0] - a[0]) * -d[1] + (p[1] - a[1]) * d[0]) / l; };

test('a drive to town goes by the roads, north to the highway first, and none of its legs is longer than one steer', () => {
  const { legs, roads } = routeOf(ROADS, CAMP, [-1870, 887]);
  assert.equal(roads, true);
  let at = CAMP, all = 0;
  for (const l of legs) { const d = Math.hypot(l[0] - at[0], l[1] - at[1]); assert.ok(d <= 1100, `${d} m`); all += d; at = l; }
  assert.ok(all > 2900 && all < 3000, `${all} m in all`);
  assert.ok(legs.some((l) => l[1] < -550), 'it goes to the highway in the north');
  assert.ok(Math.hypot(at[0] + 1870, at[1] - 887) < 2, `it ends at ${at}`);
});

test('every leg ends in the right-hand lane, and each comes out of a corner in it', () => {
  const line = inLane(alongRoads(ROADS, CAMP, [-1870, 887]));
  // On the highway, south-west: the right side is the north-west one, 1.75 m off the middle.
  const on = line.filter(([x, z]) => x < -800 && x > -1500);
  assert.ok(on.length >= 1);
  for (const p of on) assert.ok(Math.abs(off(p, [-1570, 265], [-1095, -115]) + 1.75) < 0.3 || Math.abs(off(p, [-1095, -115], [-1570, 265]) - 1.75) < 0.3, `${off(p, [-1095, -115], [-1570, 265])}`);
  // Down the avenue, south: the right side is west of its middle.
  assert.ok(Math.abs(line.at(-1)[0] + 1871.75) < 0.01, `${line.at(-1)}`);
});

test('a place beside a road is driven to over the road, then to the place itself', () => {
  const { legs } = routeOf(ROADS, CAMP, INN);
  assert.deepEqual(legs.at(-1), INN);
  const before = legs.at(-2);
  assert.ok(Math.abs(before[0] + 1871.75) < 0.3 && Math.abs(before[1] - 880) < 0.3, `${before}`);
});

test('with no road, or none that joins the two, it goes straight on in legs one steer reaches', () => {
  assert.deepEqual(routeOf([], [0, 0], [3000, 0]), { legs: [[1000, 0], [2000, 0], [3000, 0]], roads: false });
  const apart = [{ line: [[0, 0], [100, 0]], wide: 8 }, { line: [[2000, 0], [2100, 0]], wide: 8 }];
  assert.equal(routeOf(apart, [0, 0], [2100, 0]).roads, false);
  assert.deepEqual(legsOf([0, 0], [[10, 0]]), [[10, 0]]);
});

test('a road drawn with many points keeps its corners alone', () => {
  const many = Array.from({ length: 101 }, (_, i) => [i, 0]).concat(Array.from({ length: 50 }, (_, i) => [100, i + 1]));
  assert.deepEqual(straightened(many), [[0, 0], [100, 0], [100, 50]]);
});

test('a place is stopped at on the road before it, and one far from any road is driven to itself', () => {
  const inn = stopBefore(ROADS, INN, CAMP);
  assert.equal(inn.road, true);
  assert.ok(Math.abs(inn.at[0] + 1871.75) < 0.05 && Math.abs(inn.at[1] - 880) < 0.05, `${inn.at}: right of the avenue's middle, driven south`);
  assert.deepEqual(stopBefore(ROADS, INN, CAMP, { marked: true }).at, [-1870, 880]);
  assert.deepEqual(stopBefore(ROADS, [-1240, 1805], CAMP), { at: [-1240, 1805], road: false });
  const { legs } = routeOf(ROADS, CAMP, inn.at);
  assert.deepEqual(legs.at(-1), inn.at);
});

// The highway of a served town, as it is drawn there: a car on it stood at each of its slight bends (the ends of legs of 37 and
// 74 m), and two riders who took a stand for the stop were left behind.
const DRAWN = { line: [[-1984.0, 496.0], [-1970.0, 490.0], [-1938.0, 477.0], [-1907.0, 463.0], [-1875.0, 450.0], [-1844.0, 433.0], [-1813.0, 416.0], [-1782.0, 399.0], [-1751.0, 382.0], [-1720.0, 365.0], [-1690.0, 345.0], [-1660.0, 325.0], [-1630.0, 305.0], [-1600.0, 285.0], [-1570.0, 265.0], [-1540.0, 241.0], [-1511.0, 218.0], [-1481.0, 194.0], [-1451.0, 170.0], [-1422.0, 146.0], [-1392.0, 123.0], [-1362.0, 99.0], [-1332.0, 75.0], [-1303.0, 51.0], [-1273.0, 28.0], [-1243.0, 4.0], [-1214.0, -20.0], [-1184.0, -44.0], [-1154.0, -67.0], [-1125.0, -91.0], [-1095.0, -115.0], [-1066.0, -138.0], [-1037.0, -162.0], [-1009.0, -185.0], [-980.0, -208.0], [-951.0, -232.0], [-922.0, -255.0], [-894.0, -278.0], [-865.0, -302.0], [-836.0, -325.0], [-807.0, -348.0], [-779.0, -372.0], [-750.0, -395.0], [-720.0, -419.0], [-689.0, -444.0], [-659.0, -468.0], [-628.0, -493.0], [-598.0, -517.0], [-568.0, -542.0], [-537.0, -566.0], [-507.0, -591.0], [-476.0, -615.0], [-446.0, -640.0], [-416.0, -664.0], [-385.0, -689.0], [-366.0, -704.0]], wide: 12 };
test('a slight bend ends no leg: on a highway drawn with many, each leg but the last is long enough to be driven on from', () => {
  const from = [-549, -559], to = stopBefore([DRAWN], [-1887, 520], from).at, { legs, roads } = routeOf([DRAWN], from, to);
  assert.equal(roads, true);
  let a = from; const long = legs.map((l) => { const d = Math.hypot(l[0] - a[0], l[1] - a[1]); a = l; return Math.round(d); });
  assert.ok(long.length <= 6 && long.slice(0, -1).every((d) => d > 100), `${long}`);
  // and nowhere off its own side of the road by more than the bend it leaves out
  a = from;
  for (const l of legs) { for (let k = 1; k <= 50; k++) { const p = [a[0] + (l[0] - a[0]) * k / 50, a[1] + (l[1] - a[1]) * k / 50]; assert.ok(nearestOn([DRAWN], p).off < 1.75 + 1 + 0.5, `${p}`); } a = l; }
});
