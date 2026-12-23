// soulsimulation#9693: what an archived world's address says, and the words for the owner. The client itself, cut off and
// back, is in `daemon.test.mjs`.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { addressOf, archivedSay, archivedWait, ARCHIVED_EVERY, askAfter, askArchived, askEvery } from './archived.mjs';
import { DOWN_MOST } from './reconnect.mjs';
import { lineOf } from './stream-lines.mjs';

test('the address asked is the one beside the gateway; another shape is not asked', () => {
  assert.equal(addressOf('wss://soul.example/w/garden/v2/ws'), 'https://soul.example/w/garden/v1/bootstrap');
  assert.equal(addressOf('ws://127.0.0.1:8080/v2/ws'), 'http://127.0.0.1:8080/v1/bootstrap');
  assert.deepEqual(['wss://soul.example/socket', 'nothing', undefined].map(addressOf), [null, null, null]);
});

test('only a 410 that says world-archived is an archive; trouble on the way tells nothing', async () => {
  const at = (status, body) => askArchived('ws://h/v2/ws', { fetch: async (url, options) => { assert.equal(options.headers, undefined, 'no token'); return new Response(body, { status }); } });
  assert.equal(await at(410, '{"refused":"world-archived"}'), true);
  assert.deepEqual([await at(410, '{"refused":"other"}'), await at(410, 'gone'), await at(200, '{}'), await at(404, '{"refused":"world-not-routed"}')], [false, false, false, false]);
  assert.deepEqual([await at(502, '{"refused":"world-archived"}'), await at(503, ''), await askArchived('ws://h/v2/ws', { fetch: async () => { throw new TypeError('fetch failed'); } }), await askArchived('ws://h/x')], [null, null, null, null]);
});

test('the words: on purpose, not retired, nothing lost, whom to ask; a creator is told of the world, not of a Soul', () => {
  const said = archivedSay({ name: 'Ada' });
  assert.equal(said, "This world is archived: it was taken down on purpose, and nothing is broken. Ada is not retired, and nothing of it is lost. It can go on there if the world is restored: ask the world's creator, or the site's operator, who can restore it. This client checks now and then and goes on by itself once the world is back.");
  assert.match(archivedSay(), /Your Soul is not retired/);
  assert.doesNotMatch(archivedSay({ creator: true }), /Soul|retired/);
  assert.equal(lineOf({ kind: 'disconnected', why: 'world-archived', say: said }).detail, said);
  assert.equal(lineOf({ kind: 'disconnected', say: 'The client lost its connection' }).detail, undefined);
});

test('it is asked for more seldom than a lost connection is tried', () => {
  assert.ok(archivedWait(() => 0) > DOWN_MOST * 1.1);
  assert.ok(archivedWait(() => 1) <= ARCHIVED_EVERY * 1.1);
  // down: nothing asked in the first 30 s, never twice in 5 minutes, and not all clients of a world at once
  assert.deepEqual([askAfter(() => 0), askAfter(() => 1), askEvery(() => 0), askEvery(() => 1)], [30_000, 60_000, 300_000, 360_000]);
});
