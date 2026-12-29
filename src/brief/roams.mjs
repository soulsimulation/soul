// Where a thing the world itself moves is now (soulsimulation/soulsimulation#10179). Its node stands where a creator put
// it, its home, and holds the walk it is on (replica `roam::F_ROAM`, field 112, and what changed on it since, field 113):
// where it is follows from these and the world's time by the replica's own `roamAt`, the formula the world and the page
// read, so nothing is asked of the world. With an older replica that has no such reading it is at its home.
// The same for a thing on a course (`schedule::F_COURSE`, field 80; soulsimulation/soulsimulation#11169): a boat rowed, a
// bus, a balloon. Its node stays where it was put, and it and whoever is aboard are where `courseAt` has them.
import { encodeCourse as encode } from '../check/aboard.mjs';

export const F_ROAM = 112, F_ROAM_NOW = 113;
const NONE = new Uint8Array(0);

let read = null;
/** Names this process's reading and its world's time, µs: `{ roamAt, courseAt, now() }` (the daemon's replica). */
export const roamsBy = (by) => { read = by ?? null; };

const field = (fields, n) => { const v = fields.get(n) ?? fields.get(BigInt(n)); return v instanceof Map && v.size ? v : null; };
/** What a node's fields say of its walk, `{ walk, change }` as the replica takes them, or null: the world does not move it. */
export function roamOf(fields) {
  const walk = field(fields, F_ROAM), change = field(fields, F_ROAM_NOW);
  return walk && { walk: encode(walk), change: change ? encode(change) : NONE };
}

/** Whether the world moves row `r` itself, on a walk or a course: where it is changes with no change to its node. */
export const goes = (r) => Boolean(r?.roam || r?.course);

const COURSES = new WeakMap();
/** A course's bytes, written once for each course read. */
const courseOf = (c) => COURSES.get(c) ?? COURSES.set(c, encode(c)).get(c);

/** Row `r`'s own place, µm in its parent's frame: where its walk or its course has it now, else as its node says. */
export function ownPlace(r) {
  if (!goes(r) || typeof (r.roam ? read?.roamAt : read?.courseAt) !== 'function') return r.pos;
  try {
    if (!r.roam) {
      const at = read.courseAt(courseOf(r.course), BigInt(Math.floor(read.now())));
      return [0, 1, 2].map((k) => Number(at[k]));
    }
    const row = read.roamAt(r.roam.walk, r.roam.change, BigInt(Math.floor(read.now())), 1n, 1);
    return [0, 1, 2].map((k) => Number(row[k]));
  } catch { return r.pos; }
}
