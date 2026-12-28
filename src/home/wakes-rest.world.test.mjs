// A home whose clients have all stopped, as a restart of the computer or of a world at home leaves it: the first command
// for one Soul wakes it and every other Soul of the home that has a rule, none that has none, none its owner quit; and an
// act whose time passed meanwhile is told as missed, not done late.
// Run with `node tools/test.mjs <this file>` (the kit's world programs). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from './home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const COUNT = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-rest-'));
const procs = [], souls = [];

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

const home = join(dir, 'home', '.souls');
const cli = (s, ...args) => {
  const r = spawnSync(process.execPath, [SOULS, ...args, '--soul', s.id], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`${s.name}$ ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
/** What runs, asked at its socket: this starts nothing, and with `peek` takes nothing told only once. */
const runs = async (s) => Boolean(await request(s.rt.socket, { op: 'status', peek: true }, 2000).catch(() => null));

before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [f, k] of [['body-humanoid.json', 'body/humanoid.json'], ['seating-stump.json', 'seating/stump.json']]) writeFileSync(join(entries, f), readFileSync(join(KINDS, k)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', String(COUNT), '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  mkdirSync(join(home, 'kinds'), { recursive: true });
  const config = { worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: {} }, kept = { souls: {} };
  for (const [k, token] of tokens.slice(0, COUNT).entries()) {
    const id = `s_${token.split('.')[0].slice('soul-'.length)}`, name = `Wren ${String.fromCharCode(65 + k)}`;
    config.souls[id] = { name, world: 'local' };
    kept.souls[id] = { local: { token } };
    souls.push({ id, name, rt: runtimeOf(home, id) });
  }
  writeFileSync(join(home, 'config.json'), JSON.stringify(config));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify(kept), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const s of souls) {
    cli(s, 'status');
    await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status', peek: true }).catch(() => null); return r?.connected && !r.syncing; });
    assert.equal(cli(s, 'act', 'life:join').ok, true);
    await waitFor(() => cli(s, 'status').body, 20_000);
  }
});

after(async () => {
  for (const s of souls) await request(s.rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('the first command after all have stopped wakes each Soul with a rule; what passed meanwhile is missed, not done late', async () => {
  const [none, habit, timed, quit] = souls;
  for (const s of [habit, quit]) assert.equal(cli(s, 'rule', 'add', 'soul-arrives', 'act', 'wave:them', '--yes').added, 'h1');
  const once = cli(timed, 'rule', 'add', 'in 20s', 'act', 'wave');
  assert.equal(once.ok, true, JSON.stringify(once));
  assert.equal(cli(timed, 'rule', 'add', 'every 1h', 'act', 'wave').ok, true);
  for (const s of souls) assert.equal((await request(s.rt.socket, { op: 'stop', ...(s === quit ? { quit: true } : {}) })).ok, true);
  await waitFor(async () => !(await Promise.all(souls.map(runs))).some(Boolean));
  const sent = JSON.parse(readFileSync(timed.rt.state, 'utf8')).sequence;
  await sleep(30_000);
  assert.deepEqual(await Promise.all(souls.map(runs)), [false, false, false, false], 'nothing starts by itself');
  const t0 = Date.now();
  assert.equal(cli(none, 'status').ok, true);
  console.log(`the first command answered after ${Date.now() - t0} ms`);
  await waitFor(async () => (await runs(habit)) && (await runs(timed)), 60_000);
  assert.equal(await runs(quit), false, 'one its owner quit stays quit');
  await waitFor(async () => { const r = await request(timed.rt.socket, { op: 'status', peek: true }).catch(() => null); return r?.connected && !r.syncing; });
  await sleep(10_000);
  const told = cli(timed, 'look');
  assert.equal(told.missed?.entries?.length, 1, JSON.stringify(told.missed));
  assert.equal(JSON.parse(readFileSync(timed.rt.state, 'utf8')).sequence, sent, 'nothing was sent late');
  // and the habit goes on
  assert.equal(cli(none, 'act', 'walk:7,7', '--wait').ok, true);
  await waitFor(() => cli(habit, 'rule').rules.find((r) => r.do === 'habit').done >= 1, 40_000);
  // `start`, what a world at home calls, does the same
  assert.equal(cli(timed, 'rule', 'add', 'in 15s', 'act', 'wave').ok, true);
  for (const s of [none, habit, timed]) assert.equal((await request(s.rt.socket, { op: 'stop' })).ok, true);
  await waitFor(async () => !(await Promise.all(souls.map(runs))).some(Boolean));
  await sleep(25_000);
  assert.equal(cli(timed, 'start').ok, true);
  await waitFor(async () => (await runs(habit)) && (await runs(timed)), 60_000);
  assert.equal(await runs(quit), false);
  await sleep(5000);
  assert.equal(cli(timed, 'look').missed?.entries?.length, 1, '`start` itself does not swallow what was missed');
});
