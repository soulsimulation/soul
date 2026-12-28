// soulsimulation/soulsimulation#6468 on a real local world: N2's test world seeded with one Soul and a creator (`worldd seed
// --creator`), served by `worldd serve` behind the real gateway with its uploads on (`--uploads`, `--assets-check`).
// The creator uploads a model built here from boxes (a 3 m deck 0.3 m high and a block whose top is 0.9 m up), defines
// a kind of it with `define --tops` and places one: the god is told the block's top is too high, and the seeded Soul
// walks onto the deck's floor and stands on its top. The same record defined without --tops (as today) gives its thing
// no floor. Run as places.world.test.mjs is run (the kit's world programs and assets-check, or
// WORLDD, GATEWAYD, TESTWORLD, ASSETS_CHECK and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under
// the OS temp dir.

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

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const ASSETS_CHECK = process.env.ASSETS_CHECK ?? join(dirname(bin('gatewayd')), 'assets-check');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld'), ASSETS_CHECK]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-6468-'));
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

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/body/humanoid.json')));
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
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

// The model, metres: a 3 m deck 0.3 m high, and beside it a 1.5 m block whose top is 0.9 m up. The world measures it
// base-centred (x spans -1.5..4.5 m, so it moves 1.5 m to -x): the deck about x = -1.5, the block about x = 2.25.
const MODEL = [[-1.5, 0, -1.5, 1.5, 0.3, 1.5], [3, 0, -0.75, 4.5, 0.9, 0.75]];
const DECK_X = -1.5;
/** A record of the uploaded model in the god's own namespace: its walk boxes are the block's, none under the deck. */
function recordFile(name, hash) {
  const f = join(dir, `${name}.json`);
  writeFileSync(f, JSON.stringify({ format: 'souls-entry/1', kind: `tops:${name}`, owner: 'thing',
    geometry: { bounds_mm: [6000, 900, 3000], solids_mm: [[2250, 0, 750, 750, 0, 0, 900]] }, looks: { model: `upload:${hash}` }, text: { card: 'A low deck with a block beside it.' } }));
  return f;
}
const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };

/** The floor nodes a placed thing holds: what the world made of its kind's `geometry.floors`. */
const floorsOf = (id) => cli(GOD, godHome, ['describe']).nodes.filter((n) => n.parent === id && /:floor$/.test(String(n.kind).split('@')[0]));

test('A1, A2: a model uploaded and defined with --tops: its 0.9 m top is told too high, and the Soul stands on its deck', async () => {
  const model = join(dir, 'deck.glb');
  writeFileSync(model, boxesGlb(MODEL));
  const up = cli(GOD, godHome, ['upload', model]);
  assert.equal(up.state, 'allowed', JSON.stringify(up));
  assert.deepEqual(up.tops.floors, [{ top_mm: 300, size_mm: [3000, 3000], at_mm: [-1500, 0] }], JSON.stringify(up.tops));
  assert.deepEqual(up.tops.higher.map((r) => r.top_mm), [900]);
  assert.equal(up.kept, `uploads/${up.hash}.json`);
  assert.ok(existsSync(join(godHome, 'uploads', `${up.hash}.json`)), 'kept in the god\'s home by hash');

  // A2: defined with --tops: the deck written, the block's top listed back by name with its height, not written.
  const defined = cli(GOD, godHome, ['define', recordFile('deck', up.hash), '--tops']);
  assert.equal(defined.ok, true, JSON.stringify(defined));
  assert.equal(defined.floors_written, 1);
  assert.deepEqual(defined.not_written.map((r) => [r.code, r.top]), [['walk.top-too-high', 0.9]]);
  // As today, for the control: the same record without --tops.
  const plain = cli(GOD, godHome, ['define', recordFile('plain', up.hash)]);
  assert.equal(plain.ok, true, JSON.stringify(plain));
  assert.equal(plain.floors_written, undefined);

  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const deck = placed(cli(GOD, godHome, ['place', 'tops:deck', '--in', ground.id, '--at', '12,0,6']));
  const plainDeck = placed(cli(GOD, godHome, ['place', 'tops:plain', '--in', ground.id, '--at', '12,0,14']));
  assert.deepEqual(floorsOf(plainDeck), [], 'as today: a record with no floors gives its thing none');

  // A1: the deck's floor is a place to stand; the seeded Soul walks onto it and stands on its top.
  const floors = floorsOf(deck);
  assert.equal(floors.length, 1, `the deck holds the floor its kind declares: ${JSON.stringify(cli(GOD, godHome, ['describe', deck]))}`);
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const body = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000), bodyId = typeof body === 'string' ? body : body.id;
  const walked = cli(SOULS, soulHome, ['act', floors[0].id, '--wait']);
  assert.equal(walked.phase ?? walked.final ?? walked.result, 'done', JSON.stringify(walked));
  const on = await waitFor(() => { const p = cli(GOD, godHome, ['describe', bodyId]).at; return Math.abs(p[1] - 0.3) <= 0.02 ? p : null; }, 10_000)
    .catch(() => assert.fail(`the Soul stands at ${cli(GOD, godHome, ['describe', bodyId]).at}, not on the deck's top (0.3 m)`));
  console.log(`the Soul stands on the deck at ${on} m`);
  // a body on a floor gives its place in the frame of the thing that holds the floor
  assert.ok(cli(GOD, godHome, ['describe', bodyId]).in.some((p) => p.id === deck), 'on the deck\'s own floor');
  assert.ok(Math.abs(on[0] - DECK_X) <= 1.5 && Math.abs(on[2]) <= 1.5, `on the deck: ${on}`);
});
