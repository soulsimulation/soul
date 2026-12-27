// The one place a name means for a drive (soulsimulation/soulsimulation#4932). A name is often on several rows of one place: a
// house and the room in it, a pier and the region round it, a town's outline and its middle. For a walk that is a
// question; to a driver they are one place, on one road. Names in different places stay a question.

import { nearestOf } from '../check/wrong-form.mjs';
import { nearestOn, stopBefore } from './route.mjs';

/** Two rows this near each other are one place to a driver, m. */
const ONE_M = 60;
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A name without its article, accents, spaces and hyphens: `The Café`, `the-cafe` and `Cafe` are one. */
export const plainName = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/^the(?![\p{L}\p{N}])/u, '').replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether `p` lies in the outline `ring`, both metres. */
export function inRing(ring, p) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if ((az > p[1]) !== (bz > p[1]) && p[0] < ((bx - ax) * (p[1] - az)) / (bz - az) + ax) odd = !odd;
  }
  return odd;
}

/** How far past a road's own edge an outline still has that road along it, m, and how close its points are looked at. */
const ALONG_M = 6, STEP_M = 4;
/** A place in the outline `ring` for its middle `p`: `p` itself, or where the middle lies outside (a bay, an L) the middle of
 *  the widest stretch of the ring level with it. */
export function within(ring, p) {
  if (inRing(ring, p)) return p;
  const cuts = ring.flatMap(([ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > p[1]) !== (bz > p[1]) ? [((bx - ax) * (p[1] - az)) / (bz - az) + ax] : []; }).sort((x, y) => x - y);
  let best = null;
  for (let i = 0; i + 1 < cuts.length; i += 2) if (!best || cuts[i + 1] - cuts[i] > best[1] - best[0]) best = [cuts[i], cuts[i + 1]];
  return best ? [(best[0] + best[1]) / 2, p[1]] : p;
}
/**
 * Where a car stops for a region with outline `ring` and middle `p`, metres (soulsimulation/soulsimulation#11391): on the road
 * that runs through it, as near its middle as that road comes; else on a road along its edge; else null, and a
 * spot in the region itself is looked for (`spot.mjs`). A road farther off is not at the place, however near it is to others.
 */
export function stopIn(roads, ring, p, from) {
  const on = (at) => stopBefore(roads, at, from, { marked: roads.marked }).at, first = nearestOn(roads, p);
  if (first && inRing(ring, first.at)) return on(first.at);
  const edge = [{ line: [...ring, ring[0]] }], [xs, zs] = [0, 1].map((k) => ring.map((c) => c[k])), box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  let best = null;
  for (const r of roads) for (let i = 1, reach = r.wide / 2 + ALONG_M; i < r.line.length; i++) {
    const a = r.line[i - 1], b = r.line[i], n = Math.max(1, Math.ceil(far(a, b) / STEP_M));
    for (let k = 0; k <= n; k++) {
      const at = [0, 1].map((j) => a[j] + ((b[j] - a[j]) * k) / n);
      if (at[0] < box[0] - reach || at[1] < box[1] - reach || at[0] > box[2] + reach || at[1] > box[3] + reach) continue;
      const inside = inRing(ring, at), d = far(at, p);
      if (best && (best.inside > inside || (best.inside === inside && best.d <= d))) continue;
      if (inside || nearestOn(edge, at).off <= reach) best = { at, inside, d };
    }
  }
  return best ? on(best.at) : null;
}

/** Points that stand for a row: along its line, else its one place; none where the copy gives none. */
const pointsOf = (row, ctx) => (row.line?.length > 1 ? row.line.map((p) => p.map((v) => v / 1000)) : [ctx.placeAt(row.id)].filter(Boolean));
/** A room or a floor of a house: its outline lies indoors, so it is no region to a car but a place in that house. */
export const indoors = (row) => /:(room|floor)$/.test(String(row.kind).split('@')[0]);
/** What to drive to first when several rows are one place: a house, a way, a thing, a region, then a room in a house. */
const rankOf = (row, ctx) => (row.scale === 'building' ? 0 : row.line?.length > 1 ? 1 : indoors(row) ? 4 : ctx.ringAt?.(row.id) ? 3 : 2);

/**
 * The row `words` mean, from find's answer `a` (`found`, `tied`, `unmatched`), or null when they name nothing or several
 * places. Rows named just so go before rows that only have the words in their name (`bus-stop-cafe` for "the café").
 */
export function placeMeant(words, a, ctx) {
  if (a?.unmatched?.length || !a?.found?.length) return null;
  const want = plainName(words), rowOf = (r) => ctx.rows.get(r.id) ?? null;
  const just = a.found.filter((r) => [r.name, rowOf(r)?.name].some((n) => plainName(n) === want));
  const some = (just.length ? just : a.tied > 1 ? a.found.slice(0, a.tied) : a.found.slice(0, 1)).map(rowOf).filter(Boolean);
  if (some.length <= 1) return some[0] ?? null;
  const placed = some.map((row) => ({ row, at: pointsOf(row, ctx), ring: ctx.ringAt?.(row.id) ?? null })).filter((x) => x.at.length || x.ring)
    .sort((x, y) => rankOf(x.row, ctx) - rankOf(y.row, ctx));
  if (just.length && placed.length) {
    const [first, ...rest] = placed;
    const one = (x) => (x.ring && first.at.some((p) => inRing(x.ring, p))) || (first.ring && x.at.some((p) => inRing(first.ring, p))) || x.at.some((p) => first.at.some((q) => far(p, q) <= ONE_M));
    if (rest.every(one)) return first.row;
  }
  const near = nearestOf(just.length ? { found: just, tied: just.length } : a);
  return near ? rowOf(near) : null;
}
