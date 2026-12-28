// souls#7216: the start entry. Its file is checked on macOS, Linux and Windows (a fake scheduler, a temporary
// LaunchAgents folder: nothing is installed); the launcher it names is run on the system the test runs on, as the OS
// runs it at login, and starts the client's `automation startup run`. startup.world.test.mjs runs it on a real world.
import { TEST_HOME } from '../../test/home.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { installStartJob, jobLoaded, removeJob, startJobOf } from '../away/install.mjs';
import { automationCommand } from './automation.mjs';
import { call, restToWake } from '../daemon/client.mjs';
import { notStartedSinceBoot, setStartup, startupAsk, startupOf, startupRun, startupSouls } from './startup.mjs';
import { setListening } from '../daemon/stream-lines.mjs';
import { addEntry } from '../schedule/schedule.mjs';
import { runtimeOf } from './home.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SOULS = resolve(here, '../cli/souls.mjs');
const root = mkdtempSync(join(tmpdir(), 'souls-7216-'));
after(() => rmSync(root, { recursive: true, force: true }));
let n = 0;
const newHome = (souls = []) => {
  const home = join(root, `h${++n}`, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(souls.map((s) => [s, { local: { token: 'x' } }])) }), { mode: 0o600 });
  return home;
};
const fakeExec = (calls) => async (command, args) => { calls.push([command, ...args]); return { code: 0 }; };
const scheduleOf = (home, soul) => join(home, 'souls', soul, 'memory', 'schedule.md');

for (const platform of ['darwin', 'linux', 'win32']) test(`${platform}: the start entry runs the launcher once at login, and one command takes it away`, async () => {
  const home = newHome(), calls = [], agentsDir = join(home, '..', 'LaunchAgents');
  const job = await installStartJob({ home, platform, exec: fakeExec(calls), uid: 501, node: '/example/node', script: '/example/souls.mjs', agentsDir, env: { PATH: '/usr/bin', USERNAME: 'owner', USERDOMAIN: 'PC' } });
  assert.ok(existsSync(job.file));
  assert.match(job.id, /^game\.soul\.start\.[0-9a-f]{12}$/);
  const launchMjs = readFileSync(join(home, 'startup', 'launch.mjs'), 'utf8');
  assert.match(launchMjs, /\.\.\.\["automation","startup","run"\]/, 'the launcher runs the background processes\' start, and nothing else');
  if (platform === 'darwin') {
    const plist = readFileSync(job.file, 'utf8');
    assert.equal(job.file, join(agentsDir, `${job.id}.plist`));
    assert.match(plist, /<key>RunAtLoad<\/key><true\/>/);
    assert.match(plist, /<key>AbandonProcessGroup<\/key><true\/>/, 'the processes it starts outlive it');
    assert.doesNotMatch(plist, /StartInterval|KeepAlive/, 'once at login, never again on a timer');
    assert.ok(plist.includes(`<string>${join(home, 'startup', 'launch.sh')}</string>`), 'it runs the home\'s launcher');
    assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['launchctl', 'bootout'], ['launchctl', 'bootstrap']]);
  } else if (platform === 'linux') {
    const unit = readFileSync(job.file, 'utf8');
    assert.equal(job.file, join(home, 'startup', `${job.id}.service`));
    assert.match(unit, /^Type=oneshot$/m);
    assert.match(unit, /^KillMode=process$/m, 'the processes it starts outlive it');
    assert.match(unit, /^WantedBy=default\.target$/m);
    assert.match(unit, /^ExecStart="\/bin\/sh" ".*launch\.sh"$/m);
    assert.deepEqual(calls, [['systemctl', '--user', 'link', job.file], ['systemctl', '--user', 'daemon-reload'], ['systemctl', '--user', 'enable', `${job.id}.service`]]);
    assert.equal(await jobLoaded({ job, exec: async () => ({ code: 0, stdout: 'enabled\n' }) }), true);
    assert.equal(await jobLoaded({ job, exec: async () => { throw Object.assign(new Error('no'), { code: 1, stdout: 'disabled\n' }); } }), false);
  } else {
    const bytes = readFileSync(job.file);
    assert.deepEqual([...bytes.subarray(0, 4)], [0xff, 0xfe, 0x3c, 0x00], 'UTF-16, its mark first');
    const task = bytes.toString('utf16le');
    assert.match(task, /<LogonTrigger><Enabled>true<\/Enabled><UserId>PC\\owner<\/UserId><\/LogonTrigger>/);
    assert.doesNotMatch(task, /TimeTrigger|Repetition/);
    assert.match(task, /<Command>cmd\.exe<\/Command>/);
    assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['schtasks.exe', '/Create']]);
  }
  calls.length = 0;
  const removed = await removeJob({ home, platform, exec: fakeExec(calls), uid: 501, job: startJobOf({ home, platform, agentsDir }) });
  assert.equal(existsSync(job.file), false);
  assert.equal(existsSync(join(home, 'startup', 'launch.mjs')), false);
  assert.ok(removed.files.includes(job.file));
  assert.ok(calls.length >= 1);
  assert.equal(calls.some((c) => c.includes('bootstrap') || c.includes('enable') || c.includes('/Create')), false, 'removing adds nothing');
});

test('automation startup yes|no keeps the owner\'s answer, writes or removes the entry; the question is asked until answered', async () => {
  const home = newHome(['s_a']), calls = [], agentsDir = join(home, '..', 'LaunchAgents');
  const startup = { exec: fakeExec(calls), uid: 501, agentsDir, platform: 'darwin' };
  assert.deepEqual(startupAsk(home), {}, 'souls#8014: no Soul with work of its own, nothing to ask');
  setListening(join(home, 'souls', 's_a'), 'yes');
  assert.deepEqual(Object.keys(startupAsk(home)), ['startup']);
  assert.match(startupAsk(home).startup.ask, /start again by themselves when this computer starts/);
  const yes = await automationCommand(['startup', 'yes'], { home, env: { PATH: '/usr/bin' }, startup });
  assert.equal(yes.ok, true, JSON.stringify(yes));
  assert.equal(yes.startup, 'yes');
  assert.ok(existsSync(yes.entry.file));
  assert.equal(startupOf(home).answer, 'yes');
  assert.deepEqual(startupAsk(home), {}, 'answered: not asked again');
  const view = await automationCommand([], { home, souls: [], askSoul: async () => ({ ok: false }), startup: { ...startup, exec: async () => ({ code: 0 }) } });
  assert.deepEqual([view.startup.answer, view.startup.entry.loaded], ['yes', true]);
  assert.match(view.lines.at(-1), /^Start with this computer: .*automation startup no/);
  const unattended = await automationCommand(['startup', 'no'], { home, env: { SOULS_AWAY_TURN_ID: 't' }, startup });
  assert.equal(unattended.code, 'automation-owner-only');
  const no = await automationCommand(['startup', 'no'], { home, env: {}, startup });
  assert.equal(no.ok, true, JSON.stringify(no));
  assert.ok(no.removed.includes(yes.entry.file));
  assert.equal(existsSync(yes.entry.file), false);
  assert.equal(startupOf(home).answer, 'no');
  assert.deepEqual(startupAsk(home), {});
  assert.equal((await automationCommand(['startup', 'maybe'], { home })).code, 'automation-usage');
});

test('the start starts each Soul with work of its own: a schedule entry, or listening on; never one its owner quit', async () => {
  const home = newHome(['s_rule', 's_listen', 's_idle', 's_quit']);
  addEntry(scheduleOf(home, 's_rule'), { when: 'every 5m', does: 'plan ["act wave"]', name: 'r' }, Date.now());
  setListening(join(home, 'souls', 's_listen'), 'yes');
  addEntry(scheduleOf(home, 's_quit'), { when: 'every 5m', does: 'plan ["act wave"]', name: 'q' }, Date.now());
  writeFileSync(runtimeOf(home, 's_quit').quit, '{}');
  assert.deepEqual(startupSouls(home), ['s_rule', 's_listen']);
  const asked = [];
  const r = await startupRun(home, { call: async (h, soul, req) => { asked.push([soul, req.op, req.peek]); return soul === 's_listen' ? { ok: false, code: 'no-route' } : { ok: true }; } });
  assert.deepEqual(asked, [['s_rule', 'status', true], ['s_listen', 'status', true]], 'and takes nothing told only once: nobody reads these answers');
  assert.deepEqual([r.ok, r.started, r.failed], [false, ['s_rule'], [{ soul: 's_listen', code: 'no-route' }]]);
});

test('one its owner quits while the others start is left alone', async () => {
  const home = newHome(['s_first', 's_second']), asked = [];
  for (const soul of ['s_first', 's_second']) addEntry(scheduleOf(home, soul), { when: 'every 5m', does: 'plan ["act wave"]', name: 'r' }, Date.now());
  const r = await startupRun(home, { call: async (h, soul) => { asked.push(soul); writeFileSync(runtimeOf(home, 's_second').quit, '{}'); return { ok: true }; } });
  assert.deepEqual([asked, r], [['s_first'], { ok: true, started: ['s_first'] }]);
});

test('an entry that is over is no work: done, past its end; one still to come, missed unseen or in the middle of its run is', () => {
  const now = Date.now(), at = (ms) => new Date(now + ms).toISOString(), wave = 'act wave', run = 'plan ["act wave"]';
  const cases = { s_done: [at(1000), wave, { at: now, sequence: 1 }], s_ran: [at(1000), run, { at: now, plan: 'p1', over: 'done' }], s_running: [at(1000), run, { at: now, plan: 'p1' }],
    s_waits: [at(3_600_000), wave], s_unseen: [at(1000), wave], s_ended: ['every 5m', run, null, at(2000)], s_again: ['every 5m', run, { at: now, plan: 'p1', over: 'done' }] };
  const home = newHome(Object.keys(cases)), names = {};
  for (const [soul, [when, does, mark, until]] of Object.entries(cases)) {
    const e = addEntry(scheduleOf(home, soul), { when, does, ...(until ? { until } : {}), ...(does === run ? { name: 'r' } : {}) }, now);
    if (mark) writeFileSync(runtimeOf(home, soul).state, JSON.stringify({ schedule: { marks: { [e.interval ? `${e.key}#1` : e.key]: mark } } }));
    names[soul] = e.key;
  }
  assert.ok(Object.values(names).every(Boolean), JSON.stringify(names));
  assert.deepEqual(startupSouls(home, Object.keys(cases), now + 60_000), ['s_running', 's_waits', 's_unseen', 's_again']);
});

test('a habit, a standing yes and a wake rule are work of its own too, while they last', () => {
  const now = Date.now(), over = now - 1, saved = { s_habit: { habits: { rules: [{ id: 'h1' }] } }, s_yes: { reflex: { rules: [{ id: 'r1', fired: 0, max: 3, expiresAt: now + 1000 }] } }, s_wake: { wake: { rules: [{ id: 'w1', expiresAt: null }] } },
    s_over: { reflex: { rules: [{ id: 'r1', fired: 0, max: 3, expiresAt: over }, { id: 'r2', fired: 3, max: 3, expiresAt: now + 1000 }] }, wake: { rules: [{ id: 'w1', expiresAt: over }] } }, s_none: { habits: { rules: [] } }, s_odd: 'half a fi' };
  const home = newHome(Object.keys(saved));
  for (const [soul, s] of Object.entries(saved)) writeFileSync(runtimeOf(home, soul).state, typeof s === 'string' ? s : JSON.stringify(s));
  assert.deepEqual(startupSouls(home), ['s_habit', 's_yes', 's_wake']);
});

test('a command that starts a Soul wakes the others with a rule that have no process; the start of all asks each itself', async () => {
  const home = newHome(['s_one', 's_habit', 's_runs', 's_none', 's_quit']), woken = [];
  for (const s of ['s_one', 's_habit', 's_runs', 's_quit']) writeFileSync(runtimeOf(home, s).state, JSON.stringify({ habits: { rules: [{ id: 'h1' }] } }));
  writeFileSync(runtimeOf(home, 's_quit').quit, '{}');
  writeFileSync(runtimeOf(home, 's_runs').lock, JSON.stringify({ pid: process.pid, soul: 's_runs' }) + '\n');
  assert.deepEqual(await restToWake(home, 's_one'), ['s_habit']);
  const stop = Object.assign(new Error('it ended'), { code: 'stop-here' });
  await assert.rejects(call(home, 's_one', { op: 'status' }, { startReady: async () => { throw stop; }, wakeRest: (...a) => woken.push(a) }), { code: 'stop-here' });
  assert.deepEqual(woken, [], 'a start that failed wakes nobody');
});

test('doctor\'s reading: a repeating rule whose client has not run since the computer started', () => {
  const home = newHome(['s_old', 's_new', 's_never', 's_once', 's_quit']);
  const now = Date.now(), bootAt = now - 3_600_000;
  writeFileSync(runtimeOf(home, 's_quit').quit, '{}');
  for (const s of ['s_old', 's_new', 's_never', 's_quit']) addEntry(scheduleOf(home, s), { when: 'every 5m', does: 'plan ["act wave"]', name: 'walk' }, now);
  addEntry(scheduleOf(home, 's_once'), { when: 'in 5m', does: 'act wave' }, now);
  for (const [s, t] of [['s_old', bootAt - 60_000], ['s_new', bootAt + 60_000], ['s_once', bootAt - 60_000]]) {
    writeFileSync(runtimeOf(home, s).state, '{}');
    utimesSync(runtimeOf(home, s).state, t / 1000, t / 1000);
  }
  const found = notStartedSinceBoot(home, ['s_old', 's_new', 's_never', 's_once', 's_quit'], { now, bootAt });
  assert.deepEqual(found.map((f) => [f.soul, f.rules, f.lastRan === null]), [['s_old', ['walk'], false], ['s_never', ['walk'], true]]);
});

test('under test, the real scheduler is refused', async () => {
  await assert.rejects(installStartJob({ home: newHome(), platform: 'linux', env: { NODE_TEST_CONTEXT: 'child' } }), { code: 'away-test-launchagents' });
});

test('the launcher the entry names runs on this system as the OS runs it: the client\'s start, with no model and no turn', async () => {
  const home = newHome(), calls = [];
  const job = await installStartJob({ home, platform: process.platform === 'win32' ? 'win32' : 'linux', exec: fakeExec(calls), node: process.execPath, script: SOULS, env: { PATH: process.env.PATH ?? '', HOME: TEST_HOME } });
  const launcher = process.platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', `""${job.launcher}""`]] : ['/bin/sh', [job.launcher]];
  const r = spawnSync(launcher[0], launcher[1], { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: TEST_HOME }, windowsVerbatimArguments: true, timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const answer = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.deepEqual([answer.ok, answer.started], [true, []], 'no Soul with work of its own: nothing to start');
  assert.equal(existsSync(join(home, 'startup', 'launch-error.json')), false);
});
