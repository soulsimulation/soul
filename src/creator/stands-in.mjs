// What a new thing stands in, when its creator gave a point and no parent (`place <kind> --at x,z`): the room, the floor
// or the deck that lies under that point, else the open ground. And a thing meant for the open ground at a point where
// the world laid a deck (a pier, a bridge, a raised path) stands on that deck, not on the ground under it: there nobody
// could reach it, sit on it or take from it (soulsimulation/soulsimulation#11484).
//
// A low floor with no room on it is no parent: it is walked as the open ground, and what lies on it stands in the ground
// at its height (`low-floor.mjs`, soulsimulation/soulsimulation#11699).
//
// It is read from the walked surfaces of the copy's floors and from no list of kinds.

import { floorsOn, inside, turn } from './under-ground.mjs';
import { conj, qmul, signed, unit, worldPose } from './named.mjs';
import { lowFloors, onTop } from './low-floor.mjs';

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
  const point = [x * 1000, z * 1000], h = y === undefined ? undefined : y * 1000, { byId, floors, open } = readOf(nodes, ground);
  const under = floors
    .filter((f) => (!laid || byId.get(f.id).fields[F.LAID] !== undefined) && inside(point, f.ring) && (h === undefined || (h - f.y >= -UNDER_UM && h - f.y < STOREY_UM)))
    .sort((a, b) => (h === undefined ? a.y - b.y : b.y - a.y));
  for (const f of under) {
    const room = laid ? undefined : nodes.find((n) => n.parent === f.id && isRoom(n) && may(n.id) && Array.isArray(n.fields?.[F.OUTLINE]) && inside(local(open, n.id, point, f.y).slice(0, 2), n.fields[F.OUTLINE].map(([a, b]) => [Number(a) * 1000, Number(b) * 1000])));
    const into = room ?? byId.get(f.id);
    if (!room && !may(f.id)) continue;
    const [lx, lz, floor] = local(open, into.id, point, f.y);
    // on the surface itself, which is not the floor's zero (a pier's planks lie over it); a lamp hung over it stays so high
    const over = h === undefined || h - f.y <= ON_UM ? 0 : h - f.y;
    return { in: into.id, at: [lx, floor + over, lz].map((v) => Math.round(v / 1000) + 0), on: f.of };
  }
  return null;
}

/** What every thing of one edit asks of the same `nodes`, read once: a batch is up to 256 things in a world of thousands. */
const read = new WeakMap();
function readOf(nodes, ground) {
  const had = read.get(nodes);
  if (had?.ground === ground) return had;
  const byId = new Map(nodes.map((n) => [n.id, n])), open = new Map(byId);
  open.delete(ground);
  const now = { ground, byId, open, floors: floorsOn(nodes, ground, nodes.filter((n) => Array.isArray(n.fields?.[F.SURFACES]))) };
  read.set(nodes, now);
  return now;
}

/** The point `[x, z]` at height `y`, µm in the frame of the ground, in `id`'s own frame: `[x, z, y]`. `open`: the nodes by id
 *  without the ground, whose own turn is thereby left out. */
function local(open, id, [x, z], y) {
  const f = worldPose({ byId: open }, id), [w, a, b, c] = f.q, p = turn([w, -a, -b, -c], [x - f.at[0], y - f.at[1], z - f.at[2]]);
  return [p[0], p[2], p[1]];
}

/**
 * The batch with a parent for each new thing at a point: one with no `in` stands in what lies there, one in the open
 * ground (`ground`, its id) on the deck the world laid over it. A thing in a slot, or with a parent named, is left as it
 * is. `nodes()` is the copy's, asked for once and only when an operation needs it; `laid(id)` whether that is a deck the
 * world laid; `may(parent id, kind)` whether that
 * parent takes that kind. A turn its creator gave is one on the ground, and is written in the new parent's frame; with
 * none it stands as that parent does. `low()`: the copy's low
 * floors (`lowFloors`), read from `nodes` on flat ground when none are given. Gives `{ ops, stands: [{ name, in, on, under_m? }] }`, `under_m` how far down in a
 * deck's planks a thing was put by the height given.
 */
export function withParents(ops, { ground, nodes, may = () => true, laid, low }) {
  const stands = [];
  let all, floors;
  low ??= () => (floors ??= lowFloors(all ??= nodes(), String(ground)));
  laid ??= (id) => (all ??= nodes()).some((n) => n.id === id && n.fields?.[F.LAID] !== undefined);
  const out = ops.map((o) => {
    if (o?.op !== 'place' || !Array.isArray(o.at) || o.slot !== undefined && o.slot !== null || !ground) return o;
    const named = o.in !== undefined && o.in !== null;
    if (named && String(o.in) !== String(ground)) return laid(String(o.in)) ? onPlanks(o, all ??= nodes(), stands) : o;
    const [x, y, z] = o.at.map(Number), c = named ? null : low().lies([x * 1000, z * 1000], o.on_ground ? undefined : y * 1000);
    if (c) {
      stands.push({ name: o.name ?? 1, in: ground, on: c.of, low: true });
      return { ...o, in: ground, at: o.on_ground ? o.at : [x, onTop(y * 1000, c.y) / 1000, z] };
    }
    const s = standsIn(low().nodes, String(ground), o.on_ground ? [Number(o.at[0]), undefined, Number(o.at[2])] : o.at.map(Number), { laid: named, may: (id) => may(id, o.kind) });
    if (!s) return named ? o : { ...o, in: ground };
    const { on_ground: _, ...rest } = o;
    stands.push({ name: o.name ?? 1, in: s.in, on: s.on });
    return { ...rest, in: s.in, at: s.at, ...turnIn(low().nodes, String(ground), s.in, o) };
  });
  return { ops: out, stands };
}

const Q = 2 ** 30;
/** `o`'s turn, given in the ground's frame, in `id`'s: its `yaw` (millidegrees) or `orientation`, whichever it has. */
function turnIn(nodes, ground, id, o) {
  if (o.yaw === undefined && o.orientation === undefined) return {};
  const { q } = worldPose({ byId: readOf(nodes, ground).open }, id);
  if (o.orientation !== undefined) return { orientation: signed(qmul(conj(q), unit(o.orientation.map(Number))).map((c) => Math.round(c * Q) || 0)) };
  const own = (2 * Math.atan2(q[2], q[0]) * 180_000) / Math.PI;
  return { yaw: ((Math.round(Number(o.yaw) - own) % 360_000) + 360_000) % 360_000 };
}

/** A thing put in a deck the world laid: given x,z it stands on the plank there, whose height is not the deck's zero;
 *  given a height under the plank it is left so, and `stands` says how far down it is. */
function onPlanks(o, nodes, stands) {
  const deck = nodes.find((n) => n.id === String(o.in));
  if (deck?.fields?.[F.LAID] === undefined || !Array.isArray(deck.fields[F.SURFACES])) return o;
  const [x, y, z] = o.at.map(Number), plank = deck.fields[F.SURFACES].find(([, ring]) => Array.isArray(ring) && inside([x, z], ring.map(([a, b]) => [Number(a), Number(b)])));
  if (!plank) return o;
  const top = Number(plank[0]), { on_ground: given, ...rest } = o;
  if (given) return { ...rest, at: [x, top, z] };
  if ((top - y) * 1000 > ON_UM && (top - y) * 1000 < STOREY_UM) stands.push({ name: o.name ?? 1, in: deck.id, on: deck.parent, under_m: (top - y) / 1000 });
  return o;
}

/** What an answer says of things put down in a deck's planks (`stands_in`), or null for none. */
export function sunkSaid(stands) {
  const low = (stands ?? []).filter((s) => s.under_m !== undefined);
  return low.length ? `${low.length === 1 ? 'it is' : `${low.length} things are`} ${low[0].under_m.toFixed(2)} m down in the planks of ${low[0].on}: a deck's height 0 is not its planks; --at x,z, with no height, stands on them` : null;
}
