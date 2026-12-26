// A model file an owner brings, read into the workshop's model by what it is.
import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { READS } from './limits.mjs';
import { problem } from './problem.mjs';
import { readGltf } from './read-gltf.mjs';

export async function readModel(path) {
  if (!existsSync(path) || !statSync(path).isFile()) throw problem('file.none', `there is no file ${basename(path)}`, { where: basename(path) });
  const bytes = statSync(path).size;
  if (bytes > READS.file) throw problem('file.too-large', `${bytes} bytes; at most ${READS.file} are opened`, { measured: bytes, limit: READS.file });
  const kind = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  if (kind !== 'glb') throw problem('file.kind', `.${kind ?? '?'} is not read: GLB is`, { measured: kind });
  return { ...readGltf(path), bytes, kind };
}
