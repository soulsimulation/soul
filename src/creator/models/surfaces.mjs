// Surfaces that suit the light of the page: physical values only, and as few materials as can be, since every one is drawn
// for itself. A plain-coloured surface gives its colour to its corners, so that fifty paints become one material.
import { finding } from './problem.mjs';

/** The values the look lights well. Colours are light (linear): .015 is a dark coal, .9 fresh snow. */
export const SUITS = { roughLeast: 0.08, colour: [0.015, 0.9], glass: { rough: 0.06, clear: [0.12, 0.45] }, glowMost: 4 };
const GLASS = /glas|glass|window|fenster|vitre|vidrio|vetro/i;
const between = (x, a, b) => Math.min(Math.max(x, a), b);
/** How rough, in three kinds: shiny, half and dull. */
const kindOf = (rough) => (rough < 0.3 ? 0 : rough < 0.65 ? 1 : 2);
const NAMES = [['shiny paint', 'half-dull paint', 'dull paint'], ['shiny metal', 'half-dull metal', 'dull metal']];

/** Colour and roughness of the old shine material (KHR_materials_pbrSpecularGlossiness), as Khronos converts it. */
function fromShine(diffuse, specular, gloss) {
  const bright = (c) => Math.sqrt(0.299 * c[0] ** 2 + 0.587 * c[1] ** 2 + 0.114 * c[2] ** 2),
    D = 0.04,
    most = Math.max(...specular),
    d = bright(diffuse),
    s = bright(specular);
  let metal = 0;
  if (s >= D) {
    const a = D, b = d * (1 - most) / (1 - D) + s - 2 * D, c = D - s;
    metal = Math.min(Math.max((-b + Math.sqrt(Math.max(b * b - 4 * a * c, 0))) / (2 * a), 0), 1);
  }
  const fromD = diffuse.map((x) => x * (1 - most) / (1 - D) / Math.max(1 - metal, 1e-4)),
    fromS = specular.map((x) => (x - D * (1 - metal)) / Math.max(metal, 1e-4));
  // Half a metal is no surface: shiny paint read as one goes grey. Below the middle it is paint.
  if (metal < 0.6) return { colour: diffuse.map((x) => Math.min(x, 1)), metal: 0, rough: 1 - gloss };
  return { colour: fromD.map((x, i) => Math.min(Math.max(x + (fromS[i] - x) * metal * metal, 0), 1)), metal, rough: 1 - gloss };
}

/** `{ colour, metal, rough }` of an old shine material as the file has it. */
export function ofShine(old) {
  const list = (x, otherwise) => otherwise.map((o, i) => (Number.isFinite(x?.[i]) ? x[i] : o)), diffuse = list(old.diffuseFactor, [1, 1, 1, 1]);
  const x = fromShine(diffuse.slice(0, 3), list(old.specularFactor, [1, 1, 1]), Number.isFinite(old.glossinessFactor) ? old.glossinessFactor : 1);
  // The shine picture itself is not read: its colours are the diffuse picture's, and its gloss is taken as a whole.
  return old.specularGlossinessTexture ? { colour: diffuse, metal: 0, rough: Math.max(x.rough, 0.5) } : { ...x, colour: [...x.colour, diffuse[3]] };
}

/** The materials set right, and what was changed told. `clear(picture index)`: does this picture have see-through places? */
export function suited(model, clear) {
  const told = new Map(),
    tell = (code, m) => told.set(code, [...(told.get(code) ?? []), m.name]),
    used = new Set(model.pieces.map((p) => p.material));
  const materials = model.materials.map((from, i) => {
    const m = { ...from, colour: [...from.colour], glow: [...from.glow], pictures: { ...from.pictures } };
    if (!used.has(i)) return m;
    const holes = m.pictures.colour !== null && clear(m.pictures.colour);
    if (m.see !== 'solid' && !holes && !m.glass && m.colour[3] > (m.see === 'cut' ? m.cut : 0.97)) {
      m.see = 'solid';
      tell('surface.not-see-through', m);
    }
    if (m.see === 'cut' && !holes) m.see = 'through';
    if (m.unlit) {
      m.unlit = false;
      m.metal = 0;
      m.rough = 0.8;
      tell('material.unlit', m);
    }
    const glass = m.see === 'through' && (m.glass || m.pictures.colour === null || GLASS.test(m.name));
    if (glass) {
      const [lo, hi] = SUITS.glass.clear;
      Object.assign(m, {
        glass: true,
        metal: 0,
        rough: Math.min(m.rough, 0.25) < SUITS.glass.rough ? SUITS.glass.rough : Math.min(m.rough, 0.25),
        colour: [...m.colour.slice(0, 3), between(from.glass ? 1 - from.glass * 0.8 : m.colour[3], lo, from.glass || GLASS.test(m.name) ? hi : 0.9)],
      });
      tell('surface.see-through', m);
    }
    if (m.pictures.surface === null && !glass) {
      const metal = m.metal >= 0.6 ? 1 : 0;
      if (Math.abs(metal - m.metal) > 0.05) tell('surface.half-metal', m);
      m.metal = metal;
      if (m.rough < SUITS.roughLeast) {
        m.rough = SUITS.roughLeast;
        tell('surface.mirror', m);
      }
      m.rough = Math.min(m.rough, 1);
    }
    if (m.pictures.colour === null) {
      const most = Math.max(...m.colour.slice(0, 3)), [lo, hi] = SUITS.colour;
      if (most < lo) {
        m.colour = [...m.colour.slice(0, 3).map((x) => (most > 0 ? x * lo / most : lo)), m.colour[3]];
        tell('surface.too-black', m);
      } else if (most > hi && !m.glow.some(Boolean)) m.colour = [...m.colour.slice(0, 3).map((x) => x * hi / most), m.colour[3]];
    }
    const g = Math.max(...m.glow);
    if (g > SUITS.glowMost) {
      m.glow = m.glow.map((x) => x * SUITS.glowMost / g);
      tell('surface.glow', m);
    }
    if (g < 0.004) {
      m.glow = [0, 0, 0];
      m.pictures.glow = null;
    }
    return m;
  });
  return {
    ...model,
    materials,
    notes: [...model.notes, ...[...told].map(([code, names]) => finding(code, names.length, { where: names.slice(0, 5).join(', ') }))],
  };
}

const areaOf = ({ at, index }) => {
  let s = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3],
      u = [0, 1, 2].map((k) => at[b + k] - at[a + k]),
      v = [0, 1, 2].map((k) => at[c + k] - at[a + k]);
    s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  return s;
};

/** Equal surfaces become one; plain colours go to the corners. The pieces' `material` names the new list. */
export function fewer(model) {
  const groups = new Map(),
    pieces = model.pieces.map((p) => {
      const m = model.materials[p.material],
        pics = Object.values(m.pictures).map((x) => x ?? '').join('/'),
        glow = m.glow.some(Boolean) ? m.glow.map((x) => x.toFixed(3)).join() : '',
        kind = m.pictures.surface !== null ? `${m.metal.toFixed(2)}/${m.rough.toFixed(2)}` : `${m.metal}/${kindOf(m.rough)}`;
      const key = [pics, m.see, m.see === 'cut' ? m.cut : '', kind, glow, m.glass ? 1 : 0, m.relief].join('|'), area = areaOf(p);
      let g = groups.get(key);
      if (!g) groups.set(key, g = { of: [], area: 0, rough: 0, both: false, colours: new Set() });
      g.of.push(m);
      g.area += area;
      g.rough += area * m.rough;
      g.both ||= m.both;
      g.colours.add(m.colour.map((x) => x.toFixed(4)).join());
      return { p, m, g };
    });
  const materials = [];
  for (const g of groups.values()) {
    const [m] = g.of, one = g.colours.size === 1, same = new Set(g.of.map((x) => x.name)).size === 1;
    g.id = materials.length;
    g.tinted = !one;
    materials.push({
      ...m,
      name: same ? m.name : m.pictures.colour !== null ? m.name : m.glass ? 'glass' : NAMES[m.metal][kindOf(m.rough)],
      colour: one ? m.colour : [1, 1, 1, 1],
      rough: g.area ? g.rough / g.area : m.rough,
      both: g.both,
    });
  }
  return {
    ...model,
    materials,
    pieces: pieces.map(({ p, m, g }) => {
      const { material, ...rest } = p;
      void material;
      if (!g.tinted) return { ...rest, material: g.id };
      const n = p.at.length / 3, tint = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) for (let k = 0; k < 4; k++) tint[v * 4 + k] = m.colour[k] * (p.tint ? p.tint[v * 4 + k] : 1);
      return { ...rest, tint, material: g.id };
    }),
  };
}
