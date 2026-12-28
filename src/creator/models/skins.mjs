// What a shape written by code is covered with: a colour alone, or a small picture computed from one function that says for every
// spot its colour, how high it stands and how rough it is. From the heights comes the relief that the light plays on.
import { writeJpeg } from './jpeg.mjs';
import { toLight } from './read-obj.mjs';

const wrong = (why) => {
  throw Object.assign(new Error(why), { code: 'model.skin', model: true });
};
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const whole = (x) => Math.max(1, Math.round(x));

const read = new Map();
/** '#rrggbb' or [r, g, b] (0 to 1, as on a screen). */
export function screen(c) {
  if (Array.isArray(c) && c.length === 3 && c.every(Number.isFinite)) return c;
  if (read.has(c)) return read.get(c);
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(c));
  if (!m) wrong(`a colour is '#rrggbb', not ${String(c)}`);
  const rgb = Object.freeze(m.slice(1).map((x) => parseInt(x, 16) / 255));
  read.set(c, rgb);
  return rgb;
}
export const lightOf = (c) => screen(c).map((x) => toLight(clamp(x, 0, 2)));
/** Between two colours; and one lighter or darker. */
export const mix = (a, b, t) => {
  const [x, y] = [screen(a), screen(b)], k = clamp(t);
  return x.map((v, i) => v + (y[i] - v) * k);
};
export const shade = (c, k) => screen(c).map((x) => clamp(x * k));

const DEFAULT = { name: 'plain', colour: '#c8c4bc', rough: 0.7, metal: 0, glow: 0, see: 'solid', clear: 0.35, both: false, size: 1, points: 256, relief: 1, grain: false, draw: null };
export const plainSkin = Object.freeze({ ...DEFAULT });
/**
 * A skin. `colour`, `rough` 0 to 1, `metal` 0 or 1, `glow` 0 to 4, `clear` 0 to 1 (glass: see-through), `both`: seen from both sides.
 * `draw(u, v, tools)`: the picture, for u and v from 0 to 1; it gives `{ colour, high, rough }`, `high` in metres. `grain`: u runs along each piece,
 * whichever way it stands. `size`: how many metres one picture covers; it repeats without a seam when `draw` uses the tools' own patterns. `points`: 64 to 1024 a side.
 */
export function skin(name, given = {}) {
  const s = { ...DEFAULT, name: String(name), ...given };
  if (given.clear !== undefined) s.see = 'through';
  if (!(s.size > 0)) wrong('size: how many metres the picture covers');
  if (s.draw && typeof s.draw !== 'function') wrong('draw is a function (u, v, tools)');
  s.points = [64, 128, 256, 512, 1024].find((n) => n >= s.points) ?? 1024;
  return s;
}

const at = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const turn = (i, n) => ((i % n) + n) % n;
/** Swells, 0 to 1: `nx` and `ny` of them across the picture; they meet at its edges. */
function noise(u, v, nx = 8, ny = nx, seed = 1) {
  nx = whole(nx), ny = whole(ny);
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y), e = (t) => t * t * (3 - 2 * t), a = e(x - i), b = e(y - j), p = (m, n) => at(turn(i + m, nx), turn(j + n, ny), seed);
  return (p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - b) + (p(0, 1) * (1 - a) + p(1, 1) * a) * b;
}
/** Swells with smaller ones on them. */
function cloudy(u, v, nx = 4, ny = nx, seed = 1, deep = 4) {
  let s = 0, k = 1, all = 0;
  for (let o = 0; o < deep; o++) {
    s += noise(u, v, whole(nx) * 2 ** o, whole(ny) * 2 ** o, seed + o) * k;
    all += k;
    k /= 2;
  }
  return s / all;
}
/** Cells like pebbles or cobbles: `{ edge: 0 at the border between two, up to 1 inside; id: 0 to 1, the cell's own number }`. */
function cells(u, v, nx = 8, ny = nx, seed = 1, loose = 0.8) {
  nx = whole(nx), ny = whole(ny);
  const x = u * nx, y = v * ny, i = Math.floor(x), j = Math.floor(y);
  let a = 9, b = 9, id = 0;
  for (let n = -1; n <= 1; n++) {
    for (let m = -1; m <= 1; m++) {
      const p = turn(i + m, nx), q = turn(j + n, ny), d = Math.hypot(i + m + 0.5 + (at(p, q, seed) - 0.5) * loose - x, j + n + 0.5 + (at(p, q, seed + 1) - 0.5) * loose - y);
      if (d < a) (b = a), (a = d), (id = at(p, q, seed + 2));
      else if (d < b) b = d;
    }
  }
  return { edge: clamp((b - a) * 1.4), id, far: a };
}
/** Rows of bricks, planks or tiles, `shift` of one from row to row: `{ edge: 0 in the joint, 1 on the brick; id, x, y: where in it }`. `gap`: the joint, as a share of its height. */
function laid(u, v, nx = 4, ny = 8, shift = 0.5, gap = 0.1, seed = 1) {
  nx = whole(nx), ny = whole(ny);
  const y = v * ny, j = Math.floor(y), x = u * nx + turn(j, ny) * shift, i = Math.floor(x), fx = x - i, fy = y - j, wide = ny / nx;
  const near = Math.min(Math.min(fx, 1 - fx) * wide, Math.min(fy, 1 - fy));
  return { edge: clamp(near / Math.max(gap, 1e-4)), id: at(turn(i, nx), turn(j, ny), seed), x: fx, y: fy };
}
export const tools = { noise, cloudy, cells, laid, mix, shade, clamp };

const relief = (high, n, s) => {
  const data = new Uint8ClampedArray(n * n * 4), step = s.size / n * 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const h = (a, b) => high[turn(b, n) * n + turn(a, n)], dx = (h(x + 1, y) - h(x - 1, y)) / step * s.relief, dy = (h(x, y + 1) - h(x, y - 1)) / step * s.relief, l = Math.hypot(dx, dy, 1), o = (y * n + x) * 4;
      data[o] = (-dx / l + 1) * 127.5;
      data[o + 1] = (dy / l + 1) * 127.5;
      data[o + 2] = (1 / l + 1) * 127.5;
      data[o + 3] = 255;
    }
  }
  return { width: n, height: n, data };
};
const kept = new WeakMap();
/** `{ colour, relief, surface }`, those that the skin has, as `{ width, height, data }`: r g b a, 0 to 255. */
export function rastersOf(s) {
  if (!s.draw) return {};
  if (kept.has(s)) return kept.get(s);
  const n = s.points, colour = new Uint8ClampedArray(n * n * 4), surface = new Uint8ClampedArray(n * n * 4), high = new Float32Array(n * n);
  let uneven = false, rough = false;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = s.draw((x + 0.5) / n, (y + 0.5) / n, tools), i = y * n + x, c = screen(r?.colour ?? s.colour);
      if (r?.high !== undefined && !Number.isFinite(r.high)) wrong(`${s.name}: high is a number of metres`);
      for (let k = 0; k < 3; k++) colour[i * 4 + k] = c[k] * 255;
      high[i] = r?.high ?? 0;
      surface[i * 4] = 255;
      surface[i * 4 + 1] = clamp(r?.rough ?? s.rough) * 255;
      surface[i * 4 + 2] = clamp(r?.metal ?? s.metal) * 255;
      colour[i * 4 + 3] = surface[i * 4 + 3] = 255;
      uneven ||= high[i] !== high[0];
      rough ||= surface[i * 4 + 1] !== surface[1] || surface[i * 4 + 2] !== surface[2];
    }
  }
  const out = { colour: { width: n, height: n, data: colour }, ...(uneven ? { relief: relief(high, n, s) } : {}), ...(rough || s.metal ? { surface: { width: n, height: n, data: surface } } : {}) };
  kept.set(s, out);
  return out;
}
/** The same as files. */
export const picturesOf = (s) => Object.fromEntries(Object.entries(rastersOf(s)).map(([k, r]) => [k, { bytes: writeJpeg(r, k === 'relief' ? 90 : 82, k === 'relief' ? { full: true } : {}), mimeType: 'image/jpeg' }]));

// ---- made skins: each takes a colour, and `more` changes any of its fields. The same words give the same skin, computed once.

const had = new Map();
const once = (name, make) => (...words) => {
  if (words.some((w) => w && typeof w === 'object' && Object.values(w).some((x) => typeof x === 'function'))) return make(...words);
  const key = JSON.stringify([name, ...words]);
  if (!had.has(key)) had.set(key, make(...words));
  return had.get(key);
};

export const wood = once('wood', (colour = '#8a5a34', { boards = 0, worn = 0.4, ...more } = {}) => skin('wood', {
  size: 1, points: 512, rough: 0.65, grain: !boards, ...more,
  draw: (u, v) => {
    const b = boards ? laid(u, v, 1, boards, 0.37, 0.05) : { edge: 1, id: 0.5 }, w = v + whole(b.id * 7) / 8, grain = cloudy(u, w, 2, 48, 3, 3), line = Math.abs(Math.sin((w * 24 + cloudy(u, w, 2, 5, 9, 3) * 7) * Math.PI)), knot = cells(u, v, 2, 5, 4).far;
    const t = 0.62 + grain * 0.5 + line * 0.16 - (knot < 0.1 ? 0.3 : 0) + (boards ? (b.id - 0.5) * 0.3 : 0);
    return { colour: mix(shade(colour, t * (0.4 + 0.6 * b.edge)), '#9b948a', worn * 0.45 * cloudy(u, v, 3, 9, 21)), high: grain * 0.0012 + line * 0.0006 + (boards ? b.edge * 0.004 : 0), rough: 0.55 + grain * 0.35 };
  },
}));
export const stone = once('stone', (colour = '#8d877c', { blocks = 0, moss = 0, ...more } = {}) => skin('stone', {
  size: 1.5, points: 512, rough: 0.9, ...more,
  draw: (u, v) => {
    const b = blocks ? laid(u + cloudy(u, v, 6, 6, 5) * 0.01, v + cloudy(u, v, 6, 6, 8) * 0.012, Math.max(1, blocks / 2), blocks, 0.5, 0.09) : { edge: 1, id: 0.5 }, big = cloudy(u, v, 4, 4, 2, 5), fine = noise(u, v, 90, 90, 6), pit = cells(u, v, 22, 22, 7).far;
    const t = 0.72 + big * 0.42 + (fine - 0.5) * 0.18 + (blocks ? (b.id - 0.5) * 0.22 : 0) - (pit < 0.12 ? 0.16 : 0), grown = moss * clamp((cloudy(u, v, 3, 3, 31, 4) - 0.45) * 5) * (1.2 - 0.4 * b.edge);
    return { colour: mix(shade(colour, t * (0.5 + 0.5 * b.edge)), '#55692f', grown), high: big * 0.012 + fine * 0.0015 + (blocks ? b.edge * 0.014 : 0) - (pit < 0.12 ? 0.003 : 0), rough: 0.82 + fine * 0.16 };
  },
}));
export const brick = once('brick', (colour = '#9c4f38', { joint = '#b9b0a0', ...more } = {}) => skin('brick', {
  size: 1, points: 512, rough: 0.9, ...more,
  draw: (u, v) => {
    const b = laid(u, v, 4, 12, 0.5, 0.13), f = cloudy(u, v, 12, 12, 3), on = clamp(b.edge * 1.6 - 0.3);
    return { colour: mix(shade(joint, 0.7 + f * 0.4), shade(colour, 0.68 + b.id * 0.4 + f * 0.25), on), high: on * 0.009 + f * 0.002, rough: 0.9 };
  },
}));
export const plaster = once('plaster', (colour = '#e6dcc8', { stains = 0.4, ...more } = {}) => skin('plaster', {
  size: 2, points: 512, rough: 0.92, ...more,
  draw: (u, v) => {
    const a = cloudy(u, v, 3, 3, 4, 5), f = cloudy(u, v, 24, 24, 9, 3);
    return { colour: shade(colour, 1.02 - stains * 0.35 * clamp((a - 0.45) * 3) + (f - 0.5) * 0.07), high: a * 0.004 + f * 0.002 };
  },
}));
/** Woven; with `second`, `stripes` of it across the picture. */
export const cloth = once('cloth', (colour = '#b5403a', { second, stripes = 4, ...more } = {}) => skin('cloth', {
  size: 1, points: 512, rough: 0.95, both: true, ...more,
  draw: (u, v) => {
    const on = second && Math.floor(u * stripes * 2) % 2, weave = Math.sin(u * 128 * 2 * Math.PI) * Math.sin(v * 128 * 2 * Math.PI), a = cloudy(u, v, 4, 4, 3);
    return { colour: shade(on ? second : colour, 0.86 + a * 0.22 + weave * 0.05), high: weave * 0.0007 + a * 0.004 };
  },
}));
export const metal = once('metal', (colour = '#b08a4a', { worn = 0.4, ...more } = {}) => skin('metal', {
  size: 0.8, points: 256, rough: 0.35, metal: 1, ...more,
  draw: (u, v) => {
    const a = cloudy(u, v, 4, 4, 5, 5), dull = clamp((a - 0.5) * 4) * worn, f = cloudy(u, v, 40, 6, 9, 2);
    return { colour: mix(shade(colour, 0.92 + f * 0.14), shade(colour, 0.42), dull), high: a * 0.001, rough: clamp(0.24 + f * 0.14 + dull * 0.5), metal: 1 - dull * 0.7 };
  },
}));
export const rust = once('rust', (colour = '#7c4326', more = {}) => skin('rust', {
  size: 0.8, points: 256, rough: 0.9, ...more,
  draw: (u, v) => {
    const a = cloudy(u, v, 4, 4, 5, 5), f = cloudy(u, v, 30, 30, 9, 2);
    return { colour: mix(shade(colour, 0.55 + f * 0.5), '#b5683a', clamp((a - 0.5) * 3)), high: a * 0.003 + f * 0.0015, rough: 0.75 + f * 0.2 };
  },
}));
/** Scales, shingles or roof tiles that lie over one another, `n` across the picture. */
export const scales = once('scales', (colour = '#4e7a4a', { edge = '#d8c46a', n = 10, ...more } = {}) => skin('scales', {
  size: 0.8, points: 512, rough: 0.5, ...more,
  draw: (u, v) => {
    const rows = 2 * whole(n), y = v * rows, f = cloudy(u, v, 20, 20, 5, 2);
    let r = 1, id = 0, low = 0;
    for (let k = 0; k <= 2; k++) { // each scale hangs from its row over the next two: the uppermost that reaches here is seen
      const j = Math.floor(y) - 2 + k, x = u * n + turn(j, 2) * 0.5, i = Math.floor(x), dx = (x - i - 0.5) * 2, dy = (y - j) / 2.6, d = Math.hypot(dx * 0.98, dy);
      if (d < 1) {
        [r, id, low] = [d, at(turn(i, whole(n)), turn(j, rows), 3), dy];
        break;
      }
    }
    return { colour: mix(shade(colour, 0.55 + id * 0.3 + f * 0.25 + low * 0.2), edge, clamp((r - 0.72) * 4) * 0.5), high: low * 0.012 - clamp((r - 0.85) * 6) * 0.006 + f * 0.001, rough: 0.35 + f * 0.3 };
  },
}));
export const glass = (colour = '#cfe6e4', more = {}) => skin('glass', { colour, clear: 0.25, rough: 0.08, both: true, ...more });
export const glowing = (colour = '#ffd27a', much = 2, more = {}) => skin('glowing', { colour, glow: much, rough: 0.5, ...more });
export const paint = (colour, more = {}) => skin('paint', { colour, rough: 0.55, ...more });
