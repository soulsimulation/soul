// How far the client's heap may grow over what it holds (soulsimulation/soulsimulation#8107). V8 lets a heap reach about
// four times what the last whole collection left before it does the next one. A client on Eden holds 140 MB, and among 50
// Souls reached 510 to 570 MB of heap, over 700 MB in all, in its first three minutes: garbage, not anything kept.
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';

export const GROWTH_PERCENT = 30;

/** Sets it for this process, its threads too; read by V8 at each whole collection. A Node without the setting says so in
 *  one line on stderr and goes on as before (in the command line it would refuse to start). */
export const limitHeapGrowth = () => setFlagsFromString(`--heap-growing-percent=${GROWTH_PERCENT}`);

/** How long nothing must have been asked before the last answers' garbage goes back (soulsimulation/soulsimulation#6444). */
export const QUIET_MS = 10_000;
/** The room for new objects worth a collection. V8 starts it at 1 MB, doubles it to at most 32 as answers fill it, and keeps it. */
export const ROOM_WORTH = 8 * 1048576;
/** The commands that wait, or that a clock asks and not a mind: a Soul in one of them is quiet. */
const WAITING = new Set(['wait', 'status', 'pending', 'listen', 'stream', 'next', 'turn', 'told', 'printed', 'away', 'presence', 'bell', 'log']);
const roomNow = () => getHeapSpaceStatistics().find((s) => s.space_name === 'new_space')?.space_size ?? 0;

/**
 * V8's whole collection as a debugger asks for it (`HeapProfiler.collectGarbage`), which also gives the room back; asked
 * inside this process, by `node:inspector`: no port and no flag. V8 does it as the loop's next task and holds the loop
 * meanwhile. → `async () => {}`, which fails where V8 refuses it, or null in a Node without it.
 * V8 answers with a lock of the session's held: a session closed inside its answer waits for that lock for good (seen
 * with Node 26). So one session is kept open while the process lives, and nothing of ours runs inside the answer.
 */
export async function collector() {
  try {
    const { Session } = await import('node:inspector'), session = new Session();
    session.connect();
    return () => new Promise((ok, no) => {
      session.post('HeapProfiler.collectGarbage', (e) => { setImmediate(() => (e ? no(e) : ok())); });
    });
  } catch { return null; }
}

/** A collection that held the loop longer than this is the process's last: the beat is due every second. */
export const HELD_MOST_MS = 500;
/** One not answered by then is the last too. */
export const ANSWER_MS = 5000;

/**
 * A mind thinks for ten seconds and more between two commands, and its client held the last answers' garbage and the room
 * for more meanwhile. Once nothing was asked for `quietMs` both go back, one time until something is asked again.
 * `during(op, run)` runs a command. `look()` is called as each beat ends, so the whole time to the next one is free.
 * `inUse()`: whether the Soul is in the middle of something a held loop could make late; then another `quietMs` pass
 * first. A command that reached the socket in the same moment goes first too (`setImmediate` runs once the sockets are
 * read); one that comes while the loop is held waits for its end. `count(name, ms)` is told how long it took. `now`: the clock
 * of the quiet time.
 */
export function givesBack({ inUse = () => false, count = () => {}, log = () => {}, quietMs = QUIET_MS, answerMs = ANSWER_MS, mostMs = HELD_MOST_MS, collect = collector(), room = roomNow, now = () => performance.now() } = {}) {
  let commands = 0, last = now(), done = false, off = false, owed = false;
  const never = (why) => { off = true; log(`memory: ${why}; this client keeps its garbage until it is started anew`); };
  const quiet = () => {
    if (off || done || commands > 0 || now() - last < quietMs) return false;
    if (!inUse()) return true;
    last = now();
    return false;
  };
  const goBack = async () => {
    const run = await collect;
    if (!quiet()) return;
    done = true;
    if (!run) { off = true; return; }
    if (!owed && room() < ROOM_WORTH) return;
    owed = false;
    const t0 = performance.now();
    let late;
    try {
      await Promise.race([run(), new Promise((_, no) => { late = setTimeout(() => no(new Error(`no answer in ${answerMs} ms`)), answerMs); })]);
      const ms = performance.now() - t0;
      count('give-back', ms);
      if (ms > mostMs) never(`giving it back held the client for ${Math.round(ms)} ms`);
    } catch (e) { never(`giving it back failed (${String(e?.message ?? e).slice(0, 120)})`); } finally { clearTimeout(late); }
  };
  return {
    async during(op, run) {
      if (WAITING.has(op)) return run();
      commands++;
      try { return await run(); } finally { commands--; last = now(); done = false; }
    },
    look() { if (quiet()) setImmediate(goBack); },
    /** Something large was let go while nothing was asked (`find`'s index): once more, however small the room for new objects. */
    again() { done = false; owed = true; },
  };
}
