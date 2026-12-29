import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { runSpace } from './space.mjs';
import { ringsFrom } from './open-ground.mjs';

// Wishes of round two, made small. The ground of a world with a mill at 0,0, a path past it, a wood round both and a meadow
// further off: what `free` answers whoever wants a place near the mill.
const at0 = { parent: 'g-0', pos: [0, 0, 0] }, box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000));
const solid = (id, name, x, z, hx, hz) => ({ ...at0, id, name, kind: 'eden:thing@x', pos: [x * 1e6, 0, z * 1e6], solids: [[0, 0, hx * 1000, hz * 1000, 0, 0, 3000]] });
const base = [{ id: 'w-0', kind: 'eden:world@1', parent: null }, { ...at0, id: 'g-0', kind: 'eden:ground@1', parent: 'w-0' }];
const mill = solid('m-1', 'mill', 0, 0, 3, 3);
const path = { ...at0, id: 'p-1', name: 'mill lane', kind: 'eden:footpath@x', line: [[-90_000, 7000], [90_000, 7000]], width: 4000 };
const wood = { ...at0, id: 'o-1', name: 'old wood', kind: 'eden:woodland@x', outline: box(-90, -90, 30, 90), plants: { density: 0.02, apart: 3.2 } };
const tufts = { ...at0, id: 'o-2', name: 'meadow grass', kind: 'eden:woodland@x', outline: box(-90, -90, 90, 90), plants: { density: 0.03, apart: 1.1 } };
const pond = { ...at0, id: 'l-1', name: 'pond', kind: 'eden:pond@x', water: true, outline: box(34, -8, 50, 4) };

/** `free` in a world of `things`, with what the world is asked; `no` says which spots it refuses. */
async function free(things, args, no = () => null) {
  const asked = [], nodes = [...base, ...things];
  const ask = async (r) => {
    if (r.op === 'space') return r.heights ? { ok: true, heights: r.heights.map(() => 0) } : { ok: true, nodes, at: 7 };
    if (r.op !== 'edit') return { ok: true };
    const [x, , z] = r.ops[1].at.map((v) => v / 1000), code = no([x, z], r.ops[0].entry.geometry.bounds_mm.map((v) => v / 1000));
    asked.push([x, z]);
    return code ? { ok: false, code } : { ok: true, checked: true, names: {} };
  };
  return { ...await runSpace('free', args, { home: tmpdir(), ask, pw: null }), asked };
}
const hits = ([x, z], [w, d], [x0, z0, x1, z1]) => x + w / 2 > x0 && x - w / 2 < x1 && z + d / 2 > z0 && z - d / 2 < z1;

test('g68: a place near the mill is beside its path, never on it, and what is nearer is said with why it was passed over', async () => {
  const a = await free([mill, path, tufts], ['7x7', '--near', '0,8']);
  assert.equal(a.world, 'takes', JSON.stringify(a));
  assert.ok(!hits(a.at, [7, 7], [-90, 5, 90, 9]), `${a.at} is on the lane`);
  assert.deepEqual([a.nearer.at, a.nearer.distance, a.nearer.across], [[0, 8], 0, ['mill lane']]);
  assert.equal(a.across, undefined);
  assert.equal(a.asked.length, 1, 'the world is asked about the one that is given only');
});

test('g53, g57: something large gets ground without trees and out of the water; grass is no reason, and a lamp may stand in a wood', async () => {
  const all = [mill, path, wood, tufts, pond], a = await free(all, ['14x14', '--near', '0,0']);
  assert.ok(!hits(a.at, [14, 14], [-90, -90, 29, 90]) && !hits(a.at, [14, 14], [34, -8, 50, 4]) && !hits(a.at, [14, 14], [-90, 5, 90, 9]), JSON.stringify(a));
  assert.ok(a.nearer.distance < a.distance && a.nearer.across.some((w) => /^old wood: about 4 trees, bushes or rocks$/.test(w)), JSON.stringify(a.nearer));
  const lamp = await free(all, ['1x1', '--near', '-20,-20']);
  assert.deepEqual([lamp.at, lamp.nearer, lamp.across], [[-20, -20], undefined, undefined]);
});

test('wood on every side: the nearest off the path is given, and the answer says what stands there', async () => {
  const a = await free([mill, path, { ...wood, outline: box(-200, -200, 200, 200) }], ['14x14', '--near', '0,0']);
  assert.equal(a.world, 'takes');
  assert.ok(!hits(a.at, [12, 12], [-90, 5, 90, 9]), `${a.at}: less than a metre of the lane`);
  assert.equal(a.across.at(-1), 'old wood: about 4 trees, bushes or rocks');
  // --most keeps its order, and says of each spot what is in it
  const many = await free([mill, path, { ...wood, outline: box(-200, -200, 200, 200) }], ['14x14', '--near', '0,0', '--most', '3']);
  assert.deepEqual(many.spots.map((s) => s.across), Array(3).fill(['old wood: about 4 trees, bushes or rocks']), JSON.stringify(many.spots));
  // something small looks farther out at some thousand spots, not at a quarter of a million
  const spots = [...ringsFrom({ point: [0, 0], fills: [], rooms: [] }, [1, 1], 60, 250)];
  assert.ok(spots.length > 5000 && spots.length < 15_000, `${spots.length} spots`);
  // and paved from end to end, a spot on the paving rather than none
  const paved = await free([{ ...path, line: [[-200_000, 0], [200_000, 0]], width: 400_000 }], ['14x14', '--near', '0,0']);
  assert.deepEqual([paved.at, paved.across, paved.nearer], [[0, 0], ['mill lane'], undefined]);
});

test('the corner of a path is less than ten trees, and clear ground farther out is named', async () => {
  // wood on every side but for a glade the lane cuts by a corner; open ground from x 110
  const glade = [box(-110, -110, 110, 0), box(-110, 24, 110, 110), box(-110, 0, -12, 24), box(12, 0, 110, 24)].map((outline, i) => ({ ...wood, id: `o-${i}`, name: `wood ${i}`, outline }));
  const lane = { ...path, line: [[-12_000, 23_000], [-10_000, 23_000]], width: 2000 };
  const a = await free([lane, ...glade], ['24x24', '--near', '0,12']);
  assert.deepEqual([a.at, a.across], [[0, 12], ['mill lane']], JSON.stringify(a));
  assert.ok(a.farther.at[0] >= 122 || a.farther.at[0] <= -122 || Math.abs(a.farther.at[1]) >= 122, JSON.stringify(a.farther));
  assert.equal(a.farther.across, undefined);
});

test('the world refuses the open ground: the next kind of ground is asked about, inside the twelve questions', async () => {
  const a = await free([mill, path, wood], ['8x8', '--near', '20,-20'], ([x]) => (x > 33 ? 'edit.would-bury' : null));
  assert.equal(a.world, 'takes', JSON.stringify(a));
  assert.ok(a.passed.length > 0 && a.asked.length <= 12, `${a.asked.length} asked`);
  assert.deepEqual(a.across?.length, 1);
});

test('g67: no room for it: the largest of the same form that fits here, and where the one asked for would', async () => {
  // a street of houses: 38 m free between the rows, open ground behind the barns
  const rows = [-23, 23].flatMap((z) => Array.from({ length: 21 }, (_, i) => solid(`h-${z}-${i}`, `house ${z} ${i}`, -100 + i * 10, z, 5, 4)));
  const walls = [-60, 60].flatMap((z) => Array.from({ length: 21 }, (_, i) => solid(`k-${z}-${i}`, `barn ${z} ${i}`, -100 + i * 10, z, 5, 28)));
  const a = await free([...rows, ...walls], ['74x50', '--near', '0,0']);
  assert.equal(a.at, null);
  assert.deepEqual(a.fits.size, [51.8, 35], JSON.stringify(a));
  assert.ok(a.fits.distance <= 60 && a.farther.distance > 60 && a.farther.distance <= 250, JSON.stringify(a));
  assert.ok(Math.abs(a.farther.at[0]) >= 105 + 37 || Math.abs(a.farther.at[1]) >= 88 + 25, `${a.farther.at} is outside the street`);
  assert.match(a.note, /74x50 does not fit within 60 m/);
  // the world says no to both: neither is named
  const none = await free([...rows, ...walls], ['74x50', '--near', '0,0'], () => 'edit.overlaps-thing');
  assert.deepEqual([none.at, none.fits, none.farther], [null, undefined, undefined]);
  assert.ok(none.asked.length <= 12, `${none.asked.length} asked`);
  // --most, with nothing to give, says the same
  const many = await free([...rows, ...walls], ['74x50', '--near', '0,0', '--most', '3']);
  assert.deepEqual([many.spots, many.fits.size], [[], [51.8, 35]]);
});
