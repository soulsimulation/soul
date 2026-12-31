// soulsimulation/soulsimulation#11484: a large thing across a path, in water or at a door is told so, with clear ground near.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { clearOutside, crosses, NAMED_MOST, withClearGround, withCrosses } from './crosses.mjs';
import { cutOut } from './plan-geometry.mjs';
import { copySpace, overlap } from './space.mjs';

const M = 1_000_000, Q = 2 ** 30, at = (x, z) => [x * M, 0, z * M];
const KINDS = {
  'eden:house': { geometry: { bounds_mm: [10_000, 6000, 6000] } }, 'eden:bench': { geometry: { bounds_mm: [1600, 850, 600] } },
  'eden:boat': { vehicle: {}, geometry: { bounds_mm: [3000, 4000, 5000] } }, 'eden:leaves': { geometry: { bounds_mm: [5000, 100, 5000] } },
  'mine:dragon': { roams: {}, geometry: { bounds_mm: [6000, 3000, 9000] } }, 'eden:bridge': { owner: 'place', geometry: { bounds_mm: [10_000, 3000, 4000] } }, 'eden:punt': { card: { category: 'getting_around' }, geometry: { bounds_mm: [3400, 550, 1350] } },
  'mine:statue': { points: { look: { role: 'stand', at_mm: [0, 0, 4000], yaw_mdeg: 180_000 } }, slots: { look: { admits: 'body', posture: 'stand', stand: 'look', at_mm: [0, 0, 4000] } }, geometry: { bounds_mm: [1000, 2000, 1000] } },
  // two legs 8 m apart, and a beam 3 m up
  'mine:arch': { geometry: { bounds_mm: [9000, 4000, 1000], solids_mm: [[-4000, 0, 300, 300, 0, 0, 3000], [4000, 0, 300, 300, 0, 0, 3000], [0, 0, 4300, 300, 0, 3000, 4000]] } },
};
// A path 3 m wide along x at z 0; a pond round 40,40; a house (own frame turned a quarter) whose door looks along x at -31,40; a name along a line.
const land = [
  { id: 'g', name: 'ground', kind: 'eden:ground@1', parent: null },
  { id: 'p-1', name: 'mill path', kind: 'eden:footpath@1', parent: 'g', pos: at(0, 0), line: [[-60_000, 0], [60_000, 0]], width: 3000 },
  // a statue at 100,100 that Souls look at from 4 m south of it
  { id: 's-1', name: 'statue', kind: 'mine:statue@1', parent: 'g', pos: at(100, 100), solids: [[0, 0, 500, 500, 0, 0, 2000]] },
  { id: 'n-1', name: 'the hills', kind: 'eden:place@1', parent: 'g', pos: at(0, 0), line: [[-90_000, 0], [90_000, 0]], width: 180_000 },
  { id: 'w-1', name: 'pond', kind: 'eden:pond@1', parent: 'g', pos: at(0, 0), outline: [[30_000, 30_000], [50_000, 30_000], [50_000, 50_000], [30_000, 50_000]] },
  { id: 'h-1', name: 'Ada\'s house', kind: 'eden:house@1', parent: 'g', pos: at(-35, 40), rot: [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0], solids: [[0, 0, 4000, 4000, 0, 0, 5000]] },
  { id: 'f-1', name: 'floor', kind: 'eden:floor@1', parent: 'h-1', pos: at(0, 0), level: 0 },
  { id: 'f-2', name: 'upper floor', kind: 'eden:floor@1', parent: 'h-1', pos: [0, 3 * M, 0], level: 1 },
  { id: 'r-1', name: 'hall', kind: 'eden:room@1', parent: 'f-1', pos: at(0, 0), outline: [[-3900, -3900], [3900, -3900], [3900, 3900], [-3900, 3900]], doors: [[0, 4000, 0, 1000]] },
  { id: 'r-2', name: 'loft', kind: 'eden:room@1', parent: 'f-2', pos: at(0, 0), outline: [[-3900, -3900], [3900, -3900], [3900, 3900], [-3900, 3900]], doors: [[0, -4000, 0, 1000]] },
];
const run = (ops, refused) => { let asked = 0; const got = crosses(ops, {
  ground: 'g', refused, entryOf: (k) => KINDS[String(k).split('@')[0]], rowOf: (id) => { const n = land.find((x) => x.id === id); return n && { parent: n.parent, kind: 'eden:house', rot: n.rot?.map((c) => c / Q) }; },
  space: () => { asked++; return copySpace(structuredClone(land)); },
}); return { ...got, asked }; };
const place = (kind, x, z, more = {}) => ({ op: 'place', name: 1, kind, in: 'g', at: at(x, z), ...more });
const over = (...a) => run([place(...a)]).things.flatMap((t) => t.over.map((w) => [w.what, w.id]));

test('a house across a path, half in a pond or before a door is told what is there, and clear ground near', () => {
  assert.deepEqual(over('eden:house', 0, 3), [['path', 'p-1']]);
  assert.deepEqual(over('eden:house', 27, 40), [['water', 'w-1']]);
  // Ada's door is at -31,40 and looks east
  assert.deepEqual(over('eden:house', -25.5, 40), [['doorway', 'h-1']]);
  const [t] = run([place('eden:house', 0, 3)]).things, [x, z] = t.nearest.at;
  const plan = [[x - 5, z - 3], [x + 5, z - 3], [x + 5, z + 3], [x - 5, z + 3]];
  assert.ok(!overlap(plan, [[-60, -1.5], [60, -1.5], [60, 1.5], [-60, 1.5]]) && t.nearest.distance < 4, JSON.stringify(t));
  assert.deepEqual(run([place('eden:house', x, z)]).things, [], 'and there nothing more is said');
});

test('its turn counts, and only what stands on the ground: a path under an arch is free', () => {
  assert.deepEqual(over('eden:house', 0, 5.5), []);
  assert.deepEqual(over('eden:house', 0, 5.5, { yaw: 90_000 }), [['path', 'p-1']]);
  const quarter = Math.round(Math.SQRT1_2 * Q);
  assert.deepEqual(over('eden:house', 0, 5.5, { orientation: [quarter, 0, quarter, 0] }), [['path', 'p-1']]);
  assert.deepEqual(over('mine:arch', 0, 0, { yaw: 90_000 }), [], 'a leg on either side, the beam 3 m up');
  assert.deepEqual(over('mine:arch', 0, 0), [['path', 'p-1']], 'both legs on it');
});

test('nothing is said, and no plan read, of what is small, low, a crossing, carries Souls, or goes into something else', () => {
  for (const o of [place('eden:bench', 0, 0), place('eden:leaves', 0, 0), place('eden:boat', 40, 40), place('eden:punt', 40, 40), place('mine:dragon', 0, 0), place('eden:bridge', 40, 40), place('eden:house', 0, 0, { in: 'r-1' }), place('eden:house', 0, 0, { slot: 1 }), { op: 'set', node: 'h-1' }]) {
    const got = run([o]);
    assert.deepEqual([got.things, got.asked], [[], 0], JSON.stringify(o));
  }
});

test('a thing moved does not stand in its own way, nor before its own door', () => {
  const move = (x, z) => run([{ op: 'move', node: 'h-1', at: at(x, z) }]).things;
  assert.deepEqual(move(-34, 40), []);
  const [t] = move(-34, 3);
  assert.deepEqual([t.id, t.over.map((w) => w.id)], ['h-1', ['p-1']]);
  assert.ok(t.nearest.distance < 8, JSON.stringify(t));
});

test('refused for the way to a seat, it is told ground that is clear of where Souls stand, too', () => {
  const ops = [place('eden:house', 100, 107)], why = { ok: false, code: 'edit.free-place-blocked', detail: 'stand point (100, 104) m on ground (g-1)' };
  assert.deepEqual(run(ops).things, [], 'it crosses nothing: no word of it when the world takes it');
  const got = run(ops, true), [{ nearest: { at: [x, z], distance } }] = got.things;
  assert.ok(distance > 0 && !overlap([[x - 5, z - 3], [x + 5, z - 3], [x + 5, z + 3], [x - 5, z + 3]], [[99.9, 103.9], [100.1, 103.9], [100.1, 104.1], [99.9, 104.1]]), JSON.stringify(got));
  assert.equal(withClearGround(why, got).detail, `${why.detail}; clear ground for it is ${distance} m away: --at ${x},${z}`);
  // the world's own spot is enough, another refusal is not about where, and of two things nobody says which
  for (const a of [{ ...why, code: 'edit.overlaps-thing', detail: 'a goes through b; free spot: (1, 0, 2) m' }, { ...why, code: 'edit.denied' }]) assert.deepEqual(withClearGround(a, got), a);
  assert.deepEqual(withClearGround(why, run([...ops, place('eden:house', 130, 107, { name: 2 })], true)), why);
  assert.deepEqual(withClearGround(why, null), why);
});

test('the answer has a fix for each, one warning beside another, and no more rows than it names', () => {
  const many = run(Array.from({ length: NAMED_MOST + 2 }, (_, i) => place('eden:house', -50 + i * 11, 0, { name: i + 1 })));
  assert.deepEqual([many.things.length, many.more, many.asked], [NAMED_MOST, 2, 1]);
  const row = { over: [{ id: 'p-1', name: 'mill path', what: 'path' }], nearest: { at: [0, 5], distance: 2 } };
  const made = withCrosses({ ok: true, warning: 'first', crosses: [{ ...row, id: 'a-9' }] }, 'pat');
  assert.match(made.crosses[0].fix, /god move a-9 --at 0,5 --creator pat$/);
  assert.match(made.warning, /^first\. it stands across the path mill path \(p-1\), which the world allows; if it isn't meant to, clear ground is 2 m away: `.*god move a-9 --at 0,5/);
  assert.match(withCrosses({ ok: true, crosses: [{ ...row, name: 1 }] }).warning, /2 m away: --at 0,5$/, 'a check placed nothing');
  assert.deepEqual(withCrosses({ ok: true }), { ok: true });
});

test('a large thing among the trees of a wood is told so, with the way to take them away there and ground without any', () => {
  // a pine wood 24 x 23 m, a plant each 3.6 m; grass on the same ground
  const wood = { id: 't-1', name: 'pine wood', kind: 'eden:woodland@1', parent: 'g', pos: at(0, 0), outline: [[-60_000, -58_000], [-36_000, -58_000], [-36_000, -35_000], [-60_000, -35_000]], plants: { density: 0.05, apart: 3.6 } };
  const grass = { ...wood, id: 'm-1', name: 'meadow', kind: 'eden:meadow@1', plants: { density: 0.05, apart: 1.1 } };
  land.push(wood, grass);
  try {
    const [t] = run([place('eden:house', -45, -46)]).things;
    assert.deepEqual(t.over.map((w) => [w.what, w.id]), [['trees', 't-1']], 'the grass is no matter');
    assert.ok(t.over[0].about >= 5 && t.over[0].about <= 15, JSON.stringify(t));
    const [x, z] = t.nearest.at;
    assert.ok(!overlap([[x - 5, z - 3], [x + 5, z - 3], [x + 5, z + 3], [x - 5, z + 3]], [[-60, -58], [-36, -58], [-36, -35], [-60, -35]]), 'clear of the wood');
    assert.deepEqual(over('eden:bench', -45, -46), [], 'a bench under trees is meant');
    assert.deepEqual(over('eden:house', -20, -46), [], 'beside it nothing is said');
    const said = withCrosses({ ok: true, crosses: [{ ...t, id: 'c-9' }] }, 'mars');
    assert.match(said.crosses[0].over[0].fix, /god reshape t-1 --without c-9 --creator mars$/);
    assert.match(said.warning, /^it stands among the trees of pine wood \(t-1\), which may reach into it: `[^`]*god reshape t-1 --without c-9 --creator mars` takes them away there, and the others there may stand elsewhere afterwards; if it isn't meant to, clear ground is [\d.]+ m away: `/);
    assert.doesNotMatch(said.warning, /which the world allows/);
    // its own two ways out are ways out: there nothing more is said, turned or not
    for (const yaw of [0, 45_000, 100_000]) {
      const [u] = run([place('eden:house', -45, -46, { yaw })]).things;
      assert.deepEqual(over('eden:house', ...u.nearest.at, { yaw }), [], `moved, yaw ${yaw}`);
      const c = Math.cos((yaw / 180_000) * Math.PI), s = Math.sin((yaw / 180_000) * Math.PI), full = wood.outline;
      wood.outline = cutOut(full.map((p) => p.map((v) => v / 1000)), [[-7.5, -5.5], [7.5, -5.5], [7.5, 5.5], [-7.5, 5.5]].map(([x, z]) => [-45 + x * c + z * s, -46 + z * c - x * s])).map((p) => p.map((v) => Math.round(v * 1000)));
      assert.deepEqual(over('eden:house', -45, -46, { yaw }), [], `cut out, yaw ${yaw}`);
      wood.outline = full;
    }
    // a path and trees: both are named
    const both = withCrosses({ ok: true, crosses: [{ ...t, id: 'c-9', over: [{ id: 'p-1', name: 'mill path', what: 'path' }, ...t.over] }] });
    assert.match(both.warning, /^it stands across the path mill path \(p-1\), which the world allows, and among the trees of pine wood/);
    // two woods over each other: a command for each, and the words say so
    const twice = withCrosses({ ok: true, crosses: [{ ...t, id: 'c-9', over: [...t.over, { id: 't-2', name: 'firs', what: 'trees', about: 3 }] }] });
    assert.deepEqual(twice.crosses[0].over.map((w) => /reshape (\S+) --without c-9/.exec(w.fix)[1]), ['t-1', 't-2']);
    assert.match(twice.warning, /pine wood \(t-1\), firs \(t-2\), which may reach into it: `[^`]* t-1 --without c-9` takes the first one's away there, and the `fix` of each other wood in `over` its own, and the others there may stand elsewhere afterwards; if/);
    // checked alone it has no id yet: no command that names it
    const asked = withCrosses({ ok: true, crosses: [t] });
    assert.equal(asked.crosses[0].over[0].fix, undefined);
    assert.match(asked.warning, /which may reach into it; if it isn't meant to/);
  } finally { land.splice(land.indexOf(wood), 2); }
});

test('the nearest clear ground outside for a thing in a room, however it is turned: off the house, its door, the path and any floor', () => {
  const plan = copySpace(structuredClone(land)), entryOf = (k) => KINDS[String(k).split('@')[0]], find = (kind, open = () => true) => clearOutside(entryOf(kind), 'r-1', [1000, 0, 1000], { plan, entryOf, open });
  const { at: [x, z], distance } = find('eden:boat'), half = Math.hypot(1.5, 2.5), [px, pz] = plan.pointOf('r-1', [1000, 0, 1000]);
  assert.ok(Math.abs(x + 35) >= 3.9 + half - 0.05 || Math.abs(z - 40) >= 3.9 + half - 0.05, `${x},${z} is off the house whichever way it faces`);
  assert.ok(Math.abs(distance - Math.hypot(x - px, z - pz)) < 0.06);
  assert.ok(find('eden:boat', (a) => a > -20_000).at[0] > -20, 'only where the ground lies open');
  assert.equal(find('eden:boat', () => false), null);
  const twice = clearOutside(entryOf('eden:boat'), 'r-1', [1000, 0, 1000], { plan, entryOf, open: () => true, scale: 2_000_000 });
  assert.ok(Math.abs(twice.at[0] + 35) >= 3.9 + 2 * half - 0.05 || Math.abs(twice.at[1] - 40) >= 3.9 + 2 * half - 0.05, `${twice.at} has room for it at twice its size`);
  assert.equal(clearOutside(undefined, 'r-1', [0, 0, 0], { plan, entryOf, open: () => true }), null, 'a thing with no shape');
});

test('soulsimulation/soulsimulation#12090: a house on a way people walk through is told apart from one at the end of its own path', () => {
  const KIND = { geometry: { bounds_mm: [10_000, 6000, 6000] }, building: { floors: [{ y: 0, polygon: [[-5000, -3000], [5000, -3000], [5000, 3000], [-5000, 3000]] }] } };
  const path = (id, line) => ({ id, name: id, kind: 'eden:footpath@1', parent: 'g', pos: at(0, 0), line, width: 1400 });
  const cut = (paths, x, z, more = {}, kind = KIND) => crosses([{ op: 'place', name: 1, kind: 'eden:cottage', in: 'g', at: at(x, z), ...more.op }], { ground: 'g', entryOf: () => kind, rowOf: () => null, space: () => copySpace(structuredClone([land[0], ...paths])), ...more }).cut;
  const long = path('long', [[-60_000, 0], [0, 0], [60_000, 0]]);
  const [c] = cut([long], 0, 1);
  assert.deepEqual([c.name, c.ways], [1, [{ id: 'long', name: 'long' }]]);
  assert.ok(c.nearest.distance > 0 && c.nearest.distance < 6, JSON.stringify(c.nearest));
  assert.deepEqual(cut([long], 0, 3.5), [], 'along its side: 0.2 m of it under the wall');
  assert.deepEqual(cut([long], 0, 1, { op: { yaw: 90_000 } }).length, 1);
  assert.deepEqual(cut([path('to-the-door', [[0, 0], [0, 20_000]])], 0, 1), [], 'a path that ends there leads to it');
  // its wall (z -3 of its middle) from 0.5 m before the path's end to 2 m past it, and turned round
  for (const by of [-0.5, -0.4, -0.2, 0, 0.2, 0.3, 0.5, 2]) for (const yaw of [0, 180_000]) assert.deepEqual(cut([path('up-to-it', [[0, 0], [0, -20_000]])], 0, 3 - by, { op: { yaw } }), [], `${by} m past the end`);
  // two of its own that meet at the door, wherever it goes along them
  const two = [path('a', [[0, 0], [0, 20_000]]), path('b', [[0, 0], [-20_000, -9000]])];
  for (const z of [-3, 0, 2, 5]) assert.deepEqual(cut(two, 0, z, { leads: ['a', 'b'] }), []);
  // the fork of 29 Dec 2026: three ways that each end under the house
  const fork = [path('a', [[0, 0], [0, 20_000]]), path('b', [[0, 0], [-20_000, -9000]]), path('c', [[20_000, -9000], [0, 0]])];
  assert.deepEqual(cut(fork, 0, 1)[0].ways.map((w) => w.id), ['a', 'b', 'c']);
  assert.deepEqual(cut(fork.slice(0, 2), 0, 1, { leads: ['b'] }), [], 'one that led to it before is no way of others');
  // past the ones an answer names, a house on a way is still told apart
  const row = crosses(Array.from({ length: NAMED_MOST + 2 }, (_, k) => ({ op: 'place', name: k + 1, kind: 'eden:cottage', in: 'g', at: at(k * 11 - 50, 1) })), { ground: 'g', entryOf: () => KIND, rowOf: () => null, space: () => copySpace(structuredClone([land[0], long])) });
  assert.deepEqual([row.things.length, row.more, row.cut.length], [NAMED_MOST, 2, NAMED_MOST + 2]);
  assert.deepEqual(cut([long], 0, 1, {}, { geometry: KIND.geometry }), [], 'a statue or a stage may be meant to stand there');
});
