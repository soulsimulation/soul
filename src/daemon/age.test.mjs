// An answer's age (Engine v2 R10, #2702), on a clock the test steps. The daemon gives it `performance.now()`; the
// cut-off against the real gateway is in daemon.test.mjs.

import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ASLEEP_AFTER_MS, BEHIND_BYTES, FOLLOW_AGAIN_MOST, FOLLOW_AGAIN_MS, FRESH_MS, SINCE_CONFIRMED, ageOf, behindOf, followsAgain, sealedBy } from './age.mjs';
import { isCurrent } from '../check/check.mjs';

test('A1: age is the steady time since the copy was confirmed, and a gap says since when and why', () => {
  const at = { startedAt: 0, confirmedAt: 1000, changedAt: 1000, cutAt: null, why: null };
  assert.deepEqual(ageOf({ ...at, now: 1500 }), { age: 500 });
  // Not yet confirmed: the age runs from the daemon's start, and the gap says it is not connected.
  assert.deepEqual(ageOf({ ...at, confirmedAt: null, changedAt: null, cutAt: 0, why: 'not-connected', now: 300 }),
    { age: 300, stale: true, gap: { ms: 300, why: 'not-connected' } });
  // Cut off at 4,000: the gap grows with the age.
  assert.deepEqual(ageOf({ ...at, cutAt: 4000, why: 'no-answer', now: 34_000 }),
    { age: 33_000, stale: true, gap: { ms: 30_000, why: 'no-answer' } });
  // An act's answer does not ask first: past FRESH_MS unconfirmed it is stale, though nothing was seen to fail.
  assert.deepEqual(ageOf({ ...at, now: 1000 + FRESH_MS, asked: false }), { age: FRESH_MS });
  assert.deepEqual(ageOf({ ...at, now: 1000 + FRESH_MS + 1, asked: false }),
    { age: FRESH_MS + 1, stale: true, gap: { ms: 1, why: 'unconfirmed' } });
});

test('#8243: the age counts from the state the world answered with; whether an act may be refused on it, from the confirmation', () => {
  // Asked at 700, answered at 1,000: the world may have sealed that state at 450.
  const at = { startedAt: 0, confirmedAt: 1000, asOf: sealedBy(700), changedAt: 1000, cutAt: null, why: null };
  const a = ageOf({ ...at, now: 1002 });
  assert.equal(a.age, 552);
  assert.equal(JSON.stringify(a), '{"age":552}', 'an answer says one number');
  // A slow link's compare of 3 s: the copy just confirmed is said 3.25 s old, and still refuses for a second.
  const slow = ageOf({ ...at, confirmedAt: 3700, now: 3700 });
  assert.deepEqual([slow.age, slow[SINCE_CONFIRMED], isCurrent(slow), isCurrent({ ...slow })], [3250, 0, true, true]);
  assert.equal(isCurrent(ageOf({ ...at, confirmedAt: 3700, now: 4701 })), false);
  // The same for a read that does not ask: stale FRESH_MS after the confirmation, as before.
  assert.equal(ageOf({ ...at, now: 1000 + FRESH_MS, asked: false }).stale, undefined);
  assert.equal(ageOf({ ...at, now: 1001 + FRESH_MS, asked: false }).stale, true);
});

test('A2: a world confirmed current that has written nothing says how long it has been unchanged, not stale', () => {
  const still = { startedAt: 0, changedAt: 1000, cutAt: null, why: null };
  // Confirmed just now, unchanged for ASLEEP_AFTER_MS: asleep since then, and not stale.
  const a = ageOf({ ...still, confirmedAt: 1000 + ASLEEP_AFTER_MS + 4000, now: 1000 + ASLEEP_AFTER_MS + 4100 });
  assert.deepEqual(a, { age: 100, unchangedMs: ASLEEP_AFTER_MS + 4100 });
  // Cut off, the same world is stale: the client cannot know it still sleeps.
  const b = ageOf({ ...still, confirmedAt: 2000, cutAt: 3000, why: 'not-connected', now: 40_000 });
  assert.equal(b.stale, true);
  assert.equal(b.unchangedMs, undefined);
});

test('#1960: a follow that ends behind the version a receipt named follows again, a bounded number of times', () => {
  assert.equal(FOLLOW_AGAIN_MS, 250, "worldd's SEAL_EVERY");
  // The world answered from its last seal, before the receipt's tick: behind, so it follows again.
  assert.equal(followsAgain({ at: 41, owed: 42, again: 0 }), true);
  // That follow sees the change: current, no more.
  assert.equal(followsAgain({ at: 42, owed: 42, again: 1 }), false);
  assert.equal(followsAgain({ at: 50, owed: 42, again: 0 }), false);
  // A version that never comes (a world restarted under it) stops after FOLLOW_AGAIN_MOST tries in a row.
  assert.equal(followsAgain({ at: 41, owed: 42, again: FOLLOW_AGAIN_MOST - 1 }), true);
  assert.equal(followsAgain({ at: 41, owed: 42, again: FOLLOW_AGAIN_MOST }), false);
});

test('soulsimulation#8796: a look says so while its copy lacks a change it was told of, and nothing once it holds it', () => {
  const late = behindOf({ applies: false, lacking: Infinity, at: 41, owed: 42 }); // the copy is followed by hash
  assert.match(late.behind, /may have moved or gone; `look --fresh`/);
  assert.equal(Buffer.byteLength(JSON.stringify({ a: 1, ...late })) - Buffer.byteLength(JSON.stringify({ a: 1 })), BEHIND_BYTES, 'the room kept for it');
  assert.deepEqual(behindOf({ applies: false, lacking: Infinity, at: 42, owed: 42 }), {});
  assert.deepEqual(behindOf({ applies: false, lacking: Infinity, at: 0, owed: 0 }), {}, 'no change named yet');
  // entries applied: the version a change lacks says it, not how far the last compare is behind the newest named
  assert.deepEqual(behindOf({ applies: true, lacking: 42, at: 41, owed: 42 }), late);
  assert.deepEqual(behindOf({ applies: true, lacking: Infinity, at: 41, owed: 42 }), {});
});
