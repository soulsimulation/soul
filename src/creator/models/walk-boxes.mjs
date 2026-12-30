// What of a model is in a walker's way, as a record's walk boxes (`geometry.solids_mm`): so that one walks under an awning,
// through an arch and into a house, and not round one closed box as large as the whole.
//
// The model is laid on a grid in plan. In a cell stands what reaches into a body's height; what hangs above it is in nobody's way,
// and what is lower than a step is a floor's to say, not a box's: a low one shuts a door on the least slope. Where not even a small
// body gets to, all counts as solid. Then few boxes, some turned, take it all in. Steps to a level one gets up onto are no boxes (steps.mjs).

import { levelsOf, levelsOn } from './steps.mjs';

/** mm: the world's own measures of a walker (`sim::ground`: BODY_LOW, BODY_HIGH), and half the width the smallest one needs (its 200 and MARGIN). */
const LOW = 220, HIGH = 1_800, HALF = 260;
/** The least side of a cell, the most cells along a side, the most boxes (a kind holds 64, and more may be joined to it by hand). */
const CELL = 40, CELLS = 160;
export const MOST = 48;
/** The coarsest cell a door and a passage still show in. */
const COARSE = 160;
/** A small thing that fills so much of its box in plan stays one box: a round table, a barrel. No gap fits into what is left. */
const SMALL = 1_500, FULL = 0.75;
/** Two surfaces over one another with less than this between are one. */
const BETWEEN = 250;
/** Tops of a wall this near one another are one height; of a floor much nearer, or its steps would be one edge too high to climb. */
const STEP = 300, EVEN = 80;
/** The highest one is taken to stand on, rather than to walk round. */
const STOOD = 1_350;
/** A box may miss this much of a plinth's rim. */
const RIM = 130;
const TURNS = [0, 15, 30, 45, 60, 75];
/** How many times a triangle may meet a cell: large triangles over one another by the thousand are told more coarsely, not for minutes. */
const MEETS = 2_000_000;

/**
 * `corners`: nine numbers a triangle, mm, in the thing's own frame (x and z from its middle, y from its base); `[w, h, d]`: its
 * size. The rows `[cx, cz, hx, hz, yaw_mdeg, y0, y1]`, whole mm. What is too fine for so many boxes is told more coarsely; where that is
 * not enough the largest boxes stay and the smallest are left out: better a twig one walks through than a door that is shut.
 */
export const walkBoxes = (corners, size) => walked(corners, size).solids;
/** `solids`, the walk boxes, and `levels`, what one gets up onto (steps.mjs, `levelsOn`), whose steps are in none of these boxes. */
export function walked(corners, [w, h, d]) {
  const least = (x) => Math.max(5, Math.round(x)), side = Math.max(w, d), up = side > SMALL ? levelsOf(corners, side) : [];
  const box = (from) => [[0, 0, least(w / 2), least(d / 2), 0, Math.max(0, from), Math.max(h, from + 1, 1)]];
  let first = Math.max(CELL, side / CELLS);
  while (meets(corners, w, d, first) > MEETS && first < side) first *= 1.5;
  let was = 0, fine = null;
  for (let cell = first; cell <= Math.max(first, COARSE); cell *= 1.5) {
    const plan = planOf(corners, w, d, cell, up), { levels } = plan;
    if (side <= SMALL && plan.full > FULL) return { solids: box(0), levels };
    const rows = covered(plan, true, MOST / 2) ?? covered(plan, false, MOST), open = plan.openly();
    // Coarser cells are no gain where they shut a door.
    if (open < was * 0.95) break;
    if (rows) return { solids: rows.length ? rows : box(Math.min(plan.over, h - 1)), levels }; // nothing in the way: what hangs, or the low thing it is
    fine ??= plan;
    was = Math.max(was, open);
  }
  return { solids: covered(fine, false, MOST, true), levels: fine.levels };
}

/** The cells: `runs` in a body's way (`y0`, `y1`, and `box`, how much of the cell it takes), `shut`, the cells nobody gets to, and how high what hangs `over` a body begins, 0 for none. */
function planOf(corners, w, d, cell, up) {
  const rim = Math.ceil(HALF / cell) + 2, nx = Math.ceil(w / cell) + 2 * rim, nz = Math.ceil(d / cell) + 2 * rim, x0 = -w / 2 - rim * cell, z0 = -d / 2 - rim * cell;
  // What stands in a cell: runs `[y0, y1, how wide what of it is in a body's way]`, never two that touch.
  const found = new Map(), low = (pts, k) => pts.reduce((m, p) => (p[k] < m ? p[k] : m), Infinity), high = (pts, k) => pts.reduce((m, p) => (p[k] > m ? p[k] : m), -Infinity);
  // The first and the last cell a shape meets, and whether it lies in one alone; what is outside the grid meets none.
  const cells = (pts, k, o, n) => {
    const a = Math.floor((low(pts, k) + 1e-3 - o) / cell), b = Math.max(a, Math.floor((high(pts, k) - 1e-3 - o) / cell));
    return [Math.max(a, 0), Math.min(b, n - 1), a === b];
  };
  for (let t = 0; t < corners.length; t += 9) {
    const tri = [0, 3, 6].map((o) => [corners[t + o], corners[t + o + 1], corners[t + o + 2]]), [i0, i1, one] = cells(tri, 0, x0, nx);
    for (let i = i0; i <= i1; i++) {
      const strip = one ? tri : cut(cut(tri, 0, x0 + i * cell, 1), 0, x0 + (i + 1) * cell, -1);
      if (!strip.length) continue;
      const [j0, j1, single] = cells(strip, 2, z0, nz);
      for (let j = j0; j <= j1; j++) {
        const part = single ? strip : cut(cut(strip, 2, z0 + j * cell, 1), 2, z0 + (j + 1) * cell, -1);
        if (part.length) stands(found, i * nz + j, low(part, 1), high(part, 1), [low(part, 0), high(part, 0), low(part, 2), high(part, 2)]);
      }
    }
  }
  const n = nx * nz, y0 = new Float32Array(n), y1 = new Float32Array(n), box = new Float32Array(n * 4);
  let over = Infinity;
  for (const [at, runs] of found) {
    const tall = runs.filter((r) => r[2]).sort((a, b) => a[0] - b[0])[0]; // the lowest: a lamp over a table is not part of its top
    if (tall) {
      [y0[at], y1[at]] = tall;
      box.set(tall[2], at * 4);
    } else over = Math.min(over, ...runs.filter((r) => r[0] >= HIGH).map((r) => r[0]));
  }
  // Where the middle of a small body can be, walked to from outside, with only what `counts` in its way; what it
  // touches there is open, and the rest is `shut`. For one who stands on a plinth that is the inside of the walls upon it.
  const near = Math.ceil(HALF / cell) + 1, mid = (i, j) => [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell], known = new Map();
  const round = (i, j, f) => {
    for (let a = Math.max(0, i - near); a <= Math.min(nx - 1, i + near); a++) for (let b = Math.max(0, j - near); b <= Math.min(nz - 1, j + near); b++) f(a * nz + b, ...mid(a, b));
  };
  const shut = (name, counts) => {
    if (known.has(name)) return known.get(name);
    const no = new Uint8Array(n), open = new Uint8Array(n), been = new Uint8Array(n), way = [0], stands = y1.map((y, at) => (y && counts(at) ? 1 : 0));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const at = i * nz + j;
        // One inside others, taller or not, adds nothing.
        if (!stands[at] || (i && j && i < nx - 1 && j < nz - 1 && stands[at - 1] && stands[at + 1] && stands[at - nz] && stands[at + nz] && (no[at] = 1))) continue;
        const [a, b, c, e] = box.subarray(at * 4, at * 4 + 4);
        round(i, j, (o, x, z) => { if (Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - e)) < HALF) no[o] = 1; });
      }
    }
    been[0] = 1;
    while (way.length) {
      const at = way.pop(), i = Math.floor(at / nz), j = at % nz, [x, z] = mid(i, j);
      let edge = false;
      for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
        const o = a * nz + b;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        if (no[o]) edge = true;
        if (been[o] || no[o]) continue;
        been[o] = 1;
        way.push(o);
      }
      open[at] = 1;
      if (edge) round(i, j, (o, p, q) => { if (Math.hypot(p - x, q - z) <= HALF) open[o] = 1; });
    }
    known.set(name, open.map((x, at) => (x || stands[at] ? 0 : 1)));
    return known.get(name);
  };
  // Low and wide enough for a body to stand on: a plinth, its steps, a table. All else is wall, however low some bit of it is.
  const floor = new Uint8Array(n);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const y = y1[i * nz + j], under = [];
      if (!y || y > STOOD) continue;
      let even = true;
      const [x, z] = mid(i, j);
      round(i, j, (o, p, q) => { if (even && Math.hypot(p - x, q - z) <= HALF) even = y1[o] > 0 && Math.abs(y1[o] - y) <= STEP, under.push(o); });
      if (even) for (const o of under) floor[o] = 1;
    }
  }
  // What is no higher above a floor beside it than a step is floor too: a threshold, a gap between boards, a rim.
  const tread = new Float32Array(n);
  floor.forEach((is, at) => { if (is) round(Math.floor(at / nz), at % nz, (o) => { tread[o] = Math.max(tread[o], y1[at]); }); });
  tread.forEach((y, at) => { if (y && y1[at] && y1[at] <= y + LOW) floor[at] = 1; });
  // Steps that lead up to a level are a stair, no boxes.
  const levels = levelsOn({ nx, nz, x0, z0, cell, y1 }, up);
  if (levels.length) for (let o = 0; o < n; o++) if (y1[o] && levels.some((l) => l.takes(o))) y0[o] = y1[o] = floor[o] = 0;
  const all = () => shut('all', () => true), walls = () => shut('walls', (at) => !floor[at]);
  const full = y1.reduce((c, y, at) => c + (y || all()[at] ? 1 : 0), 0) * cell * cell / (w * d);
  // How much ground within the model's own box one can be on, its plinth too, m2.
  const openly = () => {
    let c = 0;
    for (let i = rim; i < nx - rim; i++) for (let j = rim; j < nz - rim; j++) if (!walls()[i * nz + j] && !(y1[i * nz + j] && !floor[i * nz + j])) c++;
    return c * (cell / 1000) ** 2;
  };
  return { nx, nz, x0, z0, cell, y0, y1, box, floor, levels, shut, all, walls, openly, full, over: over < Infinity ? Math.round(over) : 0 };
}
/** How often the triangles meet cells of this size, about: by how much of the box's ground each covers, and its outline. */
function meets(corners, w, d, cell) {
  const within = (x, half) => Math.min(Math.max(x, -half), half);
  let c = 0;
  for (let t = 0; t < corners.length; t += 9) {
    const [ax, bx, cx] = [0, 3, 6].map((k) => within(corners[t + k], w / 2)), [az, bz, cz] = [2, 5, 8].map((k) => within(corners[t + k], d / 2));
    c += 1 + Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2 / cell ** 2 + (Math.hypot(bx - ax, bz - az) + Math.hypot(cx - bx, cz - bz) + Math.hypot(ax - cx, az - cz)) / cell;
  }
  return c;
}
/** One more piece in a cell, from `a` up to `b`: joined with every run it comes near. How wide a run is, is told by what of it is in the way, not by the floor a wall stands on nor by the beam it carries. */
function stands(found, at, a, b, wide) {
  const runs = found.get(at), both = (x, y) => (x && y ? [Math.min(x[0], y[0]), Math.max(x[1], y[1]), Math.min(x[2], y[2]), Math.max(x[3], y[3])] : x ?? y);
  let mine = [a, b, b > LOW && a < HIGH ? wide : null];
  if (!runs) return void found.set(at, [mine]);
  for (let k = runs.length - 1; k >= 0; k--) {
    const r = runs[k];
    if (r[0] > mine[1] + BETWEEN || mine[0] > r[1] + BETWEEN) continue;
    mine = [Math.min(r[0], mine[0]), Math.max(r[1], mine[1]), both(r[2], mine[2])];
    runs.splice(k, 1);
    k = Math.min(k, runs.length); // it may reach others now
  }
  runs.push(mine);
}
/** The part of the flat shape `pts` on one side (`sign`) of `at` along `k`. */
function cut(pts, k, at, sign) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], p = (a[k] - at) * sign, q = (b[k] - at) * sign;
    if (p >= 0) out.push(a);
    if (p * q < 0) out.push(a.map((x, c) => x + (b[c] - x) * p / (p - q)));
  }
  return out;
}

/** The boxes, `exact`ly those of each height for itself, or all walls together and only floors apart; null if they are more than `most`, or with `part` the largest of them. */
function covered(plan, exact, most, part = false) {
  const { nx, nz, y0, y1, floor } = plan, n = nx * nz, rows = [], groups = new Map(), level = new Map();
  let base = -Infinity;
  for (const y of [...new Set(y1.filter((y, o) => y && floor[o]))].sort((a, b) => a - b)) level.set(y, base = y - base > EVEN ? y : base);
  for (let o = 0; o < n; o++) {
    if (!y1[o]) continue;
    const k = floor[o] ? `floor ${level.get(y1[o])}` : exact ? Math.round(Math.min(y1[o], HIGH) / STEP) : 'wall';
    groups.has(k) ? groups.get(k).push(o) : groups.set(k, [o]);
  }
  for (const [k, cells] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const mine = new Uint8Array(n), left = new Uint8Array(n);
    let top = 0, least = Infinity;
    const edge = !exact && floor[cells[0]] ? Math.max(1, Math.floor(RIM / plan.cell)) : 1;
    for (const o of cells) mine[o] = left[o] = 1, top = Math.max(top, y1[o]), least = Math.min(least, y1[o]);
    // A low one runs on under what is taller, and a plinth under any wall, where nobody gets through either: it is one box, not cut out
    // round every wall on it.
    // And a wall takes in the bit of plinth inside it.
    const all = plan.all(), here = k === 'wall' ? plan.walls() : plan.shut(least, (o) => y1[o] >= least), may = mine.map((x, o) => (x || all[o] || here[o] || y1[o] > top || (floor[cells[0]] && y1[o] && !floor[o]) ? 1 : 0));
    const known = TURNS.map(() => null);
    for (let still = cells.length; still > 0;) {
      const best = largest(plan, may, left, known);
      if (rows.length >= most) return part ? rows : null;
      if (!best) break;
      const c = Math.cos(best.turn), s = Math.sin(best.turn), took = [];
      for (let o = 0; o < n; o++) {
        const x = plan.x0 + (Math.floor(o / nz) + 0.5) * plan.cell, z = plan.z0 + (o % nz + 0.5) * plan.cell, u = x * c - z * s, v = x * s + z * c;
        if (u <= best.u0 || u >= best.u1 || v <= best.v0 || v >= best.v1) continue;
        if (mine[o]) took.push(o);
        // The cells round it are taken too: at an uneven edge nobody gets through what is left between two boxes.
        for (let a = -edge; a <= edge; a++) for (let b = -edge; b <= edge; b++) if (left[o + a * nz + b]) still--, left[o + a * nz + b] = 0;
      }
      if (!took.length) break;
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], grow = (i, a, b) => ([lo[i], hi[i]] = [Math.min(lo[i], a), Math.max(hi[i], b)]);
      for (const o of took) {
        const [a, b, e, f] = plan.box.subarray(o * 4, o * 4 + 4), x = (a + b) / 2, z = (e + f) / 2, hx = (b - a) / 2, hz = (f - e) / 2, ru = hx * Math.abs(c) + hz * Math.abs(s), rv = hx * Math.abs(s) + hz * Math.abs(c);
        grow(0, x * c - z * s - ru, x * c - z * s + ru);
        grow(1, x * s + z * c - rv, x * s + z * c + rv);
        grow(2, y0[o] < LOW ? 0 : y0[o], y1[o]);
      }
      const u = (lo[0] + hi[0]) / 2, v = (lo[1] + hi[1]) / 2, half = (i) => Math.max(5, Math.round((hi[i] - lo[i]) / 2));
      rows.push([Math.round(u * c + v * s), Math.round(v * c - u * s), half(0), half(1), Math.round(best.turn * 180_000 / Math.PI), Math.round(lo[2]), Math.max(Math.round(hi[2]), Math.round(lo[2]) + 1)]);
    }
  }
  return rows;
}

/**
 * The rectangle within `may` that takes in the most cells still `left`, straight or turned: `{ turn, u0, u1, v0, v1 }` along its own
 * sides. `known`, one for each turn, is kept while only `left` shrinks: the rectangles there are, and the most one of them took in the last
 * time. That only shrinks too, so a turn that can't win is not counted again.
 */
function largest(plan, may, left, known) {
  let best = null;
  for (const [k, [turn, m, fromU, fromV, fine, look]] of (plan.turned ??= TURNS.map((deg) => laid(plan, deg * Math.PI / 180))).entries()) {
    const mine = known[k] ??= { most: Infinity, all: rectangles(may, m, look) }, { all } = mine, W = m + 1;
    if (mine.most <= (best?.took ?? 0)) continue;
    const sum = new Int32Array(W * W), worth = (fine / plan.cell) ** 2 * (turn ? 0.85 : 1);
    for (let i = 0; i < m; i++) for (let j = 0, r = 0; j < m; j++) sum[(i + 1) * W + j + 1] = sum[i * W + j + 1] + (r += look[i * m + j] >= 0 ? left[look[i * m + j]] : 0);
    mine.most = 0;
    for (let p = 0; p < all.length; p += 4) {
      const a = all[p] * W, i = all[p + 1] * W, s = all[p + 2], j = all[p + 3], took = (sum[i + j] - sum[a + j] - sum[i + s] + sum[a + s]) * worth;
      if (took > mine.most) mine.most = took;
      if (took > (best?.took ?? 0)) best = { took, at: [all[p], all[p + 1], s, j], sum, W, turn, fine, fromU, fromV };
    }
  }
  if (!best) return null;
  // Without the rows at its ends that take in nothing more.
  let { sum, W, at: [a, i, s, j], turn, fine, fromU, fromV } = best;
  const none = (a, i, s, j) => sum[i * W + j] - sum[a * W + j] - sum[i * W + s] + sum[a * W + s] === 0;
  while (none(a, a + 1, s, j)) a++;
  while (none(i - 1, i, s, j)) i--;
  while (none(a, i, s, s + 1)) s++;
  while (none(a, i, j - 1, j)) j--;
  return { turn, u0: fromU + a * fine, u1: fromU + i * fine, v0: fromV + s * fine, v1: fromV + j * fine };
}
/** The rectangles of allowed places that are part of no larger one, four numbers each: its first row, the one after its last, its first column, the one after its last. */
function rectangles(may, m, look) {
  const tall = new Int32Array(m + 1), from = new Int32Array(m + 2), high = new Int32Array(m + 2);
  let all = new Int32Array(4096), n = 0;
  // How many allowed places end at each, in its row.
  const run = new Int32Array(m * m), longer = (i, s, j) => i < m && run[i * m + j - 1] >= j - s;
  for (let i = 0; i < m; i++) for (let j = 0, r = 0; j < m; j++) run[i * m + j] = r = look[i * m + j] >= 0 && may[look[i * m + j]] ? r + 1 : 0;
  for (let i = 0; i < m; i++) {
    for (let j = 0, top = 0; j <= m; j++) {
      const o = j < m ? look[i * m + j] : -1;
      tall[j] = o >= 0 && may[o] ? tall[j] + 1 : 0;
      let start = j;
      while (top && high[top - 1] >= tall[j]) {
        start = from[--top];
        // One that goes on in the next row is only part of a longer one.
        if (longer(i + 1, start, j)) continue;
        if (n + 4 > all.length) {
          const more = new Int32Array(all.length * 2);
          more.set(all);
          all = more;
        }
        all[n++] = i + 1 - high[top];
        all[n++] = i + 1;
        all[n++] = start;
        all[n++] = j;
      }
      if (tall[j]) {
        from[top] = start;
        high[top++] = tall[j];
      }
    }
  }
  return all.subarray(0, n);
}
/** The grid laid turned over the plan: which cell each of its places falls in, -1 outside. A turned one is twice as fine, so that a thin wall is not lost between its places. */
function laid({ nx, nz, x0, z0, cell }, turn) {
  const fine = turn ? cell / 2 : cell, reach = Math.hypot(nx, nz) / 2 * cell, m = turn ? Math.ceil(2 * reach / fine) : Math.max(nx, nz), [fromU, fromV] = turn ? [-reach, -reach] : [x0, z0], look = new Int32Array(m * m), c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < m; j++) {
      const u = fromU + (i + 0.5) * fine, v = fromV + (j + 0.5) * fine, a = Math.floor((u * c + v * s - x0) / cell), b = Math.floor((v * c - u * s - z0) / cell);
      look[i * m + j] = a >= 0 && b >= 0 && a < nx && b < nz ? a * nz + b : -1;
    }
  }
  return [turn, m, fromU, fromV, fine, look];
}
