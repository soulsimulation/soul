// What of a model shines on its surroundings, as a record's lights (`looks.lights`): a lantern in it lights the path, a pinprick
// nothing. Worked out of the file: the surfaces of every material that glows. The page's own rules for glowing shapes (soulsimulation/
// soulsimulation, apps/web/src/v2-engine/own-lights.ts), so that a kit's lantern and a model's give the same light.

/** The most lights a record holds; how far one reaches at least and at most, metres. */
export const MOST = 8, LEAST = 2.5, FURTHEST = 14;
/** Surfaces are gathered in cells of this side first, metres, so that a long tube is lit along its length. */
const CELL = 0.5;
/** Lights this near are one, metres, or this share of the stronger one's reach; and colours are the same up to this. */
const TOGETHER = 1.2, SHARE = 0.35, SAME = 0.35;
/** The shining area (square metres, times how strongly) from which a light has its full colour. */
const FULL = 0.12;
/** Only the strongest cells are looked at, and at most this many lights weighed against each other: a file may shine everywhere. */
const CELLS = 4_000, WEIGHED = 64;

const reachOf = (weight) => Math.min(FURTHEST, 13 * weight ** 0.25);
const most = (c) => Math.max(...c, 1e-9);
/**
 * How strongly each material of a glTF file shines: `(material) => [r, g, b]` as light, or null when it does not. `averageOf(image)`:
 * the average colour of a picture it shines through, as light (glow-pictures.mjs, loaded only for a model with one). Null, or a
 * picture that can't be read, lights nothing rather than everything.
 */
export function glowsIn(json, averageOf = () => null) {
  const known = new Map();
  const read = (m) => {
    const strong = Number(m?.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1);
    let c = Array.isArray(m?.emissiveFactor) && m.emissiveFactor.length === 3 ? m.emissiveFactor.map((x) => Math.min(Math.max(Number(x) || 0, 0) * strong, 10)) : null;
    if (!c?.some((x) => x > 0)) return null;
    if (m.emissiveTexture) {
      try {
        const seen = averageOf(json.textures[m.emissiveTexture.index].source);
        if (!seen) return null;
        c = c.map((x, k) => x * seen[k]);
      } catch { return null; }
    }
    return most(c) > 0.01 ? c : null;
  };
  return (material) => {
    if (!known.has(material)) known.set(material, read(json.materials?.[material]));
    return known.get(material);
  };
}

/** `shining`: `[{ at: nine numbers, a triangle in metres, glow: [r, g, b] }]`, `at` in the record's own frame. Gives `[{ at: mm, reach_mm, color }]`, the strongest first. */
export function lightsOf(shining) {
  const cells = new Map();
  for (const { at, glow } of shining) {
    const u = [3, 4, 5].map((k) => at[k] - at[k - 3]), v = [6, 7, 8].map((k) => at[k] - at[k - 6]);
    const weight = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 4 * most(glow); // half its area: one sees one side
    if (!(weight > 0)) continue;
    const middle = [0, 1, 2].map((k) => (at[k] + at[k + 3] + at[k + 6]) / 3), hue = glow.map((x) => x / most(glow)), key = [...middle.map((x) => Math.floor(x / CELL)), ...hue.map((x) => Math.round(x * 6))].join();
    const c = cells.get(key) ?? cells.set(key, { at: [0, 0, 0], hue: [0, 0, 0], weight: 0 }).get(key);
    for (let k = 0; k < 3; k++) (c.at[k] += middle[k] * weight), (c.hue[k] += hue[k] * weight);
    c.weight += weight;
  }
  const found = [...cells.values()].map((c) => ({ at: c.at.map((x) => x / c.weight), hue: c.hue.map((x) => x / most(c.hue)), weight: c.weight })).sort((a, b) => b.weight - a.weight).slice(0, CELLS), lights = [];
  for (const f of found) {
    const near = lights.find((l) => Math.hypot(...l.first.at.map((x, k) => x - f.at[k])) < Math.max(TOGETHER, SHARE * reachOf(l.weight)) && l.first.hue.every((x, k) => Math.abs(x - f.hue[k]) < SAME));
    if (!near && lights.length === WEIGHED) continue;
    if (!near) { lights.push({ first: f, at: f.at.map((x) => x * f.weight), hue: f.hue.map((x) => x * f.weight), weight: f.weight }); continue; }
    for (let k = 0; k < 3; k++) (near.at[k] += f.at[k] * f.weight), (near.hue[k] += f.hue[k] * f.weight);
    near.weight += f.weight;
  }
  return lights.filter((l) => reachOf(l.weight) >= LEAST).sort((a, b) => b.weight - a.weight).slice(0, MOST).map((l) => {
    // a dim light is said by a dim colour: the record has no other word for it
    const full = Math.min(1, Math.sqrt(l.weight / FULL)), top = most(l.hue);
    return { at: l.at.map((x) => Math.round(x / l.weight * 1000)), reach_mm: Math.round(reachOf(l.weight) * 1000), color: `#${l.hue.map((x) => Math.round(screenOf(x / top) * full * 255).toString(16).padStart(2, '0')).join('')}` };
  });
}
/** Light as a screen's number. */
const screenOf = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
