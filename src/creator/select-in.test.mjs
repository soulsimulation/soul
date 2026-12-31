// soulsimulation/soulsimulation#8368: `select --in <area name>` selects what stands inside a named area, read from the
// client's copy (its outlines and its rows' names), and combines with --kind. On Eden: the park's benches swapped in
// one call. The fixture (`test/fixtures/eden-park.json`) is Eden 2026's areas and benches as the copy's export holds them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREA_CHOICES_MOST, areaNamed, replaceOps, selectIn, selectOf } from './things.mjs';
import { requestOf } from './souls-god.mjs';

const eden = JSON.parse(readFileSync(new URL('../../test/fixtures/eden-park.json', import.meta.url), 'utf8'));
const { nodes } = eden, names = new Map(Object.entries(eden.names));
/** What the daemon's selectBatch does with a request's `world` (`select` with --in, --kind, --replace). */
function selectBatch(w) {
  const inside = w.in === undefined ? {} : selectIn(nodes, names, w.in);
  if (inside.ok === false) return inside;
  const rows = selectOf(nodes, { kind: w.kind, ...inside });
  return w.replace === undefined ? { list: rows, area: inside.within?.name } : { rows, ...replaceOps(nodes, rows.map((r) => r.id), w.replace) };
}
const PARK = ['promenade-bench-1', 'promenade-bench-2', 'promenade-bench-3', 'promenade-bench-4', 'promenade-bench-5'];

test('#8368: on Eden, select --in park --kind eden:bench finds the park\'s five benches, and --replace swaps them in one call', () => {
  assert.equal(nodes.filter((n) => n.kind === 'eden:bench@1').length, 40, 'Eden has 40 eden:bench');
  // call 1 (optional): what is there
  const seen = selectBatch(requestOf(['select', '--in', 'park', '--kind', 'eden:bench']).req.world);
  assert.equal(seen.area, 'Town Park');
  assert.deepEqual(seen.list.map((r) => r.name).sort(), PARK, 'the five in the park, none of the other 35 (the roof benches too)');
  // call 2: the swap, one edit
  const req = requestOf(['select', '--in', 'park', '--kind', 'eden:bench', '--replace', 'eden:log']).req;
  assert.deepEqual(req, { op: 'edit', world: { verb: 'select', replace: 'eden:log', kind: 'eden:bench', in: 'park' } });
  const out = selectBatch(req.world);
  assert.equal(out.ops.length, 10, 'a remove and a place for each of the five');
  assert.deepEqual(out.ops.filter((o) => o.op === 'remove').map((o) => o.node).sort(), out.rows.map((r) => r.id).sort());
  assert.ok(out.ops.filter((o) => o.op === 'place').every((o) => o.kind === 'eden:log' && o.in === 'g'));
  // any of its names, in any case; the region's zone and its area draw it twice, and count once
  for (const w of ['Town Park', 'public park', 'PARK', 'place-region-park']) assert.deepEqual(selectBatch({ in: w, kind: 'eden:bench' }).list.map((r) => r.name).sort(), PARK, w);
  assert.deepEqual(areaNamed(nodes, names, 'park').ids.sort(), ['pz', nodes.find((n) => n.fields[1] === 'place-region-park' && n.kind === 'eden:zone@1').id].sort());
  // without --kind: what stands in it, never the area's own nodes
  const all = selectBatch({ in: 'park' }).list.map((r) => r.id);
  assert.ok(!all.includes('pz') && all.length > PARK.length, 'the playground and the pond stand in it too');
  // an id is what is under it, as before
  assert.deepEqual(selectBatch({ in: 'h1', kind: 'eden:bench' }).list.length, 1);
});

test('#8368: an unknown area is refused with the nearest area names, each of which works as the next --in', () => {
  const r = selectBatch({ in: 'the parc', kind: 'eden:bench' });
  assert.deepEqual([r.ok, r.code], [false, 'select.area-unknown'], JSON.stringify(r));
  assert.ok(r.choices.length > 0 && r.choices.length <= AREA_CHOICES_MOST);
  assert.equal(r.choices[0], 'Town Park', JSON.stringify(r.choices));
  assert.ok(r.fix.includes('Town Park') && !r.fix.includes('describe'), r.fix);
  for (const c of r.choices) assert.notEqual(selectBatch({ in: c }).ok, false, c);
  assert.deepEqual(selectBatch({ in: 'harbor' }).area, 'Harbour', 'an alias');
  // a name two areas answer to is refused with both
  const twice = new Map([...names, ['z1', [...names.get('z1'), 'green']], ['z2', [...names.get('z2'), 'green']]]);
  const amb = selectIn(nodes, twice, 'green');
  assert.deepEqual([amb.ok, amb.code, amb.choices.length], [false, 'select.area-ambiguous', 2], JSON.stringify(amb));
  // a world that names no area says so
  const none = selectIn(nodes, new Map(), 'park');
  assert.deepEqual([none.code, none.choices], ['select.area-unknown', []]);
  assert.match(none.detail, /names no area/);
});

test('two places of one name: what is in both is chosen, and where they lie is said; a region drawn twice is one', () => {
  const square = (id, x, z, w, name = 'Yard') => ({ id, kind: 'eden:zone@1', parent: 'g', fields: { 1: name, 11: [[x, z], [x + w, z], [x + w, z + w], [x, z + w]].map((p) => p.map((v) => v * 1000)) }, pose: { at: [0, 0, 0], orientation: [1 << 30, 0, 0, 0] } });
  const seen = (...zones) => areaNamed([{ id: 'g', kind: 'eden:field@1', parent: null, fields: {} }, ...zones], new Map(zones.map((z) => [z.id, ['Yard']])), 'yard');
  assert.deepEqual(seen(square('a', 0, 0, 10), square('b', 40, 20, 4)).apart, [[5, 5], [42, 22]]);
  for (const [why, ...zones] of [['one', square('a', 0, 0, 10)], ['one in the other', square('a', 0, 0, 10), square('b', 2, 2, 3)], ['side by side', square('a', 0, 0, 10), square('b', 10.1, 0, 10)],
    ['in a chain', square('a', 0, 0, 10), square('b', 18, 0, 10), square('c', 9, 0, 10)]]) assert.equal(seen(...zones).apart, undefined, why);
  const bar = (id, x0, z0, x1, z1) => ({ ...square(id, 0, 0, 1), fields: { 1: 'Yard', 11: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000)) } });
  assert.equal(seen(bar('a', 0, 4, 10, 6), bar('b', 4, 0, 6, 10)).apart, undefined, 'a cross, no corner of one in the other');
});

test('#12175: an unknown word offers every area whose name holds it first, a path too, and each works as the next --in', () => {
  const at = (id, name, fields, kind = 'eden:place@1') => ({ id, kind, parent: 'g', fields: { 1: name, ...fields }, pose: { at: [0, 0, 0], orientation: [1 << 30, 0, 0, 0] } });
  const way = (z) => ({ 16: [[0, z], [30000, z], [30000, z + 20000]], 17: 4000 }), ring = (x) => ({ 11: [[x, 0], [x + 9000, 0], [x + 9000, 9000], [x, 9000]] });
  const many = [{ id: 'g', kind: 'eden:field@1', parent: null, fields: {} }, at('r', 'Resort Promenade', ring(500000)), at('e', 'East Promenade', way(100000)), at('w', 'West Promenade', way(200000), 'eden:footpath@1'),
    at('p', 'Pond', ring(700000)), at('l', 'Long Lane', way(300000)), at('h', 'Promenade Hedge', { ...way(400000), 12: [[0, 0, 100, 100]] }), at('b', 'bench', {}, 'eden:bench@1')];
  many.at(-1).pose.at = [30_000_000, 0, 110_000_000];
  const called = new Map(many.filter((n) => n.fields[1]).map((n) => [n.id, [n.fields[1]]]));
  const no = areaNamed(many, called, 'promenade');
  assert.deepEqual([no.code, no.choices.slice(0, 3).sort()], ['select.area-unknown', ['East Promenade', 'Resort Promenade', 'West Promenade']]);
  assert.ok(!no.choices.includes('Long Lane') && !no.choices.includes('Promenade Hedge'), 'a path the word is not in, and a hedge, are no area to choose');
  for (const c of no.choices) assert.equal(areaNamed(many, called, c).ok, true, c);
  const east = areaNamed(many, called, 'east promenade');
  assert.deepEqual([east.rings.length, east.apart], [2, undefined], 'a stretch a ring, and one place');
  assert.deepEqual(selectOf(many, { ...selectIn(many, called, 'East Promenade') }).map((r) => r.id), ['b'], 'what stands on the path');
  assert.match(east.path, /^a path/, 'and the answer says so');
  assert.equal(areaNamed(many, called, 'pond').path, undefined);
});
