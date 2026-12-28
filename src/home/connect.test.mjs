// A site that is there and slow to connect, from a computer of whose two addresses for it one leads nowhere: Node gives
// each address but the last a short time, so the client said `fetch failed (ETIMEDOUT)` (release check of 25 Dec). The
// slowness is real: a server that is stopped, its queue full, takes no connection until it goes on.

import '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import dns from 'node:dns';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { removeDir } from '../../tools/lib/remove.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-connect-')), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), V4 = '127.0.0.1', V6 = '::1';
const skip = process.platform === 'win32' && 'no SIGSTOP';
const lookup = dns.lookup;
after(() => { dns.lookup = lookup; removeDir(dir); });

/** A site at one address, in a process of its own: `slow(ms)` stops it with its queue full, and lets it go on that long after the next look-up. */
async function siteAt(t, host, port = 0) {
  const child = spawn(process.execPath, ['-e', `
    const s = require('node:http').createServer((req, res) => req.resume().on('end', () => { console.log('came ' + req.method + ' ' + req.url); res.setHeader('content-type', 'application/json'); res.end('{"here":true}'); }));
    s.on('error', () => console.log('none'));
    s.listen({ host: '${host}', port: ${port}, backlog: 1 }, () => console.log('port ' + s.address().port));`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const fill = []; let said = '';
  t.after(() => { for (const s of fill) s.destroy(); child.kill('SIGKILL'); });
  child.stdout.on('data', (d) => { said += d; });
  while (!/port \d+\n|none/.test(said)) await sleep(10);
  const site = { port: Number(/port (\d+)/.exec(said)?.[1]), came: () => said.match(/came .*/g) ?? [], asked: null };
  // What it says comes by a pipe, its answer by the network: the answer may be here first.
  site.heard = async (n) => { for (let k = 0; k < 300 && site.came().length < n; k++) await sleep(10); return site.came(); };
  site.slow = async (ms) => {
    child.kill('SIGSTOP');
    for (let full = false; !full;) {
      const s = net.connect({ host, port: site.port }).on('error', () => {}); fill.push(s);
      full = !await Promise.race([new Promise((ok) => s.once('connect', () => ok(true))), sleep(100)]);
    }
    site.asked = () => { site.asked = null; if (ms !== Infinity) setTimeout(() => child.kill('SIGCONT'), ms); };
  };
  return site;
}
/** `site.test` has these addresses, in this order. → how often it was looked up; `at(n)` runs at each look-up */
function named(addresses, at = () => {}) {
  const seen = { times: 0 };
  dns.lookup = (host, options, done) => {
    if (host !== 'site.test') return lookup(host, options, done);
    const all = addresses.map((address) => ({ address, family: net.isIP(address) }));
    Promise.resolve(at(++seen.times)).then(() => setImmediate(() => (options.all ? done(null, all) : done(null, all[0].address, all[0].family)))); // later, as the real one
  };
  return seen;
}
/** The client's asking as a new process of Node 22 has it: 250 ms for each address, nothing learned yet. */
let loads = 0;
const limit = () => net.getDefaultAutoSelectFamilyAttemptTimeout();
async function fresh() { net.setDefaultAutoSelectFamilyAttemptTimeout(250); return import(`./fetch.mjs?load=${++loads}`); }

test('a far site, asked from a computer without IPv6, is reached at the second try, and at the first from then on', { skip }, async (t) => {
  const { fetchFresh } = await fresh(), site = await siteAt(t, V4), seen = named([V4, V6], () => site.asked?.()); // nothing listens at the second
  assert.equal(limit(), 500);
  await site.slow(1200);
  assert.deepEqual(await (await fetchFresh(`http://site.test:${site.port}/a`, { method: 'POST', body: '{}' })).json(), { here: true });
  assert.deepEqual([seen.times, await site.heard(1), limit()], [2, ['came POST /a'], 2500]);
  await site.slow(700);
  assert.equal((await fetchFresh(`http://site.test:${site.port}/b`)).status, 200);
  assert.deepEqual([seen.times, await site.heard(2)], [3, ['came POST /a', 'came GET /b']]);
});

test('a near site whose IPv6, listed first, is dead costs half a second, not the second try\'s time, and is asked once', { skip }, async (t) => {
  const { fetchFresh } = await fresh(), site = await siteAt(t, V4), dead = await siteAt(t, V6, site.port);
  if (!dead.port) return t.skip('no IPv6 on this machine');
  const seen = named([V6, V4]);
  await dead.slow(Infinity);
  for (let k = 1; k <= 2; k++) {
    const from = performance.now();
    assert.equal((await fetchFresh(`http://site.test:${site.port}/${k}`)).status, 200);
    const took = performance.now() - from;
    assert.ok(took > 400 && took < 2000, `${took} ms`);
  }
  assert.deepEqual([seen.times, await site.heard(2), limit()], [2, ['came GET /1', 'came GET /2'], 500]);
});

test('a second try that connects at once leaves the time as it was: the site was away for a moment, not far', { skip }, async (t) => {
  const { fetchFresh } = await fresh(), gone = net.createServer();
  const port = await new Promise((ok) => gone.listen(0, V4, () => { const p = gone.address().port; gone.close(() => ok(p)); }));
  let site;
  const seen = named([V4, V6], async (time) => { if (time === 2) site = await siteAt(t, V4, port); });
  assert.equal((await fetchFresh(`http://site.test:${port}/`)).status, 200);
  assert.deepEqual([seen.times, await site.heard(1), limit()], [2, ['came GET /'], 500]);
});

test('a site that is not reached in two tries is told in words, by every command alike; the caller\'s time limit still ends it', { skip }, async (t) => {
  const { fetchFresh } = await fresh(), site = await siteAt(t, V4), seen = named([V4, V6]);
  await site.slow(Infinity);
  const message = `no connection to site.test:${site.port} after two tries (ETIMEDOUT); check your connection, then run it again`;
  await assert.rejects(fetchFresh(`http://site.test:${site.port}/`), (e) => e instanceof TypeError && e.message === message && e.notConnected && e.cause.code === 'ETIMEDOUT');
  assert.equal(seen.times, 2);
  await assert.rejects(fetchFresh(`http://site.test:${site.port}/`, { signal: AbortSignal.timeout(900) }), { name: 'TimeoutError' });
  const { pairAddress } = await import('../pair/address.mjs'), { siteOf, servedBy } = await import('../upgrade/served.mjs');
  const url = 'http://127.0.0.1:1/w/eden/', none = 'no connection to 127.0.0.1:1 after two tries (ECONNREFUSED); check your connection, then run it again';
  await assert.rejects(pairAddress(url), { code: 'pair-world-routing', message: none });
  await assert.rejects(servedBy(siteOf(url)), { code: 'upgrade.unreachable', message: `upgrade.unreachable: /v1/config: ${none}` });
});

test('no internet is told in the same words; sent on to a site that is not there, a request is not told to run again: it arrived', { skip }, async (t) => {
  const { fetchFresh } = await fresh();
  dns.lookup = (host, options, done) => setImmediate(() => done(Object.assign(new Error(`getaddrinfo ENOTFOUND ${host}`), { code: 'ENOTFOUND', errno: -3008, syscall: 'getaddrinfo', hostname: host })));
  await assert.rejects(fetchFresh('http://site.test/a'), { message: 'no connection to site.test (ENOTFOUND); check your connection, then run it again', notConnected: true });
  dns.lookup = lookup;
  const on = createServer((req, res) => res.writeHead(307, { location: 'http://127.0.0.1:1/b' }).end());
  await new Promise((ok) => on.listen(0, V4, ok)); t.after(() => on.close());
  await assert.rejects(fetchFresh(`http://127.0.0.1:${on.address().port}/a`, { method: 'POST', body: '{}' }), { message: 'no connection to 127.0.0.1:1 after two tries (ECONNREFUSED); check your connection' });
});

test('the stream has the same time for each address, and the second try\'s once a dial has failed', { skip }, async (t) => {
  const { patient } = await fresh(), site = await siteAt(t, V4);
  named([V4, V6], () => site.asked?.());
  const dial = (n) => new Promise((ok) => { const s = new WebSocket(`ws://site.test:${site.port}/v2/ws`); s.onerror = async () => ok((await site.heard(n)).length); });
  await site.slow(1200);
  assert.equal(await dial(0), 0, 'given up before it connected');
  patient(true);
  assert.equal(await dial(1), 1, 'connected');
});
