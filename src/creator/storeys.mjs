// A building an agent says in a few words (`"building": {"round": 6, "storeys": ["hall", "library", "reading room"]}`, metres),
// as what a world walks on (the record's `building` section: floors, rooms, openings, stairs, doors; and its walls as walk
// boxes; whole mm) and as shapes a page draws. The stairs climb along the wall, bending with it, and each upper floor is
// open where the flight below comes through. The world makes the rooms, the ways and a door that opens of it when a thing
// of the kind is placed.

const refuse = (detail, shapes = false) => Object.assign(new Error(detail), { code: 'kit.building', shapes });
/** mm: the floor a body comes in on; a floor's thickness; the head a flight needs over it; a flight's own thickness. */
const FOOT = 100, SLAB = 200, HEAD = 2_000, TREAD = 250;
/** mm: a flight's distance from the wall and from the open edge; the clear floor before its foot and after its top. */
const OFF_WALL = 60, OFF_EDGE = 40, LANDING = 1_100, STEP_ON = 250;
/** mm: a body stands this far, from its middle, from what is beside it (a Soul of the common size and 60 to spare); a floor it is not caught on goes on this far. */
const BODY = 340, ON = 1_500;
/** How far a flight goes along for each mm it rises, and how high a step is, about, mm. */
const GOES = 1.45, RISER = 210;
/** The fewest steps a flight is drawn with, where a high building has to do with the shapes one kind may have. */
const STEPS_LEAST = 7;
/** The most points a floor's outline or a flight's path has in a record; the most sides a round building has, so that a floor with an opening keeps within them. */
const POINTS = 32, ROUND = 16;
const RAIL = 1_000, SIDES = { front: 0, right: 90, back: 180, left: 270 };
/** The opening a door of the library fits at its own size, mm. */
const LEAF = { wide: 1_200, high: 2_330 };
/** The colours of its parts where the kit's palette names none: `recolor --part wall` finds them. */
export const COLOURS = { wall: '#e6dcc8', floor: '#a9825a', stair: '#8f6b47', rail: '#5b4632', roof: '#8a4b38', trim: '#f3ecdc', glass: '#bcd9e0' };
const MADE_OF = { wall: 'plaster', floor: 'wood', stair: 'wood', rail: 'wood', roof: 'tile', trim: 'plaster', glass: 'glass' };
const WORDS = ['round', 'size', 'polygon', 'storeys', 'stairs', 'doors', 'windows', 'wall', 'roof'];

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

/** `[x, z, half length, half thickness, turn, bottom, top]` from `a` to `b`, and as a shape. */
const wall = (a, b, thick, y0, y1) => [...at(lerp(a, b, 0.5)), Math.max(1, Math.floor(len(add(b, a, -1)) / 2)), whole(thick / 2), lies(add(b, a, -1)), whole(y0), whole(y1)];
const drawn = ([x, z, hx, hz, yaw, y0, y1], tint) => ({ kind: 'box', at: [x, whole((y0 + y1) / 2), z], size: [2 * hx, y1 - y0, 2 * hz], ...(yaw ? { yaw } : {}), tint });
/** A flat piece of `polygon`, `h` high from `y`, its edges sharp: pieces that meet show no groove. */
const flat = (polygon, y, h, tint) => ({ kind: 'extrude', at: [0, whole(y), 0], polygon: polygon.map(at), h, round: 0, tint });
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
  if (!Array.isArray(list) || !list.length || list.length > 16) throw refuse('building.storeys is a list of 1 to 16 from the ground up, each a name or {"name", "high"}');
  const storeys = list.map((s, k) => {
    const o = typeof s === 'string' ? { name: s } : s;
    known(o, ['name', 'high'], `.storeys[${k}]`);
    if (typeof o.name !== 'string' || !o.name.trim()) throw refuse(`building.storeys[${k}] has a name`);
    return { name: o.name.trim().slice(0, 60), high: mm(o.high ?? 3, `storeys[${k}].high`, 2.6, 12) };
  });
  const up = storeys.length - 1, stairs = b.stairs ?? {}, w = b.wall ?? {};
  known(stairs, ['wide'], '.stairs'); known(w, ['thick'], '.wall');
  const thick = mm(w.thick ?? 0.2, 'wall.thick', 0.05, 1), wide = mm(stairs.wide ?? 1, 'stairs.wide', 0.8, 4), asked = b.doors ?? [{}];
  if (!Array.isArray(asked) || !asked.length) throw refuse('building.doors is a list with at least one: nobody gets in without');
  const doors = asked.map((d, k) => {
    known(d, ['side', 'wide', 'open', 'leaf'], `.doors[${k}]`);
    const side = d.side ?? 'front', across = mm(d.wide ?? 1.2, `doors[${k}].wide`, 1, 4);
    if (!(side in SIDES)) throw refuse(`building.doors[${k}].side is ${Object.keys(SIDES).join(', ')}`);
    // a leaf is as high as it is wide allows; a way with none is as high as a door
    return { side, wide: across, scale: whole((across / LEAF.wide) * 1000), high: (d.leaf === false ? LEAF.high : whole((across / LEAF.wide) * LEAF.high)) - FOOT, open: d.open === true, leaf: d.leaf !== false };
  });
  const { ring: outer, middle: from } = outline(b, Math.max(...doors.map((d) => d.wide))), inner = inset(outer, thick), n = outer.length;
  if (!inner) throw refuse('the walls are thicker than the building');
  const middle = inset(outer, thick / 2), base = []; let top = FOOT;
  for (const s of storeys) { base.push(top); top += s.high; }
  const section = { floors: [], rooms: [], openings: [], stairs: [], doors: [] }, solids = [], shapes = [], sills = [], text = {};
  const inside = (i) => len(add(inner[(i + 1) % n], inner[i], -1));

  // the ways out, each in the middle of the wall that faces its way
  const ways = new Map(), enters = [];
  doors.forEach((d, k) => {
    const to = (SIDES[d.side] * Math.PI) / 180, facing = (i) => { const m = out(outer, i); return m[0] * Math.sin(to) + m[1] * Math.cos(to); };
    const far = (i) => { const m = lerp(outer[i], outer[(i + 1) % n], 0.5); return m[0] * Math.sin(to) + m[1] * Math.cos(to); };
    // of two walls that face the same way, the one farther out
    const i = outer.reduce((a, _, j) => (facing(j) > facing(a) + 1e-3 || (facing(j) > facing(a) - 1e-3 && far(j) > far(a) + 1) ? j : a), 0);
    if (ways.has(i)) throw refuse(`building.doors[${k}] is in the same wall as another`);
    if (d.wide + 100 > inside(i)) throw refuse(`building.doors[${k}] is ${d.wide / 1000} m wide and its wall ${Math.floor(inside(i) / 10) / 100} m: make the building larger or the door narrower`);
    if (d.high + SLAB > storeys[0].high) throw refuse(`building.doors[${k}] is ${d.high / 1000} m high, too high for its storey, as a leaf grows with its width: ${Math.floor((storeys[0].high - SLAB + FOOT) / LEAF.high * LEAF.wide / 50) / 20} m wide at most here. Make the door narrower or the storey higher, or say "leaf": false for an open way`);
    ways.set(i, d);
    const [x, z] = at(lerp(middle[i], middle[(i + 1) % n], 0.5)), id = `door-${k + 1}`, yaw = faces(out(outer, i));
    enters.push(add([x, z], out(outer, i), -thick / 2 - BODY - 60));
    section.openings.push({ id, kind: d.leaf ? 'door' : 'arch', at: [x, z], yaw, width: d.wide, height: d.high, level: 0, from: 'room-0', to: 'outside' });
    if (d.leaf) section.doors.push({ opening: id, pose: [x, 0, z, yaw], open: d.open, ...(d.scale === 1000 ? {} : { scale: d.scale }) });
  });

  // the flights, one after another along the wall
  const flights = [];
  if (up) {
    const line = inset(inner, OFF_WALL + wide / 2), edge = inset(inner, OFF_WALL + wide + OFF_EDGE);
    if (!line || !edge) throw refuse(`no room for stairs ${wide / 1000} m wide: make the building larger, or stairs.wide less`);
    const ring = walk(line), [first, door] = [...ways][0];
    let s = ring.starts[first] + ring.long[first] / 2 + door.wide / 2 + LANDING / 2 + STEP_ON, floor = { polygon: tidy(inner), boxes: [], from: enters };
    for (let k = 0; k < up; k++) {
      const rise = storeys[k].high, run = rise * GOES, open = Math.min(run, ((SLAB + HEAD) / rise) * run), steps = Math.max(3, whole(rise / RISER)), y0 = base[k], y = base[k + 1], need = open + LANDING + 2 * STEP_ON + 400, names = `from ${storeys[k].name} to ${storeys[k + 1].name}`;
      if (ring.all < need) throw refuse(`no room for the stairs ${names}: they go ${Math.ceil(need / 100) / 10} m along the wall and it is ${Math.floor(ring.all / 100) / 10} m round. Make the building larger, the storey lower, or stairs.wide less`);
      // whoever comes in walks under what of the first flight hangs over a door
      const crossed = (s) => (k ? null : [...ways].find(([i, d]) => {
        for (let u = 0; u <= run; u += 100) {
          const mid = ring.starts[i] + ring.long[i] / 2, off = Math.abs(((((s + u - mid) % ring.all) + 1.5 * ring.all) % ring.all) - ring.all / 2);
          if (off < d.wide / 2 + 100 && (u / run) * rise - TREAD < d.high) return true;
        }
        return false;
      })?.[1]);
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
        const f = flight(s + on), here = [...floor.boxes, ...f.treads(steps).filter((t) => t[5] < y0 + 1_800 && t[6] > y0 + 220)];
        if (floor.from.every((p) => walks(floor.polygon, inner, here, p, f.path[0])) && walks(f.polygon, inner, f.posts, f.path.at(-1))) { made = f; s += on; }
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
  storeys.forEach((s, k) => { text[`room_${k}`] = s.name; section.rooms.push({ id: `room-${k}`, name: `room_${k}`, floor: k, pose: [0, base[k], 0, 0], height: s.high - SLAB, polygon: tidy(inner) }); });

  const glass = windowsOf(b.windows, walk(inner).all), asks = Number.isInteger(b.windows) || b.windows?.each !== undefined ? glass.each : 0; glass.each = Math.min(glass.each, windows);
  // the walls, each in upright pieces from the ground to the top: whole ones, one over each door, one with each row of windows
  const bays = outer.flatMap((_, i) => {
    const d = ways.get(i), long = inside(i) - 200, half = d ? (long - d.wide - 400) / 2 : long, many = Math.max(half >= glass.wide ? 1 : 0, Math.floor(half / (glass.wide + (d ? 500 : 700)))), one = half / many;
    const spots = Array.from({ length: Math.max(0, many) }, (_, k) => (d ? long / 2 - half : -half / 2) + (k + 0.5) * one);
    return d ? [...spots.toReversed().map((c) => [i, -c]), ...spots.map((c) => [i, c])] : spots.map((c) => [i, c]);
  });
  const some = Math.min(glass.each, bays.length), lit = Array.from({ length: some }, (_, j) => bays[Math.floor(((j + 0.5) * bays.length) / some)]);
  for (let i = 0; i < n; i++) {
    const u = along(middle, i), d = ways.get(i), m = lerp(middle[i], middle[(i + 1) % n], 0.5), end = len(add(middle[(i + 1) % n], middle[i], -1)) / 2, [left, right] = [i, i + 1].map((j) => { const p = along(outer, (j + n - 1) % n), q = along(outer, j % n); return end + (thick / 2) * Math.tan(Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1]))) / 2); }), [x, z] = at(m), yaw = faces(out(outer, i));
    const put = (a, c, y0, y1) => { if (y1 > y0 && c - a > 1) { const row = wall(add(m, u, a), add(m, u, c), thick, y0, y1); solids.push(row); shapes.push({ ...drawn(row, 'wall'), round: 0 }); } };
    const panes = storeys.map((s, k) => [base[k] + glass.sill, Math.min(base[k] + glass.sill + glass.high, base[k] + s.high - SLAB - 100)]);
    const pieces = [...(d ? [{ c: 0, half: d.wide / 2, gaps: [[0, d.high + FOOT]] }] : []), ...lit.filter(([side]) => side === i).map(([, c]) => ({ c, half: glass.wide / 2, gaps: panes, glazed: true }))].sort((a, c) => a.c - c.c);
    let done = -left;
    for (const { c, half, gaps, glazed } of pieces) {
      put(done, c - half, 0, top); done = c + half;
      let from = 0;
      for (const [lo, hi] of gaps) { put(c - half, c + half, from, lo); from = hi; }
      put(c - half, c + half, from, top);
      if (!glazed) continue;
      const w = at(add([x, z], u, c)), [l, r] = [add(m, u, c - half), add(m, u, c + half)];
      gaps.forEach(([lo, hi], k) => {
        section.openings.push({ id: `window-${section.openings.length}`, kind: 'window', at: w, yaw, width: glass.wide, height: hi - lo, sill: glass.sill, level: k, from: `room-${k}`, inRoom: [w[0], 0, w[1], yaw] });
        sills.push(drawn(wall(add(l, u, -80), add(r, u, 80), thick + 120, lo - 60, lo), 'trim'));
      });
      shapes.push(drawn(wall(l, r, 40, gaps[0][0], gaps.at(-1)[1]), 'glass'));
    }
    put(done, right, 0, top);
  }

  const roof = b.roof ?? (b.round !== undefined ? 'cone' : b.size !== undefined ? 'gable' : 'flat'), reach = [0, 1].map((k) => Math.max(...outer.map((p) => Math.abs(p[k])))); let high = top;
  if (!['cone', 'gable', 'flat', 'none'].includes(roof)) throw refuse('building.roof is cone, gable, flat or none (none: draw your own)');
  if (roof === 'gable' && b.size === undefined) throw refuse('a gable roof goes on a building said by its size: roof flat, cone or none here');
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
    if (many < STEPS_LEAST) throw refuse(`${storeys.length} storeys take ${shapes.length + STEPS_LEAST * up} shapes and a page draws ${most} of one kind: fewer storeys${glass.each > 1 ? ', or fewer windows (building.windows {"each": 1})' : ''}`, true);
    for (const flight of flights) shapes.push(...flight(many));
  } else if (shapes.length > most) throw refuse(`this building takes ${shapes.length} shapes and a page draws ${most} of one kind: fewer windows, or fewer corners`, true);
  // what it can do without: a moulding round it at each storey, a sill under each window, as far as the shapes go
  const band = [...inset(outer, -60), inset(outer, -60)[0], middle[0], ...middle.slice(1).toReversed(), middle[0]], round = storeys.slice(1).map((_, k) => flat(band, base[k + 1] - 60, 120, 'trim'));
  for (const extra of [round, sills]) if (shapes.length + extra.length <= most) shapes.push(...extra);
  for (const s of shapes) s.material = MADE_OF[s.tint];
  return { section, solids, shapes, bounds: [2 * Math.ceil(reach[0] + 70), high + 20, 2 * Math.ceil(reach[1] + 70)], text,
    said: `${storeys.map((s) => s.name).join(', ')}: ${storeys.length} storey${up ? 's' : ''}, ${doors.length} way${doors.length > 1 ? 's' : ''} in${up ? `, ${up} flight${up > 1 ? 's' : ''} of stairs along the wall` : ''}${some < asks ? `; ${some} window${some === 1 ? '' : 's'} a storey, not ${asks}: its walls hold no more of that width` : ''}${from.some((v) => Math.abs(v) > 1) ? `; it stands about the middle of its plan, [${from.map((v) => whole(v) / 1000)}]` : ''}; ${shapes.length} shapes` };
}
