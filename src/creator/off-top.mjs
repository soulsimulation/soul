// soulsimulation/soulsimulation#9634: what an edit moved past the edge of what it stood on and left in the air there, a
// cup beside its table still at the table's height. The edit is made all the same; its answer says so, with the command
// that sets the thing down on what that stood on: a room's floor, the table a tray stands on, the open ground.
//
// A wrong word is worse than none, so it is said only when all of it is known: the thing stood on a top its host is
// known to have (a slot's own point on one counts; a shelf with one box round the whole has none), nothing else on the
// copy may hold it where it is now, and the place under it is found.

import { commandPrefix } from '../cli/help-text.mjs';
import { boxesOf, inside, NAMED_MOST, ON_UM, plus, rows, turn, yawQ } from './under-ground.mjs';

/** Fields of a node (`v2/tools/import-eden`): its outline, solids, a floor's surfaces, scale; the ground's tiles. */
const F = { OUTLINE: 11, SOLIDS: 12, SURFACES: 14, SCALE: 23, TILES: 25 };
const Q = 2 ** 30;
const times = ([a, b, c, d], [w, x, y, z]) => [a * w - b * x - c * y - d * z, a * x + b * w + c * z - d * y, a * y - b * z + c * w + d * x, a * z + b * y - c * x + d * w];
/** The point `p` of a frame's parent, in the frame `{ at, q }`. */
const into = ({ at, q: [w, x, y, z] }, p) => turn([w, -x, -y, -z], p.map((v, k) => v - at[k]));
const slotted = (v) => v !== undefined && v !== null;

/** Whether the point `p` (µm, the boxes' frame) is on a top of `boxes`, or, with `anywhere`, on or in any of them. */
const on = (boxes, scale, p, anywhere) => boxes.some(([cx, cz, hx, hz, yaw, y0, y1]) => {
  const um = 1000 * scale, [a, , b] = into({ at: [cx * um, 0, cz * um], q: yawQ(yaw) }, [p[0], 0, p[2]]);
  return Math.abs(a) <= hx * um + ON_UM && Math.abs(b) <= hz * um + ON_UM && p[1] <= y1 * um + ON_UM && p[1] >= (anywhere ? y0 : y1) * um - ON_UM;
});

/**
 * What the moves of `ops` (a batch as the library reads it: positions in µm) take off the top of what they stand on and
 * leave in the air beside it: `{ things, more }`, `things` `[{ id, over, in, at }]`: how high over the place under it
 * (metres), the node it would be set down in, and where in that node's frame (`x,z`, or `x,y,z` on a thing's top or a
 * floor's surface, metres). At most NAMED_MOST; `more` counts the rest.
 *
 * `all` is the copy's rows before the edit by id, each `{ parent, kind, slot, slots, pos, rot, fields }` with the fields
 * by number; `entryOf(kind)` a kind's record; `lift()` gives the open ground's height, `(xUm, zUm) => µm` or null, asked
 * for once and only when something is off its top. A batch that does more than move things to places it says is not
 * read: what it makes, takes away or sets in a slot may be what holds them.
 */
export async function offTop(ops, { all, entryOf, lift }) {
  const out = { things: [], more: 0 };
  if (!ops.length || !ops.every((o) => o?.op === 'move' && Array.isArray(o.at) && !slotted(o.slot))) return out;
  const moved = new Map(ops.map((o) => [String(o.node), o]));
  const row = (id) => all.get(String(id)), host = (r) => row(r.parent);
  /** Where `r` is in its parent's frame: before the edit, or with `o`, its move. */
  const local = (r, o) => {
    const at = (o?.at ?? r.pos ?? [0, 0, 0]).map(Number);
    const q = o && slotted(o.yaw) ? yawQ(o.yaw) : (o?.orientation ?? r.rot ?? [Q, 0, 0, 0]).map((c) => Number(c) / Q);
    if (o || !slotted(r.slot)) return { at, q };
    const s = rows(host(r)?.slots).find((x) => Number(x[0]) === Number(r.slot));
    if (!s) return null; // a slot whose point is not known
    const t = yawQ(s[4]);
    return { at: plus([Number(s[1]) * 1000, Number(s[2]) * 1000, Number(s[3]) * 1000], turn(t, at)), q: times(t, q) };
  };
  const shape = (r) => boxesOf(entryOf(r.kind), r.fields[F.SOLIDS]), scale = (r) => Number(r.fields[F.SCALE] ?? 1e6) / 1e6;
  const off = ops.filter((o) => {
    const r = row(o.node), h = r && host(r);
    if (!h || h.fields[F.TILES] !== undefined) return false;
    const boxes = shape(h), was = boxes.length ? local(r) : null;
    return was && on(boxes, scale(h), was.at) && !on(boxes, scale(h), o.at.map(Number), true);
  });
  if (!off.length) return out;

  // every pose in the open ground's own frame, as the edit leaves it; null for what does not stand on it
  const poses = new Map();
  const poseOf = (id) => {
    if (poses.has(id)) return poses.get(id);
    const r = row(id), up = r && host(r);
    let p = null;
    if (r?.fields[F.TILES] !== undefined) p = { at: [0, 0, 0], q: [1, 0, 0, 0], ground: id };
    else if (up) {
      const u = poseOf(String(r.parent)), l = u && local(r, moved.get(id));
      p = l && { at: plus(u.at, turn(u.q, l.at)), q: times(u.q, l.q), ground: u.ground };
    }
    poses.set(id, p);
    return p;
  };
  const shapes = [...all].flatMap(([id, r]) => {
    const boxes = r.fields[F.TILES] === undefined ? shape(r) : [], floors = rows(r.fields[F.SURFACES]);
    const f = boxes.length || floors.length ? poseOf(String(id)) : null;
    if (!f) return [];
    // how far in plan any of it is from its origin: a turn in the plan alone, so one tilted is asked in full
    const far = Math.max(...boxes.map(([cx, cz, hx, hz]) => (Math.hypot(cx, cz) + Math.hypot(hx, hz)) * 1000 * scale(r)), ...floors.flatMap(([, ring]) => rows(ring).map(([x, z]) => Math.hypot(Number(x), Number(z)) * 1000)));
    return [{ id: String(id), f, boxes, floors, scale: scale(r), reach: Math.abs(f.q[1]) + Math.abs(f.q[3]) > 1e-6 ? Infinity : far + 2 * ON_UM }];
  });
  /** The nodes over `id`, itself first. */
  const upFrom = (id) => { const ids = []; for (let k = String(id); row(k); k = String(row(k).parent)) ids.push(k); return ids; };
  const over = (floors, p) => floors.filter(([, ring]) => inside([p[0] / 1000, p[2] / 1000], rows(ring).map((c) => c.map(Number)))).map(([y]) => Number(y) * 1000);
  /** Whether anything but the thing `id` and what it holds may hold it at `p`. What it is in (`within`) is round it, and counts by its tops alone. */
  const held = (id, p, ground, within) => shapes.some((s) => {
    if (s.f.ground !== ground || Math.abs(p[0] - s.f.at[0]) > s.reach || Math.abs(p[2] - s.f.at[2]) > s.reach) return false;
    const q = into(s.f, p);
    if (!on(s.boxes, s.scale, q, !within.has(s.id)) && !over(s.floors, q).some((y) => Math.abs(q[1] - y) <= ON_UM)) return false;
    return !upFrom(s.id).includes(id);
  });
  /** Where `p` is set down on what `id`'s host stood on: the first of those over it with a place under `p`. */
  const under = (ids, p, height) => {
    for (const id of ids) {
      const r = row(id), q = into(poseOf(id), p), at = (y) => (y === null ? [q[0], q[2]] : [q[0], y, q[2]]);
      if (r.fields[F.TILES] !== undefined) return height === null ? null : { in: id, over: p[1] - height, at: at(null) };
      const ring = rows(r.fields[F.OUTLINE]);
      if (ring.length) return inside([q[0] / 1000, q[2] / 1000], ring.map((c) => c.map(Number))) ? { in: id, over: q[1], at: at(null) } : null;
      const floors = rows(r.fields[F.SURFACES]), boxes = shape(r), below = (ys) => ys.filter((y) => y <= q[1]);
      if (floors.length) { const ys = below(over(floors, q)); return ys.length ? { in: id, over: q[1] - Math.max(...ys), at: at(Math.max(...ys)) } : null; }
      if (!boxes.length) return null; // no shape known: nothing to say of what is under it
      const tops = below(boxes.map((b) => b[6] * 1000 * scale(r)).filter((y) => on(boxes, scale(r), [q[0], y, q[2]])));
      if (tops.length) return { in: id, over: q[1] - Math.max(...tops), at: at(Math.max(...tops)) };
    }
    return null;
  };
  const heights = await lift();
  for (const o of off) {
    const id = String(o.node), f = poseOf(id);
    if (!f || !heights) continue;
    const h = heights(Math.round(f.at[0]), Math.round(f.at[2])), up = upFrom(id).slice(1);
    if ((h !== null && f.at[1] <= h + ON_UM) || held(id, f.at, f.ground, new Set(up))) continue;
    const to = under(up.slice(1), f.at, h);
    if (!to || to.over <= ON_UM) continue;
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    out.things.push({ id, over: Math.round(to.over / 10_000) / 100, in: to.in, at: to.at.map((v) => Math.round(v / 1000) / 1000 + 0) });
  }
  return out;
}

/** An answer whose edit left things in the air beside what they stood on (`off_top`, `offTop`'s; `off_top_more`, how
 *  many more), with the words: each row's `fix`, and one `warning` after any there is. */
export function withOffTop(answer, creator) {
  const all = answer?.off_top;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = all.map(({ in: to, at, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --in ${to} --at ${at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const n = all.length + (answer.off_top_more ?? 0);
  const words = `${n === 1 ? 'nothing is under it' : `nothing is under ${n} things`} there, beside what ${n === 1 ? 'it' : 'each'} stood on, ${all[0].over.toFixed(2)} m up; \`${said[0].fix}\` sets it down below${n > 1 ? `, and ${n > all.length ? `the first ${all.length} have` : 'each has'} a fix` : ''}`;
  return { ...answer, off_top: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
