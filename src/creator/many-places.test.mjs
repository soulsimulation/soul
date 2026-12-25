// `place --each` and `place --scatter`: a small world with a pond, a river, a road, a house with a door, a square, a bench on
// it and one by the road, a Soul, a helper's claimed area and a bank.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asksMany, DOOR_M, eachSpots, GAP_M, guardOf, manyOf, placesOf, regionOf, scatterSpots, sendMany, SOUL_M } from './many-places.mjs';
import { copySpace, inside, overlap, SPOT_TAKEN } from './space.mjs';
import { requestOf } from './souls-god.mjs';

const mm = (ring) => ring.map((p) => p.map((v) => v * 1000)), sq = (x0, z0, x1, z1) => mm([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
const at = (x, z) => ({ pos: [x * 1e6, 0, z * 1e6] });
const rows = [
  { id: 'g-1', name: 'world', kind: 'eden:world@1', parent: null },
  { id: 'g-2', name: 'ground', kind: 'eden:ground@1', parent: 'g-1' },
  { id: 'g-3', name: 'pond', kind: 'eden:pond@1', parent: 'g-2', outline: sq(0, 0, 10, 10) },
  { id: 'g-4', name: 'river', kind: 'eden:river@1', parent: 'g-2', line: mm([[-30, 20], [30, 20]]), width: 6000, water: true },
  { id: 'g-5', name: 'road', kind: 'eden:footpath@1', parent: 'g-2', line: mm([[-30, -10], [30, -10]]), width: 4000 },
  { id: 'g-6', name: 'house', kind: 'eden:house@1', parent: 'g-2', ...at(-15, 5), solids: [[0, 0, 3000, 3000, 0, 0, 3000]] },
  { id: 'g-7', name: 'door', kind: 'eden:door@1', parent: 'g-6', pos: [0, 0, -3e6] },
  { id: 'g-8', name: 'square', kind: 'eden:square@1', parent: 'g-2', outline: sq(12, -4, 24, 8) },
  { id: 'g-9', name: 'bench', kind: 'eden:bench@1', parent: 'g-2', ...at(18, 2), solids: [[0, 0, 900, 300, 0, 0, 450]] },
  { id: 'g-10', name: 'bench', kind: 'eden:bench@1', parent: 'g-2', ...at(-5, -7), solids: [[0, 0, 900, 300, 0, 0, 450]] },
  { id: 'g-11', name: 'Bea', kind: 'souls:body@1', parent: 'g-2', soul: 'b-1', ...at(-8, 0) },
  { id: 'g-12', name: 'Birch Hill', kind: 'eden:place@1', parent: 'g-2', outline: sq(-30, -30, 30, 30) },
];
const nodes = rows.map(({ id, kind, parent, outline, line, width, water }) => ({ id, kind, parent, fields: { ...(outline ? { 11: outline } : {}), ...(line ? { 16: line, 17: width } : {}), ...(water ? { 18: 0 } : {}) } }));
const entries = { 'eden:tree': { geometry: { bounds_mm: [2000, 6000, 2000] } }, 'eden:lamp': { geometry: { bounds_mm: [400, 3000, 400] } } };
const entryOf = (k) => entries[String(k).split('@')[0]], claims = [{ id: 'c:1', area: [-30, 10, -20, 17] }];
/** A bank along x 25 to 30: 2 m up for each metre. */
const lift = (x, z) => (Math.abs(x) > 40 || Math.abs(z) > 40 ? null : x > 25 ? (x - 25) * 2 : 0);
const made = (more = {}) => { const space = copySpace(rows.map((r) => ({ ...r }))); return { space, entryOf, guard: guardOf({ space, nodes, lift, claims, souls: [[-8, 0]], within: ['g-12'], ...more }) }; };
const hill = [[[-30, -30], [30, -30], [30, 30], [-30, 30]]];
const box = ([x, z], [w, d], m = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * (w / 2 + m), z + b * (d / 2 + m)]);

test('a wood on a hill: not in the water, on the road, in the house or on the square, before the door, by a Soul, on a bank or in a helper\'s area, and room to walk between', () => {
  const w = made(), spots = scatterSpots({ rings: hill, kinds: ['eden:tree'], n: 48, seed: 'a' }, w);
  assert.equal(spots.length, 48);
  for (const s of spots) {
    const plan = box(s.at, s.size), clear = (ring, m = 0) => assert.ok(!overlap(box(s.at, s.size, m), ring), `${s.at} ${JSON.stringify(ring)}`);
    clear([[0, 0], [10, 0], [10, 10], [0, 10]]); clear([[-30, 17], [30, 17], [30, 23], [-30, 23]]); clear([[-30, -12], [30, -12], [30, -8], [-30, -8]]);
    clear([[-18, 2], [-12, 2], [-12, 8], [-18, 8]], GAP_M); clear([[12, -4], [24, -4], [24, 8], [12, 8]]); clear([[-30, 10], [-20, 10], [-20, 17], [-30, 17]]);
    assert.ok(Math.hypot(s.at[0] + 15, s.at[1] - 2) >= DOOR_M && Math.hypot(s.at[0] + 8, s.at[1]) >= SOUL_M, 'the door and Bea');
    assert.ok(Math.max(...plan.map((c) => c[0])) < 27, 'not up the bank');
  }
  for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(!overlap(box(a.at, a.size, GAP_M / 2), box(b.at, b.size, GAP_M / 2)), 'apart');
  assert.deepEqual(scatterSpots({ rings: hill, kinds: ['eden:tree'], n: 48, seed: 'a' }, made()), spots, 'the same words, the same spots');
  const again = scatterSpots({ rings: hill, kinds: ['eden:tree'], n: 48, seed: 'a', avoid: [spots[3].at] }, made());
  assert.ok(!again.some((s) => Math.hypot(s.at[0] - spots[3].at[0], s.at[1] - spots[3].at[1]) < 0.3), 'a refused spot is not given again');
  assert.deepEqual(new Set(scatterSpots({ rings: hill, kinds: ['eden:tree', 'eden:lamp'], n: 30 }, made()).map((s) => s.kind)), new Set(['eden:tree', 'eden:lamp']));
});

test('each thing that keeps a spot free is told apart, and a helper stays in its own area', () => {
  const { guard } = made(), t = [2, 2];
  assert.deepEqual([[5, 5], [0, 20], [0, -10], [18, 2], [-15, 0.8], [-8, 1], [-25, 13], [28, 0], [39.8, 0], [-5, 8]].map((p) => guard(p, t)), ['water', 'water', 'road', 'court', 'door', 'soul', 'claim', 'steep', 'edge', null]);
  const own = made({ claim: 'c:1' }).guard;
  assert.deepEqual([own([-25, 13], t), own([-5, 8], t)], [null, 'claim']);
});

test('too many for the place: how many do fit, and what is in the way', () => {
  assert.throws(() => scatterSpots({ rings: [[[-1, -1], [11, -1], [11, 11], [-1, 11]]], kinds: ['eden:tree'], n: 40 }, made()), (e) => e.code === 'scatter.no-room' && /in the way: water/.test(e.message));
  assert.throws(() => scatterSpots({ rings: [[[-6, 9], [0, 9], [0, 15], [-6, 15]]], kinds: ['eden:tree'], n: 40 }, made()), (e) => e.fits > 0 && e.fits < 10 && e.message.startsWith(`only ${e.fits} of 40 fit`));
});

test('a lamp at each bench: one beside each, on its square too, never on the road, each kept clear of the last', () => {
  const w = made(), spots = eachSpots(['g-9', 'g-10'], 'eden:lamp', { ...w, entries, ground: 'g-2' });
  assert.deepEqual(spots.map((s) => s.of), ['g-9', 'g-10']);
  for (const [s, b] of [[spots[0], [18, 2]], [spots[1], [-5, -7]]]) assert.ok(Math.hypot(s.at[0] - b[0], s.at[1] - b[1]) < 3 && !overlap(box(s.at, [0.4, 0.4]), box(b, [1.8, 0.6])), JSON.stringify(s));
  assert.ok(spots[1].at[1] > -8 + 0.2, 'off the road');
  const two = eachSpots(['g-9', 'g-9'], 'eden:lamp', { ...made(), entries, ground: 'g-2' });
  assert.ok(!overlap(box(two[0].at, [0.4, 0.4]), box(two[1].at, [0.4, 0.4])), 'a second is not put in the first');
  const ops = placesOf(spots, { space: w.space, ground: 'g-2', kind: 'eden:lamp' });
  assert.deepEqual(ops.map((o) => [o.op, o.name, o.kind, o.in, o.on_ground]), [['place', 1, 'eden:lamp', 'g-2', true], ['place', 2, 'eden:lamp', 'g-2', true]]);
  assert.ok(Math.abs(ops[0].at[0] / 1000 - spots[0].at[0]) < 0.002 && ops[0].at[1] === 0);
  assert.throws(() => eachSpots(['g-9'], 'eden:lamp', { ...made(), guard: () => 'thing', entries, ground: 'g-2', called: () => 'the bench' }), (e) => /^the bench: .*Nothing placed: leave it out with --not g-9/.test(e.message));
});

test('where to scatter: a named area, a thing with an outline, a circle, a rectangle, round a thing', () => {
  const { space } = made(), named = (words) => (words === 'Birch Hill' ? { within: { name: 'Birch Hill', rings: hill, ids: ['g-12'] } } : /^g-/.test(words) ? { in: words } : { ok: false, code: 'select.area-unknown', detail: 'no area', choices: ['Birch Hill'] });
  assert.deepEqual(regionOf({ in: 'Birch Hill' }, space, named), { rings: hill, name: 'Birch Hill', ids: ['g-12'] });
  assert.deepEqual(regionOf({ in: 'g-8' }, space, named).ids, ['g-8']);
  assert.deepEqual(regionOf({ rect: '1,2,4,6' }, space, named).rings, [[[-1, -1], [3, -1], [3, 5], [-1, 5]]]);
  for (const w of [{ circle: '18,2,5' }, { near: 'g-9', radius: '5' }]) { const [r] = regionOf(w, space, named).rings; assert.ok(inside(r, [18, 6.8]) && !inside(r, [18, 7.1])); }
  assert.throws(() => regionOf({ in: 'g-9' }, space, named), { code: 'place.no-area' });
  assert.throws(() => regionOf({ in: 'moon' }, space, named), (e) => e.code === 'select.area-unknown' && e.choices.length === 1);
  assert.throws(() => regionOf({ circle: '1,2' }, space, named), { code: 'place.flag' });
});

test('the words: what goes with --each and with --scatter, as an edit and as a check', () => {
  assert.ok(asksMany(['lamp', '--each', 'bench']) && !asksMany(['lamp', '--near', 'bench']));
  assert.deepEqual(requestOf(['place', 'eden:lamp', '--each', 'eden:bench', '--in', 'park', '--not', 'a-1']).req, { op: 'edit', world: { verb: 'place', each: 'eden:bench', in: 'park', not: 'a-1', kind: 'eden:lamp' } });
  assert.deepEqual(requestOf(['check', 'place', 'eden:tree,eden:pine', '--scatter', '12', '--in', 'Birch Hill']).req, { op: 'check', world: { verb: 'place', scatter: '12', in: 'Birch Hill', kind: 'eden:tree,eden:pine' } });
  for (const bad of [['tree', '--scatter', '0', '--in', 'x'], ['tree', '--scatter', '65', '--in', 'x'], ['tree', '--scatter', '5'], ['tree', '--scatter', '5', '--in', 'x', '--circle', '1,2,3'], ['tree', '--scatter', '5', '--near', '1,2'], ['a,b', '--each', 'bench'], ['--each', 'bench'], ['tree', '--scatter', '3', '--each', 'bench'], ['tree', '--each', 'bench', '--gap', '2']]) assert.throws(() => manyOf(bad), { code: 'usage' }, bad.join(' '));
  assert.throws(() => requestOf(['place', 'lamp', '--each', 'bench', '--when-clear']), { code: 'usage' });
});

test('a spot the world refuses is passed over and another chosen; any other refusal is told as it is', async () => {
  const asked = [], send = (answers) => async (avoid) => { asked.push(avoid.map((p) => p[0])); return answers.shift(); };
  assert.deepEqual(await sendMany(send([{ ok: false, code: 'edit.overlaps-thing', spot: [1, 1] }, { ok: false, code: 'edit.claimed', spot: [2, 2] }, { ok: true }]), SPOT_TAKEN), { ok: true, passed: 2 });
  assert.deepEqual(asked, [[], [1], [1, 2]]);
  assert.deepEqual(await sendMany(send([{ ok: false, code: 'edit.unknown-kind', spot: [1, 1] }]), SPOT_TAKEN), { ok: false, code: 'edit.unknown-kind', spot: [1, 1] });
});
