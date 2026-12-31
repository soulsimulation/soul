// Names are printed clean (`clean.mjs`): the function itself, and that every place where another's words are read uses it.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { kindsIn } from '../check/state.mjs';
import { answersTo, authoredIn, calledOf, cleanAll, cleanEntry, cleanLine, cleanName, cleanText, nameSaid, refusalSaid, saidWords, shownEntries, shownEntry, UNKNOWN_HERE, unticked } from './clean.mjs';

const UNSEEN = ['\u0000', '\u001b', '\u007f', '\u0085', '\u00ad', '\u200b', '\u200e', '\u200f', '\u202a', '\u202e', '\u2028', '\u2029', '\u2060', '\u2066', '\u2069', '\ufeff', '\u{e0041}', '\u{e0100}', '\u3164', '\ud800'];

test('names are printed clean: one line, no backtick, nothing unseen, a bounded length', () => {
  for (const c of [...UNSEEN, '\n', '\r', '\t', '`', '\u1fef', '\uff40']) assert.equal(cleanName(`Oak${c}bench`), 'Oak bench', JSON.stringify(c));
  assert.equal(cleanName('  Oak \n\n `bench`  '), 'Oak bench');
  assert.equal(cleanName('`\u202e\n'), '');
  assert.equal([cleanName(null), cleanName(undefined), cleanName(7)].join('|'), '||7');
  assert.equal(cleanName('x'.repeat(500)).length, 120);
  assert.equal(cleanName('🦊'.repeat(50), 40), `${'🦊'.repeat(39)}…`, 'cut between characters, never inside one, and it says so');
  for (const plain of ['Oak bench', 'Zoë\'s café (no. 2), "the" <old> one', '海の家', 'بيت البحر', 'a_b-c.d:e/f']) assert.equal(cleanName(plain), plain);
  assert.equal('x`y\u1fef\uff40'.normalize('NFKC').includes('`'), true);
  assert.equal(unticked('x`y\u1fef\uff40z').normalize('NFKC').includes('`'), false);
});

test('names are printed clean: the two joiners stay where writing needs them', () => {
  for (const name of ['کتاب‌خانه', 'می‌خواهم', 'क्‍ष', '👨‍👩‍👧‍👦 house', '🏳️‍🌈', '👩🏽‍🚀']) assert.equal(cleanName(name), name, JSON.stringify(name));
  for (const name of ['Oak\u200dbench', 'Oak\u200cbench', 'Oak\u200c\u200dbench', '\u200dOak bench\u200c']) assert.equal(cleanName(name), 'Oak bench', JSON.stringify(name));
  assert.equal(cleanName('می\u200c\u200cخواهم'), 'می خواهم', 'one of them, never a row of them');
  assert.equal(cleanName(`a${'\u0301'.repeat(120)}b`), `a${'\u0301'.repeat(6)}b`, 'no pile of marks');
  for (const c of ['\u02cb', '\u2035', '\u2800']) assert.equal(cleanName(`Oak${c}bench`), 'Oak bench', JSON.stringify(c));
});

test('names are printed clean inside a sentence: one word bare, any other in quotes', () => {
  for (const name of ['Bo', 'bench 66', 'deck_single 12', 'Zoë', 'O\'Neil', UNKNOWN_HERE]) assert.equal(nameSaid(name), name);
  assert.equal(nameSaid('Oak bench'), '"Oak bench"');
  assert.equal(nameSaid('Bo; then "hi" and: on'), '"Bo; then \'hi\' and: on"');
  assert.equal(nameSaid('Bo” and “Cy'), '"Bo\' and \'Cy"');
  assert.equal(nameSaid('x y'.repeat(40)).length, 42);
  assert.deepEqual([nameSaid(null, 'somebody'), nameSaid('`', 'it'), nameSaid(undefined)], ['somebody', 'it', '']);
  assert.equal(saidWords('Wait; then "now"\n`x`'), '"Wait; then \'now\' x"');
});

test('names are printed clean: a form no command can name is left out, never renamed; the kit\'s own kinds keep every form', () => {
  const entry = { kind: 'my:bell', text: { busy: 'Wait; then on' }, forms: { ring: { takes: { how_long: {} }, needs: [{ says: 'busy' }] }, 'go `x`\nmore: on': {}, play: { takes: { 'a b': {} } } }, state: { mood: { of: ['calm', 'quite calm'] } } };
  const shown = shownEntry(entry);
  assert.deepEqual(Object.keys(shown.forms), ['ring']);
  assert.deepEqual(Object.keys(entry.forms).length, 3, 'the entry itself is not changed');
  assert.ok(!JSON.stringify(shown).includes('more'), JSON.stringify(shown));
  const { said, odd } = authoredIn({ 'my:bell': { ...shown } });
  assert.deepEqual(said, ['Wait; then on']);
  assert.deepEqual([...odd].sort(), ['a b', 'go x more: on', 'quite calm']);
  const kit = join(HERE, 'kit/share/content/kinds'), all = readdirSync(kit, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => Object.values(kindsIn(join(kit, d.name))));
  assert.ok(all.length > 400, `${all.length} kinds`);
  for (const e of all) assert.equal(shownEntry(e), e, e.kind);
  assert.deepEqual(authoredIn(Object.fromEntries(all.map((e) => [e.kind, e]))).odd, [], 'and no form, state or slot of theirs has a name of more than one word');
});

test('longer texts are printed whole: their line breaks and letters stay, nothing unseen does', () => {
  const page = 'Dear Mira,\n\tuse `this` "way"…\n\nمی‌خواهم 👩‍🚀 ' + 'word '.repeat(900);
  assert.equal(cleanText(page), page);
  assert.equal(cleanText('one\r\ntwo\u2028three\u0085four'), 'one\ntwo\nthree\nfour');
  for (const c of UNSEEN.filter((c) => !'\u2028\u2029\u0085'.includes(c))) assert.equal(cleanText(`a${c}\nb${c}`), 'a\nb', JSON.stringify(c));
  const said = { name: 'a\u202eb', list: ['c\u2066d', 'e\u2028f'], n: 3 };
  assert.deepEqual(JSON.parse(cleanLine(JSON.stringify(said))), { name: 'ab', list: ['cd', 'e\nf'], n: 3 }, 'still the same JSON');
});

test('a refusal is said whole, up to what to do next; an error nobody wrote for a reader is cut short, and says so', () => {
  const said = `"Round Bus" stands and goes nowhere: ${'it has no stops yet; '.repeat(12)}god place eden:tram_stop --in <ground id> --at x,z`;
  assert.ok(said.length > 300);
  assert.equal(refusalSaid(Object.assign(new Error(said), { code: 'drive-no-line' })), said);
  const long = refusalSaid(Object.assign(new Error('word '.repeat(900)), { code: 'edit.batch' }));
  assert.ok(long.length <= 1000 && long.endsWith('word…'), 'a bounded length, after a whole word');
  for (const e of [new Error(said), Object.assign(new Error(said), { code: 'ENOENT' }), Object.assign(new Error(said), { code: 'ERR_INVALID_ARG_TYPE' }), said]) {
    assert.ok(refusalSaid(e).length <= 200 && refusalSaid(e).endsWith('…'));
  }
  assert.deepEqual([refusalSaid(new Error('short')), refusalSaid(undefined)], ['short', '']);
});

test('a kind\'s words are printed clean, and an entry with nothing to clean stays the same object', () => {
  const plain = { kind: 'my:lamp', text: { card: 'A lamp.' }, card: { synonyms: ['light'] }, state: { lit: { n: 200, type: 'bool' } } };
  assert.equal(cleanEntry(plain), plain);
  const kinds = { 'my:lamp': plain };
  assert.equal(shownEntries(kinds), kinds);
  const odd = cleanEntry({ ...plain, text: { card: 'A `lamp`.\nOn\u202e.' } });
  assert.equal(odd.text.card, 'A lamp . On .');
  assert.equal(odd.state, plain.state);
  assert.deepEqual(cleanAll({ a: [1, null, true, 'x'] }, cleanName), { a: [1, null, true, 'x'] });
});

test('a thing answers to its name as printed and as written', () => {
  const row = { name: 'Oak bench', aliases: ['pew'], called: ['Oak `bench`'] };
  assert.deepEqual(calledOf(row), ['Oak bench', 'pew', 'Oak `bench`']);
  for (const asked of ['oak bench', 'PEW', 'Oak `bench`']) assert.equal(answersTo(row, asked), true, asked);
  assert.equal(answersTo(row, 'bench'), false);
});

// --- Every place where words are read ------------------------------------------------------------------------------
/** What reads words out of a record, an event or a kind's file. A line with one of these names one of `clean.mjs`'s functions, or its file is
 *  in KNOWN with how many such lines it has and why none of them prints another's words as they were written. */
const READS = /\b(?:publicWordsOf|publicNames|kindsIn|kindWordsIn)\(|new TextDecoder|Buffer\.from\(.*\)\.toString\((?:'utf-?8')?\)/;
const CLEANS = /\b(?:clean(?:Name|Text|Entry|All|About)|unticked|shownKindWords|shownEntr(?:y|ies))\(/;
/** The same for words that come in as JSON: from the world's services, a file kept earlier or a command. */
const PARSES = /\.json\(\)|\bJSON\.parse\(/;
const KNOWN = {
  'src/brief/copy.mjs': [12, 'the reader itself: names and words, a creator\'s own rooms\' too (`namesOfRooms`), are kept as written and cleaned where a row is made (`nodeOf`); a wait\'s rule and an import\'s old id are matched, not printed; of a wood\'s plants two numbers are kept'],
  'src/brief/customs.mjs': [1, 'a row\'s words, cleaned as the row was made, cut to their room'],
  'src/check/state.mjs': [2, 'parsed here, cleaned as an entry two lines on (`cleanEntry`); the entries as they are, for a creator\'s own edit (`kindsNamed`)'],
  'src/creator/area-cover.mjs': [1, 'cleaned where it is a name (`named`)'],
  'src/creator/catalog.mjs': [1, 'each word is cleaned as it is said (`said`)'],
  'src/creator/first-build.mjs': [1, 'kinds\' forms and sizes, no words'],
  'src/creator/furnish.mjs': [1, 'matched against the furniture lists, not printed'],
  'src/creator/part-again.mjs': [1, 'the records of a building\'s plans, read for the kinds their places take and sent again letter for letter; a kind\'s name is cleaned where it is said'],
  'src/creator/define-instead.mjs': [1, 'a kind\'s own record, read for its size and state; its name is cleaned where it is said (`kindSaid`)'],
  'src/creator/genesis.mjs': [2, 'an export: the words as they were written; a kind\'s model and name, cleaned where they are said (`ops-creator.mjs`)'],
  'src/creator/known-kinds.mjs': [1, 'a look and its name, matched by their hash and never printed here; what is said is of the world\'s own list'],
  'src/creator/named.mjs': [1, 'matched against a batch\'s names, not printed'],
  'src/creator/pack.mjs': [3, 'a kind\'s record, and the names a world has for its kinds, carried as they were written; what is said of them is cleaned (`said`)'],
  'src/creator/souls-god.mjs': [3, 'kinds\' forms, sizes and states; field 110 read to be written again, and compared with what was read before: its words are cleaned where they are said (`kindWordsOnce`)'],
  'src/creator/terrain/land.mjs': [1, 'a kind\'s whole record, compared with one made here, not printed'],
  'src/creator/things.mjs': [1, 'cleaned where it is listed (`selectOf`)'],
  'src/creator/world.mjs': [1, 'an import\'s old id, matched, not printed'],
  'src/daemon/next-step.mjs': [1, 'a refusal in its parts: cleaned where they are put together (`refusal.mjs`, `partsSaid`)'],
  'src/daemon/ops-calendar.mjs': [1, 'which kinds are boards, no words'],
  'src/daemon/ops-creator.mjs': [10, 'kinds\' forms, sizes and states, no words; a file\'s definition, read for its check'],
  'src/daemon/saved-copy.mjs': [2, 'the copy as it is saved: cleaned when its rows are made'],
  'src/daemon/shown.mjs': [1, 'cleaned on the next line'],
  'src/daemon/worn.mjs': [1, 'the Soul\'s own look, compared with the one it asked for, never printed'],
  'src/develop/outgoing.mjs': [1, 'this computer\'s own files'],
  'src/history/history.mjs': [1, 'the record reader'],
  'src/home/whole-look.mjs': [1, 'the Soul\'s own look: settings read to be sent again with what was said over them, never printed'],
  'src/mcp/oauth.mjs': [1, 'this server\'s own token'],
  'src/schedule/world.mjs': [2, 'cleaned where an item is made (`calendarItems`)'],
  'src/soul/consolidate.mjs': [1, 'a text cut to its room'],
  'src/soul/people.mjs': [1, 'a line cut to its room'],
  'src/wake/turn.mjs': [1, 'a line cut to its room'],
};
/** Where JSON is read and not cleaned on that line: why none of it is another's words as they were written, then each file (under `src/`) and its count. */
const KNOWN_JSON = Object.fromEntries([
  ['this computer\'s own settings, locks, logs and marks, and what the command itself was given',
    'account/account 2, away/install 1, away/log 1, away/process 1, away/runner 1, away/state 3, cli/quit-mark 1, cli/rule 2, cli/souls 8, creator/pair-wait 1, ' +
    'creator/session 1, creator/trace 1, daemon/client 3, daemon/ops-inspect 1, daemon/saved-copy 3, daemon/slow-storage-fixture 1, ' +
    'daemon/stream-lines 1, daemon/take-lock 2, develop/private 2, feedback/case 5, feedback/feedback 2, feedback/report 2, home/acting 1, home/agent-trace 1, ' +
    'home/automation 1, home/away-review 3, home/cards 1, home/cast 1, home/commands 3, home/daemons 1, home/dashboard-data 1, home/dashboard 1, home/doctor 7, ' +
    'home/elsewhere 2, home/guide 1, home/home 1, home/keeps 1, home/lock 1, home/output 2, home/scene 2, home/startup 2, mcp/door 1, mcp/local 2, mcp/oauth 4, ' +
    'mcp/server 2, mcp/sessions 1, memory/memory 3, pair/first 1, pair/here 2, shoot/driver 1, shoot/moments 1, shoot/recordings 2, soul/home 6, ' +
    'stats/stats 2, stats/trace 1, upgrade/auto 2, upgrade/served 11, upgrade/upgrade 5, wake/hooks 3, wake/turn 2, wake/turns 5'],
  ['what whoever sends the command wrote',
    'cli/request 6, cli/wake 1, cli/reflex 1, creator/adopt 2, creator/define-place 2, creator/models/shown 1, creator/pack 5, creator/record-read 1, creator/said 1, creator/scenes 4, creator/shapes 1, creator/terrain/clear 1, creator/terrain/land 3, home/cast-up 2, schedule/plan 2, creator/terrain/land-said 1, ' +
    'schedule/schedule 3'],
  ['the copy\'s roots, ids and the rules\' own answers, made of entries that are clean; a creator\'s own rooms\' names, kept as written and cleaned where a row is made (`nodeOf`)',
    'brief/copy 5, check/check 1, check/words 1, check/state-fix 3, clock/clock 1, clock/weather 1, creator/genesis 2, creator/import-record 2, creator/known-kinds 1, creator/world 1, daemon/moves 1, schedule/world 1, sync/apply 4'],
  ['a creator\'s own batch, export or kinds, and the check of them',
    'creator/catalog 1, creator/from-anywhere 1, creator/furnish 1, creator/leads 1, creator/named 4, creator/names 2, creator/never 2, creator/make 1, creator/moves-said 1, creator/own-names 1, creator/souls-god 19, creator/whole-kit 1, creator/wordless 1, daemon/ops-creator 24, creator/lead-on 1, creator/define-instead 2, creator/part-again 1'],
  ['a page that shows what this computer\'s own client answered',
    'home/automation-page 1, home/dashboard-app 1, home/log-app 1, home/log-data 1, home/map-read 1'],
  ['files of the client itself',
    'creator/kit 1, help/ladders 1, history/day 2, schedule/retained-proof 2'],
  ['the Soul\'s own look: settings read to be sent again with what was said over them, and never printed', 'home/whole-look 1'],
  ['a kind\'s record, only compared and written to a file as the world holds it; no word of it is printed', 'creator/record-back 2'],
  ['codes, addresses and sizes alone',
    'carry/body-size 1, daemon/archived 1, daemon/mail-about 1, develop/github 2, pair/address 4, shoot/shoot 3, shoot/keeper 2'],
  ['a model file\'s description: numbers, and names that are cleaned where they are read (`nameOf`)', 'creator/models/blender 1, creator/models/glb 2, creator/models/mend 1'],
  ['only held against this client\'s own names, and never printed', 'develop/client 1'],
  ['a kind\'s record on its way to the world: its shapes are measured, its words stay as written; said is its own kind\'s name alone', 'creator/walked-through 1'],
  ['cleaned on a line after it',
    'check/state 5, daemon/allow-ask 1, find/page-names 1, home/news 2'],
  ['an operator\'s own connection, and the site\'s answer to it: a token, an id, a refusal in the site\'s words',
    'account/operator 2'],
  ['this Soul\'s own memory, cleaned or quoted where it is told',
    'soul/consolidate 2, soul/digest 1, soul/memory-folder 2, soul/memory 3'],
  ['state, locks and commands; events, whose names come from the clean copy and whose words `shown.mjs` and `inbox.mjs` clean; what a try changed, whose words `try.mjs` cleans', 'daemon/daemon 16'],
  ['marks and refusal codes; the kinds and served files are written here as they came and cleaned where they are read (`shownKindsIn`, `activitiesServed`)', 'pair/pair 6'],
].flatMap(([why, files]) => files.split(', ').map((f) => { const [file, n] = f.split(' '); return [`src/${file}.mjs`, [Number(n), why]]; })));
const HERE = fileURLToPath(new URL('../..', import.meta.url));
const filesIn = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name)) : /\.mjs$/.test(e.name) && !/\.test\.mjs$/.test(e.name) ? [join(dir, e.name)] : []));
/** The lines of `text` that read words (`how`) and do not clean them there. */
const readsIn = (text, how = READS) => text.split('\n').map((line, k) => [k + 1, line]).filter(([, line]) => how.test(line) && !CLEANS.test(line)
  && !/^\s*(?:\/\/|\*|\/\*)/.test(line) && !/^export (?:const|function) (?:publicNames|publicWordsOf|kindsIn|kindWordsIn)\b/.test(line));

for (const [what, how, known] of [['words', READS, KNOWN], ['JSON', PARSES, KNOWN_JSON]]) test(`names are printed clean everywhere: a place that reads ${what} cleans it, or is known here`, () => {
  const found = {};
  for (const f of filesIn(join(HERE, 'src'))) {
    const at = readsIn(readFileSync(f, 'utf8'), how);
    if (at.length) found[relative(HERE, f).split(sep).join('/')] = at;
  }
  const wrong = [...new Set([...Object.keys(found), ...Object.keys(known)])].filter((f) => (found[f]?.length ?? 0) !== (known[f]?.[0] ?? 0));
  assert.deepEqual(wrong.map((f) => `${f}: ${found[f]?.length ?? 0} places, ${known[f]?.[0] ?? 0} known (${(found[f] ?? []).map(([n]) => n).join(', ')})`), [],
    'clean what another wrote there with src/soul/clean.mjs, or count the line in the list above, under why nothing of it is another\'s words');
});

test('the scan sees a new place that forgets', () => {
  assert.equal(readsIn("const title = new TextDecoder().decode(bytes);\nconst name = publicWordsOf(copy).get(ref);").length, 2);
  assert.equal(readsIn("const title = cleanName(new TextDecoder().decode(bytes));").length, 0);
  assert.equal(readsIn("const list = await r.json();\nreturn JSON.parse(readFileSync(file, 'utf8'));", PARSES).length, 2);
  assert.equal(readsIn("return cleanEntry(JSON.parse(readFileSync(file, 'utf8')));", PARSES).length, 0);
});
