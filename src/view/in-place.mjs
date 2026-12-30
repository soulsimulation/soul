// #5946: whether a walk to a place left this Soul in it, and, when the place is raised (a deck, an upper floor), its
// way up or why there is none, read from the copy brought current. A walk ends `done` where the world's walk ends it:
// on the open ground under a deck, the nearest ground point is "there" (`away_m` 0), so the receipt says what the
// copy says. In follows the node tree, or a unique room interior on the floor that holds the body.
//
// A way up is a thing beside the place's part (within WAY_M, as `look` measures) that is a stair, a ladder or a ramp
// by its kind or name, or whose kind's entry has a `go_up` form (a flight's: `walk_to` its top). With `go_up` it is
// named as acts to send (`try`); any other is named in `why` (the walk just sent did not climb it), so the agent stops
// trying on foot. Routing a walk up such a stair is the engine's walk, not this.
import { bodyOf, strictRoomOnFloor } from '../brief/brief.mjs';
import { hasArea, metresFrom, placeOf } from '../daemon/reads.mjs';
import { indoors, stepInside } from '../check/area-named.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { THERE } from './where.mjs';

/** How far from the place's part a way up may stand, metres. */
export const WAY_M = 8;
/** One this near an area is beside it: what is still to go is a step, metres. */
const BESIDE_M = 3;
/** A floor this high over its part's origin or more is raised, mm: above a step (`sim::ground::STEP`, 220 mm). */
const RAISED_MM = 300;
const PLACE = /:(floor|room|ground|place|deck|building)$/;
const WAYLIKE = /stair|ladder|ramp|steps/i;

/** soulsimulation/soulsimulation#11820: the floor one stands on up on the thing whose floors are `floors`, when it has one and that is raised (a
 *  deck, a lookout), else null: a walk to the thing itself ends beneath it, and one to this floor goes up whatever leads there. One with rooms
 *  on it (`kids`, a row's children) is a building's: a walk to that goes in. */
export const topFloor = (floors, kids) => (floors.length === 1 && heightOf(floors[0]) >= RAISED_MM && !kids(floors[0].id).some((r) => /:room$/.test(r.kind)) ? floors[0] : null);

/** A floor row's height over its part's origin, mm: its highest surface, else 0 with level 0 and 1 m a level. */
function heightOf(f) {
  const ys = (f.surfaces ?? []).map((s) => Number(s?.[0])).filter(Number.isFinite);
  return ys.length ? Math.max(...ys) : (Number(f.level) || 0) * 1000;
}

const metresText = (mm) => `${(Math.round(mm / 100) / 10).toFixed(1)} m`;

/**
 * For a walk of body `me` to `id`: `{in_place, try?, why?}`, or null when `id` is no place (a chair, a tree: the
 * walk's `away_m` says all) or the copy holds no body. `kinds` are the held kind entries, by kind.
 */
export function placeCheck(rows, kinds, me, id) {
  const target = rows.get(String(id ?? '')), body = bodyOf(rows, me);
  if (!target || !body) return null;
  const kids = [...rows.values()].filter((r) => r.parent === target.id);
  const floors = /:floor$/.test(target.kind) ? [target] : kids.filter((r) => /:floor$/.test(r.kind));
  const area = hasArea(rows, target);
  if (!PLACE.test(target.kind) && !floors.length && !area) return null;
  // In: the place is the body's node or one above it.
  for (let at = body.parent, n = 0; at && n < 64; at = rows.get(at)?.parent, n++) if (at === target.id) return { in_place: true };
  // soulsimulation/soulsimulation#11421: a standing body and the rooms on its floor are siblings, so the tree alone misses the room.
  if (/:room$/.test(target.kind) && body.parent === target.parent &&
      strictRoomOnFloor(rows, rows.get(body.parent), body) === target) return { in_place: true };
  // Over an area on the ground (a lawn) that is not raised: the body stands on the ground's own node, and on it all the same.
  const over = area ? metresFrom(rows, body.id) : null;
  if (over?.(target) === 0 && over.dir(target) === THERE) return indoors(rows, target) ? null : { in_place: true }; // an office's upper floor: its outline does not say which storey
  const out = { in_place: false };
  // Raised: every floor of it is above a step (a deck at 2 m; not a building whose ground floor is walked into).
  const high = floors.length && floors.every((f) => heightOf(f) >= RAISED_MM) ? Math.min(...floors.map(heightOf)) : null;
  if (high === null) {
    // Beside a wood or a garden: the walk ends at its nearest edge, and may end just outside it. The next act is a point in it.
    const own = area && over(target) <= BESIDE_M && placeOf(rows, body.id), into = own && stepInside(rows, target, [own.pos[0] / 1000, own.pos[2] / 1000]);
    return into ? { ...out, try: `act walk:${into.join(',')}` } : out;
  }
  const part = /:floor$/.test(target.kind) ? rows.get(target.parent) ?? target : target, name = nameSaid(part.name, part.id);
  // Beside it: near the part where the copy places it, or near the body (a walk to it ends beside it); a deck placed
  // by its outline alone sits at its parent's origin, which says nothing of where it is (`reads.mjs` `placeOf`).
  const froms = [placeOf(rows, part.id)?.posed ? metresFrom(rows, part.id) : null, metresFrom(rows, body.id)].filter(Boolean);
  const near = (r) => (r.id === part.id ? 0 : Math.min(Infinity, ...froms.map((f) => f(r) ?? Infinity)));
  const ups = [...rows.values()]
    .filter((r) => !/:(floor|place|body|soul)$/.test(r.kind) && near(r) <= WAY_M)
    .map((r) => ({ r, goUp: Boolean(kinds?.[r.entry ?? r.kind]?.forms?.go_up), m: near(r) }))
    .filter((u) => u.goUp || WAYLIKE.test(`${u.r.kind} ${u.r.name}`))
    .sort((a, b) => b.goUp - a.goUp || a.m - b.m);
  const up = ups[0];
  if (up?.goUp) {
    out.try = `act go_up:${up.r.id}, then act ${target.id}`;
    return out;
  }
  // Walked to by the thing itself: its floor was not asked for yet, so nothing says it cannot be reached.
  const top = /:floor$/.test(target.kind) ? null : topFloor(floors, (of) => [...rows.values()].filter((r) => r.parent === of));
  if (top) return { ...out, try: `act ${top.id}`, why: `${name} is raised (${metresText(high)} up) and you stand on the ground by it: walk to its floor to go up` };
  out.why = up
    ? `${name} is raised (${metresText(high)} up). ${up.r.id === part.id ? `${nameSaid(up.r.name)} (${up.r.id}) is a stair` : `${nameSaid(up.r.name)} (${up.r.id}) stands beside it`}, but the walk did not climb it: no way up on foot is known here`
    : `${name} is raised (${metresText(high)} up) and nothing beside it leads up: there is no way up on foot`;
  return out;
}

/**
 * Where body `me` stands once its walk is done: `{at: [x, height, z], room?}`, metres as `walk:x,z` takes them, and the room by name
 * (soulsimulation/soulsimulation#11831: what was looked for next, of a walk upstairs or through a gate). Null where the copy places it nowhere.
 */
export function standsAt(rows, me) {
  const body = bodyOf(rows, me), p = body && placeOf(rows, body.id);
  if (!p?.posed) return null;
  const on = rows.get(body.parent), room = /:room$/.test(on?.kind) ? on : /:floor$/.test(on?.kind) ? strictRoomOnFloor(rows, on, body) : null;
  return { at: p.pos.map((um) => Math.round(um / 1e5) / 10), ...(room?.name ? { room: nameSaid(room.name) } : {}) };
}

/**
 * For a walk of body `me` to `id`, a thing with an area on the ground (a lawn, a pond): `you stand there`, or `you stand beside it, 2.1 m from
 * its edge`, without "beside it" where the walk ended farther off (`BESIDE_M`: a sea's place starts far from the shore). Null for any other thing (the walk's `away_m` says all), and under a raised one (`placeCheck` says its way up).
 */
export function onOrBeside(rows, me, id) {
  const target = rows.get(String(id ?? '')), body = bodyOf(rows, me);
  if (!target || !body || target.id === body.id || !hasArea(rows, target)) return null;
  const from = metresFrom(rows, body.id), m = from?.(target);
  if (from?.dir(target) === THERE) return indoors(rows, target) ? null : 'you stand there';
  return m > 0 && !/^(up|down)$/.test(from.dir(target)) ? `you stand ${m <= BESIDE_M ? 'beside it, ' : ''}${Math.max(0.1, Math.round(m * 10) / 10).toFixed(1)} m from its edge` : null;
}
