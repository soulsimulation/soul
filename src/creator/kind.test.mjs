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
  // soulsimulation/soulsimulation#11544: on one made larger or smaller, at its own height
  assert.deepEqual([onTop('r2:desk', 'r2:desk_lamp', { entries, size: 2 }).at[1], onTop('r2:desk', 'r2:desk_lamp', { entries, size: 0.8 }).at[1]], [1490, 596]);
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
  assert.deepEqual(boxOf({ kind: 'extrude', at: [0, 100, 0], polygon: [[0, 0], [10, 0], [10, 10]], h: 50, round: 0 }).hi, [10, 150, 10]);
  const e = { state: { lit: { default: false }, n: { default: 2 }, side: { default: 'front' } } };
  for (const [when, is] of [['@lit', false], ['!@lit', true], ['@n>=2', true], ['@n<2', false], ['@side=front|back', true], ['@side!=front', false], ['@n>=1&@lit', false]]) assert.equal(shownAtFirst(e, { when }), is, when);
  assert.equal(topOf({ looks: { shape: { shapes: [{ kind: 'sphere', at: [0, 0, 0], r: 500 }] } } }), null);
  // a loft's is its `top`, not its foot: a lean-to's lies to one side, a roof that ends in a ridge has none
  const sq = [[-1000, -1000], [1000, -1000], [1000, 1000], [-1000, 1000]], loft = (top) => topOf({ looks: { shape: { shapes: [{ kind: 'loft', at: [0, 0, 0], polygon: sq, top, h: 900 }] } } });
  assert.deepEqual(loft([[400, -1000], [1000, -1000], [1000, 1000], [400, 1000]])?.x, [400, 1000]);
  assert.equal(loft([[-1000, -5], [1000, -5], [1000, 5], [-1000, 5]]), null);
});

// The page's own table of drawn tops (soulsimulation/soulsimulation#11572, apps/web/src/gen-mesh/kit-tops.json): each shape's point at 100, and the height its top is drawn at.
const FLAT = [[-400, -400], [400, -400], [400, 400], [-400, 400]], LESS = FLAT.map((p) => p.map((v) => v * 0.75));
const TOPS = [
  [{ kind: 'box', size: [800, 60, 800] }, 130], [{ kind: 'rbox', size: [800, 60, 800] }, 130], [{ kind: 'cyl', r: 400, h: 60 }, 130], [{ kind: 'cyl', r: 400, r2: 300, h: 60 }, 130],
  [{ kind: 'cone', r: 400, h: 60 }, 130], [{ kind: 'capsule', r: 40, h: 60 }, 170], [{ kind: 'sphere', r: 50 }, 150], [{ kind: 'wedge', size: [800, 60, 800] }, 161], [{ kind: 'arch', size: [800, 60, 200] }, 130],
  [{ kind: 'ring', r: 400, r2: 30 }, 126], [{ kind: 'torus', r: 60, r2: 20 }, 176], [{ kind: 'lathe', profile: [[400, 0], [400, 60]] }, 160], [{ kind: 'extrude', polygon: FLAT, h: 60 }, 190],
  [{ kind: 'loft', polygon: FLAT, top: LESS, h: 60 }, 160], [{ kind: 'sweep', path: [[-300, 0, 0], [300, 0, 0]], r: 30 }, 130],
];

test('a shape is as high as the page draws it, the rounded edge of an extrude and a wedge counted in', () => {
  // a round one has flat sides on a page, and a wedge's slanted edge goes a little further
  for (const [s, top] of TOPS) assert.ok(Math.abs(boxOf({ ...s, at: [0, 100, 0] }).hi[1] - top) <= ({ ring: 5, torus: 5, wedge: 12 }[s.kind] ?? 0), `${s.kind}: ${boxOf({ ...s, at: [0, 100, 0] }).hi[1]}, drawn ${top}`);
  const stage = { kind: 'extrude', at: [0, 0, 0], polygon: FLAT, h: 60 }, box = (s, round) => { const { lo, hi } = boxOf(s, round); return [lo[0], lo[1], hi[1], hi[2]]; };
  assert.deepEqual(box(stage), [-430, -30, 90, 430], 'on every side, below too');
  assert.deepEqual(box({ ...stage, h: 5 }), [-430, -30, 35, 430], 'a thin one as much');
  assert.deepEqual([box({ ...stage, round: 0 }), box(stage, 5), box({ ...stage, round: 12 }, 0)], [[-400, 0, 60, 400], [-400, 0, 60, 400], [-412, -12, 72, 412]]);
  // what is put on it stands on what is drawn, and within its level face
  const kind = (shape) => ({ looks: { shape: { shapes: [stage], ...shape } } });
  assert.deepEqual([topOf(kind()).y, topOf(kind()).x], [90, [-400, 400]]);
  assert.equal(topOf(kind({ round: 0 })).y, 60);
});

test('a whole colour is the largest part\'s, and the others keep their light and dark', () => {
  const c = painted(desk, '#2F6FB5');
  assert.equal(c.top, '#2f6fb5');
  assert.notEqual(c.legs, c.top);
  assert.match(c.legs, /^#[0-9a-f]{6}$/);
  assert.equal(painted({ looks: { shape: { palette: { a: '#111111' }, shapes: [box([0, 0, 0], [1, 1, 1], 'a'), { kind: 'box', at: [0, 0, 0], color: '#ff0000' }] } } }, '#2f6fb5'), null, 'a colour with no part\'s name');
});

test('soulsimulation/soulsimulation#12174: a spot asked for beside the top is refused with the nearest on it, and a second table is a top too', () => {
  const table = (x) => [{ kind: 'cyl', at: [x, 720, 0], r: 500, h: 40 }, { kind: 'cyl', at: [x, 350, 0], r: 40, h: 700 }];
  const entries = { 'a:terrace': { kind: 'a:terrace', geometry: { bounds_mm: [4000, 2500, 2000] }, looks: { shape: { shapes: [...table(-1250), ...table(1250)] } } },
    'a:model': { kind: 'a:model', geometry: { bounds_mm: [1000, 1400, 600] }, points: { top: { role: 'contact', at_mm: [0, 700, 0] } }, looks: { model: 'upload:1' } }, 'a:cup': { kind: 'a:cup', geometry: { bounds_mm: [80, 100, 80] } } };
  const on = (other, spot, more = {}) => onTop(other, 'a:cup', { entries, id: 'a-1', spot, ...more });
  assert.deepEqual([on('a:terrace', [-1250, 100]).at, on('a:terrace', [1400, 0]).at], [[-1250, 740, 100], [1400, 740, 0]], 'either table, at the spot asked for');
  const beside = (...a) => { let e; assert.throws(() => on(...a), (x) => { e = x; return x.code === 'on.beside-top'; }); return e; };
  for (const [spot, side] of [[[500, 0], 1], [[-400, 0], -1], [[1700, 480], 1]]) {
    const { nearest: [x, z], message } = beside('a:terrace', spot);
    assert.equal(on('a:terrace', [x * 1000, z * 1000]).y, 740, `what it names is on the top: ${message}`);
    assert.equal(Math.sign(x), side, 'on the nearer table');
    assert.ok(message.includes(`${x},${z}`));
  }
  assert.deepEqual(on('a:terrace', [2500, 0], { size: 2 }).at, [2500, 1480, 0], 'one twice as large has its top there');
  // a model tells one point of its top: it reaches no farther than the thing
  assert.deepEqual(on('a:model', [400, 0]).at, [400, 700, 0]);
  beside('a:model', [600, 0]);
});
