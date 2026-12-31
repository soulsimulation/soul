// soulsimulation/soulsimulation#8243: a Soul's copy kept by applying the stream's entries (souls#7611,
// SOULS_APPLY_ENTRIES=1) on a real local world: N2's test world (an import-eden world: the open ground and a turned
// building) seeded with one Soul, a creator and the library entries it uses (a body, a candle), served by `worldd
// serve` behind the real gateway. The stream sends the Soul the entries of the bodies near it, its own walk's among
// them; a candle is a thing, and what changes it reaches the Soul's copy by a compare. The creator's client follows by
// hash (a creator's always does): at a still moment its copy is the world's whole read. A plain look after the Soul's
// own walk is the walk's end: `served/ground-walk.test.mjs`, the stream applied. Run with the kit's programs (`node
// tools/test.mjs`) or WORLDD, GATEWAYD, TESTWORLD and SOULS_REPLICA_PKG naming a build. Fake minds; its own folder
// under the OS temp dir. APPLIED_REPORT=1 prints what each test saw.

import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request } from './client.mjs';
import { CURRENT_MS } from '../check/check.mjs';
import { FRESH_MS } from './age.mjs';
import { runtimeOf } from '../home/home.mjs';
import { stopThenRemove } from '../../kit/share/v2/tools/teardown/stop.mjs';
import { ready } from '../../test/there.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const v2 = resolve(here, '../..');
const bin = (n) => process.env[n.toUpperCase()] ?? join(v2, 'target/debug', n);
const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const SOULS = join(here, '../cli/souls.mjs');
const GOD = join(here, '../creator/souls-god.mjs');
const REPORT = process.env.APPLIED_REPORT === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dir = mkdtempSync(join(tmpdir(), 'souls-8243-'));
const procs = [];
const creator = `${randomBytes(16).toString('hex')}-1`;
const ENTRIES = [['body-humanoid.json', 'body/humanoid.json'], ['lights-candle.json', 'lights/candle.json']];
let soul, god, soulHome, godHome, ground;
const outs = {};

function run(path, args, ready) {
  const p = spawn(path, args, { stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake' } });
  procs.push(p);
  return new Promise((ok, fail) => {
    let out = '';
    const take = (d) => { out += d; outs[path.split('/').pop()] = out.slice(-3000); const m = ready?.exec(out); if (m) ok({ p, m }); };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('exit', (c) => (ready ? fail(new Error(`${path} ended (${c}): ${out.slice(-2000)}`)) : ok({ code: c, out })));
  });
}
function tails() {
  let log = '';
  try { log = readFileSync(soul.log, 'utf8'); } catch { /* not started yet */ }
  return `the Soul's daemon.log:\n${log.split('\n').slice(-60).join('\n')}`.replaceAll(dir, '<fixture>');
}
async function waitFor(f, ms = 30_000) {
  for (const until = Date.now() + ms; ;) {
    let v;
    try { v = await f(); } catch { /* not listening yet */ }
    if (v) return v;
    if (Date.now() > until) throw new Error(`timed out\n${tails()}`);
    await sleep(25);
  }
}
const env = (home) => ({ PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG, SOULS_APPLY_ENTRIES: '1' });
/** A command run as its own program: its last line once it ends. */
const cli = (path, home, args) => new Promise((ok) => {
  const p = spawn(process.execPath, [path, ...args], { env: env(home), stdio: ['ignore', 'pipe', 'ignore'] });
  procs.push(p);
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('exit', () => { try { ok(JSON.parse(out.trim().split('\n').at(-1))); } catch { ok({ out }); } });
});
function homeFor(name, id, token, gateway) {
  const home = join(dir, name, '.souls');
  mkdirSync(join(home, 'kinds'), { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway } }, ...(id.startsWith('s_') ? { souls: { [id]: { name: `Wren ${name}`, world: 'local' } } } : {}) }));
  writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: { [id]: { local: { token } } } }), { mode: 0o600 });
  chmodSync(join(home, 'credentials.json'), 0o600);
  for (const [to, from] of ENTRIES) writeFileSync(join(home, 'kinds', to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  return home;
}

const ask = (rt, req) => request(rt.socket, req, 10_000);
const placed = (answer) => { assert.equal(answer.ok, true, JSON.stringify(answer)); return Object.values(answer.names)[0]; };
/** What the Soul's copy shows of thing `id`, from a read that does not ask the world first. */
const shown = async (id) => { const t0 = performance.now(), a = await ask(soul, { op: 'inspect', this: id }); return { t0, a, state: JSON.stringify(a.state ?? null) }; };
/** The Soul's daemon between syncs, and the creator's brought current (a creator's command asks the world first). */
const both = async () => {
  await cli(GOD, godHome, ['describe', ground]);
  // the describe may leave a compare under way: it is waited out, or each round would find the one it began itself
  for (const end = Date.now() + 5000; Date.now() < end && (await ask(god, { op: 'status', peek: true })).syncing;) await sleep(50);
  const [s, g] = await Promise.all([ask(soul, { op: 'status' }), ask(god, { op: 'status' })]);
  return { s, g, same: !s.syncing && !g.syncing && Object.keys(s.roots).length > 0 && Object.entries(s.roots).every(([k, h]) => g.roots[k] === h) };
};
/** Both copies the same, waited for. */
const level = async (ms) => {
  let b;
  const of = (s) => ({ at: s.at, syncing: s.syncing, roots: s.roots, compares: s.apply.compares, why: s.apply.why });
  return waitFor(async () => { b = await both(); return b.same && b; }, ms).catch((e) => { throw new Error(`the two copies differ: ${JSON.stringify([of(b.s), of(b.g)])}\n${e.message}`); });
};

before(async () => {
  const made = await run(bin('testworld'), ['--seed', '1', '--things', '0', '--out', dir]);
  assert.equal(made.code, 0, made.out);
  const folder = join(dir, 'world'), entries = join(dir, 'entries');
  mkdirSync(entries);
  for (const [to, from] of ENTRIES) writeFileSync(join(entries, to), readFileSync(resolve(v2, 'kit/share/content/kinds', from)));
  const seeded = await run(bin('worldd'), ['seed', '--facts', join(dir, 'testworld-s1-t0.facts.json'), '--dir', folder, '--souls', '1', '--at', '5,5', '--entries', entries, '--creator', creator]);
  assert.equal(seeded.code, 0, seeded.out);
  const soulToken = readFileSync(join(folder, 'souls.tokens'), 'utf8').trim().split('\n')[0];
  const godToken = `creator-${creator}.${randomBytes(32).toString('hex')}`;
  appendFileSync(join(folder, 'tokens'), `creator-${creator} ${createHash('sha256').update(godToken).digest('hex')}\n`);
  await run(bin('worldd'), ['serve', '--dir', folder], /listening /);
  const { m } = await run(bin('gatewayd'), ['--listen', '127.0.0.1:0', '--world', join(folder, 'gateway.sock'), '--tokens', join(folder, 'tokens'), '--build', `1220${'ab'.repeat(32)}`, '--entries', join(folder, 'entries')], /listening (\S+)\n/);
  const soulId = `s_${soulToken.split('.')[0].slice('soul-'.length)}`;
  soulHome = homeFor('soul', soulId, soulToken, `ws://${m[1]}/v2/ws`);
  godHome = homeFor('god', `c_${creator}`, godToken, `ws://${m[1]}/v2/ws`);
  soul = runtimeOf(soulHome, soulId);
  god = runtimeOf(godHome, `c_${creator}`);
  await cli(SOULS, soulHome, ['status']);
  await cli(GOD, godHome, ['status']);
  for (const rt of [god, soul]) await ready(rt);
  assert.equal((await cli(SOULS, soulHome, ['act', 'life:join'])).ok, true);
  await waitFor(async () => { const s = await ask(soul, { op: 'status' }); return s.connected && !s.syncing && s.unanswered.length === 0 && typeof s.hearing === 'string' && s.viewGrants > 0; });
  ground = (await cli(GOD, godHome, ['describe'])).nodes.find((n) => /:ground$/.test(n.kind)).id;
});

after(async () => {
  if (REPORT) console.log(`{"test":"log"}\n${tails().split('\n').map((l) => `LOG ${l}`).join('\n')}`);
  if (REPORT) for (const [k, v] of Object.entries(outs)) console.log(v.split('\n').map((l) => `LOG ${k}: ${l}`).join('\n'));
  for (const rt of [soul, god]) if (rt) await request(rt.socket, { op: 'stop' }).catch(() => {});
  await stopThenRemove(procs, dir);
});

test('#8243: the Soul applies its walk\'s entries; its copy is the world\'s whole read by them, no compare repairing it', { timeout: 120_000 }, async () => {
  const far = placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '22,0,5']));
  await level();
  const s0 = await ask(soul, { op: 'status' });
  assert.equal(s0.apply.on, true);
  const walked = await cli(SOULS, soulHome, ['act', far, '--wait']);
  assert.equal(walked.phase ?? walked.final ?? walked.result, 'done', JSON.stringify(walked));
  const end = await ask(soul, { op: 'status' });
  const now = await level(15_000);
  if (REPORT) console.log(JSON.stringify({ test: 'applied', before: s0.apply, end: end.apply, now: now.s.apply }));
  assert.ok(end.apply.applied > s0.apply.applied, `the walk's entries applied: ${JSON.stringify(end.apply)}`);
  assert.equal(now.s.apply.repaired, end.apply.repaired, `the copy the world's with no compare repairing it: ${JSON.stringify({ end: end.apply, now: now.s.apply })}`);
});

test('#8243: a plain read is never called more current than its last compare, while the Soul\'s walk is applied', { timeout: 120_000 }, async () => {
  const [to, back, candle] = [
    placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '5,0,6'])),
    placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '21,0,6'])),
    placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '13,0,12']))];
  await level();
  const rounds = [], ages = [];
  // Each walk is about 16 m: its entries are applied all the while.
  for (const target of [to, back]) {
    let done = false;
    const going = cli(SOULS, soulHome, ['act', target, '--wait']).then((x) => { done = true; return x; });
    await sleep(1000);
    // A read without the change can be told apart only while entries are applied, which is not every time: five tries
    // a walk (on #305's head, about one in three told it).
    for (let n = 0; n < 5 && !done; n++) {
      // Just after a compare ended (a read after CURRENT_MS starts one behind it), the creator lights or puts out a
      // candle: a thing's change, which no entry the Soul is sent brings.
      const was = (await shown(candle)).state, c0 = (await ask(soul, { op: 'status' })).apply.compares;
      await waitFor(async () => (await ask(soul, { op: 'status' })).apply.compares > c0, 15_000);
      const set = await ask(god, { op: 'edit', ops: [{ op: 'set', node: candle, field: 28, value: rounds.length % 2 ? 0 : 1 }] });
      assert.equal(set.ok, true, JSON.stringify(set));
      const changedBy = performance.now(); // the world changed it before the creator had its answer
      const reads = [];
      while (performance.now() - changedBy < FRESH_MS + 4000) {
        const r = await shown(candle);
        reads.push({ ms: Math.round(r.t0 - changedBy), age: r.a.age, stale: Boolean(r.a.stale), changed: r.state !== was });
        if (r.state !== was) break;
        await sleep(40);
      }
      rounds.push(reads);
    }
    // With the compares at their pace, connected, no read is stale while a walk is applied: the compare runs often
    // enough to keep a read inside FRESH_MS.
    for (let n = 0; n < 12; n++) { const r = await ask(soul, { op: 'status' }); ages.push({ age: r.age, stale: Boolean(r.stale) }); await sleep(250); }
    assert.equal((await going).phase, 'done');
  }
  const told = rounds.flatMap((reads, n) => reads.filter((r) => !r.changed && r.age < r.ms).map((r) => ({ round: n, ...r })));
  if (REPORT) console.log(JSON.stringify({ test: 'age', rounds: rounds.map((r) => r.map((x) => `${x.ms}/${x.age}${x.changed ? '*' : ''}`).join(' ')), told: told.length, ages: ages.map((a) => a.age) }));
  assert.ok(rounds.every((reads) => reads.at(-1).changed), `a plain read shows each change once a compare brought it: ${JSON.stringify(rounds)}`);
  // Each read that did not show it says its copy was confirmed before the change: its age at least the time since.
  assert.deepEqual(told, [], `reads without the creator's change were called more current than they were: ${JSON.stringify(told)}`);
  assert.deepEqual(ages.filter((a) => a.stale), [], JSON.stringify(ages));
});

const SEAL_MS = 250; // the world seals the copy it answers compares from at most this often (`v2/crates/worldd/src/syncs.rs`)
test('#8243: a compare just after a change is answered from the world\'s last seal: the read that misses it says an age that covers it', { timeout: 120_000 }, async (t) => {
  const [candle, other] = [
    placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '6,0,9'])),
    placed(await cli(GOD, godHome, ['place', 'eden:candle', '--in', ground, '--at', '8,0,9']))];
  await level();
  const lit = (node, n) => ask(god, { op: 'edit', ops: [{ op: 'set', node, field: 28, value: n % 2 ? 0 : 1 }] });
  const reads = [];
  // Five more, twice at most, and not three: a round costs about three seconds, and on a busy machine one in several is of use.
  for (let n = 0; n < 5 || (n < 15 && (n % 5 || reads.every((r) => r.changed))); n++) {
    await sleep(CURRENT_MS + 300); // so that the Soul's own read below asks the world
    const was = (await shown(candle)).state;
    await sleep(CURRENT_MS + 300);
    // The world seals its copy for the creator's compare; the change after it waits for the next seal, 250 ms on. The seal
    // that holds the first change is made after that was sent, and maybe before its answer is here: counted from the sending.
    const sealing = performance.now();
    assert.equal((await lit(other, n)).ok, true);
    await ask(god, { op: 'inspect', this: other, fresh: true });
    assert.equal((await lit(candle, n)).ok, true);
    const changedBy = performance.now();
    await ask(soul, { op: 'inspect', this: candle, fresh: true });
    const r = await shown(candle);
    reads.push({ ms: Math.round(r.t0 - changedBy), age: r.a.age, changed: r.state !== was, sealed: Math.round(r.t0 - sealing) });
    await waitFor(async () => (await shown(candle)).state !== was, 15_000);
  }
  if (REPORT) console.log(JSON.stringify({ test: 'seal', reads }));
  // An edit is answered once it is on the disk. Where that takes until the next seal, a read shows the change, rightly.
  // Such a round is no use, and none of use in fifteen shows nothing: red with why, but where the client is made slow on purpose.
  const slow = reads.every((r) => r.changed && r.sealed >= SEAL_MS), said = slow ? `this machine is too slow for it, no edit was done within ${SEAL_MS} ms of the seal in ${reads.length} rounds` : 'a read misses the change in some round';
  if (slow && process.env.SOULS_SLOWED === '1') return t.skip(`${said}: ${JSON.stringify(reads)}`);
  assert.ok(reads.some((r) => !r.changed), `${said}: ${JSON.stringify(reads)}`);
  assert.deepEqual(reads.filter((r) => !r.changed && r.age < r.ms), [], JSON.stringify(reads));
});
