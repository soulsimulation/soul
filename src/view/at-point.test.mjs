// A walk to a point says whether the Soul came to the point (`at-point.mjs`), as the world's end of the walk has it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AT_POINT_MM, walkEnd, pointCheck } from './at-point.mjs';

const hex = (t) => Buffer.concat([Buffer.from([0x40 + t.length]), Buffer.from(t)]).toString('hex');
const DONE = { answer: 'receipt' }, names = { door: 'kitchen house', bo: 'Bo' }, name = (id) => names[id];

test('done at the point is in place; done metres off, behind a wall, is not, and says how far and why', () => {
  assert.deepEqual(pointCheck(DONE, walkEnd({ 7: 0 }), name), { in_place: true });
  const off = pointCheck(DONE, walkEnd({ 7: 6295, 9: 'door', 10: hex('doorway') }), name);
  assert.equal(off.in_place, false);
  assert.match(off.why, /^you stand 6\.3 m from that point: it lies in the doorway of "kitchen house" \(door\), which is kept free/);
});

test('the line is the world\'s own, in whole millimetres, not the rounded metres of the answer', () => {
  assert.equal(AT_POINT_MM, 400);
  assert.equal(pointCheck(DONE, walkEnd({ 7: 400 }), name).in_place, true);
  assert.equal(pointCheck(DONE, walkEnd({ 7: 401 }), name).in_place, false);
});

test('held off by another body, by a passage of a thing the copy does not name, or by nothing told: each says so', () => {
  assert.match(pointCheck(DONE, walkEnd({ 7: 700, 11: 'bo' }), name).why, /0\.7 m from that point: Bo \(bo\) is there/);
  assert.match(pointCheck(DONE, walkEnd({ 7: 900, 9: 'x', 10: hex('stairs') }), name).why, /in the stairs of one your copy does not name \(x\)/);
  assert.match(pointCheck(DONE, walkEnd({ 7: 900 }), name).why, /0\.9 m from that point: the walk ended there/);
});

test('a table stands at the point: the walk went beside it, and no passage is told (soulsimulation#11675)', () => {
  const end = walkEnd({ 7: 920, 9: 'cd-7', 10: hex('thing') });
  assert.deepEqual(pointCheck(DONE, end, (id) => ({ 'cd-7': 'dining table' })[id]), { in_place: false, why: 'you stand 0.9 m from that point: "dining table" (cd-7) stands there, and this is beside it' });
  assert.match(pointCheck(DONE, end, name).why, /: one your copy does not name \(cd-7\) stands there/);
});

test('refused short of the point is not in place; where the world has not said where it ended, nothing is said', () => {
  assert.deepEqual(pointCheck({ answer: 'refused', reason: 'walk.stopped-short' }, null, name), { in_place: false });
  for (const [answer, end] of [[{ answer: 'refused', reason: 'claim-taken' }, null], [DONE, null], [DONE, { mm: NaN }], [{ answer: 'accepted' }, { mm: 0 }], [undefined, null]]) assert.equal(pointCheck(answer, end, name), null);
});
