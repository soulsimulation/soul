// soulsimulation/soulsimulation#11829: what Away's turns cost, for each Soul and day, from the job's own log.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endedTurns, spentOf } from './spent.mjs';

const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
const row = (soul, turnId, event, when, tokens) => ({ version: 1, soul, turnId, event, at: when, ...(tokens === undefined ? {} : { tokens }) });

test('a turn is counted once, on the day it ended, and shared evenly among the Souls it served', () => {
  const cost = { total: 9000, costUsd: 0.03 };
  const rows = [row('s_a', null, 'queued', at(4, 23)), row('s_a', 't1', 'started', at(4, 23)), row('s_a', 't1', 'completed', at(5, 0), cost), row('s_b', 't1', 'completed', at(5, 0), cost), row('s_c', 't1', 'completed', at(5, 0), cost),
    row('s_a', 't2', 'completed', at(5, 9), { total: 1000, costUsd: 0.01 }), row('s_a', 't3', 'started', at(5, 10))];
  assert.deepEqual(endedTurns(rows).map((t) => [t.id, t.souls]), [['t1', ['s_a', 's_b', 's_c']], ['t2', ['s_a']]], 'one that has not ended has cost nothing yet');
  const { souls, home } = spentOf(rows);
  assert.deepEqual(souls.get('s_a'), [{ day: '2026-12-05', turns: 2, tokens: 4000, costUsd: 0.02, unreported: 0, unpriced: 0 }]);
  assert.deepEqual(souls.get('s_b'), [{ day: '2026-12-05', turns: 1, tokens: 3000, costUsd: 0.01, unreported: 0, unpriced: 0 }]);
  assert.deepEqual(home, [{ day: '2026-12-05', turns: 2, tokens: 10_000, costUsd: 0.04, unreported: 0, unpriced: 0 }], 'the parts make the whole');
});

test('what an app did not report is counted as unknown, never as free; the newest day is first', () => {
  const rows = [row('s_a', 't1', 'completed', at(3, 9), { total: 500 }), row('s_a', 't2', 'failed', at(4, 9), null), row('s_a', 't3', 'completed', at(4, 10), { total: 800, costUsd: 0.002 })];
  assert.deepEqual(spentOf(rows).souls.get('s_a'), [{ day: '2026-12-04', turns: 2, tokens: 800, costUsd: 0.002, unreported: 1, unpriced: 1 }, { day: '2026-12-03', turns: 1, tokens: 500, costUsd: null, unreported: 0, unpriced: 1 }]);
});
