// soul#786: a command that comes while the Soul's program is ending finds nobody listening and the lock still held, so
// the program it starts gives way (exit 3). It then starts one of its own once that lock is free, in a second or two;
// before, it asked for 60 s and started nothing. No world is needed: the gateway refuses, and the program runs all the same.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { DEFAULT_PKG, call, request, stopSoul } from './client.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOUL = 's_ending', WITHIN = 5000;
const dir = mkdtempSync(join(tmpdir(), 'souls-786-')), servers = [], homes = [];
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
after(async () => {
  for (const s of servers) s.close();
  for (const home of homes) await stopSoul(home, SOUL).catch(() => {});
  rmSync(dir, { recursive: true, force: true });
});

function makeHome(name) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'5d'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  return home;
}
const answers = (home) => new Promise((ok) => {
  const server = createServer((c) => c.on('data', () => c.end('{"ok":true}\n')));
  servers.push(server);
  atSocket(runtimeOf(home, SOUL).socket, (p) => server.listen(p, ok));
});
const lock = (home, pid) => { const rt = runtimeOf(home, SOUL); mkdirSync(dirname(rt.lock), { recursive: true }); writeFileSync(rt.lock, JSON.stringify({ pid, soul: SOUL }) + '\n'); return rt.lock; };

test('a request cut off by the end of the program is `daemon-closed` in words, however the system says it', async () => {
  let cuts = 0;
  const home = makeHome('cut'), server = createServer((c) => { c.on('error', () => {}); if (cuts++ % 2) c.destroy(); else c.once('data', () => c.destroy()); });
  servers.push(server);
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => server.listen(p, ok)));
  for (let n = 0; n < 40; n++) await assert.rejects(request(runtimeOf(home, SOUL).socket, { op: 'say', words: 'x'.repeat(n * 1000) }), (e) => e.code === 'daemon-closed' && /before it answered/.test(e.message), `cut ${n}`);
});

for (const [how, frees] of [['gives its lock back', true], ['ends and leaves its lock', false]]) {
  test(`the program that ran ${how}: the command starts another within a moment, once`, { timeout: 30_000 }, async () => {
    const home = makeHome(frees ? 'freed' : 'left'), ending = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 500)'], { stdio: 'ignore' });
    const file = lock(home, ending.pid);
    if (frees) ending.on('exit', () => rmSync(file, { force: true }));
    let starts = 0;
    const startReady = async () => { if (++starts === 1) return { exited: 3 }; await answers(home); return { ready: true }; };
    const t0 = Date.now(), said = await call(home, SOUL, { op: 'status' }, { startReady, within: 10_000 });
    assert.deepEqual([said.ok, said.started, starts], [true, true, 2]);
    assert.ok(Date.now() - t0 < WITHIN, `${Date.now() - t0} ms`);
  });
}

for (const [how, quit] of [['the owner\'s quit starts nothing', true], ['any other end goes on to a program that runs', false]]) {
  test(`a \`status\` cut off by ${how}`, { timeout: 30_000 }, async () => {
    const home = makeHome(quit ? 'quit' : 'ended'), rt = runtimeOf(home, SOUL);
    mkdirSync(dirname(rt.quit), { recursive: true });
    const server = createServer((c) => { c.on('error', () => {}); c.once('data', () => { if (quit) writeFileSync(rt.quit, JSON.stringify({ quitAt: new Date().toISOString() }) + '\n'); server.close(); rmSync(rt.socket, { force: true }); c.destroy(); }); });
    await new Promise((ok) => atSocket(rt.socket, (p) => server.listen(p, ok)));
    let starts = 0;
    const said = await call(home, SOUL, { op: 'status' }, { startReady: async () => { starts++; await answers(home); return { ready: true }; }, within: 10_000 }).catch((e) => ({ code: e.code }));
    assert.deepEqual([said.ok ?? said.code, starts], quit ? ['daemon-closed', 0] : [true, 1]);
  });
}

test('another that is starting, however slowly, is waited for: no second one is started', { timeout: 30_000 }, async () => {
  const home = makeHome('slow');
  let starts = 0;
  lock(home, process.pid);
  setTimeout(() => answers(home), 1500);
  const said = await call(home, SOUL, { op: 'status' }, { startReady: async () => { starts++; return { exited: 3 }; }, within: 10_000 });
  assert.deepEqual([said.ok, starts], [true, 1]);
});

test('a command still in line as the program ends was never sent: said as where nobody listens, or as cut off', { timeout: 30_000 }, async () => {
  const rt = runtimeOf(makeHome('line'), SOUL), server = createServer(() => {});
  mkdirSync(dirname(rt.socket), { recursive: true });
  await new Promise((ok) => atSocket(rt.socket, (p) => server.listen(p, ok)));
  const said = request(rt.socket, { op: 'look' }).catch((e) => e.code);
  server.close();
  assert.ok(['ECONNREFUSED', 'daemon-closed'].includes(await said), String(await said));
});

test('a stop and a command in the same moment, 24 times: the command is answered within a moment, every time', { timeout: 240_000 }, async () => {
  const home = makeHome('race'), rt = runtimeOf(home, SOUL), took = [];
  homes.push(home);
  for (let n = 0; n < 24; n++) {
    assert.equal((await call(home, SOUL, { op: 'status' }, { pkg: PKG })).ok, true);
    const stopped = request(rt.socket, { op: 'stop' });
    await sleep(n % 8); // the program ends within a few ms of its stop: a command before it, in it and after it
    const t0 = Date.now(), op = n % 3 ? 'status' : 'look', said = await call(home, SOUL, { op }, { pkg: PKG }).catch((e) => ({ code: e.code }));
    took.push(Date.now() - t0);
    // `status` always gets its answer; another command the ending program had taken is told so at once, never sent twice
    if (op === 'status') assert.equal(said.ok, true, JSON.stringify(said));
    else assert.ok(!/^E[A-Z]+$/.test(said.code ?? '') && said.code !== 'daemon-not-started', JSON.stringify(said));
    assert.ok(took.at(-1) < WITHIN, `round ${n}: ${took.join(', ')} ms`);
    await stopped.catch(() => {});
  }
  assert.equal(existsSync(rt.log), true);
});
