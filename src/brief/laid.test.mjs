// soulsimulation/soulsimulation#5689: a thing laid on an outline (Eden's tennis courts and its football pitch, by their
// real entries and nodes) has its places on that outline, as the world lays them, in every reader of places; anything
// else is answered exactly as before.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { after, test } from 'node:test';
import { placer, slotPoint } from '../carry/carry.mjs';
import { metresText } from '../view/where.mjs';
import { metresFrom, placeOf, spotOf } from '../daemon/reads.mjs';
import { insideOf } from './inside.mjs';
import { entriesFrom, laidSlot, middleOn, onOutline } from './laid.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const KINDS = Object.fromEntries(['play/tennis_court', 'field/football_pitch', 'seating/chair'].map(read).map((e) => [e.kind, e]));
// A wood is laid on an outline too, and has no place to go to.
KINDS['eden:woodland'] = { kind: 'eden:woodland', geometry: { bounds_mm: [10000, 8000, 10000] } };
entriesFrom(() => KINDS);
after(() => entriesFrom(() => ({})));

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/** Eden 2026's nodes: `sports-tennis-1`, `sports-tennis-2` and `sports-football`, each at the world's origin with its outline, mm. */
const COURT = rect(93500, 94500, 105500, 112500), COURT_2 = rect(93500, 113500, 105500, 131500), PITCH = rect(36000, 97000, 86000, 127000);
const row = (id, kind, parent, { at, outline, slot, slots, ...more } = {}) => {
  const r = { id, name: id, kind, parent, ...(at ? { pos: at.map((m) => m * 1e6) } : {}), ...more };
  Object.defineProperty(r, 'fields', { value: new Map(outline ? [[11, outline]] : []) });
  if (slot !== undefined) Object.defineProperty(r, 'slot', { value: slot });
  if (slots) Object.defineProperty(r, 'slots', { value: slots });
  return [id, r];
};
const place = (id, ring) => { const e = row(id, 'eden:place', 'ground', { titled: true }); Object.defineProperty(e[1], 'outline', { value: ring }); return e; };
const world = (...more) => new Map([
  row('ground', 'eden:ground', null),
  row('court', 'eden:tennis_court', 'ground', { at: [0, 0, 0], outline: COURT }),
  row('court 2', 'eden:tennis_court', 'ground', { at: [0, 0, 0], outline: COURT_2 }),
  row('pitch', 'eden:football_pitch', 'ground', { at: [0, 0, 0], outline: PITCH }),
  row('wood', 'eden:woodland', 'ground', { at: [0, 0, 0], outline: PITCH }),
  row('chair', 'eden:chair', 'ground', { at: [1, 0, 2] }),
  row('lamp', 'eden:lamp', 'ground', { at: [100, 0, 111] }),
  place('Sports Ground', rect(30000, 90000, 110000, 135000)), place('Commons', rect(-20000, -20000, 20000, 20000)),
  ...more,
]);
const atOf = (rows) => placer(rows, (id) => rows.get(id)?.slot ?? null, (r) => KINDS[r?.kind]);
const metres = (um) => um.map((v) => Math.round(v / 1000) / 1000);

test('the four places of a court are where the world lays them: turned with its long side, inside its lines', () => {
  const rows = world(), at = [1, 2, 3, 4].map((n) => metres(laidSlot(rows.get('court'), n)));
  assert.deepEqual(at, [[97.833, 0, 109.75], [101.167, 0, 109.75], [97.833, 0, 97.25], [101.167, 0, 97.25]]);
  // As it is written in the entry's own direction, it is stretched and not turned.
  const [, along] = row('along', 'eden:tennis_court', 'ground', { outline: rect(0, 0, 18000, 12000) });
  assert.deepEqual(metres(laidSlot(along, 1)), [2.75, 0, 4.333]);
  // The pitch has the entry's own size: its centre spot is its middle.
  assert.deepEqual(metres(onOutline(rows.get('pitch'), KINDS['eden:football_pitch']).lay([0, 0, 0])), [61, 0, 112]);
});

test('a Soul playing on a court is on the court in every reader: its place, the named place, how far things are', () => {
  for (const [court, z] of [['court', 109.75], ['court 2', 128.75]]) {
    const rows = world(row('Ada', 'souls:body', court, { at: [0, 0, 0], slot: 1 }));
    assert.deepEqual(metres(placeOf(rows, 'Ada').pos), [97.833, 0, z], court);
    assert.deepEqual(metres(atOf(rows)('Ada').pos), [97.833, 0, z], court);
    assert.deepEqual(insideOf(rows).point('Ada').map((v) => Math.round(v)), [97833, z * 1000]);
    assert.deepEqual(insideOf(rows).of('Ada').map((g) => g.id), ['Sports Ground']);
    const from = metresFrom(rows, 'Ada', { placed: true });
    assert.ok(from(rows.get('chair')) > 140 && from(rows.get('lamp')) < 20, 'far from the world\'s middle, near what stands by the court');
  }
});

test('a court, a pitch and a wood are as far as their nearest edge, and who stands on one is on it; their free places as far as they are', () => {
  const rows = world(row('Bo', 'souls:body', 'ground', { at: [99.5, 0, 107.5] })), from = metresFrom(rows, 'Bo', { placed: true }), at = atOf(rows);
  assert.deepEqual([from(rows.get('court')), from.dir(rows.get('court'))], [0, 'you are there']);
  assert.deepEqual([metres(at('court').pos), metres(at('pitch').pos), metres(spotOf(rows, 'pitch'))], [[99.5, 0, 103.5], [61, 0, 112], [61, 0, 112]]);
  assert.deepEqual([from(rows.get('pitch')), from.dir(rows.get('pitch'))], [13.5, 'W']);
  for (const id of ['court', 'court 2', 'pitch']) assert.deepEqual(insideOf(rows).of(id).map((g) => g.id), ['Sports Ground'], id);
  const p = slotPoint(at('court'), KINDS['eden:tennis_court'], 'side_a_1', rows.get('court'));
  assert.deepEqual([p.n, p.point.map((v) => Math.round(v / 1000))], [1, [97833, 109750]]);
  // A wood's middle is no place, but its edge is where it begins.
  assert.equal(middleOn(rows.get('wood')), null);
  const seen = (x, z, id) => {
    const rows = world(row('Cy', 'souls:body', 'ground', { at: [x, 0, z] }), row('pond', 'eden:pond', 'ground', { at: [0, 0, 0], outline: rect(0, 0, 10000, 6000) })), from = metresFrom(rows, 'Cy', { placed: true });
    return metresText(from(rows.get(id)), from.dir(rows.get(id)));
  };
  assert.deepEqual([seen(60, 110, 'wood'), seen(60, 95, 'wood')], ['you are there', '2 m S']);
  assert.deepEqual([seen(5, 3, 'pond'), seen(5, 8.1, 'pond')], ['you are there', '2.1 m N']);
  // A height of its own counts: a roof garden 30 m up, a court 12 m down; a lawn drawn at height 0 lies on the ground, however high the hill.
  const lawn = (y, me, floor) => {
    const rows = world(row('Cy', 'souls:body', 'ground', { at: [5, me, 3] }), row('lawn', 'eden:lawn', 'ground', { at: [0, y, 0], outline: rect(0, 0, 10000, 6000) }), ...(floor ? [row('floor 9', 'eden:floor', 'lawn', { level: 1, surfaces: [[floor, []]] })] : [])), from = metresFrom(rows, 'Cy', { placed: true });
    return metresText(from(rows.get('lawn')), from.dir(rows.get('lawn')));
  };
  assert.deepEqual([lawn(30, 0), lawn(30, 30.05), lawn(-12, 0), lawn(0, 41)], ['30 m up', 'you are there', '12 m down', 'you are there']);
  assert.deepEqual([lawn(0, 0, 2000), lawn(0, 2.02, 2000)], ['2 m up', 'you are there'], 'under a deck, and on it');
  const indoors = world(row('house', 'eden:house', 'ground', { at: [70, 0, 110] }), row('floor 3', 'eden:floor', 'house', {}), row('Di', 'souls:body', 'floor 3', { at: [0, 0, 0] })), of = metresFrom(indoors, 'Di', { placed: true });
  assert.deepEqual(['Sports Ground', 'pitch'].map((id) => [of(indoors.get(id)), of.dir(indoors.get(id))]), [[0, 'you are there'], [0, undefined]], 'in a house on the pitch: in its park, not on the pitch');
  assert.deepEqual([from(rows.get('wood')), from.dir(rows.get('wood'))], [13.5, 'W']);
});

test('a slot the node has a row for is where that row says: the world\'s own answer is not worked out again', () => {
  const rows = world(row('placed', 'eden:tennis_court', 'ground', { at: [10, 0, 0], outline: COURT, slots: [[1, 98000, 0, 109000, 0, 1]] }), row('Ada', 'souls:body', 'placed', { at: [0, 0, 0], slot: 1 }));
  assert.deepEqual(metres(placeOf(rows, 'Ada').pos), [108, 0, 109]);
  assert.deepEqual(metres(atOf(rows)('Ada').pos), [108, 0, 109]);
});

test('a thing with no outline is answered as before, and no entry is asked for', () => {
  let asked = 0;
  entriesFrom(() => { asked++; return KINDS; });
  try {
    const rows = world(row('Ada', 'souls:body', 'chair', { at: [0, 0.4, 0], slot: 1 }));
    for (const id of ['court', 'court 2', 'pitch', 'wood']) rows.delete(id);
    assert.deepEqual(placeOf(rows, 'Ada').pos, [1e6, 0.4e6, 2e6]);
    assert.deepEqual(insideOf(rows).point('Ada'), [1000, 2000]);
    metresFrom(rows, 'Ada', { placed: true })(rows.get('lamp'));
    const seat = Object.values(KINDS['eden:chair'].slots)[0].at_mm, chair = atOf(rows)('chair');
    assert.deepEqual(atOf(rows)('Ada').pos, [1e6 + seat[0] * 1000, 0.4e6 + seat[1] * 1000, 2e6 + seat[2] * 1000]);
    assert.deepEqual(Object.keys(chair), ['pos', 'rot']);
    assert.equal(asked, 0);
  } finally { entriesFrom(() => KINDS); }
});

test('the entries are asked for once in one go, and again in the next', async () => {
  let asked = 0;
  entriesFrom(() => { asked++; return KINDS; });
  try {
    const rows = world(row('Ada', 'souls:body', 'court', { at: [0, 0, 0], slot: 1 })), pass = () => { const from = metresFrom(rows, 'Ada', { placed: true }); for (const r of rows.values()) from(r); };
    pass(); pass();
    assert.equal(asked, 1);
    await null;
    pass();
    assert.equal(asked, 2);
  } finally { entriesFrom(() => KINDS); }
});

test('an outline that is none, or an entry with no footprint, lays nothing', () => {
  const kind = KINDS['eden:tennis_court'];
  for (const outline of [undefined, [], COURT.slice(0, 2), rect(0, 0, 0, 5000), [[0, 0], [1], [2, 2]]]) assert.equal(onOutline(row('x', kind.kind, null, { outline })[1], kind), null);
  assert.equal(onOutline(world().get('court'), { kind: 'x' }), null);
  assert.equal(onOutline(world().get('court'), null), null);
});
