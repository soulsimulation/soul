// soulsimulation/soulsimulation#12090: the path to a house that goes away is named, with both commands; nothing takes it away by itself.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { pathsLeft, withPathsLeft } from './left-paths.mjs';
import { copySpace, inside } from './space.mjs';

const M = 1_000_000, Q = 2 ** 30, at = (x, z) => [x * M, 0, z * M];
const box = (hx, hz) => [[0, 0, hx, hz, 0, 0, 4000]], path = (id, line, name) => ({ id, name, kind: 'eden:footpath@1', parent: 'g', pos: at(0, 0), line: line.map((p) => p.map((v) => v * 1000)), width: 1400 });
// the cottage of the wishes, its path past a pond, and a lane with two ends at nothing of its own
const land = (...more) => [
  { id: 'g', name: 'ground', kind: 'eden:ground@1', parent: null },
  { id: 'c-1', name: 'Red Cottage', kind: 'eden:cottage@1', parent: 'g', pos: at(-93, 66), solids: box(4000, 3000) },
  path('p-1', [[-92, 69.6], [-92, 76], [-96, 86]], 'footpath'),
  path('l-1', [[-120, 60], [-60, 60]], 'lane'),
  { id: 'w-1', name: 'pond', kind: 'eden:pond@1', parent: 'g', pos: at(0, 0), outline: [[-89, 74.5], [-77, 74.5], [-77, 83.5], [-89, 83.5]].map((p) => p.map((v) => v * 1000)) }, ...more];
const left = (ops, ...more) => { const nodes = land(...more), rows = new Map(nodes.map((n) => [n.id, { ...n, fields: new Map(n.line ? [[16, n.line]] : []) }])); return pathsLeft(ops, { rows, space: copySpace(structuredClone(nodes)), ground: 'g', plansOf: (r) => (r.solids ?? []).map(([x, z, hx, hz]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [r.pos[0] / M + (x + u * hx) / 1000, r.pos[2] / M + (z + k * hz) / 1000])) }); };
const move = (x, z, more = {}) => [{ op: 'move', node: 'c-1', at: [x * 1000, 0, z * 1000], ...more }];

test('the path to a house that is moved is named, with a line to its door there that keeps off the water', () => {
  const { paths_left: [p, ...rest] } = left(move(-68, 64));
  assert.deepEqual([rest.length, p.id, p.end, p.led_to], [0, 'p-1', [-92, 69.6], { id: 'c-1', name: 'Red Cottage' }]);
  assert.deepEqual([p.line[0], p.line.at(-1)], [[-67, 67.6], [-96, 86]], 'its end is where it was before the door, the other stays');
  const pond = [[-89, 74.5], [-77, 74.5], [-77, 83.5], [-89, 83.5]];
  for (const [i, b] of p.line.slice(1).entries()) for (let t = 0; t <= 1; t += 0.01) assert.ok(!inside(pond, [0, 1].map((k) => p.line[i][k] + t * (b[k] - p.line[i][k]))), JSON.stringify(p.line));
  // turned half round, its door is on the other side
  assert.deepEqual(left(move(-68, 64, { yaw: 180_000 })).paths_left[0].line[0], [-69, 60.4]);
});

test('the new line goes through nothing: not before the door, not along what is kept of the old way; else there is none', () => {
  const stone = (x, z) => ({ id: 's-1', name: 'stone', kind: 'eden:stone@1', parent: 'g', pos: at(x, z), solids: box(300, 300) });
  assert.ok(left(move(-68, 64)).paths_left[0].line);
  // a stone 1.2 m before the door, and a pond's edge there
  const barred = left(move(-68, 64), stone(-67, 68.8)).paths_left[0];
  assert.deepEqual([barred.line, barred.new_end], [undefined, [-67, 67.6]]);
  assert.equal(left(move(-68, 64), { id: 'w-2', name: 'pool', kind: 'eden:pond@1', parent: 'g', pos: at(0, 0), outline: [[-70, 68], [-64, 68], [-64, 72], [-70, 72]].map((p) => p.map((v) => v * 1000)) }).paths_left[0].line, undefined);
  // moved onto its own path and turned round: what is kept does not run through it
  const [on] = left(move(-94, 81, { yaw: 180_000 })).paths_left, house = [[-98, 78], [-90, 78], [-90, 84], [-98, 84]];
  if (on.line) for (const [i, b] of on.line.slice(2).entries()) for (let t = 0; t <= 1; t += 0.01) assert.ok(!inside(house, [0, 1].map((k) => on.line[i + 1][k] + t * (b[k] - on.line[i + 1][k]))), JSON.stringify(on.line));
  assert.match(withPathsLeft({ ok: true, paths_left: [barred] }).paths_left[0].no_line, /^no clear line to -67,67\.6 was found/);
});

test('many things taken away at once are looked through quickly', () => {
  const huts = Array.from({ length: 3000 }, (_, k) => ({ id: `h-${k}`, name: `hut ${k}`, kind: 'eden:hut@1', parent: 'g', pos: at(100 + (k % 60) * 5, Math.floor(k / 60) * 5), solids: box(1000, 1000) })), t = performance.now();
  assert.equal(left([...huts.slice(0, 500).map((h) => ({ op: 'remove', node: h.id })), { op: 'remove', node: 'c-1' }], ...huts).paths_left.length, 1);
  assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms`);
});

test('taken away, it leaves the path with no new line; a small step, a path that leads on to something else and one sent along are not named', () => {
  assert.deepEqual(left([{ op: 'remove', node: 'c-1' }]).paths_left, [{ id: 'p-1', name: 'footpath', end: [-92, 69.6], led_to: { id: 'c-1', name: 'Red Cottage' } }]);
  assert.deepEqual(left(move(-93, 65.5)), {});
  assert.deepEqual(left(move(-68, 64), { id: 's-1', name: 'shop', kind: 'eden:shop@1', parent: 'g', pos: at(-88, 72), solids: box(2500, 2500) }), {});
  assert.equal(left(move(-68, 64), { id: 'b-1', name: 'lamp', kind: 'eden:lamp_post@1', parent: 'g', pos: at(-91, 71), solids: box(150, 150) }).paths_left.length, 1, 'a lamp is nothing a path leads to');
  assert.equal(left(move(-68, 64), { id: 'b-2', name: 'bench', kind: 'eden:bench@1', parent: 'g', pos: at(-90, 70.3), solids: box(800, 300) }).paths_left.length, 1, 'nor a bench by the door');
  assert.deepEqual(left([...move(-68, 64), { op: 'remove', node: 'p-1' }]), {});
  assert.deepEqual(left([{ op: 'move', node: 'w-1', at: [0, 0, 0] }]), {});
});

test('the answer says what it led to and gives the command that lays it anew and the one that takes it out', () => {
  const a = withPathsLeft({ ok: true, ...left(move(-68, 64)) }, 'c_1'), [p] = a.paths_left;
  assert.match(p.says, /^it led to "Red Cottage", ends at -92,69\.6 and leads to nothing now; it was left as it is$/);
  assert.match(p.fix, /god batch '\[\{"op":"set","node":"p-1","field":16,"value":\[\[-67000,67600\],.*\[-96000,86000\]\]\}\]' --creator c_1$/);
  assert.match(p.take_out, /god remove p-1 --creator c_1$/);
  assert.equal(p.line, undefined);
  const none = { ok: true };
  assert.equal(withPathsLeft(none), none);
});
