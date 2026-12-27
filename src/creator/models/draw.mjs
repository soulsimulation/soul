// A finished model as a picture, without a browser and without a world: from the front, the side, behind and above, with a sun, its shadow,
// a metre grid and a grey person of 1.7 m beside it. And the soft shade in corners, worked out from the same depth pictures.
import { LIGHT_OF, SCREEN_OF } from './raster.mjs';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const boxOf = (at) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < at.length; i++) {
    const k = i % 3;
    if (at[i] < lo[k]) lo[k] = at[i];
    if (at[i] > hi[k]) hi[k] = at[i];
  }
  return [lo, hi];
};

/** An eye without distance that looks along `way` at all of `box`, on a picture of `side` points: `put(x, y, z)` gives x, y and depth on it. */
function eye(way, box, side, room = 1.06) {
  const w = unit(way), r = unit(cross(w, Math.abs(w[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0])), u = cross(r, w), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((k) => box[(i >> k) & 1][k]);
    for (const [k, a] of [r, u].entries()) (lo[k] = Math.min(lo[k], dot(c, a))), (hi[k] = Math.max(hi[k], dot(c, a)));
  }
  const scale = side / Math.max(hi[0] - lo[0], hi[1] - lo[1], 1e-6) / room, mx = (lo[0] + hi[0]) / 2, my = (lo[1] + hi[1]) / 2;
  const put = (x, y, z) => [
    side / 2 + (x * r[0] + y * r[1] + z * r[2] - mx) * scale,
    side / 2 - (x * u[0] + y * u[1] + z * u[2] - my) * scale,
    x * w[0] + y * w[1] + z * w[2],
  ];
  return { put, scale, back: [-w[0], -w[1], -w[2]] };
}
const all = (e, at) => {
  const out = new Float32Array(at.length);
  for (let i = 0; i < at.length; i += 3) out.set(e.put(at[i], at[i + 1], at[i + 2]), i);
  return out;
};
/** For every point the nearest triangle: its depth and, with `places`, which it is and where in it. `onlyFront(t)`: a triangle seen from behind is not there, as on a page. */
function covered(P, index, side, places, onlyFront) {
  const depth = new Float32Array(side * side).fill(Infinity), tri = places ? new Int32Array(side * side).fill(-1) : null, v1 = places ? new Float32Array(side * side) : null, v2 = places ? new Float32Array(side * side) : null;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3, ax = P[a], ay = P[a + 1], bx = P[b] - ax, by = P[b + 1] - ay, cx = P[c] - ax, cy = P[c + 1] - ay, d = bx * cy - by * cx;
    if (!d || (d > 0 && onlyFront?.(t))) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, P[b], P[c]) - 0.5)), x1 = Math.min(side - 1, Math.floor(Math.max(ax, P[b], P[c]) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, P[b + 1], P[c + 1]) - 0.5)), y1 = Math.min(side - 1, Math.floor(Math.max(ay, P[b + 1], P[c + 1]) - 0.5));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay, v = (px * cy - py * cx) / d, w = (bx * py - by * px) / d;
        if (v < 0 || w < 0 || v + w > 1) continue;
        const z = P[a + 2] + (P[b + 2] - P[a + 2]) * v + (P[c + 2] - P[a + 2]) * w, o = y * side + x;
        if (z >= depth[o]) continue;
        depth[o] = z;
        if (places) (tri[o] = t), (v1[o] = v), (v2[o] = w);
      }
    }
  }
  return { depth, tri, v1, v2 };
}

/** How much of the sky each corner sees, 0 to 1, over a ground: looked at from `ways` directions. */
export function skyOf({ at, towards, index }, { ways = 40, side = 256 } = {}) {
  const n = at.length / 3, sum = new Float32Array(n), most = new Float32Array(n), box = boxOf(at), size = Math.hypot(...box[0].map((x, k) => box[1][k] - x));
  for (let i = 0; i < ways; i++) {
    const y = 1 - (i + 0.5) / ways * 1.2, a = i * 2.399963, r = Math.sqrt(Math.max(0, 1 - y * y)), up = [Math.cos(a) * r, y, Math.sin(a) * r];
    const e = eye([-up[0], -up[1], -up[2]], box, side), P = y < 0 ? null : all(e, at), depth = P && covered(P, index, side, false).depth, slack = 2.5 / e.scale + size * 0.002;
    for (let v = 0; v < n; v++) {
      const c = towards[v * 3] * up[0] + towards[v * 3 + 1] * up[1] + towards[v * 3 + 2] * up[2];
      if (c <= 0.02) continue;
      most[v] += c;
      if (!P) continue; // from below comes only the ground's own dark
      const x = Math.min(side - 1, Math.max(0, P[v * 3] | 0)), z = Math.min(side - 1, Math.max(0, P[v * 3 + 1] | 0));
      if (P[v * 3 + 2] <= depth[z * side + x] + slack) sum[v] += c;
    }
  }
  return sum.map((s, v) => (most[v] ? s / most[v] : 0.2));
}
/** The mesh with that shade in its corners' colours, `strong` 0 to 1: under a shelf, between scales. It costs a world nothing. */
export function shaded(mesh, strong = 0.6) {
  const sky = skyOf(mesh), tint = Float32Array.from(mesh.tint);
  for (let v = 0; v < sky.length; v++) {
    const k = 1 - strong * (1 - Math.min(1, sky[v] * 1.2));
    for (let c = 0; c < 3; c++) tint[v * 4 + c] *= k;
  }
  return { ...mesh, tint };
}

const PERSON = [[0.1, 0.02], [0.11, 0.5], [0.17, 0.85], [0.2, 1.25], [0.21, 1.38], [0.07, 1.46], [0.1, 1.55], [0.1, 1.64], [0.03, 1.7]];
const GROUND = 65535, GREY = 65534;
/** The mesh with a ground under it and, if wanted, somebody beside it. */
function peopled(mesh, box, person) {
  const n = mesh.at.length / 3, at = [], towards = [], index = [], skin = [];
  const put = (p, d, s) => (at.push(...p), towards.push(...d), skin.push(s), n + skin.length - 1);
  const k = Math.max(box[1][0] - box[0][0], box[1][2] - box[0][2], box[1][1] - box[0][1], 1) * 4 + 4, mx = (box[0][0] + box[1][0]) / 2, mz = (box[0][2] + box[1][2]) / 2, y = Math.min(0, box[0][1]) - 0.002;
  const [a, b, c, d] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => put([mx + x * k, y, mz + z * k], [0, 1, 0], GROUND));
  index.push(a, c, b, a, d, c);
  if (person) {
    const px = box[1][0] + 0.35, pz = box[1][2] * 0.6, m = 14, first = n + skin.length;
    for (const [r, h] of PERSON) for (let j = 0; j < m; j++) put([px + r * Math.cos(j / m * 2 * Math.PI) * 1.15, h, pz + r * Math.sin(j / m * 2 * Math.PI) * 0.75], [Math.cos(j / m * 2 * Math.PI), 0, Math.sin(j / m * 2 * Math.PI)], GREY);
    for (let i = 0; i + 1 < PERSON.length; i++) for (let j = 0; j < m; j++) { const p = first + i * m + j, q = first + i * m + (j + 1) % m; index.push(p, p + m, q + m, p, q + m, q); }
  }
  const more = (A, k2, B) => { const o = new Float32Array(A.length + skin.length * k2).fill(1); o.set(A); if (B) o.set(B, A.length); return o; }, S = new Uint16Array(n + skin.length), I = new Uint32Array(mesh.index.length + index.length);
  S.set(mesh.skin), S.set(skin, n), I.set(mesh.index), I.set(index, mesh.index.length);
  return { at: more(mesh.at, 3, at), towards: more(mesh.towards, 3, towards), across: more(mesh.across, 2), tint: more(mesh.tint, 4), skin: S, index: I };
}
export const SIDES = { front: [-0.4, -0.3, -1], left: [1, -0.3, -0.4], behind: [0.4, -0.3, 1], above: [0.35, -1.2, -0.7] };
const SUN = unit([0.6, 0.75, 0.55]), WARM = [1.55, 1.45, 1.25], COOL = [0.9, 1, 1.15], AIR = [0.55, 0.66, 0.78];

/**
 * The model (`{ mesh, materials }`, each material with `rasters: { colour, relief, surface }`) from the sides named, `side` points each, two
 * beside one another: `{ width, height, data }`. `near`: only this box of it, [[x, y, z], [x, y, z]].
 */
export function drawn({ mesh, materials }, { sides = ['front', 'left', 'behind', 'above'], side = 480, person = true, fine = 2, near = null } = {}) {
  const box = boxOf(mesh.at), who = person && !near, S = peopled(mesh, box, who), view = near ?? [[box[0][0], Math.min(0, box[0][1]), box[0][2]], [box[1][0] + (who ? 0.6 : 0), Math.max(box[1][1], who ? 1.75 : 0), box[1][2]]];
  const L = 1024, sun = eye([-SUN[0], -SUN[1], -SUN[2]], box, L), dark = covered(all(sun, mesh.at), mesh.index, L, false).depth, slack = 2.5 / sun.scale;
  const inShade = (x, y, z) => {
    const [a, b, d] = sun.put(x, y, z);
    return a >= 0 && b >= 0 && a < L && b < L && dark[(b | 0) * L + (a | 0)] < d - slack;
  };
  const cols = sides.length > 1 ? 2 : 1, rows = Math.ceil(sides.length / cols), W = cols * side, H = rows * side, out = new Uint8ClampedArray(W * H * 4).fill(255), N = side * fine, { at, towards, across, tint, skin, index } = S;
  const texel = (r, u, v) => ((Math.floor((v - Math.floor(v)) * r.height) % r.height) * r.width + (Math.floor((u - Math.floor(u)) * r.width) % r.width)) * 4;
  const glows = materials.map((m) => Math.max(...m.glow) / (Math.max(...m.colour.slice(0, 3)) || 1));
  const through = (t) => skin[index[t]] < GREY && materials[skin[index[t]]].see === 'through', firm = [], clear = [];
  for (let t = 0; t < index.length; t += 3) (through(t) ? clear : firm).push(index[t], index[t + 1], index[t + 2]);
  for (const [no, name] of sides.entries()) {
    const e = eye(Array.isArray(name) ? name : SIDES[name], view, N, 1.1), P = all(e, at), light = new Float32Array(N * N * 3), half = unit([SUN[0] + e.back[0], SUN[1] + e.back[1], SUN[2] + e.back[2]]), one = (list) => (t) => skin[list[t]] < GREY && !materials[skin[list[t]]].both, behind = covered(P, firm, N, true, one(firm)), before = clear.length ? covered(P, clear, N, true, one(clear)) : null;
    for (let o = 0; o < N * N; o++) light.set(AIR, o * 3);
    for (const [{ tri, v1, v2, depth }, index] of before ? [[behind, firm], [before, clear]] : [[behind, firm]]) for (let o = 0; o < N * N; o++) {
      const t = tri[o];
      if (t < 0 || (index === clear && depth[o] > behind.depth[o])) continue;
      const a = index[t], b = index[t + 1], c = index[t + 2], a3 = a * 3, b3 = b * 3, c3 = c * 3, wb = v1[o], wc = v2[o], wa = 1 - wb - wc, s = skin[a];
      const x = at[a3] * wa + at[b3] * wb + at[c3] * wc, y = at[a3 + 1] * wa + at[b3 + 1] * wb + at[c3 + 1] * wc, z = at[a3 + 2] * wa + at[b3 + 2] * wb + at[c3 + 2] * wc;
      let nx = towards[a3] * wa + towards[b3] * wb + towards[c3] * wc, ny = towards[a3 + 1] * wa + towards[b3 + 1] * wb + towards[c3 + 1] * wc, nz = towards[a3 + 2] * wa + towards[b3 + 2] * wb + towards[c3 + 2] * wc;
      let r0 = 0.3, r1 = 0.3, r2 = 0.32, rough = 0.95, metal = 0, glow = 0, l = Math.hypot(nx, ny, nz) || 1;
      (nx /= l), (ny /= l), (nz /= l);
      if (s === GROUND) [r0, r1, r2] = Math.min(Math.abs(x - Math.round(x)), Math.abs(z - Math.round(z))) < 0.012 ? [0.17, 0.19, 0.14] : [0.25, 0.28, 0.2];
      else if (s !== GREY) {
        const m = materials[s], r = m.rasters ?? {}, u = across[a * 2] * wa + across[b * 2] * wb + across[c * 2] * wc, v = across[a * 2 + 1] * wa + across[b * 2 + 1] * wb + across[c * 2 + 1] * wc, a4 = a * 4, b4 = b * 4, c4 = c * 4;
        r0 = m.colour[0] * (tint[a4] * wa + tint[b4] * wb + tint[c4] * wc);
        r1 = m.colour[1] * (tint[a4 + 1] * wa + tint[b4 + 1] * wb + tint[c4 + 1] * wc);
        r2 = m.colour[2] * (tint[a4 + 2] * wa + tint[b4 + 2] * wb + tint[c4 + 2] * wc);
        if (r.colour) { const i = texel(r.colour, u, v), d = r.colour.data; (r0 *= LIGHT_OF[d[i]]), (r1 *= LIGHT_OF[d[i + 1]]), (r2 *= LIGHT_OF[d[i + 2]]); }
        (rough = m.rough), (metal = m.metal), (glow = glows[s]);
        if (r.surface) { const j = texel(r.surface, u, v); (rough = r.surface.data[j + 1] / 255), (metal = r.surface.data[j + 2] / 255); }
        if (m.both && nx * e.back[0] + ny * e.back[1] + nz * e.back[2] < 0) (nx = -nx), (ny = -ny), (nz = -nz);
        if (r.relief) {
          // how the picture lies on this triangle, and its bump along it
          const ex = at[b3] - at[a3], ey = at[b3 + 1] - at[a3 + 1], ez = at[b3 + 2] - at[a3 + 2], fx = at[c3] - at[a3], fy = at[c3 + 1] - at[a3 + 1], fz = at[c3 + 2] - at[a3 + 2];
          const du = across[b * 2] - across[a * 2], dv = across[b * 2 + 1] - across[a * 2 + 1], eu = across[c * 2] - across[a * 2], ev = across[c * 2 + 1] - across[a * 2 + 1], d = du * ev - eu * dv;
          if (Math.abs(d) > 1e-12) {
            const j = texel(r.relief, u, v), g = r.relief.data, w = g[j + 2] / 127.5 - 1, tx = (ex * ev - fx * dv) / d, ty = (ey * ev - fy * dv) / d, tz = (ez * ev - fz * dv) / d, bx = (fx * du - ex * eu) / d, by = (fy * du - ey * eu) / d, bz = (fz * du - ez * eu) / d;
            const p = (g[j] / 127.5 - 1) / (Math.hypot(tx, ty, tz) || 1), q = (g[j + 1] / 127.5 - 1) / (Math.hypot(bx, by, bz) || 1);
            (nx = tx * p - bx * q + nx * w), (ny = ty * p - by * q + ny * w), (nz = tz * p - bz * q + nz * w), (l = Math.hypot(nx, ny, nz) || 1);
            (nx /= l), (ny /= l), (nz /= l);
          }
        }
      }
      const facing = nx * SUN[0] + ny * SUN[1] + nz * SUN[2], lit = facing > 0 && !inShade(x, y, z) ? facing : 0, sky = 0.34 + 0.2 * ny;
      const shine = lit ? Math.max(0, nx * half[0] + ny * half[1] + nz * half[2]) ** (2 / Math.max(rough, 0.12) ** 3) * (0.05 + metal * 0.7) * (1.2 - rough) * 2.5 : 0;
      const seen = index === clear ? materials[s].colour[3] : 1, dull = seen * (1 - metal * 0.4), i = o * 3;
      light[i] = light[i] * (1 - seen) + r0 * dull * (lit * WARM[0] + sky * COOL[0]) + shine * (metal ? r0 * 2 + 0.1 : 1) + r0 * glow;
      light[i + 1] = light[i + 1] * (1 - seen) + r1 * dull * (lit * WARM[1] + sky * COOL[1]) + shine * (metal ? r1 * 2 + 0.1 : 1) + r1 * glow;
      light[i + 2] = light[i + 2] * (1 - seen) + r2 * dull * (lit * WARM[2] + sky * COOL[2]) + shine * (metal ? r2 * 2 + 0.1 : 1) + r2 * glow;
    }
    const X = (no % cols) * side, Y = Math.floor(no / cols) * side;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        for (let k = 0; k < 3; k++) {
          let s = 0;
          for (let b = 0; b < fine; b++) for (let a = 0; a < fine; a++) s += Math.min(1, light[((y * fine + b) * N + x * fine + a) * 3 + k]);
          out[((Y + y) * W + X + x) * 4 + k] = SCREEN_OF(s / fine / fine);
        }
      }
    }
  }
  return { width: W, height: H, data: out };
}
