// souls#7215: `rule`, one verb for what happens later, in front of the stores that already run it (no world, no daemon).
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { takeHomeLock } from '../home/lock.mjs';
import { readSchedule } from '../schedule/schedule.mjs';
import { COSTS, MOVED, ruleLocal, ruleOf, whenOf } from './rule.mjs';
import { requestOf } from './request.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-7215-'));
after(() => rmSync(dir, { recursive: true, force: true }));

test('a <when> is a time, a calendar item, an event, a thing\'s state or an offer', () => {
  assert.deepEqual(whenOf('every day 07:30'), { time: 'every day 07:30' });
  assert.deepEqual(whenOf('item 0123456789abcdef0123456789abcdef-1'), { time: 'item 0123456789abcdef0123456789abcdef-1' });
  assert.deepEqual(whenOf('act-ended').rule, { when: { event: 'client:act-ended' } });
  assert.deepEqual(whenOf('soul-arrives s_bo').rule, { when: { event: 'souls:move-ended', from: ['s_bo'] } });
  assert.deepEqual(whenOf('idle 10').rule, { when: { event: 'client:idle', fields: { 1: 600 } } });
  assert.equal(whenOf('called').rule.called, true);
  assert.deepEqual(whenOf('{"thing":"t1","state":"free"}'), { state: true, rule: { when: { thing: 't1', state: 'free' } } });
  assert.deepEqual(whenOf('{"event":"eden:light-changed"}'), { event: true, rule: { when: { event: 'eden:light-changed' } } });
  assert.deepEqual(whenOf('offer from s_a s_b'), { offer: ['s_a', 's_b'] });
  for (const bad of ['', 'idle 0', 'soul-arrives bob', 'offer from bob', '{nope']) assert.equal(whenOf(bad).refused, 'rule-when', bad);
});

test('each <do> goes to the store that runs it: acts and steps to the schedule, a wake to a rule or the schedule, accept to a reflex', () => {
  assert.deepEqual(requestOf(['rule']), { local: 'rule', do: 'list', soul: undefined });
  assert.deepEqual(requestOf(['rule', 'add', 'every day 07:30', 'act', 'sit:bench', 'walk:pier', '--soul', 's_x']),
    { local: 'rule', do: 'add', when: 'every day 07:30', does: 'act sit:bench walk:pier', until: undefined, missed: undefined, soul: 's_x' });
  const steps = requestOf(['rule', 'add', 'world 08:00', 'act wave', 'wait 5m', '--name', 'morning', '--tell-end']);
  assert.deepEqual([steps.local, steps.steps, steps.name, steps.tellEnd], ['rule', ['act wave', 'wait 5m'], 'morning', true]);
  // Words heard are the one event whose acts the schedule keeps (as its JSON pattern); any other event wakes.
  assert.equal(requestOf(['rule', 'add', '{"event":"souls:said"}', 'act', 'wave']).when, '{"event":"souls:said"}');
  // One act on any other event is a habit, on the owner's yes (../reflex/habit.test.mjs); steps wait for a time.
  for (const ev of ['act-ended', 'idle 30', 'soul-arrives', '{"event":"souls:move-ended"}']) {
    assert.equal(requestOf(['rule', 'add', ev, 'act', 'wave']).refused, ev === 'act-ended' ? 'habit-after-an-act' : 'habit-needs-owner-yes', ev);
    assert.equal(requestOf(['rule', 'add', ev, 'act wave', 'wait 5m']).refused, 'rule-when-do', ev);
  }
  // A wake: at a time, the schedule's; on an event or a thing's state, a wake rule with its cooldown.
  assert.equal(requestOf(['rule', 'add', '2026-12-09T08:00:00Z', 'wake', 'the', 'market', 'opens']).does, 'wake the market opens');
  assert.deepEqual(requestOf(['rule', 'add', 'idle 20', 'wake', 'look around', '--every', '1h']).req,
    { op: 'wake', do: 'add', rule: { when: { event: 'client:idle', fields: { 1: 1200 } }, why: 'look around', every: '1h' } });
  assert.deepEqual(requestOf(['rule', 'add', '{"thing":"t1","state":"free"}', 'wake', 'the kettle is free']).req.rule,
    { when: { thing: 't1', state: 'free' }, why: 'the kettle is free' });
  assert.deepEqual(requestOf(['rule', 'try', 'act-ended', 'wake', 'x']).req, { op: 'wake', do: 'try', rule: { when: { event: 'client:act-ended' }, why: 'x' } });
  // An accept is a reflex, on the owner's yes: without it, the question to ask.
  const ask = requestOf(['rule', 'add', 'offer from s_bo', 'accept', 'carry']);
  assert.equal(ask.refused, 'reflex-needs-owner-yes');
  assert.match(ask.ask, /accept carry offers from s_bo/);
  assert.equal(requestOf(['rule', 'add', 'offer from s_bo', 'accept', 'carry', '--max', '3', '--yes']).req.rule.max, 3);
  // Removing goes by the id's store.
  assert.deepEqual(requestOf(['rule', 'remove', 'w2']).req, { op: 'wake', do: 'remove', id: 'w2' });
  assert.deepEqual(requestOf(['rule', 'remove', 'r1']).req, { op: 'reflex', do: 'remove', id: 'r1' });
  assert.deepEqual(requestOf(['rule', 'remove', 'morning']), { local: 'rule', do: 'remove', id: 'morning', soul: undefined });
});

test('a <when> and a <do> that do not go together are refused by name, before anything is kept', () => {
  for (const [words, code] of [
    [['rule', 'add', 'offer from s_a', 'wake', 'x'], 'rule-when-do'],
    [['rule', 'add', 'every day 07:00', 'accept', 'carry', '--yes'], 'rule-when-do'],
    [['rule', 'add', '{"thing":"t1","state":"free"}', 'act', 'sit:t1'], 'rule-when-do'],
    [['rule', 'add', 'called', 'act', 'wave'], 'rule-when-do'],
    [['rule', 'try', 'every day 07:00', 'wake', 'x'], 'rule-usage'],
    [['rule', 'try', 'act-ended', 'act', 'wave'], 'rule-usage'],
    [['rule', 'add', 'every day 07:00', 'act', 'wave', '--fast'], 'unknown-flag'],
    [['rule', 'add', 'every day 07:00'], 'rule-usage'],
    [['rule', 'nope'], 'rule-usage'],
  ]) assert.equal(requestOf(words).refused, code, words.join(' '));
});

test('rule lists every rule of the Soul with what it costs; add and remove keep the schedule file', () => {
  const soulDir = join(dir, 'souls', 's_x'), stateFile = join(dir, 'state.json');
  mkdirSync(soulDir, { recursive: true });
  const now = Date.parse('2026-12-09T06:00:00Z');
  writeFileSync(stateFile, JSON.stringify({
    wake: { rules: [{ id: 'w1', when: { event: 'client:act-ended' }, why: 'an act ended', fired: 2, expiresAt: null, everyMs: 600_000, counts: [] }] },
    reflex: { rules: [{ id: 'r1', when: { event: 'souls:offer' }, send: { verb: 'souls:accept' }, fired: 0, max: 10, expiresAt: now + 3_600_000 }] },
  }));
  assert.equal(ruleLocal({ do: 'list' }, { soulDir, stateFile: join(dir, 'none.json'), now }).rules.length, 0);
  const a = ruleLocal(requestOf(['rule', 'add', 'every day 07:30', 'act', 'sit:bench']), { soulDir, stateFile, now });
  assert.equal(a.added.do, 'acts');
  // soulsimulation#9535: acts that would be refused when due are refused now, and nothing is kept
  for (const [acts, code] of [[['walk:pier', 'sit:bench'], 'act-fallback-not-alike'], [['join:0a-5'], 'act-is-a-command']]) {
    assert.throws(() => ruleLocal(requestOf(['rule', 'add', 'every day 08:00', 'act', ...acts]), { soulDir, stateFile, now }), { code });
  }
  assert.equal(ruleLocal({ do: 'list' }, { soulDir, stateFile: join(dir, 'none.json'), now }).rules.length, 1);
  assert.equal(a.added.costs, COSTS.acts);
  assert.match(a.then, /no turn of yours/);
  const b = ruleLocal(requestOf(['rule', 'add', 'world 08:00', 'act wave', 'wait 5m', '--name', 'morning']), { soulDir, stateFile, now });
  assert.deepEqual([b.added.do, b.added.name, b.added.plan], ['steps', 'morning', ['act wave', 'wait 5m']]);
  assert.throws(() => ruleLocal(requestOf(['rule', 'add', 'world 08:00', 'fly away']), { soulDir, stateFile, now }), (e) => typeof e.code === 'string');
  const c = ruleLocal(requestOf(['rule', 'add', '2026-12-09T08:00:00Z', 'wake', 'the market opens']), { soulDir, stateFile, now });
  assert.equal(c.added.costs, COSTS.wake);
  const { rules } = ruleLocal({ do: 'list' }, { soulDir, stateFile, now });
  assert.deepEqual(rules.map((r) => [r.id, r.do, r.costs]), [
    [a.added.id, 'acts', COSTS.acts], [b.added.id, 'steps', COSTS.plan], [c.added.id, 'wake', COSTS.wake], ['w1', 'wake', COSTS.wake], ['r1', 'accept', COSTS.accept]]);
  // each says in one line what it does, for the owner
  assert.deepEqual(rules.map((r) => r.says), ['By itself, every day 07:30: sit:bench.', 'By itself, at 08:00 in the world: act wave, then wait 5m.',
    'Its agent is woken at 2026-12-09T08:00:00.000Z: the market opens.', rules[3].says, `By itself, it accepts any offers, 0 of 10 times so far, until ${rules[4].expiresAt}.`]);
  assert.match(readFileSync(join(soulDir, 'memory', 'schedule.md'), 'utf8'), /name morning/);
  assert.equal(ruleLocal({ do: 'remove', id: 'morning' }, { soulDir, stateFile, now }).removed.name, 'morning');
  assert.equal(ruleLocal({ do: 'remove', id: a.added.id }, { soulDir, stateFile, now }).removed.id, a.added.id);
  assert.equal(ruleLocal({ do: 'list' }, { soulDir, stateFile, now }).rules.length, 3);
});

test('the four commands rule took over each name the rule form that does it now', () => {
  assert.deepEqual(Object.keys(MOVED).sort(), ['reflex', 'routine', 'schedule', 'wake']);
  for (const form of Object.values(MOVED)) assert.match(form, /^rule /);
});

test('souls#7216: a steps rule\'s skipped runs are counted by its name, or by its id when it has none', () => {
  const soulDir = mkdtempSync(join(tmpdir(), 'souls-7216-rule-')), stateFile = join(soulDir, 'state.json');
  try {
    const a = ruleLocal({ do: 'add', when: 'every 5m', steps: ['act wave'] }, { soulDir, stateFile });
    const b = ruleLocal({ do: 'add', when: 'every 5m', steps: ['act wave'], name: 'walk', onRefused: 'wake' }, { soulDir, stateFile });
    assert.match(a.then, /a refused step skips that run/);
    assert.match(b.then, /you are woken if a step is refused/);
    writeFileSync(stateFile, JSON.stringify({ schedule: { skips: { [a.added.id]: 2, walk: 1 }, skipped: [{ routine: a.added.id, plan: 'p1', step: 1 }] } }));
    const listed = ruleLocal({ do: 'list' }, { soulDir, stateFile });
    assert.deepEqual(listed.rules.map((r) => [r.name ?? r.id, r.skipped]), [[a.added.id, 2], ['walk', 1]]);
    assert.equal(listed.skipped.length, 1);
    // once a run began, `plan` is that run's id: the steps are still said
    const marks = Object.fromEntries(readSchedule(join(soulDir, 'memory', 'schedule.md')).entries.map((e) => [`${e.key}#1`, { at: Date.now(), plan: 'p1', over: 'refused' }]));
    writeFileSync(stateFile, JSON.stringify({ schedule: { marks } }));
    assert.deepEqual(ruleLocal({ do: 'list' }, { soulDir, stateFile }).rules.map((r) => [r.plan, r.steps, r.says]), Array(2).fill(['p1', ['act wave'], 'By itself, every 5m: act wave.']));
  } finally { rmSync(soulDir, { recursive: true, force: true }); }
});

// soulsimulation/soulsimulation#9707: two rules added at once both said "added", under one id, and one was lost.
// Each process adds one rule and is done, as a command is, and the next round begins when all six are: a process adding
// ten without a pause took the lock back each time it let go, and could keep another out for its whole two seconds.
test('rules added at once are each kept, under their own ids; one that cannot have its turn is refused by name', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'rule-many-')), soulDir = join(home, 'souls/s_x'), stateFile = join(home, 'none.json'), MANY = 6, EACH = 10;
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const code = `import { ruleLocal } from ${JSON.stringify(new URL('./rule.mjs', import.meta.url).href)};
    process.stdin.on('data', () => {
      const at = Date.now(), said = {};
      try { said.id = ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, ${JSON.stringify({ home, soulDir, stateFile })}).added.id; } catch (e) { said.refused = [e.code, e.syscall ?? '', e.message]; }
      process.stdout.write(JSON.stringify({ ...said, ms: Date.now() - at }) + '\\n');
    });
    process.stderr.write('ready');`;
  const all = Array.from({ length: MANY }, () => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'pipe' })), ended = all.map((p) => once(p, 'close'));
  t.after(() => { for (const p of all) p.kill(); });
  const lines = all.map((p) => createInterface({ input: p.stdout })[Symbol.asyncIterator]());
  await Promise.all(all.map((p) => once(p.stderr, 'data')));
  const add = async (k) => { all[k].stdin.write('go\n'); return JSON.parse((await lines[k].next()).value); };
  const added = [], waits = [];
  for (let round = 0; round < EACH; round++) {
    for (const [k, said] of (await Promise.all(all.map((_, i) => add(i)))).entries()) {
      waits.push(said.ms);
      if (said.id) { added.push(said.id); continue; }
      // A machine so slow that five adds before it took two seconds: refused for that alone, and never sooner. The same
      // command again, with nobody before it now, has its turn.
      assert.deepEqual(said.refused, ['schedule-in-use', '', 'schedule-in-use: other commands are writing the schedule: nothing was changed, run the same command again']);
      assert.ok(said.ms >= 2000, `refused after ${said.ms} ms`);
      const again = await add(k);
      assert.ok(again.id, `the same command again: ${JSON.stringify(again)}`);
      added.push(again.id);
    }
  }
  for (const p of all) p.stdin.end();
  await Promise.all(ended);
  t.diagnostic(`the longest an add took: ${Math.max(...waits)} ms`);
  assert.equal(new Set(added).size, MANY * EACH);
  assert.deepEqual(ruleLocal({ do: 'list' }, { soulDir, stateFile }).rules.map((r) => r.id).sort(), added.sort());
  const release = takeHomeLock(home, 'schedule');
  assert.throws(() => ruleLocal({ do: 'remove', id: added[0] }, { home, soulDir, stateFile }), { code: 'schedule-in-use' });
  release();
  assert.equal(ruleLocal({ do: 'remove', id: added[0] }, { home, soulDir, stateFile }).removed.id, added[0]);
  // a home whose locks folder cannot be made or written
  rmSync(join(home, 'locks'), { recursive: true });
  writeFileSync(join(home, 'locks'), '');
  assert.throws(() => ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, { home, soulDir, stateFile }), (e) => e.code === 'home-unreadable' && /the schedule cannot be written: this home's folder `locks` cannot be \(EEXIST\); nothing was changed/.test(e.message));
  assert.equal(ruleLocal({ do: 'list' }, { soulDir, stateFile }).rules.length, added.length - 1);
});

// On Windows a file that something has open is not replaced until it is closed: a rule added while the Soul's client read
// the schedule was refused at once (EPERM, rename). Elsewhere nothing is held, and this passes either way.
test('soulsimulation#9707: a rule is added while another process has the schedule open for a moment', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'rule-held-')), at = { home, soulDir: join(home, 'souls/s_x'), stateFile: join(home, 'none.json') };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const add = () => ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, at).added.id, first = add();
  const file = JSON.stringify(join(at.soulDir, 'memory/schedule.md'));
  const reader = spawn(process.execPath, ['-e', `const fs = require('fs'), f = fs.openSync(${file}, 'r'); process.stderr.write('open'); setTimeout(() => fs.closeSync(f), 200);`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const closed = once(reader, 'close');
  await once(reader.stderr, 'data');
  const second = add();
  await closed;
  assert.deepEqual(ruleLocal({ do: 'list' }, at).rules.map((r) => r.id), [first, second]);
});

test('soulsimulation#9707: a schedule that stays open in another program is refused by name, unchanged, and the same command goes through after', { skip: process.platform !== 'win32' && 'only Windows holds an open file' }, async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'rule-kept-')), at = { home, soulDir: join(home, 'souls/s_x'), stateFile: join(home, 'none.json') };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const add = () => ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, at).added.id, list = () => ruleLocal({ do: 'list' }, at).rules.map((r) => r.id), first = add();
  const reader = spawn(process.execPath, ['-e', `require('fs').openSync(${JSON.stringify(join(at.soulDir, 'memory/schedule.md'))}, 'r'); process.stderr.write('open'); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => reader.kill());
  await once(reader.stderr, 'data');
  assert.throws(add, (e) => e.code === 'schedule-in-use' && /^schedule-in-use: run the same command again: .*nothing was changed/.test(e.message));
  assert.deepEqual(list(), [first]);
  reader.kill(); await once(reader, 'close');
  assert.deepEqual([first, add()], list());
});

test('soulsimulation#9707: a schedule that may not be read is refused by name in every command, unchanged', { skip: (process.platform === 'win32' || process.getuid?.() === 0) && 'a file mode refuses nobody here' }, (t) => {
  const home = mkdtempSync(join(tmpdir(), 'rule-shut-')), at = { home, soulDir: join(home, 'souls/s_x'), stateFile: join(home, 'none.json') };
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const add = () => ruleLocal({ do: 'add', when: 'every 5m', does: 'act wave' }, at).added.id, list = () => ruleLocal({ do: 'list' }, at).rules.map((r) => r.id), first = add();
  const file = join(at.soulDir, 'memory/schedule.md');
  chmodSync(file, 0o000);
  for (const command of [list, add, () => ruleLocal({ do: 'remove', id: first }, at)]) {
    assert.throws(command, (e) => e.code === 'schedule-in-use' && /^schedule-in-use: run the same command again: the schedule cannot be read just now, nothing was changed \(EACCES\)/.test(e.message));
  }
  chmodSync(file, 0o600);
  assert.deepEqual(list(), [first]);
});
