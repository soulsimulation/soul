// How worn and overgrown a thing looks (soulsimulation/soulsimulation#11553) on a real local world: said by a creator, read
// back, taken back by one undo, and gone along in a pack. Run as places.world.test.mjs is run (the kit's world programs, or
// WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build). Fake minds; its own folder under the OS temp dir.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-11553-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body','humanoid'],['rest','tree'],['places','house'],['street','lamp_post'],['doors','door'],['seating','bench'],['plants','hedge'],['furniture','table'],['camp','campfire'],['kitchen','cup']].map(([a, b]) => [`${a}-${b}.json`, `${a}/${b}.json`]).filter(([, f]) => existsSync(resolve(here, '../../kit/share/content/kinds', f)));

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

test('how worn a thing looks: said, read back, taken back, and gone along in a pack (soulsimulation/soulsimulation#11553)', { timeout: 240_000 }, async () => {
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id;
  const table = Object.values(god('place', 'eden:table', '--in', ground, '--at', '-12,0,-12').names)[0];
  const of = async (node) => (await request(daemons[1].socket, { op: 'fields', node })).fields[175];
  assert.deepEqual((await of(table)) ?? [], [], 'a new one is new');
  assert.equal(god('select', '--ids', table, '--worn', '60').code, 'usage', 'no page draws it yet: offered to nobody');
  const wears = () => god('batch', JSON.stringify([{ op: 'set', node: table, field: 175, value: [60, 20] }])), old = wears();
  assert.equal(old.ok, true, JSON.stringify(old));
  assert.deepEqual((await of(table)).map(Number), [60, 20]);
  assert.equal(god('undo').ok, true);
  await waitFor(async () => !(await of(table))?.length);
  assert.equal(wears().ok, true);
  const saved = god('pack', 'save', 'old-table', '--around', table, '--what', 'An old table.');
  assert.equal(saved.ok, true, saved.detail);
  const seen = god('pack', 'add', 'old-table', '--at', '-20,-20'), added = seen.mark ? god('pack', 'add', 'old-table', '--at', '-20,-20', '--yes', seen.mark) : seen;
  assert.equal(added.ok, true, added.detail);
  const wear = await Promise.all(god('describe').nodes.filter((n) => /^eden:table/.test(n.kind) && n.id !== table).map((n) => of(n.id)));
  assert.deepEqual(wear.filter((w) => w?.length).map((w) => w.map(Number)), [[60, 20]], 'the one the pack brought is as old');
});
