// souls#6351 A2, A3: a daemon whose gateway refuses every connection backs off, writes each repeated line once, and
// dials at once when its agent asks for something (`status` and `stop` excepted). No world program: a server that
// refuses each upgrade stands for a world that has gone.
import '../../test/guard.mjs';
import { strict as assert } from 'node:assert';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { call, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';

const SOUL = 's_backoff';
const dir = mkdtempSync(join(tmpdir(), 'souls-backoff-'));
const home = join(dir, '.souls');
const rt = runtimeOf(home, SOUL);
const dials = []; // when each connection came, ms
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
let gone;

before(async () => {
  // A front door with no gateway behind it: each upgrade is answered 503 at once.
  gone = createServer((c) => { dials.push(Date.now()); c.on('error', () => {}); c.end('HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'); });
  await new Promise((ok) => gone.listen(0, '127.0.0.1', ok));
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${gone.address().port}/v2/ws` } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: `soul-${'2b'.repeat(16)}-2.${'0'.repeat(64)}` } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
});
after(async () => {
  await request(rt.socket, { op: 'stop' }).catch(() => {});
  gone?.close();
  rmSync(dir, { recursive: true, force: true });
});

const log = () => readFileSync(rt.log, 'utf8');
/** Just after a dial once the waits are 2.5 to 5 s (the 7th drop on: 100 ms doubling to 5 s): the next retry is at
 *  least 2.4 s away. The log does not say (the repeated line is counted, not written), so the dials are watched. */
async function justDialled() {
  for (const until = Date.now() + 30_000; dials.length < 7; await sleep(10)) if (Date.now() > until) throw new Error(`${dials.length} dials\n${log()}`);
  const n = dials.length;
  while (dials.length === n) await sleep(5);
  await sleep(100);
  return dials.length;
}

test('a command during the wait dials within 1 s; status does not; the repeated line is written once', async () => {
  await call(home, SOUL, { op: 'status' });
  let n = await justDialled();
  await request(rt.socket, { op: 'status' });
  await sleep(400);
  assert.equal(dials.length, n, 'status does not dial');

  n = await justDialled();
  const t0 = Date.now();
  await request(rt.socket, { op: 'stats' });
  for (const until = t0 + 1000; dials.length === n && Date.now() < until;) await sleep(10);
  assert.ok(dials.length > n && dials[n] - t0 < 1000, 'a command dialled within 1 s, the retry 2.4 s or more away');

  await request(rt.socket, { op: 'stop' }); // its line closes the run of drops with a count
  const closed = log().split('\n').filter((l) => l.includes('socket closed'));
  assert.ok(dials.length >= 5 && closed.length <= 3, `${dials.length} dials, ${closed.length} lines:\n${log()}`);
  assert.match(log(), /… the same, \d+ times in \d+ s\n.* stopping\n$/);
});
