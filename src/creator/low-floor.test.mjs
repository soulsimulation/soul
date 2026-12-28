import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowFloors, lowSaid, offLowFloors, walkedLift } from './low-floor.mjs';
import { withParents } from './stands-in.mjs';
import { placesOf } from './many-places.mjs';
import { groundedOps } from './things.mjs';
import { copySpace } from './space.mjs';
import { opsOf } from './souls-god.mjs';

const Q = 2 ** 30, pose = (x, y, z, yaw = 0) => ({ at: [x * 1e6, y * 1e6, z * 1e6], orientation: [Math.round(Math.cos(yaw / 2) * Q), 0, Math.round(Math.sin(yaw / 2) * Q), 0] });
const ring = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => Math.round(v * 1000)));
const square = ring(-3, -3, 3, 3);
/** The open ground with things that hold one floor each: `[id, x, y m, its surfaces, its other fields, its children]`. */
const world = (...things) => [
  { id: 'w', kind: 'souls:place@1', parent: null, fields: {} }, { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: {}, pose: pose(0, 0, 0) },
  ...things.flatMap(({ id, x = 0, y = 0, z = 0, yaw = 0, tops, fields = {}, room, up = 'g' }) => [
    { id, kind: 'own:slab@1', parent: up, fields: {}, pose: pose(x, y, z, yaw) },
    { id: `${id}-f`, kind: 'eden:floor@1', parent: id, fields: { 14: tops, ...fields }, pose: pose(0, 0, 0) },
    ...(room ? [{ id: `${id}-r`, kind: 'eden:room@1', parent: `${id}-f`, fields: { 11: square }, pose: pose(0, 0, 0) }] : []),
  ]),
];
const slab = (mm, more) => world({ id: 'slab', tops: [[mm, square]], ...more });
/** What a batch becomes, as the daemon makes it: a parent for each, the ground's height, and nothing in a low floor. */
function made(ops, nodes, { lift = () => 0, may, parentOf } = {}) {
  const low = lowFloors(nodes, 'g', lift), p = withParents(ops, { ground: 'g', nodes: () => nodes, low: () => low });
  const g = groundedOps(p.ops, { ground: 'g', lift: walkedLift(lift, low) }), o = offLowFloors(g.ops, { ground: 'g', low, may, parentOf });
  return { ops: o.ops, stands: lowSaid([...p.stands.filter((s) => !o.stands.some((t) => t.name === s.name)), ...o.stands]) };
}
const where = ({ ops }) => ops.map((o) => [o.in, (o.atUm ?? o.at.map((v) => v * 1000)).map((v) => v / 1e6)]);
const place = (...words) => opsOf('place', ['eden:chair', ...words]);

test('a thing put on a low floor stands in the open ground at its height: by a point, with a height, in the floor by name', () => {
  const nodes = slab(150);
  for (const words of [['--at', '1,2'], ['--at', '1,0.15,2'], ['--at', '1,0,2'], ['--in', 'slab-f', '--at', '1,2'], ['--in', 'slab-f', '--at', '1,0,2'], ['--in', 'slab-f', '--at', '1,0.15,2'], ['--in', 'g', '--at', '1,2']]) {
    const a = made(place(...words), nodes);
    assert.deepEqual(where(a), [['g', [1, 0.15, 2]]], words.join(' '));
    assert.equal(a.ops[0].on_ground, undefined);
    if (words[1] === 'g') { assert.deepEqual(a.stands, []); continue; }
    assert.equal(a.stands.length, 1);
    assert.deepEqual([a.stands[0].in, a.stands[0].on], ['g', 'slab']);
    assert.match(a.stands[0].say, /^it stands in the open ground, at the height of the low floor of slab: /);
  }
  assert.deepEqual(where(made(place('--in', 'slab-f', '--at', '1,2.5,2'), nodes)), [['g', [1, 2.5, 2]]], 'a lamp over it keeps its height');
  assert.deepEqual(where(made([{ op: 'place', kind: 'eden:chair', in: 'slab-f' }], nodes)), [['g', [0, 0.15, 0]]], 'no point named: the floor\'s own');
});

test('a row, a scatter and a list go the same way, with one sentence for all', () => {
  const nodes = slab(150), row = made(place('--in', 'slab-f', '--at', '0,0', '--row', '3', '--gap', '1'), nodes);
  assert.deepEqual(where(row).map(([id, at]) => [id, at[1]]), [['g', 0.15], ['g', 0.15], ['g', 0.15]]);
  assert.deepEqual(row.stands.map((s) => Boolean(s.say)), [true, false, false]);
  assert.match(row.stands[0].say, /^3 things stand in the open ground/);
  const space = copySpace(nodes.map((n) => ({ ...n, pos: n.pose?.at, rot: n.pose?.orientation }))), spots = [{ at: [1, 1], yaw: 0 }, { in: 'slab-f', at: [2, 1], yaw: 0 }];
  assert.deepEqual(where(made(placesOf(spots, { space, ground: 'g', kind: 'eden:chair' }), nodes)), [['g', [1, 0.15, 1]], ['g', [2, 0.15, 1]]]);
  const list = [...place('--at', '1,1'), { op: 'place', name: 2, kind: 'eden:cup', in: 1, slot: 1 }, { op: 'place', name: 3, kind: 'eden:bench', in: 'slab-f', at: [0, 0, 2000] }];
  assert.deepEqual(made(list, nodes).ops[1], list[1], 'a cup in the chair\'s place stays there');
  assert.equal(made(list, nodes).stands[0].on, 'slab');
});

test('the point and the turn are the thing\'s own, whichever way the floor lies', () => {
  const nodes = slab(150, { x: 10, z: 5, yaw: Math.PI / 2 }), at = (o) => made([{ op: 'place', kind: 'eden:chair', in: 'slab-f', at: [2000, 0, 0], ...o }], nodes).ops[0];
  assert.deepEqual(at({}).atUm, [10e6, 150_000, 3e6], 'its +x is the world\'s north');
  assert.equal(at({}).yaw, 90_000, 'with no turn it stands as the floor lies');
  assert.equal(at({ yaw: 300_000 }).yaw, 30_000);
  assert.ok(Math.abs(at({ orientation: [Q, 0, 0, 0] }).orientation[2] - Math.SQRT1_2 * Q) < 2);
  assert.deepEqual(at({ support: { which: 1, node: 'slab-f', height: 0 } }).support, undefined);
  // the same thing moved up and out of the floor by its µm
  assert.deepEqual(at({ at: undefined, atUm: [2e6, 1e6, 0] }).atUm, [10e6, 1e6, 3e6]);
});

test('low is a step over the ground at the most, 22 cm, by the ground\'s height or by 0', () => {
  const low = (mm, lift, more) => lowFloors(slab(mm, more), 'g', lift).is('slab-f');
  assert.deepEqual([5, 150, 220, 221, 300, -220, -221].map((mm) => low(mm)), [true, true, true, false, false, true, false]);
  assert.deepEqual([[150, 5], [300, 5], [150, 4]].map(([mm, y]) => low(mm, () => 5e6, { y })), [true, false, false], 'on a hill of 5 m');
  assert.equal(low(100, () => -4e6), true, 'near 0 over a hollow, as the engine has it');
  assert.equal(low(150, () => null), true, 'off the ground\'s tiles');
  const steps = world({ id: 'slab', tops: [[150, square], [400, ring(4, 0, 5, 1)]] });
  assert.equal(lowFloors(steps, 'g').is('slab-f'), false, 'every top of it, not one');
});

test('what must not change: a room\'s floor, a deck the world laid, a higher floor, a floor on another floor', () => {
  for (const nodes of [slab(150, { room: true }), slab(150, { fields: { 173: 1 } }), slab(150, { fields: { 173: 0 } }), slab(221), slab(300)]) {
    const low = lowFloors(nodes, 'g', () => 0), named = place('--in', 'slab-f', '--at', '1,0.3,2');
    assert.equal(low.size, 0);
    assert.equal(low.nodes, nodes);
    assert.deepEqual(offLowFloors(named, { ground: 'g', low }), { ops: named, stands: [] });
    const a = made(place('--at', '1,2'), nodes);
    assert.deepEqual([a.ops[0].in, a.stands[0].say], [nodes.some((n) => n.id === 'slab-r') ? 'slab-r' : 'slab-f', undefined]);
  }
  const house = slab(0, { room: true }), rug = [...house, ...world({ id: 'mat', up: 'slab-f', tops: [[50, square]] }).slice(2)];
  assert.equal(lowFloors(rug, 'g').is('mat-f'), false);
});

test('a lawn is the ground under a house and under a bridge: the room and the ground keep what is put there', () => {
  const lawn = { id: 'lawn', tops: [[15, ring(-20, -20, 20, 20)]] };
  const house = world(lawn, { id: 'house', tops: [[0, square]], room: true }), raised = world(lawn, { id: 'house', y: 0.5, tops: [[0, square]], room: true });
  for (const [nodes, y] of [[house, 0], [raised, 0.5]]) for (const at of ['1,2', `1,${y},2`]) assert.equal(made(place('--at', at), nodes).ops[0].in, 'house-r', at);
  assert.deepEqual(where(made(place('--at', '10,2'), house)), [['g', [10, 0.015, 2]]]);
  const bridge = world(lawn, { id: 'over', y: 3, tops: [[0, square]] });
  assert.deepEqual(where(made(place('--at', '1,2'), bridge)), [['g', [1, 0.015, 2]]]);
  assert.equal(made(place('--at', '1,3,2'), bridge).ops[0].in, 'over-f');
  const terrace = world(lawn, { id: 'slab', tops: [[200, square]] });
  assert.deepEqual(where(made([...place('--at', '1,2'), ...place('--in', 'lawn-f', '--at', '1,2')], terrace)), [['g', [1, 0.2, 2]], ['g', [1, 0.2, 2]]], 'the higher of two');
});

test('a room makes such a floor one of its own, and what the ground does not take stays', () => {
  const nodes = slab(150), room = { op: 'place', name: 1, kind: 'eden:room', in: 'slab-f', at: [0, 0, 0], fields: { 11: square } }, chair = { op: 'place', name: 2, kind: 'eden:chair', in: 'slab-f', at: [0, 0, 0] };
  assert.deepEqual(made([room, chair], nodes), { ops: [room, chair], stands: [] });
  assert.deepEqual(made([chair], nodes, { may: () => false }), { ops: [chair], stands: [] });
});

test('a thing on it moves over it at its height; one that stands in a low floor from before is told of, with the command', () => {
  const nodes = slab(150), low = lowFloors(nodes, 'g', () => 0), rows = { c: { parent: 'g', pos: [0, 150_000, 0] } };
  const g = (op) => groundedOps([op], { ground: 'g', lift: walkedLift(() => 0, low) }, (id) => rows[id]).ops[0].atUm;
  assert.deepEqual(g({ op: 'move', node: 'c', at: [1000, 0, 1000], on_ground: true }), [1e6, 150_000, 1e6]);
  assert.deepEqual(g({ op: 'move', node: 'c', at: [9000, 150, 1000], on_ground: 'kept' }), [9e6, 0, 1e6], 'and down beside it');
  const move = { op: 'move', node: 'old', at: [1000, 150, 1000] }, a = made([move], nodes, { parentOf: () => 'slab-f' });
  assert.deepEqual(a.ops, [move]);
  assert.match(a.stands[0].say, /^it is still in the low floor of slab, .*: move old --in g --at x,z puts it on the ground there$/);
});

test('a turned thing put in a house or on a higher floor by a point goes there, with the low floors read by the daemon', () => {
  for (const [nodes, into] of [[slab(0, { room: true, yaw: Math.PI / 2 }), 'slab-r'], [slab(300, { yaw: Math.PI / 2 }), 'slab-f']]) {
    for (const turn of [{ yaw: 90_000 }, { orientation: pose(0, 0, 0, Math.PI / 2).orientation }]) {
      const [o] = made([{ op: 'place', kind: 'eden:chair', at: [1000, 0, 2000], on_ground: true, ...turn }], nodes).ops;
      assert.deepEqual([o.in, o.yaw ?? o.orientation], [into, turn.yaw ? 0 : [Q, 0, 0, 0]]);
    }
  }
});

test('a low floor that is moved stays on the ground, however often; on another low floor it stands on that one', () => {
  /** The heights, mm, of `id` moved to each x, m, in turn, its place read anew each time. */
  const moved = (nodes, id, xs, on_ground, lift = () => 0) => xs.map((x) => {
    const n = nodes.find((o) => o.id === id), low = lowFloors(nodes, 'g', lift), rowOf = () => ({ parent: 'g', pos: n.pose.at, rot: n.pose.orientation });
    const [o] = groundedOps([{ op: 'move', node: id, at: [x * 1000, 0, 0], on_ground }], { ground: 'g', lift: walkedLift(lift, low) }, rowOf).ops;
    n.pose = { ...n.pose, at: o.atUm };
    return o.atUm[1] / 1000;
  });
  for (const on_ground of [true, 'kept']) {
    for (const mm of [50, 150, 220, 221]) {
      for (const xs of [[0, 0, 0, 0], [0.1, 0.2, 0.3, 0.4], [7, 7, 7, 7]]) assert.deepEqual(moved(slab(mm), 'slab', xs, on_ground), [0, 0, 0, 0], `${mm} mm, ${on_ground}, to ${xs}`);
    }
    assert.deepEqual(moved(slab(150, { y: 1 }), 'slab', [0, 4, 4], on_ground, (x) => 1e6 + x / 40), [1000, 1100, 1100], 'on a slope by the ground under it');
    const two = world({ id: 'slab', tops: [[150, square]] }, { id: 'mat', x: 10, tops: [[50, square]] });
    assert.deepEqual(moved(two, 'mat', [0, 0.5, 0.5, 10], on_ground), [150, 150, 150, 0], 'on the other one, over it, and off it again');
  }
});
