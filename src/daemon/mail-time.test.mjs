// soulsimulation/soulsimulation#9976: an owner's message nobody read within its 15 minutes is let go by the client too, by
// the directory's time. First the rule alone, on clocks the test moves; then a real client process, a stand-in gateway.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';
import { GIVEN_WITHIN_MS, IN_HAND_MS, MailTime, OPEN_MOST_S } from './mail-time.mjs';

const T0 = 1_900_000_000; // the directory's clock, far from this machine's: nothing may be read off the difference

/** A `MailTime` on two clocks: `run(s)` passes time on both, `jump(s)` on this machine's own clock alone. */
function clocks() {
  let steady = 5000, wall = 1_000_000;
  const mail = new MailTime({ steady: () => steady, wall: () => wall });
  mail.signedIn();
  return { mail, run: (s) => { steady += s * 1000; wall += s * 1000; }, jump: (s) => { wall += s * 1000; } };
}

test('open until its 15 minutes are over, by the time run here since it came', () => {
  const { mail, run } = clocks();
  mail.given('m_1', T0); run(OPEN_MOST_S - 1);
  assert.equal(mail.over('m_1'), false); run(1);
  assert.equal(mail.over('m_1'), true);
  mail.given('m_2', undefined); run(9999);
  assert.equal(mail.over('m_2'), false, 'no time told: kept');
});

test('a newer message tells how late it is at the directory: one put 15 minutes before it is over, one a second younger is not', () => {
  const { mail } = clocks();
  mail.given('m_1', T0); mail.given('m_2', T0 + 1); mail.given('m_3', T0 + OPEN_MOST_S);
  assert.deepEqual(['m_1', 'm_2', 'm_3'].map((id) => mail.over(id)), [true, false, false]);
});

test('this machine\'s clock set forward lets nothing go, also after a new sign-in that gives the message again', () => {
  const { mail, run, jump } = clocks();
  mail.given('m_1', T0); jump(40 * 60);
  assert.equal(mail.over('m_1'), false, 'the clock alone');
  mail.signedIn(); mail.given('m_1', T0); run(60);
  assert.equal(mail.over('m_1'), false, 'the gateway gave it again: open');
});

test('a machine that slept: over once a new sign-in has not given it, and not before the gateway had time to', () => {
  const { mail, run, jump } = clocks();
  mail.given('m_1', T0); jump(40 * 60); mail.signedIn();
  run(GIVEN_WITHIN_MS / 1000 - 1); assert.equal(mail.over('m_1'), false); run(1);
  assert.equal(mail.over('m_1'), true);
  const b = clocks(); // a short break: not given again yet, and its time is not over by any clock
  b.mail.given('m_1', T0); b.mail.signedIn(); b.run(60);
  assert.equal(b.mail.over('m_1'), false);
});

test('late: a message\'s 15 minutes are over by its own time, given here or not; one with no time never is', () => {
  const { mail, run } = clocks();
  assert.equal(mail.late(T0), false, 'nothing heard yet');
  mail.given('m_1', T0); run(OPEN_MOST_S - 1);
  assert.equal(mail.late(T0), false); run(1);
  assert.deepEqual([mail.late(T0), mail.late(T0 + 1), mail.late(undefined)], [true, false, false]);
});

test('one in an agent\'s hand is kept for its turn, and is not handed once more after it', () => {
  const { mail, run } = clocks();
  mail.given('m_1', T0); run(OPEN_MOST_S - 10); mail.handed('m_1'); run(IN_HAND_MS / 1000 - 1);
  assert.equal(mail.over('m_1'), false); run(1);
  assert.equal(mail.over('m_1'), true);
});

test('one given again long after its time by this reckoning: the reckoning was wrong, and starts again from it', () => {
  const { mail, run } = clocks();
  mail.given('m_0', T0 + 7200); // the directory's clock was two hours ahead, and was put right
  mail.given('m_1', T0); run(OPEN_MOST_S - 1);
  assert.equal(mail.over('m_1'), false); run(1);
  assert.equal(mail.over('m_1'), true);
});

/** Put before the client's own code: its clocks, moved by what the file `CLOCKS` says (`{ wall, steady }`, ms). */
const MOVED = `data:text/javascript,${encodeURIComponent(`import { readFileSync } from 'node:fs';
let by = { wall: 0, steady: 0 };
setInterval(() => { try { by = JSON.parse(readFileSync(process.env.CLOCKS, 'utf8')); } catch {} }, 20).unref();
const now = Date.now, steady = performance.now.bind(performance);
Date.now = () => now() + by.wall; performance.now = () => steady() + by.steady;
const later = setTimeout; // QUICK: the waits of 1, 2, 4 ... 32 s before a refused close goes again, twenty times shorter
if (process.env.QUICK) globalThis.setTimeout = (f, ms, ...a) => later(f, [1000, 2000, 4000, 8000, 16000, 32000].includes(ms) ? ms / 20 : ms, ...a);`)}`;

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;

/** A client of Wren's in the least world (a ground), signed in. `put(id, at)`: the gateway gives a message. */
async function client(t, env = {}) {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const ground = encode(new Map([[1, [SCOPE, 1]], [2, 'eden:ground'], [5, new Map([[1, 1]])], [6, new Map()], [7, new Map([[2, [0, 0, 0]]])], [10, []]]));
  const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(ground).digest()]);
  const roots = { now: { version: 1, root: Uint8Array.from(hash), records: new Map([[hash.toString('hex'), ground]]) }, told: [] }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '9976-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  const url = `127.0.0.1:${port}/`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://${url}`, gateway: `ws://${url}` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  const ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000), logText = () => readFileSync(rt.log, 'utf8');
  const until = async (what, f) => {
    for (const end = Date.now() + 15_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${logText().slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const start = async () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, ['--import', MOVED, fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake', ...env, CLOCKS: join(root, 'clocks.json') } });
    closeSync(out); gone = new Promise((ok) => child.on('exit', ok));
    await until('signed in', async () => (await ask('status')).connected);
  };
  await start();
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  let given = 0;
  const clocksTo = (by) => writeFileSync(join(root, 'clocks.json'), JSON.stringify(by));
  return { ask, until, roots, logText, clocksTo, state: () => readFileSync(rt.state, 'utf8'), again: async () => { await ask('stop'); await gone; await start(); },
    put: async (id, at) => { roots.tell({ mail: { id, text: `words of ${id}`, at } }); given++; await until(`given ${id}`, () => logText().split(/message m_\w+$/m).length > given); },
    /** The lines the next read hands that tell of messages let go. */
    over: async () => (await ask('next', { listener: 'l_1', start: true, take: true, now: true, seconds: 0 })).lines.filter((l) => l.kind === 'mail-over'),
    /** The messages the next read hands, by each way in. */
    next: async () => (await ask('next', { listener: 'l_1', start: true, take: true, now: true, seconds: 0 })).lines.filter((l) => l.kind === 'mail').map((l) => l.id),
    open: async () => (await ask('pending', { within: 0, list: true })).open.map((m) => m.id) };
}
const reads = (c) => c.roots.told.filter((f) => f.read).map((f) => f.read.id);

test('an owner who sends it again is heard once: the old one is let go, said in the log, never told as read', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await c.put('m_2', T0 + 60);
  await c.put('m_3', T0 + OPEN_MOST_S); // the same words again, 15 minutes after the first
  assert.deepEqual(await c.next(), ['m_2', 'm_3'], 'a minute younger: still open');
  const got = await c.ask('listen', { seconds: 0 });
  assert.deepEqual(got.mail.map((m) => m.id), ['m_2', 'm_3'], 'nor by another way in');
  assert.ok(!(await c.ask('wait', { seconds: 0 })).events.some((e) => e.id === 'm_1'));
  assert.deepEqual((await c.ask('away', { do: 'snapshot' })).pending.filter((p) => p.kind === 'message').map((p) => p.id), ['m_2', 'm_3'], 'the home\'s page of open messages');
  assert.match(c.logText(), /message m_1 let go: nobody read it within 15 minutes/);
  assert.doesNotMatch(c.logText(), /words of/);
  const late = await c.ask('ack', { id: 'm_1', reply: 'here' });
  assert.deepEqual([late.ok, late.code, late.closed], [false, 'mail-closed', 'expired']);
  assert.match(late.detail, /15 minutes/);
  assert.ok(!reads(c).includes('m_1'), JSON.stringify(c.roots.told));
});

test('one let go that the gateway gives again is open again, and can be answered', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await c.put('m_2', T0 + OPEN_MOST_S + 60);
  assert.deepEqual(await c.open(), ['m_2']);
  await c.put('m_1', T0); // open at the directory after all
  await new Promise((ok) => setTimeout(ok, 2500)); // over the next beats too
  assert.deepEqual(await c.open(), ['m_2', 'm_1']);
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'here', close: 'done' })).ok, true);
});

test('a clock set 40 minutes on and a new connection: one the gateway gives again at once is kept', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  c.clocksTo({ wall: 40 * 60_000, steady: 0 });
  // as the gateway gives it: at once, before the client's first sync is answered
  c.roots.signedIn = () => c.roots.tell({ mail: { id: 'm_1', text: 'words of m_1', at: T0 } });
  c.roots.cut();
  await c.until('signed in anew', async () => c.logText().split('signed in: ').length > 2 && (await c.ask('status')).connected);
  c.clocksTo({ wall: 40 * 60_000, steady: 11_000 }); // past the time the gateway has to give it
  await new Promise((ok) => setTimeout(ok, 2500)); // two beats
  assert.deepEqual((await c.ask('listen', { seconds: 0 })).mail.map((m) => m.id), ['m_1'], c.logText().slice(-800));
  assert.doesNotMatch(c.logText(), /let go/);
});

test('a computer that slept 40 minutes: one the gateway does not give at the new sign-in is let go', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  c.clocksTo({ wall: 40 * 60_000, steady: 0 });
  c.roots.cut();
  await c.until('signed in anew', async () => c.logText().split('signed in: ').length > 2 && (await c.ask('status')).connected);
  c.clocksTo({ wall: 40 * 60_000, steady: 11_000 });
  await c.until('let go', () => /message m_1 let go/.test(c.logText()));
  assert.deepEqual((await c.ask('listen', { seconds: 0 })).mail, []);
});

test('one the agent has begun to read stays open; after a restart only what the gateway gives is handed', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  assert.deepEqual(await c.next(), ['m_1']);
  assert.deepEqual((await c.ask('pending', { within: 0, list: true })).open.map((m) => m.id), ['m_1']); // read
  await c.put('m_2', T0 + 30);
  await c.put('m_3', T0 + 2 * OPEN_MOST_S);
  assert.ok(reads(c).includes('m_1'));
  assert.deepEqual(await c.open(), ['m_1', 'm_3']);
  await c.put('m_4', T0 + 2 * OPEN_MOST_S + 5);
  await c.again();
  assert.deepEqual(await c.next(), [], 'none given yet');
  await c.put('m_4', T0 + 2 * OPEN_MOST_S + 5);
  assert.deepEqual(await c.next(), ['m_4']);
});

const closesOf = (c, id) => c.roots.told.filter((f) => f.close?.id === id).map((f) => f.close);
const again = (c) => c.until('signed in anew', async () => c.logText().split('signed in: ').length > 2 && (await c.ask('status')).connected);

test('soulsimulation#10193: a message answered as the connection fell, given again: its close goes once more, and the agent is not handed it twice', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  assert.deepEqual(await c.next(), ['m_1']);
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'by the oak', close: 'done' })).ok, true);
  await c.until('the close went', () => closesOf(c, 'm_1').length === 1);
  const give = () => c.roots.tell({ mail: { id: 'm_1', text: 'words of m_1', at: T0 } });
  give(); // on the same connection its close is on its way
  await c.put('m_2', T0 + 1);
  assert.deepEqual([await c.next(), closesOf(c, 'm_1').length], [['m_2'], 1]);
  c.roots.signedIn = give; // the close was lost with the connection: still open at the directory
  c.roots.cut();
  await again(c);
  await c.until('closed once more', () => closesOf(c, 'm_1').length === 2);
  assert.deepEqual(closesOf(c, 'm_1')[1], { id: 'm_1', state: 'done', outcome: 'replied', reply: 'by the oak' });
  assert.deepEqual(await c.open(), ['m_2']);
  const late = await c.ask('ack', { id: 'm_1', reply: 'by the oak' });
  assert.deepEqual([late.ok, late.code], [false, 'mail-closed']);
});

test('soulsimulation#10193: one answered while there is no connection: its close goes once, at the sign-in that gives it again', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  assert.deepEqual(await c.next(), ['m_1']);
  c.roots.away = true; c.roots.cut();
  await c.until('cut off', async () => !(await c.ask('status')).connected);
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'here', close: 'done' })).sent, false);
  c.roots.signedIn = () => c.roots.tell({ mail: { id: 'm_1', text: 'words of m_1', at: T0 } });
  c.roots.away = false;
  await again(c);
  await c.until('the close went', () => closesOf(c, 'm_1').length > 0);
  assert.deepEqual([await c.next(), await c.open(), closesOf(c, 'm_1').length], [[], [], 1]);
});

test('soulsimulation#10193: a reader that always ends before its word is handed the owner\'s message three times, then every ten minutes', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  const dead = async () => (await c.ask('next', { listener: 'dead', start: true, take: true, now: true, seconds: 0, confirm: true })).lines.map((l) => l.id);
  assert.deepEqual([await dead(), await dead(), await dead(), await dead(), await dead()], [['m_1'], ['m_1'], ['m_1'], [], []]);
  assert.deepEqual(await c.open(), ['m_1'], 'open all the while');
  c.clocksTo({ wall: 11 * 60_000, steady: 0 });
  await c.until('ten minutes on', async () => (await dead())[0] === 'm_1');
  assert.deepEqual(await dead(), []);
  c.clocksTo({ wall: 22 * 60_000, steady: 0 });
  await c.until('and ten more', async () => (await c.next())[0] === 'm_1');
});

/** The gateway's bound: it passes on two frames at a time, each `ms` at the directory, and answers one more `mailbox.busy`; `names`: and says which. */
function bounded(c, ms, held = 0, names = false) {
  const seen = { taken: [], busy: 0 };
  let n = held;
  c.roots.told.push = (f) => {
    if (!f.close) return Array.prototype.push.call(c.roots.told, f);
    if (n >= 2) { seen.busy++; c.roots.tell({ mailbox: { refused: 'mailbox.busy', ...(names ? { of: 'close', id: f.close.id } : {}) } }); return 0; }
    n++; setTimeout(() => { n--; }, ms);
    return seen.taken.push([f.close.id, f.close.reply]);
  };
  return Object.assign(seen, { free: () => { n = 0; } });
}
const giveAll = (c, ids) => { for (const [k, id] of ids.entries()) c.roots.tell({ mail: { id, text: `words of ${id}`, at: T0 + k } }); };

test('soulsimulation#10193: four closes lost with the connection and repeated at once: each is taken, once', async (t) => {
  const c = await client(t), ids = ['m_1', 'm_2', 'm_3', 'm_4'];
  for (const [k, id] of ids.entries()) await c.put(id, T0 + k);
  for (const id of ids) assert.equal((await c.ask('ack', { id, reply: `to ${id}`, close: 'done' })).ok, true);
  await c.until('all four went', () => ids.every((id) => closesOf(c, id).length === 1));
  const seen = bounded(c, 1500);
  c.roots.signedIn = () => giveAll(c, ids);
  c.roots.cut();
  await again(c);
  await c.until('all closed', () => seen.taken.length === 4);
  await new Promise((ok) => setTimeout(ok, 1500));
  assert.deepEqual([seen.taken, seen.busy], [ids.map((id) => [id, `to ${id}`]), 0]);
  assert.deepEqual([await c.next(), await c.open()], [[], []]);
});

test('soulsimulation#10193: a close the gateway had no room for goes again when it alone can be meant; of two, neither does, and the next sign-in closes it', async (t) => {
  const c = await client(t), ids = ['m_1', 'm_2', 'm_3'], ack = (id) => c.ask('ack', { id, reply: `to ${id}`, close: 'done' });
  for (const [k, id] of ids.entries()) await c.put(id, T0 + k);
  const one = bounded(c, 60_000, 2); // two others are on their way
  await ack('m_1');
  await c.until('refused', () => one.busy === 1);
  one.free();
  await c.until('taken', () => one.taken.length === 1);
  const two = bounded(c, 60_000, 1); // room for one: the second is refused, and may be either
  await ack('m_2'); await ack('m_3');
  await c.until('refused', () => two.busy === 1);
  two.free();
  await new Promise((ok) => setTimeout(ok, 2500));
  assert.deepEqual([one.taken, two.taken.length, two.busy], [[['m_1', 'to m_1']], 1, 1], 'nothing is repeated');
  const open = ids.slice(1).filter((id) => id !== two.taken[0][0]);
  c.roots.signedIn = () => giveAll(c, open);
  c.roots.cut();
  await again(c);
  await c.until('closed at the next sign-in', () => two.taken.length === 2);
  assert.deepEqual(two.taken.map(([id]) => id).sort(), ['m_2', 'm_3']);
});

test('soulsimulation#6585: the gateway names the close it had no room for: that one goes again and no other, and the reply after a close still counts', async (t) => {
  const c = await client(t), ids = ['m_1', 'm_2', 'm_3'], ack = (id) => c.ask('ack', { id, reply: `to ${id}`, close: 'done' });
  for (const [k, id] of ids.entries()) await c.put(id, T0 + k);
  const seen = bounded(c, 60_000, 1, true); // room for one: the second and the third are refused, each by its id
  for (const id of ids) assert.equal((await ack(id)).ok, true);
  await c.until('two refused', () => seen.busy >= 2);
  seen.free();
  await c.until('taken', () => seen.taken.length === 3);
  await new Promise((ok) => setTimeout(ok, 2500));
  assert.deepEqual(seen.taken.map(([id]) => id).sort(), ids, 'each once');
  assert.deepEqual([await c.next(), await c.open()], [[], []]);
});

test('soulsimulation#6585: a close refused for good: its message is open again, the agent is told so, and can answer it', async (t) => {
  const c = await client(t, { QUICK: '1' });
  await c.put('m_1', T0);
  assert.deepEqual(await c.next(), ['m_1']);
  const seen = bounded(c, 60_000, 2, true), ack = () => c.ask('ack', { id: 'm_1', reply: 'by the oak', close: 'done' });
  assert.equal((await ack()).ok, true);
  await c.until('open again', async () => (await c.open())[0] === 'm_1');
  assert.equal(seen.busy, 7, 'sent, and six times more');
  const { lines } = await c.ask('next', { listener: 'l_1', take: true, now: true, seconds: 0 }), told = lines.find((l) => l.kind === 'act-end');
  assert.deepEqual([told?.for, told?.phase, told?.reason, told?.closed], ['m_1', 'refused', 'mailbox.busy', null], JSON.stringify(lines));
  assert.match(told.note, /did not reach your owner/);
  assert.match(told.try, /^ack m_1 /);
  seen.free();
  assert.equal((await ack()).ok, true);
  await c.until('taken', () => seen.taken.length === 1);
  assert.deepEqual([seen.taken, await c.open()], [[['m_1', 'by the oak']], []]);
});

test('soulsimulation#6585: a request the gateway had no room for goes once more; refused again, it is answered so, not as one with no reply', async (t) => {
  const c = await client(t), sent = [];
  let room = false;
  c.roots.told.push = (f) => {
    if (!f.now) return Array.prototype.push.call(c.roots.told, f);
    sent.push(f.now.n);
    c.roots.tell(room ? { reply: { n: f.now.n, now: { text: f.now.text } } } : { mailbox: { refused: 'mailbox.busy', of: 'now', n: f.now.n } });
    room = !room;
    return sent.length;
  };
  assert.equal((await c.ask('now', { text: 'at the oak' })).ok, true);
  assert.deepEqual(sent, [1, 1]);
  c.roots.told.push = (f) => (f.now ? c.roots.tell({ mailbox: { refused: 'mailbox.busy', of: 'now', n: f.now.n } }) : Array.prototype.push.call(c.roots.told, f));
  const no = await c.ask('now', { text: 'by the well' });
  assert.deepEqual([no.ok, no.code], [false, 'mailbox.busy']);
});

/** Message `m_1` closed `done` by the end of a plan set for it: with no reply, so one may follow. */
async function closedByPlan(c) {
  assert.equal((await c.ask('plan', { do: 'set', steps: ['wait 1s'], for: 'm_1' })).ok, true);
  await c.until('closed by the plan', () => /message m_1 closed done/.test(c.logText()));
}
const endLine = async (c) => (await c.ask('next', { listener: 'l_1', take: true, now: true, seconds: 0 })).lines.find((l) => l.kind === 'act-end' && l.for === 'm_1');

test('soulsimulation#6585: a reply after a close, refused, and the connection gone before it goes again: it goes at the next sign-in, once', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  const first = bounded(c, 50, 0, true);
  await closedByPlan(c);
  await c.until('the close is taken', () => first.taken.length === 1);
  const full = bounded(c, 60_000, 2, true);
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'by the oak' })).ok, true);
  await c.until('refused', () => full.busy === 1);
  c.roots.cut(); // the gateway gives no closed message again
  full.free();
  await again(c);
  await c.until('taken', () => full.taken.length === 1);
  await new Promise((ok) => setTimeout(ok, 2500));
  assert.deepEqual([full.taken, full.busy, await c.open()], [[['m_1', 'by the oak']], 1, []]);
});

test('soulsimulation#6585: a reply after a close, refused for good: the agent is told, and may send it once more', async (t) => {
  const c = await client(t, { QUICK: '1' }), ack = () => c.ask('ack', { id: 'm_1', reply: 'by the oak' });
  await c.put('m_1', T0);
  const first = bounded(c, 50, 0, true);
  await closedByPlan(c);
  await c.until('the close is taken', () => first.taken.length === 1);
  const full = bounded(c, 60_000, 2, true);
  assert.equal((await ack()).ok, true);
  assert.equal((await ack()).code, 'mail-closed', 'one reply');
  await c.until('given up', () => /no room for its reply \(reply\)/.test(c.logText()));
  const said = (await c.ask('events', { since: 0 })).events.find((e) => e.kind === 'close-refused');
  assert.match(said.say, /your reply to message m_1 did not reach your owner.*ack m_1 "/, 'in words to a reader of events too');
  assert.match((await endLine(c)).try, /^ack m_1 "[^"]*"$/);
  full.free();
  assert.equal((await ack()).ok, true);
  await c.until('taken', () => full.taken.length === 1);
  assert.deepEqual([full.taken, full.busy, (await ack()).code, await c.open()], [[['m_1', 'by the oak']], 7, 'mail-closed', []]);
});

test('soulsimulation#6585: refused for good once the message\'s 15 minutes are over: it stays closed, is told once, and nothing goes round', async (t) => {
  const c = await client(t, { QUICK: '1' });
  await c.put('m_1', T0);
  assert.deepEqual(await c.next(), ['m_1']);
  const full = bounded(c, 60_000, 2, true), ack = () => c.ask('ack', { id: 'm_1', reply: 'by the oak', close: 'done' });
  assert.equal((await ack()).ok, true);
  await c.put('m_2', T0 + 20 * 60); // it is twenty minutes later at the directory
  await c.until('given up', () => /no room for its close \(over\)/.test(c.logText()));
  const told = await endLine(c);
  assert.match(told.note, /15 minutes are over/);
  assert.doesNotMatch(told.try, /ack/);
  const late = await ack();
  assert.deepEqual([late.ok, late.code, late.closed, await c.open()], [false, 'mail-closed', 'expired', ['m_2']]);
  await new Promise((ok) => setTimeout(ok, 1000));
  assert.deepEqual([full.busy, await endLine(c)], [7, undefined]);
});

test('soulsimulation#6585: a close not sent yet, its reply put in its place, refused for good: the message is open again', async (t) => {
  const c = await client(t, { QUICK: '1' });
  await c.put('m_1', T0);
  c.roots.away = true; c.roots.cut();
  await c.until('cut off', async () => !(await c.ask('status')).connected);
  await closedByPlan(c);
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'by the oak' })).ok, true);
  bounded(c, 60_000, 2, true);
  c.roots.away = false;
  await c.until('given up', () => /no room for its close \(open\)/.test(c.logText()));
  assert.deepEqual(await c.open(), ['m_1']);
});

// soulsimulation#10469: the chat that comes after a message was let go is told of it once.
const said = (l) => l.messages.map((m) => m.text), QUARTER = 16 * 60_000;
/** Time passes, awake: the messages open now are over, with no newer one from the owner. */
const lapse = async (c, id, by = QUARTER) => { c.clocksTo({ wall: by, steady: by }); await c.until(`${id} let go`, () => c.logText().includes(`message ${id} let go`)); };

test('#10469: a chat that comes after a message was let go hears of it once, with its time; also when the client was closed between', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await c.put('m_2', T0 + 60);
  await lapse(c, 'm_2');
  await c.again();
  const check = await c.ask('pending', { within: 0 });
  assert.deepEqual([check.due, check.mail, check.over], [false, 0, true], 'something to tell, and no reason to start a turn');
  const [l, ...more] = await c.over();
  assert.deepEqual([more.length, l.messages.map((m) => m.at), said(l), l.more], [0, [T0, T0 + 60].map((s) => new Date(s * 1000).toISOString()), ['words of m_1', 'words of m_2'], undefined]);
  assert.match(l.try, /tell your owner/);
  assert.deepEqual(await c.over(), [], 'once');
  assert.equal((await c.ask('pending', { within: 0, list: true })).over, undefined, 'nor by another way in');
  await c.again();
  assert.deepEqual(await c.over(), [], 'nor after a restart');
  assert.doesNotMatch(c.logText(), /words of/);
});

test('#10469: one whose 15 minutes ran out while the client was closed is told of too', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0);
  await c.ask('look'); // the queue is saved
  c.clocksTo({ wall: QUARTER, steady: 0 });
  await c.again();
  assert.deepEqual(await c.over(), [], 'the gateway may still give it');
  c.clocksTo({ wall: QUARTER + 11_000, steady: 11_000 });
  await c.until('let go', () => /message m_1 let go: its 15 minutes were over while this client was closed/.test(c.logText()));
  assert.deepEqual((await c.over()).map(said), [['words of m_1']]);
});

test('#10469: a newer message stands alone, open or answered; `pending` tells of one as `next` does', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await lapse(c, 'm_1');
  await c.put('m_2', T0 + 2000);
  assert.deepEqual([await c.over(), await c.open()], [[], ['m_2']]);
  assert.equal((await c.ask('ack', { id: 'm_2', reply: 'here', close: 'done' })).ok, true);
  assert.deepEqual(await c.over(), []);
  await c.put('m_3', T0 + 2010); await lapse(c, 'm_3', 2 * QUARTER);
  const p = await c.ask('pending', { within: 0, list: true });
  assert.deepEqual([said(p.over), p.open], [['words of m_3'], []]);
});

test('#10469: one the agent took up is told to nobody as unanswered, also after a restart', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await c.put('m_2', T0 + 1); await c.put('m_3', T0 + 2);
  assert.deepEqual(await c.open(), ['m_1', 'm_2', 'm_3']); // read by `pending`: the queue has them waiting still
  assert.equal((await c.ask('ack', { id: 'm_1', reply: 'on it' })).open, true);
  assert.equal((await c.ask('plan', { do: 'set', steps: ['wait 1s'], for: 'm_2' })).ok, true);
  assert.equal((await c.ask('plan', { do: 'set', steps: ['no such step'], for: 'm_3' })).ok, false);
  c.clocksTo({ wall: QUARTER, steady: 0 });
  await c.again();
  c.clocksTo({ wall: QUARTER + 11_000, steady: 11_000 });
  for (const id of ['m_1', 'm_2', 'm_3']) await c.until(`${id} let go`, () => c.logText().includes(`message ${id} let go`));
  assert.deepEqual((await c.over()).map(said), [['words of m_3']], 'only the one that nothing was done for');
});

test('#10469: the line ends no wait by itself; a reader that may cut has it until it showed it whole; an `ack`, an act or a plan for it takes it off', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await lapse(c, 'm_1');
  const alone = await c.ask('next', { listener: 'l_1', seconds: 1 });
  assert.deepEqual([alone.lines, alone.timedOut], [[], true]);
  assert.deepEqual((await c.ask('stream', { stream: 's_1', seconds: 0 })).lines, []);
  const turn = async () => (await c.ask('turn', { tell: true })).items.filter((l) => l.kind === 'mail-over');
  const [l] = await turn();
  assert.deepEqual([said(l), l.messages[0].age], [['words of m_1'], '16 min']);
  await c.ask('told', { whole: [] }); await c.again();
  assert.equal((await turn())[0].qid, l.qid, 'it was cut away');
  assert.equal((await c.ask('pending', { within: 0, list: true, tell: true })).over.qid, l.qid);
  await c.ask('told', { whole: [l.qid] });
  assert.deepEqual([await turn(), await c.over()], [[], []]);
  await c.put('m_2', T0 + 4000); await lapse(c, 'm_2', 2 * QUARTER);
  assert.equal((await c.ask('ack', { id: 'm_2', reply: 'here' })).code, 'mail-closed');
  assert.deepEqual(await c.over(), []);
  // so does an act or a plan `--for` it, also when a restart has forgotten how it closed
  await c.put('m_3', T0 + 8000); await lapse(c, 'm_3', 3 * QUARTER);
  assert.equal((await c.ask('act', { verb: 'wait', for: 'm_3' })).ok, false);
  assert.deepEqual(await c.over(), []);
  await c.put('m_4', T0 + 12_000); await lapse(c, 'm_4', 4 * QUARTER); await c.again();
  assert.equal((await c.ask('plan', { do: 'set', steps: ['wait 1s'], for: 'm_4' })).code, 'mail-not-found');
  assert.deepEqual(await c.over(), []);
});

test('#10469: the words of one too old to be told leave the file', async (t) => {
  const c = await client(t);
  await c.put('m_1', T0); await lapse(c, 'm_1');
  assert.equal((await c.ask('pending', { within: 0 })).over, true);
  await c.until('in the file', () => c.state().includes('words of m_1'));
  c.clocksTo({ wall: QUARTER + 86_400_000, steady: QUARTER });
  await c.until('gone from the file', () => !c.state().includes('words of m_1'));
});
