// OBJ and its MTL into the workshop's model. An OBJ says neither its unit nor which way is up; both are told, and the owner
// answers when it matters. Everything is counted as it is read: the file says nowhere how much is coming.
import { readFileSync } from 'node:fs';
import { COLOURS, lastOf, PICTURE } from './beside.mjs';
import { READS } from './limits.mjs';
import { plainMaterial } from './model.mjs';
import { pictureOf } from './pictures.mjs';
import { finding, nameOf, problem, reading, stoodIn, tooMuch } from './problem.mjs';
import { mended } from './read-gltf.mjs';

const CR = 13, LF = 10, SPACE = 32, TAB = 9, SLASH = 47, MINUS = 45, HASH = 35, NEXT = 92;
/** Lists of colours one file may name, and how long one may be. */
const LISTS = 20, LIST_BYTES = 8_000_000;
/** A growing plain array. */
class Row {
  constructor(Kind, what, most) {
    Object.assign(this, { a: new Kind(256), n: 0, what, most });
  }
  push(x) {
    if (this.n === this.a.length) {
      if (this.n > this.most) throw tooMuch(this.what, this.n, this.most);
      const b = new this.a.constructor(this.n * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = x;
  }
}
/** A screen value (sRGB) as light. */
export const toLight = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const share = (x, otherwise) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : otherwise);

/**
 * The triangles of a flat face with a dent (a gable, an L): its ears cut off one by one, as places in `corners`. Null when it
 * has no dent, or when finding them is too much work (`work.left`): then it is a fan from its first corner.
 */
export function cutFace(at, corners, work) {
  const n = corners.length;
  if (n < 4 || n > 400) return null;
  const x = (i, k) => at[corners[i] * 3 + k], up = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    up[0] += (x(i, 1) - x(j, 1)) * (x(i, 2) + x(j, 2));
    up[1] += (x(i, 2) - x(j, 2)) * (x(i, 0) + x(j, 0));
    up[2] += (x(i, 0) - x(j, 0)) * (x(i, 1) + x(j, 1));
  }
  const long = up.map(Math.abs), most = long.indexOf(Math.max(...long)), s = Math.sign(up[most]);
  if (!s) return null;
  const [p, q] = [[1, 2], [2, 0], [0, 1]][most],
    side = (a, b, c) => s * ((x(b, p) - x(a, p)) * (x(c, q) - x(a, q)) - (x(b, q) - x(a, q)) * (x(c, p) - x(a, p)));
  const left = corners.map((_, i) => i);
  if (left.every((i) => side((i + n - 1) % n, i, (i + 1) % n) >= 0)) return null;
  const out = [];
  while (left.length > 3) {
    const m = left.length;
    let ear = -1;
    for (let i = 0; i < m && ear < 0; i++) {
      if ((work.left -= m) < 0) return null;
      const a = left[(i + m - 1) % m], b = left[i], c = left[(i + 1) % m];
      if (side(a, b, c) <= 0) continue;
      if (left.every((d) => d === a || d === b || d === c || !(side(a, b, d) >= 0 && side(b, c, d) >= 0 && side(c, a, d) >= 0))) ear = i;
    }
    if (ear < 0) return null;
    out.push(left[(ear + m - 1) % m], left[ear], left[(ear + 1) % m]);
    left.splice(ear, 1);
  }
  return [...out, ...left];
}

export const readObj = (path, beside) => reading(() => objOf(readFileSync(path), beside));
/** The model of an OBJ's bytes; `beside` reads the files that belong to it. */
export function objOf(b, beside) {
  const notes = [],
    row = (Kind, what, parts, most) => new Row(Kind, what, parts * most),
    V = row(Float32Array, 'its corners', 3, READS.corners),
    T = row(Float32Array, 'its places on pictures', 2, READS.corners),
    N = row(Float32Array, 'its directions', 3, READS.corners),
    C = row(Float32Array, 'its colours', 3, READS.corners),
    materials = [],
    byName = new Map(),
    lists = new Set(),
    groups = new Map(),
    work = { left: 200_000_000 };
  let tinted = false, now = null, line = 0, triangles = 0;
  const broken = (what) => problem('file.unreadable', `line ${line} of the OBJ ${what}`);
  const group = (name) => {
    let g = groups.get(name);
    if (!g) {
      if (materials.length >= READS.materials) throw tooMuch('its materials', materials.length + 1, READS.materials);
      byName.set(name, materials.length);
      materials.push(plainMaterial(nameOf(name, 'no material')));
      groups.set(name, g = { corner: row(Int32Array, 'its triangles', 9, READS.triangles), material: materials.length - 1 });
    }
    return g;
  };
  const word = [], ends = [];
  const number = (k) => {
    const x = k < word.length ? Math.fround(Number(b.latin1Slice(word[k], ends[k]))) : NaN;
    if (!Number.isFinite(x)) throw broken('holds no number where one should be');
    return x;
  };
  /** `7/2/3` as places in the three lists, from 0; -1 for one not given. A negative number counts back from the last. */
  const corner = (k) => {
    const at = [-1, -1, -1], have = [V.n / 3, T.n / 2, N.n / 3];
    let part = 0, value = 0, minus = false, seen = false;
    for (let q = word[k]; q <= ends[k]; q++) {
      const c = q < ends[k] ? b[q] : SLASH;
      if (c === SLASH) {
        if (seen && part < 3) at[part] = minus ? have[part] - value : value - 1;
        part++;
        value = 0;
        minus = seen = false;
      } else if (c === MINUS) minus = true;
      else if (c >= 48 && c <= 57) {
        value = value * 10 + c - 48;
        seen = true;
      } else throw broken('holds no number where one should be');
    }
    if (!(at[0] >= 0 && at[0] < have[0])) throw broken('names a corner it does not have');
    for (const i of [1, 2]) if (!(at[i] >= 0 && at[i] < have[i])) at[i] = -1;
    return at;
  };
  for (let p = 0; p < b.length;) {
    line++;
    word.length = ends.length = 0;
    // One line; a long one may go on after a backslash at its end.
    for (let more = true; more;) {
      let e = b.indexOf(LF, p);
      if (e < 0) e = b.length;
      let stop = e;
      while (stop > p && (b[stop - 1] === CR || b[stop - 1] === SPACE)) stop--;
      more = stop > p && b[stop - 1] === NEXT && e < b.length;
      if (more) stop--;
      for (let q = p; q < stop;) {
        while (q < stop && (b[q] === SPACE || b[q] === TAB)) q++;
        if (q >= stop || (b[q] === HASH && !word.length)) break;
        const s = q;
        while (q < stop && b[q] !== SPACE && b[q] !== TAB) q++;
        word.push(s);
        ends.push(q);
      }
      p = e + 1;
    }
    if (!word.length) continue;
    const key = b.latin1Slice(word[0], Math.min(ends[0], word[0] + 12)),
      rest = () => (word.length > 1 ? b.toString('utf8', word[1], Math.min(ends.at(-1), word[1] + 1000)).trim() : '');
    if (key === 'v') {
      for (let k = 1; k < 4; k++) V.push(number(k));
      if (word.length >= 7) {
        tinted = true;
        while (C.n < V.n - 3) C.push(1);
        for (let k = 4; k < 7; k++) C.push(share(number(k), 1));
      }
    } else if (key === 'vt') {
      T.push(number(1));
      T.push(word.length > 2 ? number(2) : 0);
    } else if (key === 'vn') {
      for (let k = 1; k < 4; k++) N.push(number(k));
    } else if (key === 'f') {
      now ??= group('');
      const face = [];
      for (let k = 1; k < word.length; k++) face.push(corner(k));
      if (face.length < 3) continue;
      triangles += face.length - 2;
      if (triangles > READS.triangles) throw tooMuch('its triangles', triangles, READS.triangles);
      const put = (i) => {
        for (const x of face[i]) now.corner.push(x);
      };
      const cut = face.length > 3 ? cutFace(V.a, face.map((c) => c[0]), work) : null;
      if (cut) cut.forEach(put);
      else for (let k = 2; k < face.length; k++) [0, k - 1, k].forEach(put);
    } else if (key === 'usemtl') now = group(rest());
    else if (key === 'mtllib' && rest()) lists.add(rest());
  }
  if (tinted) { while (C.n < V.n) C.push(1); }

  const pictures = new ObjPictures(beside, notes);
  if (lists.size > LISTS) throw tooMuch('its lists of colours', lists.size, LISTS);
  for (const list of lists) {
    const bytes = pictures.file(list, COLOURS);
    if (!bytes) continue;
    if (bytes.length > LIST_BYTES) throw tooMuch('its list of colours, in bytes', bytes.length, LIST_BYTES);
    readMtl(bytes.toString('utf8'), byName, materials, pictures, notes);
  }

  const pieces = [];
  for (const { corner: { a, n: long }, material } of groups.values()) {
    if (long) pieces.push(pieceOf(a, long / 3, { V, T, N, C: tinted ? C : null }, material, materials[material].name));
  }
  if (!pieces.length) throw problem('file.empty', 'it holds no triangles');
  notes.push(finding('up.assumed', 'y', { answer: '--up z', fixed_by_convert: false }));
  return { pieces, materials, pictures: pictures.list, notes, unit: 'unsaid', up: 'unsaid' };
}

/** One corner of ours for every different place/picture place/direction, in the order they come. */
function pieceOf(c, n, { V, T, N, C }, material, name) {
  // A table with free places: a corner with ten thousand picture places costs no more than ten thousand corners.
  let size = 16;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), from = new Int32Array(n), index = new Uint32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    const v = c[i * 3], t = c[i * 3 + 1], q = c[i * 3 + 2];
    let h = Math.imul(v, 0x9e3779b1) ^ Math.imul(t + 1, 0x85ebca6b) ^ Math.imul(q + 1, 0xc2b2ae35);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    for (let k = (h ^ (h >>> 13)) & (size - 1);; k = (k + 1) & (size - 1)) {
      const had = table[k];
      if (had < 0) {
        from[count] = i * 3;
        index[i] = table[k] = count++;
        break;
      }
      const f = from[had];
      if (c[f] === v && c[f + 1] === t && c[f + 2] === q) {
        index[i] = had;
        break;
      }
    }
  }
  const at = new Float32Array(count * 3),
    across = T.n ? new Float32Array(count * 2) : null,
    towards = N.n ? new Float32Array(count * 3) : null,
    tint = C ? new Float32Array(count * 4).fill(1) : null;
  let directions = 0;
  for (let k = 0; k < count; k++) {
    const v = c[from[k]] * 3, t = c[from[k] + 1] * 2, q = c[from[k] + 2] * 3;
    for (let j = 0; j < 3; j++) {
      at[k * 3 + j] = V.a[v + j];
      if (tint) tint[k * 4 + j] = toLight(C.a[v + j]);
      if (towards && q >= 0) towards[k * 3 + j] = N.a[q + j];
    }
    if (q >= 0) directions++;
    if (across && t >= 0) {
      across[k * 2] = T.a[t];
      across[k * 2 + 1] = 1 - T.a[t + 1];
    }
  }
  return { at, towards: directions ? mended(at, towards, index) : null, across, tint, index, material, name };
}

/** The pictures and lists an OBJ names. Often it names its maker's own folder: the same file name beside the model is what is meant. */
class ObjPictures {
  constructor(beside, notes) {
    Object.assign(this, { beside, notes, list: [], had: new Map() });
  }
  file(name, kinds) {
    const own = lastOf(name);
    for (const n of new Set([name, own])) {
      try {
        const bytes = this.beside.read(n, kinds, 'the OBJ');
        if (bytes) return bytes;
      } catch (e) {
        if (e.code !== 'file.outside') throw e;
      }
    }
    const near = kinds === PICTURE ? this.beside.picture(own) : null;
    if (near?.as) this.notes.push(stoodIn(own, near.as));
    if (near) return near.bytes;
    this.notes.push(finding('picture.missing', 1, { fixed_by_convert: 'ask', answer: '--without-pictures', where: nameOf(own, 'without a name') }));
    return null;
  }
  at(name) {
    if (this.had.has(name)) return this.had.get(name);
    if (this.had.size >= READS.pictures) throw tooMuch('its pictures', this.had.size + 1, READS.pictures);
    const bytes = this.file(name, PICTURE);
    let k = null;
    if (bytes) {
      k = this.list.findIndex((p) => p.bytes === bytes);
      if (k < 0) k = this.list.push(pictureOf(bytes, nameOf(lastOf(name), 'a picture'), name)) - 1;
    }
    this.had.set(name, k);
    return k;
  }
}

/** How many words follow each option of a picture (`-s 1 1 1`); the name comes after them, and may hold spaces. */
const OPTIONS = {
  '-s': 3,
  '-o': 3,
  '-t': 3,
  '-mm': 2,
  '-bm': 1,
  '-blendu': 1,
  '-blendv': 1,
  '-clamp': 1,
  '-boost': 1,
  '-cc': 1,
  '-texres': 1,
  '-imfchan': 1,
  '-type': 1,
  '-colorspace': 1,
};
function pictureName(words) {
  let i = 0;
  while (i < words.length - 1 && Object.hasOwn(OPTIONS, words[i])) {
    const most = OPTIONS[words[i++]];
    for (let n = most; n > 0 && i < words.length - 1 && (most === 1 || Number.isFinite(Number(words[i]))); n--) i++;
  }
  return words.slice(i).join(' ');
}

/**
 * Roughness from the old shine number (Ns). Blender writes it by a rule of its own and says so in the first line; else it is
 * the exponent of a highlight (Blinn and Phong), and a roughness is the fourth root of what that is in today's terms.
 */
const roughOf = (shine, byBlender) => share(Math.max(byBlender ? 1 - Math.sqrt(shine / 1000) : (2 / (shine + 2)) ** 0.25, 0.05), 0.7);

function readMtl(text, byName, materials, pictures, notes) {
  const byBlender = /^# Blender/.test(text);
  let m = null, shine = null, ruled = false, mask = null;
  const end = () => {
    if (m && shine !== null && !ruled) m.rough = roughOf(shine, byBlender);
    if (m && mask) {
      // Usually the colour picture itself, for its see-through parts. Another picture is not read yet, and that is told.
      m.see = 'cut';
      if (pictures.at(mask) !== m.pictures.colour) notes.push(finding('picture.mask-apart', 1, { fixed_by_convert: false, where: m.name }));
    }
    shine = mask = null;
    ruled = false;
  };
  for (const line of text.split(/\r?\n/)) {
    const [key, ...w] = line.slice(0, 2000).trim().split(/\s+/), n = w.slice(0, 8).map(Number), k = key.toLowerCase();
    if (!key || key.startsWith('#')) continue;
    if (k === 'newmtl') {
      end();
      m = materials[byName.get(w.join(' '))] ?? null;
      continue;
    }
    if (!m) continue;
    const colour = n.length >= 3 && n.slice(0, 3).every(Number.isFinite) ? n.slice(0, 3).map((x) => toLight(share(x, 0.8))) : null,
      picture = () => pictures.at(pictureName(w));
    if (k === 'kd' && colour) {
      // Beside a picture the plain colour is no more than a stand-in for it.
      if (m.pictures.colour === null) m.colour = [...colour, m.colour[3]];
    } else if (k === 'ke' && colour) m.glow = colour;
    else if (k === 'd' || k === 'tr') {
      const x = share(k === 'd' ? n.at(-1) : 1 - n[0], 1);
      // Nought is what broken exporters write for "solid": a material nobody can see is nobody's wish.
      if (x > 0.01 && x < 0.99) {
        m.colour[3] = x;
        m.see = 'through';
      }
    } else if (k === 'ns' && Number.isFinite(n[0])) shine = Math.max(n[0], 0);
    else if (k === 'pr' && Number.isFinite(n[0])) {
      m.rough = share(n[0], 0.7);
      ruled = true;
    } else if (k === 'pm') m.metal = share(n[0], 0);
    else if (k === 'map_kd') {
      m.pictures.colour = picture();
      if (m.pictures.colour !== null) m.colour = [1, 1, 1, m.colour[3]];
    } else if (k === 'map_ke') {
      m.pictures.glow = picture();
      if (m.pictures.glow !== null && !m.glow.some(Boolean)) m.glow = [1, 1, 1];
    } else if (k === 'norm' || k === 'map_kn') m.pictures.relief = picture();
    else if (k === 'map_d') mask = pictureName(w);
    else if (k === 'map_bump' || k === 'bump') notes.push(finding('picture.bump', 1, { fixed_by_convert: false, where: m.name }));
  }
  end();
}
