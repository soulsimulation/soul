import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notThereSaid, solidsOn, standsIn, sunkSaid, withParents } from './stands-in.mjs';
import { opsOf, requestOf, resolve, worldVerbOf } from './souls-god.mjs';
import { reparentOps } from './state.mjs';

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

test('for a thing named into the ground a deck the world laid counts and a house with rooms, and only what takes the thing', () => {
  assert.equal(at([2000, undefined, 10_000], { named: true }).in, 'deck');
  const inHouse = (y, o) => at([101_000, y, 2000], { named: true, ...o })?.in;
  assert.deepEqual([inHouse(undefined), inHouse(0), inHouse(3000), inHouse(2000)], ['hall', 'hall', 'loft', 'hall'], 'the ground storey, or the one at the height given');
  assert.equal(at([101_000, undefined, -2000], { named: true }).in, 'low', 'beside its rooms: its floor');
  assert.equal(inHouse(-200), undefined, 'a slab given a height under the floor stays under it');
  assert.equal(at([101_000, -200, 2000]).in, 'hall', 'with no parent given, the height of a picture is still the floor\'s');
  assert.equal(inHouse(undefined, { rooms: false }), undefined, 'one that is the ground\'s own');
  // a shed: a floor and no room, as a lawn's or a path's
  const bare = nodes.filter((n) => !/room/.test(n.kind));
  assert.equal(standsIn(bare, 'g', [101_000, undefined, 2000], { named: true }), null);
  // where only the upper storey is, the ground is open under it; and a cellar is not the ground storey
  const porch = nodes.map((n) => (n.id === 'low' ? { ...n, fields: { 5: 0, 14: [[0, ring(-4, -4, 4, 0)]] } } : n)), cellar = [...nodes, { id: 'cellar', kind: 'eden:floor@1', parent: 'house', fields: { 5: -1, 14: [[0, ring(-4, -4, 4, 4)]] }, pose: pose(0, -3, 0) }];
  assert.equal(standsIn(porch, 'g', [101_000, undefined, 2000], { named: true }), null);
  assert.equal(standsIn(cellar, 'g', [101_000, undefined, 2000], { named: true }).in, 'hall');
  assert.equal(standsIn(cellar, 'g', [101_000, undefined, 2000]).in, 'hall', 'with no parent given either');
  assert.equal(at([2000, undefined, 10_000], { may: () => false }), null);
});

test('what is over a room\'s ceiling is not in it', () => {
  const low = nodes.filter((n) => !['up', 'loft'].includes(n.id)).map((n) => (n.id === 'hall' ? { ...n, fields: { ...n.fields, 9: 2600 } } : n));
  for (const named of [false, true]) {
    assert.equal(standsIn(low, 'g', [101_000, 2400, 2000], { named }).in, 'hall', 'a lantern under the ceiling');
    assert.equal(standsIn(low, 'g', [101_000, 2800, 2000], { named }), null, 'a panel on the roof');
  }
});

test('the ground named at a point in a house: the thing goes in the room, an area, a line and a building stay the ground\'s; the answer says where', () => {
  const names = { hall: 'Kitchen', loft: 'room 2', house: '"The Townhouse"', pier: '"Long Pier"' };
  const run = (ops) => withParents(ops, { ground: 'g', nodes: () => nodes, called: (id) => names[id] });
  const place = (o) => ({ op: 'place', kind: 'eden:stool', name: 1, in: 'g', at: [101_000, 0, 2000], on_ground: true, ...o });
  assert.deepEqual(run([place()]), { ops: [{ op: 'place', kind: 'eden:stool', name: 1, in: 'hall', at: [-2000, 0, 1000] }], stands: [{ name: 1, in: 'hall', on: 'house', where: 'in Kitchen of "The Townhouse"', not_in: 'g' }] });
  assert.equal(run([place({ in: undefined })]).stands[0].where, 'in Kitchen of "The Townhouse"', 'said for one with no parent given too');
  assert.equal(run([place({ at: [101_000, 3000, 2000], on_ground: undefined })]).stands[0].where, 'in room 2 of "The Townhouse", 1 floor up');
  assert.deepEqual([3000, 100].map((y) => run([place({ at: [101_000, y, 2000], on_ground: undefined })]).stands[0].not_in), [undefined, 'g'], 'a height that names a storey says where it is meant');
  // the same house 3 m down a hill: its upper floor lies at 0, and is no less another storey
  const hill = nodes.map((n) => (n.id === 'house' ? { ...n, pose: pose(100, -3, 0, Math.PI / 2) } : n)), at0 = (y) => withParents([place({ at: [101_000, y, 2000], on_ground: undefined })], { ground: 'g', nodes: () => hill, called: (id) => names[id] }).stands[0];
  assert.deepEqual([at0(0).where, at0(0).not_in], ['in room 2 of "The Townhouse", 1 floor up', undefined]);
  assert.equal(run([place({ at: [101_000, 0, -2000] })]).stands[0].where, 'on the floor of "The Townhouse"');
  assert.equal(run([place({ at: [2000, 0, 10_000] })]).stands[0].where, 'on the deck of "Long Pier"');
  assert.deepEqual(run([place({ at: [101_000, 1200, 2000] })]).ops[0].at, [-2000, 1200, 1000], 'a height over the ground is one over the floor');
  assert.deepEqual(run([place({ at: [2000, 1200, 10_000] })]).ops[0].at, [2000, 1350, 10_000], 'and over the planks');
  // stay out: a lawn, a path, and a house that brings its floor
  for (const ops of [[place({ fields: { 11: ring(-1, -1, 1, 1) } })], [place({ fields: { 16: [[0, 0], [1, 1]] } })], [place(), { op: 'place', kind: 'eden:floor', name: 2, in: 1, at: [0, 0, 0], fields: { 14: [[0, ring(-1, -1, 1, 1)]] } }]]) {
    assert.deepEqual(run(ops), { ops, stands: [] });
  }
  // and a house of a kind whose record has the floors: the world writes them, so its batch is the one line (soulsimulation/soulsimulation#11540)
  const house = { entryOf: () => ({ building: { floors: [{ level: 0 }] } }) }, still = { ground: 'g', nodes: () => nodes, ...house };
  assert.deepEqual(withParents([place()], still), { ops: [place()], stands: [] }, 'one house is not put in another');
  assert.equal(withParents([{ ...place(), in: undefined }], still).ops[0].in, 'g', 'nor where no parent is named');
  const table = [place(), { op: 'place', kind: 'eden:cup', name: 2, in: 1, slot: 1 }];
  assert.deepEqual(run(table).ops.map((o) => o.in), ['hall', 1], 'a table with a cup on it goes in');
});

test('a thing put in the open ground by name that stands in a house is told so, with the command that puts it outside; nothing for one that stands as asked', () => {
  const names = { hall: 'Kitchen', loft: 'room 2', house: '"The Townhouse"', pier: '"Long Pier"' };
  const run = (...points) => withParents(points.map(([x, z, into = 'g'], i) => ({ op: 'place', kind: 'eden:car', name: i + 1, ...(into ? { in: into } : {}), at: [x, 0, z], on_ground: true })), { ground: 'g', nodes: () => nodes, called: (id) => names[id] }).stands;
  const near = (s) => { assert.equal(s.in, 'hall'); return { at: [107.5, 2], distance: 6.5 }; }, deck = (id) => id === 'deck', say = (stands, ids = { 1: '1-9' }, more = { near }) => notThereSaid(stands, { names: ids, deck, ...more });
  const inside = [101_000, 2000], lawn = [50_000, 0], where = 'in Kitchen of "The Townhouse" (house), not on the open ground: the point given lies in that house. If it is meant to be outside, ';
  assert.equal(say(run(inside)), `it stands ${where}clear ground is 6.5 m away: \`god move 1-9 --in g --at 107.5,2\``);
  assert.equal(say(run(inside), null), `it would stand ${where}clear ground is 6.5 m away: \`--at 107.5,2\``, 'a check');
  assert.equal(say(run(inside), { 1: '1-9' }, {}), `it stands ${where}give a point outside: \`god move 1-9 --in g --at x,z\``, 'no clear ground known');
  assert.match(say(run(lawn, inside, [101_000, 2100]), { 1: '1-7', 2: '1-8', 3: '1-9' }), /^2 things stand in a house; the first stands in Kitchen of .*god move 1-8 --in g --at/);
  // one moved out of its room into the open ground is placed there anew, by the same line; `move` with no parent named says where it went itself (`moved`)
  const moved = (at, into) => withParents(reparentOps({ node: 'cup', into, at, on_ground: true }, { nodes: [...nodes, { id: 'cup', kind: 'eden:cup', parent: 'loft', fields: {}, pose: pose(0, 0, 0) }] }).ops, { ground: 'g', nodes: () => nodes, called: (id) => names[id] }).stands;
  assert.match(say(moved([101_000, 0, 2000], 'g')), /^it stands in Kitchen of "The Townhouse" \(house\), not on the open ground: .*`god move 1-9 --in g --at 107\.5,2`$/);
  assert.deepEqual([say(moved([50_000, 0, 0], 'g')), say(moved([-2000, 0, 1000], 'hall'))], [null, null]);
  // as asked: on the open ground, at a point with no parent named, in the room by its id, on a deck
  for (const p of [lawn, [...inside, null], [-2000, 1000, 'hall'], [2000, 10_000]]) assert.equal(say(run(p), { 1: '1-9' }, {}), null, String(p));
});

test('a place that names no parent gets one, and one in the ground over a deck gets the deck; the rest stay as they are', () => {
  let read = 0;
  const run = (ops, may) => withParents(ops, { ground: 'g', nodes: () => { read++; return nodes; }, may, laid: (id) => id === 'deck' });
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

test('a turn given on the ground is written in the frame of what the thing stands in; with none it stands as that does', () => {
  const run = (words, all = nodes) => withParents(requestOfOps(words), { ground: 'g', nodes: () => all }).ops[0];
  const requestOfOps = (words) => { const a = requestOf(words); return resolve(a.req, a.relation ?? {}, { nodes: [] }).ops; };
  // north is a half turn; in the house, a quarter turned, it is a quarter
  assert.deepEqual([run(['place', 'eden:bench', '--at', '101,2', '--facing', 'n']).in, run(['place', 'eden:bench', '--at', '101,2', '--facing', 'n']).yaw], ['hall', 90_000]);
  assert.equal(run(['place', 'eden:bench', '--at', '2,10', '--facing', 'n']).yaw, 180_000, 'an unturned deck');
  const askew = nodes.map((n) => (n.id === 'pier' ? { ...n, pose: pose(0, 0, 0, Math.PI / 2) } : n));
  assert.deepEqual([run(['place', 'eden:bench', '--at', '10,2', '--facing', 'n'], askew).in, run(['place', 'eden:bench', '--at', '10,2', '--facing', 'n'], askew).yaw], ['deck', 90_000], 'a turned deck');
  const [w, , y] = pose(0, 0, 0, Math.PI).orientation, half = withParents([{ op: 'place', kind: 'k', at: [10_000, 0, 2000], on_ground: true, orientation: [w, 0, y, 0] }], { ground: 'g', nodes: () => askew }).ops[0].orientation;
  assert.ok(Math.abs(half[0] - half[2]) < 4 && half[0] > 0, `a quarter is left of a half: ${half}`);
  assert.equal(withParents([{ op: 'place', kind: 'k', at: [10_000, 0, 2000], on_ground: true }], { ground: 'g', nodes: () => askew }).ops[0].yaw, undefined);
});

test('a thing faces another that stands in another parent: both are read on the world\'s plan', () => {
  for (const turn of [0, Math.PI / 2]) {
    // a deck round 10,0 with a lamp 3 m north of its middle in the world, and a tree on the ground further north
    const north = turn ? [3, 0.8, 0] : [0, 0.8, -3];
    const all = [
      { id: 'g', kind: 'eden:ground', parent: 'w', at: [0, 0, 0] }, { id: 'pier', kind: 'eden:pier', parent: 'g', at: [10_000, 0, 0] }, { id: 'deck', kind: 'eden:floor', parent: 'pier', at: [0, 0, 0] },
      { id: 'lamp', kind: 'eden:lamp', parent: 'deck', at: north.map((v) => v * 1000) }, { id: 'tree', kind: 'eden:tree', parent: 'g', at: [10_000, 0, -50_000] },
    ];
    const space = [{ id: 'w', kind: 'souls:place', parent: null }, ...all.map((n) => ({ ...n, pos: n.at.map((v) => v * 1000), rot: pose(0, 0, 0, n.id === 'pier' ? turn : 0).orientation }))];
    const copy = space.map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, fields: n.id === 'deck' ? { 173: 1, 14: [[800, ring(-5, -5, 5, 5)]] } : {}, pose: { at: n.pos ?? [0, 0, 0], orientation: n.rot ?? [Q, 0, 0, 0] } }));
    const yaw = (...words) => { const a = requestOf(['place', 'eden:bench', ...words]), r = resolve(a.req, a.relation, { nodes: all, space }).ops; const o = withParents(r, { ground: 'g', nodes: () => copy }).ops[0]; return [o.in, o.yaw]; };
    const want = turn ? 90_000 : 180_000;
    assert.deepEqual(yaw('--at', '10,0', '--facing', 'lamp'), ['deck', want]);
    assert.deepEqual(yaw('--in', 'g', '--at', '10,0', '--facing', 'lamp'), ['deck', want]);
    assert.deepEqual(yaw('--in', 'deck', '--at', '0,0', '--facing', 'tree'), ['deck', want], 'from a deck to a tree on the ground');
    assert.deepEqual(yaw('--in', 'deck', '--at', '0,0', '--facing', 'lamp'), ['deck', want]);
    assert.deepEqual(yaw('--at', '10,-20', '--facing', 'lamp'), ['g', 0], 'from the ground to a lamp on the deck');
  }
});

test('in a deck named as the parent, x,z stands on the plank there; a height under it is kept, and said', () => {
  const run = (...w) => withParents(opsOf('place', ['eden:stool', '--in', 'deck', '--at', ...w]), { ground: 'g', nodes: () => nodes });
  assert.deepEqual(run('2,10'), { ops: [{ op: 'place', kind: 'eden:stool', in: 'deck', name: 1, at: [2000, 150, 10_000] }], stands: [] });
  assert.deepEqual(run('2,0,10').stands, [{ name: 1, in: 'deck', on: 'pier', under_m: 0.15 }]);
  assert.match(sunkSaid(run('2,0,10').stands), /^it is 0\.15 m down in the planks of pier: .*--at x,z/);
  assert.equal(sunkSaid(run('2,10').stands), null);
  assert.deepEqual(run('2,0.14,10').stands, []);
  assert.deepEqual(run('2,2,10').stands, []);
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
  assert.throws(() => requestOf(['move', 'b', '--in', 'deck', '--beside', 'c']), /no other relation/);
});

test('#11484: what goes round a house stands on the ground; with any part of it on the floor it is the house\'s; with no solids, or upstairs, as by its point', () => {
  // the house's floor is 8 m square round 100,0; a wall is `[x, z, half x, half z, turn, low, high]`, mm
  const wall = (x, z, w, d, low = 0, high = 2800) => [x, z, w, d, 0, low, high], round = [wall(-7000, 0, 300, 7000), wall(7000, 0, 300, 7000), wall(0, 7000, 7000, 300)];
  const run = (solids, o = {}) => {
    const { ops: [at], stands } = withParents([{ op: 'place', kind: 'mine:teapot', name: 1, in: 'g', at: [98_000, 0, 2000], on_ground: true, ...o }], { ground: 'g', nodes: () => nodes, entryOf: (k) => (k === 'mine:teapot' ? { geometry: { bounds_mm: [15_000, 9000, 15_000], solids_mm: solids } } : undefined) });
    return [at.in, stands.length];
  };
  const middle = { at: [100_000, 0, -1000] };
  assert.deepEqual(run(round, middle), ['g', 0]);
  assert.deepEqual(run(round, { ...middle, in: undefined, on_ground: undefined }), ['g', 0], 'with no parent named, and the ground\'s height given');
  assert.deepEqual(run([...round, wall(0, 0, 9000, 9000, 2300, 9000)], middle), ['g', 0], 'its lid is over everybody\'s head');
  assert.deepEqual(run([wall(0, 0, 200, 200), ...round], middle), ['low', 1], 'a post of it in the house: Souls there have to walk round it');
  assert.deepEqual(run([wall(0, 0, 6000, 200)]), ['hall', 1], 'a bench through the open door');
  assert.deepEqual(run([wall(9000, 0, 200, 200)]), ['g', 0], 'its origin alone is in the house');
  assert.deepEqual(run([]), ['hall', 1], 'a rug');
  assert.deepEqual(run([wall(9000, 0, 200, 200, 2300, 2600)]), ['hall', 1], 'a lamp on a long arm, over everybody\'s head');
  assert.deepEqual(run(round, { ...middle, at: [100_000, 3000, -1000], on_ground: undefined }), ['up', 1], 'a height that says the storey is not made the ground');
  assert.deepEqual(run(round, { ...middle, in: 'hall' }), ['hall', 0], 'a room named is kept');
  // so the answer to one put on the ground by name has no "it stands in", but for the one with a post there
  const said = (solids) => notThereSaid(withParents([{ op: 'place', kind: 'mine:teapot', name: 1, in: 'g', at: [98_000, 0, 2000], on_ground: true }], { ground: 'g', nodes: () => nodes, called: (id) => id, entryOf: () => ({ geometry: { solids_mm: solids } }) }).stands, { names: { 1: '1-9' } });
  assert.equal(said([wall(9000, 0, 200, 200)]), null);
  assert.match(said([wall(9000, 0, 200, 200), wall(0, 0, 200, 200)]), /^it stands in hall of house \(house\), not on the open ground: .*`god move 1-9 --in g --at x,z`$/);
  // turned and at half its size it is read as it stands: the wall's middle 3.5 m to the south
  const [s] = solidsOn({ geometry: { solids_mm: [wall(7000, 0, 300, 7000)] } }, { 23: 500_000 }, [100e6, 0, 0], [Math.SQRT1_2, 0, Math.SQRT1_2, 0]);
  assert.deepEqual([s.plan.map((p) => p.map((v) => Math.round(v / 1000))), s.high], [[[96_500, -3350], [96_500, -3650], [103_500, -3650], [103_500, -3350]], 1_400_000]);
  assert.equal(run([wall(7000, 0, 300, 7000)], { ...middle, fields: { 23: 500_000 } })[0], 'low', 'made half as large it stands in the house');
});
