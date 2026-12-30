// soulsimulation/soulsimulation#9634: a thing an edit moved past the edge of what it stood on is said to be in the air,
// with the command that sets it down on what that stood on; and nothing is said wherever something may hold it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offTop, withOffTop } from './off-top.mjs';

const M = 1_000_000, Q = 2 ** 30, EAST = [Math.round(Math.SQRT1_2 * Q), 0, Math.round(Math.SQRT1_2 * Q), 0];
const um = (x, y, z) => [x, y, z].map((v) => Math.round(v * M));
const ring = (h) => [[-h, -h], [h, -h], [h, h], [-h, h]];
const KINDS = {
  table: { geometry: { solids_mm: [[0, 0, 600, 400, 0, 720, 750], [0, 0, 50, 50, 0, 0, 720]] } },
  tray: { geometry: { solids_mm: [[0, 0, 200, 150, 0, 0, 30]] } },
  shelf: { geometry: { bounds_mm: [900, 2000, 300] } },
  wall: { geometry: { bounds_mm: [4000, 2500, 200] } },
  cup: { geometry: { bounds_mm: [80, 100, 80] } }, house: {}, deck: {}, place: {}, body: {}, ground: {}, floor: {}, room: {},
  low: { geometry: { solids_mm: [[0, 0, 300, 300, 0, 0, 700]] } },
  bench: { geometry: { solids_mm: [[0, 0, 600, 200, 0, 0, 450]] } },
  plank: { geometry: { bounds_mm: [2000, 30, 200] } },
};
/** A lawn 1 m up with a table, turned a quarter; a house whose upstairs room, 4 m up, has two tables and a shelf. */
const world = () => ({
  g: { parent: 'world', kind: 'ground', fields: { 25: [] } },
  lawn: { parent: 'g', kind: 'table', pos: um(10, 1, 20), rot: EAST, fields: {}, slots: [[1, 300, 750, 0, 0], [2, 0, 300, 0, 0]] },
  mug: { parent: 'lawn', kind: 'cup', pos: um(0, 0.75, 0), fields: {} },
  house: { parent: 'g', kind: 'house', pos: um(50, 1, 50), fields: {} },
  floor: { parent: 'house', kind: 'floor', fields: { 14: [[3000, ring(5000)]] } },
  room: { parent: 'floor', kind: 'room', pos: um(0, 3, 0), fields: { 11: ring(5000) } },
  desk: { parent: 'room', kind: 'table', pos: um(1, 0, 1), fields: {} },
  second: { parent: 'room', kind: 'table', pos: um(2.2, 0, 1), fields: {} },
  tray: { parent: 'desk', kind: 'tray', pos: um(0.3, 0.75, 0), fields: {} },
  cup: { parent: 'desk', kind: 'cup', pos: um(0, 0.75, 0), fields: {} },
  spoon: { parent: 'tray', kind: 'cup', pos: um(0, 0.03, 0), fields: {} },
  case: { parent: 'room', kind: 'shelf', pos: um(-3, 0, -3), fields: {}, slots: [[1, 300, 565, 20, 0]] },
  book: { parent: 'case', kind: 'cup', slot: 1, fields: {} },
  coat: { parent: 'wall', kind: 'cup', pos: um(0, 1.6, 0.1), fields: {} },
  wall: { parent: 'room', kind: 'wall', pos: um(0, 0, -4.8), fields: {} },
});
const move = (node, x, y, z, more = {}) => ({ op: 'move', node, at: um(x, y, z), ...more });
const off = async (ops, rows = world(), lift = () => M) => offTop([ops].flat(), { all: new Map(Object.entries(rows)), entryOf: (k) => KINDS[k], lift: async () => lift });
const things = async (...a) => (await off(...a)).things;
const NONE = [];

test('past its table\'s edge it is set down on what the table stands on: upstairs the room\'s floor, on the lawn the ground', async () => {
  assert.deepEqual(await things(move('cup', 0, 0.75, 1)), [{ id: 'cup', over: 0.75, in: 'room', at: [1, 2] }]);
  // the lawn's table is turned a quarter: its own +x is the ground's -z
  assert.deepEqual(await things(move('mug', 2, 0.75, 0)), [{ id: 'mug', over: 0.75, in: 'g', at: [10, 18] }]);
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), world(), () => 0.5 * M), [{ id: 'mug', over: 1.25, in: 'g', at: [10, 18] }], 'where the ground falls away');
});

test('past its tray\'s edge it is set down on the table the tray stands on, or past that too, on the floor', async () => {
  assert.deepEqual(await things(move('spoon', -0.5, 0.03, 0)), [{ id: 'spoon', over: 0.03, in: 'desk', at: [-0.2, 0.75, 0] }]);
  assert.deepEqual(await things(move('spoon', 0, 0.03, 1)), [{ id: 'spoon', over: 0.78, in: 'room', at: [1.3, 2] }]);
});

test('soulsimulation/soulsimulation#9791: nothing is said of a moved thing of a kind not held: how far it reaches is not known', async () => {
  const plank = (kind) => ({ ...world(), long: { parent: 'desk', kind, pos: um(0, 0.75, 0), fields: {} } });
  assert.equal((await things(move('long', 0, 0.75, 1), plank('cup'))).length, 1, 'one that is held');
  assert.deepEqual(await things(move('long', 0, 0.75, 1), plank('mine:plank')), NONE);
});

test('nothing is said of one that something may hold: its own top, a second table, a tray, a high floor, the ground, a box round it', async () => {
  assert.deepEqual(await things([move('cup', 0.5, 0.75, 0.3), move('mug', 0.6, 0.75, -0.4)]), NONE, 'on the top still, and at its corner');
  assert.deepEqual(await things(move('cup', 1.2, 0.75, 0)), NONE, 'on the second table, against the first');
  assert.deepEqual(await things(move('cup', 0.3, 0.78, 0)), NONE, 'on the tray');
  assert.deepEqual(await things(move('cup', 0, 0, 1)), NONE, 'on the floor already');
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), world(), (x, z) => (z < 19 * M ? 1.75 * M : M)), NONE, 'where the ground rises to it');
  assert.deepEqual(await things(move('cup', -4, 0.75, -4)), NONE, 'in the shelf\'s one box, which may have a board there');
  const deck = { ...world(), deck: { parent: 'g', kind: 'deck', pos: um(10, 0, 18), fields: { 14: [[1750, ring(1000)]] } } };
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), deck), NONE, 'on a deck beside it');
});

test('one out of a slot counts only where the slot\'s own point is on a known top', async () => {
  assert.deepEqual(await things(move('book', 0.2, 0.565, 0)), NONE, 'moved along the shelf it was on');
  assert.deepEqual(await things(move('book', 2, 0.565, 0)), NONE, 'and off it: whether it stood on a board is not known');
  const at = (slot) => ({ ...world(), mug: { parent: 'lawn', kind: 'cup', slot, fields: {} } });
  assert.equal((await things(move('mug', 2, 0.75, 0), at(1))).length, 1, 'a slot on the table\'s top');
  assert.deepEqual([await things(move('mug', 2, 0.3, 0), at(2)), await things(move('mug', 2, 0.3, 0), at(9))], [NONE, NONE], 'one under it, and one the table does not have');
});

test('nothing is said where the place under it is not known, or the edit does more than move', async () => {
  assert.deepEqual(await things(move('coat', 3, 1.6, 0.1)), NONE, 'what hung on a wall stood on no top');
  assert.deepEqual(await things(move('cup', 9, 0.75, 0)), NONE, 'past the room\'s own walls');
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), world(), () => null), NONE, 'off the world\'s ground');
  const held = { ...world(), lawn: { ...world().lawn, parent: 'ada' }, ada: { parent: 'g', kind: 'body', pos: um(0, 1, 0), fields: {} } };
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), held), NONE, 'its table in something of no known shape');
  for (const other of [{ op: 'place', in: 'room', kind: 'table', at: um(1, 0, 2) }, { op: 'remove', node: 'second' }, move('book', 0, 0, 0, { slot: 1 })]) {
    assert.deepEqual(await things([move('cup', 0, 0.75, 1), other]), NONE, other.op);
  }
});

test('nothing is said where something lies between the thing and the place under it, or holds one side of it', async () => {
  const beside = (id, more) => ({ ...world(), [id]: { parent: 'g', pos: um(10, 1, 18), fields: {}, ...more } });
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), beside('side', { kind: 'low' })), NONE, 'over a side table 5 cm lower');
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), beside('bench', { kind: 'bench' })), NONE, 'over a bench');
  assert.deepEqual(await things(move('mug', 0, 1.75, 0)), NONE, 'raised over its own table');
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), { ...world(), stool: { parent: 'room', kind: 'bench', pos: um(1, 0, 2), fields: {} } }), NONE, 'over a bench in the room');
  // what stands on a deck is in the ground, 3 m up
  const deck = { ...world(), deck: { parent: 'g', kind: 'deck', pos: um(10, 1, 20), fields: { 14: [[3000, ring(4000)]] } } };
  deck.lawn = { ...deck.lawn, pos: um(10, 4, 20) };
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), deck), NONE, 'off a table on a deck, over the deck still');
  assert.deepEqual(await things(move('mug', 6, 0.75, 0), deck), [{ id: 'mug', over: 3.75, in: 'g', at: [10, 14] }], 'and past the deck\'s edge');
  // two tables 1.4 m apart in the middle of a gap, a plank 2 m long over it
  const gap = { ...world(), other: { parent: 'g', kind: 'table', pos: um(10, 1, 17), rot: EAST, fields: {} }, plank: { parent: 'lawn', kind: 'plank', pos: um(0, 0.75, 0), fields: {} } };
  assert.deepEqual(await things(move('plank', 1.5, 0.75, 0), gap), NONE, 'across two tables');
  assert.deepEqual(await things(move('plank', 1.5, 0.75, 0), Object.fromEntries(Object.entries(gap).filter(([k]) => k !== 'other'))), NONE, 'one end on its own table still');
  assert.equal((await things(move('plank', 3, 0.75, 0), Object.fromEntries(Object.entries(gap).filter(([k]) => k !== 'other')))).length, 1, 'and wholly off it');
});

test('nothing is said over a stairwell, half over one, or over a pond', async () => {
  const well = { ...world(), floor: { ...world().floor, fields: { 14: [[3000, [[-5000, -5000], [500, -5000], [500, 5000], [-5000, 5000]]], [3000, [[1500, -5000], [5000, -5000], [5000, 5000], [1500, 5000]]]] } } };
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), well), NONE, 'the floor has no surface there');
  assert.deepEqual(await things(move('cup', 0.52, 0.75, 1), well), NONE, 'one side of it over the edge');
  assert.equal((await things(move('cup', 0.6, 0.75, 1), well)).length, 1, 'past the well');
  assert.deepEqual(await things(move('plank', 0, 0.75, 1), { ...well, plank: { parent: 'desk', kind: 'plank', pos: um(0, 0.75, 0), fields: {} } }), NONE, 'a plank with an end on each side of it');
  const pond = (fields) => ({ ...world(), pond: { parent: 'g', kind: 'place', pos: um(10, 0, 18), fields: { 18: 1200, ...fields } } });
  assert.deepEqual([await things(move('mug', 2, 0.75, 0), pond({ 11: ring(1000) })), await things(move('mug', 2, 0.75, 0), pond({ 16: [[-5000, 0], [5000, 0]], 17: 1000 }))], [NONE, NONE], 'a pond\'s ring, a river\'s line');
  assert.equal((await things(move('mug', 3, 0.75, 0), pond({ 11: ring(500) }))).length, 1, 'past the pond');
});

test('nothing is said over, under or at the end of a flight of stairs, whichever way it runs', async () => {
  const flight = (path) => ({ ...world(), floor: { ...world().floor, fields: { ...world().floor.fields, 21: [['link', 'stairs', 'up', 900, 3000, 6000, path]] } } });
  // the cup at 1,2 in the room's plan, over a tread, beside the flight and past its foot
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), flight([[-1000, 2000], [3000, 2000]])), NONE, 'over it');
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), flight([[-1000, 0], [3000, 4000]])), NONE, 'one across the room');
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), flight([[1200, 2000], [4000, 2000]])), NONE, 'at its foot');
  assert.deepEqual(await things(move('cup', 0, 0.75, 1), flight([[1000, -4000], [1000, -1000], [1000, 1900]])), NONE, 'at the end of one that turns');
  assert.equal((await things(move('cup', 0, 0.75, 1), flight([[-1000, 3000], [3000, 3000]]))).length, 1, 'clear of it');
});

test('nothing is said of one with an edge over water, with something wide on it, near a thing of a kind not held, or aboard something under way', async () => {
  const plank = { parent: 'lawn', kind: 'plank', pos: um(0, 0.75, 0), fields: {} }, water = { parent: 'g', kind: 'place', pos: um(10, 0, 16.4), fields: { 18: 1200, 11: ring(1000) } };
  assert.deepEqual(await things(move('plank', 3, 0.75, 1, { orientation: EAST }), { ...world(), plank, water: { ...water, pos: um(12.2, 0, 17) } }), NONE, 'its middle on the bank');
  // a tray's own outline is clear of the bench, the plank on it is not
  const load = { ...world(), board: { parent: 'lawn', kind: 'tray', pos: um(0, 0.75, 0), fields: {} }, plank: { parent: 'board', kind: 'plank', pos: um(0, 0.03, 0), fields: {} }, bench: { parent: 'g', kind: 'bench', pos: um(10, 1, 16.6), rot: EAST, fields: {} } };
  assert.deepEqual(await things(move('board', 3, 0.75, 0), load), NONE, 'what it holds is over a bench');
  assert.equal((await things(move('board', 3, 0.75, 0), { ...load, bench: { ...load.bench, pos: um(16, 1, 16.6) } })).length, 1, 'and clear of it');
  const strange = (kind, fields = {}) => ({ ...world(), new: { parent: 'g', kind, pos: um(10.5, 1, 18), fields } });
  assert.deepEqual(await things(move('mug', 2, 0.75, 0), strange('mine:bench')), NONE, 'its shape is not known');
  assert.equal((await things(move('mug', 2, 0.75, 0), strange('mine:bench', { 12: [[0, 0, 100, 100, 0, 0, 400]] }))).length, 1, 'one that says its own shape');
  assert.equal((await things(move('mug', 2, 0.75, 0), strange('eden:place'))).length, 1, 'no thing at all');
  for (const more of [{ fields: { 80: 'a course' } }, { soul: 's_ada' }]) {
    const w = world(); w.barge = { parent: 'g', kind: 'table', pos: um(10, 1, 20), fields: {}, ...more }; w.lawn = { ...w.lawn, parent: 'barge', pos: um(0, 0.75, 0) };
    assert.deepEqual(await things(move('mug', 2, 0.75, 0), w), NONE, Object.keys(more)[0]);
  }
});

test('the edit\'s other moves count as it leaves them: a table moved under the cup, and one moved from under it', async () => {
  assert.deepEqual(await things([move('cup', 0, 0.75, 1), move('second', 1, 0, 2)]), NONE);
  assert.equal((await things([move('cup', 1.2, 0.75, 0), move('second', 4, 0, 4)])).length, 1);
});

test('the most an answer names, the rest counted; the words name the first command, to run as printed', async () => {
  const rows = world(), ops = [];
  for (let i = 0; i < 20; i++) { rows[`c${i}`] = { parent: 'desk', kind: 'cup', pos: um(0, 0.75, 0), fields: {} }; ops.push(move(`c${i}`, i / 10 - 1, 0.75, 2)); }
  const many = await off(ops, rows);
  assert.deepEqual([many.things.length, many.more], [16, 4]);
  const ids = { ok: true, off_top: ['1-7'] };
  assert.equal(withOffTop(ids, 'ada'), ids, 'the bare ids `define --instead` names are left as they are');
  const all = withOffTop({ ok: true, off_top: many.things, off_top_more: many.more }, 'ada');
  assert.match(all.warning, /^nothing is under 20 things there, beside what each stood on, 0\.75 m up; .*, and the first 16 have a fix$/);
  const one = withOffTop({ ok: true, warning: 'before', off_top: await things(move('cup', 0, 0.75, 1)) }, 'ada');
  assert.match(one.warning, /^before\. nothing is under it there, beside what it stood on, 0\.75 m up; `.* god move cup --in room --at 1,2 --creator ada` sets it down below$/);
  assert.deepEqual(Object.keys(one.off_top[0]), ['id', 'over', 'fix']);
  const quiet = { ok: true };
  assert.equal(withOffTop(quiet), quiet);
});
