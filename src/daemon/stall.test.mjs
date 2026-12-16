// soulsimulation/soulsimulation#8391: on a busy machine a Soul's daemon held its loop past the command's 30 s wait, and
// every command came back `daemon-not-answering` while the world carried them out. Measured (load average 50 to 72):
// the longest hold was a save of daemon.json, its fsync 2 s behind other writes, inside the command that made it.
// Here the daemon runs with that fsync made slow (SLOW_FSYNC_MS) for daemon.json alone: its commands still answer at
// once, the save is still made, and a command it cannot answer in time names the way to read what became of it.
// No gateway is needed: the daemon's gateway refuses, and its commands still answer.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_stalltest';
const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-stall-'));
const running = [];
const SLOW_MS = 3000;

// Loaded before the daemon (and any thread it starts): an fsync of daemon.json's new copy takes SLOW_FSYNC_MS, as
// one behind a load test's writes did.
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const slow = Number(process.env.SLOW_FSYNC_MS), open = fs.openSync, fsync = fs.fsyncSync, held = new Set();
fs.openSync = (path, ...rest) => { const fd = open(path, ...rest); if (String(path).endsWith('daemon.json.tmp')) held.add(fd); else held.delete(fd); return fd; };
fs.fsyncSync = (fd) => { if (held.has(fd)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, slow); return fsync(fd); };
syncBuiltinESMExports();
`)}`;

after(async () => {
  for (const rt of running) await request(rt.socket, { op: 'stop' }, 15_000).catch(() => {});
  await removeDir(dir);
});

async function start(name) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5f'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', SLOW_FSYNC_MS: String(SLOW_MS) } });
  closeSync(out);
  running.push(rt);
  for (const until = Date.now() + 60_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 10_000).catch(() => null);
    if (s?.ok) return rt;
    assert.ok(Date.now() < until, `the daemon answers its status within 60 s: ${existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : ''}`);
    await new Promise((ok) => setTimeout(ok, 100));
  }
}
const timed = async (f) => { const t0 = performance.now(), v = await f(); return { v, ms: performance.now() - t0 }; };
const saved = (rt) => (existsSync(rt.state) ? readFileSync(rt.state, 'utf8') : '');

test('#8391: a save held 3 s by the disk holds no other command; a rule change answers once it is on disk', async () => {
  const rt = await start('slow');
  const rule = { when: { event: 'test:stall-1' }, why: 'Saved under a slow disk' };
  // A rule added (which `rule` lists from daemon.json), and a command asked while its save is made.
  const [added, status] = await Promise.all([
    timed(async () => { const v = await request(rt.socket, { op: 'wake', do: 'add', rule }, 15_000); return { v, file: saved(rt) }; }),
    timed(async () => { await new Promise((ok) => setTimeout(ok, 200)); return request(rt.socket, { op: 'status' }, 15_000); })]);
  assert.equal(added.v.v.ok, true, JSON.stringify(added.v.v));
  assert.equal(status.v.ok, true);
  assert.match(added.v.file, /test:stall-1/, 'the rule is in daemon.json when its add answers');
  assert.ok(added.ms >= SLOW_MS - 100, `the add waited for its write: ${Math.round(added.ms)} ms`);
  assert.ok(status.ms < 1000, `a command asked during the save answered in ${Math.round(status.ms)} ms`);
  const s = await request(rt.socket, { op: 'status' }, 15_000);
  assert.ok(s.busy?.saver?.worstMs >= SLOW_MS - 100, `status gives the saver's longest write: ${JSON.stringify(s.busy)}`);
  assert.ok((s.busy?.sections?.save?.worstMs ?? 0) < 1000, `the loop's share of a save is the JSON alone: ${JSON.stringify(s.busy)}`);
  assert.match(readFileSync(rt.log, 'utf8'), /save: daemon\.json took \d+ ms to write, off the command path/);
  // A stop writes the newest state, after any write under way, and leaves nothing beside.
  const rule2 = { when: { event: 'test:stall-2' }, why: 'Saved at the stop' };
  assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule: rule2 }, 15_000)).ok, true);
  await request(rt.socket, { op: 'stop' }, 15_000).catch(() => {});
  running.splice(running.indexOf(rt), 1);
  for (const until = Date.now() + 4 * SLOW_MS; existsSync(rt.socket) && Date.now() < until;) await new Promise((ok) => setTimeout(ok, 100));
  assert.match(saved(rt), /test:stall-2/, 'the stop saved the newest state');
  assert.ok(!existsSync(`${rt.state}.tmp`) && !existsSync(`${rt.state}.stop.tmp`), 'no file left beside daemon.json');
});

test('#8391: a command the daemon does not answer in time names how to read what became of it', async () => {
  // A daemon that reads its commands and answers none (its loop held).
  const path = join(dir, 'held.sock');
  const server = createServer((c) => c.on('data', () => {}));
  await new Promise((ok) => atSocket(path, (at) => server.listen(at, ok))); // a named pipe on Windows
  try {
    const e = await request(path, { op: 'act', acts: ['walk'], asked: 'a-0123abcd' }, 300).then(() => null, (x) => x);
    assert.equal(e?.code, 'daemon-not-answering');
    assert.equal(e.asked, 'a-0123abcd');
    assert.equal(e.try, 'receipt a-0123abcd');
    assert.match(e.message, /may still carry it out/);
  } finally { server.close(); }
});

test('#8391: `receipt <asked>` reads what became of a command the daemon was asked', async () => {
  const rt = await start('asked');
  const rule = { when: { event: 'test:stall-3' }, why: 'Asked by id' };
  assert.equal((await request(rt.socket, { op: 'wake', do: 'add', rule, asked: 'a-00c0ffee' }, 10_000)).ok, true);
  const r = await request(rt.socket, { op: 'receipt', asked: 'a-00c0ffee' }, 10_000);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.asked.op, 'wake');
  assert.equal(r.asked.answered, true);
  assert.equal(r.asked.ok, true);
  const none = await request(rt.socket, { op: 'receipt', asked: 'a-0000beef' }, 10_000);
  assert.equal(none.ok, false);
  assert.equal(none.code, 'receipt-not-found');
  assert.match(none.detail, /not read/);
});

// soulsimulation/soulsimulation#8523: a command answered after its caller stopped waiting kept only its code, so
// `receipt <asked>` gave a refusal with no detail and no way out (#8137: the seat guessed for 4 minutes). It keeps the
// answer's detail and `try`, as the answer had them.
test('#8523: `receipt <asked>` of a refused command answered late gives its detail and try, as its answer had them', async () => {
  const rt = await start('late');
  // The caller stops waiting once its request is written; the daemon answers after it. (A 1 ms timeout could close the
  // socket before the line was written, and then the daemon never read the command: 3 in 10 runs failed so.)
  await new Promise((ok, fail) => {
    const c = atSocket(rt.socket, (path) => createConnection(path));
    c.on('error', fail);
    c.on('connect', () => c.write(JSON.stringify({ op: 'act', acts: ['say hello there'], asked: 'a-00d00d1e' }) + '\n', () => { c.destroy(); ok(); }));
  });
  const onTime = await request(rt.socket, { op: 'act', acts: ['say hello there'] }, 10_000);
  assert.equal(onTime.ok, false, JSON.stringify(onTime));
  assert.ok(onTime.detail && onTime.try, `the refusal has a detail and a try: ${JSON.stringify(onTime)}`);
  let r;
  for (const until = Date.now() + 10_000; !(r = await request(rt.socket, { op: 'receipt', asked: 'a-00d00d1e' }, 10_000)).asked?.answered;) {
    assert.ok(Date.now() < until, JSON.stringify(r));
    await new Promise((ok) => setTimeout(ok, 50));
  }
  assert.equal(r.asked.ok, false);
  assert.equal(r.asked.code, onTime.code);
  assert.equal(r.asked.detail, onTime.detail);
  assert.deepEqual(r.asked.try, onTime.try);
});
