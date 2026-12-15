// soulsimulation/soulsimulation#8184: when the world itself next changes a state an act needs (a ride under way, a plant
// growing, a counter waiting to restock), the local check says when, as the world's own answer does, and the way out is
// a wait. R2 reads it from what the world publishes, nothing more:
//
// - **A thing's pending timers**, from the stream: an entry's timer records (key 11) set or clear the timers of its node
//   (key 6), each `{1: 1, 2: timer, 3: due, 4: name}` or `{1: 2, 2: timer}` (replica `effects::TimerRec`). A copy
//   synced by hash holds none (they are no node's record), so only those set while this Soul heard the stream are known.
// - **A ride's trip end**, from its seats' courses (replica `schedule::F_SEAT_COURSES`, field 88), read by the
//   replica's own `courseAt`: the trip ends once every seat stands still at a stop (`sim::slots::trip_ends_at`).
//
// What the copy cannot know (a timer set before this Soul came near) is never guessed: a refusal on a field the world
// changes in time that says no time is the world's to answer (`deferred`), and its answer says when.

import { encodeCourse } from './aboard.mjs';
import { idText } from '../brief/copy.mjs';

/** A ride's seats' courses (replica `schedule::F_SEAT_COURSES`). */
export const F_SEAT_COURSES = 88;
/** How far ahead a trip's end is looked for, world µs: a ride's lap is a few minutes. */
export const LOOK_US = 30 * 60_000_000;
const STEP_US = 1_000_000;
/** A timer kept past its due time by this much, µs, was fired or cancelled while the stream was not heard. */
const STALE_US = 10_000_000;
/** Timers kept at most, the oldest dropped first: a copy's own bound. */
export const TIMERS_MOST = 4096;

/** Keeps the timers entry `e` (a decoded stream entry) sets or clears in `held` (timer id → {node, due, name}). */
export function keepTimers(held, e) {
  const list = e instanceof Map ? e.get(11) : null, node = e instanceof Map ? e.get(6) : null;
  if (!Array.isArray(list) || !Array.isArray(node)) return;
  for (const r of list) {
    if (!(r instanceof Map) || !Array.isArray(r.get(2))) continue;
    const timer = idText(r.get(2));
    if (Number(r.get(1)) === 2) held.delete(timer);
    else if (Number(r.get(1)) === 1 && typeof r.get(4) === 'string') held.set(timer, { node: idText(node), due: Number(r.get(3)), name: r.get(4) });
  }
  for (const k of held.keys()) { if (held.size <= TIMERS_MOST) break; held.delete(k); }
}

/** Node `id`'s timers still pending at `now`, as R2 reads them: `{id, form, due_us}`, the form by its plain name, in
 *  the order of their ids, as the world holds them (replica `Tree::timers_on`): of two due at once, the world fires
 *  the first. */
export function timersOf(held, id, now) {
  const out = [];
  for (const [timer, t] of held) {
    if (t.node !== id) continue;
    if (t.due < now - STALE_US) { held.delete(timer); continue; }
    out.push({ id: timer, form: t.name.replace(/^.*:/, ''), due_us: t.due });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * When a ride's trip ends, world µs, from its seats' courses `courses` (field 88 as decoded: seat → course) at `now`,
 * as the world finds it (`sim::slots::trip_ends_at`): the first time after `now` that every seat stands still together,
 * after one has moved. Every seat standing now is a trip not yet set off (one just ended has its under way set back
 * within a tick): the next sets off as the first seat leaves, and ends when every seat stands again
 * (soulsimulation/soulsimulation#8184: a ride under way at its stop read as ending now, again and again). A seat that
 * stops first may leave again before another arrives, so the time is when all stand at once. Null with no course, or
 * no departure or end in view.
 */
export function tripEndsAt(courses, { courseAt, now }) {
  const all = courses instanceof Map ? [...courses.values()] : [];
  if (!all.length || typeof courseAt !== 'function' || !Number.isFinite(now)) return null;
  const fields = [];
  for (const c of all) { try { fields.push(encodeCourse(c)); } catch { return null; } }
  const stillOne = (field, t) => { try { const v = courseAt(field, BigInt(Math.floor(t))); return Number(v[3]) === 0 && Number(v[4]) === 0 && Number(v[5]) === 0; } catch { return null; } };
  // every seat still at `t` (true), one moving (false), or a course that cannot be read (null)
  const allStill = (t) => { for (const f of fields) { const s = stillOne(f, t); if (s !== true) return s; } return true; };
  // the first time in (from, from + LOOK_US] that `want(allStill(t))` holds, to 0.1 s; null past it
  const first = (from, want) => {
    for (let t = from + STEP_US; t <= from + LOOK_US; t += STEP_US) {
      const s = allStill(t);
      if (s === null) return null;
      if (!want(s)) continue;
      let lo = t - STEP_US, hi = t;
      while (hi - lo > 100_000) { const mid = Math.floor((lo + hi) / 2); if (want(allStill(mid))) hi = mid; else lo = mid; }
      return hi;
    }
    return null;
  };
  const here = allStill(now);
  if (here === null) return null;
  const off = here ? first(now, (s) => s === false) : now;
  return off === null ? null : first(off, (s) => s === true);
}

/** `state` with what the world publishes of when node `id` next changes: its timers and, for a ride, its trip end. */
export function withChanges(state, ids, { held, coursesOf, courseAt, now }) {
  if (!Number.isFinite(now)) return state;
  const nodes = { ...state.nodes };
  for (const id of ids) {
    if (!nodes[id]) continue;
    const ends = tripEndsAt(coursesOf(id), { courseAt, now });
    nodes[id] = { ...nodes[id], timers: timersOf(held, id, now), ...(ends === null ? {} : { trip_ends_us: ends }) };
  }
  return { ...state, nodes, now_us: now };
}

/** Whether the world itself changes `field` of a thing of entry `entry` in time: a form it starts on a timer sets it,
 *  or its ride's `start` form does (the trip's end sets it back). */
export function changedInTime(entry, field) {
  const forms = entry?.forms ?? {};
  const sets = (f, plain = false) => (f?.effects ?? []).some((e) => e.change === 'set' && e.field === field && (!plain || !('by' in e)));
  const start = entry?.ride?.start;
  return Object.values(forms).some((f) => f.who === 'world' && f.starts === 'timer' && sets(f)) || (typeof start === 'string' && sets(forms[start], true));
}

/** A refusal the copy cannot finish: a field the world changes in time, refused with no fix and no time it changes. */
export function deferred(v, entry) {
  return v?.verdict === 'no' && v.reason === 'field_differs' && !v.fix && !v.detail?.already && !v.detail?.changes && changedInTime(entry, v.detail?.field);
}

/**
 * The wait for a refusal whose need the world itself meets in time, as a `try` that sends act `again` once it is met:
 * from R2's `detail.changes.met_in_s` on the copy, or from the world's words, whose next step is then the wait
 * (`wait 5 s, then ask again`, worldd `needs::changes_said`). Null when waiting never meets it: a change that is not
 * as needed, or one the world will refuse, says no wait.
 */
export function waitTry(detail, again) {
  const met = typeof detail === 'object' && detail ? detail.changes?.met_in_s : Number(/\bwait (\d+) s, then ask again\b/.exec(String(detail ?? ''))?.[1]);
  return Number.isInteger(met) && met >= 0 ? `plan 'wait ${met + 2}s' 'act ${again}'` : null;
}
