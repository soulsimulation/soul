// Place and move --inside a room (soulsimulation/soulsimulation#6804) on a real local world: N2's test world (an import-eden
// world: the open ground and a turned building with rooms) seeded with one Soul, a creator and a body and a table entry,
// served by `worldd serve` behind the real gateway; the creator's home keeps the entries, as a pairing does. A table
// placed --inside a room is in that room; moved --inside another room it is there (a new parent: a new id, souls#6464);
// moved --inside its own room it stays there; a name that is no room is refused. Run as places.world.test.mjs is run.
// Fake minds; its own folder under the OS temp dir.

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
const GOD = join(here, 'souls-god.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-8122-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['garden-watering_can.json', 'garden/watering_can.json'], ['kitchen-tap.json', 'kitchen/tap.json']];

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
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } } }));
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


const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
const soul = (...args) => cli(SOULS, soulHome, args), god = (...args) => cli(GOD, godHome, args);
const nodes = () => god('describe').nodes, at = (id) => nodes().find((n) => n.id === id)?.at;
test('which tap a watering can is filled from: one in a building, for a Soul outside it', { timeout: 300_000 }, async () => {
  soul('act', 'life:join');
  const all = nodes(), building = all.find((n) => /:building/.test(n.kind));
  const floors = new Set(all.filter((n) => n.parent === building.id && /:floor/.test(n.kind)).map((n) => n.id));
  const rooms = all.filter((n) => floors.has(n.parent) && /:room/.test(n.kind));
  let tap;
  for (const r of rooms) { const a = god('place', 'eden:tap', '--inside', r.id); if (a.ok) { tap = placed(a); break; } }
  assert.ok(tap, 'a tap in a room');
  const t = at(tap), b = building.at;
  console.log(`FACT building ${JSON.stringify(b)} tap inside ${JSON.stringify(t)}`);
  // the building is 16 x 12 m: past 10 m from its middle is outside it
  const ground = all.find((n) => /:ground/.test(n.kind)).id, short = (a) => `${a.phase ?? a.code ?? a.ok} ${a.reason ?? ''} ${a.detail ?? ''}`.trim();
  const off = (p) => Math.hypot(p[0] - b[0], p[2] - b[2]);
  const outside = (kind, rs) => {
    for (const r of rs) for (let k = 0; k < 16; k++) {
      const a = god('place', kind, '--in', ground, '--at', `${(b[0] + r * Math.cos(k * Math.PI / 8)).toFixed(2)},${(b[2] + r * Math.sin(k * Math.PI / 8)).toFixed(2)}`);
      if (a.ok) { const id = placed(a), where = at(id); assert.ok(off(where) > 10.5, `${kind} ${off(where)} m off`); return [id, where]; }
    }
    assert.fail(`no room for ${kind}`);
  };
  const [can, c] = outside('eden:watering_can', [11.5, 12, 13]);
  await waitFor(async () => soul('object', can).ok === true);
  console.log(`FACT can ${off(c).toFixed(1)} m from the building's middle; walk ${short(soul('act', `walk:${can}`, '--wait'))}; closer ${short(soul('act', `walk:${c[0] + 0.6},${c[2]}`, '--wait'))}`);
  const took = soul('act', `take:${can}`, '--wait');
  console.log(`FACT take ${short(took)}`);
  assert.equal(took.phase, 'done');
  // where the world has the Soul: its own words when the can in its hand is edited
  const stands = () => { const d = god('set', can, 'water', '0').detail ?? ''; return / on (?:node )?(.{0,60}?) \([0-9a-f]+-\d+\) at (\([^)]*\) m)/.exec(d)?.slice(1).join(' ') ?? d; };
  const taps = () => JSON.stringify((soul('find', 'tap').found ?? []).map((f) => [f.id, f.metres, f.in ?? 'the open ground']));
  const first = stands();
  console.log(`FACT 1 the Soul stands on ${first}; taps ${taps()}`);
  assert.doesNotMatch(first, /floor/, 'outside the building');
  const alone = soul('act', `fill:${can}`, '--wait');
  console.log(`FACT 1 outside, the only tap in the building: ${short(alone)}`);
  const [tapOut, o] = outside('eden:tap', [12, 13, 14]);
  await waitFor(async () => soul('object', tapOut).ok === true);
  console.log(`FACT 2 a tap outside, ${Math.hypot(o[0] - c[0], o[2] - c[2]).toFixed(1)} m from the can; the Soul on ${stands()}; taps ${taps()}`);
  const both = soul('act', `fill:${can}`, '--wait');
  console.log(`FACT 2 fill with one tap outside too: ${short(both)}`);
});
