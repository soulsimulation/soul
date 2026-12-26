// A refused sign-in is not a drop: the daemon does not sign in again with the same refused token every few seconds.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DOWN_AFTER, DOWN_FIRST, DOWN_MOST, REFUSED_FIRST, REFUSED_MOST, WAIT_MOST, longDial, reconnectWait } from './reconnect.mjs';

const least = () => 0, most = () => 1;

test('a dropped socket is tried again at once, growing to 5 s', () => {
  assert.equal(reconnectWait(0, 0, least), 90);
  assert.equal(reconnectWait(3, 0, most), 880);
  assert.equal(reconnectWait(99, 0, () => 0.5), WAIT_MOST);
  assert.equal(reconnectWait(99, 0, least), WAIT_MOST * 0.9, 'within 10% of the bound either way');
});

test('a stream that dropped is dialled with a first try\'s time; of the dials that open none, every second has the longer', () => {
  let unopened = 0;
  const dial = (opens) => { const long = longDial(unopened++); if (opens) unopened = 0; return long; };
  assert.deepEqual([true, true, true].map(dial), [false, false, false], 'each way back after a drop');
  assert.deepEqual([false, false, false, false].map(dial), [false, true, false, true], 'a sign-in that needs its time gets it at the next dial');
  assert.deepEqual([dial(true), dial(true)], [false, false], 'and after one that opened, from the start');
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
  const mid = () => 0.5;
  assert.equal(reconnectWait(99, 0, mid, DOWN_AFTER), WAIT_MOST, 'for 3 minutes, 5 s as before');
  assert.equal(reconnectWait(99, 0, mid, DOWN_AFTER + 1), DOWN_FIRST);
  assert.equal(reconnectWait(99, 0, least, DOWN_AFTER + 1), DOWN_FIRST * 0.9);
  assert.equal(reconnectWait(99, 0, mid, DOWN_AFTER + 600_000), 2 * DOWN_FIRST);
  assert.equal(reconnectWait(99, 0, least, 86_400_000), 270_000, 'at the cap, every 270 to 330 s');
  assert.equal(reconnectWait(99, 0, most, 86_400_000), 330_000);
  assert.equal(reconnectWait(0, 1, most, 86_400_000), REFUSED_FIRST, 'a refused token keeps its own rule');
});

// Main dialled every 2.5 to 5 s for good: about 23,000 a day.
test('souls#6351 A3: a simulated day of drops is fewer than 400 dials, even at the shortest waits', () => {
  const day = (random) => {
    let t = 0, dials = 0;
    for (let attempt = 0; t < 86_400_000; attempt++) { t += reconnectWait(attempt, 0, random, t); dials++; }
    return dials;
  };
  assert.ok(day(least) < 400, `at the shortest waits (the most dials) ${day(least)}`);
});
