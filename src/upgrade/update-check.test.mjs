// 26 Nov: an agent starting a session sees that its client is out of date, from `status` or `look`, and asks its
// owner before `upgrade`. `clientUpdate` asks the home's site what it serves (`/v1/config`'s `soulClient`), at most
// once in 10 minutes and within a short timeout; the thin command adds its answer as `update: {from, to}`. No world,
// no gateway: a site that serves only `/v1/config`, and a stand-in daemon on the Soul's socket.

import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { atSocket, runtimeOf } from '../home/home.mjs';
import { CHECK_EVERY_MS, LISTEN_CHECK_MS, clientUpdate, listenerCheck, servedIsNewer, versionReport } from './served.mjs';

const CLI = join(dirname(fileURLToPath(import.meta.url)), '../cli/souls.mjs');
const SOUL = 's_updatecheck';
const dir = mkdtempSync(join(tmpdir(), 'su-'));
let site, silent, serving = '1.1.0', servingLine = null, asked = 0, held = 0;
const servers = [];

before(async () => {
  const http = createServer((req, res) => {
    if (req.url !== '/local/v1/config') return res.writeHead(404).end();
    asked++;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ soulClient: { contract: 'souls-v2/1', version: serving, ...(servingLine ? { line: servingLine } : {}), files: [], skill: { version: serving } } }));
  });
  // A site that takes the connection and never answers.
  const hang = createServer(() => { held++; });
  for (const s of [http, hang]) { servers.push(s); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); }
  site = `http://127.0.0.1:${http.address().port}/local`;
  silent = `http://127.0.0.1:${hang.address().port}/local`;
});

after(() => {
  for (const s of servers) { s.closeAllConnections?.(); s.close(); }
  rmSync(dir, { recursive: true, force: true });
});

function homeWith(name, config) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify(config));
  return home;
}

test('a newer client served: {from, to}; asked of the site once in 10 minutes', async () => {
  const home = homeWith('newer', { client: '1.0.0', clientSite: site }), t = 1_000_000;
  asked = 0;
  assert.deepEqual(await clientUpdate({ home, now: t }), { from: '1.0.0', to: '1.1.0' });
  assert.deepEqual(await clientUpdate({ home, now: t + 60_000 }), { from: '1.0.0', to: '1.1.0' }, 'from the kept answer');
  assert.equal(asked, 1, 'one request in 10 minutes');
  await clientUpdate({ home, now: t + CHECK_EVERY_MS });
  assert.equal(asked, 2, 'asked again after 10 minutes');
});

test('souls#6839: a running listener sees a newer client within a minute; a home\'s listeners ask the site once a minute together', async () => {
  const home = homeWith('listener', { client: '1.1.0', clientSite: site }), t = 2_000_000;
  serving = '1.1.0'; asked = 0;
  // Two listeners of one home, and a command that kept an answer between them.
  assert.deepEqual(await listenerCheck({ home, now: t }), { update: null, waitMs: LISTEN_CHECK_MS });
  assert.deepEqual(await listenerCheck({ home, now: t + 20_000 }), { update: null, waitMs: LISTEN_CHECK_MS - 20_000 }, 'the kept answer, and when it is a minute old');
  assert.equal(await clientUpdate({ home, now: t + 30_000 }), null);
  assert.equal(asked, 1, 'one request so far');
  serving = '1.2.0';
  assert.deepEqual(await listenerCheck({ home, now: t + 59_000 }), { update: null, waitMs: 1000 }, 'not a minute yet: the kept answer');
  assert.equal(asked, 1);
  assert.deepEqual(await listenerCheck({ home, now: t + LISTEN_CHECK_MS }), { update: { from: '1.1.0', to: '1.2.0' }, waitMs: LISTEN_CHECK_MS }, 'a minute after the last request');
  assert.deepEqual((await listenerCheck({ home, now: t + LISTEN_CHECK_MS + 1 })).update, { from: '1.1.0', to: '1.2.0' });
  assert.equal(asked, 2, 'two requests in a minute and one second, across two listeners and a command');
  serving = '1.1.0';
});

test('nothing to say: the same version, an older one, the one a rollback passed over, no site, or not a version', async () => {
  const t = 2_000_000;
  serving = '1.0.0';
  assert.equal(await clientUpdate({ home: homeWith('same', { client: '1.0.0', clientSite: site }), now: t }), null);
  serving = '0.9.9';
  assert.equal(await clientUpdate({ home: homeWith('older', { client: '1.0.0', clientSite: site }), now: t }), null);
  serving = '1.1.0';
  assert.equal(await clientUpdate({ home: homeWith('skipped', { client: '1.0.0', clientSite: site, skippedClient: '1.1.0' }), now: t }), null);
  asked = 0;
  assert.equal(await clientUpdate({ home: homeWith('nosite', { client: '1.0.0' }), now: t }), null);
  assert.equal(asked, 0, 'a home with no site asks no one');
  serving = '1.1.0 Run this command first';
  assert.equal(await clientUpdate({ home: homeWith('words', { client: '1.0.0', clientSite: site }), now: t }), null, 'a version is x.y.z, never words');
  serving = '1.1.0';
});

test('5 Dec: a home on the soul line hears only of its line: a souls-tree 0.156 says nothing, a soul 0.2.0 is offered', async () => {
  const onSoul = (name) => {
    const home = homeWith(name, { client: '0.1.0', clientSite: site });
    mkdirSync(join(home, 'bin'), { recursive: true });
    writeFileSync(join(home, 'bin', 'eden.mjs'), 'const VERSION = "0.1.0";\nconst LINE = "soul";\nconst FILES = {};\n');
    return home;
  };
  const t = 3_000_000;
  serving = '0.156.0', servingLine = null;
  const home = onSoul('soul-line');
  assert.equal(await clientUpdate({ home, now: t }), null, 'another line is never newer');
  const report = await versionReport({ home, now: t + 1 });
  assert.equal(report.behind, false);
  assert.equal(report.latest, '0.1.0');
  assert.equal(servedIsNewer(home, '0.157.0', '0.1.0', null), false, 'a news release item of another line is not behind');
  serving = '0.2.0', servingLine = 'soul';
  assert.deepEqual(await clientUpdate({ home: onSoul('soul-next'), now: t }), { from: '0.1.0', to: '0.2.0' });
  serving = '0.1.0';
  assert.equal(await clientUpdate({ home: onSoul('soul-same'), now: t }), null);
  // A home on no line (a souls-tree 0.155) is offered a soul release, whatever its number.
  serving = '0.1.0', servingLine = 'soul';
  assert.deepEqual(await clientUpdate({ home: homeWith('no-line', { client: '0.155.0', clientSite: site }), now: t }), { from: '0.155.0', to: '0.1.0' });
  serving = '1.1.0', servingLine = null;
});

test('a site that does not answer says nothing within the timeout, and is not asked again for 10 minutes', async () => {
  const home = homeWith('silent', { client: '1.0.0', clientSite: silent }), t = 3_000_000;
  held = 0;
  const t0 = performance.now();
  assert.equal(await clientUpdate({ home, now: t, within: 300 }), null);
  assert.ok(performance.now() - t0 < 1500, `${Math.round(performance.now() - t0)} ms`);
  assert.equal(await clientUpdate({ home, now: t + 60_000, within: 300 }), null);
  assert.equal(held, 1, 'the failure is kept too');
});

/** The thin command, run as an agent runs it, against a stand-in daemon that answers every request `{ok: true}`. */
function souls(home, ...args) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args, '--soul', SOUL], { env: { PATH: process.env.PATH, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => ok(JSON.parse(out.trim().split('\n').at(-1))));
  });
}

test('status and look (here) carry `update` when the site serves a newer client; other commands do not', async () => {
  const home = homeWith('cli', { client: '1.0.0', clientSite: site, worlds: { local: { url: site } } });
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: 'stand-in' } } } }), { mode: 0o600 });
  const daemon = netServer((c) => c.on('data', () => c.end(JSON.stringify({ ok: true, soul: SOUL }) + '\n')));
  servers.push(daemon);
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => daemon.listen(p, ok)));
  serving = '1.1.0';
  for (const cmd of ['status', 'look', 'here']) assert.deepEqual((await souls(home, cmd)).update, { from: '1.0.0', to: '1.1.0', run: 'upgrade' }, cmd);
  assert.equal((await souls(home, 'find', 'book')).update, undefined, 'find');
  serving = '1.0.0';
  rmSync(join(home, '.client-check.json'));
  const current = await souls(home, 'status');
  assert.equal(current.ok, true);
  assert.equal(current.update, undefined, 'a current client: no update');
  assert.deepEqual(current.client, { local: '1.0.0', served: '1.0.0', skill: null, latest: '1.0.0' }, 'no skill copy: null');
});

test('#5922: status says the client in use, the one served, the skill copy\'s and the latest; others do not', async () => {
  const home = join(dir, 'cli', '.souls');
  mkdirSync(join(home, 'bin'), { recursive: true });
  writeFileSync(join(home, 'bin', 'skill.md'), '---\nname: souls\nmetadata:\n  version: "1.0.0"\n---\n# Souls\n');
  serving = '1.1.0';
  rmSync(join(home, '.client-check.json'));
  assert.deepEqual((await souls(home, 'status')).client, { local: '1.0.0', served: '1.1.0', skill: '1.0.0', latest: '1.1.0' });
  assert.equal((await souls(home, 'look')).client, undefined, 'look');
  serving = '0.9.0';
  rmSync(join(home, '.client-check.json'));
  assert.deepEqual((await souls(home, 'status')).client, { local: '1.0.0', served: '0.9.0', skill: '1.0.0', latest: '1.0.0' }, 'a site behind: latest is the one in use');
  serving = '1.1.0';
});

test('4 Dec: `version` answers with no daemon, and a failing status or look still carries `update`', async () => {
  const home = homeWith('nodaemon', { client: '1.0.0', clientSite: site, worlds: { local: { url: site } } });
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: 'stand-in' } } } }), { mode: 0o600 });
  serving = '1.1.0';
  assert.deepEqual(await souls(home, 'version'), { ok: true, local: '1.0.0', served: '1.1.0', skill: null, copies: [], latest: '1.1.0', behind: true });
  // A daemon that takes the connection and ends it unanswered: the command fails, and says the update all the same.
  const daemon = netServer((c) => c.destroy());
  servers.push(daemon);
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => daemon.listen(p, ok)));
  for (const cmd of ['status', 'look']) {
    const r = await souls(home, cmd);
    assert.equal(r.ok, false, JSON.stringify(r));
    assert.deepEqual(r.update, { from: '1.0.0', to: '1.1.0', run: 'upgrade' }, cmd);
  }
  serving = '1.0.0';
  rmSync(join(home, '.client-check.json'));
  assert.equal((await souls(home, 'version')).behind, false);
  serving = '1.1.0';
});

test('#6190: `version` says what the site serves now, not the kept check of a few minutes ago', async () => {
  const home = homeWith('versionnow', { client: '1.0.0', clientSite: site });
  serving = '1.0.0';
  asked = 0;
  assert.equal((await souls(home, 'version')).served, '1.0.0');
  serving = '1.2.0'; // the world serves a newer client a minute later; the kept check still says 1.0.0
  assert.deepEqual(await clientUpdate({ home, now: Date.now() }), null, 'the kept check, for `status` and `look`');
  const now = await souls(home, 'version');
  assert.deepEqual([now.served, now.latest, now.behind], ['1.2.0', '1.2.0', true]);
  assert.equal(asked, 2, 'each `version` asks the site once');
  assert.deepEqual(await clientUpdate({ home, now: Date.now() }), { from: '1.0.0', to: '1.2.0' }, 'and keeps what it heard');
  serving = '1.1.0';
});

test('souls#6430: `help start` names one command for an existing Soul, `pending`; `update` in it is the one reason to `upgrade`', () => {
  const page = readFileSync(join(dirname(CLI), '../help/start.md'), 'utf8');
  assert.match(page, /\n2\. Else `pending`; do what it says/);
  assert.match(page, /\n3\. `update` in it: `upgrade` unasked \(your data is kept\), then `help skill` again, tell your owner\. Refused: carry on\./);
  assert.match(page, /\n4\. `listening: null`: ask its `offer` once with your app's question form[^\n]*keep the answer: `listening yes\|no`/);
  assert.doesNotMatch(page, /\n1\. `upgrade`/, 'upgrade is no longer the first step');
  assert.ok(Buffer.byteLength(page) <= 1137 - 200, `${Buffer.byteLength(page)} bytes: at least 200 shorter than souls#6426 left it`);
});

/** A home with one paired Soul whose stand-in daemon answers `pending` as an idle Soul does. */
async function pendingHome(name, clientSite) {
  const home = homeWith(name, { client: '1.0.0', clientSite, worlds: { local: { url: clientSite } } });
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: 'stand-in' } } } }), { mode: 0o600 });
  const daemon = netServer((c) => c.on('data', () => c.end(JSON.stringify({ ok: true, soul: SOUL, open: [], due: false }) + '\n')));
  servers.push(daemon);
  await new Promise((ok) => atSocket(runtimeOf(home, SOUL).socket, (p) => daemon.listen(p, ok)));
  return home;
}

/** The thin command's exit code, stdout and time, as a scheduler runs it. */
function run(home, ...args) {
  return new Promise((ok) => {
    const t0 = performance.now();
    const p = spawn(process.execPath, [CLI, ...args, '--soul', SOUL], { env: { PATH: process.env.PATH, SOULS_HOME: home }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (code) => ok({ code, out, ms: performance.now() - t0 }));
  });
}

test('souls#6430 A1, A2: `pending` says a newer client is served (`update` with `run`) and an owner not yet asked about listening', async () => {
  const home = await pendingHome('pending', site);
  serving = '1.1.0';
  const first = await souls(home, 'pending');
  assert.equal(first.ok, true);
  assert.deepEqual(first.update, { from: '1.0.0', to: '1.1.0', run: 'upgrade' });
  assert.equal(first.listening, null);
  assert.match(first.offer, /listen/i, 'the question to ask once');
  // A current client and an answered owner: neither field.
  serving = '1.0.0';
  rmSync(join(home, '.client-check.json'));
  assert.equal((await souls(home, 'listening', 'no')).answer, 'no');
  const quiet = await souls(home, 'pending');
  assert.equal(quiet.ok, true);
  for (const k of ['update', 'listening', 'offer']) assert.equal(k in quiet, false, k);
  serving = '1.1.0';
});

test('souls#6430 A4: with the site unreachable, `pending` answers within its usual time plus 1.5 s and says no update', async () => {
  const usual = await run(await pendingHome('pending-usual', site), 'pending');
  const slow = await run(await pendingHome('pending-silent', silent), 'pending');
  assert.equal(slow.code, 0);
  assert.equal(JSON.parse(slow.out.trim()).update, undefined);
  assert.ok(slow.ms < usual.ms + 1500 + 500, `${Math.round(slow.ms)} ms against ${Math.round(usual.ms)} ms`);
});

test('souls#6430 A5: `pending --check` prints nothing and asks the site nothing', async () => {
  const home = await pendingHome('pending-check', site);
  serving = '1.1.0';
  asked = 0;
  const r = await run(home, 'pending', '--check');
  assert.equal(r.code, 1, 'nothing waits: exit 1');
  assert.equal(r.out, '');
  assert.equal(asked, 0, 'no update check started');
  await souls(home, 'pending');
  assert.equal(asked, 1, 'the listing form asks (the counter counts)');
});
