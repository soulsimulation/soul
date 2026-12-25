// K16 (#6066) on a real local world, as K14's `../creator/places.world.test.mjs` sets one up: N2's test world (the
// open ground, its places and a turned building with two storeys of rooms) seeded with one Soul and a creator, served
// by `worldd serve` behind the real gateway. The creator names a cinema round two rooms of the building and a meeting
// spot round the Soul once it has joined; the Soul's connected daemon finds a room "in the cinema", sees the cinema
// in its building (not on the open ground), and its `look` says which named place it is in and lists the ones around.
// Run from v2/ after `cargo build -p gatewayd -p worldd -p testworld --locked`, with replica's wasm-bindgen package in
// target/wasm-load/pkg (or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own
// folder under the OS temp dir.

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
const GOD = join(here, '../creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-k16-'));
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
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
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

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  // a hill 3 m high east of x 40, up a slope from x 32
  const file = join(dir, 'testworld-s1-t0.facts.json'), facts = JSON.parse(readFileSync(file, 'utf8')), N = 16, tiles = [];
  for (let tz = -3; tz < 3; tz++) for (let tx = -3; tx < 3; tx++) {
    const h = Buffer.alloc((N + 1) ** 2 * 4);
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h.writeInt32LE(Math.round(Math.max(0, Math.min(1, (tx * 64 + i * 4 - 32) / 8)) * 3000), (j * (N + 1) + i) * 4);
    tiles.push({ tx, tz, heights: h.toString('base64'), classes: Buffer.alloc(N * N).toString('base64') });
  }
  facts.ground = { tileM: 64, tiles };
  writeFileSync(file, JSON.stringify(facts));
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/body/humanoid.json')));
  for (const k of ['kitchen/cup', 'construction/stair_flight']) writeFileSync(join(entries, `${k.replace('/', '-')}.json`), readFileSync(resolve(v2, `kit/share/content/kinds/${k}.json`)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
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

test('the levels of a real world: from the lawn, from a hill, by a raised top', async () => {
  const nodes = () => cli(GOD, godHome, ['describe']).nodes, kindIs = (n, k) => String(n.kind).split('@')[0].endsWith(`:${k}`), first = nodes(), ground = first.find((n) => kindIs(n, 'ground')).id;
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const walk = (...to) => cli(SOULS, soulHome, ['walk', ...to, '--wait']), at = () => { const id = cli(SOULS, soulHome, ['status']).body; return cli(GOD, godHome, ['describe', id]).at; };
  const names = (a) => { assert.equal(a.ok, true, JSON.stringify(a)); return Object.values(a.names)[0]; };
  const flight = names(cli(GOD, godHome, ['place', 'mars:stair_flight', '--in', ground, '--at', '12,-14'])), top = await waitFor(() => nodes().find((n) => n.parent === flight && kindIs(n, 'floor')), 10_000);
  console.log(`TOP ${JSON.stringify(cli(GOD, godHome, ['describe', top.id]))}`);
  const high = names(cli(GOD, godHome, ['place', 'eden:cup', '--in', top.id, '--at', '1.5,2.01,0', '--title', 'High cup']));
  const low = names(cli(GOD, godHome, ['place', 'eden:cup', '--in', ground, '--at', '20,-14', '--title', 'Low cup']));
  const far = names(cli(GOD, godHome, ['place', 'eden:cup', '--in', ground, '--at', '46,5', '--title', 'Hill cup']));
  await waitFor(() => ['high cup', 'low cup', 'hill cup'].every((c) => cli(SOULS, soulHome, ['find', c]).found?.length), 20_000);
  const room = first.find((n) => kindIs(n, 'room') && kindIs(first.find((f) => f.id === n.parent), 'floor'));
  console.log(`LEVELS lawn: at ${at()}`);
  for (const w of ['1 m N of the high cup', '1 m N of the low cup', `1 m N of ${room.id}`]) { const a = walk(w); console.log(`LEVELS lawn ${w}: ${a.ok} ${a.code ?? ''} ${a.detail ?? a.resolved?.place}; now at ${at()}`); }
  const up = walk('1 m N of the hill cup');
  console.log(`LEVELS up the hill: ${up.ok} ${up.detail ?? up.resolved?.place}; now at ${at()}`);
  for (const w of [`1 m N of ${room.id}`, '1 m N of the high cup', '1 m N of the low cup']) { const a = walk(w); console.log(`LEVELS hill ${w}: ${a.ok} ${a.code ?? ''} ${a.detail ?? a.resolved?.place}; now at ${at()}`); }
  const on = walk('0.1 m E of the high cup'); console.log(`LEVELS lawn, a hand beside it: ${on.ok} ${on.detail ?? on.resolved?.place}; now at ${at()}`);
  const back = walk(high); console.log(`LEVELS to the high cup itself: ${back.ok} ${back.detail ?? back.away_m}; now at ${at()}`);
  const by = walk('0.3 m W of the high cup'); console.log(`LEVELS beside it: ${by.ok} ${by.detail ?? by.resolved?.place}; now at ${at()}`);
});
