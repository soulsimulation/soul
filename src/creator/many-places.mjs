// Many of a kind placed by one sentence, each at a spot chosen here on the creator's copy, all as one edit:
//
//   place <kind> --each <kind, or ids> [--in <area or id>] [--near x,z --radius m] [--area x0,z0,x1,z1] [--not ids]
//                                 one beside each thing picked ("a lamp at each bench")
//   place <kind>[,<kind>...] --scatter <n> --in <area or id> | --near <x,z or id> --radius m | --area | --rect | --circle
//                                 n of them spread over open ground ("a wood on that hill"), turned at random
//
// A scattered thing stands on the ground, never in water, on a road, in a building or a court, on a steep bank, before
// a door, where a Soul stands to use something, over the edge of the place asked for, or in another helper's claimed area,
// and GAP_M from everything else, so that a Soul walks through between them. The same words choose the same spots, so a
// `check` shows what will be made; fewer of the same are the first of those, so a count said to fit does.
// The world judges the edit by its own rules as ever: a spot it refuses is passed over and another taken (`chosen`).

import { usage, takeOpt } from './flags.mjs';
import { blocking, inside, NEAR_M, overlap, reachAlong, relationSpots, standsOf, STAND_KEEP_M, THING_M } from './space.mjs';

/** The most things one sentence places: as many as one edit holds. */
export const MANY_MOST = 256;
/** How many spots are tried at least for one sentence, in things' worth. */
const TRIED_FOR = 64;
/** Room kept between a scattered thing and anything else, m: a Soul's body and its margin on either side, and a little. */
export const GAP_M = 0.8;
/** Kept clear before a door, m; round a Soul, m; the steepest ground a thing is scattered on (rise over run). */
export const DOOR_M = 1.5, SOUL_M = 1, STEEP = 0.7;
/** Spots tried for each thing wanted; spots the world may refuse before the refusal is told. */
const TRIES = 120;
export const PASSED_MOST = 40;

const fail = (code, detail, more = {}) => Object.assign(new Error(detail), { code, ...more });
const plain = (k) => String(k ?? '').split('@')[0];
/** Ground that is drawn over an outline and can be stood on: a named place, a landform, what grows as cover. */
const OPEN = /:(place|zone|extent|ground|world|hill|mountain|lawn|wildflowers|woodland|[a-z]+_patch)$/;
const DOOR = /(door|doorway|gate)$/, DECKED = /:(bridge|pier)$/;
const EACH = 'place <kind> --each <kind, or ids> [--in <area or id>] [--near x,z --radius m] [--area x0,z0,x1,z1] [--not <ids>] [--dist m] [--expect <n>-<mark>]';
const SCATTER = 'place <kind>[,<kind>...] --scatter <n> --in <area or id> | --near <x,z or id> --radius m | --area x0,z0,x1,z1 | --rect cx,cz,w,d | --circle cx,cz,r, [--gap m] [--expect <n>-<mark>]';

/** Whether `place`'s words ask for many. */
export const asksMany = (words) => words.includes('--each') || words.includes('--scatter');
/** The words as the daemon reads them: `{ verb: 'place', kind, each | scatter, ... }`. */
export function manyOf(words) {
  const args = [...words], out = { verb: 'place' }, each = args.includes('--each'), how = each ? EACH : SCATTER;
  if (each && args.includes('--scatter')) throw usage('--each or --scatter, not both');
  for (const f of each ? ['each', 'in', 'near', 'radius', 'area', 'not', 'dist', 'expect'] : ['scatter', 'in', 'near', 'radius', 'area', 'rect', 'circle', 'gap', 'expect']) { const v = takeOpt(args, `--${f}`); if (v !== undefined) out[f] = v; }
  if (args.length !== 1 || args[0].startsWith('--')) throw usage(how);
  out.kind = args[0];
  if (each) { if (out.kind.includes(',')) throw usage(`one kind with --each. ${how}`); return out; }
  if (!/^\d+$/.test(out.scatter) || +out.scatter < 1 || +out.scatter > MANY_MOST) throw usage(`--scatter 1 to ${MANY_MOST}`);
  const where = ['in', 'near', 'area', 'rect', 'circle'].filter((k) => out[k] !== undefined);
  if (where.length !== 1 || (out.near === undefined) !== (out.radius === undefined)) throw usage(`where to: ${how}`);
  if (out.gap !== undefined && !(Number(out.gap) >= 0 && Number(out.gap) <= 50)) throw usage('--gap is 0 to 50 m between them');
  return out;
}

/** Numbers of `text`, `n` of them, or a refusal. */
const numbers = (text, n, flag) => { const p = String(text).split(',').map(Number); if (p.length !== n || !p.every(Number.isFinite)) throw fail('place.flag', `--${flag} takes ${n} numbers in metres, not ${text}`); return p; };
const box = (x0, z0, x1, z1) => [[Math.min(x0, x1), Math.min(z0, z1)], [Math.max(x0, x1), Math.min(z0, z1)], [Math.max(x0, x1), Math.max(z0, z1)], [Math.min(x0, x1), Math.max(z0, z1)]];
const round = (x, z, r) => { if (!(r > 0)) throw fail('place.flag', 'a radius is more than 0 m'); return Array.from({ length: 32 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 16), z + r * Math.sin((i * Math.PI) / 16)]); };
/** Where `w`'s words scatter: `{ rings, name }`. `named(words)`: `selectIn`'s answer. */
export function regionOf(w, space, named) {
  if (w.rect !== undefined) { const [x, z, a, b] = numbers(w.rect, 4, 'rect'); return { rings: [box(x - a / 2, z - b / 2, x + a / 2, z + b / 2)] }; }
  if (w.area !== undefined) return { rings: [box(...numbers(w.area, 4, 'area'))] };
  if (w.circle !== undefined) return { rings: [round(...numbers(w.circle, 3, 'circle'))] };
  if (w.near !== undefined) {
    const at = /^\s*-?[\d.]+\s*,\s*-?[\d.]+\s*$/.test(w.near) ? numbers(w.near, 2, 'near') : (() => { const n = space.find(w.near); if (!n) throw fail('relation-unknown', `no ${w.near} here`); return space.planOf(n.id).centre; })();
    return { rings: [round(...at, Number(w.radius))] };
  }
  const a = named(w.in);
  if (a.ok === false) throw Object.assign(fail(a.code, a.detail), { choices: a.choices });
  if (a.within) return { rings: a.within.rings, name: a.within.name, ids: a.within.ids.map(String) };
  const plan = space.planOf(w.in);
  if (!plan?.outline || plan.kind === 'eden:room' || /:floor$/.test(plan.kind)) throw fail('place.no-area', `${w.in} (${plan?.kind ?? 'nothing here'}) has no open ground of its own: give a named area, or --near ${w.in} --radius <m>`);
  return { rings: [plan.outline], ids: [String(w.in)] };
}

/** How far `p` is from the polyline `line`. */
const off = (line, p) => { let d = Infinity; for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]], v = [b[0] - a[0], b[1] - a[1]], L = v[0] ** 2 + v[1] ** 2, s = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / L)) : 0; d = Math.min(d, Math.hypot(p[0] - a[0] - s * v[0], p[1] - a[1] - s * v[1])); } return d; };
const rect = ([x, z], [w, d]) => box(x - w / 2, z - d / 2, x + w / 2, z + d / 2);

/**
 * What keeps a thing off a spot of the open ground, in a word, or null: `(p, size) => why`, `p` its middle (m) and
 * `size` the plan it covers. `nodes`: the world's (`{ id, kind, fields }`, an export's); `ground`: the open ground's
 * id; `lift(x, z)`: its height there, m, null off it; `coverOf(kind)`: whether the kind grows as cover; `claims`:
 * `[{ id, area: [x0, z0, x1, z1] m }]`, `claim` this seat's own; `within`: ids of the area asked for, which is no obstacle;
 * `souls`: where Souls are, `[[x, z]]` m.
 */
export function guardOf({ space, nodes, lift, coverOf = () => false, claims = [], claim = null, within = [], souls = [] }) {
  const waters = space.waters().map((w) => ({ ring: w.poly })), wet = new Set(space.waters().map((w) => w.id)), roads = [], courts = [], doors = [], mine = claims.find((c) => c.id === claim), mm = (v) => Number(v ?? 0) / 1000;
  for (const n of nodes) {
    const kind = plain(n.kind), f = n.fields ?? {};
    // a room's doorways stand in its building's frame
    if (Array.isArray(f[22])) for (const d of f[22]) if (Array.isArray(d) && d.length > 5) doors.push(space.pointOf(space.planOf(n.parent)?.parent ?? n.parent, [Number(d[2]), 0, Number(d[3])]));
    const plan = f[11] !== undefined || f[16] !== undefined || DOOR.test(kind) ? space.planOf(n.id) : null;
    if (!plan) continue;
    if (DOOR.test(kind)) doors.push(plan.centre);
    const width = mm(f[17]);
    if (wet.has(String(n.id))) continue;
    // what is drawn along a line and has no solids is walked or driven on; a hedge's and a fence's solids are in the plan
    if (plan.line && (!plan.solid || DECKED.test(kind))) { roads.push({ line: plan.line, half: width / 2 }); continue; }
    if (plan.outline && !plan.line && kind !== 'eden:room' && !/:floor$/.test(kind) && !OPEN.test(kind) && !(coverOf(kind) && !/orchard|reedbed/.test(kind)) && !within.includes(String(n.id))) courts.push({ ring: plan.outline });
  }
  const on = (list, p, r, size) => list.some((o) => (o.line ? off(o.line, p) < o.half + r : overlap(rect(p, size), o.ring)));
  // `from`: the thing a spot is chosen beside. A bench on a square, a stool on a slope: its lamp goes there too. `indoors`:
  // that thing is in a room, whose floor and doorways the finder keeps to (`relationSpots`)
  return (p, size, from, indoors = false) => {
    const r = Math.hypot(...size) / 2;
    if (!indoors) {
      if (on(waters, p, r, size)) return 'water';
      if (on(roads, p, r, size)) return 'road';
      if (on(from ? courts.filter((c) => !inside(c.ring, from)) : courts, p, r, size)) return 'court';
      if (doors.some((d) => Math.hypot(d[0] - p[0], d[1] - p[1]) < DOOR_M + r)) return 'door';
    }
    if (souls.some((d) => Math.hypot(d[0] - p[0], d[1] - p[1]) < SOUL_M + r)) return 'soul';
    const q = rect(p, size);
    if (mine ? !q.every((c) => inside(box(...mine.area), c)) : claims.some((c) => overlap(q, box(...c.area)))) return 'claim';
    if (lift && !from) {
      const hs = [p, ...q].map((c) => lift(c[0], c[1]));
      if (hs.some((h) => h === null)) return 'edge';
      if (Math.max(...hs) - Math.min(...hs) > STEEP * 2 * r) return 'steep';
    }
    return null;
  };
}
export const WHY = { water: 'water', road: 'a road', court: 'a court or a bed', door: 'a door', soul: 'a Soul', claim: 'another helper\'s area', edge: 'the edge of the ground', steep: 'a steep bank', thing: 'other things', over: 'the edge of the place asked for' };

/** How many of `kinds` stand in `rings` already. */
export const standingIn = (rings, kinds, rows, space) => rows.filter((r) => kinds.some((k) => plain(k) === plain(r.kind)) && ((c) => c && rings.some((g) => inside(g, c)))(space.planOf(r.id)?.centre)).length;

/** A repeatable random number source from `text`. */
function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Half the plan a kind covers, m, along its own x and z. */
const halfOf = (kind, entry, space) => { const b = entry?.geometry?.bounds_mm; return Array.isArray(b) ? [b[0] / 2000, b[2] / 2000] : space.sampleOf(kind)?.half ?? [THING_M / 2, THING_M / 2]; };
const turned = ([a, b], yaw) => { const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)); return [2 * (a * c + b * s), 2 * (a * s + b * c)]; };

/**
 * `n` spots over `rings` for `kinds`, `[{ kind, at: [x, z] m, yaw }]`, each clear by `guard` and `gap` m from every thing and
 * from each other. `avoid`: spots (`[x, z]`) not to give again, the world having refused them. Too little room is `place.no-room`,
 * with how many do fit and what took the rest; with `fewer(why)`, called with that, those that fit are the answer.
 */
export function scatterSpots({ rings, kinds, n, gap = GAP_M, avoid = [], seed = '', fewer }, { space, entryOf, guard }) {
  const all = rings.flat(), lo = [0, 1].map((k) => Math.min(...all.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...all.map((p) => p[k])));
  const mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], halves = new Map(kinds.map((k) => [k, halfOf(k, entryOf(k), space)]));
  const reach = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) / 2 + 12, g = space.gather(`${mid[0]},${mid[1]}`, reach);
  const stands = g.things.filter((t) => !t.soul).flatMap((t) => { const e = entryOf(space.planOf(t.id)?.kind); return standsOf(e).map((st) => space.standAt(t.id, e, st)); });
  const input = { ...g, named: null }, rand = seeded(seed), out = [], why = new Map(), said = (k) => why.set(k, (why.get(k) ?? 0) + 1);
  for (let k = 0; k < Math.max(n, TRIED_FOR) * TRIES && out.length < n; k++) {
    const p = [0, 1].map((i) => Math.round((lo[i] + rand() * (hi[i] - lo[i])) * 100) / 100), yaw = rand() * 2 * Math.PI, kind = kinds[Math.floor(rand() * kinds.length)];
    if (!rings.some((r) => inside(r, p)) || avoid.some((a) => Math.hypot(a[0] - p[0], a[1] - p[1]) < 0.3)) continue;
    const size = turned(halves.get(kind), yaw), wide = size.map((s) => s + 2 * gap), plan = rect(p, size), no = rings.some((r) => plan.every((c) => inside(r, c))) ? guard(p, size) : 'over';
    if (no) { said(no); continue; }
    if (blocking(input, p, wide).length || stands.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < STAND_KEEP_M + Math.hypot(...size) / 2)) { said('thing'); continue; }
    if (out.some((o) => overlap(rect(p, wide), rect(o.at, o.size)))) continue;
    out.push({ kind, at: p, yaw, size });
  }
  if (out.length < n) {
    const most = [...why].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k]) => WHY[k]);
    if (out.length && fewer) { fewer(most); return out; }
    throw fail('scatter.no-room', `${out.length ? `only ${out.length} of ${n} fit` : 'none fits'} there with ${gap} m to walk between them${most.length ? ` (in the way: ${most.join(', ')})` : ''}: ${out.length ? `ask for ${out.length}, or give` : 'give'} a wider place`, { fits: out.length });
  }
  return out;
}

/**
 * One of `kind` beside each of `ids`, `[{ of, in, at: [x, z] m, yaw }]`: the nearest free spot by it, east first, clear of
 * what stands there, of where Souls stand to use it and of the ones placed before it. One with no room refuses all: each
 * such thing is named at once, and `without` holds their ids. `kept`: the spots found before, by id, of an edit the world
 * refused for another one: they stay, and only the others are looked for. With `fewer(none)` the ones that have room are the
 * answer, and it is called with those that have none, `[{ id, name, why }]`.
 */
export function eachSpots(ids, kind, { space, entries, ground, dist, guard, called = String, kept = {}, fewer }) {
  const out = new Map(), none = [], half = halfOf(kind, entries[plain(kind)], space);
  const take = (id, s, i) => {
    out.set(id, { ...s, of: id });
    const [x, z] = space.toLocal(s.in, s.at), a = (s.yaw ?? 0) - (space.planOf(s.in)?.yaw ?? 0);
    space.add({ id: `chosen-${i}`, name: kind, kind, parent: s.in, pos: [x * 1000, 0, z * 1000], rot: [Math.cos(a / 2), 0, Math.sin(a / 2), 0].map((v) => v * 2 ** 30), solids: [[0, 0, half[0] * 1000, half[1] * 1000, 0, 0, 1000]] });
  };
  for (const [i, id] of ids.entries()) if (kept[id]) take(id, kept[id], i);
  for (const [i, id] of ids.entries()) {
    if (out.has(id)) continue;
    const { centre: from, parent } = space.planOf(id), indoors = space.aboveOf(parent, 'eden:room') !== null;
    let s;
    try {
      [s] = relationSpots({ near: id, ...(dist === undefined ? {} : { dist }) }, { kind }, { space, entries, ground, may: (p, size) => guard(p, size, from, indoors) === null });
    } catch (e) {
      if (e.code === 'usage') throw e;
      none.push({ id, code: e.code ?? 'place.no-room', message: e.message });
      continue;
    }
    take(id, s, i);
  }
  if (!none.length || (out.size && fewer)) { if (none.length) fewer(none.map((n) => ({ id: n.id, name: called(n.id), why: n.message }))); return ids.flatMap((id) => out.get(id) ?? []); }
  const [first] = none, more = { without: none.map((n) => n.id), named: none.map((n) => called(n.id)) };
  if (none.length === 1) throw fail(first.code, `${called(first.id)}: ${first.message}. Nothing placed: leave it out with --not ${first.id}, or give --dist <m>`, more);
  throw fail(first.code, `no room beside ${none.length} of the ${ids.length}: ${none.slice(0, 3).map((n) => called(n.id)).join('; ')}${none.length > 3 ? `; and ${none.length - 3} more` : ''}. Nothing placed: for the other ${ids.length - none.length} send the same words with --not and the ids in \`not\`; or give --dist <m>`, more);
}

/** Which of `ids` have one of `kind` beside them already, within `dist` m, in the same room or on the same ground. */
export function besideAlready(ids, kind, rows, space, dist = NEAR_M) {
  const those = rows.filter((r) => plain(r.kind) === plain(kind)).map((r) => space.planOf(r.id)).filter(Boolean);
  return ids.filter((id) => {
    const o = space.planOf(id);
    return those.some((t) => {
      const v = [t.centre[0] - o.centre[0], t.centre[1] - o.centre[1]], L = Math.hypot(...v);
      return t.id !== o.id && t.parent === o.parent && (!L || L - reachAlong(o.half, o.yaw, [v[0] / L, v[1] / L]) - reachAlong(t.half, t.yaw, [v[0] / L, v[1] / L]) <= dist + 0.01);
    });
  });
}

/** The batch for `spots`: each `kind` in its parent's frame, on the ground where that is its parent, else as high (mm) as `heightOf`
 *  says the thing it is beside stands there. */
export const placesOf = (spots, { space, ground, kind, heightOf = () => 0 }) => spots.map((s, i) => {
  const parent = String(s.in ?? ground), [x, z] = space.toLocal(parent, s.at), yaw = Math.round((((s.yaw ?? 0) - (space.planOf(parent)?.yaw ?? 0)) * 180_000) / Math.PI);
  return { op: 'place', name: i + 1, kind: s.kind ?? kind, in: parent, at: [x, parent === String(ground) || s.of === undefined ? 0 : heightOf(s.of, parent), z], ...(parent === String(ground) ? { on_ground: true } : {}), yaw: ((yaw % 360_000) + 360_000) % 360_000 };
});

/** Where a Soul stands to take the seat an edit would cover or cut off, as the world's `edit.free-place-blocked` says it: `{ floor, at: [x, z] m on
 *  the plan }`, or null when it says none. */
export function standSaid(detail, space) {
  const m = /stand point \((-?[\d.]+), (-?[\d.]+)\) m on (?:.*? \()?([0-9a-z]+-\d+)\b/.exec(String(detail ?? '')), floor = m && space.planOf(m[3]);
  return floor ? { floor: floor.id, at: space.pointOf(m[3], [m[1] * 1000, 0, m[2] * 1000]) } : null;
}
/** Which of `spots` the world means by `edit.free-place-blocked`, which gives no operation's number: it says where a Soul stands to take
 *  the seat it would cover or cut off, `stand point (x, z) m on <name> (<floor's id>)`; the spot nearest to that, on that floor. Null when it says none. */
export function spotBlocking(detail, spots, space) {
  const said = standSaid(detail, space);
  if (!said) return null;
  const p = said.at, floor = space.planOf(said.floor), on = (id) => (floor.kind === 'eden:floor' ? space.aboveOf(id, 'eden:floor') === floor.id : space.aboveOf(id, 'eden:floor') === null);
  const near = spots.filter((s) => on(s.in)).map((s) => ({ s, d: Math.hypot(s.at[0] - p[0], s.at[1] - p[1]) })).sort((a, b) => a.d - b.d)[0];
  return near ? near.s.at : null;
}

/**
 * `send({ avoid, kept })` until the world takes the spots: one it refuses (`taken(code)`) is passed over and another chosen, the
 * others stay (`kept`). A thing the world leaves no spot beside: from then on it is only asked (`check`) about the ones
 * `without` it, so that all such are named at once.
 */
export async function sendMany(send, taken) {
  const avoid = [], gone = [], names = [];
  let kept, first = null, passed = 0;
  for (;;) {
    const { kept: rest, without, named, ...a } = await send({ ...(avoid.length ? { avoid, ...(kept ? { kept } : {}) } : {}), ...(gone.length ? { without: gone, check: true } : {}) });
    if (a.ok === false && Array.isArray(a.spot) && taken.has(a.code) && passed < PASSED_MOST) { avoid.push(a.spot); kept = rest; passed++; continue; }
    if (a.ok === false && passed && without) { first ??= a; first.not = a.not; gone.push(...without); names.push(...named); continue; }
    const said = { ...(first ?? a), ...(passed ? { passed } : {}) };
    if (gone.length > 1) said.detail = `the world takes no spot beside ${gone.length} of them: ${names.slice(0, 3).join('; ')}${names.length > 3 ? `; and ${names.length - 3} more` : ''}. Nothing placed: for the others send the same words with --not and the ids in \`not\`; or give --dist <m>`;
    return said;
  }
}
