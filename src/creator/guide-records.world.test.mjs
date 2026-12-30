// The records of the creator's guide, `help gates`, `shuts`, `by-itself` and `chance` (soulsimulation/soulsimulation#11831), on a real
// local world, each defined and placed as the page says: a locked gate in a walled yard stops a Soul that is not its owner
// and lets its owner through; a portcullis shuts and opens at its winch; a lamp lights when somebody comes and goes out
// after; a wishing well answers now one way, now another. Run as places.world.test.mjs is run (the kit's world programs, or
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
import { creatorPageText } from './souls-god.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { current, ready, someAtOnce, whole } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-11831-'));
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
const cli = (path, home, args) => current(args, () => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 600)}`);
  return JSON.parse(last);
});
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
  writeFileSync(join(entries, 'loaf.json'), readFileSync(resolve(v2, 'kit/share/content/kinds/food/loaf.json'))); // what the stall hands out
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soul = soulId;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await ready(daemons[0]);
  await ready(daemons[1]);
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

let ground, body, soul;
const god = (...args) => { const a = cli(GOD, godHome, args); assert.equal(a.ok, true, `${args.join(' ')}: ${JSON.stringify(a)}`); return a; };
/** The record `kind` of a page, defined, and a thing of it at `at`: its id. */
function put(page, kind, at, ...more) {
  const record = [...creatorPageText(page).matchAll(/```json\n([\s\S]*?)```/g)].map((m) => m[1]).find((t) => JSON.parse(t).kind === kind), file = join(dir, `${kind.slice(5)}.json`);
  writeFileSync(file, record);
  god('define', file);
  return god('place', kind, '--in', ground, '--at', at, ...more).names['1'];
}
/** A yard of 6 by 6 m about `x`, `z`, open to the south over `gap` metres. */
function yard(x, z, gap, name) {
  const wall = (n, w, d, at) => {
    const file = join(dir, `${name}-${n}.json`);
    writeFileSync(file, JSON.stringify({ name: `${name}_${n}`, shapes: [{ kind: 'box', at: [0, 1.5, 0], size: [w, 3, d] }] }));
    god('define-kit', file, '--ns', 'mine');
    god('place', `mine:${name}_${n}`, '--in', ground, '--at', at);
  };
  const side = (6.3 - gap) / 2;
  wall('back', 6.3, 0.3, `${x},0,${z - 3}`);
  wall('left', 0.3, 5.7, `${x - 3},0,${z}`);
  wall('right', 0.3, 5.7, `${x + 3},0,${z}`);
  wall('west', side, 0.3, `${x - gap / 2 - side / 2},0,${z + 3}`);
  wall('east', side, 0.3, `${x + gap / 2 + side / 2},0,${z + 3}`);
}
/** What a thing's state says, by the names its record gives. */
const state = (id) => cli(GOD, godHome, ['describe', id]).fields;
const where = () => cli(GOD, godHome, ['describe', body]).at;
/** Sends the Soul to `x`, `z`: what it was told, and where it came to rest. */
async function goes(x, z) {
  const sent = cli(SOULS, soulHome, ['act', `walk:${x},${z}`]), way = [where()];
  for (const until = Date.now() + 60_000; Date.now() < until; await sleep(150)) {
    way.push(where());
    const p = way.at(-1), still = way.slice(-10);
    if (still.length === 10 && still.every((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.01)) break;
  }
  return { sent, at: way.at(-1), said: cli(SOULS, soulHome, ['status']) };
}
const near = (p, x, z) => Math.hypot(p[0] - x, p[2] - z) < 0.6;
/** One act of the Soul, done. */
async function does(act) { const a = cli(SOULS, soulHome, ['act', act, '--wait']); return a; }
/** The same of an act whose own answer says what it left the thing in. */
const all = [], leaves = (act) => { const a = whole(() => cli(SOULS, soulHome, ['act', act, '--wait']), (x) => x.receipt?.state, (n) => cli(SOULS, soulHome, ['receipt', String(n)])); all.push(a); return a; };

test('a locked gate stops who is not its owner, says why, and lets its owner through', { timeout: 400_000 }, async () => {
  ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  const b = await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  body = typeof b === 'string' ? b : b.id;
  yard(20, 14, 2, 'yard');
  const gate = put('gates', 'mine:gate', '20,0,17');
  assert.ok(near((await goes(20, 20)).at, 20, 20), 'before the gate');
  assert.ok((await goes(20, 14)).at[2] > 17, 'kept out');
  const why = await does('walk:20,14');
  console.log('KEPT OUT', JSON.stringify(why));
  assert.match(JSON.stringify(why), /only its owner has the key/, 'and told why, in the words of the gate');
  god('own', gate, soul);
  assert.ok(near((await goes(20, 14)).at, 20, 14), 'its owner walks in');
  assert.ok(near((await goes(20, 20)).at, 20, 20), 'and out');
  god('own', gate, 'none');
  assert.ok((await goes(20, 14)).at[2] > 17, 'nobody\'s: shut to it again');
  god('set', gate, 'locked', 'false');
  assert.ok(near((await goes(20, 14)).at, 20, 14), 'unlocked: everybody');
  god('set', gate, 'locked', 'true');
  assert.ok(near((await goes(20, 20)).at, 20, 20), 'a lock holds nobody in');
});

test('a portcullis shuts and opens, by god and at its winch', { timeout: 400_000 }, async () => {
  yard(34, 14, 4, 'keep');
  const gate = put('shuts', 'mine:portcullis', '34,0,17', '--state', 'shut=true');
  assert.ok(near((await goes(34, 20)).at, 34, 20));
  assert.ok((await goes(34, 14)).at[2] > 17, 'shut');
  god('set', gate, 'shut', 'false');
  assert.ok(near((await goes(34, 14)).at, 34, 14), 'raised');
  console.log('LOWER', JSON.stringify(await does(`lower:${gate}`)));
  await waitFor(() => state(gate).shut === true, 30_000);
  assert.ok((await goes(34, 20)).at[2] < 17, 'shut in, of its own doing');
  await does(`raise:${gate}`);
  await waitFor(() => !state(gate).shut, 30_000);
  assert.ok(near((await goes(34, 20)).at, 34, 20), 'and out again');
});

test('a lamp lights when somebody comes, and goes out after', { timeout: 200_000 }, async () => {
  const lamp = put('by-itself', 'mine:lamp', '8,0,20'), lit = () => state(lamp).lit === true;
  assert.equal(lit(), false);
  await goes(8, 21.5);
  await waitFor(lit, 5000);
  await goes(20, 21);
  await waitFor(() => !lit(), 20_000);
});

test('a wishing well answers now one way, now another', { timeout: 400_000 }, async () => {
  const well = put('chance', 'mine:well', '14,0,24'), seen = [];
  for (let i = 1; i <= 12; i++) {
    const a = leaves(`wish:${well}`), { state: left } = a.receipt ?? {};
    assert.notEqual(a.ok, false, JSON.stringify(a));
    // the answer itself says what came of it: no look after it
    assert.deepEqual([left?.wishes, typeof left?.answer], [i, 'string'], JSON.stringify(a));
    if (!a.late) assert.deepEqual(a.state, left, 'on the waited row too');
    seen.push(left.answer);
    await waitFor(() => state(well).answer === 'still', 20_000);
  }
  someAtOnce(all);
  console.log('ANSWERS', seen.join(' '));
  assert.ok(seen.includes('still') && seen.some((a) => a !== 'still'), seen.join(' '));
});

test('a stall puts a loaf in the hand, says how many are left with its ok, refuses with its own words when empty, and fills up', { timeout: 300_000 }, async () => {
  const stall = put('hand-out', 'mine:bread_stall', '-12,0,24'), held = () => cli(GOD, godHome, ['describe', body]).holds ?? [];
  const take = async () => leaves(`take_loaf:${stall}`), drop = async () => { for (const h of held()) { const a = cli(SOULS, soulHome, ['set-down', h.id, 'here', '--wait']); assert.equal(a.ok, true, JSON.stringify(a)); } await waitFor(() => held().length === 0, 10_000); };
  for (const left of [3, 2, 1, 0]) {
    const a = await take();
    assert.deepEqual([a.ok, a.receipt?.state?.loaves], [true, left], JSON.stringify(a));
    await waitFor(() => held().some((h) => /:loaf/.test(h.kind))); // the creator's copy hears of it after the Soul's
    if (left === 2) assert.match(JSON.stringify(await take()), /Your hands are full/, 'one in each');
    if (left % 2 === 0) await drop();
  }
  assert.match(JSON.stringify(await take()), /No loaf left/);
  await waitFor(() => state(stall).loaves >= 2, 60_000);
});
