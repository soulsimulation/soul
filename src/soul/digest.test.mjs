// soulsimulation/soulsimulation#8608: what a digest shows for a period with nothing new in it. Goals and open promises
// are standing: they show beside the period's news (soulsimulation/soulsimulation#1979, A1). A period with no news is one
// line, however much stands (#1979, A2); the brief and the day view list what is owed on any day.
import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { digest, readLog } from './digest.mjs';
import { openSoulMemory } from './memory.mjs';

const DAY1 = '2026-11-07T10:00:00.000Z', END1 = '2026-11-08T00:00:00.000Z', END2 = '2026-11-09T00:00:00.000Z';

/** Day 1, written by the real memory writer: Ana is near, a goal with a next step, a promise to Ana not yet kept. */
function day1(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-digest-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let at = Date.parse(DAY1);
  const clock = { now: () => new Date((at += 1000)).toISOString() };
  const m = openSoulMemory(dir, { world: 'eden', role: 'home', soul: 's_me', now: () => clock.now() });
  m.sawHere({ tick: 100, clock: '09:15', now: '· world day 3', me: { place: 'pier', placePath: ['the pier'], posture: 'standing' }, near: [{ id: 's_ana', name: 'Ana', dist: 2 }] });
  m.remember('goal', 'ferry', 'Learn when the ferry runs', { horizon: 'today', next: 'Ask at the pier' });
  m.promise('s_ana', 'Be at the mill at dawn', 'me');
  return { dir, m, clock };
}

test('a period with nothing new is one line, though a goal and an open promise stand', (t) => {
  const { dir } = day1(t);
  const records = readLog(dir);
  assert.ok(records.some((r) => r.value.type === 'commitment' && r.value.by === 'me'), 'an open promise of mine stands');
  assert.ok(records.some((r) => r.kind === 'remember' && r.value.next === 'Ask at the pier'), 'a goal with a next step stands');
  assert.deepEqual(digest(records, { since: END1, until: END2 }),
    { since: END1, until: END2, words: 4, lines: [{ text: `Nothing recorded since ${END1}.`, refs: [], source: 'witnessed' }] });
  assert.deepEqual(digest([], { since: null, until: END2 }).lines, [{ text: 'Nothing recorded since my memory began.', refs: [], source: 'witnessed' }]);
});

test('beside a period\'s news, the standing goal and the open promise still show', (t) => {
  const { dir, m, clock } = day1(t);
  let at = Date.parse('2026-11-08T09:00:00.000Z');
  clock.now = () => new Date((at += 1000)).toISOString();
  m.sawHere({ tick: 900, clock: '09:00', now: '· world day 4', me: { place: 'mill', placePath: ['the mill'], posture: 'standing' }, near: [] });
  const text = digest(readLog(dir), { since: END1, until: END2 }).lines.map((l) => l.text);
  assert.deepEqual(text, ['I went to "the mill".', 'Nothing new toward my goal: "Learn when the ferry runs".', 'Next: "Ask at the pier"; keep my promise to "Ana" ("Be at the mill at dawn", promised 2026-11-07).']);
});
