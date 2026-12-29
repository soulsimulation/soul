import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ARRIVES_MS, joinStands, sendJoin } from './arrival.mjs';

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

test('the join is written down whole: a client stopped right after any write still knows which it was', () => {
  const state = { sequence: 0, unanswered: [] }, disk = [], save = () => disk.push(JSON.parse(JSON.stringify(state)));
  // as the daemon sends (`sendIntent`, `send`): numbered, written down, then gone
  const send = () => { state.sequence++; state.unanswered.push(state.sequence); save(); return { sequence: state.sequence }; };
  assert.equal(sendJoin(state, 1, send).sequence, 1);
  assert.deepEqual(disk, [{ sequence: 1, unanswered: [1], arrived: true, arrival: 1 }], 'one write, and it says which');
  const again = disk[0]; // started again from there: the join is known as lost, and goes again under its own number
  assert.equal(joinStands({ held: false, here: false, answer: undefined, ms: null }), 'lost');
  assert.equal(again.sequence === again.arrival && sendJoin(again, 2, () => ({ sequence: ++again.sequence })).sequence, 2);
  assert.equal(again.arrival, 2);
  const fresh = { sequence: 0 };
  assert.throws(() => sendJoin(fresh, 1, () => { throw new Error('refused before it went'); }), /before it went/);
  assert.deepEqual([fresh.arrived, fresh.arrival], [undefined, undefined], 'nothing went, nothing is noted');
});
