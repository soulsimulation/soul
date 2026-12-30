// `place --each` and `place --scatter`: a small world with a pond, a river, a road, a house with a door, a square, a bench on
// it and one by the road, a Soul, a helper's claimed area and a bank.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asksMany, besideAlready, DOOR_M, eachSpots, GAP_M, guardOf, manyOf, placesOf, regionOf, scatterSpots, sendMany, SOUL_M, spotBlocking } from './many-places.mjs';
import { copySpace, inside, overlap, relationSpots, SPOT_TAKEN } from './space.mjs';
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
  const again = made(), [one] = eachSpots(['g-9'], 'eden:lamp', { ...again, entries, ground: 'g-2' }), [, two] = eachSpots(['g-10', 'g-9'], 'eden:lamp', { ...again, entries, ground: 'g-2' });
  assert.ok(!overlap(box(one.at, [0.4, 0.4]), box(two.at, [0.4, 0.4])), 'a second is not put in the first');
  // the spots kept from before stay, in the order of the things, and a new one goes round them
  const kept = { 'g-10': { in: 'g-2', at: [-5, -6], yaw: 0 }, 'g-9': { in: 'g-2', at: one.at, yaw: 0 } }, w3 = made(), looked = [];
  assert.deepEqual(eachSpots(['g-9', 'g-10'], 'eden:lamp', { ...w3, entries, ground: 'g-2', kept }).map((s) => [s.of, s.at]), [['g-9', one.at], ['g-10', [-5, -6]]]);
  const [new9] = eachSpots(['g-9', 'g-10'], 'eden:lamp', { ...made(), entries, ground: 'g-2', kept: { 'g-10': { in: 'g-2', at: one.at, yaw: 0 } }, guard: (p) => { looked.push(p); return null; } });
  assert.ok(looked.length && looked.every((p) => Math.hypot(p[0] - 18, p[1] - 2) < 4) && !overlap(box(new9.at, [0.4, 0.4]), box(one.at, [0.4, 0.4])), 'looked for by its own bench only, and not in the kept one');
  const ops = placesOf(spots, { space: w.space, ground: 'g-2', kind: 'eden:lamp' });
  assert.deepEqual(ops.map((o) => [o.op, o.name, o.kind, o.in, o.on_ground]), [['place', 1, 'eden:lamp', 'g-2', true], ['place', 2, 'eden:lamp', 'g-2', true]]);
  assert.ok(Math.abs(ops[0].at[0] / 1000 - spots[0].at[0]) < 0.002 && ops[0].at[1] === 0);
  assert.throws(() => eachSpots(['g-9'], 'eden:lamp', { ...made(), guard: () => 'thing', entries, ground: 'g-2', called: () => 'the bench' }), (e) => /^the bench: .*Nothing placed: leave it out with --not g-9/.test(e.message));
});

// an inn 12 m by 6 of two rooms side by side, and one room over both; a stool 0.5 m from the first room's wall, one in the
// middle of the second, one upstairs over a full kitchen; a store no wider than its crate
const inn = () => copySpace([
  { id: 'h-1', name: 'ground', kind: 'eden:ground@1', parent: null },
  { id: 'h-2', name: 'inn', kind: 'eden:cottage@1', parent: 'h-1', ...at(50, 0) }, { id: 'h-3', name: 'floor', kind: 'eden:floor@1', parent: 'h-2', pos: [0, 0, 0] }, { id: 'h-4', name: 'upper floor', kind: 'eden:floor@1', parent: 'h-2', pos: [0, 3e6, 0] },
  { id: 'h-5', name: 'hall', kind: 'eden:room@1', parent: 'h-3', ...at(-3, 0), outline: sq(-3, -3, 3, 3) }, { id: 'h-6', name: 'kitchen', kind: 'eden:room@1', parent: 'h-3', ...at(3, 0), outline: sq(-3, -3, 3, 3) },
  { id: 'h-7', name: 'loft', kind: 'eden:room@1', parent: 'h-4', pos: [0, 0, 0], outline: sq(-6, -3, 6, 3) },
  { id: 'h-8', name: 'stool', kind: 'eden:stool@1', parent: 'h-5', ...at(2.3, 0), solids: [[0, 0, 200, 200, 0, 0, 450]] }, { id: 'h-9', name: 'stool', kind: 'eden:stool@1', parent: 'h-6', ...at(0, 0), solids: [[0, 0, 200, 200, 0, 0, 450]] },
  { id: 'h-10', name: 'stool', kind: 'eden:stool@1', parent: 'h-7', ...at(-3, 0), solids: [[0, 0, 200, 200, 0, 0, 450]] },
  { id: 'h-11', name: 'store', kind: 'eden:room@1', parent: 'h-1', ...at(80, 0), outline: sq(-0.6, -0.6, 0.6, 0.6) }, { id: 'h-12', name: 'crate', kind: 'eden:crate@1', parent: 'h-11', ...at(0, 0), solids: [[0, 0, 500, 500, 0, 0, 1000]] },
  { id: 'h-13', name: 'store', kind: 'eden:room@1', parent: 'h-1', ...at(90, 0), outline: sq(-0.6, -0.6, 0.6, 0.6) }, { id: 'h-14', name: 'crate', kind: 'eden:crate@1', parent: 'h-13', ...at(0, 0), solids: [[0, 0, 500, 500, 0, 0, 1000]] },
]);
const ROOMS = { 'h-8': [44, -3, 50, 3], 'h-9': [50, -3, 56, 3], 'h-10': [44, -3, 56, 3] };
const roomRing = (id) => { const [a, b, c, d] = ROOMS[id]; return [[a, b], [c, b], [c, d], [a, d]]; };

test('beside a thing in a room is in that room, on its storey: half a metre from a wall too, by --each, --near, --against and --between', () => {
  const world = (space) => ({ space, entries, ground: 'h-1', guard: () => null }), space = inn(), spots = eachSpots(Object.keys(ROOMS), 'eden:lamp', world(space));
  assert.deepEqual(spots.map((s) => [s.of, s.in]), [['h-8', 'h-5'], ['h-9', 'h-6'], ['h-10', 'h-7']]);
  for (const s of spots) assert.ok(box(s.at, [0.4, 0.4]).every((c) => inside(roomRing(s.of), c)), `${s.of} at ${s.at}`);
  // the loft's stool stands over the hall: a lamp beside each may stand over the other, on its own floor
  for (const rel of [{ near: 'h-8' }, { against: 'h-8' }, { against: 'h-9' }, { near: 'h-10' }]) {
    const [s] = relationSpots(rel, { kind: 'eden:lamp' }, world(inn())), id = Object.values(rel)[0];
    assert.ok(box(s.at, [0.4, 0.4]).every((c) => inside(roomRing(id), c)), `${JSON.stringify(rel)} at ${s.at}`);
  }
  const two = inn();
  two.add({ id: 'h-20', name: 'stool', kind: 'eden:stool@1', parent: 'h-6', pos: [2e6, 0, 0], solids: [[0, 0, 200, 200, 0, 0, 450]] });
  const [mid] = relationSpots({ between: ['h-9', 'h-20'] }, { kind: 'eden:lamp' }, world(two));
  assert.ok(Math.hypot(mid.at[0] - 54, mid.at[1]) < 0.01 && mid.in === 'h-6', JSON.stringify(mid));
  // nothing of the kitchen's is in the way in the hall; what stands in the room still is
  const full = inn();
  full.add({ id: 'h-21', name: 'rug', kind: 'eden:crate@1', parent: 'h-6', pos: [0, 0, 0], solids: [[0, 0, 2900, 2900, 0, 0, 1000]] });
  assert.throws(() => relationSpots({ near: 'h-9' }, { kind: 'eden:lamp' }, world(full)), { code: 'place.no-room' });
  full.add({ id: 'h-22', name: 'rug', kind: 'eden:crate@1', parent: 'h-5', pos: [0, 0, 0], solids: [[0, 0, 2900, 2900, 0, 0, 1000]] });
  const [up] = relationSpots({ near: 'h-10' }, { kind: 'eden:lamp' }, world(full));
  assert.ok(up.in === 'h-7' && Math.hypot(up.at[0] - 47, up.at[1]) < 0.8, `right by its stool, though the hall below is full: ${up.at}`);
});

test('things without room beside them are all named at once, and those that have one already are counted', () => {
  const space = inn(), w = { space, entries, ground: 'h-1', guard: () => null, called: (id) => `crate ${id}` };
  assert.throws(() => eachSpots(['h-9', 'h-12', 'h-14'], 'eden:lamp', w), (e) => e.code === 'place.no-room' && e.message.startsWith('no room beside 2 of the 3: crate h-12; crate h-14. Nothing placed: for the other 1 send the same words with --not') && e.without.join() === 'h-12,h-14');
  const rows = [{ id: 'h-30', kind: 'eden:lamp@1', parent: 'h-6', pos: [1e6, 0, 0] }, { id: 'h-31', kind: 'eden:lamp@1', parent: 'h-7', pos: [3e6, 0, 0] }], lit = inn();
  for (const r of rows) lit.add({ ...r, name: 'lamp', solids: [[0, 0, 200, 200, 0, 0, 3000]] });
  assert.deepEqual(besideAlready(['h-8', 'h-9', 'h-10'], 'eden:lamp', rows, lit), ['h-9'], 'not the one across the wall, nor the one upstairs, 5.5 m from its stool');
  assert.deepEqual(besideAlready(['h-9'], 'eden:lamp', rows, lit, 0.3), []);
});

test('a scattered thing lies wholly in the place asked for, and a count that is said to fit does', () => {
  const ring = (x, z, r) => Array.from({ length: 32 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 16), z + r * Math.sin((i * Math.PI) / 16)]);
  assert.throws(() => scatterSpots({ rings: [ring(-5, 8, 0.4)], kinds: ['eden:tree'], n: 1 }, made()), (e) => e.fits === 0 && /^none fits there .*the edge of the place asked for/.test(e.message));
  for (const s of scatterSpots({ rings: [ring(-5, 8, 4)], kinds: ['eden:lamp'], n: 6 }, made())) assert.ok(box(s.at, s.size).every((c) => inside(ring(-5, 8, 4), c)), `${s.at}`);
  for (let i = 0; i < 20; i++) {
    const rings = [ring(-5, 12, 2.2 + i / 10)], ask = (n) => scatterSpots({ rings, kinds: ['eden:tree'], n, seed: `wood ${i}` }, made());
    let fits; try { ask(64); } catch (e) { fits = e.fits; }
    assert.ok(fits > 0, `${i}: ${fits}`);
    assert.equal(ask(fits).length, fits, `${i}: ${fits} fit`);
  }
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
  assert.equal(requestOf(['place', 'eden:lamp', '--each', 'eden:bench', '--expect', '35-0a1b2c3d']).req.world.expect, '35-0a1b2c3d');
  assert.deepEqual(requestOf(['check', 'place', 'eden:tree,eden:pine', '--scatter', '12', '--in', 'Birch Hill']).req, { op: 'check', world: { verb: 'place', scatter: '12', in: 'Birch Hill', kind: 'eden:tree,eden:pine' } });
  for (const bad of [['tree', '--scatter', '0', '--in', 'x'], ['tree', '--scatter', '257', '--in', 'x'], ['tree', '--scatter', '5'], ['tree', '--scatter', '5', '--in', 'x', '--circle', '1,2,3'], ['tree', '--scatter', '5', '--near', '1,2'], ['a,b', '--each', 'bench'], ['--each', 'bench'], ['tree', '--scatter', '3', '--each', 'bench'], ['tree', '--each', 'bench', '--gap', '2']]) assert.throws(() => manyOf(bad), { code: 'usage' }, bad.join(' '));
  assert.throws(() => requestOf(['place', 'lamp', '--each', 'bench', '--when-clear']), { code: 'usage' });
});

test('the spot that covers or cuts off where somebody stands to take a seat: the nearest on that storey', () => {
  const space = inn(), spots = [{ in: 'h-5', at: [47, 0] }, { in: 'h-7', at: [47.2, 0] }, { in: 'h-1', at: [48, 0] }], said = (x, floor, why = 'cover') => `slot 1 of the chair c (h-8) is free, and this edit would ${why} its stand point (${x}, 0.00) m on ${floor === 'h-4' ? 'loft (old)' : 'floor 3'} (${floor})${why === 'cut' ? ' off from the open ground' : ''}: a Soul could not walk there`;
  assert.deepEqual([spotBlocking(said('-2.70', 'h-3'), spots, space), spotBlocking(said('-2.70', 'h-4', 'cut'), spots, space), spotBlocking(said('47.00', 'h-1'), spots, space)], [[47, 0], [47.2, 0], [48, 0]]);
  assert.deepEqual([spotBlocking('a pipe lies there', spots, space), spotBlocking(undefined, spots, space), spotBlocking(said('0', 'h-99'), spots, space)], [null, null, null]);
});

test('a spot the world refuses is passed over and another chosen; any other refusal is told as it is', async () => {
  const asked = [], send = (answers) => async ({ avoid = [] }) => { asked.push(avoid.map((p) => p[0])); return answers.shift(); };
  assert.deepEqual(await sendMany(send([{ ok: false, code: 'edit.overlaps-thing', spot: [1, 1] }, { ok: false, code: 'edit.claimed', spot: [2, 2] }, { ok: true }]), SPOT_TAKEN), { ok: true, passed: 2 });
  assert.deepEqual(asked, [[], [1], [1, 2]]);
  assert.deepEqual(await sendMany(send([{ ok: false, code: 'edit.unknown-kind', spot: [1, 1] }]), SPOT_TAKEN), { ok: false, code: 'edit.unknown-kind', spot: [1, 1] });
});

test('things the world leaves no spot beside are named all at once: after the first the rest are only asked about, never placed', async () => {
  const refused = (x, kept) => ({ ok: false, code: 'edit.free-place-blocked', spot: [x, 0], kept }), none = (id, not) => ({ ok: false, code: 'place.no-room', detail: `no spot beside ${id}`, not, without: [id], named: [`the ${id}`] });
  const run = async (answers) => { const asked = []; return [await sendMany(async (more) => { asked.push(JSON.parse(JSON.stringify(more))); return answers.shift(); }, SPOT_TAKEN), asked]; };
  const [a, asked] = await run([refused(1, { b: 1 }), none('a', 'a'), refused(2, { d: 1 }), none('b', 'a,b'), { ok: true, did: 'would place 1' }]);
  assert.deepEqual([a.ok, a.code, a.not, a.passed, 'kept' in a, 'without' in a, 'named' in a], [false, 'place.no-room', 'a,b', 2, false, false, false]);
  assert.match(a.detail, /^the world takes no spot beside 2 of them: the a; the b\. Nothing placed: for the others/);
  assert.deepEqual(asked, [{}, { avoid: [[1, 0]], kept: { b: 1 } }, { avoid: [[1, 0]], kept: { b: 1 }, without: ['a'], check: true }, { avoid: [[1, 0], [2, 0]], kept: { d: 1 }, without: ['a'], check: true }, { avoid: [[1, 0], [2, 0]], kept: { d: 1 }, without: ['a', 'b'], check: true }]);
  // one alone is told in the finder's own words; without a pass, all were named already
  assert.equal((await run([refused(1, {}), none('a', 'a'), { ok: true }]))[0].detail, 'no spot beside a');
  const [first, once] = await run([none('a', 'a')]);
  assert.deepEqual([first, once], [{ ok: false, code: 'place.no-room', detail: 'no spot beside a', not: 'a' }, [{}]]);
});

// soulsimulation/soulsimulation#11484: 36 of 40 was a refusal, and nothing stood.
test('those that fit are the answer when the rest may be left out, and the rest is named', () => {
  let why; const small = { rings: [[[-6, 9], [0, 9], [0, 15], [-6, 15]]], kinds: ['eden:tree'], n: 40, fewer: (w) => { why = w; } }, some = scatterSpots(small, made());
  assert.ok(some.length > 0 && some.length < 40 && why.length > 0, `${some.length}: ${why}`);
  assert.throws(() => scatterSpots({ rings: [[[-1, -1], [-0.9, -1], [-0.9, -0.9]]], kinds: ['eden:tree'], n: 4, fewer: () => assert.fail('none fits') }, made()), { code: 'scatter.no-room' });
  let none; const lamps = eachSpots(['h-9', 'h-12', 'h-14'], 'eden:lamp', { space: inn(), entries, ground: 'h-1', guard: () => null, called: (id) => `crate ${id}`, fewer: (n) => { none = n; } });
  assert.deepEqual([lamps.map((l) => l.of), none.map((n) => [n.id, n.name])], [['h-9'], [['h-12', 'crate h-12'], ['h-14', 'crate h-14']]]);
  assert.equal(requestOf(['place', 'eden:lamp', '--each', 'eden:bench', '--exact']).req.world.exact, true);
});

test('a wood of trees: each kind has its part, big ones too, more of them than by chance alone, and none in another', () => {
  const size = { 'eden:oak': [5500, 6900, 4400], 'eden:fir': [4000, 9100, 4000], 'eden:shrub': [3300, 7500, 2500] }, kinds = Object.keys(size);
  const of = (category) => (k) => ({ card: { category }, geometry: { bounds_mm: size[k] } }), ring = Array.from({ length: 24 }, (_, i) => [-5 + 11 * Math.cos((i * Math.PI) / 12), -20 + 9 * Math.sin((i * Math.PI) / 12)]);
  const wood = (category, seed) => { const w = made(); return scatterSpots({ rings: [ring], kinds, n: 40, seed, fewer: () => {} }, { ...w, entryOf: of(category), guard: () => null }); };
  let trees = 0, things = 0;
  for (const seed of ['a', 'b', 'c']) {
    const spots = wood('plant', seed), had = kinds.map((k) => spots.filter((s) => s.kind === k).length);
    assert.ok(Math.min(...had) >= 1, `${seed}: ${had}`);
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) assert.ok(!overlap(box(a.at, a.size), box(b.at, b.size)), 'apart');
    assert.deepEqual(wood('plant', seed), spots, 'the same words, the same wood');
    trees += spots.length; things += wood('furniture', seed).length;
  }
  assert.ok(trees > things, `${trees} trees, ${things} other things as big`);
});

test('the free spots of a wood are looked for once for a wish: a spot refused is made good from them, the other trees stay', () => {
  const size = { 'eden:oak': [5500, 6900, 4400], 'eden:fir': [4000, 9100, 4000] }, kinds = Object.keys(size), entry = (k) => ({ card: { category: 'plant' }, geometry: { bounds_mm: size[k] } });
  const ring = Array.from({ length: 24 }, (_, i) => [90 * Math.cos((i * Math.PI) / 12), 90 * Math.sin((i * Math.PI) / 12)]), memo = {};
  let asked = 0; const once = new Map(), guard = (p, size) => { asked++; const k = JSON.stringify([p, size]); once.set(k, (once.get(k) ?? 0) + 1); return p[0] ** 2 + p[1] ** 2 > 14 ** 2 ? 'water' : null; }; // an island in a lake: most of the place is no place for a tree
  const wood = (avoid) => scatterSpots({ rings: [ring], kinds, n: 200, seed: 'a', avoid, fewer: () => {} }, { ...made(), entryOf: entry, guard, memo });
  const first = wood([]), looked = asked, avoid = [];
  assert.ok(first.length > 6 && looked < 200_000, `${first.length} trees, ${looked} asked`);
  let now = first; asked = 0; once.clear();
  for (let k = 0; k < 5; k++) { const bad = now[k % now.length]; avoid.push(bad.at); const next = wood(avoid); assert.ok(!next.some((s) => s.at === bad.at)); for (const s of now) if (s !== bad) assert.ok(next.includes(s), 'the others stay'); now = next; }
  assert.ok(asked < looked / 10 && [...once.values()].every((n) => n === 1), `${asked} asked again, after ${looked}`);
});

test('trees that make refused ones good stand anywhere in the place, the same for the same seed', () => {
  const entry = () => ({ card: { category: 'plant' }, geometry: { bounds_mm: [4000, 9100, 4000] } }), ring = [[-100, -100], [100, -100], [100, 100], [-100, 100]];
  const good = () => {
    const memo = {}, avoid = [], wood = () => scatterSpots({ rings: [ring], kinds: ['eden:fir'], n: 60, seed: 'a', avoid, fewer: () => {} }, { ...made(), entryOf: entry, guard: () => null, memo });
    const first = wood(); let now = first;
    for (let k = 0; k < 20; k++) { avoid.push(first[k].at); now = wood(); }
    return now.filter((s) => !first.includes(s)).map((s) => s.at);
  };
  const at = good();
  assert.equal(at.length, 20);
  for (const i of [0, 1]) assert.ok(Math.max(...at.map((p) => p[i])) - Math.min(...at.map((p) => p[i])) > 100, `spread along ${'xz'[i]}`);
  assert.deepEqual(good(), at);
});
