// soulsimulation/soulsimulation#12187: near what is large, or what nobody stands on, is at its edge, outside, on dry ground;
// near a thing with a body it is as it was. Metres, on a plan with nothing else on it unless a row says so.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { copySpace, inside, overlap, relationSpots } from './space.mjs';

const mm = (ring) => ring.map((p) => p.map((v) => v * 1000)), yard = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const LAKE = yard(-40, -20, 80, 40);
// a lake bent like a horseshoe: its middle is on the land between its arms
const BENT = [[-30, 0], [30, 0], [30, 40], [20, 40], [20, 10], [-20, 10], [-20, 40], [-30, 40]];
const ENTRIES = {
  'eden:bench': { kind: 'eden:bench', slots: { seat: { admits: 'body', posture: 'sit' } }, geometry: { bounds_mm: [1500, 900, 500] } },
  'eden:post': { kind: 'eden:post', geometry: { bounds_mm: [200, 1000, 200] } },
  'eden:rowing_boat': { kind: 'eden:rowing_boat', vehicle: { ground: 'deep_water' }, geometry: { bounds_mm: [1400, 700, 3600] } },
};
const KINDS = { 'eden:bench@1': { admits: [], slots: { 0: { admits: 'body', posture: 'sit' } } } };
/** Where `kind` goes by `rel` in a world of the ground and `nodes`, and the plan it covers. */
function put(kind, rel, ...nodes) {
  const space = copySpace([{ id: 'w-0', kind: 'eden:world', parent: null }, { id: 'g-1', kind: 'eden:ground', parent: 'w-0', pos: [0, 0, 0] }, ...nodes.map((n) => ({ parent: 'g-1', pos: [0, 0, 0], ...n }))]);
  const [s] = relationSpots(rel, { kind }, { space, kinds: KINDS, entries: ENTRIES, ground: 'g-1' }), [w, , d] = ENTRIES[kind].geometry.bounds_mm.map((v) => v / 2000), co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  return { ...s, space, poly: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, z]) => [s.at[0] + x * co + z * si, s.at[1] - x * si + z * co]) };
}
/** How far `p` is from the ring, m. */
const off = (ring, p) => Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], v = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2))); return Math.hypot(p[0] - a[0] - t * v[0], p[1] - a[1] - t * v[1]); }));
const onShore = (s, ring, what) => { assert.ok(!overlap(s.poly, ring), `${what}: outside, ${s.at}`); assert.ok(off(ring, s.at) < 2.5, `${what}: at its edge, ${s.at}`); };
/** The way the front (+z) of what stands there looks. */
const front = (s) => [Math.round(Math.sin(s.yaw)) + 0, Math.round(Math.cos(s.yaw)) + 0];

test('a bench near a lake stands on its shore, nearest its middle, and looks at it', () => {
  const s = put('eden:bench', { near: 'the lake' }, { id: 'l-2', name: 'the lake', kind: 'eden:lake', water: true, outline: mm(LAKE) });
  onShore(s, LAKE, 'the lake');
  assert.ok(Math.abs(s.at[0]) < 1.01 && Math.abs(s.at[1]) > 20, `the near shore: ${s.at}`);
  assert.deepEqual(front(s), [0, s.at[1] > 0 ? -1 : 1]);
  assert.equal(put('eden:bench', { near: 'the lake', facing: 'n' }, { id: 'l-2', name: 'the lake', kind: 'eden:lake', water: true, outline: mm(LAKE) }).yaw, Math.PI, 'as --facing says');
});

test('a lake with a body in its record, a bent lake, a river and a lake that is also a named place: never in the water', () => {
  onShore(put('eden:bench', { near: 'l-2' }, { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE), solids: [[0, 0, 500, 500, 0]] }), LAKE, 'with a body');
  onShore(put('eden:post', { near: 'l-2' }, { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(BENT) }), BENT, 'bent');
  const river = put('eden:bench', { near: 'r-2' }, { id: 'r-2', kind: 'eden:river', water: true, line: mm([[0, -50], [0, 50]]), width: 8000 });
  assert.ok(Math.abs(river.at[0]) > 4 && Math.abs(river.at[0]) < 6 && Math.abs(river.at[1]) < 1, `the bank, halfway along: ${river.at}`);
  // the place is drawn a little smaller than the water: its edge is still in it
  const place = put('eden:bench', { near: 'n-3' }, { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE) }, { id: 'n-3', name: 'Long Water', kind: 'eden:place', outline: mm(yard(-39.5, -19.5, 79, 39)) });
  onShore(place, LAKE, 'its place');
});

test('near a named place, a field and a path: outside, at the edge, and off a path beside it', () => {
  const field = yard(10, 10, 60, 30);
  for (const kind of ['eden:place', 'eden:wheat_field']) onShore(put('eden:bench', { near: 'f-2' }, { id: 'f-2', kind, outline: mm(field) }), field, kind);
  const path = { id: 'p-2', kind: 'eden:footpath', line: mm([[-50, 5], [50, 5]]), width: 3000 }, s = put('eden:bench', { near: 'p-2' }, path);
  assert.ok(Math.abs(s.at[0]) < 1 && Math.abs(s.at[1] - 5) > 1.5 && Math.abs(s.at[1] - 5) < 3, `its side, halfway along: ${s.at}`);
  // a path runs along the shore that comes first: the bench is off it all the same
  const shore = [20, -20].map((z, i) => ({ id: `p-${3 + i}`, kind: 'eden:footpath', line: mm([[-45, z + Math.sign(z)], [45, z + Math.sign(z)]]), width: 1800 })), lake = { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE) };
  const off2 = put('eden:bench', { near: 'l-2' }, lake, ...shore);
  onShore(off2, LAKE, 'beside its paths');
  assert.ok(!off2.space.ways().some((w) => overlap(off2.poly, w.poly)), `on no path: ${off2.at}`);
});

test('a shore full of things: the next free piece of it; none at all is refused, with a dry spot', () => {
  const lake = { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE) }, wall = (id, x, z, w, d) => ({ id, kind: 'eden:wall', pos: [x * 1e6, 0, z * 1e6], solids: [[0, 0, w * 500, d * 500, 0]] });
  const s = put('eden:bench', { near: 'l-2' }, lake, wall('s-3', 0, -22.6, 80, 5), wall('s-4', 0, 22.6, 80, 5));
  onShore(s, LAKE, 'the ends');
  assert.ok(Math.abs(s.at[0]) > 40, `${s.at}`);
  assert.throws(() => put('eden:bench', { near: 'l-2' }, lake, wall('s-3', 0, -22.6, 90, 5), wall('s-4', 0, 22.6, 90, 5), wall('s-5', -42.6, 0, 5, 50), wall('s-6', 42.6, 0, 5, 50)),
    (e) => e.code === 'place.no-room' && /the edge of l-2/.test(e.message) && (!e.nearest || !inside(LAKE, e.nearest.at)));
});

test('one moved goes to the shore nearest itself; a place with water all round is refused by that word', () => {
  const nodes = [{ id: 'w-0', kind: 'eden:world', parent: null }, { id: 'g-1', kind: 'eden:ground', parent: 'w-0', pos: [0, 0, 0] }, { id: 'l-2', kind: 'eden:lake', parent: 'g-1', pos: [0, 0, 0], water: true, outline: mm(LAKE) },
    { id: 'b-3', kind: 'eden:bench', parent: 'g-1', pos: [50e6, 0, 30e6], solids: [[0, 0, 750, 250, 0]] }];
  const [s] = relationSpots({ near: 'l-2' }, { node: 'b-3' }, { space: copySpace(nodes), kinds: KINDS, entries: ENTRIES, ground: 'g-1' });
  assert.ok(Math.hypot(s.at[0] - 40, s.at[1] - 20) < 2.5, `the corner it was by: ${s.at}`);
  assert.equal(s.yaw, null, 'and keeps its way');
  assert.throws(() => put('eden:bench', { near: 'n-3' }, { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE) }, { id: 'n-3', kind: 'eden:place', outline: mm(yard(-3, -3, 6, 6)) }),
    (e) => e.code === 'place.no-room' && /water all round/.test(e.message));
});

test('a boat near a lake is on it; near a fountain, a house and a spot are as they were', () => {
  const lake = { id: 'l-2', kind: 'eden:lake', water: true, outline: mm(LAKE) };
  assert.ok(inside(LAKE, put('eden:rowing_boat', { near: 'l-2' }, lake).at));
  for (const [what, x, z] of [['fountain', 1, 1], ['house', 5, 4]]) {
    const s = put('eden:post', { near: 'b-2' }, { id: 'b-2', kind: `eden:${what}`, pos: [100e6, 0, 0], solids: [[0, 0, x * 1000, z * 1000, 0]] });
    assert.deepEqual(s.at.map((v) => Math.round(v * 100) / 100), [100 + x + 0.15, 0], `${what}: past its east side`);
  }
  assert.deepEqual(put('eden:post', { near: '60,60' }, lake).at, [60, 60]);
});
