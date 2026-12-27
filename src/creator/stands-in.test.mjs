import { test } from 'node:test';
import assert from 'node:assert/strict';
import { standsIn, withParents } from './stands-in.mjs';
import { opsOf, requestOf, resolve, worldVerbOf } from './souls-god.mjs';

// The open ground, a pier the world laid a deck on (0.15 m over the ground, a step of 0.12 m at its end), and a house
// turned a quarter, with two storeys of one room each and a bare strip of floor beside the room.
const Q = 2 ** 30, pose = (x, y, z, yaw = 0) => ({ at: [x * 1e6, y * 1e6, z * 1e6], orientation: [Math.round(Math.cos(yaw / 2) * Q), 0, Math.round(Math.sin(yaw / 2) * Q), 0] });
const ring = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000));
const nodes = [
  { id: 'w', kind: 'souls:place@1', parent: null, fields: {} },
  { id: 'g', kind: 'eden:ground@1', parent: 'w', fields: { 25: [] }, pose: pose(0, 0, 0) },
  { id: 'pier', kind: 'eden:pier@1', parent: 'g', fields: {}, pose: pose(0, 0, 0) },
  { id: 'deck', kind: 'eden:floor@1', parent: 'pier', fields: { 5: 0, 173: 1, 14: [[120, ring(-5, 0, 5, 1)], [150, ring(-5, 1, 5, 30)]] }, pose: pose(0, 0, 0) },
  { id: 'house', kind: 'eden:house@1', parent: 'g', fields: {}, pose: pose(100, 0, 0, Math.PI / 2) },
  { id: 'low', kind: 'eden:floor@1', parent: 'house', fields: { 5: 0, 14: [[0, ring(-4, -4, 4, 4)]] }, pose: pose(0, 0, 0) },
  { id: 'up', kind: 'eden:floor@1', parent: 'house', fields: { 5: 1, 14: [[0, ring(-4, -4, 4, 4)]] }, pose: pose(0, 3, 0) },
  { id: 'hall', kind: 'eden:room@1', parent: 'low', fields: { 11: ring(-4, -4, 0, 4) }, pose: pose(0, 0, 0) },
  { id: 'loft', kind: 'eden:room@1', parent: 'up', fields: { 11: ring(-4, -4, 0, 4) }, pose: pose(0, 0, 0) },
];
const at = (p, o) => standsIn(nodes, 'g', p, o);

test('a point on a deck is on the deck, a point in a house in its room, any other on the ground', () => {
  assert.deepEqual(at([2000, undefined, 10_000]), { in: 'deck', at: [2000, 150, 10_000], on: 'pier' }, 'on its planks, 0.15 m over the zero of its frame');
  assert.deepEqual(at([2000, undefined, 500]).at, [2000, 120, 500], 'each plank has its own height');
  assert.deepEqual(at([2000, 150, 10_000]), { in: 'deck', at: [2000, 150, 10_000], on: 'pier' }, 'the deck\'s own height rests on it');
  assert.deepEqual(at([2000, 2600, 10_000]), { in: 'deck', at: [2000, 2600, 10_000], on: 'pier' }, 'a lamp over it keeps its height');
  assert.equal(at([2000, undefined, 40_000]), null);
  assert.equal(at([2000, -2000, 10_000]), null, 'well under the deck is under it');
  // the house's own +x points to the world's north (-z): its room, at x under 0, lies south of its middle
  assert.deepEqual(at([101_000, undefined, 2000]), { in: 'hall', at: [-2000, 0, 1000], on: 'house' });
  assert.deepEqual(at([101_000, 3000, 2000]), { in: 'loft', at: [-2000, 0, 1000], on: 'house' }, 'a height names the storey');
  assert.deepEqual(at([101_000, undefined, -2000]), { in: 'low', at: [2000, 0, 1000], on: 'house' }, 'no room there: the floor');
});

test('for a thing named into the ground only a deck the world laid counts, and only one that takes the thing', () => {
  assert.equal(at([101_000, undefined, 2000], { laid: true }), null);
  assert.equal(at([2000, undefined, 10_000], { laid: true }).in, 'deck');
  assert.equal(at([2000, undefined, 10_000], { may: () => false }), null);
});

test('a place that names no parent gets one, and one in the ground over a deck gets the deck; the rest stay as they are', () => {
  let read = 0;
  const run = (ops, may) => withParents(ops, { ground: 'g', nodes: () => { read++; return nodes; }, may });
  const place = opsOf('place', ['eden:stool', '--at', '2,10']);
  assert.deepEqual(run(place), { ops: [{ op: 'place', kind: 'eden:stool', name: 1, at: [2000, 150, 10_000], in: 'deck' }], stands: [{ name: 1, in: 'deck', on: 'pier' }] });
  assert.deepEqual(run(opsOf('place', ['eden:stool', '--at', '2,40'])).ops, [{ op: 'place', kind: 'eden:stool', name: 1, at: [2000, 0, 40_000], on_ground: true, in: 'g' }], 'nothing there but the ground');
  assert.equal(run(opsOf('place', ['eden:stool', '--in', 'g', '--at', '2,0.15,10'])).ops[0].in, 'deck');
  assert.equal(run(place, (id) => id !== 'deck').ops[0].in, 'g');
  read = 0;
  const others = [...opsOf('place', ['eden:cup', '--in', 'table', '--at', '0,1,0']), ...opsOf('place', ['eden:cup', '--in', 'g', '--slot', '1']), { op: 'move', node: 'x', at: [0, 0, 10_000] }];
  assert.deepEqual(run(others), { ops: others, stands: [] });
  assert.equal(read, 0, 'the copy is read only when it is asked');
});

test('the words: a refusal says what is missing; a line takes a title; a thing moved into another turns', () => {
  assert.throws(() => opsOf('place', ['eden:stool']), /where does eden:stool go\? --at x,z in metres, --in <id>/);
  assert.throws(() => opsOf('place', ['eden:cup', '--slot', '1', '--at', '1,1']), /--slot goes with --in <id>/);
  assert.equal(requestOf(['place', 'eden:stool', '--at', '2,10', '--facing', 'e']).req.ops[0].in, undefined);
  const pier = worldVerbOf('place', ['eden:pier', '--path', '[[0,0],[0,9]]', '--width', '9', '--title', 'the market pier', '--alias', 'night market', '--field', '20=eden:line']);
  assert.deepEqual([pier.kind, pier.width, pier.fields], ['eden:pier', '9', { 20: 'eden:line', 4: { words: 'the market pier' }, 101: { words: 'night market' } }]);
  assert.equal(worldVerbOf('place', ['eden:pier', '--path', '[[0,0],[0,9]]']).fields, undefined);

  const asked = requestOf(['move', 'b', '--in', 'deck', '--at', '2,0,10', '--facing', 'e']);
  const known = { nodes: [{ id: 'b', kind: 'eden:bench', parent: 'g', at: [0, 0, 0] }, { id: 'c', kind: 'eden:bench', parent: 'g', at: [5000, 0, 0] }] };
  assert.deepEqual(resolve(asked.req, asked.relation, known).ops, [{ op: 'move', node: 'b', in: 'deck', at: [2000, 0, 10_000], yaw: 90_000 }]);
  const free = requestOf(['move', 'b', '--in', 'deck', '--facing', 's']);
  assert.deepEqual(resolve(free.req, free.relation, known).ops, [{ op: 'move', node: 'b', in: 'deck', yaw: 0 }], 'its spot is chosen after');
  const to = requestOf(['move', 'b', '--in', 'deck', '--facing', 'c']);
  assert.throws(() => resolve(to.req, to.relation, known), /cannot face c from here/);
  assert.throws(() => requestOf(['move', 'b', '--in', 'deck', '--beside', 'c']), /no --slot and no other relation/);
});
