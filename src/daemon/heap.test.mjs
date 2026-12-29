import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { givesBack } from './heap.mjs';

const HEAP = new URL('./heap.mjs', import.meta.url).href, DAEMON = fileURLToPath(new URL('./daemon.mjs', import.meta.url));
const node = (...args) => spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 120_000, env: { PATH: process.env.PATH ?? '' } });

// a process that keeps the same things and makes garbage that lives a while, so only a whole collection takes it: the most its heap reached, over what it keeps
const reached = (limited) => {
  const r = node('--expose-gc', '--input-type=module', '-e', `
    import { limitHeapGrowth } from ${JSON.stringify(HEAP)};
    if (${limited}) limitHeapGrowth();
    const some = (n) => Array.from({ length: n }, (_, i) => ({ id: 'x' + i, at: [i, i + 1, i + 2], pose: { p: i * 1.5 } }));
    const used = () => process.memoryUsage().heapUsed, kept = some(200_000), lately = [];
    gc(); gc(); const held = used(); let most = 0;
    for (let k = 0; k < 8000; k++) { lately[k % 100] = some(1_000); most = Math.max(most, used()); await new Promise((ok) => setImmediate(ok)); }
    console.log(kept.length && most / held);`);
  assert.equal(r.status, 0, r.stderr);
  return Number(r.stdout);
};

test('garbage lifts the heap about half as far as without it', () => {
  const limited = reached(true), free = reached(false);
  assert.ok(limited < free * 0.65, `${limited.toFixed(2)} times what it holds with it, ${free.toFixed(2)} without`);
});

test('the daemon sets it before anything else', () => {
  const told = `data:text/javascript,${encodeURIComponent(`import v8 from 'node:v8'; import { syncBuiltinESMExports } from 'node:module';
    v8.setFlagsFromString = (flag) => process.stdout.write(flag); syncBuiltinESMExports();`)}`;
  const r = node('--import', told, DAEMON);
  assert.match(r.stderr, /^usage: daemon\.mjs/);
  assert.equal(r.stdout, '--heap-growing-percent=30');
});

// soulsimulation/soulsimulation#6444: between two commands of a mind the garbage goes back.
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** A giver-back whose collections are counted, quiet after 60 ms, its room worth it, asked after each beat of 5 ms. */
const counted = (t, more = {}) => {
  const c = { runs: 0, said: [], counts: [] };
  Object.assign(c, givesBack({ quietMs: 60, room: () => 32 * 1048576, collect: Promise.resolve(async () => { c.runs++; }), log: (l) => c.said.push(l), count: (name, ms) => c.counts.push(name), ...more }));
  if (!more.now) { const beat = setInterval(c.look, 5); t.after(() => clearInterval(beat)); }
  return c;
};
/** The same on a clock of its own, so that a slow machine changes nothing: `pass(ms)` lets the time go by, a beat every 5 ms. */
const clocked = (t, more = {}) => {
  let at = 0;
  const c = counted(t, { now: () => at, ...more });
  c.pass = async (ms) => { for (let k = 0; k < ms; k += 5) { at += 5; c.look(); for (let i = 0; i < 3; i++) await new Promise((ok) => setImmediate(ok)); } };
  return c;
};

test('a quiet time gives back once, and again only after another command', async (t) => {
  const c = clocked(t);
  await c.pass(55);
  assert.equal(c.runs, 0, 'not before it is up');
  await c.pass(145);
  assert.equal(c.runs, 1, 'once, however long nothing is asked');
  await c.during('look', async () => {});
  await c.pass(200);
  assert.equal(c.runs, 2);
  assert.deepEqual([c.counts, c.said], [['give-back', 'give-back'], []], 'its time is counted, and nothing logged');
});

test('never while a command runs or the Soul is in the middle of something; one that waits for its next event is quiet', async (t) => {
  let inUse = true, letGo;
  const c = clocked(t, { inUse: () => inUse });
  const long = c.during('act', () => new Promise((ok) => { letGo = ok; }));
  await c.pass(150);
  assert.equal(c.runs, 0, 'a command runs');
  letGo(); await long;
  await c.pass(150);
  assert.equal(c.runs, 0, 'its act goes on');
  inUse = false;
  await c.pass(20);
  assert.equal(c.runs, 0, 'the quiet time begins when it is over');
  await c.during('next', () => c.pass(150));
  assert.equal(c.runs, 1, 'the mind waits in `next`');
});

test('a Soul asked again before the quiet time is up never gives back', async (t) => {
  const c = clocked(t);
  for (let k = 0; k < 10; k++) { await c.during('look', async () => {}); await c.pass(55); }
  assert.equal(c.runs, 0);
});

test('something large let go while nothing was asked goes back too, once, however small the room; not in the middle of something', async (t) => {
  let inUse = false;
  const c = clocked(t, { room: () => 1048576, inUse: () => inUse });
  await c.pass(150);
  assert.equal(c.runs, 0, 'a small room alone is not worth it');
  c.again();
  await c.pass(150);
  assert.equal(c.runs, 1, 'once');
  inUse = true; c.again();
  await c.pass(150);
  assert.equal(c.runs, 1, 'the Soul is in the middle of something');
  inUse = false;
  await c.pass(150);
  assert.equal(c.runs, 2, 'and once that is over');
  await c.during('look', async () => {});
  await c.pass(150);
  assert.equal(c.runs, 2, 'a later command is judged by the room again');
});

test('a small room is left as it is, and a Node without the collection says nothing', async (t) => {
  const small = clocked(t, { room: () => 1048576 }), without = clocked(t, { collect: Promise.resolve(null) });
  for (const c of [small, without]) await c.pass(150);
  assert.deepEqual([small.runs, small.said, without.runs, without.said], [0, [], 0, []]);
});

test('one that does not answer, fails, or holds the client too long is the last, said once; the beats go on meanwhile', async (t) => {
  const never = () => new Promise(() => {}), fails = async () => { throw new Error('not here'); }, slow = () => pause(80);
  for (const [how, want] of [[never, /failed \(no answer in 100 ms\)/], [fails, /failed \(not here\)/], [slow, /held the client for \d+ ms/]]) {
    let asked = 0, beats = 0;
    const c = counted(t, { answerMs: how === never ? 100 : 10_000, mostMs: 50, collect: Promise.resolve(() => { asked++; return how(); }) }), beat = setInterval(() => { beats++; }, 5);
    for (let k = 0; k < 3; k++) { await c.during('look', async () => {}); await pause(200); }
    clearInterval(beat);
    assert.equal(asked, 1);
    assert.equal(c.said.length, 1, c.said.join('; '));
    assert.match(c.said[0], want);
    assert.ok(beats > 5, `${beats} beats`);
  }
});

test('on this Node the collection is there without a flag, and gives back what answers left', async () => {
  const r = node('--input-type=module', '-e', `
    import { collector, limitHeapGrowth, ROOM_WORTH } from ${JSON.stringify(HEAP)};
    import { getHeapSpaceStatistics } from 'node:v8';
    limitHeapGrowth();
    const room = () => getHeapSpaceStatistics().find((s) => s.space_name === 'new_space').space_size;
    const kept = []; for (let k = 0; k < 4000 && room() < ROOM_WORTH; k++) { kept[k % 40] = Array.from({ length: 5000 }, (_, i) => ({ id: 'x' + i, at: [i, k] })); await new Promise((ok) => setImmediate(ok)); }
    kept.length = 0;
    const was = room(), heap = process.memoryUsage().heapTotal, run = await collector();
    await run();
    console.log(JSON.stringify({ worth: was >= ROOM_WORTH, was, room: room() / was, heap: process.memoryUsage().heapTotal / heap }));`);
  assert.equal(r.status, 0, r.stderr);
  const got = JSON.parse(r.stdout);
  assert.equal(r.stderr, '', 'nothing is said of a debugger');
  assert.ok(got.worth && got.room < 0.5 && got.heap < 0.6, r.stdout);
});
