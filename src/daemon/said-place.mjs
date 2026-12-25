// soulsimulation/soulsimulation#9535: where a place said by a side ("2 m left of the bench", `../view/where.mjs`) is on the copy as
// it is: a point for a walk or a carry, and the same place in compass words, for the asker to pass on.

import { boxesOf, turn } from '../carry/carry.mjs';
import { placeWords, pointOfPlace } from '../view/where.mjs';
import { placeOf, spotOf } from './reads.mjs';

const ONE = 2 ** 30, ID = /^[0-9a-f]{32}-\d+$/, isBody = (r) => r?.soul !== undefined;
/** The way a thing's own front looks on the plan, [x, z]: its +z, as the world turns it. */
const frontOf = (rows, r) => { const v = turn(placeOf(rows, r.id).rot, [0, 0, ONE]); return [v[0], v[2]]; };

/** What `words` say, unless a thing here has them for its own name ("East of Eden"): `placeWords`'s, or null. `of` is the id
 *  where the thing is written as an answer writes it (`Bench (<id>)`, `Bench (<id>, 2.3 m NE)`); any other brackets are its name. */
export function saidPlace(words, rows) {
  const p = placeWords(words), low = String(words).trim().toLowerCase();
  if (!p || [...rows.values()].some((r) => String(r.name ?? '').toLowerCase() === low)) return null;
  const shown = /\(([^\s(),]+)(?:, [^()]*)?\)$/.exec(p.of)?.[1];
  return ID.test(shown) ? { ...p, of: shown } : p;
}

/** The id find's answer `a` gives for `words` that are a thing's own whole name: a named place too, which is no thing to walk
 *  to (find gives it no distance), and of which only a side is asked here. Undefined for several, or for a likeness. */
export function byOwnName(a, words) {
  const bare = (s) => String(s ?? '').trim().toLowerCase().replace(/^the\s+/, ''), r = a?.tied ? null : a?.found?.[0];
  return r && ID.test(String(r.id)) && bare(r.name) === bare(words) ? r.id : undefined;
}

/** For a named place inside a building (`within`), the room of its storey nearest it, where a walk that names the place itself
 *  ends on the floor below; null for anything else. */
function roomBy(rows, r, [x, , z]) {
  const at = (n) => spotOf(rows, n.id), on = (n) => { const f = rows.get(n.parent); return r.within && /:room\b/.test(n.kind) && f?.parent === r.within.in && f.level === r.within.level && at(n); };
  return [...rows.values()].filter(on).map((n) => ({ n, d: Math.hypot(at(n)[0] - x, at(n)[2] - z) })).sort((a, b) => a.d - b.d)[0]?.n ?? null;
}

/**
 * The point `p` (`saidPlace`'s) is, by the thing's row `r` (null for `me`): `{ point: [x, z] µm, place }`, or a refusal
 * `{ code, detail }`. The thing's size and front are its boxes', as the world reads them: one with none, or the same
 * turned a quarter, has no front of its own, and no Soul has: its record does not say which way it stands (`where.mjs`).
 */
export function pointSaid(p, r, { rows, kinds, me }) {
  const m = (v) => v / 1e6, mine = me && rows.get(me.id) ? placeOf(rows, me.id) : null, of = r ?? me;
  if (!mine) return { code: 'place-no-body', detail: 'this Soul\'s body is not in the copy yet: look first' };
  const spot = r ? spotOf(rows, r.id) : mine.pos;
  if (!spot) return { code: 'place-unseen', detail: `your copy does not say where ${of.name} (${of.id}) is` };
  // a point names no floor: the world takes the one there nearest the Soul's own level (its `level_under`)
  const floor = (x) => (x?.within ? x.within.level ?? floor(me) : x?.level ?? 0), named = (n) => (n ? `on floor ${n}` : 'on the ground floor');
  if (r && floor(r) !== floor(me)) { const room = roomBy(rows, r, spot); return { code: 'place-other-floor', detail: `${of.name} (${of.id}) is ${named(floor(r))} and you are ${named(floor(me))}: go ${room ? 'to that floor' : 'to it'} first (walk ${room?.id ?? of.id}), then say the place again` }; }
  const entry = kinds[r?.entry ?? r?.kind], boxes = r && !isBody(r) ? boxesOf(placeOf(rows, r.id), Array.isArray(r.solids) ? { geometry: { solids_mm: r.solids } } : entry) : [];
  const corners = boxes.flatMap((b) => [-1, 1].flatMap((i) => [-1, 1].map((k) => { const q = b.inv, v = turn([q[0], -q[1], -q[2], -q[3]], [i * b.half[0], 0, k * b.half[1]]); return [m(b.c[0] + v[0]), m(b.c[1] + v[2])]; })));
  const own = boxes.some((b) => Math.hypot(b.c[0] - spot[0], b.c[1] - spot[2]) > 1000 || Math.abs(b.half[0] - b.half[1]) > 1000);
  const at = pointOfPlace({ ...p, of: r ? 'it' : 'me' }, { at: [m(spot[0]), m(spot[2])], edge: spot.ring ? spot.ring.map(([x, z]) => [m(x), m(z)]) : corners, front: own ? frontOf(rows, r) : null, me: [m(mine.pos[0]), m(mine.pos[2])] });
  if (!at) return { code: 'place-no-side', detail: `which side that is can't be told ${r ? 'from where you stand' : 'of yourself'}: say N, E, S or W${r ? ` of ${of.name}` : ''}` };
  return { point: at.point.map((v) => Math.round(v * 1e6)), place: `${at.said} of ${r ? `${of.name} (${of.id})` : 'where you stood'}` };
}
