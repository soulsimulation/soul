// soulsimulation/soul#424: where a refusal says to stand, as a fact (the world's answer field 9,
// soulsimulation/soulsimulation#8833, intents.md rule 8): `{1: node, 2: [x, y, z] µm in that node's frame, 3: 1 when the
// refused act is to be asked again from there, 4: 1 when it is no walk target: a rider's seat carries it there}`.
// Read from the answer's own bytes, so a kit whose library has no `wireStand` reads it the same; a world older than the
// field sends none, and nothing new is done.

import { encodeCourse } from '../check/aboard.mjs';
import { decode, idText } from '../brief/copy.mjs';

/** A body's standing reach, µm (sim `slots::STANDARD_REACH`, v2/crates/sim/src/slots/mod.rs:1192). */
export const STANDARD_REACH_UM = 2_060_000;
/** How far ahead a seat's next stop is looked for, world µs (a big wheel's turn is under an hour). */
const LOOK_US = 60 * 60_000_000;
const STEP_US = 1_000_000;

const num = (v) => (typeof v === 'bigint' ? Number(v) : v);

/** The daemon's read of an answer frame's place to stand: a refusal's (`code` 2, the answer line's fourth field), from
 *  its bytes (`standOf`); none for any other answer. */
export const answerStand = (code, bytes) => (Number(code) === 2 ? standOf(bytes) : null);

/**
 * The answer frame `bytes`' place to stand: `{on, at, again, carried}` (`on` the node's id, `at` [x, y, z] µm as the
 * world gave it), or null: no refusal, no field 9, or one that is not a place.
 */
export function standOf(bytes) {
  let frame;
  try { frame = decode(bytes); } catch { return null; }
  const a = frame instanceof Map ? frame.get(2) : null;
  if (!(a instanceof Map) || num(a.get(3)) !== 2) return null;
  const s = a.get(9);
  if (!(s instanceof Map)) return null;
  const on = s.get(1), at = s.get(2);
  // An id as the engine reads one (replica effects.rs `read_id`): [16-byte scope, unsigned counter]; any other is no place
  const ok = Array.isArray(on) && on.length === 2 && on[0] instanceof Uint8Array && on[0].length === 16 && Number.isSafeInteger(on[1]) && on[1] >= 0;
  if (!ok || !Array.isArray(at) || at.length !== 3) return null;
  const point = at.map(num);
  if (!point.every(Number.isSafeInteger)) return null;
  return { on: idText(on), at: point, again: num(s.get(3)) === 1, carried: num(s.get(4)) === 1 };
}

/**
 * Seconds until a rider's seat stands at the stop a carried place names (`at`, in the ride's axes), from the ride's
 * seats' courses (`courses`, replica `schedule::F_SEAT_COURSES`, by slot) and the rider's slot `slot`, read by the
 * replica's own `courseAt` at world time `now` (µs). 0 when it stands there now; null when the copy cannot say (no
 * course for the seat, none in view).
 *
 * The engine's rule, matched: a rider may act from its seat when the seat is stopped at a station whose height over
 * that station's stand point is in reach, `0..=STANDARD_REACH` (v2/crates/sim/src/setdown/mod.rs:1087-1101, `slot_now`'s
 * `stand` and `off`; v2/crates/sim/src/courses/rides.rs:208, `in_reach`). A course stands still only at its stations.
 * Round a ring every station's stand point is the seat's own, `at`. Across and back a station's stand point is `at`
 * moved by the stations' difference, so its height over it is the same at every station: the first station the seat
 * stops at with that height in reach is the one the world named (it names the first such, `way_off`).
 */
export function stopInS({ courses, slot, at, courseAt, now }) {
  const course = courses instanceof Map ? courses.get(slot) ?? courses.get(BigInt(slot)) : null;
  if (course == null || typeof courseAt !== 'function' || !Number.isFinite(now) || !Array.isArray(at)) return null;
  let field;
  try { field = encodeCourse(course); } catch { return null; }
  const there = (t) => {
    let v;
    try { v = courseAt(field, BigInt(Math.floor(t))); } catch { return null; }
    const [, y, , vx, vy, vz] = [0, 1, 2, 3, 4, 5].map((k) => Number(v[k]));
    const up = y - at[1];
    return vx === 0 && vy === 0 && vz === 0 && up >= 0 && up <= STANDARD_REACH_UM;
  };
  if (there(now)) return 0;
  for (let t = now + STEP_US; t <= now + LOOK_US; t += STEP_US) {
    if (!there(t)) continue;
    let lo = t - STEP_US, hi = t;
    while (hi - lo > 100_000) { const mid = Math.floor((lo + hi) / 2); if (there(mid)) hi = mid; else lo = mid; }
    return Math.ceil((hi - now) / 1_000_000);
  }
  return null;
}

/**
 * soul#432: a refusal's place to stand as a receipt read gives it (`receipt`): a carried place (a rider's) adds whether
 * this Soul's body (`body`, its row in the copy: `parent` and `slot`) is still on ride `stand.on`, and when its seat
 * there next stands at `stand.at` (`stopInS`, from the ride's seats' courses `coursesOf(stand.on)`, field 88); any
 * other place as it is. A copy that holds no body says nothing more.
 */
export function receiptStand(stand, { body, coursesOf, courseAt, now }) {
  if (!stand?.carried || !body) return stand;
  if (body.parent !== stand.on || body.slot === undefined) return { ...stand, aboard: false };
  const n = stopInS({ courses: coursesOf(stand.on), slot: body.slot, at: stand.at, courseAt, now });
  return { ...stand, aboard: true, ...(n === null ? {} : { stop_in_s: n }) };
}
