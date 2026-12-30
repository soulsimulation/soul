// A GLB that already fits the world goes up with its shapes and pictures byte for byte; only what its materials say is set
// right, by the same values as in a file made light (surfaces.mjs), where the page would show it plainly wrong.
import { finding, nameOf } from './problem.mjs';
import { ofShine, SUITS } from './surfaces.mjs';

const number = (x, otherwise) => (Number.isFinite(x) ? x : otherwise), between = (x, a, b) => Math.min(Math.max(x, a), b);
/** Says neither how metal nor how rough: by the letter of the format that is bare rough metal, nearly black indoors. */
export const unsaid = (m) => {
  const p = m?.pbrMetallicRoughness ?? {}, e = m?.extensions ?? {};
  return p.metallicFactor === undefined && p.roughnessFactor === undefined && !p.metallicRoughnessTexture && !e.KHR_materials_pbrSpecularGlossiness && !e.KHR_materials_unlit;
};
export const DULL = { metal: 0, rough: 0.9 };
/** The extensions this takes out of a material. Only their names leave the file's list: some it needs are never written
 *  anywhere else in it (KHR_mesh_quantization says how its corners are read). */
const TAKEN = ['unlit', 'pbrSpecularGlossiness', 'transmission', 'volume', 'ior', 'dispersion'].map((e) => `KHR_materials_${e}`), STRENGTH = 'KHR_materials_emissive_strength';

/** `{ bytes, findings }`: the file itself, and no findings, when nothing is wrong. */
export function mended(buf) {
  const end = 20 + buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, end).toString('utf8')), told = new Map();
  const tell = (code, name) => told.set(code, [...(told.get(code) ?? []), name]);
  const parts = (json.meshes ?? []).flatMap((m) => m.primitives ?? []), bare = parts.filter((p) => p.material === undefined);
  // A shape with no material is plain grey; one whose corners have colours keeps just those.
  for (const [colour, some] of [[[0.8, 0.8, 0.8, 1], bare.filter((p) => p.attributes?.COLOR_0 === undefined)], [[1, 1, 1, 1], bare.filter((p) => p.attributes?.COLOR_0 !== undefined)]]) {
    if (!some.length) continue;
    json.materials = [...(json.materials ?? []), { name: 'plain', pbrMetallicRoughness: { baseColorFactor: colour } }];
    for (const p of some) p.material = json.materials.length - 1;
  }
  const used = new Set(parts.map((p) => p.material));
  (json.materials ?? []).forEach((m, i) => {
    if (!used.has(i) || !m || typeof m !== 'object') return;
    const name = nameOf(m.name, `material ${i + 1}`), ext = { ...m.extensions }, p = { ...m.pbrMetallicRoughness };
    let changed = false;
    const did = (code) => { changed = true; tell(code, name); };
    if (unsaid(m)) {
      Object.assign(p, { metallicFactor: DULL.metal, roughnessFactor: DULL.rough });
      did('material.unsaid');
    }
    // The page knows only rough and metal: without them it is white bare metal, its colours and pictures gone.
    const old = ext.KHR_materials_pbrSpecularGlossiness;
    if (old) {
      const { colour, metal, rough } = ofShine(old);
      delete ext.KHR_materials_pbrSpecularGlossiness;
      delete p.metallicRoughnessTexture;
      delete p.baseColorTexture;
      Object.assign(p, { baseColorFactor: colour, metallicFactor: metal, roughnessFactor: rough, ...(old.diffuseTexture ? { baseColorTexture: old.diffuseTexture } : {}) });
      did('material.old-shine');
    }
    if (ext.KHR_materials_unlit) {
      delete ext.KHR_materials_unlit;
      delete p.metallicRoughnessTexture;
      Object.assign(p, { metallicFactor: 0, roughnessFactor: 0.8 });
      did('material.unlit');
    }
    const clear = number(ext.KHR_materials_transmission?.transmissionFactor, 0);
    if (clear > 0) {
      const [lo, hi] = SUITS.glass.clear;
      delete p.metallicRoughnessTexture;
      Object.assign(p, {
        metallicFactor: 0,
        roughnessFactor: between(number(p.roughnessFactor, 1), SUITS.glass.rough, 0.25),
        baseColorFactor: [...(Array.isArray(p.baseColorFactor) ? p.baseColorFactor : [1, 1, 1]).slice(0, 3), between(1 - clear * 0.8, lo, hi)],
      });
      m.alphaMode = 'BLEND';
      delete m.alphaCutoff;
      for (const e of ['transmission', 'volume', 'ior', 'dispersion']) delete ext[`KHR_materials_${e}`];
      did('surface.see-through');
    }
    const strong = number(ext[STRENGTH]?.emissiveStrength, 1), glow = Math.max(0, ...(Array.isArray(m.emissiveFactor) ? m.emissiveFactor : [0]));
    if (glow * strong > SUITS.glowMost) {
      ext[STRENGTH] = { emissiveStrength: SUITS.glowMost / glow };
      did('surface.glow');
    }
    if (!changed) return;
    m.pbrMetallicRoughness = p;
    m.extensions = ext;
    if (!Object.keys(ext).length) delete m.extensions;
  });
  if (!told.size) return { bytes: buf, findings: [] };
  // What nothing uses any more of the extensions taken out is not named any more either.
  const text = JSON.stringify({ ...json, extensionsUsed: undefined, extensionsRequired: undefined });
  for (const k of ['extensionsUsed', 'extensionsRequired']) {
    if (!json[k]) continue;
    json[k] = json[k].filter((e) => !TAKEN.includes(e) || text.includes(`"${e}":`));
    if (!json[k].length) delete json[k];
  }
  if (text.includes(`"${STRENGTH}":`) && !json.extensionsUsed?.includes(STRENGTH)) json.extensionsUsed = [...(json.extensionsUsed ?? []), STRENGTH];
  const said = Buffer.from(JSON.stringify(json)), body = Buffer.concat([said, Buffer.alloc((4 - (said.length % 4)) % 4, 32)]), head = Buffer.from(buf.subarray(0, 20)), rest = buf.subarray(end);
  head.writeUInt32LE(20 + body.length + rest.length, 8);
  head.writeUInt32LE(body.length, 12);
  return { bytes: Buffer.concat([head, body, rest]), findings: [...told].map(([code, names]) => finding(code, names.length, { where: names.slice(0, 5).join(', ') })) };
}
