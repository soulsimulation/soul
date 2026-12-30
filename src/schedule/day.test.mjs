// soulsimulation/soulsimulation#11830: one sentence of an owner's becomes timed steps and habits, shown first, kept on their yes, whole or not at all.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { giveDay, readDay, readyDays } from './day.mjs';
import { parseTrigger } from './schedule.mjs';
import { ruleOf } from '../cli/rule.mjs';
import { Habits } from '../reflex/habit.mjs';

const short = (s) => { const { lines, habits, left } = readDay(s); return { at: lines.map((l) => [l.when, ...l.does.flatMap((d) => d.acts)]), habits: habits.map((h) => h.rule.at(-1)), left: left.map((l) => l.words) }; };

test('a sentence as an owner says it: times before or after, several acts at one time, habits for the whole day', () => {
  assert.deepEqual(short('Every morning at 7:30 get up and stretch, then walk to the Tea House and sit. At noon sweep the yard, wave at whoever comes, and at 9 in the evening go to bed.'), {
    at: [['every day 07:30', 'stretch', 'walk:Tea House', 'sit'], ['every day 12:00', 'sweep:yard'], ['every day 21:00', 'lie:bed']], habits: ['wave:them'], left: [] });
  assert.deepEqual(short('She walks to the pier at 6pm and sits on a bench'), { at: [['every day 18:00', 'walk:pier', 'sit:bench']], habits: [], left: [] });
  assert.deepEqual(short('At 8, walk to Bread and Butter; every sunday at 10:00 walk to the chapel; every 2 hours stretch'), {
    at: [['every day 08:00', 'walk:Bread and Butter'], ['every sun 10:00', 'walk:chapel'], ['every 2h', 'stretch']], habits: [], left: [] });
  assert.deepEqual(short('at 12 am bow, at 12 pm nod, at 23 clap').at.map((l) => l[0]), ['every day 00:00', 'every day 12:00', 'every day 23:00']);
  assert.deepEqual(short('greet everyone who comes by, walk over to whoever starts something, stretch now and then').habits, ['wave:them', 'walk:them', 'stretch']);
});

test('what is not read is named word for word, never guessed', () => {
  assert.deepEqual(short('at 9 be happy, at 10 walk to the pier').left, ['at 9 be happy']);
  assert.deepEqual(short('walk to the pier').left, ['walk to the pier'], 'no time');
  assert.deepEqual(short('at 25 nod, on monday nod').left, ['at 25 nod', 'on monday nod']);
  assert.deepEqual(short('at 8 wave at whoever comes').left, ['at 8 wave at whoever comes']);
  for (const s of ['', 'hello', 'at 8', 'at 8 the', '"; rm', 'and and and']) assert.equal(readDay(s).lines.length, 0, s);
});

test('the ready days are read whole, with the places there are, and each part is one the schedule and the habits take', () => {
  const ready = readyDays(['the café', 'walk to, me', 'Old Pier', 'the Yard']);
  for (const [name, s] of Object.entries(ready)) {
    const { lines, habits, left } = readDay(s);
    assert.deepEqual(left, [], name);
    assert.ok(lines.length && habits.length, name);
    for (const l of lines) assert.ok(parseTrigger(l.when).every);
    for (const h of habits) assert.equal(ruleOf(['add', ...h.rule, '--yes'], {}, {}).req?.op, 'habit', h.rule.join(' '));
  }
  assert.match(ready.wanderer, /the café.*Old Pier.*the Yard/);
  assert.deepEqual([readyDays([]).host, readyDays(['one']).wanderer], [null, null], 'none is made up');
});

function world(more = {}) {
  const kept = [], habits = [];
  return { kept, habitsKept: habits, away: false, places: async () => ['the café', 'Old Pier'], bind: async (act) => (/nowhere/.test(act) ? { error: { code: 'name-unknown', detail: 'nothing here is called nowhere' } } : { act: act.replace(/^walk:.*/, 'walk:0123456789abcdef0123456789abcdef-4') }),
    entries: async () => kept, add: async (e) => { kept.push(e); }, remove: async (n) => { kept.splice(kept.findIndex((e) => e.name === n), 1); },
    habit: async (words) => { habits.push(words); return { ok: true }; }, habits: async () => habits.map((h, i) => ({ id: `h${i + 1}`, says: h.join(' ') })), ...more };
}
const SAID = 'At 8 walk to the café and sit, wave at whoever comes';

test('it is shown first and kept only on the yes; another day takes its place; off ends it and names the habits that stay', async () => {
  const io = world({}); io.kept.push({ name: 'supper', when: 'every day 19:00' });
  const shown = await giveDay({ words: SAID }, io);
  assert.deepEqual([shown.ok, shown.kept, io.kept.length, io.habitsKept.length], [true, false, 1, 0]);
  assert.deepEqual(shown.day.map((d) => d.says), ['Every day at 8:00: walk to the café, then sit', 'Whenever somebody comes near: wave at them']);
  assert.match(shown.ask, /May your Soul live this day.*Every day at 8:00: walk to the café, then sit/);
  assert.equal(shown.then, `on your owner's yes: \`rule day ${JSON.stringify(SAID)} --yes\``);
  const yes = await giveDay({ words: SAID, yes: true }, io);
  assert.deepEqual([yes.ok, yes.kept, io.kept.at(-1)], [true, true, { when: 'every day 08:00', steps: ['act walk:0123456789abcdef0123456789abcdef-4', 'act sit'], name: 'day-1' }]);
  assert.equal((await giveDay({ words: 'early', yes: true }, io)).replaced, 1);
  assert.deepEqual(io.kept.map((e) => e.name), ['supper', 'day-1', 'day-2', 'day-3'], 'the owner\'s other rules stay');
  const off = await giveDay({ off: true }, io);
  assert.deepEqual([off.ended, io.kept.map((e) => e.name), off.habits[0].ends], [3, ['supper'], 'rule remove h1']);
});

test('one day after another keeps each habit once', async () => {
  const table = new Habits('s_me'), io = world({ habit: async (words) => { table.add(ruleOf(['add', ...words, '--yes'], {}, {}).req.rule, 0); return { ok: true }; }, habits: async () => table.rules.map((h) => ({ id: h.id, says: h.act })) });
  for (const words of ['early', 'host', 'early', SAID]) assert.equal((await giveDay({ words, yes: true }, io)).ok, true, words);
  assert.equal(table.rules.filter((h) => h.act === 'wave:them').length, 1);
  assert.equal(new Set(table.rules.map((h) => JSON.stringify([h.when, h.act]))).size, table.rules.length);
});

test('a name that is not there, or words not read, keep nothing at all', async () => {
  for (const words of ['At 8 walk to nowhere, at 9 nod', 'At 8 nod, at 9 be happy']) {
    const io = world(), a = await giveDay({ words, yes: true }, io);
    assert.deepEqual([a.ok, a.code, a.left_out.length, io.kept.length], [false, 'day-not-read', 1, 0], words);
  }
  const io = world({ away: true });
  assert.equal((await giveDay({ words: SAID, yes: true }, io)).code, 'day-owner-only');
  assert.equal((await giveDay({ off: true }, io)).code, 'day-owner-only');
  assert.equal(io.kept.length, 0);
});

test('the command: its words, its flag, and what it does not take', () => {
  const of = (...a) => ruleOf(['day', ...a], {}, {});
  assert.deepEqual(of(), { local: 'rule', do: 'day', words: null, yes: false, off: false });
  assert.deepEqual(of('At 8', 'nod', '--yes'), { local: 'rule', do: 'day', words: 'At 8 nod', yes: true, off: false });
  assert.equal(of('off').off, true);
  assert.equal(of('off', '--yes').refused, 'rule-usage');
  assert.equal(of('--name', 'x').refused, 'unknown-flag');
});
