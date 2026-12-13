// A Soul's daemon log (soulsimulation/soulsimulation#6351): capped, with one older file, and a line that repeats is written
// once. Before this the file grew for good: a daemon whose world could not be reached wrote one `socket closed …;
// again in <n> ms` line every few seconds, about 2 MB a day.
//
// At the cap, the file's content is copied to `<name>.1.log` (replacing it) and the file is emptied in place, not
// renamed: the daemon's own output and error streams are open on it in append mode (`launch`, client.mjs), so a
// crash trace still lands in `daemon.log`. Those streams also write to it, so the size is taken again every
// RESTAT_EVERY appends.

import { appendFileSync, copyFileSync, statSync, truncateSync } from 'node:fs';

export const LOG_CAP = 512 * 1024, REPEAT_SPAN = 10 * 60_000, RESTAT_EVERY = 100;

const sizeOf = (file) => { try { return statSync(file).size; } catch { return 0; } };
/** A line as the repeat rule compares it: its number of milliseconds left out. */
const keyOf = (line) => line.replace(/\d+ ms\b/g, '<n> ms');
function spanOf(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** The older file beside `file`: `daemon.log` → `daemon.1.log`. */
export const olderOf = (file) => file.replace(/(\.log)?$/, '.1$1');

/**
 * The writer of `file`: `log(line)` appends one timestamped line. A line equal (bar its `<n> ms`) to one of the two
 * written before, within REPEAT_SPAN of the first of them, is counted, not written; the run is closed by one line
 * `… the same, <n> times in <span>` when a different line comes, the span has passed, or `log.flush()`.
 */
export function makeLog(file, { cap = LOG_CAP, now = Date.now } = {}) {
  const older = olderOf(file);
  let size = sizeOf(file), appends = 0;
  // The run: the last one or two lines written (a drop is often two: `not signed in …` then `socket closed …`), each
  // {key, at}, and the lines since that were one of them, counted: {count, last}.
  let recent = [], count = 0, last = 0;

  function append(text) {
    if (++appends % RESTAT_EVERY === 0) size = sizeOf(file);
    const bytes = Buffer.byteLength(text);
    if (size > 0 && size + bytes > cap) {
      try { copyFileSync(file, older); } catch { /* the older file is a convenience */ }
      try { truncateSync(file, 0); } catch { /* gone: the append makes it again */ }
      size = 0;
    }
    appendFileSync(file, text, { mode: 0o600 });
    size += bytes;
  }
  const stamped = (t, line) => append(`${new Date(t).toISOString()} ${line}\n`);

  function flush() {
    if (count > 0) stamped(last, `… the same, ${count} times in ${spanOf(last - recent[0].at)}`);
    const closed = count > 0;
    count = 0;
    return closed;
  }

  function log(line) {
    const t = now(), key = keyOf(line);
    if (recent.length && t - recent[0].at < REPEAT_SPAN && recent.some((r) => r.key === key)) { count++; last = t; return; }
    const closed = flush() || (recent.length && t - recent[0].at >= REPEAT_SPAN);
    stamped(t, line);
    recent = closed ? [{ key, at: t }] : [...recent, { key, at: t }].slice(-2);
  }
  log.flush = flush;
  return log;
}
