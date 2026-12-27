// What a new thing stands in, when its creator gave a point and no parent (`place <kind> --at x,z`): the room, the floor
// or the deck that lies under that point, else the open ground. And a thing meant for the open ground at a point where
// the world laid a deck (a pier, a bridge, a raised path) stands on that deck, not on the ground under it: there nobody
// could reach it, sit on it or take from it (soulsimulation/soulsimulation#11484).
//
// It is read from the walked surfaces of the copy's floors and from no list of kinds.

import { floorsOn, inside, turn } from './under-ground.mjs';
import { worldPose } from './named.mjs';

/** Fields of a node: its outline, a floor's walked surfaces, and the mark on a floor the world laid itself. */
const F = { OUTLINE: 11, SURFACES: 14, LAID: 173 };
/** A point is on a surface when it is at most so far under it, µm: a height read off a picture, or rounded. */
const UNDER_UM = 300_000;
/** A point is still over a surface when it is less than a storey above it, µm. */
const STOREY_UM = 3_000_000;
/** As near a surface as counts as on it, µm: the thing rests there. */
const ON_UM = 50_000;
const isRoom = (n) => /:room$/.test(String(n.kind).split('@')[0]);

/**
 * What lies under `[x, y, z]` (mm in the frame of the open ground `ground`; y undefined for a point given as x,z) on
 * `nodes` (`{ id, kind, parent, fields, pose }`): `{ in, at: [x, y, z] mm in that parent's frame, on: the thing the floor
 * is in }`, or null where there is only the ground. With no height it is the lowest floor there. `laid`: only a deck the
 * world laid counts. `may(id)`: whether that parent takes the thing.
 */
export function standsIn(nodes, ground, [x, y, z], { laid = false, may = () => true } = {}) {
  const point = [x * 1000, z * 1000], h = y === undefined ? undefined : y * 1000, byId = new Map(nodes.map((n) => [n.id, n]));
  const floors = nodes.filter((n) => Array.isArray(n.fields?.[F.SURFACES]) && (!laid || n.fields[F.LAID] !== undefined));
  const under = floorsOn(nodes, ground, floors)
    .filter((f) => inside(point, f.ring) && (h === undefined || (h - f.y >= -UNDER_UM && h - f.y < STOREY_UM)))
    .sort((a, b) => (h === undefined ? a.y - b.y : b.y - a.y));
  for (const f of under) {
    const room = laid ? undefined : nodes.find((n) => n.parent === f.id && isRoom(n) && may(n.id) && Array.isArray(n.fields?.[F.OUTLINE]) && inside(local(byId, ground, n.id, point, f.y).slice(0, 2), n.fields[F.OUTLINE].map(([a, b]) => [Number(a) * 1000, Number(b) * 1000])));
    const into = room ?? byId.get(f.id);
    if (!room && !may(f.id)) continue;
    const [lx, lz, floor] = local(byId, ground, into.id, point, f.y);
    // on the surface itself, which is not the floor's zero (a pier's planks lie over it); a lamp hung over it stays so high
    const over = h === undefined || h - f.y <= ON_UM ? 0 : h - f.y;
    return { in: into.id, at: [lx, floor + over, lz].map((v) => Math.round(v / 1000) + 0), on: f.of };
  }
  return null;
}

/** The point `[x, z]` at height `y`, µm in the frame of `ground`, in `id`'s own frame: `[x, z, y]`. */
function local(byId, ground, id, [x, z], y) {
  const without = new Map(byId);
  without.delete(ground);
  const f = worldPose({ byId: without }, id), [w, a, b, c] = f.q, p = turn([w, -a, -b, -c], [x - f.at[0], y - f.at[1], z - f.at[2]]);
  return [p[0], p[2], p[1]];
}

/**
 * The batch with a parent for each new thing at a point: one with no `in` stands in what lies there, one in the open
 * ground (`ground`, its id) on the deck the world laid over it. A thing in a slot, or with a parent named, is left as it
 * is. `nodes()` is the copy's, asked for once and only when an operation needs it; `may(parent id, kind)` whether that
 * parent takes that kind. Gives `{ ops, stands: [{ name, in, on }] }`.
 */
export function withParents(ops, { ground, nodes, may = () => true }) {
  const stands = [];
  let all;
  const out = ops.map((o) => {
    if (o?.op !== 'place' || !Array.isArray(o.at) || o.slot !== undefined && o.slot !== null || !ground) return o;
    const named = o.in !== undefined && o.in !== null;
    if (named && String(o.in) !== String(ground)) return o;
    const s = standsIn(all ??= nodes(), String(ground), o.on_ground ? [Number(o.at[0]), undefined, Number(o.at[2])] : o.at.map(Number), { laid: named, may: (id) => may(id, o.kind) });
    if (!s) return named ? o : { ...o, in: ground };
    const { on_ground: _, ...rest } = o;
    stands.push({ name: o.name ?? 1, in: s.in, on: s.on });
    return { ...rest, in: s.in, at: s.at };
  });
  return { ops: out, stands };
}
