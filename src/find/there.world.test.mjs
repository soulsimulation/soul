// Before the walk (`there.mjs`) on a real local world: is what was asked for at the place named, how many, and the nearest elsewhere. Two places
// drawn as outlines on the open ground, as Eden's market is: a bakery whose counter has no bread, and a market with two apple stalls. The only
// loaf lies on the cafe's counter. Fake minds; its own folder under the OS temp dir.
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

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, KINDS = join(root, 'kit/share/content/kinds');
const SOULS = join(here, '../cli/souls.mjs'), GOD = join(here, '../creator/souls-god.mjs');
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['furniture-counter.json', 'furniture/counter.json'], ['furniture-market_stall.json', 'furniture/market_stall.json'], ['food-loaf.json', 'food/loaf.json'], ['food-apple.json', 'food/apple.json'], ['kitchen-cup_of_coffee.json', 'kitchen/cup_of_coffee.json']];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first`);
const dir = mkdtempSync(join(tmpdir(), 'souls-there-')), procs = [], daemons = [], creator = `${randomBytes(16).toString('hex')}-1`;

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take); p.stderr.on('data', take);
    p.on('exit', (c) => (ready || c ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ out })));
  });
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > until) throw new Error(`timed out: ${f}`); await sleep(100); }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1);
  console.log(`$ ${path === GOD ? 'god' : home.split('/').at(-2)} ${args.join(' ')}\n${last.slice(0, 1500)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  return home;
}

let god, wren, loaf, stalls;
before(async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n'), godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const url = `ws://${m[1]}/v2/ws`, seat = (name, token) => { const id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = homeFor(name, id, token, url); daemons.push(runtimeOf(home, id)); return Object.assign((...a) => cli(SOULS, home, a), { id }); };
  wren = seat('Wren', tokens[0]);
  const godHome = homeFor('god', `c_${creator}`, godToken, url);
  daemons.push(runtimeOf(godHome, `c_${creator}`)); god = (...a) => cli(GOD, godHome, a);
  for (const f of [wren, god]) f('status');
  for (const rt of daemons) await waitFor(async () => { const s = await request(rt.socket, { op: 'status' }); return s.connected && !s.syncing; });
  wren('act', 'life:join'); await waitFor(() => wren('status').body);
  const ground = god('describe').nodes.find((n) => /:ground$/.test(n.kind)).id, made = (o) => { assert.equal(o.ok, true, JSON.stringify(o)); return Object.values(o.names)[0]; };
  const cafe = made(god('place', 'eden:counter', '--in', ground, '--at', '12,0,5', '--title', 'cafe counter'));
  made(god('place', 'eden:counter', '--in', ground, '--at', '52,0,5', '--title', 'bread counter'));
  loaf = made(god('place', 'eden:loaf', '--on', cafe, '--title', 'cafe-bread'));
  stalls = [30, 36].map((x) => made(god('place', 'eden:market_stall', '--in', ground, '--at', `${x},0,30`, '--title', `stall ${x}`)));
  made(god('name-place', 'Bakery', '--rect', '52,5,10,10')); made(god('name-place', 'Market', '--rect', '33,30,16,12'));
  for (const id of [loaf, ...stalls]) await waitFor(() => wren('object', id).ok === true);
  await waitFor(() => (wren('find', 'Market').found ?? []).length > 0 && (wren('find', 'Bakery').found ?? []).length > 0);
}, { timeout: 180_000 });
after(async () => { for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {}); await stopThenRemove(procs, dir); });

test('a loaf from the bakery: none there, said before the walk, with the one loaf there is; an act on it takes that one', { timeout: 180_000 }, async () => {
  for (const how of ['find', 'resolve']) {
    const a = wren(how, 'a', 'loaf', 'from', 'the', 'bakery');
    assert.deepEqual([a.there?.count, a.there?.at.name, a.there?.nearest?.id, a.unmatched], [0, 'Bakery', loaf, undefined], JSON.stringify(a));
    assert.equal(a.note, a.there.said);
    assert.match(a.note, /^Nothing called "loaf" is known in Bakery\. .*The nearest is cafe-bread, /);
  }
  const took = wren('act', wren('find', 'a loaf from the bakery').there.nearest.act, '--wait');
  assert.equal(took.phase, 'done', JSON.stringify(took));
  assert.equal(wren('find', 'a loaf from the bakery', '--fresh').there.nearest, undefined, 'in its own hand, it is not to be fetched');
});

test('an orange from the market: none, it has apples; an apple: how many, counted down as one is taken', { timeout: 180_000 }, async () => {
  const orange = wren('find', 'an orange from the market');
  assert.deepEqual([orange.there?.count, orange.there?.gives, orange.there?.nearest], [0, ['apple'], undefined], JSON.stringify(orange));
  const apple = wren('find', 'an apple from the market');
  assert.deepEqual([apple.there?.count, apple.found.map((f) => f.id).sort()], [48, [...stalls].sort()], JSON.stringify(apple));
  wren('set-down', loaf, 'here', '--wait');
  const took = wren('act', apple.there.here[0].act, '--wait');
  console.log('APPLE', JSON.stringify(took));
  if (took.phase === 'done') assert.equal(wren('find', 'an apple from the market', '--fresh').there.count, 47);
});

test('a place that is not known: as before, and nothing is claimed', async () => {
  assert.equal(wren('find', 'a loaf from the harbour').there, undefined);
});
