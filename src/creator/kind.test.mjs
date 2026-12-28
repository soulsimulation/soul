// soulsimulation/soulsimulation#10091: a kind read before one stands, a thing put on a top, and a whole thing's colour.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { boxOf, kindCard, kindNamed, namesKind, onTop, painted, shownAtFirst, topOf } from './kind.mjs';

const box = (at, size, tint, more = {}) => ({ kind: 'box', at, size, tint, ...more });
const desk = { kind: 'r2:desk', owner: 'thing', card: { text: 'card', synonyms: ['bureau'] }, text: { card: 'A desk to write at.', bureau: 'writing desk' },
  geometry: { bounds_mm: [1300, 960, 625] }, state: { pages: { n: 28, type: 'int', min: 0, max: 50, default: 0 }, side: { n: 29, type: 'enum', values: ['front', 'back'], default: 'front' } }, forms: { write: {} },
  looks: { shape: { palette: { top: '#5e3d27', legs: '#3b3d40' }, shapes: [box([0, 725, 0], [1300, 40, 625], 'top'), box([-600, 352, 0], [60, 705, 500], 'legs'), box([600, 352, 0], [60, 705, 500], 'legs'), box([-450, 852, -200], [300, 215, 200], 'top')] } } };
const lamp = { kind: 'r2:desk_lamp', geometry: { bounds_mm: [250, 450, 250] } };
const shelf = { kind: 'eden:high_shelf', geometry: { bounds_mm: [1000, 2500, 400] }, looks: { shape: { palette: { wood: '#805030' }, shapes: [box([0, 2480, 0], [1000, 40, 400], 'wood')] } } };
const lectern = { kind: 'eden:lectern', geometry: { bounds_mm: [600, 1200, 500] }, points: { top: { role: 'contact', at_mm: [0, 1120, 0] } }, looks: { shape: { palette: {}, shapes: [box([0, 50, 0], [600, 100, 500], 'wood'), box([0, 1120, 0], [500, 30, 400], 'wood', { pitch: 25_000 })] } } };
const entries = Object.fromEntries([desk, lamp, shelf, lectern].map((e) => [e.kind, e]));

test('a kind is asked about by its name, a thing by its id', () => {
  for (const k of ['r2:desk', 'desk', 'mine:long_bench']) assert.equal(namesKind(k), true, k);
  for (const id of ['139', 'cd5ce79e0e0cf90b312c5ba60b941f58-139', 'aabbccdd-1']) assert.equal(namesKind(id), false, id);
  assert.equal(kindNamed([desk, lamp], 'Desk')?.kind, 'r2:desk');
  assert.equal(kindNamed([desk, { ...desk, kind: 'mine:desk' }], 'desk'), null, 'two of one short name');
  assert.equal(kindNamed([desk], 'chair'), null);
});

test('a kind says its size, parts, places, top and what its state takes', () => {
  const c = kindCard(desk);
  assert.deepEqual(c.size_m, { width: 1.3, height: 0.96, depth: 0.625 });
  assert.deepEqual(c.parts, { top: '#5e3d27', legs: '#3b3d40' });
  assert.equal(c.top_m, 0.745);
  assert.deepEqual(c.state.side, { takes: 'one of front, back', at_first: 'front' });
  assert.deepEqual([c.also, c.souls_can], [['writing desk'], ['write']]);
  assert.match(c.place, /god place r2:desk --in/);
  // #11627: a kind without a shape says no more than its entry does
  assert.deepEqual([c.drawn, ...[{}, { owner: 'place' }, { roles: {} }].map((more) => kindCard({ kind: 'r2:x', owner: 'thing', geometry: {}, ...more }).drawn)], [undefined, 'most likely not: its entry has no shape', 'as ground laid over an area; at a point nothing is seen of it', 'nothing: Souls do it together']);
});

test('a thing is put on the level top, clear of what rises from it and of what stands there', () => {
  const first = onTop('r2:desk', 'r2:desk_lamp', { entries });
  assert.equal(first.at[1], 745);
  const [x, , z] = first.at;
  assert.ok(x - 125 >= -300 || z - 125 >= -100, `clear of the drawers on it: ${first.at}`);
  const second = onTop('r2:desk', 'r2:desk_lamp', { entries, held: [{ kind: 'r2:desk_lamp@1220ab', at: first.at }] });
  assert.ok(Math.abs(second.at[0] - x) >= 250 || Math.abs(second.at[2] - z) >= 250, `beside the first: ${second.at}`);
});

test('no top, one that slopes, one out of reach or a full one is refused with why', () => {
  const no = (kind, code, more = {}) => assert.throws(() => onTop(kind, 'r2:desk_lamp', { entries, ...more }), (e) => e.code === code && /nothing was sent/.test(e.message));
  no('r2:desk_lamp', 'on.no-top');
  no('eden:lectern', 'on.no-top');
  no('eden:high_shelf', 'on.out-of-reach');
  no('r2:desk', 'on.no-room', { held: [{ kind: 'r2:desk', at: [0, 745, 0] }] });
  assert.equal(onTop('eden:unknown', 'r2:desk_lamp', { entries }), null, 'a kind this home does not know keeps the old way');
});

test('shapes are measured as they are drawn: turned, and shown at first', () => {
  const turned = boxOf(box([0, 0, 0], [1000, 100, 200], 'a', { yaw: 90_000 }));
  assert.deepEqual(turned.hi.map(Math.round), [100, 50, 500]);
  assert.deepEqual([boxOf({ kind: 'ring', at: [0, 950, 0], r: 400, r2: 30 }).hi, boxOf({ kind: 'torus', at: [0, 950, 0], r: 400, r2: 30 }).hi], [[430, 980, 430], [430, 1380, 30]], 'a ring lies flat, a torus stands');
  assert.deepEqual(boxOf({ kind: 'extrude', at: [0, 100, 0], polygon: [[0, 0], [10, 0], [10, 10]], h: 50 }).hi, [10, 150, 10]);
  const e = { state: { lit: { default: false }, n: { default: 2 }, side: { default: 'front' } } };
  for (const [when, is] of [['@lit', false], ['!@lit', true], ['@n>=2', true], ['@n<2', false], ['@side=front|back', true], ['@side!=front', false], ['@n>=1&@lit', false]]) assert.equal(shownAtFirst(e, { when }), is, when);
  assert.equal(topOf({ looks: { shape: { shapes: [{ kind: 'sphere', at: [0, 0, 0], r: 500 }] } } }), null);
});

test('a whole colour is the largest part\'s, and the others keep their light and dark', () => {
  const c = painted(desk, '#2F6FB5');
  assert.equal(c.top, '#2f6fb5');
  assert.notEqual(c.legs, c.top);
  assert.match(c.legs, /^#[0-9a-f]{6}$/);
  assert.equal(painted({ looks: { shape: { palette: { a: '#111111' }, shapes: [box([0, 0, 0], [1, 1, 1], 'a'), { kind: 'box', at: [0, 0, 0], color: '#ff0000' }] } } }, '#2f6fb5'), null, 'a colour with no part\'s name');
});
