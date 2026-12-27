// #6345: the directory hands a pairing's token over once, so the client keeps it on disk before any other network call.
// Against a stand-in directory and gateway (no world program): a start stopped right after the poll still leaves a
// paired Soul; the later fetches may fail without losing the pairing; a directory's non-JSON reply is refused by its
// status; two processes writing one world's kinds at once both end well.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { worldsOf } from '../home/home.mjs';
import { pair } from './pair.mjs';
import { firstStartOwed, startWait } from './here.mjs';
import { assertMode } from '../../tools/lib/mode.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const CLI = resolve(here, '../cli/souls.mjs');
const dir = mkdtempSync(join(tmpdir(), 'souls-kept-'));
after(() => removeDir(dir));
const grant = `soul-${'ab'.repeat(16)}-0`, id = `s_${'ab'.repeat(16)}-0`;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * A directory, and the world's gateway on the same port. The poll answers `state.answer` and hands the token over once
 * (every later poll is refused `delivered`, as directoryd does); `state.later` is what the history address, the world's
 * name, the kinds and the profile get: 'hang' (no answer), or a status.
 */
async function standIn({ later = 'hang', request } = {}) {
  const state = { answer: 'pending', polls: 0, delivered: null, later, asked: [] };
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (req.url === '/v1/pair/request') {
        if (request) return request(res);
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'http://127.0.0.1/pair?code=1', interval: 1 }));
      }
      if (req.url === '/v1/pair/poll') {
        state.polls++;
        res.setHeader('content-type', 'application/json');
        if (state.answer === 'pending') return res.end(JSON.stringify({ pending: 'authorization_pending' }));
        if (state.delivered) return res.end(JSON.stringify({ refused: 'delivered' }));
        state.delivered = Date.now();
        return res.end(JSON.stringify({ token: `${grant}.${'cd'.repeat(32)}`, grant }));
      }
      if (state.delivered) state.asked.push(req.url); // what the client asks once the token is handed over
      if (state.later === 'hang') return; // the history address, the world's name, the kinds, the profile
      res.writeHead(state.later, { 'content-type': 'text/html' }).end('<html>Bad gateway</html>');
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  after(() => { server.closeAllConnections(); server.close(); });
  const port = server.address().port;
  return { state, port, directory: `http://127.0.0.1:${port}`, gateway: `ws://127.0.0.1:${port}/v2/ws`, url: `http://127.0.0.1:${port}/w?gateway=ws://127.0.0.1:${port}/v2/ws` };
}

function cli(home, args) {
  const p = spawn(process.execPath, [CLI, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, ...(process.env.SOULS_REPLICA_PKG ? { SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (status, signal) => ok({ status, signal, lines: out.trim().split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)), err })));
  return { p, done };
}

test('A1, A2: a start stopped once the poll handed the token over and the next fetch went out leaves the Soul paired, and the next start starts it', async () => {
  const d = await standIn(), home = join(dir, 'stopped', '.souls');
  assert.equal((await cli(home, ['pair', d.url, '--name', 'Fern']).done).status, 0);
  d.state.answer = 'approved';
  const waiting = cli(home, ['start', '--within', '30']);
  // Stopped at the first fetch after the poll (the history address, the name, the kinds or the profile): the client
  // keeps the token before any of them, so by then it is on disk. (A fixed 200 ms after the poll was, on a busy runner,
  // sometimes before the client had read the poll's answer at all.)
  for (const until = Date.now() + 20_000; d.state.asked.length === 0 && Date.now() < until;) await sleep(10);
  assert.ok(d.state.delivered, 'the token was handed over');
  assert.ok(d.state.asked.length > 0, 'a fetch after the poll went out');
  waiting.p.kill('SIGKILL'); // the history address, the name, the kinds and the profile have not answered
  assert.equal((await waiting.done).signal, 'SIGKILL');

  assert.deepEqual(worldsOf(home, id), ['w'], 'the token is kept for the world');
  assertMode(join(home, 'credentials.json'), 0o600);
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.deepEqual([config.worlds.w.url, config.worlds.w.gateway, config.souls[id].name], [d.directory, d.gateway, 'Fern']);
  assert.ok(!existsSync(join(home, 'pairing.json')), 'the request is done with');

  // The next start polls nothing: the Soul is paired, and its client starts (or, with no library built, says it did not).
  d.state.later = 503;
  const next = await cli(home, ['start']).done;
  const last = next.lines.at(-1);
  assert.equal(d.state.polls, 1, 'no second poll');
  assert.ok(['started', 'not-started'].includes(last.step), JSON.stringify(last));
  assert.equal(last.soul, id);
  if (last.step === 'started') assert.equal((await cli(home, ['quit']).done).status, 0);
});

test('A1: the history address, the world\'s name and the kinds all fail, and the pairing still answers with each failure named', async () => {
  const d = await standIn({ later: 500 }), home = join(dir, 'failed', '.souls');
  d.state.answer = 'approved';
  const out = await pair({ home, directory: d.directory, world: 'w', gateway: d.gateway, device: 'd', label: 'l', name: 'Fern', unit: 1, sleep: async () => {} });
  assert.equal(out.soul, id);
  assert.deepEqual([out.history, out.worldName, out.entries, out.named], [{ failed: 'history-500' }, { failed: 'world-name-500' }, { failed: 'entries-500' }, { failed: 'profile-unreachable' }]);
  assert.deepEqual(worldsOf(home, id), ['w']);
  const config = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.deepEqual(config.worlds.w, { url: d.directory, gateway: d.gateway });
});

test('A3: a directory that answers 502 with an HTML page is refused directory-answer, naming the status', async () => {
  const d = await standIn({ request: (res) => res.writeHead(502, { 'content-type': 'text/html' }).end('<html><body>Bad gateway</body></html>') });
  await assert.rejects(pair({ home: join(dir, 'html', '.souls'), directory: d.directory, world: 'w', gateway: d.gateway, device: 'd', label: 'l' }),
    (e) => e.code === 'directory-answer' && e.status === 502 && /answered 502/.test(e.message));
});

test('soulsimulation#8639: a directory that is not reached is said with the reason of the failed connection, not only "fetch failed"', async () => {
  const gone = createServer();
  await new Promise((ok) => gone.listen(0, '127.0.0.1', ok));
  const directory = `http://127.0.0.1:${gone.address().port}`;
  await new Promise((ok) => gone.close(ok));
  await assert.rejects(pair({ home: join(dir, 'gone', '.souls'), directory, world: 'w', gateway: 'ws://127.0.0.1:1/v2/ws', device: 'd', label: 'l' }), { message: `no connection to ${new URL(directory).host} after two tries (ECONNREFUSED); check your connection, then run it again` });
});

test('soulsimulation#8639: a pairing asked right after work that held this process does not go out on a connection the site has closed meanwhile', async () => {
  // as an install does: files fetched from the site, then long work of its own (unpacking) while the site lets the idle connection go
  // a process of its own: its loop goes on while this one is held
  const child = spawn(process.execPath, ['-e', `
    const { createServer } = require('node:http');
    const s = createServer((req, res) => { req.resume(); req.on('end', () => { if (req.url === '/file') setTimeout(() => req.socket.resetAndDestroy(), 300); res.end(JSON.stringify(req.url === '/v1/pair/request' ? { code: 'BCDF-GHJK', link: 'x', interval: 1 } : req.url === '/v1/pair/poll' ? { refused: 'declined' } : {})); }); });
    s.listen(0, '127.0.0.1', () => console.log(s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((ok) => child.stdout.once('data', (d) => ok(Number(String(d))))), directory = `http://127.0.0.1:${port}`;
    await (await fetch(`${directory}/file`)).text();
    await sleep(50);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    await assert.rejects(pair({ home: join(dir, 'held', '.souls'), directory, world: 'w', gateway: 'ws://127.0.0.1:1/v2/ws', device: 'd', label: 'l', unit: 1 }), { code: 'declined' });
  } finally { child.kill(); }
});

test('a poll that meets a proxy\'s error page refuses nothing: the wait goes on to the next poll', async () => {
  let polls = 0;
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'x', interval: 1 }));
      if (req.url === '/v1/pair/poll' && ++polls === 1) return res.writeHead(502).end('<html>Bad gateway</html>');
      if (req.url === '/v1/pair/poll') return res.end(JSON.stringify({ refused: 'declined' }));
      res.writeHead(404).end();
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    await assert.rejects(pair({ home: join(dir, 'proxy', '.souls'), directory: `http://127.0.0.1:${server.address().port}`, world: 'w', gateway: 'ws://127.0.0.1:1/v2/ws', device: 'd', label: 'l', unit: 1, sleep: async () => {} }), { code: 'declined' });
  } finally { server.close(); }
  assert.equal(polls, 2);
});

test('a start whose poll is refused delivered, while the home kept that world\'s token since the request, answers approved', async () => {
  const d = await standIn(), home = join(dir, 'delivered', '.souls');
  d.state.answer = 'approved';
  d.state.delivered = Date.now(); // handed over to a start that was stopped before it removed the request
  mkdirSync(home, { recursive: true });
  const asked = Date.now() - 1000;
  writeFileSync(join(home, 'pairing.json'), JSON.stringify({ directory: d.directory, world: 'w', gateway: d.gateway, label: 'l', name: 'Fern', secret: 'ab'.repeat(32), link: 'x', code: 'BCDF-GHJK', interval: 1, polled: asked, asked, pid: null }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { w: { token: `${grant}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const out = await startWait({ home, within: 10, unit: 1 });
  assert.deepEqual([out.exit, out.step, out.soul, out.name], [0, 'approved', id, 'Fern'], JSON.stringify(out));
  assert.ok(!existsSync(join(home, 'pairing.json')));
});

test('A4: two processes writing the kinds of one world at once both end without an error', async () => {
  const list = Array.from({ length: 400 }, (_, i) => ({ format: 'souls-entry/1', kind: `eden:thing-${i}`, owner: 'thing', forms: { use: { n: i } } }));
  list.push({ format: 'souls-activities/1', activities: [{ name: 'dance' }] });
  const waiting = [];
  const server = createServer((req, res) => {
    // Both are answered together, so their writes overlap.
    waiting.push(res);
    if (waiting.length === 2) for (const r of waiting) r.writeHead(200, { 'content-type': 'application/json', etag: '"one"' }).end(JSON.stringify(list));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const home = join(dir, 'two-writers'), gateway = `ws://127.0.0.1:${server.address().port}/v2/ws`;
  mkdirSync(home);
  const script = `import { refreshEntries } from ${JSON.stringify(pathToFileURL(resolve(here, 'pair.mjs')).href)};
    await refreshEntries({ home: ${JSON.stringify(home)}, world: 'eden', gateway: ${JSON.stringify(gateway)}, token: 't' });`;
  const writer = () => new Promise((ok) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (status) => ok({ status, err }));
  });
  try {
    const both = await Promise.all([writer(), writer()]);
    assert.deepEqual(both.map((r) => r.status), [0, 0], both.map((r) => r.err).join('\n'));
  } finally { server.close(); }
  const files = readdirSync(join(home, 'kinds', 'eden'));
  assert.equal([...files, ...readdirSync(join(home, 'kinds'))].filter((f) => f.endsWith('.tmp')).length, 0, 'no temporary file is left');
  assert.equal(files.filter((f) => /^eden\.thing-\d+\.json$/.test(f)).length, 400);
});

test('souls#6726: stopped at each point after the token is kept, the next pair --wait is owed the first start, once', () => {
  // The order the client writes in: the token (credentials.json), then the approval in the log, then the request removed.
  const states = { 'token only': [false, true], 'token and approval': [true, true], 'all three': [true, false] };
  for (const [name, [logged, waiting]] of Object.entries(states)) {
    const home = join(dir, 'owed', name.replaceAll(' ', '-'));
    mkdirSync(home, { recursive: true });
    const asked = Date.now() - 1000;
    writeFileSync(join(home, 'pairing.log'), JSON.stringify({ ok: true, step: 'approve', code: 'BCDF-GHJK' }) + '\n' +
      (logged ? JSON.stringify({ ok: true, soul: id, name: 'Fern' }) + '\n' : ''));
    if (waiting) writeFileSync(join(home, 'pairing.json'), JSON.stringify({ world: 'w', directory: 'http://127.0.0.1', secret: 's', code: 'BCDF-GHJK', name: 'Fern', asked }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { w: { token: 't' } } } }));
    assert.equal(firstStartOwed(home, id), true, name);
    assert.equal(existsSync(join(home, 'pairing.json')), false, `${name}: the request is done with`);
    const approvals = readFileSync(join(home, 'pairing.log'), 'utf8').split('\n').filter((l) => l.includes(`"soul":"${id}"`));
    assert.equal(approvals.length, 1, `${name}: one approval in the log`);
    writeFileSync(join(home, 'pairing.log'), JSON.stringify({ ok: true, step: 'started', soul: id }) + '\n', { flag: 'a' });
    assert.equal(firstStartOwed(home, id), false, `${name}: given once`);
  }
});
