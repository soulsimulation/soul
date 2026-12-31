// soulsimulation/soulsimulation#11615: a Soul takes off one of the world's bodies: `look set <look> --rejoin` leaves the world
// and joins again as a person, on a real local world. Also when its connection is cut on the way, and when its client is
// stopped while it is outside: then it comes in by itself, with no command. Run with the kit's programs
// (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a souls build. Fake minds; its own
// folder under the OS temp dir.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const root = resolve(import.meta.dirname, '../..'), SOULS = join(root, 'src/cli/souls.mjs'), GOD = join(root, 'src/creator/souls-god.mjs');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['lights-candle.json', 'lights/candle.json'], ['seating-chair.json', 'seating/chair.json']]
  .map(([to, from]) => [to, readFileSync(join(root, 'kit/share/content/kinds', from))]);
const creator = `${randomBytes(16).toString('hex')}-1`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = mkdtempSync(join(tmpdir(), 'souls-rejoin-')), procs = [], daemons = [];
let way, tokens, sees, wren, god, next = 0;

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
async function wayTo(gateway) {
  const [host, port] = gateway.split(':'), all = new Set(), it = { swallow: false };
  const server = createServer((down) => {
    const up = connect(Number(port), host);
    for (const [s, other] of [[down, up], [up, down]]) { all.add(s); s.on('error', () => other.destroy()); s.on('close', () => { all.delete(s); other.destroy(); }); }
    down.on('data', (d) => { if (!it.swallow) up.write(d); });
    up.on('data', (d) => { if (!down.destroyed) down.write(d); });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return Object.assign(it, { port: server.address().port, cut() { for (const s of all) s.destroy(); }, close() { server.close(); it.cut(); } });
}
const ask = (s, req) => request(s.rt.socket, req, 40_000);
const cli = (s, ...args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [s.id.startsWith('c_') ? GOD : SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: s.home, SOULS_REPLICA_PKG: process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, BRAIN_MODE: 'fake' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
  p.on('exit', () => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { fail(new Error(`${args.join(' ')}: ${out}${err}`)); } });
});
/** Its status once its body is in a copy of now; else what its client last said, and its log's end. */
async function worn(s) {
  let r;
  try { return await until('its body in a copy of now', async () => { r = await ask(s, { op: 'status', worn: true }); return r.connected && r.body && r.worn !== 'unread' ? r : null; }); } catch (e) {
    const { connected, body, worn: w, say, sequence } = r ?? {};
    throw new Error(`${e.message}: ${JSON.stringify({ connected, body, worn: w, say, sequence })}\n${readFileSync(s.rt.log, 'utf8').split('\n').slice(-25).join('\n')}`);
  }
}

/** The home of `id`, by its token, and its client's files. */
function homeFor(id, token, name) {
  const home = join(dir, id, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://127.0.0.1:${way.port}/v2/ws` } }, ...(name ? { souls: { [id]: { name, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, entry] of ENTRIES) writeFileSync(join(home, 'kinds', to), entry);
  const s = { home, id, rt: runtimeOf(home, id) };
  daemons.push(s.rt);
  return s;
}
/** A Soul in the world, as born. */
async function inWorld(name) {
  const token = tokens[next++], s = homeFor(`s_${token.split('.')[0].slice('soul-'.length)}`, token, name);
  await cli(s, 'status');
  await worn(s);
  return s;
}
/** A Soul in the world, in the body `pip`. */
async function inPip(name) {
  const s = await inWorld(name);
  assert.equal((await cli(s, 'wear', 'pip')).ok, true);
  return Object.assign(s, { pip: (await until('pip is on', async () => { const r = await worn(s); return r.worn === 'body' ? r : null; })).body });
}

before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const folder = join(dir, 'world'), entries = join(dir, 'entries'), bodies = join(dir, 'bodies.json');
  mkdirSync(entries);
  for (const [to, entry] of ENTRIES) writeFileSync(join(entries, to), entry);
  writeFileSync(bodies, JSON.stringify({ format: 'souls/bodies/1', bodies: [{ preset: 'pip', hash: '01'.repeat(32), size: 'medium', height: 1500, hover: 0 }] }));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '6', '--at', '5,5', '--entries', entries, '--bodies', bodies, '--creator', creator]);
  tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  way = await wayTo(gateway);
  sees = await inWorld('Birch');
  god = homeFor(`c_${creator}`, godToken);
  await cli(god, 'status');
  await ready(god.rt);
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  way?.close();
  await stopThenRemove(procs, dir);
});

test('in a body, a look is refused with the command that takes it off; with it, the same Soul is in again as a person', { timeout: 120_000 }, async () => {
  const s = wren = await inPip('Wren');
  const refused = await cli(s, 'look', 'set', 'casual');
  assert.equal(refused.ok === true && refused.phase === 'done', false);
  assert.match(JSON.stringify(refused), /look set <look> --rejoin/);
  const done = await cli(s, 'look', 'set', 'casual', '--rejoin');
  assert.deepEqual([done.ok, done.phase, done.rejoined], [true, 'done', true], JSON.stringify(done));
  const now = await worn(s);
  assert.deepEqual([now.soul, now.worn, now.body !== s.pip], [s.id, 'look', true]);
  const again = await cli(s, 'look', 'set', 'punk', '--rejoin');
  assert.deepEqual([again.ok, again.code, again.try], [false, 'rejoin-no-body-worn', 'look set punk'], 'a person needs no leaving');
  assert.equal((await worn(s)).body, now.body);
});

test('a look said in part comes back whole, as `look set` alone sends it', { timeout: 120_000 }, async () => {
  const s = await inPip('Robin'), file = join(dir, 'short.json');
  writeFileSync(file, '{"height":1.6}');
  const done = await cli(s, 'look', 'set', file, '--rejoin');
  assert.deepEqual([done.ok, done.rejoined], [true, true], JSON.stringify(done));
  const fields = JSON.stringify(await ask(s, { op: 'fields', node: (await worn(s)).body })), has = (t) => fields.includes(Buffer.from(t).toString('hex'));
  assert.ok(has('"height":1.6') && has('"hair"'), fields.slice(0, 600));
});

test('another Soul sees it by its name, once, in its new body', { timeout: 120_000 }, async () => {
  const seen = await until('Wren in the copy of another', async () => {
    const all = (await ask(sees, { op: 'find', words: 'Wren', limit: 5, kinds: true })).found?.filter((r) => r.name === 'Wren');
    return all?.length ? all : null;
  });
  assert.deepEqual(seen.map((r) => r.id), [(await worn(wren)).body]);
});

test('the connection is cut before the world took the leave: it goes on by itself', { timeout: 120_000 }, async () => {
  const s = await inPip('Rook');
  way.swallow = true;
  const going = cli(s, 'look', 'set', 'casual', '--rejoin');
  await until('the leave went', () => JSON.parse(readFileSync(s.rt.state, 'utf8')).rejoin?.leave);
  way.cut();
  way.swallow = false;
  await going;
  assert.equal((await until('a person', async () => { const r = await worn(s); return r.worn === 'look' ? r : null; }, 60_000)).soul, s.id);
});

test('the client is stopped while the Soul is outside: started again, it brings it in as a person', { timeout: 120_000 }, async () => {
  const s = await inPip('Finch');
  assert.equal((await cli(s, 'act', 'life:leave', '--wait')).phase, 'done');
  await ask(s, { op: 'stop' });
  await until('the client gone', () => ask(s, { op: 'status' }).then(() => false, () => true));
  const state = JSON.parse(readFileSync(s.rt.state, 'utf8'));
  writeFileSync(s.rt.state, JSON.stringify({ ...state, rejoin: { params: '{"preset":"casual"}', as: 'casual', old: s.pip, out: true, at: 0 } }));
  // Outside still, for its client gets no word through: whatever the world heard from it first would bear it in pip again.
  way.swallow = true;
  await cli(s, 'status');
  for (const first of [['say', 'hello'], ['act', 'life:join']]) {
    const said = await cli(s, ...first);
    assert.deepEqual([said.ok, said.code, said.sent, said.try], [false, 'rejoin-going', false, 'look set casual --rejoin'], JSON.stringify(said));
  }
  way.cut();
  way.swallow = false;
  assert.equal((await worn(s)).worn, 'look');
  await until('it is done with it', () => JSON.parse(readFileSync(s.rt.state, 'utf8')).rejoin === undefined);
});

test('seated it is told to rise; what it holds is laid down and named, and stays in the world', { timeout: 180_000 }, async () => {
  const s = await inPip('Lark');
  const ground = (await cli(god, 'describe')).nodes.find((n) => /:ground$/.test(n.kind)).id;
  const place = async (kind, at) => { const o = await cli(god, 'place', kind, '--in', ground, '--at', at); assert.equal(o.ok, true, JSON.stringify(o)); return Object.values(o.names)[0]; };
  const chair = await place('eden:chair', '9,0,5'), candle = await place('eden:candle', '7,0,8');
  await until('both in its copy', async () => (await cli(s, 'object', chair)).ok && (await cli(s, 'object', candle)).ok);
  const done = async (...act) => { const o = await cli(s, 'act', ...act, '--wait'); assert.equal(o.phase, 'done', JSON.stringify(o)); };
  await done(`walk:${candle}`);
  await done('pick_up', candle);
  await done(`sit:${chair}`);
  const seated = await cli(s, 'look', 'set', 'casual', '--rejoin');
  assert.deepEqual([seated.ok, seated.code, seated.sent, seated.try], [false, 'rejoin-busy', false, 'act rise --wait'], JSON.stringify(seated));
  assert.equal((await worn(s)).body, s.pip, 'nothing changed');
  await done('rise');
  const out = await cli(s, 'look', 'set', 'casual', '--rejoin');
  assert.deepEqual([out.ok, out.phase, out.laid_down?.map((h) => h.id)], [true, 'done', [candle]], JSON.stringify(out));
  assert.equal((await worn(s)).worn, 'look');
  assert.equal((await cli(s, 'look', '--fresh')).holding, 'nothing');
  assert.equal((await cli(god, 'describe')).nodes.find((n) => n.id === candle)?.parent, ground, 'on the ground');
});
