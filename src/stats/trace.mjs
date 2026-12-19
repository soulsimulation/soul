// The client's own trace (Engine v2 R10, #2702): one local JSON line per command answered, intent sent and answer
// taken, in the Soul's runtime folder (`trace.jsonl`, mode 0600), like today's `soul-trace/1`. It holds names and
// counts only: no world text, no token, no host. `stats` reads it on this machine; a `feedback` note the agent sends
// carries its last few ops and codes (#5950), nothing else of it. This module imports no network code.
//
//   {"t":...,"k":"cmd","op":"act","bytes":96,"code":"act-walk-point-first"}   a refused command's code, too
//
//   {"t":<wall ms>,"k":"cmd","op":"look","bytes":812,"ms":40}    a command's answer, the bytes it printed and how long
//                                                                it took (souls#7173: the owner's log page shows it)
//   {"t":...,"k":"send","seq":7,"ranked":2,"verbs":["souls:sit","souls:lie"]}   an intent sent: its ranked verbs' names
//   {"t":...,"k":"answer","seq":7,"cause":"accepted-first","achieved":true}  a refusal adds its "code"
//   (#6201: the dashboard lists an owner's acts from these two, from the first act on)
//
// `t` is this machine's wall clock, to line the trace up with a harness's transcript on the same machine; an answer's
// age never comes from it (`../daemon/age.mjs`).

import { appendFileSync, existsSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const SCHEMA = 'souls-v2-trace/1';
/** The trace is kept to about this size: past it, the file becomes `trace.old.jsonl`, and the one before goes. */
export const TRACE_MOST = 4 * 1024 * 1024;

/**
 * The first-send result's cause (#2702's closed list), from an answer's kind (1 receipt, 2 refused, 3 accepted,
 * 4 resolved, 5 unread), its reason or outcome, and how many verbs the intent ranked. A receipt does not say which
 * ranked verb the engine took, so one for a ranked list is `accepted-rank-unstated`.
 */
export function causeOf(kind, name, ranked = 1) {
  if (kind === 1 || kind === 3 || kind === 4) return ranked > 1 ? 'accepted-rank-unstated' : 'accepted-first';
  if (kind === 2) {
    if (/expir/.test(name)) return 'expired';
    if (/stale|basis|changed/.test(name)) return 'refused-stale';
    if (/restarting|load|busy|full|budget|rate/.test(name)) return 'refused-load';
  }
  return 'refused-never';
}

/** Achieved: the act ended `completed`. Until acts' ends are on the wire (I4), a receipt is the end the client sees. */
export const achievedOf = (kind, name) => kind === 1 || (kind === 4 && name === 'completed');

/**
 * Appends `text` (whole lines) to the trace `file`; a file already past `most` becomes `trace.old.jsonl` first (the
 * one before goes). A trace that cannot be written never stops an answer.
 */
export function writeTraceLines(file, text, most) {
  try {
    if (existsSync(file) && statSync(file).size > most) renameSync(file, join(dirname(file), 'trace.old.jsonl'));
  } catch { /* kept whole: rotated at the next write */ }
  // One write; one that fails is tried again line by line, so it loses its own line, never the batch's others.
  try { appendFileSync(file, text, { mode: 0o600 }); return; } catch { /* again, line by line */ }
  for (const line of text.split(/(?<=\n)/)) {
    try { appendFileSync(file, line, { mode: 0o600 }); } catch { /* a trace that cannot be written never stops an answer */ }
  }
}

/**
 * The trace in runtime folder `dir`: `write(record)` appends one line, `read()` gives every record kept. With an
 * `appender` (`../daemon/appender.mjs`, soulsimulation/soulsimulation#8723) the line is handed to it, written off the
 * daemon's loop; `read()` then gives what is on disk, so a reader that needs the lines just written awaits
 * `appender.flushed()` first.
 */
export function openTrace(dir, { most = TRACE_MOST, appender = null } = {}) {
  const file = join(dir, 'trace.jsonl'), old = join(dir, 'trace.old.jsonl');
  return {
    file,
    write(record) {
      const line = JSON.stringify({ t: Date.now(), ...record }) + '\n';
      if (appender) appender.append(file, 'trace', most, line); else writeTraceLines(file, line, most);
    },
    read: () => [old, file].flatMap((f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n') : []))
      .filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }),
  };
}
