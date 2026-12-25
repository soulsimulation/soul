// soulsimulation/soulsimulation#9535: where a place said by a side ("2 m left of the bench", `../view/where.mjs`) is on the copy as
// it is: a point for a walk or a carry, and the same place in compass words, for the asker to pass on.

import { inRing } from '../brief/inside.mjs';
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

// A point names no height. Of the ground, floors and decks at it the world takes the one nearest the walker's own height (its
// `level_under`), so a place beside a thing is reached by a point only where the thing's own level is that one.
/** Two levels this far apart are never one step, µm: under half a storey, over a table or a raised floor. */
const APART = 1_200_000;
const floorUnder = (rows, r) => { let at = r; for (let n = 0; at && n < 64 && !/:floor$/.test(String(at.kind)); n++) at = rows.get(at.parent); return at ?? null; };
/** The heights a floor or deck is walked at, µm, each with its outline on the plan. */
const topsOf = (rows, f) => { const { pos, rot } = placeOf(rows, f.id); return (f.surfaces ?? []).map(([y, ring]) => ({ on: f.id, y: pos[1] + y * 1000, ring: ring.map(([x, z]) => { const v = turn(rot, [x * 1000, 0, z * 1000]); return [v[0] + pos[0], v[2] + pos[2]]; }) })); };
/** What row `r` stands on (a floor's or deck's id, null for the open ground) and that level's height: the top under it, else its own. */
function levelOf(rows, r) {
  const f = floorUnder(rows, r), own = placeOf(rows, r.id).pos[1], tops = f ? topsOf(rows, f).map((t) => t.y) : [], under = tops.filter((y) => y <= own + 300_000);
  return { on: f?.id ?? null, y: under.length ? Math.max(...under) : tops.length ? Math.min(...tops) : own };
}
/** Whether a walk from `mine` (`{ on, y }`) to the bare `point` [x, z] µm may end on another level than `its`. */
function otherLevel(rows, mine, its, [x, z]) {
  const gap = Math.abs(its.y - mine.y);
  if (gap > APART && its.on !== null && its.on !== mine.on) return true;
  return [...rows.values()].some((f) => /:floor$/.test(String(f.kind)) && f.id !== its.on && topsOf(rows, f).some((t) => Math.abs(t.y - its.y) > APART && Math.abs(t.y - mine.y) < gap && inRing(t.ring, x, z)));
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
  const entry = kinds[r?.entry ?? r?.kind], boxes = r && !isBody(r) ? boxesOf(placeOf(rows, r.id), Array.isArray(r.solids) ? { geometry: { solids_mm: r.solids } } : entry) : [];
  const corners = boxes.flatMap((b) => [-1, 1].flatMap((i) => [-1, 1].map((k) => { const q = b.inv, v = turn([q[0], -q[1], -q[2], -q[3]], [i * b.half[0], 0, k * b.half[1]]); return [m(b.c[0] + v[0]), m(b.c[1] + v[2])]; })));
  const own = boxes.some((b) => Math.hypot(b.c[0] - spot[0], b.c[1] - spot[2]) > 1000 || Math.abs(b.half[0] - b.half[1]) > 1000);
  const at = pointOfPlace({ ...p, of: r ? 'it' : 'me' }, { at: [m(spot[0]), m(spot[2])], edge: spot.ring ? spot.ring.map(([x, z]) => [m(x), m(z)]) : corners, front: own ? frontOf(rows, r) : null, me: [m(mine.pos[0]), m(mine.pos[2])] });
  if (!at) return { code: 'place-no-side', detail: `which side that is can't be told ${r ? 'from where you stand' : 'of yourself'}: say N, E, S or W${r ? ` of ${of.name}` : ''}` };
  const point = at.point.map((v) => Math.round(v * 1e6)), room = r ? roomBy(rows, r, spot) : null;
  if (r) {
    const num = (x) => { const n = floorUnder(rows, x)?.level; return Number.isFinite(n) ? n : 0; }, named = (n) => (n ? `on floor ${n}` : 'on the ground floor'), body = rows.get(me.id);
    const its = levelOf(rows, room ?? r), own = { ...levelOf(rows, body), y: mine.pos[1] }, there = r.within ? r.within.level ?? num(body) : num(r), here = num(body);
    if (r.within && !room ? there !== here : otherLevel(rows, own, its, point)) {
      const far = Math.abs(its.y - own.y) / 1e6, how = there === here ? `${Math.round(far * 10) / 10} m ${its.y > own.y ? 'higher' : 'lower'} than you` : `${named(there)} and you are ${named(here)}`;
      return { code: 'place-other-floor', detail: `${of.name} (${of.id}) is ${how}: go ${room ? 'to that floor' : 'to it'} first (walk ${room?.id ?? of.id}), then say the place again` };
    }
  }
  return { point, place: `${at.said} of ${r ? `${of.name} (${of.id})` : 'where you stood'}` };
}
