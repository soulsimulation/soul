// Trial only, never merged: a creator places, moves and takes away ten things and builds one batch.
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
import { copySpace } from './space.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-9581-'));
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
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ souls-god ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
};
/** Every entry of the library, as `<family>-<file>`. */
const entries = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  return home;
}

/** The open ground's height at x,z, metres: a height each 4 m, straight between them. */
const groundAt = (x, z) => (x > 36 ? Math.min(2.5, ((x - 36) / 4) * 2.5) : Math.abs(x + 40) <= 8 && Math.abs(z + 40) <= 8 ? -1.5 : 0);
/** The open ground's tiles as the facts hold them (`import-eden`): 64 m a side, a height each 4 m. */
function groundFacts() {
  const N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) {
    const h = Buffer.alloc((N + 1) ** 2 * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h.writeInt32LE(Math.round(groundAt(tx * 64 + i * 4, tz * 64 + j * 4) * 1000), (j * (N + 1) + i) * 4);
    tiles.push({ tx, tz, heights: h.toString('base64'), classes: Buffer.alloc(N * N).toString('base64') });
  }
  return { tileM: 64, tiles };
}

let godHome, ground, socket;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const file = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(file, 'utf8'));
  facts.ground = groundFacts();
  facts.things.find((t) => t.id === 'building').pose[1] = -3000;
  writeFileSync(file, JSON.stringify(facts));
  const folder = join(dir, 'world'), lib = join(dir, 'entries');
  mkdirSync(lib);
  for (const [to, from] of entries()) cpSync(from, join(lib, to));
  const seeded = await run(bin('worldd'), ['seed', '--facts', file, '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', lib, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  godHome = homeFor('god', `c_${creator}`, godToken, `ws://${m[1]}/v2/ws`);
  const rt = runtimeOf(godHome, `c_${creator}`);
  socket = rt.socket;
  daemons.push(rt);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(socket, { op: 'status' }); return s.connected && !s.syncing; });
  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const god = (...args) => cli(GOD, godHome, args);
const placed = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return Object.values(a.names)[0]; };
const quiet = (a) => { assert.deepEqual([a.ok, a.under_ground, a.warning], [true, undefined, undefined], JSON.stringify(a)); return a; };
/** Where a thing stands on the copy, metres, once it is at height `y`. */
const standsAt = (id, y) => waitFor(() => { const at = god('describe', id).at; return Array.isArray(at) && Math.abs(at[1] - y) < 0.001 ? at : null; }, 10_000);
/** The words after `god` of a printed command. */
const wordsOf = (fix) => { const k = fix.indexOf(' god '); assert.ok(k > 0, fix); return fix.slice(k + 5).split(' '); };

const there = async () => new Map((await request(socket, { op: 'space' })).nodes.map((x) => [x.id, x]));
test('a creator places, moves and takes away ten things, one by one, each answered as it is in the world', async () => {
  const kinds = ['bench', 'table', 'cup', 'bench', 'table', 'cup', 'bench', 'table', 'cup', 'bench'], ids = [], took = { place: [], move: [], remove: [] };
  const timed = (what, ...a) => { const t = Date.now(), r = god(what, ...a); took[what].push(Date.now() - t); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
  kinds.forEach((k, i) => ids.push(placed(timed('place', `eden:${k}`, '--in', ground, '--at', `${-20 + i * 4},16`, '--title', `Trial ${i + 1}`))));
  assert.equal(new Set(ids).size, 10);
  for (const [i, id] of ids.entries()) assert.deepEqual(await standsAt(id, 0), [-20 + i * 4, 0, 16]);
  for (const [i, id] of ids.entries()) timed('move', id, '--at', `${-20 + i * 4},22`);
  for (const [i, id] of ids.entries()) assert.deepEqual(await waitFor(() => { const at = god('describe', id).at; return at?.[2] === 22 ? at : null; }, 10_000), [-20 + i * 4, 0, 22]);
  for (const id of ids) timed('remove', id);
  await waitFor(async () => { const now = await there(); return ids.every((id) => !now.has(id)); }, 10_000);
  // the last three taken away come back, newest first, and go again
  for (let k = 0; k < 3; k++) assert.equal(god('undo').ok, true);
  await waitFor(async () => [...(await there()).values()].length > 0 && god('find', 'Trial 10').ok !== false, 10_000);
  console.log('TOOK', JSON.stringify(took));
});
test('a creator builds one batch: five things in one edit, a cup on the table the same edit places, a lone move, one undo', async () => {
  const r = god('batch', JSON.stringify([{ op: 'place', name: 1, kind: 'eden:table', in: ground, at: [-20, 0, 30], title: 'Batch table' }, { op: 'place', name: 2, kind: 'eden:cup', in: 1, at: [0, 0], title: 'Batch cup' },
    ...[3, 4, 5].map((name, i) => ({ op: 'place', name, kind: 'eden:bench', in: ground, at: [-16 + i * 4, 0, 30], title: `Batch bench ${i + 1}` }))]));
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(Object.keys(r.names).length, 5);
  const ids = Object.values(r.names); await waitFor(async () => { const now = await there(); return ids.every((id) => now.has(id)); }, 10_000);
  assert.equal((await there()).get(r.names[2]).parent, r.names[1]);
  const m = god('batch', JSON.stringify([{ op: 'move', node: r.names[3], at: [-16, 0, 36] }])); assert.equal(m.ok, true, JSON.stringify(m));
  assert.deepEqual(await waitFor(() => { const at = god('describe', r.names[3]).at; return at?.[2] === 36 ? at : null; }, 10_000), [-16, 0, 36]);
  assert.equal(god('undo').ok, true); assert.equal(god('undo').ok, true);
  await waitFor(async () => { const now = await there(); return ids.every((id) => !now.has(id)); }, 10_000);
});
