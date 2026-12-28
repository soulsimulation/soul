// soulsimulation/soulsimulation#9581, on a real local world: a bench put 3 m under the ground is still made, and its answer
// says how far under it is and the command that stands it on the ground; that command, run as printed, puts it on the
// lawn. And soulsimulation/soulsimulation#9634: a thing given no height stands on the ground, by every verb that takes
// none. The world is N2's test world with an open ground of its own: a lawn at height 0, a hill of 2.5 m in the east, up a
// slope from x 36 to 40, a pond's hollow of 1.5 m round -40,-40, and its building of two storeys 3 m down, so its first
// floor of rooms lies under the lawn. Only a creator, no Soul. Run as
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
  const facing = await turnOf(cup);
  quiet(god('move', cup, '--at', '0.2,0.1'));
  assert.deepEqual(await waitFor(() => { const at = god('describe', cup).at; return at[0] === 0.2 ? at : null; }, 10_000), [0.2, was[1], 0.1]);
  assert.deepEqual(await turnOf(cup), facing);
});

test('a cup moved past its table\'s edge is said to be in the air; the command, run as printed, sets it on the lawn, or upstairs on the room\'s own floor', async () => {
  const nodes = (await request(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const rooms = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(q) - height(p));
  assert.ok(height(rooms[0]) - height(rooms.at(-1)) > 2, `a room upstairs: ${rooms.map(height)} m`);
  const space = copySpace(nodes), middle = space.toLocal(rooms[0].id, space.planOf(rooms[0].id).centre).map((v) => (v / 1000).toFixed(2)).join(',');
  for (const [where, at] of [[ground, '26,26'], [rooms[0].id, middle]]) {
    const table = placed(quiet(god('place', 'eden:table', '--in', where, '--at', at))), cup = placed(quiet(god('place', 'eden:cup', '--in', table, '--at', '0,0')));
    await waitFor(() => { const c = god('describe', cup).at; return Array.isArray(c) && c[1] > 0.5 ? c : null; }, 10_000);
    const off = god('move', cup, '--at', '0,1.2');
    assert.deepEqual([off.ok, off.off_top?.map((o) => o.id)], [true, [cup]], JSON.stringify(off));
    const words = wordsOf(off.off_top[0].fix);
    assert.equal(words[words.indexOf('--in') + 1], where, off.warning);
    const back = quiet(god(...words)), now = back.moved.now;
    const stands = await waitFor(() => { const c = god('describe', now).at; return Array.isArray(c) ? c : null; }, 10_000);
    assert.equal((await request(socket, { op: 'space' })).nodes.find((n) => n.id === now)?.parent, where);
    if (where === ground) await onTheGround([now], 'the cup off its table');
    else assert.ok(Math.abs(stands[1]) < 0.01, `on the room's floor: ${stands}`);
  }
});

/** Every one of the things `ids` stands on the ground under it, to the millimetre; `over`: its own origin so far over it, m. */
async function onTheGround(ids, what, over = 0) {
  for (const id of ids) {
    const at = await waitFor(() => { const a = god('describe', id).at; return Array.isArray(a) ? a : null; }, 10_000);
    assert.ok(Math.abs(at[1] - over - groundAt(at[0], at[2])) <= 0.0015, `${what}: ${id} at ${at}, the ground there at ${groundAt(at[0], at[2])}`);
  }
}
const turnOf = async (id) => (await request(socket, { op: 'space' })).nodes.find((n) => n.id === id).rot.map(Number);

test('#9634: a scene across the foot of the hill, on it and in the hollow: each thing on the ground under it, one edit, one undo', async () => {
  for (const at of ['38,20', '70,30', '-40,-40', '20,30']) {
    const a = quiet(god('scene', 'place', 'games-table', '--at', at)), scene = JSON.parse(readFileSync(resolve(v2, 'scenes/games-table.json'), 'utf8'));
    await onTheGround(scene.ops.filter((o) => o.in === 'spot').map((o) => a.things[o.name]), `games-table at ${at}`);
    if (at !== '38,20') continue;
    const ys = new Set(await Promise.all(scene.ops.filter((o) => o.in === 'spot').map((o) => god('describe', a.things[o.name]).at[1])));
    assert.ok(ys.size > 2, `they stand at ${[...ys]}: on a slope`);
    assert.equal(god('undo').ok, true);
    await waitFor(async () => { const ids = new Set((await request(socket, { op: 'space' })).nodes.map((n) => n.id)); return Object.values(a.things).every((id) => !ids.has(id)); }, 10_000);
  }
});

test('#9634: near and beside a thing on the slope, in the hollow or up on a deck stand on the ground; up a storey, on that floor', async () => {
  const slope = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '39,-6'))), bed = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '-40,-46')));
  const deck = placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', '10,3,-14')));
  for (const [words, what] of [[['--near', slope], 'near, on the slope'], [['--beside', slope, '--dir', 'w', '--dist', '2'], 'beside, down the slope'], [['--near', bed], 'in the hollow'], [['--near', deck], 'near a thing 3 m up']]) {
    const checked = quiet(god('check', 'place', 'eden:cup', ...words)), a = quiet(god('place', 'eden:cup', ...words));
    if (a.chose) assert.deepEqual([a.chose, a.chose.at.length], [checked.chose, 2]);
    await onTheGround([placed(a)], what);
  }
  const nodes = (await request(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const upstairs = nodes.find((n) => /:room$/.test(String(n.kind).split('@')[0]) && Math.abs(height(n)) < 0.01 && /:floor$/.test(String(byId.get(n.parent)?.kind).split('@')[0]) && byId.get(byId.get(n.parent).parent)?.pos?.[1] < 0);
  assert.ok(upstairs, 'a room of the upper storey');
  const cup = placed(quiet(god('place', 'eden:cup', '--inside', upstairs.id)));
  const at = await waitFor(() => god('describe', cup).at, 10_000);
  assert.equal(at[1], 0, 'on its room\'s own floor');
});

test('#9634: a move with a height and no facing, and one near a thing, keep the way it faces; a facing given turns it', async () => {
  const id = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '50,-40', '--facing', 'e')));
  await standsAt(id, 2.5);
  const east = await turnOf(id);
  assert.notDeepEqual(east, [2 ** 30, 0, 0, 0]);
  assert.equal(god('move', id, '--at', '52,2.5,-40').ok, true);
  assert.deepEqual([(await waitFor(() => { const a = god('describe', id).at; return a[0] === 52 ? a : null; }, 10_000)), await turnOf(id)], [[52, 2.5, -40], east]);
  const post = placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', '30,-40')));
  quiet(god('move', id, '--near', post));
  await standsAt(id, 0);
  assert.deepEqual(await turnOf(id), east);
  assert.equal(god('move', id, '--at', '30,0,-46', '--facing', 's').ok, true);
  await waitFor(() => god('describe', id).at[2] === -46, 10_000);
  assert.deepEqual(await turnOf(id), [2 ** 30, 0, 0, 0]);
});

test('#9634: a scene saved on the slope stands on the level lawn and on the slope again', async () => {
  const ids = ['37,40', '39,40'].map((at) => placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', at))));
  await onTheGround(ids, 'the two cups');
  assert.equal(god('scene', 'save', 'two-cups', '--around', ...ids, '--what', 'Two cups on a slope.').ok, true);
  assert.deepEqual(JSON.parse(readFileSync(join(godHome, 'scenes', 'two-cups.json'), 'utf8')).ops.map((o) => o.at[1]), [0, 0]);
  for (const at of ['25,45', '38,50']) await onTheGround(Object.values(quiet(god('scene', 'place', 'two-cups', '--at', at)).things), `two cups at ${at}`);
});

test('a rack bay is refused on the slope, with the nearest flat ground; it goes down there, and on the flat top of the hill', async () => {
  const was = (await request(socket, { op: 'space' })).nodes.length;
  const no = god('scene', 'place', 'rack-bay', '--at', '38,-60');
  assert.deepEqual([no.ok, no.code, no.most_m], [false, 'scene.uneven', 0.02], JSON.stringify(no));
  // 2.5 m of height in 4 m of slope, and places over half a metre from the plan's middle along it
  assert.ok(no.uneven_m > 0.3, `${no.uneven_m} m`);
  assert.equal((await request(socket, { op: 'space' })).nodes.length, was, 'nothing was placed');
  for (const at of [no.nearest.at.join(','), '70,-60']) {
    const a = quiet(god('scene', 'place', 'rack-bay', '--at', at));
    assert.equal(a.placed, 14);
    // The world lays a loose frame on its side: its origin, in the middle of its 76 mm column, is half of that up
    const frames = [a.things.frame_1, a.things.frame_2], others = Object.values(a.things).filter((id) => !frames.includes(id));
    assert.equal(others.length, 12);
    await onTheGround(others, `rack-bay at ${at}`);
    await onTheGround(frames, `rack-bay's frames at ${at}`, 0.038);
  }
});

// soulsimulation/soulsimulation#11484: a thing put on a pier belonged to the ground under it, where no Soul could reach it.
test('what is laid along a line takes its title in the same command', () => {
  const pier = placed(god('place', 'eden:pier', '--path', '[[-20,60],[-20,80]]', '--width', '6', '--title', 'the long pier'));
  assert.equal(god('describe').nodes.find((n) => n.id === pier).name, 'the long pier');
});
test('a thing placed at a point on a pier stands in the pier\'s own deck, on its planks, with no parent named or the ground named', { todo: 'until the kit pins an engine with soulsimulation/soulsimulation#11070' }, async () => {
  const pier = god('describe').nodes.find((n) => n.name === 'the long pier').id;
  const deck = await waitFor(() => god('describe').nodes.find((n) => n.parent === pier && n.kind.startsWith('eden:floor')), 10_000);
  for (const words of [['--at', '-20,70'], ['--in', ground, '--at', '-18,72'], ['--at', '-22,74', '--facing', 'e']]) {
    const a = quiet(god('place', 'eden:bench', ...words)), id = placed(a), thing = god('describe', id);
    assert.deepEqual(a.stands_in, [{ id, in: deck.id, on: pier, where: 'on the deck of "the long pier"' }]);
    assert.equal(thing.in[0].id, deck.id);
    assert.ok(thing.at[1] > 0.05 && thing.at[1] < 0.6, `on the planks: ${thing.at}`);
  }
  assert.equal(god('check', 'place', 'eden:bench', '--at', '-20,78').ok, true, 'a check chooses the same');
});
test('a thing placed at a point on open ground stands in the ground, with no parent named', () => {
  const free = quiet(god('place', 'eden:bench', '--at', '-30,70'));
  assert.equal(free.stands_in, undefined);
  assert.equal(god('describe', placed(free)).in[0].id, ground);
});

// soulsimulation/soulsimulation#11484: a path has no solids, so the world takes a cottage across it; the answer says so.
test('a cottage across a path is made and told so, by a check too, and the command it prints, run as printed, stands it clear', async () => {
  const path = placed(god('place', 'eden:footpath', '--path', '[[-90,100],[-50,100]]', '--width', '3', '--title', 'the mill path'));
  await waitFor(() => god('describe').nodes.some((n) => n.id === path), 10_000);
  const words = ['place', 'eden:cottage', '--at', '-70,101', '--title', 'Mill cottage'], over = [[path, 'path']];
  const said = god('check', ...words);
  assert.deepEqual([said.ok, said.crosses?.[0].over.map((w) => [w.id, w.what])], [true, over], JSON.stringify(said));
  const a = god(...words), id = placed(a);
  assert.deepEqual(a.crosses.map((c) => [c.id, c.over.map((w) => [w.id, w.what])]), [[id, over]], JSON.stringify(a));
  assert.ok(a.warning.includes('the mill path') && a.warning.includes(a.crosses[0].fix), a.warning);
  await waitFor(() => god('describe').nodes.some((n) => n.id === id), 10_000);
  const moved = god(...wordsOf(a.crosses[0].fix));
  assert.deepEqual([moved.ok, moved.crosses], [true, undefined], JSON.stringify(moved));
  // a bench at the path's edge is meant so
  assert.equal(god('place', 'eden:bench', '--at', '-55,101').crosses, undefined);
});

// soulsimulation/soulsimulation#11484: the guide's own first commands for a wish, as they stand there: a free spot, the
// rough masses with the kit in the command's own words; then the finer kit under the same name takes its place.
test('a wish begins as the guide says: rough masses on the free spot, then a finer kit where they stood', async () => {
  const guide = readFileSync(join(v2, 'skills/creator.md'), 'utf8');
  const [, size] = /god free (\S+) --near 0,0/.exec(guide), [, kit] = /define-kit '([^']+)' --ns mine --place --at/.exec(guide);
  const spot = god('free', size, '--near', '0,0').at;
  assert.ok(Array.isArray(spot), 'a free spot');
  const rough = quiet(god('define-kit', kit, '--ns', 'mine', '--place', '--at', spot.join(',')));
  assert.equal(rough.ok, true, JSON.stringify(rough));
  const first = placed(rough.placed);
  await waitFor(() => god('describe').nodes.some((n) => n.id === first), 10_000);
  const finer = JSON.parse(kit);
  finer.shapes.push({ kind: 'sweep', path: [[0, 9.5, 1.2], [0, 12.5, 3.2]], r: 0.1 });
  const again = god('define-kit', JSON.stringify(finer), '--ns', 'mine');
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.notEqual(again.defines[0], rough.defines[0]);
  const swapped = god('select', '--ids', first, '--replace', 'mine:radio_dish');
  assert.equal(swapped.ok, true, JSON.stringify(swapped));
  const there = await waitFor(() => { const all = god('describe').nodes.filter((n) => n.kind.startsWith('mine:radio_dish')); return all.length === 1 && all[0].id !== first && all[0]; }, 10_000);
  const { at, revision } = god('describe', there.id);
  assert.ok(Math.hypot(at[0] - spot[0], at[2] - spot[1]) < 0.01, `${at} for ${spot}`);
  assert.ok(again.defines[0].startsWith(`mine:radio_dish@1220${revision.split('@')[1]}`), `${revision} is the finer one, ${again.defines[0]}`);
});

// soulsimulation/soulsimulation#11656: one meant for the ground at a point in a room belonged to the ground under the house.
test('a thing put at a point in a room is the room\'s, whichever way the point was said, and the answer names the room and the house', async () => {
  const nodes = (await request(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const rooms = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(p) - height(q)), low = rooms[0], house = (r) => byId.get(byId.get(r.parent).parent).id, up = rooms.filter((r) => house(r) === house(low)).at(-1), space = copySpace(nodes);
  assert.ok(height(up) - height(low) > 2, `two storeys: ${rooms.map(height)} m`);
  const spot = (r, off = 0) => space.planOf(r.id).centre.map((v) => v + off);
  assert.equal(god('about', low.id, '--title', 'Kitchen').ok, true);
  assert.equal(god('about', house(low), '--title', 'The Townhouse').ok, true);
  await waitFor(() => { const all = god('describe').nodes; return [low.id, house(low)].every((id) => /Kitchen|Townhouse/.test(all.find((n) => n.id === id).name)); }, 10_000);
  const [x, z] = spot(low, 0.6), at = `${x.toFixed(2)},${z.toFixed(2)}`, inKitchen = (a, id) => {
    assert.deepEqual(a.stands_in, [{ id, in: low.id, on: house(low), where: 'in Kitchen of "The Townhouse"' }], JSON.stringify(a));
    assert.equal(god('describe', id).in[0].id, low.id);
  };
  assert.equal(god('check', 'place', 'eden:cup', '--in', ground, '--at', at).stands_in?.[0]?.where, 'in Kitchen of "The Townhouse"', 'a check says it first');
  for (const words of [['--at', at], ['--in', ground, '--at', at]]) {
    const a = quiet(god('place', 'eden:cup', ...words));
    inKitchen(a, placed(a));
    assert.equal(god('undo').ok, true);
  }
  const bench = god('make', '--name', 'mine:short_bench', '--like', 'eden:bench', '--width', '1', '--place', '--at', at);
  assert.equal(bench.ok, true, JSON.stringify(bench));
  inKitchen(bench.placed, placed(bench.placed));
  // the height given names the storey
  const [ux, uz] = spot(up, -0.6), a = quiet(god('place', 'eden:cup', '--in', ground, '--at', `${ux.toFixed(2)},${height(up).toFixed(2)},${uz.toFixed(2)}`));
  assert.equal(god('describe', placed(a)).in[0].id, up.id);
  assert.match(a.stands_in[0].where, / of "The Townhouse", 1 floor up$/);
  // a small scene goes in the room too, as `--in` it, clear of the cups that stand in the middle of it
  const [mx, mz] = space.toLocal(low.id, spot(low)), cups = god('scene', 'place', 'two-cups', '--at', space.pointOf(low.id, [mx, 0, mz - 3000]).map((v) => v.toFixed(2)).join(','));
  assert.deepEqual([cups.ok, cups.in], [true, low.id], JSON.stringify(cups));
});

// soulsimulation/soulsimulation#11684: a thing moved into a room was the lawn's still, and one moved out of it the room's.
test('a thing moved to a point belongs to what is there: into a room, about in it, out of it, one undo; two at once are named', async () => {
  const nodes = (await request(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n])), space = copySpace(nodes);
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const house = (r) => byId.get(byId.get(r.parent).parent).id, rooms = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(p) - height(q)), up = rooms.filter((r) => house(r) === house(rooms[0])).at(-1), [x, z] = space.planOf(up.id).centre; // over the stairs: the spots are beside them
  const under = rooms.find((r) => r.parent === rooms[0].parent && Math.hypot(space.planOf(r.id).centre[0] - x, space.planOf(r.id).centre[1] - z) < 0.01); // the room below it
  const words = (p) => p.map((v) => v.toFixed(3)).join(','), inRoom = (p) => words(space.toLocal(up.id, p).map((v) => v / 1000)), parent = (id) => god('describe', id).in[0].id;
  const like = async (id, turn) => assert.ok((await turnOf(id)).every((c, k) => Math.abs(c - turn[k]) <= 8), `${await turnOf(id)} is ${turn}`);
  const cup = placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', '24,60', '--facing', 'e'))), east = await turnOf(cup);
  assert.equal(parent(cup), ground);
  // the height given names the storey; with none it is the one level with where the thing stood
  const first = god('check', 'move', cup, '--at', words([x, height(up), z - 1.3]));
  assert.match(first.moved?.where ?? '', / of "The Townhouse", 1 floor up$/, `a check says it first: ${JSON.stringify(first)}`);
  const a = quiet(god('move', cup, '--at', words([x, height(up), z - 1.3]))), inside = a.moved.now;
  assert.deepEqual([a.moved.was, a.moved.where, parent(inside), god('describe', inside).at[1]], [cup, first.moved.where, up.id, 0]);
  const about = quiet(god('move', inside, '--at', inRoom([x + 0.2, z - 1.3])));
  assert.deepEqual([about.moved, parent(inside)], [undefined, up.id], 'within its room it is the same thing');
  const b = quiet(god('move', inside, '--at', inRoom([24, 62]))), outside = b.moved.now;
  assert.deepEqual([b.moved.where, parent(outside)], ['on the open ground', ground]);
  await onTheGround([outside], 'the cup out of the house');
  await like(outside, east);
  assert.equal(god('undo').ok, true);
  await waitFor(() => { const d = god('describe', inside); return d.ok !== false && d.in[0].id === up.id; }, 10_000);
  // several at once go as asked, each named with the command that gives it to the room
  const two = ['26,60', '26.4,60'].map((at) => placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', at))));
  const both = god('move', ...two, '--by', words([x - 0.8 - 26, z - 1.3 - 60]));
  assert.deepEqual([both.ok, both.off_floor?.map((t) => [t.id, t.of, t.in])], [true, two.map((id) => [id, ground, under.id])], JSON.stringify(both));
  assert.ok(both.warning.includes(both.off_floor[0].fix), both.warning);
  for (const t of both.off_floor) assert.equal(parent(quiet(god(...wordsOf(t.fix))).moved.now), under.id);
  // what holds a thing is moved as asked too, and the answer says what to take off it
  const table = placed(quiet(god('place', 'eden:table', '--in', ground, '--at', '30,60'))), on = placed(quiet(god('place', 'eden:cup', '--in', table, '--at', '0,0')));
  const full = god('check', 'move', table, '--at', words([x, z + 1.6]));
  assert.deepEqual([full.moved, full.off_floor?.[0]?.holds], [undefined, [on]], JSON.stringify(full));
});
test('a bench moved off a pier onto the lawn is the lawn\'s, and the pier\'s again back on its planks', { todo: 'until the kit pins an engine with soulsimulation/soulsimulation#11070' }, async () => {
  const nodes = god('describe').nodes, pier = nodes.find((n) => n.name === 'the long pier').id, deck = nodes.find((n) => n.parent === pier && n.kind.startsWith('eden:floor'));
  const bench = placed(quiet(god('place', 'eden:bench', '--at', '-20,66'))), parent = (id) => god('describe', id).in[0].id;
  const off = quiet(god('move', bench, '--by', '-8,0'));
  assert.deepEqual([off.moved.where, parent(off.moved.now)], ['on the open ground', ground]);
  const back = quiet(god('move', off.moved.now, '--by', '8,0'));
  assert.deepEqual([back.moved.where, parent(back.moved.now)], ['on the deck of "the long pier"', deck.id]);
});
