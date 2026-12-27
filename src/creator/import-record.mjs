// How far an import came (soulsimulation/soulsimulation#10986), so the same command goes on where it stopped and places nothing
// twice: in the home, `imports/<file and world>.jsonl`, a line at a time, each written before what follows from it. One record
// belongs to one file (by its bytes) and one world; it goes when the import is whole.
//
//   { "format": "souls-import/1" }
//   { "matched": { <the file's id>: <the world's> }, "rule": 2, "land"?: true, "build"?: <name> }    what the world held already,
//                                                           as the first run found it, whether the file's land comes too, and the
//                                                           build all its edits are steps of, if it has its own. One
//                                                           without this rule took things alike by number alone: it is found anew
//   { "ask": { sequence, actor, seen, rows, sets } }     an edit, before it is sent: what it makes, in the order of its operations
//   { "took": { <the file's id>: <the world's> } }       its answer; null for one that was not made
//   { "back": [5, 6] }                                   the numbers of its edits that were taken back: what they set is to be set again
//
// An edit asked and not answered here is settled before anything else is sent: by the world's own answer to its number, or, when
// the world keeps that no longer, by what stands (`foundIn`).

import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FORMAT = 'souls-import/1', RULE = 2;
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
  const path = join(home, 'imports', `${name}.jsonl`), placed = new Map(), matched = new Map(), set = new Set(), sets = [], back = new Set(); // `sets`: by edit; `back`: the numbers of those taken back
  const tookIt = (ids) => { if (ids) { for (const [s, t] of Object.entries(ids)) placed.set(s, t); const its = back.has(sets.length + 1) ? [] : ask?.sets ?? []; for (const f of its) set.add(f); sets.push(its); } ask = null; };
  let ask = null, text = null, land = false, build = null;
  try { text = readFileSync(path, 'utf8'); } catch (e) { if (e.code !== 'ENOENT') throw refused(e.message, UNREAD); }
  const lines = text === null ? [] : text.split('\n'), torn = lines.pop();
  try {
    lines.forEach((l, k) => {
      const r = JSON.parse(l);
      if (k === 0 && r.format !== FORMAT) throw new Error('another format');
      if (r.rule === RULE && r.land) land = true;
      if (r.rule === RULE) for (const [s, t] of Object.entries(r.matched ?? {})) matched.set(s, t);
      if (typeof r.build === 'string') build = r.build;
      if (r.ask) { ask = r.ask; if (!Number.isSafeInteger(ask.sequence) || !Array.isArray(ask.rows) || !ask.seen) throw new Error('an edit that is no edit'); }
      if (r.took !== undefined) tookIt(r.took);
      if (Array.isArray(r.back)) { for (const n of r.back) { back.add(n); if (sets[n - 1]) sets[n - 1] = []; } set.clear(); for (const f of sets.flat()) set.add(f); }
    });
  } catch (e) { throw refused(`${path}: ${e.message}`, UNREAD); }
  if (torn) writeFileSync(path, lines.map((l) => `${l}\n`).join(''));
  // What follows half a line could never be read: after a write that failed this run writes nothing more, and asks nothing more
  // either (an edit is written down first). The next drops the half line and asks the world.
  let begun = lines.length > 0, stopped = null;
  const write = (r) => {
    try {
      if (!begun) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, `${JSON.stringify({ format: FORMAT })}\n`); begun = true; }
      appendFileSync(path, `${JSON.stringify(r)}\n`);
    } catch (e) { throw stopped = refused(e.message); }
  };
  return {
    placed, matched, set, begun: () => begun, asked: () => ask, build: () => build,
    /** The step of its build the next edit is: they are numbered from the import's first, whatever stopped it between. */
    step: () => `import ${sets.length + 1}`,
    get land() { return land; },
    /** The first line of a record. `called`: the build every edit of this import is a step of; one begun without it gets none. */
    matches(pairs, withLand = false, called = null) {
      if (matched.size) return;
      land = withLand;
      if (!begun) build = called;
      for (const [s, t] of pairs) matched.set(s, t);
      write({ matched: Object.fromEntries(pairs), rule: RULE, ...(land ? { land } : {}), ...(build ? { build } : {}) });
    },
    asks(a) { if (stopped) throw stopped; ask = a; write({ ask: a }); },
    /** The asked edit's outcome: what of the file became what, or null for one that was not made. */
    took(ids) { tookIt(ids); if (!stopped) write({ took: ids ?? null }); },
    /** Whether an edit of this import was made and not taken back. */
    any: () => sets.some((_, k) => !back.has(k + 1)),
    /** The newest edit that stands was taken back. */
    back() {
      const k = sets.findLastIndex((_, i) => !back.has(i + 1));
      if (k < 0) return;
      back.add(k + 1); sets[k] = [];
      set.clear(); for (const f of sets.flat()) set.add(f);
      if (!stopped) write({ back: [k + 1] });
    },
    /** The import is whole. A record that stays by mistake places nothing twice. */
    end() { try { rmSync(path, { force: true }); begun = false; } catch { /* as said */ } },
  };
}
/** The number of an import's edit by its step (`step` above), or null. */
export const editOf = (step) => { const n = /^import (\d{1,9})$/.exec(String(step))?.[1]; return n ? Number(n) : null; };
/** Of the import whose edits were the build `name`, those numbered `back` were taken back. When that is all of them, it has come no way at all. */
export function undone(home, name, back) {
  const dir = join(home, 'imports');
  if (!back.length) return;
  try {
    for (const f of readdirSync(dir)) {
      const path = join(dir, f), text = readFileSync(path, 'utf8'), whole = text.slice(0, text.lastIndexOf('\n') + 1); // half a line was never written
      const lines = whole.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
      if (!lines.some((r) => r.build === name)) continue;
      const gone = new Set([...lines.flatMap((r) => r.back ?? []), ...back]), asked = lines.findLastIndex((r) => r.ask) > lines.findLastIndex((r) => r.took !== undefined); // not answered yet: it may have gone in
      const made = lines.filter((r) => r.took).length + asked;
      if (gone.size >= made) rmSync(path, { force: true }); else { if (whole !== text) writeFileSync(path, whole); appendFileSync(path, `${JSON.stringify({ back })}\n`); }
    }
  } catch { /* none is kept */ }
}
const UNREAD = 'import.record-unread';
const refused = (why, code = 'import.record') => Object.assign(new Error(String(why).slice(0, 300)), { code });

/** What an edit makes, for `ask`: each place and link in the order of its operations (`names`: name -> the file's id). */
export const rowsAsked = (ops, names) => ops.filter((o) => o.op === 'place' || o.op === 'link').map((o) => [names.get(o.name),
  o.op === 'link' ? `${o.type} ${o.ends.join(' ')}` : `${o.kind} ${o.in} ${(o.atUm ?? []).join(' ')}`]);

/** The fields an edit sets on what the world held already, for `ask`, and each tile of a land it writes: once taken they are not set again. */
export const setsAsked = (ops) => ops.filter((o) => typeof o.node === 'string').flatMap((o) => (o.op === 'set' ? [`${o.node} ${o.field}`] : o.op === 'rows' ? o.rows.map((r) => `${o.node} ${o.field} ${r[0]},${r[1]}`) : []));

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
