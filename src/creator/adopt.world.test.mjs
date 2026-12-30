// soulsimulation/soulsimulation#6466 A1 on a real local world: N2's test world seeded with one Soul and a creator (`worldd seed
// --creator`), served by `worldd serve` behind the real gateway with its uploads on (`--uploads`, `--assets-check`).
// The creator adopts three models built here from boxes, each in one command: a chair like eden:chair, a table like
// eden:table and a lamp like eden:floor_lamp, each placed. The seeded Soul sits on the chair at the model's own seat
// height, sets a cup down on the table, and switches the lamp on. Run as places.world.test.mjs is run (the kit's world
// programs and assets-check, or WORLDD, GATEWAYD, TESTWORLD, ASSETS_CHECK and SOULS_REPLICA_PKG naming a build). Fake
// minds; its own folder under the OS temp dir.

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
import { boxesGlb } from '../../test/boxes-glb.mjs';
import { ball, shapeGlb } from '../../test/shape-glb.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(bin('gatewayd')), 'assets-check');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
// The models, metres (as adopt.test.mjs builds them): a chair's seat 0.45 m up and its back; a table's top 0.75 m up on
// two legs; a lamp's thin post on a small foot.
const CHAIR = [[-0.22, 0, -0.2, 0.22, 0.45, 0.22], [-0.22, 0.45, -0.22, 0.22, 0.9, -0.18]];
const TABLE = [[-0.6, 0.7, -0.4, 0.6, 0.75, 0.4], [-0.55, 0, -0.35, -0.5, 0.7, -0.3], [0.5, 0, 0.3, 0.55, 0.7, 0.35]];
const LAMP = [[-0.15, 0, -0.15, 0.15, 0.03, 0.15], [-0.02, 0.03, -0.02, 0.02, 1.5, 0.02]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld'), ASSETS_CHECK]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6466-'));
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
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 700)}`);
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

let soulHome, godHome, bodyId;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  // The world's kinds: a cup, and the three the god borrows from (its pairing keeps them in its home's library).
  for (const rel of ['kitchen/cup.json', 'seating/chair.json', 'furniture/table.json', 'lights/floor_lamp.json']) writeFileSync(join(entries, rel.replace('/', '-')), readFileSync(join(KINDS, rel)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries'), '--uploads', join(dir, 'uploads'), '--assets-check', ASSETS_CHECK], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected);
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  bodyId = typeof body === 'string' ? body : body.id;
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** Adopts the boxes as `kind` like `like`, placed at `x,z`: the placed thing's id. */
function adopt(name, boxes, kind, like, at, ...more) {
  const model = join(dir, `${name}.glb`);
  writeFileSync(model, boxesGlb(boxes));
  const said = cli(GOD, godHome, ['adopt', model, '--name', kind, '--like', like, '--place', '--at', at, ...more]);
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.equal(said.record.looks.model, `upload:${said.hash}`);
  assert.ok(existsSync(join(godHome, said.saved)), 'the record kept in the god\'s home');
  return { id: Object.values(said.placed.names)[0], said };
}
const node = (id) => cli(GOD, godHome, ['describe', id]);

let ground;
const groundId = () => (ground ??= cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id);

// The world gives no seat place to a kind a god defined after it started until soulsimulation/soulsimulation#6877 (PR 6881):
// `sit` is refused `arg-missing: seat`. Passes against an engine with that change; todo until the kit pins one.
test('A1, the chair: adopted like eden:chair, the Soul sits on it at the model\'s own seat height', { todo: 'needs an engine with soulsimulation/soulsimulation#6877 (PR 6881); the kit pins one without it' }, async () => {
  const chair = adopt('chair', CHAIR, 'mine:chair', 'eden:chair', '7,5');
  assert.equal(chair.said.fitted.seat.top_mm, 450);
  assert.deepEqual(chair.said.record.slots.seat.at_mm, [0, 450, 10]);
  const sat = cli(SOULS, soulHome, ['act', `sit:${chair.id}`, '--wait']);
  assert.notEqual(sat.ok, false, JSON.stringify(sat));
  const seated = await waitFor(() => { const b = node(bodyId); return JSON.stringify(b.in ?? '').includes(chair.id) ? b : null; }, 20_000)
    .catch(() => assert.fail(`the Soul is not in the chair: ${JSON.stringify(node(bodyId))}`));
  console.log(`seated: ${JSON.stringify({ in: seated.in, at: seated.at })}`);
  // A seated body's `at` is in its seat's frame: at the seat's own point, slot 1, whose height is the model's 0.45 m.
  assert.ok(seated.slot === 1 && Math.abs(seated.at[1]) <= 0.05, `in slot ${seated.slot} at ${seated.at[1]} m from the seat's point`);
  cli(SOULS, soulHome, ['act', 'get_up', '--wait']);
});

test('A1, the table: adopted like eden:table, the Soul sets a cup down on its top', async () => {
  const table = adopt('table', TABLE, 'mine:table', 'eden:table', '5,8');
  const cup = Object.values(cli(GOD, godHome, ['place', 'eden:cup', '--in', groundId(), '--at', '5,0,6']).names)[0];
  const took = cli(SOULS, soulHome, ['act', `take:${cup}`, '--wait']);
  assert.notEqual(took.ok, false, JSON.stringify(took));
  const put = cli(SOULS, soulHome, ['set-down', cup, 'on', table.id, '--wait']);
  assert.notEqual(put.ok, false, JSON.stringify(put));
  const onTable = await waitFor(() => { const c = node(cup); return Math.abs((c.at?.[1] ?? 0) - 0.75) <= 0.03 ? c : null; }, 20_000)
    .catch(() => assert.fail(`the cup is not on the table's top: ${JSON.stringify(node(cup))}`));
  console.log(`the cup: ${JSON.stringify({ in: onTable.in, at: onTable.at })}`);
});

test('A1, the lamp: adopted like eden:floor_lamp, the Soul switches it on', async () => {
  const lamp = adopt('lamp', LAMP, 'mine:lamp', 'eden:floor_lamp', '3,5', '--alias', 'Café beacon', '--about', 'a green beacon of cast glass', '--facing', 'e');
  const found = await waitFor(() => { const f = cli(SOULS, soulHome, ['find', 'café beacon']); return f.found?.length ? f.found : null; }, 20_000).catch(() => []);
  assert.equal(found[0]?.id, lamp.id, 'the Soul finds it by its other name');
  const told = JSON.stringify([found[0], cli(SOULS, soulHome, ['inspect', lamp.id])]);
  assert.match(told, /a green beacon of cast glass/, 'told in its owner\'s words');
  const [q, , t] = (await request(daemons[1].socket, { op: 'space' })).nodes.find((n) => n.id === lamp.id).rot;
  assert.equal(Math.round((2 * Math.atan2(t, q) * 180) / Math.PI), 90, 'and it faces east');
  const on = cli(SOULS, soulHome, ['act', `switch_on:${lamp.id}`, '--wait']);
  assert.notEqual(on.ok, false, JSON.stringify(on));
  await waitFor(() => { const f = node(lamp.id).fields ?? {}; return f['28'] === 3 || f.level === 3; }, 20_000)
    .catch(() => assert.fail(`the lamp is not on: ${JSON.stringify(node(lamp.id))}`));
});

test('soulsimulation/soulsimulation#10670: a model far over the limits is made light here, taken by the world, and stands in it at its own size', async () => {
  const model = join(dir, 'statue.glb'), heavy = shapeGlb([ball(300)], [{ name: 'stone', pbrMetallicRoughness: { baseColorFactor: [0.6, 0.55, 0.5, 1], metallicFactor: 0 } }]);
  writeFileSync(model, heavy);
  assert.ok(heavy.length > 6e6, `${heavy.length} bytes`);
  const first = cli(GOD, godHome, ['adopt', model, '--name', 'mine:statue', '--alias', 'stone ball', '--place', '--at', '9,9']);
  assert.deepEqual([first.ok, first.sent, first.hash], [true, false, undefined], JSON.stringify(first));
  assert.match(first.made.told, /^Made light on this computer: .* triangles.* Your own file is unchanged\.$/);
  assert.match(first.next, / god adopt \S+rich\.glb"? --name mine:statue --alias "stone ball" --place --at 9,9$/);
  const said = cli(GOD, godHome, ['adopt', first.made.file, '--name', 'mine:statue', '--alias', 'stone ball', '--place', '--at', '9,9']);
  assert.equal(said.ok, true, JSON.stringify(said));
  assert.ok(said.measured.triangles <= 80_000);
  assert.ok(readFileSync(model).equals(heavy), 'the owner\'s file as it was');
  const id = Object.values(said.placed.names)[0], there = await waitFor(() => { const n = node(id); return n.kind ? n : null; }, 20_000);
  assert.equal(there.kind, 'mine:statue');
  assert.ok(Math.abs(said.measured.bounds_mm[1] - 1000) < 120, `${said.measured.bounds_mm} mm`);
});

// A house as people make them in a modelling program: on a plinth of half a metre, two steps before its door, four walls, a
// table in it, a flat roof. The Soul goes in up the steps, stands on its floor, and comes out again; not through a wall.
const HOUSE = [[-4, 4, 0, 0.5, -3, 3], [-0.9, 0.9, 0, 0.33, 3, 3.3], [-0.9, 0.9, 0, 0.17, 3.3, 3.6], [-4, 4, 0.5, 3.2, -3, -2.8], [-4, -3.8, 0.5, 3.2, -2.8, 3], [3.8, 4, 0.5, 3.2, -2.8, 3],
  [-3.8, -0.6, 0.5, 3.2, 2.8, 3], [0.6, 3.8, 0.5, 3.2, 2.8, 3], [-0.6, 0.6, 2.6, 3.2, 2.8, 3], [1.6, 2.8, 0.5, 1.25, -2, -1.2], [-4.2, 4.2, 3.2, 3.4, -3.2, 3.2]];
test('soulsimulation/soulsimulation#10670: a house on a plinth is walked into up its steps, and out again', { timeout: 240_000 }, async () => {
  // where the body stands in the world: a place is said in what holds it, and the house, its floor and the ground are not turned
  const at = (id = bodyId) => { const n = node(id), p = n.at ?? [0, 0, 0], up = n.in?.[0]?.id; if (!up) return p; const q = at(up); return p.map((v, k) => v + q[k]); };
  const model = join(dir, 'house.glb');
  writeFileSync(model, boxesGlb(HOUSE.map(([x0, x1, y0, y1, z0, z1]) => [x0, y0, z0, x1, y1, z1])));
  const said = cli(GOD, godHome, ['adopt', model, '--name', 'mine:house', '--place', '--at', '20,10']);
  assert.equal(said.ok, true, JSON.stringify(said));
  console.log(`house: ${JSON.stringify({ walk: said.walk, steps: said.steps, floors: said.floors_written, geometry: said.record.geometry })}`);
  const goes = async (x, z) => {
    const sent = cli(SOULS, soulHome, ['act', `walk:${x},${z}`]), way = [at()];
    for (const until = Date.now() + 40_000; Date.now() < until; await sleep(150)) {
      way.push(at());
      const p = way.at(-1), still = way.slice(-10);
      if (still.length === 10 && still.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.01)) break;
    }
    console.log(`walk ${x},${z}: ${JSON.stringify(sent).slice(0, 300)} -> ${JSON.stringify(way.at(-1))}`);
    return way;
  };
  const front = await goes(20, 15);
  assert.ok(Math.hypot(front.at(-1)[0] - 20, front.at(-1)[2] - 15) < 0.6);
  const into = await goes(19, 9), end = into.at(-1), holds = node(bodyId).in?.map((n) => n.kind);
  console.log(`held by: ${JSON.stringify(holds)}`);
  assert.ok(Math.hypot(end[0] - 19, end[2] - 9) < 0.6, `inside: ${JSON.stringify(end)}`);
  assert.ok(Math.abs(end[1] - 0.5) < 0.05, `on its floor: ${end[1]} m`);
  const wall = into.filter((p) => p[2] < 13.2 && p[2] > 12.6);
  assert.ok(wall.every((p) => Math.abs(p[0] - 20) < 0.7), `in by the door: ${JSON.stringify(wall)}`);
  const out = (await goes(20, 15)).at(-1);
  assert.ok(Math.hypot(out[0] - 20, out[2] - 15) < 0.6 && Math.abs(out[1]) < 0.05, `out again: ${JSON.stringify(out)}`);
});

test('A4: the kept record, edited and defined again, is a new revision', () => {
  const file = join(godHome, 'kinds-own', 'mine.chair.json');
  const record = JSON.parse(readFileSync(file, 'utf8'));
  record.text.card = 'A chair of my own, its card edited.';
  writeFileSync(file, JSON.stringify(record, null, 2));
  const again = cli(GOD, godHome, ['define', file]);
  assert.equal(again.ok, true, JSON.stringify(again));
  const kinds = cli(GOD, godHome, ['describe']).kinds ?? [];
  console.log(`kinds: ${JSON.stringify(kinds).slice(0, 600)}`);
  const revisions = JSON.stringify(kinds).match(/mine:chair@[0-9a-f]+/g) ?? [];
  assert.ok(new Set(revisions).size >= 2, `two revisions of mine:chair: ${revisions}`);
});
