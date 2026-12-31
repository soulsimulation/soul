// R8b (0.133): one thing as a creator reads it, `souls-god describe <id>`, from the daemon's copy (its `describe` and
// `fields` answers) and the kinds' entries the home keeps (kinds/*.json): its kind and card, where it is (each frame up
// to the world's root, and its spot in its parent, mm), its numbered fields under the names its kind's state gives
// them, its slots and what holds each, what is in it, and its owner and access marks. Read only: nothing is sent.

import { recordOf } from './revisions.mjs';
import { sideFaced } from './things.mjs';
import { cleanAll, cleanName, cleanText } from '../soul/clean.mjs';

/** The kind's entry the home keeps, by its plain name (`ns:name`), or null. */
const entryOf = (entries, kind) => entries[String(kind).split('@')[0]] ?? null;

/** `{ ok, id, kind, card, in: [...frames to the root], at, moving?, now?, yaw?, slot?, fields, slots?, holds, marks?, text? }`. */
export function describeThing(id, d, fields, entries = {}) {
  const nodes = new Map(d.nodes.map((n) => [String(n.id), n]));
  const n = nodes.get(String(id));
  const old = d.stale ? { stale: true, ...(d.gap ? { gap: d.gap } : {}) } : {}; // the world did not answer in time: what is told is from before
  if (!n) return { ok: false, code: 'edit.node-missing', detail: `${id} is not in the copy${d.stale ? ', which is older than the world: a thing made just now is not in it yet' : ''}`, ...(d.stale ? { fix: 'the same command again' } : {}), ...old };
  const entry = entryOf(entries, n.kind);
  // each frame it is in, nearest first, to the world's root
  const frames = [];
  for (let p = n.parent, k = 0; p != null && k < 64; k++) { const f = nodes.get(String(p)); if (!f) break; frames.push({ id: f.id, kind: f.kind, ...(f.text ? { text: f.text } : {}) }); p = f.parent; }
  // fields under the names the kind's state gives their numbers; any other number stays a number
  const byN = new Map(Object.entries(entry?.state ?? {}).map(([name, s]) => [String(s?.n), name]));
  // one of a list as the kind's record writes it (`still`): the world keeps it in the kind's namespace (`mine:still`)
  const written = (name, v) => { if (entry?.state?.[name]?.type === 'bool' && (v === 0 || v === 1)) return v === 1; const w = typeof v === 'string' && v.startsWith(`${n.kind.split(':')[0]}:`) ? v.slice(v.indexOf(':') + 1) : null; return w !== null && entry?.state?.[name]?.values?.includes(w) ? w : v; };
  const named = Object.fromEntries(Object.entries(fields ?? {}).map(([k, v]) => { const name = byN.get(String(k)) ?? k; return [name, cleanAll(written(name, v), cleanText)]; }));
  // a state nobody has changed is not in the world: it is what the record says it begins as
  for (const [name, s] of Object.entries(entry?.state ?? {})) if (!Object.hasOwn(named, name) && ['boolean', 'number', 'string'].includes(typeof s?.default)) named[name] = cleanAll(s.default, cleanText);
  // its slots (the pinned kind's, by number) and what holds each; and everything in it
  // soulsimulation/soulsimulation#9461: a thing of a creator's kind with several revisions reads its own revision's slots
  const pinned = recordOf(d.kinds ?? {}, n.revision ?? n.kind);
  const inside = d.nodes.filter((c) => String(c.parent) === String(n.id));
  const slots = pinned?.slots ? Object.fromEntries(Object.entries(pinned.slots).map(([s, def]) => [s, { ...(Array.isArray(def) ? { admits: def } : def), holds: inside.filter((c) => String(c.slot) === s).map((c) => c.id) }])) : undefined;
  // a building's rooms lie on its floors: each by its name, and where its middle is in the building (x right, z towards one who faces its front)
  const rooms = inside.filter((c) => /:floor$/.test(c.kind)).flatMap((f) => d.nodes.filter((c) => String(c.parent) === String(f.id) && /:room$/.test(c.kind))).map((r) => ({ id: r.id, ...(r.name ? { name: r.name } : {}), ...(r.at ? { at: r.at } : {}) }));
  return {
    ok: true, id: n.id, kind: n.kind, ...(n.revision ? { revision: n.revision } : {}),
    ...(n.newer ? { newer: n.newer, say: `a newer revision of this kind is pinned: ${n.newer}, which the plain name now places; this thing keeps its own; to make it that one: \`god select --ids ${n.id} --replace ${n.kind} --keep-title\`` } : {}),
    ...(entry?.text?.card ? { card: cleanName(entry.text.card, Infinity) } : {}),
    in: frames, ...(n.at ? { at: n.at } : {}), ...(n.moving ? { moving: true } : {}), ...(n.now ? { now: n.now } : {}), ...(n.yaw !== undefined ? { yaw: n.yaw } : {}), ...(n.slot !== undefined ? { slot: n.slot } : {}),
    fields: named, ...(slots ? { slots } : {}),
    holds: inside.map((c) => ({ id: c.id, kind: c.kind, ...(c.slot !== undefined ? { slot: c.slot } : {}) })),
    ...(rooms.length ? { rooms } : {}),
    ...(n.marks ? { marks: n.marks } : {}), ...(n.text ? { text: n.text } : {}), ...(n.hours ? { hours: n.hours } : {}), ...old,
  };
}

/** How often the world is asked for a thing its copy here does not have, while that copy is older than the world: each waits 2 s at most. */
const THERE_TRIES = 4;
/** The world as `describe` reads it (`read`), asked again while it is behind (`stale`) and has no thing `id`; `d`: as read before. */
export async function worldWith(id, read, d = null) {
  let now = d ?? await read();
  for (let k = 1; k < THERE_TRIES && now.stale && !now.nodes?.some((n) => String(n.id) === String(id)); k++) now = await read();
  return now;
}

/** Of a thing just made, what is asked of it next (`said`, `describeThing`'s answer; `yaw`, its turn in the world, radians): where it stands, its rooms by the ids a walk takes,
 *  the side it faces, its state by its record's names, whose it is (soulsimulation/soulsimulation#11831). Null when it is not told. */
export function thingNow(said, yaw) {
  if (said?.ok !== true) return null;
  const state = Object.entries(said.fields ?? {}).filter(([k, v]) => !/^\d+$/.test(k) && ['string', 'number', 'boolean'].includes(typeof v));
  return { ...(said.at ? { at: said.at } : {}), ...(Number.isFinite(yaw) ? { faces: sideFaced(yaw) } : {}), ...(said.rooms ? { rooms: said.rooms } : {}), ...(state.length ? { state: Object.fromEntries(state) } : {}), ...(said.marks ? { marks: said.marks } : {}) };
}
