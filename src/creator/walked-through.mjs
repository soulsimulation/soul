// What of a kind made of shapes is solid (soulsimulation/soulsimulation#11703). A record says it in `geometry.solids_mm`,
// its walk boxes; with none the world takes one box of its size, so a gate, a wall with a doorway or a roof on posts was a
// closed block. Here the boxes are worked out from the shapes, for a record that lists none and leaves a body a way
// through: open on two opposite sides, as wide and as high as the world's own ground asks. One that leaves no way keeps
// its one box. No kind and no part is named: only the shapes count, each as a page draws it.
//
// All in the record's units: whole mm and millidegrees; a row is `[cx, cz, hx, hz, yaw, y0, y1]` in the kind's frame.

import { shapesOf } from './kind.mjs';

/** The world's body (`v2/crates/sim/src/ground`): half the gap it takes (its radius and its margin, and a little to
 *  spare); what it stands under; what it steps onto, and how wide that is; what it steps over. */
const HALF = 290, TALL = 1800, STEP = 220, STOOD_ON = 360, STRIDE = 110;
/** The boxes a kind has at most (the world's number), how many are enough here, and the most they are made from: pieces, those
 *  left once what lies in a line is one, and how many boxes are looked at to see whether a joined two leave the way open. Beyond that the
 *  ground under the shapes is taken in squares, so many to its longer side. */
const BOXES_MOST = 64, BOXES_ENOUGH = 24, PIECES_MOST = 1500, JOINED_MOST = 60, ASKED_MOST = 4000, SQUARES = [40, 24, 14];
const RAD = Math.PI / 180_000, near = (a, b, by) => Math.abs(a - b) <= by;

// ------------------------------------------------------------------ one shape: is this point in it?

function toEdge(p, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}
function within(p, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

/** What is as wide all round: `[[radius, y]..]` upwards. `arc`: only so far round, from +z over +x (`from` turns that). */
function round(at, arc, from = 0) {
  const wide = Math.max(...at.map((q) => q[0])), ys = at.map((q) => q[1]);
  return { lo: [-wide, Math.min(...ys), -wide], hi: [wide, Math.max(...ys), wide], has: ([x, y, z], t) => {
    const d = Math.hypot(x, z), turn = 2 * Math.PI;
    if (arc < turn - 1e-6 && d > t) { const a = (((Math.atan2(x, z) - from) % turn) + turn) % turn, off = Math.min(a - arc, turn - a); if (a > arc && d * Math.sin(Math.min(off, Math.PI / 2)) > t) return false; }
    for (let i = 1; i < at.length; i++) {
      const [ra, ya] = at[i - 1], [rb, yb] = at[i];
      if (y < Math.min(ya, yb) - t || y > Math.max(ya, yb) + t) continue;
      if (d <= (ya === yb ? Math.max(ra, rb) : ra + (rb - ra) * Math.min(1, Math.max(0, (y - ya) / (yb - ya)))) + t) return true;
    }
    return false;
  } };
}
/** An outline pulled up, with holes; or drawn over into the outline `top`. */
function prism(poly, holes, high, top) {
  const all = [...poly, ...(top ?? [])], [xs, zs] = [0, 1].map((k) => all.map((p) => p[k])), points = [poly, ...holes].flat();
  const straight = !top && [poly, ...holes].every((q) => q.every((p, i) => { const n = q[(i + 1) % q.length]; return p[0] === n[0] || p[1] === n[1]; }));
  return { lo: [Math.min(...xs), 0, Math.min(...zs)], hi: [Math.max(...xs), high, Math.max(...zs)], ...(straight ? { cuts: [points.map((p) => p[0]), [], points.map((p) => p[1])] } : {}), has: ([x, y, z], t) => {
    if (y < -t || y > high + t) return false;
    const k = Math.min(1, Math.max(0, y / high)), p = [x, z], out = top ? poly.map((a, i) => a.map((v, j) => v + (top[i][j] - v) * k)) : poly;
    return (within(p, out) || toEdge(p, out) <= t) && !holes.some((q) => within(p, q) && toEdge(p, q) > t);
  } };
}
/** Two legs and a round over them, as wide as the page draws it. */
function arch([w, high, d], arc) {
  const thick = Math.min(w, high) * 0.18, spring = high - w / 2, [s, c] = arc >= Math.PI - 1e-6 ? [1, 0] : [Math.sin(arc / 2), Math.cos(arc / 2)], inner = w / 2 - thick;
  const under = (x, y, r, t) => (y <= spring + r * c ? Math.abs(x) <= r * s + t : Math.hypot(x, y - spring) <= r + t);
  return { lo: [(-w / 2) * s, -high / 2, -d / 2], hi: [(w / 2) * s, high / 2, d / 2], cutsToo: [[-inner * s, inner * s], [spring + inner * c - high / 2], []],
    has: ([x, y, z], t) => Math.abs(z) <= d / 2 + t && Math.abs(y) <= high / 2 + t && under(x, y + high / 2, w / 2, t) && !under(x, y + high / 2, inner, -t) };
}

/** A shape about its `at`, before its turn: its box, whether `[x, y, z]` is in it (`t` mm to spare), and where its edges
 *  run straight along x, y and z: `cuts` when all of them do, `cutsToo` when some do. */
function form(s) {
  const r = s.r ?? 500, h = s.h ?? 1000, arc = s.arc === undefined ? 2 * Math.PI : Math.abs(s.arc) * RAD;
  switch (s.kind) {
    case 'cyl': return round([[r, -h / 2], [s.r2 ?? r, h / 2]], arc);
    case 'cone': return round([[r, -h / 2], [0, h / 2]], arc);
    case 'lathe': return round((s.profile ?? [[500, 0], [500, 1000]]).map((p) => [Math.max(0, p[0]), p[1]]), arc);
    case 'sphere': return round(Array.from({ length: 13 }, (_, i) => { const a = (Math.PI * i) / 12; return [r * Math.sin(a), -r * Math.cos(a)]; }), arc, -Math.PI / 2);
    case 'capsule': return { lo: [-r, -h / 2 - r, -r], hi: [r, h / 2 + r, r], has: ([x, y, z], t) => Math.hypot(x, Math.max(0, Math.abs(y) - h / 2), z) <= r + t };
    case 'extrude': return prism(s.polygon ?? [[0, 0], [1000, 0], [0, 1000]], s.holes ?? [], s.h ?? 200);
    case 'loft': return prism(s.polygon, [], h, s.top);
    case 'arch': return arch(s.size ?? [2000, 2000, 300], s.arc === undefined ? Math.PI : arc);
    default: {
      const [w, y1, d] = s.size ?? [1000, 1000, 1000], box = { lo: [-w / 2, -y1 / 2, -d / 2], hi: [w / 2, y1 / 2, d / 2] };
      const has = ([x, y, z], t) => Math.abs(x) <= w / 2 + t && Math.abs(y) <= y1 / 2 + t && Math.abs(z) <= d / 2 + t;
      return s.kind === 'wedge' ? { ...box, has: (p, t) => has(p, t) && p[1] <= y1 / 2 - (y1 * (p[2] + d / 2)) / d + t } : { ...box, cuts: [[], [], []], has };
    }
  }
}

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
/** The curve a page runs through a sweep's points (a centripetal Catmull-Rom curve), as short straight pieces. */
function curve(points) {
  if (points.length < 3) return points;
  const all = [mix(points[0], points[1], -1), ...points, mix(points.at(-1), points.at(-2), -1)], out = [points[0]];
  for (let i = 1; i + 2 < all.length; i++) {
    const p = all.slice(i - 1, i + 3), t = [0];
    for (let k = 1; k < 4; k++) t.push(t[k - 1] + Math.max(1e-6, Math.sqrt(Math.hypot(...p[k].map((v, j) => v - p[k - 1][j])))));
    for (let n = 1; n <= 6; n++) {
      const u = t[1] + ((t[2] - t[1]) * n) / 6, at = (a, b, ta, tb) => mix(a, b, (u - ta) / (tb - ta));
      const [a1, a2, a3] = [0, 1, 2].map((k) => at(p[k], p[k + 1], t[k], t[k + 1]));
      out.push(at(at(a1, a2, t[0], t[2]), at(a2, a3, t[1], t[3]), t[1], t[2]));
    }
  }
  return out.filter((p, i) => i === 0 || i === out.length - 1 || Math.hypot(...mix(out[i - 1], out[i + 1], 0.5).map((v, k) => v - p[k])) > 4);
}
/** `[x, y, z]` turned as the page turns a shape: roll, then pitch, then yaw. */
function turned([x, y, z], s) {
  const [p, w, r] = [s.pitch, s.yaw, s.roll].map((v) => (Number(v) || 0) * RAD), x1 = x * Math.cos(r) - y * Math.sin(r), y1 = x * Math.sin(r) + y * Math.cos(r);
  const y2 = y1 * Math.cos(p) - z * Math.sin(p), z2 = y1 * Math.sin(p) + z * Math.cos(p);
  return [x1 * Math.cos(w) + z2 * Math.sin(w), y2, -x1 * Math.sin(w) + z2 * Math.cos(w)];
}
const scaleOf = (s) => (Array.isArray(s.scale) ? s.scale : [1000, 1000, 1000]).map((v) => Math.abs(Number(v)) / 1000 || 0.001);

/** A shape as shapes that stand about a point: what runs along a line (a sweep, a bent round) in straight pieces, and what
 *  goes from one point to another turned along them. */
function simple(s) {
  const bar = (a, b, r) => { const d = b.map((v, k) => v - a[k]), h = Math.hypot(...d); return h < 1 ? [] : [{ kind: 'cyl', r, h, at: mix(a, b, 0.5), pitch: Math.acos(d[1] / h) / RAD, yaw: Math.atan2(d[0], d[2]) / RAD }]; };
  if (!Array.isArray(s.at) && s.from && s.to) return bar(s.from, s.to, s.r ?? 50).map((b) => ({ ...s, ...b, kind: s.kind, h: s.h ?? b.h }));
  if (!['sweep', 'torus', 'ring'].includes(s.kind)) return [s];
  const k = scaleOf(s), at = s.at ?? [0, 0, 0], r = s.r ?? 500, arc = s.arc === undefined ? 2 * Math.PI : s.arc * RAD, n = Math.max(3, Math.ceil((Math.abs(arc) / Math.PI) * 8));
  const line = s.kind === 'sweep' ? curve(s.path) : Array.from({ length: n + 1 }, (_, i) => { const a = (arc * i) / n, [c, d] = [r * Math.cos(a), r * Math.sin(a)]; return s.kind === 'torus' ? [c, d, 0] : [c, 0, d]; });
  const thick = (s.kind === 'sweep' ? (s.profile ? Math.max(...s.profile.flat().map(Math.abs)) : s.r ?? 50) : s.r2 ?? 100) * Math.max(...k);
  const put = line.map((p) => turned(p.map((v, i) => v * k[i]), s).map((v, i) => v + at[i]));
  return put.slice(1).flatMap((p, i) => bar(put[i], p, thick));
}

// ------------------------------------------------------------------ one shape as boxes

/** Along one axis, where the pieces of a shape end: at its own edges, and what is curved or slanted in steps. */
function linesOf(lo, hi, own, straight) {
  const at = [...new Set([lo, hi, ...own.filter((v) => v > lo && v < hi)].map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v - a[i - 1] > 0.5);
  if (at.length < 2) return [lo, lo + Math.max(1, hi - lo)];
  const step = Math.max(80, (hi - lo) / 24);
  return straight ? at : at.flatMap((v, i) => { if (i === 0) return [v]; const a = at[i - 1], n = Math.ceil((v - a) / step); return Array.from({ length: n }, (_, m) => a + ((v - a) * (m + 1)) / n); });
}
/** The rows of one shape, in the frame its yaw turns. */
function rowsOf(s) {
  const f = form(s), k = scaleOf(s), at = s.at ?? [0, 0, 0], yaw = Number(s.yaw) || 0, lean = { pitch: s.pitch, roll: s.roll };
  const [p, r] = [s.pitch, s.roll].map((v) => (Number(v) || 0) * RAD), square = [p, r].every((a) => near(Math.sin(2 * a), 0, 1e-3));
  const ends = [0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => turned([[f.lo, f.hi][x][0] * k[0], [f.lo, f.hi][y][1] * k[1], [f.lo, f.hi][z][2] * k[2]], lean))));
  const lo = [0, 1, 2].map((i) => Math.min(...ends.map((c) => c[i]))), hi = [0, 1, 2].map((i) => Math.max(...ends.map((c) => c[i])));
  // where its own edges come to lie, turned by quarters; and the heights a body asks about
  const own = [[], [STEP - at[1], TALL + STEP - at[1]], []], straight = square && !!f.cuts;
  if (square) (f.cuts ?? f.cutsToo ?? []).forEach((list, i) => { const j = turned([0, 1, 2].map((q) => (q === i ? 1 : 0)), lean).findIndex((v) => Math.abs(v) > 0.5); for (const v of list) own[j].push(turned([0, 1, 2].map((q) => (q === i ? v * k[i] : 0)), lean)[j]); });
  const lines = [0, 1, 2].map((i) => linesOf(lo[i], hi[i], own[i], straight));
  const [cp, sp, cr, sr] = [Math.cos(p), Math.sin(p), Math.cos(r), Math.sin(r)], least = Math.min(...k);
  const has = (x, y, z, t) => { const y1 = y * cp + z * sp, z1 = -y * sp + z * cp; return f.has([(x * cr + y1 * sr) / k[0], (-x * sr + y1 * cr) / k[1], z1 / k[2]], t / least); };
  const full = (...cell) => {
    const [x, y, z] = cell.map((n, i) => [0.25, 0.75].map((q) => lines[i][n] + (lines[i][n + 1] - lines[i][n]) * q)), t = straight ? 0 : Math.min(x[1] - x[0], y[1] - y[0], z[1] - z[0]) / 2;
    return x.some((a) => y.some((b) => z.some((c) => has(a, b, c, t))));
  };
  const [nx, ny, nz] = lines.map((l) => l.length - 1), runs = new Map(), rows = [], [c, d] = [Math.cos(yaw * RAD), Math.sin(yaw * RAD)];
  for (let i = 0; i < nx; i++) for (let l = 0; l < nz; l++) for (let j = 0; j < ny; j++) {
    if (!full(i, j, l)) continue;
    let e = j + 1; while (e < ny && full(i, e, l)) e++;
    const key = j * (ny + 1) + e; if (!runs.has(key)) runs.set(key, new Set());
    runs.get(key).add(i * nz + l); j = e;
  }
  for (const [key, cells] of runs) {
    const j = Math.floor(key / (ny + 1)), e = key % (ny + 1);
    while (cells.size) { // the widest rectangle from the first cell left
      const first = Math.min(...cells), i = Math.floor(first / nz), l = first % nz; let u = l + 1, v = i + 1;
      while (u < nz && cells.has(i * nz + u)) u++;
      while (v < nx && Array.from({ length: u - l }, (_, q) => v * nz + l + q).every((q) => cells.has(q))) v++;
      for (let a = i; a < v; a++) for (let b = l; b < u; b++) cells.delete(a * nz + b);
      const [x0, x1, z0, z1] = [lines[0][i], lines[0][v], lines[2][l], lines[2][u]], [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
      rows.push([at[0] + mx * c + mz * d, at[2] - mx * d + mz * c, (x1 - x0) / 2, (z1 - z0) / 2, yaw, at[1] + lines[1][j], at[1] + lines[1][e]]);
    }
  }
  return rows;
}

// ------------------------------------------------------------------ is there a way?

/** What a body meets of `rows`, over the floor they give it: `{ floor, stands }`. A low wide box is stepped onto (`up`) only on
 *  the open ground of a world whose land has heights; on a floor, and where the land is one plane, it is stepped over up to
 *  STRIDE and walked round above that (the world's own rule). So a way is looked for first with nothing stepped onto. */
function met(rows, tall = TALL, up = true) {
  const low = (r) => up && r[6] <= STEP && Math.min(r[2], r[3]) * 2 >= STOOD_ON, floor = Math.max(0, ...rows.filter(low).map((r) => r[6]));
  return { floor, stands: rows.filter((r) => !low(r) && r[6] - floor > STRIDE && r[5] - floor < tall) };
}
/** Whether a body `half` mm to each side goes from one side of `plan` (`[x0, z0, w, d]`) to the one opposite, between `rows`
 *  and all of it within the plan: past the thing's edge is round it, not through. */
function way(rows, plan, half = HALF, tall = TALL, up = true) {
  const walls = met(rows, tall, up).stands.map(([cx, cz, hx, hz, yaw]) => [cx, cz, hx, hz, Math.cos(yaw * RAD), Math.sin(yaw * RAD)]);
  const free = (x, z) => walls.every(([cx, cz, hx, hz, c, s]) => { const u = x - cx, v = z - cz; return Math.hypot(Math.max(0, Math.abs(u * c - v * s) - hx), Math.max(0, Math.abs(u * s + v * c) - hz)) >= half; });
  const step = Math.max(20, Math.max(plan[2], plan[3]) / 160);
  return [0, 1].some((along) => {
    const [from, long, side, wide] = [plan[along], plan[2 + along], plan[1 - along] + half, plan[3 - along] - 2 * half];
    if (wide < 0) return false;
    const nl = Math.ceil(long / step) + 1, nw = Math.ceil(wide / step) + 1, seen = new Uint8Array(nl * nw), list = [];
    const go = (i, l) => {
      if (i < 0 || l < 0 || i >= nl || l >= nw || seen[i * nw + l]) return;
      seen[i * nw + l] = 1;
      const a = from + (long * i) / Math.max(1, nl - 1), b = side + (wide * l) / Math.max(1, nw - 1);
      if (along ? free(b, a) : free(a, b)) list.push(i * nw + l);
    };
    for (let l = 0; l < nw; l++) go(0, l);
    while (list.length) {
      const q = list.pop(), i = Math.floor(q / nw), l = q % nw;
      if (i === nl - 1) return true;
      go(i, l - 1); go(i, l + 1); go(i - 1, l); go(i + 1, l); // onwards first
    }
    return false;
  });
}
/** The ground under `rows`: `[x0, z0, w, d]`. */
function planOf(rows) {
  const ends = [0, 1].map((k) => rows.flatMap((r) => { const [c, s] = [Math.abs(Math.cos(r[4] * RAD)), Math.abs(Math.sin(r[4] * RAD))], half = k ? r[2] * s + r[3] * c : r[2] * c + r[3] * s; return [r[k] - half, r[k] + half]; }));
  const lo = ends.map((e) => Math.min(...e));
  return [...lo, ...ends.map((e, k) => Math.max(1, Math.max(...e) - lo[k]))];
}

// ------------------------------------------------------------------ fewer boxes

const volume = (r) => 4 * r[2] * r[3] * (r[6] - r[5]);
/** Two rows of one turn as the one box round both: how much air that shuts in, whether they touch, and whether they
 *  stand in a line with no room for a body between. */
function both(a, b) {
  const c = Math.cos(a[4] * RAD), s = Math.sin(a[4] * RAD), [p, q] = [a, b].map((r) => [r[0] * c - r[1] * s, r[0] * s + r[1] * c]);
  const span = (k) => [Math.min(p[k] - a[2 + k], q[k] - b[2 + k]), Math.max(p[k] + a[2 + k], q[k] + b[2 + k])], [x, z] = [span(0), span(1)], [mx, mz] = [(x[0] + x[1]) / 2, (z[0] + z[1]) / 2];
  const row = [mx * c + mz * s, -mx * s + mz * c, (x[1] - x[0]) / 2, (z[1] - z[0]) / 2, a[4], Math.min(a[5], b[5]), Math.max(a[6], b[6])];
  const over = (k) => Math.min(p[k] + a[2 + k], q[k] + b[2 + k]) - Math.max(p[k] - a[2 + k], q[k] - b[2 + k]), high = Math.min(a[6], b[6]) - Math.max(a[5], b[5]);
  const shared = Math.max(0, over(0)) * Math.max(0, over(1)) * Math.max(0, high), level = near(a[5], b[5], 100) && near(a[6], b[6], 100);
  return { row, touch: over(0) > -20 && over(1) > -20, air: volume(row) - volume(a) - volume(b) + shared, narrow: level && [0, 1].some((k) => near(p[k], q[k], 50) && near(a[2 + k], b[2 + k], 50) && -over(1 - k) < 2 * HALF) };
}
/** A row with its turn between 0 and a quarter, so that rows alike but for quarters compare. */
function upright([cx, cz, hx, hz, yaw, y0, y1]) {
  let y = ((yaw % 180_000) + 180_000) % 180_000, wide = [hx, hz];
  if (y >= 89_999) { y -= 90_000; wide = [hz, hx]; }
  return [cx, cz, ...wide, near(y, 0, 1) || near(y, 90_000, 1) ? 0 : y, Math.max(0, y0), y1];
}
/** `rows` joined where the box round two holds no air, or no body fits between them; then, while there are more than
 *  enough, the two that shut in the least, as long as the way stays open. Null when they stay too many: `squares`. */
function joined(rows, plan, up) {
  const list = rows.map(upright).filter((r) => r[6] - r[5] >= 1), stays = (i, j, row) => (asked += list.length) < ASKED_MOST && way(list.filter((_, k) => k !== i && k !== j).concat([row]), plan, HALF, TALL, up);
  let asked = 0;
  const put = (i, j, row) => { list.splice(j, 1); list.splice(i, 1, row); };
  const pair = (i, j) => {
    if (!near(list[i][4], list[j][4], 1)) return null;
    const b = both(list[i], list[j]), over = b.row[5] >= TALL + STEP; // over everybody's head only the underside counts
    return { ...b, i, j, free: b.narrow || b.air <= 0.02 * volume(b.row) || (over && b.touch && near(list[i][5], list[j][5], 100)), cost: b.air * (over ? 0.1 : 1) };
  };
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const b = pair(i, j);
      if (b?.free && (b.air < 1 || stays(i, j, b.row))) { put(i, j, b.row); again = true; j = i; }
    }
  }
  if (list.length > JOINED_MOST) return null;
  while (list.length > BOXES_ENOUGH) {
    const pairs = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const b = pair(i, j); if (b) pairs.push(b); }
    const best = pairs.sort((a, b) => a.cost - b.cost).slice(0, 40).find((b) => stays(b.i, b.j, b.row));
    if (!best) break;
    put(best.i, best.j, best.row);
  }
  return list.length <= BOXES_MOST ? list : null;
}

/** Many small or leaning pieces (a gate grown over with vines) as few boxes: the squares of the ground where a body would
 *  meet one, those side by side as one box up to the highest; what hangs over everybody's head as one, and what is stepped
 *  onto as one. A square is solid as a whole, so the way comes out a little narrower than drawn. Null when that shuts it. */
function squares(rows, plan, up) {
  const { floor, stands } = met(rows, TALL, up), over = rows.filter((r) => r[5] - floor >= TALL), low = rows.filter((r) => r[6] <= (up ? floor : STRIDE));
  const round = (some) => { const [x, z, w, d] = planOf(some); return [x + w / 2, z + d / 2, w / 2, d / 2, 0, Math.max(0, Math.min(...some.map((r) => r[5]))), Math.max(...some.map((r) => r[6]))]; };
  for (const n of SQUARES) {
    const a = Math.max(plan[2], plan[3]) / n, [nx, nz] = [plan[2], plan[3]].map((v) => Math.max(1, Math.ceil(v / a - 1e-6))), top = new Map(), list = [];
    for (const [cx, cz, hx, hz, yaw, , y1] of stands) {
      const c = Math.cos(yaw * RAD), s = Math.sin(yaw * RAD), [ac, as] = [Math.abs(c), Math.abs(s)], far = [hx * ac + hz * as, hx * as + hz * ac], h = (a / 2) * (ac + as);
      const [i0, i1, l0, l1] = [cx - far[0] - plan[0], cx + far[0] - plan[0], cz - far[1] - plan[1], cz + far[1] - plan[1]].map((v) => Math.floor(v / a));
      for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) for (let l = Math.max(0, l0); l <= Math.min(nz - 1, l1); l++) {
        const u = plan[0] + (i + 0.5) * a - cx, v = plan[1] + (l + 0.5) * a - cz;
        if (Math.abs(u * c - v * s) < hx + h && Math.abs(u * s + v * c) < hz + h) top.set(i * nz + l, Math.max(top.get(i * nz + l) ?? 0, y1));
      }
    }
    // what hangs over a solid square is part of it
    const hangs = over.filter((r) => { const q = Math.floor((r[0] - plan[0]) / a) * nz + Math.floor((r[1] - plan[1]) / a), held = top.has(q); if (held) top.set(q, Math.max(top.get(q), r[6])); return !held; });
    while (top.size) {
      const q = Math.min(...top.keys()), i = Math.floor(q / nz), l = q % nz;
      let u = l + 1, v = i + 1, high = 0;
      while (u < nz && top.has(i * nz + u)) u++;
      while (v < nx && Array.from({ length: u - l }, (_, k) => v * nz + l + k).every((k) => top.has(k))) v++;
      for (let x = i; x < v; x++) for (let z = l; z < u; z++) { high = Math.max(high, top.get(x * nz + z)); top.delete(x * nz + z); }
      list.push([plan[0] + ((i + v) / 2) * a, plan[1] + ((l + u) / 2) * a, ((v - i) / 2) * a, ((u - l) / 2) * a, 0, floor, high]);
    }
    if (hangs.length) list.push(round(hangs));
    if (low.length) list.push(round(low));
    if (list.length <= BOXES_MOST && way(list, plan, HALF, TALL, up)) return list;
  }
  return null;
}

// ------------------------------------------------------------------ the record

/** Where a record says itself how it is walked, carried or moved, nothing is worked out for it. */
const SAYS = ['solids_mm', 'floors', 'stairs', 'ladders', 'deck', 'border', 'doorway'], MOVES = ['roams', 'vehicle', 'ride', 'building', 'areas'];
const carried = (e) => Object.values(e.points ?? {}).some((p) => p?.role === 'grip') || !!e.forms?.take || !!e.state?.carry_crew || !!e.state?.hold_crew;
const metres = (v) => Math.round(v / 10) / 100;

/**
 * `{ record, walk }`: the record with its walk boxes when it lists none and leaves a body a way through, and in words what
 * of it is solid. `walk` is null for one that says that itself, or is drawn from a model, or is stepped onto.
 */
export function walkedThrough(record) {
  const g = record?.geometry, size = g?.bounds_mm, shapes = shapesOf(record);
  if (record?.owner !== 'thing' || !Array.isArray(size) || size[1] <= STEP || !shapes.length || SAYS.some((k) => g[k] !== undefined) || MOVES.some((k) => record[k] !== undefined) || typeof record.looks?.model === 'string' || carried(record)) return { record, walk: null };
  const parts = shapes.flatMap(simple), closed = { record, walk: `solid as one box, ${size.map(metres).join(' x ')} m: Souls go round it` };
  const pieces = parts.flatMap((s) => rowsOf(s)), plan = planOf(pieces);
  if (!way(pieces, plan)) return closed;
  const fit = (up) => {
    if (!way(pieces, plan, HALF, TALL, up)) return null;
    const rows = ((pieces.length <= PIECES_MOST && joined(pieces, plan, up)) || squares(pieces, plan, up))?.map(([cx, cz, hx, hz, yaw, y0, y1]) => [cx, cz, Math.max(1, hx), Math.max(1, hz), yaw, y0, Math.max(Math.round(y0) + 1, y1)].map(Math.round));
    return rows?.length && way(rows, plan, HALF, TALL, up) ? rows : null;
  };
  const wideOf = (some, up) => {
    let [least, most] = [HALF, Math.max(plan[2], plan[3])];
    while (most - least > 10) { const half = (least + most) / 2; if (way(some, plan, half, TALL, up)) least = half; else most = half; }
    return least;
  };
  // the way that holds everywhere, but where it is only the edge beside a floor one is meant to step up to
  const [level, stepped] = [false, true].map(fit), wides = [level && wideOf(level, false), stepped && wideOf(stepped, true)];
  const up = !level || (!!stepped && wides[0] < 0.9 * wides[1]), rows = up ? stepped : level, least = wides[+up];
  if (!rows) return closed;
  // as high as the lowest of what hangs over the way
  const { floor } = met(rows, TALL, up), over = [...new Set(rows.map((r) => r[5] - floor).filter((y) => y >= TALL))].sort((a, b) => a - b).find((y) => !way(rows, plan, HALF, y + 1, up));
  const wide = metres(2 * least);
  return { record: { ...record, geometry: { ...g, solids_mm: rows } }, walk: `open: a Soul walks through it, ${wide} m wide${over === undefined ? '' : ` and ${metres(over)} m high`}${up ? `, up a step of ${metres(floor)} m, which they take on open ground that has hills; on a floor, or where the ground is flat all over, they go round it: a sill of ${metres(STRIDE)} m or less is stepped over everywhere` : ''}; the rest is solid (${rows.length} ${rows.length > 1 ? 'boxes' : 'box'})` };
}

/** A batch's definitions, each with its walk boxes: `{ ops, walk }`, what of each kind is solid, in words, or null. */
export function walkedOps(ops) {
  const said = {}, out = ops.map((o) => {
    if (o?.op !== 'define') return o;
    let was = o.entry;
    if (typeof was === 'string') try { was = JSON.parse(was); } catch { return o; } // the world says what is wrong with it
    const { record, walk } = walkedThrough(was);
    if (walk) said[record.kind] = walk;
    return record === was ? o : { ...o, entry: typeof o.entry === 'string' ? JSON.stringify(record) : record };
  });
  return { ops: out, walk: Object.keys(said).length ? said : null };
}
