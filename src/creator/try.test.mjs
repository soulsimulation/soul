import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toldTry, tryOf } from './try.mjs';

const GATE = `${'5'.repeat(32)}-7`, ME = `${'5a'.repeat(16)}-1`;

test('#11555: the acts of one try, their arguments, and how many times', () => {
  assert.deepEqual(tryOf([`ring:${GATE}`, 'hard=yes', '--then', `open:${GATE}`, '--again', '2']), { op: 'try', acts: [[`ring:${GATE}`, 'hard=yes'], [`open:${GATE}`]], again: 2 });
  for (const no of [[], ['--then', 'a:b'], ['a:b', '--then'], ['a:b', '--again', '0'], ['a:b', '--again', '25'], ['a:b', '--then', 'c:d', '--again', '13'], ['a:b', '--than', 'c:d']]) assert.throws(() => tryOf(no), { code: 'usage' }, no.join(' '));
});

test('#11555: what each act did or why not, what began by itself, and how it ends', () => {
  const set = (at_ms, field, from, to) => ({ at_ms, did: 'set', id: GATE, kind: 'yard:gate', field, from, to });
  const raw = { stand_in: ME, ran_ms: 64_000, cut_short: false, left_out: 0, rows: [
    { act: 0, answer: 'no', from_ms: 1000, to_ms: 1200, changes: [] },
    { act: 1, answer: 'yes', from_ms: 2000, to_ms: 3500, changes: [set(3400, 'open', false, true), { at_ms: 3400, did: 'moved', id: GATE, kind: 'yard:gate', in: ME, slot: 2 }, { at_ms: 3400, did: 'event', event: 'opened', id: GATE }] },
    { from_ms: 4000, to_ms: 64_000, changes: [set(63_400, 'open', true, false)] }] };
  const a = toldTry(raw, { acts: ['lift', 'open'], read: (f) => (f === 'yes' ? { answer: 1 } : { answer: 2, reason: 'needs-unmet', detail: 'the low bell first' }), nameOf: () => 'the gate' });
  assert.deepEqual(a.tried, [
    { act: 'lift', done: false, code: 'needs-unmet', why: 'the low bell first', took_s: 0.2 },
    { act: 'open', done: true, took_s: 1.5, happened: ['1.4 s: the gate open: no -> yes', '1.4 s: the gate goes to the stand-in, place 2', '1.4 s: the gate tells opened'] }]);
  assert.deepEqual([a.then_by_itself, a.ends, a.watched_s, a.cut_short], [['59.4 s: the gate open: yes -> no'], { 'the gate': { open: false } }, 64, undefined]);
  assert.match(a.say, /nothing in the world has changed/);
});

test('#11555: an act that came to no end, and a try cut short, are said', () => {
  const a = toldTry({ ran_ms: 9000, cut_short: true, left_out: 3, rows: [{ act: 0, from_ms: 0, to_ms: 9000, changes: [] }] }, { acts: ['ring'], read: () => null, nameOf: () => '' });
  assert.equal(a.tried[0].came, 'to no end in the time of a try');
  assert.deepEqual([Boolean(a.cut_short), a.left_out, 'ends' in a], [true, 3, false]);
});
