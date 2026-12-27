// Scenes (soulsimulation/soulsimulation#6465) on a real local world: N2's test world (an import-eden world: the open ground and
// a turned building with rooms) seeded with two Souls, a creator (`worldd seed --creator`) and the library's entries,
// served by `worldd serve` behind the real gateway; both homes keep the entries in their kinds folder, as a pairing
// does. Each of the five shipped scenes goes down with one command and one undo takes one back whole; the same scene
// twice is two whole copies; a scene that does not fit is refused `scene.no-room` with a free spot, one whose kind the
// world lacks `scene.kind-missing`, and nothing is placed either way; the seeded Souls use each scene (they join the
// dance, take a cup, sit at the games table, take the lectern, sit by the fire); souls#6580: the games table saved as
// the god's own scene and placed elsewhere is the same things in the same relative poses. Run as places.world.test.mjs is run
// (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own
// folder under the OS temp dir.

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
import { arrivesOf, firstBuildOf } from './first-build.mjs';
import { expandScene, loadScene } from './scenes.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = process.env.SOULS_KINDS ?? resolve(v2, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6465-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const SCENES = ['cafe-corner', 'dance-hall', 'camp-fire', 'stage', 'games-table'];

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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of entries()) cpSync(from, join(home, 'kinds', to));
  return home;
}

let godHome, ground;
const souls = [];
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), lib = join(dir, 'entries');
  mkdirSync(lib);
  for (const [to, from] of entries()) cpSync(from, join(lib, to));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', lib, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`;
  for (const [k, token] of tokens.entries()) {
    const id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = homeFor(`soul-${k + 1}`, id, token, gateway);
    souls.push(home);
    daemons.push(runtimeOf(home, id));
    cli(SOULS, home, ['status']);
  }
  godHome = homeFor('god', `c_${creator}`, godToken, gateway);
  daemons.push(runtimeOf(godHome, `c_${creator}`));
  cli(GOD, godHome, ['status']);
  for (const rt of daemons.slice(0, -1)) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons.at(-1).socket, { op: 'status' })).connected);
  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** The things of the world now, by id. */
const things = () => new Map(cli(GOD, godHome, ['describe']).nodes.map((n) => [n.id, n]));
/** Where each scene goes: a row of free ground east of the seeded Souls. */
const SPOT = { 'cafe-corner': [20, 20], 'dance-hall': [32, 20], 'camp-fire': [20, 34], stage: [32, 34], 'games-table': [44, 20] };
const placed = {};

/** `line` as a new creator's agent runs it, unchanged, in a shell, where `soul.mjs` is this client; its last line. */
function asPrinted(line) {
  const at = join(dir, 'agent');
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, 'soul.mjs'), `import { spawnSync } from 'node:child_process';
const [, , god, ...args] = process.argv;
if (god !== 'god') throw new Error(god);
process.exit(spawnSync(process.execPath, [${JSON.stringify(GOD)}, ...args], { stdio: 'inherit' }).status);\n`);
  const r = spawnSync('sh', ['-c', line], { cwd: at, env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: godHome, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' }, encoding: 'utf8' });
  console.log(`$ ${line}\n${r.stdout.trim().slice(-600)}${r.stderr.slice(-600)}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}
const undo = async (ids) => {
  assert.equal(cli(GOD, godHome, ['undo']).ok, true);
  await waitFor(() => { const t = things(); return ids.every((id) => !t.has(id)); });
};

test('soulsimulation/soulsimulation#10091: the first build\'s line, sent as it is printed, places something in a fresh world and in one with things round the arrival', async () => {
  const ask = (req) => request(daemons.at(-1).socket, req, 10_000), near = (await arrivesOf(ask)) ?? [0, 0];
  const benches = [[7, 0], [-7, 0], [0, 7], [0, -7]].map(([x, z], i) => ({ op: 'place', name: i + 1, kind: 'eden:bench', in: ground, at: [near[0] + x, 0, near[1] + z], on_ground: true }));
  for (const round of [[], benches]) {
    const stood = round.length ? cli(GOD, godHome, ['batch', JSON.stringify(round)]) : { ok: true, names: {} };
    assert.equal(stood.ok, true, JSON.stringify(stood));
    await waitFor(() => { const t = things(); return Object.values(stood.names).every((id) => t.has(id)); });
    // the scene that fits; and, where none does, the batch
    for (const [scenes, form] of [[undefined, /^node soul\.mjs god scene place camp-fire --at /], [[], /^node soul\.mjs god batch '/]]) {
      const was = things().size, first = await firstBuildOf({ home: godHome, world: 'local', ask, ...(scenes ? { scenes } : {}) });
      assert.match(first?.command ?? '', form);
      assert.equal(things().size, was, 'finding the spot wrote nothing');
      const a = asPrinted(first.command), ids = Object.values(a.names ?? {});
      assert.equal(a.ok, true, `${first.command}: ${JSON.stringify(a)}`);
      assert.ok(ids.length > 0);
      await waitFor(() => { const x = things(); return ids.every((id) => x.has(id)); });
      const stands = (await ask({ op: 'space' })).nodes.filter((n) => ids.includes(n.id) && n.parent === ground);
      assert.ok(stands.length > 0);
      for (const n of stands) {
        const far = Math.hypot(Number(n.pos[0]) / 1e6 - near[0], Number(n.pos[2]) / 1e6 - near[1]);
        assert.ok(far > 2 && far < 40, `${n.kind} stands ${far} m from where Souls arrive`);
      }
      await undo(ids);
    }
    if (round.length) await undo(Object.values(stood.names));
  }
});

test('A1: each of the five goes down with one command, and one undo removes it whole', async () => {
  for (const name of SCENES) {
    const was = things();
    const a = cli(GOD, godHome, ['scene', 'place', name, '--at', SPOT[name].join(',')]);
    assert.equal(a.ok, true, JSON.stringify(a));
    const want = expandScene(loadScene(name)).length;
    assert.equal(a.placed, want);
    assert.equal(Object.values(a.things).filter(Boolean).length, want, 'every thing has its id');
    const now = await waitFor(() => { const t = things(); return [...a.names ? Object.values(a.names) : []].every((id) => t.has(id)) ? t : null; });
    assert.equal(now.size - was.size >= want, true, `${name}: ${want} things or more (a kind's own parts too)`);
    placed[name] = a;
  }
  const before = things();
  const undone = cli(GOD, godHome, ['undo']);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  const left = await waitFor(() => { const t = things(); return Object.values(placed['games-table'].names).every((id) => !t.has(id)) ? t : null; });
  assert.equal(left.size, before.size - Object.keys(placed['games-table'].names).length, 'the whole scene and nothing else');
  // And back, for the Souls to use
  const again = cli(GOD, godHome, ['scene', 'place', 'games-table', '--at', SPOT['games-table'].join(',')]);
  assert.equal(again.ok, true, JSON.stringify(again));
  placed['games-table'] = again;
});

test('A3: a scene that does not fit is refused scene.no-room with a free spot; a kind the world lacks scene.kind-missing; nothing placed', async () => {
  const was = things();
  const full = cli(GOD, godHome, ['scene', 'place', 'dance-hall', '--at', SPOT['cafe-corner'].join(',')]);
  assert.equal(full.ok, false);
  assert.equal(full.code, 'scene.no-room', JSON.stringify(full));
  assert.ok(Array.isArray(full.nearest?.at) && full.nearest.at.length === 2, 'the nearest free spot');
  assert.ok(full.fix, 'with a fix');
  const checked = cli(GOD, godHome, ['check', 'scene', 'place', 'dance-hall', '--at', full.nearest.at.join(',')]);
  assert.equal(checked.ok, true, `the spot it names takes the scene: ${JSON.stringify(checked)}`);
  const file = join(dir, 'bandstand.json');
  writeFileSync(file, JSON.stringify({ schema: 'souls-scene/1', name: 'bandstand', what: 'A bandstand.', about: 'One this world lacks.', footprint_m: [4, 4],
    ops: [{ op: 'place', name: 'stand', kind: 'eden:bandstand_of_dreams', in: 'spot', at: [0, 0, 0] }, { op: 'place', name: 'bench', kind: 'eden:bench', in: 'spot', at: [0, 0, 1.5] }] }));
  const lacking = cli(GOD, godHome, ['scene', 'place', file, '--at', '60,60']);
  assert.equal(lacking.code, 'scene.kind-missing', JSON.stringify(lacking));
  assert.deepEqual(lacking.kinds, ['eden:bandstand_of_dreams']);
  await sleep(1000);
  assert.equal(things().size, was.size, 'nothing placed');
});

test('A4: the same scene placed twice in one world is two whole copies', async () => {
  const second = cli(GOD, godHome, ['scene', 'place', 'camp-fire', '--at', '20,46']);
  assert.equal(second.ok, true, JSON.stringify(second));
  const first = placed['camp-fire'];
  assert.notEqual(second.suffix, first.suffix);
  const t = await waitFor(() => { const x = things(); return Object.values(second.names).every((id) => x.has(id)) ? x : null; });
  for (const a of [first, second]) for (const id of Object.values(a.names)) assert.ok(t.has(id), 'each copy whole');
  assert.equal(Object.keys(second.things).length, Object.keys(first.things).length);
  const fires = [...t.values()].filter((n) => /marshmallow_fire/.test(n.kind));
  assert.equal(fires.length, 2, 'two fires');
});

test('souls#6580 A1: the games table saved as a scene and placed elsewhere is the same things in the same relative poses', async () => {
  const g = placed['games-table'].things;
  const saved = cli(GOD, godHome, ['scene', 'save', 'my-games', '--around', g.cards, g.chess, g.puzzles, g.lamp, g.plant, '--what', 'My games corner.']);
  assert.equal(saved.ok, true, JSON.stringify(saved));
  assert.equal(saved.saved, 7, 'the five named and the two on the puzzle table');
  assert.ok(cli(GOD, godHome, ['scene', 'list']).scenes.some((s) => s.name === 'my-games' && s.from === 'saved'), 'listed, marked saved');
  const again = cli(GOD, godHome, ['scene', 'place', 'my-games', '--at', '56,20']);
  assert.equal(again.ok, true, JSON.stringify(again));
  const god = daemons.at(-1).socket;
  const s = await waitFor(async () => { const x = await request(god, { op: 'space' }); const ids = new Set(x.nodes.map((n) => n.id)); return Object.values(again.things).every((id) => ids.has(id)) ? x : null; });
  const byId = new Map(s.nodes.map((n) => [n.id, n])), kids = (id) => s.nodes.filter((n) => n.parent === id).length;
  const yaw = (n) => { const q = n.rot ?? [1, 0, 0, 0]; return 2 * Math.atan2(q[2], q[0]); };
  const turn = (r) => Math.abs(Math.atan2(Math.sin(r), Math.cos(r)));
  // Each kind is one thing in either: the shipped placing's and the saved one's, paired by kind
  const shipped = expandScene(loadScene('games-table')), mine = JSON.parse(readFileSync(saved.file, 'utf8'));
  const pairs = shipped.map((o) => [o, byId.get(g[o.name]), byId.get(again.things[mine.ops.find((m) => m.kind === o.kind).name])]);
  assert.equal(mine.ops.length, pairs.length);
  const [, card, card2] = pairs[0], off = [card2.pos[0] - card.pos[0], card2.pos[2] - card.pos[2]];
  for (const [o, was, now] of pairs) {
    assert.ok(was && now, `${o.kind} on both`);
    const d = o.in === 'spot' ? [now.pos[0] - was.pos[0] - off[0], now.pos[1] - was.pos[1], now.pos[2] - was.pos[2] - off[1]] : now.pos.map((v, k) => v - was.pos[k]);
    assert.ok(d.every((v) => Math.abs(v) <= 2000), `${o.kind}: ${d} um from where it should be`);
    assert.ok(turn(yaw(now) - yaw(was)) < 1e-3, `${o.kind}: turned as it was`);
    if (o.in !== 'spot') assert.equal(byId.get(now.parent).kind, byId.get(was.parent).kind, `${o.kind}: in the same kind of thing`);
    assert.equal(kids(now.id), kids(was.id), `${o.kind}: as many parts, nothing twice`);
  }
});

/** One act of a seeded Soul, waited for: done. */
const act = (k, words) => {
  const a = cli(SOULS, souls[k], ['act', words, '--wait']);
  assert.equal(a.phase ?? a.final ?? a.result, 'done', JSON.stringify(a).slice(0, 800));
  return a;
};
const leave = (k) => cli(SOULS, souls[k], ['act', 'rise', '--wait']);

test('A2: the seeded Souls use each scene', async () => {
  for (const home of souls) assert.equal(cli(SOULS, home, ['act', 'life:join']).ok, true);
  for (const home of souls) await waitFor(() => cli(SOULS, home, ['status']).body, 20_000);
  const id = (scene, name) => placed[scene].things[name];
  // Two sit at the games table
  act(0, `sit_in:${id('games-table', 'cards')}`);
  act(1, `sit_in:${id('games-table', 'cards')}`);
  leave(0); leave(1);
  // A cup is taken from the cafe counter
  act(0, `take:${id('cafe-corner', 'cup-1')}`);
  // One takes the lectern
  act(1, `take_the_lectern:${id('stage', 'lectern')}`);
  cli(SOULS, souls[1], ['act', `step_down:${id('stage', 'lectern')}`, '--wait']);
  // One sits by the fire
  act(1, id('camp-fire', 'chair-2'));
  act(1, `sit:${id('camp-fire', 'chair-2')}`);
  leave(1);
  // They join the dance
  act(0, `join_the_dance:${id('dance-hall', 'floor')}`);
  act(1, `join_the_dance:${id('dance-hall', 'floor')}`);
});

// soulsimulation/soulsimulation#8149: a street from scenes in one call, the four new scenes and a furnished cottage.
const street = {};
/** The nearest free spot of a footprint near a point, as the god's `free` finds it. */
const freeNear = (size, near) => { const f = cli(GOD, godHome, ['free', size, '--near', near]); assert.ok(f.at, JSON.stringify(f)); return f.at; };
const yawOf = (n) => { const q = n.rot ?? [1, 0, 0, 0]; return Math.atan2(Math.sin(2 * Math.atan2(q[2], q[0])), Math.cos(2 * Math.atan2(q[2], q[0]))); };

test('#8149 A1: four market stalls along a path in one call, each facing it; one undo takes the street back', async () => {
  const [x, z] = freeNear('34x12', '30,70');
  const path = cli(GOD, godHome, ['place', 'eden:footpath', '--path', `[[${x - 16},${z + 4}],[${x + 16},${z + 4}]]`, '--width', '2', '--in', ground]);
  assert.equal(path.ok, true, JSON.stringify(path));
  const pathId = Object.values(path.names)[0];
  await waitFor(() => things().has(pathId));
  const was = things();
  const a = cli(GOD, godHome, ['scene', 'place', 'market-stall', '--along', pathId, '--count', '4']);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual([a.edits, a.count, a.sides, a.copies.length], [1, 4, ['left'], 4]);
  const per = expandScene(loadScene('market-stall')).length;
  const ids = a.copies.flatMap((c) => Object.values(c.things));
  assert.equal(ids.filter(Boolean).length, 4 * per, 'every thing of every copy has its id');
  const god = daemons.at(-1).socket;
  const s = await waitFor(async () => { const x2 = await request(god, { op: 'space' }); const have = new Set(x2.nodes.map((n) => n.id)); return ids.every((id) => have.has(id)) ? x2 : null; });
  const byId = new Map(s.nodes.map((n) => [n.id, n]));
  // Facing kept: the path runs toward +x (east), the stalls stand on its left (-z, north), their fronts (+z) to it
  for (const c of a.copies) {
    const stall = byId.get(c.things.stall);
    assert.ok(Math.abs(yawOf(stall)) < 1e-3, `copy ${c.copy} faces the path: yaw ${yawOf(stall)}`);
    assert.ok(stall.pos[2] / 1e6 < z + 4 - 1, `copy ${c.copy} stands off the path`);
  }
  assert.equal(things().size - was.size >= 4 * per, true);
  const undone = cli(GOD, godHome, ['undo']);
  assert.equal(undone.ok, true, JSON.stringify(undone));
  await waitFor(() => { const t = things(); return ids.every((id) => !t.has(id)) ? t : null; });
  // And back, for the Souls to use
  const again = cli(GOD, godHome, ['scene', 'place', 'market-stall', '--along', pathId, '--count', '4']);
  assert.equal(again.ok, true, JSON.stringify(again));
  street.market = again;
});

test('#8149 A2: each new scene placed, and the cottage; a seeded Soul uses one thing in each', async () => {
  const at = (name, size, near) => {
    const a = cli(GOD, godHome, ['scene', 'place', name, '--at', freeNear(size, near).join(',')]);
    assert.equal(a.ok, true, JSON.stringify(a));
    return a;
  };
  street.square = at('town-square', '18x18', '-30,70');
  street.park = at('park-corner', '12x6', '30,90');
  street.picnic = at('picnic-lawn', '12x9', '-30,95');
  street.cottage = at('cottage', '10x8', '60,70');
  // Its furnishing is asked for once it stands. This test world makes no rooms for a building a god places (its
  // buildings come from the world's facts), so here it is refused furnish.no-rooms; on a local Eden it furnishes.
  assert.deepEqual(street.cottage.furnished.map((f) => [f.name, f.thing]), [['cottage', street.cottage.things.cottage]], JSON.stringify(street.cottage.furnished));
  await waitFor(() => { const x = things(); return [street.square, street.park, street.picnic, street.cottage].every((s) => Object.values(s.things).every((id) => x.has(id))) ? x : null; });
  // In the world (the earlier test joins them; run alone, this one does)
  for (const home of souls) if (!cli(SOULS, home, ['status']).body) assert.equal(cli(SOULS, home, ['act', 'life:join']).ok, true);
  for (const home of souls) await waitFor(() => cli(SOULS, home, ['status']).body, 20_000);
  // An apple from the third stall of the street
  act(0, `take_apple:${street.market.copies[2].things.stall}`);
  // A bench of the square, the park's bench, a picnic table, the cottage's garden bench
  for (const [k, id] of [[1, street.square.things['bench-1']], [0, street.park.things['bench-1']], [1, street.picnic.things['table-1']], [0, street.cottage.things.bench]]) {
    act(k, id);
    act(k, `sit:${id}`);
    leave(k);
  }
});

test('soulsimulation/soulsimulation#10032: a rack bay and a timber shade to build go down by name, the plan and every part loose on the ground; one undo takes one back', async () => {
  for (const [name, size, near, count] of [['rack-bay', '18x14', '60,95', 14], ['timber-shade', '4x6', '60,95', 6]]) {
    assert.ok(cli(GOD, godHome, ['scene', 'list']).scenes.some((s) => s.name === name && s.things === count), `scene list names ${name}`);
    const a = cli(GOD, godHome, ['scene', 'place', name, '--at', freeNear(size, near).join(',')]);
    assert.equal(a.ok, true, JSON.stringify(a));
    assert.equal(a.placed, count);
    const ids = Object.values(a.things);
    const t = await waitFor(() => { const x = things(); return ids.every((id) => x.has(id)) ? x : null; });
    assert.equal(new Set(ids).size, count);
    for (const [part, id] of Object.entries(a.things)) assert.deepEqual([t.get(id).parent, t.get(id).slot ?? null], [ground, null], `${name}: ${part} lies on the open ground, in no place yet`);
    const undone = cli(GOD, godHome, ['undo']);
    assert.equal(undone.ok, true, JSON.stringify(undone));
    await waitFor(() => { const x = things(); return ids.every((id) => !x.has(id)) ? x : null; });
  }
});

test('many in one sentence: beside a thing in a room is in that room; a wood over an area with a pond and a path in it, a lamp at each bench, all but one of them; and a cottage kept out of the pond', async () => {
  const [x, z] = freeNear('44x44', '-30,-80'), god = (...words) => { const a = cli(GOD, godHome, words); assert.equal(a.ok, true, JSON.stringify(a)); return a; };
  const there = (a) => waitFor(() => { const t = things(), ids = Object.values(a.names); return ids.length && ids.every((id) => t.has(id)) ? ids.map((id) => t.get(id)) : null; });
  const on = (n) => [n.at[0], n.at[2]], off = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
  // beside a thing in a room: in that room
  const room = [...things().values()].filter((n) => /:room(@|$)/.test(n.kind)).find((n) => cli(GOD, godHome, ['check', 'place', 'eden:lamp_post', '--inside', n.id]).ok), [post] = await there(god('place', 'eden:lamp_post', '--inside', room.id));
  const [beside] = await there(god('place', 'eden:lamp_post', '--each', post.id));
  assert.deepEqual([beside.parent, god('where', beside.id).room?.id], [room.id, room.id], `at ${on(beside)}`);
  assert.ok(off(on(beside), on(post)) < 2, `beside it: ${on(beside)} and ${on(post)}`);
  god('undo'); god('undo');
  await waitFor(() => { const t = things(); return !t.has(beside.id) && !t.has(post.id); });
  await there(god('place', 'eden:pond', '--circle', `${x - 10},${z - 10},7`, '--in', ground));
  await there(god('place', 'eden:footpath', '--path', `[[${x - 20},${z + 6}],[${x + 20},${z + 6}]]`, '--width', '3', '--in', ground));
  const benches = [];
  for (const dx of [-12, 0, 12]) benches.push(...await there(god('place', 'eden:bench', '--in', ground, '--at', `${x + dx},${z + 9}`)));
  await there(god('name-place', 'Birch Hill', '--rect', `${x},${z},40,40`));

  const shown = god('check', 'place', 'eden:pine', '--scatter', '16', '--in', 'Birch Hill');
  assert.match(shown.would, /^placed eden:pine x 16 in "Birch Hill"/, JSON.stringify(shown));
  const wood = god('place', 'eden:pine', '--scatter', '16', '--in', 'Birch Hill'), pines = await there(wood);
  assert.equal(pines.length, 16);
  for (const [i, p] of pines.entries()) {
    const at = on(p);
    assert.ok(Math.abs(at[0] - x) <= 20 && Math.abs(at[1] - z) <= 20, `in the area: ${at}`);
    assert.ok(off(at, [x - 10, z - 10]) > 7, `not in the pond: ${at}`);
    assert.ok(Math.abs(at[1] - (z + 6)) > 1.5, `not on the path: ${at}`);
    for (const q of [...pines.slice(i + 1), ...benches]) assert.ok(off(at, on(q)) > 1, `room to walk between ${at} and ${on(q)}`);
  }

  const lamps = await there(god('place', 'eden:lamp_post', '--each', 'eden:bench', '--in', 'Birch Hill'));
  assert.equal(lamps.length, 3);
  for (const b of benches) assert.ok(lamps.some((l) => off(on(l), on(b)) < 3), `a lamp at ${on(b)}`);
  for (const l of lamps) assert.ok(Math.abs(on(l)[1] - (z + 6)) > 1.5, 'none on the path');
  const some = god('check', 'select', '--kind', 'eden:lamp_post', '--in', 'Birch Hill', '--not', lamps[0].id, '--remove');
  assert.match(some.would, /^removed 2: 2 selected/);
  assert.equal(cli(GOD, godHome, ['select', '--ids', `${lamps[1].id},0-0`, '--remove']).code, 'select.id-unknown');

  const wet = cli(GOD, godHome, ['scene', 'place', 'cottage', '--at', `${x - 10},${z - 10}`]);
  assert.deepEqual([wet.ok, wet.code], [false, 'scene.no-room'], JSON.stringify(wet));
  assert.match(wet.detail, /it would stand in the water of /);
  const dry = god('scene', 'place', 'cottage', '--at', wet.nearest.at.join(','));
  await waitFor(() => { const t = things(); return Object.values(dry.things).every((id) => t.has(id)); });
  // each furnishing the answer names (kit 2.52 furnishes the cottage), the cottage, the lamps, the wood: one undo each
  for (let n = 3 + (dry.furnished ?? []).filter((f) => f.ok).length; n > 0; n--) god('undo');
  await waitFor(() => { const t = things(); return [...lamps, ...pines].every((n) => !t.has(n.id)); });
});
