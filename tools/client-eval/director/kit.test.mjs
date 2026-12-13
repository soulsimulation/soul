// K54 (soulsimulation/soulsimulation#6206): the director kit's parts that need no world: the shortened day, the notice board
// added to a genesis, and the result table (the world run is `kit.mjs run`).
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { keyOf, phases, placeBoard, table } from './kit.mjs';

test('an item is known by its id, else by its Soul, kind and content, whatever its hand (again, time, sequence)', () => {
  assert.equal(keyOf({ id: 'm_1', kind: 'mail', again: true }), 'm_1');
  const a = { v: 1, kind: 'called', soul: 's_a', words: 'Bo, come', clientNowUtc: '2026-12-05T18:00:00Z', n: 4 };
  assert.equal(keyOf(a), keyOf({ ...a, again: true, clientNowUtc: '2026-12-05T18:00:09Z', n: 9 }));
  assert.notEqual(keyOf(a), keyOf({ ...a, soul: 's_b' }));
});

test('the shortened day: the picnic a quarter in and a quarter long, idle an eighth, the sleep a quarter', () => {
  assert.deepEqual(phases(12 * 60_000), { dayMs: 720_000, inMin: 3, forMin: 3, idleMs: 90_000, sleepMs: 180_000 });
  assert.equal(phases(4 * 60_000).inMin, 1);
});

test('a notice board is added once as a kind and once per board as a thing', () => {
  const facts = placeBoard(placeBoard({ kinds: [], things: [] }, { at: [6, 6] }), { name: 'second' });
  assert.equal(facts.kinds.length, 1);
  assert.equal(facts.kinds[0].name, 'eden:notice_board');
  assert.deepEqual(facts.things.map((t) => [t.id, t.pose]), [['e_notice_board_1', [6000, 0, 6000, 0]], ['e_notice_board_2', [0, 0, 0, 0]]]);
});

test('the result is one table of numbers, then the checks', () => {
  const s = { min: 100, avg: 200, max: 400 };
  const t = table({ date: '2026-12-05', phases: phases(12 * 60_000), runMs: 900_000, note: 'n',
    bytes: { delivery: s, directorTotal: 4000, soulTurn: s, soulTurnWithSkill: s, turnRead: s },
    counts: { deliveries: 5, charged: 2, recorded: 1, free: 2, dropped: 1, turns: 6, perSoul: { Mira: 1, Bo: 1 } },
    budget: { hour: 4, day: 24 }, memory: { each: [{ name: 'Mira', mb: 300 }], total: 300 },
    latency: [{ what: 'x', s: 1.5 }, { what: 'y', s: null }], checks: [{ check: 'a', pass: true, note: 'b | c' }, { check: 'd', pass: false }] });
  const lines = t.split('\n');
  assert.match(lines[0], /^director kit · 2026-12-05 · day 720 s \(picnic in 3 min for 3, idle 90 s, sleep 180 s\) · run 900 s · n$/);
  assert.ok(lines.includes('| director, per delivery (next + cast + one line per Soul) | 200 B (50 tokens); 100 to 400 B | 1200 tokens |'));
  assert.ok(lines.includes('| deliveries (charged by the contract, charged on the record / free / dropped by the kill) | 5 (2, 1 / 2 / 1) | budget 4 an hour, 24 a day |'));
  assert.ok(lines.includes('| seconds, y | not seen |  |'));
  assert.ok(lines.includes('| a | pass | b / c |'));
  assert.ok(lines.includes('| d | FAIL |  |'));
});
