// The level ground under a house on a slope (soulsimulation/soulsimulation#11568): which things get it, that the ground is
// level where a Soul goes in, and what it is never laid under.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { footOf, housesOn, levelOps, MOST_M, othersOn } from './level.mjs';
import { heightAt } from './terrain/terrain.mjs';

const KINDS = join(dirname(fileURLToPath(import.meta.url)), '../../kit/share/content/kinds');
const kinds = Object.fromEntries(readdirSync(join(KINDS, 'places')).filter((f) => f.endsWith('.json')).map((f) => { const e = JSON.parse(readFileSync(join(KINDS, 'places', f), 'utf8')); return [e.kind, e]; }));
/** Ground of 4 x 4 tiles of 64 m, a sample a metre, `rise` its slope to the east but level where x < -40. */
function ground(rise) {
  const n = 64, tiles = [];
  for (let tx = -2; tx < 2; tx++) for (let tz = -2; tz < 2; tz++) tiles.push({ tx, tz, heights: Int32Array.from({ length: (n + 1) ** 2 }, (_, k) => Math.round(Math.max(0, tx * n + (k % (n + 1)) + 40) * rise * 1000)), classes: new Uint8Array(n * n) });
  return { id: 'g-1', tileMm: 64_000, tiles, things: [], bodies: [] };
}
const liftIn = (g) => (x, z) => { const h = heightAt(g.tiles, g.tileMm, BigInt(x), BigInt(z)); return h === null ? null : Number(h); };
const setOn = (g, kind, x, z, more = {}) => ({ op: 'place', in: g.id, kind, at: [x * 1e6, liftIn(g)(x * 1e6, z * 1e6), z * 1e6], ...more });
const read = (g, ops, entries = kinds) => housesOn(ops, { ground: g.id, lift: liftIn(g), entryOf: (k) => entries[k], rowOf: () => undefined });
/** The ground after `made`. */
const after = (g, made) => { const rows = new Map(made.ops[0].rows.map((r) => [`${r[0]},${r[1]}`, r])); return liftIn({ ...g, tiles: g.tiles.map((t) => { const r = rows.get(`${t.tx},${t.tz}`); return r ? { ...t, heights: new Int32Array(new Uint8Array(Buffer.from(r[2].hex, 'hex')).buffer) } : t; }) }); };

test('every building of the library with a floor of its own gets level ground on a slope of 5 %, and none on level ground', () => {
  const g = ground(0.05), flat = ground(0), names = Object.keys(kinds).filter((k) => footOf(kinds[k]));
  for (const k of ['eden:chapel', 'eden:church', 'eden:house', 'eden:lighthouse']) assert.ok(names.includes(k), k);
  for (const k of names) {
    assert.deepEqual(read(flat, [setOn(flat, k, 20, 0)]), [], k);
    const houses = read(g, [setOn(g, k, 20, 0)]), foot = footOf(kinds[k]), wide = Math.max(foot.flat[2] - foot.flat[0], ...foot.landings.map((l) => Math.max(Math.abs(l[0]), Math.abs(l[2])) * 2));
    if (!houses.length) { assert.ok(wide * 0.05 <= 0.25, k); continue; }
    const made = levelOps(houses, { g });
    if (made.no) { assert.ok(wide * 0.05 > MOST_M, `${k}: ${made.no}`); continue; }
    const h = after(g, made), [[, level]] = made.heights;
    for (const b of [foot.flat, ...foot.landings]) for (const [x, z] of [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]]) assert.ok(Math.abs(h(Math.round((20 + x) * 1e6), Math.round(z * 1e6)) - level) <= 20_000, `${k} at ${x},${z}`);
    // what it leaves is walked: no step between two samples higher than a Soul takes, and far off nothing changed
    for (let x = -30; x < 60; x++) assert.ok(Math.abs(h((x + 1) * 1e6, 0) - h(x * 1e6, 0)) <= 560_000, `${k}: a bank at ${x}`);
    assert.equal(h(-20e6, 40e6), liftIn(g)(-20e6, 40e6));
  }
});

test('ground is not laid where it is too steep, nor under a thing, a road or a Soul: it says what is in the way', () => {
  const g = ground(0.6), said = levelOps(read(g, [setOn(g, 'eden:chapel', 20, 0)]), { g });
  assert.match(said.no, /^it is too steep there: .* 1\.5 m is the most/);
  const s = ground(0.05), houses = read(s, [setOn(s, 'eden:chapel', 20, 0)]);
  assert.match(levelOps(houses, { g: s, taken: ([x]) => (x > 24 && x < 26 ? 'a road' : null) }).no, /^a road is where the ground would change$/);
  assert.match(levelOps(houses, { g: { ...s, bodies: [{ id: 'b-1', position: [24e6, 0, 0] }] } }).no, /^a Soul \(b-1\) is where the ground would change$/);
});

test('two houses that touch share one level, a tree in the same edit follows the ground, a house on a deck and an edit that shapes the land are left alone', () => {
  const g = ground(0.05), far = setOn(g, 'eden:tree', 27, 3), ops = [setOn(g, 'eden:house', 20, 0), setOn(g, 'eden:house', 20, 9), far], houses = read(g, ops);
  const others = othersOn(ops, { ground: g.id, lift: liftIn(g), houses }), made = levelOps(houses, { g, others }), by = new Map(made.heights), h = after(g, made);
  assert.equal(houses.length, 2);
  assert.equal(by.get(0), by.get(1));
  assert.deepEqual(others, [[2, 27e6, 3e6]]);
  assert.equal(by.get(2) ?? far.at[1], h(27e6, 3e6));
  assert.deepEqual(read(g, [setOn(g, 'eden:house', 20, 0, { at: [20e6, 9e6, 0] })]), [], 'a height of its own');
  assert.deepEqual(read(g, [setOn(g, 'eden:house', 20, 0), { op: 'rows', node: g.id, field: 25, rows: [] }]), []);
});
