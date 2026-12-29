// K09b (#6093): what a Soul can perceive of a row now, as facts, and the words `find` matches for them (the catalog
// design, `docs/design/soul-catalog.md` §2, "State"). Facts only, never a label the engine or the client invents:
//
// - each bool and enum field its kind's entry declares and shows everyone (`audience.rule: everyone`), as its record
//   holds it (`row.fields`, `brief/copy.mjs`), read as `check/state.mjs` reads them; a field its record has never
//   written is the entry's `default`, the value the world's rules give it;
// - `free`: the bodies its slots take and how many of those are free (`{free: 2, of: 3}`), from the bodies sitting or
//   lying in it now (`row.seated`, its children that are bodies) and the bodies on their way to it holding a claim on it
//   (`row.claimed`, souls#7240: the world's `souls:reserves` links to it), so a seat another Soul walks to reads taken;
// - `heldBy`: the body holding it (its parent is a Soul's body), by id and name;
// - `moving`: it is on a course.
//
// #6456: a Soul's body also has what it is doing, as the copy says it: what it sits or lies on (`on`, its parent when
// that is a thing, with the posture its slots give), what it holds (`holding`, its children that are things), the
// activities whose members name it (`activity`, by `activityWord`, with the other members' names), and `alone`: no
// other body within `ALONE_M` and no activity. No `since`: the copy does not hold it. One that sleeps (`asleep`,
// soulsimulation/soulsimulation#11676) says so, and since when.
//
// Its words are plain readings of those facts: a bool field's name when true ("lit", "open") and, for the three whose
// opposite is a plain word, that word when false ("closed", "off", "unlocked"); an enum's value ("silent", "waiting");
// `free` when a seat is free and `taken` when none is; `held`; `moving`; for a Soul `sitting`, `lying`, `holding` and
// `carrying`, `alone`. Nothing else.

import { activityWord } from '../together/members.mjs';
import { placeOf } from '../daemon/reads.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { asleepAt, asleepSaid } from './asleep.mjs';

/** A field the copy holds by number, or by number as a big integer. */
export const fieldAt = (fields, n) => (fields instanceof Map ? fields.get(n) ?? fields.get(BigInt(n)) : undefined);

/** What a kind entry gives `stateOf`, kept once per kind: its bool and enum fields everyone sees, and how many bodies
 *  its slots take (each slot's `most`, else one). */
export function stateDefsOf(entry) {
  const fields = Object.entries(entry?.state ?? {})
    .filter(([, d]) => (d?.type === 'bool' || d?.type === 'enum') && Number.isInteger(d.n) && (d.audience?.rule ?? 'everyone') === 'everyone');
  const seats = Object.values(entry?.slots ?? {}).filter((s) => s?.admits === 'body').reduce((n, s) => n + (Number.isInteger(s.most) && s.most > 0 ? s.most : 1), 0);
  return { fields, seats };
}

/** A row's state as facts (`{showing: 'off', lit: true, free: {free, of}, heldBy: {id, name}, moving: true}`), from
 *  its entry's fields (`defs`, `stateDefsOf`) and, for `heldBy`, the copy's rows by id. `{}` for none. A Soul's body
 *  with `around` (`aroundOf`) also has `on`, `holding`, `activity` and `alone` (`soulOf`). */
export function stateOf(row, defs, rows = null, around = null) {
  const s = {};
  for (const [name, d] of defs?.fields ?? []) {
    let v = fieldAt(row.fields, d.n);
    if (v === undefined || v === null) v = d.default;
    if (d.type === 'bool') { if (typeof v === 'boolean' || v === 0 || v === 1 || v === 0n || v === 1n) s[name] = v === true || v === 1 || v === 1n; }
    // An enum's value is held as a name (`souls:stand`); the entry lists its values by their local part (`stand`).
    else if (typeof v === 'string') s[name] = d.values?.includes(v.replace(/^[^:]*:/, '')) ? v.replace(/^[^:]*:/, '') : v;
  }
  if (defs?.seats) s.free = { free: Math.max(defs.seats - (row.seated ?? 0) - (row.claimed ?? 0), 0), of: defs.seats, ...(row.claimed ? { claimed: row.claimed } : {}) };
  const holder = row.parent && rows instanceof Map ? rows.get(row.parent) : null;
  if (holder?.scale === 'soul') s.heldBy = { id: holder.id, name: holder.name };
  if (row.moving) s.moving = true;
  if (row.scale === 'soul' && around && rows instanceof Map) Object.assign(s, soulOf(row, rows, around, s.posture));
  return s;
}

/** #6456: no other body within this many metres, and in no activity, is `alone`. */
export const ALONE_M = 5;
const ONE_M = 1e6; // a position is held in micrometres (`placeOf`)
/** What `soulOf` reads besides a body's own row, once a find: the bodies (`souls`), the activity rows (`acts`), a row's
 *  children (`kids(id)`), the kind entries (`kinds`), the asking Soul (`self`, named `you`), a world time's hour
 *  (`hour(us)`, `asleep.mjs`), and positions kept once. */
export function aroundOf(rows, { kinds = null, self = null, hour = null, souls, acts, kids } = {}) {
  if (!souls || !acts || !kids) {
    const by = new Map();
    souls = []; acts = [];
    for (const r of rows.values()) {
      if (r.scale === 'soul') souls.push(r);
      if (r.members) acts.push(r);
      if (r.parent != null) { const k = by.get(r.parent); if (k) k.push(r); else by.set(r.parent, [r]); }
    }
    kids = (id) => by.get(id) ?? [];
  }
  return { kinds, self, hour, souls, acts, kids, memo: new Map() };
}
/** A body's posture when its record holds none but stand: the one its seat's body slots all give (as `check/state.mjs`). */
const slotPosture = (entry) => {
  const ps = [...new Set(Object.values(entry?.slots ?? {}).filter((t) => t?.admits === 'body' && typeof t.posture === 'string').map((t) => t.posture))];
  return ps.length === 1 ? ps[0] : null;
};
/** A Soul's body's facts of what it is doing (#6456), each only when the copy says it. */
function soulOf(row, rows, around, posture) {
  const out = {}, { kinds, self, memo } = around, entryOf = (r) => kinds?.[r.entry ?? r.kind];
  const asleep = asleepSaid(asleepAt(row), around.hour);
  if (asleep) out.asleep = asleep;
  const parent = row.parent != null ? rows.get(row.parent) : null;
  if (parent && (parent.scale === 'thing' || parent.scale === 'part')) {
    const p = posture && posture !== 'stand' ? posture : slotPosture(entryOf(parent));
    out.on = { id: parent.id, name: parent.name, kind: parent.kind, ...(p ? { posture: p } : {}) };
  }
  const held = around.kids(row.id).filter((r) => r.scale !== 'soul' && !r.members);
  if (held.length) out.holding = held.map((r) => ({ id: r.id, name: r.name, kind: r.kind }));
  const nameOf = (body, soul) => (self != null && (soul === self || rows.get(body)?.soul === self) ? 'you' : rows.get(body)?.name ?? null);
  const acts = around.acts.filter((a) => a.members.some((m) => m.body === row.id || (row.soul != null && m.soul === row.soul)));
  const activity = acts.map((a) => ({ id: a.id, word: activityWord(a.kind), with: a.members.filter((m) => m.body !== row.id && !(row.soul != null && m.soul === row.soul)).map((m) => nameOf(m.body, m.soul)).filter(Boolean) })).filter((a) => a.word);
  if (activity.length) out.activity = activity;
  // alone: placed, in no activity, and no other body placed within ALONE_M (the asker's own body counts as company)
  const at = placeOf(rows, row.id, memo);
  if (!acts.length && at?.posed) {
    const near = around.souls.some((b) => {
      if (b === row || b.id === row.id) return false;
      const o = placeOf(rows, b.id, memo);
      return o?.posed && Math.hypot(o.pos[0] - at.pos[0], o.pos[1] - at.pos[1], o.pos[2] - at.pos[2]) <= ALONE_M * ONE_M;
    });
    if (!near) out.alone = true;
  }
  return out;
}

/** A Soul's `doing` as `find` shows it (#6456): `asleep since <hour>`, `sitting on <name>`, `holding <names>`, `in a <word> with <names>`,
 *  each only when its fact is there, joined by `; `; null for none. */
export function doingOf(s) {
  const out = [];
  if (s.asleep) out.push(s.asleep);
  if (s.on) out.push(`${POSTURE[s.on.posture] ? `${POSTURE[s.on.posture]} ` : ''}on ${nameSaid(s.on.name)}`);
  if (s.holding) out.push(`holding ${s.holding.map((h) => nameSaid(h.name)).join(', ')}`);
  for (const a of s.activity ?? []) out.push(`in ${/^[aeiou]/.test(a.word) ? 'an' : 'a'} ${a.word}${a.with.length ? ` with ${a.with.map((n) => nameSaid(n)).join(', ')}` : ''}`);
  return out.length ? out.join('; ') : null;
}
const POSTURE = { sit: 'sitting', lie: 'lying', kneel: 'kneeling', lean: 'leaning' };

/** A kind's entry names its postures (`kneel`) and gives no words for them, so these are ours; any other is said as named. */
const HELD_BY_ITSELF = { ...POSTURE, stand: 'standing', kneel: 'kneeling', lean: 'leaning' };
/** How a body in no seat holds itself, by the `posture` its own kind declares, whatever its number and values: `kneeling`,
 *  or `in the posture crouch` for one a kind adds. A kind that declares none, or not to everyone: `standing`. */
export function postureSaid(body, kinds) {
  const { posture } = stateOf(body, stateDefsOf(kinds?.[body.entry ?? body.kind]));
  if (typeof posture !== 'string' || !posture) return HELD_BY_ITSELF.stand;
  const word = posture.replace(/^[^:]*:/, '');
  return Object.hasOwn(HELD_BY_ITSELF, word) ? HELD_BY_ITSELF[word] : `in the posture ${nameSaid(word.replace(/_/g, ' '))}`;
}

/** The bool fields whose false reads as a plain word of its own. */
const OPPOSITE = { open: 'closed', on: 'off', locked: 'unlocked' };

/** The words a state reads as, each with the fact it reads (`{word: 'free', said: 'free (2 of 3 places)'}`), in its order. */
export function stateWordsOf(s) {
  const out = [];
  for (const [name, v] of Object.entries(s)) {
    if (name === 'free') {
      const way = v.claimed ? `; ${v.claimed} claimed by ${v.claimed === 1 ? 'a Soul' : 'Souls'} on the way` : '';
      out.push(v.free > 0 ? { word: 'free', said: `free (${v.free} of ${v.of} places${way})` } : { word: 'taken', said: `taken (all ${v.of} places${way})` });
    }
    else if (name === 'heldBy') out.push({ word: 'held', said: `held by ${nameSaid(v.name)}` });
    else if (name === 'moving') out.push({ word: 'moving', said: 'moving' });
    else if (name === 'on' && typeof v === 'object') { if (POSTURE[v.posture]) out.push({ word: POSTURE[v.posture], said: `${POSTURE[v.posture]} on ${nameSaid(v.name)}` }); }
    else if (name === 'holding') { const said = `holding ${v.map((h) => nameSaid(h.name)).join(', ')}`; out.push({ word: 'holding', said }, { word: 'carrying', said }); }
    else if (name === 'activity') continue;
    else if (name === 'asleep') out.push({ word: 'asleep', said: v }); // not `sleeping`: "a sleeping place" is a mat, not whoever sleeps
    else if (name === 'alone') out.push({ word: 'alone', said: `alone (no one within ${ALONE_M} m, in no activity)` });
    // a field's name and an enum's value are its kind's author's: more than one word stands in quotes, cut
    else if (v === true) out.push({ word: name, said: nameSaid(name) });
    else if (v === false) { if (OPPOSITE[name]) out.push({ word: OPPOSITE[name], said: `${OPPOSITE[name]} (${name}: no)` }); }
    else if (typeof v === 'string' && v) out.push({ word: v.toLowerCase(), said: `${nameSaid(v)} (${nameSaid(name)})` });
  }
  return out;
}

/** souls#6451: a slot's state as `find` and `inspect` give a part: `free` while it holds fewer than its `most` (else
 *  one), `taken` when full, and `by`, the names (`nameOf`) of who or what is in it (`held`, its rows). */
export function slotStateOf(def, held, nameOf = (r) => r.name) {
  const most = Number.isInteger(def?.most) && def.most > 0 ? def.most : 1;
  return { state: held.length < most ? 'free' : 'taken', ...(held.length ? { by: held.map(nameOf).join(', ') } : {}) };
}

/** souls#7157: the words a thing's state reads now (`stateWordsOf`, as `find --state` reads them), sorted and joined by
 *  a space ("" for none), its kind's entry read from `kinds`; `defs` keeps each entry's `stateDefsOf`. A wake rule on
 *  a thing's state compares these between two versions of the copy. */
export function thingStateWords(row, kinds, rows = null, defs = new WeakMap()) {
  const e = kinds?.[row.entry ?? row.kind];
  let d = e && typeof e === 'object' ? defs.get(e) : null;
  if (e && typeof e === 'object' && !d) defs.set(e, (d = stateDefsOf(e)));
  return [...new Set(stateWordsOf(stateOf(row, d ?? null, rows)).map((t) => t.word))].sort().join(' ');
}

const HOLDS = new WeakMap();
/** souls#7157: what a kind's entry says a thing holds, kept once per entry: its stock counts (`stock`'s `count` fields,
 *  each with its default and its `max`) and whether its slots take things, with the sum of their `most`; null for a
 *  kind that holds nothing. */
function holdsOf(entry) {
  const stock = Object.values(entry?.stock ?? {}).map((s) => entry?.state?.[s?.count]).filter((d) => d?.type === 'int' && Number.isInteger(d.n));
  const slots = Object.values(entry?.slots ?? {}).filter((s) => s && s.admits !== 'body');
  if (!stock.length && !slots.length) return null;
  const mosts = [...stock.map((d) => d.max), ...slots.map((s) => s.most)];
  return { stock, slots: slots.length > 0, most: mosts.every((m) => Number.isInteger(m) && m >= 0) ? mosts.reduce((a, b) => a + b, 0) : null };
}

/** souls#7157: what a thing holds now, `{count, most}` (`most` null when its entry states none), from its kind's entry in
 *  `kinds`: its stock counts as its record holds them (else their defaults) and, when its slots take things, the things
 *  in it (its children that are not bodies). Null for a thing whose kind holds nothing. */
export function thingContents(row, kinds) {
  const e = kinds?.[row.entry ?? row.kind];
  if (!e || typeof e !== 'object') return null;
  let h = HOLDS.get(e);
  if (h === undefined) HOLDS.set(e, (h = holdsOf(e)));
  if (!h) return null;
  let count = h.slots ? Math.max((row.children ?? 0) - (row.seated ?? 0), 0) : 0;
  for (const d of h.stock) { const v = fieldAt(row.fields, d.n) ?? d.default ?? 0; count += Math.max(Number(v) || 0, 0); }
  return { count, most: h.most };
}
