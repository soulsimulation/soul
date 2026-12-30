// soulsimulation/soulsimulation#10091: a shape's wrong field is refused with those it has, and a kind no page would draw
// before it is defined.
import { strict as assert } from 'node:assert';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { SHAPES_MOST, drawable, drawnOut, idleRows, kitEntry, part } from './kit.mjs';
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
  assert.match(said(() => kitEntry({ name: 'oak', shapes: many })), /^kit\.invalid 513 shapes: a page draws a kind of at most 512 \(96 up to release 0\.202\), and nothing at all/);
  assert.match(said(() => drawable({ looks: { shape: { shapes: many } } })), /^kind\.not-drawn looks\.shape\.shapes: 513 shapes/);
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
  assert.match(record({ kind: 'extrude', polygon: [[0, 0], [9, 0], [0, 9]], holes: [] }), /holes/);
  assert.match(record({ kind: 'tent' }), /"tent" is not one of/);
  assert.deepEqual(part({ kind: 'sweep', path: [[0, 0, 0], [0, 1, 0]], r: 0.1 }, 0).at, [0, 0, 0], 'a path says where it is');
  assert.match(record({ at: null }), /at is \[x, y, z\]/);
  // what a page passes over or stops at, each in the place where it does
  assert.match(record({ at: undefined, from: [0, 0, 0], to: [0, 9, 0] }), /from and to: a page draws none in a look\. Give at/);
  assert.equal(said(() => drawable({ geometry: { parts: [{ kind: 'cyl', from: [0, 0, 0], to: [0, 9, 0], r: 5 }] } })), '');
  assert.equal(said(() => part({ kind: 'cyl', from: [0, 0, 0], to: [0, 1, 0], r: 0.1 }, 0)), '');
  for (const check of [kit, record]) for (const ends of [{ from: [0, 0, 0] }, { to: [0, 9, 0] }]) assert.match(check(ends), /at with from or to|from and to/);
  for (const bad of [null, [1]]) assert.match(record({ yaw: bad }), /yaw is a number/);
  assert.match(record({ glow: null }), /glow is from none to full/);
  assert.match(record({ kind: 'capsule', arc: 90000 }), /a capsule is always whole/);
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
  for (const k of ['box', 'wedge', 'rbox', 'cyl', 'cone', 'capsule', 'sphere', 'ring', 'torus', 'arch', 'lathe', 'extrude', 'loft', 'sweep']) {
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

test('soulsimulation/soulsimulation#11577: a part of a round and a pattern are drawn; words need a flat side', () => {
  const record = (s) => said(() => drawable({ looks: { shape: { shapes: [{ kind: 'cyl', at: [0, 0, 0], r: 200, h: 1000, ...s }] } } }));
  for (const s of [{ arc: 90000 }, { pattern: 'stripes' }, { kind: 'torus', r2: 20, arc: 90000 }]) assert.equal(record(s), '');
  assert.match(record({ pattern: 'dots' }), /pattern is one of/);
  assert.match(record({ faces: [{ text: 'open' }] }), /faces: only a box, an rbox and an extrude have sides for words/);
  // fields of another shape, or of another sort: a page passes over them, or draws one plain box, and says nothing
  const one = (s) => said(() => drawable({ geometry: { parts: [{ at: [0, 0, 0], ...s }] } })), sq = (a) => [[-a, -a], [a, -a], [a, a], [-a, a]], loft = { kind: 'loft', h: 900, polygon: sq(100), top: sq(50) }, sign = { kind: 'box', size: [900, 900, 90] };
  assert.equal(one(loft), '');
  assert.match(one({ ...loft, kind: 'extrude' }), /top: only a loft/);
  for (const s of [{ ...sign, holes: [sq(20)] }, { ...loft, holes: [sq(20)] }]) assert.match(one(s), /holes: only an extrude/);
  for (const [kind, more] of [['a loft', {}], ['an extrude', { kind: 'extrude', top: undefined }], ['a lathe', { kind: 'lathe', polygon: undefined, top: undefined, profile: [[90, 0], [0, 90]] }]]) assert.ok(one({ ...loft, ...more, at: undefined, from: [0, 0, 0], to: [0, 900, 0] }).includes(`from and to: ${kind} goes up from its foot`), kind);
  const look = (v, s) => said(() => drawable({ looks: { shape: { v, shapes: [{ at: [0, 0, 0], ...s }] } } }));
  assert.match(look(1, loft), /looks\.shape\.v: 1 is the older way to draw, which does not draw a loft: leave v out/);
  assert.deepEqual([look(1, sign), look(2, loft), look(undefined, loft)], ['', '', '']);
  // a page reads the same word on geometry (soulsimulation/soulsimulation#11577)
  const built = (v, s, more) => said(() => drawable({ geometry: { v, parts: [{ at: [0, 0, 0], ...s }] }, ...more }));
  assert.match(built(1, loft), /geometry\.v: 1 is the older way to draw, which does not draw a loft: leave v out/);
  assert.deepEqual([built(1, sign), built(undefined, loft), built(1, sign, { looks: { shape: { shapes: [{ at: [0, 0, 0], ...loft }] } } })], ['', '', '']);
  assert.match(one({ ...loft, tint: '' }), /tint is the name/);
  assert.match(one({ ...sign, collide: 'yes' }), /collide is true or false/);
  for (const faces of [{}, null]) assert.match(one({ ...sign, faces }), /faces is a list/);
  assert.match(one({ ...sign, faces: [{ text: 'open', w: '300' }] }), /faces\[0\]\.w is its width/);
});

test('a kit is as wide as its numbers say and as high as it is drawn, and the drawn edge never makes a slab one that blocks the way', () => {
  const slab = (more) => kitEntry({ name: 'slab', shapes: [{ kind: 'extrude', at: [0, 0, 0], polygon: [[-1, -1], [1, -1], [1, 1], [-1, 1]], ...more }] }).entry.geometry.bounds_mm;
  assert.deepEqual(slab({ h: 0.6 }), [2000, 630, 2000], 'what is put on it stands at 630');
  // a world has bodies walk round what is 220 mm high or more
  assert.deepEqual([slab({}), slab({ h: 0.2 }), slab({ h: 0.219 }), slab({ h: 0.22 }), slab({ h: 0.1 })].map((b) => b[1]), [219, 219, 219, 250, 130]);
  assert.deepEqual(slab({ h: 0.2, round: 0 }), [2000, 200, 2000]);
});

test('a looks row that names no part of the thing is told to its maker, and only that', () => {
  const row = (part, more = {}) => ({ part, field: 'lit', do: 'glow', at: { true: 900, false: 0 }, ...more }), shape = (role) => ({ kind: 'box', at: [0, 0, 0], size: [10, 10, 10], ...(role ? { role, glow: 1000 } : {}) });
  const looks = (table, shapes, more = {}) => ({ looks: { table, ...(shapes ? { shape: { shapes } } : {}), ...more } });
  assert.equal(idleRows(looks([row('lamp')], [shape('lamp'), shape()])), null);
  const said = idleRows(looks([row('lamp'), row('Lid'), row('Lid', { do: 'show' })], [shape('lamp'), { ...shape(), tint: 'Lid' }]));
  assert.match(said, /^looks\.table names Lid, and no shape in looks\.shape\.shapes has that role: its rows change nothing one sees\. Write "role": "Lid" on the shape/);
  assert.match(idleRows(looks([{ field: 'way', do: 'pick', at: { a: 'one', b: 'two' } }], [shape('one')])), /names two,/);
  // a kit's parts and an uploaded model have no roles a page moves
  for (const e of [{ ...looks([row('lamp')]), geometry: { parts: [shape('lamp')] } }, looks([row('lamp')], null, { model: 'upload:1220aa' })]) assert.match(idleRows(e), /A page moves only shapes written there, no kit's parts/);
  // nothing to say: a sound, a ride's ring, the library's own look, no table at all, or no table that reads
  for (const e of [looks([{ field: 'lit', do: 'sound', sound: 'hum', reach_mm: 4000, at: { true: 500 } }], [shape()]), { ...looks([row('ring')], [shape()]), ride: {} }, looks([row('lid')], null, { model: 'look:kettle' }), { looks: {} }, {}, null, looks('x', []), looks([null, {}], [])]) assert.equal(idleRows(e), null, JSON.stringify(e));
  // soulsimulation/soulsimulation#11831: a stone whose runes were to glow and stayed dark: a page scales a shape's own glow.
  const glows = row('light', { do: 'glow', at: { true: 1000, false: 0 } });
  const dark = { ...shape(), role: 'light' };
  assert.match(idleRows(looks([glows], [dark])), /light glow, and no shape of that role has a "glow" of its own.*"glow": 1000/);
  for (const e of [looks([glows], [dark, shape('light')]), looks([glows], [dark], { model: 'look:kettle' }), looks([{ ...glows, part: 'flame' }], [{ ...dark, role: 'flame' }])]) assert.equal(idleRows(e), null, JSON.stringify(e));
  assert.ok(!idleRows(looks([row('a\u001b[31m\nb')], [shape()])).includes('\u001b'), 'a name is printed clean');
});

const LIBRARY = new URL('../../kit/share/content/kinds/', import.meta.url);
test('every kind of the library passes the check a creator\'s kind is held to', { skip: !existsSync(LIBRARY) && 'no world kit here (npm run kit)' }, () => {
  const files = readdirSync(LIBRARY, { recursive: true }).filter((f) => f.endsWith('.json')), entries = files.map((f) => JSON.parse(readFileSync(new URL(f, LIBRARY), 'utf8')));
  assert.deepEqual(entries.map((e, i) => [files[i], said(() => drawable(e))]).filter(([, why]) => why), []);
  assert.ok(entries.filter((e) => e.looks?.shape).length > 100, 'and there are shapes to check');
  assert.deepEqual(entries.map((e, i) => [files[i], idleRows(e)]).filter(([, why]) => why), [], 'and every row of its looks table has its part');
});

test('#11583: a kit says how large it came out, and what of it its maker may not have meant', () => {
  const box = (at, size, more = {}) => ({ kind: 'box', at, size, ...more }), told = (kit) => { const { size_m, notes } = kitEntry({ name: 'post', ...kit }); return [size_m, notes]; };
  assert.deepEqual(told({ shapes: [box([0, 1, 0], [1, 2, 1])] }), [[1, 2, 1], []]);
  assert.deepEqual(told({ shapes: [box([0, 0, 0], [1, 2, 1])] }), [[1, 1, 1], ['one shape is partly under its own ground (y 0), down to 1 m']]);
  assert.deepEqual(told({ shapes: [box([0, 1, 0], [1, 2, 1]), box([0, -1, 0], [1, 1, 1])] })[1], ['one shape is wholly under its own ground (y 0), where nobody sees it']);
  assert.deepEqual(told({ box: [1, 1, 1], shapes: [box([0, 1, 0], [2, 2, 1], { glow: 4 })] }), [[1, 1, 1], ['its shapes reach 1 m past the box it was given, which is what the world keeps clear and finds it by', 'a glow above 1 is kept as 1, the most there is']]);
});

test('soulsimulation/soulsimulation#12101: a colour given as a list is read where it can mean only one, else refused with the shape and the right form', () => {
  const box = (more) => ({ kind: 'box', at: [0, 500, 0], size: [900, 900, 900], ...more }), rec = (shapes, palette) => ({ format: 'souls-entry/1', kind: 'mine:thing', owner: 'thing', geometry: { bounds_mm: [1000, 1000, 1000], parts: shapes, ...(palette ? { palette } : {}) } });
  const look = (shapes, palette) => ({ ...rec(undefined), geometry: { bounds_mm: [1000, 1000, 1000] }, looks: { shape: { shapes, ...(palette ? { palette } : {}) } } });
  const plain = rec([box({ color: '#f6ead0' })]);
  assert.deepEqual(drawnOut(plain), { record: plain, said: null }, 'what is right goes as it is');
  for (const c of [['#f6ead0'], [246, 234, 208], 'rgb(246, 234, 208)']) {
    const { record, said } = drawnOut(rec([box({ color: '#ffffff' }), box({ color: c })]));
    assert.equal(record.geometry.parts[1].color, '#f6ead0', JSON.stringify(c)); assert.ok(said.includes(`${JSON.stringify(c)} as #f6ead0`), said);
  }
  assert.equal(drawnOut(look([box({ color: [0.5, 0.25, 1] })])).record.looks.shape.shapes[0].color, '#8040ff');
  assert.equal(drawnOut(rec([box({ tint: 'wood' })], { wood: [122, 79, 46] })).record.geometry.palette.wood, '#7a4f2e');
  const { entry, said } = kitEntry({ name: 'table', shapes: [{ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 1], color: ['#f6ead0'], faces: [{ side: 'front', text: 'BAR', ink: [20, 30, 40] }] }], palette: { wood: ['#7a4f2e'] } });
  assert.deepEqual([entry.geometry.parts[0].color, entry.geometry.parts[0].faces[0].ink, entry.geometry.palette.wood], ['#f6ead0', '#141e28', '#7a4f2e']); assert.match(said, /^colours read: /);
  // no one colour: two in a list, white or nearly black, too much
  for (const c of [['#f6ead0', '#ffffff'], [1, 1, 1], [300, 0, 0], [], {}, null, ['x']]) {
    assert.throws(() => drawnOut(rec([box({}), box({ color: c })])), (e) => e.code === 'kind.not-drawn' && e.message.startsWith("geometry.parts[1].color is '#rrggbb', not "), JSON.stringify(c));
    assert.throws(() => drawnOut(look([box({ tint: 'wood' })], { wood: c })), (e) => e.code === 'kind.not-drawn' && /^looks\.shape\.palette\.wood is '#rrggbb', not /.test(e.message), JSON.stringify(c));
    assert.throws(() => kitEntry({ name: 'table', shapes: [{ kind: 'box', at: [0, 0.5, 0], size: [1, 1, 1], color: c }] }), (e) => e.code === 'kit.invalid' && /shapes\[0\]\.color is '#rrggbb'/.test(e.message), JSON.stringify(c));
  }
  // a list where a side's name belongs
  assert.throws(() => drawnOut(rec([box({ faces: [{ side: ['front'], text: 'BAR' }] })])), /side is one of front/);
});
