// soulsimulation/soulsimulation#10059: what a Soul in a build is told while the world forms a crew for each part. A small gateway serves a real
// client process (the kit's replica library, no world program) a build with this Soul and Bo in it, and the crew that holds a beam.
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
const id = (n) => `${HEX}-${n}`, at = (n) => [SCOPE, n], map = (o) => new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
const SITE = 2, BUILD = 3, ME = 4, BO = 5, CREW = 7, BEAM = 8;
const construction = (f) => JSON.parse(readFileSync(new URL(`../../kit/share/content/kinds/construction/${f}.json`, import.meta.url), 'utf8'));
const carry = construction('carry'), site = construction('rack_bay'), beam = construction('rack_beam'), activity = `${carry.kind}_activity`;
carry.state = { ...carry.state, member_steps: { default: 'assembly' } }; // the world runs its steps

/** The site with its build, this Soul and Bo in it (Bo not once `left`, this Soul not once `out`); with `crew`, the crew of both that holds the beam; with `placed`, the beam in its place. */
function building(version, { crew = false, left = false, out = false, placed = false } = {}) {
  const records = new Map();
  const place = Object.keys(site.slots).findIndex((s) => /beam/.test(s)) + 1;
  const put = (n, kind, parent, fields = {}, children = [], links = [], slot = null) => {
    const bytes = encode(new Map([[1, at(n)], [2, kind], ...(parent ? [[3, at(parent)]] : []), ...(slot ? [[4, slot]] : []), [5, map({ 1: 1 })], [6, map(fields)], [7, map({ 2: [n * 1_000_000, 0, 0] })], ...(links.length ? [[9, links]] : []), [10, children]]));
    const hash = Buffer.concat([Buffer.from([0x12, 32]), createHash('sha256').update(LABEL).update(bytes).digest()]);
    records.set(hash.toString('hex'), bytes);
    return hash;
  };
  const bodyAt = (n, soul) => put(n, 'souls:body', 1, {}, [], [[1, map({ 1: 'souls:body-of', 2: [at(n), at(soul)] })]]);
  const members = (all) => ({ 2: 2, 4: [...(out ? [] : [['mars:front', at(ME), at(90), 0, at(204)]]), ...(all ? [['mars:back', at(BO), at(91), 0, at(205)]] : [])] });
  const real = Date.now() * 1000, root = put(1, 'eden:ground', null, { [F_CLOCK_WORLD]: real, [F_CLOCK_REAL]: real, [F_CLOCK_RATE]: [1, 1] }, [put(SITE, site.kind, 1, {}, [put(BUILD, activity, SITE, members(!left)), ...(placed ? [put(BEAM, beam.kind, SITE, {}, [], [], place)] : [])]), bodyAt(ME, 90), bodyAt(BO, 91),
    ...(crew ? [put(CREW, activity, 1, { ...members(true), 158: at(BUILD) }, [put(BEAM, beam.kind, CREW)])] : [])]);
  return { version, root: Uint8Array.from(root), records };
}

test('in a build, look names the part the Soul holds; a part\'s crew that ends is no Soul leaving the build, and does not say again that the world runs it', async (t) => {
  const wire = await import(pathToFileURL(join(PKG, 'replica.js')).href);
  wire.initSync({ module: readFileSync(join(PKG, 'replica_bg.wasm')) });
  const roots = { now: building(1) }, port = await gateway(t, wire, roots);
  const root = realpathSync(mkdtempSync(join(tmpdir(), '10059-'))), home = join(root, '.souls'), soul = 's_wren', rt = runtimeOf(home, soul);
  for (const d of [join(home, 'kinds'), join(home, 'souls', soul, 'memory'), dirname(rt.state)]) mkdirSync(d, { recursive: true });
  for (const [name, entry] of Object.entries({ carry, rack_bay: site, rack_beam: beam })) writeFileSync(join(home, 'kinds', `${name}.json`), JSON.stringify(entry));
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: `http://127.0.0.1:${port}/`, gateway: `ws://127.0.0.1:${port}/` } }, souls: { [soul]: { name: 'Wren', world: 'local' } }, default: soul }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [soul]: { local: { token: `soul-${HEX}-90.${'cd'.repeat(32)}` } } } }), { mode: 0o600 });
  const out = openSync(rt.log, 'a', 0o600);
  const child = spawn(process.execPath, [fileURLToPath(new URL('./daemon.mjs', import.meta.url)), '--home', home, '--soul', soul, '--pkg', PKG], { cwd: rt.dir, stdio: ['ignore', out, out], env: { PATH: process.env.PATH, BRAIN_MODE: 'fake' } });
  closeSync(out);
  const gone = new Promise((ok) => child.on('exit', ok)), ask = (op, o = {}) => request(rt.socket, { op, ...o }, 15_000);
  t.after(async () => { await ask('stop').catch(() => child.kill()); await gone; await removeDir(root); });
  const until = async (what, f) => {
    let last;
    for (const end = Date.now() + 15_000; ;) {
      const v = await Promise.resolve().then(f).catch((e) => { last = e; return null; });
      if (v) return v;
      assert.ok(child.exitCode === null && Date.now() < end, `${what}: ${last ?? ''} ${readFileSync(rt.log, 'utf8').slice(-1200)}`);
      await new Promise((ok) => setTimeout(ok, 50));
    }
  };
  let seen;
  const look = () => ask('look', { fresh: true }), shows = (what, want) => until(what, async () => { const a = seen = await look(); return want(a) ? a : null; }).catch((e) => { throw new Error(`${e.message} last look: ${JSON.stringify(seen)}`); });

  const idle = await shows('in the build', (a) => a.in?.[0]?.includes('2 members'));
  assert.deepEqual([idle.doing, idle.holding], ['standing', 'nothing']);
  roots.now = building(2, { crew: true });
  const busy = await shows('the beam in hand', (a) => a.doing !== 'standing');
  assert.match(busy.doing, new RegExp(`^holding .+ \\(${id(BEAM)}\\) with .+, for .+$`));
  assert.deepEqual(busy.holding.map((h) => [h.id, h.with.length]), [[id(BEAM), 1]]);
  assert.equal((await ask('status', { cast: true })).cast.doing, busy.doing, 'cast and the owner\'s page say the same');

  // One who listens is told of the part once it is in (not read while it was carried), over `next` and `stream` alike; the rest in build-parts.test.mjs.
  roots.now = building(3, { placed: true });
  await shows('the beam in its place', (a) => a.doing === 'standing');
  // soulsimulation#10193: a reader whose word never comes leaves it for the next one; the command itself is told it once.
  const unsaid = await ask('next', { listener: 'dead', now: true, confirm: true });
  assert.deepEqual([unsaid.confirm, unsaid.lines.map((l) => l.what)], [true, ['part']]);
  assert.deepEqual((await ask('next', { listener: 'dead', now: true, confirm: true })).lines.map((l) => [l.what, l.again]), [['part', true]]);
  await ask('printed', { listener: 'dead', lines: [] }); // it printed something else
  const program = () => new Promise((ok) => {
    const p = spawn(process.execPath, [fileURLToPath(new URL('../cli/souls.mjs', import.meta.url)), 'next', '--now'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env: { PATH: process.env.PATH, HOME: root, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG } });
    let said = '';
    p.stdout.on('data', (d) => { said += d; });
    p.on('exit', (code) => ok([code, said.split('\n').filter(Boolean).map((l) => JSON.parse(l))]));
  });
  const [code, printed] = await program();
  assert.deepEqual([code, await program()], [0, [3, []]]);
  const heard = async () => (await ask('next', { listener: 'one', now: true })).lines.filter((l) => l.what === 'part');
  const [line, more] = printed.filter((l) => l.what === 'part');
  assert.match(line.note, /^.+ is in, carried by you and .+; 1 of \d+ places filled$/);
  assert.deepEqual([line.in, more, await heard(), (await ask('stream', { stream: 'two', since: 0, turns: true, seconds: 0 })).lines.filter((l) => l.what === 'part')], [[id(BEAM)], undefined, [], []]);
  roots.now = building(4, { crew: true });
  await shows('in hand again', (a) => a.doing !== 'standing');

  // An event of the world: `who` (a body) and activity `n`; as `events` shows it.
  let sequence = 40;
  const send = (name, who, n, more = {}) => {
    const s = sequence++, entry = map({ 1: s, 2: Date.now() * 1000, 3: map({ 1: 3 }), 4: map({ 1: 1, 2: at(who) }), 5: map({ 1: 1 }), 6: at(n), 7: [], 8: [map({ 1: name, 2: map({ 1: at(n), ...more }) })] });
    roots.push(encode(map({ 31: encode(map(name.startsWith('souls:order') ? { 1: 1, 2: entry } : { 1: 9, 2: encode(entry), 3: Buffer.from('') })) }))); // news of an activity is addressed to its members; an order's end is an entry of the world
    return s;
  };
  const says = async (name, who, n) => {
    const s = send(name, who, n);
    return until(`${name} ${s}`, async () => (await ask('events', { since: 0 })).events.find((e) => e.sequence === s));
  };
  const part = await says('souls:activity-left', BO, CREW);
  assert.deepEqual([part.what, part.parent_activity, part.next], ['left', id(BUILD), undefined]);
  assert.match(part.note, /is done in the crew for this part, and still in the build$/);
  assert.equal((await says('souls:activity-left', ME, CREW)).note, 'you are done in the crew for this part, and still in the build');
  const end = await says('souls:activity-ended', BO, CREW);
  assert.deepEqual([end.note, end.next], ['the crew for this part is over, not the build', undefined]);
  // the build's own events keep the one command, and a Soul that left the build is said to have left
  assert.match((await says('souls:activity-started', BO, BUILD)).next, /the world walks you to your place and runs the steps: end your turn; `next` wakes you for what is in the way or missing, and when it is over; if your owner wants the end told in this same turn, run `next --within 9m`/);
  // A `wait` held by hand: the crews that form and part end none (they ended 359 in an hour), and it says that none is needed.
  await ask('wait', { seconds: 0 });
  const held = ask('wait', { seconds: 3 });
  for (const what of ['joined', 'started', 'left', 'ended']) await says(`souls:activity-${what}`, BO, CREW);
  send('souls:order-ended', ME, ME, { 2: 'souls:order-cancelled', 8: at(BO) }); // the world ends the walk it gave: 31 of these ended a `wait` in one take-down
  for (const why of ['souls:follow-lost-place', 'souls:no-way']) send('souls:order-ended', ME, ME, { 2: why, 8: at(BO) }); // and those it did not get to
  await until('their ends', async () => (await ask('events', { since: 0 })).events.filter((e) => e.kind === 'followed').length === 3);
  send('souls:member-waiting', BO, BUILD, { 2: Buffer.from('member.crew-held-up'), 3: Buffer.from('Bo is not at its place yet') }); // its node says what the build waits for: these ended 32 of 99 waits
  await until('a wait of its crew', async () => (await ask('events', { since: 0 })).events.some((e) => e.what === 'crew-waits'));
  const waited = await held;
  assert.deepEqual([waited.timedOut, waited.events.filter((e) => e.kind !== 'synced').map((e) => e.what)], [true, ['joined', 'started', 'left', 'ended', 'ended', 'ended', 'ended', 'crew-waits']], 'they are told, once it ends by itself');
  assert.match(waited.next, /^the work goes on by itself: end your turn, with no more `wait`; .* wakes you for what is in the way or missing, and when it is over; if your owner wants .*$/);
  // soulsimulation#12136: nor do they wake a listener, whoever asked for the follow
  roots.sent = { push(bytes) { const m = decode(bytes); if (m.get(2) === 'souls:follow') roots.push(encode(new Map([[1, [new Uint8Array(16), at(1), 1, 1]], [2, map({ 1: at(90), 2: Number(m.get(5)), 3: 1, 4: at(700), 5: [] })]]))); } };
  const mine = await ask('follow', { to: id(BO) });
  await until('its follow is taken', async () => (await ask('receipt', { sequence: mine.sequence })).receipt.answers.length > 0);
  const followed = async () => (await ask('events', { since: 0 })).events.filter((e) => e.kind === 'followed').length, before = await followed();
  for (const intent of [700, ME]) send('souls:order-ended', ME, ME, { 1: at(intent), 2: 'souls:no-way', 8: at(BO) });
  await until('both ends', async () => (await followed()) === before + 2);
  assert.deepEqual((await ask('next', { listener: 'three', now: true })).lines.filter((l) => l.kind === 'followed'), []);
  roots.now = building(5, { crew: true, left: true });
  await shows('Bo out of the build', (a) => a.in?.[0]?.includes('1 member'));
  assert.match((await says('souls:activity-left', BO, CREW)).note, /left the carry$/);

  // `stream --all` names the others beside their ids, and one who is out of the build is not told to ask a member for a place in it
  const lines = (await ask('stream', { stream: 'all', since: 0, kinds: ['member'], seconds: 0 })).lines.filter((l) => l.kind === 'member' && l.what === 'left');
  const of = (n) => lines.find((l) => l.who === id(n))?.name;
  assert.ok(of(BO) && !of(BO).includes(HEX), JSON.stringify(lines));
  assert.equal(of(ME), 'you');
  roots.now = building(6, { out: true });
  const gone2 = await shows('out of the build', (a) => !a.in?.length);
  assert.doesNotMatch(JSON.stringify(gone2.work ?? []), /I can help/);
});
