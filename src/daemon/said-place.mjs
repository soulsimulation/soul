// soulsimulation/soulsimulation#9535: where a place said by a side ("2 m left of the bench", `../view/where.mjs`) is on the copy as
// it is: a point for a walk or a carry, and the same place in compass words, for the asker to pass on.

import { boxesOf, turn } from '../carry/carry.mjs';
import { metresText, placeWords, pointOfPlace } from '../view/where.mjs';
import { placeOf, spotOf } from './reads.mjs';

const ONE = 2 ** 30, isBody = (r) => r?.soul !== undefined;
/** The way a row's own front looks on the plan, [x, z]: a body's its +x, a thing's its +z, as the world turns them. */
const frontOf = (rows, r) => { const f = placeOf(rows, r.id), v = f && turn(f.rot, isBody(r) ? [ONE, 0, 0] : [0, 0, ONE]); return v ? [v[0], v[2]] : null; };
/** The way this Soul faces, as a compass word's step; null when its body is not in the copy. */
export const faceOf = (rows, me) => (rows.get(me?.id) ? frontOf(rows, me) : null);

/** What `words` say, unless a thing here has them for its own name ("East of Eden"): `placeWords`'s, or null. */
export function saidPlace(words, rows) {
  const p = placeWords(words), low = String(words).trim().toLowerCase();
  return p && ![...rows.values()].some((r) => String(r.name ?? '').toLowerCase() === low) ? p : null;
}

/**
 * The point `p` (`saidPlace`'s) is, by the thing's row `r` (null for `me`): `{ point: [x, z] µm, place }`, or a refusal
 * `{ code, detail }`. The thing's size and front are its boxes', as the world reads them: one with none, or the same
 * turned a quarter, has no front of its own.
 */
export function pointSaid(p, r, { rows, kinds, me }) {
  const m = (v) => v / 1e6, mine = me && rows.get(me.id) ? placeOf(rows, me.id) : null, of = r ?? me;
  if (!mine) return { code: 'place-no-body', detail: 'this Soul\'s body is not in the copy yet: look first' };
  const spot = r ? spotOf(rows, r.id) : mine.pos;
  if (!spot) return { code: 'place-unseen', detail: `your copy does not say where ${of.name} (${of.id}) is` };
  const entry = kinds[r?.entry ?? r?.kind], boxes = r && !isBody(r) ? boxesOf(placeOf(rows, r.id), Array.isArray(r.solids) ? { geometry: { solids_mm: r.solids } } : entry) : [];
  const corners = boxes.flatMap((b) => [-1, 1].flatMap((i) => [-1, 1].map((k) => { const q = b.inv, v = turn([q[0], -q[1], -q[2], -q[3]], [i * b.half[0], 0, k * b.half[1]]); return [m(b.c[0] + v[0]), m(b.c[1] + v[2])]; })));
  const own = isBody(r) || boxes.some((b) => Math.hypot(b.c[0] - spot[0], b.c[1] - spot[2]) > 1000 || Math.abs(b.half[0] - b.half[1]) > 1000);
  const at = pointOfPlace({ ...p, of: r ? 'it' : 'me' }, { at: [m(spot[0]), m(spot[2])], edge: spot.ring ? spot.ring.map(([x, z]) => [m(x), m(z)]) : corners, front: r && own ? frontOf(rows, r) : null, me: [m(mine.pos[0]), m(mine.pos[2])], face: faceOf(rows, me) });
  if (!at) return { code: 'place-no-side', detail: `which side that is can't be told from here: say N, E, S or W of ${of.name}` };
  return { point: at.point.map((v) => Math.round(v * 1e6)), place: `${metresText(at.by, at.dir)} of ${r ? `${of.name} (${of.id})` : 'where you stood'}` };
}
