// soulsimulation/soulsimulation#8757: the page's wake reached its Soul's daemon in two commands (`wake add`, then
// `event`), and `served/forward.test.mjs` held each answer to 3 s of this runner's clock: a Windows runner under load
// failed it by chance, with no section of the daemon's own work over 222 ms. Here the daemon is judged against what
// this run measures beside it: an idle process (no client code) answers as many requests over the same kind of socket,
// doing the file work the daemon's answer waits for (`wake add` answers once daemon.json is written, synced and renamed;
// `event`, and `status`, which forward asks too, write nothing first). Round after round, in turn, each starting once
// the daemon has no save under way, the daemon's answers may take at most EXTRA_MS more than the idle process's, in the
// median round: a stall of the daemon's own on any of the three fails, and one runner hiccup does not. Each request
// waits for its answer, never for a clock: a daemon that never answers is the test's own timeout.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOUL = 's_answertest';
const DAEMON = join(dirname(fileURLToPath(import.meta.url)), 'daemon.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-answer-'));
/** The most the daemon's three answers may take beyond the idle process's, in the median round: forward's 3 s. */
const EXTRA_MS = 3000;
const ROUNDS = 8;
const children = [];

after(async () => {
  for (const c of children) if (c.rt) await request(c.rt.socket, { op: 'stop' }, 15_000).catch(() => {});
  for (const c of children) c.child.kill();
  await removeDir(dir);
});

/** One request and its answer, waited for however long it takes: the answer, or the socket's end, is the state. */
function ask(socket, req) {
  return new Promise((ok, fail) => {
    const c = atSocket(socket, (path) => createConnection(path));
    let buf = '';
    c.on('connect', () => c.write(JSON.stringify(req) + '\n'));
    c.on('data', (d) => { buf += d; const k = buf.indexOf('\n'); if (k >= 0) { c.end(); ok(JSON.parse(buf.slice(0, k))); } });
    c.on('error', fail);
    c.on('close', () => fail(new Error(`no answer to ${req.op}: the socket closed`)));
  });
}
const timed = async (f) => { const t0 = performance.now(), v = await f(); return { v, ms: performance.now() - t0 }; };

// The idle process: reads a request line; for `write`, writes `bytes` to a file, syncs it and renames it over the
// last, as the daemon's saver does with daemon.json; answers. Nothing of the client's runs in it.
const IDLE = `
import { closeSync, fsyncSync, openSync, renameSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
const [listen, file] = [process.env.IDLE_LISTEN, process.env.IDLE_FILE];
createServer((c) => {
  let buf = '';
  c.on('data', (d) => {
    buf += d; const k = buf.indexOf('\\n'); if (k < 0) return;
    const req = JSON.parse(buf.slice(0, k));
    if (req.op === 'write') { const fd = openSync(file + '.tmp', 'w'); writeSync(fd, Buffer.alloc(req.bytes, 32)); fsyncSync(fd); closeSync(fd); renameSync(file + '.tmp', file); }
    c.end(JSON.stringify({ ok: true }) + '\\n');
  });
  c.on('error', () => {});
}).listen(listen, () => process.stdout.write('listening\\n'));
`;

async function startIdle() {
  const socket = join(dir, 'idle.sock');
  const child = spawn(process.execPath, ['--input-type=module', '-e', IDLE], { stdio: ['ignore', 'pipe', 'inherit'],
    env: { PATH: process.env.PATH ?? '', IDLE_LISTEN: atSocket(socket, (p) => p), IDLE_FILE: join(dir, 'idle.json') } });
  children.push({ child });
  await new Promise((ok, fail) => { child.stdout.on('data', (d) => String(d).includes('listening') && ok()); child.on('exit', (code) => fail(new Error(`the idle process ended: ${code}`))); });
  return socket;
}

async function startDaemon() {
  const home = join(dir, 'home', '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5e'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const rt = runtimeOf(home, SOUL), out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [DAEMON, '--home', home, '--soul', SOUL, '--pkg', PKG],
    { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH ?? '' } });
  closeSync(out);
  let ended = null;
  child.on('exit', (code, signal) => { ended = { code, signal }; });
  children.push({ child, rt });
  const log = () => (existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-800) : '');
  // Until it listens: asked again on each refusal (no socket yet); an end fails at once, with its code.
  for (;;) {
    assert.equal(ended, null, `the daemon ended as it started, ${JSON.stringify(ended)}: ${log()}`);
    const s = await ask(rt.socket, { op: 'status' }).catch(() => null);
    if (s?.ok) return rt;
    await new Promise((ok) => setTimeout(ok, 100));
  }
}

/** Until the daemon's saver has no write under way, so each round's add makes one write, as the idle process does. */
async function saverIdle(rt) {
  while ((await ask(rt.socket, { op: 'status' })).busy?.saver?.writingMs !== undefined) await new Promise((ok) => setTimeout(ok, 20));
}
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

test('#8757: a wake added, fired and a status asked answer within 3 s of an idle process doing the same file work, round after round', { timeout: 300_000 }, async () => {
  const [rt, idle] = await Promise.all([startDaemon(), startIdle()]);
  const rounds = [];
  for (let n = 1; n <= ROUNDS; n++) {
    await saverIdle(rt);
    const name = `test:answer-${n}`, bytes = statSync(rt.state).size;
    const add = await timed(() => ask(rt.socket, { op: 'wake', do: 'add', rule: { when: { event: name }, why: `Rang (${n})` } }));
    const write = await timed(() => ask(idle, { op: 'write', bytes }));
    const fire = await timed(() => ask(rt.socket, { op: 'event', event: { name } }));
    const answer = await timed(() => ask(idle, { op: 'answer' }));
    const status = await timed(() => ask(rt.socket, { op: 'status' }));
    const again = await timed(() => ask(idle, { op: 'answer' }));
    assert.equal(add.v.ok, true, JSON.stringify(add.v));
    assert.ok(fire.v.fired > 0, `round ${n}: the wake fired: ${JSON.stringify(fire.v)}`);
    assert.equal(status.v.ok, true, JSON.stringify(status.v));
    rounds.push({ daemon: Math.round(add.ms + fire.ms + status.ms), idle: Math.round(write.ms + answer.ms + again.ms) });
  }
  const extra = median(rounds.map((r) => r.daemon - r.idle));
  assert.ok(extra <= EXTRA_MS, `the daemon's answers took ${extra} ms more than the idle process's in the median round (at most ${EXTRA_MS}): ${JSON.stringify(rounds)}`);
  console.log(`#8757 answers: ${extra} ms more than the idle process in the median round; ${JSON.stringify(rounds)}`);
});
