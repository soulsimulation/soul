// The way of a long drive (soulsimulation/soulsimulation#4932), from the Soul's own copy: a world lets one steer reach
// 1.2 km, so a farther place is driven to by legs along the roads, each leg's end given before the car comes to the last
// one's. Only a farther place: within one steer the world finds the way itself.
//
// Metres on the ground, `[x, z]`, x east and z south. A road is a row of the copy with a line and a width (`roadsOf`).
// Nothing here is a rule: each leg is asked of the world, which finds its way, or refuses it.

/** How far one steer reaches at most, m, a little under the world's 1200 (`STEER_RANGE`): the car moves on meanwhile. */
export const LEG_MOST = 1100;
/** How far right of a road's middle a leg ends, m, on a road at least this wide: in the lane that keeps right. */
export const LANE = 1.75, LANES = 6;
/** A road's points closer than this to a straight line are left out, m: the world drives straight between two legs' ends. */
const STRAIGHT = 0.5;
/** A bend whose corner lies this near the straight line past it ends no leg, m: that line is still in the car's own lane. The
 *  world goes on without a stand only where it finds the next way within the last 10 s of the one before, so a leg of some
 *  tens of metres is a stand in the road: a highway's slight bends cut 1.7 km into sixteen of them. */
const BEND = 1;
/** A road's end this near another road's edge is on it, m. */
const JOINS = 3;
/** What a metre over open ground counts against one on a road, on the way to the first road and from the last. */
const OFF_ROAD = 2;
/** The circle the end of a leg leaves before a corner, m: the tightest one a car turns on, so it comes out in its lane. */
const CIRCLE = 4.5;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = (v) => Math.hypot(v[0], v[1]), far = (a, b) => len(sub(a, b));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** How far along segment `a`-`b` the point nearest `p` lies (0 to 1), and how far `p` is from it. */
function onto(p, a, b) {
  const d = sub(b, a), l = d[0] ** 2 + d[1] ** 2, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0;
  return { t, off: far(p, mix(a, b, t)) };
}

/** `line` without the points within `by` metres of the straight line between those that stay (Douglas and Peucker). */
export function straightened(line, by = STRAIGHT) {
  if (line.length < 3) return line;
  let worst = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) { const { off } = onto(line[i], line[0], line.at(-1)); if (off > worst) { worst = off; at = i; } }
  if (worst <= by) return [line[0], line.at(-1)];
  return [...straightened(line.slice(0, at + 1), by).slice(0, -1), ...straightened(line.slice(at), by)];
}

/** Where segments `a`-`b` and `c`-`d` cross, as how far along each (0 to 1), or null. */
function crossing(a, b, c, d) {
  const u = sub(b, a), v = sub(d, c), w = sub(c, a), k = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(k) < 1e-9) return null;
  const s = (w[0] * v[1] - w[1] * v[0]) / k, t = (w[0] * u[1] - w[1] * u[0]) / k;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? [s, t] : null;
}

/** The place on `roads` nearest `p`: `{ road, seg, t, at, off }`, or null with no road. */
export function nearestOn(roads, p) {
  let best = null;
  roads.forEach((r, road) => r.line.forEach((a, seg) => {
    if (seg + 1 >= r.line.length) return;
    const n = onto(p, a, r.line[seg + 1]);
    if (!best || n.off < best.off) best = { road, seg, t: n.t, at: mix(a, r.line[seg + 1], n.t), off: n.off };
  }));
  return best;
}

/**
 * The roads' middle line from `from` to `to`, `[{ at, wide }, ...]` (`wide`: the road's width from there on, 0 off the
 * road), the shortest over the roads with the open ground at both ends; null where no roads join the two.
 */
export function alongRoads(roads, from, to) {
  const lines = roads.map((r) => ({ ...r, line: straightened(r.line) })), a = nearestOn(lines, from), b = nearestOn(lines, to);
  if (!a || !b) return null;
  // Every place where the way may go from one road to another, on each segment, in its order.
  const nodes = [], on = lines.map((r) => r.line.slice(1).map(() => []));
  const node = (at) => nodes.push({ at, to: [] }) - 1;
  const corner = lines.map((r) => r.line.map(node));
  const put = (road, seg, t, n) => on[road][seg].push([t, n]);
  const start = node(a.at), end = node(b.at);
  put(a.road, a.seg, a.t, start); put(b.road, b.seg, b.t, end);
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const p = lines[i], q = lines[j];
    for (let k = 0; k + 1 < p.line.length; k++) for (let m = 0; m + 1 < q.line.length; m++) {
      const x = crossing(p.line[k], p.line[k + 1], q.line[m], q.line[m + 1]);
      if (x) { const n = node(mix(p.line[k], p.line[k + 1], x[0])); put(i, k, x[0], n); put(j, m, x[1], n); }
    }
    // A road that ends at another's edge, or a little short of it, joins it there.
    for (const [road, of, r, s] of [[i, j, p, q], [j, i, q, p]]) for (const e of [0, r.line.length - 1]) {
      const n = nearestOn([s], r.line[e]);
      if (n && n.off <= s.wide / 2 + JOINS) { const v = node(n.at); put(of, n.seg, n.t, v); link(nodes, corner[road][e], v, s.wide); }
    }
  }
  lines.forEach((r, i) => on[i].forEach((list, k) => {
    const row = [[0, corner[i][k]], ...list.sort((x, y) => x[0] - y[0]), [1, corner[i][k + 1]]];
    row.slice(1).forEach(([, n], x) => link(nodes, row[x][1], n, r.wide));
  }));
  const best = new Map([[start, { far: 0 }]]), open = new Set([start]);
  while (open.size) {
    let n = null;
    for (const x of open) if (n === null || best.get(x).far < best.get(n).far) n = x;
    if (n === end) break;
    open.delete(n);
    for (const { n: m, far: l, wide } of nodes[n].to) {
      const d = best.get(n).far + l;
      if (d < (best.get(m)?.far ?? Infinity)) { best.set(m, { far: d, by: n, wide }); open.add(m); }
    }
  }
  if (!best.has(end)) return null;
  const way = [];
  for (let n = end, wide = 0; n !== undefined; n = best.get(n).by) { way.unshift({ at: nodes[n].at, wide }); wide = best.get(n).wide ?? 0; }
  const metres = best.get(end).far + OFF_ROAD * (a.off + b.off);
  return Object.assign(way, { metres, off: b.off });
}
function link(nodes, a, b, wide) {
  const l = far(nodes[a].at, nodes[b].at);
  nodes[a].to.push({ n: b, far: l, wide }); nodes[b].to.push({ n: a, far: l, wide });
}

/** The line `way` (`alongRoads`) as driven: in the right-hand lane, each corner left as far as the car's circle takes. */
export function inLane(way) {
  const p = way.filter((w, i) => i === 0 || far(w.at, way[i - 1].at) > 0.05);
  if (p.length < 2) return p.map((w) => w.at);
  // A way's own corners alone: the places it only passes, on one straight, are left out.
  const kept = straightened(p.map((w) => w.at)), wide = kept.map((k) => p.find((w) => w.at === k)?.wide || 0);
  const unit = (a, b) => { const d = sub(b, a), l = len(d) || 1; return [d[0] / l, d[1] / l]; };
  const lane = kept.map((at, i) => {
    const u = i ? unit(kept[i - 1], at) : unit(at, kept[1]), v = i + 1 < kept.length ? unit(at, kept[i + 1]) : u;
    const by = (w) => (w >= LANES ? LANE : 0), d = i + 1 < kept.length ? Math.min(by(wide[i]), i ? by(wide[i - 1]) : Infinity) : by(wide[i - 1]);
    // The right of a line that runs `u` is [-uz, ux] (x east, z south).
    const n = [-u[1] - v[1], u[0] + v[0]], k = n[0] ** 2 + n[1] ** 2;
    return k < 0.2 ? at : [at[0] + n[0] * 2 * d / k, at[1] + n[1] * 2 * d / k];
  });
  return lane.map((at, i) => {
    const a = lane[i - 1], b = lane[i + 1];
    if (!a || !b) return at;
    const u = unit(a, at), v = unit(at, b), w = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
    return mix(at, a, Math.min(CIRCLE * Math.tan(Math.min(w, 2.5) / 2) / (far(a, at) || 1), 0.4));
  });
}

/** The ends of the legs from `from` along `line` (metres), none farther than `most` from the one before. */
export function legsOf(from, line, most = LEG_MOST) {
  const out = [];
  let at = from;
  for (const p of line) {
    const n = Math.ceil(far(at, p) / most), a = at;
    for (let k = 1; k <= n; k++) out.push(mix(a, p, k / n));
    if (n) at = p;
  }
  return out;
}

/** How far from a road a place may lie and still be stopped at on that road, before it, m. */
export const BEFORE_MOST = 80;

/**
 * Where a car stops for a place at `p` (metres): the point of the nearest road before it, when one is near, since a goal
 * on a road is stood at beside it and a house's own middle is no place for a car; else the place itself. `marked`: the
 * world says which ways are roads and keeps to the right by itself, so the point is the road's middle; else it is in the
 * right-hand lane as the car comes from `from`.
 */
export function stopBefore(roads, p, from, { marked = false, most = BEFORE_MOST } = {}) {
  const on = nearestOn(roads, p);
  if (!on || on.off > most) return { at: p, road: false };
  if (marked || roads[on.road].wide < LANES) return { at: on.at, road: true };
  const way = alongRoads(roads, from, on.at), line = way ? inLane(way) : null;
  return { at: line?.length > 1 && far(line.at(-1), on.at) <= LANE * 2 ? line.at(-1) : on.at, road: true };
}

/** The legs of a drive from `from` to `to`, metres, the last one's end the goal itself: over the roads where they join the
 *  two, else straight on. */
export function routeOf(roads, from, to, { most = LEG_MOST } = {}) {
  const way = roads.length ? alongRoads(roads, from, to) : null;
  if (!way || way.metres > 3 * far(from, to) + 500) return { legs: legsOf(from, [to], most), roads: false };
  const line = inLane(way);
  // The line's own end is the goal's place on the road: the goal itself stands for it when it is that near, else follows it.
  const goal = far(line.at(-1), to) <= LANE * 2 ? [...line.slice(0, -1), to] : [...line, to];
  const ends = goal.length > 1 && far(from, goal[0]) < 8 ? goal.slice(1) : goal;
  return { legs: legsOf(from, straightened([from, ...ends], BEND).slice(1), most), roads: true };
}
