// K51 (#6203), on a real local world with no mind: five Souls of one home join the toggles world (`worldd gateway-link`
// behind the real gateway, `gatewayd`), one is stopped, and `cast` answers in under a second with a line for each:
// the four running with their place, doing and copy age, the stopped one DOWN with its last known line. `cast` starts
// no client: the stopped Soul is still stopped after it. WORLDD, GATEWAYD and SOULS_REPLICA_PKG name a build (the
// kit's, or a souls checkout's engine build).

import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from './home.mjs';
import { LINE_MOST, ANSWER_MOST } from './cast.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const GATEWAYD = process.env.GATEWAYD ?? join(v2, 'target/debug/gatewayd');
const WORLDD = process.env.WORLDD ?? join(v2, 'target/debug/worldd');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The toggles world mints from scope 2b: the place (0), then per body its body and its lamp: bodies 2, 4, 6, 8, 10.
const SCOPE = '2b'.repeat(16);
const CAST = [['Ada', 2], ['Bo', 4], ['Cy', 6], ['Di', 8], ['Eve', 10]].map(([name, n]) => ({
  name, id: `s_k51${name.toLowerCase()}`, token: `soul-${SCOPE}-${n}.${randomBytes(32).toString('hex')}`,
}));
const STOPPED = CAST[4];
const dir = mkdtempSync(join(tmpdir(), 'souls-k51-'));
const home = join(dir, 'home', '.souls');
const procs = [];

const souls = (...args) => new Promise((ok) => {
  execFile(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG } }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1))));
});
const ask = (id, req, ms = 10_000) => request(runtimeOf(home, id).socket, req, ms);

async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
const current = (id) => waitFor(async () => { try { const s = await ask(id, { op: 'status' }); return s.connected && !s.syncing && s; } catch { return false; } }, 30_000, `${id}'s client to be current`);
const down = (id) => waitFor(async () => { try { await ask(id, { op: 'status' }, 500); return false; } catch { return true; } }, 10_000, `${id}'s client to stop`);

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, CAST.map(({ token }) => `${token.split('.')[0]} ${createHash('sha256').update(token).digest('hex')}\n`).join(''));
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', '5', '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  const g = spawn(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(g);
  const addr = await new Promise((ok, fail) => {
    let out = '';
    g.stdout.on('data', (d) => { out += d; const m = /listening (\S+)\n/.exec(out); if (m) ok(m[1]); });
    g.on('exit', (c) => fail(new Error(`gatewayd ended (${c}): ${out}`)));
  });
  runtimeOf(home, CAST[0].id); // makes the home's folders
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${addr}/v2/ws` } },
    souls: Object.fromEntries(CAST.map(({ id, name }) => [id, { name, world: 'local' }])),
  }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(CAST.map(({ id, token }) => [id, { local: { token } }])) }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
});

after(async () => {
  for (const { id } of CAST) await ask(id, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('five Souls, one stopped: cast answers in under a second, the stopped one DOWN with its last known line, and starts nothing', async () => {
  for (const { id } of CAST) await souls('status', '--soul', id); // each command of a harness starts its Soul's client
  await Promise.all(CAST.map(({ id }) => current(id)));
  const first = await souls('cast');
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(first.souls.length, 5, JSON.stringify(first));

  await ask(STOPPED.id, { op: 'stop' });
  await down(STOPPED.id);
  const t0 = performance.now();
  const out = await souls('cast');
  const ms = performance.now() - t0;
  console.log(`cast with five Souls, one stopped: ${Math.round(ms)} ms, the whole command; ${JSON.stringify(out).length} characters`);
  for (const l of out.souls) console.log(`  ${l}`);
  console.log(`  ${out.home}`);
  assert.ok(ms < 1000, `cast took ${Math.round(ms)} ms`);
  assert.ok(JSON.stringify(out).length <= ANSWER_MOST);
  assert.equal(out.souls.length, 5);
  for (const l of out.souls) assert.ok(Buffer.byteLength(l) <= LINE_MOST, l);
  for (const { id, name } of CAST.slice(0, 4)) {
    const line = out.souls.find((l) => l.startsWith(`${name} ${id} local: `));
    assert.ok(line && !line.includes('DOWN') && !line.includes('unknown') && /\| copy \d+[sm]$/.test(line), line);
  }
  assert.match(out.souls.find((l) => l.startsWith(`${STOPPED.name} `)), /: DOWN, last known \d+s ago: \S/);
  assert.match(out.home, /^5 Souls \| budget \d+ of \d+ left this hour, \d+ of \d+ today \| no listener attached \| automation running$/);

  const data = await souls('cast', '--json');
  assert.deepEqual(Object.fromEntries(data.souls.map((s) => [s.id, s.client])), Object.fromEntries(CAST.map(({ id }) => [id, id === STOPPED.id ? 'down' : 'running'])));
  assert.ok(data.souls.every((s) => s.place), 'every Soul has a place, the stopped one its last known');
  // cast started nothing: the stopped Soul's client is still not running, and its lock names no live process.
  await assert.rejects(ask(STOPPED.id, { op: 'status' }, 500));
  let pid = null;
  try { pid = JSON.parse(readFileSync(runtimeOf(home, STOPPED.id).lock, 'utf8')).pid; } catch { /* no lock: not running */ }
  if (pid) assert.throws(() => process.kill(pid, 0), 'no client of the stopped Soul runs');
});
