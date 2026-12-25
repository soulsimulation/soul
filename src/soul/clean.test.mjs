// Names are printed clean (`clean.mjs`): the function itself, and that every place where another's words are read uses it.
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { answersTo, calledOf, cleanAll, cleanEntries, cleanEntry, cleanLine, cleanName, cleanText, unticked } from './clean.mjs';

const UNSEEN = ['\u0000', '\u001b', '\u007f', '\u0085', '\u00ad', '\u200b', '\u200e', '\u200f', '\u202a', '\u202e', '\u2028', '\u2029', '\u2060', '\u2066', '\u2069', '\ufeff', '\u{e0041}', '\u{e0100}', '\u3164', '\ud800'];

test('names are printed clean: one line, no backtick, nothing unseen, a bounded length', () => {
  for (const c of [...UNSEEN, '\n', '\r', '\t', '`', '\u1fef', '\uff40']) assert.equal(cleanName(`Oak${c}bench`), 'Oak bench', JSON.stringify(c));
  assert.equal(cleanName('  Oak \n\n `bench`  '), 'Oak bench');
  assert.equal(cleanName('`\u202e\n'), '');
  assert.equal([cleanName(null), cleanName(undefined), cleanName(7)].join('|'), '||7');
  assert.equal(cleanName('x'.repeat(500)).length, 120);
  assert.equal(cleanName('🦊'.repeat(50), 40), '🦊'.repeat(40), 'cut between characters, never inside one');
  for (const plain of ['Oak bench', 'Zoë\'s café (no. 2), "the" <old> one', '海の家', 'بيت البحر', 'a_b-c.d:e/f']) assert.equal(cleanName(plain), plain);
  assert.equal('x`y\u1fef\uff40'.normalize('NFKC').includes('`'), true);
  assert.equal(unticked('x`y\u1fef\uff40z').normalize('NFKC').includes('`'), false);
});

test('longer texts are printed whole: their line breaks and letters stay, nothing unseen does', () => {
  const page = 'Dear Mira,\n\tuse `this` "way"…\n\nمی‌خواهم 👩‍🚀 ' + 'word '.repeat(900);
  assert.equal(cleanText(page), page);
  assert.equal(cleanText('one\r\ntwo\u2028three\u0085four'), 'one\ntwo\nthree\nfour');
  for (const c of UNSEEN.filter((c) => !'\u2028\u2029\u0085'.includes(c))) assert.equal(cleanText(`a${c}\nb${c}`), 'a\nb', JSON.stringify(c));
  const said = { name: 'a\u202eb', list: ['c\u2066d', 'e\u2028f'], n: 3 };
  assert.deepEqual(JSON.parse(cleanLine(JSON.stringify(said))), { name: 'ab', list: ['cd', 'e\nf'], n: 3 }, 'still the same JSON');
});

test('a kind\'s words are printed clean, and an entry with nothing to clean stays the same object', () => {
  const plain = { kind: 'my:lamp', text: { card: 'A lamp.' }, card: { synonyms: ['light'] }, state: { lit: { n: 200, type: 'bool' } } };
  assert.equal(cleanEntry(plain), plain);
  const kinds = { 'my:lamp': plain };
  assert.equal(cleanEntries(kinds), kinds);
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
const CLEANS = /\b(?:clean(?:Name|Text|Entry|Entries|All|About)|unticked|shownKindWords)\(/;
const KNOWN = {
  'src/brief/copy.mjs': [9, 'the reader itself: names and words are kept as written and cleaned where a row is made (`nodeOf`); a wait\'s rule and an import\'s old id are matched, not printed'],
  'src/check/state.mjs': [1, 'parsed here, cleaned as an entry two lines on (`cleanEntry`)'],
  'src/creator/area-cover.mjs': [1, 'cleaned where it is a name (`named`)'],
  'src/creator/catalog.mjs': [1, 'each word is cleaned as it is said (`said`)'],
  'src/creator/first-build.mjs': [1, 'kinds\' forms and sizes, no words'],
  'src/creator/furnish.mjs': [1, 'matched against the furniture lists, not printed'],
  'src/creator/genesis.mjs': [1, 'an export: the words as they were written'],
  'src/creator/named.mjs': [1, 'matched against a batch\'s names, not printed'],
  'src/creator/souls-god.mjs': [12, 'kinds\' forms, sizes and states; field 110 read to be written again'],
  'src/creator/things.mjs': [1, 'cleaned where it is listed (`selectOf`)'],
  'src/creator/world.mjs': [1, 'an import\'s old id, matched, not printed'],
  'src/daemon/ops-calendar.mjs': [1, 'which kinds are boards, no words'],
  'src/daemon/ops-creator.mjs': [7, 'kinds\' forms, sizes and states, no words'],
  'src/daemon/saved-copy.mjs': [2, 'the copy as it is saved: cleaned when its rows are made'],
  'src/daemon/shown.mjs': [1, 'cleaned on the next line'],
  'src/develop/outgoing.mjs': [1, 'this computer\'s own files'],
  'src/history/history.mjs': [1, 'the record reader'],
  'src/mcp/oauth.mjs': [1, 'this server\'s own token'],
  'src/schedule/world.mjs': [2, 'cleaned where an item is made (`calendarItems`)'],
  'src/soul/consolidate.mjs': [1, 'a text cut to its room'],
  'src/soul/people.mjs': [1, 'a line cut to its room'],
  'src/wake/turn.mjs': [1, 'a line cut to its room'],
};
const HERE = fileURLToPath(new URL('../..', import.meta.url));
const filesIn = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesIn(join(dir, e.name)) : /\.mjs$/.test(e.name) && !/\.test\.mjs$/.test(e.name) ? [join(dir, e.name)] : []));
/** The lines of `text` that read words and do not clean them there. */
const readsIn = (text) => text.split('\n').map((line, k) => [k + 1, line]).filter(([, line]) => READS.test(line) && !CLEANS.test(line)
  && !/^\s*(?:\/\/|\*|\/\*)/.test(line) && !/^export (?:const|function) (?:publicNames|publicWordsOf|kindsIn|kindWordsIn)\b/.test(line));

test('names are printed clean everywhere: a place that reads words cleans them, or is known here', () => {
  const found = {};
  for (const f of filesIn(join(HERE, 'src'))) {
    const at = readsIn(readFileSync(f, 'utf8'));
    if (at.length) found[relative(HERE, f).split(sep).join('/')] = at;
  }
  const wrong = [...new Set([...Object.keys(found), ...Object.keys(KNOWN)])].filter((f) => (found[f]?.length ?? 0) !== (KNOWN[f]?.[0] ?? 0));
  assert.deepEqual(wrong.map((f) => `${f}: ${found[f]?.length ?? 0} places, ${KNOWN[f]?.[0] ?? 0} known (${(found[f] ?? []).map(([n]) => n).join(', ')})`), [],
    'clean the words there with src/soul/clean.mjs, or say in KNOWN why nothing of them is printed');
  // the scan sees a new place that forgets
  assert.equal(readsIn("const title = new TextDecoder().decode(bytes);\nconst name = publicWordsOf(copy).get(ref);").length, 2);
  assert.equal(readsIn("const title = cleanName(new TextDecoder().decode(bytes));").length, 0);
});
