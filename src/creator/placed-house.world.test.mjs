// soulsimulation/soulsimulation#11591, on a real local world: what a creator and a Soul meet at a house of the library placed while the world
// runs. Its rooms go by their names, and on ground too uneven to walk in the answer says so, with a command that, run as printed,
// moves it to where a Soul walks in. It comes furnished, and one undo takes that back with the house. The world is N2's test
// world with the whole library and an open ground of its own: a lawn at height 0 and a slope of 2.5 m from x 36 to 44. One Soul
// and a creator. Run as places.world.test.mjs is run. Its own folder under the OS temp dir.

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
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const GOD = join(here, 'souls-god.mjs');
const SOULS = join(here, '../cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-placed-house-'));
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
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
/** Every entry of the library, as `<family>-<file>`. */
const entries = () => readdirSync(KINDS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((d) => readdirSync(join(KINDS, d.name)).filter((f) => f.endsWith('.json')).map((f) => [`${d.name}-${f}`, join(KINDS, d.name, f)]));
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: 'Wren', world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  return home;
}

/** The open ground's height at x,z, metres: a height each 4 m, straight between them. */
const groundAt = (x) => (x > 36 ? Math.min(2.5, ((x - 36) / 8) * 2.5) : 0);
/** The open ground's tiles as the facts hold them (`import-eden`): 64 m a side, a height each 4 m. */
function groundFacts() {
  const N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) {
    const h = Buffer.alloc((N + 1) ** 2 * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h.writeInt32LE(Math.round(groundAt(tx * 64 + i * 4) * 1000), (j * (N + 1) + i) * 4);
    tiles.push({ tx, tz, heights: h.toString('base64'), classes: Buffer.alloc(N * N).toString('base64') });
  }
  return { tileM: 64, tiles };
}

let godHome, soulHome, ground, body;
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
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`, soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  godHome = homeFor('god', `c_${creator}`, godToken, gateway);
  soulHome = homeFor('soul', soulId, soulToken, gateway);
  daemons.push(runtimeOf(godHome, `c_${creator}`), runtimeOf(soulHome, soulId));
  god('status'); soul('status');
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  ground = nodes().find((n) => /:ground$/.test(plain(n.kind))).id;
  assert.equal(soul('act', 'life:join').ok, true);
  body = await waitFor(() => soul('status').body, 20_000);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const god = (...args) => cli(GOD, godHome, args), soul = (...args) => cli(SOULS, soulHome, args);
const plain = (kind) => String(kind).split('@')[0], nodes = () => god('describe').nodes;
const placed = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return a.names[1]; };
/** Whether `n` is in `id`, however deep, on the rows `all`. */
const within = (all, n, id) => { for (let k = n; k; k = all.find((x) => x.id === k.parent)) if (k.id === id) return true; return false; };
const roomsOf = (all, id) => all.filter((n) => /:room$/.test(plain(n.kind)) && within(all, n, id));
const done = (a) => { assert.equal(a.phase ?? a.final ?? a.result, 'done', JSON.stringify(a).slice(0, 800)); return a; };
/** The Soul goes to `room` of the house, and stands in the house then. */
async function goesTo(house, room) {
  await waitFor(() => { const all = soul('find', house).found ?? []; return all.some((f) => f.id === house); }, 20_000);
  done(soul('act', `go_to_room:${house}`, `room=${room}`, '--wait'));
  await waitFor(() => { const all = nodes(); return within(all, all.find((n) => n.id === body), house); }, 10_000);
}

test('the rooms of a cottage placed while the world runs go by their names, for the creator and for a Soul', async () => {
  const id = placed(god('place', 'eden:cottage', '--in', ground, '--at', '16,24'));
  const rooms = await waitFor(() => { const r = roomsOf(nodes(), id); return r.length === 3 ? r : null; }, 10_000);
  assert.deepEqual(rooms.map((r) => r.name).sort(), ['Bedroom', 'Kitchen', 'Living room']);
  const kitchen = rooms.find((r) => r.name === 'Kitchen').id;
  await waitFor(() => soul('find', 'kitchen').found?.some((f) => f.id === kitchen && f.name === 'Kitchen'), 20_000);
  await goesTo(id, 'kitchen');
});

test('a cottage on a slope whose land is kept is placed, and said to be shut; the command, run as printed, moves it to where a Soul walks in', async () => {
  const at = ['eden:cottage', '--in', ground, '--at', '38,-20', '--keep-land'], first = god('check', 'place', ...at).no_way_in;
  assert.match(first?.[0]?.say ?? '', /^nobody can walk into this cottage: .* the nearest free place where one can is .* m away$/, JSON.stringify(first));
  const a = god('place', ...at), id = placed(a), [shut] = a.no_way_in;
  assert.deepEqual([shut.id, shut.kind], [id, 'eden:cottage']);
  const words = shut.fix.slice(shut.fix.indexOf(' god ') + 5).split(' ');
  assert.deepEqual(words.slice(0, 3), ['move', id, '--at'], shut.fix);
  assert.ok(Number(words[3].split(',')[0]) < 33, `on the lawn: ${words[3]}`);
  const moved = god(...words);
  assert.deepEqual([moved.ok, moved.no_way_in], [true, undefined], JSON.stringify(moved));
  await goesTo(id, 'living');
});

/** What stands in each room of a house, by the room's name: `{ Kitchen: ['chair', ...] }`, but for what the house itself came with. */
const OWN = /:(door|window|arch|doorway|stairs)$/;
const standsIn = (all, id) => Object.fromEntries(roomsOf(all, id).map((r) => [r.name, all.filter((n) => n.id !== r.id && !OWN.test(plain(n.kind)) && n.id !== body && within(all, n, r.id)).map((n) => plain(n.kind).replace(/^.*:/, ''))]));

test('a cottage comes furnished in every room, with --bare in none; a Soul goes in and sits down; one undo takes back house and furniture, one redo brings both', async () => {
  const bare = god('place', 'eden:cottage', '--in', ground, '--at', '16,-20', '--bare'), empty = placed(bare);
  assert.deepEqual([bare.furnished, bare.furnish], [undefined, `its rooms are empty: \`furnish ${empty}\` puts in what belongs there`]);
  await waitFor(() => roomsOf(nodes(), empty).length === 3, 10_000);
  assert.deepEqual(standsIn(nodes(), empty), { Bedroom: [], Kitchen: [], 'Living room': [] });

  // in the square, clear of the first cottage; the test world's hall begins at z 42
  const a = god('place', 'eden:cottage', '--in', ground, '--at', '16,8'), id = placed(a);
  assert.match(a.furnished ?? '', /^its rooms got \d+ things: .*; one undo takes back house and furniture; `--bare` places a house empty$/, JSON.stringify(a));
  const put = Number(/got (\d+)/.exec(a.furnished)[1]);
  const stands = await waitFor(() => { const s = standsIn(nodes(), id); return Object.values(s).flat().length >= put ? s : null; }, 10_000);
  assert.equal(Object.values(stands).flat().length, put, JSON.stringify(stands));
  assert.ok(stands.Bedroom.some((k) => /bed|bunk/.test(k)) && ['stove', 'sink'].every((k) => stands.Kitchen.includes(k)) && stands['Living room'].includes('armchair'), JSON.stringify(stands));
  assert.deepEqual(standsIn(nodes(), empty), { Bedroom: [], Kitchen: [], 'Living room': [] }, 'a house that stands is left as it is');

  const gone = () => waitFor(() => !nodes().some((n) => n.id === id), 10_000);
  const undone = god('undo');
  assert.equal(undone.ok, true, JSON.stringify(undone));
  await gone();
  assert.ok(nodes().some((n) => n.id === empty), 'the house placed before it stays');
  assert.equal(god('redo').ok, true);
  await waitFor(() => { const all = nodes(); return all.some((n) => n.id === id) && Object.values(standsIn(all, id)).flat().length === put; }, 10_000);

  await goesTo(id, 'kitchen');
  // a kitchen of 2.2 by 2.7 m has no room for a table: the Soul uses the sink there and sits down in the living room
  const all = nodes(), inRoom = (room, kind) => all.find((n) => plain(n.kind) === kind && within(all, n, roomsOf(all, id).find((r) => r.name === room).id)), sink = inRoom('Kitchen', 'eden:sink'), chair = inRoom('Living room', 'eden:armchair');
  done(soul('act', `walk:${sink.id}`, '--wait'));
  done(soul('act', `turn_on:${sink.id}`, '--wait'));
  done(soul('act', `sit:${chair.id}`, '--wait'));
  done(soul('act', 'rise', '--wait'));
  done(soul('walk', '16,14', '--wait'));
  assert.equal(god('undo').ok, true, 'after somebody was in it');
  await gone();
});

test('soulsimulation/soulsimulation#11568: a cottage on a slope gets level ground in the same edit, a Soul walks in, and one undo takes back both', async () => {
  const high = async () => (await request(daemons[0].socket, { op: 'space', heights: [28, 32, 36, 40, 44, 48, 52].map((x) => [x * 1000, 46_000]) })).heights, before = await high();
  assert.ok(before.every(Number.isFinite), JSON.stringify(before));
  // the test world's square reaches to 30,30: the bank of a cottage at 40,20 would bend its edge, so that ground is left alone
  assert.match(god('check', 'place', 'eden:cottage', '--in', ground, '--at', '40,20').land, /^the ground under it is not level, and was left as it is: .*square \(.+\) is where the ground would change$/);
  const a = god('place', 'eden:cottage', '--in', ground, '--at', '40,46'), id = placed(a);
  assert.match(a.land, /^the ground under it was levelled, so that Souls walk in: /);
  assert.equal(a.no_way_in, undefined);
  assert.notDeepEqual(await high(), before);
  for (const room of ['living', 'kitchen', 'bedroom']) await goesTo(id, room);
  done(soul('act', 'walk:20,20', '--wait'));
  assert.equal(god('undo').ok, true);
  assert.deepEqual([await high(), nodes().some((n) => n.id === id)], [before, false]);
});
