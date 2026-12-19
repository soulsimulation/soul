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

import { closeSync, copyFileSync, fstatSync, openSync, readSync, statSync, truncateSync, writeSync } from 'node:fs';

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

const NEWLINE = 10;
/** The files whose last byte written here ended a line; any other is looked at before its next append. */
const ended = new Set();
/** Whether the open file's last line has no end: a write here, or in a process before, that failed partway. */
function unended(fd) {
  try {
    const { size } = fstatSync(fd), last = Buffer.alloc(1);
    return size > 0 && readSync(fd, last, 0, 1, size - 1) === 1 && last[0] !== NEWLINE;
  } catch { return true; } // not known: an empty line does no harm
}
/** Appends `bytes` to `file`, a line left without its end ended first. → how many of `bytes` were written before it
 *  failed, if it did: the writes' own count, never read from the file's size, which other processes change too. */
function put(file, bytes) {
  let fd;
  try { fd = openSync(file, 'a+', 0o600); } catch { return 0; }
  try {
    const before = !ended.has(file) && unended(fd) ? 1 : 0, all = before ? Buffer.concat([Buffer.from([NEWLINE]), bytes]) : bytes;
    let at = 0;
    try { for (let n = 1; n > 0 && at < all.length; at += n) n = writeSync(fd, all, at); } catch { /* `at` says how far it came */ }
    if (at > 0) { if (all[at - 1] === NEWLINE) ended.add(file); else ended.delete(file); }
    return Math.max(0, at - before);
  } finally { try { closeSync(fd); } catch { /* what was written is counted */ } }
}

/**
 * Appends `text` (whole lines) to `file` in one write: the one rule for the log and the trace. When a write fails, the
 * lines it wrote whole stand and are not written again (soulsimulation/soulsimulation#8737); a line it wrote in part is
 * lost, and what stands of it is ended, so the next line begins its own; the lines after it are tried one by one, so a
 * write that fails loses its own line, never the others of the batch.
 *
 * Nothing in the file is ever cut or written over, so the lines of another process that appends to it all stay. One
 * that lands between the failed write and the next stands on the same line as the part left there, after it.
 */
export function appendEach(file, text) {
  const bytes = Buffer.from(text);
  const endFrom = (from) => { const k = bytes.indexOf(NEWLINE, from); return k < 0 ? bytes.length : k + 1; };
  let each = false, torn = false;
  for (let at = 0; at < bytes.length;) {
    const to = each ? endFrom(at) : bytes.length, n = put(file, bytes.subarray(at, to));
    if (n === to - at) { at = to; torn = false; continue; }
    torn = n > 0 && bytes[at + n - 1] !== NEWLINE;
    // All of the batch is tried again when none of it was written; a line tried by itself is not.
    at = torn || (each && n === 0) ? endFrom(at + n) : at + n;
    each = true;
  }
  if (torn) put(file, Buffer.alloc(0)); // ended now if it can be, else before the next append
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
