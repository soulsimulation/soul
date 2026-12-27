// soulsimulation/soulsimulation#7848: ordinary Souls fetch exact world pins at pairing and after each successful sign-in.
// No world or model: a fixture directory and gateway approve one temporary Soul and deliberately drop its socket.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encode } from '../history/day.mjs';
import { pair, refreshEntries } from './pair.mjs';
import { confirmedBindings, definedIn } from '../check/state.mjs';
import { call } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopClient } from '../../tools/lib/stop-client.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check) {
  for (const end = Date.now() + 8000; Date.now() < end; await sleep(20)) if (check()) return;
  assert.fail('fixture did not observe the expected kind fetch');
}
const frame = (value) => { const b = Buffer.from(encode(value)); return Buffer.concat([Buffer.from([0x82, b.length]), b]); };

async function fixture(status = 200) {
  const home = mkdtempSync(join(tmpdir(), 'release-pins-'));
  const grant = `soul-${randomBytes(16).toString('hex')}-2`, token = `${grant}.${randomBytes(32).toString('hex')}`;
  const asked = [], sockets = new Set();
  const full = `trial:bell@1220${'a'.repeat(64)}`;
  const entry = { format: 'souls-entry/1', kind: 'trial:bell', forms: { current_only: {} } };
  const record = { format: 'souls-kind-bindings/1', bindings: { [full]: entry } };
  let response = { status, tag: '"entries"', list: [entry, record] };
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'fixture', interval: 1 }));
      if (req.url.startsWith('/v1/pair/poll')) return res.end(JSON.stringify({ grant, token }));
      if (req.url === '/v2/entries') {
        asked.push({ authorized: req.headers.authorization === `Bearer ${token}`, tag: req.headers['if-none-match'] });
        if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(401).end();
        if (response.status !== 200) return res.writeHead(response.status).end(JSON.stringify({ refused: 'entries-not-served' }));
        if (req.headers['if-none-match'] === response.tag) return res.writeHead(304).end();
        return res.writeHead(200, { etag: response.tag }).end(JSON.stringify(response.list));
      }
      res.writeHead(404).end();
    });
  });
  server.on('upgrade', (req, socket) => {
    sockets.add(socket); socket.on('close', () => sockets.delete(socket)); socket.on('error', () => {});
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    let step = 0, held = Buffer.alloc(0);
    socket.on('data', (bytes) => {
      held = Buffer.concat([held, bytes]);
      while (held.length >= 2) {
        let n = held[1] & 127, offset = 2;
        if (n === 126) { if (held.length < 4) return; n = held.readUInt16BE(2); offset = 4; }
        if (n === 127) return socket.destroy(); // this fixture never expects a large request
        const masked = Boolean(held[1] & 128), end = offset + (masked ? 4 : 0) + n;
        if (held.length < end) return;
        const op = held[0] & 15; held = held.subarray(end);
        if (op === 8) return socket.end(Buffer.from([0x88, 0]));
        if (op !== 2) continue;
        if (step++ === 0) socket.write(frame(new Map([[1, 2], [2, Buffer.from(`1220${'ab'.repeat(32)}`, 'hex')]])));
        else if (step === 2) socket.write(frame(new Map([[4, 'stream.cannot-resume'], [5, 0]])));
      }
    });
  });
  await new Promise((r) => server.listen(0, 'localhost', r));
  const { address, port } = server.address();
  const directory = `http://${address.includes(':') ? `[${address}]` : address}:${port}`;
  return { home, asked, sockets, full, entry, record, server, response: (v) => { response = v; }, fetchArgs: { home, world: 'eden', gateway: directory.replace('http:', 'ws:') + '/v2/ws', token }, args: { home, directory, gateway: directory.replace('http:', 'ws:') + '/v2/ws', world: 'eden', device: 'fixture', label: 'fixture', unit: 1, sleep: async () => {} },
    async close(soul) { if (soul) await stopClient(runtimeOf(home, soul)); for (const s of sockets) s.destroy(); server.closeAllConnections(); await new Promise((r) => server.close(r)); await removeDir(home); } };
}

test('ordinary Soul pairing and reconnect fetch and revalidate the authoritative embedded bindings with its own grant', async () => {
  const f = await fixture(); let soul;
  try {
    const out = await pair(f.args); soul = out.soul;
    assert.equal(out.entries, 1);
    assert.equal(f.asked.length, 1);
    const kept = join(f.home, 'kinds', 'eden', '.entries.json');
    assert.deepEqual(JSON.parse(readFileSync(kept, 'utf8')).bindings, f.record.bindings);
    await call(f.home, soul, { op: 'status' });
    await until(() => f.asked.length === 2);
    for (const s of f.sockets) s.destroy();
    await until(() => f.asked.length === 3);
    assert.ok(f.asked.every((r) => r.authorized));
    assert.deepEqual(f.asked.map((r) => r.tag), [undefined, '"entries"', '"entries"']);
    assert.deepEqual(JSON.parse(readFileSync(kept, 'utf8')).bindings, f.record.bindings, '304 keeps the response-owned bindings');
  } finally { await f.close(soul); }
});

test('unavailable entries is reported without refusing an otherwise successful Soul pairing', async () => {
  const f = await fixture(404);
  try {
    const out = await pair(f.args);
    assert.ok(out.soul);
    assert.deepEqual(out.entries, { failed: 'entries-not-served' });
    assert.equal(f.asked.length, 1, 'no retry loop');
    assert.equal(existsSync(join(f.home, 'kinds', 'eden', '.entries.json')), false);
  } finally { await f.close(); }
});

function markerCopy(full) {
  const scope = Buffer.from('ab'.repeat(16), 'hex');
  const records = { root: encode(new Map([[1, [scope, 1]], [2, 'trial:room'], [10, [Buffer.from('aa', 'hex')]]])),
    aa: encode(new Map([[1, [scope, 2]], [2, 'souls:kind'], [6, new Map([[1, full], [2, Buffer.alloc(0)]])]])) };
  return { roots: () => '{"root":"root"}', record: (h) => records[h] };
}

test('failed refresh and other-world cache writes cannot authorize stale rules at a new marker', async () => {
  const f = await fixture(), cache = confirmedBindings(), other = confirmedBindings();
  try {
    await cache.refresh(() => refreshEntries(f.fetchArgs));
    assert.equal(definedIn(markerCopy(f.full), cache.value)[f.full].forms.current_only !== undefined, true);
    const newer = `trial:bell@1220${'b'.repeat(64)}`;
    f.response({ status: 503 });
    await assert.rejects(cache.refresh(() => refreshEntries(f.fetchArgs)));
    assert.deepEqual(cache.value, {}, 'even previously confirmed bindings are withheld after failure');
    assert.equal(definedIn(markerCopy(newer), cache.value)[newer], undefined);
    f.response({ status: 200, tag: '"new"', list: [{ ...f.entry, forms: { next_only: {} } },
      { format: 'souls-kind-bindings/1', bindings: { [newer]: { ...f.entry, forms: { next_only: {} } } } }] });
    await cache.refresh(() => refreshEntries(f.fetchArgs));
    f.response({ status: 200, tag: '"other"', list: [{ ...f.entry, forms: { wrong_world: {} } },
      { format: 'souls-kind-bindings/1', bindings: { [f.full]: { ...f.entry, forms: { wrong_world: {} } } } }] });
    await other.refresh(() => refreshEntries({ ...f.fetchArgs, world: 'other' }));
    assert.ok(definedIn(markerCopy(newer), cache.value)[newer].forms.next_only);
    assert.ok(definedIn(markerCopy(f.full), other.value)[f.full].forms.wrong_world);
    f.response({ status: 200, tag: '"new"', list: [] }); // validate first world's response after shared file overwrite
    await cache.refresh(() => refreshEntries(f.fetchArgs));
    assert.ok(definedIn(markerCopy(newer), cache.value)[newer].forms.next_only, '304 reads the per-world response, not shared files');
    f.response({ status: 200, tag: '"missing"', list: [f.entry] });
    await cache.refresh(() => refreshEntries(f.fetchArgs));
    assert.deepEqual(cache.value, {}, 'missing metadata fails closed');
  } finally { await f.close(); }
});

test('a delayed older refresh cannot replace newer confirmed bindings', async () => {
  const cache = confirmedBindings(); let finish;
  const old = cache.refresh(() => new Promise((r) => { finish = r; }));
  await cache.refresh(async () => ({ bindings: { new: {} } }));
  finish({ bindings: { old: {} } }); await old;
  assert.deepEqual(cache.value, { new: {} });
});
