// A creator's space reads (#3699 follow-on, the former `eden-god where`, `clear` and `free`), on Engine v2. By default they
// read the creator's own copy of the world (the daemon's `space` answer: every node's pose and shape), so no browser is
// needed, no world is asked and no edit is made (#5006 finding 5); `--page <url>` reads the world the page draws on this
// machine instead (the public stream, in the headless browser `shoot` uses). World metres, x east and z south, in plan.
//
//   where <x,z|name|id>                   the room and the areas it is in, and the nearest things
//   clear <x,z|name|id> --size WxD         whether a W x D footprint there is free of things and buildings, and what is in it
//   free WxD [--near <x,z|name|id>]        the nearest such footprint that is free, searched outward to FREE_M; with no
//                                          place, from where new Souls arrive; from the copy also its ground in
//                                          words (`ground-words.mjs`)
//
// What fills ground is a thing's footprint (its solids, at any height) or a building's room outline; a thing with no
// solids counts as a disc of THING_M. Areas (a plaza, a quarter) hold ground and never fill it, nor do roads and paths;
// what stands on one as its own solids (a tennis court's fences and net posts, a pitch's goals) does fill it, and so do
// the solids of what is drawn along a line (a hedge, a fence, a bridge's rails).
// Not here: `reach` (no route planner on the client).
//
// `look` with no picture (no browser here, or a page that draws nothing) answers in words from the same copy
// (`lookInWords`): what the name is, where it stands, what is in it and what is around it, with ids and metres.

import { SKY_HOURS } from './world.mjs';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { atKeeper, inWords, keeperAt, pageOf, parseShoot, playwrightIn, playwrightRoots, shoot, withWorld } from '../shoot/shoot.mjs';
import { lookKept, openSoon } from '../shoot/keeper.mjs';
import { EYES_OWN } from '../shoot/made.mjs';
import { state as setupState } from '../shoot/setup.mjs';
import { commandPrefix } from '../cli/help-text.mjs';
import { standOn } from '../brief/laid.mjs';
import { boundTo } from '../find/said-id.mjs';
import { answersTo, nameSaid } from '../soul/clean.mjs';
import { ASKED_OF, clearBeyond, groundOf, roomFor } from './open-ground.mjs';
import { ofWater } from './in-water.mjs';
import { blocking, blockingPlan, boxOf, clearOf, filled, FREE_M, freeAt, freeOf, freeSpots, inside, lies, meets, named, offLine, outsideOf, overlap, r1, rectOf, segs, THING_M, whereOf } from './plan-geometry.mjs';
import { recordOf } from './revisions.mjs';
import { pointOf } from './said.mjs';
import { stillHere, useOf } from './what-for.mjs';
import { distance, stripsOf } from './things.mjs';
import { apartOf, saidWith, sideOf, theOne, XZ } from './which-one.mjs';

export { blocking, blockingPlan, clearOf, filled, FREE_M, freeAt, freeOf, freeSpots, inside, lies, overlap, STEP_M, THING_M, whereOf } from './plan-geometry.mjs';

export const USAGE = 'where <x,z|name|id>  |  clear <x,z|name|id> --size WxD  |  free WxD [--near <x,z|name|id>] [--most <1-8>] [--within <m>]  [--page <url>]';
/** The root's field for where new Souls arrive, `[x, z]` mm on the open ground (map.mjs). */
const F_ARRIVES = 93;
/** How far around the point things are gathered, m. */
export const GATHER_M = 80;
/** The most things a words-`look` lists as in the named one. */
export const HOLDS_MOST = 24;
/** The most spots `free --most` gives, and the farthest `--within` looks, m. */
export const SPOTS_MOST = 8, WITHIN_M = 250;

const fail = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const SIZE = /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/;
const size = (t) => {
  const m = SIZE.exec(String(t ?? ''));
  if (!m || +m[1] <= 0 || +m[2] <= 0 || +m[1] > 500 || +m[2] > 500) throw fail('usage', `a size is WxD in metres, up to 500, not ${t}. ${USAGE}`);
  return [+m[1], +m[2]];
};

/** The arguments of `where`, `clear` or `free`. */
export function parseSpace(verb, args) {
  const a = [...args], take = (k) => { const i = a.indexOf(k); if (i < 0) return undefined; const v = a[i + 1]; a.splice(i, 2); return v; };
  const page = take('--page') ?? null;
  if (verb === 'where') { if (a.length !== 1) throw fail('usage', USAGE); return { verb, at: a[0], page }; }
  if (verb === 'clear') { const s = take('--size'); if (a.length !== 1) throw fail('usage', USAGE); return { verb, at: a[0], size: size(s), page }; }
  if (verb === 'free') {
    // `10 8` is `10x8`; a word beside the size is the place; with none it looks round where new Souls arrive (`runSpace`)
    const whole = (k, least, most) => { const v = take(k); if (v === undefined) return undefined; if (!/^\d+$/.test(v) || +v < least || +v > most) throw fail('usage', `${k} is a whole number from ${least} to ${most}. ${USAGE}`); return +v; };
    const most = whole('--most', 1, SPOTS_MOST), within = whole('--within', 1, WITHIN_M);
    let near = take('--near') ?? take('--at');
    const s = take('--size');
    const n = (t) => /^\d+(?:\.\d+)?$/.test(t ?? '');
    if (s !== undefined) a.unshift(s);
    if (n(a[0]) && n(a[1])) a.splice(0, 2, `${a[0]}x${a[1]}`);
    if (near === undefined && a.length === 2) [near] = a.splice(SIZE.test(a[0]) ? 1 : 0, 1);
    if (a.length !== 1) throw fail('usage', USAGE);
    return { verb, at: near ?? null, size: size(a[0]), page, ...(most ? { most } : {}), ...(within ? { within } : {}) };
  }
  throw fail('usage', USAGE);
}

/**
 * Runs in the page (serialized: it uses nothing from this module). The point `asked` names (`x,z`, or a name or id
 * the page's capture resolves), and what fills or holds ground within `reach` m of it.
 */
export function gatherSpace([asked, reach]) {
  const v = globalThis.v2, w = v.world, t = v.director.t ?? null;
  const plain = (k) => String(k).split('@')[0];
  const SKIP = new Set(['souls:place', 'eden:world', 'eden:ground', 'eden:floor', 'eden:window', 'eden:doorway']);
  const ap = (m, x, y, z) => { const e = m.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
  const at = (id) => {
    const n = w.nodes.get(id);
    if (!n) return null;
    const p = t === null ? null : w.tracks.get(id)?.at(t);
    return p ? ap(w.frame(n.parent), p[0] * 1e-6, p[1] * 1e-6, p[2] * 1e-6) : ap(w.frame(id), 0, 0, 0);
  };
  const spots = v.capture.where(), byId = new Map(spots.map((s) => [s.id, s]));
  let point = null, named = null;
  const xz = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(asked);
  if (xz) point = [+xz[1], +xz[2]];
  else {
    const spot = v.capture.aim(asked, false)?.spot;
    if (!spot) return { code: 'nothing-by-that-name' };
    const p = at(spot.id);
    if (!p) return { code: 'nothing-by-that-name' };
    point = [p[0], p[2]], named = { id: spot.id, name: spot.name };
  }
  const near = ([x, z]) => Math.hypot(x - point[0], z - point[1]) <= reach;
  const fills = [], rooms = [], areas = [], things = [];
  for (const n of w.nodes.values()) {
    const kind = plain(n.kind), s = byId.get(n.id), name = s?.name ?? kind;
    if (n.outline?.length >= 3) {
      const outline = n.outline.map(([x, z]) => [x / 1000, z / 1000]);
      (kind === 'eden:room' ? rooms : areas).push({ id: n.id, name, outline }); // few; a big area holds far points
      if (kind === 'eden:room') continue;
    }
    if (SKIP.has(kind) || kind === 'eden:room') continue;
    const p = at(n.id);
    if (!p) continue;
    if (s?.role !== 'place' && near([p[0], p[2]])) things.push({ id: n.id, name, p: [p[0], p[2]], soul: s?.role === 'soul' });
    if (s?.role === 'soul') continue;
    if (n.solids?.length && n.at === null) {
      const f = w.frame(n.id), mm = 1e-3; // a thing's own solids are as large as it is
      for (const [cx, cz, hx, hz, yaw] of n.solids) {
        const c = ap(f, cx * mm, 0, cz * mm);
        if (!near([c[0], c[2]]) && Math.hypot(hx, hz) * mm < reach) continue;
        const a = (yaw / 1000) * (Math.PI / 180), co = Math.cos(a), si = Math.sin(a);
        fills.push({ id: n.id, name, poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => {
          const x = u * hx * mm, z = k * hz * mm, q = ap(f, cx * mm + x * co + z * si, 0, cz * mm - x * si + z * co);
          return [q[0], q[2]];
        }) });
      }
    } else if (s?.role === 'thing' && near([p[0], p[2]])) fills.push({ id: n.id, name, disc: [p[0], p[2]] });
  }
  return { t, point, named, fills, rooms, areas, things };
}

// --- The creator's copy (#5006 finding 5), pure ---------------------------------------------------------------------

/** Kinds that stand for no ground of their own: the world, its ground and floors, a room's openings. */
const NOT_THINGS = new Set(['souls:place', 'eden:world', 'eden:ground', 'eden:floor', 'eden:window', 'eden:doorway', 'eden:calendar_entry']);
/** Kinds that are water, whether or not the world gives one a level (field 18). */
const WATER = /^eden:(pond|lake|river|channel|sea|angling_pool)$/;
const plainKind = (k) => String(k).split('@')[0];
const UNIT = 2 ** 30;
const qmul = ([a0, a1, a2, a3], [b0, b1, b2, b3]) => [
  a0 * b0 - a1 * b1 - a2 * b2 - a3 * b3, a0 * b1 + a1 * b0 + a2 * b3 - a3 * b2,
  a0 * b2 - a1 * b3 + a2 * b0 + a3 * b1, a0 * b3 + a1 * b2 - a2 * b1 + a3 * b0,
];
/** `v` turned by the unit quaternion `[w, x, y, z]` (replica `Quat::rotate`). */
const qrot = ([w, x, y, z], [vx, vy, vz]) => [
  (w * w + x * x - y * y - z * z) * vx + 2 * (x * y - w * z) * vy + 2 * (x * z + w * y) * vz,
  2 * (x * y + w * z) * vx + (w * w - x * x + y * y - z * z) * vy + 2 * (y * z - w * x) * vz,
  2 * (x * z - w * y) * vx + 2 * (y * z + w * x) * vy + (w * w - x * x - y * y + z * z) * vz,
];
const unit = (q) => { const n = Math.hypot(...q) || 1; return q.map((c) => c / n); };
/** A turn of `mdeg` millidegrees about +y (replica `Quat::from_yaw_mdeg`). */
const yawQ = (mdeg) => { const h = ((Number(mdeg) || 0) / 1000) * (Math.PI / 360); return [Math.cos(h), 0, Math.sin(h), 0]; };
const then = (f, p, q) => ({ p: f.p.map((c, i) => c + qrot(f.q, p)[i]), q: unit(qmul(f.q, q)) });
const ROOT = { p: [0, 0, 0], q: [1, 0, 0, 0] };

/**
 * The plan of the creator's copy: `nodes` is the daemon's `space` answer (each node's name, kind, parent, pose µm in
 * its parent, and its shape fields, mm in its own frame). Each node's frame in the world is its parent's, then its
 * slot's point and turn in the parent (field 13), then its own pose, as replica `select` composes them (`to_root`).
 */
export function copySpace(nodes) {
  const byId = new Map(nodes.map((n) => [String(n.id), n])), frames = new Map(), under = new Map();
  let waters;
  for (const n of nodes) if (n.parent != null) { const id = String(n.parent), held = under.get(id); if (held) held.push(n); else under.set(id, [n]); } // thousands stand on one ground
  const frame = (id, k = 0) => {
    if (frames.has(id)) return frames.get(id);
    const n = byId.get(id);
    if (!n || n.parent == null || k > 64) return ROOT;
    let f = frame(String(n.parent), k + 1);
    const row = n.slot !== undefined ? byId.get(String(n.parent))?.slots?.find((r) => Number(r[0]) === n.slot) : null;
    if (row) f = then(f, [row[1] / 1000, row[2] / 1000, row[3] / 1000], yawQ(row[4]));
    if (Array.isArray(n.pos)) f = then(f, n.pos.map((c) => c / 1e6), unit((n.rot ?? [UNIT, 0, 0, 0]).map((c) => c / UNIT)));
    frames.set(id, f);
    return f;
  };
  const inWorld = (id, [x, y, z]) => { const f = frame(id), q = qrot(f.q, [x, y, z]); return [f.p[0] + q[0], f.p[2] + q[2]]; };
  const outlineOf = (n) => (n.outline?.length >= 3 ? n.outline.map(([x, z]) => inWorld(String(n.id), [x / 1000, 0, z / 1000])) : null);
  const soulOf = (n) => !!n.soul || plainKind(n.kind) === 'souls:body';
  // A thing on the ground: not the world's frame, not a Soul's own record (souls:kind, a conversation), not an
  // activity, not a road or path (field 16) and not an area (field 11).
  const standing = (n) => {
    const kind = plainKind(n.kind);
    return !NOT_THINGS.has(kind) && kind !== 'eden:room' && !/_activity$/.test(kind) && (!kind.startsWith('souls:') || soulOf(n));
  };
  const thing = (n) => standing(n) && !n.outline && !n.line;
  const lineOf = (n) => (n.line?.length >= 2 ? n.line.map(([x, z]) => inWorld(String(n.id), [x / 1000, 0, z / 1000])) : null);
  /** The ground a node drawn along a line covers by its width, a rectangle a stretch, each reaching half a width past its ends. */
  const strips = (n) => stripsOf(lineOf(n) ?? [], Number(n.width ?? 0) / 1000);
  // The middle of its outline; of a hedge, a fence or a path, whose node is at the world's middle, the point halfway along it.
  const centre = (n) => {
    const o = outlineOf(n), line = o ? null : lineOf(n);
    if (line) return alongLine(line, lengthOf(line) / 2).p;
    return o ? [o.reduce((s, p) => s + p[0], 0) / o.length, o.reduce((s, p) => s + p[1], 0) / o.length] : inWorld(String(n.id), [0, 0, 0]);
  };
  /** The nodes `asked` names: by id (`.n` or `-n`), else by name or an alias (any case, `exact`), else those whose name holds the words. */
  const called = (asked) => {
    const want = String(asked).trim(), low = want.toLowerCase(), hit = byId.get(want) ?? byId.get(want.replace(/\.(\d+)$/, '-$1'));
    if (hit) return { list: [hit], exact: true };
    const one = boundTo(want, byId); // soulsimulation/soulsimulation#11396: a name said with its id is that node or none
    if (one?.wrong) throw fail('nothing-by-that-name', `nothing was sent: ${one.wrong}`);
    if (one && !one.of) return { list: [one.row], exact: true };
    const exact = nodes.filter((n) => answersTo(n, low));
    return exact.length ? { list: exact, exact: true } : { list: low ? nodes.filter((n) => String(n.name ?? '').toLowerCase().includes(low)) : [], exact: false };
  };
  const floorOf = (n) => { let up = n; for (let k = 0; up && k < 64 && plainKind(up.kind) !== 'eden:floor'; k++) up = byId.get(String(up.parent)); return up ?? null; };
  /** Whether `n` is in `place`: under it, or its middle inside the place's outline (a named area, a room). */
  const holdsIn = (place, n) => {
    for (let up = byId.get(String(n.parent)), k = 0; up && k < 64; up = byId.get(String(up.parent)), k++) if (up === place) return true;
    const ring = outlineOf(place);
    // storeys lie over each other in plan: a room holds what is on its own floor
    return !!ring && (plainKind(place.kind) !== 'eden:room' || floorOf(n) === floorOf(place)) && inside(ring, centre(n));
  };
  /** The house a thing is in, by its floor, and the side of it the thing is on; none out of doors. */
  const sideIn = (n) => {
    const up = floorOf(n), house = up && byId.get(String(up.parent)), rings = house ? (under.get(String(up.id)) ?? []).map(outlineOf).filter(Boolean).flat() : [];
    if (!rings.length) return {};
    const mid = (k) => (Math.min(...rings.map((p) => p[k])) + Math.max(...rings.map((p) => p[k]))) / 2, side = sideOf(centre(n), [mid(0), mid(1)]);
    return side ? { side } : {};
  };
  // The one a name means, said with its place or not; of several, `name-ambiguous` (which-one.mjs, soulsimulation/soulsimulation#11580).
  // The rings of open ground a named place is drawn by; none for a thing, a room or a floor.
  const ringsOf = (n) => { const ring = outlineOf(n); return /^eden:(room|floor)$/.test(plainKind(n.kind)) ? [] : ring ? [ring] : n.solids?.length ? [] : strips(n); };
  const isWay = (n) => !outlineOf(n) && !!lineOf(n);
  const find = (asked, how) => {
    try { return theOne({ called, at: centre, holds: holdsIn, rings: ringsOf, way: isWay }, asked, how); } catch (e) {
      if (e.some) e.some = e.some.map((r) => ({ ...r, ...sideIn(byId.get(r.id)) }));
      throw e;
    }
  };
  return {
    find,
    /** For a word nothing is called by (`offered`, which-one.mjs): the nodes, where each is, and a list with those that draw one place as one. */
    nodes: () => nodes, at: centre, apart: (list) => apartOf({ at: centre, rings: ringsOf, way: isWay }, list),
    /** The room `[x, z]` m lies in, on the lowest storey that has one there; null in the open. */
    roomAt(p) {
      const in_ = nodes.filter((n) => plainKind(n.kind) === 'eden:room' && n.outline?.length >= 3 && inside(outlineOf(n), p)).map((n) => String(n.id));
      return in_.sort((a, b) => frame(a).p[1] - frame(b).p[1])[0] ?? null;
    },
    /** One more thing on this plan, as `nodes` hold them: what is chosen next keeps clear of it. */
    add(n) { nodes.push(n); byId.set(String(n.id), n); under.set(String(n.parent), [...(under.get(String(n.parent)) ?? []), n]); },
    /**
     * A node's plan (souls#6463): its kind and parent, its frame's turn about +y (radians; +z points to [sin, cos]),
     * the centre and half sizes of its solids along its own x and z (m; a thing with none is THING_M square), and its
     * line and outline in the world; `off`, how far its solids reach from its line (m; 0 with none); `reach`, how far they reach
     * from its own middle point to either side along its x and z (m); `drawn`, the rings a named place or a path is drawn by. Null for no such node.
     */
    planOf(id) {
      const n = byId.get(String(id));
      if (!n) return null;
      const f = frame(String(n.id)), mm = 1e-3; // its own solids are as large as it is
      const outline = outlineOf(n), line = lineOf(n);
      let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity], off = 0;
      for (const [cx, cz, hx, hz, y] of n.solids ?? []) {
        const a = ((Number(y) || 0) / 1000) * (Math.PI / 180), co = Math.cos(a), si = Math.sin(a);
        for (const [u, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const x = cx * mm + u * hx * mm * co + k * hz * mm * si, z = cz * mm - u * hx * mm * si + k * hz * mm * co;
          lo = [Math.min(lo[0], x), Math.min(lo[1], z)], hi = [Math.max(hi[0], x), Math.max(hi[1], z)];
          if (line) off = Math.max(off, offLine(line, inWorld(String(n.id), [x, 0, z])));
        }
      }
      const solid = Number.isFinite(lo[0]);
      const mid = solid ? [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2] : [0, 0], half = solid ? [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2] : [THING_M / 2, THING_M / 2];
      return {
        id: String(n.id), name: n.name, kind: plainKind(n.kind), parent: n.parent == null ? null : String(n.parent), yaw: 2 * Math.atan2(f.q[2], f.q[0]),
        centre: (outline || line) && !solid ? centre(n) : inWorld(String(n.id), [mid[0], 0, mid[1]]), drawn: solid ? [] : ringsOf(n),
        half, size: (n.scale ?? 1_000_000) / 1_000_000, reach: line ? half : half.map((h, i) => Math.abs(mid[i]) + h), solid, outline, line, off, soul: soulOf(n),
      };
    },
    /** The middle of a place as births take it (soulsimulation's `replica::arrival::middle`): of the box round its outline, or its
     *  line, in its own frame; [x, z] m in the world, or null for no such node or one with neither. */
    middleOf(id) {
      const n = byId.get(String(id)), ring = n?.outline ?? n?.line;
      if (!ring?.length) return null;
      const [x, z] = [0, 1].map((k) => { const v = ring.map((p) => p[k]); return (Math.min(...v) + Math.max(...v)) / 2000; });
      return inWorld(String(n.id), [x, 0, z]);
    },
    /** A point of its kind's record (mm, at the size of `id`) on the world's plan: [x, z] m. */
    pointOf(id, [x, y, z]) {
      const n = byId.get(String(id)), mm = 1e-3 * ((n?.scale ?? 1_000_000) / 1_000_000);
      return inWorld(String(id), [x * mm, y * mm, z * mm]);
    },
    /** The nearest of `kind` (a plain name) at or above `id`: its id, or null. */
    aboveOf(id, kind) {
      for (let n = byId.get(String(id)), k = 0; n && k < 64; n = byId.get(String(n.parent)), k++) if (plainKind(n.kind) === kind) return String(n.id);
      return null;
    },
    /** What is kept free on the storey `floor`, as `furnish` keeps it, in the plan: before and behind each doorway, round the foot
     *  and the head of each stair that starts or ends there, and its flight. */
    waysOf(floor) {
      const at = byId.get(String(floor)), building = at?.parent, out = [];
      if (building == null) return out;
      const keep = (n, what, [x, z], turn, w, d) => {
        const co = Math.cos(turn), si = Math.sin(turn);
        out.push({ id: String(n.id), name: `${what} of ${n.name ?? n.id}`, poly: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, k]) => this.pointOf(building, [x + u * co + k * si, 0, z - u * si + k * co])) });
      };
      for (const n of nodes) if (String(n.parent) === String(floor)) for (const [x, z, yaw, width] of n.doors ?? []) keep(n, 'a doorway', [x, z], (yaw / 1000) * (Math.PI / 180), width / 2, DOOR_KEEP_M * 1000);
      for (const n of under.get(String(building)) ?? []) {
        for (const [to, width, path] of n.stairs ?? []) {
          const up = n !== at;
          if (up && (at.level === undefined || to !== at.level)) continue;
          keep(n, 'the stairs', path.at(up ? -1 : 0), 0, STAIR_KEEP_M * 1000, STAIR_KEEP_M * 1000);
          path.slice(1).forEach((b, i) => { const a = path[i], v = [b[0] - a[0], b[1] - a[1]]; keep(n, 'the stairs', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], Math.atan2(v[0], v[1]), width / 2, Math.hypot(...v) / 2); });
        }
      }
      return out;
    },
    /** Where the ways of the storey `floor` end, in the plan, m: `[a, b]`, a doorway's end on either side of it, or a stair's foot or head. */
    endsOf(floor) {
      const at = byId.get(String(floor)), building = at?.parent, out = [];
      if (building == null) return out;
      const point = ([x, z]) => this.pointOf(building, [x, 0, z]);
      for (const n of nodes) if (String(n.parent) === String(floor)) for (const [x, z, yaw, width] of n.doors ?? []) {
        const turn = (yaw / 1000) * (Math.PI / 180), co = Math.cos(turn), si = Math.sin(turn), w = Math.max(width / 2 - WALK_CLEAR_M * 1000, 0);
        for (const k of [-DOOR_END_M * 1000, DOOR_END_M * 1000]) out.push([-w, w].map((u) => point([x + u * co + k * si, z - u * si + k * co])));
      }
      for (const n of under.get(String(building)) ?? []) for (const [to, , path] of n.stairs ?? []) if (n === at || (at.level !== undefined && to === at.level)) { const e = point(path.at(n === at ? 0 : -1)); out.push([e, e]); }
      return out;
    },
    /** The things drawn over an outline (a court, a pitch, a garden plot) within `reach` m of `[x, z]`: `[{ id, name }]`.
     *  Their nodes stand at the world's middle, so `gather` gives them as areas, not among its things. */
    outlinedNear([x, z], reach) {
      return nodes.filter((n) => {
        if (!n.outline || n.line || /:(room|place)$/.test(plainKind(n.kind))) return false;
        const o = outlineOf(n);
        if (!o) return false;
        const gap = (k, v) => Math.max(Math.min(...o.map((p) => p[k])) - v, v - Math.max(...o.map((p) => p[k])), 0);
        return Math.hypot(gap(0, x), gap(1, z)) <= reach;
      }).map((n) => ({ id: String(n.id), name: n.name }));
    },
    /** Where a Soul stands for `st` (`standsOf`) of thing `id`, on the world's plan: [x, z] m. On a thing drawn over an
     *  outline, the point is there (`../brief/laid.mjs`), not round its node. */
    standAt(id, entry, st) {
      const n = byId.get(String(id)), on = n?.outline ? standOn({ pos: n.pos, fields: new Map([[11, n.outline]]) }, entry, st.at_mm, st.slots.length > 0) : null;
      return on ? inWorld(String(id), on.map((c) => c / 1e6)) : this.pointOf(id, st.at_mm);
    },
    /** A point of the world's plan ([x, z] m) in `id`'s own frame, mm: [x, z]. */
    toLocal(id, [x, z]) {
      const f = frame(String(id)), [w, a, b, c] = f.q, v = qrot([w, -a, -b, -c], [x - f.p[0], 0, z - f.p[2]]);
      return [Math.round(v[0] * 1000), Math.round(v[2] * 1000)];
    },
    /** The plan of a node of `kind` (a plain name) that has solids: what a thing of that kind covers. */
    sampleOf(kind) {
      const want = plainKind(kind), those = nodes.filter((m) => m.solids?.length && [plainKind(m.kind), plainKind(m.kind).split(':')[1]].includes(want)), n = those.find((m) => (m.scale ?? 1_000_000) === 1_000_000) ?? those[0];
      return n ? this.planOf(n.id) : null;
    },
    /** The ids under `id`, at any depth. */
    within(id) {
      const out = new Set();
      for (const todo = [String(id)]; todo.length;) for (const c of under.get(todo.pop()) ?? []) { out.add(String(c.id)); todo.push(String(c.id)); }
      return out;
    },
    /** The point `asked` names and what fills or holds ground within `reach` m of it: `gatherSpace`'s answer. */
    gather(asked, reach) {
      let point = null, named = null;
      const xz = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(asked);
      if (xz) point = [+xz[1], +xz[2]];
      else {
        const n = find(asked);
        if (!n) return { code: 'nothing-by-that-name' };
        point = centre(n), named = { id: n.id, name: n.name, kind: n.kind, floor: floorOf(n)?.id ?? null };
      }
      const near = ([x, z]) => Math.hypot(x - point[0], z - point[1]) <= reach;
      const fills = [], rooms = [], areas = [], things = [];
      for (const n of nodes) {
        const id = String(n.id), kind = plainKind(n.kind), outline = outlineOf(n);
        if (outline) (kind === 'eden:room' ? rooms : areas).push({ id, name: n.name, outline, kind, ...(kind === 'eden:room' ? { floor: floorOf(n)?.id ?? null, y: frame(id).p[1] } : {}) });
        // A thing drawn over an outline (a court, a pitch, an orchard) fills the ground its solids stand on, no more: the
        // rest of its outline is free, and its node, at the world's middle, is no place. `over` marks them, for they
        // count also when the thing itself is asked about, whose ground that is.
        // What is drawn along a line (a hedge, a fence, a bridge's rails) fills ground the same way; asked about by name it
        // is set aside, as any other thing is. A road or a path has no solids and fills none.
        const drawn = (outline || n.line) && standing(n) && !!n.solids?.length, over = drawn && !n.line;
        if (!thing(n) && !drawn) continue;
        const p = inWorld(id, [0, 0, 0]), soul = soulOf(n);
        if (!drawn && near(p)) things.push({ id, name: n.name, p, ...(soul ? { soul: true } : {}) });
        if (soul) continue;
        if (n.solids?.length) {
          const mm = 1e-3;
          for (const [cx, cz, hx, hz, yaw] of n.solids) {
            const c = inWorld(id, [cx * mm, 0, cz * mm]);
            if (!near(c) && Math.hypot(hx, hz) * mm < reach) continue;
            const a = ((Number(yaw) || 0) / 1000) * (Math.PI / 180), co = Math.cos(a), si = Math.sin(a);
            fills.push({ id, name: n.name, ...(over ? { over } : {}), poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => {
              const x = u * hx * mm, z = k * hz * mm;
              return inWorld(id, [cx * mm + x * co + z * si, 0, cz * mm - x * si + z * co]);
            }) });
          }
        } else if (near(p)) fills.push({ id, name: n.name, disc: p });
      }
      return { t: null, point, named, fills, rooms, areas, things };
    },
    /** The waters on the plan, `[{ id, name, water, poly }]`, as `gather`'s `fills`: a pond by its outline, a river by its line
     *  and width. They are no fills of their own accord: a duck is put on a pond, and a bridge goes over a river. */
    waters() {
      return waters ??= nodes.filter((n) => n.water || WATER.test(plainKind(n.kind))).flatMap((n) => {
        const one = (poly) => ({ id: String(n.id), name: n.name, water: true, poly }), ring = outlineOf(n);
        return [...(ring ? [one(ring)] : []), ...strips(n).map(one)];
      });
    },
    /** The woods and meadows whose plants a page scatters over an outline, `[{ id, name, poly, plants: { density, apart } }]`. */
    woods: () => nodes.filter((n) => n.plants && n.outline).map((n) => ({ id: String(n.id), name: n.name, poly: outlineOf(n), plants: n.plants })),
    /** What is walked or driven along on the open ground, the same way: a path, a road, a track, by its line and width, `ends` the two points it runs between (it is drawn `half` its width, m, past them). A named
     *  place drawn along a line is only a name (of a path, or of hills 100 m wide), and the ground under it is as free as any. */
    ways: () => nodes.filter((n) => n.line && !n.solids?.length && !n.water && !WATER.test(plainKind(n.kind)) && !/:place$/.test(plainKind(n.kind))).flatMap((n) => { const line = lineOf(n) ?? [], ends = [line[0], line.at(-1)]; return strips(n).map((poly) => ({ id: String(n.id), name: n.name, poly, ends, half: Number(n.width ?? 0) / 2000 })); }),
    /** The ground kept free before and behind each doorway, as `waysOf` keeps it, on every storey a Soul walks into from the ground. */
    doorways: () => nodes.flatMap((n) => {
      const floor = n.doors?.length ? byId.get(String(n.parent)) : null, building = floor?.parent;
      if (building == null || (floor.level ?? 0) !== 0) return [];
      const of = byId.get(String(building));
      return n.doors.map(([x, z, yaw, width]) => {
        const a = (yaw / 1000) * (Math.PI / 180), co = Math.cos(a), si = Math.sin(a), w = width / 2, d = DOOR_KEEP_M * 1000;
        return { id: String(building), name: of?.name, poly: [[-w, -d], [w, -d], [w, d], [-w, d]].map(([u, k]) => inWorld(String(building), [(x + u * co + k * si) / 1000, 0, (z - u * si + k * co) / 1000])) };
      });
    }),
    /** What is in `id` (at any depth, through floors and rooms), nearest its centre first: the first `most`. */
    holds(id, most = HOLDS_MOST) {
      const from = centre(byId.get(String(id))), out = [];
      for (const todo = [String(id)]; todo.length;) {
        for (const c of under.get(todo.pop()) ?? []) {
          todo.push(String(c.id));
          if (!thing(c) && plainKind(c.kind) !== 'eden:room') continue;
          const p = centre(c), up = byId.get(String(c.parent));
          out.push({ id: c.id, name: c.name, kind: plainKind(c.kind), at: p.map(r1), distance: r1(Math.hypot(p[0] - from[0], p[1] - from[1])), ...(String(c.parent) !== String(id) ? { in: up.name } : {}), ...(soulOf(c) ? { soul: true } : {}) });
        }
      }
      out.sort((a, b) => a.distance - b.distance || String(a.name).localeCompare(String(b.name)));
      return { shown: out.slice(0, most), ...(out.length > most ? { more: out.length - most } : {}) };
    },
  };
}

// --- soulsimulation/soulsimulation#8271: `free` asks the world ------------------------------------------------------
// The plan holds a thing's own boxes (a table's legs), not the top they hold up, and none of the world's other rules
// (build safety, the ground's edge). So each spot free on the plan is asked of the world as a check-only edit: a box
// of the footprint's size, PROBE_MM tall, placed there; the world judges it with every rule an edit meets and writes
// nothing. The first spot it would take is given; a spot it refuses is passed over, by name. The box is as tall as a
// Soul: the world counts a thing through a table's top, not one wholly under it, and free ground has no top over it.

/** At most this many spots are asked of the world; the box asked about is this tall, mm. */
export const PROBE_MOST = 12, PROBE_MM = 2000;
/** Refusals that say the spot is taken, so the next is asked; any other ends the asking (the spot is then the plan's). */
export const SPOT_TAKEN = new Set(['edit.overlaps-thing', 'edit.off-ground', 'place.off-the-ground', 'edit.would-bury', 'edit.would-cut-off', 'edit.arrival-cut-off', 'edit.in-use', 'edit.outside-claim', 'edit.claimed', 'edit.free-place-blocked', 'edit.place-in-passage']);

/** The check-only batch for a W x D box standing on the ground `ground` at `[x, z]` m: its kind defined in the batch. */
export function probeOps(ground, [x, z], [w, d]) {
  const half = [w, d].map((v) => Math.max(25, Math.round((v * 1000) / 2)));
  const entry = {
    format: 'souls-entry/1', kind: 'kit:free_probe', owner: 'thing',
    geometry: { bounds_mm: [half[0] * 2, PROBE_MM, half[1] * 2], solids_mm: [[0, 0, half[0], half[1], 0, 0, PROBE_MM]] },
    motion: { how: 'fixed' },
  };
  return [{ op: 'define', name: 1, entry }, { op: 'place', name: 2, kind: { defined: 1 }, in: String(ground), at: [Math.round(x * 1000), 0, Math.round(z * 1000)], on_ground: true }];
}

/**
 * The spots `free` asks about, nearest first. The plan leaves Souls out, as they move on, but the world takes nothing on
 * one that stands there now (`edit.would-bury`), and a large footprint a metre further is on the same Soul: one near the
 * point used up every question. So spots clear of the Souls the copy has come first (`souls`: who stands in a spot). And
 * each refusal (`passed`) widens the step from the refused ones, by a twelfth of the footprint, so that what the plan
 * does not know is walked round as well. Only when none of those is left come the ones between, then those on a Soul.
 * Each time the clear ground comes first, then the less there is of paths, water and trees (`rank`, `open-ground.mjs`), each
 * rank with questions of its own (ASKED_OF), which a clearer spot found later may use too.
 */
function* spotsToAsk(all, sz, passed, souls, rank) {
  const given = new Set(), close = (p) => passed.some((o) => [0, 1].every((i) => Math.abs(o.at[i] - p[i]) < (sz[i] * passed.length) / PROBE_MOST));
  for (const [wide, on] of [[true, false], [false, false], [false, true]]) for (const [worst, most] of ASKED_OF.entries()) {
    let asked = 0;
    for (const s of all()) {
      if (given.has(s.p.join()) || (wide && close(s.p)) || (!on && souls(s.p).length) || rank(s.p) > worst) continue;
      given.add(s.p.join());
      yield s;
      if (++asked >= most) break;
    }
  }
}

/** Why no more spots: the asking ended, or there is no more room. */
const refusedAll = (passed, within) => (passed.length >= PROBE_MOST ? `the world refused ${PROBE_MOST} spots, and no more were asked about: try from another place, or a smaller size` : `no more room for it within ${within} m`);

/** `free` on the copy, each spot asked of the world (`ask`, the daemon) until it would take one; `laid`, the paths, waters and
 *  woods of the plan. `across` names what the spot stands on, `nearer` a free one that was passed over for that. */
export async function freeAsked(input, sz, nodes, ask, most = FREE_M, laid = {}) {
  const near = input.point.map(r1), ground = nodes.find((n) => /:ground$/.test(String(n.kind ?? '').split('@')[0]));
  const passed = [], bodies = input.things.filter((t) => t.soul), souls = (p) => bodies.filter((t) => [0, 1].every((i) => Math.abs(t.p[i] - p[i]) < sz[i] / 2 + WALK_CLEAR_M));
  // the free spots of the plan, looked for once and gone through again for each kind of ground
  const plain = freeSpots(input, sz, most), found = [], all = function* () { for (let i = 0; ; i++) { if (i === found.length) { const n = plain.next(); if (n.done) return; found.push(n.value); } yield found[i]; } };
  const g = groundOf(laid, sz), spots = spotsToAsk(all, sz, passed, souls, g.rank), first = spots.next().value, nearest = found[0];
  // who the spot given makes room for: they stand where a nearer one would be
  const kept = nearest && nearest.p.join() !== first.p.join() && souls(nearest.p).length ? { kept_clear_of: souls(nearest.p).map((t) => t.name ?? t.id) } : {};
  const on = (s) => {
    const over = found.find((o) => o.d < s.d && g.rank(o.p) > g.rank(s.p) && !souls(o.p).length && !passed.some((x) => x.at.join() === o.p.join())), across = g.across(s.p);
    return { ...(across ? { across } : {}), ...(over ? { nearer: { at: over.p, distance: r1(over.d), across: g.across(over.p) } } : {}) };
  };
  const plan = { ...freeAt(input, sz, most, first), ...(first ? on(first) : {}), ...kept };
  if (!ground || !plan.at) return { ...plan, world: 'unasked', ...(ground ? {} : { why: 'this world has no open ground' }) };
  for (let s = first; s; s = spots.next().value) {
    if (passed.length >= PROBE_MOST) break;
    const a = await ask({ op: 'edit', check: true, ops: probeOps(ground.id, s.p, sz) });
    if (a.ok !== false) return { near, size: sz, at: s.p, distance: r1(s.d), world: 'takes', ...on(s), ...kept, ...(passed.length ? { passed } : {}) };
    if (!SPOT_TAKEN.has(a.code)) return { ...plan, world: 'unasked', why: a.code, ...(a.detail ? { detail: a.detail } : {}), ...(passed.length ? { passed } : {}) };
    passed.push({ at: s.p, code: a.code });
  }
  return { near, size: sz, at: null, within: most, world: 'refuses', ...kept, note: refusedAll(passed, most), passed };
}

/**
 * `free --most n` (soulsimulation/soulsimulation#11484): up to `n` spots the world takes, nearest first, no two in each
 * other's ground, each with the areas it lies in and their kinds (a woodland, a lake's shore). Somebody who wants a
 * place with a view, or none under trees, chooses from one answer: one agent asked for 140 spots one by one, 200 s.
 * So the first ones each lie in other areas than those before them, and all stand a quarter of `within` apart: five side
 * by side in one wood are one place. Where there are no more of those, the rest are the nearest.
 */
export async function freeMany(input, sz, nodes, ask, { most, within = FREE_M }) {
  const near = input.point.map(r1), ground = nodes.find((n) => /:ground$/.test(String(n.kind ?? '').split('@')[0]));
  if (!ground) return { near, size: sz, spots: [], world: 'unasked', why: 'this world has no open ground' };
  const spots = [], passed = [], apart = (p, q) => Math.abs(p[0] - q[0]) >= sz[0] || Math.abs(p[1] - q[1]) >= sz[1];
  const inOf = (p) => { const rect = rectOf(p, sz); return input.areas.filter((x) => overlap(rect, x.outline)); }, keyOf = (l) => l.map((x) => x.id).sort().join(), seen = new Set();
  let why;
  search: for (const [gap, other] of [[within / 4, true], [within / 4, false], [0, false]]) {
    for (const s of freeSpots(input, sz, within)) {
      if (spots.length >= most || passed.length >= PROBE_MOST) break search;
      if (![...spots, ...passed].every((o) => apart(o.at, s.p)) || spots.some((o) => Math.hypot(o.at[0] - s.p[0], o.at[1] - s.p[1]) < gap)) continue;
      const areas = inOf(s.p), key = keyOf(areas);
      if (other && seen.has(key)) continue;
      const a = await ask({ op: 'edit', check: true, ops: probeOps(ground.id, s.p, sz) });
      if (a.ok === false && !SPOT_TAKEN.has(a.code)) { why = a.code; break search; }
      if (a.ok === false) { passed.push({ at: s.p, code: a.code }); continue; }
      seen.add(key);
      spots.push({ at: s.p, distance: r1(s.d), areas: areas.map((x) => ({ name: x.name, kind: x.kind })) });
    }
  }
  spots.sort((a, b) => a.distance - b.distance);
  // Fewer than asked for: whether there is no more room, or the asking ended.
  const note = spots.length >= most || why ? null : refusedAll(passed, within);
  return { near, size: sz, within, spots, world: why ? 'unasked' : spots.length ? 'takes' : passed.length ? 'refuses' : 'unasked', ...(why ? { why } : {}), ...(note ? { note } : {}), ...(passed.length ? { passed } : {}) };
}

// --- Place by relation (souls#6463), pure ---------------------------------------------------------------------------
// `place` and `move` with --near, --inside, --against, --along or --between: the spot is chosen here, on the creator's
// copy (`copySpace` of the daemon's `space` answer), and goes as an ordinary edit, which the world still accepts or
// refuses with its own reason (BUILDSAFE, support). Metres in the world's plan here; an op's `at` is mm in its parent.

/** `--near`'s reach by default, m; the gap a thing keeps from what it stands by, m; the search's step, m; how far a
 *  seat looks for a thing with a top to face, m. */
export const NEAR_M = 1.5, TOUCH_M = 0.05, SEARCH_M = 0.25, TOP_M = 1.5;
/** How finely the ground between a thing and a spot beside it is looked at for a fence or a wall, m. */
const SEE_M = 0.05, NO_ROOMS = [];
/** Kept free before and behind a doorway, and round the foot and the head of a stair, m (`furnish.mjs`). */
export const DOOR_KEEP_M = 0.8, STAIR_KEEP_M = 0.9;
/** The world's walking clearance, m: a body's radius and the margin a walk keeps (`sim::ground` HUMAN_RADIUS 280 mm
 *  and MARGIN 60 mm, as `view/ways.mjs` reads them); the world publishes no fact of its own for it. */
export const WALK_CLEAR_M = 0.34;
/** How far round a stand point nothing placed stands, m: room for the body there and for one walking up to it. */
export const STAND_KEEP_M = 2 * WALK_CLEAR_M;
/** Nobody stops within PASSAGE_M of a doorway's end, which lies DOOR_END_M before its line, or of a stair's (the engine's `sim::spots`
 *  CLEAR and `sim::ground` PASSAGE_REACH): the world moves a place to stand from there to the nearest floor within MOVED_MOST_M. */
const PASSAGE_M = 0.7, DOOR_END_M = WALK_CLEAR_M + 0.15, MOVED_MOST_M = 1.2;
/** The relations chosen here. */
export const SOLVED = ['near', 'inside', 'against', 'along', 'between'];

/** A kind's describe row and its entry, by the name a creator writes (full, `ns:name` or bare); of a creator's own kind defined
 *  more than once, the revision that name means (`recordOf`; the daemon's `entries` have the newest under the plain name). */
export const kindFacts = (name, kinds = {}, entries = {}) => ({ row: recordOf(kinds, name), entry: recordOf(entries, name) });
const slotsOf = (k) => [...Object.values(k.row?.slots ?? {}), ...Object.values(k.entry?.slots ?? {})];
/** A kind with a seat: a slot a body takes, or one with a posture. */
export const hasSeat = (k) => slotsOf(k).some((s) => s?.admits === 'body' || !!s?.posture);
/** A kind with a top: a slot a thing takes, or a point named top. */
export const hasTop = (k) => slotsOf(k).some((s) => s && s.admits !== 'body' && !s.posture) || !!k.entry?.points?.top;

const axesOf = (yaw) => ({ x: [Math.cos(yaw), -Math.sin(yaw)], z: [Math.sin(yaw), Math.cos(yaw)] });
/** How far a box of `half` (m along its own x and z) turned by `yaw` reaches along the unit direction `u`. */
export const reachAlong = (half, yaw, u) => { const a = axesOf(yaw); return half[0] * Math.abs(u[0] * a.x[0] + u[1] * a.x[1]) + half[1] * Math.abs(u[0] * a.z[0] + u[1] * a.z[1]); };
/** The corners of a thing of `half` at `p`, turned by `yaw`: what it covers, not the box round it (which, turned, reaches through the wall it stands at). */
export const planAt = (p, half, yaw) => { const a = axesOf(yaw); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, k]) => step(step(p, a.x, u * half[0]), a.z, k * half[1])); };
/** The plan size, m, of the box round a thing of `half` turned by `yaw` (`free` takes it). */
const sizeOf = (half, yaw) => [2 * reachAlong(half, yaw, [1, 0]), 2 * reachAlong(half, yaw, [0, 1])];
const toward = (d) => Math.atan2(d[0], d[1]);
/** The compass points `--facing` and `--dir` take, as [x, z] in the frame of the thing's parent; north is -z. */
export const COMPASS = { n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0], nw: [-1, -1] };
const step = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];
const neg = (u) => [-u[0], -u[1]];
/** The point `s` m along a line of points, and the unit normal to its left there. */
export function alongLine(line, s) {
  for (let i = 1, left = s; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= L + 1e-9 || i === line.length - 1) { const u = L ? [(b[0] - a[0]) / L, (b[1] - a[1]) / L] : [1, 0]; return { p: step(a, u, Math.min(left, L)), n: [-u[1], u[0]] }; }
    left -= L;
  }
  return { p: line[0], n: [0, 1] };
}

/** From the line of a `planOf` to its edge, m: half its width, or as far as its own solids reach (a hedge, a fence). */
export const edgeOf = (o) => Math.max(o.outline ? Math.hypot(o.outline[0][0] - o.line[0][0], o.outline[0][1] - o.line[0][1]) : 0, o.off);
export const lengthOf = (line) => line.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - line[i][0], b[1] - line[i][1]), 0);

/**
 * The spots a relation (`rel`: `{ near, dist, inside, against, along, count, step, between: [a, b], facing }`) picks
 * for a thing placed (`what`: `{ kind }`) or moved (`{ node }`) on `space` (a `copySpace`), with describe's `kinds`, the
 * home's kind `entries` and the open ground's id: `[{ in, of, at: [x, z] m in the plan, yaw }]`, one, or `count` for
 * `--along` (with `rel.fewer`, called with those that have none, `[{ n, at, why }]`, the ones that are free). `yaw` is radians, or null for none chosen (a thing moved keeps its own); a `--facing` is that turn, and the spot is free for
 * the thing as it is turned. No
 * free spot is `place.no-room`, with the nearest free spot (plan metres) the finder saw, or in a room that room's name.
 * Beside a thing in a room is in that room, on its floor; `into` says that a thing moved goes there from another parent.
 *
 * soulsimulation#8526: no spot chosen stands within STAND_KEEP_M of a stand point of a thing there (`standsOf`, read
 * from its kind's entry), so every seat stays reachable. Free spots only on stand points are `place.blocks-stand`,
 * naming each seat or place the nearest would block (`blocks`). `may(p, size)`: a caller's own word on a spot.
 *
 * Facing, unless `--facing` is given: `--against` faces the other when the kind has a seat, else turns its back to it, and its
 * back to a room's wall (`--against <room>`);
 * `--between` faces across the gap; otherwise a kind with a seat faces the nearest thing with a top within TOP_M, and
 * anything else keeps yaw 0.
 */
export function relationSpots(rel, what, world) {
  try { return spotsOn(rel, what, world, true); } catch (e) {
    if (e.code !== 'place.no-room') throw e;
    // soulsimulation#8526: free spots there are, but each stands where a Soul stands to use a thing: refused, by name
    let spots;
    try { spots = spotsOn(rel, what, world, false); } catch { throw e; }
    const blocks = spots.flatMap((s) => s.blocks ?? []);
    throw fail('place.blocks-stand', `${e.message} clear of where Souls stand to use things: the nearest free spot stands where a Soul stands for ${[...new Set(blocks.map(standWords))].join(', ')}; nothing was placed`, { nearest: e.nearest, blocks });
  }
}
/** A stand kept clear, in words: the thing, and the seat or place it is the way to. */
const standWords = (b) => `${b.name ? `${nameSaid(b.name)} (${b.id})` : b.id}'s ${b.stand.slots.length ? b.stand.slots.join(' and ') : b.stand.point}`;

/**
 * soulsimulation#8526: where Souls stand to use a thing of a kind, from its entry: each point of role `stand` (a seat's
 * `stand` names one), and each body slot's own point when it names none. `[{ point, at_mm, slots }]`, mm in its frame.
 */
export function standsOf(entry) {
  const slots = Object.entries(entry?.slots ?? {}), out = [];
  for (const [point, p] of Object.entries(entry?.points ?? {})) {
    if (p?.role !== 'stand' || !Array.isArray(p.at_mm)) continue;
    out.push({ point, at_mm: p.at_mm.map(Number), slots: slots.filter(([, s]) => s?.stand === point).map(([k]) => k) });
  }
  for (const [k, s] of slots) if (s?.admits === 'body' && typeof s.stand !== 'string' && Array.isArray(s.at_mm)) out.push({ point: k, at_mm: s.at_mm.map(Number), slots: [k] });
  return out;
}

/** The ground kept clear round a stand at `at`, as a fill of thing `id`. */
const keptRound = (id, name, stand, at) => { const [x, z] = at, k = STAND_KEEP_M; return { id, name, stand, at, poly: [[x - k, z - k], [x + k, z - k], [x + k, z + k], [x - k, z + k]] }; };
/**
 * Where the world has a Soul stand for a stand at `at` that lies where nobody stops, by one of `ends` (`endsOf`): the nearest point off
 * them, in the room `outline`, clear of `fills`, or null: it stays where it is, or there is none within MOVED_MOST_M.
 */
export function movedStand(at, { ends, outline, fills }) {
  const near = ends.filter((e) => offLine(e, at) < PASSAGE_M + MOVED_MOST_M), passage = (p) => near.some((e) => offLine(e, p) < PASSAGE_M);
  if (!passage(at)) return null;
  const input = { fills, rooms: NO_ROOMS, named: null }, size = [2 * WALK_CLEAR_M, 2 * WALK_CLEAR_M];
  for (let r = 0.1; r <= MOVED_MOST_M + 1e-9; r += 0.1) for (let i = 0; i < 32; i++) {
    const p = [at[0] + r * Math.cos((i * Math.PI) / 16), at[1] + r * Math.sin((i * Math.PI) / 16)];
    if (!passage(p) && inside(outline, p) && offLine([...outline, outline[0]], p) >= WALK_CLEAR_M && !blocking(input, p, size).length) return p;
  }
  return null;
}

function spotsOn(rel, what, { space, kinds = {}, entries = {}, ground = null, may = () => true }, keep) {
  // a point in the world stands for a thing without a size, in the room it lies in, else on the open ground (#11607)
  const spotAt = (p) => { const room = space.roomAt([p.x, p.z]); return { id: `${p.x},${p.z}`, kind: 'point', parent: room ?? ground, spot: true, centre: [p.x, p.z], half: [0, 0], yaw: 0, outline: null }; };
  const known = (id) => { const p = pointOf(id); if (p) return spotAt(p); const n = space.find(String(id)); if (!n) throw fail('relation-unknown', `no ${id} here`, { asked: String(id), lost: String(id) }); return space.planOf(n.id); };
  const self = what.node !== undefined ? known(what.node) : null;
  // each kind looked up once: a town has hundreds of things round a spot, and the home hundreds of entries
  const seen = new Map(), factsOf = (kind) => { if (!seen.has(kind)) seen.set(kind, kindFacts(kind, kinds, entries)); return seen.get(kind); };
  const facts = factsOf(self ? self.kind : what.kind), bounds = facts.entry?.geometry?.bounds_mm;
  const made = Array.isArray(bounds) ? [0, 2].map((k) => (bounds[k] / 2000) * (self?.size ?? 1)) : null, own = self ? (made && !self.solid ? made : self.reach.map((v, i) => Math.max(v, made?.[i] ?? 0))) : made ?? space.sampleOf(what.kind)?.half ?? [THING_M / 2, THING_M / 2];
  /** Its half sizes at a spot `at` (`{ in, into }`). A record can hold less than is drawn (an armchair's: its back only, 0.3 m behind its middle), so one moved is as
   *  large as its record or its kind's entry says, whichever reaches further; one that goes into another parent is placed there anew, as its entry says. */
  let half = own;
  const sized = (at) => { half = self && made && at.into && String(at.in) !== String(self.parent) ? made : own; return at; };
  const seat = hasSeat(facts), given = rel.facing !== undefined;
  const moving = self ? new Set([self.id, ...space.within(self.id)]) : new Set();
  // soulsimulation#8526: round each stand point of a thing there, STAND_KEEP_M is kept clear, as a fill of its own: a
  // thing set on it (a notice on a chess table's black stand) left that seat unreachable (`souls:no-way`)
  const standFills = (things) => things.flatMap((t) => {
    if (t.soul || moving.has(String(t.id))) return [];
    const o = space.planOf(t.id), entry = o ? factsOf(o.kind).entry : null;
    return standsOf(entry).map((st) => {
      return keptRound(String(t.id), t.name, { point: st.point, slots: st.slots }, space.standAt(t.id, entry, st));
    });
  });
  // where the world has a Soul stand instead, for a stand by a doorway or a stair (`edit.free-place-blocked` is said of that one)
  const ends = new Map(), movedStands = (stands, fills) => stands.flatMap((s) => {
    const room = space.planOf(space.aboveOf(s.id, 'eden:room')), floor = room?.outline && space.aboveOf(room.id, 'eden:floor');
    if (!floor) return [];
    if (!ends.has(floor)) ends.set(floor, space.endsOf(floor));
    const at = movedStand(s.at, { ends: ends.get(floor), outline: room.outline, fills: fills.filter((f) => f.poly && space.aboveOf(f.id, 'eden:floor') === floor) });
    return at ? [keptRound(s.id, s.name, s.stand, at)] : [];
  });
  const around = (p) => {
    const g = space.gather(`${p[0].toFixed(6)},${p[1].toFixed(6)}`, GATHER_M), fills = g.fills.filter((f) => !moving.has(String(f.id))), stands = standFills([...g.things, ...space.outlinedNear(p, GATHER_M)]);
    return { ...g, named: null, fills: [...fills, ...stands, ...movedStands(stands, fills), ...(rel.clear ?? []).map((c) => keptRound(c.floor, null, { point: 'stand', slots: [] }, c.at))] };
  };
  const turn = (yaw) => yaw ?? self?.yaw ?? 0;
  const plan = (p, yaw) => planAt(p, half, turn(yaw));
  const free = (input, p, yaw) => (!input.room || lies(plan(p, yaw), input.room.outline)) && !blockingPlan(input, plan(p, yaw)).filter((b) => keep || !b.stand).length && may(p, sizeOf(half, turn(yaw)));
  /** The nearest free spot out of doors; of a room nothing: it would be one outside it. */
  const nearest = (input, p) => { if (input.room) return {}; const r = freeOf({ ...input, point: p }, sizeOf(half, turn(null))); return { nearest: r.at ? { at: r.at, distance: r.distance } : null }; };
  const words = (n) => (n.name && n.name !== n.id ? `${nameSaid(n.name)} (${n.id})` : n.id), within = (input) => (input.room ? ` in ${words(input.room)}` : '');
  // souls#6804: a building's storeys stand over each other in plan, so a room, and what is in it, is judged only
  // against its own floor's rooms and things: the floor each is on (null for none, as the open ground's).
  const floorOf = (id) => space.aboveOf(id, 'eden:floor'), floors = new Map(), onFloor = (id) => { if (!floors.has(id)) floors.set(id, floorOf(id)); return floors.get(id); };
  const level = (input, floor) => (floor === null ? input : { ...input, rooms: input.rooms.filter((r) => onFloor(r.id) === floor), fills: input.fills.filter((f) => [null, floor].includes(onFloor(f.id))) });
  /** The floor of `room`, round `p`: what stands on that storey, its ways kept free, and the `room`, in whose outline the whole plan lies. The room
   *  itself is no thing in the way: counted as one, each spot in it was refused and the first beyond its wall was taken. */
  const roomIn = (room, p) => {
    const all = around(p), box = boxOf(room.outline), floor = floorOf(room.id), house = space.planOf(floor)?.parent;
    // a building with no walls to walk into is no thing at its own middle
    const here = level({ ...all, fills: all.fills.filter((f) => (f.poly ? meets(box, boxOf(f.poly)) : String(f.id) !== house)) }, floor);
    return { ...here, things: here.things.filter((t) => onFloor(t.id) === floor), fills: [...here.fills, ...(floor ? space.waysOf(floor) : [])], rooms: NO_ROOMS, room };
  };
  /** What is round `p`, for a spot beside `o`: of a thing in a room, that room's floor. */
  const beside = (o, p = o.centre) => { const up = space.aboveOf(o.parent, 'eden:room'), room = up && space.planOf(up); return room?.outline ? roomIn(room, p) : around(p); };
  /** Where a spot beside `o` is: in a room it is the room's, on its floor, whatever `o` stands or hangs on; else in what `o` is in, at its height.
   *  `into`: a thing moved goes there from what it was in; from a room to a spot outdoors too. */
  const seated = (input, o) => sized(input.room ? { in: input.room.id, of: null, into: true } : { in: o.parent, of: o.id, ...(self && space.aboveOf(self.parent, 'eden:room') ? { into: true } : {}) });
  /** What is between `o` and a spot `p`, `gap` m from it along `u`: 0 nothing, 1 a thing (a fence it would be beyond), 2 a wall of its own room. */
  const parted = (input, o, u, gap, p) => { const ring = input.room?.outline; if (ring?.some((c, i) => segs(o.centre, p, c, ring[(i + 1) % ring.length]))) return 2; for (let d = SEE_M; d < gap; d += SEE_M) if (blocking(input, step(o.centre, u, reachAlong(o.half, o.yaw, u) + d), [SEE_M, SEE_M]).some((b) => !b.stand && b.id !== o.id)) return 1; return 0; };
  const full = () => `a ${half.map((h) => r1(2 * h)).join(' by ')} m thing`;
  /** The turn `--facing` gives at `p`: a compass point's in the frame of `host`, what the thing will be in (one moved within what it is in stays in that); or toward
   *  another thing. */
  const faced = given && !COMPASS[rel.facing] ? known(rel.facing).centre : null;
  const facingAt = (p, host) => (faced ? toward([faced[0] - p[0], faced[1] - p[1]]) : toward(COMPASS[rel.facing]) + (space.planOf(self && !host.into ? self.parent : host.in)?.yaw ?? 0));
  /** The spot `at(yaw)` and the turn `yawOf(spot)` there, each of which goes by the other when it faces a thing. */
  const settled = (at, yawOf) => { let yaw = yawOf(at(null)), p = at(yaw); if (faced) for (let k = 0; k < 4; k++) { p = at(yaw); yaw = yawOf(p); } return { p, yaw }; };
  /** The default yaw at `p`: a seat faces the nearest thing with a top within TOP_M; else it stands square to its room, or 0 (a thing moved keeps its own). */
  const yawAt = (input, p, host, other = null) => {
    if (given) return facingAt(p, host);
    if (seat) {
      let best = null;
      for (const t of input.things) {
        if (t.soul || moving.has(String(t.id))) continue;
        const o = space.planOf(t.id);
        if (!o || !hasTop(factsOf(o.kind))) continue;
        const v = [o.centre[0] - p[0], o.centre[1] - p[1]], L = Math.hypot(...v);
        const gap = L ? L - reachAlong(o.half, o.yaw, [v[0] / L, v[1] / L]) : 0;
        if (gap <= TOP_M && (!best || gap < best.gap)) best = { gap, v };
      }
      if (best) return toward(best.v);
    }
    return self ? null : other ?? input.room?.yaw ?? 0;
  };
  /**
   * soulsimulation/soulsimulation#12187: near a water, a named place, a field or a path is at its edge: `rings`, what it is
   * drawn by. Its middle is in the lake, or on the path. Outside it and off every water, on no path where there is a spot
   * off it, the edge nearest its middle first, or nearest the thing moved; a seat faces it.
   */
  const atEdge = (o, rings, dist, host) => {
    const waters = space.waters().map((w) => w.poly), ways = space.ways().map((w) => w.poly), edge = outsideOf(rings, self?.centre ?? o.centre), rounds = new Map();
    // what stands round a spot, read once for each part of a long edge
    const round = (p) => { const c = p.map((v) => 40 * Math.round(v / 40)), k = c.join(); if (!rounds.has(k)) rounds.set(k, around(c)); return rounds.get(k); };
    const boxes = new Map([...rings, ...waters, ...ways].map((r) => [r, boxOf(r)])), meetsOne = (poly, all) => { const b = boxOf(poly); return all.some((r) => meets(b, boxes.get(r)) && overlap(poly, r)); };
    let onWay = null, dry = false;
    for (const { p: from, out } of edge) for (let g = TOUCH_M; g <= dist + 1e-9; g += SEARCH_M) {
      const { p, yaw } = settled((y) => step(from, out, reachAlong(half, turn(y), out) + g), (q) => yawAt(round(q), q, host, seat ? toward(neg(out)) : null)), poly = plan(p, yaw);
      if (meetsOne(poly, rings) || meetsOne(poly, waters)) continue;
      dry = true;
      if (!free(round(p), p, yaw)) continue;
      const spot = { ...host, at: p, yaw, gap: g };
      if (!meetsOne(poly, ways)) return [spot];
      onWay ??= spot;
    }
    if (onWay) return [onWay];
    const input = round(edge[0]?.p ?? o.centre), wet = [...waters, ...ways].map((poly) => ({ id: 'laid', poly }));
    throw fail('place.no-room', `no free spot for ${full()} within ${dist} m of the edge of ${o.id}${dry ? '' : ', where there is water all round'}`, nearest({ ...input, fills: [...input.fills, ...wet] }, edge[0]?.p ?? o.centre));
  };

  const pick = () => {
    if (rel.near !== undefined) {
      const o = known(rel.near), dist = rel.dist === undefined ? NEAR_M : Number(rel.dist), input = beside(o), host = seated(input, o);
      const beyond = []; // the first free spot on the far side of a thing (1) or of a wall (2), taken when there is none on this side
      if (!(dist > 0 && dist <= FREE_M)) throw fail('usage', `--dist is metres, more than 0 and at most ${FREE_M}`);
      const rings = o.spot || input.room || ofWater(facts.entry) ? [] : o.drawn.length ? o.drawn : space.waters().filter((w) => w.id === o.id).map((w) => w.poly);
      if (rings.length) return atEdge(o, rings, dist, host);
      // near a point is at it, where it is free
      if (o.spot) { const yaw = yawAt(input, o.centre, host); if (free(input, o.centre, yaw)) return [{ ...host, at: o.centre, yaw, gap: 0 }]; }
      for (let g = TOUCH_M; g <= dist + 1e-9; g += SEARCH_M) {
        for (let i = 0; i < 16; i++) {
          const u = [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]; // east first, then round by south
          const { p, yaw } = settled((y) => step(o.centre, u, reachAlong(o.half, o.yaw, u) + reachAlong(half, turn(y), u) + g), (q) => yawAt(input, q, host));
          if (!free(input, p, yaw)) continue;
          const spot = { ...host, at: p, yaw, gap: g };
          const far = parted(input, o, u, g, p);
          if (!far) return [spot];
          beyond[far] ??= spot;
        }
      }
      if (beyond.length) return [beyond[1] ?? beyond[2]];
      throw fail('place.no-room', `no free spot for ${full()} within ${dist} m of ${o.id}${within(input)}`, nearest(input, o.centre));
    }
    if (rel.against !== undefined) {
      const o = known(rel.against), room = o.kind === 'eden:room' && o.outline ? o : null, input = room ? roomIn(room, o.centre) : beside(o), host = seated(input, o), a = axesOf(o.yaw);
      // Its four sides: [outward normal, along the side, the side's half length, how far it is from the centre]; of a room,
      // its walls from within: [into the room, along the wall, the wall's half length, 0, the wall's middle]
      let sides = [[a.z, a.x, o.half[0], o.half[1]], [neg(a.z), a.x, o.half[0], o.half[1]], [a.x, a.z, o.half[1], o.half[0]], [neg(a.x), a.z, o.half[1], o.half[0]]];
      if (room) {
        sides = room.outline.map((c, i, ring) => {
          const d = ring[(i + 1) % ring.length], v = [d[0] - c[0], d[1] - c[1]], L = Math.hypot(...v), t = L ? [v[0] / L, v[1] / L] : [1, 0], mid = step(c, t, L / 2), n = [-t[1], t[0]];
          return [inside(room.outline, step(mid, n, 0.01)) ? n : neg(n), t, L / 2, 0, mid];
        });
      }
      // The side nearest the thing moved; for a new thing, a long side first.
      const far = ([n, , , depth, mid = o.centre]) => Math.hypot(...step(step(mid, n, depth), self.centre, -1));
      sides = self ? sides.sort((s, t) => far(s) - far(t))
        : sides.sort((s, t) => t[2] - s[2]);
      for (const [n, along, len, depth, mid = o.centre] of sides) {
        for (let s = 0; s <= len + 1e-9; s += SEARCH_M) {
          for (const sign of s ? [1, -1] : [1]) {
            const { p, yaw } = settled((y) => step(step(mid, n, depth + reachAlong(half, turn(y), n) + TOUCH_M), along, sign * s), (q) => (given ? facingAt(q, host) : seat && !room ? toward(neg(n)) : toward(n)));
            if (free(input, p, yaw)) return [{ ...host, at: p, yaw }];
          }
        }
      }
      throw fail('place.no-room', room ? `no free spot along the walls of ${words(o)} for ${full()}` : `no free side of ${o.id}${within(input)} for ${full()}`, nearest(input, o.centre));
    }
    if (rel.between !== undefined) {
      const [a, b] = rel.between.map(known), v = [b.centre[0] - a.centre[0], b.centre[1] - a.centre[1]], L = Math.hypot(...v);
      if (!L) throw fail('relation-unknown', `${a.id} and ${b.id} stand on one spot: there is no gap between them`);
      if (floorOf(a.id) !== floorOf(b.id)) throw fail('relation-unknown', `${a.id} and ${b.id} are not on one floor: there is no gap between them`);
      const u = [v[0] / L, v[1] / L], ea = reachAlong(a.half, a.yaw, u), eb = reachAlong(b.half, b.yaw, u), p = step(a.centre, u, (ea + L - eb) / 2);
      let across = [-u[1], u[0]];
      if (across[1] < 0 || (across[1] === 0 && across[0] < 0)) across = neg(across);
      const input = beside(a, p), host = seated(input, a), yaw = given ? facingAt(p, host) : toward(across), gap = L - ea - eb;
      if (gap < 2 * (reachAlong(half, turn(yaw), u) + TOUCH_M) || !free(input, p, yaw)) {
        throw fail('place.no-room', `the gap between ${a.id} and ${b.id}${within(input)} is ${r1(Math.max(gap, 0))} m${gap > 0 ? ', not free for ' + full() : ''}`, nearest(input, p));
      }
      return [{ ...host, at: p, yaw }];
    }
    if (rel.inside !== undefined) {
      const o = known(rel.inside), input = around(o.centre), under = space.within(o.id);
      const holders = o.outline ? [{ poly: o.outline, floor: o.kind === 'eden:room' ? floorOf(o.id) : null, ...(o.kind === 'eden:room' ? { room: o } : {}) }]
        : input.rooms.filter((r) => under.has(String(r.id))).map((r) => ({ poly: r.outline, floor: floorOf(r.id), room: space.planOf(r.id) }));
      if (!holders.length) throw fail('relation-unknown', `${o.id} has no outline: --inside names a building, a room or a named place`);
      const spots = [];
      for (const h of holders) {
        h.here = { ...level(input, h.floor), ...(h.room ? { room: h.room } : {}) };
        h.fills = [...h.here.fills, ...(h.floor ? space.waysOf(h.floor) : [])];
        const xs = h.poly.map((c) => c[0]), zs = h.poly.map((c) => c[1]);
        for (let x = Math.min(...xs); x <= Math.max(...xs); x += SEARCH_M) for (let z = Math.min(...zs); z <= Math.max(...zs); z += SEARCH_M) if (inside(h.poly, [x, z])) spots.push({ p: [x, z], h });
      }
      spots.sort((a, b) => Math.hypot(a.p[0] - o.centre[0], a.p[1] - o.centre[1]) - Math.hypot(b.p[0] - o.centre[0], b.p[1] - o.centre[1]));
      for (const { p, h } of spots) {
        const { here } = h, yaw = yawAt(here, p, sized({ in: h.room?.id ?? ground ?? o.parent, into: true })), rect = plan(p, yaw);
        if (!lies(rect, h.poly) || blockingPlan({ ...here, fills: h.fills, rooms: NO_ROOMS }, rect).filter((b) => keep || !b.stand).length) continue;
        // A spot across a room's wall is never chosen; one wholly in a room is in that room.
        const rooms = here.rooms.filter((r) => overlap(rect, r.outline)), host = rooms.find((r) => rect.every((c) => inside(r.outline, c)));
        if (rooms.length && (!host || rooms.length > 1)) continue;
        const into = host ? String(host.id) : o.outline ? ground ?? o.parent : null;
        if (!into) continue;
        // A thing moved into another room goes there: a new parent (souls#6464's move --in)
        return [{ in: into, at: p, yaw }];
      }
      throw fail('place.no-room', `no free spot inside ${words(o)} for ${full()}`, o.kind === 'eden:room' ? {} : nearest(input, o.centre));
    }
    if (rel.along !== undefined) {
      if (self) throw fail('usage', '--along places --count things: it goes with place');
      const o = known(rel.along), n = Number(rel.count), a = axesOf(o.yaw);
      if (!Number.isInteger(n) || n < 1) throw fail('usage', '--along <path or id> --count <n> [--step m]');
      // A path's own line, its half width to either side; a thing's long side, through its middle.
      const long = o.half[0] >= o.half[1], t = long ? a.x : a.z, len = long ? o.half[0] : o.half[1];
      const line = o.line ?? [step(o.centre, t, -len), step(o.centre, t, len)];
      const width = o.line ? edgeOf(o) : long ? o.half[1] : o.half[0];
      const total = lengthOf(line), gap = rel.step === undefined ? total / n : Number(rel.step);
      if (!(gap > 0)) throw fail('usage', '--step is metres, more than 0');
      if ((n - 1) * gap > total + 1e-9) throw fail('place.no-room', `${n} things ${r1(gap)} m apart need ${r1((n - 1) * gap)} m; ${o.id} is ${r1(total)} m long`);
      const input = beside(o, alongLine(line, total / 2).p), host = seated(input, o), first = (total - (n - 1) * gap) / 2;
      let blocked = null, most = null;
      for (const side of [1, -1]) { // to the line's left first, then its right
        const spots = [], out = [];
        for (let i = 0; i < n; i++) {
          const { p, n: left } = alongLine(line, first + i * gap);
          const { p: q, yaw } = settled((y) => step(p, left, side * (width + reachAlong(half, turn(y ?? yawAt(input, p, host)), left) + TOUCH_M)), (v) => yawAt(input, v, host));
          if (!free(input, q, yaw)) { blocked ??= q; if (!rel.fewer) break; out.push({ n: i + 1, at: q.map(r1), why: 'the spot is taken' }); continue; }
          const prev = spots.at(-1);
          if (prev && overlap(plan(prev.at, prev.yaw), plan(q, yaw))) throw fail('place.no-room', `${r1(gap)} m apart, ${full()} each would overlap the next: give a larger --step`);
          spots.push({ ...host, ...(o.line ? { of: null } : {}), at: q, yaw, ...(rel.fewer ? { n: i + 1 } : {}) });
        }
        if (spots.length === n) return spots;
        if (spots.length > (most?.spots.length ?? 0)) most = { spots, out };
      }
      if (most && rel.fewer) { rel.fewer(most.out); return most.spots; }
      throw fail('place.no-room', `not every spot along ${o.id}${within(input)} is free for ${full()}`, nearest(input, blocked));
    }
    throw fail('usage', `a relation is one of --${SOLVED.join(', --')}`);
  };
  const spots = pick();
  // with stands not kept: which each spot would stand on
  if (!keep) for (const sp of spots) sp.blocks = blockingPlan(around(sp.at), plan(sp.at, sp.yaw)).filter((b) => b.stand);
  return spots;
}

/** The answer of `verb` on `input` (a gather's). */
const answerOf = (verb, o, input) => (verb === 'where' ? whereOf(input) : verb === 'clear' ? clearOf(input, o.size) : freeOf(input, o.size));
const reachOf = (verb) => (verb === 'free' ? GATHER_M + FREE_M : GATHER_M);

/** The plan of the creator's copy, for a name in an edit (`meantIds`). */
export const planOfCopy = async (ask) => (await copyOf(ask)).space;
const COPY = { op: 'space', written: true };
/** The creator's copy as `copySpace` reads it, from the daemon (`ask`); throws the daemon's refusal. */
async function copyOf(ask) {
  const d = await ask(COPY);
  if (d.ok === false) throw Object.assign(new Error(d.detail ?? d.code), { code: d.code, ...(d.choices ? { choices: d.choices } : {}) });
  return { space: copySpace(d.nodes ?? []), at: d.at, nodes: d.nodes ?? [], origins: d.origins === true, placed: d.placed ?? [] };
}

/**
 * `ask` for one command that reads the world more than once: each question of ONCE goes to the daemon once, and whoever asks it
 * again gets that answer. Never one the daemon could not bring current (`stale`), nor a refusal: those are asked anew. `again()`
 * forgets them all. A look read the whole copy three times and the list of things twice, most of it after its picture was there.
 */
export function askOnce(ask) {
  const had = new Map();
  const once = (req, ...more) => {
    if (!ONCE.has(req?.op)) return ask(req, ...more);
    const key = JSON.stringify(req), was = had.get(key);
    if (was) return was;
    const p = Promise.resolve(ask(req, ...more)), forget = () => { if (had.get(key) === p) had.delete(key); };
    had.set(key, p);
    p.then((a) => { if (!a || a.ok === false || a.stale) forget(); }, forget);
    return p;
  };
  return Object.assign(once, { again: () => had.clear() });
}
/** What is asked once: the answers as long as the world, and the records of a creator's own kinds, one question each. */
const ONCE = new Set(['space', 'describe', 'fields']);

/** No spot: what does fit here, and where the size asked for would (`open-ground.mjs`); a spot that isn't clear: the nearest clear one beyond. */
async function otherRoom(out, { space, o, input, nodes, ask, laid }) {
  const ground = nodes.find((n) => /:ground$/.test(plainKind(n.kind))), within = o.within ?? FREE_M;
  if (!ground || out.why) return {};
  let asked = 0; // as many questions again as `free` itself has, whatever the sizes
  const takes = async (p, sz) => asked++ < PROBE_MOST && (await ask({ op: 'edit', check: true, ops: probeOps(ground.id, p, sz) })).ok !== false;
  const how = { within, most: WITHIN_M, plan: laid, wide: () => space.gather(o.at, GATHER_M + WITHIN_M), takes };
  if (out.at) return clearBeyond(o.size, how);
  const room = await roomFor(input, o.size, how);
  return { ...room, note: [out.note ?? `${o.size.join('x')} does not fit within ${within} m`, ...(room.fits ? ['`fits` is the largest of this form found that does'] : []), ...(room.farther ? ['`farther` is the nearest spot for it beyond'] : [])].join('; ') };
}

/** The ground of the spot or the spots `free` gives, in words (`ground-words.mjs`), so that nobody draws bare ground to know it. */
async function saidGround(out, { space, size: sz, nodes, ask }) {
  const ground = nodes.find((n) => /:ground$/.test(plainKind(n.kind))), { groundWords } = await import('./ground-words.mjs');
  if (!ground || !(out.at || out.spots?.length)) return {};
  let lines;
  // the spot is found and stands, whatever becomes of its words
  try { lines = await groundWords(out.at ? [out.at] : out.spots.map((s) => s.at), sz, { space, ground: ground.id, ask, short: !out.at }); } catch (e) { return { ground: [`Ground: not read (${e.code ?? e.message}).`] }; }
  return out.at ? { ground: lines[0] } : { spots: out.spots.map((s, i) => ({ ...s, ground: lines[i][0] })) };
}

/**
 * `souls-god where|clear|free …`: read from the creator's copy (`ask` reaches the daemon), with no browser; with
 * `--page`, or with no creator here, from the page drawn on this machine.
 */
export async function runSpace(verb, args, { home, env = {}, cwd = process.cwd(), pw, ask = null } = {}) {
  const o = parseSpace(verb, args), noPlace = o.at === null;
  if (noPlace) o.at = '0,0';
  if (ask && !o.page) {
    if (noPlace) { const f = await ask({ op: 'fields' }), p = f?.fields?.[F_ARRIVES]; if (Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) o.at = p.map((mm) => mm / 1000).join(','); }
    const { space, at, nodes } = await copyOf(ask), input = space.gather(o.at, verb === 'free' ? GATHER_M + Math.max(FREE_M, o.within ?? 0) : GATHER_M);
    if (input.code) throw fail(input.code, `nothing called "${o.at}" in the world; give x,z or an id describe lists`, { asked: o.at, lost: o.at });
    const laid = verb === 'free' ? { ways: space.ways(), waters: space.waters(), woods: space.woods() } : null;
    const out = verb !== 'free' ? answerOf(verb, o, input) : o.most ? await freeMany({ ...input, fills: [...input.fills, ...laid.ways, ...laid.waters] }, o.size, nodes, ask, o) : await freeAsked(input, o.size, nodes, ask, o.within, laid);
    // the spots of --most are the nearest ones: what is in each is said (`freeMany` keeps off paths and water)
    if (out.spots) { const g = groundOf(laid, o.size); out.spots = out.spots.map((s) => { const across = g.across(s.at); return across ? { ...s, across } : s; }); }
    if (laid && (out.across || (!out.at && !out.spots?.length))) Object.assign(out, await otherRoom(out, { space, o, input, nodes, ask, laid }));
    const said = verb === 'free' ? await saidGround(out, { space, size: o.size, nodes, ask }) : {};
    return { ok: true, ...out, ...said, ...(noPlace ? { looked_round: `${o.at === '0,0' ? 'the middle of the world' : 'where new Souls arrive'}, ${o.at} (no --near)` } : {}), from: 'copy', version: at };
  }
  const page = pageOf(o, home, env);
  const roots = playwrightRoots(home, env, cwd);
  return withWorld({ address: page, profile: join(home, 'cache', 'shoot-browser'), size: [640, 360], pw: pw !== undefined ? pw : playwrightIn(roots) }, async (p) => {
    const input = await p.evaluate(gatherSpace, [o.at, reachOf(verb)]);
    if (input.code) throw fail(input.code, `nothing called "${o.at}" in the page; give x,z or an id describe lists`);
    return { ok: true, ...answerOf(verb, o, input), ...(noPlace ? { looked_round: 'the middle of the world, 0,0 (no --near)' } : {}), t: input.t };
  });
}

/** Why a picture was not taken, for which `look` answers in words: no browser, no page, one that did not load or drew nothing. */
export const WORDS_FOR = new Set(['no-browser', 'which-page', 'page-not-a-url', 'page-not-reachable', 'page-not-drawing']);

/** `look` in words from the creator's copy: what the name is, where it stands, what is in it and what is around it. */
export async function lookInWords(o, why, ask) {
  const { space, at } = await copyOf(ask), input = space.gather(o.name, GATHER_M);
  if (input.code) throw fail(input.code, `nothing called "${o.name}" in the world; give x,z, or a name or id describe lists`, { asked: o.name, lost: o.name });
  const w = whereOf(input);
  return {
    ok: true, picture: null, why, name: o.name,
    words: {
      ...(input.named ? { of: { id: input.named.id, name: input.named.name, kind: plainKind(input.named.kind) } } : {}),
      at: w.at, room: w.room, areas: w.areas,
      ...(input.named ? { holds: space.holds(input.named.id) } : {}),
      nearest: w.nearest,
    },
    frame: 'metres; x east, z south', version: at,
  };
}

/** What the owner's message `id` is about, by the creator's daemon; refused when it says no view, with what to look at instead. */
async function messageAbout(id, ask) {
  if (!ask) throw fail('look.no-creator', 'look --message reads your owner\'s message: this home has no creator\'s seat');
  const a = await ask({ op: 'about', id });
  if (a?.ok !== true) throw fail(a?.code ?? 'look.message', a?.detail ?? 'no answer from the daemon');
  if (a.about?.view) return a;
  const first = a.about?.selected?.find((s) => !s.gone)?.id, spot = a.about?.point;
  throw fail('look.no-view', `message ${id} came without a view${first ? `: look ${first} shows what it is about` : spot ? `: where ${spot} says what is at the point they clicked` : a.about?.box ? `; it has the box they drew, ${a.about.box}` : ' and names nothing: ask your owner which thing they mean'}`);
}

/** How much ground a look at a spot shows unless it says, m, from outside and by a person's eyes; and the least and most. */
const SPOT_WIDE_M = 24, SPOT_EYES_M = 8, SPOT_LEAST_M = 4, SPOT_MOST_M = 400;
/** The sides a look can stand on, degrees round from east (x) to south (z), as `viewsOf` turns. */
const SIDES = { east: 0, southeast: 45, south: 90, southwest: 135, west: 180, northwest: 225, north: 270, northeast: 315 };
/** `look`'s words as `parseShoot` takes them; or a spot, `x,z[,wide]` in metres, a minus and all (`around`); or no name, for what
 *  was last made (`last`). `--from <side>`: where to stand. `--eyes` of what is no Soul: from the eyes of a person who stands
 *  near it, on that side, or right at `--from x,z` (`stand`), which says `--eyes` by itself. */
export function parseLook(args) {
  const rest = [...args], i = rest.indexOf('--hour'), asked = i < 0 ? null : rest.splice(i, 2)[1], hour = SKY_HOURS[String(asked).toLowerCase()] ?? asked, now = rest.includes('--now');
  if (hour !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hour ?? '')) throw fail('usage', '--hour is a time of day, 00:00 to 23:59, as --hour 21:00, or --hour sunset');
  if (now && hour !== null) throw fail('usage', '--now is the hour as it is in the world, --hour another one: one of them');
  const k = rest.indexOf('--from'), side = k < 0 ? null : rest.splice(k, 2)[1], there = SPOT.exec(side ?? ''), from = side === null || there ? null : SIDES[String(side).toLowerCase().replace(/[^a-z]/g, '')];
  if (from === undefined) throw fail('usage', `--from is the side to stand on (${Object.keys(SIDES).join(', ')}), or the spot, x,z in metres, where a person stands who looks`);
  const inside = rest.includes('--inside'), plain = rest.filter((a) => a !== '--now' && a !== '--inside'), last = !plain.length || plain[0].startsWith('--');
  const o = { ...parseShoot(last ? ['what-you-made', ...plain] : plain), ...(from === null ? {} : { from }), ...(last ? { last } : {}), ...(there ? { stand: [Number(there[1]), Number(there[2])] } : {}) };
  const spot = last ? null : SPOT_WIDE.exec(o.name ?? '');
  if (o.stand && !o.face) o.eyes = true;
  // a room or a house is shown inside too, but not by a person's eyes or from one side
  if (inside || (from === null && !o.eyes)) Object.assign(o, { rooms: true, inside });
  if (rest.includes('--size')) o.sheet = o.size[0];
  // by daylight, so that what was built can be judged at night too; not what a Soul sees, nor a page of its own hour or moment
  o.hour = hour ?? (now || (o.eyes && !spot && !last && from === null && !o.stand) || OWN_HOUR.test(o.page ?? '') ? null : NOON);
  o.noon = hour === null && o.hour === NOON;
  o.free = hour === null && !now && !OWN_HOUR.test(o.page ?? '');
  if ((spot || last || from !== null || o.stand) && o.face) throw fail('usage', `--face takes a Soul by its name${from === null && !o.stand ? ', not a spot' : ', and no --from'}`);
  if (inside && (spot || last || from !== null || o.eyes || o.face)) throw fail('usage', '--inside takes a room by its name or id, and shows it from its door');
  return spot ? { ...o, around: [Number(spot[1]), Number(spot[2]), Math.max(SPOT_LEAST_M, Math.min(SPOT_MOST_M, Number(spot[3] ?? (o.eyes ? SPOT_EYES_M : SPOT_WIDE_M))))] } : o;
}
/** A spot, `x,z` in metres; and one with how wide. */
const SPOT = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/, SPOT_WIDE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:,\s*(\d+(?:\.\d+)?)\s*)?$/;
/** The hour a creator's look is drawn at unless another is asked for. */
const NOON = '12:00';
/** A page address with an hour or a past moment of its own. */
const OWN_HOUR = /[?&]hour=|#.*\bt=/;

/** Whether a kind gives light: its look has a part that glows, or that a state of it makes glow. */
export const givesLight = (record) => [...(record?.looks?.table ?? []).filter((r) => r?.do === 'glow'), ...(record?.looks?.shape?.shapes ?? []).filter((s) => s?.glow)].length > 0;

/** What a look's answer says of its light: the hour drawn, and at noon whether what it shows, or a thing in it, gives light
 *  itself, which nobody can judge by day. `ids`: what it shows. `lit`: of these kinds, those that give light. */
async function lightOf(o, ids, ask, lit) {
  if (!o.hour && OWN_HOUR.test(o.page ?? '')) return { hour: 'the page\'s', is: 'the hour or moment the page you gave has' };
  if (!o.hour) return { hour: 'now', is: 'the hour as it is in the world' };
  if (!o.noon) return { hour: o.hour, is: 'the light of the hour you asked for, not of the world\'s now' };
  const day = { hour: o.hour, is: 'by daylight; --now shows the hour as it is' };
  if (!ids.length || !ask || !lit) return day;
  const copy = await copyOf(ask).catch(() => null), keys = new Set(ids.map((id) => String(id).replace(/\.(\d+)$/, '-$1'))), of = (copy?.nodes ?? []).filter((n) => keys.has(n.id) || keys.has(n.parent));
  const gives = new Set(of.length ? await lit([...new Set(of.map((n) => plainKind(n.kind)))]).catch(() => []) : []), hits = of.filter((n) => gives.has(plainKind(n.kind)));
  return hits.length ? { ...day, is: `by daylight; ${keys.size === 1 && hits.some((n) => keys.has(n.id)) ? 'it' : 'a thing in it'} gives light: add --now or --hour 21:00 to see it` } : day;
}

/** The names most like `asked`: of those that share the most words with it, the ones with the fewest letters changed; with no
 *  word shared, only a slip of a few letters. */
function namesLike(asked, names, most = 3) {
  const words = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2), want = words(asked), low = String(asked).trim().toLowerCase().slice(0, 60);
  const all = [...new Set(names)].map((n) => ({ n, shared: words(n).filter((w) => want.includes(w)).length })), best = all.reduce((m, r) => Math.max(m, r.shared), 0);
  return all.filter((r) => r.shared === best).map((r) => ({ ...r, d: distance(low, r.n.toLowerCase().slice(0, 60)) })).filter((r) => best || r.d <= low.length / 3).sort((a, b) => a.d - b.d || (a.n < b.n ? -1 : 1)).slice(0, most).map((r) => r.n);
}

/**
 * Refuses a look no picture can come of, from the creator's copy and before a page is opened: a name nothing has, or
 * `--eyes`/`--face` of what is no Soul. The page answered the same after it had drawn the whole world, half a minute on a computer
 * without a graphics card. What the page finds by its own rules (`bench 12` of a thing with a title, the id a thing had in the file it
 * came from, one name of several things) is left to it, and so is all when there is no copy to ask. → the id of the one it is, or null.
 */
async function canBeSeen(o, ask) {
  const copy = await copyOf(ask).catch(() => null), low = o.name.trim().toLowerCase();
  if (!copy?.nodes.length) return null;
  let n;
  try { n = copy.space.find(o.name); } catch { return null; }
  const also = (m) => `${plainKind(m.kind).replace(/^.*:/, '')} ${String(m.id).replace(/^.*[-.]/, '')}`;
  if (!n) {
    // a daemon from before this command does not say those ids: what could be one is left to the page
    if (copy.origins ? copy.nodes.some((m) => also(m).includes(low) || m.origin?.toLowerCase().includes(low)) : /^\S+$|_/.test(low) || copy.nodes.some((m) => also(m).includes(low))) return null;
    const like = namesLike(o.name, copy.nodes.map((m) => m.name).filter((s) => typeof s === 'string' && s));
    throw fail('nothing-by-that-name', `no Soul, place or thing called ${nameSaid(o.name)} in the world${like.length ? `; most like it: ${like.map((s) => nameSaid(s)).join(', ')}` : ''}. A spot is x,z in metres`, { asked: o.name, lost: o.name, ...(like.length ? { choices: like } : {}) });
  }
  // only what the name says exactly: part of a name may be a Soul's on the page and a thing's here
  if (!o.eyes && !o.face || !(answersTo(n, low) || [n.id, String(n.id).replace(/-(\d+)$/, '.$1')].includes(o.name.trim()))) return String(n.id);
  if (copy.space.planOf(n.id).soul) { if (o.eyes && (o.stand || o.from !== undefined)) throw fail('usage', EYES_OWN(nameSaid(n.name ?? n.id))); return String(n.id); }
  if (o.face) throw fail('face-is-a-souls', `${nameSaid(n.name ?? n.id)} is no Soul: --face takes a Soul; without it the look shows the thing, and with --eyes as a person near it sees it`);
  // a person's view of a thing is by daylight, as every look at a thing; a Soul sees its own hour
  if (o.free) { o.hour = NOON; o.noon = true; }
  return String(n.id);
}

/** After this long a look that was asked for is under way, ms. */
const AHEAD_MS = 100;

/** An edit this young may not be on the page yet, ms. */
const FRESH_MS = 10_000;

/** What a look's answer says of the thing `id` besides its picture (`what-for.mjs`), or `{}`: the picture stands whatever becomes of it. */
async function besides(id, ask, recordOf, release) {
  if (!id || !ask) return {};
  const key = String(id).replace(/\.(\d+)$/, '-$1'), god = `${commandPrefix()} god`;
  const [e, c] = await Promise.all([recordOf ? recordOf(key).catch(() => null) : null, copyOf(ask).catch(() => null)]);
  const use = useOf(key, e, { boxes: c ? c.nodes.find((n) => String(n.id) === key)?.solids ?? [] : null, release, god });
  return { ...(use ? { use } : {}), ...(c ? stillHere(c.space, c.placed, key, { nodes: c.nodes, god }) : {}) };
}

/**
 * `souls-god look …`: a picture drawn here from the public stream (`shoot`), else, for a creator (`ask` reaches the
 * daemon), the same thing in words from the copy, saying why there is no picture. With no creator here it answers
 * as `shoot` does. `message` (`look --message <id>`): what the owner saw as they wrote it, from the view their message
 * came with (`about`, daemon/mail-about.mjs), with where each thing they had selected is in the picture.
 */
export async function runLook(args, { home, env = {}, cwd = process.cwd(), ask = null, pw, setup = {}, message = null, lit = null, beside = null, recordOf = null, release = null } = {}) {
  const o = message === null ? parseLook(args) : parseShoot([`message-${message.slice(0, 12)}`, ...args]);
  // a name said with its place is found on the copy: the page knows names alone (soulsimulation/soulsimulation#11580)
  if (o.last) {
    if (!ask) throw Object.assign(new Error('look with no name shows what you last made, and there is no creator in this home: name what to look at'), { code: 'made.nothing' });
    const m = await ask({ op: 'made' });
    if (m?.ok !== true) throw Object.assign(new Error(m?.code === 'unknown-op' ? 'the client\'s process here is older than this command: `god quit`, then look again' : m?.detail ?? 'the client did not say what was made'), { code: m?.code ?? 'made.nothing' });
    o.made = { rows: m.rows, at: m.made_at, sure: m.sure, around: m.around };
  } else if (ask && message === null) {
    // the copy comes meanwhile: a name is looked up in it
    if (!o.around && ask.again) ask(COPY).catch(() => {});
    // an edit of this moment is waited for, whatever is looked at: a picture without it would say that it failed
    const m = await ask({ op: 'made' }).catch(() => null);
    if (m?.ok === true && Date.now() - m.made_at < FRESH_MS) o.fresh = { rows: m.rows.filter((r) => r.last), at: m.made_at, sure: m.sure };
  }
  if (message === null && ask && !o.last && o.name && !o.around && saidWith(o.name).length) { const n = (await copyOf(ask).catch(() => null))?.space.find(o.name); if (n) o.name = String(n.id); }
  const id = message === null && ask && !o.page && !o.last && !o.around ? await canBeSeen(o, ask) : null;
  let about;
  if (message !== null) {
    const said = await messageAbout(message, ask);
    about = said.about;
    o.view = about.view;
    // an area, a room or the ground has no `at`: its own spot is often the world's middle, not where it lies
    o.things = (about.selected ?? []).filter((s) => !s.gone && s.at).map((s) => [s.id, said.middle?.[s.id] ?? 0]);
    o.name = about.selected?.find((s) => !s.gone)?.id ?? about.point ?? `${about.view.to[0]},${about.view.to[2]}`; // for the words, when no picture is drawn
  }
  let ahead = null;
  try {
    const page = pageOf(o, home, env), profile = join(home, 'cache', 'shoot-browser'), roots = playwrightRoots(home, env, cwd), out = resolve(cwd, o.out), asked = { ...o, whole: message === null && !o.face };
    // what is said beside the picture of a thing is read while it is drawn, so that nothing is waited for after it
    if (ask?.again && message === null && !o.around) {
      for (const r of [COPY, { op: 'describe' }]) ask(r).catch(() => {});
      // the records of its kinds too, by saying it once ahead: hundreds of files at worst, so not before the look is on its way
      if (id) ahead = setTimeout(() => { for (const p of [lightOf(o, [id], ask, lit), besides(id, ask, recordOf, release)]) p.catch(() => {}); }, AHEAD_MS);
    }
    // through the page kept open between looks; where there can be none, and for a view of a message, a browser of its own
    const kept = pw === undefined && message === null && env.SOULS_LOOK_KEPT !== '0' ? await lookKept(profile, { o: asked, address: page, out, roots: roots.filter(Boolean), beside }) : null;
    const drawn = kept ?? await shoot(asked, { page, out, profile, roots, ...(pw !== undefined ? { pw } : {}) });
    clearTimeout(ahead);
    const of = o.made ? o.made.rows.filter((r) => !r.gone).map((r) => r.id) : drawn.spot && drawn.spot.role !== 'soul' ? [drawn.spot.id] : [];
    // what came into the world since is in neither
    if (ask?.again && of.length && !(await copyOf(ask).catch(() => null))?.nodes.some((n) => String(n.id) === String(of[0]).replace(/\.(\d+)$/, '-$1'))) ask.again();
    // what a Soul can do with it is said of one thing; of several, each has its own look
    const [light, more] = await Promise.all([lightOf(o, of, ask, lit), besides(of.length === 1 ? of[0] : null, ask, recordOf, release)]);
    return { ...drawn, light, ...more, ...(about ? { about } : {}) };
  } catch (e) {
    clearTimeout(ahead);
    if (!WORDS_FOR.has(e.code)) throw e;
    if (e.code !== 'no-browser') ask?.again?.(); // the page was waited for: the words are of the world as it is now
    const step = { ...(about ? { about } : {}), ...(e.code === 'no-browser' ? pictureStep(home, { env, cwd, ...setup }) : {}) };
    if (!ask) { if (e.code !== 'no-browser') throw e; return { ...(await inWords(o, e.message, null)), ...step }; }
    // the words are of one thing or spot: of what was just made the newest that stands, of a spot its middle
    const newest = o.last && (o.made.rows.findLast((r) => r.last && !r.gone) ?? o.made.rows.findLast((r) => !r.gone))?.id, spot = o.around ?? (o.last && !newest ? o.made.around : null);
    if (o.last && !newest && !spot) throw e;
    const said = await lookInWords({ ...o, name: spot ? spot.slice(0, 2).join(',') : newest || o.name }, `${e.code}: ${e.message}`, ask).catch((w) => { throw Object.assign(w, { message: `${w.message}. No picture either: ${e.message}` }); });
    return { ...said, ...await besides(said.words?.of?.id, ask, recordOf, release), ...step };
  }
}

/** After an edit: the page of the look that is to come is opened meanwhile, behind this command, so that the first look is as quick as
 *  the next (soulsimulation/soulsimulation#11473). Never a reason for the edit to fail, or to wait. */
export function lookSoon({ home, env = {}, cwd = process.cwd(), beside = null, page = null }, open = openSoon) {
  if (env.SOULS_LOOK_KEPT === '0') return false;
  try {
    const o = parseLook(page ? ['--page', page] : []);
    return open(join(home, 'cache', 'shoot-browser'), { address: pageOf(o, home, env), size: o.size, hour: o.hour ?? null, roots: playwrightRoots(home, env, cwd).filter(Boolean), beside });
  } catch { return false; }
}

/** The page kept open for looks is closed, if there is one. */
export const lookNoMore = (home) => atKeeper(keeperAt(join(home, 'cache', 'shoot-browser')), { op: 'quit' }, 3_000).catch(() => {});

/**
 * souls#6931: with no browser to draw, the one setup step that makes the next look a picture, as `next` (the owner's
 * yes, then `recordings setup --yes`), from `recordings setup`'s own reading of this computer; nothing when that finds
 * pictures set up (the browser failed for another reason, which `why` says). `opts` stand in for the computer in tests.
 */
export function pictureStep(home, opts = {}) {
  const s = setupState(home, { ...opts, prefix: commandPrefix() });
  return s.ready ? {} : { next: `${s.next} Then run this look again: it writes the picture.` };
}
