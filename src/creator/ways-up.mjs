// A creator's own thing that a Soul can do nothing with is told so where the maker can still change it: in the answer of
// `check define`, `define`, `define-kit`, `adopt` and `make` (soulsimulation/soulsimulation#11722), and with it the way up,
// written out for that very record. The world gives a thing the floors, stairs and ladders its record names; a maker who is
// not told so hands over a ship nobody gets aboard.
//
// What a Soul can do is read as `god look` reads it (`what-for.mjs`), from the record alone: nothing is asked of a world.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanEntry } from '../soul/clean.mjs';
import { useOf } from './what-for.mjs';

/** The least top a way up is written for, each way, mm: room to walk about (the world cuts a floor back by 341 mm at each
 *  edge). A lamp or a flower bed has a top too, and nobody is to be sent up there. */
export const FLOOR_LEAST_MM = 2000;
/** The highest top told to be stepped onto from the ground, mm; a higher one needs a stair, a ramp or a ladder. The world
 *  means two steps of 220, 440 in all (`sim::ground` `treads_of`), but does not take a body up at 440 itself, where the ground
 *  joins no step of exactly 220 (`meets`): this keeps clear of that edge. */
export const STEP_UP_MM = 430;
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
/** What rounding to whole millimetres may move an edge by: `make` sizes each box by itself, so two that met may lie this far
 *  over each other, and one that ended with its bounds this far past them. */
const ROUNDED_MM = 1;
/** `x` within bounds `b` and with a whole middle, as a floor's row is; null where more than rounding sticks out. */
function within(x, b) {
  const [hx, hz] = [Math.floor(b[0] / 2), Math.floor(b[2] / 2)];
  if (Math.max(-x.x0, x.x1) > hx + ROUNDED_MM || Math.max(-x.z0, x.z1) > hz + ROUNDED_MM) return null;
  const cut = (from, to, half) => { const lo = Math.max(from, -half), hi = Math.min(to, half); return [lo, hi - Math.abs((lo + hi) % 2)]; };
  const [[x0, x1], [z0, z1]] = [cut(x.x0, x.x1, hx), cut(x.z0, x.z1, hz)];
  return { ...x, x0, x1, z0, z1 };
}

/** What a record's bodies walk into, each as the square round it; null where a row cannot be read. None given: its bounds. */
function boxesOf(g, b) {
  if (g.solids_mm === undefined) return [square([0, 0, Math.floor(b[0] / 2), Math.floor(b[2] / 2), 0, 0, b[1]])];
  const all = list(g.solids_mm).map((r) => {
    if (!Array.isArray(r) || r.length !== 7 || !r.every(whole)) return null;
    const far = Math.hypot(r[2], r[3]);
    return square(r) ?? { x0: r[0] - far, x1: r[0] + far, z0: r[1] - far, z1: r[1] + far, from: r[5], top: r[6], turned: true };
  });
  return all.includes(null) ? null : all;
}

/** How far within its edge a floor is walked on, mm: a body's radius and a margin. */
const EDGE_MM = 341;
/** How far behind the side of the bounds it stands at a ladder still reaches a floor, mm: the world carries its top 1,000
 *  across (`APRON_MAX`) to where the floor is walked on. */
export const LADDER_REACH_MM = 1000 - EDGE_MM;
/** Half of what a body needs beside the ladder's line, mm. */
const BESIDE_MM = 400;
/**
 * A ladder from the ground to the floor `f` (`{ x0, x1, z0, z1, top }`), at the side it lies nearer to; null where it lies
 * further in than a ladder reaches, or where something stands between, a rail on the floor's own edge too. `boxes`: what
 * bodies walk into.
 */
function ladderTo(bounds, f, boxes) {
  const x = Math.round((f.x0 + f.x1) / 2), half = bounds[2] / 2;
  const sides = [{ face: 'front', gap: half - f.z1, z0: f.z1 - EDGE_MM, z1: half }, { face: 'back', gap: f.z0 + half, z0: -half, z1: f.z0 + EDGE_MM }].sort((p, q) => p.gap - q.gap);
  const at = sides.find((s) => s.gap <= LADDER_REACH_MM && !boxes.some((y) => over(y, { x0: x - BESIDE_MM, x1: x + BESIDE_MM, z0: s.z0, z1: s.z1 }) && y.top > f.top && y.from < f.top + HEAD_MM));
  return at ? { face: at.face, at_mm: x, bottom_mm: 0, top_mm: f.top } : null;
}
const wayless = (record, b) => record?.owner === 'thing' && !record.building && Array.isArray(b) && b.length === 3 && b.every(whole);

/**
 * The largest floor of a record that has only floors too high to step on, and no stairs or ladder at all: `{ top_mm,
 * ladders? }`, or null. No `ladders` where none would reach it: then a stair is its maker's to place.
 */
export function noWayUp(record) {
  const g = record?.geometry, b = g?.bounds_mm;
  if (!wayless(record, b) || g.deck || list(g.stairs).length || list(g.ladders).length) return null;
  const floors = list(g.floors).filter((f) => whole(f?.top_mm) && list(f.size_mm).length === 2 && f.size_mm.every(whole) && !f.while_joined);
  if (!floors.length || floors.some((f) => f.top_mm <= STEP_UP_MM)) return null;
  const f = floors.sort((p, q) => q.size_mm[0] * q.size_mm[1] - p.size_mm[0] * p.size_mm[1])[0], [x, z] = list(f.at_mm).length === 2 && f.at_mm.every(whole) ? f.at_mm : [0, 0], [w, d] = f.size_mm;
  const boxes = boxesOf(g, b), ladder = boxes && ladderTo(b, { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top: f.top_mm }, boxes);
  return { top_mm: f.top_mm, ...(ladder ? { ladders: [ladder] } : {}) };
}

/**
 * The way up on a thing by its record: `{ floors: [row], ladders?: [row] }` to put in its `geometry`, or null where its
 * boxes give no top a body can stand on and get up to, or where it has a way of its own already. The top is that of its
 * largest box with room to stand, nothing over it and a ladder that reaches it, the lower of two as large; its boxes are
 * what a body walks into, so the drawn deck may be a little off.
 */
export function wayUp(record) {
  const g = record?.geometry, b = g?.bounds_mm;
  if (!wayless(record, b) || ['floors', 'stairs', 'ladders'].some((k) => list(g[k]).length) || g.deck || g.doorway) return null;
  const boxes = boxesOf(g, b), size = (x) => (x.x1 - x.x0) * (x.z1 - x.z0);
  const less = (x) => ({ x0: x.x0 + ROUNDED_MM, x1: x.x1 - ROUNDED_MM, z0: x.z0 + ROUNDED_MM, z1: x.z1 - ROUNDED_MM });
  const free = (boxes ?? []).filter((x) => !x.turned && x.top <= b[1] && !boxes.some((y) => y !== x && over(less(x), y) && y.top > x.top && y.from < x.top + HEAD_MM))
    .flatMap((x) => within(x, b) ?? []).filter((x) => x.x1 - x.x0 >= FLOOR_LEAST_MM && x.z1 - x.z0 >= FLOOR_LEAST_MM);
  for (const x of free.sort((p, q) => size(q) - size(p) || p.top - q.top)) {
    const ladder = x.top > STEP_UP_MM ? ladderTo(b, x, boxes) : null;
    if (x.top > STEP_UP_MM && !ladder) continue;
    return { floors: [{ top_mm: x.top, size_mm: [x.x1 - x.x0, x.z1 - x.z0], at_mm: [(x.x0 + x.x1) / 2, (x.z0 + x.z1) / 2] }], ...(ladder ? { ladders: [ladder] } : {}) };
  }
  return null;
}

/**
 * What is said of the records an edit defines when Souls can do nothing with what it makes, or cannot get up to the floor it
 * has: `{ use }`, or `{}`. It is a fact and the next command, once, and no edit is refused for it. Silent for a thing with less than FLOOR_LEAST_MM of ground each
 * way (a statue, a fence, a lamp: made to be looked at) and for an edit that defines several kinds (the parts of a scene).
 */
export function nothingToDo(records, { god = 'god' } = {}) {
  const [record, ...more] = records.filter((r) => r && typeof r === 'object'), b = record?.geometry?.bounds_mm;
  if (more.length || record?.owner !== 'thing' || !Array.isArray(b) || !(Math.min(b[0], b[2]) >= FLOOR_LEAST_MM)) return {};
  const high = noWayUp(record);
  if (high) {
    return { use: { say: `its floor ${high.top_mm / 1000} m up has no way up of its own`, ...(high.ladders ? { up: `to let Souls up, add to its geometry (and draw the ladder: only what is in looks is seen): ${JSON.stringify({ ladders: high.ladders }).slice(1, -1)}` } : {}),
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

/** The same of a kind `make` made: read from the record it kept in this home (`saved`), which is the file the rows go into.
 *  The world has the kind by now: a file that cannot be read leaves this out, never the rest of the answer. */
export function nothingToDoMade(said, home, words) {
  if (said?.ok === false || !said?.saved) return {};
  try { return nothingToDo([cleanEntry(JSON.parse(readFileSync(join(home, said.saved), 'utf8')))], words); } catch { return {}; }
}
