// A finished model as one GLB that a world takes: one buffer, one mesh of a part per material, places as plain numbers,
// directions and picture places small, PNG and JPEG inside.
import { GlbWriter } from './glb.mjs';

/** `mesh` as reduce.mjs gives it; `materials` with `files: { colour, relief, surface, glow }` (indices into `pictures`, or null); `pictures`: `[{ name, bytes, mimeType }]`. */
export function glbOf({ mesh, materials, pictures, name = 'model' }) {
  const w = new GlbWriter(), json = w.json, parts = [], small = [];
  const skins = [...new Set(mesh.skin)].sort((a, b) => a - b);
  for (const s of skins) {
    const map = new Int32Array(mesh.skin.length).fill(-1), from = [], index = [];
    for (let i = 0; i < mesh.index.length; i++) {
      const v = mesh.index[i];
      if (mesh.skin[v] !== s) continue;
      if (map[v] < 0) {
        map[v] = from.length;
        from.push(v);
      }
      index.push(map[v]);
    }
    const n = from.length,
      m = materials[s],
      at = new Float32Array(n * 3),
      towards = new Int8Array(n * 4),
      lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const v = from[i];
      for (let k = 0; k < 3; k++) {
        const x = mesh.at[v * 3 + k];
        at[i * 3 + k] = x;
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
      const d = small3(mesh.towards, v * 3);
      towards.set(d, i * 4);
    }
    const attributes = {
      POSITION: w.accessor(at, 'VEC3', { min: lo, max: hi }, { target: 34962 }),
      NORMAL: w.accessor(towards, 'VEC3', { normalized: true }, { target: 34962, byteStride: 4 }),
    };
    small.push(1);
    if (mesh.across && Object.values(m.files).some((x) => x !== null)) {
      let a = Infinity, b = -Infinity;
      for (const v of from) {
        for (let k = 0; k < 2; k++) {
          const x = mesh.across[v * 2 + k];
          if (x < a) a = x;
          if (x > b) b = x;
        }
      }
      const inside = a >= 0 && b <= 1, u = inside ? new Uint16Array(n * 2) : new Float32Array(n * 2);
      from.forEach((v, i) => {
        for (let k = 0; k < 2; k++) u[i * 2 + k] = inside ? Math.round(mesh.across[v * 2 + k] * 65535) : mesh.across[v * 2 + k];
      });
      attributes.TEXCOORD_0 = w.accessor(u, 'VEC2', inside ? { normalized: true } : {}, { target: 34962 });
    }
    if (
      mesh.tint && from.some((v) => {
        for (let k = 0; k < 4; k++) if (mesh.tint[v * 4 + k] < 0.998) return true;
        return false;
      })
    ) {
      // one byte a colour where that is less than two hundredths off; a dark one needs two, or it would change its hue
      const fine = from.some((v) => {
          for (let k = 0; k < 3; k++) if (mesh.tint[v * 4 + k] < 0.1 && mesh.tint[v * 4 + k] > 0.0005) return true;
          return false;
        }), most = fine ? 65535 : 255, c = new (fine ? Uint16Array : Uint8Array)(n * 4);
      let clear = false;
      from.forEach((v, i) => {
        for (let k = 0; k < 4; k++) c[i * 4 + k] = Math.round(Math.min(Math.max(mesh.tint[v * 4 + k], 0), 1) * most);
        if (c[i * 4 + 3] < most * 0.998) clear = true;
      });
      attributes.COLOR_0 = clear
        ? w.accessor(c, 'VEC4', { normalized: true }, { target: 34962 })
        : w.accessor(c, 'VEC3', { normalized: true }, { target: 34962, byteStride: fine ? 8 : 4 });
    }
    parts.push({
      attributes,
      indices: w.accessor(n <= 65535 ? Uint16Array.from(index) : Uint32Array.from(index), 'SCALAR', {}, { target: 34963 }),
      material: parts.length,
    });
  }
  if (small.length) {
    json.extensionsUsed = ['KHR_mesh_quantization'];
    json.extensionsRequired = ['KHR_mesh_quantization'];
  }
  const kept = [...new Set(skins.flatMap((s) => Object.values(materials[s].files).filter((x) => x !== null)))].sort((a, b) => a - b),
    texture = (i) => ({ index: kept.indexOf(i) });
  json.materials = skins.map((s) => {
    const m = materials[s],
      f = m.files,
      o = {
        name: m.name,
        pbrMetallicRoughness: { baseColorFactor: m.colour.map(short), metallicFactor: short(m.metal), roughnessFactor: short(m.rough) },
      };
    if (f.colour !== null) o.pbrMetallicRoughness.baseColorTexture = texture(f.colour);
    if (f.surface !== null) {
      o.pbrMetallicRoughness.metallicRoughnessTexture = texture(f.surface);
      if (m.shaded) o.occlusionTexture = texture(f.surface);
    }
    if (f.relief !== null) o.normalTexture = { ...texture(f.relief), ...(m.relief !== 1 ? { scale: m.relief } : {}) };
    if (m.glow.some(Boolean)) {
      const g = Math.max(...m.glow, 1);
      o.emissiveFactor = m.glow.map((x) => short(x / g));
      if (g > 1) {
        o.extensions = { KHR_materials_emissive_strength: { emissiveStrength: short(g) } };
        json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_materials_emissive_strength'])];
      }
      if (f.glow !== null) o.emissiveTexture = texture(f.glow);
    }
    if (m.see === 'cut') {
      o.alphaMode = 'MASK';
      o.alphaCutoff = m.cut;
    } else if (m.see === 'through') o.alphaMode = 'BLEND';
    if (m.both) o.doubleSided = true;
    return o;
  });
  if (kept.length) {
    json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    json.images = kept.map((i) => ({ name: pictures[i].name, mimeType: pictures[i].mimeType, bufferView: w.view(pictures[i].bytes) }));
    json.textures = kept.map((_, i) => ({ sampler: 0, source: i }));
  }
  json.meshes = [{ name, primitives: parts }];
  json.nodes = [{ name, mesh: 0 }];
  json.scenes = [{ nodes: [0] }];
  json.scene = 0;
  return w.bytes();
}
const short = (x) => Math.round(x * 1e4) / 1e4;
/** A direction in three signed bytes: of a few lengths, the one that points truest. */
function small3(a, o) {
  const x = a[o], y = a[o + 1], z = a[o + 2], l = Math.hypot(x, y, z) || 1, most = Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) || 1;
  let best = [0, 127, 0], good = -2;
  for (const long of [127, 126, 125, 124]) {
    const q = [x, y, z].map((c) => Math.round(c / most * long)), d = (q[0] * x + q[1] * y + q[2] * z) / (Math.hypot(...q) * l || 1);
    if (d > good) {
      good = d;
      best = q;
    }
  }
  return best;
}
