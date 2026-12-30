// soulsimulation/soulsimulation#11580: two houses with the same furniture, as an imported town has them.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { copySpace } from './space.mjs';
import { CHOICES_MOST, lostIn, meantIds, offered, saidWith, settle, sideOf, theOneCalled, withId } from './which-one.mjs';

const box = (x, z, w, d) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]].map((p) => p.map((v) => v * 1000));
/** A house 12 m wide at x, its bedroom to the west and its living room to the east, on two floors; a wardrobe in each. */
const house = (k, x, name) => [
  { id: `h-${k}0`, name, kind: 'eden:house', parent: 'w-1', pos: [x * 1e6, 0, 0] },
  ...[0, 1].flatMap((f) => [
    { id: `h-${k}${f}1`, name: `floor ${f}`, kind: 'eden:floor', parent: `h-${k}0`, level: f, pos: [0, f * 3e6, 0] },
    { id: `h-${k}${f}2`, name: f ? 'attic' : 'bedroom', kind: 'eden:room', parent: `h-${k}${f}1`, outline: box(0, 0, 6, 8) },
    { id: `h-${k}${f}3`, name: f ? 'loft' : 'living', kind: 'eden:room', parent: `h-${k}${f}1`, outline: box(6, 0, 6, 8) },
    { id: `h-${k}${f}4`, name: 'bedroom-wardrobe', kind: 'eden:wardrobe', parent: `h-${k}${f}1`, pos: [1e6, 0, 4e6] },
  ]),
  { id: `h-${k}9`, name: 'living-sofa', kind: 'eden:sofa', parent: `h-${k}01`, pos: [11e6, 0, 4e6] },
];
const nodes = () => [
  { id: 'w-1', name: 'ground 1', kind: 'eden:ground', parent: null },
  { id: 'w-2', name: 'North Side', kind: 'eden:place', parent: 'w-1', outline: box(-5, -5, 30, 30) },
  { id: 'w-3', name: 'Cat in Hat', kind: 'eden:sign', parent: 'w-1', pos: [0, 0, -9e6] },
  { id: 'w-4', name: 'old oak', kind: 'eden:tree', parent: 'w-1', pos: [3e6, 0, 20e6] },
  ...house(1, 0, 'Rosa\'s house'), ...house(2, 100, 'Tom\'s house'), ...house(3, 200, 'eden-house-3'),
];
const plan = copySpace(nodes());
const refusal = (f) => { try { f(); } catch (e) { return e; } return assert.fail('not refused'); };

test('a word that is no kind names a thing only when that one thing is called exactly so', () => {
  const plan = copySpace([...nodes(), { id: 'w-5', name: 'land-artists-lane', kind: 'eden:path', parent: 'w-1', pos: [0, 0, 30e6] }]);
  assert.equal(theOneCalled(plan, 'land-artists-lane').id, 'w-5');
  for (const word of ['oak', 'artists-lane', 'sofa', 'tree', 'floor']) assert.equal(theOneCalled(plan, word), null, word);
  // several called exactly so: which one is asked, not told there is none
  const e = refusal(() => theOneCalled(plan, 'bedroom-wardrobe'));
  assert.deepEqual([e.code, e.message, e.some.length], ['name-ambiguous', '6 things are called "bedroom-wardrobe"', 6]);
});

test('a name with its place is taken as it is said', () => {
  const id = (s) => plan.find(s).id;
  assert.equal(id('living-sofa in Rosa\'s house'), 'h-19');
  assert.equal(id('the living-sofa in the eden-house-3'), 'h-39');
  assert.equal(id('bedroom-wardrobe in bedroom in Tom\'s house'), 'h-204', 'the room of that house');
  assert.equal(id('bedroom-wardrobe in attic, Tom\'s house'), 'h-214', 'as an answer writes a place');
  assert.equal(id('living-sofa in North Side'), 'h-19', 'a named area holds what stands inside its outline');
  assert.equal(id('living-sofa near 110,5'), 'h-29');
  assert.equal(id('Cat in Hat'), 'w-3', 'a whole name first, whatever words are in it');
  assert.equal(id('h-29'), 'h-29');
});

test('several fit: none is taken, and all of them are told', () => {
  for (const s of ['living-sofa', 'bedroom-wardrobe in Rosa\'s house', 'living-sofa near 60,4']) assert.equal(refusal(() => plan.find(s)).code, 'name-ambiguous', s);
  const near = refusal(() => plan.find('living-sofa near 60,4'));
  assert.deepEqual(near.some.map((r) => r.id), ['h-19', 'h-29', 'h-39'], 'from the spot said, nearest first');
  assert.equal(refusal(() => plan.find('living-sofa in Mia\'s house')).code, 'nothing-by-that-name');
  const no = refusal(() => plan.find('living-sofa in old oak'));
  assert.deepEqual([no.code, no.some[0].id], ['name-not-there', 'h-19']);
  assert.equal(plan.find('no such thing'), null);
  assert.equal(plan.find('no such thing in Rosa\'s house'), null);
});

test('an edit takes the one that is called so, and never guesses', async () => {
  const of = async (ops, relation) => { const meant = await meantIds({ ops, relation }, async () => plan); return { ops, relation, meant }; };
  const a = await of([{ op: 'move', node: 'living-sofa in Tom\'s house', in: 'attic in Tom\'s house' }], { near: 'old oak', facing: 'n', between: ['Cat in Hat', 'h-19'] });
  assert.deepEqual(a.ops, [{ op: 'move', node: 'h-29', in: 'h-212' }]);
  assert.deepEqual(a.relation, { near: 'w-4', facing: 'n', between: ['w-3', 'h-19'] });
  assert.deepEqual(a.meant[0], { asked: 'living-sofa in Tom\'s house', id: 'h-29' });
  await assert.rejects(of([{ op: 'remove', node: 'living-sofa' }]), { code: 'name-ambiguous' });
  await assert.rejects(of([{ op: 'remove', node: 'oak' }]), { code: 'name-ambiguous' }, 'a name that only holds the word is not taken for an edit');
  assert.equal(plan.find('oak').id, 'w-4', 'and is for a look');
  const batch = [{ op: 'place', name: 'table', in: 'w-1' }, { op: 'place', name: 'cup', in: 'table' }, { op: 'remove', node: 'gone-1' }];
  assert.deepEqual((await of(structuredClone(batch))).ops, batch, 'a batch\'s own names, and what nothing is called, stay');
  await meantIds({ ops: [{ op: 'remove', node: `${'0'.repeat(32)}-7` }], relation: null }, () => assert.fail('an id reads no plan'));
  // the ground's own commands, and a move of several: soulsimulation/soulsimulation#11608
  const world = async (w) => { await meantIds({ world: w }, async () => plan); return w; };
  assert.deepEqual(await world({ verb: 'land', land: 'flatten', in: 'attic in Tom\'s house' }), { verb: 'land', land: 'flatten', in: 'h-212' });
  assert.deepEqual(await world({ verb: 'move', by: '1,0', refs: ['old oak', 'h-19'] }), { verb: 'move', by: '1,0', refs: ['w-4', 'h-19'] });
  // `place --each`/`--scatter --in <area>` means what stands inside it: its id would mean what is under it, and there is nothing
  const hill = copySpace([{ id: 'g-1', name: 'ground 1', kind: 'eden:ground', parent: null, pos: [0, 0, 0] },
    { id: 'a-7', name: 'Birch Hill', kind: 'eden:place', parent: 'g-1', pos: [0, 0, 0], outline: [[-20000, -20000], [20000, -20000], [20000, 20000], [-20000, 20000]] }]);
  const into = async (w) => { await meantIds({ world: w }, async () => hill); return w.in; };
  assert.equal(await into({ verb: 'place', scatter: '16', in: 'birch-hill' }), 'birch-hill');
  assert.equal(await into({ verb: 'place', scatter: '16', in: 'ground 1' }), 'g-1');
  // an area drawn by two nodes of one name is one area; two things of one name are still asked about
  const ring = [[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]], twice = copySpace([{ id: 'g-1', name: 'ground 1', kind: 'eden:ground', parent: null, pos: [0, 0, 0] },
    ...['eden:place', 'eden:zone'].map((kind, i) => ({ id: `a-${i + 1}`, name: 'old plaza', kind, parent: 'g-1', pos: [0, 0, 0], outline: ring })),
    ...[1, 2].map((i) => ({ id: `t-${i}`, name: 'oak', kind: 'eden:thing', parent: 'g-1', pos: [i * 1e6, 0, 0] }))]);
  const plaza = async (w) => { await meantIds({ world: w }, async () => twice); return w.in; };
  assert.equal(await plaza({ verb: 'place', scatter: '16', in: 'old plaza' }), 'old plaza');
  await assert.rejects(plaza({ verb: 'place', scatter: '16', in: 'oak' }), { code: 'name-ambiguous' });
  // two gardens 480 m apart are two: which one is asked, and nothing is planted in either
  const gardens = copySpace([{ id: 'g-1', name: 'ground 1', kind: 'eden:ground', parent: null, pos: [0, 0, 0] },
    ...[0, 480].map((x, i) => ({ id: `a-${i + 1}`, name: 'garden', kind: 'eden:place', parent: 'g-1', pos: [x * 1e6, 0, 0], outline: ring }))]);
  await assert.rejects(meantIds({ world: { verb: 'place', scatter: '16', in: 'garden' } }, async () => gardens), { code: 'name-ambiguous' });
  await meantIds({ world: { verb: 'land', land: 'raise', near: '10,5' } }, () => assert.fail('a point is no name'));
  await meantIds({ world: { verb: 'weather', kind: 'rain' } }, () => assert.fail('nor is a weather'));
});

test('an edit never takes a thing that was not meant: a place said in part, near one of many, two almost as near', async () => {
  const at = (id, name, x, z, more = {}) => ({ id, name, kind: 'eden:thing', parent: 'g-1', pos: [x * 1e6, 0, z * 1e6], ...more });
  const yard = copySpace([
    { id: 'g-1', name: 'ground 1', kind: 'eden:ground', parent: null },
    { id: 'g-2', name: 'Tomato garden', kind: 'eden:place', parent: 'g-1', outline: box(0, 0, 10, 10) },
    at('g-3', 'wardrobe', 5, 5), at('g-4', 'hook', 0.1, 0, { parent: 'g-3' }),
    ...[0, 1, 2, 3].flatMap((k) => [at(`s-${k}`, 'stool', 50 + 20 * k, 0), at(`l-${k}`, 'lamp', 50 + 20 * k, 1 + k)]),
    at('c-1', 'chair', 312.45, 40), at('c-2', 'chair', 311.9, 40), at('c-3', 'chair', 330, 40),
    { id: 'k-1', name: 'kitchen', kind: 'eden:place', parent: 'g-1', outline: box(100, 100, 5, 5) }, { id: 'k-2', name: 'kitchen', kind: 'eden:place', parent: 'g-1', outline: box(500, 100, 5, 5) },
    at('k-3', 'cup', 502, 102),
  ]);
  const edit = async (node) => { const ops = [{ op: 'remove', node }]; await meantIds({ ops }, async () => yard); return ops[0].node; };
  const no = async (node, code) => { const e = await edit(node).then((got) => assert.fail(`${node} took ${got}`), (x) => x); assert.equal(e.code, code, `${node}: ${e.message}`); return e; };
  // the place, called so in full, at every depth
  assert.match((await no('wardrobe in Tom', 'nothing-by-that-name')).message, /nothing called "Tom"/);
  await no('hook in wardrobe in Tom', 'nothing-by-that-name');
  assert.equal(await edit('wardrobe in tomato garden'), 'g-3');
  assert.equal(await edit('hook in wardrobe in Tomato garden'), 'g-4');
  assert.equal(yard.find('wardrobe in Tom').id, 'g-3', 'a look may');
  // near a name four things have: which of the four is asked, and the command is ready with the first
  const e = await no('lamp near stool', 'name-ambiguous');
  assert.deepEqual(e.some.map((r) => r.id), ['s-0', 's-1', 's-2', 's-3']);
  const a = await settle(e, async () => ({ ok: false }), { words: ['remove', 'lamp near stool'], prefix: 'god ' });
  assert.equal(a.try, 'god remove "lamp near s-0"');
  assert.equal(await edit('lamp near s-0'), 'l-0', 'and that command is taken');
  assert.equal(yard.find('lamp near stool').id, 'l-0', 'a look may');
  // two chairs that are both at 312,40 in whole metres
  assert.deepEqual((await no('chair near 312,40', 'name-ambiguous')).some.map((r) => r.id).slice(0, 2), ['c-2', 'c-1']);
  assert.equal(await edit('chair near 330,41'), 'c-3');
  assert.equal(yard.find('chair near 312,40').id, 'c-2', 'a look may');
  // a place near a spot that is near none of its name
  await no('cup in kitchen near 300,100', 'name-ambiguous');
});

test('the refusal is the whole answer: nearest first, where each is, the command ready', async () => {
  const e = refusal(() => plan.find('bedroom-wardrobe')), asked = [];
  const ask = async (req) => { asked.push(req.op); return req.op === 'last-place' ? { ok: true, by: 'message', at: [200, 0] } : { ok: true, found: [{ id: req.words, in: `room of ${req.words}` }] }; };
  const a = await settle(e, ask, { words: ['move', 'bedroom-wardrobe', '--near', 'old oak'], prefix: 'souls god ' });
  assert.equal(a.choices.length, CHOICES_MOST);
  assert.deepEqual([a.choices[0].id, a.choices[0].where, a.choices[0].metres], ['h-304', 'room of h-304, west side', 4.1]);
  assert.deepEqual([a.more, a.nearest_to, a.try], [1, 'where your owner\'s last message points', 'souls god move h-304 --near "old oak"']);
  const old = await settle(e, async () => { throw new Error('unknown op'); }, { words: ['x'] });
  assert.deepEqual([old.choices[0], old.try, old.nearest_to], [{ id: 'h-104', name: 'bedroom-wardrobe', where: 'west side' }, undefined, undefined], 'a daemon from before: no order, no words, still the ids');
});

test('sides and words', () => {
  assert.deepEqual([[5, 0], [0, 5], [0, -5], [-5, -5], [0.2, 0]].map((p) => sideOf(p, [0, 0])), ['east side', 'south side', 'north side', 'north-west side', null]);
  assert.deepEqual(saidWith('cup in box in the kitchen').map((s) => [s.name, s.place]), [['cup', 'box in the kitchen'], ['cup in box', 'kitchen']]);
  assert.equal(withId(['batch', 'a.json'], 'sofa', 'h-1'), null);
});

// soulsimulation/soulsimulation#12175: the words people say for a place.
const yards = (x, z, w, d = w) => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]].map((p) => p.map((v) => v * 1000));
const town = () => copySpace([
  { id: 't-0', name: 'place 0', kind: 'eden:extent', parent: null }, { id: 't-1', name: 'ground 1', kind: 'eden:ground', parent: 't-0' },
  { id: 't-2', name: 'Eden Classroom', aliases: ['schoolroom'], kind: 'eden:hall', parent: 't-1', pos: [40e6, 0, 0] },
  { id: 't-3', name: 'West Hall', kind: 'eden:hall', parent: 't-1', pos: [90e6, 0, 0] }, { id: 't-4', name: 'floor', kind: 'eden:floor', parent: 't-3' },
  ...[5, 6].map((i) => ({ id: `t-${i}`, name: `desk ${i}`, kind: 'eden:school_desk', parent: 't-4', pos: [i * 1e6, 0, 0] })),
  // a plaza drawn twice, one ring a little inside the other, and a small one of its name far off
  { id: 't-7', name: 'Old Plaza', kind: 'eden:place', parent: 't-1', outline: yards(1, 1, 18) }, { id: 't-8', name: 'old plaza', kind: 'eden:zone', parent: 't-1', outline: yards(0, 0, 20) },
  { id: 't-9', name: 'Green', kind: 'eden:zone', parent: 't-1', outline: yards(0, 50, 9) }, { id: 't-10', name: 'Green', kind: 'eden:place', parent: 't-1', outline: yards(300, 50, 9) },
  ...['eden:place', 'eden:footpath'].map((kind, i) => ({ id: `t-${11 + i}`, name: 'East Walk', kind, parent: 't-1', line: [[100000, 0], [100000, 60000]], width: 4000 })),
  ...[1, 2].map((i) => ({ id: `t-${20 + i}`, name: `walk-bench-${i}`, kind: 'eden:bench', parent: 't-1', pos: [i * 1e6, 0, 0] })), { id: 't-30', name: 'fig', kind: 'eden:tree', parent: 't-1', pos: [0, 0, 0] }, { id: 't-31', name: 'fig', kind: 'eden:tree', parent: 't-1', pos: [0, 0, 0] },
]);
const found = (...rows) => async (req) => (req.op === 'last-place' ? { ok: true, by: 'edit', at: [0, 0] } : rows.find((r) => r[0] === req.words)?.[1] ?? { ok: true, found: /^t-/.test(req.words) ? [{ id: req.words, in: 'town' }] : [] });
const school = { ok: true, found: [{ id: 't-2', why: ['alias: school'] }, ...['t-5', 't-6'].map((id) => ({ id, why: ['kind: school'] }))] };

test('#12175: a place several nodes of one name draw is one, two of one name apart are asked about, and what is changed is always asked about', async () => {
  const space = town();
  assert.equal(space.find('old plaza').id, 't-8', 'the larger');
  assert.equal(space.find('East Walk').id, 't-11');
  assert.deepEqual(space.at(space.find('East Walk')), [100, 30], 'halfway along it, not the middle of the world');
  for (const words of ['green', 'fig']) assert.equal(refusal(() => space.find(words)).some.length, 2, `${words}: two gardens, and two trees on one spot`);
  const meant = async (what) => { await meantIds(what, async () => space); return what; };
  assert.equal((await meant({ relation: { near: 'Old Plaza' } })).relation.near, 't-8');
  assert.equal((await meant({ world: { verb: 'place', in: 'old plaza' } })).world.in, 'old plaza', 'by its name it means what stands inside it');
  await assert.rejects(meant({ relation: { beside: 'Green' } }), { code: 'name-ambiguous' });
  for (const what of [{ ops: [{ op: 'remove', node: 'Old Plaza' }] }, { world: { verb: 'clone', ref: 'old plaza' } }, { world: { verb: 'move', refs: ['old plaza'] } }]) await assert.rejects(meant(what), { code: 'name-ambiguous' }, JSON.stringify(what));
  const some = refusal(() => space.find('walk'));
  assert.deepEqual((await settle(some, found(), { words: ['walk'] })).choices.map((c) => c.name), ['East Walk', 'walk-bench-1', 'walk-bench-2'], 'the place before the benches named after it, though they are nearer');
});

test('#12175: a word nothing is called by is answered with the places search finds for it, and is taken by none', async () => {
  const space = town(), offer = (word, words, ...rows) => offered({ asked: word, lost: word }, found(...rows), async () => space, { words, prefix: 'god ' });
  const a = await offer('school', ['place', 'eden:swing', '--near', 'school'], ['school', school]);
  assert.deepEqual(a.choices.map((c) => c.name), ['Eden Classroom', 'West Hall'], 'the hall for its desks, once, in the order of the search');
  assert.equal(a.try, 'god place eden:swing --near t-2');
  assert.match(a.fix, /^nothing is called "school"/);
  assert.deepEqual((await offer('school', ['remove', 'school'], ['school', school])).choices.map((c) => c.name), ['Eden Classroom', 'desk 5', 'desk 6'], 'what is to be changed is the thing itself');
  assert.equal((await offer('school', ['remove', 'school'], ['school', school])).try, undefined, 'taking away what was only found is not made ready');
  assert.deepEqual((await offer('hall', ['where', 'hall'], ['hall', { ok: true, found: [{ id: 't-3', why: ['name: hall'] }, { id: 't-5', why: ['is: hall'] }] }])).choices.map((c) => c.name), ['West Hall'], 'what stands in a place found is no place more');
  // a word in no text: the world's own word that begins alike
  assert.deepEqual((await offer('schoolhouse', ['where', 'schoolhouse'], ['schoolroom', school])).choices.map((c) => c.name), ['Eden Classroom', 'West Hall']);
  assert.deepEqual((await offer('town square', ['where', 'town square'], ['town square', { ok: true, found: [], near: [{ id: 't-8', why: ['is: square'] }] }])).choices.map((c) => c.id), ['t-8']);
  assert.equal(await offer('zzz', ['where', 'zzz']), null);
  assert.equal(await offered({ asked: 'school', lost: 'school' }, async () => { throw new Error('gone'); }, async () => space, { words: ['where', 'school'] }), null, 'no daemon: the refusal as it was');
  // an edit never lands on a place that was only found
  await meantIds({ relation: { near: 'school' } }, async () => space).then((m) => assert.deepEqual(m, []));
  // a thing said with a place nothing is called by
  const e = refusal(() => space.find('fig in school'));
  const b = await offered(lostIn(e), found(['school', school]), async () => space, { words: ['move', 'fig in school'], prefix: 'god ' });
  assert.equal(b.try, 'god move "fig in t-2"');
  assert.deepEqual([lostIn({ code: 'edit.batch', detail: 'square is not an id' }), lostIn({ code: 'select.area-unknown', detail: 'no area here is named "the school"' })?.lost, lostIn({ code: 'edit.batch', detail: 'x' }), lostIn({ code: 'refused' })], [{ asked: 'square', lost: 'square' }, 'the school', null, null]);
});

test('#12175: near, beside, inside and along a place an outline and a path of one name draw, whichever is larger, and a path alone', async () => {
  const { relationSpots } = await import('./space.mjs'), { requestOf, resolve } = await import('./souls-god.mjs');
  const path = { kind: 'eden:footpath', parent: 't-1', line: [[100000, 0], [100000, 60000]], width: 4000 };
  for (const [what, outline, edge] of [['the outline larger', yards(90, 0, 20, 60), 110], ['the path larger', yards(98.5, 0, 3, 60), 101.5], ['a path alone', null, 102]]) {
    const nodes = [{ id: 't-0', name: 'place 0', kind: 'eden:extent', parent: null }, { id: 't-1', name: 'ground 1', kind: 'eden:ground', parent: 't-0' }, { id: 't-3', name: 'East Walk', ...path },
      ...(outline ? [{ id: 't-2', name: 'East Walk', kind: 'eden:place', parent: 't-1', outline }] : [])];
    const space = copySpace(nodes), to = async (relation) => { await meantIds({ relation }, async () => space); return relation; };
    const spots = async (relation) => relationSpots(await to(relation), { kind: 'eden:bench' }, { space, kinds: {}, entries: {}, ground: 't-1' });
    const [{ at }] = await spots({ near: 'East Walk' });
    const off = Math.abs(at[0] - 100) - (edge - 100); // at its edge, halfway along (#12187)
    assert.ok(off > 0 && off < 2 && Math.abs(at[1] - 30) < 3, `${what}: near ${at}`);
    const row = await spots({ along: 'East Walk', count: 2, step: 5 });
    assert.ok(row.length === 2 && row.every((s) => Math.abs(s.at[0] - 100) < 4 && s.at[1] > 20 && s.at[1] < 40), `${what}: along ${JSON.stringify(row.map((s) => s.at))}`);
    if (outline) assert.equal((await to({ inside: 'East Walk' })).inside, 't-2', what);
    // as the command itself says it: the word stands in the operation too
    for (const [flag, ...more] of [['--near'], ['--beside'], ['--along', '--count', '2']]) {
      const { req, relation } = requestOf(['place', 'eden:bench', flag, 'East Walk', ...more]);
      await meantIds({ ops: req.ops, relation, world: req.world }, async () => space);
      assert.equal(relation[flag.slice(2)], outline && flag !== '--along' ? 't-2' : 't-3', `${what}: ${flag}`);
    }
    const world = { nodes: nodes.map((n) => ({ at: [0, 0, 0], ...n })), space: nodes }, beside = async (more) => resolve({ op: 'edit', ops: [{ op: 'place', name: 1, kind: 'eden:bench' }] }, await to({ beside: 'East Walk', ...more }), world).ops[0].at;
    const [x, , z] = await beside({});
    assert.ok(z === 30000 && x / 1000 > edge && x / 1000 < edge + 1.5, `${what}: beside ${x}, ${z}`);
    assert.deepEqual(await beside({ dir: 'w', dist: 7 }), [93000, 0, 30000], `${what}: so far from its middle`);
  }
});
