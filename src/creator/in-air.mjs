// soulsimulation/soulsimulation#11583: what an edit put in the air over the open ground, where nothing holds it. The edit is
// made all the same (a kite, a lantern on a line), and its answer says how high it hangs and the command that stands it
// on the ground.
//
// A wrong word is worse than none, so it is said only of a thing whose shape is known, that stands level and straight on
// the open ground's own frame, over dry ground, with nothing within HOLD_UM of it that reaches as high as its foot (the land
// itself is no thing), in the world or in the same edit, and nothing near of a shape nobody here knows. One moved that hung there before is meant so.

import { commandPrefix } from '../cli/help-text.mjs';
import { standsUnboxed } from './genesis.mjs';
import { worldPose } from './named.mjs';
import { into } from './off-top.mjs';
import { boxesOf, inside, ON_UM, plus, rows, turn, writesGround, yawQ } from './under-ground.mjs';

/** Fields of a node (`v2/tools/import-eden`): its outline, solids, a floor's surfaces, its line and the line's width, a
 *  water's level, scale; the course of a thing under way. */
const F = { OUTLINE: 11, SOLIDS: 12, SURFACES: 14, LINE: 16, WIDTH: 17, LEVEL: 18, SCALE: 23, COURSE: 80 };
/** How high over the ground is told, how near something may be to hold it, and how near something of an unknown shape, µm. */
const AIR_UM = 300_000, HOLD_UM = 500_000, UNKNOWN_UM = 3_000_000;
/** The most things an answer names: whoever hangs many up meant it, and pays for every word. The rest are counted. */
const NAMED_MOST = 4;
const Q = 2 ** 30, slotted = (v) => v !== undefined && v !== null;
/** The kinds of nodes that are no thing with a shape. */
const PLAIN = /:(ground|floor|room|window|place|door|doorway|body)$/;
const plain = (kind) => String(kind).split('@')[0];
const level = (q) => Math.abs(q[1]) + Math.abs(q[3]) < 1e-6;
const turnOf = (o) => (Array.isArray(o.orientation) && !slotted(o.yaw) ? o.orientation.map((c) => Number(c) / Q) : yawQ(o.yaw));
const ringOf = (points, f) => rows(points).map(([x, z]) => { const p = plus(f.at, turn(f.q, [Number(x) * 1000, 0, Number(z) * 1000])); return [p[0], p[2]]; });
/** How far the point `p` is from the line `pts`. */
const fromLine = (p, pts) => Math.min(Infinity, ...pts.slice(1).map((b, k) => { const a = pts[k], d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]); }));

/**
 * What the operations `ops` (a batch as the library reads it) hang in the air over the open ground `ground`: `{ things,
 * more }`, `things` `[{ name | id, metres, at }]`: how high its foot is over the ground, and its spot in plan (metres).
 * At most NAMED_MOST; `more` counts the rest. `ground`, `lift`, `entryOf` as in `underGround`; `rowOf(id)` gives a thing's
 * `pos` and `rot` too; `things()` is the copy's nodes, `{ id, parent, kind, soul, fields, pose: { at, orientation } }`, and
 * `waters()` the fields of each water on the ground, each asked for once and only when something is so high.
 */
export function inAir(ops, { ground, lift, entryOf, rowOf, things, waters }) {
  const out = { things: [], more: 0 };
  if (!ground || !lift || writesGround(ops)) return out;
  const G = String(ground), shapeOf = (kind, fields) => boxesOf(entryOf(kind), fields[F.SOLIDS], Number(fields[F.SCALE] ?? 1e6) / 1e6);
  /** How high the foot of `boxes`, at `at` turned `q`, is over the highest ground under it, µm, and how far they reach in plan; null off the ground. */
  const over = (boxes, at, q) => {
    const corners = boxes.flatMap(([cx, cz, hx, hz, yaw]) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([u, k]) => plus(at, turn(q, plus([cx * 1000, 0, cz * 1000], turn(yawQ(yaw), [u * hx * 1000, 0, k * hz * 1000]))))));
    const high = [at, ...corners].map(([x, , z]) => lift(Math.round(x), Math.round(z)));
    return high.includes(null) ? null : { foot: at[1] + Math.min(...boxes.map((b) => b[5])) * 1000, ground: Math.max(...high), wide: Math.max(...corners.map(([x, , z]) => Math.hypot(x - at[0], z - at[2]))) };
  };
  /** Whether nothing in `near` (the shapes round it) nor a water is where it could hold the thing `self`, at `at`. */
  const free = (near, wet, at, { foot, ground: low, wide }, self) => !wet.some((ring) => ring(at)) && !near.some((o) => {
    if (o.self === self) return false;
    if (o.unknown) return Math.hypot(o.at[0] - at[0], o.at[2] - at[2]) <= UNKNOWN_UM + wide;
    return o.boxes.some(([cx, cz, hx, hz, yaw, , y1]) => {
      if (!level(o.q)) return Math.hypot(o.at[0] - at[0], o.at[2] - at[2]) <= (Math.hypot(cx, cz) + Math.hypot(hx, hz) + Math.abs(y1)) * 1000 + wide + HOLD_UM;
      if (o.at[1] + y1 * 1000 < foot - ON_UM) return false;
      const [x, , z] = into({ at: [cx * 1000, 0, cz * 1000], q: yawQ(yaw) }, into(o, [at[0], o.at[1], at[2]]));
      return Math.hypot(Math.max(0, Math.abs(x) - hx * 1000), Math.max(0, Math.abs(z) - hz * 1000)) <= wide + HOLD_UM;
    }) || o.rings.some((r) => r.y >= foot - ON_UM && (inside([at[0], at[2]], r.ring) || fromLine([at[0], at[2]], [...r.ring, r.ring[0]]) <= wide + HOLD_UM))
      || (o.drawn !== undefined && foot - low <= o.drawn.high + ON_UM && ((o.drawn.ring.length > 2 && inside([at[0], at[2]], o.drawn.ring)) || fromLine([at[0], at[2]], [...o.drawn.ring, ...o.drawn.ring.slice(0, 1)]) <= wide + HOLD_UM || fromLine([at[0], at[2]], o.drawn.line) <= o.drawn.half + wide + HOLD_UM));
  });
  /** The shapes of the copy's things in the ground's frame, those in `moved` where the edit puts them; each with `self`, the thing on the ground it is part of. */
  const shapes = (moved = new Map()) => {
    const all = things().filter((n) => n.id !== G), byId = new Map(all.map((n) => { const o = moved.get(n.id); return [n.id, o ? { ...n, pose: { at: o.at.map(Number), orientation: o.orientation && !slotted(o.yaw) ? o.orientation : slotted(o.yaw) ? yawQ(o.yaw).map((c) => c * Q) : n.pose.orientation } } : n]; }));
    return all.flatMap((n) => {
      let top = n;
      while (byId.has(top.parent)) top = byId.get(top.parent);
      if (top.parent !== G || n.soul) return [];
      const f = worldPose({ byId }, n.id), entry = entryOf(n.kind), land = standsUnboxed(entry), line = ringOf(n.fields[F.LINE], f), ring = ringOf(n.fields[F.OUTLINE], f);
      // the size of a kind is no box of the land, nor of what is drawn from its points: that reaches so high over the ground wherever it is drawn
      const own = land || line.length || ring.length, boxes = own ? boxesOf(undefined, n.fields[F.SOLIDS]) : shapeOf(n.kind, n.fields), rings = rows(n.fields[F.SURFACES]).map(([y, r]) => ({ y: f.at[1] + Number(y) * 1000, ring: ringOf(r, f) }));
      const drawn = !land && own && !/:room$/.test(plain(n.kind)) ? { ring, line, half: Number(n.fields[F.WIDTH] ?? 0) * 500, high: Number(entry?.geometry?.bounds_mm?.[1] ?? 0) * 1000 } : undefined;
      return [{ self: top.id, at: f.at, q: f.q, boxes, rings, drawn, unknown: !boxes.length && !rings.length && !own && !entry && !PLAIN.test(plain(n.kind)) }];
    });
  };
  let as, before, wet;
  for (const [k, o] of ops.entries()) {
    if (!['place', 'move'].includes(o?.op) || !Array.isArray(o.at) || slotted(o.slot) || slotted(o.support)) continue;
    const was = o.op === 'move' ? rowOf(String(o.node)) : { parent: o.in, kind: o.kind, fields: o.fields }, fields = was?.fields ?? {};
    if (!was || String(was.parent) !== G || slotted(was.slot) || fields[F.COURSE] !== undefined || rows(fields[F.OUTLINE]).length || rows(fields[F.LINE]).length || PLAIN.test(plain(was.kind))) continue;
    const entry = entryOf(was.kind), boxes = shapeOf(was.kind, fields), at = o.at.map(Number), q = o.op === 'move' && !slotted(o.yaw) && !o.orientation ? (was.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q) : turnOf(o);
    if (!boxes.length || entry?.roams !== undefined || standsUnboxed(entry) || !level(q)) continue;
    const here = over(boxes, at, q);
    if (!here || here.foot - here.ground < AIR_UM) continue;
    // what the same edit puts down may hold it too; one it puts something in reaches nobody knows how high
    as ??= [...shapes(new Map(ops.filter((m) => m?.op === 'move' && Array.isArray(m.at)).map((m) => [String(m.node), m]))), ...ops.flatMap((m, i) => (m?.op === 'place' && Array.isArray(m.at) && String(m.in) === G
      ? [{ self: i, at: m.at.map(Number), q: turnOf(m), rings: [], boxes: shapeOf(m.kind, m.fields ?? {}), unknown: !entryOf(m.kind) || ops.some((c) => c?.op === 'place' && c !== m && Number.isInteger(c.in) && c.in === m.name) }] : []))];
    wet ??= waters().map((w) => { const f = { at: [0, 0, 0], q: [1, 0, 0, 0] }, ring = ringOf(w[F.OUTLINE], f), line = ringOf(w[F.LINE], f), half = Number(w[F.WIDTH] ?? 0) * 500; return ([x, , z]) => (ring.length > 2 && inside([x, z], ring)) || fromLine([x, z], line) <= half; });
    if (!free(as, wet, at, here, o.op === 'move' ? String(o.node) : k)) continue;
    if (o.op === 'move') {
      const old = (was.pos ?? [0, 0, 0]).map(Number), oldQ = (was.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q), there = level(oldQ) ? over(boxes, old, oldQ) : null;
      if (there && there.foot - there.ground >= AIR_UM && free(before ??= shapes(), wet, old, there, String(o.node))) continue;
    }
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    out.things.push({ ...(o.op === 'move' ? { id: String(o.node) } : { name: o.name ?? 1 }), metres: Math.round((here.foot - here.ground) / 10_000) / 100, at: [at[0], at[2]].map((v) => Math.round(v / 1000) / 1000) });
  }
  return out;
}

/** An answer whose edit hung things in the air (`in_air`, `inAir`'s things, each placed one by its new id now;
 *  `in_air_more`), with the words: each one's `fix`, the command that stands it on the ground, and one `warning`. */
export function withInAir(answer, creator) {
  const all = answer?.in_air;
  if (!Array.isArray(all) || !all.length) return answer;
  const n = all.length + (answer.in_air_more ?? 0), said = all.map(({ name: _, ...r }) => (r.id === undefined ? r : { ...r, fix: `${commandPrefix()} god move ${r.id} --at ${r.at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const [first] = said, words = `${n === 1 ? 'it hangs in the air and nothing holds it,' : `${n} things hang in the air and nothing holds them, the first`} ${first.metres.toFixed(1)} m over the ground at ${first.at.join(',')}; ${first.fix ? `\`${first.fix}\`` : `--at ${first.at.join(',')}`} stands it there`;
  return { ...answer, in_air: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
