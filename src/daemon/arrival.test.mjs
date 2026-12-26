import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ARRIVES_MS, joinStands } from './arrival.mjs';

test('a new Soul\'s own join: on its way only while something can still answer it', () => {
  const now = { held: false, here: true, answer: undefined, ms: 50 }, late = ARRIVES_MS + 1;
  for (const [how, was, is] of [
    ['sent on this connection', {}, 'going'],
    ['taken up, not done yet', { answer: 'accepted' }, 'going'],
    ['done, its body not here yet', { answer: 'receipt' }, 'going'],
    ['held for the sign-in, however long that takes', { held: true, here: false, ms: late }, 'held'],
    ['refused by the world', { answer: 'refused' }, 'refused'],
    ['its time over before the world read it', { answer: 'unread' }, 'refused'],
    ['done long ago, and the Soul is gone since', { answer: 'receipt', ms: late }, 'landed'],
    ['its connection cut before an answer', { here: false }, 'lost'],
    ['no answer on this connection either', { ms: late }, 'lost'],
    ['sent by the client before this one', { here: false, ms: null }, 'lost'],
  ]) assert.equal(joinStands({ ...now, ...was }), is, how);
});
