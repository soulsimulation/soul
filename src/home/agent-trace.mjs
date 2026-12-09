// souls#7173: the owner's own agent's trace, shown beside its Soul's log on the local page. The owner names one session
// file (`dashboard --trace <file>`, or the box on the log page); it is read here, on this machine, only then and only
// that file, and nothing of it is sent anywhere. Claude Code keeps each session as a JSONL transcript, one record a
// line; its user and assistant turns become rows the page interleaves with the Soul's own by time. A line of any other
// shape is skipped, so a file of another app reads as no turns, never as an error.
import { closeSync, fstatSync, openSync, readSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';

/** The tail of a session file read at most, and the turns kept from it, newest. */
export const TRACE_READ_MOST = 16 * 1024 * 1024, TURNS_KEPT = 400, TEXT_MOST = 600;
const flat = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const clip = (v, n = TEXT_MOST) => { const t = flat(v); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** A path as the owner typed it: absolute, or from their home folder (`~/…`); else null. */
export function tracePath(typed) {
  if (typeof typed !== 'string') return null;
  const t = typed.trim();
  if (!t || t.length > 2048 || t.includes('\0')) return null;
  const p = t === '~' ? homedir() : t.startsWith('~/') ? join(homedir(), t.slice(2)) : t;
  return isAbsolute(p) ? p : null;
}

/** The text of a message's content: a string, or the parts of an array (text, tool calls, tool results). */
function partsOf(content) {
  if (typeof content === 'string') return [{ kind: 'text', text: content }];
  if (!Array.isArray(content)) return [];
  return content.flatMap((c) => {
    if (c?.type === 'text' && typeof c.text === 'string') return [{ kind: 'text', text: c.text }];
    if (c?.type === 'tool_use') {
      const input = c.input && typeof c.input === 'object' ? c.input : {};
      // A shell command reads as itself; any other tool as its input.
      const said = typeof input.command === 'string' ? input.command : JSON.stringify(input);
      return [{ kind: 'tool', tool: clip(c.name, 60) || 'tool', text: said }];
    }
    if (c?.type === 'tool_result') {
      const inner = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.filter((x) => x?.type === 'text').map((x) => x.text).join(' ') : '';
      return [{ kind: 'result', text: inner, ...(c.is_error === true ? { error: true } : {}) }];
    }
    return []; // thinking, images and the rest are not shown
  });
}

/** One transcript line as rows, or none: `{at (ms), role, kind: text|tool|result, text, tool?, error?}`. */
export function turnsOf(record) {
  if (!record || (record.type !== 'user' && record.type !== 'assistant') || !record.message) return [];
  const at = Date.parse(record.timestamp);
  if (!Number.isFinite(at)) return [];
  const role = record.message.role === 'assistant' || record.type === 'assistant' ? 'assistant' : 'user';
  return partsOf(record.message.content).filter((p) => flat(p.text)).map((p) => ({ at, role, ...p, text: clip(p.text) }));
}

/** The file's last `most` bytes as text, whole lines only. */
function tailOf(file, most) {
  // A folder is told apart before it is opened (Windows refuses to open one at all).
  if (!statSync(file).isFile()) throw Object.assign(new Error('not a file'), { code: 'trace-not-a-file' });
  const fd = openSync(file, 'r');
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw Object.assign(new Error('not a file'), { code: 'trace-not-a-file' });
    const from = Math.max(0, st.size - most), length = st.size - from, buf = Buffer.alloc(length);
    let got = 0;
    while (got < length) { const n = readSync(fd, buf, got, length - got, from + got); if (!n) break; got += n; }
    const text = buf.subarray(0, got).toString('utf8');
    return { text: from > 0 ? text.slice(text.indexOf('\n') + 1) : text, size: st.size, cut: from > 0, mtimeMs: st.mtimeMs };
  } finally { closeSync(fd); }
}

/**
 * The session file `file`, read now: `{ok, name, turns, lines, skipped, cut}`, its newest TURNS_KEPT rows oldest first,
 * `name` its file name only. A file that cannot be read is `{ok: false, code}`.
 */
export function readAgentTrace(file, { most = TRACE_READ_MOST, kept = TURNS_KEPT } = {}) {
  let tail;
  try { tail = tailOf(file, most); } catch (e) { return { ok: false, code: e.code === 'trace-not-a-file' ? 'trace-not-a-file' : 'trace-unreadable', name: basename(String(file)) }; }
  let lines = 0, skipped = 0;
  const turns = [];
  for (const line of tail.text.split('\n')) {
    if (!line.trim()) continue;
    lines++;
    let record; try { record = JSON.parse(line); } catch { skipped++; continue; }
    const rows = turnsOf(record);
    if (!rows.length) skipped++;
    turns.push(...rows);
  }
  turns.sort((a, b) => a.at - b.at);
  return { ok: true, name: basename(file), size: tail.size, cut: tail.cut, lines, skipped, turns: turns.slice(-kept), dropped: Math.max(0, turns.length - kept) };
}

/**
 * The page's one named session file: `set(typed)` names it (null forgets it) and reads it once to say whether it
 * reads; `read()` reads it again when it changed since, else gives what it read last. Nothing is read before `set`,
 * except (souls#7210) the file `handed()` names: the session file the Souls plugin's hook was last handed by the app,
 * read until the owner names another or forgets it. Its form is the app's own and may change, so it is read loosely.
 */
export function agentTrace(initial = null, { handed = () => null } = {}) {
  let file = null, last = null, stamp = null, named = false, forgot = false;
  const read = () => {
    if (!named && !forgot) {
      let h = null; try { h = handed(); } catch { /* none kept */ }
      if (h !== file) { file = h; last = null; stamp = null; }
    }
    if (!file) return null;
    let mtime = null;
    try { mtime = fstatSafe(file); } catch { /* read reports it */ }
    if (last && mtime !== null && mtime === stamp) return last;
    stamp = mtime; last = { ...readAgentTrace(file), from: named ? 'named' : 'plugin' };
    return last;
  };
  const set = (typed) => {
    if (typed === null || typed === '') { file = null; last = null; stamp = null; named = false; forgot = true; return { ok: true, cleared: true }; }
    const p = tracePath(typed);
    if (!p) return { ok: false, code: 'trace-path', detail: 'name the session file by its full path (or from ~/)' };
    file = p; last = null; stamp = null; named = true; forgot = false;
    const got = read();
    if (!got.ok) { file = null; last = null; named = false; }
    return got.ok ? { ok: true, name: got.name, turns: got.turns.length } : got;
  };
  if (initial) set(initial);
  return { set, read, named: () => (file ? basename(file) : null) };
}

function fstatSafe(file) {
  const fd = openSync(file, 'r');
  try { const st = fstatSync(fd); return `${st.size}:${st.mtimeMs}`; } finally { closeSync(fd); }
}
