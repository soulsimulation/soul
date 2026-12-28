// soulsimulation/soulsimulation#11484: the empty ground of a free spot in words, with every `god free`. Before anything
// stood, creators' agents asked for pictures of bare ground, checked a bench at seven points to read the ground's height,
// and tried six spots along a lake to stand near its shore. All of that is in the creator's copy already.
//
// Facts only: no word on whether a spot is good. What the copy does not hold is left out or said to be missing.

import { inside, overlap } from './space.mjs';

/** How far a thing beside the spot is named, and water and a path, m. */
export const BESIDE_M = 30, AWAY_M = 250;
/** How much farther than that a thing's middle is looked for: half of a large one, m. */
const ROOM_M = 120;
/** Ground no more than this between its highest and its lowest point is called flat, m. */
export const FLAT_M = 0.1;
/** The root's fields of where Souls arrive (soulsimulation's `replica::arrival`): the place its creator named (an id, or the empty
 *  list for none), which goes first, and the point the world's host put. */
export const NAMED = 92, ARRIVES = 93;
/** Heights are read this near each other under a footprint, m, or `MOST` a side where that would be more. */
const APART_M = 5, MOST = 11;
const SIDES = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];

const m = (v) => { const r = v < 10 ? Math.round(v * 10) / 10 : Math.round(v); return `${r} m`; };
/** The side `[x, z]` lies on: x east, z south; `of` 8 or 4 sides. */
const side = ([x, z], of = 8) => SIDES[(Math.round((Math.atan2(z, x) / (2 * Math.PI)) * of + of) % of) * (8 / of)];
const called = (x) => (x.name && x.name !== x.id ? `${x.name} (${x.id})` : String(x.id));
const rectOf = ([x, z], [w, d]) => [[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]];

/** The point of the segment `a`-`b` nearest `p`. */
const onSeg = (a, b, p) => { const v = [b[0] - a[0], b[1] - a[1]], L = v[0] ** 2 + v[1] ** 2, s = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / L)) : 0; return [a[0] + s * v[0], a[1] + s * v[1]]; };
/** From the footprint `rect` to the shape `poly` (or the point of a one-point shape): `{ gap, to }`, the metres between them and
 *  the way there. */
export function between(rect, poly) {
  const middle = [(rect[0][0] + rect[2][0]) / 2, (rect[0][1] + rect[2][1]) / 2];
  const nearestTo = (ring, p) => ring.map((a, i) => onSeg(a, ring[(i + 1) % ring.length], p)).reduce((b, q) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(b[0] - p[0], b[1] - p[1]) ? q : b));
  if (poly.length > 1 ? overlap(rect, poly) : inside(rect, poly[0])) { const q = nearestTo(poly, middle); return { gap: 0, to: [q[0] - middle[0], q[1] - middle[1]] }; }
  let best = null;
  const take = (from, to) => { const gap = Math.hypot(to[0] - from[0], to[1] - from[1]); if (!best || gap < best.gap - 1e-9) best = { gap, to: [to[0] - from[0], to[1] - from[1]] }; };
  for (const c of rect) take(c, nearestTo(poly, c));
  for (const c of poly) take(nearestTo(rect, c), c);
  return best;
}

/** The nearest of `shapes` (`{ id, name, poly }`) to `rect`, within `most` m: `{ id, name, gap, to }`, or null. */
const nearest = (rect, shapes, most) => shapes.map((s) => ({ id: s.id, name: s.name, ...between(rect, s.poly) })).filter((s) => s.gap <= most).sort((a, b) => a.gap - b.gap)[0] ?? null;

/** How many heights are read along each side of a footprint: its two ends, its middle, and more on a long one. */
const gridOf = (sz) => sz.map((side) => Math.min(MOST, Math.max(3, Math.ceil(side / APART_M) + 1)));
/** Where heights are asked under a footprint, row by row from its north-west corner; [x, z] m. */
export const heightPoints = ([x, z], [w, d]) => {
  const [nx, nz] = gridOf([w, d]);
  return Array.from({ length: nx * nz }, (_, i) => [x + ((i % nx) / (nx - 1) - 0.5) * w, z + (Math.floor(i / nx) / (nz - 1) - 0.5) * d]);
};

/** How the ground lies under a footprint, from the heights (mm, null off the ground) at its `heightPoints`; with how many points
 *  that is and how far apart: a pit between them is not seen. */
export function lieOf(heights, sz) {
  if (!heights) return 'your copy holds no heights for this ground';
  const [nx, nz] = gridOf(sz), n = heights.length, points = `${n} points, up to ${m(Math.max(sz[0] / (nx - 1), sz[1] / (nz - 1)))} apart`;
  if (heights.includes(null)) return `${heights.filter((h) => h === null).length} of ${points}, are off the ground`;
  const h = heights.map((v) => v / 1000), low = Math.min(...h), span = Math.max(...h) - low;
  if (span <= FLAT_M) return `flat (${Math.round(span * 100)} cm between the highest and the lowest of ${points})`;
  // the plane through the points: its fall a metre to the east and to the south
  const at = heightPoints([0, 0], sz), fall = [0, 1].map((k) => -at.reduce((a, p, i) => a + p[k] * h[i], 0) / at.reduce((a, p) => a + p[k] ** 2, 0));
  const mean = h.reduce((a, b) => a + b, 0) / n, off = Math.max(...h.map((v, i) => Math.abs(v - (mean - fall[0] * at[i][0] - fall[1] * at[i][1]))));
  const most = `${m(span)} between the highest and the lowest of ${points}`;
  // over its lowest point, for whoever levels it or sets posts
  const corners = `corners ${[['north-west', 0], ['north-east', nx - 1], ['south-east', n - 1], ['south-west', n - nx]].map(([k, i]) => `${k} ${Math.round((h[i] - low) * 10) / 10}`).join(', ')} m over the lowest`;
  if (off > span / 3) return `uneven: ${most}; it slopes no one way; ${corners}`;
  return `falls to the ${side(fall)}: ${most}; about ${Math.max(1, Math.round(Math.hypot(...fall) * 100))} in 100; ${corners}`;
}

/** What stands beside the footprint, the nearest on each of its four sides. */
function besideOf(rect, input) {
  const by = new Map();
  for (const f of [...input.fills.map((x) => ({ id: x.id, name: x.name, poly: x.poly ?? [x.disc] })), ...input.rooms.map((r) => ({ id: r.id, name: r.name, poly: r.outline }))]) {
    const b = between(rect, f.poly), s = side(b.to, 4);
    if (b.gap <= BESIDE_M && !(by.get(s)?.gap <= b.gap)) by.set(s, { ...f, gap: b.gap });
  }
  const empty = ['north', 'east', 'south', 'west'].filter((s) => !by.has(s)), there = ['north', 'east', 'south', 'west'].filter((s) => by.has(s)).map((s) => `${s} ${called(by.get(s))} ${m(by.get(s).gap)}`);
  return [...there, ...(empty.length ? [`nothing within ${BESIDE_M} m to the ${empty.join(', ')}`] : [])].join('; ');
}
/** How much of the footprint an outline covers, in words, by a grid of 100 points. */
function shareOf([[x0, z0], , [x1, z1]], outline) {
  let n = 0;
  for (let i = 0; i < 100; i++) if (inside(outline, [x0 + ((i % 10) + 0.5) * (x1 - x0) / 10, z0 + (Math.floor(i / 10) + 0.5) * (z1 - z0) / 10])) n++;
  return n === 100 ? 'all of it' : `${Math.max(1, n)} % of it`;
}
/** Where Souls arrive, `{ at: [x, z] m, name? }`: the middle of the place the creator named, else the host's point; null when the copy
 *  does not say, or names a place it does not hold. */
function arrivalOf(fields, space) {
  const named = fields?.[NAMED], point = fields?.[ARRIVES];
  if (named?.length) { const id = Array.isArray(named) ? named.join('-') : String(named), at = space.middleOf(id); return at && { at, name: called({ id, name: space.planOf(id).name }) }; }
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) ? { at: point.map((v) => v / 1000) } : null;
}
const wayTo = (n) => (n.gap < 0.05 ? `${called(n)}, on it` : `${called(n)}, ${m(n.gap)} to the ${side(n.to)}`);

/**
 * The ground of each of `spots` (`[x, z]` m) for a footprint `sz`, in words: `[[line, ...]]`, at most six lines a spot. `space` is
 * the copy's plan (`copySpace`), `ground` the open ground's id, `ask` the daemon. `short`: one line a spot, for an answer with several.
 */
export async function groundWords(spots, sz, { space, ground, ask, short = false }) {
  if (!spots.length) return [];
  const points = spots.flatMap((p) => heightPoints(p, sz).map((q) => space.toLocal(ground, q))), each = points.length / spots.length;
  const [high, root] = [await ask({ op: 'space', heights: points }), short ? null : await ask({ op: 'fields' })];
  const waters = space.waters(), ways = space.ways(), arrives = arrivalOf(root?.fields, space);
  return spots.map((p, i) => {
    const rect = rectOf(p, sz), lie = lieOf(Array.isArray(high?.heights) ? high.heights.slice(each * i, each * (i + 1)) : null, sz), water = nearest(rect, waters, AWAY_M), way = nearest(rect, ways, AWAY_M);
    if (short) return [[lie, `path: ${way ? wayTo(way) : 'none near'}`, `water: ${water ? wayTo(water) : 'none near'}`].join('; ')];
    // round the spot itself: what was gathered round the place asked about ends too soon for a large footprint
    const input = space.gather(p.map((v) => v.toFixed(3)).join(','), Math.hypot(...sz) / 2 + BESIDE_M + ROOM_M), areas = input.areas.filter((a) => overlap(rect, a.outline) && !waters.some((x) => x.id === a.id));
    const far = arrives && [arrives.at[0] - p[0], arrives.at[1] - p[1]];
    return [
      `In: ${areas.length ? areas.slice(0, 4).map((a) => `${called(a)}, ${String(a.kind).split(':').pop()}, ${shareOf(rect, a.outline)}`).join('; ') : 'open ground, no area'}${areas.length > 4 ? `; ${areas.length - 4} more` : ''}.`,
      `Ground: ${lie}.`,
      `Beside it: ${besideOf(rect, input)}.`,
      `Nearest water: ${water ? wayTo(water) : `none within ${AWAY_M} m`}.`,
      `Nearest path or road: ${way ? wayTo(way) : `none within ${AWAY_M} m`}.`,
      ...(far ? [`Visitors arrive ${arrives.name ? `at ${arrives.name}, ` : ''}${Math.hypot(...far) < 1 ? 'here' : `${m(Math.hypot(...far))} to the ${side(far)}`}, at ${arrives.at.map((v) => Math.round(v * 10) / 10).join(',')}.`] : []),
    ];
  });
}
