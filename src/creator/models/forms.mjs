// A model written by code: shapes an agent calls by name, moves, turns, repeats, bends and joins, and the file a world takes.
// Metres and degrees; y is up, +z the front. Every shape stands on y 0 with its middle at x 0, z 0 (a path or a surface lies where
// it is told). Every call gives a new form and leaves the old one as it was.
import { directed, plainMaterial } from './model.mjs';
import { cutFace } from './read-obj.mjs';
import { lightOf, picturesOf, plainSkin, rastersOf, shade, whole } from './skins.mjs';
import { glbOf } from './write-glb.mjs';

const RAD = Math.PI / 180;
const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], less = (a, b) => add(a, b, -1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], long = (a) => Math.hypot(...a);
const unit = (a) => {
  const l = long(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const wrong = (why) => {
  throw Object.assign(new Error(why), { code: 'model.shape', model: true });
};
const number = (x, name) => (Number.isFinite(x) ? x : wrong(`${name} is a number, not ${String(x)}`));

/** Pieces: `{ at: [x y z ...], across: [u v ...] in metres, along: the same with u along the piece, for grain, or null, tint: [r g b ...] light or null, index: [...], skin, crease, round: metres once around, or 0 }`. */
export class Form {
  constructor(pieces) {
    this.pieces = pieces;
  }
  /** Every corner through `f(x, y, z)`: bend, twist, taper as you like. */
  warp(f) {
    return new Form(this.pieces.map((p) => {
      const at = new Array(p.at.length);
      for (let i = 0; i < at.length; i += 3) {
        const q = f(p.at[i], p.at[i + 1], p.at[i + 2]);
        if (!Array.isArray(q) || !q.every(Number.isFinite)) wrong('warp gives [x, y, z] for every corner');
        [at[i], at[i + 1], at[i + 2]] = q;
      }
      return { ...p, at };
    }));
  }
  at(x = 0, y = 0, z = 0) {
    number(x, 'at: x'), number(y, 'at: y'), number(z, 'at: z');
    return this.warp((a, b, c) => [a + x, b + y, c + z]);
  }
  /** Degrees: `yaw` about the upright (from +z towards +x), `pitch` leans the front down, `roll` leans to its right (-x). */
  turn(yaw = 0, pitch = 0, roll = 0) {
    const [cy, sy, cp, sp, cr, sr] = [yaw, pitch, roll].flatMap((d) => [Math.cos(number(d, 'turn') * RAD), Math.sin(d * RAD)]);
    return this.warp((x, y, z) => {
      const a = x * cr - y * sr, b = x * sr + y * cr, c = b * cp - z * sp, d = b * sp + z * cp;
      return [a * cy + d * sy, c, d * cy - a * sy];
    });
  }
  scale(x, y = x, z = x) {
    const f = this.warp((a, b, c) => [a * x, b * y, c * z]);
    return x * y * z < 0 ? f.inside() : f;
  }
  inside() {
    return new Form(this.pieces.map((p) => ({ ...p, index: p.index.map((_, i) => p.index[i - (i % 3) + [0, 2, 1][i % 3]]) })));
  }
  /** Uneven like hand work or rock: corners moved by up to `much` metres, in swells about `size` metres wide. */
  rough(much, size = 0.3, seed = 1) {
    return this.warp((x, y, z) => [
      x + much * swell(x / size, y / size, z / size, seed),
      y + much * swell(x / size, y / size, z / size, seed + 7),
      z + much * swell(x / size, y / size, z / size, seed + 13),
    ]);
  }
  /** A colour over the skin's own (white leaves it): '#rrggbb', or `f(x, y, z)` that gives one for each corner. */
  tint(c) {
    return new Form(this.pieces.map((p) => {
      const tint = new Array(p.at.length);
      for (let i = 0; i < tint.length; i += 3) {
        const l = lightOf(typeof c === 'function' ? c(p.at[i], p.at[i + 1], p.at[i + 2]) : c);
        for (let k = 0; k < 3; k++) tint[i + k] = l[k] * (p.tint ? p.tint[i + k] : 1);
      }
      return { ...p, tint };
    }));
  }
  in(skin) {
    return new Form(this.pieces.map((p) => ({ ...p, skin })));
  }
  /** Edges sharper than this many degrees stay sharp. */
  crease(degrees) {
    return new Form(this.pieces.map((p) => ({ ...p, crease: degrees, lies: null })));
  }
  with(...others) {
    return join(this, ...others);
  }
  /** Itself and its mirror image across x 0 (or y, z). */
  mirror(axis = 'x') {
    const s = { x: [-1, 1, 1], y: [1, -1, 1], z: [1, 1, -1] }[axis] ?? wrong('mirror: x, y or z');
    return join(this, this.scale(...s));
  }
  get size() {
    const [lo, hi] = this.box;
    return less(hi, lo);
  }
  /** Its lowest and highest corner. */
  get box() {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const { at } of this.pieces) {
      for (let i = 0; i < at.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3], at[i]);
        hi[i % 3] = Math.max(hi[i % 3], at[i]);
      }
    }
    return [lo, hi];
  }
  get triangles() {
    return this.pieces.reduce((n, p) => n + p.index.length / 3, 0);
  }
}
const swapped = (across) => across.map((_, i) => across[i ^ 1]);
/** `lies`: for each corner a triangle of the flat face it belongs to, whose direction it takes; what is between two faces is shaded round. */
const piece = (at, across, index, { skin = null, crease = 40, round = 0, along = null, lies = null } = {}) => new Form([{ at, across, along, tint: null, index, skin, crease, round, lies }]);
const byFace = (p) => {
  const towards = new Float32Array(p.at.length);
  for (const [v, t] of p.lies.entries()) {
    const [a, b, c] = [0, 1, 2].map((k) => p.at.slice(p.index[t * 3 + k] * 3, p.index[t * 3 + k] * 3 + 3));
    towards.set(unit(cross(less(b, a), less(c, a))), v * 3);
  }
  return { at: p.at, towards, across: p.across, tint: p.tint, index: p.index };
};

/** Forms (and lists of them) as one. */
export function join(...forms) {
  return new Form(forms.flat(9).filter(Boolean).flatMap((f) => (f instanceof Form ? f.pieces : wrong(`join takes forms, not ${typeof f}`))));
}

// Smooth swells from -1 to 1: values at whole places, eased between them.
const spot = (x, y, z, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
export function swell(x, y = 0, z = 0, seed = 1) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (t) => t * t * t * (t * (t * 6 - 15) + 10), u = e(x - i), v = e(y - j), w = e(z - k);
  const m = (a, b, t) => a + (b - a) * t, row = (b, c) => m(spot(i, j + b, k + c, seed), spot(i + 1, j + b, k + c, seed), u);
  return m(m(row(0, 0), row(1, 0), v), m(row(0, 1), row(1, 1), v), w);
}
/** The same numbers at every run: 0 to 1. */
export function dice(seed = 1) {
  let n = 0;
  return (a = 0, b = 1) => a + (b - a) * (spot(++n, seed * 31, 5, seed) + 1) / 2;
}

/** Picture places for a piece that has none: each face from the side it looks to, in metres, upright on walls. */
function wrapped(at, index, more) {
  const outAt = [], across = [], along = [], out = [], made = new Map(), size = piece(at, [], index).size, far = size.indexOf(Math.max(...size));
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => at.slice(index[i + k] * 3, index[i + k] * 3 + 3)), n = cross(less(b, a), less(c, a)).map(Math.abs);
    const side = n[1] >= n[0] && n[1] >= n[2] ? 1 : n[0] >= n[2] ? 0 : 2;
    for (const [k, p] of [a, b, c].entries()) {
      const key = index[i + k] * 3 + side;
      if (!made.has(key)) {
        made.set(key, outAt.length / 3);
        outAt.push(...p);
        across.push(...(side === 1 ? [p[0], p[2]] : side === 0 ? [p[2], -p[1]] : [p[0], -p[1]]));
        along.push(p[side === far ? (far + 1) % 3 : far], p[side === far ? (far + 2) % 3 : 3 - side - far]);
      }
      out.push(made.get(key));
    }
  }
  return piece(outAt, across, out, { ...more, along });
}

/** A block `w` wide, `h` high, `d` deep. `bevel`: metres off every edge (default a little, so that edges catch the light; 0: none). */
export function box(w, h, d, { bevel = Math.min(w, h, d) < 0.006 ? 0 : Math.min(w, h, d) * 0.08, skin } = {}) {
  const [a, b, c] = [number(w, 'box: w') / 2, number(h, 'box: h') / 2, number(d, 'box: d') / 2], e = clamp(bevel, 0, Math.min(a, b, c) * 0.99), at = [], index = [];
  if (!e) return extrude([[-a, 0], [a, 0], [a, h], [-a, h]], d, { bevel: 0, skin });
  // three corners at each corner of the block, one on each face
  const id = (s, f) => ((s[0] > 0 ? 4 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 1 : 0)) * 3 + f;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let f = 0; f < 3; f++) at.push(x * (a - (f === 0 ? 0 : e)), b + y * (b - (f === 1 ? 0 : e)), z * (c - (f === 2 ? 0 : e)));
  const middle = [0, b, 0], face = (...v) => {
    const p = v.map((i) => at.slice(i * 3, i * 3 + 3)), n = cross(less(p[1], p[0]), less(p[2], p[0])), o = dot(n, less(p[0], middle)) < 0 ? [...v].reverse() : v;
    for (let i = 1; i + 1 < o.length; i++) index.push(o[0], o[i], o[i + 1]);
  };
  for (let f = 0; f < 3; f++) {
    const [p, q] = [(f + 1) % 3, (f + 2) % 3], s = (x, y, z) => { const v = [0, 0, 0]; v[f] = x; v[p] = y; v[q] = z; return v; };
    for (const x of [-1, 1]) face(id(s(x, -1, -1), f), id(s(x, 1, -1), f), id(s(x, 1, 1), f), id(s(x, -1, 1), f));
    // the edge along f, between the faces p and q
    for (const y of [-1, 1]) for (const z of [-1, 1]) face(id(s(-1, y, z), p), id(s(1, y, z), p), id(s(1, y, z), q), id(s(-1, y, z), q));
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face(id([x, y, z], 0), id([x, y, z], 1), id([x, y, z], 2));
  const size = [w, h, d], far = size.indexOf(Math.max(...size)), across = [], along = [], lies = [];
  for (let v = 0; v < 24; v++) {
    const f = v % 3, q = at.slice(v * 3, v * 3 + 3);
    across.push(...(f === 1 ? [q[0], q[2]] : f === 0 ? [q[2], -q[1]] : [q[0], -q[1]]));
    along.push(q[f === far ? (far + 1) % 3 : far], q[f === far ? (far + 2) % 3 : 3 - f - far]);
  }
  // a triangle with three corners of one face lies in it
  for (let i = 0; i < index.length; i += 3) if (index[i] % 3 === index[i + 1] % 3 && index[i] % 3 === index[i + 2] % 3) for (let k = 0; k < 3; k++) lies[index[i + k]] = i / 3;
  return piece(at, across, index, { skin, crease: 50, along, lies });
}
const smoothed = (points, steps, closed) => {
  const n = points.length, of = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]), out = [];
  if (steps <= 1 || n < 3) return points;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [of(i - 1), of(i), of(i + 1), of(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
    }
  }
  if (!closed) out.push(points[n - 1]);
  return out;
};

/** How many sides a circle of radius `r` metres needs before its corners show: a millimetre or two off a small one, under a centimetre off one of 3 m; 40 at most. */
const sidesOf = (r, least = 8) => clamp(Math.round(Math.min(14 + Math.sqrt(r) * 22, Math.PI / Math.acos(1 - Math.min(0.0012 / Math.max(r, 1e-4) + 0.006 / Math.max(r, 1), 1)))), least, 40);

/** Turned on a lathe: `profile` [[radius, height], ...] from the foot up (then down inside again for a bowl or a bell).
 *  `smooth`: steps between two points (1: straight). `arc`: degrees of the circle. */
export function lathe(profile, { sides, smooth = 1, arc = 360, skin, crease = 40 } = {}) {
  if (!Array.isArray(profile) || profile.length < 2) wrong('lathe: a profile of 2 or more [radius, height]');
  const p = smoothed(profile, smooth, false).map(([r, y]) => [Math.max(0, r), y]), most = Math.max(...p.map((q) => q[0]));
  const n = sides ?? sidesOf(most), around = 2 * Math.PI * most * arc / 360, at = [], across = [], index = [];
  let down = 0;
  for (const [i, [r, y]] of p.entries()) {
    if (i) down += Math.hypot(r - p[i - 1][0], y - p[i - 1][1]);
    for (let j = 0; j <= n; j++) {
      const a = j / n * arc * RAD;
      at.push(r * Math.cos(a), y, r * Math.sin(a));
      across.push(j / n * around, -down);
    }
  }
  for (let i = 0; i + 1 < p.length; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * (n + 1) + j, b = a + n + 1;
      if (p[i + 1][0] > 0) index.push(a, b, b + 1);
      if (p[i][0] > 0) index.push(a, b + 1, a + 1);
    }
  }
  return piece(at, across, index, { skin, crease, round: arc === 360 ? around : 0, along: swapped(across) });
}
/** A round post or disc: `r` at the foot, `r2` at the top. */
export function rod(r, h, { r2 = r, bevel = Math.min(r, r2 || r, h) * 0.08, ...more } = {}) {
  return lathe([[0, 0], [r - bevel, 0], [r, bevel], [r2, h - bevel], [Math.max(r2 - bevel, 0), h], [0, h]], { crease: 50, ...more });
}
/** A ball, or an egg: half its width, height and depth. It lies with its middle at y `ry`. */
export function ball(rx, ry = rx, rz = rx, { sides = sidesOf(Math.max(rx, ry, rz)), skin } = {}) {
  const rows = Math.max(4, Math.round(sides / 2)), p = Array.from({ length: rows + 1 }, (_, i) => [Math.sin(i / rows * Math.PI), 1 - Math.cos(i / rows * Math.PI)]);
  const f = lathe(p.map(([r, y]) => [r < 1e-6 ? 0 : r, y]), { sides, crease: 80, skin }), k = (rx + rz) / 2;
  return new Form(f.scale(rx, ry, rz).pieces.map((q) => ({ ...q, round: q.round * k, across: q.across.map((x) => x * k) })));
}

/**
 * Drawn along a path: a pipe, a rope, a limb, a neck. `width`: metres across, or [wide, high], or `f(t)` that gives either (t 0 to 1).
 * `smooth`: steps between two points. `square`: 2 is round, 4 a cushion, 12 a beam. `section`: its own outline [[x, y], ...] for a width
 * of 1. `ends`: 'round', 'flat' or 'open'. `up`: which way its height points at the start.
 */
export function tube(path, width, { sides, smooth = 5, closed = false, square = 2, section, ends = 'round', up, twist = 0, skin, crease = 40 } = {}) {
  if (!Array.isArray(path) || path.length < 2) wrong('tube: a path of 2 or more [x, y, z]');
  const p = smoothed(path, smooth, closed), n = p.length, way = p.map((_, i) => unit(less(p[closed ? (i + 1) % n : Math.min(i + 1, n - 1)], p[closed ? (i + n - 1) % n : Math.max(i - 1, 0)])));
  const wide = (t) => {
    const w = typeof width === 'function' ? width(t) : width, two = Array.isArray(w) ? w : [w, w];
    return [Math.max(number(two[0], 'tube: width'), 1e-4) / 2, Math.max(number(two[1], 'tube: height'), 1e-4) / 2];
  };
  const thick = Math.max(...Array.from({ length: 9 }, (_, t) => Math.max(...wide(t / 8)))), many = sides ?? (square > 2 ? 10 : Math.min(sidesOf(thick, 5), 16));
  const ring = section ?? Array.from({ length: many }, (_, j) => {
    const a = j / many * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), e = 2 / square;
    return [Math.sign(c) * Math.abs(c) ** e / 2, Math.sign(s) * Math.abs(s) ** e / 2];
  });
  const m = ring.length, turnedAt = (x, y, d) => [x * Math.cos(d * RAD) - y * Math.sin(d * RAD), x * Math.sin(d * RAD) + y * Math.cos(d * RAD)];
  // its frame goes along the path and never spins by itself
  let tall = up ?? (Math.abs(way[0][1]) > 0.95 ? [0, 0, -1] : [0, 1, 0]);
  const frames = way.map((w) => {
    tall = unit(less(tall, w.map((x) => x * dot(tall, w))));
    return [cross(tall, w), tall];
  });
  const run = [0];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + long(less(p[i], p[i - 1])));
  const all = run[n - 1] + (closed ? long(less(p[0], p[n - 1])) : 0) || 1, at = [], across = [], index = [];
  let round = 0;
  for (let t = 0; t <= 8; t++) round = Math.max(round, Math.PI * (wide(t / 8)[0] + wide(t / 8)[1]));
  const lay = (i, k = 1, push = 0, v = run[i] + push) => { // a ring at the path's place i, `k` as wide, pushed on by `push`
    const [w, h] = wide(run[i] / all), o = add(p[i], way[i], push);
    for (let j = 0; j <= m; j++) {
      const [x, y] = turnedAt(ring[j % m][0] * 2 * w * k, ring[j % m][1] * 2 * h * k, twist * run[i] / all), q = add(add(o, frames[i][0], x), frames[i][1], y);
      at.push(...q);
      across.push(j / m * round, -v);
    }
  };
  const first = Math.min(...wide(0)), last = Math.min(...wide(1)), rounds = (r) => (closed || ends !== 'round' ? 0 : r < 0.002 ? 1 : r < 0.03 ? 2 : 3), [caps, tips] = [first, last].map(rounds);
  for (let c = 0; c < caps; c++) lay(0, Math.sin(c / caps * Math.PI / 2) || 1e-3, -first * Math.cos(c / caps * Math.PI / 2));
  for (let i = 0; i < n; i++) lay(i);
  if (closed) lay(0, 1, 0, all);
  for (let c = tips - 1; c >= 0; c--) lay(n - 1, Math.sin(c / tips * Math.PI / 2) || 1e-3, last * Math.cos(c / tips * Math.PI / 2));
  const rows = at.length / 3 / (m + 1);
  if (closed) for (let j = 0; j <= m; j++) for (let k = 0; k < 3; k++) at[((rows - 1) * (m + 1) + j) * 3 + k] = at[j * 3 + k];
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j, b = a + m + 1;
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const body = piece(at, across, index, { skin, crease, round, along: swapped(across) });
  if (closed || ends !== 'flat') return body;
  const lid = (row, back) => {
    const v = Array.from({ length: m }, (_, j) => at.slice((row * (m + 1) + j) * 3, (row * (m + 1) + j) * 3 + 3)), flat = v.flat(), corners = v.map((_, j) => j);
    const cut = cutFace(flat, corners, { left: 1e6 }) ?? corners.slice(1, -1).flatMap((j) => [0, j, j + 1]);
    return wrapped(flat, back ? cut.toReversed() : cut, { skin, crease });
  };
  return join(body, lid(0, true), lid(rows - 1, false));
}

/** A skin through rings of points, each a list of as many [x, y, z]: anything between two outlines. `ends`: closed by a flat lid. */
export function loft(rings, { smooth = 1, ends = true, skin, crease = 40 } = {}) {
  const m = rings[0]?.length;
  if (rings.length < 2 || !(m > 2) || rings.some((r) => r.length !== m)) wrong('loft: 2 or more rings of as many points');
  const lines = Array.from({ length: m }, (_, j) => smoothed(rings.map((r) => r[j]), smooth, false)), n = lines[0].length, at = [], across = [], index = [];
  let v = 0;
  const round = Math.max(...Array.from({ length: n }, (_, i) => lines.reduce((s, l, j) => s + long(less(l[i], lines[(j + 1) % m][i])), 0)));
  for (let i = 0; i < n; i++) {
    if (i) v += lines.reduce((s, l) => s + long(less(l[i], l[i - 1])), 0) / m;
    for (let j = 0; j <= m; j++) {
      at.push(...lines[j % m][i]);
      across.push(j / m * round, -v);
    }
  }
  for (let i = 0; i + 1 < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j, b = a + m + 1;
      index.push(a, a + 1, b + 1, a, b + 1, b);
    }
  }
  const lid = (i, back) => {
    const flat = lines.flatMap((l) => l[i]), corners = lines.map((_, j) => j), cut = cutFace(flat, corners, { left: 1e6 }) ?? corners.slice(1, -1).flatMap((j) => [0, j, j + 1]);
    return wrapped(flat, back ? cut.toReversed() : cut, { skin, crease });
  };
  const f = ends ? join(piece(at, across, index, { skin, crease, round }), lid(0, true), lid(n - 1, false)) : piece(at, across, index, { skin, crease, round });
  return volume(f) < 0 ? f.inside() : f;
}
/** What the faces enclose; below 0 when they look inwards. */
function volume(f) {
  let v = 0;
  for (const { at, index } of f.pieces) for (let i = 0; i < index.length; i += 3) v += dot(...[0].map(() => at.slice(index[i] * 3, index[i] * 3 + 3)), cross(at.slice(index[i + 1] * 3, index[i + 1] * 3 + 3), at.slice(index[i + 2] * 3, index[i + 2] * 3 + 3)));
  return v / 6;
}

const areaOf = (o) => o.reduce((s, [x, y], i) => s + x * o[(i + 1) % o.length][1] - o[(i + 1) % o.length][0] * y, 0) / 2;
const inset = (o, by) => o.map((p, i) => {
  const a = o[(i + o.length - 1) % o.length], b = o[(i + 1) % o.length], u = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, w = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
  const n1 = [-(p[1] - a[1]) / u, (p[0] - a[0]) / u], n2 = [-(b[1] - p[1]) / w, (b[0] - p[0]) / w], k = by / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
  return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
});
const side = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const crosses = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/** The outline with its holes as one line round everything: each hole is reached by a cut that crosses no other edge. */
function opened(outline, holes) {
  let line = [...outline];
  const left = holes.map((h) => [...h]);
  while (left.length) {
    let best = null;
    const edges = [line, ...left].flatMap((o) => o.map((p, i) => [p, o[(i + 1) % o.length]]));
    for (const [k, h] of left.entries()) {
      for (const [i, p] of line.entries()) {
        for (const [j, q] of h.entries()) {
          const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
          if ((!best || d < best[0]) && !edges.some(([a, b]) => crosses(p, q, a, b))) best = [d, k, i, j];
        }
      }
    }
    if (!best) wrong('extrude: a hole lies outside its outline, or two holes cross');
    const [, k, i, j] = best, [h] = left.splice(k, 1);
    line = [...line.slice(0, i + 1), ...h.slice(j), ...h.slice(0, j + 1), ...line.slice(i)];
  }
  return line;
}
/** The triangles of a flat outline that goes round to the left: its ears cut off, the best-shaped first. Places in `line`. */
function cutFlat(line) {
  const left = line.map((_, i) => i), out = [];
  while (left.length > 3) {
    const n = left.length;
    let best = null;
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [left[(i + n - 1) % n], left[i], left[(i + 1) % n]].map((k) => line[k]), area = side(a, b, c);
      if (area <= 1e-12) {
        if (same(a, b) || same(b, c) || (area > -1e-12 && !same(a, c))) best ??= [-1, i];
        continue;
      }
      const good = area / (Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2 + Math.hypot(c[0] - b[0], c[1] - b[1]) ** 2 + Math.hypot(a[0] - c[0], a[1] - c[1]) ** 2);
      if (best && good <= best[0]) continue;
      if (left.every((k) => { const p = line[k]; return same(p, a) || same(p, b) || same(p, c) || side(a, b, p) <= 0 || side(b, c, p) <= 0 || side(c, a, p) <= 0; })) best = [good, i];
    }
    if (!best) break; // an outline that crosses itself: what is left stays open
    const [good, i] = best;
    if (good > 0) out.push(left[(i + n - 1) % n], left[i], left[(i + 1) % n]);
    left.splice(i, 1);
  }
  return left.length === 3 ? [...out, ...left] : out;
}
/** Sawn out of a board: `outline` [[x, y], ...] as seen from the front, `d` deep (its middle at z 0), `holes`: outlines cut out of it. */
export function extrude(outline, d, { bevel = 0, holes = [], skin, crease = 40 } = {}) {
  if (!Array.isArray(outline) || outline.length < 3) wrong('extrude: an outline of 3 or more [x, y]');
  const way = (o, s) => (Math.sign(areaOf(o)) === s ? o : [...o].reverse()), lines = [way(outline, 1), ...holes.map((h) => way(h, -1))], at = [], across = [], index = [];
  const b = clamp(bevel, 0, d * 0.49), levels = b ? [[-d / 2, b], [-d / 2 + b, 0], [d / 2 - b, 0], [d / 2, b]] : [[-d / 2, 0], [d / 2, 0]];
  for (const o of lines) {
    let run = 0;
    const start = at.length / 3, n = o.length;
    for (let j = 0; j <= n; j++) {
      if (j) run += Math.hypot(o[j % n][0] - o[j - 1][0], o[j % n][1] - o[j - 1][1]);
      for (const [z, by] of levels) {
        const q = (by ? inset(o, by) : o)[j % n];
        at.push(q[0], q[1], z);
        across.push(z, run);
      }
    }
    for (let j = 0; j < n; j++) {
      for (let l = 0; l + 1 < levels.length; l++) {
        const a = start + j * levels.length + l, c = a + levels.length;
        index.push(a, c, c + 1, a, c + 1, a + 1);
      }
    }
  }
  const [face, ...cuts] = b ? lines.map((o) => inset(o, b)) : lines, all = opened(face, cuts), cut = cutFlat(all);
  const span = (k) => Math.max(...outline.map((p) => p[k])) - Math.min(...outline.map((p) => p[k])), flat = all.flatMap(([x, y]) => [x, -y]), along = span(1) > span(0) ? swapped(flat) : flat;
  const lid = (z, back) => piece(all.flatMap(([x, y]) => [x, y, z]), flat, back ? cut.toReversed() : cut, { skin, crease, along });
  return join(piece(at, across, index, { skin, crease, along: swapped(across) }), lid(d / 2, false), lid(-d / 2, true));
}

/** A surface `f(u, v)` that gives [x, y, z] for u and v from 0 to 1: cloth, a wing, a sail, a roof. `thick`: metres, 0 for a skin seen from both sides. */
export function sheet(f, { across: m = 16, along: n = 16, thick = 0.01, skin, crease = 60 } = {}) {
  const P = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => f(j / m, i / n)));
  if (P.flat().some((p) => !Array.isArray(p) || !p.every(Number.isFinite))) wrong('sheet: f(u, v) gives [x, y, z] everywhere');
  const wide = Math.max(...P.map((r) => r.reduce((s, p, j) => s + (j ? long(less(p, r[j - 1])) : 0), 0))), far = Math.max(...P[0].map((_, j) => P.reduce((s, r, i) => s + (i ? long(less(r[j], P[i - 1][j])) : 0), 0)));
  const side = P.map((r, i) => r.map((_, j) => {
    const u = less(P[i][Math.min(j + 1, m)], P[i][Math.max(j - 1, 0)]), v = less(P[Math.min(i + 1, n)][j], P[Math.max(i - 1, 0)][j]);
    return unit(cross(v, u));
  }));
  const face = (k, back) => {
    const at = [], across = [], index = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) at.push(...add(P[i][j], side[i][j], k)), across.push(j / m * wide, i / n * far);
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; index.push(...(back ? [a, a + 1, b + 1, a, b + 1, b] : [a, b + 1, a + 1, a, b, b + 1])); }
    return piece(at, across, index, { skin, crease });
  };
  if (!thick) return skin?.both ? face(0, false) : join(face(0, false), face(0, true)); // two skins in one place would flicker if each were seen from both sides
  const edge = [...P[0].map((_, j) => [0, j]), ...P.slice(1).map((_, i) => [i + 1, m]), ...P[0].slice(1).map((_, j) => [n, m - 1 - j]), ...P.slice(1).map((_, i) => [n - 1 - i, 0])], at = [], across = [], index = [];
  let run = 0;
  for (const [e, [i, j]] of edge.entries()) {
    if (e) run += long(less(P[i][j], P[edge[e - 1][0]][edge[e - 1][1]]));
    at.push(...add(P[i][j], side[i][j], thick / 2), ...add(P[i][j], side[i][j], -thick / 2));
    across.push(run, 0, run, thick);
    if (e) index.push(e * 2 - 2, e * 2, e * 2 + 1, e * 2 - 2, e * 2 + 1, e * 2 - 1);
  }
  return join(face(thick / 2, false), face(-thick / 2, true), piece(at, across, index, { skin, crease }));
}

/** A lump: a stone, a fruit, a cloud. `detail` 1 to 5. */
export function lump(rx, ry = rx, rz = rx, { detail = 2, rough = 0.12, seed = 1, skin, crease = 80 } = {}) {
  const g = (1 + Math.sqrt(5)) / 2;
  let at = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  let tri = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let d = 0; d < clamp(detail, 0, 5); d++) {
    const mid = new Map(), half = (a, b) => { const k = a < b ? `${a},${b}` : `${b},${a}`; if (!mid.has(k)) mid.set(k, at.push(unit(add(at[a], at[b]))) - 1); return mid.get(k); };
    tri = tri.flatMap(([a, b, c]) => { const [x, y, z] = [half(a, b), half(b, c), half(c, a)]; return [[a, x, z], [b, y, x], [c, z, y], [x, y, z]]; });
  }
  at = at.map((p) => { const k = 1 + rough * (swell(p[0] * 1.3, p[1] * 1.3, p[2] * 1.3, seed) + 0.5 * swell(p[0] * 3, p[1] * 3, p[2] * 3, seed + 3)); return [p[0] * rx * k, ry + p[1] * ry * k, p[2] * rz * k]; });
  return wrapped(at.flat(), tri.flat(), { skin, crease });
}

const made = (x, i, n) => (typeof x === 'function' ? x(i, n) : x);
/** `n` times, each `step` [x, y, z] on; the middle one stands in the middle. `what`: a form, or `f(i)` that gives each. */
export const row = (n, step, what) => join(Array.from({ length: n }, (_, i) => made(what, i, n)?.at(...step.map((s) => s * (i - (n - 1) / 2)))));
/** `n` in a circle, each turned with its place: a form that stands at its radius on +z, or `f(i)` that gives each. */
export const around = (n, what, { from = 0, to = 360, r = 0 } = {}) => join(Array.from({ length: n }, (_, i) => made(what, i, n)?.at(0, 0, r).turn(from + (to - from) * i / (to - from === 360 ? n : Math.max(1, n - 1)))));

/**
 * A wall of blocks laid in courses from `a` to `b` ([x, z] each), standing on the ground: `high` in metres, or `(m) => metres` along it for a
 * broken top. `holes`: `[{ at, width, sill, top, arch }]`, `at` metres along the wall, `top` where its straight sides end; `arch` closes it round.
 */
export function wall(a, b, { high = 3, thick = 0.4, course = 0.3, block = course * 2, holes = [], gap = 0.012, rough = 0.008, seed = 1, skin } = {}) {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]), chance = dice(seed), top = typeof high === 'function' ? high : () => high, most = Math.max(...Array.from({ length: 33 }, (_, i) => top(long * i / 32))), rows = Math.max(1, Math.round(most / course)), h = typeof high === 'function' ? course : most / rows, out = [];
  const open = holes.map((o) => ({ sill: 0, top: 2, width: 1, arch: false, ...o })), ring = (o) => (o.arch ? course * 0.8 : 0);
  // how far to each side of an opening's middle a course at `y` stays away: the arch's own stones have their ring
  const half = (o, y) => { const up = y - o.top, r = o.width / 2 + ring(o); return y < o.sill ? 0 : up <= 0 ? o.width / 2 : o.arch && up < r ? Math.sqrt(r * r - up * up) : 0; };
  const lay = (from, to, y, tall, deep) => out.push(box(to - from - gap, tall - gap, deep, { bevel: Math.min(0.02, tall * 0.08), skin }).tint(shade('#ffffff', chance(0.78, 1))).at((from + to) / 2, y, 0));
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * h;
    for (let u = r % 2 ? -block / 2 : 0; u < long - 0.01;) {
      const wide = block * chance(0.8, 1.25), from = Math.max(0, u), to = long - (u + wide) < block * 0.25 ? long : u + wide;
      u = to;
      const bits = open.reduce((list, o) => { const k = half(o, y); return k ? list.flatMap(([p, q]) => [[p, Math.min(q, o.at - k)], [Math.max(p, o.at + k), q]]) : list; }, [[from, to]]);
      for (const [p, q] of bits) if (q - p > 0.05 && (typeof high !== 'function' || y < top((p + q) / 2) + chance(-0.12, 0.12) || open.some((o) => o.arch && Math.abs((p + q) / 2 - o.at) < o.width / 2 + ring(o) + block && y < o.top + o.width / 2 + ring(o)))) lay(p, q, r * h, h, thick * chance(0.96, 1.04));
    }
  }
  for (const o of open) {
    if (!o.arch) continue;
    const n = Math.max(5, Math.round(Math.PI * (o.width / 2) / (course * 0.75)) | 1), inner = o.width / 2;
    for (let i = 0; i < n; i++) {
      const [p, q] = [i, i + 1].map((k) => Math.PI * k / n), at = (r, w) => [o.at + r * Math.cos(w), o.top + r * Math.sin(w)], e = gap / 2 / inner;
      out.push(extrude([at(inner, p + e), at(inner + ring(o), p + e), at(inner + ring(o), q - e), at(inner, q - e)], thick * 1.06, { bevel: 0.01, skin }).tint(shade('#ffffff', chance(0.82, 1))));
    }
  }
  return join(out).rough(rough, 0.35).at(-long / 2, 0, 0).turn(Math.atan2(a[1] - b[1], b[0] - a[0]) * 180 / Math.PI).at((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
}

/** The form as the workshop holds a finished one: `{ mesh, materials, pictures }`. Skins without a picture that differ only in colour share a material. */
export function finished(form) {
  if (!(form instanceof Form) || !form.pieces.length) wrong('there is nothing in it: give one form (join(...) puts several together)');
  const pictures = [], materials = [], had = new Map(), mesh = { at: [], towards: [], across: [], tint: [], skin: [], index: [] };
  const materialOf = (s) => {
    const key = s.draw ? s : JSON.stringify([s.rough, s.metal, s.glow, s.glow ? s.colour : 0, s.see, s.clear, s.both]);
    if (!had.has(key)) {
      const files = { colour: null, relief: null, surface: null, glow: null };
      for (const [k, p] of Object.entries(picturesOf(s))) {
        const same = pictures.findIndex((q) => q.bytes.length === p.bytes.length && q.bytes.every((b, i) => b === p.bytes[i]));
        files[k] = same < 0 ? pictures.push({ name: `${s.name} ${k}`, ...p }) - 1 : same;
      }
      had.set(key, materials.push({ ...plainMaterial(s.name), colour: [1, 1, 1, s.see === 'through' ? s.clear : 1], metal: files.surface === null ? s.metal : 1, rough: files.surface === null ? s.rough : 1, glow: lightOf(s.colour).map((x) => x * s.glow), see: s.see, both: s.both, files, rasters: rastersOf(s) }) - 1);
    }
    return had.get(key);
  };
  for (const [count, p] of form.pieces.entries()) {
    const s = p.skin ?? plainSkin, grain = s.grain && p.along, no = materialOf(s), own = s.draw ? [1, 1, 1] : lightOf(s.colour), n = p.at.length / 3, tint = new Float32Array(n * 4).fill(1);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) tint[i * 4 + k] = Math.min(1, own[k] * (p.tint ? p.tint[i * 3 + k] : 1));
    const flat = { ...p, towards: null, across: Float32Array.from(grain || p.across), tint }, q = p.lies ? byFace(flat) : directed({ ...flat, at: Float32Array.from(p.at), index: Uint32Array.from(p.index) }, p.crease);
    // a picture closes round a pipe; with grain, no two boards show the same piece of the tree
    const first = mesh.at.length / 3, fit = p.round ? whole(p.round / s.size) / p.round : 1 / s.size, k = grain ? [1 / s.size, fit] : [fit, 1 / s.size], off = s.grain ? [(count * 0.618) % 1, (count * 0.382) % 1] : [0, 0];
    for (let i = 0; i < q.at.length; i++) mesh.at.push(q.at[i]), mesh.towards.push(q.towards[i]);
    for (let i = 0; i < q.at.length / 3; i++) {
      mesh.across.push(q.across[i * 2] * k[0] + off[0], q.across[i * 2 + 1] * k[1] + off[1]);
      mesh.skin.push(no);
      for (let c = 0; c < 4; c++) mesh.tint.push(q.tint[i * 4 + c]);
    }
    for (const i of q.index) mesh.index.push(first + i);
  }
  return { mesh: { at: Float32Array.from(mesh.at), towards: Float32Array.from(mesh.towards), across: Float32Array.from(mesh.across), tint: Float32Array.from(mesh.tint), skin: Uint16Array.from(mesh.skin), index: Uint32Array.from(mesh.index) }, materials, pictures };
}
/** The file of a finished form. */
export const fileOf = ({ mesh, materials, pictures }, name = 'model') => glbOf({ mesh, materials, pictures, name });
