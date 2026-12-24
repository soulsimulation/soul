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

/**
 * A mind thinks for ten seconds and more between two commands, and its client held the last answers' garbage and the room
 * for more meanwhile. Once nothing was asked for `quietMs` both go back, one time until something is asked again.
 * `during(op, run)` runs a command; `underWay()`: whether an act waits for the world's answer. It is never done during
 * either, and a command that reached the socket in the same moment goes first (`setImmediate` runs once the sockets are
 * read). One that comes while it runs waits for its end; `count(name, ms)` is told how long it took.
 */
export function givesBack({ underWay = () => false, count = () => {}, quietMs = QUIET_MS, tickMs = 1000, collect = collector(), room = roomNow } = {}) {
  let commands = 0, last = performance.now(), done = false, off = false;
  const quiet = () => !off && !done && commands === 0 && performance.now() - last >= quietMs && !underWay();
  const goBack = async () => {
    const run = await collect;
    if (!quiet()) return;
    done = true;
    if (!run) { off = true; return; }
    if (room() < ROOM_WORTH) return;
    const t0 = performance.now();
    try { await run(); count('give-back', performance.now() - t0); } catch { off = true; }
  };
  const timer = setInterval(() => { if (quiet()) setImmediate(goBack); }, tickMs).unref();
  return {
    async during(op, run) {
      if (WAITING.has(op)) return run();
      commands++;
      try { return await run(); } finally { commands--; last = performance.now(); done = false; }
    },
    stop: () => clearInterval(timer),
  };
}
