// The plan's geometry, pure: what a footprint on the ground stands in, and the free ones round a point. It reads no world
// and imports nothing, so that `space.mjs`, which asks the world, and `open-ground.mjs`, which weighs the spots, both take
// it from here and neither from the other. Metres; `[x, z]`; a polygon is its corners in order.

/** How far `free` searches, m; its step, m; a solid-less thing, m. */
export const FREE_M = 60, STEP_M = 1, THING_M = 0.5;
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
}));const discHits = (poly, c, r) => inside(poly, c) || offLine([...poly, poly[0]], c) < r;
export const r1 = (n) => Math.round(n * 10) / 10;
export const named = (x) => ({ id: String(x.id).replace(/\.(\d+)$/, '-$1'), name: x.name });

/** `where`: the room and areas holding the point, and the nearest things to it. */
export function whereOf(input) {
  const p = input.point;
  return {
    at: p.map(r1), ...(input.named ? { of: named(input.named) } : {}),
    room: input.rooms.filter((r) => inside(r.outline, p)).map(named)[0] ?? null,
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
