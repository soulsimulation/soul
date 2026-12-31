// soulsimulation/soulsimulation#11484: more than one edit holds, and many of which some do not fit. A long list goes as several
// edits by itself, all steps of one build, so that one `undo --build <name>` takes the whole back; a row, a grid or a line of
// things is placed where there is room, and the answer names those left out, by number, with the reason.
import { TAKEN } from './free-place.mjs';
import { LIST_MOST, OPS_MOST } from './genesis.mjs';

/** What an operation may be to be sent in another edit than the one that names it: what it refers to is known. */
const SPLIT = new Set(['place', 'move', 'set', 'remove']);
const simple = (v) => v === null || typeof v !== 'object' || (Array.isArray(v) ? v.every(simple) : Object.keys(v).every((k) => ['words', 'hex'].includes(k)));
const movable = (o) => SPLIT.has(o?.op) && typeof (o.kind ?? '') === 'string' && o.joins === undefined && o.links === undefined && Object.values(o.fields ?? {}).every(simple) && simple(o.value ?? null);

/** A name for a build nobody named. */
export const buildNamed = (now = Date.now()) => `many-${now.toString(36)}`;
/** Whether `ops` can go as several edits. */
export const splits = (ops) => ops.length > 1 && ops.length <= LIST_MOST && ops.every(movable);
/** Whether `w` (`{ ops, whole?, most? }`) goes as several: `whole` goes at once or not at all; `most` is what one edit takes of it, for what rides along. */
export const tooMany = ({ ops, whole, most = OPS_MOST }) => Array.isArray(ops) && ops.length > most && !whole && splits(ops);
/** The most of `ops` one edit takes, when each takes along what `along(ops)` adds to its own. */
export function mostOf(ops, along) {
  let most = Math.min(OPS_MOST, Math.max(1, Math.ceil(ops.length / 2)));
  while (most > 2 && partsOf(ops, most).some((p) => along(p.ops).length > OPS_MOST)) most = Math.ceil(most / 2);
  return most;
}
/** `ops` without the removals of named places and labelled parts (`kinds`: by id) that go with another of them anyway: named again
 *  in a later edit, each would be gone. */
export function withoutThoseAlong(ops, along, kinds) {
  const own = (o) => o.op === 'remove' && /:(place|part)(@|$)/.test(kinds.get(String(o.node)) ?? ''), rest = ops.filter((o) => !own(o));
  const gone = new Set(along(rest).filter((o) => o.op === 'remove').map((o) => String(o.node)));
  return ops.filter((o) => !own(o) || !gone.has(String(o.node)));
}
/** `ops` in order, at most `most` each; a thing taken away and what takes its place go together. */
export function partsOf(ops, most = OPS_MOST) {
  const out = [];
  for (let from = 0; from < ops.length;) {
    let to = Math.min(from + most, ops.length);
    if (to < ops.length && to - from > 1 && ops[to - 1].op === 'remove' && ops[to].op === 'place') to--;
    out.push({ from, ops: ops.slice(from, to) });
    from = to;
  }
  return out;
}
/** `o` with the things earlier edits made by their ids; null while one of them has none. */
function withIds(o, names, here) {
  let known = true;
  const id = (v) => { if (typeof v !== 'number' || here.has(v)) return v; if (names[v] === undefined) known = false; return names[v]; };
  const out = { ...o, ...(o.in === undefined ? {} : { in: id(o.in) }), ...(o.node === undefined ? {} : { node: id(o.node) }), ...(o.support?.node === undefined ? {} : { support: { ...o.support, node: id(o.support.node) } }) };
  return known ? out : null;
}
const s = (n) => (n === 1 ? '' : 's');

/** `ops` as `check(ops)` judges them, a part at a time: the first refusal, `op` counted in the whole list, else its last answer.
 *  What needs what an earlier part makes is not asked about; `unasked` counts it. */
export function checkedInParts(ops, check, most = OPS_MOST) {
  let last = { ok: true }, unasked = 0;
  for (const p of partsOf(ops, most)) {
    const here = new Set(p.ops.filter((o) => o.op === 'place').map((o) => o.name));
    if (p.ops.some((o) => withIds(o, {}, here) === null)) { unasked += p.ops.length; continue; }
    last = check(p.ops);
    if (last.ok === false) return { ...last, ...(Number.isInteger(last.op) ? { op: last.op + p.from } : {}) };
  }
  return { ...last, ...(unasked ? { unasked } : {}) };
}

/**
 * `ops` sent as several edits by `send({ op: 'edit', ops, build, step })`, one after the other: the answer of all, or the
 * refusal of one with what stands, how to take it back, and `op` counted in the whole list. `keep()`: keeps those made as one set
 * (`as-one.mjs`), and says whether it did: then one undo takes them all.
 */
export async function sendParts(ops, send, { build: its, step, most = OPS_MOST, keep = async () => false } = {}) {
  const build = its ?? buildNamed(), parts = partsOf(ops, most), names = {}, sequences = [], notes = new Set(), more = {};
  // somebody's own build holds more than this: its other steps are not to go with it
  const undo = (n, one) => (one ? 'undo' : its === undefined ? `undo --build ${build}` : `undo, ${n} time${s(n)}`);
  let done = 0;
  for (const [k, p] of parts.entries()) {
    const here = new Set(p.ops.filter((o) => o.op === 'place').map((o) => o.name)), its = p.ops.map((o) => withIds(o, names, here));
    const a = its.includes(null) ? { ok: false, code: 'edit.name-unknown', detail: 'the world gave no id for a thing this needs' } : await send({ op: 'edit', ops: its, build, step: step ?? String(k + 1) });
    if (a.ok === false) {
      // of one nobody answered it is not known whether it is the newest: a build of its own is taken by its name then, and of another's the list says
      const lost = a.code === 'edit.unanswered', one = done > 1 && await keep(), way = lost && its !== undefined ? 'undo --list' : undo(done, one && !lost);
      return { ...a, ...(Number.isInteger(a.op) ? { op: a.op + p.from } : {}), ...(done ? { names, edits: done, undo: way, detail: `${a.detail ?? a.code}. The first ${p.from} of ${ops.length} operations are made, ${done} edit${s(done)}: \`${way}\` ${way === 'undo --list' ? 'shows which stand, each to be taken back by its number' : 'takes them back'}${lost ? `; of the next ${p.ops.length} nobody knows whether they were made too` : ''}` } : {}) };
    }
    done++;
    Object.assign(names, a.names);
    if (a.sequence !== undefined) sequences.push(a.sequence);
    if (a.note) notes.add(a.note);
    for (const [f, v] of Object.entries(a)) {
      if (Array.isArray(v) && f !== 'defines') more[f] = [...(more[f] ?? []), ...v];
      else if (typeof v === 'number' && f.endsWith('_more')) more[f] = (more[f] ?? 0) + v; // those a list does not name
    }
    if (a.warning) more.warning = [more.warning, a.warning].filter(Boolean).join(' ');
  }
  return { ok: true, names, ...more, sequence: sequences.at(-1), edits: done, build, undo: undo(done, done > 1 && await keep()), ...(notes.size ? { note: [...notes].join('; ') } : {}) };
}

/** What the answers `made` of several edits say of where their things stand, as one edit's own answer has it; with `ids`, of
 *  those things alone. */
export function standsOfAll(made, ids) {
  const of = ids && new Set(ids), out = {};
  for (const k of ['under_ground', 'in_air', 'in_water', 'crosses', 'through_wall']) {
    const its = (a) => (a[k] ?? []).filter((t) => !of || of.has(t.id)), said = made.filter((a) => its(a).length), more = said.reduce((n, a) => n + (a[`${k}_more`] ?? 0), 0);
    if (said.length) Object.assign(out, { [k]: said.flatMap(its) }, more ? { [`${k}_more`]: more } : {});
  }
  return out;
}

/**
 * One sentence's row, grid or line of things (`req`: places only, all of one kind), where some spots are taken: the others are placed,
 * and `left_out` names those that are not, `[{ n, at, why }]`, `n` counted from 1. The copy is asked until it finds no more, then the world.
 */
export async function placeWhatFits(ask, req) {
  const out = [], all = req.ops, numberOf = new Map(all.map((o, k) => [o, Number.isInteger(o.name) ? o.name : k + 1]));
  let ops = all, first = null, a = await ask(req);
  while (a.ok === false && a.sent !== true && a.code !== 'edit.unanswered' && TAKEN.has(a.code) && ops[a.op]) {
    first ??= a;
    const o = ops[a.op];
    out.push({ n: numberOf.get(o), at: (o.on_ground ? [o.at[0], o.at[2]] : o.at ?? []).map((v) => Math.round(v / 10) / 100), why: a.detail ?? a.code });
    ops = ops.filter((x) => x !== o);
    if (!ops.length) return { ...first, detail: `${first.detail ?? first.code}. None of the ${all.length} has room` };
    const tried = req.op === 'edit' ? await ask({ ...req, op: 'check', ops }) : null;
    a = tried?.ok === false && Number.isInteger(tried.op) ? tried : await ask({ ...req, ops });
  }
  return !out.length || a.ok === false ? a : { ...a, left_out: out };
}
/** `a`, the answer to many things asked at once, with `left`, those the finder had no room for already, and what it says first: `[{ n, at, why }]`. */
export function leftSaid(a, left = [], { check = false, placed } = {}) {
  const out = [...left, ...(a.left_out ?? [])].sort((x, y) => x.n - y.n);
  if (!out.length || a.ok === false) return a;
  const which = `number${s(out.length)} ${out.slice(0, 6).map((l) => l.n).join(', ')}${out.length > 6 ? ` and ${out.length - 6} more` : ''}`, now = placed - out.length + left.length;
  return { ok: true, says: '', ...a, says: `${check ? 'would place' : 'placed'} ${now} of ${placed + left.length}; ${which} left out, the spot is taken (--exact refuses all instead)`, left_out: out };
}
/** Whether `req` is one sentence's many things of one kind. */
export const isMany = (req) => ['edit', 'check'].includes(req?.op) && req.ops?.length > 1 && req.ops.every((o) => o?.op === 'place' && o.kind === req.ops[0].kind && o.slot === undefined && Array.isArray(o.at));
