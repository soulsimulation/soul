// soulsimulation/soulsimulation#7231: the client's own install hands a Soul over to a new process that is slow to start, and the
// install stands. On a loaded machine the forward upgrade (#7088) put a good install back: the hand-over gave the command
// that starts the Soul's new process a fixed 10 s and killed it then, so a start that took 15 s left the Soul with no
// process, the installer heard nothing from it, and the home went back to its old client for good. Here the start is
// made slow the way a busy home makes it slow, with no load and no clock: every start slot of the home is held (as ten
// Souls starting at once hold them), from the moment the old process stops until 13 s later. The new process starts
// when a slot comes free, and the installer judges it by its start's own word, not by a fixed time.
// A home of one Soul on a served client 1.0.0; the site starts serving 1.1.0 and nobody runs a command. Needs the kit.

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { request, START_SLOTS } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { takeHomeLock } from '../home/lock.mjs';
import { build } from '../../served/build.mjs';
import { AUTO_LOCK, readRecord } from './auto.mjs';
import { firstInstall, readConfig } from './served.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIB = process.env.SOULS_REPLICA_PKG ?? join(REPO, 'kit', 'lib');
const SERVE = join(REPO, 'kit', 'share', 'v2', 'client', 'served', 'serve.mjs');
const skip = !existsSync(join(LIB, 'replica_bg.wasm')) || !existsSync(SERVE) ? 'no kit: npm run kit' : false;
/** How long the home's start slots stay held after the old process stops: longer than the 10 s the hand-over gave. */
const HELD_MS = 13_000;
const dir = mkdtempSync(join(tmpdir(), 'soul-slow-'));
const folder = join(dir, 'owner'), home = join(folder, '.souls'), SOUL = 's_slow1';
const env = { PATH: process.env.PATH, HOME: dir, SOULS_HOME: home, SOULS_CLIENT_CHECK_MS: '1000' };
const served = {};
let serving, server;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const statusOf = () => request(runtimeOf(home, SOUL).socket, { op: 'status' }, 3000).catch(() => null);
async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await Promise.resolve().then(f).catch(() => null);
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

before(async () => {
  if (skip) return;
  for (const v of ['1.0.0', '1.1.0']) build({ out: served[v] = join(dir, `served-${v}`), version: v, pkg: LIB });
  serving = served['1.0.0'];
  const { answer } = await import(pathToFileURL(SERVE).href);
  server = createServer((req, res) => {
    res.setHeader('connection', 'close');
    const a = answer(serving, new URL(req.url, 'http://x').pathname);
    if (!a) return res.writeHead(404).end();
    res.writeHead(a.status, { 'content-type': a.type }).end(a.body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  mkdirSync(folder, { recursive: true });
  await firstInstall({ home, url: `http://127.0.0.1:${server.address().port}/local` });
  writeFileSync(join(folder, 'soul.mjs'), readFileSync(join(served['1.0.0'], 'soul.mjs')));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ ...readConfig(home), worlds: { test: { gateway: 'ws://127.0.0.1:1/v2/ws' } } }, null, 2) + '\n');
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { test: { token: `soul-${'01'.repeat(16)}-2.${randomBytes(32).toString('hex')}` } } } }), { mode: 0o600 });
  const p = spawn(process.execPath, [join(folder, 'soul.mjs'), 'status', '--soul', SOUL], { cwd: folder, env, stdio: 'ignore' });
  assert.equal(await new Promise((ok) => p.on('close', ok)), 0);
});

after(async () => {
  await request(runtimeOf(home, SOUL).socket, { op: 'stop' }, 3000).catch(() => {});
  server?.closeAllConnections?.();
  server?.close();
  await sleep(200);
  await removeDir(dir);
});

test('souls#7231: a new process slower to start than the hand-over once allowed is waited for, and the install stands', { skip, timeout: 120_000 }, async () => {
  const old = await statusOf();
  assert.equal(old?.daemonClient?.version, '1.0.0');
  serving = served['1.1.0'];
  // The hand-over stops the old process; from then on the home is busy starting others for HELD_MS.
  await waitFor(async () => (await statusOf())?.pid !== old.pid, 60_000, 'the old process stopped');
  const releases = [];
  for (let k = 0; k < START_SLOTS; k++) releases.push(takeHomeLock(home, `start-${k}`, { staleMs: 90_000 }));
  assert.ok(releases.every(Boolean), 'every start slot held');
  const heldAt = Date.now();
  await sleep(HELD_MS);
  for (const release of releases) release();
  const record = await waitFor(() => !existsSync(join(home, AUTO_LOCK)) && readRecord(home)?.to === '1.1.0' && readRecord(home), 60_000, 'the installer ended');
  assert.deepEqual((({ from, to, ok, reason }) => ({ from, to, ok, reason }))(record), { from: '1.0.0', to: '1.1.0', ok: true, reason: undefined },
    'the install stands: its new process answered once it started');
  assert.equal(readConfig(home).client, '1.1.0');
  const now = await waitFor(statusOf, 10_000, 'the new process');
  assert.equal(now.daemonClient?.version, '1.1.0');
  assert.ok(Date.now() - heldAt >= HELD_MS, 'it started only after the slots came free');
});
