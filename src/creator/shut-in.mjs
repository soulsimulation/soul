// soulsimulation/soulsimulation#12090: a house moved to a spot where nobody can walk into it. The world makes such an edit and says in its
// note what it shuts off; in the ten wishes of 29 Dec 2026 a cottage was moved into a wood, a tree before its door, and it was found out only when
// a Soul was sent in. So a move of a thing with a floor is first asked of the world as a check, whose note says the same: a floor of its own that no
// walk reaches any more refuses it here, before anything is sent, and the spots round it are tried as for one that is taken (free-place.mjs).
//
// And a thing put half into a house: a hull through its wall, a table half in a room. Two metres beside it, where a taken spot sends it, is
// not what was meant, so it is no place to step aside to: the refusal says both commands.

import { inside } from './plan-geometry.mjs';

/** How deep a thing reaches into a room to be meant there, m: less is a bench too near a wall. */
export const INTO_M = 0.4;
const FLOOR = /\ba floor of [^,;]*?\b(?:([0-9a-f]{2}):(\d+)|([0-9a-f]{32}-\d+))/g;

/** Which of `nodes` (`{ id, under }`, `under` the ids of all in it) a note of the world's (`it shuts off, open until now: ...`) says nobody
 *  can walk into any more: the first one's id, or null. What it names as the nearest change is no thing shut off. */
export function shutIn(note, nodes) {
  const said = /it shuts off, open until now: ([^;]*)/.exec(String(note ?? ''))?.[1]?.replace(/\(nearest change:[^)]*\)/g, '');
  if (!said) return null;
  const named = [...said.matchAll(FLOOR)].map(([, scope, n, whole]) => (id) => (whole ? id === whole : id.startsWith(scope) && id.endsWith(`-${n}`)));
  return nodes.find(({ id, under }) => [id, ...under].some((x) => named.some((is) => is(String(x)))))?.id ?? null;
}

/** Whether the ground `plan` (a polygon, m) reaches through a wall into one of `rooms` (`gather`'s): partly in it, `INTO_M` from its walls, and
 *  partly in none. The room, or null. */
export function halfIn(plan, rooms) {
  if (!rooms.length || plan.length !== 4) return null;
  const [a, b, , d] = plan, at = (s, t) => [a[0] + s * (b[0] - a[0]) + t * (d[0] - a[0]), a[1] + s * (b[1] - a[1]) + t * (d[1] - a[1])];
  const steps = Array.from({ length: 13 }, (_, k) => k / 12), points = steps.flatMap((s) => steps.map((t) => at(s, t)));
  if (points.every((p) => rooms.some((r) => inside(r.outline, p)))) return null;
  const deep = (r, [x, z]) => [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].every(([u, k]) => inside(r.outline, [x + u * INTO_M, z + k * INTO_M]));
  return rooms.find((r) => points.some((p) => deep(r, p))) ?? null;
}
