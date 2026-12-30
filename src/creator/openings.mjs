// Where the doors and windows of a building an agent says go, wall by wall (soulsimulation/soulsimulation#11667):
// `"openings": {"south": ["door", {"window": 2.4, "sill": 0.5}], "north": [], "2 east": ["window"]}`. What the words mean, which
// walls of the plan they name, and where along them each finds room, clear of corners, inner walls and one another. storeys.mjs
// builds them. Whole mm; along a wall from its left end, as one sees it from outside.
//
// - A wall that is named has what is listed and nothing else; one that is not stays as it is without this word.
// - A side of the compass is every wall that faces that way (an L has two, a round tower several); the openings go into the
//   one farthest out where they find room there. `wall 3` is one wall alone.
// - `south` is the ground floor's, `2 south` or `library south` another storey's; an empty list with no storey is a wall blind
//   from the ground up, but for the storeys that say otherwise.

const refuse = (detail) => Object.assign(new Error(detail), { code: 'kit.building', shapes: false });
/** mm: an opening keeps this far from a corner and an inner wall, and from the next opening. */
const CORNER = 150, GAP = 200;
/** mm: a place given in metres is moved so far where something is in its way, and the answer says so; farther it is refused. */
const MOVED = 1_000;
/** Where along a wall a word says: at its left end, at its right one, in the middle. */
const ALONG = { left: 0, right: 1, middle: 0.5, center: 0.5, centre: 0.5 };
const WAYS = { front: [0, 1], south: [0, 1], back: [0, -1], north: [0, -1], right: [1, 0], east: [1, 0], left: [-1, 0], west: [-1, 0] };
const SORTS = ['door', 'way', 'window'], MORE = { door: ['at', 'open'], way: ['at', 'high'], window: ['at', 'high', 'sill'] };
const HOW = 'openings is {"south": ["door", {"window": 2.4, "sill": 0.5, "at": "kitchen"}], "north": []}';
const m = (v) => `${Math.round(v / 10) / 100} m`, plain = (t) => String(t).trim().toLowerCase();

/** Where a body steps out of a storey's outer wall: the open ground, from the lowest. */
export const stepsOut = (storey) => storey === 0;

function metres(v, what, least, most) {
  if (!Number.isFinite(v) || v < least || v > most) throw refuse(`building.openings ${what} is ${least} to ${most} m, not ${JSON.stringify(v)}`);
  return Math.round(v * 1000);
}

/** One opening of the list `key`: `{ sort, wide?, high?, sill?, at?, open?, said }`. */
function itemOf(given, key) {
  const o = typeof given === 'string' ? { [plain(given)]: true } : given;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw refuse(`building.${HOW}; ${key} has ${JSON.stringify(given)}`);
  const words = Object.keys(o), sort = SORTS.find((s) => words.includes(s));
  if (!sort) throw refuse(`building.openings ${key}: ${JSON.stringify(given)} is no door, way or window${/french|double|patio|sliding|glass/.test(words.join()) ? '. A door has one leaf: {"way": 2} is an open way of that width, a "window" with "sill": 0.1 beside it goes down to the floor' : ''}`);
  const odd = words.find((w) => w !== sort && !MORE[sort].includes(w));
  if (odd) throw refuse(`building.openings ${key}: a ${sort} has ${MORE[sort].join(', ')} beside its width, not ${odd}`);
  const at = o.at, room = (v) => typeof v === 'string' && v.trim() !== '';
  if (at !== undefined && !Number.isFinite(at) && !room(at) && !(Array.isArray(at) && at.length === 2 && at.every(room))) throw refuse(`building.openings ${key}: "at" is "left", "middle", "right", metres from the wall's left end as seen from outside, a room's name, or two rooms' names, ["kitchen", "hall"], for the place in the first by the second`);
  return {
    sort, said: `the ${sort} in ${key}`, at: typeof at === 'string' ? ALONG[plain(at)] === 0.5 ? 'middle' : plain(at) : Array.isArray(at) ? at.map(plain) : at,
    ...(o[sort] === true ? {} : { wide: metres(o[sort], `${key}: a ${sort}'s width`, sort === 'window' ? 0.3 : 1, sort === 'window' ? 12 : 4) }),
    ...(o.high === undefined ? {} : { high: metres(o.high, `${key}: high`, sort === 'way' ? 2 : 0.3, 6) }),
    ...(o.sill === undefined ? {} : { sill: metres(o.sill, `${key}: sill`, 0, 3) }), ...(o.open === true ? { open: true } : {}),
  };
}

/** The words of `openings`, before the plan is known: `[{ key, storey (null: all, of an empty list), way | wall, items }]`, or null for none. A storey's `called`: the names each of its rooms goes by. */
export function openingsRead(given, storeys) {
  if (given === undefined || given === null) return null;
  if (typeof given !== 'object' || Array.isArray(given)) throw refuse(`building.${HOW}`);
  return Object.entries(given).map(([key, list]) => {
    const [, before, side] = /^(.*?)\s*\b(wall\s*\d+|[a-z]+)$/.exec(plain(key)) ?? [], wall = /^wall\s*([1-9]\d*)$/.exec(side ?? '');
    if (!wall && !Object.hasOwn(WAYS, side ?? '')) throw refuse(`building.openings names a wall by front, back, left, right, south, north, east, west or wall 3, with its storey before it ("2 south", 1 is the ground floor), not ${JSON.stringify(key)}`);
    if (!Array.isArray(list)) throw refuse(`building.openings ${key} is a list of its doors and windows from left to right, [] for none`);
    const storey = before === '' ? (list.length ? 0 : null) : /^\d+$/.test(before) ? Number(before) - 1 : storeys.findIndex((s) => plain(s.name) === before);
    if (storey !== null && !storeys[storey]) throw refuse(`building.openings ${JSON.stringify(key)}: there is no storey ${before}; ${storeys.length === 1 ? 'the building has one, 1' : `they are 1 to ${storeys.length} from the ground up`}`);
    const items = list.map((o, nth) => ({ ...itemOf(o, key), nth })), out = items.find((o) => o.sort !== 'window'), names = storeys[storey]?.called ?? [];
    for (const name of items.flatMap(roomOf)) if (!names.flat().includes(name)) throw refuse(`building.openings ${key}: there is no room ${name} on that storey, which has ${names.map((l) => l.at(-1)).join(', ')}`);
    if (storeys[storey]?.open && items.length) throw refuse(`building.openings ${key}: the ${storeys[storey].name} is open to the sky with a rail round it, no wall for a ${items[0].sort}`);
    if (out && !stepsOut(storey)) throw refuse(`building.openings ${key}: a ${out.sort} up there leads into the air; a window goes there, a door on the ground floor`);
    return { key, storey, ...(wall ? { wall: Number(wall[1]) } : { way: WAYS[side] }), items };
  });
}
/** The ways in they name, all of the ground floor. */
export const waysIn = (read) => (read ?? []).flatMap((r) => r.items.filter((o) => o.sort !== 'window'));

/** Side `i` of a ring: its direction, its length, and out of it. */
const sideOf = (ring, i) => { const a = ring[i], b = ring[(i + 1) % ring.length], long = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / long, (b[1] - a[1]) / long]; return { a, long, u, n: [-u[1], u[0]], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; };

/**
 * Which walls of the plan `outer` (storeys.mjs `outline`) each storey's lists are for: `[{ named: Set of sides, asks: [{ key, sides, items }] }]`,
 * a storey after the other, `sides` the ones it may use, the one it goes to first in front. `corner(k)`: the corner k of the plan as
 * the agent wrote it, on `outer`, for `wall n`.
 */
export function openingsOn(read, outer, count, corner) {
  const sides = outer.map((_, i) => sideOf(outer, i));
  const own = (r) => {
    if (r.wall !== undefined) {
      const [p, q] = [corner(r.wall - 1), corner(r.wall)], mid = p && q && [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const i = mid ? sides.findIndex((s) => { const d = [mid[0] - s.a[0], mid[1] - s.a[1]], f = d[0] * s.u[0] + d[1] * s.u[1]; return Math.abs(d[0] * s.n[0] + d[1] * s.n[1]) < 5 && f > 0 && f < s.long; }) : -1;
      if (i < 0) throw refuse(`building.openings ${r.key}: there is no such wall; they are 1 to ${outer.length}, wall 1 from the first corner to the second`);
      return [i];
    }
    const faces = (s) => s.n[0] * r.way[0] + s.n[1] * r.way[1], far = (s) => s.mid[0] * r.way[0] + s.mid[1] * r.way[1];
    // exactly between two sides of the compass it is neither's
    const found = sides.map((_, i) => i).filter((i) => faces(sides[i]) > Math.SQRT1_2 + 1e-6).sort((i, j) => (Math.abs(faces(sides[i]) - faces(sides[j])) > 1e-3 ? faces(sides[j]) - faces(sides[i]) : far(sides[j]) - far(sides[i])));
    if (!found.length) throw refuse(`building.openings ${r.key}: no wall of this plan faces that way; name one by its number, "wall 1" from the first corner to the second`);
    return found;
  };
  const all = read.map((r) => ({ ...r, sides: own(r) }));
  return Array.from({ length: count }, (_, k) => {
    // what names one storey goes before what names all, and one wall before a side of the compass
    const rank = (r) => (r.storey === null ? 0 : 2) + (r.wall === undefined ? 0 : 1), named = new Map(), asks = [];
    for (const r of all.filter((r) => r.storey === null || r.storey === k).sort((p, q) => rank(q) - rank(p))) {
      const again = r.sides.map((i) => named.get(i)).find((o) => o && rank(o) === rank(r));
      if (again) throw refuse(`building.openings ${again.key} and ${r.key} name the same wall: put all of it in one list`);
      const free = r.sides.filter((i) => !named.has(i));
      free.forEach((i) => named.set(i, r));
      if (!free.length && !r.items.length) continue;
      if (!free.length) throw refuse(`building.openings ${r.key}: all of that side is named by its walls already`);
      asks.push({ key: r.key, sides: free, items: r.items });
    }
    return { named: new Set(named.keys()), asks };
  });
}

/** `parts` (`{ lo, hi, ... }`) without the pieces `taken` (`[from, to]`). */
const without = (parts, taken) => taken.reduce((list, [a, b]) => list.flatMap((p) => (b <= p.lo || a >= p.hi ? [p] : [{ ...p, hi: a }, { ...p, lo: b }].filter((q) => q.hi > q.lo))), parts);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The room an item names, and the one it stands beside: `[room, by]`; `[]` for none. */
export const roomOf = (item) => (Array.isArray(item.at) ? item.at : typeof item.at === 'string' && !Object.hasOwn(ALONG, item.at) ? [item.at] : []);

/**
 * Where each item of `ask` stands: `[{ item, side, s, part }]`. `long(side)`: a wall's length; `parts(side)`: the pieces of it that may be
 * opened, `[{ lo, hi, room }]`, `room` the names of the room behind; `wide(item)`, mm; `last(item, part)`: how little a way in is wanted
 * there (Infinity: not at all); `said`: takes a line for each that was moved. The ways in come first, then what has its place in metres.
 * Where one finds no room it is refused (`asked`: which, and how wide it could be) with the nearest that does.
 */
export function seated(ask, { long, parts, wide, last = () => 0, said }) {
  const n = ask.items.length, out = [], taken = (side) => out.filter((o) => o.side === side).map((o) => [o.s - wide(o.item) / 2 - GAP, o.s + wide(o.item) / 2 + GAP]);
  const all = ask.items.reduce((v, o) => v + wide(o), 0), no = (item, detail, fits = 0) => { throw Object.assign(refuse(detail), { asked: { said: item.said, fits } }); };
  // several that one wall of a round tower does not hold go round it, from left to right
  const around = ask.sides.length > 1 && all + (n + 1) * GAP > long(ask.sides[0]) - 2 * CORNER ? roundOf(ask.sides) : null;
  const first = ask.items.map((_, j) => (around ? around[Math.floor(((j + 0.5) * around.length) / n)] : ask.sides[0]));
  // with the same wall between each two of them
  const even = (j) => { const row = first.map((v, k) => k).filter((k) => first[k] === first[j]), free = (long(first[j]) - row.reduce((v, k) => v + wide(ask.items[k]), 0)) / (row.length + 1); return row.filter((k) => k < j).reduce((v, k) => v + wide(ask.items[k]) + free, free) + wide(ask.items[j]) / 2; };
  const rank = (o) => (o.sort === 'window' ? 2 : 0) + (Number.isFinite(o.at) ? 0 : 1);
  for (const j of ask.items.map((_, k) => k).sort((a, b) => rank(ask.items[a]) - rank(ask.items[b]) || a - b)) {
    const item = ask.items[j], w = wide(item), [room, by] = roomOf(item), own = first[j], hard = Number.isFinite(item.at) ? item.at * 1000 : null;
    const free = [own, ...ask.sides.filter((i) => i !== own)].flatMap((side) => without(parts(side), taken(side)).map((p) => ({ ...p, side }))), its = free.filter((p) => (room === undefined || p.room.includes(room)) && last(item, p) < Infinity);
    if (room !== undefined && !its.length) no(item, `building.openings ${ask.key}: the ${room} has no free piece of that wall`);
    const fits = its.filter((p) => p.hi - p.lo >= w), widest = Math.floor(Math.max(0, ...its.map((p) => p.hi - p.lo)) / 50) * 50;
    if (!fits.length) no(item, `${item.said} is ${m(w)} wide and finds no room${room === undefined ? '' : ` in the ${room}`}: ${widest >= 300 ? `${m(widest)} is the widest that does` : 'that wall is full'}`, widest);
    const near = (p) => {
      const want = hard ?? (by !== undefined ? beside(p, free, by) : room !== undefined || (n === 1 && item.at === undefined) ? (p.lo + p.hi) / 2 : p.side !== own || Object.hasOwn(ALONG, item.at ?? '') ? long(p.side) * (ALONG[item.at] ?? 0.5) : even(j));
      const s = Math.round(clamp(want, p.lo + w / 2, p.hi - w / 2)), off = Math.abs(s - want);
      // left to right as they are listed, where nobody says a place
      const turned = item.at === undefined && out.some((o) => o.side === p.side && o.item.at === undefined && (ask.items.indexOf(o.item) < j) !== (o.s < s));
      return { side: p.side, s, off, part: p, by: [p.side === own ? 0 : 1, turned ? 1 : 0, last(item, p), off] };
    };
    const best = fits.map(near).reduce((a, b) => { const k = a.by.findIndex((v, i) => v !== b.by[i]); return k >= 0 && b.by[k] < a.by[k] ? b : a; });
    if (hard !== null && (best.side !== own || best.off > MOVED)) no(item, `${item.said} finds no room ${m(hard)} from the wall's left end: ${best.side === own ? m(best.s) : 'another wall'} is the nearest that does`);
    if (best.off > 20 && (hard !== null || item.at === 'middle')) said(`${item.said} is ${m(best.s)} from the left end, not ${hard === null ? 'in the middle' : m(hard)}: another wall or opening is there`);
    if (best.by[1]) said(`${item.said} is out of the order of its list, as only there was room`);
    out.push({ item, side: best.side, s: best.s, part: best.part });
  }
  return out;
}
/** Sides of a round plan in a row, from the left as one sees them from outside: their numbers go on where the last one meets the first. */
function roundOf(sides) {
  const row = [...sides].sort((a, b) => a - b), gap = row.findIndex((v, k) => k > 0 && v - row[k - 1] > 1);
  return gap < 0 ? row : [...row.slice(gap), ...row.slice(0, gap)];
}
/** The end of `p` that lies toward the room `by` on the same wall. */
function beside(p, free, by) {
  const other = free.find((q) => q.side === p.side && q.room.includes(by));
  return !other ? (p.lo + p.hi) / 2 : other.lo > p.lo ? p.hi : p.lo;
}
/** The free wall between `a` and `b`, as its room has it, clear of its corners; and of those of the wall itself, `long` from end to end outside: at an inner corner of an L the room goes on behind the wall that crosses it. */
export const clearOf = (a, b, long) => ({ lo: Math.max(Math.min(a, b), 0) + CORNER, hi: Math.min(Math.max(a, b), long) - CORNER });

/** The glass of the window `item`: `{ wide, sill, high }`, mm; `glass` the building's windows, `most` how high one may reach over the floor. Of sill and height, the one nobody says goes by the other, with its head where the others have theirs. */
export function paneOf(item, glass, most) {
  const head = Math.min(glass.sill + glass.high, most), sill = item.sill ?? (item.high === undefined ? glass.sill : Math.max(0, head - item.high)), high = item.high ?? Math.max(head - sill, 300);
  if (sill + high > most) throw refuse(`${item.said} goes up to ${m(sill + high)} over the floor and its storey holds ${m(most)}: ${m(Math.max(0, most - sill))} high with that sill, or a higher storey`);
  return { wide: item.wide ?? glass.wide, sill, high };
}

/**
 * The openings of storeys that are divided into rooms: `fit(strict)(storey, rooms, main)` gives `{ ins, panes, said }`, or null where the plan `rooms`
 * (boxes, by room) has no place for them (`strict`: or would move one); `why()`: the refusal that says most; `names(storey, k, up, line)`: whether a storey names the wall
 * that faces along axis `k`. `inner`: the ring the outer walls enclose, side for side with `outer`, all corners right; `on`: `openingsOn`;
 * `last(name)`: how little a way in is wanted in that room; `size(item, storey)`: `paneOf`, or a door's `{ wide }`; `near`: mm that are one line.
 */
export function openingsAmong({ on, inner, outer, storeys, last, size, near }) {
  const no = new Map(), n = inner.length;
  const walls = inner.map((p, i) => { const s = sideOf(outer, i), k = Math.abs(s.n[1]) > 0.5 ? 1 : 0, o = 1 - k, q = inner[(i + 1) % n]; return { ...s, k, o, up: Math.sign(s.n[k]), line: p[k], ends: [Math.min(p[o], q[o]), Math.max(p[o], q[o])] }; });
  const fit = (strict) => (storey, rooms, main) => {
    const parts = (i) => {
      const { a, u, k, o, up, line, ends } = walls[i], to = (v) => (v - a[o]) * u[o];
      return rooms.flatMap((l, index) => {
        const row = l.filter((r) => Math.abs(r[up > 0 ? k + 2 : k] - line) < near).map((r) => [Math.max(r[o], ends[0]), Math.min(r[o + 2], ends[1])]).filter(([x, y]) => x < y).sort((x, y) => x[0] - y[0]), whole = [];
        for (const [x, y] of row) { const e = whole.at(-1); if (e && x <= e[1] + 2) e[1] = Math.max(e[1], y); else whole.push([x, y]); }
        return whole.map(([x, y]) => ({ ...clearOf(to(x), to(y), walls[i].long), room: storeys[storey].called[index], index })).filter((p) => p.hi > p.lo);
      });
    };
    const said = [], ins = [], panes = [];
    let entrance = true;
    for (const ask of on[storey].asks) {
      let stands;
      // the first way in nobody gives a place is the main room's, as it is without these words
      const door = entrance ? ask.items.find((o) => o.sort !== 'window' && o.at === undefined) : undefined;
      const wanted = (item, p) => (item.sort === 'window' ? 0 : p.index === main ? -1 : item === door ? Infinity : last(storeys[storey].rooms[p.index]));
      try { stands = seated(ask, { long: (i) => walls[i].long, parts, wide: (item) => size(item, storey).wide, last: wanted, said: (line) => said.push(line) }); } catch (e) {
        if (!e.asked) throw e;
        const was = no.get(e.asked.said); no.set(e.asked.said, { n: (was?.n ?? 0) + 1, e: was && was.e.asked.fits >= e.asked.fits ? was.e : e });
        return null;
      }
      if (door) entrance = false;
      for (const { item, side, s, part } of stands) {
        const w = walls[side], place = { item, room: part.index, k: w.k, up: w.up, line: w.line, at: Math.round(w.a[w.o] + w.u[w.o] * s), s, side, key: ask.key };
        if (item.sort === 'window') panes.push(place); else ins.push(place);
      }
    }
    return strict && said.length ? null : { ins, panes, said };
  };
  const names = (storey, k, up, line) => walls.some((w, i) => w.k === k && w.up === up && Math.abs(w.line - line) < near && on[storey].named.has(i));
  return { fit, names, why: () => [...no.values()].sort((a, b) => b.n - a.n)[0]?.e };
}
/** The most openings a record's building has, the doors inside it among them. */
export const OPENINGS = 64;
/** One line of what stands where: "south: door at 1.5 m, window at 4.4 m; north: none". `stands`: `[{ key, item, s }]`. */
export const openingsSaid = (read, stands) => read.map((r) => `${r.key}: ${stands.filter((o) => o.key === r.key).sort((a, b) => (a.side === b.side ? a.s - b.s : a.item.nth - b.item.nth)).map((o) => `${o.item.sort} at ${m(o.s)}`).join(', ') || 'none'}`).join('; ');
