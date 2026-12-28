// What a new thing stands in, when its creator gave a point and no parent (`place <kind> --at x,z`): the room, the floor
// or the deck that lies under that point, else the open ground. And a thing meant for the open ground at a point where
// the world laid a deck (a pier, a bridge, a raised path) stands on that deck, not on the ground under it: there nobody
// could reach it, sit on it or take from it (soulsimulation/soulsimulation#11484). One meant for the open ground at a
// point in a house's room stands in that room: a building's floor is cut only by its own things, so nobody in it would
// walk round one of the open ground's (soulsimulation/soulsimulation#11656).
//
// A low floor with no room on it is no parent: it is walked as the open ground, and what lies on it stands in the ground
// at its height (`low-floor.mjs`, soulsimulation/soulsimulation#11699).
//
// It is read from the walked surfaces of the copy's floors and from no list of kinds.

import { floorsOn, inside, turn } from './under-ground.mjs';
import { conj, qmul, signed, unit, worldPose } from './named.mjs';
import { lowFloors, onTop } from './low-floor.mjs';

/** Fields of a node: a floor's storey, a room's height (mm), an outline, a floor's walked surfaces, a line, and the mark on a
 *  floor the world laid itself. */
const F = { LEVEL: 5, HEIGHT: 9, OUTLINE: 11, SURFACES: 14, LINE: 16, LAID: 173 };
/** Those of them that are read of the copy's nodes. */
export const READ = [F.LEVEL, F.HEIGHT, F.OUTLINE, F.SURFACES, F.LAID];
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
 * is in }`, or null where there is only the ground. With no height it is the ground storey's, else the lowest floor there. What is higher over a
 * room's floor than the room is lies over its ceiling, not in it. `may(id)`: whether that parent takes the thing.
 * `named`: it was put in the open ground by name. Then only a deck the world laid counts, and, with `rooms`, a floor of a
 * building that has rooms: its ground storey, or the one the height given is over; what lies under a floor stays there.
 */
export function standsIn(nodes, ground, point, how) {
  const s = liesOn(nodes, ground, point, how);
  return s && { in: s.in, at: s.at, on: s.on };
}

/**
 * As `standsIn`, and which floor it is (`floor`) and how far over its surface the point is (`over`, µm; 0 on it).
 * `level`: a thing that stands at `y` now and is moved to `x, z` with no height said. It stands on the floor there that is
 * nearest to that height: its own storey's, a deck or a ground storey, and not what is over its head or under its feet.
 */
export function liesOn(nodes, ground, [x, y, z], { named = false, rooms = true, may = () => true, level = false } = {}) {
  const point = [x * 1000, z * 1000], h = y === undefined ? undefined : y * 1000, { byId, floors, open, housed } = readOf(nodes, ground);
  const fieldOf = (f, n) => byId.get(f.id).fields[n];
  const far = (f) => Math.abs(h - f.y), reached = (f) => far(f) < STOREY_UM / 2 || fieldOf(f, F.LAID) !== undefined || !Number(fieldOf(f, F.LEVEL) ?? 0);
  const counts = (f) => !named || fieldOf(f, F.LAID) !== undefined || (rooms && housed.has(f.of) && (h === undefined ? !Number(fieldOf(f, F.LEVEL) ?? 0) : h - f.y >= -ON_UM));
  const storey = (f) => Math.abs(Number(fieldOf(f, F.LEVEL) ?? 0)); // the ground storey before a cellar
  const under = floors
    .filter((f) => counts(f) && inside(point, f.ring) && (h === undefined || (level ? reached(f) : h - f.y >= -UNDER_UM && h - f.y < STOREY_UM)))
    .sort((a, b) => (level ? far(a) - far(b) : h === undefined ? storey(a) - storey(b) || a.y - b.y : b.y - a.y));
  for (const f of under) {
    const here = nodes.filter((n) => n.parent === f.id && isRoom(n) && Array.isArray(n.fields?.[F.OUTLINE]) && inside(local(open, n.id, point, f.y).slice(0, 2), n.fields[F.OUTLINE].map(([a, b]) => [Number(a) * 1000, Number(b) * 1000])));
    if (h !== undefined && !level && here.some((n) => n.fields[F.HEIGHT] !== undefined && h - f.y > Number(n.fields[F.HEIGHT]) * 1000)) continue;
    const room = here.find((n) => may(n.id)), into = room ?? byId.get(f.id);
    if (!room && !may(f.id)) continue;
    const [lx, lz, floor] = local(open, into.id, point, f.y);
    // on the surface itself, which is not the floor's zero (a pier's planks lie over it); a lamp hung over it stays so high
    const over = h === undefined || level || h - f.y <= ON_UM ? 0 : h - f.y;
    return { in: into.id, at: [lx, floor + over, lz].map((v) => Math.round(v / 1000) + 0), on: f.of, floor: f.id, over };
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
  const floors = floorsOn(nodes, ground, nodes.filter((n) => Array.isArray(n.fields?.[F.SURFACES]))), withRooms = new Set(nodes.filter(isRoom).map((n) => n.parent));
  const now = { ground, byId, open, floors, housed: new Set(floors.filter((f) => withRooms.has(f.id)).map((f) => f.of)) };
  read.set(nodes, now);
  return now;
}

/** The point `[x, z]` at height `y`, µm in the frame of the ground, in `id`'s own frame: `[x, z, y]`. `open`: the nodes by id
 *  without the ground, whose own turn is thereby left out. */
function local(open, id, [x, z], y) {
  const f = worldPose({ byId: open }, id), [w, a, b, c] = f.q, p = turn([w, -a, -b, -c], [x - f.at[0], y - f.at[1], z - f.at[2]]);
  return [p[0], p[2], p[1]];
}

/** Where `s` (`standsIn`'s) is, in words: `in Kitchen of "The Townhouse", 1 floor up`. `called(id)`: a name for a sentence. */
export function inWords(nodes, ground, s, called) {
  const { byId } = readOf(nodes, ground), into = byId.get(s.in), floor = isRoom(into) ? byId.get(into.parent) : into, up = Number(floor.fields[F.LEVEL] ?? 0), n = Math.abs(up);
  if (floor.fields[F.LAID] !== undefined) return `on the deck of ${called(s.on)}`;
  return `${isRoom(into) ? `in ${called(into.id)}` : 'on the floor'} of ${called(s.on)}${n ? `, ${n} floor${n === 1 ? '' : 's'} ${up > 0 ? 'up' : 'down'}` : ''}`;
}

/** Whether `o` belongs to the open ground whatever stands there: an area or a line drawn on it, and a building, which
 *  brings floors of its own (`ops`, its batch). */
const groundsOwn = (o, ops) => o.fields?.[F.OUTLINE] !== undefined || o.fields?.[F.LINE] !== undefined || ops.some((k) => k?.op === 'place' && k.in === (o.name ?? 1) && k.fields?.[F.SURFACES] !== undefined);

/**
 * The batch with a parent for each new thing at a point: one with no `in` stands in what lies there, one in the open
 * ground (`ground`, its id) on the deck the world laid over it or in the room of a house there. A thing in a slot, or
 * with another parent named, is left as it is. `nodes()` is the copy's, asked for once and only when an operation needs it; `laid(id)` whether that is a deck the
 * world laid; `may(parent id, kind)` whether that
 * parent takes that kind. A turn its creator gave is one on the ground, and is written in the new parent's frame; with
 * none it stands as that parent does. `low()`: the copy's low
 * floors (`lowFloors`), read from `nodes` on flat ground when none are given. Gives `{ ops, stands: [{ name, in, on, where?, under_m? }] }`: `where` in words, by the
 * names `called(id)` gives, and `under_m` how far down in a deck's planks a thing was put by the height given.
 */
export function withParents(ops, { ground, nodes, may = () => true, laid, low, called }) {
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
    const s = standsIn(low().nodes, String(ground), o.on_ground ? [x, undefined, z] : [x, y, z], { named, rooms: !named || !groundsOwn(o, ops), may: (id) => may(id, o.kind) });
    if (!s) return named ? o : { ...o, in: ground };
    const { on_ground: given, ...rest } = o, [ax, ay, az] = s.at;
    stands.push({ name: o.name ?? 1, in: s.in, on: s.on, ...(called ? { where: inWords(low().nodes, String(ground), s, called) } : {}) });
    // a height beside `on_ground` is one over the ground (a scene's lantern): over the floor, then
    return { ...rest, in: s.in, at: given ? [ax, ay + Number(o.at[1]), az] : s.at, ...turnIn(low().nodes, String(ground), s.in, o) };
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

/** The turn that `o` gives in the frame of `from`, in the frame of `to`; either may be the ground itself. */
export function turnInto(nodes, ground, from, to, o) {
  const { q } = worldPose({ byId: readOf(nodes, ground).open }, from), own = (2 * Math.atan2(q[2], q[0]) * 180_000) / Math.PI;
  return turnIn(nodes, ground, to, o.yaw !== undefined ? { yaw: Number(o.yaw) + own } : o.orientation ? { orientation: qmul(q, unit(o.orientation.map(Number))) } : {});
}

/** A thing put in a deck the world laid: given x,z it stands on the plank there, whose height is not the deck's zero;
 *  given a height under the plank it is left so, and `stands` says how far down it is. */
function onPlanks(o, nodes, stands) {
  const deck = nodes.find((n) => n.id === String(o.in));
  if (deck?.fields?.[F.LAID] === undefined || !Array.isArray(deck.fields[F.SURFACES])) return o;
  const [x, y, z] = o.at.map(Number), plank = deck.fields[F.SURFACES].find(([, ring]) => Array.isArray(ring) && inside([x, z], ring.map(([a, b]) => [Number(a), Number(b)])));
  if (!plank) return o;
  const top = Number(plank[0]), { on_ground: given, ...rest } = o;
  if (given) return { ...rest, at: [x, top + y, z] };
  if ((top - y) * 1000 > ON_UM && (top - y) * 1000 < STOREY_UM) stands.push({ name: o.name ?? 1, in: deck.id, on: deck.parent, under_m: (top - y) / 1000 });
  return o;
}

/** What an answer says of things put down in a deck's planks (`stands_in`), or null for none. */
export function sunkSaid(stands) {
  const low = (stands ?? []).filter((s) => s.under_m !== undefined);
  return low.length ? `${low.length === 1 ? 'it is' : `${low.length} things are`} ${low[0].under_m.toFixed(2)} m down in the planks of ${low[0].on}: a deck's height 0 is not its planks; --at x,z, with no height, stands on them` : null;
}
