// soulsimulation/soulsimulation#9267: a command that starts this Soul's process asks it again when the
// process does not answer in time. The process may have taken the first ask and still carry it out, so a repeat (the
// same `asked`) must get the first answer and never be carried out again. Here the process's save of daemon.json is held
// (as stall.test.mjs holds it) for longer than the command waits: the rule it adds is added once. No gateway is needed.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, askedId, call, request } from './client.mjs';
import { REPEAT_KEPT_MS, repeats } from './repeats.mjs';
import { runtimeOf } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOUL = 's_repeattest';
const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs'), dir = mkdtempSync(join(tmpdir(), 'souls-repeat-'));
const running = [];
// Loaded before the daemon: each fsync of daemon.json's new copy waits until the test lets it go on (the file DISK_FREE).
const STUB = `data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const open = fs.openSync, fsync = fs.fsyncSync, held = new Set();
fs.openSync = (path, ...rest) => { const fd = open(path, ...rest); if (String(path).endsWith('daemon.json.tmp')) held.add(fd); else held.delete(fd); return fd; };
fs.fsyncSync = (fd) => { if (held.has(fd)) while (!fs.existsSync(process.env.DISK_FREE)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); return fsync(fd); };
// The thread beside the loop asks for the same flush by promise: held as long, its thread left free.
const openAside = fs.promises.open, later = (ms) => new Promise((ok) => setTimeout(ok, ms));
fs.promises.open = async (path, ...rest) => {
  const f = await openAside(path, ...rest);
  if (String(path).endsWith('daemon.json.tmp')) { const sync = f.sync.bind(f); f.sync = async () => { while (!fs.existsSync(process.env.DISK_FREE)) await later(20); return sync(); }; }
  return f;
};
syncBuiltinESMExports();
`)}`;
after(async () => {
  for (const rt of running) await request(rt.socket, { op: 'stop' }, 30_000).catch(() => {});
  await removeDir(dir);
});

function makeHome(name) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5f'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  return home;
}
/** `e` with what the process said: a pipe closed with no answer, once on Windows (28 Dec 2026), left no reason. */
const ends = new Map(), withLog = (home) => async (e) => {
  await new Promise((ok) => setTimeout(ok, 500));
  throw Object.assign(new Error(`${e.message}. The process ${ends.has(home) ? `ended with ${ends.get(home)}` : 'still runs'}; its log: ${readFileSync(runtimeOf(home, SOUL).log, 'utf8').slice(-1500)}`), { code: e.code });
};
/** The real process, started as `call` starts one: ready once it listens. */
const freeOf = (home) => join(home, '..', 'disk-free'), free = (home) => writeFileSync(freeOf(home), '');
async function startReady(home) {
  const rt = runtimeOf(home, SOUL), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, ['--import', STUB, DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '', DISK_FREE: freeOf(home) } });
  closeSync(out);
  running.push(rt);
  let ended = null;
  child.on('exit', (code) => { ended = { exited: code ?? -1 }; ends.set(home, ended.exited); });
  for (;;) {
    if (ended) return ended;
    if (await request(rt.socket, { op: 'status' }, 10_000).catch(() => null)) return { ready: true };
    await new Promise((ok) => setTimeout(ok, 50));
  }
}

test('a command its process answers late is asked again and carried out once: the repeat has the first answer', async () => {
  const home = makeHome('late'), rule = { when: { event: 'test:repeat' }, why: 'Asked once' };
  // the disk takes the save a quarter of a try after the first ask's time is up: the answer comes to the second
  const ms = 4000, held = async (h) => { const ready = await startReady(h); assert.equal(existsSync(freeOf(h)), false); setTimeout(() => free(h), ms * 1.25); return ready; };
  const said = await call(home, SOUL, { op: 'wake', do: 'add', rule }, { startReady: held, within: 60_000, ms }).catch(withLog(home));
  assert.equal(said.ok, true, JSON.stringify(said));
  const list = await request(runtimeOf(home, SOUL).socket, { op: 'wake', do: 'list' }, 30_000);
  assert.equal(JSON.stringify(list).split('test:repeat').length - 1, 1, JSON.stringify(list));
});

test('a command asked twice under one name at once is carried out once, and each asker gets the same answer; a read is asked anew', async () => {
  const home = makeHome('twice');
  free(home);
  assert.equal((await startReady(home)).ready, true);
  const { socket } = runtimeOf(home, SOUL), req = { op: 'wake', do: 'add', rule: { when: { event: 'test:twice' }, why: 'Asked once' }, asked: askedId() };
  const [a, b] = await Promise.all([request(socket, req, 30_000), request(socket, req, 30_000)]);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(b, a);
  assert.deepEqual(await request(socket, req, 30_000), a, 'and once it is answered');
  const other = await request(socket, { ...req, asked: askedId() }, 30_000);
  assert.notDeepEqual(other, a, 'the same words under another name are another command');
  const list = await request(socket, { op: 'wake', do: 'list' }, 30_000);
  assert.equal(JSON.stringify(list).split('test:twice').length - 1, 2, JSON.stringify(list));
  // a listing takes what it hands: its repeat has the same, not an empty one
  const open = { op: 'pending', list: true, asked: askedId() }, listed = await request(socket, open, 30_000);
  assert.deepEqual(await request(socket, open, 30_000), listed);
  const status = { op: 'status', asked: askedId() }, one = await request(socket, status, 30_000);
  await new Promise((ok) => setTimeout(ok, 30));
  assert.notEqual((await request(socket, status, 30_000)).age, one.age, 'a read is read again');
});

test('an answer is kept for a minute once it is made, and one not made yet for as long as it takes, however many follow', async () => {
  const due = [], r = repeats({ later: (f, ms) => due.push({ f, ms }) });
  assert.equal(r.first('slow'), null);
  for (let k = 0; k < 1000; k++) { assert.equal(r.first(`a${k}`), null); r.tell(`a${k}`, `said ${k}`); }
  assert.equal(await r.first('a7'), 'said 7');
  assert.ok(due.every((d) => d.ms === REPEAT_KEPT_MS && d.ms === 60_000));
  for (const d of due.splice(0)) d.f();
  assert.equal(r.size(), 1, 'the answered are gone, the one still being made is not');
  const again = r.first('slow');
  r.tell('slow', 'at last');
  r.tell('slow', null); // told once
  assert.equal(await again, 'at last');
  for (const d of due.splice(0)) d.f();
  assert.equal(r.size(), 0);
  r.first('none'); const waits = r.first('none'); r.tell('none', null);
  assert.equal(await waits, null, 'an answer that could not be made ends the wait too');
});
