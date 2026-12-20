// soulsimulation/soulsimulation#8853: a sit whose way a body standing still is in is held by the world, at most 60 s,
// and asked again each tick. The one who waits gets one note on its sit (`souls:place-way-waits`, field 8 its words:
// who stands in the way, "at most 60 s"); the body in the way gets one `souls:make-way` entry, written on the waiter's
// node (1 the one who waits, 2 its intent, 3 the still body, 4 the thing, 5 until). The stalled-walk ladder writes the
// same event with fields 1 to 3. This reads both: `join` passes a waiting seat over while another is free, and a Soul
// told it stands in the way steps aside once, when it is idle.
import { textOf } from '../daemon/stuck.mjs';

export const WAY_WAITS = 'souls:place-way-waits';
export const MAKE_WAY = 'souls:make-way';
/** How a seat passed over because its sit waited is named in `passed_over`. */
export const WAY_WAITS_CODE = 'place-way-waits';
/** How far off the waiter's line, µm, a step aside ends: past the world's 315 mm of the line (`LANDING_ROOM`) by more
 *  than a standard body's radius (280 mm). */
export const ASIDE_UM = 900_000;
/** The least a step aside moves, µm, so a body already near that distance still moves clear of where it stood. */
const ASIDE_LEAST_UM = 400_000;

/** A sit of `mine` (my Soul's or my body's id) held by a still body in its way: `{ words }`; null for any other event. */
export function wayWaitsOf(ev, mine) {
  if (ev?.name !== WAY_WAITS || !mine.includes(ev.fields?.[1])) return null;
  return { words: textOf(ev.fields?.[8]) ?? 'a body stands still in the way of your sit; it waits, at most 60 s' };
}

/** `souls:make-way` naming `mine` as the body in the way (field 3), wherever it is written (the waiter's node):
 *  `{ waiter, intent, thing, until }`; null for any other event, or one naming another body. */
export function makeWayOf(ev, mine) {
  if (ev?.name !== MAKE_WAY || !mine.includes(ev.fields?.[3]) || mine.includes(ev.fields?.[1])) return null;
  const f = ev.fields;
  return { waiter: f[1], intent: f[2] ?? null, thing: typeof f[4] === 'string' ? f[4] : null, until: f[5] ?? null };
}

/**
 * Where to step aside, `[x, z]` µm in the zone's frame: across the line from the one who waits (`waiter`) to where it
 * goes (`to`: the thing, else this body itself, as a walk's ladder names no thing), to ASIDE_UM off it on the side this
 * body already stands. `waiter`, `me`, `to` are `[x, y, z]` µm. Null when the line has no direction.
 */
export function asidePoint(waiter, me, to = me) {
  const dx = to[0] - waiter[0], dz = to[2] - waiter[2], len = Math.hypot(dx, dz);
  if (!(len > 0)) return null;
  const nx = -dz / len, nz = dx / len, off = (me[0] - waiter[0]) * nx + (me[2] - waiter[2]) * nz;
  const side = off >= 0 ? 1 : -1, move = Math.max(ASIDE_UM - Math.abs(off), ASIDE_LEAST_UM);
  return [Math.round(me[0] + side * nx * move), Math.round(me[2] + side * nz * move)];
}

/**
 * What a Soul does once told it stands in the way (`m`, from makeWayOf): a sit's wait (with its `until`) it steps aside
 * from once per wait (`done`, the keys
 * of the waits already answered, kept by the caller), only when it is idle (`busy` false: no act of its own going).
 * `at(id)`: a node's `[x, y, z]` µm, or null. Returns null (told before), or `{ key, walk, note }`: the point to walk
 * to (null: it stays), and the note for its own log, in plain words.
 */
export function makeWayStep(m, { me, busy, done, at, nameOf = (id) => id }) {
  const key = `${m.waiter}/${m.intent ?? ''}`;
  if (done.has(key)) return null;
  const who = nameOf(m.waiter), thing = m.thing ? nameOf(m.thing) : null;
  const told = `you stand still in the way of ${who}${thing ? `, who waits to sit at ${thing}` : ''}`;
  const base = { kind: 'make-way', who: m.waiter, ...(m.thing ? { thing: m.thing } : {}) };
  // The stalled-walk ladder's form (no field 5, until) is the world's own to clear, at once: the note only, no walk.
  if (m.until == null) return { key, walk: null, note: { ...base, what: 'in-the-way', say: `${told}; the world clears that way itself, so you stay` } };
  if (busy) return { key, walk: null, note: { ...base, what: 'in-the-way', say: `${told}; you are busy with an act of your own, so you stay` } };
  const mine = at(me), them = at(m.waiter), to = m.thing ? at(m.thing) : null;
  const walk = mine && them ? asidePoint(them, mine, to ?? mine) : null;
  if (!walk) return { key, walk: null, note: { ...base, what: 'in-the-way', say: `${told}; where to step is not known here, so you stay` } };
  return { key, walk, note: { ...base, what: 'stepped-aside', to_m: walk.map((v) => Math.round(v / 1e4) / 100),
    say: `${told}; you step aside, out of the way` } };
}
