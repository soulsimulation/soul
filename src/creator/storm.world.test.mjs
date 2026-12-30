// A street after a storm (soulsimulation/soulsimulation#11536) on a real local world: the test world, a creator, eight
// kinds of the library. `god select` with --lean, --fall, --shift, --shade and --colors as one edit the world takes, what
// it refuses left as it stood, and one undo. Run as places.world.test.mjs is run (the kit's world programs, or WORLDD,
// GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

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
import { rot, unit } from './named.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11536-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body','humanoid'],['rest','tree'],['places','house'],['street','lamp_post'],['doors','door'],['seating','bench'],['plants','hedge'],['furniture','table'],['camp','campfire']].map(([a, b]) => [`${a}-${b}.json`, `${a}/${b}.json`]).filter(([, f]) => existsSync(resolve(here, '../../kit/share/content/kinds', f)));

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
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 420)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  // the world's entries, as a pairing keeps them (`<home>/kinds/*.json`)
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}

let soulHome, godHome, soulToken, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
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

const god = (...a) => cli(GOD, godHome, a);
const tilt = (q) => (Math.acos(Math.min(1, rot(unit(q.map(Number)), [0, 1, 0])[1])) * 180) / Math.PI;

test('a street after a storm: one edit, each its own, one undo', { timeout: 240_000 }, async () => {
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id;
  const row = (kind, n, x, z, gap) => Object.values(god('place', kind, '--in', ground, '--at', `${x},0,${z}`, '--row', String(n), '--gap', String(gap)).names);
  const lamps = row('eden:lamp_post', 10, 0, -40, 3), trees = row('eden:tree', 5, 0, -58, 7), benches = row('eden:bench', 4, 0, -48, 2);
  const house = Object.values(god('place', 'eden:house', '--in', ground, '--at', '40,0,-48').names)[0], door = Object.values(god('place', 'eden:door', '--in', ground, '--at', '28,0,-48').names)[0];
  const all = [...lamps, ...trees, ...benches, house, door], stands = () => { const by = new Map(god('describe').nodes.map((n) => [n.id, n])); return new Map(all.map((id) => [id, by.get(id)])); };
  // all of each: where it stands, how high, its turn, its lean and its fields, a tint among them (a first tint undone is the
  // empty list, the engine's own word for none; a lamp that went out and is lit again says so, one that never went out does not)
  const whole = () => { const f = join(dir, 'whole.json'); god('export', f); const by = new Map(JSON.parse(readFileSync(f, 'utf8')).nodes.map((n) => [n.id, n])); for (const n of by.values()) { if (n.fields?.[145]?.length === 0) delete n.fields[145]; if (n.fields?.[28] === 1) delete n.fields[28]; } return Object.fromEntries(all.map((id) => [id, by.get(id)])); };
  const was = stands(), before = whole(), words = ['--ids', all.join(','), '--lean', '10', '--fall', '0.3', '--shift', '0.4', '--shade', '0.6..0.9', '--toward', '1,0'];
  const asked = god('select', ...words);
  assert.equal(asked.code, 'select.how-many');
  const t0 = Date.now(), did = god('select', ...words, '--expect', asked.expect);
  console.log(`one edit of ${all.length}: ${Date.now() - t0} ms`, JSON.stringify(did.varied), did.did);
  assert.equal(did.ok, true, did.detail);
  assert.ok(did.varied.leaned >= 8 && did.varied.fell >= 3, JSON.stringify(did.varied));
  assert.equal(did.varied.shaded, all.length);
  assert.equal(did.varied.not_moved.buildings, 1);
  assert.ok(did.varied.not_moved['doors, windows, stairs and decks'] >= 1);
  const now = stands(), spot = (m, id) => JSON.stringify(m.get(id).at ?? m.get(id).pos);
  assert.equal(spot(now, house), spot(was, house)); assert.equal(spot(now, door), spot(was, door));
  assert.ok(lamps.filter((id) => spot(now, id) !== spot(was, id)).length >= 8, 'the lamps are out of line');
  const leans = whole();
  assert.equal(all.filter((id) => tilt(leans[id].pose.orientation) > 0.5).length, did.varied.leaned + did.varied.fell, 'as many lean or lie as the answer says');
  const undone = god('undo');
  assert.equal(undone.ok, true);
  const back = stands();
  for (const id of all) assert.equal(spot(back, id), spot(was, id), id);
  assert.deepEqual(whole(), before, 'one undo puts all of it back: height, turn, lean and colour too');
  // the same words come out the same; smaller numbers with the same seed, milder
  const send = (list) => god('select', ...list, '--expect', god('select', ...list).expect);
  assert.deepEqual(send(words).varied, did.varied);
  god('undo');
  const mild = send(words.map((w) => ({ 10: '4', 0.3: '0.1' })[w] ?? w));
  assert.ok(mild.ok && mild.varied.fell < did.varied.fell, JSON.stringify(mild.varied));
  // somebody sits on one of them: that one stays, the others lean
  god('undo');
  assert.equal(cli(SOULS, soulHome, ['act', `sit:${benches[1]}`, '--wait']).ok, true);
  await waitFor(async () => god('describe').nodes.some((n) => n.parent === benches[1]), 60_000);
  const used = god('select', '--ids', benches.join(','), '--lean', '6');
  assert.equal(used.ok, true, used.detail); assert.equal(used.varied.not_moved['in use'], 1); assert.equal(used.varied.leaned, 3);
  assert.equal(god('select', '--ids', benches[1], '--lean', '6').code, 'edit.in-use');
  // a bench that fell over: what the world tells a Soul who wants to sit there
  const over = god('select', '--ids', benches[3], '--fall', '1');
  assert.equal(over.varied?.seats_fell, 1, over.detail);
  console.log('sit on a fallen bench:', JSON.stringify(cli(SOULS, soulHome, ['act', `sit:${benches[3]}`, '--wait'])).slice(0, 900));
  console.log('and then:', JSON.stringify(god('describe').nodes.filter((n) => n.parent === benches[3])).slice(0, 400));
  const pastel = god('select', '--kind', 'eden:lamp_post', '--colors', '#f4c2c2,#c2e0f4');
  assert.equal(pastel.ok, true, pastel.detail); assert.equal(pastel.varied.coloured, 10);
});
