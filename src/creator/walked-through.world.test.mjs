// A creator's own shapes are walked through where they leave a way (soulsimulation/soulsimulation#11703), on a real local
// world: the test world, a creator and one Soul. A wall with a gateway, made of shapes: the Soul walks through the gateway;
// the same wall as one box of its size, as every such kind was before: the Soul goes round. Under a roof on four posts it
// stands in the middle; a crate stays closed. Run as places.world.test.mjs is run (the kit's world programs, or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11703-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(50);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/body/humanoid.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const box = (at, size) => ({ kind: 'box', at, size });
const WALL = [box([-2.6, 1.2, 0], [2.8, 2.4, 0.3]), box([2.6, 1.2, 0], [2.8, 2.4, 0.3]), box([0, 2.6, 0], [8, 0.4, 0.4])];
const ROOF = [...[[-2, -2], [2, -2], [2, 2], [-2, 2]].map(([x, z]) => box([x, 1.25, z], [0.2, 2.5, 0.2])), box([0, 2.6, 0], [4.6, 0.2, 4.6])];
let ground, body;
const put = (kind, at) => { const placed = cli(GOD, godHome, ['place', kind, '--in', ground, '--at', at]); assert.equal(placed.ok, true, JSON.stringify(placed)); };
/** One kind of `shapes`, defined as a creator's agent does it, and a thing of it at `at`: what the definition said of walking. */
function stands(name, shapes, at) {
  const file = join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify({ name, shapes }));
  const defined = cli(GOD, godHome, ['define-kit', file, '--ns', 'mine']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  put(`mine:${name}`, at);
  return defined.walk?.[`mine:${name}`];
}
const where = () => cli(GOD, godHome, ['describe', body]).at;
/** Walks to `x`, `z` and gives where the body was seen on the way, and at the end. */
async function walks(x, z) {
  const way = [where()], sent = cli(SOULS, soulHome, ['walk', `${x},${z}`]);
  if (!sent.ok) return way;
  for (const until = Date.now() + 60_000; Date.now() < until; await sleep(100)) {
    way.push(where());
    const p = way.at(-1), still = way.slice(-10);
    if (still.length === 10 && still.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.01)) return way;
  }
  return way;
}
const near = (p, x, z) => Math.hypot(p[0] - x, p[2] - z) < 0.5;

test('a Soul walks through the gateway in a wall of shapes, and round the same wall when it is one box', { timeout: 240_000 }, async () => {
  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const b = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  body = typeof b === 'string' ? b : b.id;
  assert.match(stands('gateway', WALL, '12,0,8'), /^open: a Soul walks through it, 2\.\d+ m wide and 2\.4 m high/);
  assert.ok(near((await walks(12, 5)).at(-1), 12, 5));
  const through = await walks(12, 11);
  assert.ok(near(through.at(-1), 12, 11), JSON.stringify(through.at(-1)));
  assert.ok(through.every((p) => Math.abs(p[0] - 12) < 1.2), `through the gateway: ${JSON.stringify(through)}`);

  // as before: one box of its size
  const file = join(dir, 'closed.json'), mm = (v) => Math.round(v * 1000);
  writeFileSync(file, JSON.stringify({ format: 'souls-entry/1', kind: 'mine:closed', owner: 'thing', geometry: { bounds_mm: [8000, 2800, 400], solids_mm: [[0, 0, 4000, 200, 0, 0, 2800]] },
    looks: { shape: { shapes: WALL.map((s) => ({ ...s, at: s.at.map(mm), size: s.size.map(mm) })) } }, text: { card: 'A wall.' } }));
  assert.equal(cli(GOD, godHome, ['define', file]).ok, true);
  put('mine:closed', '12,0,14');
  const round = await walks(12, 17);
  assert.ok(near(round.at(-1), 12, 17) && round.some((p) => Math.abs(p[0] - 12) > 3.5), `round it: ${JSON.stringify(round)}`);
});

test('an arch with low, wide foot stones: a Soul walks through it and stands under it, on flat land too', { timeout: 240_000 }, async () => {
  const box = (at, size, yaw) => ({ kind: 'box', at, size, yaw });
  const feet = [-1.6, 1.6].flatMap((x) => [box([x, 0.09, 0], [0.9, 0.18, 1.3], 0.03 * Math.sign(x)), ...Array.from({ length: 40 }, (_, i) => box([x + 0.3 * Math.sin(i), 0.3 + i * 0.052, 0.4 * Math.cos(i * 1.7)], [0.3, 0.2, 0.3], i))]);
  assert.match(stands('old_arch', [...feet, box([0, 2.7, 0], [4, 0.4, 1], 0)], '26,0,8'), /^open: a Soul walks through it/);
  assert.ok(near((await walks(26, 5)).at(-1), 26, 5));
  const through = await walks(26, 11);
  assert.ok(near(through.at(-1), 26, 11) && through.every((p) => Math.abs(p[0] - 26) < 1.2), `through the arch: ${JSON.stringify(through)}`);
  assert.ok(near((await walks(26, 8)).at(-1), 26, 8), 'and stands under it');
});

test('a Soul stands under a roof on posts, and never in a crate', { timeout: 240_000 }, async () => {
  assert.match(stands('roof', ROOF, '20,0,8'), /^open: /);
  assert.ok(near((await walks(20, 8)).at(-1), 20, 8), 'in its middle');
  assert.match(stands('crate', [box([0, 0.6, 0], [1.4, 1.2, 1.4])], '20,0,14'), /^solid as one box/);
  const to = await walks(20, 14);
  assert.ok(to.every((p) => Math.abs(p[0] - 20) > 0.7 || Math.abs(p[2] - 14) > 0.7), `not in it: ${JSON.stringify(to.at(-1))}`);
});
