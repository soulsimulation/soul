// soulsimulation/soulsimulation#11535: the walk boxes of a thing from shapes, and what is said of them. The walk itself: walked.world.test.mjs.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { kitEntry } from './kit.mjs';
import { boxOf } from './kind.mjs';
import { opsOf, walkedDefines } from './souls-god.mjs';
import { cornersOf, withWalk } from './walked.mjs';

const box = (x, y, z, w, h, d, more = {}) => ({ kind: 'box', at: [x, y, z], size: [w, h, d], ...more });
const of = (shapes, more = {}) => { const { entry } = kitEntry({ name: 'it', shapes }, { ns: 'mine' }); return withWalk({ ...entry, ...more, geometry: { ...entry.geometry, ...more.geometry } }); };
/** Three walls of a room of 3 m and its front, but for a gap of `door` m. */
const room = (door, floor = []) => [...floor, box(0, 1.2, -1.45, 3, 2.4, 0.1), box(-1.45, 1.2, 0, 0.1, 2.4, 3), box(1.45, 1.2, 0, 0.1, 2.4, 3),
  ...(door ? [-1, 1].map((k) => box(k * (door / 2 + 1.5) / 2, 1.2, 1.45, 1.5 - door / 2, 2.4, 0.1)) : [box(0, 1.2, 1.45, 3, 2.4, 0.1)]), box(0, 2.45, 0, 3.2, 0.1, 3.2)];
/** Whether a body of `r` mm may stand at x, z. */
const free = ({ record }, x, z, r = 280) => !(record.geometry.solids_mm ?? [[0, 0, 1e6, 1e6, 0, 0, 1e6]]).some(([cx, cz, hx, hz, yaw, y0, y1]) => {
  const a = (yaw * Math.PI) / 180_000, p = x - cx, q = z - cz;
  return y1 > 220 && y0 < 1_800 && Math.hypot(Math.max(Math.abs(p * Math.cos(a) - q * Math.sin(a)) - hx, 0), Math.max(Math.abs(p * Math.sin(a) + q * Math.cos(a)) - hz, 0)) < r;
});

test('a room with a door is walked into through it, and nowhere else', () => {
  const r = of(room(1));
  assert.match(r.walk, /^one can walk in from its front, (0\.95|1) m wide; \d walk boxes$/);
  assert.equal(r.record.geometry.under, 'open', 'a seat in it does not fill it up');
  for (const z of [2_500, 1_450, 600, 0, -900]) assert.ok(free(r, 0, z), `the way in is free at ${z}`);
  for (const [x, z] of [[1_450, 0], [-1_450, 0], [0, -1_450], [1_000, 1_450]]) assert.ok(!free(r, x, z), `a wall at ${x}, ${z}`);
});

test('a narrow way in, none, and a floor too high are said', () => {
  assert.match(of(room(0.6)).walk, /^closed to most Souls: its way in, at its front, is only 0\.(55|6) m wide\. 0\.7 m lets most Souls through, 0\.95 m all of them/);
  assert.match(of(room(0)).walk, /^closed all round: nobody can go in\. A way in is an opening from the ground up/);
  assert.ok(!free(of(room(0)), 0, 0), 'shut inside too');
  assert.match(of(room(1, [box(0, 0.2, 0, 3, 0.4, 3)])).walk, /Its floor is 0\.4 m high, a wall to Souls: make it 0\.11 m or lower/);
  assert.match(of(room(1, [box(0, 0.09, 0, 3, 0.18, 3)])).walk, /its floor is 0\.18 m high and Souls stand on the ground in it/);
});

test('no box is lower than a step: on a slope one would shut the house', () => {
  const r = of(room(1, [box(0, 0.05, 0, 3, 0.1, 3), box(0, 0.1, 1.7, 1.2, 0.2, 0.3)]));
  assert.ok(r.record.geometry.solids_mm.every((b) => b[6] > 220));
  assert.ok(free(r, 0, 1_700));
});

test('an awning is walked under, a canopy is in nobody\'s way, a table stays one box', () => {
  const posts = [-1.4, 1.4].flatMap((x) => [-1, 1].map((z) => box(x, 1.1, z, 0.1, 2.2, 0.1)));
  const awning = of([...posts, box(0, 2.25, 0, 3, 0.1, 2.2)]);
  assert.ok(free(awning, 0, 0) && !free(awning, 1_400, 1_000));
  assert.match(awning.walk, /^Souls walk round its parts, between them and under what hangs above 1\.8 m; 4 walk boxes$/);
  assert.deepEqual(of([box(0, 2.4, 0, 3, 0.1, 2)]).record.geometry.solids_mm, [[0, 0, 1_500, 1_000, 0, 2_350, 2_450]]);
  const table = of([box(0, 0.72, 0, 1.6, 0.05, 0.8), ...[-0.7, 0.7].flatMap((x) => [-0.33, 0.33].map((z) => box(x, 0.35, z, 0.06, 0.7, 0.06)))]);
  assert.equal(table.record.geometry.solids_mm, undefined);
  assert.equal(table.walk, undefined);
});

test('what a record says itself, and a thing that goes about or is carried, is left as it is', () => {
  for (const more of [{ geometry: { solids_mm: [[0, 0, 9, 9, 0, 0, 9]] } }, { geometry: { floors: [] } }, { geometry: { stairs: [] } }, { geometry: { ladders: [] } }, { geometry: { doorway: {} } }, { roams: {} }, { building: {} }, { crew: {} }, { owner: 'place' },
    { points: { hold: { role: 'grip', at_mm: [0, 0, 0] } } }, { forms: { take: {} } }, { state: { carry_crew: {} } }]) {
    const { record, walk } = of(room(1), more);
    assert.equal(walk, undefined, JSON.stringify(more));
    assert.deepEqual(record.geometry.solids_mm, more.geometry?.solids_mm);
  }
  for (const odd of [null, 'x', {}, { geometry: {} }, { geometry: { bounds_mm: [1, 2] } }]) assert.deepEqual(withWalk(odd), { record: odd });
});

test('of a thing with more parts than walk boxes the door stays open', () => {
  const studs = Array.from({ length: 80 }, (_, i) => box(-2.7 + (i % 10) * 0.6, 1, 2.5 + Math.floor(i / 10) * 1.1, 0.06, 0.3 + (i % 9) * 0.2, 0.06));
  const r = of([...room(1), ...studs]);
  assert.ok(r.record.geometry.solids_mm.length <= 48);
  assert.ok(free(r, 0, 1_450) && free(r, 0, 0) && !free(r, 0, -1_450), 'the room and its door');
});

test('each shape\'s triangles fill the box the client reads for it, turned and scaled too', () => {
  const shapes = [{ kind: 'box', size: [400, 600, 800] }, { kind: 'wedge', size: [400, 600, 800] }, { kind: 'cyl', r: 300, h: 900 }, { kind: 'cone', r: 300, h: 900 }, { kind: 'capsule', r: 200, h: 600 }, { kind: 'sphere', r: 400 },
    { kind: 'ring', r: 500, r2: 80 }, { kind: 'torus', r: 500, r2: 80 }, { kind: 'arch', size: [1_600, 2_000, 300] }, { kind: 'lathe', profile: [[200, 0], [500, 400], [100, 900]] }, { kind: 'extrude', polygon: [[0, 0], [900, 0], [900, 300], [300, 300], [300, 900], [0, 900]], h: 250 },
    { kind: 'sweep', path: [[0, 0, 0], [0, 900, 0], [0, 900, 700]], r: 5 }];
  for (const shape of shapes) for (const more of [{}, { yaw: 90_000 }, { pitch: 90_000 }, { roll: 90_000 }, { scale: [1_000, 500, 2_000] }]) {
    const s = { ...shape, ...more, at: [100, 1_000, -200], segments: 24 }, c = cornersOf([s]), { lo, hi } = boxOf(s);
    assert.equal(c.length % 9, 0);
    for (const k of [0, 1, 2]) {
      const v = c.filter((_, i) => i % 3 === k);
      assert.ok(Math.abs(Math.min(...v) - lo[k]) < 25 && Math.abs(Math.max(...v) - hi[k]) < 25, `${shape.kind} ${JSON.stringify(more)} along ${k}: ${Math.min(...v)}..${Math.max(...v)}, its box ${lo[k]}..${hi[k]}`);
    }
  }
});

test('in a batch each kind defined gets its boxes and its line, and other operations are left', () => {
  const entry = (name, shapes) => kitEntry({ name, shapes }, { ns: 'mine' }).entry, place = { op: 'place', name: 2, kind: 'eden:cup', in: 'a-1' };
  const ops = opsOf('batch', [JSON.stringify([{ op: 'define', name: 1, entry: entry('open', room(1)) }, place, { op: 'define', name: 3, entry: entry('shut', room(0)) }])]);
  const { ops: out, walk } = walkedDefines(ops);
  assert.ok(JSON.parse(out[0].entry).geometry.solids_mm.length > 3);
  assert.deepEqual(out.slice(1), ops.slice(1));
  assert.deepEqual(Object.keys(walk), ['mine:open', 'mine:shut']);
});
