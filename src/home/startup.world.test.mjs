// souls#7216, on a real local world with no mind (the world and gateway as routine.world.test.mjs has them):
//  - a routine whose first step is refused skips that run, with no turn, and its next repeat runs (and skips again);
//    `rule` counts and lists them;
//  - a home with a repeating routine and the start entry: its client stopped as a restart stops it, the launcher the
//    entry names (run here as the OS runs it at login; the entry's file is written with a fake scheduler, so nothing is
//    installed) starts it again, and the routine's next repeat runs.
// WORLDD, GATEWAYD and SOULS_REPLICA_PKG name a build.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from './home.mjs';
import { setStartup } from './startup.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const GATEWAYD = process.env.GATEWAYD ?? join(v2, 'target/debug/gatewayd');
const WORLDD = process.env.WORLDD ?? join(v2, 'target/debug/worldd');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const GOD = join(here, '../creator/souls-god.mjs');
const SOULS = join(here, '../cli/souls.mjs');
// The creator's kinds text the `--creator` world pins (as creator.test.mjs has it).
const KINDS = `{1: "souls:place", 2: "place", 11: ["souls:room"]}
{1: "souls:room", 2: "place", 11: ["body", "thing"]}
{1: "souls:body", 2: "family", 6: {1: ["thing"], 2: ["thing"]}}
{1: "souls:item", 2: "thing"}
{1: "r2:lamp", 2: "thing"}
`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-7216-'));
const creatorScope = randomBytes(16).toString('hex');
const godHome = join(dir, 'god', '.souls'), godToken = `creator-${creatorScope}-1.${randomBytes(32).toString('hex')}`;
// The Soul: the world's first body, beside its own lamp (the toggles world mints from scope 2b: place, room, body, lamp).
const SCOPE = '2b'.repeat(16), LAMP = `${SCOPE}-3`, SOUL = 's_k7216';
const home = join(dir, 'soul', '.souls'), soulToken = `soul-${SCOPE}-2.${randomBytes(32).toString('hex')}`;
const procs = [];
let rt;

const cmd = (path, h, args) => new Promise((ok) => {
  execFile(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: h, SOULS_REPLICA_PKG: PKG } }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1))));
});
const god = (...args) => cmd(GOD, godHome, args);
const soul = (...args) => cmd(SOULS, home, args);
const ask = (req, ms = 10_000) => request(rt.socket, req, ms);

async function waitFor(f, ms = 30_000, what = 'a condition') {
  const until = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) {
      let log = '';
      try { log = readFileSync(rt.log, 'utf8').split('\n').slice(-30).join('\n'); } catch { /* none yet */ }
      throw new Error(`timed out waiting for ${what}\n${log}`);
    }
    await sleep(100);
  }
}
const current = () => waitFor(async () => { try { const s = await ask({ op: 'status' }); return s.connected && !s.syncing && s; } catch { return false; } }, 30_000, 'the client to be current');

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, [godToken, soulToken].map((t) => `${t.split('.')[0]} ${createHash('sha256').update(t).digest('hex')}\n`).join(''));
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', '1', '--creator', `${creatorScope}-1`, '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  const g = spawn(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(g);
  const addr = await new Promise((ok, fail) => {
    let out = '';
    g.stdout.on('data', (d) => { out += d; const m = /listening (\S+)\n/.exec(out); if (m) ok(m[1]); });
    g.on('exit', (c) => fail(new Error(`gatewayd ended (${c}): ${out}`)));
  });
  const config = JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${addr}/v2/ws` } } });
  for (const [h, id, token] of [[godHome, `c_${creatorScope}-1`, godToken], [home, SOUL, soulToken]]) {
    mkdirSync(join(h, 'kinds'), { recursive: true });
    writeFileSync(join(h, 'config.json'), config);
    beenHere(h, id);
    writeFileSync(join(h, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(h, 'credentials.json'), 0o600);
  }
  writeFileSync(join(godHome, 'kinds', 'local.kinds'), KINDS);
  rt = runtimeOf(home, SOUL);
});

after(async () => {
  await god('stop').catch(() => {});
  await soul('quit').catch(() => {});
  await stopThenRemove(procs, dir);
});

const scheduleFile = () => join(home, 'souls', SOUL, 'memory', 'schedule.md');
/** Its occurrences count from its `set` time: set back by hand (the file is the owner's), its first run is in ~8 s. */
const soon = (name) => writeFileSync(scheduleFile(), readFileSync(scheduleFile(), 'utf8').split('\n')
  .map((l) => (l.includes(` · name ${name}`) ? l.replace(/ · set \S+/, ` · set ${new Date(Date.now() + 8000 - 60_000).toISOString()}`) : l)).join('\n'));
const runOf = (name, not = []) => async () => { const p = (await soul('plan')).plan; return p?.routine === name && !not.includes(p.id) && ['done', 'skipped'].includes(p.status) && p; };

test('a routine whose first step is refused skips that run with no turn, and its next repeat runs', { timeout: 240_000 }, async () => {
  await soul('status');
  const before = await current();
  const added = await soul('rule', 'add', 'every 1m', `act r2:switch_on:${SCOPE}-99`, `act r2:switch_on:${LAMP}`, '--name', 'skipper');
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.equal(added.added.refused, 'skip', 'skip is the default');
  assert.match(added.then, /a refused step skips that run/);
  soon('skipper');
  const run1 = await waitFor(runOf('skipper'), 40_000, 'the first run');
  assert.deepEqual([run1.status, run1.what, run1.step, run1.done.length], ['skipped', 'refused', 1, 0], JSON.stringify(run1));
  assert.ok(run1.reason, 'the refusal is named');
  const run2 = await waitFor(runOf('skipper', [run1.id]), 100_000, 'the next repeat');
  assert.equal(run2.status, 'skipped');
  // soulsimulation/soulsimulation#8630: `plan` asks the daemon; `rule` reads daemon.json, written by its own thread
  // after the skip is counted in memory (#8391), so it may lag by a write. Wait until it lists this run, then check all.
  const listed = await waitFor(async () => { const l = await soul('rule'); return l.skipped?.some((s) => s.plan === run2.id) && l; }, 30_000, 'rule to list the second skipped run');
  assert.equal(listed.rules.find((r) => r.name === 'skipper').skipped, 2, JSON.stringify(listed));
  assert.deepEqual(listed.skipped.map((s) => [s.routine, s.plan, s.step]), [['skipper', run1.id, 1], ['skipper', run2.id, 1]]);
  const s = await ask({ op: 'status' });
  assert.equal(s.sequence - before.sequence, 2, 'each run sent its first act, which the world refused; the step after it never went');
  assert.deepEqual(s.unanswered, []);
  const w = await ask({ op: 'wait', seconds: 0 });
  assert.equal((w.wakes ?? []).filter((x) => x.plan).length, 0, `no turn for a skipped run: ${JSON.stringify(w.wakes)}`);
  assert.equal((await soul('rule', 'remove', 'skipper')).removed.name, 'skipper');
  console.log(JSON.stringify({ k7216skip: { runs: [run1.id, run2.id], reason: run1.reason } }));
});

test('stopped as a restart stops it, the client comes back through the start entry and runs the routine\'s next repeat', { timeout: 240_000 }, async () => {
  await soul('status');
  const added = await soul('rule', 'add', 'every 1m', `act r2:switch_on:${LAMP}`, 'wait 2s', `act r2:switch_off:${LAMP}`, '--name', 'lamp');
  assert.equal(added.ok, true, JSON.stringify(added));
  soon('lamp');
  const run1 = await waitFor(runOf('lamp'), 40_000, 'the first run');
  assert.equal(run1.status, 'done');
  // The owner's yes, with a scheduler that records and installs nothing.
  const calls = [], exec = async (...c) => { calls.push(c); return { code: 0 }; };
  const platform = process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux';
  const yes = await setStartup(home, 'yes', { exec, uid: 501, platform, agentsDir: join(dir, 'LaunchAgents'), script: SOULS, env: { PATH: process.env.PATH ?? '', HOME: TEST_HOME } });
  assert.equal(yes.ok, true);
  const first = await current();
  await ask({ op: 'stop' }).catch(() => {});
  await waitFor(async () => { try { await ask({ op: 'status' }, 500); return false; } catch { return true; } }, 10_000, 'the client to stop');
  // As the OS does at login: the program the entry names, run once.
  const entry = platform === 'win32' ? readFileSync(yes.entry.file).toString('utf16le') : readFileSync(yes.entry.file, 'utf8');
  const launcher = /([^"<>]*launch\.(?:sh|cmd))/.exec(entry)?.[1];
  assert.ok(launcher && existsSync(launcher), entry);
  const r = spawnSync(platform === 'win32' ? 'cmd.exe' : '/bin/sh', platform === 'win32' ? ['/d', '/s', '/c', `""${launcher}""`] : [launcher],
    { encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: TEST_HOME, SOULS_REPLICA_PKG: PKG }, windowsVerbatimArguments: true, timeout: 90_000 });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.deepEqual(JSON.parse(r.stdout.trim().split('\n').at(-1)).started, [SOUL]);
  const again = await current();
  assert.notEqual(again.pid, first.pid, 'a new process, started by the entry');
  const run2 = await waitFor(runOf('lamp', [run1.id]), 100_000, 'the next repeat');
  assert.equal(run2.status, 'done');
  assert.deepEqual(run2.done.map((d) => d.step), [1, 2, 3]);
  assert.equal((await soul('rule', 'remove', 'lamp')).removed.name, 'lamp');
  const no = await setStartup(home, 'no', { exec, uid: 501, platform, agentsDir: join(dir, 'LaunchAgents') });
  assert.equal(existsSync(yes.entry.file), false, JSON.stringify(no));
  console.log(JSON.stringify({ k7216start: { runs: [run1.id, run2.id], pids: [first.pid, again.pid] } }));
});
