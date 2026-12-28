// soulsimulation/soulsimulation#11484, on a real local world: what `god free` says of the ground is so. The world is N2's test
// world with an open ground of its own: a lawn at height 0 that falls 1.5 m to the south from z 12 to z 28. The spot it
// gives there "falls 0.6 m to the south": a Soul that walks to its four corners stands that much lower at the southern two,
// and a bench on it and a stool at each corner stand on the ground so. On the lawn it says flat, and the Soul stands level.
// And where visitors arrive follows the creator's own `arrival`. Run as under-ground.world.test.mjs is run. Fake minds; its
// own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? join(root, 'kit/share/content/kinds');
const GOD = join(here, 'souls-god.mjs'), SOULS = join(here, '../cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-ground-words-'));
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
async function waitFor(f, ms = 30_000, what = 'it') {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out: ${what}`);
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 1200)}`);
  return JSON.parse(last);
};
/** Every entry of the library, as `<family>-<file>`. */
const entries = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: 'Wren', world: 'local' } } } : {}) })); // a Soul arrives once it has a name
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  const rt = runtimeOf(home, id);
  daemons.push(rt);
  return { home, socket: rt.socket };
}

/** The open ground's height at z, metres: the lawn, then 1.5 m down over 16 m to the south. */
const groundAt = (z) => -1.5 * Math.min(1, Math.max(0, (z - 12) / 16));
/** The open ground's tiles as the facts hold them (`import-eden`): 64 m a side, a height each 4 m. */
function groundFacts() {
  const N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) {
    const h = Buffer.alloc((N + 1) ** 2 * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h.writeInt32LE(Math.round(groundAt(tz * 64 + j * 4) * 1000), (j * (N + 1) + i) * 4);
    tiles.push({ tx, tz, heights: h.toString('base64'), classes: Buffer.alloc(N * N).toString('base64') });
  }
  return { tileM: 64, tiles };
}

let maker, soul;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const file = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(file, 'utf8'));
  facts.ground = groundFacts();
  writeFileSync(file, JSON.stringify(facts));
  const folder = join(dir, 'world'), lib = join(dir, 'entries');
  mkdirSync(lib);
  for (const [to, from] of entries()) cpSync(from, join(lib, to));
  const seeded = await run(bin('worldd'), ['seed', '--facts', file, '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', lib, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`;
  soul = homeFor('soul', `s_${soulToken.split('.')[0].slice('soul-'.length)}`, soulToken, gateway);
  maker = homeFor('god', `c_${creator}`, godToken, gateway);
  cli(SOULS, soul.home, ['status']);
  cli(GOD, maker.home, ['status']);
  for (const { socket } of [soul, maker]) await waitFor(async () => { const s = await request(socket, { op: 'status' }); return s.connected && !s.syncing; }, 30_000, 'both copies');
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const god = (...args) => cli(GOD, maker.home, args);
const lineOf = (a, first) => { assert.equal(a.ok, true, JSON.stringify(a)); return a.ground.find((l) => l.startsWith(first)); };
const near = (p, q, m) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= m;
/** Where a thing or a body stands, as the world has it: [x, y, z] m, or null while the creator's copy has none. */
const standing = (id) => { const { at } = god('describe', id); return Array.isArray(at) ? at : null; };
/** The Soul walks to x,z, and where its body stands there: at rest, the same twice. */
async function walked([x, z]) {
  const a = cli(SOULS, soul.home, ['walk', `${x},${z}`, '--wait']);
  assert.equal(a.ok, true, JSON.stringify(a));
  const { body: b } = cli(SOULS, soul.home, ['status']), body = b.id ?? b;
  let was = null;
  return waitFor(() => { const p = standing(body), still = p && was && Math.hypot(...p.map((v, i) => v - was[i])) < 0.001; was = p; return still && near([p[0], p[2]], [x, z], 0.6) ? p : null; }, 60_000, `the Soul at ${x},${z}`);
}
const cornersOf = ([x, z], [w, d]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [x + (u * w) / 2, z + (k * d) / 2]);
/** How much lower the southern two of four corners lie than the northern two, m. */
const fallOf = (ys) => (ys[0] + ys[1] - ys[2] - ys[3]) / 2;

test('where it says the ground falls to the south, a Soul at the corners, a bench and four stools stand so', async () => {
  const a = god('free', '4x6', '--near', '26,20'), line = lineOf(a, 'Ground: ');
  const said = /^Ground: falls to the south: ([\d.]+) m between the highest and the lowest of 9 points, up to 3 m apart; about 9 in 100; corners north-west 0\.6, north-east 0\.6, south-east 0, south-west 0 m over the lowest\.$/.exec(line);
  assert.ok(said, line);
  const metres = Number(said[1]), corners = cornersOf(a.at, a.size), bodies = [];
  for (const c of corners) bodies.push(await walked(c));
  assert.ok(Math.abs(fallOf(bodies.map((p) => p[1])) - metres) < 0.15, `said ${metres} m to the south; the Soul stood at ${JSON.stringify(bodies)}`);
  for (const [x, y, z] of bodies) assert.ok(Math.abs(y - groundAt(z)) < 0.05, `the Soul's feet at ${x},${y},${z}, the ground there at ${groundAt(z)}`);

  await walked([a.at[0] + 8, a.at[1]]); // out of the way of what is placed
  const put = async (kind, [x, z], title) => { const p = god('place', kind, '--at', `${x},${z}`, '--title', title); assert.equal(p.ok, true, JSON.stringify(p)); return waitFor(() => standing(Object.values(p.names)[0]), 10_000, title); };
  const bench = await put('eden:bench', a.at, 'the bench'), stools = [];
  for (const [i, c] of corners.entries()) stools.push(await put('eden:stool', c, `stool ${i + 1}`));
  assert.ok(Math.abs(fallOf(stools.map((p) => p[1])) - metres) < 0.1, `said ${metres} m to the south; the stools stand at ${JSON.stringify(stools)}`);
  assert.ok(bench[1] < stools[0][1] && bench[1] > stools[2][1], `the bench at ${bench[1]} m, between ${stools[2][1]} and ${stools[0][1]} m`);
});

test('where it says flat, the Soul stands level at the corners', async () => {
  const a = god('free', '4x4', '--near', '26,-8'), line = lineOf(a, 'Ground: ');
  assert.match(line, /^Ground: flat \(0 cm between the highest and the lowest of 9 points, up to 2 m apart\)\.$/);
  const ys = [];
  for (const c of cornersOf(a.at, a.size)) ys.push((await walked(c))[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) < 0.02, `level: ${ys}`);
});

test('where visitors arrive is the place the creator names, and the host\'s point again once that is cleared', async () => {
  const lineNow = () => lineOf(god('free', '4x4', '--near', '26,-8'), 'Visitors arrive ') ?? '';
  const host = lineNow();
  assert.match(host, /, at -?[\d.]+,-?[\d.]+\.$/);
  const square = god('name-place', 'Arrival Square', '--rect', '26,-28,8,8').place;
  await waitFor(() => god('describe').nodes.some((n) => n.id === square.id), 10_000, 'the square');
  assert.equal(god('arrival', square.id).ok, true);
  await waitFor(() => lineNow().startsWith(`Visitors arrive at Arrival Square (${square.id}), `) && lineNow().endsWith(', at 26,-28.'), 10_000, 'the square is told');
  assert.equal(god('arrival', '--clear').ok, true);
  await waitFor(() => lineNow() === host, 10_000, 'the host\'s point again');
});
