// The one place a name means for a drive (soulsimulation/soulsimulation#4932). A name is often on several rows of one place: a
// house and the room in it, a pier and the region round it, a town's outline and its middle. For a walk that is a
// question; to a driver they are one place, on one road. Names in different places stay a question.

import { nearestOf } from '../check/wrong-form.mjs';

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

/** Points that stand for a row: along its line, else its one place; none where the copy gives none. */
const pointsOf = (row, ctx) => (row.line?.length > 1 ? row.line.map((p) => p.map((v) => v / 1000)) : [ctx.placeAt(row.id)].filter(Boolean));
/** What to drive to first when several rows are one place: a house, a way, a thing, a region, then a room in a house. */
const rankOf = (row, ctx) => (row.scale === 'building' ? 0 : row.line?.length > 1 ? 1 : /:(room|floor)$/.test(String(row.kind).split('@')[0]) ? 4 : ctx.ringAt?.(row.id) ? 3 : 2);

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
