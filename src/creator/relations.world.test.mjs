// Place by relation (soulsimulation/soulsimulation#6463) on a real local world: N2's test world (an import-eden world: the open
// ground and a turned building) seeded with one Soul, a creator (`worldd seed --creator`) and three library entries (a
// body, `eden:chair` and `eden:table`), served by `worldd serve` behind the real gateway. The creator places a table by
// coordinates, then a chair `--against` it: the client chooses the spot on its copy and sends one ordinary edit; the
// chair faces the table, and the seeded Soul walks to it and sits on it. Run as places.world.test.mjs is run (the kit's
// world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder
// under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-6463-'));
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

let soulHome, godHome, soulToken, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of [['body-humanoid.json', 'body/humanoid.json'], ['seating-chair.json', 'seating/chair.json'], ['furniture-table.json', 'furniture/table.json']]) {
    writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  }
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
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


test('indoors: a thing placed near, against or between things in a room, or against the room itself, is in that room', async () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes, rooms = nodes.filter((n) => /:room(@|$)/.test(n.kind)), why = [];
  assert.ok(rooms.length, 'the test world\'s building has rooms');
  let done = null;
  for (const room of rooms) { // the first with space for five tables and chairs
    const names = [], put = (kind, ...words) => {
      const a = cli(GOD, godHome, ['place', kind, ...words]);
      if (!a.ok) { why.push(`${kind} ${words.join(' ')}: ${a.code} ${a.detail}`); return null; }
      return names[names.push(Object.values(a.names)[0]) - 1];
    };
    const first = put('eden:table', '--inside', room.id), wall = first && put('eden:table', '--against', room.id);
    if (wall && put('eden:chair', '--between', first, wall) && put('eden:chair', '--near', wall) && put('eden:chair', '--against', first)) {
      const now = new Map(cli(GOD, godHome, ['describe']).nodes.map((n) => [n.id, n.parent]));
      for (const id of names) assert.deepEqual([now.get(id), cli(GOD, godHome, ['where', id]).room?.id], [room.id, room.id], id);
      done = room.id;
    }
    for (const _ of names) assert.equal(cli(GOD, godHome, ['undo']).ok, true);
    if (done) break;
  }
  assert.ok(done, why.join('\n'));
});

test('A2: a chair placed --against a table faces it, and the seeded Soul sits on it', async () => {
  const nodes = cli(GOD, godHome, ['describe']).nodes, ground = nodes.find((n) => /:ground$/.test(n.kind));
  assert.ok(ground, 'the test world\'s open ground');
  const joined = cli(SOULS, soulHome, ['act', 'life:join']);
  assert.equal(joined.ok, true, JSON.stringify(joined));
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);

  const table = cli(GOD, godHome, ['place', 'eden:table', '--in', ground.id, '--at', '12,0,8', '--title', 'oak table']);
  assert.equal(table.ok, true, JSON.stringify(table));
  const tableId = Object.values(table.names)[0];

  // check prints the spot and the facing it would send; nothing is placed
  const checked = cli(GOD, godHome, ['check', 'place', 'eden:chair', '--against', tableId]);
  assert.equal(checked.ok, true, JSON.stringify(checked));
  assert.equal(checked.chose.in, ground.id);
  const chair = cli(GOD, godHome, ['place', 'eden:chair', '--against', tableId, '--title', 'oak chair']);
  assert.equal(chair.ok, true, JSON.stringify(chair));
  assert.deepEqual(chair.chose, checked.chose, 'the edit sent what check chose');
  const chairId = Object.values(chair.names)[0];

  // It stands by the table, in its parent, and faces it: its +z toward the table's centre.
  const at = (id) => cli(GOD, godHome, ['describe', id]).at;
  const c = at(chairId), t = at(tableId);
  assert.deepEqual([c[0], c[2]], chair.chose.at);
  const gap = Math.hypot(t[0] - c[0], t[2] - c[2]);
  assert.ok(gap < 1, `the chair is against the table: ${gap} m apart`);
  const facing = ((Math.atan2(t[0] - c[0], t[2] - c[2]) * 180) / Math.PI + 360) % 360;
  assert.ok(Math.abs(((chair.chose.yaw - facing + 540) % 360) - 180) < 1, `it faces the table: yaw ${chair.chose.yaw}, toward it ${facing}`);

  // The seeded Soul walks to it and sits on it.
  const walked = cli(SOULS, soulHome, ['act', chairId, '--wait']);
  assert.equal(walked.phase ?? walked.final ?? walked.result, 'done', JSON.stringify(walked));
  const sat = cli(SOULS, soulHome, ['act', `sit:${chairId}`, '--wait']);
  assert.equal(sat.phase ?? sat.final ?? sat.result, 'done', JSON.stringify(sat));
  const body = cli(SOULS, soulHome, ['status']).body, bodyId = typeof body === 'string' ? body : body.id;
  const seated = await waitFor(() => cli(GOD, godHome, ['describe']).nodes.find((n) => n.id === bodyId && n.parent === chairId), 20_000);
  console.log(`the Soul sits on the chair placed --against the table: ${JSON.stringify(seated)}`);
});
