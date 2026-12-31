// #6449: a world's own words for a library kind (field 110 on its root): the creator's `kind-words`, the copy's
// reading of the field and `find`'s reading of it as the kind's own card synonyms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KIND_WORDS_BYTES, KIND_WORDS_MOST, kindWordsOf, kindWordsText, requestOf, runCustoms, runKindWords, runLayer } from './souls-god.mjs';
import { F_KIND_WORDS, kindWordsIn } from '../brief/copy.mjs';
import { find, keptWorldWords, withWorldWords } from '../find/find.mjs';

test('kind-words: the request its words make, and a ninth word on a kind refused with the limit (A4)', () => {
  assert.deepEqual(requestOf(['kind-words', 'eden:bench', '--alias', 'pew', '--alias', ' settle ']).kindWords, { kind: 'eden:bench', words: ['pew', 'settle'] });
  assert.deepEqual(requestOf(['kind-words', 'eden:bench', '--clear']).kindWords, { kind: 'eden:bench', words: [] });
  for (const bad of [['eden:bench'], ['bench', '--alias', 'pew'], ['eden:bench', '--clear', '--alias', 'pew'], ['eden:bench', '--alias', 'pew, settle'], ['eden:bench', '--alias', 'pew\u2028settle'], ['eden:bench', '--alias', 'x'.repeat(41)]]) {
    assert.throws(() => kindWordsOf(bad), (e) => e.code === 'usage', bad.join(' '));
  }
  assert.deepEqual(kindWordsOf(['eden:bench', '--alias', 'banc d\'église']).words, ['banc d\'église'], 'letters of any script');
  assert.throws(() => kindWordsOf(['eden:bench', '--alias', 'x'.repeat(41)]), /at most 40 characters, not 41/);
  const nine = Array.from({ length: KIND_WORDS_MOST + 1 }, (_, i) => ['--alias', `word ${i}`]).flat();
  assert.throws(() => kindWordsOf(['eden:bench', ...nine]), (e) => e.code === 'kind-words.too-many' && e.message.includes(`at most ${KIND_WORDS_MOST}`));
  assert.equal(kindWordsOf(['eden:bench', ...nine.slice(2)]).words.length, KIND_WORDS_MOST);
});

test('kind-words: one kind\'s line changed, the others kept, and the field read back as a map', () => {
  const text = kindWordsText('eden:chair = seat\neden:bench = old word', 'eden:bench', ['pew', 'settle']);
  assert.equal(text, 'eden:chair = seat\neden:bench = pew, settle');
  assert.deepEqual([...kindWordsIn(text)], [['eden:chair', ['seat']], ['eden:bench', ['pew', 'settle']]]);
  assert.equal(kindWordsText(text, 'eden:chair', []), 'eden:bench = pew, settle');
  assert.equal(kindWordsText('eden:bench = pew', 'eden:bench', []), '');
  assert.deepEqual([...kindWordsIn('no equals\n= pew\neden:bench =\n')], []);
});

test('kind-words: reads the root, sends one set of field 110 with the whole text, false when the last line goes', async () => {
  const sent = [];
  const ask = (words) => async (req) => (req.op === 'fields' ? { ok: true, id: 'r-1', at: 7, fields: {}, ...(words ? { words: { [F_KIND_WORDS]: words } } : {}) } : (sent.push(req), { ok: true, version: 'v' }));
  const out = await runKindWords({ kind: 'eden:bench', words: ['pew'] }, ask('eden:chair = seat'), { 'eden:bench': {}, 'eden:chair': {} });
  assert.equal(out.ok, true);
  assert.deepEqual(sent.pop(), { op: 'edit', read: 7, ops: [{ op: 'set', node: 'r-1', field: F_KIND_WORDS, value: { words: 'eden:chair = seat\neden:bench = pew' } }] });
  await runKindWords({ kind: 'eden:bench', words: [] }, ask('eden:bench = pew'), null);
  assert.deepEqual(sent.pop().ops[0].value, false, 'the last line gone clears the field');
  const unknown = await runKindWords({ kind: 'eden:pew', words: ['bench'] }, ask(null), { 'eden:bench': {} });
  assert.equal(unknown.code, 'kind-words.kind-unknown');
  assert.match(unknown.detail, /place one first/);
  const none = async (req) => { assert.notEqual(req.op, 'context', 'a clear does not ask whether the kind stands'); return ask('eden:pew = bench')(req); };
  assert.equal((await runKindWords({ kind: 'eden:pew', words: [] }, none, { 'eden:bench': {} })).ok, true);
  assert.deepEqual(sent.pop().ops[0].value, false, 'the words of a kind that is gone can be cleared');
});

test('kind-words, customs and zone: the world\'s own node written in between (its sky does that too) is read anew and written again, six times at most', async () => {
  const wrote = (stale) => { const sent = []; let n = 0; return { sent, ask: async (req) => (req.op === 'fields' ? { ok: true, id: 'r-1', fields: {}, words: { [F_KIND_WORDS]: n++ ? 'eden:chair = stool' : 'eden:chair = seat' } } : (sent.push(req.ops[0].value), sent.length <= stale ? { ok: false, code: 'edit.stale' } : { ok: true })) }; };
  const one = wrote(1);
  assert.equal((await runKindWords({ kind: 'eden:bench', words: ['pew'] }, one.ask, null)).ok, true);
  assert.deepEqual(one.sent, [{ words: 'eden:chair = seat\neden:bench = pew' }, { words: 'eden:chair = stool\neden:bench = pew' }], 'the second with what was written meanwhile');
  const ever = wrote(9);
  assert.equal((await runKindWords({ kind: 'eden:bench', words: ['pew'] }, ever.ask, null)).code, 'edit.stale');
  assert.equal(ever.sent.length, 6);
  const c = wrote(1), z = wrote(1);
  assert.equal((await runCustoms({ words: 'Everybody runs.' }, c.ask)).ok, true);
  assert.equal((await runLayer({ act: 'zone', name: 'yard', use: 'park', outline: [0, 0, 1, 0, 1, 1] }, z.ask)).ok, true);
  assert.deepEqual([c.sent.length, z.sent.length], [2, 2]);
});

test('kind-words: a kind only a thing here has, as `find` prints it, is taken; the second page is read too; one no thing has is refused', async () => {
  const sent = [], pages = [{ ok: true, targets: [{ kind: 'eden:folding_table_30' }], nextCursor: 1 }, { ok: true, targets: [{ kind: 'eden:folding_table_3' }] }];
  const ask = async (req) => (req.op === 'context' ? pages[req.cursor] : req.op === 'fields' ? { ok: true, id: 'r-1', fields: {} } : (sent.push(req), { ok: true }));
  assert.equal((await runKindWords({ kind: 'eden:folding_table_3', words: ['trestle'] }, ask, { 'eden:bench': {} })).ok, true);
  assert.deepEqual(sent.pop().ops[0].value, { words: 'eden:folding_table_3 = trestle' });
  assert.equal((await runKindWords({ kind: 'eden:folding_table', words: ['trestle'] }, ask, { 'eden:bench': {} })).code, 'kind-words.kind-unknown');
  assert.equal(sent.length, 0);
});

test('kind-words: a map that would pass 2,000 bytes is refused with the limit, and nothing is sent (A4)', async () => {
  const lines = Array.from({ length: 54 }, (_, i) => `eden:kind_${i} = a long other name ${i}`).join('\n');
  assert.ok(Buffer.byteLength(lines) < KIND_WORDS_BYTES);
  let sent = 0;
  const ask = async (req) => (req.op === 'fields' ? { ok: true, id: 'r-1', fields: {}, words: { [F_KIND_WORDS]: lines } } : (sent++, { ok: true }));
  const out = await runKindWords({ kind: 'eden:bench', words: ['pew', 'settle', 'church bench', 'long seat', 'form', 'pew seat', 'bench seat', 'settle seat'] }, ask, null);
  assert.equal(out.ok, false);
  assert.equal(out.code, 'kind-words.too-long');
  assert.match(out.detail, new RegExp(`the most is ${KIND_WORDS_BYTES}`));
  assert.equal(sent, 0);
});

const kinds = { 'eden:bench': { forms: { sit: {} }, card: { text: 'card', category: 'seating', synonyms: ['rest'] }, text: { card: 'A wooden bench.', rest: 'rest' } },
  'eden:chair': { forms: { sit: {} }, card: { text: 'card', category: 'seating' }, text: { card: 'A chair.' } } };
const rows = new Map([['b1', { id: 'b1', name: 'bench-1', kind: 'eden:bench', scale: 'thing' }], ['c1', { id: 'c1', name: 'chair-1', kind: 'eden:chair', scale: 'thing' }]]);

test('find reads a world\'s words for a kind as the kind\'s own other names: `find pew` gives a bench, is: pew (A3)', () => {
  assert.equal(find(rows, 'pew', { kinds }).found.length, 0, 'no world words: no pew');
  const r = find(rows, 'pew', { kinds: withWorldWords(kinds, kindWordsIn('eden:bench = pew, settle')) });
  assert.equal(r.found[0]?.id, 'b1');
  assert.ok(r.found[0].why.includes('is: pew'), JSON.stringify(r.found[0].why));
  assert.equal(r.found.length, 1, 'only the bench');
  // a line naming the kind without its namespace reads the same
  assert.equal(find(rows, 'settle', { kinds: withWorldWords(kinds, kindWordsIn('bench = settle')) }).found[0]?.id, 'b1');
  assert.equal(kinds['eden:bench'].card.synonyms.length, 1, 'the entry itself is not changed');
});

test('after kind-words changes, the old word no longer finds the bench; the same words give the same kinds object (A5)', () => {
  const kept = keptWorldWords();
  const a = kept(kinds, kindWordsIn('eden:bench = pew'));
  assert.equal(kept(kinds, kindWordsIn('eden:bench = pew')), a, 'field 110 unchanged: the same object, so find\'s index is kept');
  assert.equal(find(rows, 'pew', { kinds: a }).found[0]?.id, 'b1');
  const b = kept(kinds, kindWordsIn('eden:bench = settle'));
  assert.notEqual(b, a, 'field 110 changed: a new object');
  assert.equal(find(rows, 'pew', { kinds: b }).found.length, 0, 'the old word finds nothing');
  assert.equal(find(rows, 'settle', { kinds: b }).found[0]?.id, 'b1');
  assert.equal(kept(kinds, null), kinds, 'no words: the kinds themselves');
  assert.equal(kept(kinds, null), kinds);
});
