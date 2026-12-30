// The plan's geometry, pure: what a footprint on the ground stands in, and the free ones round a point. It reads no world
// and imports nothing, so that `space.mjs`, which asks the world, and `open-ground.mjs`, which weighs the spots, both take
// it from here and neither from the other. Metres; `[x, z]`; a polygon is its corners in order.

/** How far `free` searches, m; its step, m; a solid-less thing, m. */
export const FREE_M = 60, STEP_M = 1, THING_M = 0.5;
/** How far a tree's crown reaches over the ground round its trunk, m. */
export const CROWN_M = 2.5;
/** The most things `where` lists as nearest. */
const NEAREST = 6;

export function inside(poly, [x, z]) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r;
  }
  return r;
}
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
export const segs = (a, b, c, d) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
export const rectOf = ([x, z], [w, d]) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];
/** Whether two simple polygons overlap (an edge crosses, or one holds a corner of the other). */
export function overlap(p, q) {
  if (p.some((c) => inside(q, c)) || q.some((c) => inside(p, c))) return true;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) if (segs(p[i], p[(i + 1) % p.length], q[j], q[(j + 1) % q.length])) return true;
  return false;
}
/** Whether the polygon `p` lies wholly in the polygon `q`: no corner out of it, and no edge or corner of `q` in it (a U's thin wall). */
export const lies = (p, q) => p.every((c) => inside(q, c)) && !q.some((c) => inside(p, c)) && !p.some((a, i) => q.some((c, j) => segs(a, p[(i + 1) % p.length], c, q[(j + 1) % q.length])));
/** How far `p` is from the polyline `line`, m. */
export const offLine = (line, p) => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i], v = [b[0] - a[0], b[1] - a[1]], L = v[0] ** 2 + v[1] ** 2;
  const s = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / L)) : 0;
  return Math.hypot(p[0] - a[0] - s * v[0], p[1] - a[1] - s * v[1]);
}));
/** Spots on the edge of what `rings` draw together, a metre apart (further on a very long one), nearest `from` first:
 *  `[{ p, out }]`, `out` the way outside from there. Where two of them join is no edge. */
export function outsideOf(rings, from) {
  const all = [], long = rings.reduce((s, r) => s + r.reduce((l, c, i) => l + Math.hypot(r[(i + 1) % r.length][0] - c[0], r[(i + 1) % r.length][1] - c[1]), 0), 0), step = Math.max(1, long / 400);
  for (const ring of rings) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], v = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...v), n = Math.ceil(L / step);
    if (L < 1e-6) return;
    const t = [v[0] / L, v[1] / L], side = [-t[1], t[0]], at = (s, d, o) => [a[0] + s * t[0] + d * o[0], a[1] + s * t[1] + d * o[1]], out = inside(ring, at(L / 2, 0.01, side)) ? [t[1], -t[0]] : side;
    // the point of it nearest `from` too, so that halfway along a path is halfway along
    const near = Math.max(0, Math.min(L, (from[0] - a[0]) * t[0] + (from[1] - a[1]) * t[1]));
    for (const s of [near, ...Array.from({ length: n }, (_, k) => ((k + 0.5) * L) / n)]) if (!rings.some((r) => inside(r, at(s, 0.02, out)))) all.push({ p: at(s, 0, out), out });
  });
  const far = ({ p }) => Math.hypot(p[0] - from[0], p[1] - from[1]);
  return all.sort((s, q) => far(s) - far(q));
}
const discHits = (poly, c, r) => inside(poly, c) || offLine([...poly, poly[0]], c) < r;
export const r1 = (n) => Math.round(n * 10) / 10;
export const named = (x) => ({ id: String(x.id).replace(/\.(\d+)$/, '-$1'), name: x.name });

/** Of the rooms over each other at a point, the one on the floor of what was named; else the lowest. */
function roomOf(input, p) {
  const here = input.rooms.filter((r) => inside(r.outline, p)), floor = input.named?.floor;
  return (floor ? here.find((r) => r.floor === floor) : null) ?? here.sort((a, b) => (a.y ?? 0) - (b.y ?? 0))[0];
}

/** `where`: the room and areas holding the point, and the nearest things to it. */
export function whereOf(input) {
  const p = input.point;
  return {
    at: p.map(r1), ...(input.named ? { of: named(input.named) } : {}),
    room: [roomOf(input, p)].filter(Boolean).map(named)[0] ?? null,
    areas: input.areas.filter((a) => inside(a.outline, p)).map(named),
    nearest: input.things.filter((t) => !input.named || t.id !== input.named.id)
      .map((t) => ({ ...named(t), distance: r1(Math.hypot(t.p[0] - p[0], t.p[1] - p[1])), ...(t.soul ? { soul: true } : {}) }))
      .sort((a, b) => a.distance - b.distance).slice(0, NEAREST),
  };
}

/** The side of a cell of the plan's index, m; a box over more cells than WIDE_CELLS is checked by every footprint. */
const CELL_M = 4, WIDE_CELLS = 1024;
export const boxOf = (pts) => pts.reduce((b, [x, z]) => [Math.min(b[0], x), Math.min(b[1], z), Math.max(b[2], x), Math.max(b[3], z)], [Infinity, Infinity, -Infinity, -Infinity]);
export const meets = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
const cellsOf = (b) => [Math.floor(b[0] / CELL_M), Math.floor(b[1] / CELL_M), Math.floor(b[2] / CELL_M), Math.floor(b[3] / CELL_M)];
const indexes = new WeakMap();
/**
 * What fills or holds ground in a gather's answer (its fills, then its rooms, in that order), each with its box, in a
 * grid of CELL_M by box (souls#6733): a footprint is tested only against what its box meets, so `free` costs what the
 * ground it searches holds, not the whole world. Built once per gather's fills and rooms.
 */
function indexOf(input) {
  const had = indexes.get(input.fills);
  if (had?.rooms === input.rooms) return had;
  const items = [...input.fills.map((f) => ({ f, box: f.poly ? boxOf(f.poly) : [f.disc[0] - THING_M, f.disc[1] - THING_M, f.disc[0] + THING_M, f.disc[1] + THING_M] })),
    ...input.rooms.map((r) => ({ r, box: boxOf(r.outline) }))];
  const cells = new Map(), wide = [];
  items.forEach((it, i) => {
    it.i = i;
    const [x0, z0, x1, z1] = cellsOf(it.box);
    if ((x1 - x0 + 1) * (z1 - z0 + 1) > WIDE_CELLS) { wide.push(it); return; }
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
      const k = `${x},${z}`;
      if (cells.has(k)) cells.get(k).push(it); else cells.set(k, [it]);
    }
  });
  const ix = { rooms: input.rooms, cells, wide };
  indexes.set(input.fills, ix);
  return ix;
}

/** The items of the index `ix` whose cells the box meets, each once. */
function* itemsAt(ix, box) {
  const seen = new Set(ix.wide), [x0, z0, x1, z1] = cellsOf(box);
  yield* ix.wide;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (const it of ix.cells.get(`${x},${z}`) ?? []) if (!seen.has(it)) { seen.add(it); yield it; }
}
/** Whether an item fills some of the footprint `rect` (its box `box`): the asked-about thing aside, but not the solids on
 *  an outline asked about. */
function fillsAt(input, rect, box, { f, r, box: its }) {
  if (!meets(box, its)) return false;
  if (!f) return overlap(rect, r.outline);
  if (input.named && f.id === input.named.id && !f.over) return false;
  return f.poly ? overlap(rect, f.poly) : discHits(rect, f.disc, THING_M);
}

/** What fills a W x D footprint centred at `p` (axis-aligned), by id, the asked-about thing aside (not the solids on an
 *  outline asked about). */
export const blocking = (input, p, sz) => blockingPlan(input, rectOf(p, sz));
/** The same for the plan `rect` (its corners), turned as the thing is. */
export function blockingPlan(input, rect) {
  const box = boxOf(rect), out = new Map();
  for (const { f, r } of [...itemsAt(indexOf(input), box)].filter((it) => fillsAt(input, rect, box, it)).sort((a, b) => a.i - b.i)) {
    if (f) out.set(f.stand ? `${f.id}#${f.stand.point}` : f.id, { ...named(f), ...(f.stand ? { stand: f.stand } : {}) });
    else out.set(r.id, { ...named(r), room: true });
  }
  return [...out.values()];
}
/** Whether `blocking` gives anything, without the rest of it: what filled the last footprint is tried first, for it
 *  mostly fills the next one, a metre on, too. */
export function filled(input, p, sz) {
  const rect = rectOf(p, sz), box = boxOf(rect), ix = indexOf(input);
  if (ix.last && fillsAt(input, rect, box, ix.last)) return true;
  for (const it of itemsAt(ix, box)) if (fillsAt(input, rect, box, it)) { ix.last = it; return true; }
  return false;
}

/** `clear`: whether the footprint at the point is free, and what is in it. */
export function clearOf(input, sz) {
  const b = blocking(input, input.point, sz);
  return { at: input.point.map(r1), size: sz, clear: b.length === 0, blocked_by: b };
}

/**
 * `free`: the nearest free footprint, searched in square rings of STEP_M outward to FREE_M; null when none. Each spot
 * is tested where it is given, to the decimetre `at` says (soulsimulation/soulsimulation#8254: a spot tested 4 cm from
 * the one given stood a scene placed `--at` it 3 cm into a house, refused `scene.no-room` by the same test).
 */
export function freeOf(input, sz, most = FREE_M) {
  return freeAt(input, sz, most, freeSpots(input, sz, most).next().value);
}
export const freeAt = (input, sz, most, best) => (best ? { near: input.point.map(r1), size: sz, at: best.p, distance: r1(best.d) } : { near: input.point.map(r1), size: sz, at: null, within: most });

/** The footprints free on the plan, in the order `free` takes them: ring by ring outward, nearest first in a ring. */
export function* freeSpots(input, sz, most = FREE_M) {
  const [x0, z0] = input.point;
  for (let k = 0; k * STEP_M <= most; k++) {
    const ring = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const p = [r1(x0 + i * STEP_M), r1(z0 + j * STEP_M)], d = Math.hypot(p[0] - x0, p[1] - z0);
      if (d <= most && !filled(input, p, sz)) ring.push({ p, d });
    }
    yield* ring.sort((a, b) => a.d - b.d);
  }
}

/** The part of the ring `poly` inside the convex ring `cut`, corner by corner; what of `poly` runs double stays double. */
function within(poly, cut) {
  const way = Math.sign(cut.reduce((n, a, i) => n + cross(cut[0], a, cut[(i + 1) % cut.length]), 0)) || 1;
  let out = poly;
  cut.forEach((a, i) => {
    const b = cut[(i + 1) % cut.length], side = (p) => way * cross(a, b, p), ring = out;
    out = ring.flatMap((p, k) => {
      const q = ring[(k + 1) % ring.length], s = side(p), t = side(q), f = s / (s - t);
      return [...(s >= 0 ? [p] : []), ...((s > 0 && t < 0) || (s < 0 && t > 0) ? [[p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])]] : [])];
    });
  });
  return out;
}
const areaOf = (ring) => Math.abs(ring.reduce((n, [x, z], i) => { const [u, w] = ring[(i + 1) % ring.length]; return n + x * w - u * z; }, 0)) / 2;
const MM = 0.001;
/** A ring without points twice in a row and without lines that go somewhere and straight back. */
function tidy(ring) {
  for (let i = 0; ring.length > 3 && i < ring.length;) {
    const p = ring[(i + ring.length - 1) % ring.length], q = ring[i], r = ring[(i + 1) % ring.length], long = Math.hypot(r[0] - p[0], r[1] - p[1]);
    const same = Math.hypot(q[0] - p[0], q[1] - p[1]) < MM, back = (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1]) < 0 && long > MM && Math.abs(cross(p, r, q)) / long < MM;
    if (same || back) { ring = ring.filter((_, k) => k !== i); i = Math.max(0, i - 2); } else i++;
  }
  return ring;
}
/**
 * The ring `poly` less the convex ring `cut`, as one ring for whoever tells inside from outside by counting its lines
 * (`inside`, a page's plants): a notch where `cut` reaches its edge, else a hole, joined to the edge by a line that runs
 * there and back. `poly` itself when they don't meet, null when nothing is left.
 */
export function cutOut(poly, cut) {
  const hole = tidy(within(poly, cut)), gone = hole.length < 3 ? 0 : areaOf(hole);
  if (gone < 0.01) return poly;
  if (areaOf(poly) - gone < 0.01) return null;
  let best = { d: Infinity };
  poly.forEach((a, i) => hole.forEach((c, k) => {
    const b = poly[(i + 1) % poly.length], v = [b[0] - a[0], b[1] - a[1]], L = v[0] ** 2 + v[1] ** 2;
    const s = L ? Math.max(0, Math.min(1, ((c[0] - a[0]) * v[0] + (c[1] - a[1]) * v[1]) / L)) : 0, q = [a[0] + s * v[0], a[1] + s * v[1]], d = Math.hypot(c[0] - q[0], c[1] - q[1]);
    if (d < best.d - 1e-9) best = { d, i, k, q };
  }));
  const start = hole[best.k], back = [...hole.slice(best.k + 1), ...hole.slice(0, best.k)].reverse(); // against the way `poly` runs
  return tidy([...poly.slice(0, best.i + 1), best.q, start, ...back, start, best.q, ...poly.slice(best.i + 1)]);
}

export const rows = (v) => (Array.isArray(v) ? v : []);
/** The box `r` of a kind's record at `size` times the kind's own: all but its turn. */
export const large = (r, size) => (size === 1 ? r : r.map((v, k) => (k === 4 ? v : v * size)));
/** A thing's boxes, `[cx, cz, hx, hz, yaw mdeg, y0, y1]` mm in its own frame: its own solids, else its kind's, and the
 *  box its kind's bounds give, standing on its origin. Its own are as large as it is; its kind's are `size` times what the record says. */
export function boxesOf(entry, own, size = 1) {
  const g = entry?.geometry ?? {}, b = g.bounds_mm, its = rows(own).length > 0;
  const boxes = (its ? own : rows(g.solids_mm)).filter((r) => Array.isArray(r) && r.length >= 7).map((r) => r.slice(0, 7).map(Number)).map((r) => (its ? r : large(r, size)));
  if (Array.isArray(b) && b.length === 3) boxes.push(large([0, 0, Number(b[0]) / 2, Number(b[2]) / 2, 0, 0, Number(b[1])], size));
  // the tallest first: a thing that shows is known by it soonest
  return boxes.filter((r) => r.every(Number.isFinite)).sort((p, q) => q[6] - p[6]);
}
