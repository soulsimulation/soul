// A Soul hears (Engine v2 C6, #3390): speech to it and near it reaches its agent. Three Souls on the real gateway
// (`gatewayd`, I1) and the world's end of it (`worldd gateway-link`, I4's world of lamps, three bodies 0.2 m apart),
// each driven through the thin command (`souls.mjs`). A says a sentence and B's `wait` returns it with its words; A
// whispers to C and C hears it, B never does; B's next brief shows what was said near it since its last turn; a
// reflex of B's fires on what it heard. Run from v2/ after
//   cargo build -p gatewayd -p worldd --locked, and replica's wasm-bindgen package in target/wasm-load/pkg.
// C6_REPORT=1 prints the lag of each sentence, for the PR.

import { beenHere } from '../../test/been-here.mjs';
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { readLog } from '../soul/digest.mjs';
import { soulDirOf } from '../memory/memory.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const GATEWAYD = process.env.GATEWAYD ?? join(v2, 'target/debug/gatewayd');
const WORLDD = process.env.WORLDD ?? join(v2, 'target/debug/worldd');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = join(here, '../cli/souls.mjs');
// `worldd gateway-link`'s world mints from scope 2b: the place, the room, then each body and its lamp.
const WORLD_SCOPE = '2b'.repeat(16);
const body = (k) => `${WORLD_SCOPE}-${2 + 2 * k}`;
const A = 's_c6a', B = 's_c6b', C = 's_c6c';
// The stream's lag (V1's A3 bound): a sentence said reaches a hearer's agent within it.
const LAG_MS = 2500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = realpathSync(mkdtempSync(join(tmpdir(), 'souls-c6-')));   // memory refuses a path through a link (macOS's /var)
const home = join(dir, '.souls');
const procs = [];
const seats = [A, B, C].map((soul, k) => ({ soul, grant: `soul-${body(k)}`, token: `soul-${body(k)}.${randomBytes(32).toString('hex')}` }));
const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };

function run(bin, args, ready) {
  const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; const m = ready.exec(out); if (m) ok(m); });
    p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (c) => fail(new Error(`${bin} ended (${c}): ${out}`)));
  });
}

async function waitFor(f, ms = 10_000) {
  const until = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v) return v;
    if (Date.now() > until) throw new Error('timed out');
    await sleep(20);
  }
}

/** The thin command, as a harness runs it. */
function souls(soul, ...args) {
  const r = spawnSync(process.execPath, [CLI, ...args, '--soul', soul], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  return JSON.parse(r.stdout);
}

/** The thin command run in the background (a `wait`): its answer, and when it was printed. */
function soulsLater(soul, ...args) {
  const p = spawn(process.execPath, [CLI, ...args, '--soul', soul], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((ok, fail) => {
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('exit', (c) => (c === 0 ? ok({ answer: JSON.parse(out), at: performance.now() }) : fail(new Error(out))));
  });
}

const heardIn = (answer) => (answer.events ?? []).filter((e) => e.kind === 'heard');

before(async () => {
  const world = join(dir, 'w.sock'), tokens = join(dir, 'tokens.txt');
  writeFileSync(tokens, seats.map((s) => `${s.grant} ${createHash('sha256').update(s.token).digest('hex')}\n`).join(''));
  procs.push(spawn(WORLDD, ['gateway-link', '--socket', world, '--lineage', randomBytes(16).toString('hex'), '--epoch', '1', '--rooms', '1', '--bodies', '3', '--items', '0'], { stdio: 'ignore' }));
  await waitFor(() => { try { return statSync(world).isSocket(); } catch { return false; } });
  const [, addr] = await run(GATEWAYD, ['--listen', '127.0.0.1:0', '--world', world, '--tokens', tokens, '--build', `1220${'ab'.repeat(32)}`], /listening (\S+)\n/);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: `ws://${addr}/v2/ws` } }, souls: { [A]: { name: 'Ada', world: 'local' } } })); // the one that speaks; B is named below, as its daemon runs
  const souls_ = Object.fromEntries(seats.map((s) => [s.soul, { local: { token: s.token } }]));
  beenHere(home, B);
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: souls_ }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const s of seats) souls(s.soul, 'status'); // the first command starts each daemon
  for (const s of seats) {
    await waitFor(async () => { const st = await request(runtimeOf(home, s.soul).socket, { op: 'status' }); return st.connected && !st.syncing; });
  }
  // Clear what the daemons noted while starting, so each wait below returns on what it heard.
  for (const s of seats) await request(runtimeOf(home, s.soul).socket, { op: 'read' });
});

after(async () => {
  for (const s of seats) await request(runtimeOf(home, s.soul).socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('C6 A2 A3: A says a sentence and B gets it with its words; a whisper from A to C never reaches B', async () => {
  // A2: a wake rule fires on what B hears (R9's matcher, the shared mechanism R13's wake rules use).
  const rule = { when: { event: 'souls:said' }, send: { verb: 'local:nod' }, expires: 60 };
  assert.equal((await request(runtimeOf(home, B).socket, { op: 'reflex', do: 'add', rule })).ok, true);

  // A3: A says; B's wait returns with the sentence, within the stream's lag.
  const said = 'the bread is still warm';
  const waitB = soulsLater(B, 'wait', '20');
  await sleep(300); // B's wait is waiting
  const t0 = performance.now();
  const say = souls(A, 'say', said);
  assert.equal(say.ok, true, JSON.stringify(say));
  const { answer: gotB, at } = await waitB;
  const lag = at - t0;
  const heardB = heardIn(gotB);
  assert.deepEqual(heardB.map((e) => [e.from, e.words, e.whisper]), [[body(0), said, false]], JSON.stringify(gotB));
  assert.ok(gotB.note, 'heard words are quoted as data');
  assert.ok(lag < LAG_MS, `B heard it ${Math.round(lag)} ms after it was said (bound ${LAG_MS} ms)`);
  assert.ok((gotB.changed.reflexes ?? []).some((f) => f.event === 'souls:said'), `B's reflex fired: ${JSON.stringify(gotB.changed)}`);
  if (process.env.C6_REPORT) console.log(`said -> B's wait: ${Math.round(lag)} ms`);

  // A whispers to C: C hears it with its words, B never does.
  const whispered = 'meet me by the lamp';
  const whisper = souls(A, 'whisper', body(2), whispered);
  assert.equal(whisper.ok, true, JSON.stringify(whisper));
  const heardC = [];
  await waitFor(async () => {
    heardC.push(...heardIn((await soulsLater(C, 'wait', '5')).answer));
    return heardC.some((e) => e.whisper);
  });
  assert.deepEqual(heardC.map((e) => [e.from, e.words, e.whisper]), [[body(0), said, false], [body(0), whispered, true]], JSON.stringify(heardC));

  // A2: A says again; B's next brief (look) shows what was said near it since its last turn, and not the whisper.
  const again = 'the lamp is lit';
  souls(A, 'say', again);
  // B's daemon has it once its stream brings it, however loaded the machine: B looks until it is there.
  const look = await waitFor(() => { const l = souls(B, 'look'); return l.heard?.length ? l : null; });
  assert.deepEqual(look.heard?.map((h) => h.words), [again], JSON.stringify(look));
  assert.ok(look.note, 'quoted as data');
  // Nothing B was given, by wait, look or read, ever holds the whisper.
  const rest = await request(runtimeOf(home, B).socket, { op: 'read' });
  for (const answer of [gotB, look, rest]) assert.ok(!JSON.stringify(answer).includes(whispered), `B never hears the whisper: ${JSON.stringify(answer)}`);
});

// K56 (souls#6208): the world names a line by its speaker's body. A's own line came back to A as heard from A, woke
// its wait and went to its memory as heard. A is not woken by its own line and keeps it as said; B hears it and wakes.
test('A says a line and is not woken by it; B hears it and is woken; A\'s memory keeps it as said', async () => {
  await request(runtimeOf(home, A).socket, { op: 'read' });
  await request(runtimeOf(home, B).socket, { op: 'read' });
  const said = 'the kettle is on';
  // B's wait ends for whatever is new to it, a late answer to the test before too: it waits again until it hears.
  const hears = async (more = 5) => { const got = await soulsLater(B, 'wait', '20'); return heardIn(got.answer).length || got.answer.timedOut || !got.answer.ok || !more ? got : hears(more - 1); };
  const waitA = soulsLater(A, 'wait', '4'), waitB = hears();
  await sleep(300); // both waits are waiting
  assert.equal(souls(A, 'say', said).ok, true);
  const [{ answer: gotA }, { answer: gotB }] = await Promise.all([waitA, waitB]);
  assert.deepEqual(heardIn(gotB).map((e) => [e.from, e.words]), [[body(0), said]], JSON.stringify(gotB));
  assert.deepEqual(heardIn(gotA), [], `A is not woken by its own line: ${JSON.stringify(gotA)}`);
  assert.ok(!JSON.stringify(gotA).includes(said), `A is given nothing of its own line as heard: ${JSON.stringify(gotA)}`);
  // A's daemon keeps the line once its own stream brings it back, which can be after the waits answered.
  const mine = () => { try { return readLog(soulDirOf(home, A)).map((r) => r.value).filter((v) => v.text === said); } catch { return []; } };
  const lines = await waitFor(() => (mine().length ? mine() : null)).catch(() => mine());
  const all = () => { try { return readLog(soulDirOf(home, A)).map((r) => [r.value.type, r.value.text ?? r.value.act ?? null]); } catch (e) { return String(e.message); } };
  assert.deepEqual(lines.map((v) => v.type), ['told'], JSON.stringify({ lines, all: all(), heardA: heardIn(gotA) }));
});

// soulsimulation/soulsimulation#8730: the daemon opened its memory without the Soul's name, so a line that asked it to come
// by name was never kept as an invitation. Named here while its daemon runs, as `profile name` names one.
test('A asks B to come by name: B\'s memory keeps the invitation, as A\'s words, and B\'s next look has it', async () => {
  const file = join(home, 'config.json'), config = JSON.parse(readFileSync(file, 'utf8'));
  writeFileSync(file, JSON.stringify({ ...config, souls: { ...config.souls, [B]: { ...config.souls?.[B], name: 'Wren' } } }));
  const asked = 'Wren, come mend the net with me', quoting = 'she sang of a wren by the pier';
  for (const line of [quoting, asked]) assert.equal(souls(A, 'say', line).ok, true);
  const log = () => { try { return readLog(soulDirOf(home, B)).map((r) => r.value); } catch { return []; } };
  // The line is written first and the invitation after it, each its own record: wait for the last. Without one, the
  // assertion below says what was kept.
  await waitFor(() => log().some((v) => v.type === 'engagement' && v.what === asked)).catch(() => {});
  assert.deepEqual(log().filter((v) => v.type === 'engagement').map((v) => [v.kind, v.personIds, v.what]), [['invited', [body(0)], asked]]);
  assert.deepEqual(log().filter((v) => [asked, quoting].includes(v.text)).map((v) => [v.type, v.personId, v.untrusted]), [['speech', body(0), true], ['speech', body(0), true]]);
  const { memory } = souls(B, 'look');
  assert.ok(memory?.includes(`invited me: "${asked}"`), memory);
});

test('#8719: a line said to a named Soul beside this one is never called unheard, and an older world\'s answer stays as it was', async () => {
  const t0 = performance.now();
  const say = souls(A, 'say', '--to', body(1), 'is the lamp yours?');
  assert.deepEqual([say.ok, say.sent, say.to?.id], [true, true, body(1)], JSON.stringify(say));
  // true where the world says who heard; a world from before that says nothing, and neither does the answer
  assert.ok(say.to.heard === true || !('heard' in say.to), JSON.stringify(say.to));
  assert.ok(!('note' in say.to), JSON.stringify(say.to));
  if (process.env.C6_REPORT) console.log(`say --to: ${JSON.stringify(say.to)} in ${Math.round(performance.now() - t0)} ms`);
});

test('#8719: a line said to what is no body, a lamp or an id of nothing, is still said, and nothing is claimed of it', async () => {
  for (const [id, words] of [[`${WORLD_SCOPE}-3`, 'hello, lamp'], [`${WORLD_SCOPE}-999999`, 'hello, whoever you are']]) {
    const say = souls(A, 'say', '--to', id, words);
    assert.deepEqual([say.ok, say.sent, 'heard' in say.to, 'note' in say.to], [true, true, false, false], JSON.stringify(say));
    await waitFor(() => (souls(B, 'events').events ?? []).some((e) => e.kind === 'heard' && String(e.words ?? '').endsWith(words)));
  }
});
