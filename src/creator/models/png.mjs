// PNG, read (every kind) and written (r g b, r g b a or grey). Node has the unpacking built in.
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import { problem } from './problem.mjs';

const COLOURS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
/** `{ width, height, data }` (r g b a), averaged over squares of `shrink` points as it is read; at most `points` points. */
export function readPng(b, shrink = 1, points = 2 ** 28) {
  const bad = (why) => {
    throw problem('picture.unreadable', `a PNG that does not read: ${why}`);
  };
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) bad('it does not begin as one');
  let head = null, palette = null, clear = null;
  const packed = [];
  for (let p = 8; p + 12 <= b.length;) {
    const n = b.readUInt32BE(p), kind = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (d.length < n) break;
    if (kind === 'IHDR') head = d;
    else if (kind === 'PLTE') palette = d;
    else if (kind === 'tRNS') clear = d;
    else if (kind === 'IDAT') packed.push(d);
    else if (kind === 'IEND') break;
    p += 12 + n;
  }
  if (!head || !packed.length) bad('it has no picture');
  const width = head.readUInt32BE(0), height = head.readUInt32BE(4), depth = head[8], type = head[9], woven = head[12], n = COLOURS[type];
  if (!n || !width || !height || ![1, 2, 4, 8, 16].includes(depth) || (type === 3 && !palette)) bad('its description is wrong');
  if (width * height > points) throw problem('picture.too-large', `more than ${points === 2 ** 28 ? '268 million' : points} points`);
  const passes = woven ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]],
    wideOf = (w) => Math.ceil(w * n * depth / 8),
    step = Math.max(n * depth / 8, 1);
  const sizes = passes.map(([x, y, dx, dy]) => [Math.ceil((width - x) / dx), Math.ceil((height - y) / dy)]).map((
      [w, h],
    ) => (w > 0 && h > 0 ? [w, h] : [0, 0])
    ),
    total = sizes.reduce((s, [w, h]) => s + h * (wideOf(w) + (w ? 1 : 0)), 0);
  let raw;
  try {
    raw = inflateSync(Buffer.concat(packed), { maxOutputLength: total + 64 });
  } catch {
    bad('its data is damaged');
  }
  if (raw.length < total) bad('it ends too early');
  const W = Math.ceil(width / shrink),
    H = Math.ceil(height / shrink),
    sum = shrink > 1 ? new Float64Array(W * H * 4) : null,
    many = sum ? new Uint32Array(W * H) : null,
    data = new Uint8ClampedArray(W * H * 4),
    most = 2 ** Math.min(depth, 8) - 1,
    key = clear && type !== 3 ? Array.from({ length: n }, (_, i) => clear.readUInt16BE(i * 2)) : null;
  let p = 0;
  passes.forEach(([x0, y0, dx, dy], pass) => {
    const [w, h] = sizes[pass];
    if (!w) return;
    const wide = wideOf(w);
    let above = null;
    for (let y = 0; y < h; y++) {
      const filter = raw[p++], row = raw.subarray(p, p + wide);
      p += wide;
      if (filter > 4) bad('its data is damaged');
      if (filter) {
        for (let i = 0; i < wide; i++) {
          const l = i >= step ? row[i - step] : 0, u = above ? above[i] : 0;
          if (filter === 1) row[i] += l;
          else if (filter === 2) row[i] += u;
          else if (filter === 3) row[i] += (l + u) >> 1;
          else {
            const c = above && i >= step ? above[i - step] : 0, a = Math.abs(u - c), q = Math.abs(l - c), r = Math.abs(l + u - 2 * c);
            row[i] += a <= q && a <= r ? l : q <= r ? u : c;
          }
        }
      }
      above = row;
      const at = (i) => (depth === 16 ? row[i * 2] : depth === 8 ? row[i] : (row[(i * depth) >> 3] >> (8 - depth - (i * depth) % 8)) & most),
        exact = (i) => (depth === 16 ? row.readUInt16BE(i * 2) : at(i));
      for (let x = 0; x < w; x++) {
        let r, g, q, a = 255;
        const i = x * n;
        if (type === 3) {
          const c = at(x);
          r = palette[c * 3];
          g = palette[c * 3 + 1];
          q = palette[c * 3 + 2];
          if (clear && c < clear.length) a = clear[c];
        } else if (n < 3) {
          r = g = q = depth < 8 ? at(i) * 255 / most : at(i);
          if (n === 2) a = at(i + 1);
        } else {
          r = at(i);
          g = at(i + 1);
          q = at(i + 2);
          if (n === 4) a = at(i + 3);
        }
        if (key && key.every((k, c) => exact(i + c) === k)) a = 0;
        const X = x0 + x * dx, Y = y0 + y * dy;
        if (!sum) {
          const o = (Y * W + X) * 4;
          data[o] = r;
          data[o + 1] = g;
          data[o + 2] = q;
          data[o + 3] = a;
        } else {
          const o = Math.floor(Y / shrink) * W + Math.floor(X / shrink);
          many[o]++;
          sum[o * 4] += r * a;
          sum[o * 4 + 1] += g * a;
          sum[o * 4 + 2] += q * a;
          sum[o * 4 + 3] += a;
        }
      }
    }
  });
  if (sum) {
    for (let i = 0; i < W * H; i++) {
      const a = sum[i * 4 + 3];
      for (let c = 0; c < 3; c++) data[i * 4 + c] = a ? sum[i * 4 + c] / a : 0;
      data[i * 4 + 3] = a / many[i];
    }
  }
  return { width: W, height: H, data };
}

/** `made`: who made it, written into the file (`tEXt`, Software). */
export function writePng({ width, height, data }, { made } = {}) {
  let grey = true, solid = true;
  for (let i = 0; i < data.length && (grey || solid); i += 4) {
    if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) grey = false;
    if (data[i + 3] !== 255) solid = false;
  }
  const keep = grey && solid ? [0] : grey ? [0, 3] : solid ? [0, 1, 2] : [0, 1, 2, 3],
    n = keep.length,
    type = { 1: 0, 2: 4, 3: 2, 4: 6 }[n],
    wide = width * n,
    raw = Buffer.alloc((wide + 1) * height),
    row = Buffer.alloc(wide),
    tries = [0, 1, 2, 3, 4].map(() => Buffer.alloc(wide));
  let above = Buffer.alloc(wide);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) for (let c = 0; c < n; c++) row[x * n + c] = data[(y * width + x) * 4 + keep[c]];
    let best = 0, least = Infinity;
    for (let f = 0; f < 5; f++) {
      let s = 0;
      const o = tries[f];
      for (let i = 0; i < wide; i++) {
        const l = i >= n ? row[i - n] : 0, u = above[i], c = i >= n ? above[i - n] : 0;
        let g = 0;
        if (f === 1) g = l;
        else if (f === 2) g = u;
        else if (f === 3) g = (l + u) >> 1;
        else if (f === 4) {
          const a = Math.abs(u - c), q = Math.abs(l - c), r = Math.abs(l + u - 2 * c);
          g = a <= q && a <= r ? l : q <= r ? u : c;
        }
        o[i] = row[i] - g;
        s += o[i] < 128 ? o[i] : 256 - o[i];
      }
      if (s < least) {
        least = s;
        best = f;
      }
    }
    raw[y * (wide + 1)] = best;
    tries[best].copy(raw, y * (wide + 1) + 1);
    row.copy(above);
  }
  const part = (kind, d) => {
      const x = Buffer.alloc(12 + d.length);
      x.writeUInt32BE(d.length, 0);
      x.write(kind, 4, 'latin1');
      d.copy(x, 8);
      x.writeUInt32BE(crc32(x.subarray(4, 8 + d.length)), 8 + d.length);
      return x;
    },
    head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  head[9] = type;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    part('IHDR', head),
    ...(made ? [part('tEXt', Buffer.from(`Software\0${made}`, 'latin1'))] : []),
    part('IDAT', deflateSync(raw, { level: 9 })),
    part('IEND', Buffer.alloc(0)),
  ]);
}
