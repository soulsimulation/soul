// What `automation pause` keeps and tells (./paused.mjs).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ON_TIME_MS, due } from './schedule.mjs';
import { missedInPause, missedSaid, pausedDue, runsByItself } from './paused.mjs';

const NOW = Date.UTC(2026, 11, 27, 20), MIN = 60_000;
const act = (id, real, missed, more = {}) => ({ id, key: id, real, acts: ['clap'], until: null, missed, ...more });

test('a timed act whose moment passes while paused is missed, also one that may run late; one just due waits', () => {
  const entries = [act('s1', NOW - 2 * MIN, { rule: 'late', ms: 60 * MIN }), act('s2', NOW - 1000, { rule: 'tell' }), { ...act('s3', NOW - 2 * MIN, { rule: 'late', ms: 60 * MIN }), acts: undefined, wake: 'look' }];
  const open = due(entries, {}, NOW);
  assert.deepEqual([open.fire.map((f) => f.e.id), open.missed.length], [['s1', 's2', 's3'], 0]);
  const held = pausedDue(open);
  assert.deepEqual(held.fire.map((f) => f.e.id), ['s2', 's3'], 'a wake only waits in its queue; an act on time is asked again each second');
  assert.deepEqual(held.missed.map((m) => [m.e.id, m.told]), [['s1', true]]);
  assert.deepEqual(pausedDue(due([entries[1]], {}, NOW + ON_TIME_MS)).missed.map((m) => m.e.id), ['s2']);
});

test('a repeating act is one line with its count; a new pause begins a new list', () => {
  let kept = null;
  for (let k = 0; k < 48; k++) kept = missedInPause(kept, act('s4', NOW + k * 10 * MIN, { rule: 'tell' }), 'p1', NOW);
  kept = missedInPause(kept, act('s5', NOW, { rule: 'drop' }), 'p1', NOW);
  assert.deepEqual(kept.missed.map((m) => [m.id, m.times]), [['s4', 48], ['s5', 1]]);
  assert.match(missedSaid(kept.missed)[0], /^s4: clap, due \d\d-\d\d \d\d:\d\d, 48 times$/);
  assert.deepEqual(missedInPause(kept, act('s5', NOW, { rule: 'drop' }), 'p2', NOW).missed.map((m) => [m.id, m.times]), [['s5', 1]]);
});

test('every kind that needs no turn is listed', () => {
  assert.deepEqual(runsByItself({
    habits: [{ id: 'h1', does: 'wave at whoever comes' }], schedule: [{ id: 's1', every: 'day 08:00', acts: ['walk:cafe'] }, { id: 's2', world: '20:00', wake: 'dinner' }],
    plan: { id: 'p3', status: 'running', step: 2, of: 5 }, reflexes: [{ id: 'r1', send: { verb: 'activity:accept' }, when: { event: ['souls:activity-proposed'] } }],
    wakeRules: [{ id: 'w1', why: 'a friend arrived' }],
  }), ['h1: wave at whoever comes', 's1: every day 08:00, walk:cafe', 's2: 20:00 world time, wake: dinner', 'p3: its plan, at step 2 of 5', 'r1: activity:accept on souls:activity-proposed', 'w1: wake: a friend arrived']);
});
