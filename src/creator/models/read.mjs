// Any model file an owner brings, read into the workshop's model by what it is.
import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { Beside } from './beside.mjs';
import { picturesByBlender, readByBlender } from './blender.mjs';
import { READS } from './limits.mjs';
import { problem } from './problem.mjs';
import { readGltf } from './read-gltf.mjs';
import { readObj } from './read-obj.mjs';

/** `options`: `{ blender }`, the owner's own (found by itself), or null for none. */
export async function readModel(path, options = {}) {
  const own = basename(path);
  if (!existsSync(path) || !statSync(path).isFile()) throw problem('file.none', `there is no file ${own}`, { where: own });
  const { size } = statSync(path);
  if (size > READS.file) throw problem('file.too-large', `${size} bytes; at most ${READS.file} are opened`, { measured: size, limit: READS.file });
  const kind = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase(), beside = new Beside(path);
  const model = await read(path, kind, beside, options),
    strange = model.pictures.flatMap((p, i) => (p.bytes.length && !['png', 'jpeg', 'unknown'].includes(p.kind) ? [i] : []));
  if (strange.length) {
    try {
      const plain = await picturesByBlender(strange.map((i) => model.pictures[i]), options);
      strange.forEach((i, k) => {
        model.pictures[i] = plain[k];
      });
    } catch (e) {
      if (!e.model) throw e; // else they stay as they are, and the owner is asked
    }
  }
  return { ...model, bytes: size + beside.bytes, kind, files: [...beside.names, ...(model.files ?? [])] };
}
async function read(path, kind, beside, options) {
  if (kind === 'obj') return readObj(path, beside);
  if (kind === 'blend' || kind === 'fbx') return readByBlender(path, kind, options);
  if (kind !== 'glb' && kind !== 'gltf') throw problem('file.kind', `.${kind ?? '?'} is not read`, { where: kind });
  try {
    // A GLB is whole in itself; a glTF has its data and pictures beside it.
    return readGltf(path, kind === 'gltf' ? beside : null);
  } catch (e) {
    if (e.code !== 'mesh.packed' || !e.blender) throw e;
    try {
      return await readByBlender(path, kind, options);
    } catch (f) {
      throw f.code === 'needs.blender' ? e : f;
    }
  }
}
