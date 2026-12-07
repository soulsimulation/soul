// A refused sign-in is not a drop: the daemon does not sign in again with the same refused token every few seconds.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DOWN_AFTER, DOWN_FIRST, DOWN_MOST, REFUSED_FIRST, REFUSED_MOST, WAIT_MOST, reconnectWait } from './reconnect.mjs';

const least = () => 0, most = () => 1;

test('a dropped socket is tried again at once, growing to 5 s', () => {
  assert.equal(reconnectWait(0, 0, most), 100);
  assert.equal(reconnectWait(3, 0, most), 800);
  assert.equal(reconnectWait(99, 0, most), WAIT_MOST);
  assert.equal(reconnectWait(99, 0, least), WAIT_MOST / 2);
});

test('a refused sign-in waits a minute, then longer, to 15 min: a few tries an hour, not hundreds', () => {
  assert.equal(reconnectWait(0, 1, least), REFUSED_FIRST / 2, 'the first refusal waits at least 30 s');
  assert.equal(reconnectWait(0, 1, most), REFUSED_FIRST);
  assert.equal(reconnectWait(0, 2, most), 2 * REFUSED_FIRST);
  assert.equal(reconnectWait(0, 50, most), REFUSED_MOST);
  // The night on soul.game: one refused daemon all night. Count its sign-ins inside the hour after the first refusal,
  // at the shortest waits (the most tries), so the count does not depend on the jitter.
  let t = 0, tries = 0;
  for (let refusals = 1; ; refusals++) { t += reconnectWait(0, refusals, least); if (t >= 3_600_000) break; tries++; }
  assert.ok(tries <= 10, `${tries} refused sign-ins in the first hour (it was about 770)`);
});

test('souls#6351 A2: a drop that keeps repeating backs off after 3 minutes, from a minute to 5 minutes', () => {
  assert.equal(reconnectWait(99, 0, most, DOWN_AFTER), WAIT_MOST, 'for 3 minutes, 5 s as before');
  assert.equal(reconnectWait(99, 0, most, DOWN_AFTER + 1), DOWN_FIRST);
  assert.equal(reconnectWait(99, 0, least, DOWN_AFTER + 1), DOWN_FIRST / 2, 'with the same spread as today');
  assert.equal(reconnectWait(99, 0, most, DOWN_AFTER + 600_000), 2 * DOWN_FIRST);
  assert.equal(reconnectWait(99, 0, most, 86_400_000), DOWN_MOST);
  assert.equal(reconnectWait(0, 1, most, 86_400_000), REFUSED_FIRST, 'a refused token keeps its own rule');
});

test('souls#6351 A3: a simulated day of drops is a few hundred dials, not about 24,000', () => {
  // A seeded spread: the daemon's Math.random, made repeatable.
  let seed = 6351;
  const spread = () => { seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31; return seed / 2 ** 31; };
  const day = (random) => {
    let t = 0, dials = 0;
    for (let attempt = 0; t < 86_400_000; attempt++) { t += reconnectWait(attempt, 0, random, t); dials++; }
    return dials;
  };
  const before = (() => { let t = 0, d = 0; for (let a = 0; t < 86_400_000; a++) { t += reconnectWait(a, 0, () => 0.5); d++; } return d; })();
  assert.ok(before > 20_000, `before: ${before}`);
  assert.ok(day(most) < 400, `at the longest waits ${day(most)}`);
  assert.ok(day(spread) < 500, `at the spread ${day(spread)}`);
  assert.ok(day(least) < 700, `at the shortest waits ${day(least)}`);
});
