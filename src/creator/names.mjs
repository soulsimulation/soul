// souls#6454: `names check [<file>]`, the naming convention (`help names`, src/help/names.md) held against a naming
// pass or the whole world. Pure: over the copy's rows (`brief/copy.mjs` `rowsOf`: id, name, kind, scale, parent,
// aliases, uses, what, `titled`), the kind entries, and, for a file, the rows its `about` and `place` operations give,
// resolved on the copy as `apply-batch --dry-run` resolves them (`resolvedRows`). Each break names its node, the rule's
// number (the page's) and what is wrong; an error makes the check fail, advice does not. With no file only rules 1, 2
// and 7 are checked: the world's older words are not a pass's.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { AWAY_M, cardWordsOf, fold, kindWordsOf, partAway, stem, tokensOf, verbsOf } from '../find/find.mjs';

/** The page's numbers: a label's words and bytes, other names, uses and a use's words, a description, a node's words. */
export const LABEL_WORDS = 4, LABEL_BYTES = 120, ALIASES_MOST = 6, USES_MOST = 4, USE_WORDS = 4, WHAT_BYTES = 240;
export const NODE_BYTES = 150, LONG_BYTES = 400;
/** Scales that are places (a label in title case, a description allowed); the rest are things. */
const PLACES = new Set(['place', 'building', 'region']);
/** The name the copy gives a row nobody named: its kind and a counter ("room 12"); and an importer's name for it and
 *  nothing more, a template slug ("kitchen-fridge", "eden-house-1"): neither is a label. */
const NAMELESS = /^[a-z_]+ \d+$/, SLUG = /^[a-z0-9_]+(-[a-z0-9_]+)+$/;
const bytes = (s) => Buffer.byteLength(String(s ?? ''));
const plain = (kind) => String(kind ?? '').replace(/@.*$/, '').replace(/^.*:/, '');
/** A kind's own name as words: `eden:coffee_table` → "coffee table". */
const kindName = (kind) => plain(kind).replace(/[-_]+/g, ' ').trim();
const same = (a, b) => fold(a).trim().replace(/\s+/g, ' ') === fold(b).trim().replace(/\s+/g, ' ');
const wordsIn = (s) => String(s ?? '').trim().split(/\s+/).filter(Boolean);
const named = (r) => !!r?.titled && !NAMELESS.test(r.name ?? '') && !SLUG.test(r.name ?? '');
/** Whether the words `inner` stand whole, in order, in `outer` (each by its stem). */
function holds(outer, inner) {
  const o = outer.map(stem), i = inner.map(stem);
  if (!i.length || i.length > o.length) return false;
  for (let k = 0; k + i.length <= o.length; k++) if (i.every((w, j) => w === o[k + j])) return true;
  return false;
}

/** A level's own words: its label without the levels above it that it repeats ("Mimos Coffee Table" in Mimos is
 *  "coffee table"), so a thing on it that repeats those is found to repeat it. */
function ownWords(a, above) {
  let t = tokensOf(a.name);
  for (const b of above.filter(named)) {
    const w = tokensOf(b.name).map(stem);
    for (let k = 0; w.length && k + w.length <= t.length; k++) if (w.every((x, j) => x === stem(t[k + j]))) { t = [...t.slice(0, k), ...t.slice(k + w.length)]; break; }
  }
  return t.length === tokensOf(a.name).length ? [] : t;
}

/** A row's scale, or a new row's from its kind (a room, place or area is a place). */
const scaleOf = (r) => r.scale ?? (/:(room|place|area|path)$/.test(String(r.kind ?? '').replace(/@.*$/, '')) ? 'place' : 'thing');

/** What a row is in, nearest first: its parents (a named place's building first, K14's `within`). */
function ancestors(view, r) {
  const out = [], seen = new Set([r.id]);
  for (let id = r.within?.in ?? r.parent; id != null && !seen.has(id);) {
    const a = view.get(id);
    if (!a) break;
    seen.add(id);
    out.push(a);
    id = a.within?.in ?? a.parent;
  }
  return out;
}
/** The place a row's label must be once in: its nearest building or room, else (a place) the world, else its region. */
function scopeOf(r, up) {
  const p = up.find((a) => a.scale === 'place' || a.scale === 'building');
  if (p) return p.id;
  if (PLACES.has(scaleOf(r))) return 'world';
  return up.find((a) => a.scale === 'region')?.id ?? 'world';
}

/**
 * A file's `about` and `place` operations over the copy's rows: each op's row with its words in place of the copy's.
 * `ops`: `[{ i, id?, parent?, kind?, title?, aliases?, uses?, what?, long?, import? }]` (`resolvedRows`); an op with no
 * id is a new thing (`place`), its id `op <i>`, its parent an id or `op <j>`.
 */
function overlay(rows, ops) {
  const view = new Map(rows), mine = [];
  for (const o of ops) {
    const was = o.id !== undefined ? rows.get(o.id) : null;
    if (o.id !== undefined && !was) continue;
    const r = {
      ...(was ?? { id: `op ${o.i}`, kind: o.kind, parent: o.parent ?? null }),
      within: was?.within,
      titled: o.title !== undefined || !!was?.titled,
      name: o.title ?? was?.name ?? o.import ?? `op ${o.i}`,
      ...(o.aliases !== undefined ? { aliases: o.aliases } : {}),
      ...(o.uses !== undefined ? { uses: o.uses } : {}),
      ...(o.what !== undefined ? { what: o.what } : {}),
    };
    view.set(r.id, r);
    mine.push({ op: o, row: r });
  }
  return { view, mine };
}

/** Rule 5: a use that only repeats words the kind's entry says already (its acts, forms, synonyms, its own name). */
function kindSays(entry, kind) {
  return new Set([...verbsOf(entry).flatMap(tokensOf), ...kindWordsOf(entry), ...cardWordsOf(entry), ...tokensOf(kindName(kind))].map(stem));
}

/**
 * The convention held against `rows` (a Map or list of the copy's rows); with `ops` (a file's resolved rows), against
 * those nodes, every rule the page checks; with none, against every named row, rules 1, 2 and 7.
 * → `{ ok, breaks: [{ id, name, rule, error | advice, ids?, bytes? }], counts, bytes }`.
 */
export function checkRows(rows, kinds = {}, ops = null, { spot = null } = {}) {
  const base = rows instanceof Map ? rows : new Map([...rows].map((r) => [r.id, r]));
  const { view, mine } = ops ? overlay(base, ops) : { view: base, mine: null };
  const checked = mine ?? [...view.values()].filter(named).map((row) => ({ op: null, row }));
  const breaks = [], error = (r, rule, said, more = {}) => breaks.push({ id: r.id, name: r.name, rule, error: said, ...more });
  const advice = (r, rule, said) => breaks.push({ id: r.id, name: r.name, rule, advice: said });
  // Every row's place and kind, once: rule 1's kind alone beside another of its kind, rule 7's alike labels.
  const ups = new Map(), scopes = new Map(), ofKind = new Map(), labelled = new Map();
  const upOf = (r) => { let u = ups.get(r.id); if (!u) ups.set(r.id, (u = ancestors(view, r))); return u; };
  for (const r of view.values()) {
    if (r.scale === 'soul' || r.scale === 'part' || r.soul) continue;
    const s = scopeOf(r, upOf(r));
    scopes.set(r.id, s);
    const k = `${s}\n${plain(r.kind)}`;
    ofKind.set(k, (ofKind.get(k) ?? 0) + 1);
    if (!named(r)) continue;
    const l = `${s}\n${fold(r.name).trim().replace(/\s+/g, ' ')}`;
    if (!labelled.has(l)) labelled.set(l, []);
    labelled.get(l).push(r);
  }
  let added = 0;
  const alike = new Set();
  for (const { op, row: r } of checked) {
    const scale = scaleOf(r), place = PLACES.has(scale), up = upOf(r), label = r.name;
    if (named(r)) {
      // Rule 1: a label's length, its case, a digit, the kind alone where another of its kind stands
      const w = wordsIn(label);
      if (w.length > LABEL_WORDS || bytes(label) > LABEL_BYTES) error(r, 1, `a label is 1 to ${LABEL_WORDS} words of at most ${LABEL_BYTES} bytes: ${w.length} words, ${bytes(label)} bytes`);
      const capital = w.filter((x) => /^\p{Lu}\p{Ll}/u.test(x));
      if (place && /^\p{Ll}/u.test(label)) advice(r, 1, 'a place\'s or a building\'s label is in title case');
      if (!place && capital.length) advice(r, 1, `a thing's label is in lower case: ${capital.join(', ')}`);
      if (/\d/.test(label)) advice(r, 1, 'no number in a label unless the thing shows one');
      if (same(label, kindName(r.kind)) && (ofKind.get(`${scopes.get(r.id)}\n${plain(r.kind)}`) ?? 0) > 1) advice(r, 1, 'the kind alone, where another of its kind stands: add what it is next to, its side or a quality');
      // Rule 2: a label repeats no level above it
      const t = tokensOf(label);
      const over = up.find((a, k) => named(a) && (holds(t, tokensOf(a.name)) || holds(t, ownWords(a, up.slice(k + 1)))));
      if (over) error(r, 2, `repeats "${over.name}" (${over.id}), a level above it`);
      // Rule 7: one label once in a place, one place name once in the world
      const l = `${scopes.get(r.id)}\n${fold(label).trim().replace(/\s+/g, ' ')}`, all = labelled.get(l) ?? [];
      if (all.length > 1 && !alike.has(l)) {
        alike.add(l);
        error(r, 7, scopes.get(r.id) === 'world' ? 'a place name used more than once in the world' : 'labelled alike in one place', { ids: all.map((x) => x.id) });
      }
    }
    // Rule 2: a thing named inside a building or a room that has no name
    if (named(r) || op) {
      const bare = up.find((a) => (a.scale === 'building' || /:room$/.test(String(a.kind))) && !named(a));
      if (bare) error(r, 2, `it is in ${bare.id}, a ${bare.scale === 'building' ? 'building' : 'room'} with no name: name it first`);
    }
    if (!op) continue;
    // A file's words (rules 4, 5, 6 and the bytes of a node), the import name not counted
    const others = (op.aliases ?? []).filter((a) => a !== op.import), uses = op.uses ?? [];
    const kind = kindName(r.kind);
    if (others.length > ALIASES_MOST) error(r, 4, `at most ${ALIASES_MOST} other names: ${others.length}`);
    for (const a of others) {
      if (kind && same(a, kind)) error(r, 4, `"${a}" is the kind's own name`);
      else if ((r.uses ?? []).some((u) => same(u, a))) error(r, 4, `"${a}" is one of its uses`);
    }
    if (uses.length > USES_MOST) error(r, 5, `at most ${USES_MOST} uses in a pass: ${uses.length}`);
    const says = uses.length ? kindSays(kinds?.[r.entry ?? r.kind] ?? kinds?.[r.kind], r.kind) : null;
    for (const u of uses) {
      if (wordsIn(u).length > USE_WORDS) error(r, 5, `"${u}": a use is 1 to ${USE_WORDS} words`);
      if (/\p{Lu}/u.test(u)) error(r, 5, `"${u}": a use is lower case`);
      const t = tokensOf(u);
      if (t.length && t.every((x) => says.has(stem(x)))) error(r, 5, `"${u}" only repeats what its kind says`);
    }
    if (op.what !== undefined) {
      if (bytes(op.what) > WHAT_BYTES) error(r, 6, `a description is at most ${WHAT_BYTES} bytes: ${bytes(op.what)}`);
      if (!place && !op.long) error(r, 6, 'a description only for a place, a building or a landmark ("long": true)');
    }
    const n = bytes(op.title ?? '') + others.reduce((s, a) => s + bytes(a), 0) + uses.reduce((s, u) => s + bytes(u), 0) + bytes(op.what ?? '');
    added += n;
    const most = op.long ? LONG_BYTES : NODE_BYTES;
    if (n > most) error(r, 'bytes', `${n} bytes of words on one node; at most ${most}`, { bytes: n });
  }
  // souls#6450: with no file, a labelled part its thing left behind (held, in a slot, gone or carried more than AWAY_M
  // off; `spot(id)` is where a node is, µm), which no Soul's find offers now
  if (!ops) for (const r of view.values()) if (partAway(view, r, spot)) advice(r, 'part', `its thing ${r.of} is held, in a slot, gone or more than ${AWAY_M} m away: move the part to it, or remove it`);
  const errors = breaks.filter((b) => b.error).length;
  const counts = { nodes: checked.length, errors, advice: breaks.length - errors, byRule: {} };
  for (const b of breaks) counts.byRule[b.rule] = (counts.byRule[b.rule] ?? 0) + 1;
  if (mine) return { ok: errors === 0, breaks, counts, bytes: added };
  // The world's totals: its rows, its named rows and the bytes of their words
  const world = checked.reduce((s, { row: r }) => s + bytes(r.name) + (r.aliases ?? []).reduce((t, a) => t + bytes(a), 0) + (r.uses ?? []).reduce((t, u) => t + bytes(u), 0) + bytes(r.what), 0);
  const slugs = [...view.values()].filter((r) => r.titled && SLUG.test(r.name ?? '')).length;
  return { ok: errors === 0, breaks, counts: { rows: view.size, named: checked.length, slugs, ...counts }, bytes: world };
}

/**
 * A `souls-named-batch/1` file's `about` and `place` operations as the rows `checkRows` takes, from `apply-batch`'s
 * plan of it on the copy (`named.mjs` `planOf`): an op that resolves to a node gives its id; a new place gives its
 * parent (an id, or `op <j>`, a place earlier in the file); one that resolves to nothing is left out, with its line.
 * → `{ rows, unresolved: [{ i, node, status, detail? }] }`.
 */
export function resolvedRows(batch, plan) {
  const rows = [], unresolved = [];
  for (const e of plan) {
    const op = batch.ops[e.i];
    if (op?.op !== 'about' && op?.op !== 'place') continue;
    const words = { ...(op.title !== undefined ? { title: String(op.title).trim() } : {}), ...(Array.isArray(op.aliases) ? { aliases: op.aliases.map((a) => String(a).trim()) } : {}),
      ...(Array.isArray(op.uses) ? { uses: op.uses.map((u) => String(u).trim()) } : {}), ...(typeof op.what === 'string' ? { what: op.what.trim() } : {}), ...(op.long === true ? { long: true } : {}) };
    if (op.op === 'about') {
      if (!e.id) { unresolved.push({ i: e.i, node: op.node, status: e.status, ...(e.detail ? { detail: e.detail } : {}) }); continue; }
      rows.push({ i: e.i, id: e.id, import: String(op.node).split('/').pop(), ...words });
      continue;
    }
    const name = String(op.name ?? '').trim();
    if (e.id) { rows.push({ i: e.i, id: e.id, import: name, ...words }); continue; }
    const place = e.ops?.find((o) => o.op === 'place');
    if (e.status !== 'ready' || !place) { unresolved.push({ i: e.i, node: name, status: e.status, ...(e.detail ? { detail: e.detail } : {}) }); continue; }
    const parent = typeof place.in === 'object' ? `op ${place.in.entry}` : place.in;
    rows.push({ i: e.i, kind: op.kind, parent, import: name, ...words, aliases: [name, ...(words.aliases ?? []).filter((a) => a !== name)] });
  }
  return { rows, unresolved };
}

/**
 * `names check [<file>]`: with a file, its operations resolved on the copy (`ask` export, as `apply-batch --dry-run`
 * resolves them) and their rows checked over the copy's; with none, the world's named rows. The daemon checks (`names`,
 * read only): nothing is sent to the world. Each break and each op that resolved to nothing is a line given to `print`;
 * → the summary: counts and bytes, `ok: false` on an error.
 */
export async function namesCheck({ file = null }, ask, print) {
  let rows = null, unresolved = [];
  if (file) {
    const { SCHEMA, liftOf, planOf } = await import('./named.mjs');
    let batch;
    try { batch = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { ok: false, code: 'named.file', detail: `${file}: ${e.code ?? e.message}` }; }
    if (batch?.schema !== SCHEMA || !Array.isArray(batch.ops)) return { ok: false, code: 'named.format', detail: `a ${SCHEMA} file with a list of ops` };
    const tmp = mkdtempSync(join(tmpdir(), 'names-check-'));
    let world;
    try {
      const out = join(tmp, 'world.souls.json'), x = await ask({ op: 'export', file: out });
      if (x.ok === false) return x;
      world = JSON.parse(readFileSync(out, 'utf8'));
    } finally { rmSync(tmp, { recursive: true, force: true }); }
    // Heights do not change a name: a copy with no ground tiles places on the ground at 0
    const lift = (await liftOf(world).catch(() => null)) ?? (() => 0);
    let kinds = {};
    if (batch.ops.some((o) => o?.op === 'place' && o.on !== undefined && o.slot === undefined)) {
      const d = await ask({ op: 'describe' });
      if (d.ok === false) return d;
      kinds = d.kinds ?? {};
    }
    ({ rows, unresolved } = resolvedRows(batch, planOf(batch, world, lift, kinds)));
  }
  const said = await ask({ op: 'names', ...(rows ? { rows } : {}) });
  if (!Array.isArray(said.breaks)) return said;
  for (const u of unresolved) print({ i: u.i, node: u.node, unresolved: u.status, ...(u.detail ? { detail: u.detail } : {}) });
  for (const b of said.breaks) print(b);
  const errors = said.counts.errors;
  return { ok: errors === 0, ...(file ? { file: basename(file), unresolved: unresolved.length } : {}), counts: said.counts, bytes: said.bytes };
}
