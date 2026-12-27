// soulsimulation/soulsimulation#11007: what a body wears, from its row. cast-up.world.test.mjs holds the two field
// numbers against the pinned kit's own world.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wornOf } from './worn.mjs';

test('a body wears a body, a look or nothing; a copy that may be old says neither', () => {
  const row = (...fields) => ({ fields: new Map(fields) }), hash = new Uint8Array(32), look = new Uint8Array([123, 125]);
  assert.equal(wornOf(row(), true), 'none');
  assert.equal(wornOf(row([32, hash]), true), 'body');
  assert.equal(wornOf(row([33, look]), true), 'look');
  assert.equal(wornOf(row([33n, look]), true), 'look', 'a field number read as a BigInt');
  assert.equal(wornOf(row([32, hash], [33, look]), true), 'body', 'a worn body hides its look');
  assert.deepEqual([wornOf(row(), false), wornOf(row([33, look]), false), wornOf(undefined, true)], ['unread', 'unread', 'unread']);
});
