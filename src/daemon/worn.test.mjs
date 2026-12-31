// soulsimulation/soulsimulation#11007: what a body wears, from its row. cast-up.world.test.mjs holds the two field
// numbers against the pinned kit's own world.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { againTry } from './refusal.mjs';
import { wornOf, wornRefused } from './worn.mjs';

test('a body wears a body, a look or nothing; a copy that may be old says neither', () => {
  const row = (...fields) => ({ fields: new Map(fields) }), hash = new Uint8Array(32), look = new Uint8Array([123, 125]);
  assert.equal(wornOf(row(), true), 'none');
  assert.equal(wornOf(row([32, hash]), true), 'body');
  assert.equal(wornOf(row([33, look]), true), 'look');
  assert.equal(wornOf(row([33n, look]), true), 'look', 'a field number read as a BigInt');
  assert.equal(wornOf(row([32, hash], [33, look]), true), 'body', 'a worn body hides its look');
  const off = new Uint8Array(); // soulsimulation#11615: a body taken off for a look
  assert.deepEqual([wornOf(row([32, off]), true), wornOf(row([32, off], [33, look]), true)], ['none', 'look']);
  assert.deepEqual([wornOf(row(), false), wornOf(row([33, look]), false), wornOf(undefined, true)], ['unread', 'unread', 'unread']);
});

test('a refused look or wear says what to do, any other refusal is left to the world', () => {
  assert.match(wornRefused('look.wears-body'), /Nothing changed\. `look set <look> --rejoin` takes it off: you leave and come in again at the arrival place, as a person.*`wear <name>`/);
  assert.match(wornRefused('body-change-in-use'), /`act rise --wait`.*`leave`.*send the same again/);
  // the world says of this one itself what happened, and the next step is the client's for all that changed meanwhile
  const stale = { verbs: ['life:wear'], answers: [{ answer: 'refused', reason: 'body-change-stale' }] };
  assert.deepEqual([wornRefused('body-change-stale'), againTry(stale).act], ['', undefined]);
  assert.match(againTry(stale).why, /send the same again$/);
  assert.deepEqual([wornRefused('look.worn'), wornRefused('toString'), wornRefused('-')], ['', '', '']);
});
