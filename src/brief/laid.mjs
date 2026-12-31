// Where a thing laid on an outline has its places (soulsimulation/soulsimulation#5689). A tennis court or a football
// pitch is drawn over an area: its node stands at its parent's origin (the world's middle) and its outline (field 11)
// says where it is. The world lays the places of the thing's entry on that outline, and a body in one of its slots is
// recorded from the slot's point, so whoever adds such a place to the node's own puts it about 100 m away.
//
// The rule is the world's (v2/crates/import-eden/src/lib.rs `OnOutline`), in whole µm: the entry's footprint
// (`geometry.bounds_mm`) fitted to the box round the outline, each axis stretched, a quarter turn when their long sides
// lie across each other (never on a square). A slot the node has a row for (field 13) is where that row says: the world
// has worked it out already. A thing with no outline is never touched: its places are read as before.
import { ownPlace } from './roams.mjs';

const F_OUTLINE = 11;
const field = (r, n) => r?.fields?.get?.(n) ?? r?.fields?.get?.(BigInt(n));
const um = (mm) => Number(mm) * 1000;

let entries = () => ({}), once = null;
/** Names where this process's entries by kind are read (the daemon's `heldKinds`); asked only at a thing on an outline,
 *  and once for all that is read in one go: each asking looks at the kinds folder. */
export const entriesFrom = (read) => { entries = read; once = null; };
const heldEntry = (r) => (once ??= (queueMicrotask(() => { once = null; }), entries()))?.[r.entry ?? r.kind];

/** The outline of `r` with `entry`'s footprint on it: `{ middle: [x, z], turned, lay(at_mm) }`, µm in the thing's own
 *  frame (`turned`: a quarter turn, which a slot's yaw takes too), or null: no outline of three points, no footprint, or either of no width. */
export function onOutline(r, entry) {
  const ring = field(r, F_OUTLINE), box = entry?.geometry?.bounds_mm;
  if (!Array.isArray(ring) || ring.length < 3 || !Array.isArray(box)) return null;
  const of = (k) => { const v = ring.map((p) => um(p?.[k])); return [Math.min(...v), Math.max(...v)]; };
  const [[x0, x1], [z0, z1]] = [of(0), of(1)], [sx, sz, bx, bz] = [x1 - x0, z1 - z0, um(box[0]), um(box[2])];
  if (![sx, sz, bx, bz].every((v) => Number.isSafeInteger(v) && v > 0)) return null;
  const turned = sx !== sz && (bx >= bz) !== (sx > sz), middle = [Math.trunc((x0 + x1) / 2), Math.trunc((z0 + z1) / 2)];
  const stretch = (v, from, to) => Number((BigInt(v) * BigInt(to)) / BigInt(from)); // whole µm, toward zero, as the world's
  const lay = (at) => {
    const [x, y, z] = at.map((v) => Math.round(um(v)));
    return turned ? [middle[0] + stretch(z, bz, sx), y, middle[1] + stretch(-x, bx, sz)] : [middle[0] + stretch(x, bx, sx), y, middle[1] + stretch(z, bz, sz)];
  };
  return { middle, turned, lay };
}

/** Where slot `n` (from 1) of `r`, a thing on an outline, is in its own frame, µm; null for any other thing or slot. */
export function laidSlot(r, n, entry = undefined) {
  if (n == null || !Array.isArray(field(r, F_OUTLINE))) return null;
  const e = entry ?? heldEntry(r), laid = onOutline(r, e);
  if (!laid) return null;
  const own = r.slots?.find((s) => Number(s[0]) === Number(n));
  if (own) return own.slice(1, 4).map(um);
  const at = Object.values(e.slots ?? {})[n - 1]?.at_mm;
  return Array.isArray(at) ? laid.lay(at) : null;
}

/** Row `r`'s place in its parent's frame, µm: its own (`roams.mjs`: one the world itself moves, where it is now), from
 *  its slot's point when its parent is laid on an outline. The row's own array when nothing is added. */
export function placeIn(rows, r) {
  const at = r.slot != null && r.parent ? laidSlot(rows.get(r.parent), r.slot) : null;
  const own = ownPlace(r);
  return at ? at.map((c, k) => c + (own?.[k] ?? 0)) : own;
}

/** Where a thing on an outline is, `[x, z]` µm in its own frame, for how far it is: its outline's middle. Only for one
 *  whose entry has a place to go to (a slot or a point: a court, a pitch, a planter); null for any other, a wood or a
 *  zone among them, whose middle is no place. */
export function middleOn(r, entry = undefined) {
  if (!Array.isArray(field(r, F_OUTLINE))) return null;
  const e = entry ?? heldEntry(r);
  return e && Object.keys({ ...e.slots, ...e.points }).length ? onOutline(r, e)?.middle ?? null : null;
}

/** Where a Soul stands for a named point `at` (mm) of a thing on an outline, µm in the thing's own frame, or null. The
 *  point of a slot (`ofSlot`: a court's `by_side_a_1`) is laid with it; any other (a garden plot's `stand`) as the world
 *  lays a walk's point on a drawn shape: stretched, never turned (v2/crates/worldd/src/acts.rs `on_outline`), and only
 *  for a thing at its parent's origin. */
export function standOn(r, entry, at, ofSlot) {
  const on = onOutline(r, entry);
  if (!on) return null;
  if (ofSlot) return on.lay(at);
  if (r.pos?.some((c) => Number(c) !== 0)) return null;
  const ring = field(r, F_OUTLINE), box = entry.geometry.bounds_mm;
  const across = (k) => { const v = ring.map((p) => um(p[k])); return Math.max(...v) - Math.min(...v); };
  return [on.middle[0] + Math.trunc((at[0] * across(0)) / box[0]), um(at[1]), on.middle[1] + Math.trunc((at[2] * across(1)) / box[2])];
}
