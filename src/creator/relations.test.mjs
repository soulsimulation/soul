// Place by relation (soulsimulation/soulsimulation#6463): --near, --inside, --against, --along and --between choose a spot on the
// creator's copy and send it as one ordinary edit. A small fixture: describe's answer (each node's parent and `at`, mm
// in it) and the daemon's `space` answer (pose µm, solids, outlines and lines, mm in each node's own frame).
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { placeAdopted, requestOf, resolve, withAnnounce } from './souls-god.mjs';
import { reparentOps } from './state.mjs';
import { blocking, copySpace, inside, overlap, relationSpots, STAND_KEEP_M } from './space.mjs';

const Q = 2 ** 30;
// The open ground; a 1.17 by 0.77 m table at 5,5 (no slots, a top in its entry); a chair kind with a seat; two posts
// 3 m apart at 0,-10 and 3,-10; a 30 m footpath along z = 20 (2 m wide); a building turned a quarter round at 30,30
// with one floor and a 6 m square room; a named place on the ground 10 m square round -20,0; a crate boxed in
// by four walls that touch it; a store room filled wall to wall.
const room = [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]];
const SPACE = [
  { id: 'w-0', kind: 'eden:world@1', parent: null },
  { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', pos: [0, 0, 0] },
  { id: 't-2', name: 'table', kind: 'eden:table@1', parent: 'g-1', pos: [5e6, 0, 5e6], solids: [[0, 0, 585, 385, 0]] },
  { id: 'a-3', name: 'post a', kind: 'eden:post@1', parent: 'g-1', pos: [0, 0, -10e6], solids: [[0, 0, 100, 100, 0]] },
  { id: 'b-4', name: 'post b', kind: 'eden:post@1', parent: 'g-1', pos: [3e6, 0, -10e6], solids: [[0, 0, 100, 100, 0]] },
  { id: 'p-5', name: 'footpath', kind: 'eden:footpath@1', parent: 'g-1', pos: [0, 0, 0], line: [[-15000, 20000], [15000, 20000]], outline: [[-15000, 21000], [15000, 21000], [15000, 19000], [-15000, 19000]] },
  { id: 'h-6', name: 'house', kind: 'eden:building@1', parent: 'g-1', pos: [30e6, 0, 30e6], rot: [Math.round(Math.cos(Math.PI / 4) * Q), 0, Math.round(Math.sin(Math.PI / 4) * Q), 0] },
  { id: 'f-7', kind: 'eden:floor@1', parent: 'h-6', pos: [0, 0, 0] },
  { id: 'r-8', name: 'parlour', kind: 'eden:room@1', parent: 'f-7', pos: [0, 0, 0], outline: room },
  { id: 'n-9', name: 'Rose garden', kind: 'eden:place@1', parent: 'g-1', outline: [[-25000, -5000], [-15000, -5000], [-15000, 5000], [-25000, 5000]] },
  { id: 'c-10', name: 'crate', kind: 'eden:crate@1', parent: 'g-1', pos: [-40e6, 0, -40e6], solids: [[0, 0, 500, 500, 0]] },
  { id: 'c-11', name: 'wall w', kind: 'eden:wall@1', parent: 'g-1', pos: [-41e6, 0, -40e6], solids: [[0, 0, 500, 3000, 0]] },
  { id: 'c-12', name: 'wall e', kind: 'eden:wall@1', parent: 'g-1', pos: [-39e6, 0, -40e6], solids: [[0, 0, 500, 3000, 0]] },
  { id: 'c-15', name: 'wall n', kind: 'eden:wall@1', parent: 'g-1', pos: [-40e6, 0, -41e6], solids: [[0, 0, 3000, 500, 0]] },
  { id: 'c-16', name: 'wall s', kind: 'eden:wall@1', parent: 'g-1', pos: [-40e6, 0, -39e6], solids: [[0, 0, 3000, 500, 0]] },
  { id: 's-13', name: 'store', kind: 'eden:room@1', parent: 'g-1', pos: [40e6, 0, -40e6], outline: [[-1000, -1000], [1000, -1000], [1000, 1000], [-1000, 1000]] },
  { id: 's-14', name: 'boxes', kind: 'eden:crate@1', parent: 's-13', pos: [0, 0, 0], solids: [[0, 0, 990, 990, 0]] },
];
const WORLD = {
  nodes: SPACE.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.pos ? { at: n.pos.map((c) => Math.round(c / 1000)) } : {}) })),
  kinds: { 'eden:chair@1': { admits: [], slots: { 0: { admits: 'body', posture: 'sit' } } }, 'eden:table@1': { admits: [] } },
  entries: {
    'eden:table': { kind: 'eden:table', points: { top: { role: 'contact', at_mm: [0, 750, 0] } }, geometry: { bounds_mm: [1170, 735, 770] } },
    'eden:chair': { kind: 'eden:chair', slots: { seat: { admits: 'body', posture: 'sit' } }, geometry: { bounds_mm: [440, 915, 418] } },
    'eden:lamp_post': { kind: 'eden:lamp_post', geometry: { bounds_mm: [300, 3000, 300] } },
  },
  space: SPACE,
};
const space = copySpace(SPACE);
const of = (...words) => { const r = requestOf(words); return resolve(r.req, r.relation, WORLD); };
/** The plan point (m) of an op placed on the open ground (its frame is the world's). */
const plan = (o) => { assert.equal(o.in ?? 'g-1', 'g-1'); return [o.at[0] / 1000, o.at[2] / 1000]; };
const freeAt = (p, size) => !blocking({ ...space.gather(`${p[0]},${p[1]}`, 80), named: null }, p, size).length;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('A1: the five relations were unknown flags; each is now one ordinary place, its spot free', () => {
  // --near: the nearest free spot, 1.5 m at most from the table, in the table's parent
  const n = of('place', 'eden:lamp_post', '--near', 't-2');
  assert.equal(n.ops.length, 1);
  assert.equal(n.ops[0].op, 'place');
  assert.equal(n.ops[0].in, 'g-1');
  const p = plan(n.ops[0]);
  assert.ok(freeAt(p, [0.3, 0.3]), `free at ${p}`);
  assert.ok(Math.hypot(p[0] - 5, p[1] - 5) <= 0.585 + 0.15 + 1.5 + 0.01, `within reach of the table: ${p}`);
  assert.deepEqual(n.chose, { in: 'g-1', at: p, yaw: 0 }, 'x,z, as --at takes it: its height is the ground\'s there');

  // --against: touching the table's long side, a chair facing it
  const c = of('place', 'eden:chair', '--against', 't-2');
  assert.equal(c.ops.length, 1);
  const q = plan(c.ops[0]);
  assert.ok(near(q[0], 5, 1e-3), `on the long side, at its middle: ${q}`);
  assert.ok(near(q[1], 5 + 0.385 + 0.209 + 0.05, 1e-3), `touching it, with a 5 cm gap: ${q}`);
  assert.equal(c.ops[0].yaw, 180_000, 'its front (+z) toward the table (north of it)');
  assert.ok(freeAt(q, [0.44, 0.418]));
  // a thing with no seat stands with its back to it
  assert.equal(of('place', 'eden:lamp_post', '--against', 't-2').ops[0].yaw, 0);

  // --between: the middle of the gap, facing across it
  const b = of('place', 'eden:lamp_post', '--between', 'a-3', 'b-4');
  assert.deepEqual(b.ops[0].at, [1500, 0, -10000]);
  assert.equal(b.ops[0].yaw, 0, 'across the east-west gap: facing south');

  // --inside a room of a turned building: in that room, its own frame, wholly inside the outline
  const r = of('place', 'eden:lamp_post', '--inside', 'r-8');
  assert.equal(r.ops[0].in, 'r-8');
  assert.ok(Math.abs(r.ops[0].at[0]) + 150 <= 3000 && Math.abs(r.ops[0].at[2]) + 150 <= 3000, `inside the room: ${r.ops[0].at}`);
  // --inside the building: one of its rooms; --inside a named place: the ground under it
  assert.equal(of('place', 'eden:lamp_post', '--inside', 'h-6').ops[0].in, 'r-8');
  const g = of('place', 'eden:lamp_post', '--inside', 'Rose garden');
  assert.equal(g.ops[0].in, 'g-1');
  assert.ok(inside([[-25, -5], [-15, -5], [-15, 5], [-25, 5]], plan(g.ops[0])));

  // --along a thing's long side: n things beside it
  const s = of('place', 'eden:lamp_post', '--along', 't-2', '--count', '2');
  assert.equal(s.ops.length, 2);
  assert.deepEqual(s.ops.map((o) => o.name), [1, 2]);
});

test('A1: a seat placed near a thing with a top faces it; move takes the relations too', () => {
  const c = of('place', 'eden:chair', '--near', 't-2');
  const p = plan(c.ops[0]), want = ((Math.round((Math.atan2(5 - p[0], 5 - p[1]) * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;
  assert.equal(c.ops[0].yaw, want, 'faces the table');
  assert.equal(c.chose.yaw, want / 1000);
  // --facing still wins
  assert.equal(of('place', 'eden:chair', '--against', 't-2', '--facing', 'e').ops[0].yaw, 90_000);
  // A move: the thing itself is no obstacle, keeps its parent and its turn when it has no seat
  const m = of('move', 'a-3', '--between', 't-2', 'b-4');
  assert.equal(m.ops.length, 1);
  assert.deepEqual(Object.keys(m.ops[0]).sort(), ['at', 'node', 'on_ground', 'op', 'yaw']);
  assert.equal(m.ops[0].node, 'a-3');
  const k = of('move', 'a-3', '--near', 'b-4');
  assert.deepEqual([k.ops[0].yaw, k.chose.yaw], [undefined, undefined], 'a thing moved keeps its own turn: the daemon fills it in');
  assert.ok(Math.hypot(k.ops[0].at[0] - 3000, k.ops[0].at[2] + 10000) <= 100 + 100 + 50 + 1, `beside post b, 5 cm off: ${k.ops[0].at}`);
});

test('soulsimulation/soulsimulation#11607: a point in the world stands for a thing: near it, beside it and facing it', () => {
  const [at] = of('place', 'eden:lamp_post', '--near', '(10, 5)').ops;
  assert.deepEqual([at.in, plan(at), at.on_ground], ['g-1', [10, 5], true], 'at the point itself, where it is free');
  const [by] = of('place', 'eden:lamp_post', '--near', '5', '5').ops, p = plan(by);
  assert.ok(freeAt(p, [0.3, 0.3]) && Math.hypot(p[0] - 5, p[1] - 5) <= 1.7, `beside the table that stands there: ${p}`);
  // in a room, for it lies in one: the parlour of the turned house
  const [in_] = of('place', 'eden:lamp_post', '--near', '30,30').ops;
  assert.deepEqual([in_.in, Math.hypot(in_.at[0], in_.at[2]) < 10], ['r-8', true]);
  assert.deepEqual(plan(of('place', 'eden:lamp_post', '--beside', '10,5', '--dir', 'North').ops[0]), [10, 4]);
  // east of the table: +x, a quarter turn; in the house, whose frame is a quarter round, no turn
  assert.equal(of('place', 'eden:chair', '--at', '0,0', '--facing', '9,0').ops[0].yaw, 90_000);
  assert.equal(of('place', 'eden:chair', '--in', 'r-8', '--at', '0,0', '--facing', '39,30').ops[0].yaw, 0);
  assert.equal(of('place', 'eden:chair', '--near', '10,5', '--facing', '10,50').ops[0].yaw, 0, 'south is +z');
  assert.equal(of('move', 't-2', '--facing', '5,-20').ops[0].yaw, 180_000);
  assert.throws(() => of('place', 'eden:chair', '--near', 'nowhere'), (e) => e.code === 'relation-unknown');
});

test('A3: --along a path --count 10 is one edit of ten places, spaced along it, beside it', () => {
  const r = requestOf(['place', 'eden:lamp_post', '--along', 'p-5', '--count', '10', '--build', 'lamps', '--step', 'posts']);
  assert.deepEqual([r.req.build, r.req.step, r.relation.step], ['lamps', 'posts', undefined], 'a build\'s step is a name');
  const e = resolve(r.req, r.relation, WORLD);
  assert.equal(e.op, 'edit');
  assert.equal(e.ops.length, 10);
  assert.deepEqual(e.ops.map((o) => o.name), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(e.ops.every((o) => o.op === 'place' && o.in === 'g-1' && o.kind === 'eden:lamp_post'));
  const xs = e.ops.map((o) => o.at[0]);
  assert.deepEqual(xs, [-13500, -10500, -7500, -4500, -1500, 1500, 4500, 7500, 10500, 13500], '30 m in ten, 3 m apart');
  assert.ok(e.ops.every((o) => o.at[2] === 20000 + 1000 + 150 + 50), 'beside the path, not on it');
  assert.equal(e.chose.at.length, 10);
  // with --step: centred, that far apart
  const t = of('place', 'eden:lamp_post', '--along', 'p-5', '--count', '3', '--step', '2');
  assert.deepEqual(t.ops.map((o) => o.at[0]), [-2000, 0, 2000]);
  assert.throws(() => of('place', 'eden:lamp_post', '--along', 'p-5', '--count', '257'), /1 to 256/);
  assert.throws(() => of('place', 'eden:lamp_post', '--along', 'p-5', '--count', '11', '--step', '3.5'), (e) => e.code === 'place.no-room');
  // soulsimulation/soulsimulation#11484: one of the ten taken on both sides: the nine others are the answer, by their numbers
  const crate = (z) => ({ id: `c-${z}`, name: 'crate', kind: 'eden:crate@1', parent: 'g-1', pos: [1.5e6, 0, z * 1e6], solids: [[0, 0, 300, 300, 0]] }), taken = { ...WORLD, space: [...WORLD.space, crate(18.8), crate(21.2)] };
  const row = requestOf(['place', 'eden:lamp_post', '--along', 'p-5', '--count', '10']);
  let left; const nine = resolve(row.req, row.relation, { ...taken, fewer: (l) => { left = l; } });
  assert.deepEqual([nine.ops.map((o) => o.name), left.map((l) => l.n)], [[1, 2, 3, 4, 5, 7, 8, 9, 10], [6]]);
  assert.throws(() => resolve(row.req, row.relation, taken), { code: 'place.no-room' });
  // a row's --along x|z is still the row's
  assert.equal(requestOf(['place', 'lamp', '--in', 'g-1', '--at', '0,0,0', '--row', '3', '--gap', '1', '--along', 'z']).relation, undefined);
});

test('A4: no free spot is place.no-room, with the nearest free spot; nothing is resolved to send', () => {
  const no = (words, re) => assert.throws(() => of(...words), (e) => {
    assert.equal(e.code, 'place.no-room', e.message);
    assert.match(e.message, re);
    assert.ok(Array.isArray(e.nearest?.at) && e.nearest.at.length === 2, `a nearest free spot: ${JSON.stringify(e.nearest)}`);
    assert.ok(freeAt(e.nearest.at, [0.3, 0.3]), 'and it is free');
    return true;
  });
  no(['place', 'eden:lamp_post', '--between', 'c-10', 'c-11'], /gap between/);
  // a full room is named, and no spot outside it is given for one in it
  assert.throws(() => of('place', 'eden:lamp_post', '--inside', 's-13'), (e) => e.code === 'place.no-room' && /inside store \(s-13\)/.test(e.message) && !('nearest' in e));
  no(['place', 'eden:chair', '--near', 'c-10', '--dist', '0.1'], /within 0.1 m/);
  assert.throws(() => of('place', 'eden:lamp_post', '--near', 'x-99'), (e) => e.code === 'relation-unknown');
  assert.throws(() => requestOf(['place', 'lamp', '--near', 't-2', '--against', 't-2']), /one relation/);
  assert.throws(() => requestOf(['place', 'lamp', '--between', 't-2']), /--between <id> <id>/);
});

// souls#6804: a building of two storeys, its upper floor's one long room over both rooms of the ground floor (a crate
// stands up there, over the first). Rooms and things of one floor never block a spot on another.
const STOREYS = [
  { id: 'w-0', kind: 'eden:world@1', parent: null },
  { id: 'g-1', kind: 'eden:ground@1', parent: 'w-0', pos: [0, 0, 0] },
  { id: 'h-20', name: 'hall', kind: 'eden:building@1', parent: 'g-1', pos: [60e6, 0, 60e6], solids: [[0, -3100, 6600, 100, 0], [0, 3100, 6600, 100, 0], [0, 0, 100, 3000, 0]] },
  { id: 'f-21', kind: 'eden:floor@1', parent: 'h-20', pos: [0, 0, 0] },
  { id: 'r-22', name: 'west room', kind: 'eden:room@1', parent: 'f-21', pos: [-3.3e6, 0, 0], outline: room },
  { id: 'r-23', name: 'east room', kind: 'eden:room@1', parent: 'f-21', pos: [3.3e6, 0, 0], outline: room },
  { id: 'f-24', kind: 'eden:floor@1', parent: 'h-20', pos: [0, 3e6, 0] },
  { id: 'r-25', name: 'loft', kind: 'eden:room@1', parent: 'f-24', pos: [0, 0, 0], outline: [[-6500, -3000], [6500, -3000], [6500, 3000], [-6500, 3000]] },
  { id: 'c-26', name: 'loft crate', kind: 'eden:crate@1', parent: 'r-25', pos: [-3.3e6, 0, 0], solids: [[0, 0, 2900, 2900, 0]] },
  { id: 't-27', name: 'table', kind: 'eden:table@1', parent: 'r-22', pos: [0, 0, 0], solids: [[0, 0, 585, 385, 0]] },
];
const STOREYED = { ...WORLD, nodes: STOREYS.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.pos ? { at: n.pos.map((c) => Math.round(c / 1000)) } : {}) })), space: STOREYS };
const upstairs = (...words) => { const r = requestOf(words); return resolve(r.req, r.relation, STOREYED); };

test('souls#6804: --inside a room of a building of two storeys: in that room, the floor above aside', () => {
  const p = upstairs('place', 'eden:lamp_post', '--inside', 'r-23');
  assert.deepEqual([p.ops.length, p.ops[0].op, p.ops[0].in], [1, 'place', 'r-23']);
  // The west room, under the loft's crate: still free on its own floor (the table at its middle stays clear)
  const w = upstairs('place', 'eden:table', '--inside', 'r-22');
  assert.equal(w.ops[0].in, 'r-22');
  const at = copySpace(STOREYS);
  assert.ok(inside(at.planOf('r-22').outline, [60 - 3.3 + w.ops[0].at[0] / 1000, 60 + w.ops[0].at[2] / 1000]));
  // move --inside its own room: a spot there, same parent; --inside another: that room, a new parent
  const stay = upstairs('move', 't-27', '--inside', 'r-22');
  assert.deepEqual([stay.ops[0].op, stay.ops[0].in], ['move', undefined]);
  const go = upstairs('move', 't-27', '--inside', 'r-23');
  assert.deepEqual([go.ops[0].op, go.ops[0].node, go.ops[0].in, go.ops[0].at[1]], ['move', 't-27', 'r-23', 0]);
  assert.equal(go.chose.in, 'r-23');
  // a name that is no room or place: refused, nothing placed
  assert.throws(() => upstairs('place', 'eden:lamp_post', '--inside', 't-27'), (e) => e.code === 'relation-unknown');
});

test('place --in a thing with neither --at nor --slot takes its first free slot that admits it, or is refused by name (souls#7503)', () => {
  const world = {
    nodes: [
      { id: 'a-1', kind: 'souls:room', parent: 'a-0', at: [0, 0, 0] },
      { id: 'a-3', kind: 'r2:table', parent: 'a-1', at: [0, 0, 0] },
      { id: 'a-4', kind: 'souls:item', parent: 'a-3', slot: 0 },
      { id: 'a-5', kind: 'r2:rack', parent: 'a-1', at: [2000, 0, 0] },
    ],
    kinds: { 'r2:table@00': { slots: { 0: ['thing'], 1: ['body'], 2: ['lamp'], 3: ['thing'] } }, 'r2:rack@00': { slots: { 0: ['body'], 1: ['books'] } } },
  };
  const of = (...a) => { const r = requestOf(a); return r.relation ? resolve(r.req, r.relation, world).ops[0] : r.req.ops[0]; };
  assert.deepEqual(of('place', 'lamp', '--in', 'a-3'), { op: 'place', name: 1, kind: 'lamp', in: 'a-3', slot: 2 }, 'slot 0 held, 1 a body\'s: 2 admits a lamp');
  assert.equal(of('place', 'cup', '--in', 'a-3').slot, 3, 'a cup: 2 admits lamps only');
  assert.deepEqual(of('place', 'lamp', '--in', 'a-1'), { op: 'place', name: 1, kind: 'lamp', in: 'a-1' }, 'a room has no slots: its origin, as before');
  assert.deepEqual(of('place', 'lamp', '--in', 'a-9'), { op: 'place', name: 1, kind: 'lamp', in: 'a-9' }, 'not on the copy: sent as asked, for the world to answer');
  assert.deepEqual(of('place', 'lamp', '--in', 'a-3', '--at', '1,0,0'), { op: 'place', name: 1, kind: 'lamp', in: 'a-3', at: [1000, 0, 0] }, '--at: no slot chosen');
  assert.equal(of('place', 'lamp', '--in', 'a-3', '--slot', '1').slot, 1, '--slot as asked');
  const refused = (...a) => { try { of(...a); } catch (e) { return e; } assert.fail('not refused'); };
  for (const words of [['--in', 'a-5'], ['--on', 'a-5']]) {
    const e = refused('place', 'cup', ...words);
    assert.equal(e.code, 'place.no-free-slot');
    assert.deepEqual(e.tried, [{ slot: 0, not: 'admits body' }, { slot: 1, not: 'admits books' }]);
    assert.match(e.message, /a-5 \(r2:rack\) has no free slot for it: 0 admits body; 1 admits books/);
  }
  world.nodes.push({ id: 'a-6', kind: 'souls:item', parent: 'a-3', slot: 2 }, { id: 'a-7', kind: 'souls:item', parent: 'a-3', slot: 3 });
  assert.deepEqual(refused('place', 'lamp', '--in', 'a-3').tried.map((t) => t.not), ['held', 'admits body', 'held', 'held']);
});

test('soulsimulation/soulsimulation#10091: --on a thing with no places of its own stands on its level top, and says where', () => {
  const desk = { kind: 'r2:desk', geometry: { bounds_mm: [1300, 760, 600] }, looks: { shape: { palette: { wood: '#805030' }, shapes: [{ kind: 'box', at: [0, 740, 0], size: [1300, 40, 600], tint: 'wood' }] } } };
  const world = { nodes: [{ id: 'a-1', kind: 'souls:room', parent: 'a-0', at: [0, 0, 0] }, { id: 'a-3', kind: 'r2:desk@00', parent: 'a-1', at: [0, 0, 0] }, { id: 'a-4', kind: 'r2:ball@00', parent: 'a-1', at: [0, 0, 0] }],
    kinds: { 'r2:desk@00': {}, 'r2:ball@00': {} }, entries: { 'r2:desk': desk, 'r2:ball': { kind: 'r2:ball', looks: { shape: { shapes: [{ kind: 'sphere', at: [0, 300, 0], r: 300 }] } } }, 'r2:lamp': { kind: 'r2:lamp', geometry: { bounds_mm: [200, 400, 200] } } } };
  world.kinds['r2:desk@00'] = { admits: ['thing'], slots: { 1: ['thing'] } }; // a body's place, as the world lists it
  const of = (...a) => { const r = requestOf(a); return resolve(r.req, r.relation, world); };
  const got = of('place', 'lamp', '--on', 'a-3');
  assert.deepEqual(got.ops[0], { op: 'place', name: 1, kind: 'lamp', in: 'a-3', at: [0, 760, 0], support: { which: 1, node: 'a-3', height: 0 } }, 'resting on the desk, so the world leaves it at that height');
  assert.deepEqual(got.chose, { on: 'a-3', at: [0, 0.76, 0], top_m: 0.76 });
  assert.deepEqual(of('place', 'lamp', '--on', 'a-3', '--at', '0.4,0').ops[0].at, [400, 760, 0], 'a spot on it as asked, at its top');
  assert.throws(() => of('place', 'lamp', '--on', 'a-3', '--at', '1.4,0'), (e) => e.code === 'on.beside-top' && e.nearest[0] <= 0.65, 'none hangs beside it');
  world.nodes.push({ id: 'a-5', kind: 'r2:lamp@00', parent: 'a-3', at: [0, 760, 0] });
  const next = of('place', 'lamp', '--on', 'a-3').ops[0].at;
  assert.ok(Math.max(Math.abs(next[0]), Math.abs(next[2])) >= 200, `beside the lamp that stands there: ${next}`);
  assert.throws(() => of('place', 'lamp', '--on', 'a-4'), (e) => e.code === 'on.no-top');
});

test('souls#7997: an event for a place with no --at stands beside it at a free spot, its link kept; --at is kept', async () => {
  const { eventOps, eventRelation } = await import('./souls-god.mjs');
  const e = requestOf(['event', 'g-1', 'party', '--when', '5us', '--place', 't-2']).event;
  assert.deepEqual(eventRelation(e), { near: 't-2', dist: 10, from: true });
  const ops = eventOps({ ...e, start: 5 }), kind = ops[0].kind.replace(/@.*$/, '');
  // the notice's own size, as the home's kinds give it (a 0.7 by 0.64 m board)
  const world = { ...WORLD, entries: { ...WORLD.entries, [kind]: { kind, geometry: { bounds_mm: [700, 1120, 640] } } } };
  const sent = resolve({ op: 'edit', ops }, eventRelation(e), world);
  assert.deepEqual(sent.ops.map((o) => o.op), ['place', 'link'], 'the notice and its place link, one batch');
  assert.deepEqual(sent.ops[1].ends, [1, 't-2']);
  const p = plan(sent.ops[0]);
  assert.ok(Math.hypot(p[0] - 5, p[1] - 5) > 0.585, `not at the table's middle or through it: ${p}`);
  assert.ok(freeAt(p, [0.7, 0.64]), `clear of every footprint: ${p}`);
  // with a spot given, or no place, nothing is chosen
  assert.equal(eventRelation(requestOf(['event', 'g-1', 'party', '--when', '5us', '--place', 't-2', '--at', '1,0,2']).event), null);
  assert.equal(eventRelation(requestOf(['event', 'g-1', 'party', '--when', '5us']).event), null);
});

test('soulsimulation/soulsimulation#8543: an event at a thing a Soul joins is linked to it and stands beside it, as --place; other first ids keep theirs', async () => {
  const { eventAtThing, eventOps, eventRelation } = await import('./souls-god.mjs');
  // the table with a seat for a body (a party's table): a Soul joins it
  const seated = { ...WORLD, kinds: { ...WORLD.kinds, 'eden:table@1': { admits: [], slots: { 0: { admits: 'body', posture: 'sit' } } } } };
  const kind = eventOps({ into: 'g-1', words: 'x', start: 5 })[0].kind.replace(/@.*$/, '');
  const world = { ...seated, entries: { ...WORLD.entries, [kind]: { kind, geometry: { bounds_mm: [700, 1120, 640] } } } };
  const e = eventAtThing(requestOf(['event', 't-2', 'party', '--when', '5us', '--for', '1']).event, seated);
  assert.equal(e.place, 't-2');
  const sent = resolve({ op: 'edit', ops: eventOps({ ...e, start: 5 }) }, eventRelation(e), world);
  const placed = resolve({ op: 'edit', ops: eventOps({ ...requestOf(['event', 'g-1', 'party', '--when', '5us', '--for', '1', '--place', 't-2']).event, start: 5 }) },
    eventRelation({ place: 't-2' }), world);
  assert.deepEqual(sent.ops, placed.ops, 'the same batch as --place t-2: on the ground beside it, linked place to it');
  assert.deepEqual([sent.ops[0].in, sent.ops[1].op, sent.ops[1].type, sent.ops[1].ends], ['g-1', 'link', 'eden:place', [1, 't-2']]);
  // a thing nobody joins (a bare table), the ground, or an unknown id: as today, in it and unlinked
  for (const [w, id] of [[WORLD, 't-2'], [seated, 'g-1'], [seated, 'zz-1']]) {
    const plain = requestOf(['event', id, 'party', '--when', '5us']).event;
    assert.equal(eventAtThing(plain, w), plain, id);
    assert.equal(eventRelation(plain), null);
    assert.deepEqual(eventOps({ ...plain, start: 5 }).map((o) => o.op), ['place']);
  }
  // known by the world's entry the home keeps, when the pins say nothing (a home with no kinds text): roles, or a seat
  assert.equal(eventAtThing(requestOf(['event', 't-2', 'party', '--when', '5us']).event, { ...WORLD, kinds: {}, entries: { 'eden:table': { roles: { guest: {} } } } }).place, 't-2');
  assert.equal(eventAtThing(requestOf(['event', 't-2', 'party', '--when', '5us']).event, { ...WORLD, kinds: {} }).place, undefined);
  // #8648: `now` is no role, so a stand with only a floor is nothing to join
  assert.equal(eventAtThing(requestOf(['event', 't-2', 'party', '--when', '5us']).event, { ...WORLD, kinds: {}, entries: { 'eden:table': { roles: { now: { floor: { held: 'mic' } } } } } }).place, undefined);
  // --place given wins as given
  const given = requestOf(['event', 't-2', 'party', '--when', '5us', '--place', 'c-10']).event;
  assert.equal(eventAtThing(given, seated).place, 'c-10');
});

test('#8306: an event for a place ringed by other things still stands beside it, the nearest free spot, its link kept', async () => {
  const { eventOps, eventRelation } = await import('./souls-god.mjs');
  // a 6 m floor at 60,0, with a wall 2 m thick along each side: nothing is free within 1.5 m of it
  const ring = [
    { id: 'd-20', name: 'dance floor', kind: 'eden:dance_floor@1', parent: 'g-1', pos: [60e6, 0, 0], solids: [[0, 0, 3000, 3000, 0]] },
    { id: 'd-21', name: 'wall w', kind: 'eden:wall@1', parent: 'g-1', pos: [56e6, 0, 0], solids: [[0, 0, 1000, 6000, 0]] },
    { id: 'd-22', name: 'wall e', kind: 'eden:wall@1', parent: 'g-1', pos: [64e6, 0, 0], solids: [[0, 0, 1000, 6000, 0]] },
    { id: 'd-23', name: 'wall n', kind: 'eden:wall@1', parent: 'g-1', pos: [60e6, 0, -4e6], solids: [[0, 0, 3000, 1000, 0]] },
    { id: 'd-24', name: 'wall s', kind: 'eden:wall@1', parent: 'g-1', pos: [60e6, 0, 4e6], solids: [[0, 0, 3000, 1000, 0]] },
  ];
  const spaced = [...SPACE, ...ring];
  const e = requestOf(['event', 'g-1', 'a dance', '--when', '5us', '--place', 'd-20']).event;
  const ops = eventOps({ ...e, start: 5 }), kind = ops[0].kind.replace(/@.*$/, '');
  const world = { ...WORLD, nodes: [...WORLD.nodes, ...ring.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, at: n.pos.map((c) => Math.round(c / 1000)) }))],
    entries: { ...WORLD.entries, [kind]: { kind, geometry: { bounds_mm: [700, 1120, 640] } } }, space: spaced };
  assert.throws(() => resolve({ op: 'edit', ops }, { near: 'd-20' }, world), (x) => x.code === 'place.no-room', 'within 1.5 m: no room (the live refusal)');
  const sent = resolve({ op: 'edit', ops }, eventRelation(e), world);
  assert.deepEqual(sent.ops.map((o) => o.op), ['place', 'link'], 'the notice and its place link, one batch');
  assert.deepEqual(sent.ops[1].ends, [1, 'd-20']);
  // how far it stands from the floor is in the answer: past a wall 2 m thick, no farther than the search steps
  assert.equal(sent.chose.from.id, 'd-20');
  assert.ok(sent.chose.from.metres > 1.5 && sent.chose.from.metres < 4, `${JSON.stringify(sent.chose)}`);
  const p = plan(sent.ops[0]), here = copySpace(spaced);
  assert.ok(!blocking({ ...here.gather(`${p[0]},${p[1]}`, 80), named: null }, p, [0.7, 0.64]).length, `clear of every footprint: ${p}`);
  assert.ok(Math.max(Math.abs(p[0] - 60), Math.abs(p[1])) < 3 + 2 + 1.5, `just past the walls, the nearest free ground: ${p}`);
});

test('soulsimulation/soulsimulation#9634: a relation gives no height: on the open ground a thing stands on the ground at its spot, one moved keeps its height over it; in a room, as before', () => {
  // the table and the crate stand on a hill 40 m up, a lantern hangs 2 m over the ground beside them
  const up = { 't-2': 40, 'b-4': 38 }, high = (n) => (up[n.id] ? { ...n, pos: [n.pos[0], up[n.id] * 1e6, n.pos[2]] } : n);
  const space = SPACE.map(high), world = { ...WORLD, space, nodes: WORLD.nodes.map((n) => (up[n.id] ? { ...n, at: [n.at[0], up[n.id] * 1000, n.at[2]] } : n)) };
  const on = (...words) => { const r = requestOf(words); return resolve(r.req, r.relation, world); };
  for (const words of [['--near', 't-2'], ['--against', 't-2'], ['--beside', 't-2'], ['--between', 'a-3', 'b-4'], ['--inside', 'Rose garden'], ['--along', 'p-5', '--count', '3']]) {
    const r = on('place', 'eden:lamp_post', ...words);
    assert.ok(r.ops.every((o) => o.on_ground === true && o.at[1] === 0), `place ${words.join(' ')}: ${JSON.stringify(r.ops)}`);
    if (r.chose) assert.equal([r.chose.at].flat(2).length, 2 * r.ops.length, 'x,z each');
    if (words[0] !== '--along') assert.equal(on('move', 'c-10', ...words).ops[0].on_ground, 'kept', `move ${words.join(' ')}`);
  }
  for (const words of [['--inside', 'r-8'], ['--near', 's-14', '--dist', '3']]) {
    const r = requestOf(['place', 'eden:chair', ...words]);
    let ops;
    try { ops = resolve(r.req, r.relation, world).ops; } catch (e) { assert.equal(e.code, 'place.no-room'); continue; }
    assert.equal(ops[0].on_ground, undefined, 'its parent is a room');
  }
  // a notice at a thing that stands on the ground stands on the ground too
  const said = withAnnounce(on('place', 'eden:lamp_post', '--near', 't-2').ops, { words: 'soon', minutes: 5, start: 0 });
  assert.equal(said[1].on_ground, true);
  // moved into another parent: the open ground's height when it is that and none was given
  const [into] = requestOf(['move', 'c-10', '--in', 'g-1', '--at', '4,5']).req.ops;
  assert.deepEqual([into.at, into.on_ground], [[4000, 0, 5000], true]);
  const file = { nodes: [{ id: 'g-1', parent: 'w-0', kind: 'eden:ground@1' }, { id: 'r-8', parent: 'g-1', kind: 'eden:room@1' }, { id: 'x-1', parent: 'r-8', kind: 'eden:crate@1' }] };
  const { ops } = reparentOps({ node: 'x-1', into: 'g-1', at: into.at, on_ground: into.on_ground }, file);
  assert.deepEqual([ops[1].at, ops[1].on_ground], [[4000, 0, 5000], true]);
});

test('soulsimulation/soulsimulation#9634: adopt --place stands the new thing on the ground, at x,z or near a thing', async () => {
  const home = mkdtempSync(join(tmpdir(), 'souls-adopt-place-')), record = { kind: 'mine:post', geometry: { bounds_mm: [300, 3000, 300] } };
  for (const where of [{ at: [3, 4] }, { near: 't-2' }, { at: [3, 4], facing: 'e' }, { near: 't-2', facing: 'e' }]) {
    const sent = [], ask = async (r) => { sent.push(r); return r.op === 'describe' ? { ok: true, nodes: WORLD.nodes, kinds: WORLD.kinds } : r.op === 'space' ? { ok: true, nodes: SPACE } : { ok: true, names: { 1: 'n-1' } }; };
    const a = await placeAdopted('mine:post', record, where, ask, home);
    assert.equal(a.ok, true, JSON.stringify(a));
    const [op] = sent.at(-1).ops;
    // at a point no parent is named, as with `place`: the daemon puts it on the floor or deck there, else in the ground
    assert.deepEqual([sent.at(-1).op, op.in, op.at[1], op.on_ground], ['edit', where.at ? undefined : 'g-1', 0, true], JSON.stringify(where));
    if (where.at && !where.facing) assert.deepEqual(op, requestOf(['place', 'mine:post', '--at', '3,4']).req.ops[0], 'the same edit as place sends');
    if (where.facing) assert.equal(op.yaw, 90_000, 'turned east (soulsimulation/soulsimulation#11101)');
  }
  rmSync(home, { recursive: true, force: true });
});

// soulsimulation/soulsimulation#9775: a walking body had no place in describe's answer, so nothing could go beside it
test('beside what moves is beside where it last was, and the answer says so; beside what stands it says nothing', () => {
  const placed = (moving, ...words) => { const r = requestOf(words); return resolve(r.req, r.relation, { ...WORLD, nodes: WORLD.nodes.map((n) => (n.id === 't-2' && moving ? { ...n, moving: true } : n)) }); };
  const words = ['place', 'eden:lamp_post', '--beside', 't-2'], still = placed(false, ...words), walks = placed(true, ...words);
  assert.deepEqual(walks.ops, still.ops, 'the same spot');
  assert.equal(still.chose, undefined);
  assert.deepEqual(walks.chose, { moving: ['t-2 is moving: this is by where it last was, 5,0,5 in g-1'] });
  const near = placed(true, 'place', 'eden:lamp_post', '--near', 't-2').chose;
  assert.deepEqual([near.in, near.moving], ['g-1', walks.chose.moving], 'with the spot chosen');
  assert.deepEqual(placed(true, ...words, '--facing', 't-2').chose, walks.chose, 'named once');
  // the moving thing itself is not turned where it is: that would put it back to where it last was
  for (const way of ['n', 'a-3']) {
    assert.ok(placed(false, 'move', 't-2', '--facing', way).ops[0].at, 'one that stands is turned');
    assert.throws(() => placed(true, 'move', 't-2', '--facing', way), (e) => e.code === 'relation-moving' && /under way/.test(e.message));
  }
  assert.ok(placed(true, 'move', 't-2', '--at', '1,0,1', '--facing', 'n').ops[0].at, 'to a place of its own it goes');
  // a thing on a course: by the place it was put, with where it is now; turning it leaves it on its course
  const sails = (more, ...w) => { const r = requestOf(w); return resolve(r.req, r.relation, { ...WORLD, nodes: WORLD.nodes.map((n) => (n.id === 't-2' ? { ...n, ...more } : n)) }); };
  assert.deepEqual(sails({ moving: true, now: [40_000, 0, -7500] }, ...words), { ...walks, chose: { moving: ['t-2 is moving: this is by where it was put, 5,0,5 in g-1; it is at 40,0,-7.5 now'] } });
  assert.deepEqual(sails({ now: [40_000, 0, -7500] }, ...words).chose.moving, ['t-2 is away: this is by where it was put, 5,0,5 in g-1; it is at 40,0,-7.5 now']);
  assert.ok(sails({ moving: true, now: [40_000, 0, -7500] }, 'move', 't-2', '--facing', 'n').ops[0].at);
});

// soulsimulation/soulsimulation#5689: a tennis court, a pitch or a garden plot is drawn over an outline, its node at the
// world's middle: where Souls stand to use it is on the outline, and is kept clear there. The real entries, and Eden's
// outlines and the court's net posts and fences.
const kindOf = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const LAID = Object.fromEntries(['play/tennis_court', 'field/football_pitch', 'garden/planter'].map(kindOf).map((e) => [e.kind, e]));
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const COURT = { id: 'e-1', name: 'sports-tennis-1', kind: 'eden:tennis_court@2', parent: 'g-0', pos: [0, 0, 0], outline: box(93500, 94500, 105500, 112500),
  solids: [[93200, 103500, 60, 60, 90000], [105800, 103500, 60, 60, 90000], [93500, 103500, 9000, 40, 90000], [105500, 103500, 9000, 40, 270000]] };
const PLOT = { id: 'e-3', name: 'land-garden-plot-1', kind: 'eden:planter@1', parent: 'g-0', pos: [0, 0, 0], outline: box(31000, 44000, 34600, 49200) };
const PITCH = { id: 'e-2', name: 'sports-football', kind: 'eden:football_pitch@1', parent: 'g-0', pos: [0, 0, 0], outline: box(36000, 97000, 86000, 127000) };
const lampAt = (x, z) => ({ id: 'l-9', name: 'lamp', kind: 'eden:lamp@1', parent: 'g-0', pos: [x * 1e6, 0, z * 1e6], solids: [[0, 0, 50, 50, 0]] });
const base = [{ id: 'w-0', kind: 'eden:world@1', parent: null }, { id: 'g-0', kind: 'eden:ground@1', parent: 'w-0', pos: [0, 0, 0] }];
const nearLamp = (things, rel = { near: 'l-9' }) => relationSpots(rel, { kind: 'eden:lamp' }, { space: copySpace([...base, ...things]), entries: LAID, ground: 'g-0' })[0].at;
/** How far the lamp placed at `p` (0.1 m across) is from the stand point `s`, along x or z, m. */
const clearBy = (p, s) => Math.max(Math.abs(p[0] - s[0]), Math.abs(p[1] - s[1])) - 0.05;

test('#5689: a court\'s standing places are kept clear on the court, a pitch\'s and a garden plot\'s on them, by near and against', () => {
  // side_a_1 stands at (97.833, 109.75) on Eden's first court, the pitch's centre spot at (61, 112), the plot's `stand`
  // 6.24 m from its middle, as the world lays a walk to it (stretched, not turned).
  for (const [thing, stand, names] of [[COURT, [97.8333, 109.75], "sports-tennis-1 (e-1)'s side_a_1"], [PITCH, [61, 112], "sports-football (e-2)'s centre_spot"], [PLOT, [32.8, 52.84], "land-garden-plot-1 (e-3)'s stand"]]) {
    const lamp = lampAt(stand[0] - 0.4, stand[1]); // the first spot tried is east of the lamp, on the stand
    const p = nearLamp([thing, lamp]);
    assert.ok(clearBy(p, stand) >= STAND_KEEP_M - 1e-6, `${thing.name}: ${p} is ${clearBy(p, stand).toFixed(2)} m from ${stand}`);
    // every side of the thin lamp is within the stand's clear ground: refused, naming whose place it is
    assert.throws(() => nearLamp([thing, lamp], { against: 'l-9' }), (e) => e.code === 'place.blocks-stand' && e.blocks.every((b) => b.id === thing.id) && e.message.includes(names));
    assert.ok(clearBy(nearLamp([lamp]), stand) < STAND_KEEP_M, `${thing.name}: with no such thing there, the spot is taken`);
  }
});

test('#5689: nothing is kept clear round the world\'s middle for a court, and a thing with no outline is as before', () => {
  const far = lampAt(-12.5, -2.5); // where the court's entry has a place, taken about its node
  assert.deepEqual(nearLamp([COURT, far]), nearLamp([far]));
  // a planter with no outline: its stand is 0.6 m in front of it, where it stands
  const planter = { id: 'p-4', name: 'planter', kind: 'eden:planter@1', parent: 'g-0', pos: [5e6, 0, 5e6], solids: [[0, 0, 450, 250, 0]] };
  const space = copySpace([...base, planter]), st = { at_mm: [0, 0, 600], slots: [] };
  assert.deepEqual(space.standAt('p-4', LAID['eden:planter'], st), space.pointOf('p-4', st.at_mm));
  assert.deepEqual(space.outlinedNear([5, 5], 80), []);
});

// An inn 12 m by 6: the hall and the kitchen side by side, the loft over both. A stool 0.5 m from the hall's east wall, one
// in the middle of the kitchen, one in the loft; a door in the middle of the hall's north wall, one from hall to kitchen.
const sq = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000)), put = (x, z) => ({ pos: [x * 1e6, 0, z * 1e6] }), STOOL = { kind: 'eden:stool@1', solids: [[0, 0, 200, 200, 0]] };
const INN = (...more) => [
  { id: 'i-1', name: 'ground', kind: 'eden:ground@1', parent: null },
  { id: 'i-2', name: 'inn', kind: 'eden:building@1', parent: 'i-1', ...put(50, 0) }, { id: 'i-3', kind: 'eden:floor@1', parent: 'i-2', ...put(0, 0) }, { id: 'i-4', kind: 'eden:floor@1', parent: 'i-2', pos: [0, 3e6, 0] },
  { id: 'i-5', name: 'hall', kind: 'eden:room@1', parent: 'i-3', ...put(-3, 0), outline: sq(-3, -3, 3, 3), doors: [[-3000, -3000, 0, 900], [0, 2000, 90_000, 900]] },
  { id: 'i-6', name: 'kitchen', kind: 'eden:room@1', parent: 'i-3', ...put(3, 0), outline: sq(-3, -3, 3, 3) }, { id: 'i-7', name: 'loft', kind: 'eden:room@1', parent: 'i-4', ...put(0, 0), outline: sq(-6, -3, 6, 3) },
  { id: 'i-8', name: 'stool', parent: 'i-5', ...put(2.3, 0), ...STOOL }, { id: 'i-9', name: 'stool', parent: 'i-6', ...put(0, 0), ...STOOL }, { id: 'i-10', name: 'stool', parent: 'i-7', ...put(-3, 0), ...STOOL },
  { id: 'i-15', name: 'post', parent: 'i-1', ...put(110, 0), ...STOOL }, { id: 'i-16', name: 'fence', kind: 'eden:fence@1', parent: 'i-1', ...put(110, 0), solids: [[320, 0, 40, 4000, 0]] }, ...more,
], inn = Object.assign((...more) => copySpace(INN(...more)), { nodes: INN });
const ROOMS = { 'i-5': [44, -3, 50, 3], 'i-6': [50, -3, 56, 3], 'i-7': [44, -3, 56, 3] }, LAMP = 0.15;
const spot = (rel, space = inn(), kind = 'eden:lamp_post') => { const spots = relationSpots(rel, { kind }, { space, entries: WORLD.entries, ground: 'i-1' }); return spots[0]; };
const wholly = (s, room, half = LAMP) => { const [x0, z0, x1, z1] = ROOMS[room]; assert.equal(s.in, room); assert.ok(s.at[0] - half >= x0 && s.at[0] + half <= x1 && s.at[1] - half >= z0 && s.at[1] + half <= z1, `${room}: ${s.at}`); };

test('indoors: beside, against, between and along a thing in a room are in that room, on its storey, half a metre from a wall too', () => {
  const at = { 'i-8': 'i-5', 'i-9': 'i-6', 'i-10': 'i-7' };
  for (const [id, room] of Object.entries(at)) for (const rel of [{ near: id }, { against: id }, { along: id, count: 1 }]) wholly(spot(rel), room);
  wholly(spot({ near: 'i-32' }, inn({ id: 'i-32', name: 'stool', parent: 'i-5', ...put(2.5, 0.5), ...STOOL }), 'eden:chair'), 'i-5', 0.22); // too wide for the 0.3 m to the wall
  const two = [{ id: 'i-20', name: 'stool', parent: 'i-6', ...put(2, 0), ...STOOL }], mid = spot({ between: ['i-9', 'i-20'] }, inn(...two));
  wholly(mid, 'i-6');
  assert.ok(Math.hypot(mid.at[0] - 54, mid.at[1]) < 0.01, `the middle of the gap: ${mid.at}`);
  // what stands in the room is in the way, what stands in the room below is not
  const rug = (id, parent) => ({ id, name: 'rug', kind: 'eden:crate@1', parent, ...put(0, 0), solids: [[0, 0, 2900, 2900, 0]] });
  assert.throws(() => spot({ near: 'i-9' }, inn(rug('i-21', 'i-6'))), { code: 'place.no-room' });
  const up = spot({ near: 'i-10' }, inn(rug('i-21', 'i-6'), rug('i-22', 'i-5')));
  wholly(up, 'i-7');
  assert.ok(Math.hypot(up.at[0] - 47, up.at[1]) < 0.7, `right by its stool: ${up.at}`);
});

test('indoors: against a room is against one of its walls, its back to it, and never in a doorway', () => {
  const a = spot({ against: 'i-5' });
  wholly(a, 'i-5');
  assert.ok(near(a.at[1], -3 + LAMP + 0.05), `at the north wall: ${a.at}`);
  assert.ok(Math.abs(a.at[0] - 47) >= 0.45 + LAMP, `beside the door in its middle: ${a.at}`);
  assert.ok(near(a.yaw, 0), 'its back to the wall, a seat too');
  assert.ok(near(spot({ against: 'i-5' }, inn(), 'eden:chair').yaw, 0));
  // a thing by the door from hall to kitchen, from either side
  for (const [room, x] of [['i-5', 1.98], ['i-6', -1.98]]) {
    const s = spot({ near: 'i-30' }, inn({ id: 'i-30', name: 'stool', parent: room, ...put(x, 2), ...STOOL }));
    wholly(s, room);
    assert.ok(Math.abs(s.at[0] - 50) >= 0.8 + LAMP || Math.abs(s.at[1] - 2) >= 0.45 + LAMP, `${room}: not in the doorway: ${s.at}`);
  }
  // in a house that stands turned; and a thing from elsewhere goes into the room
  const op = of('place', 'eden:chair', '--against', 'r-8').ops[0];
  assert.ok(op.in === 'r-8' && Math.max(Math.abs(op.at[0]), Math.abs(op.at[2])) > 2600 && Math.max(Math.abs(op.at[0]), Math.abs(op.at[2])) <= 2800, JSON.stringify(op));
  const moved = of('move', 'c-10', '--against', 'r-8').ops[0];
  assert.deepEqual([moved.op, moved.in], ['move', 'r-8']);
  assert.throws(() => spot({ against: 'i-6' }, inn({ id: 'i-21', name: 'rug', kind: 'eden:crate@1', parent: 'i-6', ...put(0, 0), solids: [[0, 0, 2900, 2900, 0]] })), (e) => e.code === 'place.no-room' && /along the walls of kitchen \(i-6\)/.test(e.message) && !('nearest' in e));
  assert.throws(() => spot({ near: 'i-9' }, inn({ id: 'i-21', name: 'rug', kind: 'eden:crate@1', parent: 'i-6', ...put(0, 0), solids: [[0, 0, 2900, 2900, 0]] })), (e) => /of i-9 in kitchen \(i-6\)/.test(e.message) && !('nearest' in e));
});

/** What a sentence sends in a world of these nodes, with the batch's own frame: { op, at, plan }. */
const said = (nodes, ...words) => {
  const entries = typeof words.at(-1) === 'object' ? words.pop() : WORLD.entries, r = requestOf(words), world = { ...WORLD, entries, nodes: nodes.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.pos ? { at: n.pos.map((c) => Math.round(c / 1000)) } : {}) })), space: nodes };
  const [op] = resolve(r.req, r.relation, world).ops, home = String(op.in ?? nodes.find((n) => n.id === op.node).parent);
  return { op, home, at: copySpace(nodes).pointOf(home, op.at) };
};
const seat = (id, parent, x, z, y = 0) => ({ id, name: 'chair', kind: 'eden:chair@1', parent, pos: [x * 1e6, y * 1e6, z * 1e6], solids: [[0, 0, 220, 209, 0]] });
const top = (id, parent, x, z) => ({ id, name: 'table', kind: 'eden:table@1', parent, ...put(x, z), solids: [[0, 0, 585, 385, 0]] });

test('indoors: a thing moved beside something in another room goes into that room, upstairs too, and out of doors again', () => {
  const kids = [seat('i-40', 'i-5', -2, 0), top('i-41', 'i-6', 1.5, 1.5), top('i-42', 'i-7', 3, 0), seat('i-43', 'i-6', -1, 1.5), { id: 'i-44', name: 'crate', kind: 'eden:crate@1', parent: 'i-6', ...put(0, -1.5), solids: [[0, 0, 1200, 600, 0]] }];
  const nodes = inn.nodes(...kids);
  for (const [words, room] of [[['--near', 'i-41'], 'i-6'], [['--against', 'i-41'], 'i-6'], [['--between', 'i-41', 'i-43'], 'i-6'], [['--near', 'i-42'], 'i-7'], [['--against', 'i-42'], 'i-7'], [['--against', 'i-6'], 'i-6'], [['--near', 'i-8'], 'i-5']]) {
    const { op, home, at } = said(nodes, 'move', 'i-40', ...words), [x0, z0, x1, z1] = ROOMS[room];
    assert.deepEqual([home, 'in' in op, op.at[1]], [room, room !== 'i-5', 0], words.join(' '));
    assert.ok(at[0] > x0 && at[0] < x1 && at[1] > z0 && at[1] < z1, `${words.join(' ')}: ${at}`);
  }
  // with a side given too: the spot is in the other's parent (soulsimulation/soulsimulation#11684)
  const by = said(nodes, 'move', 'i-40', '--beside', 'i-41', '--dir', 'w', '--dist', '1').op;
  assert.deepEqual([by.in, by.at], ['i-6', [500, 0, 1500]]);
  assert.equal('in' in said(nodes, 'move', 'i-43', '--beside', 'i-41').op, false, 'in its own room it stays the same thing');
  const out = said(nodes, 'move', 'i-40', '--near', 'i-15').op;
  assert.deepEqual([out.in, out.on_ground, out.at[1]], ['i-1', true, 0], 'from the hall out to the post: on the ground');
  // a chair faces a table of its own storey, not the one over it in the loft (4 m wide, so that it is nearer)
  assert.equal(said([...inn.nodes({ id: 'i-48', name: 'long table', kind: 'eden:table@1', parent: 'i-7', ...put(3, 0.9), solids: [[0, 0, 2000, 385, 0]] })], 'place', 'eden:chair', '--near', 'i-9').op.yaw, 0);
  // an armchair whose record holds its back only, 0.3 m behind its middle: to another room it goes as large as it is made there, 0.9 by 0.8 m, and in its own room it is that large too
  const arm = [...nodes, { id: 'i-49', name: 'armchair', kind: 'eden:armchair@1', parent: 'i-5', ...put(-1, 1), solids: [[0, -300, 385, 75, 0]] }], entries = { ...WORLD.entries, 'eden:armchair': { kind: 'eden:armchair', geometry: { bounds_mm: [900, 880, 800] } } };
  const gap = (op, h) => Math.min(...corners(op, h).flatMap((p) => p.map((v) => 3 - Math.abs(v))));
  for (const [room, facing] of [['i-6'], ['i-5'], ['i-5', 'n'], ['i-5', 'e'], ['i-5', 's'], ['i-5', 'w']]) {
    const op = said(arm, 'move', 'i-49', '--against', room, ...(facing ? ['--facing', facing] : []), entries).op;
    assert.ok(Math.abs(gap(op, [0.45, 0.4]) - 0.05) < 0.003, `${room} ${facing}: ${JSON.stringify(op)}`);
  }
  // its record's boxes where they reach further than the entry says; with none in the record, the entry's size
  const post = (solids) => [...nodes, { id: 'i-49', name: 'post', kind: 'eden:lamp_post@1', parent: 'i-5', ...put(-1, 1), ...(solids ? { solids } : {}) }];
  assert.ok(Math.abs(gap(said(post([[0, 500, 150, 100, 0]]), 'move', 'i-49', '--against', 'i-5', '--facing', 's').op, [0.15, 0.6]) - 0.05) < 0.003);
  assert.ok(Math.abs(gap(said(post(null), 'move', 'i-49', '--against', 'i-5').op, [0.15, 0.15]) - 0.05) < 0.003);
  assert.ok(Math.abs(gap(said(post([[0, 500, 150, 100, 0]]), 'move', 'i-49', '--against', 'i-6').op, [0.15, 0.15]) - 0.05) < 0.003, 'made anew');
  // from outdoors into the loft
  assert.equal(said([...nodes, seat('i-45', 'i-1', 100, 0)], 'move', 'i-45', '--near', 'i-42').op.in, 'i-7');
});

test('indoors: beside what hangs on a wall or stands on a table, on the floor of the room', () => {
  const nodes = inn.nodes(top('i-41', 'i-6', 0, 1), { id: 'i-46', name: 'cup', kind: 'eden:cup@1', parent: 'i-41', pos: [0, 740_000, 0], solids: [[0, 0, 40, 40, 0]] }, { id: 'i-47', name: 'picture', kind: 'eden:picture@1', parent: 'i-6', pos: [0, 1.6e6, -2.95e6], solids: [[0, 0, 300, 20, 0]] });
  for (const words of [['--near', 'i-46'], ['--near', 'i-47'], ['--against', 'i-47']]) {
    const { op } = said(nodes, 'place', 'eden:chair', ...words);
    assert.deepEqual([op.in, op.at[1]], ['i-6', 0], words.join(' '));
  }
});

// A house of one room at 0,0 of 200,0, turned by `deg` on the ground, a stool at 1,1 in it
const about = (deg) => { const h = (deg * Math.PI) / 360; return [Math.round(Math.cos(h) * Q), 0, Math.round(Math.sin(h) * Q), 0]; };
const cabin = (deg, outline = sq(-3, -3, 3, 3), ...more) => [
  { id: 'k-1', name: 'ground', kind: 'eden:ground@1', parent: null }, { id: 'k-2', name: 'cabin', kind: 'eden:building@1', parent: 'k-1', ...put(200, 0), rot: about(deg) }, { id: 'k-3', kind: 'eden:floor@1', parent: 'k-2', ...put(0, 0) },
  { id: 'k-4', name: 'Den', kind: 'eden:room@1', parent: 'k-3', ...put(0, 0), outline }, { id: 'k-5', name: 'stool', parent: 'k-4', ...put(1, 1), ...STOOL }, ...more,
];
/** The corners of an op's thing in its room's frame, m. */
const corners = (op, [hx, hz]) => { const a = ((op.yaw ?? 0) / 1000) * (Math.PI / 180); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [op.at[0] / 1000 + u * hx * Math.cos(a) + k * hz * Math.sin(a), op.at[2] / 1000 - u * hx * Math.sin(a) + k * hz * Math.cos(a)]); };

test('indoors: a house turned by any angle, a room of eight sides: a thing stands at the wall, its back to it, wholly in the room', () => {
  const half = { 'eden:chair': [0.22, 0.209], 'eden:table': [0.585, 0.385], 'eden:lamp_post': [0.15, 0.15] };
  const eight = Array.from({ length: 8 }, (_, k) => [3000 * Math.cos((k * Math.PI) / 4 + 0.2), 3000 * Math.sin((k * Math.PI) / 4 + 0.2)].map(Math.round));
  for (const outline of [sq(-3, -3, 3, 3), eight]) for (const deg of [0, 2, 10, 20, 30, 45, 90, 137]) for (const [kind, h] of Object.entries(half)) for (const words of [['--against', 'k-4'], ['--against', 'k-5'], ['--near', 'k-5'], ['--inside', 'k-4']]) {
    const { op } = said(cabin(deg, outline), 'place', kind, ...words), c = corners(op, h), what = `${kind} ${words.join(' ')} at ${deg}`;
    assert.equal(op.in, 'k-4', what);
    assert.ok(c.every((p) => inside(outline, p.map((v) => v * 1000))), `${what}: ${JSON.stringify(c)}`);
    if (words[1] !== 'k-4' || words[0] !== '--against') continue;
    const gaps = outline.map((a, i) => { const b = outline[(i + 1) % outline.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return c.map((p) => Math.abs((b[0] - a[0]) * (p[1] * 1000 - a[1]) - (b[1] - a[1]) * (p[0] * 1000 - a[0])) / L); });
    assert.ok(gaps.some((g) => g.filter((d) => Math.abs(d - 50) < 3).length === 2), `${what}: its back 5 cm from a wall: ${JSON.stringify(gaps.map((g) => g.map(Math.round)))}`);
  }
  // in the middle of a house with no walls to walk into: its own middle is no thing in the way
  const mid = said(cabin(0, undefined, { id: 'k-6', name: 'stool', parent: 'k-4', ...put(-0.6, 0), ...STOOL }, { id: 'k-7', name: 'stool', parent: 'k-4', ...put(0.6, 0), ...STOOL }), 'place', 'eden:lamp_post', '--between', 'k-6', 'k-7').op;
  assert.deepEqual([mid.in, mid.at], ['k-4', [0, 0, 0]]);
  // unturned, a thing stands square to its room; a thing by one on open ground turned by 8 degrees has its sides too
  assert.equal(said(cabin(30), 'place', 'eden:table', '--near', 'k-5').op.yaw, 0);
  assert.ok(said([...cabin(0), { id: 'k-6', name: 'bin', parent: 'k-1', ...put(230, 0), rot: about(8), ...STOOL }], 'place', 'eden:table', '--against', 'k-6').op.at);
});

test('--facing: the spot is free for the thing as it is turned, by a wall, by a thing and in a doorway; a compass point is the room\'s', () => {
  const long = { 'eden:shelf': [0.6, 0.15], 'eden:sofa': [0.95, 0.4] }, entries = { ...WORLD.entries };
  for (const [k, [x, z]] of Object.entries(long)) entries[k] = { kind: k, geometry: { bounds_mm: [x * 2000, 900, z * 2000] } };
  const run = (nodes, ...words) => {
    const r = requestOf(words), world = { ...WORLD, entries, nodes: nodes.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, ...(n.pos ? { at: n.pos.map((c) => Math.round(c / 1000)) } : {}) })), space: nodes };
    return resolve(r.req, r.relation, world);
  };
  const outline = sq(-3, -3, 3, 3), W = { n: 180, ne: 135, e: 90, se: 45, s: 0, sw: 315, w: 270, nw: 225 };
  let made = 0;
  for (const deg of [0, 30]) {
    const nodes = cabin(deg, outline, { id: 'k-6', name: 'post', parent: 'k-1', ...put(230, 0), ...STOOL }, { id: 'k-7', name: 'stool', parent: 'k-4', ...put(-2, 1), ...STOOL }), at = copySpace(nodes);
    for (const [kind, h] of Object.entries(long)) for (const to of [...Object.keys(W), 'k-5', 'k-7']) for (const rel of [['--against', 'k-4'], ['--against', 'k-5'], ['--near', 'k-5'], ['--between', 'k-5', 'k-7'], ['--inside', 'k-4'], ['--against', 'k-6'], ['--near', 'k-6'], ['--along', 'k-5', '--count', '1']]) {
      let got;
      try { got = run(nodes, 'place', kind, ...rel, '--facing', to); } catch (e) { assert.equal(e.code, 'place.no-room', e.message); continue; }
      made++;
      const [op] = got.ops, what = `${kind} ${rel.join(' ')} facing ${to} at ${deg}`, c = corners(op, h), room = !rel.includes('k-6');
      assert.equal(op.in, room ? 'k-4' : 'k-1', what);
      if (W[to] !== undefined) assert.equal(op.yaw, W[to] * 1000, what);
      else { const o = at.planOf(to).centre, p = at.pointOf(op.in, op.at), yaw = at.planOf(op.in).yaw + (op.yaw * Math.PI) / 180_000, L = Math.hypot(o[0] - p[0], o[1] - p[1]); assert.ok(L < 1e-6 || (Math.sin(yaw) * (o[0] - p[0]) + Math.cos(yaw) * (o[1] - p[1])) / L > 0.9999, `${what}: toward it`); }
      if (room) assert.ok(c.every((p) => inside(outline, p.map((v) => v * 1000))), `${what}: ${JSON.stringify(c)}`);
      const world = c.map((p) => at.pointOf(op.in, [p[0] * 1000, 0, p[1] * 1000]));
      for (const id of ['k-5', 'k-6', 'k-7']) { const o = at.planOf(id), ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => at.pointOf(id, [u * 200, 0, k * 200])); assert.ok(!overlap(world, ring), `${what}: not through ${o.id}`); }
    }
  }
  assert.ok(made > 250, `most of the 320 have a spot: ${made}`);
  // a thing moved within its room, and into another, faces as it is told there
  const moved = run(inn.nodes(seat('i-40', 'i-5', -2, 0)), 'move', 'i-40', '--near', 'i-9', '--facing', 'w').ops[0];
  assert.deepEqual([moved.in, moved.yaw], ['i-6', 270_000]);
  // between two storeys there is no gap
  assert.throws(() => run(inn.nodes(), 'place', 'eden:shelf', '--between', 'i-8', 'i-10'), (e) => e.code === 'relation-unknown' && /not on one floor/.test(e.message));
});

test('indoors: nothing through the thin wall between the arms of a U-shaped room', () => {
  // arms of 1.9 m either side of a wall 0.2 m thick, joined at the south
  const u = [[-2, -3], [-0.1, -3], [-0.1, 1], [0.1, 1], [0.1, -3], [2, -3], [2, 3], [-2, 3]].map((p) => p.map((v) => v * 1000));
  const nodes = cabin(0, u, { id: 'k-7', name: 'stool', parent: 'k-4', ...put(-1.2, -1), ...STOOL }, { id: 'k-8', name: 'stool', parent: 'k-4', ...put(1.2, -1), ...STOOL });
  assert.throws(() => said(nodes, 'place', 'eden:table', '--between', 'k-7', 'k-8'), { code: 'place.no-room' });
  const { op } = said(nodes, 'place', 'eden:lamp_post', '--near', 'k-7'), c = corners(op, [0.15, 0.15]).map((p) => p[0]);
  assert.ok(Math.max(...c) <= -0.1, `in its own arm: ${c}`);
  // a stool close to the wall, its own arm's near spots taken: farther off in its own arm, not beyond the wall
  const tight = cabin(0, u, { id: 'k-7', name: 'stool', parent: 'k-4', ...put(-0.35, -1), ...STOOL }, { id: 'k-8', name: 'crate', kind: 'eden:crate@1', parent: 'k-4', ...put(-0.35, -1), solids: [[-500, 0, 250, 600, 0], [0, 500, 250, 100, 0], [0, -500, 250, 100, 0]] });
  const far = corners(said(tight, 'place', 'eden:lamp_post', '--near', 'k-7').op, [0.15, 0.15]).map((p) => p[0]);
  assert.ok(Math.max(...far) <= -0.1, `in its own arm: ${far}`);
});

test('indoors: doorways and stairs are kept free, by --inside too; their rows are in the frame of the building', () => {
  // the floor is shifted by 1 m in its building: the door in the middle of the room's north wall is at 1, -3 in the building's frame.
  // A stair from its south-east corner up to the loft, whose floor is not shifted
  const house = (...more) => [
    { id: 'k-1', name: 'ground', kind: 'eden:ground@1', parent: null }, { id: 'k-2', name: 'cabin', kind: 'eden:building@1', parent: 'k-1', ...put(200, 0) },
    { id: 'k-3', kind: 'eden:floor@1', parent: 'k-2', ...put(1, 0), level: 0, stairs: [[1, 900, [[3500, 2500], [0, 2500]]]] }, { id: 'k-6', kind: 'eden:floor@1', parent: 'k-2', pos: [0, 3e6, 0], level: 1 },
    { id: 'k-4', name: 'Den', kind: 'eden:room@1', parent: 'k-3', ...put(0, 0), outline: sq(-3, -3, 3, 3), doors: [[1000, -3000, 0, 900]] }, { id: 'k-7', name: 'loft', kind: 'eden:room@1', parent: 'k-6', ...put(1, 0), outline: sq(-3, -3, 3, 3) }, ...more,
  ];
  const free = (at, h) => { // in the building's frame
    const hit = ([x0, z0, x1, z1]) => at[0] + h > x0 && at[0] - h < x1 && at[1] + h > z0 && at[1] - h < z1;
    return { door: !hit([0.55, -3.8, 1.45, -2.2]), foot: !hit([2.6, 1.6, 4.4, 3.4]), flight: !hit([0, 2.05, 3.5, 2.95]), head: !hit([-0.9, 1.6, 0.9, 3.4]) };
  };
  const all = { door: true, foot: true, flight: true }, stool = (id, parent, x, z) => ({ id, name: 'stool', parent, ...put(x, z), ...STOOL });
  for (const [nodes, words, room] of [
    [house(), ['--against', 'k-4'], 'k-4'], [house(), ['--against', 'k-7'], 'k-7'],
    [house(stool('k-8', 'k-4', 0, -2)), ['--near', 'k-8'], 'k-4'], [house(stool('k-8', 'k-4', 1.5, 1.4)), ['--near', 'k-8'], 'k-4'], [house(stool('k-8', 'k-7', -1, 1.4)), ['--against', 'k-8'], 'k-7'],
    // only the door's, the stair's and the middle's ground is left: --inside takes the middle
    [house(top('k-9', 'k-4', 0, 0)), ['--inside', 'k-4'], 'k-4'],
  ]) {
    const { op, at } = said(nodes, 'place', 'eden:lamp_post', ...words), got = free([at[0] - 200, at[1]], LAMP);
    assert.equal(op.in, room);
    if (room === 'k-4') assert.deepEqual({ ...got, head: undefined }, { ...all, head: undefined }, `${words.join(' ')}: ${at}`);
    else assert.deepEqual([got.flight, got.head], [true, true], `${words.join(' ')}: ${at}`); // upstairs, the opening over the flight and its head; no door is there
  }
  // filled but for the ground before the door: full
  assert.throws(() => said(house({ id: 'k-9', name: 'bales', kind: 'eden:crate@1', parent: 'k-4', ...put(0, 0), solids: [[0, 350, 2950, 2600, 0], [-1700, -2400, 1250, 600, 0], [1700, -2400, 1250, 600, 0]] }), 'place', 'eden:lamp_post', '--inside', 'k-4'), (e) => e.code === 'place.no-room' && /Den \(k-4\)/.test(e.message));
});

test('a fence by a thing: its own side first, the far side only when there is no other', () => {
  // walled north and south, two pegs close by west: the nearest spots free are 0.3 m off, east over the fence and west past the pegs
  const close = { id: 'i-31', name: 'ring', kind: 'eden:crate@1', parent: 'i-1', ...put(110, 0), solids: [[-165, 350, 435, 100, 0], [-165, -350, 435, 100, 0], [-400, 120, 20, 20, 0], [-400, -120, 20, 20, 0]] };
  const s = spot({ near: 'i-15' }, inn(close));
  assert.ok(s.at[0] < 110.28, `west of the fence: ${s.at}`);
  const wall = { ...close, solids: [[-1700, 0, 1400, 4000, 0], [0, 2300, 270, 2000, 0], [0, -2300, 270, 2000, 0]] };
  assert.ok(spot({ near: 'i-15' }, inn(wall)).at[0] > 110.36, 'beyond it when nothing else is free');
});

// soulsimulation/soulsimulation#11650: a bedroom 2.2 m wide with its bunk across from the door and a dresser beside it. Nobody stops in a
// doorway's clearance, so the world has a Soul stand for the bunk north of it, where the bunk's record says nothing: at (-2.32, -2.31) and
// (-2.37, -2.25) in two worlds. A lamp chosen there was refused (`edit.free-place-blocked`), though the check had said yes.
test('#11650: a spot inside a room is never over the place a Soul gets into a bed from, also where the world moved that out of a doorway', () => {
  const entries = { ...WORLD.entries, ...Object.fromEntries(['rest/bunk', 'storage/dresser'].map(kindOf).map((e) => [e.kind, e])) }, turned = { rot: [0, 0, Q, 0] };
  const thing = (id, name, x, z, more) => ({ id, name, kind: `eden:${name}@1`, parent: 'r-4', ...put(x, z), solids: [[0, 0, ...[0, 2].map((k) => entries[`eden:${name}`].geometry.bounds_mm[k] / 2), 0]], ...more });
  const lampIn = (north) => relationSpots({ inside: 'r-4' }, { kind: 'eden:lamp_post' }, { entries, ground: 'g-1', space: copySpace([
    { id: 'g-1', kind: 'eden:ground@1', parent: null }, { id: 'b-2', kind: 'eden:building@1', parent: 'g-1', ...put(0, 0) }, { id: 'f-3', kind: 'eden:floor@1', parent: 'b-2', ...put(0, 0) },
    { id: 'r-4', name: 'bedroom', kind: 'eden:room@1', parent: 'f-3', ...put(0, 0), outline: sq(-3.78, north, -1.55, -0.06), doors: [[-1490, -1445, 90000, 1200]] },
    thing('t-5', 'bunk', -3.235, -1.42), thing('t-6', 'dresser', -2.075, -0.352, turned),
  ]) })[0].at;
  assert.throws(() => lampIn(-2.78), (e) => e.code === 'place.blocks-stand' && e.blocks.some((b) => b.id === 't-5'));
  const lamp = lampIn(-3.78); // with a metre more there is room for both
  for (const stand of [[-2.32, -2.31], [-2.37, -2.25]]) assert.ok(Math.max(...[0, 1].map((k) => Math.abs(lamp[k] - stand[k]))) >= 0.15 + 0.34, `the lamp at ${lamp} is over ${stand}`);
});
