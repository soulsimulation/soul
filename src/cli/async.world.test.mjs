// souls#7174, on a real local world with fake minds: an agent never blocks on the world. Its stand-in sends a long walk
// with no `--wait` and has the walk's sequence at once; its owner writes mid-walk: the stand-in's next command of any
// kind (a `find`) carries `owner`, and its default `stream` prints the message with the command that serves it (`try`);
// one command (`plan ... --for <message id>`) replaces the course; the first walk's end (ended by the newer move: news,
// printed by a stream that asks for act-end lines, not by the default one) and the plan's end come as lines, and the
// plan's end closes the message. The news watcher asks for act-end lines alone (`stream --kinds act-end`): an owner's
// message and a wake go to one reader only, so a second stream that watched them too would race the default one for
// the message and the plan's end. The world is the kit's test world (`worldd gateway-link --testworld`: a square, its
// chairs) behind the real gateway (`gatewayd --mailbox`) and the real directory (`directoryd`, its mailbox); WORLDD,
// GATEWAYD, DIRECTORYD and SOULS_REPLICA_PKG name the kit's (`node tools/test.mjs` sets them). Its timings are printed.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-7174-'));
const home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const procs = [], chats = [];
let named, soul, grant, directory;

function run(path, args, ready, stdout = null) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; stdout?.(out); const m = ready?.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${path} ended (${c}): ${out}`)));
    if (!ready) ok(null);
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
const lines = (text) => text.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
const status = () => request(runtimeOf(home, soul).socket, { op: 'status' }, 3000).catch(() => null);
const mailbox = (path, body) => fetch(`http://${directory}/v1/mailbox/${path}`, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
/** One command, as a harness runs it: its last line and how long it held the chat, s. */
function souls(...args) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { answer: lines(r.stdout).at(-1), held_s: (Date.now() - t0) / 1000 };
}
/** The agent's watcher: `stream`, its own program; each line as it came, with when. */
function watcher(...flags) {
  const p = spawn(process.execPath, [CLI, 'stream', ...flags], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  chats.push(p);
  const got = [];
  let out = '';
  p.stdout.on('data', (d) => {
    out += d;
    const k = out.lastIndexOf('\n');
    if (k < 0) return;
    for (const l of lines(out.slice(0, k + 1))) got.push({ ...l, seenAt: Date.now() });
    out = out.slice(k + 1);
  });
  return { got, line: (f, ms, what) => waitFor(() => got.find(f), ms, what) };
}

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt'), key = join(dir, 'mailbox.key');
  writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  let out = '';
  await run(bin('worldd'), ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1',
    '--rooms', '1', '--bodies', '1', '--testworld'], null, (o) => { out = o; });
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  named = await waitFor(() => {
    const n = Object.fromEntries(out.trim().split('\n').map((l) => l.split(' ')).filter((p) => p[0] === 'testworld').map(([, id, ...name]) => [name.join(' '), id]));
    return n.soul && n['the west chair'] && n['the chair in the square'] && n['the square'] && n;
  }, 10_000, 'the test world\'s names');
  grant = `soul-${named.soul}`;
  const token = `${grant}.${randomBytes(32).toString('hex')}`;
  soul = `s_${named.soul}`;
  writeFileSync(tokens, `${grant} ${createHash('sha256').update(token).digest('hex')}\n`);
  [, directory] = await run(bin('directoryd'), ['--listen', '127.0.0.1:0', '--public-url', 'http://127.0.0.1:1',
    '--store', join(dir, 'accounts.db'), '--test-sign-in', '--mailbox-key', key], /listening on (\S+)\n/);
  const [, gateway] = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens,
    '--build', `1220${'ab'.repeat(32)}`, '--mailbox', directory, '--mailbox-key', key], /listening (\S+)\n/);
  mkdirSync(home);
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${gateway}/v2/ws` } },
    souls: { [soul]: { name: 'Wren', world: 'local' } } }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  souls('status');
  await waitFor(async () => { const s = await status(); return s?.connected && !s.syncing; }, 30_000, 'the Soul to sign in');
  souls('look');
});

after(async () => {
  for (const c of chats) if (c.exitCode === null) c.kill('SIGKILL');
  await request(runtimeOf(home, soul).socket, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('souls#7174: a walk answers at once, the owner\'s words mid-walk ride on the next answer and a line, one command replaces the course, and every end is a line', { timeout: 240_000 }, async () => {
  // Where the long walk starts: the chair in the square (the west chair is about 25 s from it).
  const start = souls('act', `walk:${named['the chair in the square']}`, '--wait').answer;
  assert.deepEqual([start.ok, start.phase], [true, 'done'], JSON.stringify(start));

  const w = watcher(), news = watcher('--kinds', 'act-end');
  await waitFor(async () => (await status())?.listener?.streams > 1, 15_000, 'the streams to attach');

  // 1. The walk, with no --wait: its sequence at once, and where its end will come.
  const walk = souls('act', `walk:${named['the west chair']}`);
  assert.deepEqual([walk.answer.ok, typeof walk.answer.sequence, walk.answer.end], [true, 'number', 'comes as an act-end line'], JSON.stringify(walk.answer));
  assert.ok(walk.held_s < 2, `the act held the chat ${walk.held_s} s`);
  const seq = walk.answer.sequence;
  await waitFor(() => souls('receipt', String(seq)).answer?.receipt?.answers?.some((a) => a.answer === 'accepted'), 10_000, 'the walk under way');

  // 2. The owner writes mid-walk: the next command of any kind carries it (`owner`), and the default stream prints it
  // with the command that serves it.
  const putAt = Date.now();
  const put = await mailbox('put', { soul: grant, text: 'come back to the square' });
  assert.ok(put.id, JSON.stringify(put));
  const mail = await w.line((l) => l.kind === 'mail' && l.id === put.id, 15_000, 'the owner\'s message as a line');
  assert.deepEqual([mail.try, 'urgent' in mail], [`act <act> --for ${put.id}, or ack ${put.id} "<reply>" --close done|failed`, false], JSON.stringify(mail));
  const found = souls('find', 'chair');
  const foundAt = Date.now();
  assert.deepEqual(found.answer.owner?.messages?.map((m) => [m.id, m.text]), [[put.id, 'come back to the square']], JSON.stringify(found.answer.owner));
  assert.match(found.answer.owner.try, /^serve it before anything else/);
  assert.ok(!w.got.some((l) => l.kind === 'act-end' && l.sequence === seq), 'the walk was still going when the message came');

  // 3. One command replaces the course and serves the message: a plan set for it.
  const plan = souls('plan', `act walk:${named['the square']}`, '--for', put.id);
  assert.deepEqual([plan.answer.ok, plan.answer.plan?.for, plan.answer.plan?.status], [true, put.id, 'running'], JSON.stringify(plan.answer));
  assert.ok(plan.held_s < 2, `the plan held the chat ${plan.held_s} s`);
  assert.equal(plan.answer.owner, undefined, 'served: no longer in the answers');

  // 4. The first walk's end comes as a line: ended by the newer move, so news (no `try`), printed only when asked for.
  const ended = await news.line((l) => l.kind === 'act-end' && l.sequence === seq, 30_000, 'the first walk\'s end as a line');
  assert.notEqual(ended.phase, 'done', JSON.stringify(ended));
  assert.equal(ended.try, undefined, `a walk the agent replaced needs no turn: ${JSON.stringify(ended)}`);

  // 5. The plan's end comes as a plan line, and it closed the message done.
  const done = await w.line((l) => l.kind === 'plan' && l.plan?.id === plan.answer.plan.id && l.plan.status === 'done', 60_000, 'the plan\'s end as a line');
  assert.ok(done.try, 'a plan\'s end asks what comes next');
  assert.ok(!w.got.some((l) => l.kind === 'act-end' && l.sequence === seq), 'the default stream printed no news');
  const pending = souls('pending').answer;
  assert.deepEqual(pending.open.map((m) => m.id), [], 'the message is closed');
  let box = null;
  await waitFor(async () => (box = await mailbox('read', { id: put.id })).state === 'done', 10_000, 'the mailbox to hold the message closed done')
    .catch((e) => { throw new Error(`${e.message}: ${JSON.stringify(box)}; client log: ${readFileSync(runtimeOf(home, soul).log, 'utf8').split('\n').filter((l) => /message|close/.test(l)).slice(-8).join(' | ')}`); });

  console.log(`timings: act answered in ${walk.held_s.toFixed(2)} s; the owner's message was a line ${mail.seenAt - putAt} ms after it was put, and on the next command's answer (find, ${found.held_s.toFixed(2)} s) ${foundAt - putAt} ms after; `
    + `the plan replaced the course in ${plan.held_s.toFixed(2)} s; the first walk's end (${ended.phase}${ended.reason ? `, ${ended.reason}` : ''}) was a line ${ended.seenAt - putAt} ms `
    + `after the message; the plan's end ${done.seenAt - putAt} ms after it`);
});
