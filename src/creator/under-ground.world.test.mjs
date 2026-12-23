// soulsimulation/soulsimulation#9581, on a real local world: a bench put 3 m under the ground is still made, and its answer
// says how far under it is and the command that stands it on the ground; that command, run as printed, puts it on the
// lawn. The world is N2's test world with an open ground of its own: a lawn at height 0, a hill of 2.5 m in the east, and
// its building 3 m down, so its first floor of rooms lies under the lawn. Only a creator, no Soul. Run as
// places.world.test.mjs is run. Its own folder under the OS temp dir.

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

/** The open ground's tiles as the facts hold them (`import-eden`): 64 m a side, a height each 4 m, the hill from x 40 on. */
function groundFacts() {
  const N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) {
    const h = Buffer.alloc((N + 1) ** 2 * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h.writeInt32LE(tx * 64 + i * 4 >= 40 ? 2500 : 0, (j * (N + 1) + i) * 4);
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

test('the bench 3 m under the ground is made, with its depth and a command that, run as printed, stands it on the lawn', async () => {
  const a = god('place', 'eden:bench', '--in', ground, '--at', '14,-3,14', '--title', 'Buried bench'), id = placed(a);
  assert.deepEqual(a.under_ground.map(({ id: i, metres, at }) => [i, metres, at]), [[id, 3, [14, 14]]]);
  assert.ok(a.warning.startsWith('3.0 m under the ground at 14,14') && a.warning.includes(a.under_ground[0].fix), a.warning);
  await standsAt(id, -3);
  quiet(god(...wordsOf(a.under_ground[0].fix)));
  assert.deepEqual(await standsAt(id, 0), [14, 0, 14]);
});

test('move into the ground answers the same, on the hill by the hill\'s height; the command keeps the way it faces', async () => {
  const id = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '60,20', '--facing', 'e')));
  assert.deepEqual(await standsAt(id, 2.5), [60, 2.5, 20]);
  const turnOf = async () => (await request(socket, { op: 'space' })).nodes.find((n) => n.id === id).rot;
  const facing = await turnOf();
  assert.notDeepEqual(facing.map(Number), [2 ** 30, 0, 0, 0]);
  const said = god('check', 'move', id, '--at', '62,0,20', '--facing', 'e');
  assert.deepEqual([said.ok, said.under_ground?.[0]?.metres], [true, 2.5], 'a check says it first');
  const a = god('move', id, '--at', '62,0,20', '--facing', 'e');
  assert.deepEqual([a.ok, a.under_ground?.[0]?.id, a.under_ground?.[0]?.metres], [true, id, 2.5], JSON.stringify(a));
  await standsAt(id, 0);
  quiet(god(...wordsOf(a.under_ground[0].fix)));
  assert.deepEqual(await standsAt(id, 2.5), [62, 2.5, 20]);
  assert.deepEqual(await turnOf(), facing);
});

test('one set partly into the ground, one on a floor under the lawn and one in its room get no warning', async () => {
  quiet(god('place', 'eden:bench', '--in', ground, '--at', '20,-0.4,14'));
  const nodes = (await request(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const room = nodes.find((n) => /:room$/.test(String(n.kind).split('@')[0]) && Math.abs(height(n) + 3) < 0.01);
  assert.ok(room, 'a room whose floor is 3 m under the lawn');
  const spot = copySpace(nodes).planOf(room.id).centre.map((v) => v.toFixed(2));
  quiet(god('place', 'eden:cup', '--in', room.id, '--at', '0.5,0,0.5'));
  quiet(god('place', 'eden:cup', '--in', ground, '--at', `${spot[0]},-3,${spot[1]}`));
  // the same height under the open lawn is named
  assert.equal(god('place', 'eden:cup', '--in', ground, '--at', '26,-3,14').under_ground?.length, 1);
});

test('move --at x,z of a cup on a table keeps it on the table\'s top, facing as it did', async () => {
  const table = placed(quiet(god('place', 'eden:table', '--in', ground, '--at', '26,20'))), cup = placed(quiet(god('place', 'eden:cup', '--in', table, '--at', '0,0', '--facing', 'e')));
  const was = await waitFor(() => { const at = god('describe', cup).at; return Array.isArray(at) ? at : null; }, 10_000);
  assert.ok(was[1] > 0.5, `the world stood it on the top: ${was}`);
  const turnOf = async () => (await request(socket, { op: 'space' })).nodes.find((n) => n.id === cup).rot, facing = await turnOf();
  quiet(god('move', cup, '--at', '0.2,0.1'));
  assert.deepEqual(await waitFor(() => { const at = god('describe', cup).at; return at[0] === 0.2 ? at : null; }, 10_000), [0.2, was[1], 0.1]);
  assert.deepEqual(await turnOf(), facing);
});

test('a scene placed on the hill at height 0 names its things, each with its command', async () => {
  const a = god('scene', 'place', 'games-table', '--at', '70,30');
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.ok(a.under_ground?.length > 0 && a.under_ground.every((r) => r.metres === 2.5 && r.fix), JSON.stringify(a.under_ground));
  quiet(god('scene', 'place', 'games-table', '--at', '20,30'));
});
