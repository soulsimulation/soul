// A room's ways through, for furnish (#3728, today's lane SEALED check in `tools/god-skill/lib/furnish.mjs`): every
// doorway and stair end on a room's floor, and every standing piece's approach, stay reachable from each other, and a
// new piece's own approach is reached from a doorway. A piece whose pose cuts them apart tries its next pose or is
// dropped. The rule is today's (`packages/generators/src/clearance.ts`): a body needs 0.43 m from a wall and 0.50 m
// from a piece of furniture. Here on a 0.1 m grid of the room's outline in the building's frame, mm; boxes are
// axis-aligned [x0, z0, x1, z1].

const CELL = 100, WALL = 430, PIECE = 500, REACH = 1200, BODY = 340, MOST = 0.85;
/** mm: a doorway is open in the world while a body, 280 mm and 60 mm clear round it, gets straight in through it to so far past the
 *  wall's face: that 340 and 150 more (the engine's `sim::ground`: HUMAN_RADIUS, MARGIN, PASSAGE_REACH). A piece nearer than
 *  that across the whole of it shuts it (`link-no-room`), though a body could still squeeze by. */
export const WAY_IN = 490;
/** mm: nobody stops so near a doorway's end (the engine's `sim::spots`: CLEAR, 700, and a cell of this grid): a walk to a room with no
 *  floor farther off than that ends in the next room. */
export const STOP_OFF = 750;

const inside = (poly, x, z) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const toSegment = ([x, z], [ax, az], [bx, bz]) => {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0;
  return Math.hypot(x - (ax + t * dx), z - (az + t * dz));
};
const toBox = ([x, z], b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));

/**
 * The ways of a room: its `outline` (building frame, mm), its `doors` ([{ c: [x, z], width }] on its level, those on
 * its walls kept) and stair `ends` ([x, z] inside it). `ok(pieces, box)` says whether `box` keeps every way `pieces`
 * (boxes standing there, each reached at its `fronts` point when known) leave, with its own approach (`front`) reached
 * from a doorway: { ok } or { ok: false, why }.
 */
export function waysOf(outline, doors, ends) {
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / CELL), nz = Math.ceil((Math.max(...zs) - z0) / CELL);
  const edges = outline.map((p, i) => [p, outline[(i + 1) % outline.length]]);
  const mine = doors.filter((d) => edges.some(([a, b]) => toSegment(d.c, a, b) < 300));
  const centre = (i, j) => [x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL];
  // The cells a body can stand in, the room's walls alone: inside, clear of a wall unless in a doorway's gap.
  const base = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const c = centre(i, j);
    if (!inside(outline, c[0], c[1])) continue;
    const gap = mine.some((d) => Math.hypot(c[0] - d.c[0], c[1] - d.c[1]) < d.width / 2 + 100);
    if (!gap && edges.some(([a, b]) => toSegment(c, a, b) < WALL)) continue;
    base[j * nx + i] = 1;
  }
  const grid = (boxes) => {
    const g = base.slice();
    for (const b of boxes) {
      const i0 = Math.max(0, Math.floor((b[0] - PIECE - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b[2] + PIECE - x0) / CELL));
      const j0 = Math.max(0, Math.floor((b[1] - PIECE - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((b[3] + PIECE - z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (g[j * nx + i] && toBox(centre(i, j), b) < PIECE) g[j * nx + i] = 0;
    }
    return g;
  };
  const labels = (g) => {
    const l = new Int32Array(nx * nz).fill(-1);
    let n = 0;
    for (let k = 0; k < g.length; k++) {
      if (!g[k] || l[k] >= 0) continue;
      const todo = [k];
      l[k] = n;
      while (todo.length) {
        const q = todo.pop(), i = q % nx, j = (q - i) / nx;
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
          if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
          const m = b * nx + a;
          if (g[m] && l[m] < 0) { l[m] = n; todo.push(m); }
        }
      }
      n++;
    }
    return l;
  };
  // The free cell nearest a point within reach (a doorway, a stair end, the side of a piece), or -1.
  const near = (g, test) => {
    let best = -1, d = REACH;
    for (let k = 0; k < g.length; k++) {
      if (!g[k]) continue;
      const e = test(centre(k % nx, Math.floor(k / nx)));
      if (e < d) { d = e; best = k; }
    }
    return best;
  };
  // A piece is reached at its approach: the free spot nearest its front (today's `approachKeys`), else nearest it.
  const at = (p) => (c) => Math.hypot(c[0] - p[0], c[1] - p[1]);
  const approach = (g, b, front) => near(g, front ? at(front) : (c) => toBox(c, b));
  const keysOf = (g, pieces, fronts) => [...mine.map((d) => near(g, at(d.c))), ...ends.map((p) => near(g, at(p))), ...pieces.map((b, i) => approach(g, b, fronts[i]))];
  const pairs = (l, keys) => {
    let n = 0;
    for (let a = 0; a < keys.length; a++) for (let b = a + 1; b < keys.length; b++) if (keys[a] >= 0 && keys[b] >= 0 && l[keys[a]] === l[keys[b]]) n++;
    return n;
  };
  return {
    doors: mine.length,
    ok(pieces, box, fronts = [], front = null) {
      if (!mine.length) return { ok: true };
      const was = grid(pieces), now = grid([...pieces, box]);
      const before = pairs(labels(was), keysOf(was, pieces, fronts));
      const ln = labels(now), keys = keysOf(now, pieces, fronts);
      if (pairs(ln, keys) < before) return { ok: false, why: 'would cut the way to its doors or another piece' };
      const own = approach(now, box, front), doorKeys = keys.slice(0, mine.length).filter((k) => k >= 0);
      if (own < 0 || !doorKeys.some((k) => ln[k] === ln[own])) return { ok: false, why: 'no way to it from the doors' };
      return { ok: true };
    },
  };
}

/** The straight ways in through the doorway `d` (`{ c, a, width }`) of the room `outline`, each the points a body's middle passes, side by side. */
function waysIn(outline, d) {
  const n = [Math.sin(d.a), Math.cos(d.a)], from = [1, -1].flatMap((k) => { for (let t = 0; t <= 300; t += 10) if (inside(outline, d.c[0] + n[0] * k * t, d.c[1] + n[1] * k * t)) return [[k, t]]; return []; }).sort((p, q) => p[1] - q[1])[0];
  if (!from) return [];
  const [k, t] = from, t0 = Math.max(0, t - 10), side = Math.max(0, d.width / 2 - BODY), out = [];
  for (let s = -side; s <= side; s += Math.max(20, Math.min(50, side))) out.push(Array.from({ length: 11 }, (_, i) => { const t = (t0 + (WAY_IN * i) / 10) * k; return [d.c[0] + n[0] * t + n[1] * s, d.c[1] + n[1] * t - n[0] * s]; }));
  return out;
}
/** Whether `box` leaves each doorway open that the `pieces` leave open: a straight way in that meets nothing. */
export function doorsOpen(outline, doors, pieces, box) {
  return doors.every((d) => { const clear = waysIn(outline, d).filter((way) => way.every((p) => pieces.every((b) => toBox(p, b) >= BODY))); return !clear.length || clear.some((way) => way.every((p) => toBox(p, box) >= BODY)); });
}

/**
 * Whether a body still gets everywhere in a room, asked of what is really there (soulsimulation/soulsimulation#11650): `waysOf` knows the
 * outline alone, and finds a way through a flight of stairs or over the open well. `closed(point)` says where nobody walks. A
 * piece at `box` is all right when every door and stair end that was joined to the others stays so, the spots the pieces are used
 * from (`spots`) are reached, no more than a corner of the free floor is shut off, every doorway stays open ([`doorsOpen`]), and a
 * place is left where a walk to the room may end ([`STOP_OFF`]).
 */
export function roamOf(outline, doors, ends, closed) {
  // a narrow landing is asked again with closer spots, then with a slimmer body: else the room looked cut in two before anything stood in it
  let last; for (const [body, cell] of [[BODY, CELL], [BODY, CELL / 2], [300, CELL / 2]]) { last = roamWith(outline, doors, ends, closed, body, cell); if (last.whole) break; }
  return last;
}
function roamWith(outline, doors, ends, closed, BODY, CELL) {
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), nx = Math.ceil((Math.max(...xs) - x0) / CELL), nz = Math.ceil((Math.max(...zs) - z0) / CELL);
  const edges = outline.map((p, i) => [p, outline[(i + 1) % outline.length]]), mine = doors.filter((d) => edges.some(([a, b]) => toSegment(d.c, a, b) < 300)), keys = [...mine.map((d) => d.c), ...ends];
  const centre = (k) => [x0 + ((k % nx) + 0.5) * CELL, z0 + (Math.floor(k / nx) + 0.5) * CELL], base = new Uint8Array(nx * nz);
  for (let k = 0; k < base.length; k++) { const c = centre(k); if (inside(outline, c[0], c[1]) && (mine.some((d) => Math.hypot(c[0] - d.c[0], c[1] - d.c[1]) < d.width / 2 - 50) || edges.every(([a, b]) => toSegment(c, a, b) >= BODY)) && !closed(c, BODY)) base[k] = 1; }
  const ends_ = mine.flatMap((d) => { const way = waysIn(outline, { ...d, width: 0 })[0]; return way ? [way[7], way.at(-1)] : []; }), stop = new Uint8Array(nx * nz);
  for (let k = 0; k < stop.length; k++) if (base[k]) { const c = centre(k); if (edges.every(([a, b]) => toSegment(c, a, b) >= BODY) && [...ends_, ...ends].every((p) => Math.hypot(c[0] - p[0], c[1] - p[1]) >= STOP_OFF)) stop[k] = 1; }
  const less = (g, b) => {
    const out = g.slice();
    for (let j = Math.max(0, Math.floor((b[1] - BODY - z0) / CELL)); j <= Math.min(nz - 1, (b[3] + BODY - z0) / CELL); j++) for (let i = Math.max(0, Math.floor((b[0] - BODY - x0) / CELL)); i <= Math.min(nx - 1, (b[2] + BODY - x0) / CELL); i++) if (out[j * nx + i] && toBox(centre(j * nx + i), b) < BODY) out[j * nx + i] = 0;
    return out;
  };
  /** The pieces of the free floor by number, how large each is, and the one each key is at (-1: none within reach). */
  const parts = (g) => {
    const l = new Int32Array(g.length).fill(-1), sizes = [];
    for (let k = 0; k < g.length; k++) if (g[k] && l[k] < 0) { const todo = [k]; l[k] = sizes.length; let n = 0; while (todo.length) { const q = todo.pop(), i = q % nx; n++; for (const m of [i ? q - 1 : -1, i < nx - 1 ? q + 1 : -1, q - nx, q + nx]) if (g[m] && l[m] < 0) { l[m] = sizes.length; todo.push(m); } } sizes.push(n); }
    const of = (p, reach) => { let best = -1, d = reach; for (let k = 0; k < g.length; k++) if (g[k]) { const c = centre(k), e = Math.hypot(c[0] - p[0], c[1] - p[1]); if (e < d) { d = e; best = l[k]; } } return best; };
    return { sizes, l, all: sizes.reduce((s, n) => s + n, 0), of, at: keys.map((p) => of(p, 700)) };
  };
  /** Whether a walk that comes in may end somewhere: the world grows a piece square, its corners too. */
  const ending = (q, list) => q.l.some((v, k) => stop[k] && q.at.includes(v) && v >= 0 && list.every((b) => { const c = centre(k); return Math.max(b[0] - c[0], c[0] - b[2], b[1] - c[1], c[1] - b[3]) >= BODY; }));
  const share = (q) => { const at = new Set(q.at.filter((v) => v >= 0)); return q.all ? [...at].reduce((s, v) => s + q.sizes[v], 0) / q.all : 0; };
  let stands = base, was = parts(base), many = 0;
  return {
    whole: !keys.length || share(was) >= MOST,
    ok(pieces, box, spots = []) {
      if (!keys.length) return true;
      if (!doorsOpen(outline, mine, pieces, box)) return false;
      if (pieces.length !== many) { many = pieces.length; stands = pieces.reduce(less, base); was = parts(stands); }
      const now = parts(less(stands, box));
      if (ending(was, pieces) && !ending(now, [...pieces, box])) return false;
      return was.at.every((v, i) => v < 0 || (now.at[i] >= 0 && was.at.every((u, j) => u !== v || now.at[j] === now.at[i]))) && share(now) >= Math.min(MOST, share(was)) && spots.every((list) => list.some((p) => now.at.includes(now.of(p, 250))));
    },
  };
}
