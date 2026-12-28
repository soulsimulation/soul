// A creator's own thing that a Soul can do nothing with is told so where the maker can still change it: in the answer of
// `check define`, `define`, `define-kit` and `adopt` (soulsimulation/soulsimulation#11722), and with it the way up,
// written out for that very record. The world gives a thing the floors, stairs and ladders its record names; a maker who is
// not told so hands over a ship nobody gets aboard.
//
// What a Soul can do is read as `god look` reads it (`what-for.mjs`), from the record alone: nothing is asked of a world.

import { useOf } from './what-for.mjs';

/** The least top a way up is written for, each way, mm: room to walk about (the world cuts a floor back by 341 mm at each
 *  edge). A lamp or a flower bed has a top too, and nobody is to be sent up there. */
export const FLOOR_LEAST_MM = 2000;
/** The highest top a body steps onto from the ground, mm: two steps of the world's 220. */
export const STEP_UP_MM = 440;
/** What stands over a floor lower than this leaves no room for a body, mm (the world's `STANDING_HEIGHT_MM`). */
const HEAD_MM = 1800;

const list = (v) => (Array.isArray(v) ? v : []);
const whole = (v) => Number.isSafeInteger(v);
/** A box turned by whole quarter turns, as `{ x0, x1, z0, z1, from, top }`; null for one turned otherwise or not readable. */
function square(row) {
  if (!Array.isArray(row) || row.length !== 7 || !row.every(whole) || row[4] % 90_000) return null;
  const [cx, cz, a, b, yaw, from, top] = row, [hx, hz] = (yaw / 90_000) % 2 ? [b, a] : [a, b];
  return { x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz, from, top };
}
const over = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/** A ladder from the ground to a floor whose middle is `at`, `deep` mm from front to back, at the face nearer to its edge. */
const ladderTo = (bounds, top, at, deep) => ({ face: bounds[2] / 2 - (at[1] + deep / 2) <= bounds[2] / 2 + (at[1] - deep / 2) ? 'front' : 'back', at_mm: at[0], bottom_mm: 0, top_mm: top });

/** The largest floor of a record too high to step on, where the record has no stairs or ladder at all: `{ top_mm, ladders }`, or null. */
export function noWayUp(record) {
  const g = record?.geometry, b = g?.bounds_mm;
  if (record?.owner !== 'thing' || record.building || !Array.isArray(b) || b.length !== 3 || !b.every(whole) || g.deck || list(g.stairs).length || list(g.ladders).length) return null;
  const floors = list(g.floors).filter((f) => whole(f?.top_mm) && list(f.size_mm).length === 2 && f.size_mm.every(whole) && !f.while_joined);
  if (!floors.length || floors.some((f) => f.top_mm <= STEP_UP_MM)) return null;
  const f = floors.sort((p, q) => q.size_mm[0] * q.size_mm[1] - p.size_mm[0] * p.size_mm[1])[0], at = list(f.at_mm).length === 2 && f.at_mm.every(whole) ? f.at_mm : [0, 0];
  return { top_mm: f.top_mm, ladders: [ladderTo(b, f.top_mm, at, f.size_mm[1])] };
}

/**
 * The way up on a thing by its record: `{ floors: [row], ladders?: [row] }` to put in its `geometry`, or null where its
 * boxes give no top a body can stand on, or where it has a way of its own already. The top is that of its largest box with
 * room to stand and nothing over it, the lower of two as large; its boxes are what a body walks into, so the drawn deck may be a little off.
 */
export function wayUp(record) {
  const g = record?.geometry, b = g?.bounds_mm;
  if (record?.owner !== 'thing' || record.building || !Array.isArray(b) || b.length !== 3 || !b.every(whole)) return null;
  if (['floors', 'stairs', 'ladders'].some((k) => list(g[k]).length) || g.deck || g.doorway) return null;
  const rows = g.solids_mm === undefined ? [[0, 0, Math.floor(b[0] / 2), Math.floor(b[2] / 2), 0, 0, b[1]]] : list(g.solids_mm);
  const boxes = rows.map(square), turned = rows.filter((_, i) => !boxes[i]).map((r) => (Array.isArray(r) && r.length === 7 && r.every(whole) ? { r: Math.hypot(r[2], r[3]), x: r[0], z: r[1], from: r[5], top: r[6] } : null));
  if (turned.includes(null)) return null;
  const round = turned.map((t) => ({ x0: t.x - t.r, x1: t.x + t.r, z0: t.z - t.r, z1: t.z + t.r, from: t.from, top: t.top }));
  const all = [...boxes.filter(Boolean), ...round];
  const free = boxes.filter((x) => x && x.x1 - x.x0 >= FLOOR_LEAST_MM && x.z1 - x.z0 >= FLOOR_LEAST_MM && x.top <= b[1]
    && Math.max(Math.abs(x.x0), Math.abs(x.x1)) * 2 <= b[0] && Math.max(Math.abs(x.z0), Math.abs(x.z1)) * 2 <= b[2]
    && !all.some((y) => y !== x && over(x, y) && y.top > x.top && y.from < x.top + HEAD_MM));
  const best = free.sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0) || p.top - q.top)[0];
  if (!best) return null;
  const at = [Math.round((best.x0 + best.x1) / 2), Math.round((best.z0 + best.z1) / 2)];
  return { floors: [{ top_mm: best.top, size_mm: [best.x1 - best.x0, best.z1 - best.z0], at_mm: at }],
    ...(best.top > STEP_UP_MM ? { ladders: [ladderTo(b, best.top, at, best.z1 - best.z0)] } : {}) };
}

/**
 * What is said of the records an edit defines when Souls can do nothing with what it makes, or cannot get up to the floor it
 * has: `{ use }`, or `{}`. It is a fact
 * and the next command, once, and no edit is refused for it. Silent for a thing with less than FLOOR_LEAST_MM of ground each
 * way (a statue, a fence, a lamp: made to be looked at) and for an edit that defines several kinds (the parts of a scene).
 */
export function nothingToDo(records, { god = 'god' } = {}) {
  const [record, ...more] = records.filter((r) => r && typeof r === 'object'), b = record?.geometry?.bounds_mm;
  if (more.length || record?.owner !== 'thing' || !Array.isArray(b) || !(Math.min(b[0], b[2]) >= FLOOR_LEAST_MM)) return {};
  const high = noWayUp(record);
  if (high) {
    return { use: { say: `its floor ${high.top_mm / 1000} m up has no way up of its own`, up: `to let Souls up, add to its geometry (and draw the ladder: only what is in looks is seen): ${JSON.stringify({ ladders: high.ladders }).slice(1, -1)}`,
      more: `${god} help ways: up, in and on` } };
  }
  const boxes = Array.isArray(record.geometry.solids_mm) ? record.geometry.solids_mm.filter((r) => Array.isArray(r) && r.length === 7) : [[0, 0, b[0] / 2, b[2] / 2, 0, 0, b[1]]];
  // `say` is there only where its record gives a Soul nothing: no act, no seat, no floor, no part to play
  if (!useOf('this', record, { boxes, god })?.say) return {};
  const up = wayUp(record);
  return { use: { say: 'Souls can walk up to it and nothing else. If it is only to be looked at, it is complete.',
    ...(up ? { up: `to let them on top, ${up.floors[0].top_mm / 1000} m up, add to its geometry${up.ladders ? ' (and draw the ladder: only what is in looks is seen)' : ''}: ${JSON.stringify(up).slice(1, -1)}` } : {}),
    more: `${god} help ways: up, in and on; ${god} help acts: what is done there` } };
}
