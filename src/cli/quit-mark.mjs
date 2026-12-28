// soulsimulation/soul#776: a Soul's program that ends because its owner said `quit` leaves a mark (`runtime/quit.json`);
// one that crashed or was handed over leaves none. A listener outlives the program and asks again, and an ask starts
// the program: so each of its asks goes through `untilQuit`, which sends nothing once the owner quit after it began.

import { existsSync, readFileSync } from 'node:fs';
import { runtimeOf } from '../home/home.mjs';
import { request } from '../daemon/client.mjs';
import { commandWord } from './command-names.mjs';

export const QUIT = 'owner-quit';
export const QUIT_SAID = 'your owner quit: this listener ended and starts nothing; run it again once they ask for the Soul';

/** Whether the owner quit this Soul since `from` (ms). An older mark is a stop this listener's own start took back. */
export function quitSince(home, soul, from = Date.now()) {
  return () => Date.parse(markOf(home, soul)?.quitAt) >= from;
}
const markOf = (home, soul) => { try { return JSON.parse(readFileSync(runtimeOf(home, soul).quit, 'utf8')); } catch { return null; } };

/** Right after a quit: whether something listened for the Soul then. No mark any more: something has started it again since. */
export const wasHeard = (home, soul) => { const mark = markOf(home, soul); return mark === null || mark.listened === true; };

/** Whether this Soul is quit now: its mark is there until something starts it again. */
export const isQuit = (home, soul) => existsSync(runtimeOf(home, soul).quit);

/** A listener's `ask` that ends with the owner's quit: `{ok: false, code: 'owner-quit'}`, before an ask and after a broken one. */
export function untilQuit(ask, quitted) {
  const over = { ok: false, code: QUIT, detail: QUIT_SAID };
  return async (r, within) => {
    if (quitted()) return over;
    try { return await ask(r, within); } catch (e) { if (quitted()) return over; throw e; }
  };
}

/** After a quit with a listener open: null once nothing of this Soul came back in `ms`, else what to say and do. */
export async function stillRuns(home, soul, { name = null, prefix = '', ms = 3000, every = 250, ask = (r) => request(runtimeOf(home, soul).socket, r, 1000), pause = (t) => new Promise((ok) => setTimeout(ok, t)) } = {}) {
  for (const end = Date.now() + ms; Date.now() < end; await pause(every)) {
    try { await ask({ op: 'status' }); } catch (e) { if (e.code !== 'daemon-not-answering') continue; }
    return { ok: false, code: 'still-running', soul, detail: `${name ?? soul} stopped and was started again by a program that listens for it on this computer`,
      next: `end that listener (the \`next\` or \`stream\` your app keeps running), then \`${prefix}${commandWord(name ?? soul)} quit\` again` };
  }
  return null;
}
