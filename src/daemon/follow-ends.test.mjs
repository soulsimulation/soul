// soulsimulation/soulsimulation#12136: a follow of this Soul's that the world ends by itself wakes its listener, with why and what to
// do next; an end the Soul caused itself, and one of a follow the world keeps for a thing it runs, wake nobody. A real client
// process, a stand-in gateway. (The walks of a build: build-part.test.mjs.)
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
import { decode } from '../brief/copy.mjs';
import { F_CLOCK_RATE, F_CLOCK_REAL, F_CLOCK_WORLD } from '../clock/clock.mjs';
import { encode } from '../history/day.mjs';
import { runtimeOf } from '../home/home.mjs';
import { DEFAULT_PKG, request } from './client.mjs';

const HEX = '2b'.repeat(16), SCOPE = Uint8Array.from(Buffer.alloc(16, 0x2b)), LABEL = encode('souls/state-public/1'), PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const ME = 4, BO = 5, SOUL = 90, map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v])), at = (n) => [SCOPE, n], id = (n) => `${HEX}-${n}`;

/** A ground with a clock, this Soul's body and Bo's. */
function world() {
  const records = new Map(), real = Date.now() * 1000;
  const put = (n, kind, parent, { fields = [], children = [], links = [] } = {}) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), [5, map({ 1: 1 })], [6, new Map(fields)], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const body = (n, soul) => put(n, 'souls:body', 1, { links: [[1, map({ 1: 'souls:body-of', 2: [at(n), at(soul)] })]] });
  return { version: 1, root: Uint8Array.from(put(1, 'eden:ground', null, { fields: [[F_CLOCK_WORLD, real], [F_CLOCK_REAL, real], [F_CLOCK_RATE, [1, 1]]], children: [body(ME, SOUL), body(BO, 91)] })), records };
}

test('#12136: a follow the world ends by itself wakes the listener with why and the next step; one the Soul ended, and one that is not its own, wake nobody', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: world() };
  // The world takes each follow: its receipt names the order by its intent, 500 and its number. `refuses`: why it takes no act now.
  let refuses = null;
  roots.sent = { push(bytes) {
    const m = decode(bytes), n = Number(m.get(5));
    if (m.get(2) === undefined || !m.has(5)) return;
    if (refuses) roots.push(encode(new Map([[1, [new Uint8Array(16), at(1), 1, 1]], [2, map({ 1: at(SOUL), 2: n, 3: 2, 4: refuses, 5: [new Uint8Array(16), at(1), 1, 1], 8: Buffer.from('the world\'s words') })]])));
    else if (m.get(2) === 'souls:follow') roots.push(encode(new Map([[1, [new Uint8Array(16), at(1), 1, 1]], [2, map({ 1: at(SOUL), 2: n, 3: 1, 4: at(500 + n), 5: [] })]])));
  } };
  const port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '12136-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-${SOUL}.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok)), ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000);
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    for (const end = Date.now() + 15_000; ;) {
      const v = await Promise.resolve().then(f).catch(() => null);
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  await until('signed in', async () => { const s = await ask('status'); return s.connected && !s.syncing; });

  const follow = async () => {
    const a = await ask('follow', { to: id(BO) });
    assert.equal(a.ok, true, JSON.stringify(a));
    await until('taken', async () => (await ask('receipt', { sequence: a.sequence })).receipt.answers.length > 0);
    return a;
  };
  let sequence = 40, k = 0;
  /** The world writes the end of the order `intent` on this Soul's body; resolves with the event as `events` has it. */
  const ends = async (intent, why) => {
    const s = sequence++;
    roots.push(encode(map({ 31: encode(map({ 1: 1, 2: map({ 1: s, 2: Date.now() * 1000, 3: map({ 1: 3 }), 4: map({ 1: 1, 2: at(SOUL) }), 5: map({ 1: 1 }), 6: at(ME), 7: [], 8: [map({ 1: 'souls:order-ended', 2: map({ 1: at(intent), 2: why, 8: at(BO) }) })] }) })) })));
    return until(`${why} ${s}`, async () => (await ask('events', { since: 0 })).events.find((e) => e.sequence === s && e.kind === 'followed'));
  };
  const waits = async (name) => (await ask('status')).listener?.next?.id === name;
  const now = async () => (await ask('next', { listener: `now${++k}`, now: true })).lines.filter((l) => l.kind === 'followed');

  for (const [why, says, next] of [['souls:no-way', /there is no way to walk there$/, /^`follow \S+` again, or walk to where they are: `act walk:\S+ --wait`$/],
    ['souls:order-expired', /its time was over/, /^`follow \S+` to go on/], ['souls:order-target-gone', /the one followed is gone$/, /`look`/]]) {
    const { sequence: s } = await follow(), name = `l${++k}`, asked = ask('next', { listener: name, start: true, seconds: 8 });
    await until('a listener waits', () => waits(name));
    await ends(500 + s, why);
    const { lines, timedOut } = await asked;
    assert.deepEqual([timedOut, lines.map((l) => [l.kind, l.what, l.whom, l.why])], [undefined, [['followed', 'ended', id(BO), why]]], why);
    assert.match(lines[0].note, says); assert.match(lines[0].try, next, why);
    assert.deepEqual(await now(), [], `${why}: once`);
  }
  // a default stream prints it too, with its command
  const { cursor } = await ask('events', { since: 0 }), one = await follow();
  await ends(500 + one.sequence, 'souls:no-way');
  const { lines } = await ask('stream', { stream: 'two', since: cursor, turns: true, kinds: ['followed'], seconds: 0 });
  assert.deepEqual(lines.map((l) => [l.what, l.why, typeof l.try]), [['ended', 'souls:no-way', 'string']]);
  await now();

  for (const why of ['souls:order-cancelled', 'souls:order-replaced', 'souls:order-displaced']) {
    const { sequence: s } = await follow(), e = await ends(500 + s, why);
    assert.deepEqual([e.what, e.why, e.try, await now()], ['ended', why, undefined, []], `${why}: the Soul's own doing`);
  }
  // a follow this Soul never asked for: the world keeps it while two walk hand in hand or carry something, and says itself how that ends
  assert.deepEqual([(await ends(9000, 'souls:no-way')).try, await now()], [undefined, []], 'the world\'s own');
  // an act the world refused on the way left the follow as it was: its end is still told
  for (const [op, o] of [['act', { verb: 'town:sit', target: id(BO) }], ['follow', { to: id(BO) }]]) {
    const { sequence: s } = await follow();
    refuses = 'place-no-ground';
    const a = await ask(op, o), { receipt } = await until(`${op} refused`, async () => { const r = await ask('receipt', { sequence: a.sequence }); return r.receipt.answers.length > 0 && r; });
    refuses = null;
    assert.deepEqual([a.sequence > s, receipt.answers.map((x) => x.answer)], [true, ['refused']], JSON.stringify(a));
    await ends(500 + s, 'souls:no-way');
    assert.deepEqual((await now()).map((l) => [l.what, l.why, typeof l.try]), [['ended', 'souls:no-way', 'string']], `${op}, refused on the way`);
  }
  // soulsimulation#12149: that sit was refused for what is wrong with the place: `can` says so before the next try
  const can = await ask('can', { intent: { verb: 'town:sit', this: id(BO) } });
  assert.deepEqual([can.can, can.reason, can.detail], ['no', 'place-no-ground', 'the world\'s words'], JSON.stringify(can));
  // and one it has already begun again when the listener comes: no news any more
  const last = await follow();
  await ends(500 + last.sequence, 'souls:no-way');
  const { note } = await follow();
  assert.match(note, /if the world ends it, your listener wakes you with why$/);
  assert.deepEqual(await now(), [], 'it follows again');
});
