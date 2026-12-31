// "Why did you stop?" (`cut-short.mjs`), on receipts as a walk in Eden left them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cutShort } from './cut-short.mjs';

const names = { cafe: 'Cafe', lake: 'West Lake', me: 'Ada' }, nameOf = (id) => names[id];
const walk = (sequence, target, ...answers) => ({ sequence, verbs: ['eden:walk'], target, answers: [{ answer: 'accepted' }, ...answers] });
const wave = { sequence: 9, verbs: ['eden:wave'], target: 'me', answers: [{ answer: 'accepted' }, { answer: 'receipt' }] };
const kept = (...rs) => new Map(rs.map((r) => [r.sequence, r]));

test('an act told to stop, one the next act replaced, and one the world ended: which, and why', () => {
  const stopped = kept(walk(4, 'cafe', { answer: 'refused', reason: 'act.stopped', at: 'T1' }), { sequence: 5, verbs: ['souls:cancel'], replaces: 4, answers: [{ answer: 'receipt' }] }, wave);
  assert.deepEqual(cutShort(stopped, nameOf), { sequence: 4, act: 'walk to Cafe', ended: 'T1', why: 'it was told to stop (`stop`)' });
  assert.equal(cutShort(kept(walk(4, 'lake', { answer: 'refused', reason: 'claim-taken' }), walk(5, 'cafe')), nameOf).why, 'the next act took its place: walk to Cafe');
  assert.equal(cutShort(kept(walk(4, 'lake', { answer: 'refused', reason: 'move.blocked', detail: 'the way is shut' })), nameOf).why, 'the way is shut');
});

test('one refused at once took nobody\'s place, and an end of the world\'s own is not the stop\'s', () => {
  const sit = { sequence: 5, verbs: ['eden:sit'], target: 'cafe', answers: [{ answer: 'refused', reason: 'place.taken' }] }, ended = walk(4, 'lake', { answer: 'refused', reason: 'claim-taken' });
  assert.equal(cutShort(kept(ended, sit, walk(6, 'cafe')), nameOf).why, 'the next act took its place: walk to Cafe');
  assert.equal(cutShort(kept(ended, sit), nameOf).why, 'a newer act or a leave of its own ended it');
  const stop = { sequence: 5, verbs: ['souls:cancel'], replaces: 4, answers: [{ answer: 'receipt' }] };
  assert.equal(cutShort(kept(walk(4, 'lake', { answer: 'refused', reason: 'move.blocked', detail: 'the way is shut' }), stop), nameOf).why, 'the way is shut');
});

test('nothing went on and ended early: an act done, one refused at once, one still going', () => {
  assert.equal(cutShort(kept(wave, { sequence: 10, verbs: ['eden:sit'], answers: [{ answer: 'refused', reason: 'x' }] }, walk(11, 'cafe')), nameOf), null);
  assert.equal(cutShort(new Map(), nameOf), null);
});
