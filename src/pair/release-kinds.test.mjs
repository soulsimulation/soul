// soulsimulation/souls#7848: ordinary Souls fetch exact world pins at pairing and after each successful sign-in.
// No world or model: a fixture directory and gateway approve one temporary Soul and deliberately drop its socket.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encode } from '../history/day.mjs';
import { pair } from './pair.mjs';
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
  const text = '{1:"eden:party",2:"thing"}\n';
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url === '/v1/pair/request') return res.end(JSON.stringify({ code: 'BCDF-GHJK', link: 'fixture', interval: 1 }));
      if (req.url.startsWith('/v1/pair/poll')) return res.end(JSON.stringify({ grant, token }));
      if (req.url === '/v2/entries') return res.end('[]');
      if (req.url === '/v2/kinds') {
        asked.push({ authorized: req.headers.authorization === `Bearer ${token}`, tag: req.headers['if-none-match'] });
        if (req.headers.authorization !== `Bearer ${token}`) return res.writeHead(401).end();
        if (status !== 200) return res.writeHead(status).end(JSON.stringify({ refused: 'kinds-not-served' }));
        if (req.headers['if-none-match'] === '"pins"') return res.writeHead(304).end();
        return res.writeHead(200, { etag: '"pins"' }).end(text);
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
  return { home, asked, sockets, text, server, args: { home, directory, gateway: directory.replace('http:', 'ws:') + '/v2/ws', world: 'eden', device: 'fixture', label: 'fixture', unit: 1, sleep: async () => {} },
    async close(soul) { if (soul) await stopClient(runtimeOf(home, soul)); for (const s of sockets) s.destroy(); server.closeAllConnections(); await new Promise((r) => server.close(r)); await removeDir(home); } };
}

test('ordinary Soul pairing and reconnect fetch and revalidate the authoritative kinds with its own grant', async () => {
  const f = await fixture(); let soul;
  try {
    const out = await pair(f.args); soul = out.soul;
    assert.equal(out.kinds, 'kept');
    assert.equal(f.asked.length, 1);
    const kept = join(f.home, 'kinds', 'eden.kinds');
    assert.equal(readFileSync(kept, 'utf8'), f.text);
    await call(f.home, soul, { op: 'status' });
    await until(() => f.asked.length === 2);
    for (const s of f.sockets) s.destroy();
    await until(() => f.asked.length === 3);
    assert.ok(f.asked.every((r) => r.authorized));
    assert.deepEqual(f.asked.map((r) => r.tag), [undefined, '"pins"', '"pins"']);
    assert.equal(readFileSync(kept, 'utf8'), f.text, '304 keeps the verified map');
  } finally { await f.close(soul); }
});

test('an unavailable pin map is reported without refusing an otherwise successful Soul pairing', async () => {
  const f = await fixture(404);
  try {
    const out = await pair(f.args);
    assert.ok(out.soul);
    assert.deepEqual(out.kinds, { failed: 'kinds-not-served' });
    assert.equal(f.asked.length, 1, 'no retry loop');
    assert.equal(existsSync(join(f.home, 'kinds', 'eden.kinds')), false);
  } finally { await f.close(); }
});
