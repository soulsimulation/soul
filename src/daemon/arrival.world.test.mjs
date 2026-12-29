// A new Soul comes in by one join its client sends by itself, once (`arrive`). Here that join never reaches the world, on a
// real local one: the connection swallows it, as when the world or this client stops in a new Soul's first seconds. The
// client was then told by its own notes that the join was on its way, and `act life:join` sent nothing, for good. Now the Soul
// comes in by itself, once and with its name: when the client starts again, when only the connection was cut, and in a home
// that an older client left so. Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and
// SOULS_REPLICA_PKG naming a souls build. Fake minds; its own folder under the OS temp dir.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, afterEach, before, test } from 'node:test';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(import.meta.dirname, '../..'), SOULS = join(root, 'src/cli/souls.mjs');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const BODY = readFileSync(join(root, 'kit/share/content/kinds/body/humanoid.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-arrival-')), procs = [], daemons = [];
let proxy, tokens, sees, next = 0;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok(m); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok(out)));
  });
}
async function until(what, f, ms = 30_000) {
  for (const end = Date.now() + ms; ; await sleep(50)) {
    const v = await f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
  }
}
/** A way to the gateway that can swallow what the clients send, and be cut. */
async function swallowing(gateway) {
  const [host, port] = gateway.split(':'), all = new Set(), way = { swallow: false };
  const server = createServer((down) => {
    const up = connect(Number(port), host);
    for (const [s, other] of [[down, up], [up, down]]) { all.add(s); s.on('error', () => other.destroy()); s.on('close', () => { all.delete(s); other.destroy(); }); }
    down.on('data', (d) => { if (!way.swallow) up.write(d); });
    up.on('data', (d) => { if (!down.destroyed) down.write(d); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return Object.assign(way, { port: server.address().port, cut() { for (const s of all) s.destroy(); }, close() { server.close(); way.cut(); } });
}
const ask = (s, req) => request(s.rt.socket, req, 10_000);
const cli = (s, ...args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: s.home, SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('exit', () => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { fail(new Error(`${args.join(' ')}: ${out}${err}`)); } });
});
const called = (s, name) => {
  const file = join(s.home, 'config.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), souls: { [s.id]: { name, world: 'local' } } }));
};
/** The home of a Soul that was never in the world. */
function newSoul(gateway, name) {
  const token = tokens[next++], id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, id, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  writeFileSync(join(home, 'kinds/body-humanoid.json'), BODY);
  const s = { home, id, rt: runtimeOf(home, id) };
  daemons.push(s.rt);
  if (name) called(s, name);
  return s;
}
const kept = (s) => JSON.parse(readFileSync(s.rt.state, 'utf8'));
const stop = async (s) => { await ask(s, { op: 'stop' }); await until('the client gone', () => ask(s, { op: 'status' }).then(() => false, () => true)); };
/** How many of that name another Soul sees in the world, once there is one. */
const seen = (name) => until(`${name} in the world`, async () => (await ask(sees, { op: 'find', words: name, limit: 5, kinds: true })).found?.filter((r) => r.name === name).length);
/** A Soul whose own join went and was swallowed: its client waits for it, and says so. */
async function lost(name) {
  const s = newSoul(`127.0.0.1:${proxy.port}`);
  await cli(s, 'status');
  await until('the world is here', async () => { const r = await ask(s, { op: 'status' }); return r.connected && !r.syncing; });
  proxy.swallow = true;
  called(s, name);
  const said = await cli(s, 'act', 'life:join');
  assert.deepEqual([said.ok, said.sequence > 0, said.arriving], [true, true, true], JSON.stringify(said));
  const { arrived, arrival, sequence, unanswered } = await until('its state on disk', () => (kept(s).sequence ? kept(s) : null));
  assert.deepEqual({ arrived, arrival, sequence, unanswered }, { arrived: true, arrival: said.sequence, sequence: said.sequence, unanswered: [said.sequence] }, 'as it is written down');
  return Object.assign(s, { first: said.sequence });
}

before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), BODY);
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '6', '--at', '5,5', '--entries', entries]);
  tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  proxy = await swallowing(gateway);
  sees = newSoul(gateway, 'Birch');
  assert.equal((await cli(sees, 'act', 'life:join', '--wait')).phase, 'done');
});
afterEach(() => { proxy.swallow = false; });
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  proxy?.close();
  await stopThenRemove(procs, dir);
});

test('the client is stopped before the world took the join: started again, its Soul comes in by itself, once', { timeout: 120_000 }, async () => {
  const s = await lost('Wren');
  await stop(s);
  proxy.swallow = false;
  await cli(s, 'status');
  assert.equal(await seen('Wren'), 1);
  assert.equal((await ask(s, { op: 'status' })).sequence, s.first + 1, 'one join more');
  await until('its body here', async () => (await ask(s, { op: 'status' })).body);
  await stop(s);
  await cli(s, 'status');
  await until('signed in again', async () => { const r = await ask(s, { op: 'status' }); return r.connected && !r.syncing && r.body; });
  assert.deepEqual([(await ask(s, { op: 'status' })).sequence, kept(s).arrival], [s.first + 1, undefined], 'and none at the next start');
});

test('the connection is cut before the world took the join: the Soul comes in by itself, with no command', { timeout: 120_000 }, async () => {
  const s = await lost('Rook');
  proxy.cut();
  proxy.swallow = false;
  assert.equal(await seen('Rook'), 1);
  assert.equal((await ask(s, { op: 'status' })).sequence, s.first + 1);
});

test('a home an older client left with a lost join: `act life:join`, or its first words, bring the Soul in with its name', { timeout: 120_000 }, async () => {
  for (const [name, first] of [['Finch', ['act', 'life:join', '--wait']], ['Lark', ['say', 'hello, all']]]) {
    const s = newSoul(`127.0.0.1:${proxy.port}`, name);
    mkdirSync(dirname(s.rt.state), { recursive: true, mode: 0o700 });
    writeFileSync(s.rt.state, JSON.stringify({ cursor: null, sequence: 1, unanswered: [1], foreign: [], alias: {}, arrived: true, arrival: 1, sent: 1 }), { mode: 0o600 });
    const said = await cli(s, ...first);
    assert.equal(said.ok, true, JSON.stringify(said));
    if (first[0] === 'act') assert.equal(said.phase, 'done', JSON.stringify(said));
    assert.equal(await seen(name), 1);
    assert.equal((await ask(sees, { op: 'find', words: 'body', limit: 20, kinds: true })).found?.filter((r) => !r.name).length ?? 0, 0, 'nobody without a name');
  }
});
