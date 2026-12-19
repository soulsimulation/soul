// A Soul's daemon log (soulsimulation/soulsimulation#6351): capped, with one older file, and a line that repeats is written
// once. Before this the file grew for good: a daemon whose world could not be reached wrote one `socket closed …;
// again in <n> ms` line every few seconds, about 2 MB a day.
//
// At the cap, the file's content is copied to `<name>.1.log` (replacing it) and the file is emptied in place, not
// renamed: the daemon's own output and error streams are open on it in append mode (`launch`, client.mjs), so a
// crash trace still lands in `daemon.log`. Those streams also write to it, so the size is taken again every
// RESTAT_EVERY appends.
//
// soulsimulation/soulsimulation#8723: in the daemon the lines are handed to a thread that appends them
// (`appender.mjs`), so a slow disk never holds its beat; the repeat rule stays here, the cap goes with the lines
// (`writeLogLines`, where they are written). Without an appender each line is written where it is logged.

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
 * Appends `text` (whole lines) to `file` in one write; one that fails is tried again line by line, so a write that
 * fails loses its own line, never the lines beside it in the batch.
 */
export function appendEach(file, text) {
  try { appendFileSync(file, text, { mode: 0o600 }); return; } catch { /* again, line by line */ }
  for (const line of text.split(/(?<=\n)/)) {
    try { appendFileSync(file, line, { mode: 0o600 }); } catch { /* this line only */ }
  }
}

/**
 * Appends `text` (whole lines) to `file`, kept to `cap`: a line that would take it past the cap is first preceded by
 * the file's content copied to the older file and the file emptied in place. `kept` holds each file's size as last
 * known, taken again once RESTAT_EVERY lines have been appended since (the daemon's own streams write there too).
 */
export function writeLogLines(file, text, cap, kept) {
  let k = kept.get(file);
  if (!k || k.since >= RESTAT_EVERY) kept.set(file, k = { size: sizeOf(file), since: 0 });
  let chunk = '';
  for (const line of text.split(/(?<=\n)/)) {
    const bytes = Buffer.byteLength(line);
    if (k.size > 0 && k.size + bytes > cap) {
      if (chunk) { appendEach(file, chunk); chunk = ''; }
      try { copyFileSync(file, olderOf(file)); } catch { /* the older file is a convenience */ }
      try { truncateSync(file, 0); } catch { /* gone: the append makes it again */ }
      k.size = 0;
    }
    chunk += line; k.size += bytes; k.since++;
  }
  if (chunk) appendEach(file, chunk);
}

/**
 * The writer of `file`: `log(line)` appends one timestamped line. A line equal (bar its `<n> ms`) to one of the two
 * written before, within REPEAT_SPAN of the first of them, is counted, not written; the run is closed by one line
 * `… the same, <n> times in <span>` when a different line comes, the span has passed, or `log.flush()`. With an
 * `appender` (`appender.mjs`) the line is handed to it, written off the loop.
 */
export function makeLog(file, { cap = LOG_CAP, now = Date.now, appender = null } = {}) {
  const kept = new Map();
  // The run: the last one or two lines written (a drop is often two: `not signed in …` then `socket closed …`), each
  // {key, at}, and the lines since that were one of them, counted: {count, last}.
  let recent = [], count = 0, last = 0;

  const append = appender ? (text) => appender.append(file, 'log', cap, text) : (text) => writeLogLines(file, text, cap, kept);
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
