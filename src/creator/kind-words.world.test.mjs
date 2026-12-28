// #6449 on a real local world: N2's test world seeded with one Soul, a creator and five library entries (a body, a
// bench, and the three kinds whose cards name their parts: swings, a bathtub and a chalkboard), served by `worldd
// serve` behind the real gateway. The Soul's home holds the entries' named parts (A2). The creator gives the bench
// kind a world word, and the Soul's daemon, connected all along, finds a bench by it within 5 s, saying why (A3);
// changed, the old word finds it no more (A5).
// Run from v2/ after `cargo build -p gatewayd -p worldd -p testworld --locked`, with replica's wasm-bindgen package in
// target/wasm-load/pkg (or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build; SOULS_KINDS a
// content/kinds folder other than the kit's). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { kindsDir } from '../home/kinds-dir.mjs';
import { ownRecord } from './adopt.mjs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-6449-'));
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
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

const NAMED = { 'eden:swings': ['swing_1', 'swing_2'], 'eden:bathtub': ['taps'], 'eden:chalkboard': ['face'] };
let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const from of ['body/humanoid.json', 'seating/bench.json', 'play/swings.json', 'washing/bathtub.json', 'signage/chalkboard.json']) {
    writeFileSync(join(entries, from.replace('/', '-')), readFileSync(join(KINDS, from)));
  }
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gateway = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gateway);
  godHome = homeFor('god', `c_${creator}`, godToken, gateway);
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

test('A2: a paired home\'s kinds files hold the named parts of the three entries', async () => {
  const held = () => {
    const kinds = {};
    const at = kindsDir(soulHome, 'local');
    for (const f of readdirSync(at).filter((f) => f.endsWith('.json'))) {
      try { const e = JSON.parse(readFileSync(join(at, f), 'utf8')); if (e?.kind) kinds[e.kind] = e; } catch { /* a mark */ }
    }
    return Object.keys(NAMED).every((k) => kinds[k]) ? kinds : null;
  };
  const kinds = await waitFor(held, 20_000);
  for (const [kind, at] of Object.entries(NAMED)) {
    const parts = kinds[kind].card?.parts ?? [];
    console.log(`${kind}: ${parts.map((p) => `${kinds[kind].text[p.name]} at ${p.at}`).join('; ')}`);
    assert.deepEqual(parts.map((p) => p.at), at, kind);
    for (const p of parts) assert.equal(typeof kinds[kind].text[p.name], 'string', `${kind}: ${p.name} is words of its text`);
  }
});

test('A3, A5: kind-words gives the bench kind a world word; the Soul finds a bench by it within 5 s; changed, the old word finds none', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const placed = cli(GOD, godHome, ['place', 'eden:bench', '--in', ground.id, '--at', '9,0,9']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const bench = placed.names['1'];
  await waitFor(() => (cli(SOULS, soulHome, ['find', 'bench']).found ?? []).some((r) => r.id === bench), 20_000);
  assert.ok(!(cli(SOULS, soulHome, ['find', 'pew']).found ?? []).some((r) => r.id === bench), 'no pew before');

  const set = cli(GOD, godHome, ['kind-words', 'eden:bench', '--alias', 'pew']);
  assert.equal(set.ok, true, JSON.stringify(set));
  const t0 = Date.now();
  const row = await waitFor(() => (cli(SOULS, soulHome, ['find', 'pew']).found ?? []).find((r) => r.id === bench), 5_000);
  console.log(`find pew gave the bench ${Date.now() - t0} ms after kind-words answered: ${JSON.stringify(row.why)}`);
  assert.ok(row.why.includes('is: pew'), JSON.stringify(row.why));

  // A4 on the world: a ninth word is refused by the client, with the limit, and nothing is sent
  const nine = cli(GOD, godHome, ['kind-words', 'eden:bench', ...Array.from({ length: 9 }, (_, i) => ['--alias', `w${i}`]).flat()]);
  assert.equal(nine.code, 'kind-words.too-many', JSON.stringify(nine));

  const changed = cli(GOD, godHome, ['kind-words', 'eden:bench', '--alias', 'settle']);
  assert.equal(changed.ok, true, JSON.stringify(changed));
  await waitFor(() => (cli(SOULS, soulHome, ['find', 'settle']).found ?? []).some((r) => r.id === bench), 5_000);
  assert.ok(!(cli(SOULS, soulHome, ['find', 'pew']).found ?? []).some((r) => r.id === bench), 'the old word finds the bench no more');

  const cleared = cli(GOD, godHome, ['kind-words', 'eden:bench', '--clear']);
  assert.equal(cleared.ok, true, JSON.stringify(cleared));
  await waitFor(() => !(cli(SOULS, soulHome, ['find', 'settle']).found ?? []).some((r) => r.id === bench), 5_000);
});

test('soulsimulation/soulsimulation#11731: the world takes a copy whose record says what it was made like, and the Soul finds it', async () => {
  const made = cli(GOD, godHome, ['make', '--name', 'yard:long_bench', '--like', 'eden:bench', '--width', '2.4', '--place', '--at', '13,9']);
  assert.equal(made.ok, true, JSON.stringify(made));
  assert.equal(JSON.parse(readFileSync(ownRecord(godHome, 'yard:long_bench'), 'utf8')).looks.like, 'eden:bench');
  const [id] = Object.values(made.placed.names);
  await waitFor(() => (cli(SOULS, soulHome, ['find', 'long bench']).found ?? []).some((r) => r.id === id), 20_000);
});
