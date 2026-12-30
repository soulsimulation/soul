// A building an agent says in a few words (`"building": {"round": 6, "storeys": ["hall", "library", "reading room"]}`, metres),
// as what a world walks on (the record's `building` section: floors, rooms, openings, stairs, doors; and its walls as walk
// boxes; whole mm) and as shapes a page draws. The stairs climb along the wall, bending with it, and each upper floor is
// open where the flight below comes through. The world makes the rooms, the ways and a door that opens of it when a thing
// of the kind is placed.

import { OPENINGS, openingsAmong, openingsOn, openingsRead, openingsSaid, clearOf, paneOf, seated, waysIn } from './openings.mjs';
import { CORNER, DOOR, MOST, THIN, boxes, boxesIn, divided, middleOf, outlines, round, squares, walked } from './rooms.mjs';

const refuse = (detail, shapes = false) => Object.assign(new Error(detail), { code: 'kit.building', shapes });
/** mm: the floor a body comes in on; a floor's thickness; the head a flight needs over it; a flight's own thickness. */
const FOOT = 100, SLAB = 200, HEAD = 2_000, TREAD = 250;
/** mm: a flight's distance from the wall and from the open edge; the clear floor before its foot and after its top. */
const OFF_WALL = 60, OFF_EDGE = 40, LANDING = 1_100, STEP_ON = 250;
/** mm: a body stands this far, from its middle, from what is beside it (a Soul of the common size and 60 to spare); a floor it is not caught on goes on this far. */
const BODY = 340, ON = 1_500, SHOULDER = 310; // on a flight nothing comes nearer than SHOULDER to its middle
/** How far a flight goes along for each mm it rises, and how high a step is, about, mm. */
const GOES = 1.45, RISER = 210;
/** The fewest steps a flight is drawn with, where a high building has to do with the shapes one kind may have. */
const STEPS_LEAST = 7;
/** The most points a floor's outline or a flight's path has in a record; the most sides a round building has, so that a floor with an opening keeps within them. */
const POINTS = 32, ROUND = 16;
/** mm: nobody steps over a sill this high; the glass over a lower one stands in the way up to a rail's height. */
const LOW = 700;
const RAIL = 1_000, OVERHEAD = 1_800, SIDES = { front: 0, right: 90, back: 180, left: 270 };
/** The opening a door of the library fits at its own size, mm. */
const LEAF = { wide: 1_200, high: 2_330 };
/** The colours of its parts where the kit's palette names none: `recolor --part wall` finds them. */
export const COLOURS = { wall: '#e6dcc8', floor: '#a9825a', stair: '#8f6b47', rail: '#5b4632', roof: '#8a4b38', trim: '#f3ecdc', glass: '#bcd9e0' };
const MADE_OF = { wall: 'plaster', floor: 'wood', stair: 'wood', rail: 'wood', roof: 'tile', trim: 'plaster', glass: 'glass' };
const WORDS = ['round', 'size', 'polygon', 'storeys', 'stairs', 'doors', 'windows', 'openings', 'wall', 'roof'];

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k], len = (v) => Math.hypot(...v), whole = Math.round, at = (p) => p.map((v) => whole(v) + 0);
const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
const mm = (v, what, least, most) => { if (!Number.isFinite(v) || v < least || v > most) throw refuse(`building.${what} is ${least} to ${most} m, not ${JSON.stringify(v)}`); return whole(v * 1000); };
const known = (o, words, what) => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw refuse(`building${what} is an object with ${words.join(', ')}`); for (const k of Object.keys(o)) if (!words.includes(k)) throw refuse(`building${what}.${k} is no word of it: ${words.join(', ')}`); };
const mdeg = (a) => ((whole((a * 180_000) / Math.PI) % 360_000) + 360_000) % 360_000;
/** The turn, millidegrees, that lays a box's length along `d`, and that of what faces along `n`. */
const lies = (d) => mdeg(Math.atan2(-d[1], d[0])), faces = (n) => mdeg(Math.atan2(n[0], n[1]));
const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l]; };
/** Along side `i` of a ring, and out of it. */
const along = (ring, i) => unit(add(ring[(i + 1) % ring.length], ring[i], -1)), out = (ring, i) => { const u = along(ring, i); return [-u[1], u[0]]; };

/** The outline, its corners in the order that has the outside on the left of each side. */
function outline(b, wide) {
  const given = ['round', 'size', 'polygon'].filter((k) => b[k] !== undefined);
  if (given.length !== 1) throw refuse('building has one of round (how wide it is), size [width, depth] or polygon [[x, z], ...], in metres');
  let ring;
  if (b.round !== undefined) {
    const R = mm(b.round, 'round', 3, 60) / 2;
    let n = ROUND; while (n > 6 && 2 * R * Math.tan(Math.PI / n) < wide + 500) n -= 2; // one side takes the door
    ring = Array.from({ length: n }, (_, i) => { const a = ((2 * i - 1) * Math.PI) / n, r = R / Math.cos(Math.PI / n); return [r * Math.sin(a), r * Math.cos(a)]; });
  } else if (b.size !== undefined) {
    if (!Array.isArray(b.size) || b.size.length !== 2) throw refuse('building.size is [width, depth] in metres');
    const [w, d] = b.size.map((v) => mm(v, 'size', 2, 60) / 2);
    ring = [[-w, d], [w, d], [w, -d], [-w, -d]];
  } else {
    const what = 'building.polygon is 3 to 16 corners [x, z] in metres, 30 from the middle at most';
    if (!Array.isArray(b.polygon) || b.polygon.length < 3 || b.polygon.length > 16) throw refuse(what);
    ring = b.polygon.map((p) => [0, 1].map((k) => Number(p?.[k]) * 1000));
    if (ring.flat().some((v) => !(Math.abs(v) <= 30_000))) throw refuse(what);
    if (ring.reduce((s, p, i) => { const q = ring[(i + 1) % ring.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) > 0) ring.reverse();
  }
  const middle = [0, 1].map((k) => (Math.min(...ring.map((p) => p[k])) + Math.max(...ring.map((p) => p[k]))) / 2); // it stands about its middle, wherever the plan was drawn
  ring = ring.map((p) => add(p, middle, -1));
  ring = ring.filter((p, i) => { const u = add(p, ring[(i + ring.length - 1) % ring.length], -1), v = add(ring[(i + 1) % ring.length], p, -1); return Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-3 * len(u) * len(v); }); // a corner on a straight side is none
  if (ring.length < 3 || !simple(ring)) throw refuse('building.polygon names its corners in order round the building, and no two of its sides cross');
  return { ring, middle };
}
/** The corners of the plan as `b` names them, on `ring`, whose middle was at `middle`: a function of their number from 0, for `wall 1`. */
function cornersOf(b, ring, middle) {
  const its = b.polygon ? b.polygon.map((p) => add(p.map((v) => v * 1000), middle, -1)) : ring;
  return (k) => (k > its.length ? undefined : its.at(k % its.length));
}
/** Whether no two sides of `ring` cross or touch, but for neighbours at their corner. */
function simple(ring) {
  const n = ring.length, side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  return ring.every((a, i) => ring.every((c, j) => { if (j <= i + 1 || (!i && j === n - 1)) return true; const b = ring[i + 1], d = ring[(j + 1) % n]; return side(a, b, c) === side(a, b, d) || side(c, d, a) === side(c, d, b); }));
}
/** `ring` with every side moved in by `d`; null when that leaves nothing, or cuts it in two. */
function inset(ring, d) {
  const n = ring.length, sides = ring.map((p, i) => ({ u: along(ring, i), p: add(p, out(ring, i), -d) }));
  const moved = sides.map((s, i) => { const t = sides[(i + n - 1) % n], w = add(s.p, t.p, -1); return add(t.p, t.u, (w[0] * s.u[1] - w[1] * s.u[0]) / (t.u[0] * s.u[1] - t.u[1] * s.u[0])); });
  return moved.every((p, i) => { const v = add(moved[(i + 1) % n], p, -1); return v[0] * sides[i].u[0] + v[1] * sides[i].u[1] > 1; }) && simple(moved) ? moved : null;
}
/** A walk round `ring`: its length `all`; `spot(s)`, the side and how far along it that lies `s` from the first corner; `point` of a spot, on `ring` or on another with as many corners; `corners` passed from `a` to `b`. */
function walk(ring) {
  const n = ring.length, long = ring.map((p, i) => len(add(ring[(i + 1) % n], p, -1))), all = long.reduce((a, b) => a + b, 0), starts = long.map((_, i) => long.slice(0, i).reduce((a, b) => a + b, 0));
  const spot = (s) => { let left = ((s % all) + all) % all, i = 0; while (i < n - 1 && left >= long[i]) left -= long[i++]; return [i, Math.min(1, left / long[i])]; };
  const point = ([i, f], of = ring) => lerp(of[i], of[(i + 1) % n], f);
  const corners = (a, b) => { const found = []; for (let turn = Math.floor(a / all) - 1; turn <= Math.floor(b / all) + 1; turn++) starts.forEach((s, i) => { const q = turn * all + s; if (q > a + 1 && q < b - 1) found.push(i); }); return found; };
  return { all, long, starts, spot, point, corners };
}
/** Whole points, none on the one before it. */
const tidy = (points, ring = true) => points.map(at).filter((p, i, a) => (!ring && !i) || len(add(p, a[(i + a.length - 1) % a.length], -1)) > 2);

/** How far `p` is from the side `a` to `b`, and from the box `s`, seen from above; whether `p` lies in `ring`. */
const beside = (a, b, p) => { const v = add(b, a, -1), w = add(p, a, -1), t = Math.max(0, Math.min(1, (w[0] * v[0] + w[1] * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1))); return len(add(w, v, -t)); };
const apart = ([x, z, hx, hz, yaw], p) => { const a = (yaw * Math.PI) / 180_000, dx = p[0] - x, dz = p[1] - z; return Math.hypot(Math.max(0, Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - hx), Math.max(0, Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - hz)); };
const within = (ring, [x, z]) => ring.reduce((odd, a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > z) !== (b[1] > z) && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]) ? !odd : odd; }, false);
/**
 * Whether a body walks from `from` to `to` on the floor `polygon` between the walls `inner` and clear of `boxes`; without `to`,
 * whether it gets `ON` away from where it stands. Asked square by square, 4 m round the two at most.
 */
function walks(polygon, inner, boxes, from, to) {
  const ends = [from, to ?? from], low = [0, 1].map((k) => Math.min(...ends.map((p) => p[k])) - 4_000), size = [0, 1].map((k) => Math.max(...ends.map((p) => p[k])) + 4_000 - low[k]);
  const step = Math.max(100, Math.ceil(Math.max(...size) / 200)), wide = Math.ceil(size[0] / step) + 1, deep = Math.ceil(size[1] / step) + 1, seen = new Uint8Array(wide * deep), next = [];
  const spot = (c) => [low[0] + (c % wide) * step, low[1] + Math.floor(c / wide) * step], near = (c, p) => len(add(spot(c), p, -1));
  const visit = (c) => { if (seen[c]) return; seen[c] = 1; const p = spot(c); if (within(polygon, p) && inner.every((a, i) => beside(a, inner[(i + 1) % inner.length], p) >= BODY) && boxes.every((s) => apart(s, p) >= BODY)) next.push(c); };
  for (let c = 0; c < seen.length; c++) if (near(c, from) <= STEP_ON) visit(c);
  while (next.length) {
    const c = next.pop(), x = c % wide;
    if (to ? near(c, to) <= STEP_ON : near(c, from) >= ON) return true;
    if (x) visit(c - 1); if (x < wide - 1) visit(c + 1); if (c >= wide) visit(c - wide); if (c + wide < seen.length) visit(c + wide);
  }
  return false;
}

/** Whether a body from `from` gets to `to`, if one is named, and reaches most of what is free for it on the whole floor `polygon`, with half a square to `spare` and with none; asked on 120 squares a side at most. */
function roams(polygon, inner, boxes, from, to, spare = 50) {
  const low = [0, 1].map((k) => Math.min(...polygon.map((p) => p[k]))), size = [0, 1].map((k) => Math.max(...polygon.map((p) => p[k])) - low[k]), step = Math.max(100, Math.ceil(Math.max(...size) / 120)), wide = Math.ceil(size[0] / step) + 1, deep = Math.ceil(size[1] / step) + 1;
  const free = Uint8Array.from({ length: wide * deep }, (_, c) => { const p = [low[0] + (c % wide) * step, low[1] + Math.floor(c / wide) * step]; return within(polygon, p) && inner.every((a, i) => beside(a, inner[(i + 1) % inner.length], p) >= BODY + spare) && boxes.every((s) => apart(s, p) >= BODY + spare) ? 1 : 0; });
  const near = (c, p) => len(add([low[0] + (c % wide) * step, low[1] + Math.floor(c / wide) * step], p, -1)) <= Math.max(STEP_ON, step);
  const next = [], visit = (c) => { if (free[c] === 1) { free[c] = 2; next.push(c); } }; let got = 0, all = 0;
  free.forEach((v, c) => { if (v) all++; if (v && near(c, from)) visit(c); });
  while (next.length) { const c = next.pop(), x = c % wide; got++; if (x) visit(c - 1); if (x < wide - 1) visit(c + 1); if (c >= wide) visit(c - wide); if (c + wide < free.length) visit(c + wide); }
  return all > 0 && got >= MOST * all && (!spare || roams(polygon, inner, boxes, from, to, 0)) && (!to || free.some((v, c) => v === 2 && near(c, to)));
}

/** Whether a body on the way `path` up from `y0` to `y` keeps clear of `boxes`, the rail round the well below or another flight over it:
 *  of what is higher than a step above its feet and lower than its head. */
function passes(path, y0, y, boxes) {
  const longs = path.slice(1).map((p, i) => len(add(p, path[i], -1))), all = longs.reduce((n, l) => n + l, 0); let done = 0;
  return longs.every((long, i) => {
    for (let u = 0; u < long + 20; u += 20) { const feet = y0 + ((done + u) / all) * (y - y0), p = lerp(path[i], path[i + 1], u / long); if (boxes.some((b) => b[5] < feet + 1_800 && b[6] > feet + 220 && apart(b, p) < SHOULDER)) return false; }
    done += long; return true;
  });
}

/** `[x, z, half length, half thickness, turn, bottom, top]` from `a` to `b`, and as a shape. */
const wall = (a, b, thick, y0, y1) => [...at(lerp(a, b, 0.5)), Math.max(1, Math.floor(len(add(b, a, -1)) / 2)), whole(thick / 2), lies(add(b, a, -1)), whole(y0), whole(y1)];
const drawn = ([x, z, hx, hz, yaw, y0, y1], tint) => ({ kind: 'box', at: [x, whole((y0 + y1) / 2), z], size: [2 * hx, y1 - y0, 2 * hz], ...(yaw ? { yaw } : {}), tint });
/** A flat piece of `polygon`, `h` high from `y`, its edges sharp: pieces that meet show no groove. */
const flat = (polygon, y, h, tint, holes = []) => ({ kind: 'extrude', at: [0, whole(y), 0], polygon: polygon.map(at), ...(holes.length ? { holes: holes.map((r) => r.map(at)) } : {}), h, round: 0, tint });
/** A line of points as a strip `half` to each side of it, its corners sharp (a page draws a `sweep` as a smooth bow through its points). */
const strip = (line, half) => {
  const way = line.slice(1).map((p, i) => unit(add(p, line[i], -1)));
  const side = (k) => line.map((p, i) => { const u = way[Math.max(0, i - 1)], v = way[Math.min(i, way.length - 1)], m = [-(u[1] + v[1]), u[0] + v[0]]; return add(p, m, (k * half * 2) / Math.max(0.5, m[0] ** 2 + m[1] ** 2)); });
  return [...side(1), ...side(-1).toReversed()];
};

/** `long` mm of wall: how many windows a storey gets when nobody says. */
function windowsOf(w, long) {
  if (w === false) return { each: 0 };
  const o = Number.isInteger(w) ? { each: w } : w ?? {};
  known(o, ['each', 'wide', 'high', 'sill'], '.windows');
  if (o.each !== undefined && !(Number.isInteger(o.each) && o.each >= 0 && o.each <= 8)) throw refuse('building.windows.each is how many a storey has, 0 to 8');
  return { each: o.each ?? Math.min(8, Math.max(2, whole(long / 4_500))), wide: mm(o.wide ?? 0.8, 'windows.wide', 0.3, 6), high: mm(o.high ?? 1.1, 'windows.high', 0.3, 6), sill: mm(o.sill ?? 1, 'windows.sill', 0, 3) };
}

/**
 * What `b` (the agent's words, metres) stands for: `{ section, solids, shapes, bounds, text, said }`: the record's `building`,
 * its walk boxes, what draws it (mm, `most` shapes at most), its bounds, its rooms' names, and a line for the agent.
 */
export function building(b, most = 96) {
  if (b?.windows?.each !== undefined || Number.isInteger(b?.windows) || b?.windows === false) return built(b, most);
  // as many windows as a page still draws, where the agent leaves that open
  let made = 8;
  for (;;) try { return built(b, most, made); } catch (e) { if (e.code !== 'kit.building' || !e.shapes || !made) throw e; made--; }
}

function built(b, most, windows = 8) {
  known(b, WORDS, '');
  const list = b.storeys ?? ['room'];
  if (!Array.isArray(list) || !list.length || list.length > 16) throw refuse('building.storeys is a list of 1 to 16 from the ground up, each a name, a list of its rooms\' names, or {"name" or "rooms", "high"}');
  const storeys = list.map((s, k) => {
    const o = typeof s === 'string' ? { name: s } : Array.isArray(s) ? { rooms: s } : s;
    known(o, ['name', 'rooms', 'high'], `.storeys[${k}]`);
    const names = o.rooms ?? [o.name], listed = o.rooms !== undefined;
    if (listed && (o.name !== undefined || !Array.isArray(names) || !names.length || names.length > 8)) throw refuse(`building.storeys[${k}] is a name, or a list of 1 to 8 rooms' names`);
    if (names.some((n) => typeof n !== 'string' || !n.trim())) throw refuse(`building.storeys[${k}] has a name${listed ? ' for each room' : ''}`);
    const rooms = names.map((n) => n.trim().slice(0, 60));
    return { name: rooms.join(', '), rooms, several: rooms.length > 1, high: mm(o.high ?? 3, `storeys[${k}].high`, 2.6, 12) };
  });
  // a roof one goes up to is a storey more: its floor on top of the last one, open to the sky, its walls as high as a rail
  if (b.roof === 'terrace') { if (storeys.length > 15) throw refuse('a building has 16 storeys at most, its terrace one of them'); storeys.push({ name: 'terrace', rooms: ['terrace'], several: false, high: OVERHEAD + SLAB, open: true }); }
  const up = storeys.length - 1, stairs = b.stairs ?? {}, w = b.wall ?? {};
  known(stairs, ['wide'], '.stairs'); known(w, ['thick'], '.wall');
  const thick = mm(w.thick ?? 0.2, 'wall.thick', 0.05, 1), wide = mm(stairs.wide ?? 1, 'stairs.wide', 0.8, 4);
  // the names each room goes by where somebody says which wall is its
  const times = new Map(), again = (name) => { const n = (times.get(name) ?? 0) + 1; times.set(name, n); return n > 1 ? `${name} ${n}` : name; };
  for (const s of storeys) s.called = s.rooms.map((name) => [...new Set([name, again(name)])].map((v) => v.toLowerCase()));
  const read = openingsRead(b.openings, storeys), more = waysIn(read);
  const asked = b.doors ?? (more.length ? [] : [{}]);
  if (!Array.isArray(asked) || !(asked.length + more.length)) throw refuse('building.doors is a list with at least one: nobody gets in without');
  const doors = asked.map((d, k) => {
    known(d, ['side', 'wide', 'open', 'leaf'], `.doors[${k}]`);
    const side = d.side ?? 'front', across = mm(d.wide ?? 1.2, `doors[${k}].wide`, 1, 4);
    if (!(side in SIDES)) throw refuse(`building.doors[${k}].side is ${Object.keys(SIDES).join(', ')}`);
    // a leaf is as high as it is wide allows; a way with none is as high as a door
    return { side, wide: across, scale: whole((across / LEAF.wide) * 1000), high: (d.leaf === false ? LEAF.high : whole((across / LEAF.wide) * LEAF.high)) - FOOT, open: d.open === true, leaf: d.leaf !== false };
  });
  for (const item of more) {
    const across = item.wide ?? LEAF.wide, leaf = item.sort === 'door', high = (leaf ? whole((across / LEAF.wide) * LEAF.high) : item.high ?? LEAF.high) - FOOT, holds = storeys[0].high - SLAB;
    if (high > holds) throw refuse(`${item.said} is ${high / 1000} m high and its storey holds ${holds / 1000}${leaf ? `, as a leaf grows with its width: ${Math.floor(((holds + FOOT) / LEAF.high) * LEAF.wide / 50) / 20} m wide at most here, or {"way": ${across / 1000}}, open` : ''}; or a higher storey`);
    doors.push(item.door = { item, side: item.said.replace(/^the \w+ in /, ''), wide: across, scale: whole((across / LEAF.wide) * 1000), high, open: item.open === true, leaf });
  }
  const { ring: outer, middle: from } = outline(b, Math.max(...doors.map((d) => d.wide))), inner = inset(outer, thick), n = outer.length;
  if (!inner) throw refuse('the walls are thicker than the building');
  const middle = inset(outer, thick / 2), base = []; let top = FOOT;
  for (const s of storeys) { base.push(top); top += s.open ? RAIL : s.high; }
  const section = { floors: [], rooms: [], openings: [], stairs: [], doors: [] }, solids = [], shapes = [], sills = [], text = {};
  // the openings somebody says wall by wall: each storey's lists, and where they come to stand
  const on = read && openingsOn(read, outer, storeys.length, cornersOf(b, outer, from)), stands = [], moved = [], glazing = windowsOf(b.windows || 0, 0);
  const pane = (item, k) => paneOf(item, { ...glazing, ...(storeys.some((s) => s.several) && b.windows?.high === undefined ? { high: LEAF.high - FOOT - glazing.sill } : {}) }, storeys[k].high - SLAB - 100);
  const told = (made) => {
    if (read && section.openings.length > OPENINGS) throw refuse(`building.openings and the doors between its rooms make ${section.openings.length}, and a building holds ${OPENINGS}: fewer, wider windows`, true);
    return read ? { ...made, said: [`${made.said}; ${openingsSaid(read, stands)}`, ...moved].join('. ') } : made;
  };
  const entered = (said) => refuse(`${said} has no way in, and nobody gets in without one: a "door" in its list, or "doors": [{"side": "back"}] for another wall`);
  const plan = { b, most, windows, read, on, pane, stands, moved, entered, storeys, up, thick, wide, doors, outer, inner, middle, base, top, from, section, solids, shapes, sills, text };
  if (storeys.some((s) => s.several)) return told(finished({ ...plan, ...roomed(plan) }));
  const used = new Set(), called = storeys.map((s) => idOf(s.name, used));
  const inside = (i) => len(add(inner[(i + 1) % n], inner[i], -1));

  // the ways out, each in the middle of the wall that faces its way
  const ways = [], enters = [];
  /** A way in at `p` of wall `i`; `s`: how far along the wall, where that isn't its middle. */
  const way = (i, d, p, s) => {
    const [x, z] = at(p), id = `door-${ways.length + 1}`, yaw = faces(out(outer, i));
    ways.push({ i, d, p, s });
    enters.push(add([x, z], out(outer, i), -thick / 2 - BODY - 60));
    section.openings.push({ id, kind: d.leaf ? 'door' : 'arch', at: [x, z], yaw, width: d.wide, height: d.high, level: 0, from: called[0], to: 'outside' });
    if (d.leaf) section.doors.push({ opening: id, pose: [x, 0, z, yaw], open: d.open, ...(d.scale === 1000 ? {} : { scale: d.scale }) });
  };
  doors.forEach((d, k) => {
    if (d.item) return;
    const to = (SIDES[d.side] * Math.PI) / 180, facing = (i) => { const m = out(outer, i); return m[0] * Math.sin(to) + m[1] * Math.cos(to); };
    const far = (i) => { const m = lerp(outer[i], outer[(i + 1) % n], 0.5); return m[0] * Math.sin(to) + m[1] * Math.cos(to); };
    // of two walls that face the same way, the one farther out
    const i = outer.reduce((a, _, j) => (facing(j) > facing(a) + 1e-3 || (facing(j) > facing(a) - 1e-3 && far(j) > far(a) + 1) ? j : a), 0);
    if (ways.some((w) => w.i === i)) throw refuse(`building.doors[${k}] is in the same wall as another`);
    if (on?.[0].named.has(i)) throw b.doors ? refuse(`building.doors[${k}] is in a wall that building.openings names: put it in that list`) : entered(`the ${d.side} wall`);
    if (d.wide + 100 > inside(i)) throw refuse(`building.doors[${k}] is ${d.wide / 1000} m wide and its wall ${Math.floor(inside(i) / 10) / 100} m: make the building larger or the door narrower`);
    if (d.high + SLAB > storeys[0].high) throw refuse(`building.doors[${k}] is ${d.high / 1000} m high, too high for its storey, as a leaf grows with its width: ${Math.floor((storeys[0].high - SLAB + FOOT) / LEAF.high * LEAF.wide / 50) / 20} m wide at most here. Make the door narrower or the storey higher, or say "leaf": false for an open way`);
    way(i, d, lerp(middle[i], middle[(i + 1) % n], 0.5));
  });
  // where along its wall a point is, from the left as seen from outside, and back
  const sOf = (i, p) => { const u = along(outer, i), v = add(p, outer[i], -1); return u[0] * v[0] + u[1] * v[1]; }, pOf = (i, s) => add(add(outer[i], along(outer, i), s), out(outer, i), -thick / 2);
  const seats = storeys.map((s, k) => (on?.[k].asks ?? []).flatMap((ask) => seated(ask, { said: (line) => moved.push(line), long: (i) => len(add(outer[(i + 1) % n], outer[i], -1)), wide: (item) => item.door?.wide ?? pane(item, k).wide,
    parts: (i) => [{ ...clearOf(sOf(i, inner[i]), sOf(i, inner[(i + 1) % n]), len(add(outer[(i + 1) % n], outer[i], -1))), room: s.called[0] }] }).map((o) => ({ ...o, key: ask.key }))));
  for (const o of seats.flat()) { stands.push(o); if (o.item.door) way(o.side, o.item.door, pOf(o.side, o.s), o.s); }

  // the flights, one after another along the wall
  const flights = [];
  if (up) {
    const line = inset(inner, OFF_WALL + wide / 2), edge = inset(inner, OFF_WALL + wide + OFF_EDGE);
    if (!line || !edge) throw refuse(`no room for stairs ${wide / 1000} m wide: make the building larger, or stairs.wide less`);
    const ring = walk(line), wayAt = (w) => ring.starts[w.i] + (w.s === undefined ? ring.long[w.i] / 2 : Math.max(0, Math.min(ring.long[w.i], sOf(w.i, w.p) - sOf(w.i, line[w.i]))));
    let s = wayAt(ways[0]) + ways[0].d.wide / 2 + LANDING / 2 + STEP_ON, floor = { polygon: tidy(inner), boxes: [], from: enters };
    for (let k = 0; k < up; k++) {
      const rise = storeys[k].high, run = rise * GOES, open = Math.min(run, ((SLAB + HEAD) / rise) * run), steps = Math.max(3, whole(rise / RISER)), y0 = base[k], y = base[k + 1], need = open + LANDING + 2 * STEP_ON + 400, names = `from ${storeys[k].name} to ${storeys[k + 1].name}`;
      if (ring.all < need) throw refuse(`no room for the stairs ${names}: they go ${Math.ceil(need / 100) / 10} m along the wall and it is ${Math.floor(ring.all / 100) / 10} m round. Make the building larger, the storey lower, or stairs.wide less`);
      // whoever comes in walks under what of the first flight hangs over a door
      const crossed = (s) => (k ? null : ways.find((w) => {
        const { d } = w;
        for (let u = 0; u <= run; u += 100) {
          const mid = wayAt(w), off = Math.abs(((((s + u - mid) % ring.all) + 1.5 * ring.all) % ring.all) - ring.all / 2);
          if (off < d.wide / 2 + 100 && (u / run) * rise - TREAD < d.high) return true;
        }
        return false;
      })?.d);
      // the flight from `s` on, and the floor above it: open over the flight that comes up through it, with a rail round the opening
      const flight = (s) => {
        const on = (u) => ring.point(ring.spot(u)), bends = Math.min(steps, POINTS - 3), [a, c] = [ring.spot(s + run - open), ring.spot(s + run)];
        const treads = (many) => Array.from({ length: many }, (_, i) => {
          const [p, q] = [i, i + 1].map((j) => on(s + (run * j) / many)), v = add(q, p, -1), high = y0 + (rise * (i + 1)) / many;
          return [...at(lerp(p, q, 0.5)), whole(len(v) * 0.6), whole(wide / 2), lies(v), whole(Math.max(y0, high - Math.max(TREAD, many < steps ? rise / many + 30 : 0))), whole(high)];
        });
        const over = ring.corners(s + run - open, s + run).map((i) => edge[i]), rest = ring.corners(s + run, s + run - open + ring.all).map((i) => inner[i]), rim = [ring.point(a, edge), ...over, ring.point(c, edge)], rail = [ring.point(a, inner), ...rim];
        return { path: tidy([s - STEP_ON, ...Array.from({ length: bends + 1 }, (_, i) => s + (run * i) / bends), s + run + STEP_ON].map(on), false), treads, rail, polygon: tidy([ring.point(c, inner), ...rest, ring.point(a, inner), ...rim]),
          posts: rail.slice(1).flatMap((p, i) => (len(add(p, rail[i], -1)) > 40 ? [wall(rail[i], p, 50, y, y + RAIL)] : [])) };
      };
      // a little farther on where it would cross a door, or where its foot or its top could not be walked to or from
      let made, way = null;
      for (let on = 0; on < ring.all && !made; on += 150) {
        const door = crossed(s + on);
        if (door) { way ??= door; continue; }
        const f = flight(s + on), its = f.treads(steps), here = [...floor.boxes, ...its.filter((t) => t[5] < y0 + 1_800 && t[6] > y0 + 220)];
        if (passes(f.path, y0, y, floor.boxes) && section.stairs.every((e) => passes(e.path, e.y0, e.y1, its)) && floor.from.every((p) => walks(floor.polygon, inner, here, p, f.path[0])) && walks(f.polygon, inner, f.posts, f.path.at(-1)) && roams(floor.polygon, inner, here, floor.from[0], f.path[0]) && (k < up - 1 || roams(f.polygon, inner, f.posts, f.path.at(-1)))) { made = f; s += on; }
      }
      if (!made) throw refuse(way ? `the stairs would cross the ${way.side} door: make the building larger, or put that door on another side` : `no room to walk to the stairs ${names}, or on from their top: make the building larger, the storey lower, or stairs.wide less`);
      const { path, polygon, posts, rail } = made;
      section.stairs.push({ id: `stairs-${k + 1}`, kind: 'stairs', from: k, to: k + 1, path, width: wide, y0, y1: y });
      section.floors.push({ level: k + 1, y, polygon, tag: `storey-${k + 1}` });
      solids.push(...made.treads(steps), ...posts);
      flights.push((many) => made.treads(many).map((t) => drawn(t, 'stair')));
      shapes.push(flat(polygon, y - SLAB, SLAB, 'floor'), flat(strip(rail, 30), y + RAIL - 60, 60, 'rail'));
      if (up < 4) for (const p of [rail[0], rail[1], rail.at(-1)]) shapes.push({ kind: 'cyl', at: [whole(p[0]), y + RAIL / 2, whole(p[1])], r: 25, h: RAIL, segments: 6, tint: 'rail' });
      floor = { polygon, boxes: posts, from: [path.at(-1)] };
      s += run + LANDING + STEP_ON;
    }
  }
  section.floors.unshift({ level: 0, y: FOOT, polygon: tidy(inner), tag: 'storey-0' });
  shapes.push(flat(tidy(middle), 0, FOOT, 'floor'));
  storeys.forEach((s, k) => { text[`room_${k}`] = s.name; section.rooms.push({ id: called[k], name: `room_${k}`, floor: k, pose: [0, base[k], 0, 0], height: s.high - SLAB, polygon: tidy(inner) }); });

  const glass = windowsOf(b.windows, walk(inner).all), asks = Number.isInteger(b.windows) || b.windows?.each !== undefined ? glass.each : 0; glass.each = Math.min(glass.each, windows);
  // the walls, each in upright pieces from the ground to the top: whole ones, one over each door, one with each row of windows
  const bays = outer.flatMap((_, i) => {
    const d = ways.find((w) => w.i === i && w.s === undefined)?.d, long = inside(i) - 200, half = d ? (long - d.wide - 400) / 2 : long, many = Math.max(half >= glass.wide ? 1 : 0, Math.floor(half / (glass.wide + (d ? 500 : 700)))), one = half / many;
    const spots = Array.from({ length: Math.max(0, many) }, (_, k) => (d ? long / 2 - half : -half / 2) + (k + 0.5) * one);
    return d ? [...spots.toReversed().map((c) => [i, -c]), ...spots.map((c) => [i, c])] : spots.map((c) => [i, c]);
  });
  const some = Math.min(glass.each, bays.length), lit = Array.from({ length: some }, (_, j) => bays[Math.floor(((j + 0.5) * bays.length) / some)]);
  for (let i = 0; i < n; i++) {
    const u = along(middle, i), m = lerp(middle[i], middle[(i + 1) % n], 0.5), end = len(add(middle[(i + 1) % n], middle[i], -1)) / 2, [left, right] = [i, i + 1].map((j) => { const p = along(outer, (j + n - 1) % n), q = along(outer, j % n); return end + (thick / 2) * Math.tan(Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1]))) / 2); }), [x, z] = at(m), yaw = faces(out(outer, i));
    const cOf = (p) => { const v = add(p, m, -1); return u[0] * v[0] + u[1] * v[1]; };
    // the panes over each other, a row of them after another along the wall
    const rows = new Map(), glazed = (c, k, { wide: w, sill, high }) => { const key = `${whole(c)} ${w}`, lo = base[k] + sill; if (!rows.has(key)) rows.set(key, { c, half: w / 2, panes: [] }); rows.get(key).panes.push({ k, sill, lo, hi: Math.min(lo + high, base[k] + storeys[k].high - SLAB - 100) }); };
    for (const [side, c] of lit) if (side === i) storeys.forEach((e, k) => { if (!e.open && !on?.[k].named.has(i)) glazed(c, k, glass); });
    seats.forEach((l, k) => { for (const { item, side, s } of l) if (side === i && !item.door) glazed(cOf(pOf(i, s)), k, pane(item, k)); });
    for (const r of rows.values()) r.panes.sort((a, c) => a.lo - c.lo); // from the ground up, whichever storey named its own
    const lights = [...rows.values()].sort((a, c) => a.c - c.c), holes = [...ways.filter((w) => w.i === i).map(({ d, p, s }) => ({ c: s === undefined ? 0 : cOf(p), half: d.wide / 2, lo: 0, hi: d.high + FOOT })), ...lights.flatMap(({ c, half, panes }) => panes.map(({ lo, hi }) => ({ c, half, lo, hi })))];
    // upright pieces between the edges of what opens, from the ground to the top or storey by storey, whichever are fewer
    const pieces = (y0, y1) => {
      const its = holes.filter((h) => h.lo < y1 && h.hi > y0), edges = [...new Set([-left, ...its.flatMap((h) => [h.c - h.half, h.c + h.half]), right])].sort((a, c) => a - c);
      return edges.slice(1).flatMap((c, j) => {
        const a = edges[j], list = []; let from = y0;
        for (const { lo, hi } of its.filter((h) => h.c - h.half < c && h.c + h.half > a).sort((p, q) => p.lo - q.lo)) { list.push([a, c, from, lo]); from = Math.max(from, hi); }
        return [...list, [a, c, from, y1]].filter(([p, q, lo, hi]) => hi > lo && q - p > 1);
      });
    };
    const upright = pieces(0, top), layers = storeys.flatMap((s, k) => pieces(k ? base[k] : 0, base[k] + (s.open ? RAIL : s.high)));
    const put = ([a, c, y0, y1]) => { const row = wall(add(m, u, a), add(m, u, c), thick, y0, y1); solids.push(row); shapes.push({ ...drawn(row, 'wall'), round: 0 }); }, cut = upright.length <= layers.length ? upright : layers;
    let done = 0;
    for (const { c, half, panes } of lights) {
      while (done < cut.length && cut === upright && cut[done][0] < c + half - 1) put(cut[done++]);
      const w = at(add([x, z], u, c)), [l, r] = [add(m, u, c - half), add(m, u, c + half)];
      for (const { k, lo, hi, sill } of panes) {
        section.openings.push({ id: `window-${section.openings.length}`, kind: 'window', at: w, yaw, width: whole(2 * half), height: hi - lo, sill, level: k, from: called[k], inRoom: [w[0], 0, w[1], yaw] });
        sills.push(drawn(wall(add(l, u, -80), add(r, u, 80), thick + 120, lo - 60, lo), 'trim'));
        if (sill < LOW) solids.push(wall(l, r, 40, lo, Math.min(hi, base[k] + RAIL)));
      }
      shapes.push(drawn(wall(l, r, 40, panes[0].lo, panes.at(-1).hi), 'glass'));
    }
    cut.slice(done).forEach(put);
  }

  return told(finished({ ...plan, flights, short: some < asks ? some : null, asks }));
}

/** The key of a room's recipe where people use another word for it (`god furnish` goes by the start of a room's id). */
const RECIPE = { bathroom: 'bath', 'living-room': 'living', lounge: 'living', parlor: 'parlour', corridor: 'hall', hallway: 'hall' };

/** The id of the room `name`, by which `god furnish` knows what goes in it; one that is `used` gets a number. */
function idOf(name, used) {
  const word = name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40), stem = /^(floor|outside|door|window|stairs|storey)/.test(word) ? `room-${word}` : (Object.hasOwn(RECIPE, word) ? RECIPE[word] : word) || 'room';
  let id = stem; for (let n = 2; used.has(id); n++) id = `${stem}-${n}`;
  used.add(id);
  return id;
}

/** The plan of a building, for when it is made again with fewer windows. */
const PLANNED = new WeakMap();

/** The storeys divided into rooms (`rooms.mjs`): what `built` makes of a building that has several on a storey. */
function roomed({ b, windows, read, on, pane, stands, moved, entered, storeys, up, thick, wide, doors, outer, inner, middle, base, top, section, solids, shapes, sills, text }) {
  if (b.round !== undefined || inner.some((p, i) => { const u = along(inner, i); return Math.min(Math.abs(u[0]), Math.abs(u[1])) > 1e-6; })) throw refuse('rooms inside a storey take straight walls with right corners: building.size, or a polygon along x and z');
  const lay = (ring) => ring.map(at), off = OFF_WALL + wide / 2, reach = wide / 2 + OFF_EDGE;
  // a flight up in the box `room`, `s` on along its walls
  const climb = ([x0, z0, x1, z1], k, s) => {
    const ring = [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], line = inset(ring, off), rise = storeys[k].high, run = rise * GOES, open = Math.min(run, ((SLAB + HEAD) / rise) * run), y0 = base[k], y = base[k + 1];
    if (!line) return null;
    const w = walk(line), many = Math.max(3, whole(rise / RISER)); if (w.all < open + LANDING + 2 * STEP_ON + 400) return null;
    const on = (u) => w.point(w.spot(u)), bends = Math.min(many, POINTS - 3);
    const treads = (n) => Array.from({ length: n }, (_, i) => {
      const [p, q] = [i, i + 1].map((j) => on(s + (run * j) / n)), v = add(q, p, -1), high = y0 + (rise * (i + 1)) / n;
      return [...at(lerp(p, q, 0.5)), whole(len(v) * 0.6), whole(wide / 2), lies(v), whole(Math.max(y0, high - Math.max(TREAD, n < many ? rise / n + 30 : 0))), whole(high)];
    });
    // the opening over it, a box along each wall it goes by
    const from = s + run - open, to = s + run, turns = []; for (let turn = -1; turn < 4; turn++) w.starts.forEach((v) => { const q = turn * w.all + v; if (q > from && q < to) turns.push(q); });
    const ends = [from, ...turns, to]; if (turns.length && (turns[0] - from < reach + 50 || to - turns.at(-1) < reach + 50)) return null;
    const over = ends.slice(1).map((e, j) => {
      const a = ends[j], [i] = w.spot((a + e) / 2), u = along(line, i), n = out(line, i), p = add(on(a + 0.01), u, j ? -off : 0), q = add(on(e - 0.01), u, j < ends.length - 2 ? off : 0), c = [add(p, n, off), add(q, n, -reach)].map((v) => at(v));
      return [Math.min(c[0][0], c[1][0]), Math.min(c[0][1], c[1][1]), Math.max(c[0][0], c[1][0]), Math.max(c[0][1], c[1][1])];
    });
    const last = along(line, w.spot(to - 1)[0]), end = on(to - 0.01), edge = end[0] * last[0] + end[1] * last[1], path = tidy([s - STEP_ON, ...Array.from({ length: bends + 1 }, (_, i) => s + (run * i) / bends), to + STEP_ON].map(on), false);
    const low = treads(many).filter((t) => t[5] < y0 + HEAD + SLAB).map((t) => { const a = (t[4] * Math.PI) / 180_000, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a)), ex = t[2] * c + t[3] * n, ez = t[2] * n + t[3] * c; return [whole(t[0] - ex), whole(t[1] - ez), whole(t[0] + ex), whole(t[1] + ez)]; });
    /** The rail round the opening, in the box `home` upstairs: along each edge but where the steps arrive and where a wall stands. */
    const rails = (home) => {
      const [r] = outlines(over);
      return r.flatMap((p, i) => {
        const q = r[(i + 1) % r.length], o = p[0] === q[0] ? 0 : 1, arrives = [p, q].every((v) => Math.abs(v[0] * last[0] + v[1] * last[1] - edge) < 5);
        return arrives || Math.abs(p[o] - home[o]) < 100 || Math.abs(p[o] - home[o + 2]) < 100 ? [] : [wall(p, q, 50, y, y + RAIL)];
      });
    };
    const part = (h) => 1 + (bends * h) / rise;
    return { all: w.all, over, path, foot: path.slice(0, Math.ceil(part(RAIL)) + 1), head: path.slice(Math.floor(part(rise - 1_900))), low, rails, treads, many, y0, y };
  };
  const lines = read && openingsAmong({ on, inner: lay(inner), outer, storeys, last: walked, near: THIN, size: (item, k) => item.door ?? pane(item, k) });
  if (lines) for (const [k, d] of doors.entries()) if (!d.item && outer.some((_, i) => on[0].named.has(i) && faces(out(outer, i)) === SIDES[d.side] * 1000)) throw b.doors ? refuse(`building.doors[${k}] is in a wall that building.openings names: put it in that list`) : entered(`the ${d.side} wall`);
  const made = PLANNED.get(b) ?? [...(lines ? [lines.fit(true), lines.fit(false)] : [null])].reduce((m, fit) => (m && !m.no ? m : divided(lay(inner), storeys, doors, climb, wide, fit)), null); PLANNED.set(b, made);
  // the rooms find their place without what was said of the walls: that is what to change
  if (made.no && lines?.why() && !divided(lay(inner), storeys, doors.map(({ item, ...d }) => (item ? { ...d, side: 'front' } : d)).slice(0, 1), climb, wide).no) throw lines.why();
  if (made.no) {
    // the smallest building of that form in which all find room, said with the refusal
    const named = b.size ? `size [${b.size}]` : 'this polygon', grow = [1.1, 1.2, 1.35, 1.5, 1.75, 2].find((f) => { const ring = inset(outline(b.size ? { size: b.size.map((v) => Math.ceil(v * f * 2) / 2) } : { polygon: b.polygon.map((p) => p.map((v) => v * f)) }, 0).ring, thick); return ring && !divided(lay(ring), storeys, doors, climb, wide).no; });
    throw refuse(`no room for ${storeys[made.storey].open ? 'the stairs up to its terrace' : `${made.room ? `the ${made.room}` : 'doors to all of the rooms'} on storey ${made.storey + 1} (${storeys[made.storey].name})`} in ${named}: ${grow ? (b.size ? `size [${b.size.map((v) => Math.ceil(v * grow * 2) / 2)}] would do` : `a plan ${grow} times as large would do`) : 'make the building larger'}, or have fewer rooms ${storeys[made.storey].open ? 'below it' : 'there'}${up ? ', or a lower storey below, for shorter stairs' : ''}`);
  }
  const net = boxesIn(lay(inner)), shell = boxesIn(lay(outer)), glass = windowsOf(b.windows, 0), high = b.windows?.high !== undefined ? glass.high : LEAF.high - FOOT - glass.sill, used = new Set(), flights = [], told = [];
  if (!b.windows?.each && !Number.isInteger(b.windows)) glass.each = b.windows === false ? 0 : null;
  const named = new Map(), size = (l) => { const r = round(l); return `${((r[2] - r[0]) / 1000).toFixed(1)} x ${((r[3] - r[1]) / 1000).toFixed(1)} m${l.length > 1 ? ' with a corner out' : ''}`; }, turned = (k, up) => (k ? (up > 0 ? 0 : 180_000) : up > 0 ? 90_000 : 270_000);
  let leaf = 0;
  made.forEach((storey, k) => {
    const y = base[k], { open } = storeys[k], end = y + (open ? RAIL : storeys[k].high), ceil = k < up ? end - SLAB : end, cuts = [];
    const ids = storey.rooms.map((r, j) => {
      const name = storeys[k].rooms[j], id = idOf(name, used);
      const same = (named.get(name) ?? 0) + 1; named.set(name, same); const say = same > 1 ? `${name} ${same}` : name;
      const mid = middleOf(round(r)), ring = outlines(r)[0].toReversed().map((p) => at(add(p, mid, -1)));
      text[`room_${k}_${j}`] = say; section.rooms.push({ id, name: `room_${k}_${j}`, floor: k, pose: [mid[0], y, mid[1], 0], height: storeys[k].high - SLAB, polygon: ring });
      for (const p of boxes(squares(r, storey.over))) section.floors.push({ level: k, y, polygon: [[p[0], p[3]], [p[2], p[3]], [p[2], p[1]], [p[0], p[1]]], tag: id });
      return { id, say: storey.rooms.length > 1 ? `${say} ${size(r)}` : say };
    });
    told.push(ids.map((r) => r.say).join(', '));
    stands.push(...(storey.said?.ins ?? []), ...(storey.said?.panes ?? [])); moved.push(...(storey.said?.said ?? []));
    const inWall = ({ k: o, line, at: c, up: u }, half, outside) => { const d = outside ? [Math.min(0, u * thick), Math.max(0, u * thick)] : [-THIN / 2, THIN / 2]; return o ? [whole(c - half), line + d[0], whole(c + half), line + d[1]] : [line + d[0], whole(c - half), line + d[1], whole(c + half)]; };
    for (const w of storey.ins) {
      const { door: d } = w, id = `door-${++leaf}`, place = at(w.k ? [w.at, w.line + (w.up * thick) / 2] : [w.line + (w.up * thick) / 2, w.at]), yaw = turned(w.k, w.up);
      section.openings.push({ id, kind: d.leaf ? 'door' : 'arch', at: place, yaw, width: d.wide, height: d.high, level: 0, from: ids[w.room].id, to: 'outside' });
      if (d.leaf) section.doors.push({ opening: id, pose: [place[0], 0, place[1], yaw], open: d.open, ...(d.scale === 1000 ? {} : { scale: d.scale }) });
      cuts.push({ box: inWall(w, d.wide / 2, true), lo: 0, hi: d.high + FOOT });
    }
    for (const w of storey.ways) {
      const id = `door-${++leaf}`, place = at(w.k ? [w.at, w.line] : [w.line, w.at]), yaw = turned(w.k, w.up);
      section.openings.push({ id, kind: 'door', at: place, yaw, width: DOOR, height: LEAF.high - FOOT, level: k, from: ids[w.from].id, to: ids[w.to].id });
      section.doors.push({ opening: id, pose: [place[0], y - FOOT, place[1], yaw], open: true });
      cuts.push({ box: inWall(w, DOOR / 2), lo: y, hi: y - FOOT + LEAF.high });
    }
    // the windows: one for each room with an outer wall, the rest where the most wall is left
    const walls = [];
    storey.rooms.forEach((r, j) => { for (const q of r) for (const o of [0, 1]) for (const u of [-1, 1]) {
      const line = q[u > 0 ? o + 2 : o], a = 1 - o, beyond = u > 0 ? [line + THIN, line + THIN + 10] : [line - THIN - 10, line - THIN], strip = o ? [q[0], beyond[0], q[2], beyond[1]] : [beyond[0], q[1], beyond[1], q[3]];
      if (lines?.names(k, o, u, line)) continue;
      for (const f of boxes(squares([strip], net.map((x) => [Math.max(x[0], strip[0]), Math.max(x[1], strip[1]), Math.min(x[2], strip[2]), Math.min(x[3], strip[3])]).filter((x) => x[0] < x[2] && x[1] < x[3])))) {
        let parts = [[f[a], f[a + 2]]]; for (const w of storey.ins) if (w.k === o && w.up === u && Math.abs(w.line - line) < THIN) parts = parts.flatMap(([p, e]) => [[p, Math.min(e, w.at - w.door.wide / 2 - 100)], [Math.max(p, w.at + w.door.wide / 2 + 100), e]]);
        for (const [p, e] of parts) if (e - p >= glass.wide + 2 * CORNER) walls.push({ room: j, k: o, up: u, line, from: p, to: e, has: 0 });
      }
    } });
    const some = storey.rooms.map((_, j) => walls.filter((w) => w.room === j)), next = (list) => list.filter((w) => w.to - w.from >= (w.has + 1) * (glass.wide + 300)).sort((p, q) => (q.to - q.from) / (q.has + 1) - (p.to - p.from) / (p.has + 1))[0], outside = some.filter((l) => l.length).length;
    if (glass.each !== 0 && windows && !open) {
      for (const l of some) if (l.length) l.reduce((p, q) => (q.to - q.from > p.to - p.from ? q : p)).has++;
      const long = walls.reduce((v, w) => v + w.to - w.from, 0), want = glass.each ?? Math.min(windows, Math.max(outside, whole(long / 4_500)));
      for (let n = outside; n < want; n++) { const w = next(walls); if (!w) break; w.has++; }
    }
    const usual = { wide: glass.wide, sill: glass.sill, high };
    for (const w of [...walls, ...(storey.said?.panes ?? []).map((p) => ({ ...p, pane: pane(p.item, k) }))]) {
      const { wide: across, sill, high: tall } = w.pane ?? usual, lo = y + sill, hi = Math.min(lo + tall, ceil - 100);
      const at0 = (c) => at(w.k ? [c, w.line + (w.up * thick) / 2] : [w.line + (w.up * thick) / 2, c]), yaw = turned(w.k, w.up), spots = w.pane ? [w.at] : Array.from({ length: w.has }, (_, i) => whole(w.from + ((i + 0.5) * (w.to - w.from)) / w.has));
      for (const c of spots) {
        const p = at0(c), mid = section.rooms.find((r) => r.id === ids[w.room].id).pose; cuts.push({ box: inWall({ ...w, at: c }, across / 2, true), lo, hi });
        section.openings.push({ id: `window-${section.openings.length}`, kind: 'window', at: p, yaw, width: across, height: whole(hi - lo), sill, level: k, from: ids[w.room].id, inRoom: [p[0] - mid[0], 0, p[1] - mid[2], yaw] });
        sills.push(drawn(wall(...[-1, 1].map((e) => at0(c + e * (across / 2 + 80))), thick + 120, whole(lo - 60), whole(lo)), 'trim'));
        if (sill < LOW) solids.push(wall(at0(c - across / 2), at0(c + across / 2), 40, whole(lo), whole(Math.min(hi, y + RAIL))));
      }
      if (spots.length) shapes.push(drawn(wall(at0(spots[0] - across / 2), at0(spots.at(-1) + across / 2), 40, whole(lo), whole(hi)), 'glass'));
    }
    // the walls: whole boxes where nothing opens, and what is under and over each opening; drawn as few flat pieces, one height after another
    const rooms = storey.rooms.flat(), y0 = k ? y : 0, box = (r, a, e) => { if (e > a) solids.push([...at([(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]), Math.floor((r[2] - r[0]) / 2), Math.floor((r[3] - r[1]) / 2), 0, whole(a), whole(e)]); };
    for (const r of boxes(squares(shell, [...rooms, ...cuts.map((c) => c.box)]))) box(r, y0, end);
    for (const c of cuts) { box(c.box, y0, c.lo); box(c.box, c.hi, end); }
    const heights = [...new Set([y0, ...cuts.flatMap((c) => [c.lo, c.hi]), ceil].map(whole))].filter((v) => v >= y0 && v <= ceil).sort((p, q) => p - q);
    heights.slice(1).forEach((h, i) => { for (const [ring, ...holes] of outlines(shell, [...rooms, ...cuts.filter((c) => c.lo <= heights[i] && c.hi >= h).map((c) => c.box)], 64, true)) shapes.push(flat(ring, heights[i], h - heights[i], 'wall', holes)); });
    if (ceil < end) for (const [ring, ...holes] of outlines(shell, net, 64, true)) shapes.push(flat(ring, ceil, end - ceil, 'wall', holes));
    if (k) for (const [ring, ...holes] of outlines(net, storey.over, 64, true)) shapes.push(flat(ring, y - SLAB, SLAB, 'floor', holes));
    if (storey.flight) {
      const f = storey.flight, rails = f.rails(made[k + 1].home);
      section.stairs.push({ id: `stairs-${k + 1}`, kind: 'stairs', from: k, to: k + 1, path: f.path, width: wide, y0: f.y0, y1: f.y });
      solids.push(...f.treads(f.many), ...rails);
      flights.push((n) => f.treads(n).map((t) => drawn(t, 'stair')));
      for (const r of rails) shapes.push(drawn([...r.slice(0, 5), r[6] - 60, r[6]], 'rail'));
      const ends = new Map(rails.flatMap(([x, z, hx, , yaw]) => { const a = (yaw * Math.PI) / 180_000; return [-1, 1].map((e) => [whole(x + e * hx * Math.cos(a)), whole(z - e * hx * Math.sin(a))]); }).map((p) => [p.map((v) => whole(v / 60)).join(), p]));
      for (const p of ends.values()) shapes.push({ kind: 'cyl', at: [p[0], f.y + RAIL / 2, p[1]], r: 25, h: RAIL, segments: 6, tint: 'rail' });
    }
  });
  shapes.push(flat(tidy(middle), 0, FOOT, 'floor'));
  return { flights, told: told.join(' / ') };
}

/** The roof, the steps as many as are drawn, and what a building can do without; then all of it as `building` gives it. */
function finished({ b, most, storeys, up, doors, outer, middle, base, top, from, section, solids, shapes, sills, text, flights, short, asks, told }) {
  const roof = b.roof ?? (b.round !== undefined ? 'cone' : b.size !== undefined ? 'gable' : 'flat'), reach = [0, 1].map((k) => Math.max(...outer.map((p) => Math.abs(p[k])))); let high = top;
  if (!['cone', 'gable', 'flat', 'terrace', 'none'].includes(roof)) throw refuse('building.roof is cone, gable, flat, terrace (a flat one people go up to) or none (none: draw your own)');
  if (roof === 'gable' && b.size === undefined) throw refuse('a gable roof goes on a building said by its size: roof flat, cone or none here');
  if (roof === 'terrace') high = base[up] + OVERHEAD; // whoever stands there is still within it
  if (roof === 'flat') { shapes.push(flat(tidy(outer), top, SLAB, 'roof')); high += SLAB; }
  if (roof === 'gable') { // its ridge along the longer way, two boards over a gable end of wall
    const across = reach[0] >= reach[1], [half, short] = across ? reach : reach.toReversed(), rise = whole(short * 0.75), slope = Math.atan2(rise, short), eaves = 350, board = 140, long = short / Math.cos(slope) + eaves, turn = across ? 0 : 90_000;
    for (const side of [0, 1]) {
      const yaw = (turn + side * 180_000) % 360_000, a = (yaw * Math.PI) / 180_000, lie = (d, h) => [whole(Math.sin(a) * d), whole(top + h), whole(Math.cos(a) * d)];
      shapes.push({ kind: 'wedge', at: lie(short / 2, rise / 2), size: [2 * whole(half), rise, whole(short)], round: 0, ...(yaw ? { yaw } : {}), tint: 'wall' });
      const mid = long / 2, out = board / 2; // down the slope from the ridge, and up from it by half the board
      shapes.push({ kind: 'box', at: lie(mid * Math.cos(slope) + out * Math.sin(slope), rise - mid * Math.sin(slope) + out * Math.cos(slope)), size: [2 * whole(half + eaves), board, whole(long + board * Math.tan(slope) / 2)], ...(yaw ? { yaw } : {}), pitch: mdeg(slope), tint: 'roof' });
    }
    high += whole(rise + 2 * board); const over = eaves + board; reach[0] += over; reach[1] += over;
  }
  if (roof === 'cone') { const r = whole(Math.max(...reach) * 1.12), h = whole(r * 0.9); shapes.push({ kind: 'cone', at: [0, top + whole(h / 2), 0], r, h, segments: 24, tint: 'roof' }); high += h; reach.fill(r); }
  if (up) {
    const many = Math.min(whole(Math.max(...storeys.map((s) => s.high)) / RISER), Math.floor((most - shapes.length) / up));
    if (many < STEPS_LEAST) throw refuse(`${storeys.length} storeys take ${shapes.length + STEPS_LEAST * up} shapes and a page draws ${most} of one kind: fewer storeys${section.openings.some((o) => o.kind === 'window') ? ', or fewer windows (building.openings {"north": [], "2 north": ["window"]}, wall by wall)' : ''}`, true);
    for (const flight of flights) shapes.push(...flight(many));
  } else if (shapes.length > most) throw refuse(`this building takes ${shapes.length} shapes and a page draws ${most} of one kind: fewer windows, or fewer corners`, true);
  // what it can do without: a moulding round it at each storey, a sill under each window, as far as the shapes go
  const band = (y, h) => flat(inset(outer, -60), y, h, 'trim', [middle]), round = [...storeys.slice(1).map((_, k) => band(base[k + 1] - 60, 120)), ...(roof === 'terrace' ? [band(top, 50)] : [])];
  for (const extra of [round, sills]) if (shapes.length + extra.length <= most) shapes.push(...extra);
  for (const s of shapes) s.material = MADE_OF[s.tint];
  const floors = storeys.filter((s) => !s.open).length;
  return { section, solids, shapes, bounds: [2 * Math.ceil(reach[0] + 70), high + 20, 2 * Math.ceil(reach[1] + 70)], text,
    said: `${told ?? storeys.map((s) => s.name).join(', ')}: ${floors} storey${floors > 1 ? 's' : ''}${roof === 'terrace' ? ' and a roof terrace' : ''}, ${doors.length} way${doors.length > 1 ? 's' : ''} in${up ? `, ${up} flight${up > 1 ? 's' : ''} of stairs along the wall` : ''}${short != null ? `; ${short} window${short === 1 ? '' : 's'} a storey, not ${asks}: its walls hold no more of that width` : ''}${from.some((v) => Math.abs(v) > 1) ? `; it stands about the middle of its plan, [${from.map((v) => whole(v) / 1000)}]` : ''}; ${shapes.length} shapes` };
}
