// A walk to an area by its name: a lawn and its own place are one ground, an area counts only where nothing else is meant, and one a body
// can't stand all over is refused with the reason. The names and outlines are those of Eden's template.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsAnId, notWalkedByName, oneMatch } from './wrong-form.mjs';
import { eachGround, notOpen, sameGround } from './area-named.mjs';
import { insideOf } from '../brief/inside.mjs';
import { entriesFrom } from '../brief/laid.mjs';
import { metresFrom } from '../daemon/reads.mjs';
import { exactlyNamed } from '../find/exact.mjs';
import { find } from '../find/find.mjs';

const id = (n) => `${'ab'.repeat(16)}-${n}`, entry = (path) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/${path}.json`, import.meta.url), 'utf8'));
const kinds = Object.fromEntries(['camp/campfire', 'floors/deck', 'floors/lawn', 'floors/shore', 'places/footpath', 'places/pavilion', 'places/pond', 'places/zone', 'plants/orchard', 'plants/pine', 'plants/woodland'].map((p) => [`eden:${p.split('/')[1]}`, entry(p)]));
entriesFrom(() => kinds);
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((p) => p.map((v) => v * 1000));
/** Eden's ground with `list` on it (`[n, name, kind, { at, area, fields, floors }]`), the Soul at `x`, `z`. */
function eden(list, [x, z] = [0, 8]) {
  const rows = new Map([[id(3), { id: id(3), name: 'Eden', kind: 'eden:ground', parent: null, path: [], children: 9 }], [id(1), { id: id(1), name: 'Ada', kind: 'souls:body', scale: 'soul', soul: id(2), parent: id(3), path: ['Eden'], children: 0, pos: [x * 1e6, 0, z * 1e6] }]]);
  for (const [n, name, kind, { at = [0, 0], area, fields = [], floors = [] } = {}] of list) {
    const r = { id: id(n), name, kind: `eden:${kind}`, parent: id(3), path: ['Eden'], children: 0, pos: [at[0] * 1e6, 0, at[1] * 1e6], scale: kind === 'place' ? 'place' : 'thing' };
    Object.defineProperty(r, 'fields', { value: new Map([...(area ? [[11, area]] : []), ...fields]) });
    if (area && kind === 'place') Object.defineProperty(r, 'outline', { value: area });
    rows.set(r.id, r);
    floors.forEach(([y, ring], k) => rows.set(id(n * 100 + k), Object.defineProperties({ id: id(n * 100 + k), name: `floor ${n * 100 + k}`, kind: 'eden:floor', parent: r.id, path: [], children: 0, pos: [0, 0, 0] }, { level: { value: 0 }, surfaces: { value: [[y, ring]] } })));
  }
  const findOne = (words, verb, { areas = false } = {}) => { const metres = metresFrom(rows, id(1), { placed: true, areas }); return { ...find(rows, words, { verb, kinds, self: id(2), metres }), exact: exactlyNamed(rows, words, { self: id(2), metres }) }; };
  const ctx = { rows, kinds, me: rows.get(id(1)), find: (w, v) => findOne(w, v).found, findOne, extra: [], hands: {}, metres: () => undefined };
  return { rows, ctx, walk: (words) => oneMatch('walk', words, ctx)?.resolved, refused: (words) => (notWalkedByName(words, ctx) ?? needsAnId('walk', words, ctx)).message };
}
const lawn = box(-20, -15, 20, 15), quad = box(80, 60, 110, 90), south = box(-20, 30, 20, 45), pavilion = box(6, -7, 12, -3), wood = box(-60, -60, -40, -40), pond = box(-20, 96, 10, 120);
const commons = [[10, 'commons-mown-lawn', 'lawn', { area: lawn }], [11, 'commons-mown-lawn', 'place', { area: lawn }], [12, 'land-campus-quad-lawn', 'lawn', { area: quad }], [13, 'land-campus-quad-lawn', 'place', { area: quad }],
  [14, 'place-eden-south-lawn', 'zone', { area: south }], [15, 'place-eden-south-lawn', 'place', { area: south }],
  [20, 'commons-pavilion', 'pavilion', { at: [9, -5] }], [21, 'place-commons-pavilion', 'zone', { area: pavilion }], [22, 'place-commons-pavilion', 'place', { area: pavilion }],
  [30, 'land-north-woods', 'woodland', { area: wood }], [31, 'land-north-woods', 'place', { area: wood }]];

test('a lawn and its own place are no two things to ask about, nor is a district of the same word: the nearest lawn is walked to', () => {
  const { walk } = eden(commons);
  for (const words of ['the lawn', 'the mown lawn', 'the commons mown lawn', 'commons-mown-lawn']) assert.equal(walk(words)?.id, id(10), words);
  assert.equal(walk('commons-mown-lawn').same_name, undefined, 'its own place is not another thing of the name');
  assert.equal(walk('commons-mown-lawn').metres, 0, 'to its edge');
});

test('the pavilion that stands in the area of its name is what is meant, by the word and by the area\'s whole name; the answer names it', () => {
  const { walk } = eden(commons);
  for (const words of ['the pavilion', 'the commons pavilion', 'place-commons-pavilion']) assert.deepEqual([walk(words)?.id, walk(words)?.name], [id(20), 'commons-pavilion'], words);
  const fire = box(-145, -105, -135, -95), camp = eden([[40, 'region-campsite-fire-circle', 'campfire', { at: [-140, -100] }], [41, 'place-region-campsite-fire-circle', 'zone', { area: fire }], [42, 'place-region-campsite-fire-circle', 'place', { area: fire }]]);
  for (const words of ['the fire circle', 'place-region-campsite-fire-circle']) assert.equal(camp.walk(words)?.name, 'region-campsite-fire-circle', words);
});

test('an area with nothing else of its name is walked to, by its whole name and by its words, and it is one thing', () => {
  const { walk } = eden(commons), it = walk('land-north-woods');
  assert.deepEqual([it.id, it.metres, it.dir, it.same_name], [id(30), 62, 'NW', undefined]);
  for (const words of ['the north woods', 'the woods', 'the land north woods']) assert.equal(walk(words)?.id, id(30), words);
});

test('two different things that the words fit alike are still asked about', () => {
  const other = box(40, -60, 60, -40), { walk, refused } = eden([[30, 'land-north-woods', 'woodland', { area: wood }], [32, 'land-east-woods', 'woodland', { area: other }]], [0, 0]);
  assert.equal(walk('the woods'), undefined);
  assert.match(refused('the woods'), /names 2 things/);
  const fires = eden([[40, 'fire-one', 'campfire', { at: [5, 0] }], [41, 'fire-two', 'campfire', { at: [-5, 0] }]], [0, 0]);
  assert.equal(fires.walk('the fire'), undefined);
  assert.match(fires.refused('the fire'), /names 2 things/);
  const same = eden([[40, 'big fire', 'campfire', { at: [5, 0] }], [41, 'big fire', 'campfire', { at: [-5, 0] }]], [0, 0]); // of one name, as far as each other
  assert.equal(same.walk('the big fire'), undefined);
  assert.match(same.refused('the big fire'), /names 2 things/);
  assert.match(same.walk('big fire').same_name, /^2 things here go by this name/, 'its exact name takes one, and says that there are two, as before');
});

test('a path named whole is not the tree beside it', () => {
  const tree = eden([[50, 'north-avenue-tree-3', 'pine', { at: [0, -90] }], [51, 'walk-north-avenue-tree-3', 'footpath', { fields: [[16, [[0, -80_000], [0, -99_000]]], [17, 2000]] }]]);
  assert.equal(tree.walk('north-avenue-tree-3')?.id, id(50));
  assert.equal(tree.walk('walk-north-avenue-tree-3'), undefined);
  assert.match(tree.refused('walk-north-avenue-tree-3'), /names 2 things/);
});

test('a pond, its shore, a bridge on it, a raised deck, an orchard and the stones round a pond are not walked to by name, and it says why', () => {
  const shore = box(-21, 95, 11, 121), edge = [box(-20, 96, 10, 97), box(-20, 119, 10, 120)], deck = box(7.5, -2.8, 10.5, -0.8), trees = box(79, -90, 100, -70), stones = box(200, 0, 230, 30);
  const { walk, refused, rows } = eden([[60, 'land-park-pond', 'pond', { area: pond, fields: [[18, -450]] }], [61, 'land-park-pond', 'place', { area: pond }], [62, 'land-park-pond shore', 'place', { area: shore }],
    [63, 'garden-red-bridge', 'zone', { area: box(-5, 100, -3, 110) }], [64, 'commons-deck', 'deck', { area: deck, floors: [[200, deck]] }], [65, 'land-vineyard-orchard', 'orchard', { area: trees, fields: [[12, [[80_000, -80_000, 170, 170, 0, 0, 2000, 5, 0]]]] }],
    [66, 'land-koi-rock-edge', 'shore', { area: stones, floors: edge.map((e) => [20, e]) }]]);
  for (const [words, why] of [['land-park-pond', 'land-park-pond (88 m S) is water'], ['the pond', 'land-park-pond (88 m S) is water'], ['land-park-pond shore', '"land-park-pond shore" (87 m S) is mostly water'], ['garden-red-bridge', 'garden-red-bridge (92 m S) is out on the water'],
    ['commons-deck', 'commons-deck (12 m NE) is raised above the ground'], ['land-vineyard-orchard', 'land-vineyard-orchard (111 m NE) has things standing in it that a body walks round'], ['land-koi-rock-edge', 'land-koi-rock-edge (200 m E) is only the edge round something else']]) {
    assert.equal(walk(words), undefined, words);
    assert.ok(refused(words).startsWith(`nothing was sent: ${why}, so where a walk to it ends is not known here; to let the world say, send walk:`), refused(words));
  }
  assert.equal(notOpen(rows, rows.get(id(61))), 'is water', 'its place too');
});

test('an upper room drawn as an area has no height, so inside a building with storeys it is not walked to by name', () => {
  const office = box(86, 11, 98, 19), { walk, refused } = eden([[70, 'eden-office-1', 'hall', {}], [71, 'place-eden-office-1-floor-2', 'zone', { area: office }], [72, 'place-eden-quarter', 'zone', { area: box(80, 0, 120, 40) }]]);
  const hall = eden([[70, 'eden-office-1', 'hall', { at: [92, 15] }], [71, 'place-eden-office-1-floor-2', 'zone', { area: office }], [72, 'place-eden-quarter', 'zone', { area: box(80, 0, 120, 40) }]]), up = id(7001);
  hall.rows.set(up, Object.defineProperties({ id: up, name: 'floor 7001', kind: 'eden:floor', parent: id(70), path: [], children: 0, pos: [0, 0, 0] }, { level: { value: 2 }, surfaces: { value: [[6100, box(-6, -4, 6, 4)]] } }));
  assert.equal(walk('place-eden-office-1-floor-2')?.id, id(71), 'with no storey known there it is ground like any other');
  assert.equal(refused('nothing of the kind').includes('storey'), false);
  assert.equal(hall.walk('place-eden-office-1-floor-2'), undefined);
  assert.match(hall.refused('place-eden-office-1-floor-2'), /^nothing was sent: place-eden-office-1-floor-2 \(86 m E\) is in a building with several storeys, and its outline does not say on which, so /);
  assert.equal(hall.walk('place-eden-quarter')?.id, id(72), 'a district with a building in it is walked to');
  // One whose own entry names the building it is in: how many storeys that has is not asked, so none is spoken of.
  const kiosk = eden([[70, 'eden-office-1', 'hall', {}], [71, 'place-eden-cinema', 'place', { area: office }]]);
  Object.defineProperty(kiosk.rows.get(id(71)), 'within', { value: { in: id(70), level: 1 } });
  assert.equal(kiosk.walk('place-eden-cinema'), undefined);
  assert.match(kiosk.refused('place-eden-cinema'), /^nothing was sent: place-eden-cinema \(86 m E\) is a part of a building, so where a walk to it ends is not known here; /);
});

test('one ground: the same outline at the same spot, whatever its rows are; a row without a pose is at the origin', () => {
  const at = (extra) => ({ id: id(1), parent: 'g', outline: wood, ...extra }), [a, b] = [at({}), at({ id: id(2), pos: [0, 0, 0], rot: [2 ** 30, 0, 0, 0] })];
  assert.equal(sameGround(a, b), true);
  assert.equal(sameGround(a, at({ outline: pond })), false);
  assert.equal(sameGround(a, at({ pos: [1e6, 0, 0] })), false);
  assert.deepEqual(eachGround([a, b, at({ id: id(4), outline: pond })], new Map([[a.id, a], [b.id, b], [id(4), at({ id: id(4), outline: pond })]])).map((r) => r.id), [id(1), id(4)]);
});

test('what is drawn as an area lies where its outline is: far flowers are in no lawn at the middle of the world, and a wood is in no garden smaller than it', () => {
  const flowers = box(64, 42, 76, 56), bent = [[200, 0], [260, 0], [260, 60], [250, 60], [250, 10], [200, 10]].map((p) => p.map((v) => v * 1000));
  const { rows } = eden([...commons, [50, 'land-commons-flowers', 'flower_garden', { area: flowers }], [51, 'land-commons-flowers', 'place', { area: flowers }], [52, 'place-eden-gardens', 'place', { area: box(60, 30, 100, 80) }], [53, 'a-bed', 'place', { area: box(69, 48, 71, 50) }],
    [54, 'hedge-wood', 'woodland', { area: bent }], [55, 'the-hollow', 'place', { area: box(200, 12, 248, 60) }], [56, 'the-corner', 'place', { area: box(195, -5, 265, 65) }], [57, 'bench', 'bench', { at: [0, 1] }]]);
  const of = (n) => insideOf(rows).of(id(n)).map((g) => g.row.name);
  assert.deepEqual(of(50), ['land-commons-flowers', 'place-eden-gardens']);
  assert.deepEqual(of(54), ['the-corner'], 'by a point in it, not by the middle of its box');
  assert.deepEqual(of(57), ['commons-mown-lawn'], 'what stands at the middle is still in the lawn');
  assert.equal(insideOf(rows).holds(id(11)).includes(id(50)), false);
});

test('words that an area fits only by what lies in it go to the thing they name, and a pond is no string of lights called pond', () => {
  const pitch = box(85, 74, 115, 126), ground = box(80, 70, 120, 130);
  const { walk } = eden([[60, 'sports-football', 'pavilion', { at: [100, 100] }], [61, 'sports-football', 'place', { area: ground }], [62, 'place-sports-ground-pavilion', 'zone', { area: pitch }],
    [63, 'land-park-pond', 'pond', { area: pond, fields: [[18, -450]] }], [64, 'pond-pine-1', 'pine', { at: [30, 30] }], [65, 'pond-pine-2', 'pine', { at: [60, -40] }]]);
  assert.equal(walk('the football pavilion')?.id, id(60));
  assert.equal(walk('the pond'), undefined);
  assert.equal(walk('the pond pine 1')?.id, id(64));
  // Two pavilions on the one ground: which is meant is asked, and neither the first found nor the zone is walked to.
  const two = eden([[60, 'sports-football-east', 'pavilion', { at: [110, 100] }], [66, 'sports-football-west', 'pavilion', { at: [90, 100] }], [61, 'sports-football', 'place', { area: ground }], [62, 'place-sports-ground-pavilion', 'zone', { area: pitch }]]);
  assert.equal(two.walk('the football pavilion'), undefined);
  assert.match(two.refused('the football pavilion'), /sports-football-east.*sports-football-west|sports-football-west.*sports-football-east/);
});

test('a wood drawn again larger round the same middle no longer lies in the small place it was in', () => {
  const drawn = (r) => eden([[70, 'the-wood', 'woodland', { area: box(100 - r, 100 - r, 100 + r, 100 + r) }], [71, 'the-dell', 'place', { area: box(90, 90, 110, 110) }]]).rows;
  const names = (rows) => insideOf(rows).of(id(70)).map((g) => g.row.name), small = drawn(2);
  assert.deepEqual(names(small), ['the-dell']);
  const larger = new Map(small); // the same copy, but for the wood's own row
  larger.set(id(70), drawn(30).get(id(70)));
  assert.deepEqual(names(larger), []);
});
