// soulsimulation/soulsimulation#11699 on a real local world: a seat put on a low deck by every road a creator has, and a Soul
// that sits down on it, gets up and walks off. A floor no higher than a step (22 cm) with no room on it is walked as the open
// ground; a seat whose parent was such a floor held its sitter for good (`no-surface`). The world is N2's test world with
// ground tiles, one Soul and its creator, who defines slabs of 5, 15 and 30 cm with a walked top. Run as places.world.test.mjs
// is run. Fake minds; its own folder under the OS temp dir.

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
import { copySpace } from './space.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11699-'));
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
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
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

/** Level ground: tiles of 64 m a side, a height each 4 m. */
function groundFacts() {
  const N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) tiles.push({ tx, tz, heights: Buffer.alloc((N + 1) ** 2 * 4).toString('base64'), classes: Buffer.alloc(N * N).toString('base64') });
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
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0], soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  godHome = homeFor('god', `c_${creator}`, godToken, `ws://${m[1]}/v2/ws`);
  soulHome = homeFor('soul', soulId, soulToken, `ws://${m[1]}/v2/ws`);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id;
  assert.equal(soul('act', 'life:join').ok, true);
  const b = await waitFor(() => soul('status').body, 20_000);
  body = typeof b === 'string' ? b : b.id;
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const god = (...args) => cli(GOD, godHome, args), soul = (...args) => cli(SOULS, soulHome, args);
const ok = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return a; };
const placed = (a) => ok(a).copies ?? Object.values(a.names);
/** A thing on the creator's copy once it is there. */
const thing = (id) => waitFor(() => { const t = god('describe', id); return Array.isArray(t.at) ? t : null; }, 10_000);

/** A slab `mm` high and `size` m square at `at`, facing `facing`: its thing and its floor. */
async function slab(mm, size, at, facing = 's') {
  const wide = size * 1000, kind = `yard:slab_${mm}_${size}`, file = join(dir, `${mm}-${size}.json`);
  writeFileSync(file, JSON.stringify({ format: 'souls-entry/1', kind, owner: 'thing', geometry: { bounds_mm: [wide, mm, wide], solids_mm: [[0, 0, wide / 2, wide / 2, 0, 0, mm]], floors: [{ top_mm: mm, size_mm: [wide, wide], at_mm: [0, 0] }] }, text: { card: 'A flat slab.' } }));
  ok(god('define', file));
  const [id] = placed(god('place', kind, '--in', ground, '--at', at, '--facing', facing));
  const floor = await waitFor(() => god('describe').nodes.find((n) => n.parent === id && /:floor(@|$)/.test(n.kind)), 10_000);
  return { id, floor: floor.id };
}

/** The Soul sits down on `chair`, gets up and walks to `off`: what each step came to. */
async function sitAndLeave(chair, off) {
  const end = (a) => a.phase ?? a.final ?? a.result, sat = soul('act', `sit:${chair}`, '--wait');
  assert.equal(end(sat), 'done', `sits down: ${JSON.stringify(sat)}`);
  const rose = soul('act', 'rise', '--wait'), went = soul('act', `walk:${off}`, '--wait'), [x, z] = off.split(',').map(Number);
  const far = await waitFor(() => { const { at } = god('describe', body); return Array.isArray(at) && Math.hypot(at[0] - x, at[2] - z) < 1.5 ? 'there' : null; }, 10_000).catch(() => 'not there');
  console.log(`LEAVES ${chair} rise ${end(rose)} ${rose.code ?? rose.reason ?? ''} walk ${end(went)} ${went.code ?? went.reason ?? ''} ${far}`);
  return [end(rose), end(went), far];
}
const LEFT = ['done', 'done', 'there'];

test('a chair put on a 15 cm deck by every road stands in the open ground on the deck\'s top, and whoever sits there gets up and walks off', async (t) => {
  const deck = await slab(150, 16, '20,20', 'e'), from = placed(god('place', 'eden:chair', '--at', '40,20'))[0], inGround = placed(god('place', 'eden:chair', '--at', '40,24'))[0];
  let first;
  const planter = placed(god('place', 'eden:planter', '--at', '26,14'))[0];
  const line = (o) => ({ op: 'place', kind: 'eden:chair', ...o });
  const roads = {
    'a point': () => god('place', 'eden:chair', '--at', '14,14'),
    'a point and a height': () => god('place', 'eden:chair', '--at', '17,0.15,14'),
    'the floor by name': () => god('place', 'eden:chair', '--in', deck.floor, '--at', '6,0'),
    'the floor by name, with a height': () => god('place', 'eden:chair', '--in', deck.floor, '--at', '6,0.15,3'),
    'a list': () => god('batch', JSON.stringify([line({ name: 1, in: deck.floor, at: [0, 0, -6] }), line({ name: 2, in: deck.floor, at: [0, 0.15, -3] })])),
    'a row': () => god('place', 'eden:chair', '--in', deck.floor, '--at', '0,3', '--row', '2', '--gap', '2'),
    'beside a thing': () => god('place', 'eden:chair', '--beside', planter, '--dir', 's', '--dist', '2'),
    'a copy of one that stands there': () => god('clone', first, '--at', '20,26'),
    'a move into the floor': () => god('move', from, '--in', deck.floor, '--at', '-6,-6'),
    'a move on the ground': () => ({ ...god('move', inGround, '--at', '26,26'), names: { 1: inGround } }),
    'a point, --exact': () => god('place', 'eden:chair', '--at', '16,23', '--exact'),
    'its own kind, made anew where the rough one stood': () => {
      const rough = ok(god('make', '--name', 'yard:seat', '--like', 'eden:stool', '--place', '--at', '23,17')), file = join(dir, 'seat.json'), record = JSON.parse(readFileSync(join(godHome, rough.saved), 'utf8'));
      writeFileSync(file, JSON.stringify({ ...record, text: Object.fromEntries(Object.entries(record.text).map(([k, v]) => [k, `${v} (finer)`])) }));
      const finer = ok(god('define', file, '--instead', placed(rough.placed)[0]));
      // what `define` advises of the stool's own acts is no word on where it stands
      return { ...finer, warning: rough.placed.warning, names: { 1: finer.now }, stands_in: rough.placed.stands_in };
    },
  };
  for (const [road, go] of Object.entries(roads)) await t.test(road, async () => {
    const a = go(), chairs = placed(a);
    first ??= chairs[0];
    console.log(`ROAD ${road}: ${JSON.stringify(a.stands_in ?? null)}`);
    assert.deepEqual([a.warning, a.under_ground, a.off_top], [undefined, undefined, undefined], `${road}: ${JSON.stringify(a)}`);
    const stood = await Promise.all(chairs.map(thing)), left = await sitAndLeave(chairs[0], '32,20');
    assert.deepEqual(left, LEFT, road);
    for (const s of stood) assert.deepEqual([s.in[0].id, s.at[1]], [ground, 0.15], road);
    if (!['beside a thing', 'a copy of one that stands there', 'a move on the ground'].includes(road)) assert.match(a.stands_in[0].say, /in the open ground, at the height of the low floor of /);
  });
  // a scatter chooses no such floor and the slab itself takes no chair, before the guard as after it: nothing is placed
  assert.equal(god('place', 'eden:chair', '--scatter', '2', '--area', '13,24,19,27').code, 'scatter.no-room');
  assert.equal(god('place', 'eden:chair', '--in', deck.id, '--at', '3,0.15,6').code, 'edit.child-not-admitted');
});

test('on a deck of 5 cm too; a deck of 30 cm keeps its chair in its own floor, and a room its own', async () => {
  const low = await slab(50, 6, '-20,20'), high = await slab(300, 6, '-20,40');
  const [a] = placed(god('place', 'eden:chair', '--in', low.floor, '--at', '1,1')), [b] = placed(god('place', 'eden:chair', '--at', '-20,40'));
  assert.deepEqual(await sitAndLeave(a, '-20,28'), LEFT);
  assert.deepEqual((await thing(a)).at, [-19, 0.05, 21]);
  assert.equal((await thing(b)).in[0].id, high.floor);
  assert.deepEqual(await sitAndLeave(b, '-20,30'), LEFT);
  const nodes = god('describe').nodes, room = nodes.find((n) => /:room(@|$)/.test(n.kind)), inside = god('place', 'eden:stool', '--inside', room.id);
  assert.deepEqual([(await thing(placed(inside)[0])).in[0].id, inside.stands_in], [room.id, undefined]);
  // a chair turned east, put by a point where that stool stood: in a room, as before
  const [stool] = placed(inside), [x, z] = copySpace((await request(daemons[1].socket, { op: 'space' })).nodes).planOf(stool).centre;
  ok(god('remove', stool));
  const [c] = placed(god('place', 'eden:chair', '--at', `${x.toFixed(2)},${z.toFixed(2)}`, '--facing', 'e'));
  assert.match((await thing(c)).in[0].kind, /:room(@|$)/);
});

test('a deck that is moved takes along what stands on it, one removed sets it down, and a list that moves both is read as it ends', async () => {
  const at = async (id) => (await thing(id)).at, later = () => sleep(700);
  const deck = await slab(150, 5, '40,40'), other = await slab(50, 2, '39,41');
  const [chair] = placed(god('place', 'eden:chair', '--at', '41.5,38.5')), [cup] = placed(god('place', 'eden:stool', '--at', '39,41')), [table] = placed(god('place', 'eden:chair', '--at', '42.4,40'));
  assert.deepEqual((await Promise.all([other.id, chair, cup, table].map(at))).map((p) => p[1]), [0.15, 0.15, 0.2, 0.15]);
  const moved = ok(god('move', deck.id, '--at', '40,55'));
  await later();
  assert.deepEqual(await Promise.all([deck.id, other.id, chair, cup, table].map(at)), [[40, 0, 55], [39, 0.15, 56], [41.5, 0.15, 53.5], [39, 0.2, 56], [42.4, 0, 40]]);
  assert.match(moved.did, /3 things on it went along: .*; 1 thing on it reaches past its edge and stayed there, on the ground: /);
  assert.deepEqual(await sitAndLeave(chair, '50,53'), LEFT);
  ok(god('undo'));
  await later();
  assert.deepEqual(await Promise.all([deck.id, chair, table].map(at)), [[40, 0, 40], [41.5, 0.15, 38.5], [42.4, 0.15, 40]], 'one undo takes all of it back');
  // a list: the deck goes, a chair is placed where it goes to, clear of what rides there; a list's answer has no ids, so it is the new one
  const known = new Set(god('describe').nodes.map((n) => n.id)), listed = ok(god('batch', `place eden:chair --at 41.3,56.3\nmove ${deck.id} --at 40,55`));
  assert.match(listed.did, /3 things on it went along: /);
  await later();
  const [both, more] = god('describe').nodes.filter((n) => !known.has(n.id) && /:chair(@|$)/.test(n.kind)).map((n) => n.id);
  assert.deepEqual([typeof both, more, listed.stands_in.map((s) => s.on)], ['string', undefined, [deck.id]]);
  assert.deepEqual([(await at(both))[1], (await at(deck.id))[1]], [0.15, 0]);
  assert.deepEqual(await sitAndLeave(both, '50,53'), LEFT);
  // beside a thing that rides, in the list that moves the deck: beside it where it comes to, though that line is first; one undo
  const old = new Set(god('describe').nodes.map((n) => n.id));
  ok(god('batch', `place eden:chair --beside ${chair} --dir w --dist 1.2\nmove ${deck.id} --at 40,70`));
  await later();
  const [next] = god('describe').nodes.filter((n) => !old.has(n.id) && /:chair(@|$)/.test(n.kind)).map((n) => n.id), [rode, by] = await Promise.all([chair, next].map(at));
  assert.deepEqual([rode, by.map((v, k) => Math.round((v - rode[k]) * 100) / 100)], [[41.5, 0.15, 68.5], [-1.2, 0, 0]]);
  ok(god('undo'));
  await later();
  assert.deepEqual([await at(chair), god('describe').nodes.some((n) => n.id === next)], [[41.5, 0.15, 53.5], false]);
  const gone = ok(god('remove', deck.id));
  await later();
  assert.deepEqual((await Promise.all([other.id, chair, cup, both].map(at))).map((p) => p[1]), [0, 0, 0.05, 0]);
  assert.match(gone.did, /4 things on it stand on the ground there now: `.* god remove .*` takes them away too/);
  assert.deepEqual(await sitAndLeave(chair, '50,53'), LEFT);
});
