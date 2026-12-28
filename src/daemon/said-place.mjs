// soulsimulation/soulsimulation#9535: where a place said by a side ("2 m left of the bench", `../view/where.mjs`) is on the copy as
// it is: a point for a walk or a carry, and the same place in compass words, for the asker to pass on.

import { inRing } from '../brief/inside.mjs';
import { onOutline } from '../brief/laid.mjs';
import { boxesOf, turn } from '../carry/carry.mjs';
import { boundTo } from '../find/said-id.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { placeWords, pointOfPlace } from '../view/where.mjs';
import { placeOf, spotOf } from './reads.mjs';

const ONE = 2 ** 30, ID = /^[0-9a-f]{32}-\d+$/, isBody = (r) => r?.soul !== undefined;
/** The way a thing's own front looks on the plan, [x, z]: its +z, as the world turns it. */
const frontOf = (rows, r) => { const v = turn(placeOf(rows, r.id).rot, [0, 0, ONE]); return [v[0], v[2]]; };

/** The way body `r` faces in its own pose's axes: its +x, or in a slot of a thing (a seat, a bed, a lectern) the thing's +z
 *  turned by the slot's own yaw (the world's `slot_front`). */
function ownFront(rows, r, kinds) {
  const up = r.slot != null ? rows.get(r.parent) : null, entry = kinds[up?.entry ?? up?.kind], own = up?.slots?.find((s) => Number(s[0]) === r.slot);
  if (!up) return [ONE, 0, 0];
  const yaw = ((own ? own[4] ?? 0 : (Object.values(entry?.slots ?? {})[r.slot - 1]?.yaw_mdeg ?? 0) + (onOutline(up, entry)?.turned ? 90_000 : 0)) / 180_000) * Math.PI;
  return [Math.round(Math.sin(yaw) * ONE), 0, Math.round(Math.cos(yaw) * ONE)];
}
/** The way a body is seen to face, [x, z]: where it goes while it walks, else as it stands or sits, as the world has it. */
const aheadOf = (rows, r, kinds) => { const v = r.pace ? turn(placeOf(rows, r.parent)?.rot ?? [ONE, 0, 0, 0], r.pace) : turn(placeOf(rows, r.id).rot, ownFront(rows, r, kinds)); return Math.hypot(v[0], v[2]) > 0 ? [v[0], v[2]] : null; };

/** What `words` say, unless a thing here has them for its own name ("East of Eden"): `placeWords`'s, or null. `of` is the id
 *  where the thing is written as an answer writes it (`bench (<id>)`, `"old bench" (<id>, 2.3 m NE)`); any other brackets are its name. */
export function saidPlace(words, rows) {
  const p = placeWords(words), low = String(words).trim().toLowerCase();
  if (!p || [...rows.values()].some((r) => String(r.name ?? '').toLowerCase() === low)) return null;
  const it = boundTo(p.of, rows);
  return it?.row && !it.of ? { ...p, of: it.row.id } : p;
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
/** What a walk that way keeps from a raised floor's edge, µm. */
const CLEAR = 400_000;
const floorUnder = (rows, r) => { let at = r; for (let n = 0; at && n < 64 && !/:floor$/.test(String(at.kind)); n++) at = rows.get(at.parent); return at ?? null; };
/** The heights a floor or deck is walked at, µm, each with its outline on the plan. */
const topsOf = (rows, f) => { const { pos, rot } = placeOf(rows, f.id); return (f.surfaces ?? []).map(([y, ring]) => ({ on: f.id, y: pos[1] + y * 1000, ring: ring.map(([x, z]) => { const v = turn(rot, [x * 1000, 0, z * 1000]); return [v[0] + pos[0], v[2] + pos[2]]; }) })); };
/** Every top there is at the plan's [x, z] µm. */
const topsAt = (rows, [x, z]) => [...rows.values()].filter((f) => /:floor$/.test(String(f.kind))).flatMap((f) => topsOf(rows, f)).filter((t) => inRing(t.ring, x, z));
/** What row `r` stands on (a floor's or deck's id, null for the open ground), that level's height (the top under it, else its own),
 *  and the height `base` its house or deck stands at. One in no floor of the tree is on the top it stands at, if any; one that
 *  hangs past its own floor's edge is over the next top below. */
function levelOf(rows, r) {
  const y = (x) => placeOf(rows, x.id).pos[1], own = y(r), spot = spotOf(rows, r.id) ?? placeOf(rows, r.id).pos, at = [spot[0], spot[2]], under = (tops, most = Infinity) => tops.filter((t) => t.y <= own + 300_000 && t.y >= own - most).sort((a, b) => b.y - a.y)[0];
  let f = floorUnder(rows, r), tops = f ? topsOf(rows, f) : [], on = under(tops);
  if (!f || (tops.length && !tops.some((t) => inRing(t.ring, ...at)))) { const next = under(topsAt(rows, at), f ? Infinity : 300_000); if (next) { on = next; f = rows.get(next.on); tops = [next]; } }
  let top = f && f.id === on?.on ? f : r; for (let up = rows.get(top.parent), n = 0; up && !/:ground$/.test(String(up.kind)) && n < 64; up = rows.get(up.parent), n++) top = up;
  return { on: f?.id ?? null, y: on ? on.y : tops.length ? Math.min(...tops.map((t) => t.y)) : own, base: tops.length ? y(top) : null };
}
/** Why a walk from `mine` to the bare `point` [x, z] µm may end on another level than `its` (both `levelOf`'s): 'edge', where its
 *  raised floor does not reach that far, 'level', where another is nearer the walker's height, or null. */
function missed(rows, mine, its, [x, z]) {
  const there = topsAt(rows, [x, z]), gap = Math.abs(its.y - mine.y), apart = (t) => Math.abs(t.y - its.y) > APART;
  if (its.base !== null && Math.abs(its.y - its.base) > APART && there.every(apart)) return 'edge';
  return (gap > APART && its.on !== null && its.on !== mine.on) || there.some((t) => apart(t) && Math.abs(t.y - mine.y) < gap) ? 'level' : null;
}

/**
 * The point `p` (`saidPlace`'s) is, by the thing's row `r` (null for `me`): `{ point: [x, z] µm, place }`, or a refusal
 * `{ code, detail }`. The thing's size and front are its boxes', as the world reads them: one with none, or the same
 * turned a quarter, has no front of its own, and no other Soul has: beside one it is the side toward this Soul.
 */
export function pointSaid(p, r, { rows, kinds, me }) {
  const m = (v) => v / 1e6, mine = me && rows.get(me.id) ? placeOf(rows, me.id) : null, of = r ?? me;
  if (!mine) return { code: 'place-no-body', detail: 'this Soul\'s body is not in the copy yet: look first' };
  const spot = r ? spotOf(rows, r.id) : mine.pos;
  if (!spot) return { code: 'place-unseen', detail: `your copy does not say where ${nameSaid(of.name, of.id)} (${of.id}) is` };
  const entry = kinds[r?.entry ?? r?.kind], boxes = r && !isBody(r) ? boxesOf(placeOf(rows, r.id), Array.isArray(r.solids) ? { geometry: { solids_mm: r.solids } } : entry) : [];
  const corners = boxes.flatMap((b) => [-1, 1].flatMap((i) => [-1, 1].map((k) => { const q = b.inv, v = turn([q[0], -q[1], -q[2], -q[3]], [i * b.half[0], 0, k * b.half[1]]); return [m(b.c[0] + v[0]), m(b.c[1] + v[2])]; })));
  const own = boxes.some((b) => Math.hypot(b.c[0] - spot[0], b.c[1] - spot[2]) > 1000 || Math.abs(b.half[0] - b.half[1]) > 1000);
  const at = pointOfPlace({ ...p, of: r ? 'it' : 'me' }, { at: [m(spot[0]), m(spot[2])], edge: spot.ring ? spot.ring.map(([x, z]) => [m(x), m(z)]) : corners, front: r ? (own ? frontOf(rows, r) : null) : aheadOf(rows, rows.get(me.id), kinds), me: [m(mine.pos[0]), m(mine.pos[2])] });
  if (!at) return { code: 'place-no-side', detail: `which side that is can't be told from where you stand: say N, E, S or W${r ? ` of ${nameSaid(of.name, of.id)}` : ''}` };
  const point = at.point.map((v) => Math.round(v * 1e6)), room = r ? roomBy(rows, r, spot) : null;
  if (r) {
    const num = (x) => { const n = floorUnder(rows, x)?.level; return Number.isFinite(n) ? n : 0; }, named = (n) => (n ? `on floor ${n}` : 'on the ground floor'), body = rows.get(me.id);
    const its = levelOf(rows, room ?? r), own = { ...levelOf(rows, body), y: mine.pos[1] }, there = r.within ? r.within.level ?? num(body) : num(r), here = num(body);
    const why = r.within && !room ? there !== here && 'level' : missed(rows, own, its, point);
    if (why === 'edge') return { code: 'place-off-floor', detail: `${at.said} of ${nameSaid(of.name, of.id)} (${of.id}) is off the edge of the floor it stands on: say a place on that floor` };
    if (why) {
      const far = Math.abs(its.y - own.y) / 1e6, how = there === here ? `${Math.round(far * 10) / 10} m ${its.y > own.y ? 'higher' : 'lower'} than you` : `${named(there)} and you are ${named(here)}`;
      return { code: 'place-other-floor', detail: `${nameSaid(of.name, of.id)} (${of.id}) is ${how}: go ${room ? 'to that floor' : 'to it'} first (walk ${room?.id ?? of.id}), then say the place again` };
    }
  }
  if (!r) {
    // Off the raised floor the Soul itself stands on a walk ends on the ground under it: how far that way the floor goes
    const own = levelOf(rows, rows.get(me.id)), off = [point[0] - mine.pos[0], point[1] - mine.pos[2]], far = Math.hypot(...off), on = (d) => missed(rows, own, own, [0, 1].map((k) => mine.pos[k * 2] + off[k] * d / far)) !== 'edge';
    if (far && !on(far)) {
      let d = 0; for (const step of [500_000, 100_000, 10_000]) while (on(d + step)) d += step;
      const most = Math.round((d - CLEAR) / 1e5) / 10;
      return { code: 'place-off-floor', detail: `${at.said} of where you stand is off the edge of the floor you stand on: ${most > 0 ? `at most ${most} m that way` : 'the edge is right there: say another side'}` };
    }
  }
  return { point, place: `${at.said} of ${r ? `${nameSaid(of.name, of.id)} (${of.id})` : 'where you stood'}` };
}
