// soulsimulation/soulsimulation#11536: many things that stand, changed in one edit, each a little differently, as after
// a storm or in a place nobody has kept: `select ...` with one or more of
//
//   --lean <degrees>  (later) out of the upright, each its own way and by its own part of it (0: straight again)
//   --turn <degrees>          round, to either side, up to that much
//   --shift <metres>          off its spot, up to that far
//   --fall <share>    (later) 0 to 1: that part of them lies on the ground, over an edge of its foot, resting on it
//   --toward <dx,dz>  (later) what leans or falls does so about that way (a wind), not each its own
//   --colors '#..,#..'        each one of these (--part <part>: that part of it)
//   --shade <from>..<to>      0.1 to 1: each that much darker
//   --size <from>..<to> 0.2 to 5 times as large as its kind is made (soulsimulation/soulsimulation#11544)
//   --worn <from>..<to> (later) 0 to 100 per cent: how worn it looks (soulsimulation/soulsimulation#11553)
//   --overgrown <from>..<to> (later) 0 to 100 per cent: how much grows on it
//   --seed <words>            another draw; the same seed with smaller numbers is the same picture, milder
//
// (later): made and tested here, offered by no command yet (`VARY_LATER`, things.mjs).
//
// The draw is of the seed and a thing's id alone, so a check and the edit after it come out the same. Not moved, and
// counted in the answer: buildings (their rooms and those in them would go along), doors and windows, stairs and decks,
// what holds other things, what is in a place of another, and what the world refuses to move (somebody uses it or stands
// there, or no room): `sendVaried` leaves that one as it is and sends the others again. What lies flat (a rug, a lawn, a
// court) does not lean: half of it would go under the ground. No foot of what stands is left in the air: a leaning thing is
// let down into the open ground, and one with a foot wider than a third of its height hardly leans (it turns, shifts or
// falls), which the answer says. The answer says how many seats and beds fell, and how many
// tables no longer stand level, on which the world puts nothing down.

import { createHash } from 'node:crypto';
import { boxOf, shapesOf } from './kind.mjs';
import { conj, qmul, quatOfYaw, rot, signed, unit } from './named.mjs';
import { F_SCALE, houseParts } from './painted.mjs';
import { F_TINT, times, tintRows, WHOLE } from './recolor.mjs';
import { hasSeat } from './space.mjs';
import { F, F_WEATHERED, framesOf, topsOf, SELECT_LARGE, VARY_ACTS } from './things.mjs';

const Q = 2 ** 30, RAD = Math.PI / 180, no = (detail) => ({ ok: false, code: 'select.flag', detail });
/** How far a thing leans comes from its own foot, measured along the way it leans, mm: on the open ground it is let down
 *  until no edge of its foot is free, so its low edge sinks at most this far; on a floor its high edge rises at most
 *  this far. A foot wider than `NARROW` of its height hardly leans: such a thing is shifted, turned or falls. */
const SUNK = { narrow: 240, wide: 60 }, RISEN = { narrow: 30, wide: 15 }, NARROW = 1 / 3;
/** An edge of a foot this far over the ground, µm, still stands on it. */
const FREE_UM = 15_000;
/** Ground on which a thing would have to be let down farther than this, µm, is too steep to stand on. */
const DOWN_MOST = 250_000;
/** What is higher than this over its floor, µm, and stands on nothing, hangs. */
const HUNG_UM = 300_000;
/** A fall is within this of `--toward`, either side, radians. */
const WIND_SPREAD = 30 * RAD;
/** What the world refuses of one thing is passed over at most this often. */
export const PASSED_MOST = 200;
/** A thing lower than this part of its narrower side lies flat: it is turned and shifted, and does not lean. */
const FLAT = 0.2;
/** The world puts nothing down on a top that is farther than this off level (`replica::kinds::solid::tilted`), radians. */
const LEVEL = 1 / 1024;
/** Refusals that speak of one thing where it would stand, and what the answer calls them. Any other (another's claim, too
 *  many operations, the world's checker away) is no matter of that thing's room: it is the answer, and nothing changes. */
const ITS_OWN = new Map([['edit.in-use', 'in use'], ['edit.body-support-changed', 'in use'], ['edit.would-bury', 'somebody stands there'], ['edit.would-cut-off', 'it would shut somebody in'],
  ...['edit.overlaps-thing', 'edit.off-ground', 'edit.free-place-blocked', 'edit.place-in-passage', 'edit.in-the-swing', 'edit.arrival-cut-off'].map((c) => [c, 'no room for it'])]);

const plain = (kind) => String(kind).split('@')[0], short = (kind) => plain(kind).split(':').pop();
const FIXED = /(^|_)(door|gate|window|doorway|stairs?|stair_flight|ladder|bridge|pier|deck|floor|wall|roof|pond|road|track|railway|stage)$/;
const PLANT = /(^|_)(tree|pine|birch|palm|hedge|bush|shrub|flowers?|plant|reed|cactus)(_|$)/;

const given = (w, k) => w[k] !== undefined && w[k] !== null && w[k] !== false;
export const varies = (w) => !!w && VARY_ACTS.some((k) => given(w, k));
const shadeOf = (v) => { const m = /^(\d*\.?\d+)(?:\.\.(\d*\.?\d+))?$/.exec(String(v)), a = Number(m?.[1]), b = Number(m?.[2] ?? m?.[1]); return m && a >= 0.1 && a <= 1 && b >= 0.1 && b <= 1 ? [a, b] : null; };
const sizeOf = (v) => { const m = /^(\d*\.?\d+)(?:\.\.(\d*\.?\d+))?$/.exec(String(v)), a = Number(m?.[1]), b = Number(m?.[2] ?? m?.[1]); return m && [a, b].every((x) => x >= 0.2 && x <= 5) ? [a, b] : null; };
const partOf = (v) => { const m = /^(\d{1,3})(?:\.\.(\d{1,3}))?$/.exec(String(v)), a = Number(m?.[1]), b = Number(m?.[2] ?? m?.[1]); return m && a <= 100 && b <= 100 ? [a, b] : null; };
const coloursOf = (v) => { const l = String(v).split(',').map((c) => c.trim()); return l.length <= 32 && l.every((c) => /^#?[0-9a-f]{6}$/i.test(c)) ? l.map((c) => parseInt(c.replace('#', ''), 16)) : null; };
const wayOf = (v) => { const p = String(v).split(',').map(Number); return p.length === 2 && p.every(Number.isFinite) && Math.hypot(...p) > 0 ? Math.atan2(p[1], p[0]) : null; };

/** Why the varying words of `w` are not ones `select` takes, or null. */
export function varyRefusal(w) {
  for (const [k, most, what] of [['lean', 45, 'degrees, 0 to 45 (what has fallen: --fall)'], ['turn', 180, 'degrees, 0 to 180'], ['shift', 20, 'metres, 0 to 20'], ['fall', 1, 'the part of them that falls, 0 to 1']]) {
    if (given(w, k) && !(String(w[k]).trim() !== '' && Number(w[k]) >= 0 && Number(w[k]) <= most)) return `--${k} is ${what}, not ${w[k]}`;
  }
  if (given(w, 'shade') && !shadeOf(w.shade)) return `--shade <from>..<to>, each 0.1 (nearly black) to 1 (as it is), not ${w.shade}`;
  if (given(w, 'size') && !sizeOf(w.size)) return `--size <from>..<to>, each 0.2 to 5 times its kind's own size (1), not ${w.size}`;
  for (const k of ['worn', 'overgrown']) if (given(w, k) && !partOf(w[k])) return `--${k} <from>..<to>, per cent, each 0 (not at all) to 100, not ${w[k]}`;
  if (given(w, 'colors') && !coloursOf(w.colors)) return `--colors '#rrggbb,#rrggbb', at most 32, not ${w.colors}`;
  if (given(w, 'toward') && wayOf(w.toward) === null) return `--toward <dx,dz>, the way they go (1,0 is +x), not ${w.toward}`;
  if (given(w, 'toward') && !given(w, 'lean') && !given(w, 'fall')) return '--toward <dx,dz> goes with --lean or --fall';
  if (given(w, 'seed') && !varies(w)) return '--seed goes with --turn, --shift, --colors or --shade';
  return null;
}

/** A thing's draw for `what`, 0 to 1, of the seed and its id. */
const draw = (seed, id, what) => createHash('sha256').update(JSON.stringify([String(seed), String(id), what])).digest().readUInt32BE(0) / 2 ** 32;

/** The corners of a thing's shapes in its own frame, mm, at `size` times its kind's own, and the middle of their mass; null when nothing says them. */
export function cornersOf(entry, fields, size = 1) {
  let boxes = shapesOf(entry).map(boxOf);
  const b = entry?.geometry?.bounds_mm, rows = fields?.[12];
  if (!boxes.length && Array.isArray(b) && b.length === 3) boxes = [{ lo: [-b[0] / 2, 0, -b[2] / 2], hi: [b[0] / 2, b[1], b[2] / 2] }];
  boxes = boxes.map((x) => ({ lo: x.lo.map((v) => v * size), hi: x.hi.map((v) => v * size) }));
  if (!boxes.length && Array.isArray(rows)) boxes = rows.map((r) => r.map(Number)).map(([x, z, hx, hz, , y0, y1]) => ({ lo: [x - hx, y0, z - hz], hi: [x + hx, y1, z + hz] }));
  boxes = boxes.filter((x) => [...x.lo, ...x.hi].every(Number.isFinite));
  if (!boxes.length) return null;
  const mid = [0, 0, 0];
  let all = 0;
  for (const { lo, hi } of boxes) { const m = Math.max(1, (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])); all += m; for (const k of [0, 1, 2]) mid[k] += (m * (lo[k] + hi[k])) / 2; }
  return { points: boxes.flatMap(({ lo, hi }) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1 ? hi[0] : lo[0], n & 2 ? hi[1] : lo[1], n & 4 ? hi[2] : lo[2]])), mid: mid.map((v) => v / all) };
}

/** The corners of a thing's foot, its own frame, mm, the lowest at 0 where its shapes begin over its origin; about 0.4 m across for a plant (its trunk) and where no shape says it. */
function footOf(corners, plant) {
  if (!corners || plant) return [[-200, 0, 0], [200, 0, 0], [0, 0, -200], [0, 0, 200]];
  const low = Math.min(...corners.points.map((p) => p[1])), over = Math.max(0, low);
  return corners.points.filter((p) => p[1] - low < 30).map(([x, y, z]) => [x, y - over, z]);
}
/** The most a thing `high` mm high leans over `foot` along `dir` ([x, z], its own frame), radians, and whether its foot is wide that way. */
function leanMost(foot, high, dir, open) {
  const at = foot.map((p) => p[0] * dir[0] + p[2] * dir[1]), w = Math.max(1, Math.max(...at) - Math.min(...at)), wide = w > NARROW * high, k = wide ? 'wide' : 'narrow';
  return { wide, most: Math.asin(Math.min(1, open ? SUNK[k] / w : RISEN[k] / Math.max(1, -Math.min(...at)))) };
}
/** How far a thing whose origin is at `[x, y, z]` (µm, the open ground's frame) is let down until no edge of `foot` is free, µm; `lift`: the ground's height. */
function downBy(foot, q, [x, y, z], lift) {
  const turn = unit(q.map(Number)), own = lift(x, z) ?? y;
  const free = Math.max(...foot.map((p) => { const [px, py, pz] = rot(turn, p).map((v) => Math.round(v * 1000)); return y + py - (lift(x + px, z + pz) ?? own); }));
  return free > FREE_UM ? free : 0;
}
const highOf = (c) => Math.max(...c.points.map((p) => p[1])), wideOf = (c) => [0, 2].map((k) => Math.max(...c.points.map((p) => p[k])) - Math.min(...c.points.map((p) => p[k])));

/**
 * How a thing lies once it is over the edge of its foot, falling along `dir` ([x, z], its own frame): it rolls on from
 * one point that meets the ground to the next until its middle lies between two. `{ angle, along, up }`: radians, and
 * where that leaves its own origin, mm, along `dir` and over the ground.
 */
export function toppled({ points, mid }, dir) {
  const flat = ([x, y, z]) => [x * dir[0] + z * dir[1], y];
  let pts = points.map(flat), m = flat(mid), o = [0, 0], angle = 0;
  const floor = Math.min(...pts.map((p) => p[1]));
  let edge = Math.max(...pts.filter((p) => p[1] - floor < 30).map((p) => p[0]));
  for (let k = 0; k < 8 && angle < Math.PI; k++) {
    // how far it turns about that edge until the next point meets the ground
    let least = Math.PI - angle;
    for (const p of pts) {
      const d = p[0] - edge, h = p[1] - floor;
      if (Math.hypot(d, h) < 1 || (h < 1 && d <= 0)) continue;
      least = Math.min(least, Math.max(0, Math.atan2(h, d)));
    }
    const c = Math.cos(least), s = Math.sin(least), turn = ([d, y]) => [edge + (d - edge) * c + (y - floor) * s, floor - (d - edge) * s + (y - floor) * c];
    pts = pts.map(turn); m = turn(m); o = turn(o); angle += least;
    const next = Math.max(...pts.filter((p) => p[1] - floor < 1).map((p) => p[0]));
    if (m[0] >= edge - 1 && m[0] <= next + 1) break;
    if (next <= edge + 1e-6 && least < 1e-6) break;
    edge = next;
  }
  return { angle, along: o[0], up: o[1] - floor };
}

/** The part of an orientation that is a turn about the upright, radians, and how far it is from the upright. */
const standing = (q) => {
  const [w, x, y, z] = unit(q.map(Number)), yaw = 2 * Math.atan2(y, w), up = rot([w, x, y, z], [0, 1, 0]);
  return { yaw, tilt: Math.acos(Math.max(-1, Math.min(1, up[1]))), way: [up[0], up[2]] };
};
/** Tilted by `angle` towards `way` (radians, +x to +z) in the parent's frame, over a turn of `yaw`. */
const tilted = (yaw, way, angle) => {
  const s = Math.sin(angle / 2), q = qmul([Math.cos(angle / 2), s * Math.sin(way), 0, -s * Math.cos(way)], unit(quatOfYaw(yaw)));
  return signed(q.map((c) => Math.round(c * Q) || 0));
};
/** `way` of the parent's frame as a direction in the thing's own, which is turned by `yaw`. */
const inOwn = (yaw, way) => { const [x, , z] = rot(conj(unit(quatOfYaw(yaw))), [Math.cos(way), 0, Math.sin(way)]); return [x, z]; };
const supportOf = (s) => (!s ? { which: 0 } : { which: s.which, ...(s.node ? { node: s.node } : {}), ...(s.height !== undefined ? { height: Number(s.height) } : {}) });

/** The yes or no of a kind by which a part of it glows while it is yes (its looks' `glow` row says so): `{ n, on }`, its field and what a new one has; or null. */
export function glowOf(entry) {
  const row = (entry?.looks?.table ?? []).find((r) => r.do === 'glow' && entry.state?.[r.field]?.type === 'bool' && Number.isInteger(entry.state[r.field].n) && Number(r.at?.true) > Number(r.at?.false));
  return row ? { n: entry.state[row.field].n, on: entry.state[row.field].default === true } : null;
}
/** What a storm leaves lying about, as the finished command for the place `w` picks: about one to 60 square metres, and never so many that it waits for a yes first. */
export function litterCommand(w, has = () => true) {
  const kinds = ['eden:leaf_litter', 'eden:fallen_branch', 'eden:rain_puddle', 'eden:debris_pile'].filter(has), size = String(w.area ?? '').split(',').map(Number), r = Number(w.radius);
  const m2 = size.length === 4 && size.every(Number.isFinite) ? Math.abs((size[2] - size[0]) * (size[3] - size[1])) : r > 0 ? Math.PI * r * r : 1200;
  const where = w.in !== undefined ? `--in ${/^[\w-]+$/.test(w.in) ? w.in : `'${String(w.in).replace(/'/g, "'\\''")}'`}` : w.area !== undefined ? `--area ${w.area}` : w.near !== undefined && r > 0 ? `--near ${/^[\w.,-]+$/.test(w.near) ? w.near : `'${String(w.near).replace(/'/g, "'\\''")}'`} --radius ${r}` : null;
  return kinds.length && where ? `place ${kinds.join(',')} --scatter ${Math.max(6, Math.min(SELECT_LARGE, Math.round(m2 / 60)))} --gap 0.3 ${where}` : null;
}
/** The sets that make a thing `to` times its kind's size: the number the page draws by, and its own boxes, places and
 *  floors as large, as an import writes them (the world's `import_eden`: fields 12 to 14 in the thing's frame, mm). */
function sizeOps(n, to) {
  const f = to / ownSize(n), mm = (v) => Math.round(Number(v) * f), has = (k) => Array.isArray(n.fields?.[k]) && n.fields[k].length;
  const rows = (k, cols) => ({ op: 'set', node: n.id, field: k, value: n.fields[k].map((row) => row.map((v, i) => (cols.includes(i) ? mm(v) : v))) });
  return [{ op: 'set', node: n.id, field: F_SCALE, value: Math.round(to * 1e6) }, ...(has(12) ? [rows(12, [0, 1, 2, 3, 5, 6])] : []), ...(has(13) ? [rows(13, [1, 2, 3])] : []),
    ...(has(14) ? [{ op: 'set', node: n.id, field: 14, value: n.fields[14].map(([y, line, ...more]) => [mm(y), line.map((p) => p.map(mm)), ...more]) }] : [])];
}
const ownSize = (n) => (Number(n.fields?.[F_SCALE] ?? 0) || 1e6) / 1e6;

/** Why these keep their size whatever is asked, for a person (soulsimulation/soulsimulation#11544). */
const KEEPS_SIZE = {
  buildings: 'the rooms and what stands in them keep theirs',
  'doors, windows, stairs and decks': 'they are made to fit the bodies that use them and the wall or floor they belong to',
  vehicles: 'bodies ride in them',
  'holding other things': 'what they hold would no longer be in its place',
  'areas and paths': 'their size is the outline they were drawn with',
};
/**
 * The batch that varies `ids` on `nodes` (an export of the copy) as `w` says. `entryOf(kind)`: its record; `rowsFor(kind,
 * rgb)`: the tint rows a whole colour comes to on it, or null; `building(id)`; `ground` and `lift` as for `moveByOps`;
 * `calm`: by id, how often the world refused it (`sendVaried`): a fallen one falls another way,
 * then stands and the next falls for it, then stays; and `why`, the refusal's code. `indoors`: how many the pick left out.
 * Gives { ops, says, varied, things } or a refusal.
 */
export function varyOps(nodes, ids, w, { entryOf = () => null, rowsFor = () => null, building = () => false, ground, lift, calm = {}, why = {}, indoors = 0 } = {}) {
  const bad = varyRefusal(w);
  if (bad) return no(bad);
  const seed = given(w, 'seed') ? String(w.seed) : '1', byId = new Map(nodes.map((n) => [n.id, n])), frame = framesOf(nodes), num = (k) => (given(w, k) ? Number(w[k]) : null);
  const lean = num('lean'), turn = num('turn') ?? 0, shift = num('shift') ?? 0, share = num('fall') ?? 0, moves = ['lean', 'turn', 'shift', 'fall'].some((k) => given(w, k));
  const colours = given(w, 'colors') ? coloursOf(w.colors) : null, shade = given(w, 'shade') ? shadeOf(w.shade) : null, size = given(w, 'size') ? sizeOf(w.size) : null, part = w.part ?? WHOLE;
  const wind = given(w, 'toward') ? wayOf(w.toward) : null, holds = new Set(nodes.flatMap((n) => [n.parent, n.pose?.support?.node]).filter((x) => x && x !== ground));
  const tops = new Set(topsOf(nodes, ids)), left = indoors ? { indoors } : {}, stay = (why) => { left[why] = (left[why] ?? 0) + 1; return null; };
  const count = { leaned: 0, fell: 0, turned: 0, shifted: 0, straightened: 0, went_out: 0, resized: 0, weathered: 0, coloured: 0, shaded: 0 };

  // why a thing keeps its stand whatever is asked, or null
  const fixed = (id) => {
    const n = byId.get(id), e = entryOf(n.kind);
    if (building(id) || e?.building) return 'buildings';
    if (!n.pose || [F.OUTLINE, F.LINE].some((f) => Array.isArray(n.fields?.[f]) && n.fields[f].length)) return 'areas and paths';
    if (FIXED.test(short(n.kind)) || ['floors', 'deck', 'stairs', 'doorway', 'ladders'].some((k) => e?.geometry?.[k])) return 'doors, windows, stairs and decks';
    if (n.pose.slot !== undefined) return 'in a place of another thing';
    if (!tops.has(id)) return 'in another that is picked';
    if (holds.has(id) || e?.children) return 'holding other things';
    // well over the floor or the ground with nothing under it: a picture, a ceiling's lamp, what is fixed to a wall
    const [x, y, z] = n.pose.at.map(Number), on = n.pose.support?.node ?? n.parent, low = n.parent === ground && lift ? lift(x, z) ?? y : 0;
    if (on === n.parent && y - low > HUNG_UM && standing(n.pose.orientation).tilt < Math.PI / 4) return 'hung up';
    return e?.vehicle || e?.ride ? 'vehicles' : null;
  };
  const tries = (id) => calm[id] ?? 0;
  const large = (id) => (size ? size[0] + (size[1] - size[0]) * draw(seed, id, 'size') : ownSize(byId.get(id)));
  // one in a place of another, or hung up, is not moved, and made larger or smaller where it is
  const anySize = (held) => size && !moves && (held === 'in a place of another thing' || held === 'hung up');
  const loose = !moves && !size ? [] : ids.filter((id) => { const held = fixed(id); if (held && !anySize(held)) stay(held); return !held || anySize(held); });
  // those that fall: the first of them in the seed's order, so a smaller share is fewer of the same ones; the next one in
  // the stead of one with no room to fall (refused twice)
  const can = !share ? [] : loose.filter((id) => {
    const c = cornersOf(entryOf(byId.get(id).kind), byId.get(id).fields, large(id));
    return c && highOf(c) > 0.4 * Math.min(...wideOf(c));
  });
  const fallen = new Set(can.sort((x, y) => draw(seed, x, 'fall') - draw(seed, y, 'fall') || (x < y ? -1 : 1)).filter((id) => tries(id) < 2).slice(0, can.length ? Math.max(1, Math.round(share * can.length)) : 0));
  const refused = (id) => stay(ITS_OWN.get(why[id]) ?? 'no room for it'), low = new Set(share ? loose.filter((id) => !can.includes(id)) : []);
  const movable = loose.filter((id) => { const kept = tries(id) >= 3 || (tries(id) === 1 && !fallen.has(id)); if (kept) refused(id); return !kept; });

  /** How far `n`, which stands or leans on the open ground, would be let down into it at `size` times its kind's own, µm. */
  const sinks = (n, size) => { const [x, y, z] = n.pose.at.map(Number); return downBy(footOf(cornersOf(entryOf(n.kind), n.fields, size), PLANT.test(short(n.kind))), n.pose.orientation, [x, lift(x, z) ?? y, z], lift); };
  /** Whether its whole foot is on the ground now, let down into it by this where it has to be. */
  const footed = (n) => {
    const [x, y, z] = n.pose.at.map(Number), g = n.parent === ground && lift && standing(n.pose.orientation).tilt <= Math.PI / 4 ? lift(x, z) : null;
    return g !== null && y <= g && Math.abs(g - sinks(n, ownSize(n)) - y) < 1000;
  };
  /** How high the origin of `n` is over what it lies on, µm, at `size` times its kind's own; under it for one let down into the ground, and 0 for one that stands, and a plant. */
  const lyingUp = (n, size) => {
    const { yaw, tilt, way } = standing(n.pose.orientation), c = tilt > Math.PI / 4 && !PLANT.test(short(n.kind)) ? cornersOf(entryOf(n.kind), n.fields, size) : null;
    return c ? Math.round(toppled(c, inOwn(yaw, Math.atan2(way[1], way[0]))).up * 1000) : footed(n) ? -sinks(n, size) : 0;
  };
  const ops = [], things = [], lost = { seats: 0, tops: 0 };
  let wides = 0;
  if (size) for (const id of movable) {
    const n = byId.get(id), to = Math.round(large(id) * 1e3) / 1e3, [x, , z] = n.pose.at.map(Number);
    if (Math.abs(to - ownSize(n)) < 1e-3) continue;
    ops.push(...sizeOps(n, to)); count.resized++;
    const dy = moves ? 0 : lyingUp(n, to) - lyingUp(n, ownSize(n)); // one that fell rests on the ground again
    if (dy) ops.push({ op: 'move', node: id, atUm: [x, Number(n.pose.at[1]) + dy, z], orientation: n.pose.orientation.map(Number), support: supportOf(n.pose.support) });
    things.push({ id, in: n.parent, at: [x, z] }); // larger, it can be in the way where it stands
  }
  if (moves) for (const id of movable) {
    const n = byId.get(id), e = entryOf(n.kind);
    const d = (what) => draw(seed, id, what), was = standing(n.pose.orientation), [x, y, z] = n.pose.at.map(Number), base = frame(byId.get(n.parent)).yaw, open = n.parent === ground && lift;
    const corners = cornersOf(e, n.fields, large(id)), plant = PLANT.test(short(n.kind)), falls = fallen.has(id), flat = !!corners && highOf(corners) < FLAT * Math.min(...wideOf(corners));
    let leaned = null, little = false; // what became of its stand: 'fell', 'leaned' or 'straightened'
    // how high it stood before it fell: its foot, not the origin a fall had raised
    const before = cornersOf(e, n.fields, ownSize(n)), lying = was.tilt > Math.PI / 4 && before && !plant, feet = footOf(corners, plant), dirWas = Math.atan2(was.way[1], was.way[0]);
    let foot = y - (lying ? Math.round(toppled(before, inOwn(was.yaw, dirWas)).up * 1000) : 0);
    // one that was let down into the ground by this stood on it before
    const g0 = open ? lift(x, z) : null;
    if (footed(n)) foot = g0;
    // well over the ground (on a step, a stage): it stands on that, as on a floor, and is not let down through it
    const raised = g0 !== null && foot - g0 > FREE_UM;
    const yaw = was.yaw + (2 * d('turn') - 1) * turn * RAD, far = shift * Math.sqrt(d('far')), to = 2 * Math.PI * d('to');
    let nx = x + Math.round(far * Math.cos(to) * 1e6), nz = z + Math.round(far * Math.sin(to) * 1e6), up = 0, way = 0, angle = 0;
    // the way it goes, in its parent's frame (`put`: a frame turned by yaw)
    way = wind === null ? 2 * Math.PI * d('way') : wind + base + (2 * d('way') - 1) * WIND_SPREAD;
    if (falls) {
      if (tries(id) === 1) way = wind === null ? way + Math.PI : wind + base - Math.sign(d('way') - 0.5) * d('lie') * WIND_SPREAD;
      if (plant || !corners) angle = (76 + 10 * d('lie')) * RAD; // a crown gives way under it: its root stays where it was
      else {
        // a thing with a broad foot goes over one of its sides, never over a corner
        if (highOf(corners) < 3 * Math.max(...wideOf(corners))) { const [ox, oz] = inOwn(yaw, way), own = Math.round(Math.atan2(oz, ox) / (Math.PI / 2)) * (Math.PI / 2), [px, , pz] = rot(unit(quatOfYaw(yaw)), [Math.cos(own), 0, Math.sin(own)]); way = Math.atan2(pz, px); }
        const t = toppled(corners, inOwn(yaw, way));
        angle = t.angle; up = Math.round(t.up * 1000);
        nx += Math.round(t.along * 1000 * Math.cos(way)); nz += Math.round(t.along * 1000 * Math.sin(way));
      }
      if (open && corners) { // along the slope it lies on
        const reach = highOf(corners) * 1000, a = lift(nx, nz), b = lift(nx + Math.round(reach * Math.cos(way)), nz + Math.round(reach * Math.sin(way)));
        if (a !== null && b !== null) angle += Math.max(-25 * RAD, Math.min(25 * RAD, Math.atan2(a - b, reach)));
      }
      leaned = 'fell';
    } else if ((lean !== null && !(flat && lean > 0)) || was.tilt > 1e-3) {
      if (lean === null || (flat && lean > 0)) { angle = was.tilt; way = dirWas; up = lying ? y - foot : 0; } // only turned or shifted: as it leaned
      else {
        const { most, wide } = leanMost(feet, corners ? highOf(corners) : Infinity, inOwn(yaw, way), open && !raised), asked = lean * (0.35 + 0.65 * d('lean')) * RAD;
        angle = Math.min(asked, most);
        little = wide && asked > most;
        leaned = angle > 0 ? 'leaned' : was.tilt > 1e-3 ? 'straightened' : null;
      }
    }
    let ny = foot + up;
    // what is asked says nothing of this one: it keeps its stand to the hair, on a slope too
    const meant = leaned || turn || shift || size;
    const orientation = tilted(yaw, way, angle);
    if (open && meant) {
      const over = foot + up - (g0 ?? 0), stands = !falls && !flat && !raised && angle <= Math.PI / 4 && (angle > LEVEL || turn || shift);
      // its height at a spot, let down until its whole foot is on the ground there; null where the ground ends or is too steep
      const at = (px, pz) => { const h = lift(px, pz), down = h === null || !stands ? 0 : downBy(feet, orientation, [px, h + over, pz], lift); return h === null || down > DOWN_MOST ? null : h + over - down; };
      if (lift(nx, nz) === null) { stay('at the edge of the ground'); continue; }
      const there = at(nx, nz) ?? at(nx = x, nz = z);
      if (there === null) { stay('on ground too steep to stand on'); continue; }
      ny = there;
    }
    if (!meant || nx === x && ny === y && nz === z && orientation.every((c, k) => Math.abs(c - Number(n.pose.orientation[k])) < 8)) {
      // it stays as it is, and the answer does not say otherwise
      if (tries(id)) refused(id); else if (flat && lean > 0) stay('lying flat'); else if (low.has(id)) stay('too low to fall');
      continue;
    }
    if (leaned) count[leaned]++;
    if (little) wides++;
    if (turn) count.turned++;
    if (shift) count.shifted++;
    if (falls && hasSeat({ entry: e })) lost.seats++;
    if (angle > LEVEL && e?.points?.top) lost.tops++;
    ops.push({ op: 'move', node: id, atUm: [nx, ny, nz], orientation, support: supportOf(n.pose.support) });
    const glow = falls ? glowOf(e) : null; // a lamp that has fallen is out
    if (glow && (n.fields?.[glow.n] ?? glow.on)) { ops.push({ op: 'set', node: id, field: glow.n, value: false }); count.went_out++; }
    things.push({ id, in: n.parent, at: [nx, nz] });
  }

  if (colours || shade) for (const id of ids) {
    const n = byId.get(id), held = n.fields?.[F_TINT];
    let rows = Array.isArray(held) ? held.map(([p, c]) => [p, Number(c)]) : [], over;
    if (colours) { const rgb = colours[Math.floor(draw(seed, id, 'colour') * colours.length)]; rows = (part === WHOLE ? rowsFor(n.kind, rgb) : null) ?? tintRows(rows, part, rgb); count.coloured++; }
    if (shade) {
      const f = shade[0] + (shade[1] - shade[0]) * draw(seed, id, 'shade'), whole = rows.find((r) => r[0] === WHOLE)?.[1] ?? 0xffffff;
      // a house's colours are sorted to its parts first (`paintedOps`), and the shade lies over them
      if (houseParts(n.kind).length) over = f; else rows = tintRows(rows, WHOLE, times(whole, f)); // the page multiplies every part by the whole's: a part made darker too would be so twice
      count.shaded++;
    }
    ops.push({ op: 'set', node: id, field: F_TINT, value: rows, ...(over === undefined ? {} : { shade: over }) });
  }
  const aged = ['worn', 'overgrown'].map((k) => (given(w, k) ? partOf(w[k]) : null));
  if (aged.some(Boolean)) for (const id of ids) {
    const held = byId.get(id).fields?.[F_WEATHERED], was = Array.isArray(held) && held.length === 2 ? held.map(Number) : [0, 0];
    const to = aged.map((r, k) => (r ? Math.round(r[0] + (r[1] - r[0]) * draw(seed, id, k ? 'overgrown' : 'worn')) : was[k]));
    if (to.every((v, k) => v === was[k])) continue;
    ops.push({ op: 'set', node: id, field: F_WEATHERED, value: to.some(Boolean) ? to : [] }); count.weathered++;
  }
  const did = Object.entries(count).filter(([, n]) => n), alone = Object.entries(left);
  const also = [...(wides ? [`wide on their feet, so they lean only a little, ${wides}`] : []), ...(lost.seats ? [`seats and beds among what fell ${lost.seats}`] : []), ...(lost.tops ? [`tables no longer level, on which nothing can be put down, ${lost.tops}`] : [])];
  // what stays is said in the words of the wish: a door asked to be larger was not `not moved`
  const kept = !alone.length ? '' : `; ${!size ? 'not moved' : moves ? 'not moved, nor made larger or smaller' : 'not made larger or smaller'}: ${alone.map(([k, n]) => `${k} ${n}${size && KEEPS_SIZE[k] ? ` (${KEEPS_SIZE[k]})` : ''}`).join(', ')}`;
  if (!ops.length) return { ok: false, code: 'select.nothing', detail: `none of the ${ids.length} is changed by that${kept}. Nothing changed` };
  return {
    ops, things, varied: { seed, ...Object.fromEntries(did), ...(alone.length ? { [size && !moves ? 'not_resized' : 'not_moved']: left } : {}), ...(wides ? { lean_a_little: wides } : {}), ...(lost.seats ? { seats_fell: lost.seats } : {}), ...(lost.tops ? { tops_not_level: lost.tops } : {}) },
    says: `${did.map(([k, n]) => `${k.replace('_', ' ')} ${n}`).join(', ')} (seed ${seed})${kept}${also.length ? `; ${also.join('; ')}` : ''}`,
  };
}

/**
 * Which of the `things` an edit moves a refusal without an operation's number is about: one it names by its id, else the
 * nearest to the spot it names (`spotOf(detail)`: `spotBlocking`'s, one of the things' `at`, or null). Only what the edit
 * moves: one it only colours, such as a bench that stays and whose free place another covers, is not in the way. Where
 * somebody stands, sits or lies is said as `node <id> at (x, z) m`, a spot as a seat's stand point is. Who would be shut
 * in names no spot of the thing that shuts.
 */
export function movedOf({ code, detail }, things, spotOf) {
  const said = String(detail ?? ''), moved = new Set(things.map((t) => t.id)), id = (said.match(/[0-9a-f]+-\d+/g) ?? []).find((x) => moved.has(x));
  if (id || code === 'edit.would-cut-off') return id ?? null;
  const spot = spotOf(said.replace(/\bnode ([0-9a-f]+-\d+) at (\(-?[\d.]+, -?[\d.]+\) m)/, 'stand point $2 on $1'));
  return spot ? things.find((t) => t.at === spot).id : null;
}

/**
 * `send({ calm })` until the world takes the edit: a thing it refuses (`thing` in the answer) falls another way, then
 * only leans, then stays as it was, and the others are sent again. Any other refusal (`ITS_OWN`) is the answer,
 * and one where the first edits of several are made (`edits`): sent again, those things would change twice.
 */
export async function sendVaried(send) {
  const calm = {}, why = {};
  let last = null;
  for (let n = 0; ; n++) {
    const a = await send(n ? { calm, why } : {}), id = a?.thing;
    // nothing is left to change: the refusal that left the last one out says why
    if (a?.code === 'select.nothing' && last) return last;
    if (a?.ok !== false || a.edits || !id || !ITS_OWN.has(a.code) || (calm[id] ?? 0) >= 3 || n >= PASSED_MOST) return a;
    calm[id] = (calm[id] ?? 0) + 1;
    why[id] = a.code;
    last = a;
  }
}
