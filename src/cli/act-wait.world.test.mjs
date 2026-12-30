// souls#6441, on a real local world with fake minds: a long walk answers at once when a listener is attached, with
// when it ends, and its end comes to that listener as an `act-end` line; with no listener, or for a short act, the
// command waits as before. The world is the kit's test world (`worldd gateway-link --testworld`: a square, its chairs)
// behind the real gateway; its longest walk, the west chair from the chair in the square, is about 25 s (the world's
// deadline for it about 55 s), over the 20 s that makes an act long. WORLDD, GATEWAYD and SOULS_REPLICA_PKG name the
// kit's (`node tools/test.mjs` sets them).
//
// The mark that sends the end to the listener is in the background process's memory: a restart of that process during
// the walk loses it, and the end is then not printed (the answer gave `ends_by`; `receipt <sequence>` still answers).

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { chargeTurn, recordTurn } from '../wake/turns.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(root, 'target/debug', n);
const CLI = join(root, 'src/cli/souls.mjs');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-6441-'));
const home = join(dir, '.souls');
const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
const procs = [], chats = [];
let named, soul;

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
/** One command, as a harness runs it: its last line and how long it held the chat, s. */
function souls(...args) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, encoding: 'utf8' });
  return { answer: lines(r.stdout).at(-1), held_s: (Date.now() - t0) / 1000 };
}
/** A chat's listener: `next`, running as its own program; `done` resolves with its exit code, lines and when it ended. */
function listener(within) {
  const p = spawn(process.execPath, [CLI, 'next', '--within', within], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
  chats.push(p);
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const done = new Promise((ok) => p.on('exit', (code) => ok({ code, lines: lines(out), at: Date.now() })));
  return { done, ended: () => p.exitCode !== null };
}
/** Until `chat`'s `next` waits for this Soul (one that ended first fails, with what it printed). */
async function waiting(chat) {
  await waitFor(async () => {
    if (chat.ended()) assert.fail(`next ended before it waited: ${JSON.stringify(await chat.done)}`);
    return (await status())?.listener?.next?.waiting === true;
  }, 15_000, 'next to wait');
}
const walkTo = (name) => souls('act', `walk:${named[name]}`, '--wait');

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt');
  const w = spawn(bin('worldd'), ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1',
    '--rooms', '1', '--bodies', '1', '--testworld'], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(w);
  let out = '';
  w.stdout.on('data', (d) => { out += d; });
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } }, 10_000, 'the world socket');
  named = await waitFor(() => {
    const n = Object.fromEntries(out.trim().split('\n').map((l) => l.split(' ')).filter((p) => p[0] === 'testworld').map(([, id, ...name]) => [name.join(' '), id]));
    return n.soul && n['the west chair'] && n['the chair in the square'] && n['the square'] && n;
  }, 10_000, 'the test world\'s names');
  const grant = `soul-${named.soul}`, token = `${grant}.${randomBytes(32).toString('hex')}`;
  soul = `s_${named.soul}`;
  writeFileSync(tokens, `${grant} ${createHash('sha256').update(token).digest('hex')}\n`);
  const g = spawn(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`], { stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(g);
  const gateway = await new Promise((ok, fail) => {
    let o = '';
    g.stdout.on('data', (d) => { o += d; const m = /listening (\S+)\n/.exec(o); if (m) ok(m[1]); });
    g.on('exit', (c) => fail(new Error(`gatewayd ended (${c})`)));
  });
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

test('souls#6441: a long walk answers at once with a listener and its end comes as a line; alone, or short, it waits as before', { timeout: 180_000 }, async () => {
  // A3: no listener: the long walk holds the command to its end, as before.
  const alone = walkTo('the chair in the square');
  assert.deepEqual([alone.answer.ok, alone.answer.phase], [true, 'done'], JSON.stringify(alone.answer));
  const accepted = alone.answer.receipt.answers.find((a) => a.answer === 'accepted');
  assert.ok(accepted.left_s > 20, `a long walk: ${JSON.stringify(accepted)}`);
  assert.ok(alone.held_s > 10, `held to its end: ${alone.held_s} s`);

  // A4: a short act with a listener attached is waited for and answers done; its end is no line.
  const quiet = listener('12s');
  await waiting(quiet);
  const short = walkTo('the square');
  assert.deepEqual([short.answer.ok, short.answer.phase], [true, 'done'], JSON.stringify(short.answer));
  assert.ok(!(short.answer.receipt.answers.find((a) => a.answer === 'accepted')?.left_s > 20), JSON.stringify(short.answer.receipt));
  const none = await quiet.done;
  assert.deepEqual([none.code, none.lines.filter((l) => l.kind === 'act-end')], [3, []], JSON.stringify(none.lines));

  // A5: the home's turn budget spent; an act's end is still handed.
  for (let k = 0; k < 60; k++) recordTurn(home, { at: Date.now() - k * 30_000, cause: 'wake', souls: [soul], charged: true });
  assert.equal(chargeTurn(home, { at: Date.now(), cause: 'a wake', souls: [soul] }, { soul }), null, 'the budget is spent');

  // A1: a listener attached: the long walk answers at once, running, with when it ends.
  const chat = listener('120s');
  await waiting(chat);
  const early = walkTo('the west chair');
  const a = early.answer;
  assert.ok(early.held_s < 2, `answered in ${early.held_s} s`);
  assert.deepEqual([a.ok, a.phase, a.stillRunning, a.end], [true, 'running', true, 'comes as an act-end line'], JSON.stringify(a));
  assert.ok(a.left_s > 20 && Date.parse(a.ends_by) > Date.now(), JSON.stringify(a));

  // A2: its end reaches that `next` as one act-end line, within 2 s of the world's answer, and `next` exits with it.
  const got = await chat.done;
  assert.equal(got.code, 0, JSON.stringify(got));
  const ends = got.lines.filter((l) => l.kind === 'act-end');
  assert.deepEqual(ends.map((l) => [l.sequence, l.for, l.phase]), [[a.sequence, null, 'done']], JSON.stringify(got.lines));
  const receipt = souls('receipt', String(a.sequence)).answer;
  const endedAt = Date.parse(receipt.receipt.answers.at(-1).at);
  assert.equal(receipt.receipt.answers.at(-1).answer, 'receipt', JSON.stringify(receipt));
  assert.ok(got.at - endedAt < 2000, `the line came ${got.at - endedAt} ms after the walk's end`);
  const walked_s = (endedAt - Date.parse(receipt.receipt.sentAt)) / 1000;
  console.log(`a walk of ${walked_s.toFixed(1)} s (told ${a.left_s} s left: the expected end, or the deadline from a world that gives none): the chat held ${early.held_s.toFixed(1)} s with a listener; ` +
    `${alone.held_s.toFixed(1)} s with none, as every walk was held before; the end line came ${got.at - endedAt} ms after the world's answer`);
});

test('soulsimulation/soulsimulation#8310: an act\'s end read after a newer act went says so, and the newest act\'s end does not', { timeout: 120_000 }, async () => {
  // A long walk sent with no wait, then a newer walk at once: the first one's end is read by a listener started after both.
  const first = souls('act', `walk:${named['the chair in the square']}`).answer;
  assert.equal(first.ok, true, JSON.stringify(first));
  const second = souls('act', `walk:${named['the square']}`).answer;
  assert.ok(second.ok === true && second.sequence > first.sequence, JSON.stringify(second));
  const ends = await waitFor(async () => {
    const r = await request(runtimeOf(home, soul).socket, { op: 'next', listener: 'w-8310', start: true, take: true, now: true, seconds: 0 }, 15_000);
    return (r.lines ?? []).some((l) => l.kind === 'act-end' && l.sequence === first.sequence) && r.lines;
  }, 60_000, 'the first walk\'s end');
  const end = ends.find((l) => l.kind === 'act-end' && l.sequence === first.sequence);
  assert.deepEqual(end.newer, { sequence: second.sequence, act: 'walk' }, JSON.stringify(end));
  assert.match(end.note, /was sent after this act: the Soul is not doing this now/);
  for (const l of ends.filter((x) => x.kind === 'act-end' && x.sequence === second.sequence)) assert.equal(l.newer, undefined, JSON.stringify(l));
});

test('soulsimulation/soulsimulation#11857: told to walk on in the command after the one it gets up by, it goes as soon as it stands', { timeout: 120_000 }, async () => {
  const chair = named['the west chair'], sat = souls('act', `sit:${chair}`, '--wait').answer;
  assert.equal(sat.phase, 'done', JSON.stringify(sat));
  const up = souls('act', 'rise'), on = souls('act', `walk:${named['the square']}`);
  assert.deepEqual([up.answer.ok, on.answer.ok, on.answer.sent], [true, true, true], JSON.stringify([up.answer, on.answer]));
  const end = souls('receipt', String(on.answer.sequence), '--wait').answer;
  assert.deepEqual([end.phase, end.receipt.answers[0].answer], ['done', 'accepted'], JSON.stringify(end));
  console.log(`up in one command, on in the next: the walk was held ${on.held_s.toFixed(1)} s and went the first time`);
});
