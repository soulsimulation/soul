// Pictures in the workshop: read at about the size wanted, made smaller in light (not in screen values), written again.
import { readJpeg, writeJpeg } from './jpeg.mjs';
import { readPng, writePng } from './png.mjs';
import { problem } from './problem.mjs';

/** r g b a points of a picture, not much larger than `side`. A file can say one size first and another later: what was counted (`width`, `height`) is the most that is opened. */
export function rasterOf(picture, side = Infinity) {
  let shrink = 1;
  const points = Math.min(picture.width * picture.height, 2 ** 28);
  const most = Math.max(picture.width, picture.height);
  while (shrink < 8 && most / (shrink * 2) >= side) shrink *= 2;
  if (picture.kind === 'jpeg') return readJpeg(picture.bytes, shrink, points);
  if (picture.kind === 'png') return readPng(picture.bytes, shrink, points);
  throw problem('picture.kind', `a ${picture.kind} picture: PNG and JPEG are read`);
}
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => {
  const x = i / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
});
const SCREEN = Uint8Array.from({ length: 4097 }, (_, i) => {
  const x = i / 4096;
  return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
});

/** `raster` at `W` x `H`, never larger than it is; every point the average of what it covers. `as`: 'colour', 'relief' (directions) or 'values'. */
export function smaller(raster, W, H, as = 'colour') {
  const { width, height, data } = raster;
  W = Math.min(W, width);
  H = Math.min(H, height);
  if (W === width && H === height) return raster;
  const light = as === 'colour', half = new Float32Array(W * height * 4), out = new Uint8ClampedArray(W * H * 4), sx = width / W, sy = height / H;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < W; x++) {
      const from = x * sx, to = Math.min(from + sx, width);
      let r = 0, g = 0, b = 0, a = 0, all = 0;
      for (let i = Math.floor(from); i < to; i++) {
        const w = Math.min(i + 1, to) - Math.max(i, from), o = (y * width + i) * 4, c = data[o + 3] * w;
        if (w <= 0) continue;
        if (light) {
          r += LIGHT[data[o]] * c;
          g += LIGHT[data[o + 1]] * c;
          b += LIGHT[data[o + 2]] * c;
        } else {
          r += data[o] * c;
          g += data[o + 1] * c;
          b += data[o + 2] * c;
        }
        a += c;
        all += w;
      }
      const o = (y * W + x) * 4;
      half[o] = r / all;
      half[o + 1] = g / all;
      half[o + 2] = b / all;
      half[o + 3] = a / all;
    }
  }
  for (let y = 0; y < H; y++) {
    const from = y * sy, to = Math.min(from + sy, height);
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, a = 0, all = 0;
      for (let i = Math.floor(from); i < to; i++) {
        const w = Math.min(i + 1, to) - Math.max(i, from);
        if (w <= 0) continue;
        const o = (i * W + x) * 4;
        r += half[o] * w;
        g += half[o + 1] * w;
        b += half[o + 2] * w;
        a += half[o + 3] * w;
        all += w;
      }
      const o = (y * W + x) * 4, k = a || 1;
      out[o + 3] = a / all;
      if (light) {
        out[o] = SCREEN[Math.round(r / k * 4096)];
        out[o + 1] = SCREEN[Math.round(g / k * 4096)];
        out[o + 2] = SCREEN[Math.round(b / k * 4096)];
      } else if (as === 'relief') {
        const X = r / k / 127.5 - 1, Y = g / k / 127.5 - 1, Z = b / k / 127.5 - 1, l = Math.hypot(X, Y, Z) || 1;
        out[o] = (X / l + 1) * 127.5;
        out[o + 1] = (Y / l + 1) * 127.5;
        out[o + 2] = (Z / l + 1) * 127.5;
      } else {
        out[o] = r / k;
        out[o + 1] = g / k;
        out[o + 2] = b / k;
      }
    }
  }
  return { width: W, height: H, data: out };
}
/** A screen value (0 to 255) as light, and light (0 to 1) as a screen value. */
export const LIGHT_OF = LIGHT, SCREEN_OF = (x) => SCREEN[Math.round(Math.min(Math.max(x, 0), 1) * 4096)];
export const hasHoles = ({ data }) => {
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
};
/** The average of a picture, 0 to 1 each (in light for colours). */
export function average({ data }, light = false) {
  const s = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) s[k] += light ? LIGHT[data[i + k]] : data[i + k] / 255;
  return s.map((x) => x / (data.length / 4));
}
/** The file of a raster: a PNG where places are see-through, else a JPEG. */
export const filed = (
  raster,
  quality,
  { holes = false, full = false } = {},
) => (holes ? { bytes: writePng(raster), mimeType: 'image/png' } : { bytes: writeJpeg(raster, quality, { full }), mimeType: 'image/jpeg' });
