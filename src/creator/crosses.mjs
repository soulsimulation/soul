// soulsimulation/soulsimulation#11484: what a large thing put on the open ground stands across that the world does not
// refuse. Nothing here judges: the world does that, and refuses a solid through another's, a Soul shut in or stood on, and a
// seat nobody could reach any more. But a path, a road and water have no solids, and the ground before a door is only
// ground, so a house across a path is made without a word. Nor have the trees of a wood, which a page scatters over its
// outline. The answer says it, with the nearest ground that is clear.
//
// It is read from the thing's own shape and from what the copy says is drawn or walked there, and from no list of kinds.

import { commandPrefix } from '../cli/help-text.mjs';
import { withPathsLeft } from './left-paths.mjs';
import { boxesOf, rows, yawQ } from './under-ground.mjs';
import { shareOf, TREES_APART_M } from './open-ground.mjs';
import { CROWN_M, filled, freeAt, freeSpots, inside } from './plan-geometry.mjs';
import { freeOf, GATHER_M, overlap, STAND_KEEP_M, standsOf } from './space.mjs';

/** A thing under this size, m, is told nothing: a lamp or a bench at a path's edge is meant so. */
export const LARGE_M = 3;
/** What is no higher than this is stepped over (fallen leaves, a puddle), and what begins as high as this is walked under, mm. */
const LOW_MM = 150, OVER_MM = 2200;
/** How far in from a house's outer walls a way is under it, m: less is one along its side. */
export const UNDER_M = 0.3;
/** The most things an answer names; past them the rest are counted, and nothing more is worked out for them. */
export const NAMED_MOST = 8;
/** A wood is told from this many of its trees on, by how close they stand, where the thing is and a crown's reach round it. */
const A_TREE = 0.5;
const F = { OUTLINE: 11, SOLIDS: 12, LINE: 16, SCALE: 23 }, Q = 2 ** 30;

/** The plans of the boxes a Soul would walk against, `[[x, z] m of each corner]`, by `on(x, z)` from the thing's own frame, mm. */
export function plansOf(entry, own, size, on) {
  const solids = rows(own).length || rows(entry?.geometry?.solids_mm).length;
  // `boxesOf` gives the bounds beside the solids; they are its shape only where it has none
  const all = boxesOf(solids ? { geometry: { solids_mm: entry?.geometry?.solids_mm } } : entry, own, size);
  return all.filter((b) => b[6] > LOW_MM && b[5] < OVER_MM).map(([cx, cz, hx, hz, yaw]) => {
    const [w, , y] = yawQ(yaw), co = w * w - y * y, si = 2 * w * y;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => on(cx + u * hx * co + k * hz * si, cz - u * hx * si + k * hz * co));
  });
}
const spanOf = (plans, k) => { const v = plans.flat().map((p) => p[k]); return [Math.min(...v), Math.max(...v)]; };

/** What fills the ground round `[x, z]`, m, with `others` (paths, water, doorways) and without `mine`; and where a Soul stands to use
 *  what is there, for the world refuses what would cover that. */
function roundOf(plan, entryOf, at, others, mine = new Set()) {
  const here = plan.gather(at.map((v) => v.toFixed(3)).join(','), GATHER_M);
  const stands = here.things.filter((t) => !t.soul && !mine.has(String(t.id))).flatMap((t) => { const e = entryOf(plan.planOf(t.id)?.kind); return standsOf(e).map((st) => ({ id: t.id, name: t.name, at: plan.standAt(t.id, e, st) })); });
  const kept = stands.map(({ at: [x, z], ...st }) => ({ ...st, poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => [x + u * STAND_KEEP_M, z + k * STAND_KEEP_M]) }));
  return { ...here, fills: [...here.fills.filter((f) => !mine.has(String(f.id))), ...others, ...kept] };
}

/** The nearest clear ground outside for a thing with the record `entry` that stands at `[x, y, z]`, mm, in `parent`, a room or a floor:
 *  `{ at: [x, z], distance }`, m, however it is turned (`scale`: its size, 1e6 as made); null for none near, or a thing with no shape. `open(x, z)`, mm: whether only
 *  the ground lies there, for a floor beside its rooms fills nothing on the plan. */
export function clearOutside(entry, parent, at, { plan, entryOf, open, scale = 1e6 }) {
  const reach = (scale / 1e6) * Math.max(0, ...boxesOf(entry).map(([cx, cz, hx, hz]) => Math.hypot(cx, cz) + Math.hypot(hx, hz)));
  if (!reach) return null;
  const from = plan.pointOf(parent, at), wide = [reach / 500, reach / 500], input = roundOf(plan, entryOf, from, [...plan.ways(), ...plan.waters(), ...plan.doorways()]);
  for (const s of freeSpots(input, wide)) if (open(s.p[0] * 1000, s.p[1] * 1000)) return { at: s.p, distance: Math.round(s.d * 10) / 10 };
  return null;
}

/**
 * `{ things, more }` for the operations `ops` (as `underGround` takes them, positions in µm): `things`, each large one
 * that stands across something, `{ name | id, over: [{ id, name, what }], nearest: { at: [x, z], distance } | null }`;
 * `what` is `path`, `water`, `doorway` or `trees` (with `about` how many: a page lets none stand in a solid, but in a room, in a
 * ring of walls and with its crown), `nearest` the clear spot for its plan as it is turned, by the copy (the world
 * is not asked), null for none near. `space()` is the copy's plan (`copySpace`), asked for once and only when something
 * large is put on the ground. `refused`: the world would not have the edit, so each large thing is told, across something or
 * not, for its clear spot. Left out, as meant to be there: land and what is laid as a place (a hill, a bridge, a pier),
 * what carries Souls about (a boat, a wagon), what goes about by itself (it has no box: it stands in nobody's way), and what is
 * drawn along a line.
 *
 * `cut`: of those, each house (it has storeys) that would stand on a way people walk through, `{ name | id, ways: [{ id, name }], nearest }`: the
 * way goes on beyond it, or two or more meet under it. One way that only ends there leads to it, and one of `leads` (ids) led to it before (`pathsTo`).
 */
export function crosses(ops, { ground, entryOf, rowOf, space, refused = false, leads = [] }) {
  const out = { things: [], more: 0, cut: [] };
  let plan, over, woods;
  for (const o of ops) {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || (o.slot !== undefined && o.slot !== null)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields };
    if (!was || !ground || String((o.op === 'move' && o.in) || was.parent) !== String(ground)) continue;
    const entry = entryOf(was.kind), fields = was.fields ?? {};
    if (!entry || entry.owner === 'place' || entry.vehicle || entry.roams || entry.card?.category === 'getting_around' || rows(fields[F.OUTLINE]).length || rows(fields[F.LINE]).length) continue;
    const q = Array.isArray(o.orientation) && (o.yaw === undefined || o.yaw === null) ? o.orientation.map((c) => Number(c) / Q) : o.yaw === undefined || o.yaw === null ? was.rot ?? [1, 0, 0, 0] : yawQ(o.yaw);
    const co = q[0] * q[0] - q[2] * q[2], si = 2 * q[0] * q[2], size = Number(fields[F.SCALE] ?? 1e6) / 1e6, at = o.at.map((v) => Number(v) / 1000);
    const local = plansOf(entry, fields[F.SOLIDS], size, (x, z) => [at[0] + x * co + z * si, at[2] + z * co - x * si]);
    if (!local.length) continue;
    const span2 = [0, 1].map((k) => { const [a, b] = spanOf(local, k); return (b - a) / 1000; });
    if (Math.max(...span2) < LARGE_M) continue;
    plan ??= space();
    woods ??= plan.woods().filter((w) => w.plants.apart >= TREES_APART_M);
    over ??= [...plan.ways().map((w) => ({ ...w, what: 'path' })), ...plan.waters().map((w) => ({ ...w, what: 'water' })), ...plan.doorways().map((w) => ({ ...w, what: 'doorway' }))];
    const boxes = local.map((b) => b.map(([x, z]) => plan.pointOf(ground, [x, 0, z]))), hit = new Map();
    const mine = o.op === 'move' ? new Set([String(o.node), ...plan.within(String(o.node))]) : new Set(), others = over.filter((w) => !mine.has(w.id));
    for (const w of others) if (!hit.has(w.id) && boxes.some((b) => overlap(b, w.poly))) hit.set(w.id, { id: w.id, name: w.name, what: w.what });
    // trees by the plan as it is turned, a crown's reach wider: the ground `reshape --without` cuts out, so that nothing is said after it
    const own = plan.pointOf(ground, [at[0], 0, at[2]]), span = [0, 1].map((k) => spanOf(boxes.map((b) => b.map(([x, z]) => [(x - own[0]) * co - (z - own[1]) * si, (x - own[0]) * si + (z - own[1]) * co])), k));
    const round = span.map(([a, b]) => b - a + 2 * CROWN_M), mid = span.map(([a, b]) => (a + b) / 2), there = ([x, z]) => [own[0] + x * co + z * si, own[1] + z * co - x * si];
    const trees = woods.map((w) => ({ id: w.id, name: w.name, what: 'trees', about: shareOf(mid, round, (p) => inside(w.poly, there(p))) * round[0] * round[1] * w.plants.density })).filter((w) => w.about >= A_TREE);
    const under = entry.building?.floors?.length || entry.building?.rooms?.length || [...mine].some((id) => /:floor(@|$)/.test(String(plan.planOf(id)?.kind))) ? cutBy(span, there, others.filter((w) => hit.has(w.id) && w.ends && !leads.includes(w.id)), (p) => [(p[0] - own[0]) * co - (p[1] - own[1]) * si, (p[0] - own[0]) * si + (p[1] - own[1]) * co]) : [];
    if (!hit.size && !trees.length && !refused) continue;
    const which = o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 };
    if (out.things.length >= NAMED_MOST) { out.more++; if (under.length) out.cut.push({ ...which, ways: under }); continue; }
    // the clear spot is one for the middle of its plan; the thing's own point may lie beside that
    const middle = [0, 1].map((k) => { const [a, b] = spanOf(boxes, k); return (a + b) / 2; }), wide = [0, 1].map((k) => { const [a, b] = spanOf(boxes, k); return Math.max(0.1, b - a); });
    const input = roundOf(plan, entryOf, middle, others, mine), grown = { fills: woods, rooms: [] }, reach = wide.map((v) => v + 2 * CROWN_M);
    let best; // ground a crown's reach off every wood, else any that is clear, where trees are not all there is to it
    for (const s of freeSpots({ ...input, fills: [...input.fills, ...woods] }, wide)) if (!filled(grown, s.p, reach)) { best = s; break; }
    const spot = best || (!hit.size && !refused) ? freeAt(input, wide, undefined, best) : freeOf(input, wide);
    out.things.push({
      ...which, over: [...hit.values(), ...trees.map((w) => ({ ...w, about: Math.max(1, Math.round(w.about)) }))],
      nearest: spot.at ? { at: spot.at.map((v, k) => Math.round((v + own[k] - middle[k]) * 100) / 100), distance: spot.distance } : null,
    });
    if (under.length) out.cut.push({ ...which, ways: under, nearest: out.things.at(-1).nearest });
  }
  return out;
}

/** Which of `ways` (`ways()` of the copy's plan) are cut by a house whose plan is `span` in its own frame, m (`there` and `own`: from it and into it). */
function cutBy(span, there, ways, own) {
  const [[x0, x1], [z0, z1]] = span.map(([a, b]) => [a + UNDER_M, b - UNDER_M]);
  if (x1 <= x0 || z1 <= z0) return [];
  const plan = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(there), on = new Map(), ending = (w) => w.ends.some((p) => { const [x, z] = own(p), h = w.half; return x > x0 - h && x < x1 + h && z > z0 - h && z < z1 + h; });
  for (const w of ways) if (!on.has(w.id) && overlap(plan, w.poly)) on.set(w.id, w);
  const all = [...on.values()], through = all.filter((w) => !ending(w));
  return (through.length || all.length > 1 ? all : []).map(({ id, name }) => ({ id, name }));
}

/** An answer whose edit put large things across something (`crosses`, each placed one by its new id now), with the words: each
 *  row's `fix`, the command that stands it on the nearest clear ground, a wood's own `fix`, which takes its trees away there,
 *  and one `warning`, as `withUnderGround` has them. */
export function withCrosses(given, creator) {
  const answer = withPathsLeft(given, creator), all = answer?.crosses;
  if (!Array.isArray(all) || !all.length) return answer;
  const god = (words) => `${commandPrefix()} god ${words}${creator ? ` --creator ${creator}` : ''}`;
  const said = all.map(({ name: _, ...r }) => (r.id === undefined ? r : {
    ...r, over: r.over.map((w) => (w.what === 'trees' ? { ...w, fix: god(`reshape ${w.id} --without ${r.id}`) } : w)),
    ...(r.nearest ? { fix: god(`move ${r.id} --at ${r.nearest.at.join(',')}`) } : {}),
  }));
  const called = (w) => (w.name ? `${w.name} (${w.id})` : w.id), some = (list, words) => list.slice(0, 3).map(words).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  const [first] = said, more = answer.crosses_more ?? 0, laid = first.over.filter((w) => w.what !== 'trees'), trees = first.over.filter((w) => w.what === 'trees');
  const across = [
    ...(laid.length ? [`across ${some(laid, (w) => `${w.what === 'doorway' ? 'the doorway of' : w.what === 'water' ? 'the water' : 'the path'} ${called(w)}`)}, which the world allows`] : []),
    ...(trees.length ? [`among the trees of ${some(trees, called)}, which may reach into it${trees[0].fix ? `: \`${trees[0].fix}\` takes ${trees.length > 1 ? 'the first one\'s away there, and the `fix` of each other wood in `over` its own' : 'them away there'}, and the others there may stand elsewhere afterwards` : ''}`] : []),
  ].join(', and ');
  const clear = first.nearest ? `if it isn't meant to, clear ground is ${first.nearest.distance} m away: ${first.fix ? `\`${first.fix}\`` : `--at ${first.nearest.at.join(',')}`}` : 'no clear ground for it is near';
  const warning = `${said.length + more === 1 ? 'it stands' : `${said.length + more} large things stand across something, the first`} ${across}; ${clear}`;
  return { ...answer, crosses: said, warning: [answer.warning, warning].filter(Boolean).join('. ') };
}

/** What the world refuses for where a thing stands, saying at most a spot within a few metres and for a seat's way none. */
export const WHERE_REFUSED = new Set(['edit.free-place-blocked', 'edit.overlaps-thing', 'edit.place-in-passage']);
/** A refusal of one large thing (`found`, `crosses` with `refused`), its text with the nearest clear ground when the world named no spot. */
export function withClearGround(answer, found) {
  const near = found?.things.length === 1 && !found.more ? found.things[0].nearest : null;
  if (!near || !near.distance || !WHERE_REFUSED.has(answer?.code) || /free spot[^;]*: \(/.test(String(answer.detail))) return answer;
  return { ...answer, detail: `${answer.detail ? `${answer.detail}; ` : ''}clear ground for it is ${near.distance} m away: --at ${near.at.join(',')}` };
}
