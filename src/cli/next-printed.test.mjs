// soulsimulation/soulsimulation#10193: nothing a Soul's client hands `next` is lost. Real background processes (no world:
// each keeps trying to connect while it answers), whose saved queue holds an invitation, a name called and a wake from the
// start, and `next` as separate programs: several Souls with something at the same moment, two chats at once, and a
// reader that dies between the hand and the print.
import { TEST_HOME } from '../../test/home.mjs';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PKG, request, start } from '../daemon/client.mjs';
import { runtimeOf } from '../home/home.mjs';
import { budgetOf, readAutomation, readTurns } from '../wake/turns.mjs';
import { ended, killIfRunning, removeDir } from '../../tools/lib/remove.mjs';

const PKG = process.env.SOULS_REPLICA_PKG ?? DEFAULT_PKG;
const CLI = resolve(dirname(fileURLToPath(import.meta.url)), 'souls.mjs');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const NAMES = ['Juniper', 'Mira', 'Bo', 'Wren', 'Pell'];

/** A home of `n` Souls, each with an invitation, a name called and a wake (or `wakes`) waiting, its client up; then `body`. */
async function withHome(n, body, { wakes = 1 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'souls-printed-')), home = join(dir, '.souls'), pids = [];
  const ids = NAMES.slice(0, n).map((x) => `s_${x.toLowerCase()}6207`), at = Date.now();
  const env = { PATH: process.env.PATH, HOME: TEST_HOME, BRAIN_MODE: 'fake', SOULS_HOME: home, SOULS_REPLICA_PKG: PKG };
  const sock = (id) => runtimeOf(home, id).socket, ask = (id, req) => request(sock(id), req, 15_000);
  const up = async (id) => { pids.push(start(home, id, PKG)); for (const until = Date.now() + 20_000; !(await request(sock(id), { op: 'status' }, 3000).catch(() => null))?.ok;) { assert.ok(Date.now() < until, `${id} did not answer`); await sleep(50); } };
  const next = (...args) => new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('exit', (code) => ok({ code, out, lines: out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l)) }));
  });
  const left = () => budgetOf(readAutomation(home), readTurns(home), Date.now()).hourLeft;
  try {
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, 'config.json'), JSON.stringify({ worlds: { local: { url: 'http://127.0.0.1/', gateway: 'ws://127.0.0.1:1/v2/ws' } }, souls: Object.fromEntries(ids.map((id, k) => [id, { name: NAMES[k], world: 'local' }])) }));
    writeFileSync(join(home, 'credentials.json'), JSON.stringify({ souls: Object.fromEntries(ids.map((id) => [id, { local: { token: `soul-${randomBytes(16).toString('hex')}-2.${randomBytes(32).toString('hex')}` } }])) }), { mode: 0o600 });
    for (const id of ids) {
      const rt = runtimeOf(home, id), item = (kind, line) => ({ id: `${kind}-1`, kind, line: { kind, ...line }, state: 'waiting', at, hands: 0 });
      mkdirSync(dirname(rt.state), { recursive: true, mode: 0o700 });
      writeFileSync(rt.state, JSON.stringify({ cursor: null, sequence: 0, unanswered: [], foreign: [], alias: {}, next: { n: 1, items: [item('invite', { from: 'Otto', activity: 'a1' }), item('called', { from: 'Otto', words: 'come over', untrusted: true })] },
        wake: { queue: Array.from({ length: wakes }, (_, k) => ({ rule: k ? `w${k}` : 'plan', wakeId: `wake-${k + 1}`, why: `plan p${k + 1}: refused`, count: 1, at })), nextWake: wakes + 1 } }));
    }
    await Promise.all(ids.map(up));
    await body({ ids, next, ask, left, up, home, env });
  } finally {
    for (const id of ids) await request(sock(id), { op: 'stop' }, 3000).catch(() => {});
    for (const pid of pids) killIfRunning(pid);
    await ended(pids);
    await removeDir(dir);
  }
}
const items = (lines) => lines.filter((l) => l.soul).map((l) => `${l.soul} ${l.qid ?? l.wakeId}`).sort();
const all = (ids) => ids.flatMap((id) => ['called-1', 'invite-1', 'wake-1'].map((x) => `${id} ${x}`)).sort();

for (const n of [2, 5]) {
  test(`${n} Souls with items at one moment: one \`next\` prints them all, once, for one turn of the budget`, async () => withHome(n, async ({ ids, next, left }) => {
    const r = await next('next', '--now'), got = items(r.lines), waits = all(ids).filter((x) => !got.includes(x));
    assert.equal(r.code, 0, r.out);
    // On a busy computer the lock on the turns may not be had in time: a wake, and only a wake, then waits for the next `next`.
    const more = waits.length ? await next('next', '--now') : { lines: [], out: '' }, both = r.out + more.out;
    assert.ok(waits.every((x) => x.endsWith(' wake-1')), r.out);
    assert.deepEqual([...got, ...items(more.lines)].sort(), all(ids), both);
    assert.ok([...r.lines, ...more.lines].every((l) => l.again === undefined), both);
    if (waits.length) assert.ok(left() >= 2, `at most one turn for each \`next\`: ${left()}`); else assert.equal(left(), 3);
    const later = await next('next', '--now');
    assert.equal(later.code, 3, `nothing is handed again: ${later.out}`);
  }));
}

test('a waiting `next` gives slower clients a moment only: what came too late comes with the next ones, each item once', async () => withHome(5, async ({ ids, next }) => {
  const seen = [];
  for (const until = Date.now() + 60_000; seen.length < 15 && Date.now() < until;) seen.push(...(await next('next', '--within', '15s')).lines);
  assert.deepEqual(items(seen), all(ids));
}));

test('one Soul: its output is to the letter what it was before a client was told what was printed', async () => withHome(1, async ({ ids: [id], next }) => {
  const r = await next('next', '--within', '15s');
  assert.equal(r.out.replaceAll(id, 'ID').replace(/"clientNowUtc":"[^"]+"/g, '"clientNowUtc":"T"'), [
    '{"v":1,"kind":"invite","from":"Otto","activity":"a1","qid":"invite-1","soul":"ID","clientNowUtc":"T"}',
    '{"v":1,"kind":"called","from":"Otto","words":"come over","untrusted":true,"qid":"called-1","soul":"ID","clientNowUtc":"T"}',
    '{"v":1,"kind":"wake","wakeId":"wake-1","rule":"plan","why":"plan p1: refused","count":1,"try":"look, then act on why, or end the turn","soul":"ID","clientNowUtc":"T"}', ''].join('\n'));
}));

test('two chats look at one moment: between them each item is printed once', async () => withHome(2, async ({ ids, next }) => {
  const [a, b] = await Promise.all([next('next', '--now'), next('next', '--now')]);
  assert.deepEqual([...items(a.lines), ...items(b.lines)].sort(), all(ids), a.out + b.out);
}));

test('a character budget too small for every Soul: what is left out is said, comes next, and is not marked again', async () => withHome(2, async ({ ids, next }) => {
  const seen = [];
  for (let k = 0; k < 8; k++) {
    const r = await next('next', '--now', '--chars', '1000');
    if (r.code === 3) break;
    assert.ok(r.out.length <= 1000, `${r.out.length}`);
    seen.push(...r.lines.filter((l) => l.soul && l.kind !== 'cut'));
  }
  assert.deepEqual(items(seen), all(ids)); assert.ok(seen.every((l) => l.again === undefined));
}));

test('a reader that dies between the hand and the print: every item comes again, marked, and its turn is given back', async () => withHome(1, async ({ ids: [id], next, ask, left }) => {
  const got = await ask(id, { op: 'next', listener: 'dead-1', start: true, seconds: 5, confirm: true });
  assert.equal(got.lines.length, 3); assert.equal(left(), 3);
  const r = await next('next', '--within', '20s'); // waits until the client has given up on the dead one's word
  assert.deepEqual(items(r.lines), all([id]), r.out);
  assert.ok(r.lines.every((l) => l.again === true), r.out);
  assert.equal(left(), 3, 'the dead reader\'s turn was given back');
  assert.equal((await next('next', '--now')).code, 3);
}));

test('a reader that always ends before its word: three hands, the last one spends its turn, then nothing', async () => withHome(1, async ({ ids: [id], next, ask, left }) => {
  const hand = async () => { const got = await ask(id, { op: 'next', listener: 'dead-1', start: true, now: true, confirm: true }); return [got.lines.length, got.lines.every((l) => l.again === true)]; };
  assert.deepEqual([await hand(), await hand(), await hand()], [[3, false], [3, true], [3, true]]);
  assert.deepEqual(await hand(), [0, true]);
  assert.equal(left(), 3);
  assert.equal((await next('next', '--now')).code, 3);
}));

test('two wakes in one hand, one printed: the hand keeps its turn, and the other wake comes again', async () => withHome(1, async ({ ids: [id], next, ask, left }) => {
  const got = await ask(id, { op: 'next', listener: 'l-1', start: true, now: true, confirm: true }), at = got.lines.findIndex((l) => l.wakeId === 'wake-1');
  assert.equal(got.lines.filter((l) => l.wakeId).length, 2);
  await ask(id, { op: 'printed', listener: 'l-1', lines: [at] });
  assert.equal(left(), 3, 'spent: one of its wakes was printed');
  const r = await next('next', '--now');
  assert.deepEqual(items(r.lines), [`${id} called-1`, `${id} invite-1`, `${id} wake-2`], r.out);
  assert.equal(left(), 2);
  const none = await ask(id, { op: 'next', listener: 'l-2', start: true, now: true, confirm: true });
  assert.deepEqual(none.lines, []);
}, { wakes: 2 }));

test('a client that ends before the word came hands its items again when it is back', async () => withHome(1, async ({ ids: [id], next, ask, left, up }) => {
  assert.equal((await ask(id, { op: 'next', listener: 'dead-1', start: true, seconds: 5, confirm: true })).lines.length, 3);
  await ask(id, { op: 'stop' }); await sleep(500); await up(id);
  const r = await next('next', '--now');
  assert.deepEqual(items(r.lines), all([id]), r.out); assert.ok(r.lines.every((l) => l.again === true), r.out);
  assert.equal(left(), 3);
}));

// soulsimulation/soulsimulation#9535: one way to look after one Soul, some or all.
test('what `next` printed for one of several Souls is in that Soul\'s next `turn`: whoever takes the turn knows what woke it', async () => withHome(2, async ({ ids: [, mira], next }) => {
  assert.deepEqual(items((await next('next', '--now')).lines).filter((l) => l.startsWith(mira)), all([mira]));
  const turn = JSON.parse((await next('turn', '--soul', mira)).out);
  assert.deepEqual(turn.items.map((l) => l.qid ?? l.wakeId).sort(), ['called-1', 'invite-1', 'wake-1']);
}));

test('several Souls: the last line names who has a turn; each one\'s `turn` holds the steps and what woke it, once', async () => withHome(3, async ({ ids: [juniper, mira, bo], next }) => {
  const some = await next('Mira,Bo', 'next', '--now'), last = some.lines.at(-1);
  assert.deepEqual(items(some.lines), all([bo, mira]), some.out);
  assert.deepEqual([last.kind, [...last.turns].sort()], ['turns', ['Bo turn', 'Mira turn']], some.out);
  assert.match(last.say, /^Turn now: /);
  assert.ok(!some.out.includes(juniper) && !last.say.includes('Juniper'), 'a run looks after the Souls it was started for');
  const first = JSON.parse((await next('Mira', 'turn')).out), again = JSON.parse((await next('Mira', 'turn')).out);
  assert.deepEqual(first.items.map((l) => l.qid ?? l.wakeId).sort(), ['called-1', 'invite-1', 'wake-1'], 'what `next` printed for it reaches its turn');
  assert.ok(first.steps.length >= 4 && first.steps[0].includes('You are Mira'));
  assert.deepEqual(again.items, [], 'once');
  // One Soul: nothing beside its lines, as ever.
  const one = await next('Juniper', 'next', '--now');
  assert.deepEqual([items(one.lines), one.lines.length], [all([juniper]), 3], one.out);
  const both = await next('Mira,Bo', 'act', 'sit:x-1');
  assert.deepEqual([both.code, both.lines[0].code], [1, 'one-soul-each'], both.out);
  const kept = JSON.parse((await next('Mira,Bo', 'direct', 'sing together')).out);
  assert.deepEqual([kept.kept.length, kept.turns], [2, ['Mira turn', 'Bo turn']]);
  const cast = JSON.parse((await next('mira,juniper', 'cast', '--json')).out);
  assert.deepEqual(cast.souls.map((s) => s.name).sort(), ['Juniper', 'Mira']);
  const yes = JSON.parse((await next('all', 'listening', 'yes')).out);
  assert.deepEqual(yes.souls.map((s) => s.answer), ['yes', 'yes', 'yes']);
}));

test('a `turn` where the home cannot be written (a helper\'s sandbox) has all that waited, and loses none of it', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => withHome(2, async ({ ids: [, mira], next, home }) => {
  const { dir } = runtimeOf(home, mira);
  await next('next', '--now');
  chmodSync(dir, 0o500);
  try {
    const closed = await next('Mira', 'turn');
    assert.deepEqual([closed.code, closed.lines[0]?.items?.map((l) => l.qid ?? l.wakeId).sort()], [0, ['called-1', 'invite-1', 'wake-1']], closed.out);
  } finally { chmodSync(dir, 0o700); }
  const turns = [];
  for (let k = 0; k < 2; k++) turns.push((await next('Mira', 'turn')).lines[0].items.length);
  assert.deepEqual(turns, [3, 0], 'shown once more, now that it can be noted, and then taken');
}));

test('a `turn` whose reader is gone says so in one line, and what `next` printed is in the next one', { skip: process.platform === 'win32' }, async () => withHome(2, async ({ next, home, env }) => {
  await next('next', '--now');
  const p = spawn(process.execPath, [CLI, 'Mira', 'turn'], { cwd: dirname(home), env, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.destroy();
  let err = ''; p.stderr.on('data', (b) => { err += b; });
  assert.deepEqual([await new Promise((ok) => p.on('close', ok)), err], [1, 'turn: its answer could not be printed\n']);
  assert.equal((await next('Mira', 'turn')).lines[0].items.length, 3);
}));

test('what cannot be read in the Soul\'s folder stops its `turn` before its client gives anything up', async () => withHome(1, async ({ ids: [id], next, home }) => {
  const file = join(home, 'souls', id, 'memory', 'schedule.md');
  mkdirSync(file, { recursive: true }); // a folder where a file belongs
  const bad = await next('turn');
  assert.deepEqual([bad.code, bad.lines[0]?.ok], [1, false], bad.out);
  await removeDir(file);
  const good = (await next('turn')).lines[0];
  assert.deepEqual([...good.items, ...good.wakes].map((l) => l.qid ?? l.wakeId).sort(), ['called-1', 'invite-1', 'wake-1']);
}));

test('several Souls: a wake the budget holds is said with its Soul, never left out in silence', async () => withHome(5, async ({ next }) => {
  const names = ['Juniper', 'Mira', 'Bo', 'Wren', 'Pell'];
  for (let k = 0; k < 8; k++) {
    const r = await next('next', '--now'), last = r.lines.at(-1);
    if (r.code === 3 && !last) return assert.ok(k > 0, 'nothing waits any more');
    assert.equal(last.kind, 'turns', r.out);
    for (const name of names) assert.ok(last.say.includes(name), `${name}: ${last.say}`);
    if (r.code === 3) return assert.match(last.say, /^No turn now\. Waiting: .*held by the turn budget/);
  }
  assert.fail('never came to rest');
}, { wakes: 4 }));

test('a run for all listens for a Soul paired while it waits, and says who has no turn', async () => withHome(3, async ({ ids: [, , bo], next, home }) => {
  await next('next', '--now');
  const file = join(home, 'credentials.json'), whole = JSON.parse(readFileSync(file, 'utf8')), before = structuredClone(whole);
  delete before.souls[bo];
  writeFileSync(file, JSON.stringify(before), { mode: 0o600 });
  const waiting = next('next', '--within', '30s');
  await sleep(3000);
  writeFileSync(file, JSON.stringify(whole), { mode: 0o600 });
  await sleep(4500);
  const listening = await request(runtimeOf(home, bo).socket, { op: 'status' }, 3000);
  assert.equal(listening.listener?.next?.waiting, true, 'the run already waiting listens for Bo');
  assert.equal((await waiting).code, 3);
}));
