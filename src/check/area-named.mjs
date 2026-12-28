// A walk to an area by its name: a wood, a district, a flower garden. Such a thing is drawn as an outline at its parent's origin, so it
// has no place of its own but that outline, and its distance is the one to its nearest edge. It is walked to by name only where
// nothing with a place of its own is meant (`wrong-form.mjs` `oneMatch`), and only where a body can stand all over it.

import { inRing, toEdge } from '../brief/inside.mjs';
import { placeOf, turned } from '../daemon/reads.mjs';

const F_LEVEL = 5, F_SOLIDS = 12, F_OUTLINE = 11, F_SURFACES = 14, F_WATER = 18;
const field = (r, n) => r?.fields?.get?.(n) ?? r?.fields?.get?.(BigInt(n));
const outlineOf = (r) => { const o = r?.outline ?? field(r, F_OUTLINE); return Array.isArray(o) && o.length > 2 ? o : null; };
const alike = (a, b) => a.length === b.length && a.every((v, k) => Number(v) === Number(b[k]));
const AT = [0, 0, 0], ONE = 2 ** 30, UNTURNED = [ONE, 0, 0, 0]; // a row without a pose is at its parent's origin

/** Whether row `r` is drawn as an area. */
export const isArea = (r) => Boolean(outlineOf(r));
/** Whether rows `a` and `b` are one ground: a drawn thing and its own place, two rows with one outline at one spot. */
export function sameGround(a, b) {
  const p = outlineOf(a), q = outlineOf(b);
  return Boolean(p && q) && a.parent === b.parent && p.length === q.length && alike(a.pos ?? AT, b.pos ?? AT) && alike(a.rot ?? UNTURNED, b.rot ?? UNTURNED) && p.every((v, k) => alike(v, q[k]));
}
/** `list` (`{ id }` each) without those that are one ground with one before them. */
export const eachGround = (list, rows) => list.filter((r, i) => !list.slice(0, i).some((o) => sameGround(rows.get(o.id), rows.get(r.id))));

const sizeOf = (ring) => Math.abs(ring.reduce((n, [x, z], k) => { const [u, v] = ring[(k + 1) % ring.length]; return n + Number(x) * Number(v) - Number(u) * Number(z); }, 0)) / 2;
/** A floor higher than this over the ground is raised, mm; floors that cover less than this share of an outline are an edge of it. */
const RAISED_MM = 100, FILLS = 0.9;
const insideOther = (ring, other) => ring.every(([x, z]) => inRing(other, Number(x), Number(z)));
/** What the area of `r` has to do with water, in words: it is one, or half of it or more is (a shore drawn round its pond), or it lies in one (a bridge). */
function wet(rows, r) {
  const ring = outlineOf(r), size = sizeOf(ring);
  let within = 0;
  for (const w of rows.values()) {
    if (field(w, F_WATER) === undefined) continue;
    const its = outlineOf(w);
    if (!its || w.parent !== r.parent || !alike(w.pos ?? AT, r.pos ?? AT) || !alike(w.rot ?? UNTURNED, r.rot ?? UNTURNED)) continue;
    if (sameGround(w, r)) return 'is water';
    if (insideOther(ring, its)) return 'is out on the water';
    if (insideOther(its, ring)) within += sizeOf(its);
  }
  return within >= size / 2 ? 'is mostly water' : null;
}

/** Whether the area of `r` lies in a building with a storey above the ground, within `EDGE_MM` of that storey's outline: an outline has no height, so whether an "upper room" is meant can't be read from it. */
const EDGE_MM = 500;
export function indoors(rows, r) {
  const f = placeOf(rows, r.id), ring = f && outlineOf(r).map(([x, z]) => turned(f, Number(x), Number(z)));
  for (const o of ring ? rows.values() : []) {
    if (!/:floor$/.test(String(o.kind)) || !(Number(o.level ?? field(o, F_LEVEL) ?? 0) > 0)) continue;
    const at = placeOf(rows, o.parent);
    for (const [, own] of at ? o.surfaces ?? field(o, F_SURFACES) ?? [] : []) {
      const pts = own.map(([x, z]) => turned(at, Number(x), Number(z))), [xs, zs] = [0, 1].map((k) => pts.map((p) => p[k]));
      if (ring.every(([x, z]) => x > Math.min(...xs) - EDGE_MM && x < Math.max(...xs) + EDGE_MM && z > Math.min(...zs) - EDGE_MM && z < Math.max(...zs) + EDGE_MM)) return true;
    }
  }
  return false;
}

/** A step into the area from its edge, and how far from the edge the point must then be, mm. */
const STEP_IN_MM = 1500, CLEAR_MM = 500;
/** For one who stands beside the area of row `r`, at `at` ([x, z] mm in the zone's frame): a point in it just past its nearest edge, [x, z] metres, or null
 *  where a body can't stand all over it (`notOpen`) or it is too narrow there. */
export function stepInside(rows, r, at) {
  const f = isArea(r) && !notOpen(rows, r) ? placeOf(rows, r.id) : null;
  if (!f) return null;
  const ring = outlineOf(r).map(([x, z]) => turned(f, Number(x), Number(z))), e = toEdge(ring, ...at);
  let best = null;
  for (let k = 0; k < 24; k++) {
    const a = (k * Math.PI) / 12, x = at[0] + e.dx + STEP_IN_MM * Math.cos(a), z = at[1] + e.dz + STEP_IN_MM * Math.sin(a), d = inRing(ring, x, z) ? toEdge(ring, x, z).d : 0;
    if (d >= CLEAR_MM && !(best?.d >= d)) best = { d, x, z };
  }
  return best && [best.x, best.z].map((v) => Math.round(v / 100) / 10);
}

/** What keeps a body from standing all over the area of row `r`, as words after its name, or null. Told by what the world serves of it and of
 *  every row that is one ground with it: water in it or round it, things that stand in it, a height, floors that leave its middle out, a building it is a part of, or one with several storeys round it. */
export function notOpen(rows, r) {
  const its = [...rows.values()].filter((o) => o === r || sameGround(o, r)), ids = new Set(its.map((o) => o.id));
  const water = wet(rows, r);
  if (water) return water;
  const tops = [...rows.values()].filter((o) => ids.has(o.parent)).flatMap((o) => o.surfaces ?? field(o, F_SURFACES) ?? []).filter((s) => Array.isArray(s?.[1]));
  if (its.some((o) => Number(o.pos?.[1] ?? 0) !== 0) || tops.some(([y]) => Number(y) > RAISED_MM)) return 'is raised above the ground';
  if (its.some((o) => field(o, F_SOLIDS)?.length)) return 'has things standing in it that a body walks round';
  if (tops.length && tops.reduce((n, [, ring]) => n + sizeOf(ring), 0) < FILLS * sizeOf(outlineOf(r))) return 'is only the edge round something else';
  if (its.some((o) => o.within)) return 'is a part of a building'; // its own entry names the building
  if (indoors(rows, r)) return 'is in a building with several storeys, and its outline does not say on which';
  return null;
}
