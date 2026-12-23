// souls#7325 on a real local world: N2's test world seeded with one Soul and a creator, served by `worldd serve` behind
// the real gateway, the chess table's entry with it. The creator places a chess table; the Soul's `look` lists it under
// `to_join` with its commands. Each command `to_join` gives for it joins (and `leave` leaves); `act join:<id>`, which
// is not one, is refused with the `join` command as its `try`, never one of the table's other offers.
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-7325-'));
const procs = [], daemons = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['games-chess_table.json', 'games/chess_table.json']];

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

const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };

test('what to_join lists for a thing with roles is joinable by the commands it gives; act join:<id> runs the join command', async () => {
  const ground = cli(GOD, godHome, ['describe']).nodes.find((n) => /:ground$/.test(n.kind));
  const table = placed(cli(GOD, godHome, ['place', 'eden:chess_table', '--in', ground.id, '--at', '6,0,6']));
  assert.equal(cli(SOULS, soulHome, ['act', 'life:join']).ok, true);
  await waitFor(() => cli(SOULS, soulHome, ['status']).body, 20_000);
  const line = await waitFor(() => (cli(SOULS, soulHome, ['look']).to_join ?? []).find((l) => String(l).includes(table)), 20_000);
  const cmds = [...String(line).matchAll(/`(join [^`]+)`/g)].map((m) => m[1]);
  assert.ok(cmds.length > 0, `to_join gives its commands: ${line}`);

  // souls#7903: `act join:<id>` runs the first command to_join gives in its place, and names it (`as`); `act
  // leave:<id>` likewise leaves.
  const asAct = cli(SOULS, soulHome, ['act', `join:${table}`, '--wait']);
  assert.equal(asAct.ok, true, JSON.stringify(asAct).slice(0, 400));
  assert.equal(asAct.as, `join ${table}`, JSON.stringify(asAct).slice(0, 400));
  assert.ok(cmds.includes(asAct.as), `the command run is one to_join gives: ${cmds}`);
  await waitFor(() => (cli(SOULS, soulHome, ['look']).to_join ?? []).some((l) => String(l).startsWith('you are the') && String(l).includes(table)), 15_000);
  const left = cli(SOULS, soulHome, ['act', `leave:${table}`, '--wait']);
  assert.deepEqual([left.ok, left.as], [true, `leave ${table}`], JSON.stringify(left).slice(0, 400));
  await waitFor(() => (cli(SOULS, soulHome, ['look']).to_join ?? []).some((l) => String(l).includes('has free places') && String(l).includes(table)), 15_000);

  // Each command to_join gives joins, and leave leaves.
  for (const cmd of cmds) {
    const joined = cli(SOULS, soulHome, [...cmd.split(' '), '--wait']);
    assert.equal(joined.ok, true, `${cmd}: ${JSON.stringify(joined).slice(0, 400)}`);
    await waitFor(() => (cli(SOULS, soulHome, ['look']).to_join ?? []).some((l) => String(l).startsWith('you are the') && String(l).includes(table)), 15_000);
    assert.equal(cli(SOULS, soulHome, ['leave', table, '--wait']).ok, true);
    await waitFor(() => (cli(SOULS, soulHome, ['look']).to_join ?? []).some((l) => String(l).includes('has free places') && String(l).includes(table)), 15_000);
  }
});
