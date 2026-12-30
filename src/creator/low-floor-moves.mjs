// What the moves and removals of one edit do to the low floors in it, and to what stands on them.
//
// A low floor (`low-floor.mjs`: a deck, a terrace, a lawn, at most a step high and with no room) is walked as the open
// ground, so what was put on it stands in the ground beside it, not in it. When its creator moves the floor, what stands
// wholly on it goes along; what reaches past its edge stays where it is. When the floor is removed, everything on it stays.
// What stays and has lost its floor is set down on what is under it now. A Soul that stands on the
// floor stays too; one that sits on a chair there goes with the chair.
//
// The rest of the edit is read with the floors where the edit leaves them, whatever the order of its lines: a chair placed
// at a point a deck is moved to stands on the deck, one placed where the deck was stands on the ground.

import { conj, qmul, signed, unit } from './named.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { lowFloors, RESTS_UM, walkedLift } from './low-floor.mjs';
import { groundedOps } from './things.mjs';
import { boxesOf, floorsOn, inside, plus, rows, turn, yawQ } from './under-ground.mjs';

/** Fields of a node: its outline, solids, a floor's walked surfaces, its line, scale, the course of one under way, and the
 *  thing or building a place or part belongs to. */
const F = { OUTLINE: 11, SOLIDS: 12, SURFACES: 14, LINE: 16, SCALE: 23, COURSE: 80, IN: 107 };
/** Those of them that are read of the copy's nodes here. */
export const READ = Object.values(F);
/** The kinds of nodes that are no thing standing on something, as `space.mjs` has them: a building's parts, what Souls do
 *  together, and all of the world's own. */
const PLAIN = /^souls:|_activity$|:(world|ground|floor|room|window|place|part|door|doorway|body|calendar_entry)$/;
/** An outline flush with the floor's edge is on the floor, µm; and a thing's foot is what of it is under this height, mm. */
const EDGE_UM = 10_000, FOOT_MM = 500;
const Q = 2 ** 30, SAID_MOST = 8;
const isEdit = (o) => o?.op === 'move' || o?.op === 'remove';
const given = (v) => v !== undefined && v !== null;

/** Whether `ops` move or remove a thing of `all` (`{ id, parent, fields }`, the fields by number) that has a walked floor. */
export function movesFloor(ops, all, ground) {
  const ids = new Set((Array.isArray(ops) ? ops : []).filter(isEdit).map((o) => String(o.node)));
  if (!ids.size) return false;
  const byId = new Map(all.map((n) => [n.id, n]));
  return holdersOf(all, byId, ground, (n) => ids.has(n.id));
}
/** The nodes over a walked floor, that floor among them, as a set; with `is`, whether one of them is what it asks for. */
function holdersOf(all, byId, ground, is) {
  const out = new Set();
  for (const n of all) {
    if (!rows(n.fields?.[F.SURFACES]).length) continue;
    for (let p = n; p && p.id !== ground && !out.has(p.id); p = byId.get(p.parent)) { if (is?.(p)) return true; out.add(p.id); }
  }
  return is ? false : out;
}

/**
 * The low floors as the edit `ops` leaves them, on `nodes` (the copy's: `{ id, kind, entry, parent, fields, pose, soul,
 * unplaced }`, µm; `soul`: whose body it is, `unplaced`: it has no place of its own)
 * with the open ground `ground`, its height `lift` and the low floors `low` as they are now; `entryOf(kind)`: a kind's
 * record. Null where the edit moves and removes none. Gives `{ low, settled, ops, went, stay, gone }`: `settled`, each
 * move of a floor's thing with the place it comes to, by its operation; `ops`, the moves to add, of what goes along and of
 * what is set down; `went` and `stay` the ids of these, and `gone`, those that stay where their floor was removed.
 */
export function floorEdits(ops, { nodes, ground, lift, low, entryOf = () => undefined }) {
  const now = new Map(nodes.map((n) => [n.id, n])), holds = holdersOf(nodes, now, ground), raw = lift ?? (() => 0);
  const edits = ops.filter((o) => isEdit(o) && holds.has(String(o.node)) && now.get(String(o.node))?.pose);
  if (!edits.length) return null;
  const own = new Set(ops.filter(isEdit).map((o) => String(o.node)));
  const out = { low, settled: new Map(), went: [], stay: [], gone: [] }, added = new Map();
  const read = () => { out.low = lowFloors([...now.values()], ground, lift); };
  const put = (id, at, orientation) => {
    now.set(id, { ...now.get(id), pose: { at, orientation } });
    added.set(id, { op: 'move', node: id, atUm: at, orientation, support: { which: 1, node: ground, height: 0 } });
  };
  // the lowest first: one that stands on another comes to where that one is, or is no longer. With one in a house or a room,
  // whose height is that house's, the list's own order holds: it may go before the house does
  const high = (o) => Number(now.get(String(o.node)).pose.at[1]), beside = edits.every((o) => now.get(String(o.node)).parent === ground);
  for (const o of beside ? [...edits].sort((a, b) => high(a) - high(b)) : edits) {
    const id = String(o.node), n = now.get(id), stood = n.parent === ground ? standing(out.low, now, id, { ground, own, holds, entryOf }) : [];
    const to = o.op === 'move' ? settle(o, { now, ground, lift: walkedLift(raw, out.low), before: walkedLift(raw, low) }) : null;
    if (to?.op) out.settled.set(o, to.op);
    if (to && !to.at) continue; // refused where the whole edit is read
    const stays = to && to.parent === ground;
    if (to) now.set(id, { ...n, parent: to.parent, pose: { at: to.at, orientation: to.orientation } });
    else for (const all = [id]; all.length;) { const gone = all.pop(); now.delete(gone); for (const c of now.values()) if (c.parent === gone) all.push(c.id); }
    const was = n.pose.at.map(Number), q0 = unit(n.pose.orientation.map(Number)), left = [];
    if (stays && to.at.every((v, k) => v === was[k]) && same(to.orientation, n.pose.orientation)) continue;
    const by = stays ? unit(qmul(unit(to.orientation.map(Number)), conj(q0))) : null;
    for (const s of stood) {
      if (!by || !s.whole) { left.push(s.id); continue; }
      const p = now.get(s.id).pose, [x, y, z] = plus(to.at, turn(by, p.at.map((v, k) => Number(v) - was[k]))).map(Math.round);
      put(s.id, [x, Math.max(y, raw(x, z) ?? y), z], signed(qmul(by, unit(p.orientation.map(Number))).map((c) => Math.round(c * Q) || 0)));
      out.went.push(s.id);
    }
    read();
    for (const s of left) {
      const { at, orientation } = now.get(s).pose, [x, y, z] = at.map(Number), h = walkedLift(raw, out.low)(x, z, s);
      (to ? out.stay : out.gone).push(s);
      if (h === null || Math.abs(h - y) <= RESTS_UM) continue;
      put(s, [x, h, z], orientation);
      if (holds.has(s)) read();
    }
  }
  return { ...out, ops: [...added.values()] };
}
const same = (a, b) => a.every((v, k) => Number(v) === Number(b[k]));

/** Where the move `o` of a thing that has a floor takes it, as high over what is there (`lift`) as it was over what it stood on (`before`): `{ op, parent, at, orientation }`, `at` undefined where it has none. */
function settle(o, { now, ground, lift, before }) {
  const row = (id) => { const n = now.get(id); return n && { parent: n.parent, pos: n.pose?.at, rot: n.pose?.orientation }; };
  const g = groundedOps([o], { ground, lift, before }, row);
  if (g.ok === false) return { op: null };
  const [op] = g.ops, parent = given(op.in) ? String(op.in) : now.get(String(o.node)).parent;
  if (given(op.slot)) return { op, parent: `${parent}#${op.slot}`, at: [0, 0, 0], orientation: [Q, 0, 0, 0] };
  const at = op.atUm ?? op.at?.map((v) => Number(v) * 1000);
  return { op, parent, at: at?.map((v) => Math.round(Number(v))), orientation: given(op.yaw) ? yawQ(op.yaw).map((c) => Math.round(c * Q)) : op.orientation ?? [Q, 0, 0, 0] };
}

/** What stands on the low floors of the thing `on`, the lowest first: `[{ id, whole }]`, `whole` whether all of it does, and all
 *  under it. What the edit moves or removes itself (`own`) is left out, with what stands on it. */
function standing(low, now, on, { ground, own, holds, entryOf }) {
  if (!low.covers.some((c) => c.of === on)) return [];
  const found = new Map([[on, { whole: true, deep: 0 }]]);
  const find = (id) => {
    if (found.has(id)) return found.get(id);
    found.set(id, null);
    const under = low.restsOn(id), below = under === undefined || own.has(id) ? null : find(under);
    if (below) found.set(id, { whole: below.whole && whole(now.get(id), low.covers.filter((c) => c.of === under)), deep: below.deep + 1 });
    return found.get(id);
  };
  /** Whether all of the thing's foot is on `sheets`. */
  const whole = (n, sheets) => {
    const q = unit(n.pose.orientation.map(Number)), at = n.pose.at.map(Number), um = 1000, size = Number(n.fields?.[F.SCALE] ?? 1e6) / 1e6, entry = entryOf(n.entry ?? n.kind);
    const own = n.fields?.[F.SOLIDS], shape = !rows(own).length && rows(entry?.geometry?.solids_mm).length ? { geometry: { solids_mm: entry.geometry.solids_mm } } : entry;
    const foot = boxesOf(rows(own).length ? undefined : shape, own, size).filter((b) => b[5] < FOOT_MM);
    const points = foot.flatMap(([cx, cz, hx, hz, yaw]) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => plus(at, turn(q, plus([cx * um, 0, cz * um], turn(yawQ(yaw), [x * um, 0, z * um]))))));
    if (holds.has(n.id)) for (const s of floorsOn([...now.values()], ground).filter((f) => f.of === n.id)) points.push(...s.ring.map(([x, z]) => [x, 0, z]));
    if (!points.length) points.push(at);
    const mid = [0, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
    return points.every((p) => {
      const d = [mid[0] - p[0], mid[1] - p[2]], l = Math.hypot(...d), k = l ? Math.min(1, EDGE_UM / l) : 0;
      return sheets.some((s) => inside([p[0] + d[0] * k, p[2] + d[1] * k], s.ring));
    });
  };
  for (const n of now.values()) {
    if (n.parent !== ground || !n.pose || n.unplaced || n.soul || PLAIN.test(String(n.kind).split('@')[0]) || [F.OUTLINE, F.LINE, F.COURSE, F.IN].some((f) => given(n.fields?.[f]))) continue;
    find(n.id);
  }
  found.delete(on);
  return [...found].filter(([, v]) => v).sort((a, b) => a[1].deep - b[1].deep).map(([id, v]) => ({ id, whole: v.whole }));
}

/** The words of an answer for what `floorEdits` found, or '' for nothing. */
export function floorEditsSaid({ went, stay, gone }) {
  const many = (ids) => (ids.length === 1 ? '1 thing' : `${ids.length} things`), named = (ids) => `${ids.slice(0, SAID_MOST).join(', ')}${ids.length > SAID_MOST ? ` and ${ids.length - SAID_MOST} more` : ''}`;
  const one = (ids, a, b) => (ids.length === 1 ? a : b);
  return [
    went.length && `${many(went)} on it went along: ${named(went)}`,
    stay.length && `${many(stay)} on it ${one(stay, 'reaches', 'reach')} past its edge and stayed there, on the ground: ${named(stay)}`,
    gone.length && `${many(gone)} on it ${one(gone, 'stands', 'stand')} on the ground there now: \`${commandPrefix()} god remove ${gone.slice(0, SAID_MOST).join(' ')}\` takes ${one(gone, 'it', gone.length > SAID_MOST ? `the first ${SAID_MOST}` : 'them')} away too`,
  ].filter(Boolean).join('; ');
}
