// soulsimulation/soulsimulation#9773: words said to a Soul reach its client live and in the inbox its gateway keeps, and
// its agent is told of them once, by whichever way hands them first. A real client process, a stand-in gateway.
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gateway } from '../../test/stand-in-gateway.mjs';
import { removeDir } from '../../tools/lib/remove.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { hookAnswer } from '../wake/hooks.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1');
const map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v])), id = (n) => [SCOPE, n];
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;

/** The least world: a ground, this Soul's body (4) and Bo's (5). */
function world() {
  const records = new Map();
  const put = (n, kind, parent, children = [], links = []) => {
    const bytes = encode(new Map([[1, id(n)], [2, kind], ...(parent ? [[3, id(parent)]] : []), [5, map({ 1: 1 })], [6, new Map()], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const bodyAt = (n, soul) => put(n, 'souls:body', 1, [], [[1, map({ 1: 'souls:body-of', 2: [id(n), id(soul)] })]]);
  return { version: 1, root: Uint8Array.from(put(1, 'eden:ground', null, [bodyAt(4, 90), bodyAt(5, 91)])), records };
}

/** A client of Wren's, signed in; `line(words, o)` is one said by Bo: `live()` sends it live, `kept()` in the inbox. */
async function client(t) {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: world(), told: [] }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '9773-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  const url = `127.0.0.1:${port}/`;
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://${url}`, gateway: `ws://${url}` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  let child, gone;
  const ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000);
  const until = async (what, f) => {
    for (const end = Date.now() + 15_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const start = async () => {
    const out = openSync(rt.log, 'a', 0o600);
    child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
    closeSync(out); gone = new Promise((ok) => child.on('exit', ok));
    await until('signed in', async () => { const s = await ask('status'); return s.connected && !s.syncing; });
  };
  await start();
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  /** The client ends and starts again, `off` ms after it last heard the world (its own word for it, set here). `older`: the
   *  one that ended was a client before 0.6.37, which kept no such word. */
  const again = async (off = 0, { older = false } = {}) => {
    await ask('stop'); await gone;
    const s = JSON.parse(readFileSync(rt.state, 'utf8'));
    if (off || older) writeFileSync(rt.state, JSON.stringify({ ...s, heardAt: older ? undefined : Date.now() - off }), { mode: 0o600 });
    if (older) utimesSync(rt.state, new Date(), new Date(Date.now() - off));
    await start();
  };
  const c = { ask, until, roots, home, again };
  const day = Date.now() * 1000;
  let n = 40;
  c.frame = (items, losses = { overflow: 0, expired: 0 }, lossId = 'none') => roots.tell({ inbox: { version: 1, items, losses, lossId, coverage: { complete: true } } });
  /** `at`: the moment, µs; said to her by name unless `whisper`. */
  c.line = (words, { whisper = false, at = day + n * 1000 } = {}) => {
    const sequence = n++, item = { id: `i_${sequence}`, kind: whisper ? 'whisper' : 'named', speaker: `${HEX}.5`, words, saidAt: Math.floor(at / 1000), untrusted: true };
    const said = map({ 1: sequence, 2: at, 3: map({ 1: 3 }), 4: map({ 1: 1, 2: id(5) }), 5: whisper ? map({ 1: 2, 2: id(4) }) : map({ 1: 1 }), 6: id(5), 7: [], 8: [map({ 1: 'souls:said', 2: map({ 1: map({ 21: id(300 + sequence) }), 2: 3000, 3: [id(4)], 4: 1_000_000 }) })] });
    const live = encode(map({ 31: encode(map({ 1: 9, 2: encode(said), 3: Buffer.from(words) })) }));
    return {
      words, push: () => roots.push(live), // sent, and nothing asked of the client after it
      live: async () => { roots.push(live); await until(`live: ${words}`, async () => (await ask('events', { since: 0 })).events.some((e) => e.sequence === sequence)); },
      kept: async () => { c.frame([item]); await until(`kept: ${words}`, () => roots.told.some((f) => f.inboxAck?.ids.includes(item.id))); },
    };
  };
  // What each way of reading hands: the words in it, in order.
  const words = (a) => [...JSON.stringify(a).matchAll(/"words":"(Wren[^"]*)"/g)].map((m) => m[1]), wakesOf = (a) => (a.wakes ?? a.lines?.filter((l) => l.kind === 'wake') ?? []).filter((w) => w.rule === 'kept-inbox').length;
  let cursor = 0;
  const reads = {
    next: () => ask('next', { listener: 'one', now: true }),
    stream: async () => { const a = await ask('stream', { stream: 'two', since: cursor, turns: true, seconds: 0 }); cursor = a.cursor; return a; },
    wait: () => ask('wait', { seconds: 0 }), listen: () => ask('listen', { seconds: 0, since: 0 }),
    pending: () => ask('pending', { list: true }), turn: async () => { const { brief: _b, ...a } = await ask('turn'); return a; },
  };
  c.reads = Object.fromEntries(Object.entries(reads).map(([k, f]) => [k, async () => { const a = await f(); return [words(a), wakesOf(a)]; }]));
  /** What the agent is still told by any way once a turn has begun: nothing, when all of it was handed. */
  c.rest = async () => { await ask('look'); const all = []; for (const k of ['next', 'wait', 'pending', 'turn', 'listen']) { const [w, wakes] = await c.reads[k](); all.push(...w.map((x) => `${k}: ${x}`), ...(wakes ? [`${k}: a wake`] : [])); } return all; };
  c.streamsFromHere = async () => { cursor = (await ask('events', { since: 0 })).cursor; };
  return c;
}

test('words that come live and in the inbox are handed once, by each way of reading, whichever copy came first', async (t) => {
  const c = await client(t);
  let k = 0;
  for (const by of ['next', 'stream', 'wait', 'pending', 'turn']) for (const order of [['live', 'kept'], ['kept', 'live']]) for (const whisper of [true, false]) {
    const what = `${by}, ${order.join(' then ')}, ${whisper ? 'whispered' : 'by name'}`, l = c.line(`Wren, line ${++k}`, { whisper });
    await c.streamsFromHere();
    for (const copy of order) await l[copy]();
    assert.deepEqual(await c.reads[by](), [[l.words], 0], `${what}: the words once, and no wake for the other copy`);
    assert.deepEqual(await c.rest(), [], `${what}: and nothing of it later`);
    // A stream reads on, which is its word that it printed what it had: with none for 2 s its words are given back to the others.
    if (by === 'stream') assert.deepEqual(await c.reads.stream(), [[], 0], `${what}: and nothing by the stream again`);
  }
});

test('a copy that comes after the other was handed is not told again', async (t) => {
  const c = await client(t);
  let k = 0;
  for (const by of ['next', 'stream', 'wait', 'pending', 'turn']) {
    const l = c.line(`Wren, live ${++k}`, { whisper: true });
    await c.streamsFromHere();
    await l.live();
    assert.deepEqual(await c.reads[by](), [[l.words], 0], by);
    await l.kept();
    assert.deepEqual([await c.reads[by](), await c.rest()], [[[], 0], []], `${by}: the kept copy, after`);
  }
  // the kept copy first, as after a restart: the wake, then its words by `pending`
  for (const by of ['next', 'stream']) {
    const l = c.line(`Wren, kept ${++k}`);
    await c.streamsFromHere();
    await l.kept();
    assert.deepEqual([await c.reads[by](), await c.reads.pending()], [[[], 1], [[l.words], 0]], by);
    await l.live();
    assert.deepEqual([await c.reads[by](), await c.rest()], [[[], 0], []], `${by}: the live copy, after`);
  }
  for (const by of ['listen', 'wait']) {
    const l = c.line(`Wren, kept ${++k}`);
    await l.kept();
    assert.deepEqual(await c.reads[by](), [[l.words], 1], by);
    await l.live();
    assert.deepEqual(await c.rest(), [], `${by}: the live copy, after`);
  }
});

test('nothing is lost for it: a live copy nobody was handed leaves the kept one, through a new start too', async (t) => {
  const c = await client(t), l = c.line('Wren, are you there?', { whisper: true });
  await l.live(); await l.kept();
  const inbox = async () => (await c.ask('away', { do: 'snapshot' })).inbox.items.map((i) => i.words);
  assert.deepEqual(await inbox(), [l.words], 'an unattended turn reads the kept copy');
  await c.ask('look');
  assert.deepEqual(await inbox(), [l.words], 'a look is no hand-over');
  await c.again();
  assert.deepEqual(await inbox(), [l.words], 'the client begun again');
  assert.deepEqual([await c.reads.next(), await inbox()], [[[l.words], 0], []]);
  await c.again();
  await l.kept(); // the gateway sends it again: it was never told that the client has it
  assert.deepEqual([await c.reads.next(), await inbox()], [[[], 0], []], 'told before the client ended');
});

test('an unattended turn is woken by the kept copy, and what it was shown is not told to the owner\'s agent after', async (t) => {
  const c = await client(t);
  mkdirSync(join(c.home, 'away'), { recursive: true });
  writeFileSync(join(c.home, 'away', 'state.json'), JSON.stringify({ enabled: true, generation: 'g1' }));
  for (const [k, by] of ['pending', 'look'].entries()) {
    const l = c.line(`Wren, by ${by}`, { whisper: true }), away = { generation: 'g1', turnId: `t${k}` };
    await l.live(); await l.kept();
    const { pending } = await c.ask('away', { do: 'snapshot' });
    assert.deepEqual(pending.map((w) => w.rule), ['kept-inbox'], by);
    await c.ask('away', { do: 'claim', ...away, wakeIds: pending.map((w) => w.wakeId) });
    const got = await c.ask(by, { list: true, away }), { events = [], inbox } = got;
    assert.deepEqual([...events.filter((e) => e.kind === 'heard'), ...inbox.items].map((e) => e.words), [l.words], `${by}: once`);
    await c.ask('away', { do: 'confirm', ...away, wakeIds: pending.map((w) => w.wakeId) });
    await c.ask('away', { do: 'release', ...away });
  }
  writeFileSync(join(c.home, 'away', 'state.json'), JSON.stringify({ enabled: false, generation: 'g2' }));
  assert.deepEqual(await c.rest(), []);
});

test('a line that did not fit what `next` may print was not handed: both its copies wait', async (t) => {
  const c = await client(t), lines = [1, 2].map((k) => c.line(`Wren, long ${k} ${'x'.repeat(400)}`, { whisper: true }));
  for (const l of lines) { await l.live(); await l.kept(); }
  const next = async () => (await c.ask('next', { listener: 'one', now: true, chars: 700 })).lines.map((l) => l.words ?? l.rule);
  assert.deepEqual(await next(), [lines[0].words]);
  assert.deepEqual((await c.ask('away', { do: 'snapshot' })).inbox.items.map((i) => i.words), [lines[1].words]);
  assert.deepEqual(await next(), [lines[1].words]);
  assert.deepEqual(await c.rest(), []);
});

test('the same words said twice are two lines, and a loss is told though its words were', async (t) => {
  const c = await client(t), at = Date.now() * 1000;
  const [one, two] = [c.line('Wren, come', { at }), c.line('Wren, come', { at: at + 50_000 })];
  await one.live(); await two.live(); await one.kept();
  assert.deepEqual(await c.reads.next(), [['Wren, come', 'Wren, come'], 0]);
  await two.kept();
  assert.deepEqual(await c.rest(), []);
  const three = c.line('Wren, come', { at: at + 100_000 });
  await three.kept();
  assert.deepEqual([await c.reads.next(), await c.reads.pending()], [[[], 1], [['Wren, come'], 0]], 'a third that came in the inbox alone');
  await c.ask('look');
  // one tick, one speaker, the same words
  const [four, five] = [c.line('Wren, now', { at: at + 150_000 }), c.line('Wren, now', { at: at + 150_000 })];
  await four.live();
  assert.deepEqual(await c.reads.next(), [['Wren, now'], 0]);
  await four.kept(); await five.kept();
  assert.deepEqual([await c.reads.next(), await c.reads.pending()], [[[], 1], [['Wren, now'], 0]], 'of two alike, one was handed');
  await c.ask('look');
  const six = c.line('Wren, so much', { whisper: true });
  await six.live();
  c.frame([{ id: 'i_six', kind: 'whisper', speaker: `${HEX}.5`, words: six.words, saidAt: 0, untrusted: true }].slice(1), { overflow: 2, expired: 0 }, 'some');
  await c.until('the loss', () => c.roots.told.some((f) => f.inboxAck?.lossId === 'some'));
  assert.deepEqual(await c.reads.next(), [[six.words], 1], 'a wake for the loss stays');
});

/** A command of the client's, as an agent runs it: what it printed. */
const command = (home, ...words) => new Promise((ok) => {
  const out = [], p = spawn(process.execPath, [fileURLToPath(new URL('../cli/souls.mjs', import.meta.url)), ...words], { stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: home, SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' } });
  p.stdout.on('data', (d) => out.push(d)); p.on('close', () => ok(Buffer.concat(out).toString('utf8')));
});
const hook = (c, event) => hookAnswer(event, { souls: [{ id: 's_wren', name: 'Wren', listening: 'yes' }], ask: (_soul, req) => c.ask(req.op, req) }).then((a) => a?.context ?? '');
/** `n` whispers of `size` characters, live and kept. */
async function whispers(c, n, size, from = 0) {
  const lines = Array.from({ length: n }, (_, k) => c.line(`Wren, number ${from + k + 1}: `.padEnd(size, 'x'), { whisper: true }));
  for (const l of lines) { await l.live(); await l.kept(); }
  return lines.map((l) => l.words);
}
/** Of `lines`, those `text` has whole; the others are in the next `pending`, once each, and then nothing is left. */
async function restIn(c, lines, text, what) {
  const whole = lines.filter((w) => text.includes(`"words":${JSON.stringify(w)}`)), cut = lines.filter((w) => !whole.includes(w));
  assert.deepEqual((await c.reads.pending())[0].sort(), [...cut].sort(), `${what}: what it cut waits, and only that`);
  assert.deepEqual(await c.rest(), [], `${what}: and then nothing`);
  return whole.length;
}

test('words cut out of what a reader shows were not handed: the chat\'s hooks', async (t) => {
  const c = await client(t);
  assert.equal(await restIn(c, await whispers(c, 6, 120), await hook(c, 'prompt'), 'a prompt') < 6, true, 'some were cut');
  assert.equal(await restIn(c, await whispers(c, 20, 480, 10), await hook(c, 'start'), 'a chat\'s start'), 0, 'the whole read was cut');
  assert.equal(await restIn(c, await whispers(c, 2, 100, 40), await hook(c, 'start'), 'a short read'), 2);
});

test('words cut out of what a reader shows were not handed: `turn`, and a command with a character budget', async (t) => {
  const c = await client(t);
  assert.ok(await restIn(c, await whispers(c, 12, 700), await command(c.home, 'turn'), 'turn') < 12);
  assert.ok(await restIn(c, await whispers(c, 6, 200, 20), await command(c.home, 'pending', '--chars', '1200'), 'pending') < 6);
  assert.ok(await restIn(c, await whispers(c, 6, 200, 30), await command(c.home, 'wait', '0', '--chars', '1200'), 'wait') < 6);
});

test('a line longer than the budget of `next` comes in pieces that say so, and none of it is lost', async (t) => {
  const c = await client(t), [long, short] = [...await whispers(c, 1, 900), ...await whispers(c, 1, 40, 1)], got = [];
  for (let k = 0; k < 40; k++) {
    const text = await command(c.home, 'next', '--now', '--chars', '500');
    assert.ok(text.length <= 500, `${text.length} characters`);
    const lines = text.trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(lines.filter((l) => l.kind === 'wake' || l.cut), [], text);
    got.push(...lines.filter((l) => l.words));
    if (k === 0) await c.again(); // a new start between two pieces
    if (!lines.length) break;
  }
  const parts = got.filter((l) => l.part);
  assert.ok(parts.length > 1);
  assert.deepEqual([parts.map((l) => l.words).join(''), parts.map((l) => l.part), parts.map((l) => Boolean(l.rest))], [long, parts.map((_, k) => k + 1), parts.map((_, k) => k < parts.length - 1)]);
  assert.deepEqual(got.filter((l) => !l.part).map((l) => l.words), [short]);
  assert.deepEqual(await c.rest(), []);
});

test('a reader that ends before it says what it showed: the words are told again, and wake again', async (t) => {
  const c = await client(t), [words] = await whispers(c, 1, 60), woken = async () => (await c.ask('away', { do: 'snapshot' })).pending.some((w) => w.rule === 'kept-inbox');
  assert.deepEqual((await c.ask('turn', { tell: true })).items.map((l) => l.words), [words]);
  assert.equal(await woken(), false, 'not while its word may come');
  await c.until('the wake comes back', woken);
  assert.deepEqual((await c.reads.pending())[0], [words]);
  assert.deepEqual(await c.rest(), []);
});

test('a line handed is not told again after a new start of the client', async (t) => {
  const c = await client(t);
  let k = 0;
  for (const by of ['wait', 'pending', 'stream', 'turn']) {
    const l = c.line(`Wren, once ${++k}`, { whisper: true });
    await c.streamsFromHere();
    await l.live(); await c.ask('look');
    assert.deepEqual((await c.reads[by]())[0], [l.words], by);
    await c.again();
    assert.deepEqual(await c.reads.next(), [[], 0], `${by}, then a new start`);
  }
  for (const by of ['wait', 'pending']) { // the kept copy shown, its live one waiting
    const l = c.line(`Wren, kept ${++k}`, { whisper: true });
    await l.kept(); await l.live(); await c.ask('look');
    assert.ok((await c.reads[by]())[0].includes(l.words), by);
    await c.again();
    assert.deepEqual((await c.reads.next())[0], [], `${by}, then a new start`);
  }
});

test('kept words the owner\'s agent was shown are done with at its next command, however many wakes the hour has left', async (t) => {
  const c = await client(t);
  for (let k = 1; k <= 7; k++) {
    const l = c.line(`Wren, kept only ${k}`, { whisper: true });
    await l.kept();
    assert.deepEqual((await c.reads.pending())[0], [l.words]);
    assert.deepEqual(await c.rest(), [], `line ${k}`);
  }
});

test('kept words are done with once they were shown, not once their wake was handed: words said while the client was off', async (t) => {
  const c = await client(t);
  let k = 0;
  for (const [by, wake] of [['turn', () => c.reads.turn()], ['next', () => c.reads.next()], ['listen', () => c.ask('listen', { seconds: 0, since: 0, tell: 'never' }).then((a) => [[], a.wakes?.length ?? 0])]]) {
    const l = c.line(`Wren, while you were off ${++k}`, { whisper: true });
    await l.kept();
    assert.deepEqual(await wake(), [[], 1], `${by}: the wake`);
    await c.ask('look');
    await c.again(3_600_000);
    assert.deepEqual((await c.reads.pending())[0], [l.words], `${by}: the words wait, through commands and a new start`);
    assert.deepEqual(await c.rest(), [], `${by}: told once`);
  }
  const l = c.line('Wren, at your first prompt', { whisper: true });
  await l.kept();
  const text = await hook(c, 'prompt');
  assert.match(text, /"inbox":\{"kept":1,"read":"pending"\}/, 'the chat is told where they are');
  assert.deepEqual((await c.reads.pending())[0], [l.words]);
  assert.deepEqual(await c.rest(), []);
});

/** This moment as the world counts it, µs. */
const now = () => Date.now() * 1000;

test('words said in the seconds a client starts again are told as heard, once, and cost no wake, however many were spent', async (t) => {
  const c = await client(t);
  let k = 0;
  for (let i = 0; i < 6; i++) { const l = c.line(`Wren, spent ${++k}`); await l.kept(); await c.reads.next(); await c.reads.pending(); await c.ask('look'); } // the hour's wakes
  for (const by of ['next', 'wait', 'stream', 'pending', 'turn']) for (const whisper of [true, false]) {
    await c.again();
    await c.streamsFromHere();
    const l = c.line(`Wren, meanwhile ${++k}`, { whisper, at: now() });
    await l.kept();
    assert.deepEqual(await c.reads[by](), [[l.words], 0], `${by}, ${whisper ? 'whispered' : 'by name'}`);
    assert.deepEqual(await c.rest(), [], `${by}: told once`);
  }
  await c.again(0, { older: true });
  const renewed = c.line('Wren, as an older client renewed', { at: now() });
  await renewed.kept();
  assert.deepEqual([await c.reads.next(), await c.rest()], [[[renewed.words], 0], []]);
  await c.again();
  const late = c.line('Wren, both ways', { at: now() });
  await late.kept();
  assert.deepEqual(await c.reads.next(), [[late.words], 0]);
  await late.live();
  assert.deepEqual([await c.reads.next(), await c.rest()], [[[], 0], []], 'its live copy, after all: not told again');
  const later = c.line('Wren, both ways, a new start between', { at: now() });
  await c.again();
  await later.kept();
  assert.deepEqual(await c.reads.next(), [[later.words], 0]);
  await c.again();
  await later.live();
  assert.deepEqual([await c.reads.next(), await c.rest()], [[[], 0], []], 'nor after a new start');
});

test('words kept over a long time away stay old words: a wake, and `pending`', async (t) => {
  const c = await client(t);
  for (const older of [false, true]) {
    await c.again(3_600_000, { older });
    const l = c.line(`Wren, last night${older ? ', to an older client' : ''}`, { at: now() });
    await l.kept();
    assert.deepEqual(await c.reads.next(), [[], 1]);
    assert.deepEqual((await c.reads.pending())[0], [l.words]);
    await c.ask('look');
  }
});

test('words an hour old stay old words when the connection drops once just after the return, before they came', async (t) => {
  const c = await client(t), hour = 3_600_000;
  /** The world says something (here an empty inbox: the client has now heard it again), then the connection is gone and back. */
  const drop = async () => {
    const dialled = c.roots.dialled.length, acks = () => c.roots.told.filter((f) => f.inboxAck).length, before = acks();
    c.frame([]);
    await c.until('the world heard again', () => acks() > before);
    c.roots.cut();
    await c.until('back', async () => { const s = await c.ask('status'); return c.roots.dialled.length > dialled && s.connected && !s.syncing; });
  };
  for (const older of [false, true]) {
    await c.again(hour, { older });
    await drop();
    const l = c.line(`Wren, an hour ago${older ? ', to an older client' : ''}`, { at: now() - hour * 1000 });
    await l.kept();
    assert.deepEqual(await c.reads.next(), [[], 1], 'a wake, not words heard now');
    assert.deepEqual((await c.reads.pending())[0], [l.words]);
    await c.ask('look');
  }
  await drop();
  const l = c.line('Wren, as the connection was gone', { at: now() });
  await l.kept();
  assert.deepEqual([await c.reads.next(), await c.rest()], [[[l.words], 0], []], 'said during the drop: told as heard');
});

test('words cut at a prompt survive a new start and the prompt after it', async (t) => {
  const c = await client(t), lines = await whispers(c, 6, 120), text = await hook(c, 'prompt');
  const cut = lines.filter((w) => !text.includes(`"words":${JSON.stringify(w)}`));
  assert.ok(cut.length > 0 && cut.length < 6);
  await c.again();
  await hook(c, 'prompt');
  assert.deepEqual((await c.reads.pending())[0].sort(), [...cut].sort());
  assert.deepEqual(await c.rest(), []);
});

test('a client that ends between a cut read and the reader\'s word wakes for the words when it starts again', async (t) => {
  const c = await client(t), [words] = await whispers(c, 1, 60), woken = async () => (await c.ask('away', { do: 'snapshot' })).pending.some((w) => w.rule === 'kept-inbox');
  await c.ask('turn', { tell: true });
  assert.equal(await woken(), false);
  await c.again();
  assert.equal(await woken(), true);
  assert.deepEqual((await c.reads.pending())[0], [words]);
  assert.deepEqual(await c.rest(), []);
});

// soulsimulation/soulsimulation#11913: an agent's shell cuts a command, or closes its output, whenever it likes.
test('words a command took and nobody read are handed again, marked; those it printed are not', async (t) => {
  const c = await client(t), CLI = fileURLToPath(new URL('../cli/souls.mjs', import.meta.url));
  /** The command as a program; `closed`: nobody reads its output. */
  const run = (args, { closed = false } = {}) => new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: c.home, stdio: ['ignore', 'pipe', 'ignore'], env: { PATH: process.env.PATH, HOME: c.home, SOULS_HOME: c.home, SOULS_REPLICA_PKG: PKG, BRAIN_MODE: 'fake' } });
    let out = '';
    if (closed) p.stdout.destroy(); else p.stdout.on('data', (d) => { out += d; });
    p.on('close', () => ok(out));
  });
  const heard = (text) => text.split('\n').filter(Boolean).flatMap((l) => JSON.parse(l).events ?? [JSON.parse(l)]).filter((e) => e.words).map((e) => [e.words, e.again === true]);
  let k = 0;
  for (const by of [['wait', '5'], ['pending'], ['next', '--now']]) for (const copies of [['live'], ['live', 'kept']]) {
    const what = `${by.join(' ')}, ${copies.join(' and ')}`, l = c.line(`Wren, cut ${++k}`);
    for (const copy of copies) await l[copy]();
    await run(by, { closed: true });
    const again = heard(await run(by[0] === 'next' ? by : ['pending']));
    assert.deepEqual(again, [[l.words, true]], `${what}: again, and marked`);
    assert.deepEqual(await c.rest(), [], `${what}: then never more`);
    const m = c.line(`Wren, read ${k}`);
    for (const copy of copies) await m[copy]();
    assert.deepEqual(heard(await run(by)), [[m.words, false]], `${what}: read`);
    assert.deepEqual(await c.rest(), [], `${what}: read, so nothing later`);
  }
  // a reader that never has its output open: after three times the words end no command by themselves, and still stand in `pending`
  for (const by of [['wait', '1'], ['next', '--now']]) {
    const l = c.line(`Wren, stands ${by[0]}`);
    await l.live();
    for (let i = 0; i < 3; i++) await run(by, { closed: true });
    if (by[0] === 'next') assert.equal(await run(by), '', 'it calls no more');
    assert.deepEqual(heard(await run(['pending'])), [[l.words, true]], `${by[0]}: still there`);
    assert.deepEqual(await c.rest(), [], `${by[0]}: once read, never more`);
  }
  // killed between the hand and the print: no word comes, so the next command after a moment has them
  const l = c.line('Wren, killed');
  await l.live();
  assert.deepEqual((await c.ask('wait', { seconds: 0, hand: 'dead' })).events.filter((e) => e.words).map((e) => e.words), [l.words]);
  await new Promise((ok) => setTimeout(ok, 2100));
  assert.deepEqual(heard(await run(['wait', '1'])), [[l.words, true]]);
  assert.deepEqual(await c.rest(), []);
});

test('two readers at one moment: exactly one is handed the words, whichever came first', async (t) => {
  const c = await client(t), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), W = (a) => [...JSON.stringify(a).matchAll(/"words":"(Wren[^"]*)"/g)].length;
  const ways = { wait: (k) => c.ask('wait', { seconds: 4, hand: `w${k}` }), next: (k) => c.ask('next', { listener: `n${k}`, start: true, seconds: 4, confirm: true }) };
  let k = 0;
  for (const order of [['wait', 'next'], ['next', 'wait'], ['wait', 'wait']]) {
    const open = [];
    for (const by of order) { open.push(ways[by](++k)); await sleep(200); }
    const l = c.line(`Wren, both listen ${k}`);
    await l.live();
    const got = await Promise.all(open);
    for (const [i, by] of order.entries()) { const id = k - 1 + i; await (by === 'wait' ? c.ask('told', { hand: `w${id}`, whole: [] }) : c.ask('printed', { listener: `n${id}`, lines: (got[i].lines ?? []).map((_, x) => x) })); }
    assert.equal(got.reduce((n, a) => n + W(a), 0), 1, order.join(' then '));
    assert.deepEqual(await c.rest(), [], `${order.join(' then ')}: and nothing later`);
  }
  // given back while another listens: that one has them now, once, marked
  const l = c.line('Wren, given back');
  await l.live();
  assert.equal(W(await c.ask('wait', { seconds: 0, hand: 'gone' })), 1);
  const next = c.ask('next', { listener: 'late', start: true, seconds: 4, confirm: true });
  await sleep(100); await c.ask('told', { hand: 'gone', unread: true });
  const a = await next;
  assert.deepEqual(a.lines.filter((x) => x.words).map((x) => [x.words, x.again]), [[l.words, true]]);
  await c.ask('printed', { listener: 'late', lines: a.lines.map((_, x) => x) });
  assert.deepEqual(await c.rest(), []);
  // a word that comes late: printed after all, so it is not told again
  const m = c.line('Wren, a late word');
  await m.live(); await m.kept();
  await c.ask('wait', { seconds: 0, hand: 'slow' }); await c.ask('told', { hand: 'slow', unread: true }); await c.ask('told', { hand: 'slow', whole: [] });
  assert.deepEqual(await c.rest(), []);
});

test('soulsimulation#12135: whoever waits while a listener takes words said to this Soul is told so at once, and the words are told once', async (t) => {
  const c = await client(t), W = (a) => [...JSON.stringify(a).matchAll(/"words":"(Wren[^"]*)"/g)].map((m) => m[1]), BO = `${HEX}-5`;
  /** What a `wait` says of `l`, which the listener `by` has: who spoke and where to read it, never the words. */
  const says = async (a, l, by) => {
    assert.deepEqual([a.events.filter((e) => e.kind === 'heard'), W(a), a.timedOut, a.listener_has?.map((x) => [x.from, x.by])], [[], [], undefined, [[BO, by]]], `${by}: ${JSON.stringify(a)}`);
    assert.match(a.next, new RegExp(`your listener \\(\`${by}\`\\) .*\`events --since \\d+\``));
    assert.deepEqual(W((await c.ask('events', { since: Number(/events --since (\d+)/.exec(a.next)[1]) })).events[0]), [l.words], 'and there they are');
  };
  let k = 0;
  const next = (o = {}) => c.ask('next', { listener: `n${++k}`, start: true, seconds: 10, ...o });
  const listens = () => c.until('a listener waits', async () => (await c.ask('status')).listener.next?.id === `n${k}`);
  for (const by of ['next', 'stream']) {
    const l = c.line(`Wren, are you coming? ${by}`);
    await c.ask('look');
    const { cursor } = await c.ask('events', { since: 0 });
    const listener = by === 'next' ? next() : c.ask('stream', { stream: 's', since: cursor, turns: true, seconds: 10 });
    if (by === 'next') await listens(); else await new Promise((ok) => setTimeout(ok, 300));
    const from = Date.now(), waits = c.ask('wait', { seconds: 8 });
    await new Promise((ok) => setTimeout(ok, 300));
    await l.live(); await l.kept();
    assert.deepEqual(W(await listener), [l.words], by);
    await says(await waits, l, by);
    assert.ok(Date.now() - from < 6000, 'at once, not at the end of its time');
    assert.deepEqual((await c.ask('wait', { seconds: 0 })).listener_has, undefined, 'said once');
    assert.deepEqual(await c.rest(), [], `${by}: and told once`);
  }
  // said between the question and the `wait`: the listener has ended, and the agent, in the middle of its turn, doesn't know it
  const l = c.line('Wren, yes!'), first = next();
  await listens(); l.push();
  assert.deepEqual(W(await first), [l.words]);
  await says(await c.ask('wait', { seconds: 8 }), l, 'next');
  // an agent the listener woke knows of it: it has sent a command since, or listens again
  let open;
  for (const since of [() => c.ask('look'), async () => { open = next({ seconds: 1 }); await listens(); }]) {
    const m = c.line(`Wren, number ${++k}`), n = next();
    await listens(); m.push(); assert.deepEqual(W(await n), [m.words]); await since();
    // what else is new to it comes first, whenever it does; then nothing waits, and no answer names the listener
    for (let a, tries = 0; !a?.timedOut; tries++) {
      assert.ok(tries < 50, `still something new: ${JSON.stringify(a)}`);
      a = await c.ask('wait', { seconds: 0 });
      assert.deepEqual([a.listener_has, W(a)], [undefined, []], JSON.stringify(a));
    }
  }
  await open;
});

test('soulsimulation#12147: a line with an id in it is not sent aloud, its answer says so; whispered it is, and one that looks like a command with a hint', async (t) => {
  const c = await client(t), before = (await c.ask('status')).sequence, line = `Stand there: carry grip ${HEX}-5 back.`;
  for (const [op, o] of [['say', {}], ['say', { loud: true }], ['say', { to: `${HEX}-5` }], ['converse', { do: 'say', conversation: `${HEX}-9` }]]) {
    const a = await c.ask(op, { ...o, words: line });
    assert.deepEqual([a.ok, a.sent, a.code, a.sequence, typeof a.instead], [false, false, 'words-hold-an-id', undefined, 'string'], `${op} ${JSON.stringify(a)}`);
  }
  assert.equal((await c.ask('status')).sequence, before, 'nothing went out');
  const plain = await c.ask('say', { words: 'Stand at the back end, please.' }), hinted = await c.ask('say', { words: 'Then `carry accept Ada`.' }), low = await c.ask('whisper', { to: `${HEX}-5`, words: line });
  assert.deepEqual([plain.ok, plain.hint, hinted.ok, typeof hinted.hint, low.ok, low.hint], [true, undefined, true, 'string', true, undefined]);
});

test('an unattended turn that read words and confirmed nothing leaves them to the owner\'s agent', async (t) => {
  const c = await client(t), l = c.line('Wren, for your owner', { whisper: true }), away = { generation: 'g1', turnId: 't1' };
  mkdirSync(join(c.home, 'away'), { recursive: true });
  writeFileSync(join(c.home, 'away', 'state.json'), JSON.stringify({ enabled: true, generation: 'g1' }));
  await l.kept();
  const { pending } = await c.ask('away', { do: 'snapshot' });
  await c.ask('away', { do: 'claim', ...away, wakeIds: pending.map((w) => w.wakeId) });
  const got = await c.ask('pending', { list: true, hand: 'h', away });
  assert.deepEqual(got.inbox.items.map((i) => i.words), [l.words]);
  await c.ask('told', { hand: 'h', whole: got.inbox.items.map((i) => i.id), away });
  await c.ask('away', { do: 'release', ...away });
  writeFileSync(join(c.home, 'away', 'state.json'), JSON.stringify({ enabled: false, generation: 'g2' }));
  await c.ask('look');
  assert.deepEqual((await c.ask('pending', { list: true })).inbox.items.map((i) => i.words), [l.words]);
});

test('a stream that ends before it reads on: what it was given last waits again; one that reads on, or says it printed all, has it', async (t) => {
  const c = await client(t), read = (stream, since) => c.ask('stream', { stream, since, turns: true, seconds: 0 }), at = async () => (await c.ask('events', { since: 0 })).cursor;
  for (const [k, end] of ['reads on', 'says so', 'ends'].entries()) {
    const l = c.line(`Wren, streamed ${k}`), from = await at();
    await l.live(); await l.kept();
    const got = await read(`s${k}`, from);
    assert.deepEqual(got.lines.filter((x) => x.words).map((x) => x.words), [l.words], end);
    if (k === 0) await read('s0', got.cursor);
    if (k === 1) await c.ask('told', { hand: 'stream s1', whole: [] });
    await new Promise((ok) => setTimeout(ok, 2100));
    const again = (await c.ask('pending', { list: true })).events.filter((e) => e.words).map((e) => [e.words, e.again === true]);
    assert.deepEqual(again, k === 2 ? [[l.words, true]] : [], end);
    assert.deepEqual(await c.rest(), [], end);
  }
});
