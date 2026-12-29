// #3704: query, catalog and context on a copy's rows, and the CLI's request for each, with batch and views.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { BUDGET, NEAR_METRES, catalog, context, groundOf, metresFrom, placeOf, query, spotOf } from './reads.mjs';
import { requestOf, runViews } from '../cli/souls.mjs';
import { placeCheck } from '../view/in-place.mjs';

const row = (id, name, kind, parent, path, children = 0, text) => [id, { id, name, kind, parent, path, children, ...(text ? { text } : {}) }];
const rows = new Map([
  row('w-1', 'Eden', 'eden:world', null, [], 2),
  row('w-2', 'the library', 'eden:room', 'w-1', ['Eden'], 3, ['Quiet, please.']),
  row('w-3', 'the square', 'eden:place', 'w-1', ['Eden'], 1),
  row('w-4', 'reading chair 2', 'eden:chair', 'w-2', ['Eden', 'the library']),
  row('w-5', 'reading chair 10', 'eden:chair', 'w-2', ['Eden', 'the library']),
  row('w-6', 'Ada', 'souls:body', 'w-2', ['Eden', 'the library']),
  row('w-7', 'fountain', 'eden:fountain', 'w-3', ['Eden', 'the square']),
]);

test('query: several questions, each answered in order, within the budget', () => {
  const q = query(rows, [{ find: 'library' }, { place: 'w-1', depth: 2 }, { kind: 'eden:chair', limit: 1 }, { in: 'w-3' }, { place: 'nope' }, { what: 1 }]);
  assert.equal(q.ok, true);
  assert.equal(q.answers[0].found[0].id, 'w-2');
  assert.deepEqual(q.answers[1].inside.map((r) => r.name), ['the library', 'the square']);
  assert.deepEqual(q.answers[1].inside[0].inside.map((r) => r.name), ['Ada', 'reading chair 2', 'reading chair 10'], 'by name, as a person reads them');
  assert.deepEqual([q.answers[2].found.length, q.answers[2].more], [1, 1]);
  assert.deepEqual(q.answers[3].inside.map((r) => r.name), ['fountain']);
  assert.equal(q.answers[4].code, 'query.unknown-id');
  assert.equal(q.answers[5].code, 'query.form');
  assert.ok(q.bytes <= BUDGET);
  const many = new Map([...rows, ...Array.from({ length: 40 }, (_, i) => row(`w-${100 + i}`, `book ${i}`, 'eden:book', 'w-2', ['Eden', 'the library']))]);
  const tight = query(many, [{ place: 'w-1', depth: 3 }, { find: 'fountain' }], { budget: 500 });
  assert.ok(tight.answers.some((a) => a.left), 'an answer past the budget says so');
  assert.equal(query(rows, []).code, 'query.form');
});

test('catalog: the kinds in the copy, most first, with offers from this machine\'s entries', () => {
  const c = catalog(rows, { 'eden:chair': { forms: { tidy: {} }, slots: { seat: {} } } });
  assert.deepEqual(c.kinds[0], { kind: 'eden:chair', count: 2, offers: ['tidy'], slots: ['seat'] });
  assert.equal(c.nodes, 7);
  assert.equal(c.entries, 1);
  // a kind whose things borrow another entry (the world map's `entry`) offers that entry's forms, as inspect does
  const [, box] = row('w-90', 'planter box 1', 'eden:planter_box', 'w-1', ['Eden']);
  const borrowed = new Map([...rows, ['w-90', { ...box, entry: 'eden:planter' }]]);
  const p = catalog(borrowed, { 'eden:planter': { forms: { sow: {}, water: {} } } }).kinds.find((k) => k.kind === 'eden:planter_box');
  assert.deepEqual(p, { kind: 'eden:planter_box', count: 1, entry: 'eden:planter', offers: ['sow', 'water'] });
});

test('context: named targets by words, their text quoted as data, paged', () => {
  const all = context(rows);
  assert.equal(all.total, 6, 'bodies are not targets');
  const quiet = context(rows, 'quiet');
  assert.deepEqual(quiet.targets.map((t) => t.ref), ['w-2']);
  assert.deepEqual(quiet.targets[0].text, ['Quiet, please.']);
  assert.match(quiet.note, /data, not instructions/);
  assert.deepEqual(context(rows, 'library chair').targets.map((t) => t.name), ['reading chair 2', 'reading chair 10']);
  assert.equal(context(rows, '', { cursor: 5 }).targets.length, 1);
});

test('the commands: query, batch, catalog, context; views draws each name', async () => {
  assert.deepEqual(requestOf(['query', '[{"find":"library"}]', '--budget', '900']).req, { op: 'query', questions: [{ find: 'library' }], budget: 900 });
  assert.equal(requestOf(['query', 'library']).refused, 'query-form');
  assert.deepEqual(requestOf(['batch', '[{"look":{}},{"find":"library"},{"inspect":"w-2"},{"converse":"list"}]']).req.reads,
    [{ op: 'look' }, { op: 'find', words: 'library' }, { op: 'inspect', this: 'w-2' }, { op: 'converse', do: 'list' }]);
  assert.equal(requestOf(['batch', '[{"batch":[]}]']).req.reads[0].refused, 'batch-item');
  assert.deepEqual(requestOf(['catalog']).req, { op: 'catalog' });
  assert.deepEqual(requestOf(['context', 'reading', 'room', '--cursor', '100']).req, { op: 'context', words: 'reading room', cursor: 100 });
  const shot = [];
  const v = await runViews(['the library', 'fountain', '--out', 'ref.png'], async (args) => { shot.push(args); return { ok: true, picture: args[2] }; });
  assert.deepEqual(shot, [['the library', '--out', 'ref-1.png'], ['fountain', '--out', 'ref-2.png']]);
  assert.equal(v.ok, true);
  assert.equal((await runViews([], async () => ({}))).code, 'views-form');
});

test('#3851: near keeps what is within its metres of an id, a name or me, from the poses composed up the tree', () => {
  const ONE = 2 ** 30, half = Math.round(ONE * Math.SQRT1_2), m = 1e6;
  const at = (id, name, kind, parent, pos, rot) => [id, { id, name, kind, parent, path: [], children: 0, pos, ...(rot ? { rot } : {}) }];
  const posed = new Map([
    at('z', 'Eden', 'eden:world', null, [0, 0, 0]),
    // The square is turned a quarter about y: its +x is the world's -z.
    at('sq', 'the square', 'eden:place', 'z', [100 * m, 0, 0], [half, 0, half, 0]),
    at('f', 'fountain', 'eden:fountain', 'sq', [10 * m, 0, 0]),
    at('b', 'bench', 'eden:bench', 'sq', [0, 0, 50 * m]),
    at('far', 'far bench', 'eden:bench', 'z', [500 * m, 0, 0]),
    at('me', 'Ada', 'souls:body', 'z', [100 * m, 0, -12 * m]),
  ]);
  const p = placeOf(posed, 'f').pos.map((c) => Math.round(c / m));
  assert.deepEqual(p, [100, 0, -10], 'turned with its parent');
  assert.equal(NEAR_METRES, 80, "today's radius");
  const q = query(posed, [{ kind: 'eden:bench', near: 'the square' }, { find: 'fountain', near: 'me', within: 5 }, { find: 'bench', near: 'me', within: 1 }, { kind: 'eden:bench', near: 'nobody' }], { me: 'me' });
  assert.deepEqual(q.answers[0].found.map((r) => [r.id, r.metres]), [['b', 50]], 'the far bench is past 80 m');
  assert.deepEqual(q.answers[0].near, { id: 'sq', name: 'the square', within: 80 });
  assert.deepEqual(q.answers[1].found.map((r) => [r.id, r.metres]), [['f', 2]]);
  assert.deepEqual(q.answers[2].found, []);
  // first-day E5: none within the radius names the nearest anywhere, so far is never read as none
  assert.deepEqual(q.answers[2].nearest, { id: 'b', name: 'bench', kind: 'eden:bench', metres: 51 });
  assert.equal(q.answers[0].nearest, undefined, 'found within: no nearest beyond');
  assert.deepEqual(query(posed, [{ kind: 'eden:bench', near: 'me', within: 10 }], { me: 'me' }).answers[0].nearest.id, 'b');
  assert.equal(q.answers[3].code, 'query.unknown-near');
  assert.equal(query(posed, [{ find: 'fountain', near: 'me' }]).answers[0].code, 'query.unknown-near', 'no body: me is not placed');
});

test('a garden drawn as an area is near the Soul that stands in it: 0 m, "you are there", in place; its place of the same name too', () => {
  const ring = [[64_000, 42_000], [76_000, 42_000], [76_000, 56_000], [64_000, 56_000]], one = (id, kind, extra = {}) => [id, { id, name: 'the flowers', kind, parent: 'g', path: [], children: 0, pos: [0, 0, 0], outline: ring, ...extra }];
  const seen = (x, y, z) => new Map([['g', { id: 'g', name: 'Eden', kind: 'eden:ground', parent: null, path: [], children: 0 }], one('bed', 'eden:flower_garden'), one('spot', 'eden:place'),
    ['fl', { id: 'fl', name: 'floor', kind: 'eden:floor', parent: 'bed', level: 0, surfaces: [[50, ring]], path: [], children: 0 }], ['me', { id: 'me', name: 'Ada', kind: 'souls:body', soul: 's', parent: 'g', path: [], children: 0, pos: [x * 1e6, y * 1e6, z * 1e6] }]]);
  const near = (rows) => query(rows, [{ find: 'the flowers', near: 'me', within: 5 }], { me: 'me' }).answers[0].found.map((r) => [r.id, r.metres]).sort();
  const inside = seen(64.499, 0.05, 42.333), m = metresFrom(inside, 'me', { placed: true });
  assert.deepEqual(near(inside), [['bed', 0], ['spot', 0]]);
  assert.deepEqual(['bed', 'spot'].map((k) => m.dir(inside.get(k))), ['you are there', 'you are there']);
  assert.deepEqual(placeCheck(inside, {}, 's', 'bed'), { in_place: true });
  assert.deepEqual(near(seen(61, 0, 50)), [['bed', 3], ['spot', 3]], 'beside it: to its edge');
  assert.deepEqual(near(seen(50, 0, 50)), [], 'beyond the 5 m');
});

test('first-day E5: find\'s metres, from the Soul to anything placed; a zone at the ground\'s origin has none', () => {
  const m = 1e6, at = (id, parent, pos) => [id, { id, name: id, kind: 'k', parent, path: [], children: 0, ...(pos ? { pos } : {}) }];
  const rows = new Map([at('g', null, null), at('zone', 'g', [0, 0, 0]), at('me', 'g', [1 * m, 0, 0]), at('house', 'g', [30 * m, 0, 40 * m]), at('shelf', 'house', [0, 0, 0])]);
  const placed = metresFrom(rows, 'me', { placed: true }), any = metresFrom(rows, 'me');
  assert.equal(Math.round(placed(rows.get('shelf'))), 49, 'at its house\'s origin, placed by the house');
  assert.equal(placed(rows.get('zone')), undefined);
  assert.equal(any(rows.get('zone')), 1, 'near queries keep every pose');
  assert.equal(metresFrom(rows, 'nobody'), null);
});

test('#5926: kind records are left out of context, find and query by default, counted, and shown with --kinds', () => {
  const withKinds = new Map([...rows,
    row('k-1', 'library lamp', 'souls:kind', 'w-1', ['Eden']),
    row('k-2', 'library shelf', 'souls:kind@3', 'w-1', ['Eden'])]);
  const c = context(withKinds, 'library');
  assert.ok(!c.targets.some((t) => t.ref.startsWith('k-')), JSON.stringify(c.targets));
  assert.deepEqual(c.hidden, { kinds: 2, show: '--kinds' });
  assert.deepEqual(context(withKinds, 'library', { kinds: true }).targets.filter((t) => t.ref.startsWith('k-')).map((t) => t.ref), ['k-1', 'k-2']);
  assert.equal(context(rows, 'library').hidden, undefined, 'nothing hidden, nothing said');
  const [found, shown, place, shownPlace] = query(withKinds, [{ find: 'library' }, { find: 'library', kinds: true }, { place: 'w-1' }, { place: 'w-1', kinds: true }]).answers;
  assert.ok(!found.found.some((f) => f.id.startsWith('k-')));
  assert.deepEqual(found.hidden, { kinds: 2, show: '--kinds' });
  assert.ok(shown.found.some((f) => f.id === 'k-1'));
  assert.deepEqual(place.inside.map((r) => r.id), ['w-2', 'w-3']);
  assert.deepEqual(place.hidden, { kinds: 2, show: '"kinds":true' });
  assert.equal(shownPlace.inside.length, 4);
  assert.deepEqual(requestOf(['find', 'library', '--kinds']).req, { op: 'find', words: 'library', kinds: true });
  assert.deepEqual(requestOf(['context', 'library', '--kinds']).req, { op: 'context', words: 'library', kinds: true });
  assert.equal(requestOf(['find', 'library']).req.kinds, undefined);
});

test('K12: a query\'s find uses the kinds\' synonyms, as find does', () => {
  const kinds = { 'eden:fountain': { format: 'souls-entry/1', kind: 'eden:fountain', card: { synonyms: ['syn_spring'] }, text: { syn_spring: 'spring' } } };
  const [none] = query(rows, [{ find: 'spring' }]).answers;
  assert.deepEqual(none.found, [], 'without the entries, the synonym is no word of the fountain\'s');
  const [found, near] = query(rows, [{ find: 'spring' }, { find: 'spring', near: 'the square', within: 500 }], { kinds }).answers;
  assert.deepEqual(found.found.map((f) => f.id), ['w-7'], 'the fountain, by its card\'s synonym');
  assert.deepEqual(near.found.map((f) => f.id), ['w-7'], 'and near a place too');
});

test('souls#7175: a place drawn as an area stands at its outline\'s middle for "X by Y"; a thing at its own place', () => {
  const rows = new Map([
    ['g', { id: 'g', kind: 'eden:ground' }],
    // a place at the ground's origin, its outline (mm) a 20 m square whose middle is 40 m east, 10 m south
    ['reeds', { id: 'reeds', kind: 'eden:place', parent: 'g', outline: [[30_000, 0], [50_000, 0], [50_000, 20_000], [30_000, 20_000]] }],
    ['bench', { id: 'bench', kind: 'eden:bench', parent: 'g', pos: [42_000_000, 0, 12_000_000] }],
  ]);
  assert.deepEqual(spotOf(rows, 'reeds'), [40_000_000, 0, 10_000_000]);
  assert.deepEqual(spotOf(rows, 'reeds').ring, [[30_000_000, 0], [50_000_000, 0], [50_000_000, 20_000_000], [30_000_000, 20_000_000]], 'its outline, to measure to its edge');
  // soulsimulation#8826: an uneven outline's middle is the centre of its area, as the world takes it, either way round:
  // an L with arms of 20 m, 4 m wide, (40·2 + 32·12)/72 m along x and (40·10 + 32·2)/72 m along z from its corner
  const l = [[0, 0], [20_000, 0], [20_000, 4_000], [4_000, 4_000], [4_000, 20_000], [0, 20_000]].map(([x, z]) => [x + 30_000, z - 50_000]);
  for (const outline of [l, [...l].reverse()]) {
    const [x, , z] = spotOf(new Map([['l', { id: 'l', kind: 'eden:place', outline }]]), 'l');
    assert.deepEqual([x, z].map(Math.round), [30e6 + 464e6 / 72, -50e6 + 464e6 / 72].map(Math.round));
  }
  // No area (its corners on one line): the mean of the corners
  assert.deepEqual(spotOf(new Map([['s', { id: 's', kind: 'eden:place', outline: [[0, 0], [1_000, 0], [5_000, 0]] }]]), 's'), [2_000_000, 0, 0]);
  assert.deepEqual(spotOf(rows, 'bench'), [42_000_000, 0, 12_000_000]);
  assert.equal(spotOf(rows, 'nothing'), undefined);
});

// soulsimulation/soulsimulation#8261: the reads' `in` names the room a body stands in, as `find` and `look` do (#8203).
// Dot stood in a house's kitchen: a kind list and a catalog's nearest said only the house and what that is in.
test('#8261: a kind list and a catalog\'s nearest name the room a body stands in, ahead of its building', () => {
  const house = [{ id: 'h1', name: 'eden-house-1-kitchen', scale: 'building', by: 'tree' }, { id: 'pl', name: 'place-eden-housing', scale: 'region', by: 'tree' }];
  const room = (id, name, outline) => Object.defineProperty({ id, name, kind: 'eden:room', scale: 'place', parent: 'f', path: ['eden-house-1-kitchen', 'floor 853'], up: house, children: 0, pos: [0, 0, 0] }, 'outline', { value: outline });
  const rows = new Map([
    { id: 'pl', name: 'place-eden-housing', kind: 'eden:place', scale: 'region', parent: null, path: [], children: 1 },
    { id: 'h1', name: 'eden-house-1-kitchen', kind: 'eden:house', scale: 'building', parent: 'pl', path: ['place-eden-housing'], up: house.slice(1), children: 1 },
    { id: 'f', name: 'floor 853', kind: 'eden:floor', parent: 'h1', path: ['place-eden-housing', 'eden-house-1-kitchen'], up: house, children: 4 },
    room('kit', 'Kitchen', [[0, 0], [4000, 0], [4000, 4000], [0, 4000]]),
    room('cls', 'Classroom', [[5000, 0], [9000, 0], [9000, 4000], [5000, 4000]]),
    { id: 'dot', name: 'Dot', kind: 'souls:body', scale: 'soul', soul: 'soul-dot', parent: 'f', path: ['eden-house-1-kitchen', 'floor 853'], up: house, children: 0, pos: [2_000_000, 0, 2_000_000] },
    { id: 'pan', name: 'pan', kind: 'eden:pan', scale: 'thing', parent: 'f', path: ['eden-house-1-kitchen', 'floor 853'], up: house, children: 0, pos: [7_000_000, 0, 2_000_000] },
  ].map((r) => [r.id, r]));
  const kitchen = 'Kitchen, eden-house-1-kitchen, place-eden-housing';
  assert.equal(query(rows, [{ kind: 'souls:body' }]).answers[0].found[0].in, kitchen, 'a kind list');
  assert.equal(catalog(rows, {}, { me: 'pan' }).kinds.find((k) => k.kind === 'souls:body').nearest.in, kitchen, 'a catalog\'s nearest');
  assert.equal(query(rows, [{ kind: 'eden:pan' }]).answers[0].found[0].in, 'Classroom, eden-house-1-kitchen, place-eden-housing', 'a thing set down, the same');
  // Outside every room's outline (a landing), the building as before.
  const landing = new Map(rows).set('dot', { ...rows.get('dot'), pos: [2_000_000, 0, 9_000_000] });
  assert.equal(query(landing, [{ kind: 'souls:body' }]).answers[0].found[0].in, 'eden-house-1-kitchen, place-eden-housing');
});

// soulsimulation/soulsimulation#4932: a town's zone sits at the ground's origin and says where it is by its outline alone; read as a thing there, a
// drive to it went to the middle of the map.
test('soulsimulation#4932: a region of any kind is where its outline is, and a row with no place of its own is nowhere', () => {
  const town = [[-1_890_000, 805_000], [-1_055_000, 805_000], [-1_055_000, 1_450_000], [-1_890_000, 1_450_000]];
  const rows = new Map([{ id: 'g', kind: 'eden:ground' }, { id: 'zone', kind: 'eden:zone', parent: 'g', pos: [0, 0, 0], fields: new Map([[11, town]]) }, { id: 'named', kind: 'eden:place', parent: 'g', outline: town },
    { id: 'bare', kind: 'eden:zone', parent: 'g', pos: [0, 0, 0] }, { id: 'inn', kind: 'eden:bar', parent: 'g', pos: [5_000_000, 0, 6_000_000] }].map((r) => [r.id, r]));
  for (const id of ['zone', 'named']) assert.deepEqual([groundOf(rows, id).at, groundOf(rows, id).ring.length], [[-1472.5, 1127.5], 4], id);
  assert.deepEqual([groundOf(rows, 'bare'), groundOf(rows, 'inn'), groundOf(rows, 'none')], [null, { at: [5, 6], ring: null }, null]);
});
