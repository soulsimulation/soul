// A creator's land and water (#3695, today's `eden-god land`): each verb is one landform (`packages/ground`'s record,
// as today's `apps/server/src/god/land.ts` makes it from the same flags and defaults), expanded on the daemon's copy of
// the open ground into one edit (`terrain.mjs`): the landform's place, the open ground's tiles with the changed ones
// patched, and a move for each thing resting where the ground rises or falls. The world refuses it whole if a Soul
// stands where the ground changes, a building stands there, or a resting thing is not moved (`sim::edit::terrain`);
// a Soul standing there is found here first, so nothing is sent. Walkers follow the new ground through G3 (the commit
// rebuilds the open ground and the walks planned on it).
//
// Each shape by the form its record holds; every other way of saying where becomes that form first (`land-said.mjs`), and
// another word for a shape is that shape:
//   land raise|lower|flatten --at x,z [--radius m] [--amount m] [--level m]        over an area or along a path: all of it
//   land smooth|fill --at x,z [--radius m] [--amount 0..1] [--level m]             evened out; level with the ground round it
//   land knoll|hill|mountain --at x,z [--height m] [--radius m] [--peak 0.25..6]     (--path '[[x,z],...]': a ridge)
//   land plateau --rect cx,cz,w,d | --circle cx,cz,r | --area '[[x,z],...]' [--height m] [--edge m]
//   land terrace (an area as plateau) [--level m | --step m] [--edge m]
//   land valley|ditch --path '[[x,z],...]' [--depth m] [--width m] [--edge m]
//   land cliff --path '[[x,z],...]' [--height m] [--side 1|-1] [--face m] [--steps n] [--width m]
//   land ramp --path '[[x,z],...]' [--height m] [--width m] [--edge m]              an even slope from one end to the other
//   land pond|lake (an area as plateau) [--level m] [--depth m]          a water over a carved bed
//   land river|channel --path '[[x,z],...]' | an area [--width m] [--level m] [--depth m]    a water along a course
//   land bridge --path '[[x,z],[x,z]]' | --at x,z [--metres length] [--width m] [--height m]    a bridge Souls walk
//   land water <id> --level m | --by m                                 an existing water's level
//
//   land extend --toward n|s|e|w|ne|nw|se|sw --metres m | --bounds x0,z0,x1,z1      the ground grows that way
//   expand <m>                                                         the ground grows to a centred square m a side
//
// Growing the ground (#3728, today's `expand` and `land extend`): new tiles, flat outward from the old ground's edge,
// and the world's extent, a place (`eden:extent`) whose outline the open ground is cut to, so Souls walk the new ground.
// It only grows.
//
// Not here: the `move` of a landform, which is refused by name. `smooth` is no brush that samples its neighbours (that is
// not folded onto tiles): it goes part of the way to the mean height round there.

import { endianness } from 'node:os';
import { allFields, childrenOf, decodeKeys, heldRecord, idText, plainKind } from '../../brief/copy.mjs';
import { quotedWords } from '../../cli/command-names.mjs';
import { boxOf as shapeBox, shapesOf } from '../kind.mjs';
import { shapeOps } from '../shapes.mjs';
import { overlap } from '../space.mjs';
import { bentBridge, bentBy, bridgeOf } from './bridge.mjs';
import { landName, landSaid, list, pairOf } from './land-said.mjs';
import { KEEPS, buildingsAmong, chosen, clearOf, onChanged, waysOut } from './clear.mjs';
import { courseOutline } from './water.mjs';
import { quatOfYaw } from '../named.mjs';
import { F, bodiesUnder, changedCells, expand, grownTiles, heightAt, tileRange } from './terrain.mjs';

/** A body's radius and margin on the open ground (`sim::ground::HUMAN_RADIUS + MARGIN`), µm: the world's own. */
export const BODY_REACH_UM = 350_000;
const TILE_SIZE = 24;
/** The most operations one edit carries (`replica::edit::OPS_MOST`). */
const OPS_MOST = 256;
/** The most bytes one creator's edit carries (`replica::intents::BULK_MOST`), less room for the rest of the edit. */
const EDIT_BYTES = (8 << 20) - (64 << 10);
/** What a place that is the world's extent is derived from (field 20): data, as `eden:landform` is. */
const EXTENT = 'eden:extent';
/** A laid thing's line (field 16). */
const LINE = 16;
/** A thing's name (field 4). */
const NAME = 4;
/** The most the banks of a water along a course may differ in height, metres. */
const BANKS_RISE_M = 1.5;

const no = (code, detail) => ({ ok: false, code, detail });
const num = (v) => (typeof v === 'bigint' ? Number(v) : v);
const big = (v) => (typeof v === 'bigint' ? v : BigInt(v));

/** The keys of a record `groundOf` reads of each thing on the ground: id, kind, parent, pose, links. */
const HEAD = new Set([1, 2, 3, 7, 9]);
/** Whether record `m` holds field `n`, in its own fields or as a field record of its own (as `allFields` reads). */
const holds = (m, n) => (m.get(6) instanceof Map && m.get(6).has(n)) || (m.get(0) ?? []).some(([k]) => k === n);
/** A tile's heights, little-endian i32 mm: a view of a copy of its bytes on a little-endian machine. */
const LE = endianness() === 'LE';
function heightsOf(h) {
  if (LE) { const b = new Uint8Array(h); return new Int32Array(b.buffer, 0, b.length >> 2); }
  const b = Buffer.from(h), out = new Int32Array(b.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = b.readInt32LE(i * 4);
  return out;
}

/** What `groundOf` reads of each child record but a place, by its hash: a hash names its record for good, so what was
 *  read of it stands in any copy. Let go of whole past CHILDREN_KEPT. */
const children = new Map();
const CHILDREN_KEPT = 50_000;
/** A child of the ground as `groundOf` reads it: its id and parent, and a place's kind, water level and extent, a
 *  body's position, or a resting thing's pose and support; null for a record the copy does not hold. */
function childOf(copy, hash) {
  if (children.has(hash)) return children.get(hash);
  const bytes = copy.record(hash);
  if (!bytes) return null;
  // a child's id, kind, parent, pose and links; a place's fields too
  const m = decodeKeys(bytes, HEAD);
  const id = idText(m.get(1)), parent = m.get(3) === undefined ? null : idText(m.get(3));
  const kind = String(m.get(2));
  let c = { id, parent };
  if (plainKind(kind) === 'eden:place') {
    const f = allFields(copy, heldRecord(copy, hash));
    c.place = { kind, ...(f.has(F.WATER_LEVEL) ? { water: num(f.get(F.WATER_LEVEL)), ring: (f.get(F.OUTLINE) ?? []).map(([x, z]) => [num(x) / 1000, num(z) / 1000]) } : {}),
      ...(f.get(F.PLACE_OF) === EXTENT ? { extent: (f.get(F.OUTLINE) ?? []).map(([x, z]) => [num(x) / 1000, num(z) / 1000]) } : {}) };
  } else {
    const pose = m.get(7), frame = pose instanceof Map ? pose.get(1) : null;
    // in a slot of the ground: not resting on it
    if (pose instanceof Map && !(Array.isArray(frame) && frame.length > 1)) {
      const position = (pose.get(2) ?? [0, 0, 0]).map(big);
      const link = (m.get(9) ?? []).map(([, l]) => l).find((l) => l instanceof Map && plainKind(l.get(1)) === 'souls:body-of');
      if (link) c.body = position;
      else {
        const s = pose.get(4) instanceof Map ? pose.get(4) : new Map([[1, 0]]);
        const support = { which: num(s.get(1)), ...(s.has(2) ? { node: idText(s.get(2)) } : {}), ...(s.has(3) ? { height: num(s.get(3)) } : {}) };
        c.thing = { position, orientation: (pose.get(3) ?? [1_000_000, 0, 0, 0]).map(num), support };
      }
    }
  }
  // a place's fields may be in field records the copy does not hold yet: read again each time (they are few)
  if (c.place) return c;
  if (children.size >= CHILDREN_KEPT) children.clear();
  children.set(hash, c);
  return c;
}

const tilesOf = (f) => (f.get(F.TILES) ?? []).map(([tx, tz, h, c]) => ({ tx: num(tx), tz: num(tz), heights: heightsOf(h), classes: new Uint8Array(c) }));
/** The node with tiles nearest the roots: `{ id, m, f }`, or null. `same(m)`: true for the record whose fields the caller
 *  has already, which are then not read (`f` null). */
function groundNode(copy, read, same = () => false) {
  // breadth first, each level's nodes in the order a walk from the last root and last child first takes them
  let level = Object.values(JSON.parse(copy.roots())).reverse();
  const seen = new Set();
  while (level.length) {
    const next = [];
    for (const hash of level) {
      if (seen.has(hash)) continue;
      seen.add(hash);
      const m = read(hash);
      if (!m) continue;
      if (holds(m, F.TILES)) {
        if (same(m)) return { id: idText(m.get(1)), m, f: null };
        const f = allFields(copy, m);
        if (f.has(F.TILES)) return { id: idText(m.get(1)), m, f };
      }
      next.push(...childrenOf(copy, m, read).reverse());
    }
    level = next;
  }
  return null;
}

/** How long a copy's heights are kept after an edit asked for them: they are megabytes (86 at 4 km a side). */
const HEIGHTS_KEPT_MS = 60_000;
const HEIGHTS = new WeakMap();
/** The open ground's id and heights, and nothing of what stands on it: `{ id, tileMm, tiles }`, never to be changed, or
 *  null. The tiles are read again only when they changed (their record's hash), so an edit that puts one thing on the
 *  ground does not read all of it, before and after. */
export function heightsOn(copy) {
  const was = HEIGHTS.get(copy), apart = (m) => { const h = (m.get(0) ?? []).find(([k]) => Number(k) === F.TILES)?.[1]; return h ? Buffer.from(h).toString('hex') : null; };
  const g = groundNode(copy, (h) => heldRecord(copy, h), (m) => was !== undefined && apart(m) === was.hash);
  if (!g) return null;
  clearTimeout(was?.timer);
  const tiles = g.f ? tilesOf(g.f) : was.tiles, tileMm = g.f ? num(g.f.get(TILE_SIZE)) : was.tileMm, hash = apart(g.m);
  if (hash) HEIGHTS.set(copy, { hash, tiles, tileMm, timer: setTimeout(() => HEIGHTS.delete(copy), HEIGHTS_KEPT_MS).unref() });
  return { id: g.id, tileMm, tiles };
}

/** The open ground and what stands on it, from the copy: its id and tiles, the place kind its places use, the things
 *  resting on it (with their facing and support, as a move must keep them) and the bodies standing on it.
 *  #8466: the ground is the node with tiles nearest the roots, and only its own children are read: what rests on it
 *  and its places. Nothing else of the copy is decoded (on Eden, 2,400 of 10,400 records). */
export function groundOf(copy) {
  const read = (h) => heldRecord(copy, h), ground = groundNode(copy, read);
  if (!ground) return null;
  const tiles = tilesOf(ground.f);
  const things = [], bodies = [], waters = new Map();
  let placeKind = null, extent = null;
  const mine = new Set();
  for (const hash of childrenOf(copy, ground.m, read).reverse()) {
    if (mine.has(hash)) continue;
    mine.add(hash);
    const c = childOf(copy, hash);
    if (!c || c.parent !== ground.id) continue;
    if (c.place) {
      placeKind ??= c.place.kind;
      if (c.place.water !== undefined) waters.set(c.id, { level: c.place.water }); // one at 0 m is a water too
      if (c.place.extent) extent = { id: c.id, outline: c.place.extent.map((p) => [...p]) };
    } else if (c.body) bodies.push({ id: c.id, position: [...c.body] });
    else if (c.thing) things.push({ id: c.id, position: [...c.thing.position], orientation: [...c.thing.orientation], support: { ...c.thing.support } });
  }
  return { id: ground.id, tileMm: num(ground.f.get(TILE_SIZE)), tiles, things, bodies, placeKind: placeKind ?? 'eden:place', waters, extent };
}

const pt = (v, what) => {
  const p = String(v ?? '').split(',').map(Number);
  if (p.length !== 2 || p.some((n) => !Number.isFinite(n))) throw Object.assign(new Error(`--${what} x,z in metres, not ${v}`), { code: 'land.flag' });
  return p;
};
const n = (v, what, lo, hi, d) => {
  if (v === undefined) {
    if (d === undefined) throw Object.assign(new Error(`--${what} is needed`), { code: 'land.flag' });
    return d;
  }
  const x = Number(v);
  if (!(x >= lo && x <= hi)) throw Object.assign(new Error(`--${what} is ${lo} to ${hi}, not ${v}`), { code: 'land.flag' });
  return x;
};
const r2 = (x) => Math.round(x * 100) / 100;
const circle = ([cx, cz], r, k = 24) => Array.from({ length: k }, (_, i) => [r2(cx + r * Math.cos((2 * Math.PI * i) / k)), r2(cz + r * Math.sin((2 * Math.PI * i) / k))]);
const box = (pts, pad) => {
  const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const [x0, x1, z0, z1] = [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...zs) - pad, Math.max(...zs) + pad];
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
};
const areaOf = (a) => {
  if (a.area !== undefined) return list(a.area, 'area', 3);
  if (a.rect !== undefined) {
    const [cx, cz, w, d] = String(a.rect).split(',').map(Number);
    if (![cx, cz, w, d].every(Number.isFinite) || w <= 0 || d <= 0) throw Object.assign(new Error('--rect cx,cz,w,d'), { code: 'land.flag' });
    return [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]];
  }
  if (a.circle !== undefined) {
    const [cx, cz, r] = String(a.circle).split(',').map(Number);
    if (![cx, cz, r].every(Number.isFinite) || r <= 0) throw Object.assign(new Error('--circle cx,cz,r'), { code: 'land.flag' });
    return circle([cx, cz], r);
  }
  if (a.path !== undefined) {
    const ring = courseOutline(list(a.path, 'path', 2), n(a.width, 'width', 1, 400));
    if (!ring) throw Object.assign(new Error('this path bends too sharply for its width, or meets itself'), { code: 'land.course' });
    return ring;
  }
  throw Object.assign(new Error('give --rect cx,cz,w,d, --circle cx,cz,r or --area \'[[x,z],...]\''), { code: 'land.flag' });
};
const inRing = (ring, x, z) => ring.reduce((c, [ax, az], i) => { const [bx, bz] = ring[(i + 1) % ring.length]; return (az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az) ? !c : c; }, false);
const centre = (pts) => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]);
/** The most points a landform's path holds (`packages/ground`). */
const PATH_MOST = 512;
/** `path` with a point every `step` metres and at each of its corners. */
const spaced = (path, step) => {
  const out = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(len / step));
    for (let j = 1; j <= k; j++) out.push([r2(a[0] + ((b[0] - a[0]) * j) / k), r2(a[1] + ((b[1] - a[1]) * j) / k)]);
  }
  return out;
};
/** A landform's path, a point every `step` metres (today's `resample`), so a channel's levels follow the ground; one longer than
 *  the points a landform holds takes them further apart, and goes to its end (#11583: a 2 km ditch stopped after 1.5). */
const resample = (path, step) => {
  if (path.length > PATH_MOST) throw Object.assign(new Error(`--path has ${path.length} points; at most ${PATH_MOST}`), { code: 'land.flag' });
  const out = spaced(path, step);
  return out.length > PATH_MOST ? resample(path, step * 1.05 * (out.length / PATH_MOST)) : out;
};

/** The level of a water in `area` whose banks it may not stand over: 0.2 m under the lowest, or the level asked for. */
const banksOf = (area, ground) => spaced([...area, area[0]], 3).map(([x, z]) => ground(x, z));
const levelIn = (area, a, ground, verb) => {
  const banks = banksOf(area, ground), low = Math.min(...banks), high = Math.max(...banks);
  const level = n(a.level, 'level', -100, 400, r2(low - 0.2));
  if (high - low > BANKS_RISE_M) throw Object.assign(new Error(`the ground round this ${verb} goes from ${r2(low)} to ${r2(high)} m; a ${verb} has one level, so its banks may differ by ${BANKS_RISE_M} m at most`), { code: 'land.steep' });
  if (level > low) throw Object.assign(new Error(`a level of ${level} m stands over the lowest bank, at ${r2(low)} m`), { code: 'land.over-bank' });
  return level;
};
/** The eight ways of the compass from due east (x), turning to the south (z). */
const TOWARD = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
/** How far an area reaches, `<x> by <z> m`. */
const sizeSaid = (area) => [0, 1].map((k) => { const v = area.map((p) => p[k]); return Math.round((Math.max(...v) - Math.min(...v)) * 10) / 10; }).join(' by ') + ' m';
const lengthOf = (path) => Math.round(path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0) * 10) / 10;

/** The landform (and its outline, and water) a verb makes, as today's `landOps` does; `ground(x, z)` is metres. */
export function landformOf(verb, given, ground, id) {
  const { land, words: a, read } = landSaid(given.land === verb ? given : Object.assign(Object.create(given), { land: verb }), (ring) => meanOf(banksOf(ring, ground)));
  const made = shapeOf(land, a, ground, id);
  // what makes the ground level may find it so
  return { ...made, level: ['flatten', 'level-over', 'grade', 'smooth', 'terrace', 'ramp'].includes(land), ...(read ? { says: `${read}: ${made.says}` } : {}) };
}
const meanOf = (v) => r2(v.reduce((s, x) => s + x, 0) / v.length);
/** The slope of `most` metres at the edge of an area, less in a small one: a quarter of its shorter side, so that its middle is flat. */
const fits = (area, most) => { const b = boxOf(area); return r2(Math.min(most, Math.max(0.5, Math.min(b[2] - b[0], b[3] - b[1]) / 4))); };
const slopeOf = (area, a) => n(a.edge, 'edge', 0.5, 60, fits(area, 4));
/** Heights and radii of raised ground by its name: least and most, and what it has when nobody says. */
const RISES = { knoll: [0.5, 15, 4, 5, 60, 18], hill: [5, 60, 25, 20, 300, 80], mountain: [40, 400, 180, 60, 1200, 200] };
/** `[height, radius, name]` of a knoll, a hill or a mountain. One smaller or larger than its name goes is made all the same: the
 *  number that was not given goes with the one that was, and the name says what it is by its size. */
function riseOf(verb, a) {
  const [h0, h1, high, r0, r1, wide] = RISES[verb], out = (v, lo, hi) => v !== undefined && !(Number(v) >= lo && Number(v) <= hi), between = (v, lo, hi) => r2(Math.min(hi, Math.max(lo, v)));
  const h = n(a.height, 'height', 0.5, 400, out(a.radius, r0, r1) ? between((Number(a.radius) * high) / wide, 0.5, 400) : high);
  const r = n(a.radius, 'radius', 1, 1200, out(a.height, h0, h1) ? between((Number(a.height) * wide) / high, 5, 1200) : wide);
  const by = h > 60 || r > 300 ? 'mountain' : h < 5 || (r < 20 && h <= RISES.knoll[1]) ? 'knoll' : 'hill'; // narrow and tall is no knoll
  return [h, r, (out(h, h0, h1) || out(r, r0, r1)) && by !== verb ? `${verb}, by its size a ${by},` : verb];
}
function shapeOf(verb, a, ground, id) {
  switch (verb) {
    // over an area, along a path: all of it, with a slope at its edge
    case 'raise-over': case 'lower-over': {
      const area = areaOf(a), amount = n(a.amount, 'amount', 0, 60, 3), edge = slopeOf(area, a), up = verb === 'raise-over';
      return { landform: { id, kind: 'plateau', area, h: up ? amount : -amount, edge }, outline: area, says: `the ground is ${up ? 'raised' : 'lowered'} by ${amount} m over ${sizeSaid(area)}, its outer ${edge} m a slope` };
    }
    case 'level-over': {
      const area = areaOf(a), c = centre(area), level = n(a.level, 'level', -200, 400, r2(ground(c[0], c[1]))), edge = slopeOf(area, a);
      return { landform: { id, kind: 'terrace', area, level, edge }, outline: area, says: `the ground is levelled to ${level} m over ${sizeSaid(area)}, its outer ${edge} m a slope` };
    }
    case 'raise-along': {
      const path = list(a.path, 'path', 2), amount = n(a.amount, 'amount', 0, 60, 3), w = n(a.width, 'width', 2, 400, 8) / 2;
      return { landform: { id, kind: 'ridge', path, w, h: amount, peak: 1 }, outline: box(path, w), says: `the ground is raised by ${amount} m along ${lengthOf(path)} m, less and less out to ${w} m on both sides` };
    }
    case 'grade': case 'ramp': {
      const ctrl = list(a.path, 'path', 2), path = resample(ctrl, 3), w = n(a.width, 'width', 1, 200, 4) / 2, edge = n(a.edge, 'edge', 0.5, 60, 3), from = path.map(([x, z]) => ground(x, z));
      const shape = (levels) => ({ landform: { id, kind: 'channel', path, levels: levels.map(r2), w, edge, mode: 'set' }, outline: box(path, w + edge) });
      if (verb === 'grade') {
        const level = a.level === undefined ? undefined : n(a.level, 'level', -200, 400);
        return { ...shape(from.map((_, k) => level ?? meanOf(from.slice(Math.max(0, k - 4), k + 5)))), says: `the ground is ${level === undefined ? 'evened out' : `levelled to ${level} m`} along ${lengthOf(ctrl)} m, ${2 * w} m wide` };
      }
      const flat = Math.abs(from.at(-1) - from[0]) < 0.3, up = a.height === undefined ? (flat ? 2 : r2(from.at(-1) - from[0])) : n(a.height, 'height', -60, 60);
      const steps = path.map((p, k) => (k ? Math.hypot(p[0] - path[k - 1][0], p[1] - path[k - 1][1]) : 0)), whole = steps.reduce((s, x) => s + x, 0);
      let far = 0;
      return { ...shape(steps.map((d) => from[0] + (up * (far += d)) / whole)), says: `a ramp ${lengthOf(ctrl)} m long and ${2 * w} m wide, ${Math.abs(up)} m ${up < 0 ? 'down' : 'up'} to its end at ${path.at(-1)}` };
    }
    // half way to the mean height round there
    case 'smooth': {
      const c = pt(a.at, 'at'), r = n(a.radius, 'radius', 1, 400, 12), rim = circle(c, r), amount = n(a.amount, 'amount', 0, 1, 0.5);
      const level = meanOf([c, ...circle(c, r / 2, 12), ...rim].map(([x, z]) => ground(x, z)));
      return { landform: { id, kind: 'brush', op: 'flatten', c, r, amount, level }, outline: rim, says: `the ground is evened out by ${Math.round(amount * 100)}% at ${c}, less and less out to ${r} m from there` };
    }
    case 'raise': case 'lower': case 'flatten': {
      const c = pt(a.at, 'at'), r = n(a.radius, 'radius', 1, 400, 12);
      const amount = verb === 'flatten' ? n(a.amount, 'amount', 0, 1, 1) : n(a.amount, 'amount', 0, 60, 3);
      const level = verb === 'flatten' ? n(a.level, 'level', -200, 400, r2(ground(c[0], c[1]))) : undefined;
      const does = verb === 'flatten' ? `levelled to ${level} m${amount < 1 ? `, by ${Math.round(amount * 100)}% of the way` : ''}` : `${verb === 'raise' ? 'raised' : 'lowered'} by ${amount} m`;
      return { landform: { id, kind: 'brush', op: verb, c, r, amount, ...(level !== undefined ? { level } : {}) }, outline: circle(c, r), says: `the ground is ${does} at ${c}, less and less out to ${r} m from there` };
    }
    case 'knoll': case 'hill': case 'mountain': {
      const [h, r, name] = riseOf(verb, a);
      const peak = a.peak === undefined ? 1 : n(a.peak, 'peak', 0.25, 6);
      if (a.path !== undefined) {
        const path = list(a.path, 'path', 2);
        return { landform: { id, kind: 'ridge', path, w: r, h, peak }, outline: box(path, r), says: `a ${name === verb ? `${verb} ridge` : `ridge, for a ${name}`} ${h} m high, ${lengthOf(path)} m long and ${2 * r} m across` };
      }
      const c = pt(a.at, 'at');
      return { landform: { id, kind: 'bump', c, r, h, peak }, outline: circle(c, r), says: `a ${name} ${h} m high and ${2 * r} m across, its middle at ${c}` };
    }
    case 'plateau': {
      const area = areaOf(a);
      const h = n(a.height, 'height', 0.5, 60, 4), edge = n(a.edge, 'edge', 0.5, 100, fits(area, 10));
      return { landform: { id, kind: 'plateau', area, h, edge }, outline: area, says: `a plateau ${h} m high, ${sizeSaid(area)}, its outer ${edge} m a slope` };
    }
    case 'terrace': {
      const area = areaOf(a), c = centre(area);
      const t = a.step !== undefined ? { step: n(a.step, 'step', 0.3, 20) } : { level: n(a.level, 'level', -200, 400, r2(ground(c[0], c[1]) + n(a.over, 'height', -60, 200, 0))) };
      const edge = n(a.edge, 'edge', 0.5, 60, fits(area, 4));
      return { landform: { id, kind: 'terrace', area, ...t, edge }, outline: area, says: `${t.step === undefined ? `a terrace level at ${t.level} m` : `terraces, a step of ${t.step} m each`}, ${sizeSaid(area)}, its outer ${edge} m a slope` };
    }
    case 'valley': case 'ditch': {
      const ctrl = list(a.path, 'path', 2), path = resample(ctrl, verb === 'ditch' ? 3 : 6);
      // the landform's `w` is to either side of its middle line: a floor `--width` wide was dug twice as wide (#11583)
      const depth = n(a.depth, 'depth', 0.2, 120, verb === 'ditch' ? 1 : 8), width = n(a.width, 'width', 0.5, 200, verb === 'ditch' ? 2.4 : 16), w = width / 2;
      const edge = n(a.edge, 'edge', 0.5, 60, verb === 'ditch' ? 0.8 : Math.min(60, Math.max(4, depth * 2.5)));
      const levels = path.map(([x, z]) => r2(ground(x, z) - depth));
      return { landform: { id, kind: 'channel', path, levels, w, edge, mode: 'cut' }, outline: box(path, w + edge), says: `a ${verb} ${depth} m deep and ${lengthOf(ctrl)} m long, its floor ${width} m wide` };
    }
    case 'cliff': {
      const path = list(a.path, 'path', 2);
      const h = n(a.height, 'height', -120, 200, 10), side = n(a.side, 'side', -1, 1, 1), steps = n(a.steps, 'steps', 1, 12, 1);
      if (Math.abs(side) !== 1) throw Object.assign(new Error(`--side is 1 or -1, not ${a.side}`), { code: 'land.flag' });
      if (!Number.isInteger(steps)) throw Object.assign(new Error(`--steps is a whole number, 1 to 12, not ${a.steps}`), { code: 'land.flag' });
      const w = n(a.width, 'width', 0, 400, 30), v = [path.at(-1)[0] - path[0][0], path.at(-1)[1] - path[0][1]];
      const to = TOWARD[(Math.round(Math.atan2(side * v[0], -side * v[1]) / (Math.PI / 4)) + 8) % 8]; // the side that goes up, by the compass
      return { landform: { id, kind: 'cliff', path, h, side, face: n(a.face, 'face', 0.5, 60, 3), steps, w }, outline: box(path, w + 12), says: `a cliff ${Math.abs(h)} m high and ${lengthOf(path)} m long, ${Math.hypot(...v) < 0.01 ? 'one' : `its ${to}`} side ${h < 0 ? 'down' : 'up'}, level for ${w} m behind the edge${steps > 1 ? `, in ${steps} steps` : ''}` };
    }
    case 'pond': case 'lake': {
      const area = areaOf(a), c = centre(area);
      // one asked for by its kind (`water.mjs`) keeps the banks' rule and says its size
      const even = a.banks === 'even', level = even ? levelIn(area, a, ground, verb) : n(a.level, 'level', -100, 400, r2(ground(c[0], c[1]) - 0.2));
      const depth = n(a.depth, 'depth', 0.2, 60, verb === 'pond' ? 1.2 : 4);
      return { landform: { id, kind: 'carve', area, bed: r2(level - depth), edge: n(a.edge, 'edge', 0.5, 60, fits(area, verb === 'pond' ? 2 : 6)) }, outline: area, water: { level }, says: `a ${verb}${even ? ` ${sizeSaid(area)}` : ''}, its water at ${level} m over a bed ${depth} m deep` };
    }
    // #11054: one water has one level, so the ground along its course may rise only a little
    case 'river': case 'channel': {
      const width = n(a.width, 'width', 2, 60, verb === 'river' ? 6 : 4);
      const area = a.path === undefined ? areaOf(a) : courseOutline(list(a.path, 'path', 2), width, { bends: verb === 'river' });
      if (!area) throw Object.assign(new Error(`this course bends too sharply for a ${verb} ${width} m wide, or meets itself`), { code: 'land.course' });
      const level = levelIn(area, a, ground, verb);
      const depth = n(a.depth, 'depth', 0.2, 60, verb === 'river' ? 1.2 : 1);
      return { landform: { id, kind: 'carve', area, bed: r2(level - depth), edge: n(a.edge, 'edge', 0.5, 60, verb === 'river' ? 2 : 1) }, outline: area, water: { level }, says: `a ${verb} ${a.path === undefined ? sizeSaid(area) : `${lengthOf(list(a.path, 'path', 2))} m long and ${width} m wide`}, its water at ${level} m over a bed ${depth} m deep` };
    }
    default: throw Object.assign(new Error(`${verb} is no landform`), { code: 'land.verb' });
  }
}

const COMPASS = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0], ne: [1, -1], nw: [-1, -1], se: [1, 1], sw: [-1, 1] };
const WORDS = { north: 'n', south: 's', east: 'e', west: 'w', northeast: 'ne', northwest: 'nw', southeast: 'se', southwest: 'sw' };
const boxOf = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

/** The bounds ([x0, z0, x1, z1] m) `expand <m>` or `land extend` asks for, from the world's extent now `cur`. */
export function boundsOf(a, cur) {
  if (a.land !== 'extend') {
    const h = n(a.extent, 'extent', 1, 16000) / 2;
    return [Math.min(cur[0], -h), Math.min(cur[1], -h), Math.max(cur[2], h), Math.max(cur[3], h)];
  }
  if (a.bounds !== undefined) {
    const b = String(a.bounds).split(',').map(Number);
    if (b.length !== 4 || !b.every(Number.isFinite) || !(b[2] > b[0] && b[3] > b[1])) throw Object.assign(new Error('--bounds x0,z0,x1,z1 in metres'), { code: 'land.flag' });
    return [Math.min(cur[0], b[0]), Math.min(cur[1], b[1]), Math.max(cur[2], b[2]), Math.max(cur[3], b[3])];
  }
  const k = String(a.toward ?? '').toLowerCase().replace(/[^a-z]/g, ''), dir = COMPASS[k] ?? COMPASS[WORDS[k] ?? ''];
  if (!dir) throw Object.assign(new Error('extend needs --toward n, s, e, w, ne, nw, se or sw, and --metres'), { code: 'land.flag' });
  const d = n(a.metres, 'metres', 1, 8000);
  return [cur[0] - (dir[0] < 0 ? d : 0), cur[1] - (dir[1] < 0 ? d : 0), cur[2] + (dir[0] > 0 ? d : 0), cur[3] + (dir[1] > 0 ? d : 0)];
}

/** The batch that grows the open ground (`expand <m>`, `land extend`): the new tiles as rows, the extent place
 *  made or its outline set, and a move for each thing resting off the old tiles whose ground the new ones raise. */
export function extentOps(g, a) {
  const side = g.tileMm / 1000;
  const tb = boxOf(g.tiles.flatMap((t) => [[t.tx * side, t.tz * side], [(t.tx + 1) * side, (t.tz + 1) * side]]));
  const cur = g.extent?.outline.length ? boxOf(g.extent.outline) : tb;
  let b;
  try { b = boundsOf(a, cur); } catch (e) { return no(e.code ?? 'land.flag', e.message); }
  if (b[2] - b[0] > 16000 || b[3] - b[1] > 16000) return no('land.flag', `the world would be ${b[2] - b[0]} by ${b[3] - b[1]} m; each side at most 16000 m`);
  // Sized before it is made: the new tiles go in one edit, as rows (the old ones are not sent again).
  const r = tileRange(g.tiles, g.tileMm, b), old = tileRange(g.tiles);
  const count = (r[2] - r[0] + 1) * (r[3] - r[1] + 1) - (old[2] - old[0] + 1) * (old[3] - old[1] + 1);
  const perTile = g.tiles[0].heights.length * 4 + g.tiles[0].classes.length + 16;
  if (count * perTile > EDIT_BYTES) {
    const most = Math.floor(EDIT_BYTES / perTile);
    return no('expand.too-large', `the world would grow by ${count} tiles of ${side} m (${Math.round((count * perTile) / 1e5) / 10} MB); one edit adds at most ${most}: grow it in steps`);
  }
  const added = grownTiles(g.tiles, g.tileMm, b);
  if (!added.length && b.every((v, k) => v === cur[k])) return no('expand.nothing', `the world already reaches [${cur.join(', ')}] m`);
  const outside = (p) => heightAt(g.tiles, g.tileMm, p[0], p[2]) === null;
  const under = g.bodies.filter((x) => outside(x.position) && (heightAt(added, g.tileMm, x.position[0], x.position[2]) ?? 0n) !== 0n);
  if (under.length) return no('edit.terrain-under-soul', under.map((x) => `${x.id} stands at (${Number(x.position[0]) / 1e6}, ${Number(x.position[2]) / 1e6}) m, where the new ground is not at 0`).join('; '));
  const outline = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, z]) => [Math.round(x * 1000), Math.round(z * 1000)]);
  const hexOf = (u) => ({ hex: Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString('hex') });
  const ops = [
    { op: 'rows', node: g.id, field: F.TILES, rows: added.map((t) => [t.tx, t.tz, hexOf(t.heights), hexOf(t.classes)]) },
    g.extent
      ? { op: 'set', node: g.extent.id, field: F.OUTLINE, value: outline }
      : { op: 'place', name: 1, kind: g.placeKind, in: g.id, at: [0, 0, 0], fields: { [F.OUTLINE]: outline, [F.PLACE_OF]: EXTENT } },
  ];
  for (const th of g.things) {
    if (!outside(th.position)) continue;
    const rise = heightAt(added, g.tileMm, th.position[0], th.position[2]) ?? 0n;
    if (rise !== 0n) ops.push({ op: 'move', node: th.id, atUm: [Number(th.position[0]), Number(th.position[1] + rise), Number(th.position[2])], orientation: th.orientation, support: th.support });
  }
  if (ops.length > OPS_MOST) return no('land.too-many-things', `${ops.length - 2} things rest where the new ground rises; one edit moves at most ${OPS_MOST - 2}`);
  return { ops, says: `the world reaches [${b.join(', ')}] m: ${added.length} new tile(s) of ${side} m, ${g.tiles.length + added.length} in all` };
}

const boxAt = ([x, z], [hx, hz], yaw) => [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([u, k]) => [x + u * Math.cos(yaw) + k * Math.sin(yaw), z - u * Math.sin(yaw) + k * Math.cos(yaw)]);
/** The pieces of `line`, as boxes `half` metres to either side of it. */
const along = (line, half) => line.slice(1).map((b, i) => { const a = line[i], v = [b[0] - a[0], b[1] - a[1]]; return boxAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [half, Math.hypot(...v) / 2], Math.atan2(v[0], v[1])); });
/** How high over the ground what is drawn is looked at, mm: a body's height beside a water, more for a bridge, which Souls
 *  walk with their heads that much higher (under a tree's crown there is room for a pond, not for a bridge). */
const FOOT_MM = 2000, BRIDGE_MM = 4000;
/** The round foot a kind is drawn with, `{ at: [x, z], r }` m, where the one shape of it that comes under `high` is round
 *  and upright; null for any other. A hill 80 m to every side states a square of 200 m as its size, and a bridge beside it
 *  was refused (soulsimulation/soulsimulation#11583). */
function roundFoot(entry, high) {
  const low = shapesOf(entry).filter((s) => shapeBox(s).lo[1] < high), [s] = low;
  if (low.length !== 1 || s.pitch || s.roll || !Array.isArray(s.at)) return null;
  const h = s.h ?? 1000, foot = s.r ?? 500;
  const side = s.kind === 'lathe' ? s.profile : s.kind === 'cone' ? [[foot, -h / 2], [0, h / 2]] : s.kind === 'cyl' ? [[foot, -h / 2], [s.r2 ?? foot, h / 2]] : null;
  const [sx, sy, sz] = Array.isArray(s.scale) ? s.scale.map((v) => Number(v) / 1000) : [1, 1, 1];
  if (!side?.length || sx !== sz) return null;
  // the widest it is up to that height, where a line of its outline crosses it too
  const at = side.map(([r, y]) => [r * sx, s.at[1] + y * sy]), wide = at.filter(([, y]) => y <= high).map(([r]) => r);
  for (let i = 1; i < at.length; i++) { const [[a, y], [b, z]] = [at[i - 1], at[i]]; if ((y <= high) !== (z <= high)) wide.push(a + ((b - a) * (high - y)) / (z - y)); }
  return { at: [s.at[0] / 1000, s.at[2] / 1000], r: Math.max(...wide) / 1000 };
}
/** The ground a thing takes, as outlines ([[x, z], ...] m): its boxes as it is turned; along its line, for a hedge or a fence;
 *  by the round foot its kind is drawn with, else its kind's own size, where it has no boxes; else half a metre about its middle. None for what is laid flat along a line
 *  or over an area (a road, a meadow). `plan`: `space.mjs`'s `planOf`. */
export function footprints(plan, entry, high = FOOT_MM) {
  if (plan.line) return plan.solid ? along(plan.line, Math.max(plan.off, 0.1)) : [];
  if (plan.solid) return [boxAt(plan.centre, plan.half, plan.yaw)];
  if (plan.outline) return [];
  const size = entry?.geometry?.bounds_mm, by = plan.scale ?? 1, foot = roundFoot(entry, high / by);
  // the circle's corners lie just outside it, so its sides are never inside the round
  if (foot) return [circle(boxAt(plan.centre, foot.at.map((v) => v * by), plan.yaw)[2], (foot.r * by) / Math.cos(Math.PI / 24))];
  return [boxAt(plan.centre, Array.isArray(size) ? [(size[0] * by) / 2000, (size[2] * by) / 2000] : plan.half, plan.yaw)];
}
/** What is on the open ground: `[{ id, kind, x, z, prints, laid }]`: `prints` as `footprints` gives them, `laid` the outlines
 *  of what is laid flat (a road, a court, a water that is a thing), but not of what grows as cover. `plans()` is the copy's
 *  plan and the kinds' entries; without it a thing is half a metre about its middle. */
function standing(copy, g, plans, high) {
  const { space, entries } = plans?.() ?? {}, entryOf = new Map(Object.values(entries ?? {}).map((e) => [plainKind(e?.kind), e])), read = (h) => heldRecord(copy, h), out = [];
  const at = new Map(g.things.map((t) => [t.id, t.position])), metres = (f, n) => { const p = f.get(n); return p?.length > 1 ? p.map(([x, z]) => [num(x) / 1000, num(z) / 1000]) : null; };
  for (const hash of new Set(childrenOf(copy, groundNode(copy, read).m, read))) {
    const c = childOf(copy, hash), p = c && at.get(c.id);
    if (!p) continue;
    const m = read(hash), kind = plainKind(m.get(2)), entry = entryOf.get(kind), flat = holds(m, F.OUTLINE) || holds(m, LINE), f = flat ? allFields(copy, m) : null;
    const plan = space?.planOf(c.id) ?? { centre: [Number(p[0]) / 1e6, Number(p[2]) / 1e6], half: [0.25, 0.25], yaw: 0, solid: false, off: 0, outline: flat ? metres(f, F.OUTLINE) : null, line: flat ? metres(f, LINE) : null };
    const cover = entry?.ground && !(flat && f.has(F.WATER_LEVEL));
    out.push({ id: c.id, kind, x: plan.centre[0], z: plan.centre[1], prints: footprints(plan, entry, high), laid: cover ? [] : [...(plan.outline ? [plan.outline] : []), ...(plan.line ? along(plan.line, 1) : [])] });
  }
  return out;
}
const boxes = new WeakMap();
/** Whether two outlines overlap; the boxes round them first, kept, for a search asks it of every thing hundreds of times. */
const meets = (p, q) => {
  const [a, b] = [p, q].map((ring) => { let v = boxes.get(ring); if (!v) boxes.set(ring, v = [0, 1].flatMap((i) => { const c = ring.map((x) => x[i]); return [Math.min(...c), Math.max(...c)]; })); return v; });
  return a[0] <= b[1] && b[0] <= a[1] && a[2] <= b[3] && b[2] <= a[3] && overlap(p, q);
};
const inWay = (all, ring) => all.filter((t) => t.prints.some((p) => meets(p, ring)));
/** `ring` with a metre round it, each side of it moved out: the ground the bed's edge may change. */
const wider = (ring) => {
  const r = ring.filter((p, i) => Math.hypot(p[0] - ring.at(i - 1)[0], p[1] - ring.at(i - 1)[1]) > 1e-6), turn = Math.sign(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
  const away = r.map((p, i) => { const q = r[(i + 1) % r.length], d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d); return [(turn * d[1]) / l, (-turn * d[0]) / l]; });
  return r.map((p, i) => { const a = away.at(i - 1), b = away[i], k = 1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k]; });
};
/** What of a landform's flags says where, the first one given; and those that say how large, as a command that is offered names them. */
const WHERE = ['area', 'path', 'rect', 'circle', 'at', 'near'], HOW_LARGE = ['radius', 'size', 'width', 'height', 'depth', 'amount', 'by', 'level', 'edge', 'step'];
/** The words of a landform asked for `dx`, `dz` metres further on: `[words of the request, () => the command]`. */
function furtherOn(a, dx, dz) {
  const by = ([x, z]) => [r2(x + dx), r2(z + dz)], words = Object.create(a), said = [];
  if (a.path !== undefined) said.push(`--path '${words.path = JSON.stringify(list(a.path, 'path', 2).map(by))}'`);
  else if (a.area !== undefined) { words.area = JSON.stringify(list(a.area, 'area', 3).map(by)); said.push(a.spot === undefined ? `--area '${words.area}'` : `--at ${by(pt(a.spot, 'at'))} --size ${a.span}`); }
  else for (const f of ['rect', 'circle']) if (a[f] !== undefined) { const [x, z, ...size] = String(a[f]).split(',').map(Number); said.push(`--${f} ${words[f] = [...by([x, z]), ...size].join(',')}`); }
  if (!said.length) { words.at = by(pairOf(a.at ?? a.near, 'at')).join(','); said.push(`--at ${words.at}`); }
  return [words, () => {
    for (const f of HOW_LARGE) if (a[f] !== undefined) said.push(`--${f} ${a[f]}`);
    if (typeof a.title === 'string' && a.title !== a.land) said.push(`--title ${quotedWords(a.title)}`);
    if (a.flood) said.push('--flood');
    return [a.kind ? `place ${a.kind}` : `land ${a.land}`, ...said].join(' ');
  }];
}
/** The same landform on the nearest free ground, as `furtherOn` has it, or null: on the ground's tiles, a water's level
 *  enough, with no thing, road, Soul or water in it; from `least` metres away, and `most` at most. */
function elsewhere(copy, g, a, metres, all, least = 4, most = 80) {
  const read = (h) => heldRecord(copy, h), rings = childrenOf(copy, groundNode(copy, read).m, read).map((h) => childOf(copy, h)?.place?.ring).filter((r) => r?.length > 2);
  const tiles = new Set(g.tiles.map((t) => `${t.tx},${t.tz}`)), side = g.tileMm / 1000, on = ([x, z]) => tiles.has(`${Math.floor(x / side)},${Math.floor(z / side)}`);
  const points = g.bodies.map((t) => [Number(t.position[0]) / 1e6, Number(t.position[2]) / 1e6]);
  for (let far = least; far <= most; far += 4) for (let k = 0; k < 16; k++) {
    const [words, said] = furtherOn(a, Math.round(far * Math.cos((k * Math.PI) / 8)), Math.round(far * Math.sin((k * Math.PI) / 8)));
    let ring;
    try { ring = landformOf(a.land, Object.assign(Object.create(words), { banks: 'even' }), metres, 'l').outline; } catch { continue; }
    if (!ring.every(on) || points.some(([x, z]) => inRing(ring, x, z))) continue;
    const room = wider(ring);
    if (inWay(all, room).length || all.some((t) => t.laid.some((p) => meets(p, room)))) continue;
    if (rings.some((w) => meets(w, room))) continue;
    return [words, said];
  }
  return null;
}
/** `--near <id>`: the landform beside that thing, a Soul or a place, on the nearest ground where it covers nothing. */
function besideOf(copy, g, a, metres, plans) {
  const id = String(a.near), all = standing(copy, g, plans), t = all.find((x) => x.id === id), body = g.bodies.find((b) => b.id === id), ring = t || body ? null : ringOf(copy, id), plan = t || body || ring ? null : plans?.()?.space?.planOf(id);
  const c = t ? [t.x, t.z] : body ? [Number(body.position[0]) / 1e6, Number(body.position[2]) / 1e6] : ring ? centre(ring) : plan?.centre;
  if (!c) return no('land.near', `nothing here has the id ${id}: --near <id> or x,z; \`where <name>\` finds a thing's id`);
  const there = Object.assign(Object.create(a), { near: undefined, at: c.map(r2).join(',') }), size = boxOf(landformOf(a.land, there, metres, 'l').outline), reach = Math.hypot(size[2] - size[0], size[3] - size[1]) / 2;
  const free = elsewhere(copy, g, there, metres, all, 2, reach + 80);
  return free ? { words: free[0], says: `beside ${id}, round ${free[0].at}` } : no('land.things-there', `no free ground for it within ${Math.round(reach + 80)} m of ${id}: a smaller one may fit; --at x,z puts it where you say, and what stands there goes up or down with the ground`);
}

/** A record with its keys in one order, so that two of the same content are the same text. */
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
/** A definition's record, or null: one the world wrote itself, for a kind a release gave it, holds none. */
const recordIn = (bytes) => { try { return JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { return null; } };
/** The waters on the open ground `id`, with their outlines, in metres; and the full names of the creator's kinds that hold `record`. */
function watersAndKinds(copy, id) {
  const read = (h) => heldRecord(copy, h), waters = [], records = new Map();
  for (const root of Object.values(JSON.parse(copy.roots()))) {
    const m = read(root);
    for (const h of m ? childrenOf(copy, m, read) : []) {
      const c = read(h);
      if (c && plainKind(c.get(2)) === 'souls:kind') { const f = allFields(copy, c), r = recordIn(f.get(2)); if (r) records.set(JSON.stringify(sorted(r)), String(f.get(1))); }
    }
  }
  const ground = groundNode(copy, read);
  for (const h of childrenOf(copy, ground.m, read)) {
    const c = read(h);
    if (!c || idText(c.get(3) ?? []) !== id || !holds(c, F.WATER_LEVEL)) continue;
    const f = allFields(copy, c), ring = f.get(F.OUTLINE);
    if (ring?.length > 2) waters.push({ outline: ring.map(([x, z]) => [num(x) / 1000, num(z) / 1000]), level: num(f.get(F.WATER_LEVEL)) / 1000 });
  }
  return { waters, records };
}

const BRIDGE = 'eden:bridge';
/** Whether this world walks its own bridge along the line it is laid on (soulsimulation/soulsimulation#11070; `walks`: `walksServed`). */
const walksItsLine = (plans) => Boolean(plans?.().walks?.includes(BRIDGE));
/** `line` with `by` metres more at each of its ends. */
const longer = (line, by) => {
  const on = (p, q) => { const k = by / Math.hypot(p[0] - q[0], p[1] - q[1]); return [p[0] + (p[0] - q[0]) * k, p[1] + (p[1] - q[1]) * k]; };
  return [on(line[0], line[1]), ...line.slice(1, -1), on(line.at(-1), line.at(-2))];
};
const titleOf = (a) => (typeof a.title === 'string' && a.title.trim() ? a.title.trim() : 'bridge');

/** #11069: the batch that lays a bridge. Its kind first, as an edit of its own (`only: 'kind'`; `bridge.kind-here` when the
 *  world has this very one): the engine gives a thing its floor only when its kind stood in the world before. A check takes
 *  both together. */
function bridgeOps(copy, g, a, ground, plans) {
  let b, bent, records, waters;
  try {
    const found = watersAndKinds(copy, g.id), path = a.path !== undefined ? list(a.path, 'path', 2) : null;
    ({ records, waters } = found);
    const asked = { ...(path ? { path } : { at: pt(a.at, 'at') }), ...(a.metres !== undefined ? { length: n(a.metres, 'metres', 1, 60) } : {}),
      ...(a.width !== undefined ? { width: n(a.width, 'width', 0, 100) } : {}), ...(a.height !== undefined ? { height: n(a.height, 'height', 0, 100) } : {}) };
    if (path && bentBy(path) && walksItsLine(plans)) bent = bentBridge(asked, { waters });
    else b = bridgeOf(asked, { ground, waters });
  } catch (e) { return no(e.code ?? 'land.flag', e.message); }
  // what stands on its way, with a metre to step on it at each end; what floats on the water stays under it
  const ways = bent ? along(longer(bent.path, 1), bent.width / 2) : [boxAt([b.at[0], b.at[2]], [b.width / 2, b.length / 2 + 1], b.yaw)];
  const floats = (t) => t.prints.every((p) => waters.some((w) => p.every(([x, z]) => inRing(w.outline, x, z)))), all = standing(copy, g, plans, BRIDGE_MM);
  const on = [...new Set(ways.flatMap((way) => inWay(all, way)))].filter((t) => !floats(t));
  if (on.length) return no('bridge.things-there', `${on.length} thing(s) stand on its way: ${on.slice(0, 4).map((t) => `${t.kind} ${t.id}, at ${r2(t.x)},${r2(t.z)}`).join('; ')}${on.length > 4 ? '; ...' : ''}`);
  if (bent) {
    if (a.only === 'kind') return no('bridge.kind-here', BRIDGE);
    const laid = shapeOps(BRIDGE, { path: JSON.stringify(bent.path), width: bent.width, fields: { [NAME]: { words: titleOf(a) } } }, g.id);
    return laid.ok === false ? laid : { ...laid, says: `a bridge along ${bent.path.length} points, ${bent.width} m wide, which Souls walk along its bends` };
  }
  const entry = JSON.stringify(b.record), has = records.get(JSON.stringify(sorted(b.record))), title = titleOf(a);
  if (a.only === 'kind') return has ? no('bridge.kind-here', has) : { ops: [{ op: 'define', name: 1, entry }], says: `the kind ${b.record.kind}` };
  if (a.only === 'bridge' && !has) return no('bridge.kind-late', `${b.record.kind} is made, and this copy of the world has not got it yet`);
  return {
    ops: [...(has ? [] : [{ op: 'define', name: 2, entry }]),
      { op: 'place', name: 1, kind: has ?? { defined: 2 }, in: g.id, atUm: b.at.map((v) => Math.round(v * 1e6)), orientation: quatOfYaw(b.yaw), fields: { [NAME]: { words: title } } }],
    says: b.says,
  };
}

/** What the ground does in words, from its heights: the most it rises and falls. What was asked for is not always reached: a
 *  plateau whose slopes meet stays lower, a ditch narrower than the ground's own points is shallower. */
function measured(before, after) {
  const was = new Map(before.map((t) => [`${t.tx},${t.tz}`, t]));
  let up = 0, down = 0;
  for (const t of after) {
    const b = was.get(`${t.tx},${t.tz}`);
    if (!b || b === t) continue;
    for (let i = 0; i < t.heights.length; i++) { const d = t.heights[i] - b.heights[i]; if (d > up) up = d; else if (-d > down) down = -d; }
  }
  const said = [[up, 'rises'], [down, 'falls']].filter(([mm]) => mm >= 5).map(([mm, how]) => `${how} ${r2(mm / 1000)} m`);
  return said.length ? `${said.join(' and ')} at most` : 'changes by less than 1 cm';
}
/** A water's level against its own banks and bed, where one of them is not as a water has it; else ''. */
function levelSaid(level, ring, ground) {
  if (!(ring?.length > 2)) return '';
  const low = Math.min(...banksOf(ring, ground)), [x0, z0, x1, z1] = boxOf(ring);
  if (level > low + 0.01) return `, ${r2(level - low)} m over its lowest bank, so it stands higher than the ground beside it; at ${r2(low - 0.2)} m it lies within its banks`;
  let bed = Infinity;
  for (let i = 0; i <= 24; i++) for (let k = 0; k <= 24; k++) { const p = [x0 + ((x1 - x0) * i) / 24, z0 + ((z1 - z0) * k) / 24]; if (inRing(ring, ...p)) bed = Math.min(bed, ground(...p)); }
  return level < bed ? `, under its bed, which lies at ${r2(bed)} m: no water is seen` : `, ${r2(level - bed)} m deep at most`;
}
/** The outline of `id` on the open ground, metres; null when the copy holds none. `place`: of a place alone (a water, a landform,
 *  a named one), and not of what is laid on the ground, a road or a lawn. */
function ringOf(copy, id, place = false) {
  const read = (h) => heldRecord(copy, h);
  for (const h of childrenOf(copy, groundNode(copy, read).m, read)) { const c = childOf(copy, h); if (c?.id !== id || (place && !c.place)) continue;
    const ring = (allFields(copy, read(h)).get(F.OUTLINE) ?? []).map(([x, z]) => [num(x) / 1000, num(z) / 1000]);
    return ring.length > 2 ? ring : null;
  }
  return null;
}

/** The words of a request as a plain object, without asking for any of them: what nobody asks for is refused by name (`unread.mjs`). */
function given(a) {
  const out = {};
  for (let o = a; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) for (const k of Object.keys(o)) if (!(k in out)) out[k] = Object.getOwnPropertyDescriptor(o, k).value;
  return out;
}
/** The buildings on the open ground, as the world counts them. */
function buildingsOn(copy) { const read = (h) => heldRecord(copy, h); return buildingsAmong(copy, childrenOf(copy, groundNode(copy, read).m, read), read); }
/** The shapes that are as good a little further on; the others are about the very ground they were asked for on. */
const ANYWHERE = new Set(['knoll', 'hill', 'mountain', 'plateau', 'pond', 'lake', 'river', 'channel']);
/** Ground left between a water made to keep clear of a building and its walls, m: a door may be on that side. */
const SHORE_M = 2;
/** What to make instead of a landform that reaches the buildings `hit` (`clear.mjs`): beside it only on the ground's tiles, clear of
 *  Souls and waters, and where there is such ground, of all things and roads too. `inside`: the place it was asked for in. */
function keepingClear(copy, g, a, { land, made, make, metres, plans, buildings, hit, inside }) {
  const read = (h) => heldRecord(copy, h), tiles = new Set(g.tiles.map((t) => `${t.tx},${t.tz}`)), side = g.tileMm / 1000, on = ([x, z]) => tiles.has(`${Math.floor(x / side)},${Math.floor(z / side)}`);
  const waters = watersAndKinds(copy, g.id).waters.map((w) => w.outline), points = g.bodies.map((t) => [Number(t.position[0]) / 1e6, Number(t.position[2]) / 1e6]);
  const all = standing(copy, g, plans), dry = made.water && !a.flood, round = (by) => buildings.map(({ box: [x0, z0, x1, z1] }) => [[x0 - by, z0 - by], [x1 + by, z0 - by], [x1 + by, z1 + by], [x0 - by, z1 + by]]), walls = round(0), shores = round(SHORE_M);
  const shape = (words) => { try { return landformOf(land, words, metres, made.landform.id); } catch { return null; } };
  const judge = (words) => {
    const m = shape(words);
    let out;
    try { out = m && make(m); } catch { return null; }
    if (!out?.patched) return null;
    const changed = changedCells(g.tiles, out.tiles, g.tileMm);
    return { made: m, out, changed, souls: bodiesUnder(changed, g.bodies, BODY_REACH_UM).length, hit: [...onChanged(changed, buildings), ...(made.water ? buildings.filter((_, i) => meets(shores[i], m.outline)) : []), ...(dry ? inWay(all, m.outline) : [])] };
  };
  const clear = (things) => (words) => {
    const ring = shape(words)?.outline;
    if (!ring?.every(on) || points.some(([x, z]) => inRing(ring, x, z))) return false;
    const room = wider(ring), meet = (p) => meets(p, room);
    return !walls.some(meet) && !waters.some(meet) && !(things && (inWay(all, room).length || all.some((t) => t.laid.some(meet))));
  };
  const [x0, z0, x1, z1] = boxOf(made.outline), how = { outline: made.outline, judge, further: furtherOn, most: ANYWHERE.has(land) && !inside ? Math.max(80, Math.hypot(x1 - x0, z1 - z0)) : 0 };
  const found = clearOf(a, hit, { ...how, free: clear(true) });
  return found.beside || !how.most || found.smaller?.keeps >= KEEPS ? found : { smaller: found.smaller, beside: clearOf(a, hit, { ...how, free: clear(false) }).beside };
}

/** Shapes that change the ground there is: near a place on it means that place, and not beside it as a new hill or water goes. */
const WHAT_IS = ['raise', 'lower', 'flatten', 'fill', 'smooth'];
/** What the change from `was` to `now` (both `(x, z)` in metres) does to the waters it covers: each stays, at its level, and is not
 *  seen where the ground stands over it. In words, or ''. */
function coveredSaid(copy, g, outline, was, now) {
  const said = [], box = boxOf(outline);
  for (const [id, { level }] of g.waters) {
    const ring = ringOf(copy, id);
    if (!ring) continue;
    const [x0, z0, x1, z1] = boxOf(ring);
    if (x0 > box[2] || x1 < box[0] || z0 > box[3] || z1 < box[1]) continue;
    let before = 0, after = 0;
    for (let i = 0.5; i < 40; i++) for (let k = 0.5; k < 40; k++) {
      const p = [x0 + ((x1 - x0) * i) / 40, z0 + ((z1 - z0) * k) / 40];
      if (inRing(ring, ...p)) { before += level / 1000 > was(...p); after += level / 1000 > now(...p); }
    }
    if (before && !after) said.push(`water ${id} is still there, under the ground: \`remove ${id}\` takes it away`);
    else if (after < 0.95 * before) said.push(`water ${id} is still there, seen over ${Math.max(1, Math.round((100 * after) / before))}% of where it was: \`remove ${id}\` takes it away`);
  }
  return said.length ? `; ${said.join('; ')}` : '';
}

/** The batch a land verb makes on `copy` (`a` its flags, `a.land` the verb and `a.ref`), or `expand`'s (`a.verb`,
 *  `a.extent`); or a refusal by name. `plans`: as `standing` takes them. */
export function landOps(copy, a, plans = null) {
  const g = groundOf(copy);
  if (!g || !g.tiles.length || !g.tileMm) {
    if (!a.kind) return no('land.no-ground', 'this world has no open ground with tiles');
    // no ground to dig: laid as a mark on the ground, as it always was there, and said
    if (a.land === 'bridge' && a.only === 'kind') return no('bridge.kind-here', a.kind); // one edit, not a second bridge
    const f = ['path', 'area', 'rect', 'circle'].find((k) => a[k] !== undefined), title = typeof a.title === 'string' && a.title.trim() && a.title !== a.land ? a.title.trim() : null;
    const laid = shapeOps(a.kind, { [f]: a[f], ...(f === 'path' ? { width: a.width ?? 6 } : {}), ...(a.in !== undefined ? { in: a.in } : {}), ...(title ? { fields: { [NAME]: { words: title } } } : {}) }, g?.id);
    return laid.ok === false ? laid : { ...laid, says: `${laid.says}: ${a.land === 'bridge' && walksItsLine(plans) ? 'Souls walk it along its line' : a.land === 'bridge' ? 'a picture that carries nobody, for this world\'s ground has no heights to stand a bridge on' : 'a mark on the ground and no water, for this world\'s ground cannot be dug, and Souls walk across it'}` };
  }
  if (a.verb === 'expand') return extentOps(g, a);
  let land;
  try { land = landName(a.land); } catch (e) { return no(e.code, e.message); }
  if (land === 'extend') return extentOps(g, Object.assign(Object.create(a), { land }));
  const metresOn = (tiles) => (x, z) => Number(heightAt(tiles, g.tileMm, BigInt(Math.round(x * 1e6)), BigInt(Math.round(z * 1e6))) ?? 0n) / 1e6, metres = metresOn(g.tiles);
  if (land === 'water') {
    const w = g.waters.get(String(a.ref ?? ''));
    if (!w) return no('land.no-water', `water <id of a pond, lake or river under the open ground>, not ${a.ref ?? 'nothing'}`);
    let level;
    try { level = a.level !== undefined ? n(a.level, 'level', -100, 400) : w.level / 1000 + n(a.by, 'by', -60, 60); } catch (e) { return no(e.code, e.message); }
    return { ops: [{ op: 'set', node: a.ref, field: F.WATER_LEVEL, value: Math.round(level * 1000) }], says: `the water's level is ${r2(level)} m${levelSaid(level, ringOf(copy, String(a.ref)), metres)}` };
  }
  // `--in` a place on the ground is its outline, or a spot in it; `--near <id>` is beside that thing
  const where = WHERE.find((k) => a[k] !== undefined), within = a.in !== undefined && String(a.in) !== g.id ? ringOf(copy, String(a.in)) : null, beside = where === 'near' && !String(a.near).includes(',');
  if (a.in !== undefined && String(a.in) !== g.id && (!within || land === 'bridge')) return no('land.in', `${land === 'bridge' ? 'a bridge' : 'a landform or a water'} lies in the open ground itself, not in ${a.in}: --in takes a place with an outline on it`);
  if (land === 'bridge' && beside && !ringOf(copy, String(a.near))) return no('land.near', `${a.near} is no water: a bridge goes --near <id of a water>, --at x,z over one, or --path '[[x,z],[x,z]]' from bank to bank`);
  if (land === 'bridge') return bridgeOps(copy, g, where !== 'near' ? a : Object.assign(Object.create(a), { at: beside ? (ringOf(copy, String(a.near)) ? centre(ringOf(copy, String(a.near))).map(r2).join(',') : undefined) : a.near }), metres, plans);
  const itself = beside && WHAT_IS.includes(land) ? ringOf(copy, String(a.near), true) : null, over = itself ?? (where ? null : within);
  // a size beside it: round its middle
  const sized = over && (a.radius ?? a.size) !== undefined;
  let made, words = over ? Object.assign(Object.create(a), { near: undefined, ...(sized ? { at: centre(over).map(r2).join(',') } : { area: JSON.stringify(over) }) }) : a, near = !over || (within && !sized) ? '' : `${sized ? 'round the middle of' : 'over'} ${itself ? a.near : a.in}${sized ? '' : ' itself'}: `;
  try {
    if (beside && !itself) {
      const free = besideOf(copy, g, a, metres, plans);
      if (free.ok === false) return free;
      words = free.words; near = `${free.says}: `;
    }
    made = landformOf(a.land, words, metres, `l_${Date.now().toString(36)}`);
  } catch (e) { return no(e.code ?? 'land.flag', e.message); }
  if (within && where && !inRing(within, ...centre(made.outline))) return no('land.in', `that lies outside ${a.in}: --in alone takes the whole of it`);
  const make = (m) => expand({ ground: g, landform: m.landform, water: m.water, things: g.things, placeKind: g.placeKind, outline: m.outline });
  let out;
  try { out = make(made); } catch (e) { return no('land.landform', String(e.message ?? e).slice(0, 300)); }
  const side = g.tileMm / 1000, held = new Set(g.tiles.map((t) => `${t.tx},${t.tz}`)), off = ([x, z]) => !held.has(`${Math.floor(x / side)},${Math.floor(z / side)}`);
  if (out.patched === 0) {
    if (made.outline.every(off)) return no('land.nothing', 'the landform changes no ground here: it lies past the edge of the world\'s ground');
    // level already, and asked to be: it is as they want it
    if (made.level) return { now: true, says: `the ground is so already, so nothing was sent: ${near}${made.says}` };
    return no('land.nothing', `the landform changes no ground here: it is too low or too small to show, for the ground is held in cells of ${r2(side / Math.sqrt(g.tiles[0].classes.length))} m`);
  }
  let changed = changedCells(g.tiles, out.tiles, g.tileMm);
  // the ground under a building stays as it is: the landform keeps clear of it by itself, and says how (soulsimulation/soulsimulation#11633)
  const buildings = buildingsOn(copy), hit = onChanged(changed, buildings);
  if (hit.length) {
    const keeps = keepingClear(copy, g, given(words), { land, made, make, metres, plans, buildings, hit, inside: within }), it = a.exact ? null : chosen(keeps);
    if (!it) {
      const names = `${hit.slice(0, 3).map((b) => `${b.kind} ${b.id}`).join(', ')}${hit.length > 3 ? ` and ${hit.length - 3} more` : ''}`;
      return no('land.building-there', `the ground under a building stays as it is, and ${names} ${hit.length > 1 ? 'stand' : 'stands'} where it would change. ${waysOut(keeps) || 'No smaller one keeps clear and no free ground for it is near: choose another place'}`);
    }
    ({ words, made: { made, out, changed } } = it);
    near = `${near}${it.differs}; --exact keeps to what was asked. `;
  }
  const under = bodiesUnder(changed, g.bodies, BODY_REACH_UM);
  if (under.length) {
    return no('edit.terrain-under-soul', under.map((b) => `${b.id} stands at (${Number(b.position[0]) / 1e6}, ${Number(b.position[2]) / 1e6}) m, where the ground changes`).join('; '));
  }
  if (typeof a.title === 'string' && a.title.trim()) out.ops[0].fields[NAME] = { words: a.title.trim() };
  const moves = out.ops.filter((o) => o.op === 'move'), moved = moves.length;
  // what rested where the water is now goes down with the bed: said, so that it is taken out
  const all = made.water ? standing(copy, g, plans) : [], sunk = inWay(all, made.outline ?? []);
  if (sunk.length && !a.flood) {
    const c = [0, 1].map((i) => made.outline.reduce((s, p) => s + p[i], 0) / made.outline.length), far = Math.max(...made.outline.map((p) => p[0])) + 2 - Math.min(...sunk.flatMap((t) => t.prints.flat().map((p) => p[0])));
    const free = elsewhere(copy, g, words, metres, all), first = sunk.map((t) => ({ ...t, m: Math.hypot(t.x - c[0], t.z - c[1]) })).sort((s, t) => s.m - t.m);
    return no('land.things-there', `${sunk.length} thing(s) stand where the water would be: ${first.slice(0, 4).map((t) => `${t.kind} ${t.id}, ${Math.round(t.m * 10) / 10} m from its middle`).join('; ')}${sunk.length > 4 ? '; ...' : ''}. ${free ? `Free ground: ${free[1]()}. ` : ''}${sunk.length <= 6 ? `Or first: move ${sunk.map((t) => t.id).join(' ')} --by ${Math.ceil(far)},0. ` : ''}--flood digs it here and lets them sink`);
  }
  if (out.ops.length > OPS_MOST) {
    return no('land.too-many-things', `this landform would move ${moved} things resting on the ground; one edit moves at most ${OPS_MOST - 2}: shape a smaller area`);
  }
  const past = (made.landform.path ?? made.outline).some(off);
  const high = made.water && made.water.level > Math.min(...banksOf(made.outline, metres)) + 0.01 ? levelSaid(made.water.level, made.outline, metres) : '';
  return { ops: out.ops, says: `${near}${made.says}${high}; the ground itself ${measured(g.tiles, out.tiles)}: ${out.patched} tile(s) change${moved ? `, ${moved} resting thing(s) moved with the ground` : ''}${sunk.length ? `; under water now, or standing in it: ${sunk.slice(0, 6).map((t) => `${t.kind} ${t.id}`).join(', ')}${sunk.length > 6 ? ` and ${sunk.length - 6} more` : ''}` : ''}${coveredSaid(copy, g, made.outline, metres, metresOn(out.tiles))}${past ? '; part of it lies past the edge of the ground, where nothing changed: land extend makes more' : ''}` };
}
