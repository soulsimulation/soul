// The ported scoring (Engine v2 R7, #2701): catalog.mjs's cases, on the copy's rows.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { metresFrom } from '../daemon/reads.mjs';
import { freeText, openNear, toJoinLines } from '../together/join.mjs';
import { INDEX_KEEP_MS, INDEX_SLICE, SPREAD_MIN_M, counted, find, findLimit, fold, indexKept, whenIndexGoes, kindWordsOf, nameIn, partsOf, pathHeld, pathParts, placeName, rootsOf, score, slotName, spreadNear, thingParts, tokensOf, useWordOf, verbsOf } from './find.mjs';

const row = (id, name, kind, path = ['World']) => ({ id, name, kind, path });
const rows = [
  row('g-village', 'Eden Village', 'district'),
  row('g-library', 'Eden Library', 'building', ['World', 'Eden Village']),
  row('g-reading', 'Reading Room', 'room', ['World', 'Eden Village', 'Eden Library']),
  row('g-annex', 'Campus Library Annex', 'building'),
  row('g-house-3', 'Eden House 3', 'building'),
  row('g-house-3-kitchen', 'Eden House 3 Kitchen', 'room', ['World', 'Eden House 3']),
  row('g-house-3-study', 'Eden House 3 Study', 'room', ['World', 'Eden House 3']),
  row('e_b1', 'promenade-bench-1', 'core-bench-seat'),
  ...Array.from({ length: 12 }, (_, i) => row(`e_c${i}`, `library/chair-${i}`, 'core-chair', ['World', 'Eden Village', 'Eden Library', 'Reading Room'])),
];

test('the words: lower case, split on what is not a letter or digit, stop words dropped', () => {
  assert.deepEqual(tokensOf('Go to the Eden Library!'), ['eden', 'library']);
});

test('a word scores in the name, then the id, then the kind; a row missing a word scores nothing', () => {
  const f = { name: ['eden', 'library'], id: ['g', 'library'], kind: ['building'] };
  assert.equal(score(['library'], f), 5);
  assert.equal(score(['building'], f), 2);
  assert.equal(score(['eden', 'library'], f), 16, 'the whole name adds 6');
  assert.equal(score(['eden', 'kitchen'], f), 0);
  assert.equal(score(['librar'], f), 5, 'a start of four letters or more');
  assert.equal(score(['li'], f), 0, 'not shorter');
  assert.equal(score(['libraries'], f), 5, 'a plural by its stem');
});

test('#2274: the full name first, then the longest name the words hold whole, then the rest', () => {
  assert.equal(nameIn(['north', 'door', 'eden', 'house', '3', 'kitchen'], ['eden', 'house', '3']), 3);
  const names = (words) => find(rows, words).found.map((r) => r.name);
  assert.deepEqual(names('eden house 3 kitchen').slice(0, 2), ['Eden House 3 Kitchen', 'Eden House 3']);
  assert.deepEqual(names('the north door of Eden House 3 Kitchen').slice(0, 2), ['Eden House 3 Kitchen', 'Eden House 3']);
  assert.equal(names('eden house 3')[0], 'Eden House 3');
});

test('a kind finds its things; the limit cuts, and says how many more', () => {
  const r = find(rows, 'chairs', { limit: 5 });
  assert.equal(r.found.length, 5);
  assert.equal(r.more, 7);
  assert.deepEqual(r.found.map((x) => x.name), ['library/chair-0', 'library/chair-1', 'library/chair-2', 'library/chair-3', 'library/chair-4']);
  assert.equal(r.found[0].in, 'Reading Room, Eden Library, Eden Village');
  assert.equal(find(rows, 'bench').found[0].id, 'e_b1');
});

test('one search over whatever the copy holds: a set of ids narrows it, nothing else does', () => {
  // K10: the library before the annex: "library" is what the one is, and only a word of what the other is
  assert.deepEqual(find(rows, 'library').found.map((r) => r.id).slice(0, 2), ['g-library', 'g-annex']);
  assert.deepEqual(find(rows, 'library', { within: new Set(['g-library']) }).found.map((r) => r.id), ['g-library']);
  assert.deepEqual(find(rows, 'the').found, [], 'stop words alone find nothing');
});

test('a joined body keeps its Soul and parent through the search projection', () => {
  const body = { ...row('body-1', 'body 1', 'souls:body'), soul: 'soul-1', parent: 'ground-1' };
  assert.deepEqual(find([body], 'body').found[0], { id: body.id, name: body.name, kind: body.kind, soul: body.soul, parent: body.parent, in: 'World', why: ['name: body'] });
});

test('first-day E5: equal matches nearest first, each with its metres from the asker, anywhere in the world', () => {
  const far = { ...row('b-far', 'library-book', 'eden:book'), m: 400 }, near = { ...row('b-near', 'cottage-book', 'eden:book'), m: 12.4 };
  const shelf = { ...row('s', 'cottage-bookcase', 'eden:bookcase'), m: 3 };
  const r = find([far, near, shelf], 'book', { metres: (x) => x.m });
  // K10: the books before the bookcase (a book is what they are), each nearest first
  assert.deepEqual(r.found.map((x) => [x.id, x.metres]), [['b-near', 12], ['b-far', 400], ['s', 3]]);
  assert.equal(find([far], 'book').found[0].metres, undefined, 'no asker: no metres');
});

test('a place by its names, never the copy\'s nameless kind-and-number ones', () => {
  assert.equal(placeName(['place 0', 'ground 1', 'eden-house-1', 'floor 844', 'Living']), 'Living, eden-house-1');
  assert.equal(placeName(['place 0', 'ground 1']), 'ground 1, place 0');
});

test('soulsimulation/soulsimulation#11650: a second bath, named "bath 2" by its house, is a level of a path; a room only the copy names is not', () => {
  const up = [{ id: 'w-9', name: 'inn', scale: 'building', by: 'tree' }];
  const rows2 = new Map([{ id: 'w-9', name: 'inn', kind: 'mine:inn', scale: 'building', parent: null, path: [], children: 1 }, { id: 'w-10', name: 'floor 10', kind: 'eden:floor', parent: 'w-9', path: ['inn'], up, children: 5 },
    ...[['w-11', 'bath 2', 0], ['w-12', 'room 12', 5000]].map(([id, name, x]) => Object.defineProperty({ id, name, kind: 'eden:room', scale: 'place', parent: 'w-10', path: ['inn', 'floor 10'], up, pos: [x * 1000, 0, 0], children: 0 }, 'outline', { value: [[0, 0], [4000, 0], [4000, 4000], [0, 4000]] })),
    ...[['w-13', 'mug', 2], ['w-14', 'jug', 7]].map(([id, name, x]) => ({ id, name, kind: `eden:${name}`, scale: 'thing', parent: 'w-10', path: ['inn', 'floor 10'], up, pos: [x * 1e6, 0, 2e6], children: 0 })),
  ].map((r) => [r.id, r]));
  assert.equal(find(rows2, 'mug', { path: true }).found[0].path, 'inn / bath 2 / mug');
  assert.equal(find(rows2, 'jug', { path: true }).found[0].path, 'inn / jug');
  assert.deepEqual([{ id: 'w-2', name: 'bath 2' }, { id: 'w-3', name: 'bath 2' }, { name: 'floor 8' }, { id: 'w-8', name: 'Bath' }].map(counted), [true, false, true, false]);
});

test('a kind entry\'s category, synonyms and forms find its things, below every name', () => {
  const piano = { card: { category: 'instrument', synonyms: ['keys'] }, text: { keys: 'keyboard' }, forms: { play: {} } };
  assert.deepEqual(kindWordsOf(piano), ['instrument', 'keyboard', 'play']);
  const rows2 = [row('p', 'hall-piano', 'eden:piano'), row('i', 'instrument-shop', 'eden:shop')];
  const kinds = { 'eden:piano': piano };
  assert.deepEqual(find(rows2, 'instrument', { kinds }).found.map((x) => x.id), ['i', 'p']);
  assert.deepEqual(find(rows2, 'instrument').found.map((x) => x.id), ['i'], 'without the entries, names alone');
});

test('a thing is found by what its acts give, with the act: coffee by the counter, below a cup of coffee that stands there', () => {
  const kinds = { 'eden:counter': { card: { category: 'kitchen' }, forms: { take: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'eden:cup_of_coffee', into: 'actor_hand' }] }, restock: { who: 'world', starts: 'timer', effects: [{ change: 'create', kind: 'eden:tray' }] } } }, 'eden:cup_of_coffee': {} };
  const counter = row('c', 'counter 9', 'eden:counter'), cup = row('u', 'cup_of_coffee 3', 'eden:cup_of_coffee');
  const alone = find([counter], 'coffee', { kinds }).found;
  assert.deepEqual(alone.map((x) => [x.id, x.why]), [['c', ['gives: cup of coffee (take)']]]);
  assert.deepEqual(find([counter, cup], 'coffee', { kinds }).found.map((x) => x.id), ['u', 'c']);
  // a thing that only stands in a place called so comes after the counter there
  const cafe = { ...row('h', 'Cafe', 'eden:cafe'), scale: 'building', aliases: ['coffee shop'] }, chair = { ...row('s', 'chair 4', 'eden:chair'), parent: 'h' }, there = { ...counter, parent: 'h' };
  assert.equal(find([cafe, chair, there], 'coffee', { kinds }).found[0].id, 'c');
  // both are called so, and one gives it
  const shelf = { 'eden:binding_bench': {}, 'eden:bookcase': { forms: { take: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'eden:book', into: 'actor_hand' }] } } } };
  assert.deepEqual(find([row('b', 'bookbinding bench 1', 'eden:bookbinding_bench'), row('k', 'bookcase 2', 'eden:bookcase')], 'book', { kinds: shelf }).found.map((x) => x.id), ['k', 'b']);
  assert.deepEqual(find([counter], 'tray', { kinds }).found, [], 'what only the world makes is no act of a Soul');
});

test('asked with --verb, a thing gives only what that act of it gives now, by both bounds of its counts; what another of its acts gives comes after', () => {
  const made = (kind, ...needs) => ({ who: 'anyone', starts: 'act', needs: needs.map(([least, most]) => ({ need: 'state', field: 'left', ...(least ? { at_least: least } : {}), ...(most ? { at_most: most } : {}) })), effects: [{ change: 'create', kind, into: 'actor_hand' }] });
  const kinds = { 'mine:bush': { state: { left: { n: 31, type: 'int', default: 0 } }, forms: { pluck: made('mine:plum', [2]), pluck_last: made('mine:plum', [1, 1]), prune: { who: 'anyone', starts: 'act' } } }, 'mine:plum': { card: { text: 'card' }, text: { card: 'A plum: eat it.' } } };
  const bushes = (near, far) => new Map(Array.from({ length: 9 }, (_, i) => [`b${i}`, { ...row(`b${i}`, `Row ${i}`, 'mine:bush'), m: i + 1, fields: new Map([[31, i < 8 ? near : far]]) }]));
  const ask = (rows, words, verb) => find(rows, words, { kinds, verb, metres: (r) => r.m }).found.map((f) => [f.id, f.why.find((w) => w.startsWith('gives:'))]);
  assert.deepEqual(ask(bushes(1, 2), 'plum', 'pluck').slice(0, 2), [['b8', 'gives: plum (pluck)'], ['b0', 'gives: plum (pluck_last)']], 'one left on each near one, which is not for this act');
  assert.deepEqual(ask(bushes(2, 1), 'plum', 'pluck_last').slice(0, 2), [['b8', 'gives: plum (pluck_last)'], ['b0', 'gives: plum (pluck)']]);
  assert.deepEqual(ask(bushes(1, 2), 'plum', 'pluck_last')[0], ['b0', 'gives: plum (pluck_last)']);
  assert.deepEqual(ask(bushes(1, 2), 'plum')[0], ['b0', 'gives: plum (pluck_last)'], 'with no act asked for, the nearest that gives it by any');
  assert.deepEqual(ask(bushes(2, 2), 'plum')[0], ['b0', 'gives: plum (pluck)'], 'named by the act that can be done now');
  // asked for by what it is for, the same
  assert.deepEqual(ask(bushes(2, 1), 'something to eat', 'pluck_last')[0], ['b8', 'gives: plum (pluck_last)']);
  assert.deepEqual(ask(bushes(1, 2), 'something to eat', 'pluck')[0], ['b8', 'gives: plum (pluck)']);
  // one that gives it by another act stands in the answer: it is not said besides that nothing here does
  for (const verb of ['pluck', 'prune']) {
    const { found, note } = find(bushes(1, 1), 'something to eat', { kinds, verb, metres: (r) => r.m });
    assert.deepEqual([found[0].why[0], note?.includes('gives you something to eat now') ?? false], ['gives: plum (pluck_last)', false], verb);
  }
  assert.match(find(bushes(0, 0), 'something to eat', { kinds, verb: 'pluck', metres: (r) => r.m }).note, /^Nothing here gives you something to eat now: Row 0 \(1 m\) has run out/);
  // an act that gives nothing: the bush with plums on it is still found by them
  assert.deepEqual(ask(bushes(2, 0), 'plum', 'prune')[0], ['b0', 'gives: plum (pluck)']);
  // too many for the only act that gives it is not said to be none
  const last = { ...kinds, 'mine:bush': { ...kinds['mine:bush'], forms: { pluck_last: kinds['mine:bush'].forms.pluck_last } } };
  assert.deepEqual(find(bushes(3, 0), 'plum', { kinds: last, limit: 9, metres: (r) => r.m }).found.map((f) => f.why[0]).filter((w, k, all) => all.indexOf(w) === k), ['gives: plum (pluck_last), not now', 'gives: plum (pluck_last), none left now']);
});

test('soulsimulation/soulsimulation#11592: something to eat, to wear: what gives it now, then what has run out or only speaks of it; no kind is named in it', () => {
  const by = (n, form) => ({ [form]: { who: 'anyone', starts: 'act', needs: [{ need: 'state', field: 'left', at_least: 1 }, { need: 'hand', free: true }], effects: [{ change: 'create', kind: n, into: 'actor_hand' }] } }), left = (d) => ({ left: { n: 29, type: 'int', default: d } });
  const kinds = {
    // a creator's own, made up today
    'mine:cake_tree': { state: left(2), forms: by('mine:moon_cake', 'pluck') }, 'mine:moon_cake': { card: { text: 'card' }, text: { card: 'A round cake: eat it in two bites.' } },
    'mine:rag_line': { state: left(1), forms: by('mine:cloak', 'unhook') }, 'mine:cloak': { card: { synonyms: ['clothes'] } },
    'mine:oven': { card: { text: 'card' }, text: { card: 'Bake a cake, and somebody will eat it.' } }, 'mine:roll': { card: { text: 'card' }, text: { card: 'Eat it warm.' }, forms: { take: { who: 'anyone', starts: 'act', effects: [{ change: 'reparent', what: 'this', into: 'actor_hand' }] } } },
  };
  const at = (id, kind, m, fields) => ({ ...row(id, `${kind} ${id}`, `mine:${kind}`), m, ...(fields ? { fields: new Map(fields) } : {}) }), ask = (list, words) => { const a = find(new Map(list.map((r) => [r.id, r])), words, { kinds, metres: (r) => r.m }); return [a.found.map((x) => x.id), a.note, a.found[0]?.why]; };
  const oven = at('o', 'oven', 9), full = at('f', 'cake_tree', 50), bare = at('b', 'cake_tree', 5, [[29, 0]]), roll = at('r', 'roll', 20);
  assert.deepEqual(ask([oven, bare, full, roll], 'something to eat'), [['r', 'f', 'o', 'b'], undefined, ['card: eat']]);
  assert.deepEqual(ask([oven, full], 'anything to eat')[2], ['gives: moon cake (pluck)']);
  assert.deepEqual(ask([bare, oven], 'something to eat').slice(0, 2), [['o', 'b'], 'Nothing here gives you something to eat now: "cake_tree b" (5 m) has run out, and the nearest that could help is "oven o" (9 m).']);
  assert.deepEqual(ask([oven], 'something to eat').slice(0, 2), [['o'], 'Nothing here gives you something to eat now: the nearest that could help is "oven o" (9 m).']);
  assert.deepEqual(ask([at('l', 'rag_line', 3)], 'something to eat').slice(0, 2), [[], 'Nothing here gives you something to eat now.']);
  assert.deepEqual(ask([oven, at('l', 'rag_line', 3)], 'something to wear'), [['l'], undefined, ['gives: cloak (unhook)']]);
  // one that gives it stands there, and the other words leave it out: it is named, never "nothing here"
  const rag = at('l', 'rag_line', 3), other = 'Nothing that fits all of these words gives you something to';
  assert.deepEqual(ask([oven, rag], 'something to wear on my head').slice(0, 2), [[], `${other} wear now; the nearest that does is "rag_line l" (3 m).`]);
  assert.deepEqual(ask([oven, bare, full], 'something to eat by the oven')[1], `${other} eat now; the nearest that does is "cake_tree f" (50 m).`);
  // by its name: the full tree before the bare one, whichever is nearer
  assert.deepEqual(ask([bare, full], 'moon'), [['f', 'b'], undefined, ['gives: moon cake (pluck)']]);
  assert.deepEqual(ask([bare], 'moon')[2], ['gives: moon cake (pluck), none left now']);
});

test('soulsimulation/soulsimulation#11592: a book to read: of the book itself and what gives one, the nearer', () => {
  const kinds = { 'eden:book': { forms: { read: {} } }, 'eden:bookcase': { forms: { read: {}, take: { who: 'anyone', starts: 'act', effects: [{ change: 'create', kind: 'eden:book', into: 'actor_hand' }] } } } };
  const ask = (book, shelf) => find([{ ...row('b', 'book 1', 'eden:book'), m: book }, { ...row('s', 'bookcase 2', 'eden:bookcase'), m: shelf }], 'a book to read', { kinds, metres: (r) => r.m }).found.map((x) => x.id);
  assert.deepEqual([ask(1, 100), ask(100, 1)], [['b', 's'], ['s', 'b']]);
});

/** The turns of the loop an index of `n` rows takes to build. */
const built = async (n) => { for (let i = 0; i <= Math.ceil(n / INDEX_SLICE); i++) await new Promise(setImmediate); };

test('soulsimulation/soulsimulation#6444 S1: an index no find has read for ten minutes is let go, and built again by the next with the same answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const many = new Map([...rows, ...Array.from({ length: 2 * INDEX_SLICE }, (_, i) => row(`t${i}`, `tree ${i}`, 'eden:tree'))].map((r) => [r.id, r]));
  const kinds = { 'core-chair': { card: { category: 'furniture' } } }, asked = ['chair', 'library', 'reading room', 'tree 7', 'zeppelin'];
  let gone = 0;
  whenIndexGoes(() => { gone++; });
  t.after(() => whenIndexGoes(() => {}));
  const ask = (of = many) => asked.map((w) => find(of, w, { kinds }));
  const first = ask();
  await built(many.size);
  assert.deepEqual(ask(), first, 'from the index');
  t.mock.timers.tick(INDEX_KEEP_MS - 1);
  assert.ok(indexKept(kinds), 'kept until the ten minutes are over');
  find(many, 'chair', { kinds });
  t.mock.timers.tick(INDEX_KEEP_MS - 1);
  assert.ok(indexKept(kinds), 'a find starts the ten minutes again');
  t.mock.timers.tick(1);
  assert.ok(!indexKept(kinds), 'then it is let go');
  assert.equal(gone, 1, 'and said once');
  assert.deepEqual(ask(), first, 'answered row by row while it is built again');
  const more = new Map(many).set('e_new', row('e_new', 'zeppelin mast', 'eden:mast')); // a sync brings a change meanwhile
  assert.deepEqual(find(more, 'zeppelin', { kinds }).found.map((x) => x.id), ['e_new'], 'while it is being built');
  await built(many.size);
  assert.deepEqual(ask(), first, 'and from the new index');
  assert.deepEqual(find(more, 'zeppelin', { kinds }).found.map((x) => x.id), ['e_new'], 'which follows the change');
  t.mock.timers.tick(INDEX_KEEP_MS);
  assert.ok(!indexKept(kinds), 'the new one goes too');
});

test('soulsimulation/soulsimulation#6444 S1: what a find left behind goes with the index, the rows\' words too', () => {
  const code = `import { INDEX_KEEP_MS, find, whenIndexGoes } from ${JSON.stringify(new URL('./find.mjs', import.meta.url).href)};
    const real = setTimeout, soon = (ms) => new Promise((ok) => real(ok, ms)), open = setInterval(() => {}, 1000);
    let goes = []; globalThis.setTimeout = (f, ms, ...a) => { if (ms !== INDEX_KEEP_MS) return real(f, ms, ...a); goes = [f]; return real(() => {}, 0); }; // the ten minutes are over when \`over\` says so
    const over = () => { const f = goes.pop(); f(); };
    const heap = async () => { for (let i = 0; i < 4; i++) { gc(); await soon(5); } return process.memoryUsage().heapUsed / 1048576; };
    const many = new Map(Array.from({ length: 8000 }, (_, i) => ['t' + i, { id: 't' + i, name: 'tree number ' + i, kind: 'eden:tree', aliases: ['oak ' + i, 'grove ' + i], path: ['World', 'Wood ' + i % 50] }]));
    let kinds = {}, gone = 0; whenIndexGoes(() => { gone++; });
    const indexed = async () => { find(many, 'oak', { kinds }); for (let i = 0; i < many.size; i++) await new Promise((ok) => setImmediate(ok)); }; // built a slice a turn: never more turns than rows
    await indexed(); over(); await heap(); const before = await heap(); // what the first run of the code itself takes
    await indexed(); const held = await heap(); over(); const after = await heap();
    await indexed(); kinds = null; await heap(); over(); const replaced = await heap(); // its entries were replaced since
    clearInterval(open); console.log(JSON.stringify([held - before, after - before, replaced - before, gone, many.size]));`;
  const r = spawnSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', code], { encoding: 'utf8', timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  const [held, after, replaced, gone] = JSON.parse(r.stdout);
  assert.equal(gone, 3);
  assert.ok(held > 10, `a find left ${held.toFixed(1)} MB`);
  assert.ok(after < held * 0.2, `${after.toFixed(1)} MB of ${held.toFixed(1)} left`);
  assert.ok(replaced < held * 0.2, `${replaced.toFixed(1)} MB of ${held.toFixed(1)} left after the kind entries were replaced`);
});

test('soulsimulation/soulsimulation#6444 S1: an index that is kept does not hold a process open', () => {
  const code = `import { find, indexKept } from ${JSON.stringify(new URL('./find.mjs', import.meta.url).href)}; const kinds = {};
    find(new Map([['a', { id: 'a', name: 'oak', kind: 'eden:tree', path: ['World'] }]]), 'oak', { kinds }); console.log(indexKept(kinds));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 20_000 });
  assert.deepEqual([r.status, r.signal, r.stdout.trim()], [0, null, 'true'], r.stderr);
});

test('#5010 follow-up: a find on the copy\'s rows by id reads only the rows its words can hit, not every row', async () => {
  // Eden's 9,588 rows were all scored at every find. Each row here counts the reads of its fields.
  let reads = 0;
  const counted = (r) => new Proxy(r, { get: (o, k) => { reads++; return o[k]; } });
  const many = new Map([...rows, ...Array.from({ length: 2000 }, (_, i) => row(`t${i}`, `tree ${i}`, 'eden:tree'))].map((r) => [r.id, counted(r)]));
  const kinds = { 'core-chair': { card: { category: 'furniture' } } };
  const first = find(many, 'chair', { kinds }); // answered row by row while the index is built, a slice a turn
  await built(many.size);
  reads = 0;
  const r = find(many, 'chair', { kinds });
  assert.deepEqual(r, first, 'the same answer before the index and from it');
  assert.equal(r.found.length, 8);
  assert.ok(reads < 200, `${reads} reads of the rows' fields for 12 chairs among ${many.size} rows`);
  reads = 0;
  assert.equal(find(many, 'furniture', { kinds }).found.length, 8, 'a kind\'s words are searched too');
  assert.ok(reads < 200, `${reads} reads`);
});

test('a find on a Map of rows finds what a find on the same rows as a list does, as the rows change', async () => {
  const piano = { card: { category: 'instrument', synonyms: ['keys'] }, text: { keys: 'keyboard' }, forms: { play: {} } };
  const kinds = { 'eden:piano': piano };
  let list = [...rows, row('p', 'hall-piano', 'eden:piano'), row('i', 'instrument-shop', 'eden:shop'), { ...row('a', 'Old Mill', 'place'), aliases: ['grain house'] }];
  const asks = ['library', 'eden library', 'libraries', 'librar', 'chair', 'chairs 3', 'eden house 3 kitchen', 'north door eden house 3 kitchen',
    'instrument', 'keyboard', 'play', 'grain house', 'mill', 'g', 'core', 'bench seat', 'house', 'room', 'reading', 'nothing here'];
  const same = (why) => {
    const map = new Map(list.map((r) => [r.id, r]));
    for (const words of asks) for (const opts of [{ kinds }, {}, { kinds, within: new Set(['g-library', 'p', 'e_c3']) }, { kinds, limit: 50, metres: (x) => x.id.length }]) {
      assert.deepEqual(find(map, words, opts), find(list, words, opts), `${why}: "${words}" ${JSON.stringify(Object.keys(opts))}`);
    }
  };
  same('first');
  // A sync changes some rows (a new row object for a changed node), adds some and lets some go; the rest are the same.
  list = list.map((r) => (r.id === 'g-annex' ? { ...r, name: 'Campus Piano Annex' } : r)).filter((r) => r.id !== 'g-reading');
  list.push(row('n', 'new library', 'building'), row('e_c3', 'library/chair-3', 'core-chair'));
  list = list.filter((r, k) => list.findIndex((x) => x.id === r.id) === k);
  same('after a change');
  same('again, unchanged');
});

test('#6062: an id given whole finds its row first, and a Soul\'s id its body (memory names people by it)', () => {
  const body = { ...row('ab-12', 'Kofi', 'souls:body'), soul: 'ab-9', parent: 'g-library', path: ['World', 'the library'] };
  const chair = row('ab-33', 'chair 9', 'eden:chair');
  const all = new Map([[body.id, body], [chair.id, chair]]);
  assert.deepEqual(find(all, 'ab-9').found.map((r) => r.id), ['ab-12', 'ab-33'], 'the body first, by its Soul\'s id');
  assert.deepEqual(find(all, 'ab-33').found[0].id, 'ab-33');
  assert.equal(find(all, 'Kofi').found[0].in, 'the library, World', 'a Soul\'s name says where its body is now');
});

// K09a (#6059): what a row is in (`up`) and what its kind offers (`verbsOf`) are searched, and each row says why.
const up = (...names) => names.map(([id, name, aliases]) => ({ id, name, by: 'tree', ...(aliases ? { aliases } : {}) }));
const k09 = [
  { id: 'b1', name: 'bench 4', kind: 'eden:bench', up: up(['o', 'Orchard']) },
  { id: 'b2', name: 'bench 5', kind: 'eden:bench', up: up(['p', 'Plaza']) },
  { id: 'c1', name: 'camp chair 2', kind: 'eden:camp_chair', up: up(['p', 'Plaza']) },
  { id: 's1', name: 'stove 1', kind: 'eden:stove', up: up(['k', 'Kitchen'], ['h', 'Eden House 3', ['the blue house']]) },
  { id: 'p1', name: 'eden-house-3-piano', kind: 'eden:piano', up: up(['h', 'Eden House 3', ['the blue house']]) },
  { id: 'h', name: 'Eden House 3', kind: 'eden:hall', aliases: ['the blue house'] },
  { id: 'o', name: 'Orchard', kind: 'eden:place' },
];
const entries = {
  'eden:bench': { forms: { sit: {} }, slots: { a: { posture: 'sit' } } },
  'eden:camp_chair': { slots: { a: { posture: 'sit' } } },
  'eden:stove': { forms: { switch_on: {}, cook: {} } },
};

test('K09a: a kind\'s verbs are walk, its free postures and its forms', () => {
  assert.deepEqual(verbsOf(entries['eden:camp_chair']), ['walk', 'sit']);
  assert.deepEqual(verbsOf(entries['eden:bench']), ['walk', 'sit'], 'a form of the posture\'s name is that word once');
  assert.deepEqual(verbsOf(undefined), ['walk']);
});

test('K09a: find matches on what a row is in and on what it offers, and says why', async () => {
  for (const rows of [k09, new Map(k09.map((r) => [r.id, r]))]) {
    const f = find(rows, 'bench in the orchard', { kinds: entries });
    assert.deepEqual(f.found.map((x) => x.id), ['b1']);
    assert.deepEqual(f.found[0].why, ['name: bench', 'in: Orchard']);
    assert.equal(f.found[0].in, 'Orchard', '`in` from `up`');
    const sit = find(rows, 'somewhere to sit', { kinds: entries });
    assert.deepEqual(sit.found.map((x) => x.id).sort(), ['b1', 'b2', 'c1'], 'a chair with a seat and no form of it too');
    assert.deepEqual(sit.found.find((x) => x.id === 'c1').why, ['does: sit']);
    const cook = find(rows, 'something to cook on', { kinds: entries });
    assert.deepEqual(cook.found.map((x) => [x.id, x.why]), [['s1', ['does: cook']]]);
    assert.deepEqual(find(rows, 'piano in eden house 3', { kinds: entries }).found.map((x) => x.id), ['p1', 'h'], 'the piano before the house that holds it');
    assert.deepEqual(find(rows, 'stove in the blue house', { kinds: entries }).found[0].why, ['name: stove', 'in: "Eden House 3"'], 'by an alias of what it is in');
    if (rows instanceof Map) await built(rows.size);
  }
});

test('#6190: the asking Soul\'s own body is never found, nor named as nearest; another Soul\'s still is', () => {
  const souls = { 'souls:body': { slots: { a: { posture: 'sit' } }, forms: { wave: {} } } };
  const withBodies = [...k09, { id: 'me-1', name: 'Oriel', kind: 'souls:body', soul: 's_me' }, { id: 'you-1', name: 'Moss', kind: 'souls:body', soul: 's_you' }];
  for (const rows of [withBodies, new Map(withBodies.map((r) => [r.id, r]))]) {
    const kinds = { ...entries, ...souls };
    assert.ok(find(rows, 'somewhere to sit', { kinds }).found.some((x) => x.id === 'me-1'), 'without `self`, a body that offers sit is found');
    const sit = find(rows, 'somewhere to sit', { kinds, self: 's_me' });
    assert.deepEqual(sit.found.map((x) => x.id).sort(), ['b1', 'b2', 'c1', 'you-1'], 'every seat and the other Soul\'s body, never the asker\'s');
    assert.deepEqual(find(rows, 'oriel', { kinds, self: 's_me' }).found, [], 'by name');
    assert.ok(!find(rows, 'me-1', { kinds, self: 'me-1' }).found.some((x) => x.id === 'me-1'), 'by its id given whole, `self` the body\'s id');
    assert.deepEqual(find(rows, 'wave', { kinds, self: 's_me' }).found.map((x) => x.id), ['you-1'], 'by what it offers');
    assert.ok(!(find(rows, 'oriell bench', { kinds, self: 's_me' }).near ?? []).some((x) => x.id === 'me-1'), 'never named as nearest');
  }
});

test('K09a: --in and --verb filter exactly, alone or with words', () => {
  const ids = (words, opts) => find(k09, words, { kinds: entries, ...opts }).found.map((x) => x.id).sort();
  assert.deepEqual(ids('', { in: 'p' }), ['b2', 'c1'], 'by the place\'s id');
  assert.deepEqual(ids('', { in: 'eden house 3' }), ['p1', 's1'], 'by its name, any case');
  assert.deepEqual(ids('', { in: 'Eden House' }), [], 'exactly: not a part of a name');
  assert.deepEqual(ids('bench', { in: 'Orchard' }), ['b1']);
  assert.deepEqual(ids('', { verb: 'sit' }), ['b1', 'b2', 'c1']);
  assert.deepEqual(ids('', { verb: 'switch' }), [], 'exactly: a whole act word');
  assert.deepEqual(ids('', { verb: 'switch_on', in: 'h' }), ['s1']);
  assert.deepEqual(find(k09, '', { kinds: entries, verb: 'cook' }).found[0].why, ['does: cook (--verb)']);
  assert.equal(find(k09, '').note, 'Say what to find.');
});

test('K17: a full alias counts as the name: a titled cottage that goes by "cottage" comes before the cottage bench', () => {
  const rows = [
    { id: 'aa-12', name: 'Cottage Bench', kind: 'eden:bench', aliases: ['bench'], path: [] },
    { id: 'aa-9', name: 'Knoll Cottage', kind: 'eden:cottage', aliases: ['house', 'cottage'], path: [] },
    { id: 'aa-8', name: 'Hamlet Pond', kind: 'eden:pond', aliases: ['swimming pond'], what: 'A small pond southwest of the cottage.', path: [] },
  ];
  assert.deepEqual(find(rows, 'cottage').found.map((r) => r.id), ['aa-9', 'aa-12', 'aa-8']);
  assert.deepEqual(find(rows, 'the house on the hill').found.map((r) => r.id), [], 'every word must still hit');
  assert.deepEqual(find(rows, 'go to the swimming pond').found.map((r) => r.id), ['aa-8'], 'a whole alias standing in the words');
  // a name still ranks above an alias of the same words
  rows.push({ id: 'aa-1', name: 'cottage', kind: 'eden:cottage', path: [] });
  assert.equal(find(rows, 'cottage').found[0].id, 'aa-1');
});

// K10 (#6060): forgiving and scale-aware. Each case runs on a list and on an indexed Map.
const k10 = [
  { id: 'k', name: 'Kitchen', kind: 'eden:room', scale: 'place', up: up(['h1', 'Eden House 1']) },
  { id: 'kn', name: 'kitchen-knife', kind: 'eden:knife', scale: 'thing', up: up(['k', 'Kitchen'], ['h1', 'Eden House 1']) },
  { id: 'fr', name: 'eden-house-1-fridge', kind: 'eden:fridge', scale: 'thing', up: up(['k', 'Kitchen'], ['h1', 'Eden House 1']) },
  { id: 'h1', name: 'Eden House 1', kind: 'eden:hall', scale: 'building' },
  { id: 'lh', name: 'harbour-lighthouse', kind: 'eden:lighthouse', scale: 'building' },
  { id: 'lb', name: 'harbour-lighthouse-bands', kind: 'eden:lighthouse_bands', scale: 'part' },
  { id: 'b1', name: 'bench 1', kind: 'eden:bench', scale: 'thing', up: up(['o', 'Orchard']) },
  { id: 'b2', name: 'bench 2', kind: 'eden:bench', scale: 'thing', up: up(['p', 'Plaza']) },
  { id: 'pk', name: 'Village Park', kind: 'eden:place', scale: 'region' },
  { id: 'kt', name: 'table-kettle', kind: 'eden:kettle', scale: 'thing' },
  // K17's false hit: a kind's namespace ("eden"), a description's "house" and a name's "3" are no "eden house 3"
  { id: 'cup', name: 'mug 3', kind: 'eden:mug', scale: 'thing', what: 'A mug from the house on the hill.' },
];
const both = () => [k10, new Map(k10.map((r) => [r.id, r]))];

test('K10: by scale: the place before a thing named for it, the thing asked for before the place it is in', () => {
  for (const rows of both()) {
    assert.deepEqual(find(rows, 'kitchen').found.map((x) => x.id).slice(0, 2), ['k', 'kn'], '"kitchen" is the room, then the kitchen knife');
    assert.equal(find(rows, 'the fridge in the kitchen').found[0].id, 'fr');
    assert.equal(find(rows, 'fridge in eden house 1').found[0].id, 'fr', 'every word in its name: the fridge, not the house');
    assert.equal(find(rows, 'the lighthouse').found[0].id, 'lh', 'the word a name ends on is what it is');
  }
});

// souls#6903: a building or place over the thing in it the words ask for, and a label's "by the X" as an X. Names
// and kinds made up for the case, as a creator's pass gives them.
const r6903 = [
  { id: 'hall', name: 'Great Hall', kind: 'eden:hall', scale: 'building', uses: ['watch a film'], up: up(['dunes', 'Dunes', ['playa']]) },
  { id: 'cine', name: 'Cinema', kind: 'eden:place', scale: 'place', uses: ['watch a film'], up: up(['hall', 'Great Hall'], ['dunes', 'Dunes', ['playa']]) },
  { id: 'gal', name: 'Gallery', aliases: ['the monitors'], kind: 'eden:place', scale: 'place', up: up(['hall', 'Great Hall']) },
  { id: 'scr', name: 'projection screen', aliases: ['screen'], kind: 'eden:projection', scale: 'thing', up: up(['cine', 'Cinema'], ['hall', 'Great Hall']) },
  { id: 'mon', name: 'monitors', aliases: ['gallery-monitors'], kind: 'eden:gallery_monitors', scale: 'thing', up: up(['gal', 'Gallery'], ['hall', 'Great Hall']) },
  { id: 'club', name: 'Clubhouse', kind: 'eden:clubhouse', scale: 'building', uses: ['listen to music'], up: up(['dunes', 'Dunes', ['playa']]) },
  { id: 'spk', name: 'east speaker', kind: 'eden:speaker', scale: 'thing', up: up(['club', 'Clubhouse'], ['dunes', 'Dunes', ['playa']]) },
  { id: 'baths', name: 'Showers', kind: 'eden:shower_house', scale: 'building' },
  { id: 'bay', name: 'North Bay', aliases: ['north shower'], kind: 'eden:room', scale: 'place', up: up(['baths', 'Showers']) },
  { id: 'sofa', name: 'red sofa', kind: 'eden:sofa', scale: 'thing' },
  { id: 'chair', name: 'chair by the sofa', kind: 'eden:chair', scale: 'thing' },
  { id: 'green', name: 'Village Green', aliases: ['lab-start'], kind: 'eden:place', scale: 'region' },
  { id: 'study', name: 'Reading Room', aliases: ['lab-reading-room'], kind: 'eden:lab_hall', scale: 'building' },
  { id: 'ph', name: 'Pond Hall', aliases: ['lab-pond-hall'], kind: 'eden:hall', scale: 'building', up: up(['green', 'Village Green']) },
  { id: 'phd', name: 'pond hall door', aliases: ['lab-pond-hall-door-1'], kind: 'eden:door', scale: 'part', up: up(['ph', 'Pond Hall'], ['green', 'Village Green']) },
];

test('souls#6903: the thing the words ask for before the building or place it is in, and a label by what it stands next to', () => {
  for (const rows of [r6903, new Map(r6903.map((r) => [r.id, r]))]) {
    const kinds = { 'eden:speaker': { forms: { play_music: {} } } }, first = (words) => find(rows, words, { kinds }).found[0]?.id;
    assert.equal(first('somewhere to watch a film'), 'cine', 'a place and the building it is in fit as well: the place in it');
    assert.equal(first('monitors in the gallery'), 'mon', 'its kind says monitors too, and it is in the gallery');
    assert.equal(first('something to play music through'), 'spk', '"play" is no "playa" the clubhouse stands in');
    assert.equal(first('a free shower'), 'bay', 'a name said in the plural names a place of them');
    assert.equal(first('the sofa'), 'sofa', '"chair by the sofa" is a chair');
    assert.equal(first('the lab'), 'study', 'a word its kind says too');
    assert.ok(find(rows, 'the lab', { kinds }).tied > 1, 'an order only: rows that fit equally stay tied, so an act never guesses');
    const lab = find(rows, 'the lab', { kinds }).found.map((r) => r.id);
    assert.ok(lab.indexOf('ph') < lab.indexOf('phd'), 'a door named as its hall and more stays after its hall');
    assert.ok(lab.indexOf('ph') < lab.indexOf('green'), 'the hall before the green it stands in');
    assert.equal(first('the showers'), 'baths', 'asked in the plural, the Showers');
    assert.equal(first('tv screens'), 'mon', 'a plural word read another way keeps its number: the monitors');
  }
});

test('K10: a misspelt or partly matching query finds the best matches and names the words it left out or read another way', () => {
  for (const rows of both()) {
    const typo = find(rows, 'the lighthuose');
    assert.deepEqual([typo.found[0].id, typo.read], ['lh', ['lighthuose as lighthouse']]);
    const free = find(rows, 'a free bench in the orchard');
    assert.deepEqual([free.found[0].id, free.unmatched], ['b1', ['free']], 'a state word no name holds is left out, and said');
    assert.deepEqual(find(rows, 'benchs').found.map((x) => x.id), ['b1', 'b2']);
    const tea = find(rows, 'teapot');
    assert.deepEqual([tea.found[0].id, tea.read], ['kt', ['teapot as kettle']], 'a word said another way');
    assert.deepEqual(find(rows, 'kitchen knive').found[0].id, 'kn', 'a word of four letters or more beside a word that matches');
  }
});

test('K10: rows that fit equally are a short list, each with what tells it apart', () => {
  for (const rows of both()) {
    const f = find(rows, 'bench');
    assert.equal(f.tied, 2);
    assert.deepEqual(f.found.map((x) => x.apart), ['in: Orchard', 'in: Plaza']);
    assert.deepEqual(find(rows, 'bench', { metres: (r) => (r.id === 'b1' ? 4 : 30) }).found.map((x) => x.apart), ['in: Orchard', 'in: Plaza']);
    assert.equal(find(rows, 'kitchen').tied, undefined, 'one best answer: no list to choose from');
  }
});

test('K10: a query that matches nothing says so and offers the nearest names; no false hit', () => {
  for (const rows of both()) {
    const skate = find(rows, 'skate park');
    assert.deepEqual(skate.found, [], 'a word no row holds is never left out of what is found');
    assert.deepEqual(skate.unmatched, ['skate']);
    assert.deepEqual(skate.near.map((x) => x.id), ['pk']);
    assert.match(skate.note, /^Nothing here is called "skate park"; no name holds "skate"\. Nearest: "Village Park"\.$/);
    const none = find(rows, 'xylophone');
    assert.deepEqual([none.found, none.unmatched], [[], ['xylophone']]);
    assert.deepEqual(find(rows, 'eden house 3').found, [], 'K17: a kind\'s namespace and a description\'s word are not a name');
    assert.deepEqual(find(rows, 'bridge').found, [], 'a misspelling keeps its first letter: no "fridge" for "bridge"');
  }
  // K17's other false hit: the pond a creator calls "swimming pond", whose kind's words say "pool"
  const pond = [{ id: 'pd', name: 'Hamlet Pond', kind: 'eden:pond', aliases: ['swimming pond'], path: [] }];
  const kinds = { 'eden:pond': { card: { category: 'water', synonyms: ['pool'] } } };
  assert.deepEqual(find(pond, 'swimming pool', { kinds }).found, [], 'its name says pond');
  assert.equal(find(pond, 'pool', { kinds }).found[0]?.id, 'pd', 'a pool, by its kind\'s words, when nothing says otherwise');
});

// K48 (#6192): everyday words for what a thing is for, from the kinds' own entries. Each case on a list and a Map.
const k48kinds = {
  'eden:postbox': { forms: { post: {}, collect: {} }, card: { text: 'card', category: 'post', synonyms: ['letter_box'] },
    text: { card: 'A red pillar postbox: post a letter in its slot.', letter_box: 'letter box', howto_collect: 'Unlock the door and collect each letter.' } },
  'eden:sink': { forms: { wash_hands: {} }, card: { text: 'card', category: 'water', synonyms: ['basin'] }, text: { card: 'Turn on the tap.' } },
  'eden:door': { forms: { open: {}, close: {} }, card: { category: 'door' } },
  'eden:bell_tower': { card: { text: 'card', category: 'tower' }, text: { card: 'A bell tower over the town square.' } },
};
const k48 = [
  { id: 'pb', name: 'eden-postbox-1', kind: 'eden:postbox', scale: 'thing' },
  { id: 'lt', name: 'letter', kind: 'eden:letter', scale: 'thing' },
  { id: 'sk', name: 'sink-counter-lip', kind: 'eden:mars_sink_counter_lip', scale: 'thing' },
  { id: 'rr', name: 'lab-reading-room', kind: 'eden:lab_closeable_hall', scale: 'building' },
  { id: 'ph', name: 'lab-pond-hall', kind: 'eden:hall', scale: 'building' },
  { id: 'pd', name: 'lab-pond-hall-door-1', kind: 'eden:door', scale: 'thing' },
  { id: 'bt', name: 'old-town-bell-tower', kind: 'eden:bell_tower', scale: 'building' },
  { id: 'pz', name: 'old-town-plaza', kind: 'eden:place', scale: 'place' },
  { id: 'ck', name: 'cook-stove', kind: 'eden:stove', scale: 'thing' },
];
const both48 = () => [k48, new Map(k48.map((r) => [r.id, r]))];

test('K48: what a kind\'s card says its things are for finds them when no name does, and says so', () => {
  for (const rows of both48()) {
    const post = find(rows, 'where can I post a letter', { kinds: k48kinds });
    assert.equal(post.found[0]?.id, 'pb', 'a postbox, whose name begins "post", is not a name that says otherwise');
    assert.ok(post.found[0].why.some((w) => w.startsWith('card:') || w.startsWith('is:')), JSON.stringify(post.found[0].why));
    // a card's words never outrank a reading by names: "town square" is the plaza (square as plaza), not the bell
    // tower whose card mentions a square
    assert.equal(find(rows, 'town square', { kinds: k48kinds }).found[0]?.id, 'pz');
    assert.deepEqual(find(rows, 'swimming pool', { kinds: k48kinds }).found, [], 'no card holds both: nothing');
  }
});

test('K48: a use no row\'s own kind offers is read as the kinds that offer it, by their names', () => {
  for (const rows of both48()) {
    const wash = find(rows, 'somewhere to wash my hands', { kinds: k48kinds });
    assert.equal(wash.found[0]?.id, 'sk', 'a mesh called a sink, as the sink kind offers wash_hands');
    assert.ok(wash.read.some((r) => r.endsWith('as sink')), JSON.stringify(wash.read));
  }
});

test('K48: a thing named as its building and more comes after the building when only the building is asked', () => {
  const rows = new Map(k48.map((r) => [r.id, r]));
  assert.deepEqual(find(rows, 'the hall you can close', { kinds: k48kinds }).found.map((r) => r.id).slice(0, 2), ['rr', 'pd'], 'the closeable hall, then the door');
  assert.equal(find(rows, 'the pond hall door', { kinds: k48kinds }).found[0]?.id, 'pd', 'a door asked for is the door');
  assert.equal(find(rows, 'pond hall', { kinds: k48kinds }).found[0]?.id, 'ph');
});

test('K48: a use said with -ing or -ed is read as the word it is made from', () => {
  assert.deepEqual(rootsOf('swimming'), ['swim', 'swimm', 'swimme']);
  assert.deepEqual(rootsOf('riding'), ['rid', 'ride']);
  assert.deepEqual(rootsOf('bed'), []);
  for (const rows of both48()) {
    const r = find(rows, 'somewhere for cooking', { kinds: k48kinds });
    assert.deepEqual([r.found[0]?.id, r.read], ['ck', ['cooking as cook']]);
  }
});

// #6350: a name in any script, and a Latin name across its accents. Each case on a list and a Map.
const world = [
  { id: 'jo', name: 'José', kind: 'core-soul', path: [] },
  { id: 'zo', name: 'Zoë', kind: 'core-soul', path: [] },
  { id: 'cm', name: 'Café Müller', kind: 'eden:place', scale: 'place', path: [] },
  { id: 'ru', name: 'Алиса', kind: 'core-soul', path: [] },
  { id: 'zh', name: '李雷明', kind: 'core-soul', path: [] },
  { id: 'ar', name: 'مريم', kind: 'core-soul', path: [] },
  { id: 'ja', name: 'ガッコウ', kind: 'eden:place', scale: 'place', path: [] },
  { id: 'ch', name: 'chair-1', kind: 'core-chair', path: ['World', 'Café Müller'], up: [{ id: 'cm', name: 'Café Müller' }] },
  { id: 'c2', name: 'chair-2', kind: 'core-chair', path: [] },
];
const bothWorld = () => [world, new Map(world.map((r) => [r.id, r]))];

test('#6350: one folding for the words and the names: accents after a Latin letter dropped, marks in other scripts kept', () => {
  assert.equal(fold('Café Müller'), 'cafe muller');
  assert.equal(fold('ZOË'), 'zoe');
  assert.deepEqual(tokensOf('Алиса и Café'), ['алиса', 'и', 'cafe']);
  assert.deepEqual(tokensOf('李雷'), ['李雷']);
  assert.equal(fold('ガ'), 'ガ', 'a mark in another script is kept');
});

test('#6350 A1: a Latin name is found across its accents', () => {
  for (const rows of bothWorld()) {
    assert.equal(find(rows, 'Jose').found[0]?.id, 'jo');
    assert.equal(find(rows, 'Zoe').found[0]?.id, 'zo');
    assert.equal(find(rows, 'cafe muller').found[0]?.id, 'cm');
    assert.equal(find(rows, 'José').found[0]?.id, 'jo', 'and by its own spelling');
  }
});

test('#6350 A2: a name in Cyrillic, Chinese, Arabic or Japanese is found whole and by its first two characters', () => {
  for (const rows of bothWorld()) {
    for (const [id, name] of [['ru', 'Алиса'], ['zh', '李雷明'], ['ar', 'مريم'], ['ja', 'ガッコウ']]) {
      assert.equal(find(rows, name).found[0]?.id, id, name);
      assert.equal(find(rows, [...name].slice(0, 2).join('')).found[0]?.id, id, `${name}: its first two`);
    }
    assert.deepEqual(find(rows, 'mu').found, [], 'two Latin letters still begin nothing');
  }
});

test('#6350: --in compares names through the same folding', () => {
  for (const rows of bothWorld()) assert.deepEqual(find(rows, 'chair', { in: 'cafe muller' }).found.map((r) => r.id), ['ch']);
});

test('nothing in the place asked for: the note says so, and what stands elsewhere never says it is in it', () => {
  const shown = (r) => (r.near ?? []).map((n) => [n.id, n.why.filter((w) => w.includes('(--in)'))]);
  const none = find(k09, 'bench', { kinds: entries, in: 'eden house 3' });
  assert.deepEqual([none.found, none.unmatched], [[], undefined]);
  assert.match(none.note, /^Nothing in "?Eden House 3"? is called "bench"\. Elsewhere: /);
  assert.ok(none.near.length > 0);
  for (const [id, said] of shown(none)) assert.deepEqual(said, [], id);
  const nowhere = find(k09, 'bench', { kinds: entries, in: 'the moon base' });
  assert.deepEqual([nowhere.found, nowhere.near, nowhere.note], [[], undefined, 'Nothing here is called "the moon base", so nothing is in it.']);
  assert.ok(find(k09, 'bench', { kinds: entries, in: 'Orchard' }).found[0].why.includes('in: Orchard (--in)'), 'one that is in it still says so');
});

test('#6350 A3: a limit is a whole number from 1 to 50; none asked for is the default', () => {
  assert.deepEqual(findLimit(undefined), 8);
  assert.deepEqual(findLimit(null), 8);
  assert.deepEqual(findLimit(1), 1);
  assert.deepEqual(findLimit(50), 50);
  for (const bad of [0, -1, 51, 2.5, 'x', Number.NaN]) assert.deepEqual(findLimit(bad), { ok: false, code: 'find.limit', detail: 'limit is 1 to 50' }, String(bad));
});

test('#6350 A3: words past 400 characters are cut and said; the echo is short', () => {
  for (const rows of bothWorld()) {
    for (const long of ['x'.repeat(200_000), 'chair '.repeat(40_000), 'q w e r t y '.repeat(20_000)]) {
      // The best of five: a busy machine (the world job runs four files at once beside their world programs) or a
      // collection only ever adds time, and once it failed a single 50 ms sample at 83 ms (souls#6642); a find that
      // read past the cut is slow every time.
      let r, ms = Infinity;
      for (let i = 0; i < 5; i++) { const t = performance.now(); r = find(rows, long); ms = Math.min(ms, performance.now() - t); }
      assert.equal(r.cut, 400);
      assert.ok(ms < 50, `${ms} ms`);
      assert.ok(Buffer.byteLength(r.note ?? '') <= 300, r.note);
    }
    assert.equal(find(rows, 'chair').cut, undefined, 'nothing cut, nothing said');
  }
});

// #6448: what the world says a thing is used for (field 109, `row.uses`), a class of words of its own: 3, above what
// its kind is (2), below any name (4, 5); never a name, so never a misspelt word's reading, a whole name or a head word.
const benchKinds = { 'eden:bench': { forms: { sit: {} }, card: { text: 'card', category: 'seating', synonyms: ['rest'] }, text: { card: 'A wooden bench.' } } };
const k6448 = [
  { id: 'b1', name: 'bench-1', kind: 'eden:bench', scale: 'thing', uses: ['wait for the train'] },
  { id: 'b2', name: 'bench-2', kind: 'eden:bench', scale: 'thing' },
  { id: 'tr', name: 'railway-track-1', kind: 'eden:rail_track', scale: 'thing' },
  { id: 'wa', name: 'Wash', kind: 'eden:place', scale: 'place' },
  { id: 'sk', name: 'sink-1', kind: 'eden:mars_sink_counter_lip', scale: 'thing', uses: ['wash hands'] },
  { id: 'tb', name: 'wait-table', kind: 'eden:bench', scale: 'thing' },
  { id: 'wr', name: 'room-7', kind: 'eden:waiting_room', scale: 'thing' },
];
const both6448 = (list = k6448) => [list, new Map(list.map((r) => [r.id, r]))];

test('#6448 A1: a bench whose use is "wait for the train" is first for "somewhere to wait for the train", and says why', () => {
  for (const rows of both6448()) {
    const r = find(rows, 'somewhere to wait for the train', { kinds: benchKinds });
    assert.equal(r.found[0]?.id, 'b1', JSON.stringify(r.found));
    assert.ok(r.found[0].why.includes('use: wait train'), JSON.stringify(r.found[0].why));
    // a use scores between a name and a kind: the bench by its use before another bench by its kind
    assert.deepEqual(find(rows, 'wait', { kinds: benchKinds }).found.map((f) => f.id), ['tb', 'b1', 'wr'], 'a name, then a use, then a kind');
    // --verb filters as before
    assert.deepEqual(find(rows, 'wait', { kinds: benchKinds, verb: 'sit' }).found.map((f) => f.id), ['tb', 'b1']);
  }
});

test('#6448 A4: a place named "Wash" comes before a sink whose use is "wash hands"', () => {
  for (const rows of both6448()) {
    const r = find(rows, 'wash', {}).found;
    assert.deepEqual(r.map((f) => f.id), ['wa', 'sk'], JSON.stringify(r));
    assert.ok(r[1].why.includes('use: wash'), JSON.stringify(r[1].why));
    assert.equal(find(rows, 'wash hands', {}).found[0]?.id, 'sk', 'every word of the use: the sink, no whole-name bonus to the place');
  }
});

test('#6448 A5: a misspelt word is never read as a use word', () => {
  // "wsah" is no word of a name here but "wash" (the place); the sink is never found, nor named, through its use
  for (const rows of both6448()) {
    const r = find(rows, 'wsah', {});
    assert.ok(!r.found.some((f) => f.id === 'sk'), JSON.stringify(r));
    assert.ok(!(r.near ?? []).some((f) => f.id === 'sk'), JSON.stringify(r.near));
  }
  // nor a misspelt word whose only reading is a use word: nothing is found
  const sinkOnly = k6448.filter((x) => x.id === 'sk');
  for (const rows of both6448(sinkOnly)) {
    const r = find(rows, 'wsah hnads', {});
    assert.deepEqual(r.found, [], JSON.stringify(r));
    assert.ok(!(r.read ?? []).length, JSON.stringify(r.read));
  }
});

test('#6448 A6: a row whose uses change is found by its new words and not by its old', async () => {
  const many = (bench) => new Map([...k6448.filter((x) => x.id !== 'b1'), bench, ...Array.from({ length: 2 * INDEX_SLICE }, (_, i) => row(`t${i}`, `tree ${i}`, 'eden:tree'))].map((r) => [r.id, r]));
  const before = many(k6448[0]);
  find(before, 'train'); // the index is built a slice a turn
  await built(before.size);
  assert.equal(find(before, 'wait for the train').found[0]?.id, 'b1');
  const after = many({ ...k6448[0], uses: ['watch the boats'] }); // the sync's new row object for the changed node
  assert.equal(find(after, 'watch the boats').found[0]?.id, 'b1', 'by its new use');
  assert.ok(!find(after, 'wait for the train').found.some((f) => f.id === 'b1'), 'not by its old');
  assert.ok(!find(after, 'train').found.some((f) => f.id === 'b1'));
  const none = many({ ...k6448[0], uses: undefined });
  assert.ok(!find(none, 'boats').found.some((f) => f.id === 'b1'), 'nor once its uses are gone');
});

test('#6448: a word read as the kinds that offer it names what a row is, never what it is used for', () => {
  const kinds = { 'eden:bike': { forms: { ride: {} }, card: { category: 'vehicle', synonyms: ['bicycle'] } }, 'eden:worktop': { card: { category: 'table' } } };
  const list = [{ id: 'wt', name: 'og-worktop', kind: 'eden:worktop', scale: 'thing', uses: ['fix bikes'] }];
  for (const rows of [list, new Map(list.map((r) => [r.id, r]))]) {
    assert.deepEqual(find(rows, 'a bicycle', { kinds }).found, [], 'no bicycle here: the worktop where bikes are fixed is none');
    assert.equal(find(rows, 'fix my bike', { kinds }).found[0]?.id, 'wt', 'by its own use, as asked');
  }
});

// #6456: people. Three other Souls and the asker on a meadow: Ada by the pond holding a basket, by herself; Bo sitting
// on the north bench, in a conversation with Cy, who stands beside it.
const people = () => {
  const r = (id, name, kind, scale, rest = {}) => ({ id, name, kind, ...(scale ? { scale } : {}), parent: 'ground', path: ['meadow'], ...rest });
  const body = (id, name, rest) => r(id, name, 'souls:body', 'soul', { soul: `s-${id}`, ...rest });
  return new Map([
    r('ground', 'meadow', 'eden:ground', 'region', { parent: null, path: [] }),
    r('pond', 'pond', 'eden:place', 'place'),
    r('bench', 'north bench', 'eden:bench', 'thing', { pos: [20e6, 0, 0] }),
    r('gate', 'field gate', 'eden:gate', 'thing', { pos: [50e6, 0, 0] }),
    body('me', 'Oriel', { pos: [1e6, 0, 0] }),
    body('ada', 'Ada', { pos: [30e6, 0, 0], up: [{ id: 'pond', name: 'pond', scale: 'place' }], what: 'walk to the gate' }),
    r('basket', 'basket', 'eden:basket', 'thing', { parent: 'ada', path: ['meadow', 'Ada'] }),
    body('bo', 'Bo', { parent: 'bench', path: ['meadow', 'north bench'], pos: [0, 0, 0] }),
    body('cy', 'Cy', { pos: [22e6, 0, 0] }),
    r('talk', 'conversation 1', 'souls:conversation', null, { members: [{ role: 'a', body: 'bo', soul: 's-bo' }, { role: 'b', body: 'cy', soul: 's-cy' }], started: true }),
  ].map((x) => [x.id, x]));
};
const seatKinds = { 'eden:bench': { slots: { left: { admits: 'body', posture: 'sit', most: 1 }, right: { admits: 'body', posture: 'sit', most: 1 } } } };
const ask = (rows, words, opts = {}) => find(rows, words, { self: 's-me', kinds: seatKinds, metres: metresFrom(rows instanceof Map ? rows : new Map(rows.map((r) => [r.id, r])), 'me', { placed: true }), ...opts });

test('#6456 A1: "who is near me" lists every other Soul, nearest first, each with its metres and where it is', () => {
  const rows = people(), r = ask(rows, 'who is near me');
  assert.deepEqual(r.found.map((f) => [f.name, f.metres, f.in]), [['Bo', 19, 'north bench, meadow'], ['Cy', 21, 'meadow'], ['Ada', 29, 'pond']]);
  assert.ok(!r.found.some((f) => f.id === 'me'), 'never the asker');
  for (const w of ['someone', 'anybody', 'people', 'who is there']) assert.deepEqual(ask(rows, w).found.map((f) => f.id), ['bo', 'cy', 'ada'], w);
  // the same on the rows' list, with no index
  assert.deepEqual(ask([...rows.values()], 'who is near me').found.map((f) => f.id), ['bo', 'cy', 'ada']);
});

test('#6456 A2: someone by where they are, and by what they hold, with what they are doing', () => {
  const rows = people();
  assert.deepEqual(ask(rows, 'someone at the pond').found.map((f) => [f.id, f.why]), [['ada', ['in: pond']]]);
  for (const words of ['the one carrying a basket', 'who is holding a basket']) {
    const r = ask(rows, words);
    assert.deepEqual(r.found.map((f) => f.id), ['ada'], words);
    assert.equal(r.found[0].doing, 'holding basket');
    assert.ok(r.found[0].why.includes('holding: basket'), r.found[0].why.join(' | '));
  }
  assert.equal(ask(rows, 'basket').found[0].id, 'basket', 'without a person word the basket itself is first');
  const bo = ask(rows, 'someone on the bench').found;
  assert.deepEqual(bo.map((f) => [f.id, f.why]), [['bo', ['on: "north bench"']]]);
  assert.equal(bo[0].doing, 'sitting on "north bench"; in a conversation with Cy');
  assert.deepEqual(ask(rows, 'someone sitting').found.map((f) => f.id), ['bo']);
  // #6457: asked for by what it is, the conversation itself comes first, then its members
  assert.deepEqual(ask(rows, 'who is in a conversation').found.map((f) => [f.id, f.why]), [['talk', ['name: conversation']], ['bo', ['doing: conversation']], ['cy', ['doing: conversation']]]);
  assert.equal(ask(rows, 'cy').found[0].doing, 'in a conversation with Bo');
  assert.equal(ask(rows, 'Oriel', { self: 's-bo' }).found[0].doing, undefined, 'no fact, no doing');
});

test('#6456 A3: "someone alone" leaves out the two in a conversation; the asker counts as company', () => {
  const rows = people();
  assert.deepEqual(ask(rows, 'someone alone').found.map((f) => [f.id, f.why]), [['ada', ['state: alone (no one within 5 m, in no activity)']]]);
  assert.deepEqual(ask(rows, '', { state: 'alone' }).found.map((f) => f.id), ['ada']);
  const near = new Map(rows).set('me', { ...rows.get('me'), pos: [33e6, 0, 0] });
  assert.deepEqual(ask(near, 'someone alone').found, [], 'Ada is not alone with the asker 3 m away');
});

test('#6456 A4: a Soul\'s own line is searched, never shown', () => {
  const r = ask(people(), 'someone gate');
  assert.deepEqual(r.found.map((f) => [f.id, f.why]), [['ada', ['line: gate']]]);
  assert.ok(!JSON.stringify(r).includes('walk to the gate'));
});

test('#6456: a Soul who sits down is seen sitting at the next find', () => {
  const rows = people();
  assert.deepEqual(ask(rows, 'someone sitting').found.map((f) => f.id), ['bo']);
  const after = new Map(rows).set('cy', { ...rows.get('cy'), parent: 'bench', path: ['meadow', 'north bench'], pos: [0, 0, 0] });
  assert.deepEqual(ask(after, 'someone sitting').found.map((f) => [f.id, f.doing]), [['bo', 'sitting on "north bench"; in a conversation with Cy'], ['cy', 'sitting on "north bench"; in a conversation with Bo']]);
  // a conversation ends: its row goes, the bodies' rows stay as they were
  const ended = new Map(after);
  ended.delete('talk');
  assert.deepEqual(ask(ended, 'someone alone').found.map((f) => f.id), ['ada']);
  assert.equal(ask(ended, 'Bo').found[0].doing, 'sitting on "north bench"');
});

// #6457: what is happening. The meadow of #6456 with two dances (one entry, `eden:dance_together`, for two): Fin's at the
// pond, not started, one place free; Gus and Hal's by the gate, started and full. The free places and the join command
// come from `look`'s own functions (`openNear`, `toJoinLines`), here as the daemon hands them to `find`.
const danceEntry = { card: { text: 'card', category: 'dance', synonyms: ['group_dance'] }, text: { card: 'A dance for two on one beat: leave any time.', group_dance: 'group dance' } };
const served = { activities: [{ kind: 'eden:dance_together', roles: [{ role: 'eden:dancer', most: 2 }] }] };
const happening = () => {
  const rows = people();
  const r = (id, name, kind, rest = {}) => ({ id, name, kind, parent: 'ground', path: ['meadow'], ...rest });
  const body = (id, name, rest) => r(id, name, 'souls:body', { scale: 'soul', soul: `s-${id}`, ...rest });
  for (const x of [
    body('fin', 'Fin', { pos: [35e6, 0, 0], up: [{ id: 'pond', name: 'pond', scale: 'place' }] }),
    body('gus', 'Gus', { pos: [60e6, 0, 0] }),
    body('hal', 'Hal', { pos: [61e6, 0, 0] }),
    r('d1', 'dance_together_activity 1', 'eden:dance_together_activity', { members: [{ role: 'eden:dancer', body: 'fin', soul: 's-fin' }], started: false }),
    r('d2', 'dance_together_activity 2', 'eden:dance_together_activity', { members: [{ role: 'eden:dancer', body: 'gus', soul: 's-gus' }, { role: 'eden:dancer', body: 'hal', soul: 's-hal' }], started: true }),
  ]) rows.set(x.id, x);
  return rows;
};
const danceKinds = { ...seatKinds, 'eden:dance_together': danceEntry };
/** `look`'s open activities, at any distance, and the line `to_join` prints for each. */
const openOf = (rows, within = Infinity) => {
  const metres = metresFrom(rows, 'me', { placed: true }), mine = ['s-me', 'me'];
  return openNear(rows, { served, kinds: danceKinds, mine, metres: (id) => (rows.get(id) ? metres(rows.get(id)) : undefined), entryOf: (r) => danceKinds[r?.kind], within });
};
const joinsOf = (rows) => {
  const open = new Map(openOf(rows).map((a) => [a.id, a]));
  return (row) => {
    const a = open.get(row.id);
    return a ? { free: freeText(a.places), join: /`([^`]+)`$/.exec(toJoinLines([a], [], { nameOf: (id) => rows.get(id)?.name ?? id, most: 1 })[0])[1] } : null;
  };
};
const askOn = (rows, words, opts = {}) => ask(rows, words, { kinds: danceKinds, ...opts, joins: opts.joins ?? joinsOf(rows) });

test('#6457 A1: "who is dancing" gives the dances and their members; "something to join" the open dance, not the full one', () => {
  for (const rows of [happening(), [...happening().values()]]) {
    const map = rows instanceof Map ? rows : new Map(rows.map((x) => [x.id, x]));
    const r = askOn(rows, 'who is dancing', { joins: joinsOf(map) }).found;
    assert.deepEqual(r.slice(0, 2).map((f) => [f.id, f.activity, f.members, f.started, f.in]), [['d1', 'dance-together', ['Fin'], false, 'pond'], ['d2', 'dance-together', ['Gus', 'Hal'], true, 'meadow']], 'the dances first, nearest first');
    assert.deepEqual(r.slice(2).map((f) => f.id).sort(), ['fin', 'gus', 'hal'], 'then the Souls dancing');
    assert.equal(r[0].join, 'join d1');
    assert.equal(r[1].join, undefined, 'a full dance has no join');
    for (const words of ['something to join', 'what can I join', 'anything joinable']) {
      const j = askOn(rows, words, { joins: joinsOf(map) });
      assert.deepEqual(j.found.map((f) => [f.id, f.free, f.join]), [['d1', 'dancer (1)', 'join d1']], words);
    }
  }
});

test('#6457 A2: the join command find prints is the one look\'s to_join prints for the same activity', () => {
  const rows = happening(), [d1] = find(rows, 'something to join', { self: 's-me', kinds: danceKinds, joins: joinsOf(rows) }).found;
  const near = openOf(rows, 40), line = toJoinLines(near, [], { nameOf: (id) => rows.get(id)?.name ?? id }).find((l) => l.includes(`(${d1.id},`));
  assert.ok(line.endsWith(`\`${d1.join}\``), line);
});

test('#6457: "what is on" lists every activity and names `whatson`; an activity by its entry\'s words, by a member and by where it is', () => {
  const rows = happening();
  const on = askOn(rows, 'what is on');
  assert.deepEqual(on.found.map((f) => f.id), ['talk', 'd1', 'd2'], 'nearest first');
  assert.match(on.help, /whatson/);
  assert.deepEqual(askOn(rows, 'what is on at the pond').found.map((f) => f.id), ['d1']);
  assert.deepEqual(askOn(rows, "what's happening").found.map((f) => f.id), ['talk', 'd1', 'd2']);
  const table = askOn(rows, 'what is on the bench');
  assert.ok(table.help === undefined && !table.found.some((f) => f.members), '"on the bench" is where a thing is: no activity question');
  assert.deepEqual(askOn(rows, 'group dance').found.slice(0, 2).map((f) => f.id), ['d1', 'd2'], 'its entry\'s synonym');
  // souls#6800: the word that says what is wanted is the dance: the dance Hal is in, then Hal
  assert.deepEqual(askOn(rows, 'dance with Hal').found.map((f) => [f.id, f.why]), [['d2', ['name: dance', 'with: Hal']], ['hal', ['doing: dance-together', 'name: hal']]], 'the dance Hal is in, then Hal');
  assert.deepEqual(askOn(rows, 'someone at the pond').found.map((f) => f.id), ['ada', 'fin'], 'where it is alone does not answer for people');
  const none = askOn(new Map([...rows].filter(([id]) => id !== 'd1')), 'something to join');
  assert.deepEqual(none.found, []);
  assert.match(none.note, /Nothing open to join/);
});

// souls#6452: a place path, "Eden / Commons / Cafe / counter": the last part ranked, the parts before it in the chain.
const at = (...names) => names.map(([id, name, aliases]) => ({ id, name, ...(aliases ? { aliases } : {}) }));
const paths = [
  { id: 'eden', name: 'Eden', kind: 'eden:world', scale: 'region' },
  { id: 'co', name: 'Commons', kind: 'eden:zone', scale: 'region', up: at(['eden', 'Eden']) },
  { id: 'cafe', name: 'Cafe', kind: 'eden:room', scale: 'place', aliases: ['the coffee shop'], up: at(['co', 'Commons'], ['eden', 'Eden']) },
  { id: 'c1', name: 'counter', kind: 'eden:counter', scale: 'thing', up: at(['cafe', 'Cafe', ['the coffee shop']], ['co', 'Commons'], ['eden', 'Eden']), m: 90 },
  // the same names in another order: loose words fit it as well, a path does not
  { id: 'c2', name: 'counter', kind: 'eden:counter', scale: 'thing', up: at(['cc', 'Commons'], ['cf', 'Cafe'], ['eden', 'Eden']), m: 5 },
  { id: 'c3', name: 'counter', kind: 'eden:counter', scale: 'thing', up: at(['bk', 'Bakery'], ['co', 'Commons'], ['eden', 'Eden']), m: 1 },
  { id: 'av', name: 'a/v room', kind: 'eden:room', scale: 'place', up: at(['co', 'Commons'], ['eden', 'Eden']) },
];
const metresOf = (r) => r.m ?? 50;

test('#6452: only " / " or " > " with spaces make a path; a name may hold "/"', () => {
  assert.deepEqual(pathParts('Eden / Commons / Cafe / counter'), ['Eden', 'Commons', 'Cafe', 'counter']);
  assert.deepEqual(pathParts('Eden > Cafe > counter'), ['Eden', 'Cafe', 'counter']);
  assert.equal(pathParts('a/v room'), null);
  assert.equal(pathParts('library/chair-3'), null);
  assert.equal(pathParts('counter'), null);
  assert.equal(pathParts('Eden / '), null, 'an empty part is no path');
  assert.equal(pathHeld(['Eden', 'Cafe'], paths[3].up), 2, 'a level left out');
  assert.equal(pathHeld(['Cafe', 'Commons'], paths[3].up), 1, 'in order, outermost first');
  assert.equal(pathHeld(['the coffee shop'], paths[3].up), 1, 'a whole alias');
  assert.equal(pathHeld(['Cafes'], paths[3].up), 0, 'a whole name, not a word of it');
});

test('#6452 A1: a path of names gives the one under that chain first, where loose words give the nearest', () => {
  for (const rows of [paths, new Map(paths.map((r) => [r.id, r]))]) {
    assert.equal(find(rows, 'Eden Commons Cafe counter', { metres: metresOf }).found[0].id, 'c2', 'loose words: the nearer of two that hold them');
    const f = find(rows, 'Eden / Commons / Cafe / counter', { metres: metresOf });
    assert.deepEqual(f.found.map((r) => r.id), ['c1']);
    assert.equal(f.found[0].path, 'Eden / Commons / Cafe / counter');
    assert.equal(f.found[0].in, 'Cafe, Commons, Eden', '`in` as it was');
    assert.deepEqual(find(rows, 'Eden / counter', { metres: metresOf }).found.map((r) => r.id), ['c3', 'c2', 'c1'], 'levels left out: today\'s ranking among those that fit');
    assert.deepEqual(find(rows, 'Eden > the coffee shop > counter').found.map((r) => r.id), ['c1'], 'by an alias, with ">"');
    assert.deepEqual(find(rows, 'Commons / Cafe / countr').found.map((r) => r.id), ['c1'], 'the last part forgiven as any words are');
    assert.equal(find(rows, 'a/v room').found[0].id, 'av', 'a name holding "/" is no path');
    assert.equal(find(rows, 'counter').found[0].path, undefined, 'no path unless asked');
    assert.equal(find(rows, 'counter', { path: true, metres: metresOf }).found[0].path, 'Eden / Commons / Bakery / counter', '--path');
  }
});

test('a path\'s last part is said by the thing itself, not only by what lies round the place the path names', () => {
  const desert = { id: 'd', name: 'Desert', aliases: ['creosote scrub'] }, camp = { id: 'c', name: 'Camp' };
  const row = (id, name, up) => ({ id, name, kind: 'eden:thing', up, path: up.map((u) => u.name), pos: [0, 0, 0] });
  const rows = [row('b', 'creosote bushes', [desert]), row('l', 'Library Stairs', [camp, desert]), row('t', 'tent by the scrub', [camp, desert])];
  for (const given of [rows, new Map(rows.map((r) => [r.id, r]))]) {
    assert.deepEqual(find(given, 'Camp / creosote scrub').found.map((r) => r.id), ['t'], 'one word its own, one of the place round it');
    const f = find(given.slice?.(0, 2) ?? new Map([...given].slice(0, 2)), 'Camp / creosote scrub');
    assert.deepEqual([f.found, f.unmatched, f.near.map((r) => r.id)], [[], ['Camp'], ['b']]);
    assert.match(f.note, /no "creosote scrub" is in anything called "Camp"\. Nearest: "Desert \/ creosote bushes"/);
    assert.deepEqual(find(given, 'Desert / creosote scrub').found.map((r) => r.id).sort(), ['b', 't']);
    const long = { ...row(`${'ab'.repeat(16)}-7`, 'Library Stairs', [camp, desert]) };
    assert.deepEqual(find(given.set ? new Map([...given, [long.id, long]]) : [...given, long], `Camp / ${long.id}`).found.map((r) => r.id), [long.id], 'its id is its own too');
  }
});

test('#6452 A4: a path no chain fits finds nothing and names the part that failed', () => {
  for (const rows of [paths, new Map(paths.map((r) => [r.id, r]))]) {
    const f = find(rows, 'Eden / Nowhere / counter', { metres: metresOf });
    assert.deepEqual(f.found, []);
    assert.deepEqual(f.unmatched, ['Nowhere']);
    assert.match(f.note, /"Nowhere"/);
    assert.ok(f.near.every((r) => r.path), 'the nearest, each with its path');
    assert.deepEqual(find(rows, 'Atlantis / counter').unmatched, ['Atlantis']);
    assert.deepEqual(find(rows, 'Eden / Cafe / piano').unmatched, ['piano'], 'a last part nothing holds is said as any word is');
  }
});

test('#6452 A3: the path an answer prints, given back, finds that row first', () => {
  for (const rows of [paths, new Map(paths.map((r) => [r.id, r]))]) {
    for (const r of paths) {
      const p = find(rows, r.id, { path: true }).found[0].path;
      const f = find(rows, p, { metres: metresOf });
      assert.equal(f.found[0]?.id, r.id, `${p}: ${JSON.stringify(f.found.map((x) => x.id))}`);
    }
  }
});

// souls#6451: named parts. A park with two benches (the library's bench: two seats, `sit` taking a slot of this) and a
// pool table whose card names the break end and the cue ball; Bo sits on the near bench's left seat.
const benchEntry = {
  card: { text: 'card', category: 'seating', synonyms: ['park_bench', 'seat'] }, text: { card: 'A bench for two.', seating: 'seating', park_bench: 'park bench', seat: 'seat', sit: 'sit' },
  slots: { left: { admits: 'body', posture: 'sit', most: 1 }, right: { admits: 'body', posture: 'sit', most: 1 } },
  forms: { sit: { takes: { seat: { type: 'slot', select: { of: 'free_slots', in: 'this', anchor: 'me', order: 'nearest', rank: 1 } } } } },
};
const poolEntry = {
  card: { text: 'card', category: 'game', synonyms: ['billiards'], parts: [{ name: 'cue_ball', at: 'cue_ball' }, { name: 'break_end', at: 'break_end' }] },
  text: { card: 'A pool table for two players.', game: 'game', billiards: 'billiards', play: 'play', cue_ball: 'cue ball', break_end: 'break end' },
  slots: { break_end: { admits: 'body', most: 1 }, side: { admits: 'body', most: 1 } },
  points: { by_break_end: { role: 'stand' }, cue_ball: { role: 'contact' } },
  forms: { play: { takes: { place: { type: 'slot', select: { of: 'free_slots', in: 'this', anchor: 'me', order: 'nearest', rank: 1 } } } } },
};
const binEntry = { slots: { in_1: { admits: 'thing', most: 1 } }, forms: { put_in: { takes: { thing: { type: 'thing' }, place: { type: 'slot' } } } } };
const partKinds = { 'eden:bench': benchEntry, 'eden:pool_table': poolEntry, 'eden:bin': binEntry };
const park = () => {
  const r = (id, name, kind, scale, rest = {}) => ({ id, name, kind, ...(scale ? { scale } : {}), parent: 'ground', path: ['park'], ...rest });
  return new Map([
    r('ground', 'park', 'eden:ground', 'region', { parent: null, path: [] }),
    r('b1', 'bench', 'eden:bench', 'thing', { pos: [5e6, 0, 0], seated: 1 }),
    r('b2', 'bench', 'eden:bench', 'thing', { pos: [40e6, 0, 0] }),
    r('pt', 'pool table', 'eden:pool_table', 'thing', { pos: [10e6, 0, 0] }),
    r('bin', 'litter bin', 'eden:bin', 'thing', { pos: [12e6, 0, 0] }),
    r('me', 'Oriel', 'souls:body', 'soul', { soul: 's-me', pos: [0, 0, 0] }),
    r('bo', 'Bo', 'souls:body', 'soul', { soul: 's-bo', parent: 'b1', path: ['park', 'bench'], slot: 1 }),
  ].map((x) => [x.id, x]));
};
const askParts = (rows, words, opts = {}) => find(rows, words, { self: 's-me', kinds: partKinds, parts: true, metres: metresFrom(rows instanceof Map ? rows : new Map(rows.map((x) => [x.id, x])), 'me', { placed: true }), ...opts });

test('#6451: a slot with no card name is named from its posture and its key; a card names the rest', () => {
  assert.equal(slotName('left', 'sit'), 'left seat');
  assert.equal(slotName('seat_3', 'sit'), 'seat 3');
  assert.equal(slotName('s1', 'sit'), 'seat 1');
  assert.equal(slotName('lower', 'lie'), 'lower bed');
  assert.equal(slotName('sling', 'lie'), 'sling');
  assert.equal(slotName('bay_left'), 'bay left');
  assert.deepEqual(partsOf(poolEntry).map((p) => [p.name, p.at, p.slot]), [['cue ball', 'cue_ball', undefined], ['break end', 'break_end', 1], ['side', 'side', 2]]);
  assert.deepEqual(partsOf(benchEntry).map((p) => p.name), ['left seat', 'right seat'], 'a point no card names is no part');
});

test('a part of a thing is as far as it is itself: the nearer of two swings is the nearer, and it changes with who asks', () => {
  const swings = JSON.parse(readFileSync(new URL('../../kit/share/content/kinds/play/swings.json', import.meta.url), 'utf8'));
  const seen = (x) => {
    const rows = new Map([{ id: 'g', name: 'park', kind: 'eden:ground', scale: 'region', parent: null, path: [] }, { id: 'sw', name: 'park-swings', kind: 'eden:swings', scale: 'thing', parent: 'g', path: ['park'], pos: [18e6, 0, 99e6] },
      { id: 'me', name: 'Oriel', kind: 'souls:body', scale: 'soul', soul: 's-me', parent: 'g', path: ['park'], pos: [x * 1e6, 15000, 98.254184e6] }].map((r) => [r.id, r]));
    return ['red', 'blue'].map((c) => { const f = askParts(rows, `${c} swing of park-swings`, { kinds: { 'eden:swings': swings } }).found.find((h) => h.scale === 'part'); return [f.name, f.metres, f.dir]; });
  };
  assert.deepEqual(seen(22.980578), [['red swing', 6, 'W'], ['blue swing', 4, 'W']]);
  assert.deepEqual(seen(13.019422), [['red swing', 4, 'E'], ['blue swing', 6, 'E']]);
});

test('#6451 A1: "a free seat on the bench" gives a free seat of the nearest bench, with its state and its act', () => {
  for (const rows of [park(), [...park().values()]]) {
    const f = askParts(rows, 'a free seat on the bench').found;
    assert.deepEqual({ ...f[0], apart: undefined }, { id: 'b1/right', name: 'right seat', scale: 'part', of: 'b1', slot: 'right', in: 'bench, park', metres: 5, dir: 'E', state: 'free', act: 'sit:b1 seat=right', why: ['part: right seat', 'of: bench'], apart: undefined });
    const left = f.find((x) => x.id === 'b1/left');
    assert.ok(!left || f.indexOf(left) > 0, 'the taken seat is not the free one');
    const taken = askParts(rows, 'the left seat of the bench').found[0];
    assert.deepEqual([taken.id, taken.state, taken.by], ['b1/left', 'taken', 'Bo']);
  }
});

test('#6451 A2: "the break end of the pool table" gives the part its card names, in the table', () => {
  const f = askParts(park(), 'the break end of the pool table').found[0];
  assert.deepEqual([f.id, f.name, f.in, f.state, f.act], ['pt/break_end', 'break end', 'pool table, park', 'free', 'play:pt place=break_end']);
  const ball = askParts(park(), 'cue ball on the pool table').found[0];
  assert.deepEqual([ball.id, ball.point, ball.act, ball.state], ['pt/cue_ball', 'cue_ball', 'walk:pt', undefined], 'a point: no state, walk to its thing');
  assert.deepEqual(askParts(park(), 'pool table break end').found.map((x) => x.id)[0], 'pt/break_end', 'a thing\'s words, then its part\'s');
  // a slot that takes things: the act names what it takes
  assert.deepEqual(thingParts(park().get('bin'), binEntry, () => []).map((p) => [p.name, p.state, p.act]), [['in 1', 'free', 'put_in:bin thing=<id> place=in_1']]);
});

test('#6451: a part ranks below its thing; parts are never rows and come only when asked for', () => {
  assert.deepEqual(askParts(park(), 'bench').found.map((x) => x.id).slice(0, 2), ['b1', 'b2']);
  assert.ok(!askParts(park(), 'bench').found.some((x) => x.id.includes('/')));
  assert.deepEqual(askParts(park(), 'pool table').found.map((x) => x.id), ['pt']);
  assert.ok(!askParts(park(), 'the left seat of the bench', { parts: false }).found.some((x) => x.id.includes('/')), 'without `parts`, no part');
  assert.equal(park().size, 7, 'the rows are as they were');
});

test('#6451: words that name a part and its thing alike ask for the thing ("the bunk in the loft" is the bunk)', () => {
  const bunk = { slots: { lower: { admits: 'body', posture: 'lie' }, upper: { admits: 'body', posture: 'lie' } }, card: { parts: [{ name: 'lower_bunk', at: 'lower' }, { name: 'upper_bunk', at: 'upper' }] }, text: { lower_bunk: 'lower bunk', upper_bunk: 'upper bunk' } };
  const rows = [{ id: 'loft', name: 'Loft', kind: 'eden:room', scale: 'place', parent: 'g', path: ['barn'] }, { id: 'bed', name: 'loft-bed', kind: 'eden:bunk', scale: 'thing', parent: 'loft', path: ['barn', 'Loft'] }];
  const ask = (w) => find(rows, w, { kinds: { 'eden:bunk': bunk }, parts: true }).found.map((f) => f.id);
  assert.equal(ask('the bunk in the barn loft')[0], 'bed');
  assert.equal(ask('the upper bunk of the loft bed')[0], 'bed/upper');
});

// souls#6869: asked by what to do, a thing is found by what its kind is used for; a name alone is not enough.
const useKinds = {
  'eden:bathtub': { text: { card: 'A white bathtub with chrome taps: run a bath, lie in it.', bath: 'bath' }, card: { text: 'card', category: 'bath', synonyms: ['bath'] }, forms: { lie: {}, fill: {} } },
  'eden:bookcase': { text: { card: 'A tall bookcase full of books: take one to read.', books: 'books' }, card: { text: 'card', synonyms: ['books'] }, forms: { take: {} } },
  'eden:table': { text: { card: 'A table to sit at.' }, card: { text: 'card' }, forms: {} },
  'eden:bike_rack': { text: { card: 'A steel bike rack: wheel a bicycle into a stand.' }, card: { text: 'card' }, forms: { park: {} } },
  'eden:swings': { text: { card: 'A swing set: sit on one and swing.', playground: 'playground' }, card: { text: 'card', category: 'playground' }, forms: { swing: {} } },
  'eden:bed': { text: { card: 'A bed to sleep in.' }, card: { text: 'card' }, forms: { lie: {} } },
  'eden:sofa': { text: { card: 'A sofa: sit, or lie back.' }, card: { text: 'card' }, forms: { sit: {} } },
};
const useRows = [
  { id: 'room', name: 'Bath', kind: 'eden:room', scale: 'place', path: ['World'] },
  { id: 'tub', name: 'house-tub', kind: 'eden:bathtub', path: ['World', 'Bath'] },
  { id: 'path', name: 'Forest Reading Path', kind: 'eden:place', scale: 'place', path: ['World'] },
  { id: 'case', name: 'oak-case', kind: 'eden:bookcase', path: ['World'] },
  { id: 'desk', name: 'study table', kind: 'eden:table', uses: ['read quietly'], path: ['World'] },
  { id: 'rack', name: 'street-rack', kind: 'eden:bike_rack', path: ['World'] },
  { id: 'swing', name: 'park-swings', kind: 'eden:swings', path: ['World'] },
  { id: 'a-sofa', name: 'a sofa', kind: 'eden:sofa', path: ['World'] },
  { id: 'bed', name: 'the bed', kind: 'eden:bed', path: ['World'] },
];
const bothUse = () => [useRows, new Map(useRows.map((r) => [r.id, r]))];

test('souls#6869: the word that says the use', () => {
  assert.equal(useWordOf('somewhere to have a bath'), 'bath');
  assert.equal(useWordOf('something to read'), 'read');
  assert.equal(useWordOf('somewhere to lock up my bike'), 'lock');
  assert.equal(useWordOf('somewhere for a child to swing'), 'swing');
  assert.equal(useWordOf('where can I have a bath'), 'bath');
  assert.equal(useWordOf('the bath'), null);
  assert.equal(useWordOf('a microphone to sing into'), null, 'a thing is named: its words are read as they were');
});

test('souls#6869: asked by what to do, a thing is found by its kind\'s uses and words, not by a name alone', () => {
  for (const rows of bothUse()) {
    assert.equal(find(rows, 'somewhere to have a bath', { kinds: useKinds }).found[0]?.id, 'tub', 'the bathtub, not the room called Bath');
    assert.equal(find(rows, 'the bath', { kinds: useKinds }).found[0]?.id, 'room', 'asked by name, the room is first as before');
    assert.equal(find(rows, 'somewhere to lock up my bike', { kinds: useKinds }).found[0]?.id, 'rack');
    assert.equal(find(rows, 'somewhere for a child to swing', { kinds: useKinds }).found[0]?.id, 'swing');
  }
});

test('souls#6869: a thing\'s own use comes before its kind\'s, and an act a kind offers before a card\'s word', () => {
  for (const rows of bothUse()) {
    const read = find(rows, 'something to read', { kinds: useKinds }).found.map((r) => r.id);
    assert.deepEqual(read.slice(0, 2), ['desk', 'case'], 'the table whose own use says read, then the bookcase by its card');
    assert.ok(!read.includes('path'), 'a path only named "Reading" is not used for reading');
    assert.deepEqual(find(rows, 'somewhere to lie down', { kinds: useKinds }).found.map((r) => r.id).filter((id) => id !== 'tub'), ['bed', 'a-sofa'], 'the bed offers lie; the sofa\'s card only says it');
  }
});

test('souls#6869: when nothing is used for it, the words are read as names, as before', () => {
  for (const rows of bothUse()) assert.equal(find(rows, 'somewhere to forest', { kinds: useKinds }).found[0]?.id, 'path');
});

// souls#7237: a crowd asked "a free seat" and every Soul was sent to the theatre rows named "seats", 280 m away, with
// benches free beside it. Asked for one that is free, any row the words fit will do: the nearest first, from each asker.
const theatreEntry = { card: { text: 'card' }, slots: { s1: { admits: 'body', posture: 'sit', most: 1 } }, forms: { sit: {} } };
const freeKinds = { 'eden:bench': benchEntry, 'eden:theatre_seats': theatreEntry };
const twoSeats = (seated = {}) => {
  const r = (id, name, kind, scale, rest = {}) => ({ id, name, kind, ...(scale ? { scale } : {}), parent: 'ground', path: ['park'], ...rest });
  return new Map([
    r('ground', 'park', 'eden:ground', 'region', { parent: null, path: [] }),
    r('rows', 'big-top-seats-1', 'eden:theatre_seats', 'thing', { pos: [280e6, 0, 0], ...(seated.rows ? { seated: seated.rows } : {}) }),
    r('bench', 'field-bench-1', 'eden:bench', 'thing', { pos: [15e6, 0, 0], ...(seated.bench ? { seated: seated.bench } : {}) }),
    r('ana', 'Ana', 'souls:body', 'soul', { soul: 's-ana', pos: [0, 0, 0] }),
    r('bo', 'Bo', 'souls:body', 'soul', { soul: 's-bo', pos: [290e6, 0, 0] }),
  ].map((x) => [x.id, x]));
};
const freeSeat = (rows, body, soul, words = 'a free seat', opts = {}) =>
  find(rows, words, { self: soul, kinds: freeKinds, metres: metresFrom(rows, body, { placed: true }), ...opts }).found.map((f) => f.id);

test('souls#7237: two Souls and two seats: each is sent to its nearer free seat, never the far one its name says', () => {
  const rows = twoSeats();
  assert.equal(find(rows, 'a free seat', { kinds: freeKinds }).found[0].id, 'rows', 'without a place to measure from: the name says seat');
  assert.deepEqual(freeSeat(rows, 'ana', 's-ana'), ['bench', 'rows'], 'Ana: the bench 15 m away before the rows named seats');
  assert.deepEqual(freeSeat(rows, 'bo', 's-bo'), ['rows', 'bench'], 'Bo: the rows beside it');
  assert.deepEqual(freeSeat(rows, 'ana', 's-ana', 'seat', { state: 'free' }), ['bench', 'rows'], '--state free: the same');
  assert.deepEqual(freeSeat(rows, 'ana', 's-ana', 'somewhere to sit', { state: 'free' }), ['bench', 'rows'], 'by use: the same');
  assert.deepEqual(freeSeat(rows, 'ana', 's-ana', 'seat'), ['rows', 'bench'], 'not asked free: the best name first, as before');
});

test('souls#7237: a seat the copy shows taken is left out; the next nearest free one is given', () => {
  const rows = twoSeats({ bench: 2 });
  assert.deepEqual(freeSeat(rows, 'ana', 's-ana'), ['rows'], 'the bench is full: the rows');
  assert.deepEqual(freeSeat(twoSeats({ bench: 1 }), 'ana', 's-ana'), ['bench', 'rows'], 'one place of two still free: still the bench');
});

// souls#7253: in a crowd the seats nearest were taken, and Souls were given a piano's stool before the benches: a seat
// whose kind has no sit form of its own is sat on by the body's own move, where it stands, so the world refused each
// sit `out-of-reach` from afar. Asked for a free one, a seat whose own act walks there comes first.
const pianoEntry = { card: { text: 'card' }, text: { card: 'A piano and its stool.', seat: 'seat' }, slots: { stool: { admits: 'body', posture: 'sit', most: 1 } }, forms: { play: {} } };
test('souls#7253: asked for a free seat, one a bare sit walks to comes before a nearer one sat on only from where the body stands', () => {
  const kinds = { ...freeKinds, 'eden:piano': pianoEntry };
  const rows = twoSeats();
  rows.set('piano', { id: 'piano', name: 'hall-piano-1', kind: 'eden:piano', scale: 'thing', parent: 'ground', path: ['park'], pos: [5e6, 0, 0] });
  const free = (words, opts = {}) => find(rows, words, { self: 's-ana', kinds, metres: metresFrom(rows, 'ana', { placed: true }), ...opts }).found.map((f) => f.id);
  assert.deepEqual(free('somewhere to sit', { state: 'free' }), ['bench', 'rows', 'piano'], 'the bench 15 m off, then the rows; the piano 5 m off last');
});

// souls#7205: a hundred Souls arriving together asked for a free seat from one spot; each was given the same nearest
// bench first, so all but two were refused and asked again, and were given the same next one. Among the free seats
// about as near as the nearest, each asker has its own order, the same at every ask.
const ringOfBenches = (n, metres, seated = {}) => {
  const r = (id, name, kind, scale, rest = {}) => ({ id, name, kind, ...(scale ? { scale } : {}), parent: 'ground', path: ['park'], ...rest });
  return new Map([
    r('ground', 'park', 'eden:ground', 'region', { parent: null, path: [] }),
    ...Array.from({ length: n }, (_, i) => r(`b${i}`, `field-bench-${i}`, 'eden:bench', 'thing', { pos: [metres(i) * 1e6, 0, 0], ...(seated[`b${i}`] ? { seated: seated[`b${i}`] } : {}) })),
    ...Array.from({ length: 100 }, (_, k) => r(`body${k}`, `Crowd${k}`, 'souls:body', 'soul', { soul: `s-${k}`, pos: [0, 0, 0] })),
  ].map((x) => [x.id, x]));
};
const firstOf = (rows, k, opts = {}) => find(rows, 'somewhere to sit', { self: `s-${k}`, kinds: freeKinds, state: 'free', metres: metresFrom(rows, `body${k}`, { placed: true }), ...opts }).found.map((f) => f.id);

test('souls#7205: a crowd at one spot is spread over the benches about as near, not all sent to the nearest', () => {
  const rows = ringOfBenches(12, (i) => 10 + 0.8 * i); // 10 m to 18.8 m: all within twice the nearest's distance
  const firsts = Array.from({ length: 100 }, (_, k) => firstOf(rows, k)[0]);
  const per = new Map();
  for (const f of firsts) per.set(f, (per.get(f) ?? 0) + 1);
  assert.equal(per.size, 12, 'every near bench is some asker\'s first');
  assert.ok(Math.max(...per.values()) <= 20, `no bench is the first of more than a fifth: ${JSON.stringify([...per])}`);
  assert.deepEqual(firstOf(rows, 7), firstOf(rows, 7), 'one asker: the same order at every ask');
});

test('souls#7205: only seats about as near are spread; a farther one keeps its place by distance', () => {
  const rows = ringOfBenches(4, (i) => [10, 12, 19, 40][i]); // 40 m is past twice the nearest (10 m)
  for (let k = 0; k < 20; k++) {
    const order = firstOf(rows, k);
    assert.deepEqual(new Set(order.slice(0, 3)), new Set(['b0', 'b1', 'b2']));
    assert.equal(order[3], 'b3', 'the far bench last for every asker');
  }
  const close = ringOfBenches(2, (i) => [1, 30][i]); // the nearest 1 m off: a bench 30 m off is not about as near
  assert.ok(SPREAD_MIN_M < 29);
  for (let k = 0; k < 20; k++) assert.deepEqual(firstOf(close, k), ['b0', 'b1']);
});

test('souls#7205: a taken seat drops out without moving the rest; with no asker the order is by distance', () => {
  const rows = ringOfBenches(6, (i) => 10 + i);
  const before = firstOf(rows, 3), taken = before[0];
  const after = firstOf(ringOfBenches(6, (i) => 10 + i, { [taken]: 2 }), 3);
  assert.deepEqual(after, before.filter((id) => id !== taken));
  const ms = [{ row: { id: 'a' }, m: 1 }, { row: { id: 'b' }, m: 2 }];
  assert.deepEqual(spreadNear(ms, null), ms, 'no asker: as it was');
});

test('souls#8866: a way named for a place comes after the place, unless a way is asked for', () => {
  const kinds = {
    'eden:footpath': { kind: 'eden:footpath', card: { category: 'path', synonyms: ['trail'] }, text: { trail: 'trail' } },
    'eden:flower_garden': { kind: 'eden:flower_garden', card: { category: 'place' } },
    'eden:place': { kind: 'eden:place', card: { category: 'place' } },
  };
  /** A named place, with the kind of place its record holds (field 15), as the world writes it. */
  const place = (id, name, of) => ({ ...row(id, name, 'eden:place'), scale: 'region', fields: new Map([[15, of]]) });
  const world = [
    { ...row('w1', 'walk-abbey-lavender', 'eden:footpath'), scale: 'thing' }, place('w2', 'walk-abbey-lavender', 'eden:footpath'),
    { ...row('p1', 'land-abbey-lavender', 'eden:flower_garden'), scale: 'thing' }, place('p2', 'land-abbey-lavender', 'eden:flower_garden'),
    { ...row('p3', 'land-resort-promenade', 'eden:footpath'), scale: 'thing' }, { ...row('b1', 'promenade-bench-1', 'eden:bench'), scale: 'thing' },
  ];
  for (const rows of [world, new Map(world.map((r) => [r.id, r]))]) {
    const ids = (words, k = kinds) => find(rows, words, { kinds: k }).found.map((r) => r.id);
    assert.deepEqual(ids('the lavender'), ['p2', 'p1', 'w2', 'w1']);
    // "walk" is no word searched, so these are the way's whole name, and only words of the place's
    assert.deepEqual(ids('abbey lavender'), ['p2', 'p1', 'w2', 'w1']);
    assert.deepEqual(ids('the path to the lavender'), ['w1'], 'asked for by its kind\'s category');
    assert.deepEqual(ids('lavender trail'), ['w1'], 'and by another word of its kind');
    assert.equal(ids('the promenade')[0], 'p3', 'a way\'s own name: the bench is named for it');
    // read from the facts: the same names, of a kind that is no way, stand as before
    assert.equal(ids('abbey lavender', { ...kinds, 'eden:footpath': { ...kinds['eden:footpath'], card: { category: 'ground' } } })[0], 'w2', 'the control');
  }
});
