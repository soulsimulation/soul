// A creator's furnish (#3728, the former `eden-god furnish <house>[/room] [--style s]`): today's recipes (L2's furnish/1,
// `recipes.mjs`) run on the daemon's copy against a building's rooms, as one edit of places.
//
// From the copy (an export of it, `genesis.mjs`): the building (a node holding floors that hold rooms), its style from
// today's def (field 2, `core-townhouse@3` is `townhouse`), each room's kind from today's room id (field 1,
// `e_…/bedroom-2` is `bedroom`), its outline (field 11, the room's frame, mm), the doorways (field 22 on their owning
// room: x, z, yaw, width in the floor's frame) and the stairs (field 21 on a floor: width and path). The front is the
// side of the building its door to the outside is on. Each recipe item is placed as today places it: at a fraction of
// the room's free range in the building's canonical frame (front = +z), facing as asked, its first pose that stays in
// the room, out of every doorway (0.8 m deep), off the ends of the stairs (0.9 m round) and their flight, and clear of
// every piece standing there; else it is dropped, with the reason. A recipe's def is the world's pinned kind of the
// same name (`core/bench-seat@1` is `eden:bench_seat`), its size the kind entry's bounds. An item `on` another is put
// in that piece's first slot. Each piece is named as today names it (field 1, `<room>-<item>`), so a second furnish
// leaves what is there.
//
// A solid piece also keeps the room's ways through (`ways.mjs`, today's check): its doorways, stair ends and the
// pieces standing there stay reachable from each other, and the piece is reached from a doorway.
//
// Not here: today's check of every seat's way on and off (the world's own placement rules still hold), a recipe's
// params (a kind has no size of its own to set), and prices.

import { countOf } from '../history/kept.mjs';
import { quatOfYaw } from './named.mjs';
import { RECIPES } from './recipes.mjs';
import { ROOM_NAMES, TALL, inRow, placed as spot, poses, rowOf, wallsOf } from './room-table.mjs';
import { roamOf, waysOf } from './ways.mjs';

const FRONT_YAW = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
const ROOM = 'eden:room', FLOOR = 'eden:floor', WINDOW = 'eden:window', DOOR = 'eden:door';
/** A recipe's double bed, and the single bed placed where it does not fit with room to reach it (#5006 row 22): the
 *  world's only bed one body wide (`eden:bunk`, 1.01 m; the double is 1.47 m). */
const DOUBLE_BED = 'eden:bed', SINGLE_BED = 'core/bunk@1';

/** The styles whose rooms are furnished by their names (`room-table.mjs`): a house of a creator's own has no style. Of the library's
 *  two whose lists are as old, the rooms with nothing of their use in them. */
const BY_NAME = { cottage: true, townhouse: ['bath', 'kitchen'] };
/** mm: a body stands this far from what is beside it, at the spot it uses a piece from. */
const BODY = 340;
/** The spots a body uses a piece of `entry` from, [x, z] in its own frame: those it names; of one that names none and is worked by hand where it stands (a lamp by its switch), beside it on each side. */
const spotsOf = (entry, [w, , d]) => {
  const all = Object.values(entry?.points ?? {}), named = all.filter((q) => q.role === 'stand').map((q) => [q.at_mm[0], q.at_mm[2]]);
  return named.length || !Object.keys(entry?.forms ?? {}).length || !all.some((q) => q.role === 'contact') ? named : [[0, d / 2 + BODY], [w / 2 + BODY, 0], [-w / 2 - BODY, 0], [0, -d / 2 - BODY]];
};
/** Where a body gets into each place of `entry` it lies or sits in, [x, z] in its own frame; null of one with none. */
const intoOf = (entry) => { const at = Object.values(entry?.slots ?? {}).filter((q) => q.admits === 'body').map((q) => entry.points?.[q.stand]?.at_mm).filter(Boolean); return at.length ? at.map((q) => [q[0], q[2]]) : null; };
/** mm: a body steps up so much, and passes under a step that is so high. */
const STEP = 220, OVER = 2_050;
/** mm: the rail round an open well stands on the floor beside it, so thick. */
const RAIL = 100;
/** Why a piece is left out that would shut a body off from a door, the stairs, another piece or a part of the room. */
const CUT = 'would cut the way to its doors or another piece';
/** The most places of one piece whose ways are asked. */
const WAYS_ASKED = 60;

/** Poses all over a room, the nearest to its middle first. */
const ANYWHERE = [0.5, 0.35, 0.65, 0.2, 0.8, 0.05, 0.95].flatMap((x, _, all) => all.flatMap((z) => ['s', 'e', 'n', 'w'].map((f) => [x, z, f])))
  .sort((a, b) => Math.hypot(a[0] - 0.5, a[1] - 0.5) - Math.hypot(b[0] - 0.5, b[1] - 0.5));

const no = (code, detail) => ({ ok: false, code, detail });
const plain = (k) => String(k ?? '').split('@')[0];
const text = (v) => (v && typeof v === 'object' && v.hex !== undefined ? Buffer.from(v.hex, 'hex').toString() : v == null ? '' : String(v));
const yawOf = (o) => (Array.isArray(o) ? 2 * Math.atan2(Number(o[2]), Number(o[0])) : 0);
const rot = ([x, z], a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
const mm = (at) => (at ?? [0, 0, 0]).map((v) => Number(v) / 1000);
const boxOf = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
const meets = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** The box round a rectangle of half sides `h` at `c`, turned by `a`. */
const turned = (c, [hx, hz], a) => {
  const ex = Math.abs(hx * Math.cos(a)) + Math.abs(hz * Math.sin(a)), ez = Math.abs(hx * Math.sin(a)) + Math.abs(hz * Math.cos(a));
  return [c[0] - ex, c[1] - ez, c[0] + ex, c[1] + ez];
};

/** Whether (x, z) is inside the polygon `poly`. */
const inside = (poly, [x, z]) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};

/** The middle of the floor of `poly`: of a room with four corners its middle, else the point farthest from every wall. */
function middleOf(poly) {
  const [x0, z0, x1, z1] = boxOf(poly), m = [(x0 + x1) / 2, (z0 + z1) / 2], edge = (p) => Math.min(...poly.map((a, i) => { const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); }));
  if (poly.length === 4) return m;
  let best = m, far = inside(poly, m) ? edge(m) : 0;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const p = [x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * j) / 12]; if (inside(poly, p) && edge(p) > far + 100) { best = p; far = edge(p); } }
  return best;
}

/** The style of today's def ref (`core-townhouse@3` → `townhouse`). */
export const styleOf = (def) => text(def).replace(/@.*/, '').replace(/^[a-z0-9]+-/, '');
/** The buildings the edit `ops` puts down with bare rooms (`names`: the ids the world gave), each `{ name, thing }`: of a kind that
 *  is named as a recipe is, or of a creator's own whatever its name, and has rooms (`entries()`, and the creator's `own()`, each
 *  read only for such a one); a copy of a house brings what is in it. */
export function bareHouses(ops, names, entries, own = () => ({})) {
  const theirs = (o) => !plain(o.kind).startsWith('eden:'), placed = ops.filter((o) => o.op === 'place' && names?.[o.name] && !ops.some((q) => q.in === o.name));
  const named = placed.filter((o) => !theirs(o) && RECIPES[plain(o.kind).replace(/^.*:/, '').replaceAll('_', '-')]), all = named.length ? entries() : {}, made = placed.some(theirs) ? own() : {};
  return placed.filter((o) => (theirs(o) ? made[o.kind] ?? made[plain(o.kind)] : named.includes(o) ? all[plain(o.kind)] : null)?.building?.rooms?.length).map((o) => ({ name: o.name, thing: names[o.name] }));
}
/** The edit `ops` with every placed thing's kind as `batch`, the text that went to the world, names it: a creator may write `cottage`,
 *  and the client has chosen which kind that is, the library's or the creator's own. */
export function asSent(ops, batch) {
  if (!ops.some((o) => o.op === 'place' && !String(o.kind).includes('@'))) return ops;
  const read = JSON.parse(batch), sent = read.ops ?? read;
  return ops.map((o, i) => (o.op === 'place' ? { ...o, kind: sent[i].kind } : o));
}
/** The most empty houses that are named by id. */
const BARE_NAMED = 32;
/** What an answer says of `bare` ones: the command that fills their rooms, with every id it goes with, or `{}` (soulsimulation/soulsimulation#11592). */
export function bareSaid(bare) {
  if (bare.length < 2) return bare.length ? { furnish: `its rooms are empty: \`furnish ${bare[0].thing}\` puts in what belongs there` } : {};
  const more = bare.length - BARE_NAMED;
  return { furnish: `the rooms of ${bare.length} buildings are empty: \`furnish <id>\` puts in what belongs there, for each of ${bare.slice(0, BARE_NAMED).map((b) => b.thing).join(', ')}${more > 0 ? ` and the ${more} after them in \`names\`` : ''}` };
}
/** The most kinds that are named of what went into a house. */
const PUT_NAMED = 6;
/** What went into the rooms of `houses` new houses, in one line: `kinds`, one for each thing. */
export function putSaid(kinds, houses) {
  const by = new Map();
  for (const k of kinds) { const n = plain(k).replace(/^.*:/, '').replaceAll('_', ' '); by.set(n, (by.get(n) ?? 0) + 1); }
  const all = [...by].sort((a, b) => b[1] - a[1]), more = all.slice(PUT_NAMED).reduce((s, [, n]) => s + n, 0);
  return `${houses > 1 ? `the rooms of ${houses} houses` : 'its rooms'} got ${kinds.length} thing${kinds.length === 1 ? '' : 's'}: ${all.slice(0, PUT_NAMED).map(([n, c]) => countOf(c, n)).join(', ')}${more ? ` and ${more} more` : ''}`;
}
/** A room's recipe kind from today's room id (`e_…/bedroom-2` → `bedroom`), as the former `kindOf`. */
export const roomKindOf = (origin) => text(origin).split('/').pop().replace(/-\d+$/, '').replace(/-room$/, '');
/** The world's pinned kind for a recipe def (`core/bench-seat@1` → `eden:bench_seat@…`), or null. */
export function kindFor(def, kinds) {
  const name = `eden:${String(def).replace(/^[^/]*\//, '').replace(/@.*/, '').replace(/-/g, '_')}`;
  return Object.keys(kinds).find((k) => plain(k) === name) ?? null;
}

/** Whether `parent` (a full kind) admits `child` (a full kind), in its `slot` when given, as describe shows it; yes
 *  when the kinds' admissions are not known here (the world's check still judges it). */
function admits(kinds, parent, child, slot) {
  const k = kinds[parent];
  if (!k?.admits) return true;
  const list = slot === undefined ? k?.admits ?? [] : k?.slots?.[slot] ?? [];
  return list.some((a) => a === child || a === plain(child) || a === kinds[child]?.owner);
}

/**
 * The places that furnish `ref` (a building's id or one of its rooms') on `nodes` (an export of the copy), with
 * `kinds` (the pinned kinds, as describe shows them: full name → { owner, admits, slots }) and `entries` (kind
 * entries by plain kind, their `geometry.bounds_mm`). `style` overrides the building's. Gives { ops, placed, dropped,
 * notes, says } or a refusal by name. Without `kinds`, the kinds the world already uses are its kinds, and their
 * admissions are left to the world's check (a piece on another goes in its first slot). `without`: `[[name, why]]`, pieces
 * the world has refused: each is dropped with that reason.
 */
export function furnishOps(nodes, ref, { style, kinds = {}, entries = {}, without = [] } = {}) {
  const refused = new Map(without);
  if (!Object.keys(kinds).length) kinds = Object.fromEntries(nodes.map((n) => [n.kind, {}]));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map();
  for (const n of nodes) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); }
  const under = (id) => kids.get(id) ?? [];
  const target = byId.get(String(ref ?? ''));
  if (!target) return no('furnish.where', `furnish <building or room id>: no ${ref} in this world`);
  const isRoom = plain(target.kind) === ROOM;
  const building = isRoom ? byId.get(byId.get(target.parent)?.parent) : target;
  const floors = building ? under(building.id).filter((n) => plain(n.kind) === FLOOR) : [];
  const roomsAll = floors.flatMap((f) => under(f.id).filter((n) => plain(n.kind) === ROOM).map((r) => ({ r, f })));
  if (!building || !roomsAll.length) return no('furnish.no-rooms', `${ref} is not a building with rooms, nor one of its rooms`);
  const own = styleOf(building.fields?.[2]);
  if (style !== undefined && !RECIPES[style]) return no('furnish.style', `no furnish style ${style}; styles: ${Object.keys(RECIPES).join(', ')}`);
  const st = style ?? (RECIPES[own] ? own : 'cottage');
  const recipe = RECIPES[st];
  const sizeOf = (kind) => entries[plain(kind)]?.geometry?.bounds_mm;
  const notes = [];
  const table = ['core/washbasin@1', 'core/stove@1'].every((d) => sizeOf(kindFor(d, kinds)));
  if (style === undefined && !RECIPES[own] && !table) notes.push(`no "${own || 'unknown'}" furnish recipe; furnished as a cottage (give --style: ${Object.keys(RECIPES).join(', ')})`);

  // The building's frame: each floor at its pose, each room at its pose on its floor (x, z mm, yaw).
  const floorAt = new Map(floors.map((f) => [f.id, { at: mm(f.pose?.at), yaw: yawOf(f.pose?.orientation), level: Number(f.fields?.[5] ?? 0) }]));
  const inFloor = (fid, [x, z]) => { const f = floorAt.get(fid); const [a, b] = rot([x, z], -f.yaw); return [a + f.at[0], b + f.at[2]]; };
  const roomFrame = (r, f) => { const at = mm(r.pose?.at), yaw = yawOf(r.pose?.orientation); return { at, yaw, fid: f.id, toB: (p) => { const [a, b] = rot(p, -yaw); return inFloor(f.id, [a + at[0], b + at[2]]); }, yawB: yaw + floorAt.get(f.id).yaw }; };
  const frames = new Map(roomsAll.map(({ r, f }) => [r.id, roomFrame(r, f)]));
  const roomIds = new Set(roomsAll.map(({ r }) => r.id));
  // Doorways (rows on their owning room, in its floor's frame) and which floor; the door out sets the front.
  const doors = [];
  let outside = null;
  for (const { r, f } of roomsAll) {
    for (const row of Array.isArray(r.fields?.[22]) ? r.fields[22] : []) {
      const [link, , x, z, yaw, width] = row;
      const c = inFloor(f.id, [Number(x), Number(z)]), a = (Number(yaw) / 1000) * (Math.PI / 180) + floorAt.get(f.id).yaw;
      doors.push({ c, a, width: Number(width), level: floorAt.get(f.id).level });
      const l = (r.links ?? []).find((k) => k.id === link?.id);
      if (l && l.ends.some((e) => !roomIds.has(e))) outside ??= c;
    }
  }
  const all = roomsAll.flatMap(({ r }) => (Array.isArray(r.fields?.[11]) ? r.fields[11] : []).map((p) => frames.get(r.id).toB(p.map(Number))));
  const [bx0, bz0, bx1, bz1] = boxOf(all), mid = [(bx0 + bx1) / 2, (bz0 + bz1) / 2];
  let front = 's';
  if (outside) {
    const dx = outside[0] - mid[0], dz = outside[1] - mid[1];
    front = Math.abs(dz) >= Math.abs(dx) ? (dz >= 0 ? 's' : 'n') : (dx >= 0 ? 'e' : 'w');
  }
  const th = FRONT_YAW[front];
  const R = (p) => rot(p, th), Ri = (p) => rot(p, -th); // canonical → building, building → canonical
  // Stairs: their flights, and their ends on the floors they join.
  const stairs = floors.flatMap((f) => (Array.isArray(f.fields?.[21]) ? f.fields[21] : []).map(([, , to, width, y0, y1, path]) => {
    const pts = (path ?? []).map((p) => inFloor(f.id, p.map(Number)));
    const w = Number(width) / 2;
    // a stretch at a time: a winding stair leaves the room's middle free (soulsimulation/soulsimulation#11592)
    const flight = pts.slice(1).map((p, i) => boxOf([pts[i], p])).map(([x0, z0, x1, z1]) => [x0 - w, z0 - w, x1 + w, z1 + w]);
    const longs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), long = longs.reduce((a, l) => a + l, 0), rise = Number(y1) - Number(y0) || 3_000;
    // what a body walks into of it from below: from the second step up to where it passes under
    const low = pts.slice(1).map((p, i) => { const done = longs.slice(0, i).reduce((a, l) => a + l, 0), at = (h) => Math.max(0, Math.min(1, ((h / rise) * long - done) / (longs[i] || 1))), [a, b] = [at(STEP), at(OVER)], on = (t) => [pts[i][0] + (p[0] - pts[i][0]) * t, pts[i][1] + (p[1] - pts[i][1]) * t]; return a < b ? [on(a), on(b), w] : null; }).filter(Boolean);
    return { from: floorAt.get(f.id).level, to: Number(to), flight, low, foot: pts[0], head: pts.at(-1) };
  })).filter((s) => s.foot);
  const solid = (size) => size[1] > 60;

  const want = isRoom ? [target.id] : roomsAll.map(({ r }) => r.id);
  const ops = [], placed = [], dropped = [], instead = [], unknown = [];
  for (const { r, f } of roomsAll) {
    if (!want.includes(r.id)) continue;
    const level = floorAt.get(f.id).level, fr = frames.get(r.id);
    const origin = text(r.fields?.[1]), called = roomKindOf(origin);
    // by its name, where this world has what the table asks for; else by the recipe
    const row = (BY_NAME[st] === true || BY_NAME[st]?.includes(called)) && table ? rowOf(called, RECIPES, recipe) : null;
    const items = row?.items ?? recipe.rooms?.[called] ?? recipe.default ?? [];
    if (row && !row.known) unknown.push(called.replaceAll('-', ' '));
    const outline = (Array.isArray(r.fields?.[11]) ? r.fields[11] : []).map((p) => fr.toB(p.map(Number)));
    if (!items.length || outline.length < 3) continue;
    // What stands there: an obstacle, and its name (today's) to keep a second furnish from doubling it.
    const taken = [], fronts = [], names = new Set(), windows = [];
    for (const c of under(r.id)) {
      names.add(text(c.fields?.[1]));
      const k = plain(c.kind), size = sizeOf(c.kind);
      if (k === WINDOW) windows.push({ c: fr.toB(mm(c.pose?.at).filter((_, i) => i !== 1)), width: size?.[0] ?? 1_000 });
      if (k === WINDOW || k === DOOR || !size || !solid(size) || c.pose?.slot !== undefined) continue;
      taken.push(turned(fr.toB(mm(c.pose?.at).filter((_, i) => i !== 1)), [size[0] / 2, size[2] / 2], fr.yawB + yawOf(c.pose?.orientation)));
    }
    const canon = outline.map(Ri), [x0, z0, x1, z1] = boxOf(canon);
    const k = outline.length > 4 ? 0.7 : 1, cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
    const ax0 = cxm - (cxm - x0) * k, ax1 = cxm + (x1 - cxm) * k, az0 = czm - (czm - z0) * k, az1 = czm + (z1 - czm) * k;
    const zones = [
      ...doors.filter((d) => d.level === level).map((d) => turned(d.c, [d.width / 2 + 100, 800], d.a)),
      ...stairs.flatMap((s) => [...(s.from === level ? [s.foot] : []), ...(s.to === level ? [s.head] : [])]).map((p) => [p[0] - 900, p[1] - 900, p[0] + 900, p[1] + 900]),
      ...stairs.filter((s) => s.from === level || s.to === level).flatMap((s) => s.flight),
    ];
    const ways = waysOf(outline, doors.filter((d) => d.level === level), stairs.flatMap((s) => [...(s.from === level ? [s.foot] : []), ...(s.to === level ? [s.head] : [])]).filter((p) => inside(outline, p)));
    /** The recipe item's first pose for a piece of `size` that stays in the room, out of every doorway and the stairs,
     *  clear of every piece and of the room's ways; else why none does. */
    const fit = (it, size, tries = it.try ?? [[...(it.at ?? [0.5, 0.5]), it.face ?? 's']], into = null) => {
      let why = 'no pose fits';
      for (const [fx, fz, face = 's'] of tries) {
        const fyaw = FRONT_YAW[face] ?? 0, side = face === 'e' || face === 'w';
        const hx = (side ? size[2] : size[0]) / 2 + 40, hz = (side ? size[0] : size[2]) / 2 + 40;
        if (ax1 - ax0 < 2 * hx || az1 - az0 < 2 * hz) { why = 'too big for the room'; continue; }
        const p = R([ax0 + hx + fx * (ax1 - ax0 - 2 * hx), az0 + hz + fz * (az1 - az0 - 2 * hz)]);
        // its footprint is its own width and depth turned as it faces (#5006 row 22: one facing east or west was
        // checked as if it faced south, so a bed across a room was let into a doorway's way or kept out of a free one)
        const box = turned(p, [size[0] / 2, size[2] / 2], fyaw + th);
        if (solid(size) && zones.slice(0, doors.filter((d) => d.level === level).length).some((z) => meets(box, z))) { why = 'in a doorway'; continue; }
        if (zones.slice(doors.filter((d) => d.level === level).length).some((z) => meets(box, z))) { why = 'at the stairs'; continue; }
        if (solid(size) && taken.some((t) => meets(box, t))) { why = 'overlaps another piece'; continue; }
        if (tries === ANYWHERE && !floored(box)) { why = 'no floor under it'; continue; }
        if (mind && solid(size) && !whole(p, fyaw + th, size)) { why = 'too big for the room'; continue; }
        if (mind && lightless(box, size)) { why = 'before a window'; continue; }
        const yaw = fyaw + th, depth = (side ? size[0] : size[2]) / 2 + 300, front = [p[0] + Math.sin(yaw) * depth, p[1] + Math.cos(yaw) * depth];
        if (solid(size)) { const w = ways.ok(taken, box, fronts, front); if (!w.ok) { why = w.why; continue; } }
        if (solid(size) && !roam.ok(taken, box, into ? [into.map((q) => spot(p, yaw, q))] : [])) { why = CUT; continue; }
        return { got: { p, box, yaw: fyaw + th, front }, why };
      }
      return { got: null, why };
    };
    /** [`fit`], one of the places a body gets into it from left free; a seat with no such pose stands as before: the world gets a body into it from beside. */
    const seated = (it, kind, size, tries) => {
      const entry = entries[plain(kind)], into = intoOf(entry), got = fit(it, size, tries, into);
      return got.got || !into || Object.values(entry.slots).some((q) => q.posture === 'lie') ? got : fit(it, size, tries);
    };
    const surfaces = (Array.isArray(f.fields?.[14]) ? f.fields[14] : []).map(([, ring]) => ring.map((p) => inFloor(f.id, p.map(Number))));
    const floored = ([a, b, c, d]) => !surfaces.length || [[a, b], [c, b], [c, d], [a, d]].every((p) => surfaces.some((s) => inside(s, p)));
    // The table's way (`room-table.mjs`): poses in the building's frame, each piece whole in the room and used from a spot that stays free.
    // a house of one's own, whose rooms have any shape: a body still gets everywhere, asked with its stairs and the open well above them
    const mind = row !== null, unfloored = (c, body) => surfaces.length > 0 && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => { const q = [c[0] + Math.cos((i * Math.PI) / 4) * (body + RAIL), c[1] + Math.sin((i * Math.PI) / 4) * (body + RAIL)]; return inside(outline, q) && !surfaces.some((s) => inside(s, q)); });
    const under_ = stairs.filter((s) => s.from === level).flatMap((s) => s.low), beside = ([x, z], body) => under_.some(([a, b, w]) => { const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long], t = (x - a[0]) * u[0] + (z - a[1]) * u[1], o = Math.abs((x - a[0]) * u[1] - (z - a[1]) * u[0]); return Math.hypot(Math.max(-t, 0, t - long), Math.max(0, o - w)) < body; });
    const roam = roamOf(outline, doors.filter((d) => d.level === level), stairs.flatMap((s) => [...(s.from === level ? [s.foot] : []), ...(s.to === level ? [s.head] : [])]).filter((p) => inside(outline, p)), (c, body) => beside(c, body) || unfloored(c, body));
    const lightless = (box, size) => size[1] > TALL && windows.some((w) => Math.hypot(Math.max(box[0] - w.c[0], 0, w.c[0] - box[2]), Math.max(box[1] - w.c[1], 0, w.c[1] - box[3])) < 300);
    const corners = (p, yaw, size) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => spot(p, yaw, [(i * size[0]) / 2, (j * size[2]) / 2]));
    const whole = (p, yaw, size) => corners(p, yaw, size).every((c) => inside(outline, c) && (!surfaces.length || surfaces.some((s) => inside(s, c))));
    const doorways_ = zones.slice(0, doors.filter((d) => d.level === level).length), steps_ = zones.slice(doorways_.length);
    // what a body needs at a door and where a flight ends, no more: for a piece the room is not itself without
    const near = [doors.filter((d) => d.level === level).map((d) => turned(d.c, [d.width / 2, 600], d.a)), [...stairs.flatMap((s) => [...(s.from === level ? [s.foot] : []), ...(s.to === level ? [s.head] : [])]).map((p) => [p[0] - 500, p[1] - 500, p[0] + 500, p[1] + 500]), ...steps_.slice(stairs.filter((s) => s.from === level).length + stairs.filter((s) => s.to === level).length)]];
    const held = (p, yaw, size, host, [doorways, steps] = [doorways_, steps_]) => { const box = turned(p, [size[0] / 2, size[2] / 2], yaw); return !solid(size) ? '' : doorways.some((z) => meets(box, z)) ? 'in a doorway' : steps.some((z) => meets(box, z)) ? 'at the stairs' : taken.some((t, i) => i !== host && meets(box, t)) ? 'overlaps another piece' : ''; };
    // Of the spots a body uses a piece from one stays free of all the others. A chair at a table has none: the world gets a body into it.
    const uses = [], usable = (list, own, boxes) => list.some((c) => inside(outline, c) && boxes.every((b, i) => i === own || Math.hypot(Math.max(b[0] - c[0], 0, c[0] - b[2]), Math.max(b[1] - c[1], 0, c[1] - b[3])) >= BODY));
    const lay = (it, kind, size, room, tight = false) => {
      const whys = new Map(), not = (why) => whys.set(why, (whys.get(why) ?? 0) + 1), points = it.how === 'at' && !it.gap ? [] : spotsOf(entries[plain(kind)], size);
      let asked = 0;
      for (const { p, yaw } of poses(it, plain(kind), size, room)) {
        if (!whole(p, yaw, size)) continue;
        const box = turned(p, [size[0] / 2, size[2] / 2], yaw), no = held(p, yaw, size, room.stands[it.to]?.index, tight ? near : undefined); // beside its own table by its place there
        if (no) { not(no); continue; }
        if (!solid(size)) return { got: { p, box, yaw } };
        if (it.apart && taken.some((t) => Math.hypot(Math.max(t[0] - box[2], 0, box[0] - t[2]), Math.max(t[1] - box[3], 0, box[1] - t[3])) < it.apart)) { not('no room between it and the next'); continue; }
        const from = points.map((q) => spot(p, yaw, q)), all = [...taken, box];
        if ((from.length && !usable(from, taken.length, all)) || uses.some(([u, own]) => !usable(u, own, all))) { not('no room to use it, or a piece by it'); continue; }
        if (asked++ > WAYS_ASKED) break;
        const front = from.find((c) => usable([c], taken.length, all)) ?? spot(p, yaw, [0, it.how === 'at' && !it.gap ? -size[2] / 2 - 300 : size[2] / 2 + 300]), w = ways.ok(taken, box, fronts, front);
        if (!w.ok) { not(w.why); continue; }
        if (!roam.ok(taken, box, [...(from.length ? [from] : []), ...uses.map(([u]) => u)])) { not(CUT); continue; }
        if (from.length && !items.some((o) => o.pair && o.front && o.to === it.name)) uses.push([from, taken.length]); // its own seat takes the spot
        return { got: { p, box, yaw, front } };
      }
      if (!tight && it.must) return lay(it, kind, size, room, true);
      return { got: null, why: [...whys].sort((a, b) => b[1] - a[1])[0]?.[0] ?? (it.to && !room.stands[it.to] ? `no ${it.to} for it` : 'too big for the room') };
    };
    const room = row && items.some((it) => it.how) ? { walls: wallsOf(outline, windows, inside), doors: doors.filter((d) => d.level === level), whole, mid: middleOf(outline), stands: {} } : null;
    const named = {}, before = [ops.length, dropped.length], bare = !taken.length && stairs.some((s) => s.from === level || s.to === level);
    /** The recipe's items; and in a room with stairs that would stay bare once more, each wherever it fits: a winding stair takes
     *  the walls the recipe stands them at (soulsimulation/soulsimulation#11592). */
    const each = function* () {
      if (room) return yield* byTable();
      yield* items.map((it) => [it]);
      if (!bare || ops.length > before[0]) return;
      dropped.length = before[1];
      yield* items.map((it) => [it, ANYWHERE]);
    };
    /** The table's pieces; once more without those to spare when one that must be there found no place. */
    const byTable = function* () {
      const start = [ops, placed, dropped].map((l) => l.length), was = [taken.length, uses.length], known = (it) => [].concat(it.def).map((d) => kindFor(d, kinds)).find((k) => k && sizeOf(k));
      for (const list of [items, items.filter((it) => !it.spare)]) {
        room.row = inRow(list.filter((it) => it.how === 'row' && known(it)).map((it) => [it, sizeOf(known(it))]), room, (p, yaw, size) => !held(p, yaw, size));
        yield* list.map((it) => [it]);
        if (list !== items) { for (const it of items) if (it.spare) dropped.push({ name: `${origin}-${it.name}`.slice(0, 48), why: 'no room for it beside the rest' }); return; }
        if (!items.some((it) => it.spare) || !dropped.slice(start[2]).some((d) => items.some((it) => it.must && d.name === `${origin}-${it.name}`.slice(0, 48)))) return;
        [ops, placed, dropped].forEach((l, i) => { l.length = start[i]; });
        taken.length = fronts.length = was[0]; uses.length = was[1]; room.stands = {};
        for (const k of Object.keys(named)) delete named[k];
      }
    };
    for (const [it, tries] of each()) {
      const name = `${origin}-${it.name ?? 'item'}`.slice(0, 48);
      if (names.has(name)) { notes.push(`${name} already there`); continue; }
      let kind = (Array.isArray(it.def) ? it.def : [it.def]).map((d) => kindFor(d, kinds)).find(Boolean);
      if (!kind) { dropped.push({ name, why: `no kind among ${[].concat(it.def).join(', ')}` }); continue; }
      const field = { 1: { hex: Buffer.from(name).toString('hex') } };
      if (it.on) {
        const host = named[it.on];
        const slots = kinds[host?.kind]?.admits ? Object.keys(kinds[host.kind].slots ?? {}) : ['1'];
        const slot = host ? slots.find((s) => admits(kinds, host.kind, kind, s)) : undefined;
        if (refused.has(name)) { dropped.push({ name, why: refused.get(name) }); continue; }
        if (!host) { dropped.push({ name, why: `no ${it.on} to put it on` }); continue; }
        if (slot === undefined) { dropped.push({ name, why: `${plain(host.kind)} has no slot for ${plain(kind)}` }); continue; }
        ops.push({ op: 'place', name: ops.length + 1, kind, in: host.name, slot: Number(slot), fields: field });
        placed.push({ name, kind: plain(kind), room: origin, on: it.on });
        continue;
      }
      if (!admits(kinds, r.kind, kind)) { dropped.push({ name, why: `a room does not admit ${plain(kind)}` }); continue; }
      let size = sizeOf(kind);
      if (!size) { dropped.push({ name, why: `no size known for ${plain(kind)}` }); continue; }
      const not = refused.get(name);
      let { got, why } = not ? { got: null, why: not } : room ? lay(it, kind, size, room) : seated(it, kind, size, tries);
      // #5006 row 22: a double bed with no pose that leaves room to reach it gives way to a single bed in the same
      // poses; with neither, the bed is dropped saying no bed fits, and why for each. The clearances stay as they are.
      // the table names what else will do where the first is too big
      // and one that must be there stands before a window sooner than not at all
      if (!got && !not && room) for (const [d, as] of [it, ...(it.must ? [{ ...it, dark: true }] : [])].flatMap((q) => it.def.slice(1).map((d) => [d, q]))) {
        const other = kindFor(d, kinds), its = other && other !== kind && admits(kinds, r.kind, other) ? sizeOf(other) : null, second = its && lay(as, other, its, room);
        if (second?.got) { if (plain(kind) === DOUBLE_BED) instead.push({ name, kind: plain(other), for: plain(kind), why }); kind = other; size = its; got = second.got; break; }
      }
      if (!got && !not && !room && plain(kind) === DOUBLE_BED) {
        const single = kindFor(SINGLE_BED, kinds), small = single && admits(kinds, r.kind, single) ? sizeOf(single) : null;
        const second = small ? seated(it, single, small, tries) : null;
        if (second?.got) { instead.push({ name, kind: plain(single), for: plain(kind), why }); kind = single; size = small; got = second.got; }
        else why = `no bed fits: ${plain(kind)} ${why}; ${second ? `${plain(single)} ${second.why}` : 'no single bed among the world\'s kinds'}`;
      }
      if (!got) {
        dropped.push({ name, why });
        // one that is no use without it goes too: a school desk with no chair
        const host = it.pair && room?.stands[it.to];
        if (host) { ops.splice(ops.findIndex((o) => o.name === named[it.to].name), 1); placed.splice(placed.findIndex((p) => p.name === `${origin}-${it.to}`.slice(0, 48)), 1); taken.length = fronts.length = host.index; while (uses.at(-1)?.[1] >= host.index) uses.pop(); delete room.stands[it.to]; delete named[it.to]; dropped.push({ name: `${origin}-${it.to}`.slice(0, 48), why: `no room for its ${it.name.replace(/-\d+$/, '')}` }); }
        continue;
      }
      if (solid(size)) { taken.push(got.box); fronts[taken.length - 1] = got.front; }
      // Into the room's frame: from the building's, less the floor's and the room's place and turn.
      const f0 = floorAt.get(f.id), q = rot([got.p[0] - f0.at[0], got.p[1] - f0.at[2]], f0.yaw), local = rot([q[0] - fr.at[0], q[1] - fr.at[2]], fr.yaw);
      const at = [Math.round(local[0]), 0, Math.round(local[1])];
      const nm = ops.length + 1;
      ops.push({ op: 'place', name: nm, kind, in: r.id, at, orientation: quatOfYaw(got.yaw - fr.yawB), support: { which: 1, node: r.id, height: 0 }, fields: field });
      named[it.name ?? 'item'] = { name: nm, kind };
      if (room) room.stands[it.name] = { p: got.p, yaw: got.yaw, size, index: solid(size) ? taken.length - 1 : -1 };
      placed.push({ name, kind: plain(kind), room: origin });
    }
  }
  if (unknown.length) notes.push(`no furniture is known for ${[...new Set(unknown)].map((u) => `"${u}"`).join(', ')}, which got a lamp; rooms that are known: ${ROOM_NAMES.join(', ')}`);
  const rooms = new Set(placed.map((p) => p.room)).size;
  return { ops, placed, dropped, notes, instead, says: `furnish ${building.id} (${table && !RECIPES[own] && style === undefined ? 'by its rooms\' names' : st}, front ${front}): ${placed.length} pieces in ${rooms} rooms, ${dropped.length} dropped${swapped(instead, placed)}` };
}

/** What furnish placed in place of what the recipe names (#5006 row 22), of the pieces still `placed`, in words. */
const swapped = (instead = [], placed = []) => instead.filter((i) => placed.some((p) => p.name === i.name))
  .map((i) => `; ${i.name} is a single bed (${i.kind}): a double (${i.for}) does not fit with room to reach it (${i.why})`).join('');

/** The claims refusals (#3701): the world's claims judge answers for the whole edit, never for one piece. */
const CLAIM_REFUSALS = new Set(['edit.claimed', 'edit.outside-claim', 'edit.claim-unknown']);

/** `furnishOps`' answer checked as the edit it makes: `check(ops)` is the world's own edit check on the copy, under the
 *  edit's claim. A piece it refuses (its admission, its slot) is dropped with the refusal's name, with what goes on
 *  it, and the rest checked again, as today drops a piece that does not fit; a claims refusal is the furnish's own. */
export function checkedFurnish(out, check) {
  let { ops } = out;
  const head = out.says.slice(0, out.says.length - swapped(out.instead, out.placed).length);
  for (let k = 0; k < 64 && ops.length; k++) {
    const v = check(ops);
    if (CLAIM_REFUSALS.has(v.code)) return { ...v, ok: false };
    if (v.ok || v.op === undefined || !ops[v.op]) break;
    const gone = new Set([ops[v.op].name]);
    for (const o of ops) if (gone.has(o.in)) gone.add(o.name);
    out.dropped.push(...out.placed.filter((_, i) => gone.has(ops[i]?.name)).map((p) => ({ name: p.name, why: v.code })));
    out.placed = out.placed.filter((_, i) => !gone.has(ops[i]?.name));
    ops = ops.filter((o) => !gone.has(o.name));
  }
  if (!ops.length) return no('furnish.nothing', `nothing to furnish: ${out.notes.concat(out.dropped.map((d) => `${d.name} (${d.why})`)).slice(0, 8).join('; ')}`);
  const why = out.dropped.slice(0, 8).map((d) => `${d.name} (${d.why})`);
  return { ops, pieces: out.placed.map((p) => p.name), says: `${head.replace(/\d+ pieces/, `${ops.length} pieces`).replace(/\d+ dropped/, `${out.dropped.length} dropped`)}${swapped(out.instead, out.placed)}${why.length ? `; dropped: ${why.join(', ')}` : ''}` };
}
