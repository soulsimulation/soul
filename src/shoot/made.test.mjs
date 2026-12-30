// `god look` with no name (soulsimulation/soulsimulation#11473): where the camera stands for what was just made, and the page kept
// open between looks. The page here is a stand-in with the few things `viewsOf` reads.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { notYet, takeMade, viewsOf } from './made.mjs';
import { sizeFor, withWorld } from './shoot.mjs';
import { landSpot } from '../daemon/ops-creator.mjs';

class V { constructor(x, y, z) { Object.assign(this, { x, y, z }); } applyMatrix4(m) { this.x += m.elements[12]; this.y += m.elements[13]; this.z += m.elements[14]; return this; } }
const moved = (x, y, z) => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], clone: () => moved(x, y, z), invert: () => moved(-x, -y, -z) });
/** As the page has it (`Drawn` in the engine's WorldEntityLayer.ts), each ordinary thing drawn says `world: false`, and only the ground `true`.
 *  A page with these boxes: `{ id: [x, z, width, height] }`; `late`: the ids still falling into place; `undrawn`: on the page's list only. */
function pageWith(things, { late = [], undrawn = [] } = {}) {
  const nodes = new Map(), built = new Map();
  for (const [id, [x, z, w, h]] of Object.entries(things)) {
    nodes.set(id, { id, parent: 'g.1', kind: 'eden:thing@1', origin: `e_${id.replace('.', '')}aaa`, pos: [x * 1e6, 0, z * 1e6] });
    if (undrawn.includes(id)) continue;
    const mesh = { isMesh: true, name: '', matrixWorld: moved(x, 0, z), geometry: { attributes: { position: {} }, boundingBox: { min: { x: -w / 2, y: 0, z: -w / 2 }, max: { x: w / 2, y: h, z: w / 2 } } } };
    built.set(nodes.get(id).origin, { world: false, t0: late.includes(id) ? performance.now() : -1e6, dur: 0.6, obj: { matrixWorld: moved(x, 0, z), traverse: (f) => f(mesh) } });
  }
  globalThis.v2 = { world: { nodes, frame: (id) => { const p = nodes.get(id).pos; return moved(p[0] / 1e6, 0, p[2] / 1e6); } } };
  globalThis.__soulsEntity = { camera: { fov: 45, position: new V(0, 0, 0) }, layer: { drawn: built, model: { entities: new Map() }, groundAt: () => 2 } };
}
/** Whether every corner of the box is in the picture of a camera at `eye` looking at `target`. */
function inside({ eye, target }, [x, z, w, h], wide) {
  const f = target.map((v, i) => v - eye[i]), n = Math.hypot(...f), d = f.map((v) => v / n), r = [-d[2], 0, d[0]], k = Math.hypot(...r), right = r.map((v) => v / k);
  const up = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]], t = Math.tan(Math.PI / 8);
  return [...Array(8).keys()].every((c) => {
    const p = [x + (c & 1 ? w : -w) / 2, c & 2 ? h : 0, z + (c & 4 ? w : -w) / 2].map((v, i) => v - eye[i]), dot = (a) => a.reduce((s, v, i) => s + v * p[i], 0), deep = dot(d);
    return deep > 0 && Math.abs(dot(up)) <= deep * t && Math.abs(dot(right)) <= deep * t * wide;
  });
}

test('soulsimulation/soulsimulation#11473: what was made is in the picture whole: a tower, and a row of things, from any side', () => {
  const tower = [10, 0, 6, 40], row = { 's.1': [0, 0, 1, 1], 's.2': [12, 0, 1, 1], 's.3': [24, 0, 3, 4] };
  for (const wide of [16 / 9, 1, 0.6]) for (const from of [null, 0, 90, 135, 270]) {
    pageWith({ 's.9': tower });
    assert.ok(inside(viewsOf([['s-9'], wide, null, from]).whole, tower, wide), `the tower, ${wide}, from ${from}`);
    pageWith(row);
    const v = viewsOf([['s-1', 's-2', 's-3'], wide, null, from]);
    for (const [id, box] of Object.entries(row)) assert.ok(inside(v.whole, box, wide), `${id}, ${wide}, from ${from}`);
    assert.equal(v.near.of, 's.3', 'near: the one with the most to see');
    assert.ok(inside(v.near, row['s.3'], wide) && v.near.metres < v.whole.metres);
  }
  const [x, , z] = viewsOf([['s-1'], 1, null, 270]).whole.eye;
  assert.ok(z < -1 && Math.abs(x) < 0.01, 'from the north');
});

test('soulsimulation/soulsimulation#11473: a spot of the land is seen as wide as asked, on its ground; what is still coming is waited for', () => {
  pageWith({ 's.1': [500, 0, 1, 1] });
  const v = viewsOf([[], 16 / 9, [-120, 0, 60]]);
  assert.deepEqual([Math.round(v.whole.target[0]), Math.round(v.whole.target[2])], [-120, 0]);
  assert.ok(inside({ eye: v.whole.eye.map((n, i) => (i === 1 ? n - 2 : n)), target: v.whole.target.map((n, i) => (i === 1 ? n - 2 : n)) }, [-120, 0, 60, 4], 16 / 9), 'all 60 m of it');
  const mast = [2, 0, 3, 24]; pageWith({ 's.1': mast, 's.2': [300, 0, 9, 90] });
  const up = viewsOf([[], 16 / 9, [0, 0, 24]]).whole; assert.ok(inside(up, mast, 16 / 9), 'a mast on that land is seen up to its top');
  pageWith({ 's.2': [300, 0, 9, 90] }); assert.ok(viewsOf([[], 16 / 9, [0, 0, 24]]).whole.metres < up.metres, 'one far off changes nothing');
  pageWith({ 's.1': [0, 0, 1, 1], 's.2': [3, 0, 1, 1] }, { late: ['s.2'] });
  assert.deepEqual(viewsOf([['s-1', 's-2', 's-3']]).waits, ['s.2', 's.3'], 'falling into place, and not on the page yet');
  assert.deepEqual(notYet([{ id: 's-1', pos: [0, 0, 0] }, { id: 's-2', pos: [4e6, 0, 0] }, { id: 's-3', pos: [0, 0, 0] }, { id: 's-1', gone: true }, { id: 's-7', gone: true }]), ['s-2', 's-3', 's-1']);
  pageWith({ 's.1': [0, 0, 1, 1] }, { undrawn: ['s.1'] });
  assert.deepEqual(viewsOf([['s-1']]).unseen, ['s.1'], 'a thing nothing is drawn for is seen by where it is');
  // the page loads two files at a time, some seconds after it opens: until its turn nothing else says that a thing's model comes
  const { drawn, model } = globalThis.__soulsEntity.layer, hook = { name: 'asset frame hook', isMesh: true };
  const stands = (userData, children, make) => { drawn.set('e_s1aaa', { world: false, t0: -1e6, dur: 0.6, obj: { matrixWorld: moved(0, 0, 0), userData, children, traverse: (f) => children.forEach(f) } });
    model.entities.set('e_s1aaa', { def: 'd' }); model.resolvedDef = () => ({ make: { kind: 'mesh', asset: 'a', ...make } }); const v = viewsOf([['s-1'], 1, null, null, false]); return [v.waits ?? [], v.unseen ?? []]; };
  for (const of of [[{ fills: Promise.resolve() }, [hook]], [{}, [{ name: 'lod1' }, hook], { lod1: 'b' }], [{}, [hook], { lod1: 'b' }]]) assert.deepEqual(stands(...of), [['s.1'], []], 'its model waits for its turn');
  drawn.get('e_s1aaa').obj.visible = false; assert.deepEqual(viewsOf([['s-1'], 1, null, null, false]).waits ?? [], [], 'hidden, in a shut cupboard: the page asks for no model of it');
  assert.deepEqual(stands({ lodAsset: 'b' }, [{ name: 'lod1' }, hook], { lod1: 'b' })[0], [], 'one of the two stands there');
});

/** Upright walls between these corners, 6 m high, with a flat roof from corner to corner or none, as one thing the page draws. */
function walls(corners, roof) {
  const p = corners.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = corners[i]; return [[x0, 0, z0], [x1, 0, z1], [x1, 6, z1], [x0, 0, z0], [x1, 6, z1], [x0, 6, z0]]; });
  if (roof) { const [[a, b], [c, d]] = roof; p.push([a, 6, b], [c, 6, b], [c, 6, d], [a, 6, b], [c, 6, d], [a, 6, d]); }
  const position = { count: p.length, getX: (i) => p[i][0], getY: (i) => p[i][1], getZ: (i) => p[i][2] }, xs = corners.map(([x]) => x), zs = corners.map(([, z]) => z);
  const mesh = { isMesh: true, name: '', matrixWorld: moved(0, 0, 0), geometry: { attributes: { position }, boundingBox: { min: { x: Math.min(...xs), y: 0, z: Math.min(...zs) }, max: { x: Math.max(...xs), y: 6, z: Math.max(...zs) } } } };
  globalThis.__soulsEntity.layer.drawn.set('e_walls', { world: false, t0: -1e6, dur: 0.6, obj: { matrixWorld: moved(0, 0, 0), traverse: (f) => f(mesh) } });
}
test('soulsimulation/soulsimulation#11473: a picture waits for the frames of its own camera once, and again only where something came meanwhile', async (t) => {
  t.after(() => { delete globalThis.requestAnimationFrame; });
  const look = async (comes) => {
    pageWith({ 's.1': [0, 0, 1, 1] });
    let frames = 0; const shots = [], e = globalThis.__soulsEntity;
    globalThis.requestAnimationFrame = (f) => { frames += 1; setImmediate(f); };
    e.camera.updateMatrixWorld = () => {};
    // each time the camera is put somewhere, its fuller model may be still to come
    e.shotCamera = (eye, at) => { if (comes) { const d = e.layer.drawn.values().next().value; d.t0 = performance.now(); d.dur = 0.15; } return { eye, at }; };
    const page = { evaluate: async (f, a) => f(a), screenshot: async ({ path }) => { shots.push(frames); } };
    const a = await takeMade({ around: null, made: { rows: [{ id: 's-1' }], at: 0, sure: true }, size: [64, 36] }, { page, drawn: { capture: true, browser: 'x' }, out: '/nowhere/x.png' });
    assert.deepEqual([a.ok, a.sides.length, shots.length], [true, 3, 5]);
    return shots.map((n, i) => n - (shots[i - 1] ?? n - 2)).slice(1);
  };
  assert.deepEqual(await look(false), [2, 2, 2, 2], 'frames between one picture and the next');
  assert.deepEqual(await look(true), [4, 4, 4, 4]);
});

test('soulsimulation/soulsimulation#11473: near is a thing of the last edit', () => {
  pageWith({ 's.1': [0, 0, 1, 3], 's.2': [4, 0, 1, 1], 's.3': [8, 0, 1, 1] });
  assert.equal(viewsOf([['s-1', 's-2', 's-3']]).near.of, 's.1', 'the largest, where nobody says which is the last');
  assert.equal(viewsOf([['s-1', 's-2', 's-3'], 16 / 9, null, null, true, ['s-3']]).near.of, 's.3');
});

test('soulsimulation/soulsimulation#11473: the camera stands where nothing is in between, and inside when walls are all round', () => {
  pageWith({ 's.1': [0, 0, 1, 1] });
  const free = viewsOf([['s-1']]).whole.eye;
  walls([[free[0] / 2 + 2, free[2] / 2 - 2], [free[0] / 2 - 2, free[2] / 2 + 2]]);
  const other = viewsOf([['s-1']]).whole;
  assert.notDeepEqual(other.eye, free, 'another side');
  assert.equal(other.behind, undefined);
  pageWith({ 's.1': [0, 0, 1, 1] });
  walls([[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9], [-0.9, -0.9]], [[-0.9, -0.9], [0.9, 0.9]]);
  const room = viewsOf([['s-1']]).whole;
  assert.equal(room.inside, true);
  assert.ok(Math.abs(room.eye[0]) < 0.9 && Math.abs(room.eye[2]) < 0.9, 'the eye is in the room');
});
test('soulsimulation/soulsimulation#11473: in a room with a door the camera looks in through the door, says from where, and gives no other sides', () => {
  pageWith({ 's.1': [0, 0, 1, 1] });
  const ring = Array.from({ length: 18 }, (_, i) => ((340 + i * 20) * Math.PI) / 180).map((a) => [1.5 * Math.cos(a), 1.5 * Math.sin(a)]); // open from 320 to 340 degrees
  walls(ring, [[-1.5, -1.5], [1.5, 1.5]]);
  const { whole, sides, near } = viewsOf([['s-1']]);
  for (const v of [whole, near, ...sides]) assert.ok([...v.eye, v.metres].every(Number.isFinite), JSON.stringify(v));
  assert.deepEqual([whole.from, whole.inside, sides], ['northeast', undefined, []]);
  assert.ok(whole.eye[0] > 1.5 && whole.eye[2] < 0, 'east is +x and north is -z');
});
test('soulsimulation/soulsimulation#11473: a roof in the middle of a wide spot, or over a large thing, does not take the camera under it', () => {
  pageWith({ 's.1': [500, 0, 1, 1] });
  const free = viewsOf([[], 16 / 9, [0, 0, 60]]).whole;
  walls([[-3, -3], [3, -3], [3, 3], [-3, 3], [-3, -3]], [[-3, -3], [3, 3]]);
  const spot = viewsOf([[], 16 / 9, [0, 0, 60]]);
  assert.equal(spot.whole.all, undefined, 'its middle alone may be covered');
  assert.deepEqual([spot.whole.inside, spot.whole.from, spot.whole.metres, spot.near.inside], [undefined, free.from, free.metres, undefined], 'seen from outside, as wide as before');
  pageWith({ 's.1': [0, 0, 30, 1] });
  walls([[-2, -2], [2, -2], [2, 2], [-2, 2], [-2, -2]], [[-2, -2], [2, 2]]);
  const large = viewsOf([['s-1']]).whole;
  assert.deepEqual([large.inside, large.behind, large.all], [undefined, 1, true], 'its middle is covered from every side: said, and seen from outside');
});

test('soulsimulation/soulsimulation#11473: the three other sides are given with the best one, each by its name, and none when one is asked for', () => {
  pageWith({ 's.1': [0, 0, 1, 1] });
  const all = viewsOf([['s-1']]);
  assert.deepEqual([all.whole.from, all.sides.map((v) => v.from)], ['southeast', ['southwest', 'northwest', 'northeast']]);
  const [w, n] = [all.whole.eye, all.sides[1].eye];
  assert.ok(w[0] > 0 && w[2] > 0 && n[0] < 0 && n[2] < 0, 'east is +x and south is +z');
  const north = viewsOf([['s-1'], 16 / 9, null, 270]);
  assert.deepEqual([north.whole.from, north.sides], ['north', []]);
});

test('soulsimulation/soulsimulation#11473: shaped ground is looked at where its own words say it lies', () => {
  assert.deepEqual(landSpot({ verb: 'land', land: 'hill', at: '-37,-42', radius: '20' }), [-37, -42, 50]);
  assert.deepEqual(landSpot({ verb: 'land', land: 'river', path: '[[0,0],[40,10]]', width: '4' }), [20, 5, 50]);
  assert.deepEqual(landSpot({ verb: 'land', land: 'lake', rect: '10,20,30,8' }), [10, 20, 60]);
  assert.equal(landSpot({ verb: 'land', land: 'seed' }), null);
});

test('soulsimulation/soulsimulation#11473: without a graphics card a look is half as wide and high, unless a size is asked for', () => {
  assert.deepEqual([sizeFor([1280, 720], true), sizeFor([1280, 720], false), sizeFor([800, 600], true)], [[640, 360], [1280, 720], [800, 600]]);
});

/** A stand-in for the browser's library, whose page loads as `goto` says. */
function library(goto) {
  const seen = { closed: 0 }, page = { goto, url: () => 'http://a.test/w/a/', setViewportSize: async () => {}, evaluate: async () => 'Metal' };
  return { seen, pw: { chromium: { launchPersistentContext: async () => ({ pages: () => [page], newPage: async () => page, clearCookies: async () => {}, addInitScript: async () => {}, route: async () => {}, close: async () => { seen.closed += 1; } }) } } };
}
test('soulsimulation/soulsimulation#11473: the browser of a look is closed whatever happens to it', async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'souls-look-'));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  const world = (pw, more) => ({ address: 'http://a.test/w/a/', profile, size: [64, 64], pw, ...more });
  const gone = library(async () => { throw new Error('nobody there'); });
  await assert.rejects(withWorld(world(gone.pw), async () => {}), { code: 'page-not-reachable' });
  assert.equal(gone.seen.closed, 1);
  const hangs = library(() => new Promise(() => {})), t0 = Date.now();
  await assert.rejects(withWorld(world(hangs.pw, { most: 100 }), async () => {}), (e) => e.code === 'page-not-drawing' && /did not answer/.test(e.message));
  assert.ok(Date.now() - t0 < 2_000);
  assert.equal(hangs.seen.closed, 1);
});
