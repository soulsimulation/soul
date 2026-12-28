// soulsimulation/soulsimulation#10091: a shape's wrong field is refused with those it has, and a kind no page would draw
// before it is defined.
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, idleRows, kitEntry, part } from './kit.mjs';
import { opsOf } from './souls-god.mjs';

const box = (more = {}) => ({ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 1], ...more });
const said = (f) => { try { f(); } catch (e) { return `${e.code} ${e.message}`; } return ''; };

test('a field a shape does not have is refused with what was meant and what it has', () => {
  assert.match(said(() => part(box({ rotation: 1 }), 0)), /^kit\.invalid shapes\[0\]\.rotation is not a shape field: a turn is yaw .* A box has at, size \[w,h,d\]/);
  assert.match(said(() => part({ kind: 'extrude', at: [0, 0, 0], points: [] }, 3)), /shapes\[3\]\.points .*polygon.*An? extrude has at, polygon/);
});

test('radius, height and colour are read as r, h and color', () => {
  assert.deepEqual(part({ kind: 'cyl', at: [0, 0, 0], radius: 0.2, height: 1, colour: '#aabbcc' }, 0), { kind: 'cyl', at: [0, 0, 0], r: 200, h: 1000, color: '#aabbcc' });
});

test('a kind with more shapes than a page draws is refused, in a kit and in a record', () => {
  const many = Array.from({ length: SHAPES_MOST + 1 }, () => box());
  assert.match(said(() => kitEntry({ name: 'oak', shapes: many })), /^kit\.invalid 97 shapes: a page draws a kind of at most 96, and nothing at all/);
  assert.match(said(() => drawable({ looks: { shape: { shapes: many } } })), /^kind\.not-drawn looks\.shape\.shapes: 97 shapes/);
  assert.match(said(() => drawable({ looks: { shape: { shapes: [{ kind: 'box', at: [0, 0, 0], tilt: 5 }] } } })), /^kind\.not-drawn .*tilt is not a shape field/);
  assert.equal(said(() => drawable({ looks: { shape: { shapes: many.slice(1) } } })), '');
  assert.equal(said(() => drawable({ geometry: { parts: { door: { pivot_mm: [0, 0, 0] } } } })), '', 'a door\'s turning part is no list of shapes');
});

test('a kit with no box is as large as its parts are drawn', () => {
  assert.deepEqual(kitEntry({ name: 'post', shapes: [{ kind: 'cyl', at: [0, 1, 0], r: 0.1, h: 2 }] }).entry.geometry.bounds_mm, [200, 2000, 200]);
  assert.deepEqual(kitEntry({ name: 'bar', shapes: [{ kind: 'cyl', at: [0, 1, 0], r: 0.1, h: 2, roll: Math.PI / 2 }] }).entry.geometry.bounds_mm, [2000, 1100, 200]);
});

test('soulsimulation/soulsimulation#10091: a shape no page draws is refused before it is sent, with what the field may be', () => {
  const kit = (s) => said(() => part({ kind: 'cyl', at: [0, 0, 0], r: 0.2, h: 1, ...s }, 0)), record = (s) => said(() => drawable({ looks: { shape: { shapes: [{ kind: 'cyl', at: [0, 0, 0], r: 200, h: 1000, ...s }] } } }));
  for (const check of [kit, record]) {
    assert.equal(check({ segments: 32, material: 'metal', color: '#Aa0011', tint: 'iron', r2: 0 }), '');
    assert.match(check({ segments: 40 }), /shapes\[0\]\.segments is a whole number, 3 to 32, not 40$/);
    assert.match(check({ material: 'iron' }), /material is one of wood, .* \(a colour of the palette is named by tint\), not "iron"$/);
    assert.match(check({ color: 'red' }), /color is '#rrggbb', not "red"$/);
    assert.match(check({ r: 0 }), /r is more than 0, not 0$/);
  }
  assert.match(record({ scale: 1500 }), /scale is \[x, y, z\], not 1500$/);
  assert.match(record({ kind: 'extrude', polygon: [[0, 0], [1, 1]] }), /polygon is 3 to 64 corners/);
  assert.match(record({ kind: 'extrude', polygon: [[0, 0], [9, 0], [0, 9]], holes: [] }), /a page draws no holes/);
  assert.match(record({ kind: 'sweep', path: [[0, 0, 0], [0, 9, 0]], profile: [[0, 0], [1, 0], [0, 1]] }), /a page draws a sweep round/);
  assert.match(record({ kind: 'loft' }), /"loft" is not one of/);
  assert.deepEqual(part({ kind: 'sweep', path: [[0, 0, 0], [0, 1, 0]], r: 0.1 }, 0).at, [0, 0, 0], 'a path says where it is');
  assert.match(record({ at: null }), /at is \[x, y, z\]/);
  // what a page passes over or stops at, each in the place where it does
  assert.match(record({ at: undefined, from: [0, 0, 0], to: [0, 9, 0] }), /from and to: a page draws none in a look\. Give at/);
  assert.equal(said(() => drawable({ geometry: { parts: [{ kind: 'cyl', from: [0, 0, 0], to: [0, 9, 0], r: 5 }] } })), '');
  assert.equal(said(() => part({ kind: 'cyl', from: [0, 0, 0], to: [0, 1, 0], r: 0.1 }, 0)), '');
  for (const check of [kit, record]) for (const ends of [{ from: [0, 0, 0] }, { to: [0, 9, 0] }]) assert.match(check(ends), /at with from or to|from and to/);
  for (const bad of [null, [1]]) assert.match(record({ yaw: bad }), /yaw is a number/);
  assert.match(record({ glow: null }), /glow is from none to full/);
  assert.match(record({ kind: 'arch', arc: 90000 }), /an arch is always whole/);
  for (const check of [kit, record]) {
    for (const when of ['@lit', '!@lit', '@n>=2&@side=front']) assert.equal(check({ when }), '', when);
    for (const when of ['variant=tall', '', '@lit&', `@side=${'x'.repeat(80)}`]) assert.match(check({ when }), /when is what its state says/, when);
  }
});

test('soulsimulation/soulsimulation#10091: a kind defined in a batch is checked as one defined alone is', () => {
  const batch = (entry) => said(() => opsOf('batch', [JSON.stringify([{ op: 'define', name: 1, entry }])])), record = (material) => ({ kind: 'mine:post', looks: { shape: { shapes: [{ kind: 'cyl', at: [0, 0, 0], r: 100, h: 900, material }] } } });
  for (const as of [JSON.stringify, (r) => r]) { assert.match(batch(as(record('iron'))), /^kind\.not-drawn .*material is one of/); assert.equal(batch(as(record('metal'))), ''); }
  assert.equal(batch('not a record'), '', 'the world says what is wrong with it');
});

test('soulsimulation/soulsimulation#10091: `help shapes` has every shape and every field of it', () => {
  const page = readFileSync(new URL('../../skills/creator/shapes.md', import.meta.url), 'utf8'), row = (k) => page.split('\n').find((l) => l.startsWith('|') && l.split('|')[1].includes(`\`${k}\``));
  assert.ok(Buffer.byteLength(page) < 2500);
  for (const k of ['box', 'wedge', 'rbox', 'cyl', 'cone', 'capsule', 'sphere', 'ring', 'torus', 'arch', 'lathe', 'extrude', 'sweep']) {
    const has = said(() => drawable({ looks: { shape: { shapes: [{ kind: k, at: [0, 0, 0], nosuch: 1 }] } } })).match(/ has at, (.*?); yaw/)[1];
    for (const field of has.replace(/\[[^\]]*\](, \.\.\.\])?|\([^)]*\)/g, '').split(',').map((f) => f.trim().split(' ')[0]).filter((f) => /^[a-z]+\d?$/.test(f))) assert.ok(row(k)?.includes(`\`${field}\``), `${k}: ${field}`);
  }
});

const shapesFile = JSON.parse(readFileSync(new URL('../../packages/form-rules/shapes.json', import.meta.url), 'utf8'));
test('soulsimulation/soulsimulation#11032: `help shapes` says the materials and limits of the page\'s own lists', () => {
  const page = readFileSync(new URL('../../skills/creator/shapes.md', import.meta.url), 'utf8').replace(/\s+/g, ' '), { fields, kinds, shapes_most } = shapesFile;
  assert.equal(/`material`: (.*?); never/.exec(page)[1], fields.material.enum.join(', '));
  assert.ok(page.includes(`\`segments\` ${fields.segments.minimum} to ${fields.segments.maximum}; ${fields.path.minItems} to ${fields.path.maxItems} points; at most ${shapes_most} shapes`));
  for (const k of Object.keys(kinds)) assert.ok(page.includes(`\`${k}\``), k);
});

test('soulsimulation/soulsimulation#11032: what a page takes and does not draw is refused, with what to do instead', () => {
  const record = (s) => said(() => drawable({ looks: { shape: { shapes: [{ kind: 'cyl', at: [0, 0, 0], r: 200, h: 1000, ...s }] } } }));
  assert.match(record({ arc: 90000 }), /^kind\.not-drawn .*arc: a cyl is always whole; a part of a round is a torus with arc$/);
  assert.match(record({ pattern: 'stripes' }), /pattern: a page draws no pattern on it: use the material/);
  assert.match(record({ faces: [{ text: 'open' }] }), /faces: a page draws none on a single shape: words are a text field/);
  assert.equal(record({ kind: 'torus', r2: 20, h: undefined, arc: 90000 }).includes('arc'), false);
});

test('a kit is as wide as its numbers say and as high as it is drawn, and the drawn edge never makes a slab one that blocks the way', () => {
  const slab = (more) => kitEntry({ name: 'slab', shapes: [{ kind: 'extrude', at: [0, 0, 0], polygon: [[-1, -1], [1, -1], [1, 1], [-1, 1]], ...more }] }).entry.geometry.bounds_mm;
  assert.deepEqual(slab({ h: 0.6 }), [2000, 630, 2000], 'what is put on it stands at 630');
  // a world has bodies walk round what is 220 mm high or more
  assert.deepEqual([slab({}), slab({ h: 0.2 }), slab({ h: 0.219 }), slab({ h: 0.22 }), slab({ h: 0.1 })].map((b) => b[1]), [219, 219, 219, 250, 130]);
  assert.deepEqual(slab({ h: 0.2, round: 0 }), [2000, 200, 2000]);
});

test('a looks row that names no part of the thing is told to its maker, and only that', () => {
  const row = (part, more = {}) => ({ part, field: 'lit', do: 'glow', at: { true: 900, false: 0 }, ...more }), shape = (role) => ({ kind: 'box', at: [0, 0, 0], size: [10, 10, 10], ...(role ? { role } : {}) });
  const looks = (table, shapes, more = {}) => ({ looks: { table, ...(shapes ? { shape: { shapes } } : {}), ...more } });
  assert.equal(idleRows(looks([row('lamp')], [shape('lamp'), shape()])), null);
  const said = idleRows(looks([row('lamp'), row('Lid'), row('Lid', { do: 'show' })], [shape('lamp'), { ...shape(), tint: 'Lid' }]));
  assert.match(said, /^looks\.table names Lid, and no shape in looks\.shape\.shapes has that role: its rows change nothing one sees\. Write "role": "Lid" on the shape/);
  assert.match(idleRows(looks([{ field: 'way', do: 'pick', at: { a: 'one', b: 'two' } }], [shape('one')])), /names two,/);
  // a kit's parts and an uploaded model have no roles a page moves
  for (const e of [{ ...looks([row('lamp')]), geometry: { parts: [shape('lamp')] } }, looks([row('lamp')], null, { model: 'upload:1220aa' })]) assert.match(idleRows(e), /A page moves only shapes written there, no kit's parts/);
  // nothing to say: a sound, a ride's ring, the library's own look, no table at all, or no table that reads
  for (const e of [looks([{ field: 'lit', do: 'sound', sound: 'hum', reach_mm: 4000, at: { true: 500 } }], [shape()]), { ...looks([row('ring')], [shape()]), ride: {} }, looks([row('lid')], null, { model: 'look:kettle' }), { looks: {} }, {}, null, looks('x', []), looks([null, {}], [])]) assert.equal(idleRows(e), null, JSON.stringify(e));
  assert.ok(!idleRows(looks([row('a\u001b[31m\nb')], [shape()])).includes('\u001b'), 'a name is printed clean');
});

const LIBRARY = new URL('../../kit/share/content/kinds/', import.meta.url);
test('every kind of the library passes the check a creator\'s kind is held to', { skip: !existsSync(LIBRARY) && 'no world kit here (npm run kit)' }, () => {
  const files = readdirSync(LIBRARY, { recursive: true }).filter((f) => f.endsWith('.json')), entries = files.map((f) => JSON.parse(readFileSync(new URL(f, LIBRARY), 'utf8')));
  assert.deepEqual(entries.map((e, i) => [files[i], said(() => drawable(e))]).filter(([, why]) => why), []);
  assert.ok(entries.filter((e) => e.looks?.shape).length > 100, 'and there are shapes to check');
  assert.deepEqual(entries.map((e, i) => [files[i], idleRows(e)]).filter(([, why]) => why), [], 'and every row of its looks table has its part');
});
