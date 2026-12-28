import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { find } from './find.mjs';
import { meantRows, thereOf, wishOf, withThere } from './there.mjs';

// the world's own kinds, as a Soul's copy holds them
const KINDS = fileURLToPath(new URL('../../kit/share/content/kinds', import.meta.url)), kinds = {};
for (const d of readdirSync(KINDS, { withFileTypes: true })) if (d.isDirectory()) for (const f of readdirSync(`${KINDS}/${d.name}`)) if (f.endsWith('.json')) kinds[`eden:${f.slice(0, -5)}`] = JSON.parse(readFileSync(`${KINDS}/${d.name}/${f}`, 'utf8'));
const W = 'cd5ce79e0e0cf90b312c5ba60b941f58', id = (n) => `${W}-${n}`;
const row = (n, name, kind, parent, m = 0, more = {}) => ({ id: id(n), name, kind, entry: kind, parent: parent ? id(parent) : null, m, pos: [m * 1e6, 0, 0], scale: /:(hall|room|place|ground|cafe)$/.test(kind) ? 'place' : 'thing', ...more });
/** `list` as the copy's rows, and how `find` is asked of them. */
const world = (list) => {
  const rows = new Map(list.map((r) => [r.id, r]));
  for (const r of list) { r.up = []; for (let p = rows.get(r.parent); p; p = rows.get(p.parent)) r.up.push({ id: p.id, name: p.name, kind: p.kind }); }
  return rows;
};
const opts = { kinds, metres: (r) => r.m }, ask = (text, rows) => thereOf(text, rows, opts);
const ground = row(1, 'ground 1', 'eden:ground', 0), bakery = row(10, 'int-bakery', 'eden:hall', 1, 78), cafe = row(20, 'int-cafe', 'eden:hall', 1, 104);
const town = () => [ground, bakery, row(11, 'Storeroom', 'eden:room', 10, 77), row(12, 'storeroom-shelf-1', 'eden:bookshelf', 11, 77), row(13, 'int-bakery-door-2', 'eden:door', 1, 76),
  cafe, row(21, 'cafe-counter-3', 'eden:counter', 20, 105), row(22, 'cafe-bread', 'eden:loaf', 21, 105)].map((r) => ({ ...r }));

test('a loaf from the bakery that has none: said before the walk, with the nearest one', () => {
  const t = ask('a loaf of bread from the bakery', world(town()));
  assert.equal(t.count, 0);
  assert.equal(t.at.id, id(10));
  assert.deepEqual([t.nearest.id, t.nearest.metres, t.nearest.act], [id(22), 105, `take:${id(22)}`]);
  assert.equal(t.said, 'Nothing called "loaf of bread" is known in int-bakery. What can be had there: book. The nearest is cafe-bread, 105 m, in cafe-counter-3, int-cafe.');
  const stocked = ask('a loaf from the bakery', world([...town(), row(14, 'bakery-loaf', 'eden:loaf', 12, 77)]));
  assert.deepEqual([stocked.count, stocked.here.map((h) => h.id)], [1, [id(14)]]);
});

const wish = (text, rows) => thereOf(text, rows, { ...opts, wish: true });
test('an owner says it in a message: the one thing to fetch and where from', () => {
  const w = world(town());
  assert.equal(wish('Mira, can you grab a loaf of bread from the bakery and bring it home for dinner?', w)?.count, 0);
  assert.equal(wish('Hi! Lovely day. Please fetch me a loaf from the cafe.', w)?.count, 1);
  // nothing to fetch, two things, two wishes, a wish turned round, a place not said: nothing is claimed
  for (const m of ['take a seat at the bakery', 'can you grab a bowl and spoon from the bakery', 'Grab a loaf from the bakery. Then fetch a book from the cafe.', "don't take the loaf from the cafe",
    'grab a loaf from the bakery and fetch a cup from the cafe', 'grab one of those oranges and save it for after our walk', 'meet me at the bakery', 'take it from the cafe', 'get some rest in the cafe', '']) assert.equal(wish(m, w), null, m);
});

// a market drawn as an outline: in the tree its stalls stand on the ground, as in Eden
const outline = (n, name, x0, x1) => row(n, name, 'eden:place', 1, 41, { pos: [0, 0, 0], outline: [[x0, -5e3], [x1, -5e3], [x1, 5e3], [x0, 5e3]] });
const market = (more = []) => [{ ...ground }, outline(32, 'market', 30e3, 50e3), row(30, 'stall-1', 'eden:market_stall', 1, 40), row(31, 'stall-2', 'eden:market_stall', 1, 34, { fields: new Map([[28, 0]]) }), ...more];

test('an orange from a market of apples: none, and what can be had there; an apple is at the stall that has some', () => {
  const w = world(market());
  const orange = ask('an orange from the market', w);
  assert.deepEqual([orange?.count, orange?.gives, orange?.nearest], [0, ['apple'], undefined]);
  assert.equal(orange.said, 'Nothing called "orange" is known in market. What can be had there: apple. None is known elsewhere here.');
  const apple = ask('an apple from the market', w);
  assert.deepEqual([apple.count, apple.here.map((h) => [h.id, h.act, h.left])], [24, [[id(30), `take_apple:${id(30)}`, 24]]]);
  assert.equal(apple.said, '24 in market: stall-1 (gives apple, 24 left), 40 m.');
});

test('where the copy cannot tell, nothing is said', () => {
  const w = world(town());
  assert.equal(ask('a loaf from the harbour', w), null); // no such place known
  assert.equal(ask('a loaf near the bakery', w), null);
  assert.equal(ask('loaf', w), null);
  const two = world([...town(), row(40, 'old-bakery', 'eden:hall', 1, 200)]);
  assert.equal(ask('a loaf from the bakery', two), null); // which bakery?
  assert.equal(ask('a loaf from the old-bakery', two)?.count, 0);
  assert.equal(ask('a shelf from the bakery', w), null); // there, and not to be carried off
  assert.equal(ask('the three planters in here', world([{ ...ground }, ...[1, 2, 3, 4].map((n) => row(50 + n, `roof-planter-${n}`, 'eden:planter', 1, n))])), null);
  // of a table, "at" and "from" don't say where a chair stands; "on" does
  const table = world([{ ...ground }, row(70, 'round-table', 'eden:round_table', 1, 3), row(71, 'red cup', 'eden:cup', 1, 4)]);
  assert.equal(ask('a cup from the round-table', table), null);
  assert.equal(ask('a cup on the round-table', table)?.said, 'Nothing called "cup" is known on round-table. The nearest is "red cup", 4 m.');
  const soul = { ...row(60, 'Bo', 'souls:body', 20, 104), soul: 's_bo-0', scale: 'soul' };
  const held = ask('a loaf from the cafe', world([...town().filter((r) => r.id !== id(22)), soul, row(61, 'cafe-bread', 'eden:loaf', 60, 104)]));
  assert.equal(held, null); // in Bo's hand: neither there to be taken nor said to be gone
});

test('what a wish is', () => {
  assert.deepEqual(wishOf('a loaf from the bakery'), { what: 'loaf', where: 'from', place: 'bakery' });
  assert.deepEqual(wishOf('one of those big apples from the market?'), { what: 'big apples', where: 'from', place: 'market' });
  assert.equal(wishOf('is there a loaf in the bakery?')?.what, 'loaf');
  assert.equal(wishOf('how many apples are in the market')?.what, 'apples');
  for (const w of ['something to eat from the fridge', 'who is in the cafe', 'what is on the table', 'people in the cafe', 'everything in the cafe']) assert.equal(wishOf(w), null, w);
});

test('`find` says it: what is there is found, and with none its sentence stands in place of the note about single words', () => {
  const said = (text, rows) => withThere(find(rows, text, opts), ask(text, rows), (what, at) => find(rows, what, { ...opts, in: at }));
  const none = said('a loaf from the bakery', world(town()));
  assert.deepEqual([none.found, none.note, none.unmatched, none.near], [[], none.there.said, undefined, undefined]);
  assert.deepEqual(said('a loaf from the cafe', world(town())).found.map((f) => f.id), [id(22)]);
  const as = find(world(town()), 'a loaf from the harbour', opts);
  assert.equal(withThere(as, null), as);
});

test('with none there, what holds only some of the words says so, and a message hands over no act on it', () => {
  const rows = world([...town(), row(80, 'blue chair', 'eden:chair', 1, 5), row(81, 'blue cup', 'eden:cup', 20, 104)]), again = (what, at) => find(rows, what, { ...opts, in: at });
  const partly = { found: [{ id: id(80), name: 'blue chair' }], unmatched: ['cup', 'from'], note: 'No row holds every word.' };
  const none = withThere(partly, ask('a blue cup from the bakery', rows), again);
  assert.deepEqual([none.there.count, none.found, none.unmatched, none.note], [0, partly.found, partly.unmatched, none.there.said]);
  assert.deepEqual(meantRows(none), []);
  assert.deepEqual(meantRows(partly), partly.found); // nothing known of the place: as before
  const text = 'Mira, can you grab a blue cup from the cafe?', some = withThere(partly, wish(text, rows), again);
  assert.deepEqual(meantRows(some).map((f) => f.id), [id(81)]);
});

test('a part of a thing there that was found is not said to be missing', () => {
  const rows = world([ground, row(90, 'audience-bench', 'eden:bench', 1, 5)]), parts = { ...opts, parts: true };
  for (const text of ['the right seat on the audience bench', 'the seat on the audience bench']) {
    const plainly = find(rows, text, parts), got = withThere(plainly, ask(text, rows), (what, at) => find(rows, what, { ...parts, in: at }));
    assert.ok(plainly.found.some((f) => f.id === `${id(90)}/right`), text);
    assert.equal(got, plainly, text);
  }
});
