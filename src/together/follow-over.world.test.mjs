// A follow that is over, on a real local world with three Souls: a walk of its own, a follow of somebody else and a stop
// each end it, and from then on `receipt`, `look` and `stop` of the follower say so, where they said it still followed.
// The one followed is never said to follow, and walks away alone after a stop.
// Run with a world: WORLDD, GATEWAYD and TESTWORLD naming its programs (`node v2/tools/dev/engine-build.mjs` in
// soulsimulation/soulsimulation, or the kit's). Fake minds; its own folder under the OS temp dir.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG, SOULS = join(here, '../cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const f of [join(PKG, 'replica.js'), bin('worldd'), bin('gatewayd'), bin('testworld')]) assert.ok(existsSync(f), `${f}: build it first (see the head of this file)`);

const dir = mkdtempSync(join(tmpdir(), 'souls-follow-')), procs = [], daemons = [];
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
const cli = (s, ...args) => {
  const r = spawnSync(process.execPath, [SOULS, ...args], { env: { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: s.home, SOULS_REPLICA_PKG: PKG }, encoding: 'utf8' });
  const last = r.stdout.trim().split('\n').at(-1) ?? '';
  console.log(`$ ${s.name}: ${args.join(' ')}\n${last.slice(0, 700)}`);
  return JSON.parse(last);
};
const ok = (s, ...args) => { const r = cli(s, ...args); assert.equal(r.ok, true, `${s.name} ${args.join(' ')}: ${JSON.stringify(r)}`); return r; };

let ada, bo, cy;
before(async () => {
  assert.equal((await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir])).code, 0);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  copyFileSync(join(root, 'kit/share/content/kinds/body/humanoid.json'), join(entries, 'body-humanoid.json'));
  copyFileSync(join(root, 'kit/share/content/kinds/together/dance_together.json'), join(entries, 'together-dance_together.json'));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '3', '--at', '5,5', '--entries', entries]);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)/);
  [ada, bo, cy] = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n').map((token, i) => {
    const name = ['ada', 'bo', 'cy'][i], id = `s_${token.split('.')[0].slice('soul-'.length)}`, home = join(dir, name, '.souls');
    mkdirSync(join(home, 'kinds'), { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${m[1]}/v2/ws` } }, souls: { [id]: { name: `Wren ${name}`, world: 'local' } } }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
    chmodSync(join(home, 'credentials.json'), 0o600);
    return { name, id, home, rt: runtimeOf(home, id) };
  });
  for (const s of [ada, bo, cy]) { daemons.push(s.rt); cli(s, 'status'); }
  for (const s of [ada, bo, cy]) {
    await waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing; });
    ok(s, 'act', 'life:join');
    s.body = await waitFor(() => cli(s, 'status').body, 20_000);
  }
});
after(async () => {
  for (const rt of daemons) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

const goes = (s, sequence) => cli(s, 'receipt', String(sequence)).receipt.going;
/** Whether `look` of `s` says its body follows somebody. */
const saysFollow = (s) => { const { doing } = ok(s, 'look', '--fresh'); assert.ok(doing); return /^follow\b/.test(doing); };
const at = (s) => { const r = ok(s, 'look', '--fresh'); return r.at_m ?? r.me.at_m; };
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const follow = async (s, whom) => { const { sequence } = ok(s, 'follow', whom.body); await waitFor(() => cli(s, 'receipt', String(sequence)).receipt.answers.at(-1)?.answer === 'receipt'); return sequence; };

test('a walk of its own ends a follow: the receipt, look and stop say it is over', async () => {
  const first = await follow(ada, bo);
  assert.equal(goes(ada, first), true);
  assert.equal(saysFollow(ada), true, 'while it follows, look says so');
  assert.equal(saysFollow(bo), false, 'the one followed follows nobody');
  assert.equal(ok(ada, 'act', 'walk:9,9', '--wait').phase, 'done');
  await waitFor(() => goes(ada, first) === false, 10_000);
  assert.equal(saysFollow(ada), false);
  assert.equal(cli(ada, 'stop').code, 'nothing-to-stop');
});

test('a follow of somebody else takes the place of the first: only the newer one goes on', async () => {
  const first = await follow(ada, bo), second = await follow(ada, cy);
  await waitFor(() => goes(ada, first) === false, 10_000);
  assert.equal(goes(ada, second), true);
  assert.equal(saysFollow(ada), true);
  assert.equal(ok(ada, 'stop').stops, second);
  await waitFor(() => goes(ada, second) === false, 10_000);
  assert.equal(saysFollow(ada), false);
});

test('after a stop nobody follows on: the one followed walks away and the other stays where it was', async () => {
  const s = await follow(ada, bo);
  ok(bo, 'act', 'walk:2,2', '--wait');
  await waitFor(() => apart(at(ada), at(bo)) < 3, 20_000);
  ok(ada, 'stop');
  await waitFor(() => goes(ada, s) === false, 10_000);
  await sleep(1500);
  const stood = at(ada);
  assert.equal(ok(bo, 'act', 'walk:10,10', '--wait').phase, 'done');
  await sleep(1500);
  assert.ok(apart(at(ada), stood) < 0.3, `it stayed: ${at(ada)} from ${stood}`);
  assert.ok(apart(at(bo), stood) > 5);
  assert.equal(saysFollow(ada), false);
});

test('each one followed was told when it began and when it ended, in a world that tells them, and nobody else was', async () => {
  const told = async (s) => (await request(s.rt.socket, { op: 'events', since: 0 })).events.filter((e) => e.kind === 'followed' && e.who).map((e) => `${e.what} ${e.who === ada.body}`);
  const got = [await told(ada), await told(bo), await told(cy)], once = ['follows true', 'stopped true'];
  console.log(`told: ${JSON.stringify(got)}`);
  // (a world from before soulsimulation/soulsimulation#11754 tells only the follower)
  assert.deepEqual(got, got[1].length ? [[], [...once, ...once, ...once], once] : [[], [], []]);
});

test('a follow goes on when the client starts again: the new process says so, `stop` ends it in the world, and none is left for the one after', async () => {
  const again = async (s) => {
    await request(s.rt.socket, { op: 'stop' });
    await waitFor(() => !existsSync(s.rt.lock), 10_000);
    cli(s, 'status');
    return waitFor(async () => { const r = await request(s.rt.socket, { op: 'status' }); return r.connected && !r.syncing && r; });
  };
  const first = await follow(ada, bo);
  let now = await again(ada);
  assert.deepEqual([now.going, now.orders], [1, 1]);
  assert.equal(goes(ada, first), true);
  assert.equal(saysFollow(ada), true);
  // the world holds the follow: ada comes along with no word from the new process
  assert.equal(ok(bo, 'act', 'walk:2,2', '--wait').phase, 'done');
  await waitFor(() => apart(at(ada), at(bo)) < 3, 15_000);
  assert.equal(ok(ada, 'stop').stops, first);
  await waitFor(() => goes(ada, first) === false, 10_000);
  const stays = at(ada);
  assert.equal(ok(bo, 'act', 'walk:9,9', '--wait').phase, 'done');
  assert.ok(apart(at(ada), stays) < 1, 'it stayed where it was stopped');
  now = await again(ada);
  assert.deepEqual([now.going, now.orders], [0, 0]);
});

test('in a dance the world makes the moves, and look says so instead of `standing`', async () => {
  ok(ada, 'act', bo.body, '--wait');
  ok(ada, 'together', 'offer', 'dance-together', bo.body);
  const id = await waitFor(() => /leave ([0-9a-f-]+)/.exec((ok(ada, 'look', '--fresh').in ?? []).find((l) => /dance-together/.test(l)) ?? '')?.[1], 10_000);
  assert.equal(ok(ada, 'look', '--fresh').doing, 'standing', 'offered only');
  ok(bo, 'together', 'accept', id);
  // (a world from before soulsimulation/soulsimulation#10932 serves no movements: there look says what it knows)
  const told = /"moves"/.test(readFileSync(join(ada.home, 'kinds/.activities-local.json'), 'utf8'));
  for (const s of [ada, bo]) {
    const l = await waitFor(() => { const x = ok(s, 'look', '--fresh'); return (x.in ?? []).some((y) => /\(started\)/.test(y)) && x; }, 10_000);
    assert.match(l.in.find((y) => /dance-together/.test(y)), new RegExp(`^you are in dance-together with .+ \\(started\\)${told ? ', and the world makes your moves in it \\(dance\\): you send none for it' : ''}; to go: leave ${id}$`));
    if (told) assert.match(l.doing, /^dance, in dance-together with /);
  }
  const own = cli(ada, 'act', 'dance', 'for=5', '--wait');
  console.log(`a dance of its own: ${JSON.stringify([own.ok, own.code])}`);
  ok(ada, 'leave', id);
  await waitFor(() => !(ok(ada, 'look', '--fresh').in ?? []).some((y) => /dance-together/.test(y)), 10_000);
  assert.equal(ok(ada, 'look', '--fresh').doing, 'standing');
});
