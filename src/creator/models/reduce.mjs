// Fewer triangles. All materials are reduced in ONE mesh: where two of them meet, or where the picture is cut, the corners
// lie on the same place and move together, so no gap opens. The reduction itself is meshoptimizer's (vendor/).
import { MeshoptSimplifier } from './vendor/meshopt-simplifier.mjs';
import { directed, facesOf, facing } from './model.mjs';
import { apart, Shape } from './measure.mjs';

/** Numbers things from 0 on in the order they come, by keys of `wide` whole numbers: the same key, the same number. `most`: how many there can be. */
function numbers(most, wide) {
  let slots = 1, count = 0;
  while (slots < most * 2) slots *= 2;
  const table = new Int32Array(slots).fill(-1), keys = new Int32Array(most * wide);
  return (key) => {
    let h = 2166136261;
    for (let k = 0; k < wide; k++) {
      h = Math.imul(h ^ key[k], 16777619);
      h ^= h >>> 13;
    }
    for (h = (h >>> 0) & (slots - 1);; h = (h + 1) & (slots - 1)) {
      const o = table[h];
      if (o < 0) {
        table[h] = count;
        keys.set(key, count * wide);
        return count++;
      }
      let k = 0;
      while (k < wide && keys[o * wide + k] === key[k]) k++;
      if (k === wide) return o;
    }
  };
}

/** One mesh of all pieces, equal corners made one: `{ at, towards, across, tint, skin (material of each corner), index }`. */
export function joined(pieces, size) {
  const list = pieces.map((p) => (p.towards ? p : directed(p))),
    n = list.reduce((s, p) => s + p.at.length / 3, 0),
    m = list.reduce((s, p) => s + p.index.length, 0),
    has = { across: list.some((p) => p.across), tint: list.some((p) => p.tint) };
  const at = new Float32Array(n * 3),
    towards = new Float32Array(n * 3),
    across = has.across ? new Float32Array(n * 2) : null,
    tint = has.tint ? new Float32Array(n * 4).fill(1) : null,
    skin = new Uint32Array(n),
    index = new Uint32Array(m);
  let count = 0, tri = 0;
  const grid = 1 / (size * 1e-6 || 1e-9), numberOf = numbers(n, 11);
  for (const p of list) {
    const map = new Uint32Array(p.at.length / 3), key = new Int32Array(11);
    for (let v = 0; v < map.length; v++) {
      for (let k = 0; k < 3; k++) {
        key[k] = Math.round(p.at[v * 3 + k] * grid);
        key[3 + k] = Math.round(p.towards[v * 3 + k] * 256);
      }
      key[6] = p.across ? Math.round(p.across[v * 2] * 16384) : 0;
      key[7] = p.across ? Math.round(p.across[v * 2 + 1] * 16384) : 0;
      key[8] = p.tint
        ? (Math.round(p.tint[v * 4] * 255) << 16) | (Math.round(p.tint[v * 4 + 1] * 255) << 8) | Math.round(p.tint[v * 4 + 2] * 255)
        : 0xffffff;
      key[9] = p.tint ? Math.round(p.tint[v * 4 + 3] * 255) : 255;
      key[10] = p.material;
      const o = map[v] = numberOf(key);
      if (o < count) continue;
      for (let k = 0; k < 3; k++) {
        at[o * 3 + k] = p.at[v * 3 + k];
        towards[o * 3 + k] = p.towards[v * 3 + k];
      }
      if (p.across) {
        across[o * 2] = p.across[v * 2];
        across[o * 2 + 1] = p.across[v * 2 + 1];
      }
      if (p.tint) tint.set(p.tint.subarray(v * 4, v * 4 + 4), o * 4);
      skin[o] = p.material;
      count++;
    }
    for (let i = 0; i + 2 < p.index.length; i += 3) {
      const a = map[p.index[i]], b = map[p.index[i + 1]], c = map[p.index[i + 2]];
      if (a !== b && b !== c && a !== c) {
        index[tri++] = a;
        index[tri++] = b;
        index[tri++] = c;
      }
    }
  }
  const whole = {
    at: at.slice(0, count * 3),
    towards: towards.slice(0, count * 3),
    across: across?.slice(0, count * 2) ?? null,
    tint: tint?.slice(0, count * 4) ?? null,
    skin: skin.slice(0, count),
    index: index.slice(0, tri),
  };
  return settle(whole, grid);
}
/** Corners that lie on one place to within a hair get exactly one place, so that the reduction sees them as neighbours; faces that say the same thing twice go. */
function settle(mesh, grid) {
  const { at, index } = mesh, count = at.length / 3, root = new Uint32Array(count), first = new Uint32Array(count), key = new Int32Array(3), placeOf = numbers(count, 3), faceOf = numbers(index.length / 3, 3);
  let places = 0, faces = 0, n = 0;
  for (let v = 0; v < count; v++) {
    for (let k = 0; k < 3; k++) key[k] = Math.round(at[v * 3 + k] * grid);
    const o = placeOf(key);
    if (o === places) first[places++] = v;
    else at.copyWithin(v * 3, first[o] * 3, first[o] * 3 + 3);
    root[v] = first[o];
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = root[index[i]], b = root[index[i + 1]], c = root[index[i + 2]];
    if (a === b || b === c || a === c) continue;
    // The same three in the same turn, whichever comes first.
    [key[0], key[1], key[2]] = a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b];
    if (faceOf(key) < faces) continue;
    faces++;
    index[n++] = index[i];
    index[n++] = index[i + 1];
    index[n++] = index[i + 2];
  }
  mesh.places = places;
  mesh.index = index.slice(0, n);
  // How large the loose part is that each corner belongs to: a screw that goes is a loss of a screw, however far it lay from the rest.
  const up = Uint32Array.from(root),
    top = (v) => {
      while (up[v] !== v) {
        up[v] = up[up[v]];
        v = up[v];
      }
      return v;
    };
  for (let i = 0; i < n; i += 3) {
    const a = top(mesh.index[i]);
    up[top(mesh.index[i + 1])] = a;
    up[top(mesh.index[i + 2])] = a;
  }
  const box = new Map();
  for (let v = 0; v < up.length; v++) {
    const r = top(v);
    let b = box.get(r);
    if (!b) box.set(r, b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    for (let k = 0; k < 3; k++) {
      const x = at[v * 3 + k];
      if (x < b[k]) b[k] = x;
      if (x > b[k + 3]) b[k + 3] = x;
    }
  }
  mesh.reach = new Float32Array(up.length);
  mesh.middle = new Float32Array(up.length * 3);
  let largest = 0;
  for (let v = 0; v < up.length; v++) {
    const b = box.get(top(v));
    mesh.reach[v] = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]);
    for (let k = 0; k < 3; k++) mesh.middle[v * 3 + k] = (b[k] + b[k + 3]) / 2;
    if (mesh.reach[v] > largest) largest = mesh.reach[v];
  }
  const weight = mesh.reach.map((r) => shareOf(r, largest));
  mesh.weight = weight.some((w) => w > 1.01) ? weight : null;
  return mesh;
}
/**
 * By how much a loose part counts more than its size says: a face is looked at from nearby, the stage it stands on from afar. A part
 * a quarter as large as the largest counts double; from a 64th on it stays at eight times, or every screw would keep its thread.
 */
const shareOf = (reach, largest) => Math.min(Math.sqrt(largest / Math.max(reach, 1e-9)), 8);
/** The corners with each loose part as large, about its own middle, as it counts (`by`: 1 in full, 0 not at all): what the reducer sees. It gives back triangles, never places. */
function asItCounts({ at, weight, middle }, by) {
  if (!weight || !by) return at;
  return at.map((x, i) => middle[i] + (x - middle[i]) * weight[Math.floor(i / 3)] ** by);
}
/** Only the corners that triangles still use, in the order they are used (kind to the graphics card's own memory). */
export function tidy(mesh, index) {
  const map = new Int32Array(mesh.at.length / 3).fill(-1), from = [], next = new Uint32Array(index.length);
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (map[v] < 0) {
      map[v] = from.length;
      from.push(v);
    }
    next[i] = map[v];
  }
  const pick = (a, k, Kind = Float32Array) => {
    if (!a) return null;
    const o = new Kind(from.length * k);
    for (let i = 0; i < from.length; i++) for (let c = 0; c < k; c++) o[i * k + c] = a[from[i] * k + c];
    return o;
  };
  return {
    at: pick(mesh.at, 3),
    towards: pick(mesh.towards, 3),
    across: pick(mesh.across, 2),
    tint: pick(mesh.tint, 4),
    skin: pick(mesh.skin, 1, Uint32Array),
    lean: pick(mesh.lean, 1),
    weight: pick(mesh.weight, 1),
    index: next,
    ...(mesh.mixed ? { mixed: mesh.mixed } : {}),
  };
}

const placeOf = (at, v) => `${at[v * 3]},${at[v * 3 + 1]},${at[v * 3 + 2]}`;
/** Every triangle of one material: a corner that came over from another gets a twin with this one's. Changes `index`; gives the mesh with the twins added. */
function oneSkin(mesh, index, places) {
  const { skin } = mesh, twins = new Map(), from = [], n = skin.length;
  let mixed = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [skin[index[i]], skin[index[i + 1]], skin[index[i + 2]]];
    if (a === b && b === c) continue;
    mixed++;
    const s = b === c ? b : a;
    for (let k = 0; k < 3; k++) {
      const v = index[i + k];
      if (skin[v] === s) continue;
      const key = `${v}/${s}`;
      let t = twins.get(key);
      if (t === undefined) {
        t = places.get(placeOf(mesh.at, v)).find((x) => skin[x] === s);
        if (t === undefined) {
          t = n + from.length;
          from.push([v, s]);
        }
        twins.set(key, t);
      }
      index[i + k] = t;
    }
  }
  if (!mixed) return mesh;
  const more = (a, k, Kind = Float32Array) => {
      if (!a) return null;
      const o = new Kind(a.length + from.length * k);
      o.set(a);
      from.forEach(([v], i) => o.set(a.subarray(v * k, v * k + k), a.length + i * k));
      return o;
    },
    out = {
      at: more(mesh.at, 3),
      towards: more(mesh.towards, 3),
      across: more(mesh.across, 2),
      tint: more(mesh.tint, 4),
      skin: more(skin, 1, Uint32Array),
      lean: more(mesh.lean, 1),
      weight: more(mesh.weight, 1),
      index,
      mixed,
    };
  from.forEach(([, s], i) => {
    out.skin[n + i] = s;
  });
  return out;
}

/** The angle in degrees between a corner's direction and the face it belongs to. */
const between = (towards, v, face, t) => {
  const [a, b, c] = [towards[v * 3], towards[v * 3 + 1], towards[v * 3 + 2]],
    l = Math.hypot(a, b, c) * Math.hypot(face[t], face[t + 1], face[t + 2]);
  return l ? Math.acos(Math.max(Math.min((a * face[t] + b * face[t + 1] + c * face[t + 2]) / l, 1), -1)) * 180 / Math.PI : 0;
};
/** How far each corner's direction leans from the faces it belongs to, at most. */
function leaning({ at, towards, index }) {
  const face = facesOf(at, index), lean = new Float32Array(at.length / 3);
  for (let i = 0; i < index.length; i++) lean[index[i]] = Math.max(lean[index[i]], between(towards, index[i], face, i - i % 3));
  return lean;
}
/** A corner was lit flat when it leaned less than this from its faces, in degrees; it may lean as much as `LEAN` afterwards. */
const FLAT = 1, LEAN = 15;
/**
 * The reduction moves faces, not directions: a flat tile that lost its bevel would be lit as if it were bent. Where a corner was lit
 * flat in the original and leans clearly now, its direction is taken from the faces as they are. A round or rough surface keeps
 * the directions of the original: they say more than its few large faces do.
 */
function relit(mesh) {
  const { at, towards, index, lean } = mesh, face = facesOf(at, index), n = at.length / 3, from = [], ways = [], made = new Map();
  let way = null;
  for (let i = 0; i < index.length; i++) {
    const v = index[i];
    if (lean[v] > FLAT || between(towards, v, face, i - i % 3) <= LEAN) continue;
    way ??= facing(at, index.slice());
    const [x, y, z] = way(i), key = `${v},${Math.round(x * 511)},${Math.round(y * 511)},${Math.round(z * 511)}`;
    let to = made.get(key);
    if (to === undefined) {
      made.set(key, to = n + from.length);
      from.push(v);
      ways.push(x, y, z);
    }
    index[i] = to;
  }
  if (!from.length) return mesh;
  const more = (a, k, Kind = Float32Array) => {
    if (!a) return null;
    const o = new Kind(a.length + from.length * k);
    o.set(a);
    from.forEach((v, i) => o.set(a.subarray(v * k, v * k + k), a.length + i * k));
    return o;
  };
  const all = {
    ...mesh,
    at: more(at, 3),
    towards: more(towards, 3),
    across: more(mesh.across, 2),
    tint: more(mesh.tint, 4),
    skin: more(mesh.skin, 1, Uint32Array),
    lean: more(lean, 1),
    weight: more(mesh.weight, 1),
  };
  all.towards.set(ways, n * 3);
  return tidy(all, index);
}

const P = ['Prune'],
  PQ = ['Prune', 'Permissive'],
  STEPS = [[0.0005, P, 1], [0.002, P, 1], [0.006, P, 1], [0.006, PQ, 1], [0.02, PQ, 2], [0.06, PQ, 2], [0.2, PQ, 0], [0.5, PQ, 0]];
/** Of each mesh, by `by`: the first step that came down to a goal, `{ goal, step }`. Not on the mesh itself: a copy with other weights goes another way. */
const begun = new WeakMap();
/** `mesh` with about `triangles` triangles. What must not shift much is weighed: directions, tints, and the picture by how far it would slide. */
export async function reduced(mesh, triangles, size, { steps = STEPS, by = 1 } = {}) {
  await MeshoptSimplifier.ready;
  const n = mesh.at.length / 3, { at, index } = mesh;
  if (index.length / 3 <= triangles) return mesh;
  mesh.lean ??= leaning(mesh);
  const parts = [[mesh.towards, 3, 0.4]];
  if (mesh.tint) parts.push([mesh.tint, 4, 0.6]);
  if (mesh.across) {
    let world = 0, flat = 0;
    const u = mesh.across;
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i],
        b = index[i + 1],
        c = index[i + 2],
        e = [0, 1, 2].map((k) => at[b * 3 + k] - at[a * 3 + k]),
        f = [0, 1, 2].map((k) => at[c * 3 + k] - at[a * 3 + k]);
      world += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
      flat += Math.abs((u[b * 2] - u[a * 2]) * (u[c * 2 + 1] - u[a * 2 + 1]) - (u[c * 2] - u[a * 2]) * (u[b * 2 + 1] - u[a * 2 + 1]));
    }
    if (flat > 0) parts.push([u, 2, Math.min(Math.sqrt(world / flat) / size, 20)]);
  }
  const wide = parts.reduce((s, p) => s + p[1], 0), weights = parts.flatMap(([, k, w]) => new Array(k).fill(w)), extra = new Float32Array(n * wide);
  let o = 0;
  for (const [a, k] of parts) {
    for (let v = 0; v < n; v++) for (let c = 0; c < k; c++) extra[v * wide + o + c] = a[v * k + c];
    o += k;
  }
  // Where two materials meet, the corner keeps its two sides even when seams may otherwise be crossed; around a window (`mesh.clear`: the see-through materials) for longest.
  const places = new Map(), hold = new Uint8Array(n), pane = new Uint8Array(n), clear = mesh.clear ?? new Set();
  for (let v = 0; v < n; v++) {
    const k = placeOf(at, v), f = places.get(k);
    if (f === undefined) places.set(k, [v]);
    else {
      if (mesh.skin[f[0]] !== mesh.skin[v]) {
        hold[v] = 2;
        for (const x of f) hold[x] = 2;
        if (clear.has(mesh.skin[f[0]]) !== clear.has(mesh.skin[v])) {
          pane[v] = 2;
          for (const x of f) pane[x] = 2;
        }
      }
      f.push(v);
    }
  }
  // Allowed error by steps: small loose parts may only go when they are smaller than the step, and a wide permission is asked for last.
  const goal = Math.floor(triangles) * 3;
  const seen = asItCounts(mesh, by);
  // A step that did not come down to one goal does not come down to a smaller one.
  if (!begun.has(mesh)) begun.set(mesh, new Map());
  const begins = steps === STEPS ? begun.get(mesh) : new Map(), known = begins.get(by), begin = known && goal <= known.goal ? known.step : 0;
  const stepped = (from, at, goal, first = 0) => {
    let best = from;
    for (const [k, [error, flags, held]] of steps.entries()) {
      if (best.length <= goal) break;
      if (k < first) continue;
      const [next] = MeshoptSimplifier.simplifyWithAttributes(from, at, 3, extra, wide, weights, [null, hold, pane][held], goal, error, flags);
      if (next.length && next.length < best.length) best = next;
      if (from === index && next.length && next.length <= goal) begins.set(by, { goal, step: k });
    }
    return best;
  };
  let best = stepped(index, seen, goal, begin);
  // Taken evenly, a thousand screws go in one step and leave much of the room unused: what the large parts leave is the small ones'.
  if (!by && mesh.weight && best.length < goal * 0.9) {
    const large = best.filter((_, i) => mesh.weight[best[i - i % 3]] < SMALL),
      small = stepped(index.filter((_, i) => mesh.weight[index[i - i % 3]] >= SMALL), asItCounts(mesh, 1), goal - large.length);
    if (large.length && small.length > best.length - large.length && small.length + large.length <= goal) {
      const both = new Uint32Array(large.length + small.length);
      both.set(large);
      both.set(small, large.length);
      best = both;
    }
  }
  if (best.length > goal) {
    const [next] = MeshoptSimplifier.simplifySloppy(index, seen, 3, null, goal, 1);
    if (next.length) return { ...relit(tidy(oneSkin(mesh, next, places), next)), rough: true };
  }
  return relit(tidy(oneSkin(mesh, best === index ? index.slice() : best, places), best));
}

/** The large parts alone: each at least about half as large as the largest. */
/** A loose part that counts so much more than its size (`weight`) is a small one. */
const SMALL = 1.5;
const largeOf = (mesh) => tidy({ ...mesh, weight: null }, mesh.index.filter((_, i) => mesh.weight[mesh.index[i - i % 3]] < SMALL));
/**
 * As near as `triangles` triangles come, where that is too few for all: `{ mesh, by }`, `by` for `reduced`. The small parts keep
 * their share as long as the large ones, measured alone, pay at most half again for it, or still look the same. Else they get what
 * the large ones leave: a thousand screws would take nearly all from the machine they hold together. `full`: `reduced` with `by: 1`, for one who has it.
 */
export async function shared(mesh, triangles, size, target, { turn = 3, full = null } = {}) {
  const even = await reduced(mesh, triangles, size, { by: 0 });
  if (!mesh.weight) return { mesh: even, by: 0 };
  full ??= await reduced(mesh, triangles, size, { by: 1 });
  const large = largeOf(mesh), wasShape = new Shape(large),
    least = { nearly: target.shift * size, most: target.shift * size * 4, turned: turn },
    off = (m, limits) => {
      const l = largeOf(m);
      return l.index.length ? apart(large, l, { wasShape, points: 6_000, limits }) : { nearly: Infinity, most: Infinity, turned: Infinity };
    },
    was = off(even, null), may = Object.fromEntries(Object.entries(least).map(([k, l]) => [k, Math.max(was[k] * 1.5, l)])), now = off(full, may);
  return now && Object.entries(may).every(([k, l]) => now[k] <= l) ? { mesh: full, by: 1 } : { mesh: even, by: 0 };
}

/**
 * The fewest triangles that still look the same: from the most the target allows, halved as long as 99 of 100 places stay
 * within the target's `shift`, none goes beyond four times that (a thin pipe is little surface, but it is seen), and the surface's direction within `turn` degrees.
 * A loose part that is small beside the largest has a smaller `shift`, by as much as it counts more. `{ mesh, by }`: `by` as `shared` gives it, null where the target holds.
 */
export async function fitted(mesh, target, size, { turn = 3, wasShape = new Shape(mesh) } = {}) {
  const most = Math.min(target.triangles, mesh.index.length / 3),
    good = (m) => {
      if (m === mesh) return true;
      const nowShape = new Shape(m), same = (weighted) => {
        const limits = { nearly: target.shift * size, most: target.shift * size * 4 }, x = apart(mesh, m, { wasShape, nowShape, weighted, limits });
        return x !== null && x.nearly <= limits.nearly && x.most <= limits.most && x.turned <= turn;
      };
      return same(false) && (!mesh.weight || same(true));
    };
  let now = await reduced(mesh, most, size);
  if (!good(now)) return shared(mesh, most, size, target, { turn, full: now });
  for (let want = most * 0.7; want >= 200; want *= 0.7) {
    const next = await reduced(mesh, want, size);
    if (next.rough || next.index.length >= now.index.length) break;
    if (!good(next)) break;
    now = next;
  }
  return { mesh: now, by: null };
}
