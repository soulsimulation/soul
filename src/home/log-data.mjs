// souls#7173: the dashboard's Log page, read on this machine only: one timeline of each Soul's client (every command
// asked of it with how long it took and what came back, each intent sent and its receipt), every lane of what reached
// the Soul (owner mail, whispers and calls, speech heard, invitations, wakes and turns, act ends, activity and
// calendar words, the client's own connection), with what runs by itself and the turn budget beside it. A running
// client is read over its own socket with `log`, which takes nothing and is not traced; a stopped one from its trace
// file on disk. The owner's agent's own trace, when the owner named its file, is interleaved by time (agent-trace.mjs).
// Nothing is sent anywhere, no client is started and no turn runs.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { request } from '../daemon/client.mjs';
import { readTurns } from '../wake/turns.mjs';
import { automationView } from './automation.mjs';
import { runtimeOf } from './home.mjs';

/** The newest part of a Soul's trace file read for its history, and the rows kept per Soul, newest. */
export const TRACE_TAIL = 512 * 1024, ROWS_KEPT = 800;
/** The lanes of what reached a Soul, in the page's column order; and the client's own row kinds. */
export const LANES = ['mail', 'called', 'heard', 'invite', 'wake', 'act-end', 'member', 'calendar', 'daemon', 'error', 'world'];
export const KINDS = ['command', 'act', 'receipt', ...LANES, 'agent'];

const text = (v, most = 600) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };

/** The trace's newest records, from the last TRACE_TAIL bytes of `runtime/trace.jsonl`. */
export function traceTail(file, most = TRACE_TAIL) {
  let fd;
  try { fd = openSync(file, 'r'); } catch { return []; }
  try {
    const size = fstatSync(fd).size, from = Math.max(0, size - most), buf = Buffer.alloc(size - from);
    let got = 0;
    while (got < buf.length) { const n = readSync(fd, buf, got, buf.length - got, from + got); if (!n) break; got += n; }
    const lines = buf.subarray(0, got).toString('utf8').split('\n');
    if (from > 0) lines.shift(); // a torn first line
    return lines.flatMap((l) => { try { const r = JSON.parse(l); return r && Number.isFinite(r.t) ? [r] : []; } catch { return []; } });
  } catch { return []; } finally { closeSync(fd); }
}

/** A stream line (`../daemon/stream-lines.mjs`) as the page's row text. World words stay the speaker's, marked. */
function lineText(l, name) {
  const who = name ?? l.from ?? 'someone';
  switch (l.kind) {
    case 'mail': return { title: `owner's message ${l.id}`, text: text(l.text) };
    case 'called': case 'heard': return { title: `${l.whisper ? 'whisper from' : l.kind === 'called' ? 'called by' : 'heard'} ${who}`, text: text(l.words ?? ''), untrusted: true };
    case 'invite': return { title: `${l.word} ${l.what}${l.from ? ` · ${l.from}` : ''}`, text: text(l.try ?? l.offer ?? l.conversation ?? ''), untrusted: true };
    case 'act-end': return { title: l.sequence === null ? 'an answer did not reach the owner' : `act ${l.sequence} ended ${l.phase}`, text: text(`for message ${l.for}${l.reason ? ` · ${l.reason}` : ''}${l.closed ? ` · closed ${l.closed}` : ''}`) };
    case 'member': return { title: `${l.what} · ${text(l.activity ?? l.title ?? l.event ?? '', 80)}`, text: text([l.who ?? l.by, l.why].filter(Boolean).join(' · ')), untrusted: true };
    case 'calendar': return { title: `calendar ${l.what}`, text: text(JSON.stringify(l.item ?? l.step ?? '')) };
    case 'daemon': return { title: `client ${l.what}`, text: text(l.why ?? (l.gap_ms != null ? `after ${l.gap_ms} ms` : l.detail ?? '')) };
    case 'error': return { title: `error ${l.code}`, text: text(l.detail) };
    default: return { title: l.kind, text: text(JSON.stringify(l)) };
  }
}

/** One Soul's rows from its client's `log` answer (`live`, or null) and its trace file. */
export function soulRows(soul, live, trace) {
  const rows = [];
  for (const r of trace) {
    if (r.k === 'send' && !r.bulk) rows.push({ at: r.t, soul, kind: 'act', title: `sent ${r.seq}`, text: text((r.verbs ?? []).join(' · or else ') || (r.cause === 'stopped-locally' ? 'stopped by the client before it went' : '')), ...(r.cause ? { code: r.cause } : {}) });
    else if (r.k === 'answer') rows.push({ at: r.t, soul, kind: 'receipt', title: `answer to ${r.seq}`, text: text(`${r.cause}${r.achieved ? ' · achieved' : ''}`), ...(r.code ? { code: r.code } : {}) });
    // The commands the running client keeps in memory, with what was asked, come from `log`; older ones from here.
    else if (r.k === 'cmd' && !(live && r.t >= Date.parse(live.startedAt))) rows.push({ at: r.t, soul, kind: 'command', title: r.op, text: r.part ? 'part of the command before' : '', ...(Number.isFinite(r.ms) ? { ms: r.ms } : {}), bytes: r.bytes ?? null, ...(r.code ? { code: r.code } : {}) });
  }
  for (const c of live?.commands ?? []) {
    rows.push({ at: c.at, soul, kind: 'command', title: c.op, text: c.ask ? text(c.ask, 300) : '', said: text(c.said, 400), ms: c.ms, bytes: c.bytes, ...(c.code ? { code: c.code } : {}) });
  }
  for (const e of live?.events ?? []) {
    if (!Number.isFinite(e.at)) continue;
    if (e.line) rows.push({ at: e.at, soul, kind: LANES.includes(e.line.kind) ? e.line.kind : 'world', ...lineText(e.line, e.name) });
    else if (e.kind !== 'answer') rows.push({ at: e.at, soul, kind: 'world', title: e.kind, text: text(e.detail ?? '', 300) }); // a receipt is the trace's
  }
  return rows.sort((a, b) => a.at - b.at).slice(-ROWS_KEPT);
}

/** The home's turns (wakes delivered, owner's messages handed, Away's turns) that name `soul`. */
export function turnRows(soul, turns) {
  return turns.filter((t) => (t.souls ?? []).includes(soul)).map((t) => ({ at: t.at, soul, kind: 'wake', title: `turn · ${t.mode}${t.charged ? '' : ' · not charged'}`, text: text(`${t.cause}${t.why ? ` (${t.why})` : ''}`, 300) }));
}

/** The agent's trace (agent-trace.mjs `read()`'s answer) as rows of no one Soul. */
export function agentRows(read) {
  if (!read?.ok) return [];
  return read.turns.map((t) => ({ at: t.at, soul: null, kind: 'agent', title: t.kind === 'tool' ? `agent ran ${t.tool}` : t.kind === 'result' ? `tool result${t.error ? ' · error' : ''}` : t.role === 'assistant' ? 'agent said' : 'agent was told', text: t.text }));
}

/**
 * The page's whole read: each Soul (its client's state now), what runs by itself and the budget (automation.mjs's
 * view, its status reads peeking), the timeline rows of every Soul and the agent, and the agent trace's state.
 * `souls`: the home's `{id, name, world}` rows; `agent`: agent-trace.mjs's reader, or null.
 */
export async function homeLog(home, souls, { agent = null, within = 1500, ask = (soul, req) => request(runtimeOf(home, soul).socket, req, within) } = {}) {
  const turns = readTurns(home);
  const each = await Promise.all(souls.map(async (s) => {
    let live = null;
    try { const got = await ask(s.id, { op: 'log' }); if (got?.ok && got.soul === s.id) live = got; } catch { /* not running */ }
    const trace = traceTail(join(runtimeOf(home, s.id).dir, 'trace.jsonl'));
    return {
      soul: { id: s.id, name: s.name ?? null, world: s.world ?? null, running: !!live,
        ...(live ? { connected: live.connected, startedAt: live.startedAt, age: live.age ?? null, stale: live.stale === true, gap: live.gap ?? null, unchangedMs: live.unchangedMs ?? null,
          copy: live.copy, wakes: live.wakes, listener: live.listener, sequence: live.sequence, unanswered: live.unanswered, going: live.going } : {}) },
      rows: [...soulRows(s.id, live, trace), ...turnRows(s.id, turns)],
    };
  }));
  // Every status read of the view peeks: the page takes nothing an answer to the agent would carry.
  let automation = null;
  try { automation = await automationView({ home, souls: souls.map((s) => s.id), askSoul: (soul, req) => ask(soul, req.op === 'status' ? { ...req, peek: true } : req) }); } catch { /* shown as unknown */ }
  const read = agent?.read() ?? null;
  const rows = [...each.flatMap((e) => e.rows), ...agentRows(read)].sort((a, b) => a.at - b.at);
  return {
    ok: true, lanes: LANES, kinds: KINDS, souls: each.map((e) => e.soul), automation, rows,
    agent: read ? (read.ok ? { name: read.name, from: read.from ?? 'named', turns: read.turns.length, lines: read.lines, skipped: read.skipped, cut: read.cut, dropped: read.dropped } : { name: read.name, from: read.from ?? 'named', code: read.code }) : null,
  };
}
