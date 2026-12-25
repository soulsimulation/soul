// The question sets follow their worlds. Every id a set names is a row's number in its template's order, so a template
// that gains or loses one thing renumbers the rest, and a pinned set refuses to run on it. An imported row also keeps
// its import origin (field 1), which does not change while the thing stays in the template: `origins.json` holds, per world, the
// origin and the template's name of every id the sets use, and these functions move a set to today's numbers by them.
//
// Nothing is guessed: an id whose origin today's world does not hold is `lost`, and a question all of whose answers are
// lost fails the run by name. A row today's template calls something else is `renamed`: the same row, its name moved with it.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ORIGINS = join(here, 'origins.json');
const ID = /[0-9a-f]{32}-\d+/g;

/** The origins file: `{schema, worlds: {<world>: {<number>: [origin, name]}}}` (`<number>`: the id after its scope). */
export const readOrigins = () => JSON.parse(readFileSync(ORIGINS, 'utf8')).worlds;

/** Every id named anywhere in `value` (a set's query, a cast, a pass), each once. */
export const idsIn = (value) => [...new Set(JSON.stringify(value).match(ID) ?? [])];

/** What `origins.json` keeps for `ids`, read from a copy's rows (`rowsOf`: `id`, `origin`, `name`). */
export function originsOf(ids, rows) {
  const out = {};
  for (const id of ids) { const r = rows.get(id); if (r) out[id.slice(33)] = [r.origin ?? null, r.name]; }
  return out;
}

/** The move from a set's ids to today's rows: `{to: Map old id → new id, renamed: Map new id → [old name, new name], lost: [old id],
 *  at: Map origin → today's row}`.
 *  `kept` is the world's part of `origins.json`, `rows` today's copy's rows after the same steps. A row a creator's script made (a
 *  label) has no origin: it is the one row without one that has its name. */
export function moveOf(ids, kept, rows) {
  const at = new Map(), made = new Map();
  for (const r of rows.values()) if (r.origin) at.set(r.origin, r); else made.set(r.name, made.has(r.name) ? null : r);
  const to = new Map(), renamed = new Map(), lost = [];
  for (const id of ids) {
    const was = kept[id.slice(33)], now = was && (was[0] === null ? made.get(was[1]) : at.get(was[0]));
    if (!now) { lost.push(id); continue; }
    to.set(id, now.id);
    if (now.name !== was[1]) renamed.set(now.id, [was[1], now.name]);
  }
  return { to, renamed, lost, at };
}

/** `value` with every id moved; an id that is lost stands as it is (no row today has it by right: the caller drops it). */
export function moved(value, move) {
  // One pass over the text, so an id moved onto another's old number is never moved twice.
  return JSON.parse(JSON.stringify(value).replace(ID, (id) => move.to.get(id) ?? id));
}

/** A set's questions moved: each accepted answer by its origin and with today's name; a lost answer dropped, and a question
 *  left with none named in `unasked` (its answers were all lost; a question that wants nothing found has none to lose). */
export function followed(queries, move) {
  const unasked = [], lost = new Set(move.lost);
  const out = queries.map((q) => {
    // An answer written by its origin alone needs no pin: today's row of that origin, by the name it has there.
    const byOrigin = (a) => { const r = a.id || !a.origin ? null : move.at?.get(a.origin); return r ? { ...a, id: r.id, name: r.name } : a; };
    const accept = (q.accept === 'none' ? [] : q.accept).map(byOrigin).filter((a) => a.id || !a.origin).filter((a) => !a.id || !lost.has(a.id.split('/')[0]));
    if (Array.isArray(q.accept) && q.accept.length && !accept.length && !q.acceptKinds) unasked.push(q.id);
    if (q.accept === 'none') return q;
    const m = moved({ ...q, accept: accept.filter((a) => !a.origin) }, move);
    m.accept.push(...accept.filter((a) => a.origin)); // already today's ids
    if (Array.isArray(m.accept)) for (const a of m.accept) {
      const [id, part] = String(a.id ?? '').split('/'), n = move.renamed.get(id);
      if (n && a.name === (part ? `${n[0]}/${part}` : n[0])) a.name = part ? `${n[1]}/${part}` : n[1];
    }
    return m;
  });
  return { queries: out, unasked };
}

/** What an answer costs its reader: the bytes of the line the command prints, and of those the ids'. Tokens are an estimate, bytes
 *  over four, as the read budget counts them (`budget.test.mjs`): no tokenizer runs here. */
export function costOf(answer) {
  const line = JSON.stringify(answer) + '\n';
  return { bytes: Buffer.byteLength(line), ids: (line.match(ID) ?? []).reduce((n, s) => n + s.length, 0), tokens: Math.round(Buffer.byteLength(line) / 4) };
}
