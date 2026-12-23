// Local review rows; never a source of ownership or cancellation state.
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { costCap, countsFrom } from './budget.mjs';
import { area } from './state.mjs';
export const LOG_LIMIT = 1000;
const HOUR = 3_600_000;
const parsed = (text) => { try { const r = JSON.parse(text); return r !== null && typeof r === 'object' ? r : null; } catch { return null; } };
/** A line's rows. A client before soulsimulation/soulsimulation#9897 wrote the next row onto the end of a cut-off one:
 *  a row's start inside a line is no text of a row, whose quotes are escaped, so what follows it is read by itself. */
const rowsIn = (line) => { const whole = parsed(line); return whole ? [{ row: whole }] : line.split(/(?=\{"version":1,"wakeId":)/).map((text) => ({ text, row: parsed(text) })); };
const linesOf = (text) => text.split('\n').filter((l) => l.trim());
/**
 * soulsimulation/soulsimulation#9897: the log's rows, and those that cannot be read (`unread`: cut off by a power cut or
 * a full disk), which stop nothing: `{rows, unread: [{text, at}]}`. `at` is when an unread row was written: its own time
 * when that reads and lies between its neighbours', else the latest it can be, the next row's or the file's.
 */
export function readRows(home) {
  const file = join(area(home), 'log.jsonl');
  let text, written;
  try { text = readFileSync(file, 'utf8'); written = statSync(file).mtimeMs; } catch (e) { if (e.code === 'ENOENT') return { rows: [], unread: [] }; throw e; }
  const all = linesOf(text).flatMap(rowsIn), unread = [];
  let next = written;
  for (let i = all.length - 1; i >= 0; i--) {
    const { row, text: piece } = all[i], at = Date.parse(row ? row.at : /"at":"([^"]*)"/.exec(piece)?.[1]);
    if (row) { if (Number.isFinite(at)) next = at; continue; }
    const before = Date.parse(all.slice(0, i).findLast((r) => r.row)?.row.at);
    unread.unshift({ text: piece, at: at <= next && !(at < before) ? at : next });
  }
  return { rows: all.filter((r) => r.row).map((r) => r.row), unread };
}
export const readLog = (home) => readRows(home).rows;
/** The unread rows that may hide what a turn spent, each with a `key` of its text. Not one that says it is of an event before a turn's end, nor one of a
 *  turn whose tokens another row gives. */
export function unreadCosts({ rows, unread }) {
  const counted = new Set(rows.filter((r) => r.turnId && 'tokens' in r).map((r) => r.turnId));
  return unread.filter(({ text }) => !/"event":"(?:queued|started|resting)"/.test(text) && !counted.has(/"turnId":"([^"]*)"/.exec(text)?.[1]))
    .map((r) => ({ ...r, key: createHash('sha256').update(r.text).digest('hex').slice(0, 16) }));
}
/** K30: Away's cost cap from its own log (`readRows`): the turns of the last day and what each harness reported. */
export const costOf = (state, read, now) => costCap(state, turnTokens(read.rows, state, now), now, unreadCosts(read));
/** All the log holds that was spent or may hide it: `{key, at}` each, a turn's key its id (`keptSpending` in ./budget.mjs). */
export const spendingOf = (read) => [...endedTurns(read.rows), ...unreadCosts(read)];
export function logWake(home, wake, event, { soul, turnId = null, outcome = null, action, receipt, tokens, now = Date.now() } = {}) {
  mkdirSync(area(home), { recursive: true, mode: 0o700 });
  const time = typeof wake.happenedAt === 'string' ? Date.parse(wake.happenedAt) : wake.happenedAt;
  const row = { version: 1, wakeId: wake.wakeId, intentionId: wake.intentionId ?? null, soul,
    happenedAt: new Date(Number.isFinite(time) ? time : now).toISOString(), at: new Date(now).toISOString(), event,
    reason: String(wake.reason ?? 'work waiting').slice(0, 1000), turnId, outcome, ...(action ? { action } : {}), ...(receipt ? { receipt } : {}),
    // #5887: on a turn's end rows, what its harness reported spending on the whole turn (null: it reported none).
    ...(tokens !== undefined ? { tokens } : {}) };
  const file = join(area(home), 'log.jsonl');
  let had = ''; try { had = readFileSync(file, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // A row cut off as it was written has no line end: the next row starts on a line of its own.
  appendFileSync(file, `${had && !had.endsWith('\n') ? '\n' : ''}${JSON.stringify(row)}\n`, { mode: 0o600 });
  const lines = [...linesOf(had), JSON.stringify(row)];
  if (lines.length > LOG_LIMIT) {
    let dropped = 0; try { dropped = Number(readFileSync(join(area(home), 'log-dropped'), 'utf8')) || 0; } catch { /* first rotation */ }
    // A row nobody could read is never thrown away: it moves to a file of its own.
    const unread = lines.slice(0, -LOG_LIMIT).filter((l) => !parsed(l));
    if (unread.length) appendFileSync(join(area(home), 'log-unread.jsonl'), unread.join('\n') + '\n', { mode: 0o600 });
    // Written beside and renamed over, so a power cut here leaves the old log.
    writeFileSync(`${file}.tmp`, lines.slice(-LOG_LIMIT).join('\n') + '\n', { mode: 0o600 }); renameSync(`${file}.tmp`, file);
    writeFileSync(join(area(home), 'log-dropped'), String(dropped + lines.length - LOG_LIMIT), { mode: 0o600 });
  }
  return row;
}
/** Each ended away turn, once by its id (`key`), with the tokens its harness reported (null: none). */
function endedTurns(rows) {
  const turns = new Map();
  for (const r of rows) {
    if (!r.turnId || !('tokens' in r) || turns.has(r.turnId)) continue;
    const at = Date.parse(r.at);
    if (Number.isFinite(at)) turns.set(r.turnId, { key: r.turnId, at, tokens: r.tokens });
  }
  return [...turns.values()];
}
/** Those of the 24 hours before `now`, each `at` the time it counts from (`state`: away's, which keeps it). */
const turnTokens = (rows, state, now) => endedTurns(rows).map((t) => ({ ...t, at: countsFrom(state, t, now) })).filter((t) => now - t.at <= 24 * HOUR);
/**
 * #5887: tokens per away turn and per away hour, over the last 24 hours of the log. A turn's end rows each carry the
 * whole turn's tokens, so each turn is counted once, by its id. Per away hour divides by the hours away was on in
 * that window, at least one (`enabledAt`, when away was last switched on; off: the whole window). `unreported`: turns that ended
 * with no count from their harness.
 */
export function tokenSummary(rows, { now = Date.now(), enabledAt = null, state = {} } = {}) {
  const from = now - 24 * HOUR, turns = turnTokens(rows, state, now);
  const reported = turns.filter((t) => Number.isFinite(t.tokens?.total));
  const sum = (list) => list.reduce((n, t) => n + t.tokens.total, 0), day = sum(reported);
  const hours = Math.max((now - Math.max(from, Number.isFinite(enabledAt) ? enabledAt : from)) / HOUR, 1);
  return { turns: turns.length, unreported: turns.length - reported.length, perTurn: reported.length ? Math.round(day / reported.length) : null,
    perAwayHour: reported.length ? Math.round(day / hours) : null, lastHour: sum(reported.filter((t) => t.at >= now - HOUR)), last24h: day,
    ...(reported.some((t) => Number.isFinite(t.tokens.costUsd)) ? { costUsd24h: Math.round(reported.reduce((n, t) => n + (t.tokens.costUsd ?? 0), 0) * 10000) / 10000 } : {}) };
}
export function droppedLogRows(home) { try { return Number(readFileSync(join(area(home), 'log-dropped'), 'utf8')) || 0; } catch { return 0; } }
export function plainRow(row) { return `${row.at ?? row.happenedAt} ${row.soul}: ${row.event} — ${row.reason}; intention ${row.intentionId ?? 'none'}, turn ${row.turnId ?? 'none'}; ${row.outcome ?? 'waiting'}${row.receipt ? `; receipt ${row.receipt.sequence}: ${row.receipt.phase}` : ''}${Number.isFinite(row.tokens?.total) ? `; turn tokens ${row.tokens.total}` : ''}`; }
