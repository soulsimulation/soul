// `god look <thing> --eyes` (soulsimulation/soulsimulation#11473): the picture a person has who stands near a thing, or at a spot. The page is a
// stand-in with what `viewsOf` reads: the world's nodes with their floors and walls, what is drawn, and the ground's height.
import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLook } from '../creator/space.mjs';
import { takeMade, viewsOf } from './made.mjs';

class M { constructor(e = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) { this.elements = e; } clone() { return new M([...this.elements]); } invert() { const [x, y, z] = this.elements.slice(12); this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]; return this; } }
class V { constructor(x, y, z) { Object.assign(this, { x, y, z }); } applyMatrix4({ elements: e }) { const { x, y, z } = this; this.x = e[0] * x + e[4] * y + e[8] * z + e[12]; this.y = e[1] * x + e[5] * y + e[9] * z + e[13]; this.z = e[2] * x + e[6] * y + e[10] * z + e[14]; return this; } }
/** Boxes `[x0, y0, z0, x1, y1, z1]` (metres, in the world) as the triangles the page draws. */
function drawn(boxes, look = {}) {
  const at = boxes.flatMap(([x0, y0, z0, x1, y1, z1]) => {
    const p = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    return [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d].map(p));
  }), side = (k, f) => f(...at.map((p) => p[k])), low = (k) => side(k, Math.min), high = (k) => side(k, Math.max);
  const mesh = { isMesh: true, name: '', ...look, matrixWorld: new M(), geometry: { attributes: { position: { count: at.length, getX: (i) => at[i][0], getY: (i) => at[i][1], getZ: (i) => at[i][2] } }, boundingBox: { min: { x: low(0), y: low(1), z: low(2) }, max: { x: high(0), y: high(1), z: high(2) } } } };
  const mid = new M(); mid.elements[12] = (low(0) + high(0)) / 2; mid.elements[14] = (low(2) + high(2)) / 2;
  return { world: false, t0: -1e6, dur: 0.6, obj: { matrixWorld: mid, traverse: (f) => f(mesh) } };
}
const ring = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000));
/** A page with these things, `{ id: { boxes, kind, name, parent, ...the node's own fields } }`, and the ground at `ground(x, z)`. */
function pageOf(things, ground = () => 0) {
  const nodes = new Map([['g.1', { id: 'g.1', kind: 'eden:ground@1', parent: null }]]), built = new Map(), put = [];
  for (const [id, { boxes, look, at = [0, 0, 0], turn = 0, ...n }] of Object.entries(things)) {
    nodes.set(id, { id, kind: 'eden:thing@1', parent: 'g.1', origin: `e_${id.replace('.', '')}aaa`, ...n, at, turn });
    if (boxes) built.set(nodes.get(id).origin, drawn(boxes, look));
  }
  globalThis.v2 = { world: { nodes, frame: (id) => { const { at = [0, 0, 0], turn = 0 } = nodes.get(id) ?? {}, c = Math.cos(turn), s = Math.sin(turn); return new M([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, ...at, 1]); } },
    capture: { aim: (name) => { const n = [...nodes.values()].find((m) => m.name === name || m.id === name.replace('-', '.')); return n ? { spot: { id: n.id, name: n.name ?? n.id, role: n.soul ? 'soul' : 'thing' } } : null; } }, director: { t: 7 } };
  globalThis.__soulsEntity = { camera: { fov: 45, position: new V(0, 0, 0), matrixWorld: new M(), updateMatrixWorld: () => {} }, layer: { drawn: built, model: { entities: new Map() }, groundAt: ground }, shotCamera: (eye, at) => { put.push([eye, at]); return { eye, at }; } };
  return put;
}
const person = (id, { at = null, from = null, around = null, wide = 16 / 9 } = {}) => viewsOf([id ? [id] : [], wide, around, from, true, [], { at }]);
const bench = { boxes: [[-1, 0, -0.3, 1, 0.9, 0.3]], name: 'bench 1' };
const near = (a, b, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);
/** A house of two storeys, 8 by 6 m, its outer walls 0.2 m thick, with a bed upstairs and a bedroom round it. */
const house = {
  'h.1': { name: 'the cottage', kind: 'eden:house@1', boxes: [[-4, 0, -3, 4, 6, -2.8], [-4, 0, 2.8, 4, 6, 3], [-4, 0, -3, -3.8, 6, 3], [3.8, 0, -3, 4, 6, 3], [-4, 2.9, -3, 4, 3.1, 3], [-4, 6, -3, 4, 6.2, 3]], solids: [[0, -2900, 4000, 100, 0, 0, 6000]] },
  'f.1': { kind: 'eden:floor@1', parent: 'h.1', at: [0, 0.1, 0], surfaces: [[0, ring(-3.8, -2.8, 3.8, 2.8)]] }, 'f.2': { kind: 'eden:floor@1', parent: 'h.1', at: [0, 3.1, 0], surfaces: [[0, ring(-3.8, -2.8, 3.8, 2.8)]] },
  'r.1': { kind: 'eden:room@1', name: 'bedroom', parent: 'f.2', at: [0, 3.1, 0], outline: ring(-3.8, -2.8, 3.8, 2.8) },
  'b.1': { name: 'the bed', parent: 'r.1', boxes: [[2, 3.1, -1, 3.7, 3.7, 1]] },
};

test('outdoors a person stands a few metres off, 1.6 m over the ground there, on a slope too, and faces the thing', () => {
  for (const ground of [() => 2, (x) => 2 + 0.2 * x]) {
    pageOf({ 's.1': { ...bench, boxes: [[-1, 2, -0.3, 1, 2.9, 0.3]] } }, ground);
    const v = person('s-1');
    near(v.eye[1], ground(v.eye[0]) + 1.6); near(v.stands.y, ground(v.eye[0]));
    assert.ok(v.metres >= 2 && v.metres <= 6, `${v.metres} m`);
    assert.deepEqual([v.seen, v.behind, v.stands.of, v.stands.room], [1, [], undefined, undefined]);
    assert.deepEqual([v.target[0], v.target[2]], [0, 0]);
  }
});

test('--from a side stands on that side; a spot of the land is seen by a person too, as wide as asked', () => {
  pageOf({ 's.1': bench });
  assert.equal(person('s-1', { from: 180 }).from, 'west');
  assert.ok(person('s-1', { from: 270 }).eye[2] < -1, 'north is -z');
  const v = person(null, { around: [40, 10, 14], from: 180 });
  near(v.eye[1], 1.6); near(v.eye[0], 40 - 0.7 * 14, 0.1); near(v.eye[2], 10, 0.1);
});

test('upstairs a person stands on the floor there, in the room, not on the ground under the house nor outside', () => {
  pageOf(house);
  const v = person('b-1');
  near(v.eye[1], 4.7);
  assert.ok(Math.abs(v.eye[0]) < 3.6 && Math.abs(v.eye[2]) < 2.6, `in the house: ${v.eye}`);
  assert.deepEqual([v.stands.room.name, v.stands.of.name, v.stands.over, v.behind], ['bedroom', 'the cottage', 3.1, []]);
  const room = person('r-1');
  near(room.eye[1], 4.7);
  assert.equal(room.room, true, 'seen by its floor: what is seen of it is known');
  assert.ok(Math.abs(room.eye[0]) < 3.6 && Math.abs(room.eye[2]) < 2.6 && room.framed > 0.4, `the room, from in it: ${room.eye}`);
});

test('a spot in a house is seen from in the house; from outside the house is in between, whatever stands on the spot', () => {
  for (const more of [{}, { 't.1': { name: 'table 1', parent: 'f.1', boxes: [[-0.5, 0.1, -0.5, 0.5, 0.9, 0.5]] } }]) {
    pageOf({ ...house, ...more });
    const v = person(null, { around: [0, 0, 8] });
    near(v.eye[1], 1.7);
    assert.ok(Math.abs(v.eye[0]) < 3.6 && Math.abs(v.eye[2]) < 2.6, `in the house: ${v.eye}`);
    assert.deepEqual([v.stands.of.name, v.seen > 0.5, v.behind], ['the cottage', true, []]);
    for (const at of [[0, 8], [9, 0]]) { const out = person(null, { around: [0, 0, 8], at }); assert.deepEqual([out.seen, out.behind.map((b) => b.name)], [0, ['the cottage']]); }
    assert.ok(Math.abs(person(null, { around: [0, 0, 8], from: 0 }).eye[0]) < 3.6, 'on the east side, in it');
  }
  // a square of 200 by 200 m is no room: a few metres off, as anywhere
  pageOf({ 'q.1': { name: 'the square', outline: ring(-100, -100, 100, 100) }, 'f.1': { kind: 'eden:floor@1', parent: 'q.1', surfaces: [[0, ring(-100, -100, 100, 100)]] } });
  assert.ok(person(null, { around: [3, 4, 8] }).metres < 8);
  // a small room of 2.4 by 2.4 m with a bed in it, and a wall round it
  pageOf({ 'h.1': { name: 'the hut', boxes: [[-1.4, 0, -1.4, 1.4, 3, -1.2], [-1.4, 0, 1.2, 1.4, 3, 1.4], [-1.4, 0, -1.4, -1.2, 3, 1.4], [1.2, 0, -1.4, 1.4, 3, 1.4]] }, 'f.1': { kind: 'eden:floor@1', parent: 'h.1', surfaces: [[0, ring(-1.2, -1.2, 1.2, 1.2)]] }, 'b.1': { name: 'the bed', parent: 'f.1', boxes: [[-1.2, 0, -1.2, 1.2, 0.6, 0]] } });
  const bed = person('b-1');
  assert.ok(Math.abs(bed.eye[0]) < 1.2 && bed.eye[2] > 0 && bed.eye[2] < 1.2 && bed.stands.of.name === 'the hut', `${bed.eye}`);
});

test('nobody stands on a table or on what is only drawn, in a thing, or where the head meets a beam', () => {
  // a bench among tables: all round it but for the south
  pageOf({ 's.1': bench, 't.1': { name: 'table 1', boxes: [[-9, 0, -9, 9, 0.8, 1.2], [-9, 0, 1.2, -1.2, 0.8, 9], [1.2, 0, 1.2, 9, 0.8, 9]] } });
  const v = person('s-1');
  assert.ok(v.eye[2] > 1.4 && Math.abs(v.eye[0]) < 1, `${v.eye}`); near(v.eye[1], 1.6);
  // a beam at 1.7 m over the south
  pageOf({ 's.1': bench, 't.1': { name: 'beam', boxes: [[-9, 1.7, 1, 9, 1.9, 9]] } });
  assert.ok(person('s-1').eye[2] < 1);
  // a wall of the world's own that the page draws nothing for, turned
  pageOf({ 's.1': bench, 'w.1': { name: 'wall 1', at: [0, 0, 4], turn: Math.PI / 2, solids: [[0, 0, 2000, 5000, 0, 0, 3000]] } });
  assert.deepEqual([person('s-1', { at: [4.5, 4] }).blocked.id, person('s-1', { at: [0, 6.5] }).eye?.[2]], ['w-1', 6.5]);
});

test('--from x,z stands at that very spot, on the deck there; where nobody can stand it says why, and the nearest spot', () => {
  const deck = { 'd.1': { name: 'the pier', kind: 'eden:pier@1', boxes: [[3, 0.9, -2, 9, 1, 2]] }, 'e.1': { kind: 'eden:floor@1', parent: 'd.1', at: [0, 1, 0], surfaces: [[0, ring(3, -2, 9, 2)]] } };
  pageOf({ 's.1': bench, ...deck });
  const v = person('s-1', { at: [5, 0] });
  assert.deepEqual([v.eye, v.metres, v.stands.of.name, v.from], [[5, 2.6, 0], 5, 'the pier', 'east']);
  pageOf({ 's.1': bench, 'w.1': { name: 'the rock', boxes: [[4, 0, -1, 6, 3, 1]] } });
  const on = person('s-1', { at: [4.1, 0] });
  assert.deepEqual([on.eye, on.blocked.name], [undefined, 'the rock']);
  assert.ok(person('s-1', { at: on.nearest }).eye, `${on.nearest} is free`);
  pageOf({ 's.1': bench }, (x) => (x > 20 ? null : 0));
  assert.deepEqual(person('s-1', { at: [30, 0] }).blocked, { none: 'land' });
});

test('one sees through glass and does not walk through it; a form that is only a shadow is nothing', () => {
  const pane = { name: 'the pane', boxes: [[-6, 0, 2, 6, 3, 2.1]] };
  pageOf({ 's.1': bench, 'w.1': { ...pane, look: { material: { transparent: true } } } });
  assert.deepEqual([person('s-1', { at: [0, 5] }).seen, person('s-1', { at: [0, 5] }).behind, person('s-1', { at: [0, 2.05] }).blocked.name], [1, [], 'the pane']);
  for (const look of [{ userData: { shadowProxy: true } }, { material: { name: 'shadow-proxy' } }]) {
    pageOf({ 's.1': bench, 'w.1': { ...pane, look } });
    assert.deepEqual([person('s-1', { at: [0, 5] }).seen, !!person('s-1', { at: [0, 2.05] }).eye], [1, true]);
  }
});

test('walls laid along or over the land stand where the world has them, whatever the place of the thing itself', () => {
  for (const [more, land] of [[{ at: [20, 0, 0], line: ring(-3, 4, 3, 4) }, 0], [{ outline: ring(-3, 3, 3, 5) }, 5]]) {
    pageOf({ 's.1': { ...bench, boxes: [[-1, land, -0.3, 1, land + 0.9, 0.3]] }, 'w.1': { name: 'the hedge', solids: [[0, 4000, 3000, 300, 0, land * 1000 - 100, land * 1000 + 1200]], ...more } }, () => land);
    assert.equal(person('s-1', { at: [0, 4] }).blocked?.name, 'the hedge');
    assert.ok(person('s-1', { at: [20, 4] }).eye);
  }
});

test('many of one shape drawn as one thing are seen where they stand, not at the middle of the world', () => {
  const spots = [[60, 0, 40], [66, 0, 40], [60, 0, 48]], put = spots.map((p) => { const m = new M(); m.elements.splice(12, 3, ...p); return m; });
  pageOf({ 'o.1': { name: 'the orchard', outline: ring(58, 38, 68, 50), boxes: [[-1, 0, -1, 1, 3, 1]], look: { isInstancedMesh: true, count: spots.length, getMatrixAt: (i, m) => { m.elements = [...put[i].elements]; } } } });
  const v = person('o-1'), plain = viewsOf([['o-1']]);
  assert.deepEqual([v.size, v.target[0], v.target[2], v.bare], [[8, 3, 10], 63, 44, undefined]);
  assert.deepEqual([plain.size, plain.whole.target], [[8, 3, 10], [63, 1.5, 44]]);
});

test('a thing the page tells no shape of is looked for where its outline or its line lies, on the land there', () => {
  const land = (x) => (x > 50 ? 7 : 0), bent = [[60, 0], [90, 0], [90, 30], [89, 30], [89, 1], [60, 1]].map((p) => p.map((v) => v * 1000));
  for (const [more, x, z] of [[{ outline: ring(70, 20, 90, 40) }, 80, 30], [{ line: [[60000, 5000], [70000, 9000], [95000, 9000]] }, 70, 9], [{ outline: bent }, 60, 0], [{ at: [100, 7, 3] }, 100, 3], [{ at: [100, 7, 3], outline: ring(-4, -4, 4, 4) }, 100, 3]]) {
    pageOf({ 'p.1': { name: 'the pond', ...more } }, land);
    for (const v of [person('p-1'), viewsOf([['p-1']])]) { const { target } = v.whole ?? v; assert.deepEqual([target[0], target[2], v.bare], [x, z, true], JSON.stringify(more)); }
    near(viewsOf([['p-1']]).whole.target[1], 8);
  }
});

test('in a hut whose floor is a little over the land a person stands on the floor', () => {
  pageOf({ 'h.1': { name: 'the hut' }, 'f.1': { kind: 'eden:floor@1', parent: 'h.1', at: [0, 0.2, 0], surfaces: [[0, ring(-2, -2, 2, 2)]] }, 't.1': { name: 'tree 1', boxes: [[9, 0, -0.5, 10, 4, 0.5]] } });
  const v = person('t-1', { at: [0, 0] });
  near(v.eye[1], 1.8); assert.equal(v.stands.of.name, 'the hut');
});

test('what stands in between is named; without a spot of one\'s own a side with a clear view is taken', () => {
  pageOf({ 's.1': bench, 'w.1': { name: 'the old wall', boxes: [[-6, 0, 2, 6, 3, 2.2]] } });
  const v = person('s-1', { at: [0, 5] });
  assert.deepEqual([v.seen, v.behind], [0, [{ id: 'w-1', name: 'the old wall' }]]);
  const free = person('s-1');
  assert.deepEqual([free.seen, free.eye[2] < 2], [1, true]);
  // a hill between them
  pageOf({ 's.1': bench }, (x) => Math.max(0, 6 - Math.abs(x - 15)));
  assert.deepEqual(person('s-1', { at: [30, 0] }).behind, [{ name: 'the land' }]);
});

test('the answer says where the person stands, how far it is and what is in between, with one picture; a Soul keeps its own eyes', async () => {
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  const page = { evaluate: async (fn, args) => fn(args), screenshot: async () => {} }, drawn = { capture: true, browser: 'test' };
  const look = (more) => takeMade({ name: 'bench 1', eyes: true, size: [1280, 720], ...more }, { page, drawn, out: '/nowhere/a.png' });
  const put = pageOf({ 's.1': bench, 'w.1': { name: 'the old\nwall', boxes: [[-6, 0, 2, 6, 3, 2.2]] }, 'p.1': { name: 'Ada', soul: 's1' } });
  const free = await look();
  assert.deepEqual([free.ok, free.picture, free.spot.id, free.camera.mode, free.sees, free.in_between, free.stands.on], [true, '/nowhere/a.png', 's.1', 'person', 'all', undefined, 'the open ground']);
  assert.deepEqual(put.at(-1)[0].map((v) => Math.round(v * 10) / 10), free.camera.eye);
  // what the page tells no shape of (a pond, a hill, an area): neither its size nor whether all of it is seen is known
  pageOf({ 'q.1': { name: 'the pond', outline: ring(60, 40, 80, 60) }, 's.1': bench });
  for (const eyes of [true, false]) {
    const pond = await look({ name: 'the pond', eyes });
    assert.deepEqual([pond.ok, pond.sees, pond.size_m, pond.note], [true, undefined, undefined, 'the page does not tell the shape of "the pond": the picture shows the spot where it is, and may not show it']);
  }
  for (const [x0, sees, note] of [[30, 'nothing', /^"the pond" is not in the picture: "the old wall" stands in between; without --from[^;]*$/], [51, undefined, /^the page does not tell the shape of "the pond": [^;]*; part of that spot lies behind "the old wall"$/]]) {
    pageOf({ 'q.1': { name: 'the pond', outline: ring(40, 40, 60, 60) }, 'w.1': { name: 'the old wall', boxes: [[x0, 0, 64, 70, 9, 64.2]] } });
    const pond = await look({ name: 'the pond', stand: [50, 70] });
    assert.equal(pond.sees, sees); assert.match(pond.note, note);
  }
  const { 'b.1': _bed, ...empty } = house;
  pageOf(empty);
  const bedroom = await look({ name: 'bedroom' });
  assert.ok(['all', 'part'].includes(bedroom.sees) && !/shape/.test(bedroom.note ?? '') && bedroom.size_m === undefined, JSON.stringify(bedroom));
  // a room's size is its floor's, whatever stands in it, seen by a person or not
  for (const of of [empty, house]) for (const eyes of [true, false]) {
    pageOf(of);
    const seen = await look({ name: 'bedroom', eyes });
    assert.deepEqual([seen.ok, seen.room_m, seen.size_m, /shape/.test(seen.note ?? '')], [true, [7.6, 5.6], undefined, false], JSON.stringify(seen));
  }
  pageOf({ 's.1': bench, 'w.1': { name: 'the old\nwall', boxes: [[-6, 0, 2, 6, 3, 2.2]] }, 'p.1': { name: 'Ada', soul: 's1' } });
  const hidden = await look({ stand: [0, 5] });
  assert.deepEqual([hidden.stands.at, hidden.far_m, hidden.sees, hidden.in_between], ['0,5', 5, 'nothing', [{ id: 'w-1', name: 'the old wall' }]]);
  assert.match(hidden.note, /bench 1 is not in the picture: "the old wall" stands in between/);
  // a spot: what stands right on it is seen, not in the way; what hides its ground is said of the ground
  const spot = await look({ name: '0,0', around: [0, 0, 8] });
  assert.deepEqual([spot.at_m, spot.in_between, spot.sees], [[0, 0], undefined, 'all']);
  const wide = await look({ name: '40,10', around: [40, 10, 14], stand: [36, 10] });
  assert.deepEqual([wide.sees, wide.in_between, wide.note], ['part', undefined, 'not all of the ground there is in the picture']);
  assert.match((await look({ name: '0,0', around: [0, 0, 8], stand: [0, 5] })).note, /"the old wall"/);
  await assert.rejects(look({ stand: [0, 2.1] }), (e) => e.code === 'eyes-no-stand' && /"the old wall" is in the way\. The nearest spot where a person can: --from -?[\d.]+,-?[\d.]+$/.test(e.message) && e.nearest === '0,1.6');
  await assert.rejects(look({ name: 'Ada', stand: [0, 5] }), { code: 'usage' });
});

test('the words creators tried lead to it, by daylight; --from x,z alone is enough', () => {
  const of = (...args) => { const o = parseLook(args); return [o.eyes, o.around ?? null, o.from ?? null, o.stand ?? null, o.hour]; };
  assert.deepEqual(of('125,97.5,14', '--eyes', '--from', 'west'), [true, [125, 97.5, 14], 180, null, '12:00']);
  assert.deepEqual(of('128,96', '--eyes'), [true, [128, 96, 8], null, null, '12:00']);
  assert.deepEqual(of('bench 1', '--eyes', '--hour', '19:30'), [true, null, null, null, '19:30']);
  assert.deepEqual(of('bench 1', '--from', '-12,30.5'), [true, null, null, [-12, 30.5], '12:00']);
  assert.deepEqual(of('--eyes'), [true, null, null, null, '12:00'], 'what was just made');
  for (const bad of [['Ada', '--face', '--from', '1,2'], ['1,2', '--face'], ['x', '--from', '1,2,3']]) assert.throws(() => parseLook(bad), { code: 'usage' });
});
