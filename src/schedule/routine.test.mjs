// souls#7159: routines, a named schedule entry whose `do` is a plan, run by the plan's runner at each occurrence of a
// repeating `when` (`every <n>m|h` real, `every day HH:MM` world); and a calendar item followed as a wake rule. No world,
// no daemon: the daemon's beat calls `due` with its persisted marks, as these tests do; routine.world.test.mjs runs one
// on a real local world across a restart of the daemon.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { requestOf } from '../cli/request.mjs';
import { scheduleAddArgs } from '../cli/souls.mjs';
import { addEntry, due, listed, markOf, nextOccurrence, overLines, parseLine, pruneOccurrences, readSchedule, removeEntry, rung, rungBefore, runOver, runsOver, shown } from './schedule.mjs';
import { Wakes } from '../wake/wake.mjs';
import { planRunner } from './plan-run.mjs';
import { occurrenceBlock } from './plan.mjs';
import { nextWeekly } from './world.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-7159-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const M = 60_000, T0 = Date.parse('2026-12-08T12:00:00Z');
const STEPS = ['act walk:cafe', 'wait 20m', "act 'walk:reading room'"];
let n = 0;
const fileOf = () => join(dir, `schedule-${++n}.md`);

test('a routine is one schedule line: a name, a repeating when and a plan; removed by its name; refused by name when wrong', () => {
  const file = fileOf();
  const r = addEntry(file, { when: 'every day 8:00', does: `plan ${JSON.stringify(STEPS)}`, name: 'morning' }, T0);
  assert.deepEqual(r.every, { day: null, time: '08:00' });
  assert.deepEqual(r.plan, STEPS);
  assert.match(readFileSync(file, 'utf8'), /^- s1 · every day 08:00 · plan \["act walk:cafe","wait 20m","act 'walk:reading room'"\] · set \S+ · name morning$/m);
  const often = addEntry(file, { when: 'every 2m', does: 'plan ["act wave"]', name: 'often', tellEnd: true }, T0);
  assert.equal(often.interval, 2 * M);
  assert.deepEqual(shown(often), { setAt: new Date(T0).toISOString(), id: 's2', every: '2m', name: 'often', plan: ['act wave'], tellEnd: true, refused: 'skip', missed: 'tell', by: 'me' });
  assert.equal(shown(r).every, 'day 08:00');
  assert.throws(() => addEntry(file, { when: 'every 1h', does: 'plan ["act wave"]', name: 'morning' }, T0), { code: 'routine-name-taken' });
  assert.throws(() => addEntry(file, { when: 'every 1h', does: 'plan []', name: 'x' }, T0), { code: 'do-plan-steps' });
  assert.throws(() => addEntry(file, { when: 'every 1h', does: 'act wave', tellEnd: true }, T0), { code: 'entry-option' });
  assert.throws(() => addEntry(file, { when: 'every 1h', does: 'act wave', name: 'Bad Name' }, T0), { code: 'routine-name' });
  assert.throws(() => addEntry(file, { when: 'every 0m', does: 'act wave' }, T0), { code: 'when-not-a-time' });
  assert.equal(removeEntry(file, 'morning').id, 's1');
  assert.deepEqual(readSchedule(file).entries.map((e) => e.name), ['often']);
  // at a calendar item, as schedule add --item has it
  const [when, ...steps] = scheduleAddArgs(['--item', `${'ab'.repeat(16)}-7`, 'act sit:front']);
  assert.equal(addEntry(file, { when, does: `plan ${JSON.stringify(steps)}`, name: 'lecture' }, T0).item, `${'ab'.repeat(16)}-7`);
});

test('every <n>m runs at each occurrence once, across a restart; one passed while off is told missed once, never run late', () => {
  const e = parseLine(`- s1 · every 2m · plan ["act wave"] · set ${new Date(T0).toISOString()} · name often`);
  const marks = {};
  assert.deepEqual(due([e], marks, T0 + M).fire, [], 'nothing before its first occurrence');
  assert.equal(nextOccurrence(e, T0 + M), T0 + 2 * M);
  const first = due([e], marks, T0 + 2 * M + 300);
  assert.deepEqual(first.fire.map((f) => [f.e.key, f.late]), [[`${e.key}#${T0 + 2 * M}`, 300]]);
  marks[first.fire[0].e.key] = { at: T0 + 2 * M, plan: 'p1' }; // the daemon marks it before it starts the plan
  // a restart a few seconds on: the same marks on disk
  assert.equal(due([e], structuredClone(marks), T0 + 2 * M + 3000).fire.length, 0, 'never twice');
  const second = due([e], marks, T0 + 4 * M + 10);
  assert.deepEqual(second.fire.map((f) => f.e.key), [`${e.key}#${T0 + 4 * M}`]);
  marks[second.fire[0].e.key] = { at: T0 + 4 * M, plan: 'p2' };
  // the lid closed for 9 minutes: of the occurrences at 6, 8, 10 and 12 minutes only the newest is named, as missed
  const off = [T0 + 4 * M + 1000, T0 + 13 * M];
  const woke = due([e], marks, T0 + 13 * M, off);
  assert.equal(woke.fire.length, 0, 'no burst of late runs');
  assert.deepEqual(woke.missed.map((m) => [m.e.key, m.told, m.off]), [[`${e.key}#${T0 + 12 * M}`, true, off]]);
  marks[woke.missed[0].e.key] = { at: T0 + 13 * M, missed: true };
  assert.equal(due([e], marks, T0 + 13 * M + 1000).missed.length, 0, 'told once');
  assert.equal(due([e], marks, T0 + 14 * M + 50).fire.length, 1, 'and the next runs on time');
  // only the newest occurrence's mark is kept
  assert.equal(pruneOccurrences([e], marks), true);
  assert.deepEqual(Object.keys(marks), [`${e.key}#${T0 + 12 * M}`]);
  assert.deepEqual(markOf(e, marks), { at: T0 + 13 * M, missed: true });
  const [row] = listed({ entries: [e], bad: [] }, marks, T0 + 13 * M + 1000).entries;
  assert.equal(row.status, 'missed');
  assert.equal(row.next, new Date(T0 + 14 * M).toISOString());
});

test('every day HH:MM is the next such moment on the published calendar, a day after the one taken', () => {
  const H = 3_600_000_000, DAY = 24 * H, cal = { day: 86_400n, origin: 0n, offsets: [[0n, 0n]] };
  const daily = { day: null, time: '08:00' };
  assert.equal(nextWeekly(daily, cal, 0), 8 * H);
  assert.equal(nextWeekly(daily, cal, 9 * H), DAY + 8 * H, 'passed today: tomorrow');
  assert.equal(nextWeekly(daily, cal, 0, 8 * H), DAY + 8 * H, 'after the one taken: a day on');
});

test('a routine\'s run wakes no one at its end unless it asks; a refused step skips the run, or with refused wake is handed back', async () => {
  const world = { now: T0, sequence: 10 };
  const items = [], skipped = [];
  const runner = planRunner(join(dir, 'plan.json'), 's_me', {
    now: () => world.now, paused: () => false,
    check: async (acts) => ({ keep: acts.filter((a) => !a.startsWith('bad:')).map((a) => ({ verb: a })), dropped: acts.filter((a) => a.startsWith('bad:')).map((a) => ({ reason: `${a} is not here` })) }),
    send: () => ({ sequence: ++world.sequence }),
    numbers: () => ({ sequence: world.sequence, sent: world.sequence, unanswered: [] }),
    achieved: (a) => a === 1, worldDeadline: () => null, filter: () => null, handBack: (item) => items.push(item), log: () => {},
    skipped: (r) => skipped.push(r),
  });
  const settle = () => new Promise((r) => setImmediate(r));
  const run = async (routine, steps) => {
    const r = runner.op({ do: 'set', steps, routine });
    assert.equal(r.plan.routine, routine.name);
    await settle(); await settle();
    return r.plan.id;
  };
  await run({ name: 'quiet', entry: 's1' }, ['act wave']);
  runner.answered({ sequence: world.sequence, answer: 1 });
  await settle(); await settle();
  assert.equal(runner.plan.status, 'done');
  assert.deepEqual(items, [], 'finished quietly');
  world.now += M;
  await run({ name: 'told', entry: 's2', tellEnd: true }, ['act wave']);
  runner.answered({ sequence: world.sequence, answer: 1 });
  await settle(); await settle();
  assert.deepEqual(items.map((i) => [i.plan.routine, i.plan.status]), [['told', 'done']]);
  world.now += M;
  // souls#7216: refused, by default the run is skipped: counted and listed, no hand-back, and the next run starts
  world.now += M;
  const skippedId = await run({ name: 'quiet', entry: 's1' }, ['act bad:cup', 'act wave']);
  assert.equal(runner.plan.status, 'skipped');
  assert.deepEqual(items.length, 1, 'no turn for a skipped run');
  assert.deepEqual(skipped.map((r) => [r.routine, r.plan, r.step, r.reason]), [['quiet', skippedId, 1, 'stopped-locally']]);
  assert.throws(() => runner.op({ do: 'go' }), { code: 'plan-none' }, 'a skipped run is over');
  world.now += M;
  await run({ name: 'quiet', entry: 's1', refused: 'skip' }, ['act wave']);
  runner.answered({ sequence: world.sequence, answer: 1 });
  await settle(); await settle();
  assert.equal(runner.plan.status, 'done', 'the next repeat runs');
  // with refused wake (or stop), the run pauses and is handed back, naming the routine, as before
  world.now += M;
  await run({ name: 'loud', entry: 's3', refused: 'wake' }, ['act bad:cup']);
  assert.deepEqual(items.slice(1).map((i) => [i.plan.routine, i.plan.status, i.plan.reason]), [['loud', 'paused', 'stopped-locally']]);
  assert.equal(skipped.length, 1);
});

test('souls#7216: refused skip|stop|wake is a routine\'s option, written only when not the default', () => {
  const file = fileOf();
  const a = addEntry(file, { when: 'every 5m', does: 'plan ["act wave"]', name: 'a' }, T0);
  const b = addEntry(file, { when: 'every 5m', does: 'plan ["act wave"]', name: 'b', refused: 'stop' }, T0);
  assert.deepEqual([a.refused, shown(a).refused, b.refused, shown(b).refused], [undefined, 'skip', 'stop', 'stop']);
  assert.doesNotMatch(a.line, /refused/);
  assert.match(b.line, / · refused stop$/);
  assert.throws(() => parseLine(`${b.line.replace('refused stop', 'refused later')}`), { code: 'entry-refused' });
  assert.throws(() => addEntry(file, { when: 'every 5m', does: 'act wave', refused: 'wake' }, T0), { code: 'entry-option' });
  const r = requestOf(['rule', 'add', 'every 5m', 'act wave', 'wait 2s', '--name', 'c', '--refused', 'wake']);
  assert.deepEqual([r.steps, r.name, r.onRefused, r.refused], [['act wave', 'wait 2s'], 'c', 'wake', undefined]);
  assert.equal(requestOf(['rule', 'add', 'every 5m', 'act wave', 'wait 2s', '--refused', 'often']).refused, 'rule-usage');
  assert.equal(requestOf(['rule', 'add', 'every 5m', 'act', 'wave', '--refused', 'stop']).refused, 'rule-usage', 'for steps only');
  assert.equal(requestOf(['rule', 'add', 'every 5m', 'act wave', 'wait 2s']).refused, undefined);
});

test('wake add on a calendar item is a schedule entry on it; routine parses its words', () => {
  const ITEM = `${'cd'.repeat(16)}-9`;
  assert.deepEqual(requestOf(['wake', 'add', JSON.stringify({ item: ITEM, why: 'the lecture starts' })]),
    { local: 'schedule', soul: undefined, sub: 'add', args: ['--item', ITEM, 'wake', 'the lecture starts'] });
  assert.equal(requestOf(['wake', 'add', JSON.stringify({ item: ITEM, when: {} })]).refused, 'wake-item');
  const r = requestOf(['routine', 'add', 'morning', 'every day 08:00', 'act walk:cafe', '--tell-end']);
  assert.deepEqual([r.local, r.sub, r.args, r.tellEnd], ['routine', 'add', ['morning', 'every day 08:00', 'act walk:cafe'], true]);
  assert.deepEqual([requestOf(['routine']).sub, requestOf(['routine', 'remove', 'morning']).args], ['list', ['morning']]);
});

test('souls#7216: with refused stop, a run paused at a refused step holds the routine\'s next repeats until the agent goes on or stops it', async () => {
  const world = { now: T0, sequence: 10 }, items = [];
  const runner = planRunner(join(dir, 'plan-stop.json'), 's_me', {
    now: () => world.now, paused: () => false,
    check: async (acts) => ({ keep: acts.filter((a) => !a.startsWith('bad:')).map((a) => ({ verb: a })), dropped: acts.filter((a) => a.startsWith('bad:')).map((a) => ({ reason: 'not here' })) }),
    send: () => ({ sequence: ++world.sequence }), numbers: () => ({ sequence: world.sequence, sent: world.sequence, unanswered: [] }),
    achieved: (a) => a === 1, worldDeadline: () => null, filter: () => null, handBack: (item) => items.push(item), log: () => {}, skipped: () => assert.fail('not skipped'),
  });
  const settle = async () => { await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
  assert.equal(occurrenceBlock(null, 's1'), null, 'no plan: it starts');
  runner.op({ do: 'set', steps: ['act bad:cup'], routine: { name: 'r', entry: 's1', refused: 'stop' } });
  await settle();
  const id = runner.plan.id;
  assert.deepEqual([runner.plan.status, items.length], ['paused', 1], 'handed back, a turn');
  assert.deepEqual(occurrenceBlock(runner.plan, 's1'), { held: id }, 'its next repeat is held');
  assert.deepEqual(occurrenceBlock(runner.plan, 's2'), { busy: id }, 'another routine is busy, as before');
  const wake = { ...runner.plan, routine: { ...runner.plan.routine, refused: 'wake' } };
  assert.equal(occurrenceBlock(wake, 's1'), null, 'with wake the next repeat replaces it');
  runner.op({ do: 'stop' });
  assert.equal(occurrenceBlock(runner.plan, 's1'), null, 'stopped by the agent: the following repeat starts');
  const e = parseLine(`- s1 · every 5m · plan ["act wave"] · set ${new Date(T0).toISOString()} · name r · refused stop`);
  const [held] = listed({ entries: [e], bad: [] }, { [`${e.key}#${T0 + 5 * M}`]: { at: T0 + 5 * M, held: id } }, T0 + 5 * M).entries;
  assert.deepEqual([held.status, held.held], ['held', id], 'routine lists it held');
});

test('a wake that rang is over once a turn has taken it: not while it waits, nor when it comes back unread', () => {
  const at = new Date(T0).toISOString(), key = (e) => (e.every || e.interval ? `${e.key}#${T0}` : e.key);
  const once = parseLine(`- s1 · ${at} · wake "Water the plants."`), often = parseLine(`- s2 · every 5m · wake "Look at the stove."`), late = parseLine(`- s3 · ${at} · act wave`), act = parseLine(`- s4 · ${at} · act nod`);
  const all = [once, often, late, act], marks = { [key(once)]: { at: T0, wake: true }, [key(often)]: { at: T0, wake: true }, [key(late)]: { at: T0, missed: true }, [key(act)]: { at: T0, sequence: 3 } };
  const w = new Wakes('s_me', { took: (keys) => rung(marks, keys) });
  const said = () => listed({ entries: all, bad: [] }, marks, T0).entries.map((r) => [r.status, r.last]), open = () => all.filter((e) => !overLines(all, marks).has(e.line)).map((e) => e.id);
  const before = [['sent', undefined], ['sent', undefined], ['missed', undefined], ['sent', undefined]];
  w.merge([once, often, late].map((e) => ({ rule: key(e), why: 'x', count: 1, at: T0 })));
  assert.deepEqual([said(), open()], [before, ['s1', 's2', 's3', 's4']], 'rung, and waiting for a turn');
  let given = w.deliver(T0, { delivery: 'd1' });
  assert.deepEqual([said(), given.length], [before, 3], 'handed, not yet taken');
  w.notPrinted('d1', given.map((x) => x.wakeId), T0);
  assert.deepEqual([said(), w.queue.length], [before, 3], 'back in the queue');
  given = w.deliver(T0 + 3_700_000);
  assert.equal(w.taken(given.filter((x) => x.rule === key(late)).map((x) => x.wakeId)), 1);
  assert.deepEqual(open(), ['s1', 's2', 's4'], 'the missed one, told by itself');
  w.confirm();
  assert.deepEqual([said(), open()], [[['rung', undefined], ['sent', 'rung'], ['missed', undefined], ['sent', undefined]], ['s2', 's4']], 'taken; one that repeats comes again, and an act has its own end');
  assert.equal(rung(marks, Object.keys(marks)), false, 'once');
});

test('a wake nobody is known to have read stays open: dropped as one too many, with an Away turn at a start, or handed and never said to be printed', () => {
  const mark = () => ({ s1: { at: T0, wake: true }, s2: { at: T0, wake: true } }), entry = (rule, at = T0) => ({ rule, why: 'x', count: 1, at });
  const full = { marks: mark() }, w = new Wakes('s_me', { took: (keys) => rung(full.marks, keys) });
  w.merge([entry('s1')]); for (let n = 0; n < 60; n++) w.merge([entry(`often#${n}`, T0 + n)]);
  assert.ok(w.discarded && !w.queue.some((x) => x.rule === 's1'), 's1 was dropped');
  assert.deepEqual([rungBefore(full, w), full.marks.s1.over, full.marks.s2.over], [true, undefined, undefined], 'after a drop none can be told');
  assert.equal(rungBefore(full, new Wakes('s_me')), false, 'once for a home, so never at a later start');
  assert.equal(full.marks.s1.over, undefined);
  const away = { marks: mark() };
  rungBefore(away, new Wakes('s_me'), { t1: { wakes: [entry('s1')] } });
  assert.deepEqual([away.marks.s1.over, away.marks.s2.over], [undefined, 'rung'], 'what an Away turn holds still waits; the other was taken');
  const silent = { marks: mark() }, q = new Wakes('s_me', { took: (keys) => rung(silent.marks, keys) });
  q.merge([entry('s1'), entry('s2')]);
  const [a, b] = q.deliver(T0, { delivery: 'd1' });
  assert.deepEqual([q.taken([a.wakeId], { told: false }), q.taken([b.wakeId]), q.held.length], [1, 1, 0], 'both are let go');
  assert.deepEqual([silent.marks[a.rule].over, silent.marks[b.rule].over], [undefined, 'rung']);
});

test('an errand planned once says how it ended, and is nothing still to do; one that repeats says how its last time went', async () => {
  const world = { now: T0, sequence: 10 }, marks = {};
  const runner = planRunner(join(dir, 'plan-over.json'), 's_me', {
    now: () => world.now, paused: () => false,
    check: async (acts) => ({ keep: acts.filter((a) => !a.startsWith('bad:')).map((a) => ({ verb: a })), dropped: acts.filter((a) => a.startsWith('bad:')).map(() => ({ reason: 'not here' })) }),
    send: () => ({ sequence: ++world.sequence }), numbers: () => ({ sequence: world.sequence, sent: world.sequence, unanswered: [] }),
    achieved: (a) => a === 1, worldDeadline: () => null, filter: () => null, handBack: () => {}, log: () => {}, skipped: () => {}, over: (plan) => runOver(marks, plan),
  });
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r)); };
  const at = new Date(T0).toISOString();
  const once = parseLine(`- s1 · ${at} · plan ["act wave","wait 2s"]`), often = parseLine(`- s2 · every 5m · plan ["act wave"] · set ${at}`);
  const said = (e) => { const [r] = listed({ entries: [e], bad: [] }, marks, world.now).entries; return [r.status, r.last]; };
  const run = async (key, entry, steps) => { marks[key] = { at: world.now, plan: null }; marks[key].plan = runner.op({ do: 'set', steps, routine: { name: entry, entry, refused: 'skip' } }).plan.id; await settle(); };

  await run(once.key, 's1', ['act wave', 'wait 2s']);
  assert.deepEqual([said(once), [...overLines([once, often], marks)]], [['started', undefined], []], 'under way');
  runner.answered({ sequence: world.sequence, answer: 1 });
  await settle();
  world.now += 3000;
  runner.tick();
  await settle();
  assert.equal(runner.plan.status, 'done');
  assert.deepEqual([said(once), [...overLines([once, often], marks)]], [['done', undefined], [once.line]], 'finished');

  delete marks[once.key].over; // a run that is stopped, one a newer plan replaced, one the world refused
  marks[once.key].plan = null;
  world.now += 1000;
  await run(once.key, 's1', ['act wave']);
  runner.op({ do: 'stop' });
  assert.deepEqual(said(once), ['ended', undefined]);
  delete marks[once.key];
  world.now += 1000;
  await run(once.key, 's1', ['act wave']);
  world.now += 1000;
  runner.op({ do: 'set', steps: ['act wave'] });
  assert.deepEqual(said(once), ['ended', undefined]);
  delete marks[once.key];
  world.now += 1000;
  await run(once.key, 's1', ['act bad:cup']);
  assert.deepEqual(said(once), ['refused', undefined]);

  world.now += 1000;
  await run(`${often.key}#${T0}`, 's2', ['act wave']);
  runner.answered({ sequence: world.sequence, answer: 1 });
  await settle();
  assert.deepEqual([said(often), overLines([often], marks).size], [['started', 'done'], 0], 'it comes again');

  // At the client's start: what an older client left without its end is over, the plan now held is not, nor an act alone.
  const left = { old: { at: 1, plan: 'pold' }, now: { at: 2, plan: 'pnow' }, act: { at: 3, sequence: 4 }, done: { at: 4, plan: 'pone', over: 'done' } };
  assert.equal(runsOver(left, { id: 'pnow', status: 'running' }), true);
  assert.deepEqual(Object.values(left).map((m) => m.over), ['ended', undefined, undefined, 'done']);
  assert.equal(runsOver(left, { id: 'pnow', status: 'running' }), false, 'once');
});
