// What a place without a height stood on the bed of a water, and the two heights it was meant for (soulsimulation/soulsimulation#11652).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inWater, ofWater, withInWater } from './in-water.mjs';

const M = 1_000_000, G = 'g-1', KINDS = {
  'mine:arch': { geometry: { bounds_mm: [3200, 1970, 15_000] } }, 'eden:post': { geometry: { bounds_mm: [100, 900, 100] } }, 'eden:canoe': { vehicle: { ground: 'deep_water' } }, 'mine:hull': { looks: { shape: { tags: ['wood', 'boat'] } } },
  'eden:pier': { geometry: { deck: { over_water_mm: 700 } } }, 'mine:reed': { card: { category: 'c' }, text: { c: 'water' } }, 'eden:lamp': { card: { category: 'light' } },
};
/** A canal along x: the bed at -1.4 m, its sides rising from z 4 to 6 m, the banks level at 0; the north one a hill further out. */
const height = (z) => { const a = Math.abs(z); return a <= 4 ? -1.4 : a <= 6 ? -1.4 + (a - 4) * 0.7 : z > 12 ? (z - 12) * 0.5 : 0; };
const lift = (x, z) => (Math.abs(x) > 40 * M ? null : Math.round(height(z / M) * M));
const canal = { 11: [[-40_000, -5_500], [40_000, -5_500], [40_000, 5_500], [-40_000, 5_500]], 18: -350 }, course = { 16: [[-40_000, 0], [0, 0], [40_000, 0]], 17: 11_000, 18: -350 };
const place = (kind, x, z, more = {}) => ({ op: 'place', name: 1, kind, in: G, at: [x * M, lift(x * M, z * M), z * M], support: { which: 1, node: G, height: 0 }, ...more });
const seen = (ops, more = {}) => inWater(ops, { ground: G, lift, entryOf: (k) => KINDS[k], rowOf: () => undefined, waters: () => [canal], ...more });

test('a thing on the bed: how deep, the water\'s height and the bank\'s, whether the water is an outline or a course', () => {
  for (const waters of [() => [canal], () => [course]]) {
    assert.deepEqual(seen([place('mine:arch', 3, 1)], { waters }).things, [{ name: 1, at: [3, 1], deep_m: 1.05, water_m: -0.35, bank_m: 0, shows_m: 0.92 }]);
    assert.deepEqual(seen([place('eden:post', 3, 0)], { waters }).things.map((r) => [r.bank_m, r.shows_m]), [[0, 0]], 'in the very middle, wholly under');
    assert.deepEqual(seen([place('eden:post', 3, 7)], { waters }).things, [], 'on the bank');
    assert.deepEqual(seen([place('eden:post', 3, 5.45)], { waters }).things, [], 'at the edge, in a hand of water');
  }
  // a hill behind the bank is not the bank; a world's end by the shore still says the water
  assert.equal(seen([place('eden:post', 0, 5)]).things[0].bank_m, 0);
  assert.equal(seen([place('eden:post', 39.9, 0)], { waters: () => [{ ...canal, 11: [[-40_000, -30_000], [40_100, -30_000], [40_100, 30_000], [-40_000, 30_000]] }] }).things[0].bank_m, undefined);
});

test('what belongs there by its own record, one with a height of its own, in a room or a slot, and an edit of the ground are not named', () => {
  assert.deepEqual(Object.keys(KINDS).filter((k) => ofWater(KINDS[k])), ['eden:canoe', 'mine:hull', 'eden:pier', 'mine:reed']);
  for (const o of [place('eden:canoe', 0, 0), place('mine:hull', 0, 0), place('eden:pier', 0, 0), place('mine:reed', 0, 0), place('mine:none', 0, 0), place('eden:post', 0, 0, { support: undefined }), place('eden:post', 0, 0, { in: 'r-1' })]) assert.deepEqual(seen([o]).things, [], JSON.stringify(o));
  assert.deepEqual(seen([place('eden:post', 0, 0), { op: 'set', node: G, field: 25, value: [] }]).things, []);
  const row = { parent: G, kind: 'eden:post', fields: { 23: 2_000_000 } }, moved = { ...place('x', 0, 0), op: 'move', node: 't-9', name: undefined };
  assert.deepEqual(seen([moved], { rowOf: () => row }).things.map((r) => [r.id, r.shows_m]), [['t-9', 0.75]], 'a moved one, twice its size');
  const many = seen(Array.from({ length: 20 }, (_, i) => place('eden:post', i, 0, { name: i })));
  assert.deepEqual([many.things.length, many.more], [16, 4]);
});

test('the words: the depth, what shows, the bank\'s height with the command, and the water\'s', () => {
  const [row] = seen([place('mine:arch', 136.5 - 130, 2)]).things, said = withInWater({ ok: true, in_water: [{ ...row, id: 'w-7' }] }, 'c_1');
  assert.match(said.in_water[0].fix, / god move w-7 --at 6\.5,0,2 --creator c_1$/);
  assert.equal(said.warning, `it stands on the bed of a water at 6.5,2, 1.05 m deep, and 0.92 m of it shows; the bank is at 0 m: \`${said.in_water[0].fix}\`; the water at -0.35 m: \`--at 6.5,-0.35,2\``);
  assert.equal(withInWater({ ok: true, in_water: [row] }).in_water[0].fix, '--at 6.5,0,2', 'a check placed nothing');
  assert.match(withInWater({ warning: 'before', in_water: [row, row], in_water_more: 3 }).warning, /^before\. 5 things stand on the bed of a water; the first stands on/);
  const plain = { ok: true };
  assert.equal(withInWater(plain), plain);
});
