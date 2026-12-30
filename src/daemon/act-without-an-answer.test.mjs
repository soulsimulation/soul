// #851: an act the world was silent about, or whose answer was lost, is asked after under its own number, and its Soul is
// told for certain whether it was done. The thin command, a real client process, and a stand-in gateway before a world
// that counts what was paid: a Soul that does as it is told pays once.
import { strict as assert } from 'node:assert';
import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TEST_HOME } from '../../test/home.mjs';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { decode } from '../brief/copy.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { actAsks, ASKED_AGAIN, ASKED_AT_ONCE, notAskedSaid, notKnownSaid, REPLAYED_WITHIN, SAID_WITHIN, underWay } from './act-asks.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
const at = (n) => [SCOPE, n], map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const STALL = `${HEX}-2`, PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;

/** A ground with a stall (2) and this Soul's body (4). */
function town() {
  const records = new Map();
  const put = (n, kind, parent, children = [], links = []) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), [5, map({ 1: 1 })], [6, new Map()], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const kept = [put(2, 'town:stall', 1), put(4, 'souls:body', 1, [], [[1, map({ 1: 'souls:body-of', 2: [at(4), at(90)] })]])];
  return { version: 1, root: Uint8Array.from(put(1, 'eden:ground', null, kept)), records };
}

/**
 * The world and its gateway: `paid` is how often it was paid, and it answers a number once and for all, as an engine does.
 * `how(n)` says what becomes of the pay sent under `n`: `done` (done, and the answer lost: the gateway's own bare word),
 * `refused` (as `done`, but the world refused it), `lost` (it never came), `slow` (done `slow.ms` later), `quiet` (the
 * world answers nothing, not the question either). `old`: a gateway that knows no question under a used number.
 * `replays`: an act the world says at once, as a client signs in, that it is too old to answer again.
 * `ends`: an act the world says twice that it has done, as soon as it is asked about both this one and the next, which it
 * refuses after that; `late`: the gateway's own bare word for the first one comes before.
 * `brings()`: the acts the world says it has done, each once, at every sign-in, asked or not.
 * `tells`: the newest number the gateway says it sent for this Soul, as the client signs in.
 * `past`: the newest number the world has answered of this Soul's before; at or below it, it keeps no answer any more.
 */
function world(roots, how, { old = false, past = 0, tells, replays, brings, ends, late: lateFirst } = {}) {
  if (tells) roots.tells = tells;
  const w = { paid: 0, asked: [], slow: { ms: 700 } }, answers = new Map(), open = new Map();
  const say = (bytes) => { try { roots.push(bytes); } catch { /* the socket is gone: the answer is lost */ } };
  const frame = (a) => encode(new Map([[1, [new Uint8Array(16), at(1), 1, roots.now.version]], [2, map(a)]]));
  const done = (actor, n) => { w.paid++; return frame({ 1: actor, 2: n, 3: 1, 4: at(1000 + n), 5: [] }); };
  const refusal = (actor, n, reason, words) => ({ 1: actor, 2: n, 3: 2, 4: reason, 5: [new Uint8Array(16), at(1), 1, 1], ...(words ? { 8: Buffer.from(words) } : {}) });
  const no = (...x) => frame(refusal(...x)), own = (...x) => encode(new Map([[2, map(refusal(...x))]])); // a gateway's own has no version (engine `gatewayd/src/socket.rs`)
  if (lateFirst) roots.signedIn = () => say(own(at(90), ends, 'act.timed-out'));
  if (brings) roots.signedIn = () => { for (const n of brings()) say(done(at(90), n)); };
  if (replays) roots.signedIn = () => say(no(at(90), replays, 'intent.stale-seq'));
  roots.sent = { push(bytes) {
    const m = decode(bytes);
    if (!m.has(2) || !m.has(5)) return;
    const actor = m.get(1), verb = m.get(2), n = Number(m.get(5)), late = () => say(own(actor, n, 'act.timed-out'));
    if (verb === 'souls:cancel' && Number(m.get(10)) === n) {
      w.asked.push(n);
      if (ends) {
        if (w.asked.includes(ends) && w.asked.includes(ends + 1) && w.paid === 0) for (const a of [done(actor, ends), done(actor, ends), no(actor, ends + 1, 'coins.too-few')]) say(a);
        return;
      }
      if (old) return say(own(actor, n, 'intent.seq-in-use'));
      if (how(n) === 'quiet') return;
      if (open.has(n)) return open.get(n).push(say);
      if (!answers.has(n)) answers.set(n, no(actor, n, 'order-not-open'));
      return say(answers.get(n));
    }
    if (verb !== 'town:pay') return;
    if (answers.has(n)) return say(answers.get(n));
    if (n <= past) return say(no(actor, n, 'intent.stale-seq'));
    const what = how(n);
    if (what === 'fine') { answers.set(n, done(actor, n)); return say(answers.get(n)); }
    if (what === 'done' || what === 'quiet') answers.set(n, done(actor, n));
    if (what === 'refused') answers.set(n, no(actor, n, 'coins.too-few', 'it costs 3 coins, and you have 1'));
    if (what === 'slow') {
      open.set(n, []);
      setTimeout(() => { const a = done(actor, n), to = open.get(n); open.delete(n); answers.set(n, a); for (const f of to) f(a); }, w.slow.ms);
    }
    if (what === 'cut') { answers.set(n, done(actor, n)); return roots.cut(); }
    setTimeout(late, 50);
  } };
  return w;
}

/** Wren's client in that town. `souls(...)` is the command her agent runs; `pays()` is that agent: it pays, and pays again
 *  whenever it is told that nothing was done. → what it was told, the last last. */
async function wren(t, how, o) {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: town() }, w = world(roots, how, o), port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '851-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  if (o?.notes) writeFileSync(rt.state, JSON.stringify(o.notes));
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' };
  const ask = (op, q = {}) => request(rt.socket, { op, ...q }, 30_000), out = openSync(rt.log, 'a', 0o600);
  let child, gone;
  const start = () => {
    child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env });
    gone = new Promise((ok) => child.on('exit', ok));
  };
  start();
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; closeSync(out); await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 30_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  const ready = () => until('the stall in the copy', async () => JSON.stringify(await ask('look', { fresh: true })).includes(STALL));
  await ready();
  const again = async () => { await ask('stop'); await gone; start(); await ready(); };
  const souls = (...args) => new Promise((ok) => execFile(process.execPath, [fileURLToPath(new URL('../cli/souls.mjs', import.meta.url)), ...args], { env }, (_, stdout) => ok(JSON.parse(stdout.trim().split('\n').at(-1)))));
  const pay = () => souls('act', `town:pay:${STALL}`, '--wait');
  /** As an agent does: refused, it pays again; told that it is done, or not to send it again, it does not. */
  const pays = async (most = 3) => {
    const told = [];
    while (told.length < most) {
      const a = await pay();
      told.push(a);
      if (a.phase !== 'refused') break;
    }
    return told;
  };
  return { w, souls, pay, pays, ask, until, again };
}

/** The first pay goes `what`'s way, the ones after it are done and answered. */
const first = (what) => { let one; return (n) => (n === (one ??= n) ? what : 'fine'); };
const said = (told) => JSON.stringify(told.map((a) => [a.phase, a.code, a.detail]));

for (const [what, why] of [['done', 'its answer is lost'], ['slow', 'it takes longer than the gateway waits'], ['cut', 'the connection drops before its answer']]) {
  test(`the world does an act, and ${why}: the Soul is told that it is done, and pays once`, async (t) => {
    const c = await wren(t, first(what)), told = await c.pays();
    assert.equal(c.w.paid, 1, `paid ${c.w.paid} times; told ${said(told)}`);
    assert.deepEqual([told.length, told[0].phase, told[0].ok], [1, 'done', true], said(told));
    assert.equal(new Set(c.w.asked).size, 1, 'asked under its own number');
    assert.deepEqual((await c.ask('status')).unanswered, []);
  });
}

// soulsimulation/soulsimulation#11824: the gateway tells no newest number here, as after a restart of its own.
test('a home with no notes of a Soul that has acted before: its first act is done', async (t) => {
  const c = await wren(t, () => 'fine', { past: 5000 }), told = await c.pays(1);
  assert.deepEqual(told.map((a) => [a.phase, a.code]), [['done', undefined]], said(told));
  assert.equal(c.w.paid, 1);
});

test('a home with no notes, told a low number at sign-in (the gateway had started again and was sent a few too old since): its first act is done, and the next', async (t) => {
  const c = await wren(t, () => 'fine', { past: 5000, tells: 3 }), told = [...await c.pays(1), ...await c.pays(1)];
  assert.deepEqual(told.map((a) => [a.phase, a.code]), [['done', undefined], ['done', undefined]], said(told));
  assert.equal(c.w.paid, 2);
});

test('the same after a start that sent nothing: a told number is no act of its own', async (t) => {
  const c = await wren(t, () => 'fine', { past: 5000, tells: 3 });
  await c.again();
  const [a] = await c.pays(1);
  assert.deepEqual([a.phase, a.code, c.w.paid], ['done', undefined, 1], said([a]));
});

const byClock = () => Math.floor(Date.now() / 1000);
for (const [what, past, most] of [['by the clock', () => byClock(), 2], ['a day ahead of this one\'s clock', () => byClock() + 86_400, 3], ['a step ahead', () => byClock() + 1e9, 3]]) {
  test(`notes older than what another computer numbered since, ${what}: an act is refused in plain words, and soon one is done`, async (t) => {
    const c = await wren(t, () => 'fine', { past: past(), notes: { cursor: null, sequence: 500, sent: 500, unanswered: [] } }), told = [];
    while (told.length < most && told.at(-1)?.phase !== 'done') {
      if (told.length) await new Promise((ok) => setTimeout(ok, 1100)); // an agent takes its time: the clock goes on
      told.push(...await c.pays(1));
    }
    assert.equal(told.at(-1).phase, 'done', said(told));
    assert.ok(told.slice(0, -1).every((a) => a.code === 'intent.stale-seq' && /was not done.*Send it again/.test(a.detail)), said(told));
    assert.equal(c.w.paid, 1);
    const sent = (await c.ask('status')).sequence;
    await c.again();
    assert.equal((await c.pays(1))[0].phase, 'done', 'after a restart too');
    assert.ok((await c.ask('status')).sequence > sent);
  });
}

test('the world keeps an old act\'s answer no longer and says so to a client that has just started: never "not done"', async (t) => {
  const c = await wren(t, () => 'fine', { replays: 507, notes: { cursor: null, sequence: 520, sent: 520, unanswered: [507] } });
  const heard = await c.until('its end', async () => (await c.ask('events', { since: 0 })).events.find((e) => e.sequence === 507));
  assert.deepEqual([heard.reason, /not done/.test(heard.detail)], ['act.not-known', false], JSON.stringify(heard));
  assert.equal((await c.pay()).phase, 'done');
  assert.equal((await c.ask('status')).sequence, 521, 'and it numbers on as before');
});

// Another computer played this Soul meanwhile, so its acts 41 and 42 went to the world as 42 and 43.
for (const late of [false, true]) {
  test(`the end of a renumbered act comes twice${late ? ", after the gateway's word that it is late" : ''}: the act that has its number is not told of it`, async (t) => {
    const c = await wren(t, () => 'fine', { ends: 42, late, notes: { cursor: null, sequence: 43, sent: 43, unanswered: [41, 42], alias: { 42: 41, 43: 42 }, foreign: [[41, 41]] } });
    const heard = await c.until('both ends', async () => { const e = (await c.ask('events', { since: 0 })).events.filter((x) => x.sequence === 41 || x.sequence === 42); return e.some((x) => x.reason === 'coins.too-few') && e; });
    assert.deepEqual(heard.map((x) => [x.sequence, x.answer, x.reason]), [[41, 1, undefined], [42, 2, 'coins.too-few']], JSON.stringify(heard));
    assert.deepEqual((await c.ask('status')).unanswered, []);
  });
}

// Of the numbers that are not its own a client keeps 64 spans. Here 42, under which its act 41 went, has fallen out of them.
test('an end the world says once more long after is not that of the act that has its number, and that act is still asked about', async (t) => {
  const c = await wren(t, () => 'lost', { brings: () => [42], notes: { cursor: null, sequence: 43, sent: 43, unanswered: [42], alias: { 43: 42 }, foreign: [[41, 41]] } });
  const heard = await c.until('the end of 42', async () => (await c.ask('events', { since: 0 })).events.find((x) => x.sequence === 42));
  assert.deepEqual([heard.answer, heard.reason, c.w.asked], [2, 'act.not-done', [43]], JSON.stringify(heard));
  assert.deepEqual((await c.ask('status')).unanswered, []);
});

test('two acts of its own, the number of one the one the other went under: each is told its own end, also after a restart, and so is the next', async (t) => {
  let brought = [];
  const c = await wren(t, (n) => (n <= 43 ? 'quiet' : 'fine'), { brings: () => brought, notes: { cursor: null, sequence: 43, sent: 43, unanswered: [41, 42], alias: { 42: 41, 43: 42 }, foreign: [[41, 41]] } });
  assert.deepEqual((await c.ask('status')).unanswered, [41, 42]);
  brought = [42, 43];
  await c.again();
  const heard = await c.until('both ends', async () => { const e = (await c.ask('events', { since: 0 })).events.filter((x) => x.sequence === 41 || x.sequence === 42); return e.length > 1 && e; });
  assert.deepEqual(heard.map((x) => [x.sequence, x.answer]), [[41, 1], [42, 1]], JSON.stringify(heard));
  const next = await c.pay();
  assert.deepEqual([next.phase, next.sequence], ['done', 44], JSON.stringify(next));
  brought = [];
  await c.again();
  assert.equal((await c.pay()).phase, 'done', 'and after another restart');
  assert.deepEqual((await c.ask('status')).unanswered, []);
});

test('an act that never came is said not to be done, and only then is it done again', async (t) => {
  const c = await wren(t, first('lost')), told = await c.pays();
  assert.deepEqual(told.map((a) => [a.phase, a.code]), [['refused', 'act.not-done'], ['done', undefined]], said(told));
  assert.match(told[0].detail, /nothing of it was done, and it can't come any more/);
  assert.equal(c.w.paid, 1);
});

test('an act the world refused, its answer lost: the world\'s own refusal', async (t) => {
  const c = await wren(t, () => 'refused'), [a] = await c.pays(1);
  assert.deepEqual([a.phase, a.code, a.detail, c.w.paid], ['refused', 'coins.too-few', 'it costs 3 coins, and you have 1', 0], said([a]));
});

test('a world that stays silent: not known yet, not to be sent again, and `receipt` asks until the world has said', async (t) => {
  let what = 'quiet';
  const c = await wren(t, () => what), told = await c.pays(), [a] = told;
  assert.deepEqual([told.length, a.ok, a.phase, a.code, a.try], [1, false, 'not-known', 'act.unanswered', { command: `receipt ${a.sequence}` }], said(told));
  assert.match(a.detail, /not known yet whether it was done.*Don't send it again/);
  assert.match((await c.souls('receipt', String(a.sequence))).receipt.not_known, /not known yet/);
  what = 'done';
  const r = (await c.souls('receipt', String(a.sequence))).receipt;
  assert.deepEqual([r.answers.at(-1).answer, r.not_known, c.w.paid], ['receipt', undefined, 1]);
});

test('a gateway that knows no such question: not known, never "not done", and no second pay', async (t) => {
  const c = await wren(t, first('done'), { old: true }), told = await c.pays(), [a] = told;
  assert.deepEqual([told.length, a.phase, a.code, c.w.paid], [1, 'not-known', 'act.unanswered', 1], said(told));
  const b = await c.souls('receipt', String(a.sequence), '--wait');
  assert.deepEqual([b.phase, b.code, b.ok], ['not-known', 'act.not-known', false], JSON.stringify(b));
  assert.match(b.detail, /can't be asked what became of it\. It may be done/);
});

test('a client started again asks after an act it had no answer for', async (t) => {
  let what = 'quiet';
  const c = await wren(t, () => what), { sequence } = await c.souls('act', `town:pay:${STALL}`);
  await c.until('paid', () => c.w.paid === 1);
  await c.again();
  what = 'done';
  const r = (await c.souls('receipt', String(sequence))).receipt;
  assert.deepEqual([r?.answers.at(-1).answer, c.w.paid], ['receipt', 1]);
});

/** The asking alone, by a clock of the test's: `said`: what the daemon is told, in order. */
function asking() {
  const said = [], timers = new Map();
  let k = 0;
  const a = actAsks({ ask: (s) => { said.push(`ask ${s}`); return a.up; }, cancels: (s) => s === 9, going: (s) => s === a.walk, never: (s) => said.push(`never ${s}`), lost: (s, why) => said.push(`lost ${s} ${why}`), open: (s) => said.push(`open ${s}`),
    later: (f, ms, s) => { timers.set(++k, [f, ms, s]); return k; }, stop: (t) => timers.delete(t) });
  return Object.assign(a, { up: true, said, tick(ms) { for (const [t, [f, at, s]] of [...timers]) if (at === ms) { timers.delete(t); f(s); } } });
}
const LATE = { kind: 2, reason: 'act.timed-out', version: null }, no = (reason) => ({ kind: 2, reason, version: '07' });

test('what is no word of the act\'s is asked about, and the world\'s own end is not', () => {
  const a = asking();
  assert.equal(a.read(1, { ...LATE, version: '07' }), false, 'the world itself ended it for its time');
  assert.equal(a.read(1, no('world.restarting')), false, 'refused before it was sent');
  assert.deepEqual(a.said, []);
  assert.equal(a.read(1, LATE), true);
  assert.equal(a.read(1, { kind: 3, version: '07' }), false, 'under way: the daemon writes it down');
  assert.equal(a.read(1, { kind: 1, version: '08' }), false, 'and its end, which comes later');
  assert.deepEqual(a.said, ['ask 1']);
  // its own answer comes while the question is out: the question's is the same end once more
  a.read(2, LATE);
  assert.deepEqual([a.read(2, { kind: 1, version: '08' }), a.read(2, { kind: 1, version: '08' })], [false, true]);
});

test('an act that may be done in part is never said not to be done', () => {
  const a = asking();
  for (const [s, reason] of [[3, 'intent-key-reused'], [4, 'intent.stale-seq']]) {
    a.read(s, LATE);
    assert.equal(a.read(s, no(reason)), true);
    assert.equal(a.said.at(-1), `lost ${s} ${reason}`);
    assert.match(notKnownSaid(reason), /It may be done, or done in part: look/);
  }
  a.read(9, LATE);
  assert.equal(a.read(9, no('order-not-open')), false, 'a cancel\'s own refusal');
  assert.ok(!a.said.some((x) => x.startsWith('never')));
});

test('a walk under way when the connection drops goes on: never "not known" while its time is not over, and its own end is told', () => {
  for (const [reason, gateway] of [['intent.under-way', 'which waits for its answer'], ['intent.seq-in-use', 'from before the question']]) {
    const a = Object.assign(asking(), { walk: 7 });
    a.back([7], () => true);
    a.tick(REPLAYED_WITHIN);
    for (let k = 0; k < 4; k++) { a.read(7, { kind: 2, reason, version: null }); a.tick(ASKED_AGAIN); }
    a.gone();
    assert.ok(a.said.every((x) => x === 'ask 7'), `a gateway ${gateway}: ${a.said}`);
    assert.equal(a.read(7, { kind: 1, version: '08' }), false, 'its own end');
  }
  // its time over, a gateway from before the question: not known, and the answer that comes after all is not kept back
  const b = asking();
  b.read(8, LATE);
  b.read(8, no('intent.seq-in-use'));
  b.tick(ASKED_AGAIN);
  b.read(8, no('intent.seq-in-use'));
  assert.equal(b.said.at(-1), 'lost 8 intent.seq-in-use');
  assert.equal(b.read(8, { kind: 1, version: '08' }), false);
  const r = (answer, ends) => ({ answers: [{ answer, ends_by: new Date(ends).toISOString() }] });
  assert.deepEqual([underWay(r('accepted', 60_000), 0), underWay(r('accepted', 0), SAID_WITHIN), underWay(r('receipt', 60_000), 0), underWay({ answers: [] }, 0), underWay(undefined, 0)], [true, false, false, false, false]);
});

test('not known yet: asked again after a while, and at the next sign-in', () => {
  const a = asking();
  a.read(5, LATE);
  a.tick(SAID_WITHIN);
  assert.deepEqual(a.said, ['ask 5', 'open 5']);
  a.tick(ASKED_AGAIN);
  a.read(5, no('intent.under-way'));
  assert.deepEqual(a.said.slice(2), ['ask 5', 'open 5'], 'the gateway waits for its answer still');
  a.gone();
  a.back([5, 6, 7], (s) => s !== 7);
  a.tick(REPLAYED_WITHIN);
  assert.deepEqual(a.said.slice(4), ['ask 5', 'ask 6'], 'not the one answered meanwhile');
  a.read(6, no('order-not-open'));
  assert.equal(a.said.at(-1), 'never 6');
  // three hundred acts lost in one long cut: the newest are asked about, not all of them at once
  const b = asking();
  const older = b.back(Array.from({ length: 300 }, (_, i) => i + 10), () => true);
  b.tick(REPLAYED_WITHIN);
  assert.deepEqual([b.said.length, b.said[0], b.said.at(-1)], [ASKED_AT_ONCE, 'ask 294', 'ask 309']);
  assert.match(notAskedSaid(older), /^284 older acts of yours have no answer, and the world was not asked about them \(numbers 10 to 293\): `receipt <n>` asks it about one$/);
});
