// soulsimulation/soulsimulation#8391: the thread's part that writes daemon.json (`state-saver.mjs`). Each message is a state
// to write; each is answered with how long the write took and how it went. The shared state is WRITING while a write
// is under way and RENAMING while its rename is, so a stop can wait for it; a stop that closed it (CLOSED) is never
// renamed over: a write it closed removes its file beside.
//
// soulsimulation/soulsimulation#6444: the thread also appends the log's lines (`helper.mjs`), so nothing here holds it: the
// disk's work is asked for and waited for, and lines are appended meanwhile.
import { open, rename, rm } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { CLOSED, IDLE, RENAME_HELD, RENAME_WAITS_MS, RENAMING, WRITING } from './state-saver.mjs';

/** `writeFlushed` (`state-saver.mjs`), leaving the thread free while the disk works. */
async function writeFlushedAside(file, json, tmp, mayRename) {
  const f = await open(tmp, 'w', 0o600);
  try { await f.writeFile(json); await f.sync(); } finally { await f.close(); }
  if (!mayRename()) { await rm(tmp, { force: true }); return { tries: 0, skipped: true }; }
  for (let tries = 0; ; tries++) {
    try { await rename(tmp, file); return { tries, skipped: false }; } catch (e) {
      if (!RENAME_HELD.includes(e.code) || tries >= RENAME_WAITS_MS.length) throw Object.assign(e, { tries: tries + 1 });
      await pause(RENAME_WAITS_MS[tries]);
    }
  }
}

export function savesHere({ file, writing }, answer) {
  return async (json) => {
    if (Atomics.compareExchange(writing, 0, IDLE, WRITING) === CLOSED) return;
    const t0 = performance.now();
    let tries = 0, error = null, skipped = false;
    try {
      ({ tries, skipped } = await writeFlushedAside(file, json, `${file}.tmp`, () => Atomics.compareExchange(writing, 0, WRITING, RENAMING) === WRITING));
    } catch (e) { error = { code: e.code ?? null, message: String(e.message ?? e).slice(0, 200), tries: e.tries ?? null }; }
    // Back to idle, unless a stop closed it meanwhile.
    Atomics.compareExchange(writing, 0, RENAMING, IDLE);
    Atomics.compareExchange(writing, 0, WRITING, IDLE);
    Atomics.notify(writing, 0);
    answer({ ms: Math.round(performance.now() - t0), tries, error, ...(skipped ? { skipped } : {}) });
  };
}
