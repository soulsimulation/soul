import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeCheck } from './in-place.mjs';
import { whereOf } from '../brief/brief.mjs';

const M = 1_000_000;
const square = [[-1500,-1500], [1500,-1500], [1500,1500], [-1500,1500]];
const room = (id, x, extra = {}) => ({ id, kind: 'eden:room', parent: 'f', pos: [x * M,100000,0], outline: square, ...extra });
function scene(x, z, rooms, parent = 'f') {
  const all = [
    { id: 'f', kind: 'eden:floor', parent: 'house' },
    { id: 'u', kind: 'eden:floor', parent: 'house', level: 1 },
    { id: 'house', kind: 'eden:house' },
    { id: 'b', kind: 'souls:body', parent, pos: [x * M,100000,z * M] },
    ...rooms,
  ];
  return new Map(all.map((r) => [r.id, r]));
}
const inRoom = (rows, id = 'a') => placeCheck(rows, {}, 'b', id)?.in_place;

test('a standing body is inside its own room and still on its floor and in the house', () => {
  const rows = scene(-1, 0, [room('a', 0), room('b2', 4), room('above', 0, { parent: 'u' })]);
  assert.equal(whereOf(rows, 'b').room.id, 'a');
  for (const id of ['a', 'f', 'house']) assert.equal(inRoom(rows, id), true);
  for (const id of ['above', 'b2', 'u']) assert.equal(inRoom(rows, id), false);
});

test('rotation is relative to this floor, with either winding and scaled quaternions', () => {
  const outline = [[0,0], [2000,0], [2000,600], [0,600]];
  for (const ring of [outline, [...outline].reverse()]) {
    const a = room('a', 4, { pos: [4*M,100000,2*M], outline: ring, rot: [12,0,12,0] });
    assert.equal(inRoom(scene(4.3, 1, [a])), true);
    assert.equal(inRoom(scene(5, 2.3, [a])), false);
    assert.equal(inRoom(scene(4, 1, [a])), false);
  }
});

test('a walk receipt gives no credit for a nearby doorway, side, corner or shared edge', () => {
  const a = room('a', 0);
  const gap = scene(2, 0, [a, room('other', 4)]);
  assert.equal(whereOf(gap, 'b').room.id, 'a');
  assert.equal(inRoom(gap), false);
  for (const x of [1.5, 1.500001, 1.499999]) for (const z of [0, 1.5]) {
    const rows = scene(x, z, [a, room('other', 3)]);
    assert.equal(inRoom(rows), false);
    assert.equal(inRoom(rows, 'other'), false);
  }
  assert.equal(inRoom(scene(1.499, 0, [a])), true);
});

test('overlapping rooms, including boundaries of a sibling, never depend on order', () => {
  for (const x of [0, 0.5, 1.5]) {
    const a = room('a', 0), c = room('c', x);
    for (const options of [[a,c],[c,a]]) for (const id of ['a','c']) assert.equal(inRoom(scene(0,0,options), id), false);
  }
});

test('decline uncertain or unsupported room geometry, including malformed siblings', () => {
  for (const extra of [
    { outline: undefined }, { outline: [] }, { outline: [[1,2],[3,4]] },
    { outline: [null,...square] }, { outline: [[NaN,0],...square] }, { outline: [...square,square[0]] },
    { outline: [...square,...square] }, { outline: [square[0],square[2],square[1],square[3]] },
    { outline: [[0,1500],[870,-1200],[-1420,460],[1420,460],[-870,-1200]] },
    { outline: [[-10,-10],[10,-10],[0,0],[10,10],[-10,10]] },
    { pos: undefined }, { pos: [0,0] }, { pos: [1,0,null] }, { pos: [Infinity,0,0] },
    { rot: null }, { rot: [0,0,0,0] }, { rot: [1,1,0,0] }, { rot: [1,0,0] },
  ]) {
    assert.equal(inRoom(scene(0,0,[room('a',0,extra)])), false);
    assert.equal(inRoom(scene(0,0,[room('a',0),room('other',4,extra)])), false);
  }
});

test('a sibling room needs an observed body directly on the same known floor', () => {
  const rows = scene(0,0,[room('a',0)]);
  for (const pos of [undefined, [], [0,0,NaN], [0,0,'0']]) {
    rows.get('b').pos = pos;
    assert.equal(inRoom(rows), false);
  }
  rows.get('b').pos = [0,0,0];
  rows.delete('f');
  assert.equal(inRoom(rows), false);
  for (const kind of ['eden:ground', 'eden:stair_flight', 'eden:chair']) {
    rows.set('f', { id:'f', kind });
    assert.equal(inRoom(rows), false);
  }
  const seat = { id:'seat', parent:'a', kind:'eden:chair' };
  assert.equal(inRoom(scene(4,4,[room('a',0),seat], 'seat')), true);
});
