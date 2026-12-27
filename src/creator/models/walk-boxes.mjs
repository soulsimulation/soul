// What of a model is in a walker's way, as a record's walk boxes (`geometry.solids_mm`): so that one walks under an awning,
// through an arch and into a house, and not round one closed box as large as the whole.
//
// The model is laid on a grid in plan. In a cell stands what reaches into a body's height; what hangs above it is in nobody's way,
// and what is lower than a step is a floor's to say, not a box's: a low one shuts a door on the least slope. Where not even a small
// body gets to, all counts as solid. Then few boxes, some turned, take it all in.

/** mm: the world's own measures of a walker (`sim::ground`: BODY_LOW, BODY_HIGH), and half the width the smallest one needs (its 200 and MARGIN). */
const LOW = 220, HIGH = 1_800, HALF = 260;
/** The least side of a cell, the most cells along a side, the most boxes (a kind holds 64, and more may be joined to it by hand). */
const CELL = 40, CELLS = 160, MOST = 48;
/** The coarsest cell a door and a passage still show in. */
const COARSE = 160;
/** A small thing that fills so much of its box in plan stays one box: a round table, a barrel. No gap fits into what is left. */
const SMALL = 1_500, FULL = 0.75;
/** Two surfaces over one another with less than this between are one. */
const BETWEEN = 250;
const TURNS = [0, 15, 30, 45, 60, 75];

/**
 * `corners`: nine numbers a triangle, mm, in the thing's own frame (x and z from its middle, y from its base); `[w, h, d]`: its
 * size. The rows `[cx, cz, hx, hz, yaw_mdeg, y0, y1]`, whole mm. What is too fine for so many boxes is told more coarsely; where that is
 * not enough the largest boxes stay and the smallest are left out: better a twig one walks through than a door that is shut.
 */
export function walkBoxes(corners, [w, h, d]) {
  const box = (from) => [[0, 0, Math.round(w / 2), Math.round(d / 2), 0, from, h]], side = Math.max(w, d), first = Math.max(CELL, side / CELLS);
  for (let cell = first; cell <= Math.max(first, COARSE); cell *= 1.5) {
    const plan = planOf(corners, w, d, cell);
    if (side <= SMALL && plan.full > FULL) return box(0);
    for (const step of [300, Infinity]) {
      const rows = covered(plan, step, step === Infinity ? MOST : MOST / 2);
      if (rows) return rows.length ? rows : box(Math.min(plan.over, h - 1)); // nothing in the way: what hangs, or the low thing it is
    }
  }
  return covered(planOf(corners, w, d, first), Infinity, MOST, true);
}

/** The cells: `runs` in a body's way (`y0`, `y1`, and `box`, how much of the cell it takes), `shut` cells nobody gets to, and how high what hangs `over` a body begins, 0 for none. */
function planOf(corners, w, d, cell) {
  const rim = Math.ceil(HALF / cell) + 2, nx = Math.ceil(w / cell) + 2 * rim, nz = Math.ceil(d / cell) + 2 * rim, x0 = -w / 2 - rim * cell, z0 = -d / 2 - rim * cell;
  const found = new Map();
  for (let t = 0; t < corners.length; t += 9) {
    const tri = [0, 3, 6].map((o) => [corners[t + o], corners[t + o + 1], corners[t + o + 2]]);
    const from = (k, o) => Math.floor((Math.min(tri[0][k], tri[1][k], tri[2][k]) + 1e-3 - o) / cell), to = (k, o) => Math.floor((Math.max(tri[0][k], tri[1][k], tri[2][k]) - 1e-3 - o) / cell);
    const i0 = from(0, x0), i1 = Math.max(i0, to(0, x0)), j0 = from(2, z0), j1 = Math.max(j0, to(2, z0));
    for (let i = i0; i <= i1; i++) {
      const strip = i0 === i1 ? tri : cut(cut(tri, 0, x0 + i * cell, 1), 0, x0 + (i + 1) * cell, -1);
      for (let j = j0; j <= j1 && strip.length; j++) {
        const part = j0 === j1 ? strip : cut(cut(strip, 2, z0 + j * cell, 1), 2, z0 + (j + 1) * cell, -1);
        if (!part.length || i < 0 || j < 0 || i >= nx || j >= nz) continue;
        const span = (k) => part.reduce(([lo, hi], p) => [Math.min(lo, p[k]), Math.max(hi, p[k])], [Infinity, -Infinity]), at = i * nz + j, list = found.get(at) ?? [];
        list.push([...span(1), ...span(0), ...span(2)]);
        found.set(at, list);
      }
    }
  }
  const n = nx * nz, y0 = new Float32Array(n), y1 = new Float32Array(n), box = new Float32Array(n * 4);
  let over = Infinity;
  for (const [at, list] of found) {
    list.sort((a, b) => a[0] - b[0]);
    let run = null;
    const runs = [];
    for (const [a, b, ...wide] of list) {
      // How wide it is, is told by what is in the way: not by the floor a wall stands on, nor by the beam it carries.
      const over = b > LOW && a < HIGH;
      if (run && a <= run[1] + BETWEEN) {
        const were = run[1] > LOW && run[0] < HIGH;
        if (over && !were) run.splice(2, 4, ...wide);
        else if (over || !were) for (const k of [2, 4]) run[k] = Math.min(run[k], wide[k - 2]), run[k + 1] = Math.max(run[k + 1], wide[k - 1]);
        run[1] = Math.max(run[1], b);
      } else runs.push(run = [a, b, ...wide]);
    }
    const tall = runs.find((r) => r[1] > LOW && r[0] < HIGH); // the lowest: a lamp over a table is not part of its top
    if (tall) {
      [y0[at], y1[at]] = tall;
      box.set(tall.slice(2), at * 4);
    } else over = Math.min(over, ...runs.filter((r) => r[0] >= HIGH).map((r) => r[0]));
  }
  // Where the middle of a small body can be, walked to from outside; what it touches there is open.
  const near = Math.ceil(HALF / cell) + 1, no = new Uint8Array(n), open = new Uint8Array(n), mid = (i, j) => [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell];
  const round = (i, j, f) => {
    for (let a = Math.max(0, i - near); a <= Math.min(nx - 1, i + near); a++) for (let b = Math.max(0, j - near); b <= Math.min(nz - 1, j + near); b++) f(a * nz + b, ...mid(a, b));
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const at = i * nz + j, [a, b, c, e] = box.subarray(at * 4, at * 4 + 4);
      if (y1[at]) round(i, j, (o, x, z) => { if (Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - e)) < HALF) no[o] = 1; });
    }
  }
  const way = [0], been = new Uint8Array(n);
  been[0] = 1;
  while (way.length) {
    const at = way.pop(), i = Math.floor(at / nz), j = at % nz, [x, z] = mid(i, j);
    round(i, j, (o, p, q) => { if (Math.hypot(p - x, q - z) <= HALF) open[o] = 1; });
    for (const [a, b] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      const o = a * nz + b;
      if (a < 0 || b < 0 || a >= nx || b >= nz || been[o] || no[o]) continue;
      been[o] = 1;
      way.push(o);
    }
  }
  const shut = open.map((x, at) => (x || y1[at] ? 0 : 1)), full = y1.reduce((c, y, at) => c + (y || shut[at] ? 1 : 0), 0) * cell * cell / (w * d);
  return { nx, nz, x0, z0, cell, y0, y1, box, shut, full, over: over < Infinity ? Math.round(over) : 0 };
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

/** The boxes, those with tops more than `step` apart from one another each for itself; null if they are more than `most`, or with `part` the largest of them. */
function covered(plan, step, most, part = false) {
  const { nx, nz, y0, y1, shut } = plan, n = nx * nz, rows = [], groups = new Map();
  for (let o = 0; o < n; o++) {
    if (!y1[o]) continue;
    const k = Math.round(Math.min(y1[o], HIGH) / step);
    groups.has(k) ? groups.get(k).push(o) : groups.set(k, [o]);
  }
  for (const [, cells] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const mine = new Uint8Array(n), left = new Uint8Array(n);
    for (const o of cells) mine[o] = left[o] = 1;
    const may = mine.map((x, o) => (x || shut[o] ? 1 : 0));
    for (let still = cells.length; still > 0;) {
      const best = largest(plan, may, left);
      if (rows.length >= most) return part ? rows : null;
      if (!best) break;
      const c = Math.cos(best.turn), s = Math.sin(best.turn), took = [];
      for (let o = 0; o < n; o++) {
        const x = plan.x0 + (Math.floor(o / nz) + 0.5) * plan.cell, z = plan.z0 + (o % nz + 0.5) * plan.cell, u = x * c - z * s, v = x * s + z * c;
        if (u <= best.u0 || u >= best.u1 || v <= best.v0 || v >= best.v1) continue;
        if (mine[o]) took.push(o);
        // The cells round it are taken too: at an uneven edge nobody gets through what is left between two boxes.
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (left[o + a * nz + b]) still--, left[o + a * nz + b] = 0;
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

/** The rectangle within `may` that takes in the most cells still `left`, straight or turned: `{ turn, u0, u1, v0, v1 }` along its own sides. */
function largest(plan, may, left) {
  let best = null;
  for (const [turn, m, fromU, fromV, fine, look] of (plan.turned ??= TURNS.map((deg) => laid(plan, deg * Math.PI / 180)))) {
    const sum = new Int32Array((m + 1) * (m + 1)), tall = new Int32Array(m + 1), W = m + 1;
    for (let i = 0; i < m; i++) for (let j = 0, r = 0; j < m; j++) sum[(i + 1) * W + j + 1] = sum[i * W + j + 1] + (r += look[i * m + j] >= 0 ? left[look[i * m + j]] : 0);
    for (let i = 0; i < m; i++) {
      const stack = [];
      for (let j = 0; j <= m; j++) {
        tall[j] = j < m && look[i * m + j] >= 0 && may[look[i * m + j]] ? tall[j] + 1 : 0;
        let start = j;
        while (stack.length && stack.at(-1)[1] >= tall[j]) {
          const [s, t] = stack.pop(), a = i + 1 - t, took = (sum[(i + 1) * W + j] - sum[a * W + j] - sum[(i + 1) * W + s] + sum[a * W + s]) * (fine / plan.cell) ** 2 * (turn ? 0.85 : 1);
          if (took > 0 && took > (best?.took ?? 0)) best = { took, turn, u0: fromU + a * fine, u1: fromU + (i + 1) * fine, v0: fromV + s * fine, v1: fromV + j * fine };
          start = s;
        }
        if (tall[j]) stack.push([start, tall[j]]);
      }
    }
  }
  return best;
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
