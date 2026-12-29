// souls#7159, on a real local world with no mind: a routine (`routine add`, a named schedule entry whose `do` is a
// plan) runs on each repeat of `every 1m` across a restart of the Soul's client, each run's acts sent once, with no model
// turn and no wake (it finished, and its routine did not ask to be told); `routine` lists it and `routine remove` takes
// it away. The world is `worldd gateway-link --creator` (G1b, its toggles world: a lamp beside the body) behind the real
// gateway (`gatewayd`, I1), as plan.world.test.mjs has it. WORLDD, GATEWAYD and SOULS_REPLICA_PKG name a build.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-7159-'));
const creatorScope = randomBytes(16).toString('hex');
const godHome = join(dir, 'god', '.souls'), godToken = `creator-${creatorScope}-1.${randomBytes(32).toString('hex')}`;
// The Soul: the world's first body, beside its own lamp (the toggles world mints from scope 2b: place, room, body, lamp).
const SCOPE = '2b'.repeat(16), LAMP = `${SCOPE}-3`, SOUL = 's_k7159';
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

test('a routine every minute runs on each repeat across a client restart, with no turn and no wake', { timeout: 240_000 }, async () => {
  await soul('status');
  const first = await current();
  const added = await soul('routine', 'add', 'lamp', 'every 1m', `act r2:switch_on:${LAMP}`, 'wait 2s', `act r2:switch_off:${LAMP}`);
  assert.equal(added.ok, true, JSON.stringify(added));
  assert.deepEqual([added.added.name, added.added.every, added.added.plan.length], ['lamp', '1m', 3]);
  // Its occurrences count from its `set` time: set back 52 s by hand (the file is the owner's), its first run is in
  // about 8 s and its second a minute after that.
  const firstAt = Date.now() + 8000;
  const text = readFileSync(scheduleFile(), 'utf8').replace(/ · set \S+/, ` · set ${new Date(firstAt - 60_000).toISOString()}`);
  writeFileSync(scheduleFile(), text);

  const run1 = await waitFor(async () => { const p = (await soul('plan')).plan; return p?.routine === 'lamp' && p.status === 'done' && p; }, 40_000, 'the first run');
  assert.deepEqual(run1.done.map((d) => d.step), [1, 2, 3]);
  const listed1 = (await soul('routine')).routines;
  assert.deepEqual(listed1.map((r) => [r.name, r.status, r.plan]), [['lamp', 'started', run1.id]], JSON.stringify(listed1));

  const sentFirst = (await current()).sent - first.sent;
  // The client stops between two runs, and starts again as the next command of any harness starts it.
  await ask({ op: 'stop' }).catch(() => {});
  await waitFor(async () => { try { await ask({ op: 'status' }, 500); return false; } catch { return true; } }, 10_000, 'the client to stop');
  await soul('status');
  const again = await current();
  assert.notEqual(again.pid, first.pid, 'a new process');

  const run2 = await waitFor(async () => { const p = (await soul('plan')).plan; return p?.routine === 'lamp' && p.id !== run1.id && p.status === 'done' && p; }, 100_000, 'the second run');
  assert.deepEqual(run2.done.map((d) => d.step), [1, 2, 3]);
  const s = await ask({ op: 'status' });
  assert.deepEqual([sentFirst, s.sent], [2, 2], 'two runs of two acts, each sent once'); // `sent`: by this process
  assert.deepEqual(s.unanswered, []);
  const w = await ask({ op: 'wait', seconds: 0 });
  assert.equal((w.wakes ?? []).filter((x) => x.plan).length, 0, `no wake for a run that finished: ${JSON.stringify(w.wakes)}`);

  assert.equal((await soul('routine', 'remove', 'lamp')).removed.name, 'lamp');
  assert.deepEqual((await soul('routine')).routines, []);
  console.log(JSON.stringify({ k7159: { runs: [run1.id, run2.id], restartedPid: [first.pid, again.pid], sent: sentFirst + s.sent } }));
});
