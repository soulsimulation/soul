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
  cup: { geometry: { bounds_mm: [80, 100, 80] } },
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

test('the edit\'s other moves count as it leaves them: a table moved under the cup, and one moved from under it', async () => {
  assert.deepEqual(await things([move('cup', 0, 0.75, 1), move('second', 1, 0, 2)]), NONE);
  assert.equal((await things([move('cup', 1.2, 0.75, 0), move('second', 4, 0, 4)])).length, 1);
});

test('the most an answer names, the rest counted; the words name the first command, to run as printed', async () => {
  const rows = world(), ops = [];
  for (let i = 0; i < 20; i++) { rows[`c${i}`] = { parent: 'desk', kind: 'cup', pos: um(0, 0.75, 0), fields: {} }; ops.push(move(`c${i}`, i / 10 - 1, 0.75, 2)); }
  const many = await off(ops, rows);
  assert.deepEqual([many.things.length, many.more], [16, 4]);
  const all = withOffTop({ ok: true, off_top: many.things, off_top_more: many.more }, 'ada');
  assert.match(all.warning, /^nothing is under 20 things there, beside what each stood on, 0\.75 m up; .*, and the first 16 have a fix$/);
  const one = withOffTop({ ok: true, warning: 'before', off_top: await things(move('cup', 0, 0.75, 1)) }, 'ada');
  assert.match(one.warning, /^before\. nothing is under it there, beside what it stood on, 0\.75 m up; `.* god move cup --in room --at 1,2 --creator ada` sets it down below$/);
  assert.deepEqual(Object.keys(one.off_top[0]), ['id', 'over', 'fix']);
  const quiet = { ok: true };
  assert.equal(withOffTop(quiet), quiet);
});
