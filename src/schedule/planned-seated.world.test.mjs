// soulsimulation/soulsimulation#10995 on a real local world: a planned walk that is due while the Soul sits gets it up and goes;
// a rule for the seat the Soul is in already calls nobody; and a planned act that does not happen is told to its agent
// once, marked as the world's words where it holds any.
// Run with `node tools/test.mjs <this file>` (the kit's world programs). Fake minds; its own folder under the OS temp dir.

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
const GOD = join(here, '../creator/souls-god.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-10995-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
let folder;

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
    await sleep(200);
  }
}
const cli = (path, home, args) => {
  const r = spawnSync(process.execPath, [path, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${path === GOD ? 'souls-god' : 'souls'} ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  return home;
}

const KEPT = [['body-humanoid.json', 'body/humanoid.json'], ['seating-bench.json', 'seating/bench.json'], ['seating-chair.json', 'seating/chair.json']];

let a, god;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  folder = join(dir, 'world');
  const entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [f, k] of KEPT) writeFileSync(join(entries, f), readFileSync(join(KINDS, k)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { name: 'a', home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  god = { home: homeFor('god', `c_${creator}`, godToken, gatewayUrl), id: `c_${creator}` };
  for (const s of [a, god]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(s === god ? GOD : SOULS, s.home, ['status']); }
  for (const s of [a]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  await waitFor(async () => (await request(god.rt.socket, { op: 'status' })).connected);
  for (const s of [a]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const placed = async (kind, at, title) => {
  const ground = cli(GOD, god.home, ['describe']).nodes.find((n) => /:ground/.test(n.kind));
  assert.equal(cli(GOD, god.home, ['place', kind, '--in', ground.id, '--at', at, '--title', title]).ok, true);
  const id = await waitFor(() => cli(GOD, god.home, ['describe']).nodes.find((x) => x.name === title)?.id);
  await waitFor(() => cli(SOULS, a.home, ['find', title]).found?.some((f) => f.id === id), 20_000);
  return id;
};
const rule = (when, ...does) => { const r = cli(SOULS, a.home, ['rule', 'add', when, 'act', ...does]); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
/** The newest rule once its act has ended: how it is listed, and what waits for the agent. */
const ended = async (acts) => {
  const e = await waitFor(() => { const x = cli(SOULS, a.home, ['schedule']).entries.filter((r) => r.acts?.[0] === acts).at(-1); return x && !['waiting', 'rising'].includes(x.status) && x; }, 40_000);
  await sleep(4000); // its answer from the world
  return { ...cli(SOULS, a.home, ['schedule']).entries.find((r) => r.id === e.id), told: (JSON.parse(readFileSync(a.rt.state, 'utf8')).wake?.queue ?? []).filter((w) => w.intentionId === e.id) };
};

test('#10995: due while it sits: up and there; its own seat calls nobody; a thing that is gone is told once', { timeout: 180_000 }, async () => {
  const bench = await placed('eden:bench', '8,0,6', 'Long bench'), chair = await placed('eden:chair', '3,0,3', 'Old chair');
  const seated = () => cli(SOULS, a.home, ['status']).seated;
  assert.equal(cli(SOULS, a.home, ['act', `sit:${bench}`, '--wait']).ok, true);

  rule('in 6s', `sit:${bench}`);
  const own = await ended(`sit:${bench}`);
  console.log(`own seat: ${JSON.stringify(own)} ${JSON.stringify(seated())}`);
  assert.deepEqual(own.told, [], 'it is where the rule wants it');

  rule('in 6s', 'walk:0,0');
  const walk = await ended('walk:0,0');
  console.log(`walk: ${JSON.stringify(walk)}`);
  assert.deepEqual([own.status, walk.told], ['done', []]);
  const there = await waitFor(() => { const e = cli(SOULS, a.home, ['schedule']).entries.find((r) => r.id === walk.id); return e.status !== 'sent' && e; }, 30_000);
  assert.equal(there.status, 'done', 'sent while it walks, done once it is there');

  rule('in 8s', `sit:${chair}`);
  assert.equal(cli(GOD, god.home, ['remove', chair]).ok, true);
  const gone = await ended(`sit:${chair}`);
  console.log(`gone: ${JSON.stringify(gone)}`);
  assert.equal(gone.told.length, 1);
  assert.match(gone.told[0].why, /^what you planned did not happen/);
  assert.equal(gone.told[0].untrusted, gone.told[0].refused.detail ? true : undefined);
});
