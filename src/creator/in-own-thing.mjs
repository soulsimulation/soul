// soulsimulation/soulsimulation#11484: a book put into a shelter of one's own. A kind says what it takes into itself, and one
// made with `define-kit` says nothing, so the world refused the book, the lamp on the shelf and the crate on the cart. The
// thing now stands where it was meant, at that spot and height, in what the holder itself stands in, and the answer says
// so: it is no part of the holder, and what moves that leaves it where it is.
import { plus, turn } from './under-ground.mjs';

/** The refusal it answers. */
export const NOT_TAKEN_IN = 'edit.child-not-admitted';
/** How many holders in one another it leaves: a cup in a tray on a shelf of one's own. */
export const HOLDERS_MOST = 3;
/** What is no thing of its own: a place or a room that does not take a thing means another room. */
const NO_THING = /^souls:|:(ground|floor|room|window|place|door|doorway|world)$/;
const UNIT = 2 ** 30, plain = (kind) => String(kind ?? '').split('@')[0];

/**
 * The operation `op`, a place in `holder` (a node of the copy's plan: `{ id, kind, parent, pos µm, rot }`), as the same place
 * in what that stands in, at the same spot, height and turn; null where it was given a slot, or the holder is no thing.
 */
export function outOf(op, holder) {
  if (op?.op !== 'place' || op.slot !== undefined || !holder || holder.parent === null || holder.parent === undefined || holder.slot !== undefined || holder.soul || NO_THING.test(plain(holder.kind))) return null;
  const q = (holder.rot ?? [UNIT, 0, 0, 0]).map((v) => Number(v) / UNIT), at = plus((holder.pos ?? [0, 0, 0]).map((v) => Number(v) / 1000), turn(q, op.at ?? [0, 0, 0])).map(Math.round);
  const yaw = Math.round((2 * Math.atan2(q[2], q[0]) * 180_000) / Math.PI) + (op.yaw ?? 0), { on_ground: _, support: __, ...rest } = op;
  return { ...rest, in: /^\d+$/.test(String(holder.parent)) ? Number(holder.parent) : String(holder.parent), at, yaw: ((yaw % 360_000) + 360_000) % 360_000 };
}

const m = (mm) => Math.round(mm / 10) / 100;
/** Where it stands, as fields, metres; `shifted`: the free spot beside that, where it was taken. */
export const standsIn = (op, holder, shifted) => ({ in: String(op.in), at: shifted ? [shifted.at[0], m(op.at[1]), shifted.at[1]] : op.at.map(m), not_in: String(holder.id) });
/** The same in words. */
export const standsWords = (op, holder, would = false, shifted) => `it ${would ? 'would stand' : 'stands'} at ${standsIn(op, holder, shifted).at.join(',')} in ${op.in}, ${shifted ? `${shifted.by_m} m from ` : ''}where it was meant in ${holder.name ? `${holder.name} (${holder.id})` : holder.id}, but is no part of that: a ${plain(holder.kind)} takes nothing into itself, so moving it leaves this behind`;
