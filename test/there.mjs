// What a test waits for before it asks: the fact itself, never a time that is mostly long enough. A client answers before
// all it can be asked about is here. Its sign-in, the world's copy, the kinds and its own file each come on their own, in
// their own time, and a slow disk or a far world puts them seconds apart. One place for it, so a test has one line to say.

import { strict as assert } from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { clockOf } from '../src/clock/clock.mjs';
import { request } from '../src/daemon/client.mjs';
import { ownMark } from '../src/home/kinds-dir.mjs';

/** Not there yet, for `until`: a file not written, one being written, a client that has no socket yet or is busy. */
const notYet = (e) => ['ENOENT', 'ECONNREFUSED', 'ECONNRESET', 'daemon-not-answering'].includes(e?.code) || e instanceof SyntaxError;

/** The first true thing `read` gives, asked again and again; an error that names `what` after `ms`. An error of `read`
 *  that only says "not there yet" is waited out like a false one; any other ends it. */
export async function until(what, read, ms = 30_000, every = 25) {
  for (const end = Date.now() + ms; ;) {
    let v, why;
    try { v = await read(); } catch (e) { if (!notYet(e)) throw e; why = e; }
    if (v) return v;
    if (Date.now() > end) throw new Error(`not there after ${ms / 1000} s: ${what}${why ? ` (${String(why.message).slice(0, 200)})` : ''}`);
    await sleep(every);
  }
}

/** A client that has all a command may ask about: signed in, the world's copy in and the world's first tick in that, the
 *  world's kinds in its home (for its creator their text too). A home written by a test has none; pairing brings them.
 *  → its `status`; with `peek` that takes nothing from what waits for the Soul. */
export function ready(rt, { ms = 30_000, peek = false } = {}) {
  const home = resolve(rt.dir, '../../..'), said = (words) => existsSync(rt.log) && readFileSync(rt.log, 'utf8').includes(words);
  let seen = 'it never answered';
  return until('a client with the whole world: signed in, its copy, the first tick, the kinds', async () => {
    const s = await request(rt.socket, { op: 'status', ...(peek ? { peek } : {}) });
    seen = JSON.stringify({ connected: s.connected, syncing: s.syncing, clock: Boolean(s.clock), at: s.at, age: s.age, stale: s.stale, kinds: existsSync(ownMark(home, s.world)), asked: s.apply?.why, log: existsSync(rt.log) ? readFileSync(rt.log, 'utf8').slice(-600) : null });
    if (!s.connected || s.syncing || !s.clock) return null; // it asks the world again by itself, every few seconds
    if (!existsSync(ownMark(home, s.world)) && !said('kinds: not fetched')) return null;
    if (s.soul.startsWith('c_') && !existsSync(join(home, 'kinds', `.kinds-${s.world}.json`)) && !said('kinds text: not fetched')) return null;
    return s;
  }, ms).catch((e) => { throw new Error(`${e.message}; last seen: ${seen}`); });
}

/** The client's own file, once `is` holds of what it says: it is written beside the answers, so one can come before it. */
export const saved = (rt, is = () => true, ms = 30_000) => until(`${rt.state} as asked`, () => { const s = JSON.parse(readFileSync(rt.state, 'utf8')); return is(s) ? s : null; }, ms);

const READS = ['describe', 'where', 'export', 'whatson'];
/** A command's answer, `ask` running it to its end. One that only reads the copy (`READS`) is asked again while
 *  the copy is behind: the client waits two seconds for the world, then answers from the copy it has and says `stale`.
 *  Every other command is run once. */
export function current(args, ask, ms = 30_000) {
  let a = ask();
  const t0 = Date.now();
  let more = 0;
  for (; READS.includes(args[0]) && a.stale && Date.now() < t0 + ms; more++) a = ask();
  if (more) console.log(`the copy was behind: ${args.join(' ')} asked ${more + 1} times, ${Date.now() - t0} ms`);
  return a;
}

/** The same of a client asked on its socket: an answer off the copy, `op` (`space`), once the copy is current. */
export async function currentFrom(socket, op, ms = 30_000) {
  for (const end = Date.now() + ms; ;) {
    const a = await request(socket, op);
    if (!a.stale || Date.now() > end) return a;
    console.log(`the copy was behind (${op.op}): asked again`);
  }
}

/** A waited act's answer with what stands beside its receipt (what both things hold now, where a thing rests), `has` of
 *  it. That is read off the copy, which the client waits for one second and else leaves out; `again`, its receipt asked
 *  once more, says it then (`late`: not on the first answer). Left out sooner is a fault. `act` runs the command to its end. */
export function whole(act, has, again, ms = 30_000) {
  const t0 = Date.now(), first = act();
  if (!first.ok || has(first)) return first;
  assert.ok(Date.now() - t0 >= 1000, `left out, and not waited for: ${JSON.stringify(first)}`);
  for (const end = Date.now() + ms; ;) {
    const a = again(first.sequence);
    if (has(a)) { console.log(`said late, by its receipt after ${Date.now() - t0} ms: ${first.sequence}`); return { ...first, receipt: a.receipt, late: true }; }
    assert.ok(Date.now() < end, `not said after ${ms / 1000} s: ${JSON.stringify(a)}`);
  }
}

/** Of the `answers` of `whole` one at least said it at once: a client that stopped waiting for its copy is late with all.
 *  Not asked of one made slow on purpose (SOULS_SLOWED=1). */
export const someAtOnce = (answers) => assert.ok(process.env.SOULS_SLOWED === '1' || answers.some((a) => !a.late), 'each answer left it out');

/** What `read` gives (a copy, or a client's `status`) once the world's first tick is in it. A world answers a sync from a
 *  copy that takes a tick only once the tick is on the disk, and it listens before its first one is: what that tick
 *  writes (the world's clock) may be missing right after the start, for as long as the disk takes. */
export const firstTickIn = (read, ms = 30_000) => until('the world\'s first tick', async () => { const v = await read(); return (typeof v?.roots === 'function' ? clockOf(v) : v?.clock) ? v : null; }, ms, 10);
