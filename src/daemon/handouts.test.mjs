// soulsimulation/soulsimulation#11913: when what a command was handed counts as told, and when it is given back.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Handouts, stillAsked } from './handouts.mjs';

const log = (o = {}) => { const got = []; return { got, h: new Handouts({ back: (x) => got.push(`back ${x.w}`), late: (x) => got.push(`late ${x.w}`), ...o }) }; };

test('printed: done with; nobody read it, or no word within the time: given back, once', async () => {
  const { got, h } = log({ within: 30 });
  h.give('a', { w: 1 }); h.sent('a'); h.read('a');
  h.give('b', { w: 2 }); h.sent('b'); h.back('b'); h.back('b');
  h.give('c', { w: 3 }); h.sent('c');
  await new Promise((ok) => setTimeout(ok, 60));
  assert.deepEqual(got, ['back 2', 'back 3']);
});

test('the time counts from the answer: a slow one is not given back before it went out', () => {
  const { got, h } = log(), t = Date.now();
  h.give('a', { w: 1 }); h.stale(t + 60_000);
  assert.deepEqual(got, []);
  h.sent('a', t); h.stale(t + 1000); h.stale(t + 2000);
  assert.deepEqual(got, ['back 1']);
});

test('a word that comes after it was given back lets go of it again; one that named no hand-out is told at once', () => {
  const { got, h } = log();
  h.give('a', { w: 1 }); h.sent('a'); h.back('a'); h.read('a'); h.read('a');
  h.give(undefined, { w: 2 }); h.sent(undefined); h.stale(Date.now() + 60_000);
  assert.deepEqual(got, ['back 1', 'late 1']);
});

test('an invitation nobody read comes back while it is open: not once its time is up, or it lapsed', () => {
  const e = { kind: 'conversation', what: 'invited', conversation: 'c1', open_s: 30 }, log = [{ n: 1, ...e }, { n: 2, kind: 'heard' }], came = new Map([[1, 1000], [2, 2000]]);
  assert.equal(stillAsked(e, log, came, 20_000), true);
  assert.equal(stillAsked(e, log, came, 31_001), false);
  assert.equal(stillAsked(e, [...log, { n: 3, kind: 'conversation', what: 'lapsed', conversation: 'c1' }], came, 20_000), false);
  assert.equal(stillAsked({ kind: 'member', what: 'your-turn', activity: 'a' }, log, came, 0), false);
});
