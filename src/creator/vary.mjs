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
//   --seed <words>            another draw; the same seed with smaller numbers is the same picture, milder
//
// (later): made and tested here, offered by no command yet (`VARY_LATER`, things.mjs).
//
// The draw is of the seed and a thing's id alone, so a check and the edit after it come out the same. Not moved, and
// counted in the answer: buildings (their rooms and those in them would go along), doors and windows, stairs and decks,
// what holds other things, what is in a place of another, and what the world refuses to move (somebody uses it or stands
// there, or no room): `sendVaried` leaves that one as it is and sends the others again. What lies flat (a rug, a lawn, a
// court) does not lean: half of it would go under the ground. The answer says how many seats and beds fell, and how many
// tables no longer stand level, on which the world puts nothing down.

import { createHash } from 'node:crypto';
import { boxOf, shapesOf } from './kind.mjs';
import { conj, qmul, quatOfYaw, rot, signed, unit } from './named.mjs';
import { F_TINT, tintRows, WHOLE } from './recolor.mjs';
import { hasSeat } from './space.mjs';
import { F, framesOf, topsOf, VARY_ACTS } from './things.mjs';

const Q = 2 ** 30, RAD = Math.PI / 180, no = (detail) => ({ ok: false, code: 'select.flag', detail });
/** An edge of a leaning thing's foot rises at most this far, mm: a wide one leans less. */
const LIFT_MOST = 120;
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
const coloursOf = (v) => { const l = String(v).split(',').map((c) => c.trim()); return l.length <= 32 && l.every((c) => /^#?[0-9a-f]{6}$/i.test(c)) ? l.map((c) => parseInt(c.replace('#', ''), 16)) : null; };
const wayOf = (v) => { const p = String(v).split(',').map(Number); return p.length === 2 && p.every(Number.isFinite) && Math.hypot(...p) > 0 ? Math.atan2(p[1], p[0]) : null; };

/** Why the varying words of `w` are not ones `select` takes, or null. */
export function varyRefusal(w) {
  for (const [k, most, what] of [['lean', 45, 'degrees, 0 to 45 (what has fallen: --fall)'], ['turn', 180, 'degrees, 0 to 180'], ['shift', 20, 'metres, 0 to 20'], ['fall', 1, 'the part of them that falls, 0 to 1']]) {
    if (given(w, k) && !(String(w[k]).trim() !== '' && Number(w[k]) >= 0 && Number(w[k]) <= most)) return `--${k} is ${what}, not ${w[k]}`;
  }
  if (given(w, 'shade') && !shadeOf(w.shade)) return `--shade <from>..<to>, each 0.1 (nearly black) to 1 (as it is), not ${w.shade}`;
  if (given(w, 'colors') && !coloursOf(w.colors)) return `--colors '#rrggbb,#rrggbb', at most 32, not ${w.colors}`;
  if (given(w, 'toward') && wayOf(w.toward) === null) return `--toward <dx,dz>, the way they go (1,0 is +x), not ${w.toward}`;
  if (given(w, 'toward') && !given(w, 'lean') && !given(w, 'fall')) return '--toward <dx,dz> goes with --lean or --fall';
  if (given(w, 'seed') && !varies(w)) return '--seed goes with --turn, --shift, --colors or --shade';
  return null;
}

/** A thing's draw for `what`, 0 to 1, of the seed and its id. */
const draw = (seed, id, what) => createHash('sha256').update(JSON.stringify([String(seed), String(id), what])).digest().readUInt32BE(0) / 2 ** 32;

/** The corners of a thing's shapes in its own frame, mm, and the middle of their mass; null when nothing says them. */
export function cornersOf(entry, fields) {
  let boxes = shapesOf(entry).map(boxOf);
  const b = entry?.geometry?.bounds_mm, rows = fields?.[12];
  if (!boxes.length && Array.isArray(b) && b.length === 3) boxes = [{ lo: [-b[0] / 2, 0, -b[2] / 2], hi: [b[0] / 2, b[1], b[2] / 2] }];
  if (!boxes.length && Array.isArray(rows)) boxes = rows.map((r) => r.map(Number)).map(([x, z, hx, hz, , y0, y1]) => ({ lo: [x - hx, y0, z - hz], hi: [x + hx, y1, z + hz] }));
  boxes = boxes.filter((x) => [...x.lo, ...x.hi].every(Number.isFinite));
  if (!boxes.length) return null;
  const mid = [0, 0, 0];
  let all = 0;
  for (const { lo, hi } of boxes) { const m = Math.max(1, (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])); all += m; for (const k of [0, 1, 2]) mid[k] += (m * (lo[k] + hi[k])) / 2; }
  return { points: boxes.flatMap(({ lo, hi }) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1 ? hi[0] : lo[0], n & 2 ? hi[1] : lo[1], n & 4 ? hi[2] : lo[2]])), mid: mid.map((v) => v / all) };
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
const times = (rgb, f) => [16, 8, 0].reduce((a, s) => a | (Math.round(((rgb >> s) & 255) * f) << s), 0);
const supportOf = (s) => (!s ? { which: 0 } : { which: s.which, ...(s.node ? { node: s.node } : {}), ...(s.height !== undefined ? { height: Number(s.height) } : {}) });

/**
 * The batch that varies `ids` on `nodes` (an export of the copy) as `w` says. `entryOf(kind)`: its record; `rowsFor(kind,
 * rgb)`: the tint rows a whole colour comes to on it, or null; `building(id)`; `ground` and `lift` as for `moveByOps`;
 * `calm`: by id, how often the world refused it (`sendVaried`): a fallen one falls another way,
 * then stands and the next falls for it, then stays; and `why`, the refusal's code.
 * Gives { ops, says, varied, things } or a refusal.
 */
export function varyOps(nodes, ids, w, { entryOf = () => null, rowsFor = () => null, building = () => false, ground, lift, calm = {}, why = {} } = {}) {
  const bad = varyRefusal(w);
  if (bad) return no(bad);
  const seed = given(w, 'seed') ? String(w.seed) : '1', byId = new Map(nodes.map((n) => [n.id, n])), frame = framesOf(nodes), num = (k) => (given(w, k) ? Number(w[k]) : null);
  const lean = num('lean'), turn = num('turn') ?? 0, shift = num('shift') ?? 0, share = num('fall') ?? 0, moves = ['lean', 'turn', 'shift', 'fall'].some((k) => given(w, k));
  const colours = given(w, 'colors') ? coloursOf(w.colors) : null, shade = given(w, 'shade') ? shadeOf(w.shade) : null, part = w.part ?? WHOLE;
  const wind = given(w, 'toward') ? wayOf(w.toward) : null, holds = new Set(nodes.flatMap((n) => [n.parent, n.pose?.support?.node]).filter((x) => x && x !== ground));
  const tops = new Set(topsOf(nodes, ids)), left = {}, stay = (why) => { left[why] = (left[why] ?? 0) + 1; return null; };
  const count = { leaned: 0, fell: 0, turned: 0, shifted: 0, straightened: 0, coloured: 0, shaded: 0 };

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
  const loose = !moves ? [] : ids.filter((id) => { const held = fixed(id); if (held) stay(held); return !held; });
  // those that fall: the first of them in the seed's order, so a smaller share is fewer of the same ones; the next one in
  // the stead of one with no room to fall (refused twice)
  const can = !share ? [] : loose.filter((id) => {
    const c = cornersOf(entryOf(byId.get(id).kind), byId.get(id).fields);
    return c && highOf(c) > 0.4 * Math.min(...wideOf(c));
  });
  const fallen = new Set(can.sort((x, y) => draw(seed, x, 'fall') - draw(seed, y, 'fall') || (x < y ? -1 : 1)).filter((id) => tries(id) < 2).slice(0, can.length ? Math.max(1, Math.round(share * can.length)) : 0));
  const refused = (id) => stay(ITS_OWN.get(why[id]) ?? 'no room for it'), low = new Set(share ? loose.filter((id) => !can.includes(id)) : []);
  const movable = loose.filter((id) => { const kept = tries(id) >= 3 || (tries(id) === 1 && !fallen.has(id)); if (kept) refused(id); return !kept; });

  const ops = [], things = [], lost = { seats: 0, tops: 0 };
  for (const id of movable) {
    const n = byId.get(id), e = entryOf(n.kind);
    const d = (what) => draw(seed, id, what), was = standing(n.pose.orientation), [x, y, z] = n.pose.at.map(Number), base = frame(byId.get(n.parent)).yaw, open = n.parent === ground && lift;
    const corners = cornersOf(e, n.fields), plant = PLANT.test(short(n.kind)), falls = fallen.has(id), flat = !!corners && highOf(corners) < FLAT * Math.min(...wideOf(corners));
    let leaned = null; // what became of its stand: 'fell', 'leaned' or 'straightened'
    // how high it stood before it fell: its foot, not the origin a fall had raised
    const lying = was.tilt > Math.PI / 4 && corners && !plant, dirWas = Math.atan2(was.way[1], was.way[0]);
    const foot = y - (lying ? Math.round(toppled(corners, inOwn(was.yaw, dirWas)).up * 1000) : 0);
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
      if (lean === null || (flat && lean > 0)) { angle = was.tilt; way = dirWas; up = y - foot; } // only turned or shifted: as it leaned
      else {
        const [ox, oz] = inOwn(yaw, way), half = corners ? Math.max(...corners.points.filter((p) => p[1] < 300).map((p) => Math.abs(p[0] * ox + p[2] * oz)), 1) : 200;
        angle = Math.min(lean * (0.35 + 0.65 * d('lean')) * RAD, Math.asin(Math.min(1, LIFT_MOST / half)));
        leaned = angle > 0 ? 'leaned' : was.tilt > 1e-3 ? 'straightened' : null;
      }
    }
    let ny = foot + up;
    if (open) {
      const h0 = lift(x, z), h1 = lift(nx, nz);
      if (h1 === null) { stay('at the edge of the ground'); continue; }
      ny += h1 - (h0 ?? h1);
    }
    const orientation = tilted(yaw, way, angle);
    if (nx === x && ny === y && nz === z && orientation.every((c, k) => Math.abs(c - Number(n.pose.orientation[k])) < 8)) {
      // it stays as it is, and the answer does not say otherwise
      if (tries(id)) refused(id); else if (flat && lean > 0) stay('lying flat'); else if (low.has(id)) stay('too low to fall');
      continue;
    }
    if (leaned) count[leaned]++;
    if (turn) count.turned++;
    if (shift) count.shifted++;
    if (falls && hasSeat({ entry: e })) lost.seats++;
    if (angle > LEVEL && e?.points?.top) lost.tops++;
    ops.push({ op: 'move', node: id, atUm: [nx, ny, nz], orientation, support: supportOf(n.pose.support) });
    things.push({ id, in: n.parent, at: [nx, nz] });
  }

  if (colours || shade) for (const id of ids) {
    const n = byId.get(id), held = n.fields?.[F_TINT];
    let rows = Array.isArray(held) ? held.map(([p, c]) => [p, Number(c)]) : [];
    if (colours) { const rgb = colours[Math.floor(draw(seed, id, 'colour') * colours.length)]; rows = (part === WHOLE ? rowsFor(n.kind, rgb) : null) ?? tintRows(rows, part, rgb); count.coloured++; }
    if (shade) {
      const f = shade[0] + (shade[1] - shade[0]) * draw(seed, id, 'shade'), whole = rows.find((r) => r[0] === WHOLE)?.[1] ?? 0xffffff;
      rows = tintRows(rows, WHOLE, times(whole, f)); // the page multiplies every part by the whole's: a part made darker too would be so twice
      count.shaded++;
    }
    ops.push({ op: 'set', node: id, field: F_TINT, value: rows });
  }
  const did = Object.entries(count).filter(([, n]) => n), alone = Object.entries(left);
  const also = [...(lost.seats ? [`seats and beds among what fell ${lost.seats}`] : []), ...(lost.tops ? [`tables no longer level, on which nothing can be put down, ${lost.tops}`] : [])];
  if (!ops.length) return { ok: false, code: 'select.nothing', detail: `none of the ${ids.length} is changed by that${alone.length ? `; not moved: ${alone.map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}. Nothing changed` };
  return {
    ops, things, varied: { seed, ...Object.fromEntries(did), ...(alone.length ? { not_moved: left } : {}), ...(lost.seats ? { seats_fell: lost.seats } : {}), ...(lost.tops ? { tops_not_level: lost.tops } : {}) },
    says: `${did.map(([k, n]) => `${k} ${n}`).join(', ')} (seed ${seed})${alone.length ? `; not moved: ${alone.map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}${also.length ? `; ${also.join('; ')}` : ''}`,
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
