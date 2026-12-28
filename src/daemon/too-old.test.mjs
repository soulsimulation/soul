// souls#6544 A3: a gateway that refuses this client as under its world's floor (`client.too-old`, in its first frame,
// then a close) is not dialled again on the timer. The client says its version on the socket (`souls-client`), asks
// the world again what it accepts, so the next command upgrades it once by #6435's path (`keepToFloor`), and until
// then `status` and every act answer `client-too-old` with `try: "upgrade"`. No world program: a stand-in gateway
// answers each socket's first frame with the refusal, and a stand-in site answers `/v1/config` with the floor.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { encode } from 'cborg';
import { call, request } from './client.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { stopClient } from '../../tools/lib/stop-client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { KIT_PROTOCOL, keptStanding } from '../upgrade/served.mjs';

const dir = mkdtempSync(join(tmpdir(), 'souls-too-old-'));
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const dials = []; // {at, client}: each socket the stand-in gateway was asked for
let server, origin;

/** The gateway's first frame refusing by name (souls#6544): `{1: protocol, 2: build, 3: {1: "client.too-old"}}`. */
const refusal = Buffer.from(encode(new Map([[1, KIT_PROTOCOL], [2, new Uint8Array([0x12, 0x20])], [3, new Map([[1, 'client.too-old']])]])));
const frame = (op, payload) => Buffer.concat([Buffer.from([0x80 | op, payload.length]), payload]);
const close = (code, reason) => { const b = Buffer.alloc(2); b.writeUInt16BE(code); return frame(0x8, Buffer.concat([b, Buffer.from(reason)])); };

before(async () => {
  server = createServer((req, res) => {
    if (req.url.endsWith('/v1/config')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ soulClient: { version: '0.2.0', minVersion: '0.2.0', supported: [], files: [], skill: { version: '0.2.0' } } }));
    }
    res.writeHead(404).end();
  });
  server.on('upgrade', (req, socket) => {
    dials.push({ at: Date.now(), client: req.headers['souls-client'] ?? null });
    socket.on('error', () => {});
    const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    // The client's first frame, then the refusal in the gateway's, then the close by name.
    socket.once('data', () => { socket.write(frame(0x2, refusal)); socket.write(close(1008, 'client.too-old')); setTimeout(() => socket.destroy(), 500); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  // Each client has ended before its home goes; Windows may hold an ended client's folder a moment longer (souls#6926).
  for (const [home, soul] of started) await stopClient(runtimeOf(home, soul));
  server?.closeAllConnections?.();
  server?.close();
  await removeDir(dir);
});

const started = [];
/** A home on client 0.1.0 with one Soul in world `w`, whose gateway is the stand-in; `site`: the home installs from it. */
function homeOf(name, soul, { site }) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ client: '0.1.0', ...(site ? { clientSite: `${origin}/w` } : {}),
    worlds: { w: { url: `${origin}/w`, gateway: `${origin.replace('http', 'ws')}/v2/ws` } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { w: { token: `soul-${'2b'.repeat(16)}-2.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  started.push([home, soul]);
  return home;
}

async function refused(home, soul) {
  const n = dials.length;
  await call(home, soul, { op: 'status' });
  for (const until = Date.now() + 10_000; dials.length === n; await sleep(20)) if (Date.now() > until) throw new Error('never dialled');
  const log = () => readFileSync(runtimeOf(home, soul).log, 'utf8');
  for (const until = Date.now() + 5000; !log().includes('refused client.too-old'); await sleep(20)) if (Date.now() > until) throw new Error(log());
  return { dial: dials[n], log };
}

test('A3: refused client.too-old, status and acts say so, and no reconnect is tried for a minute', async () => {
  const home = homeOf('fails', 's_too_old_a', { site: false }); // no site to upgrade from: the upgrade fails
  const { dial, log } = await refused(home, 's_too_old_a');
  assert.equal(dial.client, 'soul/0.1.0', 'the client says its version on the socket');
  const rt = runtimeOf(home, 's_too_old_a');
  const s = await request(rt.socket, { op: 'status' });
  assert.deepEqual([s.ok, s.code, s.try], [false, 'client-too-old', 'upgrade'], JSON.stringify(s));
  const a = await request(rt.socket, { op: 'act', verb: 'life:join' });
  assert.deepEqual([a.ok, a.code, a.try], [false, 'client-too-old', 'upgrade'], JSON.stringify(a));
  // A dropped socket dials again within 100 ms, and an act at once; this one waits out the minute and more.
  const m = /not connecting again for (\d+) ms/.exec(log());
  assert.ok(m && Number(m[1]) >= 60_000, log());
  const n = dials.length;
  await sleep(3000);
  assert.equal(dials.length, n, `no dial after the refusal:\n${log()}`);
});

test('A3: refused client.too-old, the client asks its world again, so its next command upgrades it once (#6435)', async () => {
  const home = homeOf('upgrades', 's_too_old_b', { site: true });
  await refused(home, 's_too_old_b');
  // The kept check now holds the world's floor: the thin client's next command upgrades to it once (`keepToFloor`,
  // src/upgrade/floor.test.mjs), hands this Soul over to the new client, and the new client connects.
  let s = null;
  for (const until = Date.now() + 5000; s?.standing !== 'too-old'; await sleep(20)) { s = keptStanding(home); if (Date.now() > until) break; }
  assert.equal(s?.standing, 'too-old', JSON.stringify(s));
  assert.equal(s.floor, '0.2.0');
});
