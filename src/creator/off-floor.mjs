// What a moved thing belongs to. `move --at` and `--by` change where a thing stands and keep what it belongs to, and
// people meet only the things of the floor they walk on: a bench moved off its pier was the pier's still, and Souls
// walked through it on the lawn (soulsimulation/soulsimulation#11484); one moved from the lawn into a room was the lawn's,
// and they walked through it in the room (soulsimulation/soulsimulation#11684). So one thing moved to another floor is
// given to it, or to the open ground, in the same edit (`souls-god.mjs`, by `reparentOps`: it is placed there again, with
// a new id). Where that cannot be done in one step the edit is made as asked, and its answer says so with the command.
//
// Only where it is sure: the thing stood on the open ground or over its own floor, and stands on the open ground or in a
// room or on a deck now, not in the air (`off-top.mjs` says that) nor under the ground (`under-ground.mjs`).

import { commandPrefix } from '../cli/help-text.mjs';
import { qmul, unit, worldPose } from './named.mjs';
import { inWords, liesOn, solidsOn } from './stands-in.mjs';
import { NAMED_MOST, ON_UM, plus, rows, turn, yawQ } from './under-ground.mjs';

/** Fields of a node: an outline, a floor's walked surfaces, a line, the ground's tiles. */
const F = { OUTLINE: 11, SURFACES: 14, LINE: 16, TILES: 25 };
const Q = 2 ** 30, NEAR_UM = 300_000;
/** A building's own parts: they are where the building has them. */
const BUILT = /:(floor|room|door|doorway|window|stair_flight|part|place)$/;
const plain = (r) => String(r.kind).split('@')[0], slotted = (v) => v !== undefined && v !== null;
const poseOf = (r) => ({ at: (r.pos ?? [0, 0, 0]).map(Number), orientation: (r.rot ?? [Q, 0, 0, 0]).map(Number) });
const metres = (mm) => Math.round(mm) / 1000 + 0;

/**
 * `{ things, more }` for a batch `ops` that only moves (as the library reads it: µm): each thing that would stand where
 * another node's things stand, `{ id, of, in, at, where?, within?, holds? }`: what it belongs to, what it would belong to,
 * its spot there (metres: `x,z`, or `x,y,z` off that one's zero and where `x,z` alone would be on a deck over it), where that is in words, whether both are of one building
 * (whose floors all its things cut), and what stands on the thing itself. At most NAMED_MOST; `more` counts the rest.
 *
 * `all`, `lift`: as `offTop` has them. `nodes()`: the copy's, as `standsIn` reads them. `may(parent id, kind)`: whether
 * that parent takes that kind. `called(id)`: a name for a sentence. `entryOf(kind)`: its record, for its solids.
 */
export async function offFloor(ops, { all, lift, may = () => true, called, entryOf = () => undefined, nodes = () => [...all].map(([id, r]) => ({ id: String(id), kind: String(r.kind), parent: String(r.parent), fields: r.fields, pose: poseOf(r) })) }) {
  const out = { things: [], more: 0 };
  if (!ops.length || !ops.every((o) => o?.op === 'move' && Array.isArray(o.at) && !slotted(o.slot))) return out;
  const row = (id) => all.get(String(id)), moved = new Set(ops.map((o) => String(o.node)));
  /** The floor that `id` is, or whose room it is. */
  const floorOf = (id) => { const r = row(id); return !r ? null : rows(r.fields[F.SURFACES]).length ? String(id) : /:room$/.test(plain(r)) ? floorOf(r.parent) : null; };
  /** The open ground that `id` is on, or null: not on it, in a slot or on a body, or itself moved here. */
  const groundOf = (id) => { for (let k = String(id), r = row(k); r && !r.soul && !slotted(r.slot) && !moved.has(k); k = String(r.parent), r = row(k)) if (r.fields[F.TILES] !== undefined) return k; return null; };
  const loose = ops.filter((o) => {
    const r = row(o.node), p = r && row(r.parent);
    return p && !r.soul && !slotted(r.slot) && !BUILT.test(plain(r)) && r.fields[F.OUTLINE] === undefined && r.fields[F.LINE] === undefined
      && o.at.some((v, k) => Number(v) !== Number(r.pos?.[k] ?? 0)) && (p.fields[F.TILES] !== undefined || floorOf(r.parent));
  });
  if (!loose.length) return out;
  // what is moved along is no place to stand here: where it was is not where it will be
  const every = nodes(), builds = new Set(), holds = new Map();
  const still = every.filter((n) => {
    if (moved.has(n.parent)) holds.set(n.parent, [...(holds.get(n.parent) ?? []), n.id]);
    for (let k = n.id, r = row(k); r; k = String(r.parent), r = row(k)) if (moved.has(k)) { if (rows(n.fields[F.SURFACES]).length) builds.add(k); return false; }
    return true;
  }), byId = new Map(still.map((n) => [n.id, n]));
  let heights;
  for (const o of loose) {
    const id = String(o.node), r = row(id), of = String(r.parent), mine = floorOf(of), ground = groundOf(of);
    if (!ground || builds.has(id)) continue; // a building brings floors of its own
    const open = new Map(byId);
    open.delete(ground);
    const f = worldPose({ byId: open }, of), there = (p) => plus(f.at, turn(f.q, p.map(Number))), at = there(o.at), mm = (p) => p.map((v) => v / 1000);
    // a floor walked as the open ground has no surface in `nodes` (`low-floor.mjs`, which says what stays in it): what leaves one
    // is given to a room or a deck, never to the ground
    const low = mine && !rows(byId.get(mine)?.fields[F.SURFACES]).length;
    const was = mine && !low ? liesOn(still, ground, mm(there(poseOf(r).at))) : null;
    if (mine && !low && was?.floor !== mine) continue; // beside its floor already: meant so, as a lamp on a house's outer wall
    // no height was said: it stood on its floor or on the ground, and stands on what is there
    const level = low ? false : mine ? was.over === 0 && Number(o.at[1]) === Number(r.pos?.[1] ?? 0) : Number(o.support?.which) === 1 && String(o.support.node) === ground;
    const own = !slotted(o.yaw) && o.orientation ? unit(o.orientation.map(Number)) : slotted(o.yaw) ? yawQ(o.yaw) : unit(poseOf(r).orientation), solids = () => solidsOn(entryOf(r.kind), r.fields, at, qmul(f.q, own));
    const to = liesOn(still, ground, mm(at), { level, may: (p) => may(p, r.kind), solids });
    if (to ? to.in === of || (to.floor === mine && to.in === was?.in) : !mine || low) continue;
    let spot = to?.at;
    if (!to) {
      const h = (heights ??= await lift())?.(Math.round(at[0]), Math.round(at[2]));
      if (!slotted(h) || (!level && Math.abs(at[1] - h) > NEAR_UM + ON_UM)) continue;
      spot = [at[0], liesOn(still, ground, [at[0] / 1000, undefined, at[2] / 1000], { named: true, solids }) ? h : 0, at[2]].map((v) => v / 1000);
    }
    if (out.things.length >= NAMED_MOST) { out.more++; continue; }
    out.things.push({ id, of, in: to?.in ?? ground, at: (spot[1] === 0 ? [spot[0], spot[2]] : spot).map(metres), ...(called ? { where: to ? inWords(still, ground, to, called) : 'on the open ground' } : {}),
      ...(to && to.on === was?.on ? { within: true } : {}), ...(holds.has(id) ? { holds: holds.get(id) } : {}) });
  }
  return out;
}

/** An answer whose edit left things where another's stand (`off_floor`), with the words and each one's `fix`. `loses`: what the
 *  first one's fix would cost it, which is why it was not done in the same edit. */
export function withOffFloor(answer, creator, loses) {
  const all = answer?.off_floor;
  if (!Array.isArray(all) || !all.length) return answer;
  const said = all.map(({ at, ...r }) => ({ ...r, fix: `${commandPrefix()} god move ${r.id} --in ${r.in} --at ${at.join(',')}${creator ? ` --creator ${creator}` : ''}` }));
  const n = all.length + (answer.off_floor_more ?? 0), [one] = said, on = one.holds?.length;
  const words = `${n === 1 ? 'it still belongs to the floor or the ground it' : `${n} things still belong to the floor or the ground each`} stood on, not to where it is now${one.where ? ` (${n === 1 ? '' : `${one.id}: `}${one.where})` : ''}: Souls walk through it there and cannot use it; ${on ? `take ${one.holds.slice(0, 4).join(', ')}${on > 4 ? ` and ${on - 4} more` : ''} off it, then ` : ''}\`${one.fix}\` gives ${n === 1 ? 'it' : 'the first'} to what is there (with a new id${loses ? `, and ${loses}` : ''})`;
  return { ...answer, off_floor: said, warning: [answer.warning, words].filter(Boolean).join('. ') };
}
