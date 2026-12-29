// soulsimulation/soulsimulation#11484: which free spot `god free` gives, where there are several, and what it says where there
// is none. A path, a road, water and a wood have no solids, so a spot on them is free on the plan and the world takes it: ten of
// sixteen agents with a wish asked `free` again and again to get off them, two wrote a search of their own (506 s, 260 s), and a
// house stood with a fir through its bed. So ground clear of them comes first, and what was passed over is said with why.
//
// Read from what the copy says is laid there, and from no list of kinds.

import { cleanName } from '../soul/clean.mjs';
import { blocking, filled, freeAt, freeSpots, inside } from './plan-geometry.mjs';

/** Plants this far apart or more, m, are trees, bushes and rocks; nearer ones are grass, reeds or flowers, which nothing minds. */
export const TREES_APART_M = 2.5;
/** A thing under this size, m, is set among trees or not as its maker likes. */
const LARGE_M = 3;
/** A wood is in a footprint from this many of its plants on, as its share of the wood has it: less is a corner of its outline. */
const A_TREE = 0.1;
/** The ranks of a spot by what lies in it, a point for each tree and LAID_IS for each percent of it on a path or in water: 0 clear,
 *  1 the edge of a path or a tree or two, 2 the corner of one or some trees, 3 more. And how many of `free`'s questions go to each before the next. */
const RANKS = [3, 12], LAID_IS = 1.5;
export const ASKED_OF = [6, 2, 2, Infinity];
/** The parts of the size asked for that are tried where it does not fit, and how often the world is asked about each answer. */
const PARTS = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3], ASKS = 3;
const NAMED_MOST = 3, FAR_STEP = 4;

const r1 = (n) => Math.round(n * 10) / 10;
const called = (x) => cleanName(x.name || x.id);

/** The share of the footprint, 0 to 1, whose points `on` holds, from a grid of 100. */
export function shareOf([x, z], [w, d], on) {
  let n = 0;
  for (let i = 0; i < 100; i++) if (on([x + (((i % 10) + 0.5) / 10 - 0.5) * w, z + ((Math.floor(i / 10) + 0.5) / 10 - 0.5) * d])) n++;
  return n / 100;
}

/** What a footprint `sz` stands across that the world does not refuse, by `ways`, `waters` and `woods` of the copy's plan. */
export function groundOf({ ways = [], waters = [], woods = [] }, sz) {
  const over = { fills: [...ways, ...waters], rooms: [] }, grown = { fills: Math.max(...sz) < LARGE_M ? [] : woods.filter((w) => w.plants.apart >= TREES_APART_M), rooms: [] };
  const polys = new Map(), byId = new Map(grown.fills.map((w) => [w.id, w])), had = new Map();
  for (const f of over.fills) polys.set(f.id, [...(polys.get(f.id) ?? []), f.poly]);
  /** `{ laid, trees, rank }` of a spot: the paths and waters in it, the woods with a tree or more in it, `[{ name, n }]` */
  const at = (p) => {
    const k = p.join();
    if (had.has(k)) return had.get(k);
    const laid = filled(over, p, sz) ? blocking(over, p, sz) : [], trees = (filled(grown, p, sz) ? blocking(grown, p, sz) : [])
      .map((b) => ({ name: called(b), n: shareOf(p, sz, (q) => inside(byId.get(b.id).poly, q)) * sz[0] * sz[1] * byId.get(b.id).plants.density })).filter((b) => b.n >= A_TREE);
    const load = laid.length ? 100 * LAID_IS * shareOf(p, sz, (q) => laid.some((l) => polys.get(l.id).some((poly) => inside(poly, q)))) : 0, all = load + trees.reduce((n, t) => n + t.n, 0);
    const found = { laid, trees, rank: !laid.length && !trees.length ? 0 : all <= RANKS[0] ? 1 : all <= RANKS[1] ? 2 : 3 };
    had.set(k, found);
    return found;
  };
  return {
    rank: (p) => at(p).rank,
    /** in words, at most three; undefined for clear ground */
    across: (p) => {
      const { laid, trees } = at(p), all = [...laid.map(called), ...trees.map(({ name, n }) => [name, Math.max(1, Math.round(n))]).map(([name, n]) => `${name}: about ${n} ${n === 1 ? 'tree, bush or rock' : 'trees, bushes or rocks'}`)];
      return all.length ? [...all.slice(0, NAMED_MOST), ...(all.length > NAMED_MOST ? [`${all.length - NAMED_MOST} more`] : [])] : undefined;
    },
  };
}

/** The spots of rings round the point from `from` to `to` m, free on the plan, ring by ring outward: a step of a fifth of the thing, and
 *  FAR_STEP m at least, or something small looks at a quarter of a million spots. */
export function* ringsFrom(input, sz, from, to) {
  const step = Math.max(FAR_STEP, Math.floor(Math.min(...sz) / 5)), [x0, z0] = input.point;
  for (let k = Math.max(1, Math.floor(from / Math.SQRT2 / step)); k * step <= to; k++) {
    const ring = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const p = [r1(x0 + i * step), r1(z0 + j * step)], d = Math.hypot(p[0] - x0, p[1] - z0);
      if (d > from && d <= to) ring.push({ p, d });
    }
    for (const s of ring.sort((a, b) => a.d - b.d)) if (!filled(input, s.p, sz)) yield s;
  }
}

/** The nearest of `spots` for `size` that the world takes (`takes`), on ground of rank `worst` at most, the clearest first. */
async function clearest(spots, size, { plan, takes, worst }) {
  const g = groundOf(plan, size), kept = [[], [], [], []];
  const said = (s) => ({ size, at: s.p, distance: r1(s.d), ...(g.across(s.p) ? { across: g.across(s.p) } : {}) });
  let asks = 0;
  for (const s of spots) {
    const rank = g.rank(s.p);
    if (rank > 0) { if (rank <= worst && kept[rank].length < ASKS) kept[rank].push(s); continue; }
    if (await takes(s.p, size)) return said(s);
    if (++asks >= ASKS) break;
  }
  for (const s of kept.flat()) if (await takes(s.p, size)) return said(s);
  return null;
}
const without = ({ size: _, ...rest }) => rest;

/** The nearest clear spot between `within` and `most` m, where none nearer is: `{ farther }`, or nothing. `wide`: the gather that reaches so far. */
export async function clearBeyond(sz, { within, most, plan, wide, takes, worst = 0 }) {
  const found = within < most ? await clearest(ringsFrom(wide(), sz, within, most), sz, { plan, takes, worst }) : null;
  return found ? { farther: without(found) } : {};
}

/** Where a footprint does not fit within `within` m: `fits`, the largest of the same form that does on clear ground, or nearly, and
 *  `farther`, the nearest spot beyond for the size asked for. The world is asked about both, and what it refuses is left out. */
export async function roomFor(input, sz, how) {
  let fits = null;
  for (const part of PARTS) {
    const size = sz.map((v) => r1(v * part));
    if (Math.min(...size) < 0.1 || !freeAt(input, size, how.within, freeSpots(input, size, how.within).next().value).at) continue;
    if ((fits = await clearest(freeSpots(input, size, how.within), size, { ...how, worst: 1 }))) break;
  }
  return { ...(fits ? { fits } : {}), ...await clearBeyond(sz, { ...how, worst: 2 }) };
}
