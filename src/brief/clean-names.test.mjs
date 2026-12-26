// Names are printed clean in every answer read from the copy (`../soul/clean.mjs`), the words the world holds are never changed, and a thing is
// still chosen by the name as it was written. The copy here is one a client saved before: the words in it stand as they came.
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { byName } from '../carry/carry.mjs';
import { aboardWords, offWords } from '../check/aboard.mjs';
import { definedIn, kindsHeld } from '../check/state.mjs';
import { needsAnId, notOffered } from '../check/wrong-form.mjs';
import { areaNamed } from '../creator/things.mjs';
import { exportOf, importOf } from '../creator/genesis.mjs';
import { browse } from '../daemon/browse.mjs';
import { KeptInbox, lineKey } from '../daemon/inbox.mjs';
import { catalog, context, query } from '../daemon/reads.mjs';
import { shownState } from '../daemon/shown.mjs';
import { find } from '../find/find.mjs';
import { withPageNames } from '../find/page-names.mjs';
import { encode } from '../history/day.mjs';
import { history, memoryLines } from '../history/history.mjs';
import { keptWords } from '../history/kept.mjs';
import { namedWord } from '../together/gathering.mjs';
import { calendarItems, endedWords } from '../schedule/world.mjs';
import { invitationWords } from '../schedule/invites.mjs';
import { calledOf, cleanName } from '../soul/clean.mjs';
import { buildBrief } from '../soul/brief.mjs';
import { holdersText, placesText, talkText, thingName, usesText } from '../together/join.mjs';
import { brief } from './brief.mjs';
import { publicWordsOf, recordsOf, rowsOf } from './copy.mjs';

const TICK = '`';
/** One odd name for each place words can stand; `n` tells where one that comes through came from. */
const odd = (n) => `Odd${n} ${TICK}oak wave${TICK};\u2028then\u202e \u001b[2J\u200bdone`;
const plain = (n) => `Odd${n} oak wave ; then [2J done`;
const S = new Uint8Array(16).fill(9), id = (n) => [S, n], text = (n) => `${'09'.repeat(16)}-${n}`;
const own = { format: 'souls-entry/1', kind: 'mine:lamp', card: { name: 'lamp', text: 'card', synonyms: ['glow'] }, state: { note: { n: 210, type: 'text' } }, forms: {},
  text: { lamp: odd('kind'), card: odd('card'), glow: odd('synonym') } };
const entry = { format: 'souls-entry/1', kind: 'eden:calendar_entry', card: { category: 'calendar' }, state: { words: { n: 200, type: 'text' }, start: { n: 201, type: 'instant' }, end: { n: 202, type: 'instant' } }, links: { poster: {}, interested: {}, place: {}, part_of: {} } };

const said = new Map();
const words = (n, w) => { said.set(text(n), w); return new Map([[21, id(n)]]); };
function copyOf(nodes) {
  const store = new Map(), hashOf = new Map();
  for (const x of [...nodes].reverse()) {
    const m = new Map([[1, id(x.n)], [2, x.kind]]);
    if (x.parent) m.set(3, id(x.parent));
    m.set(5, new Map([[1, 1]]));
    m.set(6, new Map(x.fields ?? []));
    m.set(7, new Map([[2, [x.n * 1000, 0, 0]], [3, [2 ** 30, 0, 0, 0]]]));
    if (x.links) m.set(9, x.links.map(([ty, a, b], k) => [id(900 + x.n * 10 + k), new Map([[1, ty], [2, [id(a), id(b)]]])]));
    m.set(10, nodes.filter((c) => c.parent === x.n).map((c) => Buffer.from(hashOf.get(c.n), 'hex')));
    const bytes = encode(m), h = createHash('sha256').update(bytes).digest('hex');
    store.set(h, bytes); hashOf.set(x.n, h);
  }
  const copy = { roots: () => JSON.stringify({ root: hashOf.get(nodes[0].n) }), record: (h) => store.get(h) ?? null };
  for (const [ref, w] of said) publicWordsOf(copy).set(ref, w);
  return copy;
}
const AREA = [[0, 0], [9000, 0], [9000, 9000], [0, 9000]];
const LONG = `First line ${TICK}x${TICK}\nsecond\u202e line\n${'and on '.repeat(60)}`.trim();
const copy = copyOf([
  { n: 1, kind: 'souls:world', fields: [[4, words(1001, 'World')], [110, words(1110, `eden:bench = ${odd('kindword')}, pew`)]] },
  { n: 2, kind: 'eden:place', parent: 1, fields: [[4, words(1002, odd('place'))], [11, AREA]] },
  { n: 3, kind: 'eden:bench', parent: 2, fields: [[4, words(1003, odd('title'))], [101, words(1103, `${odd('alias')}\npew`)], [106, words(1206, `${odd('what')}\nsecond line`)], [109, words(1209, odd('use'))]] },
  { n: 4, kind: 'eden:sign', parent: 2, fields: [[30, words(1004, odd('sign'))]] },
  { n: 5, kind: 'mine:lamp', parent: 2, fields: [[210, words(1210, LONG)]] },
  { n: 6, kind: 'eden:bench', parent: 2 },
  { n: 10, kind: 'souls:body', parent: 2, fields: [[30, words(1010, odd('soul'))], [31, words(1031, odd('line'))]], links: [['souls:body-of', 10, 100]] },
  { n: 11, kind: 'souls:body', parent: 2, fields: [[30, words(1011, 'Ivy')]], links: [['souls:body-of', 11, 101]] },
  { n: 20, kind: 'eden:calendar_entry', parent: 2, fields: [[200, words(1200, odd('event'))], [201, 1_000_000], [202, 2_000_000]], links: [['eden:poster', 100, 20], ['eden:place', 20, 2]] },
  { n: 30, kind: 'souls:kind', parent: 1, fields: [[1, 'mine:lamp@aa'], [2, Buffer.from(JSON.stringify(own))]] },
]);
const rows = rowsOf(copy), kinds = { ...definedIn(copy), [entry.kind]: entry }, bench = rows.get(text(3)), me = text(11);

const UNSEEN = /[\p{Cf}\p{Zl}\p{Zp}\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u;
/** Every string in `v`, keys too. */
const stringsIn = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...stringsIn(x)]) : []);
/** No unseen character anywhere, and none of an odd name's backticks. */
function clean(answer, where) {
  for (const s of stringsIn(JSON.parse(JSON.stringify(answer ?? null)))) {
    assert.ok(!UNSEEN.test(s), `${where}: ${JSON.stringify(s)}`);
    assert.ok(!/`oak wave`/.test(s), `${where}: ${JSON.stringify(s)}`);
  }
}

test('names are printed clean on every row, and the words the world holds stay as they were written', () => {
  assert.equal(bench.name, plain('title'));
  assert.deepEqual(bench.aliases, [plain('alias'), 'pew']);
  assert.deepEqual(bench.uses, [plain('use')]);
  assert.equal(bench.what, 'Oddwhat oak wave ;\nthen [2Jdone\nsecond line', 'a description keeps its lines');
  assert.equal(rows.get(text(2)).name, plain('place'));
  assert.deepEqual(bench.path, ['World', plain('place')]);
  assert.equal(rows.get(text(4)).name, plain('sign'));
  assert.equal(rows.get(text(10)).name, plain('soul'));
  assert.deepEqual([...rows.get(text(1)).kindWords.values()], [[plain('kindword'), 'pew']]);
  assert.equal(rows.get(text(6)).name, 'bench 6');
  for (const r of rows.values()) clean({ ...r, up: r.up }, r.id);
  assert.ok(rows.get(text(5)).words[210].startsWith('First line `x`\nsecond line\nand on'), 'longer words stay whole, as words');
  assert.equal(rows.get(text(5)).words[210].length, LONG.length - 1);
  assert.equal(bench.wordsWritten[4], odd('title'), 'as written, for the edit that writes them again');
  assert.equal(publicWordsOf(copy).get(text(1003)), odd('title'));
  assert.equal([...recordsOf(copy)].length, rows.size);
});

test('names are printed clean in every answer read from the copy', () => {
  const items = calendarItems(copy, kinds);
  assert.deepEqual(items.map((i) => i.words), [plain('event')]);
  const paged = withPageNames(rows, new Map([['none', 'x']])), now = 1_800_000_000_000;
  const answers = {
    'find by words': find(rows, 'wave', { kinds, limit: 20 }), 'find by a name as written': find(rows, odd('title'), { kinds, limit: 20 }), 'find nothing': find(rows, 'zebra', { kinds }),
    browse: browse(paged, null, { all: true }), 'browse a thing': browse(rows, text(2)), context: context(rows, '', { kinds: true }), 'context by words': context(rows, 'odd'),
    catalog: catalog(rows, kindsHeld('/nowhere', copy), { me }), query: query(rows, [{ find: 'wave' }, { near: me }], { me, kinds }),
    look: brief(rows, { me, now, version: 'v' }),
    state: shownState(rows.get(text(4)), { state: { words: { n: 30, type: 'text' } } }, { words: '1' }, rows).linked,
    'ended': endedWords({ title: items[0].words, ended_at: '18:52' }), 'invitation': invitationWords({ ...items[0], id: 'e' }),
    'use line': usesText([{ name: thingName(rows, bench), act: 'act sit:3' }]), 'talk line': talkText([rows.get(text(10)).name]),
    'kind in words': [thingName(rows, rows.get(text(6))), thingName(rows, rows.get(text(5)), kinds['mine:lamp'])],
    memory: memoryLines([{ value: { type: 'meet', at: '2026-01-01T00:00:00Z', person: { id: 'p', name: odd('met') } } }, { value: { type: 'speech', at: '2026-01-01T00:00:00Z', personId: 'p', text: 'hi' } }], { by: 'soul', id: 'p', me, nameOf: () => plain('met') }),
    brief: buildBrief({ people: [{ name: odd('person'), met: 1, last: { world: 'w', worldDay: 1, place: odd('where') } }], place: { name: odd('here'), visits: 1 } }),
  };
  for (const [where, a] of Object.entries(answers)) { assert.ok(a !== undefined && a !== null, where); clean(a, where); }
  assert.ok(JSON.stringify(answers['find by words']).includes(plain('title')), 'and they are there');
  assert.equal(answers['use line'], `here to use: "${plain('title').slice(0, 39).trim()}${plain('title').length > 40 ? '…' : ''}": ${TICK}act sit:3${TICK}`, 'at most 40 characters inside a sentence');
});

/** `line` with each name in quotes taken out: what is left is this client's own words. */
const bare = (line) => String(line).replace(/"[^"]*"/g, '""');
test('names are printed clean inside a sentence: one of several words stands in quotes, so it is plain where it ends', async () => {
  const name = 'the old gate; then wave', named = new Map([...rows, [text(3), { ...bench, name }]]), t = '2026-01-01T00:00:00Z';
  const ctx = { rows: named, kinds: {}, me: { id: me }, findOne: () => ({ found: [], near: [{ name }] }) }, line = { name, line: true };
  const off = notOffered('juggle', text(3), ctx), lines = {
    places: placesText([{ role: 'cook', most: 1, held: [name, 'Ivy'] }], text(3)), talk: talkText([name, 'Ivy']),
    'what it holds': holdersText({ roles: [{ role: 'player', held: ['p'] }], gear: { p: { at: name, holding: [name, 'cup 1'] } } }, () => 'Ivy').join('; '),
    'its own name': namedWord('party', { titled: true, name: 'the old gate"; then wave' }), 'found in it': find([{ id: 'b', name: 'bench 4', kind: 'eden:bench', up: [{ id: 'g', name }] }], 'bench gate').found[0]?.why.join('; '),
    nearest: find(new Map([[text(3), { ...bench, name: 'old gate; then wave', aliases: [], uses: [] }]]), 'old barn').note,
    'an act not offered': off.message, 'an act by words': needsAnId('walk', 'pond', ctx).message, 'the acts of several': needsAnId('walk', 'pond', ctx, [{ id: text(3), name, metres: 3 }, { id: text(4), name, metres: 5 }]).message,
    'the act of one': needsAnId('walk', 'pond', ctx, [{ id: text(3), name }]).message,
    'at a stop': aboardWords({ ...line, atStop: true, stop: name, takesOffInS: 5, next: { stop: name, inS: 9 } }), 'under way': aboardWords({ ...line, next: { stop: name, inS: null } }),
    'off it': offWords({ ...line, atStop: true, stop: name, takesOffInS: 5, next: { stop: name } }), 'off on its way': offWords({ ...line, next: { stop: name } }),
    met: memoryLines([{ value: { type: 'meet', at: t, person: { id: 'p', name } } }], { by: 'soul', id: 'p', me })[0],
    heard: memoryLines([{ value: { type: 'speech', at: t, personId: 'p', text: 'hi' } }], { by: 'soul', id: 'p', me, nameOf: () => name })[0],
    arrived: memoryLines([{ value: { type: 'arrival', at: t, placeId: 'q' } }], { by: 'place', id: 'q', me, nameOf: () => name })[0],
    kept: keptWords({ things: [{ did: 'placed', id: text(4), kind: 'eden:sign', in: text(3), in_kind: 'eden:bench' }] }, named),
  };
  for (const [where, l] of Object.entries(lines)) {
    assert.ok(/gate'?; then wave/.test(l), `${where}: ${l}`);
    assert.ok(!/gate|wave/.test(bare(l)), `${where}: ${l}`);
  }
  assert.equal(off.try?.name ?? name, name, 'a field that holds only the name has it as it is');
  assert.equal((await history({ by: 'thing', id: text(3) }, { get: async () => null, rows: named })).about, name);
});

test('a thing is chosen by its name as printed and as written', () => {
  const only = new Map([...rows].filter(([k]) => k !== text(6)));
  for (const asked of [plain('title'), odd('title'), plain('alias'), odd('alias')]) assert.equal(byName({ thing: asked }, only).thing, text(3), JSON.stringify(asked));
  assert.equal(find(rows, odd('title'), { kinds }).found[0].id, text(3));
  const { nodes } = exportOf(copy), names = new Map([...rows.values()].map((r) => [r.id, calledOf(r)]));
  for (const asked of [plain('place'), odd('place')]) { const a = areaNamed(nodes, names, asked); assert.deepEqual([a.ok, a.ids, a.name], [true, [text(2)], plain('place')], JSON.stringify(a)); }
});

test('an export and an import give the words back byte for byte', () => {
  const file = JSON.parse(JSON.stringify({ format: 'souls-genesis/1', ...exportOf(copy, { world: 'a', at: 1 }) }));
  assert.equal(Object.values(file.words).includes(odd('title')), true, JSON.stringify(Object.values(file.words)).slice(0, 300));
  for (const w of said.values()) if (![odd('soul'), odd('line'), 'Ivy'].includes(w)) assert.ok(Object.values(file.words).includes(w), JSON.stringify(w));
  const plan = importOf(file, { nodes: [{ id: 'g', parent: null, kind: 'souls:world' }], words: {} });
  assert.equal(typeof plan, 'object');
});

test('words kept on disk before are printed clean too', () => {
  const state = { inbox: { items: [{ id: '1', kind: 'whisper', speaker: 'a.1', words: 'hello\u202e there\u2028you', saidAt: Date.now(), untrusted: true }], seen: [], lossIds: [], losses: { overflow: 0, expired: 0 }, localLosses: { overflow: 0, expired: 0 }, coverage: { complete: true } } };
  const inbox = new KeptInbox({ state, save: () => {}, wake: () => {} });
  assert.equal(inbox.data.items[0].words, 'hello there\nyou');
  assert.equal(lineKey('a.1', 5, 'hello\u202e there'), lineKey('a-1', 5, 'hello there'), 'the live and the kept copy of one line are still one');
  assert.equal(cleanName(odd('x')), plain('x'));
});
