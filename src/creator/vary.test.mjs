// Many things changed in one edit, each a little differently (soulsimulation/soulsimulation#11536).
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornersOf, glowOf, litterCommand, movedOf, sendVaried, toppled, varyOps, varyRefusal } from './vary.mjs';
import { conj, qmul, rot, unit } from './named.mjs';
import { selectRefusal, VARY_LATER } from './things.mjs';
import { worldVerbOf } from './souls-god.mjs';

const Q = 2 ** 30, UP = [Q, 0, 0, 0], F_TINT = 145, F_SCALE = 23;
const pose = (x, z, more = {}) => ({ frame: 'g', at: [x * 1e6, 0, z * 1e6], orientation: UP, support: { which: 1, node: 'g', height: 0 }, ...more });
const thing = (id, kind, x, z, more = {}) => ({ id, kind: `${kind}@1`, parent: 'g', fields: {}, pose: pose(x, z), ...more });
const world = (...more) => [{ id: 'w', kind: 'eden:world@1', parent: null, fields: {} }, { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: {} }, ...more];
const box = (w, h, d) => ({ geometry: { bounds_mm: [w, h, d] } });
const KINDS = { 'eden:lamp_post': box(400, 4330, 400), 'eden:crate': box(1000, 1000, 1000), 'eden:bench': box(1600, 871, 548), 'eden:tree': box(5500, 6900, 4400), 'eden:rug': box(2000, 20, 1500) };
const entryOf = (kind) => KINDS[kind.split('@')[0]] ?? null;
const row = (n, kind = 'eden:lamp_post') => Array.from({ length: n }, (_, k) => thing(`l${k}`, kind, k * 5, 0)), ids = (n) => Array.from({ length: n }, (_, k) => `l${k}`);
const tilt = (q) => (Math.acos(Math.min(1, rot(unit(q), [0, 1, 0])[1])) * 180) / Math.PI;
const topOf = (q) => { const [x, , z] = rot(unit(q), [0, 1, 0]); return [x, z]; };
/** The lowest point of a box of `kind` as the op leaves it, mm over its parent. */
const lowest = (o, kind) => Math.min(...cornersOf(KINDS[kind]).points.map((p) => rot(unit(o.orientation), p)[1])) + o.atUm[1] / 1000;

test('--lean: each its own way and by its own part of it, never more than was said; the same seed the same, another another', () => {
  const nodes = world(...row(20)), a = varyOps(nodes, ids(20), { lean: 10 }, { entryOf, ground: 'g', lift: () => 0 }), t = a.ops.map((o) => tilt(o.orientation));
  assert.equal(a.ops.length, 20);
  assert.ok(t.every((d) => d > 3 && d <= 10.001), t.join(' '));
  assert.equal(new Set(t.map((d) => d.toFixed(3))).size, 20, 'no two alike');
  assert.deepEqual([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => a.ops.some((o) => { const [tx, tz] = topOf(o.orientation); return tx * x + tz * z > 0; })), [true, true, true, true], 'to all sides');
  assert.deepEqual(varyOps(nodes, ids(20), { lean: '10', seed: '1' }, { entryOf, ground: 'g', lift: () => 0 }).ops, a.ops);
  assert.notDeepEqual(varyOps(nodes, ids(20), { lean: 10, seed: 'b' }, { entryOf, ground: 'g', lift: () => 0 }).ops, a.ops);
  // the same seed with a smaller number: the same ways, milder
  const half = varyOps(nodes, ids(20), { lean: 5 }, { entryOf, ground: 'g', lift: () => 0 });
  half.ops.forEach((o, k) => { const [p, q] = [topOf(o.orientation), topOf(a.ops[k].orientation)]; assert.ok(Math.abs(Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0])) < 1e-4); assert.ok(Math.abs(tilt(o.orientation) * 2 - t[k]) < 1e-3); });
  assert.deepEqual(a.varied, { seed: '1', leaned: 20 });
  assert.ok(a.ops.every((o) => o.support.node === 'g' && o.orientation.find((c) => c !== 0) > 0), 'rests as it did, in the pose\'s sign');
});

test('--toward: all about one way, in a building turned on the ground too; --lean 0 sets straight and keeps the facing', () => {
  const room = { id: 'h', kind: 'eden:place@1', parent: 'g', fields: {}, pose: pose(0, 0, { orientation: [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0] }) };
  const nodes = world(room, ...row(6), { ...thing('in', 'eden:crate', 1, 1), parent: 'h', pose: pose(1, 1, { frame: 'h', support: { which: 1, node: 'h', height: 0 } }) });
  const a = varyOps(nodes, [...ids(6), 'in'], { lean: 8, toward: '1,0' }, { entryOf, ground: 'g' });
  for (const o of a.ops) {
    const [x, , z] = o.node === 'in' ? rot(unit(room.pose.orientation), rot(unit(o.orientation), [0, 1, 0])) : rot(unit(o.orientation), [0, 1, 0]);
    assert.ok(x > 0 && Math.abs(Math.atan2(z, x)) <= Math.PI / 6 + 1e-6, `${o.node} goes towards +x, ${x} ${z}`);
  }
  const yaw = [Math.cos(0.4), 0, Math.sin(0.4), 0], lean = [Math.cos(0.05), Math.sin(0.05), 0, 0];
  const bent = world(thing('b', 'eden:bench', 0, 0, { pose: pose(0, 0, { orientation: qmul(lean, yaw).map((c) => Math.round(c * Q)) }) }));
  const [o] = varyOps(bent, ['b'], { lean: 0 }, { entryOf, ground: 'g' }).ops, back = qmul(conj(unit(yaw)), unit(o.orientation));
  assert.ok(tilt(o.orientation) < 1e-3 && Math.abs(back[2]) < 1e-6);
});

test('--fall: that part of them lies, resting on the ground; a smaller part is fewer of the same; a broad one over a side', () => {
  const nodes = world(...row(20)), fell = (w) => varyOps(nodes, ids(20), w, { entryOf, ground: 'g' }).ops.filter((o) => tilt(o.orientation) > 45);
  const many = fell({ fall: 0.3 }), few = fell({ fall: 0.1 });
  assert.equal(many.length, 6); assert.equal(few.length, 2);
  assert.ok(few.every((o) => many.some((m) => m.node === o.node)));
  for (const kind of ['eden:lamp_post', 'eden:crate', 'eden:bench']) {
    const at = world(...row(8, kind)), ops = varyOps(at, ids(8), { fall: 1 }, { entryOf, ground: 'g' }).ops;
    assert.equal(ops.length, 8);
    for (const o of ops) assert.ok(Math.abs(lowest(o, kind)) < 2, `${kind} ${o.node}: ${lowest(o, kind)} mm`);
    if (kind === 'eden:crate') for (const o of ops) assert.ok(Math.abs(tilt(o.orientation) - 90) < 0.01, 'on its side');
  }
  // a crown gives way: the root stays where it was
  const [tree] = varyOps(world(thing('l0', 'eden:tree', 3, 4)), ['l0'], { fall: 1 }, { entryOf, ground: 'g' }).ops;
  assert.deepEqual(tree.atUm, [3e6, 0, 4e6]); assert.ok(tilt(tree.orientation) >= 76);
  // up again: at the height it stood
  const lying = varyOps(world(...row(1, 'eden:crate')), ['l0'], { fall: 1 }, { entryOf, ground: 'g' }).ops[0];
  assert.ok(lying.atUm[1] > 0);
  const up = varyOps(world(thing('l0', 'eden:crate', 0, 0, { pose: pose(0, 0, { at: lying.atUm, orientation: lying.orientation }) })), ['l0'], { lean: 0 }, { entryOf, ground: 'g' });
  assert.ok(Math.abs(up.ops[0].atUm[1]) <= 1000, `${up.ops[0].atUm[1]}`); assert.deepEqual(up.varied, { seed: '1', straightened: 1 });
});

test('toppled: over the edge of its foot, and on until its middle lies between two points', () => {
  const c = cornersOf(box(1000, 2000, 1000)), t = toppled(c, [1, 0]);
  assert.ok(Math.abs(t.angle - Math.PI / 2) < 1e-9 && Math.abs(t.up - 500) < 1e-6 && Math.abs(t.along - 500) < 1e-6);
  assert.equal(cornersOf({}, {}), null);
  assert.equal(cornersOf({}, { 12: [[0, 0, 200, 200, 0, 0, 4330]] }).points.length, 8, 'the node\'s own boxes where its kind has no measures');
});

test('the ground under it: a moved one stands on it with its whole foot, a fallen one lies along the slope', () => {
  const lift = (x) => Math.round(x * 0.2), nodes = world(thing('l0', 'eden:lamp_post', 10, 0, { pose: { ...pose(10, 0), at: [10e6, 2e6, 0] } }));
  const [m] = varyOps(nodes, ['l0'], { shift: 2 }, { entryOf, ground: 'g', lift }).ops;
  assert.ok(Math.abs(m.atUm[1] - lift(m.atUm[0]) + 200e3 * 0.2) < 2 && Math.hypot(m.atUm[0] - 10e6, m.atUm[2]) <= 2e6);
  const [f] = varyOps(nodes, ['l0'], { fall: 1, toward: '-1,0' }, { entryOf, ground: 'g', lift }).ops;
  assert.ok(tilt(f.orientation) > 95, 'downhill: past the level');
});

test('no foot is left in the air, whatever is asked, on level ground, a slope and a floor; a wide one hardly leans, and it is said', () => {
  const kinds = { 'eden:lamp_post': 5, 'eden:crate': 3, 'eden:bench': 3, 'eden:bin': 3 }, of = (kind) => (kind.startsWith('eden:bin') ? box(500, 900, 500) : entryOf(kind));
  const nodes = world(...Object.keys(kinds).flatMap((kind, k) => Array.from({ length: 12 }, (_, n) => thing(`${k}-${n}`, kind, n * 5, k * 5)))), all = nodes.slice(2).map((n) => n.id);
  for (const lift of [() => 0, (x, z) => Math.round(x * 0.06 + z * 0.03), undefined]) {
    const on = lift ?? (() => 0), put = nodes.map((n) => (n.pose ? { ...n, pose: { ...n.pose, at: [n.pose.at[0], on(n.pose.at[0], n.pose.at[2]), n.pose.at[2]] } } : n));
    const out = varyOps(put, all, { lean: 12, turn: 30, shift: 0.5 }, { entryOf: of, ground: 'g', ...(lift ? { lift } : {}) }), wideMost = {};
    for (const o of out.ops) {
      const n = put.find((x) => x.id === o.node), c = cornersOf(of(n.kind)), short = n.kind.split('@')[0];
      for (const p of c.points.filter((q) => q[1] === 0)) { const [x, y, z] = rot(unit(o.orientation), p).map((v) => v * 1000), free = o.atUm[1] + y - on(o.atUm[0] + x, o.atUm[2] + z); assert.ok(free <= 30_001, `${short} ${free}`); }
      wideMost[short] = Math.max(wideMost[short] ?? 0, tilt(o.orientation));
    }
    assert.ok(wideMost['eden:lamp_post'] > (lift ? 9 : 6) && wideMost['eden:bin'] < 7 && wideMost['eden:bench'] < 7 && wideMost['eden:crate'] < 4, JSON.stringify(wideMost));
    assert.match(out.says, /wide on their feet, so they lean only a little, \d+/); assert.ok(out.varied.lean_a_little > 20);
    // straight again: it stands as high as it did
    const bent = put.map((n) => { const o = out.ops.find((x) => x.node === n.id); return o ? { ...n, pose: { ...n.pose, at: o.atUm, orientation: o.orientation } } : n; });
    const same = varyOps(put, all, { lean: 12 }, { entryOf: of, ground: 'g', ...(lift ? { lift } : {}) }).ops, there = put.map((n) => { const o = same.find((x) => x.node === n.id); return o ? { ...n, pose: { ...n.pose, at: o.atUm, orientation: o.orientation } } : n; });
    for (const o of varyOps(there, all, { lean: 0 }, { entryOf: of, ground: 'g', ...(lift ? { lift } : {}) }).ops) { const n = put.find((x) => x.id === o.node), down = n.pose.at[1] - o.atUm[1]; assert.ok(tilt(o.orientation) < 0.01 && down > -2 && down <= (lift && lift(1e6, 0) ? 90e3 : 2), `${n.kind} ${down}`); }
    assert.equal(varyOps(bent, all, { lean: 12 }, { entryOf: of, ground: 'g', ...(lift ? { lift } : {}) }).code, 'select.nothing', 'asked again, nothing sinks deeper');
  }
  const steep = (x) => Math.round(x * 0.5), [post, seat] = [thing('p', 'eden:lamp_post', 0, 0), thing('s', 'eden:bench', 0, 0)];
  assert.deepEqual(varyOps(world(post, seat), ['p', 's'], { lean: 5 }, { entryOf: of, ground: 'g', lift: steep }).varied.not_moved, { 'on ground too steep to stand on': 1 });
});

test('on a slope: what the words say nothing of keeps its stand, and one that leaned stands straight again just as it stood', () => {
  const lift = (x) => Math.round(x * 0.08), of = (kind) => (kind.startsWith('eden:rug') ? box(3000, 60, 2000) : entryOf(kind));
  const nodes = world(...['eden:lamp_post', 'eden:bench', 'eden:crate', 'eden:rug'].map((kind, k) => thing(`s${k}`, kind, k * 5, 0, { pose: { ...pose(k * 5, 0), at: [k * 5e6, lift(k * 5e6), 0] } }))), all = ['s0', 's1', 's2', 's3'], o = { entryOf: of, ground: 'g', lift };
  assert.equal(varyOps(nodes, all, { lean: 0 }, o).code, 'select.nothing', 'nothing leaned');
  const fell = varyOps(nodes, all, { fall: 0.3 }, o);
  assert.deepEqual([fell.ops.filter((x) => x.op === 'move').length, fell.varied.fell], [1, 1], 'the others stay where they are');
  const leant = varyOps(nodes, all, { lean: 9 }, o);
  assert.deepEqual([leant.varied.leaned, leant.varied.not_moved], [3, { 'lying flat': 1 }], 'a rug is not let down into the slope');
  const bent = nodes.map((n) => { const m = leant.ops.find((x) => x.node === n.id); return m ? { ...n, pose: { ...n.pose, at: m.atUm, orientation: m.orientation } } : n; });
  const back = varyOps(bent, all, { lean: 0 }, o).ops;
  assert.equal(back.length, 3);
  for (const m of back) { assert.ok(tilt(m.orientation) < 0.01); assert.ok(Math.abs(m.atUm[1] - nodes.find((n) => n.id === m.node).pose.at[1]) <= 2, m.node); }
});

test('on a step or a stage: turned, shifted or leaning, it stays up there', () => {
  const up = (y) => world(thing('p', 'eden:lamp_post', 0, 0, { pose: { ...pose(0, 0), at: [0, y, 0] } })), o = { entryOf, ground: 'g', lift: () => 0 };
  for (const y of [100e3, 270e3]) {
    for (const w of [{ turn: 20 }, { shift: 1 }, { lean: 12 }]) assert.equal(varyOps(up(y), ['p'], w, o).ops[0].atUm[1], y, `${y} ${JSON.stringify(w)}`);
  }
});

test('what is not moved is counted by why, and is coloured all the same', () => {
  const nodes = world(...row(2), thing('house', 'eden:house', 0, 20), thing('door', 'eden:garden_gate', 5, 20), thing('t', 'eden:crate', 9, 20), thing('cup', 'eden:crate', 9, 20, { parent: 't', pose: pose(0, 0, { frame: 't', support: { which: 1, node: 't', height: 0 } }) }),
    thing('path', 'eden:footpath', 0, 0, { fields: { 11: [[0, 0], [1, 0], [1, 1]] } }), thing('s', 'eden:crate', 0, 0, { pose: pose(0, 0, { slot: 3 }) }), thing('pic', 'eden:picture', 0, 0, { pose: pose(0, 0, { at: [0, 1.5e6, 0] }) }));
  const all = [...ids(2), 'house', 'door', 't', 'path', 's', 'pic'], out = varyOps(nodes, all, { lean: 5, colors: '#ff0000,#00ff00' }, { entryOf, ground: 'g', building: (id) => id === 'house' });
  assert.deepEqual(out.ops.filter((o) => o.op === 'move').map((o) => o.node), ids(2));
  assert.equal(out.ops.filter((o) => o.op === 'set').length, all.length);
  assert.deepEqual(out.varied, { seed: '1', leaned: 2, coloured: 8, not_moved: { buildings: 1, 'doors, windows, stairs and decks': 1, 'holding other things': 1, 'areas and paths': 1, 'in a place of another thing': 1, 'hung up': 1 } });
  assert.equal(out.says, 'leaned 2, coloured 8 (seed 1); not moved: buildings 1, doors, windows, stairs and decks 1, holding other things 1, areas and paths 1, in a place of another thing 1, hung up 1');
  assert.equal(varyOps(world(thing('l0', 'eden:floor_lamp', 0, 0)), ['l0'], { lean: 5 }, { ground: 'g' }).varied.leaned, 1, 'a lamp for a floor is no floor');
  const none = varyOps(nodes, ['house'], { lean: 5 }, { entryOf, ground: 'g', building: () => true });
  assert.equal(none.code, 'select.nothing'); assert.match(none.detail, /not moved: buildings 1/);
});

test('soulsimulation/soulsimulation#11544: what keeps its size is said so, with why, not as `not moved`', () => {
  const nodes = world(...row(1), thing('house', 'eden:house', 0, 20), thing('door', 'eden:garden_gate', 5, 20)), o = { entryOf, ground: 'g', building: (id) => id === 'house' };
  assert.equal(varyOps(nodes, ['door'], { size: 2 }, o).detail, 'none of the 1 is changed by that; not made larger or smaller: doors, windows, stairs and decks 1 (they are made to fit the bodies that use them and the wall or floor they belong to). Nothing changed');
  const some = varyOps(nodes, ['l0', 'house'], { size: 2 }, o);
  assert.deepEqual(some.varied, { seed: '1', resized: 1, not_resized: { buildings: 1 } });
  assert.equal(some.says, 'resized 1 (seed 1); not made larger or smaller: buildings 1 (the rooms and what stands in them keep theirs)');
  assert.match(varyOps(nodes, ['door'], { size: 2, turn: 5 }, o).detail, /; not moved, nor made larger or smaller: doors/);
});

test('--colors and --shade: each one of them, a part by its name, darker by its own draw; colours it has are kept', () => {
  const nodes = world(...row(30)), c = varyOps(nodes, ids(30), { colors: '#ff0000,#00ff00,#0000ff' }, { entryOf });
  assert.deepEqual([...new Set(c.ops.map((o) => o.value[0][1]))].sort((a, b) => a - b), [0xff, 0xff00, 0xff0000]);
  assert.deepEqual(varyOps(nodes, ['l0'], { colors: '#102030', part: 'part:door' }, { entryOf }).ops[0].value, [['part:door', 0x102030]]);
  assert.deepEqual(varyOps(nodes, ['l0'], { colors: '#102030' }, { entryOf, rowsFor: (k, rgb) => [['part:a', rgb], ['part:b', 1]] }).ops[0].value, [['part:a', 0x102030], ['part:b', 1]]);
  const painted = world(thing('l0', 'eden:crate', 0, 0, { fields: { [F_TINT]: [['part:lid', 0x804020]] } }));
  assert.deepEqual(varyOps(painted, ['l0'], { shade: '0.5' }, { entryOf }).ops[0].value, [['tint:whole', 0x808080], ['part:lid', 0x804020]], 'the page darkens every part by the whole one\'s: the part is not made darker too');
  const s = varyOps(nodes, ids(30), { shade: '0.6..0.9' }, { entryOf }).ops.map((o) => (o.value[0][1] & 255) / 255);
  assert.ok(Math.min(...s) >= 0.598 && Math.max(...s) <= 0.902 && new Set(s).size > 10);
});

test('--size: its own number, boxes, places and floors as large, from what it is now; what holds others keeps its size', () => {
  const fields = { 12: [[0, 0, 800, 274, 0, 0, 871, 3]], 13: [[1, -400, 465, 20, 90000, 1]], 14: [[400, [[-100, 50], [100, 50]]]] };
  const nodes = world(thing('l0', 'eden:bench', 1, 2, { fields })), out = varyOps(nodes, ['l0'], { size: '0.5' }, { entryOf, ground: 'g' });
  const by = Object.fromEntries(out.ops.map((o) => [o.field, o.value]));
  assert.deepEqual(by, { 12: [[0, 0, 400, 137, 0, 0, 436, 3]], 13: [[1, -200, 233, 10, 90000, 1]], 14: [[200, [[-50, 25], [50, 25]]]], 23: 500000 });
  assert.deepEqual(out.varied, { seed: '1', resized: 1 });
  assert.deepEqual(out.things.map((t) => t.id), ['l0'], 'the one the world may name: in use, or in the way once it is larger');
  // back to its own size from the half: of its kind, not of what it is
  const half = world(thing('l0', 'eden:bench', 1, 2, { fields: { 12: by[12], 23: 500000 } }));
  assert.deepEqual(varyOps(half, ['l0'], { size: 1 }, { entryOf, ground: 'g' }).ops.map((o) => [o.field, o.value]), [[23, 1e6], [12, [[0, 0, 800, 274, 0, 0, 872, 3]]]]);
  assert.equal(varyOps(half, ['l0'], { size: '0.5' }, { entryOf, ground: 'g' }).code, 'select.nothing');
  const many = varyOps(world(...row(20)), ids(20), { size: '0.6..0.8' }, { entryOf, ground: 'g' }).ops.map((o) => o.value / 1e6);
  assert.ok(many.every((v) => v >= 0.6 && v <= 0.8) && new Set(many).size > 10);
  // a large one falls as it is then: it rests on the ground
  const [, fell] = varyOps(world(thing('l0', 'eden:crate', 0, 0)), ['l0'], { size: 2, fall: 1 }, { entryOf, ground: 'g' }).ops;
  assert.ok(Math.abs(fell.atUm[1] - 1e6) < 2000, `${fell.atUm[1]}`);
  // one that lies is made larger or smaller where it lies, and rests on the ground again
  const [lay] = varyOps(world(thing('l0', 'eden:lamp_post', 0, 0)), ['l0'], { fall: 1 }, { entryOf, ground: 'g' }).ops;
  const lying = thing('l0', 'eden:lamp_post', 0, 0, { pose: pose(0, 0, { at: lay.atUm, orientation: lay.orientation }) }), again = varyOps(world(lying), ['l0'], { size: 2 }, { entryOf, ground: 'g' }).ops.find((o) => o.op === 'move');
  const low = Math.min(...cornersOf(KINDS['eden:lamp_post'], {}, 2).points.map((p) => rot(unit(again.orientation), p)[1])) + again.atUm[1] / 1000;
  assert.ok(Math.abs(low) < 2, `${low}`);
  const held = world(thing('t', 'eden:crate', 0, 0), thing('cup', 'eden:crate', 0, 0, { parent: 't', pose: pose(0, 0, { frame: 't', slot: 1 }) }));
  assert.deepEqual(varyOps(held, ['t'], { size: 2 }, { entryOf, ground: 'g' }).code, 'select.nothing');
  assert.equal(varyOps(held, ['cup'], { size: 2 }, { entryOf, ground: 'g' }).varied.resized, 1, 'a cup in its place is made larger there');
});

test('--worn and --overgrown: each by its own draw, one keeps the other, 0 of both is none; buildings too', () => {
  const nodes = world(...row(20), thing('w0', 'eden:bench', 5, 5, { fields: { 175: [40, 10] } })), set = (w, which) => varyOps(nodes, which, w, { entryOf, ground: 'g', building: () => true });
  const out = set({ worn: '30..60' }, ids(20)), worn = out.ops.map((o) => o.value[0]);
  assert.ok(out.ops.every((o) => o.field === 175 && o.value[1] === 0) && worn.every((v) => Number.isInteger(v) && v >= 30 && v <= 60) && new Set(worn).size > 8, `${worn}`);
  assert.deepEqual(out.varied, { seed: '1', weathered: 20 });
  assert.deepEqual(set({ overgrown: 80 }, ['w0']).ops[0].value, [40, 80]);
  assert.deepEqual(set({ worn: 0, overgrown: 0 }, ['w0']).ops[0].value, []);
  assert.equal(set({ worn: 40 }, ['w0']).code, 'select.nothing');
});

test('--size of one that leans: its foot stays on the ground, twice as large and back', () => {
  const lift = (x) => Math.round(x * 0.05), put = world(thing('l0', 'eden:lamp_post', 0, 0)), leant = (nodes, w) => { const [o] = varyOps(nodes, ['l0'], w, { entryOf, ground: 'g', lift }).ops.filter((x) => x.op === 'move'); return o; };
  const at = (o, size) => thing('l0', 'eden:lamp_post', 0, 0, { fields: size ? { [F_SCALE]: size * 1e6 } : {}, pose: pose(0, 0, { at: o.atUm, orientation: o.orientation }) });
  const free = (o, size) => Math.max(...cornersOf(entryOf('eden:lamp_post@1'), {}, size).points.filter((q) => q[1] === 0).map((p) => { const [x, y] = rot(unit(o.orientation), p).map((v) => v * 1000); return o.atUm[1] + y - lift(o.atUm[0] + x); }));
  const once = leant(put, { lean: 12 }), large = leant(world(at(once)), { size: '2' }), back = leant(world(at(large, 2)), { size: '1' });
  for (const [o, size] of [[once, 1], [large, 2], [back, 1]]) assert.ok(Math.abs(free(o, size)) < 1000, String(free(o, size)));
  assert.ok(Math.abs(back.atUm[1] - once.atUm[1]) < 3);
});

test('sendVaried: what the world refuses falls another way, then leans, then stays; another refusal is the answer', async () => {
  const nodes = world(...row(4)), ops = (calm) => varyOps(nodes, ids(4), { fall: 1, lean: 4 }, { entryOf, ground: 'g', calm }).ops, one = (calm) => ops(calm).find((o) => o.node === 'l2');
  const [a, b, c] = [{}, { l2: 1 }, { l2: 2 }].map(one);
  assert.ok(topOf(a.orientation)[0] * topOf(b.orientation)[0] < 0, 'the other way');
  assert.ok(tilt(c.orientation) <= 4 && tilt(c.orientation) > 0); assert.equal(one({ l2: 3 }), undefined);
  const some = (calm) => varyOps(nodes, ids(4), { fall: 0.25, lean: 4 }, { entryOf, ground: 'g', calm }).ops.filter((o) => tilt(o.orientation) > 45).map((o) => o.node), [first] = some({});
  assert.equal(some({ [first]: 2 }).length, 1); assert.notEqual(some({ [first]: 2 })[0], first, 'another falls for it');
  assert.deepEqual(varyOps(nodes, ids(4), { lean: 4 }, { entryOf, ground: 'g', calm: { l1: 1, l2: 1 }, why: { l1: 'edit.in-use', l2: 'edit.overlaps-thing' } }).varied.not_moved, { 'in use': 1, 'no room for it': 1 });
  const sent = [], said = await sendVaried(async (more) => { sent.push(more.calm?.l2 ?? 0); return sent.length < 4 ? { ok: false, code: 'edit.overlaps-thing', thing: 'l2' } : { ok: true }; });
  assert.deepEqual(sent, [0, 1, 2, 3]); assert.equal(said.ok, true);
  const no = await sendVaried(async () => ({ ok: false, code: 'select.how-many', expect: '4-abc' }));
  assert.equal(no.code, 'select.how-many');
  let k = 0;
  assert.equal((await sendVaried(async () => (k++ ? { ok: false, code: 'select.nothing' } : { ok: false, code: 'edit.in-use', thing: 'l1' }))).code, 'edit.in-use', 'the only one, and in use: said so');
  let n = 0;
  assert.equal((await sendVaried(async () => { n++; return { ok: false, code: 'edit.in-use', thing: 'l1' }; })).code, 'edit.in-use'); assert.equal(n, 4);
  n = 0;
  assert.equal((await sendVaried(async () => { n++; return { ok: false, code: 'edit.in-use', thing: 'l1', edits: 1 }; })).edits, 1); assert.equal(n, 1, 'part of it is made: never sent again whole');
});

test('what lies flat stays flat: a rug, a lawn and a court are counted, and turned all the same', () => {
  const nodes = world(thing('rug', 'eden:rug', 0, 0), thing('l0', 'eden:lamp_post', 5, 0)), a = varyOps(nodes, ['rug', 'l0'], { lean: 10 }, { entryOf, ground: 'g' });
  assert.deepEqual(a.ops.map((o) => o.node), ['l0']); assert.deepEqual(a.varied, { seed: '1', leaned: 1, not_moved: { 'lying flat': 1 } });
  const b = varyOps(nodes, ['rug'], { lean: 10, turn: 20 }, { entryOf, ground: 'g' });
  assert.ok(tilt(b.ops[0].orientation) < 1e-3); assert.deepEqual(b.varied, { seed: '1', turned: 1 });
});

test('the answer counts what the edit does: nothing for one that stays as it was, and why', () => {
  const nodes = world(...row(3)), first = varyOps(nodes, ids(3), { lean: 8 }, { entryOf, ground: 'g' });
  const now = nodes.map((n) => { const o = first.ops.find((x) => x.node === n.id); return o ? { ...n, pose: { ...n.pose, at: o.atUm, orientation: o.orientation } } : n; });
  assert.deepEqual(varyOps(now, ids(3), { lean: 8, shade: '0.5' }, { entryOf, ground: 'g' }).varied, { seed: '1', shaded: 3 }, 'they lean so already');
  const flat = world(...row(2), thing('rug', 'eden:rug', 20, 0)), all = [...ids(2), 'rug'];
  assert.deepEqual(varyOps(flat, all, { fall: 1 }, { entryOf, ground: 'g', calm: { l1: 2 }, why: { l1: 'edit.would-bury' } }).varied, { seed: '1', fell: 1, not_moved: { 'too low to fall': 1, 'somebody stands there': 1 } });
});

test('seats that fell and tables no longer level are said', () => {
  const its = { 'eden:bench': { ...KINDS['eden:bench'], slots: { left: { admits: 'body', posture: 'sit' } } }, 'eden:table': { ...box(1170, 735, 770), points: { top: { role: 'contact', at_mm: [0, 750, 0] } } } }, of = (k) => its[k.split('@')[0]] ?? entryOf(k);
  const nodes = world(thing('b', 'eden:bench', 0, 0), thing('t', 'eden:table', 5, 0));
  const fell = varyOps(nodes, ['b'], { fall: 1 }, { entryOf: of, ground: 'g' }), leans = varyOps(nodes, ['b', 't'], { lean: 5 }, { entryOf: of, ground: 'g' });
  assert.equal(fell.varied.seats_fell, 1); assert.match(fell.says, /seats and beds among what fell 1/);
  assert.equal(leans.varied.tops_not_level, 1); assert.equal(leans.varied.seats_fell, undefined); assert.match(leans.says, /on which nothing can be put down, 1/);
});

test('movedOf: the one it moves, by its id or where somebody is; never one it only colours', () => {
  const f = 'abcdef01-7', things = [{ id: 'abcdef01-20', in: f, at: [0, 0] }, { id: 'abcdef01-21', in: f, at: [4, 0] }], asked = [], spotOf = (d) => { asked.push(d); return things[1].at; };
  assert.equal(movedOf({ code: 'edit.in-use', detail: 'Soul abcdef01-3 is in abcdef01-20; fix: leave it' }, things, spotOf), 'abcdef01-20'); assert.equal(asked.length, 0);
  assert.equal(movedOf({ code: 'edit.free-place-blocked', detail: `slot 2 of the bench abcdef01-30 is free, and this edit would cover its stand point (3.90, 0.10) m on ${f}: a Soul` }, things, spotOf), 'abcdef01-21', 'the bench stays: it is not the one');
  assert.equal(movedOf({ code: 'edit.would-bury', detail: `would bury Soul abcdef01-3 where it stands, on node ${f} at (3.90, -0.10) m; fix: keep` }, things, spotOf), 'abcdef01-21');
  assert.match(asked.at(-1), /stand point \(3\.90, -0\.10\) m on abcdef01-7;/);
  assert.equal(movedOf({ code: 'edit.would-cut-off', detail: `would leave Soul abcdef01-3 no way out, on node ${f} at (3.90, 0.10) m` }, things, spotOf), null);
});

test('sendVaried: a refusal that is not about one thing\'s room is the answer, named or not', async () => {
  for (const code of ['edit.claimed', 'edit.outside-claim', 'edit.too-many-operations', 'edit.unanswered', 'edit.checker-busy']) {
    let n = 0;
    assert.equal((await sendVaried(async () => { n++; return { ok: false, code, thing: 'l1' }; })).code, code); assert.equal(n, 1, code);
  }
});

test('the words: what each takes, and a filter as for any change', () => {
  assert.deepEqual(worldVerbOf('select', ['--in', 'park', '--turn', '8', '--shade', '0.6..0.9', '--seed', 'b']), { verb: 'select', in: 'park', turn: '8', shade: '0.6..0.9', seed: 'b' });
  // made here, and taken by no command before soul.game draws it right (`VARY_LATER`)
  for (const f of VARY_LATER) assert.throws(() => worldVerbOf('select', ['--in', 'park', '--turn', '8', `--${f}`, '1']), /select takes/, f);
  // and no answer sends anybody to one of them
  const here = new URL('./', import.meta.url), names = new RegExp(`\\bselect [^\`\\n]*--(?:${VARY_LATER.join('|')})\\b`);
  assert.match('god select --ids <id> --worn 50', names);
  assert.deepEqual(readdirSync(here).filter((f) => /\.mjs$/.test(f) && !/\.test\.mjs$/.test(f)).flatMap((f) => readFileSync(new URL(f, here), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && names.test(l)).map((l) => `${f}: ${l.trim().slice(0, 120)}`)), []);
  assert.equal(worldVerbOf('select', ['--kind', 'house', '--colors', '#aabbcc,#ddeeff', '--part', 'Roof']).part, 'part:roof');
  for (const [w, says] of [[{ lean: '60' }, /--lean/], [{ lean: 'x' }, /--lean/], [{ fall: '2' }, /--fall/], [{ shade: '0..1' }, /--shade/], [{ size: '0..1' }, /--size/], [{ worn: '50..101' }, /--worn/], [{ overgrown: '0.5' }, /--overgrown/], [{ colors: 'red' }, /--colors/], [{ toward: '0,0', lean: 1 }, /--toward/], [{ toward: '1,0' }, /goes with/], [{ seed: 'b' }, /--seed goes/]]) assert.match(varyRefusal(w) ?? '', says, JSON.stringify(w));
  assert.equal(varyRefusal({ lean: 0 }), null);
  assert.match(selectRefusal({ turn: '5' }), /--turn needs a filter/);
});

test('what has fallen goes out, by what its kind says glows; what leans, is out already or never glows is left', () => {
  const lamp = { ...box(400, 4330, 400), state: { on: { n: 28, type: 'bool', default: true } }, looks: { table: [{ part: 'light', field: 'on', do: 'glow', at: { true: 1000, false: 0 } }] } };
  const of = (nodes, w, entry = lamp) => varyOps(world(...nodes), nodes.map((n) => n.id), w, { entryOf: () => entry, ground: 'g' });
  const all = of(row(4), { fall: 0.5, lean: 10 }), out = all.ops.filter((o) => o.op === 'set'), lying = all.ops.filter((o) => o.op === 'move' && tilt(o.orientation) > 45).map((o) => o.node);
  assert.deepEqual(out.map((o) => [o.node, o.field, o.value]), lying.map((id) => [id, 28, false]));
  assert.equal(out.length, 2); assert.equal(all.varied.went_out, 2); assert.match(all.says, /went out 2/);
  assert.equal(of([thing('l0', 'eden:lamp_post', 0, 0, { fields: { 28: false } })], { fall: 1 }).varied.went_out, undefined);
  assert.equal(of(row(1), { fall: 1 }, { ...lamp, state: { on: { n: 28, type: 'bool', default: false } } }).varied.went_out, undefined, 'one not lit');
  assert.equal(of(row(1), { fall: 1 }, box(400, 4330, 400)).varied.went_out, undefined);
  assert.equal(glowOf({ state: { open: { n: 9, type: 'bool', default: true } }, looks: { table: [{ field: 'open', do: 'turn', at: { true: 1, false: 0 } }] } }), null);
});

const older = (k) => !/branch|puddle/.test(k);
test('litterCommand: the finished words for the same place, no more than fit it; none where nothing names a place', () => {
  assert.equal(litterCommand({ area: '44,-5,80,46' }, older), 'place eden:leaf_litter,eden:debris_pile --scatter 20 --gap 0.3 --area 44,-5,80,46', 'no more than go in without a yes');
  assert.equal(litterCommand({ in: "Miller's Row" }), `place eden:leaf_litter,eden:fallen_branch,eden:rain_puddle,eden:debris_pile --scatter 20 --gap 0.3 --in 'Miller'\\''s Row'`);
  assert.equal(litterCommand({ near: '40,12', radius: '10' }, (k) => k === 'eden:debris_pile'), 'place eden:debris_pile --scatter 6 --gap 0.3 --near 40,12 --radius 10');
  assert.equal(litterCommand({ ids: 'a,b' }), null); assert.equal(litterCommand({ area: '0,0,9,9' }, () => false), null);
});
