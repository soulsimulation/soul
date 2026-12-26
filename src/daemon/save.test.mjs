// soul#328: a save never ends a Soul's daemon. On Windows the rename that replaces `runtime/daemon.json` can fail with
// EPERM while another program (a virus scanner, an indexer) holds the file open for a moment. Here the daemon runs
// with its file system's renameSync stubbed to fail like that, for daemon.json only: a few times, then every time.
// No gateway is needed: the daemon's gateway refuses, and its commands still answer.
// soulsimulation/soulsimulation#8597: a write that takes SLOW_WRITE_MS or more is also logged as a timing notice ("took
// N ms"), as one did on a busy CI runner beside the failure here. A notice says how long a write took, not how it
// ended: outcomes are counted apart from notices, and with the fsync of daemon.json's new copy made slow
// (SLOW_FSYNC_MS) each case is run again, its writes noticed beside its one outcome.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_savetest';
const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-save-'));
const running = [];

// Loaded before the daemon (and the saver's thread): a rename onto daemon.json fails with EPERM, as Windows says it,
// RENAME_FAILS times; an fsync of daemon.json's new copy takes SLOW_FSYNC_MS (0: as the disk takes it).
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const most = process.env.RENAME_FAILS === 'all' ? Infinity : Number(process.env.RENAME_FAILS);
const real = fs.renameSync;
let failed = 0;
const slow = Number(process.env.SLOW_FSYNC_MS), open = fs.openSync, fsync = fs.fsyncSync, held = new Set();
fs.openSync = (path, ...rest) => { const fd = open(path, ...rest); if (String(path).endsWith('daemon.json.tmp')) held.add(fd); else held.delete(fd); return fd; };
fs.fsyncSync = (fd) => { if (slow > 0 && held.has(fd)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, slow); return fsync(fd); };
const refuse = (from, to) => {
  if (String(to).endsWith('daemon.json') && String(from).endsWith('.tmp') && failed < most) {
    failed++;
    throw Object.assign(new Error(\`EPERM: operation not permitted, rename '\${from}' -> '\${to}'\`), { code: 'EPERM', syscall: 'rename' });
  }
};
fs.renameSync = (from, to) => { refuse(from, to); return real(from, to); };
// The thread beside the loop asks for the same flush by promise: held as long, its thread left free.
const openAside = fs.promises.open, later = (ms) => new Promise((ok) => setTimeout(ok, ms));
fs.promises.open = async (path, ...rest) => {
  const f = await openAside(path, ...rest);
  if (slow > 0 && String(path).endsWith('daemon.json.tmp')) { const sync = f.sync.bind(f); f.sync = async () => { await later(slow); return sync(); }; }
  return f;
};
const renameAside = fs.promises.rename;
fs.promises.rename = async (from, to) => { refuse(from, to); return renameAside(from, to); };
syncBuiltinESMExports();
`)}`;

after(async () => {
  for (const rt of running) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await removeDir(dir);
});

async function start(name, fails, slowFsyncMs = 0) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  // A gateway on a port nothing listens on: the daemon runs, reconnecting, and answers its socket.
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', RENAME_FAILS: String(fails), SLOW_FSYNC_MS: String(slowFsyncMs) } });
  closeSync(out);
  running.push(rt);
  let ended = null;
  child.on('exit', (code) => { ended = code; });
  for (const until = Date.now() + 30_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 3000).catch(() => null);
    if (s?.ok) return { rt, ended: () => ended };
    assert.equal(ended, null, `the daemon ended (${ended}): ${existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : ''}`);
    assert.ok(Date.now() < until, 'the daemon answers its status within 30 s');
    await new Promise((ok) => setTimeout(ok, 100));
  }
}

const rule = (n) => ({ when: { event: `test:save-${n}` }, why: `Saved ${n}` });
// A save's log lines, split: `outcomes`, each held, failed or otherwise said save line (the exact count asserted, so a
// duplicate, a missing or an unexpected one fails), and `notices`, the saver's timing lines alone, matched whole. The
// log writes a line repeated bar its milliseconds once (log.mjs), so notices are at least one, not one per write.
const NOTICE = / save: daemon\.json (took \d+ ms to write|still being written after \d+ s), off the command path$/;
const saveLog = (rt) => {
  const lines = readFileSync(rt.log, 'utf8').split('\n').filter((l) => / save(-failed)?: /.test(l));
  return { outcomes: lines.filter((l) => !NOTICE.test(l)), notices: lines.filter((l) => NOTICE.test(l)) };
};
const tookMs = (notice) => Number(/took (\d+) ms/.exec(notice)?.[1] ?? NaN);
const saved = (rt) => (existsSync(rt.state) ? readFileSync(rt.state, 'utf8') : '');
// soulsimulation/soulsimulation#8391: a save is written by the saver's thread, after the answer: waited for here.
async function until(f, ms = 10_000) {
  for (const end = Date.now() + ms; !f();) { assert.ok(Date.now() < end, 'in time'); await new Promise((ok) => setTimeout(ok, 50)); }
}

// Each case on the disk as it is (a notice only if the machine is slow), and with every write made slow (noticed).
for (const slowMs of [0, 1200]) {
  const disk = slowMs ? `, each write slowed ${slowMs} ms by its fsync` : '';

  test(`a rename held twice (EPERM): the daemon answers, the save is made on a later try, one outcome logged${disk}`, async () => {
    const { rt, ended } = await start(`held-${slowMs}`, 2, slowMs);
    for (const n of [1, 2]) assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule: rule(n) }, 5000 + 2 * slowMs)).ok, true);
    assert.equal((await request(rt.socket, { op: 'status' }, 5000)).ok, true, 'still answering');
    await until(() => /test:save-2/.test(saved(rt)) && saveLog(rt).outcomes.length > 0);
    assert.match(saved(rt), /test:save-2/, 'daemon.json holds the last rule');
    const { outcomes, notices } = saveLog(rt);
    assert.equal(outcomes.length, 1, outcomes.join('\n'));
    assert.match(outcomes[0], /save: daemon\.json made after 2 held tries$/);
    if (slowMs) {
      assert.ok(notices.length >= 1, 'the slowed writes are noticed');
      for (const n of notices) assert.ok(tookMs(n) >= slowMs, n);
    }
    assert.equal(ended(), null, `the daemon ended (${ended()}): ${readFileSync(rt.log, 'utf8').slice(-1500)}`);
  });

  test(`every rename fails (EPERM): the daemon answers, and the failure is logged once${disk}`, async () => {
    const { rt, ended } = await start(`failing-${slowMs}`, 'all', slowMs);
    for (const n of [1, 2, 3]) assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule: rule(n) }, 5000 + 2 * slowMs)).ok, true);
    const status = await request(rt.socket, { op: 'status' }, 5000);
    assert.equal(status.ok, true, 'still answering');
    await until(() => saveLog(rt).outcomes.length > 0);
    await new Promise((ok) => setTimeout(ok, 1000 + slowMs)); // the saves after the first, each failing, logged no more
    assert.doesNotMatch(saved(rt), /test:save-/, 'nothing replaced daemon.json');
    const { outcomes, notices } = saveLog(rt);
    assert.equal(outcomes.length, 1, outcomes.join('\n'));
    assert.match(outcomes[0], /save-failed: daemon\.json not replaced \(EPERM, 6 tries\); the daemon runs on and the next save tries again$/);
    if (slowMs) {
      assert.ok(notices.length >= 1, 'the slowed writes, failed too, are noticed');
      for (const n of notices) assert.ok(tookMs(n) >= slowMs, n);
    }
    assert.equal(ended(), null, `the daemon ended (${ended()}): ${readFileSync(rt.log, 'utf8').slice(-1500)}`);
  });
}
