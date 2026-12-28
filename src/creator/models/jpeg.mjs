// JPEG, read and written here: plain and progressive files with one or three colours, which is what models carry. It can be
// read at a half, a quarter or an eighth of its size straight from its own waves, so an 8,192 px picture never stands in
// memory whole. Anything odder (four printing colours, 12 bits, arithmetic coding) is `picture.odd-jpeg`.
import { problem } from './problem.mjs';

const ZIGZAG = new Uint8Array([
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
]);
const odd = (why) => problem('picture.odd-jpeg', `a JPEG of a rare kind: ${why}`);
/** The wave of `k` at place `x` of `n`, scaled so that an n-point result has the picture's own values. */
const WAVES = Object.fromEntries([1, 2, 4, 8].map((n) => [
  n,
  Float32Array.from({ length: n * n }, (_, i) => {
    const x = Math.floor(i / n), k = i % n;
    return Math.sqrt(n / 8) * Math.sqrt((k ? 2 : 1) / n) * Math.cos((2 * x + 1) * k * Math.PI / (2 * n));
  }),
]));

function table(lengths, values) {
  const quick = new Int32Array(512).fill(-1), first = new Int32Array(18), last = new Int32Array(18).fill(-1), at = new Int32Array(18);
  let code = 0, k = 0;
  for (let n = 1; n <= 16; n++) {
    first[n] = code;
    at[n] = k;
    for (let i = 0; i < lengths[n - 1]; i++, k++, code++) {
      if (n <= 9) { for (let j = code << (9 - n); j < (code + 1) << (9 - n); j++) quick[j] = (n << 8) | values[k]; }
    }
    last[n] = lengths[n - 1] ? code - 1 : -1;
    code <<= 1;
  }
  return { quick, first, last, at, values };
}

/** `{ width, height, data }` (r g b a), at 1/`shrink` (1, 2, 4 or 8) of the size, rounded up; at most `points` points. */
export function readJpeg(b, shrink = 1, points = 2 ** 28) {
  const N = 8 / shrink, quant = [], dc = [], ac = [];
  let frame = null, every = 0, adobe = -1, damaged = false, passes = 0;
  const parts = () => frame.parts;
  let p = 2;
  if (b[0] !== 0xff || b[1] !== 0xd8) throw problem('picture.unreadable', 'not a JPEG');
  outer: while (p < b.length) {
    while (p < b.length && b[p] !== 0xff) p++;
    while (p < b.length && b[p] === 0xff) p++;
    const mark = b[p++];
    if (mark === undefined || mark === 0xd9) break;
    if (mark === 0 || mark === 1 || (mark >= 0xd0 && mark <= 0xd8)) continue;
    const size = b.readUInt16BE(p), end = p + size;
    let q = p + 2;
    if (mark === 0xdb) {
      while (q < end) {
        const w = b[q] >> 4, t = new Float32Array(64), id = b[q++] & 15;
        for (let i = 0; i < 64; i++) {
          t[ZIGZAG[i]] = w ? b.readUInt16BE(q) : b[q];
          q += w ? 2 : 1;
        }
        quant[id] = t;
      }
    } else if (mark === 0xc4) {
      while (q < end) {
        const id = b[q++], n = b.subarray(q, q + 16);
        q += 16;
        const m = n.reduce((x, y) => x + y, 0);
        (id >> 4 ? ac : dc)[id & 15] = table(n, b.subarray(q, q + m));
        q += m;
      }
    } else if (mark === 0xdd) every = b.readUInt16BE(q);
    else if (mark === 0xee && b.toString('latin1', q, q + 5) === 'Adobe') adobe = b[q + 11];
    else if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc8) {
      if (mark > 0xc2) throw odd(`coding ${mark - 0xc0}`);
      if (frame) throw odd('two pictures in one');
      if (b[q] !== 8) throw odd(`${b[q]} bits`);
      frame = { progressive: mark === 0xc2, height: b.readUInt16BE(q + 1), width: b.readUInt16BE(q + 3), parts: [] };
      const n = b[q + 5];
      if (n !== 1 && n !== 3) throw odd(`${n} colours`);
      if (!frame.height || !frame.width) throw odd('no height');
      if (frame.width * frame.height > points) throw problem('picture.too-large', `more than ${points === 2 ** 28 ? '268 million' : points} points`);
      for (let i = 0; i < n; i++) {
        frame.parts.push({ id: b[q + 6 + i * 3], h: b[q + 7 + i * 3] >> 4, v: b[q + 7 + i * 3] & 15, q: b[q + 8 + i * 3], last: 0 });
      }
      frame.H = Math.max(...parts().map((c) => c.h));
      frame.V = Math.max(...parts().map((c) => c.v));
      frame.across = Math.ceil(frame.width / (8 * frame.H));
      frame.down = Math.ceil(frame.height / (8 * frame.V));
      for (const c of parts()) {
        if (!c.h || !c.v || c.h > 4 || c.v > 4) throw odd('its colour spacing');
        c.wide = frame.across * c.h;
        c.high = frame.down * c.v;
        c.useW = Math.ceil(frame.width * c.h / frame.H / 8);
        c.useH = Math.ceil(frame.height * c.v / frame.V / 8);
        // A colour kept at half the size is read at twice the share, so no picture is blown up again without need.
        c.n = N;
        while (c.n < 8 && c.h * c.n * 2 <= frame.H * N && c.v * c.n * 2 <= frame.V * N) c.n *= 2;
        c.plane = new Uint8ClampedArray(c.wide * c.n * c.high * c.n);
        if (frame.progressive) c.waves = new Int16Array(c.wide * c.high * 64);
      }
    } else if (mark === 0xda) {
      if (!frame) throw problem('picture.unreadable', 'a JPEG without a frame');
      // An ordinary file has at most some ten passes; each one walks over the whole picture.
      if (++passes > 100) throw odd('more than a hundred passes');
      const n = b[q++], used = [];
      for (let i = 0; i < n; i++, q += 2) {
        const c = parts().find((x) => x.id === b[q]);
        if (!c) throw problem('picture.unreadable', 'a JPEG that names a colour it does not have');
        c.dc = dc[b[q + 1] >> 4];
        c.ac = ac[b[q + 1] & 15];
        used.push(c);
      }
      const from = b[q], to = b[q + 1], high = b[q + 2] >> 4, low = b[q + 2] & 15;
      p = scan(used, end, from, frame.progressive ? to : 63, high, low);
      if (p >= b.length) break outer;
      continue;
    }
    p = end;
  }
  if (!frame) throw problem('picture.unreadable', 'a JPEG without a picture');

  function scan(used, start, from, to, high, low) {
    // `hold` keeps the next `have` bits. At a marker or the end nothing more is read: noughts are given, and `over` counts them.
    let at = start, hold = 0, have = 0, over = 0, run = 0;
    const need = (n) => {
      while (have < n) {
        let x = b[at];
        if (x === undefined || (x === 0xff && b[at + 1] !== 0)) {
          x = 0;
          over += 8;
        } else at += x === 0xff ? 2 : 1;
        hold = ((hold & 0xffff) << 8) | x;
        have += 8;
      }
    };
    const bits = (n) => {
      if (!n) return 0;
      need(n);
      have -= n;
      return (hold >> have) & ((1 << n) - 1);
    };
    const bit = () => bits(1), spent = () => over > have;
    const signed = (n) => {
      if (!n) return 0;
      const x = bits(n);
      return x < 1 << (n - 1) ? x - (1 << n) + 1 : x;
    };
    const letter = (t) => {
      if (!t) throw problem('picture.unreadable', 'a JPEG without its tables');
      need(16);
      const q = t.quick[(hold >> (have - 9)) & 511];
      if (q >= 0) {
        have -= q >> 8;
        return q & 255;
      }
      for (let n = 10; n <= 16; n++) {
        const code = (hold >> (have - n)) & ((1 << n) - 1);
        if (t.last[n] >= code) {
          have -= n;
          return t.values[t.at[n] + code - t.first[n]];
        }
      }
      damaged = true;
      have -= 16;
      return 0;
    };
    const block = new Int16Array(64);
    const plain = (c, o) => {
      o.fill(0);
      c.last += signed(letter(c.dc));
      o[0] = c.last;
      for (let k = 1; k < 64;) {
        const x = letter(c.ac), r = x >> 4, s = x & 15;
        if (!s) {
          if (r < 15) break;
          k += 16;
          continue;
        }
        k += r;
        if (k > 63) break;
        o[ZIGZAG[k++]] = signed(s);
      }
    };
    const step = (c, w, o) => {
      if (from === 0) {
        if (!high) {
          c.last += signed(letter(c.dc));
          w[o] = c.last << low;
        } else if (bit()) w[o] |= 1 << low;
        return;
      }
      if (!high) {
        if (run) {
          run--;
          return;
        }
        for (let k = from; k <= to;) {
          const x = letter(c.ac), r = x >> 4, s = x & 15;
          if (!s) {
            if (r < 15) {
              run = (1 << r) - 1 + bits(r);
              break;
            }
            k += 16;
            continue;
          }
          k += r;
          if (k > 63) break;
          w[o + ZIGZAG[k++]] = signed(s) << low;
        }
        return;
      }
      const one = 1 << low,
        mend = (z) => {
          if (bit() && !(w[z] & one)) w[z] += w[z] > 0 ? one : -one;
        };
      let k = from;
      if (!run) {
        for (; k <= to; k++) {
          const x = letter(c.ac);
          let r = x >> 4, put = 0;
          const s = x & 15;
          if (!s) {
            if (r < 15) {
              run = (1 << r) + bits(r);
              break;
            }
          } else put = bit() ? one : -one;
          for (; k <= to; k++) {
            const z = o + ZIGZAG[k];
            if (w[z]) mend(z);
            else if (r-- === 0) {
              if (put) w[z] = put;
              break;
            }
          }
        }
      }
      if (run) {
        for (; k <= to; k++) {
          const z = o + ZIGZAG[k];
          if (w[z]) mend(z);
        }
        run--;
      }
    };
    const one = (c, x, y) => {
      if (frame.progressive) step(c, c.waves, (y * c.wide + x) * 64);
      else {
        plain(c, block);
        draw(c, x, y, block, 0);
      }
    };
    const alone = used.length === 1 ? used[0] : null, total = alone ? alone.useW * alone.useH : frame.across * frame.down;
    for (const c of used) c.last = 0;
    for (let m = 0; m < total; m++) {
      if (every && m && m % every === 0) { // a restart: whole bytes again, the marker, everything from nought
        have = over = run = 0;
        while (at < b.length - 1 && !(b[at] === 0xff && b[at + 1] >= 0xd0 && b[at + 1] <= 0xd7)) {
          if (b[at] === 0xff && b[at + 1] !== 0 && b[at + 1] !== 0xff) {
            damaged = true;
            return at;
          }
          at++;
        }
        if (at >= b.length - 1) {
          damaged = true;
          return at;
        }
        at += 2;
        for (const c of used) c.last = 0;
      }
      if (alone) one(alone, m % alone.useW, Math.floor(m / alone.useW));
      else {
        const mx = m % frame.across, my = Math.floor(m / frame.across);
        for (const c of used) for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++) one(c, mx * c.h + h, my * c.v + v);
      }
      if (!every && spent()) {
        damaged = true;
        break;
      }
    }
    return at;
  }
  function draw(c, x, y, w, o) {
    const n = c.n, M = WAVES[n], t = quant[c.q], wide = c.wide * n, start = y * n * wide + x * n, out = c.plane;
    if (!t) throw problem('picture.unreadable', 'a JPEG without its tables');
    let flat = true;
    for (let v = 0; flat && v < n; v++) {
      for (let u = v ? 0 : 1; u < n; u++) {
        if (w[o + v * 8 + u]) {
          flat = false;
          break;
        }
      }
    }
    if (flat) {
      const g = w[o] * t[0] / 8 + 128;
      for (let j = 0; j < n; j++) out.fill(g, start + j * wide, start + j * wide + n);
      return;
    }
    for (let v = 0; v < n; v++) {
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let u = 0; u < n; u++) {
          const f = w[o + v * 8 + u];
          if (f) s += f * t[v * 8 + u] * M[i * n + u];
        }
        HALF[v * n + i] = s;
      }
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let s = 128;
        for (let v = 0; v < n; v++) s += HALF[v * n + i] * M[j * n + v];
        out[start + j * wide + i] = s;
      }
    }
  }
  if (frame.progressive) {
    for (const c of parts()) {
      for (let y = 0; y < c.high; y++) for (let x = 0; x < c.wide; x++) draw(c, x, y, c.waves, (y * c.wide + x) * 64);
      c.waves = null;
    }
  }

  const width = Math.ceil(frame.width * N / 8),
    height = Math.ceil(frame.height * N / 8),
    data = new Uint8ClampedArray(width * height * 4),
    planes = parts().map((c) => spread(c, width, height)),
    [Y, B, R] = planes;
  const rgb = parts().length === 3 && (adobe === 0 || (adobe < 0 && parts().map((c) => c.id).join() === '82,71,66'));
  for (let i = 0, o = 0; i < width * height; i++, o += 4) {
    const y = Y[i];
    data[o + 3] = 255;
    if (!B) data[o] = data[o + 1] = data[o + 2] = y;
    else if (rgb) {
      data[o] = y;
      data[o + 1] = B[i];
      data[o + 2] = R[i];
    } else {
      const u = B[i] - 128, v = R[i] - 128;
      data[o] = y + 1.402 * v;
      data[o + 1] = y - 0.344136 * u - 0.714136 * v;
      data[o + 2] = y + 1.772 * u;
    }
  }
  return { width, height, data, ...(damaged ? { damaged: true } : {}) };

  /** A colour's own plane at the picture's size; one kept smaller is drawn out softly between its points. */
  function spread(c, W, H) {
    const wide = c.wide * c.n, sx = c.h * c.n / (frame.H * N), sy = c.v * c.n / (frame.V * N), from = c.plane;
    if (sx === 1 && sy === 1 && wide === W) return from;
    const out = new Uint8Array(W * H), lastX = Math.ceil(W * sx) - 1, lastY = Math.ceil(H * sy) - 1;
    for (let y = 0; y < H; y++) {
      const fy = Math.max((y + 0.5) * sy - 0.5, 0), y0 = Math.min(Math.floor(fy), lastY), y1 = Math.min(y0 + 1, lastY), ty = fy - y0;
      for (let x = 0; x < W; x++) {
        const fx = Math.max((x + 0.5) * sx - 0.5, 0), x0 = Math.min(Math.floor(fx), lastX), x1 = Math.min(x0 + 1, lastX), tx = fx - x0;
        out[y * W + x] = (from[y0 * wide + x0] * (1 - tx) + from[y0 * wide + x1] * tx) * (1 - ty) +
          (from[y1 * wide + x0] * (1 - tx) + from[y1 * wide + x1] * tx) * ty + 0.5;
      }
    }
    return out;
  }
}
const HALF = new Float32Array(64);

// ---- writing: plain JPEG, its letters counted first so that they are as short as they can be
const LUMA = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
  18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const TINT = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99,
  ...new Array(32).fill(99),
];

/** Letter lengths for `counts` (Annex K.2 of the JPEG standard): none over 16 bits, none all ones. `{ lengths, values, code, size }` */
function lettersFor(counts) {
  const freq = [...counts, 1], size = new Array(257).fill(0), next = new Array(257).fill(-1);
  for (;;) {
    let a = -1, c = -1;
    for (let i = 256; i >= 0; i--) {
      if (!freq[i]) continue;
      if (a < 0 || freq[i] < freq[a]) {
        c = a;
        a = i;
      } else if (c < 0 || freq[i] < freq[c]) c = i;
    }
    if (c < 0) break;
    freq[a] += freq[c];
    freq[c] = 0;
    for (size[a]++; next[a] >= 0;) {
      a = next[a];
      size[a]++;
    }
    next[a] = c;
    for (size[c]++; next[c] >= 0;) {
      c = next[c];
      size[c]++;
    }
  }
  const n = new Array(64).fill(0);
  for (const s of size) if (s) n[s]++;
  for (let i = 63; i > 16; i--) {
    while (n[i] > 0) {
      let j = i - 2;
      while (!n[j]) j--;
      n[i] -= 2;
      n[i - 1]++;
      n[j + 1] += 2;
      n[j]--;
    }
  }
  let i = 16;
  while (!n[i]) i--;
  n[i]--;
  const values = [];
  for (let s = 1; s < 64; s++) for (let v = 0; v < 256; v++) if (size[v] === s) values.push(v);
  const code = new Uint32Array(256), length = new Uint8Array(256);
  let c = 0, k = 0;
  for (let s = 1; s <= 16; s++) {
    for (let q = 0; q < n[s]; q++) {
      code[values[k]] = c++;
      length[values[k++]] = s;
    }
    c <<= 1;
  }
  return { lengths: n.slice(1, 17), values, code, length };
}

/** A JPEG of `{ width, height, data }` (r g b a; a is left out). `full`: every colour at full size (relief and surface pictures need it). */
export function writeJpeg({ width, height, data }, quality = 85, { full = false } = {}) {
  const grey = greyOnly(data),
    scale = quality < 50 ? 5000 / quality : 200 - quality * 2,
    quants = [LUMA, TINT].map((t) => t.map((x) => Math.min(Math.max(Math.floor((x * scale + 50) / 100), 1), 255)));
  const h = full || grey ? 1 : 2,
    across = Math.ceil(width / (8 * h)),
    down = Math.ceil(height / (8 * h)),
    parts = (grey ? [[1, h, 0]] : [[1, h, 0], [2, 1, 1], [3, 1, 1]]).map(([id, s, q]) => ({
      id,
      s,
      q,
      wide: across * s,
      waves: new Int16Array(across * s * down * s * 64),
    }));
  for (const c of parts) waves(c);
  const counts = [0, 1].map(() => [new Array(256).fill(0), new Array(256).fill(0)]);
  each((q, kind, letter) => {
    counts[q][kind][letter]++;
  });
  const sets = (grey ? [0] : [0, 1]).map((q) => counts[q].map(lettersFor));
  const out = [Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])],
    part = (mark, body) => {
      const x = Buffer.alloc(4);
      x[0] = 0xff;
      x[1] = mark;
      x.writeUInt16BE(body.length + 2, 2);
      out.push(x, Buffer.from(body));
    };
  sets.forEach((_, q) => part(0xdb, [q, ...[...ZIGZAG].map((z) => quants[q][z])]));
  part(0xc0, [8, height >> 8, height & 255, width >> 8, width & 255, parts.length, ...parts.flatMap((c) => [c.id, (c.s << 4) | c.s, c.q])]);
  sets.forEach((s, q) => s.forEach((t, kind) => part(0xc4, [(kind << 4) | q, ...t.lengths, ...t.values])));
  part(0xda, [parts.length, ...parts.flatMap((c) => [c.id, (c.q << 4) | c.q]), 0, 63, 0]);
  let body = Buffer.alloc(1 << 20), n = 0, hold = 0, have = 0;
  const push = (x, k) => {
    if (n + 16 > body.length) body = Buffer.concat([body, Buffer.alloc(body.length)]);
    hold = (hold << k) | x;
    have += k;
    while (have >= 8) {
      const y = (hold >> (have - 8)) & 255;
      body[n++] = y;
      if (y === 255) body[n++] = 0;
      have -= 8;
    }
    hold &= (1 << have) - 1;
  };
  each((q, kind, letter, extra, k) => {
    const t = sets[q][kind];
    push(t.code[letter], t.length[letter]);
    if (k) push(extra, k);
  });
  if (have) push((1 << (8 - have)) - 1, 8 - have);
  return Buffer.concat([...out, body.subarray(0, n), Buffer.from([0xff, 0xd9])]);

  function waves(c) {
    const step = h / c.s,
      M = WAVES[8],
      block = new Float32Array(64),
      half = new Float32Array(64),
      q = quants[c.q],
      [R, G, B, O] = c.id === 1 ? [0.299, 0.587, 0.114, -128] : c.id === 2 ? [-0.168736, -0.331264, 0.5, 0] : [0.5, -0.418688, -0.081312, 0];
    for (let by = 0; by < down * c.s; by++) {
      for (let bx = 0; bx < c.wide; bx++) {
        for (let y = 0; y < 8; y++) {
          for (let x = 0; x < 8; x++) {
            let s = 0;
            for (let v = 0; v < step; v++) {
              for (let u = 0; u < step; u++) {
                const o = (Math.min((by * 8 + y) * step + v, height - 1) * width + Math.min((bx * 8 + x) * step + u, width - 1)) * 4;
                s += R * data[o] + G * data[o + 1] + B * data[o + 2];
              }
            }
            block[y * 8 + x] = s / (step * step) + O;
          }
        }
        for (let y = 0; y < 8; y++) {
          for (let u = 0; u < 8; u++) {
            let s = 0;
            for (let x = 0; x < 8; x++) s += block[y * 8 + x] * M[x * 8 + u];
            half[y * 8 + u] = s;
          }
        }
        const o = (by * c.wide + bx) * 64;
        for (let k = 0; k < 64; k++) {
          const z = ZIGZAG[k], v = z >> 3, u = z & 7;
          let s = 0;
          for (let y = 0; y < 8; y++) s += half[y * 8 + u] * M[y * 8 + v];
          c.waves[o + k] = Math.round(s / q[z]);
        } // in reading order
      }
    }
  }
  /** Every letter of the picture in its order: `(table, 0 for the first of a block | 1, letter, extra bits, how many)`. */
  function each(say) {
    for (const c of parts) c.last = 0;
    const size = (x) => 32 - Math.clz32(Math.abs(x)), extra = (x, k) => (x < 0 ? x + (1 << k) - 1 : x);
    for (let m = 0; m < across * down; m++) {
      for (const c of parts) {
        for (let v = 0; v < c.s; v++) {
          for (let u = 0; u < c.s; u++) {
            const o = ((Math.floor(m / across) * c.s + v) * c.wide + (m % across) * c.s + u) * 64, w = c.waves, d = w[o] - c.last, k = size(d);
            c.last = w[o];
            say(c.q, 0, k, extra(d, k), k);
            let run = 0;
            for (let i = 1; i < 64; i++) {
              const x = w[o + i];
              if (!x) {
                run++;
                continue;
              }
              while (run > 15) {
                say(c.q, 1, 0xf0, 0, 0);
                run -= 16;
              }
              const s = size(x);
              say(c.q, 1, (run << 4) | s, extra(x, s), s);
              run = 0;
            }
            if (run) say(c.q, 1, 0, 0, 0);
          }
        }
      }
    }
  }
}
export function greyOnly(data) {
  for (let i = 0; i < data.length; i += 4) if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) return false;
  return true;
}
