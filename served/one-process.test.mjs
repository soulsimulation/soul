// souls#6423: a copy that hands off to its home's installed client runs it in its own process, so the stop an app
// sends the command reaches the command that runs. Through the built soul.mjs, a home whose `bin/eden.mjs` is a copy
// of the same version (the folder copy and the home's client, as on a person's machine). No world: the Soul's daemon
// runs with a refused connection, as in src/cli/next-many.test.mjs. Every Node process a command starts writes its pid
// on its first line (NODE_OPTIONS --import), so the count does not race a fast command.
import { TEST_HOME } from '../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { DEFAULT_PKG, request, start } from '../src/daemon/client.mjs';
import { runtimeOf } from '../src/home/home.mjs';
import { build } from './build.mjs';
import { ended, killIfRunning, removeDir } from '../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const dir = mkdtempSync(join(tmpdir(), 'souls-one-process-'));
const folder = join(dir, 'folder'), home = join(folder, '.souls'), soul = join(folder, 'soul.mjs');
const SOUL = 's_wren6423';
const counter = join(dir, 'count.mjs');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
let daemon;

before(() => {
  build({ out: join(dir, 'served'), version: '2.5.0' });
  mkdirSync(join(home, 'bin'), { recursive: true });
  copyFileSync(join(dir, 'served', 'soul.mjs'), soul);
  copyFileSync(join(dir, 'served', 'soul.mjs'), join(home, 'bin', 'eden.mjs'));
  writeFileSync(counter, "import { appendFileSync } from 'node:fs';\nappendFileSync(process.env.PIDS, `${process.pid}\\n`);\n");
});
after(async () => {
  await request(runtimeOf(home, SOUL).socket, { op: 'stop' }, 3000).catch(() => {});
  // souls#6726: the daemon may end between the check and the kill, and hold its folder a moment after it ends
  if (daemon) { killIfRunning(daemon); await ended([daemon]); }
  await removeDir(dir);
});

/** `node soul.mjs <words>` in the folder; `pids` lists every Node process it started. */
function run(words, pids) {
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, PIDS: pids, NODE_OPTIONS: `--import=${pathToFileURL(counter).href}` };
  const p = spawn(process.execPath, [soul, ...words], { cwd: folder, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  return { p, done: new Promise((ok) => p.on('close', (code) => ok({ code, out, err }))) };
}
const started = (pids) => { try { return readFileSync(pids, 'utf8').trim().split('\n').filter(Boolean).map(Number); } catch { return []; } };

test('A2: help through the folder copy starts one Node process and prints what the home\'s client prints', async () => {
  const pids = join(dir, 'help.pids');
  const r = await run(['help'], pids).done;
  assert.equal(r.code, 0, r.err);
  assert.equal(started(pids).length, 1, `Node processes started: ${started(pids).length}`);
  const direct = await new Promise((ok) => {
    const p = spawn(process.execPath, [join(home, 'bin', 'eden.mjs'), 'help'], { cwd: folder, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => ok(out));
  });
  assert.equal(r.out, direct, 'the same bytes');
});

test('A1: a waiting `next` sent SIGTERM leaves no process of that command 2 s later', async () => {
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } },
    souls: { [SOUL]: { name: 'Wren', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${randomBytes(16).toString('hex')}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  daemon = start(home, SOUL, PKG);
  const status = () => request(runtimeOf(home, SOUL).socket, { op: 'status' }, 3000).catch(() => null);
  for (const until = Date.now() + 20_000; !(await status())?.ok;) { assert.ok(Date.now() < until, 'the daemon did not answer'); await sleep(50); }
  const pids = join(dir, 'next.pids');
  const { p, done } = run(['next', '--within', '120s'], pids);
  for (const until = Date.now() + 20_000; (await status())?.listener?.next?.waiting !== true;) {
    assert.ok(Date.now() < until, `next is not waiting: ${JSON.stringify((await status())?.listener)}`);
    await sleep(50);
  }
  const all = started(pids);
  p.kill('SIGTERM');
  await done;
  let left = all;
  for (const until = Date.now() + 2000; left.length && Date.now() < until; await sleep(50)) left = all.filter(alive);
  for (const pid of left) killIfRunning(pid);
  assert.deepEqual(left, [], `of ${all.length} Node processes the command started, alive 2 s after SIGTERM: ${left.join(', ')}`);
});

test('a half-written home client is refused in one plain line, not a module trace', async () => {
  const other = join(dir, 'half'), otherHome = join(other, '.souls');
  mkdirSync(join(otherHome, 'bin'), { recursive: true });
  const text = readFileSync(soul, 'utf8');
  writeFileSync(join(otherHome, 'bin', 'eden.mjs'), text.slice(0, text.indexOf('const FILES = ') + 200));
  const r = await new Promise((ok) => {
    const p = spawn(process.execPath, [soul, 'help'], { cwd: other, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: otherHome }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => ok({ code, out, err }));
  });
  assert.equal(r.code, 1);
  assert.equal(r.err, '', 'nothing on stderr');
  const said = JSON.parse(r.out);
  assert.equal(said.ok, false, r.out);
  assert.match(said.detail, /\S/);
});
