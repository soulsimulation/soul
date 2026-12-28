// soulsimulation/soulsimulation#11484: the ground of a free spot in words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { between, heightPoints, lieOf } from './ground-words.mjs';
import { runSpace } from './space.mjs';

const mm = (ring) => ring.map(([x, z]) => [x * 1000, z * 1000]);
const row = (id, name, kind, more) => ({ id, name, kind: `eden:${kind}@x`, parent: 's-0', pos: [0, 0, 0], ...more });
/** A bench 5 m north of 0,0, a mill 12 m wide whose near wall is 10 m east, a pond, a path, a wood from x 1 on west. */
const world = [
  { id: 'w-0', name: 'a world', kind: 'souls:place@x', parent: null }, { id: 's-0', name: 'ground', kind: 'eden:ground@x', parent: 'w-0', pos: [0, 0, 0] },
  row('b-1', 'old bench', 'bench', { pos: [0, 0, -5_000_000], solids: [[0, 0, 500, 500, 0, 0, 800]] }),
  row('m-1', 'the mill', 'mill', { pos: [16_000_000, 0, 0], solids: [[0, 0, 6000, 6000, 0, 0, 9000]] }),
  row('p-1', 'duck pond', 'pond', { outline: mm([[-60, 30], [-40, 30], [-40, 50], [-60, 50]]) }),
  row('r-1', 'mill path', 'footpath', { line: mm([[-80, 12], [80, 12]]), width: 2000 }),
  row('a-1', 'long wood', 'woodland', { outline: mm([[-20, -20], [1, -20], [1, 20], [-20, 20]]) }),
];
const asked = (high, { nodes = world, arrives = [-30_000, 0], named, no } = {}) => {
  const sent = [];
  return { sent, ask: async (r) => {
    sent.push(r);
    if (r.op === 'space') return r.heights ? { ok: true, ...(high ? { heights: r.heights.map(([x, z]) => high(x / 1000, z / 1000) * 1000) } : {}) } : { ok: true, nodes, at: 7 };
    if (r.op === 'fields') return { ok: true, id: 'w-0', fields: { ...(named ? { 92: named } : {}), ...(arrives ? { 93: arrives } : {}) } };
    return no ?? { ok: true, checked: true, names: {} };
  } };
};
const free = (ask, ...more) => runSpace('free', ['4x4', '--near', '0,0', ...more], { home: tmpdir(), ask, pw: null });

test('how the ground lies: flat, falling to a side, uneven, off the ground, not known', () => {
  const at = (high, sz = [10, 10]) => lieOf(heightPoints([0, 0], sz).map(([x, z]) => high(x, z)), sz);
  assert.equal(at(() => 3000), 'flat (0 cm between the highest and the lowest of 9 points, up to 5 m apart)');
  assert.equal(at((x) => -100 * x), 'falls to the east: 1 m between the highest and the lowest of 9 points, up to 5 m apart; about 10 in 100; corners north-west 1, north-east 0, south-east 0, south-west 1 m over the lowest');
  assert.match(at((x, z) => 50 * z), /^falls to the north: 0\.5 m between the highest and the lowest of 9 points, up to 5 m apart; about 5 in 100;/);
  assert.match(at((x, z) => 50 * x - 50 * z, [10, 4]), /^falls to the south-west: 0\.7 m .* about 7 in 100;/);
  assert.match(at((x, z) => (x || z ? 0 : 900)), /^uneven: 0\.9 m between the highest and the lowest of 9 points, up to 5 m apart; it slopes no one way;/);
  assert.equal(at((x) => (x > 0 ? null : 0)), '3 of 9 points, up to 5 m apart, are off the ground');
  assert.equal(lieOf(null, [4, 4]), 'your copy holds no heights for this ground');
});

test('from a footprint to a shape: the gap from edge to edge, and the way there', () => {
  const rect = [[-2, -2], [2, -2], [2, 2], [-2, 2]];
  assert.deepEqual(between(rect, [[5, -9], [7, -9], [7, 9], [5, 9]]).gap, 3, 'a wall longer than it');
  assert.deepEqual(between(rect, [[0, -6]]), { gap: 4, to: [0, -4] }, 'a thing with no solids');
  assert.equal(between(rect, [[1, 1], [9, 1], [9, 9], [1, 9]]).gap, 0);
});

test('god free says the ground of its spot in six lines, from the copy', async () => {
  const { ask, sent } = asked((x) => -0.05 * x), f = await free(ask);
  assert.deepEqual([f.ok, f.at], [true, [0, 0]], JSON.stringify(f));
  assert.deepEqual(f.ground, [
    'In: long wood (a-1), woodland, 70 % of it.',
    'Ground: falls to the east: 0.2 m between the highest and the lowest of 9 points, up to 2 m apart; about 5 in 100; corners north-west 0.2, north-east 0, south-east 0, south-west 0.2 m over the lowest.',
    'Beside it: north old bench (b-1) 2.5 m; east the mill (m-1) 8 m; nothing within 30 m to the south, west.',
    'Nearest water: duck pond (p-1), 47 m to the south-west.',
    'Nearest path or road: mill path (r-1), 9 m to the south.',
    'Visitors arrive 30 m to the west, at -30,0.',
  ]);
  assert.equal(sent.filter((r) => r.heights).length, 1, 'the heights are asked once');
});

test('several spots: one line each, and one question for all their heights; nothing said that the copy does not hold', async () => {
  const { ask, sent } = asked(() => 0), f = await free(ask, '--most', '3');
  assert.equal(f.spots.length, 3);
  for (const s of f.spots) assert.match(s.ground, /^flat \(0 cm .*\); path: mill path \(r-1\), .*; water: duck pond \(p-1\), /);
  assert.deepEqual([sent.filter((r) => r.heights).length, sent.filter((r) => r.op === 'fields').length, f.ground], [1, 0, undefined]);
  const bare = await free(asked(null, { nodes: world.slice(0, 2), arrives: null }).ask);
  assert.deepEqual(bare.ground, ['In: open ground, no area.', 'Ground: your copy holds no heights for this ground.', 'Beside it: nothing within 30 m to the north, east, south, west.', 'Nearest water: none within 250 m.', 'Nearest path or road: none within 250 m.']);
  const none = await free(asked(() => 0, { no: { ok: false, code: 'edit.overlaps-thing' } }).ask);
  assert.deepEqual([none.at, none.ground], [null, undefined], 'no spot, no ground');
});

test('words that cannot be read do not lose the spot', async () => {
  const { ask } = asked(() => 0), f = await free(async (r) => { if (r.heights) throw Object.assign(new Error('no answer'), { code: 'daemon-timeout' }); return ask(r); });
  assert.deepEqual([f.ok, f.at, f.ground], [true, [0, 0], ['Ground: not read (daemon-timeout).']]);
});

test('a large footprint is read at more points, and the words say how far apart they are: a pit between nine of them is seen', () => {
  const pit = (x, z) => (Math.hypot(x - 10, z - 10) < 7 ? -6000 : 0), at = (sz) => heightPoints([0, 0], sz);
  assert.match(lieOf(at([40, 40]).map(([x, z]) => pit(x, z)), [40, 40]), /^uneven: 6 m between the highest and the lowest of 81 points, up to 5 m apart;/);
  assert.equal(lieOf(at([500, 20]).map(() => 0), [500, 20]), 'flat (0 cm between the highest and the lowest of 55 points, up to 50 m apart)');
  assert.deepEqual([at([4, 6])[0], at([4, 6]).at(-1), at([4, 6]).length], [[-2, -3], [2, 3], 9]);
  assert.match(lieOf(at([60, 12]).map(([x]) => -20 * x), [60, 12]), /^falls to the east: 1\.2 m .* about 2 in 100; corners north-west 1\.2, north-east 0, south-east 0, south-west 1\.2 m/);
});

test('visitors arrive at the place the creator named, by the middle of its box; with none named, at the host\'s point', async () => {
  const square = row('a-9', 'Arrival Square', 'plaza', { outline: mm([[90, 90], [110, 90], [110, 95], [110, 110], [90, 110]]) }), nodes = [...world, square];
  const said = async (more) => (await free(asked(() => 0, { nodes, ...more }).ask)).ground.filter((l) => l.startsWith('Visitors'));
  assert.deepEqual(await said({ named: ['a', 9] }), ['Visitors arrive at Arrival Square (a-9), 141 m to the south-east, at 100,100.']);
  assert.deepEqual(await said({ named: [] }), ['Visitors arrive 30 m to the west, at -30,0.'], 'the empty list names none');
  assert.deepEqual(await said({ named: ['a', 8] }), [], 'a place the copy does not hold: nothing is said');
});

test('beside a very large footprint its neighbour is told, however far that is from the place asked about', async () => {
  const hall = row('h-1', 'long hall', 'hall', { pos: [175_000_000, 0, 0], solids: [[0, 0, 5000, 5000, 0, 0, 9000]] });
  const f = await runSpace('free', ['300x300', '--near', '0,0'], { home: tmpdir(), ask: asked(() => 0, { nodes: [...world.slice(0, 2), hall] }).ask, pw: null });
  assert.equal(f.ground[2], 'Beside it: east long hall (h-1) 20 m; nothing within 30 m to the north, south, west.');
});
