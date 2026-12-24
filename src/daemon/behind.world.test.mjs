// soulsimulation/soulsimulation#8796 on a real local world: `look` says its copy is `behind` only for a change the copy was
// told of and lacks. Two Souls stand near each other: b nods again and again, which changes no record, and a's looks, plain
// and `--fresh`, never say behind. b walks, which changes its record with every entry: most of a's looks have them all,
// and none says behind once b is still. (The change that is lacking: `sync/keep.test.mjs`.)
// Run with the kit's programs (`node tools/test.mjs`), or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a
// souls build. Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const KINDS = resolve(v2, 'kit/share/content/kinds');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-8796-'));
const procs = [], daemons = [];
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json']];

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
  console.log(`$ souls ${args.join(' ')}\n${last.slice(0, 900)}`);
  return JSON.parse(last);
};
/** The command run beside this program's own requests, to its end; its answer is `ok`. */
const done = (home, args) => new Promise((ok, fail) => {
  const p = spawn(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('error', fail);
  p.on('close', () => { try { const said = JSON.parse(out.trim().split('\n').at(-1)); assert.equal(said.ok, true, out.slice(-600)); ok(said); } catch (e) { fail(e); } });
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(join(KINDS, from)));
  return home;
}

let a, b;
before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(join(KINDS, from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '2', '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  const tokens = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n');
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const gatewayUrl = `ws://${m[1]}/v2/ws`;
  const idOf = (t) => `s_${t.split('.')[0].slice('soul-'.length)}`;
  a = { home: homeFor('a', idOf(tokens[0]), tokens[0], gatewayUrl), id: idOf(tokens[0]) };
  b = { home: homeFor('b', idOf(tokens[1]), tokens[1], gatewayUrl), id: idOf(tokens[1]) };
  for (const s of [a, b]) { s.rt = runtimeOf(s.home, s.id); daemons.push(s.rt); cli(SOULS, s.home, ['status']); }
  for (const s of [a, b]) await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
  for (const s of [a, b]) {
    assert.equal(cli(SOULS, s.home, ['act', 'life:join']).ok, true);
    s.body = await waitFor(() => cli(SOULS, s.home, ['status']).body, 20_000);
  }
  // soulsimulation/soulsimulation#10223: a Soul's name goes onto its body just after its birth: a change of a record, for which
  // a plain look beside it is rightly behind until the world's next seal (0.16 to 0.33 s on a hosted machine). The
  // looks below begin once each knows the other by name.
  for (const [s, other] of [[b, 'Wren a'], [a, 'Wren b']]) await waitFor(async () => { const seen = await request(s.rt.socket, { op: 'look', fresh: true }, 20_000); return !seen.behind && JSON.stringify(seen).includes(other); });
});

after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const LOOKS = 24, EVENTS = 10;
/** a's looks while b does `act` again and again, at least LOOKS of each kind and until EVENTS events came to a: how many
 *  were taken, and how many said behind, plain and `--fresh`. */
async function looksWhile(act) {
  let going = true;
  const entries = async () => (await request(a.rt.socket, { op: 'status' })).entries;
  const before = await entries();
  const acts = (async () => { for (let k = 0; going; k++) await done(b.home, ['act', act(k), '--wait']); })();
  const behind = { plain: 0, fresh: 0 }, which = [], until = Date.now() + 60_000;
  let looks = 0, heard = 0;
  for (; looks < LOOKS || heard < EVENTS; looks++, heard = await entries() - before) for (const how of ['plain', 'fresh']) {
    const seen = await request(a.rt.socket, { op: 'look', ...(how === 'fresh' ? { fresh: true } : {}) }, 20_000);
    assert.ok(Date.now() < until, `${heard} events heard in ${looks} looks`);
    assert.equal(seen.ok, true, JSON.stringify(seen).slice(0, 300));
    if (seen.behind) { behind[how]++; which.push(`${how} look ${looks + 1}, copy at ${seen.at}`); }
    await sleep(120);
  }
  going = false;
  await acts;
  console.log(`${act(0)}: of ${looks} looks each, behind: ${JSON.stringify(behind)}${which.length ? ` (${which.join('; ')})` : ''}; ${heard} events heard`);
  return { behind, looks };
}

test('soulsimulation#8796: looks beside a Soul that nods never say behind', async () => {
  const { behind } = await looksWhile(() => 'nod');
  assert.deepEqual(behind, { plain: 0, fresh: 0 });
});

test('soulsimulation#8796: looks beside a Soul that walks are behind at times at most, and never once it is still', async () => {
  const { behind, looks } = await looksWhile((k) => `walk:${k % 2 ? '5,5' : '9,5'}`);
  assert.ok(behind.plain + behind.fresh < looks, JSON.stringify(behind));
  await waitFor(async () => !(await request(a.rt.socket, { op: 'look', fresh: true })).behind, 5_000);
});
