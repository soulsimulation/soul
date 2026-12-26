// The GLB container (binary glTF 2.0), and its numbers: read from any layout the format allows, written in one plain one.
import { READS } from './limits.mjs';
import { problem, tooMuch } from './problem.mjs';

const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const KIND = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const MOST = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

/** `{ json, bin }` of a GLB. */
export function openGlb(b) {
  const bad = (why) => {
    throw problem('file.unreadable', `the GLB does not read: ${why}`);
  };
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) bad('it does not begin as one');
  if (b.readUInt32LE(4) !== 2) throw problem('file.old-gltf', 'glTF 1: only version 2 is read');
  let json = null, bin = null;
  for (let p = 12; p + 8 <= b.length;) {
    const n = b.readUInt32LE(p), kind = b.readUInt32LE(p + 4), data = b.subarray(p + 8, p + 8 + n);
    if (data.length < n) bad('it ends too early');
    if (kind === JSON_CHUNK && !json) {
      if (n > READS.description) throw tooMuch('its description, in bytes', n, READS.description);
      try {
        json = JSON.parse(data.toString('utf8'));
      } catch {
        bad('its description is not JSON');
      }
    } else if (kind === BIN_CHUNK && !bin) bin = data;
    p += 8 + n + ((4 - (n % 4)) % 4);
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) bad('it has no description');
  return { json, bin: bin ?? Buffer.alloc(0) };
}

/** The same of a glTF file: its description alone, the data lies in or beside it. */
export function describedIn(b) {
  let json = null;
  try {
    json = JSON.parse(b.toString('utf8'));
  } catch {
    throw problem('file.unreadable', 'the glTF file is not JSON');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw problem('file.unreadable', 'it has no description');
  if (!String(json.asset?.version ?? '').startsWith('2')) throw problem('file.old-gltf', 'only glTF 2 is read');
  return { json, bin: Buffer.alloc(0) };
}

/** How many numbers may still be read out of a file: counted before the memory for them is taken. */
export class Room {
  constructor(left = READS.values) {
    this.left = left;
  }
  take(n) {
    if (!(n <= this.left)) throw tooMuch('its numbers', n, READS.values);
    this.left -= n;
  }
}
const wholeFrom = (x, least) => Number.isSafeInteger(x) && x >= least;

/** `accessor` as plain numbers (normalized integers as fractions): a Float32Array, or a Uint32Array for `whole`. */
export function numbers(json, buffers, index, { whole = false, room = new Room() } = {}) {
  const a = json.accessors?.[index], n = PARTS[a?.type], K = KIND[a?.componentType];
  const bad = (why) => {
    throw problem('file.unreadable', `accessor ${index} ${why}`);
  };
  if (!Number.isInteger(n) || typeof K !== 'function' || !wholeFrom(a.count, 1)) bad('does not read');
  const sparse = a.sparse ? a.sparse.count : 0;
  if (a.sparse && (!wholeFrom(sparse, 1) || sparse > a.count)) bad('has a wrong list of changes');
  /** Where `count` things of `parts` numbers lie, looked at before anything is taken for them. */
  const lies = (view, offset, count, KindOf, parts) => {
    const v = json.bufferViews?.[view],
      from = buffers[v?.buffer ?? 0],
      wide = KindOf?.BYTES_PER_ELEMENT * parts,
      step = v?.byteStride || wide,
      start = (v?.byteOffset ?? 0) + (offset ?? 0);
    if (!v || !from || !wide || !wholeFrom(v.byteOffset ?? 0, 0) || !wholeFrom(offset ?? 0, 0) || !wholeFrom(step, wide)) {
      bad('names data that is not there');
    }
    if (start + step * (count - 1) + wide > from.length) bad('runs past its data');
    return { from, step, start };
  };
  if (a.bufferView !== undefined) lies(a.bufferView, a.byteOffset, a.count, K, n);
  room.take(a.count * n);
  const out = whole ? new Uint32Array(a.count * n) : new Float32Array(a.count * n);
  const fill = (view, offset, count, KindOf, parts, put) => {
    const { from, step, start } = lies(view, offset, count, KindOf, parts), size = KindOf.BYTES_PER_ELEMENT;
    const data = new DataView(from.buffer, from.byteOffset, from.length),
      get = {
        1: KindOf === Int8Array ? 'getInt8' : 'getUint8',
        2: KindOf === Int16Array ? 'getInt16' : 'getUint16',
        4: KindOf === Float32Array ? 'getFloat32' : 'getUint32',
      }[size];
    if (step === size * parts && (from.byteOffset + start) % size === 0) {
      const plain = new KindOf(from.buffer, from.byteOffset + start, count * parts);
      for (let i = 0; i < plain.length; i++) put(i, plain[i]);
      return;
    }
    for (let i = 0, k = 0; i < count; i++) for (let c = 0; c < parts; c++, k++) put(k, data[get](start + i * step + c * size, true));
  };
  const most = a.normalized ? MOST[a.componentType] : 0, value = most ? (x) => Math.max(x / most, -1) : (x) => x;
  if (a.bufferView !== undefined) {
    fill(a.bufferView, a.byteOffset, a.count, K, n, (i, x) => {
      out[i] = value(x);
    });
  }
  if (a.sparse) {
    const at = new Uint32Array(sparse);
    fill(a.sparse.indices.bufferView, a.sparse.indices.byteOffset, sparse, KIND[a.sparse.indices.componentType], 1, (i, x) => {
      if (!(x < a.count)) bad('changes a number it does not have');
      at[i] = x;
    });
    fill(a.sparse.values.bufferView, a.sparse.values.byteOffset, sparse, K, n, (i, x) => {
      out[at[Math.floor(i / n)] * n + (i % n)] = value(x);
    });
  }
  return out;
}
export const partsOf = (accessor) => PARTS[accessor?.type] ?? 0;

/** Collects data and gives the GLB's bytes. Everything on 4 bytes, one buffer, one description. */
export class GlbWriter {
  constructor() {
    this.chunks = [];
    this.length = 0;
    this.json = { asset: { version: '2.0', generator: 'soul model workshop' }, bufferViews: [], accessors: [] };
  }
  view(bytes, more = {}) {
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), pad = (4 - (b.length % 4)) % 4;
    this.json.bufferViews.push({ buffer: 0, byteOffset: this.length, byteLength: b.length, ...more });
    this.chunks.push(b, Buffer.alloc(pad));
    this.length += b.length + pad;
    return this.json.bufferViews.length - 1;
  }
  accessor(array, type, more = {}, view = {}) {
    const componentType = Number(Object.keys(KIND).find((k) => array instanceof KIND[k])),
      n = PARTS[type],
      stride = view.byteStride ? view.byteStride / array.BYTES_PER_ELEMENT : n;
    this.json.accessors.push({
      bufferView: this.view(array, view),
      componentType,
      count: Math.floor((array.length + stride - n) / stride),
      type,
      ...more,
    });
    return this.json.accessors.length - 1;
  }
  bytes() {
    const json = { ...this.json, buffers: [{ byteLength: this.length }] };
    let text = Buffer.from(JSON.stringify(json));
    text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
    const head = Buffer.alloc(20), bh = Buffer.alloc(8), total = 28 + text.length + this.length;
    head.writeUInt32LE(0x46546c67, 0);
    head.writeUInt32LE(2, 4);
    head.writeUInt32LE(total, 8);
    head.writeUInt32LE(text.length, 12);
    head.writeUInt32LE(JSON_CHUNK, 16);
    bh.writeUInt32LE(this.length, 0);
    bh.writeUInt32LE(BIN_CHUNK, 4);
    return Buffer.concat([head, text, bh, ...this.chunks], total);
  }
}
