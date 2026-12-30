// Where a thing just set down rests on the top it was put on, in words and metres, for the answer of the command that put
// it there. `on` puts a thing at the fitting spot nearest the middle that the body reaches, which need not be the one the
// asker had in mind: so the answer says the spot it got, read from the copy once the act is done and never from what was
// asked. Where the copy does not show it, nothing is said.

import { turn } from '../carry/carry.mjs';
import { nameSaid } from '../soul/clean.mjs';
import { dirOf } from '../view/where.mjs';
import { placeOf } from './reads.mjs';

const ONE = 2 ** 30, F_WIDTH = 8, F_SILL = 10, F_SOLIDS = 12, F_SCALE = 23;
/** How deep the world reads a sill, mm: its fields say how wide and how high it is (the engine's `SILL_DEPTH`). */
const SILL_DEEP = 400;
/** How far from a top's height a thing on it may stand, mm; how near its middle is in the middle, metres. */
const LEVEL_MM = 10, MIDDLE_M = 0.05;
/** A top this many times as long as wide has ends. */
const LONG = 1.5;
const list = (v) => (Array.isArray(v) ? v : []), numbers = (r, n) => Array.isArray(r) && r.length >= n && r.slice(0, n).every(Number.isFinite);
const two = (m) => m.toFixed(2);
/** The compass word of any step on the plan, however short. */
const way = (v) => { const l = Math.hypot(v[0], v[2]) || 1; return dirOf(v[0] / l, v[2] / l); };

/** The level tops of a thing, `{ at: [x, z], half: [x, z], yaw, y }`, mm in its own frame: those its kind names and those of its boxes; of one with
 *  neither, its sill, where it says how wide and how high that is. */
function topsIn(row, entry) {
  const g = entry?.geometry ?? {}, own = list(row.fields?.get?.(F_SOLIDS)).map((r) => list(r).map(Number));
  const named = list(g.tops).filter((t) => numbers(t?.size_mm, 2) && Number.isFinite(t.top_mm))
    .map((t) => ({ at: numbers(t.at_mm, 2) ? t.at_mm : [0, 0], half: t.size_mm.map((v) => v / 2), yaw: 0, y: t.top_mm }));
  const tops = [...named, ...(own.length ? own : list(g.solids_mm)).filter((r) => numbers(r, 7)).map(([cx, cz, hx, hz, yaw, , y1]) => ({ at: [cx, cz], half: [hx, hz], yaw, y: y1 }))];
  const [wide, high] = [F_WIDTH, F_SILL].map((k) => Number(row.fields?.get?.(k) ?? NaN));
  return tops.length || !Number.isFinite(wide + high) ? tops : [{ at: [0, 0], half: [wide / 2, SILL_DEEP / 2], yaw: 0, y: high }];
}

/** Whether node `id` is held by a body, or is in anything that is. */
const carried = (rows, id) => { for (let r = rows.get(id), n = 0; r && n < 64; r = rows.get(r.parent), n++) if (r.soul !== undefined) return true; return false; };

/**
 * Where `thing` rests on a top of `anchor`, or of what holds it: `on Long table (<id>), 0.98 m E of its middle, 0.40 m
 * from its E end`; of a top that is not long, from its nearest edge. The metres are to the thing's own middle. Null when
 * it is still held, on the ground, or on something whose tops the copy does not show.
 */
export function restsOn(rows, kinds, thing, anchor = null) {
  const r = rows.get(thing);
  if (!r || carried(rows, thing) || r.moving) return null;
  const p = placeOf(rows, thing);
  for (const id of new Set([anchor, r.parent])) {
    const h = rows.get(id), at = h && id !== thing ? placeOf(rows, id) : null;
    if (!at || h.moving || Math.hypot(at.rot[1], at.rot[3]) > 1e-3 * Math.hypot(...at.rot)) continue;
    const scale = Number(h.fields?.get?.(F_SCALE) ?? 1e6) / 1e6, [w, x, y, z] = at.rot;
    const v = turn([w, -x, -y, -z], p.pos.map((c, k) => c - at.pos[k])).map((c) => c / 1000 / scale); // mm in its own frame and size
    const over = topsIn(h, kinds[h.entry ?? h.kind]).map((t) => {
      const a = (t.yaw / 180_000) * Math.PI, dx = v[0] - t.at[0], dz = v[2] - t.at[1];
      return { ...t, a, along: [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)] };
    }).filter((t) => Math.abs(t.y - v[1]) * scale <= LEVEL_MM && t.along.every((c, k) => Math.abs(c) <= t.half[k]));
    const t = over.sort((a, b) => b.half[0] * b.half[1] - a.half[0] * a.half[1])[0];
    if (!t) continue;
    /** A step in the top's own axes as it lies on the plan. */
    const plan = ([dx, dz]) => turn(at.rot, turn([Math.cos(t.a / 2) * ONE, 0, Math.sin(t.a / 2) * ONE, 0], [dx, 0, dz]));
    const long = Math.max(...t.half) >= LONG * Math.min(...t.half), gaps = t.half.map((half, k) => half - Math.abs(t.along[k]));
    const k = long ? (t.half[0] > t.half[1] ? 0 : 1) : gaps[0] <= gaps[1] ? 0 : 1;
    const off = (Math.hypot(...t.along) * scale) / 1000, side = way(plan([0, 1].map((n) => (n === k ? Math.sign(t.along[k]) || 1 : 0))));
    return `on ${nameSaid(h.name)} (${id}), ${off < MIDDLE_M ? 'in its middle' : `${two(off)} m ${way(plan(t.along))} of its middle`}, ${two((gaps[k] * scale) / 1000)} m from its ${side} ${long ? 'end' : 'edge'}`;
  }
  return null;
}
