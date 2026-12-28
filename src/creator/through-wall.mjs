// soulsimulation/soulsimulation#11583: what an edit put partly in, or through, a wall of the room it is in, or outside that
// room altogether. The world makes the edit (it looks at a wall for what stands beside a house, not for what is in one), and its answer said ok.
//
// It is read from what the world itself holds: the thing's own solids, else its kind's, and the walls among the solids of
// the house its room is in, all in that house's frame. A wrong word is worse than none: a thing without solids, in a slot,
// tilted, or drawn from points is not looked at, nor one that reaches less than TOLD_MM into a wall (a picture, a shelf).
// Outside is told by the room's own outline, once the thing's middle is farther past it than a wall is thick.

import { commandPrefix } from '../cli/help-text.mjs';
import { inside, NAMED_MOST, plus, rows, turn, yawQ } from './under-ground.mjs';

/** Fields of a node (`v2/tools/import-eden`): its outline, solids, line, scale; and the tag a wall's box has. */
const F = { OUTLINE: 11, SOLIDS: 12, LINE: 16, SCALE: 23 }, WALL = 1;
/** How far into a wall, and how much of its height, is told, mm; what is left between the two by the words' spot. */
const TOLD_MM = 50, CLEAR_MM = 10, OUTSIDE_MM = 300;
const Q = 2 ** 30, plain = (kind) => String(kind).split('@')[0];
/** What stands in walls, or is no thing. */
const NOT_ASKED = /:(room|floor|place|building|window|door|doorway|body)$/;
const times = ([a, b, c, d], [w, x, y, z]) => [a * w - b * x - c * y - d * z, a * x + b * w + c * z - d * y, a * y - b * z + c * w + d * x, a * z + b * y - c * x + d * w];
const level = (q) => Math.abs(q[1]) + Math.abs(q[3]) < 1e-6;
const boxes = (list) => rows(list).filter((r) => Array.isArray(r) && r.length >= 7).map((r) => r.map(Number)).filter((r) => r.slice(0, 7).every(Number.isFinite));

/** `box`, `[cx, cz, hx, hz, yaw mdeg, y0, y1]` mm of a thing standing at `at` (mm) turned `q`, `by` times as large, on
 *  the frame's plan: `{ c, axes, half, y0, y1 }`. */
function onPlan([cx, cz, hx, hz, yaw, y0, y1], { at, q } = { at: [0, 0, 0], q: [1, 0, 0, 0] }, by = 1) {
  const own = times(q, yawQ(yaw)), c = plus(at, turn(q, [cx * by, 0, cz * by])), axis = (v) => { const [x, , z] = turn(own, v); return [x, z]; };
  return { c: [c[0], c[2]], axes: [axis([1, 0, 0]), axis([0, 0, 1])], half: [hx * by, hz * by], y0: at[1] + y0 * by, y1: at[1] + y1 * by };
}
const reach = (b, n) => b.half[0] * Math.abs(b.axes[0][0] * n[0] + b.axes[0][1] * n[1]) + b.half[1] * Math.abs(b.axes[1][0] * n[0] + b.axes[1][1] * n[1]);
/** The shortest way out of `w` for `b`, `{ depth, by: [x, z] }` in mm; null when they are clear of each other. */
function outOf(b, w) {
  if (Math.min(b.y1, w.y1) - Math.max(b.y0, w.y0) < TOLD_MM) return null;
  let least = null;
  for (const n of [...w.axes, ...b.axes]) {
    const d = (b.c[0] - w.c[0]) * n[0] + (b.c[1] - w.c[1]) * n[1], depth = reach(b, n) + reach(w, n) - Math.abs(d), way = d < 0 ? -1 : 1;
    if (depth <= 0) return null;
    if (!least || depth < least.depth - 1e-6) least = { depth, by: n.map((v) => v * way) };
  }
  return least;
}
const deepest = (own, walls) => own.flatMap((b) => walls.map((w) => outOf(b, w)).filter(Boolean)).sort((a, b) => b.depth - a.depth)[0] ?? null;
/** How far `p` is from the ring `pts`. */
const fromRing = (p, pts) => Math.min(...pts.map((a, k) => {
  const b = pts[(k + 1) % pts.length], d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}));
const moved = (own, [x, z]) => own.map((b) => ({ ...b, c: [b.c[0] + x, b.c[1] + z] }));

/**
 * What the operations `ops` (a batch as the library reads it: kinds by full name, positions in µm) put into a wall of the
 * house it is in: `{ things, more }`, `things` `[{ name | id, metres, room, to }]`: how far into it, the room it is in, and
 * the nearest spot (`[x, y, z]` metres, as its `at`) where it is in that room and clear of every wall, left out when the
 * way out of the wall leads elsewhere; `outside` for one that stands past the room's edge, `metres` from it. At most NAMED_MOST; `more` counts the rest. `rowOf(id)` is a node on the copy,
 * `{ parent, kind, slot, pos, rot, fields }` with the fields by number, `entryOf(kind)` a kind's record.
 */
export function throughWall(ops, { rowOf, entryOf }) {
  const out = { things: [], more: 0 }, slotted = (v) => v !== undefined && v !== null;
  // a batch that takes something away or changes a thing's shape is judged by neither what was there nor what is now
  const held = new Map(), house = (id) => { // the walls round the node `id` and its frame in the house that has them
    if (held.has(id)) return held.get(id);
    let f = { at: [0, 0, 0], q: [1, 0, 0, 0] }, room = null, found = null;
    for (let k = id, n = 0; n < 64; n++) {
      const r = rowOf(k);
      if (!r) break;
      const walls = boxes(r.fields?.[F.SOLIDS]).filter((b) => b[7] === WALL);
      if (room && walls.length) { found = { f, room, walls: walls.map((b) => onPlan(b, undefined, Number(r.fields[F.SCALE] ?? 1e6) / 1e6)) }; break; }
      const q = (r.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q);
      if (slotted(r.slot) || !level(q) || r.parent === null || r.parent === undefined) break;
      const up = (g) => ({ at: plus((r.pos ?? [0, 0, 0]).map((v) => Number(v) / 1000), turn(q, g.at)), q: times(q, g.q) });
      if (/:room$/.test(plain(r.kind)) && !room) room = { id: k, ring: rows(r.fields?.[F.OUTLINE]).map((p) => p.map(Number)), f: { at: [0, 0, 0], q: [1, 0, 0, 0] } };
      f = up(f);
      if (room) room.f = up(room.f);
      k = String(r.parent);
    }
    held.set(id, found);
    return found;
  };
  for (const o of ops) {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || slotted(o.slot)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields }, fields = was?.fields ?? {};
    if (!was || typeof was.parent !== 'string' || NOT_ASKED.test(plain(was.kind)) || rows(fields[F.OUTLINE]).length || rows(fields[F.LINE]).length) continue;
    const mine = boxes(fields[F.SOLIDS] ?? entryOf(was.kind)?.geometry?.solids_mm), q = Array.isArray(o.orientation) && !slotted(o.yaw) ? o.orientation.map((c) => Number(c) / Q) : yawQ(o.yaw);
    const h = level(q) ? house(was.parent) : null;
    if (!h) continue;
    const at = o.at.map((v) => Number(v) / 1000), by = Number(fields[F.SCALE] ?? 1e6) / 1e6;
    const own = mine.map((b) => onPlan(b, { at: plus(h.f.at, turn(h.f.q, at)), q: times(h.f.q, q) }, by)), first = deepest(own, h.walls);
    const ring = h.room.ring.map(([x, z]) => { const p = plus(h.room.f.at, turn(h.room.f.q, [x, 0, z])); return [p[0], p[2]]; });
    const spot = plus(h.f.at, turn(h.f.q, at)), here = [spot[0], spot[2]], past = ring.length > 2 && !inside(here, ring) ? fromRing(here, ring) : 0;
    const into = !!first && first.depth >= TOLD_MM;
    if (!into && past < OUTSIDE_MM) continue;
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    const which = o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 };
    if (!into) { out.things.push({ ...which, metres: Math.round(past / 10) / 100, room: h.room.id, outside: true }); continue; }
    // out of one wall, then of the next (a corner has two)
    const shift = [0, 0];
    let left = first;
    for (let k = 0; left && k < 4; k++, left = deepest(moved(own, shift), h.walls)) left.by.forEach((v, i) => { shift[i] += v * (left.depth + CLEAR_MM); });
    const free = !left && ring.length > 2 && moved(own, shift).every((b) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([i, j]) => inside([0, 1].map((n) => b.c[n] + i * b.half[0] * b.axes[0][n] + j * b.half[1] * b.axes[1][n]), ring)));
    const [w, x, y, z] = h.f.q, own_ = turn([w, -x, -y, -z], [shift[0], 0, shift[1]]);
    out.things.push({ ...which, metres: Math.round(first.depth / 10) / 100, room: h.room.id,
      ...(free ? { to: plus(at, own_).map((v) => Math.round(v) / 1000 + 0) } : {}) });
  }
  return out;
}

/** An answer whose edit left things in a wall (`through_wall`, `throughWall`'s, each placed one by its new id now), with the
 *  words: each row's `fix`, the command that takes it out of the wall, and one `warning` after any there is. */
export function withThroughWall(answer, creator) {
  const all = answer?.through_wall;
  if (!Array.isArray(all) || !all.length) return answer;
  const more = answer.through_wall_more ?? 0, seat = creator ? ` --creator ${creator}` : '';
  const said = all.map(({ name: _, ...r }) => (r.id === undefined ? r : { ...r, fix: `${commandPrefix()} god move ${r.id} ${r.to ? `--at ${r.to.join(',')}` : `--inside ${r.room}`}${seat}` }));
  const one = said[0], m = one.outside ? `stands ${one.metres.toFixed(2)} m outside the room it is in` : `reaches ${one.metres.toFixed(2)} m into a wall of the room it is in`;
  const mends = one.fix ? `\`${one.fix}\` ${one.to ? 'puts it just clear of the wall' : 'finds it a free spot in the room'}` : one.to ? `--at ${one.to.join(',')} is just clear of the wall` : `--inside ${one.room} finds a free spot in the room`;
  const words = all.length === 1 && !more ? `it ${m}: ${mends}` : `${all.length + more} things are in a wall of the room they are in, or outside it; the first ${m}: ${mends}${one.fix ? ', and each has its own fix' : ''}${more ? ` (${more} more are not named)` : ''}`;
  return { ...answer, through_wall: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
