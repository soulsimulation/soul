// soulsimulation/soulsimulation#8391: on a busy machine a Soul's daemon held its loop past the command's 30 s wait, and
// every command came back `daemon-not-answering` while the world carried them out. Measured (load average 50 to 72):
// the longest hold was a save of daemon.json, its fsync 2 s behind other writes, inside the command that made it.
// Here the daemon runs with that fsync made slow (SLOW_FSYNC_MS) for daemon.json alone: its commands still answer at
// once, the save is still made, and a command it cannot answer in time names the way to read what became of it.
// No gateway is needed: the daemon's gateway refuses, and its commands still answer.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ruleLocal } from '../cli/rule.mjs';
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
// one behind a load test's writes did. Each such hold adds a line to SLOW_FSYNC_HOLDS as it begins. With FULL_AT_STOP
// the disk is full for the two files a stop writes: its last daemon.json and the owner's quit marker.
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const slow = Number(process.env.SLOW_FSYNC_MS), holds = process.env.SLOW_FSYNC_HOLDS, open = fs.openSync, fsync = fs.fsyncSync, held = new Set();
const full = (path) => { if (process.env.FULL_AT_STOP && /(daemon\\.json\\.stop\\.tmp|quit\\.json)$/.test(String(path))) throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); };
const writeFile = fs.writeFileSync;
fs.writeFileSync = (path, ...rest) => { full(path); return writeFile(path, ...rest); };
fs.openSync = (path, ...rest) => { full(path); const fd = open(path, ...rest); if (String(path).endsWith('daemon.json.tmp')) held.add(fd); else held.delete(fd); return fd; };
fs.fsyncSync = (fd) => {
  if (held.has(fd)) { fs.appendFileSync(holds, 'held\\n'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, slow); }
  return fsync(fd);
};
// The thread beside the loop asks for the same flush by promise: held as long, its thread left free.
const openAside = fs.promises.open, later = (ms) => new Promise((ok) => setTimeout(ok, ms));
fs.promises.open = async (path, ...rest) => {
  const f = await openAside(path, ...rest);
  if (String(path).endsWith('daemon.json.tmp')) { const sync = f.sync.bind(f); f.sync = async () => { fs.appendFileSync(holds, 'held\\n'); await later(slow); return sync(); }; }
  return f;
};
syncBuiltinESMExports();
`)}`;

after(async () => {
  for (const rt of running) await request(rt.socket, { op: 'stop' }, 15_000).catch(() => {});
  await removeDir(dir);
});

/** Starts a daemon in a home of its own; `prepare(home, rt)` writes what it finds there first. → its files, with the `first` answer. */
async function start(name, prepare = () => {}, slow = SLOW_MS, env = {}) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5f'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL);
  prepare(home, rt);
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', SLOW_FSYNC_MS: String(slow), SLOW_FSYNC_HOLDS: holdsOf(name), ...env } });
  closeSync(out);
  // soulsimulation/soulsimulation#8757: a daemon that ended before it listened was asked for 60 s, and the failure said
  // only that its log was empty. Its end fails the start at once, with its exit code; a start that runs out of time
  // says what its last request met (`ENOENT`: it never listened; `daemon-not-answering`: it did, and was held).
  let ended = null, met = null;
  child.on('exit', (code, signal) => { ended = { code, signal }; });
  child.on('error', (e) => { ended = { code: e.code }; });
  running.push(rt);
  const log = () => (existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : '');
  for (const until = Date.now() + 60_000; ;) {
    const s = await request(rt.socket, { op: 'status' }, 10_000).catch((e) => { met = e.code ?? e.message; return null; });
    if (s?.ok) return Object.assign(rt, { first: s, child });
    assert.equal(ended, null, `the daemon ended as it started, ${JSON.stringify(ended)}: ${log()}`);
    assert.ok(Date.now() < until, `the daemon answers its status within 60 s (still running; its last request met ${met}): ${log()}`);
    await new Promise((ok) => setTimeout(ok, 100));
  }
}
const holdsOf = (name) => join(dir, name, 'fsync-holds');
const holds = (name) => (existsSync(holdsOf(name)) ? readFileSync(holdsOf(name), 'utf8').split('\n').filter(Boolean).length : 0);
const timed = async (f) => { const t0 = performance.now(), v = await f(); return { v, ms: performance.now() - t0 }; };
const saved = (rt) => (existsSync(rt.state) ? readFileSync(rt.state, 'utf8') : '');

test('#8391: a save held 3 s by the disk holds no other command; a rule change answers once it is on disk', async () => {
  const rt = await start('slow'), before = holds('slow');
  const rule = { when: { event: 'test:stall-1' }, why: 'Saved under a slow disk' };
  // A rule added (which `rule` lists from daemon.json), and a command asked once the disk holds its save. The daemon
  // promises that command is not answered behind the save, not how fast a loaded machine answers it (#8624: 1771 ms on
  // a Windows runner): its answer was made while the save was still being written (the saver's `writingMs`), and
  // reached here before the add's.
  let addAnswered = false;
  const adding = timed(async () => { const v = await request(rt.socket, { op: 'wake', do: 'add', rule }, 15_000); addAnswered = true; return { v, file: saved(rt) }; });
  for (const until = Date.now() + 15_000; holds('slow') === before && !addAnswered;) {
    assert.ok(Date.now() < until, 'the add\'s save reaches the disk within 15 s');
    await new Promise((ok) => setTimeout(ok, 10));
  }
  assert.equal(addAnswered, false, 'the add answered before its save reached the disk');
  const status = await request(rt.socket, { op: 'status' }, 15_000), statusFirst = !addAnswered;
  const added = await adding;
  assert.equal(added.v.v.ok, true, JSON.stringify(added.v.v));
  assert.equal(status.ok, true);
  assert.match(added.v.file, /test:stall-1/, 'the rule is in daemon.json when its add answers');
  assert.ok(added.ms >= SLOW_MS - 100, `the add waited for its write: ${Math.round(added.ms)} ms`);
  assert.equal(typeof status.busy?.saver?.writingMs, 'number', `a command asked during the save is answered while it is written: ${JSON.stringify(status.busy)}`);
  assert.ok(statusFirst, 'a command asked during the save is answered before the save\'s own command');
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

test('soulsimulation#9975: the answer that says what was missed is given once the schedule\'s list, read from the file, says so too', async () => {
  const now = Date.now();
  const rt = await start('missed', (home, { state }) => {
    const memory = join(home, 'souls', SOUL, 'memory');
    mkdirSync(memory, { recursive: true });
    writeFileSync(join(memory, 'schedule.md'), `- s1 · ${new Date(now - 3_600_000).toISOString()} · act wave\n`);
    mkdirSync(dirname(state), { recursive: true });
    writeFileSync(state, JSON.stringify({ schedule: { beat: now - 7_200_000 } })); // off for two hours
  }, SLOW_MS / 2); // two writes one behind the other, well within the start's own wait
  const file = JSON.parse(saved(rt)).schedule.marks ?? {};
  assert.deepEqual(rt.first.missed?.entries.map((e) => e.id), ['s1'], JSON.stringify(rt.first));
  assert.deepEqual(Object.values(file).map((m) => m.missed), [true], 'the file had it when the answer came');
});

// The beat reads the schedule each time the file changed. A read refused there ended the client; caught, it must not
// count as read, or the entries stay old until the file changes once more.
const NO_MODES = (process.platform === 'win32' || process.getuid?.() === 0) && 'a file mode refuses nobody here';
/** A client with the rule s1, whose schedule was then written anew as `next` and may not be read: it has just been refused. */
async function shutOut(name, next) {
  let at, file;
  const rt = await start(name, (home) => {
    at = { home, soulDir: join(home, 'souls', SOUL), stateFile: join(home, 'none.json') };
    file = join(at.soulDir, 'memory', 'schedule.md');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, RULE('s1'));
  }, 0);
  const ids = async () => (await request(rt.socket, { op: 'away', do: 'snapshot' }, 15_000)).intentions.map((i) => i.intentionId);
  const log = () => readFileSync(rt.log, 'utf8');
  const until = async (what, ok) => { for (const end = Date.now() + 30_000; !(await ok());) { assert.equal(rt.child.exitCode, null, `the client ended: ${log().slice(-600)}`); assert.ok(Date.now() < end, `${what}: ${log().slice(-600)}`); await new Promise((go) => setTimeout(go, 100)); } };
  assert.deepEqual(await ids(), ['s1']);
  writeFileSync(`${file}.new`, next, { mode: 0o000 });
  renameSync(`${file}.new`, file);
  await until('it says that it could not read', () => /schedule: not read \(schedule-in-use/.test(log()));
  assert.deepEqual(await ids(), ['s1'], 'what it read before stays');
  chmodSync(file, 0o600); // its time and size are the same: only the permission to read came back
  return { at, ids, log, until };
}
const RULE = (id) => `- ${id} · every day 09:00 · act wave\n`;

test('soulsimulation#9707: a schedule that cannot be read for a while ends nothing: the entries stay, and the new ones come by themselves', { skip: NO_MODES }, async () => {
  const { ids, log, until } = await shutOut('unread', RULE('s1') + RULE('s2'));
  await until('the new entry is there', async () => (await ids()).length === 2);
  assert.equal(log().match(/schedule: not read/g).length, 1, 'said once');
});

// The client waits before it asks for a refused file again. A file changed since is read at its next look, not after that wait.
test('soulsimulation#9707: a rule removed once the schedule can be read again is gone at the next look', { skip: NO_MODES }, async () => {
  const { at, ids } = await shutOut('unread-removed', `${RULE('s1')}\n`);
  ruleLocal({ do: 'remove', id: 's1' }, at);
  assert.deepEqual(await ids(), []);
});

test('soulsimulation#9707: a rule added once the schedule can be read again is there at the next look', { skip: NO_MODES }, async () => {
  const { at, ids } = await shutOut('unread-added', `${RULE('s1')}\n`);
  const { added } = ruleLocal({ do: 'add', when: 'every day 10:00', does: 'act wave' }, at);
  assert.deepEqual(await ids(), ['s1', added.id]);
});

test('soulsimulation#10027: a stop whose last writes fail answers all who wait, says what it could not save, and ends', async () => {
  const rt = await start('full', () => {}, SLOW_MS / 2, { FULL_AT_STOP: '1' });
  const add = (n) => request(rt.socket, { op: 'wake', do: 'add', rule: { when: { event: `test:full-${n}` }, why: 'Added as it stops' } }, 15_000).catch((e) => e);
  const before = holds('full'), adding = [add(1)];
  for (const until = Date.now() + 15_000; holds('full') === before;) { assert.ok(Date.now() < until, 'the first add is being written'); await new Promise((ok) => setTimeout(ok, 10)); }
  adding.push(add(2)); // waits behind the first
  await request(rt.socket, { op: 'status' }, 15_000);
  const ended = new Promise((ok) => (rt.child.exitCode === null ? rt.child.once('exit', ok) : ok(rt.child.exitCode)));
  const said = await request(rt.socket, { op: 'stop', quit: true }, 15_000).catch((e) => e);
  assert.equal(said.ok, true, `the stop answers: ${said.code} ${said.message}`);
  assert.deepEqual(said.unsaved?.map((u) => [u.file, u.code]), [['quit.json', 'ENOSPC'], ['daemon.json', 'ENOSPC']]);
  for (const a of await Promise.all(adding)) { assert.equal(a.code, 'not-saved', `never answered as saved: ${JSON.stringify(a)} ${a.message}`); assert.match(a.detail, /Make room on the disk, then give the same command again$/); }
  assert.equal(await ended, 0);
  running.splice(running.indexOf(rt), 1);
  assert.ok(!existsSync(`${rt.state}.stop.tmp`), 'no file left beside daemon.json');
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
