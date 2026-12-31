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
import { current, currentFrom, ready } from '../../test/there.mjs';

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
const cli = (path, home, args) => current(args, () => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ souls-god ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
});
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
  await ready(rt);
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
  const turnOf = async () => (await currentFrom(socket, { op: 'space' })).nodes.find((n) => n.id === id).rot;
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
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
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
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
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
    assert.equal((await currentFrom(socket, { op: 'space' })).nodes.find((n) => n.id === now)?.parent, where);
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
const turnOf = async (id) => (await currentFrom(socket, { op: 'space' })).nodes.find((n) => n.id === id).rot.map(Number);

test('#9634: a scene across the foot of the hill, on it and in the hollow: each thing on the ground under it, one edit, one undo', async () => {
  for (const at of ['38,20', '70,30', '-40,-40', '20,30']) {
    const a = quiet(god('scene', 'place', 'games-table', '--at', at)), scene = JSON.parse(readFileSync(resolve(v2, 'scenes/games-table.json'), 'utf8'));
    await onTheGround(scene.ops.filter((o) => o.in === 'spot').map((o) => a.things[o.name]), `games-table at ${at}`);
    if (at !== '38,20') continue;
    const ys = new Set(await Promise.all(scene.ops.filter((o) => o.in === 'spot').map((o) => god('describe', a.things[o.name]).at[1])));
    assert.ok(ys.size > 2, `they stand at ${[...ys]}: on a slope`);
    assert.equal(god('undo').ok, true);
    await waitFor(async () => { const ids = new Set((await currentFrom(socket, { op: 'space' })).nodes.map((n) => n.id)); return Object.values(a.things).every((id) => !ids.has(id)); }, 10_000);
  }
});

test('#9634: near and beside a thing on the slope, in the hollow or up on a deck stand on the ground; up a storey, on that floor', async () => {
  const slope = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '39,-6'))), bed = placed(quiet(god('place', 'eden:bench', '--in', ground, '--at', '-40,-46')));
  const high = god('place', 'eden:cup', '--in', ground, '--at', '10,3,-14'), deck = placed(high); // it hangs there, and the answer says so
  assert.match(high.warning, /hangs in the air/);
  for (const [words, what] of [[['--near', slope], 'near, on the slope'], [['--beside', slope, '--dir', 'w', '--dist', '2'], 'beside, down the slope'], [['--near', bed], 'in the hollow'], [['--near', deck], 'near a thing 3 m up']]) {
    const checked = quiet(god('check', 'place', 'eden:cup', ...words)), a = quiet(god('place', 'eden:cup', ...words));
    if (a.chose) assert.deepEqual([a.chose, a.chose.at.length], [checked.chose, 2]);
    await onTheGround([placed(a)], what);
  }
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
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
  const was = (await currentFrom(socket, { op: 'space' })).nodes.length;
  const no = god('scene', 'place', 'rack-bay', '--at', '38,-60');
  assert.deepEqual([no.ok, no.code, no.most_m], [false, 'scene.uneven', 0.02], JSON.stringify(no));
  // 2.5 m of height in 4 m of slope, and places over half a metre from the plan's middle along it
  assert.ok(no.uneven_m > 0.3, `${no.uneven_m} m`);
  assert.equal((await currentFrom(socket, { op: 'space' })).nodes.length, was, 'nothing was placed');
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
test('a thing placed at a point on a pier stands in the pier\'s own deck, on its planks, with no parent named or the ground named', async () => {
  const pier = god('describe').nodes.find((n) => n.name === 'the long pier').id;
  const deck = await waitFor(() => god('describe').nodes.find((n) => n.parent === pier && n.kind.startsWith('eden:floor')), 10_000);
  for (const words of [['--at', '-20,70'], ['--in', ground, '--at', '-18,72'], ['--at', '-22,74', '--facing', 'e']]) {
    const a = quiet(god('place', 'eden:bench', ...words)), id = placed(a), thing = god('describe', id);
    assert.deepEqual(a.stands_in, [{ id, in: deck.id, on: pier, where: 'on the deck of "the long pier"', ...(words.includes('--in') ? { not_in: ground } : {}) }]);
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

// soulsimulation/soulsimulation#12090: a path has no solids, so the world takes a cottage across it, and who walks there comes to its walls.
test('a cottage asked for on a path stands beside it, by a check too; --exact makes it across and says so, and the command it prints, run as printed, stands it clear', async () => {
  const path = placed(god('place', 'eden:footpath', '--path', '[[-90,100],[-50,100]]', '--width', '3', '--title', 'the mill path'));
  await waitFor(() => god('describe').nodes.some((n) => n.id === path), 10_000);
  const asked = ['place', 'eden:cottage', '--at', '-70,101', '--title', 'Mill cottage'], words = [...asked, '--exact'], over = [[path, 'path']];
  const would = god('check', ...asked);
  assert.deepEqual([would.ok, would.shifted?.from, would.crosses], [true, [-70, 101], undefined], JSON.stringify(would));
  assert.match(would.says, / would stand at /);
  const beside = god(...asked), clear = placed(beside);
  assert.deepEqual([beside.shifted?.at, beside.crosses], [would.shifted.at, undefined], JSON.stringify(beside));
  assert.ok(beside.says.startsWith('done: ') && beside.says.includes('the mill path'), beside.says);
  await waitFor(() => god('describe').nodes.some((n) => n.id === clear), 10_000);
  god('remove', clear);
  await waitFor(() => !god('describe').nodes.some((n) => n.id === clear), 10_000);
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
// rough masses with the kit in the command's own words; then the finer kit under the same name takes its place and that
// of the other one of it, in one edit, which one undo takes back, the kind too.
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
  const second = placed(god('place', 'mine:radio_dish', '--at', god('free', size, '--near', spot.join(',')).at.join(',')));
  // `describe` gives a thing's kind by its plain name, and its revision short: `mine:radio_dish@d4072203`
  const those = (kind) => god('describe').nodes.filter((n) => n.revision && kind.startsWith(n.revision.replace('@', '@1220'))).map((n) => n.id).sort();
  await waitFor(() => those(rough.defines[0]).length === 2, 10_000);
  const again = god('define-kit', JSON.stringify(finer), '--ns', 'mine', '--instead', first);
  assert.equal(again.ok, true, JSON.stringify(again));
  assert.notEqual(again.defines[0], rough.defines[0]);
  assert.deepEqual([Object.keys(again.replaced).sort(), again.now, again.stayed], [[first, second].sort(), again.replaced[first], undefined], JSON.stringify(again));
  await waitFor(() => those(again.defines[0]).length === 2 && !those(rough.defines[0]).length, 10_000);
  const { at, revision } = god('describe', again.now);
  assert.ok(Math.hypot(at[0] - spot[0], at[2] - spot[1]) < 0.01, `${at} for ${spot}`);
  assert.ok(again.defines[0].startsWith(`mine:radio_dish@1220${revision.split('@')[1]}`), `${revision} is the finer one, ${again.defines[0]}`);
  // the very same again changes nothing
  assert.equal(god('define-kit', JSON.stringify(finer), '--ns', 'mine', '--instead', again.now).sent, false);
  const back = god('undo');
  assert.equal(back.ok, true, JSON.stringify(back));
  await waitFor(() => those(rough.defines[0]).length === 2 && !those(again.defines[0]).length, 10_000);
  assert.ok(!Object.keys(god('describe').kinds).includes(again.defines[0]), 'and the finer kind is gone with it');
});

test('a cup in one\'s own stand stands on the finer one\'s top, which is higher', async () => {
  const file = join(dir, 'stand.json'), stand = (mm) => {
    writeFileSync(file, JSON.stringify({
      format: 'souls-entry/1', kind: 'mine:stand', owner: 'thing', geometry: { bounds_mm: [600, mm, 600], solids_mm: [[0, 0, 300, 300, 0, 0, mm]] }, children: { cup: { kind: 'eden:cup', most: 4 } },
      looks: { shape: { shapes: [{ kind: 'box', at: [0, mm / 2, 0], size: [600, mm, 600], round: 0, tint: 'wood', pitch: 0 }], round: 0, palette: { wood: '#8a5a34' }, tags: ['stand'] } },
      text: { card: 'A stand for cups.' }, card: { text: 'card', category: 'furniture' },
    }));
    return file;
  };
  const made = god('define', stand(700), '--place', '--at', '-60,60'), first = placed(made.placed);
  await waitFor(() => god('describe').nodes.some((n) => n.id === first), 10_000);
  const cup = placed(god('place', 'eden:cup', '--in', first, '--at', '0.1,0.7,0'));
  await waitFor(() => god('describe').nodes.some((n) => n.id === cup), 10_000);
  const again = god('define', stand(900), '--instead', first);
  assert.deepEqual([again.ok, Object.keys(again.contents ?? {}), again.off_top], [true, [cup], undefined], JSON.stringify(again));
  const now = await waitFor(() => { const n = god('describe', again.contents[cup]); return n.at ? n : null; }, 10_000);
  assert.deepEqual([now.in[0].id, now.at], [again.now, [0.1, 0.9, 0]]);
  assert.ok(!god('describe').nodes.some((n) => [first, cup].includes(n.id)), 'the cup is there once');
});

// soulsimulation/soulsimulation#11484: a spot that is taken was a refusal, a look for another and a second command.
test('a bench at a spot that is taken stands beside it, both spots said; --exact refuses, and it never steps onto a path', async () => {
  const first = placed(god('place', 'eden:bench', '--at', '-60,30'));
  await waitFor(() => god('describe').nodes.some((n) => n.id === first), 10_000);
  const count = () => god('describe').nodes.filter((n) => String(n.kind).startsWith('eden:bench')).length, was = count();
  const no = god('place', 'eden:bench', '--at', '-60,30', '--exact');
  assert.deepEqual([no.ok, no.code, no.shifted], [false, 'edit.overlaps-thing', undefined], JSON.stringify(no));
  const would = god('check', 'place', 'eden:bench', '--at', '-60,30');
  if (would.shifted) assert.match(would.says, /^bench would stand at /);
  assert.equal(count(), was, 'neither made one');
  const a = god('place', 'eden:bench', '--at', '-60,30');
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual([a.shifted.from, a.shifted.by_m > 0 && a.shifted.by_m <= 2], [[-60, 30], true]);
  assert.ok(a.says.startsWith('done: ') && a.says.includes(` is placed and stands at ${a.shifted.at.join(',')}, `), a.says);
  const there = await waitFor(() => { const n = god('describe', placed(a)); return n.at ? n : null; }, 10_000);
  assert.ok(Math.hypot(there.at[0] - a.shifted.at[0], there.at[2] - a.shifted.at[1]) < 0.02, `${there.at}`);
  const batch = god('batch', 'place eden:bench --at -50,40\nplace eden:bench --at -50,40\nplace eden:cup --at -50,30');
  // two of the same edit: the world names one of them, that one steps aside, the other stands at the spot
  assert.deepEqual([batch.made, batch.shifted?.map((s) => [[1, 2].includes(s.line), s.from])], [3, [[true, [-50, 40]]]], JSON.stringify(batch));
  // paths close by on both sides leave no ground beside this one that is not walked on
  for (const z of ['11', '13.4']) god('place', 'eden:footpath', '--path', `[[-80,${z}],[-40,${z}]]`, '--width', '1.4');
  await waitFor(() => god('describe').nodes.filter((n) => String(n.kind).startsWith('eden:footpath')).length >= 3, 10_000);
  const lamp = placed(god('place', 'eden:bench', '--at', '-60,12.2')); // it stands across the gap
  await waitFor(() => god('describe').nodes.some((n) => n.id === lamp), 10_000);
  const held = god('place', 'eden:bench', '--at', '-60,12.2');
  assert.deepEqual([held.ok, /Not taken by itself: it is /.test(held.detail)], [false, true], JSON.stringify(held));
});

// soulsimulation/soulsimulation#11484: in a room the world names the room beside the free spot, in its words.
test('a chair at a spot that is taken in a room stands beside it, up to half a metre off, in the same room; --exact refuses', async () => {
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const size = (n) => ((o) => (o?.length ? [0, 1].map((k) => Math.max(...o.map((p) => p[k])) - Math.min(...o.map((p) => p[k]))).reduce((a, b) => a * b) : 0))(n.outline);
  // the largest of the highest storey: each spot tried is well inside it (a bedroom's wall is 1.36 m from its middle)
  const [room] = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(q) - height(p) || size(q) - size(p)), space = copySpace(nodes);
  const [x, , z] = ((c) => (c.length === 3 ? c : [c[0], 0, c[1]]))(space.toLocal(room.id, space.planOf(room.id).centre).map((v) => v / 1000));
  const put = (at, ...more) => god('place', 'eden:chair', '--in', room.id, '--at', at.map((v) => v.toFixed(2)).join(','), ...more);
  let at = null, first = null;
  for (const [dx, dz] of [[0, -1.5], [0, 1.5], [0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const a = put([x + dx, z + dz], '--exact');
    if (a.ok && a.through_wall) god('remove', placed(a)); // a narrow room
    else if (a.ok) { at = [x + dx, z + dz]; first = placed(a); break; }
  }
  assert.ok(at, 'a free spot in the room');
  await waitFor(() => god('describe', first).at, 10_000);
  const wish = [at[0] + 0.3, at[1]], no = put(wish, '--exact');
  assert.deepEqual([no.ok, no.code, no.shifted], [false, 'edit.overlaps-thing', undefined], JSON.stringify(no));
  const a = put(wish), id = placed(a);
  assert.ok(a.shifted?.by_m > 0 && a.shifted.by_m <= 0.5, JSON.stringify(a));
  assert.ok(a.says.startsWith('done: ') && a.says.includes(` is placed and stands at ${a.shifted.at.join(',')}, `), a.says);
  const there = await waitFor(() => { const n = god('describe', id); return n.at ? n : null; }, 10_000);
  assert.ok(Math.hypot(there.at[0] - a.shifted.at[0], there.at[2] - a.shifted.at[1]) < 0.02, `${there.at}`);
  assert.equal((await currentFrom(socket, { op: 'space' })).nodes.find((n) => n.id === id)?.parent, room.id, 'in the same room');
});

// soulsimulation/soulsimulation#11484: a kit's kind takes nothing into itself, so what one put on one's own shelf was refused.
test('a cup put into a shelf of one\'s own stands on it, at that height, no part of it; a batch does the same', async () => {
  const kit = { name: 'plank_shelf', shapes: [{ kind: 'box', at: [0, 0.98, 0], size: [2, 0.04, 0.5] }, { kind: 'box', at: [-0.95, 0.48, 0], size: [0.1, 0.96, 0.5] }, { kind: 'box', at: [0.95, 0.48, 0], size: [0.1, 0.96, 0.5] }] };
  const made = quiet(god('define-kit', JSON.stringify(kit), '--ns', 'mine', '--place', '--at', '-20,60', '--facing', 'e'));
  assert.equal(made.ok, true, JSON.stringify(made));
  const shelf = placed(made.placed), self = await waitFor(() => { const n = god('describe', shelf); return n.at ? n : null; }, 10_000);
  const a = god('place', 'eden:cup', '--in', shelf, '--at', '0.5,1,0');
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual([a.stands.not_in, a.says.startsWith(`it stands at ${a.stands.at.join(',')} in ${a.stands.in}, `)], [shelf, true], JSON.stringify(a));
  const cup = await waitFor(() => { const n = god('describe', placed(a)); return n.at ? n : null; }, 10_000);
  assert.ok(Math.abs(cup.at[1] - self.at[1] - 1) < 0.02, `on the shelf: ${cup.at}, the shelf at ${self.at}`);
  assert.ok(Math.abs(cup.at[0] - self.at[0]) < 0.02 && Math.abs(Math.abs(cup.at[2] - self.at[2]) - 0.5) < 0.02, `turned with it: ${cup.at}`);
  const batch = god('batch', `place eden:cup --in ${shelf} --at -0.5,1,0`);
  assert.deepEqual([batch.made, batch.stands?.[0].not_in], [1, shelf], JSON.stringify(batch));
});

// soulsimulation/soulsimulation#11484: one taken spot refused a whole row, and a list longer than one edit was refused.
test('a row with a spot taken is placed but for that one; 300 things go as one build, and one undo takes them back', async () => {
  const count = (kind) => god('describe').nodes.filter((n) => String(n.kind).startsWith(kind)).length, ground = god('describe').nodes.find((n) => /^eden:ground(@|$)/.test(n.kind)).id;
  const first = placed(god('place', 'eden:bench', '--at', '-20,90'));
  await waitFor(() => god('describe').nodes.some((n) => n.id === first), 10_000);
  const was = count('eden:bench'), row = ['place', 'eden:bench', '--in', ground, '--at', '-20,0,90', '--row', '3', '--gap', '5'];
  const all = god(...row, '--exact');
  assert.deepEqual([all.ok, all.code, count('eden:bench')], [false, 'edit.overlaps-thing', was], JSON.stringify(all));
  const a = god(...row);
  assert.deepEqual([a.ok, a.left_out?.map((l) => l.n), Object.keys(a.names)], [true, [2], ['1', '3']], JSON.stringify(a));
  assert.ok(a.says.startsWith('placed 2 of 3; number 2 left out'), a.says);
  const cups = count('eden:cup'), ops = Array.from({ length: 300 }, (_, k) => ({ op: 'place', name: k + 1, kind: 'eden:cup', in: ground, at: [-140 + (k % 20), 0, 100 + Math.floor(k / 20)], on_ground: true }));
  const long = god('batch', JSON.stringify(ops));
  assert.deepEqual([long.ok, long.edits, Object.keys(long.names ?? {}).length], [true, 2, 300], JSON.stringify(long).slice(0, 600));
  await waitFor(() => count('eden:cup') === cups + 300, 20_000);
  const back = god(...long.undo.split(' '));
  assert.equal(back.ok, true, JSON.stringify(back));
  await waitFor(() => count('eden:cup') === cups, 20_000);
});

// soulsimulation/soulsimulation#11484: a building's part has one measure in a world, so a longer one was refused under its own name.
test('a building\'s part gets another measure under its own name: the loose ones and the empty site go out and come back, one undo; a built-in one is refused', async () => {
  const records = JSON.parse(readFileSync(join(v2, 'test/fixtures/structure/garden-shelter.json'), 'utf8')), rail = records.find((r) => r.kind === 'garden:rail');
  for (const r of records) assert.equal(god('define', JSON.stringify(r)).ok, true, r.kind);
  const a = placed(god('place', 'garden:rail', '--at', '-110,-60')), b = placed(god('place', 'garden:rail', '--at', '-110,-57')), site = placed(god('place', 'garden:shelter', '--at', '-110,-70'));
  const is = (id) => god('describe').nodes.find((n) => n.id === id), there = (id) => waitFor(() => { const n = god('describe', id); return Array.isArray(n.at) ? n : null; }, 10_000);
  const was = {};
  for (const id of [a, b, site]) was[id] = (await there(id)).at;
  // its looks alone: one edit, the site stays
  const looks = god('define', JSON.stringify({ ...rail, looks: { shape: { ...rail.looks.shape, palette: { wood: '#8a5a2b' } } } }), '--instead', a);
  assert.deepEqual([looks.ok, looks.edits, Object.keys(looks.replaced ?? {}).sort()], [true, undefined, [a, b].sort()], JSON.stringify(looks));
  const [a2, b2] = [looks.replaced[a], looks.replaced[b]];
  await there(b2);
  assert.ok(is(site), 'the site is the same one');
  // 60 mm longer: said first, then done
  const longer = { ...rail, geometry: { bounds_mm: [2460, 100, 100] }, points: { ...rail.points, end_w: { ...rail.points.end_w, at_mm: [-1230, 50, 0] }, end_e: { ...rail.points.end_e, at_mm: [1230, 50, 0] } } }, text = JSON.stringify(longer);
  const look = god('check', 'define', text, '--instead', a2);
  assert.deepEqual([look.ok, look.edits, !!is(a2)], [true, 2, true], JSON.stringify(look));
  assert.match(look.would, /^2 of garden:rail and 1 empty building site would go out and come back/);
  const done = god('define', text, '--instead', a2);
  assert.deepEqual([done.ok, done.edits, Object.keys(done.replaced ?? {}).sort(), Object.keys(done.sites ?? {}), done.defined_again], [true, 2, [a2, b2].sort(), [site], ['garden:shelter']], JSON.stringify(done));
  for (const [old, now] of [[a, done.replaced[a2]], [b, done.replaced[b2]], [site, done.sites[site]]]) assert.deepEqual((await there(now)).at, was[old], 'where the old one was');
  assert.equal(is(a2), undefined);
  // one undo: the old measure, under the old ids
  const back = god(...done.undo.split(' '));
  assert.equal(back.ok, true, JSON.stringify(back));
  for (const id of [a2, b2, site]) await there(id);
  assert.equal(is(done.replaced[a2]), undefined);
  // and again, as after an undo one may
  const again = god('define', text, '--instead', a2);
  assert.equal(again.ok, true, JSON.stringify(again));
  await there(again.sites[site]);
  // two frames and their rails that stand in the site (a frame alone nobody holds, and the world refuses it): the measure stays, and nothing is sent
  const frame = records.find((r) => r.kind === 'garden:frame'), stand = god('batch', JSON.stringify(['garden:frame', 'garden:frame', 'garden:rail', 'garden:rail'].map((kind, k) => ({ op: 'place', name: k + 1, kind, in: again.sites[site], slot: k + 1 }))));
  const post = placed(stand);
  await there(post);
  const no = god('define', JSON.stringify({ ...frame, geometry: { ...frame.geometry, bounds_mm: [1900, 1960, 100] } }), '--instead', post);
  assert.deepEqual([no.ok, no.code, no.sent], [false, 'part.built-in', false], JSON.stringify(no));
  assert.ok(is(post) && is(again.sites[site]), 'nothing changed');
});

test('#11609: a filled pond is said to be there still, and the command said takes it away; a ramp and a hill beside a thing are ground to stand on', async () => {
  const gone = (id) => waitFor(async () => !(await currentFrom(socket, { op: 'space' })).nodes.some((n) => n.id === id), 10_000), done = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return a; };
  const heightOn = async (at) => { const cup = placed(god('place', 'eden:cup', '--in', ground, '--at', at)); return (await waitFor(() => { const a = god('describe', cup).at; return Array.isArray(a) ? a : null; }, 10_000))[1]; };
  const pond = placed(god('land', 'pond', '--at', '-90,60', '--radius', '10', '--depth', '2'));
  await waitFor(() => god('describe', pond).ok, 10_000);
  const filled = done(god('land', 'fill', '--near', pond));
  assert.match(filled.did, new RegExp(`^over ${pond} itself: the ground is levelled to 0 m .*water ${pond} is still there, under the ground: .remove ${pond}. takes it away`));
  assert.ok(Math.abs(await heightOn('-90,60')) < 0.05, 'level again in its middle');
  done(god('remove', pond));
  await gone(pond);
  assert.match(done(god('land', 'ramp', '--path', '[[-110,-140],[-70,-140]]', '--height', '3', '--width', '12')).did, /^a ramp 40 m long and 12 m wide, 3 m up to its end at -70,-140/);
  assert.ok(Math.abs(await heightOn('-90,-140') - 1.5) < 0.3, 'half way up at half its length');
  const bench = placed(god('place', 'eden:bench', '--in', ground, '--at', '-90,-60')), hill = done(god('land', 'knoll', '--near', bench, '--radius', '16', '--height', '4')), at = /, its middle at ([-\d.]+,[-\d.]+)/.exec(hill.did)?.[1];
  assert.ok(hill.did.startsWith(`beside ${bench}, round `) && at, hill.did);
  assert.ok(await heightOn(at) > 3, 'the knoll is there');
  assert.deepEqual(god('describe', bench).at, [-90, 0, -60], 'and the bench where it was');
  const tree = god('place', 'eden:oak_tree', '--in', ground, '--at', '-90,0,90', '--size', '8');
  assert.match(tree.detail, /`select --ids <id> --size 1\.5` makes a thing that stands half as large again/);
});

// soulsimulation/soulsimulation#11656: one meant for the ground at a point in a room belonged to the ground under the house.
test('a thing put at a point in a room is the room\'s, whichever way the point was said, and the answer names the room and the house', async () => {
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n]));
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const rooms = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(p) - height(q)), low = rooms[0], house = (r) => byId.get(byId.get(r.parent).parent).id, up = rooms.filter((r) => house(r) === house(low)).at(-1), space = copySpace(nodes);
  assert.ok(height(up) - height(low) > 2, `two storeys: ${rooms.map(height)} m`);
  const spot = (r, off = 0) => space.planOf(r.id).centre.map((v) => v + off);
  assert.equal(god('about', low.id, '--title', 'Kitchen').ok, true);
  assert.equal(god('about', house(low), '--title', 'The Townhouse').ok, true);
  await waitFor(() => { const all = god('describe').nodes; return [low.id, house(low)].every((id) => /Kitchen|Townhouse/.test(all.find((n) => n.id === id).name)); }, 10_000);
  const [x, z] = spot(low, 0.6), at = `${x.toFixed(2)},${z.toFixed(2)}`, inKitchen = (a, id, named = false) => {
    assert.deepEqual(a.stands_in, [{ id, in: low.id, on: house(low), where: 'in Kitchen of "The Townhouse"', ...(named ? { not_in: ground } : {}) }], JSON.stringify(a));
    assert.equal(god('describe', id).in[0].id, low.id);
  };
  assert.equal(god('check', 'place', 'eden:cup', '--in', ground, '--at', at).stands_in?.[0]?.where, 'in Kitchen of "The Townhouse"', 'a check says it first');
  for (const words of [['--at', at], ['--in', ground, '--at', at]]) {
    // one said to be in the open ground is told so (`not-on-the-open-ground`)
    const a = god('place', 'eden:cup', ...words), named = words.includes('--in');
    assert.deepEqual([a.ok, a.under_ground, a.warning === undefined], [true, undefined, !named], JSON.stringify(a));
    if (named) assert.match(a.warning, /not on the open ground: the point given lies in that house/);
    inKitchen(a, placed(a), named);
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
  const nodes = (await currentFrom(socket, { op: 'space' })).nodes, byId = new Map(nodes.map((n) => [n.id, n])), space = copySpace(nodes);
  const height = (n) => { let y = 0; for (let k = n; k; k = byId.get(k.parent)) y += Number(k.pos?.[1] ?? 0) / 1e6; return y; };
  const house = (r) => byId.get(byId.get(r.parent).parent).id, rooms = nodes.filter((n) => /:room$/.test(String(n.kind).split('@')[0])).sort((p, q) => height(p) - height(q)), up = rooms.filter((r) => house(r) === house(rooms[0])).at(-1), [x, z] = space.planOf(up.id).centre; // over the stairs: the spots are beside them
  const words = (p) => p.map((v) => v.toFixed(3)).join(','), inRoom = (p) => words(space.toLocal(up.id, p).map((v) => v / 1000)), parent = (id) => god('describe', id).in[0].id;
  const like = async (id, turn) => assert.ok((await turnOf(id)).every((c, k) => Math.abs(c - turn[k]) <= 8), `${await turnOf(id)} is ${turn}`);
  const cup = placed(quiet(god('place', 'eden:cup', '--in', ground, '--at', '24,60', '--facing', 'e'))), east = await turnOf(cup);
  assert.equal(parent(cup), ground);
  // the height given names the storey; with none it is the one level with where the thing stood: this house is 3 m down, so its upper floor is level with the lawn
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
  assert.deepEqual([both.ok, both.off_floor?.map((t) => [t.id, t.of, t.in])], [true, two.map((id) => [id, ground, up.id])], JSON.stringify(both));
  assert.ok(both.warning.includes(both.off_floor[0].fix), both.warning);
  for (const t of both.off_floor) assert.equal(parent(quiet(god(...wordsOf(t.fix))).moved.now), up.id);
  // what holds a thing is moved as asked too, and the answer says what to take off it
  const table = placed(quiet(god('place', 'eden:table', '--in', ground, '--at', '30,60'))), on = placed(quiet(god('place', 'eden:cup', '--in', table, '--at', '0,0')));
  const full = god('check', 'move', table, '--at', words([x, z + 1.6]));
  assert.deepEqual([full.moved, full.off_floor?.[0]?.holds], [undefined, [on]], JSON.stringify(full));
});
test('a bench moved off a pier onto the lawn is the lawn\'s, and the pier\'s again back on its planks', async () => {
  const nodes = god('describe').nodes, pier = nodes.find((n) => n.name === 'the long pier').id, deck = nodes.find((n) => n.parent === pier && n.kind.startsWith('eden:floor'));
  const bench = placed(quiet(god('place', 'eden:bench', '--at', '-20,66'))), parent = (id) => god('describe', id).in[0].id;
  const off = quiet(god('move', bench, '--by', '-8,0'));
  assert.deepEqual([off.moved.where, parent(off.moved.now)], ['on the open ground', ground]);
  const back = quiet(god('move', off.moved.now, '--by', '8,0'));
  assert.deepEqual([back.moved.where, parent(back.moved.now)], ['on the deck of "the long pier"', deck.id]);
});
// soulsimulation/soulsimulation#11654: half a ship in a house was refused, whichever way it was put there.
test('a hull put through a hall\'s outer wall with --through is the hall\'s own, at the same spot, put in the room, on the lawn or moved there; without the word it is refused and told of it', { todo: 'until the kit pins an engine with soulsimulation/soulsimulation#11654' }, async () => {
  const kit = { name: 'hull', shapes: [{ kind: 'box', at: [0, 1, 0], size: [6, 2, 1.5] }] }, made = god('define-kit', JSON.stringify(kit), '--ns', 'mine');
  assert.equal(made.ok, true, JSON.stringify(made));
  const hall = god('describe').nodes.find((n) => n.name === 'the hall' && !/:room@/.test(n.kind)).id, hull = (at, ...more) => god('place', 'mine:hull', '--at', at, ...more);
  const stands = async (a, id, at) => {
    assert.deepEqual([a.ok, a.housed?.map((h) => [h.id, h.in])], [true, [[id, hall]]], JSON.stringify(a));
    await waitFor(() => god('describe', id).in?.[0]?.id === hall, 10_000);
    const [x, z] = copySpace((await currentFrom(socket, { op: 'space' })).nodes).planOf(id).centre;
    assert.ok(Math.hypot(x - at[0], z - at[1]) < 0.02, `at ${x}, ${z}`);
  };
  const no = hull('14,48', '--exact');
  assert.deepEqual([no.ok, no.code], [false, 'edit.overlaps-thing'], JSON.stringify(no));
  assert.match(no.fix, /--through$/);
  // the hall is x -15 to 15: the first spot is in its room, the second on the lawn beside it, and the hull is 6 m long
  for (const at of [[14, 48], [16.6, 48]]) {
    const a = hull(at.join(','), '--through');
    await stands(a, placed(a), at);
    assert.equal(god('undo').ok, true);
    await waitFor(() => god('describe', placed(a)).ok === false, 10_000);
  }
  const free = placed(quiet(hull('30,48'))), a = god('move', free, '--at', '16.6,0,48', '--through');
  assert.equal(a.moved?.was, free, JSON.stringify(a));
  await stands(a, a.moved.now, [16.6, 48]);
});
