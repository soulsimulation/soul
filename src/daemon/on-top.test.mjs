// Where a thing set down rests on a top, said from the copy's rows (./on-top.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { restsOn } from './on-top.mjs';

const id = (n) => `${'0'.repeat(32)}-${n}`, ONE = 2 ** 30, yaw = (deg) => { const a = (deg * Math.PI) / 360; return [Math.round(Math.cos(a) * ONE), 0, Math.round(Math.sin(a) * ONE), 0]; };
const [ROOM, TABLE, POT, BODY] = [1, 2, 3, 4].map(id);
const long = { geometry: { tops: [{ top_mm: 760, size_mm: [2760, 860], at_mm: [0, 0] }], solids_mm: [[0, 0, 1380, 430, 0, 730, 760]] } };
const KINDS = { 'a:long': long, 'a:round': { geometry: { tops: [{ top_mm: 750, size_mm: [690, 570] }] } } };
/** The pot at `at` metres in the room, a table in the room at 10,0,-5 turned `turn`. */
const said = (at, { turn = 0, kind = 'a:long', fields = new Map(), pot = {}, kinds = KINDS, anchor = TABLE, table = {} } = {}) => {
  const rows = new Map([
    [ROOM, { id: ROOM, name: 'Hall', kind: 'a:room', parent: null, pos: [0, 0, 0] }],
    [TABLE, { id: TABLE, name: 'Long table', kind, parent: ROOM, pos: [10e6, 0, -5e6], rot: yaw(turn), fields, ...table }],
    [BODY, { id: BODY, soul: 's_x', kind: 'a:body', parent: ROOM, pos: [10e6, 0, -5e6] }],
    [POT, { id: POT, name: 'Pot', kind: 'a:pot', parent: ROOM, pos: at.map((m) => Math.round(m * 1e6)), ...pot }],
  ]);
  return restsOn(rows, kinds, POT, anchor);
};

test('on a long top: how far from its middle and from its nearer end, by the compass', () => {
  const on = `on "Long table" (${TABLE}), `;
  assert.equal(said([10, 0.76, -5]), `${on}in its middle, 1.38 m from its E end`);
  assert.equal(said([10.98, 0.76, -5]), `${on}0.98 m E of its middle, 0.40 m from its E end`);
  assert.equal(said([9.02, 0.76, -5]), `${on}0.98 m W of its middle, 0.40 m from its W end`);
  // turned a quarter, its long side lies north and south
  assert.equal(said([10, 0.76, -5.98], { turn: 90 }), `${on}0.98 m N of its middle, 0.40 m from its N end`);
  assert.equal(said([10, 0.76, -4.02], { turn: -90 }), `${on}0.98 m S of its middle, 0.40 m from its S end`);
  // made twice as large
  assert.equal(said([11.96, 1.52, -5], { fields: new Map([[23, 2_000_000]]) }), `${on}1.96 m E of its middle, 0.80 m from its E end`);
});

test('on a top that is not long: from its nearest edge; and as a child of the top, in its own frame', () => {
  assert.equal(said([10, 0.75, -4.8], { kind: 'a:round' }), `on "Long table" (${TABLE}), 0.20 m S of its middle, 0.09 m from its S edge`);
  assert.equal(said([0.98, 0.76, 0], { pot: { parent: TABLE }, anchor: null }), `on "Long table" (${TABLE}), 0.98 m E of its middle, 0.40 m from its E end`);
});

test('a box of its own that is turned counts as it lies; its own boxes stand for its kind\'s', () => {
  const fields = new Map([[12, [[0, 0, 1000, 200, 90_000, 0, 500]]]]);
  assert.equal(said([10, 0.5, -5.7], { kind: 'a:other', fields }), `on "Long table" (${TABLE}), 0.70 m N of its middle, 0.30 m from its N end`);
});

test('on a sill: as wide and as high as the thing itself says, where it has no other top', () => {
  const sill = new Map([[8, 1000], [10, 900]]), at = (x, y, z, more = {}) => said([x, y, z], { kind: 'a:window', fields: sill, kinds: { 'a:window': {} }, ...more });
  assert.equal(at(10.2, 0.9, -5), `on "Long table" (${TABLE}), 0.20 m E of its middle, 0.30 m from its E end`);
  assert.equal(at(10, 0.9, -5.2, { turn: 90 }), `on "Long table" (${TABLE}), 0.20 m N of its middle, 0.30 m from its N end`);
  for (const [x, y, z] of [[10.6, 0.9, -5], [10, 0.9, -4.7], [10, 0, -5]]) assert.equal(at(x, y, z), null);
  assert.equal(at(10, 0.9, -5, { fields: new Map([[8, 1000]]) }), null, 'no height said');
  assert.equal(at(10, 0.9, -5, { kind: 'a:long', kinds: KINDS }), null, 'it has a top, and the thing is not on that');
});

test('nothing is said where the copy does not show it on a top', () => {
  assert.equal(said([10, 0, -5]), null, 'under it');
  assert.equal(said([12, 0.76, -5]), null, 'beside it');
  assert.equal(said([0, 0.76, 0], { pot: { parent: BODY } }), null, 'in a hand');
  assert.equal(said([10, 0.76, -5], { pot: { moving: true } }), null, 'on its way');
  assert.equal(said([10, 0.76, -5], { table: { rot: [ONE, 0, 0, ONE / 4] } }), null, 'a top that is not level');
  assert.equal(said([10, 0.76, -5], { kinds: {} }), null, 'a kind this client does not hold');
  assert.equal(said([10, 0.76, -5], { anchor: id(9) }), null, 'an anchor the copy lacks, in a room with no top');
});
