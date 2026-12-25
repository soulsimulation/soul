// soulsimulation/soulsimulation#8853: a sit whose way a body standing still is in is held by the world, at most 60 s,
// and asked again each tick. The one who waits gets one note on its sit (`souls:place-way-waits`, field 8 its words:
// who stands in the way, "at most 60 s"); the body in the way gets one `souls:make-way` entry, written on the waiter's
// node (1 the one who waits, 2 its intent, 3 the still body, 4 the thing, 5 until, and from soulsimulation#8941 6 the
// place the waiter's line runs to). A queue's head waiting on a body still in its way writes the same, from
// soulsimulation#8995 with 5 its order's expiry and 6 its place (before, fields 1 to 4, read as the ladder's form
// below). The stalled-walk ladder writes the same event with fields 1 to 3. This reads both:
// `join` passes a waiting seat over while another is free, and a Soul told it stands in the way steps aside once.
import { decode } from '../brief/copy.mjs';
import { textOf } from '../daemon/stuck.mjs';
import { nameSaid } from '../soul/clean.mjs';

export const WAY_WAITS = 'souls:place-way-waits';
export const MAKE_WAY = 'souls:make-way';
/** How a seat passed over because its sit waited is named in `passed_over`. */
export const WAY_WAITS_CODE = 'place-way-waits';
/** How far off the waiter's line, µm, a step aside ends: past the world's 315 mm of the line (`LANDING_ROOM`) by more
 *  than a standard body's radius (280 mm). */
export const ASIDE_UM = 900_000;
/** The least a step aside moves, µm, so a body already near that distance still moves clear of where it stood. */
const ASIDE_LEAST_UM = 400_000;
/** The step asides remembered, so each wait is answered once. */
const KEPT = 64;

/** A sit of `mine` (my Soul's or my body's id) held by a still body in its way: `{ words }`; null for any other event. */
export function wayWaitsOf(ev, mine) {
  if (ev?.name !== WAY_WAITS || !mine.includes(ev.fields?.[1])) return null;
  return { words: textOf(ev.fields?.[8]) ?? 'a body stands still in the way of your sit; it waits, at most 60 s' };
}

/** soulsimulation#8941: field 6, the place the waiter's line runs to, as the daemon's entry JSON gives a map (the hex of
 *  its encoding): `{1: node, 2: [x, y, z] µm in that node's frame}` → `{ on, at }`. Null for anything else: a world
 *  from before it writes none. */
export function wayPlaceOf(v) {
  if (typeof v !== 'string' || !/^[0-9a-f]+$/.test(v) || v.length % 2) return null;
  let m;
  try { m = decode(Buffer.from(v, 'hex')); } catch { return null; }
  if (!(m instanceof Map)) return null;
  const id = m.get(1), at = m.get(2);
  if (!Array.isArray(id) || id.length !== 2 || !(id[0] instanceof Uint8Array) || !Number.isSafeInteger(id[1])) return null;
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) return null;
  return { on: `${Buffer.from(id[0]).toString('hex')}-${id[1]}`, at };
}

/** `souls:make-way` naming `mine` as the body in the way (field 3), wherever it is written (the waiter's node):
 *  `{ waiter, intent, thing, until, place }`; null for any other event, or one naming another body. */
export function makeWayOf(ev, mine) {
  if (ev?.name !== MAKE_WAY || !mine.includes(ev.fields?.[3]) || mine.includes(ev.fields?.[1])) return null;
  const f = ev.fields;
  return { waiter: f[1], intent: f[2] ?? null, thing: typeof f[4] === 'string' ? f[4] : null, until: f[5] ?? null, place: wayPlaceOf(f[6]) };
}

/**
 * Where to step aside, `[x, z]` µm: across the line from the one who waits (`waiter`) to where it goes (`to`), to
 * ASIDE_UM off it on the side this body already stands, or with `other` on the far side of the line. `waiter`, `me`,
 * `to` are `[x, y, z]` µm in one frame. Null when the line has no direction.
 */
export function asidePoint(waiter, me, to = me, other = false) {
  const dx = to[0] - waiter[0], dz = to[2] - waiter[2], len = Math.hypot(dx, dz);
  if (!(len > 0)) return null;
  const nx = -dz / len, nz = dx / len, off = (me[0] - waiter[0]) * nx + (me[2] - waiter[2]) * nz;
  const side = off >= 0 ? 1 : -1;
  // the other side: across the line, as far past it as the first side is
  const move = other ? -(Math.abs(off) + ASIDE_UM) : Math.max(ASIDE_UM - Math.abs(off), ASIDE_LEAST_UM);
  return [Math.round(me[0] + side * nx * move), Math.round(me[2] + side * nz * move)];
}

/**
 * The two walks a step aside may take, this side first, then the other: `{ target, points: [[x, y, z], [x, y, z]] }`,
 * or null when where to step is not known. With field 6 (`m.place`) and both bodies on that place's floor in the copy
 * (`row(id)`: `{ parent, pos }`, the pos in the parent's frame), in that floor's frame toward the place, a walk on that
 * floor at this body's own height (a raised floor stays its floor). Else, as before soulsimulation#8941, in the zone's
 * frame toward the thing's middle (`at(id)`), a walk on the open ground (`target` null).
 */
export function asideWalks(m, { me, at, row = () => null }) {
  const p = m.place, mine = row(me), them = row(m.waiter);
  if (p && mine?.parent === p.on && them?.parent === p.on && Array.isArray(mine.pos) && Array.isArray(them.pos)) {
    const sides = [false, true].map((o) => asidePoint(them.pos, mine.pos, p.at, o));
    if (sides[0]) return { target: p.on, points: sides.map(([x, z]) => [x, mine.pos[1], z]) };
  }
  const mineAt = at(me), themAt = at(m.waiter), to = m.thing ? at(m.thing) : null;
  if (!mineAt || !themAt) return null;
  const sides = [false, true].map((o) => asidePoint(themAt, mineAt, to ?? mineAt, o));
  return sides[0] ? { target: null, points: sides.map(([x, z]) => [x, 0, z]) } : null;
}

/**
 * What a Soul does once told it stands in the way (`m`, from makeWayOf): a sit's wait (with its `until`) it steps aside
 * from once per wait (`done`, the keys of the waits already answered, kept by the caller), only when it is idle (`busy`
 * false: no act of its own going). `at(id)`: a node's `[x, y, z]` µm in the zone's frame, or null; `row(id)`: its copy's
 * row. Returns null (told before), or `{ key, walk, held, note }`: the walk to send (`{ target, points }`, null: it
 * stays), whether the wait is kept for later (`held`: busy now, so the key is not spent), and the note for its own log.
 */
export function makeWayStep(m, { me, busy, done, at, row, nameOf = (id) => id }) {
  const key = `${m.waiter}/${m.intent ?? ''}`;
  if (done.has(key)) return null;
  const who = nameSaid(nameOf(m.waiter)), thing = m.thing ? nameSaid(nameOf(m.thing)) : null;
  const told = `you stand still in the way of ${who}${thing ? `, who waits to sit at ${thing}` : ''}`;
  const base = { kind: 'make-way', who: m.waiter, ...(m.thing ? { thing: m.thing } : {}) };
  // The stalled-walk ladder's form (no field 5, until) is the world's own to clear, at once: the note only, no walk.
  if (m.until == null) return { key, walk: null, note: { ...base, what: 'in-the-way', say: `${told}; the world clears that way itself, so you stay` } };
  if (busy) return { key, walk: null, held: true, note: { ...base, what: 'in-the-way', say: `${told}; you are busy with an act of your own, so you step aside once it ends` } };
  const walk = asideWalks(m, { me, at, row });
  if (!walk) return { key, walk: null, note: { ...base, what: 'in-the-way', say: `${told}; where to step is not known here, so you stay` } };
  // `on`: the floor its place is on, where the walk goes (field 6); `to_m` is in that floor's frame
  return { key, walk, note: { ...base, what: 'stepped-aside', ...(walk.target ? { on: walk.target } : {}), to_m: [walk.points[0][0], walk.points[0][2]].map((v) => Math.round(v / 1e4) / 100),
    say: `${told}; you step aside, out of the way` } };
}

/** The distance, µm across x and z, from `p` to the segment from `a` to `b` (each `[x, y, z]`). */
function offLine(p, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2], len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / len2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[2] - (a[2] + t * dz));
}

/**
 * Whether this body still stands where a kept wait found it (`on`, the floor it stood on when told, and `from`, where
 * it stood then in the zone's frame): on that floor (a body its owner has since sat down, or that walked elsewhere, is
 * not) and within ASIDE_UM of the waiter's line to the place (field 6, in that floor's frame) or, without it, to the
 * thing's middle (the zone's frame). With neither the place nor the thing's middle known, within ASIDE_LEAST_UM of
 * where it stood when told. Not known: no.
 */
export function stillInWay(m, on, { me, at, row = () => null }, from = null) {
  const mine = row(me);
  if (m.place) {
    const them = row(m.waiter);
    if (mine?.parent !== m.place.on || them?.parent !== m.place.on || !Array.isArray(mine.pos) || !Array.isArray(them.pos)) return false;
    return offLine(mine.pos, them.pos, m.place.at) <= ASIDE_UM;
  }
  if (on == null || mine?.parent !== on) return false;
  const p = at(me), w = at(m.waiter), t = m.thing ? at(m.thing) : null;
  if (!p || !w) return false;
  if (t) return offLine(p, w, t) <= ASIDE_UM;
  return !!from && Math.hypot(p[0] - from[0], p[2] - from[2]) <= ASIDE_LEAST_UM;
}

/** Walk ends after which the other side is never tried: the walk was replaced by another act of this Soul's
 *  (`claim-taken`), or it left. */
const NO_RETRY = /(^|[:.])(claim-taken|left)$/;

/**
 * One Soul's step asides (soulsimulation#8941). `send(target, point)` sends the walk and gives its sequence (throws when
 * it cannot be sent); `note(n)` writes the Soul's log; `now()` is the world's time, µs, or null when not known.
 * - `told(m, ctx)`: a make-way naming this body. Busy, the wait is kept (its key not spent; at most KEPT, the oldest
 *   let go) and stepped aside from at the next `idle` while its until is ahead.
 * - `idle(ctx)`: no act of its own going: each kept wait whose until is ahead is stepped aside from now, if this body
 *   still stands in it (`stillInWay`); one it no longer stands in is let go, silently.
 * - `ended(intent)`: the waiter's order `intent` ended (`souls:order-ended`, soulsimulation#9020): a kept wait for it is
 *   let go, silently, not stepped aside from at the next `idle` while its until, the old order's expiry, is ahead.
 * - `answered(sequence, answer, reason, ctx)`: a step aside refused (2) tries the other side of the line once, unless it
 *   ended `claim-taken` or `left`, or another act is going (`ctx.busy`): it never replaces the owner's next act.
 * `ctx`: `{ me, at, row, nameOf }` as makeWayStep reads them, and `busy`.
 */
export function makeWayKeeper({ send, note: say, now = () => null }) {
  const done = new Set(), kept = new Map(), walks = new Map();
  const spend = (key) => { done.add(key); if (done.size > KEPT) done.delete(done.values().next().value); };
  const drop = (key) => { kept.delete(key); return key; };
  function go(m, ctx) {
    const note = (n) => say({ ...n, ...(ctx.sequence != null ? { sequence: ctx.sequence } : {}) });
    const step = makeWayStep(m, { ...ctx, done });
    if (!step) return null;
    if (step.held) {
      if (!kept.has(step.key)) note(step.note);
      kept.set(step.key, { m, on: ctx.row?.(ctx.me)?.parent ?? null, from: ctx.at?.(ctx.me) ?? null });
      if (kept.size > KEPT) spend(drop(kept.keys().next().value));
      return step;
    }
    kept.delete(step.key);
    spend(step.key);
    if (!step.walk) { note(step.note); return step; }
    let sequence = null;
    try { sequence = send(step.walk.target, step.walk.points[0]); } catch { /* not sent */ }
    if (sequence == null) {
      note({ ...step.note, what: 'in-the-way', say: step.note.say.replace(/; you step aside.*$/, '; the step aside could not be sent, so you stay') });
      return step;
    }
    walks.set(sequence, { step, side: 0 });
    if (walks.size > KEPT) walks.delete(walks.keys().next().value);
    note({ ...step.note, walk: sequence });
    return step;
  }
  return {
    told: (m, ctx) => go(m, ctx),
    ended(intent) {
      if (intent == null) return;
      for (const [key, { m }] of [...kept]) if (m.intent === intent) { kept.delete(key); spend(key); }
    },
    idle(ctx) {
      if (ctx.busy) return;
      const t = now();
      for (const [key, { m, on, from }] of [...kept]) {
        if (t != null && m.until != null && t >= Number(m.until)) { kept.delete(key); spend(key); continue; }
        // seated by its owner, walked off, or clear of the line since: nothing to step aside from
        if (!stillInWay(m, on, ctx, from)) { kept.delete(key); spend(key); continue; }
        go(m, ctx);
      }
    },
    answered(sequence, answer, reason = null, ctx = {}) {
      const w = walks.get(sequence);
      if (!w || answer === 3) return;
      walks.delete(sequence);
      if (answer !== 2) return;
      const { step } = w;
      const why = reason ? ` (${reason})` : '';
      const note = say;
      const stay = (because) => note({ ...step.note, what: 'in-the-way', say: step.note.say.replace(/; you step aside.*$/, `; ${because}, so you stay`) });
      if (w.side === 1) { stay(`the step aside was refused on both sides${why}`); return; }
      if (NO_RETRY.test(reason ?? '')) { stay(`the step aside ended${why}`); return; }
      if (ctx.busy) { stay(`the step aside was refused${why} and an act of yours is going`); return; }
      let again = null;
      try { again = send(step.walk.target, step.walk.points[1]); } catch { /* not sent */ }
      if (again == null) { note({ ...step.note, what: 'in-the-way', say: step.note.say.replace(/; you step aside.*$/, `; the step aside was refused${why} and the other side could not be sent, so you stay`) }); return; }
      walks.set(again, { step, side: 1 });
      note({ ...step.note, to_m: [step.walk.points[1][0], step.walk.points[1][2]].map((v) => Math.round(v / 1e4) / 100), walk: again,
        say: step.note.say.replace(/; you step aside.*$/, `; the step aside was refused${why}, so you step aside on the other side`) });
    },
    /** What it holds, for a test: the kept waits' keys and the walks in flight. */
    held: () => ({ kept: [...kept.keys()], walks: [...walks.keys()] }),
  };
}
