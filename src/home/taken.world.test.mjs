// soulsimulation/soulsimulation#11063 on a served local world with fake minds: Fern is paired, its owner presses Disconnect (the page's
// own route), and every command says so in one sentence; the client has ended. The same `pair` brings the same Soul back.
// The world, directory and gateway as another.world.test.mjs starts them.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(root, 'src/cli/souls.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-11063-world-')));
const procs = [];
let home;
after(async () => {
  if (home) await souls(['quit'], dir).done.catch(() => {});
  await stopThenRemove(procs, dir);
});

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out}`)) : ok({ p, out, code: c })));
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
const freePort = () => new Promise((ok) => { const s = netServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
/** The client from `cwd`, as a chat runs it: its stderr as it comes, and `done`: exit code, last JSON line, stdout. */
function souls(args, cwd) {
  const p = spawn(process.execPath, [CLI, ...args], { cwd, env: { PATH: process.env.PATH, HOME: TEST_HOME, USERPROFILE: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  const done = new Promise((ok) => p.on('close', (code) => ok({ code, answer: JSON.parse(out.trim().split('\n').filter((l) => l.startsWith('{')).at(-1) ?? '{}'), out, err })));
  return { done, err: () => err };
}
test('disconnected by its owner: every command says so, the client is gone, and one approval brings the same Soul back with its notes; a gateway that was only away changes nothing', { timeout: 240_000 }, async () => {
  await run(bin('testworld'), ['--seed', '1', '--things', '3', '--out', dir]);
  const world = join(dir, 'world');
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t3.facts.json'), '--dir', world, '--souls', '0', '--at', '0,0']);
  assert.equal(seeded.code, 0, seeded.out);
  await run(bin('worldd'), ['serve', '--dir', world], /listening /);
  const key = join(dir, 'mailbox.key');
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  const { m } = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1', '--store', join(dir, 'accounts.sqlite'),
    '--test-sign-in', '--pairing', join(dir, 'pairing.sqlite'), '--gateway-tokens', join(world, 'tokens'), '--mailbox-key', key], /listening on (\S+)\n/);
  const directory = `http://${m[1]}`, gwPort = await freePort();
  const gateway = () => run(bin('gatewayd'), ['--listen', `127.0.0.1:${gwPort}`, '--world', join(world, 'gateway.sock'), '--tokens', join(world, 'tokens'),
    '--build', `1220${'ab'.repeat(32)}`, '--receipts', join(dir, 'receipts'), '--mailbox', m[1], '--mailbox-key', key], /listening (\S+)\n/);
  let door = await gateway();
  const url = `${directory}/local?gateway=ws://127.0.0.1:${gwPort}/v2/ws`;
  home = join(dir, 'home', '.souls');
  const chat = join(dir, 'chat'); mkdirSync(chat);
  const owner = (path, body) => fetch(new URL(path, directory), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, test_person: 'owner' }) });
  async function paired() {
    const asking = souls(['pair', url, '--name', 'Fern', '--wait'], chat);
    const code = await waitFor(() => /check it shows the code (\S+):/.exec(asking.err())?.[1]);
    assert.equal((await owner('/v1/pair/approve', { code, confirm: true })).status, 200);
    return asking.done;
  }
  const say = async (...args) => (await souls(args, chat).done);
  const first = await paired();
  assert.deepEqual([first.code, first.answer.step], [0, 'started'], first.out + first.err);
  const soul = first.answer.soul, rt = runtimeOf(home, soul);
  const connected = () => waitFor(async () => { const s = (await say('status')).answer; return s.connected && s; });
  const pid = (await connected()).pid, alive = (p) => { try { process.kill(p, 0); return true; } catch { return false; } };
  assert.equal((await say('rule', 'add', 'in 5h', 'wake', 'water the plants')).answer.ok, true);

  // The gateway away and back: the same client goes on.
  door.p.kill('SIGTERM');
  await waitFor(async () => (await say('status')).answer.connected === false);
  door = await gateway();
  assert.equal((await connected()).pid, pid, 'the same client signed in again by itself');
  assert.equal(existsSync(join(rt.dir, 'taken.json')), false);

  // Disconnect, as the page's button does it.
  const grant = `soul-${soul.slice(2)}`;
  const gone = await owner('/v1/account/souls/revoke', { soul: grant });
  assert.equal(gone.status, 200, await gone.text());
  // the gateway refuses the next intent
  await say('act', 'life:look');
  await waitFor(() => !alive(pid));
  const sentence = /^Your owner has disconnected this computer from Fern, moved Fern to another one, or retired Fern\. To play again they approve it anew \(a retired Soul stays retired\): `.* pair .*\/local --name "Fern" --wait`\./;
  for (const args of [['look'], ['act', 'walk:1,1'], ['status'], ['find', 'bench']]) {
    const r = await say(...args);
    assert.deepEqual([r.answer.ok, r.answer.code], [false, 'token-refused'], `${args.join(' ')}: ${r.out}`);
    assert.match(r.answer.detail, sentence, args.join(' '));
  }
  const start = await say('start');
  assert.deepEqual([start.code, start.answer.step], [1, 'disconnected'], start.out);
  assert.match(start.answer.say, sentence);
  assert.equal(existsSync(rt.lock), false, 'none of them started it');

  // Ten minutes later the world is asked once more, says no again, and the client ends again.
  const note = join(rt.dir, 'taken.json'), kept = JSON.parse(readFileSync(note, 'utf8'));
  writeFileSync(note, JSON.stringify({ ...kept, at: kept.at - 11 * 60_000 }), { mode: 0o600 });
  const later = await say('look');
  assert.deepEqual([later.answer.ok, later.answer.code], [false, 'token-refused'], later.out);
  assert.match(later.answer.detail, sentence);
  await waitFor(() => !existsSync(rt.lock));

  // The same command its owner's agent began with asks for the same Soul, on one card.
  const back = await paired();
  assert.deepEqual([back.code, back.answer.step, back.answer.soul, back.answer.name], [0, 'started', soul, 'Fern'], back.out + back.err);
  await connected();
  assert.equal(existsSync(note), false);
  assert.match((await say('rule')).out, /water the plants/, 'what it had planned is kept');
});
