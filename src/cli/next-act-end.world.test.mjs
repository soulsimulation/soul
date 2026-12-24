// soulsimulation/soulsimulation#10194, on a real local world with fake minds: an owner's message pauses the plan, the turn
// sends the Soul where the owner asked and ends, and the walk's end closes the message. In a run of ten Souls over 24
// hours nobody was told of that end: the plan stayed paused and the Soul stood where it arrived. Now `next` hands the
// end once, uncharged, with the paused plan; the client itself carries nothing on, and with no paused plan hands
// nothing. The world is the kit's test world behind the real gateway and directory, as async.world.test.mjs starts it.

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

const dir = mkdtempSync(join(tmpdir(), 'souls-10194-'));
const home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const procs = [];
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
  await request(runtimeOf(home, soul).socket, { op: 'stop' }, 2000).catch(() => {});
  await stopThenRemove(procs, dir);
});

/** One `next` read, as a harness runs it: its own program, its exit code and lines, and how long it waited, s. */
function next(within) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, 'next', '--within', within], { cwd: dir, env, encoding: 'utf8', timeout: 120_000 });
  return { code: r.status, lines: lines(r.stdout), waited_s: (Date.now() - t0) / 1000 };
}

const plan = () => souls('plan').answer.plan;
const charged = async () => (await request(runtimeOf(home, soul).socket, { op: 'wake' }, 3000)).budget;
const boxOf = (id) => mailbox('read', { id });
/** A plan of one long wait runs, the owner writes, and `next` hands the message: the plan is paused. The message's id. */
async function asked(text) {
  const set = souls('plan', 'wait 30m', `act walk:${named['the square']}`).answer;
  assert.equal(set.plan?.status, 'running', JSON.stringify(set));
  const put = await mailbox('put', { soul: grant, text });
  const got = next('30s').lines;
  assert.deepEqual(got.filter((l) => l.kind === 'mail').map((l) => l.id), [put.id], JSON.stringify(got));
  assert.deepEqual([plan().status, plan().what], ['paused', 'owner']);
  return put.id;
}
/** What the next read of a new program is handed in ten seconds: its exit code and lines. */
const quiet = () => { const r = next('10s'); return [r.code, r.lines]; };
const chair = 'the west chair', square = 'the chair in the square';

test('the walk an owner asked for ends and closes the message: its end is handed once, uncharged, and the plan waits for the agent\'s word', { timeout: 240_000 }, async () => {
  const id = await asked('Go to the west chair, please.');
  const before = await charged();
  const act = souls('act', `walk:${named[chair]}`, '--for', id).answer;
  assert.equal(act.end, 'comes as an act-end line', JSON.stringify(act));
  const got = next('60s').lines;
  assert.deepEqual(got.map((l) => [l.kind, l.sequence, l.for, l.phase, l.closed, l.plan?.what, l.try]), [['act-end', act.sequence, id, 'done', 'done', 'owner', 'plan go | plan stop']], JSON.stringify(got));
  assert.deepEqual(await charged(), before, 'not charged');
  await waitFor(async () => (await boxOf(id)).state === 'done', 10_000, 'the message closed done');
  assert.deepEqual(quiet(), [3, []], 'once');
  assert.deepEqual([plan().status, plan().what], ['paused', 'owner'], 'the client carries nothing on');
  assert.equal(souls('plan', 'go').answer.plan.status, 'running');
});

test('sent with --wait: the turn over before the arrival is handed the end, the command that still waits has it in its answer', { timeout: 240_000 }, async () => {
  // As it was in the long run: a listener waits, so the command answers while a long walk goes on, and the turn ends.
  const id = await asked('Go to the chair in the square.');
  let heard = '';
  const listener = spawn(process.execPath, [CLI, 'next', '--within', '90s'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] });
  const over = new Promise((ok) => { listener.on('exit', ok); });
  listener.stdout.on('data', (d) => { heard += d; });
  await waitFor(async () => (await status())?.listener?.next?.waiting, 15_000, 'the listener to wait');
  const act = await new Promise((ok) => {
    let said = '';
    const p = spawn(process.execPath, [CLI, 'act', `walk:${named[square]}`, '--for', id, '--wait'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] });
    p.stdout.on('data', (d) => { said += d; }); p.on('exit', () => ok(lines(said).at(-1)));
  });
  assert.deepEqual([act.phase, act.end, act.plan?.what], ['running', 'comes as an act-end line', 'owner'], JSON.stringify(act));
  await over;
  const got = lines(heard);
  assert.deepEqual(got.map((l) => [l.kind, l.sequence, l.for, l.phase, l.closed, l.plan?.what]), [['act-end', act.sequence, id, 'done', 'done', 'owner']], JSON.stringify(got));
  assert.deepEqual(quiet(), [3, []], 'once');

  // A short walk (under 20 s): the command waits for the arrival itself.
  const two = await asked('And into the square.');
  const done = souls('act', `walk:${named['the square']}`, '--for', two, '--wait').answer;
  assert.deepEqual([done.phase, done.plan?.status, done.plan?.what], ['done', 'paused', 'owner'], JSON.stringify(done));
  assert.deepEqual(quiet(), [3, []], 'its answer had the end');
});

test('the end is not handed when the agent said `plan go`, nor when no plan is paused', { timeout: 240_000 }, async () => {
  const id = await asked('Go to the chair in the square.');
  souls('act', `walk:${named[square]}`, '--for', id);
  souls('plan', 'go'); // its first step is a wait: the walk goes on
  await waitFor(async () => (await boxOf(id)).state === 'done', 60_000, 'the message closed done');
  assert.deepEqual(quiet(), [3, []], 'the plan goes on: nothing to decide');
  souls('plan', 'stop');
  const put = await mailbox('put', { soul: grant, text: 'And back to the west chair.' });
  assert.deepEqual(next('30s').lines.map((l) => l.id), [put.id]);
  souls('act', `walk:${named[chair]}`, '--for', put.id);
  await waitFor(async () => (await boxOf(put.id)).state === 'done', 60_000, 'the message closed done');
  assert.deepEqual(quiet(), [3, []], 'no plan: idle costs nothing');
});

test('answered before the walk ends, stopped, or refused by the world: the end is handed once each time', { timeout: 240_000 }, async () => {
  const id = await asked('Go to the chair in the square.');
  const walk = souls('act', `walk:${named[square]}`, '--for', id).answer;
  assert.equal(souls('ack', id, 'on my way', '--close', 'done').answer.ok, true);
  const got = next('60s').lines;
  assert.deepEqual(got.map((l) => [l.kind, l.sequence, l.phase, l.closed, l.plan?.what]), [['act-end', walk.sequence, 'done', 'done', 'owner']], JSON.stringify(got));

  const two = await asked('Go to the west chair.');
  const cut = souls('act', `walk:${named[chair]}`, '--for', two).answer;
  await waitFor(() => souls('receipt', String(cut.sequence)).answer?.receipt?.answers?.some((a) => a.answer === 'accepted'), 10_000, 'the walk under way');
  souls('stop');
  const ended = next('30s').lines;
  assert.deepEqual(ended.map((l) => [l.kind, l.sequence, l.for, l.plan?.what]), [['act-end', cut.sequence, two, 'owner']], JSON.stringify(ended));
  assert.notEqual(ended[0].phase, 'done');
  assert.deepEqual(quiet(), [3, []], 'once');

  const three = await asked('Dance on the moon.');
  const no = souls('act', `sit:${'ab'.repeat(16)}-77`, '--for', three).answer;
  await waitFor(() => souls('receipt', String(no.sequence)).answer?.receipt?.answers?.some((a) => a.answer === 'refused'), 10_000, 'the refusal');
  assert.equal((await boxOf(three)).state, 'open', 'refused at its start: the message stays open');
  souls('ack', three, 'I can\'t', '--close', 'failed'); // answered before the refusal was read
  const back = next('30s').lines;
  assert.deepEqual(back.map((l) => [l.kind, l.sequence, l.phase, l.closed, l.plan?.what, l.try]), [['act-end', no.sequence, 'refused', 'failed', 'owner', `receipt ${no.sequence}`]], JSON.stringify(back));
  assert.deepEqual(quiet(), [3, []], 'once');
});

test('the client restarts while the walk goes on: the end is still handed, once', { timeout: 240_000 }, async () => {
  const id = await asked('Go to the chair in the square, please.');
  const walk = souls('act', `walk:${named[square]}`, '--for', id).answer;
  await waitFor(() => souls('receipt', String(walk.sequence)).answer?.receipt?.answers?.some((a) => a.answer === 'accepted'), 10_000, 'the walk under way');
  await request(runtimeOf(home, soul).socket, { op: 'stop' }, 5000);
  const ends = [];
  for (let k = 0; k < 4; k++) ends.push(...next('20s').lines.filter((l) => l.kind === 'act-end'));
  assert.deepEqual(ends.map((l) => [l.sequence, l.phase, l.plan?.what]), [[walk.sequence, 'done', 'owner']], JSON.stringify(ends));
});
