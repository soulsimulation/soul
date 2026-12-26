// A model in the workshop, whatever file it came from:
//   { pieces: [Piece], materials: [Material], pictures: [{ name, bytes, kind, width, height }], notes: [finding] }
//   Piece     { at: Float32Array (x y z, metres, y up), towards: Float32Array|null (directions), across: Float32Array|null
//               (places in the picture, u v), tint: Float32Array|null (r g b a), index: Uint32Array, material }
//   Material  { name, colour: [r g b a] (light, not screen values), metal, rough, glow: [r g b], see: 'solid'|'cut'|'through', cut,
//               both (seen from both sides), unlit, relief (strength), pictures: { colour, relief, surface, glow, shade } (indices or null) }
export const plainMaterial = (name = '') => ({
  name,
  colour: [0.8, 0.8, 0.8, 1],
  metal: 0,
  rough: 0.7,
  glow: [0, 0, 0],
  see: 'solid',
  cut: 0.5,
  both: false,
  unlit: false,
  relief: 1,
  pictures: { colour: null, relief: null, surface: null, glow: null, shade: null },
});

export const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
/** Column-major 4 x 4, as glTF writes them. */
export const times = (a, b) => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
export function place({ matrix, translation: [tx, ty, tz] = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: [sx, sy, sz] = [1, 1, 1] }) {
  if (Array.isArray(matrix) && matrix.length === 16) return matrix;
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + w * z) * sx,
    2 * (x * z - w * y) * sx,
    0,
    2 * (x * y - w * z) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + w * x) * sy,
    0,
    2 * (x * z + w * y) * sz,
    2 * (y * z - w * x) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}
export const turned = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
/** The piece moved by `m`: corners, directions (by the inverse transpose), and the winding when `m` mirrors. A new piece. */
export function moved(p, m) {
  const at = new Float32Array(p.at.length), d = turned(m);
  for (let i = 0; i < at.length; i += 3) {
    const x = p.at[i], y = p.at[i + 1], z = p.at[i + 2];
    at[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    at[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    at[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
  let towards = null, index = p.index;
  if (p.towards) {
    const s = d < 0 ? -1 : 1,
      c = [
        m[5] * m[10] - m[6] * m[9],
        m[6] * m[8] - m[4] * m[10],
        m[4] * m[9] - m[5] * m[8],
        m[2] * m[9] - m[1] * m[10],
        m[0] * m[10] - m[2] * m[8],
        m[1] * m[8] - m[0] * m[9],
        m[1] * m[6] - m[2] * m[5],
        m[2] * m[4] - m[0] * m[6],
        m[0] * m[5] - m[1] * m[4],
      ];
    towards = new Float32Array(at.length);
    for (let i = 0; i < at.length; i += 3) {
      const x = p.towards[i],
        y = p.towards[i + 1],
        z = p.towards[i + 2],
        a = s * (c[0] * x + c[3] * y + c[6] * z),
        b = s * (c[1] * x + c[4] * y + c[7] * z),
        e = s * (c[2] * x + c[5] * y + c[8] * z),
        l = Math.hypot(a, b, e) || 1;
      towards[i] = a / l;
      towards[i + 1] = b / l;
      towards[i + 2] = e / l;
    }
  }
  if (d < 0) {
    index = Uint32Array.from(index);
    for (let i = 0; i + 2 < index.length; i += 3) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
  return { ...p, at, towards, index };
}
/** `[lowest x y z, highest x y z]` of the corners that triangles use. */
export function boxOf(pieces) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { at, index } of pieces) {
    for (let i = 0; i < index.length; i++) {
      const v = index[i] * 3;
      for (let k = 0; k < 3; k++) {
        const x = at[v + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    }
  }
  return [lo, hi];
}
export const trianglesOf = (pieces) => pieces.reduce((n, p) => n + p.index.length / 3, 0);

/** So many faces at one corner are looked at one by one. Of more (the middle of a disc has thousands), those of nearly one direction count as one. */
const FACES_EACH = 48;
/** `[x y z length]` for the faces `faces[from]` to `faces[to]`, those within some 15 degrees of each other added together. */
function gathered(face, faces, from, to) {
  const by = new Map();
  for (let k = from; k < to; k++) {
    const g = faces[k] * 3, x = face[g], y = face[g + 1], z = face[g + 2], l = Math.hypot(x, y, z);
    if (!l) continue;
    const key = Math.round(x / l * 4) * 81 + Math.round(y / l * 4) * 9 + Math.round(z / l * 4), had = by.get(key);
    if (had) {
      had[0] += x;
      had[1] += y;
      had[2] += z;
    } else by.set(key, [x, y, z, 0]);
  }
  for (const sum of by.values()) sum[3] = Math.hypot(sum[0], sum[1], sum[2]);
  return [...by.values()];
}

/**
 * How the corners of `index` face by the shape alone: `(i) => [x, y, z]` for the corner at place `i` of the list, from the faces that meet
 * there under `crease` degrees; large faces count more.
 */
export function facing(at, index, crease = 40) {
  const n = index.length / 3, face = facesOf(at, index), same = new Map(), root = new Uint32Array(at.length / 3);
  for (let v = 0; v < root.length; v++) {
    const k = `${Math.fround(at[v * 3])},${Math.fround(at[v * 3 + 1])},${Math.fround(at[v * 3 + 2])}`;
    const r = same.get(k);
    if (r === undefined) {
      same.set(k, v);
      root[v] = v;
    } else root[v] = r;
  }
  const first = new Uint32Array(root.length + 1);
  for (const v of index) first[root[v] + 1]++;
  for (let i = 0; i < root.length; i++) first[i + 1] += first[i];
  const put = first.slice(), faces = new Uint32Array(n * 3);
  for (let i = 0; i < index.length; i++) faces[put[root[index[i]]]++] = Math.floor(i / 3);
  const crowds = new Map(), cos = Math.cos(crease * Math.PI / 180);
  return (i) => {
    const t = Math.floor(i / 3), r = root[index[i]], fx = face[t * 3], fy = face[t * 3 + 1], fz = face[t * 3 + 2], fl = Math.hypot(fx, fy, fz) || 1;
    let x = 0, y = 0, z = 0;
    const add = (gx, gy, gz, l) => {
      if (l && gx * fx + gy * fy + gz * fz >= cos * l * fl) {
        x += gx;
        y += gy;
        z += gz;
      }
    };
    if (first[r + 1] - first[r] > FACES_EACH) {
      let crowd = crowds.get(r);
      if (!crowd) crowds.set(r, crowd = gathered(face, faces, first[r], first[r + 1]));
      for (const g of crowd) add(...g);
      // Its own face always counts, also where the sum of its neighbours leans too far away.
      if (!x && !y && !z) [x, y, z] = [fx, fy, fz];
    } else {
      for (let k = first[r]; k < first[r + 1]; k++) {
        const g = faces[k] * 3;
        add(face[g], face[g + 1], face[g + 2], Math.hypot(face[g], face[g + 1], face[g + 2]));
      }
    }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  };
}
/** The direction of every triangle, as long as twice its area. */
export function facesOf(at, index) {
  const face = new Float32Array(index.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3,
      b = index[t + 1] * 3,
      c = index[t + 2] * 3,
      ux = at[b] - at[a],
      uy = at[b + 1] - at[a + 1],
      uz = at[b + 2] - at[a + 2],
      vx = at[c] - at[a],
      vy = at[c + 1] - at[a + 1],
      vz = at[c + 2] - at[a + 2];
    face[t] = uy * vz - uz * vy;
    face[t + 1] = uz * vx - ux * vz;
    face[t + 2] = ux * vy - uy * vx;
  }
  return face;
}

/** Directions for a piece that has none: smooth where faces meet under `crease` degrees, sharp beyond. Corners are split there. */
export function directed(p, crease = 40) {
  const { at, index } = p, way = facing(at, index, crease), outTo = [], outFrom = [], made = new Map(), next = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    const [x, y, z] = way(i),
      q = [Math.round(x * 511), Math.round(y * 511), Math.round(z * 511)],
      key = index[i] * 2 ** 30 + (q[0] + 512) * 2 ** 20 + (q[1] + 512) * 2 ** 10 + q[2] + 512;
    let v = Number.isSafeInteger(key) ? made.get(key) : undefined;
    if (v === undefined) {
      v = outFrom.length;
      made.set(key, v);
      outFrom.push(index[i]);
      outTo.push(x, y, z);
    }
    next[i] = v;
  }
  const pick = (a, k) => {
    if (!a) return null;
    const o = new Float32Array(outFrom.length * k);
    for (let i = 0; i < outFrom.length; i++) for (let c = 0; c < k; c++) o[i * k + c] = a[outFrom[i] * k + c];
    return o;
  };
  return { ...p, at: pick(at, 3), towards: Float32Array.from(outTo), across: pick(p.across, 2), tint: pick(p.tint, 4), index: next };
}
