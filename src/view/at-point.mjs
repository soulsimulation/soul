// Whether a walk to a point (`walk:36,30`, `walk:2 m left of the bench`) ended at that point. Such a walk goes to the
// ground (or the floor) the point is on, so "in that place" (`in-place.mjs`) is true wherever on it the walk ended: one
// that stopped 6.3 m off, behind a house's wall, was answered done and `in_place: true`. For a point, `in_place` says
// whether the Soul came to the point, by how far off the world says the walk ended.
import { nameSaid, UNKNOWN_HERE } from '../soul/clean.mjs';
import { textOf } from '../daemon/stuck.mjs';

/** How far from its point a walk may end and be there, mm: the world's own measure (worldd `bodies::STOPPED_SHORT_MM`). */
export const AT_POINT_MM = 400;

/** How far off a walk ended, in the metres its answer gives (`away_m`), from the world's mm. */
export const endMetres = (mm) => Math.round(mm / 100) / 10;

/** What a walk's end entry (`souls:move-ended`) says of where it ended, by its fields: how far off its target (7, mm),
 *  the other body nearest its point where a crowd held it off (11), and the thing whose doorway or stair the point lies
 *  in, with that passage's kind (9 and 10: the world keeps it free), or the thing that stands at the point, with `thing`
 *  (soulsimulation#11675: the walk went beside it). */
export function walkEnd(fields) {
  return { mm: Number(fields[7]), ...(fields[11] != null ? { by: fields[11] } : {}), ...(fields[9] != null ? { of: String(fields[9]), way: textOf(fields[10]) } : {}) };
}

/** For a walk to a point, by its last answer and its end (`walkEnd`): `{ in_place, why? }`, or null while the world has
 *  not said where it ended. `name(id)`: a thing's name in the copy. */
export function pointCheck(answer, end, name) {
  if (answer?.answer === 'refused') return answer.reason === 'walk.stopped-short' ? { in_place: false } : null;
  if (answer?.answer !== 'receipt' || !Number.isFinite(end?.mm)) return null;
  if (end.mm <= AT_POINT_MM) return { in_place: true };
  // said of the walk, in the past: a receipt is read again later, when the Soul stands elsewhere
  const said = (id) => `${nameSaid(name(id), UNKNOWN_HERE)} (${id})`, off = `the walk ended ${endMetres(end.mm).toFixed(1)} m from that point`;
  if (end.by) return { in_place: false, why: `${off}: ${said(end.by)} was there, and this was as near as there was room` };
  if (end.of && end.way === 'thing') return { in_place: false, why: `${off}: ${said(end.of)} stood there, and this was beside it` };
  if (end.of) return { in_place: false, why: `${off}: it lies in the ${end.way ?? 'passage'} of ${said(end.of)}, which is kept free, and this was the nearest free spot by the way your walk took. Name a point clear of it` };
  return { in_place: false, why: `${off}. Name another point, or walk to a thing near it` };
}
