// The levels of a model one gets up onto: a plinth, a deck, the floor of a house, and the steps that lead there.
//
// The world stands nobody on a floor less than about a metre deep, so steps are no floors of their own: a flight is one row of the
// record's `geometry.stairs`. And it joins no two floors of one thing, so a level is one floor, the largest rectangle on it, not one
// for every strip of a round deck. Read here are the faces that look up: which of them are steps, and what those lead to.

/** mm. A body steps up 220 (`sim::ground::STEP`); a little over, for a worn edge. */
const RISE = [60, 230];
/** How far one step's edge lies behind the last one's; from there on a step is a floor of its own (`sim::ground::scene::TREAD_DEPTH`). */
const RUN = [150, 1_000];
/** How much a step's or a round deck's edge may curve over the width of a body. */
const CURVE = 150;
/** Half the least width of a flight a body goes up. */
const NARROW = 340;
/** The highest level whose walls are told (walk-boxes.mjs, STOOD), and the highest the world gives a step up to by itself (`assets::tops::STEP_UP_MM`). */
const HIGHEST = 1_350, UNLED = 440;
/** The least level the world measures as one, mm2, and the least side of one somebody stands on. */
const LEAST = 1e6, SIDE = 700;
/** How far a flight may reach onto a round level, so that a floor wider than its first strip begins where it ends. */
const ONTO = [0, 100, 200, 300];
/** What stands less than this over a level is part of it: a rug, a worn board. */
const UPON = 80;
/** Pieces of one height so near one another are one: the boards of a deck. */
const BESIDE = 30, EVEN = 15;
/** So many triangles are looked at for flights; past that none is told: a court of slabs before a deck of fine tiles would take minutes. */
const LOOKS = 20_000_000;
/** So many separate faces are leaves or gravel, no building one goes into. */
const PIECES = 1_500;

/** The faces that look up, those that touch one another as one: `[{ y, area, lo: [x, z], hi: [x, z], tris: [[ax, az, bx, bz, cx, cz]] }]`, from the ground up. */
function faces(corners, side) {
  const weld = Math.max(5, side / 60_000), parent = [], tris = [], corner = new Map();
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (let t = 0; t < corners.length; t += 9) {
    const ay = corners[t + 1], by = corners[t + 4], cy = corners[t + 7], y = (ay + by + cy) / 3;
    if (!(y >= 20 && y <= HIGHEST)) continue;
    const ax = corners[t], az = corners[t + 2], bx = corners[t + 3], bz = corners[t + 5], cx = corners[t + 6], cz = corners[t + 8];
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, ny = uz * vx - ux * vz, len = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx);
    if (!(len > 0) || ny / len < 0.97) continue;
    const mine = tris.push({ y, area: len / 2, at: [ax, az, bx, bz, cx, cz] }) - 1;
    parent.push(mine);
    for (const [x, h, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      const key = Math.round(x / weld) + 65_536 + (Math.round(z / weld) + 65_536) * 2 ** 17 + Math.round(h / weld) * 2 ** 34;
      if (corner.has(key)) parent[root(mine)] = root(corner.get(key));
      else corner.set(key, mine);
    }
  }
  const found = new Map();
  tris.forEach((t, i) => {
    const r = root(i), p = found.get(r) ?? { sum: 0, area: 0, lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], tris: [] };
    p.sum += t.y * t.area;
    p.area += t.area;
    p.tris.push(t.at);
    for (const k of [0, 1]) for (const o of [0, 2, 4]) [p.lo[k], p.hi[k]] = [Math.min(p.lo[k], t.at[o + k]), Math.max(p.hi[k], t.at[o + k])];
    found.set(r, p);
  });
  if (found.size > PIECES) return [];
  const all = [...found.values()].map((p) => ({ ...p, y: p.sum / p.area })).sort((a, b) => a.y - b.y);
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    for (let j = i + 1; j < all.length && all[j].y - p.y <= EVEN; j++) {
      const q = all[j];
      if ([0, 1].some((k) => q.lo[k] > p.hi[k] + BESIDE || p.lo[k] > q.hi[k] + BESIDE)) continue;
      for (const k of [0, 1]) [p.lo[k], p.hi[k]] = [Math.min(p.lo[k], q.lo[k]), Math.max(p.hi[k], q.hi[k])];
      p.y = (p.y * p.area + q.y * q.area) / (p.area + q.area);
      p.area += q.area;
      p.tris = p.tris.concat(q.tris);
      all.splice(j, 1);
      j = i; // it may reach others now
    }
  }
  return all;
}

/** Where along `[c, s]`, on the line `v` beside its middle, the face first lies past `from`; Infinity where it doesn't. */
function begins(p, [c, s], v, from) {
  let first = Infinity;
  for (const t of p.tris) {
    let a = Infinity, b = -Infinity;
    for (const [i, j] of [[0, 2], [2, 4], [4, 0]]) {
      const v1 = t[i + 1] * c - t[i] * s - v, v2 = t[j + 1] * c - t[j] * s - v;
      if (v1 * v2 > 0 || v1 === v2) continue;
      const u1 = t[i] * c + t[i + 1] * s, u2 = t[j] * c + t[j + 1] * s, u = u1 + (u2 - u1) * v1 / (v1 - v2);
      [a, b] = [Math.min(a, u), Math.max(b, u)];
    }
    if (b > from) first = Math.min(first, Math.max(a, from));
  }
  return first;
}

/** How far the face reaches along `[c, s]` and beside it, and how much of that rectangle it fills. */
function along(p, [c, s]) {
  const r = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
  for (const t of p.tris) {
    for (const o of [0, 2, 4]) {
      const u = t[o] * c + t[o + 1] * s, v = t[o + 1] * c - t[o] * s;
      [r.u0, r.u1, r.v0, r.v1] = [Math.min(r.u0, u), Math.max(r.u1, u), Math.min(r.v0, v), Math.max(r.v1, v)];
    }
  }
  return { ...r, full: p.area / ((r.u1 - r.u0) * (r.v1 - r.v0)) };
}

/** The four ways over a step, square to its own sides; none for what is no rectangle. */
function ways(p) {
  const seen = new Map();
  for (const t of p.tris.slice(0, 64)) {
    for (const [i, j] of [[0, 2], [2, 4], [4, 0]]) {
      const quarter = ((Math.atan2(t[j + 1] - t[i + 1], t[j] - t[i]) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
      seen.set(Math.round(quarter * 180 / Math.PI) % 90, quarter);
    }
  }
  const best = [...seen.values()].slice(0, 24).map((a) => [a, along(p, [Math.cos(a), Math.sin(a)]).full]).sort((a, b) => b[1] - a[1])[0];
  return best?.[1] > 0.85 ? [0, 1, 2, 3].map((k) => best[0] + k * Math.PI / 2).map((a) => [Math.cos(a), Math.sin(a)]) : [];
}

/** The flight that begins with the step `first` and leads along `dir`: `{ top, dir, from, to, v0, v1, treads }`, or null. `looks.left`: how many triangles may still be looked at. */
function flightOf(all, first, dir, looks) {
  const r = along(first, dir), f = { dir, from: r.u0, to: r.u0, v0: r.v0, v1: r.v1, treads: [] };
  let top = first, back = r.u1;
  while (f.v1 - f.v0 >= 2 * NARROW) {
    const middle = (f.v0 + f.v1) / 2, ends = [f.to, f.to + RUN[1]].map((u) => [u * dir[0] - middle * dir[1], u * dir[1] + middle * dir[0]]);
    let next = null;
    for (const q of all) {
      if (q.y - top.y < RISE[0] || q.y - top.y > RISE[1]) continue;
      // Not before this step at all.
      if ([0, 1].some((k) => Math.max(ends[0][k], ends[1][k]) < q.lo[k] || Math.min(ends[0][k], ends[1][k]) > q.hi[k])) continue;
      if ((looks.left -= 3 * q.tris.length) < 0) return null;
      // Its edge lies straight before one who comes, as wide as a body: not the corner of something beside the way.
      const edge = [0, 20 - NARROW, NARROW - 20].map((o) => begins(q, dir, middle + o, f.to + 1)), run = edge[0] - f.to;
      if (run >= RUN[0] && run <= RUN[1] && edge[0] <= back + 40 && Math.max(...edge) - Math.min(...edge) < CURVE && !(next?.at <= edge[0])) next = { q, at: edge[0] };
    }
    if (!next) break;
    f.treads.push({ y: top.y, face: top, u0: f.to, u1: next.at });
    const q = along(next.q, dir);
    [top, back, f.to, f.v0, f.v1] = [next.q, q.u1, next.at, Math.max(f.v0, q.v0), Math.min(f.v1, q.v1)];
  }
  return f.treads.length && f.v1 - f.v0 >= 2 * NARROW ? { ...f, top } : null;
}

/**
 * The levels one gets up onto, `[{ y, face, flights }]`: with steps any up to HIGHEST, without them those the world gives a step
 * up to by itself. A stool beside a table is no flight: every step is one a body takes, and lies a step behind the last.
 */
export function levelsOf(corners, side) {
  const all = faces(corners, side), looks = { left: LOOKS };
  let flights = [];
  for (const first of all) {
    if (first.y < RISE[0] || first.y > RISE[1]) continue;
    for (const dir of ways(first)) flights.push(flightOf(all, first, dir, looks));
  }
  if (looks.left < 0) flights = [];
  const to = (face) => flights.filter((f) => f?.top === face), steps = new Set(flights.flatMap((f) => (f?.treads ?? []).map((t) => t.face)));
  return all.filter((p) => p.area >= LEAST && !steps.has(p) && (p.y <= UNLED || to(p).length) && Math.min(p.hi[0] - p.lo[0], p.hi[1] - p.lo[1]) >= SIDE)
    .sort((a, b) => b.area - a.area).slice(0, 12).map((face) => ({ y: Math.round(face.y), face, flights: to(face).sort((a, b) => b.v1 - b.v0 - a.v1 + a.v0) }));
}

/** Whether the point lies in the triangle. */
const within = (t, x, z) => {
  const side = (i, j) => (t[j] - t[i]) * (z - t[i + 1]) - (t[j + 1] - t[i + 1]) * (x - t[i]), a = side(0, 2), b = side(2, 4), c = side(4, 0);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
};

/** The `levels` on the plan of walk-boxes.mjs, those somebody can stand on. */
export function levelsOn(plan, levels) {
  const { nx, nz, x0, z0, cell, y1 } = plan, on = levels.map(({ y, face }) => {
    const cells = new Uint8Array(nx * nz), first = (v, o, n) => Math.min(Math.max(Math.floor((v - o) / cell), 0), n - 1);
    for (const t of face.tris) {
      const xs = [t[0], t[2], t[4]], zs = [t[1], t[3], t[5]], [i1, j0, j1] = [first(Math.max(...xs), x0, nx), first(Math.min(...zs), z0, nz), first(Math.max(...zs), z0, nz)];
      for (let i = first(Math.min(...xs), x0, nx); i <= i1; i++) {
        for (let j = j0; j <= j1; j++) if (y1[i * nz + j] <= y + UPON && within(t, x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell)) cells[i * nz + j] = 1;
      }
    }
    return cells;
  });
  return levels.map((l, k) => levelOn(plan, l, on[k], (o) => levels.some((other, i) => other.y > l.y && on[i][o]))).filter(Boolean);
}

/**
 * One of them, or null: `row`, its floor, the largest rectangle on it that its widest flight comes up to; `stairs`, the flights that do;
 * `lo` and `hi`, the whole of its face; `takes(o)`: whether cell `o` is one of those flights', and so in nobody's way, for on a flight with boxes nobody walks;
 * `boxes`, its steps as boxes, for a world that measured no level there. `on`: the cells its face lies open in; `higher(o)`: another level lies there.
 */
function levelOn({ nx, nz, x0, z0, cell, y1 }, { y, face, flights }, on, higher) {
  // What stands on it, a wall or a table, may lie within its floor: there a box stops one. Another level may not.
  const may = on.map((x, o) => (x || (y1[o] > y + UPON && !higher(o)) ? 1 : 0)), spot = ([c, s], u, v) => [u * c - v * s, u * s + v * c];
  let best = null;
  for (const more of flights.length ? ONTO : [0]) {
    const f = flights[0], [x, z] = f ? spot(f.dir, f.to + more + 1.5 * cell, (f.v0 + f.v1) / 2) : [], rect = widest(nx, nz, on, may, f && [Math.floor((x - x0) / cell), Math.floor((z - z0) / cell)]), worth = (rect?.took ?? 0) * (1 - more / 1000);
    if (worth > (best?.worth ?? 0)) best = { ...rect, worth };
  }
  if (!best) return null;
  // To the face's own edge where the rectangle reaches it: a cell is only ever partly on it.
  const { i0, i1, j0, j1 } = best, near = (v, edge) => (Math.abs(v - edge) <= cell ? edge : v), sides = [[near(x0 + i0 * cell, face.lo[0]), near(x0 + i1 * cell, face.hi[0])], [near(z0 + j0 * cell, face.lo[1]), near(z0 + j1 * cell, face.hi[1])]];
  if (sides.some(([a, b]) => b - a < SIDE)) return null;
  const at = sides.map(([a, b]) => Math.round((a + b) / 2)), half = sides.map(([a, b]) => Math.floor((b - a) / 2 + 0.01));
  // Each flight ends where it comes onto that floor; one that doesn't is no way up.
  const reach = flights.flatMap((f) => {
    const upon = [0, 50, 100, 150, 200, 250, 300, 350].find((more) => spot(f.dir, f.to + more + 10, (f.v0 + f.v1) / 2).every((x, k) => x > sides[k][0] && x < sides[k][1]));
    return upon === undefined ? [] : [{ ...f, to: f.to + upon }];
  }), whole = (p) => p.map((x) => Math.round(x) + 0); // never -0
  const step = ({ dir, v0, v1 }, t) => [...whole(spot(dir, (t.u0 + t.u1) / 2, (v0 + v1) / 2)), Math.round((t.u1 - t.u0) / 2), Math.round((v1 - v0) / 2), Math.round((180_000 - Math.atan2(dir[1], dir[0]) * 180_000 / Math.PI) % 180_000), 0, Math.round(t.y)];
  return {
    row: { top_mm: y, size_mm: half.map((h) => 2 * h), at_mm: at },
    stairs: reach.map(({ dir, from, to, v0, v1 }) => ({ from_mm: whole(spot(dir, from, (v0 + v1) / 2)), to_mm: whole(spot(dir, to, (v0 + v1) / 2)), bottom_mm: 0, top_mm: y, width_mm: Math.floor(v1 - v0 + 0.01) })),
    lo: face.lo.map(Math.round),
    hi: face.hi.map(Math.round),
    boxes: reach.flatMap((f) => f.treads.map((t) => step(f, t))).filter((b) => b[6] > 220),
    takes: (o) => {
      const x = x0 + (Math.floor(o / nz) + 0.5) * cell, z = z0 + (o % nz + 0.5) * cell;
      return reach.some(({ dir: [c, s], from, to, v0, v1, treads }) => {
        const u = x * c + z * s, v = z * c - x * s;
        return u >= from - cell && u <= to + cell && v >= v0 - cell && v <= v1 + cell && y1[o] <= treads.at(-1).y + UPON;
      });
    },
  };
}

/** The rectangle within `may` that takes in the most of `on`, and the cell `hold` if there is one: `{ i0, i1, j0, j1 }`, the ends outside it. */
function widest(nx, nz, on, may, hold) {
  const sum = new Int32Array((nx + 1) * (nz + 1)), W = nz + 1, tall = new Int32Array(W);
  let best = null;
  for (let i = 0; i < nx; i++) {
    const stack = [];
    for (let j = 0, r = 0; j < nz; j++) sum[(i + 1) * W + j + 1] = sum[i * W + j + 1] + (r += on[i * nz + j]);
    for (let j = 0; j <= nz; j++) {
      tall[j] = j < nz && may[i * nz + j] ? tall[j] + 1 : 0;
      let start = j;
      while (stack.length && stack.at(-1)[1] >= tall[j]) {
        const [s, t] = stack.pop(), a = i + 1 - t, took = sum[(i + 1) * W + j] - sum[a * W + j] - sum[(i + 1) * W + s] + sum[a * W + s];
        if (took > (best?.took ?? 0) && (!hold || (hold[0] >= a && hold[0] <= i && hold[1] >= s && hold[1] < j))) best = { took, i0: a, i1: i + 1, j0: s, j1: j };
        start = s;
      }
      if (tall[j]) stack.push([start, tall[j]]);
    }
  }
  return best;
}
