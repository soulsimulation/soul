// What of a thing drawn from shapes is in a walker's way, written into its record as `geometry.solids_mm`, so that a house
// from shapes is gone into by its door and an awning is walked under. Without them the world takes the whole of it for one
// closed box. What a record says itself is left as it is.

import { boxOf, shapesOf, shownAtFirst } from './kind.mjs';
import { walkBoxes } from './models/walk-boxes.mjs';

/** mm: what is lower is stepped on, what is higher is walked under (`sim::ground`: BODY_LOW, BODY_HIGH); half the smallest body. */
const LOW = 220, HIGH = 1_800, HALF = 200;
/** mm: a Soul of the common size needs 680 between two boxes, a tall one a little over 900 (its radius and 60 to spare, each side). */
export const DOOR_MM = 700, WIDE_MM = 950;
/** What stands no higher is walked over as if it were not there; a floor higher than that hides the feet of who stands in the house. */
const FLOOR = 110;
/** The most walk boxes (models/walk-boxes.mjs): what is left out then is the smallest. */
const MOST = 48;
/** Under this across there is nothing to go into or under: such a thing stays one box. */
const LEAST = 700;
/** Records that say in another way how they are walked, or that are moved or carried about. */
const SAYS = ['solids_mm', 'floors', 'stairs', 'ladders', 'deck', 'border', 'doorway', 'tops'], GOES = ['roams', 'vehicle', 'ride', 'building', 'crew'];
const carried = (e) => !!e.forms?.take || !!e.state?.carry_crew || !!e.state?.hold_crew || Object.values(e.points ?? {}).some((p) => p?.role === 'grip');

// ---------------------------------------------------------------- shapes as triangles, as the page draws them (gen-mesh/kit.mesh.ts)

/** A net of points, row by row, as triangles; `ring` when each row closes. */
const net = (rows, ring = true) => rows.slice(1).flatMap((b, i) => rows[i].flatMap((_, j) => {
  const k = (j + 1) % b.length;
  return !ring && k === 0 ? [] : [[rows[i][j], b[j], b[k]], [rows[i][j], b[k], rows[i][k]]];
}));
const round = (n, f) => Array.from({ length: n }, (_, i) => f(Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI)));
/** Rows `[radius, height]` turned about the upright. */
const turned = (rows, n) => net(rows.map(([r, y]) => round(n, (c, s) => [r * s, y, r * c])));
/** An outline's own face, by its ears: `[a, b, c]` of its points. */
function ears(pts) {
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let left = [...pts], out = [];
  if (left.reduce((s, p, i) => s + p[0] * left[(i + 1) % left.length][1] - p[1] * left[(i + 1) % left.length][0], 0) < 0) left.reverse();
  while (left.length > 3) {
    const n = left.length, i = left.findIndex((b, k) => {
      const a = left[(k + n - 1) % n], c = left[(k + 1) % n];
      return area(a, b, c) > 0 && !left.some((p) => p !== a && p !== b && p !== c && area(a, b, p) >= 0 && area(b, c, p) >= 0 && area(c, a, p) >= 0);
    }), k = i < 0 ? 1 : i;
    out.push([left[(k + n - 1) % n], left[k], left[(k + 1) % n]]);
    left.splice(k, 1);
  }
  return left.length === 3 ? [...out, left] : out;
}
/** An outline drawn out from `lo` to `hi`; `at(p, t)` puts its point. */
const drawn = (pts, lo, hi, at) => [...net([lo, hi].map((t) => pts.map((p) => at(p, t)))), ...[lo, hi].flatMap((t) => ears(pts).map((f) => f.map((p) => at(p, t))))];
/** A round of radius `r` along points: each stretch a square prism turned to it, wide as the round is. */
const along = (path, r) => path.slice(1).flatMap((b, i) => {
  const a = path[i], d = b.map((v, k) => v - a[k]), l = Math.hypot(...d) || 1, u = d.map((v) => v / l), p = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (m, n) => [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]], s0 = cross(u, p), sl = Math.hypot(...s0), s = s0.map((v) => v / sl), t = cross(u, s);
  return net([a, b].map((q) => round(8, (c, e) => q.map((v, k) => v + r * (c * s[k] + e * t[k])))));
});

/** One shape's triangles about its own middle, mm. */
function bare(s) {
  const n = Math.max(8, Math.min(s.segments ?? 10, 24)), r = s.r ?? 500, h = s.h ?? 1000, [w, y, d] = s.size ?? [1000, 1000, 1000];
  const arc = (Number(s.arc ?? 360_000) * Math.PI) / 180_000, half = (f) => Array.from({ length: 7 }, (_, i) => f((i / 6) * Math.PI));
  switch (s.kind) {
    case 'cyl': return turned([[0, -h / 2], [r, -h / 2], [s.r2 ?? r, h / 2], [0, h / 2]], n);
    case 'cone': return turned([[0, -h / 2], [r, -h / 2], [0, h / 2]], n);
    case 'capsule': return turned(half((a) => [r * Math.sin(a), -r * Math.cos(a) + (a > Math.PI / 2 ? h / 2 : -h / 2)]), n);
    case 'sphere': return turned(half((a) => [r * Math.sin(a), -r * Math.cos(a)]), n);
    case 'lathe': return turned(s.profile ?? [[500, 0], [500, 1000]], n);
    case 'ring': case 'torus': {
      const t = s.r2 ?? 100, rows = Array.from({ length: n + 1 }, (_, i) => round(6, (c, e) => [(r + t * c) * Math.cos((i / n) * arc), (r + t * c) * Math.sin((i / n) * arc), t * e]));
      return s.kind === 'torus' ? net(rows) : net(rows).map((f) => f.map(([a, b, c]) => [a, -c, b]));
    }
    case 'extrude': return drawn(s.polygon ?? [[0, 0], [1000, 0], [0, 1000]], 0, s.h ?? 200, ([x, z], t) => [x, t, z]);
    case 'wedge': return drawn([[-d / 2, -y / 2], [d / 2, -y / 2], [-d / 2, y / 2]], -w / 2, w / 2, ([z, v], t) => [t, v, z]);
    case 'arch': {
      const thick = Math.min(w, y) * 0.18, inner = w / 2 - thick, spring = y - w / 2, bow = (q, back) => Array.from({ length: 9 }, (_, i) => { const a = ((back ? i : 8 - i) / 8) * Math.PI; return [q * Math.cos(a), spring + q * Math.sin(a)]; });
      return drawn([[-w / 2, 0], ...bow(w / 2), [w / 2, 0], [inner, 0], ...bow(inner, true), [-inner, 0]], -d / 2, d / 2, ([x, v], t) => [x, v - y / 2, t]);
    }
    case 'sweep': return along(s.path ?? [[0, 0, 0], [1000, 0, 0]], s.r ?? 50);
    default: return drawn([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], -y / 2, y / 2, ([x, z], t) => [x, t, z]);
  }
}

/** One shape's triangles where it stands: scaled, rolled, pitched, turned, put at its place. */
function standing(s) {
  if (Array.isArray(s.from) && Array.isArray(s.to)) return along([s.from, s.to], s.r ?? 50);
  const [p, y, r] = [s.pitch, s.yaw, s.roll].map((v) => ((Number(v) || 0) * Math.PI) / 180_000), k = (Array.isArray(s.scale) ? s.scale : [1000, 1000, 1000]).map((v) => Number(v) / 1000), at = s.at ?? [0, 0, 0];
  const [cp, sp, cy, sy, cr, sr] = [Math.cos(p), Math.sin(p), Math.cos(y), Math.sin(y), Math.cos(r), Math.sin(r)];
  return bare(s).map((f) => f.map((q) => {
    const [a, b, c] = q.map((v, i) => v * k[i]), x1 = a * cr - b * sr, y1 = a * sr + b * cr, y2 = y1 * cp - c * sp, z2 = y1 * sp + c * cp;
    return [x1 * cy + z2 * sy + at[0], y2 + at[1], -x1 * sy + z2 * cy + at[2]];
  }));
}
/** The corners of `shapes`, nine numbers a triangle, mm, in the thing's frame. */
export const cornersOf = (shapes) => shapes.flatMap(standing).flat(2);

// ---------------------------------------------------------------- how one gets in

const SIDES = [[0, 1, 'front'], [1, 0, 'right'], [0, -1, 'back'], [-1, 0, 'left']];
/**
 * Whether there is room inside what the walk boxes `rows` leave open, and the widest way to it: `{ room, wide, side }`,
 * mm; null where nothing stands round a room (a table, an awning on posts). Room 0 is a thing that fills its place. Its sides are the thing's own, front +z.
 */
export function wayIn(rows) {
  const walls = rows.filter(([, , , , , y0, y1]) => y1 > LOW && y0 < HIGH).map(([x, z, hx, hz, yaw]) => { const a = (yaw * Math.PI) / 180_000; return [x, z, hx, hz, Math.cos(a), Math.sin(a)]; });
  if (!walls.length) return null;
  const reach = walls.map(([, , hx, hz, c, s]) => [hx * Math.abs(c) + hz * Math.abs(s), hx * Math.abs(s) + hz * Math.abs(c)]), edge = (k, sign) => Math.max(...walls.map((b, i) => sign * b[k] + reach[i][k]));
  const x0 = -edge(0, -1), z0 = -edge(1, -1), w = edge(0, 1) - x0, d = edge(1, 1) - z0;
  const cell = Math.max(50, Math.max(w, d) / 120), rim = 2, nx = Math.ceil(w / cell) + 2 * rim, nz = Math.ceil(d / cell) + 2 * rim, n = nx * nz;
  const spot = (o) => [x0 + (Math.floor(o / nz) - rim + 0.5) * cell, z0 + ((o % nz) - rim + 0.5) * cell];
  const openAt = (x, z) => {
    let most = 9_999;
    if (x < x0 || z < z0 || x > x0 + w || z > z0 + d) return most;
    for (const [cx, cz, hx, hz, c, s] of walls) { const p = x - cx, q = z - cz; most = Math.min(most, Math.hypot(Math.max(Math.abs(p * c - q * s) - hx, 0), Math.max(Math.abs(p * s + q * c) - hz, 0))); }
    return most;
  }, free = Float32Array.from({ length: n }, (_, o) => openAt(...spot(o)));
  // inside: walls to be seen most ways round
  const inside = (o) => {
    let seen = 0;
    for (let k = 0; k < 16; k++) {
      const c = Math.cos((k / 8) * Math.PI), s = Math.sin((k / 8) * Math.PI);
      let i = Math.floor(o / nz) + 0.5, j = (o % nz) + 0.5;
      for (; i >= 0 && j >= 0 && i < nx && j < nz; i += c, j += s) if (free[Math.floor(i) * nz + Math.floor(j)] < cell / 2) { seen++; break; }
    }
    return seen >= 11;
  };
  const room = [];
  for (let o = 0; o < n; o++) if (free[o] >= HALF && inside(o)) room.push(o);
  if (room.length * cell * cell < 160_000) return free.reduce((c, f) => c + (f < 1 ? 1 : 0), 0) * cell * cell > 0.6 * w * d ? { room: 0, wide: 0, across: [w, d] } : null;
  // the widest way from outside: the cells in order of the room about them, each joined to its open neighbours
  const goal = room.reduce((a, b) => (free[b] > free[a] ? b : a)), up = Int32Array.from({ length: n }, (_, o) => o), top = (o) => { while (up[o] !== o) o = up[o] = up[up[o]]; return o; }, on = new Uint8Array(n);
  for (const o of [...free.keys()].sort((a, b) => free[b] - free[a])) {
    on[o] = 1;
    const i = Math.floor(o / nz), j = o % nz;
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (a >= 0 && b >= 0 && a < nx && b < nz && on[a * nz + b]) up[top(o)] = top(a * nz + b);
    if (on[goal] && on[0] && top(goal) === top(0)) {
      const [x, z] = spot(o), wide = 2 * Math.max(...[-0.5, 0, 0.5].flatMap((a) => [-0.5, 0, 0.5].map((b) => openAt(x + a * cell, z + b * cell))));
      if (wide < 2 * HALF) break;
      const out = ([a, b]) => (a * (x - x0 - w / 2)) / w + (b * (z - z0 - d / 2)) / d, [, , side] = SIDES.reduce((a, b) => (out(b) > out(a) ? b : a));
      return { room: room.length * cell * cell / 1e6, wide: Math.floor(wide / 50 + 0.1) * 50, side };
    }
  }
  return { room: room.length * cell * cell / 1e6, wide: 0, across: [w, d] };
}

/** What a maker should know of how a thing is walked whose walls are `rows`, in a line; undefined for a small or plain one. */
function walkSaid(rows, [w, h, d], { way = null, floor = 0, less = '' } = {}) {
  const n = rows.length, boxes = `${n} walk box${n === 1 ? '' : 'es'}`, m = (v) => `${v / 1000} m`, whole = isWhole(rows, [w, h, d]);
  if (whole && (Math.min(w, d) < 1_500 || h < HIGH)) return undefined;
  const need = `${m(DOOR_MM)} lets most Souls through, ${m(WIDE_MM)} all of them`, high = floor > FLOOR && floor <= LOW ? `; its floor is ${m(floor)} high and Souls stand on the ground in it: ${m(FLOOR)} or lower looks right` : '';
  if (way?.wide >= DOOR_MM) return `one can walk in from its ${way.side}, ${m(way.wide)} wide${way.wide < WIDE_MM ? ` (${need})` : ''}; ${boxes}${high}${less}`;
  if (way?.wide) return `closed to most Souls: its way in, at its ${way.side}, is only ${m(way.wide)} wide. ${need}; ${boxes}${high}${less}`;
  if (whole || way?.room || (way && Math.min(way.across[0] / w, way.across[1] / d) > 0.7 && Math.min(...way.across) >= 1_500 && h >= HIGH)) {
    return `closed all round: nobody can go in. ${floor > LOW ? `Its floor is ${m(floor)} high, a wall to Souls: make it ${m(FLOOR)} or lower. ` : ''}A way in is an opening from the ground up, 1.9 m high and ${m(WIDE_MM)} wide, with as much height inside${less}`;
  }
  return `Souls walk round its parts, between them and under what hangs above ${m(HIGH)}; ${boxes}${less}`;
}
/** How the thing whose walls are `rows` is gone into, and the line that says it: `{ way, walk }`. */
export function walkOf(rows, bounds, floor = 0) {
  const way = isWhole(rows, bounds) ? null : wayIn(rows);
  return { way, walk: walkSaid(rows, bounds, { way, floor, less: rows.length >= MOST ? `; as many as a thing may have, so its smallest parts may be walked through` : '' }) };
}
/** Whether `rows` are one box of the thing's whole size. */
const isWhole = (rows, [w, h, d]) => rows.length === 1 && rows[0][2] * 2 >= w * 0.9 && rows[0][3] * 2 >= d * 0.9 && rows[0][5] === 0 && rows[0][6] >= h * 0.9;

// ---------------------------------------------------------------- the record

/** `record` with its walk boxes where it has none, and what to say of them: `{ record, walk }`; as it is when it says how it is walked itself. */
export function withWalk(record) {
  const g = record?.geometry, bounds = g?.bounds_mm, shapes = record && typeof record === 'object' ? shapesOf(record) : [];
  if (!shapes.length || !Array.isArray(bounds) || bounds.length !== 3 || !bounds.every((v) => v > 0) || record.owner === 'place' || SAYS.some((k) => g[k] !== undefined) || GOES.some((k) => record[k] !== undefined) || carried(record)) return { record };
  if (bounds[1] <= LOW || Math.max(bounds[0], bounds[2]) < LEAST) return { record };
  const seen = shapes.filter((s) => shownAtFirst(record, s));
  // What is lower than a step gets no box: on a slope, or on a floor, such a box would shut the house (the world cuts it as a wall).
  const box = new Map(seen.map((x) => [x, boxOf(x)])), walls = seen.filter((x) => box.get(x).hi[1] > LOW);
  const floor = Math.max(0, ...seen.map((x) => [box.get(x), x]).filter(([{ lo, hi }]) => hi[1] <= 1_000 && hi[1] - lo[1] <= hi[1] + 50 && hi[0] - lo[0] > bounds[0] * 0.6 && hi[2] - lo[2] > bounds[2] * 0.6).map(([{ hi }]) => Math.round(hi[1])));
  if (!walls.length) return { record };
  // a thing that stands off its own middle is read whole
  const wide = [0, 2].map((k) => { const far = 2 * Math.max(...walls.flatMap((x) => [-box.get(x).lo[k], box.get(x).hi[k]])); return far > bounds[k] + 100 ? Math.round(far) : bounds[k]; });
  const rows = walkBoxes(Float32Array.from(cornersOf(walls)), [wide[0], bounds[1], wide[1]]);
  const { walk, way } = walkOf(rows, bounds, floor);
  if (isWhole(rows, bounds)) return { record, ...(walk ? { walk } : {}) };
  // a room with a seat in it is not filled up as the room under a table is (`geometry.under`)
  return { record: { ...record, geometry: { ...g, solids_mm: rows, ...(way?.wide && g.under === undefined ? { under: 'open' } : {}) } }, walk };
}
