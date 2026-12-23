// soulsimulation/soulsimulation#9581: what an edit put wholly under the open ground, where nobody sees it. The edit is
// made all the same (a cellar, a foundation and a pond's bed are right), and its answer says how far under each thing is
// and the command that stands it on the ground.
//
// It is read from the thing's own shape and the ground's height under it, and from no list of kinds: the boxes of its
// own record (its solids, its kind's solids and bounds, turned and scaled as it stands) against the terrain. A thing
// with any part of a box at the ground's height or over it can be seen, so one set partly into the ground is not named;
// nor is one that stands on a floor (a cellar's) under the ground, one in a room, on a table or in a slot (its place is
// its parent's), a path or an area (drawn on the ground from its points), or one with no shape of its own.

import { commandPrefix } from '../cli/help-text.mjs';
import { worldPose } from './named.mjs';

/** Fields of a node (`v2/tools/import-eden`): its outline, solids, a floor's surfaces, its line, scale; the ground's tiles. */
const F = { OUTLINE: 11, SOLIDS: 12, SURFACES: 14, LINE: 16, SCALE: 23, TILES: 25 };
/** As near the ground's height as counts as on it, µm: the engine's own (`ground::scene::SUNK`). */
export const ON_UM = 10_000;
/** How far over a floor a thing may be and still be in the room that stands on it, µm. */
export const STOREY_UM = 3_000_000;
/** A box's faces are read at least this close, µm, and at most so many steps a side. */
const STEP_UM = 500_000, STEPS_MOST = 16;
/** The most things an answer names, each with its command: past them the rest are counted, their shapes not read. */
export const NAMED_MOST = 16;

const Q = 2 ** 30;
const rows = (v) => (Array.isArray(v) ? v : []);
const yawQ = (mdeg) => { const h = (Number(mdeg ?? 0) / 1000) * (Math.PI / 360); return [Math.cos(h), 0, Math.sin(h), 0]; };
/** `v` turned by the unit quaternion `[w, x, y, z]`. */
const turn = ([w, x, y, z], [a, b, c]) => {
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  return [a + w * tx + (y * tz - z * ty), b + w * ty + (z * tx - x * tz), c + w * tz + (x * ty - y * tx)];
};
const plus = (a, b) => a.map((v, k) => v + b[k]);

/** A thing's boxes, `[cx, cz, hx, hz, yaw mdeg, y0, y1]` mm in its own frame: its own solids, else its kind's, and the
 *  box its kind's bounds give, standing on its origin. */
export function boxesOf(entry, own) {
  const g = entry?.geometry ?? {}, b = g.bounds_mm;
  const solids = rows(own).length ? own : rows(g.solids_mm);
  const boxes = solids.filter((r) => Array.isArray(r) && r.length >= 7).map((r) => r.slice(0, 7).map(Number));
  if (Array.isArray(b) && b.length === 3) boxes.push([0, 0, Number(b[0]) / 2, Number(b[2]) / 2, 0, 0, Number(b[1])]);
  // the tallest first: a thing that shows is known by it soonest
  return boxes.filter((r) => r.every(Number.isFinite)).sort((p, q) => q[6] - p[6]);
}

/** Whether any of `boxes`, standing at `at` (µm on the ground's plan) turned `q`, reaches the ground's height or is off it. */
function seen(boxes, at, q, scale, lift) {
  const um = 1000 * scale;
  for (const [cx, cz, hx, hz, yaw, y0, y1] of boxes) {
    const own = yawQ(yaw), steps = (half) => Math.min(STEPS_MOST, Math.max(1, Math.ceil((2 * half * um) / STEP_UM)));
    const nx = steps(hx), nz = steps(hz);
    for (const y of [y1, y0]) for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const p = plus([cx, y, cz], turn(own, [((2 * i) / nx - 1) * hx, 0, ((2 * j) / nz - 1) * hz]));
      const [x, h, z] = plus(at, turn(q, p.map((v) => v * um))), g = lift(Math.round(x), Math.round(z));
      if (g === null || h + ON_UM >= g) return true;
    }
  }
  return false;
}

/** Whether the point `[x, z]` is inside the ring `pts`, by crossings. */
function inside([x, z], pts) {
  let yes = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[j];
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) yes = !yes;
  }
  return yes;
}

/** The walked floors of `nodes` (the copy's, `{ id, parent, fields, pose }`) that are in things on the open ground, each
 *  in the ground's own frame: `[{ of: the thing it is in, y, ring }]`, µm. */
export function floorsOn(nodes, ground) {
  const held = nodes.filter((n) => n.id !== ground && rows(n.fields?.[F.SURFACES]).length);
  if (!held.length) return [];
  // without the ground itself, a pose composed up its parents is one in the ground's own frame
  const byId = new Map(nodes.filter((n) => n.id !== ground).map((n) => [n.id, n]));
  return held.flatMap((n) => {
    let top = n;
    while (byId.has(top.parent)) top = byId.get(top.parent);
    if (top.parent !== ground) return [];
    const f = worldPose({ byId }, n.id);
    return rows(n.fields[F.SURFACES]).flatMap(([y, ring]) => {
      const pts = rows(ring).map(([x, z]) => plus(f.at, turn(f.q, [Number(x) * 1000, Number(y) * 1000, Number(z) * 1000])));
      return pts.length < 3 ? [] : [{ of: top.id, y: pts[0][1], ring: pts.map((p) => [p[0], p[2]]) }];
    });
  });
}
/** Whether a point on the ground's plan (µm) stands on, or in the room over, one of `floors` that is not `self`'s own. */
export const onFloor = (floors, at, self) => floors.some((f) => f.of !== self && at[1] - f.y >= -ON_UM && at[1] - f.y <= STOREY_UM && inside([at[0], at[2]], f.ring));

/**
 * What the operations `ops` (a batch as the library reads it: kinds by full name, positions in µm) put wholly under the
 * open ground `ground` (its id; `lift(xUm, zUm)`, its height there in µm, null off it): `{ things, more }`. `things`:
 * `[{ name | id, metres, at }]`, a placed thing by its place's name and a moved one by its id, how far its origin is
 * under the ground, and where in plan (metres, whole mm). At most NAMED_MOST, so that a large edit is answered soon:
 * `more` counts the rest that were put lower than the ground and on no floor, whose shapes were not read. `entryOf(kind)`
 * is a kind's record; `rowOf(id)` a thing on the copy, `{ parent, kind, fields }` with the fields by number; `nodes()`
 * the copy's nodes, asked for once and only when something is lower than the ground.
 */
export function underGround(ops, { ground, lift, entryOf, rowOf, nodes }) {
  const out = { things: [], more: 0 };
  // a batch that writes the ground (a landform and what it lifts) is judged by neither the ground before nor after it
  if (!ground || !lift || ops.some((o) => Number(o?.field) === F.TILES)) return out;
  let floors;
  for (const o of ops) {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || (o.slot !== undefined && o.slot !== null)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields };
    if (!was || String(was.parent) !== String(ground)) continue;
    const at = o.at.map(Number), h = lift(at[0], at[2]);
    // one that stands on the ground is where the command would put it, whatever the ground does round it
    if (h === null || at[1] + ON_UM >= h) continue;
    const fields = was.fields ?? {};
    if (rows(fields[F.OUTLINE]).length || rows(fields[F.LINE]).length) continue;
    const boxes = boxesOf(entryOf(was.kind), fields[F.SOLIDS]);
    if (!boxes.length || onFloor(floors ??= floorsOn(nodes(), String(ground)), at, o.op === 'move' ? String(o.node) : null)) continue;
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    const q = Array.isArray(o.orientation) && (o.yaw === undefined || o.yaw === null) ? o.orientation.map((c) => Number(c) / Q) : yawQ(o.yaw);
    if (seen(boxes, at, q, Number(fields[F.SCALE] ?? 1e6) / 1e6, lift)) continue;
    out.things.push({ ...(o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 }), metres: Math.round((h - at[1]) / 10_000) / 100, at: [at[0], at[2]].map((v) => Math.round(v / 1000) / 1000) });
  }
  return out;
}

/** Whether something standing at `at` (µm in the frame `boxes` are in) has the top of one of them under it. */
const rests = (boxes, at, scale) => boxes.some(([cx, cz, hx, hz, yaw, , top]) => {
  const um = 1000 * scale, [w, x, y, z] = yawQ(yaw), [a, , b] = turn([w, -x, -y, -z], [at[0] - cx * um, 0, at[2] - cz * um]);
  return Math.abs(at[1] - top * um) <= ON_UM && Math.abs(a) <= hx * um + ON_UM && Math.abs(b) <= hz * um + ON_UM;
});

/**
 * soulsimulation/soulsimulation#9634: the things the moves of `ops` take off the top of what they stand on and leave in
 * the air beside it, still at its height (a cup moved past its table's edge): `[{ id, over, at, ground }]`, `over` how
 * high over that thing's own origin, `at` the spot in plan on the open ground `ground` (metres). Only one that had a
 * top under it before: what hung on a wall hangs on it still. `rowOf(id)` is a thing on the copy as it is before the
 * edit, `{ parent, kind, slot, pose, fields }`. At most NAMED_MOST.
 */
export function offTop(ops, { entryOf, rowOf }) {
  const out = [];
  for (const o of ops) {
    if (out.length >= NAMED_MOST) break;
    if (o?.op !== 'move' || !Array.isArray(o.at) || (o.slot !== undefined && o.slot !== null)) continue;
    const row = rowOf(String(o.node)), host = row && rowOf(String(row.parent));
    if (!host || host.fields[F.TILES] !== undefined) continue;
    const boxes = boxesOf(entryOf(host.kind), host.fields[F.SOLIDS]), scale = Number(host.fields[F.SCALE] ?? 1e6) / 1e6, at = o.at.map(Number);
    if (at[1] <= ON_UM || rests(boxes, at, scale) || (row.slot == null && !rests(boxes, row.pose.at.map(Number), scale)) || !boxes.length) continue;
    let ground = String(row.parent);
    for (let r = host; r && r.fields[F.TILES] === undefined; r = rowOf(ground)) ground = String(r.parent);
    if (!rowOf(ground)) continue; // in nothing that stands on the open ground
    const f = worldPose({ byId: { get: (id) => (String(id) === ground ? undefined : rowOf(String(id))) } }, String(row.parent)), p = plus(f.at, turn(f.q, at));
    out.push({ id: String(o.node), over: Math.round(at[1] / 10_000) / 100, at: [p[0], p[2]].map((v) => Math.round(v / 1000) / 1000), ground });
  }
  return out;
}

/** An answer whose edit left things in the air beside what they stood on (`off_top`, `offTop`'s), with the words. */
function withOffTop(answer, creator) {
  const all = answer?.off_top;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = all.map(({ ground, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --in ${ground} --at ${r.at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const words = `${all.length === 1 ? 'nothing is under it' : `nothing is under ${all.length} things`} there, beside what ${all.length === 1 ? 'it' : 'each'} stood on, ${all[0].over.toFixed(2)} m up; \`${said[0].fix}\` stands it on the ground${all.length > 1 ? ', and each has its own fix' : ''}`;
  return { ...answer, off_top: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}

/**
 * An answer whose edit put things under the ground (`under_ground`, `underGround`'s things, each placed one by its new
 * id now; `under_ground_more`, how many more were not read), with the words: each row's `fix`, the command that stands
 * it on the ground, and one `warning`. A check placed nothing, so its placed things have no id and the words give the
 * `--at` to place them with. `creator` is the seat the command was given with, when it was.
 */
export const withUnderGround = (answer, creator) => withOffTop(withBuried(answer, creator), creator);
function withBuried(answer, creator) {
  const all = answer?.under_ground;
  if (!Array.isArray(all) || !all.length) return answer;
  const m = (r) => `${r.metres.toFixed(r.metres < 1 ? 2 : 1)} m under the ground at ${r.at.join(',')}`, more = answer.under_ground_more ?? 0;
  const said = all.map(({ name: _, ...r }) => (r.id === undefined ? r : { ...r, fix: `${commandPrefix()} god move ${r.id} --at ${r.at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const first = said[0], stands = first.fix ? `\`${first.fix}\` stands it there` : `--at ${first.at.join(',')} stands it there`;
  const warning = all.length === 1 && !more ? `${m(first)}, where nobody sees it; ${stands}`
    : `${all.length} things are under the ground, where nobody sees them, the first ${m(first)}; ${stands}${first.fix ? ', and each has its own fix' : ''}${more ? `; ${more} more were put lower than the ground too and not looked at` : ''}`;
  return { ...answer, under_ground: said, warning };
}
