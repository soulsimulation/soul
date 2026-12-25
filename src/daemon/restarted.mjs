// soulsimulation#8470: what a world's restart did with this Soul's body, as the world's entry on the body says it
// (`souls:restarted {1: body, 2: how, 3: node it is on now, 4: where the log had it, 5: where it is placed or lands,
// 7: why, in words}`, worldd's `unstick.rs`). Two of its names need saying to the Soul: `resume-boxed-in` (handed back
// into a place it cannot rise from, with no way out at all: held there, field 7 the world's refusal) and
// `resume-let-out` (handed back into such a place and let out along a straight way out to a point of its floor).
import { textOf } from './stuck.mjs';
import { nameSaid } from '../soul/clean.mjs';

export const RESTARTED = 'souls:restarted';
export const BOXED_IN = 'resume-boxed-in';
export const LET_OUT = 'resume-let-out';

/** A point field (µm, `[x, y, z]`) as metres, one decimal: `x,z` as `walk` takes it. Null when it is no point. */
const walkPoint = (p) => (Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(Number(n)))
  ? `${Math.round(Number(p[0]) / 1e5) / 10},${Math.round(Number(p[2]) / 1e5) / 10}` : null);

/** One of the two restart entries on a body of `mine` (my Soul's or my body's id), from an entry's event: `{ how,
 *  node, to, why }`; null for any other event. */
export function restartedOf(ev, mine) {
  if (ev?.name !== RESTARTED || !mine.includes(ev.fields?.[1])) return null;
  const how = textOf(ev.fields[2]);
  if (how !== BOXED_IN && how !== LET_OUT) return null;
  const why = ev.fields[7] != null ? textOf(ev.fields[7]) : null;
  return { how, node: ev.fields[3] ?? null, to: walkPoint(ev.fields[5]), ...(why ? { why } : {}) };
}

/** What the owner can do for a body held so: nothing moves it now; once a way out exists its own rise takes it. */
export const BOXED_NEXT = 'nothing can step you out of it now: wait. Once the place or the ground around it gives a way out, `act rise` steps you out; `look` says when you stand';

/** The place's words, from the copy's row for it: `<name> (<id>)`, else its id. */
const placeOf = (rows, id) => (rows.get(id)?.name ? `${nameSaid(rows.get(id).name)} (${id})` : String(id ?? 'its place'));

/** The event the daemon notes for restart `r` (`restartedOf`), once: what `pending` and `events` show. */
export function restartNote(r, rows, sequence = null) {
  if (r.how === BOXED_IN) {
    return { kind: 'restarted', what: 'boxed-in', place: r.node, sequence,
      note: `the world restarted with you held in ${placeOf(rows, r.node)}, which you cannot rise from${r.why ? `: ${r.why}` : ''}`, next: BOXED_NEXT };
  }
  return { kind: 'restarted', what: 'let-out', sequence,
    note: `the world restarted and let you out of a place you could not rise from: it took you along its way out${r.to ? ` to ${r.to}` : ''} on the ground, where you stand now`, next: '`look`' };
}

/** The brief's line for a body still held as restart `r` (`resume-boxed-in`) left it: while my body (`body`, its row)
 *  is still in that place; null once it is out, or for a let-out (said once, as its note). */
export function boxedFact(r, rows, body) {
  if (r?.how !== BOXED_IN || !body || body.parent !== r.node) return null;
  return { note: `you are held in ${placeOf(rows, r.node)}, which you cannot rise from${r.why ? `: ${r.why}` : ''}`, next: BOXED_NEXT };
}
