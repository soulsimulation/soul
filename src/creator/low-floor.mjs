// soulsimulation/soulsimulation#11699: a floor no higher than a step above the ground, with no room on it, is walked as the
// open ground: the engine keeps no walking surface of its own for it (`sim::ground::scene::cover_of`). A thing whose parent
// is such a floor can't be walked to, and a Soul that sits down on a seat there can't get up. So it is no parent: the thing
// goes into the open ground, at the floor's height, where Souls walk to it and rise from it.
//
// Which floors these are is read from the floor's own facts, as the engine reads them, and from no list of kinds.

import { qmul, signed, STEP_MM, unit, worldPose } from './named.mjs';
import { floorsOn, inside, rows, STOREY_UM, turn } from './under-ground.mjs';

/** Fields of a node: its outline, a floor's walked surfaces, a line, and the mark on a floor the world laid itself. */
const F = { OUTLINE: 11, SURFACES: 14, LINE: 16, LAID: 173 };
const STEP_UM = STEP_MM * 1000, Q = 2 ** 30;
/** Where a body can walk under a floor, µm, that floor is over the ground there and not on it (`sim::ground::BODY_HIGH`). */
const BODY_UM = 1_800_000;
/** A height this far under a floor's is meant for the floor, µm (0 in its frame, one read off a picture), and so near over it. */
const UNDER_UM = 300_000, ON_UM = 50_000;
/** As near a low floor's top as a thing that stands on it is, µm: the commands put it there to the micrometre. */
export const RESTS_UM = 2_000;
const plain = (n) => String(n?.kind).split('@')[0];
const isFloor = (n) => plain(n).endsWith(':floor'), isRoom = (n) => plain(n).endsWith(':room');
const given = (v) => v !== undefined && v !== null;

/**
 * The floors of `nodes` (the copy's, `{ id, kind, parent, fields, pose }`) that are walked as the open ground `ground`;
 * `lift(xUm, zUm)`: the ground's own height there in µm, null off it, or none for ground that has no heights.
 * `is(id)`: whether a floor is one. `top(x, z, self)`: the highest at a point, `{ id, of: its thing, y }` or null, `y` the height
 * walked there, the ground's where that is higher; a thing that is moved, `self`, never
 * stands on its own floor, nor on one that stands on it. `lies([x, z], y)`: the same, but null where another floor is what
 * lies there (a room's, a deck's) for a thing put at the height `y`, or given none. `restsOn(id)`: the thing on whose low
 * floor a thing of the open ground stands, or undefined. `covers`: their surfaces, as `floorsOn` gives them. `nodes`: the
 * nodes without these surfaces; `size`: how many such floors there are.
 */
export function lowFloors(nodes, ground, lift) {
  const byId = new Map(nodes.map((n) => [n.id, n])), roomed = new Set(nodes.filter(isRoom).map((n) => n.parent)), sheets = new Map();
  for (const s of floorsOn(nodes, ground)) sheets.set(s.id, [...(sheets.get(s.id) ?? []), s]);
  // measured under the middle of the outline, from the ground's height or from 0, whichever is the nearer
  const near = ({ y, ring }) => {
    if (Math.abs(Math.round(y)) <= STEP_UM) return true;
    const [x, z] = [0, 1].map((k) => ring.reduce((sum, p) => sum + p[k], 0) / ring.length), h = lift?.(x, z);
    return given(h) && Math.abs(Math.round(y) - h) <= STEP_UM;
  };
  // what stands on another floor is over that one, not over the ground
  const onAnother = (n) => { for (let p = byId.get(n.parent); p && p.id !== ground; p = byId.get(p.parent)) if (isFloor(p)) return true; return false; };
  const is = (id) => low.has(id), low = new Set([...sheets].filter(([id, all]) => {
    const n = byId.get(id);
    return isFloor(n) && !given(n.fields[F.LAID]) && !roomed.has(id) && all.every(near) && !onAnother(n);
  }).map(([id]) => id));
  const all = [...sheets.values()].flat(), covers = all.filter((s) => low.has(s.id)), others = all.filter((s) => !low.has(s.id));
  const over = (y, x, z) => Math.round(Math.max(y, lift?.(x, z) ?? -Infinity)), rests = new Map();
  const restsOn = (id) => {
    if (!rests.has(id)) {
      const n = byId.get(id), [x, y, z] = n?.parent === ground && n.pose ? n.pose.at.map(Number) : [];
      rests.set(id, y === undefined ? undefined : covers.find((c) => c.of !== id && y - c.y >= -RESTS_UM && inside([x, z], c.ring) && Math.abs(over(c.y, x, z) - y) <= RESTS_UM)?.of);
    }
    return rests.get(id);
  };
  const isOf = (self, of) => { for (const seen = new Set(); of !== undefined && !seen.has(of); of = restsOn(of)) { if (of === self) return true; seen.add(of); } return false; };
  const top = (x, z, self) => {
    const s = covers.reduce((best, c) => (!(self && isOf(self, c.of)) && (!best || c.y > best.y) && inside([x, z], c.ring) ? c : best), null);
    return s && { id: s.id, of: s.of, y: over(s.y, x, z) };
  };
  const lies = ([x, z], y) => {
    const c = top(x, z);
    if (!c || (y !== undefined && (y - c.y < -UNDER_UM || y - c.y >= STOREY_UM))) return null;
    const other = (s) => s.y > c.y - STEP_UM && (y === undefined ? s.y - c.y < BODY_UM : y - s.y >= -UNDER_UM) && inside([x, z], s.ring);
    return others.some(other) ? null : c;
  };
  return { size: low.size, is, top, lies, restsOn, covers, nodes: low.size ? nodes.map((n) => (low.has(n.id) ? { ...n, fields: { ...n.fields, [F.SURFACES]: undefined } } : n)) : nodes };
}

/** The ground's height with the low floors on it, as Souls walk it: what stands on the ground stands on these. */
export const walkedLift = (lift, low) => (x, z, self) => { const h = lift(x, z), c = h === null ? null : low.top(x, z, self); return c ? c.y : h; };

/** The height, µm, of a thing put at `y` where a low floor's is `top`: on it when it was meant for it, else as given. */
export const onTop = (y, top) => (y - top >= -UNDER_UM && y - top <= ON_UM ? top : y);

/**
 * The batch with nothing new in a low floor: each thing placed in one stands in the open ground instead, at the same point
 * and turned the same way, at the floor's height where it was put on the floor. `low`: the copy's `lowFloors`;
 * `may(parent id, kind)`: whether that parent takes the kind (a room is a floor's alone, and makes it a floor of its own);
 * `parentOf(id)`: what a thing stands in now. A thing moved that stands in a low floor already keeps its id and its
 * parent, and is told of. Gives `{ ops, stands }`, `stands` as `withParents` gives it.
 */
export function offLowFloors(ops, { ground, low, may = () => true, parentOf = () => undefined }) {
  const stands = [], byId = new Map(low.nodes.filter((n) => n.id !== ground).map((n) => [n.id, n])), roomed = new Set(ops.filter((o) => o?.op === 'place' && isRoom(o)).map((o) => String(o.in)));
  const drawn = (o) => [F.OUTLINE, F.LINE].some((f) => given(o.fields?.[f]));
  const out = ops.map((o) => {
    if (o?.op === 'move' && (o.at || o.atUm) && low.is(String(parentOf(String(o.node))))) {
      const floor = String(parentOf(String(o.node)));
      stands.push({ id: String(o.node), in: floor, on: byId.get(floor).parent, stays: ground });
      return o;
    }
    if (o?.op !== 'place' || given(o.slot) || !low.is(String(o.in)) || roomed.has(String(o.in)) || drawn(o) || !may(ground, o.kind)) return o;
    const floor = byId.get(String(o.in)), f = worldPose({ byId }, floor.id);
    const [x, y, z] = turn(f.q, (o.atUm ?? (o.at ?? [0, 0, 0]).map((v) => Number(v) * 1000)).map(Number)).map((v, k) => v + f.at[k]);
    const top = low.top(x, z), um = [x, top ? onTop(y, top.y) : y, z].map(Math.round), { support: _, on_ground: __, yaw, orientation, ...rest } = o;
    stands.push({ name: o.name ?? 1, in: ground, on: floor.parent, low: true });
    return { ...rest, in: ground, at: um.map((v) => v / 1000), atUm: um, ...turned(f.q, yaw, orientation) };
  });
  return { ops: out, stands };
}

/** A turn given in a frame turned `q`, in the frame that one stands in: the thing faces the same way. */
function turned(q, yaw, orientation) {
  if (orientation !== undefined && !given(yaw)) return { orientation: signed(qmul(q, unit(orientation.map(Number))).map((c) => Math.round(c * Q) || 0)) };
  const own = Math.round((2 * Math.atan2(q[2], q[0]) * 180_000) / Math.PI), all = (((own + Math.round(Number(yaw ?? 0))) % 360_000) + 360_000) % 360_000;
  return all || given(yaw) ? { yaw: all } : {};
}

/** `stands` with the one sentence an answer says of low floors, on the first thing it is true of. */
export function lowSaid(stands) {
  const say = (rows, one, words) => { if (rows.length) rows[0].say = `${rows.length === 1 ? one : `${rows.length} things`} ${words(rows.length === 1, rows[0])}`; };
  const all = stands.map((s) => ({ ...s }));
  say(all.filter((s) => s.low), 'it', (one, s) => `${one ? 'stands' : 'stand'} in the open ground, at the height of the low floor of ${s.on}: a floor this low is walked as ground, and a Soul on a seat in it could not get up`);
  say(all.filter((s) => s.stays), 'it', (one, s) => `${one ? 'is' : 'are'} still in the low floor of ${s.on}, where a Soul can't walk to ${one ? 'it' : 'them'} or get up from a seat: move ${s.id} --in ${s.stays} --at x,z puts ${one ? 'it' : 'that one'} on the ground there`);
  return all.map(({ low: _, stays: __, ...s }) => s);
}
