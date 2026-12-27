// souls#6438: several chats, one home. Three Souls of one home, each with its own background process (no world: each
// one's connection is refused, so it keeps trying while it answers), and `next` run as separate programs, one per
// chat, as an agent's harness runs them. A plain `next` never takes a Soul another chat waits for; a `next` that names
// a Soul takes it, and the listener that lost it keeps waiting for the rest; only a listener left with no Soul ends (4).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request, start } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { ended, killIfRunning, removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = resolve(dirname(fileURLToPath(import.meta.url)), 'souls.mjs');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-next-many-'));
const home = join(dir, '.souls');
const SOULS = { s_juniper6438: 'Juniper', s_mira6438: 'Mira', s_bo6438: 'Bo' };
const [JUNIPER, MIRA, BO] = Object.keys(SOULS);
const pids = [], chats = [];

after(async () => {
  for (const c of chats) if (c.exitCode === null) c.kill('SIGKILL');
  for (const id of Object.keys(SOULS)) await request(runtimeOf(home, id).socket, { op: 'stop' }, 3000).catch(() => {});
  for (const pid of pids) killIfRunning(pid);
  // souls#6700, #6726: on Windows a process ends a moment after it is told to, and its working folder (its runtime
  // folder) is held a moment after that (EBUSY): each is waited for, then the folder is removed as it lets go.
  await ended([...pids, ...chats.map((c) => c.pid)]);
  await removeDir(dir);
});

const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const lines = (text) => text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
/** One chat's `next`, running: `done` resolves with its exit code and its lines. */
function chat(...args) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  chats.push(p);
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('exit', (code) => ok({ code, lines: lines(out), err })));
  return { p, done, ended: () => p.exitCode !== null };
}
const now = (...args) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { code: r.status, lines: lines(r.stdout) };
};
const status = (id) => request(runtimeOf(home, id).socket, { op: 'status' }, 3000).catch(() => null);
/** Until every one of `ids` has a `next` read open (its listener waits now). */
async function waiting(ids, ms = 15_000) {
  for (const until = Date.now() + ms; ;) {
    const s = await Promise.all(ids.map(status));
    if (s.every((x) => x?.listener?.next?.waiting === true)) return s;
    assert.ok(Date.now() < until, `not waiting: ${JSON.stringify(s.map((x) => x?.listener))}`);
    await sleep(50);
  }
}

test('two chats in one home, each listening for its own Souls: neither ends the other\'s listener', async () => {
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } },
    souls: Object.fromEntries(Object.entries(SOULS).map(([id, name]) => [id, { name, world: 'local' }])) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(Object.keys(SOULS).map((id) =>
    [id, { local: { token: `soul-${randomBytes(16).toString('hex')}-2.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
  for (const id of Object.keys(SOULS)) pids.push(start(home, id, PKG));
  for (const id of Object.keys(SOULS)) {
    for (const until = Date.now() + 20_000; !(await status(id))?.ok;) { assert.ok(Date.now() < until, `${id} did not answer`); await sleep(50); }
  }

  // The director's chat: a plain `next`, for every Soul of the home.
  const director = chat('next', '--within', '14s');
  await waiting([JUNIPER, MIRA, BO]);

  // A4: a second plain `next` takes nothing: it ends at once (4), naming the Souls and `next <soul>`.
  const second = await chat('next', '--within', '10s').done;
  assert.equal(second.code, 4, JSON.stringify(second));
  assert.deepEqual([second.lines[0].kind, second.lines[0].why, [...second.lines[0].souls].sort()], ['stopped', 'held', ['Bo', 'Juniper', 'Mira']]);
  assert.match(second.lines[0].say, /`next (Juniper|Mira|Bo)`/);
  assert.equal(director.ended(), false, 'the first is untouched');

  // A3: Juniper's own chat names it, as the first word: it takes Juniper; the director keeps the other two.
  // souls#7229: until Juniper's own chat waits, not the director: the director's read on Juniper already waited, so a
  // check of `waiting` alone passed at once, and the cast below raced this chat's start and its taking Juniper over.
  const director1 = (await status(JUNIPER)).listener.next.id;
  const juniper = chat('Juniper', 'next', '--within', '10s');
  for (const until = Date.now() + 15_000; ; await sleep(50)) {
    const n = (await status(JUNIPER))?.listener?.next;
    if (n?.waiting === true && n.id !== director1) break;
    assert.ok(Date.now() < until && !juniper.ended(), `juniper next listens: ${JSON.stringify(n)}`);
  }
  await sleep(300);
  assert.equal(director.ended(), false, 'the director keeps listening for Mira and Bo');
  await waiting([MIRA, BO]);

  // A6: cast --json gives each Soul's listener, which and since when.
  // A Soul's `client` here is `not answering` when cast's one short status ask (ASK_MS) went unanswered while its client
  // ran (soulsimulation#8629), and `down` when its client had ended; how long cast took in all is said with it.
  const castAt = Date.now(), cast = now('cast', '--json'), castMs = Date.now() - castAt;
  const listenerOf = (id) => cast.lines[0].souls.find((s) => s.id === id).listener;
  for (const id of Object.keys(SOULS)) {
    assert.deepEqual([listenerOf(id).attached, listenerOf(id).by], [true, 'next'], `cast took ${castMs} ms: ${JSON.stringify(cast.lines[0].souls.find((s) => s.id === id))}`);
    assert.ok(Date.parse(listenerOf(id).since) <= Date.now(), id);
  }

  // A5: a newer chat that names Juniper takes it; the older Juniper chat ends (4), saying a newer listener took over.
  const newer = chat('next', '--soul', 'juniper', '--within', '10s');
  const older = await juniper.done;
  assert.equal(older.code, 4, JSON.stringify(older));
  assert.deepEqual([older.lines[0].kind, older.lines[0].why, older.lines[0].souls], ['stopped', 'newer-listener', ['Juniper']]);
  assert.equal(director.ended(), false);

  // The director reaches its time limit having kept Mira and Bo (3), and its answer names the one it lost first.
  const d = await director.done;
  assert.equal(d.code, 3, JSON.stringify(d));
  assert.deepEqual([d.lines[0].kind, d.lines[0].lost, d.lines[0].held], ['listener', ['Juniper'], []]);
  const n = await newer.done;
  assert.equal(n.code, 3, JSON.stringify(n));
  assert.ok(!n.lines.some((l) => l.kind === 'listener' || l.kind === 'stopped'), JSON.stringify(n.lines));

  // A6: several Souls by --soul, by name and by id.
  const both = now('next', '--soul', 'Mira', '--soul', BO, '--now');
  assert.equal(both.code, 3, JSON.stringify(both));
});

/** How the quit Soul stays: asked on its socket alone, which starts nothing. */
async function staysQuit(id, ms) { for (const until = Date.now() + ms; Date.now() < until; await sleep(100)) { const s = await status(id); if (s?.pid) pids.push(s.pid); assert.equal(s, null, `${SOULS[id]} was started again`); } }
const running = async (id) => { now('--soul', id, 'status'); const s = await status(id); if (s?.pid) pids.push(s.pid); assert.ok(s, `${SOULS[id]} runs`); };

test('soul#776: a `next` for all, run after one of them was quit, leaves that one quit, and takes it in once it runs again', { timeout: 90_000 }, async () => {
  assert.equal(now('--soul', JUNIPER, 'quit').lines.at(-1).ok, true);
  const all = chat('next', '--within', '25s');
  await waiting([MIRA, BO]);
  await staysQuit(JUNIPER, 6000);
  await running(JUNIPER);
  await waiting([JUNIPER, MIRA, BO]);
  all.p.kill('SIGKILL');
});

for (const [name, args, ms] of [['listen --follow', ['--soul', JUNIPER, 'listen', '--follow'], 6000], ['presence hold', ['--soul', JUNIPER, 'presence', 'hold'], 13_000]]) test(`soul#776: \`${name}\` ends with the quit and starts nothing`, { timeout: 90_000 }, async () => {
  await running(JUNIPER);
  const p = spawn(process.execPath, [CLI, ...args], { cwd: dir, env, stdio: ['pipe', 'pipe', 'pipe'] });
  chats.push(p);
  let said = ''; p.stdout.on('data', (d) => { said += d; });
  await sleep(3000);
  assert.equal(p.exitCode, null, said);
  const quit = now('--soul', JUNIPER, 'quit').lines.at(-1);
  await staysQuit(JUNIPER, ms);
  assert.equal(quit.ok, true, JSON.stringify(quit));
  assert.notEqual(p.exitCode, null, `it still runs: ${said}`);
});
