// soulsimulation/soul#776, on a real local world with fake minds: after `quit` nothing of the Soul runs here, with a
// listener open (`stream --next`, `next`) and without one; another home on the same computer goes on; and the Soul
// starts again right afterwards. The world is the kit's test world behind the real gateway, as next-once starts it.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-776-'));
const home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const procs = [], chats = [];
let named, soul, grant, directory;

function run(path, args, ready, stdout = null) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; stdout?.(out); const m = ready?.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${path} ended (${c}): ${out}`)));
    if (!ready) ok(null);
  });
}
async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}
const lines = (text) => text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
const status = () => request(runtimeOf(home, soul).socket, { op: 'status' }, 3000).catch(() => null);
const mailbox = (path, body) => fetch(`http://${directory}/v1/mailbox/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
/** One command, as a harness runs it: its last line and how long it held the chat, s. */
function souls(...args) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { answer: lines(r.stdout).at(-1), held_s: (Date.now() - t0) / 1000 };
}
before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  let out = '';
  await run(bin('worldd'), ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1',
    '--rooms', '1', '--bodies', '1', '--testworld'], null, (o) => { out = o; });
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  named = await waitFor(() => {
    const n = Object.fromEntries(out.trim().split('\n').map((l) => l.split(' ')).filter((p) => p[0] === 'testworld').map(([, id, ...name]) => [name.join(' '), id]));
    return n.soul && n['the west chair'] && n['the chair in the square'] && n['the square'] && n;
  }, 10_000, 'the test world\'s names');
  grant = `soul-${named.soul}`;
  const token = `${grant}.${randomBytes(32).toString('hex')}`;
  soul = `s_${named.soul}`;
  writeFileSync(tokens, `${grant} ${createHash('sha256').update(token).digest('hex')}\n`);
  [, directory] = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1',
    '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], /listening on (\S+)\n/);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens,
    '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], /listening (\S+)\n/);
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } },
    souls: { [soul]: { name: 'Wren', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  souls('status');
  await waitFor(async () => { const s = await status(); return s?.connected && !s.syncing; }, 30_000, 'the Soul to sign in');
  souls('look');
});

const home2 = join(dir, 'second', '.souls'), OTHER = `s_${'b'.repeat(32)}-9`; // its world never answers: its program runs and keeps trying
after(async () => {
  for (const c of chats) if (c.exitCode === null) c.kill('SIGKILL');
  await request(runtimeOf(home, soul).socket, { op: 'stop' }, 2000).catch(() => {});
  await request(runtimeOf(home2, OTHER).socket, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** A listener as an app keeps it: its own program; its lines and its end. */
function listener(...args) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'] }); // `presence hold` ends when its input does
  chats.push(p);
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  return { p, lines: () => lines(out), ended: new Promise((ok) => p.on('exit', (code) => ok(code))) };
}
const within = (promise, ms, what) => Promise.race([promise, sleep(ms).then(() => { throw new Error(`timed out waiting for ${what}`); })]);
/** Nothing of the Soul answers here for `ms`: longer than a listener once took to start it again (about 3 s). */
async function staysDown(ms = 6000) { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) assert.equal(await status(), null, 'the Soul runs again'); }
async function startAgain() {
  souls('--soul', 'Wren', 'status');
  await waitFor(async () => { const s = await status(); return s?.connected && !s.syncing; }, 30_000, 'the Soul to sign in again');
}

test('without a listener: quit is ok, nothing runs, and the Soul starts again right afterwards', { timeout: 120_000 }, async () => {
  assert.equal(souls('quit').answer.ok, true);
  assert.equal(await status(), null);
  await startAgain();
});

for (const args of [['stream', '--next', '--kinds', 'mail'], ['stream', '--no-hold', '--kinds', 'mail'], ['next', '--within', '10m'], ['listen', '--follow'], ['presence', 'hold']])
  test(`with \`${args.join(' ')}\` open: quit ends it, it says why, and nothing comes back; then the Soul starts again`, { timeout: 180_000 }, async () => {
    const l = listener(...args);
    await sleep(4000); assert.equal(l.p.exitCode, null, `the listener ended early: ${JSON.stringify(l.lines())}`);
    const { answer } = souls('quit');
    assert.equal(answer.ok, true, JSON.stringify(answer));
    assert.equal('listened' in answer, false, 'a word between the programs is not for the reader');
    const code = await within(l.ended, args[0] === 'presence' ? 12_000 : 5000, 'the listener to end'); // presence renews every 10 s
    if (args[0] === 'presence') assert.equal(l.lines().at(-1).presence, 'released', JSON.stringify(l.lines()));
    else {
      assert.equal(code, args[0] === 'next' ? 4 : 0);
      assert.deepEqual(l.lines().filter((x) => x.kind === 'stopped').map((x) => x.why), ['quit']);
    }
    await staysDown();
    await startAgain();
  });

test('another home on this computer goes on undisturbed', { timeout: 120_000 }, async () => {
  mkdirSync(home2, { recursive: true });
  writeFileSync(join(home2, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } }, souls: { [OTHER]: { name: 'Ada', world: 'local' } } }));
  writeFileSync(join(home2, 'credentials.json'), JSON.stringify({ souls: { [OTHER]: { local: { token: `soul-${OTHER.slice(2)}.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  spawnSync(process.execPath, [CLI, 'status'], { cwd: dir, env: { ...env, SOULS_HOME: home2 }, encoding: 'utf8' });
  const other = () => request(runtimeOf(home2, OTHER).socket, { op: 'stats' }, 3000).then(() => readFileSync(runtimeOf(home2, OTHER).lock, 'utf8')).catch(() => null);
  const was = await waitFor(other, 20_000, 'the other home\'s program');
  const l = listener('stream', '--next', '--kinds', 'mail');
  await sleep(3000);
  assert.equal(souls('quit').answer.ok, true);
  await within(l.ended, 5000, 'the listener to end');
  assert.equal(await other(), was, 'the same program, still running');
  await startAgain();
});

test('a program that starts the Soul again after the quit is said: not ok, in plain words, with the command', { timeout: 120_000 }, async () => {
  const l = listener('stream', '--next', '--kinds', 'mail');
  await sleep(3000);
  // As a listener of an older client does: once its program has ended it asks again, and an ask starts the Soul's program.
  const rt = runtimeOf(home, soul), { pid } = JSON.parse(readFileSync(rt.lock, 'utf8'));
  const runs = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  let on = true;
  const older = (async () => { while (on && runs()) await sleep(20); while (on) { await new Promise((ok) => { const p = spawn(process.execPath, [CLI, 'status'], { cwd: dir, env, stdio: 'ignore' }); p.on('exit', ok); }); await sleep(100); } })();
  const quit = await new Promise((ok) => { let out = ''; const p = spawn(process.execPath, [CLI, 'quit'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] }); p.stdout.on('data', (d) => { out += d; }); p.on('exit', () => ok(lines(out).at(-1))); });
  on = false; await older; await within(l.ended, 5000, 'the listener to end');
  assert.deepEqual([quit.ok, quit.code], [false, 'still-running'], JSON.stringify(quit));
  assert.match(quit.detail, /Wren/); assert.match(quit.next, /Wren quit` again/);
  assert.equal(souls('quit').answer.ok, true);
  await staysDown(3000);
});

test('a `next` for all that is run again after the quit leaves the Soul quit, and a plain start brings it back', { timeout: 180_000 }, async () => {
  const file = (n) => join(home, `${n}.json`), was = ['config', 'credentials'].map((n) => [n, readFileSync(file(n), 'utf8')]), [config, credentials] = was.map(([, t]) => JSON.parse(t));
  // a second Soul of the home, so that there is somebody else to listen for; its world never answers
  writeFileSync(file('config'), JSON.stringify({ ...config, worlds: { ...config.worlds, none: { url: 'http://127.0.0.1:1/', gateway: 'ws://127.0.0.1:1/v2/ws' } }, souls: { ...config.souls, [OTHER]: { name: 'Ada', world: 'none' } } }));
  writeFileSync(file('credentials'), JSON.stringify({ ...credentials, souls: { ...credentials.souls, [OTHER]: { none: { token: `soul-${OTHER.slice(2)}.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  try {
    await startAgain();
    assert.equal(souls('--soul', 'Wren', 'quit').answer.ok, true);
    const l = listener('next', '--within', '10m');
    await staysDown();
    assert.equal(l.p.exitCode, null, `it listens for the other: ${JSON.stringify(l.lines())}`);
    await startAgain();
    l.p.kill('SIGKILL');
  } finally {
    await request(runtimeOf(home, OTHER).socket, { op: 'stop' }, 2000).catch(() => {});
    for (const [n, t] of was) writeFileSync(file(n), t, { mode: 0o600 });
  }
});
