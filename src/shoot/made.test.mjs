// `god look` with no name (soulsimulation/soulsimulation#11473): where the camera stands for what was just made, and the page kept
// open between looks. The page here is a stand-in with the few things `viewsOf` reads.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { lookKept, looker, serve, warm } from './keeper.mjs';
import { notYet, viewsOf } from './made.mjs';
import { lookSoon } from '../creator/space.mjs';
import { landSpot } from '../daemon/ops-creator.mjs';

class V { constructor(x, y, z) { Object.assign(this, { x, y, z }); } applyMatrix4(m) { this.x += m.elements[12]; this.y += m.elements[13]; this.z += m.elements[14]; return this; } }
const moved = (x, y, z) => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], clone: () => moved(x, y, z), invert: () => moved(-x, -y, -z) });
/** A page with these boxes: `{ id: [x, z, width, height] }`; `late`: the ids still falling into place; `undrawn`: on the page's list only. */
function pageWith(things, { late = [], undrawn = [] } = {}) {
  const nodes = new Map(), built = new Map();
  for (const [id, [x, z, w, h]] of Object.entries(things)) {
    nodes.set(id, { id, parent: 'g.1', kind: 'eden:thing@1', origin: `e_${id.replace('.', '')}aaa`, pos: [x * 1e6, 0, z * 1e6] });
    if (undrawn.includes(id)) continue;
    const mesh = { isMesh: true, name: '', matrixWorld: moved(x, 0, z), geometry: { attributes: { position: {} }, boundingBox: { min: { x: -w / 2, y: 0, z: -w / 2 }, max: { x: w / 2, y: h, z: w / 2 } } } };
    built.set(nodes.get(id).origin, { t0: late.includes(id) ? performance.now() : -1e6, dur: 0.6, obj: { matrixWorld: moved(x, 0, z), traverse: (f) => f(mesh) } });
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
  pageWith({ 's.1': [0, 0, 1, 1], 's.2': [3, 0, 1, 1] }, { late: ['s.2'] });
  assert.deepEqual(viewsOf([['s-1', 's-2', 's-3']]).waits, ['s.2', 's.3'], 'falling into place, and not on the page yet');
  assert.deepEqual(notYet([{ id: 's-1', pos: [0, 0, 0] }, { id: 's-2', pos: [4e6, 0, 0] }, { id: 's-3', pos: [0, 0, 0] }, { id: 's-1', gone: true }, { id: 's-7', gone: true }]), ['s-2', 's-3', 's-1']);
  pageWith({ 's.1': [0, 0, 1, 1] }, { undrawn: ['s.1'] });
  assert.deepEqual(viewsOf([['s-1']]).unseen, ['s.1'], 'a thing nothing is drawn for is seen by where it is');
});

/** Upright walls between these corners, 6 m high, with a flat roof from corner to corner or none, as one thing the page draws. */
function walls(corners, roof) {
  const p = corners.slice(1).flatMap(([x1, z1], i) => { const [x0, z0] = corners[i]; return [[x0, 0, z0], [x1, 0, z1], [x1, 6, z1], [x0, 0, z0], [x1, 6, z1], [x0, 6, z0]]; });
  if (roof) { const [[a, b], [c, d]] = roof; p.push([a, 6, b], [c, 6, b], [c, 6, d], [a, 6, b], [c, 6, d], [a, 6, d]); }
  const position = { count: p.length, getX: (i) => p[i][0], getY: (i) => p[i][1], getZ: (i) => p[i][2] }, xs = corners.map(([x]) => x), zs = corners.map(([, z]) => z);
  const mesh = { isMesh: true, name: '', matrixWorld: moved(0, 0, 0), geometry: { attributes: { position }, boundingBox: { min: { x: Math.min(...xs), y: 0, z: Math.min(...zs) }, max: { x: Math.max(...xs), y: 6, z: Math.max(...zs) } } } };
  globalThis.__soulsEntity.layer.drawn.set('e_walls', { t0: -1e6, dur: 0.6, obj: { matrixWorld: moved(0, 0, 0), traverse: (f) => f(mesh) } });
}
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

/** A stand-in browser: how often a page was opened and closed. */
function browser() {
  const seen = { opened: [], closed: 0 };
  const open = async ({ address }) => {
    seen.opened.push(address);
    return { page: { evaluate: async () => null, isClosed: () => false, setViewportSize: async () => {}, screenshot: async () => {} }, drawn: { capture: false, ready: 'shot-ready', why: 'a stand-in' }, close: async () => { seen.closed += 1; } };
  };
  return { seen, open, pw: () => ({}) };
}
const asked = { name: 'a', size: [64, 64], eyes: false, face: false };

test('soulsimulation/soulsimulation#11473: the page is opened once for many looks, anew for another world, and closed at the end', async () => {
  const { seen, open, pw } = browser(), eyes = looker('/nowhere', { open, pw }), look = async (address) => (await eyes.look({ o: asked, address, out: '/nowhere/x.jpg' })).page;
  assert.deepEqual([await look('http://a.test/w/a/'), await look('http://a.test/w/a/'), await look('http://a.test/w/b/')], ['opened', 'kept open', 'opened']);
  assert.deepEqual([seen.opened, seen.closed], [['http://a.test/w/a/', 'http://a.test/w/b/'], 1]);
  await eyes.end();
  assert.equal(seen.closed, 2);
});

test('soulsimulation/soulsimulation#11473: the process that keeps the page answers over its socket, ends when nobody looks, and leaves nothing', { skip: process.platform === 'win32' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-keeper-')), profile = join(dir, 'shoot-browser'), { seen, open, pw } = browser();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let over;
  const ended = new Promise((ok) => { over = ok; }), start = () => void serve(profile, { idle: 150, over, open, pw });
  const look = () => lookKept(profile, { o: asked, address: 'http://a.test/w/a/', out: join(dir, 'x.jpg'), roots: [] }, { start });
  assert.equal((await look()).page, 'opened');
  assert.equal((await look()).page, 'kept open');
  await assert.rejects(serve(profile, { idle: 150, over: () => {} }), /already/);
  await ended;
  assert.deepEqual([seen.opened.length, seen.closed, existsSync(`${profile}.sock`)], [1, 1, false]);
  const no = Date.now();
  assert.equal(await lookKept(profile, { o: asked, address: '', out: '' }, { start: () => { throw new Error('forbidden'); } }), null, 'where it may not be started the caller draws by itself');
  assert.ok(Date.now() - no < 1_000);
});

test('soulsimulation/soulsimulation#11473: shaped ground is looked at where its own words say it lies', () => {
  assert.deepEqual(landSpot({ verb: 'land', land: 'hill', at: '-37,-42', radius: '20' }), [-37, -42, 50]);
  assert.deepEqual(landSpot({ verb: 'land', land: 'river', path: '[[0,0],[40,10]]', width: '4' }), [20, 5, 50]);
  assert.deepEqual(landSpot({ verb: 'land', land: 'lake', rect: '10,20,30,8' }), [10, 20, 60]);
  assert.equal(landSpot({ verb: 'land', land: 'seed' }), null);
});

test('soulsimulation/soulsimulation#11473: an edit has the page opened for the look that follows, where pictures were looked at before', { skip: process.platform === 'win32' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'souls-soon-')), profile = join(home, 'cache', 'shoot-browser'), { seen, open, pw } = browser(), started = [];
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { a: { url: 'http://a.test/w/a/' }, b: { url: 'http://a.test/w/b/' } } }));
  const env = { SOULS_PAGE: 'http://a.test/w/a/' }, soon = (more) => lookSoon({ home, world: 'a', env: { ...env, ...more }, start: (...x) => started.push(x) });
  await soon();
  assert.deepEqual(started, [], 'never looked here: no browser is opened unasked');
  mkdirSync(profile, { recursive: true });
  await soon({ SOULS_LOOK_KEPT: '0' });
  assert.deepEqual(started, [], 'switched off');
  await soon();
  assert.deepEqual(started.map(([at, more]) => [at, more.slice(0, 2)]), [[profile, ['--open', 'http://a.test/w/a/']]]);
  const { end } = await serve(profile, { idle: 5_000, over: () => {}, open, pw });
  await warm(profile, { address: 'http://a.test/w/a/' }, { start: () => { throw new Error('one is there'); } });
  await soon();
  assert.equal((await lookKept(profile, { o: asked, address: 'http://a.test/w/a/', out: join(home, 'x.jpg'), roots: [] }, { start: () => { throw new Error('one is there'); } })).page, 'kept open', 'the first look finds it open');
  await warm(profile, { address: 'http://a.test/w/a/?from=agent' });
  assert.deepEqual([started.length, seen.opened.length], [1, 1], 'an open page is never thrown away ahead of a look');
  await end();
});
