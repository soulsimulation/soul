// soulsimulation/soulsimulation#8783: a wake rule keeps who made it, from the request alone, and an away turn can take back only its own:
// never its owner's, nor one that does not say, which may be the owner's. The client's own commands, as an owner's chat and as a claimed
// away turn run them, against the Soul's own process on a made-up home. No world is needed: its gateway refuses, and its rules still answer.

import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { removeDir } from '../../tools/lib/remove.mjs';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { automationOf } from '../home/dashboard-data.mjs';
import { automationView } from '../home/automation.mjs';
import { runtimeOf } from '../home/home.mjs';
import { saved } from '../../test/there.mjs';
import { wakeLine } from '../daemon/stream-lines.mjs';
import { QUEUE_MOST, Wakes } from './wake.mjs';
import { handBack, newPlan } from '../schedule/plan.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url)), CLI = at('../cli/souls.mjs'), SOUL = 's_maker';
const AWAY = { SOULS_AWAY_TURN_ID: 't1', SOULS_AWAY_GENERATION: 'g1' };
const OLD = { id: 'w1', when: { event: ['test:old'] }, why: 'an older rule', expiresAt: null, everyMs: 0, fired: 0, setAt: 1 };   // made before rules said whose they are

test('an away turn removes its own wake rule, and neither its owner\'s nor one that does not say whose it is', async (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), '8783-'))), home = join(root, '.souls'), rt = runtimeOf(home, SOUL);
  mkdirSync(join(home, 'away'), { recursive: true }); mkdirSync(dirname(rt.state), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  writeFileSync(join(home, 'away', 'state.json'), JSON.stringify({ enabled: true, generation: 'g1' }));
  // An away turn under way, and a rule saved by an earlier client.
  writeFileSync(rt.state, JSON.stringify({ wake: { rules: [OLD], next: 2 },
    away: { claims: { t1: { generation: 'g1', until: Date.now() + 3_600_000, wakes: [], messages: [] } }, finished: [], presence: {} } }));
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [at('../daemon/daemon.mjs'), '--home', home, '--soul', SOUL, '--pkg', process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok));
  t.after(async () => { await request(rt.socket, { op: 'stop' }).catch(() => child.kill()); await gone; await removeDir(root); });
  const list = () => request(rt.socket, { op: 'wake' }, 5000);
  for (const until = Date.now() + 30_000; !(await list().catch(() => null))?.ok;) { assert.ok(child.exitCode === null && Date.now() < until, readFileSync(rt.log, 'utf8').slice(-800)); await new Promise((ok) => setTimeout(ok, 50)); }

  const run = (env, script = CLI) => (...args) => new Promise((ok) => execFile(process.execPath, [script, ...args, '--soul', SOUL], { env: { PATH: process.env.PATH, HOME: root, SOULS_HOME: home, BRAIN_MODE: 'fake', ...env } }, (_e, text) => ok(JSON.parse(text))));
  const owner = run({}), away = run(AWAY), whose = async () => (await list()).rules.map((r) => [r.id, r.by]);
  const theirs = (await owner('rule', 'add', 'act-ended', 'wake', 'look around')).added, own = (await away('rule', 'add', 'idle 30', 'wake', 'rest')).added;
  const all = [[OLD.id, null], [theirs, 'owner'], [own, 'me']];
  assert.deepEqual(await whose(), all);

  const code = (a) => a.code ?? a.refused, next = /ask your owner in a chat; rule add/;
  for (const id of [theirs, OLD.id]) {
    for (const [by, words] of [[away, ['rule', 'remove', id]], [away, ['wake', 'remove', id]], [run(AWAY, at('../cli/wake.mjs')), ['remove', id]]]) {
      const a = await by(...words);
      assert.equal(code(a), 'wake-owner-only', `${words.join(' ')}: ${JSON.stringify(a)}`);
      assert.match(a.detail, next, words.join(' '));
    }
    assert.equal(code(await away('away', 'cancel', id)), 'away-owner-only');
  }
  // No words make a rule the owner's, and no rule is changed in place: a second one like it is the Soul's own.
  assert.equal(code(await away('wake', 'add', JSON.stringify({ when: { event: 'test:x' }, why: 'x', by: 'owner' }))), 'wake-unknown-key');
  const twin = (await away('rule', 'add', 'act-ended', 'wake', 'look around')).added;
  assert.deepEqual(await whose(), [...all, [twin, 'me']], 'a refusal changes nothing');

  // What the owner sees, from what the process saved.
  const kept = await saved(rt, (s) => s.wake?.rules?.some((r) => r.id === twin)), want = [...all, [twin, 'me']], seen = (rules) => rules.map((r) => [r.id, r.by]);
  assert.deepEqual(seen((await owner('rule')).rules), want);
  assert.deepEqual(seen(automationOf(join(home, 'souls', SOUL), kept, Date.now()).wakes), want);
  assert.deepEqual(seen((await automationView({ home, souls: [SOUL] })).souls[0].wakeRules), want);

  for (const id of [own, twin]) assert.equal((await away('rule', 'remove', id)).removed, id);
  assert.deepEqual(await whose(), all.slice(0, 2));
  for (const id of [OLD.id, theirs]) assert.equal((await owner('rule', 'remove', id)).removed, id, 'the owner removes any');
  // An accept is always on the owner's yes.
  const yes = (await owner('rule', 'add', 'offer from s_bo', 'accept', 'souls:give', '--yes')).added;
  assert.ok(yes);
  assert.equal(code(await away('rule', 'remove', yes)), 'reflex-owner-only');
  assert.equal((await owner('rule', 'remove', yes)).removed, yes);
});

test('a rule made before rules said whose they are still wakes, and a wake says whose rule it came from where that is known', () => {
  const w = new Wakes('s_me', { saved: { rules: [structuredClone(OLD)], next: 2 } });
  w.op({ do: 'add', rule: { when: { event: 'test:old' }, why: 'mine' }, away: { turnId: 't1', generation: 'g1' } }, 1000);
  w.op({ do: 'add', rule: { when: { event: 'test:old' }, why: 'theirs' } }, 1000);
  assert.equal(w.onEvent({ name: 'test:old', actor: null, fields: {} }, 2000), true);
  assert.deepEqual(w.queue.map((q) => [q.rule, q.intention.by]), [['w1', undefined], ['w2', 'me'], ['w3', 'owner']]);
});

test('a full queue keeps the owner\'s wakes before the Soul\'s own, the newest of each first, and says what it dropped (#8804)', () => {
  const w = new Wakes('s_me'), away = { turnId: 't1', generation: 'g1' }, add = (event, by) => w.op({ do: 'add', rule: { when: { event }, every: '0s' }, ...(by === 'me' ? { away } : {}) }, 1000).added;
  const event = (name, at) => w.onEvent({ name, actor: null, fields: {} }, at), own = Array.from({ length: QUEUE_MOST + 5 }, () => add('test:a', 'me')), theirs = add('test:a', 'owner');
  event('test:a', 2000);
  assert.deepEqual([w.queue.length, w.queue.filter((q) => q.rule === theirs).length], [QUEUE_MOST, 1], 'one event fires them all: the owner\'s still waits');
  assert.deepEqual(w.queue.filter((q) => q.rule !== theirs).map((q) => q.rule), own.slice(6), 'and the newest of its own');
  assert.equal(w.view(2000).discarded, 6);

  const saved = new Wakes('s_me', { saved: JSON.parse(JSON.stringify(w.snapshot())) }).deliver(3000);
  assert.equal(saved.length, QUEUE_MOST);
  assert.equal(wakeLine(saved[0]).dropped, '6 waiting wakes were dropped, as at most 50 wait: 6 of your own rules', 'kept over a restart, and said as they are handed');
  assert.equal(saved.filter((q) => q.dropped).length, 1);
  assert.equal(w.deliver(3000).length, QUEUE_MOST); w.confirm();
  event('test:a', 4000); w.queue.length = 1; assert.equal(w.deliver(5000)[0].dropped, '6 waiting wakes were dropped, as at most 50 wait: 6 of your own rules', 'each time, only what went since');

  // The Soul's own never cost the owner's one, whatever they are about and whenever they came; nor a rule that does not say whose it is.
  const q = new Wakes('s_me'), wake = (rule, at, by, priority = 'events') => q.merge([{ rule, why: rule, count: 1, at, priority, ...(by ? { intention: { by } } : {}) }]);
  wake('theirs', 1, 'owner'); wake('unsaid', 2, null);
  for (let k = 0; k < 60; k++) wake(`own-${k}`, 10 + k, 'me', 'people');
  assert.ok(q.queue.some((x) => x.rule === 'theirs') && q.queue.some((x) => x.rule === 'unsaid'), q.queue.map((x) => x.rule).join());
  for (let k = 0; k < 60; k++) wake(`owner-${k}`, 100 + k, 'owner');
  assert.deepEqual(q.queue.map((x) => x.rule), Array.from({ length: QUEUE_MOST }, (_, k) => `owner-${k + 10}`), 'of the owner\'s, the newest');
});

test('a plan\'s hand-back is as much the owner\'s as the plan is (#8804)', () => {
  const back = (by) => { const p = newPlan(['wait 1s'], 1000); if (by) p.by = by; return handBack(p, 'overdue', {}, 2000); };
  const full = (by) => { const w = new Wakes('s_me'); w.merge([back(by)]); for (let k = 0; k < QUEUE_MOST; k++) w.merge([{ rule: `o${k}`, why: 'x', count: 1, at: 3000 + k, priority: 'events', intention: { by: 'owner' } }]); return w.queue.some((q) => q.plan); };
  assert.deepEqual([full('owner'), full('me'), full(null)], [true, false, false]);
});
