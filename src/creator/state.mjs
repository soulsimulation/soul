// souls#6464: a thing's state by the names its kind's entry gives it, a container stocked, and a thing moved to another
// parent, all made on the creator's copy before anything is sent (no engine change).
//
//   names     `set <id> lit false`, `place … --state lit=true` (and `--field`): a name is the entry's `state.<name>.n`,
//             read from the kinds files the home keeps (`<home>/kinds/*.json`); a number is sent as it is. A name the
//             kind does not give is refused `state.unknown` with its names; a home with no kinds files `no-library`.
//   values    a field given by name takes only what its entry says (`true` or `false`, a whole number from its `min` to
//             its `max`, one of an enum's `values`): anything else is refused `state.value` with what it takes, and
//             nothing is sent, for the world keeps a creator's value as it is given.
//   stock     `place <kind> --stocked [n]`, `stock <id> [n]`: each count field the entry's `stock` section names
//             (`stock.<x>.count`) set to n, or to that field's `max`; a kind with no stock section is `place.no-stock`.
//   move --in `move <id> --in <parent> [--at x,y,z]`: one batch, the thing removed and placed again in the new parent
//             with its kind, words (title, aliases, description, uses), state fields and marks; it takes a new id.
//             Given no turn it faces the way it did in the world, whichever way the two parents are turned. A
//             thing with things in it is refused `move.has-contents` (remove takes the whole subtree).

import { batchValue } from './genesis.mjs';
import { byPiece } from './revisions.mjs';
import { conj, qmul, quatOfYaw, signed, unit } from './named.mjs';

/** A node's words (`ABOUT` in souls-god.mjs: title, aliases, description, uses) and its owner and access marks. */
const WORDS = [4, 101, 106, 109], MARKS = [143, 144];
/** What a thing keeps wherever it stands, of its own and not of its kind: where it came from (1 to 3), its boxes, its places, its shape
 *  written out, its size and its colours. A thing put there instead of it (`as`) has its own. */
const OWN = [1, 2, 3, 12, 13, 19, 23, 145];
/** What the world writes on a part a crew has moved, of where it lay before: nothing of one placed again. */
const LAY = [161, 167];
/** The numbers a kind's state fields take (souls-god.mjs FIX `kind.field-reserved`): 28 to 79. */
const STATE_FIRST = 28, STATE_LAST = 79;
/** What a creator gave the thing itself, beside its state and what is in OWN: opening hours. */
const HOURS = 81;
/** What a thing may have of its own that a new place cannot take, in words: the rest of its fields come with its kind. */
const OWN_WORDS = { 4: 'its title', 23: 'its size', 81: 'its opening hours', 101: 'its other names', 106: 'its description', 109: 'its uses', 143: 'its owner', 144: 'who may use it', 145: 'its colours' };
const STAYS = { 11: 'its outline', 16: 'its line', 80: 'its course', 120: 'its road', 172: 'its openings' };

const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const plainOf = (kind) => String(kind ?? '').split('@')[0];

/** The kind's entry the home keeps: by its plain name (`eden:candle`), else the one kind of that short name. */
export function entryFor(entries, kind) {
  const plain = plainOf(kind);
  // one revision of a creator's own kind, asked for by its hash (`withOwn`)
  if (Object.hasOwn(entries, String(kind))) return entries[String(kind)];
  if (entries[plain]) return entries[plain];
  const short = [...new Set(Object.values(entries))].filter((e) => e.kind.split(':').pop() === plain);
  return short.length === 1 ? short[0] : null;
}

const isNumber = (k) => /^\d+$/.test(String(k));
const library = (entries) => {
  if (!Object.keys(entries ?? {}).length) throw refused('no-library', 'no kind entries in this home, so a state name cannot be read: names come from the kinds the pairing keeps');
};
const entryOrRefuse = (entries, kind) => {
  library(entries);
  const e = entryFor(entries, kind);
  if (!e) throw refused('state.unknown', `${plainOf(kind)} has no entry in this home's library: give the field's number`, { names: [] });
  return e;
};

/** The number of a state field given by `name` (or a number, as it is). */
export function fieldNumber(entries, kind, name) {
  if (isNumber(name)) return Number(name);
  const e = entryOrRefuse(entries, kind), state = e.state ?? {}, s = state[name];
  if (!Number.isInteger(s?.n)) throw refused('state.unknown', `${e.kind} has no state ${name}; its state: ${Object.keys(state).join(', ') || 'none'}`, { names: Object.keys(state) });
  return s.n;
}

/** What a state field takes, in words, and whether `v` is such a value; null for a type whose value has a form of its own
 *  (text, a list, a schedule, an amount that changes with time). A yes-or-no is kept as 1 or 0 and an enum's value as a
 *  name in its kind's namespace (`eden:waiting`), so those are taken too. */
function takes(s, v) {
  if (s?.type === 'bool') return { says: 'true or false', ok: typeof v === 'boolean' || v === 0 || v === 1 };
  if (s?.type === 'enum' && Array.isArray(s.values)) return { says: `one of ${s.values.join(', ')}`, ok: typeof v === 'string' && s.values.includes(v.replace(/^[^:]*:/, '')) };
  if (s?.type !== 'int' && s?.type !== 'duration') return null;
  const min = s.min ?? (s.type === 'duration' ? 0 : -Infinity), max = s.max ?? Infinity;
  const range = max === Infinity ? (min === -Infinity ? '' : `, ${min} or more`) : min === -Infinity ? `, ${max} at most` : `, ${min} to ${max}`;
  return { says: `a whole number${range}`, ok: Number.isInteger(v) && v >= min && v <= max };
}

/** The number of a state field to be given `value`: given by name, the value is one its entry says it takes, else it is
 *  refused `state.value`; given by its number, it goes as it is. */
export function fieldTaking(entries, kind, name, value) {
  const n = fieldNumber(entries, kind, name);
  if (isNumber(name)) return n;
  const e = entryFor(entries, kind), t = takes(e.state[name], value);
  if (t && !t.ok) throw refused('state.value', `${e.kind}'s ${name} is ${t.says}, not ${JSON.stringify(value)}; nothing was sent`);
  return n;
}

/** A value as the world keeps it: an enum's word is a name in its kind's namespace, so a plain one (`fruiting`) gets it. */
export function valueFor(entries, kind, name, value) {
  const e = isNumber(name) ? null : entryFor(entries, kind), s = e?.state?.[name];
  // words for a text (a board's `Coffee, tea, cake`) are kept as words; a name of the world's (`souls:none`) stays one
  if (s?.type === 'text' && typeof value === 'string' && !/^[a-z][a-z0-9-]*:[a-z0-9_]+$/.test(value)) return { words: value };
  return s?.type === 'enum' && typeof value === 'string' && !value.includes(':') ? `${e.kind.split(':')[0]}:${value}` : value;
}

/** Each count field the kind's `stock` section names, `{ name, n, max }`; refused `place.no-stock` when it has none. */
export function stockFields(entries, kind) {
  const e = entryOrRefuse(entries, kind), counts = Object.values(e.stock ?? {}).map((s) => s?.count).filter((c) => typeof c === 'string');
  if (!counts.length) throw refused('place.no-stock', `${e.kind} keeps no stock`);
  return [...new Set(counts)].map((name) => ({ name, n: fieldNumber(entries, kind, name), max: e.state?.[name]?.max }));
}

/** The count fields set to `count`, or each to its `max` (`true`): `{ <n>: value }`. */
function stocked(entries, kind, count) {
  const out = {};
  for (const f of stockFields(entries, kind)) {
    const v = count === true ? f.max : count;
    if (!Number.isInteger(v)) throw refused('usage', `${f.name} gives no max: give the count, --stocked <n> or stock <id> <n>`);
    if (Number.isInteger(f.max) && v > f.max) throw refused('usage', `${f.name} holds at most ${f.max}, not ${v}`);
    out[fieldTaking(entries, kind, f.name, v)] = v;
  }
  return out;
}

/** Whether `stateOps` reads any kind's record for `ops`: state by its name, or stock. The other edits go without. */
export const needsEntries = (ops) => needsKinds(ops) || (Array.isArray(ops) && ops.some((o) => o?.op === 'place' && (o.stocked !== undefined || Object.keys(o.fields ?? {}).some((k) => !isNumber(k)))));
/** Whether the batch names a state of a thing already there (a `set` by name, a `stock`): its kind is read first. */
export const needsKinds = (ops) => Array.isArray(ops) && ops.some((o) => o?.op === 'stock' || (o?.op === 'set' && !isNumber(o.field)));
/** Whether a state is named that `entries` do not have, of a kind they lack or hold an older record of, while they have others. */
export function withoutEntry(ops, entries, kindOf = () => null) {
  if (!needsEntries(ops) || !Object.keys(entries ?? {}).length) return false;
  const placed = new Map(ops.filter((o) => o?.op === 'place').map((o) => [o.name, o.kind])), kind = (id) => (typeof id === 'number' ? placed.get(id) : kindOf(id));
  return ops.some((o) => {
    if (!needsEntries([o])) return false;
    const e = entryFor(entries, o.op === 'place' ? o.kind : kind(o.node));
    return !e || (o.op === 'place' ? Object.keys(o.fields ?? {}) : o.op === 'set' ? [o.field] : []).some((n) => !isNumber(n) && !e.state?.[n]);
  });
}

/** `entries` with the world's own kinds over them (`own`: full name to record, the newest first): the newest under the plain name,
 *  and a revision `ops` ask for by its hash under the name they ask by. */
export function withOwn(entries, own, ops, kindOf = () => null) {
  const out = { ...entries }, names = [...own.keys()];
  for (const full of [...names].reverse()) out[plainOf(full)] = own.get(full);
  for (const o of ops) {
    const kind = String((o?.op === 'place' ? o.kind : typeof o?.node === 'string' ? kindOf(o.node) : null) ?? ''), hits = kind.includes('@') ? byPiece(names, kind) : [];
    if (hits.length === 1) out[kind] = own.get(hits[0]);
  }
  return out;
}

/**
 * The batch with every state name as its number, and `stocked` and `stock` as the count fields they set. `kindOf(id)`
 * is a thing's kind on the copy; a later op names an earlier place by its "name" number, whose kind the batch gives.
 */
export function stateOps(ops, entries, kindOf = () => null) {
  if (!Array.isArray(ops)) return ops;
  const placed = new Map(ops.filter((o) => o?.op === 'place' && Number.isInteger(o.name)).map((o) => [o.name, o.kind]));
  const kind = (id) => (typeof id === 'number' ? placed.get(id) : kindOf(id)) ?? (() => { throw refused('edit.node-missing', `${id} is not in the copy`); })();
  return ops.flatMap((o) => {
    if (o?.op === 'place' && (o.stocked !== undefined || Object.keys(o.fields ?? {}).some((k) => !isNumber(k)))) {
      const { stocked: count, ...rest } = o, fields = {};
      for (const [k, v] of Object.entries(o.fields ?? {})) fields[fieldTaking(entries, o.kind, k, v)] = valueFor(entries, o.kind, k, v);
      return [{ ...rest, fields: { ...fields, ...(count !== undefined ? stocked(entries, o.kind, count) : {}) } }];
    }
    if (o?.op === 'set' && !isNumber(o.field)) return [{ ...o, field: fieldTaking(entries, kind(o.node), o.field, o.value), value: valueFor(entries, kind(o.node), o.field, o.value) }];
    if (o?.op === 'stock') return Object.entries(stocked(entries, kind(o.node), o.count ?? true)).map(([n, value]) => ({ op: 'set', node: o.node, field: Number(n), value }));
    return [o];
  });
}

/** Ids as the export names them: a field naming another node keeps naming it. */
const SAME = { get: (id) => id };

/** An export's number: a number, or a big one's `{ int }` or string. */
const num = (v) => Number(v?.int ?? v);
/** A thing's slots: `[n, x, y, z, yaw mdeg]` each. */
const F_SLOTS = 13, Q = 2 ** 30;
/** Which way `id` faces in the world, a unit quaternion: its own turn and its parents', each slot's on the way too. */
function facingOf(byId, id) {
  let q = [1, 0, 0, 0];
  for (let n = byId.get(id); n; n = byId.get(n.parent)) {
    if (!n.pose) continue;
    q = qmul(unit(n.pose.orientation.map(num)), q);
    const slots = n.pose.slot === undefined ? null : byId.get(n.parent)?.fields?.[F_SLOTS];
    const slot = Array.isArray(slots) ? slots.find((s) => num(s[0]) === Number(n.pose.slot)) : null;
    if (slot) q = qmul(unit(quatOfYaw(((num(slot[4]) || 0) / 180_000) * Math.PI)), q);
  }
  return unit(q);
}
/** Whether the world lays a loose thing of this kind down itself (a rack frame; the world's `rest_as_kinds`): raised about
 *  a `foot` at its origin, its height its longest side, and carried along it. It does so only for one placed upright. */
function laidDown(entry) {
  const b = entry?.geometry?.bounds_mm, points = entry?.points ?? {}, foot = points.foot?.at_mm;
  if (!Array.isArray(b) || b.length !== 3 || b[1] < b[0] || b[1] < b[2] || !Array.isArray(foot) || foot.some((c) => c !== 0)) return false;
  const grips = Object.values(points).filter((p) => p?.role === 'grip' && Array.isArray(p.at_mm)).map((p) => p.at_mm);
  const [x, y, z] = [0, 1, 2].map((k) => (grips.length ? Math.max(...grips.map((g) => g[k])) - Math.min(...grips.map((g) => g[k])) : 0));
  return y > 0 && (y >= Math.max(x, z) || !(entry.state?.carry_crew || entry.state?.hold_crew));
}
/** The turn `n` needs in `into` to face as it does now, or none for one that needs none (an unturned place). One of
 *  a kind the world lays down itself is given only a turn about the upright, the one that points its top the way it
 *  points now when it lies: the world lays its top along that turn's +x, its middle over the spot. */
function keptTurn(nodes, n, into, entry) {
  const byId = new Map(nodes.map((x) => [x.id, x]));
  let q = qmul(conj(facingOf(byId, into)), facingOf(byId, n.id));
  if (laidDown(entry)) {
    const [w, x, y, z] = q, top = [2 * (x * y - w * z), 2 * (y * z + w * x)];
    q = quatOfYaw(Math.hypot(...top) > 1e-3 ? Math.atan2(-top[1], top[0]) : 2 * Math.atan2(y, w)).map((c) => c / Q);
  }
  q = signed(q.map((c) => Math.round(c * Q) || 0));
  return Math.max(...q.slice(1).map(Math.abs)) <= 4 ? {} : { orientation: q };
}

/** Whether a move says where in its parent the thing goes: `at` (mm), `atUm` (µm) or a slot. */
export const placeGiven = (o) => Boolean(o?.at ?? o?.atUm) || o?.slot !== undefined;

/** Whether `req`, an edit or a check, moves one thing and nothing else, to a point and with no parent named (`--at`, `--by`,
 *  `--near` and the rest). */
export const movesOne = (req) => ['edit', 'check'].includes(req?.op) && (req.world ? req.world.verb === 'move' && req.world.refs?.length === 1
  : req.ops?.length === 1 && req.ops[0].op === 'move' && req.ops[0].in === undefined && req.ops[0].slot === undefined && placeGiven(req.ops[0]));

/** The one move of `req` (`movesOne`) as it goes into what is at its point, `there` (what `belongs` answers): meant through what
 *  stands there (`--through`) when it was said of it. */
export const movedThere = (req, there) => ({ op: 'move', node: there.node, in: there.in, at: there.spot, on_ground: there.on_ground, yaw: there.yaw, orientation: there.orientation, ...((req.world ?? req.ops[0]).through ? { through: true } : {}) });

/** A batch's lone move `mv` that names in `in` the parent its thing has already, `parent`, and says where in it or how it
 *  is turned: the move without its `in`, by which the thing stays the same one. Null for any other. */
export function plainMove(mv, parent) {
  if (parent === undefined || String(mv.in) !== String(parent) || !(placeGiven(mv) || mv.yaw !== undefined || mv.orientation)) return null;
  const { in: _, ...rest } = mv;
  return rest;
}

/**
 * `move <id> --in <parent> [--at x,y,z]` as one batch on the copy's export (`world`, souls-world/1): the thing removed
 * and placed again in `into` (name 1) with its kind, words, state fields and marks, at `at` (mm in the new parent;
 * `on_ground`: no height given, so on the ground there when that is the open ground),
 * turned `yaw` (millidegrees), or with none given facing the way it did. `{ ops, not_carried, lost, tied }`: the field numbers
 * that stay behind, all that did not go along in words, and whether something of the world's names the thing (a joint, a seat taken, a notice held at it, what rests on it). `as`: another kind to be there instead, where it stands (make.mjs).
 * `atUm`, `slot`, `orientation` and `support`: the place as a batch may name it, taken as it is.
 */
export function reparentOps({ node: id, into, at, atUm, slot, yaw, orientation, support, on_ground, through, as }, world, entries = {}) {
  const nodes = world?.nodes ?? [], n = nodes.find((x) => x.id === String(id));
  if (!n) throw refused('edit.node-missing', `${id} is not in the copy`);
  if (!nodes.some((x) => x.id === String(into))) throw refused('edit.node-missing', `${into} is not in the copy`);
  if (as === undefined && String(into) === n.parent) throw refused('usage', `${id} is in ${into} already: move <id> --at x,y,z moves it there`);
  const inside = nodes.filter((x) => x.parent === n.id);
  if (inside.length) throw refused('move.has-contents', `${id} holds ${inside.map((x) => `${x.id} (${plainOf(x.kind)})`).join(', ')}: move or remove them first`, { holds: inside.map((x) => x.id) });
  const state = Object.values(entryFor(entries, n.kind)?.state ?? {}), states = new Set(state.map((s) => s?.n));
  // The export writes a yes-or-no as 1 or 0 (genesis.mjs plainValue): a bool state goes back as one.
  const bools = new Set(state.filter((s) => s?.type === 'bool').map((s) => s.n));
  // soulsimulation/soulsimulation#11583: its hours, and as the same kind its size and colours, went without a word
  const carried = (k) => WORDS.includes(k) || MARKS.includes(k) || k === HOURS || states.has(k) || (k >= STATE_FIRST && k <= STATE_LAST) || OWN.includes(k);
  const fields = {}, not_carried = [], lost = [];
  for (const [k, v] of Object.entries(n.fields ?? {})) {
    if (as !== undefined && OWN.includes(Number(k)) || LAY.includes(Number(k))) continue;
    if (!carried(Number(k))) {
      // another kind there brings the rest of its fields itself
      if (as === undefined || Object.hasOwn(STAYS, k)) { not_carried.push(Number(k)); lost.push(STAYS[k] ?? `field ${k}`); }
      continue;
    }
    const b = batchValue(v, SAME, world.words ?? {});
    if (b === null) { not_carried.push(Number(k)); lost.push(OWN_WORDS[k] ?? `field ${k}`); } else fields[k] = bools.has(Number(k)) && (b === 0 || b === 1) ? b === 1 : b;
  }
  const spot = as === undefined ? {} : n.pose?.slot !== undefined ? { slot: Number(n.pose.slot) } : { atUm: (n.pose?.at ?? [0, 0, 0]).map(num), ...(n.pose?.support ? { support: n.pose.support } : {}) };
  const place = { op: 'place', name: 1, kind: as ?? n.kind, ...spot, in: isNumber(into) ? Number(into) : String(into), ...(at ? { at } : {}), ...(atUm ? { atUm } : {}), ...(slot !== undefined ? { slot } : {}), ...(support ? { support } : {}), ...(at && on_ground ? { on_ground } : {}), ...(through ? { through } : {}), ...(orientation ? { orientation } : yaw !== undefined ? { yaw } : keptTurn(nodes, n, String(into), entryFor(entries, n.kind))), ...(Object.keys(fields).length ? { fields } : {}) };
  // a link names the thing by its id, which ends: an event held at it, a joint
  const links = nodes.flatMap((x) => (x.links ?? []).filter((l) => l.ends?.includes(n.id)).map((l) => plainOf(l.type)));
  if (links.length) lost.push(`${links.length === 1 ? 'its link' : `its ${links.length} links`} (${[...new Set(links)].join(', ')})`);
  // joined to something, sat on or taken part in: the ends of a link are of the thing that goes. So is what a notice held at it
  // names, and what another thing rests on
  const names = (v) => (Array.isArray(v) ? v.some(names) : v !== null && typeof v === 'object' && (v.id === n.id || names(v.map ?? null)));
  const tied = nodes.some((x) => x.id !== n.id && (x.pose?.support?.node === n.id || Object.values(x.fields ?? {}).some(names)) || (x.links ?? []).some((l) => (l.ends ?? []).some((e) => String(e?.id ?? e) === n.id)));
  return { ops: [{ op: 'remove', node: n.id }, place], not_carried, tied, ...(lost.length ? { lost } : {}) };
}
