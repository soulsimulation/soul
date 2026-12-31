// soulsimulation/soulsimulation#6436: a running client keeps itself current, with no session start and no turn. A home of five
// Souls on a served client 1.0.0, each Soul's background process running and one `next` listener attached; the home's
// site starts serving 1.1.0 and nobody runs a command. No world program: each process is disconnected (the check and
// the install never need the world), and the items are wakes fired by an event. Needs the kit's library (npm run kit).

import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { request } from '../daemon/client.mjs';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { lineOf } from '../home/cast.mjs';
import { build } from '../../served/build.mjs';
import { AUTO_LOCK, AUTO_RECORD, afterCheck, autoInstall, behindHome, busySouls, causeOf, claimNotice, gaveUp, installOnce, readRecord, trustedSite, waitRecord } from './auto.mjs';
import { dropInstallLock, firstInstall, readConfig, revertServed, rollback, takeInstallLock, upgradeBundle } from './served.mjs';
import { Refused } from '../home/home.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIB = process.env.SOULS_REPLICA_PKG ?? join(REPO, 'kit', 'lib');
const SERVE = join(REPO, 'kit', 'share', 'v2', 'client', 'served', 'serve.mjs');
const skip = !existsSync(join(LIB, 'replica_bg.wasm')) || !existsSync(SERVE) ? 'no kit: npm run kit' : false;
const CHECK_MS = 1000;
const dir = mkdtempSync(join(tmpdir(), 'soul-auto-'));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const sha = (b) => createHash('sha256').update(b).digest('hex');
const SOULS = [1, 2, 3, 4, 5].map((n) => `s_auto${n}`);
const folder = join(dir, 'owner'), home = join(folder, '.souls');
const env = { PATH: process.env.PATH, HOME: dir, SOULS_HOME: home, SOULS_CLIENT_CHECK_MS: String(CHECK_MS) };
const served = {};
let serving, server, site, listener, filesMissing = false;
/** #6644: how the site misbehaves (`old-engine`, `not-json`, `cut`), and a hook on each file it gives. */
let mode = null, onFile = null;
const standIns = [];

async function waitFor(f, ms = 60_000, what = 'the condition') {
  for (const until = Date.now() + ms; ;) {
    const v = await Promise.resolve().then(f).catch(() => null);
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
/** A command of the home's client, as an agent runs it, without blocking this process (which serves the site). */
function soul(args, { wait = true } = {}) {
  const p = spawn(process.execPath, [join(folder, 'soul.mjs'), ...args], { cwd: folder, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = { p, stdout: '', stderr: '', code: null };
  p.stdout.on('data', (d) => { out.stdout += d; });
  p.stderr.on('data', (d) => { out.stderr += d; });
  out.done = new Promise((ok) => p.on('close', (code) => { out.code = code; ok(out); }));
  return wait ? out.done : out;
}
const lines = (out) => out.stdout.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const ask = (s, req) => request(runtimeOf(home, s).socket, req, 3000);
const statusOf = (s) => ask(s, { op: 'status' }).catch(() => null);
/** Every file under each Soul's folder but its runtime: what an install must not change. */
function soulFiles() {
  const out = {};
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (e.name !== 'runtime') walk(p); } else out[p.slice(home.length)] = sha(readFileSync(p)); } };
  walk(join(home, 'souls'));
  return out;
}
/** The client the home runs: its files and record. */
function clientFiles() {
  const out = { config: sha(readFileSync(join(home, 'config.json'))) };
  for (const f of readdirSync(join(home, 'bin'))) if (!['client', 'lib'].includes(f)) out[f] = sha(readFileSync(join(home, 'bin', f)));
  return out;
}

before(async () => {
  if (skip) return;
  for (const [k, v] of [['v1', '1.0.0'], ['v2', '1.1.0'], ['bad', '1.2.0']]) build({ out: served[k] = join(dir, `served-${v}`), version: v, pkg: LIB });
  // The changed bundle: 1.2.0's description, with one byte of its client changed.
  const b = readFileSync(join(served.bad, 'eden.mjs'));
  b[b.length - 2] ^= 1;
  writeFileSync(join(served.bad, 'eden.mjs'), b);
  serving = served.v1;
  const { answer } = await import(pathToFileURL(SERVE).href);
  server = createServer((req, res) => {
    // No connection is kept between requests: one closed while idle as the next request is sent is ECONNRESET on Windows.
    res.setHeader('connection', 'close');
    const path = new URL(req.url, 'http://x').pathname;
    const config = path.endsWith('/v1/config');
    const a = filesMissing && !config ? null : answer(serving, path);
    if (!a) return res.writeHead(404).end();
    if (!config) onFile?.(path);
    if (config && mode === 'not-json') return res.writeHead(200, { 'content-type': 'application/json' }).end('not json');
    const body = mode === 'cut' && path.endsWith('/eden.mjs') ? Buffer.from(a.body).subarray(0, -10) : a.body;
    res.writeHead(a.status, { 'content-type': a.type, ...(config && mode === 'old-engine' ? { 'x-souls-engine': 'old' } : {}) }).end(body);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  site = `http://127.0.0.1:${server.address().port}/local`;

  // A home on 1.0.0 with five Souls of one world (a gateway nobody listens on), each Soul's process started by a command.
  mkdirSync(folder, { recursive: true });
  await firstInstall({ home, url: site });
  writeFileSync(join(folder, 'soul.mjs'), readFileSync(join(served.v1, 'soul.mjs')));
  const cfg = readConfig(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ ...cfg, worlds: { test: { gateway: 'ws://127.0.0.1:1/v2/ws' } } }, null, 2) + '\n');
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(SOULS.map((s, k) => [s, { test: {
    token: `soul-${String(k + 1).padStart(2, '0').repeat(16)}-2.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
  for (const s of SOULS) {
    const r = await soul(['status', '--soul', s]);
    assert.equal(r.code, 0, r.stdout + r.stderr);
  }
  for (const s of SOULS) {
    // Started, a daemon answers once its loop is free: five starting at once on a loaded machine took past one 3 s ask.
    let st = null;
    for (const until = Date.now() + 30_000; !(st = await statusOf(s)) && Date.now() < until;) await sleep(100);
    assert.equal(st?.daemonClient?.version, '1.0.0');
    await ask(s, { op: 'wake', do: 'add', rule: { when: { event: 'test:ring' }, why: 'The bell rang' } });
  }
});

after(async () => {
  listener?.p.kill();
  for (const p of standIns) p.close();
  for (const s of SOULS) await ask(s, { op: 'stop' }).catch(() => {});
  server?.closeAllConnections?.();
  server?.close();
  await sleep(200);
  await removeDir(dir);
});

test('A1, A2, A4: the site serves 1.1.0; with no command, all five processes move to it; the listener stays and loses nothing', { skip, timeout: 120_000 }, async () => {
  const s0 = await statusOf(SOULS[0]);
  assert.equal(s0.going, 0, 'A4: status gives the acts still going');
  // An item waiting for Soul 2 across the move, and one `next` attached to Soul 1.
  assert.equal((await ask(SOULS[1], { op: 'event', event: { name: 'test:ring' } })).fired > 0, true);
  listener = soul(['next', '--soul', SOULS[0]], { wait: false });
  await waitFor(async () => (await statusOf(SOULS[0]))?.listener?.next?.waiting, 10_000, 'the listener');
  const before = soulFiles(), pids = await Promise.all(SOULS.map(async (s) => (await statusOf(s)).pid));

  const t0 = Date.now();
  serving = served.v2;
  await waitFor(async () => (await Promise.all(SOULS.map(statusOf))).every((s) => s?.daemonClient?.version === '1.1.0'), 90_000, 'five processes on 1.1.0');
  const took = Date.now() - t0;
  console.log(`A1: five processes on 1.1.0 ${took} ms after the site served it (checks every ${CHECK_MS} ms)`);
  const after = await Promise.all(SOULS.map(statusOf));
  assert.ok(after.every((s, k) => s.pid !== pids[k]), 'each Soul has a new process');
  assert.equal(readConfig(home).client, '1.1.0');
  await waitFor(async () => readRecord(home)?.ok === true && !existsSync(join(home, AUTO_LOCK)), 10_000, 'the record');
  assert.deepEqual((({ from, to, ok }) => ({ from, to, ok }))(readRecord(home)), { from: '1.0.0', to: '1.1.0', ok: true });

  // A2: the listener waited through the hand-over and is attached to the new process.
  assert.equal(listener.code, null, `the listener is still running: ${listener.stdout}${listener.stderr}`);
  await waitFor(async () => (await statusOf(SOULS[0]))?.listener?.next?.waiting, 60_000, 'the listener on the new process');
  assert.deepEqual(soulFiles(), before, 'every file of each Soul but its runtime is as it was');

  // The next item reaches the listener once, with the one `update` line riding on it.
  await ask(SOULS[0], { op: 'event', event: { name: 'test:ring' } });
  await listener.done;
  const got = lines(listener);
  assert.equal(listener.code, 0, listener.stdout + listener.stderr);
  assert.deepEqual(got.map((l) => l.kind), ['wake', 'update'], JSON.stringify(got));
  assert.deepEqual([got[1].from, got[1].to], ['1.0.0', '1.1.0']);
  // The item queued for Soul 2 before the move is handed once, and the update is not told twice.
  const two = lines(await soul(['next', '--now', '--soul', SOULS[1]]));
  assert.deepEqual(two.map((l) => [l.kind, l.again ?? false]), [['wake', false]], JSON.stringify(two));

  // A4: cast names the client each Soul's process runs; a line says it only when it is not the home's.
  const cast = JSON.parse((await soul(['cast', '--json'])).stdout.trim().split('\n').at(-1));
  assert.deepEqual(cast.souls.map((s) => s.clientVersion), SOULS.map(() => '1.1.0'), JSON.stringify(cast));
  const row = { ...cast.souls[0], share: { charged: 0, n: 1 } };
  assert.doesNotMatch(lineOf(row, Date.now(), '1.1.0'), /client 1\.1\.0/);
  assert.match(lineOf({ ...row, clientVersion: '1.0.0' }, Date.now(), '1.1.0'), /client 1\.0\.0/);
});

test('a home that holds a creator and a helper beside its Soul moves too: each process runs the new client and signs in, with no command', { skip, timeout: 120_000 }, async () => {
  const at = join(dir, 'makers'), makers = join(at, '.souls'), mine = { ...env, SOULS_HOME: makers };
  const [ADA, MAKER, HELPER] = ['s_ada', `c_${'0a'.repeat(16)}-0`, `c_${'0b'.repeat(16)}-0`];
  // Where each process dials: its seat's world, and `free=1` when it asks only for a free seat.
  const dials = [], gate = createServer().on('upgrade', (req, socket) => { dials.push(req.url); socket.destroy(); });
  await new Promise((ok) => gate.listen(0, '127.0.0.1', ok));
  const run = (args) => new Promise((ok) => {
    const p = spawn(process.execPath, [join(makers, 'bin', 'eden.mjs'), ...args], { cwd: at, env: mine, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { out += d; });
    p.on('close', (code) => ok({ code, out }));
  });
  const all = [ADA, MAKER, HELPER], askIn = (s, req) => request(runtimeOf(makers, s).socket, req, 3000);
  const versions = () => Promise.all(all.map((s) => askIn(s, { op: 'status' }).then((r) => r.daemonClient?.version, () => null)));
  try {
    mkdirSync(at, { recursive: true });
    serving = served.v1;
    await firstInstall({ home: makers, url: site });
    const worldOf = { [ADA]: 'soul', [MAKER]: 'maker', [HELPER]: 'helper' };
    writeFileSync(join(makers, 'config.json'), JSON.stringify({ ...readConfig(makers),
      worlds: Object.fromEntries(Object.values(worldOf).map((w) => [w, { gateway: `ws://127.0.0.1:${gate.address().port}/${w}` }])), souls: { [ADA]: { name: 'Ada', world: 'soul' } } }));
    const tokenOf = { [ADA]: `soul-${'01'.repeat(16)}-2`, [MAKER]: `creator-${MAKER.slice(2)}`, [HELPER]: `creator-${HELPER.slice(2)}` };
    writeFileSync(join(makers, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(all.map((s) => [s, { [worldOf[s]]: { token: `${tokenOf[s]}.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
    writeFileSync(join(makers, 'helpers.json'), JSON.stringify({ [HELPER]: { claim: 'claim-1', world: 'helper', expires_at: new Date(Date.now() + 3600_000).toISOString() } }), { mode: 0o600 });
    for (const words of [['status', '--soul', ADA], ['god', 'status', '--creator', MAKER], ['god', 'status', '--creator', HELPER]]) await run(words);
    await waitFor(async () => (await versions()).every((v) => v === '1.0.0'), 60_000, 'three processes on 1.0.0');
    serving = served.v2;
    await waitFor(() => readRecord(makers)?.to === '1.1.0' && !existsSync(join(makers, AUTO_LOCK)), 60_000, 'the record');
    const { ok, reason } = readRecord(makers);
    assert.deepEqual([ok, reason, readConfig(makers).client], [true, undefined, '1.1.0']);
    assert.deepEqual(await versions(), ['1.1.0', '1.1.0', '1.1.0']);
    // Each new process signs in by itself, and not only if nobody else is: a creator's page may be open beside it.
    const before = dials.length;
    await waitFor(() => Object.values(worldOf).every((w) => dials.slice(before).some((url) => url.split('?')[0] === `/${w}`)), 20_000, 'all three signing in');
    assert.ok(dials.every((url) => !url.includes('free=1')), 'no seat is asked for only if free');
    // Any other command with a creator's id, and an id with no token here, are refused as before.
    for (const words of [['look', '--soul', MAKER], ['say', 'hello', '--soul', MAKER], ['status', '--soul', `c_${'0c'.repeat(16)}-0`]]) assert.match((await run(words)).out, /"code":"no-such-soul"/, words.join(' '));
    assert.deepEqual(readdirSync(join(makers, 'souls')).sort(), [...all].sort(), 'and start nothing');
  } finally {
    for (const s of all) await askIn(s, { op: 'stop' }).catch(() => {});
    gate.closeAllConnections?.();
    gate.close();
    serving = served.v2;
  }
});

test('A3: a served client with a wrong hash leaves the home as it was, is told once with the next delivery, and is not tried again', { skip, timeout: 60_000 }, async () => {
  const before = { client: clientFiles(), souls: soulFiles() };
  serving = served.bad;
  await waitFor(async () => readRecord(home)?.to === '1.2.0' && !existsSync(join(home, AUTO_LOCK)), 30_000, 'the failed record');
  const record = readRecord(home);
  assert.equal(record.ok, false);
  assert.match(record.reason, /upgrade\.mismatch: eden\.mjs: its hash is not/);
  assert.deepEqual({ client: clientFiles(), souls: soulFiles() }, before, 'the home is as it was');
  assert.ok((await Promise.all(SOULS.map(statusOf))).every((s) => s?.daemonClient?.version === '1.1.0'));
  // Several more checks: no second install.
  await sleep(4 * CHECK_MS);
  assert.equal(readRecord(home).at, record.at, 'no second install');
  // The next delivery carries the one line saying why.
  await ask(SOULS[2], { op: 'event', event: { name: 'test:ring' } });
  const got = lines(await soul(['next', '--now', '--soul', SOULS[2]]));
  assert.deepEqual(got.map((l) => l.kind), ['wake', 'update'], JSON.stringify(got));
  assert.equal(got[1].ok, false);
  assert.match(got[1].say, /1\.2\.0.*not installed.*upgrade\.mismatch/);
  await ask(SOULS[3], { op: 'event', event: { name: 'test:ring' } });
  assert.deepEqual(lines(await soul(['next', '--now', '--soul', SOULS[3]])).map((l) => l.kind), ['wake'], 'told once per home');
  // Someone's own `upgrade` clears the record, so the version is tried again; the site serves 1.1.0 again first.
  serving = served.v2;
  await upgradeBundle({ home, version: '1.1.0' });
  assert.equal(existsSync(join(home, AUTO_RECORD)), false);
});

test('after `upgrade --rollback` the home is told nothing that is no longer so: not the move forward, nor that the version left installs itself; why another was not installed names the version it is on', async () => {
  const at = '2026-12-23T17:16:00.000Z';
  for (const [name, record, told] of [
    ['moved', { at, from: '1.0.0', to: '1.1.0', ok: true }, null],
    ['waiting', { at, from: '1.0.0', to: '1.1.0', waiting: true, why: 'busy', reason: '1 Soul has an act still going' }, null],
    ['failed', { at, from: '1.1.0', to: '1.2.0', ok: false, reason: 'a wrong hash' }, 'A newer client (1.2.0) is served but was not installed: a wrong hash. This home stays on 1.0.0; `upgrade` tries again.'],
  ]) {
    const back = join(dir, `back-${name}`, '.souls'), config = join(back, 'config.json'), order = [];
    mkdirSync(join(back, 'upgrade'), { recursive: true });
    writeFileSync(config, JSON.stringify({ client: '1.1.0', previousClient: '1.0.0' }));
    writeFileSync(join(back, AUTO_RECORD), JSON.stringify(record));
    const main = async (argv) => { // what R18's `main` leaves in config.json
      order.push(...argv, existsSync(join(back, AUTO_LOCK)) ? 'locked' : 'not locked');
      writeFileSync(config, JSON.stringify({ client: '1.0.0', skippedClient: '1.1.0' }));
      return { ok: true, to: '1.0.0' };
    };
    // an installer still at work in this home is waited for, and nothing is put back under it
    assert.equal(takeInstallLock(back, process.ppid), true);
    await assert.rejects(rollback({ home: back, running: null, main, lockWait: 300 }), { code: 'upgrade.busy', message: /run `upgrade --rollback` again in a minute/ });
    assert.deepEqual([order, readRecord(back)], [[], record]);
    dropInstallLock(back, process.ppid);
    const out = await rollback({ home: back, running: null, main });
    assert.deepEqual([out.ok, out.to, out.handedOver, order, existsSync(join(back, AUTO_LOCK))], [true, '1.0.0', [], ['--rollback', 'locked'], false]);
    // the client put back tells the record in its own words, so the record itself is true
    assert.equal(readRecord(back)?.from ?? null, told && '1.0.0');
    assert.equal(claimNotice(back)?.say ?? null, told);
  }
});

test('A5: with an act of a Soul still going no install starts; it starts at the first check after the act ends', { skip, timeout: 60_000 }, async () => {
  // A second home on 1.0.0 whose processes are stand-ins answering `status`.
  const other = join(dir, 'other', '.souls');
  mkdirSync(dirname(other), { recursive: true });
  serving = served.v1;
  await firstInstall({ home: other, url: site });
  writeFileSync(join(other, 'credentials.json'), JSON.stringify({ souls: { s_busy: { test: { token: 'x' } } } }), { mode: 0o600 });
  serving = served.v2;
  let going = 1;
  const standIn = async () => ({ ok: true, going, daemonClient: { version: '1.1.0' } });
  const waiting = await installOnce(other, { to: '1.1.0', version: '1.0.0', ask: standIn });
  assert.deepEqual([waiting.waiting, waiting.why, waiting.to], [true, 'busy', '1.1.0'], JSON.stringify(waiting));
  assert.equal(readConfig(other).client, '1.0.0', 'nothing installed');
  // The waiting is told once, with why; a second busy check writes no new record, so it is not told again.
  assert.match(claimNotice(other).say, /installs itself at a later check, not yet: 1 Soul has an act still going \(s_busy/);
  assert.equal((await installOnce(other, { to: '1.1.0', version: '1.0.0', ask: standIn })).at, waiting.at);
  assert.equal(claimNotice(other), null);
  // A site that does not give a file is a wait too, tried again at the next check, never a failure kept.
  going = 0;
  filesMissing = true;
  const network = await installOnce(other, { to: '1.1.0', version: '1.0.0', ask: standIn });
  filesMissing = false;
  assert.deepEqual([network.waiting, network.why, network.ok], [true, 'not-served', undefined], JSON.stringify(network));
  assert.match(network.reason, /upgrade\.not-served/);
  const done = await installOnce(other, { version: '1.0.0', ask: standIn });
  assert.deepEqual([done.ok, done.from, done.to], [true, '1.0.0', '1.1.0'], JSON.stringify(done));
  assert.equal(readConfig(other).client, '1.1.0');
});

test('a failed hand-over puts back only the served install: a crossing from today\'s client is untouched, and `upgrade` tries again', { skip, timeout: 60_000 }, async () => {
  // A home that crossed from the former client: s_old became s_new (upgrade.json, config-before.json, credentials' formerly).
  const crossed = join(dir, 'crossed', '.souls'), ID = 's_new';
  mkdirSync(dirname(crossed), { recursive: true });
  serving = served.v1;
  await firstInstall({ home: crossed, url: site });
  writeFileSync(join(crossed, 'upgrade.json'), JSON.stringify({ version: 'souls-upgrade/1', souls: { s_old: ID } }));
  mkdirSync(join(crossed, 'upgrade'), { recursive: true });
  writeFileSync(join(crossed, 'upgrade', 'config-before.json'), JSON.stringify({ client: '2.36.0', worlds: { w: { url: 'https://world.invalid/w/old' } } }));
  writeFileSync(join(crossed, 'credentials.json'), JSON.stringify({ souls: { [ID]: { w: { token: 'new' } } }, formerly: { souls: { s_old: { w: { token: 'old' } } } } }), { mode: 0o600 });
  mkdirSync(join(crossed, 'souls', ID, 'memory'), { recursive: true });
  writeFileSync(join(crossed, 'souls', ID, 'memory', 'notes.md'), 'what the owner keeps\n');
  const keep = () => ({ creds: readFileSync(join(crossed, 'credentials.json'), 'utf8'), record: readFileSync(join(crossed, 'upgrade.json'), 'utf8'),
    folders: readdirSync(join(crossed, 'souls')), notes: readFileSync(join(crossed, 'souls', ID, 'memory', 'notes.md'), 'utf8') });
  const before = keep(), cfgBefore = readConfig(crossed);
  // A stand-in for the Soul's running process: it answers `stop` and goes; the new one cannot start (no world named).
  const rt = runtimeOf(crossed, ID);
  writeFileSync(rt.lock, JSON.stringify({ pid: process.pid, soul: ID }) + '\n');
  const standIn = netServer((c) => c.on('data', () => { rmSync(rt.lock, { force: true }); c.end(JSON.stringify({ ok: true }) + '\n'); standIn.close(); }));
  await new Promise((ok) => atSocket(rt.socket, (at) => standIn.listen(at, ok))); // a named pipe on Windows, as the client listens
  serving = served.v2;
  const r = await installOnce(crossed, { to: '1.1.0', version: '1.0.0', ask: async () => { throw new Error('not answering'); } });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.match(r.reason, /did not answer on 1\.1\.0 after the hand-over; the home is back on 1\.0\.0/);
  assert.deepEqual(keep(), before, 'the crossing, the tokens and the Soul\'s files are as they were');
  const cfg = readConfig(crossed);
  assert.equal(cfg.client, '1.0.0');
  assert.equal(cfg.skippedClient, undefined, 'nothing is skipped: `upgrade` tries again');
  assert.equal(cfg.clientSite, cfgBefore.clientSite);
  assert.deepEqual(readFileSync(join(crossed, 'bin', 'eden.mjs')), readFileSync(join(served.v1, 'eden.mjs')));
  assert.deepEqual(readFileSync(join(crossed, 'bin', 'skill.md')), readFileSync(join(served.v1, 'skill.md')));
  assert.equal(autoInstall(crossed, '1.1.0').why, 'failed-before', 'not tried again by itself');
  assert.match(claimNotice(crossed).say, /`upgrade` tries again/);
});

test('one install at a time: `upgrade` waits for the lock; a lock older than 30 minutes or of an ended process is stale; only https or this machine installs by itself', { skip }, async () => {
  const h = join(dir, 'locks', '.souls');
  mkdirSync(join(h, 'upgrade'), { recursive: true });
  const lock = join(h, AUTO_LOCK);
  writeFileSync(lock, `${process.ppid}\n`);
  assert.equal(takeInstallLock(h), false, 'a living holder keeps it');
  await assert.rejects(upgradeBundle({ home: h, version: '1.0.0', lockWait: 300 }), { code: 'upgrade.busy' });
  const old = (Date.now() - 31 * 60_000) / 1000;
  utimesSync(lock, old, old);
  assert.equal(takeInstallLock(h), true, 'a lock older than 30 minutes is stale');
  assert.equal(readFileSync(lock, 'utf8').trim(), String(process.pid));
  writeFileSync(lock, '999999999\n');
  assert.equal(takeInstallLock(h), true, 'a lock of an ended process is stale');
  rmSync(lock);
  for (const [url, ok] of [['https://soul.example/w/eden', true], ['http://127.0.0.1:9/local', true], ['http://localhost:9', true], ['http://soul.example/w/eden', false], ['http://10.0.0.1/w', false]]) assert.equal(trustedSite(url), ok, url);
  writeFileSync(join(h, 'config.json'), JSON.stringify({ client: '1.0.0', clientSite: 'http://soul.example/w/eden' }));
  assert.equal(autoInstall(h, '1.1.0').why, 'not-https');
  assert.equal(existsSync(lock), false, 'no installer started');
  assert.match(readRecord(h).reason, /not https/);
});

/** #6644: a home on 1.0.0 with one Soul `s_still`, from the site serving 1.0.0. */
async function homeOn1(name) {
  const h = join(dir, name, '.souls');
  mkdirSync(dirname(h), { recursive: true });
  serving = served.v1;
  await firstInstall({ home: h, url: site });
  writeFileSync(join(h, 'credentials.json'), JSON.stringify({ souls: { s_still: { test: { token: 'x' } } } }), { mode: 0o600 });
  return h;
}
/** A stand-in for a Soul's running process: its lock, and a socket that answers `stop` (noted) and goes. */
async function standIn(h, soul) {
  const rt = runtimeOf(h, soul), stops = [];
  writeFileSync(rt.lock, JSON.stringify({ pid: process.pid, soul }) + '\n');
  // The stand-in before it on this socket has let it go, as a stopped process has: a pipe still held on Windows is
  // EADDRINUSE there.
  await Promise.all(standIns.filter((q) => q.socket === rt.socket).map((q) => q.closed));
  const srv = netServer((c) => c.on('data', () => { stops.push(Date.now()); rmSync(rt.lock, { force: true }); c.end(JSON.stringify({ ok: true, ...(p.unsaved ? { unsaved: p.unsaved } : {}) }) + '\n'); srv.close(); }));
  const closed = new Promise((ok) => srv.once('close', ok));
  await new Promise((ok) => atSocket(rt.socket, (at) => srv.listen(at, ok))); // a named pipe on Windows, as the client listens
  const p = { stops, socket: rt.socket, closed, close: () => { srv.close(); rmSync(rt.lock, { force: true }); } };
  standIns.push(p);
  return p;
}

test('#6644: the told reason names the real cause of each error that is not final', { skip, timeout: 60_000 }, async () => {
  const of = (e) => { const c = causeOf(e); return [c.final ?? false, c.why ?? null]; };
  assert.deepEqual(of(new Refused('upgrade.unreachable', '/v1/config: ECONNREFUSED')), [false, 'network']);
  assert.deepEqual(of(new Refused('upgrade.redirect', '/eden.mjs answered 302')), [false, 'redirect']);
  assert.deepEqual(of(new Refused('upgrade.not-served', '/eden.mjs answered 404')), [false, 'not-served']);
  assert.deepEqual(of(new Refused('upgrade.mismatch', 'eden.mjs: 10 bytes, not 20; nothing was written')), [false, 'short']);
  assert.deepEqual(of(new Refused('world.previous-engine', 'rolled back')), [false, 'previous-engine']);
  assert.deepEqual(of(new Refused('upgrade.not-a-world', '/v1/config is not JSON')), [false, 'not-a-world']);
  assert.deepEqual(of(new Refused('home-unreadable', 'config.json cannot be read')), [false, 'refused']);
  assert.deepEqual(of(new TypeError('x is not a function')), [false, 'error']);
  assert.match(causeOf(new TypeError('x is not a function')).reason, /unexpected error.*x is not a function/);
  assert.deepEqual(of(new Refused('upgrade.mismatch', 'eden.mjs: its hash is not 00; nothing was written')), [true, null]);
  assert.deepEqual(of(new Refused('upgrade.failed', 'EACCES; the home is as it was')), [true, null]);
  // Through the installer: a world on its previous engine, a site that is not a world; each told with its own words.
  const h = await homeOn1('reasons'), still = async () => ({ ok: true, going: 0 });
  serving = served.v2;
  for (const [m, why, words] of [['old-engine', 'previous-engine', /rolled back to its previous engine/], ['not-json', 'not-a-world', /does not describe a client/]]) {
    mode = m;
    const r = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: still });
    mode = null;
    assert.deepEqual([r.waiting, r.why], [true, why], JSON.stringify(r));
    assert.match(claimNotice(h).say, words);
    assert.doesNotMatch(r.reason, /network|did not answer/);
  }
  assert.equal(readConfig(h).client, '1.0.0');
});

test('#6644: a file of the wrong length again and again backs off, doubling, and is told once, a busy check between two included', { skip, timeout: 60_000 }, async () => {
  const h = await homeOn1('backoff'), still = async () => ({ ok: true, going: 0 });
  serving = served.v2;
  mode = 'cut';
  // The wait is counted from inside the install, a download after t1: measured from its end (t1end) it is never
  // longer than it was, so the doubled wait is compared with no allowance (a slow Windows runner overran one of 1 s).
  const t1 = Date.now(), one = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: still }), t1end = Date.now();
  assert.deepEqual([one.waiting, one.why, one.tries], [true, 'short', 1], JSON.stringify(one));
  const wait1 = Date.parse(one.retryAt) - t1;
  assert.ok(wait1 > 0, one.retryAt);
  assert.match(claimNotice(h).say, /wrong length.*waits twice as long/);
  // Within the wait, the running client starts no installer.
  assert.equal(autoInstall(h, '1.1.0').why, 'backing-off');
  // A busy check between two wrong-length downloads keeps the backoff, and is not told again.
  const busy = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: async () => ({ ok: true, going: 1 }) });
  assert.deepEqual([busy.why, busy.tries, busy.retryAt], ['busy', 1, one.retryAt], JSON.stringify(busy));
  assert.equal(claimNotice(h), null, 'the backoff was told; the busy wait between is not told again');
  assert.equal(autoInstall(h, '1.1.0').why, 'backing-off');
  const t2 = Date.now(), two = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: still });
  mode = null;
  assert.equal(two.tries, 2);
  assert.ok(Date.parse(two.retryAt) - t2 >= 2 * (Date.parse(one.retryAt) - t1end), `${two.retryAt}: the wait doubled`);
  assert.equal(claimNotice(h), null, 'said once');
  // After the wait, the next check goes on to the lock (held here, so no installer starts).
  assert.equal(takeInstallLock(h), true);
  assert.equal(autoInstall(h, '1.1.0', { now: Date.parse(two.retryAt) + 1 }).why, 'locked');
  dropInstallLock(h);
  // A whole file ends it: the install goes through.
  const done = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: still });
  assert.deepEqual([done.ok, done.to], [true, '1.1.0'], JSON.stringify(done));
});

test('#6644: a revert keeps a config change made after the install began', { skip, timeout: 60_000 }, async () => {
  const h = await homeOn1('revert');
  serving = served.v2;
  const out = await upgradeBundle({ home: h, version: '1.0.0', auto: true });
  assert.equal(out.upgraded?.to, '1.1.0');
  // A pair (and a field of some other command) lands while the new processes are asked.
  const cfg = readConfig(h);
  writeFileSync(join(h, 'config.json'), JSON.stringify({ ...cfg, worlds: { ...cfg.worlds, paired: { gateway: 'ws://127.0.0.1:1/v2/ws' } }, profileName: 'Ada' }, null, 2) + '\n');
  await revertServed(h, { from: '1.0.0', to: '1.1.0' });
  const back = readConfig(h);
  assert.equal(back.client, '1.0.0');
  assert.deepEqual(back.worlds.paired, { gateway: 'ws://127.0.0.1:1/v2/ws' }, 'the pair made since is kept');
  assert.equal(back.profileName, 'Ada');
  assert.equal(back.skippedClient, undefined);
  assert.deepEqual(readFileSync(join(h, 'bin', 'eden.mjs')), readFileSync(join(served.v1, 'eden.mjs')));
});

test('#6644: an act started during the install delays that Soul\'s hand-over; one still going at the deadline is left on its process and handed over later', { skip, timeout: 60_000 }, async () => {
  const h = await homeOn1('still');
  let going = 0, stillAt = null, p = await standIn(h, 's_still');
  // The Soul's process as `status` gives it: on 1.1.0 once it was stopped and started again.
  const ask = async () => ({ ok: true, going, daemonClient: { version: p.stops.length ? '1.1.0' : '1.0.0' } });
  // The home is still when the installer starts; an act starts while the client downloads, and ends 1.5 s later.
  onFile = () => { if (!going && !stillAt) { going = 1; setTimeout(() => { stillAt = Date.now(); going = 0; }, 1500); } };
  serving = served.v2;
  // This process holds the install lock as the installer would, taken 20 minutes ago: waiting keeps it fresh.
  assert.equal(takeInstallLock(h), true);
  const old = (Date.now() - 20 * 60_000) / 1000;
  utimesSync(join(h, AUTO_LOCK), old, old);
  const r = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask });
  onFile = null;
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(p.stops.length, 1);
  assert.ok(stillAt && p.stops[0] >= stillAt, 'the process was stopped only after its act ended');
  assert.equal(r.behind, undefined);
  assert.ok(Date.now() - statSync(join(h, AUTO_LOCK)).mtimeMs < 60_000, 'the lock was kept fresh while waiting');
  dropInstallLock(h);
  p.close();

  // An act that outlasts the hand-over's deadline: the Soul stays on its process, the install holds, and it is said.
  const h2 = await homeOn1('behind');
  p = await standIn(h2, 's_still');
  onFile = () => { going = 1; };
  serving = served.v2;
  const late = await installOnce(h2, { to: '1.1.0', version: '1.0.0', ask, stillWithin: 500 });
  onFile = null;
  assert.equal(late.ok, true, JSON.stringify(late));
  assert.deepEqual(late.behind, ['s_still']);
  assert.equal(p.stops.length, 0, 'its act was not cut');
  assert.equal(readConfig(h2).client, '1.1.0');
  assert.match(claimNotice(h2).say, /s_still kept an act going.*stays on 1\.0\.0 until it ends/);
  // Once the act ends, the process left behind asks, and the installer hands it over.
  going = 0;
  assert.equal(behindHome(h2, '1.0.0'), '1.1.0');
  assert.equal(behindHome(h2, '1.1.0'), null);
  const caught = await installOnce(h2, { to: '1.1.0', version: '1.0.0', ask });
  assert.equal(caught.current, true);
  assert.deepEqual(caught.handedOver.map((x) => x.soul), ['s_still']);
  assert.equal(p.stops.length, 1);
  assert.equal('unsaved' in caught.handedOver[0], false, 'a stop that saved everything, or an older client, names nothing');
  p.close();

  // soulsimulation/soulsimulation#10027: what the stopped process could not save is named, and the hand-over goes on.
  const h3 = await homeOn1('unsaved');
  p = await standIn(h3, 's_still');
  p.unsaved = [{ file: 'daemon.json', code: 'ENOSPC', detail: 'what changed since its last save may be lost' }];
  serving = served.v2;
  const full = await installOnce(h3, { to: '1.1.0', version: '1.0.0', ask });
  assert.deepEqual([full.ok, full.unsaved], [true, [{ soul: 's_still', ...p.unsaved[0] }]], JSON.stringify(full));
  assert.match(claimNotice(h3).say, /^The client moved from 1\.0\.0 to 1\.1\.0 by itself; not saved as the old process stopped: daemon\.json of s_still \(ENOSPC\): what changed since its last save may be lost\. Tell your owner/);
  p.close();
});

/** A home of `souls` on 1.0.0 with a stand-in process each; `going(soul)` its acts as `status` gives them: `{ going, orders }`. */
async function homeOfSeveral(name, souls, going) {
  const h = await homeOn1(name);
  writeFileSync(join(h, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(souls.map((s) => [s, { test: { token: 'x' } }])) }), { mode: 0o600 });
  const p = {};
  for (const s of souls) p[s] = await standIn(h, s);
  serving = served.v2;
  return { h, p, ask: async (s) => ({ ok: true, ...going(s), daemonClient: { version: p[s].stops.length ? '1.1.0' : '1.0.0' } }), close: () => souls.forEach((s) => p[s].close()) };
}

test('a Soul that follows somebody for good does not keep its home on the old client: the next process takes the follow over', { skip, timeout: 60_000 }, async () => {
  const { h, p, ask, close } = await homeOfSeveral('follows', ['s_follows'], () => ({ going: 1, orders: 1 }));
  assert.deepEqual(await busySouls(h, { ask }), []);
  const r = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask });
  assert.deepEqual([r.ok, r.to, r.behind], [true, '1.1.0', undefined], JSON.stringify(r));
  assert.equal(p.s_follows.stops.length, 1, 'handed over while it follows');
  // An act beside the follow is waited for; and a client from before this names no orders: all it has going counts.
  assert.deepEqual(await busySouls(h, { ask: async () => ({ ok: true, going: 2, orders: 1 }) }), ['s_follows']);
  assert.deepEqual(await busySouls(h, { ask: async () => ({ ok: true, going: 1 }) }), ['s_follows']);
  close();
});

test('three Souls that never pause at the same time: the wait for all of them ends after half an hour, and each is handed over between two of its own acts', { skip, timeout: 60_000 }, async () => {
  // At each moment one of the three pauses, for 0.3 s: at no look are all three still.
  const souls = ['s_one', 's_two', 's_three'], pauses = () => souls[Math.floor(Date.now() / 300) % 3];
  let cut = 0;
  const { h, p, ask, close } = await homeOfSeveral('never-still', souls, (s) => ({ going: pauses() === s ? 0 : 1, orders: 0 }));
  const stopped = () => souls.filter((s) => p[s].stops.length);
  const first = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask });
  assert.deepEqual([first.waiting, first.why, first.waits], [true, 'busy', 1], JSON.stringify(first));
  assert.match(claimNotice(h).say, /2 Souls have acts still going .*after half an hour of this it is installed all the same/);
  // A site that did not answer in between, or a newer client served meanwhile, does not begin the half hour again.
  const record = (more) => writeFileSync(join(h, AUTO_RECORD), JSON.stringify({ ...readRecord(h), ...more }) + '\n');
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  record({ busySince: ago(29) });
  waitRecord(h, { from: '1.0.0', to: '1.1.0', why: 'network', reason: 'the site did not answer' });
  waitRecord(h, { from: '1.0.0', to: '1.1.1', why: 'network', reason: 'the site did not answer' });
  const again = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask });
  assert.equal(again.waiting, true, 'not yet at 29 minutes');
  assert.ok(Date.now() - Date.parse(again.busySince) > 28 * 60_000, JSON.stringify(again));
  assert.deepEqual(stopped(), [], 'nobody was handed over while it waited');
  record({ busySince: ago(31) });
  const seen = async (s) => { const was = p[s].stops.length, st = await ask(s); if (!was && p[s].stops.length && st.going) cut++; return st; };
  const done = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask: seen });
  assert.deepEqual([done.ok, done.to, done.behind], [true, '1.1.0', undefined], JSON.stringify(done));
  assert.deepEqual(stopped(), souls);
  assert.equal(cut, 0);
  for (const s of souls) assert.ok([0, 1].some((late) => souls[Math.floor((p[s].stops[0] - late * 100) / 300) % 3] === s), `${s} was stopped in its own pause`);
  close();
});

test('a Soul that acts for long keeps none of the others waiting for their hand-over', { skip, timeout: 60_000 }, async () => {
  let started = false;
  const { h, p, ask, close } = await homeOfSeveral('one-long', ['s_long', 's_short'], (s) => ({ going: started && s === 's_long' ? 1 : 0, orders: 0 }));
  onFile = () => { started = true; };
  const t0 = Date.now(), r = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask, stillWithin: 3000 });
  onFile = null;
  assert.deepEqual(r.behind, ['s_long'], JSON.stringify(r));
  assert.ok(p.s_short.stops[0] - t0 < 2900, 'the other was not kept until the long one\'s deadline');
  assert.equal(p.s_long.stops.length, 0, 'its act was not cut');
  close();
});

test('an `upgrade` by hand leaves no record that the home still waits for the client it now runs', { skip, timeout: 60_000 }, async () => {
  const { h, ask, close } = await homeOfSeveral('by-hand', ['s_busy'], () => ({ going: 1 }));
  assert.equal((await installOnce(h, { to: '1.1.0', version: '1.0.0', ask })).waiting, true);
  assert.equal((await upgradeBundle({ home: h, version: '1.0.0' })).upgraded.to, '1.1.0');
  assert.equal(readRecord(h), null);
  assert.equal(claimNotice(h), null);
  close();
});

test('#6644: a Soul acting through a revert stays on the version put back until its act ends, then is handed back', { skip, timeout: 60_000 }, async () => {
  const h = await homeOn1('revert-acting');
  let going = 0, cur = await standIn(h, 's_still'), restarted = false;
  cur.version = '1.0.0';
  // The Soul's process on 1.0.0 is stopped and one on 1.1.0 starts, which does not answer as it should (so the install
  // is put back) and starts an act at once.
  const ask = async () => {
    if (cur.stops.length && !restarted) {
      restarted = true;
      cur = await standIn(h, 's_still');
      cur.version = '1.1.0';
      going = 1;
      return { ok: false };
    }
    return { ok: true, going, daemonClient: { version: cur.version } };
  };
  serving = served.v2;
  const r = await installOnce(h, { to: '1.1.0', version: '1.0.0', ask, revertWithin: 500 });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.deepEqual(r.behind, ['s_still']);
  assert.match(r.reason, /back on 1\.0\.0, but s_still kept an act going, so its process stays on 1\.1\.0 until it ends; a later check hands it back/);
  assert.equal(cur.stops.length, 0, 'its act was not cut');
  assert.equal(readConfig(h).client, '1.0.0');
  // The process left on 1.1.0: its check names 1.1.0, which failed here; with its act going it asks nothing.
  const asked = [], install = (_, v) => { asked.push(v); return v === '1.1.0' ? { started: false, why: 'failed-before' } : { started: true }; };
  afterCheck(h, '1.1.0', '1.1.0', { idle: false, install });
  assert.deepEqual(asked, ['1.1.0']);
  // Once the act ends, it asks for the installer for the home's client, which hands it back.
  going = 0;
  afterCheck(h, '1.1.0', '1.1.0', { idle: true, install });
  assert.deepEqual(asked, ['1.1.0', '1.1.0', '1.0.0']);
  afterCheck(h, '1.0.0', null, { idle: true, install });
  assert.equal(asked.length, 3, 'a process on the home\'s client asks nothing');
  const back = await installOnce(h, { to: '1.0.0', version: '1.1.0', ask });
  assert.equal(back.current, true);
  assert.deepEqual(back.handedOver.map((x) => x.soul), ['s_still']);
  assert.equal(cur.stops.length, 1);
  assert.equal(readRecord(h).behind, undefined, 'the record no longer names it');
  cur.close();
});

test('souls#6839 with #7088: a listener is told to run `upgrade` only for a version the home gave up installing', () => {
  const home = mkdtempSync(join(tmpdir(), 'gave-up-'));
  try {
    assert.equal(gaveUp(home, '1.1.0'), false, 'no record: the home takes it by itself');
    mkdirSync(join(home, 'upgrade'), { recursive: true });
    writeFileSync(join(home, AUTO_RECORD), JSON.stringify({ at: 1, from: '1.0.0', to: '1.1.0', waiting: true, reason: 'busy' }));
    assert.equal(gaveUp(home, '1.1.0'), false, 'waiting: it tries again');
    writeFileSync(join(home, AUTO_RECORD), JSON.stringify({ at: 1, from: '1.0.0', to: '1.1.0', ok: false, reason: 'hash' }));
    assert.equal(gaveUp(home, '1.1.0'), true);
    assert.equal(gaveUp(home, '1.2.0'), false, 'another version');
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test('the check for a busy Soul asks as a peek: nobody reads its answer, so what is told once (what a Soul did by itself, what it missed) stays for its agent', async () => {
  const home = mkdtempSync(join(dir, 'peek-')), asked = [];
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { w: { url: 'https://soul.example' } }, souls: { s_a: { name: 'A', world: 'w' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { s_a: { w: { token: 't' } } } }), { mode: 0o600 });
  assert.deepEqual(await busySouls(home, { ask: async (soul, req) => { asked.push(req); return { ok: true, going: 1 }; } }), ['s_a']);
  assert.deepEqual(asked, [{ op: 'status', peek: true }]);
});
