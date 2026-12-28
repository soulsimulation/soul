// soulsimulation/soulsimulation#11484: a spot that is taken is no reason to stop. The world refuses a thing that would
// stand through another and names a free spot near by; the thing takes that one, and the answer's first line says both.
// One rule for a thing by itself and for a line of a batch; `--exact` keeps the refusal, with the spot in it.
//
// It steps aside only so far that it is still the place that was meant, and never
// - into another parent (out of its room), nor to another height there (another shelf);
// - onto a path, a road or water, before a door, or where a Soul stands to use something.

/** The refusals that say a spot is taken. A spot in somebody else's claim or off the ground is another matter. */
export const TAKEN = new Set(['edit.overlaps-thing', 'edit.free-place-blocked', 'edit.place-in-passage', 'edit.would-bury', 'edit.would-cut-off']);
/** How far a thing steps aside, mm: on the open ground, in a room, and by a thing it was put close to; and how much its
 *  height in a room may differ (a rug's). */
export const OUTSIDE_MM = 2000, INSIDE_MM = 500, LEVEL_MM = 50;
const WAY = { water: 'in water', road: 'on a way', court: 'on a court or a bed', door: 'before a door', soul: 'where a Soul stands', claim: 'in another helper\'s area', edge: 'over the edge of the ground', steep: 'on a steep bank', room: 'out of its room', thing: 'where a Soul stands to use something' };

/** The free spot a refusal names, `{ parent?, at: [x, y, z] mm }`, or null: the world's fact (`answer.free`: `in`, null here
 *  when it is left out, the open ground; `atUm`), else its words, which name no parent. */
export function freeIn(answer) {
  const f = answer?.free;
  if (Array.isArray(f?.atUm) && f.atUm.length === 3) return { parent: f.in === undefined ? null : String(f.in), at: f.atUm.map((v) => Math.round(Number(v) / 1000)) };
  const m = /free spot: \((-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\)/.exec(String(answer?.detail ?? ''));
  return m ? { at: m.slice(1).map((v) => Math.round(Number(v) * 1000)) } : null;
}

/**
 * Where the thing of operation `op` goes instead of its taken spot: `{ to: [x, y, z] mm, by_mm }`; `{ no, to?, by_mm? }`
 * with the reason in words when it stays refused; null when the refusal is of another kind. `parent` is the thing's own,
 * `indoors` whether that is a room or a floor, `close` whether it was put beside or against something, and
 * `guard(to)` says what keeps it off a spot (`guardOf`'s words, `room` for one outside its room), or null.
 */
export function stepAside(op, answer, { parent, indoors = false, close = false, guard = () => null }) {
  if (answer?.ok !== false || !TAKEN.has(answer.code) || !Array.isArray(op?.at) || op.slot !== undefined || !['place', 'move'].includes(op.op)) return null;
  const free = freeIn(answer);
  if (!free) return null;
  const by_mm = Math.round(Math.hypot(free.at[0] - op.at[0], free.at[2] - op.at[2])), most = indoors || close ? INSIDE_MM : OUTSIDE_MM, said = { to: free.at, by_mm };
  if (free.parent === null ? indoors : free.parent !== undefined && free.parent !== String(parent)) return { no: 'the free spot is not in the same place' };
  if (by_mm > most) return { ...said, no: `it is ${(by_mm / 1000).toFixed(1)} m away` };
  if (indoors && Math.abs(free.at[1] - op.at[1]) > LEVEL_MM) return { ...said, no: 'it is at another height' };
  const why = guard(free.at);
  return why ? { ...said, no: `it is ${WAY[why] ?? 'not clear'}` } : said;
}

const m = (mm) => Math.round(mm / 10) / 100;
const spot = (at) => `${m(at[0])},${m(at[2])}`;
/** The first line of an answer whose thing stepped aside: both spots, and why. */
export const asideSaid = (from, { to, by_mm }, what = 'it') => `${what} stands at ${spot(to)}, ${m(by_mm)} m from ${spot(from)}, which is taken (--exact refuses instead)`;
/** The refusal's text of one that did not: the free spot is named, and why it was not taken by itself. */
export const heldSaid = (detail, step) => (step?.to ? `${detail}. Not taken by itself: ${step.no}` : detail);
