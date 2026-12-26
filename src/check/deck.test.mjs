// soulsimulation/soulsimulation#9218: a deck of slides is read before it is sent, by the rule and the pictures the world
// serves after its entries; the kind is any whose face shows one slide of a text field.
import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { refreshEntries, slidesServed } from '../pair/pair.mjs';
import { deckForm, deckRead, slidesIn, SLIDES_FORMAT } from './deck.mjs';

const served = { format: SLIDES_FORMAT, deck: { slides_part_at: '---', lines_part_at: '|', picture_line: 'picture:', slides: 10, bytes: 2000 },
  pictures: [{ id: 'picture:colour_study', title: 'A colour study' }, { id: 'picture:soul_mark', title: 'The Souls mark' }] };
// A kind of no lecture hall: the names are its own, only the shape of its entry says where a deck goes.
const set = (field, to) => ({ change: 'set', field, to });
const board = { format: 'souls-entry/1', kind: 'x:noticeboard', state: { pages: { type: 'text' }, page: { type: 'int' }, title: { type: 'text' } },
  looks: { shape: { faces: [{ shows: 'title' }, { shows: { field: 'pages', slide: 'page' } }] } },
  forms: {
    hang: { takes: { sheets: { type: 'text' }, many: { type: 'count' } }, effects: [set('pages', { arg: 'sheets' }), set('page', 1)] },
    pin: { takes: { words: { type: 'text' } }, effects: [set('pages', { arg: 'words' }), set('page', 0)] },
    name: { takes: { words: { type: 'text' }, size: { type: 'count' } }, effects: [set('title', { arg: 'words' })] },
    next: { takes: {}, effects: [{ change: 'add', field: 'page', by: 1 }] },
  } };
const read = (words, more = {}) => deckRead(board, 'hang', { sheets: { 23: words }, ...more }, served);
const refused = (words, more) => { const r = read(words, more).refused; return [r.code, r.detail]; };

test('soulsimulation#9218: which act takes a deck, its entry says', () => {
  assert.deepEqual(deckForm(board, 'hang'), { text: 'sheets', count: 'many' });
  assert.deepEqual(deckForm(board, 'pin'), { text: 'words', count: null }, 'one slide put up whole states no count');
  for (const f of ['name', 'next', 'gone']) assert.equal(deckForm(board, f), null, f);
});

test('soulsimulation#9218: a deck with no count is sent with the right one, its words untouched', () => {
  const words = 'Tides | Twice a day | --- | Springs | picture: colour_study | --- | | --- | Neaps\npicture: picture:soul_mark';
  assert.deepEqual(read(words), { args: { sheets: { 23: words }, many: 3 } });
  assert.deepEqual(read(words, { many: 3 }).args.many, 3, 'a right count goes as stated');
  assert.deepEqual(read('One slide').args.many, 1);
  assert.deepEqual(slidesIn('A\r\na1\r\n --- \r\nB', served.deck), [['A', 'a1'], ['B']]);
});

test('soulsimulation#9218: a wrong count and an unknown picture are stopped, in words an agent can act on', () => {
  const [code, detail] = refused('A | --- | B', { many: 5 });
  assert.equal(code, 'deck.count-differs');
  assert.match(detail, /many=5 is stated and the deck has 2:.*Leave many= out and it is counted for you.*Nothing was sent/);
  const [unknown, names] = refused('A | --- | B | picture: sunrise');
  assert.equal(unknown, 'deck.picture-unknown');
  assert.match(names, /slide 2 names the picture sunrise, .*There are: colour_study, soul_mark/);
  assert.equal(refused('A | Picture:sunrise')[0], 'deck.picture-unknown');
  assert.equal(read('A | picture: of the sea').args.many, 1, 'words after the sign are a line of words, as the page draws them');
  assert.equal(refused('A | picture: https://example.com/a.png')[0], 'deck.picture-unknown', 'an address is no picture');
  assert.equal(refused('A | picture: soul_mark | picture: colour_study')[0], 'deck.picture-twice');
  assert.equal(refused(' | --- | ')[0], 'deck.empty');
  assert.equal(refused(Array.from({ length: 11 }, (_, i) => `S${i}`).join(' | --- | '))[0], 'deck.too-many-slides');
  assert.equal(refused(`A | ${'é'.repeat(1000)}`)[0], 'deck.too-long', 'counted in bytes');
});

test('soulsimulation#9218: a world that serves no rule, and an act that takes no deck, go as they are', () => {
  const args = { sheets: { 23: 'A | picture: sunrise' }, many: 7 };
  for (const none of [null, undefined, { format: 'souls-slides/2' }, { format: SLIDES_FORMAT }]) assert.equal(deckRead(board, 'hang', args, none), null);
  assert.equal(deckRead(board, 'pin', { words: { 23: 'A | picture: sunrise' } }, served), null);
  assert.equal(deckRead(board, 'name', { words: { 23: 'A' }, size: 9 }, served), null);
  assert.equal(deckRead(board, 'hang', { many: 2 }, served), null, 'no words given: the world says what is missing');
  assert.equal(deckRead(undefined, 'hang', args, served), null);
});

test('soulsimulation#9218: the rule is kept beside the entries, fetched once, and gone when the world sends none', async () => {
  const list = [board, { format: 'souls-activities/1', activities: [] }, served], whole = [];
  const server = createServer((req, res) => {
    const etag = `"${JSON.stringify(list).length}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304).end(); return; }
    whole.push(etag);
    res.writeHead(200, { 'content-type': 'application/json', etag }).end(JSON.stringify(list));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const home = mkdtempSync(join(tmpdir(), 'deck-')), at = { home, world: 'eden', gateway: `ws://127.0.0.1:${server.address().port}/v2/ws`, token: 't0k' };
  try {
    await refreshEntries(at); await refreshEntries(at);
    assert.deepEqual(slidesServed(home, 'eden'), served);
    assert.equal(whole.length, 1, 'held: not fetched again');
    // a client from before this kept the same tag and no rule: fetched whole once more
    const mark = join(home, 'kinds', 'eden', '.entries.json'), { slides, ...older } = JSON.parse(readFileSync(mark, 'utf8'));
    assert.equal(slides, true);
    writeFileSync(mark, JSON.stringify(older));
    await refreshEntries(at);
    assert.equal(whole.length, 2);
    list.pop();
    await refreshEntries(at); await refreshEntries(at);
    assert.equal(slidesServed(home, 'eden'), null);
    assert.equal(whole.length, 3, 'a world that serves none is not asked for it again');
  } finally { server.close(); rmSync(home, { recursive: true, force: true }); }
});
