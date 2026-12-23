// A stopped daemon leaves its Soul's home removable (#3960, #3929 flakes): `{"op":"stop"}` answers only once nothing
// more is written into the home, so `souls retire` or a test can remove it the moment the answer arrives. No gateway
// is needed: the daemon's gateway refuses, so it keeps logging its reconnects, a writer that runs until it stops.
// Run from v2/ with replica's wasm-bindgen package in target/wasm-load/pkg.

import { strict as assert } from 'node:assert';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { DEFAULT_PKG, movable, released, request, start, stopSoul } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_stoptest';
const ROUNDS = Number(process.env.STOP_ROUNDS ?? 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-stop-'));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pids = [];

after(() => {
  for (const pid of pids) if (alive(pid)) process.kill(pid, 'SIGKILL');
  rmSync(dir, { recursive: true, force: true });
});

/** Every file under `root` with its size and change time: what a writer would change. */
function snapshot(root) {
  const out = {};
  for (const name of readdirSync(root, { recursive: true }).sort()) {
    const s = statSync(join(root, name), { throwIfNoEntry: false });
    if (s) out[name] = `${s.size} ${s.mtimeMs}`;
  }
  return out;
}

function makeHome(n) {
  const home = join(dir, `h${n}`, '.souls');
  mkdirSync(home, { recursive: true });
  // A gateway on a port nothing listens on: the daemon reconnects and logs each attempt while it runs.
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5d'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  return home;
}

test('stop answers only after its last write: the home is removed at once, every round, and nothing changes after', async () => {
  for (let n = 0; n < ROUNDS; n++) {
    const home = makeHome(n), rt = runtimeOf(home, SOUL);
    const pid = start(home, SOUL, PKG);
    pids.push(pid);
    for (const until = Date.now() + 20_000; ;) {
      const s = await request(rt.socket, { op: 'status' }, 1000).catch(() => null);
      if (s?.pid === pid) break;
      assert.ok(Date.now() < until && alive(pid), `round ${n}: the daemon did not answer`);
      await sleep(20);
    }
    await sleep(n % 4 * 25); // stop at different points of its reconnect loop
    const said = await request(rt.socket, { op: 'stop' });
    assert.equal(said.ok, true, JSON.stringify(said));
    // The answer means done: what is in the home now is what stays, through the process's end.
    const at = snapshot(home);
    for (const until = Date.now() + 5000; alive(pid);) {
      assert.ok(Date.now() < until, `round ${n}: the daemon did not end after its stop answer`);
      await sleep(5);
    }
    assert.deepEqual(snapshot(home), at, `round ${n}: the home changed after stop answered`);
    assert.equal(at['souls/s_stoptest/runtime/daemon.lock'], undefined, 'the lock is released before the answer');
    // souls#7567: the client's stop returns once the Soul's folder is free (on Windows, its files released after the
    // process ended); then the home goes as `souls retire` or a test's teardown removes it: no force, no retry.
    assert.equal(await released(join(home, 'souls', SOUL)), null, `round ${n}: the folder is free`);
    rmSync(join(dir, `h${n}`), { recursive: true });
  }
});

/** Starts the Soul's daemon in `home` and waits until it answers; its pid. */
async function started(home) {
  const rt = runtimeOf(home, SOUL), pid = start(home, SOUL, PKG);
  pids.push(pid);
  for (const until = Date.now() + 20_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 1000).catch(() => null);
    if (s?.pid === pid) return pid;
    assert.ok(Date.now() < until && alive(pid), 'the daemon did not answer');
    await sleep(20);
  }
}
async function ended(pid) {
  for (const until = Date.now() + 5000; alive(pid);) { assert.ok(Date.now() < until, 'the daemon did not end'); await sleep(5); }
}

test('only the owner\'s quit leaves the quit marker Away reads; TERM and a plain stop do not; the next start removes it', async () => {
  const home = makeHome('quit'), rt = runtimeOf(home, SOUL);
  let pid = await started(home);
  assert.equal((await request(rt.socket, { op: 'stop', quit: true })).ok, true);
  await ended(pid);
  assert.equal(existsSync(rt.quit), true, 'quit leaves its marker');
  pid = await started(home);
  assert.equal(existsSync(rt.quit), false, 'the next start removes it');
  process.kill(pid, 'SIGTERM');
  await ended(pid);
  assert.equal(existsSync(rt.quit), false, 'TERM is not a quit');
  pid = await started(home);
  assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
  await ended(pid);
  assert.equal(existsSync(rt.quit), false, 'a stop that is not the owner\'s quit (a handover) leaves no marker');
});

test('the client\'s stop returns once the Soul\'s folder is free, and the home is removed at once (souls#7567)', async () => {
  const home = makeHome('client-stop');
  const pid = await started(home);
  assert.equal((await stopSoul(home, SOUL)).ok, true);
  assert.equal(alive(pid), false, 'the process has ended when stop returns');
  rmSync(join(dir, 'hclient-stop'), { recursive: true });
});

test('a Soul\'s folder still held after its process ended is named, refused home-held, never returned as free (souls#7567)', async () => {
  const home = makeHome('held'), folder = join(home, 'souls', SOUL);
  const pid = await started(home);
  let probes = 0;
  const t0 = Date.now();
  await assert.rejects(stopSoul(home, SOUL, { within: 300, probe: () => { probes++; return false; } }),
    (e) => e.code === 'home-held' && e.message.includes(folder));
  assert.ok(Date.now() - t0 >= 300 && probes > 1, 'it waited out its bound, asking again, before it said so');
  assert.equal(alive(pid), false, 'the process had ended');
  assert.equal(await released(folder), null, 'free once nothing holds it');
});

test('soulsimulation/soulsimulation#10009: asking whether a Soul\'s folder is free leaves its files where every reader looks, wherever the computer stops', (t) => {
  const souls = join(dir, 'free', 'souls'), folder = join(souls, 's_freetest'), file = join(folder, 'MEMORY.md'), windows = process.platform === 'win32';
  mkdirSync(folder, { recursive: true }); writeFileSync(file, 'what I know');
  // Windows' way is tried wherever a name in other case is the same folder, as on a Mac's usual disk too.
  const platform = existsSync(join(souls, 'S_FREETEST')) ? 'win32' : process.platform;
  // the computer stops before the first, the second or any later rename: what is done stays done, nothing after it is
  for (let cut = 0; cut < 3; cut++) {
    let n = 0;
    const stops = (from, to) => { if (n++ === cut) throw Object.assign(new Error('the computer stopped'), { code: 'CUT' }); renameSync(from, to); };
    try { movable(folder, { platform, rename: stops }); } catch (e) { assert.equal(e.code, 'CUT'); }
    assert.equal(n, platform === 'win32' ? Math.min(cut + 1, 2) : 0, 'nothing is renamed where a held file keeps no folder');
    assert.equal(readFileSync(file, 'utf8'), 'what I know', `stopped at rename ${cut + 1}: ${readdirSync(souls)}`);
    assert.equal(readdirSync(souls).length, 1);
    assert.equal(movable(folder, { platform }), true);
    assert.deepEqual(readdirSync(souls), ['s_freetest'], 'and the next look puts its name right');
  }
  assert.equal(movable(join(souls, 's_gone')), true, 'no folder, nothing held');
  if (!windows) return;
  const held = openSync(file, 'r');
  try {
    let same = 'let through'; try { renameSync(folder, folder); } catch (e) { same = e.code; }
    t.diagnostic(`a rename to the same name while a file in it is held: ${same}`);
    assert.equal(movable(folder), false, 'a file in it is held');
    assert.equal(readFileSync(file, 'utf8'), 'what I know');
  } finally { closeSync(held); }
  assert.equal(movable(folder), true);
  assert.deepEqual(readdirSync(souls), ['s_freetest']);
});
