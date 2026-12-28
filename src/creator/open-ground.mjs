// soulsimulation/soulsimulation#11484: which free spot `god free` gives, where there are several, and what it says where there
// is none. A path, a road, water and a wood have no solids, so a spot on them is free on the plan and the world takes it: ten of
// sixteen agents with a wish asked `free` again and again to get off them, two wrote a search of their own (506 s, 260 s), and a
// house stood with a fir through its bed. So ground clear of them comes first, and what was passed over is said with why.
//
// Read from what the copy says is laid there, and from no list of kinds.

import { cleanName } from '../soul/clean.mjs';
import { blocking, freeAt, freeSpots, inside } from './space.mjs';

/** Plants this far apart or more, m, are trees, bushes and rocks; nearer ones are grass, reeds or flowers, which nothing minds. */
export const TREES_APART_M = 2.5;
/** A thing under this size, m, is set among trees or not as its maker likes. */
const LARGE_M = 3;
/** The parts of the size asked for that are tried where it does not fit, and how often the world is asked about each answer. */
const PARTS = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3], ASKS = 3;
const NAMED_MOST = 3;
/** A wood is in a footprint from this many of its plants on, as its share of the wood has it: less is a corner of its outline. */
const A_TREE = 0.1;

const r1 = (n) => Math.round(n * 10) / 10;
const called = (x) => cleanName(x.name || x.id);

/** How many of a wood's plants stand in the footprint, by its share of the wood, from a grid of 100 points. */
function plantsIn(wood, [x, z], [w, d]) {
  let n = 0;
  for (let i = 0; i < 100; i++) if (inside(wood.poly, [x + (((i % 10) + 0.5) / 10 - 0.5) * w, z + ((Math.floor(i / 10) + 0.5) / 10 - 0.5) * d])) n++;
  return (n / 100) * w * d * wood.plants.density;
}

/** What a footprint `sz` stands across that the world does not refuse, by `ways`, `waters` and `woods` of the copy's plan:
 *  `laid(p)` the paths and waters, `trees(p)` the woods with one of their trees or more in it, `[{ name, n }]`. */
export function groundOf({ ways = [], waters = [], woods = [] }, sz) {
  const over = { fills: [...ways, ...waters], rooms: [] }, grown = { fills: woods.filter((w) => w.plants.apart >= TREES_APART_M), rooms: [] }, byId = new Map(grown.fills.map((w) => [w.id, w]));
  const kept = (f) => { const had = new Map(); return (p) => { const k = p.join(); if (!had.has(k)) had.set(k, f(p)); return had.get(k); }; };
  const laid = kept((p) => blocking(over, p, sz));
  const trees = kept((p) => (Math.max(...sz) < LARGE_M ? [] : blocking(grown, p, sz).map((b) => ({ name: called(b), n: plantsIn(byId.get(b.id), p, sz) })).filter((b) => b.n >= A_TREE).map((b) => ({ ...b, n: Math.max(1, Math.round(b.n)) }))));
  return {
    laid, trees,
    /** 0 clear, 1 among trees, 2 on a path or in water */
    rank: (p) => (laid(p).length ? 2 : trees(p).length ? 1 : 0),
    /** in words, at most three; undefined for clear ground */
    across: (p) => {
      const all = [...laid(p).map(called), ...trees(p).map((t) => `${t.name}: about ${t.n} ${t.n === 1 ? 'tree, bush or rock' : 'trees, bushes or rocks'}`)];
      return all.length ? [...all.slice(0, NAMED_MOST), ...(all.length > NAMED_MOST ? [`${all.length - NAMED_MOST} more`] : [])] : undefined;
    },
  };
}

/** The spots of rings round the point from `from` to `to` m, `step` apart, that are free on the plan. */
function* ringsFrom(input, sz, from, to) {
  const step = Math.max(1, Math.floor(Math.min(...sz) / 10)), [x0, z0] = input.point;
  for (let k = Math.max(1, Math.floor(from / Math.SQRT2 / step)); k * step <= to; k++) {
    const ring = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const p = [r1(x0 + i * step), r1(z0 + j * step)], d = Math.hypot(p[0] - x0, p[1] - z0);
      if (d > from && d <= to) ring.push({ p, d });
    }
    for (const s of ring.sort((a, b) => a.d - b.d)) if (!blocking(input, s.p, sz).length) yield s;
  }
}

/**
 * Where a footprint does not fit within `within` m: `fits`, the largest of the same form that does, and `farther`, the nearest
 * spot beyond for the size asked for, up to `most` m (`wide`: the gather that reaches so far). Each on clear ground if there is
 * any, else among trees, never on a path or in water; the world is asked (`takes`), and what it refuses is left out.
 */
export async function roomFor(input, sz, { within, most, plan, wide, takes }) {
  const first = async (spots, size) => {
    const g = groundOf(plan, size), among = [];
    let asks = 0;
    const said = (s) => ({ size, at: s.p, distance: r1(s.d), ...(g.across(s.p) ? { across: g.across(s.p) } : {}) });
    for (const s of spots) {
      const rank = g.rank(s.p);
      if (rank === 1 && among.length < ASKS) among.push(s);
      if (rank > 0) continue;
      if (await takes(s.p, size)) return said(s);
      if (++asks >= ASKS) break;
    }
    for (const s of among) if (await takes(s.p, size)) return said(s);
    return null;
  };
  let fits = null;
  for (const part of PARTS) {
    const size = sz.map((v) => r1(v * part));
    if (Math.min(...size) < 0.1 || !freeAt(input, size, within, freeSpots(input, size, within).next().value).at) continue;
    if ((fits = await first(freeSpots(input, size, within), size))) break;
  }
  const farther = within < most ? await first(ringsFrom(wide(), sz, within, most), sz) : null;
  return { ...(fits ? { fits } : {}), ...(farther ? { farther: { at: farther.at, distance: farther.distance, ...(farther.across ? { across: farther.across } : {}) } } : {}) };
}
