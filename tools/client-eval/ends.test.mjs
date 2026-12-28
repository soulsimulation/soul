// A runner stops its world on handled signals and JS exits (`ends.mjs`), and waits on a creator's copy's own ready
// signal (`search/run.mjs` `creatorCopyReady`), failing by name when the world kit is missing (`kitMissing`).
import '../../test/guard.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { creatorCopyReady, kitMissing } from './search/run.mjs';

const RUNNER = pathToFileURL(join(import.meta.dirname, 'search/run.mjs')).href;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end;) { if (f()) return true; await new Promise((r) => setTimeout(r, 50)); } return f(); };

/** A native Node child reports its native PID. A shell's $$ can be an MSYS PID on Windows. */
function runner(t, then, start = null) {
  const program = 'console.log(process.pid); setInterval(() => {}, 1000);';
  const code = start ?? `import { run } from ${JSON.stringify(RUNNER)};
const { m } = await run(process.execPath, ['-e', ${JSON.stringify(program)}], /^(\\d+)\\r?\\n/);
console.log('kid', m[1]);
${then}`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  const ended = new Promise((ok) => p.on('exit', (c, s) => ok({ code: c, signal: s })));
  t.after(() => { const k = Number(/kid (\d+)/.exec(out)?.[1]); if (k) try { process.kill(k, 'SIGKILL'); } catch { /* gone */ } p.kill('SIGKILL'); });
  return { p, ended, out: () => out };
}

/** The pid of the program the runner started, as it printed it. */
async function childOf(r) {
  await until(() => /kid \d+/.test(r.out()), 10_000);
  return Number(/kid (\d+)/.exec(r.out())?.[1]);
}

// Node on Windows force-terminates a target of subprocess.kill(SIGTERM/SIGINT), without JS handlers.
// IPC here tests only the registered handler there; POSIX exercises the actual external signal as before.
// A forcible Windows kill (or POSIX SIGKILL) is outside this helper's in-process cleanup guarantee.
for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) {
  test(`${signal} ${process.platform === 'win32' ? 'handler (IPC delivery only)' : 'from outside the runner'} stops its program, then exits ${code}`, async (t) => {
    const r = runner(t, `process.on('message', (signal) => process.emit(signal, signal));`);
    const kid = await childOf(r);
    assert.ok(kid && alive(kid), `the runner's native program runs: ${r.out()}`);
    if (process.platform === 'win32') r.p.send(signal);
    else r.p.kill(signal);
    const end = await r.ended;
    assert.equal(end.code, code, `handler's exit: ${JSON.stringify(end)} ${r.out()}`);
    assert.ok(await until(() => !alive(kid), 5_000), 'the program it started is stopped');
  });
}

for (const [name, command, code] of [
  ['an uncaught error', "throw new Error('half way')", 1],
  ['process.exit', 'process.exit(23)', 23],
]) {
  test(`a runner ending through ${name} stops its native program`, async (t) => {
    const r = runner(t, `process.on('message', () => { ${command}; });`);
    const kid = await childOf(r);
    assert.ok(kid && alive(kid), r.out());
    r.p.send('end'); // only after the parent has observed the live program; no timing race
    const end = await r.ended;
    assert.equal(end.code, code, r.out());
    assert.ok(await until(() => !alive(kid), 5_000), 'the program it started is stopped');
  });
}

test('world startup cleanup follows the original child lifetime, including transient startup children', () => {
  const ENDS = new URL('./ends.mjs', import.meta.url).href;
  for (const phase of ['live', 'exited', 'already-exited']) for (const mode of ['exit', 'signal', 'normal']) {
    const code = `import { EventEmitter } from 'node:events'; import { startOwnedWorld } from ${JSON.stringify(ENDS)};
const calls = [], child = Object.assign(new EventEmitter(), { pid: 4242, exitCode: null, signalCode: null });
const leave = c => { c.exitCode = 0; c.emit('exit', 0, null); };
process.kill = (pid, sig) => { calls.push([pid, sig]); leave(child); return true; };
child.kill = sig => { calls.push([child.pid, sig]); leave(child); return true; };
process.on('exit', () => { console.log(JSON.stringify(calls)); });
const owned = await startOwnedWorld(async ({ onSpawn }) => {
  const transient = Object.assign(new EventEmitter(), { pid: 4343, exitCode: null, signalCode: null });
  onSpawn(transient, { transient: true, processGroup: true }); leave(transient);
  if (${JSON.stringify(phase)} === 'already-exited') child.exitCode = 0;
  onSpawn(child, { processGroup: true });
  if (${JSON.stringify(phase)} === 'exited') leave(child);
  // Exit before readiness resolves: registration must already exist here.
  if (${JSON.stringify(mode)} === 'exit') process.exit(23);
  if (${JSON.stringify(mode)} === 'signal') { process.emit('SIGTERM', 'SIGTERM'); await new Promise(() => {}); }
  return { child, pid: child.pid };
}, {});
await owned.stop();`;
    const program = code.replace("process.on('exit', () => { console.log(JSON.stringify(calls)); });", '')
      .replace("  onSpawn(child, { processGroup: true });", "  onSpawn(child, { processGroup: true }); process.on('exit', () => console.log(JSON.stringify(calls)));");
    const got = spawnSync(process.execPath, ['--input-type=module', '-e', program], { encoding: 'utf8', timeout: 5000 });
    assert.equal(got.status, { exit: 23, signal: 143, normal: 0 }[mode], `${phase}/${mode}: ${got.stderr}`);
    assert.deepEqual(JSON.parse(got.stdout.trim()), phase === 'live' ? [[-4242, 'SIGTERM']] : [], `${phase}/${mode}`);
  }
});

// A detached, independently listening fake daemon; no world, credentials or models. A one-shot launcher is gone
// before cleanup is asked, matching the creator CLI lifecycle rather than the directly owned `run()` child.
for (const mode of ['return', 'readiness-failed', 'exit', 'uncaught', 'SIGTERM', 'SIGINT']) {
  test(`the detached creator stops on ${mode}${process.platform === 'win32' && mode.startsWith('SIG') ? ' (IPC handler only)' : ''}`, async (t) => {
    const home = mkdtempSync(join(tmpdir(), 'souls-creator-end-'));
    t.after(() => rmSync(home, { recursive: true, force: true }));
    const socket = join(home, 'souls', 'c_fixture', 'runtime', 'daemon.sock');
    mkdirSync(join(home, 'souls', 'c_fixture', 'runtime'), { recursive: true });
    const HOME = new URL('../../src/home/home.mjs', import.meta.url).href;
    const daemon = `import { createServer } from 'node:net'; import { atSocket } from ${JSON.stringify(HOME)};
const server = createServer(c => { let text = ''; c.on('data', d => { text += d; if (!text.includes('\\n')) return;
  if (JSON.parse(text).op === 'stop') { c.end('{"ok":true}\\n', () => server.close()); } }); });
atSocket(${JSON.stringify(socket)}, p => server.listen(p, () => console.log(process.pid)));`;
    const code = `import { spawn, spawnSync } from 'node:child_process';
import { withCreatorCleanup, creatorCopyReady } from ${JSON.stringify(RUNNER)};
await withCreatorCleanup(${JSON.stringify(home)}, 'fixture', async () => {
  const d = spawn(process.execPath, ['--input-type=module', '-e', ${JSON.stringify(daemon)}], { detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const pid = await new Promise(ok => d.stdout.once('data', b => ok(String(b).trim())));
  d.stdout.destroy(); d.unref(); console.log('kid', pid);
  const mode = await new Promise(ok => process.once('message', ok));
  if (mode === 'readiness-failed') await creatorCopyReady('fixture', async () => ({ ok: false, code: 'daemon-not-started' }));
  if (mode === 'exit') process.exit(23);
  if (mode === 'uncaught') { queueMicrotask(() => { throw new Error('fixture'); }); await new Promise(() => {}); }
  if (mode.startsWith('SIG')) { process.emit(mode, mode); await new Promise(() => {}); }
});
process.disconnect();`;
    const r = runner(t, null, code);
    const kid = await childOf(r);
    assert.ok(kid && alive(kid), `detached daemon is running: ${r.out()}`);
    if (mode.startsWith('SIG') && process.platform !== 'win32') r.p.kill(mode);
    else r.p.send(mode);
    const end = await r.ended;
    assert.equal(end.code, { return: 0, 'readiness-failed': 1, exit: 23, uncaught: 1, SIGTERM: 143, SIGINT: 130 }[mode], r.out());
    assert.ok(await until(() => !alive(kid), 5000), 'the detached creator stopped');
  });
}

test("a creator's copy is waited for by its ready signal, however long its sync, and a daemon that cannot start fails by name", async () => {
  const answers = (list) => { let k = 0; return async () => list[Math.min(k++, list.length - 1)]; };
  // Still syncing over many answers (a big world): waited for, not timed out.
  const syncing = { ok: true, connected: true, syncing: true, syncs: [] };
  const ready = { ok: true, connected: true, syncing: false, syncs: [{ kind: 'scope' }], age: 0 };
  const got = await creatorCopyReady('eden', answers([{ ok: true, connected: false }, ...Array(20).fill(syncing), ready]), { every: 1 });
  assert.deepEqual(got, ready);
  const resumed = { ...ready, syncs: [], resumed: 1 };
  assert.deepEqual(await creatorCopyReady('saved', answers([
    { ...resumed, stale: true, gap: { ms: 1, why: 'loaded' } },
    { ...resumed, syncing: true, stale: true, gap: { ms: 1, why: 'syncing' } },
    resumed,
  ]), { every: 1 }), resumed, 'a loaded copy waits for confirmation; a confirmed resume needs no snapshot');
  await assert.rejects(creatorCopyReady('stale', answers([{ ...ready, stale: true, gap: { why: 'unconfirmed' } }]), { every: 1, backstopMs: 30 }), /not ready after/);

  // A copy connected but not yet synced once is not ready.
  await assert.rejects(creatorCopyReady('eden', answers([{ ok: true, connected: true, syncing: false, syncs: [] }]), { every: 1, backstopMs: 30 }), /eden: not ready after/);
  // A daemon that ends as it starts: at once, with its reason.
  const t0 = Date.now();
  await assert.rejects(creatorCopyReady("eden's creator's copy", answers([{ ok: false, code: 'daemon-not-started', detail: 'c_1 is down after 3 starts' }]), { every: 1 }),
    /eden's creator's copy: the creator's daemon did not start: c_1 is down after 3 starts/);
  assert.ok(Date.now() - t0 < 1000, 'not after a timeout');
});

test('a checkout with no world kit is named before a world is built', () => {
  const dir = mkdtempSync(join(tmpdir(), 'souls-kit-'));
  try {
    assert.match(kitMissing(dir), /no world kit in .*node tools\/kit\.mjs fetch/);
    mkdirSync(join(dir, 'kit', 'share'), { recursive: true });
    writeFileSync(join(dir, 'kit', 'kit.json'), '{}');
    assert.equal(kitMissing(dir), null);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
