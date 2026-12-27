// GLB and glTF into the workshop's model (model.mjs). What stands in the file is kept as it is meant: every place a mesh
// stands in becomes a piece of its own, a figure with bones stands in its first pose, old "shine" materials become
// rough and metal ones.
import { readFileSync } from 'node:fs';
import { DATA, lastOf, PICTURE } from './beside.mjs';
import { describedIn, numbers as read, openGlb, partsOf, Room } from './glb.mjs';
import { READS } from './limits.mjs';
import { DULL, unsaid } from './mend.mjs';
import { IDENTITY, moved, place, plainMaterial, times } from './model.mjs';
import { pictureOf as pictureFrom } from './pictures.mjs';
import { circleIn, finding, nameOf, problem, reading, stoodIn, tooMuch } from './problem.mjs';

const PACKED = { KHR_draco_mesh_compression: 'draco', EXT_meshopt_compression: 'meshopt', KHR_meshopt_compression: 'meshopt' };

/** The file name in an address, as it is written on the disk. */
const named = (uri) => {
  try {
    return decodeURIComponent(uri);
  } catch { // a name with a plain % in it
    return uri;
  }
};
/**
 * What stands under `uri`: in the file itself (`data:`), or, for a glTF, in a file `beside` it (beside.mjs says which may be
 * read; null when it is not there). Anything else, an address or a file named by a GLB, is never followed.
 */
const inside = (uri, what, beside, kinds) => {
  const data = typeof uri === 'string' && /^data:[^,]{0,200}?(;base64)?,/.exec(uri);
  if (!data) {
    if (!beside || typeof uri !== 'string') throw problem('file.outside', `${what} is not inside the file`);
    return beside.read(named(uri), kinds, what);
  }
  const rest = uri.slice(data[0].length);
  return Buffer.from(data[1] ? rest : decodeURIComponent(rest), data[1] ? 'base64' : 'utf8');
};
const number = (x, otherwise) => (Number.isFinite(x) ? x : otherwise);
/** `otherwise`, with the finite numbers of `x` in it. */
const numbersOf = (x, otherwise) => otherwise.map((o, i) => number(x?.[i], o));

/** Colour and roughness of the old shine material (KHR_materials_pbrSpecularGlossiness), as Khronos converts it. */
export function fromShine(diffuse, specular, gloss) {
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

/** `beside`: the files that may be read with it (a glTF), or null for one that is whole in itself (a GLB). */
export function readGltf(path, beside = null) {
  return reading(() => {
    const b = readFileSync(path), { json, bin } = b.length >= 4 && b.readUInt32LE(0) === 0x46546c67 ? openGlb(b) : describedIn(b);
    return modelOf(json, bin, beside);
  });
}

/** Directions as the file gives them; a corner whose own is none (nought, or no number) gets the one of the faces round it. */
export function mended(at, towards, index) {
  if (towards.length !== at.length) return null;
  const bad = new Set();
  for (let v = 0; v < at.length / 3; v++) if (!(Math.hypot(towards[v * 3], towards[v * 3 + 1], towards[v * 3 + 2]) > 0.1)) bad.add(v);
  if (!bad.size) return towards;
  for (const v of bad) towards.fill(0, v * 3, v * 3 + 3);
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (!t.some((v) => bad.has(v))) continue;
    const [u, w] = [t[1], t[2]].map((v) => [0, 1, 2].map((k) => at[v * 3 + k] - at[t[0] * 3 + k]));
    const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of t) if (bad.has(v)) { for (let k = 0; k < 3; k++) towards[v * 3 + k] += face[k]; }
  }
  for (const v of bad) {
    const long = Math.hypot(towards[v * 3], towards[v * 3 + 1], towards[v * 3 + 2]);
    if (long > 0) { for (let k = 0; k < 3; k++) towards[v * 3 + k] /= long; }
    else towards[v * 3 + 1] = 1;
  }
  return towards;
}

/** The model of a glTF description, its GLB data and the files beside it. */
export function modelOf(json, bin, beside = null) {
  const most = (what, list, limit) => {
    if (list !== undefined && !Array.isArray(list)) throw problem('file.unreadable', `its ${what} are no list`);
    if (list?.length > limit) throw tooMuch(`its ${what}`, list.length, limit);
  };
  most('nodes', json.nodes, READS.nodes);
  most('materials', json.materials, READS.materials);
  most('pictures', json.images, READS.pictures);
  const notes = [],
    packed = [
      ...new Set((json.extensionsRequired ?? []).concat(json.extensionsUsed ?? []).filter((e) => Object.hasOwn(PACKED, e)).map((e) => PACKED[e])),
    ];
  const buffers = (json.buffers ?? []).map((b, i) => {
      if (b.uri === undefined) return bin;
      const bytes = inside(b.uri, `buffer ${i}`, beside, DATA);
      if (!bytes) throw problem('file.part-missing', `buffer ${i} is not beside the model`, { where: nameOf(lastOf(b.uri), '') });
      return bytes;
    }),
    room = new Room(),
    numbers = (index, how) => read(json, buffers, index, { ...how, room });

  /** The bytes of a view, when it lies inside its data. */
  const lying = ({ buffer = 0, byteOffset: from = 0, byteLength: long }) => {
    const b = buffers[buffer];
    if (!b || !Number.isSafeInteger(from) || !Number.isSafeInteger(long) || from < 0 || long < 0 || from + long > b.length) {
      throw problem('file.unreadable', 'a picture runs past its data');
    }
    return b.subarray(from, from + long);
  };
  // Where the file says, else by its name where a download has it. A way out of the model's folder is refused when there is none.
  const pictureAt = (uri, what) => {
    let there = null, no = null;
    try {
      there = inside(uri, what, beside, PICTURE);
    } catch (e) {
      if (e.code !== 'file.outside') throw e;
      no = e;
    }
    if (there) return there;
    const found = typeof uri === 'string' ? beside?.picture(named(uri)) : null;
    if (!found && no) throw no;
    if (found?.as) notes.push(stoodIn(lastOf(named(uri)), found.as));
    return found?.bytes ?? null;
  };
  const pictures = (json.images ?? []).map((im, i) => {
    const v = json.bufferViews?.[im.bufferView],
      bytes = v ? lying(v) : im.uri !== undefined ? pictureAt(im.uri, `picture ${i}`) : Buffer.alloc(0);
    if (!bytes) {
      notes.push(finding('picture.missing', 1, { fixed_by_convert: 'ask', answer: '--without-pictures', where: nameOf(lastOf(im.uri), '') }));
    }
    return pictureFrom(bytes ?? Buffer.alloc(0), nameOf(im.name, `picture ${i + 1}`), v ? '' : im.uri?.slice(-20));
  });
  // Only now, with every name in it looked at: Blender, which can unpack it, would follow them.
  if (packed.length) {
    throw problem('mesh.packed', `its triangles are packed with ${packed.join(' and ')}`, {
      where: packed.join(', '),
      fixed_by_convert: false,
      blender: packed.every((x) => x === 'draco'),
    });
  }
  const pictureOf = (t) => {
    if (!t) return null;
    const x = json.textures?.[t.index], i = x?.extensions?.EXT_texture_webp?.source ?? x?.extensions?.EXT_texture_avif?.source ?? x?.source;
    return pictures[i]?.bytes.length ? i : null;
  };

  const layouts = [],
    materials = (json.materials ?? []).map((m, i) => {
      const o = plainMaterial(nameOf(m.name, `material ${i + 1}`)),
        ext = m.extensions ?? {},
        old = ext.KHR_materials_pbrSpecularGlossiness,
        p = m.pbrMetallicRoughness ?? {};
      const colour = old ? old.diffuseTexture : p.baseColorTexture,
        used = {
          colour,
          relief: m.normalTexture,
          surface: old ? null : p.metallicRoughnessTexture,
          glow: m.emissiveTexture,
          shade: m.occlusionTexture,
        };
      if (old) {
        const x = fromShine(numbersOf(old.diffuseFactor, [1, 1, 1]), numbersOf(old.specularFactor, [1, 1, 1]), number(old.glossinessFactor, 1));
        Object.assign(o, x, { colour: [...x.colour, number(old.diffuseFactor?.[3], 1)] });
        // The shine picture itself is not read: its colours are the diffuse picture's, and its gloss is taken as a whole.
        if (old.specularGlossinessTexture) {
          o.metal = 0;
          o.rough = Math.max(o.rough, 0.5);
          o.colour = numbersOf(old.diffuseFactor, [1, 1, 1, 1]);
        }
        notes.push(finding('material.old-shine', 1, { where: o.name }));
      } else {Object.assign(o, {
          colour: numbersOf(p.baseColorFactor, [1, 1, 1, 1]),
          metal: number(p.metallicFactor, 1),
          rough: number(p.roughnessFactor, 1),
        });
        if (unsaid(m)) {
          Object.assign(o, DULL);
          notes.push(finding('material.unsaid', 1, { where: o.name }));
        }}
      const strong = number(ext.KHR_materials_emissive_strength?.emissiveStrength, 1);
      o.glow = numbersOf(m.emissiveFactor, [0, 0, 0]).map((x) => x * strong);
      o.see = m.alphaMode === 'MASK' ? 'cut' : m.alphaMode === 'BLEND' ? 'through' : 'solid';
      o.cut = number(m.alphaCutoff, 0.5);
      o.both = !!m.doubleSided;
      o.unlit = !!ext.KHR_materials_unlit;
      o.relief = number(m.normalTexture?.scale, 1);
      const clear = number(ext.KHR_materials_transmission?.transmissionFactor, 0);
      if (clear > 0) {
        o.see = 'through';
        o.glass = clear;
      }
      // One layout of the pictures on the shape: the colour's (else the first there is). A picture on another layout can't come along.
      const lead = Object.values(used).find(Boolean),
        way = (t) => {
          const x = t?.extensions?.KHR_texture_transform ?? {};
          return [
            number(x.texCoord ?? t?.texCoord, 0),
            numbersOf(x.offset, [0, 0]),
            numbersOf(x.scale, [1, 1]),
            number(x.rotation, 0),
          ];
        };
      for (const [k, t] of Object.entries(used)) {
        if (!t) continue;
        if (`${way(t)}` !== `${way(lead)}`) {
          notes.push(finding('picture.second-layout', 1, { where: o.name }));
          continue;
        }
        o.pictures[k] = pictureOf(t);
      }
      layouts.push(lead ? way(lead) : null);
      return o;
    });
  let plain = -1;
  const materialOf = (i) => {
    if (materials[i]) return i;
    if (plain < 0) {
      plain = materials.length;
      materials.push(plainMaterial('no material'));
      layouts.push(null);
    }
    return plain;
  };

  const nodes = json.nodes ?? [], children = new Set(nodes.flatMap((n) => n?.children ?? [])), world = new Array(nodes.length).fill(null), order = [];
  const circle = circleIn(nodes);
  if (circle >= 0) throw problem('file.circle', `node ${circle} holds itself`, { where: String(circle) });
  const walk = (i, parent, depth) => {
    const n = nodes[i];
    if (!n || world[i] || depth > 200) return;
    world[i] = times(parent, place(n));
    order.push(i);
    for (const c of n.children ?? []) walk(c, world[i], depth + 1);
  };
  for (const r of json.scenes?.[json.scene ?? 0]?.nodes ?? nodes.map((_, i) => i).filter((i) => !children.has(i))) walk(r, IDENTITY, 0);

  const kept = new Map(),
    shape = (mesh, k) => {
      const key = `${mesh}/${k}`;
      if (kept.has(key)) return kept.get(key);
      const p = json.meshes[mesh].primitives[k], a = p.attributes ?? {}, mode = p.mode ?? 4;
      let out = null;
      if (mode >= 4 && mode <= 6 && a.POSITION !== undefined) {
        const at = numbers(a.POSITION),
          count = at.length / 3,
          line = p.indices !== undefined ? numbers(p.indices, { whole: true }) : Uint32Array.from({ length: count }, (_, i) => i);
        if (partsOf(json.accessors[a.POSITION]) !== 3) throw problem('file.unreadable', `mesh ${mesh} has corners of another kind`);
        for (const x of at) if (!Number.isFinite(x)) throw problem('file.unreadable', `mesh ${mesh} has a corner that is no place`);
        let index = line;
        if (mode !== 4) {
          const l = [];
          for (let i = 2; i < line.length; i++) {
            const t = mode === 6
              ? [line[0], line[i - 1], line[i]]
              : i % 2
              ? [line[i - 1], line[i - 2], line[i]]
              : [line[i - 2], line[i - 1], line[i]];
            if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) l.push(...t);
          }
          index = Uint32Array.from(l);
        } else if (line.length % 3) index = line.slice(0, line.length - line.length % 3);
        for (let i = 0; i < index.length; i++) {
          if (index[i] >= count) throw problem('file.unreadable', `mesh ${mesh} names a corner it does not have`);
        }
        const material = materialOf(p.material), way = layouts[material], set = way?.[0] ?? 0;
        let across = way && a[`TEXCOORD_${set}`] !== undefined ? numbers(a[`TEXCOORD_${set}`]) : null;
        if (across && (way[1].some(Boolean) || way[2].some((x) => x !== 1) || way[3])) {
          const [, [ox, oy], [sx, sy], r] = way, c = Math.cos(r), s = Math.sin(r);
          across = across.slice();
          for (let i = 0; i < across.length; i += 2) {
            const u = across[i] * sx, v = across[i + 1] * sy;
            across[i] = c * u + s * v + ox;
            across[i + 1] = -s * u + c * v + oy;
          }
        }
        // A place in the picture that is no number, or a list of another length, holds nothing to go by.
        if (across) across = across.length === count * 2 ? across.map((x) => (Number.isFinite(x) ? x : 0)) : null;
        let tint = null;
        if (a.COLOR_0 !== undefined) {
          const c = numbers(a.COLOR_0), n = partsOf(json.accessors[a.COLOR_0]);
          if (n === 4) tint = c;
          else {
            tint = new Float32Array(count * 4).fill(1);
            for (let i = 0; i < count; i++) for (let q = 0; q < 3; q++) tint[i * 4 + q] = c[i * 3 + q];
          }
          if (tint.length !== count * 4) throw problem('file.unreadable', `mesh ${mesh} has colours of another length`);
          tint = tint.map((x) => (Number.isFinite(x) ? Math.min(Math.max(x, 0), 1) : 1));
          let white = true;
          for (let i = 0; white && i < tint.length; i++) if (tint[i] < 0.999) white = false;
          if (white) tint = null;
        }
        out = {
          at,
          towards: a.NORMAL !== undefined ? mended(at, numbers(a.NORMAL), index) : null,
          across,
          tint,
          index,
          material,
          name: nameOf(json.meshes[mesh].name, `mesh ${mesh + 1}`),
          bones: a.JOINTS_0 !== undefined && a.WEIGHTS_0 !== undefined ? [numbers(a.JOINTS_0), numbers(a.WEIGHTS_0)] : null,
        };
      }
      kept.set(key, out);
      return out;
    };
  /** A figure with bones, standing as its bones stand in the file. */
  const posed = (p, skin) => {
    const s = json.skins[skin],
      back = s.inverseBindMatrices !== undefined ? numbers(s.inverseBindMatrices) : null,
      bone = s.joints.map((j, i) => times(world[j] ?? place(nodes[j] ?? {}), back ? [...back.subarray(i * 16, i * 16 + 16)] : IDENTITY)),
      [joints, weights] = p.bones;
    const at = new Float32Array(p.at.length), towards = p.towards ? new Float32Array(p.at.length) : null;
    for (let v = 0; v < at.length / 3; v++) {
      const m = new Array(16).fill(0);
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const w = weights[v * 4 + k], b = bone[joints[v * 4 + k]];
        if (!(w > 0) || !b) continue;
        sum += w;
        for (let q = 0; q < 16; q++) m[q] += w * b[q];
      }
      const one = { at: p.at.subarray(v * 3, v * 3 + 3), towards: p.towards?.subarray(v * 3, v * 3 + 3) ?? null, index: new Uint32Array() },
        r = moved(one, sum > 0 ? m.map((x) => x / sum) : IDENTITY);
      at.set(r.at, v * 3);
      towards?.set(r.towards, v * 3);
    }
    return { ...p, at, towards };
  };
  // What stands is counted before it is made: one small shape may stand in a million places.
  const pieces = [], stand = { corners: 0, triangles: 0, pieces: 0 }, drawn = new Map();
  const partsOfMesh = (mesh) => {
    if (!drawn.has(mesh)) drawn.set(mesh, (json.meshes[mesh].primitives ?? []).map((_, k) => shape(mesh, k)).filter((p) => p?.index.length));
    return drawn.get(mesh);
  };
  for (const i of order) {
    const n = nodes[i];
    if (!json.meshes?.[n.mesh]) continue;
    for (const p of partsOfMesh(n.mesh)) {
      stand.pieces++;
      stand.corners += p.at.length / 3;
      stand.triangles += p.index.length / 3;
      for (const [what, much] of Object.entries(stand)) {
        if (much > READS[what]) throw tooMuch(`its ${what}, each as often as it stands there`, much, READS[what]);
      }
      const { bones, ...rest } = p.bones && json.skins?.[n.skin] ? posed(p, n.skin) : moved(p, world[i]);
      void bones;
      pieces.push(rest);
    }
  }
  if (!pieces.length) throw problem('file.empty', 'it holds no triangles');
  for (const p of pieces) {
    for (const x of p.at) if (!Number.isFinite(x)) throw problem('file.unreadable', 'a part stands at no place, or is of no size');
  }

  const clips = (json.animations ?? []).length,
    bones = (json.skins ?? []).length,
    shapes = (json.meshes ?? []).filter((m) => m.primitives?.some((p) => p.targets?.length)).length;
  if (clips || bones || shapes) {
    notes.push(finding('movement.dropped', clips, {
      fixed_by_convert: 'ask',
      answer: '--still',
      bones,
      clips: (json.animations ?? []).slice(0, 12).map((x) => nameOf(x?.name, '')),
    }));
  }
  if (order.some((i) => nodes[i].extensions?.EXT_mesh_gpu_instancing)) notes.push(finding('mesh.copies-left-out', 1, { fixed_by_convert: false }));
  return { pieces, materials, pictures, notes, unit: 'metres', up: 'y' };
}
