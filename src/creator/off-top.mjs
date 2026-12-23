// soulsimulation/soulsimulation#9634: what an edit moved past the edge of what it stood on and left in the air there, a
// cup beside its table still at the table's height. The edit is made all the same; its answer says so, with the command
// that sets the thing down on what that stood on: a room's floor, the table a tray stands on, the open ground.
//
// A wrong word is worse than none, so it is said only when all of it is known: the thing stood on a top its host is
// known to have (a slot's own point on one counts; a shelf with one box round the whole has none), the place under it is
// found, with a surface of its own under the whole of the thing, and nothing on the copy lies between the two.

import { commandPrefix } from '../cli/help-text.mjs';
import { boxesOf, inside, NAMED_MOST, ON_UM, plus, rows, turn, yawQ } from './under-ground.mjs';

/** Fields of a node (`v2/tools/import-eden`): its outline, solids, a floor's surfaces, its line and the line's width, a
 *  water's level, a floor's flights, scale; the ground's tiles; the course of a thing under way. */
const F = { OUTLINE: 11, SOLIDS: 12, SURFACES: 14, LINE: 16, WIDTH: 17, WATER: 18, STAIRS: 21, SCALE: 23, TILES: 25, COURSE: 80 };
/** How much longer than its path a flight is taken to be at each end, and how near something of a kind the client does
 *  not hold may reach, mm and µm. */
const END_MM = 400, UNKNOWN_UM = 3_000_000;
/** The kinds of nodes that are no thing with a shape: what they are is in their fields. */
const PLAIN = /:(ground|floor|room|window|place|door|doorway|body)$/;
/** How far a room's own height may be from its floor's surface, µm. */
const LEVEL_UM = 50_000;
/** How close a thing's plan is asked for what is under it, µm, and at most so many steps a side. */
const STEP_UM = 100_000, STEPS_MOST = 40;
const Q = 2 ** 30;
const times = ([a, b, c, d], [w, x, y, z]) => [a * w - b * x - c * y - d * z, a * x + b * w + c * z - d * y, a * y - b * z + c * w + d * x, a * z + b * y - c * x + d * w];
/** The point `p` of a frame's parent, in the frame `{ at, q }`. */
const into = ({ at, q: [w, x, y, z] }, p) => turn([w, -x, -y, -z], p.map((v, k) => v - at[k]));
const slotted = (v) => v !== undefined && v !== null;

const tilted = (q) => Math.abs(q[1]) + Math.abs(q[3]) > 1e-6;
/** A ring (mm, the frame `f`'s) at the height `y` as it is on the ground's plan: `{ plan, y0, y1 }`, µm. */
const slab = (ring, y, f) => {
  const pts = ring.map(([x, z]) => plus(f.at, turn(f.q, [x * 1000, Number(y) * 1000, z * 1000]))), ys = pts.map((c) => c[1]);
  return { plan: pts.map((c) => [c[0], c[2]]), y0: Math.min(...ys), y1: Math.max(...ys), flat: true };
};
/** `boxes` of a thing standing at `f` on the ground's plan; one tilted by the box round all its corners. */
const solidsOf = (boxes, scale, f) => boxes.map(([cx, cz, hx, hz, yaw, y0, y1]) => {
  const um = 1000 * scale, side = (y) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => plus(f.at, turn(f.q, plus([cx * um, y * um, cz * um], turn(yawQ(yaw), [x * um, 0, z * um])))));
  const low = side(y0), all = [...low, ...side(y1)], span = (k) => [Math.min(...all.map((c) => c[k])), Math.max(...all.map((c) => c[k]))], [a, h, b] = [0, 1, 2].map(span);
  return { plan: tilted(f.q) ? [[a[0], b[0]], [a[1], b[0]], [a[1], b[1]], [a[0], b[1]]] : low.map((c) => [c[0], c[2]]), y0: h[0], y1: h[1] };
});
/** Points over the four-cornered plan `[a, b, c, d]`, its corners among them, no more than STEP_UM apart (STEPS_MOST a side). */
const spread = ([a, b, c, d]) => {
  const steps = (p, q) => Math.min(STEPS_MOST, Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP_UM))), n = steps(a, b), m = steps(b, c), out = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) out.push([0, 1].map((k) => (a[k] * (n - i) + b[k] * i) / n * (m - j) / m + (d[k] * (n - i) + c[k] * i) / n * j / m));
  return out;
};
/** A floor's flights (`[link, kind, to, width, y0, y1, path]`, mm) as boxes, one for each stretch of the path, over all
 *  the height the flight climbs: nothing is said over or under one, whichever tread is there. */
const flightsOf = (stairs) => rows(stairs).flatMap((v) => {
  const [, , , width, y0, y1] = rows(v).map(Number), path = rows(rows(v)[6]).map((c) => c.map(Number)), half = Math.max(width || 0, 600) / 2;
  const box = ([ax, az], [bx, bz]) => [(ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + END_MM, half, (Math.atan2(-(bz - az), bx - ax) * 180_000) / Math.PI, Math.min(y0, y1), Math.max(y0, y1)];
  return path.length === 1 ? [box(path[0], path[0])] : path.slice(1).map((c, k) => box(path[k], c));
}).filter((b) => b.every(Number.isFinite));
/** The plan of a thing with no shape: its spot, 1 cm each way. */
const square = ([x, z]) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * ON_UM, z + b * ON_UM]);
const crosses = (a, b, c, d) => { const s = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b); };
/** Whether two rings share any of the plan. */
const meet = (p, q) => inside(p[0], q) || inside(q[0], p) || p.some((a, i) => q.some((c, k) => crosses(a, p[(i + 1) % p.length], c, q[(k + 1) % q.length])));
/** How far the point `p` is from the stretch `a` to `b`. */
const apart = (p, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); };

/** Whether the point `p` (µm, the boxes' frame) is on a top of `boxes`, or, with `anywhere`, on or in any of them. */
const on = (boxes, scale, p, anywhere) => boxes.some(([cx, cz, hx, hz, yaw, y0, y1]) => {
  const um = 1000 * scale, [a, , b] = into({ at: [cx * um, 0, cz * um], q: yawQ(yaw) }, [p[0], 0, p[2]]);
  return Math.abs(a) <= hx * um + ON_UM && Math.abs(b) <= hz * um + ON_UM && p[1] <= y1 * um + ON_UM && p[1] >= (anywhere ? y0 : y1) * um - ON_UM;
});

/**
 * What the moves of `ops` (a batch as the library reads it: positions in µm) take off the top of what they stand on and
 * leave in the air beside it: `{ things, more }`, `things` `[{ id, over, in, at }]`: how high over the place under it
 * (metres), the node it would be set down in, and where in that node's frame (`x,z`, or `x,y,z` on a thing's top or a
 * floor's surface, metres). At most NAMED_MOST; `more` counts the rest.
 *
 * `all` is the copy's rows before the edit by id, each `{ parent, kind, soul, slot, slots, pos, rot, fields }` with the
 * fields by number (`soul`: a Soul's body); `entryOf(kind)` a kind's record; `lift()` gives the open ground's height, `(xUm, zUm) => µm` or null, asked
 * for once and only when something is off its top. A batch that does more than move things to places it says is not
 * read: what it makes, takes away or sets in a slot may be what holds them.
 */
export async function offTop(ops, { all, entryOf, lift }) {
  const out = { things: [], more: 0 };
  if (!ops.length || !ops.every((o) => o?.op === 'move' && Array.isArray(o.at) && !slotted(o.slot))) return out;
  const moved = new Map(ops.map((o) => [String(o.node), o]));
  const row = (id) => all.get(String(id)), host = (r) => row(r.parent);
  /** Where `r` is in its parent's frame: before the edit, or with `o`, its move. */
  const local = (r, o) => {
    const at = (o?.at ?? r.pos ?? [0, 0, 0]).map(Number);
    const q = o && slotted(o.yaw) ? yawQ(o.yaw) : (o?.orientation ?? r.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q);
    if (o || !slotted(r.slot)) return { at, q };
    const s = rows(host(r)?.slots).find((x) => Number(x[0]) === Number(r.slot));
    if (!s) return null; // a slot whose point is not known
    const t = yawQ(s[4]);
    return { at: plus([Number(s[1]) * 1000, Number(s[2]) * 1000, Number(s[3]) * 1000], turn(t, at)), q: times(t, q) };
  };
  const shape = (r) => boxesOf(entryOf(r.kind), r.fields[F.SOLIDS]), scale = (r) => Number(r.fields[F.SCALE] ?? 1e6) / 1e6;
  const off = ops.filter((o) => {
    const r = row(o.node), h = r && host(r);
    if (!h || h.fields[F.TILES] !== undefined) return false;
    const boxes = shape(h), was = boxes.length ? local(r) : null;
    return was && on(boxes, scale(h), was.at) && !on(boxes, scale(h), o.at.map(Number), true);
  });
  if (!off.length) return out;

  // every pose in the open ground's own frame, as the edit leaves it; null for what does not stand on it
  const poses = new Map();
  const poseOf = (id) => {
    if (poses.has(id)) return poses.get(id);
    const r = row(id), up = r && host(r);
    let p = null;
    if (r?.fields[F.TILES] !== undefined) p = { at: [0, 0, 0], q: [1, 0, 0, 0], ground: id };
    else if (up) {
      const u = poseOf(String(r.parent)), l = u && local(r, moved.get(id));
      p = l && { at: plus(u.at, turn(u.q, l.at)), q: times(u.q, l.q), ground: u.ground };
    }
    poses.set(id, p);
    return p;
  };
  const placed = [...all].map(([id, r]) => ({ id: String(id), r, f: r.fields[F.TILES] === undefined ? poseOf(String(id)) : null })).filter((n) => n.f);
  const shapes = placed.flatMap(({ id, r, f }) => {
    const own = shape(r), flights = flightsOf(r.fields[F.STAIRS]), boxes = [...own, ...flights], floors = rows(r.fields[F.SURFACES]);
    if (!boxes.length && !floors.length) return [];
    // how far in plan any of it is from its origin; one tilted reaches as far as its height too
    const far = Math.max(...boxes.map(([cx, cz, hx, hz, , y0, y1]) => (Math.hypot(cx, cz) + Math.hypot(hx, hz) + (tilted(f.q) ? Math.max(Math.abs(y0), Math.abs(y1)) : 0)) * 1000 * scale(r)), ...floors.flatMap(([, ring]) => rows(ring).map(([x, z]) => Math.hypot(Number(x), Number(z)) * 1000)));
    return [{ id, f, far, get solids() { return (this.made ??= [...solidsOf(own, scale(r), f), ...solidsOf(flights, 1, f).map((b) => ({ ...b, flight: true })), ...floors.map(([y, ring]) => slab(rows(ring).map((c) => c.map(Number)), y, f))]); } }];
  });
  const waters = placed.filter(({ r }) => r.fields[F.WATER] !== undefined);
  const kids = new Map();
  for (const n of placed) { const k = String(n.r.parent); if (!kids.has(k)) kids.set(k, []); kids.get(k).push(n); }
  /** The thing `id` and all it holds. */
  const withHeld = (id) => { const out = [{ id, r: row(id), f: poseOf(id) }]; for (const n of out) out.push(...(kids.get(n.id) ?? [])); return out; };
  // what stands somewhere with a shape nobody here knows: of a kind not held, with nothing of its own that says it
  const unknown = placed.filter(({ id, r }) => !entryOf(r.kind) && !r.soul && !PLAIN.test(String(r.kind).split('@')[0]) && ![F.OUTLINE, F.SOLIDS, F.SURFACES, F.LINE, F.WATER].some((n) => r.fields[n] !== undefined)
    && !(kids.get(id) ?? []).some((n) => n.r.fields[F.SURFACES] !== undefined));
  /** The nodes over `id`, itself first. */
  const upFrom = (id) => { const ids = []; for (let k = String(id); row(k); k = String(row(k).parent)) ids.push(k); return ids; };
  /** Whether anything but the thing `id` and what it holds has a part over the height `low` and no higher than `from`,
   *  over or under `plan`, a part of the thing at `p`. What its host is in (`round`) is round it, and counts by its tops alone, but for its flights. */
  const between = (id, plan, wide, p, from, low, ground, round) => shapes.some((o) => {
    const reach = o.far + wide + 2 * ON_UM;
    if (o.f.ground !== ground || Math.abs(p[0] - o.f.at[0]) > reach || Math.abs(p[2] - o.f.at[2]) > reach) return false;
    return o.solids.some((b) => b.y1 > low + ON_UM && (round.has(o.id) && !b.flight ? b.y1 : b.y0) <= from + ON_UM && meet(plan, b.plan)) && !upFrom(o.id).includes(id);
  });
  /** Whether each of `points` is over a floor's surface at the height `y`: not over a stairwell. */
  const floored = (points, y, ground) => {
    const near = shapes.filter((o) => o.f.ground === ground && row(o.id).fields[F.SURFACES] !== undefined).flatMap((o) => o.solids.filter((b) => b.flat && Math.abs(b.y1 - y) <= LEVEL_UM));
    return points.every((c) => near.some((b) => inside(c, b.plan)));
  };
  /** Whether the spot `[x, z]` is in a water on the ground. */
  const wet = (at, ground) => waters.some(({ r, f }) => {
    if (f.ground !== ground) return false;
    const on = (v) => rows(v).map(([x, z]) => { const c = plus(f.at, turn(f.q, [Number(x) * 1000, 0, Number(z) * 1000])); return [c[0], c[2]]; });
    const ring = on(r.fields[F.OUTLINE]), line = on(r.fields[F.LINE]);
    return (ring.length > 2 && inside(at, ring)) || line.some((c, k) => k > 0 && apart(at, line[k - 1], c) <= Number(r.fields[F.WIDTH] ?? 0) * 500);
  });
  /** Where the thing at `p`, `points` all over it in plan, is set down on what `ids`, its host's own parents, are: the
   *  first with a place under it, `y` its height on the ground's plan. */
  const under = (ids, p, points, height) => {
    for (const id of ids) {
      const r = row(id), f = poseOf(id), q = into(f, p), to = (y, at) => ({ in: id, y, at });
      if (r.fields[F.TILES] !== undefined) return height === null || points.some((c) => wet(c, id)) ? null : to(height, [q[0], q[2]]);
      if (tilted(f.q)) return null;
      const ring = rows(r.fields[F.OUTLINE]);
      if (ring.length) {
        const plan = slab(ring.map((c) => c.map(Number)), 0, f).plan;
        return points.every((c) => inside(c, plan)) && floored(points, f.at[1], f.ground) ? to(f.at[1], [q[0], q[2]]) : null;
      }
      const floors = rows(r.fields[F.SURFACES]), boxes = shape(r);
      if (!floors.length && !boxes.length) return null; // no shape known: nothing to say of what is under it
      const tops = (floors.length ? floors.map(([y, c]) => slab(rows(c).map((v) => v.map(Number)), y, f)) : solidsOf(boxes, scale(r), f)).filter((b) => b.y1 <= p[1] + ON_UM && points.every((c) => inside(c, b.plan)));
      const top = tops.length ? Math.max(...tops.map((b) => b.y1)) : null;
      if (top !== null) return to(top, [q[0], top - f.at[1], q[2]]);
      if (floors.length) return null;
    }
    return null;
  };
  const heights = await lift();
  for (const o of off) {
    const id = String(o.node), f = poseOf(id);
    if (!f || !heights) continue;
    const above = upFrom(id).slice(1);
    if (above.some((k) => row(k).fields[F.COURSE] !== undefined || row(k).soul)) continue; // under way: what is below it changes
    const at = [f.at[0], f.at[2]], own = withHeld(id).flatMap((n) => { const b = shape(n.r); return b.length ? solidsOf(b, scale(n.r), n.f) : [{ plan: square([n.f.at[0], n.f.at[2]]), y0: n.f.at[1] }]; }), plans = own.map((b) => b.plan);
    // points all over the thing and what it holds in plan, a hair inside their sides
    const points = [at, ...plans.flatMap(spread)].map((c) => c.map((v, k) => v + Math.sign(at[k] - v) * Math.min(1000, Math.abs(at[k] - v))));
    const high = points.map(([x, z]) => heights(Math.round(x), Math.round(z))), h = high[0];
    if (high.some((v) => v !== null && f.at[1] <= v + ON_UM)) continue; // the ground rises to it
    const ids = above.slice(1), to = under(ids, f.at, points, h), wide = Math.max(0, ...points.map((c) => Math.hypot(c[0] - at[0], c[1] - at[1])));
    if (!to || f.at[1] - to.y <= ON_UM) continue;
    if (own.some((b) => between(id, b.plan, wide, f.at, Math.max(b.y0, f.at[1]), to.y, f.ground, new Set(ids)))) continue;
    if (unknown.some((n) => n.f.ground === f.ground && Math.hypot(n.f.at[0] - at[0], n.f.at[2] - at[1]) <= UNKNOWN_UM + wide && !upFrom(n.id).includes(id))) continue;
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    out.things.push({ id, over: Math.round((f.at[1] - to.y) / 10_000) / 100, in: to.in, at: to.at.map((v) => Math.round(v / 1000) / 1000 + 0) });
  }
  return out;
}

/** An answer whose edit left things in the air beside what they stood on (`off_top`, `offTop`'s; `off_top_more`, how
 *  many more), with the words: each row's `fix`, and one `warning` after any there is. */
export function withOffTop(answer, creator) {
  const all = answer?.off_top;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = all.map(({ in: to, at, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --in ${to} --at ${at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const n = all.length + (answer.off_top_more ?? 0);
  const words = `${n === 1 ? 'nothing is under it' : `nothing is under ${n} things`} there, beside what ${n === 1 ? 'it' : 'each'} stood on, ${all[0].over.toFixed(2)} m up; \`${said[0].fix}\` sets it down below${n > 1 ? `, and ${n > all.length ? `the first ${all.length} have` : 'each has'} a fix` : ''}`;
  return { ...answer, off_top: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
