// Where a car can stand in or by a place that no road runs through (soulsimulation/soulsimulation#11391): the middle of such
// a place is often taken, by a stall or a table, or shut off by them, and the world then looks for a way until the act's time
// is over. So the client looks at its own copy first: the ground a car of this size gets to from where it is, and on it a spot
// where the car fits as it arrives. The world still finds the way and has the last word; hills and water it alone knows.
//
// Metres on the ground, `[x, z]`.

import { BODY_HIGH, boxesOf, STEP, turn } from '../carry/carry.mjs';
import { placeOf } from '../daemon/reads.mjs';
import { inRing } from './place.mjs';
import { nearestOn } from './route.mjs';

/** The squares the ground is looked at in, m, how far round the place it is, and the widest stretch looked at. */
const CELL = 0.5, ROUND_M = 20, MOST_M = 160;
/** What a car keeps from a thing beside it on its way, m: first a way with ease, which the world finds in a second or two and
 *  where the car can stand any way round, then one it only just fits through, whose search can take all the act's time. */
const EASY = 1, SPARE = 0.3;
/** How far beside a place still is at it, m: as far as a drive's end may be from its goal (`THERE_M`). */
export const BESIDE_M = 6;
/** How near the place's edge a second try ends, and how far from the first one's goal, m. A car that near is at the place. */
export const EDGE_M = 3;
const OTHER_M = 4;
/** How far back along the way the car's heading at its end is read, in squares; and how much of it is driven straight in, m. */
const BACK = 6, STRAIGHT_M = 6;
/** A thing with no boxes of its own but its size: one larger than this says how far it is drawn, not what stands there, mm. */
const DRAWN = 20_000;

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far `p` is from the outline `ring`, 0 in it. */
export const gapTo = (ring, p) => (inRing(ring, p) ? 0 : nearestOn([{ line: [...ring, ring[0]] }], p).off);
/** How far `p` is from the way `row` drawn along a line, 0 on it; null for any other thing. */
export const gapToWay = (row, p) => (row?.line?.length > 1 ? Math.max(0, nearestOn([{ line: row.line.map((q) => q.map((v) => v / 1000)) }], p).off - (row.wide ?? 0) / 2000) : null);

/** The boxes of row `r` where it stands: `{ c, half, u }`, `u` the way its first side runs, and `sure`: they are its own boxes,
 *  not its size alone. A box is seven numbers; the ones an export wrote have two more behind them. */
function boxesAt(rows, kinds, r, memo) {
  const entry = kinds[r.entry ?? r.kind], own = Array.isArray(r.solids) ? r.solids : entry?.geometry?.solids_mm, b = entry?.geometry?.bounds_mm;
  if (!own?.length && (Array.isArray(own) || r.outline || r.line || !Array.isArray(b) || Math.max(b[0], b[2]) > DRAWN)) return [];
  const at = placeOf(rows, r.id, memo);
  return at ? boxesOf(at, { geometry: own ? { solids_mm: own.map((s) => (Array.isArray(s) ? s.slice(0, 7) : s)) } : { bounds_mm: b } }).map((x) => {
    const u = turn([x.inv[0], -x.inv[1], -x.inv[2], -x.inv[3]], [1, 0, 0]), l = Math.hypot(u[0], u[2]) || 1;
    return { c: x.c.map((v) => v / 1e6), half: x.half.map((v) => v / 1e6), u: [u[0] / l, u[2] / l], y: x.y, sure: Boolean(own) };
  }) : [];
}

/** Half the width and half the length of thing `row` from its own middle, m, the longer one its length; null with no size. */
export function sizeOf(kinds, row) {
  const still = { ...row, parent: undefined, pos: [0, 0, 0], rot: undefined }, boxes = boxesAt(new Map([[row.id, still]]), kinds, still);
  if (!boxes.length) return null;
  const reach = [0, 1].map((k) => Math.max(...boxes.map(({ c, half, u }) => Math.abs(c[k]) + Math.abs(u[k]) * half[0] + Math.abs(u[1 - k]) * half[1])));
  return [Math.min(...reach), Math.max(...reach)];
}

/** Whether a car of half size `half` standing at `p` along `way` (a unit vector) meets `box`, on the plan. */
function meets(box, p, way, half) {
  const v = [-way[1], way[0]], w = [-box.u[1], box.u[0]], d = [box.c[0] - p[0], box.c[1] - p[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  return [way, v, box.u, w].every((n) => Math.abs(dot(d, n)) < half[1] * Math.abs(dot(way, n)) + half[0] * Math.abs(dot(v, n)) + box.half[0] * Math.abs(dot(box.u, n)) + box.half[1] * Math.abs(dot(w, n)));
}
/** How far `p` is from `box`, 0 in it. */
const offBox = (box, p) => { const d = [p[0] - box.c[0], p[1] - box.c[1]], [a, b] = box.u; return Math.hypot(Math.max(Math.abs(d[0] * a + d[1] * b) - box.half[0], 0), Math.max(Math.abs(d[1] * a - d[0] * b) - box.half[1], 0)); };

/**
 * The spot for a car of half size `half` (`sizeOf`) that comes from `from` to the place with outline `ring` and middle
 * `middle`: `{ at }`, the middle where the car gets to it and fits, else a spot in the
 * place, near its middle and on the car's side, else the first on its way beside it, at most `BESIDE_M` off; one with ease anywhere of these before any it only just fits in. Where there is
 * none, `{ none: true, at }`, `at` the nearest it gets to the place, or null. `edge`: the second try, for a spot by the place's
 * edge and not by the point `edge`. `boxes`: what stands about.
 */
export function spotFor(o) {
  const easy = search(o, EASY);
  return easy.none ? search(o, SPARE) : easy;
}
function search({ ring, middle, from, half, boxes, edge = null }, spare) {
  // The ground between the car and the place too, where it is near enough: which side it comes from depends on what is between.
  const close = [0, 1].every((k) => Math.abs(from[k] - middle[k]) < MOST_M / 2 - ROUND_M), side = [0, 1].map((k) => [...ring, ...(close ? [from] : [])].map((p) => p[k])), lo = [], n = [];
  for (const k of [0, 1]) {
    const a = Math.max(Math.min(...side[k]) - ROUND_M, middle[k] - MOST_M / 2), b = Math.min(Math.max(...side[k]) + ROUND_M, middle[k] + MOST_M / 2);
    lo[k] = a; n[k] = Math.ceil((b - a) / CELL) + 1;
  }
  const at = (i) => [lo[0] + (i % n[0]) * CELL, lo[1] + Math.floor(i / n[0]) * CELL];
  const taken = new Uint8Array(n[0] * n[1]), clear = half[0] + spare;
  /** The squares about `p` within `r`. */
  const about = (p, r, each) => {
    const [a, b] = [0, 1].map((k) => [Math.max(0, Math.ceil((p[k] - r - lo[k]) / CELL)), Math.min(n[k] - 1, Math.floor((p[k] + r - lo[k]) / CELL))]);
    for (let z = b[0]; z <= b[1]; z++) for (let x = a[0]; x <= a[1]; x++) each(z * n[0] + x);
  };
  for (const b of boxes) if (b.sure) about(b.c, Math.hypot(...b.half) + clear, (i) => { if (!taken[i] && offBox(b, at(i)) < clear) taken[i] = 1; });
  const cost = new Float64Array(taken.length).fill(Infinity), back = new Int32Array(taken.length).fill(-1), heap = [];
  const push = (c, i) => { let k = heap.push([c, i]) - 1; while (k) { const up = (k - 1) >> 1; if (heap[up][0] <= heap[k][0]) break; [heap[up], heap[k]] = [heap[k], heap[up]]; k = up; } };
  const pop = () => {
    const top = heap[0], end = heap.pop();
    if (heap.length) { heap[0] = end; for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } }
    return top;
  };
  const seed = (i) => { const c = far(at(i), from); if (!taken[i] && c < cost[i]) { cost[i] = c; push(c, i); } };
  const spread = () => {
    while (heap.length) {
      const [c, i] = pop(), x = i % n[0], z = Math.floor(i / n[0]);
      if (c > cost[i]) continue;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const j = (z + dz) * n[0] + x + dx, to = c + Math.hypot(dx, dz) * CELL;
        if ((!dx && !dz) || x + dx < 0 || z + dz < 0 || x + dx >= n[0] || z + dz >= n[1] || taken[j] || to >= cost[j]) continue;
        cost[j] = to; back[j] = i; push(to, j);
      }
    }
  };
  about(from, half[1] + 2, seed);
  spread();
  // Farther off, or no way within this ground: it comes round from outside.
  if (!close || !cost.some((c, i) => c < Infinity && gapTo(ring, at(i)) <= BESIDE_M)) {
    for (let x = 0; x < n[0]; x++) { seed(x); seed((n[1] - 1) * n[0] + x); }
    for (let z = 0; z < n[1]; z++) { seed(z * n[0]); seed(z * n[0] + n[0] - 1); }
    spread();
  }
  /** Whether the car can stand on square `i`: it fits as it arrives there, and all along the last metres driven straight in,
   *  since it cannot turn on the spot between two stalls. */
  const fits = (i) => {
    const p = at(i), near = boxes.filter((b) => offBox(b, p) < Math.hypot(...half) + STRAIGHT_M + SPARE);
    if (!near.length) return true;
    if (spare === EASY && near.some((b) => offBox(b, p) < Math.hypot(...half) + SPARE)) return false;
    let j = i; for (let k = 0; k < BACK && back[j] >= 0; k++) j = back[j];
    const q = j === i ? from : at(j), l = far(p, q), way = [0, 1].map((k) => (p[k] - q[k]) / l), size = half.map((v) => v + SPARE / 2);
    const end = Math.min(STRAIGHT_M, far(p, from));
    if (!(l > 0)) return false;
    for (let m = 0; m <= end; m++) if (near.some((b) => meets(b, [p[0] - way[0] * m, p[1] - way[1] * m], way, size))) return false;
    return true;
  };
  const got = [];
  for (let i = 0; i < cost.length; i++) if (cost[i] < Infinity) got.push(i);
  const off = new Map(got.map((i) => [i, gapTo(ring, at(i))]));
  const first = (list, by) => { for (const i of list.sort((a, b) => by(a) - by(b))) if (fits(i)) return at(i).map((v) => Math.round(v * 100) / 100); return null; };
  if (edge) {
    const line = [{ line: [...ring, ring[0]] }];
    const by = first(got.filter((i) => off.get(i) <= EDGE_M && nearestOn(line, at(i)).off <= EDGE_M && far(at(i), edge) >= OTHER_M), (i) => cost[i]);
    return by ? { at: by } : { none: true, at: null };
  }
  if (first(got.filter((i) => far(at(i), middle) < CELL), (i) => far(at(i), middle))) return { at: middle };
  const spot = first(got.filter((i) => off.get(i) === 0), (i) => cost[i] + 2 * far(at(i), middle)) ?? first(got.filter((i) => off.get(i) > 0 && off.get(i) <= BESIDE_M), (i) => cost[i] + 2 * off.get(i));
  return spot ? { at: spot } : { none: true, at: first(got, (i) => off.get(i) * 1000 + cost[i]) };
}

/** `spotFor` for the thing `car` on the copy's `rows`; null where the car has no size to go by. */
export function spotIn(rows, kinds, { car, ring, middle, from, edge = null }) {
  const half = sizeOf(kinds, car);
  if (!half) return null;
  const memo = new Map(), boxes = [];
  const reach = Math.max(Math.max(...ring.map((p) => far(p, middle))) + 2 * ROUND_M, Math.min(far(from, middle) + 2 * ROUND_M, MOST_M));
  /** Somebody, the car, what is under way, and all that any of these has on or in it. */
  const goes = (r) => Boolean(r) && (r.soul !== undefined || Boolean(r.moving) || r.id === car.id || /:(body|soul)$/.test(String(r.kind)) || goes(rows.get(r.parent)));
  for (const r of rows.values()) {
    if (goes(r)) continue;
    for (const b of boxesAt(rows, kinds, r, memo)) if (b.y[1] > STEP && b.y[0] < BODY_HIGH && far(b.c, middle) - Math.hypot(...b.half) < reach) boxes.push(b);
  }
  return spotFor({ ring, middle, from, half, boxes, edge });
}
