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
const asked = (high, { nodes = world, arrives = [-30_000, 0], no } = {}) => {
  const sent = [];
  return { sent, ask: async (r) => {
    sent.push(r);
    if (r.op === 'space') return r.heights ? { ok: true, ...(high ? { heights: r.heights.map(([x, z]) => high(x / 1000, z / 1000) * 1000) } : {}) } : { ok: true, nodes, at: 7 };
    if (r.op === 'fields') return { ok: true, id: 'w-0', fields: arrives ? { 93: arrives } : {} };
    return no ?? { ok: true, checked: true, names: {} };
  } };
};
const free = (ask, ...more) => runSpace('free', ['4x4', '--near', '0,0', ...more], { home: tmpdir(), ask, pw: null });

test('how the ground lies: flat, falling to a side, uneven, off the ground, not known', () => {
  const at = (high, sz = [10, 10]) => lieOf(heightPoints([0, 0], sz).map(([x, z]) => high(x, z)), sz);
  assert.equal(at(() => 3000), 'flat (0 cm from its highest to its lowest point)');
  assert.equal(at((x) => -100 * x), 'falls to the east: 1 m from its highest to its lowest point, about 10 in 100; corners north-west 1, north-east 0, south-east 0, south-west 1 m over the lowest');
  assert.match(at((x, z) => 50 * z), /^falls to the north: 0\.5 m from its highest to its lowest point, about 5 in 100;/);
  assert.match(at((x, z) => 50 * x - 50 * z, [10, 4]), /^falls to the south-west: 0\.7 m .* about 7 in 100;/);
  assert.match(at((x, z) => (x || z ? 0 : 900)), /^uneven: 0\.9 m from its highest to its lowest point, sloping no one way;/);
  assert.equal(at((x) => (x > 0 ? null : 0)), '3 of 9 points under it are off the ground');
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
    'Ground: falls to the east: 0.2 m from its highest to its lowest point, about 5 in 100; corners north-west 0.2, north-east 0, south-east 0, south-west 0.2 m over the lowest.',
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
