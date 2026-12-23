// soulsimulation/soulsimulation#8639: every request to a site, a directory, a gateway or a history goes out after this process has read what
// came while work of its own held it, so none goes out on a connection the other side has closed meanwhile. Each
// caller is run as it is, against a server in a process of its own that drops the idle connection while this one is held.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { Readable } from 'node:stream';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, deflateSync, gzipSync } from 'node:zlib';
import { addressOf } from '../account/account.mjs';
import { getter } from '../history/day.mjs';
import { chatSignIn } from '../mcp/oauth.mjs';
import { fetchFresh } from './fetch.mjs';
import { historyOf, pairAddress, worldNameOf } from '../pair/address.mjs';
import { pair, refreshEntries, refreshKindsText } from '../pair/pair.mjs';
import { endpointsOf } from '../upgrade/upgrade.mjs';
import { servedBy } from '../upgrade/served.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-8639-')), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let site;
/** The site, in a process of its own: a new one for each case, so that no case has another's connection. */
async function siteFor(t) {
  const child = spawn(process.execPath, ['-e', `
    const bootstrap = { world: 'w', directory: '/', gateway: '/w/w/v2/ws', history: '/history/' };
    const answers = { '/w/w/v1/bootstrap': bootstrap, '/v1/config': { soulClient: { version: '1.0.0' } }, '/w/w/v1/config': { worldName: 'A world' }, '/w/w/v2/entries': [], '/w/w/v2/kinds': {}, '/v1/pair/request': { code: 'ABCD-EFGH', link: '/pair?code=ABCD-EFGH' } };
    const came = []; // each request's connection, by its port
    const s = require('node:http').createServer((req, res) => {
      req.resume();
      req.on('end', () => {
        if (req.url === '/file') setTimeout(() => req.socket.resetAndDestroy(), 200);
        if (req.url === '/came') return res.end(JSON.stringify(came));
        came.push(req.socket.remotePort);
        res.end(JSON.stringify(answers[req.url] ?? {}));
      });
    });
    s.listen(0, '127.0.0.1', () => console.log(s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: TEST_HOME } });
  t.after(() => child.kill());
  site = `http://127.0.0.1:${await new Promise((ok) => child.stdout.once('data', (d) => ok(Number(String(d)))))}`;
}
after(() => removeDir(dir));

/** A file is fetched, then this process is held while the site drops the connection it came on. */
async function held() {
  await (await fetch(`${site}/file`)).text();
  await sleep(50);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
}
const at = () => ({ world: 'w', gateway: `${site.replace('http', 'ws')}/w/w/v2/ws` });
/** A chat app's sign-in, asked without a server of its own: a request on one would turn the loop before the directory is asked. */
const signIn = chatSignIn({ root: dir, directoryOf: () => site ?? 'http://dir.invalid', originOf: () => 'http://o.test' });
async function signInAsked(method, step, body = '') {
  const said = {}, req = Object.assign(Readable.from([Buffer.from(body)]), { method, url: `/w/w/oauth/${step}`, headers: { 'content-type': 'application/json' } });
  await signIn.handle(req, { writeHead: (status) => { said.status = status; }, end: (text) => { said.text = text; } }, req.url.split('?')[0]);
  return said;
}
const app = JSON.parse((await signInAsked('POST', 'register', JSON.stringify({ redirect_uris: ['https://app.example/cb'] }))).text).client_id;
const wanted = new URLSearchParams({ response_type: 'code', client_id: app, redirect_uri: 'https://app.example/cb', code_challenge: 'c'.repeat(43), code_challenge_method: 'S256' });
const callers = [
  ['the world\'s bootstrap, the first request after an install', () => pairAddress(`${site}/w/w`), (a) => a.world === 'w'],
  ['the address an account\'s command names', () => addressOf(`${site}/w/w`), (a) => a.world === 'w'],
  ['the address of a former Soul\'s world', () => endpointsOf(`${site}/w/w`), Boolean],
  ['what the site serves', () => servedBy(site), (c) => c.version === '1.0.0'],
  ['the world\'s name', () => worldNameOf(site, 'w'), (n) => n === 'A world'],
  ['the history\'s address', () => historyOf({ ...at(), directory: site }), (h) => h === `${site}/history/`],
  ['the world\'s entries', () => refreshEntries({ home: join(dir, 'entries'), token: 't', ...at() }), (e) => e.entries === 0],
  ['the world\'s kinds', () => refreshKindsText({ home: join(dir, 'kinds'), token: 't', ...at() }), (k) => k.changed === true],
  ['a chat app\'s sign-in', () => signInAsked('GET', `authorize?${wanted}`), (r) => r.status === 303],
  ['a file of the history', () => getter(`${site}/history/`)('day.json'), (b) => b.length > 0],
];
for (const [what, ask, good] of callers) {
  test(`${what} is asked on a new connection when the old one was closed while this process was held`, async (t) => {
    await siteFor(t);
    await held();
    const got = await ask();
    assert.ok(good(got), JSON.stringify(got));
  });
}

// A connection the site closes just as a request goes out on it is not seen to be closed by reading first, and fetch
// offers an idle one for longer than it says after a hold (`fetch.mjs`). So none is left: a request never finds another's.
// The history's files alone share one: many small ones are read at once.
for (const [what, ask] of callers) {
  const history = what === 'a file of the history';
  test(`${what}, asked twice, comes on ${history ? 'one connection' : 'a connection of its own each time'}`, async (t) => {
    await siteFor(t);
    for (let k = 0; k < 2; k++) await ask();
    const came = await (await fetch(`${site}/came`)).json();
    assert.ok(came.length >= (history ? 2 : 1), JSON.stringify(came));
    assert.equal(new Set(came).size, history ? 1 : came.length, JSON.stringify(came));
  });
}

// Node's fetch, asked with `connection: close`, ends the whole process with `assert(!this.paused)` when the other side
// closes behind a large answer it has paused (nodejs/undici#5360). Seen on Node 22.23.5 and 24.22.3; not on 22.18.0,
// 25.9.0 and 26.13.1, where this test proves nothing: there the second half alone says something.
test('a large answer whose connection closes behind it, read late or never, does not end the process', async () => {
  const run = (how) => new Promise((ok) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', `
      import { createServer } from 'node:net';
      import { fetchFresh } from ${JSON.stringify(new URL('./fetch.mjs', import.meta.url).href)};
      const body = Buffer.alloc(65536, 97);
      const s = createServer((c) => { c.on('error', () => {}); c.once('data', () => { c.write('HTTP/1.1 200 OK\\r\\ncontent-length: 65536\\r\\nconnection: close\\r\\n\\r\\n'); c.write(body); c.end(); }); });
      await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
      const url = 'http://127.0.0.1:' + s.address().port + '/', ask = ${how};
      const never = await ask(url), late = await ask(url);
      await new Promise((ok) => setTimeout(ok, 100));
      console.log('alive', never.status, (await late.arrayBuffer()).byteLength);
      process.exit(0);`], { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => ok({ code, out }));
  });
  const [major, minor] = process.versions.node.split('.').map(Number);
  if ((major === 22 && minor === 23) || (major === 24 && minor === 22)) {
    const nodes = await run("(u) => fetch(u, { headers: { connection: 'close' } })");
    assert.match(nodes.out, /this\.paused/, 'the fault this is here for');
    assert.notEqual(nodes.code, 0);
  }
  const ours = await run('fetchFresh');
  assert.deepEqual([ours.code, ours.out.trim()], [0, 'alive 200 65536']);
});

/** A server of this process's, whose `answer(req, res, body)` is given each request with its body read. */
async function serving(t, answer) {
  const came = [], server = createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => { came.push({ method: req.method, url: req.url, headers: req.headers, body }); answer(req, res, body); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { came, base: `http://127.0.0.1:${server.address().port}` };
}

test('a redirect is followed, refused or handed over as fetch does; a login never goes on to another origin', async (t) => {
  const other = await serving(t, (req, res) => res.end('other'));
  const s = await serving(t, (req, res) => {
    const to = { '/a': '/b', '/away': `${other.base}/x`, '/round': '/round' }[req.url.split('?')[0]], status = Number(new URL(req.url, 'http://x').searchParams.get('s') ?? 302);
    if (to) { res.writeHead(status, { location: to }); return res.end(); }
    res.end(`${req.method} ${req.headers['content-type'] ?? '-'}`);
  });
  const post = { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: '{}' };
  for (const ask of [fetch, fetchFresh]) { // Node's own is the measure
    s.came.length = other.came.length = 0;
    assert.equal(await (await ask(`${s.base}/a`)).text(), 'GET -');
    assert.equal(await (await ask(`${s.base}/a`, post)).text(), 'GET -');
    assert.equal(await (await ask(`${s.base}/a?s=307`, post)).text(), 'POST application/json');
    assert.equal(s.came.at(-1).body, '{}');
    assert.equal(await (await ask(`${s.base}/away`, post)).text(), 'other');
    assert.equal(other.came[0].headers.authorization, undefined);
    assert.deepEqual([(await ask(`${s.base}/a`, { redirect: 'manual' })).status, (await ask(`${s.base}/a`, { redirect: 'manual' })).headers.get('location')], [302, '/b']);
    await assert.rejects(ask(`${s.base}/a`, { redirect: 'error' }), { name: 'TypeError', message: 'fetch failed' });
    await assert.rejects(ask(`${s.base}/round`), (e) => e.cause?.message === 'redirect count exceeded');
  }
});

test('a packed answer is asked for and unpacked; an answer with no body has none', async (t) => {
  const text = JSON.stringify({ long: 'x'.repeat(200_000) });
  const packed = new Map([['gzip', gzipSync(text)], ['deflate', deflateSync(text)], ['br', brotliCompressSync(text)], ['new-one', Buffer.from('?')]]);
  const s = await serving(t, (req, res) => {
    const how = req.url.slice(1);
    if (how === '304' || how === '204') { res.writeHead(Number(how), { etag: '"a"' }); return res.end(); }
    for (const [name, bytes] of packed) if (how === name) { res.writeHead(200, { 'content-encoding': name }); return res.end(bytes); }
    res.end(text);
  });
  for (const how of ['gzip', 'deflate', 'br', 'plain']) assert.equal(await (await fetchFresh(`${s.base}/${how}`)).text(), text, how);
  assert.equal(s.came[0].headers['accept-encoding'], 'gzip, deflate, br');
  for (const status of [304, 204]) {
    const r = await fetchFresh(`${s.base}/${status}`, { headers: { 'if-none-match': '"a"' } });
    assert.deepEqual([r.status, r.headers.get('etag'), await r.text()], [status, '"a"', '']);
  }
  assert.equal((await fetchFresh(`${s.base}/plain`, {}, { most: 1000 })).headers.get('content-encoding'), null);
  assert.equal((await (await fetchFresh(`${s.base}/plain`, {}, { most: 1000 })).arrayBuffer()).byteLength, 1001, 'cut one byte past the most');
  assert.equal(s.came.at(-1).headers['accept-encoding'], 'identity');
  // A site that packs all the same: never more in memory than the most, however little came.
  for (const how of ['gzip', 'deflate', 'br']) {
    assert.ok(packed.get(how).length < 1000);
    await assert.rejects(fetchFresh(`${s.base}/${how}`, {}, { most: 1000 }), (e) => e.message === 'fetch failed' && e.cause?.code === 'ERR_BUFFER_TOO_LARGE', how);
    assert.equal(await (await fetchFresh(`${s.base}/${how}`, {}, { most: text.length })).text(), text, `${how}, within the most`);
  }
  await assert.rejects(fetchFresh(`${s.base}/new-one`), (e) => e.message === 'fetch failed' && /packed in a way/.test(e.cause?.message));
});

test('an address with a name or a password in it is refused before anything is sent, as fetch does, and not repeated', async (t) => {
  const s = await serving(t, (req, res) => { if (req.url === '/on') res.writeHead(302, { location: `${s.base.replace('//', '//name:word@')}/x` }); res.end(); });
  for (const who of ['name:word@', 'name@', ':word@']) {
    const url = `${s.base.replace('//', `//${who}`)}/x`;
    await assert.rejects(fetch(url), TypeError);
    await assert.rejects(fetchFresh(url), (e) => e instanceof TypeError && !/word/.test(`${e.message} ${e.cause?.message.replace('password', '')}`));
  }
  assert.equal(s.came.length, 0);
  await assert.rejects(fetchFresh(`${s.base}/on`), { message: 'fetch failed' });
  assert.deepEqual(s.came.map((c) => c.url), ['/on']);
});

test('a time limit ends a request that is not answered and one whose answer stops half way; a cut answer is a failure', async (t) => {
  const s = await serving(t, (req, res) => {
    if (req.url === '/none') return;
    res.writeHead(200, { 'content-length': 1000 }); res.write('x'.repeat(400));
    if (req.url === '/cut') setTimeout(() => res.destroy(), 20);
  });
  for (const path of ['/none', '/half']) {
    const from = Date.now();
    await assert.rejects(fetchFresh(s.base + path, { signal: AbortSignal.timeout(300) }), { name: 'TimeoutError' }, path);
    assert.ok(Date.now() - from < 5000);
  }
  await assert.rejects(fetchFresh(`${s.base}/cut`), (e) => e.message === 'fetch failed' && e.cause?.code === 'ECONNRESET');
  const own = new AbortController(); own.abort(new Error('the caller\'s own'));
  await assert.rejects(fetchFresh(`${s.base}/none`, { signal: own.signal }), { message: 'the caller\'s own' });
});

test('a proxy named in the environment is used where Node\'s own requests use it', async (t) => {
  const proxy = await serving(t, (req, res) => res.end('by the proxy'));
  const run = (env) => new Promise((ok) => {
    const p = spawn(process.execPath, ['--input-type=module', '-e', `
      import http from 'node:http';
      import { fetchFresh } from ${JSON.stringify(new URL('./fetch.mjs', import.meta.url).href)};
      const said = await fetchFresh('http://world.invalid/x').then((r) => r.text(), (e) => e.cause?.code ?? e.message);
      console.log(JSON.stringify({ can: !!http.globalAgent.options.proxyEnv, said }));`], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: TEST_HOME, HTTP_PROXY: proxy.base, ...env } });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('close', () => ok(JSON.parse(out)));
  });
  const on = await run({ NODE_USE_ENV_PROXY: '1' });
  const asked = on.can ? ['http://world.invalid/x'] : []; // Node 22.21 or newer
  assert.deepEqual(proxy.came.map((c) => c.url), asked);
  if (on.can) assert.equal(on.said, 'by the proxy');
  assert.notEqual((await run({})).said, 'by the proxy', 'not without the owner\'s word');
  assert.equal(proxy.came.length, asked.length);
});

// Every request of the client's own process goes through fetchFresh. The rest name why not.
const PLAIN = {
  'account/photo.mjs': 'a page\'s code, run by the browser', 'home/automation-page.mjs': 'a page\'s code', 'home/dashboard-app.mjs': 'a page\'s code',
  'home/log-app.mjs': 'a page\'s code', 'shoot/clip.mjs': 'a page\'s code',
  'daemon/ops-creator.mjs': 'a HEAD: no body', 'shoot/moments.mjs': 'a HEAD: no body',
  'home/cast-up.mjs': 'a local world\'s approval, a short answer', 'home/commands.mjs': 'whether the home\'s own page answers, a short answer',
  'shoot/shoot.mjs': 'a picture sent, a short answer',
};
test('every request of the client goes through fetchFresh, but for those named here', () => {
  const src = join(fileURLToPath(import.meta.url), '../..'), found = [];
  for (const f of readdirSync(src, { recursive: true }).map((n) => n.split(sep).join('/'))) {
    if (!f.endsWith('.mjs') || f.endsWith('.test.mjs') || f === 'home/fetch.mjs') continue;
    const code = readFileSync(join(src, f), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    if (/(?<![.\w'"`/-])fetch(?=\(|\s*[,;)}]|\s*$)/m.test(code)) found.push(f);
  }
  assert.deepEqual(found.sort(), Object.keys(PLAIN).sort());
});

// A request that failed is never sent again: the site may have acted on it before the connection was lost. It is told
// with the reason.
test('a request whose connection is reset is sent once, a read and a pairing alike, and the failure names the reset', async (t) => {
  const child = spawn(process.execPath, ['-e', `
    let came = 0;
    const s = require('node:http').createServer((req, res) => {
      if (req.url === '/came') return res.end(String(came));
      came++;
      req.resume().on('end', () => req.socket.resetAndDestroy());
    });
    s.listen(0, '127.0.0.1', () => console.log(s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: TEST_HOME } });
  t.after(() => child.kill());
  const directory = `http://127.0.0.1:${await new Promise((ok) => child.stdout.once('data', (d) => ok(Number(String(d)))))}`;
  const came = async () => Number(await (await fetch(`${directory}/came`)).text());
  await assert.rejects(fetchFresh(`${directory}/read`), (e) => e.cause?.code === 'ECONNRESET');
  assert.equal(await came(), 1, 'the read came once');
  await assert.rejects(pair({ home: join(dir, 'reset', '.souls'), directory, world: 'w', gateway: 'ws://127.0.0.1:1/v2/ws', device: 'd', label: 'l' }), { message: 'fetch failed (ECONNRESET)' });
  assert.equal(await came(), 2, 'the pairing came once');
});
