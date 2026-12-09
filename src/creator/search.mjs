// souls#6455: the god searches its own copy. `search` is the Soul client's `find` (`../find/find.mjs`), the same
// function and index, reached through the daemon's `find` op on the creator's copy: each row with its place path
// (`pathOf`), and beside the rows at most three library kinds the words match (`catalog.mjs` `search`). Two lists: a
// row's score and a kind's are not comparable. `who` lists the Souls in the world, what each is on and holds, from the
// same copy. Nothing here asks the world.

import { chainOf, inOf, pathOf, upOf } from '../find/find.mjs';
import { insideOf } from '../brief/inside.mjs';
import { aroundOf, doingOf, stateDefsOf, stateOf } from '../find/state.mjs';
import { search as kindSearch } from './catalog.mjs';

/** How `search` is written. */
export const SEARCH_HOW = 'search <words> [--in <id or name>] [--verb <v>] [--state <word>] [--near <id>] [--limit n]';
/** An answer's bytes when no `--limit` is asked: rows past it are left out and counted in `more`. */
export const SEARCH_BYTES = 2000;
/** The library kinds an answer carries, at most. */
export const SEARCH_KINDS = 3;

/** The daemon request `search`'s words make: `find` with each row's path. Throws a usage error. */
export function searchRequest(args) {
  const w = [...args], opts = {};
  for (const flag of ['--in', '--verb', '--state', '--near', '--limit']) {
    const k = w.indexOf(flag);
    if (k < 0) continue;
    if (w[k + 1] === undefined || w[k + 1].startsWith('--')) throw usageError();
    opts[flag.slice(2)] = w[k + 1];
    w.splice(k, 2);
  }
  if (w.some((x) => x.startsWith('--'))) throw usageError();
  const words = w.join(' ').trim(), limit = opts.limit === undefined ? undefined : Number(opts.limit);
  if (!words && opts.in === undefined && opts.verb === undefined && opts.state === undefined) throw usageError();
  if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= 50)) throw Object.assign(new Error('--limit is 1 to 50'), { code: 'usage' });
  return { op: 'find', words, path: true, ...(opts.in !== undefined ? { in: opts.in } : {}), ...(opts.verb !== undefined ? { verb: opts.verb } : {}),
    ...(opts.state !== undefined ? { state: opts.state } : {}), ...(opts.near !== undefined ? { near: opts.near } : {}), ...(limit !== undefined ? { limit } : {}) };
}
const usageError = () => Object.assign(new Error(SEARCH_HOW), { code: 'usage' });

/** `find`'s answer as the god's: at most three library kinds the words match (`entries`, the home's library), and,
 *  with no `--limit` asked, rows left out past SEARCH_BYTES (counted in `more`, `bytes` saying so). `--near` named a
 *  node the copy does not hold when no row found carries metres. */
export function searchAnswer(req, answer, entries = []) {
  if (answer?.ok === false) return answer;
  if (req.near !== undefined && answer.found?.length && !answer.found.some((f) => f.metres !== undefined)) {
    return { ok: false, code: 'search.near-unknown', detail: `--near ${req.near}: no such node in your copy, or it has no spot`, ...ageOf(answer) };
  }
  // A path's last part names the thing: its words are the kinds' words
  const words = String(req.words ?? '').split(/\s+[/>]\s+/).at(-1);
  const kinds = words ? kindSearch(entries, words, { limit: SEARCH_KINDS }).map((h) => ({ kind: h.row.kind, ...(h.row.category ? { category: h.row.category } : {}), why: h.why.join(' ') })) : [];
  let out = { ...answer, kinds };
  if (req.limit !== undefined) return out;
  // the answer as printed, with what a cut adds (`more`, `bytes`), is what stays within SEARCH_BYTES
  const cut = (o, dropped) => (dropped ? { ...o, more: (answer.more ?? 0) + dropped, bytes: SEARCH_BYTES } : o);
  const size = (o) => Buffer.byteLength(JSON.stringify(o));
  let dropped = 0;
  while (size(cut(out, dropped)) > SEARCH_BYTES && out.found?.length > 1) {
    out = { ...out, found: out.found.slice(0, -1) };
    dropped++;
  }
  return cut(out, dropped);
}
/** The copy's age fields of an answer, kept on a refusal made of it. */
const ageOf = (a) => Object.fromEntries(Object.entries(a).filter(([k]) => ['at', 'age', 'stale', 'changed'].includes(k)));

/** How `who` is written. */
export const WHO_HOW = 'who [--near <id>] [--within <m>]';
/** The daemon request `who`'s words make. Throws a usage error. */
export function whoRequest(args) {
  const w = [...args], opts = {};
  for (const flag of ['--near', '--within']) {
    const k = w.indexOf(flag);
    if (k < 0) continue;
    if (w[k + 1] === undefined) throw Object.assign(new Error(WHO_HOW), { code: 'usage' });
    opts[flag.slice(2)] = w[k + 1];
    w.splice(k, 2);
  }
  const within = opts.within === undefined ? undefined : Number(opts.within);
  if (w.length || (within !== undefined && !(within > 0)) || (within !== undefined && opts.near === undefined)) throw Object.assign(new Error(WHO_HOW), { code: 'usage' });
  return { op: 'who', ...(opts.near !== undefined ? { near: opts.near } : {}), ...(within !== undefined ? { within } : {}) };
}

/**
 * `who`: the Souls' bodies in `rows` (the copy's rows by id), each with its name, id and Soul, where it is (`in`, the
 * nearest three names; `path`), what it is on (a seat, a bed, a thing it uses) and holds, what it is doing, as a Soul's
 * `find` says it (`../find/state.mjs`), and with `metres(row)` (from `--near`) how far, nearest first, kept within
 * `within` metres when given. `kinds`: the kind entries, for a seat's posture.
 */
export function whoRows(rows, { kinds = null, metres = null, within } = {}) {
  // where a body is as `find` says it (K16): its tree's joined with the named places holding it by their outlines
  const around = aroundOf(rows, { kinds }), ins = insideOf(rows), defs = new Map(), out = [];
  for (const row of around.souls) {
    const k = row.entry ?? row.kind;
    if (!defs.has(k)) defs.set(k, stateDefsOf(kinds?.[k]));
    const s = stateOf(row, defs.get(k), rows, around), up = chainOf(rows, ins, row) ?? upOf(row), at = inOf(row, up), m = metres?.(row);
    if (within !== undefined && !(m <= within)) continue;
    const doing = doingOf(s);
    out.push({ id: row.id, name: row.name, ...(row.soul ? { soul: row.soul } : {}), ...(at ? { in: at } : {}), path: pathOf(up, row),
      ...(s.on ? { on: s.on } : {}), ...(s.holding ? { holding: s.holding } : {}), ...(doing ? { doing } : {}), ...(m !== undefined ? { metres: Math.round(m * 10) / 10 } : {}) });
  }
  return out.sort((a, b) => (a.metres ?? Infinity) - (b.metres ?? Infinity) || String(a.name).localeCompare(String(b.name)));
}
