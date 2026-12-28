// soulsimulation/soulsimulation#10091: a kind of one's own from one that exists, without writing a record. A god asks
// for a longer bench, a red armchair or a table with a lantern on it, and the library has a bench, an armchair, a table.
//
//   god make --name <namespace:name> --like <kind|id> [--width m] [--height m] [--depth m] [--seats n]
//       [--colour '#rrggbb' | <part>=#rrggbb ...] [--without <part> ...] [--with <kind>@x,y,z[,degrees] ...]
//       [--alias '<other name>' ...] [--card '<what it is>'] [--place (--at x,z | --near <id>) | --instead <id>]
//   god check make ... (or --dry-run): its size and parts, nothing made
//
// - **What it is like** gives everything: its shapes, colours, places, forms, state and words. Nothing of it is written
//   by hand here, so what Souls do with the one they do with the other. `--like <id>` is a thing that stands there: its
//   kind, in the colours it was given.
// - **A size** moves every part to its place in the new size. A part that runs along a side grows with it; one that is
//   thin that way (a leg, a slat's thickness) keeps its thickness, so a bench of 3 m has the legs of one of 1.6 m. Sizes
//   given alone leave the others as they are. Seats, tops, grips and walk boxes go with the parts; where Souls stand
//   beside it keeps its distance from the edge.
// - **Seats**: the kind's seats in a row, as many as asked, spread along it; with no width given it grows with them.
// - **Colours**: a part by its name, or the whole of it (kind.mjs `painted`: light and dark parts stay so).
// - **`--with`** adds the look of another kind, standing at that spot (metres in the new kind's frame, degrees about the
//   upright); it does nothing of its own there. For a thing that still does what it does, place it beside or `--on`.
// - **Refused before anything is sent** when a page would not draw it (kit.mjs `drawable`), or a part or kind is not there.
// - Kept as adopt keeps its record (`kinds-own/`), defined, and placed when asked. `--instead <id>` puts it where that
//   thing stands, with its title and state, and takes that one away, in one edit.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanName, otherNameWrong } from '../soul/clean.mjs';
import { drivenAs, drivenOrStill, ownRecord, withAliases } from './adopt.mjs';
import { takeOpt, usage } from './flags.mjs';
import { boxOf, kindNamed, namesKind, painted, paletteOf, shapesOf, shownAtFirst, topOf } from './kind.mjs';
import { asDrawn, drawable } from './kit.mjs';
import { F_TINT, WHOLE, hex } from './recolor.mjs';
import { reparentOps } from './state.mjs';

const refused = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const HOW = "make --name <namespace:name> --like <kind|id> [--width m] [--height m] [--depth m] [--seats n] [--colour '#rrggbb'|<part>=#rrggbb ...] [--without <part> ...] [--with <kind>@x,y,z[,degrees] ...] [--alias '<other name>' ...] [--card '<what it is>'] [--place (--at x,z | --near <id>) | --instead <id>]";
/** A kind this home has not, with the closest it has (`near`, a function of the words). */
const unknown = (kind, near) => refused('make.unknown-kind', `no kind ${kind} in this home's library`, { near: near?.(String(kind).split(':').pop().replaceAll('_', ' ')) ?? [] });
const NOT_OWN = new Set(['eden', 'souls']);
const plainOf = (kind) => String(kind ?? '').split('@')[0];
const HEX = /^#?[0-9a-f]{6}$/i;
/** A part keeps its thickness when it is under this much of the kind's own size that way. */
const THIN = 0.12;
/** The least room a sitting Soul has along a row, mm. */
const SEAT_ROOM = 450;

/** `make`'s words. */
export function makeOf(words) {
  const args = [...words], many = (flag) => { const l = []; for (let v; (v = takeOpt(args, flag)) !== undefined;) l.push(v); return l; };
  const kind = takeOpt(args, '--name'), like = takeOpt(args, '--like'), card = takeOpt(args, '--card'), instead = takeOpt(args, '--instead');
  const near = takeOpt(args, '--near'), at = takeOpt(args, '--at'), seats = takeOpt(args, '--seats'), size = {};
  for (const [k, flag] of [['width', '--width'], ['height', '--height'], ['depth', '--depth']]) {
    const v = takeOpt(args, flag);
    if (v === undefined) continue;
    if (!(Number(v) >= 0.02 && Number(v) <= 60)) throw usage(`${flag} is metres, 0.02 to 60, not ${v}`);
    size[k] = Math.round(Number(v) * 1000);
  }
  const colours = [...many('--colour'), ...many('--color')].map((c) => {
    const [part, value] = c.includes('=') ? c.split('=') : ['', c];
    if (!HEX.test(value)) throw usage(`--colour '#rrggbb' or <part>=#rrggbb, not ${c}`);
    return [part.trim().toLowerCase(), `#${value.replace('#', '').toLowerCase()}`];
  });
  const without = many('--without').map((p) => p.toLowerCase()), aliases = many('--alias').map((a) => a.trim().toLowerCase());
  for (const a of aliases) if (otherNameWrong(a)) throw usage(`${otherNameWrong(a)}: --alias 'deck chair'`);
  const added = many('--with').map((w) => {
    const [name, spot = '0,0,0'] = w.split('@'), n = spot.split(',').map(Number);
    if (!name || ![3, 4].includes(n.length) || !n.every(Number.isFinite)) throw usage('--with <kind>@x,y,z[,degrees]: metres in the new kind\'s frame, y up from the ground');
    return { kind: name, at: n.slice(0, 3).map((v) => Math.round(v * 1000)), yaw: Math.round((n[3] ?? 0) * 1000) };
  });
  const flag = (name) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i; }, p = flag('--place'), dry = flag('--dry-run') >= 0;
  if (args.length || !kind || !like) throw usage(HOW);
  const m = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)$/.exec(kind);
  if (!m) throw refused('make.name', `--name is <namespace:name>, lower case, e.g. mine:${kind.replace(/^.*:/, '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^[^a-z]+/, '') || 'bench'}`);
  if (NOT_OWN.has(m[1])) throw refused('make.name', `${m[1]}: is the world's namespace; name it in your own, e.g. mine:${m[2]}`);
  if (seats !== undefined && !(/^\d+$/.test(seats) && Number(seats) >= 1 && Number(seats) <= 40)) throw usage(`--seats is 1 to 40, not ${seats}`);
  if (instead !== undefined && (p >= 0 || near !== undefined || at !== undefined)) throw usage(`--instead puts it where that thing stands: no --place with it. ${HOW}`);
  if (p < 0 && (near !== undefined || at !== undefined)) throw usage(`--at and --near go with --place: ${HOW}`);
  if (p >= 0 && (near === undefined) === (at === undefined)) throw usage(`--place takes --at x,z or --near <id>: ${HOW}`);
  let place;
  if (at !== undefined) {
    const xz = at.split(',').map(Number);
    if (xz.length !== 2 || !xz.every(Number.isFinite)) throw usage('--at x,z: metres on the open ground');
    place = { at: xz };
  } else if (near !== undefined) place = { near };
  return { kind, like, size, ...(seats !== undefined ? { seats: Number(seats) } : {}), colours, without, added, aliases, ...(card ? { card } : {}), ...(place ? { place } : {}), ...(instead ? { instead } : {}), ...(dry ? { dry } : {}) };
}

// ---------------------------------------------------------------- the size

const round = (v) => Math.round(v) || 0, ROUND = new Set(['cyl', 'cone', 'capsule', 'sphere', 'lathe', 'ring', 'torus']);
/** Which axis of the kind each of a shape's own axes runs along most: `[x, y, z] → 0, 1 or 2`. */
function axes(s) {
  const [p, y, r] = [s.pitch, s.yaw, s.roll].map((v) => ((Number(v) || 0) * Math.PI) / 180_000);
  return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(([X, Y, Z]) => {
    const x1 = X * Math.cos(r) - Y * Math.sin(r), y1 = X * Math.sin(r) + Y * Math.cos(r), y2 = y1 * Math.cos(p) - Z * Math.sin(p), z2 = y1 * Math.sin(p) + Z * Math.cos(p);
    const v = [x1 * Math.cos(y) + z2 * Math.sin(y), y2, -x1 * Math.sin(y) + z2 * Math.cos(y)].map(Math.abs);
    return v.indexOf(Math.max(...v));
  });
}

/** One shape in a kind `by` [x, y, z] times as large, whose size was `whole` mm. */
export function sized(s, by, whole) {
  const at = (p) => p.map((v, k) => round(v * by[k])), out = { ...s };
  for (const k of ['at', 'from', 'to', 'pivot']) if (Array.isArray(s[k])) out[k] = at(s[k]);
  if (Array.isArray(s.from) && !s.at) return out;
  const b = boxOf(s), even = by[0] === by[1] && by[1] === by[2];
  const grow = by.map((f, k) => (even || b.hi[k] - b.lo[k] >= THIN * whole[k] ? f : 1)), [fx, fy, fz] = axes(s).map((k) => grow[k]);
  const pts = (list) => list.map(([x, z]) => [round(x * fx), round(z * fz)]);
  if (Array.isArray(s.size)) out.size = [s.size[0] * fx, s.size[1] * fy, s.size[2] * fz].map((v) => Math.max(1, round(v)));
  if (s.kind === 'extrude' || s.kind === 'loft') {
    for (const k of ['polygon', 'top']) if (Array.isArray(s[k])) out[k] = pts(s[k]);
    if (Array.isArray(s.holes)) out.holes = s.holes.map(pts);
    if (s.h) out.h = Math.max(1, round(s.h * fy));
  } else if (s.kind === 'sweep') {
    if (Array.isArray(s.path)) { const full = axes(s).map((k) => by[k]); out.path = s.path.map((p) => p.map((v, k) => round(v * full[k]))); }
  } else if (ROUND.has(s.kind)) {
    // a round part grows by its radius where it stays round, else it is stretched; a ring lies flat, a torus stands
    const flat = s.kind === 'ring' || s.kind === 'torus', [a, c, own] = s.kind === 'ring' ? [fx, fz, 1] : flat ? [fx, fy, 1] : s.kind === 'sphere' ? [fx, fz, fy] : [fx, fz, 1];
    if (a === c && (s.kind !== 'sphere' || own === a)) {
      if (s.kind === 'lathe') out.profile = (s.profile ?? []).map(([r, y]) => [round(r * a), round(y * fy)]);
      else { if (s.r) out.r = Math.max(1, round(s.r * a)); if (s.r2 && !flat) out.r2 = round(s.r2 * a); if (s.h) out.h = Math.max(1, round(s.h * fy)); }
    } else {
      const was = Array.isArray(s.scale) ? s.scale : [1000, 1000, 1000];
      out.scale = [was[0] * fx, was[1] * fy, was[2] * fz].map(round);
    }
  }
  return out;
}

/** Places whose measures only their own size fits: hand holds, a game's board, a row laid out by the world. */
const FIXED = ['holds_mm', 'grips_mm', 'hands_at', 'arrange'];
const WHOLES = ['building', 'ride', 'roams', 'crew'];
/** A sitter's hands and feet are on points this near its seat; what they hold is drawn this near such a point and no larger than one body's things are, mm. */
const SITTER_MM = 1100, HELD_MM = 200, OWN_MM = 600;
const seatsOf = (e) => Object.entries(e.slots ?? {}).filter(([, s]) => s.admits === 'body' && Array.isArray(s.at_mm));
const middleOf = (b) => b.lo.map((v, k) => (v + b.hi[k]) / 2), farOf = (a, b) => Math.hypot(...a.map((v, k) => v - b[k])), oneBodys = (b) => b.lo.every((v, k) => b.hi[k] - v <= OWN_MM);

/** The piece of a thing that moves which shape `s` is of, an oar with its blade, or null. */
const pieceOf = (s) => (s.role && Array.isArray(s.pivot) ? JSON.stringify([s.role, s.pivot]) : null);
/**
 * The points a sitter's hands and feet are on in `e`, a thing one drives, each with the seat it belongs to, by its name.
 * Those are the ones a body touches (`contact`) and the grips a form's step names; a grip only a carrying crew uses is a
 * part of the thing. What moves (an oar) and what the steering names is the driver's, though another seat may be nearer.
 */
function sittersPoints(e) {
  const seats = seatsOf(e), driver = seats.find(([k]) => k === e.vehicle?.drive), out = {};
  if (!driver) return out;
  const steps = (f) => (f?.steps ?? []).map((s) => s.at), named = new Set(Object.values(e.forms ?? {}).flatMap(steps)), steered = new Set(steps(e.forms?.[e.vehicle.steer]));
  const moving = shapesOf(e).filter((s) => pieceOf(s)).map((s) => middleOf(boxOf(s)));
  for (const [name, p] of Object.entries(e.points ?? {})) {
    if (!Array.isArray(p.at_mm) || !(p.role === 'contact' || (p.role === 'grip' && named.has(name)))) continue;
    const off = ([, s]) => farOf(s.at_mm, p.at_mm), its = off(driver) <= SITTER_MM && (steered.has(name) || moving.some((m) => farOf(m, p.at_mm) <= HELD_MM));
    const seat = its ? driver : seats.reduce((a, b) => (off(b) < off(a) ? b : a));
    if (off(seat) <= SITTER_MM) out[name] = { at: p.at_mm, seat: seat[0] };
  }
  return out;
}
/** Those points with how far each moves, mm, when each seat moves by `shift(at)`: a body is no larger in a larger boat, so an oar's grip or a steering wheel stays as far from its seat as it was. */
const heldBySitters = (e, shift) => Object.fromEntries(Object.entries(sittersPoints(e)).map(([k, p]) => [k, { at: p.at, by: shift(e.slots[p.seat].at_mm) }]));

const turned = (s, back) => {
  const [p, y, r] = [s.pitch, s.yaw, s.roll].map((v) => ((Number(v) || 0) * Math.PI) / 180_000), about = ([a, b], t) => [a * Math.cos(t) - b * Math.sin(t), a * Math.sin(t) + b * Math.cos(t)];
  const roll = (v, t) => { const [x, z] = about([v[0], v[1]], t); return [x, z, v[2]]; }, pitch = (v, t) => [v[0], ...about([v[1], v[2]], t)], yaw = (v, t) => { const [z, x] = about([v[2], v[0]], t); return [x, v[1], z]; };
  return back ? (v) => roll(pitch(yaw(v, -y), -p), -r) : (v) => yaw(pitch(roll(v, r), p), y);
};
/** How far shape `a` is from shape `b`, each as the box it fills along its own axes, mm, with the points there: `{ mm, a, b }`. */
export function gapOf(a, b) {
  const own = (s) => boxOf({ ...s, at: [0, 0, 0], pitch: 0, yaw: 0, roll: 0 }), [A, B] = [own(a), own(b)], out = turned(a), into = turned(b, true), back = turned(b), [ca, cb] = [a, b].map((s) => s.at ?? [0, 0, 0]);
  const steps = A.lo.map((lo, k) => { const n = Math.max(1, Math.ceil((A.hi[k] - lo) / 25)); return Array.from({ length: n + 1 }, (_, i) => lo + ((A.hi[k] - lo) * i) / n); });
  let best = { mm: Infinity };
  for (const x of steps[0]) for (const y of steps[1]) for (const z of steps[2]) {
    const p = out([x, y, z]).map((v, k) => v + ca[k]), l = into(p.map((v, k) => v - cb[k])), near = l.map((v, k) => Math.min(Math.max(v, B.lo[k]), B.hi[k])), mm = farOf(l, near);
    if (mm < best.mm) best = { mm, a: p, b: back(near).map((v, k) => v + cb[k]) };
  }
  return best;
}
const TOUCH_MM = 5;
/** The rods that join what stayed with its seat to what grew away from it: a handlebar to its fork, a steering wheel's column to the dashboard. `held` are the shapes that stayed, one list for each point. */
function rods(was, now, held) {
  const loose = was.map((s, k) => k).filter((k) => !was[k].role && !held.some((h) => h.includes(k)) && !Array.isArray(was[k].from)), out = [];
  for (const h of held) {
    const pairs = h.flatMap((i) => loose.filter((j) => gapOf(was[i], was[j]).mm <= TOUCH_MM).map((j) => ({ i, j, ...gapOf(now[i], now[j]) })));
    const g = pairs.sort((x, y) => x.mm - y.mm)[0];
    if (!g || g.mm <= TOUCH_MM) continue;
    const b = boxOf({ ...now[g.i], at: [0, 0, 0], pitch: 0, yaw: 0, roll: 0 }), r = round(Math.min(Math.max(Math.min(...b.lo.map((v, k) => b.hi[k] - v)) / 2, 8), 20)), d = g.a.map((v, k) => v - g.b[k]);
    out.push({ kind: 'cyl', at: g.a.map((v, k) => round((v + g.b[k]) / 2)), r, h: round(g.mm + 2 * r), segments: 5, ...(now[g.j].tint ? { tint: now[g.j].tint } : {}), pitch: round((Math.acos(d[1] / g.mm) * 180_000) / Math.PI), yaw: round((Math.atan2(d[0], d[2]) * 180_000) / Math.PI) });
  }
  return out;
}

/** The shapes of a thing one drives, `by` times as large: what a sitter holds keeps its size and goes with its seat, a wheel stays round and on the ground, the rest grows. */
function sizedWhole(shapes, by, whole, held, things = []) {
  // where a point is on a piece that moves (a pedal), that piece alone is held, not the frame beside it
  const at = Object.values(held), moves = new Set();
  // a basket is where a thing is put, not what a hand holds: it grows with the thing, as that place does
  const takes = (b) => things.some((p) => p.every((v, k) => v >= b.lo[k] - 20 && v <= b.hi[k] + 20));
  const near = (s) => { const b = boxOf(s); return oneBodys(b) && !takes(b) ? at.find((h) => farOf(middleOf(b), h.at) <= HELD_MM && (pieceOf(s) || !moves.has(h))) : undefined; };
  const pieces = new Map(); // a piece that moves is held as a whole: an oar with its blade
  for (const s of shapes) { const p = pieceOf(s), h = p && near(s); if (h) { pieces.set(p, h); for (const o of at) if (farOf(middleOf(boxOf(s)), o.at) <= HELD_MM) moves.add(o); } }
  const moved = (s, f) => ({ ...s, ...Object.fromEntries(['at', 'from', 'to', 'pivot'].filter((k) => Array.isArray(s[k])).map((k) => [k, f(s[k]).map(round)])) });
  const loose = new Map();
  const now = shapes.map((s, i) => {
    const h = pieces.get(pieceOf(s)) ?? near(s);
    if (h && !s.role) loose.set(h, [...(loose.get(h) ?? []), i]);
    if (h) return moved(s, (p) => p.map((v, k) => v + h.by[k]));
    // a hull drawn as one turned body grows whole, low as it is, with what stands on it
    if (s.role !== 'wheel' || !Array.isArray(s.pivot)) return sized(s, by, s.kind === 'lathe' ? [0, 0, 0] : whole);
    const even = sized(s, [by[1], by[1], by[1]], whole), hub = s.pivot.map((v, k) => v * by[k]);
    return moved(even, (p) => p.map((v, k) => hub[k] + v - s.pivot[k] * by[1]));
  });
  return [...now, ...rods(shapes, now, [...loose.values()])];
}
/** The record `e` in the size `want` mm [w, h, d]. */
function resized(e, want) {
  const whole = e.geometry?.bounds_mm;
  if (!Array.isArray(whole)) throw refused('make.no-size', `${plainOf(e.kind)} has no size of its own to change`);
  const by = want.map((v, k) => v / whole[k]);
  if (by.every((f) => f === 1)) return e;
  const fixed = [...WHOLES.filter((k) => e[k] !== undefined), ...['stairs', 'ladders'].filter((k) => e.geometry[k] !== undefined), ...(Object.values(e.slots ?? {}).some((s) => FIXED.some((k) => s[k] !== undefined)) ? ['places for hands'] : [])];
  if (fixed.length) throw refused('make.size-fixed', `${plainOf(e.kind)} keeps its size: its ${fixed.join(' and ')} would no longer fit it; its colours and name can change`);
  const at = (p) => p.map((v, k) => round(v * by[k]));
  // beside it, the distance from its edge is kept
  const beside = (p) => p.map((v, k) => { const half = whole[k] / 2; return k !== 1 && Math.abs(v) > half ? round(Math.sign(v) * (half * by[k] + Math.abs(v) - half)) : round(v * by[k]); });
  const most = Math.max(by[0], by[2]);
  const box = (r) => [round(r[0] * by[0]), round(r[1] * by[2]), ...(r[4] % 180_000 === 0 ? [round(r[2] * by[0]), round(r[3] * by[2])] : [round(r[2] * most), round(r[3] * most)]), r[4], round(r[5] * by[1]), round(r[6] * by[1])];
  const held = heldBySitters(e, (spot) => beside(spot).map((v, k) => v - spot[k])), look = (shapes) => (e.vehicle ? sizedWhole(shapes, by, whole, held, Object.values(e.slots ?? {}).filter((s) => s.admits === 'thing' && Array.isArray(s.at_mm)).map((s) => s.at_mm)) : shapes.map((s) => sized(s, by, whole)));
  const { floors: _f, tops: _t, ...kept } = e.geometry; // measured on the other size
  const geometry = { ...kept, bounds_mm: want };
  if (Array.isArray(geometry.solids_mm)) geometry.solids_mm = geometry.solids_mm.map(box);
  // a part that opens turns about a line of its own
  if (geometry.parts && !Array.isArray(geometry.parts)) geometry.parts = Object.fromEntries(Object.entries(geometry.parts).map(([k, p]) => [k, { ...p, ...Object.fromEntries(['pivot_mm', 'edge_mm'].filter((f) => Array.isArray(p[f])).map((f) => [f, at(p[f])])) }]));
  if (Array.isArray(geometry.parts)) geometry.parts = look(geometry.parts);
  // oars kept their length: they may reach out of a smaller boat
  const wide = e.vehicle ? look(shapesOf(e)).filter((s) => s.role && s.role !== 'wheel').map(boxOf) : [];
  if (wide.length) geometry.bounds_mm = want.map((v, k) => (k === 1 ? v : Math.max(v, round(2 * Math.max(...wide.map((b) => Math.max(Math.abs(b.lo[k]), Math.abs(b.hi[k]))))))));
  return {
    ...e, geometry,
    ...(e.looks?.shape?.shapes ? { looks: { ...e.looks, shape: { ...e.looks.shape, shapes: look(e.looks.shape.shapes) } } } : {}),
    ...(e.vehicle ? { vehicle: drivenAs(e.vehicle, by[2]) } : {}),
    ...(e.points ? { points: Object.fromEntries(Object.entries(e.points).map(([k, p]) => [k, held[k] ? { ...p, at_mm: p.at_mm.map((v, i) => v + held[k].by[i]) } : Array.isArray(p.at_mm) ? { ...p, at_mm: beside(p.at_mm) } : p])) } : {}),
    ...(e.slots ? { slots: Object.fromEntries(Object.entries(e.slots).map(([k, s]) => [k, { ...s, ...(Array.isArray(s.at_mm) ? { at_mm: beside(s.at_mm) } : {}), ...(Array.isArray(s.places_mm) ? { places_mm: s.places_mm.map(at) } : {}) }])) } : {}),
  };
}

/** The seats of `e`, a thing one drives, in the order they are kept: the one it is driven from, those its acts name, then the nearest to that one; and how many it can't do without. */
function keptFirst(e) {
  const forms = JSON.stringify([e.forms ?? {}, e.links ?? {}, e.crew ?? {}, e.roles ?? {}]), drive = e.slots[e.vehicle.drive];
  const first = ([k, s]) => (k === e.vehicle.drive ? -2 : forms.includes(JSON.stringify(k)) ? -1 : farOf(s.at_mm, drive.at_mm));
  const order = [...seatsOf(e)].sort((a, b) => first(a) - first(b));
  return { forms, order, needed: order.filter((s) => first(s) < 0).length };
}
/** Two seats of a thing one drives too close to sit in both, once it is smaller: refused with what to ask instead. */
function roomy(e) {
  const { order: seats, needed } = keptFirst(e);
  for (const [i, [, a]] of seats.entries()) for (const [, b] of seats.slice(i + 1)) {
    const off = Math.hypot(a.at_mm[0] - b.at_mm[0], a.at_mm[2] - b.at_mm[2]);
    if (off < SEAT_ROOM) throw refused('make.seats-too-close', `in this size two of its seats are ${round(off) / 1000} m apart, and Souls need ${SEAT_ROOM / 1000}: larger${seats.length > needed ? `, or fewer seats, e.g. --seats ${seats.length - 1}` : ''}`);
  }
}
/** `e`, a thing one drives, with only `n` of its seats: the first of [`keptFirst`]; what is drawn for one body at a seat goes with it. */
function fewer(e, n) {
  const { forms, order, needed } = keptFirst(e), name = plainOf(e.kind), seats = order;
  if (n === seats.length) return e;
  if (n > seats.length) throw refused('make.seats-fixed', `${name} has ${seats.length} seat${seats.length > 1 ? 's' : ''}, and what is made like it can't have more: --like one with ${n} or more (find <words> --has slot:sit)`);
  if (n < needed) throw refused('make.seats-fixed', `${name} needs ${needed} of its seats: at least --seats ${needed}`);
  const kept = order.slice(0, n), gone = order.slice(n), out = new Set(gone.map(([k]) => k)), stands = new Set(kept.map(([, s]) => s.stand)), nearest = (m, list) => Math.min(...list.map(([, s]) => farOf(m, s.at_mm)));
  const feet = Object.entries(sittersPoints(e)).filter(([k, p]) => out.has(p.seat) && !forms.includes(JSON.stringify(k))).map(([k]) => k);
  const left = new Set([...gone.map(([, s]) => s.stand).filter((p) => p && !stands.has(p)), ...feet]);
  const its = (s) => { const b = boxOf(s), m = middleOf(b), d = nearest(m, gone); return !s.role && oneBodys(b) && d <= 2 * HELD_MM && d < nearest(m, kept); };
  const less = { ...e, slots: Object.fromEntries(Object.entries(e.slots).filter(([k]) => !out.has(k))), ...(e.points ? { points: Object.fromEntries(Object.entries(e.points).filter(([k]) => !left.has(k))) } : {}),
    ...(e.card?.parts ? { card: { ...e.card, parts: e.card.parts.filter((p) => !out.has(p.at) && !left.has(p.at)) } } : {}) };
  return withShapes(less, shapesOf(e).filter((s) => !its(s)), paletteOf(e));
}

/** The record `e` with `n` seats in a row along it; it grows with them on a side `given` no size. */
function seated(e, n, given) {
  const seats = Object.entries(e.slots ?? {}).filter(([, s]) => s.admits === 'body'), name = plainOf(e.kind);
  if (!seats.length) throw refused('make.no-seat', `${name} has no seat: --like a kind Souls sit on (find <words> --has slot:sit)`);
  if (n === seats.length) return e;
  const spread = (k) => Math.max(...seats.map(([, s]) => s.at_mm[k])) - Math.min(...seats.map(([, s]) => s.at_mm[k])), b = e.geometry.bounds_mm;
  const along = seats.length > 1 ? (spread(0) >= spread(2) ? 0 : 2) : b[0] >= b[2] ? 0 : 2, across = 2 - along;
  const forms = JSON.stringify([e.forms ?? {}, e.links ?? {}, e.crew ?? {}, e.roles ?? {}]);
  if (seats.some(([k]) => forms.includes(JSON.stringify(k))) || spread(across) > 150 || new Set(seats.map(([, s]) => s.yaw_mdeg ?? 0)).size > 1) throw refused('make.seats-fixed', `${name}'s seats are not a plain row (${seats.map(([k]) => cleanName(k)).join(', ')}): place more of it beside one another`);
  const want = [...b];
  if (!given[along]) want[along] = round((b[along] / seats.length) * n);
  const wide = resized(e, want), usable = want[along] - Math.min(200, want[along] * 0.1);
  if (usable / n < SEAT_ROOM) throw refused('make.seats-too-close', `${n} seats on ${want[along] / 1000} m leave ${round(usable / n) / 1000} m each, under ${SEAT_ROOM / 1000}: at least ${Math.ceil((n * SEAT_ROOM + 200) / 100) / 10} m, or fewer seats`);
  const order = [...seats].sort((a, c) => a[1].at_mm[along] - c[1].at_mm[along]), slots = Object.fromEntries(Object.entries(wide.slots).filter(([, s]) => s.admits !== 'body')), points = { ...wide.points };
  for (const [, s] of seats) if (s.stand) delete points[s.stand];
  for (let i = 0; i < n; i++) {
    const from = order[Math.min(order.length - 1, Math.floor((i * order.length) / n))][0], s = wide.slots[from], spot = [...s.at_mm], stand = wide.points?.[s.stand];
    spot[along] = round(-usable / 2 + (usable * (i + 0.5)) / n);
    slots[`seat_${i + 1}`] = { ...s, at_mm: spot, ...(stand ? { stand: `front_${i + 1}` } : {}) };
    if (stand) { const p = [...stand.at_mm]; p[along] = spot[along] + (e.points[s.stand].at_mm[along] - e.slots[from].at_mm[along]); points[`front_${i + 1}`] = { ...stand, at_mm: p }; }
  }
  return { ...wide, slots, points };
}

// ---------------------------------------------------------------- the look

/** `shapes` and `palette` written where the record keeps its own. */
function withShapes(e, shapes, palette) {
  if (e.geometry?.parts?.length) return { ...e, geometry: { ...e.geometry, parts: shapes, palette } };
  return { ...e, looks: { ...e.looks, shape: { ...e.looks?.shape, shapes, palette } } };
}
/** The part's names a shape answers to: its colour's and its moving part's. */
const named = (s) => [s.tint, s.role].filter(Boolean).map((v) => String(v).toLowerCase());
const partsSaid = (list) => list.map((p) => cleanName(p)).join(', ') || 'none';

function coloured(e, colours) {
  let palette = paletteOf(e);
  for (const [part, c] of colours) {
    const names = Object.keys(palette);
    if (!part) {
      const all = painted(e, c);
      if (!all) throw refused('make.no-part', `${plainOf(e.kind)} has colours with no part's name: --colour <part>=${c}; its parts: ${partsSaid(names)}`);
      palette = { ...palette, ...all };
    } else {
      const key = names.find((k) => k.toLowerCase() === part);
      if (!key) throw refused('make.no-part', `${plainOf(e.kind)} has no part ${part}; its parts: ${partsSaid(names)}`);
      palette = { ...palette, [key]: c };
    }
  }
  return colours.length ? withShapes(e, shapesOf(e), palette) : e;
}

function lessened(e, without) {
  const shapes = shapesOf(e), all = [...new Set(shapes.flatMap(named))];
  for (const p of without) if (!all.includes(p)) throw refused('make.no-part', `${plainOf(e.kind)} has no part ${p}; its parts: ${partsSaid(all)}`);
  const left = shapes.filter((s) => !named(s).some((p) => without.includes(p)));
  if (!left.length) throw refused('make.nothing-left', 'without those parts nothing of it is left');
  return withShapes(e, left, paletteOf(e));
}

/** The look of `other` standing at `at` mm, turned `yaw` millidegrees, added to `e`: its parts as they are at first. */
function joined(e, other, at, yaw) {
  const palette = { ...paletteOf(e) }, names = {};
  for (const [k, c] of Object.entries(paletteOf(other))) { let n = k; for (let i = 2; palette[n] !== undefined && palette[n] !== c; i++) n = `${k}_${i}`; names[k] = n; palette[n] = c; }
  const a = (yaw * Math.PI) / 180_000, turn = ([x, y, z]) => [round(x * Math.cos(a) + z * Math.sin(a)) + at[0], y + at[1], round(-x * Math.sin(a) + z * Math.cos(a)) + at[2]];
  const mine = shapesOf(asDrawn(other)).filter((s) => shownAtFirst(other, s)).map((s) => {
    const { role: _r, pivot: _p, when: _w, ...rest } = s, out = { ...rest };
    for (const k of ['at', 'from', 'to']) if (Array.isArray(s[k])) out[k] = turn(s[k]);
    if (yaw && Array.isArray(s.at)) out.yaw = (s.yaw ?? 0) + yaw;
    if (s.tint && names[s.tint]) out.tint = names[s.tint];
    return out;
  });
  if (!mine.length) throw refused('make.no-shape', `${plainOf(other.kind)} has no shapes of its own to add (it is drawn from a model, or not at all)`);
  const was = e.geometry?.bounds_mm ?? [1000, 1000, 1000], b = other.geometry?.bounds_mm ?? [500, 500, 500], boxes = mine.map(boxOf);
  const far = [0, 2].map((k) => Math.max(was[k] / 2, ...boxes.map((x) => Math.max(Math.abs(x.lo[k]), Math.abs(x.hi[k])))));
  const bounds = [round(far[0] * 2), round(Math.max(was[1], ...boxes.map((x) => x.hi[1]))), round(far[1] * 2)];
  // a record that lists its walk boxes gets one for what is added; from one that lists none, the world takes the shapes
  const solids = e.geometry?.solids_mm && [...e.geometry.solids_mm, [at[0], at[2], round(b[0] / 2), round(b[2] / 2), yaw, at[1], at[1] + b[1]]];
  const both = withShapes(e, [...shapesOf(e), ...mine], palette);
  return { ...both, geometry: { ...both.geometry, bounds_mm: bounds, ...(solids ? { solids_mm: solids } : {}) } };
}

/**
 * The record of `a` (makeOf's) from `like`, pure: `{ record, size_m }`. `other(name)` gives a kind `--with` names.
 * `tint`: the colours a thing stands there in, `{ part: '#rrggbb' }`, `*` the whole of it.
 */
export function makeRecord(a, like, { other = () => null, tint = {}, near } = {}) {
  if (like.owner === 'place') throw refused('make.place', `${plainOf(like.kind)} is a place, and the ground takes only the library's own places: place it as it is, or draw your own (help shapes)`);
  let e = asDrawn(placesFor(structuredClone(like)));
  if (!shapesOf(e).length && /^upload:/.test(String(like.looks?.model ?? ''))) {
    const was = like.geometry?.bounds_mm, by = was && [[a.size.height, 1], [a.size.width, 0], [a.size.depth, 2]].map(([v, k]) => v && v / was[k]).find(Boolean),
      used = Object.keys(like.slots ?? {}).length || like.forms || like.state; // what one does with it came from a kind of the library
    throw refused('make.no-shape', `${plainOf(like.kind)} is drawn from a model of your own, and make changes shapes only. In another size: god adopt <its file> --name ${a.kind} --height ${by ? round(was[1] * by) / 1000 : '<metres>'}${used ? ' --like <the same kind as before>, or nobody can use it' : ''}`);
  }
  if (!shapesOf(e).length) throw refused('make.no-shape', `${plainOf(like.kind)} has no shapes of its own to change (it is drawn from a model, or not at all): find <words> names others`);
  // a colour a thing was given that its kind has no part for shows nowhere: left out
  const kept = Object.entries(tint).filter(([p]) => (p === '*' ? painted(e, tint[p]) : Object.keys(paletteOf(e)).some((k) => k.toLowerCase() === p))).map(([p, c]) => [p === '*' ? '' : p, c]);
  const given = [a.size.width, a.size.height, a.size.depth], was = like.geometry?.bounds_mm;
  if (a.without.length) e = lessened(e, a.without);
  if (a.seats !== undefined && e.vehicle) e = fewer(e, a.seats);
  if (given.some(Boolean)) e = resized(e, given.map((v, k) => v ?? was?.[k]));
  if (a.seats !== undefined && !e.vehicle) e = seated(e, a.seats, given);
  if (e.vehicle && (given.some(Boolean) || a.seats !== undefined)) roomy(e);
  e = coloured(e, [...kept, ...a.colours]);
  for (const w of a.added) {
    const o = other(w.kind);
    if (!o) throw unknown(w.kind, near);
    e = joined(e, o, w.at, w.yaw);
  }
  const name = a.kind.split(':')[1].replaceAll('_', ' '), key = e.card?.text ?? 'card', own = `${/^[aeiou]/.test(name) ? 'An' : 'A'} ${name}.`;
  const said = a.card ?? (a.seats !== undefined || a.added.length || a.without.length || typeof e.text?.[key] !== 'string' ? own : e.text[key]);
  const { from: _f, howtos: _h, ...rest } = e, { model: _m, ...looks } = e.looks ?? {};
  const record = withAliases({ ...rest, kind: a.kind, ...(e.looks ? { looks } : {}), text: { ...e.text, [key]: said }, card: { ...e.card, text: key } }, [...a.aliases, cleanName(plainOf(like.kind).split(':').pop()).replaceAll('_', ' ')]);
  const spots = spotsOn(record);
  if (Object.keys(spots).length) record.slots = spots;
  drawable(record);
  const its = asOwn(record);
  return { ...its, size_m: record.geometry.bounds_mm.map((v) => v / 1000) };
}

const SPOT_MM = 350, SPOTS_MOST = 9, SHOULDER_MM = 1400, WALKED = ['floors', 'stairs', 'ladders'];
/**
 * The spots on a thing's level top, the middle one first, as slots. The world lets a thing be put in the library's kinds
 * anywhere; in a creator's own only where its record has a place for one. None for a kind with places of its own, a low
 * or small top (a rug, a post), one above a Soul's shoulder, or one that is walked on (a bridge).
 */
export function spotsOn(e) {
  const top = Object.keys(e.slots ?? {}).length || e.building || WALKED.some((k) => e.geometry?.[k]) ? null : topOf(e);
  if (!top || top.y < 300 || top.y > SHOULDER_MM) return {};
  const row = ([a, b]) => { const n = Math.min(SPOTS_MOST, Math.floor(((b - a) / 2 - 100) / SPOT_MM)); return n < 0 ? [] : Array.from({ length: 2 * n + 1 }, (_, i) => Math.round((a + b) / 2 + (i - n) * SPOT_MM)); };
  const mid = [top.x, top.z].map(([a, b]) => (a + b) / 2), far = ([x, z]) => Math.hypot(x - mid[0], z - mid[1]);
  const stand = Object.entries(e.points ?? {}).find(([, p]) => p.role === 'stand')?.[0];
  const at = row(top.x).flatMap((x) => row(top.z).map((z) => [x, z])).sort((p, q) => far(p) - far(q)).slice(0, SPOTS_MOST);
  return Object.fromEntries(at.map(([x, z], i) => [`top_${i + 1}`, { admits: 'thing', most: 1, at_mm: [x, Math.round(top.y), z], fits_mm: [SPOT_MM - 10, 600, SPOT_MM - 10], ...(stand ? { stand } : {}) }]));
}

/** What the library's record may say and a creator's may not (the world's `kind.invalid`), in words. */
const LIBRARY_ONLY = { areas: 'a Soul cannot sit or lie anywhere on it', stock: 'it hands nothing out', closed: 'what is in it is seen by all' };
/** `e` with a standing place for each area its forms walk to (a tree's shade, a bridge's ends): the area itself stays the library's. */
function placesFor(e) {
  const areas = e.areas ?? {}, walked = Object.values(e.forms ?? {}).flatMap((f) => [...(f.steps ?? []).map((s) => s.point), ...Object.values(f.takes ?? {}).flatMap((t) => (Array.isArray(t?.of) ? t.of : []))]).filter((p) => typeof p === 'string' && areas[p] && !e.points?.[p]);
  return walked.length ? { ...e, points: { ...e.points, ...Object.fromEntries(walked.map((p) => [p, { role: 'stand', at_mm: areas[p].at_mm }])) } } : e;
}
/** `e` without them, and without the forms that would hand out a stock it no longer has; `left_out`: what that means. */
export function asOwn(e) {
  const gone = Object.keys(LIBRARY_ONLY).filter((k) => e[k] !== undefined);
  if (!gone.length) return { record: e, left_out: [] };
  const takes = new Set(Object.values(e.stock ?? {}).map((s) => s.take).filter(Boolean));
  const kept = Object.fromEntries(Object.entries(e).filter(([k]) => !gone.includes(k)));
  if (kept.forms) kept.forms = Object.fromEntries(Object.entries(kept.forms).filter(([n]) => !takes.has(n)));
  // a count the stock went with says who may read it, as any field does
  if (kept.state) kept.state = Object.fromEntries(Object.entries(kept.state).map(([n, f]) => [n, f && typeof f === 'object' && f.audience === undefined ? { ...f, audience: { rule: 'everyone' } } : f]));
  return { record: kept, left_out: gone.map((k) => LIBRARY_ONLY[k]) };
}

/** `record` with each kind its forms make named in full (`eden:tomato@hash`), as the world asks of a creator's own; `full`: the names it has. */
export function withFullNames(record, full) {
  if (!record.forms) return record;
  const of = new Map(full.map((k) => [plainOf(k), k]));
  const forms = Object.fromEntries(Object.entries(record.forms).map(([n, f]) => [n, Array.isArray(f.effects) ? { ...f, effects: f.effects.map((x) => (typeof x?.kind === 'string' && of.has(x.kind) ? { ...x, kind: of.get(x.kind) } : x)) } : f]));
  return { ...record, forms };
}

// ---------------------------------------------------------------- the verb

/** The edit that puts a thing of `kind` where `id` stands, turned as it is, with its words and state, and takes `id` away. */
export async function insteadOps(id, kind, record, ask, entries = {}) {
  const sure = (x) => { if (x?.ok === false) throw refused(x.code, x.detail ?? x.code); return x; }, tmp = mkdtempSync(join(tmpdir(), 'souls-make-'));
  try {
    sure(await ask({ op: 'export', file: join(tmp, 'world.souls.json') }, 120_000));
    const world = JSON.parse(readFileSync(join(tmp, 'world.souls.json'), 'utf8')), n = world.nodes?.find((x) => x.id === String(id));
    if (!n) throw refused('edit.node-missing', `${id} is not in the copy`);
    const { ops } = reparentOps({ node: id, into: n.parent, as: kind }, world, { ...entries, [kind]: record });
    return ops;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/**
 * `make`, in order: the kind it is like found and its record written (a refusal stops here, nothing sent), saved,
 * defined, placed when asked. `io`: `ask`, `library()` (the home's kinds and the creator's own, a list), `place`
 * (`(kind, record, where) => answer`) and `instead` (`(id, kind, record) => answer`).
 */
export async function runMake(a, { home, ask, library, place, instead, near }) {
  const all = await library(), other = (name) => kindNamed(all, name);
  let like, tint = {}, of = null;
  if (namesKind(a.like)) like = other(a.like);
  else {
    const d = await ask({ op: 'describe' });
    if (d.ok === false) return d;
    const n = (d.nodes ?? []).find((x) => String(x.id) === String(a.like));
    if (!n) throw refused('edit.node-missing', `${a.like} is not in the copy`);
    const rows = (await ask({ op: 'fields', node: a.like })).fields?.[String(F_TINT)];
    of = String(n.id);
    like = other(n.kind);
    if (Array.isArray(rows)) tint = Object.fromEntries(rows.filter((r) => Array.isArray(r) && Number.isInteger(r[1])).map(([p, c]) => [p === WHOLE ? '*' : String(p).slice(5), hex(c)]));
  }
  if (!like) throw unknown(a.like, near);
  const { kinds } = await ask({ op: 'describe' }), { size_m, record: written, left_out } = makeRecord(a, like, { other, tint, near });
  const record = withFullNames(written, Object.keys(kinds ?? {}));
  const saved = `kinds-own/${a.kind.replace(':', '.')}.json`, [width, height, depth] = size_m;
  const said = { kind: a.kind, like: { kind: plainOf(like.kind), ...(of ? { thing: of } : {}) }, size_m: { width, height, depth }, parts: paletteOf(record), ...(a.seats ? { seats: a.seats } : {}), ...(record.slots?.top_1 ? { spots_on_top: Object.keys(record.slots).length } : {}), ...(left_out.length ? { left_out } : {}) };
  if (a.dry) return { ok: true, sent: false, ...said, note: 'nothing was made: the same without check makes it' };
  mkdirSync(join(home, 'kinds-own'), { recursive: true });
  const { defined, still } = await drivenOrStill(record, () => {
    writeFileSync(ownRecord(home, a.kind), JSON.stringify(record, null, 2) + '\n');
    return ask({ op: 'edit', ops: [{ op: 'define', name: 1, entry: JSON.stringify(record) }] });
  });
  if (still) said.still = still;
  // the very same is there already: it is placed, as asked
  if (defined.ok === false && !(defined.code === 'kind.collision' && (a.place || a.instead))) return { ...defined, ...said, ok: false, code: defined.code ?? 'make.define', detail: defined.detail ?? 'the world refused the record', saved };
  const put = a.instead ? await instead(a.instead, a.kind, record) : a.place ? await place(a.kind, record, a.place) : null;
  const id = put?.ok !== false && put?.names?.['1']; // `defined` names the kind's own node: the thing's id stands first
  return { ok: put?.ok !== false, ...(id ? { id } : {}), ...said, saved, defined, ...(put ? { placed: put } : { next: `place ${a.kind} --in <id> --at <x,z>` }), ...(put?.ok === false ? { code: put.code, detail: put.detail } : {}) };
}
