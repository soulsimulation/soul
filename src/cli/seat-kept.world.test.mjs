// A Soul that asks for one named place on another bench while somebody sits in it keeps its own seat; the free place beside
// it takes one command.
//   SOULS_REPLICA_PKG=<world_replica package> WORLDD=... GATEWAYD=... TESTWORLD=... node --test src/cli/seat-kept.world.test.mjs
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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

const dir = mkdtempSync(join(tmpdir(), 'souls-seat-'));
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
  const last = r.stdout.trim().split('\n').at(-1), said = JSON.parse(last);
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${(said.build ? JSON.stringify(said.build) : last).slice(0, 600)}`);
  return said;
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, souls: { [id]: { name, world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

let homes, godHome, gatewayUrl;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  cpSync(resolve(v2, 'kit/share/content/kinds'), entries, { recursive: true }); // the whole library, as a new world is given it
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulTokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  gatewayUrl = `ws://${m[1]}/v2/ws`;
  const ids = soulTokens.map((t) => `s_${t.split('.')[0].slice('soul-'.length)}`);
  homes = soulTokens.map((t, k) => homeFor(['Ada', 'Bo'][k], ids[k], t, gatewayUrl));
  godHome = homeFor('god', `c_${creator}`, godToken, gatewayUrl);
  daemons.push(...homes.map((h, k) => runtimeOf(h, ids[k])), runtimeOf(godHome, `c_${creator}`));
  for (const h of homes) cli(SOULS, h, ['status']);
  cli(GOD, godHome, ['status']);
  for (const d of daemons.slice(0, -1)) await waitFor(async () => { const s = await request(d.socket, { op: 'status' }); return s.connected && !s.syncing; });
  await waitFor(async () => (await request(daemons.at(-1).socket, { op: 'status' })).connected);
  // No kind is laid in a home: each gets them from its world at its sign-in, as a real Soul's does; the mark comes last.
  for (const h of [...homes, godHome]) await waitFor(() => existsSync(join(h, 'kinds', 'local', '.entries.json')));
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('a refused change of seat leaves both where they sit, and the free place beside is reached in one command', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const [own, other] = ['9,0,9', '9,0,12'].map((at) => { const made = cli(GOD, godHome, ['place', 'eden:bench', '--in', ground.id, '--at', at]); assert.equal(made.ok, true, JSON.stringify(made)); return Object.values(made.names)[0]; });
  for (const h of homes) cli(SOULS, h, ['act', 'life:join']);
  for (const h of homes) await waitFor(() => cli(SOULS, h, ['status']).body, 20_000);
  for (const h of homes) await waitFor(() => cli(SOULS, h, ['inspect', other]).ok, 20_000);
  const sit = (h, bench, seat) => cli(SOULS, h, ['act', `sit:${bench}`, `seat=${seat}`, '--wait']);
  // who sits where, as the other Soul's copy shows it
  const on = (h, bench) => cli(SOULS, h, ['inspect', bench]);
  assert.equal(sit(homes[0], own, 'left').phase, 'done');
  assert.equal(sit(homes[1], other, 'left').phase, 'done');
  await waitFor(() => /Bo/.test(JSON.stringify(on(homes[0], other))), 20_000);

  const no = sit(homes[0], other, 'left');
  assert.deepEqual([no.phase, no.reason, no.rose], ['refused', 'place-taken', undefined], JSON.stringify(no).slice(0, 600));
  assert.match(JSON.stringify(on(homes[1], own)), /Ada/, 'Ada still sits on her own bench');
  assert.match(JSON.stringify(on(homes[0], other)), /Bo/, 'and Bo on his');

  // the step offered is the free place by its name: sent as it is, it needs no second look
  assert.equal(no.try?.act, `sit:${other} seat=right`, JSON.stringify(no.try));
  const yes = cli(SOULS, homes[0], ['act', ...no.try.act.split(' '), '--wait']);
  assert.equal(yes.phase, 'done', JSON.stringify(yes).slice(0, 600));
  await waitFor(() => /Ada/.test(JSON.stringify(on(homes[1], other))), 20_000);
});
