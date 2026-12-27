// soulsimulation/soulsimulation#11484: the empty ground of a free spot in words, with every `god free`. Before anything
// stood, creators' agents asked for pictures of bare ground, checked a bench at seven points to read the ground's height,
// and tried six spots along a lake to stand near its shore. All of that is in the creator's copy already.
//
// Facts only: no word on whether a spot is good. What the copy does not hold is left out or said to be missing.

import { inside, overlap } from './space.mjs';

/** How far a thing beside the spot is named, and water and a path, m. */
export const BESIDE_M = 30, AWAY_M = 250;
/** Ground no more than this from its highest to its lowest point is called flat, m; and the root's field of the arrival place. */
export const FLAT_M = 0.1, ARRIVES = 93;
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

/** Where heights are asked under a footprint: its corners, the middles of its sides, its middle; [x, z] m. */
export const heightPoints = ([x, z], [w, d]) => [-1, 0, 1].flatMap((k) => [-1, 0, 1].map((u) => [x + (u * w) / 2, z + (k * d) / 2]));

/** How the ground lies under a footprint, from the heights (mm, null off the ground) at its `heightPoints`. */
export function lieOf(heights, [w, d]) {
  if (!heights) return 'your copy holds no heights for this ground';
  if (heights.includes(null)) return `${heights.filter((h) => h === null).length} of 9 points under it are off the ground`;
  const h = heights.map((v) => v / 1000), span = Math.max(...h) - Math.min(...h);
  if (span <= FLAT_M) return `flat (${Math.round(span * 100)} cm from its highest to its lowest point)`;
  // the plane through the nine points: its fall a metre to the east and to the south
  const fall = [-(h[2] + h[5] + h[8] - h[0] - h[3] - h[6]) / (3 * w), -(h[6] + h[7] + h[8] - h[0] - h[1] - h[2]) / (3 * d)];
  const mean = h.reduce((a, b) => a + b, 0) / 9, off = Math.max(...h.map((v, i) => Math.abs(v - (mean - fall[0] * ((i % 3) - 1) * (w / 2) - fall[1] * (Math.floor(i / 3) - 1) * (d / 2)))));
  const most = `${m(span)} from its highest to its lowest point`, low = Math.min(...h);
  // over its lowest point, for whoever levels it or sets posts
  const corners = `corners ${[['north-west', 0], ['north-east', 2], ['south-east', 8], ['south-west', 6]].map(([k, i]) => `${k} ${Math.round((h[i] - low) * 10) / 10}`).join(', ')} m over the lowest`;
  if (off > span / 3) return `uneven: ${most}, sloping no one way; ${corners}`;
  return `falls to the ${side(fall)}: ${most}, about ${Math.max(1, Math.round(Math.hypot(...fall) * 100))} in 100; ${corners}`;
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
const wayTo = (n) => (n.gap < 0.05 ? `${called(n)}, on it` : `${called(n)}, ${m(n.gap)} to the ${side(n.to)}`);

/**
 * The ground of each of `spots` (`[x, z]` m) for a footprint `sz`, in words: `[[line, ...]]`, at most six lines a spot. `space` is
 * the copy's plan (`copySpace`), `input` its gather round the place asked about, `ground` the open ground's id, `ask` the
 * daemon. `short`: one line a spot, for an answer with several.
 */
export async function groundWords(spots, sz, { space, input, ground, ask, short = false }) {
  if (!spots.length) return [];
  const points = spots.flatMap((p) => heightPoints(p, sz).map((q) => space.toLocal(ground, q)));
  const [high, root] = [await ask({ op: 'space', heights: points }), short ? null : await ask({ op: 'fields' })];
  const waters = space.waters(), ways = space.ways(), at = root?.fields?.[ARRIVES], arrives = Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) ? at.map((v) => v / 1000) : null;
  return spots.map((p, i) => {
    const rect = rectOf(p, sz), lie = lieOf(Array.isArray(high?.heights) ? high.heights.slice(9 * i, 9 * i + 9) : null, sz), water = nearest(rect, waters, AWAY_M), way = nearest(rect, ways, AWAY_M);
    if (short) return [[lie, `path: ${way ? wayTo(way) : 'none near'}`, `water: ${water ? wayTo(water) : 'none near'}`].join('; ')];
    const areas = input.areas.filter((a) => overlap(rect, a.outline) && !waters.some((x) => x.id === a.id));
    const far = arrives && [arrives[0] - p[0], arrives[1] - p[1]];
    return [
      `In: ${areas.length ? areas.slice(0, 4).map((a) => `${called(a)}, ${String(a.kind).split(':').pop()}, ${shareOf(rect, a.outline)}`).join('; ') : 'open ground, no area'}${areas.length > 4 ? `; ${areas.length - 4} more` : ''}.`,
      `Ground: ${lie}.`,
      `Beside it: ${besideOf(rect, input)}.`,
      `Nearest water: ${water ? wayTo(water) : `none within ${AWAY_M} m`}.`,
      `Nearest path or road: ${way ? wayTo(way) : `none within ${AWAY_M} m`}.`,
      ...(far ? [`Visitors arrive ${Math.hypot(...far) < 1 ? 'here' : `${m(Math.hypot(...far))} to the ${side(far)}`}, at ${arrives.map((v) => Math.round(v * 10) / 10).join(',')}.`] : []),
    ];
  });
}
