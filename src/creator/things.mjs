// A creator's moves and copies of things (#3728, the former `eden-god move <ref> --by dx,dz` and `clone`): made on the
// daemon's copy (an export of it, `genesis.mjs`) and sent as any edit is, so the world checks, records and refuses them
// as it does any edit.
//
//   move <id> [<id> ...] --by dx,dz [--yaw r]     each thing that far over (metres, in its parent's frame), what is in
//                                                it riding along; a thing resting on the open ground keeps its height
//                                                over the ground, which rises or falls under it; a shape's outline and
//                                                line (fields 11, 16) move with it
//   clone <id> [--at x,z] [--count n] [--step dx,dz] [--yaw r]   copies of a thing and everything in it, its doorways
//                                                and stairs among them; without --at the first copy is one step away
//                                                (the step, as today's, is one and a half widths, at least 2 m)
//
// A move is a pose change written in the batch: its facing (unless --yaw turns it), its slot and its support are kept,
// as a move must keep them (`replica::wasm` `spot_of`). A clone is an import (`genesis.mjs` `importOf`) of a file that
// holds the copies under new ids, beside the nodes they name: placed parents first, a level an edit, then the links.

import { createHash } from 'node:crypto';
import { batchValue, FORMAT } from './genesis.mjs';
import { F_SCALE } from './painted.mjs';
import { F_TINT, tintRows } from './recolor.mjs';
import { cleanName, nameSaid, saidWords } from '../soul/clean.mjs';
import { commandName } from '../cli/command-names.mjs';
import { byPiece, isFull, isPiece } from './revisions.mjs';

/** N1's field numbers (`v2/tools/import-eden`): a shape's outline and line, in the parent's frame, mm. */
export const F = { OUTLINE: 11, SOLIDS: 12, LINE: 16, LINE_WIDTH: 17 };
const Q = 1 << 30;
/** The most copies one clone makes. */
export const CLONES_MOST = 100;

const no = (code, detail) => ({ ok: false, code, detail });
const um = (v) => Number(v);
// The pose's sign rule: the first non-zero part positive (a yaw past half a turn has a negative w).
const quatOf = (yaw) => { const q = [Math.round(Math.cos(yaw / 2) * Q), 0, Math.round(Math.sin(yaw / 2) * Q), 0]; return q[0] < 0 || (q[0] === 0 && q[2] < 0) ? q.map((c) => (c === 0 ? 0 : -c)) : q; };

/** `x,z` metres, or a refusal by `code`. */
export function pairOf(v, flag, code) {
  const p = String(v ?? '').split(',').map(Number);
  if (p.length !== 2 || p.some((n) => !Number.isFinite(n))) return no(code, `--${flag} x,z in metres, not ${v ?? 'nothing'}`);
  return p;
}

/**
 * How a thing on the copy stands in its parent's frame, its slot's point and turn taken in when it is in one (`slots`:
 * its parent's): `{ y: µm, turn }`, either undefined when its row has none.
 */
function stanceOf(row, slots) {
  const own = row?.rot?.map(Number), y = row?.pos === undefined ? undefined : Number(row.pos[1]);
  const at = row?.slot === undefined || row.slot === null ? undefined : slots?.find((r) => Number(r[0]) === Number(row.slot));
  if (!at) return { y, turn: own };
  const a = ((Number(at[4]) || 0) / 1000) * (Math.PI / 360), c = Math.cos(a), s = Math.sin(a), [w, x, z, k] = own ?? [2 ** 30, 0, 0, 0];
  const q = [c * w - s * z, c * x + s * k, c * z + s * w, c * k - s * x].map(Math.round), first = q.find((v) => v !== 0);
  return { y: y === undefined ? undefined : y + Number(at[2]) * 1000, turn: first < 0 ? q.map((v) => (v === 0 ? 0 : -v)) : q };
}

/**
 * The one place that says which ground is meant when a command gives no height (`on_ground`: `--at x,z`, a relation, a
 * scene's things), and which way a thing moved faces. Gives { ops } or a refusal by name, its operation in `op`;
 * `rowOf(id)` is a thing's row on the copy, `{ parent, pos, rot, slot, slots }`.
 *
 * On the open ground (`ground`, its id; `lift(xUm, zUm, moved)`, its height there in µm, null off it) each thing stands on the
 * ground under its own spot, as a place picked on the page (souls#8059, soulsimulation/soulsimulation#9581, #9634): the
 * ground itself, not a deck or a water over it. Its `at`'s y is its height over the ground, 0 for one that rests on it;
 * `on_ground: 'kept'` (a move by a relation) is the height over it the thing has now; `before`: the ground's height as it is,
 * where the edit itself moves a low floor (`low-floor-moves.mjs`).
 *
 * In any other parent a new thing is sent at its y, 0 for none given: a room's floor, or a table's top, where the world
 * puts it (souls#7503). The world does not do that for a move, so one there keeps the height the thing has: a cup stays
 * on its table, a mug on its shelf.
 *
 * A move keeps the way the thing faces unless it turns it (the world reads no turn as unturned), whatever height it
 * gives. One into a slot is the slot's to place and turn.
 */
export function groundedOps(ops, { ground, lift, before = lift } = {}, rowOf = () => undefined) {
  const out = [];
  for (const [i, { on_ground: flat, ...given }] of ops.entries()) {
    if (given.slot !== undefined && given.slot !== null) { out.push(given); continue; }
    const move = given.op === 'move', row = move ? rowOf(String(given.node)) : undefined, parent = move ? row?.parent : given.in;
    const { y, turn } = stanceOf(row, row && rowOf(String(row.parent))?.slots);
    const o = turn && given.yaw === undefined && given.orientation === undefined ? { ...given, orientation: turn } : given;
    if (!flat || !Array.isArray(o.at)) { out.push(o); continue; }
    const x = Math.round(Number(o.at[0]) * 1000), z = Math.round(Number(o.at[2]) * 1000);
    if (!ground || String(parent) !== String(ground)) { out.push(y ? { ...o, atUm: [x, y, z] } : o); continue; }
    const self = move ? String(given.node) : undefined, h = lift(x, z, self);
    if (h === null) return { ...no(`${given.op}.off-the-ground`, `${o.at[0] / 1000},${o.at[2] / 1000} is off the world's ground`), op: i };
    const was = flat === 'kept' && row.pos ? before(Number(row.pos[0]), Number(row.pos[2]), self) : null;
    const over = flat !== 'kept' ? Math.round(Number(o.at[1]) * 1000) : was === null ? 0 : y - was;
    out.push({ ...o, atUm: [x, h + over, z], ...(over === 0 ? { support: { which: 1, node: ground, height: 0 } } : {}) });
  }
  return { ops: out };
}

const kidsOf = (nodes) => {
  const m = new Map();
  for (const n of nodes) { if (!m.has(n.parent)) m.set(n.parent, []); m.get(n.parent).push(n); }
  return m;
};
/** `id` and everything under it, parents first. */
function subtree(kids, id) {
  const out = [], todo = [id];
  while (todo.length) { const x = todo.shift(); out.push(x); for (const c of kids.get(x) ?? []) todo.push(c.id); }
  return out;
}
/** A shape's points moved by (dx, dz) mm. */
const shifted = (pts, dx, dz) => pts.map(([x, z]) => [Number(x) + dx, Number(z) + dz]);
/** The middle of a shape's points, mm: what it is turned round. */
const middleOf = (pts) => [0, 1].map((k) => pts.reduce((a, q) => a + Number(q[k]), 0) / pts.length);
/** A shape's points turned by `yaw` round `c`, the way a thing is. */
/** `yaw` in degrees, and the side of the map a thing so turned faces (0 is south, a quarter more east). */
const degreesOf = (yaw) => `${Math.round((yaw * 1800) / Math.PI) / 10} degrees`;
const SIDES = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
export const sideFaced = (yaw) => SIDES[((Math.round(yaw / (Math.PI / 4)) % 8) + 8) % 8];
const turnedAbout = (pts, c, yaw) => pts.map(([x, z]) => { const p = put({ x: c[0], z: c[1], yaw }, Number(x) - c[0], Number(z) - c[1]); return [Math.round(p.x), Math.round(p.z)]; });

/**
 * The batch that moves each of `refs` by `by` ([dx, dz] metres) on `nodes` (an export of the copy), turned to `yaw`
 * (radians) when given; each may be a function of the ref instead (`arrange.mjs`), and `called(id)` names it in a refusal. `lift(xUm, zUm)` is the open ground's height there (µm, null off it), for things resting on
 * `ground` (its id). A ref under another ref rides with it. Gives { ops, says } or a refusal by name.
 * #11583: a shape is turned by `yaw` round its own middle, for it has no facing to be set to; and what moves in a turned
 * house goes along that house's own sides, so the answer says which way that is on the map.
 * #11608: `turned` turns each by so much from how it stands, instead of to `yaw`.
 * #11607: `up` metres higher too (lower below 0), then resting on nothing; a shape lies on the ground and stays there.
 */
export function moveByOps(nodes, refs, by, { yaw, turned: more, up = 0, ground, lift, called = (id) => id } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const missing = refs.filter((r) => !byId.has(r));
  if (!refs.length || missing.length) return no('move.where', `move <id> --by dx,dz: no ${missing.join(', ') || 'id'} in this world`);
  const byOf = typeof by === 'function' ? by : () => by, yawOfRef = typeof yaw === 'function' ? yaw : () => yaw;
  const chosen = new Set(refs);
  const under = (n) => { for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) if (chosen.has(p.id)) return true; return false; };
  const ops = [], frame = framesOf(nodes), went = [];
  let shapes = 0;
  for (const id of new Set(refs)) {
    const n = byId.get(id);
    if (n.parent === null) return no('edit.root', 'the world\'s root is never moved');
    if (under(n)) continue;
    const [dx, dz] = byOf(id).map((v) => Math.round(v * 1000)), turn = more === undefined ? yawOfRef(id) : yawOf(n.pose?.orientation) + more;
    // A shape (a footpath, a lawn, a place) stands at its parent's origin and draws its points: they move, not it.
    const shape = [F.OUTLINE, F.LINE].filter((f) => Array.isArray(n.fields?.[f]) && n.fields[f].length);
    if (shape.length) {
      if (up) return no('move.by', `${called(id)} lies on the ground: it has no height to change`);
      const spin = more ?? (typeof yaw === 'number' ? yaw : 0), c = middleOf(n.fields[shape[0]]);
      for (const f of shape) ops.push({ op: 'set', node: id, field: f, value: shifted(spin ? turnedAbout(n.fields[f], c, spin) : n.fields[f], dx, dz) });
      if (spin) shapes += 1;
      went.push(put({ x: 0, z: 0, yaw: frame(n).yaw }, dx / 1000, dz / 1000));
      continue;
    }
    if (!n.pose) return no('move.no-pose', `${called(id)} has no spot to move from`);
    const [x, y, z] = n.pose.at.map(um), nx = x + dx * 1000, nz = z + dz * 1000;
    let ny = y;
    if (n.parent === ground && lift) {
      const h0 = lift(x, z), h1 = lift(nx, nz);
      if (h1 === null) return no('move.off-the-ground', `${called(id)} would be off the world's ground at ${nx / 1e6}, ${nz / 1e6}`);
      ny = y + (h1 - (h0 ?? h1));
    }
    ny += Math.round(up * 1e6);
    went.push(put({ x: 0, z: 0, yaw: frame(byId.get(n.parent)).yaw }, dx / 1000, dz / 1000));
    ops.push({
      op: 'move', node: id, atUm: [nx, ny, nz], orientation: turn === undefined ? n.pose.orientation.map(um) : quatOf(turn),
      ...(n.pose.slot !== undefined ? { slot: n.pose.slot } : {}), support: supportOf(up ? null : n.pose.support),
    });
  }
  const many = new Set(ops.map((o) => o.node)).size, still = typeof by !== 'function' && !by[0] && !by[1], lifted = up ? `${Math.abs(up)} m ${up > 0 ? 'up' : 'down'}` : '';
  const cm = (p) => `(${[p.x, p.z].map((v) => Math.round(v * 100) / 100 + 0).join(', ')})`, ways = typeof by === 'function' || still ? [] : [...new Set(went.map(cm))];
  const onMap = ways.length > 1 ? `, each along the sides of what it is in: on the map ${ways.slice(0, 3).join(', ')}${ways.length > 3 ? ' and more' : ''}` : ways.length && ways[0] !== cm({ x: by[0], z: by[1] }) ? `, along the sides of what it is in: on the map that is ${ways[0]} m` : '';
  // a thing is turned TO `yaw` (sent twice, it stays), a shape BY it; `more` turns each by so much
  const by_ = more ?? (typeof yaw === 'number' ? yaw : undefined), much = by_ === undefined ? '' : degreesOf(by_), way = more === undefined ? 'to' : 'by';
  const one = much && !shapes && many === 1 ? byId.get(ops[0].node) : null, faces = one ? `: it faces ${sideFaced(frame(byId.get(one.parent)).yaw + (more === undefined ? yaw : yawOf(one.pose.orientation) + more))} now` : '';
  const turned = yaw === undefined && more === undefined ? '' : !shapes ? `turned${much && ` ${way} ${much}${faces}`}` : shapes === many ? `turned round its own middle${much && ` by ${much}`}` : `turned${much && ` ${way} ${much}`}, ${shapes} of them${much && way === 'to' ? ' by that much' : ''} round ${shapes === 1 ? 'its' : 'their'} own middle`;
  if (still && (lifted || turned)) return { ops, says: [lifted && `moved ${many} ${lifted}`, turned && `turned ${many}${turned.slice(6)}`].filter(Boolean).join('; ') };
  return { ops, says: `moved ${many}${typeof by === 'function' ? '' : ` by (${by[0]}, ${by[1]}) m${onMap}${lifted ? ` and ${lifted}` : ''}${turned ? `, and ${turned}` : ''}`}` };
}

const supportOf = (s) => (!s ? { which: 0 } : { which: s.which, ...(s.node ? { node: s.node } : {}), ...(s.height !== undefined ? { height: Number(s.height) } : {}) });

/** Every `{ id }` in a value, renamed through `to`. */
const renamed = (v, to) => {
  if (Array.isArray(v)) return v.map((x) => renamed(x, to));
  if (v && typeof v === 'object') {
    if (v.id !== undefined && Object.keys(v).length === 1) return { id: to.get(v.id) ?? v.id };
    if (v.map) return { map: v.map.map(([k, x]) => [k, renamed(x, to)]) };
  }
  return v;
};

/**
 * The file whose import makes `count` copies of `ref` on `nodes` (an export of the copy): each copy of its subtree
 * under new ids (`clone-<k>-<id>`, links too), the first `at` ([x, z] metres in its parent's frame) or one `step`
 * from the original, each next one a step on; and beside them, as they are, every node a copy names (its parents up
 * to the root, its support, a link's far end), which the import finds in the world by id. `lift` and `ground` as for
 * `moveByOps`; `width` (mm) the thing's, for the default step. Gives { file, says } or a refusal by name.
 */
export function cloneFile(nodes, ref, { at, count = 1, step, yaw, ground, lift, width } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const src = byId.get(String(ref ?? ''));
  if (!src) return no('clone.where', `clone <id>: no ${ref} in this world`);
  if (src.parent === null || !src.pose) return no('clone.where', `${ref} is not a thing to copy`);
  for (let n = nodes.find((x) => x.fields?.[25] !== undefined); n; n = byId.get(n.parent)) if (n === src) return no('clone.where', `${ref} is the open ground, or holds it: not a thing to copy`);
  if (!(Number.isInteger(count) && count >= 1 && count <= CLONES_MOST)) return no('clone.count', `--count is 1 to ${CLONES_MOST}`);
  const ids = subtree(kidsOf(nodes), src.id), inside = new Set(ids);
  const s = step ?? [Math.max(2, ((width ?? 0) / 1000) * 1.5), 0];
  // A shape's spot is its points' middle; it is copied by moving its points, its pose kept.
  const pts = src.fields?.[F.OUTLINE] ?? src.fields?.[F.LINE], shaped = Array.isArray(pts) && pts.length > 0;
  const [x0, y0, z0] = shaped ? [pts.reduce((a, q) => a + Number(q[0]), 0) / pts.length * 1000, 0, pts.reduce((a, q) => a + Number(q[1]), 0) / pts.length * 1000] : src.pose.at.map(um);
  const base = at ? [at[0] * 1e6, at[1] * 1e6] : [x0 + s[0] * 1e6, z0 + s[1] * 1e6];
  const h0 = src.parent === ground && lift && !shaped ? lift(x0, z0) : null;
  const copies = [], linksOut = new Set();
  for (let k = 0; k < count; k++) {
    const to = new Map(ids.map((id) => [id, `clone-${k}-${id}`]));
    for (const id of ids) for (const l of byId.get(id).links ?? []) to.set(l.id, `clone-${k}-${l.id}`);
    const x = Math.round(base[0] + s[0] * 1e6 * k), z = Math.round(base[1] + s[1] * 1e6 * k);
    let y = y0;
    if (h0 !== null) {
      const h = lift(x, z);
      if (h === null) return no('clone.off-the-ground', `copy ${k + 1} would be off the world's ground at ${x / 1e6}, ${z / 1e6}`);
      y = y0 + (h - h0);
    }
    for (const id of ids) {
      const n = byId.get(id), root = id === src.id;
      const fields = Object.fromEntries(Object.entries(n.fields ?? {}).map(([f, v]) => [f, renamed(v, to)]));
      if (root) for (const f of [F.OUTLINE, F.LINE]) if (Array.isArray(fields[f])) fields[f] = shifted(yaw ? turnedAbout(fields[f], [x0 / 1000, z0 / 1000], yaw) : fields[f], Math.round((x - x0) / 1000), Math.round((z - z0) / 1000));
      const pose = n.pose && {
        ...n.pose,
        ...(root && !shaped ? { at: [x, y, z], ...(yaw !== undefined ? { orientation: quatOf(yaw) } : {}) } : {}),
        support: { ...n.pose.support, ...(n.pose.support?.node ? { node: to.get(n.pose.support.node) ?? n.pose.support.node } : {}) },
      };
      copies.push({
        id: to.get(id), kind: n.kind, parent: root ? n.parent : to.get(n.parent), fields, ...(pose ? { pose } : {}),
        ...(n.links ? { links: n.links.map((l) => ({ ...l, id: to.get(l.id), ends: l.ends.map((e) => to.get(e) ?? e) })) } : {}),
      });
      for (const l of n.links ?? []) for (const e of l.ends) if (!inside.has(e)) linksOut.add(e);
      if (n.pose?.support?.node && !inside.has(n.pose.support.node)) linksOut.add(n.pose.support.node);
    }
  }
  // What the copies name outside themselves, as it is (found in the world by id): the original's parents up to the
  // root, the original itself (so no copy is taken for it), its support and its links' far ends.
  const beside = new Map();
  for (let p = src; p; p = byId.get(p.parent)) beside.set(p.id, p);
  for (const id of linksOut) if (byId.has(id)) beside.set(id, byId.get(id));
  const keep = [...beside.values()].map((n) => ({ id: n.id, kind: n.kind, parent: n.parent, fields: n.parent === null ? {} : n.fields }));
  // Parents first: the beside nodes from the root down, then the copies in subtree order.
  keep.sort((a, b) => depth(byId, a.id) - depth(byId, b.id));
  return {
    file: { format: FORMAT, nodes: [...keep, ...copies] },
    says: `cloned ${ref}${count > 1 ? ` ×${count}` : ''} (${ids.length} node${ids.length > 1 ? 's' : ''} each) from ${(base[0] / 1e6).toFixed(2)}, ${(base[1] / 1e6).toFixed(2)}${count > 1 ? ` a step of ${s[0]}, ${s[1]} m` : ''}${yaw === undefined ? '' : shaped ? ', turned round its own middle' : ', turned'}`,
  };
}

const depth = (byId, id) => { let d = 0; for (let p = byId.get(id); p && p.parent !== null; p = byId.get(p.parent)) d++; return d; };

// --- select (the former `eden-god select`) ------------------------------------------------------------------------------

const yawOf = (o) => (Array.isArray(o) ? 2 * Math.atan2(Number(o[2]), Number(o[0])) : 0);
const textOf = (v) => (v && typeof v === 'object' && v.hex !== undefined ? Buffer.from(v.hex, 'hex').toString() : typeof v === 'string' ? v : '');

/** Each node's spot on the open ground, metres: its pose carried up through its parents' frames (a shape: its outline's
 *  or line's middle, drawn in its own frame). A thing in a room stands in the room's frame, never at the room's middle
 *  (#5006 row 30: a hall's chairs were matched at the hall's own origin). */
export function spotsOf(nodes) {
  const frame = framesOf(nodes), out = new Map();
  for (const n of nodes) {
    const f = frame(n);
    // A shape draws its points in its own frame: its spot is their middle there.
    const pts = n.fields?.[F.OUTLINE] ?? n.fields?.[F.LINE];
    const shape = Array.isArray(pts) && pts.length && n.parent !== null;
    out.set(n.id, shape ? put(f, pts.reduce((a, q) => a + Number(q[0]), 0) / pts.length / 1000, pts.reduce((a, q) => a + Number(q[1]), 0) / pts.length / 1000) : f);
  }
  return out;
}

/** A point (x, z metres) in frame `f` ({ x, z, yaw }, on the open ground), on the open ground. */
export const put = (f, x, z) => { const c = Math.cos(f.yaw), si = Math.sin(f.yaw); return { x: f.x + x * c + z * si, z: f.z - x * si + z * c, yaw: f.yaw }; };

/** Each node's frame on the open ground (`{ x, z, yaw }`, metres and radians): its pose carried up through its
 *  parents' frames. Gives `frame(node)`. */
export function framesOf(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n])), frames = new Map();
  const frame = (n) => {
    if (frames.has(n.id)) return frames.get(n.id);
    const p = n.parent === null ? null : byId.get(n.parent);
    const base = p ? frame(p) : { x: 0, z: 0, yaw: 0 };
    let f = base;
    if (n.pose) {
      const [x, , z] = n.pose.at.map((v) => Number(v) / 1e6);
      f = { ...put(base, x, z), yaw: base.yaw + yawOf(n.pose.orientation) };
    }
    frames.set(n.id, f);
    return f;
  };
  return frame;
}

// --- soulsimulation/soulsimulation#8368: select within a named area ---------------------------------------------------

/** Choices a refused area name offers, at most. */
export const AREA_CHOICES_MOST = 8;
export const plainWords = (t) => String(t ?? '').toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Edits between `a` and `b` (Levenshtein). */
export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Whether point `p` ([x, z]) lies inside the ring `ring` ([[x, z] ...]), by crossings. */
export const inside = (p, ring) => {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > p[1]) !== (zj > p[1]) && p[0] < ((xj - xi) * (p[1] - zi)) / (zj - zi) + xi) yes = !yes;
  }
  return yes;
};
/** Whether rings `a` and `b` lie over each other or within 0.25 m: a corner in the other or at its edge, or edges that cross. */
function touch(a, b) {
  const edges = (r) => r.map((p, i) => [p, r[(i + 1) % r.length]]), side = ([p, q], x) => Math.sign((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]));
  const off = (x, [p, q]) => { const d = [q[0] - p[0], q[1] - p[1]], t = Math.max(0, Math.min(1, ((x[0] - p[0]) * d[0] + (x[1] - p[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(x[0] - p[0] - t * d[0], x[1] - p[1] - t * d[1]); };
  const near = (r, s) => r.some((x) => inside(x, s) || edges(s).some((e) => off(x, e) <= 0.25));
  return near(a, b) || near(b, a) || edges(a).some((e) => edges(b).some((f) => side(e, f[0]) !== side(e, f[1]) && side(f, e[0]) !== side(f, e[1])));
}
/** The middles ([x, z] m) of the groups of `rings` that touch no other group: one for a region drawn by several nodes, more for places that only share a name. */
export function groupsOf(rings) {
  const left = [...rings], out = [];
  while (left.length) {
    const group = [left.shift()];
    for (let k = 0; k < group.length; k++) for (let i = left.length - 1; i >= 0; i--) if (touch(group[k], left[i])) group.push(...left.splice(i, 1));
    const all = group.flat(), mid = (n) => (Math.min(...all.map((p) => p[n])) + Math.max(...all.map((p) => p[n]))) / 2;
    out.push([mid(0), mid(1)].map((v) => Math.round(v * 10) / 10));
  }
  return out;
}

/** The ground a line of [x, z] m covers by its width: a rectangle a stretch, each reaching half a width past its ends. */
export function stripsOf(line, width) {
  const half = width / 2;
  return line.slice(1).flatMap((b, i) => {
    const a = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    return L > 0 && half > 0 ? [[[a, -1, -1], [b, 1, -1], [b, 1, 1], [a, -1, 1]].map(([p, k, s]) => [p[0] + half * (k * u[0] - s * u[1]), p[1] + half * (k * u[1] + s * u[0])])] : [];
  });
}

/**
 * The named areas on `nodes` (an export of the copy): each node with an outline (field 11, [[x, z] mm] in its own
 * frame) that is not a room (a room is selected by its id, `--in <id>`, on its own storey), with the names the copy's
 * rows give it (`names`: id -> [name, ...aliases]). Gives [{ id, name, names, rings: [[[x, z] m on the open ground]] }].
 * A path or a road, drawn by its line and width alone, is an area too, a ring a stretch (`way`: soulsimulation/soulsimulation#12175).
 */
export function areasOf(nodes, names) {
  const frame = framesOf(nodes), out = [];
  for (const n of nodes) {
    const pts = n.fields?.[F.OUTLINE], said = names.get(n.id), drawn = Array.isArray(pts) && pts.length >= 3, wide = Number(n.fields?.[F.LINE_WIDTH] ?? 0) / 1000;
    const way = !drawn && wide > 0 && n.fields[F.LINE]?.length >= 2 && !n.fields[F.SOLIDS]?.length;
    if (!drawn && !way || n.parent === null || !said?.length || /:room$/.test(String(n.kind).split('@')[0])) continue;
    const f = frame(n), at = (q) => { const s = put(f, Number(q[0]) / 1000, Number(q[1]) / 1000); return [s.x, s.z]; };
    const rings = way ? stripsOf(n.fields[F.LINE].map(at), wide) : [pts.map(at)];
    if (rings.length) out.push({ id: n.id, name: said[0], names: said.map(plainWords), rings, ...(way ? { way } : {}) });
  }
  return out;
}

/**
 * `select --in <area name>`: the named area `asked` names on `nodes`, by its name or one of its other names (any case;
 * a hyphen reads as a space). One area may be drawn by more than one node of the same name (a region's zone and its
 * area): each counts, and `apart` holds the middles when some of them don't touch (two places of one name, for the
 * answer to say). `path`, when a path of that name is in it, says so. Gives { ok: true, name, ids, rings, apart?, path? }; an unknown name is refused `select.area-unknown`, a name two
 * areas answer to `select.area-ambiguous`, each with `choices` (area names, those that hold the word first, at most AREA_CHOICES_MOST),
 * every one of which works as the next `--in`.
 */
export function areaNamed(nodes, names, asked) {
  const areas = areasOf(nodes, names), want = plainWords(asked);
  const hit = areas.filter((a) => a.names.includes(want)), titles = [...new Set(hit.map((a) => a.name))];
  const refuse = (code, detail, choices) => ({ ok: false, code, detail, choices, ...(choices.length ? { fix: `select --in ${commandName(choices[0])} ...; the areas: ${choices.join(', ')}` } : {}) });
  if (titles.length > 1) return refuse('select.area-ambiguous', `"${asked}" names ${titles.length} areas: choose one by its name`, titles.slice(0, AREA_CHOICES_MOST));
  if (titles.length === 1) {
    const rings = hit.flatMap((a) => a.rings), apart = groupsOf(rings);
    return { ok: true, name: titles[0], ids: hit.map((a) => a.id), rings, ...(apart.length > 1 ? { apart } : {}), ...(hit.some((a) => a.way) ? { path: hit.every((a) => a.way) ? 'a path: what stands on it' : 'the place and the path of that name: what stands in or on either' } : {}) };
  }
  // every name that holds the word first, then one the words hold, then by edits to the nearest of its names; a path only when its name holds the word: a town has hundreds
  const score = new Map(), holds = (m) => want !== '' && m.includes(want);
  for (const a of areas) {
    if (a.way && !a.names.some(holds)) continue;
    const d = Math.min(...a.names.map((m) => (holds(m) ? 0 : want.includes(m) ? 1 : 2) * 1000 + distance(want, m)));
    if (!score.has(a.name) || d < score.get(a.name)) score.set(a.name, d);
  }
  const choices = [...score].sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1)).slice(0, AREA_CHOICES_MOST).map(([t]) => t);
  return refuse('select.area-unknown', `no area here is named "${asked}"${choices.length ? '' : ', and this world names no area'}`, choices);
}

/**
 * `select --in <words>`: a node's id is what is under it (`{ in: id }`); any other words name an area, what stands
 * inside it (`{ within }`, `areaNamed`), or are refused with the areas to choose from. `names` as for `areasOf`.
 */
export function selectIn(nodes, names, words) {
  const id = String(words);
  if (words !== undefined && nodes.some((n) => n.id === id) && !nodes.some((n) => n.parent === id)) {
    // an area by its id, with nothing under it: it is as good as its name
    const areas = areasOf(nodes, names), a = areas.find((x) => x.id === id);
    if (a) return { within: { ok: true, name: a.name, ids: areas.filter((x) => x.name === a.name).map((x) => x.id), rings: a.rings } };
  }
  if (words === undefined || nodes.some((n) => n.id === id)) return { in: words };
  const within = areaNamed(nodes, names, String(words));
  return within.ok === false ? within : { within };
}

/** Rooms, floors and named places: never selected, and not counted as things in one. */
export const NO_THING = /^eden:(room|floor|place|extent)$/;
/**
 * The things on `nodes` (an export of the copy) that match every filter given: `kind` (a part of the kind's name, or several with commas between),
 * `name` (words in its title or another name of it, `names` by id as for `areasOf`, or in the name it came with, field 1), `in` (an id it is under), `area` ([x0, z0, x1, z1] metres), `near`
 * ([x, z] metres, within `radius` m, default 10) and `within` (a named area, `areaNamed`'s answer: what stands inside
 * one of its rings, not the area's own nodes). The world's root, the open ground and rooms and floors (a building's
 * own parts) are never selected. `ids`: these alone; `not`: all but these. Gives [{ id, kind, name, at: [x, z] }], at most `most`.
 */
export function selectOf(nodes, { kind, name, in: under, area, near, radius = 10, within, ids, not, names } = {}, most = 1000) {
  const only = ids && new Set(ids), but = new Set(not ?? []);
  const byId = new Map(nodes.map((n) => [n.id, n])), spots = spotsOf(nodes);
  const kinds = kind === undefined ? null : String(kind).split(',').map((k) => k.trim()).filter(Boolean);
  const isUnder = (n, id) => { for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) if (p.id === id) return true; return false; };
  const out = [];
  for (const n of nodes) {
    const k = String(n.kind).split('@')[0];
    if (n.parent === null || n.fields?.[25] !== undefined || NO_THING.test(k) || (only && !only.has(n.id)) || but.has(n.id)) continue;
    // souls#8147: a kind with its namespace (`eden:bench`) is that kind only, never `eden:bench_seat`; a bare word is
    // any kind whose name holds it
    // one with a hash, or a piece of it as `describe` writes a revision, is that revision only
    // several with commas between, as `place --scatter` takes them, are any of those
    if (kinds && !kinds.some((w) => (isFull(w) ? n.kind === w : isPiece(w) ? byPiece([n.kind], w).length > 0 : w.includes(':') ? k === w.split('@')[0] : k.includes(w)))) continue;
    const nm = textOf(n.fields?.[1]);
    if (name !== undefined && ![nm, ...(names?.get(n.id) ?? [])].some((v) => String(v ?? '').toLowerCase().includes(String(name).toLowerCase()))) continue;
    if (under !== undefined && !isUnder(n, under)) continue;
    const s = spots.get(n.id);
    if (area && !(s.x >= Math.min(area[0], area[2]) && s.x <= Math.max(area[0], area[2]) && s.z >= Math.min(area[1], area[3]) && s.z <= Math.max(area[1], area[3]))) continue;
    if (near && Math.hypot(s.x - near[0], s.z - near[1]) > radius) continue;
    if (within && (within.ids.includes(n.id) || !within.rings.some((r) => inside([s.x, s.z], r)))) continue;
    const called = names?.get(n.id)?.[0];
    out.push({ id: n.id, kind: k, ...(nm ? { name: cleanName(nm) } : {}), ...(called && called !== nm ? { called: cleanName(called) } : {}), at: [Math.round(s.x * 100) / 100, Math.round(s.z * 100) / 100] });
    if (out.length >= most) break;
  }
  return out;
}

/**
 * `--ids` and `--not`, ids with commas between, as lists for `selectOf`: `{ ids, not }`, or the refusal of one that is no
 * thing on `nodes` (gone, mistyped, or a room), by its id: a change of "these two" never takes one alone.
 */
export function idsOf(nodes, { ids, not } = {}) {
  const out = {}, byId = new Map(nodes.map((n) => [n.id, n]));
  for (const [flag, words] of [['ids', ids], ['not', not]]) {
    if (words === undefined) continue;
    const list = [...new Set(String(words).split(',').map((t) => t.trim()).filter(Boolean))];
    if (!list.length) return no('select.flag', `--${flag} takes ids with commas between`);
    const lost = list.find((id) => !byId.has(id) || byId.get(id).parent === null || NO_THING.test(plainKind(byId.get(id))));
    if (lost !== undefined) return no('select.id-unknown', byId.has(lost) ? `${lost} is ${plainKind(byId.get(lost))}, not a thing to select` : `no thing ${lost} here. Nothing changed`);
    out[flag] = list;
  }
  return out;
}

/** How worn and how overgrown a thing looks, `[worn, overgrown]` (the engine's `weathered::F_WEATHERED`). */
export const F_WEATHERED = 175;
/** The words of `select` that change each thing a little differently (`vary.mjs`), all of which go together, and those that go with them. */
export const VARY_ACTS = ['lean', 'turn', 'shift', 'fall', 'size', 'worn', 'overgrown', 'colors', 'shade'], VARY_WITH = ['toward', 'seed'];
/** Those of them nobody is offered yet, and the world's program takes from nobody. soul.game draws a thing that is turned and leans
 *  to the wrong side until the page of soulsimulation/soulsimulation#11566 is out; it shows nothing of how worn or overgrown
 *  one is until that of soulsimulation/soulsimulation#11902 is. (`size` is asked of the world's page: whole-kit.mjs.) */
export const VARY_LATER = ['lean', 'fall', 'toward', 'worn', 'overgrown'];
/** What a `select` does with what it picks, and the filters that pick it. */
export const SELECT_ACTS = ['remove', 'by', 'replace', 'set', 'recolor', 'lineUp', 'spread', 'between', 'face', ...VARY_ACTS], SELECT_FILTERS = ['kind', 'name', 'in', 'area', 'near', 'ids'];
/** The acts of `arrange.mjs`, which go together (a row lined up, spread and turned is one sentence), and `lineUp`'s flag. */
export const ARRANGE_ACTS = ['lineUp', 'spread', 'between', 'face'], ARRANGE_FLAG = { lineUp: 'line-up' };
/**
 * soulsimulation/soulsimulation#9877: why `select`'s words `w` pick more than they say, or null. A filter that got lost
 * on the way must never widen a change to the whole world, so a change needs a filter (a list needs none), and a radius
 * its point. The command and the daemon both ask, since the command may be the older of the two.
 */
export function selectRefusal(w) {
  const given = (k) => w[k] !== undefined && w[k] !== null && w[k] !== false, blank = SELECT_FILTERS.find((k) => given(k) && !String(w[k]).trim());
  if (blank) return `--${blank} has no value`;
  if (given('radius') && !given('near')) return '--radius <m> goes with --near x,z';
  const act = SELECT_ACTS.find(given);
  if (act && !SELECT_FILTERS.some(given)) return `select --${ARRANGE_FLAG[act] ?? act} needs a filter: --kind, --name, --in, --area, --near or --ids. For everything on purpose: --in <the world's id>, the one node in describe with no parent`;
  return null;
}

/** A change of more things than this, those in them counted, waits for a yes (`--expect <n>-<mark>`), so nobody changes many things unread. */
export const SELECT_LARGE = 20;
/** What stands in `ids`: `{ ids, things }`, all of it, and how many of it are things (no room, floor or named place). */
export function underOf(nodes, ids) {
  const chosen = new Set(ids), kids = kidsOf(nodes), kind = new Map(nodes.map((n) => [n.id, String(n.kind).split('@')[0]])), under = new Set(ids.flatMap((id) => subtree(kids, id)).filter((id) => !chosen.has(id)));
  return { ids: [...under], things: [...under].filter((id) => !NO_THING.test(kind.get(id))).length };
}
/** The mark of a change: of the `world`, of every thing it takes in (`ids`, in any order), of what `w`'s words do to them and, for
 *  a move, of where they are (`at`), so that `--expect` holds for this change, once. It says what was read, not who said yes. */
export const markOf = (ids, w, { world = null, at = null } = {}) => createHash('sha256').update(JSON.stringify([world, [...ids].sort(), DOES.map((k) => [k, w[k] === false ? undefined : w[k]]), at])).digest('hex').slice(0, 8);
const DOES = [...SELECT_ACTS, 'keepTitle', 'dropContents', 'part', 'yaw', 'gap', ...VARY_WITH], MOVES = ['by', ...ARRANGE_ACTS, 'lean', 'turn', 'shift', 'fall'];
/**
 * What `w`'s change of `ids` takes in: `under`, how many things in them go with it (a removal, a replacement), `along`, how
 * many stay in them (they ride along on a move, and are not recoloured), and its mark. A move is marked by where each of
 * them is, so the same `--by` sent twice, or from two windows, moves them once.
 */
export function changeOf(nodes, ids, w, world) {
  const takes = !!w.remove || w.replace !== undefined, held = underOf(nodes, ids), byId = new Map(nodes.map((n) => [n.id, n]));
  const at = MOVES.some((k) => w[k] !== undefined && w[k] !== false) ? [...ids].sort().map((id) => { const { parent, pose } = byId.get(id) ?? {}; return [parent, pose]; }) : null;
  return { under: takes ? held.things : 0, along: takes ? 0 : held.things, moves: at !== null, mark: markOf(takes ? [...ids, ...held.ids] : ids, w, { world, at }) };
}
/**
 * Why a change of `count` things is not made yet, or null. Many, `under` more in them counted, need the yes this gives
 * as `expect` (`<count>-<mark>`): it holds for these things and this change, not for as many others that came since. A
 * bare number in `expect` is only how many there should be, and does for a small change. `where`: words on where they stand.
 */
export function countRefusal(count, expect, { under = 0, kinds = [], mark = '', where = '' } = {}) {
  const yes = `${count}-${mark}`, bare = /^\d+$/.test(String(expect ?? '')), large = count + under > SELECT_LARGE;
  if (expect === yes || (!large && (expect === undefined || (bare && Number(expect) === count)))) return null;
  const what = `${count} thing${count === 1 ? '' : 's'}${kinds.length ? ` (${kinds.join(', ')})` : ''}${under ? `, and ${under} in ${count === 1 ? 'it' : 'them'}` : ''}${where}`;
  const also = { count, ...(under ? { in_them: under } : {}), expect: yes };
  if (expect === undefined || (bare && Number(expect) === count)) return { ...no('select.how-many', `this would change ${what}. Nothing changed yet`), ...also };
  return { ...no('select.count-changed', `${bare ? `--expect ${expect}, and it is ${what}` : `not the things, or not the change, that --expect ${expect} stands for: now it is ${what}`}. Nothing changed`), ...also };
}
/** Where `ids` stand when it is not one room, or all of it outside: ` in 2 rooms and outside: Kitchen 8, Hall 10, outside 6`.
 *  `roomOf` gives the room (or the building) a thing is in, `{ id, name }`, null outside. */
export function roomsSaid(ids, roomOf) {
  const by = new Map(), name = new Map();
  for (const id of ids) { const r = roomOf(id), k = r?.id ?? null; name.set(k, r?.name); by.set(k, (by.get(k) ?? 0) + 1); }
  if (by.size < 2) return '';
  const out = by.get(null), rooms = [...by].filter(([id]) => id !== null).sort((a, b) => b[1] - a[1]), n = rooms.length;
  return ` in ${n} room${n === 1 ? '' : 's'}${out ? ' and outside' : ''}: ${rooms.slice(0, 4).map(([id, c]) => `${nameSaid(name.get(id), id)} ${c}`).join(', ')}${n > 4 ? `, ${n - 4} more rooms` : ''}${out ? `, outside ${out}` : ''}`;
}

/**
 * Whose of `ids` are a Soul's, by id: the Soul's id its nearest mark names (its own, else what it stands in: a chair in
 * a Soul's house), and with `inside` one that holds a Soul's thing too. `owner:god`, a group and none are not a Soul's.
 */
export function soulsOf(nodes, ids, { inside = false } = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n])), kids = inside ? kidsOf(nodes) : null, out = new Map();
  const marked = (n) => { const o = n?.fields?.[F_MARKS[0]]; return o && typeof o === 'object' && o.id ? o.id : null; };
  for (const id of ids) {
    let who = null;
    for (let n = byId.get(id); n && !who; n = byId.get(n.parent)) { who = marked(n); if (!who && (n.fields?.[F_MARKS[0]] || n.fields?.[F_MARKS[1]])) break; }
    if (!who && inside) who = subtree(kids, id).map((x) => marked(byId.get(x))).find(Boolean) ?? null;
    if (who) out.set(id, who);
  }
  return out;
}

/** A thing as a person knows it: its title, else its kind, with its id and its spot (metres) to find it by. */
export function calledOf(n, spot, title) {
  const at = spot ? ` at ${[spot.x, spot.z].map((v) => Math.round(v * 100) / 100 + 0).join(', ')}` : '';
  return `${title ? saidWords(title) : plainKind(n)} (${n.id})${at}`;
}

/** The node operation `op` of `ops` is about, for a refusal that gives only its number: the node it changes; for a place
 *  in the stead of a thing (`replaceOps`), the thing taken away for it. */
export function nodeOfOp(ops, op) {
  const o = ops?.[op], before = ops?.[op - 1];
  if (o?.node !== undefined) return String(o.node);
  return o?.op === 'place' && before?.op === 'remove' ? String(before.node) : null;
}

/** The batch that removes `ids` (one under another goes with it). */
export function removeOps(nodes, ids) {
  const byId = new Map(nodes.map((n) => [n.id, n])), chosen = new Set(ids);
  const under = (n) => { for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) if (chosen.has(p.id)) return true; return false; };
  return ids.filter((id) => byId.has(id) && !under(byId.get(id))).map((id) => ({ op: 'remove', node: id }));
}

// --- souls#8147: one instruction replaces, sets or recolours everything it selects ---------------------------------

/** The most things one `select` changes (`--remove`, `--by`, `--replace`, `--set`, `--recolor`): past it, refused
 *  `select.too-many` whole, with the count. */
export const SELECT_MOST = 512;

/** Each of `ids` that is not under another of them (what is under one goes with it). */
export const topsOf = (nodes, ids) => tops(new Map(nodes.map((n) => [n.id, n])), ids);
const tops = (byId, ids) => {
  const chosen = new Set(ids);
  const under = (n) => { for (let p = byId.get(n.parent); p; p = byId.get(p.parent)) if (chosen.has(p.id)) return true; return false; };
  return [...chosen].filter((id) => byId.has(id) && !under(byId.get(id)));
};

/**
 * `select ... --replace <kind> [--keep-title]`: the batch that removes each of `ids` on `nodes` (an export of the
 * copy) and places `kind` at its pose, parent, slot and support, as one edit. `words` (the export's) gives a kept title
 * its text. A thing with no pose of its own (a shape drawn by its points) is refused `select.replace-shape`.
 * soulsimulation/soulsimulation#9921: what is in the old thing goes with it, so one that holds something is refused
 * `select.holds` unless `dropContents`; its owner and access marks go to the new one; `also`, said after `says`, names what does not.
 */
export function replaceOps(nodes, ids, kind, { keepTitle = false, dropContents = false, words = {}, entries = {} } = {}) {
  if (!kind || typeof kind !== 'string') return no('select.flag', '--replace <kind>: the kind each match becomes');
  const byId = new Map(nodes.map((n) => [n.id, n])), ops = [], held = [], lost = new Set();
  let name = 0;
  for (const id of tops(byId, ids)) {
    const n = byId.get(id);
    const shape = [F.OUTLINE, F.LINE].some((f) => Array.isArray(n.fields?.[f]) && n.fields[f].length);
    if (shape || !n.pose || n.parent === null) return no('select.replace-shape', `${id} (${String(n.kind).split('@')[0]}) is drawn by its points, not placed: narrow the selection with --kind`);
    const inIt = holdsOf(nodes, n, entries);
    if (inIt) held.push(`${id} (${plainKind(n)}) holds ${inIt}`);
    const fields = {}, had = Object.keys(n.fields ?? {}).map(Number);
    for (const f of [...(keepTitle ? [F_TITLE] : []), ...F_MARKS]) {
      const v = n.fields?.[f] === undefined ? null : batchValue(n.fields[f], { get: (x) => x }, words);
      if (v !== null) fields[f] = v;
    }
    if (had.includes(F_TITLE) && !(F_TITLE in fields)) lost.add(keepTitle ? 'titles' : 'titles (--keep-title keeps them)');
    if (had.some((f) => F_NAMES.includes(f))) lost.add('other names and uses');
    if (had.some((f) => f >= STATE_FIRST && f <= STATE_LAST)) lost.add('state');
    if (had.includes(F_TINT)) lost.add('colour');
    if (had.includes(F_SCALE)) lost.add('size');
    if (n.fields?.[F_WEATHERED]?.length) lost.add('how worn and overgrown it is');
    if (F_MARKS.some((f) => n.fields?.[f] !== undefined && !(f in fields))) lost.add('owner marks');
    ops.push({ op: 'remove', node: id }, {
      op: 'place', name: ++name, kind, in: n.parent, atUm: n.pose.at.map(um), orientation: n.pose.orientation.map(um),
      ...(n.pose.slot !== undefined ? { slot: n.pose.slot } : {}), support: supportOf(n.pose.support),
      ...(Object.keys(fields).length ? { fields } : {}),
    });
  }
  const some = (list) => `${list.slice(0, 3).join('; ')}${list.length > 3 ? `; and ${list.length - 3} more` : ''}`;
  if (held.length && !dropContents) return { ...no('select.holds', `${some(held)}. Nothing changed`), count: held.length };
  return { ops, says: `replaced ${name} with ${kind}`, also: `${held.length ? `; gone with them: ${some(held)}` : ''}${lost.size ? `; not kept: ${[...lost].join(', ')}` : ''}` };
}

const F_TITLE = 4, F_NAMES = [101, 106, 109], F_MARKS = [143, 144], STATE_FIRST = 28, STATE_LAST = 79;   // as state.mjs's
const plainKind = (n) => String(n.kind).split('@')[0];
/** What `n` holds, in words, or '': the things in it, however deep, and each stock count its entry names that is more than
 *  a new one comes with (a bookshelf is placed with its books: those are not somebody's). */
function holdsOf(nodes, n, entries) {
  const kinds = new Map(), under = new Set([n.id]);
  for (let more = true; more;) {
    more = false;
    for (const x of nodes) if (!under.has(x.id) && under.has(x.parent)) { under.add(x.id); kinds.set(plainKind(x), (kinds.get(plainKind(x)) ?? 0) + 1); more = true; }
  }
  const out = [...kinds].map(([k, c]) => `${c} ${k}`), e = entries[String(n.kind)] ?? entries[plainKind(n)];   // a kind the world defines is known by its full name
  for (const name of new Set(Object.values(e?.stock ?? {}).map((s) => s?.count))) {
    const s = e.state?.[name], has = Number(n.fields?.[s?.n] ?? 0);
    if (has > (s?.default ?? 0)) out.push(`${has} ${name}`);
  }
  return out.join(', ');
}

/** `select ... --set <field>=<v>`: each of `ids` given each field (`{ name or number: value }`) in one edit; a name
 *  is made its number by the kind's entry (`state.mjs` stateOps). */
export function setOps(ids, fields) {
  const pairs = Object.entries(fields ?? {});
  if (!pairs.length) return no('select.flag', '--set <field>=<value>: a state name or field number, and its value');
  return { ops: ids.flatMap((id) => pairs.map(([field, value]) => ({ op: 'set', node: id, field: /^\d+$/.test(field) ? Number(field) : field, value }))), says: `set ${pairs.map(([f, v]) => `${f}=${v}`).join(', ')} on ${ids.length}` };
}

/** `select ... --recolor '#rrggbb' [--part p]`: each of `ids` tinted (`recolor.mjs`), its other parts' tints kept. */
export function recolorOps(nodes, ids, colour, part = 'tint:whole') {
  if (!/^#?[0-9a-f]{6}$/i.test(String(colour ?? ''))) return no('select.flag', "--recolor '#rrggbb' [--part <part>]");
  const rgb = parseInt(String(colour).replace('#', ''), 16), byId = new Map(nodes.map((n) => [n.id, n]));
  return { ops: ids.map((id) => ({ op: 'set', node: id, field: F_TINT, value: tintRows(byId.get(id)?.fields?.[F_TINT], part, rgb) })), says: `recoloured ${ids.length} ${'#' + rgb.toString(16).padStart(6, '0')}` };
}
