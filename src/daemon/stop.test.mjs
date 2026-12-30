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
import { clientHolds } from '../home/holder.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_stoptest';
const ROUNDS = Number(process.env.STOP_ROUNDS ?? 12);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-stop-'));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const pids = []; // those not yet seen to end: Windows soon gives a freed number to another process, which the clean-up would stop
const over = (pid) => { const at = pids.indexOf(pid); if (at >= 0) pids.splice(at, 1); };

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
    over(pid);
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
  over(pid);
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

test('#11901: a lock from before a restart, whose number the client of another Soul has now, is taken over; that client\'s own lock holds', async () => {
  const other = makeHome('other-soul'), home = makeHome('after-restart'), rt = runtimeOf(home, SOUL), theirs = await started(other), lock = JSON.parse(readFileSync(runtimeOf(other, SOUL).lock, 'utf8'));
  assert.equal(lock.pid, theirs);
  assert.equal(clientHolds(runtimeOf(other, SOUL).lock, lock), 'held');
  mkdirSync(rt.dir, { recursive: true });
  writeFileSync(rt.lock, JSON.stringify({ pid: theirs, soul: SOUL, born: 't1000' }) + '\n');
  const pid = await started(home);
  assert.notEqual(pid, theirs);
  assert.equal(JSON.parse(readFileSync(rt.lock, 'utf8')).pid, pid);
  assert.match(readFileSync(rt.log, 'utf8'), new RegExp(`took over the lock left by process ${theirs}, `));
  for (const h of [home, other]) assert.equal((await request(runtimeOf(h, SOUL).socket, { op: 'stop' })).ok, true);
  await ended(pid); await ended(theirs);
});

test('a lock left by a process that ended is taken over and the log says whose; one that is another\'s at the end stays, and the log says so', async () => {
  const home = makeHome('left'), rt = runtimeOf(home, SOUL), gone = 2 ** 30, said = () => readFileSync(rt.log, 'utf8');
  mkdirSync(rt.dir, { recursive: true });
  writeFileSync(rt.lock, JSON.stringify({ pid: gone, soul: SOUL }) + '\n');
  let pid = await started(home);
  assert.equal(JSON.parse(readFileSync(rt.lock, 'utf8')).pid, pid);
  writeFileSync(rt.lock, JSON.stringify({ pid: gone, soul: SOUL }) + '\n');
  assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
  await ended(pid);
  assert.match(said(), new RegExp(`took over the lock left by process ${gone}, which has ended`));
  assert.match(said(), new RegExp(`the lock is process ${gone}'s, not this one's \\(${pid}\\): left as it is`));
  assert.equal(JSON.parse(readFileSync(rt.lock, 'utf8')).pid, gone, 'not its own: it stays');
  rmSync(rt.lock);
  pid = await started(home);
  rmSync(rt.lock);
  assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
  await ended(pid);
  assert.match(said(), /the lock was gone before this process ended/);
});

test('`stop` of an act from before the client started: sent, only held, or not known, the same after every restart', async () => {
  const says = async (rt, sequence) => { const r = await request(rt.socket, { op: 'halt', sequence }); assert.deepEqual([r.ok, r.code, r.sent], [false, 'nothing-to-stop', false], JSON.stringify(r)); return r.detail; };
  // 9 acts numbered and 7 of them sent, by a client that keeps what it never sent, and by one from before that
  for (const [name, unsent, seven] of [['kept', { unknown: 0, spans: [] }, /^7 was sent before this client started/], ['older', undefined, /^7 is from before this client started .* not known whether/]]) {
    const home = makeHome(name), rt = runtimeOf(home, SOUL);
    mkdirSync(rt.dir, { recursive: true });
    writeFileSync(rt.state, JSON.stringify({ cursor: null, sequence: 9, sent: 7, unanswered: [], foreign: [], alias: {}, ...(unsent ? { unsent } : {}) }));
    for (let n = 1; n <= 3; n++) {
      const pid = await started(home);
      assert.match(await says(rt, 7), seven, `${name}, start ${n}`);
      assert.match(await says(rt, 8), /^no act of yours is going as 8: it never reached the world\. Seated or lying: act rise\./, `${name}, start ${n}`);
      assert.match(await says(rt, 12), /^no act of yours is going as 12\. /);
      assert.equal((await request(rt.socket, { op: 'stop' })).ok, true);
      await ended(pid);
      assert.equal(JSON.parse(readFileSync(rt.state, 'utf8')).sent, 9, 'the number alone no longer tells');
    }
  }
});

test('the client\'s stop returns once the Soul\'s folder is free, and the home is removed at once (souls#7567)', async () => {
  const home = makeHome('client-stop');
  const pid = await started(home);
  assert.equal((await stopSoul(home, SOUL)).ok, true);
  assert.equal(alive(pid), false, 'the process has ended when stop returns');
  over(pid);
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
  over(pid);
  assert.equal(await released(folder), null, 'free once nothing holds it');
});

test('soulsimulation/soulsimulation#10009: asking whether a Soul\'s folder is free leaves its files where every reader looks, wherever the computer stops', () => {
  const souls = join(dir, 'free', 'souls'), folder = join(souls, 's_freetest'), file = join(folder, 'MEMORY.md');
  mkdirSync(folder, { recursive: true }); writeFileSync(file, 'what I know');
  let asked = 0;
  // what is on the disk after each rename is what a computer that stops there leaves
  assert.equal(movable(folder, { rename: (from, to) => {
    renameSync(from, to); asked++;
    assert.deepEqual(readdirSync(souls), ['s_freetest'], `after rename ${asked}`);
    assert.equal(readFileSync(file, 'utf8'), 'what I know');
  } }), true);
  assert.ok(asked > 0, 'it was asked');
  assert.equal(movable(join(souls, 's_gone')), true, 'no folder, nothing held');
  const deeper = join(folder, 'runtime', 'log'); mkdirSync(join(folder, 'runtime')); writeFileSync(deeper, 'a line');
  for (const open of [file, deeper]) {
    const held = openSync(open, 'r');
    try { assert.equal(movable(folder), process.platform !== 'win32', 'only Windows holds a folder for a file open in it'); } finally { closeSync(held); }
  }
  assert.equal(movable(folder), true, 'free again');
  assert.deepEqual(readdirSync(souls), ['s_freetest']);
});
