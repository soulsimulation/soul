// How far an import came (soulsimulation/soulsimulation#10986), so the same command goes on where it stopped and places nothing
// twice: in the home, `imports/<file and world>.jsonl`, a line at a time, each written before what follows from it. One record
// belongs to one file (by its bytes) and one world; it goes when the import is whole.
//
//   { "format": "souls-import/1" }
//   { "matched": { <the file's id>: <the world's> } }    what the world held already, as the first run found it
//   { "ask": { sequence, actor, seen, rows } }           an edit, before it is sent: what it makes, in the order of its operations
//   { "took": { <the file's id>: <the world's> } }       its answer
//
// An edit asked and not answered here is settled before anything else is sent: by the world's own answer to its number, or, when
// the world keeps that no longer, by what stands (`foundIn`).

import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FORMAT = 'souls-import/1';
const split = (id) => { const k = id.lastIndexOf('-'); return [id.slice(0, k), Number(id.slice(k + 1))]; };
/** The highest number of each scope among `ids`, over those in `seen`: an id made later is above them, or of another scope. */
export function highest(ids, seen = {}) {
  const out = { ...seen };
  for (const id of ids) { const [scope, n] = split(id); if (!(out[scope] >= n)) out[scope] = n; }
  return out;
}

/** The record of the import of `bytes` into `world`, as `home` keeps it; an unfinished last line is one that was never
 *  written, and a record that cannot be read otherwise is refused: going on without it would place things twice. */
export function recordOf(home, world, bytes) {
  const name = createHash('sha256').update(String(world)).update('\0').update(createHash('sha256').update(bytes).digest()).digest('hex').slice(0, 32);
  const path = join(home, 'imports', `${name}.jsonl`), placed = new Map(), matched = new Map();
  let ask = null, text = null;
  try { text = readFileSync(path, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw refused(e.message); }
  const lines = text === null ? [] : text.split('\n'), torn = lines.pop();
  try {
    lines.forEach((l, k) => {
      const r = JSON.parse(l);
      if (k === 0 && r.format !== FORMAT) throw new Error('another format');
      for (const [s, t] of Object.entries(r.matched ?? {})) matched.set(s, t);
      if (r.ask) ask = r.ask;
      if (r.took) { for (const [s, t] of Object.entries(r.took)) placed.set(s, t); ask = null; }
    });
  } catch (e) { throw refused(`${path}: ${e.message}`); }
  if (torn) writeFileSync(path, lines.map((l) => `${l}\n`).join(''));
  let begun = lines.length > 0;
  const write = (r) => {
    try {
      if (!begun) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify({ format: FORMAT })}\n`); begun = true; }
      appendFileSync(path, `${JSON.stringify(r)}\n`);
    } catch (e) { throw refused(e.message); }
  };
  return {
    placed, matched, begun: () => begun, asked: () => ask,
    matches(pairs) { if (matched.size) return; for (const [s, t] of pairs) matched.set(s, t); write({ matched: Object.fromEntries(pairs) }); },
    asks(a) { ask = a; write({ ask: a }); },
    /** The asked edit's outcome: what of the file became what, or null for one that was not made. */
    took(ids) { for (const [s, t] of Object.entries(ids ?? {})) placed.set(s, t); ask = null; write({ took: ids ?? {} }); },
    /** The import is whole. A record that stays by mistake places nothing twice. */
    end() { try { rmSync(path, { force: true }); begun = false; } catch { /* as said */ } },
  };
}
const refused = (why) => Object.assign(new Error(String(why).slice(0, 200)), { code: 'import.record' });

/** What an edit makes, for `ask`: each place and link in the order of its operations (`names`: name -> the file's id). */
export const rowsAsked = (ops, names) => ops.filter((o) => o.op === 'place' || o.op === 'link').map((o) => [names.get(o.name),
  o.op === 'link' ? `${o.type} ${o.ends.join(' ')}` : `${o.kind} ${o.in} ${(o.atUm ?? []).join(' ')}`]);

/** What of an asked edit stands in `nodes`, the world's now: the file's id -> the world's, or null when it was not made. The
 *  world numbers what one edit makes in the order of its operations, without a gap, so one thing found where it was put gives
 *  the number of all; a thing that has been moved since is known by it, and one that is gone is not in the answer. */
export function foundIn({ rows, seen }, nodes) {
  const by = new Map(), all = new Set(), starts = new Map();
  const add = (id, key) => { const [scope, n] = split(id); all.add(id); if (!(seen[scope] >= n)) by.set(key, [...(by.get(key) ?? []), [scope, n]]); };
  for (const n of nodes) {
    add(n.id, `${n.kind} ${n.parent} ${(n.pose?.at ?? []).map(String).join(' ')}`);
    for (const l of n.links ?? []) add(l.id, `${l.type} ${l.ends.join(' ')}`);
  }
  rows.forEach(([, key], k) => { for (const [scope, n] of (by.get(key) ?? []).filter((x) => x[1] >= k)) { const at = `${scope}-${n - k}`; starts.set(at, (starts.get(at) ?? 0) + 1); } });
  if (!starts.size) return null;
  const [scope, first] = split([...starts].reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  return Object.fromEntries(rows.map(([src], k) => [src, `${scope}-${first + k}`]).filter(([, id]) => all.has(id)));
}
