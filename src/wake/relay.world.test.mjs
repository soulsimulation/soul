// souls#6567 A1 and A3, on a real local world with fake minds: an owner's message from the Soul's page (the
// directory's mailbox) and `next --relay codex` with a stand-in `codex` first on PATH that records what it was asked
// to queue. The world is `worldd gateway-link` behind the real gateway (`gatewayd --mailbox`) and the real directory
// (`directoryd`, its mailbox), as next-many.world.test.mjs runs them; WORLDD, GATEWAYD, DIRECTORYD and
// SOULS_REPLICA_PKG name the kit's (`node tools/test.mjs` sets them). The rest without a world: relay.test.mjs.
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { RELAY_START } from './relay.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The toggles world mints from scope 2b: the place (0), then the body (2) and its lamp.
const SCOPE = '2b'.repeat(16);
const GRANT = `soul-${SCOPE}-2`, TOKEN = `${GRANT}.${randomBytes(32).toString('hex')}`, SOUL = 's_relay6567';
const THREAD = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const dir = mkdtempSync(join(tmpdir(), 'souls-6567-'));
const home = join(dir, '.souls'), standin = join(dir, 'bin'), queued = join(dir, 'queued.json'), exitFile = join(dir, 'codex-exit');
const procs = [], relays = [];
let directory;

// The stand-in `codex`: appends its words (one JSON list per run) and exits with the code in codex-exit (0 if none).
mkdirSync(standin, { recursive: true });
writeFileSync(join(standin, 'codex'), `#!${process.execPath}\nconst fs = require('node:fs');\n`
  + `fs.appendFileSync(${JSON.stringify(queued)}, JSON.stringify(process.argv.slice(2)) + '\\n');\n`
  + `process.stdout.write('queued\\n');\nlet c = 0; try { c = Number(fs.readFileSync(${JSON.stringify(exitFile)}, 'utf8')); } catch {}\nprocess.exit(c);\n`);
chmodSync(join(standin, 'codex'), 0o755);
const env = { PATH: `${standin}${delimiter}${process.env.PATH}`, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const calls = () => (existsSync(queued) ? readFileSync(queued, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; const m = ready.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${path} ended (${c}): ${out}`)));
    p.on('error', (e) => fail(new Error(`${path} did not start: ${e.message}`)));
  });
}
async function waitFor(f, ms, what) {
  for (const until = Date.now() + ms; ;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out waiting for ${what}`);
    await sleep(50);
  }
}
const status = () => request(runtimeOf(home, SOUL).socket, { op: 'status' }, 3000).catch(() => null);
const souls = (args, more = {}) => spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env: { ...env, ...more }, encoding: 'utf8' });
const mailbox = (path, body) => fetch(`http://${directory}/v1/mailbox/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
const lines = (text) => text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));

/** `next --relay codex` running in this chat (its thread set); `done` resolves with its exit code and printed lines. */
function relay(...more) {
  const p = spawn(process.execPath, [CLI, 'next', '--relay', 'codex', ...more], { cwd: dir, env: { ...env, CODEX_THREAD_ID: THREAD }, stdio: ['ignore', 'pipe', 'pipe'] });
  relays.push(p);
  let out = '', err = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { err += d; });
  return { done: new Promise((ok) => p.on('exit', (code) => ok({ code, lines: lines(out), out, err }))), ended: () => p.exitCode !== null };
}

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
  writeFileSync(tokens, `${GRANT} ${createHash('sha256').update(TOKEN).digest('hex')}\n`);
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  procs.push(spawn(bin('worldd'), ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1',
    '--rooms', '1', '--bodies', '1', '--no-measures'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  [, directory] = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1',
    '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], /listening on (\S+)\n/);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens,
    '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], /listening (\S+)\n/);
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } }, souls: { [SOUL]: { name: 'Wren', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [SOUL]: { local: { token: TOKEN } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  souls(['status']);
  await waitFor(async () => (await status())?.connected, 30_000, 'the Soul to sign in');
});

after(async () => {
  for (const p of relays) if (p.exitCode === null) p.kill('SIGKILL');
  await request(runtimeOf(home, SOUL).socket, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

let firstMessage;
test('A1, A3: a page message is queued once into this chat; with no thread nothing is taken; a failed queue hands it again', async () => {
  // A relay waits as next does, and a time limit with nothing waits again.
  const first = relay('--within', '10s');
  await waitFor(async () => (await status())?.listener?.next?.waiting === true, 15_000, 'the relay to wait');
  await sleep(11_000);
  assert.equal(first.ended(), false, 'its time limit passed and it waits again');
  assert.deepEqual(calls(), []);

  // A1: the owner's message: codex is run once, `queue --thread <id> --message "souls next: …"`, and the relay ends 0.
  const put = await mailbox('put', { soul: GRANT, text: 'walk to the library' });
  assert.ok(put.id, JSON.stringify(put));
  firstMessage = put.id;
  const got = await first.done;
  assert.equal(got.code, 0, JSON.stringify(got));
  assert.equal(got.out, '', 'nothing printed: the lines went into the chat, and codex\'s own output is not passed through');
  const [call, ...more] = calls();
  assert.deepEqual(more, [], 'queued once');
  assert.deepEqual(call.slice(0, 4), ['queue', '--thread', THREAD, '--message']);
  assert.ok(call[4].startsWith(`${RELAY_START}\n`), call[4]);
  const mail = call[4].split('\n').slice(1).map((l) => JSON.parse(l));
  assert.deepEqual(mail.map((l) => [l.kind, l.id, l.text, l.soul]), [['mail', put.id, 'walk to the library', SOUL]]);

  // A3: no thread: refused at once, nothing taken; the message waits for the next `next`.
  const bare = souls(['next', '--relay', 'codex']);
  assert.equal(bare.status, 2, bare.stdout);
  assert.deepEqual(lines(bare.stdout).map((l) => l.code), ['relay-no-thread']);

  // A failing codex: the relay ends 1 with relay-failed and its exit code; the next `next` is handed the message again.
  writeFileSync(exitFile, '5');
  const failing = await relay('--within', '10s').done;
  assert.equal(failing.code, 1, JSON.stringify(failing));
  assert.deepEqual(failing.lines.map((l) => [l.kind, l.code, l.exit]), [['error', 'relay-failed', 5]]);
  assert.equal(calls().length, 2);
  const again = souls(['next', '--within', '10s']);
  assert.equal(again.status, 0, again.stdout);
  assert.deepEqual(lines(again.stdout).filter((l) => l.kind === 'mail').map((l) => l.id), [put.id], 'handed again, not lost');
});

test('soulsimulation/soulsimulation#10193: an owner\'s message handed again and again and never printed is never out of sight of `next`', async () => {
  writeFileSync(exitFile, '0');
  assert.equal(souls(['ack', firstMessage, 'on my way', '--close', 'done']).status, 0);
  const put = await mailbox('put', { soul: GRANT, text: 'are you there?' });
  const ask = (req) => request(runtimeOf(home, SOUL).socket, req, 30_000), mine = (r) => r.lines.find((l) => l.id === put.id);
  // Four readers printed something else; the fifth died with no word.
  for (let k = 0; k < 4; k++) {
    const got = await ask({ op: 'next', listener: `reader-${k}`, start: true, take: true, seconds: 20, confirm: true });
    assert.ok(mine(got), `reader ${k}: ${JSON.stringify(got)}`); assert.equal(mine(got).again, undefined);
    await ask({ op: 'printed', listener: `reader-${k}`, lines: [] });
  }
  assert.ok(mine(await ask({ op: 'next', listener: 'dead', start: true, take: true, seconds: 20, confirm: true })));
  const r = souls(['next', '--soul', 'Wren', '--within', '20s']);
  assert.equal(r.status, 0, r.stdout);
  assert.deepEqual(lines(r.stdout).filter((l) => l.id === put.id).map((l) => l.again), [true], r.stdout);
  // A reader's word was lost, but its turn answered: whoever answered has the message, and no `next` hands it again.
  assert.equal(souls(['ack', put.id, 'yes', '--close', 'done']).status, 0);
  const more = await mailbox('put', { soul: GRANT, text: 'and now?' });
  assert.ok((await ask({ op: 'next', listener: 'mute', start: true, take: true, seconds: 20, confirm: true })).lines.some((l) => l.id === more.id));
  assert.equal(souls(['ack', more.id, 'one moment']).status, 0);
  await sleep(10_500);
  const quiet = souls(['next', '--now']);
  assert.ok(!lines(quiet.stdout).some((l) => l.id === more.id), quiet.stdout);
});
