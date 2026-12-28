// A bridge a creator asks for carries Souls (soulsimulation/soulsimulation#11069). The world gives a thing laid along a
// line no floor, so `eden:bridge` along a path is a picture Souls walk under. A kind whose record declares a floor and
// flights is walked, over water too. So `place` of a bridge makes the kind of that length and width, once for each
// size, and puts it at the height of its banks: one edit, and one `undo`. Straight and level only.
//
// Since soulsimulation/soulsimulation#11070 a world may walk its own `eden:bridge` along the line it is laid on (the entry
// that world sent says so with `geometry.deck`, `walksServed`). There a path with a bend lays that one (`bentBridge`);
// elsewhere it is refused.
//
// In the thing's own frame, z runs along the bridge from its first end to its second, y is 0 at the lower bank.

import { PLAIN_MOST } from '../whole-kit.mjs';

/** A flight rises this much for each metre it runs. */
const SLOPE = 0.45;
/** The deck's height over the higher bank, metres: a short bridge's, and one from LONG metres on. */
const LOW = 0.45, HIGH = 0.9, LONG = 8;
/** The most the banks may differ, metres: the more a flight takes, the less deck is left. */
const BANKS_MOST = 1;
/** The least deck between the flights, and the least a bridge's end keeps from the water, metres. */
const DECK_LEAST = 1, DRY_LEAST = 0.6;
/** What a boat with a Soul sitting in it needs between the water and the deck, metres, and the deck's own thickness. */
const BOAT = 1.6, THICK = 0.12;
const RAIL = 100, RAIL_TOP = 1000, STEP_RISE = 150;
/** The namespace of the kinds made here. */
const NS = 'built';

const refused = (code, detail) => Object.assign(new Error(detail), { code });
const r2 = (v) => Math.round(v * 100) / 100;
const mm = (v) => Math.round(v * 1000);
/** To the nearest 50 mm, so bridges of nearly one size are one kind. */
const to50 = (v) => Math.round(v * 20) / 20;

/** The record of a bridge, its boards, posts and uprights as far apart as the most shapes a page draws of one kind need
 *  (`PLAIN_MOST`): of a kind with more it draws nothing but one box of its whole size. */
export function bridgeRecord(b) {
  for (let far = 1; ; far *= 1.1) { const r = recordOf(b, far); if (r.looks.shape.shapes.length <= PLAIN_MOST) return r; }
}
/** The record of a bridge: `length` m between its ends, `width` m to walk on, its deck `over` m over the higher bank,
 *  its second end `rise` m over its first (below it, when negative). */
function recordOf({ length, width, over, rise }, far) {
  const L = mm(length), W = mm(width), top = mm(over + Math.abs(rise)), from = [rise < 0 ? mm(-rise) : 0, rise > 0 ? mm(rise) : 0];
  const run = from.map((b) => Math.round((top - b) / SLOPE)), z = [-L / 2 + run[0], L / 2 - run[1]].map(Math.round), deck = z[1] - z[0], mid = Math.round((z[0] + z[1]) / 2);
  const side = W / 2 + RAIL / 2, shapes = [];
  const add = (at, size, tint, more = {}) => shapes.push({ kind: 'box', at: at.map(Math.round), size: size.map(Math.round), tint, ...more });
  // the deck's boards across it, over two beams
  const boards = Math.max(2, Math.round(deck / (400 * far)));
  for (let i = 0; i < boards; i++) add([0, top - 25, z[0] + (deck * (i + 0.5)) / boards], [W, 50, deck / boards - 12], i % 2 ? 'board' : 'plank');
  for (const x of [-1, 1]) add([x * (W / 2 - 100), top - 85, mid], [120, 70, deck], 'beam');
  // posts from the deck down into the ground at its ends, and on a long deck between them
  const rows = Math.max(1, Math.round(deck / (4000 * far)));
  for (let i = 0; i <= rows; i++) for (const x of [-1, 1]) add([x * (W / 2 - 100), (top - 120 - 1500) / 2, z[0] + 100 + ((deck - 200) * i) / rows], [140, top - 120 + 1500, 140], 'beam');
  // a rail along each side of the deck, on uprights
  const ups = Math.max(1, Math.round(deck / (1500 * far)));
  for (const x of [-side, side]) {
    for (const y of [500, RAIL_TOP - 30]) add([x, top + y, mid], [60, 60, deck], 'rail');
    for (let i = 0; i <= ups; i++) add([x, top + RAIL_TOP / 2, z[0] + 40 + ((deck - 80) * i) / ups], [70, RAIL_TOP, 70], 'rail');
  }
  // the flights: treads whose middles lie on the slope Souls walk, and a handrail beside them
  for (const [k, s] of [[0, 1], [1, -1]]) {
    const rises = top - from[k], n = Math.max(2, Math.round(rises / STEP_RISE)), foot = s * (-L / 2);
    for (let i = 0; i < n; i++) add([0, from[k] + (rises * (i + 0.5)) / n - 25, foot + (s * run[k] * (i + 0.5)) / n], [W, 50, run[k] / n + 30], i % 2 ? 'board' : 'plank');
    const long = Math.hypot(rises, run[k]), pitch = -s * Math.round((Math.atan2(rises, run[k]) * 180_000) / Math.PI), half = [from[k] + rises / 2, foot + (s * run[k]) / 2];
    for (const x of [-1, 1]) {
      add([x * (W / 2 - 60), half[0] - 110, half[1]], [80, 160, long], 'beam', { pitch });
      add([x * side, half[0] + RAIL_TOP - 30, half[1]], [60, 60, long], 'rail', { pitch });
      add([x * side, from[k] + RAIL_TOP / 2, foot + s * 40], [70, RAIL_TOP, 70], 'rail');
    }
  }
  const size = [r2(length), r2(width)].join('x').replaceAll('.', '_'), form = `${mm(over) / 10}${rise ? `_${rise > 0 ? 'up' : 'down'}${Math.abs(mm(rise)) / 10}` : ''}`;
  return {
    format: 'souls-entry/1', kind: `${NS}:bridge_${size}_h${form}`, owner: 'thing',
    geometry: {
      bounds_mm: [W + 2 * RAIL, top + RAIL_TOP, L],
      solids_mm: [-side, side].map((x) => [Math.round(x), mid, RAIL / 2, Math.round(deck / 2), 0, top, top + RAIL_TOP]),
      floors: [{ top_mm: top, size_mm: [W, deck], at_mm: [0, mid] }],
      stairs: [{ from_mm: [0, Math.round(-L / 2)], to_mm: [0, z[0]], bottom_mm: from[0], top_mm: top, width_mm: W }, { from_mm: [0, Math.round(L / 2)], to_mm: [0, z[1]], bottom_mm: from[1], top_mm: top, width_mm: W }],
    },
    text: { card: `A wooden bridge ${r2(length)} m long and ${r2(width)} m wide, with a flight at each end and rails.`, bridge: 'bridge', footbridge: 'footbridge' },
    card: { text: 'card', category: 'bridge', synonyms: ['bridge', 'footbridge'] },
    looks: { model: 'look:bridge', shape: { shapes, round: 8, palette: { plank: '#a9774a', board: '#9c6b40', beam: '#5e412a', rail: '#7a5535' }, tags: ['bridge'] } },
  };
}

const edges = (ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]);
const inside = (ring, [x, z]) => edges(ring).reduce((c, [a, b]) => ((a[1] > z) !== (b[1] > z) && x < a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) ? !c : c), false);
const toEdge = ([x, z], [a, b]) => { const d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (z - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(x - a[0] - t * d[0], z - a[1] - t * d[1]); };
/** How far point `p` is from the nearest of `waters`, metres; 0 in one. */
const fromWater = (waters, p) => Math.min(Infinity, ...waters.map((w) => (inside(w.outline, p) ? 0 : Math.min(...edges(w.outline).map((e) => toEdge(p, e))))));
/** How far from `p` the way `d` leaves the water `ring`, metres. */
const out = (ring, p, d) => Math.min(Infinity, ...edges(ring).map(([a, b]) => {
  const e = [b[0] - a[0], b[1] - a[1]], k = d[0] * e[1] - d[1] * e[0]; if (Math.abs(k) < 1e-9) return Infinity;
  const v = [a[0] - p[0], a[1] - p[1]], t = (v[0] * e[1] - v[1] * e[0]) / k, u = (v[0] * d[1] - v[1] * d[0]) / k;
  return t > 0 && u >= 0 && u <= 1 ? t : Infinity;
}));

/** The two ends a bridge at point `p` gets: over water the shortest way across, else east to west; `length` m when given. */
export function endsAt(p, waters, length) {
  const w = waters.find((x) => inside(x.outline, p));
  if (!w) return [[p[0] - (length ?? 10) / 2, p[1]], [p[0] + (length ?? 10) / 2, p[1]]];
  const ways = Array.from({ length: 24 }, (_, i) => { const d = [Math.cos((i * Math.PI) / 24), Math.sin((i * Math.PI) / 24)]; return { d, a: out(w.outline, p, d.map((v) => -v)), b: out(w.outline, p, d) }; });
  const { d, a, b } = ways.reduce((s, x) => (x.a + x.b < s.a + s.b - 0.01 ? x : s));
  const span = a + b, over = span + 2 * DRY_LEAST + 0.8 >= LONG ? HIGH : LOW, whole = length ?? Math.ceil((span + 2 * (over / SLOPE) + 0.4) * 2) / 2, c = (b - a) / 2;
  return [-whole / 2, whole / 2].map((t) => [r2(p[0] + d[0] * (c + t)), r2(p[1] + d[1] * (c + t))]);
}

/** How far a path may leave the line between its ends and be straight, metres. */
const STRAIGHT = 0.3;
/** How far `line` leaves the line between its ends, metres; 0 for one that is straight. */
export function bentBy(line) {
  const off = Math.max(0, ...line.slice(1, -1).map((m) => toEdge(m, [line[0], line.at(-1)])));
  return off > STRAIGHT ? off : 0;
}
const wide = (v) => { const width = to50(v ?? 2.4); if (!(width >= 1.2 && width <= 8)) throw refused('bridge.width', `a bridge is 1.2 to 8 m wide, not ${width}`); return width; };
/** Refuses `ends`, each a point and the way the bridge runs there, whose corners do not stand on dry ground, with room for a
 *  Soul before them. */
function dry(ends, width, waters) {
  for (const [i, [e, d]] of ends.entries()) {
    const near = Math.min(...[-1, 0, 1].map((s) => fromWater(waters, [e[0] - (d[1] * s * width) / 2, e[1] + (d[0] * s * width) / 2])));
    if (near < DRY_LEAST) throw refused('bridge.wet-end', `its ${i ? 'second' : 'first'} end, at ${e.map(r2).join(',')}, ${near ? `lies ${r2(near)} m from the water` : 'lies in the water'}; each end stands on dry ground, ${DRY_LEAST} m from it at least`);
  }
}

/** The bridge along the bends of `a.path`, for a world that walks its own along its line: `{ path, width }`. How high it
 *  goes is its kind's, and where it cannot lie the world says. */
export function bentBridge(a, { waters }) {
  const path = a.path.filter((p, i) => !i || Math.hypot(p[0] - a.path[i - 1][0], p[1] - a.path[i - 1][1]) > 1e-6), width = wide(a.width);
  if (a.height !== undefined) throw refused('bridge.height', 'a bridge along a bend has the height of its kind: leave out --height, or lay it straight');
  const way = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  dry([[path[0], way(path[0], path[1])], [path.at(-1), way(path.at(-2), path.at(-1))]], width, waters);
  return { path, width };
}

/** The bridge the words `a` ask for (`path` of two points, or `at` with an optional `size`), as `{ record, at, yaw, says }`.
 *  `ground(x, z)` is metres; `waters` are `{ outline: [[x, z]], level }` in metres. */
export function bridgeOf(a, { ground, waters }) {
  const line = a.path ?? endsAt(a.at, waters, a.length), [p, q] = [line[0], line.at(-1)], whole = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const off = bentBy(line);
  if (off) throw refused('bridge.bent', `a bridge is straight here: this path leaves the line between its ends by ${r2(off)} m`);
  const width = wide(a.width), d = [(q[0] - p[0]) / whole, (q[1] - p[1]) / whole];
  dry([[p, d], [q, d]], width, waters);
  const banks = [p, q].map(([x, z]) => ground(x, z)), rise = to50(banks[1] - banks[0]) || 0, higher = Math.max(...banks), lower = Math.min(...banks);
  if (Math.abs(rise) > BANKS_MOST) throw refused('bridge.banks', `one bank is at ${r2(banks[0])} m and the other at ${r2(banks[1])} m; the flights take ${BANKS_MOST} m between them at most`);
  const length = to50(whole), over = a.height ?? (length >= LONG ? HIGH : LOW), need = (2 * over + Math.abs(rise)) / SLOPE + DECK_LEAST;
  if (!(over >= LOW && over <= 4)) throw refused('bridge.height', `the deck is ${LOW} to 4 m over the higher bank, not ${over}`);
  if (length < need) throw refused('bridge.short', `${length} m is too short for a deck ${over} m over the bank with a flight at each end: ${Math.ceil(need * 10) / 10} m at least`);
  if (length > 60) throw refused('bridge.long', `${length} m is too long: 60 m at most`);
  const steps = Math.ceil(whole), along = Array.from({ length: steps + 1 }, (_, i) => [p[0] + (d[0] * whole * i) / steps, p[1] + (d[1] * whole * i) / steps]);
  const hump = Math.max(...along.map(([x, z]) => ground(x, z)));
  if (hump > higher + over - THICK) throw refused('bridge.ground', `the ground between its ends reaches ${r2(hump)} m, over the deck at ${r2(higher + over)} m`);
  const under = waters.filter((w) => along.some((x) => inside(w.outline, x))), clear = under.length ? r2(higher + over - THICK - Math.max(...under.map((w) => w.level))) : null;
  const record = bridgeRecord({ length, width, over, rise });
  const boat = clear === null ? '' : clear >= BOAT ? `; ${clear} m clear over the water, a boat passes under it` : `; ${clear} m clear over the water, too low for a boat, which needs ${BOAT} (--height ${Math.ceil((over + BOAT - clear) * 10) / 10})`;
  return { record, length, width, at: [r2((p[0] + q[0]) / 2), Math.round(lower * 1000) / 1000, r2((p[1] + q[1]) / 2)], yaw: Math.atan2(d[0], d[1]), says: `a bridge ${length} m long and ${width} m wide, its deck ${over} m over the ${rise ? 'higher ' : ''}bank${boat}` };
}
