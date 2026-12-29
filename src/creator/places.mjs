// A creator names a place (K14, #6064; the catalog design, docs/design/soul-catalog.md sections 3 and 5): "this room
// is the cinema" becomes an `eden:place` every Soul's `find` reaches by its name and aliases. The place always stands
// under the open ground, also when it is a room inside a building, as `shapes.mjs` lays a place by its shape; inside
// a building it names the building and the storey (field 107), so nothing in the building's tree changes. Made on the
// daemon's copy and sent as any edit is: checked, committed or refused whole, logged and undoable.
//
//   name-place '<name>' <where> [--alias '<a>' ...] [--use '<use>' ...] [--what '<words>']    a new named place
//   reshape <place id> <where>                                            its outline (and building) again; a wood's or
//                                                                         a lawn's too, on the open ground
//   reshape <wood id> --without <id> [<id> ...] [--pad m]                 a wood's outline less the ground of those things, and as
//                                                                         far round them as a tree's crown reaches (2.5 m)
//
// where is one of:
//   --around <id> [<id> ...] [--pad m]       the box round those things, padded (1.5 m); their building and storey
//   --here <soul> [--size w,d]               a box (6 by 6 m) round where that Soul stands, on its floor
//   --rect cx,cz,w,d | --circle cx,cz,r | --area '[[x,z],...]' [--in <building> [--level n]]   metres, the world's frame
//   --room <id>                              the room that thing, Soul or room is in ("that room is Chiba's kitchen"): the
//                                            building's own room takes the words, nothing is made; what it was called stays another name
//
// Its words change with `about <id> --title | --alias | --use | --what`, and `remove <id>` removes it. A place does not ride
// with its building, since it is not under it: `withRiders` adds the same move or removal for every place whose
// field 107 names a node a batch moves or removes, and so for every labelled part of a thing (`parts.mjs`, #6450).

import { takeOpt, usage } from './flags.mjs';
import { boxesOf, CROWN_M, cutOut } from './plan-geometry.mjs';
import { shapeOf, shapeOps } from './shapes.mjs';
import { roomOnFloor } from '../brief/brief.mjs';
import { plantsOf } from '../brief/copy.mjs';
import { cleanName, nameSaid } from '../soul/clean.mjs';
import { framesOf, put, spotsOf } from './things.mjs';

export const PLACE_VERBS = ['name-place', 'reshape'];
/** A named place's fields (the design's section 3): name, aliases, description and uses as words, the outline in mm in
 *  the world's frame, and the building and storey it is in. */
export const F = { NAME: 4, ALIASES: 101, WHAT: 106, USES: 109, OUTLINE: 11, IN: 107, LEVEL: 5 };
/** The padding round things (m), a box round a Soul (m), and the most words a field takes (`replica` WORDS_MOST). */
export const PAD_M = 1.5, SIZE_M = [6, 6], NAME_MOST = 120, ALIASES_MOST = 64, WHAT_MOST = 2000;
/** A node's uses (field 109, #6447): what a Soul goes to it to do, verb first ("wash hands"), one a line; at most
 *  this many, each at most this many bytes. Their case is kept as written. */
export const USES_MOST = 8, USE_BYTES = 48;

/** Why `list` is not a node's uses, the limits named; null when it is. */
export function usesRefusal(list) {
  const how = `uses are at most ${USES_MOST} lines, each one line of at most ${USE_BYTES} bytes`;
  if (!Array.isArray(list)) return `${how}: give a list`;
  if (list.length > USES_MOST) return `${how}: ${list.length} given`;
  const wrong = list.find((u) => typeof u !== 'string' || !u.trim() || /[\r\n]/.test(u) || Buffer.byteLength(u.trim()) > USE_BYTES);
  return wrong === undefined ? null : `${how}: not ${JSON.stringify(wrong)}`;
}

/** A node's uses as field 109 holds them: one a line, each once. */
export const usesWords = (list) => [...new Set(list.map((u) => u.trim()))].join('\n');
/** The most things an answer lists as held. */
export const HOLDS_MOST = 24;
const HOW = "name-place '<name>' (--room <thing, Soul or room> | --around <id> ... [--pad m] | --here <soul> [--size w,d] | --rect cx,cz,w,d | --circle cx,cz,r | --area '[[x,z],...]' [--in <building> [--level n]]) [--alias '<a>' ...] [--use '<use>' ...] [--what '<words>']";
const RESHAPE = 'reshape <id of a named place, a wood, a lawn> (--around <id> ... | --here <soul> [--size w,d] | --rect | --circle | --area [--in <building> [--level n]] | of a wood: --without <id> ... [--pad m])';

const no = (code, detail) => ({ ok: false, code, detail });
const plain = (k) => String(k).split('@')[0];
const isFloor = (n) => /:floor$/.test(plain(n?.kind));
const round2 = (v) => Math.round(v * 100) / 100 + 0;
const line = (t) => (typeof t === 'string' && t.trim() && !/[\r\n]/.test(t) ? t.trim() : null);

/** The words of `name-place` or `reshape` as the daemon reads them. */
export function placeVerbOf(verb, words) {
  const args = [...words], out = { verb };
  const take = (k) => takeOpt(args, k);
  for (const [f, words] of [['around', 'the things the place goes round'], ...(verb === 'reshape' ? [['without', 'the things whose ground is cut out of it']] : [])]) {
    const k = args.indexOf(`--${f}`);
    if (k < 0) continue;
    let j = k + 1;
    while (j < args.length && !String(args[j]).startsWith('--')) j++;
    out[f] = args.slice(k + 1, j);
    args.splice(k, j - k);
    if (!out[f].length || out[f].some((id) => !String(id).trim())) throw usage(`--${f} <id> ...: ${words}; nothing was sent`);
  }
  for (const f of ['room', 'pad', 'here', 'size', 'rect', 'circle', 'area', 'in', 'level', 'what']) { const v = take(`--${f}`); if (v !== undefined) out[f] = v; }
  const aliases = [];
  for (let a; (a = take('--alias')) !== undefined;) aliases.push(a);
  if (aliases.length) out.aliases = aliases;
  const uses = [];
  for (let u; (u = take('--use')) !== undefined;) uses.push(u);
  if (uses.length) out.uses = uses;
  if (args.length !== 1 || String(args[0]).startsWith('--')) throw usage(verb === 'reshape' ? RESHAPE : HOW);
  if (verb === 'reshape') {
    if (out.room !== undefined) throw usage(`${RESHAPE}: --room names a room as it is`);
    if (aliases.length || uses.length || out.what !== undefined) throw usage(`${RESHAPE}: its words change with about <id> --title | --alias | --use | --what`);
    out.ref = args[0];
  } else out.name = args[0];
  return out;
}

/** An id as a batch writes it inside a value: `[{hex: scope}, counter]`. */
const idValue = (id) => { const [scope, counter] = String(id).split('-'); return [{ hex: scope }, Number(counter)]; };
/** Field 107's value: `[[scope, counter], level]`, or `[[scope, counter]]` for every storey. */
export const inValue = (at) => [idValue(at.in), ...(at.level !== undefined ? [at.level] : [])];
/** A box of `w` by `d` m round (x, z), as its four corners. */
const box = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const pairOf = (v, flag) => {
  const p = String(v ?? '').split(',').map(Number);
  return p.length === 2 && p.every((n) => n > 0 && n <= 500) ? p : no('place.point', `--${flag} w,d in metres, more than 0 and at most 500, not ${v}`);
};

/**
 * Where `w` points, on `nodes` (an export of the copy) and `rows` (the copy's rows, for Souls' bodies): `{ area: [[x,
 * z] m, ...], in?: <building id>, level?: n }`, or a refusal by name. Every way ends as coordinates in the world's frame.
 */
export function pointed(w, { nodes, rows = [] }) {
  const shaped = ['rect', 'circle', 'area'].filter((k) => w[k] !== undefined);
  const ways = [w.around !== undefined, w.here !== undefined, shaped.length > 0].filter(Boolean).length;
  if (ways !== 1) return no('place.point', 'point one way: --around <id> ..., --here <soul>, or --rect | --circle | --area');
  if (w.pad !== undefined && w.around === undefined) return no('place.point', '--pad goes with --around');
  if (w.size !== undefined && w.here === undefined) return no('place.point', '--size goes with --here');
  if ((w.in !== undefined || w.level !== undefined) && !shaped.length) return no('place.point', '--in and --level go with --rect, --circle or --area; --around and --here take the building of what they name');
  const byId = new Map(nodes.map((n) => [n.id, n])), frame = framesOf(nodes);
  /** The building and storey a node stands on: its nearest floor's thing and level; none on the open ground. */
  const storey = (id) => {
    for (let n = byId.get(String(id)); n; n = byId.get(n.parent)) if (isFloor(n)) return { in: n.parent, level: Number(n.fields?.[F.LEVEL] ?? 0) };
    return {};
  };
  if (w.around !== undefined) {
    const ids = w.around.map(String), missing = ids.filter((id) => !byId.has(id));
    if (!ids.length || missing.length) return no('place.where', `--around names things describe lists: no ${missing.join(', ') || 'id'} here`);
    const pad = w.pad === undefined ? PAD_M : Number(w.pad);
    if (!(pad >= 0 && pad <= 50)) return no('place.point', `--pad is 0 to 50 m, not ${w.pad}`);
    const spots = spotsOf(nodes), at = ids.map((id) => spots.get(id));
    const xs = at.map((s) => s.x), zs = at.map((s) => s.z);
    const storeys = ids.map(storey), buildings = new Set(storeys.map((s) => s.in ?? null));
    if (buildings.size > 1) return no('place.apart', 'those things are in different buildings (or some on the open ground): name things in one');
    const levels = new Set(storeys.map((s) => s.level));
    const area = box(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad);
    return { area, ...(storeys[0].in ? { in: storeys[0].in, ...(levels.size === 1 ? { level: storeys[0].level } : {}) } : {}) };
  }
  if (w.here !== undefined) {
    const want = String(w.here), lower = want.toLowerCase(), bare = want.replace(/^s_/, '');
    const body = rows.find((r) => r.soul && (r.soul === want || r.soul === bare || r.id === want)) ?? rows.find((r) => r.soul && String(r.name ?? '').toLowerCase() === lower);
    const parent = body && byId.get(body.parent);
    if (!body || !Array.isArray(body.pos) || !parent) return no('place.no-soul', `no Soul ${want} stands in this world now: give its id or name as status or look shows it`);
    const size = w.size === undefined ? SIZE_M : pairOf(w.size, 'size');
    if (size.ok === false) return size;
    const p = put(frame(parent), Number(body.pos[0]) / 1e6, Number(body.pos[2]) / 1e6);
    return { area: box(p.x - size[0] / 2, p.z - size[1] / 2, p.x + size[0] / 2, p.z + size[1] / 2), ...storey(body.parent) };
  }
  const s = shapeOf(w);
  if (s.ok === false) return s;
  if (w.level !== undefined && w.in === undefined) return no('place.level', '--level goes with --in <building>');
  if (w.in === undefined) return { area: s.area };
  const b = byId.get(String(w.in));
  if (!b) return no('place.where', `--in names a building describe lists: no ${w.in} here`);
  const levels = nodes.filter((n) => n.parent === b.id && isFloor(n)).map((n) => Number(n.fields?.[F.LEVEL] ?? 0));
  if (!levels.length) return no('place.not-a-building', `${w.in} has no floors: --in names a building`);
  if (w.level === undefined) return { area: s.area, in: b.id };
  if (!/^-?\d+$/.test(String(w.level)) || !levels.includes(Number(w.level))) return no('place.level', `${w.in} has levels ${[...new Set(levels)].sort((a, c) => a - c).join(', ')}, not ${w.level}`);
  return { area: s.area, in: b.id, level: Number(w.level) };
}

/** The room `want` is in: a room's own id, or a thing or Soul (its id or name) in one, by the tree or, standing on a floor, by that
 *  floor's rooms' outlines. The room's row, or a refusal by name. */
export function roomFor(want, rows) {
  const byId = new Map(rows.map((r) => [r.id, r])), bare = String(want).replace(/^s_/, ''), lower = String(want).toLowerCase();
  const it = byId.get(String(want)) ?? rows.find((r) => r.soul && (r.soul === want || r.soul === bare)) ?? rows.find((r) => r.soul && String(r.name ?? '').toLowerCase() === lower);
  if (!it) return no('place.where', `--room names a room, or a thing or a Soul in it: no ${want} here`);
  for (let r = it; r; r = byId.get(r.parent)) {
    if (/:room$/.test(plain(r.kind))) return r;
    const under = byId.get(r.parent), room = under && /:floor$/.test(plain(under.kind)) ? roomOnFloor(byId, under, r) : null;
    if (room) return room;
  }
  return no('place.in-no-room', `${nameSaid(it.name, it.id)} is in no room of a building: name the place round it, with --around ${it.id} or --rect`);
}

/** A name of `row` as it was written (`called`), where it is printed otherwise: what is kept in the world is never the printed one. */
const asWritten = (row, name) => (row.called ?? []).find((c) => cleanName(c) === name)?.replace(/\s*\n\s*/g, ' ') ?? name;

/** Whether (x, z) is inside the ring `pts` ([[x, z], ...], the same units). */
function inside(pts, x, z) {
  let yes = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) yes = !yes;
  }
  return yes;
}

/** What a place at `at` holds on `nodes`: the things and Souls whose spot is inside its outline, under its building and
 *  on its storey when it names them. `{ count, things: [{ id, name?, kind }] }`, at most HOLDS_MOST listed. */
export function holdsOf(at, { nodes, rows = [] }) {
  const byId = new Map(nodes.map((n) => [n.id, n])), spots = spotsOf(nodes), frame = framesOf(nodes), names = new Map(rows.map((r) => [r.id, r.name]));
  const on = (id) => {
    if (at.in === undefined) return true;
    for (let n = byId.get(String(id)); n; n = byId.get(n.parent)) if (isFloor(n)) return n.parent === at.in && (at.level === undefined || Number(n.fields?.[F.LEVEL] ?? 0) === at.level);
    return false;
  };
  const out = [];
  for (const n of nodes) {
    if (n.parent === null || n.id === at.in || n.id === at.id || /:(ground|floor|place|extent|room|world)$/.test(plain(n.kind))) continue;
    const s = spots.get(n.id);
    if (inside(at.area, s.x, s.z) && on(n.parent)) out.push({ id: n.id, ...(names.get(n.id) ? { name: names.get(n.id) } : {}), kind: plain(n.kind) });
  }
  for (const r of rows) {
    const parent = r.soul && Array.isArray(r.pos) ? byId.get(r.parent) : null;
    if (!parent) continue;
    const p = put(frame(parent), Number(r.pos[0]) / 1e6, Number(r.pos[2]) / 1e6);
    if (inside(at.area, p.x, p.z) && on(r.parent)) out.push({ id: r.id, ...(r.name ? { name: r.name } : {}), kind: 'soul' });
  }
  return { count: out.length, things: out.slice(0, HOLDS_MOST) };
}

/** The answer's view of a place at `at`: its outline (m), size, building and storey, and what it holds. */
function viewOf(at, world) {
  const xs = at.area.map((p) => p[0]), zs = at.area.map((p) => p[1]);
  const size = [round2(Math.max(...xs) - Math.min(...xs)), round2(Math.max(...zs) - Math.min(...zs))];
  const middle = [round2((Math.max(...xs) + Math.min(...xs)) / 2), round2((Math.max(...zs) + Math.min(...zs)) / 2)];
  return { outline: at.area.map((p) => p.map(round2)), middle, size, ...(at.in ? { in: at.in } : {}), ...(at.level !== undefined ? { level: at.level } : {}), holds: holdsOf(at, world) };
}
const said = (v) => `${v.size[0]} x ${v.size[1]} m round ${v.middle[0]}, ${v.middle[1]}${v.in ? ` in ${v.in}${v.level !== undefined ? ` level ${v.level}` : ''}` : ''}, holding ${v.holds.count}`;

/** A room as `pointed` gives a place: its outline in metres in the world's frame, its building and storey. */
function roomAt(room, nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n])), n = byId.get(room.id), floor = byId.get(n?.parent);
  if (!n || !(room.outline?.length >= 3)) return no('place.in-no-room', `${nameSaid(room.name, room.id)} has no outline of its own: name the place round what is in it, with --around`);
  const f = framesOf(nodes)(n), area = room.outline.map(([x, z]) => { const p = put(f, Number(x) / 1000, Number(z) / 1000); return [p.x, p.z]; });
  return { area, ...(floor && isFloor(floor) ? { in: floor.parent, level: Number(floor.fields?.[F.LEVEL] ?? 0) } : {}) };
}

/** An area laid on the open ground by its outline alone, as `place eden:woodland --area` lays it: no road (a line), no
 *  water (its hollow is dug), nothing of a building. */
const LINE = 16, WATER = 18;
function isArea(n, nodes) {
  const under = nodes.find((x) => x.id === n.parent);
  return /:ground$/.test(plain(under?.kind)) && n.fields?.[F.OUTLINE]?.length >= 3 && !n.fields[LINE]?.length && n.fields[WATER] === undefined;
}
/** `reshape` of such an area: the same outline field, in the area's own frame. What it is of (a wood's trees) stays. */
function areaAgain(n, at, world) {
  if (at.in) return no('place.where', `${n.id}, of kind ${plain(n.kind)}, lies on the open ground: give its new outline there, with --rect, --circle or --area and no --in`);
  const f = framesOf(world.nodes)(n), c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  const value = at.area.map(([x, z]) => [((x - f.x) * c - (z - f.z) * s) * 1000, ((x - f.x) * s + (z - f.z) * c) * 1000].map((v) => Math.round(v) + 0));
  const view = { id: n.id, ...viewOf({ ...at, id: n.id }, world) };
  return { ops: [{ op: 'set', node: n.id, field: F.OUTLINE, value }], says: `reshaped ${plain(n.kind)} ${n.id}: ${said(view)}`, place: view };
}

const SOLIDS = 12, PARAMS = 19, SCALE = 23;
/** The ground of the thing `n` with `pad` m round it, as four corners in the world's frame: round its solids and its size, or
 *  round its outline (a square, a pond); null for one that has none of these. */
function groundUnder(n, frame, entry, pad) {
  const outline = n.fields?.[F.OUTLINE], scale = Number(n.fields?.[SCALE] ?? 1e6) / 1e6;
  const pts = outline?.length >= 3 ? outline.map(([x, z]) => [Number(x) / 1000, Number(z) / 1000]) : boxesOf(entry, n.fields?.[SOLIDS]).flatMap(([cx, cz, hx, hz, yaw]) => {
    const t = (yaw / 180_000) * Math.PI, c = Math.cos(t), s = Math.sin(t);
    return box(-hx, -hz, hx, hz).map(([u, k]) => [cx + u * c + k * s, cz - u * s + k * c].map((v) => (v * scale) / 1000));
  });
  if (!pts.length) return null;
  const [xs, zs] = [0, 1].map((k) => pts.map((p) => p[k]));
  return box(Math.min(...xs) - pad, Math.min(...zs) - pad, Math.max(...xs) + pad, Math.max(...zs) + pad).map(([x, z]) => { const p = put(frame, x, z); return [p.x, p.z]; });
}
/** `reshape <wood> --without <id> ...`: its outline less the ground of those things, so that no tree stands in or over them. */
function areaWithout(w, { nodes, rows, entryOf }) {
  const other = ['around', 'here', 'rect', 'circle', 'area', 'in', 'level', 'size'].filter((k) => w[k] !== undefined);
  if (other.length) return no('place.point', `--without cuts its outline as it is: leave out --${other.join(', --')}`);
  const pad = w.pad === undefined ? CROWN_M : Number(w.pad);
  if (!(pad >= 0 && pad <= 50)) return no('place.point', `--pad is 0 to 50 m, not ${w.pad}`);
  const byId = new Map(nodes.map((n) => [n.id, n])), p = byId.get(String(w.ref)), ids = w.without.map(String), missing = ids.filter((id) => !byId.has(id));
  // a page draws the edge of a lawn or a square along its outline, so also along the line that joins a hole to it: only plants show none
  if (!p || !isArea(p, nodes) || !plantsOf(p.fields[PARAMS])) return no('place.where', `${w.ref}${p ? `, of kind ${plain(p.kind)}, has no plants --without could cut` : ' is nothing in the world'}: --without cuts a wood or a meadow, an area on the open ground whose plants a page strews over it${p && isArea(p, nodes) ? '; for this one give the new outline, with --area' : ''}`);
  if (missing.length) return no('place.where', `--without names things describe lists: no ${missing.join(', ')} here`);
  const frame = framesOf(nodes), own = frame(p), was = p.fields[F.OUTLINE].map(([x, z]) => { const q = put(own, Number(x) / 1000, Number(z) / 1000); return [q.x, q.z]; });
  let area = was;
  for (const id of ids) {
    const n = byId.get(id), cut = groundUnder(n, frame(n), entryOf(n.kind), pad);
    if (!cut) return no('place.where', `${id}, of kind ${plain(n.kind)}, has no size of its own to cut out: give the new outline, with --area`);
    area = cutOut(area, cut);
    if (!area) return no('place.where', `nothing of ${w.ref} is left beside ${ids.join(', ')}: \`remove ${w.ref}\` takes it away`);
  }
  if (area === was) return no('place.where', `${w.ref} doesn't reach within ${pad} m of ${ids.join(', ')}: nothing of it stands there`);
  const got = areaAgain(p, { area }, { nodes, rows });
  return { ...got, says: `${got.says}, less the ground of ${ids.join(', ')} and ${pad} m round it; its other plants are laid anew and may stand elsewhere` };
}

/**
 * The batch `name-place` or `reshape` (`placeVerbOf`) makes on the copy: `nodes` an export of it, `rows` its rows,
 * `ground` the open ground's id, `kind` the world's `eden:place`. Gives { ops, says, place } or a refusal by name.
 */
export function placeOps(kind, w, { nodes, rows = [], ground, entryOf = () => undefined }) {
  if (w.without !== undefined) return areaWithout(w, { nodes, rows, entryOf });
  const others = ['around', 'here', 'rect', 'circle', 'area', 'in', 'level', 'pad', 'size'].filter((k) => w[k] !== undefined);
  if (w.room !== undefined && others.length) return no('place.point', `--room names the whole room: leave out --${others.join(', --')}`);
  const room = w.room === undefined ? null : roomFor(w.room, rows);
  if (room?.ok === false) return room;
  const at = room ? roomAt(room, nodes) : pointed(w, { nodes, rows });
  if (at.ok === false) return at;
  if (w.verb === 'reshape') {
    const p = nodes.find((n) => n.id === String(w.ref));
    if (p && plain(p.kind) !== 'eden:place' && isArea(p, nodes)) return areaAgain(p, at, { nodes, rows });
    if (!p || plain(p.kind) !== 'eden:place') return no('place.where', `${w.ref}${p ? `, of kind ${plain(p.kind)}, is no area reshape draws again` : ' is nothing in the world'}: reshape takes a named place (kind eden:place), or a wood, a lawn or another area on the open ground`);
    const ops = [{ op: 'set', node: p.id, field: F.OUTLINE, value: at.area.map(([x, z]) => [Math.round(x * 1000), Math.round(z * 1000)]) }];
    if (at.in) ops.push({ op: 'set', node: p.id, field: F.IN, value: inValue(at) });
    else if (p.fields?.[F.IN] !== undefined) ops.push({ op: 'set', node: p.id, field: F.IN, value: false });
    const view = { id: p.id, ...viewOf(at, { nodes, rows }) };
    return { ops, says: `reshaped ${p.id}: ${said(view)}`, place: view };
  }
  const name = line(w.name);
  if (!name || name.length > NAME_MOST) return no('place.words', `a place's name is one line of 1 to ${NAME_MOST} characters`);
  const aliases = (w.aliases ?? []).map(line);
  if (aliases.some((a) => !a) || aliases.length > ALIASES_MOST) return no('place.words', `aliases are 1 to ${ALIASES_MOST} lines of words`);
  const what = w.what === undefined ? undefined : String(w.what).trim();
  if (what !== undefined && (!what || Buffer.byteLength(what) > WHAT_MOST)) return no('place.words', `--what is 1 to ${WHAT_MOST} bytes of words`);
  const uses = w.uses ?? [], badUses = usesRefusal(uses);
  if (badUses) return no('place.words', badUses);
  if (room) {
    // What it was called stays another name of it: a Soul that knew the room by that still finds it.
    const was = room.titled && room.name !== name ? room.name : undefined;
    const names = [...new Set([...aliases, ...(room.aliases ?? []).map((a) => asWritten(room, a)), ...(was ? [asWritten(room, was)] : [])])].filter((a) => a !== name).slice(0, ALIASES_MOST);
    const set = (field, value) => ({ op: 'set', node: room.id, field, value });
    const view = { id: room.id, ...(was ? { was } : {}), ...viewOf(at, { nodes, rows }) };
    return {
      ops: [set(F.NAME, { words: name }), ...(names.length ? [set(F.ALIASES, { words: names.join('\n') })] : []), ...(what ? [set(F.WHAT, { words: what })] : []), ...(uses.length ? [set(F.USES, { words: usesWords(uses) })] : [])],
      says: `the room ${was ? `called ${nameSaid(was)} ` : ''}is now called ${nameSaid(name)}: ${said(view)}`, place: view,
    };
  }
  // The open ground: the node holding the tiles, else the one of kind `*:ground` (a flat ground holds none).
  const under = ground ?? nodes.find((n) => /:ground$/.test(plain(n.kind)))?.id;
  if (!under) return no('place.no-ground', 'this world has no open ground: a named place stands on it');
  const fields = {
    [F.NAME]: { words: name },
    ...(aliases.length ? { [F.ALIASES]: { words: [...new Set(aliases)].join('\n') } } : {}),
    ...(what ? { [F.WHAT]: { words: what } } : {}),
    ...(uses.length ? { [F.USES]: { words: usesWords(uses) } } : {}),
    ...(at.in ? { [F.IN]: inValue(at) } : {}),
  };
  const s = shapeOps(kind, { area: JSON.stringify(at.area), fields }, under);
  if (s.ok === false) return s;
  const view = viewOf(at, { nodes, rows });
  return { ops: s.ops, says: `named ${nameSaid(name)}: ${said(view)}`, place: view };
}

/**
 * soulsimulation#8526: `ops` with, for each removal of a node, the removal of every node that is `part_of` it (a
 * programme's parts, each its own notice, `event --programme`), at any depth. Removing a programme left its parts'
 * notices standing, and the next programme at those places was refused `edit.overlaps-thing`.
 */
export function withParts(nodes, ops) {
  const of = new Map();
  for (const n of nodes) for (const l of n.links ?? []) {
    if (!/:part_of$/.test(plain(l.type)) || l.ends?.[0] !== n.id || l.ends[1] === undefined) continue;
    of.set(l.ends[1], [...(of.get(l.ends[1]) ?? []), n.id]);
  }
  if (!of.size) return ops;
  const removed = new Set(ops.filter((o) => o?.op === 'remove').map((o) => String(o.node))), out = [...ops];
  for (const todo = [...removed]; todo.length;) {
    for (const id of of.get(todo.pop()) ?? []) if (!removed.has(id)) { removed.add(id); todo.push(id); out.push({ op: 'remove', node: id }); }
  }
  return out;
}

/**
 * `ops` with, for each move or removal of a node, the same for every named place whose field 107 names that node or
 * a building under it (a kiosk on a hall's floor, a building on a deck); a place stands under the open ground, so it
 * does not ride with its building by itself. A removal removes it; a move carries its outline rigidly as the moved
 * node's frame moves and turns. A labelled part of a thing (#6450: `eden:part`, field 107 its thing) stands beside its
 * thing, not under it, and goes the same way: removed with it, its own spot carried rigidly. `nodes` is an export of
 * the copy as it is before the batch.
 */
export function withRiders(nodes, ops) {
  if (!Array.isArray(ops) || !ops.some((o) => o?.op === 'move' || o?.op === 'remove')) return ops;
  ops = withParts(nodes, ops);
  const tied = (n) => Array.isArray(n.fields?.[F.IN]) && n.fields[F.IN][0]?.id;
  const places = nodes.filter((n) => plain(n.kind) === 'eden:place' && tied(n)), parts = nodes.filter((n) => plain(n.kind) === 'eden:part' && tied(n) && n.pose);
  if (!places.length && !parts.length) return ops;
  const byId = new Map(nodes.map((n) => [n.id, n])), frame = framesOf(nodes), out = [...ops];
  const removed = new Set(ops.filter((o) => o?.op === 'remove').map((o) => String(o.node)));
  const reshaped = new Set(ops.filter((o) => o?.op === 'set' && Number(o.field) === F.OUTLINE).map((o) => String(o.node)));
  const moved = new Set(ops.filter((o) => o?.op === 'move').map((o) => String(o.node)));
  for (const o of ops) {
    if (o?.op !== 'move' && o?.op !== 'remove') continue;
    const id = String(o.node), n = byId.get(id);
    /** Whether building `b` is the moved or removed node, or stands under it. */
    const within = (b) => { for (let x = byId.get(b); x; x = byId.get(x.parent)) if (x.id === id) return true; return false; };
    // A part under the moved or removed node already goes with it.
    for (const p of parts.filter((q) => within(q.fields[F.IN][0].id) && !within(q.id) && !removed.has(q.id) && !moved.has(q.id))) {
      if (o.op === 'remove') { out.push({ op: 'remove', node: p.id }); removed.add(p.id); continue; }
      const to = movedFrame(o, n, byId, frame);
      if (!to) continue;
      // Its spot and facing in the moved node's frame, then in the new one, then in its own parent's.
      const from = frame(n), was = frame(p), c = Math.cos(from.yaw), s = Math.sin(from.yaw);
      const dx = was.x - from.x, dz = was.z - from.z, q = put(to, dx * c - dz * s, dx * s + dz * c);
      const pf = frame(byId.get(p.parent)), ex = q.x - pf.x, ez = q.z - pf.z, pc = Math.cos(pf.yaw), ps = Math.sin(pf.yaw);
      const lift = Array.isArray(o.atUm) ? Number(o.atUm[1]) - Number(n.pose.at[1]) : Array.isArray(o.at) ? Number(o.at[1]) * 1000 - Number(n.pose.at[1]) : 0;
      const sup = p.pose.support;
      out.push({
        op: 'move', node: p.id, atUm: [Math.round((ex * pc - ez * ps) * 1e6), Math.round(Number(p.pose.at[1]) + lift), Math.round((ex * ps + ez * pc) * 1e6)],
        orientation: quatOfYaw(was.yaw - from.yaw + to.yaw - pf.yaw),
        ...(sup ? { support: { which: sup.which, ...(sup.node ? { node: sup.node } : {}), ...(sup.height !== undefined ? { height: Number(sup.height) } : {}) } } : {}),
      });
      moved.add(p.id);
    }
    for (const p of places.filter((q) => within(q.fields[F.IN][0].id) && !removed.has(q.id))) {
      if (o.op === 'remove') { out.push({ op: 'remove', node: p.id }); removed.add(p.id); continue; }
      const to = movedFrame(o, n, byId, frame);
      const ring = p.fields[F.OUTLINE];
      if (!to || reshaped.has(p.id) || !Array.isArray(ring)) continue;
      const from = frame(n), c = Math.cos(from.yaw), s = Math.sin(from.yaw);
      const value = ring.map(([X, Z]) => {
        const dx = Number(X) / 1000 - from.x, dz = Number(Z) / 1000 - from.z;
        const q = put(to, dx * c - dz * s, dx * s + dz * c);
        return [Math.round(q.x * 1000), Math.round(q.z * 1000)];
      });
      out.push({ op: 'set', node: p.id, field: F.OUTLINE, value });
      reshaped.add(p.id);
    }
  }
  return out;
}

/** A turn about +y by `yaw` radians, as a pose writes it (`things.mjs` `quatOf`): the first non-zero part positive. */
const quatOfYaw = (yaw) => { const q = [Math.round(Math.cos(yaw / 2) * 2 ** 30), 0, Math.round(Math.sin(yaw / 2) * 2 ** 30), 0]; return q[0] < 0 || (q[0] === 0 && q[2] < 0) ? q.map((c) => (c === 0 ? 0 : -c)) : q; };
const yawOf = (o) => (Array.isArray(o) ? 2 * Math.atan2(Number(o[2]), Number(o[0])) : 0);
/** The frame a move op `o` gives node `n` on the open ground, or null when it names no spot. */
function movedFrame(o, n, byId, frame) {
  if (!n?.pose) return null;
  const local = Array.isArray(o.atUm) ? o.atUm.map((v) => Number(v) / 1e6) : Array.isArray(o.at) ? o.at.map((v) => Number(v) / 1000) : null;
  if (!local) return null;
  // As the world reads a move (`replica` `spot_of`): its yaw, else its orientation, else no turn at all.
  const turn = o.yaw !== undefined ? (Number(o.yaw) / 1000) * (Math.PI / 180) : o.orientation ? yawOf(o.orientation) : 0;
  const base = n.parent === null ? { x: 0, z: 0, yaw: 0 } : frame(byId.get(n.parent));
  return { ...put(base, local[0], local[2]), yaw: base.yaw + turn };
}
