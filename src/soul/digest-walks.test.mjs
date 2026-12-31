// "What have you done so far?" after a first hour in Eden: "I did "walk" and "wave"." said nothing of where, and a walk the Soul itself had
// stopped was told as one that did not work.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digest } from './digest.mjs';

const outcome = (n, act, phase, place, name, summary = '') => ({ kind: 'event', value: { type: 'outcome', id: `t${n}`, receiptId: `r${n}`, act, phase, at: `2026-12-30T15:4${n}:00.000Z`, met: [], placeId: place, seen: { [place]: name }, summary } });
const said = (...records) => digest(records, { until: '2026-12-30T16:00:00.000Z' }).lines.map((l) => l.text);

test('a finished walk is where it went, once; one on open ground stays a walk', () => {
  assert.deepEqual(said(outcome(1, 'walk', 'completed', 'p1', 'eden-library-1'), outcome(2, 'walk', 'completed', 'p1', 'eden-library-1'), outcome(3, 'wave', 'completed', 'p1', 'eden-library-1')), ['I went to "eden-library-1".', 'I did "wave".']);
  assert.deepEqual(said(outcome(1, 'walk', 'completed', 'p0', 'ground 1')), ['I did "walk".']);
});

test('a walk its Soul stopped or left for the next act did not fail; one the world ended did', () => {
  assert.deepEqual(said(outcome(1, 'wave', 'completed', 'p1', 'x'), outcome(2, 'walk', 'failed', 'p0', 'ground 1', 'claim-taken'), outcome(3, 'walk', 'failed', 'p0', 'ground 1', 'act.stopped')), ['I did "wave".']);
  assert.deepEqual(said(outcome(1, 'walk', 'failed', 'p0', 'ground 1', 'move.blocked')), ['I tried to "walk"; it did not work.']);
});
