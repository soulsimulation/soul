// K59 (#6211): a Soul's share of the home's one turn budget. Two Souls' clients over one home made here; no world.
import { strict as assert } from 'node:assert';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Wakes } from './wake.mjs';
import { chargedToday, readAutomation, readTurns, setAutomation, sharesOf } from './turns.mjs';

const MIN = 60_000, HOUR = 3_600_000, T0 = Date.UTC(2026, 11, 5, 6);
function homeOf(souls) {
  const home = mkdtempSync(join(tmpdir(), 'k59-'));
  for (const s of souls) mkdirSync(join(home, 'souls', s), { recursive: true });
  return home;
}
const fire = (w, why, at) => w.merge([{ rule: why, why, count: 1, at }]);
/** One firing of the busy Soul's rule: handed if it may be, and its turn taken at once. */
const busy = (w, at) => { fire(w, 'the square is busy', at); const n = w.deliver(at).length; w.confirm(); return n; };

test('a rule fires thirty times in a day for one Soul and once for another: the second is served the hour it fires', () => {
  const home = homeOf(['s_busy', 's_quiet']), a = new Wakes('s_busy', { home }), b = new Wakes('s_quiet', { home });
  let handedA = 0;
  for (let k = 0; k < 30; k++) {
    const at = T0 + k * 48 * MIN; // thirty firings across the day
    if (k === 25) { fire(b, 'a friend is at the gate', at); assert.equal(b.deliver(at).length, 1, 'the quiet Soul is served at once'); b.confirm(); }
    handedA += busy(a, at);
  }
  const used = chargedToday(readTurns(home), T0 + 29 * 48 * MIN);
  assert.equal(handedA, 12, 'the busy Soul had its even share, 12 of the day\'s 24');
  assert.deepEqual([used.get('s_busy'), used.get('s_quiet')], [12, 1]);
  assert.equal(a.nextFree(T0 + 29 * 48 * MIN) - T0 - 29 * 48 * MIN, 60_000, 'at its share it looks again each minute');
  // Without shares (the busy Soul alone in its home), the same firings take all 24 turns of the day.
  const alone = homeOf(['s_busy']), c = new Wakes('s_busy', { home: alone });
  let handedC = 0;
  for (let k = 0; k < 30; k++) handedC += busy(c, T0 + k * 48 * MIN);
  assert.equal(handedC, 24);
});

test('in a busy hour the Soul with fewer charged turns today goes first; the owner\'s messages are never held', () => {
  const home = homeOf(['s_busy', 's_quiet']), a = new Wakes('s_busy', { home }), b = new Wakes('s_quiet', { home });
  let handedA = 0;
  for (let k = 0; k < 30; k++) handedA += busy(a, T0 + k * 2 * MIN); // thirty firings in the hour
  assert.equal(handedA, 4, 'the hour\'s 4 turns, while no one else waited');
  fire(b, 'a friend is at the gate', T0 + 10 * MIN);
  assert.equal(b.deliver(T0 + 10 * MIN).length, 0, 'the hour is spent');
  assert.equal(b.nextFree(T0 + 10 * MIN), T0 + HOUR, 'free again an hour after the first turn');
  // Both wake at once when the hour frees; the busy Soul asks first and gives way to the one with fewer.
  assert.equal(a.deliver(T0 + HOUR).length, 0, 'the busy Soul gives way');
  assert.equal(a.nextFree(T0 + HOUR), T0 + HOUR + 5_000, 'and looks again soon');
  assert.equal(b.deliver(T0 + HOUR).length, 1, 'the quiet Soul is served, within the hour of its wake');
  assert.equal(a.deliver(T0 + HOUR + 5_000).length, 0, 'then the hour is spent again');
  // The owner's message passes whatever the share and the budget.
  fire(a, 'your owner wrote', T0 + HOUR + 6_000);
  assert.equal(a.deliver(T0 + HOUR + 6_000, { charge: false }).length > 0, true);
  assert.equal(readTurns(home).at(-1).charged, false);
});

test('a Soul with nothing waiting holds no one back; a mark that has run out is not counted', () => {
  const home = homeOf(['s_busy', 's_quiet']), a = new Wakes('s_busy', { home }), b = new Wakes('s_quiet', { home });
  for (let k = 0; k < 4; k++) assert.equal(busy(a, T0 + k * 10 * MIN), 1, 'nothing else waits: the busy Soul goes');
  fire(b, 'a friend is at the gate', T0 + 40 * MIN);
  assert.equal(b.deliver(T0 + 40 * MIN).length, 0);
  assert.equal(b.nextFree(T0 + 40 * MIN), T0 + HOUR, 'it waits, and marks that it waits until a minute past then');
  // Its reader is gone: it never asks again. While its mark holds, the busy Soul gives way; once it has run out, not.
  assert.equal(busy(a, T0 + HOUR + 30_000), 0);
  assert.equal(busy(a, T0 + HOUR + 2 * MIN), 1);
});

test('the owner sets a share; with none the split is even; shares never add to the day; only the owner sets them', () => {
  const home = homeOf(['s_ada', 's_bo', 's_cy']);
  const shareOf = () => Object.fromEntries([...sharesOf(readAutomation(home), ['s_ada', 's_bo', 's_cy'])].map(([s, v]) => [s, v.n]));
  assert.deepEqual(shareOf(), { s_ada: 8, s_bo: 8, s_cy: 8 }, 'even: 24 a day over three');
  setAutomation(home, { share: { soul: 's_ada', n: 12 } });
  assert.deepEqual(shareOf(), { s_ada: 12, s_bo: 6, s_cy: 6 }, 'the rest split evenly');
  assert.throws(() => setAutomation(home, { share: { soul: 's_bo', n: 13 } }), { code: 'share-over-day' });
  assert.throws(() => setAutomation(home, { share: { soul: 's_bo', n: 2 } }, { unattended: true }), { code: 'automation-owner-only' });
  assert.throws(() => setAutomation(home, { share: { soul: 's_bo', n: -1 } }), { code: 'share-not-a-count' });
  setAutomation(home, { hour: 6 });
  assert.deepEqual(readAutomation(home).shares, { s_ada: 12 }, 'kept when the budget changes');
  setAutomation(home, { share: { soul: 's_ada', n: null } });
  assert.deepEqual(shareOf(), { s_ada: 8, s_bo: 8, s_cy: 8 }, 'even again');
  assert.deepEqual(readAutomation(home).budget, { hour: 6, day: 24 }, 'a share never changes the budget');
});

test('a set share is kept: the Soul given more takes more before it gives way', () => {
  const home = homeOf(['s_busy', 's_quiet']);
  setAutomation(home, { share: { soul: 's_busy', n: 20 } });
  const a = new Wakes('s_busy', { home });
  let handed = 0;
  for (let k = 0; k < 30; k++) handed += busy(a, T0 + k * 48 * MIN);
  assert.equal(handed, 20, 'its 20; the quiet Soul\'s 4 are kept for it');
});
