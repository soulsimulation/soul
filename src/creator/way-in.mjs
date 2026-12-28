// soulsimulation/soulsimulation#11591: a house put on ground that falls under it. Its floor is level, 0.1 m over the ground at its middle,
// and a body steps 0.22 m at most: where the ground at a door lies lower than that under the floor, nobody walks in there.
// The edit is made all the same, and its answer says so when no door is left, with the nearest place where one walks in.
//
// Read from the kind's own record (its doors and archways to the outside, its floors, a porch among them) and the ground's heights, and
// from no list of kinds. Only for a house that stands on the ground itself: what lies on it (a quay, a terrace) is not read.

import { commandPrefix } from '../cli/help-text.mjs';
import { copySpace, freeSpots, GATHER_M } from './space.mjs';
import { inside, ON_UM, plus, turn, writesGround, yawQ } from './under-ground.mjs';

/** The most a body steps up or down, mm: the engine's own (`sim::ground::STEP`). */
export const STEP_MM = 220;
/** A floor higher than this is no ground floor, mm. */
const LOW_MM = 1000;
/** The most houses an answer names: for each a place is looked for. */
export const SHUT_NAMED = 4;
/** How far a corner may hang over the ground at the place an answer gives, mm: a house of 12 m on a slope of 5 % is allowed. */
const HANG_MM = 500;
const plain = (k) => String(k ?? '').split('@')[0];

/** How far out of a door, and of a floor's edge, is looked for what lies there, mm: past the wall. */
const OUT_MM = 400;
/** A kind's ways in from the open ground, `[{ at: [x, z], up }]` mm in its own frame, `up` its floor's height; [] for no house. A
 *  door onto a floor of the house's own (a porch) is come to over that floor: its edges are the ways, but for those along the house. */
export function waysIn(entry) {
  const b = entry?.building, rooms = b?.rooms ?? [], up = new Map(rooms.map((r) => [r.id, Number(r.pose?.[1])])), floors = (b?.floors ?? []).map((f) => ({ y: Number(f.y), ring: f.polygon.map((p) => p.map(Number)) }));
  const doors = (b?.openings ?? []).filter((o) => o.exterior === true && o.to === 'outside' && (o.kind === 'door' || o.kind === 'arch') && Array.isArray(o.at) && up.get(o.from) <= LOW_MM);
  return doors.flatMap((o) => {
    const at = o.at.map(Number), y = up.get(o.from), a = (Number(o.yaw ?? 0) / 1000) * (Math.PI / 180), out = [at[0] + Math.sin(a) * OUT_MM, at[1] + Math.cos(a) * OUT_MM];
    const porch = floors.find((f) => Math.abs(f.y - y) <= STEP_MM && inside(out, f.ring));
    if (!porch) return [{ at, up: y }];
    return porch.ring.flatMap((p, i) => {
      const q = porch.ring[(i + 1) % porch.ring.length], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, n = [((q[1] - p[1]) / l) * OUT_MM, (-(q[0] - p[0]) / l) * OUT_MM];
      // the way out of the edge is the side that is not the porch
      const to = inside([mid[0] + n[0] / 100, mid[1] + n[1] / 100], porch.ring) ? [mid[0] - n[0], mid[1] - n[1]] : [mid[0] + n[0], mid[1] + n[1]];
      return floors.some((f) => inside(to, f.ring)) ? [] : [{ at: mid, up: porch.y }];
    });
  });
}
/** The point `[x, z]` mm of a thing at `at` (µm) turned by the unit quaternion `q`, on the ground's plan in µm. */
const onPlan = ([x, z], at, q) => { const p = plus(at, turn(q, [x * 1000, 0, z * 1000])); return [Math.round(p[0]), Math.round(p[2])]; };

/** How far, mm, the floor lies off the ground at the best of the `ways` in of a house at `at` turned `q`, or null while one can
 *  step in there. `lift(x, z)`: the ground's height, µm. Null too where it does not stand on the ground, or a door is off it. */
export function shutBy(ways, at, q, lift) {
  const here = lift(at[0], at[2]);
  if (!ways.length || here === null || Math.abs(here - at[1]) > ON_UM) return null;
  const off = ways.map((w) => { const h = lift(...onPlan(w.at, at, q)); return h === null ? null : Math.abs(at[1] + w.up * 1000 - h) / 1000; });
  return off.includes(null) || off.some((v) => v <= STEP_MM) ? null : Math.round(Math.min(...off));
}

/** The houses that the operations `ops` (as `underGround` reads them, with its `ground`, `lift`, `entryOf` and `rowOf`) put
 *  where nobody can walk in: `[{ name | id, kind, in, off_mm, at: µm, q }]`. None for an edit that shapes the ground too. */
export function noWayIn(ops, { ground, lift, entryOf, rowOf }) {
  const out = [];
  if (writesGround(ops)) return out;
  for (const o of ops) {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || (o.slot !== undefined && o.slot !== null)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind };
    if (!was || String(was.parent) !== String(ground)) continue;
    const ways = waysIn(entryOf(was.kind));
    if (!ways.length) continue;
    const at = o.at.map(Number), q = Array.isArray(o.orientation) && (o.yaw === undefined || o.yaw === null) ? o.orientation.map((c) => Number(c) / 2 ** 30) : yawQ(o.yaw);
    const off = shutBy(ways, at, q, lift);
    if (off !== null) out.push({ ...(o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 }), kind: plain(was.kind), in: String(ground), off_mm: off, at, q });
  }
  return out;
}

/** The points on the ground's plan, µm, whose heights say whether a house of `entry` stands well at `[x, z]` turned `q`: its middle,
 *  its ways in, its corners. */
export function pointsAt(entry, [x, z], q) {
  const [w, , d] = entry.geometry.bounds_mm.map((v) => Number(v) / 2);
  return [[x, z], ...waysIn(entry).map((o) => onPlan(o.at, [x, 0, z], q)), ...[[-w, -d], [w, -d], [w, d], [-w, d]].map((p) => onPlan(p, [x, 0, z], q))];
}
/** Whether it does, by those points' `heights` (mm, null off the ground): one steps in at a door, no corner's ground comes over its
 *  floor, and none hangs far over the ground. */
export function standsWell(entry, [own, ...rest]) {
  const ways = waysIn(entry), up = Math.min(...ways.map((w) => w.up));
  return own !== null && !rest.includes(null) && ways.some((w, i) => Math.abs(own + w.up - rest[i]) <= STEP_MM) && rest.slice(ways.length).every((h) => h - own <= up && own - h <= HANG_MM);
}

/** Spots asked about at once, and how far from the house every metre is looked at, then every third. */
const BATCH = 64, CLOSE_M = 12;
/** The nearest free place where the house `h` (of `noWayIn`, its `id` once it stands) stands well as it is turned: `{ at: [x, z] m in its
 *  parent, distance }`, null where there is none, undefined where it could not be looked for. `ask` is the daemon; `entry` its kind's record. */
export async function nearLevel(h, entry, ask) {
  const s = await ask({ op: 'space' });
  if (!s || s.ok === false) return undefined;
  const space = copySpace(s.nodes ?? []), at = h.at.map((v) => v / 1e6), input = space.gather(h.id === undefined ? `${at[0]},${at[2]}` : String(h.id), GATHER_M);
  if (input.code) return undefined;
  const own = new Set(h.id === undefined ? [] : [String(h.id), ...space.within(h.id)]), fills = [...input.fills.filter((f) => !own.has(String(f.id))), ...space.waters()];
  const [w, , d] = entry.geometry.bounds_mm.map((v) => Number(v) / 1000), [ex, , ez] = turn(h.q, [1, 0, 0]), size = [Math.abs(ex) * w + Math.abs(ez) * d, Math.abs(ez) * w + Math.abs(ex) * d];
  const [x0, z0] = input.point, third = (v) => Math.round(v) % 3 === 0;
  let batch = [], blind = false;
  const look = async () => {
    const list = batch.map((b) => ({ ...b, to: space.toLocal(h.in, b.p) })), points = list.map((b) => pointsAt(entry, b.to.map((v) => v * 1000), h.q));
    batch = [];
    const heights = (await ask({ op: 'space', heights: points.flat().map((p) => p.map((v) => v / 1000)) }))?.heights;
    if (!Array.isArray(heights)) { blind = true; return undefined; }
    let i = 0;
    const k = points.findIndex((p) => standsWell(entry, heights.slice(i, i += p.length)));
    return k < 0 ? undefined : { at: list[k].to.map((v) => Math.round(v) / 1000), distance: Math.round(list[k].d * 10) / 10 };
  };
  for (const b of freeSpots({ ...input, fills }, size)) {
    if (b.d > CLOSE_M && !(third(b.p[0] - x0) && third(b.p[1] - z0))) continue;
    if (batch.push(b) === BATCH) { const got = await look(); if (got) return got; }
  }
  return (batch.length ? await look() : undefined) ?? (blind ? undefined : null);
}

/** An answer whose edit put houses where nobody can walk in (`no_way_in`, `noWayIn`'s), in words, each with the command that moves it to
 *  the nearest place where one can: `near(house)` gives that (`nearLevel`; no `near` for a scene's, which is moved as a whole). A check
 *  placed nothing: its rows say which house by where it would stand (`at`, m), and where to place it instead. */
export async function withNoWayIn(answer, creator, near) {
  const all = answer?.no_way_in;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = [];
  for (const h of all) {
    const to = near ? await near(h).catch(() => undefined) : undefined, m = (v) => Math.ceil(v / 10) / 100;
    const fix = to && h.id !== undefined ? `${commandPrefix()} god move ${h.id} --at ${to.at.join(',')}${creator ? ` --creator ${creator}` : ''}` : null;
    said.push({ ...(h.id === undefined ? { at: [h.at[0], h.at[2]].map((v) => Math.round(v / 1000) / 1000) } : { id: h.id }), kind: h.kind, say: `nobody can walk into this ${h.kind.replace(/^.*:/, '').replaceAll('_', ' ')}: the ground is not level under it, and at its door the floor is ${m(h.off_mm)} m off the ground, where a step is ${m(STEP_MM)} m at most`
      + (to === undefined ? '' : to ? `; the nearest free place where one can is ${to.at.join(',')}, ${to.distance} m away${fix ? `: \`${fix}\`` : ''}` : '; no free place near it is level enough'), ...(fix ? { fix } : {}) });
  }
  return { ...answer, no_way_in: said };
}
