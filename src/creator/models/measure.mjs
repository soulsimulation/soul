// How far a finished model stands from its original: measured on the two shapes themselves, both ways, never taken from the
// tool that reduced it. Points are laid over each surface evenly and always the same way, so the same files give the same numbers.
import { tooMuch } from './problem.mjs';

/**
 * A shape to ask: `nearest(x, y, z)` puts the distance, the triangle and the place on it into `out`. Who only wants to know how far it is
 * may say beyond what distance it doesn't matter (`within`: that is the answer then, with no triangle) and what is near enough (`enough`: the first place as near).
 */
export class Shape {
  constructor({ at, index }) {
    const n = index.length / 3, mid = new Float32Array(n * 3);
    this.at = at;
    this.index = index;
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) mid[t * 3 + k] = (at[index[t * 3] * 3 + k] + at[index[t * 3 + 1] * 3 + k] + at[index[t * 3 + 2] * 3 + k]) / 3;
    }
    const most = Math.max(2 * Math.ceil(n / 2) * 2, 2);
    this.box = new Float32Array(most * 6);
    this.from = new Uint32Array(most);
    this.many = new Uint32Array(most);
    this.next = new Uint32Array(most);
    let nodes = 1;
    const order = this.order, todo = [[0, 0, n]];
    while (todo.length) {
      const [id, lo, hi] = todo.pop(), b = id * 6;
      let a0 = Infinity,
        a1 = Infinity,
        a2 = Infinity,
        b0 = -Infinity,
        b1 = -Infinity,
        b2 = -Infinity,
        c0 = Infinity,
        c1 = Infinity,
        c2 = Infinity,
        d0 = -Infinity,
        d1 = -Infinity,
        d2 = -Infinity;
      for (let i = lo; i < hi; i++) {
        const t = order[i] * 3;
        for (let k = 0; k < 3; k++) {
          const v = index[t + k] * 3, x = at[v], y = at[v + 1], z = at[v + 2];
          if (x < a0) a0 = x;
          if (x > b0) b0 = x;
          if (y < a1) a1 = y;
          if (y > b1) b1 = y;
          if (z < a2) a2 = z;
          if (z > b2) b2 = z;
        }
        const x = mid[t], y = mid[t + 1], z = mid[t + 2];
        if (x < c0) c0 = x;
        if (x > d0) d0 = x;
        if (y < c1) c1 = y;
        if (y > d1) d1 = y;
        if (z < c2) c2 = z;
        if (z > d2) d2 = z;
      }
      this.box.set([a0, a1, a2, b0, b1, b2], b);
      const e = [d0 - c0, d1 - c1, d2 - c2], k = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
      if (hi - lo <= 4 || !(e[k] > 0)) {
        this.from[id] = lo;
        this.many[id] = hi - lo;
        continue;
      }
      const half = (lo + hi) >> 1;
      let l = lo, r = hi - 1;
      while (l < r) {
        const v = mid[order[(l + r) >> 1] * 3 + k];
        let i = l, j = r;
        while (i <= j) {
          while (mid[order[i] * 3 + k] < v) i++;
          while (mid[order[j] * 3 + k] > v) j--;
          if (i <= j) {
            const q = order[i];
            order[i++] = order[j];
            order[j--] = q;
          }
        }
        if (half <= j) r = j;
        else if (half >= i) l = i;
        else break;
      }
      this.next[id] = nodes;
      todo.push([nodes, lo, half], [nodes + 1, half, hi]);
      nodes += 2;
    }
    this.stack = new Uint32Array(256);
    this.far = new Float64Array(256);
    this.out = { d: 0, t: 0, a: 1, b: 0, c: 0 };
    this.looks = 0; // triangles looked at so far, over all questions
  }
  nearest(x, y, z, within = Infinity, enough = -1) {
    const { at, index, order, box, out, stack, far } = this, least = enough > 0 ? enough * enough : -1;
    let best = within * within, n = 1;
    out.t = -1;
    stack[0] = 0;
    far[0] = 0;
    const away = (id) => {
      const o = id * 6,
        p = Math.max(box[o] - x, x - box[o + 3], 0),
        q = Math.max(box[o + 1] - y, y - box[o + 4], 0),
        r = Math.max(box[o + 2] - z, z - box[o + 5], 0);
      return p * p + q * q + r * r;
    };
    while (n) {
      const id = stack[--n];
      if (far[n] >= best) continue;
      if (!this.many[id]) {
        const l = this.next[id], p = away(l), q = away(l + 1), near = p <= q;
        const [first, second, fd, sd] = near ? [l, l + 1, p, q] : [l + 1, l, q, p];
        if (sd < best) {
          stack[n] = second;
          far[n++] = sd;
        }
        if (fd < best) {
          stack[n] = first;
          far[n++] = fd;
        }
        continue;
      }
      this.looks += this.many[id];
      for (let i = this.from[id], e = i + this.many[id]; i < e; i++) {
        const t = order[i] * 3, A = index[t] * 3, B = index[t + 1] * 3, C = index[t + 2] * 3, d = close(x, y, z, at, A, B, C);
        if (d < best) {
          best = d;
          out.t = order[i];
          out.b = BARY[0];
          out.c = BARY[1];
          out.a = 1 - BARY[0] - BARY[1];
        }
      }
      if (best <= least) break;
    }
    out.d = out.t < 0 ? within : Math.sqrt(best);
    return out;
  }
}
const BARY = new Float64Array(2);
/** Square of the distance from a point to a triangle; the place on it into BARY (Ericson, Real-Time Collision Detection, 5.1.5). */
function close(x, y, z, p, A, B, C) {
  const ax = p[A],
    ay = p[A + 1],
    az = p[A + 2],
    bx = p[B] - ax,
    by = p[B + 1] - ay,
    bz = p[B + 2] - az,
    cx = p[C] - ax,
    cy = p[C + 1] - ay,
    cz = p[C + 2] - az,
    px = x - ax,
    py = y - ay,
    pz = z - az;
  let v, w;
  const d1 = bx * px + by * py + bz * pz, d2 = cx * px + cy * py + cz * pz;
  if (d1 <= 0 && d2 <= 0) {
    v = 0;
    w = 0;
  } else {
    const qx = px - bx, qy = py - by, qz = pz - bz, d3 = bx * qx + by * qy + bz * qz, d4 = cx * qx + cy * qy + cz * qz;
    if (d3 >= 0 && d4 <= d3) {
      v = 1;
      w = 0;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        v = d1 === d3 ? 0 : d1 / (d1 - d3);
        w = 0;
      } else {
        const rx = px - cx, ry = py - cy, rz = pz - cz, d5 = bx * rx + by * ry + bz * rz, d6 = cx * rx + cy * ry + cz * rz;
        if (d6 >= 0 && d5 <= d6) {
          v = 0;
          w = 1;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            v = 0;
            w = d2 === d6 ? 0 : d2 / (d2 - d6);
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              w = (d4 - d3) / (d4 - d3 + d5 - d6 || 1);
              v = 1 - w;
            } else {
              const s = va + vb + vc;
              v = vb / s;
              w = vc / s;
            }
          }
        }
      }
    }
  }
  BARY[0] = v;
  BARY[1] = w;
  const ex = px - v * bx - w * cx, ey = py - v * by - w * cy, ez = pz - v * bz - w * cz;
  return ex * ex + ey * ey + ez * ez;
}

/** `n` places spread evenly over the surface: `[triangle, a, b]` each, by the golden steps (no chance in it). With `weight`, a loose part gets as many as if it were that much larger. */
export function spread({ at, index }, n, weight = null) {
  const m = index.length / 3, sum = new Float64Array(m + 1);
  for (let t = 0; t < m; t++) {
    const A = index[t * 3] * 3,
      B = index[t * 3 + 1] * 3,
      C = index[t * 3 + 2] * 3,
      ux = at[B] - at[A],
      uy = at[B + 1] - at[A + 1],
      uz = at[B + 2] - at[A + 2],
      vx = at[C] - at[A],
      vy = at[C + 1] - at[A + 1],
      vz = at[C + 2] - at[A + 2];
    sum[t + 1] = sum[t] + Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2 * (weight ? weight[index[t * 3]] ** 2 : 1);
  }
  const t = new Uint32Array(n), a = new Float32Array(n), b = new Float32Array(n), total = sum[m];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) / n * total;
    while (k < m - 1 && sum[k + 1] < s) k++;
    t[i] = k;
    let u = (0.5 + i * 0.7548776662466927) % 1, v = (0.5 + i * 0.5698402909980532) % 1;
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    a[i] = u;
    b[i] = v;
  }
  return { t, a, b, area: total };
}

/** So many triangles are looked at for one list of points. A shape of slivers that all lie over one another would else take hours. */
const LOOKS = 40_000_000;
/** With fewer points than this nothing is said about a shape: it is refused. */
const LEAST = 2_000;
/**
 * `each(i)` for the numbers under `n`, scattered (never the first part of them only), until `shape` has looked at LOOKS triangles:
 * how many were done. Counted and not timed, so the same files give the same numbers on every computer. `each` ends it with false.
 */
function through(n, shape, each) {
  const from = shape.looks, shared = (a, b) => (b ? shared(b, a % b) : a);
  let step = Math.max(Math.floor(n * 0.618), 1);
  while (shared(step, n) !== 1) step++;
  for (let i = 0, k = 0; i < n; i++, k = (k + step) % n) {
    if (shape.looks - from > LOOKS) {
      if (i < LEAST) throw tooMuch('its triangles that lie over one another', shape.index.length / 3, Math.floor(LOOKS / LEAST));
      return i;
    }
    if (each(k) === false) return i + 1;
  }
  return n;
}

/**
 * `{ most, usual, nearly, turned, other }`: the largest distance found between the two surfaces, the middle one, the one 99 of 100
 * stay under (all in the model's own length; a loose part that is gone counts as its own size), and by how many degrees the surface's direction is off on the average; `other`: the share of places that show another material;
 * `asked`: at how many places, fewer than `2 * points` only where the shape takes too long.
 * `weighted`: places and distances by what each loose part counts (`weight`, reduce.mjs), not evenly.
 * `limits`: `{ nearly, most }`, for one who only asks whether they hold: null as soon as one of them surely doesn't.
 */
export function apart(was, now, { points = 20_000, wasShape = new Shape(was), nowShape = new Shape(now), weighted = false, limits = null } = {}) {
  const counts = weighted ? was.weight : null, some = 2 * points - Math.floor(2 * points * 0.99);
  let beyond = 0, broken = false; // places farther off than `nearly` allows; whether a limit is surely passed
  const passes = (x) => limits && (x > limits.most || (x > limits.nearly && ++beyond >= some)) && (broken = true);
  let d = new Float32Array(points * 2), asked = 0, there = 0;
  let turn = 0, seen = 0, other = 0;
  [[was, now, nowShape], [now, was, wasShape]].forEach(([one, two, shape], way) => {
    if (broken) return;
    const s = spread(one, points, weighted ? one.weight : null);
    const done = through(points, shape, (i) => {
      const t = s.t[i] * 3,
        A = one.index[t] * 3,
        B = one.index[t + 1] * 3,
        C = one.index[t + 2] * 3,
        b = s.a[i],
        c = s.b[i],
        a = 1 - b - c,
        on = (p, k) => a * p[A + k] + b * p[B + k] + c * p[C + k],
        q = shape.nearest(on(one.at, 0), on(one.at, 1), on(one.at, 2));
      d[asked] = !way && was.reach ? Math.min(q.d, was.reach[one.index[t]]) : q.d;
      if (counts) d[asked] *= counts[was.index[way ? q.t * 3 : t]];
      if (passes(d[asked++])) return false;
      if (!way && one.skin && two.skin && one.skin[one.index[t]] !== two.skin[two.index[q.t * 3]]) other++;
      if (way || !one.towards || !two.towards) return;
      const u = q.t * 3,
        D = two.index[u] * 3,
        E = two.index[u + 1] * 3,
        F = two.index[u + 2] * 3,
        m = [0, 1, 2].map((k) => on(one.towards, k)),
        n = [0, 1, 2].map((k) => q.a * two.towards[D + k] + q.b * two.towards[E + k] + q.c * two.towards[F + k]),
        l = Math.hypot(...m) * Math.hypot(...n);
      if (l) {
        turn += Math.acos(Math.min(Math.abs(m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) / l, 1));
        seen++;
      }
    });
    if (!way) there = done;
  });
  if (broken) return null;
  // Small things cover too little to be met by even points: the original's own corners are asked too, so a lost one is seen.
  let far = 0;
  const n = was.at.length / 3, step = Math.max(Math.floor(n / points), 1);
  through(Math.ceil(n / step), nowShape, (i) => {
    const v = i * step, most = was.reach ? was.reach[v] : Infinity, count = counts ? counts[v] : 1;
    if (most * count <= far) return; // it can't be the farthest
    const x = nowShape.nearest(was.at[v * 3], was.at[v * 3 + 1], was.at[v * 3 + 2], most, far / count * (1 - 1e-9)).d * count;
    if (x > far) far = x;
    if (limits && far > limits.most) return !(broken = true);
  });
  if (broken) return null;
  d = d.subarray(0, asked).sort();
  return {
    most: Math.max(d[d.length - 1], far),
    usual: d[d.length >> 1],
    nearly: d[Math.floor(d.length * 0.99)],
    asked,
    other: other / there,
    turned: seen ? turn / seen * 180 / Math.PI : 0,
  };
}
