// Many things changed in one edit, each a little differently (soulsimulation/soulsimulation#11536).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornersOf, movedOf, sendVaried, toppled, varyOps, varyRefusal } from './vary.mjs';
import { conj, qmul, rot, unit } from './named.mjs';
import { selectRefusal, VARY_LATER } from './things.mjs';
import { worldVerbOf } from './souls-god.mjs';

const Q = 2 ** 30, UP = [Q, 0, 0, 0], F_TINT = 145;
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
  const nodes = world(...row(20)), a = varyOps(nodes, ids(20), { lean: 10 }, { entryOf, ground: 'g' }), t = a.ops.map((o) => tilt(o.orientation));
  assert.equal(a.ops.length, 20);
  assert.ok(t.every((d) => d > 3 && d <= 10.001), t.join(' '));
  assert.equal(new Set(t.map((d) => d.toFixed(3))).size, 20, 'no two alike');
  assert.deepEqual([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => a.ops.some((o) => { const [tx, tz] = topOf(o.orientation); return tx * x + tz * z > 0; })), [true, true, true, true], 'to all sides');
  assert.deepEqual(varyOps(nodes, ids(20), { lean: '10', seed: '1' }, { entryOf, ground: 'g' }).ops, a.ops);
  assert.notDeepEqual(varyOps(nodes, ids(20), { lean: 10, seed: 'b' }, { entryOf, ground: 'g' }).ops, a.ops);
  // the same seed with a smaller number: the same ways, milder
  const half = varyOps(nodes, ids(20), { lean: 5 }, { entryOf, ground: 'g' });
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

test('the ground under it: a moved one keeps its height over it, a fallen one lies along the slope', () => {
  const lift = (x) => Math.round(x * 0.2), nodes = world(thing('l0', 'eden:lamp_post', 10, 0, { pose: { ...pose(10, 0), at: [10e6, 2e6, 0] } }));
  const [m] = varyOps(nodes, ['l0'], { shift: 2 }, { entryOf, ground: 'g', lift }).ops;
  assert.ok(Math.abs(m.atUm[1] - lift(m.atUm[0])) < 2 && Math.hypot(m.atUm[0] - 10e6, m.atUm[2]) <= 2e6);
  const [f] = varyOps(nodes, ['l0'], { fall: 1, toward: '-1,0' }, { entryOf, ground: 'g', lift }).ops;
  assert.ok(tilt(f.orientation) > 95, 'downhill: past the level');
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
  assert.deepEqual(worldVerbOf('select', ['--in', 'park', '--turn', '8', '--shift', '0.2', '--seed', 'b']), { verb: 'select', in: 'park', turn: '8', shift: '0.2', seed: 'b' });
  // made here, and taken by no command before soul.game draws it right (`VARY_LATER`)
  for (const f of VARY_LATER) assert.throws(() => worldVerbOf('select', ['--in', 'park', '--turn', '8', `--${f}`, '1']), /select takes/, f);
  assert.equal(worldVerbOf('select', ['--kind', 'house', '--colors', '#aabbcc,#ddeeff', '--part', 'Roof']).part, 'part:roof');
  for (const [w, says] of [[{ lean: '60' }, /--lean/], [{ lean: 'x' }, /--lean/], [{ fall: '2' }, /--fall/], [{ shade: '0..1' }, /--shade/], [{ colors: 'red' }, /--colors/], [{ toward: '0,0', lean: 1 }, /--toward/], [{ toward: '1,0' }, /goes with/], [{ seed: 'b' }, /--seed goes/]]) assert.match(varyRefusal(w) ?? '', says, JSON.stringify(w));
  assert.equal(varyRefusal({ lean: 0 }), null);
  assert.match(selectRefusal({ turn: '5' }), /--turn needs a filter/);
});
