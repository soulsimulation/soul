// soulsimulation/soulsimulation#10083 on a real local world: two Souls hold a crate up, a third, a low one, stands under
// it, and one of the two asks to leave. The load can't come down. The world says so to the third as well, which is not in
// their crew, and her client tells her where to walk. She walks there, and the load comes down.
// The world of an earlier kit says it to the crew alone: the test is skipped by name with it (`SINCE`).
// Run as hold.world.test.mjs is run (the kit's world programs, or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG
// naming a build). Fake minds; its own folder under the OS temp dir.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds'), SOULS = join(here, '../cli/souls.mjs');
/** The first kit 2.x whose world says it to who stands in the way: 2.48 does not; to be set as that kit is pinned. */
const SINCE = 49;
const [major, minor] = JSON.parse(readFileSync(join(root, 'kit.pin.json'), 'utf8')).version.split('.').map(Number);
// `npm test` names the kit's own programs in WORLDD: one named elsewhere is a build, and is tested.
const ofKit = !process.env.WORLDD || !relative(join(root, 'kit'), process.env.WORLDD).startsWith('..');
const skip = ofKit && major === 2 && minor < SINCE && 'the world of this kit tells the crew alone who is in the way of its load: nothing is tested here';
// 600 mm high and held at its middle, so its underside is 750 mm up: a body of 700 mm walks under it.
const CRATE = { format: 'souls-entry/1', kind: 'test:crate', owner: 'thing',
  points: { left: { role: 'grip', at_mm: [0, 300, -1000] }, middle: { role: 'grip', at_mm: [0, 300, 0] }, right: { role: 'grip', at_mm: [0, 300, 1000] } },
  geometry: { bounds_mm: [600, 600, 2000], solids_mm: [[0, 0, 300, 1000, 0, 0, 600]] }, motion: { how: 'two_hands' }, loose: { ever: true } };
const ENTRIES = { 'body-humanoid.json': readFileSync(join(KINDS, 'body/humanoid.json'), 'utf8'), 'construction-carry.json': readFileSync(join(KINDS, 'construction/carry.json'), 'utf8'), 'test-crate.json': JSON.stringify(CRATE) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-10083-')), procs = [], daemons = [];

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out: ${f}`);
    await sleep(100);
  }
}
/** The test world with the crate lying on its open ground at (34, -14) m, along z. */
function withCrate(facts) {
  const ref = 'crate@1';
  facts.kinds.push({ ref, hash: createHash('sha256').update(ref).digest('hex'), name: 'test:crate', form: 'point' });
  facts.things.push({ id: 'crate', ref, def: ref, parent: null, pose: [34_000, 0, -14_000, 0], scale_ppm: 1_000_000, name: 'crate', solids: [[0, 0, 300, 1000, 0, 0, 600, 5, 0]] });
  return facts;
}
/** Soul `k` of the seeded world in `folder` is built low, 700 mm, as worldd's own served tests build theirs. */
function low(folder, k) {
  writeFileSync(join(folder, 'bodies.json'), JSON.stringify({ format: 'souls/bodies/1', bodies: [{ preset: 'short', hash: '31'.repeat(32), size: 'standard', height: 700, hover: 0 }] }));
  const file = join(folder, 'world.json'), world = JSON.parse(readFileSync(file, 'utf8'));
  world.souls[k].push('short');
  writeFileSync(file, JSON.stringify(world));
}

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('one outside the crew who stands where its load has to come down is told so, and where to walk', { skip, timeout: 300_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const facts = join(dir, 'testworld-s1-t0.facts.json'), folder = join(dir, 'world'), entries = join(dir, 'entries');
  writeFileSync(facts, JSON.stringify(withCrate(JSON.parse(readFileSync(facts, 'utf8')))));
  mkdirSync(entries);
  for (const [name, text] of Object.entries(ENTRIES)) writeFileSync(join(entries, name), text);
  await run(bin('worldd'), ['seed', '--facts', facts, '--dir', folder, '--souls', '3', '--at', '34,-10', '--entries', entries]);
  low(folder, 2);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const names = ['ada', 'bo', 'cy'];
  const souls = tokens.map((token, k) => {
    const id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, names[k], '.souls');
    mkdirSync(join(home, 'kinds'), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } } }));
    beenHere(home, id);
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    for (const [name, text] of Object.entries(ENTRIES)) writeFileSync(join(home, 'kinds', name), text);
    const rt = runtimeOf(home, id);
    daemons.push(rt);
    const cli = (...args) => {
      const r = spawnSync(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
      const last = r.stdout.trim().split('\n').at(-1);
      console.log(`${names[k]}$ souls ${args.join(' ')}\n${last.slice(0, 900)}`);
      return JSON.parse(last);
    };
    // what `wait` hands over of a load, each line once
    const heard = [], lines = async () => {
      const got = await request(rt.socket, { op: 'wait', seconds: 1 });
      JSON.stringify(got, (_, v) => { if (['in-loads-way', 'load-waits'].includes(v?.what)) { heard.push(v); console.log(`${names[k]} told ${JSON.stringify(v)}`); } return v; });
      return heard;
    };
    return Object.assign(cli, { rt, lines });
  });
  const [ada, bo, cy] = souls;
  for (const s of souls) s('status');
  for (const s of souls) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  for (const s of souls) s('act', 'life:join');
  const bodies = [];
  for (const s of souls) bodies.push(await waitFor(() => s('status').body));
  const crate = await waitFor(() => ada('find', 'crate').found?.find((f) => f.name === 'crate')?.id);
  for (const [soul, end] of [[ada, 'left'], [bo, 'right']]) { const a = soul('carry', 'grip', crate, end); assert.equal(a.ok, true, JSON.stringify(a)); }
  const crew = /carry lift ([0-9a-f]{32}-\d+)/.exec(ada('carry', 'offer', bodies[1]).next)?.[1];
  // the offer is open to him once his client has it, a moment after the one who made it is answered
  const accepted = await waitFor(() => { const a = bo('carry', 'accept'); return a.code !== 'carry-no-offer' && a; });
  assert.equal(accepted.ok, true, JSON.stringify(accepted));
  await sleep(1000);
  // lifted, each carrier first at its grip where the world says one is not (the refusal's own step, as crew-far follows it)
  let lifted = ada('carry', 'lift', crew, crate);
  for (let steps = 0; !lifted.ok && steps < 4; steps++) {
    const mine = lifted.try?.act, told = /"Please (walk) ([-\d.,]+):/.exec(lifted.try?.command ?? '');
    assert.ok(mine || told, `a refused lift gives its next step: ${JSON.stringify(lifted)}`);
    assert.equal((mine ? ada('act', mine, '--wait') : bo('act', `${told[1]}:${told[2]}`, '--wait')).phase, 'done');
    lifted = ada('carry', 'lift', crew, crate);
  }
  assert.equal(lifted.ok, true, JSON.stringify(lifted));
  await sleep(1000);

  // Cy, never in their crew, goes and stands under it, a little to the east of its middle
  for (const to of ['37,-14', '34.3,-14']) { const got = cy('act', `walk:${to}`, '--wait'); assert.equal(got.phase, 'done', JSON.stringify(got)); }
  assert.deepEqual(await cy.lines(), [], 'nothing waits for her yet');
  const leave = bo('leave', crew);
  assert.equal(leave.ok, true, JSON.stringify(leave));
  await waitFor(async () => (await cy.lines()).length, 20_000);
  for (let k = 0; k < 3; k++) await cy.lines();
  const heard = await cy.lines();
  assert.equal(heard.length, 1, `once: ${JSON.stringify(heard)}`);
  const [line] = heard;
  assert.deepEqual([line.what, line.activity], ['in-loads-way', crew]);
  assert.equal(line.note, `you stand where crate (${crate}) has to come down: whoever holds it last cannot let go until you have moved`);
  const walk = /^step clear of it: `walk ([-\d.]+),([-\d.]+)`$/.exec(line.try ?? line.next);
  assert.ok(walk, JSON.stringify(line));
  assert.ok(Math.abs(walk[1] - 36.3) <= 0.3 && Math.abs(Number(walk[2]) + 14) <= 0.6, `two metres east, straight away from the load: ${walk[0]}`);
  // what it says can be done as printed, and ends the wait
  const went = cy('walk', `${walk[1]},${walk[2]}`, '--wait');
  assert.equal(went.phase, 'done', JSON.stringify(went));
  const left = bo('receipt', String(leave.sequence), '--wait');
  assert.equal(left.phase, 'done', JSON.stringify(left));
  for (let k = 0; k < 2; k++) await cy.lines();
  assert.equal((await cy.lines()).length, 1, 'nothing more after it');
});
