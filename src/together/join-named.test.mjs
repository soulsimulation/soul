// soulsimulation/soulsimulation#12147: `join` by name, over the real entries and the names Eden's template and Mars College give what can be joined
// there: every line `look` lists is joined by the words it uses, by who is in it, and with each of its places.
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { placer } from '../carry/carry.mjs';
import { requestOf } from '../cli/souls.mjs';
import { toldApart } from './gathering.mjs';
import { buildOf, joinNamed, joinPlan, joinSteps, openNear, plainTakes, rolesOf, toJoinLines, withTakeDowns } from './join.mjs';

const ROOT = join(import.meta.dirname, '../../kit/share/content/kinds'), kinds = {};
const load = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) load(p); else if (n.endsWith('.json')) { const e = JSON.parse(readFileSync(p, 'utf8')); if (e.kind) kinds[e.kind] = e; } } };
load(ROOT);
const id = (n) => `${'cd'.repeat(16)}-${n}`, ground = id(1), me = id(2), ada = id(3), entryOf = (r) => (r ? kinds[r.entry ?? r.kind] : null);
const served = { format: 'souls-activities/1', activities: Object.values(kinds).filter((e) => e.activity || /^mars:(carry|take_apart)$/.test(e.kind)).map((e) => ({ kind: e.kind, name: `${e.kind}_activity@1220aa`, word: e.kind.replace(/^.*:/, '').replace(/_/g, '-'),
  roles: [{ role: 'mars:front', most: 1 }, { role: 'mars:back', most: 1 }, { role: 'mars:side', most: 4 }] })) };
// [kind, name]: Eden's things with roles, five pianos in five houses with one name; then every kind with roles by its own word alone
const EDEN = [['chess_table', 'commons-chess-table'], ['tennis_court', 'sports-tennis-1'], ['tennis_court', 'sports-tennis-2'], ['see_saw', 'park-see-saw'], ['pool_table', 'bar-pool'], ['pool_table', 'bar-1-pool'], ['petanque_piste', 'park-petanque-piste'],
  ['hall_lecture', 'classroom-hall-lecture'], ['piano', 'hall-1-piano'], ['piano', 'nave-piano'], ['piano', 'eden-house-3-piano'], ['shared_meal', 'Commons supper table'], ...Array.from({ length: 5 }, () => ['piano', 'parlour-piano']), ...Array.from({ length: 3 }, () => ['piano', 'hall-piano'])].map(([k, n]) => [`eden:${k}`, n, true]);
const PLAIN = Object.values(kinds).filter((e) => rolesOf(e).length).map((e) => [e.kind, e.kind.replace(/^.*:/, ''), false]);
// Mars College's builds, each with Ada at it, and with nobody where its entry names a build of its own
const MARS = [['mars:rack_bay', 'rack-bay'], ['mars:deck_bay', 'deck-bay'], ['mars:shade_site', 'shade-site'], ['mars:deck_row_2_storey_2', 'two-floor rack']].map(([k, n]) => [k, n, true]);

/** A world of these things 100 m apart in a row, this Soul 4 m from the `k`-th; `hold`: Ada holds its first plain role. */
const world = (things, k, { hold = null, from = k } = {}) => {
  const rows = new Map([[ground, { id: ground, kind: 'eden:ground', name: 'ground', parent: null }]]);
  const body = (n, name, soul, x) => rows.set(n, { id: n, name, kind: 'souls:body', soul, parent: ground, pos: [x * 1e6, 0, 4e6] });
  body(me, 'Me', id(12), from * 100);
  body(ada, 'Ada', id(13), k * 100 + 1);
  things.forEach(([kind, name, titled], i) => rows.set(id(100 + i), Object.defineProperty({ id: id(100 + i), name, kind, parent: ground, pos: [i * 100e6, 0, 0], ...(titled ? { titled } : {}) }, 'linked', { value: hold !== null && i === k ? { [hold]: [ada] } : {} })));
  return rows;
};
const seen = (rows, within) => {
  const metres = (x) => { const a = rows.get(x)?.pos, b = rows.get(me).pos; return a ? Math.hypot(a[0] - b[0], a[2] - b[2]) / 1e6 : undefined; };
  return openNear(rows, { served, kinds, mine: [me, id(12)], metres, entryOf, at: placer(rows, () => null, entryOf), ...(within ? { within } : {}) });
};
const lines = (rows) => toJoinLines(toldApart(seen(rows), { rows, entryOf }), [], { nameOf: (x) => rows.get(x)?.name });
/** What a shell hands over of a line's words: its quotes gone, one word for what they held; then what `join` makes of them. */
const shell = (line) => [...line.matchAll(/(?:"[^"]*"|[^\s"]+)+/g)].map(([w]) => w.replace(/"/g, ''));
const asked = (rows, words) => {
  const r = requestOf(['join', ...words], {}).req;
  assert.equal(r?.op, 'join', `${words}: ${JSON.stringify(requestOf(['join', ...words], {}))}`);
  const a = joinNamed(r.activity, seen(rows, Infinity), { nameOf: (x) => rows.get(x)?.name, place: r.place });
  return a.id ? [a.id, a.place === null ? undefined : a.place ?? r.place] : [a.code, a.choices];
};

test('every thing with roles and every build `look` lists, in Eden and in Mars College, is joined by the words of its own line, by its name, and with each of its places', () => {
  assert.ok(PLAIN.length >= 20, `${PLAIN.length} kinds with roles`);
  let n = 0;
  for (const things of [EDEN, PLAIN]) things.forEach(([kind, name], k) => {
    const rows = world(things, k), [line, more] = lines(rows), it = id(100 + k), label = line?.slice(0, line.indexOf(` (${it}`));
    assert.ok(line?.includes(` (${it}`) && !more, `${name}: ${line}`);
    for (const words of [shell(label), [name], name.split(/[\s]+/), [`the ${name}`]]) { assert.deepEqual(asked(rows, words), [it, undefined], `${words}`); n++; }
    for (const { role } of rolesOf(kinds[kind])) for (const words of [[name, role], [`the ${name}`, role], [...shell(label), role]]) { assert.deepEqual(asked(rows, words), [it, role], `${words}`); n++; }
    assert.deepEqual(asked(rows, [name, 'any']), [it, 'any']);
  });
  assert.ok(n > 300, `${n} lines`);
  let empty = 0;
  for (const [k, [kind, name]] of MARS.entries()) for (const at of [true, false]) {
    if (!at && !buildOf({ kind }, { kinds, entryOf })) continue;
    const rows = world(MARS, k), it = at ? id(200) : id(100 + k);
    if (at) rows.set(it, { id: it, name: 'carry 1', kind: 'mars:carry_activity', parent: id(100 + k), started: true, members: [{ role: 'mars:front', body: ada, soul: id(13) }] }); else empty++;
    const line = lines(rows).find((l) => l.includes(` (${it}`)), label = line?.slice(0, line.indexOf(` (${it}`));
    assert.ok(label?.includes(name), `${name}: ${lines(rows)}`);
    for (const words of [shell(label), [name], name.split(' '), [`the ${name}`], ...(at ? [[`Ada's ${name}`], ['Ada'], ["Ada's build"]] : [])]) {
      assert.deepEqual(asked(rows, words), [it, undefined], `${words}`);
      if (at) assert.deepEqual(asked(rows, [...words, 'side']), [it, 'side'], `${words} side`);
    }
  }
  assert.ok(empty >= 1, 'a build with nobody at it');
});

test('"Ada\'s <name>" and "<name> with Ada" find what Ada is in from anywhere, with a place and without; her name alone too', () => {
  for (const things of [EDEN, PLAIN]) things.forEach(([kind, name], k) => {
    const hold = (rolesOf(kinds[kind]).find(plainTakes) ?? rolesOf(kinds[kind])[0]).role, word = kind.replace(/^.*:/, '').replace(/_/g, ' '), it = id(100 + k);
    for (const from of [k, (k + 3) % things.length]) {
      const rows = world(things, k, { hold, from });
      for (const words of [`Ada's ${name}`, `Ada's ${word}`, `the ${word} with Ada`, 'Ada', 'ada\u2019s ' + name]) assert.deepEqual(asked(rows, [words]), [it, undefined], `${words} from ${from}`);
      for (const { role } of rolesOf(kinds[kind])) for (const words of [[`Ada's ${name}`, role], ['Ada\'s', ...word.split(' '), role]]) assert.deepEqual(asked(rows, words), [it, role], `${words} from ${from}`);
    }
  });
});

test('a name said with `down` counts a finished build too, which no `look` lists as open: one of two of that name is never taken for the other', () => {
  const things = [['mars:shade_site', 'shade-site', true], ['mars:shade_site', 'shade-site', true], ['mars:deck_bay', 'deck-bay', true]], rows = world(things, 0), metres = (x) => Math.abs(rows.get(x).pos[0] / 1e6);
  const open = seen(rows, Infinity).filter((a) => a.id !== id(100)), all = withTakeDowns(open, rows, { kinds, entryOf, metres }), down = (words, list) => joinNamed(words, list, { nameOf: (x) => rows.get(x)?.name, place: 'down' });
  assert.deepEqual(open.map((a) => a.id).includes(id(100)), false);
  assert.deepEqual(down('shade-site', open), { id: id(101) }, 'without them the far one would be meant');
  assert.equal(down('shade-site', all).code, 'join-which');
  assert.deepEqual(down('shade-site', all).choices.map((c) => /`([^`]+)`$/.exec(c)[1]), [`join ${id(100)} down`, `join ${id(101)} down`]);
  assert.equal(new Set(all.map((a) => a.id)).size, all.length);
});

const names = { 60: 'Ada', 61: 'The Baker', 62: 'An Li' }, nameOf = (k) => names[Number(k.split('-')[1])] ?? null;
const deck = (n, name, m, who = [], more = {}) => ({ id: id(n), word: 'build', members: who.map((w) => ({ body: id(w) })), places: [{ place: 'front', free: 1 }, { place: 'side', free: 4 }], m, build: { assembly: { id: id(n + 100), name } }, ...more });
const pick = (words, open, place) => { const a = joinNamed(words, open, { nameOf, place }); return a.id ? [Number(a.id.split('-')[1]), ...(a.place ? [a.place] : [])] : a.code; };

test('an exact name goes before one that only holds the words, at any distance; two as good are asked about, with a place kept; half a name far off is nothing', () => {
  const roof = deck(701, 'tea deck roof', 5), far = deck(702, 'the tea deck', 60, [60]);
  for (const [words, want] of [['the tea deck', [702]], ['tea deck!', [702]], ['tea deck roof', [701]], ['the roof', [701]], ["Ada's deck", [702]], ['tea deck side', [702, 'side']], ["Ada's deck side", [702, 'side']], ['deck', [701]], ['tea deck\'s build', [702]]]) assert.deepEqual(pick(words, [roof, far]), want, words);
  assert.equal(pick('deck', [deck(701, 'tea deck roof', 900)]), 'join-unknown');
  assert.equal(pick('build', [deck(701, 'tea deck roof', 900)]), 'join-unknown');
  // two called the same near: asked; one near and one far: the one `look` lists; both far: asked
  assert.equal(pick('tea deck', [deck(701, 'the tea deck', 5), deck(702, 'Tea Deck', 30)]), 'join-which');
  assert.deepEqual(pick('tea deck', [deck(701, 'the tea deck', 5), far]), [701]);
  assert.equal(pick('tea deck', [deck(701, 'the tea deck', 90), deck(702, 'the tea deck', 60)]), 'join-which');
  assert.equal(pick('deck', [roof, deck(703, 'sun deck', 7)]), 'join-which');
  // a take-down begins on the whole name of one thing alone, never on half a name, a word for it or who is in it
  for (const words of ['tea', 'deck', 'build', 'the tea deck']) assert.equal(pick(words, [roof], 'down'), 'join-which', words);
  assert.deepEqual(joinNamed('tea', [roof], { nameOf, place: 'down' }).choices, [`"tea deck roof", nobody in it yet, 5 m: \`join ${id(701)} down\``]);
  assert.deepEqual([pick('the tea deck roof', [roof], 'down'), pick('the tea deck', [roof, far], 'down'), pick("Ada's deck", [roof, far], 'down'), pick('boat', [roof], 'down')], [[701], [702], 'join-which', 'join-unknown']);
  const same = joinNamed('tea deck', [deck(701, 'the tea deck', 5), far], { nameOf, place: 'down' });
  assert.deepEqual([same.code, same.choices], ['join-which', [`"the tea deck", nobody in it yet, 5 m: \`join ${id(701)} down\``, `"the tea deck", with Ada, 60 m: \`join ${id(702)} down\``]]);
  const two = joinNamed('tea deck side', [deck(701, 'the tea deck', 5, [60]), deck(702, 'the tea deck', 9)], { nameOf });
  assert.deepEqual(two.choices, [`"the tea deck", with Ada, 5 m: \`join ${id(701)} side\``, `"the tea deck", nobody in it yet, 9 m: \`join ${id(702)} side\``]);
});

test('only a command that is taken is a choice: a piano is offered no take-down, nor a full or an empty build one; where none is taken, the answer is why', () => {
  const rows = world([['eden:piano', 'piano', false], ['mars:shade_site', 'shade-site', true]], 0), metres = (x) => Math.abs(rows.get(x).pos[0] / 1e6);
  const plan = (x, place) => { const p = joinPlan(rows, { activity: x, place }, { served, mine: [me, id(12)], me, at: placer(rows, () => null, entryOf), entryOf, kinds }); return p.code ? p : null; };
  const down = (words) => joinNamed(words, withTakeDowns(seen(rows, Infinity), rows, { kinds, entryOf, metres }), { nameOf: (x) => rows.get(x)?.name, place: 'down', refuses: plan });
  const piano = down('piano');
  assert.deepEqual([piano.code, piano.detail, piano.choices], [plan(id(100), 'down').code, plan(id(100), 'down').detail, undefined]);
  assert.doesNotMatch(piano.detail, / down`/);
  const three = [deck(701, 'tea deck roof', 5), deck(702, 'the tea deck', 9), deck(703, 'tea deck floor', 12)], refuses = (x) => (x === id(702) ? null : { code: 'nothing-to-take-down', detail: `nothing is in ${x}` });
  const some = joinNamed('tea', three, { nameOf, place: 'down', refuses });
  assert.deepEqual([some.code, some.choices], ['join-which', [`"the tea deck", nobody in it yet, 9 m: \`join ${id(702)} down\``]]);
  const which = joinNamed('deck', three, { nameOf, refuses });
  assert.deepEqual([which.choices.length, /^3 open things fit deck, and 1 of them can take you now: which one/.test(which.detail)], [1, true], which.detail);
  const none = joinNamed('tea', [three[0], three[2]], { nameOf, place: 'down', refuses });
  assert.deepEqual(none, { code: 'nothing-to-take-down', detail: `nothing is in ${id(701)}` });
});

test('an article in a Soul\'s name, punctuation and quotes change nothing; other words, and a place it does not have, find nothing', () => {
  const open = [deck(701, 'rack bay', 5, [61]), deck(702, 'O\'Neil\'s "low" deck', 9, [62]), { id: id(703), word: 'carry', crew: true, members: [{ body: id(60) }], places: [{ place: 'back', free: 1 }], m: 12 }];
  for (const [words, n] of [["The Baker's rack", 701], ['the baker', 701], ['rack with the Baker', 701], ['rack bay!', 701], ["An Li's deck", 702], ['An Li', 702], ['o\u2019neil\'s low deck', 702], ["'rack bay'", 701], ["Ada's carry crew", 703], ['carry crew', 703], ["Ada's crew back", 703]]) assert.equal(pick(words, open)[0], n, words);
  for (const words of ['rack bay roof', "Ada's rack", 'boat', '!', '', 'side', "Baker's boat"]) assert.equal(pick(words, open), 'join-unknown', words);
  assert.deepEqual(pick('rack bay', open, 'roof'), [701], 'a place said apart is the plan\'s to answer');
});

test('a name in quotes ends the name: what follows is the place, and it goes with every step', async () => {
  const req = (...words) => { const r = requestOf(['join', ...words], {}); return r.refused ?? [r.req.activity, r.req.place]; };
  assert.deepEqual([req("Ada's rack", 'side'), req('the', 'tea deck', 'side'), req('tea', 'deck', 'side'), req('tea', 'deck', 'any'), req('piano'), req(id(1), 'side'), req("two-floor rack's", 'build', 'side')],
    [["Ada's rack", 'side'], ['the tea deck', 'side'], ['tea deck side', undefined], ['tea deck', 'any'], ['piano', undefined], [id(1), 'side'], ["two-floor rack's build", 'side']]);
  for (const words of [[id(1), 'side', 'now'], []]) assert.equal(req(...words), 'join-usage', `${words}`);
  const sent = [], ask = async (r) => { sent.push(r); return r.step === 'named' ? { ok: true, id: id(9), ...(r.place ? {} : { place: 'side' }) } : { ok: false, code: 'stop' }; };
  await joinSteps(ask, { activity: 'tea deck side' }, async (r) => r);
  await joinSteps(ask, { activity: "Ada's rack", place: 'front' }, async (r) => r);
  const none = await joinSteps(async (r) => { sent.push(r); return r.step === 'named' ? { ok: true, id: id(9), place: null } : { ok: false, code: 'stop' }; }, { activity: "two-floor rack's", place: 'build' }, async (r) => r);
  assert.equal(none.code, 'stop');
  assert.deepEqual(sent, [{ op: 'join', step: 'named', activity: 'tea deck side' }, { op: 'join', step: 'plan', activity: id(9), place: 'side' },
    { op: 'join', step: 'named', activity: "Ada's rack", place: 'front' }, { op: 'join', step: 'plan', activity: id(9), place: 'front' },
    { op: 'join', step: 'named', activity: "two-floor rack's", place: 'build' }, { op: 'join', step: 'plan', activity: id(9) }]);
});
