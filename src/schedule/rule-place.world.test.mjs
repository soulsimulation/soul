// soulsimulation/soulsimulation#11017 on a real local world: a rule for later with a place its thing has not is refused when it
// is made, with those it has, and nothing is saved. A rule for a kind (any bench) and one for a thing that is not ready
// (a tent still folded) are kept; and a rule that was kept stays when its thing is taken away and another put there.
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

const dir = mkdtempSync(join(tmpdir(), 'souls-11017-'));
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

const KEPT = [['body-humanoid.json', 'body/humanoid.json'], ['seating-bench.json', 'seating/bench.json'], ['seating-stump.json', 'seating/stump.json'],
  ['containers-tent.json', 'containers/tent.json'], ['vehicles-rowing_boat.json', 'vehicles/rowing_boat.json'], ['vehicles-canoe.json', 'vehicles/canoe.json']];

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
const rule = (when, ...does) => cli(SOULS, a.home, ['rule', 'add', when, 'act', ...does]);
const kept = () => cli(SOULS, a.home, ['schedule']).entries;

test('#11017: a place the thing has not is refused when the rule is made; a kind, a folded tent and a thing that is swapped keep theirs', async () => {
  const boat = await placed('eden:rowing_boat', '-5,0,16', 'Grey boat');
  const bench = await placed('eden:bench', '8,0,6', 'Long bench');
  await placed('eden:stump', '6,0,6', 'Old stump');
  const tent = await placed('eden:tent', '-8,0,-3', 'Folded tent');

  for (const act of [[`board:${boat}`, 'seat=middle'], ['board:Grey boat', 'seat=middle']]) {
    const no = rule('in 10m', ...act);
    assert.deepEqual([no.ok, no.code, no.saved, no.choices], [false, 'act-slot-unknown', false, ['oars', 'bow', 'stern']], JSON.stringify(no));
    assert.equal(no.detail, '"Grey boat" has no seat "middle" for board: it has oars, bow, stern');
  }
  for (const act of [`sit:${bench}`, 'sit:Long bench']) {
    const no = rule('in 10m', act, 'seat=middle');
    assert.deepEqual([no.ok, no.code, no.choices], [false, 'act-slot-unknown', ['left', 'right']], JSON.stringify(no));
  }
  assert.deepEqual(kept(), [], 'nothing is saved');

  const byName = rule('in 14m', 'sit:Long bench');
  assert.deepEqual([byName.ok, byName.added?.acts], [true, [`sit:${bench}`]], 'a name of several words is one thing');
  assert.equal(cli(SOULS, a.home, ['rule', 'remove', byName.added.id]).ok, true);
  assert.equal(rule('in 11m', 'sit:bench', 'seat=left').ok, true, 'any bench');
  assert.equal(rule('in 12m', 'sit:stump', 'seat=left').ok, true, 'any stump: which one is chosen when it is due');
  assert.equal(rule('in 13m', `lie:${tent}`, 'place=sleep').ok, true, 'a tent that is still folded');
  assert.equal(rule('in 25s', `board:${boat}`, 'seat=bow').ok, true, 'a place it has');
  assert.deepEqual(kept().map((e) => e.status), ['waiting', 'waiting', 'waiting', 'waiting']);

  assert.equal(cli(GOD, god.home, ['remove', boat]).ok, true);
  await placed('eden:canoe', '-5,0,16', 'Grey canoe'); // its places are others: back and front
  await waitFor(() => !cli(SOULS, a.home, ['find', 'Grey boat']).found?.some((f) => f.id === boat));
  assert.equal(kept().length, 4, 'the rule stays when its boat is swapped');
  const due = await waitFor(() => { const e = kept().find((x) => JSON.stringify(x).includes(boat)); return e && e.status !== 'waiting' && e; }, 60_000);
  assert.notEqual(due.status, 'missed', 'it is still tried at its moment: what became of the boat is the world\'s to say');
});
