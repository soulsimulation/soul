// K51 (#6203), on a real local world with no mind: five Souls of one home join the toggles world (`worldd gateway-link`
// behind the real gateway, `gatewayd`), one is stopped, and `cast` answers in under a second with a line for each:
// the four running with their place, doing and copy age, the stopped one DOWN with its last known line. `cast` starts
// no client: the stopped Soul is still stopped after it. souls#6437: ten Souls of a second home start at once, three
// are killed, and the next `next --now` for that home brings back ten. souls#6439: a `next` for three Souls is killed and the owner
// sends one of them a message: `cast` says that Soul is unattended, and still says so across a restart of its client.
// WORLDD, GATEWAYD, DIRECTORYD and SOULS_REPLICA_PKG name a build (the kit's, or a souls checkout's engine build).

import { TEST_HOME } from '../../test/home.mjs';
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
const DIRECTORYD = process.env.DIRECTORYD ?? join(v2, 'target/debug/directoryd');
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
// souls#6437: a second home in the same world, a person with ten Souls: bodies 12 to 30.
const TEN = Array.from({ length: 10 }, (_, k) => ({ name: `Ten${k}`, id: `s_ten${k}`, token: `soul-${SCOPE}-${12 + 2 * k}.${randomBytes(32).toString('hex')}` }));
const dir = mkdtempSync(join(tmpdir(), 'souls-k51-'));
const home = join(dir, 'home', '.souls'), home10 = join(dir, 'ten', '.souls');
const procs = [], chats = [];
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
let directory;
const mailbox = (path, body) => fetch(`http://${directory}/v1/mailbox/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());

const souls = (...args) => new Promise((ok) => {
  execFile(process.execPath, [SOULS, ...args], { env }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1))));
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
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
  writeFileSync(tokens, [...CAST, ...TEN].map(({ token }) => `${token.split('.')[0]} ${createHash('sha256').update(token).digest('hex')}\n`).join(''));
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', '15', '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  // souls#6439: the directory's mailbox, so the owner can send a message, as next-many.world.test.mjs runs it.
  const d = spawn(DIRECTORYD, ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(d);
  directory = await new Promise((ok, fail) => {
    let out = '';
    d.stdout.on('data', (x) => { out += x; const m = /listening on (\S+)\n/.exec(out); if (m) ok(m[1]); });
    d.on('exit', (c) => fail(new Error(`directoryd ended (${c}): ${out}`)));
  });
  const g = spawn(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], { stdio: ['ignore', 'pipe', 'pipe'] });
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
  runtimeOf(home10, TEN[0].id);
  writeFileSync(join(home10, 'config.json'), JSON.stringify({
    worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${addr}/v2/ws` } },
    souls: Object.fromEntries(TEN.map(({ id, name }) => [id, { name, world: 'local' }])),
  }));
  writeFileSync(join(home10, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(TEN.map(({ id, token }) => [id, { local: { token } }])) }), { mode: 0o600 });
});

after(async () => {
  for (const c of chats) if (c.exitCode === null) c.kill('SIGKILL');
  for (const { id } of CAST) await ask(id, { op: 'stop' }, 2000).catch(() => {});
  for (const { id } of TEN) await request(runtimeOf(home10, id).socket, { op: 'stop' }, 2000).catch(() => {});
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
  assert.match(out.home, /^5 Souls \| budget \d+ of \d+ left this hour, \d+ of \d+ today \| no listener attached \| automation running \| memory \d+ MB in 4 processes$/);

  const data = await souls('cast', '--json');
  assert.deepEqual(Object.fromEntries(data.souls.map((s) => [s.id, s.client])), Object.fromEntries(CAST.map(({ id }) => [id, id === STOPPED.id ? 'down' : 'running'])));
  assert.ok(data.souls.every((s) => s.place), 'every Soul has a place, the stopped one its last known');
  // cast started nothing: the stopped Soul's client is still not running, and its lock names no live process.
  await assert.rejects(ask(STOPPED.id, { op: 'status' }, 500));
  let pid = null;
  try { pid = JSON.parse(readFileSync(runtimeOf(home, STOPPED.id).lock, 'utf8')).pid; } catch { /* no lock: not running */ }
  if (pid) assert.throws(() => process.kill(pid, 0), 'no client of the stopped Soul runs');
});

test('souls#6439: a `next` for three Souls is killed and one is sent a message: cast says it is unattended, across a restart of its client', { timeout: 180_000 }, async () => {
  const three = CAST.slice(0, 3), [ada] = three, status = (id) => ask(id, { op: 'status' }, 3000).catch(() => null);
  for (const { name } of three) chats.push(spawn(process.execPath, [SOULS, name, 'next', '--within', '10m'], { env, stdio: 'ignore' }));
  await waitFor(async () => (await Promise.all(three.map(({ id }) => status(id)))).every((s) => s?.listener?.next?.waiting === true), 30_000, 'each `next` to wait');
  const held = await souls('cast');
  assert.doesNotMatch(held.home, /UNATTENDED/, 'A3: a listener is attached');
  for (const l of held.souls.slice(0, 3)) assert.match(l, /\| listening \d+[sm]/, l);

  // The listener is killed (its harness died). It is gone once its presence lapses (at most a minute).
  for (const c of chats) c.kill('SIGKILL');
  await waitFor(async () => (await Promise.all(three.map(({ id }) => status(id)))).every((s) => s && !s.listener.next), 90_000, 'the killed listener to lapse');
  const quiet = await souls('cast');
  assert.doesNotMatch(quiet.home, /UNATTENDED/, 'A3: nothing waits yet');

  const put = await mailbox('put', { soul: ada.token.split('.')[0], text: 'Ada, walk to the library' });
  assert.ok(put.id, JSON.stringify(put));
  const data = await waitFor(async () => { const d = await souls('cast', '--json'); return d.unattended?.souls === 1 && d; }, 20_000, 'cast to count Ada unattended');
  const a = data.souls.find((s) => s.id === ada.id);
  assert.deepEqual([a.listener.attached, a.waiting.items + a.waiting.wakes > 0, typeof a.listener.last], [false, true, 'string'], JSON.stringify(a));
  assert.equal(data.unattended.items, a.waiting.items + a.waiting.wakes);
  assert.equal(data.unattended.since, a.listener.last);
  const out = await souls('cast');
  console.log(`  ${out.home}`);
  for (const l of out.souls) console.log(`  ${l}`);
  assert.match(out.home, new RegExp(`^UNATTENDED: 1 Soul, ${data.unattended.items === 1 ? '1 item' : `${data.unattended.items} items`} waiting, no listener since \\d+[sm] ago \\| 5 Souls`));
  assert.match(out.souls.find((l) => l.startsWith(`${ada.name} `)), /\| listener: none since \d+[sm] ago( \||$)/);
  for (const { name } of three.slice(1)) assert.doesNotMatch(out.souls.find((l) => l.startsWith(`${name} `)), /listener: /, 'A3: nothing waits for it');

  // A5: the time is kept with the Soul's state: read while its client is down, and the same after it starts again.
  await ask(ada.id, { op: 'stop' });
  await down(ada.id);
  const downData = await souls('cast', '--json'), d = downData.souls.find((s) => s.id === ada.id);
  assert.deepEqual([d.client, d.listener.last, downData.unattended.souls], ['down', a.listener.last, 1]);
  await souls('status', '--soul', ada.id);
  const again = await current(ada.id);
  assert.equal(again.listener.last, a.listener.last, 'the last listener survives a restart');
});

test('souls#6437: ten Souls of one home start at once and all answer; three killed, the next `next --now` brings back ten', { timeout: 300_000 }, async () => {
  const env10 = { ...env, SOULS_HOME: home10 };
  const run = (...args) => new Promise((ok) => execFile(process.execPath, [SOULS, ...args], { env: env10 }, (e, stdout) => ok({ code: e?.code ?? 0, out: stdout })));
  const ask10 = (id) => request(runtimeOf(home10, id).socket, { op: 'status' }, 3000).catch(() => null);
  const pidOf = (id) => { try { return JSON.parse(readFileSync(runtimeOf(home10, id).lock, 'utf8')).pid; } catch { return null; } };
  const t0 = performance.now();
  const started = await Promise.all(TEN.map(({ id }) => run('status', '--soul', id).then((r) => JSON.parse(r.out.trim().split('\n').at(-1)))));
  console.log(`ten Souls of one home started at once: all answered in ${Math.round(performance.now() - t0)} ms`);
  for (const [k, said] of started.entries()) assert.equal(said.ok, true, `${TEN[k].name}: ${JSON.stringify(said)}`);

  const killed = TEN.slice(2, 5), was = killed.map(({ id }) => pidOf(id));
  for (const pid of was) process.kill(pid, 'SIGKILL');
  await waitFor(async () => (await Promise.all(killed.map(({ id }) => ask10(id)))).every((s) => s === null), 10_000, 'three killed');
  const next = await run('next', '--now');
  assert.ok([0, 3].includes(next.code), `next --now: ${next.code} ${next.out.slice(-300)}`);
  const back = await Promise.all(TEN.map(({ id }) => ask10(id)));
  assert.deepEqual(back.map((s) => s?.ok === true), TEN.map(() => true), 'all ten answer');
  for (const [k, { id }] of killed.entries()) assert.notEqual(pidOf(id), was[k], `${id} runs a new process`);
  const cast = await run('cast');
  const home = JSON.parse(cast.out.trim().split('\n').at(-1)).home;
  console.log(`  ${home}`);
  assert.match(home, /\| memory \d+ MB in 10 processes$/);
});
