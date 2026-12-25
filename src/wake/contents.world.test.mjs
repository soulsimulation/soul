// souls#7157, on a real local world with no mind: a wake rule on what a thing holds wakes the Soul when the world's
// creator empties a crate of its apples, puts some back, and fills it to its most (eden:crate's stock count, six). N2's
// test world seeded with one Soul, a creator and the crate's kind (`worldd seed --creator --entries`), served by `worldd
// serve` behind the real gateway, as adopt.world.test.mjs has it. WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG
// name a build (or the kit's).

import { beenHere } from '../../test/been-here.mjs';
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
const root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-7157-'));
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
async function waitFor(f, ms = 30_000, what = 'a condition') {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(100);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}
/** What the Soul's reader is handed within `ms`, every delivery. */
async function handed(ms) {
  const out = [], until = Date.now() + ms;
  while (Date.now() < until) out.push(...((await request(daemons[0].socket, { op: 'wait', seconds: 1 }, 10_000)).wakes ?? []));
  return out;
}

let soulHome, godHome;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  writeFileSync(join(entries, 'body-humanoid.json'), readFileSync(join(KINDS, 'body/humanoid.json')));
  writeFileSync(join(entries, 'storage-crate.json'), readFileSync(join(KINDS, 'storage/crate.json')));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`,
    '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, gatewayUrl);
  beenHere(soulHome, soulId); // it stands in the world from the start: nobody asks it for a name
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  // The Soul's own copy of the crate's entry, as a home holds the kinds it reads
  writeFileSync(join(soulHome, 'kinds', 'crate.json'), readFileSync(join(KINDS, 'storage/crate.json')));
  daemons.push(runtimeOf(soulHome, soulId), runtimeOf(godHome, `c_${creator}`));
  cli(SOULS, soulHome, ['status']);
  cli(GOD, godHome, ['status']);
  await waitFor(async () => { const s = await request(daemons[0].socket, { op: 'status' }); return s.connected && !s.syncing; }, 30_000, 'the Soul');
  await waitFor(async () => (await request(daemons[1].socket, { op: 'status' })).connected, 30_000, 'the creator');
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#7157: a rule on what a crate holds wakes the Soul when it is emptied, refilled in part, and filled', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind)).id;
  const placed = cli(GOD, godHome, ['place', 'eden:crate', '--in', ground, '--at', '6,0,6', '--title', 'apple crate']);
  assert.equal(placed.ok, true, JSON.stringify(placed));
  const crate = Object.values(placed.names)[0];
  await waitFor(() => cli(SOULS, soulHome, ['find', 'apple crate']).found?.some((f) => f.id === crate), 30_000, 'the crate in the copy');
  // what a crate holds is told to whoever opened it
  const opened = cli(SOULS, soulHome, ['act', `open:${crate}`, '--wait']);
  assert.equal(opened.ok, true, JSON.stringify(opened));
  const openedAt = Date.now();
  const rule = (contents) => cli(SOULS, soulHome, ['wake', 'add', JSON.stringify({ when: { thing: { find: 'apple crate' }, contents }, why: `the crate: ${contents}`, every: '0s' })]);
  const added = ['empty', 'full', 'changed'].map(rule);
  assert.ok(added.every((a) => a.ok), JSON.stringify(added));
  assert.deepEqual(added[0].rules[0].when.thing, [crate]);
  const [empty, full, changed] = added.map((a) => a.added);
  cli(SOULS, soulHome, ['wake', 'budget', 'lively']);
  // A change to a thing within 5 s of the Soul's own act on it counts as its own and wakes nobody (daemon.mjs, OWN_MS).
  await sleep(Math.max(1500, openedAt + 6500 - Date.now()));
  assert.deepEqual(await handed(1000), [], 'nothing yet: it starts full, its entry\'s default');
  // The creator sets its count of apples: none, three, then six of six.
  const step = async (n, want) => {
    const set = cli(GOD, godHome, ['set', crate, 'apples', String(n)]);
    assert.equal(set.ok, true, JSON.stringify(set));
    const w = await waitFor(async () => { const got = await handed(2000); return got.length && got; }, 30_000, `the wake at ${n}`);
    assert.deepEqual(w.map((x) => x.rule).sort(), want.sort(), `${n}: ${JSON.stringify(w)}`);
    return w;
  };
  await step(0, [empty, changed]);
  await step(3, [changed]);
  const filled = await step(6, [full, changed]);
  assert.equal(filled.find((x) => x.rule === full).why, 'the crate: full');
  const listed = cli(SOULS, soulHome, ['wake']);
  assert.deepEqual(listed.rules.map((r) => r.today.fired), [1, 1, 3], JSON.stringify(listed.rules));
  assert.equal(cli(SOULS, soulHome, ['wake', 'try', JSON.stringify({ when: { thing: crate, contents: 'empty' } })]).tried.fired, 1);
  console.log(JSON.stringify({ k7157crate: { crate, wakes: filled, rules: listed.rules.map((r) => ({ when: r.when, today: r.today })) } }));
});
