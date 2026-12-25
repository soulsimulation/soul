// A creator lines up, spreads out or turns many things that already stand, in one sentence and one edit
// (soulsimulation/soulsimulation, the god commands): `select ... --line-up | --spread | --face` made on the daemon's
// copy, as `things.mjs` makes a move, so the world checks it, refuses it whole and undoes it in one step.
//
//   --line-up                        onto the one straight line that fits them best, each at its own place along it
//   --spread [--gap m]               the same distance between each two, along that line, in the order they stand: the
//                                    first and the last stay (with --gap: that far apart, from the first)
//   --between x0,z0,x1,z1            both, on the line from the one point to the other, its ends taken
//   --face <x,z or id> | --yaw r     each turned towards a point or a thing, or all to one facing
//
// Nothing else about a thing changes: its height over the ground, what is in it, its words and its colour.

import { framesOf, moveByOps, spotsOf, topsOf } from './things.mjs';

const no = (code, detail) => ({ ok: false, code, detail });
const plain = (n) => String(n.kind).split('@')[0];
/** A line this near to the way the things' room or ground lies (radians, 5 degrees) is laid along it. */
const NEAR_STRAIGHT = Math.PI / 36;
/** Two spots nearer than this, metres, are one. */
const SAME_M = 0.01;

/** The way (radians, a turn from +x to +z) of the line that fits `pts` ([{ x, z }]) best; null when they are one spot. */
export function wayOf(pts) {
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, mz = pts.reduce((a, p) => a + p.z, 0) / pts.length;
  let xx = 0, zz = 0, xz = 0;
  for (const p of pts) { xx += (p.x - mx) ** 2; zz += (p.z - mz) ** 2; xz += (p.x - mx) * (p.z - mz); }
  if (Math.sqrt((xx + zz) / pts.length) < SAME_M) return null;
  return 0.5 * Math.atan2(2 * xz, xx - zz);
}

/** `way` laid along the axes of a frame turned by `yaw` when it is nearly so. */
export function straightened(way, yaw) {
  const quarter = Math.PI / 2, off = way + yaw, near = Math.round(off / quarter) * quarter;
  return Math.abs(off - near) <= NEAR_STRAIGHT ? near - yaw : way;
}

/**
 * The batch that lines up, spreads or turns `ids` on `nodes` (an export of the copy): `w` is { lineUp, spread, gap,
 * between: [x0, z0, x1, z1], face: [x, z], yaw }, metres on the open ground; `ground` and `lift` as for `moveByOps`;
 * `called(id)` names a thing in a refusal. Gives { ops, says } or a refusal by name; a thing that can't be moved
 * refuses all of them.
 */
export function arrangeOps(nodes, ids, w, { ground, lift, called = (id) => id } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n])), spots = spotsOf(nodes), frame = framesOf(nodes);
  const lineUp = !!w.lineUp || !!w.between, spread = !!w.spread || !!w.between, moves = lineUp || spread;
  const them = topsOf(nodes, ids).map((id) => ({ id, n: byId.get(id), x: spots.get(id).x, z: spots.get(id).z }));
  if (w.gap !== undefined && !(spread && w.gap > 0 && w.gap <= 100)) return no('select.flag', '--gap m goes with --spread: more than 0, at most 100 m');
  if (w.gap !== undefined && w.between) return no('select.flag', '--between gives the distance itself: --gap or --between, not both');
  if (w.face && w.yaw !== undefined) return no('select.flag', '--face or --yaw, not both');
  const held = them.find((t) => t.n.pose?.slot !== undefined);
  if (held) return no('select.in-slot', `${called(held.id)} is in a place of its own in ${called(held.n.parent)}, and can't be lined up, spread or turned there. Nothing changed`);
  const to = new Map(them.map((t) => [t.id, { x: t.x, z: t.z }]));
  let far = 0, apart = null;
  if (moves) {
    if (them.length < 2 && !w.between) return no('select.too-few', `only ${called(them[0].id)} matches: ${w.lineUp ? 'lining up' : 'spreading'} takes two or more, or --between x0,z0,x1,z1`);
    let o, way, length;
    if (w.between) {
      const [x0, z0, x1, z1] = w.between;
      o = { x: x0, z: z0 };
      way = Math.atan2(z1 - z0, x1 - x0);
      length = Math.hypot(x1 - x0, z1 - z0);
      if (length < SAME_M) return no('select.flag', '--between x0,z0,x1,z1: two points, not one');
    } else {
      way = wayOf(them);
      if (way === null) return no('select.one-spot', `${called(them[0].id)} and the others stand at one spot, so no line goes through them: give one with --between x0,z0,x1,z1. Nothing changed`);
      way = straightened(way, frame(byId.get(them[0].n.parent)).yaw);
      o = { x: them.reduce((a, t) => a + t.x, 0) / them.length, z: them.reduce((a, t) => a + t.z, 0) / them.length };
    }
    const c = Math.cos(way), s = Math.sin(way);
    const row = them.map((t) => ({ id: t.id, x: t.x, z: t.z, along: (t.x - o.x) * c + (t.z - o.z) * s, off: (t.z - o.z) * c - (t.x - o.x) * s }))
      .sort((a, b) => a.along - b.along || (a.id < b.id ? -1 : 1));
    const first = w.between ? 0 : row[0].along, last = w.between ? length : row.at(-1).along, many = row.length - 1;
    apart = !spread || !many ? null : w.gap ?? (last - first) / many;
    if (apart !== null && apart < SAME_M) return no('select.one-spot', `${called(row[0].id)} and the others stand side by side across the line, not along it: give --between x0,z0,x1,z1. Nothing changed`);
    for (const [k, r] of row.entries()) {
      const along = apart !== null ? first + apart * k : spread ? (first + last) / 2 : r.along, off = lineUp ? 0 : r.off;
      const p = { x: o.x + along * c - off * s, z: o.z + along * s + off * c };
      to.set(r.id, p);
      far = Math.max(far, Math.hypot(p.x - r.x, p.z - r.z));
    }
  }
  // Each one's way there and its facing, in its own parent's frame: a room turned on the ground turns both.
  const yawIn = (n) => frame(byId.get(n.parent)).yaw;
  const by = (id) => {
    const t = spots.get(id), p = to.get(id), a = yawIn(byId.get(id)), dx = p.x - t.x, dz = p.z - t.z;
    return [dx * Math.cos(a) - dz * Math.sin(a), dx * Math.sin(a) + dz * Math.cos(a)];
  };
  const yaw = (id) => {
    if (!w.face) return w.yaw;
    const p = to.get(id), dx = w.face[0] - p.x, dz = w.face[1] - p.z;
    return Math.hypot(dx, dz) < SAME_M ? undefined : Math.atan2(dx, dz) - yawIn(byId.get(id));
  };
  const out = moveByOps(nodes, them.map((t) => t.id), by, { yaw, ground, lift, called });
  if (out.ok === false) return { ...out, detail: `${out.detail}. Nothing changed` };
  const kinds = new Set(them.map((t) => plain(t.n))), m = (v) => `${Number(v.toFixed(2))} m`;
  const did = [
    ...(lineUp ? ['lined up'] : []),
    ...(apart !== null ? [`spread ${m(apart)} apart`] : []),
    ...(w.face || w.yaw !== undefined ? ['turned'] : []),
  ].join(' and ');
  return { ops: out.ops, says: `${did} ${them.length} ${kinds.size === 1 ? [...kinds][0] : 'things'}${moves ? `, the farthest moved ${m(far)}` : ''}` };
}
