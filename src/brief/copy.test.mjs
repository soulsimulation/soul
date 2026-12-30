// The daemon reads its copy as rows after every follow (`hearing`), and a walking body re-hashes itself and the room
// above it at each one. The rows' decoded records must stay those the copy still holds: before this, every version
// of the room stayed decoded and the daemon grew by megabytes a second while one Soul walked, until Node's heap ran
// out (Mars rehearsal, 22 Nov 2026).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { encode } from '../history/day.mjs';
import { allFields, childrenOf, decode, definedKey, isGround, posesOf, publicNames, rememberPublicNames, rememberPublicWords, rememberRooms, rowsOf, shapesOf, speedOf, takeRecords, wordsOf } from './copy.mjs';
import { brief } from './brief.mjs';
import { definedIn } from '../check/state.mjs';
import { clockOf } from '../clock/clock.mjs';
import { worldOf } from '../creator/world.mjs';
import { find } from '../find/find.mjs';
import { calendarItems, calendarOf } from '../schedule/world.mjs';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc');
const heap = () => { gc(); gc(); return process.memoryUsage().heapUsed; };

const scope = Buffer.from('scope');
const hex = (b) => Buffer.from(b).toString('hex');
const hashOf = (raw) => `1220${createHash('sha256').update(raw).digest('hex')}`;

/** A copy as replica's `Copy` keeps it after a sync: only the records its roots reach. */
function walkingCopy(things) {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const children = [];
  for (let i = 0; i < things; i++) {
    children.push(Buffer.from(put(new Map([[1, [scope, 100 + i]], [2, 'eden:chair'], [7, new Map([[2, [i * 1000, 0, 0]]])], [10, []]])), 'hex'));
  }
  let roots = {}, was = [];
  const copy = { roots: () => JSON.stringify(roots), record: (h) => held.get(h) };
  /** One stream part: the body a step on, so it and its room have new hashes, and the old ones are let go. */
  copy.step = (x) => {
    const body = put(new Map([[1, [scope, 2]], [2, 'souls:body'], [3, [scope, 1]], [7, new Map([[2, [x, 0, 0]]])], [10, []]]));
    const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [...children, Buffer.from(body, 'hex')]]]));
    for (const h of was) held.delete(h);
    was = [body, room];
    roots = { 0: room };
  };
  return copy;
}

test('rows read after every step of a walk keep the heap flat', () => {
  const copy = walkingCopy(2000);
  copy.step(0);
  rowsOf(copy);
  const before = heap();
  for (let x = 1; x <= 300; x++) { copy.step(x); rowsOf(copy); posesOf(copy); }
  const grew = heap() - before;
  // Every room version kept decoded was about 0.5 MB here (150 MB over the walk); the room's current one is all.
  assert.ok(grew < 10e6, `heap grew ${(grew / 1e6).toFixed(1)} MB over 300 steps`);
  const rows = rowsOf(copy);
  assert.equal(rows.size, 2002);
  assert.deepEqual(rows.get('73636f7065-2').pos, [300, 0, 0], 'the body where its last step put it');
  assert.deepEqual(posesOf(copy).get('73636f7065-101').at, [1, 0, 0]);
});

// 26 Nov 2026: the daemon read Eden's 9,588 rows afresh for every command, follow and hearing, and its loop was held for
// seconds at a time (`schedule: no beat for 25 s`, commands answered `daemon-not-answering`). An unchanged copy gives
// the rows it gave; a step reads again only the nodes it re-hashed, and a sync's records are decoded as they come.
test('rows are read again only where the copy changed', () => {
  const copy = walkingCopy(2000), record = copy.record;
  let reads = 0;
  copy.record = (h) => { reads++; return record(h); };
  copy.step(0);
  const first = rowsOf(copy);
  assert.equal(rowsOf(copy), first, 'an unchanged copy: the same rows, nothing read');
  copy.step(1);
  reads = 0;
  const after = rowsOf(copy);
  assert.equal(reads, 2, 'the body a step on and its room; no chair read again');
  assert.equal(after.get('73636f7065-100'), first.get('73636f7065-100'), 'a chair\'s row is the one read before');
  assert.notEqual(after.get('73636f7065-2'), first.get('73636f7065-2'));
  assert.deepEqual(after.get('73636f7065-2').pos, [1, 0, 0]);
  assert.equal(after.size, 2002);
});

test('a sync\'s records taken as they come are not decoded again when the rows are read', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const chairs = Array.from({ length: 50 }, (_, i) => put(new Map([[1, [scope, 100 + i]], [2, 'eden:chair'], [10, []]])));
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, chairs.map((h) => Buffer.from(h, 'hex'))]]));
  let reads = 0;
  const copy = { roots: () => JSON.stringify({ 0: room }), record: (h) => { reads++; return held.get(h); } };
  const asked = encode(new Map([[20, 1], [22, [room, ...chairs].map((h) => Buffer.from(h, 'hex'))]]));
  takeRecords(copy, encode(new Map([[22, [room, ...chairs].map((h) => held.get(h))]])), asked);
  assert.equal(rowsOf(copy).size, 51);
  assert.equal(reads, 0, 'every record was decoded as the sync took it');
});

// #4713: the open ground's terrain tiles are a record of their own, named by the ground's key 0.
test('a record that is kept shares its short equal parts with the others, reads the same, and lets the table begin again', () => {
  const one = (n) => encode(new Map([[1, [scope, n]], [2, 'eden:chair'], [6, new Map([[12, [0, 0, 250, 250, 0]], [20, n], [21, Array.from({ length: 40 }, (_, k) => k * 1000)]])], [7, new Map([[2, [n * 1000, 0, 0]], [3, [1, 0, 0, 0]]])]]));
  const [a, b] = [1, 2].map((n) => decode(one(n), { kept: true }));
  assert.equal(a.get(6).get(12), b.get(6).get(12), 'the same solids are one list');
  assert.equal(a.get(7).get(3), b.get(7).get(3), 'the same turn is one list');
  assert.notEqual(a.get(6).get(21), b.get(6).get(21), 'a long list is its own');
  const c = decode(one(1)), d = decode(one(1));
  assert.notEqual(c.get(6).get(12), d.get(6).get(12), 'what a caller may write to is its own');
  // more different parts than the table holds: each record still reads as one decoded alone
  for (let n = 1; n < 12_000; n++) assert.deepEqual(decode(one(n), { kept: true }), decode(one(n)));
  assert.deepEqual(a, decode(one(1)), 'what was given out before stays as it was');
});

test('a node\'s fields read its big field from its own record', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const copy = { record: (h) => held.get(h) };
  const tiles = [[0, 0, Buffer.from('heights'), Buffer.from('classes')]];
  const big = put(new Map([[1, [scope, 1]], [5, new Map([[1, 1]])], [6, new Map([[25, tiles]])]]));
  const ground = new Map([[0, [[25, Buffer.from(big, 'hex')]]], [1, [scope, 1]], [6, new Map([[24, 64000]])], [10, []]]);
  const f = allFields(copy, ground);
  assert.equal(f.get(24), 64000);
  assert.deepEqual(f.get(25).map(([x, z]) => [x, z]), [[0, 0]]);
  assert.equal(allFields({ record: () => undefined }, ground).has(25), false, 'not held: left out');
});

// soulsimulation/soulsimulation#10197: at 4 km a side the tiles are 86 MB, and every Soul's client held them to pass them over.
test('a Soul reads the world without opening the open ground\'s tiles; what reads the land opens them, and its row says it is the ground', () => {
  const held = new Map(), opened = [], put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const apart = (id, n, v) => [n, Buffer.from(put(new Map([[1, id], [5, new Map([[1, 1]])], [6, new Map([[n, v]])]])), 'hex')];
  const tiles = apart([scope, 2], 25, [[0, 0, Buffer.from('heights'), Buffer.from('classes')]]), outline = apart([scope, 3], 11, [[0, 0], [4000, 0], [4000, 4000]]);
  const place = put(new Map([[0, [outline]], [1, [scope, 3]], [2, 'eden:place'], [3, [scope, 2]], [6, new Map()], [10, []]]));
  const ground = put(new Map([[0, [tiles]], [1, [scope, 2]], [2, 'eden:ground'], [3, [scope, 1]], [6, new Map([[24, 64000]])], [10, [Buffer.from(place, 'hex')]]]));
  const root = put(new Map([[1, [scope, 1]], [2, 'souls:place'], [6, new Map([[60, 86400]])], [10, [Buffer.from(ground, 'hex')]]]));
  const copy = { roots: () => JSON.stringify({ local: root }), record: (h) => { opened.push(h); return held.get(h); } };
  const rows = [...rowsOf(copy).values()], shapes = shapesOf(copy);
  calendarOf(copy); calendarItems(copy, {}); clockOf(copy); definedIn(copy);
  const land = rows.find((r) => r.kind === 'eden:ground');
  assert.deepEqual(rows.filter(isGround), [land]);
  assert.deepEqual([land.fields.get(24), land.fields.has(25)], [64000, false]);
  assert.equal(shapes.get(rows.find((r) => r.kind === 'eden:place').id).outline.length, 3, 'every other field held apart is read');
  assert.equal(opened.includes(hex(tiles[1])), false, 'the tiles were opened');
  assert.equal(worldOf(copy).ground.fields.get(25).length, 1, 'a creator\'s command on the land');
  assert.equal(opened.includes(hex(tiles[1])), true);
});

test('soulsimulation/soulsimulation#11484: how many plants a wood has, and how far apart, is read with its outline', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const area = (n, scattered) => put(new Map([[1, [scope, n]], [2, 'eden:woodland'], [3, [scope, 1]], [6, new Map([[11, [[0, 0], [4000, 0], [4000, 4000]]], ...(scattered === undefined ? [] : [[19, scattered]])])], [10, []]]));
  const wood = Buffer.from('{"density":0.0208,"minSpacing":3.6,"cluster":0.3,"palette":[{"kind":"pine","weight":1}]}');
  const root = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [6, new Map()], [10, [area(2, wood), area(3), area(4, Buffer.from('{')), area(5, Buffer.from('{"width":2}'))]]]));
  const s = shapesOf({ roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) });
  assert.deepEqual([2, 3, 4, 5].map((n) => [...s].find(([id]) => id.endsWith(`-${n}`))?.[1].plants), [{ density: 0.0208, apart: 3.6 }, undefined, undefined, undefined]);
});

// #5006 finding 5: a creator's where, clear and free read each node's shape from the copy, with no browser.
test('a node\'s shape: its slot, outline, solids, slots, line and scale, mm in its own frame', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const cup = put(new Map([[1, [scope, 3]], [2, 'eden:cup'], [3, [scope, 2]], [4, 1], [10, []]]));
  const table = put(new Map([[1, [scope, 2]], [2, 'eden:table'], [3, [scope, 1]], [6, new Map([[12, [[0, 0, 500, 250, 0, 0, 700]]], [13, [[1, 500, 0, 0, 90000, 1]]], [23, 2_000_000]])], [10, [cup]]]));
  const path = put(new Map([[1, [scope, 4]], [2, 'eden:footpath'], [3, [scope, 1]], [6, new Map([[1, 'path_market'], [16, [[0, 0], [5000, 0]]]])], [10, []]]));
  // a doorway's row and a stair's, as the world writes them: [link, door, x, z, turn, width, height, ...] on the room, [link, kind, level, width, y0, y1, path] on the floor
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:room'], [6, new Map([[11, [[0, 0], [4000, 0], [4000, 2000]]], [22, [[[scope, 9], 0, 2000, 0, 90000, 900, 2100]]]])], [10, [table, path]]]));
  const floor = put(new Map([[1, [scope, 5]], [2, 'eden:floor'], [6, new Map([[5, 1], [21, [[[scope, 8], 0, 2, 900, 0, 3000, [[0, 0], [3000, 0]]]]]])], [10, [room]]]));
  const s = shapesOf({ roots: () => JSON.stringify({ 0: floor.toString('hex') }), record: (h) => held.get(h) });
  assert.deepEqual(s.get('73636f7065-1'), { outline: [[0, 0], [4000, 0], [4000, 2000]], doors: [[2000, 0, 90000, 900]] });
  assert.deepEqual(s.get('73636f7065-5'), { level: 1, stairs: [[2, 900, [[0, 0], [3000, 0]]]] });
  assert.deepEqual(s.get('73636f7065-2'), { solids: [[0, 0, 500, 250, 0, 0, 700]], slots: [[1, 500, 0, 0, 90000, 1]], scale: 2_000_000 });
  assert.deepEqual(s.get('73636f7065-3'), { slot: 1 });
  assert.deepEqual(s.get('73636f7065-4'), { line: [[0, 0], [5000, 0]], origin: 'path_market' });
});

// #4837: a book a shelf's take made holds its title and first page as references (fields 29 and 30 of eden:book), and
// the sync answer that brings its record carries their words (key 27). Its row keeps them by field, and its entry
// names them; field 30 is a body's name only on a body, never a book's first page.
const PAGE = 'Every evening for forty-one years, Osric Vale had walked the canal path with his long brass pole, lighting the lamps one by one.';
test('a held book\'s title and first page are the words the world gave beside its record', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return { raw, h }; };
  const ref = (n) => new Map([[21, [scope, n]]]);
  const book = put(new Map([[1, [scope, 9]], [2, 'eden:book@1220ab'], [3, [scope, 2]], [5, new Map([[1, 1]])], [6, new Map([[28, 0], [29, ref(41)], [30, ref(42)]])], [10, []]]));
  const body = put(new Map([[1, [scope, 2]], [2, 'souls:body'], [3, [scope, 1]], [5, new Map([[1, 1]])], [6, new Map([[30, ref(43)]])], [10, [Buffer.from(book.h, 'hex')]]]));
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [Buffer.from(body.h, 'hex')]]]));
  const copy = { roots: () => JSON.stringify({ 0: room.h }), record: (h) => held.get(h) };
  assert.equal(rowsOf(copy).get('73636f7065-9').words, undefined, 'no words given yet');
  rememberPublicWords(copy, encode(new Map([[22, [book.raw, body.raw]], [27, [
    [[scope, 41], Buffer.from("The Lamplighter's Last Summer")],
    [[scope, 42], Buffer.from(PAGE)],
    [[scope, 43], Buffer.from('Wren')],
  ]]])));
  const rows = rowsOf(copy), row = rows.get('73636f7065-9');
  assert.equal(row.name, 'book 9', 'a book is not named by its first page');
  assert.equal(rows.get('73636f7065-2').name, 'Wren', 'a body is named by its owner\'s words');
  const entry = { state: { open: { n: 28, type: 'bool' }, title: { n: 29, type: 'text' }, first_page: { n: 30, type: 'text' } } };
  assert.deepEqual(wordsOf(row, entry), {
    title: "The Lamplighter's Last Summer",
    first_page: PAGE,
  });
  assert.deepEqual(wordsOf(row, undefined), {}, 'no entry: no names for them');
  assert.ok(!Object.keys(row).includes('words'), 'kept off the printed row');
});

// #4837 review: a thing other than a body goes by its field 30 words when they read as a name (a screen's title, a
// calendar entry's words), as before; a page of text there (a book's first page) is never its name.
test('a screen and a calendar entry are named by their field 30 words; a book never by its first page', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return { raw, h }; };
  const ref = (n) => new Map([[21, [scope, n]]]);
  const thing = (n, kind, f30) => put(new Map([[1, [scope, n]], [2, kind], [3, [scope, 1]], [5, new Map([[1, 1]])], [6, new Map([[30, ref(f30)]])], [10, []]]));
  const screen = thing(5, 'eden:screen@1220aa', 51), entry = thing(6, 'eden:calendar_entry@1220bb', 61), book = thing(7, 'eden:book@1220cc', 71);
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [screen, entry, book].map((t) => Buffer.from(t.h, 'hex'))]]));
  const copy = { roots: () => JSON.stringify({ 0: room.h }), record: (h) => held.get(h) };
  rememberPublicWords(copy, encode(new Map([[22, [screen.raw, entry.raw, book.raw]], [27, [
    [[scope, 51], Buffer.from('Tonight: the lantern parade')],
    [[scope, 61], Buffer.from('Pancakes at nine in the commons')],
    [[scope, 71], Buffer.from(PAGE)],
  ]]])));
  const rows = rowsOf(copy);
  assert.equal(rows.get('73636f7065-5').name, 'Tonight: the lantern parade', 'a screen by its title');
  assert.equal(rows.get('73636f7065-6').name, 'Pancakes at nine in the commons', 'a calendar entry by its words');
  assert.equal(rows.get('73636f7065-7').name, 'book 7', 'a book not by its first page');
});

test('#5374, #5412, E303: a bay\'s waits and braced places and a crew\'s goal and load are on their rows, not printed', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const bay = put(new Map([[1, [scope, 2]], [2, 'mars:rack_bay@1220aa'], [3, [scope, 1]], [6, new Map([[147, new Map([[2, []], [3, [2]]])], [150, [1]]])], [10, []]]));
  const member = [['mars:front', [scope, 9], [scope, 8], [scope, 7], [scope, 6]]];
  const crew = put(new Map([[1, [scope, 3]], [2, 'mars:carry_activity@1220bb'], [3, [scope, 1]], [6, new Map([[2, 2], [4, member], [148, [[scope, 2], 3]], [149, [[scope, 4]]]])], [10, []]]));
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [bay, crew].map((h) => Buffer.from(h, 'hex'))]]));
  const rows = rowsOf({ roots: () => JSON.stringify({ 0: room }), record: (h) => held.get(h) });
  const b = rows.get('73636f7065-2'), c = rows.get('73636f7065-3');
  assert.deepEqual([...b.waits], [[2, []], [3, [2]]]);
  assert.deepEqual([...b.braced], [1], 'its braced places (F_BRACED)');
  assert.equal(c.braced, undefined, 'not stated: absent');
  assert.deepEqual(c.goal, { bay: '73636f7065-2', slot: 3 });
  assert.equal(c.load, '73636f7065-4', 'the load its goal names');
  assert.ok(!('waits' in JSON.parse(JSON.stringify(b))) && !('goal' in JSON.parse(JSON.stringify(c))), 'never printed');
  assert.ok(!('load' in JSON.parse(JSON.stringify(c))) && !('braced' in JSON.parse(JSON.stringify(b))), 'never printed');
});

// E305: an assembly's F_WAITS (147) maps each empty place's number to the places it waits on; on a plan of 21 or more
// places (`mars:deck_row_2`) its place 21's row is a list of numbers under key 21, which is not a words reference
// (`{21: [scope, counter]}`). Taken as one, the copy's sync threw and every Soul in the world was left unconnected.
test('a field keyed by place numbers, place 21 among them, is not a words reference: the sync takes it', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return { raw, h }; };
  const waits = new Map([[20, [10, 11]], [21, [10, 12, 13]]]);
  const row = put(new Map([[1, [scope, 7]], [2, 'mars:deck_row_2@1220ab'], [3, [scope, 1]], [5, new Map([[1, 1]])], [6, new Map([[147, waits], [30, new Map([[21, [scope, 44]]])]])], [10, []]]));
  const room = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [Buffer.from(row.h, 'hex')]]]));
  const copy = { roots: () => JSON.stringify({ 0: room.h }), record: (h) => held.get(h) };
  const frame = encode(new Map([[22, [row.raw]], [27, [[[scope, 44], Buffer.from('deck row')]]]]));
  assert.doesNotThrow(() => takeRecords(copy, frame, encode(new Map([[22, [Buffer.from(row.h, 'hex')]]]))));
  assert.equal(rowsOf(copy).get('73636f7065-7').name, 'deck row', 'its own words still name it');
});

// soulsimulation/soulsimulation#8109: with fifty Souls on Eden about one records answer in five seconds held a record
// that had left the world since its hash was told, sent empty. The names beside it had the whole answer refused, and
// the client dropped its connection and signed in again.
test('an answer with an empty record is taken, its other records\' names with it; a name of the empty one is refused', () => {
  const sha = (s) => createHash('sha256').update(s).digest();
  const area = (n, name) => encode(new Map([[1, [scope, n]], [2, 'eden:place'], [3, [scope, 1]], [5, new Map([[1, 1]])], [6, new Map([[4, sha(name)]])], [10, []]]));
  const raw = area(2, 'Canal Quarter'), h = hashOf(raw), gone = hashOf(area(3, 'The Attic'));
  const copy = { roots: () => JSON.stringify({ 0: h }), record: (x) => (x === h ? raw : undefined) };
  const asked = encode(new Map([[22, [h, gone].map((x) => Buffer.from(x, 'hex'))]]));
  const told = (records, names) => encode(new Map([[22, records], [26, names.map((n) => [sha(n), Buffer.from(n)])]]));
  assert.throws(() => takeRecords(copy, told([raw, Buffer.alloc(0)], ['Canal Quarter', 'The Attic']), asked), /public-name-reference/);
  assert.throws(() => takeRecords(copy, told([raw, 7], ['Canal Quarter']), asked), /public-name-record/);
  assert.equal(publicNames(copy).size, 0, 'a refused answer leaves no name');
  takeRecords(copy, told([raw, Buffer.alloc(0)], ['Canal Quarter']), asked);
  assert.deepEqual([...publicNames(copy).values()], ['Canal Quarter']);
});

// K09a (#6059): a row carries its scale, what it is in by the tree (named rows only, nearest first) and its storey.
test('K09a: a row\'s scale, its chain of parents by the tree and its level; a renamed parent re-reads its rows', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return { raw, h, b: Buffer.from(h, 'hex') }; };
  const ref = (n) => new Map([[21, [scope, n]]]), pub = new Map([[5, new Map([[1, 1]])]]);
  const named = (n, kind, parent, words, kids = [], extra = []) => put(new Map([[1, [scope, n]], [2, kind], [3, [scope, parent]], ...pub, [6, new Map([[4, ref(words)], ...extra])], [10, kids.map((k) => k.b)]]));
  const bench = named(6, 'eden:bench', 4, 61);
  const floor = put(new Map([[1, [scope, 4]], [2, 'eden:floor'], [3, [scope, 3]], [6, new Map([[5, 1]])], [10, [bench.b]]]));
  const house = named(3, 'eden:hall', 2, 31, [floor]);
  const area = named(2, 'eden:place', 1, 21, [house]);
  const ground = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [10, [area.b]]]));
  const copy = { roots: () => JSON.stringify({ 0: ground.h }), record: (h) => held.get(h) };
  const words = (pairs) => rememberPublicWords(copy, encode(new Map([[22, [bench.raw, house.raw, area.raw]], [27, pairs.map(([n, w]) => [[scope, n], Buffer.from(w)])]])));
  words([[61, 'garden bench'], [31, 'Eden House 3'], [21, 'Old Town']]);
  const rows = rowsOf(copy), b = rows.get('73636f7065-6');
  assert.deepEqual(b.up, [{ id: '73636f7065-3', name: 'Eden House 3', scale: 'building', by: 'tree' }, { id: '73636f7065-2', name: 'Old Town', scale: 'region', by: 'tree' }],
    'nearest first; the floor and the ground have no name of their own and are left out');
  assert.equal(b.level, 1, 'its storey, from the floor above it');
  assert.equal(b.scale, 'thing');
  assert.equal(rows.get('73636f7065-3').scale, 'building', 'a thing with a floor among its children');
  assert.equal(rows.get('73636f7065-4').scale, undefined, 'a floor is no place or thing');
  assert.equal(rows.get('73636f7065-1').scale, 'region', 'the ground');
  words([[61, 'garden bench'], [31, 'Eden House Three'], [21, 'Old Town']]);
  const again = rowsOf(copy).get('73636f7065-6');
  assert.notEqual(again, b, 'a parent renamed: a new row, so the find index reads it again');
  assert.equal(again.up[0].name, 'Eden House Three');
});

// K09b (#6093): a row carries its record's fields and the Souls' bodies sitting or lying in it, for its state; neither
// is printed. A body sitting down re-hashes its seat, so the seat's row is new and `find` reads it again.
test('K09b: a row holds its fields and how many bodies are in it', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const body = put(new Map([[1, [scope, 3]], [2, 'souls:body'], [3, [scope, 2]], [10, []]]));
  const cup = put(new Map([[1, [scope, 4]], [2, 'eden:cup'], [3, [scope, 2]], [10, []]]));
  const free = put(new Map([[1, [scope, 2]], [2, 'eden:bench'], [3, [scope, 1]], [6, new Map([[28, 1]])], [10, [cup]]]));
  const sat = put(new Map([[1, [scope, 2]], [2, 'eden:bench'], [3, [scope, 1]], [6, new Map([[28, 1]])], [10, [cup, body]]]));
  let roots = {};
  const copy = { roots: () => JSON.stringify(roots), record: (h) => held.get(h) };
  roots = { 0: put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [free]]])).toString('hex') };
  const before = rowsOf(copy).get('73636f7065-2');
  assert.equal(before.seated, undefined, 'a cup is no body');
  assert.equal(Number(before.fields.get(28)), 1, 'a bool field, as replica holds it (0 or 1)');
  assert.ok(!Object.keys(before).includes('fields') && !JSON.stringify(before).includes('seated'), 'never printed');
  roots = { 0: put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [sat]]])).toString('hex') };
  const after = rowsOf(copy).get('73636f7065-2');
  assert.notEqual(after, before);
  assert.equal(after.seated, 1);
});

// souls#6675: a node with more than 64 children lists chunk records' hashes (`{5: audience, 10: [hash, ...]}`, no id),
// and chunks of chunks past 64 chunks. Its rows, poses and children are read through them; a chunk is never a row.
test('souls#6675: a node\'s children are read through its chunks, which are never rows', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const audience = new Map([[1, 1]]), bytes = (h) => Buffer.from(h, 'hex');
  const things = Array.from({ length: 130 }, (_, i) => put(new Map([[1, [scope, 10 + i]], [2, 'eden:chair'], [3, [scope, 1]], [7, new Map([[2, [i * 1000, 0, 0]]])], [10, []]])));
  const chunk = (hs) => put(new Map([[5, audience], [10, hs.map(bytes)]]));
  const runs = [things.slice(0, 64), things.slice(64, 128), things.slice(128)].map(chunk);
  // Two levels: the place lists one chunk of chunks, as a node past 64 chunks would
  const place = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [5, audience], [10, [chunk(runs)].map(bytes)]]));
  const copy = { roots: () => JSON.stringify({ 0: place }), record: (h) => held.get(h) };
  const rows = rowsOf(copy);
  assert.equal(rows.size, 131, 'the place and its 130 things, no chunk');
  assert.equal(rows.get('73636f7065-1').children, 130);
  assert.equal(rows.get('73636f7065-139').parent, '73636f7065-1');
  assert.deepEqual(posesOf(copy).get('73636f7065-139').at, [129, 0, 0]);
  assert.deepEqual(childrenOf(copy, decode(held.get(place))), things);
});

// soulsimulation/soulsimulation#9775: a walking body's record holds its motion (8) in place of a pose (7), and `describe`
// gave it no place, so a creator could put nothing beside it.
test('a body on the move is given where it last was, and that it moves; one that stands has its place alone', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const pose = new Map([[2, [2_000_000, 0, -1_500_000]]]), body = (n, where) => put(new Map([[1, [scope, n]], [2, 'souls:body'], [3, [scope, 1]], where, [10, []]]));
  const kids = [body(2, [7, pose]), body(3, [8, new Map([[2, 5], [5, pose], [6, [0, 0, -1_400_000]]])]), body(4, [8, new Map([[2, 5]])])];
  const place = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [5, new Map([[1, 1]])], [10, kids.map((h) => Buffer.from(h, 'hex'))]]));
  const copy = { roots: () => JSON.stringify({ 0: place }), record: (h) => held.get(h) }, poses = posesOf(copy), rows = rowsOf(copy);
  assert.deepEqual(poses.get('73636f7065-2'), { at: [2000, 0, -1500] });
  assert.deepEqual(poses.get('73636f7065-3'), { at: [2000, 0, -1500], moving: true });
  assert.deepEqual(poses.get('73636f7065-4'), {});
  assert.deepEqual(rows.get('73636f7065-3').pos, rows.get('73636f7065-2').pos, 'the rows read the same place');
});

// A thing driven somewhere and put down keeps its course field (80), emptied. It was read as moving for good.
test('soulsimulation#10336: a thing with a course is moving; one whose course is emptied stands', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const ways = [[80, new Map([[1, [[[30_000_000, 0, 0], 0]]], [2, 1]])], [80, new Map()], [80, []], [28, 1]];
  const kids = ways.map((f, k) => put(new Map([[1, [scope, 2 + k]], [2, 'eden:bicycle'], [3, [scope, 1]], [6, new Map([f])], [10, []]])));
  const place = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [5, new Map([[1, 1]])], [10, kids.map((h) => Buffer.from(h, 'hex'))]]));
  const rows = rowsOf({ roots: () => JSON.stringify({ 0: place }), record: (h) => held.get(h) }), of = (n) => rows.get(`73636f7065-${n}`);
  assert.deepEqual([2, 3, 4, 5].map((n) => [of(n).moving, of(n).course !== undefined]), [[true, true], [undefined, false], [undefined, false], [undefined, false]]);
});

// souls#6689: where a chunk ends is chosen by its children's ids, so chunks are uneven (8 to 256 hashes, the last
// shorter) and a level above can be uneven too. The client reads them as it reads chunks of 64: any run, any depth.
test('souls#6689: uneven chunks, at one and two levels, read as the same children', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return h; };
  const audience = new Map([[1, 1]]), bytes = (h) => Buffer.from(h, 'hex');
  const things = Array.from({ length: 300 }, (_, i) => put(new Map([[1, [scope, 10 + i]], [2, 'eden:chair'], [3, [scope, 1]], [10, []]])));
  const chunk = (hs) => put(new Map([[5, audience], [10, hs.map(bytes)]]));
  const cuts = [9, 100, 256, 300], runs = cuts.map((end, k) => chunk(things.slice(k ? cuts[k - 1] : 0, end)));
  for (const listed of [runs, [chunk(runs.slice(0, 1)), chunk(runs.slice(1))]]) {
    const place = put(new Map([[1, [scope, 1]], [2, 'eden:place'], [5, audience], [10, listed.map(bytes)]]));
    const copy = { roots: () => JSON.stringify({ 0: place }), record: (h) => held.get(h) };
    assert.deepEqual(childrenOf(copy, decode(held.get(place))), things);
    const rows = rowsOf(copy);
    assert.equal(rows.size, 301, 'the place and its 300 things, no chunk');
    assert.equal(rows.get('73636f7065-1').children, 300);
  }
});

// souls#7319: the daemon fetches the served activities again when the creator's kinds change while it is connected.
test('the key of the creator\'s kinds changes when one is defined, and not when a body steps', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  let roots = {};
  const copy = { roots: () => JSON.stringify(roots), record: (h) => held.get(h) };
  const kind = (n, full) => put(new Map([[1, [scope, 50 + n]], [2, 'souls:kind'], [6, new Map([[1, full]])], [10, []]]));
  const world = (kinds, x) => {
    const body = put(new Map([[1, [scope, 2]], [2, 'souls:body'], [7, new Map([[2, [x, 0, 0]]])], [10, []]]));
    roots = { 0: put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [...kinds, body]]])).toString('hex') };
  };
  const toast = kind(1, 'party:raise_a_toast@1220aa');
  world([toast], 0);
  const one = definedKey(copy);
  assert.equal(one, 'party:raise_a_toast@1220aa');
  world([toast], 1);
  assert.equal(definedKey(copy), one, 'a step changes no kind');
  world([toast, kind(2, 'party:raise_a_toast_activity@1220bb')], 2);
  assert.notEqual(definedKey(copy), one, 'a kind defined');
});

// soulsimulation/soulsimulation#11591: the world tells the words of the names it was seeded with, and a room's record holds its name by hash alone,
// so the kitchen of a cottage placed since was "room 6" to every Soul.
test('the rooms of a house of the library placed since the world began go by the names its kind gives them', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const pub = [5, new Map([[1, 1]])], digest = (s) => createHash('sha256').update(s).digest();
  const room = (n, name) => put(new Map([[1, [scope, n]], [2, 'eden:room'], pub, [6, new Map([[4, digest(name)]])], [10, []]]));
  const house = put(new Map([[1, [scope, 4]], [2, 'eden:cottage'], pub, [10, [room(5, 'Living room'), room(6, 'Kitchen'), room(7, 'room_attic'), room(8, 'cellar')]]]));
  const root = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [10, [house]]])), copy = { roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) };
  const rooms = () => [...rowsOf(copy).values()].filter((r) => r.kind === 'eden:room').map((r) => r.name).reverse();
  assert.deepEqual(rooms(), ['room 5', 'room 6', 'room 7', 'room 8']);
  const entries = { 'eden:bench': {}, 'eden:cottage': { building: { rooms: [{ name: 'room_living' }, { name: 'room_kitchen' }, { name: 'room_attic' }, {}] }, text: { room_living: 'Living room', room_kitchen: 'Kitchen' } } };
  rememberRooms(copy, entries);
  assert.deepEqual(rooms(), ['Living room', 'Kitchen', 'room_attic', 'room 8'], 'one without a word goes by its key, as the world has it; one nobody names stays unknown');
  const was = rowsOf(copy);
  rememberRooms(copy, entries); rememberRooms(copy, { ...entries });
  assert.equal(rowsOf(copy), was, 'nothing new: the rows are not read again');
});

test('soulsimulation/soulsimulation#11473: a kind defined or undone reads its own things again and no other', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  let roots = {};
  const copy = { roots: () => JSON.stringify(roots), record: (h) => held.get(h) }, LAMP = 'mine:lamp@1220aa';
  const thing = (n, kind) => put(new Map([[1, [scope, n]], [2, kind], [3, [scope, 1]], [10, []]])), things = [thing(2, 'eden:chair'), thing(3, LAMP)];
  const world = (...kinds) => {
    roots = { 0: put(new Map([[1, [scope, 1]], [2, 'eden:place'], [10, [...kinds, ...things]]])).toString('hex') };
    const rows = rowsOf(copy);
    return [2, 3].map((n) => rows.get(`73636f7065-${n}`));
  };
  const [chair, lamp] = world(), [chair1, lamp1] = world(put(new Map([[1, [scope, 50]], [2, 'souls:kind'], [3, [scope, 1]], [6, new Map([[1, LAMP]])], [10, []]])));
  assert.deepEqual([lamp.entry, lamp1.entry], [undefined, LAMP], 'its thing goes by the kind once it is defined');
  const [chair2, lamp2] = world();
  assert.equal(lamp2.entry, undefined, 'and no more once that is undone');
  assert.ok(chair1 === chair && chair2 === chair, 'the chair is not read again');
});

// soulsimulation/soulsimulation#11540: the world tells no name it was not seeded with, so a room of a creator's own house would be "room 7".
test('the rooms of a house of a creator\'s own go by the names said in its kind', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const pub = [5, new Map([[1, 1]])], digest = (s) => createHash('sha256').update(s).digest(), full = 'mine:tower@1220aa';
  const building = { rooms: [{ id: 'room-0', name: 'room_0' }, { id: 'room-1', name: 'room_1' }] };
  const kind = (record) => put(new Map([[1, [scope, 9]], [2, 'souls:kind'], [6, new Map([[1, full], [2, Buffer.from(record)]])], [10, []]]));
  const room = (n, name) => put(new Map([[1, [scope, n]], [2, 'eden:room'], pub, [6, new Map([[4, digest(name)]])], [10, []]]));
  const rowsWith = (record) => {
    const house = put(new Map([[1, [scope, 4]], [2, full], pub, [10, [room(5, 'hall'), room(6, 'Reading room'), room(7, 'room_1')]]]));
    const root = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [10, [house, kind(record)]]]));
    return [...rowsOf({ roots: () => JSON.stringify({ 0: root.toString('hex') }), record: (h) => held.get(h) }).values()].filter((r) => r.kind === 'eden:room').map((r) => r.name).sort();
  };
  assert.deepEqual(rowsWith(JSON.stringify({ building, text: { room_0: 'hall', room_1: 'Reading room' } })), ['Reading room', 'hall', 'room 7'], 'a name nobody said stays unknown');
  assert.deepEqual(rowsWith(JSON.stringify({ building })), ['room 5', 'room 6', 'room_1'], 'with no word for it a room goes by its key, as the world has it');
  for (const odd of ['not json', '{"building":{"rooms":7}}', '{"building":null}', '{}']) assert.equal(rowsWith(odd).length, 3);
});

// souls#7822 A1: an importer gave a region's zone and its area one import name; a names batch titled the zone and kept
// the import name among its other names. The area, still named only by the import name, goes by the live title in
// every place path `find` and `look` give, and is still found by the import name.
test('souls#7822: a node named only by its import name goes by the live title of its titled twin', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return { raw, h, b: Buffer.from(h, 'hex') }; };
  const ref = (n) => new Map([[21, [scope, n]]]), pub = [5, new Map([[1, 1]])], IMPORT = 'place-region-canal-quarter';
  const digest = (s) => createHash('sha256').update(s).digest();
  const bench = put(new Map([[1, [scope, 6]], [2, 'eden:bench'], [3, [scope, 3]], pub, [6, new Map([[4, ref(61)]])], [10, []]]));
  const body = put(new Map([[1, [scope, 7]], [2, 'souls:body'], [3, [scope, 3]], pub, [6, new Map([[30, ref(71)]])], [10, []]]));
  const zone = put(new Map([[1, [scope, 2]], [2, 'eden:zone'], [3, [scope, 1]], pub, [6, new Map([[4, ref(21)], [101, ref(22)]])], [10, []]]));
  const area = put(new Map([[1, [scope, 3]], [2, 'eden:place'], [3, [scope, 1]], pub, [6, new Map([[4, digest(IMPORT)]])], [10, [bench.b, body.b]]]));
  const ground = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [10, [zone.b, area.b]]]));
  const copy = { roots: () => JSON.stringify({ 0: ground.h }), record: (h) => held.get(h) };
  const raws = [bench.raw, body.raw, zone.raw, area.raw];
  rememberPublicNames(copy, encode(new Map([[22, raws], [26, [[digest(IMPORT), Buffer.from(IMPORT)]]]])));
  const words = (title) => rememberPublicWords(copy, encode(new Map([[22, raws], [27, [[61, 'garden bench'], [71, 'Wren'], [21, title], [22, `canal district\n${IMPORT}`]]
    .map(([n, w]) => [[scope, n], Buffer.from(w)])]])));
  words('Canal Quarter');
  let rows = rowsOf(copy);
  const a = rows.get('73636f7065-3');
  assert.equal(a.name, 'Canal Quarter', 'the area by the title');
  assert.ok(a.aliases.includes(IMPORT), 'and still by its import name among its other names');
  assert.deepEqual(rows.get('73636f7065-6').up.map((u) => u.name), ['Canal Quarter']);
  const found = find(rows.values(), 'garden bench', { path: true }).found;
  assert.equal(found[0].path, 'Canal Quarter / garden bench', 'find: the title in its place path');
  const byImport = find(rows.values(), IMPORT).found.map((r) => r.id);
  assert.ok(byImport.includes('73636f7065-2') && byImport.includes('73636f7065-3'), 'the import name still finds both');
  const look = JSON.stringify(brief(rows, { me: '73636f7065-7' }));
  assert.match(look, /Canal Quarter/, 'look: the room by the title');
  assert.doesNotMatch(look, /place-region/, 'look: never the import name');
  words('Canal Basin');
  rows = rowsOf(copy);
  assert.equal(rows.get('73636f7065-3').name, 'Canal Basin', 'the title changed: so does its twin');
  assert.equal(find(rows.values(), 'garden bench', { path: true }).found[0].path, 'Canal Basin / garden bench');
});

test('#8395: a crew names its world-run parent and each membership has its own join intent', () => {
  const scope = Buffer.alloc(16, 0x73), id = (n) => `${scope.toString('hex')}-${n}`;
  function crew(join, parent) {
    const member = ['mars:front', [scope, 9], [scope, 8], [scope, 7], [scope, join]];
    const fields = new Map([[2, 2], [4, [member]]]);
    if (parent) fields.set(158, parent);
    const wire = encode(new Map([[1, [scope, 3]], [2, 'mars:carry_activity'], [3, [scope, 1]], [6, fields], [10, []]]));
    return rowsOf({ roots: () => '{"0":"crew"}', record: () => wire }).get(id(3));
  }
  const first = crew(20, [scope, 2]), later = crew(21, [scope, 2]);
  assert.equal(first.parent, id(1));
  assert.equal(first.memberActivity, id(2));
  assert.equal(first.members[0].intent, id(20));
  assert.equal(later.members[0].intent, id(21));
  assert.equal(crew(22).memberActivity, undefined);
  assert.equal(crew(23, [[scope, 2], 1]).memberActivity, undefined);
  assert.equal(JSON.parse(JSON.stringify(first)).memberActivity, undefined);
  assert.deepEqual(first.members, [{ role: 'mars:front', body: id(9), soul: id(8) }]);
});

// A body the world carries off its seat has no pose of its own, but a motion with a speed: it is not standing yet.
test('how fast a body moves, by the last motion the world wrote for it', () => {
  const held = new Map(), put = (m) => { const raw = encode(m), h = hashOf(raw); held.set(h, raw); return Buffer.from(h, 'hex'); };
  const motion = (v) => new Map([[2, 5], [5, new Map([[2, [1_000_000, 0, 0]], [3, [1_000_000, 0, 0, 0]]])], [6, v]]);
  const body = (n, more) => put(new Map([[1, [scope, n]], [2, 'souls:body'], [3, [scope, 1]], ...more, [10, []]]));
  const ground = put(new Map([[1, [scope, 1]], [2, 'eden:ground'], [10, [body(2, [[8, motion([300_000, 0, -400_000])]]), body(3, [[8, motion([0, 0, 0])]]), body(4, [])]]]));
  const copy = { roots: () => JSON.stringify({ 0: ground.toString('hex') }), record: (h) => held.get(h) };
  assert.deepEqual([2, 3, 4, 9].map((n) => speedOf(copy, `73636f7065-${n}`)), [500_000, 0, 0, 0]);
});
