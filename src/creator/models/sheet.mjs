// Many small pictures onto one sheet, so that what wore fifty pictures is drawn in a few parts instead of fifty.
// Every surface gets room by its size in the world: a wall more than a label, and no picture more than it has.
import { LIGHT_OF, SCREEN_OF, smaller } from './raster.mjs';

const SIDE = 2048, EDGE = 8, FEW = 3, OFTEN = 16, KEPT = 8;
const sizes = ({ at, across, index }) => {
  let world = 0, flat = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]],
      u = [0, 1, 2].map((k) => at[b * 3 + k] - at[a * 3 + k]),
      v = [0, 1, 2].map((k) => at[c * 3 + k] - at[a * 3 + k]);
    world += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    flat += Math.abs(
      (across[b * 2] - across[a * 2]) * (across[c * 2 + 1] - across[a * 2 + 1]) -
        (across[c * 2] - across[a * 2]) * (across[b * 2 + 1] - across[a * 2 + 1]),
    ) / 2;
  }
  return { world, flat };
};
const rectOf = ({ across, index }) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const v of index) {
    const x = across[v * 2], y = across[v * 2 + 1];
    if (x < a) a = x;
    if (x > c) c = x;
    if (y < b) b = y;
    if (y > d) d = y;
  }
  return [a, b, c, d];
};

/** The model with its pictures on one sheet for solid and one for cut-out surfaces, where that saves parts; `source.at(i, side)` reads a picture. */
export function sheeted(model, source) {
  const list = [], often = new Map();
  model.pieces.forEach((p, i) => {
    const m = model.materials[p.material], { colour, relief, surface, glow } = m.pictures;
    if (colour === null || relief !== null || surface !== null || glow !== null || m.see === 'through' || !p.across || !p.index.length) return;
    const raster = source.at(colour, 2048);
    if (!raster) return;
    const r = rectOf(p);
    if (!r.every(Number.isFinite)) return;
    const [du, dv] = [Math.floor(r[0] + 1e-4), Math.floor(r[1] + 1e-4)],
      rect = [r[0] - du, r[1] - dv, r[2] - du, r[3] - dv],
      { world, flat } = sizes(p),
      it = { i, p, m, colour, raster, shift: [du, dv], rect, world, flat };
    if ((rect[2] - rect[0]) * (rect[3] - rect[1]) > OFTEN) {
      const o = often.get(colour) ?? { world: 0, list: [] };
      o.world += world;
      o.list.push(it);
      often.set(colour, o);
    } else list.push(it);
  });
  // A picture laid many times over a large ground keeps its own file: on a sheet it would be a blur.
  [...often.values()].sort((a, b) => b.world - a.world).forEach((o, k) => {
    if (k >= KEPT) list.push(...o.list);
  });
  if (new Set(list.map((x) => `${x.colour}/${x.m.colour.map((c) => c.toFixed(3))}`)).size <= FEW) return model;
  const pieces = [...model.pieces], materials = [...model.materials], pictures = [...model.pictures];
  for (const see of ['solid', 'cut']) {
    const tiles = new Map();
    for (const x of list) {
      if (x.m.see === see) {
        const whole = x.rect[2] <= 1.0001 && x.rect[3] <= 1.0001,
          key = [x.colour, x.m.colour.slice(0, 3).map((c) => c.toFixed(3)), whole ? '' : x.rect.map((c) => c.toFixed(2))].join('|');
        let t = tiles.get(key);
        if (!t) tiles.set(key, t = { of: [], rect: [...x.rect], raster: x.raster, tint: x.m.colour, world: 0, flat: 0 });
        t.of.push(x);
        t.world += x.world;
        t.flat += x.flat;
        for (const k of [0, 1]) {
          t.rect[k] = Math.min(t.rect[k], x.rect[k]);
          t.rect[k + 2] = Math.max(t.rect[k + 2], x.rect[k + 2]);
        }
      }
    }
    if (!tiles.size) continue;
    const all = [...tiles.values()];
    for (const t of all) {
      t.own = [(t.rect[2] - t.rect[0]) * t.raster.width, (t.rect[3] - t.rect[1]) * t.raster.height];
      const per = t.flat > 0 ? Math.sqrt(t.world / (t.flat * t.raster.width * t.raster.height)) : 0;
      t.metres = t.own.map((x) => x * per);
    }
    const { side, dense } = packed(all), sheet = { width: side, height: side, data: new Uint8ClampedArray(side * side * 4) };
    void dense;
    for (let i = 0; i < sheet.data.length; i += 4) {
      sheet.data[i] = sheet.data[i + 1] = sheet.data[i + 2] = 128;
      sheet.data[i + 3] = see === 'solid' ? 255 : 0;
    }
    for (const t of all) lay(t, sheet, see === 'cut');
    const picture = pictures.length;
    pictures.push({ name: 'sheet', bytes: Buffer.alloc(0), kind: 'raster', width: side, height: side, raster: sheet, sheet: true });
    for (const t of all) {
      for (const x of t.of) {
        const across = new Float32Array(x.p.across.length), [w, h] = t.size, [u0, v0, u1, v1] = t.rect;
        for (let v = 0; v < across.length; v += 2) {
          across[v] = (t.x + (u1 > u0 ? (x.p.across[v] - x.shift[0] - u0) / (u1 - u0) : 0.5) * w) / side;
          across[v + 1] = (t.y + (v1 > v0 ? (x.p.across[v + 1] - x.shift[1] - v0) / (v1 - v0) : 0.5) * h) / side;
        }
        const id = materials.length;
        materials.push({ ...x.m, name: 'sheet', colour: [1, 1, 1, 1], pictures: { ...x.m.pictures, colour: picture } });
        pieces[x.i] = { ...x.p, across, material: id };
      }
    }
  }
  return { ...model, pieces, materials, pictures };
}

/** Finds the finest scale (points for a metre) at which all tiles fit on a sheet; sets each tile's size and place. */
function packed(tiles) {
  const at = (dense, side) => {
    for (const t of tiles) t.size = t.own.map((own, k) => Math.max(Math.min(Math.round(Math.min(own, t.metres[k] * dense)), side - EDGE * 2), 1));
    let x = 0, y = 0, row = 0;
    for (const t of [...tiles].sort((a, b) => b.size[1] - a.size[1] || b.size[0] - a.size[0])) {
      const w = t.size[0] + EDGE * 2, h = t.size[1] + EDGE * 2;
      if (x + w > side) {
        x = 0;
        y += row;
        row = 0;
      }
      if (y + h > side) return false;
      t.x = x + EDGE;
      t.y = y + EDGE;
      x += w;
      row = Math.max(row, h);
    }
    return true;
  };
  for (const side of [512, 1024, SIDE]) if (at(1e9, side)) return { side, dense: 1e9 };
  let dense = 1e6;
  while (dense > 1e-6 && !at(dense, SIDE)) dense *= 0.93;
  return { side: SIDE, dense };
}
/** One tile painted with its edge around it: the picture goes on (or begins again) there, so nothing foreign shines in. */
function lay(t, sheet, cut) {
  const [w, h] = t.size,
    [u0, v0, u1, v1] = t.rect,
    W = Math.max(Math.min(Math.ceil(w / Math.max(u1 - u0, 1e-6)), t.raster.width), 1),
    H = Math.max(Math.min(Math.ceil(h / Math.max(v1 - v0, 1e-6)), t.raster.height), 1),
    src = smaller(t.raster, W, H),
    d = src.data,
    o = sheet.data;
  for (let y = -EDGE; y < h + EDGE; y++) {
    for (let x = -EDGE; x < w + EDGE; x++) {
      const sx = (u0 + (x + 0.5) / w * (u1 - u0)) * src.width - 0.5,
        sy = (v0 + (y + 0.5) / h * (v1 - v0)) * src.height - 0.5,
        x0 = Math.floor(sx),
        y0 = Math.floor(sy),
        fx = sx - x0,
        fy = sy - y0;
      let r = 0, g = 0, b = 0, a = 0;
      for (const [i, j, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
        const q = ((((y0 + j) % src.height) + src.height) % src.height * src.width + (((x0 + i) % src.width) + src.width) % src.width) * 4,
          c = k * (cut ? Math.max(d[q + 3], 1) : 255);
        r += LIGHT_OF[d[q]] * c;
        g += LIGHT_OF[d[q + 1]] * c;
        b += LIGHT_OF[d[q + 2]] * c;
        a += c;
      }
      const q = ((t.y + y) * sheet.width + t.x + x) * 4;
      o[q] = SCREEN_OF(r / a * t.tint[0]);
      o[q + 1] = SCREEN_OF(g / a * t.tint[1]);
      o[q + 2] = SCREEN_OF(b / a * t.tint[2]);
      o[q + 3] = cut ? a : 255;
    }
  }
}
