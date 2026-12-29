import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorEdits, floorEditsSaid } from './low-floor-moves.mjs';
import { lowFloors, offLowFloors, walkedLift } from './low-floor.mjs';
import { groundedOps } from './things.mjs';
import { withParents } from './stands-in.mjs';

const Q = 2 ** 30, turned = (deg) => [Math.round(Math.cos((deg * Math.PI) / 360) * Q), 0, Math.round(Math.sin((deg * Math.PI) / 360) * Q), 0];
const square = (half) => [[-half, -half], [half, -half], [half, half], [-half, half]].map((p) => p.map((v) => v * 1000));
/** `[id, x, y, z m, half its width m, its low floor's top mm or none, its kind]` on the open ground `g`. */
const things = (...list) => [
  { id: 'w', kind: 'souls:place@1', parent: null, fields: {} }, { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: {}, pose: { at: [0, 0, 0], orientation: [Q, 0, 0, 0] } },
  ...list.flatMap(([id, x, y, z, half, top, kind = 'own:thing@1', q = [Q, 0, 0, 0]]) => [
    { id, kind, parent: 'g', fields: half ? { 12: [[0, 0, half * 1000, half * 1000, 0, 0, top ?? 900]] } : {}, pose: { at: [x, y, z].map((v) => Math.round(v * 1e6)), orientation: q } },
    ...(top === undefined ? [] : [{ id: `${id}-f`, kind: 'eden:floor@1', parent: id, fields: { 14: [[top, square(half)]] }, pose: { at: [0, 0, 0], orientation: [Q, 0, 0, 0] } }]),
  ]),
];
/** The edit as the daemon makes it: where each thing is after it, m, and what is said. */
function edit(nodes, ops, lift = () => 0) {
  const low = lowFloors(nodes, 'g', lift), rowOf = (id) => { const n = nodes.find((o) => o.id === id); return n && { parent: n.parent, pos: n.pose.at, rot: n.pose.orientation }; };
  const about = { nodes, ground: 'g', lift, low }, after = (list) => floorEdits(list, about) ?? { low };
  const p = withParents(ops, { ground: 'g', nodes: () => nodes, low: () => after(ops).low }), one = after(p.ops);
  const g = groundedOps(p.ops.map((o) => one.settled?.get(o) ?? o), { ground: 'g', lift: walkedLift(lift, one.low), before: walkedLift(lift, low) }, rowOf);
  const found = after(g.ops), all = [...g.ops, ...(found.ops ?? [])], { ops: out } = offLowFloors(all, { ground: 'g', low: after(all).low, parentOf: (id) => rowOf(id)?.parent });
  const at = Object.fromEntries(out.filter((o) => o.op !== 'remove').map((o) => [o.node ?? o.name, (o.atUm ?? o.at.map((v) => v * 1000)).map((v) => v / 1e6)]));
  return { at, ops: out, said: found.ops ? floorEditsSaid(found) : '', found };
}
const move = (node, x, z = 0, more = {}) => ({ op: 'move', node, at: [x * 1000, 0, z * 1000], on_ground: true, ...more });
const seat = (name, x, z = 0, more = {}) => ({ op: 'place', name, kind: 'eden:chair', at: [x * 1000, 0, z * 1000], on_ground: true, ...more });

test('a low floor that is moved takes along what stands wholly on it; what reaches past its edge stays and is set down; a Soul stays', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['chair', 1, 0.15, 2, 0.3], ['house', 0, 0.15, 0, 5], ['edge', 2.9, 0.15, 0, 0.3], ['beside', 4, 0, 0, 0.3], ['under', -2, 0, -2, 0.3], ['wren', -1, 0.15, 0, 0, undefined, 'eden:body@1']);
  const { at, said, found } = edit(nodes, [move('deck', 10)]);
  assert.deepEqual(at, { deck: [10, 0, 0], chair: [11, 0.15, 2], house: [0, 0, 0], edge: [2.9, 0, 0] });
  assert.deepEqual([found.went, found.stay, found.gone], [['chair'], ['house', 'edge'], []]);
  assert.equal(said, '1 thing on it went along: chair; 2 things on it reach past its edge and stayed there, on the ground: house, edge');
  assert.deepEqual(edit(nodes, [move('deck', 0)]).ops.length, 1, 'moved to where it is: nothing else moves');
});

test('only things go along or are set down: no Soul, whatever its body is, nothing Souls do together, nothing of the world\'s own, and nothing without a place', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['chair', 1, 0.15, 2, 0.3], ...['souls:body', 'eden:carry_activity', 'eden:chess_activity', 'souls:conversation', 'eden:calendar_entry'].map((kind, k) => [kind, k / 2 - 2, 0.15, 0, 0, undefined, `${kind}@1`]));
  nodes.push({ ...nodes.find((n) => n.id === 'chair'), id: 'bea', kind: 'eden:humanoid@1', soul: 's-1' }, { ...nodes.find((n) => n.id === 'chair'), id: 'nowhere', unplaced: true });
  for (const op of [move('deck', 10), { op: 'remove', node: 'deck' }]) {
    const { ops, found } = edit(nodes, [op]);
    assert.deepEqual([ops.map((o) => o.node), found.went, found.stay, found.gone], [['deck', 'chair'], ...(op.op === 'move' ? [['chair'], [], []] : [[], [], ['chair']])]);
  }
});

test('it turns with the floor, and rises and falls with it on a slope', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['chair', 1, 0.15, 2, 0.3]), { at, ops } = edit(nodes, [move('deck', 10, 0, { yaw: 90_000 })], (x) => x / 20);
  assert.deepEqual([at.deck, at.chair], [[10, 0.5, 0], [12, 0.65, -1]]);
  assert.deepEqual(ops[1].orientation, turned(90));
});

test('a removed low floor leaves everything that stood on it, on the ground there, and says how to take that away too', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['mat', 1.5, 0.15, 0, 1, 50], ['chair', 1.5, 0.2, 0, 0.3], ['house', -1, 0.15, 0, 5]), { at, said, ops } = edit(nodes, [{ op: 'remove', node: 'deck' }]);
  assert.deepEqual([at, ops.filter((o) => o.op === 'remove').length], [{ mat: [1.5, 0, 0], house: [-1, 0, 0], chair: [1.5, 0.05, 0] }, 1]);
  assert.match(said, /^3 things on it stand on the ground there now: `.* god remove mat house chair` takes them away too$/);
  assert.deepEqual(edit(nodes, [{ op: 'remove', node: 'deck' }, { op: 'remove', node: 'chair' }]).found.gone, ['mat', 'house'], 'one the edit removes itself is not counted');
});

test('a low floor that carries another keeps to its ground, and the other goes with it, with what stands on that', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['mat', 0, 0.15, 0, 1, 50], ['chair', 0, 0.2, 0, 0.3]);
  for (const x of [0, 0.5, 10]) assert.deepEqual(edit(nodes, [move('deck', x, 1)]).at, { deck: [x, 0, 1], mat: [x, 0.15, 1], chair: [x, 0.2, 1] });
  assert.deepEqual(edit(nodes, [move('mat', 10)]).at, { mat: [10, 0, 0], chair: [10, 0.05, 0] });
  const wide = things(['deck', 0, 0, 0, 1, 150], ['mat', 0, 0.15, 0, 2, 50], ['chair', 0, 0.2, 0, 0.3]);
  assert.deepEqual(edit(wide, [move('deck', 10)]).at, { deck: [10, 0, 0], mat: [0, 0, 0], chair: [0, 0.05, 0] }, 'one wider than what it lies on stays, with its things');
});

test('a list reads each point with the low floors where the list leaves them, in either order', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['chair', 1, 0.15, 0, 0.3], ['far', 20, 0, 0, 0.3]);
  const both = (a, b) => [edit(nodes, [a, b]).at, edit(nodes, [b, a]).at];
  for (const at of both(move('deck', 10), seat(1, 10))) assert.deepEqual([at.deck, at[1]], [[10, 0, 0], [10, 0.15, 0]], 'a new chair where the deck goes');
  for (const at of both(move('deck', 10), seat(1, 0))) assert.deepEqual(at[1], [0, 0, 0], 'and where it was');
  for (const at of both(move('deck', 10), seat(1, 2, 0, { in: 'deck-f', on_ground: undefined }))) assert.deepEqual(at[1], [12, 0.15, 0], 'in its floor by name');
  for (const at of both(move('deck', 10), move('chair', 9))) assert.deepEqual([at.deck, at.chair], [[10, 0, 0], [9, 0.15, 0]], 'the chair moved too');
  for (const at of both(move('deck', 10), move('chair', 11, 0, { on_ground: 'kept' }))) assert.deepEqual(at.chair, [11, 0.15, 0], 'by a relation');
  for (const at of both(move('deck', 10), move('chair', -5))) assert.deepEqual(at.chair, [-5, 0, 0], 'off it');
  for (const at of both(move('deck', 19), move('far', 20))) assert.deepEqual(at.far, [20, 0.15, 0], 'a thing it comes to');
  for (const at of both({ op: 'remove', node: 'deck' }, seat(1, 0))) assert.deepEqual([at[1], at.chair], [[0, 0, 0], [1, 0, 0]], 'a removed one is no floor any more');
});

test('a small deck moved beside something, off a big one that the list moves too, stands on what is there, whichever is first', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['mat', 1, 0.15, 0, 1, 50], ['chair', 1, 0.2, 0, 0.3]), kept = (x) => move('mat', x, 0, { on_ground: 'kept' });
  for (const [x, y] of [[40, 0], [11, 0.15], [0, 0]]) for (const list of [[move('deck', 10), kept(x)], [kept(x), move('deck', 10)]]) {
    assert.deepEqual(edit(nodes, list).at, { deck: [10, 0, 0], mat: [x, y, 0], chair: [x, y + 0.05, 0] }, `to ${x}, ${list.map((o) => o.node)}`);
  }
});

test('with one in a house the list\'s own order holds; a small deck on a big one that is removed comes down, whichever is first', () => {
  const nodes = things(['house', 0, 0, 0, 5, 300], ['deck', 20, 0, 0, 3, 150], ['stage', 1, 0.3, 1, 1, 150]), stage = move('stage', 2), house = { op: 'remove', node: 'house' };
  nodes.find((n) => n.id === 'stage').parent = 'house-f';
  assert.deepEqual(edit(nodes, [stage, house]).at, { stage: [2, 0.3, 0] });
  assert.deepEqual(edit(nodes, [move('deck', 20, 1), stage, house]).at, { deck: [20, 0, 1], stage: [2, 0.3, 0] });
  const two = things(['deck', 0, 0, 0, 3, 150], ['mat', 1, 0.15, 0, 1, 50]), gone = { op: 'remove', node: 'deck' };
  for (const list of [[move('mat', 0), gone], [gone, move('mat', 0)]]) assert.deepEqual(edit(two, list).at, { mat: [0, 0, 0] });
});

test('an edit that moves or removes no floor is left as it is', () => {
  const nodes = things(['deck', 0, 0, 0, 3, 150], ['chair', 1, 0.15, 0, 0.3]);
  assert.equal(floorEdits([move('chair', 5)], { nodes, ground: 'g', low: lowFloors(nodes, 'g') }), null);
  assert.deepEqual(edit(nodes, [move('chair', 5)]).at, { chair: [5, 0, 0] });
});
